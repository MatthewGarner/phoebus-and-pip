import * as THREE from 'three';
import { snd } from './sound.js';
import * as tender from '../story/tender.js';

/**
 * Summer's two lesson toys (story: tender.toys.kick and tender.toys.song), played rather than watched, in the manner of Spring's
 * Bath lesson. Neither can be failed and neither can hold the story up: each ends by itself if the player does nothing.
 *
 *   kick({ hold })  tap to kick: each tap is a burst of back feet; the caption changes as the taps add up (toys.kick.stages); at the
 *                   last stage a foot lands on his own head, and he rolls back up. hold: a prop he clutches (the stalk), or null.
 *   song()          hold to sing, let go to stop: the longer the hold, the more of the Song comes out (toys.song.results);
 *                   moving the finger while holding adds the wobble. Resolves with the result's lines (and the wobble's, the first
 *                   time), for the caller to show as it shows any lines.
 *
 * Every voice goes through the cats' own actions (play 'meow' / 'song', which ask the sound cue system for their voice), so mouth and
 * sound stay together; the thumps of the feet are sounded on each burst as it starts.
 */
export function createToys(g) {
  const P = g.phoebus;
  const layer = document.createElement('div');
  layer.className = 'toy-layer';
  const hintEl = document.createElement('div');
  hintEl.className = 'toy-hint';
  const lineEl = document.createElement('div');
  lineEl.className = 'toy-line';
  const meter = document.createElement('div');
  meter.className = 'toy-meter';
  meter.appendChild(document.createElement('i'));
  // the Song's hold pad: a fingertip on a ring. Before the first touch it shows what to do (the finger presses and the ring fills, over
  // and over); while held, the ring is the breath filling. It reads as "press and hold" without needing the words.
  const RING_C = 2 * Math.PI * 34;
  const holdEl = document.createElement('div');
  holdEl.className = 'toy-hold';
  holdEl.innerHTML =
    `<svg class="ring" viewBox="0 0 80 80"><circle class="bg" cx="40" cy="40" r="34"/><circle class="fill" cx="40" cy="40" r="34" stroke-dasharray="${RING_C.toFixed(1)}" stroke-dashoffset="${RING_C.toFixed(1)}" transform="rotate(-90 40 40)"/></svg>` +
    '<svg class="finger" viewBox="0 0 24 24"><path d="M9.2 13.2V5.4a1.7 1.7 0 0 1 3.4 0v6.3"/><path d="M12.6 11.2V9.8a1.6 1.6 0 0 1 3.2 0v2"/><path d="M15.8 11.6a1.6 1.6 0 0 1 3.2 0v3.2c0 3.6-2.3 6.2-5.8 6.2h-1.4c-2.1 0-3.4-1-4.5-2.6l-2.6-3.9a1.5 1.5 0 0 1 2.4-1.8l1.3 1.6"/></svg>' +
    '<div class="press"></div>';
  const ringFill = holdEl.querySelector('.fill');
  const setRing = (u) => ringFill.setAttribute('stroke-dashoffset', (RING_C * (1 - Math.max(0, Math.min(1, u)))).toFixed(1));
  layer.append(hintEl, meter, holdEl, lineEl);
  document.body.appendChild(layer);

  const show = (on) => layer.classList.toggle('show', on);
  const setLine = (text) => {
    lineEl.textContent = text || '';
    lineEl.classList.toggle('show', !!text);
  };
  const pan = () => (g.panOf ? g.panOf(P.pos.x, 0.3, P.pos.z) : 0);
  /** in close for a toy: the two of them if she is near (a two-shot, both faces kept on screen), else him alone */
  const closeShot = () => {
    const pip = g.pip;
    if (pip.root.visible && Math.hypot(pip.pos.x - P.pos.x, pip.pos.z - P.pos.z) < 3.5) return g.tender.twoShot({ dist: 2.4, up: 0.55, look: -0.2, rate: 2.0 });
    const c = g.camera.position;
    let dx = c.x - P.pos.x;
    let dz = c.z - P.pos.z;
    const l = Math.hypot(dx, dz) || 1;
    dx /= l;
    dz /= l;
    g.cam.setShot({ pos: [P.pos.x + dx * 2.2, 1.2, P.pos.z + dz * 2.2], look: [P.pos.x, 0.3, P.pos.z], rate: 2.0, fit: [P] });
  };
  // A chapter restart clears the game clock's waits. An abandoned toy
  // cannot reach its finally block, so remove its input layer explicitly.
  let activeEnd;
  const T = { busy: false, cancel: () => activeEnd?.() };

  /** run a toy: the layer takes the taps for as long as it is on */
  const session = (hint, handlers) => {
    T.cancel();
    T.busy = true;
    hintEl.textContent = hint;
    setLine('');
    meter.classList.remove('show');
    show(true);
    const on = (type, fn) => {
      const h = (e) => {
        e.preventDefault();
        e.stopPropagation();
        fn(e);
      };
      layer.addEventListener(type, h);
      return () => layer.removeEventListener(type, h);
    };
    const offs = Object.entries(handlers).map(([k, fn]) => on(k, fn));
    const end = () => {
      if (activeEnd !== end) return;
      activeEnd = null;
      offs.forEach((f) => f());
      show(false);
      setLine('');
      meter.classList.remove('show');
      holdEl.className = 'toy-hold';
      T.busy = false;
    };
    activeEnd = end;
    return end;
  };

  // ------------------------------------------------------------------------------------------------ the Kick
  const KICK = tender.toys.kick;
  /** [tap, index into KICK.stages]: the second stage ("warming to the subject") is skipped; at tap 6 the foot lands on his head */
  const KICK_STEPS = [[1, 0], [3, 2], [6, 3]];
  /** the bursts of the Kick action (cats/animate.js 'kick', full): each tap plays one of these stretches of it */
  const BURSTS = [[0.25, 0.4], [0.44, 0.58], [0.62, 0.765]];
  const KD = 6.0; // (the Kick action's whole length: a stretch u0..u1 of it is played in (u1 - u0) * KD seconds)
  const seg = (u0, u1, k = 1) => ({ dur: (u1 - u0) * KD * k, u0, u1 });
  T.kick = async ({ hold = null, idleEnd = 7, shot = closeShot } = {}) => {
    let taps = 0;
    let lastTap = g.time;
    // Record actual finger timing. The player can drum faster than the
    // animation queue, and it's their rhythm that Pip copies.
    const beats = [];
    const last = KICK_STEPS[KICK_STEPS.length - 1][0];
    let finishing = false;
    const t0 = g.time;
    // he seizes it and goes over onto his back, and waits there, feet ready
    if (hold) g.fx.holdInPaws(hold, [P], 0.35);
    shot();
    P.express('stunned');
    await P.play('kick', { ...seg(0, 0.24), hold: true });
    const end = session(KICK.hint, {
      pointerdown: () => {
        if (finishing || beats.length >= last) return;
        beats.push(g.time);
        lastTap = g.time;
      },
    });
    // (the payoff on the sixth tap: the data's stages in order, re-spaced, with one skipped rather than rushed; each caption stays up
    // for as many bursts as it takes to read: "He kicks it." for taps 1-2, "He has entered a state." for 3-5, his own head on 6)
    const steps = KICK_STEPS.map(([tap, i]) => ({ taps: tap, text: KICK.stages[i].text }));
    try {
      while (true) {
        // a tap is a burst; taps that come quicker than the bursts are kept and played after, so none is lost
        if (taps < beats.length && !finishing) {
          taps++;
          const stage = [...steps].reverse().find((s) => taps >= s.taps);
          if (stage) setLine(stage.text);
          if (taps >= last) break;
          const [a, b] = BURSTS[taps % BURSTS.length];
          P.express(taps >= 3 ? 'happy' : 'stunned');
          snd.sfx('kick', { pan: pan(), volume: 0.55 + Math.min(0.4, taps * 0.03) });
          if (hold) hold.rotation.y += 0.35;
          await P.play('kick', { ...seg(a, b, Math.max(0.75, 1 - taps * 0.05)), hold: true }); // (quicker as he warms up)
          continue;
        }
        // nobody tapping: after a while it ends by itself (it never holds the story up)
        const idle = g.time - lastTap;
        if ((taps === 0 && g.time - t0 > idleEnd) || (taps > 0 && idle > 2.4)) break;
        await g.wait(1 / 30);
      }
      finishing = true;
      // the last burst, the foot on his own head; he looks betrayed; he carries on, and rolls back up
      if (taps < last) setLine(KICK.stages[KICK.stages.length - 1].text);
      snd.sfx('kick', { pan: pan(), volume: 0.9 });
      const rest = P.play('kick', seg(0.62, 1.0));
      // (cut in close on his head for it, from the side the foot comes from and above: the foot, his face, the moment it lands)
      await g.wait(0.08 * KD);
      {
        P.root.updateMatrixWorld(true);
        const hp = P.rig.head.getWorldPosition(new THREE.Vector3());
        const lx = Math.cos(P.heading);
        const lz = -Math.sin(P.heading);
        const fx = Math.sin(P.heading);
        const fz = Math.cos(P.heading);
        g.cam.setShot({ pos: [hp.x + lx * 0.95 + fx * 0.35, hp.y + 0.85, hp.z + lz * 0.95 + fz * 0.35], look: [hp.x, hp.y - 0.05, hp.z], rate: 9, snap: true, fit: [P] });
        g.cam.insertHold = g.time + 0.1;
      }
      await g.wait((0.775 - 0.62 - 0.08) * KD - 0.1); // (the foot lands on his head)
      {
        // (the foot itself, put on his head: on the side of it toward us, where it can be seen to land)
        P.root.updateMatrixWorld(true);
        const hp = P.rig.head.getWorldPosition(new THREE.Vector3());
        const cp = g.camera.position;
        const d = new THREE.Vector3(cp.x - hp.x, cp.y - hp.y, cp.z - hp.z).normalize();
        P.anim.hindReach = { x: hp.x + d.x * 0.26, y: hp.y + d.y * 0.26 + 0.05, z: hp.z + d.z * 0.26, w: 1, legs: [3] };
      }
      await g.wait(0.1);
      snd.sfx('thud', { volume: 0.6, pitch: 1.6 });
      P.express('stunned');
      await g.wait(0.06 * KD);
      P.express('proud');
      await g.wait(0.5);
      P.anim.hindReach = null;
      shot(); // (and back out, as he rolls back up)
      await rest;
      await g.wait(0.6);
    } finally {
      P.anim.hindReach = null;
      end();
      if (hold) g.fx.holdInPaws(null);
      P.anim.release && P.anim.release();
    }
    return { taps, intervals: beats.slice(1).map((t, i) => t - beats[i]) };
  };

  // ------------------------------------------------------------------------------------------------ the Song
  const SONG = tender.toys.song;
  T.songWobbled = false;
  /**
   * The Song. `cat`: who sings (Phoebus by default; Autumn's Pip, whose song is small and flat). `fullAt`: how long a hold gives the
   * whole Song (three syllables). `shot`: false when the caller has framed it already. `idleEnd`: seconds before it sings by itself.
   */
  T.song = async ({ cat = null, fullAt = 2.2, shot = true, idleEnd = 9, hint = null, onSing = null } = {}) => {
    const C = cat || P;
    const isPip = C === g.pip;
    let down = null;
    let held = 0;
    let moved = 0;
    let lx = 0;
    let ly = 0;
    let done = false;
    const t0 = g.time;
    const fill = meter.firstChild;
    const cpan = () => (g.panOf ? g.panOf(C.pos.x, 0.3, C.pos.z) : 0);
    if (shot) closeShot();
    const end = session(hint || SONG.hint, {
      pointerdown: (e) => {
        if (down !== null || done) return;
        down = g.time;
        lx = e.clientX;
        ly = e.clientY;
        holdEl.className = 'toy-hold show held';
        setRing(0);
        // the breath drawn: up on the toes, chest out, head going back, ears flat
        C.express('proud');
        C.look(0, -0.35);
        C.anim.excite = 0.6;
      },
      pointermove: (e) => {
        if (down === null) return;
        moved += Math.hypot(e.clientX - lx, e.clientY - ly);
        lx = e.clientX;
        ly = e.clientY;
      },
      pointerup: () => {
        if (down !== null) done = true;
      },
      pointercancel: () => {
        if (down !== null) done = true;
      },
    });
    // the pad shows at once, demonstrating the press (the first thing on screen, with the hint above it)
    holdEl.className = 'toy-hold show demo';
    setRing(0.42);
    try {
      while (!done) {
        if (down !== null) {
          held = g.time - down;
          fill.style.width = Math.min(100, (held / Math.max(1, fullAt * 1.1)) * 100) + '%';
          setRing(held / Math.max(0.6, fullAt));
          // (the wobble, while the breath is held: a shiver that follows the finger)
          C.anim.wobble = moved > 30 ? 0.5 : 0;
          if (held > Math.max(4.0, fullAt + 1.5)) done = true; // (it cannot be held any longer)
        } else if (g.time - t0 > idleEnd) {
          // nobody held: the smallest version, by itself
          held = 0;
          done = true;
        }
        await g.wait(1 / 30);
      }
      meter.classList.remove('show');
      holdEl.className = 'toy-hold';
      C.anim.excite = 0;
      C.anim.wobble = 0;
      C.look(0, 0);
      const wobble = moved > 30;
      const full = held >= fullAt;
      if (onSing) onSing(held, wobble, down !== null);
      const res = [...SONG.results].reverse().find((r) => held >= r.atLeast) || SONG.results[0];
      // the voice, through the cat's own action (it asks for its sound: mouth and sound together)
      if (full) {
        const pl = C.play('song', isPip ? { variant: 'pip', dur: 2.6 } : { dur: 2.9 });
        snd.sfx(isPip ? 'dinnerSongPip' : 'dinnerSong', { pan: cpan() });
        g.stage.songPuffs(C, null, isPip ? .75 : 1);
        if (wobble || (isPip && g.habits.lesson('song') === 'ahead')) C.anim.wobble = .6;
        await pl;
        C.anim.wobble = 0;
      } else {
        const long = held >= Math.min(1.0, fullAt * 0.5);
        const pl = C.play('meow', { variant: isPip ? 'tiny' : long ? 'long' : 'short', dur: long ? 1.5 : 0.7 });
        g.stage.puffAt(C, long ? .5 : .32, null, .25);
        await pl;
      }
      C.express('proud');
      const lines = [...res.lines];
      if (wobble && !T.songWobbled && !isPip) {
        T.songWobbled = true;
        lines.push(...SONG.wobble);
      }
      return { held: +held.toFixed(2), wobble, full, lines };
    } finally {
      end();
    }
  };

  /** (tests) play a toy with a scripted finger: kick taps at the given seconds; song held for `hold` s, wiggling if `wiggle` */
  T.fake = {
    tap: () => layer.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 200, clientY: 400 })),
    down: () => layer.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 200, clientY: 400 })),
    move: (dx) => layer.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 200 + dx, clientY: 400 })),
    up: () => layer.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: 200, clientY: 400 })),
  };
  return T;
}
