import SwiftUI
import PhotosUI
import UniformTypeIdentifiers
import BlabCore
import BlabNet

#if os(macOS)
import AppKit
#else
import UIKit
#endif

struct EmojiManagementView: View {
    @Bindable var model: AppModel

    @State private var name = ""
    @State private var selectedPhoto: PhotosPickerItem?
    @State private var isImportingFile = false
    @State private var pendingData: Data?
    @State private var pendingPreview: PlatformImage?
    @State private var pendingFilename = "emoji.png"
    @State private var pendingMimeType = "image/png"
    @State private var isLoadingImage = false
    @State private var isUploading = false
    @State private var deletingEmoji: Emoji?
    @State private var errorMessage: String?

    private let maxEmojiBytes = 5 * 1024 * 1024
    private let maxEmojiDimension: CGFloat = 1024

    private var emojis: [Emoji] {
        (model.selectedBootstrap?.emojis ?? [])
            .sorted { $0.name.localizedCaseInsensitiveCompare($1.name) == .orderedAscending }
    }

    private var normalizedName: String {
        name.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
    }

    private var isNameValid: Bool {
        normalizedName.range(of: #"^[a-z0-9_]{2,32}$"#, options: .regularExpression) != nil
    }

    private var canUpload: Bool {
        model.canManageEmojis && isNameValid && pendingData != nil && !isUploading && !isLoadingImage
    }

    var body: some View {
        Group {
            if model.canManageEmojis {
                Form {
                    uploadSection
                    emojiListSection

                    if let errorMessage {
                        Section {
                            Text(errorMessage)
                                .foregroundStyle(.red)
                        }
                    }
                }
            } else {
                ContentUnavailableView(
                    "Emojis Unavailable",
                    systemImage: "lock",
                    description: Text("You need permission to manage custom emoji.")
                )
            }
        }
        .navigationTitle("Emojis")
        .overlay {
            if isLoadingImage || isUploading {
                ProgressView()
                    .controlSize(.large)
                    .padding(24)
                    .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
            }
        }
        .onChange(of: selectedPhoto) { _, item in
            Task { await loadSelectedPhoto(item) }
        }
        .fileImporter(
            isPresented: $isImportingFile,
            allowedContentTypes: emojiImportTypes,
            allowsMultipleSelection: false
        ) { result in
            Task { await loadImportedFile(result) }
        }
        .alert(
            "Delete Emoji?",
            isPresented: Binding(
                get: { deletingEmoji != nil },
                set: { if !$0 { deletingEmoji = nil } }
            )
        ) {
            Button("Delete Emoji", role: .destructive) {
                guard let emoji = deletingEmoji else { return }
                Task { await deleteEmoji(emoji) }
            }
            Button("Cancel", role: .cancel) {}
        } message: {
            Text("This removes the emoji from the server.")
        }
    }

    private var uploadSection: some View {
        Section {
            TextField("Emoji Name", text: $name)
                #if os(iOS)
                .textInputAutocapitalization(.never)
                #endif
                .autocorrectionDisabled()
                .onChange(of: name) { _, value in
                    normalizeNameInput(value)
                }
                .accessibilityIdentifier("emoji-name-field")

            if !name.isEmpty, !isNameValid {
                Text("Use lowercase letters, numbers, and underscores only.")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }

            HStack(spacing: 14) {
                EmojiUploadPreview(image: pendingPreview)

                VStack(alignment: .leading, spacing: 8) {
                    PhotosPicker(selection: $selectedPhoto, matching: .images) {
                        Label("Choose from Photos", systemImage: "photo")
                    }
                    .disabled(isLoadingImage || isUploading)

                    Button {
                        isImportingFile = true
                    } label: {
                        Label("Choose File", systemImage: "folder")
                    }
                    .disabled(isLoadingImage || isUploading)

                    if pendingData != nil {
                        Button("Clear Selected Image", role: .destructive) {
                            clearPendingImage()
                        }
                    }
                }
            }
            .padding(.vertical, 4)

            Button {
                Task { await uploadEmoji() }
            } label: {
                Label(isUploading ? "Uploading Emoji" : "Upload Emoji", systemImage: "square.and.arrow.up")
            }
            .disabled(!canUpload)
            .accessibilityIdentifier("emoji-upload-button")
        } header: {
            Text("Upload")
        } footer: {
            Text("Use a PNG, JPG, GIF, or WebP image under 5 MB and up to 1024x1024. Names must be 2-32 lowercase letters, numbers, or underscores.")
        }
    }

    private var emojiListSection: some View {
        Section {
            if emojis.isEmpty {
                ContentUnavailableView("No Emojis", systemImage: "face.smiling")
            } else {
                ForEach(emojis) { emoji in
                    EmojiManagementRow(
                        emoji: emoji,
                        imageURL: resolvedEmojiURL(emoji)
                    ) {
                        deletingEmoji = emoji
                    }
                    .disabled(isUploading || deletingEmoji != nil)
                    .swipeActions {
                        Button(role: .destructive) {
                            deletingEmoji = emoji
                        } label: {
                            Label("Delete", systemImage: "trash")
                        }
                    }
                }
            }
        } header: {
            Text("Server Emoji")
        }
    }

    private var emojiImportTypes: [UTType] {
        [
            .png,
            .jpeg,
            .gif,
            UTType(filenameExtension: "webp"),
        ].compactMap { $0 }
    }

    private func normalizeNameInput(_ value: String) {
        let normalized = value
            .lowercased()
            .filter { $0.isASCII && ($0.isLetter || $0.isNumber || $0 == "_") }
        let trimmed = String(normalized.prefix(32))
        if trimmed != value {
            name = trimmed
        }
    }

    private func resolvedEmojiURL(_ emoji: Emoji) -> URL? {
        guard !emoji.imageUrl.isEmpty, let rawURL = URL(string: emoji.imageUrl) else { return nil }
        if rawURL.scheme != nil {
            return rawURL
        }
        guard let baseURL = model.selectedServer?.url else { return rawURL }
        return URL(string: rawURL.relativeString, relativeTo: baseURL)?.absoluteURL
    }

    private func clearPendingImage() {
        selectedPhoto = nil
        pendingData = nil
        pendingPreview = nil
        pendingFilename = "emoji.png"
        pendingMimeType = "image/png"
    }

    private func loadSelectedPhoto(_ item: PhotosPickerItem?) async {
        guard let item else { return }
        isLoadingImage = true
        errorMessage = nil
        defer { isLoadingImage = false }

        do {
            guard let data = try await item.loadTransferable(type: Data.self) else {
                throw EmojiSelectionError.unreadable
            }
            let prepared = try prepareEmojiData(data, fallbackFilename: normalizedName.nilIfEmpty ?? "emoji")
            applyPendingImage(prepared)
        } catch let error as EmojiSelectionError {
            clearPendingImage()
            errorMessage = error.localizedDescription
        } catch {
            clearPendingImage()
            errorMessage = "Unable to load that image."
        }
    }

    private func loadImportedFile(_ result: Result<[URL], Error>) async {
        isLoadingImage = true
        errorMessage = nil
        defer { isLoadingImage = false }

        do {
            guard let url = try result.get().first else { return }
            let didStartAccessing = url.startAccessingSecurityScopedResource()
            defer {
                if didStartAccessing {
                    url.stopAccessingSecurityScopedResource()
                }
            }

            let data = try Data(contentsOf: url)
            let fallbackName = normalizedName.nilIfEmpty
                ?? (url.deletingPathExtension().lastPathComponent.isEmpty ? "emoji" : url.deletingPathExtension().lastPathComponent)
            let prepared = try prepareEmojiData(data, fallbackFilename: fallbackName)
            applyPendingImage(prepared)
        } catch let error as EmojiSelectionError {
            clearPendingImage()
            errorMessage = error.localizedDescription
        } catch {
            clearPendingImage()
            errorMessage = "Unable to load that file."
        }
    }

    private func prepareEmojiData(
        _ data: Data,
        fallbackFilename: String
    ) throws -> (data: Data, preview: PlatformImage?, filename: String, mimeType: String) {
        if let detected = detectedEmojiUploadType(for: data) {
            guard data.count <= maxEmojiBytes else { throw EmojiSelectionError.tooLarge }
            if let preview = PlatformImage(data: data) {
                let pixelSize = preview.blabPixelSize
                if detected.preservesAnimation {
                    if pixelSize.width > maxEmojiDimension || pixelSize.height > maxEmojiDimension {
                        throw EmojiSelectionError.tooLargeDimensions
                    }
                    return (
                        data,
                        preview,
                        "\(fallbackFilename).\(detected.extension)",
                        detected.mimeType
                    )
                }
                return try encodeStaticEmojiImage(
                    preview,
                    preferredType: detected.mimeType,
                    fallbackFilename: fallbackFilename
                )
            }
            return (
                data,
                nil,
                "\(fallbackFilename).\(detected.extension)",
                detected.mimeType
            )
        }

        guard let preview = PlatformImage(data: data) else {
            throw EmojiSelectionError.unreadable
        }
        return try encodeStaticEmojiImage(
            preview,
            preferredType: "image/jpeg",
            fallbackFilename: fallbackFilename
        )
    }

    private func detectedEmojiUploadType(for data: Data) -> (extension: String, mimeType: String, preservesAnimation: Bool)? {
        let bytes = [UInt8](data.prefix(12))
        if bytes.starts(with: [0xFF, 0xD8, 0xFF]) {
            return ("jpg", "image/jpeg", false)
        }
        if bytes.starts(with: [0x89, 0x50, 0x4E, 0x47]) {
            return ("png", "image/png", false)
        }
        if bytes.starts(with: [0x47, 0x49, 0x46]) {
            return ("gif", "image/gif", true)
        }
        if bytes.count >= 12,
           String(bytes: bytes[0..<4], encoding: .ascii) == "RIFF",
           String(bytes: bytes[8..<12], encoding: .ascii) == "WEBP" {
            return ("webp", "image/webp", true)
        }
        return nil
    }

    private func encodeStaticEmojiImage(
        _ image: PlatformImage,
        preferredType: String,
        fallbackFilename: String
    ) throws -> (data: Data, preview: PlatformImage?, filename: String, mimeType: String) {
        let resized = image.blabConstrained(toMaxPixelDimension: maxEmojiDimension)
        if preferredType == "image/png", let pngData = resized.blabPNGData(), pngData.count <= maxEmojiBytes {
            return (pngData, resized, "\(fallbackFilename).png", "image/png")
        }

        for quality in [0.88, 0.76, 0.64] as [CGFloat] {
            if let jpegData = resized.blabJPEGData(compressionQuality: quality),
               jpegData.count <= maxEmojiBytes {
                return (jpegData, resized, "\(fallbackFilename).jpg", "image/jpeg")
            }
        }

        throw EmojiSelectionError.tooLarge
    }

    private func applyPendingImage(_ prepared: (data: Data, preview: PlatformImage?, filename: String, mimeType: String)) {
        pendingData = prepared.data
        pendingPreview = prepared.preview
        pendingFilename = prepared.filename
        pendingMimeType = prepared.mimeType
    }

    private func uploadEmoji() async {
        guard let pendingData, canUpload else { return }
        isUploading = true
        errorMessage = nil
        defer { isUploading = false }

        do {
            _ = try await model.uploadEmoji(
                name: normalizedName,
                data: pendingData,
                filename: pendingFilename,
                mimeType: pendingMimeType
            )
            name = ""
            clearPendingImage()
        } catch {
            errorMessage = emojiUploadErrorMessage(for: error)
        }
    }

    private func emojiUploadErrorMessage(for error: Error) -> String {
        guard case let APIError.httpError(_, body) = error else {
            return error.localizedDescription
        }
        if let data = body.data(using: .utf8),
           let payload = try? JSONDecoder().decode(ServerErrorPayload.self, from: data) {
            return payload.error
        }
        return error.localizedDescription
    }

    private func deleteEmoji(_ emoji: Emoji) async {
        errorMessage = nil
        do {
            try await model.deleteEmoji(emojiID: emoji.id)
            deletingEmoji = nil
        } catch {
            errorMessage = "Failed to delete emoji."
            deletingEmoji = nil
        }
    }
}

private struct EmojiUploadPreview: View {
    let image: PlatformImage?

    var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: 12, style: .continuous)
                .fill(.quinary)
            if let image {
                EmojiPlatformImageView(image: image)
                    .padding(8)
            } else {
                Image(systemName: "face.smiling")
                    .font(.title2)
                    .foregroundStyle(.secondary)
            }
        }
        .frame(width: 72, height: 72)
        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
    }
}

private struct EmojiManagementRow: View {
    let emoji: Emoji
    let imageURL: URL?
    let onDelete: () -> Void

    var body: some View {
        HStack(spacing: 12) {
            EmojiRemoteImage(url: imageURL, size: 40)

            VStack(alignment: .leading, spacing: 2) {
                Text(":\(emoji.name):")
                    .font(.body.weight(.semibold))
                    .lineLimit(1)
                Text(emoji.createdAt, style: .date)
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }

            Spacer(minLength: 8)

            Button(role: .destructive, action: onDelete) {
                Image(systemName: "trash")
            }
            .buttonStyle(.borderless)
            .accessibilityLabel("Delete \(emoji.name)")
        }
        .padding(.vertical, 4)
        .accessibilityIdentifier("emoji-row-\(emoji.id)")
    }
}

private struct EmojiRemoteImage: View {
    let url: URL?
    let size: CGFloat

    var body: some View {
        Group {
            if let url {
                AsyncImage(url: url.blabImageVariant(width: 64)) { image in
                    image
                        .resizable()
                        .scaledToFit()
                } placeholder: {
                    placeholder
                }
            } else {
                placeholder
            }
        }
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    }

    private var placeholder: some View {
        RoundedRectangle(cornerRadius: 8, style: .continuous)
            .fill(.quinary)
            .overlay {
                Image(systemName: "face.smiling")
                    .foregroundStyle(.secondary)
            }
    }
}

private struct ServerErrorPayload: Decodable {
    let error: String
}

private struct EmojiPlatformImageView: View {
    let image: PlatformImage

    var body: some View {
        #if os(macOS)
        Image(nsImage: image)
            .resizable()
            .scaledToFit()
        #else
        Image(uiImage: image)
            .resizable()
            .scaledToFit()
        #endif
    }
}

private enum EmojiSelectionError: LocalizedError {
    case unreadable
    case tooLarge
    case tooLargeDimensions

    var errorDescription: String? {
        switch self {
        case .unreadable:
            "Choose a PNG, JPG, GIF, WebP, or another image the app can convert."
        case .tooLarge:
            "Choose an image under 5 MB."
        case .tooLargeDimensions:
            "Choose an image up to 1024x1024."
        }
    }
}

private extension PlatformImage {
    var blabPixelSize: CGSize {
        #if os(macOS)
        guard let cgImage = cgImage(forProposedRect: nil, context: nil, hints: nil) else {
            return size
        }
        return CGSize(width: cgImage.width, height: cgImage.height)
        #else
        guard let cgImage else {
            return size
        }
        return CGSize(width: cgImage.width, height: cgImage.height)
        #endif
    }

    func blabConstrained(toMaxPixelDimension maxDimension: CGFloat) -> PlatformImage {
        let pixelSize = blabPixelSize
        let largestSide = max(pixelSize.width, pixelSize.height)
        guard largestSide > maxDimension, largestSide > 0 else { return self }

        let scale = maxDimension / largestSide
        let newSize = CGSize(
            width: ceil(pixelSize.width * scale),
            height: ceil(pixelSize.height * scale)
        )

        #if os(macOS)
        let image = NSImage(size: newSize)
        image.lockFocus()
        draw(
            in: NSRect(origin: .zero, size: newSize),
            from: NSRect(origin: .zero, size: size),
            operation: .sourceOver,
            fraction: 1
        )
        image.unlockFocus()
        return image
        #else
        let format = UIGraphicsImageRendererFormat.default()
        format.scale = 1
        format.opaque = false
        let renderer = UIGraphicsImageRenderer(size: newSize, format: format)
        return renderer.image { _ in
            draw(in: CGRect(origin: .zero, size: newSize))
        }
        #endif
    }

    func blabPNGData() -> Data? {
        #if os(macOS)
        guard let tiffRepresentation,
              let bitmap = NSBitmapImageRep(data: tiffRepresentation)
        else { return nil }
        return bitmap.representation(using: .png, properties: [:])
        #else
        pngData()
        #endif
    }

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

private extension String {
    var nilIfEmpty: String? {
        isEmpty ? nil : self
    }
}

#Preview {
    let model = AppModel(dependencies: .localScaffold(environment: .preview))
    model.configureForPreview()
    return NavigationStack {
        EmojiManagementView(model: model)
    }
}
