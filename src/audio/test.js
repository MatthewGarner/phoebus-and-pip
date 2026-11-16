// Audition panel + render checks for the audio engine. Standalone: not used by the game.
import { audio } from './index.js';
import * as score from './score.js';
import { createGraph } from './graph.js';
import { instruments, playNote } from './instruments.js';
import { buildCycle, stingerEvents, Player } from './music.js';
import { playSfx, SFX_NAMES, startLoop, voiceTimeline, playBlip, VOICES } from './sfx.js';
import { startBed, callBird, BED_NAMES, BIRD_NAMES } from './ambience.js';
import { createBank, FILES, PIANO_NOTES, PIANO_FILES, purrLoopSource, PURR_PAD } from './samples.js';

const $ = (id) => document.getElementById(id);
const btn = (parent, label, fn, cls) => {
  const b = document.createElement('button'); b.textContent = label; if (cls) b.className = cls;
  b.addEventListener('click', async () => { await audio.unlock(); fn(b); refresh(); });
  parent.appendChild(b); return b;
};

// ------------------------------------------------------------------ audition UI
function buildUI() {
  const sl = $('sliders');
  for (const k of ['master', 'music', 'sfx', 'ambience']) {
    const l = document.createElement('label'); l.textContent = k + ' ';
    const r = document.createElement('input'); r.type = 'range'; r.min = 0; r.max = 1; r.step = 0.01; r.value = audio.getVolume()[k];
    r.addEventListener('input', () => audio.setVolume({ [k]: parseFloat(r.value) }));
    l.appendChild(r); sl.appendChild(l);
  }
  $('unlock').addEventListener('click', async () => { await audio.unlock(); refresh(); });
  $('mute').addEventListener('click', () => { audio.setMuted(!audio.isMuted()); refresh(); });
  $('mfade').addEventListener('input', () => { $('mfadev').textContent = $('mfade').value + 's'; });
  $('pipFollowing').addEventListener('change', () => audio.music.setFlag('pipFollowing', $('pipFollowing').checked));
  $('pianoSampled').addEventListener('change', () => audio.usePiano($('pianoSampled').checked));
  const fade = () => parseFloat($('mfade').value);
  for (const n of audio.music.names()) btn($('music'), n, () => audio.music.play(n, { fade: fade() }));
  btn($('music'), 'stop', () => audio.music.stop({ fade: fade() }));
  for (const n of audio.music.stingerNames()) btn($('stingers'), 'stinger: ' + n, () => audio.music.stinger(n));
  for (const n of audio.ambience.names()) btn($('ambience'), n, () => audio.ambience.set(n, { fade: 2 }));
  btn($('ambience'), 'off', () => audio.ambience.set(null, { fade: 2 }));
  // each replaced sound has two buttons: the recording and the synthesised original
  const both = (parent, label, run) => {
    for (const [mode, on] of [['sample', true], ['synth', false]]) {
      btn(parent, label + ' (' + mode + ')', (b) => { const prev = audio.useSamples(); audio.useSamples(on); try { run(b, on); } finally { audio.useSamples(prev); } });
    }
  };
  for (const n of audio.ambience.birdNames()) both($('birds'), 'bird: ' + n, () => audio.ambience.bird(n));
  const o = () => ({ surface: $('surface').value, size: $('wsize').value, pitch: parseFloat($('pitch').value), pan: parseFloat($('pan').value) });
  const REPLACED = new Set(['dinnerSong', 'dinnerSongPip', 'meowShort', 'meowQuestion', 'meowLong', 'pipMew', 'pipSqueak']);
  for (const n of audio.sfxNames()) { if (REPLACED.has(n)) both($('sfx'), n, () => audio.sfx(n, o())); else btn($('sfx'), n, () => audio.sfx(n, o())); }
  for (const n of audio.loopNames()) {
    const toggle = (b, on) => audio.loop(n, on, { strength: parseFloat($('wstr').value), phase: parseFloat($('sphase').value) });
    if (n === 'purr') {
      for (const [mode, useS] of [['sample', true], ['synth', false]]) {
        btn($('loops'), n + ' (' + mode + ')', (b) => {
          const on = !b.classList.contains('on');
          b.classList.toggle('on', on);
          const prev = audio.useSamples(); audio.useSamples(useS);
          try { audio.loop(n, on, {}); } finally { audio.useSamples(prev); }
        });
      }
    } else {
      btn($('loops'), n, (b) => { const on = !b.classList.contains('on'); b.classList.toggle('on', on); toggle(b, on); });
    }
  }
  $('wstr').addEventListener('input', () => audio.loop('wind', true, { strength: parseFloat($('wstr').value) }));
  $('sphase').addEventListener('input', () => audio.loop('sprinkler', true, { phase: parseFloat($('sphase').value) }));
  for (const w of audio.voiceNames()) { const op = document.createElement('option'); op.textContent = w; $('who').appendChild(op); }
  $('vsay').addEventListener('click', async () => { await audio.unlock(); audio.voice($('who').value, $('vtext').value); });
  $('vq').addEventListener('click', async () => { await audio.unlock(); audio.voice($('who').value, 'Is it nearly dinner time?'); });
  $('run').addEventListener('click', runChecks);
  refresh();
}
function refresh() {
  const s = audio.status();
  $('status').textContent = `ctx:${s.state} unlocked:${s.unlocked} music:${s.music || '-'} ambience:${s.ambience || '-'} voices:${s.activeVoices}`;
  $('mute').classList.toggle('on', audio.isMuted());
  const ss = audio.samplesStatus();
  if ($('samplestatus')) $('samplestatus').textContent = `samples: ${ss.enabled ? 'on' : 'off'}, piano ${ss.piano ? 'ready' : 'not ready'}, ${ss.loaded}/${ss.total} loaded` + (ss.failed.length ? ', FAILED: ' + ss.failed.join(' ') : '');
}
setInterval(refresh, 500);

// ------------------------------------------------------------- offline helpers
const SR = 44100;
function mulberry(a) {
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
async function render(secs, setup, o = {}) {
  const ctx = new OfflineAudioContext(2, Math.ceil(SR * secs), SR);
  const mr = Math.random; if (o.det) Math.random = mulberry(1000 + (o.seed || 7)); // the graph's noise buffer: deterministic, so two renders can be compared
  let E; try { E = createGraph(ctx, { offline: true, dry: o.dry, safety: false, rand: o.rand || mulberry(o.seed || 7), samples: o.samples || null }); } finally { Math.random = mr; }
  const info = setup(E, ctx);
  const buf = await ctx.startRendering();
  return { L: buf.getChannelData(0), R: buf.getChannelData(1), info };
}
function stats(r, a = 0, b = Infinity) {
  const s0 = Math.max(0, Math.floor(a * SR)), s1 = Math.min(r.L.length, Math.floor(b * SR));
  let pk = 0, ss = 0, bad = 0;
  for (let i = s0; i < s1; i++) {
    const l = r.L[i], q = r.R[i];
    if (!isFinite(l) || !isFinite(q)) { bad++; continue; }
    const al = Math.abs(l), aq = Math.abs(q);
    if (al > pk) pk = al; if (aq > pk) pk = aq;
    ss += l * l + q * q;
  }
  return { peak: pk, rms: Math.sqrt(ss / Math.max(1, 2 * (s1 - s0))), bad };
}
const nanCount = (r) => { let n = 0; for (let i = 0; i < r.L.length; i++) if (!isFinite(r.L[i]) || !isFinite(r.R[i])) n++; return n; };
const mono = (r) => { const m = new Float32Array(r.L.length); for (let i = 0; i < m.length; i++) m[i] = 0.5 * (r.L[i] + r.R[i]); return m; };

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let ur = 1, ui = 0;
      for (let j = 0; j < len / 2; j++) {
        const a = i + j, b = i + j + len / 2;
        const vr = re[b] * ur - im[b] * ui, vi = re[b] * ui + im[b] * ur;
        re[b] = re[a] - vr; im[b] = im[a] - vi; re[a] += vr; im[a] += vi;
        const nr = ur * wr - ui * wi; ui = ur * wi + ui * wr; ur = nr;
      }
    }
  }
}
// Mean magnitude spectrum over frames, then centroid in 20 Hz..12 kHz.
function centroid(x, from, to, N = 8192) {
  const mag = new Float64Array(N / 2);
  let frames = 0;
  for (let s = from; s + N <= to; s += N / 2) {
    const re = new Float64Array(N), im = new Float64Array(N);
    for (let i = 0; i < N; i++) re[i] = x[s + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
    fft(re, im);
    for (let k = 0; k < N / 2; k++) mag[k] += Math.hypot(re[k], im[k]);
    frames++;
  }
  if (!frames) return 0;
  let num = 0, den = 0;
  for (let k = 1; k < N / 2; k++) { const f = (k * SR) / N; if (f < 20 || f > 12000) continue; num += f * mag[k]; den += mag[k]; }
  return den ? num / den : 0;
}
function envelope(x, win = 0.01) {
  const n = Math.floor(SR * win), out = [];
  for (let s = 0; s + n <= x.length; s += n) { let ss = 0; for (let i = 0; i < n; i++) ss += x[s + i] * x[s + i]; out.push(Math.sqrt(ss / n)); }
  return out;
}

// ------------------------------------------------------------------ result tables
const out = { tables: [], summary: { pass: 0, fail: 0 } };
function table(title, cols, rows, note) {
  out.tables.push({ title, cols, rows });
  for (const r of rows) { if (r.pass === true) out.summary.pass++; else if (r.pass === false) out.summary.fail++; }
  const el = $('results');
  const h = document.createElement('h3'); h.textContent = title; el.appendChild(h);
  if (note) { const p = document.createElement('div'); p.style.color = 'var(--mute)'; p.textContent = note; el.appendChild(p); }
  const t = document.createElement('table');
  t.innerHTML = '<tr>' + cols.map((c) => `<th>${c}</th>`).join('') + '<th>ok</th></tr>' +
    rows.map((r) => '<tr>' + cols.map((c) => `<td>${r[c] == null ? '' : r[c]}</td>`).join('') +
      `<td class="${r.pass === false ? 'fail' : 'pass'}">${r.pass === true ? 'PASS' : r.pass === false ? 'FAIL' : '-'}</td></tr>`).join('');
  el.appendChild(t);
}
const f3 = (x) => (x == null ? '' : Number(x).toFixed(3));
const f1 = (x) => Number(x).toFixed(1);

// -------------------------------------------------------------------- sfx checks
async function checkSfx() {
  const variants = [];
  for (const n of SFX_NAMES) {
    if (n === 'step') for (const s of ['grass', 'stone', 'wood', 'snow', 'leaves']) variants.push({ n, label: 'step/' + s, o: { surface: s } });
    else if (n === 'wingFlap') for (const s of ['small', 'pigeon']) variants.push({ n, label: 'wingFlap/' + s, o: { size: s } });
    else variants.push({ n, label: n, o: {} });
  }
  const rows = [], T0 = 0.1, WIN = 6.5;
  for (const v of variants) {
    const r = await render(WIN, (E) => playSfx(E, E.sfxBus, v.n, T0, v.o));
    const dur = r.info, all = stats(r), body = stats(r, T0, T0 + dur), tail = stats(r, WIN - 0.15, WIN);
    const on1 = stats(r, T0, T0 + 0.001).peak, on5 = stats(r, T0, T0 + 0.005).peak, end5 = stats(r, WIN - 0.005, WIN).peak;
    const bad = nanCount(r);
    const pass = all.peak < 0.98 && bad === 0 && all.peak > 0.005 && body.rms > 0.008 && body.rms < 0.25 && tail.rms < 0.002 && on1 < 0.1 && end5 < 0.002;
    rows.push({ sfx: v.label, 'dur(s)': f3(dur), peak: f3(all.peak), rms: f3(body.rms), 'first1ms': f3(on1), 'first5ms': f3(on5), 'last5ms': f3(end5), 'tailRms': f3(tail.rms), nan: bad, pass });
  }
  table('SFX (6.5 s window through the full graph: reverb, compressor, limiter; no safety clipper)', ['sfx', 'dur(s)', 'peak', 'rms', 'first1ms', 'first5ms', 'last5ms', 'tailRms', 'nan'], rows,
    'pass: peak<0.98, no NaN, not silent, active-span rms 0.008..0.25, first 1 ms <0.1 (no click), final 5 ms <0.002, last 150 ms rms <0.002');
}


// ------------------------------------------------------------------ recorded samples
const MAPPED = ['dinnerSong', 'dinnerSongPip', 'meowShort', 'meowQuestion', 'meowLong', 'pipMew', 'pipSqueak'];
const dbf = (v) => 20 * Math.log10(Math.max(v, 1e-9));
const maxAbs = (x, a, b) => { let m = 0; for (let i = a; i < b; i++) { const v = Math.abs(x[i]); if (v > m) m = v; } return m; };
const rmsOf = (x, a, b) => { let s = 0; for (let i = a; i < b; i++) s += x[i] * x[i]; return Math.sqrt(s / Math.max(1, b - a)); };
async function loadedBank(base) {
  const bank = createBank(new OfflineAudioContext(1, 1, SR), base == null ? {} : { base });
  await Promise.all(Object.keys(FILES).map((g) => bank.loadGroup(g)));
  await bank.loadPiano();
  return bank;
}
// identical to within 1e-5 (-100 dB): two renders of the very same graph differ by ~3e-7 from float scheduling
const sameBuf = (a, b) => { if (a.L.length !== b.L.length) return false; for (let i = 0; i < a.L.length; i++) if (Math.abs(a.L[i] - b.L[i]) > 1e-5 || Math.abs(a.R[i] - b.R[i]) > 1e-5) return false; return true; };

const renderD = (secs, setup, o = {}) => render(secs, setup, { ...o, det: true });
async function checkSamples() {
  const bank = await loadedBank();
  // 1. every output file decodes
  const rows = [];
  for (const g of Object.keys(FILES)) for (const f of FILES[g]) {
    const b = bank.bufs[f], st = bank.state[f];
    if (!b) { rows.push({ file: f, dur: 'FAILED TO DECODE', pass: false }); continue; }
    const x = b.getChannelData(0), n = Math.round(0.005 * b.sampleRate), isLoop = f === 'purr_loop.wav';
    const head = maxAbs(x, 0, n), tail = maxAbs(x, x.length - n, x.length), pk = maxAbs(x, 0, x.length);
    const bad = x.some((v) => !isFinite(v));
    rows.push({ file: f, 'dur(s)': f3(b.duration), peak: f1(dbf(pk)) + ' dB', rms: f1(dbf(rmsOf(x, 0, x.length))) + ' dB', 'first5ms': f1(dbf(head)) + ' dB', 'last5ms': f1(dbf(tail)) + ' dB', pass: !bad && b.duration > 0.5 && pk < 0.9 && (isLoop || (Math.abs(x[0]) < 0.001 && Math.abs(x[x.length - 1]) < 0.001 && head < 0.2 * pk && tail < 0.2 * pk)) });
  }
  table('Sample files: decode, level, quiet ends (the purr loop is exempt from the quiet-ends test: it must be seamless instead)', ['file', 'dur(s)', 'peak', 'rms', 'first5ms', 'last5ms'], rows, 'pass: decodes, finite, peak < -0.9 dBFS, first and last sample ~0, first and last 5 ms at least 14 dB under the file peak (recorded birds keep their faint air hiss there; cats are far lower; not for the loop)');

  // 2. mapped sfx through the full graph, samples on vs the synth twin
  const WIN = 6.5, T0 = 0.1, srows = [];
  for (const n of MAPPED) {
    const on = await renderD(WIN, (E) => playSfx(E, E.sfxBus, n, T0, {}), { samples: bank });
    const off = await renderD(WIN, (E) => playSfx(E, E.sfxBus, n, T0, {}), { samples: null });
    bank.enabled = false;
    const off2 = await renderD(WIN, (E) => playSfx(E, E.sfxBus, n, T0, {}), { samples: bank });
    bank.enabled = true;
    const a = stats(on), body = stats(on, T0, T0 + on.info), tail = stats(on, WIN - 0.15, WIN), bad = nanCount(on);
    const sb = stats(off, T0, T0 + off.info), end5 = stats(on, WIN - 0.005, WIN).peak, on1 = stats(on, T0, T0 + 0.001).peak;
    const usedSample = !sameBuf(on, off) && Math.abs(on.info - off.info) > 1e-3;
    const synthOk = sameBuf(off, off2) && stats(off).peak > 0.005;
    const dRms = dbf(body.rms) - dbf(sb.rms);
    srows.push({ sfx: n, 'dur(s)': f3(on.info), peak: f3(a.peak), rms: f3(body.rms), 'synth rms': f3(sb.rms), 'vs synth dB': f1(dRms), 'tailRms': f3(tail.rms), 'last5ms': f3(end5), nan: bad, 'sample used': usedSample, 'off=synth': synthOk,
      pass: a.peak < 0.98 && bad === 0 && body.rms > 0.008 && tail.rms < 0.002 && end5 < 0.002 && on1 < 0.1 && usedSample && synthOk && Math.abs(dRms) < 6 });
  }
  table('Mapped sfx with samples on (full graph, no safety clipper) against the synth twin', ['sfx', 'dur(s)', 'peak', 'rms', 'synth rms', 'vs synth dB', 'tailRms', 'last5ms', 'nan', 'sample used', 'off=synth'], srows,
    'pass: peak < 0.98, no NaN, not silent, tail decays, uses the recording, samples-off render is bit-identical to the synth engine, loudness within 6 dB of the synth sound');

  // 3. birds: a call per species, and a phrase is never repeated back to back
  const brows = [];
  for (const sp of BIRD_NAMES) {
    const key = sp;
    const r = await renderD(8, (E) => callBird(E, E.ambBus, sp, 0.2, { pan: 0 }), { samples: bank });
    const rs = await renderD(8, (E) => callBird(E, E.ambBus, sp, 0.2, { pan: 0 }), { samples: null });
    const dur = r.info, body = stats(r, 0.2, 0.2 + dur), bad = nanCount(r), tail = stats(r, 7.85, 8), ss = stats(rs, 0.2, 0.2 + rs.info);
    const rnd = mulberry(99); let rep = 0, prev = null; const seen = new Set();
    for (let i = 0; i < 400; i++) { const b = bank.pick(key, rnd); if (b === prev) rep++; prev = b; seen.add(b); }
    const dRms = dbf(body.rms) - dbf(ss.rms);
    brows.push({ bird: sp, 'phrases': seen.size, 'dur(s)': f3(dur), peak: f3(body.peak), rms: f3(body.rms), 'vs synth dB': f1(dRms), 'repeats in 400': rep, nan: bad, pass: body.peak < 0.98 && bad === 0 && body.peak > 0.005 && tail.rms < 0.001 && rep === 0 && seen.size >= 3 && Math.abs(dRms) < 8 && !sameBuf(r, rs) });
  }
  table('Bird phrases with samples on (single call, ambience bus)', ['bird', 'phrases', 'dur(s)', 'peak', 'rms', 'vs synth dB', 'repeats in 400'], brows, 'pass: >= 3 phrases, never the same phrase twice running, no NaN, decays, within 8 dB of the synth call');
  const arows = [];
  for (const name of BED_NAMES) {
    const r = await renderD(12.5, (E) => { const bed = startBed(E, E.ambBus, name, { rate: 3 }); bed.tick(9.5); bed.out.gain.setValueAtTime(1, 9.5); bed.out.gain.linearRampToValueAtTime(0, 10); bed.stop(10.05); }, { samples: bank });
    const body = stats(r, 0, 9.5), tail = stats(r, 12.35, 12.5), bad = nanCount(r);
    arows.push({ bed: name, peak: f3(body.peak), rms: f3(body.rms), tailRms: f3(tail.rms), nan: bad, pass: body.peak < 0.98 && bad === 0 && body.peak > 0.001 && body.rms > 0.0015 && body.rms < 0.12 && tail.rms < 0.0015 });
  }
  table('Ambience beds with samples on (10 s, rate x3)', ['bed', 'peak', 'rms', 'tailRms', 'nan'], arows, 'same criteria as the synth beds');

  // 4. purr loop render
  const lb = bank.bufs['purr_loop.wav'], lrows = [];
  if (lb) {
    const cyc = lb.duration - 2 * PURR_PAD, secs = cyc * 3 + 0.1;
    const r = await renderD(secs, (E, ctx) => { const { src, offset } = purrLoopSource(ctx, lb, 0); src.connect(E.sfxBus); src.start(0, offset); }, { dry: true });
    const x = r.L; let seamMax = 0, seamRms = 0;
    // interior jump statistics (all sample-to-sample steps away from the seams)
    const jumps = []; for (let i = 1; i < x.length; i++) jumps.push(Math.abs(x[i] - x[i - 1]));
    const sorted = jumps.slice().sort((a, b) => a - b), p99 = sorted[Math.floor(sorted.length * 0.99)], pmax = sorted[sorted.length - 1];
    const w = Math.round(0.05 * SR);
    for (let k = 1; k <= 2; k++) {
      const s = Math.round(cyc * k * SR);
      let j = 0; for (let i = s - 3; i <= s + 3; i++) j = Math.max(j, Math.abs(x[i] - x[i - 1]));
      const d = Math.abs(dbf(rmsOf(x, s - w, s)) - dbf(rmsOf(x, s, s + w)));
      lrows.push({ seam: k, 'loop(s)': f3(cyc), 'jump at seam': f3(j), 'p99 jump': f3(p99), 'max jump anywhere': f3(pmax), 'rms 50ms before/after dB': f1(d), pass: j < 0.05 && j < 3 * p99 && d < 2 });
      seamMax = Math.max(seamMax, j); seamRms = Math.max(seamRms, d);
    }
  } else lrows.push({ seam: 'no loop buffer', pass: false });
  table('Purr loop: 3 cycles rendered back to back (dry)', ['seam', 'loop(s)', 'jump at seam', 'p99 jump', 'max jump anywhere', 'rms 50ms before/after dB'], lrows, 'pass: seam step < 0.05 and < 3x the 99th-percentile step, 50 ms RMS either side within 2 dB');
  const pr = await renderD(8, (E) => { const h = startLoop(E, 'purr', E.sfxBus, {}); h.tick(8); return h; }, { samples: bank });
  const pb = stats(pr, 1, 8), ps = await renderD(8, (E) => { const h = startLoop(E, 'purr', E.sfxBus, {}); h.tick(8); }, { samples: null }), psb = stats(ps, 1, 8);
  table('Purr loop through the engine (startLoop), samples on vs synth', ['peak', 'rms', 'synth rms', 'vs synth dB'], [{ peak: f3(pb.peak), rms: f3(pb.rms), 'synth rms': f3(psb.rms), 'vs synth dB': f1(dbf(pb.rms) - dbf(psb.rms)), pass: pb.peak < 0.98 && pb.rms > 0.003 && Math.abs(dbf(pb.rms) - dbf(psb.rms)) < 6 && nanCount(pr) === 0 }], 'pass: no clipping, not silent, within 6 dB of the synth purr');

  // 5. fallback: every sample URL 404s (and one file that is not audio), nothing throws, the synth plays
  const frows = [];
  const dead = await loadedBank('/audio-404/');
  const failedAll = Object.keys(dead.state).length > 0 && Object.values(dead.state).every((s) => s.failed && !s.ok);
  const junk = createBank(new OfflineAudioContext(1, 1, SR), { base: '/audio/' });
  await junk.load('CREDITS.md');
  frows.push({ case: 'all URLs 404: every load marked failed', result: `${Object.keys(dead.state).length} files`, pass: failedAll });
  frows.push({ case: 'undecodable file (CREDITS.md as audio): marked failed, no throw', result: String(junk.state['CREDITS.md'].failed), pass: junk.state['CREDITS.md'].failed === true });
  let threw = null;
  for (const n of MAPPED) {
    try {
      const a = await renderD(WIN, (E) => playSfx(E, E.sfxBus, n, T0, {}), { samples: dead });
      const b = await renderD(WIN, (E) => playSfx(E, E.sfxBus, n, T0, {}), { samples: null });
      frows.push({ case: n + ': 404 renders the synth sound', result: 'peak ' + f3(stats(a).peak), pass: sameBuf(a, b) && stats(a).peak > 0.005 });
    } catch (e) { threw = e; frows.push({ case: n, result: 'THREW ' + e.message, pass: false }); }
  }
  for (const sp of BIRD_NAMES) {
    try {
      const a = await renderD(8, (E) => callBird(E, E.ambBus, sp, 0.2, { pan: 0 }), { samples: dead });
      const b = await renderD(8, (E) => callBird(E, E.ambBus, sp, 0.2, { pan: 0 }), { samples: null });
      frows.push({ case: 'bird ' + sp + ': 404 renders the synth call', result: 'peak ' + f3(stats(a).peak), pass: sameBuf(a, b) && stats(a).peak > 0.005 });
    } catch (e) { frows.push({ case: 'bird ' + sp, result: 'THREW ' + e.message, pass: false }); }
  }
  try {
    const a = await renderD(8, (E) => { const h = startLoop(E, 'purr', E.sfxBus, {}); h.tick(8); }, { samples: dead });
    frows.push({ case: 'purr loop: 404 plays the synth purr', result: 'rms ' + f3(stats(a, 1, 8).rms), pass: stats(a, 1, 8).rms > 0.003 });
  } catch (e) { frows.push({ case: 'purr', result: 'THREW ' + e.message, pass: false }); }
  table('Fallback: sample files missing or undecodable', ['case', 'result'], frows, 'pass: the synthesised sound is rendered (bit-identical to the no-samples engine for sfx and birds), nothing throws');
}

// ------------------------------------------------------------------ sampled piano
// Fundamental near `hz` by FFT peak (1 s Hann window, zero-padded) with parabolic refinement.
function pitchNear(x, from, hz) {
  const N = 65536, re = new Float64Array(N), im = new Float64Array(N), n = SR;
  for (let i = 0; i < n; i++) re[i] = x[from + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));
  fft(re, im);
  const mag = (k) => Math.hypot(re[k], im[k]), k0 = Math.floor((hz * 0.97 * N) / SR), k1 = Math.ceil((hz * 1.03 * N) / SR);
  let kb = k0; for (let k = k0; k <= k1; k++) if (mag(k) > mag(kb)) kb = k;
  const a = Math.log(mag(kb - 1)), b = Math.log(mag(kb)), c = Math.log(mag(kb + 1)), d = (a - c) / (2 * (a - 2 * b + c));
  return ((kb + d) * SR) / N;
}
// Second opinion: normalised autocorrelation over 0.5 s, parabolic refinement of the best lag within +-3 %.
function pitchAuto(x, from, hz) {
  const n = Math.floor(0.5 * SR), lo = Math.floor((SR / hz) * 0.97), hi = Math.ceil((SR / hz) * 1.03), r = {};
  const ac = (lag) => { let s = 0, a = 0, b = 0; for (let i = 0; i < n; i++) { const p = x[from + i], q = x[from + i + lag]; s += p * q; a += p * p; b += q * q; } return s / Math.sqrt(a * b + 1e-12); };
  let best = lo; for (let l = lo; l <= hi; l++) { r[l] = ac(l); if (r[l] > r[best]) best = l; }
  const a = r[best - 1] != null ? r[best - 1] : ac(best - 1), b = r[best], c = r[best + 1] != null ? r[best + 1] : ac(best + 1);
  return SR / (best + (a - c) / (2 * (a - 2 * b + c)));
}
// Cents error of the fundamental, read from the strongest of partials 1..3 (some piano notes have almost no
// energy at the fundamental, where a plain FFT peak latches onto noise).
function pitchStrong(x, from, hz) {
  const N = 65536, re = new Float64Array(N), im = new Float64Array(N), n = SR;
  for (let i = 0; i < n; i++) re[i] = x[from + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));
  fft(re, im);
  const mag = (k) => Math.hypot(re[k], im[k]);
  let best = null;
  for (const h of [1, 2, 3]) {
    const k0 = Math.floor((hz * h * 0.985 * N) / SR), k1 = Math.ceil((hz * h * 1.015 * N) / SR);
    let kb = k0; for (let k = k0; k <= k1; k++) if (mag(k) > mag(kb)) kb = k;
    if (!best || mag(kb) > best.m) { const a = Math.log(mag(kb - 1)), b = Math.log(mag(kb)), c = Math.log(mag(kb + 1)); best = { m: mag(kb), f: (((kb + (a - c) / (2 * (a - 2 * b + c))) * SR) / N) / h }; }
  }
  return 1200 * Math.log2(best.f / hz);
}
const cents = (f, ref) => 1200 * Math.log2(f / ref);
const midiHz = (m) => 440 * Math.pow(2, (m - 69) / 12);

async function checkPiano() {
  const bank = await loadedBank();
  const rows = [];
  // 1. every piano file decodes; recorded tuning of each note against equal temperament (A=440)
  for (const [n, m] of PIANO_NOTES) {
    const f = 'piano/' + n + '.mp3', b = bank.bufs[f];
    if (!b) { rows.push({ note: n, dur: 'FAILED', pass: false }); continue; }
    const x = b.getChannelData(0), on = bank.pianoNote(m).onset, st = Math.floor((on + 0.3) * b.sampleRate);
    // measured from the decoded (44.1k) buffer
    const fqc = pitchStrong(x, st, midiHz(m));
    rows.push({ note: n, 'dur(s)': f3(b.duration), 'onset ms': f1(on * 1000), 'peak': f1(dbf(maxAbs(x, 0, x.length))) + ' dB', 'recorded tuning (cents)': f1(fqc), 'table': PIANO_NOTES.find((q) => q[0] === n)[2], pass: b.duration > 5 && Math.abs(fqc - PIANO_NOTES.find((q) => q[0] === n)[2]) < 2.5 && !x.some((v) => !isFinite(v)) });
  }
  table('Piano files: decode (mono, trimmed to 10.5 s), onset, recorded tuning vs equal temperament', ['note', 'dur(s)', 'onset ms', 'peak', 'recorded tuning (cents)', 'table'], rows, 'pass: decodes, > 5 s, finite, and the tuning measured now matches the table in samples.js within 2.5 cents (the table is what playback rate cancels)');

  // 2. single notes through the sampled instrument: pitch, onset timing, decay, clipping
  const prow = [], zero = () => 0.5;
  const cases = [['C3', 48], ['C4', 60], ['C5', 72], ['D3', 50], ['F4', 65], ['G5', 79], ['B4', 71], ['E3', 52]];
  for (const [nm, m] of cases) {
    const hz = midiHz(m), T0 = 0.1, DUR = 2;
    const r = await renderD(6, (E) => { const l = E.ctx.createGain(); l.connect(E.sfxBus); playNote(E, l, 'feltPiano', T0, hz, DUR, 0.9); }, { samples: bank, rand: zero, dry: true });
    const x = mono(r), nt = bank.pianoNote(m), pk = maxAbs(x, 0, x.length);
    let on = 0; for (let i = 0; i < x.length; i++) if (Math.abs(x[i]) > pk * 0.05) { on = i; break; }
    const err = pitchStrong(x, Math.floor((T0 + 0.3) * SR), hz), errA = cents(pitchAuto(x, Math.floor((T0 + 0.5) * SR), hz), hz);
    const a = rmsOf(x, Math.floor((T0 + 0.2) * SR), Math.floor((T0 + 0.4) * SR)), b2 = rmsOf(x, Math.floor((T0 + 1.5) * SR), Math.floor((T0 + 1.7) * SR));
    const after = rmsOf(x, Math.floor((T0 + DUR + 0.35) * SR), Math.floor((T0 + DUR + 0.45) * SR)), end = rmsOf(x, x.length - Math.floor(0.15 * SR), x.length);
    prow.push({ note: nm, 'shift (semitones)': f3(nt.shift), 'pitch err (cents)': f1(err), 'autocorr err (cents)': f1(errA), 'onset vs t (ms)': f1((on / SR - T0) * 1000), peak: f3(pk), 'rms 0.2-0.4s': f3(a), 'rms 1.5-1.7s': f3(b2), 'rms after release': f3(after), 'tail rms': f3(end), nan: nanCount(r),
      pass: Math.abs(err) < 5 && Math.abs(errA) < 8 && pk < 0.98 && pk > 0.02 && Math.abs(on / SR - T0) < 0.006 && a > b2 && b2 > 0.001 && after < a * 0.05 && end < 0.0005 && Math.abs(nt.shift) <= 1.5 });
  }
  table('Sampled piano single notes (dry graph, no jitter, 2 s written length, vel 0.9)', ['note', 'shift (semitones)', 'pitch err (cents)', 'autocorr err (cents)', 'onset vs t (ms)', 'peak', 'rms 0.2-0.4s', 'rms 1.5-1.7s', 'rms after release', 'tail rms'], prow,
    'pass: pitch within 5 cents of target (FFT peak), attack within 6 ms of the written time, no clip, decays while held, gone 0.35 s after note-off, silent tail');

  // 3. every piano note in the score: shift within 1.5 semitones and residual pitch error
  let worst = 0, count = 0, maxShift = 0;
  const evs = [];
  for (const name of Object.keys(score.arrangements)) for (const e of buildCycle(name).events) if (e.inst === 'feltPiano') evs.push(e.hz);
  for (const name of Object.keys(score.stingers)) { const s = stingerEvents(name); if (s.inst === 'feltPiano') for (const e of s.events) evs.push(e.hz); }
  for (const hz of evs) { const m = 69 + 12 * Math.log2(hz / 440), nt = bank.pianoNote(m); const recorded = nt ? 0 : 99; maxShift = Math.max(maxShift, Math.abs(nt.shift)); worst = Math.max(worst, recorded); count++; }
  table('Score coverage by the sampled piano', ['piano notes in all arrangements and stingers', 'max rate shift (semitones)'], [{ 'piano notes in all arrangements and stingers': count, 'max rate shift (semitones)': f3(maxShift), pass: count > 0 && maxShift <= 1.5 }], 'the rate shift is exactly 2^(d/12), so the sounded pitch is the written pitch plus the recorded tuning error shown above');

  // 4. eight bars of every arrangement and every stinger, sampled vs synth
  const rrows = [];
  for (const name of Object.keys(score.arrangements)) {
    const cyc = buildCycle(name), lim = cyc.barStarts[8] == null ? Infinity : cyc.barStarts[8] - 1e-9;
    const ev = cyc.events.filter((e) => e.t < lim), end = Math.max(...ev.map((e) => e.t + e.dur)), secs = end + 5;
    const go = (E) => { const layer = E.ctx.createGain(); layer.gain.value = cyc.volume; layer.connect(E.duck); for (const e of ev) playNote(E, layer, e.inst, 0.1 + e.t, e.hz, e.dur, e.vel, e); };
    const on = await renderD(secs, go, { samples: bank }), off = await renderD(secs, go, { samples: null });
    const b1 = stats(on, 0.1, 0.1 + end), b0 = stats(off, 0.1, 0.1 + end), tail = stats(on, secs - 0.15, secs), bad = nanCount(on);
    const hasPiano = ev.some((e) => e.inst === 'feltPiano'), d = dbf(b1.rms) - dbf(b0.rms);
    rrows.push({ arrangement: name, 'piano': hasPiano, peak: f3(b1.peak), rms: f3(b1.rms), 'synth rms': f3(b0.rms), 'vs synth dB': f1(d), 'synth peak': f3(b0.peak), tailRms: f3(tail.rms), nan: bad,
      pass: b1.peak < 0.98 && bad === 0 && b1.rms > 0.015 && b1.rms < 0.2 && tail.rms < 0.003 && Math.abs(d) < 4 && (hasPiano ? !sameBuf(on, off) : true) });
  }
  table('Music, first 8 bars of each arrangement with the sampled piano (master chain, no safety clipper)', ['arrangement', 'piano', 'peak', 'rms', 'synth rms', 'vs synth dB', 'synth peak', 'tailRms', 'nan'], rrows,
    'pass: peak<0.98, rms 0.015..0.2 and within 4 dB of the synth arrangement, silent tail, differs from the synth when it has a piano part');
  const strows = [];
  for (const name of Object.keys(score.stingers)) {
    const st = stingerEvents(name), secs = st.duration + 5;
    const go = (E) => { const g = E.ctx.createGain(); g.gain.value = 0.55; g.connect(E.musicBus); for (const e of st.events) playNote(E, g, st.inst, 0.1 + e.t, e.hz, e.dur, e.vel); };
    const on = await renderD(secs, go, { samples: bank }), off = await renderD(secs, go, { samples: null });
    const b1 = stats(on, 0.1, 0.1 + st.duration), b0 = stats(off, 0.1, 0.1 + st.duration), tail = stats(on, secs - 0.15, secs), d = dbf(b1.rms) - dbf(b0.rms);
    strows.push({ stinger: name, inst: st.inst, peak: f3(b1.peak), rms: f3(b1.rms), 'vs synth dB': f1(d), tailRms: f3(tail.rms), nan: nanCount(on), pass: b1.peak < 0.98 && nanCount(on) === 0 && tail.rms < 0.003 && Math.abs(d) < 5 });
  }
  table('Stingers with the sampled piano', ['stinger', 'inst', 'peak', 'rms', 'vs synth dB', 'tailRms', 'nan'], strows, 'pass: no clip, silent tail, within 5 dB of synth');

  // 5. fallback: piano URLs 404, piano off, and the bar-line latch
  const frows = [], dead = await loadedBank('/audio-404/');
  frows.push({ case: 'piano 404: not ready, flagged failed', result: `ready=${dead.pianoReady()} failed=${dead.pianoFailed()}`, pass: !dead.pianoReady() && dead.pianoFailed() });
  for (const name of ['spring', 'finale']) {
    const cyc = buildCycle(name), lim = cyc.barStarts[8] == null ? Infinity : cyc.barStarts[8] - 1e-9, ev = cyc.events.filter((e) => e.t < lim), end = Math.max(...ev.map((e) => e.t + e.dur)), secs = end + 5;
    const go = (E) => { const layer = E.ctx.createGain(); layer.gain.value = cyc.volume; layer.connect(E.duck); for (const e of ev) playNote(E, layer, e.inst, 0.1 + e.t, e.hz, e.dur, e.vel, e); };
    let a, b, threw = null;
    try { a = await renderD(secs, go, { samples: dead }); b = await renderD(secs, go, { samples: null }); } catch (e) { threw = e; }
    frows.push({ case: name + ': piano 404 plays the synth arrangement', result: threw ? 'THREW ' + threw.message : 'peak ' + f3(stats(a).peak), pass: !threw && sameBuf(a, b) && stats(a).peak > 0.02 });
    bank.enabled = false; const c2 = await renderD(secs, go, { samples: bank }); bank.enabled = true;
    frows.push({ case: name + ': useSamples(false) plays the synth arrangement', result: 'identical to no-samples engine: ' + sameBuf(c2, b), pass: sameBuf(c2, b) });
  }
  {
    const ctx = new OfflineAudioContext(2, SR, SR), E = createGraph(ctx, { offline: true, samples: bank }), L = ctx.createGain(), seq = [];
    bank.enabled = false; playNote(E, L, 'feltPiano', 0.1, 440, 1, 0.9, { bar: 0 }); seq.push(L._piano.on);
    bank.enabled = true; playNote(E, L, 'feltPiano', 0.2, 440, 1, 0.9, { bar: 0 }); seq.push(L._piano.on);
    playNote(E, L, 'feltPiano', 0.3, 440, 1, 0.9, { bar: 1 }); seq.push(L._piano.on);
    bank.enabled = false; playNote(E, L, 'feltPiano', 0.4, 440, 1, 0.9, { bar: 1 }); seq.push(L._piano.on);
    playNote(E, L, 'feltPiano', 0.5, 440, 1, 0.9, { bar: 2 }); seq.push(L._piano.on); bank.enabled = true;
    frows.push({ case: 'switch happens only at a bar line (synth, still synth in bar 0, sampled in bar 1, stays in bar 1, back to synth in bar 2)', result: seq.join(','), pass: seq.join(',') === 'false,false,true,true,false' });
  }
  table('Piano fallback and switching', ['case', 'result'], frows, 'pass: failures and the debug switch fall back to the bit-identical synth; the choice only changes at a bar line');
}

// ------------------------------------------------------------------ music render
async function checkMusicRender() {
  const rows = [];
  for (const name of Object.keys(score.arrangements)) {
    const cyc = buildCycle(name), lim = cyc.barStarts[8] == null ? Infinity : cyc.barStarts[8] - 1e-9;
    const evs = cyc.events.filter((e) => e.t < lim);
    const end = Math.max(...evs.map((e) => e.t + e.dur)), secs = end + 5;
    const r = await render(secs, (E) => {
      const layer = E.ctx.createGain(); layer.gain.value = cyc.volume; layer.connect(E.duck);
      for (const e of evs) playNote(E, layer, e.inst, 0.1 + e.t, e.hz, e.dur, e.vel);
    });
    const body = stats(r, 0.1, 0.1 + end), tail = stats(r, secs - 0.15, secs), bad = nanCount(r);
    const pass = body.peak < 0.98 && bad === 0 && body.peak > 0.02 && body.rms > 0.015 && body.rms < 0.2 && tail.rms < 0.003;
    rows.push({ arrangement: name, events: evs.length, 'music(s)': f1(end), peak: f3(body.peak), rms: f3(body.rms), tailRms: f3(tail.rms), nan: bad, pass });
  }
  table('Music: first 8 bars of every arrangement (Pip on), master chain, no safety clipper', ['arrangement', 'events', 'music(s)', 'peak', 'rms', 'tailRms', 'nan'], rows,
    'pass: peak<0.98, no NaN, rms 0.015..0.2, last 150 ms rms <0.003 after +5 s tail (finale includes its fermata)');
}

// ---------------------------------------------------------------- ambience render
async function checkAmbience() {
  const rows = [];
  for (const name of BED_NAMES) {
    const r = await render(12.5, (E) => {
      const bed = startBed(E, E.ambBus, name, { rate: 3 });
      bed.tick(9.5);
      bed.out.gain.setValueAtTime(1, 9.5); bed.out.gain.linearRampToValueAtTime(0, 10); bed.stop(10.05);
    });
    const body = stats(r, 0, 9.5), tail = stats(r, 12.35, 12.5), bad = nanCount(r);
    const env = envelope(mono(r), 0.25).slice(0, 38), mn = Math.min(...env), mx = Math.max(...env);
    const pass = body.peak < 0.98 && bad === 0 && body.peak > 0.001 && body.rms > 0.0015 && body.rms < 0.12 && tail.rms < 0.0015;
    rows.push({ bed: name, peak: f3(body.peak), rms: f3(body.rms), 'rms250ms min..max': f3(mn) + '..' + f3(mx), tailRms: f3(tail.rms), nan: bad, pass });
  }
  table('Ambience beds (10 s, event rate x3 so calls actually occur in the window)', ['bed', 'peak', 'rms', 'rms250ms min..max', 'tailRms', 'nan'], rows,
    'pass: peak<0.98, no NaN, not silent, rms 0.0015..0.12, silent after fade-out');
  const brows = [];
  for (const sp of BIRD_NAMES) {
    const r = await render(8, (E) => callBird(E, E.ambBus, sp, 0.2, { pan: 0 }));
    const dur = r.info, body = stats(r, 0.2, 0.2 + dur), bad = nanCount(r), m = mono(r);
    const cen = centroid(m, Math.floor(0.2 * SR), Math.min(m.length, Math.floor((0.2 + dur) * SR)), 4096);
    brows.push({ bird: sp, 'dur(s)': f3(dur), peak: f3(body.peak), rms: f3(body.rms), 'centroid(Hz)': Math.round(cen), pass: body.peak < 0.98 && bad === 0 && body.peak > 0.005 });
  }
  table('Bird calls (single call, dry of bed)', ['bird', 'dur(s)', 'peak', 'rms', 'centroid(Hz)'], brows);
}

async function checkLoops() {
  const rows = [], W = 8;
  const cases = [['purr', {}], ['wind', { strength: 0.2 }], ['wind', { strength: 0.8 }], ['sprinkler', { phase: 0.3 }]];
  for (const [n, o] of cases) {
    const r = await render(W, (E) => { const h = startLoop(E, n, E.sfxBus, o); h.tick(W); });
    const body = stats(r, 1, W), bad = nanCount(r);
    const env = envelope(mono(r), 0.1).slice(10), mn = Math.min(...env), mx = Math.max(...env);
    rows.push({ loop: n + (o.strength != null ? ' s=' + o.strength : ''), peak: f3(body.peak), rms: f3(body.rms), 'env100ms max/min': mn > 1e-6 ? f1(mx / mn) : 'inf', nan: bad, pass: body.peak < 0.98 && bad === 0 && body.rms > 0.003 && body.rms < 0.2 });
  }
  table('Loops (8 s; stats from 1 s)', ['loop', 'peak', 'rms', 'env100ms max/min', 'nan'], rows,
    'purr should breathe (a visible max/min); wind gusts; sprinkler is ticks over hiss');
}

async function checkVoices() {
  const rows = [], statement = 'We will go home now, and then we sleep.', question = 'Is it nearly dinner time, Pip?';
  const mean = (a) => a.reduce((s, x) => s + x, 0) / (a.length || 1);
  for (const who of Object.keys(VOICES)) {
    const tl = voiceTimeline(who, statement), tq = voiceTimeline(who, question);
    const r = await render(4, (E) => { for (const b of tl) playBlip(E, E.sfxBus, who, 0.1 + b.t, b.f, b.g, b.dur); });
    const body = stats(r, 0.1, 0.1 + tl[tl.length - 1].t + 0.2), tail = stats(r, 3.85, 4), bad = nanCount(r);
    const fq = tq.map((b) => b.f), n = Math.max(1, Math.floor(fq.length * 0.3));
    const qRise = mean(fq.slice(-n)) / mean(fq.slice(0, n));
    const fs = tl.map((b) => b.f), m = Math.max(1, Math.floor(fs.length * 0.2)), sFall = mean(fs.slice(-m)) / mean(fs.slice(0, m));
    const fmin = Math.min(...fs), fmax = Math.max(...fs);
    rows.push({ voice: who, blips: tl.length, 'blip/char': f3(tl.length / statement.length), 'f range(Hz)': Math.round(fmin) + '-' + Math.round(fmax), peak: f3(body.peak), rms: f3(body.rms), 'question rise x': f3(qRise), 'statement end/start x': f3(sFall), pass: body.peak < 0.98 && bad === 0 && body.rms > 0.002 && body.rms < 0.1 && tail.rms < 0.001 && qRise > 1.15 && sFall < 1.0 });
  }
  table('Dialogue blips (statement and question lines)', ['voice', 'blips', 'blip/char', 'f range(Hz)', 'peak', 'rms', 'question rise x', 'statement end/start x'], rows,
    'pass: quiet (rms 0.002..0.1), question ends >1.15x higher than it starts, statement ends lower than it starts');
}

// ------------------------------------------------------------- instrument spectra
async function checkInstruments() {
  const C4 = 261.63, C5 = 523.25, C6 = 1046.5, C3 = 130.81, G3 = 196, E3 = 164.81;
  const specs = [
    { n: 'feltPiano', play: (E, D, t) => instruments.feltPiano(E, D, t, C5, 1, 1), label: 'feltPiano C5' },
    { n: 'glock', play: (E, D, t) => instruments.glock(E, D, t, C6, 1, 1), label: 'glock C6' },
    { n: 'celesta', play: (E, D, t) => instruments.celesta(E, D, t, C6, 1, 1), label: 'celesta C6' },
    { n: 'pizz', play: (E, D, t) => instruments.pizz(E, D, t, C3, 1, 1), label: 'pizz C3' },
    { n: 'pluck', play: (E, D, t) => instruments.pluck(E, D, t, C4, 1, 1), label: 'pluck C4' },
    { n: 'pad', play: (E, D, t) => { for (const f of [C3, E3, G3]) instruments.pad(E, D, t, f, 2.4, 1); }, label: 'pad C3-E3-G3' },
  ];
  const same = ['feltPiano', 'glock', 'celesta', 'pizz', 'pluck', 'pad'].map((n) => ({
    n, label: n + ' C4', play: (E, D, t) => (n === 'pad' ? instruments.pad(E, D, t, C4, 2.4, 1) : instruments[n](E, D, t, C4, 1, 1)),
  }));
  const measure = async (s) => {
    const r = await render(8, (E) => { const g = E.ctx.createGain(); g.connect(E.musicBus); s.play(E, g, 0.05); }, { dry: true });
    const m = mono(r), env = envelope(m, 0.01);
    let pk = 0, pi = 0; env.forEach((v, i) => { if (v > pk) { pk = v; pi = i; } });
    let last = pi; env.forEach((v, i) => { if (i > pi && v > pk * 0.01) last = i; });
    const start = Math.floor(pi * 0.01 * SR);
    return { cen: centroid(m, start, Math.min(m.length, start + 16384), 8192), t40: (last - pi) * 0.01, peak: pk };
  };
  const rows = {}, res1 = [], res2 = [];
  for (const s of specs) { const q = await measure(s); rows[s.n] = q; res1.push({ instrument: s.label, 'centroid(Hz)': Math.round(q.cen), 'decay -40dB (s)': f3(q.t40), 'env peak': f3(q.peak) }); }
  const same2 = {};
  for (const s of same) { const q = await measure(s); same2[s.n] = q; res2.push({ instrument: s.label, 'centroid(Hz)': Math.round(q.cen), 'decay -40dB (s)': f3(q.t40) }); }
  const darker = rows.feltPiano.cen < rows.glock.cen, darker2 = same2.feltPiano.cen < same2.glock.cen;
  const others = (o, skip) => Object.keys(o).filter((k) => k !== 'pad' && !skip.includes(k));
  const padDarkAll = others(rows, []).every((k) => rows.pad.cen < rows[k].cen);
  const padDarkTonal = others(rows, ['pizz']).every((k) => rows.pad.cen < rows[k].cen);
  const padDarkAll2 = others(same2, []).every((k) => same2.pad.cen < same2[k].cen);
  const brighter2 = others(same2, []).filter((k) => same2.pad.cen > same2[k].cen).join(', ');
  res1.push({ instrument: 'CHECK feltPiano darker than glock (as used)', 'centroid(Hz)': Math.round(rows.feltPiano.cen) + ' < ' + Math.round(rows.glock.cen), pass: darker });
  res1.push({ instrument: 'CHECK pad darkest of the harmonic instruments, pizz bass excluded (as used)', 'centroid(Hz)': Math.round(rows.pad.cen) + ' vs next ' + Math.round(Math.min(...others(rows, ['pizz']).map((k) => rows[k].cen))), pass: padDarkTonal });
  res1.push({ instrument: 'info: pad darkest of ALL incl. pizz (as used)? ' + (padDarkAll ? 'yes' : 'NO, pizz is a C3 bass note'), 'centroid(Hz)': Math.round(rows.pad.cen) + ' vs pizz ' + Math.round(rows.pizz.cen) });
  table('Instruments in the register the score uses them (dry, one note; pad is a C-E-G chord)', ['instrument', 'centroid(Hz)', 'decay -40dB (s)', 'env peak'], res1);
  res2.push({ instrument: 'CHECK feltPiano darker than glock (same pitch)', 'centroid(Hz)': Math.round(same2.feltPiano.cen) + ' < ' + Math.round(same2.glock.cen), pass: darker2 });
  res2.push({ instrument: 'info: pad darkest at equal pitch? ' + (padDarkAll2 ? 'yes' : 'NO, brighter than: ' + brighter2), 'centroid(Hz)': Math.round(same2.pad.cen) });
  table('Instruments at the same pitch (C4), for a like-for-like comparison', ['instrument', 'centroid(Hz)', 'decay -40dB (s)'], res2);
}

// ---------------------------------------------------- music correctness (independent)
const PCS = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
const refHz = (n) => { const m = n.match(/^([A-G]#?)(\d)$/); return 440 * Math.pow(2, (12 * +m[2] + PCS[m[1]] - 57) / 12); };
const LET = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
function refThirdDown(n) { // letter arithmetic, not semitones
  const m = n.match(/^([A-G])(#?)(\d)$/); let i = LET.indexOf(m[1]) - 2, oct = +m[3];
  if (i < 0) { i += 7; oct -= 1; }
  return LET[i] + m[2] + oct;
}
const REF_CH = { ...score.chords, Dm: ['D3', 'F3', 'A3'], E7: ['E3', 'G#3', 'B3', 'D4'] };
const REF_MINOR = { C: 'Am', Em: 'C', F: 'Dm', G: 'Em', G7: 'E7', Am: 'F' };
function refTime(arr, total) {
  const spb0 = 60 / arr.tempo, L = (arr.ritardandoBars || 0) * 3, x0 = total - L;
  const spbAt = (x) => (!L || x < x0 ? spb0 : x >= total ? spb0 / 0.6 : spb0 * (1 + (1 / 0.6 - 1) * (x - x0) / L));
  return (b) => { // numeric integration, 1/64 beat steps
    let t = 0, x = 0; const h = 1 / 64;
    while (x + h <= b + 1e-12) { t += spbAt(x + h / 2) * h; x += h; }
    if (b - x > 1e-12) t += spbAt(x + (b - x) / 2) * (b - x);
    return t;
  };
}
function refEvents(name, pipOn) {
  const arr = score.arrangements[name], tr = Math.pow(2, (arr.transpose || 0) / 12), minor = arr.mode === 'relativeMinor';
  const bars = [];
  for (const sec of arr.form) for (let i = 0; i < 8; i++) {
    bars.push({ sec, i });
    if (arr.hesitate && (i === 3 || i === 7)) bars.push({ silent: true });
  }
  const total = bars.length * 3, tm = refTime(arr, total), ferm = arr.fermata || 0, evs = [];
  const A = { mel: score.phoebusA, ch: score.chordsA, pip: score[arr.pipLine] }, B = { mel: score.phoebusB, ch: score.chordsB };
  bars.forEach((b, bi) => {
    if (b.silent) return;
    const start = bi * 3, sd = b.sec === 'A' ? A : B;
    const walk = (str, role, useMinor) => {
      let pos = start;
      for (const tok of str.split(' ')) {
        const [n, ds] = tok.split(':'), d = parseFloat(ds), sw = (pos - start) % 1 === 0.5 ? arr.swing : 0;
        if (n !== 'r') {
          const nm = useMinor && minor ? refThirdDown(n) : n, st = pos + sw, en = pos + d + (Math.abs(pos + d - total) < 1e-9 ? ferm : 0);
          evs.push({ role, hz: refHz(nm) * tr, start: tm(st), dur: tm(en) - tm(st) });
        }
        pos += d;
      }
    };
    walk(sd.mel[b.i], 'melody', true);
    if (b.sec === 'A' && pipOn && arr.pipBars.includes(b.i + 1)) walk(A.pip[b.i], 'pip', false);
    const cn = minor ? REF_MINOR[sd.ch[b.i]] : sd.ch[b.i], notes = REF_CH[cn];
    if (arr.bass) evs.push({ role: 'bass', hz: (refHz(notes[0]) / 2) * tr, start: tm(start), dur: tm(start + 1) - tm(start) });
    if (arr.offbeats) for (const ob of [1, 2]) notes.slice(0, 3).forEach((nn, si) => evs.push({ role: 'off', hz: refHz(nn) * 2 * tr, start: tm(start + ob) + si * 0.015, dur: tm(start + ob + 1) - tm(start + ob) }));
    if (arr.pad) {
      const held = bars[bi + 1] && bars[bi + 1].silent ? 3 : 0, en = start + 3 + held + (Math.abs(start + 3 + held - total) < 1e-9 ? ferm : 0);
      for (const nn of notes) evs.push({ role: 'pad', hz: refHz(nn) * tr, start: tm(start), dur: tm(en) - tm(start) });
    }
  });
  return { evs, duration: tm(total + (arr.loop === false ? ferm : 0)), tm, total };
}
function drive(name, flags, cycles = 1.6) {
  const cyc = buildCycle(name), startAt = 10, outEv = [];
  let now = startAt - 0.2, maxA = 0, minA = Infinity;
  const p = new Player({ cycle: cyc, startAt, flags, now: () => now, emit: (ev, when) => { outEv.push({ ev, when }); const a = when - now; maxA = Math.max(maxA, a); minA = Math.min(minA, a); } });
  const end = startAt + cyc.duration * (cyc.loop ? cycles : 1) + 0.5;
  while (now < end) { p.tick(); now += 0.025; }
  return { cyc, out: outEv, startAt, maxA, minA };
}
const keyOf = (e) => e.role + '|' + String(Math.round(e.start * 1e5)).padStart(9, '0') + '|' + String(Math.round(e.hz * 100)).padStart(9, '0');
function compare(engine, ref) {
  const a = [...engine].sort((x, y) => (keyOf(x) < keyOf(y) ? -1 : 1)), b = [...ref].sort((x, y) => (keyOf(x) < keyOf(y) ? -1 : 1));
  if (a.length !== b.length) return { n: a.length, nref: b.length, ok: false, cents: NaN, dt: NaN, dd: NaN };
  let cents = 0, dt = 0, dd = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i].role !== b[i].role) return { n: a.length, nref: b.length, ok: false, cents: NaN, dt: NaN, dd: NaN };
    cents = Math.max(cents, Math.abs(1200 * Math.log2(a[i].hz / b[i].hz)));
    dt = Math.max(dt, Math.abs(a[i].start - b[i].start)); dd = Math.max(dd, Math.abs(a[i].dur - b[i].dur));
  }
  return { n: a.length, nref: b.length, ok: cents < 0.01 && dt < 2e-4 && dd < 5e-4, cents, dt, dd };
}

function checkMusicCorrectness() {
  const rows = [], add = (test, expected, got, pass) => rows.push({ test, expected, got, pass });
  // 1. every bar is exactly three beats
  const beatsOf = (s) => s.split(' ').reduce((x, t) => x + parseFloat(t.split(':')[1]), 0);
  let badBars = 0, nBars = 0;
  for (const part of [score.phoebusA, score.phoebusB, score.pipA, score.pipAResolved]) for (const b of part) { nBars++; if (Math.abs(beatsOf(b) - 3) > 1e-9) badBars++; }
  add('every score bar sums to 3 beats', nBars + ' bars, 0 bad', nBars + ' bars, ' + badBars + ' bad', badBars === 0);
  // 2. full event comparison for every arrangement (Pip on)
  const flagsOn = { pipFollowing: true };
  for (const name of Object.keys(score.arrangements)) {
    const d = drive(name, flagsOn), ref = refEvents(name, true);
    const cyc1 = d.out.filter((o) => o.when - d.startAt < d.cyc.duration - 1e-9).map((o) => ({ role: o.ev.role, hz: o.ev.hz, start: o.when - d.startAt, dur: o.ev.dur }));
    const c = compare(cyc1, ref.evs);
    add(`${name}: events match independent parse`, `${c.nref} events; dHz<0.01c, dt<0.2ms, ddur<0.5ms`, `${c.n} events; ${f3(c.cents)}c, ${f3(c.dt * 1000)}ms, ${f3(c.dd * 1000)}ms`, c.ok);
    add(`${name}: cycle length`, f3(ref.duration) + ' s', f3(d.cyc.duration) + ' s', Math.abs(ref.duration - d.cyc.duration) < 2e-4);
    if (d.cyc.loop) {
      const cyc2 = d.out.filter((o) => o.when - d.startAt >= d.cyc.duration - 1e-9).map((o) => ({ role: o.ev.role, hz: o.ev.hz, start: o.when - d.startAt - d.cyc.duration, dur: o.ev.dur }));
      const expectN = d.out.length - cyc1.length, c2 = compare(cyc2.filter((e) => e.start < d.cyc.duration * 0.55), ref.evs.filter((e) => e.start < d.cyc.duration * 0.55));
      add(`${name}: second pass repeats seamlessly`, 'same events, shifted by cycle length', `${expectN} events; ${f3(c2.dt * 1000)}ms drift`, c2.ok);
    }
    add(`${name}: scheduler look-ahead`, 'emitted 90..120 ms ahead of the clock', `${f1(d.minA * 1000)}..${f1(d.maxA * 1000)} ms`, d.minA > 0.09 && d.maxA <= 0.12 + 1e-9);
  }
  // 3. Pip gating
  { const off = drive('spring', {}), on = drive('spring', flagsOn), cyc = on.cyc;
    const pOff = off.out.filter((o) => o.ev.role === 'pip').length, pOn = on.out.filter((o) => o.when - on.startAt < cyc.duration && o.ev.role === 'pip');
    const bars = [...new Set(pOn.map((o) => o.ev.bar % 8 + 1))].sort().join(',');
    const inB = pOn.filter((o) => o.ev.bar >= 16 && o.ev.bar < 24).length;
    add('spring: Pip silent until pipFollowing', '0 pip notes', pOff + ' pip notes', pOff === 0);
    add('spring: Pip sounds only in bars 4 and 8 of A', '9 notes (3 A sections x 3), bars 4,8, none in B', `${pOn.length} notes, bars ${bars}, ${inB} in B`, pOn.length === 9 && bars === '4,8' && inB === 0);
}
  { const flags = {}, cyc = buildCycle('spring'), got = []; let now = 0;
    const p = new Player({ cycle: cyc, startAt: 0, flags, now: () => now, emit: (ev) => got.push(ev) });
    const bar4 = cyc.barStarts[3] - 0.4; // during bar 3, just before Pip's first fragment
    while (now < bar4) { p.tick(); now += 0.025; } flags.pipFollowing = true;
    while (now < cyc.barStarts[8]) { p.tick(); now += 0.025; }
    const n = got.filter((e) => e.role === 'pip').length;
    add('spring: flipping pipFollowing on mid-bar 3 is heard in bar 4', '3 notes by bar 9', n + ' pip notes by bar 9', n === 3); }
  for (const name of ['summer', 'autumnHome', 'winter', 'finale']) {
    const d = drive(name, {}); const n = d.out.filter((o) => o.ev.role === 'pip' && o.when - d.startAt < d.cyc.duration).length;
    add(`${name}: Pip line not gated (no pipAfter)`, '>0 pip notes', n + ' pip notes', n > 0);
  }
  add('summer: Pip only in A sections, none under B', '0 in bars 9-16', (() => { const d = drive('summer', {}); return d.out.filter((o) => o.ev.role === 'pip' && o.ev.bar >= 8 && o.ev.bar < 16).length + ' in bars 9-16'; })(), drive('summer', {}).out.filter((o) => o.ev.role === 'pip' && o.ev.bar >= 8 && o.ev.bar < 16).length === 0);
  // 4. finale
  { const cyc = buildCycle('finale'), mel = cyc.events.filter((e) => e.role === 'melody'), pip = cyc.events.filter((e) => e.role === 'pip');
    const lastM = mel[mel.length - 1], lastP = pip[pip.length - 1], tonic = 440 * Math.pow(2, (73 - 69) / 12), ratio = lastP.hz / lastM.hz;
    add('finale: melody ends on its tonic (C5 up a semitone = C#5)', f3(tonic) + ' Hz', f3(lastM.hz) + ' Hz', Math.abs(lastM.hz / tonic - 1) < 1e-9);
    add("finale: Pip's last note is a major third above an octave up", f3(Math.pow(2, 16 / 12)) + ' x', f3(ratio) + ' x (E6)', Math.abs(ratio - Math.pow(2, 16 / 12)) < 1e-9);
    add('finale: Pip uses the resolved line (bar 8 = E, not D)', 'E6 up a semitone = F6 1396.913 Hz', f3(lastP.hz) + ' Hz', Math.abs(lastP.hz - 1396.913) < 0.01);
    const bd = cyc.barStarts.map((s, i) => (i < 7 ? cyc.barStarts[i + 1] : cyc.tm(cyc.total)) - s), spb0 = 60 / 66;
    add('finale: ritardando over last 2 bars', 'bars 1-6 = 3 beats; 7 < 8; bar 8 -> ~1/0.6 of tempo', bd.map((x) => f3(x)).join(' '), bd.slice(0, 6).every((x) => Math.abs(x - 3 * spb0) < 1e-9) && bd[6] > bd[0] * 1.1 && bd[7] > bd[6] && bd[7] / bd[0] < 1 / 0.6);
    const endSpb = (cyc.tm(cyc.total + 1) - cyc.tm(cyc.total)) ; // tempo past the end
    add('finale: slows to ~60% tempo', f3(spb0 / 0.6) + ' s/beat', f3(endSpb) + ' s/beat', Math.abs(endSpb - spb0 / 0.6) < 1e-9);
    const extra = lastM.dur - (cyc.tm(cyc.total) - lastM.t);
    add('finale: fermata holds the last notes 4 extra beats', f3(4 * spb0 / 0.6) + ' s extra', f3(extra) + ' s extra (final note ' + f3(lastM.dur) + ' s)', Math.abs(extra - 4 * spb0 / 0.6) < 1e-6);
    const padLast = cyc.events.filter((e) => e.role === 'pad' && e.t > cyc.barStarts[7] - 1e-9);
    add('finale: last chord sustained by the pad through the fermata', 'pad ends with the melody', padLast.map((e) => f3(e.t + e.dur)).join(',') + ' vs ' + f3(lastM.t + lastM.dur), padLast.every((e) => Math.abs(e.t + e.dur - (lastM.t + lastM.dur)) < 1e-9));
    add('finale: plays once (loop false)', 'false', String(cyc.loop), cyc.loop === false);
    const d = drive('finale', flagsOn), n = d.out.length;
    add('finale: scheduler stops after one pass', 'no events past cycle end', n + ' events total, last at +' + f3(d.out[n - 1].when - d.startAt) + ' s', d.out[n - 1].when - d.startAt < cyc.duration); }
  // 5. autumn relativeMinor + hesitate
  { const cyc = buildCycle('autumnAlone'), mel = cyc.events.filter((e) => e.role === 'melody'), spb = 60 / 66;
    add('autumnAlone: bar 1 E4 sounds as C4 (diatonic third down)', f3(261.6256) + ' Hz', f3(mel[0].hz) + ' Hz', Math.abs(mel[0].hz - 261.6256) < 0.01);
    add('autumnAlone: bar 3 A4 sounds as F4', f3(349.2282) + ' Hz', f3(mel.find((e) => e.bar === 2).hz) + ' Hz', Math.abs(mel.find((e) => e.bar === 2).hz - 349.2282) < 0.01);
    add('autumnAlone: final C5 sounds as A4 (tune ends on A minor tonic)', '440 Hz', f3(mel[mel.length - 1].hz) + ' Hz', Math.abs(mel[mel.length - 1].hz - 440) < 0.01);
    add('autumnAlone: silent bar inserted after bars 4 and 8 (10 bars)', 'no melody in bars idx 4 and 9; length 30 beats', `${mel.filter((e) => e.bar === 4 || e.bar === 9).length} notes there; ${f3(cyc.duration / spb)} beats`, mel.every((e) => e.bar !== 4 && e.bar !== 9) && Math.abs(cyc.duration / spb - 30) < 1e-9);
    const pads = cyc.events.filter((e) => e.role === 'pad' && e.bar === 3);
    add('autumnAlone: pad sustains through the hesitation bar', '6 beats', f3(pads[0].dur / spb) + ' beats', Math.abs(pads[0].dur / spb - 6) < 1e-9);
    const padB1 = cyc.events.filter((e) => e.role === 'pad' && e.bar === 0).map((e) => Math.round(e.hz)).sort().join(',');
    add('autumnAlone: bar 1 chord C -> Am (A3 C4 E4)', '220,262,330', padB1, padB1 === '220,262,330');
    const bars = cyc.events.filter((e) => e.role === 'pad').reduce((m, e) => { m[e.bar] = (m[e.bar] || []).concat(Math.round(e.hz)); return m; }, {});
    const cs = Object.keys(bars).map((k) => bars[k].sort((a, b) => a - b).join('/')).join(' | ');
    const exp = ['Am', 'C', 'Dm', 'Em', 'Am', 'Dm', 'E7', 'Am'].map((c) => REF_CH[c].map((n) => Math.round(refHz(n))).sort((a, b) => a - b).join('/')).join(' | ');
    add('autumnAlone: chord map C Em F G C F G7 C -> Am C Dm Em Am Dm E7 Am', exp, cs, cs === exp);
    const r = buildCycle('autumnResolve');
    add('autumnResolve: no hesitation, pizz bass enters', '8 bars, bass present', `${r.barStarts.length} bars, ${r.events.filter((e) => e.role === 'bass').length} bass notes, first bass ${f3(r.events.find((e) => e.role === 'bass').hz)} Hz (A2=110)`, r.barStarts.length === 8 && Math.abs(r.events.find((e) => e.role === 'bass').hz - 110) < 0.01); }
  // 6. swing, transpose, accompaniment
  { const cyc = buildCycle('summer'), spb = 60 / 116, m = cyc.events.filter((e) => e.role === 'melody');
    add('summer: transpose +5, bar 1 E4 sounds as A4', '440 Hz', f3(m[0].hz) + ' Hz', Math.abs(m[0].hz - 440) < 0.01);
    const swung = m.find((e) => e.bar === 1 && Math.abs(e.beat - (3 + 1.5 + 0.08)) < 1e-9);
    add('summer: swing delays off-beat eighth (bar 2 A4 at beat 1.5) by 0.08 beat', f3((3 + 1.5 + 0.08) * spb) + ' s', swung ? f3(swung.t) + ' s' : 'not found', !!swung && Math.abs(swung.t - (4.58) * spb) < 1e-9);
    const off = cyc.events.filter((e) => e.role === 'off' && e.bar === 0);
    add('summer: pluck strum on beats 2 and 3, 3 notes 15 ms apart', '6 events; 2 strums', `${off.length} events; offsets ${[...new Set(off.map((e) => f3((e.t - Math.floor(e.t / spb + 1e-9) * spb) * 1000)))].join(',')} ms`, off.length === 6 && Math.abs(off[1].t - off[0].t - 0.015) < 1e-9);
    const t = buildCycle('title'), b = t.events.find((e) => e.role === 'bass');
    add('title: bass = chord root an octave down on beat 1 (C2)', '65.406 Hz at t=0', f3(b.hz) + ' Hz at t=' + f3(b.t), Math.abs(b.hz - 65.406) < 0.01 && b.t === 0);
    const w = buildCycle('winter');
    add('winter: transpose +1, form A B A (24 bars), B has no Pip', '24 bars; first note F4+... = F4', `${w.barStarts.length} bars; first ${f3(w.events.find((e) => e.role === 'melody').hz)} Hz (E4+1=F4 349.228)`, w.barStarts.length === 24 && Math.abs(w.events.find((e) => e.role === 'melody').hz - 349.228) < 0.01);
    const sp = buildCycle('spring');
    add('spring: tempo 100, form A A B A (32 bars, no swing)', '32 bars; 57.6 s', `${sp.barStarts.length} bars; ${f3(sp.duration)} s`, sp.barStarts.length === 32 && Math.abs(sp.duration - 57.6) < 1e-9);
    const fs = sp.events.find((e) => e.bar === 18 && e.role === 'melody' && Math.abs(e.hz - 369.994) < 0.01);
    add('spring: the "wrong" F#4 in section B bar 3 is present', 'F#4 = 369.994 Hz', fs ? f3(fs.hz) + ' Hz' : 'missing', !!fs); }
  // 7. stingers
  for (const name of Object.keys(score.stingers)) {
    const s = score.stingers[name], ev = stingerEvents(name), spb = 60 / s.tempo; let pos = 0, ok = true, n = 0;
    for (const tok of s.notes.split(' ')) {
      const [nm, ds] = tok.split(':'), d = parseFloat(ds);
      if (nm !== 'r') { const e = ev.events[n++]; if (!e || Math.abs(e.hz - refHz(nm)) > 1e-6 || Math.abs(e.t - pos * spb) > 1e-9 || Math.abs(e.dur - d * spb) > 1e-9) ok = false; }
      pos += d;
    }
    add(`stinger ${name}: pitches and timing`, `${n} notes, ${f3(pos * spb)} s on ${s.instrument}`, `${ev.events.length} notes, ${f3(ev.duration)} s on ${ev.inst}`, ok && n === ev.events.length && Math.abs(ev.duration - pos * spb) < 1e-9);
  }
  table('Music correctness (engine events vs an independent parse of score.js)', ['test', 'expected', 'got'], rows,
    'The reference uses letter arithmetic for the diatonic third, Hz scaling for transpose, and numeric integration (1/64-beat steps) for tempo, ritardando and fermata.');
}

// -------------------------------------------------------------------------- run
async function runChecks() {
  $('results').innerHTML = ''; out.tables.length = 0; out.summary = { pass: 0, fail: 0 };
  window.__done = false;
  const steps = [['music correctness', async () => checkMusicCorrectness()], ['instrument spectra', checkInstruments], ['music render', checkMusicRender], ['sfx render', checkSfx], ['ambience render', checkAmbience], ['loops', checkLoops], ['voices', checkVoices], ['samples', checkSamples], ['piano', checkPiano]];
  try {
    for (const [name, fn] of steps) { $('runstate').textContent = 'running: ' + name + '...'; await fn(); }
    $('runstate').textContent = `done: ${out.summary.pass} pass, ${out.summary.fail} fail`;
  } catch (e) {
    $('runstate').textContent = 'ERROR: ' + e.message; out.error = e.stack || String(e);
  }
  window.__checks = out; window.__done = true;
}
window.__runChecks = runChecks;
// just the sample checks (faster while tuning)
window.__runSamples = async (which) => { $('results').innerHTML = ''; out.tables.length = 0; out.summary = { pass: 0, fail: 0 }; try { await (which === 'piano' ? checkPiano() : checkSamples()); } catch (e) { out.error = e.stack || String(e); } window.__checks = out; return out; };
window.__t = { refEvents, drive, compare };
buildUI();
