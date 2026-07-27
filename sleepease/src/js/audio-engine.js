/**
 * SleepEaseTech — Audio Engine
 * Owns the AudioContext, microphone stream, and shared analysis path.
 * Mode-specific output chains are built on top by Masker (speaker mode)
 * and Passthrough (headphone mode).
 */

/**
 * Decide whether the microphone we were handed looks like a Bluetooth
 * headset mic rather than the device's own mic. Pure function so it can be
 * unit tested.
 *
 * When a phone routes a Bluetooth headset into a recording session it
 * switches that headset from A2DP (high-quality playback) to HFP/HSP
 * ("call mode"). Two things give it away:
 *  - the capture sample rate collapses to 8 kHz or 16 kHz (call codecs),
 *    where a built-in mic runs at 44.1/48 kHz;
 *  - the track label names the headset or the hands-free profile.
 *
 * This matters because in call mode the mic is on the *headset* (i.e. on
 * the listener's head, not near the snorer), music playback is suspended
 * or degraded, and snore detection is effectively deaf.
 *
 * @param {{sampleRate?: number, label?: string}} info
 * @returns {{likelyHeadsetMic: boolean, reason: string|null}}
 */
function diagnoseInputRoute(info) {
  const label = (info && info.label ? info.label : '').toLowerCase();
  const rate = info && info.sampleRate;

  const HEADSET_HINTS = [
    'bluetooth', 'hands-free', 'handsfree', 'hfp', 'hsp',
    'airpods', 'headset', 'musicozy', 'perytong'
  ];
  const labelHit = HEADSET_HINTS.find((h) => label.includes(h));
  // Call-mode codecs: narrowband 8 kHz, wideband 16 kHz.
  const rateHit = typeof rate === 'number' && rate > 0 && rate <= 16000;

  if (rateHit && labelHit) {
    return {
      likelyHeadsetMic: true,
      reason: `capture dropped to ${rate} Hz call-mode audio on "${info.label}"`
    };
  }
  if (rateHit) {
    return {
      likelyHeadsetMic: true,
      reason: `capture dropped to ${rate} Hz, which means call-mode (a Bluetooth headset took the mic)`
    };
  }
  if (labelHit) {
    return {
      likelyHeadsetMic: true,
      reason: `the microphone in use is "${info.label}", not this device's own mic`
    };
  }
  return { likelyHeadsetMic: false, reason: null };
}

// Allow tests to run under Node as well as the browser
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { diagnoseInputRoute };
}

class AudioEngine {
  constructor() {
    this.ctx = null;
    this.micStream = null;
    this.micSource = null;
    this.analyser = null;
    this.captureNode = null;
    this.gateNode = null;
    this.mode = null;
    this.running = false;
    this.inputDiagnostics = null; // set on start(): which mic we actually got
  }

  get sampleRate() {
    return this.ctx ? this.ctx.sampleRate : 48000;
  }

  /**
   * Start capture. MUST be called from a user-gesture handler
   * (iOS requires the AudioContext to be resumed inside one).
   * @param {'speaker'|'headphones'|'headband'} mode
   * @param {function(Float32Array)} onSamples - raw mic chunks at native rate
   */
  async start(mode, onSamples) {
    this.mode = mode;

    this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    await this.ctx.resume();

    if (!this.ctx.audioWorklet) {
      throw new Error('AudioWorklet is not supported in this browser. Please use a current Chrome, Safari (14.5+), Edge, or Firefox.');
    }

    // Speaker/headband modes: echoCancellation ON — the browser's AEC
    // removes this device's own masking output from the mic before we
    // analyze it (feedback-loop protection layer 1; a headband's on-ear
    // drivers still leak into the room and reach the phone's mic).
    // Headphone mode: OFF — there is no acoustic path and AEC would
    // degrade the passthrough signal.
    //
    // noiseSuppression must be OFF in all modes: browser noise suppression
    // targets exactly the stationary/periodic non-speech sound a snore is.
    // autoGainControl OFF: adaptive gain pumping would break the absolute
    // level thresholds and the masker's level calculation.
    const constraints = {
      audio: {
        echoCancellation: mode !== 'headphones',
        noiseSuppression: false,
        autoGainControl: false
      }
    };

    this.micStream = await navigator.mediaDevices.getUserMedia(constraints);

    // Check straight away whether a Bluetooth headset hijacked the mic —
    // this is the single most common way an overnight session ends up deaf.
    const track = this.micStream.getAudioTracks()[0];
    const settings = track && track.getSettings ? track.getSettings() : {};
    this.inputDiagnostics = Object.assign(
      {
        label: track ? track.label : '',
        sampleRate: settings.sampleRate || this.ctx.sampleRate
      },
      diagnoseInputRoute({
        label: track ? track.label : '',
        sampleRate: settings.sampleRate || this.ctx.sampleRate
      })
    );

    await this.ctx.audioWorklet.addModule('src/js/worklets/capture-processor.js');
    if (mode === 'headphones') {
      await this.ctx.audioWorklet.addModule('src/js/worklets/spectral-gate-processor.js');
    }

    this.micSource = this.ctx.createMediaStreamSource(this.micStream);

    // Analysis path (both modes): spectrum for the DSP detector,
    // profile learner, and visualizer.
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    this.analyser.smoothingTimeConstant = 0.3;
    this.micSource.connect(this.analyser);

    // Raw-sample path for YAMNet (batched chunks via worklet port)
    this.captureNode = new AudioWorkletNode(this.ctx, 'capture-processor', {
      numberOfInputs: 1,
      numberOfOutputs: 0
    });
    this.captureNode.port.onmessage = (e) => {
      if (onSamples && e.data.samples) onSamples(e.data.samples);
    };
    this.micSource.connect(this.captureNode);

    // Headphone mode: mic → spectral gate → destination is wired by
    // Passthrough; we only create the node here so module load order
    // stays in one place.
    if (mode === 'headphones') {
      this.gateNode = new AudioWorkletNode(this.ctx, 'spectral-gate-processor', {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [1]
      });
    }

    this.running = true;
  }

  /**
   * Fetch the current spectrum in dBFS per bin (fftSize/2 bins)
   */
  getSpectrum(target) {
    if (!this.analyser) return null;
    const out = target || new Float32Array(this.analyser.frequencyBinCount);
    this.analyser.getFloatFrequencyData(out);
    return out;
  }

  /**
   * Current broadband mic level (0..255 byte scale averaged)
   */
  getTimeDomainRMS() {
    if (!this.analyser) return 0;
    const buf = new Float32Array(this.analyser.fftSize);
    this.analyser.getFloatTimeDomainData(buf);
    return Utils.getRMS(buf);
  }

  async stop() {
    this.running = false;
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
    }
    if (this.ctx && this.ctx.state !== 'closed') {
      await this.ctx.close();
    }
    this.ctx = null;
    this.micSource = null;
    this.analyser = null;
    this.captureNode = null;
    this.gateNode = null;
  }
}
