import Foundation
import BlabCore

public struct LiveRoomEventsService: RoomEventsService {
    public init() {}

    public func events(server: SavedServer, roomID: String) -> AsyncStream<RoomEventsOutput> {
        AsyncStream { continuation in
            let ws = ReconnectingWebSocket(
                urlProvider: { LiveGlobalEventsService.wsURL(base: server.url, path: "/api/rooms/\(roomID)/ws", token: server.token) },
                onMessage: { text in
                    guard let data = text.data(using: .utf8) else { return }
                    do {
                        let event = try WebSocketDecoder.decoder.decode(RoomEvent.self, from: data)
                        continuation.yield(.event(event))
                    } catch {
                        // Silently drop unparseable events
                    }
                },
                onConnect: { _ in }
            )
            Task { await ws.connect() }
            continuation.onTermination = { _ in
                Task { await ws.disconnect() }
            }
        }
    }
}
