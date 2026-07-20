/**
 * SleepEaseTech — App Controller
 * Wires the audio engine, detector, masker/passthrough, visualizer,
 * session logger, and UI together.
 */

(function () {
  'use strict';

  // ---- State ----
  let engine = null;
  let detector = null;
  let profile = null;
  let masker = null;
  let passthrough = null;
  let logger = new SessionLogger();
  let visualizer = null;
  let report = null;
  let wakeLock = null;
  let sessionTimer = null;
  let mode = 'speaker';
  let running = false;
  const debug = Utils.queryParam('debug') === '1';

  // ---- Elements ----
  const el = {
    modeCards: document.querySelectorAll('.mode-card'),
    btnStart: document.getElementById('btnStart'),
    btnStartLabel: document.getElementById('btnStartLabel'),
    statusBadge: document.getElementById('statusBadge'),
    sessionClock: document.getElementById('sessionClock'),
    livePanel: document.getElementById('livePanel'),
    spectrumCanvas: document.getElementById('spectrumCanvas'),
    meterCanvas: document.getElementById('meterCanvas'),
    stripCanvas: document.getElementById('stripCanvas'),
    sensitivitySlider: document.getElementById('sensitivitySlider'),
    ceilingSlider: document.getElementById('ceilingSlider'),
    volumeSlider: document.getElementById('volumeSlider'),
    strengthSlider: document.getElementById('strengthSlider'),
    ceilingRow: document.getElementById('ceilingRow'),
    volumeRow: document.getElementById('volumeRow'),
    strengthRow: document.getElementById('strengthRow'),
    headphoneHint: document.getElementById('headphoneHint'),
    headbandHint: document.getElementById('headbandHint'),
    reportSection: document.getElementById('reportSection'),
    reportContainer: document.getElementById('reportContainer'),
    btnClearHistory: document.getElementById('btnClearHistory'),
    btnDim: document.getElementById('btnDim'),
    dimOverlay: document.getElementById('dimOverlay'),
    backgroundWarning: document.getElementById('backgroundWarning'),
    permissionScreen: document.getElementById('permissionScreen'),
    btnRetryPermission: document.getElementById('btnRetryPermission'),
    debugPanel: document.getElementById('debugPanel'),
    debugScores: document.getElementById('debugScores'),
    btnDebugForceMask: document.getElementById('btnDebugForceMask')
  };

  // ---- Mode selection ----
  el.modeCards.forEach((card) => {
    card.addEventListener('click', () => {
      if (running) return;
      el.modeCards.forEach((c) => c.classList.remove('active'));
      card.classList.add('active');
      mode = card.dataset.mode;
      updateControlVisibility();
    });
  });

  function updateControlVisibility() {
    // Speaker and headband modes both use the masker (ceiling control);
    // headphones mode uses the passthrough (volume + strength)
    el.ceilingRow.style.display = mode !== 'headphones' ? '' : 'none';
    el.volumeRow.style.display = mode === 'headphones' ? '' : 'none';
    el.strengthRow.style.display = mode === 'headphones' ? '' : 'none';
    el.headphoneHint.style.display = mode === 'headphones' && !running ? '' : 'none';
    el.headbandHint.style.display = mode === 'headband' && !running ? '' : 'none';
  }

  // ---- Sensitivity mapping: slider 0..100 → T_on 0.50..0.10 ----
  function sliderToThreshold(value) {
    return Utils.lerp(0.5, 0.1, value / 100);
  }

  // ---- Start / Stop ----
  el.btnStart.addEventListener('click', () => (running ? stop() : start()));
  if (el.btnRetryPermission) el.btnRetryPermission.addEventListener('click', start);

  async function start() {
    el.btnStart.disabled = true;
    try {
      engine = new AudioEngine();
      await engine.start(mode, (chunk) => {
        if (detector) detector.pushSamples(chunk);
      });
    } catch (err) {
      el.btnStart.disabled = false;
      engine = null;
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        el.permissionScreen.style.display = 'flex';
      } else {
        Utils.showToast(err.message || 'Could not start audio', 'error', 6000);
      }
      return;
    }
    el.permissionScreen.style.display = 'none';

    profile = new SnoreProfile(engine.sampleRate, engine.analyser.fftSize);
    detector = new SnoreDetector(engine, {
      tOn: sliderToThreshold(Number(el.sensitivitySlider.value))
    });

    if (mode === 'headphones') {
      passthrough = new Passthrough(engine, profile);
      passthrough.setVolume(Number(el.volumeSlider.value) / 100);
      passthrough.setStrength(Number(el.strengthSlider.value) / 100);
    } else {
      masker = new Masker(engine.ctx, profile, mode === 'headband' ? 'headband' : 'speaker');
      masker.setCeiling(Number(el.ceilingSlider.value) / 100);
    }

    detector.onStateChange = handleStateChange;
    detector.onTick = handleTick;

    // ML model loads in the background; DSP mode covers the meantime
    detector.loadModel().then((ok) => {
      if (!running) return;
      Utils.showToast(
        ok ? 'AI snore recognition active' : 'Offline: running in DSP detection mode',
        ok ? 'success' : 'warning'
      );
    });

    visualizer = new Visualizer(el.spectrumCanvas, el.meterCanvas, el.stripCanvas);
    visualizer.threshold = detector.machine.tOn;
    visualizer.start(engine.sampleRate, engine.analyser.fftSize);

    logger.startSession(mode);
    detector.start();
    await requestWakeLock();

    running = true;
    el.btnStart.disabled = false;
    el.btnStart.classList.add('running');
    el.btnStartLabel.textContent = 'Stop';
    el.livePanel.style.display = '';
    el.reportSection.style.display = 'none';
    el.headphoneHint.style.display = 'none';
    el.headbandHint.style.display = 'none';
    el.modeCards.forEach((c) => c.classList.add('locked'));
    setStatus('listening', 'Listening');

    sessionTimer = setInterval(() => {
      el.sessionClock.textContent = Utils.formatClock((Date.now() - logger.session.start) / 1000);
    }, 1000);

    if (debug) el.debugPanel.style.display = '';
  }

  async function stop() {
    running = false;
    if (sessionTimer) clearInterval(sessionTimer);
    if (detector) detector.stop();
    if (visualizer) visualizer.stop();
    if (masker) {
      masker.disconnect();
      masker = null;
    }
    if (passthrough) {
      passthrough.disconnect();
      passthrough = null;
    }
    if (engine) await engine.stop();
    engine = null;
    detector = null;
    releaseWakeLock();

    const session = logger.endSession();
    el.btnStart.classList.remove('running');
    el.btnStartLabel.textContent = 'Start';
    el.modeCards.forEach((c) => c.classList.remove('locked'));
    setStatus('idle', 'Ready');
    el.sessionClock.textContent = '00:00:00';

    if (session) {
      report = report || new Report(el.reportContainer);
      report.render(session);
      el.reportSection.style.display = '';
    }
    updateControlVisibility();
  }

  // ---- Detection wiring ----
  function handleStateChange(from, to) {
    if (to === 'ACTIVE') {
      logger.onSnoreStart();
      if (masker) masker.engage();
      if (passthrough) passthrough.setSnoreActive(true);
      setStatus('active', mode === 'headphones' ? 'Snoring — cancelling' : 'Snoring — masking');
    } else if (to === 'RELEASE') {
      if (masker) masker.release();
      if (passthrough) passthrough.setSnoreActive(false);
      setStatus('release', 'Fading out');
    } else if (to === 'IDLE' && (from === 'RELEASE' || from === 'ACTIVE')) {
      logger.onSnoreEnd();
      setStatus('listening', 'Listening');
    }
  }

  function handleTick(t) {
    const machine = detector.machine;
    const engaged = machine.engaged;

    // Feedback protection: while our own masking output is audible,
    // freeze fingerprint learning and demand extra confidence to enter
    const maskingAudible = masker ? masker.audible : false;
    detector.setMaskingAudible(maskingAudible);
    profile.frozen = maskingAudible;

    if (t.state === 'ACTIVE' || t.state === 'CANDIDATE') {
      profile.learnSnore(t.spectrum);
      if (passthrough) passthrough.refreshProfile();
    } else if (t.state === 'IDLE') {
      profile.learnAmbient(t.spectrum);
    }

    if (t.state === 'ACTIVE') {
      logger.onTick(t.score, t.lowBandDb);
      if (masker) {
        // Level may only rise on fresh high-confidence detections; only
        // measurements taken while the masker is silent set the target
        if (!maskingAudible) profile.recordSnoreLevel(t.lowBandDb);
        masker.engage(t.score >= machine.tOn + 0.1);
      }
    }

    visualizer.threshold = machine.entryThreshold;
    visualizer.pushTick(t, engaged);

    if (debug) {
      const dsp = detector.dsp;
      el.debugScores.textContent =
        `state=${t.state} fused=${t.score.toFixed(3)} ml=${t.mlScore.toFixed(3)} ` +
        `dsp=${t.dspScore.toFixed(3)} (spec=${t.spectralScore.toFixed(2)} ` +
        `rhythm=${t.rhythmScore.toFixed(2)}) low=${t.lowBandDb.toFixed(1)}dB ` +
        `peakLow=${dsp.lastPeakLowDb.toFixed(1)} ratio=${dsp.lastRatioDb.toFixed(1)} ` +
        `floor=${(dsp.noiseFloorDb === null ? -120 : dsp.noiseFloorDb).toFixed(1)} ` +
        `maskAudible=${maskingAudible}`;
    }
  }

  function setStatus(kind, text) {
    el.statusBadge.className = `status-badge status-${kind}`;
    el.statusBadge.textContent = text;
  }

  // ---- Sliders ----
  el.sensitivitySlider.addEventListener('input', () => {
    if (detector) detector.setSensitivity(sliderToThreshold(Number(el.sensitivitySlider.value)));
  });
  el.ceilingSlider.addEventListener('input', () => {
    if (masker) masker.setCeiling(Number(el.ceilingSlider.value) / 100);
  });
  el.volumeSlider.addEventListener('input', () => {
    if (passthrough) passthrough.setVolume(Number(el.volumeSlider.value) / 100);
  });
  el.strengthSlider.addEventListener('input', () => {
    if (passthrough) passthrough.setStrength(Number(el.strengthSlider.value) / 100);
  });

  // ---- History ----
  el.btnClearHistory.addEventListener('click', () => {
    SessionLogger.clearHistory();
    if (profile) profile.clear();
    el.reportSection.style.display = 'none';
    Utils.showToast('History and snore profile cleared', 'info');
  });

  // ---- Wake lock ----
  async function requestWakeLock() {
    if (!('wakeLock' in navigator)) {
      Utils.showToast('Screen wake lock unavailable — disable auto-lock and keep the device plugged in', 'warning', 6000);
      return;
    }
    try {
      wakeLock = await navigator.wakeLock.request('screen');
    } catch (e) {
      Utils.showToast('Could not keep the screen awake — disable auto-lock for overnight use', 'warning', 6000);
    }
  }

  function releaseWakeLock() {
    if (wakeLock) {
      wakeLock.release().catch(() => {});
      wakeLock = null;
    }
  }

  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState === 'visible') {
      el.backgroundWarning.style.display = 'none';
      if (running && !wakeLock) await requestWakeLock();
    } else if (running) {
      // Mobile browsers may suspend mic capture in the background
      el.backgroundWarning.style.display = '';
    }
  });

  // ---- Dim overlay (bedside mode) ----
  el.btnDim.addEventListener('click', () => {
    el.dimOverlay.style.display = 'flex';
  });
  el.dimOverlay.addEventListener('click', () => {
    el.dimOverlay.style.display = 'none';
  });

  // ---- Debug ----
  if (debug && el.btnDebugForceMask) {
    el.btnDebugForceMask.addEventListener('click', () => {
      if (masker) {
        masker.engaged ? masker.release() : masker.engage();
        Utils.showToast(`Debug: masker ${masker.engaged ? 'engaged' : 'released'}`, 'info');
      }
    });
    // Score injection for end-to-end testing: simulate a snore episode
    // without acoustic input (window.SleepEaseDebug.forceScore(0.6))
    window.SleepEaseDebug = {
      forceScore(v) {
        if (detector) detector.forcedScore = v;
      },
      releaseScore() {
        if (detector) detector.forcedScore = null;
      }
    };
  }

  // ---- Init ----
  updateControlVisibility();
  setStatus('idle', 'Ready');
})();
