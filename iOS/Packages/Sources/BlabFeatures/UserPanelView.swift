import SwiftUI
import BlabCore

struct UserPanelView: View {
    @Bindable var model: AppModel

    var body: some View {
        VStack(spacing: 8) {
            if let room = model.voiceSession.activeRoom {
                VoiceStatusStrip(model: model, room: room)
            }

            HStack(spacing: 10) {
                if let user = model.selectedBootstrap?.user {
                    UserAvatar(user: user, size: 32)
                } else {
                    UserAvatar(user: User(id: "", username: "?", createdAt: .now), size: 32)
                }

                VStack(alignment: .leading, spacing: 1) {
                    Text(model.selectedBootstrap?.user.username ?? "Not signed in")
                        .font(.subheadline.weight(.medium))
                        .lineLimit(1)
                }

                Spacer()

                Menu {
                    Button("Settings") { model.presentedSheet = .userSettings }
                    Button("Log Out", role: .destructive) { Task { await model.logout() } }
                } label: {
                    Image(systemName: "gearshape.fill")
                        .foregroundStyle(.secondary)
                        .accessibilityLabel("User settings")
                }
                .buttonStyle(.plain)
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 12)
            .glassEffect(.regular, in: .capsule)
        }
        .padding(.horizontal, 12)
        .padding(.bottom, 4)
        .accessibilityIdentifier("user-panel")
    }
}

private struct VoiceStatusStrip: View {
    @Bindable var model: AppModel
    let room: Room

    var body: some View {
        HStack(spacing: 10) {
            Circle()
                .fill(statusColor)
                .frame(width: 8, height: 8)
            Button {
                Task { await model.jumpToActiveVoiceChannel() }
            } label: {
                VStack(alignment: .leading, spacing: 1) {
                    Text(room.name)
                        .font(.caption.weight(.semibold))
                        .lineLimit(1)
                    Text(model.voiceSession.status.label)
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                }
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Open voice channel \(room.name)")
            Spacer()
            Button {
                Task { await model.voiceSession.toggleMicrophone() }
            } label: {
                Image(systemName: model.voiceSession.isMicrophoneEnabled ? "mic.fill" : "mic.slash.fill")
                    .foregroundStyle(model.voiceSession.isMicrophoneEnabled ? Color.secondary : Color.red)
                    .font(.title3.weight(.semibold))
                    .frame(width: 44, height: 44)
                    .contentShape(Circle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(model.voiceSession.isMicrophoneEnabled ? "Mute microphone" : "Unmute microphone")

            Button(role: .destructive) {
                Task { await model.leaveVoice() }
            } label: {
                Image(systemName: "phone.down.fill")
                    .foregroundStyle(.red)
                    .font(.title3.weight(.semibold))
                    .frame(width: 44, height: 44)
                    .contentShape(Circle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Leave voice")
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 6)
        .background {
            RoundedRectangle(cornerRadius: 22, style: .continuous)
                .fill(.ultraThinMaterial)
                .overlay {
                    RoundedRectangle(cornerRadius: 22, style: .continuous)
                        .stroke(.separator.opacity(0.18), lineWidth: 1)
                }
        }
    }

    private var statusColor: Color {
        switch model.voiceSession.status {
        case .connected:
            .green
        case .failed:
            .red
        case .connecting, .reconnecting:
            .orange
        default:
            .secondary
        }
    }
}

#Preview {
    let model = AppModel(dependencies: .localScaffold(environment: .preview))
    model.configureForPreview()
    return UserPanelView(model: model)
}
