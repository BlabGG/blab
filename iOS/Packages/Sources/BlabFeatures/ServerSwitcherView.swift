import SwiftUI
import BlabCore

struct ServerSwitcherView: View {
    @Bindable var model: AppModel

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
                            .background(Circle().fill(.thinMaterial))
                            .overlay(
                                Circle()
                                    .stroke(model.serverID == server.id ? Color.accentColor : .clear, lineWidth: 2.5)
                            )
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(server.name)
                }

                Button {
                    model.presentedSheet = .serverSettings
                } label: {
                    Image(systemName: "plus")
                        .font(.headline)
                        .frame(width: 40, height: 40)
                        .background(Circle().fill(.thinMaterial))
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Add server")
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 10)
        }
    }
}

#Preview {
    ServerSwitcherView(model: AppModel(dependencies: .localScaffold(environment: .preview)))
}
