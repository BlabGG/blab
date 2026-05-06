import XCTest

@MainActor
final class BlabAppUITests: XCTestCase {
    override func setUpWithError() throws {
        continueAfterFailure = false
    }

    func testLaunchShowsInitialServerAndRoomSlice() throws {
        let app = launchFixtureApp()

        let roomList = app.descendants(matching: .any).matching(identifier: "room-list").firstMatch
        XCTAssertTrue(roomList.waitForExistence(timeout: 5))

        let generalRow = app.descendants(matching: .any).matching(identifier: "room-row-room_general").firstMatch
        XCTAssertTrue(generalRow.waitForExistence(timeout: 5))

        let userPanel = app.descendants(matching: .any).matching(identifier: "user-panel").firstMatch
        XCTAssertTrue(userPanel.waitForExistence(timeout: 5))
    }

    func testUnreadDotAndNewMarkerClearAfterOpeningAndSending() throws {
        let app = launchFixtureApp(environment: ["BLAB_UI_TEST_UNREAD_FIXTURE": "1"])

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

    func testFixtureExposesAccessibleChatShell() throws {
        let app = launchFixtureApp()

        let generalRow = app.descendants(matching: .any).matching(identifier: "room-row-room_general").firstMatch
        XCTAssertTrue(generalRow.waitForExistence(timeout: 5))
        XCTAssertTrue(generalRow.isHittable)
        generalRow.tap()

        let titlePill = app.descendants(matching: .any).matching(identifier: "message-room-title-pill").firstMatch
        XCTAssertTrue(titlePill.waitForExistence(timeout: 5))
        XCTAssertTrue(titlePill.label.localizedCaseInsensitiveContains("general"))

        let messageList = app.descendants(matching: .any).matching(identifier: "message-list").firstMatch
        XCTAssertTrue(messageList.waitForExistence(timeout: 5))

        let composer = app.descendants(matching: .any).matching(identifier: "message-composer").firstMatch
        XCTAssertTrue(composer.waitForExistence(timeout: 5))

        let sendButton = app.buttons.matching(identifier: "send-message-button").firstMatch
        XCTAssertTrue(sendButton.waitForExistence(timeout: 2))
        XCTAssertFalse(sendButton.isEnabled)
    }

    func testLaunchPerformanceWithFixture() throws {
        measure(metrics: [XCTApplicationLaunchMetric()]) {
            let app = XCUIApplication()
            app.launchEnvironment["BLAB_UI_TEST_FIXTURE"] = "1"
            app.launch()
            XCTAssertTrue(app.wait(for: .runningForeground, timeout: 5))
            app.terminate()
        }
    }

    private func launchFixtureApp(environment: [String: String] = ["BLAB_UI_TEST_FIXTURE": "1"]) -> XCUIApplication {
        let app = XCUIApplication()
        for (key, value) in environment {
            app.launchEnvironment[key] = value
        }
        app.launch()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 5))
        return app
    }
}
