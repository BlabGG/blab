import Foundation

public protocol SessionStore: Sendable {
    func loadSavedServers() async throws -> [SavedServer]
}

public protocol ServerService: Sendable {
    func bootstrap(for server: SavedServer) async throws -> ServerBootstrap
    func messages(for roomID: String, server: SavedServer) async throws -> [Message]
    func sendMessage(_ content: String, to roomID: String, server: SavedServer) async throws -> Message
}

public protocol AuthService: Sendable {
    func probeServer(url: URL) async throws -> ServerInfo
    func login(url: URL, username: String, password: String) async throws -> LoginResponse
    func signup(url: URL, username: String, password: String) async throws -> LoginResponse
}
