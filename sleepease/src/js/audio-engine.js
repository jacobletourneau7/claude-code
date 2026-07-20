/**
 * SleepEaseTech — Audio Engine
 * Owns the AudioContext, microphone stream, and shared analysis path.
 * Mode-specific output chains are built on top by Masker (speaker mode)
 * and Passthrough (headphone mode).
 */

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
