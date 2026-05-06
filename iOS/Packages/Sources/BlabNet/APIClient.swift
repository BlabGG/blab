import Foundation

public enum HTTPMethod: String, Sendable {
    case get = "GET"
    case post = "POST"
    case put = "PUT"
    case patch = "PATCH"
    case delete = "DELETE"
}

public struct APIClient: Sendable {
    public let baseURL: URL
    public let token: String?
    private let session: URLSession
    private let instrumentation: APIClientInstrumentation

    private static let decoder: JSONDecoder = {
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .custom { decoder in
            let container = try decoder.singleValueContainer()
            let string = try container.decode(String.self)

            let iso8601 = ISO8601DateFormatter()
            iso8601.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
            if let date = iso8601.date(from: string) {
                return date
            }

            iso8601.formatOptions = [.withInternetDateTime]
            if let date = iso8601.date(from: string) {
                return date
            }

            throw DecodingError.dataCorruptedError(
                in: container,
                debugDescription: "Cannot decode date: \(string)"
            )
        }
        return decoder
    }()

    private static let encoder: JSONEncoder = {
        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .iso8601
        return encoder
    }()

    public init(
        baseURL: URL,
        token: String? = nil,
        session: URLSession = .shared,
        instrumentation: APIClientInstrumentation = .osLog
    ) {
        self.baseURL = baseURL
        self.token = token
        self.session = session
        self.instrumentation = instrumentation
    }

    public func authenticated(token: String) -> APIClient {
        APIClient(baseURL: baseURL, token: token, session: session, instrumentation: instrumentation)
    }

    public func request<T: Decodable>(
        _ method: HTTPMethod,
        path: String,
        body: (some Encodable)? = nil as String?,
        queryItems: [URLQueryItem]? = nil
    ) async throws -> T {
        let request = try buildRequest(method, path: path, body: body, queryItems: queryItems)
        let (data, response, pendingInstrumentation) = try await validatedResponse(
            request,
            method: method,
            path: path
        )
        do {
            let decoded = try Self.decoder.decode(T.self, from: data)
            pendingInstrumentation.recordFinished(response: response, data: data)
            return decoded
        } catch {
            let apiError = APIError.decodingFailed(context: String(describing: error))
            pendingInstrumentation.recordFailed(response: response, data: data, error: apiError)
            throw apiError
        }
    }

    public func requestVoid(
        _ method: HTTPMethod,
        path: String,
        body: (some Encodable)? = nil as String?
    ) async throws {
        let request = try buildRequest(method, path: path, body: body)
        let (data, response, pendingInstrumentation) = try await validatedResponse(
            request,
            method: method,
            path: path
        )
        pendingInstrumentation.recordFinished(response: response, data: data)
    }

    public func upload<T: Decodable>(
        _ method: HTTPMethod,
        path: String,
        multipart: MultipartFormData
    ) async throws -> T {
        var request = try buildBaseRequest(path: path)
        request.httpMethod = method.rawValue
        let finalized = multipart.finalize()
        request.setValue(finalized.contentType, forHTTPHeaderField: "Content-Type")
        request.httpBody = finalized.data

        let (data, response, pendingInstrumentation) = try await validatedResponse(
            request,
            method: method,
            path: path
        )
        do {
            let decoded = try Self.decoder.decode(T.self, from: data)
            pendingInstrumentation.recordFinished(response: response, data: data)
            return decoded
        } catch {
            let apiError = APIError.decodingFailed(context: String(describing: error))
            pendingInstrumentation.recordFailed(response: response, data: data, error: apiError)
            throw apiError
        }
    }

    // MARK: - Private

    private func buildRequest(
        _ method: HTTPMethod,
        path: String,
        body: (some Encodable)? = nil as String?,
        queryItems: [URLQueryItem]? = nil
    ) throws -> URLRequest {
        var request = try buildBaseRequest(path: path, queryItems: queryItems)
        request.httpMethod = method.rawValue
        if let body {
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try Self.encoder.encode(body)
        }
        return request
    }

    private func buildBaseRequest(path: String, queryItems: [URLQueryItem]? = nil) throws -> URLRequest {
        let url = baseURL.appendingPathComponent("api" + path)
        guard var components = URLComponents(url: url, resolvingAgainstBaseURL: false) else {
            throw APIError.invalidURL
        }
        if let queryItems, !queryItems.isEmpty {
            components.queryItems = queryItems
        }
        guard let finalURL = components.url else {
            throw APIError.invalidURL
        }
        var request = URLRequest(url: finalURL)
        if let token {
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }
        return request
    }

    private func performRequest(_ request: URLRequest) async throws -> (Data, URLResponse) {
        do {
            return try await session.data(for: request)
        } catch let error as URLError where error.code == .cancelled {
            throw APIError.cancelled
        } catch let error as APIError {
            throw error
        } catch {
            throw APIError.networkError(underlying: error)
        }
    }

    private func validatedResponse(
        _ request: URLRequest,
        method: HTTPMethod,
        path: String
    ) async throws -> (Data, URLResponse, PendingRequestInstrumentation) {
        let pendingInstrumentation = beginInstrumentation(for: request, method: method, path: path)
        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await performRequest(request)
        } catch let error as APIError {
            pendingInstrumentation.recordFailed(response: nil, data: nil, error: error)
            throw error
        }

        do {
            try validateResponse(response, data: data)
        } catch let error as APIError {
            pendingInstrumentation.recordFailed(response: response, data: data, error: error)
            throw error
        }

        return (data, response, pendingInstrumentation)
    }

    private func validateResponse(_ response: URLResponse, data: Data) throws {
        guard let http = response as? HTTPURLResponse else { return }
        guard (200...299).contains(http.statusCode) else {
            let body = String(data: data, encoding: .utf8) ?? ""
            throw APIError.httpError(statusCode: http.statusCode, body: body)
        }
    }

    private func beginInstrumentation(
        for request: URLRequest,
        method: HTTPMethod,
        path: String
    ) -> PendingRequestInstrumentation {
        let pending = PendingRequestInstrumentation(
            baseMetrics: APIRequestMetrics(
                id: UUID(),
                method: method,
                path: path,
                redactedURL: Self.redactedURLString(for: request.url)
            ),
            startedUptime: ProcessInfo.processInfo.systemUptime,
            instrumentation: instrumentation
        )
        instrumentation.requestStarted(pending.baseMetrics)
        return pending
    }

    private static func redactedURLString(for url: URL?) -> String {
        guard let url,
              var components = URLComponents(url: url, resolvingAgainstBaseURL: false)
        else {
            return ""
        }

        components.user = nil
        components.password = nil
        if let queryItems = components.queryItems {
            components.queryItems = queryItems.map { URLQueryItem(name: $0.name, value: "<redacted>") }
        }
        return components.string ?? url.absoluteString
    }
}

private struct PendingRequestInstrumentation: Sendable {
    let baseMetrics: APIRequestMetrics
    let startedUptime: TimeInterval
    let instrumentation: APIClientInstrumentation

    func recordFinished(response: URLResponse, data: Data) {
        instrumentation.requestFinished(metrics(response: response, data: data))
    }

    func recordFailed(response: URLResponse?, data: Data?, error: APIError) {
        instrumentation.requestFailed(metrics(response: response, data: data), error)
    }

    private func metrics(response: URLResponse?, data: Data?) -> APIRequestMetrics {
        APIRequestMetrics(
            id: baseMetrics.id,
            method: baseMetrics.method,
            path: baseMetrics.path,
            redactedURL: baseMetrics.redactedURL,
            statusCode: (response as? HTTPURLResponse)?.statusCode,
            responseBytes: data?.count,
            durationMilliseconds: max(0, ProcessInfo.processInfo.systemUptime - startedUptime) * 1000
        )
    }
}
