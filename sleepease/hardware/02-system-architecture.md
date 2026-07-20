# 02 — System Architecture

Three build stages share one signal-processing core (the SleepEaseTech
app's detection + masking engine) and swap where it runs and how audio
reaches the ears.

## The physics that shapes every decision

> **Latency box — read this first.**
> Bluetooth A2DP audio adds **~100–250 ms** of end-to-end latency (codec +
> buffering). Phase-cancellation ANC needs the anti-noise to arrive at the
> ear within *fractions of a millisecond* of the offending wavefront —
> so **no architecture that routes audio through standard Bluetooth can do
> true ANC**. What *does* work through Bluetooth is anything slower than
> the link: SleepEaseTech's masking deliberately ramps over ~1.5 s, so
> A2DP latency disappears inside the ramp.
>
> Second constraint: **flat on-ear speakers provide almost no passive
> isolation and no ear seal.** QuietOn-style deep ANC works because the
> bud seals the canal. An open cloth band can't match that — which is why
> masking (drowning the snore in matched sound) is the primary mechanism
> in every stage, and ANC appears only in Stage 3, honestly framed as an
> *assist* of a few dB in the 100–400 Hz range, not silence.

## Stage 1 — MVP: phone as the brain (buildable today)

![MVP system block diagram](diagrams/mvp-system-block.svg)

```
Snorer ~~~> Phone microphone (or wired lavalier placed near the snorer)
              │
              ▼
      SleepEaseTech app (Headband mode)
      • YAMNet ML classifier + DSP rhythm/spectral detection
      • Hysteresis state machine (no flutter)
      • Snore-fingerprint masker, EQ-voiced for flat drivers
              │
              ▼  Bluetooth A2DP (~100–250 ms — fine: masking is latency-tolerant)
      Sleep headband: thin flat drivers over the ears, cloth band, velcro fit
```

- The phone sits at the bedside (charging), mic toward the snorer, screen
  dimmed by the app. An optional wired lavalier mic gets the "ear" closer
  to the snorer for better SNR.
- Full detection stack runs in the browser; audio only leaves the phone as
  ordinary Bluetooth audio. Nothing is recorded or uploaded.
- The app's **Headband mode** voices the masker for the drivers: a 150 Hz
  high-pass (flat drivers can't reproduce lower and the wasted excursion
  just distorts), a gentle presence lift where they're efficient, and a
  base level suited to on-ear placement — hard-capped by the volume
  ceiling slider.
- Mode B (snore-cancelled passthrough) is *not* the MVP's job: with no
  passive isolation there's little to "pass through," and BT latency makes
  a live gate pointless. Masking is the MVP mechanism.

**Signal chain in detail:** ![Signal chain](diagrams/signal-chain.svg)

## Stage 2 — Bedside hub: always-on, no phone required

```
I2S MEMS mic ──► Hub (Raspberry Pi Zero 2 W, ~$15–20)
                  • YAMNet via tflite-runtime (or distilled model)
                  • Same hysteresis/masker logic (Node or Python port)
                  │
                  ├─► Low-latency radio to the band:
                  │   aptX-LL / aptX Adaptive transmitter (~40 ms), or
                  │   2.4 GHz proprietary dongle (<20 ms), or wired
                  └─► BLE GATT service → phone app becomes a dashboard
```

- Removes the two weaknesses of the phone-brain MVP: overnight phone
  babysitting (wake lock, browser tab) and A2DP latency.
- At ~40 ms link latency, **gated passthrough becomes viable**: the hub
  can stream room audio with the snore band gated, restoring awareness of
  alarms/voices even under masking.
- Alternative hub for cost/power: ESP32-S3 + TFLite Micro with a distilled
  2-class snore classifier (the full YAMNet won't fit; distillation from
  the app's fused detector labels is the path).

## Stage 3 — Integrated band: electronics in a removable pod

```
Cloth band (machine washable)
  └── snap-in pod: BT audio SoC with on-board DSP
       candidates: Qualcomm QCC517x family, Airoha AB1577
       • on-chip detection (distilled model) + masking — zero-latency path
       • feed-forward mic per ear → ANC *assist* in 100–400 Hz
       • flat 300–500 mAh LiPo, USB-C or pogo-pin charging
       • BLE companion protocol to the phone app (config + morning report)
```

- On-chip processing finally makes at-ear ANC possible — and the docs
  promise only what an unsealed on-ear driver can deliver: **several dB of
  low-frequency attenuation as an assist**, layered under the same
  snore-selective masking that remains the primary mechanism.
- The pod-and-washable-band split solves the #1 practical failure of
  electronics-in-fabric products (they can't be washed).
- BLE protocol sketch: one GATT service exposing mode, sensitivity,
  volume ceiling, and a session-stats characteristic the app reads each
  morning — the app's report UI already exists.

**Stage progression:** ![Roadmap stages](diagrams/roadmap-stages.svg)

## Why this staging works

Each stage ships a complete product and de-risks the next: Stage 1 proves
*detection accuracy and masking comfort* with ~$0 of new hardware; Stage 2
proves *always-on reliability and low-latency delivery* with ~$60 of
commodity boards; only Stage 3 spends real money (tooling, certification,
firmware) — after the concept has already survived real bedrooms. Exit
criteria per stage are in [04 — Roadmap](04-roadmap-custom-hardware.md).
