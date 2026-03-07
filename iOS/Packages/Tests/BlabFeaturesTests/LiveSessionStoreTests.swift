import XCTest
import BlabCore
@testable import BlabFeatures

final class LiveSessionStoreTests: XCTestCase {
    private var tempDir: URL!
    private var tokenStore: InMemoryTokenStore!
    private var store: LiveSessionStore!

    override func setUp() async throws {
        tempDir = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: tempDir, withIntermediateDirectories: true)
        tokenStore = InMemoryTokenStore()
        let metadataStore = ServerMetadataStore(directory: tempDir)
        store = LiveSessionStore(tokenStore: tokenStore, metadataStore: metadataStore)
    }

    override func tearDown() async throws {
        try? FileManager.default.removeItem(at: tempDir)
    }

    func testAddAndLoadRoundTrip() async throws {
        let server = makeServer(urlString: "http://a.test", name: "A", token: "tok-a", order: 0)
        try await store.addServer(server)

        let loaded = try await store.loadSavedServers()
        XCTAssertEqual(loaded.count, 1)
        XCTAssertEqual(loaded.first?.url, server.url)
        XCTAssertEqual(loaded.first?.token, "tok-a")
        XCTAssertEqual(loaded.first?.name, "A")
    }

    func testRemoveServerCleansToken() async throws {
        let server = makeServer(urlString: "http://a.test", name: "A", token: "tok-a", order: 0)
        try await store.addServer(server)
        try await store.removeServer(url: server.url)

        let loaded = try await store.loadSavedServers()
        XCTAssertTrue(loaded.isEmpty)
        let token = try await tokenStore.token(for: server.url)
        XCTAssertNil(token)
    }

    func testUpdateTokenPersists() async throws {
        let server = makeServer(urlString: "http://a.test", name: "A", token: "tok-old", order: 0)
        try await store.addServer(server)
        try await store.updateServer(url: server.url, updates: SavedServerUpdate(token: "tok-new"))

        let loaded = try await store.loadSavedServers()
        XCTAssertEqual(loaded.first?.token, "tok-new")
    }

    func testActiveServerURLRoundTrip() async throws {
        let url = URL(string: "http://a.test")!
        try await store.setActiveServerURL(url)
        let active = try await store.activeServerURL()
        XCTAssertEqual(active, url)
    }

    func testMissingKeychainTokenReturnsEmptyString() async throws {
        let server = makeServer(urlString: "http://a.test", name: "A", token: "tok", order: 0)
        try await store.addServer(server)
        await tokenStore.clear()

        let loaded = try await store.loadSavedServers()
        XCTAssertEqual(loaded.first?.token, "")
    }

    func testOrderingPreserved() async throws {
        let a = makeServer(urlString: "http://a.test", name: "A", token: "t1", order: 1)
        let b = makeServer(urlString: "http://b.test", name: "B", token: "t2", order: 0)
        try await store.addServer(a)
        try await store.addServer(b)

        let loaded = try await store.loadSavedServers()
        XCTAssertEqual(loaded.count, 2)
        XCTAssertEqual(loaded[0].name, "A")
        XCTAssertEqual(loaded[1].name, "B")
    }

    func testRemoveActiveServerSwitchesToFirst() async throws {
        let a = makeServer(urlString: "http://a.test", name: "A", token: "t1", order: 0)
        let b = makeServer(urlString: "http://b.test", name: "B", token: "t2", order: 1)
        try await store.addServer(a)
        try await store.addServer(b)
        // b is active after addServer
        try await store.removeServer(url: b.url)

        let active = try await store.activeServerURL()
        XCTAssertEqual(active, a.url)
    }

    private func makeServer(urlString: String, name: String, token: String, order: Int) -> SavedServer {
        SavedServer(
            url: URL(string: urlString)!,
            name: name,
            token: token,
            username: "user",
            userID: "uid",
            order: order
        )
    }
}

actor InMemoryTokenStore: TokenStore {
    private var tokens: [URL: String] = [:]

    func setToken(_ token: String, for serverURL: URL) async throws {
        tokens[serverURL] = token
    }

    func token(for serverURL: URL) async throws -> String? {
        tokens[serverURL]
    }

    func deleteToken(for serverURL: URL) async throws {
        tokens.removeValue(forKey: serverURL)
    }

    func clear() {
        tokens.removeAll()
    }
}
