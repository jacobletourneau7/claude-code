# 04 — Custom Hardware Roadmap

Three stages; each ships something usable and gates the spend on the next.

## Stage 1 — Phone-brain MVP (now; ~$0–75)

**Build:** [03 — MVP Build Guide](03-mvp-build-guide.md). Phone runs the
app in Headband mode; donor Bluetooth band delivers the masking.

**Purpose:** prove the two make-or-break claims with a real bed partner:
1. Detection is accurate *in your bedroom* — snores caught, fans/speech/TV
   ignored (protocol in [06 — Test Plan](06-test-plan.md)).
2. Snore-triggered masking actually improves the partner's night —
   subjectively and in the morning-report numbers.

**Exit criteria → Stage 2:**
- ≥5 nights logged; detection precision/recall subjectively ≥ "it caught
  essentially every snoring stretch and never masked at random"
- Partner prefers SleepEase nights over baseline nights (simple 1–5
  disturbance rating, lower on masked nights)
- Comfort: band worn until morning ≥4 of 5 nights (didn't take it off)

## Stage 2 — Bedside hub (~$60–90 in parts)

**Build:** Raspberry Pi Zero 2 W (~$15–20) + I2S MEMS microphone
(INMP441 or SPH0645, ~$5–7) in a small case at the bedside; port the
detection stack (YAMNet via `tflite-runtime` in Python, or Node with
`@tensorflow/tfjs-node`; the app's DSP heuristics and state machine port
line-for-line — they're pure functions in `../src/js/dsp-math.js` and
`../src/js/detector.js`).

Audio out to the band via a low-latency path:
- aptX-LL / aptX Adaptive USB transmitter (~$25–35, ~40 ms), or
- 2.4 GHz proprietary audio dongle pair (<20 ms), or
- wired connection to the band for the latency-critical experiments.

Phone becomes an optional dashboard (BLE GATT or a small web server on
the hub serving the existing report UI).

**Unlocks:** always-on operation (no phone overnight), and at ~40 ms the
**gated passthrough** becomes real: stream room audio to the band with the
snore band gated out, so a masked sleeper still hears the alarm clearly.

**Exit criteria → Stage 3:**
- 30 consecutive unattended nights without a missed session
- Passthrough validated: alarm/voice audibility test passes under masking
- A distilled 2-class snore classifier (teacher: YAMNet+DSP fused labels
  from logged nights) matches the full stack's accuracy — this model is
  what Stage 3's chip will run

## Stage 3 — Integrated band with removable pod (tooling + certification $)

**Concept:** the cloth band is a dumb, machine-washable textile with a
pocket and pogo-pin/snap connector; all electronics live in a slim pod.

**Candidate silicon** (both run user DSP + BT audio + ANC hardware):
- Qualcomm QCC517x family (QCC5171 class): programmable DSP, hybrid ANC
  support, LE Audio, mature earbud toolchain
- Airoha AB1577 class: cost-optimized ANC BT audio SoC, big-volume
  earbud supply chain

**Pod contents:** SoC module (pre-certified — see regulatory below), one
feed-forward MEMS mic per ear side, flat 300–500 mAh LiPo, USB-C or
pogo-pin charging, driver pair reused from validated Stage-1/2 hardware.

**Firmware:** distilled snore classifier + the ported state machine and
masker running on-chip (zero-latency path, phone-free); **feed-forward ANC
as an assist** — honestly scoped to a few dB of extra attenuation in
100–400 Hz, because an unsealed on-ear driver cannot do QuietOn-depth
cancellation; masking remains the primary mechanism.

**BLE companion protocol** (one GATT service):

| Characteristic | Type | Purpose |
|---|---|---|
| `mode` | u8 RW | 0 off, 1 masking, 2 masking+ANC-assist |
| `sensitivity` | u8 RW | maps to the detector's T_on |
| `ceiling` | u8 RW | output hard cap |
| `session_stats` | bytes RN | episode log the app renders as the morning report |
| `fingerprint` | bytes RW | 8-band snore profile sync with the app |

**Exit criteria → production:** EVT pod on 10 test users reproducing
Stage-2 outcomes; BOM cost target ≤ $35 at 1k units; wash-cycle test of
the textile ≥ 30 cycles.

## Regulatory & practical notes (all stages before selling)

- **Radio certification:** use pre-certified Bluetooth modules
  (FCC/CE/ISED modular approval) to avoid intentional-radiator testing;
  full-product testing still applies (unintentional radiator, battery
  safety UN38.3 for shipping).
- **No medical claims.** "Comfort/wellness device that masks snoring
  sounds" — not "treats snoring/apnea." Detecting *sleep apnea* or making
  therapeutic claims would pull the product into medical-device territory
  (FDA/MDR); don't, at least until that's a deliberate strategy with
  counsel.
- **Skin contact:** OEKO-TEX-class textiles, nickel-free hardware.
- **Privacy by architecture:** all audio processing on-device (phone, hub,
  or pod); only episode statistics are stored; nothing leaves the bedroom.
  This is both the right thing and a marketing asset — keep it true.
- **IP:** before any commercialization spend, run the formal
  freedom-to-operate search flagged in
  [05 — Prior Art](05-prior-art-landscape.md).
