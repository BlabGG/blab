import SwiftUI
import BlabCore
import BlabFeatures

@main
struct BlabApp: App {
    @State private var model: AppModel

    init() {
        let environment = AppEnvironment.load()
        _model = State(initialValue: AppModel(dependencies: .localScaffold(environment: environment)))
    }

    var body: some Scene {
        WindowGroup {
            AppRootView(model: model)
        }
    }
}
