// Music instruments. Each: (E, D, t, hz, dur, vel) -> schedules a note at audio time t.
import { track, ad, wave, clamp } from './graph.js';
import { pianoUsable, samplePiano } from './samples.js';

const PIANO_WAVE = [0, 1, 0.14, 0.06, 0.012, 0.006, 0.01]; // sine + quiet octave-up + soft 3rd partial

export function synthPiano(E, D, t, hz, dur, vel) {
  const c = E.ctx, r = E.rand;
  if (E.active > E.cap) return;
  t = Math.max(t + (r() - 0.5) * 0.016, c.currentTime); // +-8 ms humanise
  vel *= 1 + (r() - 0.5) * 0.2;                          // +-10 % velocity
  const dec = 1.6 * clamp(Math.sqrt(261.6 / hz), 0.45, 1.6) + 0.3 * Math.max(0, dur - 0.8);
  const f = c.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 0.4;
  f.frequency.setValueAtTime(Math.min(hz * 7, 6000), t);
  f.frequency.exponentialRampToValueAtTime(Math.max(hz * 2, 300), t + dec);
  const g = c.createGain();
  ad(g.gain, t, 0.26 * vel, 0.008, dec, 1e-3);
  f.connect(g); g.connect(D);
  const pw = wave(E, 'piano', PIANO_WAVE);
  for (const cents of [-4, 4]) {
    const o = c.createOscillator();
    o.setPeriodicWave(pw); o.frequency.value = hz; o.detune.value = cents + (r() - 0.5) * 2;
    o.connect(f); o.start(t); o.stop(t + dec + 0.05);
    track(E, o, cents > 0 ? f : g, cents > 0 ? g : f);
  }
}

// When the layer is playing the real piano the other voices sit lower so nothing sticks out.
const MIX = { glock: 0.8, celesta: 0.8, pizz: 0.62, pad: 0.5 };
const mixOf = (D, k) => (D._piano && D._piano.on ? MIX[k] : 1);

// Bell-ish partial stack. parts: [ratio, amp, decaySeconds]
function bell(E, D, t, hz, vel, parts, lpHz) {
  const c = E.ctx;
  if (E.active > E.cap) return;
  let out = D;
  if (lpHz) { const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = lpHz; lp.connect(D); out = lp; }
  for (const [ratio, amp, dec] of parts) {
    const f = hz * ratio;
    if (f > 9500) continue;
    const o = c.createOscillator(), g = c.createGain();
    o.frequency.value = f;
    ad(g.gain, t, amp * vel, 0.003, dec, 1e-3);
    o.connect(g); g.connect(out);
    o.start(t); o.stop(t + dec + 0.05);
    track(E, o, g);
  }
}

export function glock(E, D, t, hz, dur, vel) {
  bell(E, D, t, hz, vel * 0.32 * mixOf(D, 'glock'), [[1, 1, 1.1], [2.76, 0.28, 0.5], [5.4, 0.07, 0.22]]);
}

export function celesta(E, D, t, hz, dur, vel) {
  bell(E, D, t, hz, vel * 0.36 * mixOf(D, 'celesta'), [[1, 1, 1.8], [2.76, 0.12, 0.6], [4.07, 0.04, 0.3], [0.5, 0.18, 1.5]], 4200);
}

export function pizz(E, D, t, hz, dur, vel) {
  const c = E.ctx;
  if (E.active > E.cap) return;
  const o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
  o.type = 'triangle'; o.frequency.value = hz;
  f.type = 'lowpass'; f.Q.value = 1;
  f.frequency.setValueAtTime(Math.max(hz * 5, 500), t);
  f.frequency.exponentialRampToValueAtTime(Math.max(hz * 1.5, 160), t + 0.3);
  ad(g.gain, t, 0.5 * vel * mixOf(D, 'pizz'), 0.004, 0.35, 1e-3);
  o.connect(f); f.connect(g); g.connect(D);
  o.start(t); o.stop(t + 0.4);
  track(E, o, f, g);
}

// Real Karplus-Strong, pre-rendered once per pitch into a cached buffer.
function ksBuffer(E, hz) {
  const key = 'ks' + Math.round(hz * 10);
  if (E.cache[key]) return E.cache[key];
  const sr = E.ctx.sampleRate, N = Math.max(2, Math.round(sr / hz)), len = Math.floor(sr * 0.7);
  const buf = E.ctx.createBuffer(1, len, sr), d = buf.getChannelData(0);
  let seed = Math.round(hz * 7) + 1;
  for (let i = 0; i < N; i++) { seed = (seed * 1664525 + 1013904223) >>> 0; d[i] = seed / 2147483648 - 1; }
  for (let pass = 0; pass < 4; pass++) for (let i = 1; i < N; i++) d[i] = 0.5 * (d[i] + d[i - 1]); // soften the burst
  for (let i = N; i < len; i++) d[i] = 0.5 * (d[i - N] + d[i - N + 1]) * 0.996;
  let pk = 0; for (let i = 0; i < len; i++) pk = Math.max(pk, Math.abs(d[i]));
  const fade = Math.floor(sr * 0.1);
  for (let i = 0; i < len; i++) { d[i] /= pk; if (i > len - fade) d[i] *= (len - i) / fade; }
  E.cache[key] = { buf, rate: sr / N / hz };
  return E.cache[key];
}

export function pluck(E, D, t, hz, dur, vel) {
  const c = E.ctx;
  if (E.active > E.cap) return;
  const k = ksBuffer(E, hz), s = c.createBufferSource(), g = c.createGain();
  s.buffer = k.buf; s.playbackRate.value = k.rate;
  g.gain.value = 0;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(0.28 * vel, t + 0.003);
  g.gain.exponentialRampToValueAtTime(1e-3, t + 0.55);
  s.connect(g); g.connect(D);
  s.start(t); s.stop(t + 0.62);
  track(E, s, g);
}

export function pad(E, D, t, hz, dur, vel) {
  const c = E.ctx;
  if (E.active > E.cap) return;
  const f = c.createBiquadFilter(), f2 = c.createBiquadFilter(), g = c.createGain();
  f.type = 'lowpass'; f.frequency.value = 900; f.Q.value = 0.5;
  f2.type = 'lowpass'; f2.frequency.value = 900; f2.Q.value = 0.5;
  f.connect(f2);
  const peak = 0.07 * vel * mixOf(D, 'pad');
  g.gain.value = 0;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + 0.8);
  g.gain.setValueAtTime(peak, t + Math.max(dur, 0.9));
  g.gain.linearRampToValueAtTime(0, t + Math.max(dur, 0.9) + 1.5);
  f2.connect(g); g.connect(D);
  const end = t + Math.max(dur, 0.9) + 1.55;
  for (const cents of [-7, 7]) {
    const o = c.createOscillator();
    o.type = 'sawtooth'; o.frequency.value = hz; o.detune.value = cents;
    o.connect(f); o.start(t); o.stop(end);
    track(E, o, cents > 0 ? f : g, cents > 0 ? g : f, f2);
  }
}

// Real piano when the samples are on and all decoded; otherwise the synth. The choice is latched per music layer
// and re-made only at a bar line (ev.bar changes), so the switch never lands mid-phrase. Stingers: once per stinger.
export function feltPiano(E, D, t, hz, dur, vel, ev) {
  let L = D._piano;
  if (!L) L = D._piano = { bar: null, on: false };
  const bar = ev && ev.bar != null ? ev.bar : 'x';
  if (L.bar !== bar) { L.bar = bar; L.on = pianoUsable(E); }
  if (L.on) samplePiano(E, D, t, hz, dur, vel); else synthPiano(E, D, t, hz, dur, vel);
}

export const instruments = { feltPiano, glock, celesta, pizz, pluck, pad };

export function playNote(E, D, inst, t, hz, dur, vel, ev) {
  const fn = instruments[inst];
  if (fn) fn(E, D, t, hz, dur, vel, ev);
}
