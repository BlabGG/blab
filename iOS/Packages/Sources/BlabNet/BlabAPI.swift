import Foundation
import BlabCore

public struct BlabAPI: Sendable {
    private let client: APIClient

    public init(client: APIClient) {
        self.client = client
    }

    // MARK: - Static (unauthenticated) methods

    public static func probeServer(url: URL) async throws -> ServerInfo {
        let client = APIClient(baseURL: url)
        return try await client.request(.get, path: "/server-info")
    }

    public static func login(url: URL, username: String, password: String, rememberMe: Bool = true) async throws -> LoginResponse {
        let client = APIClient(baseURL: url)
        let body = LoginBody(username: username, password: password, rememberMe: rememberMe)
        return try await client.request(.post, path: "/auth/login", body: body)
    }

    public static func signup(url: URL, username: String, password: String, rememberMe: Bool = true) async throws -> LoginResponse {
        let client = APIClient(baseURL: url)
        let body = LoginBody(username: username, password: password, rememberMe: rememberMe)
        return try await client.request(.post, path: "/auth/signup", body: body)
    }

    public static func logout(url: URL, token: String) async throws {
        let client = APIClient(baseURL: url, token: token)
        try await client.requestVoid(.post, path: "/auth/logout")
    }

    // MARK: - Instance (authenticated) methods

    public func getMe() async throws -> User {
        try await client.request(.get, path: "/auth/me")
    }

    public func listRooms() async throws -> [Room] {
        try await client.request(.get, path: "/rooms")
    }

    public func listCategories() async throws -> [BlabCore.Category] {
        try await client.request(.get, path: "/categories")
    }

    public func listConversations() async throws -> [Conversation] {
        try await client.request(.get, path: "/conversations")
    }

    public func listReadPositions() async throws -> [RoomUnread] {
        try await client.request(.get, path: "/read-positions")
    }

    public func listMentionCounts() async throws -> [String: Int] {
        try await client.request(.get, path: "/mention-counts")
    }

    public func getServerSettings() async throws -> ServerSettings {
        try await client.request(.get, path: "/server-settings")
    }

    public func updateServerSettings(serverName: String, systemChannelID: String) async throws -> ServerSettings {
        let body = ServerSettingsBody(serverName: serverName, systemChannelId: systemChannelID)
        return try await client.request(.patch, path: "/server-settings", body: body)
    }

    public func uploadServerBanner(data: Data, filename: String, mimeType: String) async throws -> ServerSettings {
        var form = MultipartFormData()
        form.append(name: "banner", filename: filename, mimeType: mimeType, data: data)
        return try await client.upload(.post, path: "/server-settings/banner", multipart: form)
    }

    public func deleteServerBanner() async throws -> ServerSettings {
        try await client.request(.delete, path: "/server-settings/banner")
    }

    public func uploadServerIcon(data: Data, filename: String, mimeType: String) async throws -> ServerSettings {
        var form = MultipartFormData()
        form.append(name: "icon", filename: filename, mimeType: mimeType, data: data)
        return try await client.upload(.post, path: "/server-settings/icon", multipart: form)
    }

    public func deleteServerIcon() async throws -> ServerSettings {
        try await client.request(.delete, path: "/server-settings/icon")
    }

    public func listUsers() async throws -> [User] {
        try await client.request(.get, path: "/users")
    }

    public func listRoles() async throws -> [Role] {
        try await client.request(.get, path: "/roles")
    }

    public func createRole(_ mutation: RoleMutation) async throws -> Role {
        try await client.request(.post, path: "/roles", body: mutation)
    }

    public func updateRole(roleID: String, mutation: RoleMutation) async throws -> Role {
        try await client.request(.patch, path: "/roles/\(roleID)", body: mutation)
    }

    public func deleteRole(roleID: String) async throws {
        try await client.requestVoid(.delete, path: "/roles/\(roleID)")
    }

    public func reorderRoles(roleIDs: [String]) async throws {
        let body = ReorderRolesBody(roleIds: roleIDs)
        try await client.requestVoid(.put, path: "/roles/order", body: body)
    }

    public func listRoleMembers(roleID: String) async throws -> [String] {
        try await client.request(.get, path: "/roles/\(roleID)/members")
    }

    public func addRoleMember(roleID: String, userID: String) async throws {
        let body = RoleMemberBody(userId: userID)
        try await client.requestVoid(.post, path: "/roles/\(roleID)/members", body: body)
    }

    public func removeRoleMember(roleID: String, userID: String) async throws {
        try await client.requestVoid(.delete, path: "/roles/\(roleID)/members/\(userID)")
    }

    public func listEmojis() async throws -> [Emoji] {
        try await client.request(.get, path: "/emojis")
    }

    public func uploadEmoji(name: String, data: Data, filename: String, mimeType: String) async throws -> Emoji {
        var form = MultipartFormData()
        form.append(name: "name", value: name)
        form.append(name: "emoji", filename: filename, mimeType: mimeType, data: data)
        return try await client.upload(.post, path: "/emojis", multipart: form)
    }

    public func deleteEmoji(emojiID: String) async throws {
        try await client.requestVoid(.delete, path: "/emojis/\(emojiID)")
    }

    public func createCategory(name: String) async throws -> BlabCore.Category {
        let body = CategoryBody(name: name)
        return try await client.request(.post, path: "/categories", body: body)
    }

    public func updateCategory(categoryID: String, name: String) async throws -> BlabCore.Category {
        let body = CategoryBody(name: name)
        return try await client.request(.patch, path: "/categories/\(categoryID)", body: body)
    }

    public func deleteCategory(categoryID: String) async throws {
        try await client.requestVoid(.delete, path: "/categories/\(categoryID)")
    }

    public func reorderCategories(categoryIDs: [String]) async throws {
        let body = ReorderCategoriesBody(categoryIDs: categoryIDs)
        try await client.requestVoid(.put, path: "/categories/order", body: body)
    }

    public func createRoom(name: String, type: RoomKind, categoryID: String?) async throws -> Room {
        let body = RoomBody(name: name, type: type.rawValue, audioQuality: nil, categoryId: categoryID)
        return try await client.request(.post, path: "/rooms", body: body)
    }

    public func updateRoom(roomID: String, name: String, audioQuality: String?, categoryID: String?) async throws -> Room {
        let body = RoomBody(name: name, type: nil, audioQuality: audioQuality, categoryId: categoryID)
        return try await client.request(.patch, path: "/rooms/\(roomID)", body: body)
    }

    public func deleteRoom(roomID: String) async throws {
        try await client.requestVoid(.delete, path: "/rooms/\(roomID)")
    }

    public func reorderRooms(roomIDs: [String]) async throws {
        let body = ReorderRoomsBody(roomIDs: roomIDs)
        try await client.requestVoid(.put, path: "/rooms/order", body: body)
    }

    public func listMessages(roomID: String, before: String? = nil) async throws -> [Message] {
        var queryItems: [URLQueryItem]?
        if let before {
            queryItems = [URLQueryItem(name: "before", value: before)]
        }
        return try await client.request(.get, path: "/rooms/\(roomID)/messages", queryItems: queryItems)
    }

    public func sendMessage(_ content: String, attachments: [MessageAttachmentUpload] = [], to roomID: String) async throws -> Message {
        if !attachments.isEmpty {
            var form = MultipartFormData()
            form.append(name: "content", value: content)
            for attachment in attachments {
                form.append(
                    name: "attachments",
                    filename: attachment.filename,
                    mimeType: attachment.mimeType,
                    data: attachment.data
                )
            }
            return try await client.upload(.post, path: "/rooms/\(roomID)/messages", multipart: form)
        }

        let body = SendMessageBody(content: content)
        return try await client.request(.post, path: "/rooms/\(roomID)/messages", body: body)
    }

    public func findOrCreateConversation(memberIDs: [String]) async throws -> Conversation {
        let body = FindOrCreateConversationBody(memberIds: memberIDs)
        return try await client.request(.post, path: "/conversations", body: body)
    }

    public func addConversationMembers(roomID: String, userIDs: [String]) async throws -> Conversation {
        let body = AddConversationMembersBody(userIds: userIDs)
        return try await client.request(.post, path: "/conversations/\(roomID)/members", body: body)
    }

    public func deleteMessage(messageID: String, roomID: String) async throws {
        try await client.requestVoid(.delete, path: "/rooms/\(roomID)/messages/\(messageID)")
    }

    public func toggleReaction(emoji: String, messageID: String, roomID: String) async throws -> ToggleReactionResponse {
        let body = ToggleReactionBody(emoji: emoji)
        return try await client.request(.put, path: "/rooms/\(roomID)/messages/\(messageID)/reactions", body: body)
    }

    public func markRoomRead(roomID: String, lastReadMessageID: String) async throws {
        let body = MarkReadBody(lastReadMsgId: lastReadMessageID)
        try await client.requestVoid(.put, path: "/rooms/\(roomID)/read-position", body: body)
    }

    public func voiceToken(roomName: String) async throws -> VoiceTokenResponse {
        let body = VoiceTokenBody(roomName: roomName)
        return try await client.request(.post, path: "/token", body: body)
    }

    public func listVoiceParticipants(roomID: String) async throws -> [VoiceParticipant] {
        try await client.request(.get, path: "/rooms/\(roomID)/participants")
    }

    public func joinVoice(roomID: String) async throws {
        try await client.requestVoid(.post, path: "/rooms/\(roomID)/voice-join")
    }

    public func leaveVoice(roomID: String) async throws {
        try await client.requestVoid(.post, path: "/rooms/\(roomID)/voice-leave")
    }

    public func reportVoiceTrackStatus(roomID: String, status: VoiceTrackStatus) async throws {
        try await client.requestVoid(.post, path: "/rooms/\(roomID)/voice-track-status", body: status)
    }

    public func listVolumePreferences() async throws -> [VolumePreference] {
        try await client.request(.get, path: "/volume-prefs")
    }

    public func setVolumePreference(targetUsername: String, volume: Int) async throws {
        let body = VolumePreferenceBody(targetUsername: targetUsername, volume: volume)
        try await client.requestVoid(.put, path: "/volume-prefs", body: body)
    }

    public func uploadAvatar(data: Data, filename: String = "avatar.jpg", mimeType: String) async throws -> User {
        var form = MultipartFormData()
        form.append(name: "avatar", filename: filename, mimeType: mimeType, data: data)
        return try await client.upload(.post, path: "/avatar", multipart: form)
    }

    public func deleteAvatar() async throws -> User {
        try await client.request(.delete, path: "/avatar")
    }

    public func updateNameplate(_ nameplate: String) async throws -> User {
        let body = NameplateBody(nameplate: nameplate)
        return try await client.request(.put, path: "/users/me/nameplate", body: body)
    }

    public func registerAPNSDeviceToken(_ token: String, environment: String) async throws {
        let body = APNSDeviceTokenBody(token: token, environment: environment)
        try await client.requestVoid(.post, path: "/push/apns-token", body: body)
    }

    public func unregisterAPNSDeviceToken(_ token: String, environment: String) async throws {
        let body = APNSDeviceTokenBody(token: token, environment: environment)
        try await client.requestVoid(.delete, path: "/push/apns-token", body: body)
    }

    public func bootstrap() async throws -> ServerBootstrap {
        async let me = getMe()
        async let rooms = listRooms()
        async let categories = listCategories()
        async let conversations = listConversations()
        async let readPositions = listReadPositions()
        async let mentionCounts = listMentionCounts()
        async let serverSettings = getServerSettings()
        async let users = listUsers()
        async let roles = listRoles()
        async let emojis = listEmojis()

        return try await ServerBootstrap(
            user: me,
            rooms: rooms,
            categories: categories,
            conversations: conversations,
            readPositions: readPositions,
            mentionCounts: mentionCounts,
            serverSettings: serverSettings,
            users: users,
            roles: roles,
            emojis: emojis
        )
    }
}

// MARK: - Request Bodies

private struct LoginBody: Encodable, Sendable {
    let username: String
    let password: String
    let rememberMe: Bool
}

private struct SendMessageBody: Encodable, Sendable {
    let content: String
}

private struct ServerSettingsBody: Encodable, Sendable {
    let serverName: String
    let systemChannelId: String
}

private struct CategoryBody: Encodable, Sendable {
    let name: String
}

private struct RoomBody: Encodable, Sendable {
    let name: String
    let type: String?
    let audioQuality: String?
    let categoryId: String?
}

private struct ReorderCategoriesBody: Encodable, Sendable {
    let categoryIDs: [String]
}

private struct ReorderRoomsBody: Encodable, Sendable {
    let roomIDs: [String]
}

private struct ReorderRolesBody: Encodable, Sendable {
    let roleIds: [String]
}

private struct RoleMemberBody: Encodable, Sendable {
    let userId: String
}

private struct FindOrCreateConversationBody: Encodable, Sendable {
    let memberIds: [String]
}

private struct AddConversationMembersBody: Encodable, Sendable {
    let userIds: [String]
}

private struct ToggleReactionBody: Encodable, Sendable {
    let emoji: String
}

private struct MarkReadBody: Encodable, Sendable {
    let lastReadMsgId: String
}

private struct VoiceTokenBody: Encodable, Sendable {
    let roomName: String
}

private struct VolumePreferenceBody: Encodable, Sendable {
    let targetUsername: String
    let volume: Int
}

private struct NameplateBody: Encodable, Sendable {
    let nameplate: String
}

private struct APNSDeviceTokenBody: Encodable, Sendable {
    let token: String
    let environment: String
}
