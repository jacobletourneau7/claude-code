/**
 * SleepEaseTech — Adaptive Masker (Mode A, speaker)
 * A continuously-looping noise source shaped by a peaking-filter bank to
 * match the snorer's spectral fingerprint, with a gain envelope that
 * ramps in only while snoring is detected and fades to silence after.
 *
 * Feedback-runaway protection (layer 3): the mask level derives only
 * from snore levels measured while the masker was silent; increases are
 * slew-limited to +2 dB per 10 s and hard-capped by the ceiling slider.
 */

class Masker {
  constructor(ctx, profile) {
    this.ctx = ctx;
    this.profile = profile;

    this.engaged = false;
    this.currentTargetDb = -60; // current mask level target (dBFS-ish)
    this._lastIncreaseMs = 0;

    // Noise source: 4 s looping white-noise buffer, running continuously
    // at zero gain between episodes (no start/stop clicks, no cost)
    const noiseData = DspMath.generateWhiteNoise(ctx.sampleRate * 4);
    const buffer = ctx.createBuffer(1, noiseData.length, ctx.sampleRate);
    buffer.copyToChannel(noiseData, 0);
    this.source = ctx.createBufferSource();
    this.source.buffer = buffer;
    this.source.loop = true;

    // Peaking-filter bank shapes flat noise into the snore fingerprint
    this.filters = PROFILE_BAND_CENTERS.map((freq) => {
      const f = ctx.createBiquadFilter();
      f.type = 'peaking';
      f.frequency.value = freq;
      f.Q.value = 1.4;
      f.gain.value = 0;
      return f;
    });

    this.lowpass = ctx.createBiquadFilter();
    this.lowpass.type = 'lowpass';
    this.lowpass.frequency.value = 4000;

    this.maskGain = ctx.createGain();
    this.maskGain.gain.value = 0;

    // Safety limiter so shaped peaks can never slam the speaker
    this.limiter = ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -10;
    this.limiter.ratio.value = 12;
    this.limiter.attack.value = 0.003;
    this.limiter.release.value = 0.25;

    this.ceilingGain = ctx.createGain();
    this.ceilingGain.gain.value = 0.5;

    let node = this.source;
    for (const f of this.filters) {
      node.connect(f);
      node = f;
    }
    node.connect(this.lowpass);
    this.lowpass.connect(this.maskGain);
    this.maskGain.connect(this.limiter);
    this.limiter.connect(this.ceilingGain);
    this.ceilingGain.connect(ctx.destination);

    this.source.start();
  }

  /**
   * Whether our own output is currently audible — drives the detector's
   * raised entry threshold and the profile-learning freeze.
   */
  get audible() {
    return this.maskGain.gain.value > 0.001;
  }

  /**
   * User "volume ceiling" slider (0..1)
   */
  setCeiling(value) {
    this.ceilingGain.gain.setTargetAtTime(Utils.clamp(value, 0, 1), this.ctx.currentTime, 0.1);
  }

  /**
   * Refresh the filter bank from the learned profile
   */
  applyProfile() {
    const gains = this.profile.getFilterGains();
    const t = this.ctx.currentTime;
    this.filters.forEach((f, i) => f.gain.setTargetAtTime(gains[i], t, 0.5));
  }

  /**
   * Compute the mask target (dB) from how far the snore pokes above the
   * room's ambient floor. Quiet snore → gentle mask; loud snore → more.
   */
  _desiredDb() {
    // -42 dB base + 1 dB per dB of snore excess, capped well below unity;
    // the ceiling gain stage applies the user's hard cap on top.
    return Utils.clamp(-42 + this.profile.snoreExcessDb, -42, -6);
  }

  /**
   * Ramp the mask in (snoring confirmed). `reconfirmed` marks a fresh
   * high-confidence detection, the only event allowed to RAISE the level
   * while already engaged — slew-limited to +2 dB per 10 s.
   */
  engage(reconfirmed = false) {
    const now = performance.now();
    const desired = this._desiredDb();

    if (!this.engaged) {
      this.currentTargetDb = desired;
      this._lastIncreaseMs = now;
    } else if (desired < this.currentTargetDb) {
      this.currentTargetDb = desired; // decreases apply immediately
    } else if (reconfirmed && desired > this.currentTargetDb && now - this._lastIncreaseMs > 10000) {
      this.currentTargetDb = Math.min(this.currentTargetDb + 2, desired);
      this._lastIncreaseMs = now;
    }

    this.engaged = true;
    this.applyProfile();
    // τ=0.5 → ~1.5 s perceived attack: present before the next snore,
    // never startling
    this.maskGain.gain.setTargetAtTime(
      Utils.dbToLinear(this.currentTargetDb),
      this.ctx.currentTime,
      0.5
    );
  }

  /**
   * Fade to silence (episode over). τ=1.5 → ~4 s fade.
   */
  release() {
    this.engaged = false;
    this.maskGain.gain.setTargetAtTime(0, this.ctx.currentTime, 1.5);
  }

  disconnect() {
    try {
      this.source.stop();
    } catch (e) {
      /* already stopped */
    }
    this.ceilingGain.disconnect();
  }
}
