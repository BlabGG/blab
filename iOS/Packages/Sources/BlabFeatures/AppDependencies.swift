import Foundation
import BlabCore

public protocol SessionStore: Sendable {
    func loadSavedServers() async throws -> [SavedServer]
}

public protocol ServerService: Sendable {
    func bootstrap(for server: SavedServer) async throws -> ServerBootstrap
    func messages(for roomID: String, server: SavedServer) async throws -> [Message]
    func sendMessage(_ content: String, to roomID: String, server: SavedServer) async throws -> Message
}

public struct AppDependencies: Sendable {
    public let environment: AppEnvironment
    public let sessionStore: SessionStore
    public let serverService: ServerService

    public init(environment: AppEnvironment, sessionStore: SessionStore, serverService: ServerService) {
        self.environment = environment
        self.sessionStore = sessionStore
        self.serverService = serverService
    }

    public static func localScaffold(environment: AppEnvironment) -> AppDependencies {
        AppDependencies(
            environment: environment,
            sessionStore: InMemorySessionStore(servers: [PreviewFixtures.savedServer]),
            serverService: InMemoryServerService(
                bootstraps: [PreviewFixtures.savedServer.id: PreviewFixtures.bootstrap],
                messagesByRoom: PreviewFixtures.messagesByRoom
            )
        )
    }
}

public enum AppRoute: Hashable, Sendable {
    case room(serverID: String, roomID: String)
}

public struct RoomListSection: Identifiable, Equatable, Sendable {
    public let id: String
    public let title: String
    public let rooms: [Room]

    public init(id: String, title: String, rooms: [Room]) {
        self.id = id
        self.title = title
        self.rooms = rooms
    }
}
