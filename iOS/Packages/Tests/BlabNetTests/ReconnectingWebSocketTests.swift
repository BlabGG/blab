import XCTest
@testable import BlabNet
import BlabCore

final class ReconnectingWebSocketTests: XCTestCase {

    func testWSURLConstructionHTTP() {
        let base = URL(string: "http://localhost:8080")!
        let url = LiveGlobalEventsService.wsURL(base: base, path: "/api/events", token: "tok123")
        XCTAssertEqual(url.scheme, "ws")
        XCTAssertEqual(url.path, "/api/events")
        XCTAssertTrue(url.absoluteString.contains("token=tok123"))
    }

    func testWSURLConstructionHTTPS() {
        let base = URL(string: "https://example.com")!
        let url = LiveGlobalEventsService.wsURL(base: base, path: "/api/events", token: "tok456")
        XCTAssertEqual(url.scheme, "wss")
        XCTAssertEqual(url.host, "example.com")
        XCTAssertTrue(url.absoluteString.contains("token=tok456"))
    }

    func testWSURLTokenEncoding() {
        let base = URL(string: "http://localhost:8080")!
        let url = LiveGlobalEventsService.wsURL(base: base, path: "/api/rooms/r1/ws", token: "abc+def=")
        XCTAssertTrue(url.absoluteString.contains("token="))
        XCTAssertEqual(url.path, "/api/rooms/r1/ws")
    }

    func testWSURLPreservesPort() {
        let base = URL(string: "http://192.168.1.1:3000")!
        let url = LiveGlobalEventsService.wsURL(base: base, path: "/api/events", token: "t")
        XCTAssertEqual(url.port, 3000)
        XCTAssertEqual(url.scheme, "ws")
    }
}
