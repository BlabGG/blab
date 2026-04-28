import Foundation
import BlabCore

public struct AppDependencies: Sendable {
    public let environment: AppEnvironment
    public let sessionStore: SessionStore
    public let serverService: ServerService
    public let authService: AuthService
    public let globalEventsService: GlobalEventsService
    public let roomEventsService: RoomEventsService

    public init(
        environment: AppEnvironment,
        sessionStore: SessionStore,
        serverService: ServerService,
        authService: AuthService,
        globalEventsService: GlobalEventsService,
        roomEventsService: RoomEventsService
    ) {
        self.environment = environment
        self.sessionStore = sessionStore
        self.serverService = serverService
        self.authService = authService
        self.globalEventsService = globalEventsService
        self.roomEventsService = roomEventsService
    }

    public static func localScaffold(environment: AppEnvironment) -> AppDependencies {
        AppDependencies(
            environment: environment,
            sessionStore: InMemorySessionStore(servers: [PreviewFixtures.savedServer]),
            serverService: InMemoryServerService(
                bootstraps: [PreviewFixtures.savedServer.id: PreviewFixtures.bootstrap],
                messagesByRoom: PreviewFixtures.messagesByRoom
            ),
            authService: InMemoryAuthService(),
            globalEventsService: InMemoryGlobalEventsService(),
            roomEventsService: InMemoryRoomEventsService()
        )
    }

    public static func unreadUITestScaffold(environment: AppEnvironment) -> AppDependencies {
        var bootstrap = PreviewFixtures.bootstrap
        bootstrap.readPositions = [
            RoomUnread(roomID: "room_general", lastReadMessageID: "msg_2", latestMessageID: "msg_7"),
            RoomUnread(roomID: "room_ios", lastReadMessageID: "msg_4", latestMessageID: "msg_4"),
        ]
        bootstrap.mentionCounts = [:]

        return AppDependencies(
            environment: environment,
            sessionStore: InMemorySessionStore(servers: [PreviewFixtures.savedServer]),
            serverService: InMemoryServerService(
                bootstraps: [PreviewFixtures.savedServer.id: bootstrap],
                messagesByRoom: PreviewFixtures.messagesByRoom
            ),
            authService: InMemoryAuthService(),
            globalEventsService: InMemoryGlobalEventsService(),
            roomEventsService: InMemoryRoomEventsService()
        )
    }
}

public enum AppRoute: Hashable, Sendable {
    case server(serverID: String)
    case room(serverID: String, roomID: String)
}

public enum AppSheet: Identifiable, Hashable, Sendable {
    case createCategory
    case createChannel(categoryID: String?)
    case createDM
    case addServer
    case addServerWithURL(url: URL, serverName: String?)
    case reAuth(serverURL: URL, serverName: String)
    case userSettings

    public var id: Int { hashValue }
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
