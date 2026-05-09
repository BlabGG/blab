import Foundation
import BlabCore

public actor InMemorySessionStore: SessionStore {
    private var servers: [SavedServer]
    private var activeURL: URL?

    public init(servers: [SavedServer]) {
        self.servers = servers
        self.activeURL = servers.first?.url
    }

    public func loadSavedServers() async throws -> [SavedServer] {
        servers
    }

    public func activeServerURL() async throws -> URL? {
        activeURL
    }

    public func addServer(_ server: SavedServer) async throws {
        servers.removeAll { $0.url == server.url }
        servers.append(server)
        activeURL = server.url
    }

    public func removeServer(url: URL) async throws {
        servers.removeAll { $0.url == url }
        if activeURL == url {
            activeURL = servers.first?.url
        }
    }

    public func updateServer(url: URL, updates: SavedServerUpdate) async throws {
        guard let index = servers.firstIndex(where: { $0.url == url }) else { return }
        if let name = updates.name { servers[index].name = name }
        if let token = updates.token { servers[index].token = token }
        if let username = updates.username { servers[index].username = username }
        if let userID = updates.userID { servers[index].userID = userID }
        if let avatarURL = updates.avatarURL { servers[index].avatarURL = avatarURL }
        if let serverIconURL = updates.serverIconURL { servers[index].serverIconURL = serverIconURL }
        if let order = updates.order { servers[index].order = order }
    }

    public func setActiveServerURL(_ url: URL?) async throws {
        activeURL = url
    }
}

public actor InMemoryServerService: ServerService {
    private var bootstraps: [String: ServerBootstrap]
    private var messagesByServerAndRoom: [String: [String: [Message]]]
    private var voiceParticipantsByServerAndRoom: [String: [String: [VoiceParticipant]]] = [:]
    private var volumePreferencesByServer: [String: [String: Int]] = [:]

    public init(bootstraps: [String: ServerBootstrap], messagesByRoom: [String: [Message]]) {
        self.bootstraps = bootstraps
        self.messagesByServerAndRoom = Dictionary(uniqueKeysWithValues: bootstraps.keys.map { key in
            (key, messagesByRoom)
        })
    }

    public func bootstrap(for server: SavedServer) async throws -> ServerBootstrap {
        guard let bootstrap = bootstraps[server.id] else {
            throw CocoaError(.fileNoSuchFile)
        }
        return bootstrap
    }

    public func setBootstrap(_ bootstrap: ServerBootstrap, for serverID: String) {
        bootstraps[serverID] = bootstrap
    }

    public func updateServerSettings(serverName: String, systemChannelID: String, server: SavedServer) async throws -> ServerSettings {
        guard var bootstrap = bootstraps[server.id] else {
            throw CocoaError(.fileNoSuchFile)
        }
        let settings = ServerSettings(
            serverName: serverName,
            systemChannelID: systemChannelID,
            serverBannerURL: bootstrap.serverSettings.serverBannerURL,
            serverIconURL: bootstrap.serverSettings.serverIconURL
        )
        bootstrap.serverSettings = settings
        bootstraps[server.id] = bootstrap
        return settings
    }

    public func uploadServerBanner(data: Data, filename: String, mimeType: String, server: SavedServer) async throws -> ServerSettings {
        guard var bootstrap = bootstraps[server.id] else {
            throw CocoaError(.fileNoSuchFile)
        }
        let settings = ServerSettings(
            serverName: bootstrap.serverSettings.serverName,
            systemChannelID: bootstrap.serverSettings.systemChannelID,
            serverBannerURL: URL(string: "/api/files/server-banners/preview-\(filename)"),
            serverIconURL: bootstrap.serverSettings.serverIconURL
        )
        bootstrap.serverSettings = settings
        bootstraps[server.id] = bootstrap
        return settings
    }

    public func deleteServerBanner(server: SavedServer) async throws -> ServerSettings {
        guard var bootstrap = bootstraps[server.id] else {
            throw CocoaError(.fileNoSuchFile)
        }
        let settings = ServerSettings(
            serverName: bootstrap.serverSettings.serverName,
            systemChannelID: bootstrap.serverSettings.systemChannelID,
            serverIconURL: bootstrap.serverSettings.serverIconURL
        )
        bootstrap.serverSettings = settings
        bootstraps[server.id] = bootstrap
        return settings
    }

    public func uploadServerIcon(data: Data, filename: String, mimeType: String, server: SavedServer) async throws -> ServerSettings {
        guard var bootstrap = bootstraps[server.id] else {
            throw CocoaError(.fileNoSuchFile)
        }
        let settings = ServerSettings(
            serverName: bootstrap.serverSettings.serverName,
            systemChannelID: bootstrap.serverSettings.systemChannelID,
            serverBannerURL: bootstrap.serverSettings.serverBannerURL,
            serverIconURL: URL(string: "/api/files/server-icons/preview-\(filename)")
        )
        bootstrap.serverSettings = settings
        bootstraps[server.id] = bootstrap
        return settings
    }

    public func deleteServerIcon(server: SavedServer) async throws -> ServerSettings {
        guard var bootstrap = bootstraps[server.id] else {
            throw CocoaError(.fileNoSuchFile)
        }
        let settings = ServerSettings(
            serverName: bootstrap.serverSettings.serverName,
            systemChannelID: bootstrap.serverSettings.systemChannelID,
            serverBannerURL: bootstrap.serverSettings.serverBannerURL
        )
        bootstrap.serverSettings = settings
        bootstraps[server.id] = bootstrap
        return settings
    }

    public func createCategory(name: String, server: SavedServer) async throws -> BlabCore.Category {
        guard var bootstrap = bootstraps[server.id] else {
            throw CocoaError(.fileNoSuchFile)
        }
        let position = (bootstrap.categories.map(\.position).max() ?? -1) + 1
        let category = BlabCore.Category(
            id: "cat_preview_\(bootstrap.categories.count + 1)",
            name: name,
            position: position,
            isSystem: false,
            createdAt: .now
        )
        bootstrap.categories.append(category)
        bootstraps[server.id] = bootstrap
        return category
    }

    public func updateCategory(categoryID: String, name: String, server: SavedServer) async throws -> BlabCore.Category {
        guard var bootstrap = bootstraps[server.id],
              let index = bootstrap.categories.firstIndex(where: { $0.id == categoryID })
        else {
            throw CocoaError(.fileNoSuchFile)
        }
        let existing = bootstrap.categories[index]
        let updated = BlabCore.Category(
            id: existing.id,
            name: name,
            position: existing.position,
            isSystem: existing.isSystem,
            createdAt: existing.createdAt
        )
        bootstrap.categories[index] = updated
        bootstraps[server.id] = bootstrap
        return updated
    }

    public func deleteCategory(categoryID: String, server: SavedServer) async throws {
        guard var bootstrap = bootstraps[server.id] else {
            throw CocoaError(.fileNoSuchFile)
        }
        guard let category = bootstrap.categories.first(where: { $0.id == categoryID }) else {
            throw CocoaError(.fileNoSuchFile)
        }
        guard !category.isSystem, !bootstrap.rooms.contains(where: { $0.categoryID == categoryID }) else {
            throw CocoaError(.fileWriteUnknown)
        }
        bootstrap.categories.removeAll { $0.id == categoryID }
        bootstrap.categories = bootstrap.categories
            .sorted { $0.position < $1.position }
            .enumerated()
            .map { offset, category in category.withPosition(offset) }
        bootstraps[server.id] = bootstrap
    }

    public func reorderCategories(categoryIDs: [String], server: SavedServer) async throws {
        guard var bootstrap = bootstraps[server.id] else {
            throw CocoaError(.fileNoSuchFile)
        }
        let positions = Dictionary(uniqueKeysWithValues: categoryIDs.enumerated().map { ($0.element, $0.offset) })
        bootstrap.categories = bootstrap.categories.map { category in
            guard let position = positions[category.id] else { return category }
            return category.withPosition(position)
        }
        bootstraps[server.id] = bootstrap
    }

    public func createRoom(name: String, type: RoomKind, categoryID: String?, server: SavedServer) async throws -> Room {
        guard var bootstrap = bootstraps[server.id] else {
            throw CocoaError(.fileNoSuchFile)
        }
        let sectionRooms = bootstrap.rooms.filter { $0.categoryID == categoryID && $0.type != .dm }
        let room = Room(
            id: "room_preview_\(bootstrap.rooms.count + 1)",
            name: name,
            type: type,
            position: (sectionRooms.map(\.position).max() ?? -1) + 1,
            audioQuality: type == .voice ? "medium" : nil,
            categoryID: categoryID,
            createdAt: .now
        )
        bootstrap.rooms.append(room)
        bootstraps[server.id] = bootstrap
        messagesByServerAndRoom[server.id, default: [:]][room.id] = []
        return room
    }

    public func updateRoom(roomID: String, name: String, audioQuality: String?, categoryID: String?, server: SavedServer) async throws -> Room {
        guard var bootstrap = bootstraps[server.id],
              let index = bootstrap.rooms.firstIndex(where: { $0.id == roomID })
        else {
            throw CocoaError(.fileNoSuchFile)
        }
        let existing = bootstrap.rooms[index]
        let updated = Room(
            id: existing.id,
            name: name,
            type: existing.type,
            position: existing.position,
            audioQuality: existing.type == .voice ? audioQuality : existing.audioQuality,
            categoryID: categoryID ?? existing.categoryID,
            createdAt: existing.createdAt
        )
        bootstrap.rooms[index] = updated
        bootstraps[server.id] = bootstrap
        return updated
    }

    public func deleteRoom(roomID: String, server: SavedServer) async throws {
        guard var bootstrap = bootstraps[server.id] else {
            throw CocoaError(.fileNoSuchFile)
        }
        bootstrap.rooms.removeAll { $0.id == roomID }
        bootstrap.readPositions.removeAll { $0.roomID == roomID }
        bootstrap.mentionCounts[roomID] = nil
        messagesByServerAndRoom[server.id, default: [:]][roomID] = nil
        bootstraps[server.id] = bootstrap
    }

    public func reorderRooms(roomIDs: [String], server: SavedServer) async throws {
        guard var bootstrap = bootstraps[server.id] else {
            throw CocoaError(.fileNoSuchFile)
        }
        let positions = Dictionary(uniqueKeysWithValues: roomIDs.enumerated().map { ($0.element, $0.offset) })
        bootstrap.rooms = bootstrap.rooms.map { room in
            guard let position = positions[room.id] else { return room }
            return room.withPosition(position)
        }
        bootstraps[server.id] = bootstrap
    }

    public func createRole(_ mutation: RoleMutation, server: SavedServer) async throws -> Role {
        guard var bootstrap = bootstraps[server.id] else {
            throw CocoaError(.fileNoSuchFile)
        }
        let role = Role(
            id: "role_preview_\(bootstrap.roles.count + 1)",
            name: mutation.name,
            color: mutation.color,
            icon: mutation.icon,
            position: mutation.position,
            displaySeparately: mutation.displaySeparately,
            mentionable: mutation.mentionable,
            permissions: mutation.permissions,
            createdAt: .now
        )
        bootstrap.roles.append(role)
        bootstraps[server.id] = bootstrap
        return role
    }

    public func updateRole(roleID: String, mutation: RoleMutation, server: SavedServer) async throws -> Role {
        guard var bootstrap = bootstraps[server.id],
              let index = bootstrap.roles.firstIndex(where: { $0.id == roleID })
        else {
            throw CocoaError(.fileNoSuchFile)
        }
        let existing = bootstrap.roles[index]
        let updated = Role(
            id: existing.id,
            name: mutation.name,
            color: mutation.color,
            icon: mutation.icon,
            position: mutation.position,
            displaySeparately: mutation.displaySeparately,
            mentionable: mutation.mentionable,
            isSystem: existing.isSystem,
            isEveryone: existing.isEveryone,
            permissions: mutation.permissions,
            createdAt: existing.createdAt
        )
        bootstrap.roles[index] = updated
        applyRoleDefinition(updated, in: &bootstrap)
        bootstraps[server.id] = bootstrap
        return updated
    }

    public func deleteRole(roleID: String, server: SavedServer) async throws {
        guard var bootstrap = bootstraps[server.id],
              let role = bootstrap.roles.first(where: { $0.id == roleID })
        else {
            throw CocoaError(.fileNoSuchFile)
        }
        guard !role.isSystem else {
            throw CocoaError(.fileWriteNoPermission)
        }
        bootstrap.roles.removeAll { $0.id == roleID }
        applyRoleRemoval(roleID: roleID, in: &bootstrap)
        bootstraps[server.id] = bootstrap
    }

    public func reorderRoles(roleIDs: [String], server: SavedServer) async throws {
        guard var bootstrap = bootstraps[server.id] else {
            throw CocoaError(.fileNoSuchFile)
        }
        let positions = Dictionary(uniqueKeysWithValues: roleIDs.enumerated().map { ($0.element, $0.offset) })
        bootstrap.roles = bootstrap.roles.map { role in
            guard let position = positions[role.id] else { return role }
            return role.withPosition(position)
        }
        let updatedRoles = bootstrap.roles
        for role in updatedRoles {
            applyRoleDefinition(role, in: &bootstrap)
        }
        bootstraps[server.id] = bootstrap
    }

    public func listRoleMembers(roleID: String, server: SavedServer) async throws -> [String] {
        guard let bootstrap = bootstraps[server.id] else {
            throw CocoaError(.fileNoSuchFile)
        }
        return usersIncludingCurrent(in: bootstrap)
            .filter { $0.roles.contains(where: { $0.id == roleID }) }
            .map(\.id)
    }

    public func addRoleMember(roleID: String, userID: String, server: SavedServer) async throws {
        guard var bootstrap = bootstraps[server.id],
              let role = bootstrap.roles.first(where: { $0.id == roleID })
        else {
            throw CocoaError(.fileNoSuchFile)
        }
        guard !role.isEveryone else {
            throw CocoaError(.fileWriteNoPermission)
        }
        applyRoleMembership(role: role, userID: userID, isMember: true, in: &bootstrap)
        bootstraps[server.id] = bootstrap
    }

    public func removeRoleMember(roleID: String, userID: String, server: SavedServer) async throws {
        guard var bootstrap = bootstraps[server.id],
              let role = bootstrap.roles.first(where: { $0.id == roleID })
        else {
            throw CocoaError(.fileNoSuchFile)
        }
        guard !role.isEveryone else {
            throw CocoaError(.fileWriteNoPermission)
        }
        if role.isSystem {
            let count = usersIncludingCurrent(in: bootstrap)
                .filter { $0.roles.contains(where: { $0.id == roleID }) }
                .count
            guard count > 1 else {
                throw CocoaError(.fileWriteNoPermission)
            }
        }
        applyRoleMembership(role: role, userID: userID, isMember: false, in: &bootstrap)
        bootstraps[server.id] = bootstrap
    }

    public func uploadEmoji(name: String, data: Data, filename: String, mimeType: String, server: SavedServer) async throws -> Emoji {
        guard var bootstrap = bootstraps[server.id] else {
            throw CocoaError(.fileNoSuchFile)
        }
        let emoji = Emoji(
            id: "emoji_preview_\(bootstrap.emojis.count + 1)",
            name: name,
            imageUrl: "/api/files/emojis/\(name)_preview/64.png",
            createdAt: .now
        )
        bootstrap.emojis.removeAll { $0.name == name || $0.id == emoji.id }
        bootstrap.emojis.append(emoji)
        bootstrap.emojis.sort { $0.name.localizedCaseInsensitiveCompare($1.name) == .orderedAscending }
        bootstraps[server.id] = bootstrap
        _ = data
        _ = filename
        _ = mimeType
        return emoji
    }

    public func deleteEmoji(emojiID: String, server: SavedServer) async throws {
        guard var bootstrap = bootstraps[server.id] else {
            throw CocoaError(.fileNoSuchFile)
        }
        bootstrap.emojis.removeAll { $0.id == emojiID }
        bootstraps[server.id] = bootstrap
    }

    public func messages(for roomID: String, before: String? = nil, server: SavedServer) async throws -> [Message] {
        messagesByServerAndRoom[server.id]?[roomID] ?? []
    }

    public func sendMessage(_ content: String, attachments: [MessageAttachmentUpload], to roomID: String, server: SavedServer) async throws -> Message {
        let history = messagesByServerAndRoom[server.id]?[roomID] ?? []
        let nextID = "msg_\(history.count + 1_000)"
        let createdAt = Date.now
        let messageAttachments = attachments.enumerated().map { index, attachment in
            MessageAttachment(
                id: "att_\(nextID)_\(index)",
                messageID: nextID,
                fileName: attachment.filename,
                contentType: attachment.mimeType,
                sizeBytes: Int64(attachment.data.count),
                kind: Self.attachmentKind(for: attachment.mimeType),
                url: "/api/files/message-attachments/\(roomID)/\(attachment.filename)",
                createdAt: createdAt
            )
        }
        let message = Message(
            id: nextID,
            roomID: roomID,
            userID: server.userID,
            username: server.username,
            content: content,
            createdAt: createdAt,
            attachments: messageAttachments
        )
        messagesByServerAndRoom[server.id, default: [:]][roomID, default: []].append(message)
        return message
    }

    private static func attachmentKind(for mimeType: String) -> MessageAttachmentKind {
        let normalized = mimeType.lowercased()
        if normalized.hasPrefix("image/") { return .image }
        if normalized.hasPrefix("video/") { return .video }
        return .file
    }

    public func findOrCreateConversation(memberIDs: [String], server: SavedServer) async throws -> Conversation {
        guard var bootstrap = bootstraps[server.id] else {
            throw CocoaError(.fileNoSuchFile)
        }

        let normalizedIDs = Set(memberIDs + [server.userID])
        if let existing = bootstrap.conversations.first(where: { Set($0.members.map(\.id)) == normalizedIDs }) {
            return existing
        }

        let members = bootstrap.users
            .filter { normalizedIDs.contains($0.id) }
            .sorted { $0.username.localizedCaseInsensitiveCompare($1.username) == .orderedAscending }
        let otherNames = members
            .filter { $0.id != server.userID }
            .map(\.username)
        let roomID = "room_dm_\(bootstrap.conversations.count + 1)"
        let room = Room(
            id: roomID,
            name: otherNames.isEmpty ? "Direct Message" : otherNames.joined(separator: ", "),
            type: .dm,
            position: bootstrap.conversations.count,
            createdAt: .now
        )
        let conversation = Conversation(room: room, members: members)
        bootstrap.conversations.append(conversation)
        bootstraps[server.id] = bootstrap
        messagesByServerAndRoom[server.id, default: [:]][room.id] = []
        return conversation
    }

    public func addConversationMembers(roomID: String, userIDs: [String], server: SavedServer) async throws -> Conversation {
        guard var bootstrap = bootstraps[server.id],
              let index = bootstrap.conversations.firstIndex(where: { $0.room.id == roomID })
        else {
            throw CocoaError(.fileNoSuchFile)
        }

        let existingIDs = Set(bootstrap.conversations[index].members.map(\.id))
        let addedMembers = bootstrap.users.filter { userIDs.contains($0.id) && !existingIDs.contains($0.id) }
        let members = (bootstrap.conversations[index].members + addedMembers)
            .sorted { $0.username.localizedCaseInsensitiveCompare($1.username) == .orderedAscending }
        let updated = Conversation(room: bootstrap.conversations[index].room, members: members)
        bootstrap.conversations[index] = updated
        bootstraps[server.id] = bootstrap
        return updated
    }

    public func deleteMessage(messageID: String, roomID: String, server: SavedServer) async throws {
        messagesByServerAndRoom[server.id, default: [:]][roomID, default: []].removeAll { $0.id == messageID }
    }

    public func toggleReaction(emoji: String, messageID: String, roomID: String, server: SavedServer) async throws -> ToggleReactionResponse {
        ToggleReactionResponse(added: true, reactions: [Reaction(emoji: emoji, count: 1, userIDs: [server.userID])])
    }

    public func markRoomRead(roomID: String, lastReadMessageID: String, server: SavedServer) async throws {}

    public func voiceToken(roomName: String, server: SavedServer) async throws -> VoiceTokenResponse {
        VoiceTokenResponse(token: "preview-livekit-token", wsURL: "ws://127.0.0.1:7880")
    }

    public func listVoiceParticipants(roomID: String, server: SavedServer) async throws -> [VoiceParticipant] {
        if let participants = voiceParticipantsByServerAndRoom[server.id]?[roomID] {
            return participants
        }
        guard let bootstrap = bootstraps[server.id],
              bootstrap.rooms.contains(where: { $0.id == roomID && $0.type == .voice })
        else { return [] }
        return [
            VoiceParticipant(identity: server.username, sid: server.userID, isMuted: false),
            VoiceParticipant(identity: "alex", sid: "preview-alex", isMuted: true),
        ]
    }

    public func joinVoice(roomID: String, server: SavedServer) async throws {
        let participant = VoiceParticipant(identity: server.username, sid: server.userID, isMuted: false)
        var participants = voiceParticipantsByServerAndRoom[server.id, default: [:]][roomID, default: []]
        participants.removeAll { $0.identity == participant.identity }
        participants.append(participant)
        voiceParticipantsByServerAndRoom[server.id, default: [:]][roomID] = participants
    }

    public func leaveVoice(roomID: String, server: SavedServer) async throws {
        voiceParticipantsByServerAndRoom[server.id, default: [:]][roomID, default: []]
            .removeAll { $0.identity == server.username }
    }

    public func reportVoiceTrackStatus(roomID: String, status: VoiceTrackStatus, server: SavedServer) async throws {
        var participants = voiceParticipantsByServerAndRoom[server.id, default: [:]][roomID, default: []]
        if let index = participants.firstIndex(where: { $0.identity == status.identity }) {
            participants[index] = VoiceParticipant(
                identity: participants[index].identity,
                sid: participants[index].sid,
                isMuted: status.isMuted,
                isCameraOn: status.isCameraOn,
                isScreenSharing: status.isScreenSharing,
                isDeafened: status.isDeafened
            )
        }
        voiceParticipantsByServerAndRoom[server.id, default: [:]][roomID] = participants
    }

    public func listVolumePreferences(server: SavedServer) async throws -> [VolumePreference] {
        volumePreferencesByServer[server.id, default: [:]].map {
            VolumePreference(targetUsername: $0.key, volume: $0.value)
        }
    }

    public func setVolumePreference(targetUsername: String, volume: Int, server: SavedServer) async throws {
        volumePreferencesByServer[server.id, default: [:]][targetUsername] = volume
    }

    public func uploadAvatar(data: Data, filename: String, mimeType: String, server: SavedServer) async throws -> User {
        guard var bootstrap = bootstraps[server.id] else {
            throw CocoaError(.fileNoSuchFile)
        }
        let updated = User(
            id: bootstrap.user.id,
            username: bootstrap.user.username,
            createdAt: bootstrap.user.createdAt,
            lastSeenAt: bootstrap.user.lastSeenAt,
            avatarURL: URL(string: "/api/files/avatars/\(bootstrap.user.id).png"),
            nameplate: bootstrap.user.nameplate,
            roles: bootstrap.user.roles
        )
        applyUpdatedUser(updated, to: &bootstrap)
        bootstraps[server.id] = bootstrap
        return updated
    }

    public func deleteAvatar(server: SavedServer) async throws -> User {
        guard var bootstrap = bootstraps[server.id] else {
            throw CocoaError(.fileNoSuchFile)
        }
        let updated = User(
            id: bootstrap.user.id,
            username: bootstrap.user.username,
            createdAt: bootstrap.user.createdAt,
            lastSeenAt: bootstrap.user.lastSeenAt,
            avatarURL: nil,
            nameplate: bootstrap.user.nameplate,
            roles: bootstrap.user.roles
        )
        applyUpdatedUser(updated, to: &bootstrap)
        bootstraps[server.id] = bootstrap
        return updated
    }

    public func updateNameplate(_ nameplate: String, server: SavedServer) async throws -> User {
        guard var bootstrap = bootstraps[server.id] else {
            throw CocoaError(.fileNoSuchFile)
        }
        let updated = User(
            id: bootstrap.user.id,
            username: bootstrap.user.username,
            createdAt: bootstrap.user.createdAt,
            lastSeenAt: bootstrap.user.lastSeenAt,
            avatarURL: bootstrap.user.avatarURL,
            nameplate: nameplate.isEmpty ? nil : nameplate,
            roles: bootstrap.user.roles
        )
        applyUpdatedUser(updated, to: &bootstrap)
        bootstraps[server.id] = bootstrap
        return updated
    }

    public func registerAPNSDeviceToken(_ token: String, environment: String, server: SavedServer) async throws {}

    public func unregisterAPNSDeviceToken(_ token: String, environment: String, server: SavedServer) async throws {}

    private func applyUpdatedUser(_ updated: User, to bootstrap: inout ServerBootstrap) {
        if bootstrap.user.id == updated.id {
            bootstrap.user = updated
        }
        if let index = bootstrap.users.firstIndex(where: { $0.id == updated.id }) {
            bootstrap.users[index] = updated
        } else {
            bootstrap.users.append(updated)
        }
        for conversationIndex in bootstrap.conversations.indices {
            var members = bootstrap.conversations[conversationIndex].members
            if let memberIndex = members.firstIndex(where: { $0.id == updated.id }) {
                members[memberIndex] = updated
                bootstrap.conversations[conversationIndex] = Conversation(
                    room: bootstrap.conversations[conversationIndex].room,
                    members: members
                )
            }
        }
    }
}

public final class InMemoryGlobalEventsService: GlobalEventsService, @unchecked Sendable {
    private let lock = NSLock()
    private var continuations: [String: AsyncStream<GlobalEventsOutput>.Continuation] = [:]

    public init() {}

    public func events(server: SavedServer) -> AsyncStream<GlobalEventsOutput> {
        let (stream, continuation) = AsyncStream.makeStream(of: GlobalEventsOutput.self)
        lock.lock()
        continuations[server.id] = continuation
        lock.unlock()
        continuation.onTermination = { [weak self] _ in
            guard let self else { return }
            self.lock.lock()
            self.continuations[server.id] = nil
            self.lock.unlock()
        }
        return stream
    }

    public func send(_ output: GlobalEventsOutput) {
        lock.lock()
        let continuations = Array(continuations.values)
        lock.unlock()
        continuations.forEach { $0.yield(output) }
    }

    public func send(_ output: GlobalEventsOutput, serverID: String) {
        lock.lock()
        let continuation = continuations[serverID]
        lock.unlock()
        continuation?.yield(output)
    }
}

public final class InMemoryRoomEventsService: RoomEventsService, @unchecked Sendable {
    private let lock = NSLock()
    private var continuation: AsyncStream<RoomEventsOutput>.Continuation?

    public init() {}

    public func events(server: SavedServer, roomID: String) -> AsyncStream<RoomEventsOutput> {
        let (stream, continuation) = AsyncStream.makeStream(of: RoomEventsOutput.self)
        lock.lock()
        self.continuation = continuation
        lock.unlock()
        return stream
    }

    public func send(_ output: RoomEventsOutput) {
        lock.lock()
        let cont = continuation
        lock.unlock()
        cont?.yield(output)
    }
}

public struct InMemoryAuthService: AuthService {
    public init() {}

    public func probeServer(url: URL) async throws -> ServerInfo {
        ServerInfo(name: "Preview Server")
    }

    public func login(url: URL, username: String, password: String, rememberMe: Bool = true) async throws -> LoginResponse {
        let user = User(id: "user_1", username: username, createdAt: .now)
        return LoginResponse(user: user, token: "preview-token")
    }

    public func signup(url: URL, username: String, password: String, rememberMe: Bool = true) async throws -> LoginResponse {
        let user = User(id: "user_1", username: username, createdAt: .now)
        return LoginResponse(user: user, token: "preview-token")
    }

    public func logout(url: URL, token: String) async throws {}
}

private extension BlabCore.Category {
    func withPosition(_ position: Int) -> BlabCore.Category {
        BlabCore.Category(id: id, name: name, position: position, isSystem: isSystem, createdAt: createdAt)
    }
}

private func usersIncludingCurrent(in bootstrap: ServerBootstrap) -> [User] {
    var users = bootstrap.users
    if let index = users.firstIndex(where: { $0.id == bootstrap.user.id }) {
        users[index] = bootstrap.user
    } else {
        users.append(bootstrap.user)
    }
    return users
}

private func applyRoleDefinition(_ role: Role, in bootstrap: inout ServerBootstrap) {
    updateUserCopies(roleID: role.id, in: &bootstrap) { user in
        user.withRoleDefinition(role)
    }
}

private func applyRoleRemoval(roleID: String, in bootstrap: inout ServerBootstrap) {
    updateUserCopies(roleID: roleID, in: &bootstrap) { user in
        user.withoutRole(roleID)
    }
}

private func applyRoleMembership(role: Role, userID: String, isMember: Bool, in bootstrap: inout ServerBootstrap) {
    updateUserCopies(userID: userID, in: &bootstrap) { user in
        isMember ? user.withRoleDefinition(role) : user.withoutRole(role.id)
    }
}

private func updateUserCopies(roleID: String, in bootstrap: inout ServerBootstrap, transform: (User) -> User) {
    updateUserCopies(in: &bootstrap, where: { $0.roles.contains { $0.id == roleID } }, transform: transform)
}

private func updateUserCopies(userID: String, in bootstrap: inout ServerBootstrap, transform: (User) -> User) {
    updateUserCopies(in: &bootstrap, where: { $0.id == userID }, transform: transform)
}

private func updateUserCopies(in bootstrap: inout ServerBootstrap, where shouldUpdate: (User) -> Bool, transform: (User) -> User) {
    if shouldUpdate(bootstrap.user) {
        bootstrap.user = transform(bootstrap.user)
    }
    for index in bootstrap.users.indices where shouldUpdate(bootstrap.users[index]) {
        bootstrap.users[index] = transform(bootstrap.users[index])
    }
    for conversationIndex in bootstrap.conversations.indices {
        var members = bootstrap.conversations[conversationIndex].members
        var changed = false
        for memberIndex in members.indices where shouldUpdate(members[memberIndex]) {
            members[memberIndex] = transform(members[memberIndex])
            changed = true
        }
        if changed {
            bootstrap.conversations[conversationIndex] = Conversation(
                room: bootstrap.conversations[conversationIndex].room,
                members: members
            )
        }
    }
}

private extension User {
    func withRoleDefinition(_ role: Role) -> User {
        let userRole = UserRole(id: role.id, name: role.name, color: role.color, icon: role.icon, position: role.position)
        var nextRoles = roles.filter { $0.id != role.id }
        nextRoles.append(userRole)
        return withRoles(nextRoles.sorted { $0.position < $1.position })
    }

    func withoutRole(_ roleID: String) -> User {
        withRoles(roles.filter { $0.id != roleID })
    }

    func withRoles(_ roles: [UserRole]) -> User {
        User(
            id: id,
            username: username,
            createdAt: createdAt,
            lastSeenAt: lastSeenAt,
            avatarURL: avatarURL,
            nameplate: nameplate,
            roles: roles
        )
    }
}

private extension Role {
    func withPosition(_ position: Int) -> Role {
        Role(
            id: id,
            name: name,
            color: color,
            icon: icon,
            position: position,
            displaySeparately: displaySeparately,
            mentionable: mentionable,
            isSystem: isSystem,
            isEveryone: isEveryone,
            permissions: permissions,
            createdAt: createdAt
        )
    }
}

private extension Room {
    func withPosition(_ position: Int) -> Room {
        Room(
            id: id,
            name: name,
            type: type,
            position: position,
            audioQuality: audioQuality,
            categoryID: categoryID,
            createdAt: createdAt
        )
    }
}
