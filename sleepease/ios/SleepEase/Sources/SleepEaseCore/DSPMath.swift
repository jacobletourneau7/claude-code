import Foundation

public enum DSPMath {
    public static func clamp<T: Comparable>(_ value: T, min lower: T, max upper: T) -> T {
        Swift.min(upper, Swift.max(lower, value))
    }

    public static func rms(_ samples: some Collection<Float>) -> Double {
        guard !samples.isEmpty else { return 0 }
        let sum = samples.reduce(0.0) { partial, sample in
            partial + Double(sample) * Double(sample)
        }
        return sqrt(sum / Double(samples.count))
    }

    public static func resampleLinear(
        _ source: [Double],
        sourceRate: Double,
        destinationRate: Double
    ) -> [Double] {
        if sourceRate == destinationRate {
            return source
        }

        let ratio = sourceRate / destinationRate
        let destinationCount = Int(floor(Double(source.count) / ratio))
        guard destinationCount > 0 else { return [] }

        return (0..<destinationCount).map { index in
            let position = Double(index) * ratio
            let lower = Int(floor(position))
            let upper = min(lower + 1, source.count - 1)
            let fraction = position - Double(lower)
            return source[lower] * (1 - fraction) + source[upper] * fraction
        }
    }

    /// In-place iterative radix-2 FFT.
    public static func fft(real: inout [Double], imaginary: inout [Double]) {
        let count = real.count
        precondition(count == imaginary.count && count > 0 && (count & (count - 1)) == 0)

        var j = 0
        if count > 1 {
            for i in 1..<count {
                var bit = count >> 1
                while j & bit != 0 {
                    j ^= bit
                    bit >>= 1
                }
                j ^= bit
                if i < j {
                    real.swapAt(i, j)
                    imaginary.swapAt(i, j)
                }
            }
        }

        var length = 2
        while length <= count {
            let angle = -2 * Double.pi / Double(length)
            let stepReal = cos(angle)
            let stepImaginary = sin(angle)

            for start in stride(from: 0, to: count, by: length) {
                var currentReal = 1.0
                var currentImaginary = 0.0

                for offset in 0..<(length / 2) {
                    let evenIndex = start + offset
                    let oddIndex = evenIndex + length / 2
                    let evenReal = real[evenIndex]
                    let evenImaginary = imaginary[evenIndex]
                    let oddReal = real[oddIndex] * currentReal - imaginary[oddIndex] * currentImaginary
                    let oddImaginary = real[oddIndex] * currentImaginary + imaginary[oddIndex] * currentReal

                    real[evenIndex] = evenReal + oddReal
                    imaginary[evenIndex] = evenImaginary + oddImaginary
                    real[oddIndex] = evenReal - oddReal
                    imaginary[oddIndex] = evenImaginary - oddImaginary

                    let nextReal = currentReal * stepReal - currentImaginary * stepImaginary
                    currentImaginary = currentReal * stepImaginary + currentImaginary * stepReal
                    currentReal = nextReal
                }
            }

            length <<= 1
        }
    }

    public static func magnitudeSpectrum(_ samples: [Double]) -> [Double] {
        var real = samples
        var imaginary = Array(repeating: 0.0, count: samples.count)
        fft(real: &real, imaginary: &imaginary)
        return (0...(samples.count / 2)).map { hypot(real[$0], imaginary[$0]) }
    }

    public static func decibelSpectrum(_ samples: [Float]) -> [Double] {
        guard !samples.isEmpty else { return [] }
        let count = samples.count
        let windowed = samples.enumerated().map { index, sample -> Double in
            let window = 0.5 - 0.5 * cos(2 * Double.pi * Double(index) / Double(count - 1))
            return Double(sample) * window
        }
        let magnitudes = magnitudeSpectrum(windowed)
        let singleSidedScale = 4.0 / Double(count)
        return magnitudes.map { magnitude in
            max(-120, 20 * log10(max(magnitude * singleSidedScale, 1e-6)))
        }
    }

    public static func bandPower(
        spectrumDb: [Double],
        sampleRate: Double,
        fftSize: Int,
        lowHz: Double,
        highHz: Double
    ) -> Double {
        guard !spectrumDb.isEmpty else { return 0 }
        let binHz = sampleRate / Double(fftSize)
        let lowIndex = max(0, Int(floor(lowHz / binHz)))
        let highIndex = min(spectrumDb.count - 1, Int(ceil(highHz / binHz)))
        guard lowIndex <= highIndex else { return 0 }

        return spectrumDb[lowIndex...highIndex].reduce(0) { power, decibels in
            decibels.isFinite ? power + pow(10, decibels / 10) : power
        }
    }

    public static func bandPowerDb(
        spectrumDb: [Double],
        sampleRate: Double,
        fftSize: Int,
        lowHz: Double,
        highHz: Double
    ) -> Double {
        let power = bandPower(
            spectrumDb: spectrumDb,
            sampleRate: sampleRate,
            fftSize: fftSize,
            lowHz: lowHz,
            highHz: highHz
        )
        return power > 0 ? max(-120, 10 * log10(power)) : -120
    }

    public static func envelopePeriodicity(
        _ envelope: [Double],
        minimumLag: Int,
        maximumLag: Int
    ) -> (peakLag: Int, peakValue: Double) {
        let count = envelope.count
        guard count >= minimumLag * 2 else { return (0, 0) }

        let mean = envelope.reduce(0, +) / Double(count)
        let variance = envelope.reduce(0) { sum, value in
            let delta = value - mean
            return sum + delta * delta
        }
        guard variance >= 1e-12 else { return (0, 0) }

        var peakLag = 0
        var peakValue = -1.0
        let upperLag = min(maximumLag, count - 1)

        for lag in minimumLag...upperLag {
            var sum = 0.0
            for index in 0..<(count - lag) {
                sum += (envelope[index] - mean) * (envelope[index + lag] - mean)
            }
            let value = sum / variance
            if value > peakValue {
                peakValue = value
                peakLag = lag
            }
        }

        return (peakLag, max(0, peakValue))
    }

    public static func sigmoid(_ value: Double, center: Double = 0, scale: Double = 1) -> Double {
        1 / (1 + exp(-(value - center) / scale))
    }

    public static func ema(previous: Double?, next: Double, alpha: Double) -> Double {
        guard let previous else { return next }
        return previous + alpha * (next - previous)
    }

    public static func applyBandOffsets(
        gains: [Double],
        offsetsDb: [Double],
        minimumDb: Double,
        maximumDb: Double
    ) -> [Double] {
        gains.enumerated().map { index, gain in
            let offset = offsetsDb.indices.contains(index) ? offsetsDb[index] : 0
            return clamp(gain + offset, min: minimumDb, max: maximumDb)
        }
    }

    public static func expandBandsToBins(
        values: [Double],
        centersHz: [Double],
        binCount: Int,
        sampleRate: Double,
        fftSize: Int
    ) -> [Double] {
        precondition(!values.isEmpty && values.count == centersHz.count)
        let binHz = sampleRate / Double(fftSize)
        let logCenters = centersHz.map(log)

        return (0..<binCount).map { index in
            let logFrequency = log(max(Double(index) * binHz, 1))
            if logFrequency <= logCenters[0] {
                return values[0]
            }
            if logFrequency >= logCenters[logCenters.count - 1] {
                return values[values.count - 1]
            }

            var band = 0
            while band < logCenters.count - 2 && logCenters[band + 1] < logFrequency {
                band += 1
            }
            let fraction = (logFrequency - logCenters[band])
                / (logCenters[band + 1] - logCenters[band])
            return values[band] * (1 - fraction) + values[band + 1] * fraction
        }
    }
}
