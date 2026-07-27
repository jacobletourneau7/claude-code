# Detection & Masking Algorithm

Port this behaviour as-is. Every constant here has been exercised in the
working web app (`../src/js/`) and validated against real overnight
recordings — a 10-minute continuous snore run was detected at 0.99
confidence while fans, speech and TV did not trigger it. **Do not redesign
the algorithm; translate it.**

Reference implementations:
- `../src/js/detector.js` — tick loop, score fusion, state machine
- `../src/js/detector-dsp.js` — spectral + rhythm heuristics
- `../src/js/snore-profile.js` — per-snorer spectral fingerprint
- `../src/js/masker.js` — masking synthesis chain and level policy
- `../tests/tests.js` — 30 unit tests encoding the expected behaviour

---

## 1. Detection (Listener role)

### 1.1 Classifier — use Apple's, not a port

The web app runs YAMNet via TensorFlow.js. On iOS, use **SoundAnalysis**
instead: `SNClassifySoundRequest(classifierIdentifier: .version1)` ships an
on-device classifier whose label set includes **`snoring`** (plus `snort`
and `breathing`). It is faster, smaller, and needs no model download.

> Verify the exact label strings at build time by printing
> `try SNClassifySoundRequest(classifierIdentifier: .version1).knownClassifications`.
> Fail over to the DSP path (§1.2) if a label is missing.

Fuse the class scores exactly as the web app does:

```
mlScore = min(1, P(snoring) + 0.5 · P(snort) + 0.25 · P(breathing))
```

The low `breathing` weight is deliberate: heavy breathing helps *sustain* a
detection between snores but must never cross the entry threshold alone.

Analysis window: 0.975 s of 16 kHz mono, matching the classifier's native
input; run one inference per 0.5 s tick.

### 1.2 DSP heuristics — always compute, and the offline fallback

Two cues from a 2048-point FFT of the mic signal:

**Spectral cue** — snoring is low-frequency dominant.
```
lowDb   = band power 100–800 Hz
highDb  = band power 800–4000 Hz
ratioDb = lowDb − highDb

noiseFloorDb: falls instantly to a new minimum, rises with EMA α = 1/120
              (≈60 s of ticks). Tracks the room's quiet baseline.

spectralScore = (lowDb > noiseFloorDb + 6)
              ? sigmoid(ratioDb, center: 4, scale: 3)
              : 0
```

**Rhythm cue** — this is what rejects fans, which match the spectrum but
are temporally steady.
```
envelope: broadband RMS sampled every 50 ms into a 30 s ring (600 points)
peak = normalized autocorrelation over lags 1.5–6 s (the breathing cycle)
rhythmScore = clamp((peak − 0.35) / 0.3, 0, 1)
```

**Combine** — spectral can fire alone (first snores, before rhythm history
exists); rhythm multiplies confidence:
```
dspScore = spectralScore · (0.4 + 0.6 · rhythmScore)
```

**Peak-hold**: sample the spectrum every 100 ms and score each 0.5 s tick
on the *loudest* observation in that window. Snore bursts are short; naive
per-tick sampling misses them.

### 1.3 Fusion

```
fused = classifierAvailable ? (0.75 · mlScore + 0.25 · dspScore)
                            : dspScore
```
Between inferences, decay the retained ML score by ×0.85 per tick.

### 1.4 Dead-microphone guard (learned the hard way — keep it)

Each tick, measure broadband input RMS.
```
silent = rms < 1e-4
```
While silent: **force `fused = 0`** (otherwise a high sensitivity setting
manufactures episodes out of the noise floor — this produced three nights
of bogus data) and, after 20 consecutive silent ticks (~10 s), surface a
visible warning.

Also check at session start whether the capture route looks hijacked:
sample rate ≤ 16 kHz means call-mode audio, i.e. a Bluetooth headset took
the mic. See `../src/js/audio-engine.js` → `diagnoseInputRoute()`. On the
Listener this should be impossible if the user follows setup, but warn
loudly rather than record a silent night.

### 1.5 State machine (hysteresis — prevents flutter)

Tick = 0.5 s. `tOn` from the sensitivity slider (default **0.25**, range
0.50 → 0.10 as sensitivity increases). `tOff = 0.6 · tOn`.

| State | Transition |
|---|---|
| `idle` | → `candidate` when score ≥ entryThreshold |
| `candidate` | → `active` on a **second consecutive** tick ≥ entryThreshold (1 s confirm); else → `idle` |
| `active` | stays while **any** tick ≥ `tOff` within the last **8 s** (survives the exhale gap); else → `releasing` |
| `releasing` | → `active` if score ≥ entryThreshold; → `idle` after **4 s** |

`entryThreshold = tOn + entryOffset`, where `entryOffset = 0.10` while the
device's own masking is audible (feedback protection, §3.3) and 0 otherwise.
`tOff` is deliberately *not* raised — sustain leans on the rhythm cue, which
steady masking noise cannot produce.

Unit tests for every one of these transitions are in `../tests/tests.js`;
port them.

---

## 2. Snore fingerprint (`SnoreProfile`)

Eight log-spaced bands: **100, 160, 250, 400, 630, 1000, 1600, 2500 Hz**
(edges at the geometric midpoints).

- While `active`/`candidate` **and not frozen**: EMA the per-band dB into
  `snoreBands` with α = 0.1.
- While `idle`: EMA into `ambientBands` with α = 0.05.
- `filterGains()` = `clamp(snoreBand − ambientBand, 0, 60)`, normalized so
  the strongest band is **+12 dB**, others proportional. Default before any
  learning: `[8, 10, 12, 10, 7, 3, 0, 0]`.
- `snoreExcess` = EMA (α = 0.2) of `lowBandDb − ambientLow`, clamped 0–40.
  **Only update it from measurements taken while masking is silent.**

Persist the fingerprint between nights (UserDefaults or a small file) and
sync it Listener → Player so masking is shaped correctly from the first
snore of the night.

---

## 3. Masking synthesis (Player role)

### 3.1 Chain

```
looping white-noise buffer (4 s)
  → 8 peaking biquads  (centers above, Q = 1.4, gains = voicing-adjusted fingerprint)
  → high-pass  (voicing; 150 Hz for headband)
  → low-pass 4 kHz
  → gain envelope
  → limiter  (threshold −10 dB, ratio 12, attack 3 ms, release 250 ms)
  → user volume ceiling
  → output
```
Keep the noise source running continuously at zero gain between episodes —
starting/stopping a source clicks.

`AVAudioEngine` maps cleanly: `AVAudioPlayerNode` (looping buffer) → a
chain of `AVAudioUnitEQ` bands → `AVAudioUnitEQ` (high/low-pass) →
`AVAudioMixerNode` (envelope) → `AVAudioUnitEffect` limiter → main mixer.

### 3.2 Voicings

| Voicing | Base level | High-pass | Per-band offsets (dB) |
|---|---|---|---|
| `speaker` | −42 dB | none | `[0,0,0,0,0,0,0,0]` |
| `headband` | −36 dB | 150 Hz | `[-10,-6,-2,0,1,2,2,1]` |

Thin flat drivers can't reproduce below ~150 Hz — pushing bass there only
distorts. The higher base level reflects drivers sitting directly on the
ears. Apply offsets to the fingerprint gains, then clamp to ±12 dB.

### 3.3 Envelope and level policy

- **Attack τ = 0.5 s** (≈1.5 s to full). This slow ramp is also what makes
  a wireless link viable — any transport latency disappears inside it.
- **Release τ = 1.5 s** (≈4 s fade to silence).
- Target level: `clamp(baseDb + snoreExcess, baseDb, −6 dB)`, then the
  user's volume ceiling is applied as a hard cap downstream.
- **Runaway protection**: the level may *decrease* freely, but may only
  *increase* on a re-confirmed detection (score ≥ `tOn + 0.1`), at most
  **+2 dB per 10 s**, and never above the ceiling.

### 3.4 Mixing with Spotify — the whole point

On the Player:
```swift
try session.setCategory(.playback, options: [.mixWithOthers])
```
- `.playback` (**not** `.playAndRecord`) — never activate an input, or
  Bluetooth drops to HFP and Spotify stops. See AUDIO-ROUTING.md.
- `.mixWithOthers` — masking layers over Spotify instead of interrupting.
- Do **not** set `.duckOthers`; ducking the music would defeat the effect.
- Add the `audio` background mode so it survives screen lock overnight.

---

## 4. Session logging

Episode = a contiguous `active` period. Merge gaps **< 30 s** into one
episode. Record per episode: `start`, `end`, `peakConfidence`,
`meanLevelDb`.

Persist **immediately on start**, on every episode boundary, and on a 30 s
heartbeat — a night must survive the app being killed. On launch, close out
any session left incomplete (set its end to the last known activity) rather
than discarding it. Losing a night's data to a crash was a real failure in
the web app; this policy fixed it.

Morning report: total snore time, episode count, longest episode, per-hour
breakdown, and a JSON export matching `SessionLogger.toExport()` in
`../src/js/session-logger.js` so exports stay compatible across platforms.
