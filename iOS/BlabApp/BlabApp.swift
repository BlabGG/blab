import SwiftUI
import CoreText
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
        #if targetEnvironment(simulator)
        // The iOS 26 simulator runtime is missing AppleColorEmoji.ttc.
        // Register the host Mac's copy so emoji render correctly.
        let hostEmojiFont = "/System/Library/Fonts/Apple Color Emoji.ttc" as CFString
        let fontURL = CFURLCreateWithFileSystemPath(nil, hostEmojiFont, .cfurlposixPathStyle, false)
        if let fontURL { CTFontManagerRegisterFontsForURL(fontURL, .process, nil) }
        #endif
        let environment = AppEnvironment.load()
        let dependencies: AppDependencies
        if ProcessInfo.processInfo.environment["BLAB_UI_TEST_UNREAD_FIXTURE"] == "1" {
            dependencies = .unreadUITestScaffold(environment: environment)
        } else {
            dependencies = AppDependencies(
                environment: environment,
                sessionStore: LiveSessionStore(bundleIdentifier: environment.bundleIdentifier),
                serverService: LiveServerService(),
                authService: LiveAuthService(),
                globalEventsService: LiveGlobalEventsService(),
                roomEventsService: LiveRoomEventsService()
            )
        }
        _model = State(initialValue: AppModel(dependencies: dependencies))
    }

    var body: some Scene {
        WindowGroup {
            AppRootView(model: model)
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

final class BlabAppDelegate: NSObject, UIApplicationDelegate, @preconcurrency UNUserNotificationCenterDelegate {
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
    ) {}

    @MainActor
    func requestRemoteNotifications() async {
        guard ProcessInfo.processInfo.environment["BLAB_UI_TEST_UNREAD_FIXTURE"] != "1" else { return }
        let center = UNUserNotificationCenter.current()
        do {
            let granted = try await center.requestAuthorization(options: [.alert, .sound, .badge])
            guard granted else { return }
            UIApplication.shared.registerForRemoteNotifications()
        } catch {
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
