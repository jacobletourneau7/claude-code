/**
 * SleepEaseTech — Setup Check
 * A ten-second diagnostic for the hardware chain, run before sleeping.
 *
 * The failure this exists to catch: when a Bluetooth headset is connected
 * for output, phones switch it to call mode (HFP) and move the microphone
 * onto the headset — the app goes deaf and music stops. That is invisible
 * until you review a wasted night, so check it deliberately.
 *
 * The check deliberately plays sound *while* the mic is open, because that
 * is the exact condition that triggers the hijack.
 *
 * This module is self-contained: it injects its own panel and styles and
 * wires its own button, so the diagnostic stays isolated from the main
 * app wiring and can be removed by deleting this one file plus its
 * <script> tag.
 */

const SETUP_CHECK_TONE_SECONDS = 3;
const SETUP_CHECK_SILENCE_RMS = 1e-4;

class SetupCheck {
  /**
   * Run the full diagnostic.
   * @param {function(string)} onProgress - status messages for the UI
   * @returns {Promise<{ok: boolean, checks: Array, verdict: string}>}
   */
  static async run(onProgress) {
    const report = (msg) => onProgress && onProgress(msg);
    const checks = [];
    let ctx = null;
    let stream = null;

    try {
      report('Opening the microphone…');
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      await ctx.resume();

      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false }
      });

      const track = stream.getAudioTracks()[0];
      const settings = track && track.getSettings ? track.getSettings() : {};
      const label = track ? track.label : '';
      const sampleRate = settings.sampleRate || ctx.sampleRate;

      // 1. Which microphone did we actually get?
      const route = diagnoseInputRoute({ label, sampleRate });
      checks.push({
        name: 'Microphone route',
        ok: !route.likelyHeadsetMic,
        detail: route.likelyHeadsetMic
          ? `A Bluetooth headset took the mic — ${route.reason}`
          : `Using this device's own microphone${label ? ` (${label})` : ''}`
      });

      // 2. Capture quality — call-mode audio is the tell-tale of a hijack
      checks.push({
        name: 'Capture quality',
        ok: sampleRate > 16000,
        detail: sampleRate > 16000
          ? `${(sampleRate / 1000).toFixed(1)} kHz — full quality`
          : `${(sampleRate / 1000).toFixed(1)} kHz — call-mode audio, the mic has been rerouted`
      });

      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      source.connect(analyser);

      const measure = () => {
        const buf = new Float32Array(analyser.fftSize);
        analyser.getFloatTimeDomainData(buf);
        return Utils.getRMS(buf);
      };

      const sampleFor = async (ms) => {
        let peak = 0;
        const until = performance.now() + ms;
        while (performance.now() < until) {
          peak = Math.max(peak, measure());
          await new Promise((r) => setTimeout(r, 50));
        }
        return peak;
      };

      // 3. Is the mic delivering anything at all?
      report('Listening… make some noise.');
      const quietPeak = await sampleFor(1500);
      checks.push({
        name: 'Microphone signal',
        ok: quietPeak >= SETUP_CHECK_SILENCE_RMS,
        detail: quietPeak >= SETUP_CHECK_SILENCE_RMS
          ? `Hearing the room (peak ${quietPeak.toExponential(1)})`
          : 'Silent — no signal reaching the app at all'
      });

      // 4. The real test: does the mic survive while we play sound?
      report('Playing test sound through your headband…');
      const noise = DspMath.generateWhiteNoise(
        Math.floor(ctx.sampleRate * SETUP_CHECK_TONE_SECONDS)
      );
      const buffer = ctx.createBuffer(1, noise.length, ctx.sampleRate);
      buffer.copyToChannel(noise, 0);
      const player = ctx.createBufferSource();
      player.buffer = buffer;

      const shaper = ctx.createBiquadFilter();
      shaper.type = 'bandpass';
      shaper.frequency.value = 400;
      shaper.Q.value = 0.7;
      const gain = ctx.createGain();
      gain.gain.value = 0.25;
      player.connect(shaper);
      shaper.connect(gain);
      gain.connect(ctx.destination);
      player.start();

      const duringPeak = await sampleFor(SETUP_CHECK_TONE_SECONDS * 1000);
      try {
        player.stop();
      } catch (e) {
        /* already ended */
      }

      const stillLive = duringPeak >= SETUP_CHECK_SILENCE_RMS;
      checks.push({
        name: 'Microphone during playback',
        ok: stillLive,
        detail: stillLive
          ? 'Still hearing the room while sound plays — this is the configuration you want'
          : 'The mic went silent as soon as sound played — the output device has hijacked it'
      });

      // 5. Did the route degrade once audio started?
      const afterSettings = track && track.getSettings ? track.getSettings() : {};
      const afterRate = afterSettings.sampleRate || sampleRate;
      checks.push({
        name: 'Route held during playback',
        ok: afterRate > 16000,
        detail: afterRate > 16000
          ? `Still ${(afterRate / 1000).toFixed(1)} kHz after playing sound`
          : `Dropped to ${(afterRate / 1000).toFixed(1)} kHz once audio started`
      });
    } catch (err) {
      checks.push({
        name: 'Microphone access',
        ok: false,
        detail: err && err.name === 'NotAllowedError'
          ? 'Permission denied — allow microphone access and try again'
          : `Could not start audio: ${err.message || err}`
      });
    } finally {
      if (stream) stream.getTracks().forEach((t) => t.stop());
      if (ctx && ctx.state !== 'closed') await ctx.close();
    }

    const ok = checks.every((c) => c.ok);
    return {
      ok,
      checks,
      verdict: ok
        ? 'Ready — the microphone stays live while sound plays. Did you hear the test sound in your headband?'
        : 'Not ready — see the failed checks above. Sound must leave the phone by cable, not over its own Bluetooth.'
    };
  }

  /**
   * Inject the panel, styles, and button handler. Called on load.
   */
  static install() {
    const anchor = document.querySelector('.start-section');
    if (!anchor || document.getElementById('setupSection')) return;

    const style = document.createElement('style');
    style.textContent = `
      .setup-hint { font-size: 12.5px; color: var(--text-tertiary); line-height: 1.5; margin-bottom: 10px; }
      .setup-status { font-size: 13px; color: var(--text-secondary); padding: 10px; }
      .setup-row { display: flex; gap: 10px; align-items: flex-start; padding: 9px 10px;
        border-radius: var(--radius-sm); background: var(--bg-elevated); margin-bottom: 6px; font-size: 13px; }
      .setup-row.ok .setup-icon { color: var(--success); }
      .setup-row.bad .setup-icon { color: var(--danger); }
      .setup-icon { font-weight: 700; flex-shrink: 0; }
      .setup-detail { font-size: 12px; color: var(--text-secondary); margin-top: 2px; line-height: 1.45; }
      .setup-verdict { margin-top: 10px; padding: 11px 12px; border-radius: var(--radius-md);
        font-size: 13px; font-weight: 600; line-height: 1.45; }
      .setup-verdict.ok { background: rgba(16, 185, 129, 0.14); color: var(--success); }
      .setup-verdict.bad { background: rgba(239, 68, 68, 0.14); color: var(--danger); }
    `;
    document.head.appendChild(style);

    const section = document.createElement('section');
    section.className = 'control-section';
    section.id = 'setupSection';
    section.innerHTML =
      '<div class="report-header">' +
      '<label class="section-label">Setup check</label>' +
      '<button class="btn btn-ghost btn-small" id="btnSetupCheck">Run check</button>' +
      '</div>' +
      '<div class="setup-hint">Run this after connecting your audio, before sleeping. ' +
      'It confirms the microphone still works while sound plays to your headband.</div>' +
      '<div id="setupResults"></div>';
    anchor.parentNode.insertBefore(section, anchor);

    const btn = section.querySelector('#btnSetupCheck');
    const results = section.querySelector('#setupResults');

    btn.addEventListener('click', async () => {
      // A session holds the mic; running both at once would fight over it.
      const startLabel = document.getElementById('btnStartLabel');
      if (startLabel && startLabel.textContent === 'Stop') {
        Utils.showToast('Stop the session first, then run the check', 'warning');
        return;
      }

      btn.disabled = true;
      btn.textContent = 'Checking…';
      results.innerHTML = '';
      const status = Utils.createElement('div', { className: 'setup-status' }, ['Starting…']);
      results.appendChild(status);

      const result = await SetupCheck.run((msg) => {
        status.textContent = msg;
      });

      results.innerHTML = '';
      for (const c of result.checks) {
        results.appendChild(
          Utils.createElement('div', { className: `setup-row ${c.ok ? 'ok' : 'bad'}` }, [
            Utils.createElement('span', { className: 'setup-icon' }, [c.ok ? '✓' : '✕']),
            Utils.createElement('span', {}, [
              Utils.createElement('strong', {}, [c.name]),
              Utils.createElement('div', { className: 'setup-detail' }, [c.detail])
            ])
          ])
        );
      }
      results.appendChild(
        Utils.createElement('div', { className: `setup-verdict ${result.ok ? 'ok' : 'bad'}` }, [
          result.verdict
        ])
      );

      btn.disabled = false;
      btn.textContent = 'Run check';
    });
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => SetupCheck.install());
} else {
  SetupCheck.install();
}
