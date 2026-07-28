import Foundation
import SleepEaseCore

struct CheckRunner {
    private(set) var passed = 0

    mutating func check(_ name: String, _ condition: @autoclosure () -> Bool) {
        guard condition() else {
            fputs("FAIL  \(name)\n", stderr)
            exit(1)
        }
        passed += 1
        print("PASS  \(name)")
    }
}

var runner = CheckRunner()

let resampled = DSPMath.resampleLinear(
    Array(repeating: 0, count: 48_000),
    sourceRate: 48_000,
    destinationRate: 16_000
)
runner.check("48 kHz to 16 kHz resampling", resampled.count == 16_000)

var impulseReal = Array(repeating: 0.0, count: 64)
var impulseImaginary = Array(repeating: 0.0, count: 64)
impulseReal[0] = 1
DSPMath.fft(real: &impulseReal, imaginary: &impulseImaginary)
runner.check(
    "FFT impulse has flat magnitude",
    impulseReal.indices.allSatisfy {
        abs(hypot(impulseReal[$0], impulseImaginary[$0]) - 1) < 1e-5
    }
)

let rhythmicEnvelope = (0..<600).map { $0 % 60 < 12 ? 1.0 : 0.05 }
let rhythm = DSPMath.envelopePeriodicity(
    rhythmicEnvelope,
    minimumLag: 30,
    maximumLag: 120
)
runner.check("3-second rhythm lag", abs(rhythm.peakLag - 60) <= 2)
runner.check("3-second rhythm confidence", rhythm.peakValue > 0.5)

let constantRhythm = DSPMath.envelopePeriodicity(
    Array(repeating: 0.5, count: 600),
    minimumLag: 30,
    maximumLag: 120
)
runner.check("steady fan-like envelope rejected", constantRhythm.peakValue == 0)

var machine = SnoreStateMachine()
runner.check("first confident tick is candidate", machine.tick(score: 0.5, at: 0.5) == .candidate)
runner.check("second confident tick is active", machine.tick(score: 0.5, at: 1.0) == .active)

var gapTime = 1.0
for _ in 0..<12 {
    gapTime += 0.5
    machine.tick(score: 0.05, at: gapTime)
}
runner.check("six-second exhale gap remains active", machine.state == .active)

for _ in 0..<5 {
    gapTime += 0.5
    machine.tick(score: 0.05, at: gapTime)
}
runner.check("more than eight seconds quiet enters release", machine.state == .releasing)

for _ in 0..<9 {
    gapTime += 0.5
    machine.tick(score: 0.05, at: gapTime)
}
runner.check("release completes after four seconds", machine.state == .idle)

var spikeMachine = SnoreStateMachine()
spikeMachine.tick(score: 0.9, at: 0.5)
runner.check("single spike returns to idle", spikeMachine.tick(score: 0, at: 1) == .idle)

var protectedMachine = SnoreStateMachine(entryOffset: 0.1)
runner.check("masking raises entry threshold", protectedMachine.tick(score: 0.3, at: 0.5) == .idle)
runner.check("masking leaves sustain threshold unchanged", abs(protectedMachine.offThreshold - 0.15) < 1e-9)

runner.check(
    "built-in microphone route passes",
    !RouteDiagnostics.diagnoseInput(sampleRate: 48_000, label: "iPhone Microphone")
        .likelyHeadsetMicrophone
)
runner.check(
    "16 kHz call-mode route is blocked",
    RouteDiagnostics.diagnoseInput(sampleRate: 16_000, label: "Default")
        .likelyHeadsetMicrophone
)
runner.check(
    "Bluetooth microphone label is blocked",
    RouteDiagnostics.diagnoseInput(sampleRate: 48_000, label: "Musicozy (Bluetooth)")
        .likelyHeadsetMicrophone
)

let streamingDetector = DSPSnoreDetector(sampleRate: 16_000)
streamingDetector.ingest(samples: Array(repeating: 0, count: 16_000))
_ = streamingDetector.scoreCurrentTick()
let syntheticSnore = (0..<8_000).map { index in
    Float(0.1 * sin(2 * Double.pi * 200 * Double(index) / 16_000))
}
streamingDetector.ingest(samples: syntheticSnore)
let syntheticScore = streamingDetector.scoreCurrentTick()
runner.check("low-frequency burst produces spectral evidence", syntheticScore.spectralScore > 0.8)
runner.check("first snore can cross DSP entry threshold", syntheticScore.score > 0.25)

var profile = SnoreProfile()
runner.check("unlearned fingerprint uses validated defaults", profile.filterGainsDb() == [8, 10, 12, 10, 7, 3, 0, 0])
profile.learnAmbient(bandsDb: Array(repeating: -80, count: 8))
profile.learnSnore(
    bandsDb: [-70, -65, -50, -60, -70, -75, -80, -80],
    isFrozen: false
)
runner.check("strongest learned band normalizes to +12 dB", profile.filterGainsDb().max() == 12)

print("\n\(runner.passed) core checks passed")
