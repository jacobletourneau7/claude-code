/**
 * AutoCut — Timeline Manager
 * Manages the interactive timeline visualization with clips, waveform, and playhead.
 */

class TimelineManager {
  constructor() {
    this.container = null;
    this.videoTrack = null;
    this.audioTrack = null;
    this.waveformCanvas = null;
    this.ruler = null;
    this.playhead = null;

    this.duration = 0;
    this.zoom = 50; // pixels per second
    this.scrollOffset = 0;
    this.selectedClipId = null;
    this.activeTool = 'select'; // 'select', 'razor', 'slip'

    this.editDecisions = [];
    this.audioAnalyzer = null;
    this.onClipSelect = null;
    this.onClipAction = null;
    this.onSeek = null;
  }

  /**
   * Initialize the timeline with DOM elements
   */
  init(elements) {
    this.container = elements.container;
    this.videoTrack = elements.videoTrack;
    this.audioTrack = elements.audioTrack;
    this.waveformCanvas = elements.waveformCanvas;
    this.ruler = elements.ruler;
    this.playhead = elements.playhead;

    this._setupInteractions();
  }

  /**
   * Load edit decisions into the timeline
   */
  load(editDecisions, duration, audioAnalyzer) {
    this.editDecisions = editDecisions;
    this.duration = duration;
    this.audioAnalyzer = audioAnalyzer;
    this.render();
  }

  /**
   * Set zoom level (pixels per second)
   */
  setZoom(zoom) {
    this.zoom = Utils.clamp(zoom, 5, 500);
    this.render();
  }

  /**
   * Fit timeline to container width
   */
  fitToView() {
    if (this.duration > 0 && this.container) {
      const containerWidth = this.container.clientWidth - 80; // subtract track label
      this.zoom = containerWidth / this.duration;
      this.render();
    }
  }

  /**
   * Set the active tool
   */
  setTool(tool) {
    this.activeTool = tool;
    if (this.container) {
      this.container.style.cursor =
        tool === 'razor' ? 'crosshair' :
        tool === 'slip' ? 'ew-resize' : 'default';
    }
  }

  /**
   * Update playhead position
   */
  updatePlayhead(currentTime) {
    if (this.playhead) {
      const x = 80 + currentTime * this.zoom; // 80 = track label width
      this.playhead.style.left = `${x}px`;
    }
  }

  /**
   * Full render of timeline
   */
  render() {
    this._renderRuler();
    this._renderClips();
    this._renderWaveform();
    this._updateContainerWidth();
  }

  /**
   * Render the time ruler
   */
  _renderRuler() {
    if (!this.ruler) return;
    this.ruler.innerHTML = '';

    const totalWidth = this.duration * this.zoom;
    this.ruler.style.width = `${totalWidth + 80}px`;

    // Determine interval based on zoom
    let interval;
    if (this.zoom > 100) interval = 1;
    else if (this.zoom > 40) interval = 5;
    else if (this.zoom > 15) interval = 10;
    else if (this.zoom > 5) interval = 30;
    else interval = 60;

    for (let t = 0; t <= this.duration; t += interval) {
      const mark = document.createElement('div');
      mark.className = 'ruler-mark major';
      mark.style.left = `${80 + t * this.zoom}px`;

      const label = document.createElement('span');
      label.textContent = Utils.formatTime(t);
      mark.appendChild(label);
      this.ruler.appendChild(mark);

      // Minor marks
      if (interval >= 5) {
        const minorInterval = interval / 5;
        for (let mt = t + minorInterval; mt < t + interval && mt <= this.duration; mt += minorInterval) {
          const minor = document.createElement('div');
          minor.className = 'ruler-mark';
          minor.style.left = `${80 + mt * this.zoom}px`;
          this.ruler.appendChild(minor);
        }
      }
    }
  }

  /**
   * Render video and audio clips
   */
  _renderClips() {
    if (!this.videoTrack || !this.audioTrack) return;

    this.videoTrack.innerHTML = '';
    this.audioTrack.innerHTML = '';

    for (const decision of this.editDecisions) {
      const videoClip = this._createClipElement(decision, 'video');
      const audioClip = this._createClipElement(decision, 'audio');
      this.videoTrack.appendChild(videoClip);
      this.audioTrack.appendChild(audioClip);
    }
  }

  /**
   * Create a clip DOM element
   */
  _createClipElement(decision, track) {
    const clip = document.createElement('div');
    clip.className = `clip clip-${decision.action === 'keep' ? 'keep' : decision.action === 'speed' ? 'silence' : 'remove'}`;
    clip.dataset.id = decision.id;
    clip.dataset.track = track;

    const left = decision.start * this.zoom;
    const width = Math.max(decision.duration * this.zoom, 2);

    clip.style.left = `${left}px`;
    clip.style.width = `${width}px`;

    if (decision.id === this.selectedClipId) {
      clip.classList.add('selected');
    }

    // Label for wider clips
    if (width > 40) {
      const label = document.createElement('div');
      label.className = 'clip-label';
      if (decision.action === 'keep') {
        label.textContent = Utils.formatTimeShort(decision.duration);
      } else if (decision.action === 'speed') {
        label.textContent = `${decision.speed}x`;
      } else {
        label.textContent = 'cut';
      }
      clip.appendChild(label);
    }

    // Click handler
    clip.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.activeTool === 'select') {
        this._selectClip(decision.id);
      } else if (this.activeTool === 'razor') {
        const rect = clip.getBoundingClientRect();
        const clickX = e.clientX - rect.left;
        const timeOffset = clickX / this.zoom;
        const splitTime = decision.start + timeOffset;
        if (this.onClipAction) {
          this.onClipAction('split', decision.id, splitTime);
        }
      }
    });

    // Double-click to toggle
    clip.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      if (this.onClipAction) {
        this.onClipAction('toggle', decision.id);
      }
    });

    return clip;
  }

  /**
   * Render waveform visualization
   */
  _renderWaveform() {
    if (!this.waveformCanvas || !this.audioAnalyzer) return;

    const totalWidth = this.duration * this.zoom;
    this.waveformCanvas.style.width = `${totalWidth}px`;

    this.audioAnalyzer.drawWaveform(this.waveformCanvas, {
      color: '#8B5CF6',
      silenceColor: '#F59E0B'
    });
  }

  /**
   * Update container widths for scrolling
   */
  _updateContainerWidth() {
    const totalWidth = this.duration * this.zoom + 80;
    if (this.videoTrack) this.videoTrack.style.width = `${totalWidth - 80}px`;
    if (this.audioTrack) this.audioTrack.style.width = `${totalWidth - 80}px`;
  }

  /**
   * Select a clip
   */
  _selectClip(id) {
    this.selectedClipId = id;

    // Update visual selection
    document.querySelectorAll('.clip.selected').forEach(el => el.classList.remove('selected'));
    document.querySelectorAll(`.clip[data-id="${id}"]`).forEach(el => el.classList.add('selected'));

    if (this.onClipSelect) {
      const decision = this.editDecisions.find(d => d.id === id);
      this.onClipSelect(decision);
    }
  }

  /**
   * Deselect all clips
   */
  deselectAll() {
    this.selectedClipId = null;
    document.querySelectorAll('.clip.selected').forEach(el => el.classList.remove('selected'));
    if (this.onClipSelect) this.onClipSelect(null);
  }

  /**
   * Set up mouse/keyboard interactions
   */
  _setupInteractions() {
    if (!this.container) return;

    // Click on empty area to seek
    this.container.addEventListener('click', (e) => {
      if (e.target === this.container || e.target.classList.contains('track-clips')) {
        const rect = this.container.getBoundingClientRect();
        const x = e.clientX - rect.left + this.container.scrollLeft - 80;
        const time = Utils.clamp(x / this.zoom, 0, this.duration);
        if (this.onSeek) this.onSeek(time);
        this.deselectAll();
      }
    });

    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;

      switch (e.key) {
        case 'v':
        case 'V':
          this.setTool('select');
          this._updateToolButtons();
          break;
        case 'c':
        case 'C':
          this.setTool('razor');
          this._updateToolButtons();
          break;
        case 's':
        case 'S':
          if (!e.ctrlKey && !e.metaKey) {
            this.setTool('slip');
            this._updateToolButtons();
          }
          break;
        case 'Delete':
        case 'Backspace':
          if (this.selectedClipId && this.onClipAction) {
            this.onClipAction('delete', this.selectedClipId);
          }
          break;
      }
    });
  }

  /**
   * Update toolbar button states
   */
  _updateToolButtons() {
    document.querySelectorAll('.timeline-tool').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.tool === this.activeTool);
    });
  }
}
