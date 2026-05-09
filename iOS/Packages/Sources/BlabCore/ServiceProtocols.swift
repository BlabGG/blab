import Foundation

public protocol SessionStore: Sendable {
    func loadSavedServers() async throws -> [SavedServer]
    func activeServerURL() async throws -> URL?
    func addServer(_ server: SavedServer) async throws
    func removeServer(url: URL) async throws
    func updateServer(url: URL, updates: SavedServerUpdate) async throws
    func setActiveServerURL(_ url: URL?) async throws
}

public protocol ServerService: Sendable {
    func bootstrap(for server: SavedServer) async throws -> ServerBootstrap
    func updateServerSettings(serverName: String, systemChannelID: String, server: SavedServer) async throws -> ServerSettings
    func uploadServerBanner(data: Data, filename: String, mimeType: String, server: SavedServer) async throws -> ServerSettings
    func deleteServerBanner(server: SavedServer) async throws -> ServerSettings
    func uploadServerIcon(data: Data, filename: String, mimeType: String, server: SavedServer) async throws -> ServerSettings
    func deleteServerIcon(server: SavedServer) async throws -> ServerSettings
    func createCategory(name: String, server: SavedServer) async throws -> Category
    func updateCategory(categoryID: String, name: String, server: SavedServer) async throws -> Category
    func deleteCategory(categoryID: String, server: SavedServer) async throws
    func reorderCategories(categoryIDs: [String], server: SavedServer) async throws
    func createRoom(name: String, type: RoomKind, categoryID: String?, server: SavedServer) async throws -> Room
    func updateRoom(roomID: String, name: String, audioQuality: String?, categoryID: String?, server: SavedServer) async throws -> Room
    func deleteRoom(roomID: String, server: SavedServer) async throws
    func reorderRooms(roomIDs: [String], server: SavedServer) async throws
    func createRole(_ mutation: RoleMutation, server: SavedServer) async throws -> Role
    func updateRole(roleID: String, mutation: RoleMutation, server: SavedServer) async throws -> Role
    func deleteRole(roleID: String, server: SavedServer) async throws
    func reorderRoles(roleIDs: [String], server: SavedServer) async throws
    func listRoleMembers(roleID: String, server: SavedServer) async throws -> [String]
    func addRoleMember(roleID: String, userID: String, server: SavedServer) async throws
    func removeRoleMember(roleID: String, userID: String, server: SavedServer) async throws
    func uploadEmoji(name: String, data: Data, filename: String, mimeType: String, server: SavedServer) async throws -> Emoji
    func deleteEmoji(emojiID: String, server: SavedServer) async throws
    func messages(for roomID: String, before: String?, server: SavedServer) async throws -> [Message]
    func sendMessage(_ content: String, attachments: [MessageAttachmentUpload], to roomID: String, server: SavedServer) async throws -> Message
    func findOrCreateConversation(memberIDs: [String], server: SavedServer) async throws -> Conversation
    func addConversationMembers(roomID: String, userIDs: [String], server: SavedServer) async throws -> Conversation
    func deleteMessage(messageID: String, roomID: String, server: SavedServer) async throws
    func toggleReaction(emoji: String, messageID: String, roomID: String, server: SavedServer) async throws -> ToggleReactionResponse
    func markRoomRead(roomID: String, lastReadMessageID: String, server: SavedServer) async throws
    func voiceToken(roomName: String, server: SavedServer) async throws -> VoiceTokenResponse
    func listVoiceParticipants(roomID: String, server: SavedServer) async throws -> [VoiceParticipant]
    func joinVoice(roomID: String, server: SavedServer) async throws
    func leaveVoice(roomID: String, server: SavedServer) async throws
    func reportVoiceTrackStatus(roomID: String, status: VoiceTrackStatus, server: SavedServer) async throws
    func listVolumePreferences(server: SavedServer) async throws -> [VolumePreference]
    func setVolumePreference(targetUsername: String, volume: Int, server: SavedServer) async throws
    func uploadAvatar(data: Data, filename: String, mimeType: String, server: SavedServer) async throws -> User
    func deleteAvatar(server: SavedServer) async throws -> User
    func updateNameplate(_ nameplate: String, server: SavedServer) async throws -> User
    func registerAPNSDeviceToken(_ token: String, environment: String, server: SavedServer) async throws
    func unregisterAPNSDeviceToken(_ token: String, environment: String, server: SavedServer) async throws
}

public extension ServerService {
    func sendMessage(_ content: String, to roomID: String, server: SavedServer) async throws -> Message {
        try await sendMessage(content, attachments: [], to: roomID, server: server)
    }

    func updateServerSettings(serverName: String, systemChannelID: String, server: SavedServer) async throws -> ServerSettings {
        throw CocoaError(.featureUnsupported)
    }

    func uploadServerBanner(data: Data, filename: String, mimeType: String, server: SavedServer) async throws -> ServerSettings {
        throw CocoaError(.featureUnsupported)
    }

    func deleteServerBanner(server: SavedServer) async throws -> ServerSettings {
        throw CocoaError(.featureUnsupported)
    }

    func uploadServerIcon(data: Data, filename: String, mimeType: String, server: SavedServer) async throws -> ServerSettings {
        throw CocoaError(.featureUnsupported)
    }

    func deleteServerIcon(server: SavedServer) async throws -> ServerSettings {
        throw CocoaError(.featureUnsupported)
    }

    func createCategory(name: String, server: SavedServer) async throws -> Category {
        throw CocoaError(.featureUnsupported)
    }

    func updateCategory(categoryID: String, name: String, server: SavedServer) async throws -> Category {
        throw CocoaError(.featureUnsupported)
    }

    func deleteCategory(categoryID: String, server: SavedServer) async throws {
        throw CocoaError(.featureUnsupported)
    }

    func reorderCategories(categoryIDs: [String], server: SavedServer) async throws {
        throw CocoaError(.featureUnsupported)
    }

    func createRoom(name: String, type: RoomKind, categoryID: String?, server: SavedServer) async throws -> Room {
        throw CocoaError(.featureUnsupported)
    }

    func updateRoom(roomID: String, name: String, audioQuality: String?, categoryID: String?, server: SavedServer) async throws -> Room {
        throw CocoaError(.featureUnsupported)
    }

    func deleteRoom(roomID: String, server: SavedServer) async throws {
        throw CocoaError(.featureUnsupported)
    }

    func reorderRooms(roomIDs: [String], server: SavedServer) async throws {
        throw CocoaError(.featureUnsupported)
    }

    func createRole(_ mutation: RoleMutation, server: SavedServer) async throws -> Role {
        throw CocoaError(.featureUnsupported)
    }

    func updateRole(roleID: String, mutation: RoleMutation, server: SavedServer) async throws -> Role {
        throw CocoaError(.featureUnsupported)
    }

    func deleteRole(roleID: String, server: SavedServer) async throws {
        throw CocoaError(.featureUnsupported)
    }

    func reorderRoles(roleIDs: [String], server: SavedServer) async throws {
        throw CocoaError(.featureUnsupported)
    }

    func listRoleMembers(roleID: String, server: SavedServer) async throws -> [String] {
        throw CocoaError(.featureUnsupported)
    }

    func addRoleMember(roleID: String, userID: String, server: SavedServer) async throws {
        throw CocoaError(.featureUnsupported)
    }

    func removeRoleMember(roleID: String, userID: String, server: SavedServer) async throws {
        throw CocoaError(.featureUnsupported)
    }

    func uploadEmoji(name: String, data: Data, filename: String, mimeType: String, server: SavedServer) async throws -> Emoji {
        throw CocoaError(.featureUnsupported)
    }

    func deleteEmoji(emojiID: String, server: SavedServer) async throws {
        throw CocoaError(.featureUnsupported)
    }

    func voiceToken(roomName: String, server: SavedServer) async throws -> VoiceTokenResponse {
        throw CocoaError(.featureUnsupported)
    }

    func listVoiceParticipants(roomID: String, server: SavedServer) async throws -> [VoiceParticipant] {
        []
    }

    func joinVoice(roomID: String, server: SavedServer) async throws {}

    func leaveVoice(roomID: String, server: SavedServer) async throws {}

    func reportVoiceTrackStatus(roomID: String, status: VoiceTrackStatus, server: SavedServer) async throws {}

    func listVolumePreferences(server: SavedServer) async throws -> [VolumePreference] {
        []
    }

    func setVolumePreference(targetUsername: String, volume: Int, server: SavedServer) async throws {}

    func uploadAvatar(data: Data, filename: String, mimeType: String, server: SavedServer) async throws -> User {
        throw CocoaError(.featureUnsupported)
    }

    func deleteAvatar(server: SavedServer) async throws -> User {
        throw CocoaError(.featureUnsupported)
    }

    func updateNameplate(_ nameplate: String, server: SavedServer) async throws -> User {
        throw CocoaError(.featureUnsupported)
    }
}

public protocol AuthService: Sendable {
    func probeServer(url: URL) async throws -> ServerInfo
    func login(url: URL, username: String, password: String, rememberMe: Bool) async throws -> LoginResponse
    func signup(url: URL, username: String, password: String, rememberMe: Bool) async throws -> LoginResponse
    func logout(url: URL, token: String) async throws
}

public enum GlobalEventsOutput: Sendable {
    case event(ServerEvent)
    case reconnected
}

public enum RoomEventsOutput: Sendable {
    case event(RoomEvent)
}

public protocol GlobalEventsService: Sendable {
    func events(server: SavedServer) -> AsyncStream<GlobalEventsOutput>
}

public protocol RoomEventsService: Sendable {
    func events(server: SavedServer, roomID: String) -> AsyncStream<RoomEventsOutput>
}
