/**
 * SleepEaseTech — Visualizer
 * Live canvases: frequency spectrum (snore band tinted), detection
 * confidence meter with threshold marker, and a scrolling activity strip
 * of the last 10 minutes.
 */

class Visualizer {
  constructor(spectrumCanvas, meterCanvas, stripCanvas) {
    this.spectrumCanvas = spectrumCanvas;
    this.meterCanvas = meterCanvas;
    this.stripCanvas = stripCanvas;

    // Activity strip: one slot per detector tick (0.5 s), 10 min = 1200
    this.strip = new Float32Array(1200);
    this.stripStates = new Uint8Array(1200); // 1 while countermeasure engaged
    this.stripIdx = 0;
    this.stripFilled = 0;

    this.latest = null; // last tick payload from the detector
    this.threshold = 0.25;
    this.sampleRate = 48000;
    this.fftSize = 2048;

    this._raf = null;
  }

  /**
   * Record a detector tick
   */
  pushTick(payload, engaged) {
    this.latest = payload;
    this.strip[this.stripIdx] = payload.score;
    this.stripStates[this.stripIdx] = engaged ? 1 : 0;
    this.stripIdx = (this.stripIdx + 1) % this.strip.length;
    if (this.stripFilled < this.strip.length) this.stripFilled++;
  }

  start(sampleRate, fftSize) {
    this.sampleRate = sampleRate;
    this.fftSize = fftSize;
    // ~15 fps: plenty for these meters, and keeps main-thread load low
    // for an app that runs all night on a bedside phone
    let last = 0;
    const loop = (now) => {
      if (now - last >= 66) {
        last = now;
        this._draw();
      }
      this._raf = requestAnimationFrame(loop);
    };
    this._raf = requestAnimationFrame(loop);
  }

  stop() {
    if (this._raf) cancelAnimationFrame(this._raf);
    this._raf = null;
  }

  _setupCanvas(canvas) {
    const dpr = window.devicePixelRatio || 1;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
      canvas.width = width * dpr;
      canvas.height = height * dpr;
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, width, height };
  }

  _draw() {
    this._drawSpectrum();
    this._drawMeter();
    this._drawStrip();
  }

  _drawSpectrum() {
    const { ctx, width, height } = this._setupCanvas(this.spectrumCanvas);
    ctx.clearRect(0, 0, width, height);
    if (!this.latest || !this.latest.spectrum) return;

    const spectrum = this.latest.spectrum;
    // Show 0..4 kHz (where all the action is)
    const binHz = this.sampleRate / this.fftSize;
    const maxBin = Math.min(spectrum.length - 1, Math.ceil(4000 / binHz));
    const barW = width / (maxBin + 1);
    const dbMin = -100;
    const dbMax = -20;

    for (let i = 0; i <= maxBin; i++) {
      const freq = i * binHz;
      const db = Utils.clamp(spectrum[i], dbMin, dbMax);
      const h = ((db - dbMin) / (dbMax - dbMin)) * height;
      const inSnoreBand = freq >= 100 && freq <= 800;
      ctx.fillStyle = inSnoreBand ? 'rgba(139, 92, 246, 0.85)' : 'rgba(152, 152, 176, 0.45)';
      ctx.fillRect(i * barW, height - h, Math.max(barW - 0.5, 0.5), h);
    }

    // Snore-band boundary labels
    ctx.fillStyle = 'rgba(232,232,240,0.35)';
    ctx.font = '9px sans-serif';
    const x100 = (100 / binHz) * barW;
    const x800 = (800 / binHz) * barW;
    ctx.fillText('100 Hz', x100 + 2, 10);
    ctx.fillText('800 Hz', x800 + 2, 10);
  }

  _drawMeter() {
    const { ctx, width, height } = this._setupCanvas(this.meterCanvas);
    ctx.clearRect(0, 0, width, height);
    const score = this.latest ? this.latest.score : 0;

    // Track
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fillRect(0, 0, width, height);

    // Fill
    const w = Utils.clamp(score, 0, 1) * width;
    const over = score >= this.threshold;
    ctx.fillStyle = over ? '#F59E0B' : '#8B5CF6';
    ctx.fillRect(0, 0, w, height);

    // Threshold marker
    const tx = this.threshold * width;
    ctx.fillStyle = 'rgba(232,232,240,0.8)';
    ctx.fillRect(tx - 1, 0, 2, height);
  }

  _drawStrip() {
    const { ctx, width, height } = this._setupCanvas(this.stripCanvas);
    ctx.clearRect(0, 0, width, height);
    if (this.stripFilled === 0) return;

    const n = this.stripFilled;
    const start = (this.stripIdx - n + this.strip.length) % this.strip.length;
    const colW = width / this.strip.length;

    for (let i = 0; i < n; i++) {
      const idx = (start + i) % this.strip.length;
      const score = this.strip[idx];
      const engaged = this.stripStates[idx] === 1;
      const h = Math.max(1, score * height);
      const x = width - (n - i) * colW;
      ctx.fillStyle = engaged ? 'rgba(245, 158, 11, 0.9)' : 'rgba(139, 92, 246, 0.55)';
      ctx.fillRect(x, height - h, Math.max(colW, 1), h);
    }

    // Baseline
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(0, height - 1, width, 1);
  }
}
