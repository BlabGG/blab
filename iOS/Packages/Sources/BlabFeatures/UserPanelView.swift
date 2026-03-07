import SwiftUI
import BlabCore

struct UserPanelView: View {
    @Bindable var model: AppModel

    var body: some View {
        VStack(spacing: 0) {
            Divider()
            HStack(spacing: 10) {
                Circle()
                    .fill(.thinMaterial)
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

                Button {
                    model.presentedSheet = .userSettings
                } label: {
                    Image(systemName: "gearshape.fill")
                        .foregroundStyle(.secondary)
                }
                .buttonStyle(.plain)
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 12)
        }
        .background(.background)
    }
}

#Preview {
    UserPanelView(model: AppModel(dependencies: .localScaffold(environment: .preview)))
}
