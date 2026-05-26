import XCTest
import BlabCore
@testable import BlabApp

final class BlabAppTests: XCTestCase {
    func testAppModuleLoads() {
        XCTAssertEqual(String(describing: BlabApp.self), "BlabApp")
    }

    func testEnvironmentLoadsFromMainBundle() throws {
        let environment = AppEnvironment.load(bundle: try hostApplicationBundle(), processInfo: EmptyEnvironmentSource())

        XCTAssertEqual(environment.appName, "Blab for iOS")
        XCTAssertEqual(environment.environmentName, "Local Development")
        XCTAssertEqual(environment.apiBaseURL.absoluteString, "http://127.0.0.1:8081")
        XCTAssertEqual(environment.bundleIdentifier, "gg.blab.app")
        XCTAssertTrue(environment.supportsMultiServer)
        XCTAssertNil(environment.sentryDSN)
    }

    private func hostApplicationBundle() throws -> Bundle {
        let testBundleURL = Bundle(for: Self.self).bundleURL
        let pluginHostURL = testBundleURL
            .deletingLastPathComponent()
            .deletingLastPathComponent()
        let siblingHostURL = testBundleURL
            .deletingLastPathComponent()
            .appendingPathComponent("BlabApp.app")
        let candidates = [pluginHostURL, siblingHostURL]

        let appBundleURL = try XCTUnwrap(candidates.first { url in
            url.pathExtension == "app" && FileManager.default.fileExists(atPath: url.path)
        })
        return try XCTUnwrap(Bundle(url: appBundleURL))
    }
}

private struct EmptyEnvironmentSource: AppEnvironmentVariableSource {
    let appEnvironment: [String: String] = [:]
}
