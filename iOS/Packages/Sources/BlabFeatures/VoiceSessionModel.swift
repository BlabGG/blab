import Foundation
import Observation
import BlabCore
@preconcurrency import LiveKit
#if os(iOS)
import AVFoundation
#endif
#if canImport(UIKit)
import UIKit
#endif

public enum VoiceConnectionStatus: Equatable, Sendable {
    case idle
    case connecting
    case connected
    case reconnecting
    case disconnecting
    case failed(String)

    public var label: String {
        switch self {
        case .idle:
            "Not connected"
        case .connecting:
            "Connecting"
        case .connected:
            "Connected"
        case .reconnecting:
            "Reconnecting"
        case .disconnecting:
            "Disconnecting"
        case .failed:
            "Connection failed"
        }
    }
}

public enum VoiceOutputMode: String, CaseIterable, Equatable, Hashable, Sendable {
    case speaker
    case phone

    var label: String {
        switch self {
        case .speaker:
            "Speaker"
        case .phone:
            "Phone"
        }
    }

    var systemImage: String {
        switch self {
        case .speaker:
            "speaker.wave.2.fill"
        case .phone:
            "iphone"
        }
    }
}

@MainActor
@Observable
public final class VoiceSessionModel {
    public private(set) var activeRoom: BlabCore.Room?
    public private(set) var status: VoiceConnectionStatus = .idle
    public private(set) var participants: [VoiceParticipant] = []
    public private(set) var activeSpeakerIdentities: Set<String> = []
    public private(set) var isMicrophoneEnabled = false
    public private(set) var isCameraEnabled = false
    public private(set) var isOutputMuted = false
    public private(set) var outputMode: VoiceOutputMode = .speaker
    public private(set) var volumePreferences: [String: Int] = [:]
    public private(set) var activeServer: SavedServer?

    @ObservationIgnored private var liveKitRoom: LiveKit.Room?
    @ObservationIgnored private let roomDelegate = VoiceRoomDelegate()
    @ObservationIgnored private var joinGeneration = 0
    @ObservationIgnored private var currentService: ServerService?
    @ObservationIgnored private var currentRoomID: String?
    @ObservationIgnored private var statusReportTask: Task<Void, Never>?
    @ObservationIgnored private var volumeSaveTasks: [String: Task<Void, Never>] = [:]
    @ObservationIgnored private var orientationObserver: NSObjectProtocol?

    public init() {
        roomDelegate.owner = self
    }

    func configureActiveSessionForPreview(room: BlabCore.Room, server: SavedServer) {
        activeRoom = room
        activeServer = server
        currentRoomID = room.id
        status = .connected
        participants = [
            VoiceParticipant(identity: server.username, sid: server.userID, isMuted: false),
        ]
        isMicrophoneEnabled = true
    }

    public var isActive: Bool {
        activeRoom != nil
    }

    var videoTiles: [VoiceVideoTile] {
        guard let liveKitRoom else { return [] }

        var tiles: [VoiceVideoTile] = []

        appendVideoTiles(
            from: liveKitRoom.localParticipant,
            identity: liveKitRoom.localParticipant.identity?.stringValue ?? activeServer?.username ?? "You",
            isLocal: true,
            to: &tiles
        )

        for participant in liveKitRoom.remoteParticipants.values {
            appendVideoTiles(
                from: participant,
                identity: participant.identity?.stringValue ?? participant.sid?.stringValue ?? "Unknown",
                isLocal: false,
                to: &tiles
            )
        }

        return tiles.sorted()
    }

    public func participantVolume(identity: String) -> Int {
        volumePreferences[identity] ?? 100
    }

    public func join(room: BlabCore.Room, server: SavedServer, service: ServerService) async {
        if activeRoom?.id == room.id, activeServer?.id == server.id, case .connected = status {
            return
        }

        if activeRoom?.id != room.id || activeServer?.id != server.id {
            await leave()
        }

        joinGeneration += 1
        let generation = joinGeneration
        activeRoom = room
        currentRoomID = room.id
        activeServer = server
        currentService = service
        status = .connecting
        participants = [
            VoiceParticipant(
                identity: server.username,
                sid: server.userID,
                isMuted: false
            ),
        ]
        activeSpeakerIdentities = []
        isMicrophoneEnabled = false
        isCameraEnabled = false

        if ProcessInfo.processInfo.environment["BLAB_IOS_SCREENSHOT_MODE"] == "1" {
            let companionName = ProcessInfo.processInfo.environment["BLAB_IOS_SCREENSHOT_VOICE_COMPANION"] ?? "Jordan"
            status = .connected
            participants = [
                VoiceParticipant(identity: server.username, sid: server.userID, isMuted: false, isCameraOn: true),
                VoiceParticipant(identity: companionName, sid: "PA_ios_companion", isMuted: true, isScreenSharing: true),
            ]
            activeSpeakerIdentities = [server.username]
            isMicrophoneEnabled = true
            isCameraEnabled = true
            try? await service.joinVoice(roomID: room.id, server: server)
            return
        }

        do {
            async let tokenResponse = service.voiceToken(roomName: room.name, server: server)
            async let volumePreferences = bestEffortVoiceVolumePreferences {
                try await service.listVolumePreferences(server: server)
            }
            let token = try await tokenResponse
            let prefs = await volumePreferences
            guard generation == joinGeneration else { return }

            self.volumePreferences = Dictionary(uniqueKeysWithValues: prefs.map { ($0.targetUsername, $0.volume) })

            let audioPublishOptions = AudioPublishOptions(encoding: audioEncoding(for: room.audioQuality))
            let roomOptions = RoomOptions(defaultAudioPublishOptions: audioPublishOptions)
            let lkRoom = LiveKit.Room(delegate: roomDelegate, roomOptions: roomOptions)
            liveKitRoom = lkRoom

            try await lkRoom.connect(url: token.wsURL, token: token.token, roomOptions: roomOptions)
            guard generation == joinGeneration else {
                await lkRoom.disconnect()
                return
            }

            try await lkRoom.localParticipant.setMicrophone(enabled: true, publishOptions: audioPublishOptions)
            try? await service.joinVoice(roomID: room.id, server: server)

            isMicrophoneEnabled = true
            status = .connected
            syncParticipants(from: lkRoom)
            applySavedVolumes()
            applyOutputMode()
            scheduleTrackStatusReport()
        } catch {
            guard generation == joinGeneration else { return }
            status = .failed(error.localizedDescription)
            activeRoom = nil
            currentRoomID = nil
            activeServer = nil
            currentService = nil
            participants = []
            liveKitRoom = nil
        }
    }

    public func leave() async {
        joinGeneration += 1
        statusReportTask?.cancel()
        statusReportTask = nil
        volumeSaveTasks.values.forEach { $0.cancel() }
        volumeSaveTasks = [:]
        stopCameraOrientationObservation()

        let roomID = currentRoomID
        let server = activeServer
        let service = currentService
        let lkRoom = liveKitRoom

        status = activeRoom == nil ? .idle : .disconnecting
        activeRoom = nil
        currentRoomID = nil
        activeServer = nil
        currentService = nil
        liveKitRoom = nil
        participants = []
        activeSpeakerIdentities = []
        isMicrophoneEnabled = false
        isCameraEnabled = false
        isOutputMuted = false
        outputMode = .speaker
        clearOutputRouteOverride()

        if let roomID, let server, let service {
            try? await service.leaveVoice(roomID: roomID, server: server)
        }

        if let lkRoom {
            await lkRoom.disconnect()
        }

        status = .idle
    }

    public func setMicrophoneEnabled(_ enabled: Bool) async {
        guard let lkRoom = liveKitRoom else { return }
        do {
            try await lkRoom.localParticipant.setMicrophone(enabled: enabled)
            isMicrophoneEnabled = enabled
            syncParticipants(from: lkRoom)
            scheduleTrackStatusReport()
        } catch {
            status = .failed(error.localizedDescription)
        }
    }

    public func toggleMicrophone() async {
        await setMicrophoneEnabled(!isMicrophoneEnabled)
    }

    public func toggleOutputMuted() async {
        if !isOutputMuted {
            await setMicrophoneEnabled(false)
        }
        isOutputMuted.toggle()
        applySavedVolumes()
        scheduleTrackStatusReport()
    }

    public func setOutputMode(_ mode: VoiceOutputMode) {
        outputMode = mode
        applyOutputMode()
    }

    public func toggleOutputMode() {
        setOutputMode(outputMode == .speaker ? .phone : .speaker)
    }

    public func toggleCamera() async {
        guard let lkRoom = liveKitRoom else { return }
        do {
            let nextEnabled = !isCameraEnabled
            try await lkRoom.localParticipant.setCamera(enabled: nextEnabled)
            isCameraEnabled = nextEnabled
            if nextEnabled {
                startCameraOrientationObservation()
                await publishLocalCameraOrientation()
            } else {
                stopCameraOrientationObservation()
            }
            syncParticipants(from: lkRoom)
            scheduleTrackStatusReport()
        } catch {
            status = .failed(error.localizedDescription)
        }
    }

    public func setParticipantVolume(identity: String, volume: Int) {
        let bounded = min(200, max(0, volume))
        volumePreferences[identity] = bounded
        applyVolume(identity: identity, volume: bounded)

        volumeSaveTasks[identity]?.cancel()
        volumeSaveTasks[identity] = Task { [weak self] in
            try? await Task.sleep(for: .milliseconds(500))
            guard !Task.isCancelled else { return }
            await self?.saveVolume(identity: identity, volume: bounded)
        }
    }

    public func updateParticipants(_ participants: [VoiceParticipant], for roomID: String) {
        guard activeRoom?.id == roomID else { return }
        guard ProcessInfo.processInfo.environment["BLAB_IOS_SCREENSHOT_MODE"] != "1" else { return }
        mergeParticipants(participants)
    }

    public func applyVoiceParticipantJoined(_ payload: VoiceParticipantPayload) {
        guard activeRoom?.id == payload.roomID else { return }
        if !participants.contains(where: { $0.identity == payload.identity }) {
            participants.append(VoiceParticipant(identity: payload.identity, sid: payload.identity))
        }
    }

    public func applyVoiceParticipantLeft(_ payload: VoiceParticipantPayload) {
        guard activeRoom?.id == payload.roomID else { return }
        participants.removeAll { $0.identity == payload.identity }
        activeSpeakerIdentities.remove(payload.identity)
    }

    public func applyVoiceTrackStatus(_ payload: VoiceTrackStatusPayload) {
        guard activeRoom?.id == payload.roomID else { return }
        upsertParticipant(
            VoiceParticipant(
                identity: payload.identity,
                sid: payload.identity,
                isMuted: payload.isMuted,
                isCameraOn: payload.isCameraOn,
                isScreenSharing: payload.isScreenSharing,
                isDeafened: payload.isDeafened
            )
        )
    }

    func handleRoomStateChanged(_ state: ConnectionState) {
        switch state {
        case .connected:
            status = .connected
        case .connecting:
            status = .connecting
        case .reconnecting:
            status = .reconnecting
        case .disconnecting:
            status = .disconnecting
        case .disconnected:
            if activeRoom != nil {
                clearActiveSession(status: .idle)
            }
        }
    }

    func handleRoomDisconnected(error: Error?) {
        if let error, activeRoom != nil {
            clearActiveSession(status: .failed(error.localizedDescription))
        } else if activeRoom != nil {
            clearActiveSession(status: .idle)
        }
    }

    func syncParticipants() {
        guard let liveKitRoom else { return }
        syncParticipants(from: liveKitRoom)
        applySavedVolumes()
    }

    func updateActiveSpeakers(_ speakers: [Participant]) {
        activeSpeakerIdentities = Set(speakers.compactMap { $0.identity?.stringValue })
    }

    private func syncParticipants(from lkRoom: LiveKit.Room) {
        let local = lkRoom.localParticipant
        var next: [VoiceParticipant] = [
            VoiceParticipant(
                identity: local.identity?.stringValue ?? activeServer?.username ?? "You",
                sid: local.sid?.stringValue ?? activeServer?.userID ?? "local",
                isMuted: !isMicrophoneEnabled,
                isCameraOn: isCameraEnabled,
                isScreenSharing: false,
                isDeafened: isOutputMuted
            ),
        ]

        next.append(contentsOf: lkRoom.remoteParticipants.values.map { participant in
            participantSnapshot(participant)
        })

        mergeParticipants(next)
    }

    private func participantSnapshot(_ participant: RemoteParticipant) -> VoiceParticipant {
        let mic = trackPublication(for: participant, source: .microphone)
        let camera = trackPublication(for: participant, source: .camera)
        let screen = trackPublication(for: participant, source: .screenShareVideo)
        return VoiceParticipant(
            identity: participant.identity?.stringValue ?? participant.sid?.stringValue ?? "Unknown",
            sid: participant.sid?.stringValue ?? participant.identity?.stringValue ?? UUID().uuidString,
            isMuted: mic?.isMuted ?? true,
            isCameraOn: camera.map { !$0.isMuted } ?? false,
            isScreenSharing: screen.map { !$0.isMuted } ?? false,
            isDeafened: participants.first(where: { $0.identity == participant.identity?.stringValue })?.isDeafened ?? false
        )
    }

    private func trackPublication(for participant: Participant, source: Track.Source) -> TrackPublication? {
        participant.trackPublications.values.first { publication in
            if publication.source == source {
                return true
            }
            if publication.source == .unknown {
                return (source == .microphone && publication.kind == .audio) ||
                    (source == .camera && publication.kind == .video && publication.name != Track.screenShareVideoName) ||
                    (source == .screenShareVideo && publication.kind == .video && publication.name == Track.screenShareVideoName) ||
                    (source == .screenShareAudio && publication.kind == .audio && publication.name == Track.screenShareVideoName)
            }
            return false
        }
    }

    private func appendVideoTiles(
        from participant: Participant,
        identity: String,
        isLocal: Bool,
        to tiles: inout [VoiceVideoTile]
    ) {
        appendVideoTile(
            from: participant,
            source: .screenShareVideo,
            kind: .screenShare,
            identity: identity,
            isLocal: isLocal,
            to: &tiles
        )
        appendVideoTile(
            from: participant,
            source: .camera,
            kind: .camera,
            identity: identity,
            isLocal: isLocal,
            to: &tiles
        )
    }

    private func appendVideoTile(
        from participant: Participant,
        source: Track.Source,
        kind: VoiceVideoTile.Kind,
        identity: String,
        isLocal: Bool,
        to tiles: inout [VoiceVideoTile]
    ) {
        guard let publication = trackPublication(for: participant, source: source),
              !publication.isMuted,
              let track = publication.track as? VideoTrack
        else { return }

        tiles.append(
            VoiceVideoTile(
                id: publication.sid.stringValue,
                identity: identity,
                track: track,
                kind: kind,
                isLocal: isLocal,
                orientation: kind == .camera ? cameraOrientation(for: participant, isLocal: isLocal) : .landscape,
                isSpeaking: activeSpeakerIdentities.contains(identity)
            )
        )
    }

    private func cameraOrientation(for participant: Participant, isLocal: Bool) -> VoiceVideoOrientation {
        if isLocal, isCameraEnabled {
            return currentCameraOrientation
        }
        return VoiceVideoOrientation(rawValue: participant.attributes[cameraOrientationAttributeKey] ?? "") ?? .landscape
    }

    private func mergeParticipants(_ incoming: [VoiceParticipant]) {
        participants = mergedVoiceParticipants(
            existing: participants,
            incoming: incoming,
            currentUsername: activeServer?.username
        )
    }

    private func upsertParticipant(_ participant: VoiceParticipant) {
        if let index = participants.firstIndex(where: { $0.identity == participant.identity }) {
            let existing = participants[index]
            participants[index] = VoiceParticipant(
                identity: existing.identity,
                sid: existing.sid,
                isMuted: participant.isMuted,
                isCameraOn: participant.isCameraOn,
                isScreenSharing: participant.isScreenSharing,
                isDeafened: participant.isDeafened
            )
        } else {
            participants.append(participant)
        }
    }

    private func clearActiveSession(status terminalStatus: VoiceConnectionStatus) {
        joinGeneration += 1
        statusReportTask?.cancel()
        statusReportTask = nil
        volumeSaveTasks.values.forEach { $0.cancel() }
        volumeSaveTasks = [:]
        stopCameraOrientationObservation()

        activeRoom = nil
        currentRoomID = nil
        activeServer = nil
        currentService = nil
        liveKitRoom = nil
        participants = []
        activeSpeakerIdentities = []
        isMicrophoneEnabled = false
        isCameraEnabled = false
        isOutputMuted = false
        outputMode = .speaker
        clearOutputRouteOverride()
        status = terminalStatus
    }

    private func scheduleTrackStatusReport() {
        statusReportTask?.cancel()
        statusReportTask = Task { [weak self] in
            try? await Task.sleep(for: .milliseconds(500))
            guard !Task.isCancelled else { return }
            await self?.reportLocalTrackStatus()
        }
    }

    private func reportLocalTrackStatus() async {
        guard let roomID = currentRoomID,
              let server = activeServer,
              let service = currentService,
              let identity = activeServer?.username
        else { return }

        let status = VoiceTrackStatus(
            identity: identity,
            isMuted: !isMicrophoneEnabled,
            isCameraOn: isCameraEnabled,
            isScreenSharing: false,
            isDeafened: isOutputMuted
        )
        try? await service.reportVoiceTrackStatus(roomID: roomID, status: status, server: server)
    }

    private func startCameraOrientationObservation() {
        #if canImport(UIKit)
        guard orientationObserver == nil else { return }
        UIDevice.current.beginGeneratingDeviceOrientationNotifications()
        orientationObserver = NotificationCenter.default.addObserver(
            forName: UIDevice.orientationDidChangeNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            Task { @MainActor [weak self] in
                guard let self, self.isCameraEnabled else { return }
                await self.publishLocalCameraOrientation()
                self.syncParticipants()
            }
        }
        #endif
    }

    private func stopCameraOrientationObservation() {
        #if canImport(UIKit)
        if let orientationObserver {
            NotificationCenter.default.removeObserver(orientationObserver)
            self.orientationObserver = nil
        }
        UIDevice.current.endGeneratingDeviceOrientationNotifications()
        #endif
    }

    private func publishLocalCameraOrientation() async {
        guard let lkRoom = liveKitRoom else { return }
        try? await lkRoom.localParticipant.set(attributes: [
            cameraOrientationAttributeKey: currentCameraOrientation.rawValue,
        ])
    }

    private var currentCameraOrientation: VoiceVideoOrientation {
        #if canImport(UIKit)
        switch UIDevice.current.orientation {
        case .portrait, .portraitUpsideDown:
            return .portrait
        case .landscapeLeft, .landscapeRight:
            return .landscape
        default:
            break
        }

        let interfaceOrientation = UIApplication.shared.connectedScenes
            .compactMap { ($0 as? UIWindowScene)?.interfaceOrientation }
            .first { $0 != .unknown }

        switch interfaceOrientation {
        case .portrait, .portraitUpsideDown:
            return .portrait
        case .landscapeLeft, .landscapeRight:
            return .landscape
        default:
            let bounds = UIScreen.main.bounds
            return bounds.height > bounds.width ? .portrait : .landscape
        }
        #else
        return .landscape
        #endif
    }

    private func applySavedVolumes() {
        guard let liveKitRoom else { return }
        for participant in liveKitRoom.remoteParticipants.values {
            let identity = participant.identity?.stringValue ?? ""
            let volume = isOutputMuted ? 0 : volumePreferences[identity, default: 100]
            applyVolume(participant: participant, volume: volume)
        }
    }

    private func applyVolume(identity: String, volume: Int) {
        guard !isOutputMuted,
              let participant = liveKitRoom?.remoteParticipants.values.first(where: { $0.identity?.stringValue == identity })
        else { return }
        applyVolume(participant: participant, volume: volume)
    }

    private func applyVolume(participant: RemoteParticipant, volume: Int) {
        let normalized = Double(volume) / 100.0
        for publication in participant.audioTracks {
            if let track = publication.track as? RemoteAudioTrack {
                track.volume = normalized
            }
        }
    }

    private func saveVolume(identity: String, volume: Int) async {
        guard let service = currentService, let server = activeServer else { return }
        try? await service.setVolumePreference(targetUsername: identity, volume: volume, server: server)
    }

    private func applyOutputMode() {
        #if os(iOS)
        let session = AVAudioSession.sharedInstance()
        do {
            var options: AVAudioSession.CategoryOptions = [.allowBluetooth, .allowBluetoothA2DP]
            if outputMode == .speaker {
                options.insert(.defaultToSpeaker)
            }
            try session.setCategory(.playAndRecord, mode: .voiceChat, options: options)
            try session.setActive(true)
            try session.overrideOutputAudioPort(outputMode == .speaker ? .speaker : .none)
        } catch {
            // Route changes are best-effort so a failed hardware override does not drop the call.
        }
        #endif
    }

    private func clearOutputRouteOverride() {
        #if os(iOS)
        try? AVAudioSession.sharedInstance().overrideOutputAudioPort(.none)
        #endif
    }

    private func audioEncoding(for quality: String?) -> AudioEncoding {
        switch quality {
        case "low":
            AudioEncoding(maxBitrate: 24_000)
        case "high":
            AudioEncoding(maxBitrate: 96_000)
        default:
            AudioEncoding(maxBitrate: 48_000)
        }
    }
}

private let cameraOrientationAttributeKey = "blab.cameraOrientation"

enum VoiceVideoOrientation: String {
    case landscape
    case portrait
}

struct VoiceVideoTile: Identifiable {
    enum Kind {
        case camera
        case screenShare
    }

    let id: String
    let identity: String
    let track: VideoTrack
    let kind: Kind
    let isLocal: Bool
    let orientation: VoiceVideoOrientation
    let isSpeaking: Bool
}

extension VoiceVideoTile: Comparable {
    static func == (lhs: VoiceVideoTile, rhs: VoiceVideoTile) -> Bool {
        lhs.id == rhs.id
    }

    static func < (lhs: VoiceVideoTile, rhs: VoiceVideoTile) -> Bool {
        if lhs.kind != rhs.kind {
            return lhs.kind == .screenShare
        }
        if lhs.isLocal != rhs.isLocal {
            return lhs.isLocal
        }
        return lhs.identity.localizedCaseInsensitiveCompare(rhs.identity) == .orderedAscending
    }
}

func bestEffortVoiceVolumePreferences(
    _ load: @escaping @Sendable () async throws -> [VolumePreference]
) async -> [VolumePreference] {
    (try? await load()) ?? []
}

func mergedVoiceParticipants(
    existing: [VoiceParticipant],
    incoming: [VoiceParticipant],
    currentUsername: String?
) -> [VoiceParticipant] {
    let existingByIdentity = Dictionary(uniqueKeysWithValues: existing.map { ($0.identity, $0) })
    var byIdentity: [String: VoiceParticipant] = [:]
    for participant in incoming {
        let existing = existingByIdentity[participant.identity]
        byIdentity[participant.identity] = VoiceParticipant(
            identity: participant.identity,
            sid: participant.sid,
            isMuted: participant.isMuted,
            isCameraOn: participant.isCameraOn,
            isScreenSharing: participant.isScreenSharing,
            isDeafened: participant.isDeafened || (existing?.isDeafened ?? false)
        )
    }
    return byIdentity.values.sorted {
        if $0.identity == currentUsername { return true }
        if $1.identity == currentUsername { return false }
        return $0.identity.localizedCaseInsensitiveCompare($1.identity) == .orderedAscending
    }
}

private final class VoiceRoomDelegate: NSObject, RoomDelegate, @unchecked Sendable {
    weak var owner: VoiceSessionModel?

    nonisolated func room(_ room: LiveKit.Room, didUpdateConnectionState connectionState: ConnectionState, from oldConnectionState: ConnectionState) {
        Task { @MainActor [weak owner] in
            owner?.handleRoomStateChanged(connectionState)
        }
    }

    nonisolated func room(_ room: LiveKit.Room, didDisconnectWithError error: LiveKitError?) {
        Task { @MainActor [weak owner] in
            owner?.handleRoomDisconnected(error: error)
        }
    }

    nonisolated func room(_ room: LiveKit.Room, participantDidConnect participant: RemoteParticipant) {
        Task { @MainActor [weak owner] in
            owner?.syncParticipants()
        }
    }

    nonisolated func room(_ room: LiveKit.Room, participantDidDisconnect participant: RemoteParticipant) {
        Task { @MainActor [weak owner] in
            owner?.syncParticipants()
        }
    }

    nonisolated func room(_ room: LiveKit.Room, didUpdateSpeakingParticipants participants: [Participant]) {
        Task { @MainActor [weak owner] in
            owner?.updateActiveSpeakers(participants)
        }
    }

    nonisolated func room(_ room: LiveKit.Room, participant: Participant, trackPublication: TrackPublication, didUpdateIsMuted isMuted: Bool) {
        Task { @MainActor [weak owner] in
            owner?.syncParticipants()
        }
    }

    nonisolated func room(_ room: LiveKit.Room, participant: Participant, didUpdateAttributes attributes: [String: String]) {
        Task { @MainActor [weak owner] in
            owner?.syncParticipants()
        }
    }

    nonisolated func room(_ room: LiveKit.Room, participant: LocalParticipant, didPublishTrack publication: LocalTrackPublication) {
        Task { @MainActor [weak owner] in
            owner?.syncParticipants()
        }
    }

    nonisolated func room(_ room: LiveKit.Room, participant: LocalParticipant, didUnpublishTrack publication: LocalTrackPublication) {
        Task { @MainActor [weak owner] in
            owner?.syncParticipants()
        }
    }

    nonisolated func room(_ room: LiveKit.Room, participant: RemoteParticipant, didPublishTrack publication: RemoteTrackPublication) {
        Task { @MainActor [weak owner] in
            owner?.syncParticipants()
        }
    }

    nonisolated func room(_ room: LiveKit.Room, participant: RemoteParticipant, didUnpublishTrack publication: RemoteTrackPublication) {
        Task { @MainActor [weak owner] in
            owner?.syncParticipants()
        }
    }

    nonisolated func room(_ room: LiveKit.Room, participant: RemoteParticipant, didSubscribeTrack publication: RemoteTrackPublication) {
        Task { @MainActor [weak owner] in
            owner?.syncParticipants()
        }
    }

    nonisolated func room(_ room: LiveKit.Room, participant: RemoteParticipant, didUnsubscribeTrack publication: RemoteTrackPublication) {
        Task { @MainActor [weak owner] in
            owner?.syncParticipants()
        }
    }
}
