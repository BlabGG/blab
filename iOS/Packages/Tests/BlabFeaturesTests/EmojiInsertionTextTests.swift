import XCTest
@testable import BlabFeatures

final class EmojiInsertionTextTests: XCTestCase {
    func testInsertsEmojiAtEndAndPlacesCaretAfterEmoji() {
        let result = emojiInsertionText(
            ":blobwave:",
            in: "Hello",
            range: NSRange(location: 5, length: 0)
        )

        XCTAssertEqual(result.text, "Hello :blobwave:")
        XCTAssertEqual(result.selection, NSRange(location: 16, length: 0))
    }

    func testInsertsEmojiInMiddleAndPlacesCaretAfterEmoji() {
        let result = emojiInsertionText(
            ":blobwave:",
            in: "Test Hello there.",
            range: NSRange(location: 4, length: 0)
        )

        XCTAssertEqual(result.text, "Test :blobwave: Hello there.")
        XCTAssertEqual(result.selection, NSRange(location: 15, length: 0))
    }

    func testInsertsEmojiAtBeginningAndKeepsFollowingWordSeparated() {
        let result = emojiInsertionText(
            ":blobwave:",
            in: "Hello",
            range: NSRange(location: 0, length: 0)
        )

        XCTAssertEqual(result.text, ":blobwave: Hello")
        XCTAssertEqual(result.selection, NSRange(location: 11, length: 0))
    }

    func testInsertsEmojiBeforePunctuationWithoutExtraSpace() {
        let result = emojiInsertionText(
            ":blobwave:",
            in: "Hello. How are you?",
            range: NSRange(location: 5, length: 0)
        )

        XCTAssertEqual(result.text, "Hello :blobwave:. How are you?")
        XCTAssertEqual(result.selection, NSRange(location: 16, length: 0))
    }

    func testReplacesSelectionWithEmojiAndPlacesCaretAfterEmoji() {
        let result = emojiInsertionText(
            ":blobwave:",
            in: "Hello friend.",
            range: NSRange(location: 6, length: 6)
        )

        XCTAssertEqual(result.text, "Hello :blobwave:.")
        XCTAssertEqual(result.selection, NSRange(location: 16, length: 0))
    }

    func testClampsOutOfBoundsSelectionBeforeInsertingEmoji() {
        let result = emojiInsertionText(
            ":blobwave:",
            in: "Hello",
            range: NSRange(location: 50, length: 10)
        )

        XCTAssertEqual(result.text, "Hello :blobwave:")
        XCTAssertEqual(result.selection, NSRange(location: 16, length: 0))
    }

    func testInfersCaretAfterMiddlePickerInsertion() {
        let range = inferredSelectionRangeAfterExternalEdit(
            oldText: "Test Hello there.",
            nextText: "Test :blobwave: Hello there.",
            currentRange: NSRange(location: 4, length: 0)
        )

        XCTAssertEqual(range, NSRange(location: 15, length: 0))
    }

    func testInfersCaretAfterEndPickerInsertion() {
        let range = inferredSelectionRangeAfterExternalEdit(
            oldText: "Hello",
            nextText: "Hello :blobwave:",
            currentRange: NSRange(location: 5, length: 0)
        )

        XCTAssertEqual(range, NSRange(location: 16, length: 0))
    }

    func testInfersCaretAfterSelectionReplacement() {
        let range = inferredSelectionRangeAfterExternalEdit(
            oldText: "Hello friend.",
            nextText: "Hello :blobwave:.",
            currentRange: NSRange(location: 6, length: 6)
        )

        XCTAssertEqual(range, NSRange(location: 16, length: 0))
    }

    func testDoesNotInferCaretWhenEditIsAwayFromCurrentSelection() {
        let range = inferredSelectionRangeAfterExternalEdit(
            oldText: "Test Hello",
            nextText: "Test :blobwave: Hello",
            currentRange: NSRange(location: 0, length: 0)
        )

        XCTAssertNil(range)
    }

    func testInfersCaretAtBeginningAfterDraftClear() {
        let range = inferredSelectionRangeAfterExternalEdit(
            oldText: "Hello :blobwave:",
            nextText: "",
            currentRange: NSRange(location: 16, length: 0)
        )

        XCTAssertEqual(range, NSRange(location: 0, length: 0))
    }
}
