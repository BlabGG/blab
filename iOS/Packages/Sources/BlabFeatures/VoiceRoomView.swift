import SwiftUI
import BlabCore

struct VoiceRoomView: View {
    @Bindable var model: AppModel
    let room: Room
    @State private var volumeParticipant: VoiceParticipant?

    private var voice: VoiceSessionModel {
        model.voiceSession
    }

    private var participants: [VoiceParticipant] {
        if voice.activeRoom?.id == room.id {
            return voice.participants
        }
        return model.voiceParticipantsByRoom[room.id] ?? []
    }

    var body: some View {
        VStack(spacing: 0) {
            header
            participantList
            VoiceControlBar(model: model)
        }
        .background(Color.secondary.opacity(0.08))
        .sheet(item: $volumeParticipant) { participant in
            ParticipantVolumeSheet(model: model, participant: participant)
                .presentationDetents([.height(180)])
        }
    }

    private var header: some View {
        HStack(spacing: 12) {
            Image(systemName: "speaker.wave.2.fill")
                .font(.title3)
                .foregroundStyle(.secondary)
            VStack(alignment: .leading, spacing: 3) {
                Text(room.name)
                    .font(.headline)
                    .lineLimit(1)
                Text(statusText)
                    .font(.caption)
                    .foregroundStyle(statusColor)
            }
            Spacer()
        }
        .padding(.horizontal, 18)
        .padding(.vertical, 14)
        .background(.background)
    }

    private var participantList: some View {
        Group {
            if participants.isEmpty && voice.status == .connecting {
                ProgressView("Connecting")
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else if participants.isEmpty {
                ContentUnavailableView("No One Here", systemImage: "person.2.slash", description: Text("Join the channel to start voice."))
            } else {
                List {
                    Section("In Call") {
                        ForEach(participants) { participant in
                            VoiceParticipantRow(
                                participant: participant,
                                user: user(for: participant.identity),
                                isSpeaking: voice.activeSpeakerIdentities.contains(participant.identity),
                                isLocal: participant.identity == model.selectedBootstrap?.user.username
                            )
                            .contentShape(Rectangle())
                            .onTapGesture {
                                if participant.identity != model.selectedBootstrap?.user.username {
                                    volumeParticipant = participant
                                }
                            }
                        }
                    }
                }
                .listStyle(.plain)
            }
        }
    }

    private var statusText: String {
        switch voice.status {
        case .failed(let message):
            message
        default:
            voice.status.label
        }
    }

    private var statusColor: Color {
        switch voice.status {
        case .connected:
            .green
        case .failed:
            .red
        case .reconnecting, .connecting:
            .orange
        default:
            .secondary
        }
    }

    private func user(for identity: String) -> User? {
        model.selectedBootstrap?.users.first { $0.username == identity }
    }
}

private struct VoiceParticipantRow: View {
    let participant: VoiceParticipant
    let user: User?
    let isSpeaking: Bool
    let isLocal: Bool

    var body: some View {
        HStack(spacing: 12) {
            UserAvatar(user: user ?? User(id: participant.sid, username: participant.identity, createdAt: .now), size: 34)
                .overlay {
                    Circle()
                        .stroke(isSpeaking ? Color.green : Color.clear, lineWidth: 3)
                        .padding(-3)
                }

            VStack(alignment: .leading, spacing: 2) {
                Text(participant.identity)
                    .font(.subheadline.weight(.medium))
                    .lineLimit(1)
                if isLocal {
                    Text("You")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                }
            }

            Spacer()

            HStack(spacing: 8) {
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
            .font(.caption)
        }
        .padding(.vertical, 4)
    }
}

private struct VoiceControlBar: View {
    @Bindable var model: AppModel
    @Environment(\.dismiss) private var dismiss

    private var voice: VoiceSessionModel {
        model.voiceSession
    }

    var body: some View {
        HStack(spacing: 14) {
            controlButton(
                systemImage: voice.isMicrophoneEnabled ? "mic.fill" : "mic.slash.fill",
                tint: voice.isMicrophoneEnabled ? .primary : .red,
                accessibilityLabel: voice.isMicrophoneEnabled ? "Mute microphone" : "Unmute microphone"
            ) {
                Task { await voice.toggleMicrophone() }
            }

            controlButton(
                systemImage: voice.isOutputMuted ? "speaker.slash.fill" : "speaker.wave.2.fill",
                tint: voice.isOutputMuted ? .red : .primary,
                accessibilityLabel: voice.isOutputMuted ? "Unmute output" : "Mute output"
            ) {
                Task { await voice.toggleOutputMuted() }
            }

            controlButton(
                systemImage: voice.isCameraEnabled ? "video.fill" : "video.slash.fill",
                tint: voice.isCameraEnabled ? .green : .primary,
                accessibilityLabel: voice.isCameraEnabled ? "Turn camera off" : "Turn camera on"
            ) {
                Task { await voice.toggleCamera() }
            }

            Spacer()

            Button(role: .destructive) {
                Task {
                    await model.leaveVoice()
                    dismiss()
                }
            } label: {
                Image(systemName: "phone.down.fill")
                    .font(.title3.weight(.semibold))
                    .frame(width: 48, height: 48)
                    .background(Circle().fill(Color.red))
                    .foregroundStyle(.white)
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Leave voice")
        }
        .padding(.horizontal, 18)
        .padding(.vertical, 12)
        .background(.background)
    }

    private func controlButton(systemImage: String, tint: Color, accessibilityLabel: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: systemImage)
                .font(.title3.weight(.semibold))
                .frame(width: 48, height: 48)
                .background(Circle().fill(Color.secondary.opacity(0.14)))
                .foregroundStyle(tint)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(accessibilityLabel)
    }
}

private struct ParticipantVolumeSheet: View {
    @Bindable var model: AppModel
    let participant: VoiceParticipant

    private var volumeBinding: Binding<Double> {
        Binding {
            Double(model.voiceSession.participantVolume(identity: participant.identity))
        } set: { value in
            model.voiceSession.setParticipantVolume(identity: participant.identity, volume: Int(value.rounded()))
        }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            Text(participant.identity)
                .font(.headline)
                .lineLimit(1)
            HStack {
                Image(systemName: "speaker.fill")
                    .foregroundStyle(.secondary)
                Slider(value: volumeBinding, in: 0...200, step: 5)
                Text("\(Int(volumeBinding.wrappedValue))%")
                    .font(.caption.monospacedDigit())
                    .foregroundStyle(.secondary)
                    .frame(width: 48, alignment: .trailing)
            }
        }
        .padding()
    }
}

#Preview {
    let model = AppModel(dependencies: .localScaffold(environment: .preview))
    model.configureForPreview(roomID: "room_voice", messages: nil)
    return NavigationStack {
        VoiceRoomView(model: model, room: PreviewFixtures.bootstrap.rooms[2])
    }
}
