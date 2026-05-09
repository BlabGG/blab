import XCTest
import BlabCore
import BlabNet
@testable import BlabFeatures

@MainActor
final class AppModelWebSocketTests: XCTestCase {
    private actor TestAppBadgeService: AppBadgeService {
        private var counts: [Int] = []

        func setBadgeCount(_ count: Int) async throws {
            counts.append(count)
        }

        func recordedCounts() -> [Int] {
            counts
        }
    }

    private func makeModel(
        servers: [SavedServer] = [PreviewFixtures.savedServer],
        bootstrap: ServerBootstrap = PreviewFixtures.bootstrap,
        bootstraps: [String: ServerBootstrap]? = nil,
        messagesByRoom: [String: [Message]] = PreviewFixtures.messagesByRoom,
        globalEvents: InMemoryGlobalEventsService = InMemoryGlobalEventsService(),
        roomEvents: InMemoryRoomEventsService = InMemoryRoomEventsService(),
        appBadgeService: AppBadgeService = TestAppBadgeService()
    ) -> (AppModel, InMemoryGlobalEventsService, InMemoryRoomEventsService) {
        let deps = AppDependencies(
            environment: .preview,
            sessionStore: InMemorySessionStore(servers: servers),
            serverService: InMemoryServerService(
                bootstraps: bootstraps ?? [PreviewFixtures.savedServer.id: bootstrap],
                messagesByRoom: messagesByRoom
            ),
            authService: InMemoryAuthService(),
            globalEventsService: globalEvents,
            roomEventsService: roomEvents,
            appBadgeService: appBadgeService
        )
        return (AppModel(dependencies: deps), globalEvents, roomEvents)
    }

    private func waitForEventStreams() async {
        await Task.yield()
        try? await Task.sleep(for: .milliseconds(50))
    }

    private func secondaryServer() -> SavedServer {
        SavedServer(
            url: URL(string: "http://secondary.test")!,
            name: "Secondary",
            token: "secondary-token",
            username: "dan",
            userID: "user_1",
            order: 1
        )
    }

    private func readBootstrap() -> ServerBootstrap {
        var bootstrap = PreviewFixtures.bootstrap
        bootstrap.readPositions = [
            RoomUnread(roomID: "room_general", lastReadMessageID: "msg_3", latestMessageID: "msg_3"),
            RoomUnread(roomID: "room_ios", lastReadMessageID: "msg_4", latestMessageID: "msg_4"),
        ]
        bootstrap.mentionCounts = [:]
        return bootstrap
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
        XCTAssertEqual(model.roomSections.first(where: { $0.id == "cat_new" })?.rooms, [])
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

    func testRolesReorderedUpdatesUserRoleCopies() async {
        var bootstrap = PreviewFixtures.bootstrap
        let adminRole = Role(
            id: "role_admin",
            name: "Admin",
            color: "#e74c3c",
            position: 1,
            permissions: RolePermissions(manageRoles: true),
            createdAt: .distantPast
        )
        let modRole = Role(
            id: "role_mod",
            name: "Mod",
            color: "#22c55e",
            position: 2,
            createdAt: .distantPast
        )
        bootstrap.roles = [
            Role(id: "role_everyone", name: "@everyone", position: 0, isSystem: true, isEveryone: true, createdAt: .distantPast),
            adminRole,
            modRole,
        ]
        bootstrap.users = [
            User(id: "user_1", username: "dan", createdAt: .distantPast),
            User(
                id: "user_2",
                username: "alex",
                createdAt: .distantPast,
                roles: [
                    UserRole(id: "role_admin", name: "Admin", color: "#e74c3c", position: 1),
                    UserRole(id: "role_mod", name: "Mod", color: "#22c55e", position: 2),
                ]
            ),
        ]
        let (model, globalEvents, _) = makeModel(bootstrap: bootstrap)
        await model.start()
        await waitForEventStreams()

        globalEvents.send(.event(.rolesReordered(RolesReorderedPayload(roleIDs: ["role_mod", "role_everyone", "role_admin"]))))
        await Task.yield()
        try? await Task.sleep(for: .milliseconds(200))

        guard case .loaded(let updatedBootstrap) = model.bootstrapState,
              let updatedUser = updatedBootstrap.users.first(where: { $0.id == "user_2" })
        else {
            return XCTFail("Expected loaded bootstrap")
        }
        XCTAssertEqual(updatedBootstrap.roles.first(where: { $0.id == "role_mod" })?.position, 0)
        XCTAssertEqual(updatedUser.roles.first(where: { $0.id == "role_mod" })?.position, 0)
        XCTAssertEqual(updatedUser.roles.first(where: { $0.id == "role_admin" })?.position, 2)
    }

    func testVoiceEventsUpdateParticipantPresence() async {
        let (model, globalEvents, _) = makeModel()
        await model.start()
        await waitForEventStreams()

        globalEvents.send(.event(.voiceParticipantJoined(VoiceParticipantPayload(roomID: "room_voice", identity: "sam"))))
        await Task.yield()
        try? await Task.sleep(for: .milliseconds(200))

        XCTAssertTrue(model.voiceParticipantsByRoom["room_voice"]?.contains(where: { $0.identity == "sam" }) == true)

        globalEvents.send(.event(.voiceTrackStatusChanged(VoiceTrackStatusPayload(
            roomID: "room_voice",
            identity: "sam",
            isMuted: true,
            isCameraOn: true,
            isScreenSharing: false,
            isDeafened: true
        ))))
        await Task.yield()
        try? await Task.sleep(for: .milliseconds(200))

        let updated = model.voiceParticipantsByRoom["room_voice"]?.first { $0.identity == "sam" }
        XCTAssertEqual(updated?.isMuted, true)
        XCTAssertEqual(updated?.isCameraOn, true)
        XCTAssertEqual(updated?.isDeafened, true)

        globalEvents.send(.event(.voiceParticipantLeft(VoiceParticipantPayload(roomID: "room_voice", identity: "sam"))))
        await Task.yield()
        try? await Task.sleep(for: .milliseconds(200))

        XCTAssertFalse(model.voiceParticipantsByRoom["room_voice"]?.contains(where: { $0.identity == "sam" }) == true)
    }

    func testLeavingSelectedVoiceRoomRemovesCurrentUserFromParticipantCount() async {
        let (model, _, _) = makeModel()
        await model.start()
        model.configureForPreview(roomID: "room_voice")

        XCTAssertEqual(model.voiceParticipantsByRoom["room_voice"]?.map(\.identity), ["dan", "alex"])

        await model.leaveVoice()

        XCTAssertEqual(model.voiceParticipantsByRoom["room_voice"]?.map(\.identity), ["alex"])
    }

    func testLeavingVoiceRoomIgnoresStaleCurrentUserVoiceEvents() async {
        let (model, globalEvents, _) = makeModel()
        await model.start()
        await waitForEventStreams()
        model.configureForPreview(roomID: "room_voice")

        await model.leaveVoice()

        globalEvents.send(.event(.voiceTrackStatusChanged(VoiceTrackStatusPayload(
            roomID: "room_voice",
            identity: "dan",
            isMuted: true,
            isCameraOn: false,
            isScreenSharing: false,
            isDeafened: false
        ))))
        globalEvents.send(.event(.voiceParticipantJoined(VoiceParticipantPayload(roomID: "room_voice", identity: "dan"))))

        await Task.yield()
        try? await Task.sleep(for: .milliseconds(200))

        XCTAssertFalse(model.voiceParticipantsByRoom["room_voice"]?.contains(where: { $0.identity == "dan" }) == true)
    }

    func testVoiceParticipantRefreshIgnoresStaleServerResults() async {
        let primary = PreviewFixtures.savedServer
        let secondary = secondaryServer()
        let service = DelayedVoiceParticipantsService(
            bootstraps: [
                primary.id: PreviewFixtures.bootstrap,
                secondary.id: PreviewFixtures.bootstrap,
            ],
            participantsByServerAndRoom: [
                primary.id: [
                    "room_voice": [VoiceParticipant(identity: "stale", sid: "stale")],
                ],
                secondary.id: [
                    "room_voice": [VoiceParticipant(identity: "current", sid: "current")],
                ],
            ],
            delayedServerID: primary.id
        )
        let model = AppModel(dependencies: AppDependencies(
            environment: .preview,
            sessionStore: InMemorySessionStore(servers: [primary, secondary]),
            serverService: service,
            authService: InMemoryAuthService(),
            globalEventsService: InMemoryGlobalEventsService(),
            roomEventsService: InMemoryRoomEventsService()
        ))
        model.configureForPreview(servers: [primary, secondary], bootstrap: PreviewFixtures.bootstrap, roomID: nil, messages: nil)

        let staleRefresh = Task {
            await model.selectServer(primary.id)
        }
        await service.waitForDelayedList()
        await model.selectServer(secondary.id)
        await staleRefresh.value

        XCTAssertEqual(model.selectedServer?.id, secondary.id)
        XCTAssertEqual(model.voiceParticipantsByRoom["room_voice"]?.map(\.identity), ["current"])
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

    func testInactiveServerNewMessageShowsServerUnreadDot() async {
        let primary = PreviewFixtures.savedServer
        let secondary = secondaryServer()
        let secondaryBootstrap = readBootstrap()
        let (model, globalEvents, _) = makeModel(
            servers: [primary, secondary],
            bootstraps: [
                primary.id: PreviewFixtures.bootstrap,
                secondary.id: secondaryBootstrap,
            ]
        )
        await model.start()
        await waitForEventStreams()

        globalEvents.send(.event(.newMessage(NewMessageNotification(
            roomID: "room_general",
            msgID: "msg_8",
            userID: "user_2"
        ))), serverID: secondary.id)

        await Task.yield()
        try? await Task.sleep(for: .milliseconds(200))

        XCTAssertTrue(model.serverHasUnread(for: secondary))
        XCTAssertEqual(model.serverUnreadCount(for: secondary), 0)
    }

    func testInactiveServerMentionShowsServerMentionCount() async {
        let primary = PreviewFixtures.savedServer
        let secondary = secondaryServer()
        let secondaryBootstrap = readBootstrap()
        let (model, globalEvents, _) = makeModel(
            servers: [primary, secondary],
            bootstraps: [
                primary.id: PreviewFixtures.bootstrap,
                secondary.id: secondaryBootstrap,
            ]
        )
        await model.start()
        await waitForEventStreams()

        globalEvents.send(.event(.newMessage(NewMessageNotification(
            roomID: "room_general",
            msgID: "msg_8",
            userID: "user_2",
            mentions: ["user_1"]
        ))), serverID: secondary.id)

        await Task.yield()
        try? await Task.sleep(for: .milliseconds(200))

        XCTAssertTrue(model.serverHasUnread(for: secondary))
        XCTAssertEqual(model.serverUnreadCount(for: secondary), 1)
    }

    func testInactiveServerOwnMessageDoesNotShowUnread() async {
        let primary = PreviewFixtures.savedServer
        let secondary = secondaryServer()
        let secondaryBootstrap = readBootstrap()
        let (model, globalEvents, _) = makeModel(
            servers: [primary, secondary],
            bootstraps: [
                primary.id: PreviewFixtures.bootstrap,
                secondary.id: secondaryBootstrap,
            ]
        )
        await model.start()
        await waitForEventStreams()

        globalEvents.send(.event(.newMessage(NewMessageNotification(
            roomID: "room_general",
            msgID: "msg_8",
            userID: "user_1",
            mentions: ["user_1"]
        ))), serverID: secondary.id)

        await Task.yield()
        try? await Task.sleep(for: .milliseconds(200))

        XCTAssertFalse(model.serverHasUnread(for: secondary))
        XCTAssertEqual(model.serverUnreadCount(for: secondary), 0)
    }

    func testSelectingUnreadServerClearsServerUnreadState() async {
        let primary = PreviewFixtures.savedServer
        let secondary = secondaryServer()
        let secondaryBootstrap = readBootstrap()
        let (model, globalEvents, _) = makeModel(
            servers: [primary, secondary],
            bootstraps: [
                primary.id: PreviewFixtures.bootstrap,
                secondary.id: secondaryBootstrap,
            ]
        )
        await model.start()
        await waitForEventStreams()

        globalEvents.send(.event(.newMessage(NewMessageNotification(
            roomID: "room_general",
            msgID: "msg_8",
            userID: "user_2",
            mentions: ["user_1"]
        ))), serverID: secondary.id)

        await Task.yield()
        try? await Task.sleep(for: .milliseconds(200))
        XCTAssertEqual(model.serverUnreadCount(for: secondary), 1)

        await model.selectServer(secondary.id)

        XCTAssertFalse(model.serverHasUnread(for: secondary))
        XCTAssertEqual(model.serverUnreadCount(for: secondary), 0)
    }

    func testInactiveServerReconnectRefetchesUnreadSummary() async {
        let primary = PreviewFixtures.savedServer
        let secondary = secondaryServer()
        var secondaryBootstrap = PreviewFixtures.bootstrap
        secondaryBootstrap.readPositions = [
            RoomUnread(roomID: "room_general", lastReadMessageID: "msg_2", latestMessageID: "msg_8"),
        ]
        secondaryBootstrap.mentionCounts = ["room_general": 2]
        let (model, globalEvents, _) = makeModel(
            servers: [primary, secondary],
            bootstraps: [
                primary.id: PreviewFixtures.bootstrap,
                secondary.id: secondaryBootstrap,
            ]
        )
        await model.start()
        await waitForEventStreams()

        globalEvents.send(.reconnected, serverID: secondary.id)

        await Task.yield()
        try? await Task.sleep(for: .milliseconds(200))

        XCTAssertTrue(model.serverHasUnread(for: secondary))
        XCTAssertEqual(model.serverUnreadCount(for: secondary), 2)
    }

    func testAppBadgeCountsMentionsAcrossActiveAndInactiveServers() async {
        let primary = PreviewFixtures.savedServer
        let secondary = secondaryServer()
        var primaryBootstrap = PreviewFixtures.bootstrap
        primaryBootstrap.mentionCounts = ["room_general": 3]
        var secondaryBootstrap = PreviewFixtures.bootstrap
        secondaryBootstrap.readPositions = [
            RoomUnread(roomID: "room_general", lastReadMessageID: "msg_2", latestMessageID: "msg_8"),
        ]
        secondaryBootstrap.mentionCounts = ["room_general": 2]
        let badgeService = TestAppBadgeService()
        let (model, _, _) = makeModel(
            servers: [primary, secondary],
            bootstraps: [
                primary.id: primaryBootstrap,
                secondary.id: secondaryBootstrap,
            ],
            appBadgeService: badgeService
        )

        await model.start()
        await waitForEventStreams()
        try? await Task.sleep(for: .milliseconds(200))

        let counts = await badgeService.recordedCounts()
        XCTAssertEqual(counts.last, 5)
    }

    func testAppBadgeShowsAttentionWhenUnreadExistsWithoutMentions() async {
        let primary = PreviewFixtures.savedServer
        let secondary = secondaryServer()
        var primaryBootstrap = PreviewFixtures.bootstrap
        primaryBootstrap.readPositions = [
            RoomUnread(roomID: "room_general", lastReadMessageID: "msg_3", latestMessageID: "msg_3"),
        ]
        primaryBootstrap.mentionCounts = [:]
        var secondaryBootstrap = PreviewFixtures.bootstrap
        secondaryBootstrap.readPositions = [
            RoomUnread(roomID: "room_general", lastReadMessageID: "msg_2", latestMessageID: "msg_8"),
        ]
        secondaryBootstrap.mentionCounts = [:]
        let badgeService = TestAppBadgeService()
        let (model, _, _) = makeModel(
            servers: [primary, secondary],
            bootstraps: [
                primary.id: primaryBootstrap,
                secondary.id: secondaryBootstrap,
            ],
            appBadgeService: badgeService
        )

        await model.start()
        await waitForEventStreams()
        try? await Task.sleep(for: .milliseconds(200))

        let counts = await badgeService.recordedCounts()
        XCTAssertEqual(counts.last, 1)
    }

    func testAppBadgeClearsWhenNoMentionsOrUnreadRemain() async {
        let primary = PreviewFixtures.savedServer
        var primaryBootstrap = PreviewFixtures.bootstrap
        primaryBootstrap.readPositions = [
            RoomUnread(roomID: "room_general", lastReadMessageID: "msg_3", latestMessageID: "msg_3"),
        ]
        primaryBootstrap.mentionCounts = [:]
        let badgeService = TestAppBadgeService()
        let (model, _, _) = makeModel(
            servers: [primary],
            bootstrap: primaryBootstrap,
            appBadgeService: badgeService
        )

        await model.start()
        await waitForEventStreams()
        try? await Task.sleep(for: .milliseconds(200))

        let counts = await badgeService.recordedCounts()
        XCTAssertEqual(counts.last, 0)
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

    func testRoomNewMessageClearsUnreadSeparatorForAnySender() async {
        let (model, _, roomEvents) = makeModel()
        await model.start()
        await model.selectRoom("room_general")

        XCTAssertEqual(model.unreadSeparatorAfterMessageID, "msg_2")

        await Task.yield()
        try? await Task.sleep(for: .milliseconds(50))

        let message = Message(
            id: "msg_8",
            roomID: "room_general",
            userID: "user_2",
            username: "alex",
            content: "fresh context",
            createdAt: .now
        )

        roomEvents.send(.event(.newMessage(message)))

        await Task.yield()
        try? await Task.sleep(for: .milliseconds(200))

        XCTAssertNil(model.unreadSeparatorAfterMessageID)
        XCTAssertFalse(model.showsUnreadSeparatorAtTimelineStart)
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

private actor DelayedVoiceParticipantsService: ServerService {
    private let bootstraps: [String: ServerBootstrap]
    private let participantsByServerAndRoom: [String: [String: [VoiceParticipant]]]
    private let delayedServerID: String
    private var delayedListContinuations: [CheckedContinuation<Void, Never>] = []
    private var didStartDelayedList = false

    init(
        bootstraps: [String: ServerBootstrap],
        participantsByServerAndRoom: [String: [String: [VoiceParticipant]]],
        delayedServerID: String
    ) {
        self.bootstraps = bootstraps
        self.participantsByServerAndRoom = participantsByServerAndRoom
        self.delayedServerID = delayedServerID
    }

    func bootstrap(for server: SavedServer) async throws -> ServerBootstrap {
        guard let bootstrap = bootstraps[server.id] else {
            throw CocoaError(.fileNoSuchFile)
        }
        return bootstrap
    }

    func waitForDelayedList() async {
        if didStartDelayedList { return }
        await withCheckedContinuation { continuation in
            delayedListContinuations.append(continuation)
        }
    }

    func messages(for roomID: String, before: String?, server: SavedServer) async throws -> [Message] {
        []
    }

    func sendMessage(_ content: String, attachments: [MessageAttachmentUpload], to roomID: String, server: SavedServer) async throws -> Message {
        Message(id: "sent", roomID: roomID, userID: server.userID, username: server.username, content: content, createdAt: .now)
    }

    func findOrCreateConversation(memberIDs: [String], server: SavedServer) async throws -> Conversation {
        throw CocoaError(.featureUnsupported)
    }

    func addConversationMembers(roomID: String, userIDs: [String], server: SavedServer) async throws -> Conversation {
        throw CocoaError(.featureUnsupported)
    }

    func deleteMessage(messageID: String, roomID: String, server: SavedServer) async throws {}

    func toggleReaction(emoji: String, messageID: String, roomID: String, server: SavedServer) async throws -> ToggleReactionResponse {
        ToggleReactionResponse(added: true, reactions: [])
    }

    func markRoomRead(roomID: String, lastReadMessageID: String, server: SavedServer) async throws {}

    func voiceToken(roomName: String, server: SavedServer) async throws -> VoiceTokenResponse {
        VoiceTokenResponse(token: "token", wsURL: "ws://127.0.0.1:7880")
    }

    func listVoiceParticipants(roomID: String, server: SavedServer) async throws -> [VoiceParticipant] {
        if server.id == delayedServerID {
            didStartDelayedList = true
            delayedListContinuations.forEach { $0.resume() }
            delayedListContinuations = []
            try? await Task.sleep(for: .milliseconds(150))
        }
        return participantsByServerAndRoom[server.id]?[roomID] ?? []
    }

    func joinVoice(roomID: String, server: SavedServer) async throws {}

    func leaveVoice(roomID: String, server: SavedServer) async throws {}

    func reportVoiceTrackStatus(roomID: String, status: VoiceTrackStatus, server: SavedServer) async throws {}

    func listVolumePreferences(server: SavedServer) async throws -> [VolumePreference] {
        []
    }

    func setVolumePreference(targetUsername: String, volume: Int, server: SavedServer) async throws {}

    func registerAPNSDeviceToken(_ token: String, environment: String, server: SavedServer) async throws {}

    func unregisterAPNSDeviceToken(_ token: String, environment: String, server: SavedServer) async throws {}
}
