import XCTest
import BlabCore
import BlabNet
@testable import BlabFeatures

@MainActor
final class AppModelWebSocketTests: XCTestCase {

    private func makeModel(
        bootstrap: ServerBootstrap = PreviewFixtures.bootstrap,
        messagesByRoom: [String: [Message]] = PreviewFixtures.messagesByRoom,
        globalEvents: InMemoryGlobalEventsService = InMemoryGlobalEventsService(),
        roomEvents: InMemoryRoomEventsService = InMemoryRoomEventsService()
    ) -> (AppModel, InMemoryGlobalEventsService, InMemoryRoomEventsService) {
        let deps = AppDependencies(
            environment: .preview,
            sessionStore: InMemorySessionStore(servers: [PreviewFixtures.savedServer]),
            serverService: InMemoryServerService(
                bootstraps: [PreviewFixtures.savedServer.id: bootstrap],
                messagesByRoom: messagesByRoom
            ),
            authService: InMemoryAuthService(),
            globalEventsService: globalEvents,
            roomEventsService: roomEvents
        )
        return (AppModel(dependencies: deps), globalEvents, roomEvents)
    }

    private func waitForEventStreams() async {
        await Task.yield()
        try? await Task.sleep(for: .milliseconds(50))
    }

    // MARK: - Global Events

    func testRoomCreatedAddsRoom() async {
        let (model, globalEvents, _) = makeModel()
        await model.start()
        await waitForEventStreams()

        let newRoom = Room(id: "room_new", name: "new-room", type: .text, position: 5, categoryID: "cat_build", createdAt: .now)
        globalEvents.send(.event(.roomCreated(newRoom)))

        // Allow the event to propagate
        await Task.yield()
        try? await Task.sleep(for: .milliseconds(200))

        guard case .loaded(let bootstrap) = model.bootstrapState else {
            return XCTFail("Expected loaded bootstrap")
        }
        XCTAssertTrue(bootstrap.rooms.contains(where: { $0.id == "room_new" }))
    }

    func testRoomDeletedRemovesRoom() async {
        let (model, globalEvents, _) = makeModel()
        await model.start()
        await waitForEventStreams()

        globalEvents.send(.event(.roomDeleted(RoomDeletedPayload(roomID: "room_ios"))))

        await Task.yield()
        try? await Task.sleep(for: .milliseconds(200))

        guard case .loaded(let bootstrap) = model.bootstrapState else {
            return XCTFail("Expected loaded bootstrap")
        }
        XCTAssertFalse(bootstrap.rooms.contains(where: { $0.id == "room_ios" }))
    }

    func testCategoryCreatedAddsCategory() async {
        let (model, globalEvents, _) = makeModel()
        await model.start()
        await waitForEventStreams()

        let newCat = Category(id: "cat_new", name: "New Cat", position: 5, isSystem: false, createdAt: .now)
        globalEvents.send(.event(.categoryCreated(newCat)))

        await Task.yield()
        try? await Task.sleep(for: .milliseconds(200))

        guard case .loaded(let bootstrap) = model.bootstrapState else {
            return XCTFail("Expected loaded bootstrap")
        }
        XCTAssertTrue(bootstrap.categories.contains(where: { $0.id == "cat_new" }))
    }

    func testUserUpdatedMutatesUser() async {
        let (model, globalEvents, _) = makeModel()
        await model.start()
        await waitForEventStreams()

        let updatedUser = User(id: "user_2", username: "alex_renamed", createdAt: .distantPast)
        globalEvents.send(.event(.userUpdated(updatedUser)))

        await Task.yield()
        try? await Task.sleep(for: .milliseconds(200))

        guard case .loaded(let bootstrap) = model.bootstrapState else {
            return XCTFail("Expected loaded bootstrap")
        }
        let user = bootstrap.users.first(where: { $0.id == "user_2" })
        XCTAssertEqual(user?.username, "alex_renamed")
    }

    func testServerSettingsUpdated() async {
        let (model, globalEvents, _) = makeModel()
        await model.start()
        await waitForEventStreams()

        let newSettings = ServerSettings(serverName: "Renamed Server", systemChannelID: "room_general")
        globalEvents.send(.event(.serverSettingsUpdated(newSettings)))

        await Task.yield()
        try? await Task.sleep(for: .milliseconds(200))

        guard case .loaded(let bootstrap) = model.bootstrapState else {
            return XCTFail("Expected loaded bootstrap")
        }
        XCTAssertEqual(bootstrap.serverSettings.serverName, "Renamed Server")
    }

    func testGlobalNewMessageMarksInactiveRoomUnreadWithNumericIDs() async {
        var bootstrap = PreviewFixtures.bootstrap
        bootstrap.readPositions = [
            RoomUnread(roomID: "room_general", lastReadMessageID: "1", latestMessageID: "1"),
        ]
        bootstrap.mentionCounts = [:]
        let (model, globalEvents, _) = makeModel(bootstrap: bootstrap)
        await model.start()
        await waitForEventStreams()

        globalEvents.send(.event(.newMessage(NewMessageNotification(
            roomID: "room_general",
            msgID: "2",
            userID: "user_2"
        ))))

        await Task.yield()
        try? await Task.sleep(for: .milliseconds(200))

        XCTAssertTrue(model.hasUnread(for: "room_general"))
    }

    func testGlobalOwnNewMessageDoesNotMarkReadRoomUnread() async {
        var bootstrap = PreviewFixtures.bootstrap
        bootstrap.readPositions = [
            RoomUnread(roomID: "room_general", lastReadMessageID: "1", latestMessageID: "1"),
        ]
        bootstrap.mentionCounts = [:]
        let (model, globalEvents, _) = makeModel(bootstrap: bootstrap)
        await model.start()
        await waitForEventStreams()

        globalEvents.send(.event(.newMessage(NewMessageNotification(
            roomID: "room_general",
            msgID: "2",
            userID: "user_1"
        ))))

        await Task.yield()
        try? await Task.sleep(for: .milliseconds(200))

        XCTAssertFalse(model.hasUnread(for: "room_general"))
    }

    func testGlobalNewMessageInActiveRoomStaysRead() async {
        var bootstrap = PreviewFixtures.bootstrap
        bootstrap.readPositions = [
            RoomUnread(roomID: "room_general", lastReadMessageID: "1", latestMessageID: "1"),
        ]
        bootstrap.mentionCounts = [:]
        let (model, globalEvents, _) = makeModel(bootstrap: bootstrap)
        await model.start()
        await model.selectRoom("room_general")
        await waitForEventStreams()

        globalEvents.send(.event(.newMessage(NewMessageNotification(
            roomID: "room_general",
            msgID: "8",
            userID: "user_2",
            mentions: ["user_1"]
        ))))

        await Task.yield()
        try? await Task.sleep(for: .milliseconds(200))

        XCTAssertFalse(model.hasUnread(for: "room_general"))
        XCTAssertEqual(model.unreadCount(for: "room_general"), 0)
    }

    // MARK: - Room Events

    func testNewMessageAppendsToTimeline() async {
        let (model, _, roomEvents) = makeModel()
        await model.start()
        await model.selectRoom("room_general")

        // Let the room events task start and register its continuation
        await Task.yield()
        try? await Task.sleep(for: .milliseconds(50))

        let newMsg = Message(
            id: "msg_ws_1", roomID: "room_general", userID: "user_2",
            username: "alex", content: "live message", createdAt: .now
        )
        roomEvents.send(.event(.newMessage(newMsg)))

        await Task.yield()
        try? await Task.sleep(for: .milliseconds(200))

        guard case .loaded(let messages) = model.timelineState else {
            return XCTFail("Expected loaded timeline")
        }
        XCTAssertTrue(messages.contains(where: { $0.id == "msg_ws_1" }))
    }

    func testNewMessageDeduplicates() async {
        let (model, _, roomEvents) = makeModel()
        await model.start()
        await model.selectRoom("room_general")

        guard case .loaded(let before) = model.timelineState else {
            return XCTFail("Expected loaded timeline")
        }

        // Let the room events task start
        await Task.yield()
        try? await Task.sleep(for: .milliseconds(50))

        // Send a message that already exists
        let existingMsg = Message(
            id: "msg_1", roomID: "room_general", userID: "user_2",
            username: "alex", content: "duplicate", createdAt: .now
        )
        roomEvents.send(.event(.newMessage(existingMsg)))

        await Task.yield()
        try? await Task.sleep(for: .milliseconds(200))

        guard case .loaded(let after) = model.timelineState else {
            return XCTFail("Expected loaded timeline")
        }
        XCTAssertEqual(before.count, after.count)
    }

    func testReactionUpdateModifiesMessage() async {
        let (model, _, roomEvents) = makeModel()
        await model.start()
        await model.selectRoom("room_general")

        await Task.yield()
        try? await Task.sleep(for: .milliseconds(50))

        let reactions = [Reaction(emoji: "fire", count: 1, userIDs: ["user_1"])]
        roomEvents.send(.event(.reactionUpdate(messageID: "msg_1", reactions: reactions)))

        await Task.yield()
        try? await Task.sleep(for: .milliseconds(200))

        guard case .loaded(let messages) = model.timelineState else {
            return XCTFail("Expected loaded timeline")
        }
        let msg = messages.first(where: { $0.id == "msg_1" })
        XCTAssertEqual(msg?.reactions.first?.emoji, "fire")
    }

    func testMessageDeletedRemovesFromTimeline() async {
        let (model, _, roomEvents) = makeModel()
        await model.start()
        await model.selectRoom("room_general")

        await Task.yield()
        try? await Task.sleep(for: .milliseconds(50))

        roomEvents.send(.event(.messageDeleted(roomID: "room_general", messageID: "msg_1")))

        await Task.yield()
        try? await Task.sleep(for: .milliseconds(200))

        guard case .loaded(let messages) = model.timelineState else {
            return XCTFail("Expected loaded timeline")
        }
        XCTAssertFalse(messages.contains(where: { $0.id == "msg_1" }))
    }

    // MARK: - Reconnect

    func testReconnectTriggersBootstrapRefetch() async {
        let (model, globalEvents, _) = makeModel()
        await model.start()
        await waitForEventStreams()

        globalEvents.send(.reconnected)

        await Task.yield()
        try? await Task.sleep(for: .milliseconds(200))

        // After reconnect, bootstrap should still be loaded (refetched)
        guard case .loaded = model.bootstrapState else {
            return XCTFail("Expected loaded bootstrap after reconnect")
        }
    }
}
