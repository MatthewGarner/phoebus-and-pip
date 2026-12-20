import * as THREE from 'three';
import { LAYOUT as L } from '../world/layout.js';
import { SOLIDS } from './volumes.js';
import { state } from './state.js';
import { foundMoment } from './register.js';
import { snd } from './sound.js';
import { active } from '../chapters/active.js';
import * as tenderStory from '../story/tender.js';
import { settleContact } from './volumes.js';

const PI = Math.PI;
const FACE_CAM = PI - 0.3;
const sm = (u) => u * u * (3 - 2 * u);
const lerp = (a, b, t) => a + (b - a) * t;

/**
 * Summer's staged verb scenes (the garden and the allotments). Each is a small piece of physical comedy: the text and the action start and
 * end together. `env` is what scripts.js has to hand; `def(id, verb, fn)` registers a scene. Scenes the story data has no verb for fall
 * through to the defaults (which look at the thing, or play the chapter's `fallback`).
 */
export function addSummerScripts(env) {
  const { def, g, P, pip, props, world, cam, pipWatch, REACH } = env;
  const sfx = (n, o) => snd.sfx(n, o);
  const A = L.allot;
  const S = L.summer;
  const toward = (ax, az, bx, bz) => Math.atan2(bx - ax, bz - az);
  const exempt = (c, ...ids) => {
    for (const id of ids) SOLIDS.exempt.add(id);
  };

  /** walk up to `at` (a point `standR` from it, on the camera side if it can) and face it; Pip comes to watch */
  const approach = async (c, at, standR, { watch = true, look = null, dist = 1.6 } = {}) => {
    const base = c.standOff(at.x, at.z, standR);
    await c.go(base.x, base.z, { speed: 1.6 });
    await c.turn({ x: at.x, z: at.z });
    if (watch) pipWatch(c, at.x, at.z, { dist, look: look || { x: at.x, z: at.z, pitch: -0.1 } });
    return base;
  };
  /** the way down: a hop back to where he started, facing the thing */
  const dismount = async (c, base, at, o = {}) => {
    await c.stand();
    await c.hop(base.x, base.z, null, { dur: 0.75, arc: 0.45, face: toward(at.x, at.z, base.x, base.z), ...o });
  };

  // =========================================================================================== the garden
  // ---- the laundry basket: in, three turns, down until only the ears show; the human shouts from indoors
  def('laundryBasket', 'sit', async (c) => {
    const B = S.laundryBasket;
    exempt(c, 'laundryBasket');
    c.noFade('basket');
    const base = await approach(c, B, 1.3, { look: { x: B.x, z: B.z, pitch: 0 } });
    await c.line(0, async () => {
      await c.hop(B.x, B.z, 0.6, { dur: 0.8, arc: 0.55, face: FACE_CAM });
      P.mode = 'sit';
      P.express('content');
      // (his tail goes down inside the basket with him, not out over the rim toward the washing line)
      P.anim.tailLay = { yaws: [PI, PI, PI, PI, PI, PI], pitches: [-0.8, -1.1, -1.3, -1.3, -1.3, -1.3] };
      c.cleanup(() => (P.anim.tailLay = null));
      // three turns, settling a little lower each time
      const h0 = P.heading;
      P.collide = false;
      await c.run(2.7, (u) => {
        P.heading = h0 + sm(u) * PI * 6;
        P.faceTarget = P.heading;
        P.supportY = lerp(0.6, 0.12, sm(u));
        if (u > 0.55) P.mode = 'lie';
      });
      P.heading = ((P.heading % (PI * 2)) + PI * 2) % (PI * 2);
      await c.turn(PI - 0.9); // (three-quarters to the camera: facing it square would put his tail through the washing line behind the basket)
      sfx('sit', { volume: 0.5 });
      g.fx.burst(B.x, 0.7, B.z, 5, { speed: 0.5, size: 0.04, up: 0.8 });
      P.express('proud');
      await c.enter();
      await c.wait(0.4);
    });
    // the human, from indoors
    await c.line(1, async () => {
      P.anim.slowBlink();
      await c.wait(0.9);
    });
    await c.line(2, async () => {
      P.look(0.3, 0);
      await c.wait(0.7);
    });
    P.look(0, 0);
    await c.rest(3);
    // out again, with a little of the laundry's warmth and a good deal of hair
    P.mode = 'sit';
    await c.wait(0.4);
    await c.hop(base.x, base.z, null, { dur: 0.8, arc: 0.55, face: toward(B.x, B.z, base.x, base.z) });
    g.fx.burst(B.x, 0.7, B.z, 4, { speed: 0.5, size: 0.04, up: 0.8 });
  });

  // ---- the sun lounger: sits exactly on the open book; knock pushes the sunglasses, then the pen, then (after some thought) the hat
  const loungerThings = () => g.summerGarden.lounger.things;
  def('sunLounger', 'sit', async (c) => {
    const Lg = S.lounger;
    const book = loungerThings().book;
    exempt(c, 'sunLounger');
    c.noFade('lounger');
    const bx = book.position.x;
    const bz = book.position.z;
    const base = await approach(c, { x: bx, z: bz }, 1.5, { look: { x: bx, z: bz, pitch: -0.1 } });
    await c.line(0, async () => {
      await c.hop(bx, bz, 0.5, { dur: 0.85, arc: 0.55, face: FACE_CAM });
      P.mode = 'sit';
      // the book takes his weight: the pages flatten a little
      await c.run(0.5, (u) => (book.scale.y = 1 - 0.25 * sm(u)));
      sfx('sit', { volume: 0.5 });
      P.express('proud');
      await c.enter();
      // he looks into the middle distance
      P.look(0.9, 0.05);
      await c.wait(1.0);
      P.anim.slowBlink();
      await c.wait(1.3);
    });
    await c.rest(1);
    P.look(0, 0);
    await c.stand();
    await c.run(0.3, (u) => (book.scale.y = 0.75 + 0.25 * sm(u)));
    await c.hop(base.x, base.z, null, { dur: 0.8, arc: 0.45, face: toward(bx, bz, base.x, base.z) });
    void Lg;
  });
  /** a thing slides off the cushion, tips over the edge, and lands on the grass (with a small bounce) */
  const pushOff = async (c, grp, dir, { restY = 0.02, spin = 2.5, dur = 0.55 } = {}) => {
    const x0 = grp.position.x;
    const z0 = grp.position.z;
    const y0 = grp.position.y;
    const edgeZ = S.lounger.z + dir.z * (S.lounger.hd + 0.06);
    // across the cushion
    await c.run(0.3, (u) => {
      grp.position.z = lerp(z0, edgeZ, sm(u));
      grp.position.x = lerp(x0, x0 + dir.x * 0.1, sm(u));
    });
    const gx = grp.position.x + dir.x * 0.35;
    const gz = edgeZ + dir.z * 0.4;
    const r0 = grp.rotation.x;
    sfx('tap', { volume: 0.5 });
    await c.run(dur, (u) => {
      grp.position.x = lerp(x0 + dir.x * 0.1, gx, u);
      grp.position.z = lerp(edgeZ, gz, u);
      grp.position.y = lerp(y0, restY, u * u) + (u < 1 ? 0 : 0);
      grp.rotation.x = r0 + dir.z * spin * u;
    });
    grp.rotation.x = r0;
    grp.rotation.z = 0;
    grp.position.y = restY;
    sfx('thud', { volume: 0.35, pitch: 1.6 });
    await c.run(0.18, (u) => (grp.position.y = restY + Math.sin(u * PI) * 0.05));
    grp.position.y = restY;
  };
  def('sunLounger', 'knock', async (c) => {
    const th = loungerThings();
    const Lg = S.lounger;
    exempt(c, 'sunLounger');
    // he stands on the far (house) side so everything goes over the near edge, toward the camera
    const side = -1;
    const stand = { x: Lg.x + 0.1, z: Lg.z + side * 1.0 };
    const left = ['sunglasses', 'pen', 'hat'].filter((k) => th[k].position.y > 0.3);
    await c.go(stand.x, stand.z, { speed: 1.6 });
    await c.turn(0); // facing the camera side of the lounger? (he faces +z, toward the camera)
    if (!left.length) {
      // all gone already: he looks innocent about it
      P.lookAtPoint(th.hat.position.x, th.hat.position.z, 0.1);
      await c.line(0, async () => {
        await c.wait(0.8);
        P.anim.slowBlink();
        await c.wait(0.9);
      });
      await c.rest(1);
      P.look(0, 0);
      return;
    }
    pipWatch(c, Lg.x, Lg.z, { dist: 2.0, look: { x: Lg.x, z: Lg.z, pitch: -0.1 }, side: -1 });
    await c.line(0, async () => {
      const order = ['sunglasses', 'pen', 'hat'];
      for (let i = 0; i < order.length; i++) {
        const grp = th[order[i]];
        if (grp.position.y < 0.3) continue;
        // the paw goes out to it
        await c.go(grp.position.x, Lg.z - 0.95, { speed: 1.2, face: 0 });
        P.lookAtPoint(grp.position.x, grp.position.z, -0.1);
        if (i === 2) {
          // the hat: he thinks about it first
          await c.wait(0.4);
          P.anim.slowBlink();
          P.look(0.6, 0.1);
          await c.wait(0.9);
          P.lookAtPoint(grp.position.x, grp.position.z, -0.1);
        }
        await c.swipe(
          async () => {
            await pushOff(c, grp, { x: i === 1 ? -0.3 : 0.25, z: 1 }, { restY: order[i] === 'hat' ? 0.035 : 0.02, spin: order[i] === 'pen' ? 3.2 : 1.6 });
          },
          { dur: 1.1, hit: 0.5, variant: 'bat' }
        );
        P.express(i === 2 ? 'proud' : 'content');
        await c.wait(0.25);
      }
      P.look(0, 0);
    });
    await c.rest(1);
  });

  // ---- the paddling pool: the rim folds under him and he goes in up to the elbows; (song) the duck drifts round to face the singer
  def('paddlingPool', 'sit', async (c) => {
    const Pl = S.pool;
    const pool = g.summerGarden.pool;
    exempt(c, 'paddlingPool');
    c.noFade('pool');
    // the far rim (from the garden), so he faces the camera over the water
    const rimR = Pl.rv - 0.12;
    const at = { x: Pl.x, z: Pl.z + rimR };
    const base = { x: Pl.x + 0.1, z: Pl.z + rimR + 1.15 };
    await c.go(base.x, base.z, { speed: 1.6 });
    await c.turn(PI);
    pipWatch(c, Pl.x, Pl.z, { dist: 2.4, look: { x: Pl.x, z: Pl.z, pitch: -0.1 } });
    const ring = pool.group.children[0];
    await c.line(0, async () => {
      await c.hop(at.x, at.z, 0.48, { dur: 0.8, arc: 0.5, face: FACE_CAM });
      P.mode = 'sit';
      P.express('content');
      await c.wait(0.45);
      // the rim folds: the whole pool dips under his weight, he goes in, the water slops
      sfx('splash', { volume: 0.8 });
      P.express('startled');
      c.bg(c.play('hop', { dur: 0.4 }));
      await c.run(0.55, (u) => {
        const e = sm(u);
        P.supportY = lerp(0.48, 0.07, e);
        P.pos.z = lerp(at.z, Pl.z + rimR - 0.55, e);
        ring.scale.y = 1 - 0.55 * e;
        pool.water.scale.setScalar(1 + 0.05 * Math.sin(u * PI));
      });
      P.supportY = 0.07;
      for (let k = 0; k < 14; k++) {
        const a = (k / 14) * PI * 2;
        props.droplets && props.droplets.emit(P.pos.x, 0.3, P.pos.z, Math.cos(a) * 1.4, 1.8 + (k % 3) * 0.4, Math.sin(a) * 1.4, 0.8, 0.05);
      }
      g.fx.burst(P.pos.x, 0.35, P.pos.z, 12, { speed: 1.5, size: 0.05, up: 1.6 });
      await c.run(0.8, (u) => (pool.water.scale.setScalar(1 + 0.05 * Math.sin(u * PI * 3) * (1 - u))));
      P.express('stunned');
      await c.enter();
      foundMoment(g, 'pool');
      await c.wait(0.4);
    });
    // 'Was that the foot thing again?': he looks at his feet, standing in the water
    await c.line(1, async () => {
      P.look(0, -0.7);
      await c.wait(0.5);
      P.anim.footShake = 1;
      await c.wait(0.9);
    });
    await c.line(2, async () => {
      P.look(0.5, 0);
      P.anim.footShake = 0;
      P.express('proud');
      await c.wait(0.6);
    });
    P.look(0, 0);
    // out the near side, and the pool springs back
    await c.stand();
    await c.hop(Pl.x - 0.2, Pl.z - rimR - 1.0, null, { dur: 0.85, arc: 0.55, face: PI + 3.1 });
    await c.run(0.5, (u) => (ring.scale.y = 0.45 + 0.55 * sm(u)));
    ring.scale.y = 1;
    P.anim.footShake = 0;
  });

  // the duck drifts round to face whoever sings (or meows) near the pool
  const duckAt = (c, verb) => {
    const duck = g.summerGarden.pool.duck;
    const Pl = S.pool;
    const dx = P.pos.x - Pl.x;
    const dz = P.pos.z - Pl.z;
    const yaw = Math.atan2(dx, dz);
    g.summerGarden.pool.duckAim = { yaw, until: g.time + 5 };
    void duck;
    void verb;
  };
  def('paddlingPool', 'song', async (c) => {
    const Pl = S.pool;
    const base = c.standOff(Pl.x, Pl.z, 2.35);
    await c.go(base.x, base.z, { speed: 1.6 });
    await c.turn({ x: Pl.x, z: Pl.z });
    pipWatch(c, Pl.x, Pl.z, { dist: 2.0, look: { x: Pl.x, z: Pl.z, pitch: 0 }, side: -1 });
    await c.line(0, async () => {
      duckAt(c, 'song');
      const pl = P.play('song', { dur: 2.9 });
      sfx('dinnerSong');
      for (const [t0, sz] of [[0.85, 0.5], [1.5, 0.62], [2.2, 0.7]]) c.wait(t0).then(() => c.puff(P, sz, { x: Pl.x - P.pos.x, z: Pl.z - P.pos.z })).catch(() => {});
      c.wait(1.0).then(() => g.birds.birds.forEach((b) => b.scare && b.scare(P))).catch(() => {});
      await c.A(pl);
      await c.wait(1.2); // (the duck is still coming round)
    });
    await c.rest(1);
  });
  def('paddlingPool', 'meow', async (c) => {
    const Pl = S.pool;
    const base = c.standOff(Pl.x, Pl.z, 2.35);
    await c.go(base.x, base.z, { speed: 1.6 });
    await c.turn({ x: Pl.x, z: Pl.z });
    await c.line(0, async () => {
      duckAt(c, 'meow');
      await c.meow('long', 1, 0.42, { x: Pl.x - P.pos.x, z: Pl.z - P.pos.z });
      await c.wait(0.8);
    });
    await c.rest(1);
  });
  def('paddlingPool', 'knock', async (c) => {
    // he pats the water; it wobbles all the way across and comes back; he is deeply suspicious
    const Pl = S.pool;
    const pool = g.summerGarden.pool;
    const rimR = Pl.rv - 0.12;
    exempt(c, 'paddlingPool');
    const base = c.standOff(Pl.x, Pl.z, rimR + 0.62);
    await c.go(base.x, base.z, { speed: 1.5 });
    await c.turn({ x: Pl.x, z: Pl.z });
    await c.line(0, async () => {
      P.lookAtPoint(Pl.x, Pl.z, -0.5);
      await c.swipe(
        async () => {
          sfx('splash', { volume: 0.35, pitch: 1.5 });
          g.fx.burst(Pl.x + (P.pos.x - Pl.x) * 0.8, 0.3, Pl.z + (P.pos.z - Pl.z) * 0.8, 5, { speed: 0.7, size: 0.04, up: 1.2 });
          // the ripple crosses and returns
          c.bg(c.run(2.4, (u) => pool.water.scale.setScalar(1 + 0.035 * Math.sin(u * PI * 4) * (1 - u))));
        },
        { dur: 1.2, hit: 0.5 }
      );
      P.anim.slowBlink();
      P.look(0.8, -0.2);
      await c.wait(1.6);
      P.look(0, 0);
    });
    await c.rest(1);
  });

  // ---- the lawnmower, the Roarer: lightly, ready to leave
  def('lawnmower', 'sit', async (c) => {
    const M = S.mower;
    exempt(c, 'lawnmower');
    c.noFade('mower');
    const base = await approach(c, M, 1.7, { look: { x: M.x, z: M.z, pitch: 0 } });
    await c.line(0, async () => {
      // the engine cap is the highest flat bit
      await c.hop(M.x, M.z - 0.12, 0.585, { dur: 0.7, arc: 0.45, face: FACE_CAM });
      P.mode = 'sit';
      P.express('worried');
      await c.enter();
      // ready to leave: ears flat, one eye on the pull-cord
      P.look(0.3, 0.1);
      await c.wait(0.9);
      P.anim.slowBlink();
      await c.wait(0.8);
    });
    await c.rest(1);
    P.look(0, 0);
    await c.stand();
    await c.hop(base.x, base.z, null, { dur: 0.7, arc: 0.45, face: toward(M.x, M.z, base.x, base.z) });
  });
  def('lawnmower', 'meow', async (c) => {
    // 'I'm not meowing at that. It might answer.' He starts to, and thinks better of it
    const M = S.mower;
    const base = c.standOff(M.x, M.z, 2.0);
    await c.go(base.x, base.z, { speed: 1.5 });
    await c.turn({ x: M.x, z: M.z });
    await c.line(0, async () => {
      P.lookAtPoint(M.x, M.z, 0.2);
      await c.wait(0.5);
      c.bg(c.play('meow', { variant: 'short', dur: 0.5 }));
      await c.wait(0.18);
      P.express('startled');
      await c.wait(0.5);
      P.look(0.8, 0);
      P.anim.slowBlink();
      await c.wait(0.6);
    });
    await c.rest(1);
    P.look(0, 0);
  });

  // =========================================================================================== the allotments
  // ---- a cabbage: it squeaks (twice)
  def('cabbage', 'sit', async (c) => {
    const at = { x: c.hx, z: c.hz };
    exempt(c, 'cabbageRow0', 'cabbageRow1', 'cabbageRow2');
    const base = await approach(c, at, 1.3, { dist: 1.8, look: { x: at.x, z: at.z, pitch: -0.2 } });
    // (his tail hangs down the side of the cabbage toward the middle of the allotments, away from the fence and the hedge)
    const ty = at.x < 0 ? PI / 2 : -PI / 2;
    c.cleanup(() => (P.anim.tailLay = null));
    await c.line(0, async () => {
      await c.hop(at.x, at.z, 0.33, { dur: 0.7, arc: 0.4, face: FACE_CAM });
      P.anim.tailLay = { yaws: [ty, ty, ty, ty, ty, ty], pitches: [-0.6, -0.9, -1.1, -1.2, -1.2, -1.2] };
      P.mode = 'sit';
      sfx('squeak', { volume: 0.7, pitch: 0.9 });
      P.express('startled');
      await c.wait(0.75);
      // he shifts; it squeaks again
      const h = P.heading;
      await c.run(0.5, (u) => {
        P.pos.x = at.x + Math.sin(u * PI) * 0.06;
        P.heading = h + Math.sin(u * PI) * 0.35;
        P.faceTarget = P.heading;
      });
      sfx('squeak', { volume: 0.8, pitch: 1.15 });
      P.look(0, -0.8);
      await c.wait(0.8);
      P.express('curious');
      await c.enter();
      await c.wait(0.5);
    });
    await c.rest(1);
    P.look(0, 0);
    await dismount(c, base, at);
  });
  def('cabbage', 'knock', async (c) => {
    const at = { x: c.hx, z: c.hz };
    exempt(c, 'cabbageRow0', 'cabbageRow1', 'cabbageRow2');
    await c.closeTo(at.x, at.z, 0.95);
    await c.line(0, async () => {
      P.lookAtPoint(at.x, at.z, -0.4);
      await c.swipe(async () => sfx('squeak', { volume: 0.5, pitch: 0.8 }), { dur: 1.3, hit: 0.5 });
      await c.wait(0.4);
      P.anim.slowBlink();
      P.look(0.6, 0.15);
      await c.wait(0.7);
    });
    P.look(0, 0);
    await c.rest(1);
  });
  def('cabbage', 'kick', async (c) => {
    // both arms round it, a flurry, one leaf comes off and is held up like a trophy
    const at = { x: c.hx, z: c.hz };
    // (far enough back that the dive into it brings his face to the leaves, not into the row)
    await c.closeTo(at.x, at.z, 1.08);
    // (she watches from a little way off: on his back, kicking, he takes up more room than a cat standing)
    pipWatch(c, at.x, at.z, { dist: 1.8, look: { x: P.pos.x, z: P.pos.z, pitch: 0 } });
    await c.line(0, async () => {
      P.anim.dive = 1;
      await c.wait(0.45);
      P.anim.dive = 0;
      const k = P.play('kick', { variant: 'short', dur: 3.2 });
      for (const t0 of [0.9, 1.7, 2.4]) c.wait(t0).then(() => sfx('squeak', { volume: 0.6, pitch: 1.0 + t0 * 0.1 })).catch(() => {});
      await c.A(k);
      g.fx.burst(at.x, 0.3, at.z, 5, { speed: 0.9, size: 0.045, up: 1.4 });
      P.express('proud');
      P.look(0.9, 0.3);
      await c.wait(1.0);
    });
    P.look(0, 0);
    await c.rest(1);
  });

  // ---- the enormous marrow: lies along it like a leopard on a branch
  def('marrow', 'sit', async (c) => {
    const M = A.marrow;
    exempt(c, 'marrow');
    c.noFade('marrow');
    const base = await approach(c, M, 1.7, { look: { x: M.x, z: M.z, pitch: -0.1 } });
    await c.line(0, async () => {
      await c.hop(M.x, M.z, 0.5, { dur: 0.8, arc: 0.5, face: PI / 2 });
      P.mode = 'lie';
      sfx('sit', { volume: 0.5 });
      P.express('content');
      await c.enter();
      // the marrow rolls a very little, and he does not mind
      await c.run(1.2, (u) => (P.tiltX = Math.sin(u * PI * 2) * 0.05));
      P.tiltX = 0;
      P.anim.slowBlink();
      await c.wait(1.2);
    });
    await c.rest(1);
    P.mode = 'sit';
    await c.wait(0.4);
    await dismount(c, base, M);
  });
  def('marrow', 'knock', async (c) => {
    // he leans on it; it rolls over, slowly, onto a smaller marrow
    const M = A.marrow;
    exempt(c, 'marrow');
    await c.closeTo(M.x, M.z, 1.45);
    await c.line(0, async () => {
      await c.swipe(
        async () => {
          sfx('thud', { volume: 0.4, pitch: 0.7 });
          g.fx.burst(M.x + 0.2, 0.35, M.z, 6, { speed: 0.9, size: 0.04, up: 1.0 });
        },
        { dur: 1.4, hit: 0.5, variant: 'bat' }
      );
      await c.wait(0.3);
    });
    await c.line(1, async () => {
      P.look(0.7, 0);
      P.anim.slowBlink();
      await c.wait(0.9);
    });
    P.look(0, 0);
  });

  // ---- the compost heap: sits on top; steam rises round him
  def('compostHeap', 'sit', async (c) => {
    const C = A.compost;
    exempt(c, 'compost');
    c.noFade('compost');
    const base = await approach(c, C, 1.75, { look: { x: C.x, z: C.z, pitch: 0 } });
    const steam = g.allot.steam;
    await c.line(0, async () => {
      await c.hop(C.x, C.z + 0.1, 0.97, { dur: 0.85, arc: 0.6, face: FACE_CAM });
      P.mode = 'sit';
      sfx('sit', { volume: 0.4, pitch: 0.7 });
      // a puff of steam as he settles; then it rises round him, and he closes his eyes like a small volcano god
      c.run(1.5, (u) => (steam.level = 0.5 + 0.7 * sm(u))).catch(() => {});
      P.express('content');
      await c.enter();
      P.look(0, 0.05);
      await c.wait(0.9);
      P.anim.slowBlink();
      P.express('sleepy');
      await c.wait(1.8);
    });
    await c.rest(1);
    // Pip wants to know just how far the warmth goes
    if (foundMoment(g, 'volcano')) {
      c.lines = active.play.moments.volcano.lines;
      pip.faceToward(P.pos.x, P.pos.z);
      await c.line(0, async () => {
        pip.express('curious');
        pip.lookAtPoint(C.x, C.z, 0.2);
        await c.wait(0.5);
      });
      await c.line(1, async () => {
        P.anim.slowBlink();
        await c.wait(0.4);
      });
      await c.rest(2);
      pip.look(0, 0);
    }
    c.cleanup(() => (steam.level = 0.5));
    P.express('content');
    await c.run(0.8, (u) => (steam.level = 1.2 - 0.7 * u));
    await dismount(c, base, C);
  });

  // ---- the scarecrow: climbs it and sits on its hat
  def('scarecrow', 'sit', async (c) => {
    const Sc = A.scarecrow;
    exempt(c, 'scarecrow');
    c.noFade('scarecrow');
    const base = await approach(c, Sc, 1.7, { look: { x: Sc.x, z: Sc.z, pitch: 0.5 } });
    const hat = g.allot.features.scarecrowHat;
    await c.line(0, async () => {
      // up the post: a scrabbling climb, the whole thing wobbling, and a last scramble onto the hat
      const jump = c.hop(Sc.x, Sc.z, 2.46, { dur: 1.5, arc: 1.0, face: FACE_CAM });
      c.run(1.5, (u) => (hat.rotation.z = -0.14 + Math.sin(u * PI * 3) * 0.1 * u)).catch(() => {});
      await jump;
      P.mode = 'sit';
      sfx('sit', { volume: 0.4 });
      await c.run(0.8, (u) => (hat.rotation.z = -0.14 + Math.sin(u * PI * 3) * 0.07 * (1 - u)));
      hat.rotation.z = -0.14;
      P.express('proud');
      await c.enter();
      // the scarecrow now has a cat for a head
      P.look(0.8, 0.1);
      await c.wait(1.2);
      P.anim.slowBlink();
      await c.wait(0.8);
    });
    await c.rest(1);
    P.look(0, 0);
    await c.stand();
    await c.hop(base.x, base.z, null, { dur: 1.1, arc: 0.7, face: toward(Sc.x, Sc.z, base.x, base.z) });
  });
  def('scarecrow', 'knock', async (c) => {
    // he pats the scarecrow's glove; it swings; he pats it again; they shake hands for some time
    const Sc = A.scarecrow;
    exempt(c, 'scarecrow');
    await c.closeTo(Sc.x + 0.55, Sc.z, 0.9);
    await c.line(0, async () => {
      for (let k = 0; k < 3; k++) {
        P.lookAtPoint(Sc.x + 0.55, Sc.z, 0.6);
        await c.swipe(async () => sfx('tap', { volume: 0.4, pitch: 0.9 }), { dur: 0.9, hit: 0.5, variant: 'bat' });
        await c.wait(0.25);
      }
      P.look(0, 0);
      P.anim.slowBlink();
      await c.wait(0.4);
    });
    await c.rest(1);
  });

  // ---- the deckchair: turns once, twice, half of a third; it closes on him like a book
  def('deckchair', 'sit', async (c) => {
    const D = A.deckchair;
    const chair = g.allot.features.deckchair;
    exempt(c, 'deckchair');
    c.noFade('deckchair');
    const base = await approach(c, D, 1.5, { look: { x: D.x, z: D.z, pitch: -0.1 } });
    await c.line(0, async () => {
      await c.hop(D.x, D.z, 0.46, { dur: 0.75, arc: 0.45, face: FACE_CAM });
      P.mode = 'sit';
      sfx('sit', { volume: 0.4 });
      // once, twice, half of a third
      const h0 = P.heading;
      P.collide = false;
      await c.run(2.8, (u) => {
        P.heading = h0 + sm(u) * PI * 5;
        P.faceTarget = P.heading;
        chair.rotation.z = Math.sin(u * PI * 5) * 0.03 * u;
      });
      P.express('startled');
      sfx('thud', { volume: 0.5, pitch: 0.8 });
      // it closes, gently, like a book: the sling folds up round him
      await c.run(1.2, (u) => {
        const e = sm(u);
        chair.scale.set(1, 1 - 0.55 * e, 1 - 0.3 * e);
        chair.rotation.x = -0.35 * e;
        P.supportY = lerp(0.46, 0.2, e);
        P.tiltX = 0.4 * e;
      });
      P.express('content');
      await c.enter();
      await c.wait(0.4);
    });
    await c.line(1, async () => {
      P.look(0.4, 0);
      P.anim.slowBlink();
      await c.wait(1.0);
    });
    P.look(0, 0);
    // out again, and it opens behind him
    await c.run(0.6, (u) => {
      const e = 1 - sm(u);
      chair.scale.set(1, 1 - 0.55 * e, 1 - 0.3 * e);
      chair.rotation.x = -0.35 * e;
      P.supportY = lerp(0.46, 0.2, e);
      P.tiltX = 0.4 * e;
    });
    P.tiltX = 0;
    chair.scale.set(1, 1, 1);
    chair.rotation.set(0, chair.rotation.y, 0);
    await c.hop(base.x, base.z, null, { dur: 0.75, arc: 0.45, face: toward(D.x, D.z, base.x, base.z) });
  });

  // ---- the greenhouse: knock the pots (dominoes); sit in the seed tray; song makes the glass sing
  def('greenhouse', 'knock', async (c) => {
    const gh = g.allot.gh;
    const Gx = A.greenhouse;
    exempt(c, 'ghShelf');
    // in through the door and across to the shelf on the west wall
    const stand = { x: Gx.x - Gx.hw + 0.95, z: Gx.z - 0.1 - 0.9 };
    await c.go(Gx.x, Gx.z - Gx.hd - 0.6, { speed: 1.6 });
    await c.go(stand.x, stand.z, { speed: 1.5 });
    await c.turn(-PI / 2);
    // (the shelf is against the west wall, at the edge of what the walking camera can reach: a held shot from the door, across the greenhouse, takes in the cat, the whole shelf and the pots going over)
    cam.setShot({ pos: [-2.3, 2.1, 22.4], look: [-5.4, 0.75, 24.3], rate: 2.2 });
    pipWatch(c, Gx.x, Gx.z, { dist: 1.2, look: { x: gh.pots[0].home.x, z: gh.pots[0].home.z, pitch: 0.2 } });
    await c.line(0, async () => {
      P.lookAtPoint(gh.pots[0].home.x, gh.pots[0].home.z, 0.35);
      await c.wait(0.6);
      // one flowerpot nudged off the shelf; it lands in another, which tips into a third... one at a time
      await c.swipe(async () => undefined, { dur: 1.3, hit: 0.6, variant: 'bat' });
      for (let i = 0; i < gh.pots.length; i++) {
        const p = gh.pots[i];
        if (p.fallen) continue;
        p.fallen = true;
        const h0 = p.home;
        const tipDir = i === 0 ? 0 : 1;
        c.bg(
          c.run(0.55, (u) => {
            p.mesh.rotation.x = -tipDir * 1.2 * sm(u) + (i === 0 ? 0.7 * sm(u) : 0);
            p.mesh.position.z = h0.z + 0.04 * u;
            p.mesh.position.y = h0.y - 0.02 * u;
          }).then(() => {
            sfx('bong', { volume: 0.35, pitch: 1.0 + i * 0.07 });
            p.mesh.rotation.x = 1.45;
            p.mesh.position.y = 1.075 - 0.02;
          })
        );
        await c.wait(0.36);
        P.look(0.25, 0.3 - i * 0.03);
      }
      await c.wait(1.0);
      foundMoment(g, 'dominoes');
      P.look(0, 0);
      P.express('content');
      P.anim.slowBlink();
      await c.wait(0.8);
    });
    await c.rest(1);
    // (the pots stand up again a little later, so the next knock has something to do)
    c.cleanup(() => {
      for (const p of gh.pots) {
        p.fallen = false;
        p.mesh.position.set(p.home.x, p.home.y, p.home.z);
        p.mesh.rotation.set(0, 0, 0);
      }
    });
  });
  def('greenhouse', 'sit', async (c) => {
    const gh = g.allot.gh;
    const T = gh.seedTray;
    exempt(c, 'ghSouthW', 'ghSouthE'); // (his tail, as he lies down and gets up again by the door)
    const Gx = A.greenhouse;
    await c.go(Gx.x, Gx.z - Gx.hd - 0.6, { speed: 1.6 });
    await c.go(T.x, T.z - 0.95, { speed: 1.5 });
    await c.turn({ x: T.x, z: T.z });
    pipWatch(c, T.x, T.z, { dist: 1.5, look: { x: T.x, z: T.z, pitch: -0.1 } });
    await c.line(0, async () => {
      await c.hop(T.x, T.z, 0.07, { dur: 0.6, arc: 0.3, face: FACE_CAM });
      P.mode = 'lie';
      sfx('sit', { volume: 0.4 });
      P.express('content');
      g.fx.burst(T.x, 0.15, T.z, 6, { speed: 0.5, size: 0.035, up: 0.8 });
      await c.enter();
      await c.wait(1.2);
    });
    await c.line(1, async () => {
      pip.faceToward(P.pos.x, P.pos.z);
      pip.express('happy');
      await c.wait(0.7);
    });
    await c.rest(2);
    P.mode = 'sit';
    await c.wait(0.4);
    await c.hop(T.x, T.z - 1.0, null, { dur: 0.6, arc: 0.3, face: 0 });
  });
  def('greenhouse', 'song', async (c) => {
    // the glass sings back; he stops; he is honestly a little moved
    const Gx = A.greenhouse;
    await c.go(Gx.x, Gx.z - Gx.hd - 0.6, { speed: 1.6 });
    await c.go(Gx.x, Gx.z - 0.4, { speed: 1.5 });
    await c.turn(0);
    pipWatch(c, Gx.x, Gx.z, { dist: 1.6, look: { x: P.pos.x, z: P.pos.z, pitch: 0 } });
    await c.line(0, async () => {
      const pl = P.play('song', { dur: 2.9 });
      sfx('dinnerSong');
      for (const [t0, sz] of [[0.85, 0.5], [1.5, 0.62], [2.2, 0.7]]) c.wait(t0).then(() => c.puff(P, sz)).catch(() => {});
      await c.A(pl);
      // a faint high ringing comes back
      sfx('bong', { volume: 0.18, pitch: 2.4 });
      await c.wait(0.5);
      sfx('bong', { volume: 0.12, pitch: 2.8 });
      P.express('content');
      P.look(0.3, 0.3);
      await c.wait(1.1);
      P.anim.slowBlink();
      await c.wait(0.8);
    });
    P.look(0, 0);
    await c.rest(1);
  });

  // ---- the catmint: lies down in it; what follows is not sitting
  def('catmintPatch', 'sit', async (c) => {
    const C = A.catmint;
    exempt(c, 'herbBed');
    const base = c.standOff(C.x, C.z, 1.3);
    await c.go(base.x, base.z, { speed: 1.5 });
    await c.turn({ x: C.x, z: C.z });
    pipWatch(c, C.x, C.z, { dist: 1.9, look: { x: C.x, z: C.z, pitch: 0 } });
    await c.line(0, async () => {
      await c.go(C.x, C.z, { speed: 1.2 });
      P.mode = 'lie';
      sfx('sit', { volume: 0.3 });
      P.express('content');
      await c.enter();
      await c.wait(0.6);
      // his eyes go black
      P.express('stunned');
      g.fx.burst(C.x, 0.35, C.z, 8, { speed: 0.6, size: 0.04, up: 1.2 });
      await c.wait(1.2);
      // and a roll, which is not sitting
      await c.run(1.6, (u) => (P.tiltX = Math.sin(u * PI * 2) * 0.5));
      P.tiltX = 0;
      await c.wait(0.4);
    });
    await c.rest(1);
    P.mode = 'sit';
    P.express('sleepy');
    await c.wait(0.6);
    await c.go(base.x, base.z, { speed: 1.2 });
  });

  // ---- the strawberry net: he hooks it with one claw and walks off with it (and, soon after, with a seed tray, a cane and Pip)
  def('strawberryNet', 'knock', async (c) => {
    const St = A.strawberry;
    const net = g.allot.features.net;
    exempt(c, 'strawberry');
    const base = c.standOff(St.x, St.z, 1.6, { x: St.x - 1.2, z: St.z - 1.4 });
    await c.go(base.x, base.z, { speed: 1.5 });
    await c.turn({ x: St.x, z: St.z });
    pipWatch(c, St.x, St.z, { dist: 2.0, look: { x: St.x, z: St.z, pitch: 0 } });
    const home = { x: net.position.x, y: net.position.y, z: net.position.z };
    let carry = null;
    await c.line(0, async () => {
      P.lookAtPoint(St.x, St.z, -0.2);
      await c.swipe(async () => undefined, { dur: 1.2, hit: 0.5, variant: 'bat' });
      // the net comes with the claw: lifts a corner, follows his paw
      carry = { dx: net.position.x - P.pos.x, dz: net.position.z - P.pos.z };
      P.express('curious');
      await c.wait(0.5);
      // he walks away with great dignity, bringing the net
      const to = { x: P.pos.x - 2.8, z: P.pos.z - 0.2 };
      c.bg(c.go(to.x, to.z, { speed: 1.0, face: -PI / 2 }));
      await c.run(3.0, (u) => {
        const e = sm(u);
        net.position.x = lerp(home.x, P.pos.x + carry.dx * 0.15 + 0.35, Math.min(1, e * 1.2));
        net.position.z = lerp(home.z, P.pos.z - 0.05, Math.min(1, e * 1.2));
        net.position.y = home.y + 0.05 * Math.sin(u * PI * 6) * u;
        net.rotation.z = PI / 2 + 0.4 * e;
      });
      P.express('proud');
    });
    await c.rest(1);
    // 'Attached': the net collects Pip (she trots up to see, and it drapes over her; he keeps walking, she is dragged a little)
    if (foundMoment(g, 'tangled')) {
      c.lines = active.play.moments.tangled.lines;
      await c.line(0, async () => {
        const spot = { x: P.pos.x + 1.0, z: P.pos.z + 0.3 };
        if (c.pipOn) await c.A(pip.goTo(spot.x, spot.z, { speed: 3.2, tol: 0.2 }));
        pip.faceToward(P.pos.x, P.pos.z);
        pip.express('startled');
        await c.run(0.9, (u) => {
          net.position.x = lerp(net.position.x, pip.pos.x, sm(u));
          net.position.z = lerp(net.position.z, pip.pos.z, sm(u));
        });
        net.position.y = home.y + 0.1;
      });
      await c.line(1, async () => {
        pip.express('worried');
        pip.anim.slowBlink();
        await c.wait(0.6);
      });
      await c.line(2, async () => {
        P.express('proud');
        // they walk on; the net comes with them, and gives up
        const to = { x: P.pos.x - 1.8, z: P.pos.z - 0.6 };
        c.bg(c.A(pip.goTo(to.x + 1.0, to.z + 0.3, { speed: 1.1, tol: 0.2 })));
        await c.go(to.x, to.z, { speed: 1.1 });
        net.position.x = pip.pos.x;
        net.position.z = pip.pos.z;
      });
      pip.express('happy');
    }
    // it gives up: it slides off and lies where it fell
    net.rotation.z = PI / 2;
    c.cleanup(() => {
      net.position.set(home.x, home.y, home.z);
      net.rotation.set(0, 0, PI / 2);
    });
    // (the net slides back over the strawberries by itself once nobody is looking)
    await c.run(0.6, (u) => {
      net.position.x = lerp(net.position.x, home.x, sm(u));
      net.position.z = lerp(net.position.z, home.z, sm(u));
      net.position.y = lerp(net.position.y, home.y, sm(u));
    });
    void carry;
  });

  // ---- the rhubarb: under the biggest leaf, where from outside there is only a tail
  // ---- the cardboard box (the day, by the house wall): "We used to both fit." (tender.moments.bothFit) ----
  // The first Sit (with Pip there to try it too) is the tender moment; every Sit after that is the box's own lines (summerPlay
  // cardboardBox.sit). Either way he has sat in it, so it goes in the Register.
  const dayBoxShot = (D) => cam.setShot({ pos: [D.x + 0.6, 0.95, D.z + 3.2], look: [D.x + 0.28, 0.5, D.z + 0.4], pos2: [D.x + 0.55, 0.88, D.z + 2.9], look2: [D.x + 0.28, 0.52, D.z + 0.4], dur: 10, rate: 1.6, fit: true });
  def('cardboardBox', 'sit', async (c) => {
    const D = S.dayBox;
    const Bx = S.box;
    exempt(c, 'dayboxL', 'dayboxRtop', 'dayboxRback', 'dayboxBack', 'dayboxTop', 'dayBoxFoot');
    const front = { x: D.x, z: D.z + Bx.d / 2 + 0.75 };
    const first = !state.moments.bothFit && (c.pipOn || g.pipAI.enabled) && g.tender.counts('bothFit');
    if (!first) return boxSitAgain(c, D, Bx, front);
    const lines = tenderStory.moments.bothFit.lines;
    c.lines = lines;
    c.pipStaged = true;
    const took = c.pipOn || c.takePip();
    await c.go(front.x, front.z, { speed: 1.6 });
    await c.turn({ x: D.x, z: D.z });
    // from in front of the box, low: the mouth of it, and the two of them
    dayBoxShot(D);
    if (took) {
      pip.mode = 'stand';
      c.bg(pip.goTo(D.x + 0.85, D.z + Bx.d / 2 + 0.7, { speed: 2.2, tol: 0.12 }));
    }
    P.collide = false;
    // Give the camera a frame to fit Pip before the first caption appears.
    await c.wait(1 / 30);
    // 0: He gets in the box. Pip gets in the box. There is a moment where it might work. It does not work.
    await c.line(0, async () => {
      await c.A(P.goTo(D.x - 0.12, D.z + 0.05, { ghost: true, speed: 1.1, tol: 0.04 }));
      P.face(0);
      await c.turn(0, 0.2, 1.4);
      P.mode = 'sit';
      P.express('content');
      P.anim.tailLay = { yaws: [-1.2, -1.0, -0.6, -0.3, -0.1, 0.1], pitches: [-0.5, -0.35, -0.1, 0, 0, 0] }; // (round his own feet, inside)
      c.cleanup(() => (P.anim.tailLay = null));
      c.bg(c.enter()); // (he has sat in it: the Register)
      await c.wait(0.6);
      if (took) {
        // she climbs in beside him: there is a moment where it might work (the walls bow out, everybody holds still)
        pip.collide = false;
        g.noSeparate = true;
        c.cleanup(() => (g.noSeparate = false));
        pip.express('happy');
        await c.A(pip.goTo(D.x + 0.45, D.z + Bx.d / 2 + 0.02, { ghost: true, speed: 1.0, tol: 0.04 }));
        pip.face(0);
        pip.mode = 'sit';
        // (in until she is pressed against him: the closest they can be, not through him)
        settleContact(pip, P, P.pos.x - pip.pos.x, P.pos.z - pip.pos.z);
        const box = g.summerGarden.eveningProps.day;
        await c.run(1.4, (u) => {
          const k = 1 + 0.05 * Math.sin(Math.PI * u) * (1 + 0.3 * Math.sin(u * 30));
          box.scale.set(k, 1, 1);
          box.position.x = D.x * (1 - k);
        });
        box.scale.set(1, 1, 1);
        box.position.x = 0;
        P.express('stunned');
        pip.express('stunned');
        await c.wait(0.5);
        // it does not work: out she pops, onto her bottom on the step in front of it
        pip.mode = 'stand';
        pip.play('hop', { dur: 0.45 });
        snd.sfx('pipSqueak', { volume: 0.5 });
        // (out to the side of the mouth, and sat facing three-quarters to us: her face, when she says it, is seen)
        await c.A(pip.goTo(D.x + Bx.w / 2 + 0.3, D.z + Bx.d / 2 + 0.3, { ghost: true, speed: 2.4, tol: 0.06 }));
        pip.face(-Math.PI / 2 + 0.85);
        pip.mode = 'sit';
        pip.collide = true;
      }
      await c.wait(0.4);
    });
    // 1: We used to both fit.
    await c.line(1, () => {
      pip.express('worried');
      pip.look(-0.35, 0.05); // (at the box, without turning her face from us)
    });
    // 2: The box has shrunk.
    await c.line(2, () => {
      P.express('proud');
      P.look(0, -0.1);
    });
    // 3: Has it?
    await c.line(3, () => {
      pip.express('curious');
      pip.anim.headLean = 0.2;
      pip.look(-0.45, -0.05);
    });
    // 4: It's the only explanation.
    await c.line(4, async () => {
      pip.anim.headLean = 0;
      P.anim.slowBlink();
      await c.wait(0.6);
    });
    g.tender.found('bothFit');
    // out again
    P.mode = 'stand';
    P.anim.tailLay = null;
    await c.A(P.goTo(front.x, front.z, { ghost: true, speed: 1.2, tol: 0.06 }));
    P.collide = true;
  });

  /** every Sit in the box after the first: he becomes exactly the shape of the box; Pip rests her chin on the edge and watches */
  async function boxSitAgain(c, D, Bx, front) {
    c.pipStaged = true;
    const took = c.pipOn || c.takePip();
    await c.go(front.x, front.z, { speed: 1.6 });
    await c.turn({ x: D.x, z: D.z });
    dayBoxShot(D);
    P.collide = false;
    c.cleanup(() => (P.collide = true));
    // 0: He gets in the box and becomes exactly the shape of the box. Pip rests her chin on the edge and watches him be in it.
    await c.line(0, async () => {
      await c.A(P.goTo(D.x - 0.05, D.z + 0.05, { ghost: true, speed: 1.1, tol: 0.04 }));
      P.face(0);
      await c.turn(0, 0.2, 1.4);
      // (exactly the shape of the box: a loaf, pressed square, tail tucked round inside)
      P.mode = 'lie';
      P.express('content');
      P.anim.tailLay = { yaws: [-1.3, -1.1, -0.7, -0.35, -0.1, 0.1], pitches: [-0.5, -0.35, -0.1, 0, 0, 0] };
      c.cleanup(() => (P.anim.tailLay = null));
      c.bg(c.enter());
      if (took) {
        // she comes to the front corner of the box, lies down along its front, and puts her chin on the edge of the mouth, looking
        // in at him: side-on to the camera, so her face and his are both seen
        pip.mode = 'stand';
        pip.express('curious');
        const sx = D.x + Bx.w / 2 - 0.1 + pip.dims.bodyL * 0.9;
        const sz = D.z + Bx.d / 2 + 0.12;
        await c.A(pip.goTo(sx + 0.3, D.z + Bx.d / 2 + 0.9, { speed: 1.6, tol: 0.15 })); // (round by the open lawn, clear of the walls)
        await c.A(pip.goTo(sx, sz, { speed: 1.2, tol: 0.05 }));
        pip.face(-Math.PI / 2 + 0.75); // (three-quarters to us: her face, turned in toward him)
        await c.wait(0.5);
        pip.mode = 'lie';
        // (her eyes on him; her head only part of the way round, so her face stays to us)
        const herLook = () => {
          const yaw = Math.atan2(P.pos.x - pip.pos.x, P.pos.z - pip.pos.z) - pip.heading;
          pip.look(Math.max(-0.45, Math.min(0.45, Math.atan2(Math.sin(yaw), Math.cos(yaw)))), 0.2);
        };
        herLook();
        c.herLook = herLook;
        await c.wait(0.9);
      }
      await c.wait(0.4);
    });
    // 1: Is it good in there?
    await c.line(1, () => {
      if (c.herLook) c.herLook();
      pip.express('curious');
    });
    // 2: It's a box.
    await c.line(2, () => {
      P.look(0, 0);
      P.express('proud');
    });
    // 3: It is so good in here.
    await c.line(3, async () => {
      P.express('content');
      await c.wait(0.4);
      P.anim.slowBlink();
      await c.wait(1.2);
    });
    P.mode = 'stand';
    P.anim.tailLay = null;
    await c.A(P.goTo(front.x, front.z, { ghost: true, speed: 1.2, tol: 0.06 }));
    P.collide = true;
    if (took) pip.mode = 'stand';
  }

  // Knock: he pats the flap. It flaps. He pats it again, to see if it has learned anything. It has not.
  def('cardboardBox', 'knock', async (c) => {
    const D = S.dayBox;
    const Bx = S.box;
    const flap = g.summerGarden.eveningProps.day.userData.flap;
    const at = { x: D.x + 0.1, z: D.z + Bx.d / 2 + 0.62 };
    P.mode = 'stand';
    await c.go(at.x, at.z, { speed: 1.5 });
    await c.turn(Math.PI);
    // from the side and a little in front: him up at the flap, and the flap swinging
    cam.setShot({ pos: [D.x + 1.0, 1.55, D.z + 3.2], look: [D.x + 0.05, 0.6, D.z + 0.3], rate: 1.8, fit: true });
    pipWatch(c, D.x, D.z + Bx.d / 2, { dist: 2.0, look: { x: D.x, z: D.z + Bx.d / 2, pitch: -0.2 }, side: 1 });
    const swing = (amp) =>
      c.run(1.6, (u) => {
        flap.rotation.x = -amp * Math.exp(-u * 3.2) * Math.sin(u * Math.PI * 5);
      });
    c.cleanup(() => (flap.rotation.x = 0));
    await c.line(0, async () => {
      P.lookAtPoint(D.x, D.z + Bx.d / 2, -0.35);
      // up on his back legs to reach the flap; a pat; it swings
      await c.swipe(async () => {
        sfx('pat', { volume: 0.5 });
        c.bg(swing(0.75));
      }, { variant: 'bat', dur: 1.1, hit: 0.5 });
      await c.wait(1.2);
      // again, to see if it has learned anything
      P.express('stunned');
      await c.wait(0.5);
      await c.swipe(async () => {
        sfx('pat', { volume: 0.45 });
        c.bg(swing(0.65));
      }, { variant: 'bat', dur: 1.1, hit: 0.5 });
      await c.wait(1.4);
      // it has not
      P.look(0, 0.05);
      P.express('proud');
      await c.wait(0.6);
    });
    await c.rest(1);
    P.look(0, 0);
  });

  // Meow: he meows into the box. The box makes it bigger and gives it back. ("Finally. An audience that listens.")
  def('cardboardBox', 'meow', async (c) => {
    const D = S.dayBox;
    const Bx = S.box;
    const box = g.summerGarden.eveningProps.day;
    const mouth = { x: D.x, z: D.z + Bx.d / 2 };
    P.mode = 'stand';
    await c.go(D.x - 0.1, mouth.z + 0.75, { speed: 1.5 });
    await c.turn(Math.PI);
    cam.setShot({ pos: [D.x + 1.0, 1.5, D.z + 3.2], look: [D.x + 0.05, 0.55, D.z + 0.3], rate: 1.8, fit: true });
    pipWatch(c, mouth.x, mouth.z, { dist: 2.1, look: { x: mouth.x, z: mouth.z, pitch: 0 }, side: 1 });
    c.cleanup(() => {
      box.scale.set(1, 1, 1);
      box.position.set(0, 0, 0);
    });
    await c.line(0, async () => {
      P.lookAtPoint(mouth.x, D.z, 0.15);
      await c.meow('long', 1, 0.4, { x: 0, z: -1 });
      // ...and back it comes, bigger: the walls give a little thrum, and a larger puff rolls out of the mouth at him
      const cue = snd.sfx('meowLong', { volume: 0.5, pitch: 0.82, unvoiced: true });
      void cue;
      c.bg(c.run(0.9, (u) => {
        const k = 1 + 0.035 * Math.sin(u * Math.PI) * (1 + 0.4 * Math.sin(u * 40));
        box.scale.set(k, 1 + (k - 1) * 0.6, 1);
        box.position.set(D.x * (1 - k), 0, 0);
      }));
      props.puffs.emit(mouth.x, 0.55, mouth.z + 0.05, 0, 1, 0.75);
      await c.wait(0.35);
      P.express('startled');
      P.anim.earBackPulse && P.anim.earBackPulse();
      await c.wait(0.7);
      P.express('proud');
      await c.wait(0.4);
    });
    // 1: Finally. An audience that listens.
    await c.line(1, async () => {
      P.anim.slowBlink();
      await c.wait(0.8);
    });
    P.look(0, 0);
  });

  def('rhubarb', 'sit', async (c) => {
    const at = { x: c.hx, z: c.hz };
    exempt(c, 'rhubarb0', 'rhubarb1');
    c.noFade('rhubarb');
    const base = await approach(c, at, 1.9, { look: { x: at.x, z: at.z, pitch: 0.2 } });
    c.cleanup(() => (P.anim.tailLay = null));
    await c.line(0, async () => {
      await c.go(at.x, at.z + 0.1, { speed: 1.2, face: 0 });
      P.mode = 'sit';
      sfx('sit', { volume: 0.3 });
      // (from outside there is only a tail, lying out along the ground toward the camera)
      P.anim.tailLay = { yaws: [PI, PI, PI, PI, PI, PI], pitches: [-0.4, -0.2, 0, 0, 0, 0] };
      P.express('content');
      await c.enter();
      await c.wait(1.2);
      P.anim.tailFlick = 1;
      await c.wait(1.6);
    });
    await c.rest(1);
    P.anim.tailLay = null;
    await c.stand();
    await c.go(base.x, base.z, { speed: 1.3 });
  });

  // ---- Mister Mouse: sat on; he is used to it
  def('misterMouse', 'sit', async (c) => {
    const mg = props.mouse.group;
    const at = { x: mg.position.x, z: mg.position.z };
    const base = await approach(c, at, 1.2, { look: { x: at.x, z: at.z, pitch: -0.2 } });
    await c.line(0, async () => {
      await c.go(at.x, at.z - 0.15, { speed: 1.2, face: FACE_CAM });
      await c.settle('sit', FACE_CAM, 'content');
      sfx('squeak', { volume: 0.25, pitch: 0.6 });
      await c.enter();
      P.look(0.8, 0);
      await c.wait(0.8);
      P.anim.slowBlink();
      await c.wait(0.6);
    });
    P.look(0, 0);
    await c.rest(1);
    await c.stand();
  });

  // ---- the bean rows: he leans on one pole, the whole wigwam leans with him, and stays leaning
  def('beanPoles', 'knock', async (c) => {
    const W = A.beans.reduce((best, b) => (Math.hypot(b.x - c.hx, b.z - c.hz) < Math.hypot(best.x - c.hx, best.z - c.hz) ? b : best), A.beans[0]);
    exempt(c, 'beans0', 'beans1', 'beans2');
    const beans = g.allot.root.children.find((m) => m.name === 'beans');
    await c.closeTo(W.x, W.z, 1.0);
    await c.line(0, async () => {
      P.anim.lean = 0.6;
      await c.wait(0.4);
      await c.run(1.4, (u) => {
        if (beans) {
          const th = 0.07 * sm(u);
          beans.rotation.z = th;
          beans.position.set(4.8 * (1 - Math.cos(th)), -4.8 * Math.sin(th), 0);
        }
        P.pos.x += 0;
      });
      sfx('branchCreak', { volume: 0.4, pitch: 0.9 });
      P.anim.lean = 0;
      await c.wait(0.4);
      P.look(0.8, 0);
      P.anim.slowBlink();
      await c.wait(0.5);
    });
    P.look(0, 0);
    await c.rest(1);
  });

  // ---- the water tank: his reflection, which agrees with him
  def('waterTank', 'meow', async (c) => {
    const Tk = A.tank;
    const tank = g.allot.tank;
    const base = c.standOff(Tk.x, Tk.z, 1.45, { x: Tk.x - 1.5, z: Tk.z });
    await c.go(base.x, base.z, { speed: 1.5 });
    await c.turn({ x: Tk.x, z: Tk.z });
    pipWatch(c, Tk.x, Tk.z, { dist: 2.0, look: { x: Tk.x, z: Tk.z, pitch: 0 } });
    await c.line(0, async () => {
      tank.showFace(true);
      await c.wait(0.6);
      // he meows; it says exactly the same thing at exactly the same time
      const pl = P.play('meow', { variant: 'long', dur: 1.5 });
      await c.wait(0.25);
      c.puff(P, 0.4, { x: Tk.x - P.pos.x, z: Tk.z - P.pos.z });
      tank.ripple();
      await c.A(pl);
      await c.wait(0.8);
    });
    await c.line(1, async () => {
      P.express('proud');
      P.anim.slowBlink();
      await c.wait(1.0);
    });
    tank.showFace(false);
  });

  // ---- the other shed: the door swings open, and shut again behind him on its own, then open again; the latch drops
  def('allotmentShed', 'knock', async (c) => {
    const sh = g.allot.shed;
    exempt(c, 'allotShed');
    const front = sh.front; // z of the front wall
    const sx = sh.x;
    await c.go(sx + 0.25, front - 1.55, { speed: 1.5 });
    await c.turn(0);
    pipWatch(c, sx, front, { dist: 2.2, look: { x: sx, z: front, pitch: 0.1 }, side: -1 });
    await c.line(0, async () => {
      sh.setDoor(0, true);
      sh.setLatch(false, true);
      await c.wait(0.9);
      P.lookAtPoint(sx, front, 0.3);
      // the head against the door: it swings open
      await c.go(sx + 0.25, front - 0.85, { speed: 1.0, face: 0 });
      c.bg(c.play('pat', { dur: 0.9 }));
      await c.wait(0.4);
      sh.setDoor(1.45, true);
      sfx('doorCreak', { volume: 0.6 });
      await c.wait(1.0);
      // he steps to the doorway, and the door, on its own, swings shut behind... in front of him
      P.look(0.3, 0.2);
      await c.go(sx + 0.25, front - 1.35, { speed: 1.0, face: 0 });
      await c.wait(0.5);
      sh.setDoor(0, true);
      await c.wait(0.9);
      sfx('thud', { volume: 0.6, pitch: 0.6 });
      sh.setLatch(true, true);
      P.express('startled');
      await c.wait(0.8);
      // a creak, and it opens again, slowly
      sfx('doorCreak', { volume: 0.5, pitch: 0.8 });
      sh.setLatch(false, true);
      sh.setDoor(1.2, true);
      await c.wait(1.2);
      P.look(0.8, 0.1);
    });
    await c.rest(1);
    P.look(0, 0);
  });
  def('allotmentShed', 'sit', async (c) => {
    // the step only: he sits on it (the shelf inside is being kept for later)
    const sh = g.allot.shed;
    exempt(c, 'allotShed');
    c.noFade('allotShed');
    const base = c.standOff(sh.x, sh.front, 1.6, { x: sh.x, z: sh.front - 1.6 });
    await c.go(base.x, base.z, { speed: 1.5 });
    await c.turn(0);
    pipWatch(c, sh.x, sh.front, { dist: 2.4, look: { x: sh.x, z: sh.front, pitch: 0 }, side: -1 });
    await c.line(0, async () => {
      await c.go(sh.x + 0.3, sh.front - 0.5, { speed: 1.2, face: FACE_CAM });
      await c.settle('sit', FACE_CAM, 'content');
      await c.enter();
      P.look(0.9, 0.2);
      await c.wait(1.0);
      P.look(0, 0);
      P.anim.slowBlink();
      await c.wait(0.8);
    });
    await c.rest(1);
    await c.stand();
  });

  // ---- the hens: all stop, and look at him with one eye each; the Dinner Song makes one lay an egg
  def('henRun', 'meow', async (c) => {
    const H = A.henRun;
    const hens = g.allot.hens;
    const base = { x: H.x + 1.4, z: H.z - 2.45 };
    await c.go(base.x, base.z, { speed: 1.5 });
    await c.turn({ x: H.x, z: H.z });
    pipWatch(c, H.x, H.z, { dist: 2.0, look: { x: H.x, z: H.z, pitch: 0 }, side: -1 });
    await c.line(0, async () => {
      await c.meow('long', 1, 0.45, { x: H.x - P.pos.x, z: H.z - P.pos.z });
      // they stop, and look at him with one eye each (they cock their heads); he looks away first
      hens.watch(P.pos.x, P.pos.z, 5);
      await c.wait(1.8);
      P.look(-0.9, 0.1);
      P.express('worried');
      await c.wait(1.0);
    });
    P.look(0, 0);
    await c.rest(1);
  });
  def('henRun', 'song', async (c) => {
    const H = A.henRun;
    const hens = g.allot.hens;
    const base = { x: H.x + 1.4, z: H.z - 2.45 };
    await c.go(base.x, base.z, { speed: 1.5 });
    await c.turn({ x: H.x, z: H.z });
    pipWatch(c, H.x, H.z, { dist: 2.0, look: { x: H.x, z: H.z, pitch: 0 }, side: -1 });
    await c.line(0, async () => {
      hens.watch(P.pos.x, P.pos.z, 7);
      const pl = P.play('song', { dur: 2.9 });
      sfx('dinnerSong');
      for (const [t0, sz] of [[0.85, 0.5], [1.5, 0.62], [2.2, 0.7]]) c.wait(t0).then(() => c.puff(P, sz, { x: H.x - P.pos.x, z: H.z - P.pos.z })).catch(() => {});
      c.wait(1.0).then(() => g.birds.birds.forEach((b) => b.scare && b.scare(P))).catch(() => {});
      await c.A(pl);
      // one hen, out of what seems to be respect, lays an egg
      await c.wait(0.6);
      if (hens.layEgg) hens.layEgg();
      sfx('plop', { volume: 0.5 });
      foundMoment(g, 'egg');
      P.express('proud');
      await c.wait(1.2);
    });
    await c.rest(1);
  });

  // =========================================================================================== things that are Phoebus and Pip
  // the sprinkler stops the moment he sits on the hose (Spring's scene handles the hose); nothing to add here.

  void REACH;
  void world;
  void cam;
  void state;
}
