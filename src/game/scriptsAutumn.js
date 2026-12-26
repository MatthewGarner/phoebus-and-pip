import { learning } from '../story/learning.js';
import { LAYOUT as L } from '../world/layout.js';
import { SOLIDS } from './volumes.js';
import { state } from './state.js';
import { foundMoment } from './register.js';
import { snd } from './sound.js';
import { active } from '../chapters/active.js';
import * as tenderStory from '../story/tender.js';

const PI = Math.PI;
const FACE_CAM = PI - 0.3;
const sfx = (n, o) => snd.sfx(n, o);

/** the nine places Phoebus would be (story/autumn.js `search`) */
export const SEARCH_IDS = ['flagstone', 'bench', 'box', 'laundryBasket', 'greenhouse', 'compostHeap', 'henRun', 'scarecrow', 'catmintPatch'];
export const searchedCount = () => SEARCH_IDS.filter((id) => (state.flags.searched || {})[id]).length;

/**
 * AUTUMN's verb scenes. The player is Pip: `P` is her. Every thing in story/autumn.js `things`, every place in its `search`, and the
 * chapter's `fallback` for everything else. The pattern is the same as scripts.js: `await c.line(i, async () => { ...staging... })`,
 * so the text and what it says happens start together and end together. A fallback is staged as what it says: "She gives it one pat"
 * is one pat; "There isn't time for kicking" is a kick that does not happen.
 */
export function buildAutumnScripts({ g, P, props, world, cam, stage }) {
  const S = { _default: {} };
  const def = (id, verb, fn) => ((S[id] ||= {})[verb] = fn);
  const A = L.allot;
  const AU = L.autumn;
  const AG = () => g.autumnGarden;
  const hAt = (x, z) => world.heightAt(x, z);
  const k = () => g.pip.bodyScale;
  const exempt = (c, ...ids) => {
    for (const id of ids) SOLIDS.exempt.add(id);
    c.cleanup(() => {
      for (const id of ids) SOLIDS.exempt.delete(id);
    });
  };
  /** how far from the middle of a thing a paw can touch it (Pip in Autumn is nearly his size) */
  // (from the middle of the thing to the middle of her: its own radius, and her chest and head in front of her)
  const REACH = { waterButt: 1.8, sprinkler: 1.72, leafPile: 1.7, puddle: 0.75, conker: 0.62, cobweb: 1.05, doorstep: 1.1, litWindow: 2.0, bench: 1.35, box: 1.45, laundryBasket: 1.5, greenhouse: 1.3, compostHeap: 2.25, henRun: 2.6, scarecrow: 1.5, catmintPatch: 0.5, misterMouse: 0.75, moon: 0 };
  const target = (c) => {
    const bird = c.h.def && c.h.def.bird;
    return { x: bird ? bird.pos.x : c.hx, z: bird ? bird.pos.z : c.hz, y: bird ? bird.pos.y : c.h.y ?? .3 };
  };
  /** look at the thing: the head turned to it, tipped up or down to where it is */
  const lookAt = (c, t = target(c)) => {
    // Both cats face local +Z. Positive pitch lowers the nose. Measure
    // from the posed head so a perched bird and a toy read differently.
    const head = P.rig.head.matrixWorld.elements;
    const d = Math.max(.28, Math.hypot(t.x - head[12], t.z - head[14]));
    P.lookAtPoint(t.x, t.z, Math.max(-.68, Math.min(.56, Math.atan2(head[13] - t.y, d))));
  };
  const near = async (c, dist = null) => {
    const t = target(c);
    // (the moon, and a bird: she does it from where she is; a bird would only leave, and the moon is a long way off)
    if ((c.h.def && (c.h.def.here || c.h.def.bird)) || REACH[c.id] === 0) {
      await c.turn({ x: t.x, z: t.z });
      return t;
    }
    const r = dist ?? REACH[c.id] ?? 0.95;
    const d0 = Math.hypot(P.pos.x - t.x, P.pos.z - t.z);
    if (d0 > r + 0.15 || d0 < r - 0.25) await c.closeTo(t.x, t.z, r, 1.5, d0 < r ? P.pos : null); // (too far, or too close: her chest would be in it)
    else await c.turn({ x: t.x, z: t.z });
    return t;
  };
  /**
   * A close shot of her at one of his places (the search is where the heart is: her face has to be readable): the camera `dist` from
   * her, `side` radians round from straight in front of her face, `h` up; the framing keeps her whole head on screen. The scene's end
   * hands the camera back to the play camera with a glide.
   */
  const close = (c, { dist = 2.3, side = 0.55, h = 0.9, lookDy = -0.08, heading = null, snap = false } = {}) => {
    const hd = heading ?? P.heading;
    const gy = P.supportY !== null ? P.supportY : hAt(P.pos.x, P.pos.z);
    const a = hd + side;
    cam.setShot({ pos: [P.pos.x + Math.sin(a) * dist, gy + h, P.pos.z + Math.cos(a) * dist], look: [P.pos.x + Math.sin(hd) * 0.25, gy + 0.58 * k() + lookDy, P.pos.z + Math.cos(hd) * 0.25], rate: 2.2, fit: [g.pip], snap });
    if (snap) cam.insertHold = g.time + 0.12; // (the frame of a cut, while the camera lands)
    c.cleanup(() => {
      cam.easeIn = 0;
    });
  };
  const searched = (id) => {
    state.flags.searched ||= {};
    if (state.flags.searched[id]) return false;
    state.flags.searched[id] = true;
    if (g.save) g.save.write();
    if (g.onSearched) g.onSearched(id);
    return true;
  };
  const moment = (id) => {
    if (!state.moments[id]) foundMoment(g, id);
  };

  // =========================================================================================== defaults (and every fallback, staged)
  S._default.look = async (c) => {
    const t = target(c);
    await c.turn({ x: t.x, z: t.z });
    lookAt(c, t);
    P.express('curious');
    if (!c.lines.length) {
      await c.wait(0.9);
      P.anim.slowBlink();
      await c.wait(0.7);
      return;
    }
    // (the fallback Look: "He'd know what to say about that": she looks at it, then away, down the garden, where he would be)
    if (c.kind === 'fallback') {
      await c.line(0, async () => {
        await c.wait(1.0);
        P.lookTarget = null;
        P.look(0.9, 0.05);
        P.express('worried');
        await c.wait(0.8);
      });
      return;
    }
    await c.all();
  };
  S._default.sit = async (c) => {
    // "Not now. I'll sit on it after.": she starts to sit, thinks better of it, and looks off the way she was going
    const t = target(c);
    await c.turn({ x: t.x, z: t.z });
    lookAt(c, t);
    await c.line(0, async () => {
      P.anim.dive = 0.25;
      await c.wait(0.5);
      P.anim.dive = 0;
      P.lookTarget = null;
      P.look(-0.9, 0.05);
      P.express('worried');
      await c.wait(1.0);
    });
    await c.rest(1);
  };
  S._default.knock = async (c) => {
    // "She gives it one pat, for luck, and moves on."
    await near(c);
    lookAt(c);
    await c.line(0, async () => {
      await c.swipe(null, { dur: 1.1, hit: 0.5 });
      P.lookTarget = null;
      P.look(0.8, 0);
    });
    await c.rest(1);
  };
  S._default.meow = async (c) => {
    // "She meows at it. It doesn't know where he is either."
    const t = target(c);
    await c.turn({ x: t.x, z: t.z });
    lookAt(c, t);
    await c.line(0, async () => {
      await c.meow('short', 1, .3, { target: t });
      await c.wait(0.4);
      P.express('worried');
      P.lookTarget = null;
      P.look(0.7, 0);
      await c.wait(0.6);
    });
    await c.rest(1);
  };
  S._default.kick = async (c) => {
    // "There isn't time for kicking. There's nearly always time for kicking. Not tonight.": the wind-up, and then she doesn't
    const t = target(c);
    await c.turn({ x: t.x, z: t.z });
    lookAt(c, t);
    await c.line(0, async () => {
      P.express('stunned');
      await c.play('wiggle', { dur: 1.1 });
      P.express('worried');
      P.lookTarget = null;
      P.look(0, 0.1);
      await c.wait(0.5);
    });
    await c.rest(1);
  };
  S._default.song = async (c) => {
    // "I should save it. I don't know how many I've got.": a breath drawn for the Song, and let out again, unsung
    const t = target(c);
    await c.turn({ x: t.x, z: t.z });
    lookAt(c, t);
    await c.line(0, async () => {
      P.anim.listen = 1;
      P.look(0, 0.35);
      await c.wait(0.7);
      P.anim.listen = 0;
      P.look(0, -0.15);
      P.express('worried');
      await c.wait(0.7);
    });
    await c.rest(1);
  };
  S._default.weave = async (c) => {
    // "There's no feet to get under. I need feet.": she looks round at knee height for some, both ways
    await c.line(0, async () => {
      P.express('curious');
      P.look(0.9, 0.2);
      await c.wait(0.8);
      P.look(-0.9, 0.2);
      await c.wait(0.8);
      P.look(0, -0.1);
      P.express('worried');
      await c.wait(0.3);
    });
    await c.rest(1);
  };
  S._default.bath = async (c) => {
    // "She washes one paw, quickly."
    await c.line(0, async () => {
      P.express('content');
      await c.play('groom', { dur: 1.8, leg: 1 });
      P.express('proud');
    });
    await c.rest(1);
  };

  // =========================================================================================== things in the garden
  // ---- the leaf pile ----
  def('leafPile', 'look', async (c) => {
    const t = await near(c, 1.7);
    lookAt(c, { ...t, y: 0.2 });
    await c.line(0, async () => {
      P.express('curious');
      P.anim.dive = 0.6;
      await c.wait(1.0);
      P.anim.dive = 0;
      P.lookTarget = null;
      P.look(0.5, 0.1);
      await c.wait(0.5);
    });
    await c.rest(1);
  });
  def('leafPile', 'sit', async (c) => {
    const lp = AG().leafPile;
    exempt(c, 'leafPile');
    const t = await near(c, 1.5);
    // a hop onto the top of the pile, a sit, and down she goes, slowly, until only her ears show above the leaves
    await c.line(0, async () => {
      await c.hop(t.x, t.z, 0.42, { dur: 0.7, arc: 0.3 });
      await c.turn(FACE_CAM, 0.2, 0.8);
      P.mode = 'sit';
      P.express('stunned');
      sfx('crunchLeaves', { volume: 0.9 });
      AG().burst.at(t.x, 0.4, t.z, 10, 1.0, 1.6);
      await c.run(1.6, (u) => {
        P.supportY = 0.42 - 0.8 * (u * u * (3 - 2 * u)); // (down until only her ears show above the leaves)
        lp.group.scale.set(1 + 0.06 * u, 1 - 0.08 * u, 1 + 0.06 * u);
      });
      await c.enter();
      await c.wait(0.6);
    });
    await c.rest(1);
    // and out again, with a shake
    sfx('crunchLeaves', { volume: 0.7 });
    AG().burst.at(t.x, 0.3, t.z, 14, 1.4, 2.4);
    const back = c.standOff(t.x, t.z, 1.25, c.start);
    P.mode = 'stand';
    await c.hop(back.x, back.z, null, { dur: 0.8, arc: 0.6 });
    lp.group.scale.set(1, 1, 1);
    P.express('proud');
    await c.play('shake', { dur: 1.1 });
  });
  def('leafPile', 'kick', async (c) => {
    const lp = AG().leafPile;
    exempt(c, 'leafPile');
    const t = await near(c, 1.5);
    await c.line(0, async () => {
      P.express('happy');
      await c.play('wiggle', { dur: 0.8 });
      await c.hop(t.x, t.z, 0.25, { dur: 0.6, arc: 0.5 });
      sfx('crunchLeaves');
      AG().burst.at(t.x, 0.3, t.z, 22, 2.4, 3.4);
      lp.group.scale.set(1.12, 0.62, 1.12);
      P.express('stunned');
      const tempo = g.habits.lesson('kick') || g.habits.lesson('feather');
      const rate = tempo === 'ahead' ? .78 : tempo === 'pace' ? 1.16 : 1;
      const kk = P.play('kick', { variant: 'short', dur: 3 * rate });
      for (const t0 of [.7 * rate, 1.3 * rate, 1.9 * rate]) {
        c.wait(t0)
          .then(() => {
            sfx('crunchLeaves', { volume: 0.8 });
            AG().burst.at(t.x, 0.25, t.z, 8, 2.0, 2.8);
          })
          .catch(() => {});
      }
      await c.A(kk);
      P.express('happy');
    });
    moment('leaves');
    if (g.habits.lesson('kick')) c.lines = [...c.lines, learning.kick];
    await c.rest(1);
    const back = c.standOff(t.x, t.z, 1.3, c.start);
    await c.hop(back.x, back.z, null, { dur: 0.7, arc: 0.4 });
    // the pile settles back into a pile (a heap of leaves does that, at dusk, when nobody is looking)
    c.bg(c.run(3, (u) => lp.group.scale.set(1.12 - 0.12 * u, 0.62 + 0.38 * u, 1.12 - 0.12 * u)));
  });

  // ---- the puddle: there is a cat in it ----
  def('puddle', 'look', async (c) => {
    const pd = AG().puddle;
    // at the far edge, facing back across it, looking down: the cat in the water looks up
    await c.go(pd.x + 0.05, pd.z + 0.72, { speed: 1.4, face: PI });
    await c.turn(PI);
    P.look(0, .62);
    await c.line(0, async () => {
      P.express('stunned');
      await c.wait(1.2);
    });
    moment('busyCat');
    await c.line(1, async () => {
      P.express('curious');
      P.anim.headLean = 0.5;
      await c.wait(0.8);
      P.anim.slowBlink();
      await c.wait(1.0);
      P.anim.headLean = 0;
    });
    P.look(0, 0);
  });
  def('puddle', 'knock', async (c) => {
    const pd = AG().puddle;
    await c.go(pd.x + 0.1, pd.z + 0.6, { speed: 1.4, face: PI });
    await c.turn(PI);
    P.look(0, .52);
    await c.line(0, async () => {
      // a pat on the nose of the cat in the water; the cat pats back, exactly then; they nod
      await c.swipe(() => {
        pd.ripple(P.pos.x, P.pos.z - 0.42);
        sfx('plop', { volume: 0.35, pitch: 1.5 });
      }, { dur: 1.3, hit: 0.52, variant: 'push' });
      await c.wait(0.3);
      await c.play('nod', { dur: 0.9 });
    });
    P.look(0, 0);
    await c.rest(1);
  });
  def('puddle', 'sit', async (c) => {
    // (sitRefused) one foot over the water, and back
    const pd = AG().puddle;
    await c.go(pd.x + 0.1, pd.z + 0.64, { speed: 1.4, face: PI });
    await c.turn(PI);
    P.look(0, .42);
    await c.line(0, async () => {
      P.express('worried');
      await c.play('pat', { dur: 1.0 });
      P.anim.footShake = 1;
      await c.wait(0.5);
      P.anim.footShake = 0;
      P.express('proud');
      P.look(0.6, 0.1);
      await c.wait(0.6);
    });
    P.look(0, 0);
    await c.rest(1);
  });

  // ---- the conker: something good inside ----
  def('conker', 'look', async (c) => {
    const cn = AG().conker;
    const at = cn.at();
    await c.closeTo(at.x, at.z, 0.6);
    P.lookAtPoint(at.x, at.z, .49);
    await c.line(0, async () => {
      P.express('curious');
      P.anim.dive = 0.85;
      await c.wait(1.0);
      P.anim.dive = 0;
      await c.wait(0.3);
      // she picks it up. It is hers now.
      P.anim.dive = 1;
      await c.wait(0.45);
      cn.carry(true);
      P.anim.dive = 0;
      P.lookTarget = null;
      P.look(0, 0.05);
      P.express('proud');
      await c.wait(0.6);
    });
    state.flags.pipKeepsConker = true;
    moment('theConker');
    await c.rest(1);
  });
  def('conker', 'knock', async (c) => {
    const cn = AG().conker;
    const at = cn.at();
    await c.closeTo(at.x, at.z, 0.6);
    P.lookAtPoint(at.x, at.z, .43);
    await c.line(0, async () => {
      // a bat: it goes a long way for something so small; she goes after it, and noses it back, in case
      const dx = at.x - P.pos.x;
      const dz = at.z - P.pos.z;
      const l = Math.hypot(dx, dz) || 1;
      let to = { x: at.x + (dx / l) * 1.8, z: at.z + (dz / l) * 1.8 };
      if (g.collision.blocked(to.x, to.z, 0.2)) to = { x: at.x + (dx / l) * 0.9, z: at.z + (dz / l) * 0.9 };
      await c.swipe(() => {
        sfx('knock', { volume: 0.4, pitch: 1.6 });
        return void cn.roll(to.x, to.z, 1.1);
      }, { dur: 1.1, hit: 0.5, variant: 'push' });
      P.lookAtPoint(to.x, to.z, .3);
      P.express('stunned');
      await c.wait(0.9);
      P.express('happy');
      await c.A(P.goTo(to.x - (dx / l) * 0.6, to.z - (dz / l) * 0.6, { speed: 3.4, tol: 0.15 }));
      P.faceToward(to.x, to.z);
      await c.wait(0.3);
      // and back again, with her nose
      P.anim.dive = 0.9;
      const home = { x: at.x, z: at.z };
      const pr = cn.roll(home.x, home.z, 1.6);
      await c.A(P.goTo(home.x + (dx / l) * 0.55, home.z + (dz / l) * 0.55, { speed: 1.2, tol: 0.15, ghost: true }));
      await c.A(pr);
      P.anim.dive = 0;
      P.lookTarget = null;
      P.express('proud');
    });
    await c.rest(1);
  });
  def('conker', 'sit', async (c) => {
    const cn = AG().conker;
    const at = cn.at();
    await c.go(at.x, at.z + 0.05, { speed: 1.2 });
    await c.turn(FACE_CAM);
    await c.line(0, async () => {
      // very carefully, the way he would; it is uncomfortable; she stays a full second
      P.express('proud');
      await c.settle('sit', FACE_CAM, 'proud');
      P.supportY = 0.03;
      await c.enter();
      P.express('stunned');
      await c.wait(1.0);
      P.express('proud');
      await c.stand();
      P.supportY = null;
    });
    await c.rest(1);
  });

  // ---- the cobweb ----
  def('cobweb', 'look', async (c) => {
    const W = AU.cobweb;
    await c.go(W.x + 0.05, W.z - 1.05, { speed: 1.4 });
    await c.turn({ x: W.x, z: W.z });
    lookAt(c, W);
    await c.line(0, async () => {
      AG().cobweb.shiver(0.6);
      P.express('curious');
      await c.wait(1.2);
      P.anim.slowBlink();
      P.express('content');
      await c.wait(1.0);
    });
    P.look(0, 0);
  });
  def('cobweb', 'knock', async (c) => {
    const W = AU.cobweb;
    await c.go(W.x + 0.05, W.z - 1.0, { speed: 1.4 });
    await c.turn({ x: W.x, z: W.z });
    lookAt(c, W);
    await c.line(0, async () => {
      // a paw comes up, and stops, and goes down again
      P.express('curious');
      const sw = P.play('swipe', { dur: 1.6, u1: 0.42, hold: true });
      await c.wait(0.9);
      AG().cobweb.shiver(0.3);
      P.express('neutral');
      await c.wait(0.5);
      P.anim.release();
      await c.A(sw);
      P.anim.slowBlink();
      await c.wait(0.5);
    });
    P.look(0, 0);
  });

  // ---- the lit window ----
  def('litWindow', 'look', async (c) => {
    await c.go(1.5, -9.7, { speed: 1.4 });
    await c.turn(PI);
    P.lookAtPoint(2.25, -11.9, -.57);
    await c.line(0, async () => {
      P.express('curious');
      await c.wait(1.0);
      P.express('worried');
      await c.wait(0.6);
    });
    P.look(0, 0);
  });
  def('litWindow', 'meow', async (c) => {
    await c.go(1.5, -9.7, { speed: 1.4 });
    await c.turn(PI);
    P.lookAtPoint(2.25, -11.9, -.57);
    await c.line(0, async () => {
      await c.meow('short', 1, .24, { target: c.h });
      await c.wait(0.5);
      P.express('worried');
      await c.wait(0.5);
    });
    await c.line(1, async () => {
      // the other one: she looks along the wall at the back door, where the Song is sung
      P.lookAtPoint(0, -11.9, -.2);
      P.express('curious');
      await c.wait(0.9);
    });
    P.look(0, 0);
  });

  // ---- the doorstep ----
  def('doorstep', 'look', async (c) => {
    await c.go(-1.0, -10.2, { speed: 1.4 });
    await c.turn({ x: -1.0, z: -11.2 });
    P.lookAtPoint(-1.0, -11.2, .35);
    await c.line(0, async () => {
      P.express('content');
      await c.wait(1.0);
      P.anim.slowBlink();
      await c.wait(0.8);
    });
    P.look(0, 0);
  });
  def('doorstep', 'sit', async (c) => {
    await c.go(-1.05, -10.15, { speed: 1.4 });
    await c.turn(PI);
    await c.hop(-1.05, -10.95, L.doorstep.h, { dur: 0.6, arc: 0.25 });
    await c.turn(FACE_CAM - 0.1, 0.15, 1.2);
    await c.line(0, async () => {
      await c.settle('sit', null, 'content');
      await c.enter();
      P.anim.slowBlink();
      await c.wait(0.9);
    });
    await c.stand();
    await c.hop(-1.05, -10.15, null, { dur: 0.6, arc: 0.25 });
  });

  // ---- the water butt ----
  def('waterButt', 'look', async (c) => {
    // (from the lawn side of it: between the butt and the washing there is no room for her tail)
    await c.go(L.butt.x - 1.75, L.butt.z - 0.2, { speed: 1.5 });
    await c.turn({ x: L.butt.x, z: L.butt.z });
    P.lookAtPoint(L.butt.x, L.butt.z, -.45);
    await c.line(0, async () => {
      P.express('content');
      await c.wait(1.0);
      // (the race: she looks back up the garden at the doorstep it started from)
      P.lookAtPoint(0, -11, 0.05);
      await c.wait(0.9);
      P.anim.slowBlink();
      await c.wait(0.6);
    });
    P.look(0, 0);
  });

  def('waterButt', 'knock', async (c) => {
    await c.go(L.butt.x - 1.78, L.butt.z - 0.2, { speed: 1.5 });
    await c.turn({ x: L.butt.x, z: L.butt.z });
    await c.line(0, async () => {
      await c.swipe(() => sfx('bong', { volume: 0.35 }), { dur: 1.1, hit: 0.5 });
      P.look(0.8, 0);
    });
    await c.rest(1);
  });

  // ---- the sprinkler, asleep for the winter ----
  def('sprinkler', 'look', async (c) => {
    await near(c, 1.72);
    P.lookAtPoint(L.sprinkler.x, L.sprinkler.z, .3);
    await c.line(0, async () => {
      P.express('curious');
      P.anim.dive = 0.6;
      await c.wait(1.0);
      P.anim.dive = 0;
      P.express('proud');
      await c.wait(0.4);
    });
    P.look(0, 0);
  });
  def('sprinkler', 'sit', async (c) => {
    const S = L.sprinkler;
    exempt(c, 'sprinkler');
    await near(c, 1.3);
    await c.line(0, async () => {
      await c.hop(S.x - 0.25, S.z + 0.04, 0.1, { dur: 0.7, arc: 0.3 }); // (on its base, beside the head and clear of its arm: on it, not perched on the nozzle)
      // looking in the other direction, exactly as she has seen it done
      const away = Math.atan2(P.pos.x - c.start.x, P.pos.z - c.start.z);
      await c.turn(away, 0.2, 1.2);
      await c.settle('sit', null, 'proud');
      P.look(0.6, 0.1);
      await c.enter();
      await c.wait(0.8);
    });
    await c.rest(1);
    P.look(0, 0);
    await c.stand();
    const back = c.standOff(S.x, S.z, 1.05, c.start);
    await c.hop(back.x, back.z, null, { dur: 0.6, arc: 0.3 });
  });

  // ---- the moon ----
  def('moon', 'look', async (c) => {
    const t = target(c);
    await c.turn({ x: t.x, z: t.z }, 0.2, 1.6);
    P.lookAtPoint(t.x, t.z, -.61);
    close(c, { side: 0.5, dist: 2.3, h: 0.55, lookDy: 0.12 });
    await c.line(0, async () => {
      await c.settle('sit', null, 'curious');
      await c.wait(1.4);
      P.anim.slowBlink();
      await c.wait(0.8);
    });
    await c.stand();
    P.look(0, 0);
  });
  def('moon', 'song', async (c) => {
    const t = target(c);
    await c.turn({ x: t.x, z: t.z }, 0.2, 1.6);
    P.lookAtPoint(t.x, t.z, -.35);
    close(c, { side: 0.5, dist: 2.3, h: 0.55, lookDy: 0.12 });
    await c.line(0, async () => {
      // a little of the Song, up at it: three small puffs going up
      P.express('proud');
      const sg = P.play('song', { variant: 'pip', dur: 2.4 });
      sfx('dinnerSongPip', { volume: 0.75 });
      for (const t0 of [.7, 1.3, 1.9]) c.puff(P, .24, { target: c.h }, t0);
      await c.A(sg);
      P.express('neutral');
      await c.wait(0.6);
      P.express('worried');
      await c.wait(0.4);
    });
    P.look(0, 0);
  });

  // ---- Mister Mouse ----
  def('misterMouse', 'look', async (c) => {
    const mg = props.mouse.group;
    await c.closeTo(mg.position.x, mg.position.z, 0.62);
    P.lookAtPoint(mg.position.x, mg.position.z, .2);
    await c.line(0, async () => {
      P.express('content');
      P.anim.dive = 0.8;
      await c.wait(0.9);
      P.anim.dive = 0;
      P.anim.slowBlink();
      await c.wait(0.7);
    });
    P.look(0, 0);
  });

  // =========================================================================================== his places (the search)
  /** the first time she checks a place it is ticked off; the lines play every time */
  const place = (id, fn) =>
    def(id, 'look', async (c) => {
      await fn(c);
      if (!state.flags.heard && g.habits.visits(id) && !state.flags.searched?.[id]) {
        c.lines = [g.area === 'garden' ? learning.hair : learning.trail];
        await c.line(0, async () => {
          const next = g.area === 'garden' ? L.hole : A.shedDoor;
          P.lookAtPoint(next.x, next.z, -.12);
          P.anim.listen = 1;
          await c.wait(1.2);
          P.anim.listen = 0;
          P.lookTarget = null;
        });
      }
      searched(id);
      P.look(0, 0);
    });

  place('flagstone', async (c) => {
    // onto the stone where the ten o'clock sun lands, a paw on it, and the paw comes up again: cold
    await c.go(-1.5, 10.2, { speed: 1.4 });
    await c.turn(FACE_CAM, 0.2, 1.2);
    close(c, { side: 0.45, dist: 2.3 });
    P.look(0, .44);
    await c.line(0, async () => {
      P.express('curious');
      await c.play('pat', { dur: 1.1 });
      P.express('worried');
      P.anim.footShake = 1;
      await c.wait(0.5);
      P.anim.footShake = 0;
      P.look(0, -.38);
      await c.wait(0.4);
      // (up at the sky, where the sun should be)
      await c.wait(0.6);
    });
  });

  place('bench', async (c) => {
    const B = L.bench;
    exempt(c, 'bench');
    await c.go(B.x + 1.05, B.z - 0.4, { speed: 1.5 });
    await c.turn(-PI / 2);
    await c.hop(B.x + 0.06, B.z - 0.45, 0.565, { dur: 0.75, arc: 0.4 });
    await c.turn(0.15, 0.2, 1.0);
    P.look(0, .22);
    close(c, { side: 0.75, dist: 2.2, h: 0.75 });
    await c.line(0, async () => {
      // along the seat with her nose down, where he lies from eleven until two
      P.express('curious');
      P.anim.dive = 0.7;
      await c.A(P.goTo(B.x + 0.06, B.z - 0.15, { ghost: true, speed: 0.6, tol: 0.05 }));
      P.anim.dive = 0;
      P.express('worried');
      await c.wait(0.4);
    });
    // and one of his hairs (tender.js payoffs.autumnHair): the first time only; she takes it with her
    const hair = AG().hair;
    if (hair.visible) {
      c.lines = [...c.lines, ...tenderStory.payoffs.autumnHair];
      P.lookAtPoint(hair.position.x, hair.position.z, .22);
      await c.line(c.lines.length - 1, async () => {
        P.express('curious');
        P.anim.dive = 0.9;
        await c.wait(1.2);
        hair.visible = false; // (she has it: it goes wherever she keeps things)
        P.anim.dive = 0;
        P.express('content');
        P.anim.slowBlink();
        await c.wait(0.8);
      });
    }
    P.lookTarget = null;
    await c.turn(PI / 2, 0.2, 1.2);
    await c.hop(B.x + 1.05, B.z - 0.25, null, { dur: 0.7, arc: 0.35 });
  });

  place('box', async (c) => {
    const D = L.summer.dayBox;
    exempt(c, 'dayboxL', 'dayboxRtop', 'dayboxRback', 'dayboxBack', 'dayboxTop', 'dayBoxFoot');
    // to the open side, and head and shoulders in: he isn't in it
    await c.go(D.x, D.z + 1.25, { speed: 1.4 });
    await c.turn(PI);
    close(c, { side: PI - 0.75, dist: 3.5, h: 1.15, snap: true }); // (from behind her shoulder as she looks in; she turns to it as she comes out)
    await c.line(0, async () => {
      P.express('curious');
      await c.A(P.goTo(D.x, D.z + 0.62, { ghost: true, speed: 0.7, tol: 0.04 }));
      P.anim.dive = 0.5;
      P.look(0.5, -0.1);
      await c.wait(0.7);
      P.look(-0.5, -0.1);
      await c.wait(0.7);
      P.anim.dive = 0;
      P.look(0, 0);
      P.express('worried');
      // (she backs out, still facing in, the way a cat comes out of a box)
      {
        const x0 = P.pos.x;
        const z0 = P.pos.z;
        await c.run(1.3, (u) => {
          const e = u * u * (3 - 2 * u);
          P.pos.x = x0 + (D.x + 0.1 - x0) * e;
          P.pos.z = z0 + (D.z + 1.45 - z0) * e;
        });
      }
      await c.turn(FACE_CAM, 0.06, 1.6);
      close(c, { side: 0.35, dist: 2.5, snap: true }); // (a cut to her face as she turns from the empty box)
      await c.wait(0.6);
    });
  });

  place('laundryBasket', async (c) => {
    const B = L.summer.laundryBasket;
    exempt(c, 'laundryBasket');
    c.noFade('basket'); // (the basket stays solid: the point is what is in it)
    // front paws up on the rim, chin over the washing; the dent where he was; a paw on it: cold
    await c.go(B.x - 0.02, B.z - 0.82, { speed: 1.4 });
    await c.turn(0);
    close(c, { side: 0.55, dist: 2.1, h: 1.15, heading: 0 });
    await c.line(0, async () => {
      P.mode = 'rim';
      P.express('curious');
      P.look(0, .42);
      await c.wait(1.1);
      await c.play('pat', { dur: 1.1 });
      P.express('worried');
      await c.wait(0.6);
      P.mode = 'stand';
      P.look(0, 0);
      await c.wait(0.8);
      // (down off the rim, and back from it, still facing it)
      {
        const z0 = P.pos.z;
        const x0 = P.pos.x;
        // (back and a little to the lawn side: behind her is the water butt)
        await c.run(1.0, (u) => {
          const e = u * u * (3 - 2 * u);
          P.pos.z = z0 + (B.z - 1.25 - z0) * e;
          P.pos.x = x0 + (B.x - 0.75 - x0) * e;
        });
      }
    });
  });

  place('greenhouse', async (c) => {
    const D = A.ghDoor;
    // to the open door; a step in, ears forward, looking into the dark: tomatoes, not being Phoebus
    await c.go(D.x + 0.1, D.z - 0.95, { speed: 1.4 });
    await c.turn(0);
    // (from beside the doorway, low: her face side-on at the door, and the dark inside of the glasshouse beyond her)
    cam.setShot({ pos: [D.x + 1.75, 0.85, D.z - 1.05], look: [D.x - 0.1, 0.7, D.z + 0.3], rate: 2.4, fit: [g.pip] });
    AG().ghDark.show(true);
    c.cleanup(() => {
      cam.easeIn = 0;
      AG().ghDark.show(false);
    });
    await c.line(0, async () => {
      P.express('curious');
      P.anim.listen = 1;
      await c.A(P.goTo(D.x + 0.1, D.z - 0.35, { ghost: true, speed: 0.6, tol: 0.05 }));
      P.lookAtPoint(D.x + 1.4, D.z + 1.6, 0.1);
      await c.wait(0.9);
      P.lookAtPoint(D.x - 1.3, D.z + 1.5, 0.05);
      await c.wait(0.9);
      P.anim.listen = 0;
      P.lookTarget = null;
      P.look(0, 0);
      P.express('worried');
      await c.A(P.goTo(D.x + 0.1, D.z - 0.95, { ghost: true, speed: 0.6, tol: 0.05 }));
      // and round, away from it: her face
      await c.turn(FACE_CAM - 0.4, 0.2, 1.4);
      close(c, { side: 0.35, dist: 2.3, h: 0.85 });
      await c.wait(0.8);
    });
  });

  place('compostHeap', async (c) => {
    const C = A.compost;
    exempt(c, 'compost');
    // she leans her whole side on it, eyes half shut: it is still warm
    await c.go(C.x + C.hw + 0.55, C.z, { speed: 1.4 });
    await c.turn(0);
    close(c, { side: 0.75, dist: 2.2, h: 0.95, heading: 0 });
    await c.line(0, async () => {
      P.express('content');
      P.anim.lean = -0.9;
      if (g.allot.steam && g.allot.steam.puff) g.allot.steam.puff();
      await c.wait(1.4);
      P.anim.slowBlink();
      await c.wait(0.9);
    });
    await c.line(1, async () => {
      P.anim.lean = 0;
      P.express('worried');
      P.look(0.9, 0.1);
      await c.wait(0.8);
      P.look(-0.6, 0.05);
      await c.wait(0.6);
      // (a step away from the heap: room to turn round)
      const x0 = P.pos.x;
      await c.run(0.6, (u) => (P.pos.x = x0 + 0.45 * u * u * (3 - 2 * u)));
    });
  });

  place('henRun', async (c) => {
    const H = A.henRun;
    const Rt = AU.roost;
    // she sits outside the wire and looks along the row; one head comes out to look at her, and goes back
    // (round the corner of the wire by the nav grid, and only the last step straight)
    await c.A(P.goTo(H.x + 0.3, H.z - H.hd - 1.35, { speed: 2.2, tol: 0.2 }));
    await c.go(H.x + 0.3, H.z - H.hd - 0.9, { speed: 1.4 });
    await c.turn(0);
    c.cleanup(() => (cam.easeIn = 0));
    P.lookAtPoint(Rt.x, Rt.z, 0.0);
    await c.line(0, async () => {
      await c.settle('sit', 0, 'curious');
      // what she sees: low at the wire beside her, the row of them along the perch, heads tucked in (an insert: her ear at the edge)
      cam.insert = true;
      c.cleanup(() => (cam.insert = false));
      cam.setShot({ pos: [P.pos.x - 1.05, 0.72, H.z - H.hd - 0.45], look: [Rt.x + 0.1, Rt.y + 0.08, Rt.z], rate: 9, snap: true });
      await c.wait(1.0);
      g.allot.hens.watch(P.pos.x, P.pos.z, 1.6);
      await c.wait(1.9);
      // and her, through the wire from inside the run: her face, and the hens' row behind the camera
      cam.insert = false;
      cam.insertHold = g.time + 0.12; // (the frame of the cut)
      cam.setShot({ pos: [P.pos.x + 0.35, 0.95, H.z - H.hd + 0.62], look: [P.pos.x, 0.82 * k(), P.pos.z + 0.35], rate: 9, snap: true, fit: [g.pip] });
      await c.wait(0.7);
      P.anim.slowBlink();
      P.express('content');
      await c.wait(1.2);
    });
    await c.stand();
    {
      // (back from the wire: room to turn round)
      const z0 = P.pos.z;
      await c.run(0.6, (u) => (P.pos.z = z0 - 0.4 * u * u * (3 - 2 * u)));
    }
  });

  place('scarecrow', async (c) => {
    const Sc = A.scarecrow;
    exempt(c, 'scarecrow');
    // from the near side, looking up at him; then past him, low and not running
    const from = { x: Sc.x - 1.05, z: Sc.z - 1.35 }; // (not so near the hen run's wire that turning round brushes it)
    const to = { x: Sc.x + 1.45, z: Sc.z - 0.95 };
    await c.go(from.x, from.z, { speed: 1.4 });
    await c.turn({ x: Sc.x, z: Sc.z });
    // (low, behind her, looking up past her at him: he is bigger in the dark)
    cam.setShot({ pos: [from.x - 0.9, 0.55, from.z - 1.5], look: [Sc.x - 0.2, 1.25, Sc.z], rate: 2.4, fit: [g.pip], snap: true });
    c.cleanup(() => (cam.easeIn = 0));
    P.lookAtPoint(Sc.x, Sc.z, -.65);
    await c.line(0, async () => {
      P.express('worried');
      P.anim.listen = 1;
      await c.wait(1.2);
    });
    await c.line(1, async () => {
      // (no feet: she looks at where his feet would be; round to her face)
      close(c, { side: 0.9, dist: 2.3, h: 0.7, lookDy: 0.0 });
      P.lookAtPoint(Sc.x, Sc.z, .33);
      P.express('curious');
      await c.wait(1.2);
    });
    await c.line(2, async () => {
      // (ahead of her, low, looking back along the way she goes: her face all the way past him, him beside her)
      {
        const dx = to.x - from.x;
        const dz = to.z - from.z;
        const l = Math.hypot(dx, dz) || 1;
        const ux = dx / l;
        const uz = dz / l;
        cam.setShot({ pos: [to.x + ux * 2.3 + uz * 0.6, 0.95, to.z + uz * 2.3 - ux * 0.6], look: [(from.x + to.x) / 2 + ux * 0.5, 0.65, (from.z + to.z) / 2 + uz * 0.5], rate: 2.4, fit: [g.pip] });
      }
      P.anim.listen = 0;
      P.express('worried');
      P.anim.dive = 0.35;
      P.lookTarget = null;
      P.look(-0.8, -.39); // (an eye on him all the way)
      await c.A(P.goTo(to.x, to.z, { ghost: true, speed: 1.05, tol: 0.06 }));
      P.anim.dive = 0;
      P.look(0, 0);
      // and a quick little skip at the end, which does not count
      await c.play('hop', { dur: 0.45 });
      P.express('proud');
      await c.wait(0.3);
    });
    moment('pastTheScarecrow');
  });

  place('catmintPatch', async (c) => {
    const C = A.catmint;
    // into the brown patch, a long sniff, a second one, and a wait for something that does not arrive
    await c.go(C.x + 0.15, C.z - 0.35, { speed: 1.3 });
    await c.turn(FACE_CAM, 0.2, 1.2);
    close(c, { side: 0.45, dist: 2.2, h: 0.85 });
    await c.line(0, async () => {
      P.express('curious');
      P.anim.dive = 1;
      await c.wait(1.2);
      P.anim.dive = 0;
      await c.wait(0.4);
      P.anim.dive = 1;
      await c.wait(1.0);
      P.anim.dive = 0;
      P.express('stunned');
      await c.wait(1.0);
      P.express('worried');
      await c.settle('sit', null, 'worried');
      await c.wait(0.5);
    });
    await c.stand();
  });

  void [active, cam, hAt];
  return S;
}
