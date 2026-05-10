import XCTest
import BlabCore
@testable import BlabFeatures

final class CustomEmojiInlineParserTests: XCTestCase {
    func testParsesKnownCustomEmojiTokens() {
        XCTAssertEqual(
            CustomEmojiInlineParser.parse("hello :blobwave: friend", emojiNames: ["blobwave"]),
            [.text("hello "), .emoji("blobwave"), .text(" friend")]
        )
    }

    func testLeavesUnknownCustomEmojiTokensAsText() {
        XCTAssertEqual(
            CustomEmojiInlineParser.parse("hello :missing:", emojiNames: ["blobwave"]),
            [.text("hello :missing:")]
        )
    }

    func testParsesAdjacentCustomEmojiTokens() {
        XCTAssertEqual(
            CustomEmojiInlineParser.parse(":one::two:", emojiNames: ["one", "two"]),
            [.emoji("one"), .emoji("two")]
        )
    }
}
