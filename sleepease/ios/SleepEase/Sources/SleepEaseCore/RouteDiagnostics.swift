import Foundation

public struct InputRouteDiagnosis: Equatable, Sendable {
    public let likelyHeadsetMicrophone: Bool
    public let reason: String?
}

public enum RouteDiagnostics {
    private static let headsetHints = [
        "bluetooth", "hands-free", "handsfree", "hfp", "hsp",
        "airpods", "headset", "musicozy", "perytong"
    ]

    public static func diagnoseInput(sampleRate: Double?, label: String?) -> InputRouteDiagnosis {
        let originalLabel = label ?? ""
        let normalizedLabel = originalLabel.lowercased()
        let labelHit = headsetHints.first { normalizedLabel.contains($0) }
        let rateHit = sampleRate.map { $0 > 0 && $0 <= 16_000 } ?? false

        if rateHit, labelHit != nil, let sampleRate {
            return InputRouteDiagnosis(
                likelyHeadsetMicrophone: true,
                reason: "Capture dropped to \(Int(sampleRate)) Hz call-mode audio on “\(originalLabel)”."
            )
        }
        if rateHit, let sampleRate {
            return InputRouteDiagnosis(
                likelyHeadsetMicrophone: true,
                reason: "Capture dropped to \(Int(sampleRate)) Hz, which indicates call-mode audio."
            )
        }
        if labelHit != nil {
            return InputRouteDiagnosis(
                likelyHeadsetMicrophone: true,
                reason: "The microphone in use is “\(originalLabel)”, not this device’s built-in microphone."
            )
        }
        return InputRouteDiagnosis(likelyHeadsetMicrophone: false, reason: nil)
    }
}
