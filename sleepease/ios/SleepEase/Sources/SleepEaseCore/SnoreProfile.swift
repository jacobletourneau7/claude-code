import Foundation

public struct SnoreProfile: Codable, Sendable, Equatable {
    public static let bandCentersHz: [Double] = [100, 160, 250, 400, 630, 1_000, 1_600, 2_500]
    public static let defaultFilterGainsDb: [Double] = [8, 10, 12, 10, 7, 3, 0, 0]

    public private(set) var snoreBandsDb: [Double]?
    public private(set) var ambientBandsDb: [Double]?
    public private(set) var snoreExcessDb: Double = 12

    public init(
        snoreBandsDb: [Double]? = nil,
        ambientBandsDb: [Double]? = nil,
        snoreExcessDb: Double = 12
    ) {
        self.snoreBandsDb = snoreBandsDb
        self.ambientBandsDb = ambientBandsDb
        self.snoreExcessDb = snoreExcessDb
    }

    public var hasLearnedProfile: Bool {
        snoreBandsDb != nil
    }

    public mutating func learnSnore(bandsDb: [Double], isFrozen: Bool) {
        guard !isFrozen, bandsDb.count == Self.bandCentersHz.count else { return }
        if let current = snoreBandsDb {
            snoreBandsDb = zip(current, bandsDb).map {
                DSPMath.ema(previous: $0.0, next: $0.1, alpha: 0.1)
            }
        } else {
            snoreBandsDb = bandsDb
        }
    }

    public mutating func learnAmbient(bandsDb: [Double]) {
        guard bandsDb.count == Self.bandCentersHz.count else { return }
        if let current = ambientBandsDb {
            ambientBandsDb = zip(current, bandsDb).map {
                DSPMath.ema(previous: $0.0, next: $0.1, alpha: 0.05)
            }
        } else {
            ambientBandsDb = bandsDb
        }
    }

    public mutating func recordSnoreLevel(lowBandDb: Double, maskingIsSilent: Bool) {
        guard maskingIsSilent, let ambientBandsDb else { return }
        let ambientLow = ambientBandsDb.prefix(5).max() ?? -120
        let excess = DSPMath.clamp(lowBandDb - ambientLow, min: 0, max: 40)
        snoreExcessDb = DSPMath.ema(previous: snoreExcessDb, next: excess, alpha: 0.2)
    }

    public func filterGainsDb() -> [Double] {
        guard let snoreBandsDb else {
            return Self.defaultFilterGainsDb
        }

        let ambient = ambientBandsDb ?? Array(repeating: -90, count: snoreBandsDb.count)
        let raw = zip(snoreBandsDb, ambient).map {
            DSPMath.clamp($0.0 - $0.1, min: 0, max: 60)
        }
        let maximum = max(raw.max() ?? 0, 1e-6)
        return raw.map { $0 / maximum * 12 }
    }
}
