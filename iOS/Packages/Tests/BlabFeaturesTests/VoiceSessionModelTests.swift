import XCTest
import Foundation
import BlabCore
@testable import BlabFeatures

final class VoiceSessionModelTests: XCTestCase {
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
}
