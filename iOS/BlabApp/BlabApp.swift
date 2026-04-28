import SwiftUI
import CoreText
import BlabCore
import BlabFeatures
import BlabNet

@main
struct BlabApp: App {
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
                .onOpenURL { url in
                    Task { await model.handleDeepLink(url) }
                }
        }
        .onChange(of: scenePhase) { _, newPhase in
            model.handleScenePhase(newPhase)
        }
    }
}
