import XCTest
import BlabCore
import BlabNet
@testable import BlabFeatures

@MainActor
final class AppModelTests: XCTestCase {
    func testStartLoadsFirstServerAndInitialTimeline() async {
        let model = AppModel(dependencies: .localScaffold(environment: .preview))

        await model.start()

        XCTAssertEqual(model.savedServers.count, 1)
        XCTAssertEqual(model.selectedServer?.name, "Blab Local")
        XCTAssertEqual(model.selectedRoom?.id, "room_general")

        guard case let .loaded(messages) = model.timelineState else {
            return XCTFail("Expected loaded timeline")
        }

        XCTAssertEqual(messages.count, 3)
    }

    func testSendDraftAppendsMessageAndClearsComposer() async {
        let model = AppModel(dependencies: .localScaffold(environment: .preview))
        await model.start()

        model.draftMessage = "Shipping the vertical slice"
        await model.sendDraft()

        guard case let .loaded(messages) = model.timelineState else {
            return XCTFail("Expected loaded timeline")
        }

        XCTAssertEqual(messages.last?.content, "Shipping the vertical slice")
        XCTAssertTrue(model.draftMessage.isEmpty)
    }

    func testStartRestoresActiveServer() async {
        let serverA = SavedServer(
            url: URL(string: "http://a.test")!,
            name: "Server A", token: "t1", username: "u1", userID: "id1", order: 0
        )
        let serverB = SavedServer(
            url: URL(string: "http://b.test")!,
            name: "Server B", token: "t2", username: "u2", userID: "id2", order: 1
        )
        let store = InMemorySessionStore(servers: [serverA, serverB])
        try! await store.setActiveServerURL(serverB.url)

        let bootstraps = [
            serverA.id: PreviewFixtures.bootstrap,
            serverB.id: PreviewFixtures.bootstrap,
        ]
        let model = AppModel(dependencies: AppDependencies(
            environment: .preview,
            sessionStore: store,
            serverService: InMemoryServerService(
                bootstraps: bootstraps,
                messagesByRoom: PreviewFixtures.messagesByRoom
            ),
            authService: InMemoryAuthService(),
            globalEventsService: InMemoryGlobalEventsService(),
            roomEventsService: InMemoryRoomEventsService()
        ))

        await model.start()

        XCTAssertEqual(model.selectedServer?.name, "Server B")
    }

    func testSelectServerHandles401() async {
        let server = PreviewFixtures.savedServer
        let store = InMemorySessionStore(servers: [server])
        let failingService = Unauthorized401ServerService()

        let model = AppModel(dependencies: AppDependencies(
            environment: .preview,
            sessionStore: store,
            serverService: failingService,
            authService: InMemoryAuthService(),
            globalEventsService: InMemoryGlobalEventsService(),
            roomEventsService: InMemoryRoomEventsService()
        ))

        await model.start()

        guard case let .failed(message) = model.bootstrapState else {
            return XCTFail("Expected failed state")
        }
        XCTAssertTrue(message.contains("expired"), "Message was: \(message)")

        let updated = try! await store.loadSavedServers()
        XCTAssertEqual(updated.first?.token, "")
    }

    func testStartWithNoServersPresentsAddServerSheet() async {
        let store = InMemorySessionStore(servers: [])
        let model = AppModel(dependencies: AppDependencies(
            environment: .preview,
            sessionStore: store,
            serverService: InMemoryServerService(bootstraps: [:], messagesByRoom: [:]),
            authService: InMemoryAuthService(),
            globalEventsService: InMemoryGlobalEventsService(),
            roomEventsService: InMemoryRoomEventsService()
        ))

        await model.start()

        XCTAssertEqual(model.presentedSheet, .addServer)
    }

    func testAddServerViaAuthenticateFlow() async {
        let store = InMemorySessionStore(servers: [])
        let serverService = InMemoryServerService(
            bootstraps: ["http://test.server" : PreviewFixtures.bootstrap],
            messagesByRoom: PreviewFixtures.messagesByRoom
        )
        let model = AppModel(dependencies: AppDependencies(
            environment: .preview,
            sessionStore: store,
            serverService: serverService,
            authService: InMemoryAuthService(),
            globalEventsService: InMemoryGlobalEventsService(),
            roomEventsService: InMemoryRoomEventsService()
        ))

        try! await model.authenticate(
            url: URL(string: "http://test.server")!,
            serverName: "Test Server",
            username: "testuser",
            password: "password123",
            mode: .login
        )

        XCTAssertEqual(model.savedServers.count, 1)
        XCTAssertEqual(model.savedServers.first?.name, "Test Server")
        XCTAssertEqual(model.savedServers.first?.username, "testuser")
        XCTAssertNil(model.presentedSheet)
    }

    func testRemoveLastServerPresentsAddServerSheet() async {
        let model = AppModel(dependencies: .localScaffold(environment: .preview))
        await model.start()

        XCTAssertEqual(model.savedServers.count, 1)

        let serverURL = model.savedServers.first!.url
        await model.removeServer(serverURL)

        XCTAssertTrue(model.savedServers.isEmpty)
        XCTAssertEqual(model.presentedSheet, .addServer)
    }
}

private actor Unauthorized401ServerService: ServerService {
    func bootstrap(for server: SavedServer) async throws -> ServerBootstrap {
        throw APIError.httpError(statusCode: 401, body: "Unauthorized")
    }

    func messages(for roomID: String, server: SavedServer) async throws -> [Message] {
        []
    }

    func sendMessage(_ content: String, to roomID: String, server: SavedServer) async throws -> Message {
        throw APIError.httpError(statusCode: 401, body: "Unauthorized")
    }
}
