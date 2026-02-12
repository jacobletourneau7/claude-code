/**
 * AutoCut — Scene Detector
 * Detects scene changes in video by analyzing frame differences.
 */

class SceneDetector {
  constructor() {
    this.scenes = [];
    this.thumbnails = [];
  }

  /**
   * Detect scene changes by sampling video frames and comparing them
   * @param {HTMLVideoElement} video - The video element
   * @param {number} sensitivity - 0-100, higher = more scenes detected
   * @param {Function} onProgress - Progress callback
   */
  async detectScenes(video, sensitivity = 50, onProgress) {
    const duration = video.duration;
    const fps = 4; // Sample 4 frames per second for analysis
    const totalFrames = Math.floor(duration * fps);
    const threshold = 1.0 - (sensitivity / 100) * 0.7; // Map sensitivity to threshold

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const sampleWidth = 160;
    const sampleHeight = 90;
    canvas.width = sampleWidth;
    canvas.height = sampleHeight;

    let previousFrame = null;
    const boundaries = [];
    let lastSceneTime = 0;

    for (let i = 0; i < totalFrames; i++) {
      const time = i / fps;

      // Seek to frame
      await this._seekTo(video, time);

      // Draw current frame
      ctx.drawImage(video, 0, 0, sampleWidth, sampleHeight);
      const currentFrame = ctx.getImageData(0, 0, sampleWidth, sampleHeight);

      if (previousFrame) {
        const diff = this._compareFrames(previousFrame, currentFrame);

        if (diff > threshold && (time - lastSceneTime) > 1.0) {
          // Generate thumbnail for this scene boundary
          const thumbCanvas = document.createElement('canvas');
          thumbCanvas.width = sampleWidth;
          thumbCanvas.height = sampleHeight;
          thumbCanvas.getContext('2d').drawImage(video, 0, 0, sampleWidth, sampleHeight);

          boundaries.push({
            time,
            confidence: diff,
            thumbnail: thumbCanvas.toDataURL('image/jpeg', 0.6)
          });
          lastSceneTime = time;
        }
      }

      previousFrame = currentFrame;

      if (onProgress) {
        onProgress(Math.round((i / totalFrames) * 100), `Analyzing frame ${i + 1}/${totalFrames}`);
      }
    }

    // Create scene segments from boundaries
    this.scenes = this._boundariesToScenes(boundaries, duration);
    this.thumbnails = boundaries.map(b => ({ time: b.time, thumbnail: b.thumbnail }));

    return this.scenes;
  }

  /**
   * Seek video to a specific time and wait for it to be ready
   */
  _seekTo(video, time) {
    return new Promise((resolve) => {
      if (Math.abs(video.currentTime - time) < 0.05) {
        resolve();
        return;
      }
      const onSeeked = () => {
        video.removeEventListener('seeked', onSeeked);
        // Small delay to ensure frame is rendered
        requestAnimationFrame(() => resolve());
      };
      video.addEventListener('seeked', onSeeked);
      video.currentTime = time;
    });
  }

  /**
   * Compare two frames pixel-by-pixel and return a difference score (0-1)
   */
  _compareFrames(frame1, frame2) {
    const data1 = frame1.data;
    const data2 = frame2.data;
    const len = data1.length;
    let totalDiff = 0;
    const numPixels = len / 4;

    // Sample every 4th pixel for performance
    for (let i = 0; i < len; i += 16) {
      const r = Math.abs(data1[i] - data2[i]);
      const g = Math.abs(data1[i + 1] - data2[i + 1]);
      const b = Math.abs(data1[i + 2] - data2[i + 2]);
      totalDiff += (r + g + b) / (3 * 255);
    }

    return totalDiff / (numPixels / 4);
  }

  /**
   * Convert boundary timestamps to scene segments
   */
  _boundariesToScenes(boundaries, duration) {
    const scenes = [];
    let prevTime = 0;

    for (let i = 0; i < boundaries.length; i++) {
      scenes.push({
        id: Utils.uid(),
        start: prevTime,
        end: boundaries[i].time,
        duration: boundaries[i].time - prevTime,
        confidence: boundaries[i].confidence,
        type: 'scene'
      });
      prevTime = boundaries[i].time;
    }

    // Last scene
    if (prevTime < duration) {
      scenes.push({
        id: Utils.uid(),
        start: prevTime,
        end: duration,
        duration: duration - prevTime,
        type: 'scene'
      });
    }

    return scenes;
  }
}
