import SwiftUI
import BlabCore

struct UserPanelView: View {
    @Bindable var model: AppModel

    var body: some View {
        HStack(spacing: 10) {
            Circle()
                .fill(.quaternary)
                .frame(width: 32, height: 32)
                .overlay(
                    Text(String((model.selectedBootstrap?.user.username ?? "?").prefix(1)).uppercased())
                        .font(.caption.bold())
                )

            VStack(alignment: .leading, spacing: 1) {
                Text(model.selectedBootstrap?.user.username ?? "Not signed in")
                    .font(.subheadline.weight(.medium))
                    .lineLimit(1)
            }

            Spacer()

            Menu {
                Button("Settings") { model.presentedSheet = .userSettings }
                Button("Log Out", role: .destructive) { Task { await model.logout() } }
            } label: {
                Image(systemName: "gearshape.fill")
                    .foregroundStyle(.secondary)
            }
            .buttonStyle(.plain)
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 12)
        .glassEffect(.regular, in: .capsule)
        .padding(.horizontal, 12)
        .padding(.bottom, 4)
    }
}

#Preview {
    let model = AppModel(dependencies: .localScaffold(environment: .preview))
    model.configureForPreview()
    return UserPanelView(model: model)
}
