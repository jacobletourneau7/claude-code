/**
 * SleepEaseTech — Snore-Cancelled Passthrough (Mode B, headphones)
 * Controller for the spectral-gate worklet: room audio flows through the
 * user's headphones in real time with the snore's frequency bins gated
 * out while (and only while) the detector says snoring is active.
 * Alarms, voices, and everything else pass at unity.
 */

const GATE_STFT_FRAME = 1024;
const GATE_STFT_BINS = GATE_STFT_FRAME / 2 + 1;

class Passthrough {
  constructor(engine, profile) {
    this.engine = engine;
    this.profile = profile;
    this.strength = 0.9; // user "cancellation strength" slider

    this.outputGain = engine.ctx.createGain();
    this.outputGain.gain.value = 1.0;

    engine.micSource.connect(engine.gateNode);
    engine.gateNode.connect(this.outputGain);
    this.outputGain.connect(engine.ctx.destination);

    this._snoreActive = false;
    this._pushGateState();
  }

  setStrength(value) {
    this.strength = Utils.clamp(value, 0, 1);
    this._pushGateState();
  }

  setVolume(value) {
    this.outputGain.gain.setTargetAtTime(
      Utils.clamp(value, 0, 1),
      this.engine.ctx.currentTime,
      0.1
    );
  }

  /**
   * Called on detector state changes and profile updates
   */
  setSnoreActive(active) {
    this._snoreActive = active;
    this._pushGateState();
  }

  refreshProfile() {
    this._pushGateState();
  }

  _pushGateState() {
    if (!this.engine.gateNode) return;
    this.engine.gateNode.port.postMessage({
      snoreActive: this._snoreActive,
      strength: this.strength,
      gateMask: this.profile.getGateMask(GATE_STFT_BINS, GATE_STFT_FRAME)
    });
  }

  disconnect() {
    try {
      this.outputGain.disconnect();
    } catch (e) {
      /* already disconnected */
    }
  }
}
