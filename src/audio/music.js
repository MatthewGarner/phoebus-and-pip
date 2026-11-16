// Score -> events, and the look-ahead scheduler. Pure logic: no Web Audio in here,
// so tests can drive the real scheduler with a fake clock.
import * as S from './score.js';

const SEMI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export function noteToMidi(n) {
  const m = /^([A-G])(#|b)?(-?\d+)$/.exec(n);
  if (!m) throw new Error('bad note ' + n);
  return 12 * (parseInt(m[3], 10) + 1) + SEMI[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
}
export const midiToHz = (m) => 440 * Math.pow(2, (m - 69) / 12);

// Chords the score does not spell (needed for relativeMinor).
const EXTRA_CHORDS = { Dm: ['D3', 'F3', 'A3'], E7: ['E3', 'G#3', 'B3', 'D4'] };
const MINOR_CHORD = { C: 'Am', Em: 'C', F: 'Dm', G: 'Em', G7: 'E7', Am: 'F' };
const MAJOR_STEPS = [0, 2, 4, 5, 7, 9, 11];

// Lower a MIDI note by a diatonic third within C major (chromatic notes keep their sharp).
export function thirdDown(m) {
  const pc = ((m % 12) + 12) % 12, i = MAJOR_STEPS.indexOf(pc);
  if (i < 0) return thirdDown(m - 1) + 1;
  let t = i - 2, oct = 0;
  if (t < 0) { t += 7; oct = -12; }
  return m - pc + MAJOR_STEPS[t] + oct;
}

export function parseBar(str) {
  const out = []; let sum = 0;
  for (const tok of str.trim().split(/\s+/)) {
    const [n, b] = tok.split(':'), beats = parseFloat(b);
    out.push({ midi: n === 'r' ? null : noteToMidi(n), beats });
    sum += beats;
  }
  if (Math.abs(sum - S.meter) > 1e-9) throw new Error(`bar "${str}" sums to ${sum}`);
  return out;
}

const SECTIONS = {
  A: { melody: S.phoebusA, chords: S.chordsA, pip: true },
  B: { melody: S.phoebusB, chords: S.chordsB, pip: false },
};
export const MUSIC_TRIM = 0.5; // arrangement volume -> layer gain (keeps music under sfx and voice)
export const RIT_END = 0.6;     // ritardando ends at 60 % of tempo
export const STRUM_GAP = 0.015; // pluck strum spacing (s)

// Build every event of one pass through the arrangement's form.
// Event: { t, dur (s), hz, vel, inst, role, bar (0-based), beat (start beat incl. swing), pip, strum }
export function buildCycle(name) {
  const arr = S.arrangements[name];
  if (!arr) throw new Error('unknown arrangement ' + name);
  const minor = arr.mode === 'relativeMinor', tr = arr.transpose || 0, spb0 = 60 / arr.tempo;
  const bars = [];
  let beat = 0;
  for (const sec of arr.form) {
    const sd = SECTIONS[sec];
    for (let i = 0; i < 8; i++) {
      bars.push({
        beat, melody: parseBar(sd.melody[i]), chord: sd.chords[i],
        pip: sd.pip && (arr.pipBars || []).includes(i + 1) ? parseBar(S[arr.pipLine][i]) : null,
      });
      beat += S.meter;
      if (arr.hesitate && (i === 3 || i === 7)) {
        bars.push({ beat, silent: true, chord: sd.chords[i] });
        beat += S.meter;
      }
    }
  }
  const total = beat;
  // Beat -> seconds, with optional ritardando over the last N bars and fermata beyond the end.
  const ritL = (arr.ritardandoBars || 0) * S.meter, x0 = total - ritL, k = 1 / RIT_END - 1;
  const tm = (b) => {
    if (!ritL || b <= x0) return b * spb0;
    const u = Math.min(b, total) - x0;
    const t = x0 * spb0 + spb0 * (u + (k * u * u) / (2 * ritL));
    return b <= total ? t : t + (b - total) * spb0 * (1 + k);
  };
  const ferm = arr.fermata || 0;
  const events = [];
  const push = (role, inst, midi, startBeat, endBeat, vel, extra) => {
    if (endBeat >= total - 1e-9 && ferm) endBeat += ferm;
    const t = tm(startBeat);
    events.push({
      t: t + ((extra && extra.strum) || 0) * STRUM_GAP, dur: tm(endBeat) - t, hz: midiToHz(midi), midi,
      vel, inst, role, bar: extra.bar, beat: startBeat, pip: role === 'pip', strum: (extra && extra.strum) || 0,
    });
  };
  const barStarts = [];
  bars.forEach((b, bi) => {
    barStarts.push(tm(b.beat));
    if (b.silent) return;
    const swingOf = (off) => (Math.abs((off % 1) - 0.5) < 1e-9 ? arr.swing || 0 : 0);
    let off = 0;
    for (const n of b.melody) {
      if (n.midi != null) {
        const m = (minor ? thirdDown(n.midi) : n.midi) + tr;
        push('melody', arr.melody, m, b.beat + off + swingOf(off), b.beat + off + n.beats, off === 0 ? 1 : 0.85, { bar: bi });
      }
      off += n.beats;
    }
    if (b.pip) {
      off = 0;
      for (const n of b.pip) {
        if (n.midi != null) push('pip', 'glock', n.midi + tr, b.beat + off + swingOf(off), b.beat + off + n.beats, 0.8, { bar: bi });
        off += n.beats;
      }
    }
    const cname = minor ? MINOR_CHORD[b.chord] : b.chord;
    const voicing = (EXTRA_CHORDS[cname] || S.chords[cname]).map(noteToMidi);
    if (arr.bass) push('bass', arr.bass, voicing[0] - 12 + tr, b.beat, b.beat + 1, 0.9, { bar: bi });
    if (arr.offbeats) {
      for (const ob of [1, 2]) {
        voicing.slice(0, 3).forEach((m, si) => push('off', arr.offbeats, m + 12 + tr, b.beat + ob, b.beat + ob + 1, 0.7, { bar: bi, strum: si }));
      }
    }
    if (arr.pad) {
      // a hesitation bar after this one: the pad simply keeps sustaining through it
      const held = bars[bi + 1] && bars[bi + 1].silent ? S.meter : 0;
      for (const m of voicing) push('pad', arr.pad, m + tr, b.beat, b.beat + S.meter + held, 0.6, { bar: bi });
    }
  });
  events.sort((a, b) => a.t - b.t);
  const loop = arr.loop !== false;
  return {
    name, arr, events, barStarts, total, tm, loop,
    duration: tm(total + (loop ? 0 : ferm)),
    volume: (arr.volume == null ? 0.7 : arr.volume) * MUSIC_TRIM,
  };
}

export function stingerEvents(name) {
  const s = S.stingers[name];
  if (!s) return null;
  const spb = 60 / s.tempo, out = [];
  let t = 0;
  for (const tok of s.notes.trim().split(/\s+/)) {
    const [n, b] = tok.split(':'), d = parseFloat(b) * spb;
    if (n !== 'r') out.push({ t, dur: d, hz: midiToHz(noteToMidi(n)), vel: 0.9, inst: s.instrument, role: 'melody' });
    t += d;
  }
  return { events: out, duration: t, inst: s.instrument };
}

export const LOOKAHEAD = 0.12;

// Look-ahead scheduler for one arrangement. Call tick() every ~25 ms.
//   now()        current audio time
//   emit(ev, t)  play `ev` at absolute audio time t
//   flags        live object; Pip's line is gated by arrangement.pipAfter
export class Player {
  constructor({ cycle, startAt, now, emit, flags }) {
    this.cycle = cycle; this.now = now; this.emit = emit; this.flags = flags || {};
    this.cycleStart = startAt; this.i = 0; this.done = false;
    this.stopAt = Infinity; // absolute time after which nothing new is scheduled
    this.endAt = startAt;   // absolute time of the last scheduled event end
  }
  tick() {
    if (this.done) return;
    const c = this.cycle, horizon = Math.min(this.now() + LOOKAHEAD, this.stopAt);
    for (let guard = 0; guard < 4096; guard++) {
      const ev = c.events[this.i];
      if (!ev) {
        if (!c.loop) { this.done = true; return; }
        this.cycleStart += c.duration; this.i = 0;
        if (this.cycleStart > horizon) return;
        continue;
      }
      const when = this.cycleStart + ev.t;
      if (when >= horizon) return;
      this.i++;
      if (ev.pip && c.arr.pipAfter && !this.flags[c.arr.pipAfter]) continue;
      this.emit(ev, Math.max(when, this.now()));
      this.endAt = Math.max(this.endAt, when + ev.dur);
    }
  }
  // Next bar boundary at or after absolute time `after`.
  nextBarTime(after) {
    const c = this.cycle;
    for (let cyc = 0; cyc < 3; cyc++) {
      const base = this.cycleStart + cyc * c.duration;
      for (const b of c.barStarts) if (base + b >= after - 1e-6) return base + b;
      if (!c.loop) break;
    }
    return after;
  }
}
