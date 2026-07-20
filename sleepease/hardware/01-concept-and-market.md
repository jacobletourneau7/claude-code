# 01 — Concept & Market

## The problem

Roughly a quarter of adults snore regularly, and the person who suffers
most is usually the one *next to* the snorer. The existing options all
force a bad trade:

- **Earplugs** block everything — including the smoke alarm, the baby
  monitor, and a partner saying your name. Many people can't sleep with
  something in their ears, and side sleepers get pressure pain.
- **ANC earbuds** (even sleep-specific ones) are still in-ear objects, cost
  $200+, and cancel or mask *all* sound, not just the snore.
- **White-noise machines / masking audio** run all night at a level loud
  enough for the worst snore, which means hours of unnecessary noise
  exposure when nobody is snoring.
- **Anti-snoring interventions** (mouthpieces, positional trainers, CPAP)
  treat the snorer — useful, but adoption and compliance are hard, and the
  partner has no control over them.

## The concept

A **soft cloth headband** (cotton/spandex, velcro-adjustable — the most
side-sleeper-friendly form factor that exists) with **thin flat speakers**
over the ears, driven by snore-*selective* software:

1. **Detect** — an ML audio classifier (YAMNet's dedicated Snoring class)
   fused with DSP analysis (100–800 Hz dominance + the 1.5–6 s breathing
   rhythm) identifies snoring specifically. Fans, traffic, speech, and TV
   don't trigger it.
2. **Counteract only that** — spectrum-matched masking, shaped to *this
   snorer's* learned fingerprint, ramps in only while a snore episode is
   happening and fades to silence between episodes.
3. **Stay transparent** — no ear seal, nothing in the ear canal, and no
   constant noise: alarms and voices remain audible all night.

## Competitive landscape

| Product | Form factor | Snore-specific? | Selective (alarms stay audible)? | Side-sleep comfort | Price |
|---|---|---|---|---|---|
| Musicozy sleep headband | Cloth band, flat speakers | No — playback only | n/a (no counteraction) | Excellent | ~$30 |
| Perytong sleep headband | Cloth band, flat speakers | No — playback only | n/a | Excellent | ~$16 |
| Manta Sound Sleep Mask | Mask + flat speakers | No — manual loud playback | Partially (passive muffling) | Good | $99 |
| Ozlo Sleepbuds | In-ear buds | No — masks everything, all night | No (masking covers everything) | Fair (in-ear) | ~$299 |
| QuietOn | In-ear ANC buds | No — blanket low-freq ANC | No (ANC cancels alarms' low content; seal blocks the rest) | Fair (in-ear) | ~$289 |
| White-noise machine | Bedside box | No — constant output | No (masks everything) | n/a | $20–100 |
| **SleepEaseTech headband** | **Cloth band, flat speakers** | **Yes — ML-classified snore detection** | **Yes — silent unless snoring; no ear seal** | **Excellent** | **MVP ≈ $45–75** |

Sources for the product rows: sleep-headphone roundups and vendor pages
surveyed July 2026 (nosleeplessnights.com, mattressclarity.com, Yahoo
Health sleep-headphones review, ozlosleep.com, quieton.com).

## Positioning

The gap in the market is **selectivity**. Every competitor either does
nothing about noise (music headbands), attacks *all* noise (ANC, plugs),
or drowns *all* noise (masking). Nobody detects "that sound is a snore"
and responds to only that. That selectivity is software — which is why the
MVP can ship on a $16 donor headband with a phone as the brain, and why
the moat deepens (better classifier, per-snorer fingerprints, sleep
reports) rather than eroding as hardware commoditizes.

Three durable differentiators:

1. **Snore-selective counteraction** — silent 95% of the night, active
   only during episodes; minimum effective sound instead of hours of
   white noise.
2. **Non-occluding comfort** — nothing in the ear, no rigid shell; the
   form factor side sleepers already buy for podcasts.
3. **Phone-as-brain MVP economics** — zero custom electronics to validate
   demand; the hardware bill of materials is a commodity headband.

Adjacent value that falls out for free: the morning report (episode
timeline, snore-minutes per hour) is data the *snorer* wants too — a
gentle on-ramp to actually addressing the snoring.
