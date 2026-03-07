import Foundation
import BlabCore

public struct LiveGlobalEventsService: GlobalEventsService {
    public init() {}

    public func events(server: SavedServer) -> AsyncStream<GlobalEventsOutput> {
        AsyncStream { continuation in
            let ws = ReconnectingWebSocket(
                urlProvider: { Self.wsURL(base: server.url, path: "/api/events", token: server.token) },
                onMessage: { text in
                    guard let data = text.data(using: .utf8) else { return }
                    do {
                        let event = try WebSocketDecoder.decoder.decode(ServerEvent.self, from: data)
                        continuation.yield(.event(event))
                    } catch {
                        // Silently drop unparseable events
                    }
                },
                onConnect: { isReconnect in
                    if isReconnect {
                        continuation.yield(.reconnected)
                    }
                }
            )
            Task { await ws.connect() }
            continuation.onTermination = { _ in
                Task { await ws.disconnect() }
            }
        }
    }

    public static func wsURL(base: URL, path: String, token: String) -> URL {
        var components = URLComponents(url: base, resolvingAgainstBaseURL: false)!
        components.scheme = base.scheme == "https" ? "wss" : "ws"
        components.path = path
        components.queryItems = [URLQueryItem(name: "token", value: token)]
        return components.url!
    }
}
