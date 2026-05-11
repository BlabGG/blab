import Foundation
import Observation
import SwiftUI
import BlabCore
import BlabNet

public struct ServerUnreadState: Equatable, Sendable {
    public var hasUnread: Bool
    public var mentionCount: Int

    public init(hasUnread: Bool = false, mentionCount: Int = 0) {
        self.hasUnread = hasUnread
        self.mentionCount = mentionCount
    }
}

public enum ManagementMoveDirection: Sendable {
    case up
    case down
}

public enum DraftAttachmentError: LocalizedError, Sendable {
    case tooMany
    case fileTooLarge
    case totalTooLarge

    public var errorDescription: String? {
        switch self {
        case .tooMany:
            "You can attach up to 5 files."
        case .fileTooLarge:
            "Each attachment must be 50 MB or smaller."
        case .totalTooLarge:
            "Attachments must be 100 MB or smaller in total."
        }
    }
}

@MainActor
@Observable
public final class AppModel {
    public private(set) var savedServers: [SavedServer] = []
    public private(set) var bootstrapState: Loadable<ServerBootstrap> = .idle
    public private(set) var timelineState: Loadable<[Message]> = .idle
    public private(set) var route: AppRoute?
    public private(set) var isLoadingOlderMessages = false
    public private(set) var hasOlderMessages = false
    public private(set) var unreadSeparatorAfterMessageID: String?
    public private(set) var showsUnreadSeparatorAtTimelineStart = false
    public private(set) var serverUnreadStates: [String: ServerUnreadState] = [:]
    public private(set) var voiceParticipantsByRoom: [String: [VoiceParticipant]] = [:]
    public let voiceSession = VoiceSessionModel()
    public let emojiImageCache = EmojiImageCache()
    public var draftMessage = ""
    public var draftAttachments: [MessageAttachmentUpload] = []
    public var sendError: String? = nil
    public var presentedSheet: AppSheet?
    public var columnVisibility: NavigationSplitViewVisibility = .automatic

    public static let maxDraftAttachments = 5
    public static let maxDraftAttachmentBytes = 50 * 1024 * 1024
    public static let maxDraftAttachmentTotalBytes = 100 * 1024 * 1024

    private let dependencies: AppDependencies
    private var activeServerID: String?
    private var globalEventsTask: Task<Void, Never>?
    private var inactiveGlobalEventsTasks: [String: Task<Void, Never>] = [:]
    private var roomEventsTask: Task<Void, Never>?
    private var voiceParticipantsPollingTask: Task<Void, Never>?
    private var hiddenVoiceParticipantIdentitiesByRoom: [String: Set<String>] = [:]
    private let pageSize = 50
    private var pendingDeepLink: DeepLinkDestination?
    private var apnsDeviceToken: String?
    private var apnsEnvironment = "production"
    private var registeredAPNSTokens: Set<String> = []

    private struct DeepLinkDestination {
        let serverURL: URL
        let roomID: String
    }

    public init(dependencies: AppDependencies) {
        self.dependencies = dependencies
    }

    private func reportError(area: String, action: String, error: Error) {
        dependencies.errorReporter.record(AppErrorEvent(area: area, action: action, error: error))
    }

    /// Pre-populates model state for Xcode previews (package-internal).
    func configureForPreview(
        servers: [SavedServer] = [PreviewFixtures.savedServer],
        bootstrap: ServerBootstrap = PreviewFixtures.bootstrap,
        roomID: String? = "room_general",
        messages: [Message]? = PreviewFixtures.messagesByRoom["room_general"]
    ) {
        savedServers = servers
        bootstrapState = .loaded(bootstrap)
        emojiImageCache.load(emojis: bootstrap.emojis)
        if let roomID, let serverID = servers.first?.id {
            activeServerID = serverID
            route = .room(serverID: serverID, roomID: roomID)
        }
        if let messages {
            timelineState = .loaded(messages)
        }
    }

    public var environment: AppEnvironment {
        dependencies.environment
    }

    public var selectedServer: SavedServer? {
        guard let serverID else { return nil }
        return savedServers.first(where: { $0.id == serverID })
    }

    public var selectedBootstrap: ServerBootstrap? {
        guard case let .loaded(bootstrap) = bootstrapState else { return nil }
        return bootstrap
    }

    public var selectedRoom: Room? {
        guard let roomID else { return nil }
        return room(withID: roomID)
    }

    public func room(withID roomID: String) -> Room? {
        guard let bootstrap = selectedBootstrap else { return nil }
        return bootstrap.rooms.first(where: { $0.id == roomID }) ?? bootstrap.conversations.first(where: { $0.room.id == roomID })?.room
    }

    public func role(withID roleID: String) -> Role? {
        selectedBootstrap?.roles.first { $0.id == roleID }
    }

    public var selectedConversation: Conversation? {
        guard let roomID, let bootstrap = selectedBootstrap else { return nil }
        return bootstrap.conversations.first(where: { $0.room.id == roomID })
    }

    public func displayName(for room: Room) -> String {
        guard room.type == .dm, let bootstrap = selectedBootstrap else {
            return room.name
        }
        if let conversation = bootstrap.conversations.first(where: { $0.room.id == room.id }) {
            return displayName(for: conversation)
        }
        return room.name
    }

    public func displayName(for conversation: Conversation) -> String {
        guard let bootstrap = selectedBootstrap else { return conversation.room.name }
        let otherMembers = conversation.members.filter { $0.id != bootstrap.user.id }
        let visibleMembers = otherMembers.isEmpty ? conversation.members : otherMembers
        guard !visibleMembers.isEmpty else { return conversation.room.name }
        return visibleMembers.map(\.username).joined(separator: ", ")
    }

    public func otherMembers(in conversation: Conversation) -> [User] {
        guard let currentUserID = selectedBootstrap?.user.id else { return conversation.members }
        let others = conversation.members.filter { $0.id != currentUserID }
        return others.isEmpty ? conversation.members : others
    }

    public func candidateDMUsers(excluding excludedIDs: Set<String> = []) -> [User] {
        guard let bootstrap = selectedBootstrap else { return [] }
        var hiddenIDs = excludedIDs
        hiddenIDs.insert(bootstrap.user.id)
        return bootstrap.users
            .filter { !hiddenIDs.contains($0.id) }
            .sorted { $0.username.localizedCaseInsensitiveCompare($1.username) == .orderedAscending }
    }

    public var currentServerUsers: [User] {
        guard let bootstrap = selectedBootstrap else { return [] }
        return serverUsers(in: bootstrap)
            .sorted { $0.username.localizedCaseInsensitiveCompare($1.username) == .orderedAscending }
    }

    public var serverID: String? {
        if let activeServerID {
            return activeServerID
        }

        switch route {
        case let .server(serverID):
            return serverID
        case let .room(serverID, _):
            return serverID
        case nil:
            return savedServers.first?.id
        }
    }

    public var roomID: String? {
        switch route {
        case let .room(_, roomID):
            return roomID
        case .server, nil:
            return nil
        }
    }

    public var lastReadMessageID: String? {
        guard let roomID, let bootstrap = selectedBootstrap else { return nil }
        return bootstrap.readPositions.first(where: { $0.roomID == roomID })?.lastReadMessageID
    }

    public var roomSections: [RoomListSection] {
        guard let bootstrap = selectedBootstrap else { return [] }

        let channelRooms = bootstrap.rooms.filter { $0.type == .text || $0.type == .voice }.sorted { lhs, rhs in
            if lhs.categoryID == rhs.categoryID {
                return lhs.position < rhs.position
            }
            return (lhs.categoryID ?? "") < (rhs.categoryID ?? "")
        }
        let categoriesByID = Dictionary(uniqueKeysWithValues: bootstrap.categories.map { ($0.id, $0) })
        let grouped = Dictionary(grouping: channelRooms, by: { $0.categoryID ?? "uncategorized" })

        var categorySections = bootstrap.categories
            .filter { !$0.isSystem }
            .sorted { $0.position < $1.position }
            .map { category in
                RoomListSection(
                    id: category.id,
                    title: category.name,
                    rooms: (grouped[category.id] ?? []).sorted { $0.position < $1.position }
                )
            }

        let knownCategoryIDs = Set(bootstrap.categories.map(\.id))
        let uncategorizedRooms = grouped["uncategorized"] ?? []
        if !uncategorizedRooms.isEmpty {
            categorySections.append(RoomListSection(
                id: "uncategorized",
                title: "Channels",
                rooms: uncategorizedRooms.sorted { $0.position < $1.position }
            ))
        }

        let unknownCategorySections = grouped
            .filter { key, rooms in key != "uncategorized" && !knownCategoryIDs.contains(key) && !rooms.isEmpty }
            .map { key, rooms in
                RoomListSection(
                    id: key,
                    title: categoriesByID[key]?.name ?? "Channels",
                    rooms: rooms.sorted { $0.position < $1.position }
                )
            }
        categorySections.append(contentsOf: unknownCategorySections)

        let dmRooms = bootstrap.conversations
            .sorted { displayName(for: $0).localizedCaseInsensitiveCompare(displayName(for: $1)) == .orderedAscending }
            .map(\.room)

        return categorySections + [RoomListSection(id: "dms", title: "Direct Messages", rooms: dmRooms)]
    }

    public func start() async {
        do {
            let servers = try await dependencies.sessionStore.loadSavedServers().sorted { $0.order < $1.order }
            savedServers = servers
            registerAPNSTokenForSavedServers()
            guard !servers.isEmpty else {
                return
            }
            let activeURL = try await dependencies.sessionStore.activeServerURL()
            let target = servers.first(where: { $0.url == activeURL }) ?? servers.first!
            await selectServer(target.id)
        } catch {
            reportError(area: "session", action: "load_saved_servers", error: error)
            bootstrapState = .failed(error.localizedDescription)
        }
    }

    public func prepareLandingScreenshotTarget() async {
        let environment = ProcessInfo.processInfo.environment
        guard environment["BLAB_IOS_SCREENSHOT_MODE"] == "1" else { return }
        guard let target = environment["BLAB_IOS_SCREENSHOT_TARGET"] else { return }

        if target == "login" {
            guard
                let rawURL = environment["BLAB_IOS_SCREENSHOT_SERVER_URL"],
                let url = URL(string: rawURL)
            else { return }
            presentedSheet = .addServerWithURL(
                url: url,
                serverName: environment["BLAB_IOS_SCREENSHOT_SERVER_NAME"]
            )
            return
        }

        switch target {
        case "messaging":
            if let roomID = environment["BLAB_IOS_SCREENSHOT_GENERAL_ROOM_ID"] {
                await selectRoom(roomID)
                columnVisibility = .detailOnly
            }
        case "mobile-chat":
            if let roomID = environment["BLAB_IOS_SCREENSHOT_DM_ROOM_ID"] {
                await selectRoom(roomID)
                columnVisibility = .detailOnly
            }
        case "voice-channel":
            if let roomID = environment["BLAB_IOS_SCREENSHOT_VOICE_ROOM_ID"] {
                await selectRoom(roomID)
                columnVisibility = .detailOnly
            }
        case "server-branding":
            presentedSheet = .serverSettings
        case "roles":
            presentedSheet = .rolesSettings
        default:
            break
        }
    }

    public func selectServer(_ serverID: String) async {
        guard let server = savedServers.first(where: { $0.id == serverID }) else { return }

        activeServerID = server.id
        voiceParticipantsPollingTask?.cancel()
        voiceParticipantsPollingTask = nil
        voiceParticipantsByRoom = [:]
        hiddenVoiceParticipantIdentitiesByRoom = [:]
        bootstrapState = .loading
        timelineState = .idle
        isLoadingOlderMessages = false
        hasOlderMessages = false
        unreadSeparatorAfterMessageID = nil
        showsUnreadSeparatorAtTimelineStart = false
        clearServerUnread(for: server.id)
        route = nil
        draftMessage = ""
        draftAttachments = []

        do {
            try? await dependencies.sessionStore.setActiveServerURL(server.url)
            let bootstrap = try await dependencies.serverService.bootstrap(for: server)
            guard selectedServer?.id == server.id else { return }
            bootstrapState = .loaded(bootstrap)
            emojiImageCache.load(emojis: bootstrap.emojis)
            route = .server(serverID: server.id)
            await persistServerSettingsMetadata(bootstrap.serverSettings, for: server, updatesName: false)
            guard selectedServer?.id == server.id else { return }
            updateAppBadge()
            startGlobalEvents(server: server)
            refreshInactiveServerEvents()
            await refreshVoiceParticipants(for: server, rooms: bootstrap.rooms)
            guard selectedServer?.id == server.id else { return }
            startVoiceParticipantsPolling(server: server)

            if let deep = pendingDeepLink, deep.serverURL == server.url {
                let targetRoomID = deep.roomID
                pendingDeepLink = nil
                if bootstrap.rooms.contains(where: { $0.id == targetRoomID }) || bootstrap.conversations.contains(where: { $0.room.id == targetRoomID }) {
                    await selectRoom(targetRoomID)
                }
            }
        } catch let error as APIError where error.isUnauthorized {
            reportError(area: "bootstrap", action: "select_server", error: error)
            try? await dependencies.sessionStore.updateServer(
                url: server.url,
                updates: SavedServerUpdate(token: "")
            )
            if let index = savedServers.firstIndex(where: { $0.id == serverID }) {
                savedServers[index].token = ""
            }
            bootstrapState = .failed("Session expired. Please log in again.")
            presentedSheet = .reAuth(serverURL: server.url, serverName: server.name)
        } catch {
            reportError(area: "bootstrap", action: "select_server", error: error)
            bootstrapState = .failed(error.localizedDescription)
        }
    }

    public func selectRoom(_ roomID: String) async {
        guard let server = selectedServer,
              let bootstrap = selectedBootstrap,
              bootstrap.rooms.contains(where: { $0.id == roomID }) || bootstrap.conversations.contains(where: { $0.room.id == roomID })
        else {
            return
        }

        let room = bootstrap.rooms.first(where: { $0.id == roomID }) ?? bootstrap.conversations.first(where: { $0.room.id == roomID })?.room

        captureUnreadSeparatorAnchor(for: roomID)
        route = .room(serverID: server.id, roomID: roomID)
        draftMessage = ""
        draftAttachments = []

        if let room, room.type == .voice {
            if let username = selectedServer?.username {
                unhideVoiceParticipant(identity: username, from: room.id)
            }
            timelineState = .idle
            roomEventsTask?.cancel()
            roomEventsTask = nil
            await voiceSession.join(room: room, server: server, service: dependencies.serverService)
            await refreshVoiceParticipants(for: server, rooms: [room])
            return
        }

        await loadTimeline(for: roomID, server: server)
        startRoomEvents(server: server, roomID: roomID)
        markCurrentRoomRead()
    }

    public func isConnectedVoiceRoom(_ room: Room) -> Bool {
        voiceSession.activeRoom?.id == room.id && voiceSession.activeServer?.id == selectedServer?.id
    }

    public func jumpToActiveVoiceChannel() async {
        guard let voiceServer = voiceSession.activeServer,
              let voiceRoom = voiceSession.activeRoom
        else { return }

        if selectedServer?.id == voiceServer.id {
            await selectRoom(voiceRoom.id)
        } else {
            pendingDeepLink = DeepLinkDestination(serverURL: voiceServer.url, roomID: voiceRoom.id)
            await selectServer(voiceServer.id)
        }
        columnVisibility = .detailOnly
    }

    public func leaveVoice() async {
        let leavingRoomID = voiceSession.activeRoom?.id ?? (selectedRoom?.type == .voice ? selectedRoom?.id : nil)
        let voiceServer = voiceSession.activeServer ?? selectedServer
        let leavingIdentity = voiceServer?.username

        if let leavingRoomID, let leavingIdentity, voiceServer?.id == selectedServer?.id {
            hideVoiceParticipant(identity: leavingIdentity, from: leavingRoomID)
            removeVoiceParticipant(identity: leavingIdentity, from: leavingRoomID)
        }

        await voiceSession.leave()
        if selectedRoom?.type == .voice, let serverID {
            route = .server(serverID: serverID)
        }
    }

    public func leaveVoiceForAppTermination() async {
        guard voiceSession.isActive else { return }
        await leaveVoice()
    }

    private func loadTimeline(for roomID: String, server: SavedServer) async {
        timelineState = .loading
        isLoadingOlderMessages = false
        hasOlderMessages = false

        do {
            let messages = try await dependencies.serverService.messages(for: roomID, before: nil, server: server)
            let sorted = messages.sorted { $0.createdAt < $1.createdAt }
            hasOlderMessages = messages.count >= pageSize
            timelineState = .loaded(sorted)
        } catch {
            reportError(area: "timeline", action: "load_initial", error: error)
            timelineState = .failed(error.localizedDescription)
        }
    }

    public func loadOlderMessages() async {
        guard !isLoadingOlderMessages,
              let server = selectedServer ?? savedServers.first,
              let roomID,
              case let .loaded(existing) = timelineState,
              let oldestID = existing.first?.id
        else { return }

        isLoadingOlderMessages = true
        do {
            let older = try await dependencies.serverService.messages(for: roomID, before: oldestID, server: server)
            let sorted = older.sorted { $0.createdAt < $1.createdAt }
            hasOlderMessages = older.count >= pageSize
            timelineState = .loaded(sorted + existing)
        } catch {
            reportError(area: "timeline", action: "load_older", error: error)
            // Keep existing messages on failure
        }
        isLoadingOlderMessages = false
    }

    public func messages(for roomID: String) async throws -> [Message] {
        guard let server = selectedServer ?? savedServers.first else {
            throw CocoaError(.fileNoSuchFile)
        }
        let messages = try await dependencies.serverService.messages(for: roomID, before: nil, server: server)
        return messages.sorted { $0.createdAt < $1.createdAt }
    }

    public func sendMessage(_ content: String, attachments: [MessageAttachmentUpload] = [], to roomID: String) async throws -> Message {
        guard let server = selectedServer ?? savedServers.first else {
            throw CocoaError(.fileNoSuchFile)
        }
        return try await dependencies.serverService.sendMessage(content, attachments: attachments, to: roomID, server: server)
    }

    public func toggleReaction(emoji: String, messageID: String, in roomID: String) async throws -> [Reaction] {
        guard let server = selectedServer ?? savedServers.first else {
            throw CocoaError(.fileNoSuchFile)
        }
        let response = try await dependencies.serverService.toggleReaction(
            emoji: emoji,
            messageID: messageID,
            roomID: roomID,
            server: server
        )
        return response.reactions
    }

    public func sendDraft() async {
        let trimmed = draftMessage.trimmingCharacters(in: .whitespacesAndNewlines)
        let attachments = draftAttachments
        guard (!trimmed.isEmpty || !attachments.isEmpty),
              let server = selectedServer ?? savedServers.first,
              let roomID
        else {
            return
        }

        sendError = nil
        do {
            let message = try await dependencies.serverService.sendMessage(
                trimmed,
                attachments: attachments,
                to: roomID,
                server: server
            )
            if case let .loaded(existing) = timelineState {
                timelineState = .loaded(existing + [message])
            } else {
                timelineState = .loaded([message])
            }
            clearUnreadSeparator()
            draftMessage = ""
            draftAttachments = []
        } catch {
            reportError(area: "messages", action: "send", error: error)
            sendError = error.localizedDescription
        }
    }

    public var draftAttachmentTotalBytes: Int {
        draftAttachments.reduce(0) { $0 + $1.data.count }
    }

    public var remainingDraftAttachmentSlots: Int {
        max(0, Self.maxDraftAttachments - draftAttachments.count)
    }

    public func addDraftAttachments(_ attachments: [MessageAttachmentUpload]) throws {
        var next = draftAttachments
        for attachment in attachments {
            try validateDraftAttachment(attachment, in: next)
            next.append(attachment)
        }
        draftAttachments = next
    }

    public func removeDraftAttachment(id: MessageAttachmentUpload.ID) {
        draftAttachments.removeAll { $0.id == id }
    }

    private func validateDraftAttachment(_ attachment: MessageAttachmentUpload, in attachments: [MessageAttachmentUpload]) throws {
        guard attachments.count < Self.maxDraftAttachments else {
            throw DraftAttachmentError.tooMany
        }
        guard attachment.data.count <= Self.maxDraftAttachmentBytes else {
            throw DraftAttachmentError.fileTooLarge
        }
        let currentBytes = attachments.reduce(0) { $0 + $1.data.count }
        guard currentBytes + attachment.data.count <= Self.maxDraftAttachmentTotalBytes else {
            throw DraftAttachmentError.totalTooLarge
        }
    }

    public func retrySend() async {
        sendError = nil
        await sendDraft()
    }

    @discardableResult
    public func findOrCreateConversation(with userIDs: Set<String>) async -> Bool {
        guard !userIDs.isEmpty,
              let server = selectedServer ?? savedServers.first,
              case .loaded(var bootstrap) = bootstrapState
        else { return false }

        do {
            let memberIDs = Array(userIDs.union([bootstrap.user.id])).sorted()
            let conversation = try await dependencies.serverService.findOrCreateConversation(
                memberIDs: memberIDs,
                server: server
            )
            upsertConversation(conversation, in: &bootstrap)
            bootstrapState = .loaded(bootstrap)
            presentedSheet = nil
            await selectRoom(conversation.room.id)
            return true
        } catch {
            reportError(area: "messages", action: "find_or_create_conversation", error: error)
            return false
        }
    }

    @discardableResult
    public func addMembers(_ userIDs: Set<String>, to conversation: Conversation) async -> Bool {
        guard !userIDs.isEmpty,
              let server = selectedServer ?? savedServers.first,
              case .loaded(var bootstrap) = bootstrapState
        else { return false }

        do {
            let updated = try await dependencies.serverService.addConversationMembers(
                roomID: conversation.room.id,
                userIDs: Array(userIDs).sorted(),
                server: server
            )
            upsertConversation(updated, in: &bootstrap)
            bootstrapState = .loaded(bootstrap)
            presentedSheet = nil
            return true
        } catch {
            reportError(area: "messages", action: "add_conversation_members", error: error)
            return false
        }
    }

    // MARK: - Mention Suggestions

    public struct MentionSuggestion: Identifiable {
        public let id: String
        public let displayName: String
        public let insertText: String
        public let isChannel: Bool
    }

    public var mentionSuggestions: [MentionSuggestion] {
        guard let bootstrap = selectedBootstrap else { return [] }
        let words = draftMessage.split(separator: " ", omittingEmptySubsequences: false)
        guard let lastWord = words.last, !lastWord.isEmpty else { return [] }

        let trigger = lastWord.first
        let query = String(lastWord.dropFirst()).lowercased()

        switch trigger {
        case "@":
            return bootstrap.users
                .filter { $0.id != bootstrap.user.id && $0.username.lowercased().hasPrefix(query) }
                .prefix(8)
                .map { MentionSuggestion(id: $0.id, displayName: $0.username, insertText: "@\($0.username) ", isChannel: false) }
        case "#":
            return bootstrap.rooms
                .filter { $0.type == .text && $0.name.lowercased().hasPrefix(query) }
                .prefix(8)
                .map { MentionSuggestion(id: $0.id, displayName: $0.name, insertText: "#\($0.name) ", isChannel: true) }
        default:
            return []
        }
    }

    public func acceptSuggestion(_ suggestion: MentionSuggestion) {
        var words = draftMessage.split(separator: " ", omittingEmptySubsequences: false).map(String.init)
        if let last = words.last, last.hasPrefix("@") || last.hasPrefix("#") {
            words[words.count - 1] = suggestion.insertText
        } else {
            words.append(suggestion.insertText)
        }
        draftMessage = words.joined(separator: " ")
    }

    public func unreadCount(for roomID: String) -> Int {
        selectedBootstrap?.mentionCounts[roomID] ?? 0
    }

    public func serverUnreadCount(for server: SavedServer) -> Int {
        serverUnreadStates[server.id]?.mentionCount ?? 0
    }

    public func serverHasUnread(for server: SavedServer) -> Bool {
        guard server.id != serverID else { return false }
        return serverUnreadStates[server.id]?.hasUnread == true
    }

    public func hasUnread(for roomID: String) -> Bool {
        guard let bootstrap = selectedBootstrap,
              let position = bootstrap.readPositions.first(where: { $0.roomID == roomID })
        else { return false }
        guard !position.latestMessageID.isEmpty else { return false }
        if position.lastReadMessageID.isEmpty { return true }
        return extractMsgNumber(position.latestMessageID) > extractMsgNumber(position.lastReadMessageID)
    }

    private func extractMsgNumber(_ id: String) -> Int {
        let sequenceText: Substring
        if id.hasPrefix("msg_"), let underscoreIndex = id.lastIndex(of: "_") {
            sequenceText = id[id.index(after: underscoreIndex)...]
        } else {
            sequenceText = Substring(id)
        }
        return Int(sequenceText) ?? 0
    }

    public func toggleReaction(emoji: String, messageID: String) async {
        guard let server = selectedServer ?? savedServers.first,
              let roomID
        else { return }

        do {
            let response = try await dependencies.serverService.toggleReaction(
                emoji: emoji, messageID: messageID, roomID: roomID, server: server
            )
            if case .loaded(var messages) = timelineState,
               let idx = messages.firstIndex(where: { $0.id == messageID }) {
                let msg = messages[idx]
                messages[idx] = Message(
                    id: msg.id, roomID: msg.roomID, userID: msg.userID,
                    username: msg.username, content: msg.content,
                    createdAt: msg.createdAt, mentions: msg.mentions,
                    reactions: response.reactions,
                    attachments: msg.attachments
                )
                timelineState = .loaded(messages)
            }
        } catch {
            reportError(area: "messages", action: "toggle_reaction", error: error)
            // Silently fail — WebSocket will correct
        }
    }

    public func canDeleteMessage(_ message: Message) -> Bool {
        let currentUserID = selectedBootstrap?.user.id ?? selectedServer?.userID
        if message.userID == currentUserID {
            return true
        }
        return currentUserHasPermission(\.manageMessages)
    }

    public var canManageChannels: Bool {
        currentUserHasPermission(\.manageChannels)
    }

    public func canEditRoom(_ room: Room) -> Bool {
        room.type != .dm && canManageChannels
    }

    public var canManageServerSettings: Bool {
        currentUserHasPermission(\.manageServerSettings)
    }

    public var canManageRoles: Bool {
        currentUserHasPermission(\.manageRoles)
    }

    public var canManageEmojis: Bool {
        currentUserHasPermission(\.manageEmojis)
    }

    public func updateServerSettings(serverName: String, systemChannelID: String) async throws -> ServerSettings {
        let trimmed = serverName.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty,
              let server = selectedServer ?? savedServers.first,
              case .loaded(var bootstrap) = bootstrapState
        else {
            throw CocoaError(.fileNoSuchFile)
        }

        let updated = try await dependencies.serverService.updateServerSettings(
            serverName: trimmed,
            systemChannelID: systemChannelID,
            server: server
        )
        bootstrap.serverSettings = updated
        bootstrapState = .loaded(bootstrap)
        await persistServerSettingsMetadata(updated, for: server, updatesName: true)
        return updated
    }

    public func uploadServerBanner(data: Data, filename: String, mimeType: String) async throws -> ServerSettings {
        guard let server = selectedServer ?? savedServers.first,
              case .loaded(var bootstrap) = bootstrapState
        else {
            throw CocoaError(.fileNoSuchFile)
        }
        let updated = try await dependencies.serverService.uploadServerBanner(
            data: data,
            filename: filename,
            mimeType: mimeType,
            server: server
        )
        bootstrap.serverSettings = updated
        bootstrapState = .loaded(bootstrap)
        await persistServerSettingsMetadata(updated, for: server, updatesName: true)
        return updated
    }

    public func deleteServerBanner() async throws -> ServerSettings {
        guard let server = selectedServer ?? savedServers.first,
              case .loaded(var bootstrap) = bootstrapState
        else {
            throw CocoaError(.fileNoSuchFile)
        }
        let updated = try await dependencies.serverService.deleteServerBanner(server: server)
        bootstrap.serverSettings = updated
        bootstrapState = .loaded(bootstrap)
        await persistServerSettingsMetadata(updated, for: server, updatesName: true)
        return updated
    }

    public func uploadServerIcon(data: Data, filename: String, mimeType: String) async throws -> ServerSettings {
        guard let server = selectedServer ?? savedServers.first,
              case .loaded(var bootstrap) = bootstrapState
        else {
            throw CocoaError(.fileNoSuchFile)
        }
        let updated = try await dependencies.serverService.uploadServerIcon(
            data: data,
            filename: filename,
            mimeType: mimeType,
            server: server
        )
        bootstrap.serverSettings = updated
        bootstrapState = .loaded(bootstrap)
        await persistServerSettingsMetadata(updated, for: server, updatesName: true)
        return updated
    }

    public func deleteServerIcon() async throws -> ServerSettings {
        guard let server = selectedServer ?? savedServers.first,
              case .loaded(var bootstrap) = bootstrapState
        else {
            throw CocoaError(.fileNoSuchFile)
        }
        let updated = try await dependencies.serverService.deleteServerIcon(server: server)
        bootstrap.serverSettings = updated
        bootstrapState = .loaded(bootstrap)
        await persistServerSettingsMetadata(updated, for: server, updatesName: true)
        return updated
    }

    public func createCategory(name: String) async throws -> BlabCore.Category {
        let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty,
              let server = selectedServer ?? savedServers.first,
              case .loaded(var bootstrap) = bootstrapState
        else {
            throw CocoaError(.fileNoSuchFile)
        }

        let category = try await dependencies.serverService.createCategory(name: trimmed, server: server)
        if !bootstrap.categories.contains(where: { $0.id == category.id }) {
            bootstrap.categories.append(category)
        }
        bootstrapState = .loaded(bootstrap)
        return category
    }

    public func updateCategory(categoryID: String, name: String) async throws -> BlabCore.Category {
        let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty,
              let server = selectedServer ?? savedServers.first,
              case .loaded(var bootstrap) = bootstrapState
        else {
            throw CocoaError(.fileNoSuchFile)
        }

        let updated = try await dependencies.serverService.updateCategory(
            categoryID: categoryID,
            name: trimmed,
            server: server
        )
        if let index = bootstrap.categories.firstIndex(where: { $0.id == categoryID }) {
            bootstrap.categories[index] = updated
        }
        bootstrapState = .loaded(bootstrap)
        return updated
    }

    public func deleteCategory(categoryID: String) async throws {
        guard let server = selectedServer ?? savedServers.first,
              case .loaded(var bootstrap) = bootstrapState
        else {
            throw CocoaError(.fileNoSuchFile)
        }

        try await dependencies.serverService.deleteCategory(categoryID: categoryID, server: server)
        bootstrap.categories.removeAll { $0.id == categoryID }
        bootstrapState = .loaded(bootstrap)
    }

    public func createRoom(name: String, type: RoomKind, categoryID: String?) async throws -> Room {
        let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty,
              let server = selectedServer ?? savedServers.first,
              case .loaded(var bootstrap) = bootstrapState
        else {
            throw CocoaError(.fileNoSuchFile)
        }

        let room = try await dependencies.serverService.createRoom(
            name: trimmed,
            type: type,
            categoryID: (categoryID ?? "").nilIfEmpty,
            server: server
        )
        if !bootstrap.rooms.contains(where: { $0.id == room.id }) {
            bootstrap.rooms.append(room)
        }
        bootstrapState = .loaded(bootstrap)
        presentedSheet = nil
        await selectRoom(room.id)
        return room
    }

    public func updateRoom(roomID: String, name: String, audioQuality: String?, categoryID: String?) async throws -> Room {
        let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty,
              let server = selectedServer ?? savedServers.first,
              case .loaded(var bootstrap) = bootstrapState
        else {
            throw CocoaError(.fileNoSuchFile)
        }

        let updated = try await dependencies.serverService.updateRoom(
            roomID: roomID,
            name: trimmed,
            audioQuality: audioQuality,
            categoryID: (categoryID ?? "").nilIfEmpty,
            server: server
        )
        if let index = bootstrap.rooms.firstIndex(where: { $0.id == roomID }) {
            bootstrap.rooms[index] = updated
        }
        bootstrapState = .loaded(bootstrap)
        return updated
    }

    public func deleteRoom(roomID: String) async throws {
        guard let server = selectedServer ?? savedServers.first,
              case .loaded(var bootstrap) = bootstrapState
        else {
            throw CocoaError(.fileNoSuchFile)
        }

        if voiceSession.activeRoom?.id == roomID {
            await leaveVoice()
        }
        try await dependencies.serverService.deleteRoom(roomID: roomID, server: server)
        bootstrap.rooms.removeAll { $0.id == roomID }
        bootstrap.readPositions.removeAll { $0.roomID == roomID }
        bootstrap.mentionCounts[roomID] = nil
        bootstrapState = .loaded(bootstrap)
        if self.roomID == roomID {
            route = .server(serverID: server.id)
            timelineState = .idle
        }
    }

    public func canMoveRoom(_ room: Room, direction: ManagementMoveDirection) -> Bool {
        guard room.type != .dm,
              let bootstrap = selectedBootstrap
        else { return false }
        let siblings = orderedRooms(in: room.categoryID, bootstrap: bootstrap)
        guard let index = siblings.firstIndex(where: { $0.id == room.id }) else { return false }
        switch direction {
        case .up:
            return index > 0
        case .down:
            return index < siblings.count - 1
        }
    }

    public func moveRoom(_ room: Room, direction: ManagementMoveDirection) async {
        guard let server = selectedServer ?? savedServers.first,
              case .loaded(var bootstrap) = bootstrapState
        else { return }
        var siblings = orderedRooms(in: room.categoryID, bootstrap: bootstrap)
        guard let source = siblings.firstIndex(where: { $0.id == room.id }) else { return }
        let destination = direction == .up ? source - 1 : source + 1
        guard siblings.indices.contains(destination) else { return }
        siblings.swapAt(source, destination)
        let roomIDs = siblings.map(\.id)
        let positions = Dictionary(uniqueKeysWithValues: roomIDs.enumerated().map { ($0.element, $0.offset) })
        for index in bootstrap.rooms.indices {
            if let position = positions[bootstrap.rooms[index].id] {
                bootstrap.rooms[index] = bootstrap.rooms[index].withPosition(position)
            }
        }
        bootstrapState = .loaded(bootstrap)
        do {
            try await dependencies.serverService.reorderRooms(roomIDs: roomIDs, server: server)
        } catch {
            if let refreshed = try? await dependencies.serverService.bootstrap(for: server) {
                bootstrapState = .loaded(refreshed)
            }
        }
    }

    public func roleMemberCount(for role: Role) -> Int {
        guard let bootstrap = selectedBootstrap else { return 0 }
        if role.isEveryone {
            return serverUsers(in: bootstrap).count
        }
        return serverUsers(in: bootstrap).filter { user in
            user.roles.contains { $0.id == role.id }
        }.count
    }

    public func createRole(named name: String = "New Role") async throws -> Role {
        let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty,
              let server = selectedServer ?? savedServers.first,
              case .loaded(var bootstrap) = bootstrapState
        else {
            throw CocoaError(.fileNoSuchFile)
        }

        let nextPosition = (bootstrap.roles.map(\.position).max() ?? -1) + 1
        let role = try await dependencies.serverService.createRole(
            RoleMutation(name: trimmed, position: nextPosition),
            server: server
        )
        if !bootstrap.roles.contains(where: { $0.id == role.id }) {
            bootstrap.roles.append(role)
        }
        bootstrapState = .loaded(bootstrap)
        return role
    }

    public func updateRole(roleID: String, mutation: RoleMutation) async throws -> Role {
        let trimmed = mutation.name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty,
              let server = selectedServer ?? savedServers.first,
              case .loaded(var bootstrap) = bootstrapState
        else {
            throw CocoaError(.fileNoSuchFile)
        }

        let normalized = RoleMutation(
            name: trimmed,
            color: mutation.color.trimmingCharacters(in: .whitespacesAndNewlines),
            icon: mutation.icon.trimmingCharacters(in: .whitespacesAndNewlines),
            position: mutation.position,
            displaySeparately: mutation.displaySeparately,
            mentionable: mutation.mentionable,
            permissions: mutation.permissions
        )
        let updated = try await dependencies.serverService.updateRole(roleID: roleID, mutation: normalized, server: server)
        applyRoleDefinition(updated, in: &bootstrap)
        bootstrapState = .loaded(bootstrap)
        return updated
    }

    public func deleteRole(roleID: String) async throws {
        guard let server = selectedServer ?? savedServers.first,
              case .loaded(var bootstrap) = bootstrapState
        else {
            throw CocoaError(.fileNoSuchFile)
        }
        guard role(withID: roleID)?.isSystem != true else {
            throw CocoaError(.fileWriteNoPermission)
        }

        try await dependencies.serverService.deleteRole(roleID: roleID, server: server)
        bootstrap.roles.removeAll { $0.id == roleID }
        applyRoleRemoval(roleID: roleID, in: &bootstrap)
        bootstrapState = .loaded(bootstrap)
    }

    public func moveRoles(fromOffsets source: IndexSet, toOffset destination: Int) async {
        guard let server = selectedServer ?? savedServers.first,
              case .loaded(var bootstrap) = bootstrapState
        else { return }
        var roles = bootstrap.roles.sorted { $0.position < $1.position }
        roles.move(fromOffsets: source, toOffset: destination)
        let roleIDs = roles.map(\.id)
        let positions = Dictionary(uniqueKeysWithValues: roleIDs.enumerated().map { ($0.element, $0.offset) })
        for index in bootstrap.roles.indices {
            if let position = positions[bootstrap.roles[index].id] {
                bootstrap.roles[index] = bootstrap.roles[index].withPosition(position)
            }
        }
        let updatedRoles = bootstrap.roles
        for role in updatedRoles {
            updateUserCopies(roleID: role.id, in: &bootstrap) { user in
                user.withRoleDefinition(role)
            }
        }
        bootstrapState = .loaded(bootstrap)
        do {
            try await dependencies.serverService.reorderRoles(roleIDs: roleIDs, server: server)
        } catch {
            if let refreshed = try? await dependencies.serverService.bootstrap(for: server) {
                bootstrapState = .loaded(refreshed)
            }
        }
    }

    public func listRoleMembers(roleID: String) async throws -> [String] {
        guard let server = selectedServer ?? savedServers.first else {
            throw CocoaError(.fileNoSuchFile)
        }
        return try await dependencies.serverService.listRoleMembers(roleID: roleID, server: server)
    }

    public func addRoleMember(roleID: String, userID: String) async throws {
        guard let server = selectedServer ?? savedServers.first,
              case .loaded(var bootstrap) = bootstrapState,
              let role = bootstrap.roles.first(where: { $0.id == roleID })
        else {
            throw CocoaError(.fileNoSuchFile)
        }
        guard !role.isEveryone else {
            throw CocoaError(.fileWriteNoPermission)
        }

        try await dependencies.serverService.addRoleMember(roleID: roleID, userID: userID, server: server)
        applyRoleMembership(role: role, userID: userID, isMember: true, in: &bootstrap)
        bootstrapState = .loaded(bootstrap)
    }

    public func removeRoleMember(roleID: String, userID: String) async throws {
        guard let server = selectedServer ?? savedServers.first,
              case .loaded(var bootstrap) = bootstrapState,
              let role = bootstrap.roles.first(where: { $0.id == roleID })
        else {
            throw CocoaError(.fileNoSuchFile)
        }
        guard !role.isEveryone else {
            throw CocoaError(.fileWriteNoPermission)
        }

        try await dependencies.serverService.removeRoleMember(roleID: roleID, userID: userID, server: server)
        applyRoleMembership(role: role, userID: userID, isMember: false, in: &bootstrap)
        bootstrapState = .loaded(bootstrap)
    }

    public func uploadEmoji(name: String, data: Data, filename: String, mimeType: String) async throws -> Emoji {
        let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard !trimmed.isEmpty,
              let server = selectedServer ?? savedServers.first,
              case .loaded(var bootstrap) = bootstrapState
        else {
            throw CocoaError(.fileNoSuchFile)
        }

        let emoji = try await dependencies.serverService.uploadEmoji(
            name: trimmed,
            data: data,
            filename: filename,
            mimeType: mimeType,
            server: server
        )
        upsertEmoji(emoji, in: &bootstrap)
        bootstrapState = .loaded(bootstrap)
        emojiImageCache.load(emojis: bootstrap.emojis)
        return emoji
    }

    public func deleteEmoji(emojiID: String) async throws {
        guard let server = selectedServer ?? savedServers.first,
              case .loaded(var bootstrap) = bootstrapState
        else {
            throw CocoaError(.fileNoSuchFile)
        }

        try await dependencies.serverService.deleteEmoji(emojiID: emojiID, server: server)
        bootstrap.emojis.removeAll { $0.id == emojiID }
        bootstrapState = .loaded(bootstrap)
        emojiImageCache.load(emojis: bootstrap.emojis)
    }

    public func canMoveCategory(_ category: BlabCore.Category, direction: ManagementMoveDirection) -> Bool {
        guard !category.isSystem, let bootstrap = selectedBootstrap else { return false }
        let categories = orderedManagedCategories(bootstrap: bootstrap)
        guard let index = categories.firstIndex(where: { $0.id == category.id }) else { return false }
        switch direction {
        case .up:
            return index > 0
        case .down:
            return index < categories.count - 1
        }
    }

    public func moveCategory(_ category: BlabCore.Category, direction: ManagementMoveDirection) async {
        guard let server = selectedServer ?? savedServers.first,
              case .loaded(var bootstrap) = bootstrapState
        else { return }
        var managed = orderedManagedCategories(bootstrap: bootstrap)
        guard let source = managed.firstIndex(where: { $0.id == category.id }) else { return }
        let destination = direction == .up ? source - 1 : source + 1
        guard managed.indices.contains(destination) else { return }
        managed.swapAt(source, destination)

        var managedIndex = 0
        let reorderedAll = bootstrap.categories
            .sorted { $0.position < $1.position }
            .map { existing in
                if existing.isSystem {
                    return existing
                }
                defer { managedIndex += 1 }
                return managed[managedIndex]
            }
        let categoryIDs = reorderedAll.map(\.id)
        bootstrap.categories = reorderedAll.enumerated().map { offset, category in
            category.withPosition(offset)
        }
        bootstrapState = .loaded(bootstrap)
        do {
            try await dependencies.serverService.reorderCategories(categoryIDs: categoryIDs, server: server)
        } catch {
            if let refreshed = try? await dependencies.serverService.bootstrap(for: server) {
                bootstrapState = .loaded(refreshed)
            }
        }
    }

    public func deleteMessage(_ message: Message) async {
        guard canDeleteMessage(message),
              let server = selectedServer ?? savedServers.first,
              let roomID
        else { return }

        do {
            try await dependencies.serverService.deleteMessage(
                messageID: message.id,
                roomID: roomID,
                server: server
            )
            if case .loaded(var messages) = timelineState {
                messages.removeAll { $0.id == message.id }
                timelineState = .loaded(messages)
            }
        } catch {
            // Keep the message visible; the server remains the source of truth.
        }
    }

    public func uploadAvatar(data: Data, filename: String, mimeType: String) async throws -> User {
        guard let server = selectedServer ?? savedServers.first else {
            throw CocoaError(.fileNoSuchFile)
        }
        let updated = try await dependencies.serverService.uploadAvatar(
            data: data,
            filename: filename,
            mimeType: mimeType,
            server: server
        )
        await applyCurrentUserUpdate(updated, server: server)
        return updated
    }

    public func deleteAvatar() async throws -> User {
        guard let server = selectedServer ?? savedServers.first else {
            throw CocoaError(.fileNoSuchFile)
        }
        let updated = try await dependencies.serverService.deleteAvatar(server: server)
        await applyCurrentUserUpdate(updated, server: server)
        return updated
    }

    public func updateNameplate(_ nameplate: String) async throws -> User {
        guard let server = selectedServer ?? savedServers.first else {
            throw CocoaError(.fileNoSuchFile)
        }
        let updated = try await dependencies.serverService.updateNameplate(nameplate, server: server)
        await applyCurrentUserUpdate(updated, server: server)
        return updated
    }

    private func currentUserHasPermission(_ permission: KeyPath<RolePermissions, Bool>) -> Bool {
        guard let bootstrap = selectedBootstrap else { return false }
        let roleIDs = Set(bootstrap.user.roles.map(\.id))
        return bootstrap.roles.contains { role in
            (role.isEveryone || roleIDs.contains(role.id)) && role.permissions[keyPath: permission]
        }
    }

    private func orderedRooms(in categoryID: String?, bootstrap: ServerBootstrap) -> [Room] {
        bootstrap.rooms
            .filter { $0.type != .dm && $0.categoryID == categoryID }
            .sorted { $0.position < $1.position }
    }

    private func orderedManagedCategories(bootstrap: ServerBootstrap) -> [BlabCore.Category] {
        bootstrap.categories
            .filter { !$0.isSystem }
            .sorted { $0.position < $1.position }
    }

    public func markCurrentRoomRead() {
        guard let roomID,
              let server = selectedServer ?? savedServers.first,
              case .loaded(var bootstrap) = bootstrapState
        else { return }

        let existingLatestID = bootstrap.readPositions.first(where: { $0.roomID == roomID })?.latestMessageID ?? ""
        guard let effectiveLatestID = latestMessageID(for: roomID, existingLatestID: existingLatestID) else {
            return
        }

        upsertReadPosition(
            roomID: roomID,
            lastReadMessageID: effectiveLatestID,
            latestMessageID: effectiveLatestID,
            in: &bootstrap
        )
        bootstrap.mentionCounts[roomID] = 0
        bootstrapState = .loaded(bootstrap)
        updateAppBadge()

        Task {
            try? await dependencies.serverService.markRoomRead(
                roomID: roomID, lastReadMessageID: effectiveLatestID, server: server
            )
        }
    }

    public func markRoomRead(roomID: String, latestMessageID: String?) {
        guard let server = selectedServer ?? savedServers.first,
              case .loaded(var bootstrap) = bootstrapState
        else { return }

        let existingLatestID = bootstrap.readPositions.first(where: { $0.roomID == roomID })?.latestMessageID ?? ""
        let effectiveLatestID = [latestMessageID, existingLatestID]
            .compactMap { $0 }
            .filter { !$0.isEmpty }
            .max { extractMsgNumber($0) < extractMsgNumber($1) }

        guard let effectiveLatestID else { return }

        upsertReadPosition(
            roomID: roomID,
            lastReadMessageID: effectiveLatestID,
            latestMessageID: effectiveLatestID,
            in: &bootstrap
        )
        bootstrap.mentionCounts[roomID] = 0
        bootstrapState = .loaded(bootstrap)
        updateAppBadge()

        Task {
            try? await dependencies.serverService.markRoomRead(
                roomID: roomID,
                lastReadMessageID: effectiveLatestID,
                server: server
            )
        }
    }

    private func captureUnreadSeparatorAnchor(for roomID: String) {
        unreadSeparatorAfterMessageID = nil
        showsUnreadSeparatorAtTimelineStart = false

        guard let bootstrap = selectedBootstrap,
              let position = bootstrap.readPositions.first(where: { $0.roomID == roomID }),
              !position.latestMessageID.isEmpty
        else { return }

        if position.lastReadMessageID.isEmpty {
            showsUnreadSeparatorAtTimelineStart = true
        } else if extractMsgNumber(position.latestMessageID) > extractMsgNumber(position.lastReadMessageID) {
            unreadSeparatorAfterMessageID = position.lastReadMessageID
        }
    }

    private func clearUnreadSeparator() {
        unreadSeparatorAfterMessageID = nil
        showsUnreadSeparatorAtTimelineStart = false
    }

    private func latestMessageID(for roomID: String, existingLatestID: String) -> String? {
        var effectiveLatestID = existingLatestID
        if case let .loaded(messages) = timelineState,
           let lastMessage = messages.last(where: { $0.roomID == roomID }),
           isMessageID(lastMessage.id, newerThan: effectiveLatestID) {
            effectiveLatestID = lastMessage.id
        }
        return effectiveLatestID.isEmpty ? nil : effectiveLatestID
    }

    private func isMessageID(_ lhs: String, newerThan rhs: String) -> Bool {
        guard !lhs.isEmpty else { return false }
        guard !rhs.isEmpty else { return true }
        return extractMsgNumber(lhs) > extractMsgNumber(rhs)
    }

    private func upsertReadPosition(
        roomID: String,
        lastReadMessageID: String,
        latestMessageID: String,
        in bootstrap: inout ServerBootstrap
    ) {
        let position = RoomUnread(
            roomID: roomID,
            lastReadMessageID: lastReadMessageID,
            latestMessageID: latestMessageID
        )
        if let posIdx = bootstrap.readPositions.firstIndex(where: { $0.roomID == roomID }) {
            bootstrap.readPositions[posIdx] = position
        } else {
            bootstrap.readPositions.append(position)
        }
    }

    private func upsertConversation(_ conversation: Conversation, in bootstrap: inout ServerBootstrap) {
        if let idx = bootstrap.conversations.firstIndex(where: { $0.room.id == conversation.room.id }) {
            bootstrap.conversations[idx] = conversation
        } else {
            bootstrap.conversations.insert(conversation, at: 0)
        }
    }

    private func serverUsers(in bootstrap: ServerBootstrap) -> [User] {
        var users = bootstrap.users
        if let index = users.firstIndex(where: { $0.id == bootstrap.user.id }) {
            users[index] = bootstrap.user
        } else {
            users.append(bootstrap.user)
        }
        return users
    }

    private func applyRoleDefinition(_ role: Role, in bootstrap: inout ServerBootstrap) {
        if let index = bootstrap.roles.firstIndex(where: { $0.id == role.id }) {
            bootstrap.roles[index] = role
        } else {
            bootstrap.roles.append(role)
        }
        updateUserCopies(roleID: role.id, in: &bootstrap) { user in
            user.withRoleDefinition(role)
        }
    }

    private func applyRoleRemoval(roleID: String, in bootstrap: inout ServerBootstrap) {
        updateUserCopies(roleID: roleID, in: &bootstrap) { user in
            user.withoutRole(roleID)
        }
    }

    private func upsertEmoji(_ emoji: Emoji, in bootstrap: inout ServerBootstrap) {
        if let index = bootstrap.emojis.firstIndex(where: { $0.id == emoji.id }) {
            bootstrap.emojis[index] = emoji
        } else {
            bootstrap.emojis.removeAll { $0.name == emoji.name }
            bootstrap.emojis.append(emoji)
        }
        bootstrap.emojis.sort { $0.name.localizedCaseInsensitiveCompare($1.name) == .orderedAscending }
    }

    private func applyRoleMembership(role: Role, userID: String, isMember: Bool, in bootstrap: inout ServerBootstrap) {
        updateUserCopies(userID: userID, in: &bootstrap) { user in
            isMember ? user.withRoleDefinition(role) : user.withoutRole(role.id)
        }
    }

    private func updateUserCopies(roleID: String, in bootstrap: inout ServerBootstrap, transform: (User) -> User) {
        updateUserCopies(in: &bootstrap, where: { $0.roles.contains { $0.id == roleID } }, transform: transform)
    }

    private func updateUserCopies(userID: String, in bootstrap: inout ServerBootstrap, transform: (User) -> User) {
        updateUserCopies(in: &bootstrap, where: { $0.id == userID }, transform: transform)
    }

    private func updateUserCopies(in bootstrap: inout ServerBootstrap, where shouldUpdate: (User) -> Bool, transform: (User) -> User) {
        if shouldUpdate(bootstrap.user) {
            bootstrap.user = transform(bootstrap.user)
        }
        for index in bootstrap.users.indices where shouldUpdate(bootstrap.users[index]) {
            bootstrap.users[index] = transform(bootstrap.users[index])
        }
        for conversationIndex in bootstrap.conversations.indices {
            var members = bootstrap.conversations[conversationIndex].members
            var didChange = false
            for memberIndex in members.indices where shouldUpdate(members[memberIndex]) {
                members[memberIndex] = transform(members[memberIndex])
                didChange = true
            }
            if didChange {
                bootstrap.conversations[conversationIndex] = Conversation(
                    room: bootstrap.conversations[conversationIndex].room,
                    members: members
                )
            }
        }
    }

    private func applyUpdatedUser(_ updated: User, in bootstrap: inout ServerBootstrap) {
        let currentUser = bootstrap.user.id == updated.id ? bootstrap.user : nil
        let existingUser = bootstrap.users.first(where: { $0.id == updated.id }) ?? currentUser
        let merged = mergeUpdatedUser(updated, withExisting: existingUser)

        if bootstrap.user.id == merged.id {
            bootstrap.user = merged
        }
        if let idx = bootstrap.users.firstIndex(where: { $0.id == merged.id }) {
            bootstrap.users[idx] = merged
        } else {
            bootstrap.users.append(merged)
        }

        for conversationIndex in bootstrap.conversations.indices {
            var members = bootstrap.conversations[conversationIndex].members
            if let memberIndex = members.firstIndex(where: { $0.id == merged.id }) {
                members[memberIndex] = mergeUpdatedUser(merged, withExisting: members[memberIndex])
                bootstrap.conversations[conversationIndex] = Conversation(
                    room: bootstrap.conversations[conversationIndex].room,
                    members: members
                )
            }
        }
    }

    private func mergeUpdatedUser(_ updated: User, withExisting existing: User?) -> User {
        guard updated.roles.isEmpty, let existing, !existing.roles.isEmpty else {
            return updated
        }
        return User(
            id: updated.id,
            username: updated.username,
            createdAt: updated.createdAt,
            lastSeenAt: updated.lastSeenAt,
            avatarURL: updated.avatarURL,
            nameplate: updated.nameplate,
            roles: existing.roles
        )
    }

    private func applyCurrentUserUpdate(_ updated: User, server: SavedServer) async {
        guard case .loaded(var bootstrap) = bootstrapState else { return }
        applyUpdatedUser(updated, in: &bootstrap)
        bootstrapState = .loaded(bootstrap)

        if let index = savedServers.firstIndex(where: { $0.id == server.id }) {
            savedServers[index].username = bootstrap.user.username
            savedServers[index].userID = bootstrap.user.id
            savedServers[index].avatarURL = bootstrap.user.avatarURL
        }
        try? await dependencies.sessionStore.updateServer(
            url: server.url,
            updates: SavedServerUpdate(
                username: bootstrap.user.username,
                userID: bootstrap.user.id,
                avatarURL: .some(bootstrap.user.avatarURL)
            )
        )
    }

    private func persistServerSettingsMetadata(_ settings: ServerSettings, for server: SavedServer, updatesName: Bool) async {
        if let index = savedServers.firstIndex(where: { $0.id == server.id }) {
            if updatesName {
                savedServers[index].name = settings.serverName
            }
            savedServers[index].serverIconURL = settings.serverIconURL
        }
        var updates = SavedServerUpdate(serverIconURL: .some(settings.serverIconURL))
        if updatesName {
            updates.name = settings.serverName
        }
        try? await dependencies.sessionStore.updateServer(
            url: server.url,
            updates: updates
        )
    }

    private func persistSelectedServerSettingsMetadata(_ settings: ServerSettings) {
        guard let server = selectedServer else { return }
        Task { @MainActor in
            await persistServerSettingsMetadata(settings, for: server, updatesName: true)
        }
    }

    private func updateAppBadge() {
        guard case let .loaded(bootstrap) = bootstrapState else { return }
        let activeMentions = bootstrap.mentionCounts.values.reduce(0, +)
        let inactiveMentions = serverUnreadStates.values.reduce(0) { $0 + $1.mentionCount }
        let totalMentions = activeMentions + inactiveMentions
        let hasUnread = bootstrap.readPositions.contains { position in
            guard !position.latestMessageID.isEmpty else { return false }
            if position.lastReadMessageID.isEmpty { return true }
            return extractMsgNumber(position.latestMessageID) > extractMsgNumber(position.lastReadMessageID)
        } || serverUnreadStates.values.contains(where: \.hasUnread)
        let badgeCount = totalMentions > 0 ? totalMentions : (hasUnread ? 1 : 0)
        Task {
            try? await dependencies.appBadgeService.setBadgeCount(badgeCount)
        }
    }

    public func addServer(_ server: SavedServer) async {
        do {
            try await dependencies.sessionStore.addServer(server)
            savedServers.removeAll { $0.url == server.url }
            savedServers.append(server)
            savedServers.sort { $0.order < $1.order }
            registerAPNSToken(for: server)
            refreshInactiveServerEvents()
            await selectServer(server.id)
        } catch {
            bootstrapState = .failed(error.localizedDescription)
        }
    }

    public func removeServer(_ url: URL) async {
        do {
            if let server = savedServers.first(where: { $0.url == url }) {
                if voiceSession.activeServer?.id == server.id {
                    await voiceSession.leave()
                }
                if selectedServer?.id == server.id {
                    voiceParticipantsPollingTask?.cancel()
                    voiceParticipantsPollingTask = nil
                    voiceParticipantsByRoom = [:]
                }
                await unregisterAPNSToken(for: server)
            }
            try await dependencies.sessionStore.removeServer(url: url)
            let removedIDs = savedServers.filter { $0.url == url }.map(\.id)
            savedServers.removeAll { $0.url == url }
            for id in removedIDs {
                serverUnreadStates[id] = nil
                inactiveGlobalEventsTasks[id]?.cancel()
                inactiveGlobalEventsTasks[id] = nil
            }
            if selectedServer == nil, let first = savedServers.first {
                await selectServer(first.id)
            } else if savedServers.isEmpty {
                activeServerID = nil
                bootstrapState = .idle
                timelineState = .idle
                route = nil
                refreshInactiveServerEvents()
            } else {
                refreshInactiveServerEvents()
            }
        } catch {
            bootstrapState = .failed(error.localizedDescription)
        }
    }

    // MARK: - WebSocket Integration

    private func startGlobalEvents(server: SavedServer) {
        globalEventsTask?.cancel()
        globalEventsTask = Task { [dependencies] in
            for await output in dependencies.globalEventsService.events(server: server) {
                guard !Task.isCancelled else { return }
                switch output {
                case .event(let event):
                    applyGlobalEvent(event)
                case .reconnected:
                    do {
                        let bootstrap = try await dependencies.serverService.bootstrap(for: server)
                        guard selectedServer?.id == server.id else { return }
                        bootstrapState = .loaded(bootstrap)
                        emojiImageCache.load(emojis: bootstrap.emojis)
                    } catch {
                        // Keep existing state on reconnect-refetch failure
                    }
                }
            }
        }
    }

    private func refreshInactiveServerEvents() {
        let activeServerID = serverID
        let inactiveServers = savedServers.filter { $0.id != activeServerID && !$0.token.isEmpty }
        let inactiveIDs = Set(inactiveServers.map(\.id))

        let staleServerIDs = inactiveGlobalEventsTasks.keys.filter { !inactiveIDs.contains($0) }
        for serverID in staleServerIDs {
            inactiveGlobalEventsTasks[serverID]?.cancel()
            inactiveGlobalEventsTasks[serverID] = nil
        }

        for server in inactiveServers where inactiveGlobalEventsTasks[server.id] == nil {
            inactiveGlobalEventsTasks[server.id] = Task { [dependencies] in
                do {
                    let bootstrap = try await dependencies.serverService.bootstrap(for: server)
                    updateInactiveServerUnread(server: server, bootstrap: bootstrap)
                } catch {
                    // A later reconnect can refresh this inactive server's unread summary.
                }

                for await output in dependencies.globalEventsService.events(server: server) {
                    guard !Task.isCancelled else { return }
                    switch output {
                    case .event(let event):
                        applyInactiveServerEvent(event, server: server)
                    case .reconnected:
                        do {
                            let bootstrap = try await dependencies.serverService.bootstrap(for: server)
                            updateInactiveServerUnread(server: server, bootstrap: bootstrap)
                        } catch {
                            // Keep the existing server unread state if a background refetch fails.
                        }
                    }
                }
            }
        }
    }

    private func clearServerUnread(for serverID: String) {
        if serverUnreadStates[serverID] != nil {
            serverUnreadStates[serverID] = nil
            updateAppBadge()
        }
    }

    private func applyInactiveServerEvent(_ event: ServerEvent, server: SavedServer) {
        guard server.id != serverID else { return }
        guard case .newMessage(let notification) = event else { return }
        guard notification.userID != server.userID else { return }

        var unread = serverUnreadStates[server.id] ?? ServerUnreadState()
        unread.hasUnread = true
        if notification.mentions?.contains(server.userID) == true {
            unread.mentionCount += 1
        }
        serverUnreadStates[server.id] = unread
        updateAppBadge()
    }

    private func updateInactiveServerUnread(server: SavedServer, bootstrap: ServerBootstrap) {
        guard server.id != serverID else { return }

        let hasUnread = bootstrap.readPositions.contains { position in
            guard !position.latestMessageID.isEmpty else { return false }
            if position.lastReadMessageID.isEmpty { return true }
            return extractMsgNumber(position.latestMessageID) > extractMsgNumber(position.lastReadMessageID)
        }
        let mentionCount = bootstrap.mentionCounts.values.reduce(0, +)
        if hasUnread || mentionCount > 0 {
            serverUnreadStates[server.id] = ServerUnreadState(hasUnread: hasUnread, mentionCount: mentionCount)
        } else {
            serverUnreadStates[server.id] = nil
        }
        updateAppBadge()
    }

    private func refreshVoiceParticipants(for server: SavedServer, rooms: [Room]? = nil) async {
        let sourceRooms = rooms ?? selectedBootstrap?.rooms ?? []
        for room in sourceRooms where room.type == .voice {
            do {
                let participants = try await dependencies.serverService.listVoiceParticipants(roomID: room.id, server: server)
                guard selectedServer?.id == server.id else { return }
                let visibleParticipants = participants.filter { !isVoiceParticipantHidden(identity: $0.identity, in: room.id) }
                voiceParticipantsByRoom[room.id] = visibleParticipants
                voiceSession.updateParticipants(visibleParticipants, for: room.id)
            } catch {
                // LiveKit participant listing can fail while the media server is unavailable; realtime events can still repair state.
            }
        }
    }

    private func startVoiceParticipantsPolling(server: SavedServer) {
        voiceParticipantsPollingTask?.cancel()
        voiceParticipantsPollingTask = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(30))
                guard !Task.isCancelled else { return }
                await self?.refreshVoiceParticipantsIfCurrent(server)
            }
        }
    }

    private func refreshVoiceParticipantsIfCurrent(_ server: SavedServer) async {
        guard selectedServer?.id == server.id else { return }
        await refreshVoiceParticipants(for: server)
    }

    private func removeVoiceParticipant(identity: String, from roomID: String) {
        var participants = voiceParticipantsByRoom[roomID] ?? []
        participants.removeAll { $0.identity == identity }
        voiceParticipantsByRoom[roomID] = participants
    }

    private func hideVoiceParticipant(identity: String, from roomID: String) {
        hiddenVoiceParticipantIdentitiesByRoom[roomID, default: []].insert(identity)
    }

    private func unhideVoiceParticipant(identity: String, from roomID: String) {
        hiddenVoiceParticipantIdentitiesByRoom[roomID]?.remove(identity)
        if hiddenVoiceParticipantIdentitiesByRoom[roomID]?.isEmpty == true {
            hiddenVoiceParticipantIdentitiesByRoom[roomID] = nil
        }
    }

    private func isVoiceParticipantHidden(identity: String, in roomID: String) -> Bool {
        hiddenVoiceParticipantIdentitiesByRoom[roomID]?.contains(identity) == true
    }

    private func startRoomEvents(server: SavedServer, roomID: String) {
        roomEventsTask?.cancel()
        roomEventsTask = Task { [dependencies] in
            for await output in dependencies.roomEventsService.events(server: server, roomID: roomID) {
                guard !Task.isCancelled else { return }
                switch output {
                case .event(let event):
                    applyRoomEvent(event)
                }
            }
        }
    }

    private func applyGlobalEvent(_ event: ServerEvent) {
        guard case .loaded(var bootstrap) = bootstrapState else { return }

        switch event {
        case .roomCreated(let room):
            if !bootstrap.rooms.contains(where: { $0.id == room.id }) {
                bootstrap.rooms.append(room)
            }
        case .roomUpdated(let room):
            if let idx = bootstrap.rooms.firstIndex(where: { $0.id == room.id }) {
                bootstrap.rooms[idx] = room
            }
        case .roomDeleted(let payload):
            bootstrap.rooms.removeAll { $0.id == payload.roomID }
        case .roomsReordered:
            break // Position changes handled via roomUpdated
        case .categoryCreated(let category):
            if !bootstrap.categories.contains(where: { $0.id == category.id }) {
                bootstrap.categories.append(category)
            }
        case .categoryUpdated(let category):
            if let idx = bootstrap.categories.firstIndex(where: { $0.id == category.id }) {
                bootstrap.categories[idx] = category
            }
        case .categoryDeleted(let payload):
            bootstrap.categories.removeAll { $0.id == payload.categoryID }
        case .categoriesReordered:
            break // Position changes handled via categoryUpdated
        case .conversationCreated(let payload):
            let conversation = Conversation(room: payload.room, members: payload.members)
            if !bootstrap.conversations.contains(where: { $0.id == conversation.id }) {
                bootstrap.conversations.append(conversation)
            }
        case .conversationMembersAdded(let payload):
            if let idx = bootstrap.conversations.firstIndex(where: { $0.room.id == payload.room.id }) {
                bootstrap.conversations[idx] = Conversation(room: payload.room, members: payload.members)
            }
        case .userUpdated(let user):
            applyUpdatedUser(user, in: &bootstrap)
        case .serverSettingsUpdated(let settings):
            bootstrap.serverSettings = settings
            persistSelectedServerSettingsMetadata(settings)
        case .newMessage(let notification):
            let currentUserID = bootstrap.user.id
            let isFromCurrentUser = notification.userID == currentUserID
            let isCurrentRoom = notification.roomID == roomID
            let existingPosition = bootstrap.readPositions.first { $0.roomID == notification.roomID }
            let wasAlreadyUnread: Bool
            if let existingPosition {
                wasAlreadyUnread = !existingPosition.latestMessageID.isEmpty
                    && (existingPosition.lastReadMessageID.isEmpty
                        || extractMsgNumber(existingPosition.latestMessageID) > extractMsgNumber(existingPosition.lastReadMessageID))
            } else {
                wasAlreadyUnread = false
            }

            let shouldMarkRead = isCurrentRoom || (isFromCurrentUser && !wasAlreadyUnread)
            upsertReadPosition(
                roomID: notification.roomID,
                lastReadMessageID: shouldMarkRead ? notification.msgID : (existingPosition?.lastReadMessageID ?? ""),
                latestMessageID: notification.msgID,
                in: &bootstrap
            )

            if isCurrentRoom {
                bootstrap.mentionCounts[notification.roomID] = 0
            } else if !isFromCurrentUser,
                      notification.mentions?.contains(currentUserID) == true {
                let current = bootstrap.mentionCounts[notification.roomID] ?? 0
                bootstrap.mentionCounts[notification.roomID] = current + 1
            }

            if isCurrentRoom, let server = selectedServer ?? savedServers.first {
                Task {
                    try? await dependencies.serverService.markRoomRead(
                        roomID: notification.roomID,
                        lastReadMessageID: notification.msgID,
                        server: server
                    )
                }
            }
        case .messageDeleted:
            break
        case .emojiCreated(let payload):
            let emoji = Emoji(id: payload.id, name: payload.name, imageUrl: payload.imageUrl ?? "")
            upsertEmoji(emoji, in: &bootstrap)
            emojiImageCache.load(emojis: bootstrap.emojis)
        case .emojiDeleted(let payload):
            bootstrap.emojis.removeAll { $0.id == payload.emojiID }
            emojiImageCache.load(emojis: bootstrap.emojis)
        case .roleCreated(let role):
            applyRoleDefinition(role, in: &bootstrap)
        case .roleUpdated(let role):
            applyRoleDefinition(role, in: &bootstrap)
        case .roleDeleted(let payload):
            bootstrap.roles.removeAll { $0.id == payload.roleID }
            applyRoleRemoval(roleID: payload.roleID, in: &bootstrap)
        case .rolesReordered(let payload):
            var reordered: [Role] = []
            for id in payload.roleIDs {
                if let role = bootstrap.roles.first(where: { $0.id == id }) {
                    reordered.append(role)
                }
            }
            for role in bootstrap.roles where !payload.roleIDs.contains(role.id) {
                reordered.append(role)
            }
            bootstrap.roles = reordered.enumerated().map { offset, role in
                role.withPosition(offset)
            }
            let updatedRoles = bootstrap.roles
            for role in updatedRoles {
                updateUserCopies(roleID: role.id, in: &bootstrap) { user in
                    user.withRoleDefinition(role)
                }
            }
        case .roleMemberAdded(let payload):
            if let role = bootstrap.roles.first(where: { $0.id == payload.roleID }) {
                applyRoleMembership(role: role, userID: payload.userID, isMember: true, in: &bootstrap)
            }
        case .roleMemberRemoved(let payload):
            if let role = bootstrap.roles.first(where: { $0.id == payload.roleID }) {
                applyRoleMembership(role: role, userID: payload.userID, isMember: false, in: &bootstrap)
            }
        case .voiceParticipantJoined(let payload):
            guard !isVoiceParticipantHidden(identity: payload.identity, in: payload.roomID) else { return }
            var participants = voiceParticipantsByRoom[payload.roomID] ?? []
            if !participants.contains(where: { $0.identity == payload.identity }) {
                participants.append(VoiceParticipant(identity: payload.identity, sid: payload.identity))
                voiceParticipantsByRoom[payload.roomID] = participants
            }
            voiceSession.applyVoiceParticipantJoined(payload)
            return
        case .voiceParticipantLeft(let payload):
            removeVoiceParticipant(identity: payload.identity, from: payload.roomID)
            voiceSession.applyVoiceParticipantLeft(payload)
            return
        case .voiceTrackStatusChanged(let payload):
            guard !isVoiceParticipantHidden(identity: payload.identity, in: payload.roomID) else { return }
            var participants = voiceParticipantsByRoom[payload.roomID] ?? []
            let participant = VoiceParticipant(
                identity: payload.identity,
                sid: payload.identity,
                isMuted: payload.isMuted,
                isCameraOn: payload.isCameraOn,
                isScreenSharing: payload.isScreenSharing,
                isDeafened: payload.isDeafened
            )
            if let idx = participants.firstIndex(where: { $0.identity == payload.identity }) {
                let existing = participants[idx]
                participants[idx] = VoiceParticipant(
                    identity: existing.identity,
                    sid: existing.sid,
                    isMuted: participant.isMuted,
                    isCameraOn: participant.isCameraOn,
                    isScreenSharing: participant.isScreenSharing,
                    isDeafened: participant.isDeafened
                )
            } else {
                participants.append(participant)
            }
            voiceParticipantsByRoom[payload.roomID] = participants
            voiceSession.applyVoiceTrackStatus(payload)
            return
        case .reactionUpdate,
             .unknown:
            return // No state mutation needed
        }

        bootstrapState = .loaded(bootstrap)
        if case .newMessage = event {
            updateAppBadge()
        }
    }

    private func applyRoomEvent(_ event: RoomEvent) {
        guard case .loaded(var messages) = timelineState else { return }

        switch event {
        case .newMessage(let message):
            if !messages.contains(where: { $0.id == message.id }) {
                messages.append(message)
                clearUnreadSeparator()
                Task { @MainActor in markCurrentRoomRead() }
            }
        case .reactionUpdate(let messageID, let reactions):
            if let idx = messages.firstIndex(where: { $0.id == messageID }) {
                var msg = messages[idx]
                msg = Message(
                    id: msg.id, roomID: msg.roomID, userID: msg.userID,
                    username: msg.username, content: msg.content,
                    createdAt: msg.createdAt, mentions: msg.mentions,
                    reactions: reactions,
                    attachments: msg.attachments
                )
                messages[idx] = msg
            }
        case .messageDeleted(_, let messageID):
            messages.removeAll { $0.id == messageID }
        case .unknown:
            return
        }

        timelineState = .loaded(messages)
    }

    public enum AuthMode: Sendable { case login, signup }

    public func probeServer(url: URL) async throws -> ServerInfo {
        try await dependencies.authService.probeServer(url: url)
    }

    public func authenticate(url: URL, serverName: String, username: String, password: String, mode: AuthMode, serverIconURL: URL? = nil) async throws {
        let response: LoginResponse
        switch mode {
        case .login:
            response = try await dependencies.authService.login(url: url, username: username, password: password, rememberMe: true)
        case .signup:
            response = try await dependencies.authService.signup(url: url, username: username, password: password, rememberMe: true)
        }
        let server = SavedServer(
            url: url,
            name: serverName,
            token: response.token,
            username: response.user.username,
            userID: response.user.id,
            avatarURL: response.user.avatarURL,
            serverIconURL: serverIconURL,
            order: savedServers.count
        )
        await addServer(server)
        presentedSheet = nil
    }

    public func logout() async {
        guard let server = selectedServer else { return }
        await unregisterAPNSToken(for: server)
        try? await dependencies.authService.logout(url: server.url, token: server.token)
        globalEventsTask?.cancel()
        globalEventsTask = nil
        inactiveGlobalEventsTasks.values.forEach { $0.cancel() }
        inactiveGlobalEventsTasks = [:]
        roomEventsTask?.cancel()
        roomEventsTask = nil
        voiceParticipantsPollingTask?.cancel()
        voiceParticipantsPollingTask = nil
        await voiceSession.leave()
        await removeServer(server.url)
    }

    public func presentReAuthForSelectedServer() {
        guard let server = selectedServer else {
            presentedSheet = .addServer
            return
        }
        presentedSheet = .reAuth(serverURL: server.url, serverName: server.name)
    }

    public func retrySelectedServerBootstrap() async {
        guard let server = selectedServer else { return }
        await selectServer(server.id)
    }

    public func reAuthenticate(url: URL, serverName: String, username: String, password: String, mode: AuthMode) async throws {
        let response: LoginResponse
        switch mode {
        case .login:
            response = try await dependencies.authService.login(url: url, username: username, password: password, rememberMe: true)
        case .signup:
            response = try await dependencies.authService.signup(url: url, username: username, password: password, rememberMe: true)
        }

        let updates = SavedServerUpdate(
            token: response.token,
            username: response.user.username,
            userID: response.user.id,
            avatarURL: .some(response.user.avatarURL)
        )
        try? await dependencies.sessionStore.updateServer(url: url, updates: updates)

        if let index = savedServers.firstIndex(where: { $0.url == url }) {
            savedServers[index].token = response.token
            savedServers[index].username = response.user.username
            savedServers[index].userID = response.user.id
            savedServers[index].avatarURL = response.user.avatarURL
            let serverID = savedServers[index].id
            presentedSheet = nil
            registerAPNSToken(for: savedServers[index])
            await selectServer(serverID)
        }
    }

    public func handleDeepLink(_ url: URL) async {
        guard url.scheme == "blab",
              url.host == "servers" else { return }

        let components = url.pathComponents.filter { $0 != "/" }
        guard components.count >= 3,
              components[1] == "channels",
              let serverURL = decodeBase64URL(components[0])
        else { return }

        let roomID = components[2]

        await handleRoomLink(serverURL: serverURL, roomID: roomID)
    }

    public func handleNotification(_ userInfo: [AnyHashable: Any]) async {
        await handleNotification(
            roomID: notificationRoomID(from: userInfo),
            serverURL: notificationServerURLString(from: userInfo),
            urlString: userInfo["url"] as? String
        )
    }

    public func handleNotification(roomID: String?, serverURL: String?, urlString: String?) async {
        if let urlString,
           let url = URL(string: urlString),
           url.scheme == "blab" {
            await handleDeepLink(url)
            return
        }

        guard let roomID, !roomID.isEmpty else { return }
        if let serverURL = notificationServerURL(from: serverURL) {
            await handleRoomLink(serverURL: serverURL, roomID: roomID)
            return
        }

        if savedServers.count == 1, let server = savedServers.first {
            await handleRoomLink(serverURL: server.url, roomID: roomID)
        } else if let server = selectedServer {
            await handleRoomLink(serverURL: server.url, roomID: roomID)
        }
    }

    private func handleRoomLink(serverURL: URL, roomID: String) async {
        if let server = savedServers.first(where: { $0.url == serverURL }) {
            if !server.token.isEmpty {
                pendingDeepLink = DeepLinkDestination(serverURL: serverURL, roomID: roomID)
                await selectServer(server.id)
            } else {
                pendingDeepLink = DeepLinkDestination(serverURL: serverURL, roomID: roomID)
                presentedSheet = .reAuth(serverURL: serverURL, serverName: server.name)
            }
        } else {
            pendingDeepLink = DeepLinkDestination(serverURL: serverURL, roomID: roomID)
            presentedSheet = .addServerWithURL(url: serverURL, serverName: nil)
        }
    }

    private func notificationRoomID(from userInfo: [AnyHashable: Any]) -> String? {
        if let roomID = userInfo["roomId"] as? String, !roomID.isEmpty {
            return roomID
        }
        if let roomID = userInfo["roomID"] as? String, !roomID.isEmpty {
            return roomID
        }
        guard let urlString = userInfo["url"] as? String,
              let url = URL(string: urlString, relativeTo: URL(string: "https://blab.invalid"))
        else { return nil }
        let components = url.pathComponents.filter { $0 != "/" }
        guard components.count >= 2, components[0] == "dm" else { return nil }
        return components[1]
    }

    private func notificationServerURL(from userInfo: [AnyHashable: Any]) -> URL? {
        notificationServerURL(from: notificationServerURLString(from: userInfo))
    }

    private func notificationServerURLString(from userInfo: [AnyHashable: Any]) -> String? {
        (userInfo["serverUrl"] as? String) ?? (userInfo["serverURL"] as? String)
    }

    private func notificationServerURL(from raw: String?) -> URL? {
        guard let raw, !raw.isEmpty else { return nil }
        return URL(string: raw.trimmingCharacters(in: CharacterSet(charactersIn: "/").union(.whitespacesAndNewlines)))
    }

    private func decodeBase64URL(_ string: String) -> URL? {
        var base64 = string
            .replacingOccurrences(of: "-", with: "+")
            .replacingOccurrences(of: "_", with: "/")
        let remainder = base64.count % 4
        if remainder > 0 {
            base64 += String(repeating: "=", count: 4 - remainder)
        }
        guard let data = Data(base64Encoded: base64),
              let urlString = String(data: data, encoding: .utf8)
        else { return nil }
        return URL(string: urlString)
    }

    public func handleScenePhase(_ phase: ScenePhase) {
        switch phase {
        case .background:
            globalEventsTask?.cancel()
            globalEventsTask = nil
            inactiveGlobalEventsTasks.values.forEach { $0.cancel() }
            inactiveGlobalEventsTasks = [:]
            roomEventsTask?.cancel()
            roomEventsTask = nil
            voiceParticipantsPollingTask?.cancel()
            voiceParticipantsPollingTask = nil
        case .active:
            registerAPNSTokenForSavedServers()
            if let server = selectedServer {
                Task {
                    await refreshSelectedServerAfterActivation(server)
                }
            } else {
                updateAppBadge()
            }
        default:
            break
        }
    }

    private func refreshSelectedServerAfterActivation(_ server: SavedServer) async {
        var refreshedRooms: [Room]?
        do {
            let bootstrap = try await dependencies.serverService.bootstrap(for: server)
            guard selectedServer?.id == server.id else { return }
            bootstrapState = .loaded(bootstrap)
            emojiImageCache.load(emojis: bootstrap.emojis)
            refreshedRooms = bootstrap.rooms
        } catch {
            // Keep existing state; restarted sockets can still recover via reconnect.
        }

        guard selectedServer?.id == server.id else { return }
        updateAppBadge()
        startGlobalEvents(server: server)
        refreshInactiveServerEvents()
        await refreshVoiceParticipants(for: server, rooms: refreshedRooms)
        startVoiceParticipantsPolling(server: server)
        if let roomID, selectedRoom?.type != .voice {
            startRoomEvents(server: server, roomID: roomID)
        }
    }

    public func setAPNSDeviceToken(_ token: String, environment: String) {
        apnsDeviceToken = token.lowercased()
        apnsEnvironment = environment
        registerAPNSTokenForSavedServers()
    }

    private func registerAPNSTokenForSavedServers() {
        for server in savedServers where !server.token.isEmpty {
            registerAPNSToken(for: server)
        }
    }

    private func registerAPNSToken(for server: SavedServer) {
        guard let token = apnsDeviceToken, !token.isEmpty, !server.token.isEmpty else { return }
        let key = apnsRegistrationKey(server: server, token: token, environment: apnsEnvironment)
        guard !registeredAPNSTokens.contains(key) else { return }
        registeredAPNSTokens.insert(key)

        Task { [dependencies, token, apnsEnvironment, server] in
            do {
                try await dependencies.serverService.registerAPNSDeviceToken(token, environment: apnsEnvironment, server: server)
            } catch {
                await MainActor.run {
                    _ = self.registeredAPNSTokens.remove(key)
                }
            }
        }
    }

    private func unregisterAPNSToken(for server: SavedServer) async {
        guard let token = apnsDeviceToken, !token.isEmpty, !server.token.isEmpty else { return }
        let key = apnsRegistrationKey(server: server, token: token, environment: apnsEnvironment)
        registeredAPNSTokens.remove(key)
        try? await dependencies.serverService.unregisterAPNSDeviceToken(token, environment: apnsEnvironment, server: server)
    }

    private func apnsRegistrationKey(server: SavedServer, token: String, environment: String) -> String {
        "\(server.url.absoluteString)|\(environment)|\(token)"
    }

    private func firstPrimaryRoom(in bootstrap: ServerBootstrap) -> Room? {
        bootstrap.rooms
            .filter { $0.type == .text }
            .sorted { lhs, rhs in
                if lhs.categoryID == rhs.categoryID {
                    return lhs.position < rhs.position
                }
                return (lhs.categoryID ?? "") < (rhs.categoryID ?? "")
            }
            .first ?? bootstrap.conversations.first?.room
    }
}

private extension String {
    var nilIfEmpty: String? {
        isEmpty ? nil : self
    }
}

private extension BlabCore.Category {
    func withPosition(_ position: Int) -> BlabCore.Category {
        BlabCore.Category(id: id, name: name, position: position, isSystem: isSystem, createdAt: createdAt)
    }
}

private extension User {
    func withRoleDefinition(_ role: Role) -> User {
        let userRole = UserRole(id: role.id, name: role.name, color: role.color, icon: role.icon, position: role.position)
        var nextRoles = roles.filter { $0.id != role.id }
        nextRoles.append(userRole)
        return withRoles(nextRoles.sorted { $0.position < $1.position })
    }

    func withoutRole(_ roleID: String) -> User {
        withRoles(roles.filter { $0.id != roleID })
    }

    func withRoles(_ roles: [UserRole]) -> User {
        User(
            id: id,
            username: username,
            createdAt: createdAt,
            lastSeenAt: lastSeenAt,
            avatarURL: avatarURL,
            nameplate: nameplate,
            roles: roles
        )
    }
}

private extension Role {
    func withPosition(_ position: Int) -> Role {
        Role(
            id: id,
            name: name,
            color: color,
            icon: icon,
            position: position,
            displaySeparately: displaySeparately,
            mentionable: mentionable,
            isSystem: isSystem,
            isEveryone: isEveryone,
            permissions: permissions,
            createdAt: createdAt
        )
    }
}

private extension Room {
    func withPosition(_ position: Int) -> Room {
        Room(
            id: id,
            name: name,
            type: type,
            position: position,
            audioQuality: audioQuality,
            categoryID: categoryID,
            createdAt: createdAt
        )
    }
}
