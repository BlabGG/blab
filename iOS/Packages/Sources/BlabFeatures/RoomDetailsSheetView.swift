import Foundation
import SwiftUI
import BlabCore

struct RoomDetailsSheetView: View {
    @Bindable var model: AppModel
    let roomID: String

    @State private var selectedUser: User?

    private let onlineThreshold: TimeInterval = 5 * 60

    private var room: Room? {
        model.room(withID: roomID)
    }

    private var conversation: Conversation? {
        model.selectedBootstrap?.conversations.first { $0.room.id == roomID }
    }

    private var navigationTitle: String {
        guard let room else { return "Room Details" }
        return model.displayName(for: room)
    }

    var body: some View {
        Group {
            if let room {
                List {
                    roomSummarySection(for: room)
                    membersList
                }
                .navigationTitle(navigationTitle)
            } else {
                ContentUnavailableView(
                    "Room Missing",
                    systemImage: "questionmark.folder",
                    description: Text("This room is no longer available.")
                )
                .navigationTitle("Room Details")
            }
        }
        .roomDetailsNavigationTitle()
        .sheet(item: $selectedUser) { user in
            MentionedUserProfileSheet(
                user: user,
                isCurrentUser: user.id == currentUserID,
                onSendMessage: {
                    selectedUser = nil
                    Task { await model.findOrCreateConversation(with: [user.id]) }
                }
            )
        }
    }

    private func roomSummarySection(for room: Room) -> some View {
        Section {
            HStack(spacing: 12) {
                Image(systemName: symbol(for: room.type))
                    .font(.title3.weight(.semibold))
                    .foregroundStyle(Color.accentColor)
                    .frame(width: 34, height: 34)

                VStack(alignment: .leading, spacing: 3) {
                    Text(model.displayName(for: room))
                        .font(.headline)
                        .lineLimit(1)

                    Text(summaryText(for: room))
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                }
            }
            .padding(.vertical, 2)

            if model.canEditRoom(room) {
                NavigationLink {
                    RoomSettingsView(model: model, roomID: room.id)
                } label: {
                    Label("Channel Settings", systemImage: "gearshape")
                }
                .accessibilityIdentifier("room-details-settings-button")
            }

            if let conversation {
                NavigationLink {
                    DMComposerSheet(model: model, mode: .addMembers(conversation))
                } label: {
                    Label("Add Members", systemImage: "person.badge.plus")
                }
            }
        }
    }

    @ViewBuilder
    private var membersList: some View {
        if memberGroups.isEmpty {
            Section("Members") {
                Text("No members to show.")
                    .foregroundStyle(.secondary)
            }
        } else {
            ForEach(memberGroups) { group in
                Section {
                    ForEach(group.members) { user in
                        Button {
                            selectedUser = user
                        } label: {
                            RoomMemberRow(
                                user: user,
                                isOnline: isOnline(user),
                                roleName: roleName(for: user),
                                usernameColor: usernameColor(for: user),
                                roleIcon: roleIcon(for: user)
                            )
                        }
                        .buttonStyle(.plain)
                        .accessibilityIdentifier("room-member-\(user.id)")
                    }
                } header: {
                    Text("\(group.label) - \(group.members.count)")
                        .foregroundStyle(group.color ?? Color.secondary)
                }
            }
        }
    }

    private var memberGroups: [RoomMemberGroup] {
        if conversation != nil {
            return [
                RoomMemberGroup(
                    id: "members",
                    label: "Members",
                    color: nil,
                    members: roomMembers
                ),
            ]
        }

        guard let bootstrap = model.selectedBootstrap else { return [] }
        let displayRoles = bootstrap.roles
            .filter { $0.displaySeparately }
            .sorted { $0.position < $1.position }
        var assignedUserIDs = Set<String>()
        var groups: [RoomMemberGroup] = []

        for role in displayRoles {
            let roleMembers = roomMembers.filter { user in
                guard !assignedUserIDs.contains(user.id) else { return false }
                return user.roles.contains { $0.id == role.id }
            }
            guard !roleMembers.isEmpty else { continue }
            roleMembers.forEach { assignedUserIDs.insert($0.id) }
            groups.append(
                RoomMemberGroup(
                    id: role.id,
                    label: role.name,
                    color: Color(blabHex: role.color),
                    members: roleMembers
                )
            )
        }

        let ungrouped = roomMembers.filter { !assignedUserIDs.contains($0.id) }
        if !ungrouped.isEmpty {
            groups.append(
                RoomMemberGroup(
                    id: "members",
                    label: "Members",
                    color: nil,
                    members: ungrouped
                )
            )
        }
        return groups
    }

    private var roomMembers: [User] {
        let members: [User]
        if let conversation {
            let usersByID = Dictionary(uniqueKeysWithValues: serverMembers.map { ($0.id, $0) })
            members = conversation.members.map { member in
                guard let serverMember = usersByID[member.id] else { return member }
                return User(
                    id: serverMember.id,
                    username: serverMember.username,
                    createdAt: serverMember.createdAt,
                    lastSeenAt: serverMember.lastSeenAt ?? member.lastSeenAt,
                    avatarURL: serverMember.avatarURL ?? member.avatarURL,
                    nameplate: serverMember.nameplate ?? member.nameplate,
                    roles: serverMember.roles.isEmpty ? member.roles : serverMember.roles
                )
            }
        } else {
            members = serverMembers
        }

        return members.sorted(by: memberSort)
    }

    private var serverMembers: [User] {
        guard let bootstrap = model.selectedBootstrap else { return [] }
        var users = bootstrap.users
        if let index = users.firstIndex(where: { $0.id == bootstrap.user.id }) {
            users[index] = bootstrap.user
        } else {
            users.append(bootstrap.user)
        }
        return users
    }

    private var currentUserID: String {
        model.selectedBootstrap?.user.id ?? model.selectedServer?.userID ?? ""
    }

    private func summaryText(for room: Room) -> String {
        if let conversation {
            return "\(conversation.members.count) members"
        }
        if let categoryID = room.categoryID,
           let category = model.selectedBootstrap?.categories.first(where: { $0.id == categoryID }) {
            return category.name
        }
        return room.type == .voice ? "Voice Channel" : "\(onlineCount) Online"
    }

    private var onlineCount: Int {
        roomMembers.filter(isOnline).count
    }

    private func isOnline(_ user: User) -> Bool {
        guard let lastSeenAt = user.lastSeenAt else { return false }
        return Date().timeIntervalSince(lastSeenAt) < onlineThreshold
    }

    private func memberSort(_ lhs: User, _ rhs: User) -> Bool {
        switch (lhs.lastSeenAt, rhs.lastSeenAt) {
        case let (lhsDate?, rhsDate?) where lhsDate != rhsDate:
            return lhsDate > rhsDate
        case (_?, nil):
            return true
        case (nil, _?):
            return false
        default:
            return lhs.username.localizedCaseInsensitiveCompare(rhs.username) == .orderedAscending
        }
    }

    private func symbol(for roomKind: RoomKind) -> String {
        switch roomKind {
        case .voice: "speaker.wave.2"
        case .text: "number"
        case .dm: "person.2.fill"
        }
    }

    private func roleName(for user: User) -> String? {
        user.roles
            .sorted { $0.position < $1.position }
            .first { !$0.name.isEmpty && !$0.name.hasPrefix("@") }?
            .name
    }

    private func usernameColor(for user: User) -> Color? {
        user.roles
            .sorted { $0.position < $1.position }
            .compactMap { Color(blabHex: $0.color) }
            .first
    }

    private func roleIcon(for user: User) -> String? {
        user.roles
            .sorted { $0.position < $1.position }
            .first { !$0.icon.isEmpty }?
            .icon
    }
}

struct RoomSettingsView: View {
    @Bindable var model: AppModel
    let roomID: String

    @Environment(\.dismiss) private var dismiss
    @State private var name = ""
    @State private var categoryID = ""
    @State private var audioQuality = "medium"
    @State private var isSaving = false
    @State private var errorMessage: String?

    private var room: Room? {
        model.room(withID: roomID)
    }

    private var categories: [BlabCore.Category] {
        model.selectedBootstrap?.categories
            .filter { !$0.isSystem }
            .sorted { $0.position < $1.position } ?? []
    }

    private var canSave: Bool {
        guard let room, model.canEditRoom(room) else { return false }
        let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return false }
        return trimmed != room.name
            || (room.type == .voice && audioQuality != (room.audioQuality ?? "medium"))
            || categoryID != (room.categoryID ?? "")
    }

    var body: some View {
        Group {
            if let room {
                if model.canEditRoom(room) {
                    settingsForm(for: room)
                } else {
                    ContentUnavailableView(
                        "Settings Unavailable",
                        systemImage: "lock",
                        description: Text("You need permission to manage channels before editing this room.")
                    )
                }
            } else {
                ContentUnavailableView(
                    "Room Missing",
                    systemImage: "questionmark.folder",
                    description: Text("This room is no longer available.")
                )
            }
        }
        .navigationTitle("Channel Settings")
        .roomDetailsNavigationTitle()
        .toolbar {
            if let room, model.canEditRoom(room) {
                ToolbarItem(placement: .confirmationAction) {
                    Button(isSaving ? "Saving" : "Save") {
                        Task { await save(room) }
                    }
                    .disabled(!canSave || isSaving)
                }
            }
        }
        .task(id: room?.id) {
            syncFromRoom()
        }
    }

    private func settingsForm(for room: Room) -> some View {
        Form {
            Section("Channel") {
                TextField("Name", text: $name)
                    .blabRoomSettingsNameInput()
                    .onChange(of: name) { _, value in
                        if value.count > 48 {
                            name = String(value.prefix(48))
                        }
                    }
            }

            if room.type == .voice {
                Section("Voice") {
                    Picker("Audio Quality", selection: $audioQuality) {
                        Text("Low (24 kbps)").tag("low")
                        Text("Medium (48 kbps)").tag("medium")
                        Text("High (96 kbps)").tag("high")
                    }
                }
            }

            if !categories.isEmpty {
                Section("Category") {
                    Picker("Category", selection: $categoryID) {
                        if room.categoryID == nil {
                            Text("None").tag("")
                        }
                        ForEach(categories) { category in
                            Text(category.name).tag(category.id)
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
    }

    private func syncFromRoom() {
        guard let room else { return }
        name = room.name
        categoryID = room.categoryID ?? ""
        audioQuality = room.audioQuality ?? "medium"
        errorMessage = nil
    }

    private func save(_ room: Room) async {
        guard canSave else { return }
        isSaving = true
        errorMessage = nil
        do {
            _ = try await model.updateRoom(
                roomID: room.id,
                name: name,
                audioQuality: audioQuality,
                categoryID: categoryID
            )
            dismiss()
        } catch {
            errorMessage = "Failed to update channel settings."
        }
        isSaving = false
    }
}

private struct RoomMemberGroup: Identifiable {
    let id: String
    let label: String
    let color: Color?
    let members: [User]
}

private struct RoomMemberRow: View {
    let user: User
    let isOnline: Bool
    let roleName: String?
    let usernameColor: Color?
    let roleIcon: String?

    private var usernameText: String {
        if let roleIcon, !roleIcon.isEmpty {
            return "\(user.username) \(roleIcon)"
        }
        return user.username
    }

    private var statusText: String {
        if let roleName {
            return roleName
        }
        return ""
    }

    var body: some View {
        HStack(spacing: 12) {
            UserAvatar(user: user, size: 36)
                .overlay(alignment: .bottomTrailing) {
                    Circle()
                        .fill(presenceColor)
                        .frame(width: 11, height: 11)
                        .overlay {
                            Circle()
                                .stroke(.background, lineWidth: 2)
                        }
                }

            VStack(alignment: .leading, spacing: 2) {
                Text(usernameText)
                    .font(.body.weight(.semibold))
                    .foregroundStyle(usernameColor ?? Color.primary)
                    .lineLimit(1)

                if !statusText.isEmpty {
                    Text(statusText)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                }
            }

            Spacer(minLength: 0)
        }
        .padding(.vertical, 3)
        .accessibilityElement(children: .combine)
        .accessibilityLabel(user.username)
        .accessibilityValue(accessibilityValue)
    }

    private var presenceColor: Color {
        isOnline ? Color(red: 0.216, green: 0.788, blue: 0.561) : Color.secondary.opacity(0.42)
    }

    private var accessibilityValue: String {
        if statusText.isEmpty {
            return isOnline ? "Online" : "Offline"
        }
        return "\(statusText), \(isOnline ? "Online" : "Offline")"
    }
}

private extension Color {
    init?(blabHex hex: String) {
        var normalized = hex.trimmingCharacters(in: .whitespacesAndNewlines)
        if normalized.hasPrefix("#") {
            normalized.removeFirst()
        }
        guard normalized.count == 6, let value = Int(normalized, radix: 16) else {
            return nil
        }
        self.init(
            red: Double((value >> 16) & 0xff) / 255.0,
            green: Double((value >> 8) & 0xff) / 255.0,
            blue: Double(value & 0xff) / 255.0
        )
    }
}

private extension View {
    @ViewBuilder
    func roomDetailsNavigationTitle() -> some View {
        #if os(iOS)
        self.navigationBarTitleDisplayMode(.inline)
        #else
        self
        #endif
    }

    @ViewBuilder
    func blabRoomSettingsNameInput() -> some View {
        #if os(iOS)
        self
            .textInputAutocapitalization(.never)
            .autocorrectionDisabled()
        #else
        self
        #endif
    }
}

#Preview("Room Details") {
    let model = AppModel(dependencies: .localScaffold(environment: .preview))
    model.configureForPreview()
    return NavigationStack {
        RoomDetailsSheetView(model: model, roomID: "room_general")
    }
}
