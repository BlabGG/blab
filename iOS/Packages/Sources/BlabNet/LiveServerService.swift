import Foundation
import BlabCore

public struct LiveServerService: ServerService {
    public init() {}

    public func bootstrap(for server: SavedServer) async throws -> ServerBootstrap {
        let api = BlabAPI(client: APIClient(baseURL: server.url, token: server.token))
        return try await api.bootstrap()
    }

    public func messages(for roomID: String, before: String? = nil, server: SavedServer) async throws -> [Message] {
        let api = BlabAPI(client: APIClient(baseURL: server.url, token: server.token))
        return try await api.listMessages(roomID: roomID, before: before)
    }

    public func sendMessage(_ content: String, to roomID: String, server: SavedServer) async throws -> Message {
        let api = BlabAPI(client: APIClient(baseURL: server.url, token: server.token))
        return try await api.sendMessage(content, to: roomID)
    }

    public func findOrCreateConversation(memberIDs: [String], server: SavedServer) async throws -> Conversation {
        let api = BlabAPI(client: APIClient(baseURL: server.url, token: server.token))
        return try await api.findOrCreateConversation(memberIDs: memberIDs)
    }

    public func addConversationMembers(roomID: String, userIDs: [String], server: SavedServer) async throws -> Conversation {
        let api = BlabAPI(client: APIClient(baseURL: server.url, token: server.token))
        return try await api.addConversationMembers(roomID: roomID, userIDs: userIDs)
    }

    public func deleteMessage(messageID: String, roomID: String, server: SavedServer) async throws {
        let api = BlabAPI(client: APIClient(baseURL: server.url, token: server.token))
        try await api.deleteMessage(messageID: messageID, roomID: roomID)
    }

    public func toggleReaction(emoji: String, messageID: String, roomID: String, server: SavedServer) async throws -> ToggleReactionResponse {
        let api = BlabAPI(client: APIClient(baseURL: server.url, token: server.token))
        return try await api.toggleReaction(emoji: emoji, messageID: messageID, roomID: roomID)
    }

    public func markRoomRead(roomID: String, lastReadMessageID: String, server: SavedServer) async throws {
        let api = BlabAPI(client: APIClient(baseURL: server.url, token: server.token))
        try await api.markRoomRead(roomID: roomID, lastReadMessageID: lastReadMessageID)
    }

    public func voiceToken(roomName: String, server: SavedServer) async throws -> VoiceTokenResponse {
        let api = BlabAPI(client: APIClient(baseURL: server.url, token: server.token))
        return try await api.voiceToken(roomName: roomName)
    }

    public func listVoiceParticipants(roomID: String, server: SavedServer) async throws -> [VoiceParticipant] {
        let api = BlabAPI(client: APIClient(baseURL: server.url, token: server.token))
        return try await api.listVoiceParticipants(roomID: roomID)
    }

    public func joinVoice(roomID: String, server: SavedServer) async throws {
        let api = BlabAPI(client: APIClient(baseURL: server.url, token: server.token))
        try await api.joinVoice(roomID: roomID)
    }

    public func leaveVoice(roomID: String, server: SavedServer) async throws {
        let api = BlabAPI(client: APIClient(baseURL: server.url, token: server.token))
        try await api.leaveVoice(roomID: roomID)
    }

    public func reportVoiceTrackStatus(roomID: String, status: VoiceTrackStatus, server: SavedServer) async throws {
        let api = BlabAPI(client: APIClient(baseURL: server.url, token: server.token))
        try await api.reportVoiceTrackStatus(roomID: roomID, status: status)
    }

    public func listVolumePreferences(server: SavedServer) async throws -> [VolumePreference] {
        let api = BlabAPI(client: APIClient(baseURL: server.url, token: server.token))
        return try await api.listVolumePreferences()
    }

    public func setVolumePreference(targetUsername: String, volume: Int, server: SavedServer) async throws {
        let api = BlabAPI(client: APIClient(baseURL: server.url, token: server.token))
        try await api.setVolumePreference(targetUsername: targetUsername, volume: volume)
    }

    public func uploadAvatar(data: Data, filename: String, mimeType: String, server: SavedServer) async throws -> User {
        let api = BlabAPI(client: APIClient(baseURL: server.url, token: server.token))
        return try await api.uploadAvatar(data: data, filename: filename, mimeType: mimeType)
    }

    public func deleteAvatar(server: SavedServer) async throws -> User {
        let api = BlabAPI(client: APIClient(baseURL: server.url, token: server.token))
        return try await api.deleteAvatar()
    }

    public func updateNameplate(_ nameplate: String, server: SavedServer) async throws -> User {
        let api = BlabAPI(client: APIClient(baseURL: server.url, token: server.token))
        return try await api.updateNameplate(nameplate)
    }

    public func registerAPNSDeviceToken(_ token: String, environment: String, server: SavedServer) async throws {
        let api = BlabAPI(client: APIClient(baseURL: server.url, token: server.token))
        try await api.registerAPNSDeviceToken(token, environment: environment)
    }

    public func unregisterAPNSDeviceToken(_ token: String, environment: String, server: SavedServer) async throws {
        let api = BlabAPI(client: APIClient(baseURL: server.url, token: server.token))
        try await api.unregisterAPNSDeviceToken(token, environment: environment)
    }
}
