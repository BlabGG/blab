import XCTest
@testable import BlabCore

final class WebSocketEventTests: XCTestCase {

    // MARK: - ServerEvent decoding

    func testDecodeNewMessage() throws {
        let json = """
        {"type":"new_message","payload":{"roomId":"r1","msgId":"m1","userId":"u1","preview":"hello","mentions":["u2"]}}
        """
        let event = try decode(ServerEvent.self, from: json)
        guard case .newMessage(let n) = event else { return XCTFail("Expected newMessage") }
        XCTAssertEqual(n.roomID, "r1")
        XCTAssertEqual(n.msgID, "m1")
        XCTAssertEqual(n.userID, "u1")
        XCTAssertEqual(n.preview, "hello")
        XCTAssertEqual(n.mentions, ["u2"])
    }

    func testDecodeMessageDeleted() throws {
        let json = """
        {"type":"message_deleted","payload":{"roomId":"r1","messageId":"m1"}}
        """
        let event = try decode(ServerEvent.self, from: json)
        guard case .messageDeleted(let p) = event else { return XCTFail("Expected messageDeleted") }
        XCTAssertEqual(p.roomID, "r1")
        XCTAssertEqual(p.messageID, "m1")
    }

    func testDecodeRoomCreated() throws {
        let json = """
        {"type":"room_created","payload":{"id":"r1","name":"general","type":"text","position":0,"createdAt":"2025-01-01T00:00:00Z"}}
        """
        let event = try decode(ServerEvent.self, from: json)
        guard case .roomCreated(let room) = event else { return XCTFail("Expected roomCreated") }
        XCTAssertEqual(room.id, "r1")
        XCTAssertEqual(room.name, "general")
    }

    func testDecodeRoomUpdated() throws {
        let json = """
        {"type":"room_updated","payload":{"id":"r1","name":"renamed","type":"text","position":1,"createdAt":"2025-01-01T00:00:00Z"}}
        """
        let event = try decode(ServerEvent.self, from: json)
        guard case .roomUpdated(let room) = event else { return XCTFail("Expected roomUpdated") }
        XCTAssertEqual(room.name, "renamed")
    }

    func testDecodeRoomDeleted() throws {
        let json = """
        {"type":"room_deleted","payload":{"roomId":"r1"}}
        """
        let event = try decode(ServerEvent.self, from: json)
        guard case .roomDeleted(let p) = event else { return XCTFail("Expected roomDeleted") }
        XCTAssertEqual(p.roomID, "r1")
    }

    func testDecodeCategoryCreated() throws {
        let json = """
        {"type":"category_created","payload":{"id":"c1","name":"Build","position":0,"isSystem":false,"createdAt":"2025-01-01T00:00:00Z"}}
        """
        let event = try decode(ServerEvent.self, from: json)
        guard case .categoryCreated(let cat) = event else { return XCTFail("Expected categoryCreated") }
        XCTAssertEqual(cat.id, "c1")
        XCTAssertEqual(cat.name, "Build")
    }

    func testDecodeCategoryDeleted() throws {
        let json = """
        {"type":"category_deleted","payload":{"categoryId":"c1"}}
        """
        let event = try decode(ServerEvent.self, from: json)
        guard case .categoryDeleted(let p) = event else { return XCTFail("Expected categoryDeleted") }
        XCTAssertEqual(p.categoryID, "c1")
    }

    func testDecodeConversationCreated() throws {
        let json = """
        {"type":"conversation_created","payload":{"room":{"id":"r1","name":"dm","type":"dm","position":0,"createdAt":"2025-01-01T00:00:00Z"},"members":[{"id":"u1","username":"dan","createdAt":"2025-01-01T00:00:00Z"}]}}
        """
        let event = try decode(ServerEvent.self, from: json)
        guard case .conversationCreated(let p) = event else { return XCTFail("Expected conversationCreated") }
        XCTAssertEqual(p.room.id, "r1")
        XCTAssertEqual(p.members.count, 1)
    }

    func testDecodeUserUpdated() throws {
        let json = """
        {"type":"user_updated","payload":{"id":"u1","username":"dan","createdAt":"2025-01-01T00:00:00Z"}}
        """
        let event = try decode(ServerEvent.self, from: json)
        guard case .userUpdated(let user) = event else { return XCTFail("Expected userUpdated") }
        XCTAssertEqual(user.username, "dan")
    }

    func testDecodeServerSettingsUpdated() throws {
        let json = """
        {"type":"server_settings_updated","payload":{"serverName":"New Name","systemChannelId":"r1"}}
        """
        let event = try decode(ServerEvent.self, from: json)
        guard case .serverSettingsUpdated(let s) = event else { return XCTFail("Expected serverSettingsUpdated") }
        XCTAssertEqual(s.serverName, "New Name")
    }

    func testDecodeRoleUpdated() throws {
        let json = """
        {"type":"role_updated","payload":{"id":"role_mod","name":"Mods","color":"#22c55e","icon":"M","position":2,"displaySeparately":true,"mentionable":false,"isSystem":false,"isEveryone":false,"permissions":{"manageChannels":false,"manageServerSettings":false,"manageRoles":false,"manageMessages":true,"manageEmojis":false},"createdAt":"2025-01-01T00:00:00Z"}}
        """
        let event = try decode(ServerEvent.self, from: json)
        guard case .roleUpdated(let role) = event else { return XCTFail("Expected roleUpdated") }
        XCTAssertEqual(role.id, "role_mod")
        XCTAssertEqual(role.color, "#22c55e")
        XCTAssertTrue(role.permissions.manageMessages)
    }

    func testDecodeEmojiCreated() throws {
        let json = """
        {"type":"emoji_created","payload":{"id":"emoji_party","name":"party_parrot","imageUrl":"/api/files/emojis/party/64.png","createdAt":"2025-01-01T00:00:00Z"}}
        """
        let event = try decode(ServerEvent.self, from: json)
        guard case .emojiCreated(let emoji) = event else { return XCTFail("Expected emojiCreated") }
        XCTAssertEqual(emoji.id, "emoji_party")
        XCTAssertEqual(emoji.name, "party_parrot")
        XCTAssertEqual(emoji.imageUrl, "/api/files/emojis/party/64.png")
    }

    func testDecodeUnknownServerEvent() throws {
        let json = """
        {"type":"some_future_event","payload":{}}
        """
        let event = try decode(ServerEvent.self, from: json)
        guard case .unknown(let type) = event else { return XCTFail("Expected unknown") }
        XCTAssertEqual(type, "some_future_event")
    }

    // MARK: - RoomEvent decoding

    func testDecodeRoomNewMessage() throws {
        let json = """
        {"type":"new_message","payload":{"id":"m1","roomId":"r1","userId":"u1","username":"dan","content":"hello","createdAt":"2025-01-01T00:00:00Z","mentions":[],"reactions":[]}}
        """
        let event = try decode(RoomEvent.self, from: json)
        guard case .newMessage(let msg) = event else { return XCTFail("Expected newMessage") }
        XCTAssertEqual(msg.id, "m1")
        XCTAssertEqual(msg.content, "hello")
    }

    func testDecodeRoomNewMessageWithAttachments() throws {
        let json = """
        {"type":"new_message","payload":{"id":"m1","roomId":"r1","userId":"u1","username":"dan","content":"","createdAt":"2025-01-01T00:00:00Z","attachments":[{"id":"att_1","messageId":"m1","fileName":"photo.png","contentType":"image/png","sizeBytes":1234,"kind":"image","url":"/api/files/message-attachments/r1/photo.png","createdAt":"2025-01-01T00:00:01Z"}]}}
        """
        let event = try decode(RoomEvent.self, from: json)
        guard case .newMessage(let msg) = event else { return XCTFail("Expected newMessage") }
        XCTAssertEqual(msg.attachments.count, 1)
        XCTAssertEqual(msg.attachments[0].fileName, "photo.png")
        XCTAssertEqual(msg.attachments[0].kind, .image)
        XCTAssertEqual(msg.attachments[0].url, "/api/files/message-attachments/r1/photo.png")
    }

    func testDecodeRoomReactionUpdate() throws {
        let json = """
        {"type":"reaction_update","payload":{"messageId":"m1","reactions":[{"emoji":"fire","count":1,"userIds":["u1"]}]}}
        """
        let event = try decode(RoomEvent.self, from: json)
        guard case .reactionUpdate(let messageID, let reactions) = event else { return XCTFail("Expected reactionUpdate") }
        XCTAssertEqual(messageID, "m1")
        XCTAssertEqual(reactions.count, 1)
        XCTAssertEqual(reactions.first?.emoji, "fire")
    }

    func testDecodeRoomReactionUpdateNullReactions() throws {
        let json = """
        {"type":"reaction_update","payload":{"messageId":"m1","reactions":null}}
        """
        let event = try decode(RoomEvent.self, from: json)
        guard case .reactionUpdate(_, let reactions) = event else { return XCTFail("Expected reactionUpdate") }
        XCTAssertTrue(reactions.isEmpty)
    }

    func testDecodeRoomMessageDeleted() throws {
        let json = """
        {"type":"message_deleted","payload":{"roomId":"r1","messageId":"m1"}}
        """
        let event = try decode(RoomEvent.self, from: json)
        guard case .messageDeleted(let roomID, let messageID) = event else { return XCTFail("Expected messageDeleted") }
        XCTAssertEqual(roomID, "r1")
        XCTAssertEqual(messageID, "m1")
    }

    func testDecodeUnknownRoomEvent() throws {
        let json = """
        {"type":"future_event","payload":{}}
        """
        let event = try decode(RoomEvent.self, from: json)
        guard case .unknown(let type) = event else { return XCTFail("Expected unknown") }
        XCTAssertEqual(type, "future_event")
    }

    func testDecodeDateWithFractionalSeconds() throws {
        let json = """
        {"type":"room_created","payload":{"id":"r1","name":"test","type":"text","position":0,"createdAt":"2025-01-01T00:00:00.123Z"}}
        """
        let event = try decode(ServerEvent.self, from: json)
        guard case .roomCreated(let room) = event else { return XCTFail("Expected roomCreated") }
        XCTAssertEqual(room.id, "r1")
    }

    // MARK: - Helpers

    private func decode<T: Decodable>(_ type: T.Type, from json: String) throws -> T {
        try WebSocketDecoder.decoder.decode(type, from: Data(json.utf8))
    }
}
