import Foundation

public enum DetectionState: String, Codable, CaseIterable, Hashable, Sendable {
    case idle
    case candidate
    case active
    case releasing

    public var isEngaged: Bool {
        self == .active || self == .releasing
    }
}

/// The field-validated hysteresis state machine from the web prototype.
///
/// Time values are monotonic seconds. Wall-clock time must not be used here
/// because clock corrections during an overnight session could alter state.
public struct SnoreStateMachine: Sendable {
    public var onThreshold: Double
    public var stickySeconds: Double
    public var releaseSeconds: Double
    public var entryOffset: Double

    public private(set) var state: DetectionState = .idle
    private var lastAboveOffTime = -Double.infinity
    private var releaseStartTime = 0.0

    public init(
        onThreshold: Double = 0.25,
        stickySeconds: Double = 8,
        releaseSeconds: Double = 4,
        entryOffset: Double = 0
    ) {
        self.onThreshold = onThreshold
        self.stickySeconds = stickySeconds
        self.releaseSeconds = releaseSeconds
        self.entryOffset = entryOffset
    }

    public var offThreshold: Double {
        onThreshold * 0.6
    }

    public var entryThreshold: Double {
        min(onThreshold + entryOffset, 0.95)
    }

    @discardableResult
    public mutating func tick(score: Double, at time: Double) -> DetectionState {
        if score >= offThreshold {
            lastAboveOffTime = time
        }

        switch state {
        case .idle:
            if score >= entryThreshold {
                state = .candidate
            }

        case .candidate:
            state = score >= entryThreshold ? .active : .idle

        case .active:
            if time - lastAboveOffTime > stickySeconds {
                state = .releasing
                releaseStartTime = time
            }

        case .releasing:
            if score >= entryThreshold {
                state = .active
            } else if time - releaseStartTime > releaseSeconds {
                state = .idle
            }
        }

        return state
    }

    public mutating func reset() {
        state = .idle
        lastAboveOffTime = -Double.infinity
        releaseStartTime = 0
    }
}
