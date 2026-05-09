import XCTest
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
}
