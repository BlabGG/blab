import Foundation
import BlabCore

public actor InMemorySessionStore: SessionStore {
    private let servers: [SavedServer]

    public init(servers: [SavedServer]) {
        self.servers = servers
    }

    public func loadSavedServers() async throws -> [SavedServer] {
        servers
    }
}

public actor InMemoryServerService: ServerService {
    private let bootstraps: [String: ServerBootstrap]
    private var messagesByServerAndRoom: [String: [String: [Message]]]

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

    public func messages(for roomID: String, server: SavedServer) async throws -> [Message] {
        messagesByServerAndRoom[server.id]?[roomID] ?? []
    }

    public func sendMessage(_ content: String, to roomID: String, server: SavedServer) async throws -> Message {
        let history = messagesByServerAndRoom[server.id]?[roomID] ?? []
        let nextID = "msg_\(history.count + 1_000)"
        let message = Message(
            id: nextID,
            roomID: roomID,
            userID: server.userID,
            username: server.username,
            content: content,
            createdAt: .now
        )
        messagesByServerAndRoom[server.id, default: [:]][roomID, default: []].append(message)
        return message
    }
}
