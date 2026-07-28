import Foundation

public struct DSPScore: Sendable, Equatable {
    public let score: Double
    public let spectralScore: Double
    public let rhythmScore: Double
    public let lowBandDb: Double
    public let highBandDb: Double
    public let noiseFloorDb: Double
    public let inputRms: Double
    public let spectrumBars: [Double]
}

/// Streaming implementation of the validated 2048-point spectral and
/// 30-second rhythm heuristics.
public final class DSPSnoreDetector {
    public static let fftSize = 2_048
    public static let envelopeIntervalSeconds = 0.05
    public static let spectrumIntervalSeconds = 0.10
    public static let envelopeCapacity = 600

    private let sampleRate: Double
    private let envelopeSamplesPerPoint: Int
    private let spectrumSamplesPerObservation: Int

    private var fftRing = Array(repeating: Float.zero, count: fftSize)
    private var fftWriteIndex = 0
    private var fftFilled = 0
    private var samplesSinceSpectrum = 0

    private var envelope = Array(repeating: 0.0, count: envelopeCapacity)
    private var envelopeIndex = 0
    private var envelopeFilled = 0
    private var envelopeSumSquares = 0.0
    private var envelopeSampleCount = 0

    private var peakLowDb = -Double.infinity
    private var ratioAtPeakDb = 0.0
    private var latestSpectrum = Array(repeating: -120.0, count: fftSize / 2 + 1)
    private var latestRms = 0.0
    private var noiseFloor: Double?

    public init(sampleRate: Double) {
        self.sampleRate = sampleRate
        envelopeSamplesPerPoint = max(1, Int((sampleRate * Self.envelopeIntervalSeconds).rounded()))
        spectrumSamplesPerObservation = max(1, Int((sampleRate * Self.spectrumIntervalSeconds).rounded()))
    }

    public func ingest(samples: [Float]) {
        for sample in samples {
            fftRing[fftWriteIndex] = sample
            fftWriteIndex = (fftWriteIndex + 1) % Self.fftSize
            fftFilled = min(Self.fftSize, fftFilled + 1)

            let value = Double(sample)
            envelopeSumSquares += value * value
            envelopeSampleCount += 1
            samplesSinceSpectrum += 1

            if envelopeSampleCount >= envelopeSamplesPerPoint {
                latestRms = sqrt(envelopeSumSquares / Double(envelopeSampleCount))
                pushEnvelope(latestRms)
                envelopeSumSquares = 0
                envelopeSampleCount = 0
            }

            if samplesSinceSpectrum >= spectrumSamplesPerObservation {
                samplesSinceSpectrum = 0
                observeCurrentSpectrum()
            }
        }
    }

    public func scoreCurrentTick() -> DSPScore {
        let lowDb: Double
        let ratioDb: Double

        if peakLowDb.isFinite {
            lowDb = peakLowDb
            ratioDb = ratioAtPeakDb
            peakLowDb = -Double.infinity
        } else {
            lowDb = DSPMath.bandPowerDb(
                spectrumDb: latestSpectrum,
                sampleRate: sampleRate,
                fftSize: Self.fftSize,
                lowHz: 100,
                highHz: 800
            )
            let highDb = DSPMath.bandPowerDb(
                spectrumDb: latestSpectrum,
                sampleRate: sampleRate,
                fftSize: Self.fftSize,
                lowHz: 800,
                highHz: 4_000
            )
            ratioDb = lowDb - highDb
        }

        if let noiseFloor {
            self.noiseFloor = lowDb < noiseFloor
                ? lowDb
                : DSPMath.ema(previous: noiseFloor, next: lowDb, alpha: 1.0 / 120.0)
        } else {
            noiseFloor = lowDb
        }

        let resolvedFloor = noiseFloor ?? lowDb
        let spectralScore = lowDb > resolvedFloor + 6
            ? DSPMath.sigmoid(ratioDb, center: 4, scale: 3)
            : 0
        let rhythmScore = currentRhythmScore()
        let combined = spectralScore * (0.4 + 0.6 * rhythmScore)
        let highDb = lowDb - ratioDb

        return DSPScore(
            score: DSPMath.clamp(combined, min: 0, max: 1),
            spectralScore: spectralScore,
            rhythmScore: rhythmScore,
            lowBandDb: lowDb,
            highBandDb: highDb,
            noiseFloorDb: resolvedFloor,
            inputRms: latestRms,
            spectrumBars: makeSpectrumBars()
        )
    }

    public var currentSpectrumDb: [Double] {
        latestSpectrum
    }

    private func pushEnvelope(_ rms: Double) {
        envelope[envelopeIndex] = rms
        envelopeIndex = (envelopeIndex + 1) % Self.envelopeCapacity
        envelopeFilled = min(Self.envelopeCapacity, envelopeFilled + 1)
    }

    private func currentRhythmScore() -> Double {
        guard envelopeFilled >= 200 else { return 0 }
        let start = (envelopeIndex - envelopeFilled + Self.envelopeCapacity) % Self.envelopeCapacity
        let chronological = (0..<envelopeFilled).map {
            envelope[(start + $0) % Self.envelopeCapacity]
        }
        let periodicity = DSPMath.envelopePeriodicity(
            chronological,
            minimumLag: 30,
            maximumLag: 120
        )
        return DSPMath.clamp((periodicity.peakValue - 0.35) / 0.3, min: 0, max: 1)
    }

    private func observeCurrentSpectrum() {
        guard fftFilled == Self.fftSize else { return }
        var samples = Array(repeating: Float.zero, count: Self.fftSize)
        for index in 0..<Self.fftSize {
            samples[index] = fftRing[(fftWriteIndex + index) % Self.fftSize]
        }
        latestSpectrum = DSPMath.decibelSpectrum(samples)

        let lowDb = DSPMath.bandPowerDb(
            spectrumDb: latestSpectrum,
            sampleRate: sampleRate,
            fftSize: Self.fftSize,
            lowHz: 100,
            highHz: 800
        )
        guard lowDb > peakLowDb else { return }
        let highDb = DSPMath.bandPowerDb(
            spectrumDb: latestSpectrum,
            sampleRate: sampleRate,
            fftSize: Self.fftSize,
            lowHz: 800,
            highHz: 4_000
        )
        peakLowDb = lowDb
        ratioAtPeakDb = lowDb - highDb
    }

    private func makeSpectrumBars() -> [Double] {
        let lower = log(100.0)
        let upper = log(4_000.0)
        return (0..<24).map { index in
            let low = exp(lower + (upper - lower) * Double(index) / 24)
            let high = exp(lower + (upper - lower) * Double(index + 1) / 24)
            let decibels = DSPMath.bandPowerDb(
                spectrumDb: latestSpectrum,
                sampleRate: sampleRate,
                fftSize: Self.fftSize,
                lowHz: low,
                highHz: high
            )
            return DSPMath.clamp((decibels + 100) / 70, min: 0, max: 1)
        }
    }
}
