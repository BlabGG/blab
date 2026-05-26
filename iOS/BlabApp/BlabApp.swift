import SwiftUI
import Sentry
import CoreText
import OSLog
import UserNotifications
import UIKit
import BlabCore
import BlabFeatures
import BlabNet

@main
struct BlabApp: App {
    @UIApplicationDelegateAdaptor(BlabAppDelegate.self) private var appDelegate
    @State private var model: AppModel
    @Environment(\.scenePhase) private var scenePhase

    init() {
        if BlabLaunchConfiguration.usesScreenshotMode {
            UIView.setAnimationsEnabled(false)
        }
        #if targetEnvironment(simulator)
        // The iOS 26 simulator runtime is missing AppleColorEmoji.ttc.
        // Register the host Mac's copy so emoji render correctly.
        let hostEmojiFont = "/System/Library/Fonts/Apple Color Emoji.ttc" as CFString
        let fontURL = CFURLCreateWithFileSystemPath(nil, hostEmojiFont, .cfurlposixPathStyle, false)
        if let fontURL { CTFontManagerRegisterFontsForURL(fontURL, .process, nil) }
        #endif
        let environment = AppEnvironment.load()
        let dependencies: AppDependencies
        if let screenshotServer = BlabLaunchConfiguration.screenshotServer {
            dependencies = AppDependencies(
                environment: environment,
                sessionStore: InMemorySessionStore(servers: [screenshotServer]),
                serverService: LiveServerService(
                    instrumentation: BlabSentry.networkInstrumentation(environment: environment)
                ),
                authService: LiveAuthService(),
                globalEventsService: LiveGlobalEventsService(),
                roomEventsService: LiveRoomEventsService(),
                appBadgeService: ScreenshotAppBadgeService(),
                errorReporter: BlabAppErrorReporter(environment: environment)
            )
        } else if BlabLaunchConfiguration.usesEmptyScreenshotServerList {
            dependencies = AppDependencies(
                environment: environment,
                sessionStore: InMemorySessionStore(servers: []),
                serverService: LiveServerService(
                    instrumentation: BlabSentry.networkInstrumentation(environment: environment)
                ),
                authService: LiveAuthService(),
                globalEventsService: LiveGlobalEventsService(),
                roomEventsService: LiveRoomEventsService(),
                appBadgeService: ScreenshotAppBadgeService(),
                errorReporter: BlabAppErrorReporter(environment: environment)
            )
        } else if BlabLaunchConfiguration.usesUnreadUITestFixture {
            dependencies = .unreadUITestScaffold(environment: environment)
        } else if BlabLaunchConfiguration.usesUITestFixture {
            dependencies = .localScaffold(environment: environment)
        } else {
            dependencies = AppDependencies(
                environment: environment,
                sessionStore: LiveSessionStore(bundleIdentifier: environment.bundleIdentifier),
                serverService: LiveServerService(
                    instrumentation: BlabSentry.networkInstrumentation(environment: environment)
                ),
                authService: LiveAuthService(),
                globalEventsService: LiveGlobalEventsService(),
                roomEventsService: LiveRoomEventsService(),
                errorReporter: BlabAppErrorReporter(environment: environment)
            )
        }
        _model = State(initialValue: AppModel(dependencies: dependencies))
    }

    var body: some Scene {
        WindowGroup {
            AppRootView(model: model)
                .preferredColorScheme(BlabLaunchConfiguration.forcedColorScheme)
                .task {
                    appDelegate.model = model
                    await appDelegate.requestRemoteNotifications()
                }
                .onOpenURL { url in
                    Task { await model.handleDeepLink(url) }
                }
        }
        .onChange(of: scenePhase) { _, newPhase in
            model.handleScenePhase(newPhase)
        }
    }
}

private struct ScreenshotAppBadgeService: AppBadgeService {
    func setBadgeCount(_ count: Int) async throws {}
}

final class BlabAppDelegate: NSObject, UIApplicationDelegate, @preconcurrency UNUserNotificationCenterDelegate {
    private let logger = Logger(subsystem: "gg.blab.app", category: "app-lifecycle")

    private struct NotificationTapPayload: Sendable {
        let url: String?
        let roomID: String?
        let serverURL: String?

        init(userInfo: [AnyHashable: Any]) {
            url = userInfo["url"] as? String
            roomID = (userInfo["roomId"] as? String) ?? (userInfo["roomID"] as? String)
            serverURL = (userInfo["serverUrl"] as? String) ?? (userInfo["serverURL"] as? String)
        }
    }

    @MainActor
    weak var model: AppModel? {
        didSet {
            deliverPendingNotification()
        }
    }
    @MainActor
    private var pendingNotificationPayload: NotificationTapPayload?

    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
        BlabSentry.start(environment: AppEnvironment.load())
        UNUserNotificationCenter.current().delegate = self
        return true
    }

    func applicationWillTerminate(_ application: UIApplication) {
        leaveVoiceBeforeTermination(application)
    }

    func application(
        _ application: UIApplication,
        didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data
    ) {
        let token = deviceToken.map { String(format: "%02x", $0) }.joined()
        Task { @MainActor [weak self] in
            self?.model?.setAPNSDeviceToken(token, environment: Self.apnsEnvironment)
        }
    }

    func application(
        _ application: UIApplication,
        didFailToRegisterForRemoteNotificationsWithError error: Error
    ) {
        logger.error("Remote notification registration failed: \(error.localizedDescription, privacy: .public)")
    }

    @MainActor
    func requestRemoteNotifications() async {
        guard !BlabLaunchConfiguration.usesUITestFixture,
              !BlabLaunchConfiguration.usesScreenshotMode
        else { return }
        let center = UNUserNotificationCenter.current()
        do {
            let granted = try await center.requestAuthorization(options: [.alert, .sound, .badge])
            guard granted else { return }
            UIApplication.shared.registerForRemoteNotifications()
        } catch {
            logger.error("Remote notification authorization failed: \(error.localizedDescription, privacy: .public)")
            return
        }
    }

    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification,
        withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
    ) {
        completionHandler([.banner, .sound, .badge])
    }

    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        didReceive response: UNNotificationResponse,
        withCompletionHandler completionHandler: @escaping () -> Void
    ) {
        let payload = NotificationTapPayload(userInfo: response.notification.request.content.userInfo)
        Task { @MainActor [weak self] in
            self?.handleNotificationPayload(payload)
        }
        completionHandler()
    }

    @MainActor
    private func handleNotificationPayload(_ payload: NotificationTapPayload) {
        guard let model else {
            pendingNotificationPayload = payload
            return
        }
        Task {
            await model.handleNotification(
                roomID: payload.roomID,
                serverURL: payload.serverURL,
                urlString: payload.url
            )
        }
    }

    @MainActor
    private func deliverPendingNotification() {
        guard let model, let payload = pendingNotificationPayload else { return }
        pendingNotificationPayload = nil
        Task {
            await model.handleNotification(
                roomID: payload.roomID,
                serverURL: payload.serverURL,
                urlString: payload.url
            )
        }
    }

    private func leaveVoiceBeforeTermination(_ application: UIApplication) {
        let backgroundTask = application.beginBackgroundTask(withName: "Leave voice channel before termination")
        Task { @MainActor [weak self] in
            await self?.model?.leaveVoiceForAppTermination()
            application.endBackgroundTask(backgroundTask)
        }
    }

    private static var apnsEnvironment: String {
        #if DEBUG
        "sandbox"
        #else
        "production"
        #endif
    }
}

private enum BlabLaunchConfiguration {
    static var usesScreenshotMode: Bool {
        ProcessInfo.processInfo.environment["BLAB_IOS_SCREENSHOT_MODE"] == "1"
    }

    static var usesEmptyScreenshotServerList: Bool {
        usesScreenshotMode &&
            ProcessInfo.processInfo.environment["BLAB_IOS_SCREENSHOT_EMPTY_SERVER_LIST"] == "1"
    }

    static var screenshotServer: SavedServer? {
        guard usesScreenshotMode, !usesEmptyScreenshotServerList else { return nil }
        let environment = ProcessInfo.processInfo.environment
        guard
            let rawURL = environment["BLAB_IOS_SCREENSHOT_SERVER_URL"],
            let url = URL(string: rawURL),
            let token = environment["BLAB_IOS_SCREENSHOT_TOKEN"],
            let username = environment["BLAB_IOS_SCREENSHOT_USERNAME"],
            let userID = environment["BLAB_IOS_SCREENSHOT_USER_ID"]
        else {
            return nil
        }

        return SavedServer(
            url: url,
            name: environment["BLAB_IOS_SCREENSHOT_SERVER_NAME"] ?? "Blab",
            token: token,
            username: username,
            userID: userID,
            avatarURL: URL(string: environment["BLAB_IOS_SCREENSHOT_AVATAR_URL"] ?? ""),
            serverIconURL: URL(string: environment["BLAB_IOS_SCREENSHOT_SERVER_ICON_URL"] ?? ""),
            order: 0
        )
    }

    static var forcedColorScheme: ColorScheme? {
        switch ProcessInfo.processInfo.environment["BLAB_FORCE_COLOR_SCHEME"]?.lowercased() {
        case "light":
            .light
        case "dark":
            .dark
        default:
            nil
        }
    }

    static var usesUnreadUITestFixture: Bool {
        ProcessInfo.processInfo.environment["BLAB_UI_TEST_UNREAD_FIXTURE"] == "1"
    }

    static var usesUITestFixture: Bool {
        !usesScreenshotMode && (
            usesUnreadUITestFixture ||
            ProcessInfo.processInfo.environment["BLAB_UI_TEST_FIXTURE"] == "1" ||
            isRunningUnderXCTest
        )
    }

    private static var isRunningUnderXCTest: Bool {
        ProcessInfo.processInfo.environment["XCTestConfigurationFilePath"] != nil ||
            ProcessInfo.processInfo.environment["XCTestBundlePath"] != nil
    }
}

private enum BlabSentry {
    static func networkInstrumentation(environment: AppEnvironment) -> APIClientInstrumentation {
        let osLog = APIClientInstrumentation.osLog
        let sendsToSentry = shouldSendLogs(environment: environment)
        return APIClientInstrumentation(
            requestStarted: { metrics in
                osLog.requestStarted(metrics)
                guard sendsToSentry else { return }
                SentrySDK.logger.info(
                    "HTTP request started",
                    attributes: attributes(for: metrics)
                )
            },
            requestFinished: { metrics in
                osLog.requestFinished(metrics)
                guard sendsToSentry else { return }
                SentrySDK.logger.info(
                    "HTTP request finished",
                    attributes: attributes(for: metrics)
                )
            },
            requestFailed: { metrics, error in
                osLog.requestFailed(metrics, error)
                guard sendsToSentry else { return }
                var attributes = attributes(for: metrics)
                attributes["blab.error"] = error.diagnosticSummary
                SentrySDK.logger.error(
                    "HTTP request failed",
                    attributes: attributes
                )
            }
        )
    }

    static func start(environment: AppEnvironment) {
        guard !BlabLaunchConfiguration.usesUITestFixture,
              !BlabLaunchConfiguration.usesScreenshotMode
        else { return }
        guard let dsn = environment.sentryDSN else { return }

        SentrySDK.start { options in
            options.dsn = dsn
            options.environment = environment.environmentName
            options.sendDefaultPii = false
            options.tracesSampleRate = 0.2
            options.configureProfiling = {
                $0.sessionSampleRate = 0.1
                $0.lifecycle = .trace
            }
            options.experimental.enableLogs = true
        }
        SentrySDK.logger.info(
            "Blab iOS app launched",
            attributes: [
                "blab.app_name": environment.appName,
                "blab.environment": environment.environmentName,
                "blab.bundle_identifier": environment.bundleIdentifier,
            ]
        )
    }

    static func shouldSendLogs(environment: AppEnvironment) -> Bool {
        !BlabLaunchConfiguration.usesUITestFixture &&
            !BlabLaunchConfiguration.usesScreenshotMode &&
            environment.sentryDSN != nil
    }

    private static func attributes(for metrics: APIRequestMetrics) -> [String: Any] {
        var attributes: [String: Any] = [
            "blab.request_id": metrics.id.uuidString,
            "http.request.method": metrics.method.rawValue,
            "url.full": metrics.redactedURL,
            "url.path": metrics.path,
        ]
        if let statusCode = metrics.statusCode {
            attributes["http.response.status_code"] = statusCode
        }
        if let responseBytes = metrics.responseBytes {
            attributes["http.response.body.size"] = responseBytes
        }
        if let durationMilliseconds = metrics.durationMilliseconds {
            attributes["blab.duration_ms"] = durationMilliseconds
        }
        return attributes
    }
}

private struct BlabAppErrorReporter: AppErrorReporting {
    private let osLogReporter = OSLogAppErrorReporter()
    private let sentryReporter: SentryAppErrorReporter?

    init(environment: AppEnvironment) {
        sentryReporter = BlabSentry.shouldSendLogs(environment: environment) ? SentryAppErrorReporter() : nil
    }

    func record(_ event: AppErrorEvent) {
        osLogReporter.record(event)
        sentryReporter?.record(event)
    }
}

private struct SentryAppErrorReporter: AppErrorReporting {
    func record(_ event: AppErrorEvent) {
        SentrySDK.logger.error(
            "App error",
            attributes: [
                "blab.area": event.area,
                "blab.action": event.action,
                "blab.message": event.message,
                "blab.api_diagnostic_summary": event.apiDiagnosticSummary ?? "",
            ]
        )
        SentrySDK.capture(message: "App error \(event.area).\(event.action): \(event.message)")
    }
}
