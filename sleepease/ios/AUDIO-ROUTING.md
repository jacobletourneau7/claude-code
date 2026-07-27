# Audio Routing — What iOS Will and Won't Allow

**Read this before writing any code.** It is the single constraint that
determines the app's architecture. Several nights of field testing and a
review of Apple's routing rules led here.

## The rule

Bluetooth audio uses two different profiles:

| Profile | Direction | Quality | Used when |
|---|---|---|---|
| **A2DP** | output only | stereo, full-band (music) | nothing is recording |
| **HFP/HSP** | duplex (in + out) | mono, 8–16 kHz "call" audio | **any** audio input is active |

A2DP cannot carry a return channel, so it **cannot participate in duplex
routing and is disallowed while recording**. The instant an app activates
an audio input, iOS forces every Bluetooth audio device to HFP. This is a
deliberate Core Audio design decision (routes must be clock- and
latency-consistent), not a bug and not something entitlements unlock.

### Impossible routes — do not attempt

- ❌ Built-in microphone **+** Bluetooth A2DP output
- ❌ Wired microphone **+** Bluetooth A2DP output
- ❌ Recording anything while another app streams music to A2DP

`setPreferredInput(builtInMic)` does **not** rescue this. Setting
`.allowBluetoothA2DP` does not either — if `.allowBluetooth` is also set
and the device supports both, Core Audio prefers HFP. Omitting
`.allowBluetooth` fixes *route selection* bugs (a real, separate issue) but
does not make A2DP available during capture.

### Field evidence (SleepEaseTech, July 2026)

Three nights, iPhone + Bluetooth sleep headband, web app:

| Night | Setup | Captured level | Peak confidence | Outcome |
|---|---|---|---|---|
| Jul 23 | iPhone mic + **phone speaker** | ~−80 dBFS | **0.99** | worked; 10-min snore run detected |
| Jul 24 | iPhone mic + **BT headband** | ~−114 dBFS | 0.11 | deaf; music would not play |
| Jul 26 | iPhone mic + **BT headband** | ~−104 dBFS | 0.25 | deaf; music would not play |

−104 to −114 dBFS is no signal. The mic had moved to the headband (on the
listener's head, not near the snorer) and music playback was suspended.
Exactly what the routing rule predicts.

## What this means for the product

The constraint is on **the phone's own Bluetooth radio**. So there are two
ways out: keep Bluetooth off the phone entirely (Architecture A), or put
the microphone on a different device (Architecture B).

---

## Architecture A — one phone + an analog Bluetooth transmitter (preferred)

The decisive detail: **iOS only enforces the A2DP/HFP rule for its own
Bluetooth radio.** If the phone's output is a *wired* accessory, iOS sees a
plain headphone route, negotiates no Bluetooth profile at all, and happily
keeps the built-in mic live.

So put the Bluetooth link *downstream of the wire*, where the phone can't
see it:

```
        ┌──────── all of this stays on the nightstand ────────┐
        │  iPhone ──short cable──► analog BT transmitter      │ ))) A2DP )))  headband
        │   mic live ✓             (battery powered, ~$25)    │               (on your head,
        └────────────────────────────────────────────────────-┘                still wireless ✓)
```

**Nothing is wired to the listener.** The only cable runs between two
objects that both sit on the nightstand and never move. The user keeps
wearing their existing wireless Bluetooth headband exactly as before — this
is not a "wired headphones" solution, and it should never be described as
one. iOS simply sees "headphones plugged in" and therefore negotiates no
Bluetooth profile, which is the whole trick.

Result on a single phone: mic live near the snorer ✓ · full-quality audio
to the existing Bluetooth headband ✓ · Spotify keeps playing ✓ · nothing
audible in the room ✓.

Transmitter latency (~100–200 ms, or ~40 ms with aptX-LL) is irrelevant
here — the masking envelope ramps over ~1.5 s by design.

**Is the route already proven?** Partly. The Jul 23 night below used the
phone's mic with a *non-Bluetooth* output (its own speaker) and detection
worked at 0.99 confidence — that is the same routing class as wired-out, so
the mic side is settled. What is *not* yet proven on this handset is
Spotify continuing to play underneath, because that requires
`.mixWithOthers`, which only a native app can set. A web page on iOS always
seizes the audio session. So the transmitter and the native app are both
needed; neither alone delivers the full result.

(If wired earbuds happen to be available, plugging them in and running the
app is a free way to sanity-check the output route — but they are only a
test instrument, never the product.)

Caveats to check on the real hardware:
- Prefer an **analog** transmitter fed from the headphone adapter. A
  *digital* Lightning transmitter (e.g. KOKKIA i10L) may enumerate as a USB
  audio accessory; that is still a wired route, but verify it doesn't
  present itself as a headset with a mic.
- Charge the transmitter nightly; it's another battery in the chain.

---

## Architecture B — two devices (fallback, no extra hardware)

```
┌──────────────────────────┐         ┌───────────────────────────┐
│ LISTENER  (bedside)      │         │ PLAYER  (user's iPhone)   │
│ spare iPhone/iPad        │         │                           │
│                          │  local  │ • NEVER opens an input    │
│ • built-in mic ON        │  link   │   → A2DP stays intact     │
│ • snore detection        │ ──────► │ • Spotify keeps playing   │
│ • sends snore events     │ events  │ • masking mixes on top    │
│ • outputs NO audio       │  only   │ • → BT headband (A2DP) ✓  │
└──────────────────────────┘         └───────────────────────────┘
        near the snorer                    on the listener's head
```

Why each side is safe:

- **Listener** records but never plays, so it doesn't care that its own
  Bluetooth would drop to HFP — it has no Bluetooth output. Keep it on a
  charger; its speaker stays silent all night.
- **Player** never activates an input, so iOS has no reason to leave A2DP.
  Category `.playback` with `.mixWithOthers` lets the masking sit on top of
  Spotify without ducking or interrupting it.

Only a data link crosses between them (a few bytes per snore event), so
latency of 50–300 ms is irrelevant — the masking ramp is ~1.5 s by design.

## Summary of every viable configuration

| Configuration | Devices | Extra hardware | Nothing wired to the user | Keeps BT headband | Spotify | Verdict |
|---|---|---|---|---|---|---|
| **A. Nightstand transmitter** | 1 | adapter + transmitter (~$35) | ✅ | ✅ | ✅ | **preferred** |
| **B. Two devices** | 2 | none (uses a spare) | ✅ | ✅ | ✅ | good if a spare exists |
| A′. Wired sleep headband | 1 | wired headband (~$18) | ❌ cable to head | ❌ replaces it | ✅ | rejected by this user |
| Phone speaker only | 1 | none | ✅ | n/a | ✅ | works, but audible in the room |
| Phone mic + phone's own BT | 1 | none | ✅ | — | ❌ | **impossible** — see above |

**Also ruled out:** Bluetooth LE Audio, whose LC3 codec *does* support
high-quality bidirectional audio and would solve this on one phone with no
extra hardware — but as of 2026 iPhones do not support LE Audio at all, and
Apple has announced no plans to. Buying an LE Audio headband does not help.

Note that a **native app is required for Spotify to keep playing in every
row above**: only a native app can set `.mixWithOthers` on its audio
session. A web page on iOS takes over the audio session and interrupts
other apps' playback, regardless of how the output is routed.

## Sources

- [Apple: `allowBluetoothA2DP`](https://developer.apple.com/documentation/avfaudio/avaudiosession/categoryoptions-swift.struct/allowbluetootha2dp)
- [Apple Developer Forums: recording on built-in mic while playing to AirPods](https://developer.apple.com/forums/thread/741513)
- [Understanding AVAudioSession routes on iOS](https://medium.com/@mehsamadi/understanding-avaudiosession-routes-on-ios-7718d934d0c0)
