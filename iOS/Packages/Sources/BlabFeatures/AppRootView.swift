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
        Group {
            if model.savedServers.isEmpty && !model.bootstrapState.isLoading {
                WelcomeView(model: model)
            } else {
                mainContent
            }
        }
        .sheet(item: $model.presentedSheet) { sheet in
            sheetContent(for: sheet)
        }
        .task {
            guard model.savedServers.isEmpty else { return }
            await model.start()
        }
    }

    private var mainContent: some View {
        NavigationSplitView(columnVisibility: $model.columnVisibility) {
            GlassEffectContainer {
                RoomListView(model: model, showServerSwitcher: model.environment.supportsMultiServer)
                    .safeAreaInset(edge: .bottom) {
                        UserPanelView(model: model)
                    }
            }
            .navigationTitle(model.selectedBootstrap?.serverSettings.serverName ?? "Blab")
        } detail: {
            RoomDetailView(model: model)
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
                DMComposerSheet(model: model, mode: .create)
                    .navigationTitle("New DM")
            case .addDMMembers(let roomID):
                if let conversation = model.selectedBootstrap?.conversations.first(where: { $0.room.id == roomID }) {
                    DMComposerSheet(model: model, mode: .addMembers(conversation))
                        .navigationTitle("Add Members")
                } else {
                    ContentUnavailableView("Conversation Missing", systemImage: "person.2.slash", description: Text("This direct message is no longer available."))
                        .navigationTitle("Add Members")
                }
            case .addServer:
                AddServerView(model: model)
                    .interactiveDismissDisabled(model.savedServers.isEmpty)
            case .addServerWithURL(let url, let serverName):
                AddServerView(model: model, prefilledURL: url, prefilledServerName: serverName)
                    .interactiveDismissDisabled(model.savedServers.isEmpty)
            case .reAuth(let serverURL, let serverName):
                AddServerView(model: model, prefilledURL: serverURL, prefilledServerName: serverName)
                    .interactiveDismissDisabled()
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
