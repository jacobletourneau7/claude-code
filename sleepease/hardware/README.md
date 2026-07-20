# SleepEaseTech Headband — Hardware Blueprint Package

A soft cloth headband with thin, flat, built-in Bluetooth speakers —
comfortable enough for side sleepers — purpose-built to counteract **one
sound and one sound only: your partner's snoring**. The SleepEaseTech app
(this repo) detects snoring with an ML classifier + DSP rhythm analysis
and streams snore-triggered, spectrum-matched masking to the band. Alarms,
voices, and the rest of the world stay audible.

> **Status: Blueprint/MVP package — not a manufacturing spec.** The MVP
> stage is buildable today from off-the-shelf parts (or the parts you
> already own). Later stages need an EE and a patent attorney before
> money is spent.

## Contents

| Doc | What's in it |
|-----|--------------|
| [Quick Start — Musicozy](quickstart-musicozy.md) | **Start here if you own a Musicozy band** — get it on your phone and running tonight |
| [01 — Concept & Market](01-concept-and-market.md) | The problem, the competitive landscape, and why snore-*selective* is the gap |
| [02 — System Architecture](02-system-architecture.md) | Signal chains for the three build stages, and the physics that shapes them |
| [03 — MVP Build Guide](03-mvp-build-guide.md) | Bill of materials with real parts and prices, assembly steps, first-night setup |
| [04 — Custom Hardware Roadmap](04-roadmap-custom-hardware.md) | Stage 1 → 2 → 3 with exit criteria, candidate chipsets, regulatory notes |
| [05 — Prior Art & Patent Landscape](05-prior-art-landscape.md) | Existing patents and products, and where this concept differs (research, not legal advice) |
| [06 — Test Plan](06-test-plan.md) | Real-night validation protocol, false-positive battery, latency and comfort checks |

Diagrams: [MVP system block](diagrams/mvp-system-block.svg) ·
[Signal chain](diagrams/signal-chain.svg) ·
[Roadmap stages](diagrams/roadmap-stages.svg)

## The one-paragraph pitch

Every existing option makes a bad trade: earplugs and ANC earbuds block
*everything* (your alarm, your kids, your partner talking to you) and hurt
side sleepers' ears; white-noise machines and masking earbuds drown the
whole night in sound whether anyone is snoring or not. SleepEaseTech is a
comfortable sleep headband that stays **silent until a snore actually
happens**, counteracts just that sound at the minimum effective level, and
gets out of the way — with a morning report of the night as a bonus. The
MVP needs no custom electronics: your phone is the brain, the band is the
speaker, and the [app](../README.md) already works in Headband mode.
