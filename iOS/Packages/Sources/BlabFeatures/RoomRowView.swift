import SwiftUI
import BlabCore

struct RoomRowView: View {
    let room: Room
    let displayName: String
    let unreadCount: Int
    let isSelected: Bool
    var hasUnread: Bool = false
    var voiceParticipantCount = 0
    var isConnectedVoiceRoom = false
    var conversation: Conversation?
    var currentUserID: String?

    var body: some View {
        HStack(spacing: 10) {
            if room.type == .dm {
                DMIconView(conversation: conversation, currentUserID: currentUserID)
            } else {
                Image(systemName: symbol(for: room.type))
                    .foregroundStyle(.secondary)
                    .frame(width: 24, height: 24)
            }
            Text(displayName)
                .lineLimit(1)
            Spacer()
            if room.type == .voice && voiceParticipantCount > 0 {
                HStack(spacing: 4) {
                    Image(systemName: isConnectedVoiceRoom ? "waveform.circle.fill" : "person.2.fill")
                    Text("\(voiceParticipantCount)")
                }
                .font(.caption2.weight(.semibold))
                .foregroundStyle(isConnectedVoiceRoom ? Color.accentColor : Color.secondary)
                .accessibilityIdentifier("room-voice-count-\(room.id)")
            } else if unreadCount > 0 {
                Text("\(unreadCount)")
                    .font(.caption2.weight(.bold))
                    .padding(.horizontal, 8)
                    .padding(.vertical, 4)
                    .background(Capsule().fill(Color.red))
                    .foregroundStyle(.white)
                    .accessibilityIdentifier("room-mention-count-\(room.id)")
            } else if hasUnread && !isSelected {
                Circle()
                    .fill(.red)
                    .frame(width: 8, height: 8)
                    .accessibilityElement()
                    .accessibilityLabel("Unread")
                    .accessibilityIdentifier("room-unread-dot-\(room.id)")
            }
        }
        .accessibilityIdentifier("room-row-\(room.id)")
        .accessibilityValue(accessibilityValue)
        .foregroundStyle(isSelected ? Color.accentColor : Color.primary)
    }

    private func symbol(for roomKind: RoomKind) -> String {
        switch roomKind {
        case .voice: "speaker.wave.2"
        case .text: "number"
        case .dm: "person.crop.circle"
        }
    }

    private var accessibilityValue: String {
        if unreadCount > 0 {
            return "\(unreadCount) unread mentions"
        }
        if hasUnread && !isSelected {
            return "Unread"
        }
        return "Read"
    }
}

private struct DMIconView: View {
    let conversation: Conversation?
    let currentUserID: String?

    private var otherMembers: [User] {
        guard let conversation else { return [] }
        guard let currentUserID else { return conversation.members }
        let others = conversation.members.filter { $0.id != currentUserID }
        return others.isEmpty ? conversation.members : others
    }

    private var individual: User? {
        otherMembers.count == 1 ? otherMembers[0] : nil
    }

    var body: some View {
        if let individual {
            UserAvatar(user: individual, size: 24)
        } else {
            ZStack {
                Circle()
                    .fill(Color.accentColor)
                Image(systemName: "person.2.fill")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(.white)
            }
            .frame(width: 24, height: 24)
        }
    }
}

struct UserAvatar: View {
    let user: User
    let size: CGFloat

    var body: some View {
        Group {
            if let url = user.avatarURL {
                AsyncImage(url: url) { image in
                    image
                        .resizable()
                        .scaledToFill()
                } placeholder: {
                    initials
                }
            } else {
                initials
            }
        }
        .frame(width: size, height: size)
        .clipShape(Circle())
        .accessibilityHidden(true)
    }

    private var initials: some View {
        Circle()
            .fill(Color.secondary.opacity(0.18))
            .overlay(
                Text(String(user.username.prefix(1)).uppercased())
                    .font(.system(size: max(11, size * 0.38), weight: .bold))
                    .foregroundStyle(.secondary)
            )
    }
}

#Preview {
    List {
        RoomRowView(room: PreviewFixtures.bootstrap.rooms[0], displayName: "general", unreadCount: 3, isSelected: false)
        RoomRowView(room: PreviewFixtures.bootstrap.rooms[0], displayName: "general", unreadCount: 0, isSelected: true)
        RoomRowView(room: PreviewFixtures.bootstrap.rooms[2], displayName: "standup", unreadCount: 0, isSelected: false, hasUnread: true)
    }
}
