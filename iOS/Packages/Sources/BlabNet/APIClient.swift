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

    public init(baseURL: URL, token: String? = nil, session: URLSession = .shared) {
        self.baseURL = baseURL
        self.token = token
        self.session = session
    }

    public func authenticated(token: String) -> APIClient {
        APIClient(baseURL: baseURL, token: token, session: session)
    }

    public func request<T: Decodable>(
        _ method: HTTPMethod,
        path: String,
        body: (some Encodable)? = nil as String?,
        queryItems: [URLQueryItem]? = nil
    ) async throws -> T {
        let request = try buildRequest(method, path: path, body: body, queryItems: queryItems)
        let (data, response) = try await performRequest(request)
        try validateResponse(response, data: data)
        do {
            return try Self.decoder.decode(T.self, from: data)
        } catch {
            throw APIError.decodingFailed(context: String(describing: error))
        }
    }

    public func requestVoid(
        _ method: HTTPMethod,
        path: String,
        body: (some Encodable)? = nil as String?
    ) async throws {
        let request = try buildRequest(method, path: path, body: body)
        let (data, response) = try await performRequest(request)
        try validateResponse(response, data: data)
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

        let (data, response) = try await performRequest(request)
        try validateResponse(response, data: data)
        do {
            return try Self.decoder.decode(T.self, from: data)
        } catch {
            throw APIError.decodingFailed(context: String(describing: error))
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

    private func validateResponse(_ response: URLResponse, data: Data) throws {
        guard let http = response as? HTTPURLResponse else { return }
        guard (200...299).contains(http.statusCode) else {
            let body = String(data: data, encoding: .utf8) ?? ""
            throw APIError.httpError(statusCode: http.statusCode, body: body)
        }
    }
}
