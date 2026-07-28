import AVFoundation
import Combine
import SleepEaseCore
import SwiftUI
import UIKit

@MainActor
final class SoloSessionViewModel: ObservableObject {
    enum Phase: Equatable {
        case stopped
        case starting
        case running
    }

    @Published private(set) var phase: Phase = .stopped
    @Published private(set) var detectionState: DetectionState = .idle
    @Published private(set) var confidence = 0.0
    @Published private(set) var mlScore = 0.0
    @Published private(set) var dspScore = 0.0
    @Published private(set) var spectralScore = 0.0
    @Published private(set) var rhythmScore = 0.0
    @Published private(set) var inputRms = 0.0
    @Published private(set) var spectrumBars = Array(repeating: 0.04, count: 24)
    @Published private(set) var routeTitle = "Not started"
    @Published private(set) var routeDetail = "Connect the wired adapter, then start detection."
    @Published private(set) var routeKind: OutputRouteKind = .blocked
    @Published var warningMessage: String?
    @Published var errorMessage: String?
    @Published var isScreenDimmed = false

    @Published var sensitivity = 62.5 {
        didSet {
            session?.setSensitivity(onThreshold)
        }
    }

    private var session: SoloDetectionSession?
    private var originalBrightness: CGFloat?

    var onThreshold: Double {
        0.50 - (sensitivity / 100) * 0.40
    }

    func toggleSession() {
        switch phase {
        case .stopped:
            Task { await start() }
        case .starting:
            break
        case .running:
            stop()
        }
    }

    func start() async {
        guard phase == .stopped else { return }
        phase = .starting
        errorMessage = nil
        warningMessage = nil

        let permissionGranted = await requestMicrophonePermission()
        guard permissionGranted else {
            phase = .stopped
            errorMessage = "Microphone permission is required for on-device snore detection."
            return
        }

        let session = SoloDetectionSession(sensitivity: onThreshold)
        session.onUpdate = { [weak self] update in
            Task { @MainActor in
                self?.apply(update)
            }
        }
        session.onWarning = { [weak self] warning in
            Task { @MainActor in
                self?.warningMessage = warning
            }
        }
        session.onRouteStatusChange = { [weak self] status in
            Task { @MainActor in
                self?.routeTitle = status.title
                self?.routeDetail = status.detail
                self?.routeKind = status.kind
            }
        }
        session.onFatalRouteChange = { [weak self] reason in
            Task { @MainActor in
                self?.errorMessage = reason
                self?.stop()
            }
        }

        do {
            try session.start()
            self.session = session
            routeTitle = session.routeStatus.title
            routeDetail = session.routeStatus.detail
            routeKind = session.routeStatus.kind
            phase = .running
            UIApplication.shared.isIdleTimerDisabled = true
        } catch {
            session.stop()
            phase = .stopped
            errorMessage = error.localizedDescription
        }
    }

    func stop() {
        session?.stop()
        session = nil
        phase = .stopped
        detectionState = .idle
        confidence = 0
        UIApplication.shared.isIdleTimerDisabled = false
        restoreBrightness()
    }

    func toggleDimScreen() {
        if isScreenDimmed {
            restoreBrightness()
        } else {
            originalBrightness = UIScreen.main.brightness
            UIScreen.main.brightness = 0.01
            isScreenDimmed = true
        }
    }

    private func apply(_ update: DetectionUpdate) {
        detectionState = update.state
        confidence = update.fusedScore
        mlScore = update.mlScore
        dspScore = update.dspScore
        spectralScore = update.spectralScore
        rhythmScore = update.rhythmScore
        inputRms = update.inputRms
        spectrumBars = update.spectrumBars
    }

    private func requestMicrophonePermission() async -> Bool {
        await withCheckedContinuation { continuation in
            AVAudioApplication.requestRecordPermission { granted in
                continuation.resume(returning: granted)
            }
        }
    }

    private func restoreBrightness() {
        if let originalBrightness {
            UIScreen.main.brightness = originalBrightness
        }
        originalBrightness = nil
        isScreenDimmed = false
    }
}
