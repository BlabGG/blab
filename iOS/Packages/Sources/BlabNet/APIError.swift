import Foundation

public enum APIError: Error, Sendable {
    case invalidURL
    case httpError(statusCode: Int, body: String)
    case decodingFailed(context: String)
    case networkError(underlying: any Error)
    case cancelled

    public var isUnauthorized: Bool {
        if case .httpError(statusCode: 401, body: _) = self { return true }
        return false
    }

    public var diagnosticSummary: String {
        switch self {
        case .invalidURL:
            return "invalid_url"
        case let .httpError(statusCode, body):
            return body.isEmpty ? "http_\(statusCode)" : "http_\(statusCode) bodyBytes=\(body.utf8.count)"
        case .decodingFailed:
            return "decoding_failed"
        case let .networkError(underlying):
            return "network_error \(String(describing: type(of: underlying)))"
        case .cancelled:
            return "cancelled"
        }
    }
}

extension APIError: LocalizedError {
    public var errorDescription: String? {
        switch self {
        case .invalidURL:
            return "Invalid URL"
        case let .httpError(statusCode, body):
            return "HTTP \(statusCode): \(body)"
        case let .decodingFailed(context):
            return "Decoding failed: \(context)"
        case let .networkError(underlying):
            return "Network error: \(underlying.localizedDescription)"
        case .cancelled:
            return "Request cancelled"
        }
    }
}
