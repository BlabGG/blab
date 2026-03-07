import SwiftUI
import BlabCore

struct RoomDetailView: View {
    @Bindable var model: AppModel

    var body: some View {
        if model.selectedRoom != nil {
            VStack(spacing: 0) {
                RoomHeaderView(model: model)
                Divider()
                MessageListView(model: model)
                Divider()
                MessageComposerView(model: model)
            }
        } else {
            ContentUnavailableView("No Room Selected", systemImage: "bubble.left.and.text.bubble.right", description: Text("Pick a room from the sidebar to start chatting."))
        }
    }
}

#Preview {
    RoomDetailView(model: AppModel(dependencies: .localScaffold(environment: .preview)))
}
