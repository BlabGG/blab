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
        if let order = updates.order { servers[index].order = order }
    }

    public func setActiveServerURL(_ url: URL?) async throws {
        activeURL = url
    }
}

public actor InMemoryServerService: ServerService {
    private var bootstraps: [String: ServerBootstrap]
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

    public func setBootstrap(_ bootstrap: ServerBootstrap, for serverID: String) {
        bootstraps[serverID] = bootstrap
    }

    public func messages(for roomID: String, before: String? = nil, server: SavedServer) async throws -> [Message] {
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

    public func deleteMessage(messageID: String, roomID: String, server: SavedServer) async throws {
        messagesByServerAndRoom[server.id, default: [:]][roomID, default: []].removeAll { $0.id == messageID }
    }

    public func toggleReaction(emoji: String, messageID: String, roomID: String, server: SavedServer) async throws -> ToggleReactionResponse {
        ToggleReactionResponse(added: true, reactions: [Reaction(emoji: emoji, count: 1, userIDs: [server.userID])])
    }

    public func markRoomRead(roomID: String, lastReadMessageID: String, server: SavedServer) async throws {}

    public func registerAPNSDeviceToken(_ token: String, environment: String, server: SavedServer) async throws {}

    public func unregisterAPNSDeviceToken(_ token: String, environment: String, server: SavedServer) async throws {}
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
