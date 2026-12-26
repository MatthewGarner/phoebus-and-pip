import * as THREE from 'three';
import * as story from '../story/autumn.js';
import * as tenderStory from '../story/tender.js';
import { state, leadingStyle } from './state.js';
import { LAYOUT as L } from '../world/layout.js';
import { snd } from './sound.js';
import { brushPast } from './weave.js';
import { angDiff, clamp } from '../util/geo.js';
import { tallyText } from './register.js';
import { SOLIDS, catSpheres, separate3D } from './volumes.js';
import { nextBuilt } from '../chapters/index.js';

const PI = Math.PI;
const A = L.allot;
const HO = L.hole;
const GT = L.gate;
const T = L.autumn;

/** where she sings: on the path just off the doorstep, facing the back door */
export const SING = { x: 0.15, z: -10.05 };
/** the human's ways (polylines of points): down the garden to the gate, and from the gate up the allotments to the shed door */
export const ROUTE_GARDEN = [
  { x: 0.05, z: -10.95 }, { x: 0.25, z: -9.3 }, { x: 0.55, z: -6.4 }, { x: 1.55, z: -2.6 }, { x: 1.75, z: 1.4 }, { x: 1.9, z: 4.6 },
  { x: 3.15, z: 7.9 }, { x: 3.45, z: 11.0 },
];
export const ROUTE_ALLOT = [
  { x: 3.45, z: 12.75 }, { x: 2.7, z: 13.4 }, { x: 1.95, z: 14.6 }, { x: 1.8, z: 18.0 }, { x: 1.8, z: 21.1 }, { x: 1.95, z: 24.6 },
  { x: 3.2, z: 26.0 }, { x: 4.85, z: 26.4 },
];
/** the dark, per beat (dressing.dusk: 1 = dusk, 2 = full night) */
const NIGHT_AT = { 7: 1.15, 8: 1.3, 9: 1.75, 10: 1.8, 11: 1.85, 12: 1.85, 13: 1.85, 14: 1.5, 15: 1.5 }; // (the Weave and the allotments: night, by the torch and the moon)

/** arc-length helpers for a polyline */
export function routeOf(pts) {
  const acc = [0];
  for (let i = 1; i < pts.length; i++) acc[i] = acc[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
  const len = acc[acc.length - 1];
  return {
    pts,
    len,
    /** the point at arc length s */
    at(s) {
      s = clamp(s, 0, len);
      let i = 1;
      while (i < pts.length - 1 && acc[i] < s) i++;
      const u = (s - acc[i - 1]) / (acc[i] - acc[i - 1] || 1);
      return { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * u, z: pts[i - 1].z + (pts[i].z - pts[i - 1].z) * u };
    },
    /** the arc length of the nearest point to (x, z), and how far off the line it is */
    project(x, z) {
      let best = { s: 0, d: 1e9 };
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1];
        const b = pts[i];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const l2 = dx * dx + dz * dz || 1;
        const u = clamp(((x - a.x) * dx + (z - a.z) * dz) / l2, 0, 1);
        const px = a.x + dx * u;
        const pz = a.z + dz * u;
        const d = Math.hypot(x - px, z - pz);
        if (d < best.d) best = { s: acc[i - 1] + Math.sqrt(l2) * u, d };
      }
      return best;
    },
  };
}

/**
 * AUTUMN, stage B: from the shed door to the end card. Beats (save / resume points):
 *   7 the run back: through the dark garden to the back door (the player is Pip; the hint and the paw)
 *   8 the Song at the back door (the player sings it: the Song toy, as Pip); the light, the door, the legs (`song`)
 *   9 the Weave down the garden to the gate, the torch lighting the way (`weave`); the gate: "Not the allotments."
 *  10 the shed from inside (`shedInside`), while she is on her way; back at the gate, the gate opens
 *  11 the Weave up the allotments to the shed door; the last bark
 *  12 `out`: the torch, the latch, the door; the walk out, the cobweb, the noses, "I had it under control", the reply, `after`
 *  13 the walk home
 *  14 `ending`: the fluffy bed, the washing
 *  15 the end card
 * `h` is chapterAutumn's own helpers (playLines, takeControl, giveControl, shotOn, hop, slide, through, arriveIn, hintFor, duskTo, ...).
 */
export function createAutumnB(g, h) {
  const { phoebus, pip, ui, cam, goal } = g;
  const dlg = ui.dialogue;
  const Hm = g.human;
  const AG = () => g.autumnGarden;
  const shed = () => g.allot.shed;
  const torch = () => g.torch;
  const style = () => leadingStyle();
  const near = (a, x, z) => Math.hypot(a.pos.x - x, a.pos.z - z);
  const anchor = { getWorld: (out) => out.set(Hm.pos.x, 1.85, Hm.pos.z) };
  const RG = routeOf(ROUTE_GARDEN);
  const RA = routeOf(ROUTE_ALLOT);
  const front = A.shed.z - A.shed.hd;
  const D = A.shedDoor;
  const B = {};
  g.autumnB = B; // (tests: the weave's state is B.weave)

  // ---------------------------------------------------------------------------------------------------------- the world, per beat
  const hallLit = (k) => {
    // the back door's glass and the hall behind it: a light comes on
    const hall = Hm.door.userData.hall;
    hall.material.color.setRGB(0.106 + (0.74 - 0.106) * k, 0.086 + (0.52 - 0.086) * k, 0.07 + (0.3 - 0.07) * k);
  };
  const gateTo = (k) => g.world.gate.set(k);
  /** set up the world for a resume (or a clean start) at beat n >= 7 */
  B.place = (n) => {
    B.touch = null;
    g.dressing.dusk(NIGHT_AT[n] || 1.5);
    hallLit(0);
    gateTo(n >= 11 && n <= 13 ? 1 : 0);
    torch().reset();
    Hm.reset();
    cam.glanceFn = null;
    AG().inside.set({ cold: 0, moon: 0, line: 0 });
    AG().tuft.wear(null);
    phoebus.root.visible = false;
    phoebus.collide = false;
    phoebus.supportY = null;
    const sh = shed();
    sh.setDoor(n >= 12 ? 1.55 : 0, false);
    sh.setLatch(n < 12, false);
    AG().shed.slot.visible = n < 12;
    pip.root.visible = true;
    pip.collide = true;
    g.setPlayer('pip');
    phoebus.root.visible = false;
    if (n === 7) {
      g.setArea('allot');
      cam.setStage('allot');
      pip.setPos(D.x - 0.6, front - 0.9, PI);
    } else if (n === 8) {
      g.setArea('garden');
      cam.setStage('summer');
      pip.setPos(SING.x, SING.z + 0.9, PI);
    } else if (n === 9 || n === 10) {
      g.setArea('garden');
      cam.setStage('summer');
      humanOut();
      if (n === 9) {
        Hm.setPos(ROUTE_GARDEN[0].x, ROUTE_GARDEN[0].z, 0);
        pip.setPos(SING.x + 0.1, SING.z + 0.25, PI);
      } else {
        const e = ROUTE_GARDEN[ROUTE_GARDEN.length - 1];
        Hm.setPos(e.x, e.z, 0);
        pip.setPos(e.x - 0.75, e.z - 0.15, 0.4);
      }
    } else if (n === 11) {
      g.setArea('allot');
      cam.setStage('allot');
      humanOut();
      Hm.setPos(ROUTE_ALLOT[0].x, ROUTE_ALLOT[0].z, -0.3);
      pip.setPos(HO.x + 0.3, HO.z + 1.6, 0.3);
    } else if (n === 12 || n === 13) {
      g.setArea('allot');
      cam.setStage('allot');
      humanOut();
      const e = ROUTE_ALLOT[ROUTE_ALLOT.length - 1];
      Hm.setPos(e.x, e.z, 0);
      pip.setPos(D.x - 0.85, front - 0.75, 0.6);
      if (n === 13) {
        phoebus.root.visible = true;
        phoebus.collide = true;
        phoebus.setPos(D.x + 0.1, front - 1.0, -0.9);
        AG().tuft.wear(phoebus);
      }
    } else {
      g.setArea('garden');
      cam.setStage('summer');
      pip.setPos(T.bed.x, T.bed.z, PI);
    }
  };
  /** the human, out of the back door, with the torch on (beats 9 on) */
  function humanOut() {
    Hm.show(true);
    Hm.ignore.clear();
    Hm.turnRate = 2.6;
    hallLit(1);
    Hm.hall(true);
    torch().hold(true);
    torch().on(true);
    torch().level = 1;
    torch().aimAt(null);
  }

  // ---------------------------------------------------------------------------------------------------------- small things
  function bark(text, o = {}) {
    snd.voice('human', text, { cps: Math.max(10, text.length / 1.6), volume: 0.5 });
    return ui.bubbles.show(anchor, text, { kind: 'speech', who: 'human', dur: o.dur || 0 });
  }
  /** Pip sings (the small, flat Song: her voice through the cue system, so mouth and sound go together) */
  async function pipSings(wobble) {
    const learned = g.habits.lesson('song');
    pip.express('proud');
    pip.anim.wobble = wobble || learned === 'ahead' ? .72 : 0;
    const pl = pip.play('song', { variant: 'pip', dur: 2.5 });
    snd.sfx('dinnerSongPip', { volume: learned === 'pace' ? .84 : 1, pitch: learned === 'beside' ? .94 : 1, pan: g.panOf ? g.panOf(pip.pos.x, 0.4, pip.pos.z) : 0 });
    for (const [t, sz] of [[0.8, 0.36], [1.4, 0.44], [2.0, 0.5]]) g.stage.puffAt(pip, sz, null, t);
    await pl;
    pip.anim.wobble = 0;
  }
  const waitTurn = async (cat, hd, W) => {
    cat.face(hd);
    for (let k = 0; k < 40 && Math.abs(angDiff(cat.heading, hd)) > 0.08; k++) await W(g.wait(0.05));
  };

  // ==========================================================================================================================
  // BEAT 7: the run back. Through the dark, to the back door; the hint says what for.
  // ==========================================================================================================================
  B.runBack = async (W, startBeat) => {
    g.save.beat(7);
    state.beat = '7 run back';
    B.weaveLog = [];
    B.darker = false;
    if (startBeat === 7) B.place(7);
    h.duskTo(NIGHT_AT[7], 4);
    snd.music.play('autumnAlone', { fade: 2 });
    h.giveControl();
    const at = { x: SING.x, z: SING.z + 0.4 };
    await h.whenFree(W, () => {
      const lab = g.area === 'allot' ? 'The hole in the fence' : 'The back door';
      if (h.currentHint().label !== lab) h.hintFor(story.song.hint, g.area === 'allot' ? { x: HO.x, z: HO.z + 1.3 } : at, lab);
      if (g.area === 'garden' && pip.pos.z < -2 && g.dressing.duskK < NIGHT_AT[8] - 0.01 && !B.darker) {
        B.darker = true;
        h.duskTo(NIGHT_AT[8], 3);
      }
      // (in the allotments the paw is at her hole: walking to it is going through it)
      if (g.area === 'allot' && !h.isCrossing() && g.mode === 'play' && !g.input.order && near(pip, HO.x, HO.z + 1.3) < 0.75) h.crossHole('out');
      return g.area === 'garden' && near(pip, at.x, at.z) < 1.5;
    });
  };

  // ==========================================================================================================================
  // BEAT 8: the Song at the back door. The player sings it. The light; the door; the legs.
  // ==========================================================================================================================
  B.song = async (W, startBeat) => {
    g.save.beat(8);
    state.beat = '8 song';
    if (startBeat === 8) B.place(8);
    h.takeControl();
    h.duskTo(NIGHT_AT[8], 2);
    // to the foot of the step, facing the door; sat, looking up at it
    await W(pip.goTo(SING.x, SING.z, { speed: 1.6, tol: 0.08 }));
    await waitTurn(pip, PI, W);
    // her face, three-quarters, from beside the step (the door is behind the camera: what she is singing to)
    const singShot = (o = {}) => cam.setShot({ pos: [SING.x + 1.4, 0.62, SING.z - 1.2], look: [SING.x, 0.86, SING.z - 0.12], rate: 2.2, fit: () => [pip], ...o });
    singShot();
    snd.sfx('sit', { volume: 0.6 });
    pip.mode = 'sit';
    pip.lookAtPoint(0, -11.9, -.55);
    pip.express('worried');
    await W(g.wait(0.6));
    await h.playLines(W, story.song.before, {
      0: async () => {
        // she settles herself, and draws herself up: information, delivered with feeling
        pip.lookTarget = null;
        pip.look(0, -.25);
        pip.express('proud');
        await g.wait(1.2);
      },
    }, true);
    dlg.hide();
    // the Song, played: hold to draw breath, wiggle for the wobble. Every outcome works: a small one first is "mine" and grows.
    g.musicScale = 0.35;
    B.songTries = [];
    let r = await W(g.toys.song({ cat: pip, fullAt: 1.0, shot: false, idleEnd: 10}));
    B.songTries.push(r);
    if (!r.full) {
      // a small sound; a light (the kitchen's) stays on, and nothing else happens; "that one was mine"
      await h.playLines(W, [story.song.small, story.song.again[state.answers.song || 'first']], {
        0: async () => {
          pip.express('stunned');
          await g.wait(1.0);
          pip.look(0, -.4);
          await g.wait(1.4);
        },
        1: async () => {
          pip.lookTarget = null;
          pip.look(0, 0);
          pip.express('proud');
          await g.wait(0.8);
        },
      }, true);
      dlg.hide();
      r = await W(g.toys.song({ cat: pip, fullAt: 0, shot: false, idleEnd: 10})); // (this one is the Song, however long the breath)
      B.songTries.push(r);
    }
    // three syllables, a wobble in the middle: small, and flat, and enormous
    await h.playLines(W, story.song.full, {
      0: async () => {
        pip.express('stunned');
        await g.wait(1.6);
      },
    }, true);
    dlg.hide();
    g.musicScale = 1;
    // the light comes on (in the hall, behind the door's glass); a pause; the door opens; the legs come out, with the torch
    cam.setShot({ pos: [SING.x + 0.9, 0.95, SING.z + 2.6], look: [0, 0.95, -11.7], rate: 2.4, fit: () => [pip] });
    await W(g.wait(1.0));
    snd.sfx('latch', { volume: 0.35, pitch: 1.7 }); // (a switch)
    g.tween((u) => hallLit(u), 0.5);
    pip.lookAtPoint(0, -11.9, -.45);
    pip.anim.listen = 1;
    pip.express('startled');
    await W(g.wait(1.4));
    Hm.show(true);
    Hm.ignore.clear();
    Hm.turnRate = 2.6;
    Hm.setPos(0.05, -12.9, 0);
    Hm.hall(true);
    snd.sfx('doorCreak', { volume: 0.5, pitch: 1.2 });
    await W(g.wait(0.8));
    torch().hold(true);
    torch().level = 0;
    torch().on(false);
    await W(Promise.race([Hm.walkTo(0.05, -11.0, { speed: 0.9, tol: 0.12, free: true }), g.wait(4)]));
    Hm.faceTarget = 0;
    pip.anim.listen = 0;
    // `answered`: at the knees, side-on and low, her face turned up to them
    const kneesShot = () => cam.setShot({ pos: [SING.x + 1.55, 0.62, SING.z - 1.5], look: [SING.x - 0.95, 0.72, SING.z + 0.05], rate: 2.2, fit: () => [pip] }); // (from beside their feet: her face, turned up)
    // (round to face them, square: their knees are what she is talking to)
    pip.mode = 'stand';
    await waitTurn(pip, Math.atan2(Hm.pos.x - pip.pos.x, Hm.pos.z - pip.pos.z), W);
    pip.mode = 'sit';
    kneesShot();
    await h.playLines(W, story.song.answered, {
      0: async () => {
        pip.lookAtPoint(Hm.pos.x, Hm.pos.z, -0.5); // (up at their knees: a negative pitch is up)
        pip.express('curious');
        Hm.stopShort();
        await g.wait(1.2);
      },
      1: async () => {
        // she sings it again, straight at their knees
        pip.lookAtPoint(Hm.pos.x, Hm.pos.z, -0.45);
        await pipSings(r.wobble);
        pip.express('proud');
        await g.wait(0.3);
      },
      2: async () => {
        // the torch clicks on and finds her
        await g.wait(0.8);
        snd.sfx('latch', { volume: 0.4, pitch: 1.9 }); // (the torch's switch)
        torch().on(true);
        torch().aimAt(pip.pos.x, pip.pos.z);
        torch().sweep = 0.2;
        pip.express('stunned');
        await g.wait(0.8);
        pip.express('proud');
      },
    }, true);
    dlg.hide();
    torch().aimAt(null);
    torch().sweep = 1;
  };

  // ==========================================================================================================================
  // BEATS 9 and 11: the Weave. She walks; they follow her, if she is in front of their feet. Too far ahead and they stop: she goes
  // back and gets under their feet again (a pass round the shins, the Weave), and they come on. It cannot fail and nothing is timed.
  // ==========================================================================================================================
  // (rushing is not punished: they keep following her a long way, at a good walk, and a single tap on their legs from anywhere near
  // fetches them: she runs back and weaves, the same one tap as Summer's lesson)
  const LEASH = 7.5;
  const HUMAN_WALK = 1.3;
  const HUMAN_HURRY = 1.6;
  const FETCH_NEAR = 14;
  async function weave(W, route, { leg, barks }) {
    const R = route;
    const learned = g.habits.lesson('weave');
    const st = (B.weave = { leg, s: R.project(Hm.pos.x, Hm.pos.z).s, mode: 'walk', idle: 0, stops: 0, rubs: 0, busy: false, barked: new Set(), done: false, warned: false, log: [] });
    cam.glanceFn = (out) => {
      const k = 1.3;
      out.x = pip.pos.x + (Hm.pos.x - pip.pos.x) * k;
      out.z = pip.pos.z + (Hm.pos.z - pip.pos.z) * k;
    };
    torch().aimAt(null);
    torch().sweep = 0.8;
    h.hintFor(story.weave.hint, null, '');
    h.giveControl();
    const walkTowards = (s, speed = HUMAN_WALK) => {
      const p = R.at(s);
      if (Hm.task) {
        Hm.task.x = p.x;
        Hm.task.z = p.z;
        Hm.task.speed = speed;
      } else Hm.walkTo(p.x, p.z, { speed, tol: 0.1, free: true }); // (they keep their own distance behind her: see below)
    };
    // a tap on the legs (or right by their feet), from anywhere near: she goes back and weaves round them
    const legsV = new THREE.Vector3();
    g.tapHook = (px, py) => {
      if (st.done || st.busy || g.mode !== 'play' || g.player !== pip) return false;
      if (Math.hypot(pip.pos.x - Hm.pos.x, pip.pos.z - Hm.pos.z) > FETCH_NEAR) return false;
      let hit = false;
      for (const y of [0.15, 0.45, 0.8]) {
        legsV.set(Hm.pos.x, y, Hm.pos.z).project(g.camera);
        if (legsV.z > 1) continue;
        const sx = (legsV.x * 0.5 + 0.5) * innerWidth;
        const sy = (-legsV.y * 0.5 + 0.5) * innerHeight;
        if (Math.hypot(sx - px, sy - py) < 62) hit = true;
      }
      if (!hit) {
        const gp = g.input._ground(px, py);
        if (gp && Math.hypot(gp.x - Hm.pos.x, gp.z - Hm.pos.z) < 1.3) hit = true;
      }
      if (!hit) return false;
      st.fetches = (st.fetches || 0) + 1;
      rub(true);
      return true;
    };
    const stopHuman = () => {
      if (Hm.task) Hm.stopWalking();
    };
    async function stop() {
      st.mode = 'stopped';
      st.stops++;
      st.log.push('stop@' + st.s.toFixed(1));
      stopHuman();
      Hm.setDither(true, { x: Hm.pos.x, z: Hm.pos.z, heading: Hm.pos.heading });
      if (!st.warned) {
        st.warned = true;
        bark(story.weave.barks[2].text);
      }
      if (st.stops === 1) ui.bubbles.show(pip, story.weave.stopped[0].text, { kind: 'thought', who: 'pip', dur: 4.5 });
    }
    /** the Weave itself: round the front of their shins in a figure of eight, rubbing; the legs react; they come on */
    async function rub(fetch = false) {
      st.busy = true;
      const wasMode = g.mode;
      g.setMode('convo');
      g.input.clear();
      pip.cancelTask();
      ui.hideHint();
      goal.set(null);
      try {
        Hm.setDither(false);
        stopHuman();
        const fh = Hm.pos.heading;
        const Fx = Math.sin(fh);
        const Fz = Math.cos(fh);
        const Rx = Math.cos(fh);
        const Rz = -Math.sin(fh);
        pip.mode = 'stand';
        pip.anim.tailFlick = .7;
        pip.express('weave');
        // Own the approach as well as the pass. Otherwise a second tap
        // can open an unrelated verb scene while Pip is fetching them.
        if (fetch && near(pip, Hm.pos.x, Hm.pos.z) > 1.6) {
          await W(Promise.race([pip.goTo(Hm.pos.x + Fx * 1.3, Hm.pos.z + Fz * 1.3, { speed: 3.9, tol: .3 }), g.wait(5)]));
          if (near(pip, Hm.pos.x, Hm.pos.z) > 2.6) {
            pip.cancelTask();
            return;
          }
        }
        st.rubs++;
        st.log.push('rub@' + st.s.toFixed(1));
        const sg = (pip.pos.x - Hm.pos.x) * Rx + (pip.pos.z - Hm.pos.z) * Rz >= 0 ? 1 : -1;
        const P = (lat, fwd) => ({ x: Hm.pos.x + Rx * lat + Fx * fwd, z: Hm.pos.z + Rz * lat + Fz * fwd });
        const fw = 0.74;
        // (a point of the figure that is in something, a sprinkler or a bed, is left out: she goes round what is there)
        const pts = [P(sg * 0.95, fw + 0.25), P(sg * 0.35, fw), P(-sg * 0.35, fw), P(-sg * 0.9, fw + 0.3), P(-sg * 0.3, fw + 0.62), P(sg * 0.45, fw + 0.55)];
        const speed = learned === 'ahead' ? 2.6 : learned === 'pace' ? 1.75 : 2.08;
        if (learned === 'pace') {
          pip.lookAtPoint(Hm.pos.x, Hm.pos.z, -.36);
          await W(g.wait(.24));
        }
        let reacted = false;
        for (let i = 0; i < pts.length; i++) {
          const q = pts[i];
          if (pip.col.blocked(q.x, q.z, pip.radius + .05)) continue;
          // (straight round the shins when the way is clear; by the nav grid when something is in the way)
          let clear = true;
          for (let k = 1; k <= 6; k++) {
            const u = k / 6;
            if (pip.col.blocked(pip.pos.x + (q.x - pip.pos.x) * u, pip.pos.z + (q.z - pip.pos.z) * u, pip.radius + 0.05)) clear = false;
          }
          // Arc round the knee in one stride. Waiting for goTo at
          // every point made Pip brake to a standstill six times.
          pip.goTo(q.x, q.z, { ghost: clear, speed: i === 0 ? 2.6 : speed, tol: .1, arrive: 8 });
          const task = pip.task;
          await W(g.waitFor(() => {
            brushPast(pip, Hm.pos);
            return pip.task !== task || task.t > 2.2 || near(pip, q.x, q.z) < .31;
          }));
          if (i >= 2 && !reacted && near(pip, Hm.pos.x, Hm.pos.z) < 1.2) {
            reacted = true;
            g.fx.burst((pip.pos.x + Hm.pos.x) / 2, .46, (pip.pos.z + Hm.pos.z) / 2, 6, { speed: 1.4, size: .045, up: .92 });
            snd.sfx('boing', { volume: .26, pitch: 1.27 });
            // The first recovery is the manoeuvre Pip saw by the bowls.
            if (st.rubs === 1 && learned === 'ahead') Hm.hop();
            else if (st.rubs === 1 && learned === 'pace') Hm.stopShort();
            else if (st.rubs % 2) Hm.stumble(sg);
            else Hm.hop();
          }
        }
        pip.anim.lean = 0;
        pip.lookTarget = null;
        pip.look(0, 0);
        pip.express('proud');
        // ahead of them again, along the way, looking back
        const s1 = Math.min(R.len, st.s + (learned === 'ahead' ? 2.25 : 1.4));
        const p1 = R.at(s1);
        await W(Promise.race([pip.goTo(p1.x, p1.z, { speed: 2.2, tol: 0.25 }), g.wait(2.5)]));
        // A glance over the shoulder. Keep the paws facing the shed.
        const next = R.at(Math.min(R.len, s1 + 1));
        pip.faceToward(next.x, next.z);
        pip.look(sg * 1.06, -.25);
        await W(g.wait(.27));
        pip.look();
        st.mode = 'walk';
        st.idle = 0;
      } finally {
        st.busy = false;
        if (g.mode === 'convo' && wasMode === 'play') {
          g.setMode('play');
          if (st.mode === 'walk' && h.currentHint().label) h.hintFor(story.weave.hint, null, '');
          else h.restoreHint();
        }
      }
    }
    // the first pass: she gets them moving (beat start)
    if (leg === 'garden') {
      await rub();
      bark(story.weave.barks[0].text);
    }
    let last = g.time;
    await W(
      g.waitFor(() => {
        const dt = g.time - last;
        last = g.time;
        if (st.done) return true;
        if (st.busy || g.stage.busy || (g.moments && g.moments.busy) || ui.book.isOpen) return false;
        if (g.mode !== 'play') return false;
        const sP = R.project(pip.pos.x, pip.pos.z).s;
        const d = Math.hypot(pip.pos.x - Hm.pos.x, pip.pos.z - Hm.pos.z);
        st.s = Math.max(st.s, R.project(Hm.pos.x, Hm.pos.z).s);
        // the torch looks for her: on her when she is close, else ahead of them
        if (d < 5) torch().aimAt(pip.pos.x + (pip.pos.x - Hm.pos.x) * 0.15, pip.pos.z + (pip.pos.z - Hm.pos.z) * 0.15);
        else torch().aimAt(null);
        // barks at their places
        for (const b of barks) if (!st.barked.has(b.i) && st.s >= b.at * R.len) {
          st.barked.add(b.i);
          bark(story.weave.barks[b.i].text);
        }
        // there: she is at the end of the way (the gate; the shed door) and they are a step or two behind her
        if (st.s >= R.len - 2.1 && sP >= R.len - 0.9) {
          st.done = true;
          stopHuman();
          return true;
        }
        if (st.mode === 'stopped') {
          if (h.currentHint().label !== 'Their feet') h.hintFor(story.weave.hint, { x: Hm.pos.x + Math.sin(Hm.pos.heading) * 0.8, z: Hm.pos.z + Math.cos(Hm.pos.heading) * 0.8 }, 'Their feet');
          if (d < 1.45) {
            h.hintFor(story.weave.hint, null, '');
            rub();
          }
          return false;
        }
        if (d > LEASH) {
          stop();
          return false;
        }
        // she is in front of their feet: they come on after her, a pace or two behind (never into her)
        if (sP > st.s + 1.75) {
          Hm.setDither(false);
          walkTowards(Math.min(sP - 1.55, st.s + 2.2), d > 4 ? HUMAN_HURRY : HUMAN_WALK);
          st.idle = 0;
          if (h.currentHint().label) h.hintFor(story.weave.hint, null, '');
        } else {
          stopHuman();
          st.idle += dt;
          // dawdling: after a while, the paw shows the way on
          if (st.idle > 6 && h.currentHint().label !== 'This way') h.hintFor(story.weave.hint, R.at(st.s + 2.6), 'This way');
        }
        return false;
      })
    );
    cam.glanceFn = null;
    g.tapHook = null;
    (B.weaveLog ||= []).push({ leg, stops: st.stops, rubs: st.rubs, fetches: st.fetches || 0 });
    h.takeControl();
  }

  B.weaveGarden = async (W, startBeat) => {
    g.save.beat(9);
    state.beat = '9 weave';
    if (startBeat === 9) B.place(9);
    h.duskTo(NIGHT_AT[9], 3);
    await weave(W, RG, { leg: 'garden', barks: [{ i: 1, at: 0.36 }] });
  };

  // ==========================================================================================================================
  // BEAT 10: the gate. "Not the allotments." Cut to the shed, inside (shedInside); back at the gate, it opens.
  // ==========================================================================================================================
  B.gate = async (W, startBeat) => {
    g.save.beat(10);
    state.beat = '10 gate';
    if (startBeat === 10) B.place(10);
    h.takeControl();
    const G0 = ROUTE_GARDEN[ROUTE_GARDEN.length - 1];
    // she is at the fence, by her hole; they have stopped at the gate, the torch on her
    Hm.setDither(false);
    if (Hm.task) Hm.stopWalking();
    Hm.faceTarget = 0;
    const by = { x: HO.x + 0.55, z: G0.z - 0.85 }; // (by her hole, beside the gate, her tail clear of the boards)
    await W(Promise.race([pip.goTo(by.x, by.z, { speed: 2.0, tol: 0.15 }), g.wait(4)]));
    pip.faceToward(Hm.pos.x, Hm.pos.z);
    torch().aimAt(pip.pos.x, pip.pos.z);
    torch().sweep = 0.15;
    cam.setShot({ pos: [G0.x - 0.4, 1.05, G0.z - 2.9], look: [G0.x - 0.3, 0.75, G0.z + 0.4], rate: 2.2, fit: () => [pip] });
    await W(g.wait(0.6));
    dlg.thinker = 'Pip';
    await h.playLines(W, [story.weave.barks[3]], {
      0: async () => {
        pip.express('worried');
        pip.lookAtPoint(Hm.pos.x, Hm.pos.z, -0.45); // (up at them: a negative pitch is up)
        // (her face, looking up from the human's knees: from beside the legs, a little in front of them, looking down at her)
        {
          let dx = Hm.pos.x - pip.pos.x;
          let dz = Hm.pos.z - pip.pos.z;
          const l = Math.hypot(dx, dz) || 1;
          dx /= l;
          dz /= l;
          const sx = dz;
          const sz = -dx;
          pip.root.updateMatrixWorld(true);
          const hq = pip.rig.head.getWorldPosition(new THREE.Vector3());
          cam.setShot({ pos: [Hm.pos.x + dx * 0.25 + sx * 0.6, 0.95, Hm.pos.z + dz * 0.25 + sz * 0.6], look: [hq.x + dx * 0.25, hq.y - 0.04, hq.z + dz * 0.25], rate: 9, snap: true, fit: () => [pip] });
          cam.insertHold = g.time + 0.12;
        }
        await g.wait(1.0);
      },
    }, true);
    dlg.hide();
    await W(B.shedInside(W));
    state.beat = '10 gate: open';
    // back at the gate: she has just sung it at them, small and flat, and they give in
    h.duskTo(NIGHT_AT[11], 0.1);
    cam.setShot({ pos: [G0.x - 0.4, 1.05, G0.z - 2.9], look: [G0.x - 0.3, 0.75, G0.z + 0.4], rate: 9, snap: true, fit: () => [pip] });
    pip.express('proud');
    pip.lookAtPoint(Hm.pos.x, Hm.pos.z, -0.45);
    ui.fade(0, 900);
    await W(g.wait(1.2));
    // up to the gate (and Pip out of their way, by her hole)
    await W(Promise.race([Hm.walkTo(G0.x, G0.z, { speed: 0.8, tol: 0.12, free: true }), g.wait(3)]));
    Hm.faceTarget = 0;
    await W(g.wait(0.5));
    // the hand down to the latch; a click; the gate swings in; through they go (and she, through her own hole, to meet them)
    Hm.hand.reach(GT.x1 - 0.06, 1.02, GT.z - 0.06, { side: 1, curl: 0.5, speed: 7 });
    await W(g.wait(0.7));
    snd.sfx('latch', { volume: 0.7 });
    await W(g.wait(0.2));
    g.tween((u) => gateTo(u * u * (3 - 2 * u)), 1.0);
    snd.sfx('doorCreak', { volume: 0.35, pitch: 1.5 });
    await W(g.wait(0.6));
    Hm.hand.hide(1);
    await W(Promise.race([pip.goTo(HO.x, HO.z - 1.75, { speed: 1.8, tol: 0.1 }), g.wait(3)])); // (square on to her hole first)
    await W(h.through(pip, 'in', { speed: 1.9 }));
    h.arriveIn('allot', 'allot', 1.6);
    // (and they come through after her, once she is out of their way)
    await W(Promise.race([Hm.walkTo(ROUTE_ALLOT[0].x, ROUTE_ALLOT[0].z, { speed: 0.9, tol: 0.15, free: true }), g.wait(5)]));
    pip.faceToward(Hm.pos.x, Hm.pos.z);
    // (the gate swings to behind them)
    g.tween((u) => gateTo(1 - 0.85 * u), 1.4);
  };

  // ==========================================================================================================================
  // shedInside: Phoebus, alone in the dark shed. No control, his thoughts, slow. This is where the silliness stops.
  // ==========================================================================================================================
  B.shedInside = async (W) => {
    state.beat = '10 shed inside';
    ui.fade(1, 800);
    await W(g.wait(1.0));
    snd.music.stop({ fade: 1.5 });
    dlg.thinker = 'Phoebus'; // (these are his thoughts)
    const S = T.shelf;
    const lit = g.lighting;
    // inside, the light is the night's own: very little. The moon in through the window, onto the shelf where the sun was (the torch's
    // light lent for it: the one extra shadow); a line of dusk under the door
    const savedDusk = g.dressing.duskK;
    const restore = () => g.dressing.dusk(savedDusk);
    const prevArea = g.area;
    g.setArea('allot');
    // This cutaway moves the camera to Phoebus. Keep the hidden Pip on
    // her garden grid or the allotment boundary pushes her into the gate.
    g.setCatArea(pip, prevArea);
    const prevHide = { pip: pip.root.visible, hm: Hm.shown };
    pip.root.visible = false;
    Hm.root.visible = false;
    torch().lend(true);
    const sp = torch().spot;
    sp.visible = true;
    sp.color.setHex(0xa6b8ec);
    sp.intensity = 7.5;
    sp.angle = 0.36;
    sp.penumbra = 0.7;
    sp.position.set(A.shed.x + 0.85, 1.75, front - 1.1);
    sp.target.position.set(S.x - 0.05, S.y, S.z);
    sp.target.updateMatrixWorld();
    const darkIn = () => {
      lit.hemi.intensity = 0.32;
      lit.sun.intensity = 0.06;
    };
    darkIn();
    const shOcc = g.world.occluders.find((o) => o.id === 'allotShed');
    if (shOcc) shOcc.disabled = true;
    SOLIDS.exempt.add('allotShed'); // (he is inside it: the shed's one solid box is its outside)
    AG().inside.set({ cold: 1, moon: 0.8, line: 0.45 });
    shed().setDoor(0, false);
    shed().setLatch(true, false);
    // him: on the shelf, in the cold square where the sun was, curled small, his face to the door
    phoebus.root.visible = true;
    phoebus.collide = false;
    phoebus.cancelTask();
    phoebus.setPos(S.x - 0.08, S.z - 0.02, -PI + 0.85); // (his face toward the door, and a little toward us)
    phoebus.supportY = S.y;
    phoebus.mode = 'lie';
    phoebus.anim.dive = 0.3;
    phoebus.express('worried');
    phoebus.anim.listen = 0;
    phoebus.look(0, -0.15);
    const head = () => {
      const v = new THREE.Vector3();
      phoebus.root.updateMatrixWorld(true);
      phoebus.rig.head.getWorldPosition(v);
      return v;
    };
    // the wide: low by the door, inside, looking up at the shelf: the mower, the bag, the pot, and him, small on the shelf
    // the wide: from outside, through the window, as the moon sees it: him small on the shelf at the back, the dark all round him
    const wide = () => cam.setShot({ pos: [A.shed.x + 0.78, 1.3, front - 1.05], look: [S.x - 0.3, 1.1, S.z - 0.1], rate: 9, snap: true });
    const close = (o = {}) => {
      const hp = head();
      cam.setShot({ pos: [hp.x - 0.95, hp.y + 0.02, hp.z - 1.05], look: [hp.x, hp.y - 0.4, hp.z], rate: 1.2, fit: () => [phoebus], ...o }); // (his face in the top half: the words go below)
    };
    wide();
    cam.snap();
    // (in the wide, his head is up and turned to the window, to the moon; the moon's square of light is on him, so his face reads)
    phoebus.anim.dive = 0;
    phoebus.heading = phoebus.faceTarget = Math.atan2(A.shed.x + 0.78 - phoebus.pos.x, front - 1.05 - phoebus.pos.z) + 0.35; // (turned to the window: back to the door at the cut to the close-up)
    phoebus.lookAtPoint(A.shed.x + 0.78, front - 1.05, 0.35);
    phoebus.anim.update(0.5, 0);
    {
      const hp0 = head();
      sp.target.position.set(hp0.x, hp0.y - 0.1, hp0.z);
      sp.target.updateMatrixWorld();
    }
    snd.loop('wind', true, { volume: 0.25, fade: 1 });
    try {
      ui.fade(0, 1800);
      await W(g.wait(2.2));
      await h.playLines(W, story.shedInside, {
        0: async () => {
          // (the camera creeps toward him while he lists them)
          await g.wait(0.6);
          phoebus.lookAtPoint(A.shed.x + 0.66, A.shed.z - 0.28, -0.45); // (the mower, the pot: his things, toward the window)
          await g.wait(1.8);
          phoebus.lookTarget = null;
          phoebus.look(0, -0.15);
          await g.wait(0.8);
        },
        1: async () => {
          phoebus.heading = phoebus.faceTarget = -PI + 0.85;
          phoebus.lookTarget = null;
          phoebus.look(0, -0.15);
          close({ snap: true, rate: 9 });
          phoebus.anim.dive = 0.3;
          await g.wait(0.6);
          phoebus.express('worried');
          phoebus.anim.eyesShut = 0.35;
          await g.wait(1.6);
        },
        2: async () => {
          phoebus.anim.eyesShut = 0;
          // the cold square he is lying in
          phoebus.lookAtPoint(S.x - .3, S.z - .1, .27);
          await g.wait(2.4);
          phoebus.lookTarget = null;
        },
        3: async () => {
          phoebus.look(0, -0.3);
          phoebus.anim.dive = 0.45;
          phoebus.anim.eyesShut = 0.55;
          await g.wait(2.6);
        },
        4: async () => {
          // a long quiet; wind; then, a long way off, a sound: his ears go up first, then his head
          wide();
          await g.wait(1.4);
          snd.sfx('leafRustle', { volume: 0.35 });
          AG().wind = 0.9;
          await g.wait(1.6);
          AG().wind = 0.5;
          snd.sfx('dinnerSongPip', { volume: 0.28, far: 800, unvoiced: true, pan: -0.25 });
          await g.wait(0.6);
          close({ snap: true, rate: 9 });
          phoebus.anim.listen = 1;
          await g.wait(0.7);
          phoebus.anim.eyesShut = 0;
          phoebus.anim.dive = 0;
          phoebus.express('stunned');
          phoebus.look(0.15, 0.2);
          await g.wait(1.2);
        },
        5: async () => {
          phoebus.look(0.1, 0.15);
          phoebus.express('curious');
          await g.wait(2.6);
        },
        6: async () => {
          // hold on his face: the best thing he has ever heard
          const hp = head();
          cam.setShot({ pos: [hp.x - 0.75, hp.y - 0.02, hp.z - 0.85], look: [hp.x, hp.y - 0.28, hp.z], pos2: [hp.x - 0.6, hp.y - 0.02, hp.z - 0.68], look2: [hp.x, hp.y - 0.24, hp.z], dur: 7, rate: 2, fit: () => [phoebus] });
          phoebus.express('fond');
          await g.wait(1.6);
          await phoebus.anim.perform('slowBlink', { hold: 0.6 });
          await g.wait(1.4);
        },
      }, true);
      dlg.hide();
      await W(g.wait(1.4));
      ui.fade(1, 1000);
      await W(g.wait(1.1));
    } finally {
      snd.loop('wind', false, { fade: 1 });
      torch().lend(false);
      restore();
      if (shOcc) shOcc.disabled = false;
      SOLIDS.exempt.delete('allotShed');
      AG().inside.set({ cold: 0, moon: 0, line: 0 });
      phoebus.root.visible = false;
      phoebus.anim.listen = 0;
      phoebus.anim.eyesShut = 0;
      pip.root.visible = prevHide.pip;
      Hm.root.visible = prevHide.hm;
      g.setArea(prevArea);
      dlg.thinker = 'Pip';
      snd.music.play('autumnAlone', { fade: 2 });
    }
  };

  B.weaveAllot = async (W, startBeat) => {
    g.save.beat(11);
    state.beat = '11 weave';
    if (startBeat === 11) B.place(11);
    h.duskTo(NIGHT_AT[11], 2);
    await weave(W, RA, { leg: 'allot', barks: [] });
    // the last bark, at the shed
    pip.faceToward(D.x, front);
    torch().aimAt(D.x, front - 0.1, 0.2);
    torch().sweep = 0.1;
    await W(bark(story.weave.barks[4].text, { dur: 2.4 }));
  };

  // ==========================================================================================================================
  // BEAT 12: out. The torch, the latch, the door; light falling in on him. He walks out with enormous dignity and one cobweb.
  // ==========================================================================================================================
  B.out = async (W, startBeat) => {
    g.save.beat(12);
    state.beat = '12 out';
    if (startBeat === 12) B.place(12);
    h.takeControl();
    const S = T.shelf;
    const sh = shed();
    sh.setDoor(0, false);
    sh.setLatch(true, false);
    AG().shed.slot.visible = true;
    // he is there, on the shelf, in the dark (inside the shed's box: exempt until he is out)
    SOLIDS.exempt.add('allotShed');
    phoebus.root.visible = true;
    phoebus.collide = false;
    phoebus.cancelTask();
    phoebus.setPos(S.x - 0.08, S.z - 0.02, -PI + 0.85);
    phoebus.supportY = S.y;
    phoebus.mode = 'lie';
    phoebus.express('curious');
    phoebus.anim.listen = 1;
    // Pip to one side of the door, sat, looking up at the latch; the human at the door
    const pipAt = { x: D.x + 0.78, z: front - 0.62 }; // (on the latch side: the door opens the other way)
    await W(Promise.race([pip.goTo(pipAt.x, pipAt.z, { speed: 1.6, tol: 0.1 }), g.wait(3)]));
    pip.faceToward(D.x, front);
    pip.mode = 'sit';
    const E = ROUTE_ALLOT[ROUTE_ALLOT.length - 1];
    if (near({ pos: Hm.pos }, E.x, E.z) > 0.2) await W(Promise.race([Hm.walkTo(E.x, E.z, { speed: 0.9, tol: 0.12, free: true }), g.wait(3)]));
    Hm.faceTarget = 0.1;
    await W(g.wait(0.5));
    torch().aimAt(D.x, front, 0.5);
    torch().sweep = 0.05;
    // the latch: up goes the hand (from behind the cats, low: the hand, the latch, the door)
    const shedOcc = g.world.occluders.find((o) => o.id === 'allotShed');
    if (shedOcc) shedOcc.disabled = true;
    cam.setShot({ pos: [D.x + 1.9, 0.8, front - 2.0], look: [D.x + 0.35, 1.25, front - 0.2], rate: 2.2, fit: () => [pip] });
    await W(g.wait(1.0));
    Hm.hand.reach(D.x + D.hw + 0.06, shed().latch.position.y + 0.02, front - 0.14, { side: 1, curl: 0.4, speed: 6 });
    await W(g.wait(1.0));
    snd.sfx('latch', { volume: 0.8 });
    sh.setLatch(false);
    pip.express('startled');
    pip.mode = 'stand';
    await W(g.wait(0.5));
    // inside: the line under the door goes bright; the door opens; the light falls in on him
    const inside = () => cam.setShot({ pos: [A.shed.x - 0.7, 0.75, A.shed.z - 0.35], look: [S.x - 0.1, 1.1, S.z - 0.1], rate: 9, snap: true, fit: () => [phoebus] });
    inside();
    cam.insert = true; // (inside, with him: she is outside the door, not in this one)
    const lit = g.lighting;
    const savedDusk = g.dressing.duskK;
    lit.hemi.intensity = 0.32;
    lit.sun.intensity = 0.06;
    AG().inside.set({ cold: 1, moon: 0.6, line: 1 });
    await W(g.wait(0.6));
    snd.sfx('doorCreak', { volume: 0.6 });
    sh.setDoor(1.55);
    AG().shed.slot.visible = false;
    Hm.hand.reach(D.x + 0.2, 1.05, front - 0.3, { side: 1, curl: 0.3, speed: 5 });
    torch().aimAt(S.x - 0.08, S.z - 0.02, S.y + 0.2);
    await W(g.wait(0.5));
    phoebus.anim.eyesShut = 0.6; // (the light, after the dark)
    phoebus.look(0, 0.1);
    await W(g.wait(1.0));
    phoebus.anim.eyesShut = 0;
    Hm.hand.hide(1);
    g.dressing.dusk(savedDusk);
    AG().inside.set({ cold: 0, moon: 0, line: 0 });
    // the intro: the human; then him, down off the shelf and out, slowly, with enormous dignity and one cobweb
    const lines = story.out.intro.slice();
    const k = lines.findIndex((l) => /enormous dignity/.test(l.text));
    lines.splice(k + 1, 0, ...tenderStory.payoffs.autumnNoses); // (the moment the door opens, before "I had it under control")
    const hooks = {};
    const byL = (re, fn) => {
      const i = lines.findIndex((l) => re.test(l.text));
      if (i >= 0) hooks[i] = fn;
    };
    const outside = { x: D.x + 0.05, z: front - 0.75 };
    const meet = { x: D.x - 0.25, z: front - 2.45 }; // (she waits for him out in front of the door, facing it, clear of its open leaf) // (where she waits for him: in front of the door, a little to the latch side)
    byL(/how long have you been in there/, async () => {
      cam.insert = false;
      cam.insertHold = g.time + 0.12;
      // from outside, low, on the latch side: her at the door, and him inside in the torchlight, lifting his head
      cam.setShot({ pos: [D.x + 1.55, 0.85, front - 1.95], look: [D.x + 0.05, 0.98, front + 0.7], rate: 9, snap: true, fit: () => [pip, phoebus] });
      pip.lookAtPoint(S.x, S.z, -.35);
      pip.express('curious');
      phoebus.anim.listen = 0;
      phoebus.express('proud');
      phoebus.look(0, 0.15);
      await g.wait(1.4);
    });
    byL(/enormous dignity/, async () => {
      cam.only = [phoebus]; // (this one is his: she is off to the side, waiting)
      AG().tuft.wear(phoebus);
      phoebus.mode = 'stand';
      // (the human steps back out of the doorway, and Pip round to the front, to meet him)
      Hm.walkTo(D.x - 1.55, front - 0.45, { speed: 0.8, tol: 0.15, free: true }).then(() => (Hm.faceTarget = PI / 2 + 0.6)); // (aside, by the shed's corner, out of the way)
      pip.mode = 'stand';
      pip
        .goTo(D.x + 0.1, front - 1.1, { ghost: true, speed: 1.0, tol: 0.1 })
        .then(() => pip.goTo(meet.x, meet.z, { ghost: true, speed: 1.0, tol: 0.08 }))
        .then(() => pip.faceToward(D.x, front)); // (back a little, out of his way, clear of the tank)
      await g.wait(0.4);
      // down to the floor
      await h.hop(phoebus, D.x + 0.05, A.shed.z - 0.2, 0.13, { dur: 0.7, arc: 0.18 });
      phoebus.supportY = 0.13;
      // the camera outside, low, in front of the door: he walks toward it, chin up, tail up, the cobweb on top of his head
      cam.setShot({ pos: [D.x - 1.0, 0.6, front - 2.4], look: [D.x + 0.15, 0.6, front - 0.3], rate: 2.4, fit: () => [phoebus] });
      phoebus.express('proud');
      phoebus.look(0, 0.12);
      await phoebus.goTo(D.x + 0.05, front + 0.1, { ghost: true, speed: 0.55, tol: 0.06 });
      phoebus.supportY = null;
      await phoebus.goTo(outside.x, outside.z, { ghost: true, speed: 0.5, tol: 0.06 });
      phoebus.collide = true;
      SOLIDS.exempt.delete('allotShed');
      await g.wait(0.3);
    });
    byL(/touch noses/, async () => {
      // she comes to him; nose to nose; for once it takes quite a long time
      snd.music.play('autumnResolve', { fade: 1.5 });
      await noses();
    });
    byL(/under control/, async () => {
      // he steps back a little and sits, as if this were all planned
      await releaseNoses();
      phoebus.anim.eyesShut = 0;
      pip.anim.eyesShut = 0;
      phoebus.express('proud');
      phoebus.mode = 'sit';
      phoebus.look(0.2, 0.15);
      await g.wait(1.0);
      phoebus.lookAtPoint(pip.pos.x, pip.pos.z, 0.05);
    });
    await h.playLines(W, lines, hooks, true);
    // the reply (the style she heard most), and `after`
    const st = style();
    const reply = story.out.reply[st];
    const replyHook = {
      beside: async () => {
        // right next to him: she sits against his side
        pip.mode = 'sit';
        pip.anim.lean = 0.6;
        pip.express('proud');
        await g.wait(0.8);
      },
      ahead: async () => {
        pip.express('happy');
        await pip.play('wiggle', { dur: 0.9 });
        pip.lookAtPoint(phoebus.pos.x, phoebus.pos.z, 0);
        pip.express('fond');
      },
      pace: async () => {
        pip.lookAtPoint(D.x - 2.5, front - 3, -0.1);
        pip.express('content');
        await g.wait(1.0);
        pip.lookAtPoint(phoebus.pos.x, phoebus.pos.z, 0.05);
      },
    }[st];
    await h.playLines(W, [...reply, ...story.out.after], {
      0: replyHook,
      1: async () => {
        // ...your song had too many notes
        phoebus.lookAtPoint(pip.pos.x, pip.pos.z, 0.0);
        phoebus.express('proud');
        await g.wait(0.6);
      },
      2: async () => {
        pip.anim.lean = 0;
        pip.express('worried');
        pip.look(0, -0.25);
        await g.wait(0.8);
      },
      3: async () => {
        pip.look(0, 0.05);
        pip.lookAtPoint(phoebus.pos.x, phoebus.pos.z, 0.05);
        await g.wait(0.6);
        phoebus.express('fond');
        await phoebus.anim.perform('slowBlink', { hold: 0.3 });
        pip.express('content');
        await g.wait(0.8);
      },
    }, true);
    dlg.hide();
    torch().showBeam = true;
    if (shedOcc) shedOcc.disabled = false;
  };

  /** the noses: she comes up to him nose first; he turns his head to meet her; they touch, and stay, eyes half shut */
  async function noses() {
    // he comes on out of the dark to where she is waiting, square in front of her; she stands to meet him
    pip.mode = 'stand';
    phoebus.mode = 'stand';
    // (each turned a little toward the camera's side, a V that opens to us: nose to nose, both faces three-quarters, not profiles)
    const CH = 0.5; // (the camera is on the open, west side: -x)
    pip.face(-CH);
    const reach = phoebus.dims.headR + pip.dims.headR + .982;
    await Promise.race([phoebus.goTo(pip.pos.x - 0.12, pip.pos.z + reach, { ghost: true, speed: 0.8, tol: 0.06 }), g.wait(3.5)]);
    phoebus.face(PI + CH);
    await g.wait(0.4);
    torch().aimAt(pip.pos.x + .2, pip.pos.z + .4);
    torch().sweep = 0;
    torch().showBeam = false;
    torch().intensity = 12;
    // Turn in from the open V for the last step so their noses can
    // meet without one whisker pad cutting across the other.
    pip.look(.203, -.17);
    phoebus.look(-.205, .088);
    pip.express('fond');
    phoebus.express('fond');
    await g.wait(.36);
    const a = nose(pip, new THREE.Vector3());
    const b = nose(phoebus, new THREE.Vector3());
    const mid = a.clone().lerp(b,.5);
    const at = d => [mid.x-d,mid.y+.15,mid.z-.017];
    cam.setShot({ pos: at(2.18), look: [mid.x,mid.y+.034,mid.z], pos2: at(1.82), look2: [mid.x,mid.y+.034,mid.z], dur: 6, rate: 9, snap: true, fit: () => [pip, phoebus] });
    cam.only = null;
    cam.insertHold = g.time + .12;
    // He takes the last step. Once his feet settle, only the necks
    // move. The two nose tips are the contact points, even mid-breath.
    const dx = a.x-b.x, dz = a.z-b.z;
    const step = Math.max(0,1-.069/Math.max(.001,Math.hypot(dx,dz)));
    const heading = phoebus.heading;
    if (step) {
      await phoebus.goTo(phoebus.pos.x+step*dx, phoebus.pos.z+step*dz, { ghost:true, speed:.51, tol:.018, face:heading });
      phoebus.face(heading);
      await g.wait(.38);
    }
    const delta = new THREE.Vector3();
    let weight = 0;
    B.touch = () => {
      nose(pip,a);
      nose(phoebus,b);
      delta.subVectors(b,a);
      delta.z -= .006;
      delta.clampLength(0,.236).multiplyScalar(weight);
      for (const cat of [pip,phoebus]) {
        const r = cat.rig;
        const target = r.neck.getWorldPosition(cat===pip?a:b);
        target.addScaledVector(delta,cat===pip?.475:-.525);
        r.neck.position.copy(r.torso.worldToLocal(target));
        r.neck.updateMatrixWorld(true);
      }
    };
    g.tween(u => { weight=u; pip.anim.whiskerFold=phoebus.anim.whiskerFold=.94*u; },.66);
    await g.wait(.18);
    pip.anim.eyesShut = 1;
    await g.wait(.286);
    phoebus.anim.eyesShut = 1;
    await g.wait(3.2);
    releaseNoses = async () => {
      g.tween(u => { weight=1-u; pip.anim.whiskerFold=phoebus.anim.whiskerFold=.94*weight; },.41);
      await g.wait(.44);
      B.touch=null;
      torch().intensity=24;
    };
  }

  let releaseNoses;
  function nose(cat,out) {
    const r = cat.rig;
    return r.nose.localToWorld(out.set(0, -.281, r.dims.noseZ + .069).multiplyScalar(r.dims.headR));
  }

  // ==========================================================================================================================
  // BEAT 13: the walk home. The three of them up the allotment path in the torchlight, the cats side by side.
  // ==========================================================================================================================
  B.walkHome = async (W, startBeat) => {
    g.save.beat(13);
    state.beat = '13 walk home';
    if (startBeat === 13) B.place(13);
    h.takeControl();
    phoebus.root.visible = true;
    phoebus.collide = true;
    phoebus.mode = 'stand';
    pip.mode = 'stand';
    phoebus.anim.eyesShut = 0;
    pip.anim.eyesShut = 0;
    pip.anim.lean = 0;
    torch().aimAt(null);
    torch().sweep = 0.8;
    const st = style();
    // (ahead: "race you to the house": she goes off at a run, and he follows at a walk that is nearly a run)
    const back = [...ROUTE_ALLOT].reverse();
    const p1 = back[2];
    const p2 = back[4];
    cam.setShot({ pos: [p2.x + 1.6, 1.5, p2.z - 2.6], look: [p1.x, 0.6, p1.z], pos2: [p2.x + 1.2, 1.7, p2.z - 3.4], look2: [p2.x, 0.5, p2.z], dur: 8, rate: 1.4, fit: () => [pip, phoebus] });
    // the cats ahead along the path (side by side, or her off at a run), the legs and the torch after them
    const path = (dx) => [{ x: 3.4 + dx, z: 25.7 }, { x: 2.05 + dx, z: 24.4 }, { x: 1.85 + dx, z: 21.2 }];
    const walk = async (c, dx, speed) => {
      // Cancelling a walk resolves goTo. Don't start the next waypoint
      // after a chapter restart or the cut to the bed.
      for (const q of path(dx)) {
        await W(c.goTo(q.x, q.z, { ghost: true, speed, tol: 0.15 }));
        if (state.beat !== '13 walk home') return;
      }
    };
    walk(pip, -0.38, st === 'ahead' ? 2.4 : 1.0);
    await W(g.wait(0.3));
    walk(phoebus, 0.38, st === 'ahead' ? 1.6 : 1.0);
    await W(g.wait(1.2));
    Hm.walkTo(back[1].x, back[1].z, { speed: 0.85, tol: 0.2, free: true }).then(() => Hm.walkTo(p1.x, p1.z, { speed: 0.85, tol: 0.2, free: true }));
    await W(g.wait(3.4));
    ui.fade(1, 2200);
    await W(g.wait(2.4));
  };

  // ==========================================================================================================================
  // BEAT 14: the fluffy bed. He washes the top of her head, hard, for some time; she had shed on her; long after it is clean.
  // ==========================================================================================================================
  B.ending = async (W, startBeat) => {
    g.save.beat(14);
    state.beat = '14 ending';
    if (startBeat === 14) B.place(14);
    h.takeControl();
    ui.fade(1, 0);
    snd.music.play('autumnHome', { fade: 2.5 });
    Hm.show(false);
    torch().reset();
    cam.glanceFn = null;
    AG().tuft.wear(null);
    hallLit(0);
    g.setArea('garden');
    const Bd = T.bed;
    const houseOcc = g.world.occluders.find((o) => o.id === 'house');
    if (houseOcc) houseOcc.disabled = true;
    SOLIDS.exempt.add('house');
    const top = AG().bed.top;
    // the two of them in his bed, facing out toward the hall: her lying in front, him sat up behind her and to one side, so that his
    // head comes down over hers (and both faces are to the camera, three-quarters)
    const camAt = { pos: [Bd.x - 1.15, 1.7, Bd.z - 1.4], look: [Bd.x - 0.05, 0.72, Bd.z - 0.05] }; // (above, on his side: looking down on to the top of her head, where his face is)
    const hd = PI + 0.32;
    const fx = Math.sin(hd);
    const fz = Math.cos(hd);
    const cf = { x: camAt.look[0] - camAt.pos[0], z: camAt.look[2] - camAt.pos[2] };
    const cl = Math.hypot(cf.x, cf.z);
    const rs = { x: -cf.z / cl, z: cf.x / cl }; // (the screen's right, on the ground)
    for (const c of [phoebus, pip]) {
      c.cancelTask();
      c.root.visible = true;
      c.collide = false;
      c.supportY = top;
      c.express('content');
      c.anim.eyesShut = 0;
      c.look(0, 0);
    }
    pip.mode = 'lie';
    phoebus.mode = 'sit';
    // (side by side: him sat on the camera's side of her and a little behind, turned in toward her, his head turned to hers, so that as his
    // face comes down to the top of her head it is turned to us. Behind her, washing her head meant leaning his chest into her back)
    pip.setPos(Bd.x + rs.x * 0.2, Bd.z + rs.z * 0.2, hd);
    phoebus.setPos(Bd.x - rs.x * 0.5 - fx * 0.15, Bd.z - rs.z * 0.5 - fz * 0.15, hd + 0.4);
    // her conker, beside the bed (if she kept it); his leaf, in it
    if (state.flags.pipKeepsConker) {
      const cn = AG().conker;
      cn.carry(false);
      cn.group.position.set(Bd.x + 0.82, 0, Bd.z - 0.45);
    }
    AG().bed.leaf.visible = !!state.flags.phoebusKeepsLeaf;
    g.noSeparate = true; // (the two of them lie touching, by design: the washing puts his chin on her head)
    // (the poses settled first: coming straight from the walk home they are still blending from walking, and contact solved against a
    // half-lain Pip moved him when the first lick came)
    for (let i = 0; i < 45; i++) {
      phoebus.anim.update(1 / 30, 0);
      pip.anim.update(1 / 30, 0);
    }
    // Place both actors on the cushion before sampling contact. Repeating
    // the head/chest corrections on each lick can walk both cats off the bed.
    phoebus.update(0);
    pip.update(0);
    const cx = (phoebus.pos.x + pip.pos.x) / 2;
    const cz = (phoebus.pos.z + pip.pos.z) / 2;
    lookAtHer();
    solveWash();
    const dx = cx - (phoebus.pos.x + pip.pos.x) / 2;
    const dz = cz - (phoebus.pos.z + pip.pos.z) / 2;
    for (const cat of [phoebus, pip]) cat.setPos(cat.pos.x + dx, cat.pos.z + dz);
    lookAtHer();
    {
      // (the shot keeps its direction, centred between the two of them where they now are, side by side: on where they stand, a little
      // toward where they face, which does not depend on the pose the last scene left them in)
      const mx = (phoebus.pos.x + pip.pos.x) / 2 + fx * 0.2;
      const mz = (phoebus.pos.z + pip.pos.z) / 2 + fz * 0.2;
      const ox = mx - camAt.look[0];
      const oz = mz - camAt.look[2];
      // (and stood a little further back than it was for one cat in front of the other: side by side they are wider)
      camAt.pos = [camAt.look[0] + ox + (camAt.pos[0] - camAt.look[0]) * 1.12, camAt.look[1] + (camAt.pos[1] - camAt.look[1]) * 1.12, camAt.look[2] + oz + (camAt.pos[2] - camAt.look[2]) * 1.12];
      camAt.look = [camAt.look[0] + ox, camAt.look[1], camAt.look[2] + oz];
      camAt.pos2 = [Bd.x - 0.95 + ox, 1.5, Bd.z - 1.15 + oz]; // (where it rises to, at the end)
    }
    cam.setShot({ pos: camAt.pos, look: camAt.look, rate: 9, snap: true, fit: () => [phoebus, pip] });
    cam.snap();
    g.dressing.dusk(1.5);
    ui.fade(0, 2000);
    await W(g.wait(1.6));
    // the washing: his lick, rhythmic, and her head bobbing under each one
    let washing = false;
    const bob = {
      fn: () => {
        const a = phoebus.anim.action;
        const on = a && a.name === 'lickHead';
        if (on) {
          const n = Math.max(0, Math.sin(phoebus.anim.t * 8));
          pip.look(0, -0.12 - 0.22 * n);
          pip.anim.eyesShut = 0.75;
        } else if (washing) {
          pip.look(0, -0.08);
        }
        return !B.endingOn;
      },
      res: () => {},
    };
    B.endingOn = true;
    g.watchers.push(bob);
    const wash = async (n) => {
      washing = true;
      for (let i = 0; i < n; i++) {
        lookAtHer();
        await phoebus.play('lickHead', { dur: 3.4 });
      }
      washing = false;
    };
    dlg.thinker = 'Phoebus'; // (the one thought here is his)
    try {
      await h.playLines(W, story.ending, {
        0: async () => {
          phoebus.express('content');
          pip.express('content');
          await wash(2);
        },
        1: async () => {
          phoebus.express('proud');
          await wash(1);
        },
        2: async () => {
          // she looks up at him
          pip.anim.eyesShut = 0;
          pip.look(0, -.25);
          pip.express('curious');
          await g.wait(1.0);
        },
        3: async () => {
          phoebus.look(0, .18);
          phoebus.express('fond');
          await g.wait(1.2);
        },
        4: async () => {
          pip.express('content');
          await g.wait(1.2);
        },
        5: async () => {
          await g.wait(0.6);
          await phoebus.anim.perform('slowBlink', { hold: 0.6 });
          pip.anim.slowBlink();
          await g.wait(0.6);
        },
        6: async () => {
          pip.look(0, -0.1);
          cam.setShot({ ...camAt, pos2: camAt.pos2, look2: camAt.look, dur: 9, rate: 2, fit: () => [phoebus, pip] });
          await wash(2);
        },
      }, true);
      dlg.hide();
      await W(wash(1));
      await W(g.wait(1.5));
    } finally {
      B.endingOn = false;
      dlg.thinker = 'Pip';
    }
    ui.fade(1, 2400);
    await W(g.wait(2.5));
    if (houseOcc) houseOcc.disabled = false;
    SOLIDS.exempt.delete('house');
    g.noSeparate = false;
  };
  /**
   * His muzzle on the top of her head, and nothing else of them inside each other: he slides in until his muzzle (at the bottom of a lick)
   * meets her head; where that has put his chest into her back, she is moved forward out of him, and he comes in to her head again
   */
  function solveWash() {
    const a = phoebus.anim;
    for (let k = 0; k < 6; k++) {
      meetHead();
      const saved = a.action;
      const x0 = pip.pos.x;
      const z0 = pip.pos.z;
      // (leaning into the lick, and sat back up at the end of it)
      for (const t of [1.7, 3.34]) {
        a.action = { name: 'lickHead', t, dur: 3.4, variant: null, leg: 1, resolve() {} };
        a.update(0.0001, 0);
        separate3D(pip, phoebus, 1, 0, { bodies: true, margin: 0.004 });
      }
      a.action = saved;
      if (Math.hypot(pip.pos.x - x0, pip.pos.z - z0) < 0.002) break;
    }
  }
  /** his head turned to the top of hers */
  function lookAtHer() {
    pip.root.updateMatrixWorld(true);
    const hq = pip.rig.head.getWorldPosition(new THREE.Vector3());
    phoebus.lookAtPoint(hq.x, hq.z, 0);
    const yaw = Math.max(-1.3, Math.min(1.3, angDiff(phoebus.heading, Math.atan2(hq.x - phoebus.pos.x, hq.z - phoebus.pos.z))));
    phoebus.anim.lookYaw = phoebus.anim._lookYaw = yaw;
    phoebus.anim.lookPitch = phoebus.anim._lookPitch = 0;
  }
  /** slide him along his heading until his muzzle, at the bottom of a lick, just meets the top of her head */
  function meetHead() {
    const a = phoebus.anim;
    const q = pip.anim;
    const saved = a.action;
    const savedLook = [q.lookPitch, q._lookPitch];
    const sp1 = [];
    const sp2 = [];
    a.action = { name: 'lickHead', t: 0.982, dur: 3.4, variant: null, leg: 1, resolve() {} };
    // (measured where they come closest: every part of a lick, with her head at the top of its bob up into it)
    q.lookPitch = q._lookPitch = -0.34;
    q.update(0.0001, 0);
    const gapAt = (t) => {
      phoebus.root.position.set(phoebus.pos.x, phoebus.root.position.y, phoebus.pos.z);
      a.action.t = t;
      a.update(0.0001, 0);
      a.action.t = t;
      phoebus.root.updateMatrixWorld(true);
      pip.root.updateMatrixWorld(true);
      catSpheres(phoebus, sp1);
      catSpheres(pip, sp2);
      const h1 = sp1.find((s) => s.kind === 'muzzle');
      const h2 = sp2.find((s) => s.kind === 'head');
      if (!h1 || !h2) return null;
      return { gap: Math.hypot(h2.x - h1.x, h2.y - h1.y, h2.z - h1.z) - h1.r - h2.r, dx: h2.x - h1.x, dz: h2.z - h1.z };
    };
    for (let i = 0; i < 10; i++) {
      let w = null;
      for (let t = 0.1; t < 1; t += 0.06) {
        const r = gapAt(t);
        if (r && (!w || r.gap < w.gap)) w = r;
      }
      const r = gapAt(0.982);
      if (r && (!w || r.gap < w.gap)) w = r;
      if (!w || Math.abs(w.gap - 0.001) < 0.002) break;
      const hd = Math.hypot(w.dx, w.dz) || 1;
      phoebus.pos.x += (w.dx / hd) * (w.gap - 0.001);
      phoebus.pos.z += (w.dz / hd) * (w.gap - 0.001);
    }
    a.action = saved;
    [q.lookPitch, q._lookPitch] = savedLook;
  }

  // ==========================================================================================================================
  // BEAT 15: the end card
  // ==========================================================================================================================
  B.endCard = async (W, startBeat) => {
    if (startBeat === 15) ui.fade(1, 0);
    g.save.complete(); // (the chapter is done: the saved game no longer resumes inside it)
    snd.music.stinger('chapterEnd');
    ui.showEndCard(tallyText(), nextBuilt(g.chapterDef.id));
    state.beat = '15 end card';
    g.setMode('end');
    void W;
  };

  return B;
}
