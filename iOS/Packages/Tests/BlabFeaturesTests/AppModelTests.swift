import XCTest
import SwiftUI
import BlabCore
import BlabNet
@testable import BlabFeatures

@MainActor
final class AppModelTests: XCTestCase {
    func testStartLoadsFirstServerWithoutAutoSelectingRoom() async {
        let model = AppModel(dependencies: .localScaffold(environment: .preview))

        await model.start()

        XCTAssertEqual(model.savedServers.count, 1)
        XCTAssertEqual(model.selectedServer?.name, "Blab Local")
        XCTAssertNil(model.selectedRoom)
        XCTAssertEqual(model.timelineState, .idle)
    }

    func testSendDraftAppendsMessageAndClearsComposer() async {
        let model = AppModel(dependencies: .localScaffold(environment: .preview))
        await model.start()
        await model.selectRoom("room_general")

        model.draftMessage = "Shipping the vertical slice"
        await model.sendDraft()

        guard case let .loaded(messages) = model.timelineState else {
            return XCTFail("Expected loaded timeline")
        }

        XCTAssertEqual(messages.last?.content, "Shipping the vertical slice")
        XCTAssertTrue(model.draftMessage.isEmpty)
    }

    func testSendDraftAllowsAttachmentsWithoutText() async throws {
        let model = AppModel(dependencies: .localScaffold(environment: .preview))
        await model.start()
        await model.selectRoom("room_general")

        try model.addDraftAttachments([
            MessageAttachmentUpload(data: Data([0x89, 0x50, 0x4E, 0x47]), filename: "photo.png", mimeType: "image/png")
        ])
        await model.sendDraft()

        guard case let .loaded(messages) = model.timelineState else {
            return XCTFail("Expected loaded timeline")
        }

        XCTAssertEqual(messages.last?.content, "")
        XCTAssertEqual(messages.last?.attachments.first?.fileName, "photo.png")
        XCTAssertEqual(messages.last?.attachments.first?.kind, .image)
        XCTAssertTrue(model.draftAttachments.isEmpty)
    }

    func testMessageDeletePermissionMatchesWebRule() async {
        let model = AppModel(dependencies: .localScaffold(environment: .preview))
        await model.start()
        await model.selectRoom("room_general")

        guard case let .loaded(messages) = model.timelineState,
              let ownMessage = messages.first(where: { $0.userID == "user_1" }),
              let otherMessage = messages.first(where: { $0.userID != "user_1" })
        else {
            return XCTFail("Expected preview messages")
        }

        XCTAssertTrue(model.canDeleteMessage(ownMessage))
        XCTAssertFalse(model.canDeleteMessage(otherMessage))
    }

    func testManageMessagesPermissionCanDeleteOtherUsersMessages() async {
        let server = PreviewFixtures.savedServer
        var bootstrap = PreviewFixtures.bootstrap
        bootstrap.user = User(
            id: "user_1",
            username: "dan",
            createdAt: .distantPast,
            roles: [UserRole(id: "role_admin", name: "Admin", color: "#e74c3c", position: 1)]
        )
        let model = AppModel(dependencies: AppDependencies(
            environment: .preview,
            sessionStore: InMemorySessionStore(servers: [server]),
            serverService: InMemoryServerService(
                bootstraps: [server.id: bootstrap],
                messagesByRoom: PreviewFixtures.messagesByRoom
            ),
            authService: InMemoryAuthService(),
            globalEventsService: InMemoryGlobalEventsService(),
            roomEventsService: InMemoryRoomEventsService()
        ))

        await model.start()
        await model.selectRoom("room_general")

        guard case let .loaded(messages) = model.timelineState,
              let otherMessage = messages.first(where: { $0.userID != "user_1" })
        else {
            return XCTFail("Expected preview messages")
        }

        XCTAssertTrue(model.canDeleteMessage(otherMessage))
    }

    func testRoomEditingRequiresManageChannelsPermissionAndSkipsDMs() async {
        let restrictedModel = AppModel(dependencies: .localScaffold(environment: .preview))
        await restrictedModel.start()

        guard let restrictedRoom = restrictedModel.room(withID: "room_general") else {
            return XCTFail("Expected preview room")
        }
        XCTAssertFalse(restrictedModel.canEditRoom(restrictedRoom))

        let server = PreviewFixtures.savedServer
        var bootstrap = PreviewFixtures.bootstrap
        bootstrap.user = User(
            id: "user_1",
            username: "dan",
            createdAt: .distantPast,
            roles: [UserRole(id: "role_admin", name: "Admin", color: "#e74c3c", position: 1)]
        )
        let adminModel = AppModel(dependencies: AppDependencies(
            environment: .preview,
            sessionStore: InMemorySessionStore(servers: [server]),
            serverService: InMemoryServerService(
                bootstraps: [server.id: bootstrap],
                messagesByRoom: PreviewFixtures.messagesByRoom
            ),
            authService: InMemoryAuthService(),
            globalEventsService: InMemoryGlobalEventsService(),
            roomEventsService: InMemoryRoomEventsService()
        ))
        await adminModel.start()

        guard let editableRoom = adminModel.room(withID: "room_general"),
              let dmRoom = adminModel.room(withID: "room_dm_1")
        else {
            return XCTFail("Expected preview rooms")
        }

        XCTAssertTrue(adminModel.canEditRoom(editableRoom))
        XCTAssertFalse(adminModel.canEditRoom(dmRoom))
    }

    func testRoleManagementCreatesUpdatesReordersMembersAndDeletesRoles() async throws {
        let restrictedModel = AppModel(dependencies: .localScaffold(environment: .preview))
        await restrictedModel.start()
        XCTAssertFalse(restrictedModel.canManageRoles)

        let server = PreviewFixtures.savedServer
        var bootstrap = PreviewFixtures.bootstrap
        bootstrap.user = User(
            id: "user_1",
            username: "dan",
            createdAt: .distantPast,
            roles: [UserRole(id: "role_admin", name: "Admin", color: "#e74c3c", position: 1)]
        )
        let adminModel = AppModel(dependencies: AppDependencies(
            environment: .preview,
            sessionStore: InMemorySessionStore(servers: [server]),
            serverService: InMemoryServerService(
                bootstraps: [server.id: bootstrap],
                messagesByRoom: PreviewFixtures.messagesByRoom
            ),
            authService: InMemoryAuthService(),
            globalEventsService: InMemoryGlobalEventsService(),
            roomEventsService: InMemoryRoomEventsService()
        ))
        await adminModel.start()
        XCTAssertTrue(adminModel.canManageRoles)

        let created = try await adminModel.createRole(named: "Moderators")
        XCTAssertEqual(adminModel.role(withID: created.id)?.name, "Moderators")

        let updated = try await adminModel.updateRole(
            roleID: created.id,
            mutation: RoleMutation(
                name: "Mods",
                color: "#22c55e",
                icon: "M",
                position: created.position,
                displaySeparately: true,
                mentionable: true,
                permissions: RolePermissions(manageMessages: true)
            )
        )
        XCTAssertEqual(updated.name, "Mods")
        XCTAssertEqual(adminModel.role(withID: created.id)?.color, "#22c55e")
        XCTAssertTrue(adminModel.role(withID: created.id)?.permissions.manageMessages == true)

        try await adminModel.addRoleMember(roleID: created.id, userID: "user_2")
        XCTAssertTrue(adminModel.currentServerUsers.first { $0.id == "user_2" }?.roles.contains(where: { $0.id == created.id }) == true)
        let roleMembers = try await adminModel.listRoleMembers(roleID: created.id)
        XCTAssertTrue(roleMembers.contains("user_2"))

        let source = adminModel.selectedBootstrap?.roles
            .sorted { $0.position < $1.position }
            .firstIndex { $0.id == created.id }
        XCTAssertNotNil(source)
        if let source {
            await adminModel.moveRoles(fromOffsets: IndexSet(integer: source), toOffset: 1)
        }
        XCTAssertEqual(adminModel.role(withID: created.id)?.position, 1)
        XCTAssertEqual(adminModel.currentServerUsers.first { $0.id == "user_2" }?.roles.first { $0.id == created.id }?.position, 1)

        try await adminModel.removeRoleMember(roleID: created.id, userID: "user_2")
        XCTAssertFalse(adminModel.currentServerUsers.first { $0.id == "user_2" }?.roles.contains(where: { $0.id == created.id }) == true)

        try await adminModel.deleteRole(roleID: created.id)
        XCTAssertNil(adminModel.role(withID: created.id))
    }

    func testEmojiManagementUploadsAndDeletesEmoji() async throws {
        let restrictedModel = AppModel(dependencies: .localScaffold(environment: .preview))
        await restrictedModel.start()
        XCTAssertFalse(restrictedModel.canManageEmojis)

        let server = PreviewFixtures.savedServer
        var bootstrap = PreviewFixtures.bootstrap
        bootstrap.user = User(
            id: "user_1",
            username: "dan",
            createdAt: .distantPast,
            roles: [UserRole(id: "role_admin", name: "Admin", color: "#e74c3c", position: 1)]
        )
        let adminModel = AppModel(dependencies: AppDependencies(
            environment: .preview,
            sessionStore: InMemorySessionStore(servers: [server]),
            serverService: InMemoryServerService(
                bootstraps: [server.id: bootstrap],
                messagesByRoom: PreviewFixtures.messagesByRoom
            ),
            authService: InMemoryAuthService(),
            globalEventsService: InMemoryGlobalEventsService(),
            roomEventsService: InMemoryRoomEventsService()
        ))
        await adminModel.start()
        XCTAssertTrue(adminModel.canManageEmojis)

        let created = try await adminModel.uploadEmoji(
            name: "party_parrot",
            data: Data([0x89, 0x50, 0x4E, 0x47]),
            filename: "party.png",
            mimeType: "image/png"
        )

        XCTAssertEqual(adminModel.selectedBootstrap?.emojis.first(where: { $0.id == created.id })?.name, "party_parrot")

        try await adminModel.deleteEmoji(emojiID: created.id)

        XCTAssertFalse(adminModel.selectedBootstrap?.emojis.contains(where: { $0.id == created.id }) == true)
    }

    func testDeleteMessageRemovesItFromTimeline() async {
        let model = AppModel(dependencies: .localScaffold(environment: .preview))
        await model.start()
        await model.selectRoom("room_general")

        guard case let .loaded(messages) = model.timelineState,
              let ownMessage = messages.first(where: { $0.userID == "user_1" })
        else {
            return XCTFail("Expected preview messages")
        }

        await model.deleteMessage(ownMessage)

        guard case let .loaded(updated) = model.timelineState else {
            return XCTFail("Expected loaded timeline")
        }
        XCTAssertFalse(updated.contains(where: { $0.id == ownMessage.id }))
    }

    func testUpdateNameplateUpdatesCurrentUserCopies() async throws {
        let model = AppModel(dependencies: .localScaffold(environment: .preview))
        await model.start()

        let updated = try await model.updateNameplate("volcanic-rift")

        XCTAssertEqual(updated.nameplate, "volcanic-rift")
        XCTAssertEqual(model.selectedBootstrap?.user.nameplate, "volcanic-rift")
        XCTAssertEqual(model.selectedBootstrap?.users.first(where: { $0.id == "user_1" })?.nameplate, "volcanic-rift")
        XCTAssertEqual(
            model.selectedBootstrap?.conversations.first?.members.first(where: { $0.id == "user_1" })?.nameplate,
            "volcanic-rift"
        )
    }

    func testDeleteAvatarClearsBootstrapAndSavedServer() async throws {
        var server = PreviewFixtures.savedServer
        server.avatarURL = URL(string: "/api/files/avatars/user_1.png")
        var bootstrap = PreviewFixtures.bootstrap
        bootstrap.user = User(
            id: "user_1",
            username: "dan",
            createdAt: .distantPast,
            avatarURL: URL(string: "/api/files/avatars/user_1.png"),
            nameplate: "Ship native"
        )
        bootstrap.users[0] = bootstrap.user
        let store = InMemorySessionStore(servers: [server])
        let model = AppModel(dependencies: AppDependencies(
            environment: .preview,
            sessionStore: store,
            serverService: InMemoryServerService(
                bootstraps: [server.id: bootstrap],
                messagesByRoom: PreviewFixtures.messagesByRoom
            ),
            authService: InMemoryAuthService(),
            globalEventsService: InMemoryGlobalEventsService(),
            roomEventsService: InMemoryRoomEventsService()
        ))

        await model.start()
        XCTAssertNotNil(model.savedServers.first?.avatarURL)

        _ = try await model.deleteAvatar()

        XCTAssertNil(model.selectedBootstrap?.user.avatarURL)
        XCTAssertNil(model.selectedBootstrap?.users.first(where: { $0.id == "user_1" })?.avatarURL)
        XCTAssertNil(model.savedServers.first?.avatarURL)
        let persistedServers = try await store.loadSavedServers()
        XCTAssertNil(persistedServers.first?.avatarURL)
    }

    func testUploadAvatarUpdatesBootstrapAndSavedServer() async throws {
        let store = InMemorySessionStore(servers: [PreviewFixtures.savedServer])
        let model = AppModel(dependencies: AppDependencies(
            environment: .preview,
            sessionStore: store,
            serverService: InMemoryServerService(
                bootstraps: [PreviewFixtures.savedServer.id: PreviewFixtures.bootstrap],
                messagesByRoom: PreviewFixtures.messagesByRoom
            ),
            authService: InMemoryAuthService(),
            globalEventsService: InMemoryGlobalEventsService(),
            roomEventsService: InMemoryRoomEventsService()
        ))

        await model.start()
        _ = try await model.uploadAvatar(data: Data([0x01]), filename: "avatar.jpg", mimeType: "image/jpeg")

        XCTAssertEqual(model.selectedBootstrap?.user.avatarURL?.path, "/api/files/avatars/user_1.png")
        XCTAssertEqual(model.savedServers.first?.avatarURL?.path, "/api/files/avatars/user_1.png")
        let persistedServers = try await store.loadSavedServers()
        XCTAssertEqual(persistedServers.first?.avatarURL?.path, "/api/files/avatars/user_1.png")
    }

    func testUploadServerBannerUpdatesBootstrapSettings() async throws {
        let model = AppModel(dependencies: .localScaffold(environment: .preview))
        await model.start()

        let updated = try await model.uploadServerBanner(
            data: Data([0x47, 0x49, 0x46]),
            filename: "server-banner.gif",
            mimeType: "image/gif"
        )

        XCTAssertEqual(updated.serverBannerURL?.path, "/api/files/server-banners/preview-server-banner.gif")
        XCTAssertEqual(
            model.selectedBootstrap?.serverSettings.serverBannerURL?.path,
            "/api/files/server-banners/preview-server-banner.gif"
        )
    }

    func testOpeningUnreadRoomPreservesUnreadSeparatorAnchorAndMarksRead() async {
        let model = AppModel(dependencies: .localScaffold(environment: .preview))
        await model.start()

        XCTAssertTrue(model.hasUnread(for: "room_general"))

        await model.selectRoom("room_general")

        XCTAssertEqual(model.unreadSeparatorAfterMessageID, "msg_2")
        XCTAssertFalse(model.hasUnread(for: "room_general"))
    }

    func testSendingMessageClearsUnreadSeparator() async {
        let model = AppModel(dependencies: .localScaffold(environment: .preview))
        await model.start()
        await model.selectRoom("room_general")

        XCTAssertEqual(model.unreadSeparatorAfterMessageID, "msg_2")

        model.draftMessage = "I am caught up here."
        await model.sendDraft()

        XCTAssertNil(model.unreadSeparatorAfterMessageID)
        XCTAssertFalse(model.showsUnreadSeparatorAtTimelineStart)
    }

    func testOpeningUnreadRoomWithoutLastReadShowsSeparatorAtTimelineStart() async {
        var bootstrap = PreviewFixtures.bootstrap
        bootstrap.readPositions = [
            RoomUnread(roomID: "room_general", lastReadMessageID: "", latestMessageID: "msg_7"),
        ]
        let server = PreviewFixtures.savedServer
        let model = AppModel(dependencies: AppDependencies(
            environment: .preview,
            sessionStore: InMemorySessionStore(servers: [server]),
            serverService: InMemoryServerService(
                bootstraps: [server.id: bootstrap],
                messagesByRoom: PreviewFixtures.messagesByRoom
            ),
            authService: InMemoryAuthService(),
            globalEventsService: InMemoryGlobalEventsService(),
            roomEventsService: InMemoryRoomEventsService()
        ))

        await model.start()
        XCTAssertTrue(model.hasUnread(for: "room_general"))

        await model.selectRoom("room_general")

        XCTAssertNil(model.unreadSeparatorAfterMessageID)
        XCTAssertTrue(model.showsUnreadSeparatorAtTimelineStart)
        XCTAssertFalse(model.hasUnread(for: "room_general"))

        model.draftMessage = "Starting from the top."
        await model.sendDraft()

        XCTAssertNil(model.unreadSeparatorAfterMessageID)
        XCTAssertFalse(model.showsUnreadSeparatorAtTimelineStart)
    }

    func testBecomingActiveRefreshesUnreadState() async {
        let server = PreviewFixtures.savedServer
        var readBootstrap = PreviewFixtures.bootstrap
        readBootstrap.readPositions = [
            RoomUnread(roomID: "room_general", lastReadMessageID: "msg_3", latestMessageID: "msg_3"),
        ]
        readBootstrap.mentionCounts = [:]

        var unreadBootstrap = PreviewFixtures.bootstrap
        unreadBootstrap.readPositions = [
            RoomUnread(roomID: "room_general", lastReadMessageID: "msg_3", latestMessageID: "msg_8"),
        ]
        unreadBootstrap.mentionCounts = ["room_general": 1]

        let serverService = InMemoryServerService(
            bootstraps: [server.id: readBootstrap],
            messagesByRoom: PreviewFixtures.messagesByRoom
        )
        let model = AppModel(dependencies: AppDependencies(
            environment: .preview,
            sessionStore: InMemorySessionStore(servers: [server]),
            serverService: serverService,
            authService: InMemoryAuthService(),
            globalEventsService: InMemoryGlobalEventsService(),
            roomEventsService: InMemoryRoomEventsService()
        ))

        await model.start()
        XCTAssertFalse(model.hasUnread(for: "room_general"))
        XCTAssertEqual(model.unreadCount(for: "room_general"), 0)

        await serverService.setBootstrap(unreadBootstrap, for: server.id)
        model.handleScenePhase(.active)
        await Task.yield()
        try? await Task.sleep(for: .milliseconds(200))

        XCTAssertTrue(model.hasUnread(for: "room_general"))
        XCTAssertEqual(model.unreadCount(for: "room_general"), 1)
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

    func testSwitchingServersKeepsBootstrapAndTimelineServerAlignedBeforeMetadataPersistCompletes() async {
        let dang = SavedServer(
            url: URL(string: "http://dang.test")!,
            name: "dang", token: "dang-token", username: "dan", userID: "user_1", order: 0
        )
        let paradise = SavedServer(
            url: URL(string: "http://paradise.test")!,
            name: "Paradise Gaming", token: "paradise-token", username: "dan", userID: "user_1", order: 1
        )

        var dangBootstrap = PreviewFixtures.bootstrap
        dangBootstrap.serverSettings = ServerSettings(serverName: "dang", systemChannelID: "dang_general")
        dangBootstrap.rooms = [
            Room(id: "dang_general", name: "general", type: .text, position: 0, categoryID: "cat_build", createdAt: .distantPast),
        ]
        dangBootstrap.conversations = []

        var paradiseBootstrap = PreviewFixtures.bootstrap
        paradiseBootstrap.serverSettings = ServerSettings(serverName: "Paradise Gaming", systemChannelID: "paradise_general")
        paradiseBootstrap.rooms = [
            Room(id: "paradise_general", name: "general", type: .text, position: 0, categoryID: "cat_build", createdAt: .distantPast),
        ]
        paradiseBootstrap.conversations = []

        let store = SuspendedUpdateSessionStore(servers: [dang, paradise], suspendedUpdateURL: paradise.url)
        let serverService = RecordingServerService(bootstraps: [
            dang.id: dangBootstrap,
            paradise.id: paradiseBootstrap,
        ])
        let model = AppModel(dependencies: AppDependencies(
            environment: .preview,
            sessionStore: store,
            serverService: serverService,
            authService: InMemoryAuthService(),
            globalEventsService: InMemoryGlobalEventsService(),
            roomEventsService: InMemoryRoomEventsService()
        ))

        await model.start()
        XCTAssertEqual(model.selectedServer?.id, dang.id)

        let switchTask = Task { await model.selectServer(paradise.id) }
        await store.waitForSuspendedUpdate()

        XCTAssertEqual(model.selectedServer?.id, paradise.id)
        XCTAssertEqual(model.selectedBootstrap?.serverSettings.serverName, "Paradise Gaming")

        await model.selectRoom("paradise_general")

        let messageRequests = await serverService.messageRequests
        XCTAssertEqual(messageRequests.last?.roomID, "paradise_general")
        XCTAssertEqual(messageRequests.last?.serverID, paradise.id)

        await store.releaseSuspendedUpdate()
        await switchTask.value
    }

    func testSwitchingServersKeepsActiveVoiceSession() async {
        let serverA = SavedServer(
            url: URL(string: "http://a.test")!,
            name: "Server A", token: "t1", username: "u1", userID: "id1", order: 0
        )
        let serverB = SavedServer(
            url: URL(string: "http://b.test")!,
            name: "Server B", token: "t2", username: "u2", userID: "id2", order: 1
        )
        let model = AppModel(dependencies: AppDependencies(
            environment: .preview,
            sessionStore: InMemorySessionStore(servers: [serverA, serverB]),
            serverService: InMemoryServerService(
                bootstraps: [
                    serverA.id: PreviewFixtures.bootstrap,
                    serverB.id: PreviewFixtures.bootstrap,
                ],
                messagesByRoom: PreviewFixtures.messagesByRoom
            ),
            authService: InMemoryAuthService(),
            globalEventsService: InMemoryGlobalEventsService(),
            roomEventsService: InMemoryRoomEventsService()
        ))

        await model.start()
        let voiceRoom = PreviewFixtures.bootstrap.rooms.first { $0.id == "room_voice" }!
        model.voiceSession.configureActiveSessionForPreview(room: voiceRoom, server: serverA)

        await model.selectServer(serverB.id)

        XCTAssertEqual(model.selectedServer?.id, serverB.id)
        XCTAssertEqual(model.voiceSession.activeServer?.id, serverA.id)
        XCTAssertEqual(model.voiceSession.activeRoom?.id, voiceRoom.id)
        XCTAssertTrue(model.voiceSession.isActive)
    }

    func testJumpToActiveVoiceChannelReturnsToVoiceServerAndRoom() async {
        let serverA = SavedServer(
            url: URL(string: "http://a.test")!,
            name: "Server A", token: "t1", username: "u1", userID: "id1", order: 0
        )
        let serverB = SavedServer(
            url: URL(string: "http://b.test")!,
            name: "Server B", token: "t2", username: "u2", userID: "id2", order: 1
        )
        let model = AppModel(dependencies: AppDependencies(
            environment: .preview,
            sessionStore: InMemorySessionStore(servers: [serverA, serverB]),
            serverService: InMemoryServerService(
                bootstraps: [
                    serverA.id: PreviewFixtures.bootstrap,
                    serverB.id: PreviewFixtures.bootstrap,
                ],
                messagesByRoom: PreviewFixtures.messagesByRoom
            ),
            authService: InMemoryAuthService(),
            globalEventsService: InMemoryGlobalEventsService(),
            roomEventsService: InMemoryRoomEventsService()
        ))

        await model.start()
        let voiceRoom = PreviewFixtures.bootstrap.rooms.first { $0.id == "room_voice" }!
        model.voiceSession.configureActiveSessionForPreview(room: voiceRoom, server: serverA)
        await model.selectServer(serverB.id)

        await model.jumpToActiveVoiceChannel()

        XCTAssertEqual(model.selectedServer?.id, serverA.id)
        XCTAssertEqual(model.roomID, voiceRoom.id)
        XCTAssertEqual(model.voiceSession.activeServer?.id, serverA.id)
    }

    func testSelectServerHandles401AndPresentsReAuthSheet() async {
        let server = PreviewFixtures.savedServer
        let store = InMemorySessionStore(servers: [server])
        let failingService = Unauthorized401ServerService()
        let errorReporter = RecordingAppErrorReporter()

        let model = AppModel(dependencies: AppDependencies(
            environment: .preview,
            sessionStore: store,
            serverService: failingService,
            authService: InMemoryAuthService(),
            globalEventsService: InMemoryGlobalEventsService(),
            roomEventsService: InMemoryRoomEventsService(),
            errorReporter: errorReporter
        ))

        await model.start()

        guard case let .failed(message) = model.bootstrapState else {
            return XCTFail("Expected failed state")
        }
        XCTAssertTrue(message.contains("expired"), "Message was: \(message)")
        XCTAssertEqual(model.presentedSheet, .reAuth(serverURL: server.url, serverName: server.name))

        let updated = try! await store.loadSavedServers()
        XCTAssertEqual(updated.first?.token, "")

        XCTAssertEqual(errorReporter.events, [
            AppErrorEvent(
                area: "bootstrap",
                action: "select_server",
                message: "http_401 bodyBytes=12",
                apiDiagnosticSummary: "http_401 bodyBytes=12"
            ),
        ])
    }

    func testCanReopenReAuthSheetAfterExpiredSessionSheetDismissed() async {
        let server = PreviewFixtures.savedServer
        let store = InMemorySessionStore(servers: [server])
        let model = AppModel(dependencies: AppDependencies(
            environment: .preview,
            sessionStore: store,
            serverService: Unauthorized401ServerService(),
            authService: InMemoryAuthService(),
            globalEventsService: InMemoryGlobalEventsService(),
            roomEventsService: InMemoryRoomEventsService()
        ))

        await model.start()
        model.presentedSheet = nil

        model.presentReAuthForSelectedServer()

        XCTAssertEqual(model.presentedSheet, .reAuth(serverURL: server.url, serverName: server.name))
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

        XCTAssertNil(model.presentedSheet)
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
        XCTAssertNil(model.presentedSheet)
    }

    func testLogoutRemovesServerAndShowsAddSheet() async {
        let model = AppModel(dependencies: .localScaffold(environment: .preview))
        await model.start()

        XCTAssertEqual(model.savedServers.count, 1)

        await model.logout()

        XCTAssertTrue(model.savedServers.isEmpty)
        XCTAssertNil(model.presentedSheet)
    }

    func testLogoutWithMultipleServersSelectsNext() async {
        let serverA = SavedServer(
            url: URL(string: "http://a.test")!,
            name: "Server A", token: "t1", username: "u1", userID: "id1", order: 0
        )
        let serverB = SavedServer(
            url: URL(string: "http://b.test")!,
            name: "Server B", token: "t2", username: "u2", userID: "id2", order: 1
        )
        let store = InMemorySessionStore(servers: [serverA, serverB])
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
        XCTAssertEqual(model.selectedServer?.name, "Server A")

        await model.logout()

        XCTAssertEqual(model.savedServers.count, 1)
        XCTAssertEqual(model.selectedServer?.name, "Server B")
    }

    func testReAuthUpdatesTokenAndReloadsBootstrap() async {
        let server = PreviewFixtures.savedServer
        let store = InMemorySessionStore(servers: [server])
        let serverService = InMemoryServerService(
            bootstraps: [server.id: PreviewFixtures.bootstrap],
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

        // Simulate expired session
        await model.start()

        // Re-authenticate
        try! await model.reAuthenticate(
            url: server.url,
            serverName: server.name,
            username: "newuser",
            password: "password123",
            mode: .login
        )

        XCTAssertEqual(model.selectedServer?.token, "preview-token")
        XCTAssertEqual(model.selectedServer?.username, "newuser")
        XCTAssertNil(model.presentedSheet)
        guard case .loaded = model.bootstrapState else {
            return XCTFail("Expected loaded bootstrap after re-auth")
        }
    }

    func testDeepLinkToAuthenticatedServer() async {
        let server = PreviewFixtures.savedServer
        let store = InMemorySessionStore(servers: [server])
        let model = AppModel(dependencies: AppDependencies(
            environment: .preview,
            sessionStore: store,
            serverService: InMemoryServerService(
                bootstraps: [server.id: PreviewFixtures.bootstrap],
                messagesByRoom: PreviewFixtures.messagesByRoom
            ),
            authService: InMemoryAuthService(),
            globalEventsService: InMemoryGlobalEventsService(),
            roomEventsService: InMemoryRoomEventsService()
        ))

        await model.start()

        // Encode server URL as base64url
        let serverURLBase64 = Data(server.url.absoluteString.utf8)
            .base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
        let deepLink = URL(string: "blab://servers/\(serverURLBase64)/channels/room_general")!

        await model.handleDeepLink(deepLink)

        XCTAssertEqual(model.roomID, "room_general")
    }

    func testNotificationTapRoutesToPayloadServerAndRoom() async {
        let primary = PreviewFixtures.savedServer
        let secondary = SavedServer(
            url: URL(string: "https://secondary.test")!,
            name: "Secondary", token: "secondary-token", username: "dan", userID: "user_1", order: 1
        )
        let model = AppModel(dependencies: AppDependencies(
            environment: .preview,
            sessionStore: InMemorySessionStore(servers: [primary, secondary]),
            serverService: InMemoryServerService(
                bootstraps: [
                    primary.id: PreviewFixtures.bootstrap,
                    secondary.id: PreviewFixtures.bootstrap,
                ],
                messagesByRoom: PreviewFixtures.messagesByRoom
            ),
            authService: InMemoryAuthService(),
            globalEventsService: InMemoryGlobalEventsService(),
            roomEventsService: InMemoryRoomEventsService()
        ))

        await model.start()

        await model.handleNotification([
            "serverUrl": secondary.url.absoluteString,
            "roomId": "room_general",
        ])

        XCTAssertEqual(model.selectedServer?.id, secondary.id)
        XCTAssertEqual(model.roomID, "room_general")
    }

    func testDeepLinkToExpiredSessionPresentsReAuth() async {
        let server = SavedServer(
            url: URL(string: "http://expired.test")!,
            name: "Expired Server", token: "", username: "u1", userID: "id1", order: 0
        )
        let store = InMemorySessionStore(servers: [server])
        let model = AppModel(dependencies: AppDependencies(
            environment: .preview,
            sessionStore: store,
            serverService: InMemoryServerService(bootstraps: [:], messagesByRoom: [:]),
            authService: InMemoryAuthService(),
            globalEventsService: InMemoryGlobalEventsService(),
            roomEventsService: InMemoryRoomEventsService()
        ))

        await model.start()

        let serverURLBase64 = Data(server.url.absoluteString.utf8)
            .base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
        let deepLink = URL(string: "blab://servers/\(serverURLBase64)/channels/room_general")!

        await model.handleDeepLink(deepLink)

        XCTAssertEqual(model.presentedSheet, .reAuth(serverURL: server.url, serverName: server.name))
    }

    func testDeepLinkToUnknownServerPresentsAddServer() async {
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

        let unknownURL = URL(string: "http://unknown.test")!
        let serverURLBase64 = Data(unknownURL.absoluteString.utf8)
            .base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
        let deepLink = URL(string: "blab://servers/\(serverURLBase64)/channels/room_general")!

        await model.handleDeepLink(deepLink)

        XCTAssertEqual(model.presentedSheet, .addServerWithURL(url: unknownURL, serverName: nil))
    }

    func testPendingDeepLinkConsumedAfterAuth() async {
        let serverURL = URL(string: "http://new.test")!
        let store = InMemorySessionStore(servers: [])
        // The server ID will be "http://new.test" — need to set up bootstrap for it
        let serverService = InMemoryServerService(
            bootstraps: [serverURL.absoluteString: PreviewFixtures.bootstrap],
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

        // Deep link to unknown server
        let serverURLBase64 = Data(serverURL.absoluteString.utf8)
            .base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
        let deepLink = URL(string: "blab://servers/\(serverURLBase64)/channels/room_general")!

        await model.handleDeepLink(deepLink)
        XCTAssertEqual(model.presentedSheet, .addServerWithURL(url: serverURL, serverName: nil))

        // Authenticate — this adds the server and calls selectServer
        try! await model.authenticate(
            url: serverURL,
            serverName: "New Server",
            username: "testuser",
            password: "password123",
            mode: .login
        )

        // The deep link should have been consumed — room_general selected
        XCTAssertEqual(model.roomID, "room_general")
        XCTAssertNil(model.presentedSheet)
    }

    func testFindOrCreateConversationAddsAndSelectsDM() async {
        let model = AppModel(dependencies: .localScaffold(environment: .preview))
        await model.start()

        let succeeded = await model.findOrCreateConversation(with: ["user_3"])

        XCTAssertTrue(succeeded)
        XCTAssertEqual(model.displayName(for: model.selectedConversation!), "sam")
        XCTAssertEqual(model.selectedRoom?.type, .dm)
    }

    func testFindOrCreateConversationReusesExistingDM() async {
        let model = AppModel(dependencies: .localScaffold(environment: .preview))
        await model.start()

        let succeeded = await model.findOrCreateConversation(with: ["user_2"])

        XCTAssertTrue(succeeded)
        XCTAssertEqual(model.roomID, "room_dm_1")
        XCTAssertEqual(model.selectedBootstrap?.conversations.count, PreviewFixtures.bootstrap.conversations.count)
    }

    func testAddMembersUpdatesExistingConversation() async {
        let model = AppModel(dependencies: .localScaffold(environment: .preview))
        await model.start()
        await model.selectRoom("room_dm_1")

        guard let conversation = model.selectedConversation else {
            return XCTFail("Expected preview DM")
        }

        let succeeded = await model.addMembers(["user_3"], to: conversation)

        XCTAssertTrue(succeeded)
        XCTAssertEqual(model.selectedConversation?.members.map(\.username).sorted(), ["alex", "dan", "sam"])
        XCTAssertEqual(model.displayName(for: model.selectedConversation!), "alex, sam")
    }

    func testDMUserSearchMatchesUsernameMentionAndNameplate() {
        let user = User(
            id: "user_4",
            username: "casey",
            createdAt: .distantPast,
            nameplate: "Design Systems"
        )

        XCTAssertEqual(DMUserSearch.normalized("  @case  "), "case")
        XCTAssertTrue(DMUserSearch.matches(user, query: "CASE"))
        XCTAssertTrue(DMUserSearch.matches(user, query: "systems"))
        XCTAssertFalse(DMUserSearch.matches(user, query: "alex"))
    }

    func testCreateChannelAddsAndSelectsRoom() async throws {
        let model = AppModel(dependencies: .localScaffold(environment: .preview))
        await model.start()

        let room = try await model.createRoom(name: "ship-room", type: .text, categoryID: "cat_build")

        XCTAssertEqual(model.roomID, room.id)
        XCTAssertEqual(model.selectedRoom?.name, "ship-room")
        XCTAssertEqual(model.selectedRoom?.categoryID, "cat_build")
    }

    func testServerSettingsUpdateMutatesBootstrapAndSavedServer() async throws {
        let store = InMemorySessionStore(servers: [PreviewFixtures.savedServer])
        let model = AppModel(dependencies: AppDependencies(
            environment: .preview,
            sessionStore: store,
            serverService: InMemoryServerService(
                bootstraps: [PreviewFixtures.savedServer.id: PreviewFixtures.bootstrap],
                messagesByRoom: PreviewFixtures.messagesByRoom
            ),
            authService: InMemoryAuthService(),
            globalEventsService: InMemoryGlobalEventsService(),
            roomEventsService: InMemoryRoomEventsService()
        ))
        await model.start()

        _ = try await model.updateServerSettings(serverName: "Blab Admin", systemChannelID: "room_ios")

        XCTAssertEqual(model.selectedBootstrap?.serverSettings.serverName, "Blab Admin")
        XCTAssertEqual(model.selectedBootstrap?.serverSettings.systemChannelID, "room_ios")
        XCTAssertEqual(model.savedServers.first?.name, "Blab Admin")
        let persisted = try await store.loadSavedServers()
        XCTAssertEqual(persisted.first?.name, "Blab Admin")
    }

    func testRoomSectionsIncludeEmptyCategories() async {
        var bootstrap = PreviewFixtures.bootstrap
        bootstrap.categories.append(Category(
            id: "cat_empty",
            name: "Creative Builds",
            position: 99,
            isSystem: false,
            createdAt: .distantPast
        ))
        let server = PreviewFixtures.savedServer
        let model = AppModel(dependencies: AppDependencies(
            environment: .preview,
            sessionStore: InMemorySessionStore(servers: [server]),
            serverService: InMemoryServerService(
                bootstraps: [server.id: bootstrap],
                messagesByRoom: PreviewFixtures.messagesByRoom
            ),
            authService: InMemoryAuthService(),
            globalEventsService: InMemoryGlobalEventsService(),
            roomEventsService: InMemoryRoomEventsService()
        ))

        await model.start()

        let emptySection = model.roomSections.first { $0.id == "cat_empty" }
        XCTAssertEqual(emptySection?.title, "Creative Builds")
        XCTAssertEqual(emptySection?.rooms, [])
    }
}

private actor Unauthorized401ServerService: ServerService {
    func bootstrap(for server: SavedServer) async throws -> ServerBootstrap {
        throw APIError.httpError(statusCode: 401, body: "Unauthorized")
    }

    func messages(for roomID: String, before: String? = nil, server: SavedServer) async throws -> [Message] {
        []
    }

    func sendMessage(_ content: String, attachments: [MessageAttachmentUpload], to roomID: String, server: SavedServer) async throws -> Message {
        throw APIError.httpError(statusCode: 401, body: "Unauthorized")
    }

    func findOrCreateConversation(memberIDs: [String], server: SavedServer) async throws -> Conversation {
        throw APIError.httpError(statusCode: 401, body: "Unauthorized")
    }

    func addConversationMembers(roomID: String, userIDs: [String], server: SavedServer) async throws -> Conversation {
        throw APIError.httpError(statusCode: 401, body: "Unauthorized")
    }

    func deleteMessage(messageID: String, roomID: String, server: SavedServer) async throws {
        throw APIError.httpError(statusCode: 401, body: "Unauthorized")
    }

    func toggleReaction(emoji: String, messageID: String, roomID: String, server: SavedServer) async throws -> ToggleReactionResponse {
        throw APIError.httpError(statusCode: 401, body: "Unauthorized")
    }

    func markRoomRead(roomID: String, lastReadMessageID: String, server: SavedServer) async throws {
        throw APIError.httpError(statusCode: 401, body: "Unauthorized")
    }

    func registerAPNSDeviceToken(_ token: String, environment: String, server: SavedServer) async throws {
        throw APIError.httpError(statusCode: 401, body: "Unauthorized")
    }

    func unregisterAPNSDeviceToken(_ token: String, environment: String, server: SavedServer) async throws {
        throw APIError.httpError(statusCode: 401, body: "Unauthorized")
    }
}

private actor SuspendedUpdateSessionStore: SessionStore {
    private var servers: [SavedServer]
    private var activeURL: URL?
    private let suspendedUpdateURL: URL
    private var hasSuspendedUpdate = false
    private var updateStartedContinuation: CheckedContinuation<Void, Never>?
    private var releaseContinuation: CheckedContinuation<Void, Never>?

    init(servers: [SavedServer], suspendedUpdateURL: URL) {
        self.servers = servers
        self.activeURL = servers.first?.url
        self.suspendedUpdateURL = suspendedUpdateURL
    }

    func loadSavedServers() async throws -> [SavedServer] {
        servers
    }

    func activeServerURL() async throws -> URL? {
        activeURL
    }

    func addServer(_ server: SavedServer) async throws {
        servers.removeAll { $0.url == server.url }
        servers.append(server)
        activeURL = server.url
    }

    func removeServer(url: URL) async throws {
        servers.removeAll { $0.url == url }
        if activeURL == url {
            activeURL = servers.first?.url
        }
    }

    func updateServer(url: URL, updates: SavedServerUpdate) async throws {
        if url == suspendedUpdateURL {
            hasSuspendedUpdate = true
            updateStartedContinuation?.resume()
            updateStartedContinuation = nil
            await withCheckedContinuation { continuation in
                releaseContinuation = continuation
            }
        }

        guard let index = servers.firstIndex(where: { $0.url == url }) else { return }
        if let name = updates.name { servers[index].name = name }
        if let token = updates.token { servers[index].token = token }
        if let username = updates.username { servers[index].username = username }
        if let userID = updates.userID { servers[index].userID = userID }
        if let avatarURL = updates.avatarURL { servers[index].avatarURL = avatarURL }
        if let serverIconURL = updates.serverIconURL { servers[index].serverIconURL = serverIconURL }
        if let order = updates.order { servers[index].order = order }
    }

    func setActiveServerURL(_ url: URL?) async throws {
        activeURL = url
    }

    func waitForSuspendedUpdate() async {
        if hasSuspendedUpdate { return }
        await withCheckedContinuation { continuation in
            updateStartedContinuation = continuation
        }
    }

    func releaseSuspendedUpdate() {
        releaseContinuation?.resume()
        releaseContinuation = nil
    }
}

private actor RecordingServerService: ServerService {
    struct MessageRequest: Equatable {
        let roomID: String
        let serverID: String
    }

    private let bootstraps: [String: ServerBootstrap]
    private(set) var messageRequests: [MessageRequest] = []

    init(bootstraps: [String: ServerBootstrap]) {
        self.bootstraps = bootstraps
    }

    func bootstrap(for server: SavedServer) async throws -> ServerBootstrap {
        guard let bootstrap = bootstraps[server.id] else {
            throw CocoaError(.fileNoSuchFile)
        }
        return bootstrap
    }

    func messages(for roomID: String, before: String? = nil, server: SavedServer) async throws -> [Message] {
        messageRequests.append(MessageRequest(roomID: roomID, serverID: server.id))
        return [
            Message(
                id: "message-\(roomID)",
                roomID: roomID,
                userID: server.userID,
                username: server.username,
                content: "Hello from \(server.name)",
                createdAt: .distantPast
            ),
        ]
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

    func registerAPNSDeviceToken(_ token: String, environment: String, server: SavedServer) async throws {}

    func unregisterAPNSDeviceToken(_ token: String, environment: String, server: SavedServer) async throws {}
}

private final class RecordingAppErrorReporter: AppErrorReporting, @unchecked Sendable {
    private let lock = NSLock()
    private var recordedEvents: [AppErrorEvent] = []

    var events: [AppErrorEvent] {
        lock.lock()
        defer { lock.unlock() }
        return recordedEvents
    }

    func record(_ event: AppErrorEvent) {
        lock.lock()
        recordedEvents.append(event)
        lock.unlock()
    }
}
