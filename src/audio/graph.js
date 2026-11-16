// Shared audio graph and low-level helpers. Everything here works against a live
// AudioContext or an OfflineAudioContext, so the same synthesis code is used by
// the game and by the render checks in test.html.

export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, u) => a + (b - a) * u;
export const semis = (n) => Math.pow(2, n / 12);

// Build the bus graph:
//   layers -> duck -> musicBus \
//   sfxBus                      > master -> compressor -> limiter -> mute -> safety -> destination
//   ambBus                     /      (+ shared convolution reverb via per-bus sends)
// opts: offline (no voice cap), dry (no comp/reverb, for spectral measurement),
//       safety:false (omit the soft clipper so headroom can be measured honestly), rand.
export function createGraph(ctx, opts = {}) {
  const E = {
    ctx,
    offline: !!opts.offline,
    dry: !!opts.dry,
    rand: opts.rand || Math.random,
    active: 0, // live oscillator count (voice cap)
    cap: opts.offline ? Infinity : 80,
    cache: {},
    samples: opts.samples || null, // sample bank (see samples.js); null = synth only
  };
  const gain = (v = 1) => { const g = ctx.createGain(); g.gain.value = v; return g; };
  E.master = gain(0.85);
  E.mute = gain(1);
  E.duck = gain(1);
  E.musicBus = gain(1);
  E.sfxBus = gain(1);
  E.ambBus = gain(1);
  E.duck.connect(E.musicBus);
  let tail = E.mute;
  if (E.dry) {
    for (const b of [E.musicBus, E.sfxBus, E.ambBus]) b.connect(E.master);
    E.master.connect(E.mute);
  } else {
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.knee.value = 14; comp.ratio.value = 3.5;
    comp.attack.value = 0.006; comp.release.value = 0.25;
    const lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -4; lim.knee.value = 2; lim.ratio.value = 20;
    lim.attack.value = 0.002; lim.release.value = 0.08;
    E.master.connect(comp); comp.connect(lim); lim.connect(E.mute);
    for (const b of [E.musicBus, E.sfxBus, E.ambBus]) b.connect(E.master);
    const rev = ctx.createConvolver();
    rev.buffer = makeImpulse(ctx, 1.8);
    const revOut = gain(1);
    for (const [k, a] of [['musicBus', 0.24], ['sfxBus', 0.14], ['ambBus', 0.1]]) {
      const s = gain(a); E[k].connect(s); s.connect(rev); E[k + 'Send'] = s;
    }
    rev.connect(revOut); revOut.connect(E.master);
  }
  if (opts.safety === false || E.dry) {
    tail.connect(ctx.destination);
  } else {
    // Soft clipper: transparent below 0.7, asymptotes at 0.98. Insurance only.
    const ws = ctx.createWaveShaper();
    const N = 2048, c = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const x = (i / (N - 1)) * 2 - 1, a = Math.abs(x);
      c[i] = Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.28 * Math.tanh((a - 0.7) / 0.28));
    }
    ws.curve = c;
    tail.connect(ws); ws.connect(ctx.destination);
  }
  // Reusable 4 s noise buffer; sources start at random offsets.
  const sr = ctx.sampleRate, nb = ctx.createBuffer(1, sr * 4, sr), d = nb.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  E.noiseBuf = nb;
  return E;
}

// Stereo impulse: pre-delay, exponential decay, tail that darkens over time.
function makeImpulse(ctx, secs) {
  const sr = ctx.sampleRate, n = Math.floor(sr * secs), buf = ctx.createBuffer(2, n, sr);
  const pre = Math.floor(sr * 0.012);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let lp = 0, seed = 12345 + ch * 777;
    for (let i = pre; i < n; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const x = (seed / 4294967296) * 2 - 1, u = i / n;
      lp += (x - lp) * (0.75 - 0.6 * u);
      d[i] = lp * Math.exp(-3.9 * (i / sr));
    }
  }
  return buf;
}

// Count oscillators that are alive; disconnect everything once they end.
export function track(E, osc, ...nodes) {
  E.active++;
  osc.onended = () => {
    E.active--;
    for (const n of nodes) { try { n.disconnect(); } catch (e) { /* already gone */ } }
    try { osc.disconnect(); } catch (e) { /* already gone */ }
  };
}

export function noiseSource(E) {
  const s = E.ctx.createBufferSource();
  s.buffer = E.noiseBuf; s.loop = true;
  return s;
}

// Attack then exponential decay to `floor` at t+dur.
export function ad(param, t, peak, a, dur, floor = 1e-4) {
  a = Math.min(a, dur * 0.5);
  param.value = 0; // a node's gain defaults to 1 until its first event: never let a source leak before t
  param.setValueAtTime(0, t);
  param.linearRampToValueAtTime(peak, t + a);
  param.exponentialRampToValueAtTime(Math.max(floor, 1e-5), t + dur);
}

// Optionally pan into dest; returns the node to connect to.
export function panTo(E, dest, pan) {
  if (!pan || !E.ctx.createStereoPanner) return dest;
  const p = E.ctx.createStereoPanner();
  p.pan.value = clamp(pan, -1, 1);
  p.connect(dest);
  return p;
}

// Pitched one-shot: osc with optional glide (f -> f2), vibrato [rateHz, depthHz], lowpass.
export function tone(E, D, t, o) {
  const c = E.ctx, osc = c.createOscillator(), g = c.createGain();
  const f = o.f, f2 = o.f2 == null ? f : o.f2, dur = o.dur;
  osc.type = o.type || 'sine';
  osc.frequency.setValueAtTime(f, t);
  if (f2 !== f) osc.frequency.exponentialRampToValueAtTime(f2, t + (o.glide == null ? dur : o.glide));
  const extra = [g];
  if (o.vib) {
    const l = c.createOscillator(), lg = c.createGain();
    l.frequency.value = o.vib[0]; lg.gain.value = o.vib[1];
    l.connect(lg); lg.connect(osc.frequency);
    l.start(t); l.stop(t + dur + 0.03);
    extra.push(lg); track(E, l);
  }
  ad(g.gain, t, o.g == null ? 0.3 : o.g, o.a == null ? 0.004 : o.a, dur, o.floor);
  let n = osc;
  if (o.lp) {
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = o.lp;
    osc.connect(lp); n = lp; extra.push(lp);
  }
  n.connect(g); g.connect(D);
  osc.start(t); osc.stop(t + dur + 0.03);
  track(E, osc, ...extra);
  return osc;
}

// Filtered noise burst. o: dur, type, f, f2 (sweep), q, g, a.
export function noiseHit(E, D, t, o) {
  const c = E.ctx, src = noiseSource(E), flt = c.createBiquadFilter(), g = c.createGain();
  flt.type = o.type || 'bandpass';
  flt.frequency.setValueAtTime(o.f, t);
  if (o.f2) flt.frequency.exponentialRampToValueAtTime(o.f2, t + o.dur);
  flt.Q.value = o.q == null ? 1 : o.q;
  ad(g.gain, t, o.g == null ? 0.3 : o.g, o.a == null ? 0.003 : o.a, o.dur);
  src.connect(flt); flt.connect(g); g.connect(D);
  src.start(t, E.rand() * 3.4); src.stop(t + o.dur + 0.03);
  track(E, src, flt, g);
  return src;
}

// Persistent filtered-noise bed. Returns { out, srcs } (caller stops srcs).
export function noiseBed(E, type, f, q, g) {
  const c = E.ctx, src = noiseSource(E), flt = c.createBiquadFilter(), out = c.createGain();
  flt.type = type; flt.frequency.value = f; flt.Q.value = q; out.gain.value = g;
  src.connect(flt); flt.connect(out);
  src.start(c.currentTime, E.rand() * 3.4);
  return { src, flt, out };
}

// Slow random LFO helper: sine at `rate` Hz feeding `param` with `depth`.
export function lfo(E, rate, depth, param, startAt) {
  const c = E.ctx, o = c.createOscillator(), g = c.createGain();
  o.frequency.value = rate; g.gain.value = depth;
  o.connect(g); g.connect(param);
  o.start(startAt == null ? c.currentTime : startAt);
  return o;
}

export function wave(E, key, imag) {
  if (!E.cache[key]) {
    const real = new Float32Array(imag.length);
    E.cache[key] = E.ctx.createPeriodicWave(real, Float32Array.from(imag));
  }
  return E.cache[key];
}
