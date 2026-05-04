import Foundation
import BlabCore

actor ServerMetadataStore {
    private let fileURL: URL

    init(directory: URL) {
        self.fileURL = directory.appendingPathComponent("servers.json")
    }

    init(bundleIdentifier: String) {
        let appSupport = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first!
        let directory = appSupport.appendingPathComponent(bundleIdentifier)
        self.fileURL = directory.appendingPathComponent("servers.json")
    }

    func load() throws -> Persisted {
        guard FileManager.default.fileExists(atPath: fileURL.path) else {
            return Persisted(servers: [], activeServerURL: nil)
        }
        let data = try Data(contentsOf: fileURL)
        return try JSONDecoder().decode(Persisted.self, from: data)
    }

    func save(_ persisted: Persisted) throws {
        let directory = fileURL.deletingLastPathComponent()
        if !FileManager.default.fileExists(atPath: directory.path) {
            try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        }
        let data = try JSONEncoder().encode(persisted)
        try data.write(to: fileURL, options: .atomic)
    }
}

extension ServerMetadataStore {
    struct ServerMetadata: Codable, Sendable {
        var url: URL
        var name: String
        var username: String
        var userID: String
        var avatarURL: URL?
        var serverIconURL: URL?
        var order: Int
    }

    struct Persisted: Codable, Sendable {
        var servers: [ServerMetadata]
        var activeServerURL: URL?
    }
}
