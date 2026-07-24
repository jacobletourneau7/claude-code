/**
 * SleepEaseTech — Snore Detector (orchestrator)
 * Fuses the YAMNet ML score with the DSP heuristic score on a 0.5 s tick
 * and drives a hysteresis state machine so the masker/gate never flutters.
 */

/**
 * Pure state machine (no audio dependencies — unit-testable).
 *
 * States: IDLE → CANDIDATE → ACTIVE → RELEASE → IDLE
 *  - IDLE→CANDIDATE: one tick ≥ T_on
 *  - CANDIDATE→ACTIVE: a second consecutive tick ≥ T_on (1 s confirmation)
 *  - ACTIVE is sticky across the exhale gap: stays while any tick scored
 *    ≥ T_off (=0.6·T_on) within the last `stickySec` seconds
 *  - RELEASE: countermeasure fading out; a tick ≥ T_on re-enters ACTIVE
 */
class SnoreStateMachine {
  constructor(options = {}) {
    this.tOn = options.tOn !== undefined ? options.tOn : 0.25;
    this.stickyMs = (options.stickySec !== undefined ? options.stickySec : 8) * 1000;
    this.releaseMs = (options.releaseSec !== undefined ? options.releaseSec : 4) * 1000;
    // Raised while our own masking output is audible (feedback layer 2):
    // entering needs more confidence, sustaining does not.
    this.entryOffset = 0;

    this.state = 'IDLE';
    this.lastAboveOffMs = -Infinity;
    this.releaseStartMs = 0;
  }

  get tOff() {
    return this.tOn * 0.6;
  }

  get entryThreshold() {
    return Math.min(this.tOn + this.entryOffset, 0.95);
  }

  /**
   * Advance one tick.
   * @param {number} score - fused detection score 0..1
   * @param {number} nowMs - monotonic time in ms
   * @returns {string} current state
   */
  tick(score, nowMs) {
    if (score >= this.tOff) this.lastAboveOffMs = nowMs;

    switch (this.state) {
      case 'IDLE':
        if (score >= this.entryThreshold) this.state = 'CANDIDATE';
        break;

      case 'CANDIDATE':
        // Second consecutive confident tick confirms; anything less resets
        this.state = score >= this.entryThreshold ? 'ACTIVE' : 'IDLE';
        break;

      case 'ACTIVE':
        if (nowMs - this.lastAboveOffMs > this.stickyMs) {
          this.state = 'RELEASE';
          this.releaseStartMs = nowMs;
        }
        break;

      case 'RELEASE':
        if (score >= this.entryThreshold) {
          this.state = 'ACTIVE';
        } else if (nowMs - this.releaseStartMs > this.releaseMs) {
          this.state = 'IDLE';
        }
        break;
    }
    return this.state;
  }

  get engaged() {
    return this.state === 'ACTIVE' || this.state === 'RELEASE';
  }
}

// Allow the state machine to be tested under Node
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { SnoreStateMachine };
}

// Broadband input RMS below this is treated as "no signal" — a dead or
// hijacked microphone (e.g. a Bluetooth headset stealing the mic route).
// A dead mic reads ~2e-6; a live mic in a quiet room reads well above 1e-4.
const SILENCE_RMS = 1e-4;
// Consecutive silent 0.5 s ticks before warning the user (~10 s).
const SILENCE_WARN_TICKS = 20;

/**
 * Live detector: owns the tick loop, score fusion, and envelope sampling.
 * Only constructed in the browser (depends on AudioEngine).
 */
class SnoreDetector {
  constructor(engine, options = {}) {
    this.engine = engine;
    this.machine = new SnoreStateMachine(options);
    this.dsp = new DspSnoreDetector(engine.sampleRate, engine.analyser.fftSize);
    this.yamnet = new YamnetDetector(engine.sampleRate);

    this.tickMs = 500;
    this.mlDecay = 0.85; // reused ML score decays between inferences

    this.spectrum = new Float32Array(engine.analyser.frequencyBinCount);
    this._fastSpectrum = new Float32Array(engine.analyser.frequencyBinCount);
    this._envCount = 0;
    this.lastMlScore = 0;
    this.lastDspScore = 0;
    this.lastFusedScore = 0;
    this.forcedScore = null; // debug-mode injection for end-to-end testing
    this.lastLowBandDb = -120;
    this.maskingAudible = false;

    // Dead/hijacked-mic detection
    this.lastInputRms = 0;
    this.silent = false;
    this.forceSilent = false; // debug override
    this._silentTicks = 0;
    this._silenceWarned = false;

    this.onTick = null; // ({score, mlScore, dspScore, state, spectrum, lowBandDb})
    this.onStateChange = null; // (from, to)
    this.onSilence = null; // (isSilent: bool) — mic delivering no signal

    this._tickTimer = null;
    this._envTimer = null;
  }

  /**
   * Feed raw mic chunks from the capture worklet into the ML ring buffer
   */
  pushSamples(chunk) {
    this.yamnet.pushSamples(chunk);
  }

  async loadModel() {
    return this.yamnet.load();
  }

  /**
   * Feedback protection layer 2: while our own masking output is audible,
   * demand extra confidence to ENTER detection (sustain is unchanged —
   * it leans on the rhythm cue, which our temporally-steady masker
   * cannot produce).
   */
  setMaskingAudible(audible) {
    this.maskingAudible = audible;
    this.machine.entryOffset = audible ? 0.1 : 0;
  }

  setSensitivity(tOn) {
    this.machine.tOn = Utils.clamp(tOn, 0.05, 0.95);
  }

  start() {
    this.stop();
    // Fast loop: envelope sampling for the rhythm cue (50 ms cadence)
    // plus peak-hold spectrum observation (100 ms) so short snore bursts
    // between 0.5 s ticks are never missed
    this._envTimer = setInterval(() => {
      this.dsp.pushEnvelope(this.engine.getTimeDomainRMS(), performance.now());
      if (++this._envCount % 2 === 0) {
        this.engine.getSpectrum(this._fastSpectrum);
        this.dsp.observeSpectrum(this._fastSpectrum);
      }
    }, 50);
    this._tickTimer = setInterval(() => this._tick(), this.tickMs);
  }

  stop() {
    if (this._tickTimer) clearInterval(this._tickTimer);
    if (this._envTimer) clearInterval(this._envTimer);
    this._tickTimer = null;
    this._envTimer = null;
  }

  async _tick() {
    if (!this.engine.running) return;
    const now = performance.now();

    this.engine.getSpectrum(this.spectrum);
    const dspScore = this.dsp.score(this.spectrum);
    this.lastLowBandDb = DspMath.bandPowerDb(
      this.spectrum,
      this.engine.sampleRate,
      this.engine.analyser.fftSize,
      100,
      800
    );

    let mlScore = null;
    if (this.yamnet.available && this.yamnet.hasWindow) {
      mlScore = await this.yamnet.infer();
    }
    if (mlScore !== null) {
      this.lastMlScore = mlScore;
    } else {
      this.lastMlScore *= this.mlDecay; // stale ML evidence fades
    }
    this.lastDspScore = dspScore;

    // Dead/hijacked-mic guard: if the input is essentially silent there is
    // nothing to detect. Force the score to zero so a high sensitivity
    // setting can't manufacture false episodes from the noise floor, and
    // warn the user (a connected Bluetooth headset commonly steals the mic
    // route, which is what a near-silent input usually means).
    const inputRms = this.engine.getTimeDomainRMS();
    this.lastInputRms = inputRms;
    this.silent = this.forceSilent || inputRms < SILENCE_RMS;
    if (this.silent) {
      this._silentTicks++;
      if (this._silentTicks >= SILENCE_WARN_TICKS && !this._silenceWarned) {
        this._silenceWarned = true;
        if (this.onSilence) this.onSilence(true);
      }
    } else {
      if (this._silenceWarned && this.onSilence) this.onSilence(false);
      this._silentTicks = 0;
      this._silenceWarned = false;
    }

    let fused = this.yamnet.available
      ? 0.75 * this.lastMlScore + 0.25 * dspScore
      : dspScore;
    if (this.silent) fused = 0;
    if (this.forcedScore !== null) fused = this.forcedScore;
    this.lastFusedScore = fused;

    const prevState = this.machine.state;
    const state = this.machine.tick(fused, now);
    if (state !== prevState && this.onStateChange) {
      this.onStateChange(prevState, state);
    }

    if (this.onTick) {
      this.onTick({
        score: fused,
        mlScore: this.lastMlScore,
        dspScore,
        state,
        spectrum: this.spectrum,
        lowBandDb: this.lastLowBandDb,
        spectralScore: this.dsp.lastSpectralScore,
        rhythmScore: this.dsp.lastRhythmScore,
        inputRms: this.lastInputRms,
        silent: this.silent
      });
    }
  }
}
