import SwiftUI
import BlabCore

struct RoomDetailView: View {
    @Bindable var model: AppModel

    var body: some View {
        if model.selectedRoom != nil {
            VStack(spacing: 0) {
                MessageListView(model: model)
                MessageComposerView(model: model)
            }
            .navigationTitle(model.selectedRoom.map { model.displayName(for: $0) } ?? "")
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
        } else {
            ContentUnavailableView("No Room Selected", systemImage: "bubble.left.and.text.bubble.right", description: Text("Pick a room from the sidebar to start chatting."))
        }
    }
}

#Preview {
    let model = AppModel(dependencies: .localScaffold(environment: .preview))
    model.configureForPreview()
    return NavigationStack {
        RoomDetailView(model: model)
    }
}
