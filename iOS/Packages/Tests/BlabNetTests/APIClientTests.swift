import Foundation
import Testing
@testable import BlabNet

// MARK: - URLProtocol stub

private final class StubURLProtocol: URLProtocol, @unchecked Sendable {
    nonisolated(unsafe) static var handlers: [String: @Sendable (URLRequest) -> (Data, HTTPURLResponse)] = [:]

    static func register(path: String, statusCode: Int = 200, body: String) {
        handlers[path] = { request in
            let response = HTTPURLResponse(
                url: request.url!,
                statusCode: statusCode,
                httpVersion: nil,
                headerFields: nil
            )!
            return (body.data(using: .utf8)!, response)
        }
    }

    static func reset() {
        handlers = [:]
    }

    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }

    override func startLoading() {
        let path = request.url?.path ?? ""
        if let handler = Self.handlers.first(where: { path.hasSuffix($0.key) })?.value {
            let (data, response) = handler(request)
            client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
            client?.urlProtocol(self, didLoad: data)
        } else {
            let response = HTTPURLResponse(url: request.url!, statusCode: 404, httpVersion: nil, headerFields: nil)!
            client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
            client?.urlProtocol(self, didLoad: Data())
        }
        client?.urlProtocolDidFinishLoading(self)
    }

    override func stopLoading() {}
}

private func makeSession() -> URLSession {
    let config = URLSessionConfiguration.ephemeral
    config.protocolClasses = [StubURLProtocol.self]
    return URLSession(configuration: config)
}

// MARK: - Tests

@Suite("APIClient", .serialized)
struct APIClientTests {
    init() {
        StubURLProtocol.reset()
    }

    @Test("URL construction: baseURL + /api + path")
    func urlConstruction() async throws {
        StubURLProtocol.register(path: "/api/server-info", body: #"{"name":"Test"}"#)
        let client = APIClient(
            baseURL: URL(string: "http://localhost:8080")!,
            session: makeSession()
        )

        struct Info: Decodable { let name: String }
        let info: Info = try await client.request(.get, path: "/server-info")
        #expect(info.name == "Test")
    }

    @Test("Bearer header present when token is set")
    func bearerHeaderPresent() async throws {
        StubURLProtocol.handlers["/api/auth/me"] = { request in
            let auth = request.value(forHTTPHeaderField: "Authorization") ?? ""
            let json = #"{"hasAuth": \#(auth == "Bearer tok123")}"#
            let response = HTTPURLResponse(url: request.url!, statusCode: 200, httpVersion: nil, headerFields: nil)!
            return (json.data(using: .utf8)!, response)
        }
        let client = APIClient(
            baseURL: URL(string: "http://localhost:8080")!,
            token: "tok123",
            session: makeSession()
        )

        struct AuthCheck: Decodable { let hasAuth: Bool }
        let result: AuthCheck = try await client.request(.get, path: "/auth/me")
        #expect(result.hasAuth)
    }

    @Test("Bearer header absent when no token")
    func bearerHeaderAbsent() async throws {
        StubURLProtocol.handlers["/api/auth/me"] = { request in
            let auth = request.value(forHTTPHeaderField: "Authorization")
            let json = #"{"hasAuth": \#(auth != nil)}"#
            let response = HTTPURLResponse(url: request.url!, statusCode: 200, httpVersion: nil, headerFields: nil)!
            return (json.data(using: .utf8)!, response)
        }
        let client = APIClient(
            baseURL: URL(string: "http://localhost:8080")!,
            session: makeSession()
        )

        struct AuthCheck: Decodable { let hasAuth: Bool }
        let result: AuthCheck = try await client.request(.get, path: "/auth/me")
        #expect(!result.hasAuth)
    }

    @Test("ISO 8601 date decoding with fractional seconds")
    func dateDecodingFractional() async throws {
        StubURLProtocol.register(
            path: "/api/test",
            body: #"{"date":"2024-01-15T10:30:00.123Z"}"#
        )
        let client = APIClient(
            baseURL: URL(string: "http://localhost:8080")!,
            session: makeSession()
        )

        struct DateContainer: Decodable { let date: Date }
        let result: DateContainer = try await client.request(.get, path: "/test")
        let calendar = Calendar(identifier: .gregorian)
        let components = calendar.dateComponents(in: TimeZone(identifier: "UTC")!, from: result.date)
        #expect(components.year == 2024)
        #expect(components.month == 1)
        #expect(components.day == 15)
    }

    @Test("ISO 8601 date decoding without fractional seconds")
    func dateDecodingNoFractional() async throws {
        StubURLProtocol.register(
            path: "/api/test",
            body: #"{"date":"2024-01-15T10:30:00Z"}"#
        )
        let client = APIClient(
            baseURL: URL(string: "http://localhost:8080")!,
            session: makeSession()
        )

        struct DateContainer: Decodable { let date: Date }
        let result: DateContainer = try await client.request(.get, path: "/test")
        let calendar = Calendar(identifier: .gregorian)
        let components = calendar.dateComponents(in: TimeZone(identifier: "UTC")!, from: result.date)
        #expect(components.year == 2024)
    }

    @Test("Non-2xx maps to httpError")
    func httpErrorMapping() async throws {
        StubURLProtocol.register(path: "/api/fail", statusCode: 403, body: "forbidden")
        let client = APIClient(
            baseURL: URL(string: "http://localhost:8080")!,
            session: makeSession()
        )

        do {
            struct Empty: Decodable {}
            let _: Empty = try await client.request(.get, path: "/fail")
            Issue.record("Expected APIError.httpError")
        } catch let error as APIError {
            guard case let .httpError(statusCode, body) = error else {
                Issue.record("Expected httpError, got \(error)")
                return
            }
            #expect(statusCode == 403)
            #expect(body == "forbidden")
        }
    }

    @Test("401 is recognized as unauthorized")
    func unauthorizedCheck() {
        let error = APIError.httpError(statusCode: 401, body: "")
        #expect(error.isUnauthorized)

        let other = APIError.httpError(statusCode: 403, body: "")
        #expect(!other.isUnauthorized)
    }

    @Test("Decode failure maps to decodingFailed")
    func decodingFailedMapping() async throws {
        StubURLProtocol.register(path: "/api/bad", body: #"{"not":"matching"}"#)
        let client = APIClient(
            baseURL: URL(string: "http://localhost:8080")!,
            session: makeSession()
        )

        do {
            struct Expected: Decodable { let required_field: Int }
            let _: Expected = try await client.request(.get, path: "/bad")
            Issue.record("Expected APIError.decodingFailed")
        } catch let error as APIError {
            guard case .decodingFailed = error else {
                Issue.record("Expected decodingFailed, got \(error)")
                return
            }
        }
    }

    @Test("requestVoid succeeds on 204")
    func voidRequest() async throws {
        StubURLProtocol.handlers["/api/void"] = { request in
            let response = HTTPURLResponse(url: request.url!, statusCode: 204, httpVersion: nil, headerFields: nil)!
            return (Data(), response)
        }
        let client = APIClient(
            baseURL: URL(string: "http://localhost:8080")!,
            session: makeSession()
        )

        try await client.requestVoid(.post, path: "/void")
    }
}
