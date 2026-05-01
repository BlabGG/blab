import SwiftUI
import BlabCore

struct RoomDetailView: View {
    @Bindable var model: AppModel

    var body: some View {
        if let room = model.selectedRoom, room.type == .voice {
            VoiceRoomView(model: model, room: room)
                .navigationTitle(model.displayName(for: room))
        } else if model.selectedRoom != nil {
            VStack(spacing: 0) {
                MessageListView(model: model)
                MessageComposerView(model: model)
            }
            .navigationTitle(model.selectedRoom.map { model.displayName(for: $0) } ?? "")
            .toolbar {
                if let conversation = model.selectedConversation {
                    ToolbarItem(placement: .primaryAction) {
                        Button {
                            model.presentedSheet = .addDMMembers(roomID: conversation.room.id)
                        } label: {
                            Image(systemName: "person.badge.plus")
                        }
                    }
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
