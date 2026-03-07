import SwiftUI
import BlabCore
import BlabFeatures
import BlabNet

@main
struct BlabApp: App {
    @State private var model: AppModel
    @Environment(\.scenePhase) private var scenePhase

    init() {
        let environment = AppEnvironment.load()
        let dependencies = AppDependencies(
            environment: environment,
            sessionStore: LiveSessionStore(bundleIdentifier: environment.bundleIdentifier),
            serverService: LiveServerService(),
            authService: LiveAuthService(),
            globalEventsService: LiveGlobalEventsService(),
            roomEventsService: LiveRoomEventsService()
        )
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
