import XCTest

@MainActor
final class BlabAppUITests: XCTestCase {
    override func setUpWithError() throws {
        continueAfterFailure = false
    }

    func testLaunchShowsScaffoldHeadline() throws {
        let app = XCUIApplication()
        app.launch()

        XCTAssertTrue(app.staticTexts["Blab for iOS"].waitForExistence(timeout: 5))
    }
}
