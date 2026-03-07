import XCTest
import BlabCore
@testable import BlabApp

final class BlabAppTests: XCTestCase {
    func testAppModuleLoads() {
        XCTAssertEqual(String(describing: BlabApp.self), "BlabApp")
    }

    func testEnvironmentLoadsFromMainBundle() throws {
        let bundle = Bundle(identifier: "io.dlett.blab.ios")
        XCTAssertNotNil(bundle)

        let environment = AppEnvironment.load(bundle: try XCTUnwrap(bundle))

        XCTAssertEqual(environment.appName, "Blab for iOS")
        XCTAssertEqual(environment.environmentName, "Local Development")
        XCTAssertEqual(environment.apiBaseURL.absoluteString, "http://127.0.0.1:8080")
        XCTAssertTrue(environment.supportsMultiServer)
    }
}
