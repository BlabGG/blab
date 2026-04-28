import XCTest

@MainActor
final class BlabAppUITests: XCTestCase {
    override func setUpWithError() throws {
        continueAfterFailure = false
    }

    func testLaunchShowsInitialServerAndRoomSlice() throws {
        let app = XCUIApplication()
        app.launch()

        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 5))
    }

    func testUnreadDotAndNewMarkerClearAfterOpeningAndSending() throws {
        let app = XCUIApplication()
        app.launchEnvironment["BLAB_UI_TEST_UNREAD_FIXTURE"] = "1"
        app.launch()

        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 5))

        let generalRow = app.descendants(matching: .any).matching(identifier: "room-row-room_general").firstMatch
        XCTAssertTrue(generalRow.waitForExistence(timeout: 5))
        XCTAssertEqual(generalRow.value as? String, "Unread")

        generalRow.tap()

        let unreadSeparator = app.descendants(matching: .any).matching(identifier: "unread-separator").firstMatch
        XCTAssertTrue(unreadSeparator.waitForExistence(timeout: 5))
        if generalRow.exists {
            XCTAssertNotEqual(generalRow.value as? String, "Unread")
        }

        let composer = app.descendants(matching: .any).matching(identifier: "message-composer").firstMatch
        XCTAssertTrue(composer.waitForExistence(timeout: 5))
        composer.tap()
        composer.typeText("I am caught up now.")

        let sendButton = app.buttons.matching(identifier: "send-message-button").firstMatch
        XCTAssertTrue(sendButton.waitForExistence(timeout: 2))
        sendButton.tap()

        XCTAssertFalse(unreadSeparator.waitForExistence(timeout: 1))
    }
}
