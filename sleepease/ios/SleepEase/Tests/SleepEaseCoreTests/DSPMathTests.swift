import XCTest
@testable import SleepEaseCore

final class DSPMathTests: XCTestCase {
    func testResampling48kTo16kYieldsOneThirdLength() {
        let output = DSPMath.resampleLinear(
            Array(repeating: 0, count: 46_800),
            sourceRate: 48_000,
            destinationRate: 16_000
        )
        XCTAssertEqual(output.count, 15_600, accuracy: 1)
    }

    func testResamplingPreservesSineFrequency() {
        let sourceRate = 48_000.0
        let frequency = 440.0
        let source = (0..<Int(sourceRate)).map {
            sin(2 * Double.pi * frequency * Double($0) / sourceRate)
        }
        let output = DSPMath.resampleLinear(
            source,
            sourceRate: sourceRate,
            destinationRate: 16_000
        )
        let crossings = zip(output, output.dropFirst()).filter { $0 < 0 && $1 >= 0 }.count
        XCTAssertEqual(crossings, Int(frequency), accuracy: 1)
    }

    func testSameRateResamplingPreservesValues() {
        XCTAssertEqual(
            DSPMath.resampleLinear([1, 2, 3], sourceRate: 16_000, destinationRate: 16_000),
            [1, 2, 3]
        )
    }

    func testFFTImpulseHasFlatMagnitude() {
        var real = Array(repeating: 0.0, count: 64)
        var imaginary = Array(repeating: 0.0, count: 64)
        real[0] = 1
        DSPMath.fft(real: &real, imaginary: &imaginary)
        for index in real.indices {
            XCTAssertEqual(hypot(real[index], imaginary[index]), 1, accuracy: 1e-5)
        }
    }

    func testMagnitudeSpectrumTonePeaksAtExpectedBin() {
        let count = 1_024
        let expectedBin = 32
        let samples = (0..<count).map {
            sin(2 * Double.pi * Double(expectedBin * $0) / Double(count))
        }
        let magnitudes = DSPMath.magnitudeSpectrum(samples)
        let peak = magnitudes.indices.max { magnitudes[$0] < magnitudes[$1] }
        XCTAssertEqual(peak, expectedBin)
    }

    func testBandPowerCountsOnlyInBandEnergy() {
        let sampleRate = 48_000.0
        let fftSize = 2_048
        let binHz = sampleRate / Double(fftSize)
        var spectrum = Array(repeating: -Double.infinity, count: fftSize / 2)
        spectrum[Int((300 / binHz).rounded())] = -30

        let low = DSPMath.bandPower(
            spectrumDb: spectrum,
            sampleRate: sampleRate,
            fftSize: fftSize,
            lowHz: 100,
            highHz: 800
        )
        let high = DSPMath.bandPower(
            spectrumDb: spectrum,
            sampleRate: sampleRate,
            fftSize: fftSize,
            lowHz: 800,
            highHz: 4_000
        )
        XCTAssertGreaterThan(low, 0)
        XCTAssertEqual(high, 0)
    }

    func testBandPowerShowsSnoreLikeLowFrequencyDominance() {
        let sampleRate = 48_000.0
        let fftSize = 2_048
        let binHz = sampleRate / Double(fftSize)
        var spectrum = Array(repeating: -100.0, count: fftSize / 2)
        for frequency in stride(from: 100.0, through: 700.0, by: 25.0) {
            spectrum[Int((frequency / binHz).rounded())] = -40
        }

        let low = DSPMath.bandPowerDb(
            spectrumDb: spectrum,
            sampleRate: sampleRate,
            fftSize: fftSize,
            lowHz: 100,
            highHz: 800
        )
        let high = DSPMath.bandPowerDb(
            spectrumDb: spectrum,
            sampleRate: sampleRate,
            fftSize: fftSize,
            lowHz: 800,
            highHz: 4_000
        )
        XCTAssertGreaterThan(low - high, 10)
    }

    func testEnvelopePeriodicityFindsThreeSecondCycle() {
        let envelope = (0..<600).map { index in
            index % 60 < 12 ? 1.0 : 0.05
        }
        let result = DSPMath.envelopePeriodicity(envelope, minimumLag: 30, maximumLag: 120)
        XCTAssertEqual(result.peakLag, 60, accuracy: 2)
        XCTAssertGreaterThan(result.peakValue, 0.5)
    }

    func testEnvelopePeriodicityRejectsAperiodicEnvelope() {
        var seed: UInt64 = 12_345
        let envelope = (0..<600).map { _ -> Double in
            seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648
            return 0.5 + 0.1 * (Double(seed) / 2_147_483_648 - 0.5)
        }
        let result = DSPMath.envelopePeriodicity(envelope, minimumLag: 30, maximumLag: 120)
        XCTAssertLessThan(result.peakValue, 0.2)
    }

    func testEnvelopePeriodicityRejectsConstantEnvelope() {
        let result = DSPMath.envelopePeriodicity(
            Array(repeating: 0.5, count: 600),
            minimumLag: 30,
            maximumLag: 120
        )
        XCTAssertEqual(result.peakValue, 0)
    }

    func testBandExpansionIsMonotonic() {
        let centers = SnoreProfile.bandCentersHz
        let values = [1.0, 0.9, 0.8, 0.7, 0.6, 0.4, 0.2, 0]
        let output = DSPMath.expandBandsToBins(
            values: values,
            centersHz: centers,
            binCount: 513,
            sampleRate: 48_000,
            fftSize: 1_024
        )
        let binHz = 48_000.0 / 1_024.0
        let lower = Int(ceil(100 / binHz))
        let upper = Int(floor(2_500 / binHz))
        for index in (lower + 1)...upper {
            XCTAssertLessThanOrEqual(output[index], output[index - 1] + 1e-6)
        }
        XCTAssertEqual(output[0], 1, accuracy: 1e-6)
        XCTAssertEqual(output[512], 0, accuracy: 1e-6)
    }

    func testBandOffsetsApplyAndClamp() {
        let output = DSPMath.applyBandOffsets(
            gains: [8, 10, 12],
            offsetsDb: [-10, 0, 2],
            minimumDb: -12,
            maximumDb: 12
        )
        XCTAssertEqual(output, [-2, 10, 12])
    }

    func testMissingBandOffsetsAreZero() {
        let output = DSPMath.applyBandOffsets(
            gains: [5, 6, 7],
            offsetsDb: [1],
            minimumDb: -12,
            maximumDb: 12
        )
        XCTAssertEqual(output, [6, 6, 7])
    }
}
