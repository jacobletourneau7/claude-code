import AVFoundation
import Foundation
import SoundAnalysis

struct ClassifierReading {
    let score: Double
    let generation: UInt64
    let isAvailable: Bool
}

final class SoundClassifier: NSObject, SNResultsObserving {
    private let lock = NSLock()
    private var latestScore = 0.0
    private var generation: UInt64 = 0
    private var available = false
    private var request: SNClassifySoundRequest?

    func install(on analyzer: SNAudioStreamAnalyzer) throws {
        let request = try SNClassifySoundRequest(classifierIdentifier: .version1)
        let labels = request.knownClassifications
        print("SleepEase SoundAnalysis labels: \(labels.sorted())")

        let normalizedLabels = Set(labels.map { $0.lowercased() })
        guard normalizedLabels.contains("snoring") else {
            available = false
            print("SleepEase: built-in classifier has no “snoring” label; using DSP-only fallback.")
            return
        }

        request.windowDuration = CMTime(seconds: 0.975, preferredTimescale: 48_000)
        request.overlapFactor = 0.5
        try analyzer.add(request, withObserver: self)
        self.request = request
        available = true
    }

    func reading() -> ClassifierReading {
        lock.lock()
        defer { lock.unlock() }
        return ClassifierReading(
            score: latestScore,
            generation: generation,
            isAvailable: available
        )
    }

    func request(_ request: SNRequest, didProduce result: SNResult) {
        guard let result = result as? SNClassificationResult else { return }

        func confidence(for identifier: String) -> Double {
            result.classification(forIdentifier: identifier)?.confidence ?? 0
        }

        let score = min(
            1,
            confidence(for: "snoring")
                + 0.5 * confidence(for: "snort")
                + 0.25 * confidence(for: "breathing")
        )

        lock.lock()
        latestScore = score
        generation &+= 1
        lock.unlock()
    }

    func request(_ request: SNRequest, didFailWithError error: Error) {
        print("SleepEase SoundAnalysis failed: \(error.localizedDescription)")
        lock.lock()
        available = false
        lock.unlock()
    }

    func requestDidComplete(_ request: SNRequest) {}
}
