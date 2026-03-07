import XCTest
import BlabCore
@testable import BlabFeatures

@MainActor
final class AppModelTests: XCTestCase {
    func testStartLoadsFirstServerAndInitialTimeline() async {
        let model = AppModel(dependencies: .localScaffold(environment: .preview))

        await model.start()

        XCTAssertEqual(model.savedServers.count, 1)
        XCTAssertEqual(model.selectedServer?.name, "Blab Local")
        XCTAssertEqual(model.selectedRoom?.id, "room_general")

        guard case let .loaded(messages) = model.timelineState else {
            return XCTFail("Expected loaded timeline")
        }

        XCTAssertEqual(messages.count, 3)
    }

    func testSendDraftAppendsMessageAndClearsComposer() async {
        let model = AppModel(dependencies: .localScaffold(environment: .preview))
        await model.start()

        model.draftMessage = "Shipping the vertical slice"
        await model.sendDraft()

        guard case let .loaded(messages) = model.timelineState else {
            return XCTFail("Expected loaded timeline")
        }

        XCTAssertEqual(messages.last?.content, "Shipping the vertical slice")
        XCTAssertTrue(model.draftMessage.isEmpty)
    }
}
