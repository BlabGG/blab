import Foundation

public protocol AppEnvironmentVariableSource: Sendable {
    var appEnvironment: [String: String] { get }
}

extension ProcessInfo: AppEnvironmentVariableSource {
    public var appEnvironment: [String : String] {
        environment
    }
}

public struct AppEnvironment: Equatable, Sendable {
    public var appName: String
    public var environmentName: String
    public var apiBaseURL: URL
    public var hostingAPIURL: URL?
    public var deploymentTarget: String
    public var bundleIdentifier: String
    public var supportsMultiServer: Bool
    public var sentryDSN: String?

    public init(
        appName: String,
        environmentName: String,
        apiBaseURL: URL,
        hostingAPIURL: URL?,
        deploymentTarget: String,
        bundleIdentifier: String,
        supportsMultiServer: Bool,
        sentryDSN: String? = nil
    ) {
        self.appName = appName
        self.environmentName = environmentName
        self.apiBaseURL = apiBaseURL
        self.hostingAPIURL = hostingAPIURL
        self.deploymentTarget = deploymentTarget
        self.bundleIdentifier = bundleIdentifier
        self.supportsMultiServer = supportsMultiServer
        self.sentryDSN = sentryDSN
    }

    public static func load(bundle: Bundle = .main, processInfo: some AppEnvironmentVariableSource = ProcessInfo.processInfo) -> AppEnvironment {
        let info = bundle.infoDictionary ?? [:]
        let environment = processInfo.appEnvironment

        let appName = stringValue(
            environment["BLAB_APP_NAME"],
            info["BLAB_APP_NAME"] as? String,
            fallback: "Blab for iOS"
        )
        let environmentName = stringValue(
            environment["BLAB_ENVIRONMENT_NAME"],
            info["BLAB_ENVIRONMENT_NAME"] as? String,
            fallback: "Local Development"
        )
        let apiBaseURL = urlValue(
            environment["BLAB_API_BASE_URL"],
            info["BLAB_API_BASE_URL"] as? String,
            fallback: URL(string: "http://127.0.0.1:8080")!
        )
        let hostingAPIURL = optionalURLValue(
            environment["BLAB_HOSTING_API_URL"],
            info["BLAB_HOSTING_API_URL"] as? String
        )
        let supportsMultiServer = boolValue(
            environment["BLAB_SUPPORTS_MULTI_SERVER"],
            info["BLAB_SUPPORTS_MULTI_SERVER"]
        ) ?? true
        let sentryDSN = optionalStringValue(
            environment["BLAB_SENTRY_DSN"],
            info["BLAB_SENTRY_DSN"] as? String
        )

        return AppEnvironment(
            appName: appName,
            environmentName: environmentName,
            apiBaseURL: apiBaseURL,
            hostingAPIURL: hostingAPIURL,
            deploymentTarget: "iOS 17+",
            bundleIdentifier: bundle.bundleIdentifier ?? "io.dlett.blab.ios",
            supportsMultiServer: supportsMultiServer,
            sentryDSN: sentryDSN
        )
    }

    private static func stringValue(_ first: String?, _ second: String?, fallback: String) -> String {
        if let first, !first.isEmpty {
            return first
        }
        if let second, !second.isEmpty {
            return second
        }
        return fallback
    }

    private static func optionalStringValue(_ first: String?, _ second: String?) -> String? {
        for value in [first, second] {
            if let value {
                let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
                if !trimmed.isEmpty {
                    return trimmed
                }
            }
        }
        return nil
    }

    private static func urlValue(_ first: String?, _ second: String?, fallback: URL) -> URL {
        if let first, let url = URL(string: first), !first.isEmpty {
            return url
        }
        if let second, let url = URL(string: second), !second.isEmpty {
            return url
        }
        return fallback
    }

    private static func optionalURLValue(_ first: String?, _ second: String?) -> URL? {
        if let first, !first.isEmpty {
            return URL(string: first)
        }
        if let second, !second.isEmpty {
            return URL(string: second)
        }
        return nil
    }

    private static func boolValue(_ first: String?, _ second: Any?) -> Bool? {
        if let first {
            return ["1", "true", "yes", "y"].contains(first.lowercased())
        }
        if let second = second as? Bool {
            return second
        }
        if let second = second as? String {
            return ["1", "true", "yes", "y"].contains(second.lowercased())
        }
        return nil
    }

    public static let preview = AppEnvironment(
        appName: "Blab for iOS",
        environmentName: "Preview",
        apiBaseURL: URL(string: "http://127.0.0.1:8080")!,
        hostingAPIURL: nil,
        deploymentTarget: "iOS 17+",
        bundleIdentifier: "io.dlett.blab.ios",
        supportsMultiServer: true
    )
}
