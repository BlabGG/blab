import SwiftUI
import BlabCore

struct ServerSettingsView: View {
    @Bindable var model: AppModel
    @State private var serverName = ""
    @State private var systemChannelID = ""
    @State private var isSaving = false
    @State private var errorMessage: String?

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
    }

    var body: some View {
        Form {
            Section("Identity") {
                TextField("Server Name", text: $serverName)
                    .onChange(of: serverName) { _, value in
                        if value.count > 64 {
                            serverName = String(value.prefix(64))
                        }
                    }
            }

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
                .disabled(!isDirty || serverName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || isSaving)
            }
        }
        .task(id: settings) {
            syncFromSettings()
        }
    }

    private func syncFromSettings() {
        guard let settings else { return }
        serverName = settings.serverName
        systemChannelID = settings.systemChannelID
        errorMessage = nil
    }

    private func save() async {
        isSaving = true
        errorMessage = nil
        do {
            _ = try await model.updateServerSettings(serverName: serverName, systemChannelID: systemChannelID)
            model.presentedSheet = nil
        } catch {
            errorMessage = error.localizedDescription
        }
        isSaving = false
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
