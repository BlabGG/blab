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
            await model.prepareLandingScreenshotTarget()
        }
    }

    private var mainContent: some View {
        Group {
            if usesLandingRoomScreenshot {
                NavigationStack {
                    RoomDetailView(model: model)
                }
            } else {
                NavigationSplitView(columnVisibility: $model.columnVisibility) {
                    GlassEffectContainer {
                        RoomListView(model: model, showServerSwitcher: model.environment.supportsMultiServer)
                            .safeAreaInset(edge: .bottom) {
                                UserPanelView(model: model)
                            }
                            .toolbar {
                                ToolbarItem(placement: .primaryAction) {
                                    serverManagementMenu
                                }
                            }
                    }
                    .navigationTitle(model.selectedBootstrap?.serverSettings.serverBannerURL == nil ? (model.selectedBootstrap?.serverSettings.serverName ?? "Blab") : "")
                } detail: {
                    NavigationStack {
                        RoomDetailView(model: model)
                    }
                }
            }
        }
    }

    private var usesLandingRoomScreenshot: Bool {
        guard ProcessInfo.processInfo.environment["BLAB_IOS_SCREENSHOT_MODE"] == "1" else { return false }
        switch ProcessInfo.processInfo.environment["BLAB_IOS_SCREENSHOT_TARGET"] {
        case "messaging", "mobile-chat", "voice-channel":
            return true
        default:
            return false
        }
    }

    @ViewBuilder
    private var serverManagementMenu: some View {
        if model.canManageChannels || model.canManageServerSettings || model.canManageRoles || model.canManageEmojis {
            Menu {
                if model.canManageServerSettings {
                    Button {
                        model.presentedSheet = .serverSettings
                    } label: {
                        Label("Server Settings", systemImage: "gearshape")
                    }
                }
                if model.canManageRoles {
                    Button {
                        model.presentedSheet = .rolesSettings
                    } label: {
                        Label("Roles", systemImage: "person.badge.shield.checkmark")
                    }
                }
                if model.canManageEmojis {
                    Button {
                        model.presentedSheet = .emojiSettings
                    } label: {
                        Label("Emojis", systemImage: "face.smiling")
                    }
                }
                if model.canManageChannels {
                    Button {
                        model.presentedSheet = .createCategory
                    } label: {
                        Label("New Category", systemImage: "folder.badge.plus")
                    }
                    Button {
                        model.presentedSheet = .createChannel(categoryID: defaultCategoryID)
                    } label: {
                        Label("New Channel", systemImage: "plus")
                    }
                }
            } label: {
                Image(systemName: "ellipsis.circle")
                    .accessibilityLabel("Server management")
            }
        }
    }

    private var defaultCategoryID: String? {
        model.selectedBootstrap?.categories
            .filter { !$0.isSystem }
            .sorted { $0.position < $1.position }
            .first?.id
    }

    @ViewBuilder
    private func sheetContent(for sheet: AppSheet) -> some View {
        NavigationStack {
            switch sheet {
            case .roomDetails(let roomID):
                RoomDetailsSheetView(model: model, roomID: roomID)
            case .serverSettings:
                ServerSettingsView(model: model)
            case .rolesSettings:
                RolesManagementView(model: model)
            case .emojiSettings:
                EmojiManagementView(model: model)
            case .createCategory:
                CategoryEditorView(model: model, mode: .create)
            case .createChannel(let categoryID):
                ChannelEditorView(model: model, mode: .create(categoryID: categoryID))
            case .categorySettings(let categoryID):
                CategoryEditorView(model: model, mode: .edit(categoryID: categoryID))
            case .channelSettings(let roomID):
                ChannelEditorView(model: model, mode: .edit(roomID: roomID))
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
                UserSettingsView(model: model)
            }
        }
        .presentationDetents([.medium, .large])
    }
}

#Preview {
    AppRootView(model: AppModel(dependencies: .localScaffold(environment: .preview)))
}
