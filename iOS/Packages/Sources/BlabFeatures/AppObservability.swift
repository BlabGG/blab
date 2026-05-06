import Foundation
import OSLog
import BlabNet

public struct AppErrorEvent: Equatable, Sendable {
    public let area: String
    public let action: String
    public let message: String
    public let apiDiagnosticSummary: String?

    public init(
        area: String,
        action: String,
        message: String,
        apiDiagnosticSummary: String? = nil
    ) {
        self.area = area
        self.action = action
        self.message = message
        self.apiDiagnosticSummary = apiDiagnosticSummary
    }

    public init(area: String, action: String, error: Error) {
        if let apiError = error as? APIError {
            let summary = apiError.diagnosticSummary
            self.init(area: area, action: action, message: summary, apiDiagnosticSummary: summary)
        } else {
            self.init(area: area, action: action, message: error.localizedDescription)
        }
    }
}

public protocol AppErrorReporting: Sendable {
    func record(_ event: AppErrorEvent)
}

public struct OSLogAppErrorReporter: AppErrorReporting {
    private let logger: Logger

    public init(
        subsystem: String = "gg.blab.app",
        category: String = "app-errors"
    ) {
        logger = Logger(subsystem: subsystem, category: category)
    }

    public func record(_ event: AppErrorEvent) {
        logger.error(
            "App error area=\(event.area, privacy: .public) action=\(event.action, privacy: .public) message=\(event.message, privacy: .public)"
        )
    }
}

public struct NoopAppErrorReporter: AppErrorReporting {
    public init() {}
    public func record(_ event: AppErrorEvent) {}
}
