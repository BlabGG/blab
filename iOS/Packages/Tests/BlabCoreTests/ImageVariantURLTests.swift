import XCTest
@testable import BlabCore

final class ImageVariantURLTests: XCTestCase {
    func testRewritesGeneratedSiblingVariant() throws {
        let url = try XCTUnwrap(URL(string: "https://blab.gg/api/files/avatars/user_1/123/128.jpg"))

        XCTAssertEqual(
            url.blabImageVariant(width: 64).absoluteString,
            "https://blab.gg/api/files/avatars/user_1/123/64.jpg"
        )
    }

    func testPreservesQueryAndFragment() throws {
        let url = try XCTUnwrap(URL(string: "https://cdn.blab.gg/server-banners/server_1/640.png?v=abc#preview"))

        XCTAssertEqual(
            url.blabImageVariant(width: 1280).absoluteString,
            "https://cdn.blab.gg/server-banners/server_1/1280.png?v=abc#preview"
        )
    }

    func testLeavesLegacyAndExternalImagesAlone() throws {
        let legacy = try XCTUnwrap(URL(string: "https://blab.gg/api/files/avatars/user_1.png"))
        let external = try XCTUnwrap(URL(string: "https://example.com/photo.jpg"))

        XCTAssertEqual(legacy.blabImageVariant(width: 64), legacy)
        XCTAssertEqual(external.blabImageVariant(width: 64), external)
    }

    func testChoosesNearestAvailableWidthForPixelWidth() throws {
        let url = try XCTUnwrap(URL(string: "/api/files/server-icons/server_1/128.jpg"))

        XCTAssertEqual(
            url.blabImageVariant(fittingPixelWidth: 129, candidates: BlabImageVariantWidths.serverIcons).relativeString,
            "/api/files/server-icons/server_1/256.jpg"
        )
        XCTAssertEqual(
            url.blabImageVariant(fittingPixelWidth: 41, candidates: BlabImageVariantWidths.serverIcons).relativeString,
            "/api/files/server-icons/server_1/64.jpg"
        )
    }
}
