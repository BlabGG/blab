import SwiftUI
import BlabCore
import BlabUI

struct RoomListView: View {
    @Bindable var model: AppModel
    var showServerSwitcher = false
    @Environment(\.horizontalSizeClass) private var sizeClass
    @State private var compactNavigationRoomID: String?
    @State private var isCompactRoomPresented = false

    var body: some View {
        Group {
            if case let .failed(message) = model.bootstrapState {
                bootstrapFailureView(message: message)
            } else if model.roomSections.isEmpty {
                ProgressView()
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                roomList
            }
        }
    }

    private func bootstrapFailureView(message: String) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            BlabFeatureCard(title: "Server bootstrap failed", detail: message, systemImage: "exclamationmark.triangle")

            if shouldShowReAuthAction(message: message) {
                Button {
                    model.presentReAuthForSelectedServer()
                } label: {
                    Label("Log In Again", systemImage: "person.crop.circle.badge.checkmark")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
            }

            HStack(spacing: 10) {
                Button {
                    Task { await model.retrySelectedServerBootstrap() }
                } label: {
                    Label("Retry", systemImage: "arrow.clockwise")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.bordered)

                if let server = model.selectedServer {
                    Button(role: .destructive) {
                        Task { await model.removeServer(server.url) }
                    } label: {
                        Label("Remove", systemImage: "trash")
                            .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.bordered)
                }
            }
        }
        .padding()
    }

    private func shouldShowReAuthAction(message: String) -> Bool {
        model.selectedServer?.token.isEmpty == true || message.localizedCaseInsensitiveContains("session expired")
    }

    private var roomList: some View {
        List {
            if showServerSwitcher {
                ServerSwitcherView(model: model)
                    .listRowSeparator(.hidden)
                    .listRowBackground(Color.clear)
                    .listRowInsets(EdgeInsets())
            }
            ForEach(model.roomSections) { section in
                sectionHeader(for: section)
                    .listRowSeparator(.hidden)
                    .listRowBackground(Color.clear)
                    .listRowInsets(EdgeInsets(top: 8, leading: 16, bottom: 3, trailing: 16))
                ForEach(section.rooms) { room in
                    roomCell(for: room)
                        .listRowSeparator(.hidden)
                        .listRowBackground(Color.clear)
                        .listRowInsets(EdgeInsets(top: 1, leading: 12, bottom: 1, trailing: 12))
                }
            }
        }
        .navigationDestination(isPresented: $isCompactRoomPresented) {
            if let compactNavigationRoomID {
                RoomSelectionDestination(model: model, roomID: compactNavigationRoomID)
            }
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
    }

    @ViewBuilder
    private func roomCell(for room: Room) -> some View {
        let row = RoomRowView(
            room: room,
            displayName: model.displayName(for: room),
            unreadCount: model.unreadCount(for: room.id),
            isSelected: model.roomID == room.id,
            hasUnread: model.hasUnread(for: room.id),
            voiceParticipants: voiceParticipants(for: room),
            activeSpeakerIdentities: model.voiceSession.activeSpeakerIdentities,
            isConnectedVoiceRoom: model.isConnectedVoiceRoom(room),
            usersByUsername: usersByUsername,
            conversation: model.selectedBootstrap?.conversations.first { $0.room.id == room.id },
            currentUserID: model.selectedBootstrap?.user.id
        )
        if sizeClass == .compact {
            Button {
                compactNavigationRoomID = room.id
                isCompactRoomPresented = true
            } label: {
                row
            }
                .buttonStyle(.plain)
        } else {
            Button {
                Task { await model.selectRoom(room.id) }
            } label: {
                row
            }
            .buttonStyle(.plain)
        }
    }

    private func sectionHeader(for section: RoomListSection) -> some View {
        HStack {
            Text(section.title)
                .font(.callout.weight(.semibold))
                .foregroundStyle(.secondary)
                .textCase(nil)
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

    private var usersByUsername: [String: User] {
        var users: [String: User] = [:]
        for user in model.selectedBootstrap?.users ?? [] {
            users[user.username] = user
        }
        return users
    }

    private func voiceParticipants(for room: Room) -> [VoiceParticipant] {
        guard room.type == .voice else { return [] }
        if model.isConnectedVoiceRoom(room) {
            return model.voiceSession.participants
        }
        return model.voiceParticipantsByRoom[room.id] ?? []
    }
}

private struct RoomSelectionDestination: View {
    @Bindable var model: AppModel
    let roomID: String
    @State private var hasSelectedRoom = false

    var body: some View {
        RoomDetailView(model: model)
            .task(id: roomID) {
                hasSelectedRoom = false
                await model.selectRoom(roomID)
                hasSelectedRoom = true
            }
            .overlay {
                if model.roomID != roomID && !hasSelectedRoom {
                    ProgressView()
                }
            }
    }
}

#Preview {
    let model = AppModel(dependencies: .localScaffold(environment: .preview))
    model.configureForPreview()
    return RoomListView(model: model)
}
