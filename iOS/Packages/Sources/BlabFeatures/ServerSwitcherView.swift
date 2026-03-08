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
                        Text(String(server.name.prefix(1)).uppercased())
                            .font(.headline)
                            .frame(width: 40, height: 40)
                    }
                    .buttonStyle(.plain)
                    .glassEffect(.regular, in: .circle)
                    .glassEffectID(server.id, in: serverNS)
                    .tint(model.serverID == server.id ? .accentColor : nil)
                    .accessibilityLabel(server.name)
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
}

#Preview {
    let model = AppModel(dependencies: .localScaffold(environment: .preview))
    model.configureForPreview()
    return ServerSwitcherView(model: model)
}
