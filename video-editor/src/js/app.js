/**
 * AutoCut — Main Application Controller
 * Wires together all modules: upload, preview, auto-edit, timeline, and export.
 */

(function () {
  'use strict';

  // ---- State ----
  const state = {
    file: null,
    videoUrl: null,
    isPlaying: false,
    isProcessing: false,
    editResult: null,
    selectedPreset: 'podcast',
    selectedTransition: 'cut',
    exportFormat: 'mp4',
    exportQuality: 'medium'
  };

  // ---- Modules ----
  const autoEditor = new AutoEditor();
  const timeline = new TimelineManager();
  const exporter = new VideoExporter();

  // ---- DOM Elements ----
  const $ = (id) => document.getElementById(id);

  const els = {
    dropZone: $('dropZone'),
    previewArea: $('previewArea'),
    timelineArea: $('timelineArea'),
    fileInput: $('fileInput'),
    btnBrowse: $('btnBrowse'),
    videoPlayer: $('videoPlayer'),
    videoOverlay: $('videoOverlay'),
    btnPlayPause: $('btnPlayPause'),
    btnTransportPlay: $('btnTransportPlay'),
    transportPlayIcon: $('transportPlayIcon'),
    currentTime: $('currentTime'),
    totalTime: $('totalTime'),
    btnSkipBack: $('btnSkipBack'),
    btnSkipForward: $('btnSkipForward'),
    btnFullscreen: $('btnFullscreen'),
    btnAutoEdit: $('btnAutoEdit'),
    btnExport: $('btnExport'),
    projectName: $('projectName'),
    // Panels
    presetGrid: $('presetGrid'),
    transitionOptions: $('transitionOptions'),
    transitionDurationRow: $('transitionDurationRow'),
    // Sliders
    silenceThreshold: $('silenceThreshold'),
    silenceThresholdVal: $('silenceThresholdVal'),
    silenceDuration: $('silenceDuration'),
    silenceDurationVal: $('silenceDurationVal'),
    silencePadding: $('silencePadding'),
    silencePaddingVal: $('silencePaddingVal'),
    sceneSensitivity: $('sceneSensitivity'),
    sceneSensitivityVal: $('sceneSensitivityVal'),
    transitionDuration: $('transitionDuration'),
    transitionDurationVal: $('transitionDurationVal'),
    speedUpSilence: $('speedUpSilence'),
    silenceSpeed: $('silenceSpeed'),
    silenceSpeedVal: $('silenceSpeedVal'),
    // Timeline
    timelineContainer: $('timelineContainer'),
    timelineRuler: $('timelineRuler'),
    timelinePlayhead: $('timelinePlayhead'),
    videoTrack: $('videoTrack'),
    audioTrack: $('audioTrack'),
    waveformTrack: $('waveformTrack'),
    waveformCanvas: $('waveformCanvas'),
    timelineZoom: $('timelineZoom'),
    btnZoomIn: $('btnZoomIn'),
    btnZoomOut: $('btnZoomOut'),
    btnFitTimeline: $('btnFitTimeline'),
    // Inspector
    inspectorEmpty: $('inspectorEmpty'),
    inspectorDetails: $('inspectorDetails'),
    clipIn: $('clipIn'),
    clipOut: $('clipOut'),
    clipDuration: $('clipDuration'),
    clipType: $('clipType'),
    clipSpeed: $('clipSpeed'),
    clipSpeedVal: $('clipSpeedVal'),
    clipVolume: $('clipVolume'),
    clipVolumeVal: $('clipVolumeVal'),
    btnSplitClip: $('btnSplitClip'),
    btnDeleteClip: $('btnDeleteClip'),
    // Stats
    statOriginal: $('statOriginal'),
    statEdited: $('statEdited'),
    statCuts: $('statCuts'),
    statRemoved: $('statRemoved'),
    // Modals
    modalOverlay: $('modalOverlay'),
    modalTitle: $('modalTitle'),
    progressBar: $('progressBar'),
    progressText: $('progressText'),
    progressDetail: $('progressDetail'),
    btnCancelProcess: $('btnCancelProcess'),
    exportModal: $('exportModal'),
    btnCloseExport: $('btnCloseExport'),
    btnCancelExport: $('btnCancelExport'),
    btnStartExport: $('btnStartExport'),
    exportProgress: $('exportProgress'),
    exportProgressBar: $('exportProgressBar'),
    exportProgressText: $('exportProgressText')
  };

  // ---- Initialize ----
  function init() {
    setupDragDrop();
    setupFileInput();
    setupVideoPlayer();
    setupControls();
    setupPresets();
    setupTimeline();
    setupExport();
    setupKeyboardShortcuts();
  }

  // ---- Drag & Drop ----
  function setupDragDrop() {
    const dz = els.dropZone;

    ['dragenter', 'dragover'].forEach(evt => {
      dz.addEventListener(evt, (e) => {
        e.preventDefault();
        e.stopPropagation();
        dz.classList.add('drag-over');
      });
    });

    ['dragleave', 'drop'].forEach(evt => {
      dz.addEventListener(evt, (e) => {
        e.preventDefault();
        e.stopPropagation();
        dz.classList.remove('drag-over');
      });
    });

    dz.addEventListener('drop', (e) => {
      const files = e.dataTransfer.files;
      if (files.length > 0 && files[0].type.startsWith('video/')) {
        loadVideo(files[0]);
      } else {
        Utils.showToast('Please drop a video file (MP4, MOV, WebM)', 'warning');
      }
    });

    dz.addEventListener('click', () => els.fileInput.click());
  }

  // ---- File Input ----
  function setupFileInput() {
    els.btnBrowse.addEventListener('click', (e) => {
      e.stopPropagation();
      els.fileInput.click();
    });

    els.fileInput.addEventListener('change', (e) => {
      if (e.target.files.length > 0) {
        loadVideo(e.target.files[0]);
      }
    });
  }

  // ---- Load Video ----
  function loadVideo(file) {
    state.file = file;

    // Revoke previous URL
    if (state.videoUrl) URL.revokeObjectURL(state.videoUrl);

    state.videoUrl = URL.createObjectURL(file);
    els.videoPlayer.src = state.videoUrl;

    // Update project name
    const name = file.name.replace(/\.[^/.]+$/, '');
    els.projectName.textContent = name;

    // Show preview, hide drop zone
    els.dropZone.style.display = 'none';
    els.previewArea.style.display = 'flex';

    els.videoPlayer.addEventListener('loadedmetadata', () => {
      els.totalTime.textContent = Utils.formatTime(els.videoPlayer.duration);
      Utils.showToast(`Loaded: ${file.name} (${Utils.formatTimeShort(els.videoPlayer.duration)})`, 'success');
    }, { once: true });
  }

  // ---- Video Player Controls ----
  function setupVideoPlayer() {
    const video = els.videoPlayer;

    // Play/Pause
    const togglePlay = () => {
      if (video.paused) {
        video.play();
      } else {
        video.pause();
      }
    };

    els.btnPlayPause.addEventListener('click', (e) => {
      e.stopPropagation();
      togglePlay();
    });
    els.btnTransportPlay.addEventListener('click', togglePlay);
    els.videoOverlay.addEventListener('click', togglePlay);

    video.addEventListener('play', () => {
      state.isPlaying = true;
      els.videoOverlay.classList.add('playing');
      els.transportPlayIcon.innerHTML = '<rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/>';
    });

    video.addEventListener('pause', () => {
      state.isPlaying = false;
      els.videoOverlay.classList.remove('playing');
      els.transportPlayIcon.innerHTML = '<polygon points="6,3 20,12 6,21"/>';
    });

    // Time update
    video.addEventListener('timeupdate', () => {
      els.currentTime.textContent = Utils.formatTime(video.currentTime);
      timeline.updatePlayhead(video.currentTime);
    });

    // Skip buttons
    els.btnSkipBack.addEventListener('click', () => {
      video.currentTime = Math.max(0, video.currentTime - 5);
    });
    els.btnSkipForward.addEventListener('click', () => {
      video.currentTime = Math.min(video.duration, video.currentTime + 5);
    });

    // Fullscreen
    els.btnFullscreen.addEventListener('click', () => {
      const container = els.previewArea.querySelector('.video-container');
      if (container.requestFullscreen) container.requestFullscreen();
      else if (container.webkitRequestFullscreen) container.webkitRequestFullscreen();
    });
  }

  // ---- Control Panel ----
  function setupControls() {
    // Slider bindings
    const bindSlider = (slider, display, formatter, settingKey) => {
      slider.addEventListener('input', () => {
        display.textContent = formatter(slider.value);
        autoEditor.updateSettings({ [settingKey]: parseFloat(slider.value) });
      });
    };

    bindSlider(els.silenceThreshold, els.silenceThresholdVal, v => `${v} dB`, 'silenceThreshold');
    bindSlider(els.silenceDuration, els.silenceDurationVal, v => `${v}s`, 'silenceMinDuration');
    bindSlider(els.silencePadding, els.silencePaddingVal, v => `${v}s`, 'silencePadding');
    bindSlider(els.sceneSensitivity, els.sceneSensitivityVal, v => `${v}%`, 'sceneSensitivity');
    bindSlider(els.transitionDuration, els.transitionDurationVal, v => `${v}s`, 'transitionDuration');
    bindSlider(els.silenceSpeed, els.silenceSpeedVal, v => `${v}x`, 'silenceSpeed');

    // Speed up silence toggle
    els.speedUpSilence.addEventListener('change', () => {
      autoEditor.updateSettings({ speedUpSilence: els.speedUpSilence.checked });
    });

    // Transition type
    els.transitionOptions.addEventListener('click', (e) => {
      const btn = e.target.closest('.transition-btn');
      if (!btn) return;

      els.transitionOptions.querySelectorAll('.transition-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');

      const type = btn.dataset.transition;
      state.selectedTransition = type;
      autoEditor.updateSettings({ transitionType: type });

      // Show/hide transition duration
      els.transitionDurationRow.style.display = type === 'cut' ? 'none' : 'flex';
    });

    // Auto Edit button
    els.btnAutoEdit.addEventListener('click', runAutoEdit);
  }

  // ---- Presets ----
  function setupPresets() {
    els.presetGrid.addEventListener('click', (e) => {
      const card = e.target.closest('.preset-card');
      if (!card) return;

      els.presetGrid.querySelectorAll('.preset-card').forEach(c => c.classList.remove('active'));
      card.classList.add('active');

      const preset = card.dataset.preset;
      state.selectedPreset = preset;
      autoEditor.applyPreset(preset);
      syncControlsFromSettings();
    });
  }

  /**
   * Sync UI controls to match autoEditor.settings
   */
  function syncControlsFromSettings() {
    const s = autoEditor.settings;
    els.silenceThreshold.value = s.silenceThreshold;
    els.silenceThresholdVal.textContent = `${s.silenceThreshold} dB`;
    els.silenceDuration.value = s.silenceMinDuration;
    els.silenceDurationVal.textContent = `${s.silenceMinDuration}s`;
    els.silencePadding.value = s.silencePadding;
    els.silencePaddingVal.textContent = `${s.silencePadding}s`;
    els.sceneSensitivity.value = s.sceneSensitivity;
    els.sceneSensitivityVal.textContent = `${s.sceneSensitivity}%`;
    els.speedUpSilence.checked = s.speedUpSilence;
    els.silenceSpeed.value = s.silenceSpeed;
    els.silenceSpeedVal.textContent = `${s.silenceSpeed}x`;

    if (s.transitionDuration) {
      els.transitionDuration.value = s.transitionDuration;
      els.transitionDurationVal.textContent = `${s.transitionDuration}s`;
    }

    // Update transition buttons
    els.transitionOptions.querySelectorAll('.transition-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.transition === s.transitionType);
    });
    els.transitionDurationRow.style.display = s.transitionType === 'cut' ? 'none' : 'flex';
  }

  // ---- Auto Edit ----
  async function runAutoEdit() {
    if (!state.file) {
      Utils.showToast('Load a video first', 'warning');
      return;
    }

    if (state.isProcessing) return;
    state.isProcessing = true;

    showModal('Analyzing Video', 'Starting analysis...');

    try {
      const result = await autoEditor.autoEdit(
        state.file,
        els.videoPlayer,
        (pct, msg) => updateProgress(pct, msg)
      );

      state.editResult = result;

      // Show timeline
      els.timelineArea.style.display = 'flex';

      // Load timeline
      timeline.load(result.editDecisions, result.originalDuration, autoEditor.audioAnalyzer);
      timeline.fitToView();

      // Update stats
      updateStats(result);

      hideModal();
      Utils.showToast(
        `Auto-edit complete! Removed ${Utils.formatTimeShort(result.originalDuration - result.editedDuration)} of silence (${result.totalCuts} cuts)`,
        'success',
        5000
      );
    } catch (err) {
      hideModal();
      Utils.showToast(`Error: ${err.message}`, 'error');
      console.error('Auto-edit error:', err);
    } finally {
      state.isProcessing = false;
    }
  }

  // ---- Timeline ----
  function setupTimeline() {
    timeline.init({
      container: els.timelineContainer,
      videoTrack: els.videoTrack,
      audioTrack: els.audioTrack,
      waveformCanvas: els.waveformCanvas,
      ruler: els.timelineRuler,
      playhead: els.timelinePlayhead
    });

    // Clip selection callback
    timeline.onClipSelect = (decision) => {
      if (decision) {
        els.inspectorEmpty.style.display = 'none';
        els.inspectorDetails.style.display = 'block';
        els.clipIn.textContent = Utils.formatTime(decision.start);
        els.clipOut.textContent = Utils.formatTime(decision.end);
        els.clipDuration.textContent = Utils.formatTime(decision.duration);
        els.clipType.textContent = decision.action.charAt(0).toUpperCase() + decision.action.slice(1);
        els.clipSpeed.value = decision.speed || 1;
        els.clipSpeedVal.textContent = `${decision.speed || 1}x`;
      } else {
        els.inspectorEmpty.style.display = 'flex';
        els.inspectorDetails.style.display = 'none';
      }
    };

    // Clip action callback
    timeline.onClipAction = (action, id, extra) => {
      if (action === 'toggle') {
        autoEditor.toggleDecision(id);
        timeline.render();
        updateStats(state.editResult);
      } else if (action === 'split') {
        autoEditor.splitDecision(id, extra);
        timeline.load(autoEditor.editDecisions, autoEditor.originalDuration, autoEditor.audioAnalyzer);
        updateStats(state.editResult);
      } else if (action === 'delete') {
        autoEditor.deleteDecision(id);
        timeline.render();
        timeline.deselectAll();
        updateStats(state.editResult);
      }
    };

    // Seek callback
    timeline.onSeek = (time) => {
      els.videoPlayer.currentTime = time;
    };

    // Zoom controls
    els.timelineZoom.addEventListener('input', () => {
      timeline.setZoom(parseFloat(els.timelineZoom.value));
    });
    els.btnZoomIn.addEventListener('click', () => {
      const newZoom = Math.min(timeline.zoom * 1.3, 500);
      timeline.setZoom(newZoom);
      els.timelineZoom.value = newZoom;
    });
    els.btnZoomOut.addEventListener('click', () => {
      const newZoom = Math.max(timeline.zoom / 1.3, 5);
      timeline.setZoom(newZoom);
      els.timelineZoom.value = newZoom;
    });
    els.btnFitTimeline.addEventListener('click', () => {
      timeline.fitToView();
      els.timelineZoom.value = timeline.zoom;
    });

    // Timeline tool buttons
    document.querySelectorAll('.timeline-tool').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.timeline-tool').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        timeline.setTool(btn.dataset.tool);
      });
    });

    // Inspector actions
    els.btnSplitClip.addEventListener('click', () => {
      if (timeline.selectedClipId) {
        const decision = autoEditor.editDecisions.find(d => d.id === timeline.selectedClipId);
        if (decision) {
          const midpoint = (decision.start + decision.end) / 2;
          autoEditor.splitDecision(timeline.selectedClipId, midpoint);
          timeline.load(autoEditor.editDecisions, autoEditor.originalDuration, autoEditor.audioAnalyzer);
          updateStats(state.editResult);
        }
      }
    });

    els.btnDeleteClip.addEventListener('click', () => {
      if (timeline.selectedClipId) {
        autoEditor.deleteDecision(timeline.selectedClipId);
        timeline.render();
        timeline.deselectAll();
        updateStats(state.editResult);
      }
    });

    // Clip speed/volume sliders
    els.clipSpeed.addEventListener('input', () => {
      els.clipSpeedVal.textContent = `${els.clipSpeed.value}x`;
      if (timeline.selectedClipId) {
        const decision = autoEditor.editDecisions.find(d => d.id === timeline.selectedClipId);
        if (decision) {
          decision.speed = parseFloat(els.clipSpeed.value);
          autoEditor.editedDuration = autoEditor._calculateEditedDuration();
          updateStats(state.editResult);
        }
      }
    });

    els.clipVolume.addEventListener('input', () => {
      els.clipVolumeVal.textContent = `${els.clipVolume.value}%`;
    });
  }

  // ---- Export ----
  function setupExport() {
    els.btnExport.addEventListener('click', () => {
      if (!state.editResult) {
        Utils.showToast('Run auto-edit first before exporting', 'warning');
        return;
      }
      els.exportModal.style.display = 'flex';
    });

    els.btnCloseExport.addEventListener('click', () => {
      els.exportModal.style.display = 'none';
    });

    els.btnCancelExport.addEventListener('click', () => {
      if (exporter.isExporting) {
        exporter.cancel();
      }
      els.exportModal.style.display = 'none';
    });

    // Format selection
    els.exportModal.querySelectorAll('[data-format]').forEach(btn => {
      btn.addEventListener('click', () => {
        els.exportModal.querySelectorAll('[data-format]').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        state.exportFormat = btn.dataset.format;
      });
    });

    // Quality selection
    els.exportModal.querySelectorAll('[data-quality]').forEach(btn => {
      btn.addEventListener('click', () => {
        els.exportModal.querySelectorAll('[data-quality]').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        state.exportQuality = btn.dataset.quality;
      });
    });

    // Start export
    els.btnStartExport.addEventListener('click', async () => {
      if (exporter.isExporting) return;

      els.exportProgress.style.display = 'block';
      els.btnStartExport.disabled = true;
      els.btnStartExport.textContent = 'Exporting...';

      try {
        const blob = await exporter.exportVideo(
          els.videoPlayer,
          autoEditor.editDecisions,
          { format: state.exportFormat, quality: state.exportQuality },
          (pct, msg) => {
            els.exportProgressBar.style.width = `${pct}%`;
            els.exportProgressText.textContent = msg;
          }
        );

        const ext = state.exportFormat === 'mp4' ? 'mp4' : 'webm';
        const name = els.projectName.textContent || 'autocut-export';
        Utils.downloadBlob(blob, `${name}-edited.${ext}`);
        Utils.showToast('Export complete! File downloaded.', 'success');

        els.exportModal.style.display = 'none';
      } catch (err) {
        if (err.message !== 'Export cancelled') {
          Utils.showToast(`Export failed: ${err.message}`, 'error');

          // Offer EDL fallback
          const edlBlob = exporter.exportEDL(autoEditor.editDecisions, els.projectName.textContent);
          Utils.downloadBlob(edlBlob, `${els.projectName.textContent}-edit-list.edl`);
          Utils.showToast('Exported EDL file as fallback (importable in Premiere, Resolve, etc.)', 'info', 5000);
        }
      } finally {
        els.exportProgress.style.display = 'none';
        els.btnStartExport.disabled = false;
        els.btnStartExport.textContent = 'Export';
      }
    });
  }

  // ---- Keyboard Shortcuts ----
  function setupKeyboardShortcuts() {
    document.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;

      // Space: play/pause
      if (e.key === ' ') {
        e.preventDefault();
        if (els.videoPlayer.src) {
          if (els.videoPlayer.paused) els.videoPlayer.play();
          else els.videoPlayer.pause();
        }
      }

      // J/K/L: shuttle controls
      if (e.key === 'j') {
        els.videoPlayer.currentTime = Math.max(0, els.videoPlayer.currentTime - 5);
      }
      if (e.key === 'l') {
        els.videoPlayer.currentTime = Math.min(els.videoPlayer.duration, els.videoPlayer.currentTime + 5);
      }
      if (e.key === 'k') {
        els.videoPlayer.pause();
      }

      // Home/End
      if (e.key === 'Home') {
        els.videoPlayer.currentTime = 0;
      }
      if (e.key === 'End') {
        els.videoPlayer.currentTime = els.videoPlayer.duration;
      }

      // Arrow keys: frame stepping
      if (e.key === 'ArrowLeft') {
        els.videoPlayer.currentTime = Math.max(0, els.videoPlayer.currentTime - (1 / 30));
      }
      if (e.key === 'ArrowRight') {
        els.videoPlayer.currentTime = Math.min(els.videoPlayer.duration, els.videoPlayer.currentTime + (1 / 30));
      }
    });
  }

  // ---- Stats ----
  function updateStats(result) {
    if (!result) return;
    const edited = autoEditor._calculateEditedDuration();
    const removed = result.originalDuration - edited;
    const cuts = autoEditor.editDecisions.filter(d => d.action === 'remove' || d.action === 'speed').length;

    els.statOriginal.textContent = Utils.formatTimeShort(result.originalDuration);
    els.statEdited.textContent = Utils.formatTimeShort(edited);
    els.statCuts.textContent = cuts;
    els.statRemoved.textContent = Utils.formatTimeShort(Math.max(0, removed));
  }

  // ---- Modal Helpers ----
  function showModal(title, text) {
    els.modalTitle.textContent = title;
    els.progressText.textContent = text;
    els.progressBar.style.width = '0%';
    els.progressDetail.textContent = '';
    els.modalOverlay.style.display = 'flex';
  }

  function updateProgress(pct, msg) {
    els.progressBar.style.width = `${Math.round(pct)}%`;
    els.progressText.textContent = msg;
  }

  function hideModal() {
    els.modalOverlay.style.display = 'none';
  }

  // ---- Boot ----
  document.addEventListener('DOMContentLoaded', init);
})();
