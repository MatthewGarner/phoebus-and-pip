// Recorded samples for the cat and bird sounds. A small lazy bank (fetch + decode after the first user
// gesture, never at start-up) and the sample-based versions of the mapped sfx. Every function here returns
// null / false when its sample is not (yet) available, and the caller then plays the synthesised sound, so a
// missing, slow or undecodable file is silent and harmless. Credits: public/audio/CREDITS.md.
import { track, panTo, semis } from './graph.js';

// group -> files under public/audio/. Load order is the order of keys (most-needed first).
export const FILES = {
  phoebus: ['meow_phoebus.wav'],
  dinner: ['dinner_song.wav'],
  purr: ['purr_loop.wav'],
  pip: ['meow_pip.wav'],
  robin: ['robin_1.wav', 'robin_2.wav', 'robin_3.wav'],
  blackbird: ['blackbird_1.wav', 'blackbird_2.wav', 'blackbird_3.wav', 'blackbird_4.wav'],
  blueTit: ['bluetit_1.wav', 'bluetit_2.wav', 'bluetit_3.wav', 'bluetit_4.wav'],
  goldfinch: ['goldfinch_1.wav', 'goldfinch_2.wav', 'goldfinch_3.wav', 'goldfinch_4.wav'],
  sparrow: ['sparrow_1.wav', 'sparrow_2.wav', 'sparrow_3.wav', 'sparrow_4.wav'],
  pigeon: ['pigeon_1.wav', 'pigeon_2.wav', 'pigeon_3.wav'],
};

// Salamander Grand Piano single notes (one every 3 semitones), public/audio/piano/<name>.mp3. midi 60 = C4.
// [name, midi, recorded fundamental in cents vs equal temperament A440 (stretch tuning: sharp in the treble)], measured
// from the files with the strongest of partials 1-3 (FFT peak) in test.js; playback rate cancels it so shifted notes land on the written pitch.
export const PIANO_NOTES = [['A1', 33, -7.5], ['C2', 36, -11.4], ['Ds2', 39, -11.0], ['Fs2', 42, -5.2], ['A2', 45, -5.8], ['C3', 48, -4.0], ['Ds3', 51, -1.9], ['Fs3', 54, -3.1], ['A3', 57, 0.9], ['C4', 60, -0.2],
  ['Ds4', 63, 1.6], ['Fs4', 66, -3.1], ['A4', 69, 0.1], ['C5', 72, 9.2], ['Ds5', 75, 3.1], ['Fs5', 78, 2.7], ['A5', 81, 7.6], ['C6', 84, 7.3], ['Ds6', 87, 6.6], ['Fs6', 90, 13.4]];
export const PIANO_FILES = PIANO_NOTES.map(([n]) => 'piano/' + n + '.mp3');
const PIANO_MAX_SECS = 10.5; // longest written note is the finale fermata (~10 s); also keeps decoded memory modest

// Mono, trimmed, with its own loudness (rms of the first 0.5 s) and onset time, so notes can be levelled.
function preparePiano(ctx, b) {
  const sr = b.sampleRate, n = Math.min(b.length, Math.floor(PIANO_MAX_SECS * sr)), out = ctx.createBuffer(1, n, sr), d = out.getChannelData(0);
  const channels = b.numberOfChannels;
  for (let c = 0; c < channels; c++) {
    const x = b.getChannelData(c);
    for (let i = 0; i < n; i++) d[i] += x[i] / channels;
  }
  const fade = Math.floor(0.4 * sr);
  if (n === Math.floor(PIANO_MAX_SECS * sr)) for (let i = 0; i < fade; i++) d[n - 1 - i] *= i / fade;
  let pk = 0; for (let i = 0; i < n; i++) { const a = Math.abs(d[i]); if (a > pk) pk = a; }
  let on = 0; for (let i = 0; i < n; i++) if (Math.abs(d[i]) > pk * 0.05) { on = i; break; }
  const w = Math.floor(0.5 * sr); let ss = 0; for (let i = on; i < on + w && i < n; i++) ss += d[i] * d[i];
  const rms = Math.sqrt(ss / w) || 1e-3;
  return { buf: out, norm: Math.min(5, Math.max(0.25, 0.07 / rms)), onset: on / sr };
}

const defaultBase = () => {
  let b = '/';
  try { if (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.BASE_URL) b = import.meta.env.BASE_URL; } catch (e) { /* no vite env */ }
  return b.replace(/\/?$/, '/') + 'audio/';
};

function decode(ctx, ab) {
  return new Promise((res, rej) => {
    try {
      const p = ctx.decodeAudioData(ab, res, rej);
      if (p && p.catch) p.catch(rej);
    } catch (e) { rej(e); }
  });
}

// A coarse loudness envelope of a buffer, computed once when it is decoded: rms in 10 ms frames, normalised to its peak
// and lightly smoothed. The game drives mouths, beaks and sound puffs from it, so the picture follows the real recording.
export const ENV_FPS = 100;
export function computeEnv(b) {
  const sr = b.sampleRate, fr = Math.max(1, Math.floor(sr / ENV_FPS)), n = Math.ceil(b.length / fr), d = new Float32Array(n);
  const chs = []; for (let c = 0; c < b.numberOfChannels; c++) chs.push(b.getChannelData(c));
  let pk = 1e-6;
  for (let k = 0; k < n; k++) {
    let s = 0; const i0 = k * fr, i1 = Math.min(b.length, i0 + fr);
    for (const x of chs) for (let i = i0; i < i1; i++) s += x[i] * x[i];
    d[k] = Math.sqrt(s / Math.max(1, (i1 - i0) * chs.length));
    if (d[k] > pk) pk = d[k];
  }
  const o = new Float32Array(n);
  for (let k = 0; k < n; k++) o[k] = Math.min(1, ((d[k - 1] ?? d[k]) * 0.25 + d[k] * 0.5 + (d[k + 1] ?? d[k]) * 0.25) / pk);
  return o;
}

// opts: base (url prefix, default <BASE_URL>audio/), enabled.
export function createBank(ctx, opts = {}) {
  const base = opts.base == null ? defaultBase() : opts.base;
  const bufs = {}, state = {}, last = {}, piano = {};
  const envs = new WeakMap();
  const bank = {
    enabled: opts.enabled !== false,
    base, bufs, state,
    envOf(buf) { return (buf && envs.get(buf)) || null; },
    /** is every file of these groups decoded (or failed)? */
    groupReady(group) { return (FILES[group] || []).every((f) => bufs[f] || (state[f] && state[f].failed)); },
    load(file) {
      if (state[file]) return state[file].p;
      const s = state[file] = { ok: false, failed: false, p: null };
      s.p = Promise.resolve().then(() => fetch(base + file))
        .then((r) => { if (!r.ok) throw new Error('http ' + r.status); return r.arrayBuffer(); })
        .then((ab) => decode(ctx, ab))
        .then((b) => { if (file.indexOf('piano/') === 0) { const pp = preparePiano(ctx, b); piano[file] = pp; b = pp.buf; } else envs.set(b, computeEnv(b)); bufs[file] = b; s.ok = true; })
        .catch(() => { s.failed = true; });
      return s.p;
    },
    // The sampled piano: ready only when all 20 notes decoded (else the synth piano plays).
    async loadPiano() {
      // A single 16-second stereo decode is ~6 MB before trimming. Two
      // concurrent loads overlap fetch and decode without queuing twenty
      // buffers for conversion on the main thread in the same frame.
      let next = 0;
      const loadNotes = async () => {
        while (next < PIANO_FILES.length) await bank.load(PIANO_FILES[next++]);
      };
      await Promise.all([loadNotes(), loadNotes()]);
    },
    pianoReady() { return PIANO_FILES.every((f) => !!piano[f]); },
    pianoFailed() { return PIANO_FILES.some((f) => state[f] && state[f].failed); },
    // nearest recorded note to a (fractional) midi number -> { buf, norm, onset, shift } (shift in semitones)
    pianoNote(midi) {
      let best = null;
      for (const [n, m, c] of PIANO_NOTES) { const dd = Math.abs(midi - m); if (!best || dd < best.d) best = { d: dd, n, m, c }; }
      const p = piano['piano/' + best.n + '.mp3'];
      return p ? { ...p, shift: midi - best.m, rate: Math.pow(2, (midi - best.m - best.c / 100) / 12) } : null;
    },
    loadGroup(group) { return Promise.all((FILES[group] || []).map((f) => bank.load(f))); },
    // Background load of everything, one file at a time, in priority order. Call only after a user gesture.
    // The cats' voices and the purr come first (small, and needed the moment anybody meows: a late one would fall back to the
    // synth mid-scene), then the birds, then the piano (the music plays its synth piano until all of it is in).
    warm() {
      if (bank._warm) return bank._warm;
      const cats = ['phoebus', 'pip', 'dinner', 'purr'];
      let p = Promise.all(cats.flatMap((g) => FILES[g].map((f) => bank.load(f))));
      for (const g of Object.keys(FILES)) if (!cats.includes(g)) for (const f of FILES[g]) p = p.then(() => bank.load(f));
      p = p.then(() => bank.loadPiano());
      return (bank._warm = p);
    },
    // Loaded buffers of a group; starts loading the group if nothing has been asked for yet.
    list(group) {
      const out = [];
      for (const f of FILES[group] || []) { if (bufs[f]) out.push(bufs[f]); else if (!state[f]) bank.load(f); }
      return out;
    },
    one(group) { return bank.list(group)[0] || null; },
    // A random loaded buffer of the group, never the one played last for that group (when there is a choice).
    pick(group, rand = Math.random) {
      const l = bank.list(group);
      if (!l.length) return null;
      let i = Math.floor(rand() * l.length);
      if (l.length > 1 && l[i] === last[group]) i = (i + 1 + Math.floor(rand() * (l.length - 1))) % l.length;
      return (last[group] = l[i]);
    },
  };
  return bank;
}

// ------------------------------------------------------------------ sampled piano
// Soft, warm, upright-in-a-living-room: nearest recorded note, rate-shifted (never more than 1.5 semitones),
// velocity-scaled level with a gentle lowpass that darkens soft notes, ~0.25 s release at the written note-off.
export const PIANO_LEVEL = 1.75;
export function pianoUsable(E) { return !!(E && E.samples && E.samples.enabled && E.samples.pianoOn !== false && E.samples.pianoReady()); }
export function samplePiano(E, D, t, hz, dur, vel) {
  const c = E.ctx, r = E.rand;
  if (E.active > E.cap) return;
  const midi = 69 + 12 * Math.log2(hz / 440), nt = E.samples.pianoNote(midi);
  if (!nt || Math.abs(nt.shift) > 1.5001) return;
  t = Math.max(t + (r() - 0.5) * 0.016, c.currentTime); // same +-8 ms humanise as the synth
  vel *= 1 + (r() - 0.5) * 0.2;                          // and +-10 % velocity
  const v = Math.max(0.05, Math.min(1.2, vel));
  const level = PIANO_LEVEL * nt.norm * Math.pow(v, 1.4);
  const src = c.createBufferSource(), lp = c.createBiquadFilter(), g = c.createGain();
  src.buffer = nt.buf; src.playbackRate.value = nt.rate;
  lp.type = 'lowpass'; lp.Q.value = 0.5; lp.frequency.value = Math.max(hz * 3, 1800 + 4200 * Math.min(1, v));
  const hold = Math.max(dur, 0.3), end = t + hold, rel = 0.25;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(level, t + 0.004);
  g.gain.setValueAtTime(level, end);
  g.gain.exponentialRampToValueAtTime(level * 0.002, end + rel);
  g.gain.setValueAtTime(0, end + rel + 0.001);
  src.connect(lp); lp.connect(g); g.connect(D);
  src.start(t, Math.max(0, nt.onset - 0.004)); // line the attack up with t
  src.stop(end + rel + 0.05);
  track(E, src, lp, g);
}

const usable = (E) => !!(E && E.samples && E.samples.enabled);

// Play part of a buffer. o: rate, glide {from, to, mult} (seconds after start, playback-rate multiplier at `to`),
// off (buffer offset s), len (buffer seconds), g (level), a / r (attack / release, s), hp (highpass Hz).
// Returns the audible length in seconds.
export function playBuf(E, D, t, buf, o = {}) {
  const c = E.ctx, src = c.createBufferSource(), g = c.createGain(), rate = o.rate || 1;
  src.buffer = buf;
  src.playbackRate.setValueAtTime(rate, t);
  let avg = rate;
  if (o.glide) {
    src.playbackRate.setValueAtTime(rate, t + o.glide.from);
    src.playbackRate.linearRampToValueAtTime(rate * o.glide.mult, t + o.glide.to);
    avg = rate * (1 + (o.glide.mult - 1) * 0.15); // the glide lives in the last part of the sound
  }
  const off = o.off || 0, len = Math.min(o.len == null ? buf.duration - off : o.len, buf.duration - off);
  const dur = len / avg, a = Math.min(o.a == null ? 0.004 : o.a, dur * 0.4), r = Math.min(o.r == null ? 0.04 : o.r, dur * 0.6);
  const level = o.g == null ? 1 : o.g;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(level, t + a);
  g.gain.setValueAtTime(level, t + dur - r);
  g.gain.linearRampToValueAtTime(0, t + dur);
  const nodes = [g];
  let n = src;
  if (o.hp) { const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = o.hp; src.connect(hp); n = hp; nodes.push(hp); }
  n.connect(g); g.connect(D);
  src.start(t, off);
  src.stop(t + dur + 0.02);
  track(E, src, ...nodes);
  // what was played, for the caller's picture (mouth, beak, puff): see index.js `cue`
  E._last = { buf, off, avg, rate, dur, t, a, r, glide: o.glide || null };
  return dur;
}

// ------------------------------------------------------------------ sample sfx
// Levels are calibrated so each lands near the loudness of the synthesised sound it replaces.
const LV = { dinner: 0.62, dinnerPip: 0.34, meow: 0.46, pip: 0.3, squeak: 0.33 };
const semi = semis;

export const sampleSfx = {
  dinnerSong(E, D, t, p) {
    const b = E.samples.one('dinner');
    return b && playBuf(E, D, t, b, { rate: p, g: LV.dinner, a: 0.01, r: 0.08 });
  },
  dinnerSongPip(E, D, t, p) {
    const b = E.samples.one('dinner');
    return b && playBuf(E, D, t, b, { rate: p * semi(6), g: LV.dinnerPip, a: 0.008, r: 0.07, hp: 450 });
  },
  meowShort(E, D, t, p) {
    const b = E.samples.one('phoebus');
    return b && playBuf(E, D, t, b, { rate: p * 1.05, len: 0.5, g: LV.meow, a: 0.006, r: 0.14 });
  },
  meowQuestion(E, D, t, p) {
    const b = E.samples.one('phoebus');
    if (!b) return null;
    const len = 0.95, d = len / p;
    return playBuf(E, D, t, b, { rate: p, len, g: LV.meow, a: 0.008, r: 0.12, glide: { from: d * 0.55, to: d * 0.95, mult: 1.14 } });
  },
  meowLong(E, D, t, p) {
    const b = E.samples.one('phoebus');
    return b && playBuf(E, D, t, b, { rate: p * 0.88, g: LV.meow, a: 0.01, r: 0.15 });
  },
  pipMew(E, D, t, p) {
    const b = E.samples.one('pip');
    return b && playBuf(E, D, t, b, { rate: p * semi(7), g: LV.pip, a: 0.006, r: 0.1 });
  },
  pipSqueak(E, D, t, p) {
    const b = E.samples.one('pip');
    return b && playBuf(E, D, t, b, { rate: p * semi(10), len: 0.55, g: LV.squeak, a: 0.004, r: 0.08, hp: 500 });
  },
};

// The purr: a looping buffer through a gain node, same shape as purrNodes: { out, stop(at) }.
export const PURR_LEVEL = 0.95;
// purr_loop.wav is the loop plus 50 ms of its own periodic continuation at each end, because decoding resamples
// and bends the very first/last samples. The loop runs between those pads.
export const PURR_PAD = 1103 / 22050;
export function purrLoopSource(ctx, buf, phase = 0) {
  const src = ctx.createBufferSource(), len = buf.duration - 2 * PURR_PAD;
  src.buffer = buf; src.loop = true; src.loopStart = PURR_PAD; src.loopEnd = PURR_PAD + len;
  return { src, len, offset: PURR_PAD + phase * len };
} // multiplier on the loop's output gain (synth uses 1.0 at the same `peak`)
export function purrSample(E, D) {
  if (!usable(E)) return null;
  const buf = E.samples.one('purr');
  if (!buf) return null;
  const c = E.ctx, out = c.createGain(), { src, offset } = purrLoopSource(c, buf, E.rand());
  out.gain.value = 0;
  src.connect(out); out.connect(D);
  src.start(c.currentTime, offset);
  track(E, src, out);
  return { out, sample: true, stop(at) { try { src.stop(at); } catch (e) { /* stopped */ } } };
}

// ----------------------------------------------------------------------- birds
// Output gain per species, so the recordings sit where the synthesised calls did.
export const BIRD_SAMPLE_GAIN = { robin: 0.43, blackbird: 0.62, blueTit: 0.15, goldfinch: 0.23, sparrow: 0.33, pigeon: 0.25 };

// Returns the phrase length in seconds, or null if no phrase is loaded.
export function birdSample(E, D, key, t, o = {}) {
  if (!usable(E)) return null;
  const b = E.samples.pick(key, E.rand);
  if (!b) return null;
  const c = E.ctx;
  let dst = panTo(E, D, o.pan == null ? (E.rand() * 1.6 - 0.8) : o.pan);
  if (o.lp) { const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = o.lp; lp.connect(dst); dst = lp; }
  return playBuf(E, dst, t, b, { rate: 1 + (E.rand() - 0.5) * 0.03, g: BIRD_SAMPLE_GAIN[key] * (o.volume == null ? 1 : o.volume), a: 0.005, r: 0.03 });
}
export { usable as samplesUsable };
