import SwiftUI
import BlabCore

struct ServerSwitcherView: View {
    @Bindable var model: AppModel
    @Namespace private var serverNS
    private let iconCornerRadius: CGFloat = 14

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
                    .glassEffect(.regular, in: RoundedRectangle(cornerRadius: iconCornerRadius, style: .continuous))
                    .glassEffectID(server.id, in: serverNS)
                    .contentShape(RoundedRectangle(cornerRadius: iconCornerRadius, style: .continuous))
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
                .glassEffect(.regular, in: RoundedRectangle(cornerRadius: iconCornerRadius, style: .continuous))
                .contentShape(RoundedRectangle(cornerRadius: iconCornerRadius, style: .continuous))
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
        let isActive = model.serverID == server.id

        ZStack(alignment: .topTrailing) {
            ZStack {
                serverIconBackground(isActive: isActive)

                if let iconURL = resolvedServerIconURL(for: server) {
                    ServerIconImage(url: iconURL)
                        .allowsHitTesting(false)
                } else {
                    serverInitial(server, isActive: isActive)
                }
            }
            .frame(width: 40, height: 40)
            .clipShape(RoundedRectangle(cornerRadius: iconCornerRadius, style: .continuous))
            .contentShape(RoundedRectangle(cornerRadius: iconCornerRadius, style: .continuous))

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

    private func serverIconBackground(isActive: Bool) -> some View {
        RoundedRectangle(cornerRadius: iconCornerRadius, style: .continuous)
            .fill(isActive ? Color.accentColor : Color.clear)
            .overlay {
                RoundedRectangle(cornerRadius: iconCornerRadius, style: .continuous)
                    .stroke(isActive ? Color.accentColor.opacity(0.45) : Color.clear, lineWidth: 2)
            }
            .shadow(color: isActive ? Color.accentColor.opacity(0.32) : Color.clear, radius: 6, x: 0, y: 0)
    }

    private func serverInitial(_ server: SavedServer, isActive: Bool) -> some View {
        Text(String(server.name.prefix(1)).uppercased())
            .font(.headline)
            .foregroundStyle(isActive ? .white : .primary)
    }

    private func resolvedServerIconURL(for server: SavedServer) -> URL? {
        guard let rawURL = server.serverIconURL else { return nil }
        if rawURL.scheme != nil {
            return rawURL
        }
        return URL(string: rawURL.relativeString, relativeTo: server.url)?.absoluteURL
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

private struct ServerIconImage: View {
    let url: URL
    @Environment(\.displayScale) private var displayScale

    var body: some View {
        let variantURL = url.blabImageVariant(
            fittingPixelWidth: 40 * Double(displayScale),
            candidates: BlabImageVariantWidths.serverIcons
        )
        AsyncImage(url: variantURL) { phase in
            if let image = phase.image {
                image
                    .resizable()
                    .scaledToFill()
            } else {
                Color.clear
            }
        }
    }
}
