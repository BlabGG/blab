import Foundation
import BlabCore

public struct LiveServerService: ServerService {
    private let instrumentation: APIClientInstrumentation

    public init(instrumentation: APIClientInstrumentation = .osLog) {
        self.instrumentation = instrumentation
    }

    private func api(for server: SavedServer) -> BlabAPI {
        BlabAPI(client: APIClient(baseURL: server.url, token: server.token, instrumentation: instrumentation))
    }

    public func bootstrap(for server: SavedServer) async throws -> ServerBootstrap {
        let api = api(for: server)
        return try await api.bootstrap()
    }

    public func updateServerSettings(serverName: String, systemChannelID: String, server: SavedServer) async throws -> ServerSettings {
        let api = api(for: server)
        return try await api.updateServerSettings(serverName: serverName, systemChannelID: systemChannelID)
    }

    public func uploadServerBanner(data: Data, filename: String, mimeType: String, server: SavedServer) async throws -> ServerSettings {
        let api = api(for: server)
        return try await api.uploadServerBanner(data: data, filename: filename, mimeType: mimeType)
    }

    public func deleteServerBanner(server: SavedServer) async throws -> ServerSettings {
        let api = api(for: server)
        return try await api.deleteServerBanner()
    }

    public func uploadServerIcon(data: Data, filename: String, mimeType: String, server: SavedServer) async throws -> ServerSettings {
        let api = api(for: server)
        return try await api.uploadServerIcon(data: data, filename: filename, mimeType: mimeType)
    }

    public func deleteServerIcon(server: SavedServer) async throws -> ServerSettings {
        let api = api(for: server)
        return try await api.deleteServerIcon()
    }

    public func createCategory(name: String, server: SavedServer) async throws -> BlabCore.Category {
        let api = api(for: server)
        return try await api.createCategory(name: name)
    }

    public func updateCategory(categoryID: String, name: String, server: SavedServer) async throws -> BlabCore.Category {
        let api = api(for: server)
        return try await api.updateCategory(categoryID: categoryID, name: name)
    }

    public func deleteCategory(categoryID: String, server: SavedServer) async throws {
        let api = api(for: server)
        try await api.deleteCategory(categoryID: categoryID)
    }

    public func reorderCategories(categoryIDs: [String], server: SavedServer) async throws {
        let api = api(for: server)
        try await api.reorderCategories(categoryIDs: categoryIDs)
    }

    public func createRoom(name: String, type: RoomKind, categoryID: String?, server: SavedServer) async throws -> Room {
        let api = api(for: server)
        return try await api.createRoom(name: name, type: type, categoryID: categoryID)
    }

    public func updateRoom(roomID: String, name: String, audioQuality: String?, categoryID: String?, server: SavedServer) async throws -> Room {
        let api = api(for: server)
        return try await api.updateRoom(roomID: roomID, name: name, audioQuality: audioQuality, categoryID: categoryID)
    }

    public func deleteRoom(roomID: String, server: SavedServer) async throws {
        let api = api(for: server)
        try await api.deleteRoom(roomID: roomID)
    }

    public func reorderRooms(roomIDs: [String], server: SavedServer) async throws {
        let api = api(for: server)
        try await api.reorderRooms(roomIDs: roomIDs)
    }

    public func createRole(_ mutation: RoleMutation, server: SavedServer) async throws -> Role {
        let api = api(for: server)
        return try await api.createRole(mutation)
    }

    public func updateRole(roleID: String, mutation: RoleMutation, server: SavedServer) async throws -> Role {
        let api = api(for: server)
        return try await api.updateRole(roleID: roleID, mutation: mutation)
    }

    public func deleteRole(roleID: String, server: SavedServer) async throws {
        let api = api(for: server)
        try await api.deleteRole(roleID: roleID)
    }

    public func reorderRoles(roleIDs: [String], server: SavedServer) async throws {
        let api = api(for: server)
        try await api.reorderRoles(roleIDs: roleIDs)
    }

    public func listRoleMembers(roleID: String, server: SavedServer) async throws -> [String] {
        let api = api(for: server)
        return try await api.listRoleMembers(roleID: roleID)
    }

    public func addRoleMember(roleID: String, userID: String, server: SavedServer) async throws {
        let api = api(for: server)
        try await api.addRoleMember(roleID: roleID, userID: userID)
    }

    public func removeRoleMember(roleID: String, userID: String, server: SavedServer) async throws {
        let api = api(for: server)
        try await api.removeRoleMember(roleID: roleID, userID: userID)
    }

    public func uploadEmoji(name: String, data: Data, filename: String, mimeType: String, server: SavedServer) async throws -> Emoji {
        let api = api(for: server)
        return try await api.uploadEmoji(name: name, data: data, filename: filename, mimeType: mimeType)
    }

    public func deleteEmoji(emojiID: String, server: SavedServer) async throws {
        let api = api(for: server)
        try await api.deleteEmoji(emojiID: emojiID)
    }

    public func messages(for roomID: String, before: String? = nil, server: SavedServer) async throws -> [Message] {
        let api = api(for: server)
        return try await api.listMessages(roomID: roomID, before: before)
    }

    public func sendMessage(_ content: String, attachments: [MessageAttachmentUpload], to roomID: String, server: SavedServer) async throws -> Message {
        let api = api(for: server)
        return try await api.sendMessage(content, attachments: attachments, to: roomID)
    }

    public func findOrCreateConversation(memberIDs: [String], server: SavedServer) async throws -> Conversation {
        let api = api(for: server)
        return try await api.findOrCreateConversation(memberIDs: memberIDs)
    }

    public func addConversationMembers(roomID: String, userIDs: [String], server: SavedServer) async throws -> Conversation {
        let api = api(for: server)
        return try await api.addConversationMembers(roomID: roomID, userIDs: userIDs)
    }

    public func deleteMessage(messageID: String, roomID: String, server: SavedServer) async throws {
        let api = api(for: server)
        try await api.deleteMessage(messageID: messageID, roomID: roomID)
    }

    public func toggleReaction(emoji: String, messageID: String, roomID: String, server: SavedServer) async throws -> ToggleReactionResponse {
        let api = api(for: server)
        return try await api.toggleReaction(emoji: emoji, messageID: messageID, roomID: roomID)
    }

    public func markRoomRead(roomID: String, lastReadMessageID: String, server: SavedServer) async throws {
        let api = api(for: server)
        try await api.markRoomRead(roomID: roomID, lastReadMessageID: lastReadMessageID)
    }

    public func voiceToken(roomName: String, server: SavedServer) async throws -> VoiceTokenResponse {
        let api = api(for: server)
        return try await api.voiceToken(roomName: roomName)
    }

    public func listVoiceParticipants(roomID: String, server: SavedServer) async throws -> [VoiceParticipant] {
        let api = api(for: server)
        return try await api.listVoiceParticipants(roomID: roomID)
    }

    public func joinVoice(roomID: String, server: SavedServer) async throws {
        let api = api(for: server)
        try await api.joinVoice(roomID: roomID)
    }

    public func leaveVoice(roomID: String, server: SavedServer) async throws {
        let api = api(for: server)
        try await api.leaveVoice(roomID: roomID)
    }

    public func reportVoiceTrackStatus(roomID: String, status: VoiceTrackStatus, server: SavedServer) async throws {
        let api = api(for: server)
        try await api.reportVoiceTrackStatus(roomID: roomID, status: status)
    }

    public func listVolumePreferences(server: SavedServer) async throws -> [VolumePreference] {
        let api = api(for: server)
        return try await api.listVolumePreferences()
    }

    public func setVolumePreference(targetUsername: String, volume: Int, server: SavedServer) async throws {
        let api = api(for: server)
        try await api.setVolumePreference(targetUsername: targetUsername, volume: volume)
    }

    public func uploadAvatar(data: Data, filename: String, mimeType: String, server: SavedServer) async throws -> User {
        let api = api(for: server)
        return try await api.uploadAvatar(data: data, filename: filename, mimeType: mimeType)
    }

    public func deleteAvatar(server: SavedServer) async throws -> User {
        let api = api(for: server)
        return try await api.deleteAvatar()
    }

    public func updateNameplate(_ nameplate: String, server: SavedServer) async throws -> User {
        let api = api(for: server)
        return try await api.updateNameplate(nameplate)
    }

    public func registerAPNSDeviceToken(_ token: String, environment: String, server: SavedServer) async throws {
        let api = api(for: server)
        try await api.registerAPNSDeviceToken(token, environment: environment)
    }

    public func unregisterAPNSDeviceToken(_ token: String, environment: String, server: SavedServer) async throws {
        let api = api(for: server)
        try await api.unregisterAPNSDeviceToken(token, environment: environment)
    }
}
