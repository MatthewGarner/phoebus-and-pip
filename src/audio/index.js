// Phoebus & Pip audio engine: everything synthesised with the Web Audio API.
// Import { audio } from './audio/index.js'. Every call is a safe no-op when Web Audio is
// missing, the context is suspended, or unlock() has not been called yet.
import * as score from './score.js';
import { createGraph, clamp } from './graph.js';
import { playNote } from './instruments.js';
import { buildCycle, stingerEvents, Player, LOOKAHEAD } from './music.js';
import { playSfx, SFX_NAMES, startLoop, voiceTimeline, playBlip } from './sfx.js';
import { createBank, ENV_FPS } from './samples.js';
import { startBed, callBird, BED_NAMES, BIRD_NAMES, birdKey } from './ambience.js';

const MAX_SFX = 22; // concurrent one-shots; extras are dropped
const TICK_MS = 25;

let samplesOn = true, pianoOn = true, bank = null;
let E = null, ctx = null, failed = false, unlocked = false, muted = false, timer = null, hooked = false;
const vol = { master: 0.8, music: 0.7, sfx: 0.8, ambience: 0.7 };
const flags = {};
const want = { music: null, amb: null, loops: {} };
const players = [];   // running music players
let cur = null;       // newest non-stopping player
const sfxEnds = [];
let amb = null;       // { name, bed }
const dying = [];     // fading-out beds
const loops = {};
let vq = null;        // voice queue
let warned = {};

const warn = (k, msg) => { if (!warned[k]) { warned[k] = 1; try { console.warn('[audio] ' + msg); } catch (e) { /* no console */ } } };
const safe = (fn) => (...a) => { try { return fn(...a); } catch (e) { warn('err:' + e.message, e.message); return undefined; } };
const running = () => !!(E && unlocked && ctx.state === 'running');

// ----------------------------------------------------------------- lifecycle
function init() {
  if (E) return true;
  if (failed) return false;
  try {
    const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!AC) { failed = true; return false; }
    ctx = new AC({ latencyHint: 'interactive' });
    bank = createBank(ctx, { enabled: samplesOn });
    bank.pianoOn = pianoOn;
    E = createGraph(ctx, { samples: bank });
    applyVolumes(true);
    ctx.onstatechange = onState;
    if (!hooked && typeof document !== 'undefined') {
      hooked = true;
      document.addEventListener('visibilitychange', onVisibility);
      window.addEventListener('pagehide', () => { try { ctx.suspend(); } catch (e) { /* ignore */ } });
      window.addEventListener('pageshow', onVisibility);
      // after an iOS interruption (call, lock) the next touch brings the sound back
      const regain = () => { if (unlocked && ctx.state !== 'running' && !document.hidden) ctx.resume().catch(() => {}); };
      window.addEventListener('pointerdown', regain, { passive: true });
      window.addEventListener('touchend', regain, { passive: true });
    }
    return true;
  } catch (e) {
    failed = true; E = null; ctx = null;
    return false;
  }
}

let keepAwake = false; // (debug: a test that listens keeps the engine running in a hidden page)
function onVisibility() {
  if (!ctx || keepAwake) return;
  try {
    if (document.hidden) { if (ctx.state === 'running') ctx.suspend(); } else if (unlocked) ctx.resume();
  } catch (e) { /* ignore */ }
}

function onState() {
  if (!ctx) return;
  if (ctx.state === 'running' && unlocked) {
    if (!timer) timer = setInterval(tick, TICK_MS);
    syncWanted();
  } else if (timer) { clearInterval(timer); timer = null; }
}

function unlock() {
  // Gesture listeners also handle returning from an iOS interruption.
  // Once running, taps need no new source, resume call or sample warmup.
  if (running()) return Promise.resolve(true);
  if (!init()) return Promise.resolve(false);
  unlocked = true;
  try {
    // iOS: play a silent buffer inside the gesture, and resume
    const b = ctx.createBuffer(1, 1, 22050), s = ctx.createBufferSource();
    s.buffer = b; s.connect(ctx.destination); s.start(0);
  } catch (e) { /* ignore */ }
  let p;
  try { p = ctx.resume(); } catch (e) { p = null; }
  if (ctx.state === 'running') onState();
  try { bank.warm(); } catch (e) { /* samples are optional */ }
  return Promise.resolve(p).then(() => { onState(); return ctx.state === 'running'; }, () => false);
}

function syncWanted() {
  if (want.music && (!cur || cur.name !== want.music.name)) startMusic(want.music.name, want.music.fade);
  if (want.amb && (!amb || amb.name !== want.amb.name)) startAmbience(want.amb.name, want.amb.fade);
  for (const k of Object.keys(want.loops)) if (!loops[k]) setLoop(k, true, want.loops[k]);
}

function tick() {
  if (!running()) return;
  const now = ctx.currentTime;
  try { musicTick(now); } catch (e) { warn('mt' + e.message, 'music tick: ' + e.message); }
  try { ambTick(now); } catch (e) { warn('at' + e.message, 'ambience tick: ' + e.message); }
  try { voiceTick(now); } catch (e) { warn('vt' + e.message, 'voice tick: ' + e.message); }
  for (const k of Object.keys(loops)) { try { loops[k].tick(now + 0.25); } catch (e) { warn('lt' + e.message, e.message); } }
}

// ------------------------------------------------------------------- volume
function applyVolumes(immediate) {
  if (!E) return;
  const t = ctx.currentTime;
  const set = (p, v) => { if (immediate) p.value = v; else p.setTargetAtTime(v, t, 0.05); };
  set(E.master.gain, vol.master * 0.85);
  set(E.musicBus.gain, vol.music);
  set(E.sfxBus.gain, vol.sfx);
  set(E.ambBus.gain, vol.ambience);
}

function setVolume(v = {}) {
  for (const k of Object.keys(vol)) if (typeof v[k] === 'number' && isFinite(v[k])) vol[k] = clamp(v[k], 0, 1);
  applyVolumes(false);
}

function setMuted(m) {
  muted = !!m;
  if (E) E.mute.gain.setTargetAtTime(muted ? 0 : 1, ctx.currentTime, 0.03);
}

// -------------------------------------------------------------------- music
function startMusic(name, fade) {
  if (!running()) return;
  const arr = score.arrangements[name];
  if (!arr) { warn('arr' + name, 'unknown arrangement ' + name); return; }
  const now = ctx.currentTime;
  if (cur && cur.name === name && !cur.stopping && !cur.player.done) return;
  fade = fade == null ? 1.2 : fade;
  const cycle = buildCycle(name), layer = ctx.createGain();
  layer.gain.value = 0; layer.connect(E.duck);
  let startAt = now + 0.06;
  const old = cur && !cur.stopping && !(cur.player.done && now > cur.player.endAt) ? cur : null;
  if (old) {
    startAt = old.player.done ? now + 0.06 : old.player.nextBarTime(now + LOOKAHEAD + 0.02);
    old.stopping = true;
    old.player.stopAt = startAt;
    old.layer.gain.cancelScheduledValues(startAt);
    old.layer.gain.setValueAtTime(old.layer.gain.value, startAt);
    old.layer.gain.linearRampToValueAtTime(0, startAt + Math.max(fade, 0.05));
    old.killAt = startAt + fade + 4;
  }
  const fadeIn = fade * 0.5;
  layer.gain.setValueAtTime(fade > 0 ? 0 : cycle.volume, now);
  if (fade > 0) { layer.gain.setValueAtTime(0, startAt); layer.gain.linearRampToValueAtTime(cycle.volume, startAt + Math.max(fadeIn, 0.05)); } else layer.gain.setValueAtTime(cycle.volume, startAt);
  const p = {
    name, layer, stopping: false, killAt: Infinity,
    player: new Player({
      cycle, startAt, flags,
      now: () => ctx.currentTime,
      emit: (ev, when) => playNote(E, layer, ev.inst, when, ev.hz, ev.dur, ev.vel, ev),
    }),
  };
  players.push(p);
  cur = p;
}

function musicTick(now) {
  for (let i = players.length - 1; i >= 0; i--) {
    const p = players[i];
    p.player.tick();
    if (p.player.done && p.killAt === Infinity) p.killAt = p.player.endAt + 8;
    if (now > p.killAt) {
      try { p.layer.disconnect(); } catch (e) { /* gone */ }
      if (cur === p) cur = null;
      players.splice(i, 1);
    }
  }
}

function musicStop({ fade = 1.5 } = {}) {
  want.music = null;
  if (!running() || !cur) return;
  const now = ctx.currentTime;
  for (const p of players) {
    if (p.stopping) continue;
    p.stopping = true; p.player.stopAt = now;
    p.layer.gain.cancelScheduledValues(now);
    p.layer.gain.setValueAtTime(p.layer.gain.value, now);
    p.layer.gain.linearRampToValueAtTime(0, now + Math.max(fade, 0.03));
    p.killAt = now + fade + 4;
  }
  cur = null;
}

function stinger(name) {
  if (!running()) return;
  const s = stingerEvents(name);
  if (!s) { warn('st' + name, 'unknown stinger ' + name); return; }
  const now = ctx.currentTime, t0 = now + 0.03, g = ctx.createGain();
  g.gain.value = 0.55; g.connect(E.musicBus);
  for (const ev of s.events) playNote(E, g, s.inst, t0 + ev.t, ev.hz, ev.dur, ev.vel);
  const dg = E.duck.gain;
  dg.cancelScheduledValues(now);
  dg.setValueAtTime(dg.value, now);
  dg.linearRampToValueAtTime(0.55, t0 + 0.06);
  dg.setValueAtTime(0.55, t0 + s.duration);
  dg.linearRampToValueAtTime(1, t0 + s.duration + 0.8);
  setTimeout(() => { try { g.disconnect(); } catch (e) { /* gone */ } }, (s.duration + 5) * 1000);
}

const music = {
  play(name, o = {}) {
    want.music = { name, fade: o.fade };
    safe(startMusic)(name, o.fade);
  },
  stop: safe(musicStop),
  setFlag(name, on) { flags[name] = !!on; },
  stinger: safe(stinger),
  names: () => Object.keys(score.arrangements),
  stingerNames: () => Object.keys(score.stingers),
};

// ---------------------------------------------------------------- ambience
function startAmbience(name, fade) {
  if (!running()) return;
  const now = ctx.currentTime;
  fade = fade == null ? 2.5 : fade;
  if (amb) {
    const a = amb, g = a.bed.out.gain;
    g.cancelScheduledValues(now); g.setValueAtTime(g.value, now); g.linearRampToValueAtTime(0, now + Math.max(fade, 0.03));
    a.killAt = now + fade + 0.2; dying.push(a); amb = null;
  }
  if (!name) return;
  const bed = startBed(E, E.ambBus, name, {});
  if (!bed) { warn('bed' + name, 'unknown ambience ' + name); return; }
  const g = bed.out.gain;
  g.setValueAtTime(0, now); g.linearRampToValueAtTime(1, now + Math.max(fade, 0.03));
  amb = { name, bed, killAt: Infinity };
}

function ambTick(now) {
  if (amb) amb.bed.tick(now + 0.25);
  for (let i = dying.length - 1; i >= 0; i--) {
    if (now > dying[i].killAt) {
      try { dying[i].bed.stop(now); dying[i].bed.out.disconnect(); } catch (e) { /* gone */ }
      dying.splice(i, 1);
    }
  }
}

const ambience = {
  set(name, o = {}) {
    if (name && !BED_NAMES.includes(name)) { warn('bed' + name, 'unknown ambience ' + name); return; }
    want.amb = name ? { name, fade: o.fade } : null;
    if (!name && !running()) return;
    if (running() && amb && amb.name === name) return;
    safe(startAmbience)(name || null, o.fade);
  },
  bird: safe((species, o = {}) => {
    if (!running()) return null;
    const t = ctx.currentTime + 0.02;
    E._last = null;
    const dur = callBird(E, E.ambBus, species, t, o);
    return dur > 0 ? cueFrom(t, dur, E._last) : null;
  }),
  names: () => BED_NAMES.slice(),
  birdNames: () => BIRD_NAMES.slice(),
};

// ---------------------------------------------------------------------- cues
// What a sound will do, for whoever animates it: { lead, dur, end, env, sample }.
//   lead  seconds from now until it is heard (its scheduled start plus the device's output latency)
//   dur   its length in seconds; end: when it has gone quiet (a recording's silent tail is not counted)
//   env   a loudness envelope in the sound's own time, 100 frames per second (0..1), or null for a synthesised sound
const outLatency = () => (ctx ? (ctx.baseLatency || 0) + (ctx.outputLatency || 0) : 0);
function cueFrom(t, dur, last) {
  const c = { lead: Math.max(0, t - ctx.currentTime) + outLatency(), dur, end: dur, env: null, sample: false, onset: 0, syllables: [0] };
  const src = last && last.t === t && bank ? bank.envOf(last.buf) : null;
  if (!src) return c;
  const n = Math.max(1, Math.ceil(dur * ENV_FPS)), env = new Float32Array(n);
  let end = 0;
  for (let k = 0; k < n; k++) {
    const tau = k / ENV_FPS;
    let pos = tau * last.rate;
    if (last.glide && tau > last.glide.from) {
      const g = last.glide, x = Math.min(1, (tau - g.from) / Math.max(1e-3, g.to - g.from));
      pos = g.from * last.rate + (tau - g.from) * last.rate * (1 + (g.mult - 1) * x * 0.5);
    }
    const i = Math.floor((last.off + pos) * ENV_FPS);
    let v = src[Math.min(src.length - 1, i)] || 0;
    if (tau < last.a) v *= tau / last.a;
    if (tau > dur - last.r) v *= Math.max(0, (dur - tau) / last.r);
    env[k] = v;
    if (v > 0.06) end = tau + 1 / ENV_FPS;
  }
  c.env = env;
  c.end = Math.min(dur, Math.max(0.05, end));
  c.sample = true;
  // where it becomes audible, and where each syllable starts (a rise past half loudness after a dip)
  let on = 0;
  while (on < env.length && env[on] < 0.06) on++;
  c.onset = Math.min(c.end, on / ENV_FPS);
  c.syllables = [];
  let low = true;
  for (let k = on; k < env.length; k++) {
    if (low && env[k] > 0.45) {
      c.syllables.push(k / ENV_FPS);
      low = false;
    } else if (!low && env[k] < 0.28) low = true;
  }
  return c;
}

// ---------------------------------------------------------------------- sfx
// opts.delay: start this many seconds later (a scene that wants the sound to land on a beat of its animation)
function sfx(name, opts = {}) {
  if (!running()) return null;
  const now = ctx.currentTime;
  while (sfxEnds.length && sfxEnds[0] < now) sfxEnds.shift();
  if (sfxEnds.length >= MAX_SFX || E.active > E.cap) return null;
  const t = now + 0.005 + Math.max(0, (opts && opts.delay) || 0);
  E._last = null;
  E._syllables = null;
  const dur = playSfx(E, E.sfxBus, name, t, opts || {});
  if (dur < 0) { warn('sfx' + name, 'unknown sfx ' + name); return null; }
  sfxEnds.push(t + dur);
  sfxEnds.sort((a, b) => a - b);
  const cue = cueFrom(t, dur, E._last);
  if (E._syllables) cue.syllables = E._syllables;
  return cue;
}

// -------------------------------------------------------------------- voice
// voice(who, text, { cps, volume }): blips are paced as if the line types at `cps`
// characters per second (default 38). A new line cuts the previous one off.
// Each line's blips go through their own gain, so stopping a line (the typing finished, or the player tapped to finish it)
// silences the blips already scheduled ahead as well, at once. The line starts early by the output latency, so the first
// blip is heard as the first letter appears.
function voice(who, text, o = {}) {
  if (!running()) return;
  voiceStop();
  const tl = voiceTimeline(who, text, o.cps || 38);
  if (!tl.length) return;
  const out = ctx.createGain();
  out.gain.value = 1;
  out.connect(E.sfxBus);
  vq = { who, tl, i: 0, t0: ctx.currentTime + Math.max(0.005, 0.02 - outLatency()), vol: o.volume == null ? 1 : o.volume, out };
  voiceTick(ctx.currentTime);
}
function voiceStop() {
  const q = vq;
  vq = null;
  if (!q || !q.out || !ctx) return;
  const t = ctx.currentTime, g = q.out.gain;
  try {
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(0, t + 0.012);
  } catch (e) { /* gone */ }
  setTimeout(() => { try { q.out.disconnect(); } catch (e) { /* gone */ } }, 600);
}
voice.stop = () => voiceStop();

function voiceTick(now) {
  if (!vq) return;
  const h = now + LOOKAHEAD;
  while (vq.i < vq.tl.length) {
    const b = vq.tl[vq.i], when = vq.t0 + b.t;
    if (when >= h) return;
    vq.i++;
    playBlip(E, vq.out, vq.who, Math.max(when, now), b.f, b.g * vq.vol, b.dur);
  }
  // (the line has run out of letters: the gain stays until the next line or a stop)
}

// -------------------------------------------------------------------- loops
function setLoop(name, on, o = {}) {
  if (on) {
    want.loops[name] = o;
    if (!running()) return;
    if (loops[name]) { loops[name].update(o); return; }
    const h = startLoop(E, name, E.sfxBus, o);
    if (h) loops[name] = h; else warn('loop' + name, 'unknown loop ' + name);
  } else {
    delete want.loops[name];
    const h = loops[name];
    if (h) { delete loops[name]; h.stop(o.fade); }
  }
}

// ---------------------------------------------------------------------- api
let wd = 0;
export const audio = {
  init: safe(() => { init(); }),
  unlock: () => { try { return unlock(); } catch (e) { return Promise.resolve(false); } },
  setMuted: safe(setMuted),
  isMuted: () => muted,
  setVolume: safe(setVolume),
  getVolume: () => ({ ...vol }),
  music,
  ambience,
  sfx: safe(sfx),
  keepAwake: (on) => { keepAwake = !!on; if (on && ctx && unlocked && ctx.state !== 'running') ctx.resume().catch(() => {}); },
  /** seconds between scheduling a sound now and hearing it (the device's output latency plus our scheduling margin) */
  lead: () => (ctx ? 0.005 + outLatency() : 0),
  /** decode these sample groups now (cats: 'phoebus','pip','dinner','purr'; birds: 'robin','blackbird',...). Resolves when ready. */
  preload: (groups) => { try { return bank ? Promise.all(groups.map((g) => bank.loadGroup(g))) : Promise.resolve(); } catch (e) { return Promise.resolve(); } },
  samplesReady: (groups) => !!(bank && groups.every((g) => bank.groupReady(g))),
  voice: Object.assign(safe(voice), { stop: voice.stop }),
  loop: safe(setLoop),
  // Debug: false = fully synthesised sound, true (default) = recorded samples where loaded.
  useSamples: (on) => { if (on !== undefined) { samplesOn = !!on; if (bank) bank.enabled = samplesOn; } return samplesOn; },
  // Debug: the piano alone (true/default = real piano once all its notes have loaded; takes effect at the next bar).
  usePiano: (on) => { if (on !== undefined) { pianoOn = !!on; if (bank) bank.pianoOn = pianoOn; } return pianoOn; },
  // Which recordings have loaded / failed (for the test page).
  samplesStatus: () => {
    const st = bank ? bank.state : {}, ks = Object.keys(st);
    return { enabled: samplesOn, piano: bank ? bank.pianoReady() : false, loaded: ks.filter((k) => st[k].ok).length, failed: ks.filter((k) => st[k].failed), total: ks.length };
  },
  _bank: () => bank,
  // Optional per-frame hook: a once-a-second watchdog that nudges a stalled context.
  update: safe((dt) => {
    wd += dt || 0;
    if (wd < 1) return;
    wd = 0;
    if (unlocked && ctx && ctx.state === 'suspended' && typeof document !== 'undefined' && !document.hidden) ctx.resume().catch(() => {});
  }),
  // Introspection for the test page.
  status: () => ({ supported: !failed, ready: !!E, unlocked, state: ctx ? ctx.state : 'none', muted, activeVoices: E ? E.active : 0, music: cur ? cur.name : null, ambience: amb ? amb.name : null }),
  sfxNames: () => SFX_NAMES.slice(),
  loopNames: () => ['purr', 'sprinkler', 'wind', 'fur'],
  voiceNames: () => ['phoebus', 'pip', 'conker', 'human'],
  birdKey,
};

export default audio;
