import SwiftUI
import BlabCore
import LiveKit

struct VoiceRoomView: View {
    @Bindable var model: AppModel
    let room: BlabCore.Room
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

    private var videoTiles: [VoiceVideoTile] {
        guard voice.activeRoom?.id == room.id else { return [] }
        return voice.videoTiles
    }

    private var audioOnlyParticipants: [VoiceParticipant] {
        let videoIdentities = Set(videoTiles.map(\.identity))
        return participants.filter { !videoIdentities.contains($0.identity) }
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
                ScrollView {
                    VStack(alignment: .leading, spacing: 18) {
                        if !videoTiles.isEmpty {
                            VideoParticipantsSection(tiles: videoTiles)
                        }

                        VoiceParticipantSection(
                            title: videoTiles.isEmpty ? "In Call" : "Audio Only",
                            participants: videoTiles.isEmpty ? participants : audioOnlyParticipants,
                            currentUsername: model.selectedBootstrap?.user.username,
                            activeSpeakerIdentities: voice.activeSpeakerIdentities,
                            userProvider: user,
                            onParticipantSelected: { participant in
                                volumeParticipant = participant
                            }
                        )
                    }
                    .padding(.horizontal, 16)
                    .padding(.vertical, 14)
                }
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

private struct VideoParticipantsSection: View {
    let tiles: [VoiceVideoTile]

    private var screenShareTiles: [VoiceVideoTile] {
        tiles.filter { $0.kind == .screenShare }
    }

    private var cameraTiles: [VoiceVideoTile] {
        tiles.filter { $0.kind == .camera }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Video")
                .font(.caption.weight(.semibold))
                .foregroundStyle(.secondary)
                .textCase(.uppercase)

            ForEach(screenShareTiles) { tile in
                VoiceVideoTileView(tile: tile)
                    .aspectRatio(16 / 9, contentMode: .fit)
            }

            if !cameraTiles.isEmpty {
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 160), spacing: 12)], spacing: 12) {
                    ForEach(cameraTiles) { tile in
                        VoiceVideoTileView(tile: tile)
                            .aspectRatio(tile.orientation == .portrait ? 9.0 / 16.0 : 16.0 / 9.0, contentMode: .fit)
                            .frame(maxHeight: tile.orientation == .portrait ? 420 : nil)
                    }
                }
            }
        }
    }
}

private struct VoiceVideoTileView: View {
    let tile: VoiceVideoTile

    var body: some View {
        ZStack(alignment: .bottomLeading) {
            SwiftUIVideoView(
                tile.track,
                layoutMode: tile.kind == .screenShare ? .fit : .fill,
                mirrorMode: tile.isLocal && tile.kind == .camera ? .auto : .off
            )
            .background(Color.black)

            LinearGradient(
                colors: [.clear, .black.opacity(0.62)],
                startPoint: .top,
                endPoint: .bottom
            )
            .frame(height: 72)
            .frame(maxHeight: .infinity, alignment: .bottom)

            HStack(spacing: 6) {
                if tile.kind == .screenShare {
                    Image(systemName: "rectangle.on.rectangle")
                }
                Text(tile.kind == .screenShare ? "\(tile.identity)'s screen" : tile.identity)
                    .lineLimit(1)
            }
            .font(.caption.weight(.semibold))
            .foregroundStyle(.white)
            .padding(.horizontal, 10)
            .padding(.vertical, 7)
        }
        .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
        .overlay {
            RoundedRectangle(cornerRadius: 8, style: .continuous)
                .stroke(tile.isSpeaking ? Color.green : Color.secondary.opacity(0.2), lineWidth: tile.isSpeaking ? 3 : 1)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(tile.kind == .screenShare ? "\(tile.identity) screen share" : "\(tile.identity) video")
    }
}

private struct VoiceParticipantSection: View {
    let title: String
    let participants: [VoiceParticipant]
    let currentUsername: String?
    let activeSpeakerIdentities: Set<String>
    let userProvider: (String) -> User?
    let onParticipantSelected: (VoiceParticipant) -> Void

    var body: some View {
        if !participants.isEmpty {
            VStack(alignment: .leading, spacing: 8) {
                Text(title)
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(.secondary)
                    .textCase(.uppercase)

                VStack(spacing: 0) {
                    ForEach(participants) { participant in
                        VoiceParticipantRow(
                            participant: participant,
                            user: userProvider(participant.identity),
                            isSpeaking: activeSpeakerIdentities.contains(participant.identity),
                            isLocal: participant.identity == currentUsername
                        )
                        .contentShape(Rectangle())
                        .onTapGesture {
                            if participant.identity != currentUsername {
                                onParticipantSelected(participant)
                            }
                        }

                        if participant.id != participants.last?.id {
                            Divider()
                                .padding(.leading, 46)
                        }
                    }
                }
                .padding(.horizontal, 12)
                .padding(.vertical, 6)
                .background(.background)
                .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
            }
        }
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
        HStack(spacing: 10) {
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

            #if os(iOS)
            Menu {
                Picker("Audio Output", selection: outputModeBinding) {
                    ForEach(VoiceOutputMode.allCases, id: \.self) { mode in
                        Label(mode.label, systemImage: mode.systemImage)
                            .tag(mode)
                    }
                }
            } label: {
                Image(systemName: "airplayaudio")
                    .font(.title3.weight(.semibold))
                    .frame(width: 46, height: 46)
                    .background(Circle().fill(Color.secondary.opacity(0.14)))
                    .foregroundStyle(.primary)
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Audio output")
            .accessibilityValue(voice.outputMode.label)
            #endif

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
                    .frame(width: 46, height: 46)
                    .background(Circle().fill(Color.red))
                    .foregroundStyle(.white)
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Leave voice")
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 12)
        .background(.background)
    }

    private var outputModeBinding: Binding<VoiceOutputMode> {
        Binding {
            voice.outputMode
        } set: { mode in
            voice.setOutputMode(mode)
        }
    }

    private func controlButton(systemImage: String, tint: Color, accessibilityLabel: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: systemImage)
                .font(.title3.weight(.semibold))
                .frame(width: 46, height: 46)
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
