# SleepEaseTech iOS — Product & Technical Spec

## What the app is for

One person is kept awake by their partner's snoring. They want to wear a
comfortable Bluetooth sleep headband, listen to their own Spotify playlist,
and have the snoring covered — **only** the snoring, and **only** while it
is actually happening — without any sound in the room that would disturb
their partner.

Everything about the design follows from one constraint (full detail in
[AUDIO-ROUTING.md](AUDIO-ROUTING.md)): **iOS cannot record audio and hold a
Bluetooth A2DP output at the same time** — on *its own* radio. Two ways
out, and the app supports both.

## Two supported architectures

### A — Solo (build this first)
One phone. Audio leaves it through a **wired** output (headphone adapter),
into a small analog Bluetooth transmitter, which sends A2DP to the
headband. iOS sees only "headphones plugged in", so no Bluetooth profile is
negotiated and the built-in mic stays live. Detection and masking run in
one app, one process, no networking.

This is the primary product: simpler to build, simpler to use, no second
device to keep charged. Works identically with a plain wired sleep headband
(no transmitter) — that's the zero-risk way to test it.

### B — Paired (fallback, build second)
Two devices, for users who have a spare and don't want extra hardware. The
**Listener** (bedside) records and detects; the **Player** (user's phone)
never opens an input, so its own Bluetooth A2DP survives. Events cross over
MultipeerConnectivity.

Ship A first and validate it end to end. B reuses all the same detection
and masking code — only the transport between them differs.

## Roles (Architecture B)

A single app binary; the user picks a role at launch (remembered after).

### Listener — the bedside device
Runs on a spare iPhone or iPad on the nightstand, plugged in, ~1–2 ft from
the snorer (validated distance; detection worked at 0.99 confidence there).

- Activates the built-in microphone; category `.record` or
  `.playAndRecord`, background mode `audio`.
- **Outputs no audio at all.** Its speaker stays silent so the partner is
  undisturbed and the mic can never hear our own masking.
- Runs the full detection stack ([ALGORITHM.md](ALGORITHM.md) §1).
- Broadcasts state changes and the learned snore fingerprint to the Player.
- Owns the session log and morning report (it is the device that knows what
  actually happened acoustically).
- Screen dims to near-black; keeps the display awake (`isIdleTimerDisabled`).

### Player — the user's iPhone
- **Never activates an audio input.** Category `.playback` with
  `.mixWithOthers`, background mode `audio`.
- Spotify (or any app) keeps playing normally to the Bluetooth headband.
- On a `snoreStarted` event, ramps spectrum-matched masking over the music
  ([ALGORITHM.md](ALGORITHM.md) §3); fades to silence on `snoreEnded`.
- Controls: volume ceiling, voicing (headband/speaker), connection status.

## Device link

Use **MultipeerConnectivity** — peer-to-peer over local Wi-Fi/AWDL, no
server, no accounts, no internet dependency. Both devices are on the same
nightstand, so range is a non-issue.

- Service type: `sleepease-link`.
- Listener advertises; Player browses and auto-reconnects.
- Send with `.reliable` — messages are tiny and ordering matters.

Message payloads (JSON, versioned):

| Message | Direction | Fields |
|---|---|---|
| `hello` | both | `role`, `appVersion`, `protocolVersion` |
| `snoreState` | L → P | `state` (`active`/`releasing`/`idle`), `confidence`, `timestamp` |
| `fingerprint` | L → P | `bands[8]` (dB), `snoreExcess` |
| `settings` | P → L | `sensitivity` (0–100) |
| `heartbeat` | L → P | every 10 s; Player fades masking out if 3 are missed |

Link latency (50–300 ms) is immaterial: the masking attack is ~1.5 s.

**Reconnection must be silent and automatic.** A dropped link mid-night
must not wake anyone: on link loss the Player fades masking out and keeps
browsing; on restore it resumes. Never play an alert sound.

### Web listener bridge (fallback, only if the user has one iOS device)
The existing web app can act as Listener on a laptop or old phone. In that
case add an optional Supabase Realtime channel carrying the same
`snoreState` messages, selectable in settings. Build this **only after**
the Multipeer path works.

## Solo mode (Architecture A) — the primary build

One screen, one audio session, no networking. It is the Listener and the
Player in the same process:

- Audio session: `.playAndRecord` with **`.mixWithOthers`** (essential —
  this is what lets Spotify keep playing), `.defaultToSpeaker` **off**, and
  **never** `.allowBluetooth`.
- Detection runs exactly as in [ALGORITHM.md](ALGORITHM.md) §1 from the
  built-in mic; masking synthesis per §3 with the `headband` voicing.
- On start, check the output route. If it is a Bluetooth port
  (`.bluetoothA2DP`, `.bluetoothHFP`), show a blocking explanation: audio
  must go out through the wired adapter, or the mic will be hijacked. If it
  is `.headphones` / a USB or Lightning accessory, proceed.
- Also run the capture-route check (sample rate ≤ 16 kHz ⇒ call mode) and
  the dead-mic guard from §1.4.

## Screens

1. **Mode picker** (first launch): **Solo** (one phone + wired-out to a
   Bluetooth transmitter or wired headband) vs **Paired** (two devices),
   each with a small diagram. Default to Solo.
2. **Solo home**: connection/route status ("Output: wired ✓ — safe"),
   confidence meter, state badge, spectrum, sensitivity and volume-ceiling
   sliders, Start/Stop, dim-screen button.

For Architecture B, additionally:

3. **Role picker**: two large cards, plain-language descriptions, with a
   diagram of the two-device layout.
4. **Listener home**: connection status, live confidence meter, state badge
   (Listening / Snoring detected), spectrum view, sensitivity slider,
   Start/Stop, dim-screen button.
5. **Player home**: connection status, state badge (Idle / Masking), volume
   ceiling slider, voicing picker, "test masking" button, Start/Stop.

Both architectures:

6. **Morning report**: total snore time, episode count, longest episode,
   per-hour chart, episode list, Export/Share (JSON).
7. **History**: past nights, newest first; view or export any.

Visual style: near-black background, one accent colour, large touch
targets, minimum brightness — this is operated half-asleep in a dark room.
Nothing on either screen may flash or make a sound at night.

## Setup guidance in-app

The Player screen must state the requirement plainly, because it is not
obvious and it is the thing that breaks the product:

> Pair your headband to **this** phone. Keep the Listener device's
> Bluetooth off or unpaired from the headband — if it records while
> connected to the headband, the microphone moves to your head and
> detection stops.

Show a warning if the Player detects it has an active audio input, or if
the Listener detects a call-mode capture route (≤16 kHz).

## Non-goals for v1

- No true active noise cancellation. Masking only. Do not claim otherwise
  anywhere in the UI or App Store copy: an unsealed headband over Bluetooth
  physically cannot phase-cancel.
- No sleep-apnea or any medical claim — wellness positioning only.
- No account, no cloud storage, no audio ever leaves the device. Only
  episode statistics are stored. Keep this true; it is a selling point.

## Acceptance tests

1. **The core scenario.** Spotify playing to the Bluetooth headband from
   the Player; Listener on the nightstand. Play a snoring recording near
   the Listener → within ~3 s masking ramps in over the music through the
   headband, music never stops or ducks, nothing audible in the room.
   Silence the recording → masking fades out within ~10 s.
2. **Specificity.** Box fan, conversation, TV, and running water for 2 min
   each near the Listener → never enters `active`. (The fan is the designed
   hard case: it passes the spectral cue and must fail the rhythm cue.)
3. **Alarm audibility.** With masking at the ceiling level, the user's
   normal alarm is clearly audible.
4. **Overnight.** 8 h with both screens locked → no dropped session, no
   memory growth, morning report populated, both devices survive on
   chargers.
5. **Link loss.** Airplane-mode the Listener mid-masking → Player fades out
   silently within ~30 s; restore → reconnects and resumes without a sound.
6. **Dead mic.** Cover/disable the Listener's mic → the silence guard warns
   within ~10 s and logs **no** episodes regardless of sensitivity.
7. **Data durability.** Force-quit the Listener mid-session → the night
   still appears in History with a sensible end time.
