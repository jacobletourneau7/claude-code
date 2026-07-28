import SwiftUI

struct RootView: View {
    @AppStorage("hasSelectedInitialMode") private var hasSelectedInitialMode = false

    var body: some View {
        Group {
            if hasSelectedInitialMode {
                SoloHomeView()
            } else {
                ModePickerView {
                    hasSelectedInitialMode = true
                }
            }
        }
        .background(SleepEaseTheme.background.ignoresSafeArea())
    }
}

private struct ModePickerView: View {
    let chooseSolo: () -> Void

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 24) {
                VStack(alignment: .leading, spacing: 8) {
                    Text("SleepEase")
                        .font(.system(size: 38, weight: .bold, design: .rounded))
                    Text("Choose how you’ll use the app.")
                        .font(.title3)
                        .foregroundStyle(.secondary)
                }

                Button(action: chooseSolo) {
                    modeCard(
                        icon: "iphone.gen3.radiowaves.left.and.right",
                        title: "Solo",
                        subtitle: "One iPhone with wired audio out to your transmitter.",
                        badge: "Build now",
                        enabled: true
                    )
                }
                .buttonStyle(.plain)

                modeCard(
                    icon: "iphone.gen3.radiowaves.left.and.right",
                    title: "Paired",
                    subtitle: "A bedside Listener and a separate Player phone.",
                    badge: "Later stage",
                    enabled: false
                )

                Label(
                    "No audio is recorded, saved, or uploaded.",
                    systemImage: "lock.shield.fill"
                )
                .font(.footnote.weight(.medium))
                .foregroundStyle(.secondary)
                .padding(.top, 8)
            }
            .padding(24)
        }
    }

    private func modeCard(
        icon: String,
        title: String,
        subtitle: String,
        badge: String,
        enabled: Bool
    ) -> some View {
        HStack(spacing: 18) {
            Image(systemName: icon)
                .font(.system(size: 29, weight: .semibold))
                .foregroundStyle(enabled ? SleepEaseTheme.accent : .secondary)
                .frame(width: 48, height: 48)
                .background(.white.opacity(0.05), in: RoundedRectangle(cornerRadius: 14))

            VStack(alignment: .leading, spacing: 6) {
                HStack {
                    Text(title)
                        .font(.title2.bold())
                    Spacer()
                    Text(badge.uppercased())
                        .font(.caption2.bold())
                        .foregroundStyle(enabled ? SleepEaseTheme.accent : .secondary)
                }
                Text(subtitle)
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                    .multilineTextAlignment(.leading)
            }
        }
        .padding(20)
        .background(SleepEaseTheme.card, in: RoundedRectangle(cornerRadius: 22))
        .overlay {
            RoundedRectangle(cornerRadius: 22)
                .stroke(enabled ? SleepEaseTheme.accent.opacity(0.45) : .white.opacity(0.06))
        }
        .opacity(enabled ? 1 : 0.58)
    }
}
