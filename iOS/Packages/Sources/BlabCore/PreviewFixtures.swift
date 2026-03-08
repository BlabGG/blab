import Foundation

public enum PreviewFixtures {
    public static let savedServer = SavedServer(
        url: URL(string: "http://127.0.0.1:8080")!,
        name: "Blab Local",
        token: "local-dev-token",
        username: "dan",
        userID: "user_1",
        order: 0
    )

    public static let bootstrap = ServerBootstrap(
        user: User(
            id: "user_1",
            username: "dan",
            createdAt: .distantPast,
            lastSeenAt: .now,
            nameplate: "Ship native"
        ),
        rooms: [
            Room(id: "room_general", name: "general", type: .text, position: 0, categoryID: "cat_build", createdAt: .distantPast),
            Room(id: "room_ios", name: "ios", type: .text, position: 1, categoryID: "cat_build", createdAt: .distantPast),
            Room(id: "room_voice", name: "standup", type: .voice, position: 0, categoryID: "cat_hangouts", createdAt: .distantPast),
            Room(id: "room_dm_1", name: "alex", type: .dm, position: 0, createdAt: .distantPast),
        ],
        categories: [
            Category(id: "cat_build", name: "Build", position: 0, isSystem: false, createdAt: .distantPast),
            Category(id: "cat_hangouts", name: "Hangouts", position: 1, isSystem: false, createdAt: .distantPast),
        ],
        conversations: [
            Conversation(
                room: Room(id: "room_dm_1", name: "alex", type: .dm, position: 0, createdAt: .distantPast),
                members: [
                    User(id: "user_1", username: "dan", createdAt: .distantPast),
                    User(id: "user_2", username: "alex", createdAt: .distantPast, lastSeenAt: .now),
                ]
            ),
        ],
        readPositions: [
            RoomUnread(roomID: "room_general", lastReadMessageID: "msg_2", latestMessageID: "msg_3"),
            RoomUnread(roomID: "room_ios", lastReadMessageID: "msg_4", latestMessageID: "msg_4"),
        ],
        mentionCounts: [
            "room_general": 1,
            "room_ios": 0,
        ],
        serverSettings: ServerSettings(serverName: "Blab Local", systemChannelID: "room_general"),
        users: [
            User(id: "user_1", username: "dan", createdAt: .distantPast),
            User(id: "user_2", username: "alex", createdAt: .distantPast),
            User(id: "user_3", username: "sam", createdAt: .distantPast),
        ],
        roles: [
            Role(id: "role_everyone", name: "@everyone", position: 0, isSystem: true, isEveryone: true, createdAt: .distantPast),
            Role(id: "role_admin", name: "Admin", color: "#e74c3c", position: 1, permissions: RolePermissions(manageChannels: true, manageServerSettings: true, manageRoles: true, manageMessages: true, manageEmojis: true), createdAt: .distantPast),
        ],
        emojis: [
            Emoji(id: "emoji_1", name: "blobwave", imageUrl: "http://127.0.0.1:8080/uploads/emojis/blobwave.png", createdAt: .distantPast),
        ]
    )

    public static let messagesByRoom: [String: [Message]] = [
        "room_general": [
            Message(id: "msg_1", roomID: "room_general", userID: "user_2", username: "alex", content: "Morning. I pushed the server bootstrap contracts.", createdAt: .distantPast.addingTimeInterval(100), reactions: [Reaction(emoji: "👍", count: 2, userIDs: ["user_2", "user_3"]), Reaction(emoji: "🎉", count: 1, userIDs: ["user_1"])]),
            Message(id: "msg_2", roomID: "room_general", userID: "user_1", username: "dan", content: "Nice. I am wiring the native shell around them now.", createdAt: .distantPast.addingTimeInterval(160)),
            Message(id: "msg_3", roomID: "room_general", userID: "user_3", username: "sam", content: "Once routing is set, the realtime room slice should drop in cleanly.", createdAt: .distantPast.addingTimeInterval(220), mentions: ["user_1"]),
            Message(id: "msg_6", roomID: "room_general", userID: "user_2", username: "alex", content: "Here's some **bold**, *italic*, ~strikethrough~, `code`, and a [link](https://example.com).", createdAt: .distantPast.addingTimeInterval(280)),
            Message(id: "msg_7", roomID: "room_general", userID: "user_3", username: "sam", content: "Hey @alex check #ios when you get a chance", createdAt: .distantPast.addingTimeInterval(340)),
        ],
        "room_ios": [
            Message(id: "msg_4", roomID: "room_ios", userID: "user_1", username: "dan", content: "BLAB-28: app state + DI + room timeline vertical slice.", createdAt: .distantPast.addingTimeInterval(300)),
        ],
        "room_dm_1": [
            Message(id: "msg_5", roomID: "room_dm_1", userID: "user_2", username: "alex", content: "Ping me when the live API client lands.", createdAt: .distantPast.addingTimeInterval(400)),
        ],
    ]
}
