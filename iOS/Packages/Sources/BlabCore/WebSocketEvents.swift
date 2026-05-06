import Foundation

// MARK: - Global Server Events

public enum ServerEvent: Sendable {
    case newMessage(NewMessageNotification)
    case messageDeleted(MessageDeletedPayload)
    case roomCreated(Room)
    case roomUpdated(Room)
    case roomDeleted(RoomDeletedPayload)
    case roomsReordered(RoomsReorderedPayload)
    case categoryCreated(Category)
    case categoryUpdated(Category)
    case categoryDeleted(CategoryDeletedPayload)
    case categoriesReordered(CategoriesReorderedPayload)
    case conversationCreated(ConversationEventPayload)
    case conversationMembersAdded(ConversationEventPayload)
    case userUpdated(User)
    case serverSettingsUpdated(ServerSettings)
    case emojiCreated(EmojiPayload)
    case emojiDeleted(EmojiDeletedPayload)
    case roleCreated(Role)
    case roleUpdated(Role)
    case roleDeleted(RoleDeletedPayload)
    case rolesReordered(RolesReorderedPayload)
    case roleMemberAdded(RoleMemberPayload)
    case roleMemberRemoved(RoleMemberPayload)
    case voiceParticipantJoined(VoiceParticipantPayload)
    case voiceParticipantLeft(VoiceParticipantPayload)
    case voiceTrackStatusChanged(VoiceTrackStatusPayload)
    case reactionUpdate(ReactionUpdatePayload)
    case unknown(String)
}

extension ServerEvent: Decodable {
    private enum CodingKeys: String, CodingKey {
        case type
        case payload
    }

    public init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        let type = try container.decode(String.self, forKey: .type)

        switch type {
        case "new_message":
            self = .newMessage(try container.decode(NewMessageNotification.self, forKey: .payload))
        case "message_deleted":
            self = .messageDeleted(try container.decode(MessageDeletedPayload.self, forKey: .payload))
        case "room_created":
            self = .roomCreated(try container.decode(Room.self, forKey: .payload))
        case "room_updated":
            self = .roomUpdated(try container.decode(Room.self, forKey: .payload))
        case "room_deleted":
            self = .roomDeleted(try container.decode(RoomDeletedPayload.self, forKey: .payload))
        case "rooms_reordered":
            self = .roomsReordered(try container.decode(RoomsReorderedPayload.self, forKey: .payload))
        case "category_created":
            self = .categoryCreated(try container.decode(Category.self, forKey: .payload))
        case "category_updated":
            self = .categoryUpdated(try container.decode(Category.self, forKey: .payload))
        case "category_deleted":
            self = .categoryDeleted(try container.decode(CategoryDeletedPayload.self, forKey: .payload))
        case "categories_reordered":
            self = .categoriesReordered(try container.decode(CategoriesReorderedPayload.self, forKey: .payload))
        case "conversation_created":
            self = .conversationCreated(try container.decode(ConversationEventPayload.self, forKey: .payload))
        case "conversation_members_added":
            self = .conversationMembersAdded(try container.decode(ConversationEventPayload.self, forKey: .payload))
        case "user_updated":
            self = .userUpdated(try container.decode(User.self, forKey: .payload))
        case "server_settings_updated":
            self = .serverSettingsUpdated(try container.decode(ServerSettings.self, forKey: .payload))
        case "emoji_created":
            self = .emojiCreated(try container.decode(EmojiPayload.self, forKey: .payload))
        case "emoji_deleted":
            self = .emojiDeleted(try container.decode(EmojiDeletedPayload.self, forKey: .payload))
        case "role_created":
            self = .roleCreated(try container.decode(Role.self, forKey: .payload))
        case "role_updated":
            self = .roleUpdated(try container.decode(Role.self, forKey: .payload))
        case "role_deleted":
            self = .roleDeleted(try container.decode(RoleDeletedPayload.self, forKey: .payload))
        case "roles_reordered":
            self = .rolesReordered(try container.decode(RolesReorderedPayload.self, forKey: .payload))
        case "role_member_added":
            self = .roleMemberAdded(try container.decode(RoleMemberPayload.self, forKey: .payload))
        case "role_member_removed":
            self = .roleMemberRemoved(try container.decode(RoleMemberPayload.self, forKey: .payload))
        case "voice_participant_joined":
            self = .voiceParticipantJoined(try container.decode(VoiceParticipantPayload.self, forKey: .payload))
        case "voice_participant_left":
            self = .voiceParticipantLeft(try container.decode(VoiceParticipantPayload.self, forKey: .payload))
        case "voice_track_status_changed":
            self = .voiceTrackStatusChanged(try container.decode(VoiceTrackStatusPayload.self, forKey: .payload))
        case "reaction_update":
            self = .reactionUpdate(try container.decode(ReactionUpdatePayload.self, forKey: .payload))
        default:
            self = .unknown(type)
        }
    }
}

// MARK: - Room Events

public enum RoomEvent: Sendable {
    case newMessage(Message)
    case reactionUpdate(messageID: String, reactions: [Reaction])
    case messageDeleted(roomID: String, messageID: String)
    case unknown(String)
}

extension RoomEvent: Decodable {
    private enum CodingKeys: String, CodingKey {
        case type
        case payload
    }

    private struct ReactionUpdatePayloadInternal: Decodable {
        let messageId: String
        let reactions: [Reaction]?
    }

    private struct MessageDeletedPayloadInternal: Decodable {
        let roomId: String
        let messageId: String
    }

    public init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        let type = try container.decode(String.self, forKey: .type)

        switch type {
        case "new_message":
            self = .newMessage(try container.decode(Message.self, forKey: .payload))
        case "reaction_update":
            let payload = try container.decode(ReactionUpdatePayloadInternal.self, forKey: .payload)
            self = .reactionUpdate(messageID: payload.messageId, reactions: payload.reactions ?? [])
        case "message_deleted":
            let payload = try container.decode(MessageDeletedPayloadInternal.self, forKey: .payload)
            self = .messageDeleted(roomID: payload.roomId, messageID: payload.messageId)
        default:
            self = .unknown(type)
        }
    }
}

// MARK: - Global Event Payload Types

public struct NewMessageNotification: Codable, Sendable, Equatable {
    public let roomID: String
    public let msgID: String
    public let userID: String?
    public let preview: String?
    public let mentions: [String]?

    enum CodingKeys: String, CodingKey {
        case roomID = "roomId"
        case msgID = "msgId"
        case userID = "userId"
        case preview
        case mentions
    }

    public init(roomID: String, msgID: String, userID: String? = nil, preview: String? = nil, mentions: [String]? = nil) {
        self.roomID = roomID
        self.msgID = msgID
        self.userID = userID
        self.preview = preview
        self.mentions = mentions
    }
}

public struct MessageDeletedPayload: Codable, Sendable, Equatable {
    public let roomID: String
    public let messageID: String

    enum CodingKeys: String, CodingKey {
        case roomID = "roomId"
        case messageID = "messageId"
    }

    public init(roomID: String, messageID: String) {
        self.roomID = roomID
        self.messageID = messageID
    }
}

public struct RoomDeletedPayload: Codable, Sendable, Equatable {
    public let roomID: String

    enum CodingKeys: String, CodingKey {
        case roomID = "roomId"
    }

    public init(roomID: String) {
        self.roomID = roomID
    }
}

public struct RoomsReorderedPayload: Codable, Sendable, Equatable {
    public let roomIDs: [String]

    enum CodingKeys: String, CodingKey {
        case roomIDs = "roomIds"
    }

    public init(roomIDs: [String]) {
        self.roomIDs = roomIDs
    }
}

public struct CategoryDeletedPayload: Codable, Sendable, Equatable {
    public let categoryID: String

    enum CodingKeys: String, CodingKey {
        case categoryID = "categoryId"
    }

    public init(categoryID: String) {
        self.categoryID = categoryID
    }
}

public struct CategoriesReorderedPayload: Codable, Sendable, Equatable {
    public let categoryIDs: [String]

    enum CodingKeys: String, CodingKey {
        case categoryIDs = "categoryIds"
    }

    public init(categoryIDs: [String]) {
        self.categoryIDs = categoryIDs
    }
}

public struct ConversationEventPayload: Codable, Sendable, Equatable {
    public let room: Room
    public let members: [User]

    public init(room: Room, members: [User]) {
        self.room = room
        self.members = members
    }
}

public struct ReactionUpdatePayload: Codable, Sendable, Equatable {
    public let messageID: String
    public let reactions: [Reaction]?

    enum CodingKeys: String, CodingKey {
        case messageID = "messageId"
        case reactions
    }

    public init(messageID: String, reactions: [Reaction]?) {
        self.messageID = messageID
        self.reactions = reactions
    }
}

public struct EmojiPayload: Codable, Sendable, Equatable {
    public let id: String
    public let name: String
    public let imageUrl: String?

    public init(id: String, name: String, imageUrl: String? = nil) {
        self.id = id
        self.name = name
        self.imageUrl = imageUrl
    }

    enum CodingKeys: String, CodingKey {
        case id
        case name
        case imageUrl
        case url
    }

    public init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        id = try container.decode(String.self, forKey: .id)
        name = try container.decode(String.self, forKey: .name)
        imageUrl = try container.decodeIfPresent(String.self, forKey: .imageUrl)
            ?? container.decodeIfPresent(String.self, forKey: .url)
    }

    public func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(id, forKey: .id)
        try container.encode(name, forKey: .name)
        try container.encodeIfPresent(imageUrl, forKey: .imageUrl)
    }
}

public struct EmojiDeletedPayload: Codable, Sendable, Equatable {
    public let emojiID: String

    enum CodingKeys: String, CodingKey {
        case emojiID = "emojiId"
    }

    public init(emojiID: String) {
        self.emojiID = emojiID
    }
}

public struct RolePayload: Codable, Sendable, Equatable {
    public let id: String
    public let name: String
    public let color: String?
    public let position: Int?
    public let permissions: [String]?

    public init(id: String, name: String, color: String? = nil, position: Int? = nil, permissions: [String]? = nil) {
        self.id = id
        self.name = name
        self.color = color
        self.position = position
        self.permissions = permissions
    }
}

public struct RoleDeletedPayload: Codable, Sendable, Equatable {
    public let roleID: String

    enum CodingKeys: String, CodingKey {
        case roleID = "roleId"
    }

    public init(roleID: String) {
        self.roleID = roleID
    }
}

public struct RolesReorderedPayload: Codable, Sendable, Equatable {
    public let roleIDs: [String]

    enum CodingKeys: String, CodingKey {
        case roleIDs = "roleIds"
    }

    public init(roleIDs: [String]) {
        self.roleIDs = roleIDs
    }
}

public struct RoleMemberPayload: Codable, Sendable, Equatable {
    public let roleID: String
    public let userID: String

    enum CodingKeys: String, CodingKey {
        case roleID = "roleId"
        case userID = "userId"
    }

    public init(roleID: String, userID: String) {
        self.roleID = roleID
        self.userID = userID
    }
}

public struct VoiceParticipantPayload: Codable, Sendable, Equatable {
    public let roomID: String
    public let identity: String

    enum CodingKeys: String, CodingKey {
        case roomID = "roomId"
        case identity
    }

    public init(roomID: String, identity: String) {
        self.roomID = roomID
        self.identity = identity
    }
}

public struct VoiceTrackStatusPayload: Codable, Sendable, Equatable {
    public let roomID: String
    public let identity: String
    public let isMuted: Bool
    public let isCameraOn: Bool
    public let isScreenSharing: Bool
    public let isDeafened: Bool

    enum CodingKeys: String, CodingKey {
        case roomID = "roomId"
        case identity
        case isMuted
        case isCameraOn
        case isScreenSharing
        case isDeafened
    }

    public init(roomID: String, identity: String, isMuted: Bool, isCameraOn: Bool, isScreenSharing: Bool, isDeafened: Bool) {
        self.roomID = roomID
        self.identity = identity
        self.isMuted = isMuted
        self.isCameraOn = isCameraOn
        self.isScreenSharing = isScreenSharing
        self.isDeafened = isDeafened
    }
}

// MARK: - Shared Decoder

public enum WebSocketDecoder {
    public static let decoder: JSONDecoder = {
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .custom { decoder in
            let container = try decoder.singleValueContainer()
            let string = try container.decode(String.self)

            let iso8601 = ISO8601DateFormatter()
            iso8601.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
            if let date = iso8601.date(from: string) {
                return date
            }

            iso8601.formatOptions = [.withInternetDateTime]
            if let date = iso8601.date(from: string) {
                return date
            }

            throw DecodingError.dataCorruptedError(
                in: container,
                debugDescription: "Cannot decode date: \(string)"
            )
        }
        return decoder
    }()
}
