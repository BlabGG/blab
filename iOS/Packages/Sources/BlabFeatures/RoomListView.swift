import SwiftUI
import BlabCore
import BlabUI

struct RoomListView: View {
    @Bindable var model: AppModel
    var showServerSwitcher = false
    @Environment(\.horizontalSizeClass) private var sizeClass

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
                roomList
            }
        }
    }

    private var roomList: some View {
        List(selection: selectedRoomBinding) {
            if showServerSwitcher {
                ServerSwitcherView(model: model)
                    .listRowSeparator(.hidden)
                    .listRowInsets(EdgeInsets())
            }
            ForEach(model.roomSections) { section in
                sectionHeader(for: section)
                    .listRowSeparator(.hidden)
                ForEach(section.rooms) { room in
                    roomCell(for: room)
                }
            }
        }
        .navigationDestination(for: String.self) { _ in
            RoomDetailView(model: model)
        }
        .listStyle(.plain)
    }

    @ViewBuilder
    private func roomCell(for room: Room) -> some View {
        let row = RoomRowView(
            room: room,
            displayName: model.displayName(for: room),
            unreadCount: model.unreadCount(for: room.id),
            isSelected: model.roomID == room.id,
            hasUnread: model.hasUnread(for: room.id),
            voiceParticipantCount: model.voiceParticipantsByRoom[room.id]?.count ?? 0,
            isConnectedVoiceRoom: model.voiceSession.activeRoom?.id == room.id,
            conversation: model.selectedBootstrap?.conversations.first { $0.room.id == room.id },
            currentUserID: model.selectedBootstrap?.user.id
        )
        if sizeClass == .compact {
            NavigationLink(value: room.id) { row }
        } else {
            row.tag(room.id)
        }
    }

    private func sectionHeader(for section: RoomListSection) -> some View {
        HStack {
            Text(section.title)
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(.secondary)
                .textCase(.uppercase)
            Spacer()
            if section.id == "dms" {
                Button {
                    model.presentedSheet = .createDM
                } label: {
                    Image(systemName: "plus")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(.secondary)
                }
            } else {
                Button {
                    model.presentedSheet = .createChannel(categoryID: section.id)
                } label: {
                    Image(systemName: "plus")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(.secondary)
                }
            }
        }
        .padding(.top, 12)
    }
}

#Preview {
    let model = AppModel(dependencies: .localScaffold(environment: .preview))
    model.configureForPreview()
    return RoomListView(model: model)
}
