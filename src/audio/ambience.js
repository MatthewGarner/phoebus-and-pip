// Procedural ambience beds and garden-bird calls. Stylised: each call suggests its
// species with short sine/triangle chirps, pitch glides and tremolo; none imitate.
import { track, noiseBed, noiseHit, lfo, panTo, tone } from './graph.js';
import { windNodes } from './sfx.js';
import { birdSample } from './samples.js';

const R = (E, a, b) => a + E.rand() * (b - a);

// One glidey note. f0 -> f1 (optional mid-point fm). o: type, a, rel, vib [Hz, frac], trem [Hz, depth], h2, decay
function chirp(E, D, t, f0, f1, dur, g, o = {}) {
  const c = E.ctx;
  let dst = D;
  const extra = [];
  if (o.trem) {
    const tg = c.createGain(), l = c.createOscillator(), lg = c.createGain();
    tg.gain.value = 1 - o.trem[1] / 2; lg.gain.value = o.trem[1] / 2; l.frequency.value = o.trem[0];
    l.connect(lg); lg.connect(tg.gain); tg.connect(D); l.start(t); l.stop(t + dur + 0.03);
    track(E, l, lg); dst = tg; extra.push(tg);
  }
  const a = o.a == null ? Math.min(0.008, dur * 0.3) : o.a, rel = o.rel == null ? Math.min(0.02, dur * 0.4) : o.rel;
  const parts = o.h2 ? [[1, 1], [2, o.h2]] : [[1, 1]];
  for (const [m, amp] of parts) {
    const osc = c.createOscillator(), gn = c.createGain();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(f0 * m, t);
    if (o.fm) osc.frequency.exponentialRampToValueAtTime(o.fm * m, t + dur * 0.5);
    if (f1 !== f0 || o.fm) osc.frequency.exponentialRampToValueAtTime(f1 * m, t + dur);
    if (o.vib) {
      const l = c.createOscillator(), lg = c.createGain();
      l.frequency.value = o.vib[0]; lg.gain.value = f0 * m * o.vib[1];
      l.connect(lg); lg.connect(osc.frequency); l.start(t); l.stop(t + dur + 0.03); track(E, l, lg);
    }
    gn.gain.value = 0;
    gn.gain.setValueAtTime(0, t);
    gn.gain.linearRampToValueAtTime(g * amp, t + a);
    if (o.decay) gn.gain.exponentialRampToValueAtTime(1e-4, t + dur);
    else { gn.gain.setValueAtTime(g * amp, t + dur - rel); gn.gain.linearRampToValueAtTime(0, t + dur); }
    osc.connect(gn); gn.connect(dst);
    osc.start(t); osc.stop(t + dur + 0.03);
    track(E, osc, gn, ...extra);
  }
}

// --------------------------------------------------------------- the birds
export const BIRDS = {
  // thin, sweet, wandering warble of quick high notes
  robin(E, D, t) {
    const r = E.rand; let tt = t;
    chirp(E, D, tt, 6000, 5100, 0.06, 0.5); tt += 0.11;
    const n = 10 + ((r() * 6) | 0); let hi = r() < 0.5;
    for (let i = 0; i < n; i++) {
      if (r() < 0.3) hi = !hi;
      const base = hi ? R(E, 4200, 6200) : R(E, 2600, 3800), dur = R(E, 0.04, 0.09);
      chirp(E, D, tt, base, base * Math.pow(2, (r() - 0.5) * 0.5), dur, 0.45 + 0.55 * r());
      tt += dur + R(E, 0.012, 0.05) + (r() < 0.12 ? 0.09 : 0);
    }
    return tt - t;
  },
  // slow, mellow, fluty phrases, then a faint high flourish
  blackbird(E, D, t) {
    const r = E.rand; let tt = t, f = R(E, 1800, 2600);
    const n = 4 + ((r() * 3) | 0);
    for (let i = 0; i < n; i++) {
      f = Math.min(3000, Math.max(1500, f * Math.pow(2, (r() - 0.5) * 0.5)));
      const dur = R(E, 0.2, 0.45);
      chirp(E, D, tt, f, f * Math.pow(2, (r() - 0.55) * 0.7), dur, 1, { vib: [6, 0.015], h2: 0.12, a: 0.04, rel: 0.08 });
      tt += dur + R(E, 0.05, 0.14);
    }
    tt += 0.05;
    for (let i = 0; i < 5; i++) { const fh = R(E, 3800, 4800); chirp(E, D, tt, fh, fh * 0.92, 0.04, 0.3); tt += 0.06; }
    return tt - t;
  },
  // "tsee-tsee-tsu-hu-hu"
  blueTit(E, D, t) {
    let tt = t;
    for (let i = 0; i < 2; i++) { chirp(E, D, tt, 6800, 7900, 0.1, 0.55, { fm: 7600 }); tt += 0.17; }
    chirp(E, D, tt, 5400, 4700, 0.06, 0.55); tt += 0.1;
    for (let i = 0; i < 4; i++) { chirp(E, D, tt, 3900 - i * 120, 3500 - i * 120, 0.035, 0.6); tt += 0.065; }
    return tt - t;
  },
  // fast tinkling twitter
  goldfinch(E, D, t) {
    const r = E.rand, set = [3000, 3800, 4600, 5600]; let tt = t, k = 1;
    const n = 15 + ((r() * 10) | 0);
    for (let i = 0; i < n; i++) {
      if (r() < 0.7) k = (r() * 4) | 0;
      const f = set[k] * (1 + (r() - 0.5) * 0.08), dur = R(E, 0.03, 0.05);
      chirp(E, D, tt, f, f * 1.12, dur, 0.5 * (1 - (i / n) * 0.4) + 0.2 * r());
      tt += dur + R(E, 0.012, 0.025);
    }
    return tt - t;
  },
  // simple and cheerful: "cheep, cheep-chirrup"
  sparrow(E, D, t) {
    let tt = t;
    const reps = 1 + ((E.rand() * 2) | 0);
    for (let i = 0; i < reps; i++) {
      chirp(E, D, tt, 2800, 3300, 0.11, 0.9, { type: 'triangle', fm: 3400, h2: 0.1 }); tt += 0.4;
      chirp(E, D, tt, 2600, 3100, 0.1, 0.8, { type: 'triangle', h2: 0.1 }); tt += 0.17;
      chirp(E, D, tt, 2300, 2800, 0.08, 0.8, { type: 'triangle', trem: [38, 0.6] }); tt += 0.09;
      chirp(E, D, tt, 3200, 2400, 0.1, 0.8, { type: 'triangle' }); tt += 0.5;
    }
    return tt - t;
  },
  // a tawny owl's single soft "hoo" (Autumn: something in the pear tree says who), for a scene to time
  owl(E, D, t) {
    chirp(E, D, t, 430 * 1.03, 430 * 0.95, 0.62, 0.9, { vib: [5, 0.012], h2: 0.25, a: 0.08, rel: 0.18 });
    return 0.8;
  },
  // a low breathy five-note coo, twice: "coo-COO-coo, coo-coo"
  pigeon(E, D, t) {
    const notes = [[0, 0.2, 0.55, 470], [0.28, 0.38, 1, 530], [0.74, 0.22, 0.65, 480], [1.25, 0.2, 0.55, 470], [1.55, 0.5, 0.75, 440]];
    let end = 0;
    for (let rep = 0; rep < 2; rep++) {
      for (const [o, d, lv, f] of notes) {
        const tt = t + rep * 3.1 + o;
        chirp(E, D, tt, f * 0.93, f, d, lv, { vib: [5, 0.01], h2: 0.3, a: 0.05, rel: 0.1 });
        end = Math.max(end, rep * 3.1 + o + d);
      }
    }
    return end;
  },
};
const BIRD_ALIASES = {
  robin: 'robin', blackbird: 'blackbird', bluetit: 'blueTit', goldfinch: 'goldfinch',
  sparrow: 'sparrow', housesparrow: 'sparrow', pigeon: 'pigeon', woodpigeon: 'pigeon', owl: 'owl', tawnyowl: 'owl',
};
const BIRD_GAIN = { robin: 0.07, blackbird: 0.09, blueTit: 0.05, goldfinch: 0.06, sparrow: 0.07, pigeon: 0.08, owl: 0.09 };
export const BIRD_NAMES = Object.keys(BIRDS);
export const birdKey = (s) => BIRD_ALIASES[String(s).toLowerCase().replace(/[^a-z]/g, '')] || null;

// Play one call. o: pan, volume, lp (muffle).
export function callBird(E, D, species, t, o = {}) {
  const key = birdKey(species);
  if (!key) return -1;
  const sd = birdSample(E, D, key, t, o);
  if (sd) return sd;
  const c = E.ctx, out = c.createGain();
  out.gain.value = BIRD_GAIN[key] * (o.volume == null ? 1 : o.volume);
  let dst = panTo(E, D, o.pan == null ? R(E, -0.8, 0.8) : o.pan);
  if (o.lp) { const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = o.lp; lp.connect(dst); dst = lp; }
  out.connect(dst);
  return BIRDS[key](E, out, t);
}

// ------------------------------------------------------------- other voices
function bee(E, D, t) {
  const c = E.ctx, dur = R(E, 4, 6), osc = c.createOscillator(), lp = c.createBiquadFilter(), g = c.createGain();
  const pan = c.createStereoPanner ? c.createStereoPanner() : null, dir = E.rand() < 0.5 ? -1 : 1;
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(135, t); osc.frequency.linearRampToValueAtTime(168, t + dur * 0.45); osc.frequency.linearRampToValueAtTime(118, t + dur);
  lp.type = 'lowpass'; lp.frequency.value = 650; lp.Q.value = 2;
  g.gain.value = 0;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.045, t + dur * 0.45); g.gain.linearRampToValueAtTime(0, t + dur);
  const w = c.createOscillator(), wg = c.createGain(); // flight wobble
  w.frequency.value = 5.5; wg.gain.value = 0.012; w.connect(wg); wg.connect(g.gain);
  osc.connect(lp); lp.connect(g);
  if (pan) { pan.pan.setValueAtTime(-0.7 * dir, t); pan.pan.linearRampToValueAtTime(0.7 * dir, t + dur); g.connect(pan); pan.connect(D); } else g.connect(D);
  osc.start(t); osc.stop(t + dur + 0.05); w.start(t); w.stop(t + dur + 0.05);
  track(E, osc, lp, g, pan); track(E, w, wg);
  return dur;
}

function cluck(E, D, t, g, f) {
  const c = E.ctx, osc = c.createOscillator(), bp = c.createBiquadFilter(), lp = c.createBiquadFilter(), gn = c.createGain();
  osc.type = 'sawtooth'; osc.frequency.setValueAtTime(f * 1.3, t); osc.frequency.exponentialRampToValueAtTime(f * 0.85, t + 0.09);
  bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 2.5; lp.type = 'lowpass'; lp.frequency.value = 1500;
  gn.gain.value = 0;
  gn.gain.setValueAtTime(0, t); gn.gain.linearRampToValueAtTime(g, t + 0.012); gn.gain.exponentialRampToValueAtTime(1e-4, t + 0.11);
  osc.connect(bp); bp.connect(lp); lp.connect(gn); gn.connect(D);
  osc.start(t); osc.stop(t + 0.14); track(E, osc, bp, lp, gn);
}
function hens(E, D, t) {
  const out = E.ctx.createGain(); out.gain.value = 1;
  out.connect(panTo(E, D, R(E, -0.9, 0.9)));
  const n = 3 + ((E.rand() * 4) | 0); let tt = t;
  for (let i = 0; i < n; i++) { cluck(E, out, tt, 0.05, R(E, 300, 380)); tt += R(E, 0.14, 0.22); }
  tt += 0.05;
  const c = E.ctx, osc = c.createOscillator(), lp = c.createBiquadFilter(), gn = c.createGain();
  osc.type = 'sawtooth'; osc.frequency.setValueAtTime(260, tt); osc.frequency.linearRampToValueAtTime(400, tt + 0.35);
  lp.type = 'lowpass'; lp.frequency.value = 1200;
  gn.gain.value = 0;
  gn.gain.setValueAtTime(0, tt); gn.gain.linearRampToValueAtTime(0.04, tt + 0.04); gn.gain.linearRampToValueAtTime(0, tt + 0.36);
  osc.connect(lp); lp.connect(gn); gn.connect(out); osc.start(tt); osc.stop(tt + 0.4); track(E, osc, lp, gn);
  return tt - t + 0.4;
}

function dog(E, D, t) {
  const c = E.ctx, out = c.createGain(), lp = c.createBiquadFilter();
  out.gain.value = 1; lp.type = 'lowpass'; lp.frequency.value = 1100; out.connect(lp); lp.connect(panTo(E, D, R(E, -0.9, 0.9)));
  const n = 2 + ((E.rand() * 2) | 0); let tt = t;
  for (let i = 0; i < n; i++) {
    const osc = c.createOscillator(), bp = c.createBiquadFilter(), gn = c.createGain();
    osc.type = 'sawtooth'; osc.frequency.setValueAtTime(270, tt); osc.frequency.exponentialRampToValueAtTime(170, tt + 0.17);
    bp.type = 'bandpass'; bp.frequency.value = 700; bp.Q.value = 2;
    gn.gain.value = 0;
    gn.gain.setValueAtTime(0, tt); gn.gain.linearRampToValueAtTime(0.05, tt + 0.02); gn.gain.exponentialRampToValueAtTime(1e-4, tt + 0.2);
    osc.connect(bp); bp.connect(gn); gn.connect(out); osc.start(tt); osc.stop(tt + 0.24); track(E, osc, bp, gn);
    tt += R(E, 0.4, 0.55);
  }
  return tt - t;
}

// tawny owl: "hoo... hu, huhuhooo"
function owl(E, D, t) {
  const out = E.ctx.createGain(); out.gain.value = 0.09; out.connect(panTo(E, D, R(E, -0.7, 0.7)));
  const hoo = (tt, d, f, lv, tr) => chirp(E, out, tt, f * 1.03, f * 0.96, d, lv, { vib: [tr ? 8 : 5, tr ? 0.025 : 0.01], h2: 0.25, a: 0.08, rel: 0.15 });
  hoo(t, 0.6, 430, 0.9);
  hoo(t + 1.9, 0.14, 400, 0.6);
  hoo(t + 2.2, 0.12, 410, 0.6);
  hoo(t + 2.4, 0.13, 410, 0.6);
  hoo(t + 2.7, 0.9, 400, 1, true);
  return 3.7;
}

// -------------------------------------------------------------------- beds
function sched(E, specs, rate, t0) {
  const items = specs.map((s) => ({ s, next: t0 + R(E, s.first[0], s.first[1]) / (s.fixed ? 1 : rate) }));
  return (until) => {
    const now = E.ctx.currentTime;
    for (const it of items) {
      for (let guard = 0; it.next < until && guard < 400; guard++) {
        it.s.fn(Math.max(it.next, now));
        it.next += R(E, it.s.gap[0], it.s.gap[1]) / (it.s.fixed ? 1 : rate);
      }
    }
  };
}

function pick(E, table) {
  let x = E.rand() * table.reduce((s, e) => s + e[1], 0);
  for (const [k, w] of table) { if ((x -= w) <= 0) return k; }
  return table[0][0];
}

function makeBed(E, D) {
  const out = E.ctx.createGain();
  out.gain.value = 1; out.connect(D);
  const srcs = [], extras = [];
  return {
    out, srcs, extras,
    bed(type, f, q, g) { const b = noiseBed(E, type, f, q, g); b.out.connect(out); srcs.push(b.src); return b; },
    stop(at) { for (const s of srcs) { try { s.stop(at); } catch (e) { /* stopped */ } } for (const h of extras) h.stop(at); },
  };
}

function birdBed(E, D, o, summer) {
  const B = makeBed(E, D);
  const room = B.bed('lowpass', 380, 0.3, o.quiet ? 0.04 : 0.05);
  srcsLfo(B, lfo(E, 0.07, 0.015, room.out.gain));
  B.bed('highpass', 3500, 0.5, 0.004);
  let busy = 0;
  const birds = [['robin', 22], ['blackbird', 20], ['blueTit', 14], ['goldfinch', 14], ['sparrow', 16], ['pigeon', 14]];
  const specs = [{
    first: [0.8, 2.5], gap: [2.5, 7],
    fn(t) { if (t < busy) t = busy + R(E, 0.3, 1.5); busy = t + callBird(E, B.out, pick(E, birds), t, { volume: R(E, 0.55, 1) * (o.quiet ? 0.55 : 1) }); },
  }];
  if (summer) {
    specs.push({ first: [6, 14], gap: [20, 50], fn: (t) => bee(E, B.out, t) });
    specs.push({ first: [8, 20], gap: [25, 70], fn: (t) => hens(E, B.out, t) });
  }
  B.tick = sched(E, specs, o.rate || 1, E.ctx.currentTime);
  return B;
}
const srcsLfo = (B, l) => B.srcs.push(l);

function rustleChain(E, B, level) {
  const b = noiseBed(E, 'bandpass', 4200, 1, 0), rg = b.out;
  rg.gain.value = 0.0001; rg.connect(B.out); B.srcs.push(b.src);
  return (t) => {
    const d = R(E, 0.03, 0.07), pk = level * R(E, 0.25, 1);
    rg.gain.setValueAtTime(0.0001, t); rg.gain.linearRampToValueAtTime(pk, t + 0.006); rg.gain.linearRampToValueAtTime(0.0001, t + 0.006 + d);
  };
}

const BEDS = {
  springMorning: (E, D, o) => birdBed(E, D, o, false),
  summerDay: (E, D, o) => birdBed(E, D, o, true),
  // the same garden at the end of the day: the birds are quieter and further apart, and there are no bees
  summerEvening: (E, D, o) => birdBed(E, D, { ...o, rate: 0.3, quiet: true }, false),
  autumnDusk(E, D, o) {
    const B = makeBed(E, D);
    const w = windNodes(E, B.out, 0.42); B.extras.push(w); w.out.gain.value = 0.03 + 0.34 * 0.42;
    const rustle = rustleChain(E, B, 0.05);
    B.tick = sched(E, [
      { first: [0.2, 1], gap: [0.1, 0.4], fn: rustle },
      { first: [3, 8], gap: [14, 35], fn: (t) => callBird(E, B.out, 'robin', t, { volume: 0.9 }) },
      { first: [15, 30], gap: [45, 100], fn: (t) => dog(E, B.out, t) },
    ], o.rate || 1, E.ctx.currentTime);
    return B;
  },
  autumnNight(E, D, o) {
    const B = makeBed(E, D);
    const w = windNodes(E, B.out, 0.65); B.extras.push(w); w.out.gain.value = 0.03 + 0.34 * 0.65;
    const rustle = rustleChain(E, B, 0.04);
    B.tick = sched(E, [
      { first: [0.2, 1], gap: [0.15, 0.8], fn: rustle },
      { first: [4, 9], gap: [40, 90], fn: (t) => owl(E, B.out, t) },
    ], o.rate || 1, E.ctx.currentTime);
    return B;
  },
  winterSnow(E, D, o) {
    const B = makeBed(E, D), c = E.ctx;
    B.bed('lowpass', 180, 0.4, 0.035);
    [3200, 4100, 5300, 6100].forEach((f, i) => {
      const osc = c.createOscillator(), g = c.createGain(), l = lfo(E, 0.05 + i * 0.037, 0.003, g.gain);
      osc.frequency.value = f; g.gain.value = 0.004;
      osc.connect(g); g.connect(B.out); osc.start(); B.srcs.push(osc, l);
    });
    B.tick = sched(E, [
      { first: [3, 6], gap: [28, 60], fn: (t) => callBird(E, B.out, 'robin', t, { volume: 1.4, lp: 3000 }) },
    ], o.rate || 1, E.ctx.currentTime);
    return B;
  },
  indoors(E, D, o) {
    const B = makeBed(E, D), c = E.ctx;
    B.bed('lowpass', 260, 0.4, 0.03);
    const hum = c.createGain(); hum.gain.value = 0.012; hum.connect(B.out);
    const hl = lfo(E, 0.06, 0.003, hum.gain); B.srcs.push(hl);
    [[100.3, 1], [200.7, 0.5], [301.1, 0.25]].forEach(([f, a]) => {
      const osc = c.createOscillator(), g = c.createGain(); osc.frequency.value = f; g.gain.value = a;
      osc.connect(g); g.connect(hum); osc.start(); B.srcs.push(osc);
    });
    let tock = false;
    B.tick = sched(E, [{
      first: [0.2, 0.9], gap: [1, 1], fixed: true,
      fn(t) {
        tock = !tock;
        const f = tock ? 1500 : 2000;
        const tk = c.createGain(); tk.gain.value = 1; tk.connect(B.out);
        noiseHit(E, tk, t, { f, q: 6, dur: 0.012, g: 0.035, a: 0.001 });
        tone(E, tk, t, { f: f * 0.9, dur: 0.012, g: 0.012, a: 0.001 });
      },
    }], o.rate || 1, c.currentTime);
    return B;
  },
};

export const BED_NAMES = Object.keys(BEDS);

// Start a bed into D. Returns { out, tick(until), stop(at) } or null.
export function startBed(E, D, name, o = {}) {
  const f = BEDS[name];
  return f ? f(E, D, o) : null;
}
