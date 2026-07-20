# SleepEaseTech

**Snore-selective noise cancellation.** A bedside web app that identifies the
snoring of the person next to you — and only snoring, not alarms, voices,
fans, or traffic — and counteracts just that sound.

## How it "cancels" snoring

True anti-phase cancellation over a region of open air isn't physically
possible from a single device (anti-noise only cancels at one point in
space). SleepEaseTech instead delivers the outcome you actually want — *you
don't hear the snore, and nothing else is affected* — two real ways:

| Mode | What happens |
|------|--------------|
| **Speaker** (bedside) | When snoring is detected, the app plays masking noise spectrally shaped to *this snorer's* fingerprint, at the minimum effective level. It ramps in as an episode starts and fades to silence when it ends. |
| **Headphones** (passthrough) | Wearing earbuds passively blocks the room; the app feeds room audio back through them in real time **with the snore's frequencies gated out**. Alarms, voices, and everything else still come through — a real "cone of silence" for snoring only. |
| **Headband** (Bluetooth sleep headband) | Same snore-triggered masking as Speaker mode, streamed to a soft sleep headband's thin flat drivers and EQ-voiced for them (no wasted energy below 150 Hz, gentle presence lift, level suited to on-ear placement). The masking ramp is deliberately slower than Bluetooth latency, so A2DP works fine. |

## How it identifies snoring (and ignores everything else)

- **ML classifier (primary):** Google's YAMNet audio-event model (via
  TensorFlow.js, in-browser, nothing leaves the device) with its dedicated
  *Snoring* class.
- **DSP heuristics (fallback + confirmation):** snoring is low-frequency
  dominant (100–800 Hz) **and rhythmic** — one snore every 1.5–6 s, matching
  the breathing cycle. The rhythm cue is what rejects fans, which match the
  spectrum but are temporally steady. Works fully offline.
- **Hysteresis state machine:** 1 s of confirmation to engage, sticky across
  exhale gaps, gentle fade-out — no fluttering.

Anti-feedback design (speaker mode): browser echo cancellation removes the
app's own output from the mic; fingerprint learning freezes while masking is
audible; the mask level can only be raised by measurements taken while the
masker was silent, slew-limited and hard-capped by the volume ceiling slider.

## Run it

```bash
npm start        # serves on http://localhost:3001
```

Open on a phone or laptop at the bedside, pick a mode, tap **Start** (grants
the microphone), and use the moon button to dim the screen. In the morning,
tap **Stop** for the night's report: total snore time, episodes, per-hour
chart.

Append `?debug=1` to the URL for live detector scores and test controls.

## Hardware

The SleepEaseTech **headband** — a cloth/velcro sleep headband with built-in
flat Bluetooth speakers, purpose-built for snore-selective cancellation —
is blueprinted in [`hardware/`](hardware/README.md): concept & market
analysis, system architecture, a buildable-today MVP guide (this app is
the brain), a custom-electronics roadmap, prior-art landscape, and a
night-testing protocol.

## Tests

```bash
node tests/tests.js        # pure-DSP + state machine unit tests (Node)
# or open tests/test.html in a browser
```

## Notes

- Audio is processed entirely on-device; nothing is recorded or uploaded.
- If the YAMNet model can't load (offline), the app toasts "DSP mode" and
  keeps working on heuristics alone.
- Keep the tab foregrounded overnight (the app requests a screen wake lock
  and dims instead of locking; mobile browsers pause the mic in background).
