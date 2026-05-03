import XCTest
import Foundation
import BlabCore
@testable import BlabFeatures

final class VoiceSessionModelTests: XCTestCase {
    @MainActor
    func testVoiceOutputModeDefaultsToSpeakerAndCanSwitchToPhone() {
        let model = VoiceSessionModel()

        XCTAssertEqual(model.outputMode, .speaker)

        model.setOutputMode(.phone)

        XCTAssertEqual(model.outputMode, .phone)
    }

    func testBestEffortVoiceVolumePreferencesReturnsLoadedPreferences() async {
        let preferences = await bestEffortVoiceVolumePreferences {
            [VolumePreference(targetUsername: "alice", volume: 72)]
        }

        XCTAssertEqual(preferences, [VolumePreference(targetUsername: "alice", volume: 72)])
    }

    func testBestEffortVoiceVolumePreferencesFallsBackWhenLoadingFails() async {
        let preferences = await bestEffortVoiceVolumePreferences {
            throw URLError(.badServerResponse)
        }

        XCTAssertEqual(preferences, [])
    }

    func testMergedVoiceParticipantsDropsMissingIdentitiesAndPreservesLocalDeafenState() {
        let existing = [
            VoiceParticipant(identity: "dan", sid: "local", isMuted: false),
            VoiceParticipant(identity: "alex", sid: "remote-alex", isMuted: false, isDeafened: true),
            VoiceParticipant(identity: "sam", sid: "remote-sam", isMuted: false),
        ]
        let incoming = [
            VoiceParticipant(identity: "alex", sid: "remote-alex", isMuted: true),
            VoiceParticipant(identity: "dan", sid: "local", isMuted: false),
        ]

        let merged = mergedVoiceParticipants(existing: existing, incoming: incoming, currentUsername: "dan")

        XCTAssertEqual(merged.map(\.identity), ["dan", "alex"])
        XCTAssertEqual(merged.first(where: { $0.identity == "alex" })?.isMuted, true)
        XCTAssertEqual(merged.first(where: { $0.identity == "alex" })?.isDeafened, true)
    }
}
