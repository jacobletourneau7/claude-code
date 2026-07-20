# 06 — Test Plan

Validation for the Stage-1 MVP (phone-brain + Bluetooth band). Repeat the
relevant sections whenever the detector, voicing, or hardware changes.

## A. Real-night acoustic validation (the one that matters)

**Design:** alternating nights, same bedroom, same participants.

| Night type | Setup |
|---|---|
| **Baseline** | App running in Headband mode with **volume ceiling at 0** — detector logs episodes but the band stays silent |
| **Masked** | Identical, ceiling at the comfortable level found in setup |

**Protocol:**
1. ≥2 baseline nights first (also burns in the snore fingerprint).
2. Then alternate masked/baseline for ≥6 more nights.
3. Every morning, the partner records — before looking at the app —
   a **1–5 disturbance rating** ("how much did snoring bother you?") and
   the number of remembered wake-ups.
4. Save each morning report (episode count, snore-minutes, per-hour
   chart).

**Pass:** median disturbance on masked nights ≤ baseline − 1 point, and
morning-report snore-minutes broadly consistent across night types
(detection working equally) — if masked nights show far fewer *detected*
minutes, suspect feedback suppression, not success.

## B. Detection accuracy

- **Catch rate:** during a baseline night, spot-check: does the episode
  log line up with what the partner remembers / a phone voice-memo
  recording of a known snoring stretch? Target: every sustained snoring
  stretch ≥1 min appears in the log.
- **False-positive battery** (daytime, `?debug=1`, watch state + strip):
  run each for 2 minutes — box fan on medium, HVAC, street-facing open
  window, normal conversation, TV drama, phone alarm ringing 1 m away.
  **Pass: state never reaches ACTIVE** for any of them. (The fan is the
  designed hard case: it passes the spectral cue and must be rejected by
  the rhythm cue.)
- **Alarm audibility under masking:** force the masker on (debug toggle)
  at the night ceiling, wearing the band; trigger the normal wake-up
  alarm. **Pass: alarm clearly audible within one ring.**

## C. Latency & audio path

- **Mask ramp latency (end-to-end):** second phone records the room;
  play a snoring video; measure time from first snore burst to audible
  masking through the band. **Expect ≈ 1 s (2-tick confirmation) + 1.5 s
  ramp + BT latency ⇒ 2.5–3 s to full level.** Fail if >5 s.
- **Bluetooth output latency (isolated):** play a metronome click through
  the band while the second phone records band + phone-speaker
  simultaneously; offset between the two click tracks ≈ A2DP latency.
  Record the number for the log (typical 100–250 ms; it should be
  invisible inside the ramp).
- **Voicing sanity:** with the debug masker toggle, confirm the band's
  masking has no audible distortion at ceiling (the 150 Hz high-pass
  exists to prevent flat-driver flap) and no harsh hiss (presence lift
  too hot → lower `bandOffsetsDb` top bands).

## D. Comfort & mechanical

- **Side-sleep pressure:** 2 min per side on the real pillow at setup,
  then after night 3: any ear/temple soreness → reposition drivers or
  choose thinner donors. Pass: no morning pressure marks.
- **Band migration:** drivers still over the ears on waking ≥4/5 nights.
- **Overnight battery:** donor band lasts the full night at the ceiling
  level used (log remaining charge each morning for 3 nights).
- **Washability:** electronics tray removed, band through a 30 °C cycle,
  re-assembled and re-tested (section C voicing sanity) — once per test
  campaign.

## E. App regression (every code change)

1. `node tests/tests.js` — all unit tests pass (DSP math, state machine,
   voicing offsets).
2. Serve + open in a real browser: three mode cards render; Headband mode
   shows ceiling + hint, hides passthrough controls; Start/Stop cycle
   works; `?debug=1` `SleepEaseDebug.forceScore(0.6)` → "Snoring —
   masking" → `releaseScore()` → fade to Listening; morning report renders
   with ≥1 episode.
3. Feedback check (speaker + headband modes): debug-force the masker to
   ceiling for 10 min in a quiet room — detector must stay IDLE and the
   level must not creep.
