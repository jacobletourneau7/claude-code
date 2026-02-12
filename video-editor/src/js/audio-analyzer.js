/**
 * AutoCut — Audio Analyzer
 * Analyzes audio from video to detect silence, volume levels, and speech patterns.
 */

class AudioAnalyzer {
  constructor() {
    this.audioContext = null;
    this.audioBuffer = null;
    this.channelData = null;
    this.sampleRate = 0;
    this.duration = 0;
    this.waveformData = null;
    this.silenceRegions = [];
    this.loudnessProfile = [];
  }

  /**
   * Extract and decode audio from a video file
   */
  async extractAudio(file, onProgress) {
    if (onProgress) onProgress(0, 'Creating audio context...');
    this.audioContext = new (window.AudioContext || window.webkitAudioContext)();

    if (onProgress) onProgress(10, 'Reading file...');
    const arrayBuffer = await Utils.readFileAsArrayBuffer(file);

    if (onProgress) onProgress(30, 'Decoding audio...');
    this.audioBuffer = await this.audioContext.decodeAudioData(arrayBuffer);

    this.sampleRate = this.audioBuffer.sampleRate;
    this.duration = this.audioBuffer.duration;

    // Mix down to mono if stereo
    if (this.audioBuffer.numberOfChannels > 1) {
      const left = this.audioBuffer.getChannelData(0);
      const right = this.audioBuffer.getChannelData(1);
      this.channelData = new Float32Array(left.length);
      for (let i = 0; i < left.length; i++) {
        this.channelData[i] = (left[i] + right[i]) / 2;
      }
    } else {
      this.channelData = this.audioBuffer.getChannelData(0);
    }

    if (onProgress) onProgress(50, 'Generating waveform...');
    this.waveformData = this._generateWaveform(1000);

    if (onProgress) onProgress(60, 'Computing loudness profile...');
    this.loudnessProfile = this._computeLoudnessProfile();

    if (onProgress) onProgress(100, 'Audio analysis complete');
    return this;
  }

  /**
   * Detect silent regions in the audio
   * @param {number} thresholdDb - Volume threshold in dB (e.g., -40)
   * @param {number} minDuration - Minimum silence duration in seconds
   * @param {number} padding - Padding to add around non-silent regions in seconds
   */
  detectSilence(thresholdDb = -40, minDuration = 0.8, padding = 0.1) {
    const threshold = Utils.dbToLinear(thresholdDb);
    const windowSize = Math.floor(this.sampleRate * 0.02); // 20ms windows
    const hopSize = Math.floor(windowSize / 2);
    const minSamples = Math.floor(minDuration * this.sampleRate);

    const regions = [];
    let silenceStart = -1;
    let silenceSamples = 0;

    for (let i = 0; i < this.channelData.length; i += hopSize) {
      const end = Math.min(i + windowSize, this.channelData.length);
      const chunk = this.channelData.subarray(i, end);
      const rms = Utils.getRMS(chunk);

      if (rms < threshold) {
        if (silenceStart === -1) {
          silenceStart = i;
        }
        silenceSamples += hopSize;
      } else {
        if (silenceStart !== -1 && silenceSamples >= minSamples) {
          const start = Math.max(0, silenceStart / this.sampleRate + padding);
          const stop = Math.max(start, (silenceStart + silenceSamples) / this.sampleRate - padding);
          if (stop > start) {
            regions.push({
              start,
              end: stop,
              duration: stop - start,
              type: 'silence'
            });
          }
        }
        silenceStart = -1;
        silenceSamples = 0;
      }
    }

    // Handle trailing silence
    if (silenceStart !== -1 && silenceSamples >= minSamples) {
      const start = Math.max(0, silenceStart / this.sampleRate + padding);
      const stop = Math.max(start, (silenceStart + silenceSamples) / this.sampleRate - padding);
      if (stop > start) {
        regions.push({ start, end: stop, duration: stop - start, type: 'silence' });
      }
    }

    this.silenceRegions = regions;
    return regions;
  }

  /**
   * Detect volume peaks (potential emphasis points)
   */
  detectPeaks(windowSec = 1.0, thresholdMultiplier = 1.5) {
    const windowSamples = Math.floor(windowSec * this.sampleRate);
    const peaks = [];
    const avgRMS = this._getAverageRMS();

    for (let i = 0; i < this.channelData.length; i += windowSamples) {
      const end = Math.min(i + windowSamples, this.channelData.length);
      const chunk = this.channelData.subarray(i, end);
      const rms = Utils.getRMS(chunk);

      if (rms > avgRMS * thresholdMultiplier) {
        peaks.push({
          time: i / this.sampleRate,
          duration: windowSec,
          intensity: rms / avgRMS
        });
      }
    }

    return peaks;
  }

  /**
   * Generate downsampled waveform data for visualization
   */
  _generateWaveform(numBins) {
    const samplesPerBin = Math.floor(this.channelData.length / numBins);
    const waveform = new Float32Array(numBins);

    for (let i = 0; i < numBins; i++) {
      const start = i * samplesPerBin;
      const end = Math.min(start + samplesPerBin, this.channelData.length);
      let maxAbs = 0;
      for (let j = start; j < end; j++) {
        const abs = Math.abs(this.channelData[j]);
        if (abs > maxAbs) maxAbs = abs;
      }
      waveform[i] = maxAbs;
    }

    return waveform;
  }

  /**
   * Compute loudness profile over time (LUFS-like)
   */
  _computeLoudnessProfile() {
    const windowSec = 0.4; // 400ms windows (similar to EBU R128 momentary)
    const windowSamples = Math.floor(windowSec * this.sampleRate);
    const hopSamples = Math.floor(windowSamples / 4);
    const profile = [];

    for (let i = 0; i < this.channelData.length; i += hopSamples) {
      const end = Math.min(i + windowSamples, this.channelData.length);
      const chunk = this.channelData.subarray(i, end);
      const rms = Utils.getRMS(chunk);
      profile.push({
        time: i / this.sampleRate,
        rms,
        db: Utils.linearToDb(rms)
      });
    }

    return profile;
  }

  /**
   * Get average RMS of entire audio
   */
  _getAverageRMS() {
    return Utils.getRMS(this.channelData);
  }

  /**
   * Draw waveform on canvas
   */
  drawWaveform(canvas, options = {}) {
    if (!this.waveformData) return;

    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.scale(dpr, dpr);

    const {
      color = '#8B5CF6',
      silenceColor = '#F59E0B',
      backgroundColor = 'transparent'
    } = options;

    // Clear
    ctx.clearRect(0, 0, width, height);
    if (backgroundColor !== 'transparent') {
      ctx.fillStyle = backgroundColor;
      ctx.fillRect(0, 0, width, height);
    }

    const midY = height / 2;
    const numBins = this.waveformData.length;
    const binWidth = width / numBins;

    for (let i = 0; i < numBins; i++) {
      const x = i * binWidth;
      const amp = this.waveformData[i];
      const barHeight = amp * midY * 0.9;
      const time = (i / numBins) * this.duration;

      // Check if this time falls in a silence region
      const isSilent = this.silenceRegions.some(r => time >= r.start && time <= r.end);

      ctx.fillStyle = isSilent ? silenceColor : color;
      ctx.globalAlpha = isSilent ? 0.4 : 0.7;
      ctx.fillRect(x, midY - barHeight, Math.max(binWidth - 0.5, 1), barHeight * 2);
    }

    ctx.globalAlpha = 1;

    // Center line
    ctx.strokeStyle = 'rgba(255,255,255,0.1)';
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(width, midY);
    ctx.stroke();
  }
}
