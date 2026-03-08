import Foundation
import BlabCore

public struct LiveAuthService: AuthService {
    public init() {}

    public func probeServer(url: URL) async throws -> ServerInfo {
        try await BlabAPI.probeServer(url: url)
    }

    public func login(url: URL, username: String, password: String, rememberMe: Bool = true) async throws -> LoginResponse {
        try await BlabAPI.login(url: url, username: username, password: password, rememberMe: rememberMe)
    }

    public func signup(url: URL, username: String, password: String, rememberMe: Bool = true) async throws -> LoginResponse {
        try await BlabAPI.signup(url: url, username: username, password: password, rememberMe: rememberMe)
    }

    public func logout(url: URL, token: String) async throws {
        try await BlabAPI.logout(url: url, token: token)
    }
}
