import Foundation
import BlabCore

public actor LiveSessionStore: SessionStore {
    private let tokenStore: any TokenStore
    private let metadataStore: ServerMetadataStore

    public init(bundleIdentifier: String) {
        self.tokenStore = KeychainTokenStore(service: "\(bundleIdentifier).tokens")
        self.metadataStore = ServerMetadataStore(bundleIdentifier: bundleIdentifier)
    }

    init(tokenStore: any TokenStore, metadataStore: ServerMetadataStore) {
        self.tokenStore = tokenStore
        self.metadataStore = metadataStore
    }

    public func loadSavedServers() async throws -> [SavedServer] {
        let persisted = try await metadataStore.load()
        var servers: [SavedServer] = []
        servers.reserveCapacity(persisted.servers.count)
        for meta in persisted.servers {
            let token = try await tokenStore.token(for: meta.url) ?? ""
            servers.append(SavedServer(
                url: meta.url,
                name: meta.name,
                token: token,
                username: meta.username,
                userID: meta.userID,
                avatarURL: meta.avatarURL,
                serverIconURL: meta.serverIconURL,
                order: meta.order
            ))
        }
        return servers
    }

    public func activeServerURL() async throws -> URL? {
        try await metadataStore.load().activeServerURL
    }

    public func addServer(_ server: SavedServer) async throws {
        if !server.token.isEmpty {
            try await tokenStore.setToken(server.token, for: server.url)
        }
        var persisted = try await metadataStore.load()
        persisted.servers.removeAll { $0.url == server.url }
        persisted.servers.append(metadata(from: server))
        persisted.activeServerURL = server.url
        try await metadataStore.save(persisted)
    }

    public func removeServer(url: URL) async throws {
        try await tokenStore.deleteToken(for: url)
        var persisted = try await metadataStore.load()
        persisted.servers.removeAll { $0.url == url }
        if persisted.activeServerURL == url {
            persisted.activeServerURL = persisted.servers.first?.url
        }
        try await metadataStore.save(persisted)
    }

    public func updateServer(url: URL, updates: SavedServerUpdate) async throws {
        if let token = updates.token {
            if token.isEmpty {
                try await tokenStore.deleteToken(for: url)
            } else {
                try await tokenStore.setToken(token, for: url)
            }
        }
        var persisted = try await metadataStore.load()
        guard let index = persisted.servers.firstIndex(where: { $0.url == url }) else { return }
        if let name = updates.name { persisted.servers[index].name = name }
        if let username = updates.username { persisted.servers[index].username = username }
        if let userID = updates.userID { persisted.servers[index].userID = userID }
        if let avatarURL = updates.avatarURL { persisted.servers[index].avatarURL = avatarURL }
        if let serverIconURL = updates.serverIconURL { persisted.servers[index].serverIconURL = serverIconURL }
        if let order = updates.order { persisted.servers[index].order = order }
        try await metadataStore.save(persisted)
    }

    public func setActiveServerURL(_ url: URL?) async throws {
        var persisted = try await metadataStore.load()
        persisted.activeServerURL = url
        try await metadataStore.save(persisted)
    }

    private func metadata(from server: SavedServer) -> ServerMetadataStore.ServerMetadata {
        .init(
            url: server.url,
            name: server.name,
            username: server.username,
            userID: server.userID,
            avatarURL: server.avatarURL,
            serverIconURL: server.serverIconURL,
            order: server.order
        )
    }
}
