import Foundation
import OSLog

public struct APIRequestMetrics: Equatable, Sendable {
    public let id: UUID
    public let method: HTTPMethod
    public let path: String
    public let redactedURL: String
    public let statusCode: Int?
    public let responseBytes: Int?
    public let durationMilliseconds: Double?

    public init(
        id: UUID,
        method: HTTPMethod,
        path: String,
        redactedURL: String,
        statusCode: Int? = nil,
        responseBytes: Int? = nil,
        durationMilliseconds: Double? = nil
    ) {
        self.id = id
        self.method = method
        self.path = path
        self.redactedURL = redactedURL
        self.statusCode = statusCode
        self.responseBytes = responseBytes
        self.durationMilliseconds = durationMilliseconds
    }
}

public struct APIClientInstrumentation: Sendable {
    public var requestStarted: @Sendable (APIRequestMetrics) -> Void
    public var requestFinished: @Sendable (APIRequestMetrics) -> Void
    public var requestFailed: @Sendable (APIRequestMetrics, APIError) -> Void

    public init(
        requestStarted: @escaping @Sendable (APIRequestMetrics) -> Void = { _ in },
        requestFinished: @escaping @Sendable (APIRequestMetrics) -> Void = { _ in },
        requestFailed: @escaping @Sendable (APIRequestMetrics, APIError) -> Void = { _, _ in }
    ) {
        self.requestStarted = requestStarted
        self.requestFinished = requestFinished
        self.requestFailed = requestFailed
    }

    public static let disabled = APIClientInstrumentation()

    public static let osLog: APIClientInstrumentation = {
        let logger = Logger(subsystem: "gg.blab.app", category: "network")
        return APIClientInstrumentation(
            requestStarted: { metrics in
                logger.info(
                    "HTTP request started id=\(metrics.id.uuidString, privacy: .public) method=\(metrics.method.rawValue, privacy: .public) path=\(metrics.path, privacy: .public) url=\(metrics.redactedURL, privacy: .public)"
                )
            },
            requestFinished: { metrics in
                let duration = metrics.durationMilliseconds.map { String(format: "%.1f", $0) } ?? "unknown"
                logger.info(
                    "HTTP request finished id=\(metrics.id.uuidString, privacy: .public) status=\(metrics.statusCode ?? -1, privacy: .public) bytes=\(metrics.responseBytes ?? 0, privacy: .public) durationMs=\(duration, privacy: .public)"
                )
            },
            requestFailed: { metrics, error in
                let duration = metrics.durationMilliseconds.map { String(format: "%.1f", $0) } ?? "unknown"
                logger.error(
                    "HTTP request failed id=\(metrics.id.uuidString, privacy: .public) status=\(metrics.statusCode ?? -1, privacy: .public) durationMs=\(duration, privacy: .public) error=\(error.diagnosticSummary, privacy: .public)"
                )
            }
        )
    }()
}
