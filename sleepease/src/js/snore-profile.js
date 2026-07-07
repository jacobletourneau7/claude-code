/**
 * SleepEaseTech — Snore Profile
 * Learns the individual snorer's spectral fingerprint as 8 log-spaced
 * bands, plus the room's ambient baseline, and maps them to:
 *  - peaking-filter gains that shape the masker's noise (Mode A)
 *  - a per-STFT-bin gate mask for the passthrough (Mode B)
 * Persisted to localStorage for instant lock-on the next night.
 */

const PROFILE_STORAGE_KEY = 'sleepease.profile';
const PROFILE_BAND_CENTERS = [100, 160, 250, 400, 630, 1000, 1600, 2500];
// Gating/masking is confined to snore-dominant frequencies; taper to
// (almost) nothing above ~1.6 kHz so speech and alarms stay untouched.
const PROFILE_BAND_TAPER = [1, 1, 1, 1, 1, 0.6, 0.3, 0.1];

class SnoreProfile {
  constructor(sampleRate, fftSize) {
    this.sampleRate = sampleRate;
    this.fftSize = fftSize;
    this.frozen = false; // true while our own masking output is audible

    // Band edges: geometric midpoints between centers
    this.bandEdges = [];
    for (let i = 0; i < PROFILE_BAND_CENTERS.length; i++) {
      const lo = i === 0
        ? PROFILE_BAND_CENTERS[0] / 1.4
        : Math.sqrt(PROFILE_BAND_CENTERS[i - 1] * PROFILE_BAND_CENTERS[i]);
      const hi = i === PROFILE_BAND_CENTERS.length - 1
        ? PROFILE_BAND_CENTERS[i] * 1.4
        : Math.sqrt(PROFILE_BAND_CENTERS[i] * PROFILE_BAND_CENTERS[i + 1]);
      this.bandEdges.push([lo, hi]);
    }

    this.snoreBandsDb = null; // Float snapshot per band (EMA while snoring)
    this.ambientBandsDb = null; // EMA while idle
    this.snoreExcessDb = 12; // how far the snore pokes above ambient floor

    this._load();
  }

  _bands(dbSpectrum) {
    return this.bandEdges.map(([lo, hi]) =>
      DspMath.bandPowerDb(dbSpectrum, this.sampleRate, this.fftSize, lo, hi)
    );
  }

  /**
   * Learn from a tick's spectrum while snoring is ACTIVE/CANDIDATE.
   * No-op while frozen (never learn our own masking noise — feedback
   * protection layer 2).
   */
  learnSnore(dbSpectrum) {
    if (this.frozen) return;
    const bands = this._bands(dbSpectrum);
    if (!this.snoreBandsDb) {
      this.snoreBandsDb = bands;
    } else {
      this.snoreBandsDb = this.snoreBandsDb.map((v, i) => DspMath.ema(v, bands[i], 0.1));
    }
    this._save();
  }

  /**
   * Learn the room baseline from IDLE ticks (slow EMA)
   */
  learnAmbient(dbSpectrum) {
    const bands = this._bands(dbSpectrum);
    if (!this.ambientBandsDb) {
      this.ambientBandsDb = bands;
    } else {
      this.ambientBandsDb = this.ambientBandsDb.map((v, i) => DspMath.ema(v, bands[i], 0.05));
    }
  }

  /**
   * Record the snore's level while the masker is SILENT — the only
   * measurements allowed to raise the mask target (feedback layer 3).
   */
  recordSnoreLevel(lowBandDb) {
    if (!this.ambientBandsDb) return;
    const ambientLow = Math.max(...this.ambientBandsDb.slice(0, 5));
    const excess = Utils.clamp(lowBandDb - ambientLow, 0, 40);
    this.snoreExcessDb = DspMath.ema(this.snoreExcessDb, excess, 0.2);
    this._save();
  }

  get hasProfile() {
    return this.snoreBandsDb !== null;
  }

  /**
   * Per-band peaking-filter gains (dB) shaping flat noise into the
   * snorer's fingerprint. Strongest band = +12 dB, others relative.
   */
  getFilterGains() {
    if (!this.snoreBandsDb) {
      // Sensible generic snore shape until a profile is learned
      return [8, 10, 12, 10, 7, 3, 0, 0];
    }
    const ambient = this.ambientBandsDb || this.snoreBandsDb.map(() => -90);
    const raw = this.snoreBandsDb.map((s, i) => Utils.clamp(s - ambient[i], 0, 60));
    const max = Math.max(...raw, 1e-6);
    return raw.map((v) => (v / max) * 12);
  }

  /**
   * Gate mask for Mode B: per-STFT-bin attenuation shape 0..1
   * (1 = fully gate this bin while snoring, 0 = always pass).
   * @param {number} numBins - STFT bins (frame/2 + 1)
   * @param {number} stftFrame - the gate worklet's frame size
   */
  getGateMask(numBins, stftFrame) {
    const gains = this.getFilterGains();
    const shaped = gains.map((g, i) => (g / 12) * PROFILE_BAND_TAPER[i]);
    return DspMath.expandBandsToBins(
      shaped,
      PROFILE_BAND_CENTERS,
      numBins,
      this.sampleRate,
      stftFrame
    );
  }

  _save() {
    Utils.saveJSON(PROFILE_STORAGE_KEY, {
      snoreBandsDb: this.snoreBandsDb,
      snoreExcessDb: this.snoreExcessDb
    });
  }

  _load() {
    const saved = Utils.loadJSON(PROFILE_STORAGE_KEY);
    if (saved && Array.isArray(saved.snoreBandsDb)) {
      this.snoreBandsDb = saved.snoreBandsDb;
      if (isFinite(saved.snoreExcessDb)) this.snoreExcessDb = saved.snoreExcessDb;
    }
  }

  clear() {
    this.snoreBandsDb = null;
    this.ambientBandsDb = null;
    this.snoreExcessDb = 12;
    try {
      localStorage.removeItem(PROFILE_STORAGE_KEY);
    } catch (e) {
      /* non-fatal */
    }
  }
}
