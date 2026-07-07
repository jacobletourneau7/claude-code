/**
 * SleepEaseTech — Spectral Gate Processor (AudioWorklet)
 * Mode B ("snore-cancelled passthrough"): real-time STFT gate that
 * attenuates only the snore's frequency bins, only while the main-thread
 * detector says snoring is active. Everything else passes at unity, so
 * alarms and voices still come through the headphones.
 *
 * STFT: frame 1024, hop 256, Hann analysis + synthesis, overlap-add.
 * Latency ≈ (1024 + 256) samples ≈ 27 ms @ 48 kHz — acceptable for
 * ambient monitoring (this is not phase cancellation).
 *
 * Worklets can't share script globals, so the FFT is embedded here.
 */

const FRAME = 1024;
const HOP = 256;
const BINS = FRAME / 2 + 1;
// Sum of hann^2 across 75% overlap (FRAME/HOP = 4) is 1.5
const OLA_NORM = 1.5;

/** In-place iterative radix-2 FFT */
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wRe = Math.cos(ang);
    const wIm = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let curRe = 1;
      let curIm = 0;
      for (let k = 0; k < len / 2; k++) {
        const uRe = re[i + k];
        const uIm = im[i + k];
        const vRe = re[i + k + len / 2] * curRe - im[i + k + len / 2] * curIm;
        const vIm = re[i + k + len / 2] * curIm + im[i + k + len / 2] * curRe;
        re[i + k] = uRe + vRe;
        im[i + k] = uIm + vIm;
        re[i + k + len / 2] = uRe - vRe;
        im[i + k + len / 2] = uIm - vIm;
        const nextRe = curRe * wRe - curIm * wIm;
        curIm = curRe * wIm + curIm * wRe;
        curRe = nextRe;
      }
    }
  }
}

/** Inverse FFT via conjugation */
function ifft(re, im) {
  const n = re.length;
  for (let i = 0; i < n; i++) im[i] = -im[i];
  fft(re, im);
  for (let i = 0; i < n; i++) {
    re[i] /= n;
    im[i] = -im[i] / n;
  }
}

class SpectralGateProcessor extends AudioWorkletProcessor {
  constructor() {
    super();

    this.hann = new Float32Array(FRAME);
    for (let i = 0; i < FRAME; i++) {
      this.hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (FRAME - 1)));
    }

    this.analysisBuf = new Float32Array(FRAME); // sliding input window
    this.inQueue = [];
    this.inQueued = 0;
    this.outQueue = [];
    this.outQueued = 0;
    this.olaBuf = new Float32Array(FRAME); // overlap-add accumulator

    this.re = new Float32Array(FRAME);
    this.im = new Float32Array(FRAME);

    // Per-bin state: smoothed gains glide toward targets to avoid
    // musical-noise artifacts. Unity until the first gate message.
    this.gains = new Float32Array(BINS).fill(1);
    this.targets = new Float32Array(BINS).fill(1);

    // Attack ~50 ms, release ~300 ms; frame interval = HOP / sampleRate
    const frameSec = HOP / sampleRate;
    this.attackAlpha = 1 - Math.exp(-frameSec / 0.05);
    this.releaseAlpha = 1 - Math.exp(-frameSec / 0.3);

    this.gateMask = new Float32Array(BINS); // 0..1 attenuation shape
    this.snoreActive = false;
    this.strength = 1;

    this.port.onmessage = (e) => {
      const d = e.data;
      if (d.gateMask) this.gateMask = d.gateMask;
      if (typeof d.strength === 'number') this.strength = d.strength;
      if (typeof d.snoreActive === 'boolean') this.snoreActive = d.snoreActive;
      this._updateTargets();
    };
  }

  _updateTargets() {
    if (this.snoreActive) {
      for (let i = 0; i < BINS; i++) {
        this.targets[i] = Math.max(0, 1 - this.strength * this.gateMask[i]);
      }
    } else {
      this.targets.fill(1);
    }
  }

  _processFrame() {
    const re = this.re;
    const im = this.im;
    for (let i = 0; i < FRAME; i++) {
      re[i] = this.analysisBuf[i] * this.hann[i];
      im[i] = 0;
    }
    fft(re, im);

    // Glide per-bin gains, then scale the (conjugate-symmetric) spectrum
    for (let k = 0; k < BINS; k++) {
      const target = this.targets[k];
      const alpha = target < this.gains[k] ? this.attackAlpha : this.releaseAlpha;
      this.gains[k] += (target - this.gains[k]) * alpha;
      const g = this.gains[k];
      re[k] *= g;
      im[k] *= g;
      if (k > 0 && k < FRAME / 2) {
        re[FRAME - k] *= g;
        im[FRAME - k] *= g;
      }
    }

    ifft(re, im);

    // Synthesis window + overlap-add
    for (let i = 0; i < FRAME; i++) {
      this.olaBuf[i] += (re[i] * this.hann[i]) / OLA_NORM;
    }

    // Emit HOP samples, shift the accumulator
    const out = this.olaBuf.slice(0, HOP);
    this.olaBuf.copyWithin(0, HOP);
    this.olaBuf.fill(0, FRAME - HOP);
    this.outQueue.push(out);
    this.outQueued += HOP;
  }

  process(inputs, outputs) {
    const input = inputs[0] && inputs[0][0];
    const output = outputs[0] && outputs[0][0];
    if (!output) return true;

    if (input) {
      this.inQueue.push(input.slice());
      this.inQueued += input.length;
    }

    // Consume input in HOP-sized steps
    while (this.inQueued >= HOP) {
      let need = HOP;
      const hopChunk = new Float32Array(HOP);
      let off = 0;
      while (need > 0) {
        const head = this.inQueue[0];
        if (head.length <= need) {
          hopChunk.set(head, off);
          off += head.length;
          need -= head.length;
          this.inQueue.shift();
        } else {
          hopChunk.set(head.subarray(0, need), off);
          this.inQueue[0] = head.subarray(need);
          need = 0;
        }
      }
      this.inQueued -= HOP;

      this.analysisBuf.copyWithin(0, HOP);
      this.analysisBuf.set(hopChunk, FRAME - HOP);
      this._processFrame();
    }

    // Serve the output quantum (zeros during initial fill)
    let written = 0;
    while (written < output.length && this.outQueued > 0) {
      const head = this.outQueue[0];
      const n = Math.min(head.length, output.length - written);
      output.set(head.subarray(0, n), written);
      written += n;
      this.outQueued -= n;
      if (n === head.length) this.outQueue.shift();
      else this.outQueue[0] = head.subarray(n);
    }
    for (; written < output.length; written++) output[written] = 0;

    return true;
  }
}

registerProcessor('spectral-gate-processor', SpectralGateProcessor);
