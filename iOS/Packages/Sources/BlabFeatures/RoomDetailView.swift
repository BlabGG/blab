import SwiftUI
import BlabCore

struct RoomDetailView: View {
    @Bindable var model: AppModel

    private let onlineThreshold: TimeInterval = 5 * 60

    var body: some View {
        if let room = model.selectedRoom, room.type == .voice {
            VoiceRoomView(model: model, room: room)
                .navigationTitle(model.displayName(for: room))
        } else if let room = model.selectedRoom {
            VStack(spacing: 0) {
                MessageListView(model: model)
                MessageComposerView(model: model)
            }
            .messageRoomNavigationTitle()
            .toolbar {
                ToolbarItem(placement: .principal) {
                    Button {
                        model.presentedSheet = .roomDetails(roomID: room.id)
                    } label: {
                        MessageRoomTitlePill(
                            title: messageRoomTitle,
                            avatarUser: singleDMParticipant,
                            showsHashtag: room.type == .text,
                            statusText: messageRoomStatusText,
                            isOnline: messageRoomHasOnlinePresence
                        )
                    }
                    .buttonStyle(.plain)
                    .accessibilityHint("Opens room details")
                    .accessibilityIdentifier("message-room-title-pill")
                }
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

    private var messageRoomTitle: String {
        guard let room = model.selectedRoom else { return "" }
        return model.displayName(for: room)
    }

    private var onlineCount: Int {
        if let conversation = model.selectedConversation {
            return conversation.members.filter(isOnline).count
        }

        return model.selectedBootstrap?.users.filter(isOnline).count ?? 0
    }

    private var singleDMParticipant: User? {
        guard let conversation = model.selectedConversation else { return nil }
        let otherMembers = model.otherMembers(in: conversation)
        return otherMembers.count == 1 ? otherMembers[0] : nil
    }

    private var messageRoomStatusText: String {
        if let singleDMParticipant {
            return isOnline(singleDMParticipant) ? "Online" : "Offline"
        }

        return "\(onlineCount) Online"
    }

    private var messageRoomHasOnlinePresence: Bool {
        if let singleDMParticipant {
            return isOnline(singleDMParticipant)
        }

        return onlineCount > 0
    }

    private func isOnline(_ user: User) -> Bool {
        guard let lastSeenAt = user.lastSeenAt else { return false }
        return Date().timeIntervalSince(lastSeenAt) < onlineThreshold
    }
}

private struct MessageRoomTitlePill: View {
    let title: String
    let avatarUser: User?
    let showsHashtag: Bool
    let statusText: String
    let isOnline: Bool

    private var statusColor: Color {
        isOnline ? Color(red: 0.216, green: 0.788, blue: 0.561) : Color.secondary.opacity(0.58)
    }

    var body: some View {
        HStack(spacing: avatarUser == nil ? 0 : 10) {
            if let avatarUser {
                UserAvatar(user: avatarUser, size: 28)
            }

            VStack(alignment: avatarUser == nil ? .center : .leading, spacing: 0) {
                HStack(spacing: 2) {
                    if showsHashtag {
                        Text("#")
                            .foregroundStyle(.secondary)
                    }
                    Text(title)
                        .foregroundStyle(.primary)
                }
                .font(.subheadline.weight(.semibold))
                .lineLimit(1)
                .minimumScaleFactor(0.8)

                HStack(spacing: 5) {
                    Circle()
                        .fill(statusColor)
                        .frame(width: 6, height: 6)

                    Text(statusText)
                        .foregroundStyle(.secondary)
                }
                .font(.caption2)
                .lineLimit(1)
            }
        }
        .multilineTextAlignment(.center)
        .padding(.horizontal, avatarUser == nil ? 26 : 18)
        .frame(minWidth: avatarUser == nil ? 142 : 166, maxWidth: 244, minHeight: 44, maxHeight: 44)
        .glassEffect(.regular, in: .capsule)
        .overlay {
            Capsule()
                .strokeBorder(.white.opacity(0.16), lineWidth: 1)
        }
        .accessibilityElement(children: .combine)
        .accessibilityLabel("\(showsHashtag ? "#" : "")\(title), \(statusText)")
    }
}

private extension View {
    @ViewBuilder
    func messageRoomNavigationTitle() -> some View {
        #if os(iOS)
        self
            .navigationTitle("")
            .navigationBarTitleDisplayMode(.inline)
        #else
        self
            .navigationTitle("")
        #endif
    }
}

#Preview {
    let model = AppModel(dependencies: .localScaffold(environment: .preview))
    model.configureForPreview()
    return NavigationStack {
        RoomDetailView(model: model)
    }
}
