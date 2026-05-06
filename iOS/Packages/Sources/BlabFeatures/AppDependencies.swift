import Foundation
import UserNotifications
#if canImport(UIKit)
import UIKit
#endif
import BlabCore

public protocol AppBadgeService: Sendable {
    func setBadgeCount(_ count: Int) async throws
}

public actor LiveAppBadgeService: AppBadgeService {
    private var hasRequestedAuthorization = false

    public init() {}

    public func setBadgeCount(_ count: Int) async throws {
        #if !os(macOS)
        let center = UNUserNotificationCenter.current()
        if count > 0 {
            try await requestBadgeAuthorizationIfNeeded(center: center)
        }
        let setBadgeError: Error?
        do {
            try await center.setBadgeCount(count)
            setBadgeError = nil
        } catch {
            setBadgeError = error
        }
        await MainActor.run {
            UIApplication.shared.applicationIconBadgeNumber = count
        }
        if let setBadgeError {
            throw setBadgeError
        }
        #endif
    }

    #if !os(macOS)
    private func requestBadgeAuthorizationIfNeeded(center: UNUserNotificationCenter) async throws {
        let settings = await center.notificationSettings()
        if settings.authorizationStatus == .notDetermined && !hasRequestedAuthorization {
            hasRequestedAuthorization = true
            _ = try await center.requestAuthorization(options: [.alert, .sound, .badge])
        }
    }
    #endif
}

public struct AppDependencies: Sendable {
    public let environment: AppEnvironment
    public let sessionStore: SessionStore
    public let serverService: ServerService
    public let authService: AuthService
    public let globalEventsService: GlobalEventsService
    public let roomEventsService: RoomEventsService
    public let appBadgeService: AppBadgeService
    public let errorReporter: AppErrorReporting

    public init(
        environment: AppEnvironment,
        sessionStore: SessionStore,
        serverService: ServerService,
        authService: AuthService,
        globalEventsService: GlobalEventsService,
        roomEventsService: RoomEventsService,
        appBadgeService: AppBadgeService = LiveAppBadgeService(),
        errorReporter: AppErrorReporting = OSLogAppErrorReporter()
    ) {
        self.environment = environment
        self.sessionStore = sessionStore
        self.serverService = serverService
        self.authService = authService
        self.globalEventsService = globalEventsService
        self.roomEventsService = roomEventsService
        self.appBadgeService = appBadgeService
        self.errorReporter = errorReporter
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
        case roomDetails(roomID: String)
        case serverSettings
        case rolesSettings
        case emojiSettings
        case createCategory
    case createChannel(categoryID: String?)
    case categorySettings(categoryID: String)
    case channelSettings(roomID: String)
    case createDM
    case addDMMembers(roomID: String)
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
