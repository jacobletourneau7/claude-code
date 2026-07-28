import XCTest
@testable import SleepEaseCore

final class RouteDiagnosticsTests: XCTestCase {
    func testBuiltInMicrophonePasses() {
        let result = RouteDiagnostics.diagnoseInput(
            sampleRate: 48_000,
            label: "iPhone Microphone"
        )
        XCTAssertFalse(result.likelyHeadsetMicrophone)
    }

    func testNormal44100HzCapturePasses() {
        XCTAssertFalse(
            RouteDiagnostics.diagnoseInput(sampleRate: 44_100, label: "Default")
                .likelyHeadsetMicrophone
        )
    }

    func testCallModeSampleRatesAreFlagged() {
        for rate in [8_000.0, 16_000.0] {
            let result = RouteDiagnostics.diagnoseInput(sampleRate: rate, label: "Default")
            XCTAssertTrue(result.likelyHeadsetMicrophone)
            XCTAssertTrue(result.reason?.contains("call-mode") == true)
        }
    }

    func testBluetoothHeadsetLabelIsFlaggedAtFullRate() {
        let result = RouteDiagnostics.diagnoseInput(
            sampleRate: 48_000,
            label: "Musicozy (Bluetooth)"
        )
        XCTAssertTrue(result.likelyHeadsetMicrophone)
        XCTAssertTrue(result.reason?.contains("Musicozy") == true)
    }

    func testAirPodsLabelIsFlagged() {
        XCTAssertTrue(
            RouteDiagnostics.diagnoseInput(sampleRate: 24_000, label: "Jacob's AirPods")
                .likelyHeadsetMicrophone
        )
    }

    func testMissingRouteInformationDoesNotFalsePositive() {
        XCTAssertFalse(
            RouteDiagnostics.diagnoseInput(sampleRate: nil, label: nil)
                .likelyHeadsetMicrophone
        )
    }
}
