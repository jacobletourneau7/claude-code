import XCTest
@testable import SleepEaseCore

final class DSPDetectorTests: XCTestCase {
    func testLowFrequencyBurstScoresAboveDefaultThresholdWithoutRhythmHistory() {
        let sampleRate = 16_000.0
        let detector = DSPSnoreDetector(sampleRate: sampleRate)
        detector.ingest(samples: Array(repeating: 0, count: Int(sampleRate)))
        _ = detector.scoreCurrentTick()

        let burst = (0..<Int(sampleRate * 0.5)).map { index in
            Float(0.1 * sin(2 * Double.pi * 200 * Double(index) / sampleRate))
        }
        detector.ingest(samples: burst)
        let score = detector.scoreCurrentTick()

        XCTAssertGreaterThan(score.spectralScore, 0.8)
        XCTAssertGreaterThan(score.score, 0.25)
        XCTAssertEqual(score.rhythmScore, 0)
    }

    func testSilentInputReportsZeroRMS() {
        let detector = DSPSnoreDetector(sampleRate: 16_000)
        detector.ingest(samples: Array(repeating: 0, count: 8_000))
        XCTAssertEqual(detector.scoreCurrentTick().inputRms, 0)
    }
}
