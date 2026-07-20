# 05 — Prior Art & Patent Landscape

> **⚠️ This is engineering research, not legal advice.** It was compiled
> from public web and patent-database searches (July 2026) to inform
> design decisions. Before commercializing, a **patent attorney must run a
> formal freedom-to-operate (FTO) search** — including claim-by-claim
> analysis, continuations, and pending applications, none of which this
> document attempts.

## Why this matters here

The founding assumption ("no patents for this exact setup") is *close* but
needs one important correction: at least one granted US patent covers a
snoring-focused wearable headband with earpieces combining cancellation
and masking. The concept remains differentiable — but the differentiation
must be understood precisely, and an attorney must confirm it.

## Patents found

### US10242657B2 — "Snoring active noise-cancellation, masking, and suppression" ⚠️ closest prior art

- **Holder:** filed by Snorehammer Inc; assigned (2019) to Kathleen Marie
  O'Leary Stickney. Inventors: Stickney, Haun, Freeman.
- **What it covers (high level):** a wearable for a snorer's bed partner —
  explicitly including headband/sleep-mask form factors carrying power and
  worn with earpieces — combining (a) active noise cancellation targeted
  at the snore's spectral range (noting snore harmonics extend above what
  generic ANC headsets cancel), (b) strong passive attenuation, and
  (c) user-configurable masking.
- **Why it matters:** form factor (headband + earpieces) and purpose
  (partner's snore) overlap directly with this project.
- **Where this concept appears to differ** (attorney must verify against
  the actual claims):
  1. **Snore-selective *detection-gated* operation** — an ML classifier
     decides "this is a snore" and the device is otherwise **silent**;
     the patent's approach centers on ANC + passive + configurable
     masking rather than classification-gated response.
  2. **Selective transparency** — no ear seal, no passive-attenuation
     goal, and (Stage 2+) a passthrough that *removes only the snore
     band* so alarms/voices remain audible; arguably the opposite of
     the patent's passive-attenuation element.
  3. **Phone-as-brain architecture** — detection and synthesis off-device
     over a standard audio link.
- **Design-around lever:** the MVP does **no ANC at all** (physically
  impossible over Bluetooth anyway) and no passive attenuation — two of
  the three pillars of that patent's combination. Keep this in mind if
  Stage 3's ANC-assist is ever built: that's the moment the overlap
  question gets sharp, and FTO must precede it.

### Kuo et al. — ANC pillow family

- **US8325934B2 / US20090147965A1 / WO2009073671A1 / EP2217113B1** —
  "Electronic pillow for abating snoring/environmental noises…";
  associated research demonstrated 30–32 dB reduction at the bed
  partner's ears using multi-channel FXLMS ANC built into a pillow.
- **Relevance:** validates the acoustic problem and the "protect the
  partner, not the room" framing; **different form factor** (pillow, and
  speakers not on the listener's head). Also proof that serious ANC needs
  speakers/error-mics in a controlled geometry — supporting this
  project's masking-first choice.

### US5844996A (1998) — "Active electronic noise suppression system … for reducing snoring noise" — **expired**

- Early snore-focused noise suppression. **Utility patents expire ~20
  years after filing; this one is expired**, so its taught techniques are
  in the public domain and free to practice. Expired art is also useful
  *defensively*: it limits what later patents can validly claim.

### Others in the neighborhood

- **US7835529** — sound-canceling systems using a microphone near the
  snorer's nose/mouth and anti-noise speakers with feedback mics
  (room-scale anti-noise; the approach physics ultimately limits).
- **US8306237** — head-mounted sound-*masking* device for sleeping: soft
  headband over the ears with sound-conducting tubes; masking of ambient
  sound generally, not snore-specific detection.
- **"Silent Partner"** (crowdfunded, 2016) — a snorer-worn patch claiming
  "subwavelength active noise cancellation" near the source; shipped
  poorly and is widely considered to have failed to demonstrate the
  physics at scale — a cautionary tale for over-promising cancellation.

## Products (non-patent prior art)

Covered in [01 — Concept & Market](01-concept-and-market.md): music-only
sleep headbands (Musicozy, Perytong, CozyPhones), passive+playback masks
(Manta), all-night masking buds (Ozlo/Bose lineage), and blanket ANC buds
(QuietOn). **None combine snore-specific detection with a
detection-gated, snore-only response** — that combination is this
project's thesis.

## Differentiation thesis (one paragraph)

SleepEaseTech's defensible ground is the **selectivity stack**: an
on-device ML classifier that identifies snoring specifically; a
detection-gated response that keeps the device silent absent snoring; a
per-snorer spectral fingerprint that shapes minimal-energy masking; and
(later) snore-band-only passthrough transparency. The comfort form factor
(unsealed cloth band) and phone-as-brain economics reinforce it. Novelty
of this specific combination — especially the classifier-gated,
snore-only response in a non-occluding wearable — is plausible in light of
the art above, **but only a professional FTO/patentability search can
confirm it**, and it should be commissioned before Stage-2 spend, and
mandatorily before any Stage-3 ANC work.

## Recommended next IP steps

1. Commission FTO + patentability search (budget ~$2–5k) scoped to:
   snore classification-gated wearables, selective spectral masking,
   snore-band passthrough gating.
2. Keep dated engineering notebooks / this repo's history as invention
   records.
3. If the search comes back clean, consider a provisional application
   (~$2–3k with counsel) on the selectivity stack before any public
   launch or crowdfunding page.
