import SwiftUI
import BlabCore

struct MentionedUserProfileSheet: View {
    let user: User
    let isCurrentUser: Bool
    let onSendMessage: () -> Void

    private var nameplateID: String {
        user.nameplate ?? ""
    }

    private var hasNameplateArtwork: Bool {
        NameplateCatalog.artworkURL(for: nameplateID) != nil
    }

    var body: some View {
        VStack(spacing: 18) {
            nameplateCard

            Button(action: onSendMessage) {
                Label("Send Message", systemImage: "bubble.left.and.bubble.right.fill")
                    .font(.body.weight(.semibold))
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 13)
            }
            .buttonStyle(.borderedProminent)
            .disabled(isCurrentUser)
            .accessibilityHint(isCurrentUser ? "You cannot start a direct message with yourself." : "")
        }
        .padding(.horizontal, 20)
        .padding(.top, 18)
        .padding(.bottom, 18)
        .presentationDetents([.height(222), .medium])
    }

    private var nameplateCard: some View {
        HStack(spacing: 14) {
            UserAvatar(user: user, size: 52)

            Text(user.username)
                .font(.title3.weight(.bold))
                .lineLimit(1)
                .foregroundStyle(hasNameplateArtwork ? Color.white : Color.primary)
                .shadow(color: hasNameplateArtwork ? .black.opacity(0.8) : .clear, radius: 3, x: 0, y: 1)

            Spacer(minLength: 0)
        }
        .padding(14)
        .frame(maxWidth: .infinity, minHeight: 92, alignment: .leading)
        .background {
            RoundedRectangle(cornerRadius: 14, style: .continuous)
                .fill(.quinary)
                .overlay {
                    if !nameplateID.isEmpty {
                        NameplateBackgroundView(nameplateID: nameplateID)
                    }
                }
        }
        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
        .overlay {
            RoundedRectangle(cornerRadius: 14, style: .continuous)
                .stroke(.separator.opacity(0.22), lineWidth: 1)
        }
    }
}
