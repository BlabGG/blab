import Foundation
import Testing
@testable import BlabNet
@testable import BlabCore

// MARK: - URLProtocol stub

private final class StubURLProtocol: URLProtocol, @unchecked Sendable {
    nonisolated(unsafe) static var handlers: [String: @Sendable (URLRequest) -> (Data, HTTPURLResponse)] = [:]

    static func register(path: String, json: String) {
        handlers[path] = { request in
            let response = HTTPURLResponse(url: request.url!, statusCode: 200, httpVersion: nil, headerFields: nil)!
            return (json.data(using: .utf8)!, response)
        }
    }

    static func registerHandler(path: String, handler: @escaping @Sendable (URLRequest) -> (Data, HTTPURLResponse)) {
        handlers[path] = handler
    }

    static func reset() {
        handlers = [:]
    }

    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }

    override func startLoading() {
        let url = request.url!
        let path = url.path
        let query = url.query.map { "?\($0)" } ?? ""
        let fullPath = path + query

        let handler = Self.handlers.first(where: { fullPath.contains($0.key) || path.hasSuffix($0.key) })?.value

        if let handler {
            let (data, response) = handler(request)
            client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
            client?.urlProtocol(self, didLoad: data)
        } else {
            let response = HTTPURLResponse(url: url, statusCode: 404, httpVersion: nil, headerFields: nil)!
            client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
            client?.urlProtocol(self, didLoad: "not found: \(path)".data(using: .utf8)!)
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

private func requestBodyData(_ request: URLRequest) -> Data {
    if let body = request.httpBody {
        return body
    }
    guard let stream = request.httpBodyStream else {
        return Data()
    }
    stream.open()
    defer { stream.close() }
    var data = Data()
    var buffer = [UInt8](repeating: 0, count: 1024)
    while stream.hasBytesAvailable {
        let count = stream.read(&buffer, maxLength: buffer.count)
        if count <= 0 {
            break
        }
        data.append(buffer, count: count)
    }
    return data
}

private let stubDate = "2024-01-01T00:00:00Z"

// MARK: - Tests

@Suite("BlabAPI", .serialized)
struct BlabAPITests {
    init() {
        StubURLProtocol.reset()
    }

    @Test("bootstrap assembles ServerBootstrap from all endpoints")
    func bootstrapAssembly() async throws {
        StubURLProtocol.register(
            path: "/api/auth/me",
            json: #"{"id":"u1","username":"dan","createdAt":"\#(stubDate)","roles":[{"id":"role_everyone","name":"@everyone","color":"","icon":"","position":0}]}"#
        )
        StubURLProtocol.register(
            path: "/api/rooms",
            json: #"[{"id":"r1","name":"general","type":"text","position":0,"createdAt":"\#(stubDate)"}]"#
        )
        StubURLProtocol.register(path: "/api/categories", json: "[]")
        StubURLProtocol.register(path: "/api/conversations", json: "[]")
        StubURLProtocol.register(path: "/api/read-positions", json: "[]")
        StubURLProtocol.register(path: "/api/mention-counts", json: "{}")
        StubURLProtocol.register(
            path: "/api/server-settings",
            json: #"{"serverName":"Test","systemChannelId":"r1"}"#
        )
        StubURLProtocol.register(
            path: "/api/users",
            json: #"[{"id":"u1","username":"dan","createdAt":"\#(stubDate)"}]"#
        )
        StubURLProtocol.register(
            path: "/api/roles",
            json: #"[{"id":"role_everyone","name":"@everyone","color":"","icon":"","position":0,"displaySeparately":false,"mentionable":false,"isSystem":true,"isEveryone":true,"permissions":{"manageChannels":false,"manageServerSettings":false,"manageRoles":false,"manageMessages":false,"manageEmojis":false},"createdAt":"\#(stubDate)"}]"#
        )
        StubURLProtocol.register(
            path: "/api/emojis",
            json: #"[{"id":"emoji_wave","name":"wave","imageUrl":"/emoji/wave.png","createdAt":"\#(stubDate)"}]"#
        )

        let client = APIClient(
            baseURL: URL(string: "http://localhost:8080")!,
            token: "test-token",
            session: makeSession()
        )
        let api = BlabAPI(client: client)
        let bootstrap = try await api.bootstrap()

        #expect(bootstrap.user.id == "u1")
        #expect(bootstrap.user.username == "dan")
        #expect(bootstrap.user.roles.map(\.id) == ["role_everyone"])
        #expect(bootstrap.rooms.count == 1)
        #expect(bootstrap.rooms[0].name == "general")
        #expect(bootstrap.categories.isEmpty)
        #expect(bootstrap.conversations.isEmpty)
        #expect(bootstrap.readPositions.isEmpty)
        #expect(bootstrap.mentionCounts.isEmpty)
        #expect(bootstrap.serverSettings.serverName == "Test")
        #expect(bootstrap.users.count == 1)
        #expect(bootstrap.roles.count == 1)
        #expect(bootstrap.roles[0].name == "@everyone")
        #expect(bootstrap.emojis.count == 1)
        #expect(bootstrap.emojis[0].name == "wave")
    }

    @Test("listMessages sends before query param when provided")
    func listMessagesBeforeParam() async throws {
        StubURLProtocol.registerHandler(path: "/api/rooms/r1/messages") { request in
            let url = request.url!
            let query = url.query ?? ""
            let hasBefore = query.contains("before=msg_42")
            let json = hasBefore
                ? #"[{"id":"msg_41","roomId":"r1","userId":"u1","username":"dan","content":"older","createdAt":"\#(stubDate)","mentions":[],"reactions":[]}]"#
                : #"[{"id":"msg_50","roomId":"r1","userId":"u1","username":"dan","content":"latest","createdAt":"\#(stubDate)","mentions":[],"reactions":[]}]"#
            let response = HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil)!
            return (json.data(using: .utf8)!, response)
        }

        let client = APIClient(
            baseURL: URL(string: "http://localhost:8080")!,
            token: "test-token",
            session: makeSession()
        )
        let api = BlabAPI(client: client)

        let withBefore = try await api.listMessages(roomID: "r1", before: "msg_42")
        #expect(withBefore[0].id == "msg_41")
        #expect(withBefore[0].content == "older")

        let withoutBefore = try await api.listMessages(roomID: "r1")
        #expect(withoutBefore[0].id == "msg_50")
        #expect(withoutBefore[0].content == "latest")
    }

    @Test("sendMessage sends attachments as multipart form data")
    func sendMessageWithAttachments() async throws {
        StubURLProtocol.registerHandler(path: "/api/rooms/r1/messages") { request in
            #expect(request.httpMethod == "POST")
            #expect(request.value(forHTTPHeaderField: "Content-Type")?.contains("multipart/form-data") == true)

            let body = String(data: requestBodyData(request), encoding: .utf8) ?? ""
            #expect(body.contains(#"name="content""#))
            #expect(body.contains("hello"))
            #expect(body.contains(#"name="attachments"; filename="photo.png""#))
            #expect(body.contains("Content-Type: image/png"))

            let json = #"{"id":"msg_1","roomId":"r1","userId":"u1","username":"dan","content":"hello","createdAt":"\#(stubDate)","attachments":[{"id":"att_1","messageId":"msg_1","fileName":"photo.png","contentType":"image/png","sizeBytes":4,"kind":"image","url":"/api/files/message-attachments/r1/photo.png","createdAt":"\#(stubDate)"}]}"#
            let response = HTTPURLResponse(url: request.url!, statusCode: 200, httpVersion: nil, headerFields: nil)!
            return (json.data(using: .utf8)!, response)
        }

        let client = APIClient(
            baseURL: URL(string: "http://localhost:8080")!,
            token: "test-token",
            session: makeSession()
        )
        let api = BlabAPI(client: client)

        let message = try await api.sendMessage(
            "hello",
            attachments: [MessageAttachmentUpload(data: Data("data".utf8), filename: "photo.png", mimeType: "image/png")],
            to: "r1"
        )

        #expect(message.attachments.count == 1)
        #expect(message.attachments[0].fileName == "photo.png")
        #expect(message.attachments[0].kind == .image)
    }

    @Test("deleteMessage sends DELETE request")
    func deleteMessage() async throws {
        StubURLProtocol.registerHandler(path: "/api/rooms/r1/messages/msg_1") { request in
            #expect(request.httpMethod == "DELETE")
            let response = HTTPURLResponse(url: request.url!, statusCode: 204, httpVersion: nil, headerFields: nil)!
            return (Data(), response)
        }

        let client = APIClient(
            baseURL: URL(string: "http://localhost:8080")!,
            token: "test-token",
            session: makeSession()
        )
        let api = BlabAPI(client: client)

        try await api.deleteMessage(messageID: "msg_1", roomID: "r1")
    }

    @Test("findOrCreateConversation posts member ids")
    func findOrCreateConversation() async throws {
        StubURLProtocol.registerHandler(path: "/api/conversations") { request in
            #expect(request.httpMethod == "POST")
            let body = String(data: requestBodyData(request), encoding: .utf8) ?? ""
            #expect(body.contains(#""memberIds":["u1","u2"]"#))
            let json = #"{"room":{"id":"dm1","name":"u2","type":"dm","position":0,"createdAt":"\#(stubDate)"},"members":[{"id":"u1","username":"dan","createdAt":"\#(stubDate)"},{"id":"u2","username":"alex","createdAt":"\#(stubDate)"}],"created":true}"#
            let response = HTTPURLResponse(url: request.url!, statusCode: 200, httpVersion: nil, headerFields: nil)!
            return (json.data(using: .utf8)!, response)
        }

        let client = APIClient(
            baseURL: URL(string: "http://localhost:8080")!,
            token: "test-token",
            session: makeSession()
        )
        let api = BlabAPI(client: client)

        let conversation = try await api.findOrCreateConversation(memberIDs: ["u1", "u2"])
        #expect(conversation.room.id == "dm1")
        #expect(conversation.members.map(\.username) == ["dan", "alex"])
    }

    @Test("addConversationMembers posts selected ids")
    func addConversationMembers() async throws {
        StubURLProtocol.registerHandler(path: "/api/conversations/dm1/members") { request in
            #expect(request.httpMethod == "POST")
            let body = String(data: requestBodyData(request), encoding: .utf8) ?? ""
            #expect(body.contains(#""userIds":["u3"]"#))
            let json = #"{"room":{"id":"dm1","name":"u2","type":"dm","position":0,"createdAt":"\#(stubDate)"},"members":[{"id":"u1","username":"dan","createdAt":"\#(stubDate)"},{"id":"u2","username":"alex","createdAt":"\#(stubDate)"},{"id":"u3","username":"sam","createdAt":"\#(stubDate)"}]}"#
            let response = HTTPURLResponse(url: request.url!, statusCode: 200, httpVersion: nil, headerFields: nil)!
            return (json.data(using: .utf8)!, response)
        }

        let client = APIClient(
            baseURL: URL(string: "http://localhost:8080")!,
            token: "test-token",
            session: makeSession()
        )
        let api = BlabAPI(client: client)

        let conversation = try await api.addConversationMembers(roomID: "dm1", userIDs: ["u3"])
        #expect(conversation.members.map(\.username) == ["dan", "alex", "sam"])
    }

    @Test("registerAPNSDeviceToken posts token payload")
    func registerAPNSDeviceToken() async throws {
        StubURLProtocol.registerHandler(path: "/api/push/apns-token") { request in
            #expect(request.httpMethod == "POST")
            let body = String(data: requestBodyData(request), encoding: .utf8) ?? ""
            #expect(body.contains(#""token":"abc123""#))
            #expect(body.contains(#""environment":"sandbox""#))
            let response = HTTPURLResponse(url: request.url!, statusCode: 204, httpVersion: nil, headerFields: nil)!
            return (Data(), response)
        }

        let client = APIClient(
            baseURL: URL(string: "http://localhost:8080")!,
            token: "test-token",
            session: makeSession()
        )
        let api = BlabAPI(client: client)

        try await api.registerAPNSDeviceToken("abc123", environment: "sandbox")
    }

    @Test("server admin endpoints send expected requests")
    func serverAdminEndpoints() async throws {
        StubURLProtocol.registerHandler(path: "/api/server-settings") { request in
            #expect(request.httpMethod == "PATCH")
            let body = String(data: requestBodyData(request), encoding: .utf8) ?? ""
            #expect(body.contains(#""serverName":"Blab Admin""#))
            #expect(body.contains(#""systemChannelId":"r2""#))
            let json = #"{"serverName":"Blab Admin","systemChannelId":"r2"}"#
            let response = HTTPURLResponse(url: request.url!, statusCode: 200, httpVersion: nil, headerFields: nil)!
            return (json.data(using: .utf8)!, response)
        }
        StubURLProtocol.registerHandler(path: "/api/categories/order") { request in
            #expect(request.httpMethod == "PUT")
            let body = String(data: requestBodyData(request), encoding: .utf8) ?? ""
            #expect(body.contains(#""categoryIDs":["cat_a","cat_b"]"#))
            let response = HTTPURLResponse(url: request.url!, statusCode: 204, httpVersion: nil, headerFields: nil)!
            return (Data(), response)
        }
        StubURLProtocol.registerHandler(path: "/api/rooms") { request in
            #expect(request.httpMethod == "POST")
            let body = String(data: requestBodyData(request), encoding: .utf8) ?? ""
            #expect(body.contains(#""name":"ios""#))
            #expect(body.contains(#""type":"text""#))
            #expect(body.contains(#""categoryId":"cat_a""#))
            let json = #"{"id":"r2","name":"ios","type":"text","position":1,"categoryId":"cat_a","createdAt":"\#(stubDate)"}"#
            let response = HTTPURLResponse(url: request.url!, statusCode: 201, httpVersion: nil, headerFields: nil)!
            return (json.data(using: .utf8)!, response)
        }

        let client = APIClient(
            baseURL: URL(string: "http://localhost:8080")!,
            token: "test-token",
            session: makeSession()
        )
        let api = BlabAPI(client: client)

        let settings = try await api.updateServerSettings(serverName: "Blab Admin", systemChannelID: "r2")
        try await api.reorderCategories(categoryIDs: ["cat_a", "cat_b"])
        let room = try await api.createRoom(name: "ios", type: .text, categoryID: "cat_a")

        #expect(settings.serverName == "Blab Admin")
        #expect(room.id == "r2")
        #expect(room.categoryID == "cat_a")
    }

    @Test("role admin endpoints send expected requests")
    func roleAdminEndpoints() async throws {
        StubURLProtocol.registerHandler(path: "/api/roles") { request in
            let path = request.url!.path
            let method = request.httpMethod ?? ""
            let body = String(data: requestBodyData(request), encoding: .utf8) ?? ""
            let response: HTTPURLResponse
            let data: Data

            switch (method, path) {
            case ("POST", "/api/roles"):
                #expect(body.contains(#""name":"Mods""#))
                #expect(body.contains(##""color":"#22c55e""##))
                #expect(body.contains(#""manageMessages":true"#))
                response = HTTPURLResponse(url: request.url!, statusCode: 201, httpVersion: nil, headerFields: nil)!
                data = ##"{"id":"role_mods","name":"Mods","color":"#22c55e","icon":"M","position":2,"displaySeparately":true,"mentionable":true,"isSystem":false,"isEveryone":false,"permissions":{"manageChannels":false,"manageServerSettings":false,"manageRoles":false,"manageMessages":true,"manageEmojis":false},"createdAt":"\##(stubDate)"}"##.data(using: .utf8)!
            case ("PATCH", "/api/roles/role_mods"):
                #expect(body.contains(#""name":"Moderators""#))
                #expect(body.contains(#""mentionable":false"#))
                response = HTTPURLResponse(url: request.url!, statusCode: 200, httpVersion: nil, headerFields: nil)!
                data = ##"{"id":"role_mods","name":"Moderators","color":"#3b82f6","icon":"*","position":2,"displaySeparately":false,"mentionable":false,"isSystem":false,"isEveryone":false,"permissions":{"manageChannels":true,"manageServerSettings":false,"manageRoles":false,"manageMessages":true,"manageEmojis":false},"createdAt":"\##(stubDate)"}"##.data(using: .utf8)!
            case ("PUT", "/api/roles/order"):
                #expect(body.contains(#""roleIds":["role_everyone","role_mods"]"#))
                response = HTTPURLResponse(url: request.url!, statusCode: 204, httpVersion: nil, headerFields: nil)!
                data = Data()
            case ("GET", "/api/roles/role_mods/members"):
                response = HTTPURLResponse(url: request.url!, statusCode: 200, httpVersion: nil, headerFields: nil)!
                data = #"["user_2"]"#.data(using: .utf8)!
            case ("POST", "/api/roles/role_mods/members"):
                #expect(body.contains(#""userId":"user_3""#))
                response = HTTPURLResponse(url: request.url!, statusCode: 204, httpVersion: nil, headerFields: nil)!
                data = Data()
            case ("DELETE", "/api/roles/role_mods/members/user_3"), ("DELETE", "/api/roles/role_mods"):
                response = HTTPURLResponse(url: request.url!, statusCode: 204, httpVersion: nil, headerFields: nil)!
                data = Data()
            default:
                response = HTTPURLResponse(url: request.url!, statusCode: 404, httpVersion: nil, headerFields: nil)!
                data = "unexpected role request: \(method) \(path)".data(using: .utf8)!
            }
            return (data, response)
        }

        let client = APIClient(
            baseURL: URL(string: "http://localhost:8080")!,
            token: "test-token",
            session: makeSession()
        )
        let api = BlabAPI(client: client)

        let created = try await api.createRole(RoleMutation(
            name: "Mods",
            color: "#22c55e",
            icon: "M",
            position: 2,
            displaySeparately: true,
            mentionable: true,
            permissions: RolePermissions(manageMessages: true)
        ))
        let updated = try await api.updateRole(roleID: created.id, mutation: RoleMutation(
            name: "Moderators",
            color: "#3b82f6",
            icon: "*",
            position: 2,
            permissions: RolePermissions(manageChannels: true, manageMessages: true)
        ))
        try await api.reorderRoles(roleIDs: ["role_everyone", "role_mods"])
        let members = try await api.listRoleMembers(roleID: "role_mods")
        try await api.addRoleMember(roleID: "role_mods", userID: "user_3")
        try await api.removeRoleMember(roleID: "role_mods", userID: "user_3")
        try await api.deleteRole(roleID: "role_mods")

        #expect(created.id == "role_mods")
        #expect(updated.name == "Moderators")
        #expect(updated.permissions.manageChannels)
        #expect(members == ["user_2"])
    }

    @Test("server banner upload posts multipart data and decodes banner URL")
    func serverBannerUpload() async throws {
        StubURLProtocol.registerHandler(path: "/api/server-settings/banner") { request in
            #expect(request.httpMethod == "POST")
            #expect(request.value(forHTTPHeaderField: "Content-Type")?.contains("multipart/form-data") == true)
            let body = String(data: requestBodyData(request), encoding: .utf8) ?? ""
            #expect(body.contains(#"name="banner"; filename="banner.gif""#))
            #expect(body.contains("Content-Type: image/gif"))
            let json = #"{"serverName":"Blab","systemChannelId":"","serverBannerUrl":"/api/files/server-banners/banner.gif"}"#
            let response = HTTPURLResponse(url: request.url!, statusCode: 200, httpVersion: nil, headerFields: nil)!
            return (json.data(using: .utf8)!, response)
        }

        let client = APIClient(
            baseURL: URL(string: "http://localhost:8080")!,
            token: "test-token",
            session: makeSession()
        )
        let api = BlabAPI(client: client)

        let settings = try await api.uploadServerBanner(
            data: Data([0x47, 0x49, 0x46]),
            filename: "banner.gif",
            mimeType: "image/gif"
        )

        #expect(settings.serverBannerURL?.path == "/api/files/server-banners/banner.gif")
    }

    @Test("emoji admin endpoints send expected requests")
    func emojiAdminEndpoints() async throws {
        StubURLProtocol.registerHandler(path: "/api/emojis") { request in
            let path = request.url!.path
            let method = request.httpMethod ?? ""
            let response: HTTPURLResponse
            let data: Data

            switch (method, path) {
            case ("POST", "/api/emojis"):
                #expect(request.value(forHTTPHeaderField: "Content-Type")?.contains("multipart/form-data") == true)
                let body = String(decoding: requestBodyData(request), as: UTF8.self)
                #expect(body.contains(#"name="name""#))
                #expect(body.contains("party_parrot"))
                #expect(body.contains(#"name="emoji"; filename="party.png""#))
                #expect(body.contains("Content-Type: image/png"))
                response = HTTPURLResponse(url: request.url!, statusCode: 201, httpVersion: nil, headerFields: nil)!
                data = #"{"id":"emoji_party","name":"party_parrot","imageUrl":"/api/files/emojis/party/64.png","createdAt":"\#(stubDate)"}"#.data(using: .utf8)!
            case ("DELETE", "/api/emojis/emoji_party"):
                response = HTTPURLResponse(url: request.url!, statusCode: 204, httpVersion: nil, headerFields: nil)!
                data = Data()
            default:
                response = HTTPURLResponse(url: request.url!, statusCode: 404, httpVersion: nil, headerFields: nil)!
                data = "unexpected emoji request: \(method) \(path)".data(using: .utf8)!
            }
            return (data, response)
        }

        let client = APIClient(
            baseURL: URL(string: "http://localhost:8080")!,
            token: "test-token",
            session: makeSession()
        )
        let api = BlabAPI(client: client)

        let created = try await api.uploadEmoji(
            name: "party_parrot",
            data: Data([0x89, 0x50, 0x4E, 0x47]),
            filename: "party.png",
            mimeType: "image/png"
        )
        try await api.deleteEmoji(emojiID: created.id)

        #expect(created.id == "emoji_party")
        #expect(created.imageUrl == "/api/files/emojis/party/64.png")
    }
}
