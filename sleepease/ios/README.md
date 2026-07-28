# SleepEaseTech iOS

## Native implementation status

The native Swift/SwiftUI implementation is now under
[`SleepEase/`](SleepEase/) with an openable
[`SleepEase.xcodeproj`](SleepEase.xcodeproj).

Stage 1 is implemented:

- Solo-mode onboarding and low-light live dashboard
- `.playAndRecord` + `.mixWithOthers` audio session, with no Bluetooth
  category options and no ducking
- Bluetooth/AirPlay route blocking and wired-route status
- built-in `SoundAnalysis` classifier with DSP-only fallback
- the validated 2048-point spectral cue, 30-second rhythm cue, score
  fusion, ML decay, hysteresis, and dead-microphone guard
- background audio mode, screen dimming, and no audio storage
- a reusable `SleepEaseCore` framework with XCTest coverage

Stage 1 deliberately does **not** generate masking audio or connect two
devices. Those are Stage 2 and Stage 3 respectively, after detection is
validated on a physical iPhone.

### Run it

1. Install the full current Xcode release (Command Line Tools alone do not
   include the iOS SDK or Simulator).
2. Open `SleepEase.xcodeproj`.
3. In the SleepEase target's Signing & Capabilities tab, select your
   development team.
4. Run on a physical iPhone. The microphone and audio-route acceptance
   checks cannot be meaningfully validated in Simulator.
5. For the free Stage 1 detection test, the phone's local output is
   accepted. For the product route and Stage 2, connect the wired adapter
   and transmitter.

The portable core can be checked without Xcode:

```sh
cd sleepease/ios
swift run SleepEaseCoreChecks
```

The Xcode scheme also contains the full `SleepEaseCoreTests` XCTest suite.

## Original handoff package

Everything needed to have Codex (or any iOS developer) build the native
app. Start with [CODEX-PROMPT.md](CODEX-PROMPT.md) — it is written to be
pasted straight in.

| File | Purpose |
|---|---|
| [CODEX-PROMPT.md](CODEX-PROMPT.md) | **The prompt.** Copy-paste into Codex; attach the other three files |
| [AUDIO-ROUTING.md](AUDIO-ROUTING.md) | The iOS Bluetooth constraint that dictates the whole design — read first |
| [SPEC.md](SPEC.md) | Roles, screens, device-link protocol, acceptance tests |
| [ALGORITHM.md](ALGORITHM.md) | Field-validated detection + masking algorithm, with every constant |

Optional but useful to attach: the working web implementation in
[`../src/js/`](../src/js/) and its 30 unit tests in
[`../tests/tests.js`](../tests/tests.js).

## Why native, in one paragraph

The goal is: Bluetooth sleep headband on your ears, your own Spotify
playlist playing, snoring detected from across the room and covered by
matched masking — and nothing audible in the room. The blocker is not the
browser. **iOS cannot hold a Bluetooth A2DP output while any audio input is
active** (A2DP is output-only and can't do duplex, so recording forces the
headset to HFP call mode). A native app hits that same wall *if it uses the
phone's own Bluetooth radio*. Native is still required, for a different
reason: only a native app can set `.mixWithOthers`, which is what lets
Spotify keep playing underneath. A web page on iOS always seizes the audio
session and stops other apps.

Two architectures get around the radio constraint:

```
A — SOLO (preferred, one phone)
 iPhone ──wired adapter──► BT transmitter ──A2DP──► headband
   mic stays live ✓        iOS sees "headphones", no BT profile negotiated

B — PAIRED (fallback, two devices)
 LISTENER (bedside, spare device)        PLAYER (your iPhone)
 mic ON, no audio out          ──────►   no mic, A2DP intact
 runs snore detection          events    Spotify keeps playing
 near the snorer                         + masking mixed on top → headband
```

**Free way to test the Solo principle before buying anything:** plug
ordinary wired earbuds into the phone, start Spotify, run the app. If
detection works while the music keeps playing, the route is proven and the
transmitter just replaces the wire.

## What's already proven

From three nights of field testing with the web app:

- **Detection works.** Night of Jul 23, iPhone mic at 1–2 ft from the
  snorer: a 10-minute continuous snore run caught at **0.99 confidence**,
  15 episodes over 76 minutes, with fans and speech correctly ignored.
- **The Bluetooth conflict is real and fatal.** Nights of Jul 24 and 26,
  same phone with the headband connected: captured levels of −104 to
  −114 dBFS (no signal) and Spotify refused to play.
- **The algorithm constants are tuned**, not guesses — see
  [ALGORITHM.md](ALGORITHM.md).

So the native build is not exploratory. It is porting a validated detector
into an architecture that removes the one blocker.

## If you only have one iOS device

The Listener can be any spare phone, tablet, or laptop running the existing
web app — it already works. In that case build the Player first and add the
optional relay described in [SPEC.md](SPEC.md) § "Web listener bridge".
