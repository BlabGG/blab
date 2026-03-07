import SwiftUI
import BlabCore
import BlabFeatures
import BlabNet

@main
struct BlabApp: App {
    @State private var model: AppModel

    init() {
        let environment = AppEnvironment.load()
        let dependencies = AppDependencies(
            environment: environment,
            sessionStore: LiveSessionStore(bundleIdentifier: environment.bundleIdentifier),
            serverService: LiveServerService(),
            authService: LiveAuthService()
        )
        _model = State(initialValue: AppModel(dependencies: dependencies))
    }

    var body: some Scene {
        WindowGroup {
            AppRootView(model: model)
        }
    }
}
