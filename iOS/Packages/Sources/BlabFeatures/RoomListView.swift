import SwiftUI
import BlabCore
import BlabUI

struct RoomListView: View {
    @Bindable var model: AppModel
    var showServerSwitcher = false
    @Environment(\.horizontalSizeClass) private var sizeClass
    @State private var compactNavigationRoomID: String?
    @State private var isCompactRoomPresented = false
    @State private var pendingDeleteRoom: Room?
    private let serverBannerHeaderHeight: CGFloat = 185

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
        .accessibilityIdentifier("room-list")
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
        roomListRows
        .navigationDestination(isPresented: $isCompactRoomPresented) {
            if let compactNavigationRoomID {
                RoomSelectionDestination(model: model, roomID: compactNavigationRoomID)
            }
        }
        .confirmationDialog(
            "Delete Channel?",
            isPresented: Binding(
                get: { pendingDeleteRoom != nil },
                set: { if !$0 { pendingDeleteRoom = nil } }
            ),
            presenting: pendingDeleteRoom
        ) { room in
            Button("Delete \(room.name)", role: .destructive) {
                Task {
                    try? await model.deleteRoom(roomID: room.id)
                    pendingDeleteRoom = nil
                }
            }
        } message: { room in
            Text("This removes \(room.name) for everyone on the server.")
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .serverBannerIgnoresTopSafeArea(resolvedServerBannerURL != nil)
        .serverBannerToolbarBackground(hidden: resolvedServerBannerURL != nil)
    }

    private var roomListRows: some View {
        List {
            if let bannerURL = resolvedServerBannerURL {
                ServerBannerHeaderView(
                    serverName: model.selectedBootstrap?.serverSettings.serverName ?? "Blab",
                    bannerURL: bannerURL,
                    height: serverBannerHeaderHeight
                )
                .listRowSeparator(.hidden)
                .listRowBackground(Color.clear)
                .listRowInsets(EdgeInsets())
            }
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
                if section.rooms.isEmpty && section.id != "dms" {
                    Text("No channels")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                        .padding(.horizontal, 22)
                        .padding(.vertical, 8)
                        .listRowSeparator(.hidden)
                        .listRowBackground(Color.clear)
                        .listRowInsets(EdgeInsets(top: 1, leading: 12, bottom: 1, trailing: 12))
                } else {
                    ForEach(section.rooms) { room in
                        roomCell(for: room)
                            .listRowSeparator(.hidden)
                            .listRowBackground(Color.clear)
                            .listRowInsets(EdgeInsets(top: 1, leading: 12, bottom: 1, trailing: 12))
                    }
                }
            }
        }
    }

    private var resolvedServerBannerURL: URL? {
        guard let rawURL = model.selectedBootstrap?.serverSettings.serverBannerURL else { return nil }
        if rawURL.scheme != nil {
            return rawURL
        }
        guard let baseURL = model.selectedServer?.url else { return rawURL }
        return URL(string: rawURL.relativeString, relativeTo: baseURL)?.absoluteURL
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
            .modifier(RoomManagementActions(model: model, room: room, pendingDeleteRoom: $pendingDeleteRoom))
        } else {
            Button {
                Task { await model.selectRoom(room.id) }
            } label: {
                row
            }
            .buttonStyle(.plain)
            .modifier(RoomManagementActions(model: model, room: room, pendingDeleteRoom: $pendingDeleteRoom))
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
                .accessibilityLabel("New direct message")
            } else if model.canManageChannels {
                Menu {
                    Button {
                        model.presentedSheet = .createChannel(categoryID: section.id)
                    } label: {
                        Label("New Channel", systemImage: "plus")
                    }
                    if let category = model.selectedBootstrap?.categories.first(where: { $0.id == section.id }) {
                        Button {
                            model.presentedSheet = .categorySettings(categoryID: category.id)
                        } label: {
                            Label("Category Settings", systemImage: "slider.horizontal.3")
                        }
                        Button {
                            Task { await model.moveCategory(category, direction: .up) }
                        } label: {
                            Label("Move Up", systemImage: "arrow.up")
                        }
                        .disabled(!model.canMoveCategory(category, direction: .up))
                        Button {
                            Task { await model.moveCategory(category, direction: .down) }
                        } label: {
                            Label("Move Down", systemImage: "arrow.down")
                        }
                        .disabled(!model.canMoveCategory(category, direction: .down))
                    }
                } label: {
                    Image(systemName: "ellipsis.circle")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(.secondary)
                        .accessibilityLabel("\(section.title) actions")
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

private struct ServerBannerHeaderView: View {
    let serverName: String
    let bannerURL: URL
    let height: CGFloat

    var body: some View {
        GeometryReader { proxy in
            ZStack(alignment: .bottomLeading) {
                ServerBannerImageView(source: .url(bannerURL))
                    .frame(width: proxy.size.width, height: proxy.size.height)
                LinearGradient(
                    colors: [.black.opacity(0.1), .black.opacity(0.66)],
                    startPoint: .top,
                    endPoint: .bottom
                )
                Text(serverName)
                    .font(.largeTitle.weight(.bold))
                    .foregroundStyle(.white)
                    .lineLimit(1)
                    .minimumScaleFactor(0.75)
                    .shadow(color: .black.opacity(0.65), radius: 8, x: 0, y: 2)
                    .padding(.horizontal, 20)
                    .padding(.bottom, 18)
            }
        }
        .frame(height: height)
        .clipped()
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(serverName)
    }
}

private extension View {
    @ViewBuilder
    func serverBannerToolbarBackground(hidden: Bool) -> some View {
        #if os(iOS)
        toolbarBackground(hidden ? .hidden : .automatic, for: .navigationBar)
        #else
        self
        #endif
    }

    @ViewBuilder
    func serverBannerIgnoresTopSafeArea(_ enabled: Bool) -> some View {
        #if os(iOS)
        if enabled {
            ignoresSafeArea(edges: .top)
        } else {
            self
        }
        #else
        self
        #endif
    }
}

private struct RoomManagementActions: ViewModifier {
    @Bindable var model: AppModel
    let room: Room
    @Binding var pendingDeleteRoom: Room?

    func body(content: Content) -> some View {
        if model.canManageChannels && room.type != .dm {
            content
                .contextMenu {
                    actions
                }
                .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                    Button(role: .destructive) {
                        pendingDeleteRoom = room
                    } label: {
                        Label("Delete", systemImage: "trash")
                    }
                    Button {
                        model.presentedSheet = .channelSettings(roomID: room.id)
                    } label: {
                        Label("Settings", systemImage: "slider.horizontal.3")
                    }
                    .tint(.accentColor)
                }
        } else {
            content
        }
    }

    @ViewBuilder
    private var actions: some View {
        Button {
            model.presentedSheet = .channelSettings(roomID: room.id)
        } label: {
            Label("Channel Settings", systemImage: "slider.horizontal.3")
        }
        Button {
            Task { await model.moveRoom(room, direction: .up) }
        } label: {
            Label("Move Up", systemImage: "arrow.up")
        }
        .disabled(!model.canMoveRoom(room, direction: .up))
        Button {
            Task { await model.moveRoom(room, direction: .down) }
        } label: {
            Label("Move Down", systemImage: "arrow.down")
        }
        .disabled(!model.canMoveRoom(room, direction: .down))
        Button(role: .destructive) {
            pendingDeleteRoom = room
        } label: {
            Label("Delete Channel", systemImage: "trash")
        }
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
