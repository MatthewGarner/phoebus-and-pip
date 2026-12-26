import { LAYOUT as L } from '../world/layout.js';
import { SOLIDS, settleContact } from './volumes.js';
import { state } from './state.js';
import { foundMoment } from './register.js';
import { snd } from './sound.js';
import { active } from '../chapters/active.js';
import { pawSvg } from '../ui/overlays.js';
import { SPOT_IDS } from './hotspotsWinter.js';

const PI = Math.PI;
const FACE_CAM = PI - 0.3;
const sfx = (n, o) => snd.sfx(n, o);
/** the warmth he gives each place, out loud (story/winter.js `spots`): shown as a reading, the way the Register shows one */
export const SPOT_WARMTH = { underShed: 2, behindButt: 1, greenhouse: 1, compostHeap: 5 };
export const testedCount = () => SPOT_IDS.filter((id) => (state.flags.searched || {})[id]).length;

/**
 * WINTER's verb scenes. The player is Phoebus (`P`), Pip leads and is mostly beside him (`pip`, with c.pipOn once the scene has
 * taken her). Every thing in story/winter.js `things`, the hunt's places in `spots` (Sit tests one), and the chapter's `fallback`
 * for everything else, each staged as what it says, with the text: `await c.line(i, async () => { ...staging... })`.
 * The chapter script (chapterWinter.js) owns the beats; this file owns the verbs.
 */
export function buildWinterScripts({ g, P, pip, cam, world, main }) {
  const S = { _default: {} };
  const def = (id, verb, fn) => ((S[id] ||= {})[verb] = fn);
  const WG = () => g.winterGarden;
  const W = L.winter;
  const A = L.allot;
  const hAt = (x, z) => world.heightAt(x, z);
  const exempt = (c, ...ids) => {
    for (const id of ids) SOLIDS.exempt.add(id);
    c.cleanup(() => {
      for (const id of ids) SOLIDS.exempt.delete(id);
    });
  };
  const moment = (id) => {
    if (!state.moments[id]) foundMoment(g, id);
  };
  const burst = (x, y, z, n = 10, spread = 1, up = 1) => WG().puffs.burst(x, y, z, n, spread, up);
  // (how far from the middle of a thing his paw can reach it)
  const REACH = { snowman: 0.95, frozenTrough: 1.2, sprinkler: 1.25, bench: 1.15, birdTable: 0.95, icicle: 0.75, box: 1.4, blanketBed: 0.8, conker: 0.8, pawprints: 0.5, snow: 0.6, underShed: 1.1, behindButt: 1.3, greenhouse: 1.3, compostHeap: 1.75 };
  const target = (c) => {
    const bird = c.h.def && c.h.def.bird;
    return { x: bird ? bird.pos.x : c.hx, z: bird ? bird.pos.z : c.hz, y: bird ? bird.pos.y : c.h.y || 0.3 };
  };
  const lookAt = (c, t = target(c)) => {
    const d = Math.hypot(t.x - P.pos.x, t.z - P.pos.z) || 1;
    P.lookAtPoint(t.x, t.z, -(Math.max(-0.7, Math.min(0.75, Math.atan2(t.y - 0.65, d)))));
  };
  const near = async (c, dist = null) => {
    const t = target(c);
    if (c.h.def && c.h.def.bird) {
      await c.turn({ x: t.x, z: t.z });
      return t;
    }
    const r = dist ?? REACH[c.id] ?? 0.95;
    const d0 = Math.hypot(P.pos.x - t.x, P.pos.z - t.z);
    if (d0 > r + 0.15 || d0 < r - 0.25) await c.closeTo(t.x, t.z, r, 1.5, d0 < r ? P.pos : null);
    else await c.turn({ x: t.x, z: t.z });
    return t;
  };
  /** Pip comes and watches from beside him (she stands where she can see; her lines are said facing him) */
  const pipWatch = (c, x, z, { dist = 1.4, side = 1, sit = false, expr = 'curious' } = {}) => {
    if (!c.pipOn) return null;
    const sp = c.pipSpot(x, z, side, dist);
    return c.bg(
      (async () => {
        await c.pipTo(sp.x, sp.z, { speed: 2.6 });
        pip.faceToward(x, z);
        pip.express(expr);
        if (sit) pip.mode = 'sit';
      })()
    );
  };
  /** a close two-shot of the pair (faces kept in frame) from the side `side` of the line between them */
  const two = (c, { dist = 2.6, h = 0.95, side = 1, rate = 2.2, snap = false, push = 0 } = {}) => {
    const mx = (P.pos.x + pip.pos.x) / 2;
    const mz = (P.pos.z + pip.pos.z) / 2;
    let nx = -(pip.pos.z - P.pos.z);
    let nz = pip.pos.x - P.pos.x;
    const l = Math.hypot(nx, nz) || 1;
    nx /= l;
    nz /= l;
    // (the side toward the play camera, unless asked otherwise)
    const cp = g.camera.position;
    if ((cp.x - mx) * nx + (cp.z - mz) * nz < 0) {
      nx = -nx;
      nz = -nz;
    }
    nx *= side;
    nz *= side;
    const gy = hAt(mx, mz);
    cam.setShot({ pos: [mx + nx * dist, gy + h, mz + nz * dist], look: [mx, gy + 0.5 + push, mz], rate, snap, fit: () => [P, pip].filter((q) => q.root.visible) });
    c.cleanup(() => (cam.easeIn = 0));
  };
  /** a close shot of him alone (the framing keeps his head on screen) */
  const closeOn = (c, { dist = 2.3, side = 0.5, h = 0.9, lookDy = -0.08, heading = null, snap = false, y = null } = {}) => {
    const hd = heading ?? P.heading;
    const gy = y ?? (P.supportY !== null ? P.supportY : hAt(P.pos.x, P.pos.z));
    const a = hd + side;
    cam.setShot({ pos: [P.pos.x + Math.sin(a) * dist, gy + h, P.pos.z + Math.cos(a) * dist], look: [P.pos.x + Math.sin(hd) * 0.25, gy + 0.62 + lookDy, P.pos.z + Math.cos(hd) * 0.25], rate: 2.2, fit: [P], snap });
    c.cleanup(() => (cam.easeIn = 0));
  };
  /** lift one paw and shake it (0,1 front; 2,3 back), for `sec` */
  const shakePaw = async (c, leg, sec = 0.9) => {
    const a = P.anim;
    a.footLeg = leg;
    a.footAng = leg < 2 ? -0.5 : 0.35;
    a.footScale = 0.85;
    a.footDip = 1;
    await c.wait(0.25);
    a.footShake = 1;
    sfx('shake', { volume: 0.35 });
    await c.wait(sec);
    a.footShake = 0;
    a.footDip = 0;
    await c.wait(0.2);
  };
  const reading = (id, label) => {
    const w = SPOT_WARMTH[id] ?? 0;
    const paws = Array.from({ length: 5 }, (_, i) => pawSvg(i < w)).join('');
    g.ui.toasts.push(`<div class="t-lab">Warmth, tested</div><div class="t-nm">${label}</div><div class="paws">${paws}</div>`, 'register', { sfx: 'toast' });
  };
  const tested = (id) => {
    state.flags.searched ||= {};
    if (state.flags.searched[id]) return false;
    state.flags.searched[id] = true;
    if (g.save) g.save.write();
    if (g.onSpotTested) g.onSpotTested(id);
    return true;
  };

  // =========================================================================================== defaults (every fallback, staged)
  S._default.look = async (c) => {
    const t = target(c);
    if (c.id !== 'pip') {
      await c.turn({ x: t.x, z: t.z });
      lookAt(c, t);
    }
    P.express('curious');
    if (!c.lines.length) {
      // (a thing with nothing written: a long considering look, and a slow blink)
      await c.wait(1.0);
      P.anim.slowBlink();
      await c.wait(0.8);
      return;
    }
    await c.all();
  };
  S._default.sit = async (c) => {
    // the hunt: anything else he tests is "wrong" (he sits in the snow beside it, to be fair, and gets up again)
    if (g.winterHunt && c.kind === 'fallback') {
      g.huntWrong = (g.huntWrong || 0) + 1;
      const set = active.main.spots.wrong;
      S._wrongI = ((S._wrongI ?? -1) + 1) % set.length;
      c.lines = set[S._wrongI];
      const t = await near(c, (REACH[c.id] ?? 0.9) + 0.15);
      lookAt(c, t);
      await c.line(0, async () => {
        P.mode = 'sit';
        sfx('sit', { volume: 0.5 });
        burst(P.pos.x, 0.05, P.pos.z, 6, 0.5, 0.4);
        P.express('proud');
        await c.wait(1.2);
        P.anim.eyesShut = 0.5;
        await c.wait(0.9);
        P.anim.eyesShut = 0;
        P.express('worried');
        await c.wait(0.4);
      });
      P.mode = 'stand';
      await shakePaw(c, 2, 0.6);
      return;
    }
    // "It's under the snow. Everything is. I'm not sitting on all of it individually.": he looks at it, and down at the snow, and doesn't
    const t = target(c);
    await c.turn({ x: t.x, z: t.z });
    lookAt(c, t);
    await c.line(0, async () => {
      await c.wait(0.4);
      P.lookTarget = null;
      P.look(0, 0.55);
      P.express('worried');
      await c.wait(0.7);
      P.look(0.6, -0.05);
      P.express('proud');
      await c.wait(0.7);
    });
    await c.rest(1);
  };
  S._default.knock = async (c) => {
    // "He pats it. Snow falls off. Underneath, it is the same thing as before, only colder."
    // (she gives him room first, if she is in his way)
    if (c.pipOn && Math.hypot(pip.pos.x - P.pos.x, pip.pos.z - P.pos.z) < 1.6) {
      const sp = c.pipSpot(c.hx, c.hz, 1, 1.9);
      await c.pipTo(sp.x, sp.z, { speed: 2.4 });
    } else pipWatch(c, c.hx, c.hz, { dist: 1.9 });
    const t = await near(c);
    lookAt(c, t);
    await c.line(0, async () => {
      await c.swipe(() => {
        sfx('crunchSnow', { volume: 0.5 });
        burst(t.x, Math.max(0.15, (t.y || 0.3) * 0.8), t.z, 9, 0.5, 0.5);
      }, { dur: 1.1, hit: 0.5 });
      P.express('stunned');
      await c.wait(0.5);
      P.express('worried');
      await c.wait(0.4);
    });
    await c.rest(1);
  };
  S._default.meow = async (c) => {
    // "He meows at it. The sound doesn't go anywhere. Snow keeps things.": the meow, his breath, and he listens for an answer that isn't
    const t = target(c);
    await c.turn({ x: t.x, z: t.z });
    lookAt(c, t);
    await c.line(0, async () => {
      await c.meow('short', 1, .3, { target: t });
      P.anim.listen = 1;
      await c.wait(1.1);
      P.anim.listen = 0;
      P.express('worried');
      await c.wait(0.3);
    });
    await c.rest(1);
  };
  S._default.kick = async (c) => {
    // "Too cold for kicking. I'd have to lie down.": he starts to lie down, feels the snow, and thinks better of it
    const t = target(c);
    await c.turn({ x: t.x, z: t.z });
    lookAt(c, t);
    await c.line(0, async () => {
      P.mode = 'lie';
      await c.wait(0.45);
      P.express('stunned');
      P.mode = 'stand';
      await c.wait(0.4);
      await shakePaw(c, 1, 0.5);
      P.express('proud');
    });
    await c.rest(1);
  };
  S._default.song = async (c) => {
    // "Not yet. I'll know when.": a breath drawn for the Song, a look up the garden at the house, and let go
    const t = target(c);
    await c.turn({ x: t.x, z: t.z });
    await c.line(0, async () => {
      P.anim.listen = 1;
      P.look(0, -0.35);
      await c.wait(0.8);
      P.lookAtPoint(0, -11.9, -0.25);
      await c.wait(0.9);
      P.anim.listen = 0;
      P.lookTarget = null;
      P.look(0, 0);
      P.express('proud');
    });
    await c.rest(1);
  };
  S._default.weave = async (c) => {
    // "Nobody's feet are out here. They have more sense. For once.": he looks round at knee height for some, both ways
    await c.line(0, async () => {
      P.express('curious');
      P.look(0.9, -0.2);
      await c.wait(0.8);
      P.look(-0.9, -0.2);
      await c.wait(0.8);
      P.look(0, -0.05);
      P.express('proud');
      await c.wait(0.3);
    });
    await c.rest(1);
  };
  S._default.bath = async (c) => {
    // "He washes a shoulder. One must keep up standards, especially in weather."
    await c.line(0, async () => {
      P.mode = 'sit';
      P.express('content');
      await c.wait(0.4);
      await c.play('groom', { dur: 2.0, leg: 1 });
      P.express('proud');
    });
    await c.rest(1);
  };

  // =========================================================================================== the snow
  def('snow', 'look', async (c) => {
    // he looks up into it, and a flake lands on his nose
    await c.line(0, async () => {
      P.look(0.15, -0.7);
      P.express('curious');
      await c.wait(1.4);
      P.anim.slowBlink();
      await c.wait(0.6);
      P.look(0, 0.25);
      P.express('proud');
      await c.wait(0.6);
    });
  });
  def('snow', 'sit', async (c) => {
    // "He sits in the snow. He lifts one paw. He lifts another. He runs out of paws."
    closeOn(c, { side: 0.6, dist: 2.4 });
    await c.line(0, async () => {
      await c.settle('sit', null, 'proud');
      burst(P.pos.x, 0.04, P.pos.z, 6, 0.4, 0.3);
      await c.wait(0.5);
      const a = P.anim;
      for (const leg of [0, 1]) {
        a.footLeg = leg;
        a.footAng = -0.6;
        a.footScale = 0.85;
        a.footDip = 1;
        P.express(leg ? 'stunned' : 'worried');
        await c.wait(0.9);
        a.footDip = 0;
        await c.wait(0.15);
      }
      // (and there are no paws left to lift: up he gets)
      P.express('stunned');
      P.mode = 'stand';
      c.bg(c.play('hop', { dur: 0.4 }));
      await c.enter();
    });
  });
  def('snow', 'knock', async (c) => {
    // "He pats the snow. His paw goes in. He pulls it out and shakes it. He does this with all four, in order, like a very slow dance."
    await c.line(0, async () => {
      P.look(0, 0.5);
      for (const leg of [1, 0, 2, 3]) {
        if (leg < 2)
          await c.swipe(() => {
            sfx('crunchSnow', { volume: 0.4 });
            burst(P.pos.x + Math.sin(P.heading) * 0.35, 0.04, P.pos.z + Math.cos(P.heading) * 0.35, 4, 0.3, 0.3);
          }, { dur: 0.9, hit: 0.55, leg, variant: 'push' });
        await shakePaw(c, leg, 0.55);
      }
      P.look(0, 0);
    });
  });
  def('snow', 'kick', async (c) => {
    // "He kicks the snow. It goes up. It comes down on him. He blames the kitten."
    await c.line(0, async () => {
      P.express('proud');
      // a back foot, then the other, flicking it up behind him
      for (const leg of [2, 3, 2]) {
        const a = P.anim;
        a.footLeg = leg;
        a.footAng = 0.9;
        a.footScale = 0.9;
        a.footDip = 1;
        sfx('crunchSnow', { volume: 0.6 });
        burst(P.pos.x - Math.sin(P.heading) * 0.45, 0.05, P.pos.z - Math.cos(P.heading) * 0.45, 10, 0.5, 1.4);
        await c.wait(0.3);
        a.footDip = 0;
        await c.wait(0.15);
      }
      await c.wait(0.4);
      // (and down it comes, on him)
      burst(P.pos.x, 1.1, P.pos.z, 16, 0.25, 0.1);
      P.express('stunned');
      await c.wait(0.7);
      await c.play('shake', { dur: 1.0 });
      // the kitten: he looks at her
      if (pip.root.visible) {
        P.lookAtPoint(pip.pos.x, pip.pos.z, -0.05);
        P.express('proud');
        pip.faceToward(P.pos.x, P.pos.z);
        pip.express('stunned');
        await c.wait(1.1);
        pip.express('happy');
      }
    });
  });

  // =========================================================================================== the snowman
  const SM = () => WG().snowman;
  def('snowman', 'look', async (c) => {
    const t = await near(c, 1.3);
    P.lookAtPoint(t.x, t.z, -0.6);
    await c.line(0, async () => {
      P.express('curious');
      await c.wait(1.2);
      P.anim.slowBlink();
      P.express('content');
      await c.wait(1.0);
    });
  });
  def('snowman', 'sit', async (c) => {
    // "He climbs the snowman and sits on its head. The snowman now has a hat that purrs."
    const s = SM();
    exempt(c, 'snowman');
    c.noFade('snowman');
    await near(c, 0.95);
    pipWatch(c, s.x, s.z, { dist: 1.6, sit: true });
    const top = 1.57 * s.group.scale.y; // (a little down into the soft top of his head)
    await c.line(0, async () => {
      // up the front of him, a paw on his belly, and onto his head
      await c.hop((P.pos.x + s.x) / 2, (P.pos.z + s.z) / 2, 0.72 * s.group.scale.y, { dur: 0.6, arc: 0.25 });
      await c.hop(s.x, s.z, top, { dur: 0.7, arc: 0.3, face: FACE_CAM });
      sfx('crunchSnow', { volume: 0.35 });
      burst(s.x, top, s.z, 6, 0.4, 0.4);
      await c.settle('sit', FACE_CAM, 'content');
      closeOn(c, { side: 0.25, dist: 2.7, h: 0.15, lookDy: -0.2 });
      await c.enter();
      snd.loop('purr', true, { volume: 0.3, fade: 0.8 });
      c.cleanup(() => snd.loop('purr', false, { fade: 0.6 }));
      P.anim.slowBlink();
      await c.wait(1.6);
      snd.loop('purr', false, { fade: 0.8 });
    });
    moment('quietest');
    await c.stand();
    const back = c.standOff(s.x, s.z, 1.15, c.start);
    await c.hop(back.x, back.z, null, { dur: 0.85, arc: 0.4 });
  });
  def('snowman', 'knock', async (c) => {
    // "He pulls the carrot out. He looks at it. He puts it back, slightly wrong." / "Nobody will notice."
    const s = SM();
    exempt(c, 'snowman');
    c.noFade('snowman');
    const fx = s.x + Math.sin(PI - 0.35) * 0.62;
    const fz = s.z + Math.cos(PI - 0.35) * 0.62;
    await c.go(fx, fz, { speed: 1.4 });
    await c.turn({ x: s.x, z: s.z });
    closeOn(c, { side: 0.9, dist: 2.6, h: 0.75, lookDy: 0.15 });
    await c.line(0, async () => {
      // up on his back legs, paws on the snowman's front, and the carrot in his teeth
      P.mode = 'rim';
      P.lookAtPoint(s.x, s.z, -0.6);
      await c.wait(0.8);
      await c.run(0.6, (u) => s.setCarrot(u * 0.6));
      sfx('crunchSnow', { volume: 0.3 });
      P.mode = 'stand';
      await c.wait(0.4);
      await c.run(0.5, (u) => s.setCarrot(0.6 + 0.4 * u));
      // he looks at it
      P.lookAtPoint(s.x, s.z, -0.25);
      P.express('curious');
      await c.wait(1.2);
      P.anim.headLean = 0.25;
      await c.wait(0.7);
      P.anim.headLean = 0;
      // and back it goes, slightly wrong
      P.mode = 'rim';
      P.lookAtPoint(s.x, s.z, -0.6);
      await c.wait(0.6);
      await c.run(0.6, (u) => s.setCarrot(1 - u, u));
      P.mode = 'stand';
      P.express('proud');
      await c.wait(0.5);
    });
    await c.line(1, async () => {
      P.lookTarget = null;
      P.look(0.6, 0);
      await c.wait(0.6);
    });
  });
  def('snowman', 'weave', async (c) => {
    // "No feet. Like the scarecrow. I'm beginning to think it's deliberate.": once round where his feet should be
    const s = SM();
    await c.line(0, async () => {
      const r = 0.95;
      for (let k = 0; k <= 8; k++) {
        const a = Math.atan2(P.pos.x - s.x, P.pos.z - s.z) + 0.75;
        await c.A(P.goTo(s.x + Math.sin(a) * r, s.z + Math.cos(a) * r, { speed: 1.4, tol: 0.15 }));
      }
      await c.turn({ x: s.x, z: s.z });
      P.lookAtPoint(s.x, s.z, 0.4);
      P.express('curious');
      await c.wait(0.8);
    });
  });

  // =========================================================================================== the trough, frozen
  const TR = L.trough;
  def('frozenTrough', 'look', async (c) => {
    exempt(c, 'trough');
    await c.go(TR.x - TR.hw - 0.6, TR.z + 0.2, { speed: 1.4 });
    await c.turn(PI / 2);
    const t = null;
    P.lookAtPoint(TR.x, TR.z, 0.5);
    await c.line(0, async () => {
      P.express('curious');
      await c.wait(1.2);
      P.express('worried');
      P.anim.slowBlink();
      await c.wait(1.0);
    });
    void t;
  });
  def('frozenTrough', 'knock', async (c) => {
    // "He pats the ice. His paw slides. He pats it again. All four feet slide, in four directions."
    exempt(c, 'trough');
    await c.go(TR.x - TR.hw - 0.45, TR.z + 0.3, { speed: 1.4 });
    await c.turn(PI / 2);
    pipWatch(c, TR.x - 1.4, TR.z - 1.1);
    await c.line(0, async () => {
      P.mode = 'rim';
      P.look(0, 0.4);
      await c.wait(0.6);
      await c.swipe(() => sfx('knock', { volume: 0.3, pitch: 1.6 }), { dur: 0.9, hit: 0.5, variant: 'push' });
      P.express('stunned');
      await c.wait(0.3);
      await c.swipe(() => sfx('knock', { volume: 0.3, pitch: 1.8 }), { dur: 0.9, hit: 0.5, variant: 'push' });
      // up onto it, and all four go
      P.mode = 'stand';
      await c.hop(TR.x, TR.z + 0.1, TR.water + 0.03, { dur: 0.6, arc: 0.3, face: 0 });
      P.heading = P.faceTarget = 0; // (along the trough, not across it: nothing at either end but ice)
      P.express('stunned');
      const x0 = P.pos.x;
      const z0 = P.pos.z;
      await c.run(1.6, (u) => {
        P.pos.x = x0 + Math.sin(u * 19) * 0.04 * (1 - u);
        P.pos.z = z0 + Math.sin(u * 13 + 1) * 0.1 * (1 - u * 0.5);
        P.anim.lean = Math.sin(u * 11) * 0.8;
        P.tiltX = Math.sin(u * 9) * 0.08;
      });
      P.anim.lean = 0;
      P.tiltX = 0;
      await c.wait(0.3);
      await c.hop(TR.x - TR.hw - 0.45, TR.z + 0.3, null, { dur: 0.6, arc: 0.3 });
      P.express('proud');
    });
  });
  def('frozenTrough', 'sit', async (c) => {
    // "He sits on the ice, astonished, and very slowly rotates."
    exempt(c, 'trough');
    await c.go(TR.x - TR.hw - 0.45, TR.z, { speed: 1.4 });
    await c.turn(PI / 2);
    pipWatch(c, TR.x - 1.5, TR.z - 1.0, { sit: true });
    await c.line(0, async () => {
      await c.hop(TR.x, TR.z, TR.water + 0.03, { dur: 0.65, arc: 0.3 });
      P.mode = 'sit';
      P.express('stunned');
      closeOn(c, { side: 0.0, dist: 2.6, h: 1.0, heading: -PI / 2 - 0.4, y: 0.35 });
      await c.enter();
      const h0 = P.heading;
      await c.run(4.0, (u) => {
        P.heading = h0 + u * 2 * PI;
        P.faceTarget = P.heading;
      });
      P.heading = h0;
      P.faceTarget = h0;
      await c.wait(0.4);
    });
    P.mode = 'stand';
    await c.hop(TR.x - TR.hw - 0.45, TR.z, null, { dur: 0.6, arc: 0.3 });
  });

  // =========================================================================================== the sprinkler, under its hump
  def('sprinkler', 'look', async (c) => {
    const t = await near(c, 1.2);
    P.lookAtPoint(t.x, t.z, 0.35);
    await c.line(0, async () => {
      P.express('proud');
      await c.wait(1.0);
      P.express('content');
      P.anim.slowBlink();
      await c.wait(1.0);
    });
  });

  // =========================================================================================== the bench (and the cushion of snow on it)
  const BN = L.bench;
  def('bench', 'look', async (c) => {
    await near(c, 1.15);
    P.lookAtPoint(BN.x, BN.z, 0.1);
    await c.line(0, async () => {
      P.express('curious');
      await c.wait(1.0);
      P.express('proud');
    });
  });
  def('bench', 'sit', async (c) => {
    // "He sits in the snow on the bench. It leaves a perfect cat-shaped hole when he gets up."
    const seatY = 0.565;
    exempt(c, 'bench');
    c.noFade('bench');
    const base = { x: BN.x + 1.15, z: BN.z };
    await c.go(base.x, base.z, { speed: 1.5 });
    await c.turn(-PI / 2);
    pipWatch(c, BN.x + 1.2, BN.z + 1.1, { sit: true });
    await c.line(0, async () => {
      // (to the front of the seat: his tail, up behind him as he sits, stays clear of the backrest)
      await c.hop(BN.x + 0.17, BN.z, seatY, { dur: 0.75, arc: 0.4, face: -PI / 2 });
      sfx('crunchSnow', { volume: 0.4 });
      burst(BN.x + 0.17, seatY + 0.05, BN.z, 6, 0.4, 0.4);
      await c.turn(PI, 0.1, 1.2);
      await c.settle('sit', PI, 'proud');
      await c.enter();
      await c.wait(0.8);
      await c.stand();
      await c.hop(base.x, base.z, null, { dur: 0.8, arc: 0.4, face: PI / 2 });
      // the hole he leaves: he turns and looks at it
      WG().bench.show(true);
      await c.turn(-PI / 2);
      P.lookAtPoint(BN.x, BN.z, -0.1);
      P.express('curious');
      await c.wait(1.2);
      P.express('proud');
    });
    moment('catShaped');
  });

  // =========================================================================================== the bird table
  const BT = W.birdTable;
  const robin = () => {
    let best = null;
    for (const b of g.birds.birds) if (b.sp.id === 'robin' && b.state !== 'flying' && (!best || Math.hypot(b.pos.x - P.pos.x, b.pos.z - P.pos.z) < Math.hypot(best.pos.x - P.pos.x, best.pos.z - P.pos.z))) best = b;
    return best;
  };
  def('birdTable', 'look', async (c) => {
    await near(c, 1.1);
    P.lookAtPoint(BT.x, BT.z, -0.55);
    await c.line(0, async () => {
      P.express('curious');
      await c.wait(1.0);
      P.express('proud');
      P.look(0.4, -0.2);
      await c.wait(0.8);
    });
  });
  def('birdTable', 'meow', async (c) => {
    // "He opens his mouth to chatter at the robin. He shuts it again." / "It's that sort of day."
    await near(c, 1.1);
    const r = robin();
    if (r) P.lookAtPoint(r.pos.x, r.pos.z, -(Math.max(-0.3, Math.min(0.7, Math.atan2(r.pos.y - 0.6, Math.hypot(r.pos.x - P.pos.x, r.pos.z - P.pos.z))))));
    else P.lookAtPoint(BT.x, BT.z, -0.55);
    await c.line(0, async () => {
      P.express('stunned');
      P.anim.excite = 1;
      await c.wait(0.4);
      // the mouth open for the chatter, held, and shut again (no sound)
      const m = P.play('meow', { variant: 'chatter', dur: 1.3, silent: true });
      await c.wait(1.0);
      P.anim.excite = 0;
      await c.A(m);
      P.express('content');
      await c.wait(0.3);
    });
    await c.line(1, async () => {
      P.anim.slowBlink();
      await c.wait(0.6);
    });
    moment('truce');
  });

  // =========================================================================================== the pawprints
  def('pawprints', 'look', async (c) => {
    // "Two lines of feet, all the way down the garden. Mine, and next to them, hers." / "Hers used to be much smaller."
    const t = target(c);
    await c.turn({ x: t.x, z: t.z });
    P.lookAtPoint(t.x, t.z, 0.6);
    // low along the prints, back the way they came, the two of them at the end of the trails
    {
      const gy = hAt(P.pos.x, P.pos.z);
      const a = P.heading + 0.5;
      cam.setShot({ pos: [P.pos.x + Math.sin(a) * 2.2, gy + 0.65, P.pos.z + Math.cos(a) * 2.2], look: [t.x, 0.25, t.z], rate: 2.0, fit: () => [P, pip].filter((q) => q.root.visible) });
      c.cleanup(() => (cam.easeIn = 0));
    }
    await c.line(0, async () => {
      P.express('curious');
      await c.wait(1.2);
      if (pip.root.visible) {
        P.lookAtPoint(pip.pos.x, pip.pos.z, 0.0);
        await c.wait(0.8);
      }
    });
    await c.line(1, async () => {
      P.express('fond');
      P.anim.slowBlink();
      await c.wait(1.0);
    });
    moment('twoLines');
  });

  // =========================================================================================== the icicle
  const IC = () => WG().icicle;
  def('icicle', 'look', async (c) => {
    const ic = IC();
    await c.go(ic.x + 0.78, ic.z, { speed: 1.4 });
    await c.turn(-PI / 2);
    P.lookAtPoint(ic.x, ic.z, -0.7);
    await c.line(0, async () => {
      P.express('curious');
      await c.wait(1.0);
      P.anim.headLean = 0.25;
      await c.wait(0.8);
      P.anim.headLean = 0;
    });
  });
  def('icicle', 'knock', async (c) => {
    // "He bats the icicle. It rings. He bats it again, very gently, just to hear it."
    const ic = IC();
    exempt(c, 'shed');
    await c.go(ic.x + 0.55, ic.z, { speed: 1.4 });
    await c.turn(-PI / 2);
    // (from along the shed wall, in front of him and a little below: his face turned up to it, three-quarters, and the icicle beside it
    // against the dark of the wall: he stands facing the wall, so a camera behind him, on the lawn, has only his back)
    cam.setShot({ pos: [ic.x + 0.12, 0.78, ic.z - 1.55], look: [ic.x + 0.3, 0.98, ic.z + 0.05], rate: 2.2, fit: [P] });
    c.cleanup(() => (cam.easeIn = 0));
    c.noFade('shed');
    await c.line(0, async () => {
      P.mode = 'rim';
      P.lookAtPoint(ic.x, ic.z, -0.75);
      await c.wait(0.6);
      await c.swipe(() => {
        sfx('tinkle', { volume: 0.9 });
        ic.ring(1);
      }, { dur: 0.9, hit: 0.5, variant: 'bat' });
      P.express('stunned');
      P.anim.listen = 1;
      await c.wait(1.0);
      P.express('content');
      await c.swipe(() => {
        sfx('tinkle', { volume: 0.4, pitch: 1.05 });
        ic.ring(0.4);
      }, { dur: 1.3, hit: 0.6, variant: 'bat' });
      await c.wait(1.2);
      P.anim.listen = 0;
      P.mode = 'stand';
      P.anim.slowBlink();
      await c.wait(0.5);
    });
  });

  // =========================================================================================== the cardboard box (still here)
  const DB = L.summer.dayBox;
  const BXd = L.summer.box;
  def('box', 'look', async (c) => {
    await near(c, 1.5);
    P.lookAtPoint(DB.x, DB.z, 0);
    await c.line(0, async () => {
      P.express('content');
      await c.wait(1.2);
      P.anim.slowBlink();
      await c.wait(0.8);
    });
    moment('stillHere');
  });
  def('box', 'sit', async (c) => {
    // "He gets in the box. Pip gets in the box. It was not built for this and it holds."
    exempt(c, 'dayboxL', 'dayboxRtop', 'dayboxRback', 'dayboxBack', 'dayboxTop', 'dayBoxFoot');
    c.pipStaged = true;
    const took = c.pipOn || c.takePip();
    const front = { x: DB.x, z: DB.z + BXd.d / 2 + 0.75 };
    await c.go(front.x, front.z, { speed: 1.6 });
    await c.turn({ x: DB.x, z: DB.z });
    cam.setShot({ pos: [DB.x + 0.6, 0.95, DB.z + 3.3], look: [DB.x + 0.15, 0.5, DB.z + 0.4], rate: 1.6, fit: () => [P, pip].filter((q) => q.root.visible) });
    c.cleanup(() => (cam.easeIn = 0));
    if (took) c.bg(pip.goTo(DB.x + 0.85, DB.z + BXd.d / 2 + 0.7, { speed: 2.2, tol: 0.12 }));
    P.collide = false;
    await c.line(0, async () => {
      await c.A(P.goTo(DB.x - 0.24, DB.z + 0.05, { ghost: true, speed: 1.1, tol: 0.04 }));
      await c.turn(0, 0.2, 1.4);
      P.mode = 'sit';
      P.express('content');
      P.anim.tailLay = { yaws: [-1.2, -1.0, -0.6, -0.3, -0.1, 0.1], pitches: [-0.5, -0.35, -0.1, 0, 0, 0] };
      c.cleanup(() => (P.anim.tailLay = null));
      c.bg(c.enter());
      await c.wait(0.5);
      if (took) {
        // she squeezes in beside him; the walls bow out; everybody holds still; it holds
        pip.collide = false;
        g.noSeparate = true;
        c.cleanup(() => {
          g.noSeparate = false;
          pip.collide = true;
          const box = g.summerGarden.eveningProps.day;
          box.scale.set(1, 1, 1);
          box.position.x = 0;
        });
        pip.express('happy');
        // (from her mark at the front corner of the box, wherever she was when he got in: a straight scripted step from anywhere else
        // can go through him, sitting in it)
        await c.A(pip.goTo(DB.x + 0.85, DB.z + BXd.d / 2 + 0.7, { speed: 2.2, tol: 0.12 }));
        // (in beside him until she touches him, and no further: stopped by him, not slid inside him and moved out again)
        const inTo = pip.goTo(DB.x + 0.4, DB.z + 0.12, { ghost: true, speed: 1.0, tol: 0.04 });
        await c.A(Promise.race([inTo, g.waitFor(() => !pip.task || g.tender.gap() < 0.006)]));
        pip.cancelTask();
        pip.face(0);
        pip.mode = 'sit';
        // (in until she is pressed against him, and no further: measured with both of them sat, not as they were a moment ago)
        pip.heading = 0;
        pip.root.rotation.y = 0;
        for (let i = 0; i < 45; i++) {
          pip.anim.update(1 / 30, 0);
          P.anim.update(1 / 30, 0);
        }
        settleContact(pip, P, P.pos.x - pip.pos.x, P.pos.z - pip.pos.z);
        pip.pos.x += 0.03;
        const box = g.summerGarden.eveningProps.day;
        await c.run(1.2, (u) => {
          const k = 1 + 0.07 * Math.min(1, u * 1.6) + 0.015 * Math.sin(u * 28) * (1 - u);
          box.scale.set(k, 1, 1);
          box.position.x = DB.x * (1 - k);
        });
        P.express('stunned');
        pip.express('stunned');
        await c.wait(0.8);
        P.express('content');
        pip.express('content');
        await c.wait(0.8);
      }
    });
    // out again: her first, then him
    if (took) {
      await c.A(pip.goTo(DB.x + 0.85, DB.z + BXd.d / 2 + 0.7, { ghost: true, speed: 1.4, tol: 0.06 }));
      const box = g.summerGarden.eveningProps.day;
      box.scale.set(1, 1, 1);
      box.position.x = 0;
    }
    P.mode = 'stand';
    P.anim.tailLay = null;
    await c.A(P.goTo(front.x, front.z, { ghost: true, speed: 1.2, tol: 0.06 }));
    P.collide = true;
  });

  // =========================================================================================== the fluffy bed (through the cat flap)
  def('blanketBed', 'look', async (c) => {
    await c.go(0.0, -11.0, { speed: 1.4 });
    await c.turn(PI);
    await c.line(0, async () => {
      P.look(0, 0.15);
      P.anim.dive = 0.35;
      P.express('content');
      await c.wait(1.4);
      P.anim.slowBlink();
      await c.wait(0.8);
      P.anim.dive = 0;
    });
  });

  def('blanketBed', 'knock', async (c) => {
    // the fallback ("He pats it. Snow falls off. Underneath, it is the same thing as before, only colder."), on the cat flap: he pats
    // the flap (the bed is just through it); it swings; a little snow comes off its hood
    c.pipStaged = true;
    await c.go(0.0, -10.98, { speed: 1.3 });
    await c.turn(PI);
    await c.line(0, async () => {
      P.look(0, 0.2);
      await c.swipe(() => {
        world.flap.v = (world.flap.v || 0) + 4; // (a push: it swings in, and back)
        sfx('flap', { volume: 0.4 });
        burst(0, 0.62, -11.85, 6, 0.3, 0.3);
      }, { dur: 1.1, hit: 0.5, variant: 'push' });

      P.express('worried');
      await c.wait(0.5);
    });
    await c.rest(1);
  });

  // =========================================================================================== Conker
  const CK = () => WG().conker;
  /** up to Conker from the open side (south of the bench's end: his head clear of the seat), facing him */
  const toConker = async (c, d = 0.8) => {
    const k = CK();
    const under = k.area === 'garden';
    const sx = under ? k.pos.x + 0.25 : k.pos.x + d;
    const sz = under ? k.pos.z - d : k.pos.z - 0.2;
    await c.go(sx, sz, { speed: 1.4 });
    await c.turn({ x: k.pos.x, z: k.pos.z });
  };
  def('conker', 'look', async (c) => {
    const k = CK();
    await toConker(c, 0.75);
    P.lookAtPoint(k.pos.x, k.pos.z, 0.55);
    k.lookTarget = { x: P.pos.x, z: P.pos.z, pitch: 0.35 };
    c.cleanup(() => (CK().lookTarget = null));
    await c.line(0, async () => {
      P.express('curious');
      await c.wait(1.0);
      P.anim.headLean = 0.2;
      await c.wait(0.6);
      P.express('fond');
      P.anim.headLean = 0;
      await c.wait(0.5);
    });
  });
  def('conker', 'knock', async (c) => {
    // "He pats the hedgehog, once, extremely carefully, the way he once tested a kitten." / "What was that for?" / "Checking."
    const k = CK();
    await toConker(c, 0.72);
    P.lookAtPoint(k.pos.x, k.pos.z, 0.6);
    await c.line(0, async () => {
      P.express('curious');
      await c.swipe(() => {
        k.curl = Math.max(k.curl, 0.6);
        sfx('squeak', { volume: 0.2, pitch: 1.8 });
      }, { dur: 1.6, hit: 0.6, variant: 'push' });
      await c.wait(0.5);
      k.curl = 0.1;
    });
    k.lookTarget = { x: P.pos.x, z: P.pos.z, pitch: 0.4 };
    c.cleanup(() => (CK().lookTarget = null));
    await c.line(1, async () => {
      await c.wait(0.3);
    });
    await c.line(2, async () => {
      P.express('proud');
      P.look(0.4, -0.1);
      await c.wait(0.4);
    });
  });
  def('conker', 'meow', async (c) => {
    // "He meows at Conker. Conker makes a very small sniffing sound back. They leave it there."
    const k = CK();
    await toConker(c, 0.8);
    P.lookAtPoint(k.pos.x, k.pos.z, 0.5);
    await c.line(0, async () => {
      await c.meow('tiny', 1, .2, { target: c.h });
      k.lookTarget = { x: P.pos.x, z: P.pos.z, pitch: 0.4 };
      k.talking = true;
      sfx('sneeze', { volume: 0.08, pitch: 2.2 });
      await c.wait(0.6);
      k.talking = false;
      await c.wait(0.5);
      P.anim.slowBlink();
      await c.wait(0.6);
      k.lookTarget = null;
    });
  });
  def('conker', 'sit', async (c) => {
    // sitRefused: "He is not furniture. He is also mostly spikes."
    const k = CK();
    await toConker(c, 0.75);
    P.lookAtPoint(k.pos.x, k.pos.z, 0.55);
    await c.line(0, async () => {
      P.anim.dive = 0.25;
      await c.wait(0.5);
      P.anim.dive = 0;
      P.express('proud');
      await c.wait(0.8);
    });
  });

  // =========================================================================================== Pip (her verbs live in scripts.js and scriptsTender.js; Winter's are here)
  def('pip', 'knock', async (c) => {
    // "He pats the top of her head. He has to reach up a little, now."
    c.pipStaged = true;
    const took = c.pipOn || c.takePip();
    if (took) {
      pip.mode = 'stand';
      pip.faceToward(P.pos.x, P.pos.z);
    }
    const sp = c.standOff(pip.pos.x, pip.pos.z, 0.78, P.pos);
    await c.go(sp.x, sp.z, { speed: 1.3 });
    await c.turn({ x: pip.pos.x, z: pip.pos.z });
    two(c, { dist: 2.4, h: 0.9 });
    await c.line(0, async () => {
      pip.lookAtPoint(P.pos.x, P.pos.z, -0.15);
      await c.wait(0.4);
      P.look(0, -0.25);
      await c.swipe(() => {
        pip.anim.eyesShut = 0.8;
        pip.express('content');
      }, { dur: 1.5, hit: 0.55, variant: 'pat' });
      pip.anim.eyesShut = 0;
      P.look(0, 0);
      await c.wait(0.3);
    });
  });
  def('pip', 'meow', async (c) => {
    // "He meows. She answers. It's the same note as his, nearly." / "I know. You're here."
    if (g.winterHunt) {
      state.flags.warmTrail = true;
      const summer = g.save.data?.chapters.summer;
      c.lines = [c.lines[0], active.main.spots.clue[summer?.completed ? 'remembered' : 'first']];
    }
    c.pipStaged = true;
    const took = c.pipOn || c.takePip();
    if (took) pip.faceToward(P.pos.x, P.pos.z);
    await c.turn({ x: pip.pos.x, z: pip.pos.z });
    two(c, { dist: 2.5, h: 0.95 });
    await c.line(0, async () => {
      await c.meow('short', 1, .3, { listener: pip });
      await c.wait(0.25);
      const m = pip.play('meow', { variant: 'short', dur: 1.0, silent: true });
      snd.sfx('pipMew', { pitch: 0.82 });
      c.puff(pip, .26, { listener: P }, .2);
      await c.A(m);
      pip.express('content');
    });
    await c.line(1, async () => {
      pip.express('happy');
      P.express('fond');
      await c.wait(0.3);
    });
  });
  def('pip', 'bath', async (c) => {
    // "He washes the snow off her ears. She washes the snow off his. Nobody remarks on it."
    c.pipStaged = true;
    const took = c.pipOn || c.takePip();
    if (took) {
      pip.mode = 'stand';
      pip.faceToward(P.pos.x, P.pos.z);
    }
    const sp = c.standOff(pip.pos.x, pip.pos.z, 0.72, P.pos);
    await c.go(sp.x, sp.z, { speed: 1.3 });
    await c.turn({ x: pip.pos.x, z: pip.pos.z });
    P.mode = 'sit';
    pip.mode = 'sit';
    two(c, { dist: 2.3, h: 0.85 });
    await c.line(0, async () => {
      P.express('content');
      P.lookAtPoint(pip.pos.x, pip.pos.z, -0.2);
      await c.play('lickHead', { dur: 2.0 });
      pip.express('content');
      pip.anim.eyesShut = 0.7;
      await c.wait(0.3);
      pip.anim.eyesShut = 0;
      pip.lookAtPoint(P.pos.x, P.pos.z, -0.15);
      await c.A(pip.play('lickHead', { dur: 2.0 }));
      P.anim.eyesShut = 0;
      P.anim.slowBlink();
      await c.wait(0.5);
    });
  });
  // (Look on her: nothing written for Winter; Sit: sitRefused; Blink: the tender layer)
  for (const v of ['look', 'sit']) if (main.pip && main.pip[v]) def('pip', v, main.pip[v]);
  if (main.pip && main.pip.blink) def('pip', 'blink', main.pip.blink);

  // =========================================================================================== the hunt: Sit tests a place
  /** each place's own test: walk there, sit as the place allows, the lines; then the reading */
  const spot = (id, label, fn) =>
    def(id, 'sit', async (c) => {
      // (each place stages Pip itself, with pipWatch or by hand: she does not copy him here)
      c.lines = active.main.spots[id];
      await fn(c);
      if (tested(id)) reading(id, label);
      if (id !== 'compostHeap') g.huntWrong = (g.huntWrong || 0) + 1;
    });
  // the other verbs on a place (before or after its test): it is just snow on top of a place, so the fallback
  // ---- under the shed: dry; a draught ----
  spot('underShed', 'Under the shed', async (c) => {
    const U = W.underShed;
    const front = L.shed.z - L.shed.hd;
    const at = { x: U.x - 0.75, z: front - 0.62 };
    exempt(c, 'shed', 'shedStep');
    c.noFade('shed');
    await c.go(at.x, at.z - 0.5, { speed: 1.5 });
    await c.turn(0);
    pipWatch(c, at.x + 1.3, at.z - 0.9, { sit: true });
    // 0: He goes under the shed and sits, very still, with his eyes half shut.
    await c.line(0, async () => {
      P.mode = 'lie';
      P.collide = false; // (in under the floor: the shed's solid is its walls, and he is going under them)
      await c.wait(0.4);
      // (in under the floor on his belly, until only his head and front paws show, and turned round to face out)
      await c.A(P.goTo(at.x, front + 0.35, { ghost: true, speed: 0.45, tol: 0.04 }));
      P.face(PI);
      await c.turn(PI, 0.1, 2.0);
      await c.A(P.goTo(at.x, front + 0.28, { ghost: true, speed: 0.3, tol: 0.03 }));
      closeOn(c, { side: 0.4, dist: 2.1, h: 0.5, lookDy: -0.25, y: 0, heading: PI });
      P.express('content');
      P.anim.eyesShut = 0.5;
      await c.wait(1.6);
    });
    // 1: Dry. Out of the snow. ...No. There's a draught.
    await c.line(1, async () => {
      await c.wait(1.4);
      // the draught: snow blows in under the floor from one side and out of the other
      for (let k = 0; k < 4; k++) {
        WG().puffs.burst(at.x - 1.3, 0.12, front + 0.05, 5, 0.25, 0.1);
        await c.wait(0.25);
      }
      P.anim.eyesShut = 0;
      P.express('stunned');
      P.look(-0.6, 0);
      await c.wait(0.6);
      P.look(0.6, 0);
      await c.wait(0.6);
      P.look(0, 0);
      P.express('worried');
    });
    // 2: Two out of five. I wouldn't put a hedgehog in it.
    await c.line(2, async () => {
      P.express('proud');
      await c.wait(0.4);
    });
    await c.A(P.goTo(at.x, front - 0.6, { ghost: true, speed: 0.7, tol: 0.05 }));
    P.mode = 'stand';
    await c.play('shake', { dur: 1.0 });
  });
  // ---- behind the water butt: sheltered, damp ----
  spot('behindButt', 'Behind the water butt', async (c) => {
    const Bt = W.behindButt;
    exempt(c, 'butt', 'fenceR'); // (he is wedged between the two: touching both, which is the point; the picture shows it is not through either)
    c.noFade('butt');
    await c.go(Bt.x, Bt.z + 1.1, { speed: 1.5 });
    await c.turn(PI);
    pipWatch(c, Bt.x - 1.4, Bt.z + 1.6, { sit: true });
    await c.line(0, async () => {
      // in sideways, between the butt and the fence, and down
      P.express('stunned');
      await c.A(P.goTo(Bt.x, Bt.z, { ghost: true, speed: 0.5, tol: 0.03 }));
      P.heading = P.faceTarget = PI; // (square in the gap: there is no room to turn in it)
      P.mode = 'sit';
      sfx('sit', { volume: 0.4 });
      closeOn(c, { side: 0.15, dist: 2.3, h: 1.0, lookDy: -0.1 });
      P.express('content');
      await c.wait(1.0);
    });
    await c.line(1, async () => {
      P.express('worried');
      // (a drip, and a back paw lifted out of the wet)
      await c.wait(0.5);
      await shakePaw(c, 1, 0.7);
    });
    await c.line(2, async () => {
      P.express('proud');
      P.look(0, -0.1);
      await c.wait(0.3);
    });
    P.mode = 'stand';
    await c.A(P.goTo(Bt.x, Bt.z + 1.1, { ghost: true, speed: 0.7, tol: 0.05 }));
  });
  // ---- the greenhouse: a house made of sun ----
  spot('greenhouse', 'The greenhouse', async (c) => {
    const G = A.greenhouse;
    const D = A.ghDoor;
    exempt(c, 'ghSouthW', 'ghSouthE');
    await c.go(D.x, D.z - 0.6, { speed: 1.5 });
    await c.go(D.x + 0.1, G.z - 0.35, { speed: 1.2 });
    await c.turn(FACE_CAM);
    pipWatch(c, D.x - 1.5, D.z - 1.3, { sit: true }); // (outside, by the door, out of the shot)
    // the frost: in here, close to it, the glass is white (it is thin from outside, where a cat behind it must still be seen)
    const gm = g.allot.ghGlass && g.allot.ghGlass.material;
    if (gm) {
      const o0 = gm.opacity;
      c.run(1.2, (u) => (gm.opacity = o0 + (0.82 - o0) * u)).catch(() => {});
      c.cleanup(() => (gm.opacity = o0));
    }
    await c.line(0, async () => {
      P.mode = 'sit';
      sfx('sit', { volume: 0.4 });
      P.express('content');
      // from inside, low, his face against the white of the glass
      cam.setShot({ pos: [D.x + 0.9, 0.85, G.z - 1.95], look: [P.pos.x, 0.55, P.pos.z], rate: 2.0, fit: [P] });
      c.cleanup(() => (cam.easeIn = 0));
      P.look(0.6, -0.45);
      await c.wait(1.4);
      P.look(-0.5, -0.45);
      await c.wait(1.0);
      P.look(0, 0);
    });
    await c.line(1, async () => {
      P.express('proud');
      await c.wait(0.4);
    });
    P.mode = 'stand';
    await c.go(D.x, D.z - 0.6, { speed: 1.3 });
  });
  // ---- the compost heap: it makes its own (Pip remembers) ----
  spot('compostHeap', 'The compost heap', async (c) => {
    const C = A.compost;
    const summer = g.save.data?.chapters.summer;
    // Her answer depends on what she saw, not a page from another playthrough.
    c.lines = c.lines.slice();
    if (summer?.sits?.compostHeap) c.lines[4] = active.main.spots.rememberedSit;
    else if (!summer?.completed) c.lines.splice(3, 2, ...active.main.spots.firstHeap);
    exempt(c, 'compost');
    c.noFade('compost');
    c.pipStaged = true;
    const took = c.pipOn || c.takePip();
    const base = { x: C.x + C.hw + 0.95, z: C.z - 0.15 };
    await c.go(base.x, base.z, { speed: 1.5 });
    await c.turn({ x: C.x, z: C.z });
    const pipAt = { x: C.x + 1.25, z: C.z - 1.08 }; // (in front of the heap, below him, a little to the side: she looks up at him; clear of the greenhouse behind her)
    if (took)
      c.bg(
        (async () => {
          // (round by the open side of the heap, then the last steps in close, off the nav grid: it is a narrow place)
          await Promise.race([pip.goTo(C.x + C.hw + 1.25, C.z - 0.45, { speed: 2.4, tol: 0.25 }), g.wait(4)]);
          await pip.goTo(pipAt.x, pipAt.z, { ghost: true, speed: 1.4, tol: 0.06 });
        })()
      );
    const steam = g.allot.steam;
    // Keep Pip in frame through the hop, including the approach to the heap.
    cam.setShot({ pos: [C.x + 3.0, 1.05, C.z - 1.75], look: [C.x + 0.55, 0.75, C.z - 0.55], rate: 1.8, fit: true });
    c.cleanup(() => (cam.easeIn = 0));
    await c.wait(1 / 30);
    // 0: He sits on the compost heap. The snow has not settled on it. A little steam is coming off the top.
    await c.line(0, async () => {
      await c.hop(C.x + 0.15, C.z + 0.1, 0.97, { dur: 0.85, arc: 0.6, face: PI * 0.72 }); // (facing down the heap toward her and the path)
      P.mode = 'sit';
      sfx('sit', { volume: 0.4, pitch: 0.7 });
      const start = steam.level;
      c.run(1.5, (u) => (steam.level = start + (1.3 - start) * u)).catch(() => {});
      P.express('content');
      await c.wait(1.2);
    });
    if (took) {
      // (toward him, turned a good way toward the camera: her face is the one that says it)
      const a = Math.atan2(P.pos.x - pip.pos.x, P.pos.z - pip.pos.z);
      const cp = g.camera.position;
      const b = Math.atan2(cp.x - pip.pos.x, cp.z - pip.pos.z);
      let d = b - a;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      pip.face(a + d * 0.55);
      pip.mode = 'sit';
    }
    // 1: Warm from underneath. No sun on it at all. It makes its own.
    await c.line(1, async () => {
      P.anim.eyesShut = 0.55;
      await c.wait(0.8);
    });
    // 2: From the inside.
    await c.line(2, async () => {
      pip.lookAtPoint(P.pos.x, P.pos.z, -0.45);
      pip.express('curious');
      await c.wait(0.4);
    });
    // 3: You remembered.
    await c.line(3, async () => {
      P.anim.eyesShut = 0;
      P.lookAtPoint(pip.pos.x, pip.pos.z, 0.35);
      P.express('stunned');
      await c.wait(0.6);
      P.express('fond');
    });
    // 4: You said to remember this place.
    await c.line(4, async () => {
      pip.express('proud');
      await c.wait(0.3);
    });
    // 5: Five. This is the one.
    await c.line(5, async () => {
      P.anim.slowBlink();
      P.express('content');
      await c.wait(0.8);
    });
    // (he stays up there: the chapter takes it from here, `claimed`, inside this same scene, so that nothing lets go of him)
    if (tested('compostHeap')) reading('compostHeap', 'The compost heap');
    if (g.winterClaim) await g.winterClaim((p) => c.A(p), c);
  });
  for (const id of SPOT_IDS) {
    // Look at a place: he gives it a professional look, a long one (nothing is written: it is the Sit that tests it)
    def(id, 'look', async (c) => {
      const t = target(c);
      await c.turn({ x: t.x, z: t.z });
      lookAt(c, t);
      P.express('curious');
      await c.wait(0.8);
      P.anim.headLean = 0.18;
      await c.wait(0.7);
      P.anim.headLean = 0;
      P.anim.slowBlink();
      await c.wait(0.6);
    });
  }

  return S;
}
