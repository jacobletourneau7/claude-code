# Codex Prompt

Copy everything in the block below into Codex. Attach or paste alongside
it: `SPEC.md`, `ALGORITHM.md`, `AUDIO-ROUTING.md`, and (optionally) the
reference JS in `../src/js/` and tests in `../tests/tests.js`.

---

```
Build a native iOS app in Swift called SleepEase.

## Context

I'm building a snore-masking product. My partner snores; I want to wear a
Bluetooth sleep headband, listen to my own Spotify playlist, and have only
the snoring covered — only while it's actually happening — with no sound in
the room that would disturb her.

I already have a working web version whose detection algorithm is validated
against real overnight recordings (a 10-minute continuous snore run detected
at 0.99 confidence; fans, speech and TV correctly ignored). I'm moving to
native because of an iOS audio-routing constraint, described below.

## The constraint that dictates the architecture — read AUDIO-ROUTING.md first

iOS cannot hold a Bluetooth A2DP output while any audio input is active.
A2DP is output-only and can't do duplex, so the moment recording starts,
Bluetooth is forced to HFP call mode: the microphone moves to the headset
and music playback stops. Apple lists "built-in microphone + Bluetooth A2DP
output" as an impossible route. I verified this empirically across three
nights — captured levels of −104 to −114 dBFS (i.e. nothing).

Do NOT try to work around this with setPreferredInput, .allowBluetoothA2DP,
entitlements, or AVAudioEngine trickery. It cannot be done on the phone's
own Bluetooth radio. If you think you've found a way, you've misread the
routing rules — stop and tell me instead of shipping something that fails
silently overnight.

The way out is that the rule only binds the phone's *own* radio. So there
are two supported architectures, and I want both, in this order:

**A — Solo (build first, this is the primary product).** One phone. Audio
leaves it through a WIRED output (Lightning/USB-C headphone adapter) into a
small analog Bluetooth transmitter that relays A2DP to my headband. iOS
sees only "headphones plugged in", negotiates no Bluetooth profile, and the
built-in mic stays live. Detection and masking run in one app, one process,
no networking. Audio session: .playAndRecord with .mixWithOthers so Spotify
keeps playing. Never .allowBluetooth.

**B — Paired (build second).** Two devices, for when no transmitter is
available. LISTENER (spare iPhone/iPad, bedside): mic on, detection
running, NO audio output at all. PLAYER (my iPhone): never opens an input,
so its own A2DP survives; receives snore events and mixes masking on top.
Link them with MultipeerConnectivity (no server, no accounts, no internet).

Same detection and masking code powers both; only the transport differs.
Mode chosen at launch, defaulting to Solo.

## What to build

Follow SPEC.md for roles, screens, link protocol, and acceptance tests.
Follow ALGORITHM.md exactly for detection and masking — every constant in
it is field-validated. Translate it; do not redesign it.

Key points to get right:
- Solo mode: audio session .playAndRecord + .mixWithOthers, never
  .allowBluetooth. On start, inspect the output route: if it's a Bluetooth
  port, block with an explanation that audio must leave via the wired
  adapter; if it's headphones/USB/Lightning, proceed.
- Listener: SoundAnalysis (SNClassifySoundRequest .version1) for the
  `snoring` classification, fused with the DSP spectral + rhythm heuristics
  in ALGORITHM.md §1. Print knownClassifications at startup to verify the
  label strings, and fall back to DSP-only if they're missing.
- Listener: keep the dead-microphone guard (ALGORITHM.md §1.4). Without it,
  a hijacked mic silently produces fake episodes — this cost me three
  nights of bad data.
- Player: AVAudioSession category .playback with .mixWithOthers, and NEVER
  .playAndRecord. Do not use .duckOthers — the music must not dip.
- Player: masking synthesis chain and voicings per ALGORITHM.md §3,
  including the ~1.5 s attack and the runaway-level protection.
- Both: `audio` background mode; must run all night with screens locked.
- Session logging must survive a force-quit: persist on start, on every
  episode boundary, and on a 30 s heartbeat; close out incomplete sessions
  on next launch (ALGORITHM.md §4).
- Everything on-device. No audio recording is ever saved or transmitted —
  only detection events and episode statistics.

## Constraints and style

- Swift + SwiftUI, iOS 17+, no third-party dependencies.
- A single Xcode project I can open and run on two devices.
- Dark, low-brightness UI — this is used half-asleep in a dark bedroom.
  Nothing may flash or play a sound at night, including on link loss.
- Unit-test the pure logic: the state machine transitions, the DSP scoring,
  the fingerprint→filter-gain mapping, and the session-recovery path.
  ../tests/tests.js has 30 tests encoding the expected behaviour — port the
  relevant ones.
- No medical claims and no "noise cancellation" language anywhere in the
  UI. It is masking, and an unsealed Bluetooth headband cannot phase-cancel.

## How to work

Start by telling me your plan and any point where you disagree with the
spec — especially if you believe an audio-routing assumption is wrong.

Then build in this order and let me verify at each step; I'd rather
validate in stages than receive a finished app that fails on night one:
1. Solo mode with detection only (no masking) — I'll check it detects a
   snoring recording and ignores a fan.
2. Add masking, and confirm Spotify keeps playing over wired output.
3. Only then, Paired mode.
```

---

## After Codex finishes

Verify in this order — the first two catch the failure modes that actually
bit the web build:

1. **Player alone**: start Spotify to the headband, launch the Player, tap
   "test masking". Music must keep playing, masking must layer over it, and
   the audio must stay full-quality (not call-quality). If music stops or
   goes tinny, the Player is opening an input somewhere — find it.
2. **Listener alone**: play a snoring recording nearby, watch the
   confidence meter and state badge. Then run the specificity battery (fan,
   speech, TV, water). Only proceed when both pass.
3. **Both together**: the full scenario in SPEC.md § Acceptance tests #1.
4. **Overnight**, then export the JSON and compare the report against how
   the night actually felt.
