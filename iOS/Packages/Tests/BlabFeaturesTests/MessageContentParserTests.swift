import XCTest
import BlabCore
@testable import BlabFeatures

final class MessageContentParserTests: XCTestCase {
    func testParsesFencedCodeBlockWithLanguage() {
        let blocks = MessageContentParser.parse("""
        before

        ```js
        const answer = 42;
        ```

        after
        """)

        XCTAssertEqual(blocks, [
            .prose("before\n"),
            .code(MessageCodeSnippet(code: "const answer = 42;", language: "js")),
            .prose("\nafter"),
        ])
    }

    func testParsesUnlabelledFencedCodeBlock() {
        let blocks = MessageContentParser.parse("""
        ```
        $hello = "World";
        ```
        """)

        XCTAssertEqual(blocks, [
            .code(MessageCodeSnippet(code: "$hello = \"World\";", language: nil)),
        ])
    }

    func testDetectsPlainMultilineCodeSnippet() {
        let blocks = MessageContentParser.parse("""
        <?php

        $hello = "World";
        """)

        XCTAssertEqual(blocks, [
            .code(MessageCodeSnippet(code: "<?php\n\n$hello = \"World\";", language: nil)),
        ])
    }

    func testDoesNotTreatOrdinaryMultilineChatAsCode() {
        let blocks = MessageContentParser.parse("""
        hello there
        this is just a second line
        """)

        XCTAssertEqual(blocks, [
            .prose("hello there\nthis is just a second line"),
        ])
    }

    func testHighlightingUsesLanguageOrCodeSignals() {
        XCTAssertTrue(MessageCodeHighlighter.shouldHighlight(
            MessageCodeSnippet(code: "plain words", language: "swift")
        ))
        XCTAssertTrue(MessageCodeHighlighter.shouldHighlight(
            MessageCodeSnippet(code: "$hello = \"World\";", language: nil)
        ))
        XCTAssertFalse(MessageCodeHighlighter.shouldHighlight(
            MessageCodeSnippet(code: "plain words", language: nil)
        ))
        XCTAssertFalse(MessageCodeHighlighter.shouldHighlight(
            MessageCodeSnippet(code: "plain words", language: "plaintext")
        ))
    }

    func testHighlightingAppliesTokenColors() {
        let highlighted = MessageCodeHighlighter.highlightedString(for: MessageCodeSnippet(
            code: "const answer = 42;",
            language: "js"
        ))

        XCTAssertTrue(highlighted.runs.contains { $0.foregroundColor != nil })
    }

    func testMentionColorUsesUsersHighestPositionRoleColor() {
        let user = User(
            id: "user_1",
            username: "alice",
            createdAt: .distantPast,
            roles: [
                UserRole(id: "role_muted", name: "Muted", color: "#64748b", position: 5),
                UserRole(id: "role_admin", name: "Admin", color: "#e74c3c", position: 1),
            ]
        )

        XCTAssertEqual(
            MessageMentionStyler.mentionColorHex(for: "alice", users: [user], roles: []),
            "#e74c3c"
        )
    }

    func testMentionColorPrefersMentionableRoleOverUserWithSameName() {
        let user = User(
            id: "user_1",
            username: "Admin",
            createdAt: .distantPast,
            roles: [
                UserRole(id: "role_member", name: "Member", color: "#22c55e", position: 1),
            ]
        )
        let role = Role(
            id: "role_admin",
            name: "Admin",
            color: "#e74c3c",
            position: 0,
            mentionable: true,
            createdAt: .distantPast
        )

        XCTAssertEqual(
            MessageMentionStyler.mentionColorHex(for: "Admin", users: [user], roles: [role]),
            "#e74c3c"
        )
    }

    func testMentionStylesIncludeRoleColoredBackgrounds() {
        let user = User(
            id: "user_1",
            username: "alice",
            createdAt: .distantPast,
            roles: [
                UserRole(id: "role_admin", name: "Admin", color: "#e74c3c", position: 1),
            ]
        )

        let style = MessageMentionStyler.stylesByName(users: [user], roles: [])["alice"]

        XCTAssertNotNil(style?.foregroundColor)
        XCTAssertNotNil(style?.backgroundColor)
    }

    func testMentionParserFindsUserMentionsAtWordBoundaries() {
        let tokens = MessageMentionParser.tokens(
            in: "@alice hello @bob hello@carol",
            prefix: "@",
            names: ["alice", "bob", "carol"]
        )

        XCTAssertEqual(tokens, [
            MessageMentionToken(prefix: "@", name: "alice", range: NSRange(location: 0, length: 6)),
            MessageMentionToken(prefix: "@", name: "bob", range: NSRange(location: 13, length: 4)),
        ])
    }

    func testMentionParserFindsChannelMentions() {
        let tokens = MessageMentionParser.tokens(
            in: "join #general and #ios-dev.",
            prefix: "#",
            names: ["general", "ios-dev"]
        )

        XCTAssertEqual(tokens, [
            MessageMentionToken(prefix: "#", name: "general", range: NSRange(location: 5, length: 8)),
            MessageMentionToken(prefix: "#", name: "ios-dev", range: NSRange(location: 18, length: 8)),
        ])
    }

    func testMentionNameSetsMatchMessageRenderingContext() {
        let room = Room(id: "room_general", name: "general", type: .text, position: 0, createdAt: .distantPast)
        let voiceRoom = Room(id: "room_voice", name: "voice", type: .voice, position: 1, createdAt: .distantPast)
        let user = User(id: "user_1", username: "alice", createdAt: .distantPast)
        let role = Role(id: "role_admin", name: "Admin", mentionable: true)
        let unmentionableRole = Role(id: "role_staff", name: "Staff", mentionable: false)

        XCTAssertEqual(MessageMentionParser.channelMentionNames(rooms: [room, voiceRoom]), ["general"])
        XCTAssertEqual(
            MessageMentionParser.userMentionNames(users: [user], roles: [role, unmentionableRole]),
            ["alice", "Admin"]
        )
    }
}
