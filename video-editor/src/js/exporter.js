/**
 * AutoCut — Video Exporter
 * Exports the edited video using MediaRecorder API or FFmpeg.wasm.
 * Falls back gracefully depending on browser capabilities.
 */

class VideoExporter {
  constructor() {
    this.isExporting = false;
    this.cancelled = false;
  }

  /**
   * Export video using the browser's MediaRecorder API
   * This re-plays segments and records the output.
   */
  async exportVideo(video, editDecisions, options = {}, onProgress) {
    const {
      format = 'webm',
      quality = 'medium'
    } = options;

    this.isExporting = true;
    this.cancelled = false;

    const keptSegments = editDecisions.filter(d => d.action === 'keep' || d.action === 'speed');
    if (keptSegments.length === 0) {
      throw new Error('No segments to export');
    }

    // Determine MIME type and bitrate
    const mimeType = format === 'mp4'
      ? (MediaRecorder.isTypeSupported('video/mp4;codecs=h264,aac') ? 'video/mp4;codecs=h264,aac' : 'video/webm;codecs=vp9,opus')
      : 'video/webm;codecs=vp9,opus';

    const bitrateMap = {
      low: 1_000_000,
      medium: 2_500_000,
      high: 5_000_000
    };
    const videoBitsPerSecond = bitrateMap[quality] || bitrateMap.medium;

    // Use canvas + MediaRecorder approach
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext('2d');

    // Create audio destination for recording
    const audioCtx = new AudioContext();
    const source = audioCtx.createMediaElementSource(video);
    const dest = audioCtx.createMediaStreamDestination();
    source.connect(dest);
    source.connect(audioCtx.destination); // Keep playback audible

    // Combine canvas stream + audio
    const canvasStream = canvas.captureStream(30);
    const audioTrack = dest.stream.getAudioTracks()[0];
    if (audioTrack) {
      canvasStream.addTrack(audioTrack);
    }

    const recorder = new MediaRecorder(canvasStream, {
      mimeType: MediaRecorder.isTypeSupported(mimeType) ? mimeType : 'video/webm',
      videoBitsPerSecond
    });

    const chunks = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };

    const exportPromise = new Promise((resolve, reject) => {
      recorder.onstop = () => {
        const actualMime = MediaRecorder.isTypeSupported(mimeType) ? mimeType : 'video/webm';
        const blob = new Blob(chunks, { type: actualMime.split(';')[0] });
        resolve(blob);
      };
      recorder.onerror = (e) => reject(e.error);
    });

    recorder.start(100); // Collect data every 100ms

    // Process each segment
    const totalEditedDuration = keptSegments.reduce((sum, seg) => {
      return sum + seg.duration / (seg.speed || 1);
    }, 0);
    let processedDuration = 0;

    for (const segment of keptSegments) {
      if (this.cancelled) break;

      // Seek to segment start
      await this._seekTo(video, segment.start);
      video.playbackRate = segment.speed || 1;

      // Play segment and draw frames to canvas
      await new Promise((resolve) => {
        const drawFrame = () => {
          if (this.cancelled) {
            video.pause();
            resolve();
            return;
          }

          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

          if (video.currentTime >= segment.end - 0.05 || video.paused) {
            video.pause();
            resolve();
            return;
          }

          const elapsed = (video.currentTime - segment.start) / (segment.speed || 1);
          processedDuration = Math.min(
            processedDuration + (1 / 30 / (segment.speed || 1)),
            totalEditedDuration
          );

          if (onProgress) {
            const pct = (processedDuration / totalEditedDuration) * 100;
            onProgress(pct, `Exporting... ${Math.round(pct)}%`);
          }

          requestAnimationFrame(drawFrame);
        };

        video.play().then(() => {
          requestAnimationFrame(drawFrame);
        }).catch(() => {
          // Auto-play blocked, try muted
          video.muted = true;
          video.play().then(() => {
            requestAnimationFrame(drawFrame);
          }).catch(resolve);
        });
      });

      // Brief gap between segments for clean transitions
      await new Promise(r => setTimeout(r, 50));
    }

    // Reset video state
    video.playbackRate = 1;
    video.pause();

    // Stop recording
    recorder.stop();

    // Disconnect audio routing
    try {
      source.disconnect();
    } catch (e) {
      // Ignore disconnect errors
    }

    if (this.cancelled) {
      this.isExporting = false;
      throw new Error('Export cancelled');
    }

    const blob = await exportPromise;
    this.isExporting = false;

    if (onProgress) onProgress(100, 'Export complete!');

    return blob;
  }

  /**
   * Simple export: create an edit decision list (EDL) file
   * This is useful for importing into professional NLEs
   */
  exportEDL(editDecisions, projectName = 'AutoCut Project') {
    const keptSegments = editDecisions.filter(d => d.action === 'keep' || d.action === 'speed');
    let edl = `TITLE: ${projectName}\nFCM: NON-DROP FRAME\n\n`;

    let editNum = 1;
    let recordIn = 0;

    for (const seg of keptSegments) {
      const sourceIn = this._tcFormat(seg.start);
      const sourceOut = this._tcFormat(seg.end);
      const recIn = this._tcFormat(recordIn);
      const recOut = this._tcFormat(recordIn + seg.duration / (seg.speed || 1));

      edl += `${String(editNum).padStart(3, '0')}  001  V  C  ${sourceIn} ${sourceOut} ${recIn} ${recOut}\n`;
      editNum++;
      recordIn += seg.duration / (seg.speed || 1);
    }

    const blob = new Blob([edl], { type: 'text/plain' });
    return blob;
  }

  /**
   * Export as JSON project file
   */
  exportProject(editDecisions, settings, metadata) {
    const project = {
      version: '1.0',
      name: metadata.name || 'Untitled Project',
      created: new Date().toISOString(),
      settings,
      editDecisions: editDecisions.map(d => ({
        start: d.start,
        end: d.end,
        action: d.action,
        speed: d.speed,
        type: d.type
      })),
      metadata
    };

    const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
    return blob;
  }

  /**
   * Cancel current export
   */
  cancel() {
    this.cancelled = true;
  }

  /**
   * Seek and wait
   */
  _seekTo(video, time) {
    return new Promise((resolve) => {
      if (Math.abs(video.currentTime - time) < 0.05) {
        resolve();
        return;
      }
      const handler = () => {
        video.removeEventListener('seeked', handler);
        setTimeout(resolve, 50);
      };
      video.addEventListener('seeked', handler);
      video.currentTime = time;
    });
  }

  /**
   * Format seconds as timecode HH:MM:SS:FF (30fps)
   */
  _tcFormat(seconds) {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = Math.floor(seconds % 60);
    const f = Math.floor((seconds % 1) * 30);
    return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}:${String(f).padStart(2,'0')}`;
  }
}
