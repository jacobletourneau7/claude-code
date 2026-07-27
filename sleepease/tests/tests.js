/**
 * SleepEaseTech — Unit Tests
 * Pure-function tests for dsp-math.js and the detection state machine.
 * Runs in the browser via tests/test.html, or under Node:
 *   node tests/tests.js
 */

(function () {
  'use strict';

  const isNode = typeof module !== 'undefined' && module.exports;
  const Dsp = isNode ? require('../src/js/dsp-math.js') : DspMath;
  const StateMachine = isNode
    ? require('../src/js/detector.js').SnoreStateMachine
    : SnoreStateMachine;
  const diagnoseInput = isNode
    ? require('../src/js/audio-engine.js').diagnoseInputRoute
    : diagnoseInputRoute;

  const results = [];

  function test(name, fn) {
    try {
      fn();
      results.push({ name, pass: true });
    } catch (e) {
      results.push({ name, pass: false, error: e.message });
    }
  }

  function assert(cond, msg) {
    if (!cond) throw new Error(msg || 'assertion failed');
  }

  function assertClose(actual, expected, tol, msg) {
    if (Math.abs(actual - expected) > tol) {
      throw new Error(`${msg || 'not close'}: expected ${expected}±${tol}, got ${actual}`);
    }
  }

  // ---- resampleLinear ----

  test('resampleLinear: 48k→16k yields 1/3 length', () => {
    const src = new Float32Array(46800);
    const out = Dsp.resampleLinear(src, 48000, 16000);
    assertClose(out.length, 15600, 1, 'length');
  });

  test('resampleLinear: preserves sine frequency (zero crossings)', () => {
    const srcRate = 48000;
    const freq = 440;
    const src = new Float32Array(srcRate); // 1 second
    for (let i = 0; i < src.length; i++) {
      src[i] = Math.sin((2 * Math.PI * freq * i) / srcRate);
    }
    const out = Dsp.resampleLinear(src, srcRate, 16000);
    let crossings = 0;
    for (let i = 1; i < out.length; i++) {
      if (out[i - 1] < 0 && out[i] >= 0) crossings++;
    }
    assertClose(crossings, freq, 1, 'positive-going zero crossings per second');
  });

  test('resampleLinear: same rate returns copy', () => {
    const src = new Float32Array([1, 2, 3]);
    const out = Dsp.resampleLinear(src, 16000, 16000);
    assert(out !== src, 'must be a copy');
    assert(out[1] === 2, 'values preserved');
  });

  // ---- FFT ----

  test('fft: impulse gives flat magnitude', () => {
    const n = 64;
    const re = new Float32Array(n);
    const im = new Float32Array(n);
    re[0] = 1;
    Dsp.fft(re, im);
    for (let i = 0; i < n; i++) {
      assertClose(Math.hypot(re[i], im[i]), 1, 1e-5, `bin ${i}`);
    }
  });

  test('magnitudeSpectrum: pure tone peaks at its bin', () => {
    const n = 1024;
    const bin = 32; // tone exactly on a bin
    const samples = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      samples[i] = Math.sin((2 * Math.PI * bin * i) / n);
    }
    const mags = Dsp.magnitudeSpectrum(samples);
    let peak = 0;
    for (let i = 1; i < mags.length; i++) {
      if (mags[i] > mags[peak]) peak = i;
    }
    assert(peak === bin, `peak at bin ${peak}, expected ${bin}`);
  });

  // ---- bandPower ----

  test('bandPower: energy only in-band is counted', () => {
    const sampleRate = 48000;
    const fftSize = 2048;
    const bins = fftSize / 2;
    const binHz = sampleRate / fftSize; // 23.4 Hz
    const spectrum = new Float32Array(bins).fill(-Infinity);
    const bin300 = Math.round(300 / binHz);
    spectrum[bin300] = -30; // energy at 300 Hz only

    const low = Dsp.bandPower(spectrum, sampleRate, fftSize, 100, 800);
    const high = Dsp.bandPower(spectrum, sampleRate, fftSize, 800, 4000);
    assert(low > 0, 'low band sees the energy');
    assert(high === 0, 'high band sees none');
  });

  test('bandPowerDb: low-band dominance for a snore-like spectrum', () => {
    const sampleRate = 48000;
    const fftSize = 2048;
    const bins = fftSize / 2;
    const binHz = sampleRate / fftSize;
    const spectrum = new Float32Array(bins).fill(-100);
    for (let hz = 100; hz <= 700; hz += 25) {
      spectrum[Math.round(hz / binHz)] = -40;
    }
    const lowDb = Dsp.bandPowerDb(spectrum, sampleRate, fftSize, 100, 800);
    const highDb = Dsp.bandPowerDb(spectrum, sampleRate, fftSize, 800, 4000);
    assert(lowDb - highDb > 10, `dominance ${(lowDb - highDb).toFixed(1)} dB should exceed 10`);
  });

  // ---- envelopePeriodicity ----

  test('envelopePeriodicity: finds a 3 s snore cycle', () => {
    // 30 s envelope at 50 ms/pt = 600 pts; snore burst every 3 s (60 pts)
    const n = 600;
    const env = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const phase = i % 60;
      env[i] = phase < 12 ? 1 : 0.05; // 0.6 s burst, then quiet
    }
    const { peakLag, peakValue } = Dsp.envelopePeriodicity(env, 30, 120);
    assertClose(peakLag, 60, 2, 'lag should be ~60 pts (3 s)');
    assert(peakValue > 0.5, `periodicity ${peakValue.toFixed(2)} should exceed 0.5`);
  });

  test('envelopePeriodicity: rejects an aperiodic (fan-like) envelope', () => {
    // Deterministic pseudo-random (no Math.random for repeatability)
    const n = 600;
    const env = new Float32Array(n);
    let seed = 12345;
    for (let i = 0; i < n; i++) {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      env[i] = 0.5 + 0.1 * ((seed / 2147483648) - 0.5);
    }
    const { peakValue } = Dsp.envelopePeriodicity(env, 30, 120);
    assert(peakValue < 0.2, `aperiodic envelope scored ${peakValue.toFixed(2)}, expected < 0.2`);
  });

  test('envelopePeriodicity: constant envelope scores zero', () => {
    const env = new Float32Array(600).fill(0.5);
    const { peakValue } = Dsp.envelopePeriodicity(env, 30, 120);
    assert(peakValue === 0, 'zero-variance envelope must score 0');
  });

  // ---- expandBandsToBins ----

  test('expandBandsToBins: monotone bands interpolate monotonically', () => {
    const centers = [100, 160, 250, 400, 630, 1000, 1600, 2500];
    const values = [1, 0.9, 0.8, 0.7, 0.6, 0.4, 0.2, 0];
    const out = Dsp.expandBandsToBins(values, centers, 513, 48000, 1024);
    // Bins between 100 Hz and 2500 Hz must be non-increasing
    const binHz = 48000 / 1024;
    const from = Math.ceil(100 / binHz);
    const to = Math.floor(2500 / binHz);
    for (let i = from + 1; i <= to; i++) {
      assert(out[i] <= out[i - 1] + 1e-6, `bin ${i} increased`);
    }
    // Below the lowest band: clamps to first value; above highest: to last
    assertClose(out[0], 1, 1e-6, 'below-range clamp');
    assertClose(out[512], 0, 1e-6, 'above-range clamp');
  });

  // ---- applyBandOffsets (masker voicing) ----

  test('applyBandOffsets: applies offsets per band', () => {
    const out = Dsp.applyBandOffsets([8, 10, 12], [-10, 0, 2], -12, 12);
    assert(out[0] === -2 && out[1] === 10 && out[2] === 12, `got ${out}`);
  });

  test('applyBandOffsets: clamps at both ends', () => {
    const out = Dsp.applyBandOffsets([10, -10], [10, -10], -12, 12);
    assert(out[0] === 12, 'upper clamp');
    assert(out[1] === -12, 'lower clamp');
  });

  test('applyBandOffsets: zero offsets are identity', () => {
    const gains = [8, 10, 12, 10, 7, 3, 0, 0];
    const out = Dsp.applyBandOffsets(gains, [0, 0, 0, 0, 0, 0, 0, 0], -12, 12);
    assert(out.every((v, i) => v === gains[i]), 'identity');
  });

  test('applyBandOffsets: missing offsets treated as zero', () => {
    const out = Dsp.applyBandOffsets([5, 6, 7], [1], -12, 12);
    assert(out[0] === 6 && out[1] === 6 && out[2] === 7, `got ${out}`);
  });

  // ---- diagnoseInputRoute (Bluetooth mic hijack detection) ----

  test('diagnoseInput: normal built-in mic passes', () => {
    const r = diagnoseInput({ sampleRate: 48000, label: 'iPhone Microphone' });
    assert(r.likelyHeadsetMic === false, 'built-in mic must not be flagged');
  });

  test('diagnoseInput: 44.1 kHz default mic passes', () => {
    const r = diagnoseInput({ sampleRate: 44100, label: 'Default' });
    assert(r.likelyHeadsetMic === false, '44.1 kHz is normal capture');
  });

  test('diagnoseInput: 16 kHz call-mode capture is flagged', () => {
    const r = diagnoseInput({ sampleRate: 16000, label: 'Default' });
    assert(r.likelyHeadsetMic === true, 'wideband call mode must be flagged');
    assert(/call-mode/.test(r.reason), `reason should explain call mode: ${r.reason}`);
  });

  test('diagnoseInput: 8 kHz narrowband capture is flagged', () => {
    const r = diagnoseInput({ sampleRate: 8000, label: 'Default' });
    assert(r.likelyHeadsetMic === true, 'narrowband call mode must be flagged');
  });

  test('diagnoseInput: headset label is flagged even at full rate', () => {
    const r = diagnoseInput({ sampleRate: 48000, label: 'Musicozy (Bluetooth)' });
    assert(r.likelyHeadsetMic === true, 'headset label must be flagged');
    assert(/Musicozy/.test(r.reason), 'reason names the device');
  });

  test('diagnoseInput: AirPods label is flagged', () => {
    const r = diagnoseInput({ sampleRate: 24000, label: "Jacob's AirPods" });
    assert(r.likelyHeadsetMic === true, 'AirPods mic must be flagged');
  });

  test('diagnoseInput: both signals give the richest reason', () => {
    const r = diagnoseInput({ sampleRate: 8000, label: 'Hands-Free (Musicozy)' });
    assert(r.likelyHeadsetMic === true, 'flagged');
    assert(/8000 Hz/.test(r.reason) && /Hands-Free/.test(r.reason), `reason: ${r.reason}`);
  });

  test('diagnoseInput: missing info does not false-positive', () => {
    assert(diagnoseInput({}).likelyHeadsetMic === false, 'empty info');
    assert(diagnoseInput({ label: '' }).likelyHeadsetMic === false, 'blank label');
  });

  // ---- State machine ----

  function makeMachine(opts) {
    return new StateMachine(Object.assign({ tOn: 0.25 }, opts));
  }

  test('state machine: 1 s (2-tick) entry confirmation', () => {
    const m = makeMachine();
    let t = 0;
    assert(m.tick(0.5, (t += 500)) === 'CANDIDATE', 'first confident tick → CANDIDATE');
    assert(m.tick(0.5, (t += 500)) === 'ACTIVE', 'second confident tick → ACTIVE');
  });

  test('state machine: single spike does not trigger', () => {
    const m = makeMachine();
    let t = 0;
    m.tick(0.9, (t += 500)); // a door slam
    assert(m.tick(0.0, (t += 500)) === 'IDLE', 'spike followed by silence resets');
  });

  test('state machine: survives 6 s exhale gaps', () => {
    const m = makeMachine();
    let t = 0;
    m.tick(0.5, (t += 500));
    m.tick(0.5, (t += 500));
    assert(m.state === 'ACTIVE', 'engaged');
    // 6 s of below-threshold gap (12 ticks), then next snore
    for (let i = 0; i < 12; i++) {
      m.tick(0.05, (t += 500));
    }
    assert(m.state === 'ACTIVE', `should stay ACTIVE across a 6 s gap, got ${m.state}`);
  });

  test('state machine: releases after 8 s of quiet, idles after fade', () => {
    const m = makeMachine();
    let t = 0;
    m.tick(0.5, (t += 500));
    m.tick(0.5, (t += 500));
    // > 8 s of quiet (17 ticks)
    for (let i = 0; i < 17; i++) m.tick(0.05, (t += 500));
    assert(m.state === 'RELEASE', `expected RELEASE, got ${m.state}`);
    // > 4 s more → IDLE
    for (let i = 0; i < 9; i++) m.tick(0.05, (t += 500));
    assert(m.state === 'IDLE', `expected IDLE after fade, got ${m.state}`);
  });

  test('state machine: re-triggers during RELEASE', () => {
    const m = makeMachine();
    let t = 0;
    m.tick(0.5, (t += 500));
    m.tick(0.5, (t += 500));
    for (let i = 0; i < 17; i++) m.tick(0.05, (t += 500));
    assert(m.state === 'RELEASE', 'released');
    assert(m.tick(0.5, (t += 500)) === 'ACTIVE', 'confident tick during RELEASE re-engages');
  });

  test('state machine: no flutter around threshold (hysteresis)', () => {
    const m = makeMachine();
    let t = 0;
    m.tick(0.3, (t += 500));
    m.tick(0.3, (t += 500));
    assert(m.state === 'ACTIVE', 'engaged at 0.3 ≥ 0.25');
    // Score oscillates between T_off (0.15) and T_on: must stay ACTIVE
    const states = new Set();
    for (let i = 0; i < 40; i++) {
      states.add(m.tick(i % 2 === 0 ? 0.16 : 0.24, (t += 500)));
    }
    assert(states.size === 1 && states.has('ACTIVE'), 'oscillating mid-zone scores must not flutter');
  });

  test('state machine: raised entry threshold while masking (feedback layer 2)', () => {
    const m = makeMachine();
    m.entryOffset = 0.1; // masking audible
    let t = 0;
    m.tick(0.3, (t += 500));
    assert(m.state === 'IDLE', '0.3 < 0.35 raised threshold: no entry');
    m.entryOffset = 0;
    m.tick(0.3, (t += 500));
    assert(m.state === 'CANDIDATE', 'normal threshold applies again');
  });

  // ---- Report / render ----
  const passed = results.filter((r) => r.pass).length;
  const failed = results.length - passed;

  if (isNode) {
    for (const r of results) {
      console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.name}${r.error ? ` — ${r.error}` : ''}`);
    }
    console.log(`\n${passed}/${results.length} passed`);
    process.exit(failed > 0 ? 1 : 0);
  } else {
    const container = document.getElementById('results');
    for (const r of results) {
      const row = document.createElement('div');
      row.className = `test-row ${r.pass ? 'pass' : 'fail'}`;
      row.textContent = `${r.pass ? '✓' : '✗'} ${r.name}${r.error ? ` — ${r.error}` : ''}`;
      container.appendChild(row);
    }
    const summary = document.createElement('div');
    summary.className = `summary ${failed === 0 ? 'pass' : 'fail'}`;
    summary.textContent = `${passed}/${results.length} passed`;
    container.appendChild(summary);
  }
})();
