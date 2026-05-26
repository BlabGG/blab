import XCTest
@testable import BlabCore

final class BlabCoreTests: XCTestCase {
    func testPreviewEnvironmentSupportsMultiServer() {
        XCTAssertTrue(AppEnvironment.preview.supportsMultiServer)
    }

    func testLoadPrefersProcessEnvironmentOverrides() {
        let bundle = Bundle(for: Self.self)
        let processInfo = ProcessInfoStub(environment: [
            "BLAB_APP_NAME": "Blab Test",
            "BLAB_ENVIRONMENT_NAME": "CI",
            "BLAB_API_BASE_URL": "https://example.com",
            "BLAB_SUPPORTS_MULTI_SERVER": "false",
            "BLAB_SENTRY_DSN": " https://sentry.example/1 ",
        ])

        let environment = AppEnvironment.load(bundle: bundle, processInfo: processInfo)

        XCTAssertEqual(environment.appName, "Blab Test")
        XCTAssertEqual(environment.environmentName, "CI")
        XCTAssertEqual(environment.apiBaseURL.absoluteString, "https://example.com")
        XCTAssertFalse(environment.supportsMultiServer)
        XCTAssertEqual(environment.sentryDSN, "https://sentry.example/1")
    }
}

private struct ProcessInfoStub: AppEnvironmentVariableSource {
    let appEnvironment: [String: String]

    init(environment: [String: String]) {
        self.appEnvironment = environment
    }
}
