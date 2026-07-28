import AVFoundation
import Foundation
import SleepEaseCore
import SoundAnalysis

struct DetectionUpdate {
    let state: DetectionState
    let fusedScore: Double
    let mlScore: Double
    let dspScore: Double
    let spectralScore: Double
    let rhythmScore: Double
    let inputRms: Double
    let spectrumBars: [Double]
    let isSilent: Bool
}

enum OutputRouteKind {
    case wired
    case localTesting
    case blocked
}

struct OutputRouteStatus {
    let kind: OutputRouteKind
    let title: String
    let detail: String
}

enum SoloSessionError: LocalizedError {
    case unavailableInput
    case unsafeOutput(OutputRouteStatus)
    case unsafeInput(String)

    var errorDescription: String? {
        switch self {
        case .unavailableInput:
            return "No microphone input is available on this device."
        case .unsafeOutput(let route):
            return route.detail
        case .unsafeInput(let reason):
            return reason
        }
    }
}

final class SoloDetectionSession {
    var onUpdate: ((DetectionUpdate) -> Void)?
    var onWarning: ((String?) -> Void)?
    var onRouteStatusChange: ((OutputRouteStatus) -> Void)?
    var onFatalRouteChange: ((String) -> Void)?

    private let session = AVAudioSession.sharedInstance()
    private let engine = AVAudioEngine()
    private let analysisQueue = DispatchQueue(
        label: "com.sleepease.detection",
        qos: .userInitiated
    )

    private var analyzer: SNAudioStreamAnalyzer?
    private var classifier: SoundClassifier?
    private var dsp: DSPSnoreDetector?
    private var stateMachine: SnoreStateMachine
    private var tickTimer: DispatchSourceTimer?
    private var analysisFramePosition: AVAudioFramePosition = 0
    private var lastClassifierGeneration: UInt64 = 0
    private var retainedMLScore = 0.0
    private var silentTickCount = 0
    private var silenceWarningIsVisible = false
    private var inputTapIsInstalled = false
    private var notificationTokens: [NSObjectProtocol] = []
    private(set) var routeStatus = OutputRouteStatus(
        kind: .blocked,
        title: "Output unavailable",
        detail: "Connect an output before starting."
    )

    init(sensitivity: Double) {
        stateMachine = SnoreStateMachine(onThreshold: sensitivity)
    }

    func start() throws {
        if let wirelessOutput = Self.activeWirelessOutput(session: session) {
            let status = Self.blockedWirelessStatus(for: wirelessOutput)
            throw SoloSessionError.unsafeOutput(status)
        }

        try configureAudioSession()
        routeStatus = Self.currentOutputRouteStatus(session: session)

        guard routeStatus.kind != .blocked else {
            try? session.setActive(false, options: .notifyOthersOnDeactivation)
            throw SoloSessionError.unsafeOutput(routeStatus)
        }

        let inputNode = engine.inputNode
        let inputFormat = inputNode.outputFormat(forBus: 0)
        guard inputFormat.channelCount > 0, inputFormat.sampleRate > 0 else {
            try? session.setActive(false, options: .notifyOthersOnDeactivation)
            throw SoloSessionError.unavailableInput
        }

        let inputName = session.currentRoute.inputs.first?.portName
        let diagnosis = RouteDiagnostics.diagnoseInput(
            sampleRate: inputFormat.sampleRate,
            label: inputName
        )
        guard !diagnosis.likelyHeadsetMicrophone else {
            try? session.setActive(false, options: .notifyOthersOnDeactivation)
            throw SoloSessionError.unsafeInput(
                diagnosis.reason
                    ?? "The active microphone route is not safe for bedside detection."
            )
        }

        let analyzer = SNAudioStreamAnalyzer(format: inputFormat)
        let classifier = SoundClassifier()
        do {
            try classifier.install(on: analyzer)
        } catch {
            print("SleepEase: classifier unavailable, continuing DSP-only: \(error)")
        }

        self.analyzer = analyzer
        self.classifier = classifier
        dsp = DSPSnoreDetector(sampleRate: inputFormat.sampleRate)

        inputNode.installTap(
            onBus: 0,
            bufferSize: 2_048,
            format: inputFormat
        ) { [weak self] buffer, _ in
            guard let self, let copy = Self.copy(buffer: buffer) else { return }
            self.analysisQueue.async {
                self.process(copy)
            }
        }
        inputTapIsInstalled = true

        engine.prepare()
        try engine.start()
        installNotifications()
        startTickTimer()
    }

    func stop() {
        tickTimer?.cancel()
        tickTimer = nil

        if inputTapIsInstalled {
            engine.inputNode.removeTap(onBus: 0)
            inputTapIsInstalled = false
        }
        if engine.isRunning {
            engine.stop()
        }

        analysisQueue.sync {
            analyzer?.completeAnalysis()
            analyzer = nil
            classifier = nil
            dsp = nil
            stateMachine.reset()
            retainedMLScore = 0
            analysisFramePosition = 0
            silentTickCount = 0
            silenceWarningIsVisible = false
        }

        notificationTokens.forEach { NotificationCenter.default.removeObserver($0) }
        notificationTokens.removeAll()
        try? session.setActive(false, options: .notifyOthersOnDeactivation)
    }

    func setSensitivity(_ threshold: Double) {
        analysisQueue.async { [weak self] in
            self?.stateMachine.onThreshold = DSPMath.clamp(threshold, min: 0.10, max: 0.50)
        }
    }

    private func configureAudioSession() throws {
        // Intentionally only mixWithOthers:
        // - no allowBluetooth / allowBluetoothA2DP
        // - no defaultToSpeaker
        // - no duckOthers
        try session.setCategory(
            .playAndRecord,
            mode: .default,
            options: [.mixWithOthers]
        )
        try session.setPreferredSampleRate(48_000)
        try session.setPreferredIOBufferDuration(0.05)
        try session.setActive(true)
    }

    private func process(_ buffer: AVAudioPCMBuffer) {
        analyzer?.analyze(buffer, atAudioFramePosition: analysisFramePosition)
        analysisFramePosition += AVAudioFramePosition(buffer.frameLength)

        guard let channel = buffer.floatChannelData?.pointee else { return }
        let samples = Array(
            UnsafeBufferPointer(start: channel, count: Int(buffer.frameLength))
        )
        dsp?.ingest(samples: samples)
    }

    private func startTickTimer() {
        let timer = DispatchSource.makeTimerSource(queue: analysisQueue)
        timer.schedule(deadline: .now() + 0.5, repeating: 0.5, leeway: .milliseconds(20))
        timer.setEventHandler { [weak self] in
            self?.tick()
        }
        tickTimer = timer
        timer.resume()
    }

    private func tick() {
        guard let dsp else { return }
        let dspReading = dsp.scoreCurrentTick()
        let classifierReading = classifier?.reading()

        if let classifierReading, classifierReading.generation != lastClassifierGeneration {
            retainedMLScore = classifierReading.score
            lastClassifierGeneration = classifierReading.generation
        } else {
            retainedMLScore *= 0.85
        }

        let classifierAvailable = classifierReading?.isAvailable == true
        var fusedScore = classifierAvailable
            ? 0.75 * retainedMLScore + 0.25 * dspReading.score
            : dspReading.score

        let isSilent = dspReading.inputRms < 1e-4
        if isSilent {
            silentTickCount += 1
            fusedScore = 0
            if silentTickCount >= 20, !silenceWarningIsVisible {
                silenceWarningIsVisible = true
                onWarning?(
                    "The microphone has delivered almost no signal for 10 seconds. "
                        + "Check that Bluetooth did not take over the microphone."
                )
            }
        } else {
            silentTickCount = 0
            if silenceWarningIsVisible {
                silenceWarningIsVisible = false
                onWarning?(nil)
            }
        }

        let now = Double(DispatchTime.now().uptimeNanoseconds) / 1_000_000_000
        let state = stateMachine.tick(score: fusedScore, at: now)
        onUpdate?(
            DetectionUpdate(
                state: state,
                fusedScore: fusedScore,
                mlScore: retainedMLScore,
                dspScore: dspReading.score,
                spectralScore: dspReading.spectralScore,
                rhythmScore: dspReading.rhythmScore,
                inputRms: dspReading.inputRms,
                spectrumBars: dspReading.spectrumBars,
                isSilent: isSilent
            )
        )
    }

    private func installNotifications() {
        let center = NotificationCenter.default
        notificationTokens.append(
            center.addObserver(
                forName: AVAudioSession.routeChangeNotification,
                object: session,
                queue: .main
            ) { [weak self] _ in
                guard let self else { return }
                let newStatus = Self.currentOutputRouteStatus(session: self.session)
                self.routeStatus = newStatus
                self.onRouteStatusChange?(newStatus)
                if newStatus.kind == .blocked {
                    self.onFatalRouteChange?(newStatus.detail)
                }
            }
        )
        notificationTokens.append(
            center.addObserver(
                forName: AVAudioSession.interruptionNotification,
                object: session,
                queue: .main
            ) { [weak self] notification in
                guard
                    let rawType = notification.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
                    AVAudioSession.InterruptionType(rawValue: rawType) == .began
                else { return }
                self?.onFatalRouteChange?(
                    "The audio session was interrupted. Restart detection when the interruption ends."
                )
            }
        )
    }

    static func currentOutputRouteStatus(session: AVAudioSession) -> OutputRouteStatus {
        let outputs = session.currentRoute.outputs
        guard let output = outputs.first else {
            return OutputRouteStatus(
                kind: .blocked,
                title: "No output route",
                detail: "No active output route was found."
            )
        }

        switch output.portType {
        case .headphones, .lineOut, .usbAudio:
            return OutputRouteStatus(
                kind: .wired,
                title: "Wired output ✓",
                detail: "\(output.portName) keeps the built-in microphone available."
            )

        case .builtInSpeaker, .builtInReceiver:
            return OutputRouteStatus(
                kind: .localTesting,
                title: "Detection test route",
                detail: "Detection can be tested now. Connect the wired adapter before masking is added."
            )

        case .bluetoothA2DP, .bluetoothHFP, .bluetoothLE:
            return blockedWirelessStatus(for: output)

        case .airPlay:
            return blockedWirelessStatus(for: output)

        default:
            return OutputRouteStatus(
                kind: .blocked,
                title: "Unsupported output",
                detail: "“\(output.portName)” is not a verified Solo output. Connect wired headphones or the wired transmitter adapter."
            )
        }
    }

    private static func activeWirelessOutput(
        session: AVAudioSession
    ) -> AVAudioSessionPortDescription? {
        session.currentRoute.outputs.first {
            switch $0.portType {
            case .bluetoothA2DP, .bluetoothHFP, .bluetoothLE, .airPlay:
                return true
            default:
                return false
            }
        }
    }

    private static func blockedWirelessStatus(
        for output: AVAudioSessionPortDescription
    ) -> OutputRouteStatus {
        if output.portType == .airPlay {
            return OutputRouteStatus(
                kind: .blocked,
                title: "Wireless route blocked",
                detail: "Solo mode requires a wired iPhone output. AirPlay is not a supported overnight route."
            )
        }
        return OutputRouteStatus(
            kind: .blocked,
            title: "Bluetooth route blocked",
            detail: "Disconnect “\(output.portName)” from this iPhone. Audio must leave through the wired adapter and external transmitter so the built-in microphone stays bedside."
        )
    }

    private static func copy(buffer: AVAudioPCMBuffer) -> AVAudioPCMBuffer? {
        guard let copy = AVAudioPCMBuffer(
            pcmFormat: buffer.format,
            frameCapacity: buffer.frameLength
        ) else { return nil }
        copy.frameLength = buffer.frameLength

        let sourceBuffers = UnsafeMutableAudioBufferListPointer(buffer.mutableAudioBufferList)
        let destinationBuffers = UnsafeMutableAudioBufferListPointer(copy.mutableAudioBufferList)
        guard sourceBuffers.count == destinationBuffers.count else { return nil }

        for index in sourceBuffers.indices {
            let source = sourceBuffers[index]
            var destination = destinationBuffers[index]
            guard let sourceData = source.mData, let destinationData = destination.mData else {
                continue
            }
            memcpy(destinationData, sourceData, Int(source.mDataByteSize))
            destination.mDataByteSize = source.mDataByteSize
            destinationBuffers[index] = destination
        }
        return copy
    }
}
