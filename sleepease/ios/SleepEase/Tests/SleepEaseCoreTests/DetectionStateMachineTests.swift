import XCTest
@testable import SleepEaseCore

final class DetectionStateMachineTests: XCTestCase {
    func testTwoTicksConfirmEntry() {
        var machine = SnoreStateMachine()
        XCTAssertEqual(machine.tick(score: 0.5, at: 0.5), .candidate)
        XCTAssertEqual(machine.tick(score: 0.5, at: 1.0), .active)
    }

    func testSingleSpikeDoesNotTrigger() {
        var machine = SnoreStateMachine()
        XCTAssertEqual(machine.tick(score: 0.9, at: 0.5), .candidate)
        XCTAssertEqual(machine.tick(score: 0, at: 1.0), .idle)
    }

    func testActiveStateSurvivesSixSecondExhaleGap() {
        var machine = activeMachine()
        var time = 1.0
        for _ in 0..<12 {
            time += 0.5
            machine.tick(score: 0.05, at: time)
        }
        XCTAssertEqual(machine.state, .active)
    }

    func testReleaseAfterEightSecondsThenIdleAfterFade() {
        var machine = activeMachine()
        var time = 1.0
        for _ in 0..<17 {
            time += 0.5
            machine.tick(score: 0.05, at: time)
        }
        XCTAssertEqual(machine.state, .releasing)

        for _ in 0..<9 {
            time += 0.5
            machine.tick(score: 0.05, at: time)
        }
        XCTAssertEqual(machine.state, .idle)
    }

    func testConfidentTickRetriggersDuringRelease() {
        var machine = activeMachine()
        var time = 1.0
        for _ in 0..<17 {
            time += 0.5
            machine.tick(score: 0.05, at: time)
        }
        XCTAssertEqual(machine.state, .releasing)
        XCTAssertEqual(machine.tick(score: 0.5, at: time + 0.5), .active)
    }

    func testHysteresisPreventsFlutter() {
        var machine = activeMachine(firstScore: 0.3)
        var time = 1.0
        var states = Set<DetectionState>()
        for index in 0..<40 {
            time += 0.5
            states.insert(machine.tick(score: index.isMultiple(of: 2) ? 0.16 : 0.24, at: time))
        }
        XCTAssertEqual(states, [.active])
    }

    func testMaskingRaisesOnlyEntryThreshold() {
        var machine = SnoreStateMachine(entryOffset: 0.1)
        XCTAssertEqual(machine.tick(score: 0.3, at: 0.5), .idle)
        machine.entryOffset = 0
        XCTAssertEqual(machine.tick(score: 0.3, at: 1), .candidate)
        XCTAssertEqual(machine.offThreshold, 0.15, accuracy: 1e-9)
    }

    private func activeMachine(firstScore: Double = 0.5) -> SnoreStateMachine {
        var machine = SnoreStateMachine()
        machine.tick(score: firstScore, at: 0.5)
        machine.tick(score: firstScore, at: 1)
        return machine
    }
}
