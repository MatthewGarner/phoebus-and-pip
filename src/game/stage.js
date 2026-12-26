import * as THREE from 'three';
import { LAYOUT as L } from '../world/layout.js';
import { SOLIDS } from './volumes.js';
import { angDiff, clamp, lerp } from '../util/geo.js';
import { learning } from '../story/learning.js';
import { state } from './state.js';
import { enterRegister } from './register.js';
import { buildScripts } from './scripts.js';
import { snd } from './sound.js';
import { actorView } from '../chapters/actors.js';
import { active } from '../chapters/active.js';

export const CANCEL = { cancelled: true };
export const FACE_CAM = Math.PI - 0.3; // a cat facing the play camera

const sm = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const _v = new THREE.Vector3();
const _d = new THREE.Vector3();

/**
 * Runs the little scenes for a verb on a thing: walk up, perform it, play the lines with the staging timed to the text,
 * then hand control straight back. Scripts (scripts.js) receive a context `c` full of helpers; every await goes through
 * c.A so a restart quietly abandons the scene.
 */
export function createStage(g) {
  const { ui, cam, props, world } = g;
  const P = actorView(g, 'player');
  const pip = actorView(g, 'follower');
  const dlg = ui.dialogue;
  const counters = {}; // cycling of line variants and counts of what has been done
  let sceneId = 0;
  const stage = { busy: false, current: null, counters };

  // ---------- which lines play ----------
  const sitAllowed = (id) => {
    const t = active.play.things[id];
    if (!t || !t.sit) return false;
    if (t.sitNeeds === 'sprinklerOff') return !(g.sprinkler.on || g.sprinkler.level > 0.05);
    if (t.sitNeeds === 'sunbeamReached') return !!state.flags.sunbeamReached;
    return true;
  };
  stage.sitAllowed = sitAllowed;

  const cycle = (key, set, advance = true) => {
    const i = (counters[key] ?? -1) + 1;
    const k = advance ? i % set.length : (counters[key] ?? 0) % set.length;
    if (advance) counters[key] = k;
    return set[k];
  };

  /** the lines for thing `id` and verb `v`; variants cycle. Returns { lines, kind } */
  stage.pickLines = (id, v, advance = true) => {
    const T = active.play.things[id] || {};
    const memory = T.recall?.[state.answers[T.recall.choice]]?.[v];
    if (memory) return { lines: memory, kind: v === 'sit' ? 'sit' : 'own' };
    let set = null;
    let kind = 'own';
    if (v === 'look') {
      set = T.look || (active.main.examine || {})[id] || (active.main.search && active.main.search[id] ? [active.main.search[id]] : null); // (Autumn: his places, the `search`)
      if (!set && T.sit) {
        // no Look written for this thing: the Register note is the nearest thing to an opinion
        set = [[{ who: 'thought', text: T.sit.note }]];
        kind = 'note';
      }
      if (!set && T.name) {
        set = [[{ who: 'action', text: T.name }]];
        kind = 'name';
      }
    } else if (v === 'sit') {
      if (sitAllowed(id)) return { lines: T.sit.lines, kind: 'sit' };
      if (!T.sit && T.sitRefused) set = T.sitRefused;
      else {
        set = active.play.fallback.sit;
        kind = 'fallback';
      }
    } else {
      set = T[v];
      if (!set) {
        set = active.play.fallback[v];
        kind = 'fallback';
      }
    }
    if (!set) return { lines: [], kind: 'none' }; // (the lump has no ordinary Look or Knock: it is a moment)
    return { lines: cycle(id + ':' + v, set, advance), kind };
  };

  // ---------- helpers shared by scenes and moments ----------
  const mouthOf = (cat, outP, outD, lip = false) => {
    const { head, dims, gape } = cat.rig;
    const r = dims.headR;
    // Get the posed head without walking the eyes, ears and whiskers too.
    // Contact scenes use the nose. A voice starts lower, at the open lip.
    head.updateWorldMatrix(true, false);
    if (lip) outP.set(0, -r * (.499 + .062 * gape.value), r * 1.45);
    else {
      const { nose } = cat.rig;
      outP.set(0, -r * .281, r * dims.noseZ).add(nose.position);
    }
    outD.set(0, 0, 1).transformDirection(head.matrixWorld);
    return outP.applyMatrix4(head.matrixWorld);
  };
  stage.mouthOf = mouthOf;

  const sceneApi = (my, h, verb, lines, opts) => {
    // (a scene is over once it has ended, as well as once another has begun: a step it left running in the background, such as Pip
    // going to sit and watch, must not finish later in the middle of something else, like sitting her down in the hole in the fence)
    let over = false;
    const alive = () => my === sceneId && !over;
    const A = async (p) => {
      const r = await p;
      if (!alive()) throw CANCEL;
      return r;
    };
    const c = {
      g, P, pip, props, world, cam, dlg, h, verb, lines, A, alive, opts,
      kill: () => (over = true),
      id: h ? h.id : '', pipOn: false, entered: false, hx: h ? h.x : 0, hz: h ? h.z : 0, cleanups: [], start: { x: P.pos.x, z: P.pos.z },
      L, FACE_CAM, sm, clamp, lerp,
      wait: (s) => A(props.wait(s)),
      run: (s, fn) => A(props.run(s, fn)),
      play: (name, o) => A(P.play(name, o)),
      pplay: (name, o) => A(pip.play(name, o)),
      all: async () => {
        for (let i = 0; i < c.lines.length; i++) await c.line(i);
      },
      /** lines i.. (after a staged part) */
      rest: async (from = 0) => {
        for (let i = from; i < c.lines.length; i++) await c.line(i);
      },
      /** show line i; run `fn` at the same moment; resolve when the player has read it AND the staging is finished */
      line: async (i, fn) => {
        const l = c.lines[i];
        if (!l) {
          if (fn) await A(Promise.resolve().then(fn));
          return;
        }
        if (l.who === 'pip' && c.pipOn && !c.pipStaged) c.pipFace(); // (pipStaged: the scene has placed her itself, facing where it wants)
        if (l.who === 'human') dlg.tailAt = c.voiceAt;
        const shown = dlg.show(l);
        const staged = fn ? Promise.resolve().then(fn) : null;
        await A(Promise.all([shown, staged]));
      },
      voiceFrom: { x: 0, y: 1.2, z: -11.9 },
      voiceAt: () => {
        const v = _v.set(c.voiceFrom.x, c.voiceFrom.y, c.voiceFrom.z).project(g.camera);
        let x = (v.x * 0.5 + 0.5) * window.innerWidth;
        if (v.z > 1) x = window.innerWidth - x;
        return x;
      },
      /** Phoebus turns (rate-limited) to face a heading or a point, and waits until he does */
      turn: async (to, tol = 0.14, max = 1.4) => {
        if (typeof to === 'number') P.face(to);
        else P.faceToward(to.x, to.z);
        const t0 = props.time;
        while (props.time - t0 < max) {
          const tgt = P.faceTarget;
          if (Math.abs(angDiff(P.heading, tgt)) < tol) break;
          await c.wait(0.05);
        }
      },
      /** walk to an exact spot, ignoring the nav grid (the last step up to a thing), then face it */
      go: async (x, z, { speed = 1.7, tol = 0.05, face = null } = {}) => {
        // the long part by the nav grid (round the scenery), the last step up to the thing without it
        if (Math.hypot(x - P.pos.x, z - P.pos.z) > 1.5) await A(P.goTo(x, z, { speed: Math.max(speed, 2.2), tol: 0.25 }));
        await A(P.goTo(x, z, { ghost: true, speed, tol }));
        if (face !== null) await c.turn(face);
      },
      /** a point `dist` away from (cx,cz), on the side Phoebus is on */
      standOff: (cx, cz, dist, from = null) => {
        // by preference on the far side of the thing, facing the camera, so he and the thing are both in the picture
        if (!from) {
          const nx = cx;
          const nz = cz + dist;
          if (Math.abs(nx) < 6.0 && nz < 11.0 && nz > -10.6 && !g.collision.blocked(nx, nz, 0.3)) return { x: nx, z: nz };
          from = P.pos;
        }
        let dx = from.x - cx;
        let dz = from.z - cz;
        const l = Math.hypot(dx, dz) || 1;
        return { x: cx + (dx / l) * dist, z: cz + (dz / l) * dist };
      },
      /** the usual: walk up so a paw can reach (dist from the thing's centre), face it */
      closeTo: async (cx, cz, dist, speed = 1.5, from = null) => {
        const p = c.standOff(cx, cz, dist, from);
        await c.go(p.x, p.z, { speed });
        await c.turn({ x: cx, z: cz });
        return p;
      },
      /**
       * A jump to (x,z) at support height y (null = the ground there). Arcs `arc` above the higher end.
       * Leaves collision off (a jump goes through the thing's own solid) until the scene ends.
       */
      hop: async (x, z, y, { dur = 0.72, arc = 0.4, face = null, cat = P } = {}) => {
        // On the way down, leave room for the cat watching.
        const other = cat === P ? pip : P;
        if (y === null && c.pipOn && other.root.visible) {
          const clear = cat.dims.bodyL * 1.1 + other.dims.bodyL * 1.1 + 0.1;
          const dx = x - other.pos.x;
          const dz = z - other.pos.z;
          const l = Math.hypot(dx, dz);
          if (l < clear) {
            const ux = l > 1e-3 ? dx / l : Math.sin(cat.heading);
            const uz = l > 1e-3 ? dz / l : Math.cos(cat.heading);
            x = other.pos.x + ux * clear;
            z = other.pos.z + uz * clear;
          }
        }
        const cur = cat.supportY !== null ? cat.supportY : world.heightAt(cat.pos.x, cat.pos.z);
        const y1 = y === null ? world.heightAt(x, z) : y;
        const x0 = cat.pos.x;
        const z0 = cat.pos.z;
        cat.collide = false;
        cat.cancelTask();
        if (face !== null) cat.face(face);
        const up = y1 >= cur;
        snd.sfx('jump');
        const jump = cat.play('jump', { dur: dur });
        cat.supportY = cur;
        await c.run(dur, (u) => {
          const e = sm(0, 1, u);
          cat.pos.x = lerp(x0, x, e);
          cat.pos.z = lerp(z0, z, e);
          cat.supportY = up ? lerp(cur, y1, sm(0, 0.55, u)) : lerp(cur, y1, sm(0.45, 1, u));
          cat.airY = Math.sin(Math.PI * u) * arc;
        });
        cat.airY = 0;
        cat.supportY = y === null ? null : y1;
        snd.sfx('land');
        await A(jump);
      },
      // The splash belongs at contact, before the paw withdraws.
      patWater: async (dur, hard = false) => {
        const pat = P.play('pat', { dur });
        await c.wait(dur * .48);
        const paw = P.rig.legs[1].userData.foot.getWorldPosition(_v);
        snd.sfx('splash');
        world.trough.ripple(paw.x, paw.z, hard ? 4 : 3);
        if (hard) {
          g.droplets.spray(paw.x, paw.y, paw.z, 10);
          world.trough.wobble = 2.2;
        }
        await A(pat);
      },
      /** sit/lie down in place (the pose blends in over ~0.6s) */
      settle: async (mode = 'sit', face = null, expr = 'content') => {
        if (face !== null) P.face(face);
        snd.sfx('sit');
        P.mode = mode;
        P.express(expr);
        await c.wait(0.7);
      },
      stand: async () => {
        P.mode = 'stand';
        P.express('proud');
        await c.wait(0.5);
      },
      /** Phoebus meows: head up, mouth open, a visible puff of sound at the mouth (n puffs) */
      meow: async (variant = 'long', n = 1, size = 0.42, dir = null) => {
        const pl = P.play('meow', { variant, dur: n > 1 ? 0.5 + n * 0.5 : variant === 'desperate' ? 1.7 : 1.3 });
        for (let k = 0; k < n; k++) c.puff(P, size, dir, .22 + k * .5);
        await A(pl);
      },
      puff: (cat, size = 0.42, dir = null, delay = 0) => stage.puffAt(cat, size, dir, delay),
      // A prop can answer without moving the cat's mouth a second time.
      echo: async (x, y, z, size, duration, pitch, far = false) => {
        const cue = snd.sfx('meowLong', { unvoiced: true, volume: .5, pan: g.panOf(x, y, z), pitch, far });
        if (cue) await c.wait(cue.lead + (cue.syllables[0] ?? cue.onset));
        const head = P.rig.head;
        head.updateWorldMatrix(true, false);
        _d.setFromMatrixPosition(head.matrixWorld);
        props.puffs.emit(x, y, z, _d.x - x, _d.z - z, size, duration, _d.y - y);
      },
      /** a swipe at (x,z): wait for the contact point, run `onHit`, wait for the paw to come back */
      swipe: async (onHit, { variant = 'push', dur = 1.5, hit = 0.6, leg = 1 } = {}) => {
        const sw = P.play('swipe', { variant, dur, leg });
        await c.wait(dur * hit);
        if (onHit) await onHit();
        await A(sw);
      },
      /** Pip, if she is following: step aside, and take her off her usual brain for the scene */
      takePip: () => {
        if (!g.pipAI.enabled) return false;
        c.pipOn = true;
        g.pipAI.enabled = false;
        pip.cancelTask();
        return true;
      },
      pipFace: () => pip.faceToward(P.pos.x, P.pos.z),
      pipTo: async (x, z, { speed = 2.8, face = null, mode = 'stand', expr = null } = {}) => {
        if (!c.pipOn) return;
        pip.mode = 'stand';
        await A(pip.goTo(x, z, { speed, tol: 0.15 }));
        pip.mode = mode;
        if (face) pip.faceToward(face.x, face.z);
        if (expr) pip.express(expr);
      },
      /** where Pip might stand to watch: off to the side of (x,z), clear of Phoebus */
      pipSpot: (x, z, side = 1, dist = 1.5) => {
        const cands = [];
        for (const a of [0, 0.5, -0.5, 1.0, -1.0, 1.6, -1.6, 2.4]) {
          const ang = Math.atan2(pip.pos.x - x, pip.pos.z - z) + a * side;
          const px = x + Math.sin(ang) * dist;
          const pz = z + Math.cos(ang) * dist;
          cands.push({ x: px, z: pz, ok: g.navs.pip.isReachable(px, pz) && Math.hypot(px - P.pos.x, pz - P.pos.z) > 0.8 });
        }
        const best = cands.find((q) => q.ok) || cands[0];
        return g.navs.pip.nearestReachable(best.x, best.z, { x: 0, z: 0 });
      },
      look: (x, z, pitch = 0) => P.lookAtPoint(x, z, pitch),
      /** keep a scenery group solid (it would fade as it hides the cat) for the length of the scene */
      noFade: (id) => {
        const o = world.occluders.find((q) => q.id === id);
        if (!o) return;
        o.disabled = true;
        c.cleanups.push(() => (o.disabled = false));
      },
      /** fire and forget (errors other than a restart are still reported) */
      bg: (p) => {
        Promise.resolve(p).catch((e) => {
          if (e !== CANCEL) console.error(e);
        });
        return p;
      },
      /** a sit that has gone well: it goes in the Register (once) */
      enter: () => {
        if (c.entered) return Promise.resolve();
        c.entered = true;
        c.enteredAt = g.time;
        if (c.alive() && c.kind === 'sit' && (g.player === g.phoebus || active.id === 'autumn')) {
          const learned = g.habits?.record(c);
          // The Register writes the first visit. The repeat matters to Pip alone.
          if (!enterRegister(g, c.id) && learned) g.save.write();
        }
        return c.wait(0.9); // he stays put for a moment: settled, not a flicker
      },
      cleanup: (fn) => c.cleanups.push(fn),
    };
    return c;
  };

  // ---------- running a scene ----------
  let scripts = null;
  // Queue the visual when the voice begins. Waiting a fixed time before
  // asking for the next syllable missed short calls entirely. The delay
  // is only the animation timing for a locked/unavailable audio engine.
  stage.puffAt = (cat, size = .4, dir = null, delay = 0) => {
    const emit = () => {
      if (!cat.root.visible) return;
      mouthOf(cat, _v, _d, true);
      // For a reply between the cats, aim at the listener's face. For a
      // perched bird or raised object, keep the height of the target.
      if (dir?.listener) {
        const head = dir.listener.rig.head;
        head.updateWorldMatrix(true, false);
        _d.setFromMatrixPosition(head.matrixWorld).sub(_v);
      } else if (dir?.target) {
        const to = dir.target;
        _d.set(to.x - _v.x, (to.y ?? _v.y) - _v.y, to.z - _v.z);
      } else if (dir) _d.set(dir.x, dir.y || 0, dir.z);
      props.puffs.emit(_v.x, _v.y, _v.z, _d.x, _d.z, size, dir?.duration, _d.y);
    };
    if (cat.anim.deferPuff(emit)) return;
    if (!delay) return emit();
    const action = cat.anim.action;
    g.wait(delay).then(() => {
      if (cat.anim.action === action) emit();
    });
  };
  stage.songPuffs = (cat, dir = null, scale = 1) => {
    stage.puffAt(cat, .5 * scale, dir, .85);
    stage.puffAt(cat, .62 * scale, dir, 1.5);
    stage.puffAt(cat, .7 * scale, dir, 2.2);
  };

  stage.reset = () => {
    g.habits?.reset();
    sceneId++;
    stage.busy = false;
    stage.current = null;
    SOLIDS.exempt.clear();
    for (const a of [P, pip]) {
      a.supportY = null;
      a.airY = 0;
      a.tiltX = 0;
      a.collide = true;
      const an = a.anim;
      an.footDip = an._footDip = an.footShake = 0;
      an.cross = an._cross = 0;
    }
    g.sprinkler.squash = 0;
    g.sprinkler.droop = 0;
    cam.glance = null;
    cam.glanceFn = null;
    cam.push = 0;
    for (const o of world.occluders) o.disabled = false;
  };

  function begin(c) {
    g.habits?.cancel();
    stage.busy = true;
    g.setMode('convo');
    g.examining = true;
    ui.bubbles.clear();
    ui.gateHint(false);
    g.input.clear();
    P.cancelTask();
    cam.push = P.pos.z < -9.3 ? 0 : 0.2; // by the house the camera is already high and steep
    // keep the thing in the picture with him: the (fixed-direction) camera drifts a little toward it
    if (c.h && c.h.id !== '_' && c.h.id !== 'pip' && !(c.h.def && c.h.def.bird)) cam.glance = { x: c.h.x, z: c.h.z };
  }

  async function end(c) {
    c.kill();
    // leave things as a player expects: standing, on the ground, Pip back to following
    if (g.tender) g.tender.afterScene(c);
    try {
      for (const f of c.cleanups) f();
    } catch (e) {
      console.error(e);
    }
    // (c.keepPose: a scene that hands its cat straight on to the chapter where it is, perched, as Winter's heap does at the seam)
    if (!c.keepPose) {
      SOLIDS.exempt.clear();
      P.supportY = null;
      P.airY = 0;
      P.tiltX = 0;
      P.collide = true;
    }
    const a = P.anim;
    a.footDip = a.footShake = 0;
    a.cross = 0;
    a.lean = 0;
    a.noBlink = false;
    P.look(0, 0);
    if (P.mode !== 'stand' && !c.keepPose) P.mode = 'stand';
    P.express('proud');
    P.cancelTask();
    if (c.pipOn) {
      pip.look(0, 0);
      pip.anim.noBlink = false;
      pip.anim.cross = 0;
      if (pip.mode !== 'stand') pip.mode = 'stand';
      g.pipAI.enabled = true;
      c.pipOn = false;
    }
    g.sprinkler.squash = 0;
    dlg.hide();
    cam.push = 0;
    cam.glance = null;
    cam.glanceFn = null;
    cam.release();
    g.examining = false;
    stage.busy = false;
    stage.current = null;
    g.setMode('play');
  }

  /** run a verb scene (called with the hotspot copy and verb once Phoebus has walked to the stand point and faced the thing) */
  stage.run = async (h, verb) => {
    if (g.mode !== 'play') return null;
    if (verb === state.newArt) state.newArt = null;
    const my = ++sceneId;
    scripts ||= buildScripts(stage, g);
    const response = stage.pickLines(h.id, verb);
    const kind = response.kind;
    const repeat = verb === 'sit' && state.sits[h.id] && ['bench', 'box'].includes(h.id) && g.pipAI.enabled;
    const lines = repeat ? [{ who: 'pip', text: learning.together }] : response.lines;
    // A passing thought leaves the player free to issue the next order.
    // Authored scenes (including Pip's search) keep their staging.
    const table = scripts.byChapter?.[active.id] || scripts;
    if (verb === 'look' && !table[h.id]?.look && !active.main.search?.[h.id] &&
        lines.length === 1 && lines[0].who === 'thought' && !g.winterHunt && h.id !== 'pip') {
      const cat = g.player;
      cat.anim.slowBlink();
      ui.bubbles.show(cat, lines[0].text, { kind: 'thought', who: cat === g.pip ? 'pip' : 'phoebus' });
      stage.lastCtx = null;
      return stage.last = { id: h.id, verb, aside: lines[0].text, lines: 1, error: null, t0: g.time, t1: g.time };
    }
    const c = sceneApi(my, h, verb, lines, {});
    c.kind = kind;
    stage.current = c;
    stage.lastCtx = c;
    begin(c);
    const rec = { id: h.id, verb, lines: 0, error: null, t0: g.time };
    stage.last = rec;
    try {
      // (a chapter with its own scene table, Autumn, never falls through to another chapter's scene for a thing of the same name)
      const own = scripts.byChapter && scripts.byChapter[active.id];
      const fn = own ? (own[h.id] && own[h.id][verb]) || own._default[verb] || scripts._default[verb] : (scripts[h.id] && scripts[h.id][verb]) || scripts._default[verb];
      if (g.tender) g.tender.beforeScene();
      if (c.takePip() && Math.hypot(pip.pos.x - P.pos.x, pip.pos.z - P.pos.z) > 3.6) {
        // Pip is a long way behind: she trots up so she is in the picture
        const q = c.pipSpot(P.pos.x, P.pos.z, 1, 1.5);
        c.bg(c.pipTo(q.x, q.z, { speed: 4.5 }));
      } else if (c.pipOn && g.tender) g.tender.copyFor(c, verb, fn); // (she copies what he is doing, unless the scene stages her itself)
      await fn(c);
      // a sit that never said it was in the Register yet
      if (verb === 'sit' && kind === 'sit' && !c.entered) await c.enter();
    } catch (e) {
      if (e !== CANCEL) {
        rec.error = String((e && e.stack) || e);
        console.error('scene', h.id, verb, e);
      } else return rec;
    }
    rec.t1 = g.time;
    if (my === sceneId) {
      await end(c);
      if (c.sharedSeat) g.habits.say(learning.first);
    }
    return rec;
  };

  /** run any scripted moment/free-form scene with the same helpers (used by moments.js). fn(c) */
  stage.scene = async (fn, { hotspot = { id: '_', x: P.pos.x, z: P.pos.z }, lines = [], takePip = true, unprompted = false, name = '' } = {}) => {
    const my = ++sceneId;
    const c = sceneApi(my, hotspot, name, lines, { unprompted });
    stage.current = c;
    stage.busy = true;
    g.setMode('convo');
    g.examining = true;
    ui.bubbles.clear();
    ui.gateHint(false);
    g.input.clear();
    P.cancelTask();
    if (!unprompted) cam.push = 1;
    if (g.tender) g.tender.beforeScene();
    const rec = { id: name, verb: 'moment', error: null };
    try {
      if (takePip) c.takePip();
      await fn(c);
    } catch (e) {
      if (e !== CANCEL) {
        rec.error = String((e && e.stack) || e);
        console.error('moment', name, e);
      } else return rec;
    }
    if (my === sceneId) await end(c);
    return rec;
  };
  stage.makeCtx = (h, verb, lines) => sceneApi(++sceneId, h, verb, lines, {});

  return stage;
}
