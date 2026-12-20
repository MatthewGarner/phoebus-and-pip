// One-shot sound effects, sustained loops and dialogue blips. All synthesised.
import { track, ad, tone, noiseHit, noiseSource, noiseBed, lfo, panTo, clamp } from './graph.js';
import { sampleSfx, purrSample, PURR_LEVEL, samplesUsable } from './samples.js';

// ---------------------------------------------------------------- cat voice
// Sawtooth through three gliding bandpass "formants", with breath noise.
// o: dur, pitch [[t,hz]..], form [[t,f1,f2,f3]..], amp [[t,level]..], g, breath,
//    vib {rate, depth(frac), start, grow}, trill [rate, depth, until], fs (formant scale), q
export function catVoice(E, D, t, o) {
  const c = E.ctx, dur = o.dur, fs = o.fs || 1, nodes = [];
  const osc = c.createOscillator();
  osc.type = 'sawtooth';
  const P = o.pitch;
  osc.frequency.setValueAtTime(P[0][1], t + P[0][0]);
  for (let i = 1; i < P.length; i++) osc.frequency.exponentialRampToValueAtTime(P[i][1], t + P[i][0]);
  const amp = c.createGain(), tg = c.createGain();
  const A = o.amp, gScale = (o.g == null ? 0.5 : o.g);
  amp.gain.setValueAtTime(A[0][1] * gScale, t + A[0][0]);
  for (let i = 1; i < A.length; i++) amp.gain.linearRampToValueAtTime(A[i][1] * gScale, t + A[i][0]);
  tg.gain.setValueAtTime(1, t);
  if (o.trill) {
    const [rate, depth, until] = o.trill, half = 0.5 / rate;
    let lo = true;
    for (let u = half; u < until; u += half, lo = !lo) tg.gain.linearRampToValueAtTime(lo ? 1 - depth : 1, t + u);
  }
  amp.connect(tg); tg.connect(D);
  nodes.push(amp, tg);
  const src = c.createGain(); // voiced source
  osc.connect(src); nodes.push(src);
  if (o.vib) {
    const v = o.vib, l = c.createOscillator(), lg = c.createGain();
    const meanF = P.reduce((s, p) => s + p[1], 0) / P.length;
    l.frequency.value = v.rate;
    lg.gain.value = 0;
    lg.gain.setValueAtTime(0, t);
    lg.gain.value = 0;
    lg.gain.setValueAtTime(0, t + (v.start || 0));
    lg.gain.linearRampToValueAtTime(v.depth * meanF, t + (v.start || 0) + (v.grow || 0.15));
    l.connect(lg); lg.connect(osc.frequency);
    l.start(t); l.stop(t + dur + 0.05); track(E, l, lg);
  }
  let nz = null;
  if (o.breath) {
    nz = noiseSource(E);
    const bg = c.createGain(); bg.gain.value = o.breath; nz.connect(bg); nodes.push(bg);
    src.__breath = bg;
  }
  const gains = [1, 0.6, 0.32], qs = [o.q || 4.5, (o.q || 4.5) * 1.2, (o.q || 4.5) * 1.5];
  for (let i = 0; i < 3; i++) {
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = qs[i];
    const F = o.form;
    f.frequency.setValueAtTime(F[0][i + 1] * fs, t + F[0][0]);
    for (let k = 1; k < F.length; k++) f.frequency.linearRampToValueAtTime(F[k][i + 1] * fs, t + F[k][0]);
    const fg = c.createGain(); fg.gain.value = gains[i];
    src.connect(f); if (src.__breath) src.__breath.connect(f);
    f.connect(fg); fg.connect(amp);
    nodes.push(f, fg);
  }
  osc.start(t); osc.stop(t + dur + 0.05);
  if (nz) { nz.start(t, E.rand() * 3.4); nz.stop(t + dur + 0.05); track(E, nz); }
  track(E, osc, ...nodes);
}

const catJit = (E, x, a = 0.06) => x * (1 + (E.rand() - 0.5) * a);

function meowShort(E, D, t, p) {
  const s = p * catJit(E, 1, 0.1);
  catVoice(E, D, t, {
    dur: 0.26, g: 0.7,
    pitch: [[0, 330 * s], [0.07, 400 * s], [0.24, 560 * s]],
    form: [[0, 300, 1000, 2200], [0.07, 650, 1400, 2700], [0.25, 600, 1250, 2600]],
    amp: [[0, 0], [0.03, 0.45], [0.1, 0.75], [0.2, 0.95], [0.26, 0]],
    trill: [26, 0.5, 0.11], breath: 0.1,
  });
  return 0.3;
}
function meowQuestion(E, D, t, p) {
  const s = p * catJit(E, 1, 0.1);
  catVoice(E, D, t, {
    dur: 0.7, g: 0.7,
    pitch: [[0, 300 * s], [0.12, 350 * s], [0.34, 300 * s], [0.7, 540 * s]],
    form: [[0, 300, 1000, 2200], [0.16, 780, 1450, 2750], [0.42, 520, 950, 2550], [0.7, 480, 900, 2500]],
    amp: [[0, 0], [0.04, 0.5], [0.15, 0.85], [0.5, 0.85], [0.7, 0]],
    trill: [26, 0.45, 0.1], breath: 0.1,
    vib: { rate: 6, depth: 0.012, start: 0.3, grow: 0.2 },
  });
  return 0.75;
}
function meowLong(E, D, t, p) {
  const s = p * catJit(E, 1, 0.1);
  catVoice(E, D, t, {
    dur: 1.1, g: 0.55,
    pitch: [[0, 340 * s], [0.2, 450 * s], [0.55, 440 * s], [1.1, 320 * s]],
    form: [[0, 300, 1000, 2200], [0.18, 780, 1450, 2750], [0.6, 640, 1150, 2650], [1.1, 430, 850, 2500]],
    amp: [[0, 0], [0.05, 0.5], [0.2, 0.9], [0.8, 0.8], [1.1, 0]],
    vib: { rate: 5.5, depth: 0.025, start: 0.3, grow: 0.3 }, breath: 0.12,
  });
  return 1.15;
}
function pipMew(E, D, t, p) {
  const s = p * catJit(E, 1, 0.12);
  catVoice(E, D, t, {
    dur: 0.4, g: 0.34, fs: 1.18, q: 5,
    pitch: [[0, 650 * s], [0.1, 800 * s], [0.4, 720 * s]],
    form: [[0, 320, 1050, 2300], [0.1, 760, 1500, 2850], [0.4, 600, 1250, 2700]],
    amp: [[0, 0], [0.03, 0.55], [0.12, 0.85], [0.3, 0.7], [0.4, 0]],
    trill: [28, 0.35, 0.08], breath: 0.06,
  });
  return 0.45;
}
function pipSqueak(E, D, t, p) {
  tone(E, D, t, { f: 1500 * p, f2: 2300 * p, dur: 0.09, g: 0.2, a: 0.006, vib: [32, 50] });
  tone(E, D, t + 0.08, { f: 2300 * p, f2: 1700 * p, dur: 0.11, g: 0.2, a: 0.006, vib: [30, 40] });
  return 0.22;
}

// The Dinner Song. A plaintive three-syllable bellow: up ("meee"), down with a wobble
// ("ow-oh"), then UP with a crack ("OWWW"). cfg: pm pitch multiplier, flat (0..1 pitch
// excursion), wob (vibrato scale), len (time scale), thin (higher formants, less body).
function dinnerSongCore(E, D, t, p, cfg) {
  const { pm, flat, wob, len, thin } = cfg;
  const fl = (arr, mean) => arr.map(([x, f]) => [x * len, (mean + (f - mean) * flat) * pm * p]);
  const fm = (arr) => arr.map(([x, a, b, c]) => [x * len, a, b, c]);
  const am = (arr) => arr.map(([x, a]) => [x * len, a]);
  const common = { g: thin ? 0.4 : 0.46, fs: thin ? 1.15 : 1, q: thin ? 6 : 4.5, breath: thin ? 0.05 : 0.14 };
  // syllable 1
  catVoice(E, D, t, {
    ...common, dur: 0.58 * len,
    pitch: fl([[0, 410], [0.14, 520], [0.58, 700]], 560),
    form: fm([[0, 300, 1000, 2200], [0.12, 430, 2000, 2800], [0.58, 500, 1900, 2700]]),
    amp: am([[0, 0], [0.07, 0.8], [0.45, 0.95], [0.58, 0]]),
    vib: { rate: 6.5, depth: 0.02 * wob, start: 0.2 * len, grow: 0.2 },
  });
  // syllable 2: the wobble
  const t2 = t + 0.66 * len;
  catVoice(E, D, t2, {
    ...common, dur: 0.72 * len,
    pitch: fl([[0, 730], [0.14, 770], [0.72, 460]], 560),
    form: fm([[0, 800, 1500, 2800], [0.35, 650, 1100, 2600], [0.72, 450, 800, 2500]]),
    amp: am([[0, 0], [0.05, 0.9], [0.6, 0.8], [0.72, 0]]),
    vib: { rate: 7.2, depth: 0.1 * wob, start: 0.04 * len, grow: 0.12 },
  });
  // syllable 3: up, up, crack
  const t3 = t + 1.45 * len;
  E._syllables = [0, t2 - t, t3 - t];
  catVoice(E, D, t3, {
    ...common, dur: 0.78 * len,
    pitch: fl([[0, 500], [0.25, 650], [0.52, 880], [0.57, 1180], [0.78, 1050]], 700),
    form: fm([[0, 800, 1500, 2800], [0.45, 700, 1200, 2700], [0.78, 480, 850, 2500]]),
    amp: am([[0, 0], [0.06, 0.9], [0.6, 1], [0.78, 0]]),
    vib: { rate: 8, depth: 0.07 * wob, start: 0.2 * len, grow: 0.25 },
  });
  return 2.25 * len;
}
const dinnerSong = (E, D, t, p) => dinnerSongCore(E, D, t, p, { pm: 1, flat: 1, wob: 1, len: 1, thin: false });
const dinnerSongPip = (E, D, t, p) => dinnerSongCore(E, D, t, p, { pm: 2, flat: 0.4, wob: 0.4, len: 1.25, thin: true });

function chatter(E, D, t, p) {
  const r = E.rand, n = 7 + ((r() * 3) | 0);
  // The chatter has no recorded envelope. Group its tiny clicks in
  // pairs so the visible pulses keep time without filling the screen.
  E._syllables = [];
  let tt = t;
  for (let i = 0; i < n; i++) {
    if (i % 2 === 0) E._syllables.push(tt - t);
    tone(E, D, tt, { f: (1700 + r() * 350) * p, f2: 1250 * p, dur: 0.045, g: 0.2, a: 0.004, type: 'triangle' });
    noiseHit(E, D, tt, { type: 'bandpass', f: 2600, q: 3, dur: 0.03, g: 0.08, a: 0.002 });
    tt += 0.068 + r() * 0.02;
  }
  return tt - t + 0.08;
}

function yawn(E, D, t, p) {
  catVoice(E, D, t, {
    dur: 1.55, g: 0.4,
    pitch: [[0, 230 * p], [0.4, 330 * p], [0.9, 300 * p], [1.55, 190 * p]],
    form: [[0, 500, 1000, 2500], [0.5, 800, 1400, 2700], [1.0, 700, 1200, 2600], [1.55, 400, 800, 2500]],
    amp: [[0, 0], [0.3, 0.5], [0.8, 0.8], [1.2, 0.5], [1.55, 0]],
    breath: 0.7, vib: { rate: 5, depth: 0.02, start: 0.5, grow: 0.4 },
  });
  tone(E, D, t + 0.95, { f: 1400 * p, f2: 1000 * p, dur: 0.3, g: 0.05, a: 0.05, vib: [6, 25] });
  return 1.65;
}

// ----------------------------------------------------------- purr / wind graphs
export function purrNodes(E, D) {
  const c = E.ctx, out = c.createGain(), sw = c.createGain(), am = c.createGain();
  out.gain.value = 0; sw.gain.value = 0.65; am.gain.value = 0.5;
  am.connect(sw); sw.connect(out); out.connect(D);
  const saw = c.createOscillator(); saw.type = 'sawtooth'; saw.frequency.value = 58;
  const sl = c.createBiquadFilter(); sl.type = 'lowpass'; sl.frequency.value = 340;
  const sg = c.createGain(); sg.gain.value = 0.5;
  saw.connect(sl); sl.connect(sg); sg.connect(am);
  const nz = noiseSource(E), nb = c.createBiquadFilter(), ng = c.createGain();
  nb.type = 'bandpass'; nb.frequency.value = 160; nb.Q.value = 0.7; ng.gain.value = 1.6;
  nz.connect(nb); nb.connect(ng); ng.connect(am);
  const rate = c.createOscillator(), rg = c.createGain();      // the ~25 Hz purr itself
  rate.frequency.value = 25; rg.gain.value = 0.5; rate.connect(rg); rg.connect(am.gain);
  const br = c.createOscillator(), brRate = c.createGain(), brLvl = c.createGain(); // breathing
  br.frequency.value = 0.33; brRate.gain.value = 2.5; brLvl.gain.value = 0.3;
  br.connect(brRate); brRate.connect(rate.frequency); br.connect(brLvl); brLvl.connect(sw.gain);
  const now = c.currentTime;
  for (const s of [saw, rate, br]) s.start(now);
  nz.start(now, E.rand() * 3.4);
  const srcs = [saw, rate, br, nz];
  return { out, stop(at) { for (const s of srcs) { try { s.stop(at); } catch (e) { /* stopped */ } } } };
}

export function windNodes(E, D, strength = 0.5) {
  const c = E.ctx, out = c.createGain(), gust = c.createGain();
  out.gain.value = 0.03 + 0.34 * strength; gust.gain.value = 0.6;
  gust.connect(out); out.connect(D);
  const n1 = noiseBed(E, 'bandpass', 420, 0.7, 1), n2 = noiseBed(E, 'lowpass', 220, 0.5, 0.8);
  n1.out.connect(gust); n2.out.connect(gust);
  const l1 = lfo(E, 0.09, 0.28, gust.gain), l2 = lfo(E, 0.23, 0.14, gust.gain), l3 = lfo(E, 0.13, 160, n1.flt.frequency);
  const srcs = [n1.src, n2.src, l1, l2, l3];
  return {
    out, set(s) { out.gain.setTargetAtTime(0.03 + 0.34 * clamp(s, 0, 1), c.currentTime, 0.4); },
    stop(at) { for (const s of srcs) { try { s.stop(at); } catch (e) { /* stopped */ } } },
  };
}

// --------------------------------------------------------------- one-shots
const R = (E, a, b) => a + E.rand() * (b - a);

export const sfxDefs = {
  // ---- the interface: quiet, soft-edged and warm (about half the level of the world's sounds, no sharp attacks or bright
  // partials), so that it is felt more than heard under the cats, the birds and the music
  tap(E, D, t, p) {
    tone(E, D, t, { f: 440 * p, f2: 330 * p, dur: 0.08, g: 0.1, a: 0.012, lp: 1400 });
    return 0.1;
  },
  ringOpen(E, D, t, p) {
    [392, 523, 659].forEach((f, i) => tone(E, D, t + i * 0.045, { f: f * p, f2: f * 1.06 * p, dur: 0.14, g: 0.075, a: 0.018, lp: 1800 }));
    return 0.3;
  },
  ringClose(E, D, t, p) {
    [523, 392].forEach((f, i) => tone(E, D, t + i * 0.045, { f: f * p, f2: f * 0.94 * p, dur: 0.1, g: 0.05, a: 0.015, lp: 1500 }));
    return 0.2;
  },
  verbPick(E, D, t, p) {
    tone(E, D, t, { f: 587 * p, f2: 659 * p, dur: 0.12, g: 0.09, a: 0.016, lp: 1800 });
    return 0.15;
  },
  choiceShow(E, D, t, p) {
    [587, 740].forEach((f, i) => tone(E, D, t + i * 0.09, { f: f * p, dur: 0.22, g: 0.07, a: 0.025, lp: 1800 }));
    return 0.35;
  },
  choicePick(E, D, t, p) {
    tone(E, D, t, { f: 440 * p, f2: 523 * p, dur: 0.2, g: 0.11, a: 0.02, type: 'triangle', lp: 1600 });
    return 0.25;
  },
  lineAdvance(E, D, t, p) {
    // a soft tick, barely there
    tone(E, D, t, { f: 620 * p, f2: 520 * p, dur: 0.04, g: 0.025, a: 0.008, lp: 1200 });
    return 0.05;
  },
  toast(E, D, t, p) {
    tone(E, D, t, { f: 784 * p, dur: 0.5, g: 0.08, a: 0.03, lp: 2200 });
    tone(E, D, t + 0.12, { f: 1047 * p, dur: 0.6, g: 0.07, a: 0.03, lp: 2200 });
    return 0.75;
  },
  bookOpen(E, D, t, p) {
    tone(E, D, t + 0.05, { f: 120 * p, f2: 70 * p, dur: 0.2, g: 0.15, a: 0.02 });
    noiseHit(E, D, t, { f: 1400, f2: 800, q: 0.8, dur: 0.3, g: 0.05, a: 0.1 });
    noiseHit(E, D, t + 0.3, { f: 2200, q: 0.8, dur: 0.12, g: 0.035, a: 0.04 });
    return 0.5;
  },
  bookClose(E, D, t, p) {
    noiseHit(E, D, t, { f: 1200, f2: 600, q: 0.8, dur: 0.18, g: 0.045, a: 0.07 });
    tone(E, D, t + 0.12, { f: 100 * p, f2: 60 * p, dur: 0.2, g: 0.16, a: 0.02 });
    return 0.4;
  },
  pageTurn(E, D, t, p) {
    noiseHit(E, D, t, { f: 2600, f2: 1500, q: 0.7, dur: 0.22, g: 0.05, a: 0.08 });
    return 0.3;
  },
  // a nib on paper: a soft, dry scratch of a stroke or two (the Register writing itself in)
  pen(E, D, t, p) {
    const n = 2 + Math.floor(E.rand() * 2);
    for (let i = 0; i < n; i++) {
      const f = (3200 + E.rand() * 1800) * p;
      noiseHit(E, D, t + i * (0.05 + E.rand() * 0.04), { f, f2: f * (0.75 + E.rand() * 0.4), q: 1.6, dur: 0.05 + E.rand() * 0.05, g: 0.022, a: 0.012 });
    }
    return 0.22;
  },
  // the impulse sprinkler's head clicking round one step, and its arm whipping back at the end of a sweep
  sprTick(E, D, t, p) {
    noiseHit(E, D, t, { f: 2600 * p, q: 6, dur: 0.02, g: 0.22, a: 0.001 });
    tone(E, D, t, { f: 1100 * p, f2: 900 * p, dur: 0.014, g: 0.07, a: 0.001 });
    return 0.05;
  },
  sprWhip(E, D, t, p) {
    noiseHit(E, D, t, { f: 6000, f2: 2500, q: 1, dur: 0.22, g: 0.07, a: 0.03 });
    return 0.25;
  },
  step(E, D, t, p, o) {
    const r = E.rand;
    switch (o.surface || 'grass') {
      case 'stone':
        noiseHit(E, D, t, { f: 2800 * p, q: 3, dur: 0.03, g: 0.1 });
        tone(E, D, t, { f: 180 * p, f2: 120 * p, dur: 0.06, g: 0.14 });
        return 0.08;
      case 'wood':
        tone(E, D, t, { f: 200 * p, f2: 130 * p, dur: 0.07, g: 0.2, type: 'triangle' });
        noiseHit(E, D, t, { f: 900, q: 2, dur: 0.04, g: 0.07 });
        return 0.1;
      case 'earth': // trodden dry earth between the plots: a soft dusty crunch with a low pad
        noiseHit(E, D, t, { f: 1500 * p, f2: 700, q: 0.9, dur: 0.07, g: 0.13, a: 0.008 });
        noiseHit(E, D, t + 0.012, { f: 3800, q: 2.5, dur: 0.025, g: 0.045 });
        tone(E, D, t, { f: 105 * p, dur: 0.05, g: 0.06 });
        return 0.1;
      case 'tile': // greenhouse paving: a light, slightly hollow tap
        noiseHit(E, D, t, { f: 3300 * p, q: 3.5, dur: 0.026, g: 0.09 });
        tone(E, D, t, { f: 240 * p, f2: 150 * p, dur: 0.07, g: 0.12, type: 'triangle' });
        tone(E, D, t + 0.01, { f: 880 * p, f2: 760 * p, dur: 0.05, g: 0.02 });
        return 0.09;
      case 'snow':
        noiseHit(E, D, t, { f: 1400 * p, f2: 800, q: 1.2, dur: 0.15, g: 0.24, a: 0.02 });
        noiseHit(E, D, t + 0.02, { f: 3500, q: 5, dur: 0.06, g: 0.07 });
        return 0.18;
      case 'leaves':
        for (let i = 0; i < 3; i++) noiseHit(E, D, t + i * 0.025 + r() * 0.01, { f: R(E, 3000, 5000), q: 1.5, dur: 0.03, g: R(E, 0.12, 0.22), a: 0.002 });
        return 0.12;
      default: // grass
        noiseHit(E, D, t, { f: 900 * p, f2: 600, q: 0.6, dur: 0.09, g: 0.15, a: 0.012 });
        tone(E, D, t, { f: 120 * p, dur: 0.05, g: 0.04 });
        return 0.12;
    }
  },
  jump(E, D, t, p) {
    tone(E, D, t, { f: 280 * p, f2: 560 * p, dur: 0.14, g: 0.24, a: 0.01, lp: 2000 });
    noiseHit(E, D, t, { f: 1200, f2: 2400, q: 1, dur: 0.1, g: 0.05, a: 0.02 });
    return 0.18;
  },
  land(E, D, t, p) {
    tone(E, D, t, { f: 150 * p, f2: 70 * p, dur: 0.15, g: 0.38 });
    noiseHit(E, D, t, { type: 'lowpass', f: 700, f2: 300, q: 0.5, dur: 0.1, g: 0.18 });
    return 0.18;
  },
  sit(E, D, t, p) {
    noiseHit(E, D, t, { type: 'lowpass', f: 500, f2: 200, q: 0.5, dur: 0.24, g: 0.24, a: 0.06 });
    tone(E, D, t, { f: 90 * p, f2: 55 * p, dur: 0.26, g: 0.26, a: 0.02 });
    return 0.3;
  },
  meowShort, meowQuestion, meowLong, pipMew, pipSqueak, dinnerSong, dinnerSongPip, chatter, yawn,
  purrStart(E, D, t) {
    const h = purrNodes(E, D), g = h.out.gain, now = E.ctx.currentTime;
    // schedule relative to t (usually now): swell in, hold, fade out
    g.cancelScheduledValues(now);
    g.setValueAtTime(0, t); g.linearRampToValueAtTime(0.32, t + 0.45); g.setValueAtTime(0.32, t + 0.9); g.linearRampToValueAtTime(0, t + 1.4);
    h.stop(t + 1.5);
    return 1.5;
  },
  knock(E, D, t, p) {
    tone(E, D, t, { f: 170 * p, f2: 90 * p, dur: 0.11, g: 0.4 });
    noiseHit(E, D, t, { type: 'lowpass', f: 600, q: 0.5, dur: 0.04, g: 0.14 });
    return 0.14;
  },
  potTip(E, D, t, p) {
    noiseHit(E, D, t, { f: 1800, f2: 1200, q: 6, dur: 0.06, g: 0.16 });
    tone(E, D, t, { f: 700 * p, f2: 520 * p, dur: 0.09, g: 0.13, type: 'triangle' });
    noiseHit(E, D, t + 0.05, { f: 900, f2: 1600, q: 2, dur: 0.25, g: 0.07, a: 0.1 });
    tone(E, D, t + 0.32, { f: 300 * p, f2: 180 * p, dur: 0.13, g: 0.3 });
    noiseHit(E, D, t + 0.32, { f: 1500, q: 3, dur: 0.04, g: 0.1 });
    return 0.55;
  },
  potRoll(E, D, t, p) {
    const c = E.ctx, dur = 1.2;
    const src = noiseSource(E), f = c.createBiquadFilter(), am = c.createGain(), env = c.createGain();
    f.type = 'lowpass'; f.frequency.value = 450; f.Q.value = 1; am.gain.value = 0.5;
    const l = c.createOscillator(), lg = c.createGain();
    l.frequency.setValueAtTime(4, t); l.frequency.linearRampToValueAtTime(9, t + 0.7); l.frequency.linearRampToValueAtTime(3, t + dur);
    lg.gain.value = 0.5; l.connect(lg); lg.connect(am.gain);
    env.gain.value = 0;
    env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(0.5, t + 0.1);
    env.gain.linearRampToValueAtTime(0.5, t + 0.9); env.gain.linearRampToValueAtTime(0, t + dur);
    src.connect(f); f.connect(am); am.connect(env); env.connect(D);
    src.start(t, E.rand() * 3.4); src.stop(t + dur + 0.05); l.start(t); l.stop(t + dur + 0.05);
    track(E, src, f, am, env); track(E, l, lg);
    tone(E, D, t + 1.05, { f: 250 * p, f2: 180 * p, dur: 0.08, g: 0.2, type: 'triangle' });
    tone(E, D, t + 1.15, { f: 240 * p, f2: 170 * p, dur: 0.07, g: 0.12, type: 'triangle' });
    return 1.3;
  },
  bong(E, D, t, p) {
    const f = 230 * p;
    [[1, 1, 1.0], [1.58, 0.4, 0.75], [2.31, 0.25, 0.5], [3.93, 0.12, 0.3]].forEach(([r, a, d]) =>
      tone(E, D, t, { f: f * r * 1.02, f2: f * r, dur: d, g: 0.32 * a, a: 0.003, glide: 0.25 }));
    noiseHit(E, D, t, { type: 'lowpass', f: 900, q: 0.5, dur: 0.05, g: 0.15 });
    return 1.1;
  },
  splash(E, D, t, p) {
    noiseHit(E, D, t, { f: 1500, f2: 3500, q: 0.7, dur: 0.5, g: 0.22, a: 0.02 });
    noiseHit(E, D, t, { type: 'lowpass', f: 600, q: 0.5, dur: 0.5, g: 0.12, a: 0.03 });
    for (let i = 0; i < 4; i++) {
      const f = R(E, 400, 1000) * p;
      tone(E, D, t + 0.05 + E.rand() * 0.4, { f, f2: f * 1.8, dur: 0.1, g: 0.07 });
    }
    return 0.9;
  },
  plop(E, D, t, p) {
    tone(E, D, t, { f: 700 * p, f2: 240 * p, dur: 0.14, g: 0.3, a: 0.002 });
    noiseHit(E, D, t, { f: 2500, q: 3, dur: 0.03, g: 0.05 });
    tone(E, D, t + 0.13, { f: 520 * p, f2: 260 * p, dur: 0.1, g: 0.1, a: 0.002 });
    return 0.25;
  },
  shake(E, D, t, p) {
    const c = E.ctx, dur = 0.75;
    const src = noiseSource(E), f = c.createBiquadFilter(), am = c.createGain(), env = c.createGain();
    f.type = 'bandpass'; f.Q.value = 0.8;
    f.frequency.setValueAtTime(2400, t); f.frequency.linearRampToValueAtTime(1200, t + dur);
    am.gain.value = 0.5;
    const l = c.createOscillator(), lg = c.createGain();
    l.frequency.setValueAtTime(16, t); l.frequency.linearRampToValueAtTime(10, t + dur);
    lg.gain.value = 0.5; l.connect(lg); lg.connect(am.gain);
    env.gain.value = 0;
    env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(0.4, t + 0.04);
    env.gain.linearRampToValueAtTime(0.4, t + 0.45); env.gain.linearRampToValueAtTime(0, t + dur);
    src.connect(f); f.connect(am); am.connect(env); env.connect(D);
    src.start(t, E.rand() * 3.4); src.stop(t + dur + 0.05); l.start(t); l.stop(t + dur + 0.05);
    track(E, src, f, am, env); track(E, l, lg);
    return dur + 0.05;
  },
  flap(E, D, t, p) {
    tone(E, D, t, { f: 240 * p, f2: 140 * p, dur: 0.07, g: 0.26, type: 'triangle' });
    noiseHit(E, D, t, { f: 1100, q: 2.5, dur: 0.04, g: 0.13 });
    noiseHit(E, D, t + 0.06, { f: 2000, q: 4, dur: 0.03, g: 0.04 });
    tone(E, D, t + 0.13, { f: 200 * p, f2: 120 * p, dur: 0.07, g: 0.18, type: 'triangle' });
    noiseHit(E, D, t + 0.13, { f: 1000, q: 2.5, dur: 0.04, g: 0.09 });
    return 0.25;
  },
  latch(E, D, t, p) {
    noiseHit(E, D, t, { f: 3200, q: 8, dur: 0.02, g: 0.18 });
    tone(E, D, t, { f: 1800 * p, f2: 1500 * p, dur: 0.03, g: 0.1 });
    noiseHit(E, D, t + 0.07, { f: 2000, q: 8, dur: 0.03, g: 0.22 });
    tone(E, D, t + 0.07, { f: 1200 * p, f2: 900 * p, dur: 0.04, g: 0.1 });
    return 0.15;
  },
  doorCreak(E, D, t, p) {
    const c = E.ctx, dur = 1.1, osc = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
    osc.type = 'sawtooth';
    for (let i = 0; i < 28; i++) osc.frequency.setValueAtTime(110 * p * (1 + (i / 28) * 0.4) * (1 + (E.rand() - 0.5) * 0.14), t + i * 0.04);
    f.type = 'bandpass'; f.Q.value = 7;
    f.frequency.setValueAtTime(600, t); f.frequency.linearRampToValueAtTime(1100, t + dur);
    g.gain.value = 0;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.3, t + 0.2);
    g.gain.linearRampToValueAtTime(0.26, t + 0.8); g.gain.linearRampToValueAtTime(0, t + dur);
    osc.connect(f); f.connect(g); g.connect(D);
    osc.start(t); osc.stop(t + dur + 0.03); track(E, osc, f, g);
    return dur;
  },
  squeak(E, D, t, p) {
    tone(E, D, t, { f: 950 * p, f2: 1650 * p, dur: 0.07, g: 0.22, a: 0.006, vib: [24, 30] });
    tone(E, D, t + 0.06, { f: 1650 * p, f2: 1200 * p, dur: 0.11, g: 0.22, a: 0.006, vib: [24, 30] });
    return 0.2;
  },
  boing(E, D, t, p) {
    tone(E, D, t, { f: 420 * p, f2: 210 * p, dur: 0.75, g: 0.3, a: 0.004, vib: [14, 55 * p] });
    tone(E, D, t, { f: 840 * p, f2: 420 * p, dur: 0.4, g: 0.07, a: 0.004, type: 'triangle', vib: [14, 100 * p] });
    return 0.8;
  },
  whoosh(E, D, t, p) {
    const c = E.ctx, pn = c.createStereoPanner ? c.createStereoPanner() : null;
    let dst = D;
    if (pn) { pn.pan.setValueAtTime(-0.8, t); pn.pan.linearRampToValueAtTime(0.8, t + 0.9); pn.connect(D); dst = pn; }
    noiseHit(E, dst, t, { f: 300, f2: 2200, q: 1.2, dur: 0.45, g: 0.4, a: 0.15 });
    noiseHit(E, dst, t + 0.4, { f: 2200, f2: 400, q: 1.2, dur: 0.5, g: 0.36, a: 0.01 });
    return 1.0;
  },
  thud(E, D, t, p) {
    tone(E, D, t, { f: 100 * p, f2: 40 * p, dur: 0.3, g: 0.5 });
    noiseHit(E, D, t, { type: 'lowpass', f: 300, q: 0.5, dur: 0.12, g: 0.25 });
    return 0.35;
  },
  tinkle(E, D, t, p) {
    const fs = [2637, 3136, 3951, 4699, 5588];
    for (let i = 0; i < 5; i++) {
      const f = fs[(i * 2 + ((E.rand() * 3) | 0)) % 5] * p, tt = t + i * 0.06 + E.rand() * 0.02;
      tone(E, D, tt, { f, dur: 0.55, g: 0.08, a: 0.002 });
      if (f * 2.76 < 9500) tone(E, D, tt, { f: f * 2.76, dur: 0.2, g: 0.015, a: 0.002 });
    }
    return 1.0;
  },
  crunchLeaves(E, D, t) {
    let tt = t;
    for (let i = 0; i < 9; i++) {
      noiseHit(E, D, tt, { f: R(E, 3000, 5500), q: 1.2, dur: R(E, 0.02, 0.045), g: R(E, 0.08, 0.17), a: 0.002 });
      tt += R(E, 0.03, 0.05);
    }
    return tt - t + 0.05;
  },
  crunchSnow(E, D, t, p) {
    let tt = t;
    for (let i = 0; i < 6; i++) {
      noiseHit(E, D, tt, { f: R(E, 1000, 1700) * p, q: 1.5, dur: R(E, 0.035, 0.06), g: R(E, 0.1, 0.17), a: 0.003 });
      tt += R(E, 0.035, 0.06);
    }
    tone(E, D, t, { f: 110 * p, f2: 80 * p, dur: 0.07, g: 0.1 });
    return tt - t + 0.05;
  },
  sprinklerCough(E, D, t, p) {
    noiseHit(E, D, t, { f: 700, f2: 300, q: 0.8, dur: 0.15, g: 0.2, a: 0.01 });
    noiseHit(E, D, t + 0.18, { f: 1500, q: 1, dur: 0.1, g: 0.14, a: 0.01 });
    noiseHit(E, D, t + 0.32, { f: 2500, f2: 1200, q: 1, dur: 0.25, g: 0.2, a: 0.05 });
    tone(E, D, t, { f: 180 * p, f2: 120 * p, dur: 0.3, g: 0.07, vib: [25, 30] });
    return 0.65;
  },
  frogJump(E, D, t, p) {
    tone(E, D, t, { f: 260 * p, f2: 620 * p, dur: 0.09, g: 0.22, a: 0.004 });
    tone(E, D, t + 0.1, { f: 600 * p, f2: 250 * p, dur: 0.11, g: 0.22, a: 0.003 });
    noiseHit(E, D, t + 0.1, { f: 2500, q: 3, dur: 0.03, g: 0.05 });
    return 0.3;
  },
  wingFlap(E, D, t, p, o) {
    const big = o.size === 'pigeon';
    const n = big ? 7 : 5;
    let tt = t;
    for (let i = 0; i < n; i++) {
      const gap = big ? 0.075 + i * 0.012 : 0.05;
      noiseHit(E, D, tt, { f: big ? 900 : 1800, q: big ? 0.8 : 1.5, dur: big ? 0.1 : 0.05, g: (big ? 0.2 : 0.2) * (1 - i * 0.07), a: 0.008 });
      if (big && i % 2 === 0) tone(E, D, tt, { f: 300 * p, f2: 150 * p, dur: 0.05, g: 0.06 });
      tt += gap;
    }
    return tt - t + 0.12;
  },
  petal(E, D, t, p) {
    tone(E, D, t, { f: 2000 * p, f2: 1500 * p, dur: 0.03, g: 0.09, a: 0.002 });
    noiseHit(E, D, t, { type: 'highpass', f: 4500, dur: 0.015, g: 0.03, a: 0.002 });
    return 0.05;
  },
  sneeze(E, D, t, p) {
    noiseHit(E, D, t, { f: 4200, q: 1.2, dur: 0.08, g: 0.1, a: 0.02 });
    tone(E, D, t + 0.05, { f: 900 * p, f2: 1650 * p, dur: 0.13, g: 0.17, a: 0.01, type: 'triangle' });
    return 0.25;
  },
  kick(E, D, t, p) {
    let tt = t;
    for (let i = 0; i < 10; i++) {
      tone(E, D, tt, { f: 125 * p, f2: 70 * p, dur: 0.06, g: 0.2 * (0.7 + E.rand() * 0.3) });
      noiseHit(E, D, tt, { type: 'lowpass', f: 500, q: 0.5, dur: 0.03, g: 0.07 });
      tt += 0.11 - i * 0.005;
    }
    return tt - t + 0.05;
  },
  lick(E, D, t) {
    for (let i = 0; i < 4; i++) {
      const tt = t + i * 0.11;
      noiseHit(E, D, tt, { f: 2800, q: 4, dur: 0.05, g: 0.16, a: 0.01 });
      noiseHit(E, D, tt + 0.03, { type: 'highpass', f: 5000, dur: 0.03, g: 0.05, a: 0.005 });
      if (i < 3) noiseHit(E, D, tt + 0.05, { f: 4000, f2: 2500, q: 1, dur: 0.07, g: 0.07, a: 0.02 });
    }
    return 0.55;
  },
  // eating from a bowl: soft little crunches, a wet smack now and then (kibble, quietly)
  eat(E, D, t, p) {
    let tt = t;
    for (let i = 0; i < 8; i++) {
      noiseHit(E, D, tt, { f: 1700 + E.rand() * 800, q: 1.3, dur: 0.045, g: 0.09 * (0.7 + E.rand() * 0.5), a: 0.004 });
      tone(E, D, tt, { f: 170 * p, f2: 110 * p, dur: 0.045, g: 0.05, a: 0.004 });
      if (i % 3 === 2) noiseHit(E, D, tt + 0.05, { type: 'highpass', f: 4200, dur: 0.025, g: 0.03, a: 0.004 });
      tt += 0.11 + E.rand() * 0.07;
    }
    return tt - t + 0.1;
  },
  fork(E, D, t, p) {
    [1900, 2000, 1800].forEach((f0, i) => {
      const tt = t + i * 0.2 + (E.rand() - 0.5) * 0.02, f = f0 * p;
      [[1, 1, 0.35], [2.35, 0.5, 0.25], [3.9, 0.3, 0.15]].forEach(([r, a, d]) =>
        tone(E, D, tt, { f: f * r, dur: d, g: 0.12 * a, a: 0.002 }));
      noiseHit(E, D, tt, { f: 4500, q: 2, dur: 0.012, g: 0.04, a: 0.002 });
    });
    return 0.9;
  },
  // a magpie's harsh rattling laugh: "chak-chak-chak-chakk"
  magpie(E, D, t, p) {
    const c = E.ctx;
    const n = 5 + ((E.rand() * 3) | 0);
    let tt = t;
    for (let i = 0; i < n; i++) {
      const osc = c.createOscillator(), bp = c.createBiquadFilter(), g = c.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(980 * p * (1 + (E.rand() - 0.5) * 0.1), tt);
      osc.frequency.exponentialRampToValueAtTime(620 * p, tt + 0.07);
      bp.type = 'bandpass'; bp.frequency.value = 1700; bp.Q.value = 2.5;
      g.gain.value = 0;
      g.gain.setValueAtTime(0, tt); g.gain.linearRampToValueAtTime(0.1, tt + 0.008); g.gain.exponentialRampToValueAtTime(1e-4, tt + 0.085);
      osc.connect(bp); bp.connect(g); g.connect(D);
      osc.start(tt); osc.stop(tt + 0.1); track(E, osc, bp, g);
      noiseHit(E, D, tt, { f: 3000, q: 1.5, dur: 0.04, g: 0.04, a: 0.004 });
      tt += 0.085 + E.rand() * 0.03 + (i > n - 3 ? 0.03 : 0);
    }
    return tt - t + 0.1;
  },
  // a thin branch taking weight: a low wooden creak
  branchCreak(E, D, t, p) {
    const c = E.ctx, dur = 0.55, osc = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
    osc.type = 'sawtooth';
    for (let i = 0; i < 12; i++) osc.frequency.setValueAtTime(150 * p * (1 - (i / 12) * 0.3) * (1 + (E.rand() - 0.5) * 0.2), t + i * 0.045);
    f.type = 'bandpass'; f.Q.value = 6;
    f.frequency.setValueAtTime(520, t); f.frequency.linearRampToValueAtTime(380, t + dur);
    g.gain.value = 0;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.16, t + 0.1); g.gain.linearRampToValueAtTime(0, t + dur);
    osc.connect(f); f.connect(g); g.connect(D);
    osc.start(t); osc.stop(t + dur + 0.03); track(E, osc, f, g);
    return dur;
  },
  // leaves brushed past
  leafRustle(E, D, t) {
    for (let i = 0; i < 6; i++) noiseHit(E, D, t + i * 0.05 + E.rand() * 0.03, { f: 3600 + E.rand() * 1500, q: 1.1, dur: 0.07, g: 0.07 * (1 - i * 0.1), a: 0.012 });
    return 0.45;
  },
};

export const SFX_NAMES = Object.keys(sfxDefs);

// Play one named effect at audio time t. opts: { volume, pitch, pan, surface, size }.
// Returns its approximate duration in seconds, or -1 if the name is unknown.
export function playSfx(E, D, name, t, opts = {}) {
  const def = sfxDefs[name];
  if (!def) return -1;
  const out = E.ctx.createGain();
  out.gain.value = opts.volume == null ? 1 : opts.volume;
  if (opts.far) {
    // a long way off, through walls: the top taken off it (the shed hears the Song from up the garden)
    const lp = E.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = typeof opts.far === 'number' ? opts.far : 900;
    lp.Q.value = 0.5;
    out.connect(lp);
    lp.connect(panTo(E, D, opts.pan));
  } else out.connect(panTo(E, D, opts.pan));
  const p = (opts.pitch || 1) * (1 + (E.rand() - 0.5) * 0.06);
  // recorded version when it is loaded and enabled; otherwise (not loaded, failed, switched off) the synth
  const sd = sampleSfx[name];
  if (sd && samplesUsable(E)) { let r = null; try { r = sd(E, out, t, p, opts); } catch (e) { r = null; } if (r) return r; }
  return def(E, out, t, p, opts) || 0.5;
}

// ------------------------------------------------------------------- loops
// Handle: { update(opts), tick(until), stop(fade) }; D is the destination bus.
export function startLoop(E, name, D, opts = {}) {
  const c = E.ctx, now = c.currentTime, vol = opts.volume == null ? 1 : opts.volume;
  const fadeStop = (out, h, fade) => {
    const t = c.currentTime;
    out.gain.cancelScheduledValues(t);
    out.gain.setValueAtTime(out.gain.value, t);
    out.gain.linearRampToValueAtTime(0, t + fade);
    h.stop(t + fade + 0.05);
  };
  if (name === 'fur') {
    // A hand moving through the coat. Keep one very soft filtered
    // noise source per stroke and let its grain follow the hand speed.
    const h = noiseBed(E, 'bandpass', 980, .42, 0);
    h.out.connect(D);
    const update = ({volume}) => {
      h.out.gain.setTargetAtTime(.019 * volume, c.currentTime, .041);
      h.flt.frequency.setTargetAtTime(490 + 1270 * volume, c.currentTime, .064);
    };
    update(opts);
    return { update, tick() {}, stop(fade = .095) { fadeStop(h.out, h.src, fade); } };
  }
  if (name === 'purr') {
    const hs = purrSample(E, D), h = hs || purrNodes(E, D), g = h.out.gain, peak = hs ? 0.2 * PURR_LEVEL : 0.2;
    if (opts.stutter) {
      // a first purr: it starts at once, small and rattly, and keeps stopping (uneven bursts with gaps, for half a minute)
      let t = now + 0.005;
      g.setValueAtTime(0, now);
      while (t < now + 30) {
        const on = 0.3 + E.rand() * 0.9, off = 0.12 + E.rand() * 0.5, lv = peak * vol * (0.55 + 0.45 * E.rand());
        g.linearRampToValueAtTime(lv, t + 0.04);
        g.setValueAtTime(lv * (0.7 + 0.3 * E.rand()), t + on * 0.6);
        g.linearRampToValueAtTime(lv, t + on - 0.05);
        g.linearRampToValueAtTime(0, t + on);
        g.setValueAtTime(0, t + on + off);
        t += on + off;
      }
      return { update() {}, tick() {}, stop(fade = 0.1) { fadeStop(h.out, h, fade); } };
    }
    g.setValueAtTime(0, now); g.linearRampToValueAtTime(peak * vol, now + 0.7);
    return {
      update(o) { g.setTargetAtTime(peak * (o.volume == null ? 1 : o.volume), c.currentTime, 0.2); },
      tick() {}, stop(fade = 0.6) { fadeStop(h.out, h, fade); },
    };
  }
  if (name === 'wind') {
    const h = windNodes(E, D, opts.strength == null ? 0.5 : opts.strength), g = h.out.gain;
    const base = g.value;
    g.setValueAtTime(0, now); g.linearRampToValueAtTime(base * vol, now + 1.0);
    return {
      update(o) { if (o.strength != null) h.set(o.strength); }, tick() {},
      stop(fade = 1.0) { fadeStop(h.out, h, fade); },
    };
  }
  if (name === 'sprinkler') {
    // the water's hiss only: the tck of the head and the whip of the arm are one-shots the game plays as the jet really moves
    const hiss = noiseBed(E, 'bandpass', 5500, 0.8, 0), out = c.createGain();
    hiss.out.connect(out); out.connect(D);
    hiss.out.gain.value = 0.035;
    out.gain.value = 0;
    out.gain.setValueAtTime(0, now); out.gain.linearRampToValueAtTime(vol, now + 0.4);
    let cur = vol;
    const h = {
      stop(at) { try { hiss.src.stop(at); } catch (e) { /* stopped */ } },
      update(o) { if (o.volume != null && Math.abs(o.volume - cur) > 0.01) { cur = o.volume; out.gain.setTargetAtTime(cur, c.currentTime, 0.15); } },
      tick() {},
    };
    const oldStop = h.stop;
    h.stop = (fade = 0.5) => { fadeStop(out, { stop: oldStop }, fade); };
    return h;
  }
  return null;
}

// ------------------------------------------------------------------- voice
export const VOICES = {
  // (texture under the text, not a feature: low, soft-edged and sparse)
  phoebus: { f: 150, st: 4, dur: 0.08, g: 0.03, kind: 'round', step: [3, 3] },
  pip: { f: 520, st: 5, dur: 0.05, g: 0.026, kind: 'bright', step: [3, 3] },
  conker: { f: 1400, st: 4, dur: 0.04, g: 0.026, kind: 'breathy', step: [3, 3] },
  human: { f: 112, st: 3, dur: 0.1, g: 0.028, kind: 'murmur', step: [3, 4] },
};

// Deterministic contour for a line of text: [{ t, f, g, dur }] (t = seconds from line start).
export function voiceTimeline(who, text, cps = 38) {
  const V = VOICES[who] || VOICES.human, out = [];
  text = String(text || '');
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0;
  const rn = () => { h = (Math.imul(h, 1664525) + 1013904223) >>> 0; return h / 4294967296; };
  const phase = rn(), len = Math.max(1, text.length);
  const trimmed = text.trim(), question = /\?["')\]]*$/.test(trimmed), excl = /!["')\]]*$/.test(trimmed);
  let skip = 0, lastComma = false, n = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (!/[a-z0-9]/i.test(ch)) { lastComma = lastComma || ch === ','; continue; }
    if (skip-- > 0) continue;
    skip = V.step[n % V.step.length] - 1 + (rn() < 0.25 ? 1 : 0); n++;
    const u = i / len;
    let st = V.st * 0.55 * Math.sin(2 * Math.PI * (u * 1.15 + phase)) + (rn() - 0.5) * V.st * 0.6;
    if (/[aeiou]/i.test(ch)) st += 0.8;
    if (lastComma) { st += 1.2; lastComma = false; }
    if (question && u > 0.62) st += ((u - 0.62) / 0.38) * 6;
    if (excl) st += 1.5 * u;
    if (!question && !excl && u > 0.7) st -= ((u - 0.7) / 0.3) * 4;
    out.push({ t: i / cps, f: V.f * Math.pow(2, st / 12), g: V.g * (excl ? 1.2 : 1) * (0.85 + rn() * 0.3), dur: V.dur * (0.9 + rn() * 0.25) });
  }
  return out;
}

export function playBlip(E, D, who, t, f, g, dur) {
  const V = VOICES[who] || VOICES.human, c = E.ctx;
  switch (V.kind) {
    case 'round':
      tone(E, D, t, { f, f2: f * 0.97, dur, g, a: 0.022, lp: 900 });
      break;
    case 'bright':
      tone(E, D, t, { f: f * 0.96, f2: f * 1.03, dur, g, a: 0.018, lp: 1600 });
      break;
    case 'breathy':
      tone(E, D, t, { f, dur, g: g * 0.6, a: 0.008 });
      noiseHit(E, D, t, { f: f * 1.4, q: 4, dur, g: g * 1.2, a: 0.01 });
      break;
    default: { // murmur: a soft vowel-ish saw through a lowpass
      const o = c.createOscillator(), lp = c.createBiquadFilter(), bp = c.createBiquadFilter(), gn = c.createGain();
      o.type = 'sawtooth'; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 0.93, t + dur);
      lp.type = 'lowpass'; lp.frequency.value = 520;
      bp.type = 'peaking'; bp.frequency.value = 480; bp.gain.value = 6;
      ad(gn.gain, t, g * 0.9, 0.02, dur);
      o.connect(lp); lp.connect(bp); bp.connect(gn); gn.connect(D);
      o.start(t); o.stop(t + dur + 0.03); track(E, o, lp, bp, gn);
    }
  }
}
