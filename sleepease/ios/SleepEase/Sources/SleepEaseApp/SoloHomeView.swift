import SwiftUI

struct SoloHomeView: View {
    @StateObject private var model = SoloSessionViewModel()

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                header
                routeCard

                if let error = model.errorMessage {
                    messageCard(
                        icon: "exclamationmark.octagon.fill",
                        text: error,
                        color: SleepEaseTheme.danger
                    )
                }
                if let warning = model.warningMessage {
                    messageCard(
                        icon: "waveform.slash",
                        text: warning,
                        color: SleepEaseTheme.warning
                    )
                }

                detectionCard
                spectrumCard
                sensitivityCard
                controls

                Text("Stage 1 detects only. It does not play masking audio yet.")
                    .font(.footnote.weight(.medium))
                    .foregroundStyle(.secondary)
                    .frame(maxWidth: .infinity)
                    .padding(.top, 6)
            }
            .padding(20)
        }
        .background(SleepEaseTheme.background.ignoresSafeArea())
        .onDisappear {
            model.stop()
        }
    }

    private var header: some View {
        HStack(alignment: .firstTextBaseline) {
            VStack(alignment: .leading, spacing: 3) {
                Text("SleepEase")
                    .font(.system(size: 31, weight: .bold, design: .rounded))
                Text("Solo detection")
                    .font(.subheadline.weight(.medium))
                    .foregroundStyle(.secondary)
            }
            Spacer()
            Text("STAGE 1")
                .font(.caption2.bold())
                .foregroundStyle(SleepEaseTheme.accent)
                .padding(.horizontal, 10)
                .padding(.vertical, 6)
                .background(SleepEaseTheme.accent.opacity(0.12), in: Capsule())
        }
    }

    private var routeCard: some View {
        HStack(alignment: .top, spacing: 14) {
            Image(systemName: routeIcon)
                .font(.title2.weight(.semibold))
                .foregroundStyle(routeColor)
                .frame(width: 40, height: 40)
                .background(routeColor.opacity(0.12), in: RoundedRectangle(cornerRadius: 12))

            VStack(alignment: .leading, spacing: 4) {
                Text(model.routeTitle)
                    .font(.headline)
                Text(model.routeDetail)
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .cardStyle()
    }

    private var detectionCard: some View {
        VStack(spacing: 18) {
            HStack {
                VStack(alignment: .leading, spacing: 5) {
                    Text(stateTitle)
                        .font(.title2.bold())
                    Text(stateSubtitle)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                Spacer()
                ZStack {
                    Circle()
                        .stroke(.white.opacity(0.08), lineWidth: 8)
                    Circle()
                        .trim(from: 0, to: max(0.002, model.confidence))
                        .stroke(
                            stateColor,
                            style: StrokeStyle(lineWidth: 8, lineCap: .round)
                        )
                        .rotationEffect(.degrees(-90))
                    Text(model.confidence, format: .percent.precision(.fractionLength(0)))
                        .font(.headline.monospacedDigit())
                }
                .frame(width: 76, height: 76)
            }

            HStack(spacing: 8) {
                scoreChip(title: "ML", value: model.mlScore)
                scoreChip(title: "DSP", value: model.dspScore)
                scoreChip(title: "Rhythm", value: model.rhythmScore)
            }
        }
        .cardStyle()
        .animation(.easeOut(duration: 0.25), value: model.confidence)
    }

    private var spectrumCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Label("Live spectrum", systemImage: "waveform")
                    .font(.headline)
                Spacer()
                Text("100 Hz – 4 kHz")
                    .font(.caption2.monospacedDigit())
                    .foregroundStyle(.secondary)
            }

            GeometryReader { proxy in
                HStack(alignment: .bottom, spacing: 3) {
                    ForEach(Array(model.spectrumBars.enumerated()), id: \.offset) { _, level in
                        RoundedRectangle(cornerRadius: 2)
                            .fill(
                                LinearGradient(
                                    colors: [
                                        SleepEaseTheme.accent.opacity(0.5),
                                        SleepEaseTheme.accent
                                    ],
                                    startPoint: .bottom,
                                    endPoint: .top
                                )
                            )
                            .frame(height: max(3, proxy.size.height * level))
                    }
                }
            }
            .frame(height: 92)
        }
        .cardStyle()
    }

    private var sensitivityCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text("Sensitivity")
                    .font(.headline)
                Spacer()
                Text("\(Int(model.sensitivity))")
                    .font(.headline.monospacedDigit())
                    .foregroundStyle(SleepEaseTheme.accent)
            }
            Slider(value: $model.sensitivity, in: 0...100)
                .tint(SleepEaseTheme.accent)
            HStack {
                Text("Fewer triggers")
                Spacer()
                Text("More sensitive")
            }
            .font(.caption2)
            .foregroundStyle(.secondary)
        }
        .cardStyle()
    }

    private var controls: some View {
        VStack(spacing: 12) {
            Button(action: model.toggleSession) {
                HStack {
                    if model.phase == .starting {
                        ProgressView()
                            .tint(.black)
                    } else {
                        Image(systemName: model.phase == .running ? "stop.fill" : "mic.fill")
                    }
                    Text(primaryButtonTitle)
                }
                .font(.headline)
                .foregroundStyle(.black)
                .frame(maxWidth: .infinity, minHeight: 54)
                .background(SleepEaseTheme.accent, in: RoundedRectangle(cornerRadius: 17))
            }
            .disabled(model.phase == .starting)

            Button(action: model.toggleDimScreen) {
                Label(
                    model.isScreenDimmed ? "Restore brightness" : "Dim screen",
                    systemImage: model.isScreenDimmed ? "sun.max.fill" : "moon.fill"
                )
                .font(.subheadline.bold())
                .frame(maxWidth: .infinity, minHeight: 48)
                .background(.white.opacity(0.06), in: RoundedRectangle(cornerRadius: 15))
            }
            .foregroundStyle(.primary)
        }
    }

    private func scoreChip(title: String, value: Double) -> some View {
        VStack(spacing: 3) {
            Text(title)
                .font(.caption2.weight(.semibold))
                .foregroundStyle(.secondary)
            Text(value, format: .percent.precision(.fractionLength(0)))
                .font(.caption.monospacedDigit().bold())
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 9)
        .background(.white.opacity(0.045), in: RoundedRectangle(cornerRadius: 11))
    }

    private func messageCard(icon: String, text: String, color: Color) -> some View {
        Label {
            Text(text)
                .font(.caption.weight(.medium))
                .fixedSize(horizontal: false, vertical: true)
        } icon: {
            Image(systemName: icon)
        }
        .foregroundStyle(color)
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(color.opacity(0.10), in: RoundedRectangle(cornerRadius: 15))
        .overlay {
            RoundedRectangle(cornerRadius: 15)
                .stroke(color.opacity(0.25))
        }
    }

    private var primaryButtonTitle: String {
        switch model.phase {
        case .stopped: "Start detection"
        case .starting: "Starting…"
        case .running: "Stop detection"
        }
    }

    private var stateTitle: String {
        switch model.detectionState {
        case .idle: "Listening"
        case .candidate: "Checking sound"
        case .active: "Snoring detected"
        case .releasing: "Watching for return"
        }
    }

    private var stateSubtitle: String {
        model.phase == .running
            ? "On-device analysis • no audio saved"
            : "Tap Start when the phone is bedside"
    }

    private var stateColor: Color {
        switch model.detectionState {
        case .idle: SleepEaseTheme.accent
        case .candidate: SleepEaseTheme.warning
        case .active: SleepEaseTheme.danger
        case .releasing: SleepEaseTheme.warning
        }
    }

    private var routeColor: Color {
        switch model.routeKind {
        case .wired: SleepEaseTheme.accent
        case .localTesting: SleepEaseTheme.warning
        case .blocked: .secondary
        }
    }

    private var routeIcon: String {
        switch model.routeKind {
        case .wired: "cable.connector"
        case .localTesting: "iphone"
        case .blocked: "cable.connector.slash"
        }
    }
}

private extension View {
    func cardStyle() -> some View {
        padding(17)
            .background(SleepEaseTheme.card, in: RoundedRectangle(cornerRadius: 20))
            .overlay {
                RoundedRectangle(cornerRadius: 20)
                    .stroke(.white.opacity(0.055))
            }
    }
}
