import XCTest
@testable import SleepEaseCore

final class SnoreProfileTests: XCTestCase {
    func testUnlearnedProfileUsesValidatedDefaults() {
        XCTAssertEqual(SnoreProfile().filterGainsDb(), [8, 10, 12, 10, 7, 3, 0, 0])
    }

    func testStrongestLearnedBandNormalizesToTwelveDb() {
        var profile = SnoreProfile()
        profile.learnAmbient(bandsDb: Array(repeating: -80, count: 8))
        profile.learnSnore(
            bandsDb: [-70, -65, -50, -60, -70, -75, -80, -80],
            isFrozen: false
        )
        let gains = profile.filterGainsDb()
        XCTAssertEqual(gains.max() ?? 0, 12)
        XCTAssertEqual(gains[2], 12, accuracy: 1e-9)
    }

    func testFrozenProfileDoesNotLearnMaskingNoise() {
        var profile = SnoreProfile()
        profile.learnSnore(bandsDb: Array(repeating: -50, count: 8), isFrozen: true)
        XCTAssertFalse(profile.hasLearnedProfile)
    }

    func testSnoreExcessIsClampedToFortyDbBeforeEMA() {
        var profile = SnoreProfile()
        profile.learnAmbient(bandsDb: Array(repeating: -80, count: 8))
        profile.recordSnoreLevel(lowBandDb: 10, maskingIsSilent: true)
        XCTAssertEqual(profile.snoreExcessDb, 17.6, accuracy: 1e-9)
    }

    func testSnoreExcessDoesNotUpdateWhileMasking() {
        var profile = SnoreProfile()
        profile.learnAmbient(bandsDb: Array(repeating: -80, count: 8))
        profile.recordSnoreLevel(lowBandDb: -20, maskingIsSilent: false)
        XCTAssertEqual(profile.snoreExcessDb, 12)
    }
}
