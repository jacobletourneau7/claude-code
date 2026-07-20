/**
 * SleepEaseTech — DSP Math
 * Pure signal-processing functions. No DOM, no Web Audio — unit-testable in isolation.
 */

const DspMath = {
  /**
   * Linear-interpolation resampler. Adequate for classification input
   * (YAMNet's mel frontend is insensitive to the slight aliasing).
   * @param {Float32Array} src
   * @param {number} srcRate
   * @param {number} dstRate
   * @returns {Float32Array}
   */
  resampleLinear(src, srcRate, dstRate) {
    if (srcRate === dstRate) return src.slice();
    const ratio = srcRate / dstRate;
    const dstLength = Math.floor(src.length / ratio);
    const dst = new Float32Array(dstLength);
    for (let i = 0; i < dstLength; i++) {
      const pos = i * ratio;
      const i0 = Math.floor(pos);
      const i1 = Math.min(i0 + 1, src.length - 1);
      const frac = pos - i0;
      dst[i] = src[i0] * (1 - frac) + src[i1] * frac;
    }
    return dst;
  },

  /**
   * In-place iterative radix-2 FFT.
   * @param {Float32Array} re - real part (length must be a power of two)
   * @param {Float32Array} im - imaginary part (same length)
   */
  fft(re, im) {
    const n = re.length;
    if (n !== im.length || (n & (n - 1)) !== 0) {
      throw new Error('FFT length must be a power of two');
    }
    // Bit-reversal permutation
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
  },

  /**
   * Magnitude spectrum of a real signal (first N/2+1 bins).
   * @param {Float32Array} samples - length must be a power of two
   * @returns {Float32Array}
   */
  magnitudeSpectrum(samples) {
    const re = samples.slice();
    const im = new Float32Array(samples.length);
    this.fft(re, im);
    const bins = samples.length / 2 + 1;
    const mags = new Float32Array(bins);
    for (let i = 0; i < bins; i++) {
      mags[i] = Math.hypot(re[i], im[i]);
    }
    return mags;
  },

  /**
   * Sum linear power over a frequency range of an AnalyserNode dB spectrum.
   * @param {Float32Array} dbSpectrum - getFloatFrequencyData output (dBFS per bin)
   * @param {number} sampleRate
   * @param {number} fftSize - the analyser's fftSize (bins = fftSize/2)
   * @param {number} loHz
   * @param {number} hiHz
   * @returns {number} summed linear power
   */
  bandPower(dbSpectrum, sampleRate, fftSize, loHz, hiHz) {
    const binHz = sampleRate / fftSize;
    const lo = Math.max(0, Math.floor(loHz / binHz));
    const hi = Math.min(dbSpectrum.length - 1, Math.ceil(hiHz / binHz));
    let power = 0;
    for (let i = lo; i <= hi; i++) {
      const db = dbSpectrum[i];
      if (isFinite(db)) power += Math.pow(10, db / 10);
    }
    return power;
  },

  /**
   * Band power expressed in dB (10·log10), -120 floor.
   */
  bandPowerDb(dbSpectrum, sampleRate, fftSize, loHz, hiHz) {
    const p = this.bandPower(dbSpectrum, sampleRate, fftSize, loHz, hiHz);
    return p > 0 ? Math.max(-120, 10 * Math.log10(p)) : -120;
  },

  /**
   * Normalized autocorrelation peak of an envelope over a lag range.
   * Used to confirm the snore rhythm: snores repeat every ~1.5-6 s while
   * fans/traffic have a flat (aperiodic) envelope.
   * @param {Float32Array|number[]} envelope - RMS envelope samples
   * @param {number} minLag - in envelope samples
   * @param {number} maxLag - in envelope samples
   * @returns {{peakLag: number, peakValue: number}}
   */
  envelopePeriodicity(envelope, minLag, maxLag) {
    const n = envelope.length;
    if (n < minLag * 2) return { peakLag: 0, peakValue: 0 };

    let mean = 0;
    for (let i = 0; i < n; i++) mean += envelope[i];
    mean /= n;

    let variance = 0;
    for (let i = 0; i < n; i++) {
      const d = envelope[i] - mean;
      variance += d * d;
    }
    if (variance < 1e-12) return { peakLag: 0, peakValue: 0 };

    let peakLag = 0;
    let peakValue = -1;
    const hiLag = Math.min(maxLag, n - 1);
    for (let lag = minLag; lag <= hiLag; lag++) {
      let sum = 0;
      for (let i = 0; i < n - lag; i++) {
        sum += (envelope[i] - mean) * (envelope[i + lag] - mean);
      }
      // Normalize by full variance: penalizes short overlap at long lags
      const value = sum / variance;
      if (value > peakValue) {
        peakValue = value;
        peakLag = lag;
      }
    }
    return { peakLag, peakValue: Math.max(0, peakValue) };
  },

  /**
   * Logistic sigmoid centered at `center` with slope `scale`
   */
  sigmoid(x, center = 0, scale = 1) {
    return 1 / (1 + Math.exp(-(x - center) / scale));
  },

  /**
   * Exponential moving average step
   */
  ema(prev, next, alpha) {
    return prev === null || prev === undefined ? next : prev + alpha * (next - prev);
  },

  /**
   * Generate a white-noise Float32Array (for the masker's looping source)
   */
  generateWhiteNoise(length) {
    const out = new Float32Array(length);
    for (let i = 0; i < length; i++) {
      out[i] = Math.random() * 2 - 1;
    }
    return out;
  },

  /**
   * Apply per-band dB offsets to a set of filter gains, clamping the
   * result. Used to voice the masker for different output transducers
   * (e.g. a sleep headband's thin flat drivers vs. a phone speaker).
   * @param {number[]} gains - base per-band gains (dB)
   * @param {number[]} offsetsDb - per-band offsets (dB)
   * @param {number} minDb
   * @param {number} maxDb
   * @returns {number[]}
   */
  applyBandOffsets(gains, offsetsDb, minDb, maxDb) {
    return gains.map((g, i) => {
      const offset = offsetsDb[i] !== undefined ? offsetsDb[i] : 0;
      return Math.min(maxDb, Math.max(minDb, g + offset));
    });
  },

  /**
   * Expand per-band values to per-STFT-bin values by interpolating
   * linearly in log-frequency. Bins outside the band range get the
   * nearest band's value.
   * @param {number[]} bandValues - one value per band
   * @param {number[]} bandCenters - band center frequencies in Hz
   * @param {number} numBins - STFT bins (fftSize/2 + 1)
   * @param {number} sampleRate
   * @param {number} fftSize
   * @returns {Float32Array}
   */
  expandBandsToBins(bandValues, bandCenters, numBins, sampleRate, fftSize) {
    const out = new Float32Array(numBins);
    const binHz = sampleRate / fftSize;
    const logCenters = bandCenters.map((f) => Math.log(f));
    for (let i = 0; i < numBins; i++) {
      const f = Math.max(i * binHz, 1);
      const lf = Math.log(f);
      if (lf <= logCenters[0]) {
        out[i] = bandValues[0];
      } else if (lf >= logCenters[logCenters.length - 1]) {
        out[i] = bandValues[bandValues.length - 1];
      } else {
        let k = 0;
        while (k < logCenters.length - 2 && logCenters[k + 1] < lf) k++;
        const t = (lf - logCenters[k]) / (logCenters[k + 1] - logCenters[k]);
        out[i] = bandValues[k] * (1 - t) + bandValues[k + 1] * t;
      }
    }
    return out;
  }
};

// Allow tests to run under Node as well as the browser
if (typeof module !== 'undefined' && module.exports) {
  module.exports = DspMath;
}
