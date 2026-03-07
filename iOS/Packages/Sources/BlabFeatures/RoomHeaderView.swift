import SwiftUI

struct RoomHeaderView: View {
    let model: AppModel

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(model.selectedRoom?.name ?? "Select a room")
                .font(.title2.bold())
                .accessibilityIdentifier("room-title")
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(20)
        .background(.thinMaterial)
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Button {
                    // Future: show member list
                } label: {
                    Image(systemName: "person.2")
                }
                .disabled(model.selectedRoom == nil)
            }
        }
    }
}

#Preview {
    NavigationStack {
        RoomHeaderView(model: AppModel(dependencies: .localScaffold(environment: .preview)))
    }
}
