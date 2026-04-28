import SwiftUI
import BlabCore

struct ServerSwitcherView: View {
    @Bindable var model: AppModel
    @Namespace private var serverNS

    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 12) {
                ForEach(model.savedServers) { server in
                    Button {
                        Task { await model.selectServer(server.id) }
                    } label: {
                        serverIcon(for: server)
                    }
                    .buttonStyle(.plain)
                    .glassEffect(.regular, in: .circle)
                    .glassEffectID(server.id, in: serverNS)
                    .tint(model.serverID == server.id ? .accentColor : nil)
                    .accessibilityLabel(server.name)
                    .accessibilityValue(accessibilityValue(for: server))
                    .contextMenu {
                        Button("Remove Server", role: .destructive) {
                            Task { await model.removeServer(server.url) }
                        }
                    }
                }

                Button {
                    model.presentedSheet = .addServer
                } label: {
                    Image(systemName: "plus")
                        .font(.headline)
                        .frame(width: 40, height: 40)
                }
                .buttonStyle(.plain)
                .glassEffect(.regular, in: .circle)
                .accessibilityLabel("Add server")
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 10)
        }
    }

    @ViewBuilder
    private func serverIcon(for server: SavedServer) -> some View {
        let mentionCount = model.serverUnreadCount(for: server)
        let hasUnread = model.serverHasUnread(for: server)

        ZStack(alignment: .topTrailing) {
            Text(String(server.name.prefix(1)).uppercased())
                .font(.headline)
                .frame(width: 40, height: 40)

            if mentionCount > 0 {
                Text(badgeText(for: mentionCount))
                    .font(.caption2.weight(.bold))
                    .foregroundStyle(.white)
                    .padding(.horizontal, 5)
                    .frame(minWidth: 18, minHeight: 18)
                    .background(Capsule().fill(Color.red))
                    .offset(x: 8, y: -6)
                    .accessibilityIdentifier("server-mention-count-\(server.id)")
            } else if hasUnread {
                Circle()
                    .fill(.red)
                    .frame(width: 9, height: 9)
                    .offset(x: 3, y: -1)
                    .accessibilityIdentifier("server-unread-dot-\(server.id)")
            }
        }
    }

    private func badgeText(for count: Int) -> String {
        count > 99 ? "99+" : "\(count)"
    }

    private func accessibilityValue(for server: SavedServer) -> String {
        let mentionCount = model.serverUnreadCount(for: server)
        if mentionCount > 0 {
            return "\(mentionCount) unread mentions"
        }
        if model.serverHasUnread(for: server) {
            return "Unread"
        }
        return "Read"
    }
}

#Preview {
    let model = AppModel(dependencies: .localScaffold(environment: .preview))
    model.configureForPreview()
    return ServerSwitcherView(model: model)
}
