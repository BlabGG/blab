import SwiftUI
import BlabCore
import BlabFeatures

@main
struct BlabApp: App {
    private let environment = AppEnvironment.load()

    var body: some Scene {
        WindowGroup {
            AppShellView(environment: environment)
        }
    }
}
