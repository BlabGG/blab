import Foundation

actor ReconnectingWebSocket {
    private let urlProvider: @Sendable () -> URL
    private let onMessage: @Sendable (String) -> Void
    private let onConnect: @Sendable (_ isReconnect: Bool) -> Void

    private var task: URLSessionWebSocketTask?
    private var destroyed = false
    private var hasConnectedOnce = false
    private var backoff: TimeInterval = 1
    private let maxBackoff: TimeInterval = 30
    private let session: URLSession

    init(
        urlProvider: @escaping @Sendable () -> URL,
        onMessage: @escaping @Sendable (String) -> Void,
        onConnect: @escaping @Sendable (_ isReconnect: Bool) -> Void,
        session: URLSession = .shared
    ) {
        self.urlProvider = urlProvider
        self.onMessage = onMessage
        self.onConnect = onConnect
        self.session = session
    }

    func connect() {
        guard !destroyed else { return }

        let url = urlProvider()
        let wsTask = session.webSocketTask(with: url)
        self.task = wsTask
        wsTask.resume()

        let isReconnect = hasConnectedOnce
        hasConnectedOnce = true
        backoff = 1
        onConnect(isReconnect)

        Task { [weak self] in
            await self?.receiveLoop(wsTask)
        }
        Task { [weak self] in
            await self?.pingLoop(wsTask)
        }
    }

    func disconnect() {
        destroyed = true
        task?.cancel(with: .goingAway, reason: nil)
        task = nil
    }

    // MARK: - Private

    private func receiveLoop(_ wsTask: URLSessionWebSocketTask) async {
        while !destroyed && wsTask === self.task {
            do {
                let message = try await wsTask.receive()
                switch message {
                case .string(let text):
                    onMessage(text)
                case .data(let data):
                    if let text = String(data: data, encoding: .utf8) {
                        onMessage(text)
                    }
                @unknown default:
                    break
                }
            } catch {
                guard !destroyed else { return }
                scheduleReconnect()
                return
            }
        }
    }

    private func pingLoop(_ wsTask: URLSessionWebSocketTask) async {
        while !destroyed && wsTask === self.task {
            try? await Task.sleep(for: .seconds(30))
            guard !destroyed, wsTask === self.task else { return }
            wsTask.sendPing { error in
                if error != nil {
                    wsTask.cancel(with: .goingAway, reason: nil)
                }
            }
        }
    }

    private func scheduleReconnect() {
        guard !destroyed else { return }
        let delay = backoff
        backoff = min(backoff * 2, maxBackoff)
        task?.cancel(with: .goingAway, reason: nil)
        task = nil

        Task { [weak self] in
            try? await Task.sleep(for: .seconds(delay))
            await self?.connect()
        }
    }
}
