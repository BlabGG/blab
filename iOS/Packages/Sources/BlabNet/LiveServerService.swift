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
}
