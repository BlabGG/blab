import Foundation

public struct Category: Identifiable, Codable, Equatable, Sendable {
    public let id: String
    public let name: String
    public let position: Int
    public let isSystem: Bool
    public let createdAt: Date

    public init(id: String, name: String, position: Int, isSystem: Bool, createdAt: Date) {
        self.id = id
        self.name = name
        self.position = position
        self.isSystem = isSystem
        self.createdAt = createdAt
    }
}

public enum RoomKind: String, Codable, CaseIterable, Sendable {
    case voice
    case text
    case dm
}

public struct Room: Identifiable, Codable, Equatable, Sendable {
    public let id: String
    public let name: String
    public let type: RoomKind
    public let position: Int
    public let audioQuality: String?
    public let categoryID: String?
    public let createdAt: Date

    enum CodingKeys: String, CodingKey {
        case id
        case name
        case type
        case position
        case audioQuality
        case categoryID = "categoryId"
        case createdAt
    }

    public init(
        id: String,
        name: String,
        type: RoomKind,
        position: Int,
        audioQuality: String? = nil,
        categoryID: String? = nil,
        createdAt: Date
    ) {
        self.id = id
        self.name = name
        self.type = type
        self.position = position
        self.audioQuality = audioQuality
        self.categoryID = categoryID
        self.createdAt = createdAt
    }
}

public struct User: Identifiable, Codable, Equatable, Sendable {
    public let id: String
    public let username: String
    public let createdAt: Date
    public let lastSeenAt: Date?
    public let avatarURL: URL?
    public let nameplate: String?
    public let roles: [UserRole]

    enum CodingKeys: String, CodingKey {
        case id
        case username
        case createdAt
        case lastSeenAt
        case avatarURL = "avatarUrl"
        case nameplate
        case roles
    }

    public init(
        id: String,
        username: String,
        createdAt: Date,
        lastSeenAt: Date? = nil,
        avatarURL: URL? = nil,
        nameplate: String? = nil,
        roles: [UserRole] = []
    ) {
        self.id = id
        self.username = username
        self.createdAt = createdAt
        self.lastSeenAt = lastSeenAt
        self.avatarURL = avatarURL
        self.nameplate = nameplate
        self.roles = roles
    }

    public init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        id = try container.decode(String.self, forKey: .id)
        username = try container.decode(String.self, forKey: .username)
        createdAt = try container.decode(Date.self, forKey: .createdAt)
        lastSeenAt = try container.decodeIfPresent(Date.self, forKey: .lastSeenAt)
        avatarURL = try container.decodeIfPresent(URL.self, forKey: .avatarURL)
        nameplate = try container.decodeIfPresent(String.self, forKey: .nameplate)
        roles = (try? container.decodeIfPresent([UserRole].self, forKey: .roles)) ?? []
    }
}

public struct UserRole: Identifiable, Codable, Equatable, Sendable {
    public let id: String
    public let name: String
    public let color: String
    public let icon: String
    public let position: Int

    public init(id: String, name: String, color: String = "", icon: String = "", position: Int = 0) {
        self.id = id
        self.name = name
        self.color = color
        self.icon = icon
        self.position = position
    }
}

public struct Reaction: Codable, Equatable, Sendable {
    public let emoji: String
    public let count: Int
    public let userIDs: [String]

    enum CodingKeys: String, CodingKey {
        case emoji
        case count
        case userIDs = "userIds"
    }

    public init(emoji: String, count: Int, userIDs: [String]) {
        self.emoji = emoji
        self.count = count
        self.userIDs = userIDs
    }
}

public enum MessageAttachmentKind: String, Codable, Equatable, Sendable {
    case image
    case video
    case file

    public init(from decoder: Decoder) throws {
        let container = try decoder.singleValueContainer()
        let rawValue = try container.decode(String.self)
        self = MessageAttachmentKind(rawValue: rawValue) ?? .file
    }

    public func encode(to encoder: Encoder) throws {
        var container = encoder.singleValueContainer()
        try container.encode(rawValue)
    }
}

public struct MessageAttachment: Identifiable, Codable, Equatable, Sendable {
    public let id: String
    public let messageID: String
    public let fileName: String
    public let contentType: String
    public let sizeBytes: Int64
    public let kind: MessageAttachmentKind
    public let url: String
    public let createdAt: Date

    enum CodingKeys: String, CodingKey {
        case id
        case messageID = "messageId"
        case fileName
        case contentType
        case sizeBytes
        case kind
        case url
        case createdAt
    }

    public init(
        id: String,
        messageID: String,
        fileName: String,
        contentType: String,
        sizeBytes: Int64,
        kind: MessageAttachmentKind,
        url: String,
        createdAt: Date
    ) {
        self.id = id
        self.messageID = messageID
        self.fileName = fileName
        self.contentType = contentType
        self.sizeBytes = sizeBytes
        self.kind = kind
        self.url = url
        self.createdAt = createdAt
    }
}

public struct MessageAttachmentUpload: Identifiable, Equatable, Sendable {
    public let id: UUID
    public let data: Data
    public let filename: String
    public let mimeType: String

    public init(
        id: UUID = UUID(),
        data: Data,
        filename: String,
        mimeType: String
    ) {
        self.id = id
        self.data = data
        self.filename = filename
        self.mimeType = mimeType
    }
}

public struct ToggleReactionResponse: Codable, Equatable, Sendable {
    public let added: Bool
    public let reactions: [Reaction]

    public init(added: Bool, reactions: [Reaction]) {
        self.added = added
        self.reactions = reactions
    }
}

public struct Message: Identifiable, Codable, Equatable, Sendable {
    public let id: String
    public let roomID: String
    public let userID: String
    public let username: String
    public let content: String
    public let createdAt: Date
    public let mentions: [String]
    public let reactions: [Reaction]
    public let attachments: [MessageAttachment]

    enum CodingKeys: String, CodingKey {
        case id
        case roomID = "roomId"
        case userID = "userId"
        case username
        case content
        case createdAt
        case mentions
        case reactions
        case attachments
    }

    public init(
        id: String,
        roomID: String,
        userID: String,
        username: String,
        content: String,
        createdAt: Date,
        mentions: [String] = [],
        reactions: [Reaction] = [],
        attachments: [MessageAttachment] = []
    ) {
        self.id = id
        self.roomID = roomID
        self.userID = userID
        self.username = username
        self.content = content
        self.createdAt = createdAt
        self.mentions = mentions
        self.reactions = reactions
        self.attachments = attachments
    }

    public init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        id = try container.decode(String.self, forKey: .id)
        roomID = try container.decode(String.self, forKey: .roomID)
        userID = try container.decode(String.self, forKey: .userID)
        username = try container.decode(String.self, forKey: .username)
        content = try container.decode(String.self, forKey: .content)
        createdAt = try container.decode(Date.self, forKey: .createdAt)
        mentions = (try? container.decodeIfPresent([String].self, forKey: .mentions)) ?? []
        reactions = (try? container.decodeIfPresent([Reaction].self, forKey: .reactions)) ?? []
        attachments = (try? container.decodeIfPresent([MessageAttachment].self, forKey: .attachments)) ?? []
    }
}

public struct RoomUnread: Codable, Equatable, Sendable {
    public let roomID: String
    public let lastReadMessageID: String
    public let latestMessageID: String

    enum CodingKeys: String, CodingKey {
        case roomID = "roomId"
        case lastReadMessageID = "lastReadMsgId"
        case latestMessageID = "latestMsgId"
    }

    public init(roomID: String, lastReadMessageID: String, latestMessageID: String) {
        self.roomID = roomID
        self.lastReadMessageID = lastReadMessageID
        self.latestMessageID = latestMessageID
    }
}

public struct VoiceTokenResponse: Codable, Equatable, Sendable {
    public let token: String
    public let wsURL: String

    enum CodingKeys: String, CodingKey {
        case token
        case wsURL = "wsUrl"
    }

    public init(token: String, wsURL: String) {
        self.token = token
        self.wsURL = wsURL
    }
}

public struct VoiceParticipant: Identifiable, Codable, Equatable, Sendable {
    public var id: String { sid.isEmpty ? identity : sid }

    public let identity: String
    public let sid: String
    public var isMuted: Bool
    public var isCameraOn: Bool
    public var isScreenSharing: Bool
    public var isDeafened: Bool

    public init(
        identity: String,
        sid: String,
        isMuted: Bool = true,
        isCameraOn: Bool = false,
        isScreenSharing: Bool = false,
        isDeafened: Bool = false
    ) {
        self.identity = identity
        self.sid = sid
        self.isMuted = isMuted
        self.isCameraOn = isCameraOn
        self.isScreenSharing = isScreenSharing
        self.isDeafened = isDeafened
    }

    public init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        identity = try container.decode(String.self, forKey: .identity)
        sid = try container.decode(String.self, forKey: .sid)
        isMuted = (try? container.decodeIfPresent(Bool.self, forKey: .isMuted)) ?? true
        isCameraOn = (try? container.decodeIfPresent(Bool.self, forKey: .isCameraOn)) ?? false
        isScreenSharing = (try? container.decodeIfPresent(Bool.self, forKey: .isScreenSharing)) ?? false
        isDeafened = (try? container.decodeIfPresent(Bool.self, forKey: .isDeafened)) ?? false
    }
}

public struct VoiceTrackStatus: Codable, Equatable, Sendable {
    public let identity: String
    public let isMuted: Bool
    public let isCameraOn: Bool
    public let isScreenSharing: Bool
    public let isDeafened: Bool

    public init(identity: String, isMuted: Bool, isCameraOn: Bool, isScreenSharing: Bool, isDeafened: Bool) {
        self.identity = identity
        self.isMuted = isMuted
        self.isCameraOn = isCameraOn
        self.isScreenSharing = isScreenSharing
        self.isDeafened = isDeafened
    }
}

public struct VolumePreference: Codable, Equatable, Sendable {
    public let targetUsername: String
    public let volume: Int

    public init(targetUsername: String, volume: Int) {
        self.targetUsername = targetUsername
        self.volume = volume
    }
}

public struct Conversation: Identifiable, Codable, Equatable, Sendable {
    public let room: Room
    public let members: [User]

    public var id: String {
        room.id
    }

    public init(room: Room, members: [User]) {
        self.room = room
        self.members = members
    }
}

public struct ServerSettings: Codable, Equatable, Sendable {
    public let serverName: String
    public let systemChannelID: String
    public let serverBannerURL: URL?
    public let serverIconURL: URL?

    enum CodingKeys: String, CodingKey {
        case serverName
        case systemChannelID = "systemChannelId"
        case serverBannerURL = "serverBannerUrl"
        case serverIconURL = "serverIconUrl"
    }

    public init(serverName: String, systemChannelID: String, serverBannerURL: URL? = nil, serverIconURL: URL? = nil) {
        self.serverName = serverName
        self.systemChannelID = systemChannelID
        self.serverBannerURL = serverBannerURL
        self.serverIconURL = serverIconURL
    }
}

public struct SavedServer: Identifiable, Codable, Equatable, Sendable {
    public let url: URL
    public var name: String
    public var token: String
    public var username: String
    public var userID: String
    public var avatarURL: URL?
    public var serverIconURL: URL?
    public var order: Int

    enum CodingKeys: String, CodingKey {
        case url
        case name
        case token
        case username
        case userID = "userId"
        case avatarURL = "avatarUrl"
        case serverIconURL = "serverIconUrl"
        case order
    }

    public var id: String {
        url.absoluteString
    }

    public init(
        url: URL,
        name: String,
        token: String,
        username: String,
        userID: String,
        avatarURL: URL? = nil,
        serverIconURL: URL? = nil,
        order: Int
    ) {
        self.url = url
        self.name = name
        self.token = token
        self.username = username
        self.userID = userID
        self.avatarURL = avatarURL
        self.serverIconURL = serverIconURL
        self.order = order
    }
}

public struct SavedServerUpdate: Sendable {
    public var name: String?
    public var token: String?
    public var username: String?
    public var userID: String?
    public var avatarURL: URL??
    public var serverIconURL: URL??
    public var order: Int?

    public init(
        name: String? = nil,
        token: String? = nil,
        username: String? = nil,
        userID: String? = nil,
        avatarURL: URL?? = nil,
        serverIconURL: URL?? = nil,
        order: Int? = nil
    ) {
        self.name = name
        self.token = token
        self.username = username
        self.userID = userID
        self.avatarURL = avatarURL
        self.serverIconURL = serverIconURL
        self.order = order
    }
}

public struct RolePermissions: Codable, Equatable, Sendable {
    public let manageChannels: Bool
    public let manageServerSettings: Bool
    public let manageRoles: Bool
    public let manageMessages: Bool
    public let manageEmojis: Bool

    public init(
        manageChannels: Bool = false,
        manageServerSettings: Bool = false,
        manageRoles: Bool = false,
        manageMessages: Bool = false,
        manageEmojis: Bool = false
    ) {
        self.manageChannels = manageChannels
        self.manageServerSettings = manageServerSettings
        self.manageRoles = manageRoles
        self.manageMessages = manageMessages
        self.manageEmojis = manageEmojis
    }
}

public struct Role: Identifiable, Codable, Equatable, Sendable {
    public let id: String
    public let name: String
    public let color: String
    public let icon: String
    public let position: Int
    public let displaySeparately: Bool
    public let mentionable: Bool
    public let isSystem: Bool
    public let isEveryone: Bool
    public let permissions: RolePermissions
    public let createdAt: Date

    public init(
        id: String,
        name: String,
        color: String = "",
        icon: String = "",
        position: Int = 0,
        displaySeparately: Bool = false,
        mentionable: Bool = false,
        isSystem: Bool = false,
        isEveryone: Bool = false,
        permissions: RolePermissions = RolePermissions(),
        createdAt: Date = .now
    ) {
        self.id = id
        self.name = name
        self.color = color
        self.icon = icon
        self.position = position
        self.displaySeparately = displaySeparately
        self.mentionable = mentionable
        self.isSystem = isSystem
        self.isEveryone = isEveryone
        self.permissions = permissions
        self.createdAt = createdAt
    }
}

public struct RoleMutation: Codable, Equatable, Sendable {
    public let name: String
    public let color: String
    public let icon: String
    public let position: Int
    public let displaySeparately: Bool
    public let mentionable: Bool
    public let permissions: RolePermissions

    public init(
        name: String,
        color: String = "",
        icon: String = "",
        position: Int = 0,
        displaySeparately: Bool = false,
        mentionable: Bool = false,
        permissions: RolePermissions = RolePermissions()
    ) {
        self.name = name
        self.color = color
        self.icon = icon
        self.position = position
        self.displaySeparately = displaySeparately
        self.mentionable = mentionable
        self.permissions = permissions
    }
}

public struct Emoji: Identifiable, Codable, Equatable, Sendable {
    public let id: String
    public let name: String
    public let imageUrl: String
    public let createdAt: Date

    public init(id: String, name: String, imageUrl: String = "", createdAt: Date = .now) {
        self.id = id
        self.name = name
        self.imageUrl = imageUrl
        self.createdAt = createdAt
    }
}

public struct ServerBootstrap: Equatable, Sendable {
    public var user: User
    public var rooms: [Room]
    public var categories: [Category]
    public var conversations: [Conversation]
    public var readPositions: [RoomUnread]
    public var mentionCounts: [String: Int]
    public var serverSettings: ServerSettings
    public var users: [User]
    public var roles: [Role]
    public var emojis: [Emoji]

    public init(
        user: User,
        rooms: [Room],
        categories: [Category],
        conversations: [Conversation],
        readPositions: [RoomUnread],
        mentionCounts: [String: Int],
        serverSettings: ServerSettings,
        users: [User],
        roles: [Role] = [],
        emojis: [Emoji] = []
    ) {
        self.user = user
        self.rooms = rooms
        self.categories = categories
        self.conversations = conversations
        self.readPositions = readPositions
        self.mentionCounts = mentionCounts
        self.serverSettings = serverSettings
        self.users = users
        self.roles = roles
        self.emojis = emojis
    }
}

public struct LoginResponse: Codable, Equatable, Sendable {
    public let user: User
    public let token: String

    public init(user: User, token: String) {
        self.user = user
        self.token = token
    }
}

public struct ServerInfo: Codable, Equatable, Sendable {
    public let name: String
    public let serverIconURL: URL?

    enum CodingKeys: String, CodingKey {
        case name
        case serverIconURL = "serverIconUrl"
    }

    public init(name: String, serverIconURL: URL? = nil) {
        self.name = name
        self.serverIconURL = serverIconURL
    }
}

public enum Loadable<Value: Equatable>: Equatable {
    case idle
    case loading
    case loaded(Value)
    case failed(String)

    public var isLoading: Bool {
        if case .loading = self { return true }
        return false
    }
}
