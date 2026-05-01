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
    func messages(for roomID: String, before: String?, server: SavedServer) async throws -> [Message]
    func sendMessage(_ content: String, to roomID: String, server: SavedServer) async throws -> Message
    func findOrCreateConversation(memberIDs: [String], server: SavedServer) async throws -> Conversation
    func addConversationMembers(roomID: String, userIDs: [String], server: SavedServer) async throws -> Conversation
    func deleteMessage(messageID: String, roomID: String, server: SavedServer) async throws
    func toggleReaction(emoji: String, messageID: String, roomID: String, server: SavedServer) async throws -> ToggleReactionResponse
    func markRoomRead(roomID: String, lastReadMessageID: String, server: SavedServer) async throws
    func registerAPNSDeviceToken(_ token: String, environment: String, server: SavedServer) async throws
    func unregisterAPNSDeviceToken(_ token: String, environment: String, server: SavedServer) async throws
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
