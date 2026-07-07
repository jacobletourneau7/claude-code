/**
 * SleepEaseTech — Heuristic DSP Snore Detector
 * Fallback (and rhythm-confirmation companion) for the YAMNet classifier.
 *
 * A snore's signature, distinguishable from other night noises:
 *  - Spectral: dominant energy 100-800 Hz (vs. speech/alarms above 800 Hz)
 *  - Temporal: rhythmic, one snore every ~1.5-6 s (breathing cycle) —
 *    this is what rejects fans, which match the spectrum but are steady.
 */

class DspSnoreDetector {
  constructor(sampleRate, fftSize) {
    this.sampleRate = sampleRate;
    this.fftSize = fftSize;

    // RMS envelope history: one point per 50 ms, 30 s window (600 points)
    this.envelopeIntervalMs = 50;
    this.envelope = new Float32Array(600);
    this.envelopeIdx = 0;
    this.envelopeFilled = 0;
    this._lastEnvelopeTime = 0;

    // Adaptive noise floor of the snore band (dB): rises slowly (τ≈60 s
    // of 0.5 s ticks), falls instantly — tracks the quiet baseline.
    this.noiseFloorDb = null;

    // Peak-hold accumulator: the spectrum is observed every ~100 ms and
    // each 0.5 s tick scores the burst PEAK, so short snores aren't
    // missed or diluted by analyser smoothing between tick snapshots.
    this._peakLowDb = -Infinity;
    this._ratioAtPeakDb = 0;

    this.lastSpectralScore = 0;
    this.lastRhythmScore = 0;
    this.lastPeakLowDb = -120; // diagnostics for ?debug=1
    this.lastRatioDb = 0;
  }

  /**
   * Observe one fast spectrum sample (call every ~100 ms between ticks)
   */
  observeSpectrum(dbSpectrum) {
    const lowDb = DspMath.bandPowerDb(dbSpectrum, this.sampleRate, this.fftSize, 100, 800);
    if (lowDb > this._peakLowDb) {
      const highDb = DspMath.bandPowerDb(dbSpectrum, this.sampleRate, this.fftSize, 800, 4000);
      this._peakLowDb = lowDb;
      this._ratioAtPeakDb = lowDb - highDb;
    }
  }

  /**
   * Record one envelope point (call ~every 50 ms with broadband RMS)
   */
  pushEnvelope(rms, nowMs) {
    if (nowMs - this._lastEnvelopeTime < this.envelopeIntervalMs * 0.5) return;
    this._lastEnvelopeTime = nowMs;
    this.envelope[this.envelopeIdx] = rms;
    this.envelopeIdx = (this.envelopeIdx + 1) % this.envelope.length;
    if (this.envelopeFilled < this.envelope.length) this.envelopeFilled++;
  }

  /**
   * Rhythm cue: normalized envelope autocorrelation at snore-cycle lags
   * (1.5-6 s → lags 30-120 at 50 ms/pt). Returns 0..1.
   */
  _rhythmScore() {
    if (this.envelopeFilled < 200) return 0; // need ~10 s of history
    // Unroll the circular buffer to chronological order
    const n = this.envelopeFilled;
    const chron = new Float32Array(n);
    const start = (this.envelopeIdx - n + this.envelope.length) % this.envelope.length;
    for (let i = 0; i < n; i++) {
      chron[i] = this.envelope[(start + i) % this.envelope.length];
    }
    const ptsPerSec = 1000 / this.envelopeIntervalMs;
    const { peakValue } = DspMath.envelopePeriodicity(
      chron,
      Math.round(1.5 * ptsPerSec),
      Math.round(6 * ptsPerSec)
    );
    return Utils.clamp((peakValue - 0.35) / 0.3, 0, 1);
  }

  /**
   * Score the current tick. Uses the peak-hold accumulator filled by
   * observeSpectrum(); the passed spectrum is the fallback for a tick
   * with no observations yet. Returns 0..1.
   * @param {Float32Array} dbSpectrum - getFloatFrequencyData output
   */
  score(dbSpectrum) {
    let lowDb;
    let ratioDb;
    if (this._peakLowDb > -Infinity) {
      lowDb = this._peakLowDb;
      ratioDb = this._ratioAtPeakDb;
      this._peakLowDb = -Infinity; // reset for the next tick window
    } else {
      lowDb = DspMath.bandPowerDb(dbSpectrum, this.sampleRate, this.fftSize, 100, 800);
      const highDb = DspMath.bandPowerDb(dbSpectrum, this.sampleRate, this.fftSize, 800, 4000);
      ratioDb = lowDb - highDb;
    }
    this.lastPeakLowDb = lowDb;
    this.lastRatioDb = ratioDb;

    // Track the quiet baseline of the snore band
    if (this.noiseFloorDb === null) {
      this.noiseFloorDb = lowDb;
    } else if (lowDb < this.noiseFloorDb) {
      this.noiseFloorDb = lowDb; // fall instantly
    } else {
      this.noiseFloorDb = DspMath.ema(this.noiseFloorDb, lowDb, 1 / 120); // rise over ~60 s of ticks
    }

    // Spectral cue: low-band dominance (ratioDb > 0 means the snore band
    // dominates), gated on being audibly above the quiet floor
    let spectralScore = 0;
    if (lowDb > this.noiseFloorDb + 6) {
      spectralScore = DspMath.sigmoid(ratioDb, 4, 3); // centered at +4 dB dominance
    }

    const rhythmScore = this._rhythmScore();

    this.lastSpectralScore = spectralScore;
    this.lastRhythmScore = rhythmScore;

    // Spectral cue can trigger alone (first snores, before rhythm history
    // exists); rhythm multiplies confidence up and is required for full score.
    return spectralScore * (0.4 + 0.6 * rhythmScore);
  }
}
