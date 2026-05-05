import SwiftUI
import PhotosUI
import UniformTypeIdentifiers
import BlabCore

#if os(macOS)
import AppKit
#else
import UIKit
#endif

struct ServerSettingsView: View {
    @Bindable var model: AppModel
    @State private var serverName = ""
    @State private var systemChannelID = ""
    @State private var selectedIconPhoto: PhotosPickerItem?
    @State private var isImportingIcon = false
    @State private var pendingIconData: Data?
    @State private var pendingIconFilename = "server-icon.jpg"
    @State private var pendingIconMimeType = "image/jpeg"
    @State private var shouldRemoveIcon = false
    @State private var selectedBannerPhoto: PhotosPickerItem?
    @State private var isImportingBanner = false
    @State private var pendingBannerData: Data?
    @State private var pendingBannerFilename = "server-banner.jpg"
    @State private var pendingBannerMimeType = "image/jpeg"
    @State private var shouldRemoveBanner = false
    @State private var isSaving = false
    @State private var isLoadingBanner = false
    @State private var errorMessage: String?

    private let maxBannerBytes = 10 * 1024 * 1024

    private var settings: ServerSettings? {
        model.selectedBootstrap?.serverSettings
    }

    private var textRooms: [Room] {
        model.selectedBootstrap?.rooms
            .filter { $0.type == .text }
            .sorted { $0.position < $1.position } ?? []
    }

    private var isDirty: Bool {
        guard let settings else { return false }
        return serverName.trimmingCharacters(in: .whitespacesAndNewlines) != settings.serverName
            || systemChannelID != settings.systemChannelID
            || pendingIconData != nil
            || shouldRemoveIcon
            || pendingBannerData != nil
            || shouldRemoveBanner
    }

    var body: some View {
        Form {
            identitySection
            iconSection
            bannerSection
            systemChannelSection

            if let errorMessage {
                Section {
                    Text(errorMessage)
                        .foregroundStyle(.red)
                }
            }
        }
        .navigationTitle("Server Settings")
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                Button("Cancel") {
                    model.presentedSheet = nil
                }
                .disabled(isSaving)
            }
            ToolbarItem(placement: .confirmationAction) {
                Button(isSaving ? "Saving" : "Save") {
                    Task { await save() }
                }
                .disabled(!isDirty || serverName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || isSaving || isLoadingBanner)
            }
        }
        .overlay {
            if isLoadingBanner {
                ProgressView()
                    .controlSize(.large)
                    .padding(24)
                    .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
            }
        }
        .task(id: settings) {
            syncFromSettings()
        }
        .onChange(of: selectedBannerPhoto) { _, item in
            Task { await loadSelectedBannerPhoto(item) }
        }
        .onChange(of: selectedIconPhoto) { _, item in
            Task { await loadSelectedIconPhoto(item) }
        }
        .fileImporter(
            isPresented: $isImportingBanner,
            allowedContentTypes: bannerImportTypes,
            allowsMultipleSelection: false
        ) { result in
            Task { await loadImportedBanner(result) }
        }
        .fileImporter(
            isPresented: $isImportingIcon,
            allowedContentTypes: bannerImportTypes,
            allowsMultipleSelection: false
        ) { result in
            Task { await loadImportedIcon(result) }
        }
        .alert(
            "Unable to Save Server Settings",
            isPresented: Binding(
                get: { errorMessage != nil },
                set: { if !$0 { errorMessage = nil } }
            )
        ) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(errorMessage ?? "")
        }
    }

    private var identitySection: some View {
        Section("Identity") {
            TextField("Server Name", text: $serverName)
                .onChange(of: serverName) { _, value in
                    if value.count > 64 {
                        serverName = String(value.prefix(64))
                    }
                }
        }
    }

    private var bannerSection: some View {
        Section {
            bannerPreview

            PhotosPicker(selection: $selectedBannerPhoto, matching: .images) {
                Label("Choose from Photos", systemImage: "photo")
            }
            .disabled(isSaving || isLoadingBanner)

            Button {
                isImportingBanner = true
            } label: {
                Label("Choose File", systemImage: "folder")
            }
            .disabled(isSaving || isLoadingBanner)

            bannerAction
        } header: {
            Text("Banner")
        } footer: {
            Text("Use a 16:9 landscape image. JPEG, PNG, GIF, WebP, and SVG are supported.")
        }
    }

    private var iconSection: some View {
        Section {
            iconPreview

            PhotosPicker(selection: $selectedIconPhoto, matching: .images) {
                Label("Choose from Photos", systemImage: "photo")
            }
            .disabled(isSaving || isLoadingBanner)

            Button {
                isImportingIcon = true
            } label: {
                Label("Choose File", systemImage: "folder")
            }
            .disabled(isSaving || isLoadingBanner)

            iconAction
        } header: {
            Text("Icon")
        } footer: {
            Text("Use a square image. It will appear in the rounded server switcher tile.")
        }
    }

    @ViewBuilder
    private var iconAction: some View {
        if pendingIconData != nil {
            Button("Clear Selected Icon", role: .destructive) {
                clearPendingIcon()
            }
        } else if settings?.serverIconURL != nil, !shouldRemoveIcon {
            Button("Remove Icon", role: .destructive) {
                shouldRemoveIcon = true
                errorMessage = nil
            }
        } else if shouldRemoveIcon {
            Button("Keep Current Icon") {
                shouldRemoveIcon = false
            }
        }
    }

    @ViewBuilder
    private var bannerAction: some View {
        if pendingBannerData != nil {
            Button("Clear Selected Banner", role: .destructive) {
                clearPendingBanner()
            }
        } else if settings?.serverBannerURL != nil, !shouldRemoveBanner {
            Button("Remove Banner", role: .destructive) {
                shouldRemoveBanner = true
                errorMessage = nil
            }
        } else if shouldRemoveBanner {
            Button("Keep Current Banner") {
                shouldRemoveBanner = false
            }
        }
    }

    private var systemChannelSection: some View {
        Section {
            Picker("System Channel", selection: $systemChannelID) {
                Text("None").tag("")
                ForEach(textRooms) { room in
                    Label(room.name, systemImage: "number").tag(room.id)
                }
            }
        } footer: {
            Text("Welcome messages are sent here when new users sign up.")
        }
    }

    @ViewBuilder
    private var bannerPreview: some View {
        if shouldRemoveBanner {
            bannerPlaceholder("Banner will be removed")
        } else if let pendingBannerData {
            ServerBannerImageView(source: .data(pendingBannerData, mimeType: pendingBannerMimeType))
                .aspectRatio(16 / 9, contentMode: .fit)
                .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
        } else if let url = resolvedServerBannerURL {
            ServerBannerImageView(source: .url(url))
                .aspectRatio(16 / 9, contentMode: .fit)
                .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
        } else {
            bannerPlaceholder("No banner selected")
        }
    }

    @ViewBuilder
    private var iconPreview: some View {
        if shouldRemoveIcon {
            iconPlaceholder
        } else if let pendingIconData {
            ServerBannerImageView(source: .data(pendingIconData, mimeType: pendingIconMimeType))
                .frame(width: 88, height: 88)
                .clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
        } else if let url = resolvedServerIconURL {
            ServerBannerImageView(source: .url(url), variantWidths: BlabImageVariantWidths.serverIcons)
                .frame(width: 88, height: 88)
                .clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
        } else {
            iconPlaceholder
        }
    }

    private var iconPlaceholder: some View {
        ZStack {
            RoundedRectangle(cornerRadius: 20, style: .continuous)
                .fill(.quinary)
            Text(String(serverName.prefix(1)).uppercased())
                .font(.title2.weight(.bold))
                .foregroundStyle(.primary)
        }
        .frame(width: 88, height: 88)
    }

    private func bannerPlaceholder(_ text: String) -> some View {
        ZStack {
            RoundedRectangle(cornerRadius: 8, style: .continuous)
                .fill(.quinary)
            Text(text)
                .font(.subheadline)
                .foregroundStyle(.secondary)
        }
        .aspectRatio(16 / 9, contentMode: .fit)
    }

    private var resolvedServerBannerURL: URL? {
        guard let rawURL = settings?.serverBannerURL else { return nil }
        if rawURL.scheme != nil {
            return rawURL
        }
        guard let baseURL = model.selectedServer?.url else { return rawURL }
        return URL(string: rawURL.relativeString, relativeTo: baseURL)?.absoluteURL
    }

    private var resolvedServerIconURL: URL? {
        guard let rawURL = settings?.serverIconURL else { return nil }
        if rawURL.scheme != nil {
            return rawURL
        }
        guard let baseURL = model.selectedServer?.url else { return rawURL }
        return URL(string: rawURL.relativeString, relativeTo: baseURL)?.absoluteURL
    }

    private var bannerImportTypes: [UTType] {
        [UTType.image, UTType(filenameExtension: "svg")].compactMap { $0 }
    }

    private func syncFromSettings() {
        guard let settings else { return }
        serverName = settings.serverName
        systemChannelID = settings.systemChannelID
        clearPendingIcon()
        clearPendingBanner()
        shouldRemoveIcon = false
        shouldRemoveBanner = false
        errorMessage = nil
    }

    private func clearPendingIcon() {
        selectedIconPhoto = nil
        pendingIconData = nil
        pendingIconFilename = "server-icon.jpg"
        pendingIconMimeType = "image/jpeg"
    }

    private func clearPendingBanner() {
        selectedBannerPhoto = nil
        pendingBannerData = nil
        pendingBannerFilename = "server-banner.jpg"
        pendingBannerMimeType = "image/jpeg"
    }

    private func loadSelectedBannerPhoto(_ item: PhotosPickerItem?) async {
        guard let item else { return }
        isLoadingBanner = true
        errorMessage = nil
        defer { isLoadingBanner = false }

        do {
            guard let data = try await item.loadTransferable(type: Data.self) else {
                throw BannerSelectionError.unreadable
            }
            let prepared = try prepareBannerData(data, contentTypes: item.supportedContentTypes, fallbackFilename: "server-banner")
            applyPendingBanner(prepared)
        } catch let error as BannerSelectionError {
            clearPendingBanner()
            errorMessage = error.localizedDescription
        } catch {
            clearPendingBanner()
            errorMessage = "Unable to load that image."
        }
    }

    private func loadSelectedIconPhoto(_ item: PhotosPickerItem?) async {
        guard let item else { return }
        isLoadingBanner = true
        errorMessage = nil
        defer { isLoadingBanner = false }

        do {
            guard let data = try await item.loadTransferable(type: Data.self) else {
                throw BannerSelectionError.unreadable
            }
            let prepared = try prepareBannerData(data, contentTypes: item.supportedContentTypes, fallbackFilename: "server-icon")
            applyPendingIcon(prepared)
        } catch let error as BannerSelectionError {
            clearPendingIcon()
            errorMessage = error.localizedDescription
        } catch {
            clearPendingIcon()
            errorMessage = "Unable to load that image."
        }
    }

    private func loadImportedBanner(_ result: Result<[URL], Error>) async {
        isLoadingBanner = true
        errorMessage = nil
        defer { isLoadingBanner = false }

        do {
            guard let url = try result.get().first else { return }
            let didStartAccessing = url.startAccessingSecurityScopedResource()
            defer {
                if didStartAccessing {
                    url.stopAccessingSecurityScopedResource()
                }
            }

            let data = try Data(contentsOf: url)
            var contentTypes = (try? url.resourceValues(forKeys: [.contentTypeKey]).contentType).map { [$0] } ?? []
            if let extensionType = UTType(filenameExtension: url.pathExtension) {
                contentTypes.append(extensionType)
            }
            let fallbackName = url.deletingPathExtension().lastPathComponent.isEmpty ? "server-banner" : url.deletingPathExtension().lastPathComponent
            let prepared = try prepareBannerData(data, contentTypes: contentTypes, fallbackFilename: fallbackName)
            applyPendingBanner(prepared)
        } catch let error as BannerSelectionError {
            clearPendingBanner()
            errorMessage = error.localizedDescription
        } catch {
            clearPendingBanner()
            errorMessage = "Unable to load that file."
        }
    }

    private func loadImportedIcon(_ result: Result<[URL], Error>) async {
        isLoadingBanner = true
        errorMessage = nil
        defer { isLoadingBanner = false }

        do {
            guard let url = try result.get().first else { return }
            let didStartAccessing = url.startAccessingSecurityScopedResource()
            defer {
                if didStartAccessing {
                    url.stopAccessingSecurityScopedResource()
                }
            }

            let data = try Data(contentsOf: url)
            var contentTypes = (try? url.resourceValues(forKeys: [.contentTypeKey]).contentType).map { [$0] } ?? []
            if let extensionType = UTType(filenameExtension: url.pathExtension) {
                contentTypes.append(extensionType)
            }
            let fallbackName = url.deletingPathExtension().lastPathComponent.isEmpty ? "server-icon" : url.deletingPathExtension().lastPathComponent
            let prepared = try prepareBannerData(data, contentTypes: contentTypes, fallbackFilename: fallbackName)
            applyPendingIcon(prepared)
        } catch let error as BannerSelectionError {
            clearPendingIcon()
            errorMessage = error.localizedDescription
        } catch {
            clearPendingIcon()
            errorMessage = "Unable to load that file."
        }
    }

    private func prepareBannerData(
        _ data: Data,
        contentTypes _: [UTType],
        fallbackFilename: String
    ) throws -> (data: Data, filename: String, mimeType: String) {
        if let detected = detectedBannerUploadType(for: data) {
            guard data.count <= maxBannerBytes else { throw BannerSelectionError.tooLarge }
            return (
                data,
                "\(fallbackFilename).\(detected.extension)",
                detected.mimeType
            )
        }

        guard let preview = PlatformImage(data: data),
              let jpegData = preview.blabJPEGData(compressionQuality: 0.88)
        else {
            throw BannerSelectionError.unreadable
        }
        guard jpegData.count <= maxBannerBytes else {
            throw BannerSelectionError.tooLarge
        }
        return (jpegData, "\(fallbackFilename).jpg", "image/jpeg")
    }

    private func detectedBannerUploadType(for data: Data) -> (extension: String, mimeType: String)? {
        let bytes = [UInt8](data.prefix(512))
        if bytes.starts(with: [0xFF, 0xD8, 0xFF]) {
            return ("jpg", "image/jpeg")
        }
        if bytes.starts(with: [0x89, 0x50, 0x4E, 0x47]) {
            return ("png", "image/png")
        }
        if bytes.starts(with: [0x47, 0x49, 0x46]) {
            return ("gif", "image/gif")
        }
        if bytes.count >= 12,
           String(bytes: bytes[0..<4], encoding: .ascii) == "RIFF",
           String(bytes: bytes[8..<12], encoding: .ascii) == "WEBP" {
            return ("webp", "image/webp")
        }
        let snippet = String(decoding: bytes, as: UTF8.self).lowercased()
        if snippet.contains("<svg") {
            return ("svg", "image/svg+xml")
        }
        return nil
    }

    private func applyPendingBanner(_ prepared: (data: Data, filename: String, mimeType: String)) {
        pendingBannerData = prepared.data
        pendingBannerFilename = prepared.filename
        pendingBannerMimeType = prepared.mimeType
        shouldRemoveBanner = false
    }

    private func applyPendingIcon(_ prepared: (data: Data, filename: String, mimeType: String)) {
        pendingIconData = prepared.data
        pendingIconFilename = prepared.filename
        pendingIconMimeType = prepared.mimeType
        shouldRemoveIcon = false
    }

    private func save() async {
        isSaving = true
        errorMessage = nil
        do {
            if serverName.trimmingCharacters(in: .whitespacesAndNewlines) != settings?.serverName || systemChannelID != settings?.systemChannelID {
                _ = try await model.updateServerSettings(serverName: serverName, systemChannelID: systemChannelID)
            }
            if shouldRemoveBanner {
                _ = try await model.deleteServerBanner()
            } else if let pendingBannerData {
                let updated = try await model.uploadServerBanner(
                    data: pendingBannerData,
                    filename: pendingBannerFilename,
                    mimeType: pendingBannerMimeType
                )
                guard updated.serverBannerURL != nil else {
                    throw BannerSelectionError.notSaved
                }
            }
            if shouldRemoveIcon {
                _ = try await model.deleteServerIcon()
            } else if let pendingIconData {
                let updated = try await model.uploadServerIcon(
                    data: pendingIconData,
                    filename: pendingIconFilename,
                    mimeType: pendingIconMimeType
                )
                guard updated.serverIconURL != nil else {
                    throw BannerSelectionError.notSaved
                }
            }
            model.presentedSheet = nil
        } catch {
            errorMessage = error.localizedDescription
        }
        isSaving = false
    }
}

private enum BannerSelectionError: LocalizedError {
    case unreadable
    case tooLarge
    case notSaved

    var errorDescription: String? {
        switch self {
        case .unreadable:
            "Choose a JPEG, PNG, GIF, WebP, SVG, or another image the app can convert."
        case .tooLarge:
            "Choose an image under 10 MB."
        case .notSaved:
            "The server accepted the upload but did not return a saved image."
        }
    }
}

private extension UTType {
    var isBlabBannerUploadType: Bool {
        conforms(to: .jpeg)
            || conforms(to: .png)
            || conforms(to: .gif)
            || identifier == "org.webmproject.webp"
            || identifier == "public.webp"
            || identifier == "public.svg-image"
            || preferredFilenameExtension == "svg"
    }

    var blabPreferredMIMEType: String {
        if conforms(to: .jpeg) { return "image/jpeg" }
        if conforms(to: .png) { return "image/png" }
        if conforms(to: .gif) { return "image/gif" }
        if identifier == "public.svg-image" || preferredFilenameExtension == "svg" { return "image/svg+xml" }
        return "image/webp"
    }
}

private extension PlatformImage {
    func blabJPEGData(compressionQuality: CGFloat) -> Data? {
        #if os(macOS)
        guard let tiffRepresentation,
              let bitmap = NSBitmapImageRep(data: tiffRepresentation)
        else { return nil }
        return bitmap.representation(using: .jpeg, properties: [.compressionFactor: compressionQuality])
        #else
        jpegData(compressionQuality: compressionQuality)
        #endif
    }
}

enum CategoryEditorMode: Hashable {
    case create
    case edit(categoryID: String)
}

struct CategoryEditorView: View {
    @Bindable var model: AppModel
    let mode: CategoryEditorMode
    @State private var name = ""
    @State private var isSaving = false
    @State private var errorMessage: String?
    @State private var isConfirmingDelete = false

    private var category: BlabCore.Category? {
        guard case .edit(let categoryID) = mode else { return nil }
        return model.selectedBootstrap?.categories.first { $0.id == categoryID }
    }

    private var roomsInCategory: [Room] {
        guard let category else { return [] }
        return model.selectedBootstrap?.rooms.filter { $0.categoryID == category.id } ?? []
    }

    private var title: String {
        switch mode {
        case .create:
            return "New Category"
        case .edit:
            return "Category Settings"
        }
    }

    private var canSave: Bool {
        let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return false }
        if let category {
            return trimmed != category.name
        }
        return true
    }

    var body: some View {
        Form {
            Section("Category") {
                TextField("Name", text: $name)
                    .onChange(of: name) { _, value in
                        if value.count > 64 {
                            name = String(value.prefix(64))
                        }
                    }
            }

            if let category {
                Section {
                    Button {
                        Task { await model.moveCategory(category, direction: .up) }
                    } label: {
                        Label("Move Up", systemImage: "arrow.up")
                    }
                    .disabled(!model.canMoveCategory(category, direction: .up) || isSaving)

                    Button {
                        Task { await model.moveCategory(category, direction: .down) }
                    } label: {
                        Label("Move Down", systemImage: "arrow.down")
                    }
                    .disabled(!model.canMoveCategory(category, direction: .down) || isSaving)
                } header: {
                    Text("Position")
                }

                if !category.isSystem {
                    Section {
                        Button("Delete Category", role: .destructive) {
                            isConfirmingDelete = true
                        }
                        .disabled(!roomsInCategory.isEmpty || isSaving)
                    } footer: {
                        if !roomsInCategory.isEmpty {
                            Text("Move or delete the channels inside this category first.")
                        }
                    }
                }
            }

            if let errorMessage {
                Section {
                    Text(errorMessage)
                        .foregroundStyle(.red)
                }
            }
        }
        .navigationTitle(title)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                Button("Cancel") {
                    model.presentedSheet = nil
                }
                .disabled(isSaving)
            }
            ToolbarItem(placement: .confirmationAction) {
                Button(isSaving ? "Saving" : "Save") {
                    Task { await save() }
                }
                .disabled(!canSave || isSaving)
            }
        }
        .confirmationDialog("Delete Category?", isPresented: $isConfirmingDelete) {
            if let category {
                Button("Delete \(category.name)", role: .destructive) {
                    Task { await delete(category) }
                }
            }
        }
        .task(id: category?.id) {
            name = category?.name ?? ""
            errorMessage = nil
        }
    }

    private func save() async {
        isSaving = true
        errorMessage = nil
        do {
            switch mode {
            case .create:
                _ = try await model.createCategory(name: name)
            case .edit(let categoryID):
                _ = try await model.updateCategory(categoryID: categoryID, name: name)
            }
            model.presentedSheet = nil
        } catch {
            errorMessage = error.localizedDescription
        }
        isSaving = false
    }

    private func delete(_ category: BlabCore.Category) async {
        isSaving = true
        errorMessage = nil
        do {
            try await model.deleteCategory(categoryID: category.id)
            model.presentedSheet = nil
        } catch {
            errorMessage = error.localizedDescription
        }
        isSaving = false
    }
}

enum ChannelEditorMode: Hashable {
    case create(categoryID: String?)
    case edit(roomID: String)
}

struct ChannelEditorView: View {
    @Bindable var model: AppModel
    let mode: ChannelEditorMode
    @State private var name = ""
    @State private var roomKind: RoomKind = .text
    @State private var categoryID = ""
    @State private var audioQuality = "medium"
    @State private var isSaving = false
    @State private var errorMessage: String?
    @State private var isConfirmingDelete = false

    private var room: Room? {
        guard case .edit(let roomID) = mode else { return nil }
        return model.selectedBootstrap?.rooms.first { $0.id == roomID }
    }

    private var categories: [BlabCore.Category] {
        model.selectedBootstrap?.categories
            .filter { !$0.isSystem }
            .sorted { $0.position < $1.position } ?? []
    }

    private var title: String {
        switch mode {
        case .create:
            return "New Channel"
        case .edit:
            return "Channel Settings"
        }
    }

    private var canSave: Bool {
        let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return false }
        if let room {
            return trimmed != room.name
                || (room.type == .voice && audioQuality != (room.audioQuality ?? "medium"))
                || categoryID != (room.categoryID ?? "")
        }
        return true
    }

    private var shouldOfferUncategorizedChannel: Bool {
        if case .create = mode {
            return true
        }
        return room?.categoryID == nil
    }

    var body: some View {
        Form {
            if room == nil {
                Section("Type") {
                    Picker("Type", selection: $roomKind) {
                        Label("Text", systemImage: "number").tag(RoomKind.text)
                        Label("Voice", systemImage: "speaker.wave.2").tag(RoomKind.voice)
                    }
                    .pickerStyle(.segmented)
                }
            }

            Section("Channel") {
                TextField("Name", text: $name)
                    .blabChannelNameInput()
                    .onChange(of: name) { _, value in
                        if value.count > 48 {
                            name = String(value.prefix(48))
                        }
                    }

                Picker("Category", selection: $categoryID) {
                    if shouldOfferUncategorizedChannel {
                        Text("None").tag("")
                    }
                    ForEach(categories) { category in
                        Text(category.name).tag(category.id)
                    }
                }
            }

            if (room?.type ?? roomKind) == .voice {
                Section("Voice") {
                    Picker("Audio Quality", selection: $audioQuality) {
                        Text("Low (24 kbps)").tag("low")
                        Text("Medium (48 kbps)").tag("medium")
                        Text("High (96 kbps)").tag("high")
                    }
                }
            }

            if let room {
                Section("Position") {
                    Button {
                        Task { await model.moveRoom(room, direction: .up) }
                    } label: {
                        Label("Move Up", systemImage: "arrow.up")
                    }
                    .disabled(!model.canMoveRoom(room, direction: .up) || isSaving)

                    Button {
                        Task { await model.moveRoom(room, direction: .down) }
                    } label: {
                        Label("Move Down", systemImage: "arrow.down")
                    }
                    .disabled(!model.canMoveRoom(room, direction: .down) || isSaving)
                }

                Section {
                    Button("Delete Channel", role: .destructive) {
                        isConfirmingDelete = true
                    }
                    .disabled(isSaving)
                }
            }

            if let errorMessage {
                Section {
                    Text(errorMessage)
                        .foregroundStyle(.red)
                }
            }
        }
        .navigationTitle(title)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                Button("Cancel") {
                    model.presentedSheet = nil
                }
                .disabled(isSaving)
            }
            ToolbarItem(placement: .confirmationAction) {
                Button(isSaving ? "Saving" : "Save") {
                    Task { await save() }
                }
                .disabled(!canSave || isSaving)
            }
        }
        .confirmationDialog("Delete Channel?", isPresented: $isConfirmingDelete) {
            if let room {
                Button("Delete \(room.name)", role: .destructive) {
                    Task { await delete(room) }
                }
            }
        }
        .task(id: room?.id) {
            syncFromMode()
        }
    }

    private func syncFromMode() {
        switch mode {
        case .create(let categoryID):
            name = ""
            roomKind = .text
            self.categoryID = categoryID ?? categories.first?.id ?? ""
            audioQuality = "medium"
        case .edit:
            guard let room else { return }
            name = room.name
            roomKind = room.type
            categoryID = room.categoryID ?? ""
            audioQuality = room.audioQuality ?? "medium"
        }
        errorMessage = nil
    }

    private func save() async {
        isSaving = true
        errorMessage = nil
        do {
            switch mode {
            case .create:
                _ = try await model.createRoom(
                    name: name,
                    type: roomKind,
                    categoryID: categoryID
                )
            case .edit(let roomID):
                _ = try await model.updateRoom(
                    roomID: roomID,
                    name: name,
                    audioQuality: audioQuality,
                    categoryID: categoryID
                )
                model.presentedSheet = nil
            }
        } catch {
            errorMessage = error.localizedDescription
        }
        isSaving = false
    }

    private func delete(_ room: Room) async {
        isSaving = true
        errorMessage = nil
        do {
            try await model.deleteRoom(roomID: room.id)
            model.presentedSheet = nil
        } catch {
            errorMessage = error.localizedDescription
        }
        isSaving = false
    }
}

private extension View {
    @ViewBuilder
    func blabChannelNameInput() -> some View {
        #if os(iOS)
        self
            .textInputAutocapitalization(.never)
            .autocorrectionDisabled()
        #else
        self
        #endif
    }
}
