/**
 * AutoCut — Auto Editor Engine
 * Combines audio analysis and scene detection to generate professional edit decisions.
 */

class AutoEditor {
  constructor() {
    this.audioAnalyzer = new AudioAnalyzer();
    this.sceneDetector = new SceneDetector();
    this.editDecisions = [];
    this.originalDuration = 0;
    this.editedDuration = 0;
    this.settings = {
      silenceThreshold: -40,
      silenceMinDuration: 0.8,
      silencePadding: 0.1,
      sceneSensitivity: 50,
      transitionType: 'cut',
      transitionDuration: 0.5,
      speedUpSilence: true,
      silenceSpeed: 3,
      preset: 'podcast'
    };
  }

  /**
   * Apply a preset configuration
   */
  applyPreset(preset) {
    const presets = {
      podcast: {
        silenceThreshold: -40,
        silenceMinDuration: 0.6,
        silencePadding: 0.08,
        sceneSensitivity: 30,
        transitionType: 'cut',
        speedUpSilence: false,
        silenceSpeed: 3
      },
      vlog: {
        silenceThreshold: -35,
        silenceMinDuration: 1.0,
        silencePadding: 0.15,
        sceneSensitivity: 50,
        transitionType: 'crossfade',
        transitionDuration: 0.3,
        speedUpSilence: true,
        silenceSpeed: 2
      },
      tutorial: {
        silenceThreshold: -42,
        silenceMinDuration: 1.5,
        silencePadding: 0.2,
        sceneSensitivity: 40,
        transitionType: 'cut',
        speedUpSilence: true,
        silenceSpeed: 4
      },
      custom: {} // user controls everything
    };

    if (presets[preset]) {
      Object.assign(this.settings, presets[preset]);
      this.settings.preset = preset;
    }
  }

  /**
   * Run the full auto-edit pipeline
   */
  async autoEdit(file, video, onProgress) {
    const totalSteps = 4;
    let currentStep = 0;

    const stepProgress = (pct, msg) => {
      const overall = ((currentStep + pct / 100) / totalSteps) * 100;
      if (onProgress) onProgress(overall, msg);
    };

    // Step 1: Audio Analysis
    currentStep = 0;
    stepProgress(0, 'Extracting audio...');
    await this.audioAnalyzer.extractAudio(file, (pct, msg) => stepProgress(pct, msg));
    this.originalDuration = this.audioAnalyzer.duration;

    // Step 2: Silence Detection
    currentStep = 1;
    stepProgress(0, 'Detecting silence...');
    const silenceRegions = this.audioAnalyzer.detectSilence(
      this.settings.silenceThreshold,
      this.settings.silenceMinDuration,
      this.settings.silencePadding
    );
    stepProgress(100, `Found ${silenceRegions.length} silent regions`);

    // Step 3: Scene Detection
    currentStep = 2;
    stepProgress(0, 'Detecting scenes...');
    const scenes = await this.sceneDetector.detectScenes(
      video,
      this.settings.sceneSensitivity,
      (pct, msg) => stepProgress(pct, msg)
    );
    stepProgress(100, `Found ${scenes.length} scenes`);

    // Step 4: Generate Edit Decisions
    currentStep = 3;
    stepProgress(0, 'Generating edit decisions...');
    this.editDecisions = this._generateEditDecisions(silenceRegions, scenes);
    stepProgress(100, 'Edit complete!');

    // Calculate edited duration
    this.editedDuration = this._calculateEditedDuration();

    return {
      editDecisions: this.editDecisions,
      silenceRegions,
      scenes,
      originalDuration: this.originalDuration,
      editedDuration: this.editedDuration,
      waveformData: this.audioAnalyzer.waveformData,
      totalCuts: this.editDecisions.filter(d => d.action === 'remove' || d.action === 'speed').length
    };
  }

  /**
   * Generate edit decisions from analysis
   * Returns array of segments with actions: 'keep', 'remove', 'speed'
   */
  _generateEditDecisions(silenceRegions, scenes) {
    const decisions = [];
    const duration = this.originalDuration;

    // Create a timeline map: mark all silent regions
    const silenceMap = new Map();
    for (const region of silenceRegions) {
      silenceMap.set(region.start, region);
    }

    // Sort silence regions
    const sortedSilence = [...silenceRegions].sort((a, b) => a.start - b.start);

    // Build segments between silences
    let cursor = 0;

    for (const silence of sortedSilence) {
      // Keep region before silence
      if (silence.start > cursor) {
        decisions.push({
          id: Utils.uid(),
          start: cursor,
          end: silence.start,
          duration: silence.start - cursor,
          action: 'keep',
          speed: 1,
          type: 'content'
        });
      }

      // Handle silence: remove or speed up
      if (this.settings.speedUpSilence && silence.duration > 0.3) {
        decisions.push({
          id: Utils.uid(),
          start: silence.start,
          end: silence.end,
          duration: silence.duration,
          action: 'speed',
          speed: this.settings.silenceSpeed,
          type: 'silence'
        });
      } else {
        decisions.push({
          id: Utils.uid(),
          start: silence.start,
          end: silence.end,
          duration: silence.duration,
          action: 'remove',
          speed: 1,
          type: 'silence'
        });
      }

      cursor = silence.end;
    }

    // Keep remaining content
    if (cursor < duration) {
      decisions.push({
        id: Utils.uid(),
        start: cursor,
        end: duration,
        duration: duration - cursor,
        action: 'keep',
        speed: 1,
        type: 'content'
      });
    }

    // Apply scene boundaries as metadata
    for (const decision of decisions) {
      for (const scene of scenes) {
        if (decision.start >= scene.start && decision.start < scene.end) {
          decision.sceneId = scene.id;
          break;
        }
      }
    }

    return decisions;
  }

  /**
   * Calculate the total edited duration considering speed changes and removals
   */
  _calculateEditedDuration() {
    let total = 0;
    for (const decision of this.editDecisions) {
      if (decision.action === 'keep') {
        total += decision.duration / decision.speed;
      } else if (decision.action === 'speed') {
        total += decision.duration / decision.speed;
      }
      // 'remove' segments are excluded
    }
    return total;
  }

  /**
   * Toggle a decision between keep and remove
   */
  toggleDecision(id) {
    const decision = this.editDecisions.find(d => d.id === id);
    if (decision) {
      if (decision.action === 'keep') {
        decision.action = 'remove';
      } else if (decision.action === 'remove') {
        decision.action = 'keep';
      } else if (decision.action === 'speed') {
        decision.action = 'remove';
      }
      this.editedDuration = this._calculateEditedDuration();
    }
    return decision;
  }

  /**
   * Split a decision at a specific time
   */
  splitDecision(id, splitTime) {
    const idx = this.editDecisions.findIndex(d => d.id === id);
    if (idx === -1) return null;

    const original = this.editDecisions[idx];
    if (splitTime <= original.start || splitTime >= original.end) return null;

    const left = {
      ...original,
      id: Utils.uid(),
      end: splitTime,
      duration: splitTime - original.start
    };

    const right = {
      ...original,
      id: Utils.uid(),
      start: splitTime,
      duration: original.end - splitTime
    };

    this.editDecisions.splice(idx, 1, left, right);
    return { left, right };
  }

  /**
   * Delete a decision (mark as remove)
   */
  deleteDecision(id) {
    const decision = this.editDecisions.find(d => d.id === id);
    if (decision) {
      decision.action = 'remove';
      this.editedDuration = this._calculateEditedDuration();
    }
    return decision;
  }

  /**
   * Update settings
   */
  updateSettings(newSettings) {
    Object.assign(this.settings, newSettings);
  }

  /**
   * Get segments that will be kept for export
   */
  getKeptSegments() {
    return this.editDecisions.filter(d => d.action === 'keep' || d.action === 'speed');
  }
}
