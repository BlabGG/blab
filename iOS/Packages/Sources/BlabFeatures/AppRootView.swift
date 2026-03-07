import SwiftUI
import Observation
import BlabCore
import BlabUI

public struct AppRootView: View {
    @Bindable private var model: AppModel

    public init(model: AppModel) {
        self.model = model
    }

    public var body: some View {
        NavigationSplitView(columnVisibility: $model.columnVisibility) {
            VStack(spacing: 0) {
                if model.environment.supportsMultiServer {
                    ServerSwitcherView(model: model)
                    Divider()
                }
                RoomListView(model: model)
            }
            .safeAreaInset(edge: .bottom) {
                UserPanelView(model: model)
            }
            .navigationTitle(model.selectedBootstrap?.serverSettings.serverName ?? "Blab")
        } detail: {
            RoomDetailView(model: model)
        }
        .sheet(item: $model.presentedSheet) { sheet in
            sheetContent(for: sheet)
        }
        .task {
            guard model.savedServers.isEmpty else { return }
            await model.start()
        }
    }

    @ViewBuilder
    private func sheetContent(for sheet: AppSheet) -> some View {
        NavigationStack {
            switch sheet {
            case .createCategory:
                Text("Create Category")
                    .navigationTitle("New Category")
            case .createChannel(let categoryID):
                Text("Create Channel in \(categoryID ?? "default")")
                    .navigationTitle("New Channel")
            case .createDM:
                Text("New Direct Message")
                    .navigationTitle("New DM")
            case .serverSettings:
                Text("Server Settings")
                    .navigationTitle("Server Settings")
            case .userSettings:
                Text("User Settings")
                    .navigationTitle("Settings")
            }
        }
        .presentationDetents([.medium, .large])
    }
}

#Preview {
    AppRootView(model: AppModel(dependencies: .localScaffold(environment: .preview)))
}
