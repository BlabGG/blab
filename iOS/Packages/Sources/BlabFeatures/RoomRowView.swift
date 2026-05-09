import SwiftUI
import BlabCore

struct RoomRowView: View {
    let room: Room
    let displayName: String
    let unreadCount: Int
    let isSelected: Bool
    var hasUnread: Bool = false
    var voiceParticipants: [VoiceParticipant] = []
    var activeSpeakerIdentities: Set<String> = []
    var isConnectedVoiceRoom = false
    var usersByUsername: [String: User] = [:]
    var conversation: Conversation?
    var currentUserID: String?

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            leadingIcon
                .frame(width: 28, height: 32)
            VStack(alignment: .leading, spacing: 5) {
                HStack(spacing: 10) {
                    Text(displayName)
                        .font(.body.weight(isSelected ? .semibold : .medium))
                        .lineLimit(1)
                    Spacer()
                    trailingIndicator
                }
                .frame(minHeight: 32)
                if hasExpandedVoiceParticipants {
                    VStack(alignment: .leading, spacing: 3) {
                        ForEach(voiceParticipants) { participant in
                            VoiceChannelParticipantRow(
                                participant: participant,
                                user: usersByUsername[participant.identity],
                                isSpeaking: isConnectedVoiceRoom && activeSpeakerIdentities.contains(participant.identity)
                            )
                            .accessibilityIdentifier("room-voice-participant-\(room.id)-\(participant.identity)")
                        }
                    }
                    .padding(.top, 3)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(.horizontal, 10)
        .padding(.vertical, hasExpandedVoiceParticipants ? 8 : 6)
        .background(rowBackground)
        .contentShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
        .accessibilityIdentifier("room-row-\(room.id)")
        .accessibilityValue(accessibilityValue)
        .foregroundStyle(Color.primary)
    }

    private var hasExpandedVoiceParticipants: Bool {
        room.type == .voice && !voiceParticipants.isEmpty
    }

    @ViewBuilder
    private var leadingIcon: some View {
        if room.type == .dm {
            DMIconView(conversation: conversation, currentUserID: currentUserID)
        } else {
            Image(systemName: symbol(for: room.type))
                .font(.title3.weight(.medium))
                .symbolRenderingMode(.hierarchical)
                .foregroundStyle(isSelected ? Color.accentColor : Color.secondary)
                .frame(width: 28, height: 28)
        }
    }

    @ViewBuilder
    private var rowBackground: some View {
        if isSelected {
            RoundedRectangle(cornerRadius: 16, style: .continuous)
                .fill(.ultraThinMaterial)
                .overlay {
                    RoundedRectangle(cornerRadius: 16, style: .continuous)
                        .stroke(.separator.opacity(0.18), lineWidth: 1)
                }
        } else if hasUnread && room.type != .voice {
            RoundedRectangle(cornerRadius: 16, style: .continuous)
                .fill(Color.accentColor.opacity(0.08))
        }
    }

    @ViewBuilder
    private var trailingIndicator: some View {
        if room.type == .voice && !voiceParticipants.isEmpty {
            HStack(spacing: 4) {
                Image(systemName: isConnectedVoiceRoom ? "waveform.circle.fill" : "person.2.fill")
                Text("\(voiceParticipants.count)")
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

    private func symbol(for roomKind: RoomKind) -> String {
        switch roomKind {
        case .voice: "speaker.wave.2"
        case .text: "number"
        case .dm: "person.crop.circle"
        }
    }

    private var accessibilityValue: String {
        if room.type == .voice && !voiceParticipants.isEmpty {
            let names = voiceParticipants.map(\.identity).joined(separator: ", ")
            return "\(voiceParticipants.count) voice participants: \(names)"
        }
        if unreadCount > 0 {
            return "\(unreadCount) unread mentions"
        }
        if hasUnread && !isSelected {
            return "Unread"
        }
        return "Read"
    }
}

private struct VoiceChannelParticipantRow: View {
    let participant: VoiceParticipant
    let user: User?
    let isSpeaking: Bool

    var body: some View {
        HStack(spacing: 10) {
            UserAvatar(user: user ?? User(id: participant.sid, username: participant.identity, createdAt: .now), size: 28)
                .overlay(
                    Circle()
                        .stroke(isSpeaking ? Color.accentColor : Color.clear, lineWidth: 2.5)
                )
            Text(participant.identity)
                .font(.callout.weight(.medium))
                .foregroundStyle(.secondary)
                .lineLimit(1)
            Spacer(minLength: 4)
            VoiceParticipantStatusIcons(participant: participant)
        }
        .padding(.vertical, 2)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

private struct VoiceParticipantStatusIcons: View {
    let participant: VoiceParticipant

    var body: some View {
        HStack(spacing: 4) {
            if participant.isMuted {
                Image(systemName: "mic.slash.fill")
                    .foregroundStyle(.red)
            }
            if participant.isDeafened {
                Image(systemName: "speaker.slash.fill")
                    .foregroundStyle(.red)
            }
            if participant.isCameraOn {
                Image(systemName: "video.fill")
                    .foregroundStyle(.green)
            }
            if participant.isScreenSharing {
                Image(systemName: "rectangle.on.rectangle")
                    .foregroundStyle(.green)
            }
        }
        .font(.caption.weight(.semibold))
        .accessibilityHidden(true)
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
    var baseURL: URL? = nil
    @Environment(\.displayScale) private var displayScale

    var body: some View {
        Group {
            if let url = resolvedAvatarURL {
                let variantURL = url.blabImageVariant(
                    fittingPixelWidth: Double(size * displayScale),
                    candidates: BlabImageVariantWidths.avatars
                )
                CachedAvatarImage(url: variantURL, fallback: initials)
            } else {
                initials
            }
        }
        .frame(width: size, height: size)
        .clipShape(Circle())
        .accessibilityHidden(true)
    }

    private var resolvedAvatarURL: URL? {
        guard let url = user.avatarURL else { return nil }
        if url.scheme != nil {
            return url
        }
        guard let baseURL else { return url }
        return URL(string: url.relativeString, relativeTo: baseURL)?.absoluteURL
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

private struct CachedAvatarImage<Fallback: View>: View {
    let url: URL
    let fallback: Fallback

    @State private var image: PlatformImage?

    var body: some View {
        Group {
            if let image {
                AvatarPlatformImageView(image: image)
            } else if let cached = AvatarImageLoader.shared.cachedImage(for: url) {
                AvatarPlatformImageView(image: cached)
            } else {
                fallback
            }
        }
        .task(id: url) {
            image = AvatarImageLoader.shared.cachedImage(for: url)
            guard image == nil else { return }
            image = await AvatarImageLoader.shared.image(for: url)
        }
    }
}

private struct AvatarPlatformImageView: View {
    let image: PlatformImage

    var body: some View {
        #if canImport(UIKit)
        Image(uiImage: image)
            .resizable()
            .scaledToFill()
        #elseif canImport(AppKit)
        Image(nsImage: image)
            .resizable()
            .scaledToFill()
        #endif
    }
}

#Preview {
    List {
        RoomRowView(room: PreviewFixtures.bootstrap.rooms[0], displayName: "general", unreadCount: 3, isSelected: false)
        RoomRowView(room: PreviewFixtures.bootstrap.rooms[0], displayName: "general", unreadCount: 0, isSelected: true)
        RoomRowView(
            room: PreviewFixtures.bootstrap.rooms[2],
            displayName: "standup",
            unreadCount: 0,
            isSelected: false,
            hasUnread: true,
            voiceParticipants: [
                VoiceParticipant(identity: "dan", sid: "user_1", isMuted: false),
                VoiceParticipant(identity: "alex", sid: "user_2", isMuted: true, isCameraOn: true),
            ],
            activeSpeakerIdentities: ["dan"],
            isConnectedVoiceRoom: true
        )
    }
}
