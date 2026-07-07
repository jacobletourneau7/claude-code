/**
 * SleepEaseTech — YAMNet ML Snore Detector
 * Wraps Google's YAMNet audio-event classifier (521 AudioSet classes,
 * including a dedicated "Snoring" class) running in-browser via TF.js.
 *
 * Input: 0.975 s of 16 kHz mono audio (15600 samples). We keep a ring
 * buffer at the AudioContext's native rate and resample per inference.
 */

// From yamnet_class_map.csv (tensorflow/models, research/audioset/yamnet):
//   36,/m/09hlz4,"Breathing"
//   37,/m/0lyf6,"Wheeze"
//   38,/m/01d3sd,"Snoring"
//   39,/m/07s0dtb,"Gasp"
//   40,/m/07pyy8b,"Pant"
//   41,/m/07q0yl5,"Snort"
const YAMNET_CLASS = {
  BREATHING: 36,
  WHEEZE: 37,
  SNORING: 38,
  GASP: 39,
  PANT: 40,
  SNORT: 41
};

const YAMNET_SAMPLE_RATE = 16000;
const YAMNET_WINDOW = 15600; // 0.975 s

// Tried in order; any failure falls back to the next, then to DSP-only mode.
const YAMNET_URLS = [
  { url: 'https://tfhub.dev/google/tfjs-model/yamnet/tfjs/1', opts: { fromTFHub: true } },
  { url: 'https://www.kaggle.com/models/google/yamnet/TfJs/tfjs/1', opts: { fromTFHub: true } },
  { url: 'https://storage.googleapis.com/tfhub-tfjs-modules/google/tfjs-model/yamnet/tfjs/1/model.json', opts: {} }
];

class YamnetDetector {
  constructor(nativeSampleRate) {
    this.nativeSampleRate = nativeSampleRate;
    this.model = null;
    this.available = false;
    this.loadFailed = false;

    // Ring buffer holding ~1.2 s at native rate
    this.windowNative = Math.ceil((YAMNET_WINDOW / YAMNET_SAMPLE_RATE) * nativeSampleRate);
    this.ring = new Float32Array(Math.ceil(nativeSampleRate * 1.2));
    this.ringIdx = 0;
    this.ringFilled = 0;

    this.lastScores = { snoring: 0, snort: 0, breathing: 0 };
    this.inferring = false;
  }

  /**
   * Load TF.js model (non-blocking at app start; app runs on DSP until
   * resolved). Returns true if the ML path is live.
   */
  async load() {
    if (typeof tf === 'undefined') {
      this.loadFailed = true;
      return false;
    }
    try {
      try {
        await tf.setBackend('webgl');
      } catch (e) {
        await tf.setBackend('cpu');
      }
      await tf.ready();

      let lastErr = null;
      for (const cand of YAMNET_URLS) {
        try {
          this.model = await tf.loadGraphModel(cand.url, cand.opts);
          break;
        } catch (e) {
          lastErr = e;
          this.model = null;
        }
      }
      if (!this.model) throw lastErr || new Error('no model URL resolved');

      // Warm-up inference compiles the WebGL shaders off the critical path
      const warm = tf.zeros([YAMNET_WINDOW]);
      const out = this.model.predict(warm);
      const scores = Array.isArray(out) ? out[0] : out;
      await scores.data();
      tf.dispose([warm, out]);

      this.available = true;
      return true;
    } catch (e) {
      console.warn('YAMNet unavailable, running in DSP mode:', e.message);
      this.loadFailed = true;
      this.available = false;
      return false;
    }
  }

  /**
   * Append a chunk of raw mic samples at native rate
   */
  pushSamples(chunk) {
    for (let i = 0; i < chunk.length; i++) {
      this.ring[this.ringIdx] = chunk[i];
      this.ringIdx = (this.ringIdx + 1) % this.ring.length;
    }
    this.ringFilled = Math.min(this.ringFilled + chunk.length, this.ring.length);
  }

  get hasWindow() {
    return this.ringFilled >= this.windowNative;
  }

  /**
   * Run one inference over the most recent window.
   * Returns a fused ML score 0..1, or null if not ready.
   */
  async infer() {
    if (!this.available || !this.hasWindow || this.inferring) return null;
    this.inferring = true;
    try {
      // Unroll the most recent windowNative samples chronologically
      const native = new Float32Array(this.windowNative);
      const start = (this.ringIdx - this.windowNative + this.ring.length) % this.ring.length;
      for (let i = 0; i < this.windowNative; i++) {
        native[i] = this.ring[(start + i) % this.ring.length];
      }

      let win = DspMath.resampleLinear(native, this.nativeSampleRate, YAMNET_SAMPLE_RATE);
      if (win.length > YAMNET_WINDOW) win = win.subarray(0, YAMNET_WINDOW);
      else if (win.length < YAMNET_WINDOW) {
        const padded = new Float32Array(YAMNET_WINDOW);
        padded.set(win);
        win = padded;
      }

      const input = tf.tensor1d(win);
      const out = this.model.predict(input);
      const scoresTensor = Array.isArray(out) ? out[0] : out;
      // [frames, 521] → max over frames, async readback (doesn't block)
      const maxScores = scoresTensor.max(0);
      const data = await maxScores.data();
      tf.dispose([input, out, maxScores]);

      this.lastScores = {
        snoring: data[YAMNET_CLASS.SNORING],
        snort: data[YAMNET_CLASS.SNORT],
        breathing: data[YAMNET_CLASS.BREATHING]
      };

      // Snort catches the inspiratory catch; Breathing (weakly) helps
      // sustain between snores for heavy breathers — weight kept low so
      // normal breathing alone can never cross the entry threshold.
      return Utils.clamp(
        this.lastScores.snoring + 0.5 * this.lastScores.snort + 0.25 * this.lastScores.breathing,
        0,
        1
      );
    } catch (e) {
      console.warn('YAMNet inference failed, disabling ML path:', e.message);
      this.available = false;
      return null;
    } finally {
      this.inferring = false;
    }
  }
}
