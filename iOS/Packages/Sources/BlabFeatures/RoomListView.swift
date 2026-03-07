import SwiftUI
import BlabCore
import BlabUI

struct RoomListView: View {
    @Bindable var model: AppModel

    private var selectedRoomBinding: Binding<String?> {
        Binding(
            get: { model.roomID },
            set: { newValue in
                guard let newValue else { return }
                Task { await model.selectRoom(newValue) }
            }
        )
    }

    var body: some View {
        Group {
            if case let .failed(message) = model.bootstrapState {
                BlabFeatureCard(title: "Server bootstrap failed", detail: message, systemImage: "exclamationmark.triangle")
                    .padding()
            } else if model.roomSections.isEmpty {
                ProgressView()
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                List(selection: selectedRoomBinding) {
                    ForEach(model.roomSections) { section in
                        Section {
                            ForEach(section.rooms) { room in
                                RoomRowView(
                                    room: room,
                                    unreadCount: model.unreadCount(for: room.id),
                                    isSelected: model.roomID == room.id
                                )
                                .tag(room.id)
                            }
                        } header: {
                            HStack {
                                Text(section.title)
                                Spacer()
                                if section.id == "dms" {
                                    Button {
                                        model.presentedSheet = .createDM
                                    } label: {
                                        Image(systemName: "plus")
                                            .font(.caption)
                                    }
                                } else {
                                    Button {
                                        model.presentedSheet = .createChannel(categoryID: section.id)
                                    } label: {
                                        Image(systemName: "plus")
                                            .font(.caption)
                                    }
                                }
                            }
                        }
                    }
                }
                .listStyle(.sidebar)
            }
        }
    }
}

#Preview {
    RoomListView(model: AppModel(dependencies: .localScaffold(environment: .preview)))
}
