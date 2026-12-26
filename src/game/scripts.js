import * as THREE from 'three';
import { LAYOUT as L } from '../world/layout.js';
import { SOLIDS } from './volumes.js';
import { state } from './state.js';
import { learning } from '../story/learning.js';
import { foundMoment } from './register.js';
import { copyKick } from './kick.js';
import { angDiff, clamp, lerp } from '../util/geo.js';
import { snd } from './sound.js';
import { actorView } from '../chapters/actors.js';
import { active } from '../chapters/active.js';
import { addSummerScripts } from './scriptsSummer.js';
import { addTenderScripts } from './scriptsTender.js';
import { buildAutumnScripts } from './scriptsAutumn.js';
import { buildWinterScripts } from './scriptsWinter.js';
const sfx = (n, o) => snd.sfx(n, o);

const FACE_CAM = Math.PI - 0.3;
const toward = (ax, az, bx, bz) => Math.atan2(bx - ax, bz - az);
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();

/**
 * One script per (thing, verb). `c` is the scene context from stage.js. The pattern:
 *   await c.line(i, async () => { ...the staging for that line... });   // text and action start together, end together
 * Everything a line says happens must be on screen while it is on screen.
 */
export function buildScripts(stage, g) {
  const { props, world, cam } = g;
  const P = actorView(g, 'player');
  const pip = actorView(g, 'follower');
  const S = { _default: {} };
  const def = (id, verb, fn) => ((S[id] ||= {})[verb] = fn);
  const hAt = (x, z) => world.heightAt(x, z);
  // how far from the middle of a big thing a paw can touch it
  const REACH = {
    waterButt: 1.55, sprinkler: 1.3, pots: 1.1, bucket: 1.12, shed: 1.2, fence: 1.0, wheelbarrow: 1.5, box: 1.3,
    // Summer: how close a paw can get to the middle of each (the obstacle's half-extent plus a body)
    laundryBasket: 1.3, sunLounger: 1.7, paddlingPool: 2.1, lawnmower: 1.6, lollyStick: 1.0, cabbage: 1.0, marrow: 1.8, greenhouse: 2.0,
    compostHeap: 1.9, scarecrow: 1.15, henRun: 3.3, beanPoles: 1.5, rhubarb: 1.5, deckchair: 1.2, strawberryNet: 1.9, waterTank: 1.5,
    allotmentShed: 2.0, catmintPatch: 0.3, beehive: 2.5, misterMouse: 0.9,
  };
  const isAction = (c, i = 0) => c.lines[i] && c.lines[i].who === 'action';

  /** Pip wanders over and watches (sits, looks, tilts her head) */
  const pipWatch = (c, x, z, { expr = 'curious', sit = false, look = null, side = 1, dist = 1.5 } = {}) => {
    if (!c.pipOn) return;
    c.pipStaged = true;
    const sp = c.pipSpot(x, z, side, dist);
    c.bg(
      (async () => {
        await c.pipTo(sp.x, sp.z, { speed: 3.4 });
        pip.faceToward(look ? look.x : x, look ? look.z : z);
        pip.express(expr);
        if (sit) pip.mode = 'sit';
        if (look) pip.lookAtPoint(look.x, look.z, look.pitch || 0);
      })()
    );
  };

  // =========================================================================================== defaults
  S._default.look = async (c) => {
    const bird = c.h.def && c.h.def.bird;
    if (bird) c.look(bird.pos.x, bird.pos.z, 0.05);
    else if (c.id !== 'pip') c.look(c.hx, c.hz, 0.12);
    // (a thing the story has no Look for: he still stops and gives it a long, considering look, and a slow blink)
    if (!c.lines.length) {
      await c.wait(0.9);
      P.anim.slowBlink();
      await c.wait(0.7);
    }
    await c.all();
  };

  S._default.sit = async (c) => {
    // "I could sit on that. I choose not to."
    c.look(c.hx, c.hz, 0.1);
    await c.wait(0.45);
    await c.line(0, async () => {
      P.look(1.0, 0);
      P.anim.slowBlink();
      P.express('proud');
      await c.wait(0.9);
    });
    P.look(0, 0);
    await c.rest(1);
  };

  S._default.knock = async (c) => {
    const bird = c.h.def && c.h.def.bird;
    const tx = bird ? bird.pos.x : c.hx;
    const tz = bird ? bird.pos.z : c.hz;
    const d = Math.hypot(P.pos.x - tx, P.pos.z - tz);
    const reach = REACH[c.id] ?? 0.98;
    if (!bird && d > reach + 0.12) await c.closeTo(tx, tz, reach);
    else await c.turn({ x: tx, z: tz });
    await c.line(0, () => c.swipe(null, { dur: 1.3, hit: 0.5 }));
    P.look(0.9, -0.05);
    await c.rest(1);
  };

  // the Bath (an Art learned in Spring): where the story gives a thing no Bath lines he simply washes a paw, with no text
  S._default.bath = async (c) => {
    const bird = c.h.def && c.h.def.bird;
    const tx = bird ? bird.pos.x : c.hx;
    const tz = bird ? bird.pos.z : c.hz;
    await c.turn({ x: tx, z: tz });
    // (standing: a sitting tail could swing into whatever he happens to be next to)
    P.express('content');
    await c.play('groom', { dur: 3.0, leg: 1 });
    await c.all();
    P.express('proud');
    await c.wait(0.3);
  };

  S._default.meow = async (c) => {
    const bird = c.h.def && c.h.def.bird;
    const tx = bird ? bird.pos.x : c.hx;
    const tz = bird ? bird.pos.z : c.hz;
    await c.turn({ x: tx, z: tz });
    await c.line(0, async () => {
      const dir = { target: bird ? bird.pos : c.h };
      await c.meow('long', 1, 0.42, dir);
    });
    await c.rest(1);
  };

  // The Arts of Summer (Kick, Dinner Song, Weave) on a thing nothing has been staged for: where the story data has no lines for it the
  // chapter's `fallback` is shown. (The real Kick, Song and Weave are staged by the stages that teach them.)
  const artTarget = (c) => {
    const bird = c.h.def && c.h.def.bird;
    return { x: bird ? bird.pos.x : c.hx, z: bird ? bird.pos.z : c.hz };
  };
  const scatterBirds = () => {
    for (const b of g.birds.birds) if (b.scare) b.scare(P);
  };
  S._default.kick = async (c) => {
    // he lies down beside it, on his back, and kicks it with both back feet; (he does not get up astonished: that was the catmint)
    const t = artTarget(c);
    await c.turn(t);
    // he rolls over, so he wants room round him (and for the tail): if he is hemmed in, he moves to the nearest open spot beside the thing
    const roomAt = (x, z) => {
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        if (g.collision.blockedNoBounds(x + Math.sin(a) * 1.3, z + Math.cos(a) * 1.3, 0.1)) return false;
      }
      return !g.collision.blockedNoBounds(x, z, 0.35);
    };
    if (!roomAt(P.pos.x, P.pos.z)) {
      let best = null;
      for (let r = 1.0; r <= 2.4 && !best; r += 0.4) {
        for (let k = 0; k < 16; k++) {
          const a = (k / 16) * Math.PI * 2;
          const x = t.x + Math.sin(a) * r;
          const z = t.z + Math.cos(a) * r;
          if (roomAt(x, z) && g.nav && g.navs.phoebus.isReachable(x, z)) {
            const d = Math.hypot(x - P.pos.x, z - P.pos.z);
            if (!best || d < best.d) best = { x, z, d };
          }
        }
      }
      if (best) {
        await c.go(best.x, best.z, { speed: 1.7 });
        await c.turn(t);
      }
    }
    if (!roomAt(P.pos.x, P.pos.z)) {
      // (nowhere to roll over: he kicks it standing, two quick shoves with the back of his paws)
      await c.line(0, async () => {
        await c.swipe(null, { dur: 1.5, hit: 0.5 });
        await c.swipe(null, { dur: 1.2, hit: 0.5, leg: 0 });
      });
      P.look(0.9, -0.05);
      await c.rest(1);
      return;
    }
    await c.line(0, async () => {
      P.express('stunned');
      const k = P.play('kick', { variant: 'short', dur: 3.4 });
      for (const t0 of [0.9, 1.9]) c.wait(t0).then(() => sfx('kick', { volume: 0.8 })).catch(() => {});
      await c.A(k);
      P.express('proud');
    });
    P.look(0.9, -0.05);
    await c.rest(1);
  };
  S._default.song = async (c) => {
    // the Dinner Song, at whatever it is: head back, the whole body in it, three syllables; the birds leave
    const t = artTarget(c);
    await c.turn(t);
    await c.line(0, async () => {
      const pl = P.play('song', { dur: 2.9 });
      sfx('dinnerSong');
      stage.songPuffs(P, { target: c.h.def?.bird?.pos || c.h });
      c.wait(1.0).then(scatterBirds).catch(() => {});
      await c.A(pl);
    });
    await c.rest(1);
  };
  S._default.weave = async (c) => {
    // a little figure of eight round it, tail up and curled at the tip
    const t = artTarget(c);
    await c.turn(t);
    await c.line(0, async () => {
      P.express('weave');
      const r = 0.95;
      const a0 = Math.atan2(P.pos.x - t.x, P.pos.z - t.z);
      const pts = [];
      for (let k = 0; k < 8; k++) {
        const a = a0 + (k / 8) * Math.PI * 2;
        const lobe = k < 4 ? 1 : -1;
        pts.push({ x: t.x + Math.sin(a) * r + lobe * Math.cos(a) * 0.1, z: t.z + Math.cos(a) * r * 0.85 });
      }
      for (const q of pts) if (!g.collision.blocked(q.x, q.z, 0.3)) await c.A(P.goTo(q.x, q.z, { speed: 1.5, tol: 0.18 }));
      P.express('proud');
    });
    await c.rest(1);
  };

  // a sit on level ground (a stone, a patch of sun, a sock): walk onto it, sit, hold a moment
  const groundSit = async (c, x, z, { face = FACE_CAM, hold = 0.5, exempt = null, y = null, pose = 'sit' } = {}) => {
    if (exempt) SOLIDS.exempt.add(exempt);
    await c.go(x, z, { speed: 1.5 });
    await c.turn(face);
    if (y !== null) P.supportY = y;
    await c.line(0, async () => {
      await c.settle(pose, face);
      await c.enter();
      await c.wait(hold);
    });
    await c.rest(1);
    await c.stand();
    P.supportY = null;
  };

  // On the first demonstration Pip claims the exact warm spot as soon
  // as Phoebus vacates it. Leave a separate landing lane for each cat.
  function watchSeat(c, x, z, options) {
    const seat = c.pipOn && g.habits.springSeat(c.id);
    if (!seat) return pipWatch(c, x, z, options);
    c.copySeat = seat;
    c.watching = c.bg(c.pipTo(...seat.wait, { speed: 3.6, face: seat.at, expr: 'curious' }));
  }

  async function copySeat(c, x, z, y, face) {
    if (!c.copySeat || !c.sharedSeat) return;
    await c.watching;
    const [sx, sz] = c.copySeat.wait;
    if (Math.hypot(pip.pos.x - sx, pip.pos.z - sz) > .4) return;
    c.cleanup(() => { pip.collide = true; pip.airY = 0; pip.supportY = null; pip.anim.headLean = 0; });
    const box = c.id === 'box';
    c.dlg.hide();
    if (box) cam.setShot({ pos: [x - 2.6, 2.7, z - .64], look: [x, .46, z + .58], rate: 3.8, fit: true });
    else cam.setShot({ pos: [x + 2.52, 2.02, z - 1.48], look: [x + .55, .63, z + .38], rate: 3.6, fit: true });
    // A tiny check for permission. He looks away just long enough.
    P.look(.64, -.07);
    pip.mode = 'stand';
    pip.lookAtPoint(P.pos.x, P.pos.z, -.16);
    pip.anim.headLean = .19;
    await c.wait(.32);
    pip.anim.headLean = 0;
    pip.look(0, -.23);
    pip.faceToward(x, z);
    pip.anim.tailFlick = .6;
    await c.wait(.2);
    const jump = { cat: pip, dur: .66, arc: box ? .88 : .28 };
    await c.hop(x, z, y, jump);
    if (box) props.box.wob.kick(1.4);
    P.faceToward(x, z);
    pip.face(face);
    pip.look();
    await c.wait(.22);
    pip.mode = 'sit';
    pip.express('curious');
    P.lookAtPoint(x, z, box ? .19 : -.16);
    await c.wait(.36);
    pip.lookAtPoint(P.pos.x, P.pos.z, box ? -.13 : .16);
    g.habits.say(learning.first);
    c.sharedSeat = false;
    await c.wait(.42);
    P.express('fond');
    P.anim.slowBlink();
    await c.wait(.42);
    pip.express('proud');
    pip.anim.slowBlink();
    await c.wait(.7);
    pip.mode = 'stand';
    pip.look();
    pip.faceToward(sx, sz);
    await c.wait(.36);
    await c.hop(sx, sz, null, jump);
  }

  // =========================================================================================== things at the door
  def('doorstep', 'sit', async (c) => {
    const D = L.doorstep;
    await groundSit(c, -0.6, D.z + 0.2, { hold: 0.8 });
  });

  def('box', 'sit', async (c) => {
    const B = L.box;
    const box = props.box;
    SOLIDS.exempt.add('box');
    const front = { x: B.x, z: B.z + 1.12 };
    await c.go(front.x, front.z, { speed: 1.6 });
    await c.turn(Math.PI);
    watchSeat(c, B.x, B.z, { dist: 1.3, look: { x: B.x, z: B.z, pitch: -0.2 } });
    await c.line(0, async () => {
      await c.hop(B.x, B.z, box.seatY, { dur: 0.82, arc: 0.55, face: FACE_CAM });
      box.wob.kick(3.5);
      P.mode = 'sit';
      P.express('proud');
      await c.wait(0.5);
      box.wob.kick(-2);
      await c.wait(0.4);
      await c.enter();
    });
    // Before the cat flap Pip is still inside. Save the argument for
    // when both cats can see who has just claimed the box.
    if (c.pipOn) await c.rest(1);
    await c.stand();
    await c.hop(front.x, front.z, null, { dur: 0.8, arc: 0.55, face: Math.PI });
    box.wob.kick(2);
    await copySeat(c, B.x, B.z, box.seatY, -Math.PI * .64);
  });

  def('box', 'knock', async (c) => {
    const B = L.box;
    // Clear the moving rim with the muzzle at the forward end of the swipe.
    await c.closeTo(B.x, B.z, 1.39);
    await c.line(0, () =>
      c.swipe(
        async () => {
          props.box.wob.kick(5);
          sfx('thud');
        },
        { dur: 1.2, hit: 0.5 }
      )
    );
    await c.rest(1);
  });

  // ---- the flowerpots
  const potOf = (c) => props.pots[c.hx > 0 ? 1 : 0];

  def('pots', 'sit', async (c) => {
    const pot = potOf(c);
    SOLIDS.exempt.add('pot' + (pot.dir > 0 ? 1 : 0));
    c.noFade('pots');
    const front = { x: pot.x, z: pot.z + 1.2 };
    if (pot.state !== 'up') await c.A(pot.restore());
    await c.go(front.x, front.z, { speed: 1.6 });
    await c.turn(Math.PI);
    pipWatch(c, pot.x, pot.z, { dist: 1.5, look: { x: pot.x, z: pot.z, pitch: -0.3 } });
    await c.line(0, async () => {
      await c.hop(pot.x, pot.z, pot.seatY, { dur: 0.8, arc: 0.55, face: Math.PI });
      pot.wob.kick(4);
      // lowers himself with great dignity, on top of the flowers
      const sq = (u) => (pot.squash = u);
      c.run(1.4, (u) => sq(u));
      P.mode = 'sit';
      P.express('proud');
      await c.wait(1.0);
      await c.enter();
    });
    await c.rest(1);
    await c.stand();
    c.run(0.8, (u) => (pot.squash = 1 - u));
    await c.hop(front.x, front.z, null, { dur: 0.8, arc: 0.55, face: Math.PI });
    pot.squash = 0;
    pot.wob.kick(3);
  });

  def('pots', 'knock', async (c) => {
    const pot = potOf(c);
    const dir = pot.dir;
    c.noFade('pots');
    if (pot.state === 'down') {
      // it is still on its side from the last time: he looks innocent about it
      await c.go(pot.x - dir * 1.1, pot.z + 0.15, { speed: 1.5 });
      await c.turn(c.start ? toward(P.pos.x, P.pos.z, pot.x + dir * 0.8, pot.z) : 0);
      P.lookAtPoint(cam.camera.position.x, cam.camera.position.z, 0.1);
      P.anim.slowBlink();
      await c.line(0, () => c.wait(1.4));
      await c.rest(1);
      return;
    }
    const sx = pot.x - dir * 1.25;
    const sz = pot.z + 0.05;
    await c.go(sx, sz, { speed: 1.6 });
    await c.turn(dir > 0 ? Math.PI / 2 : -Math.PI / 2);
    if (isAction(c, 0)) {
      // look at the pot, turn and look at the camera, push slowly, without breaking eye contact
      await c.line(0, async () => {
        c.look(pot.x, pot.z, 0.25);
        await c.wait(0.9);
        P.lookAtPoint(g.camera.position.x, g.camera.position.z, 0.05);
        P.express('proud');
        await c.wait(0.9);
        let falling = null;
        await c.swipe(
          async () => {
            falling = pot.knock(dir, { slow: true });
          },
          { dur: 2.0, hit: 0.5 }
        );
        await c.A(falling);
        await c.wait(0.4);
      });
    } else {
      // "It was like that when I got here." The pot goes over by itself; he does not look
      await c.line(0, async () => {
        P.look(-dir * 0.9, 0);
        P.anim.slowBlink();
        await c.wait(0.6);
        await c.A(pot.knock(dir, { slow: true }));
      });
    }
    P.look(0, 0);
    await c.rest(1);
  });

  // =========================================================================================== the bench and the trowel
  def('bench', 'sit', async (c) => {
    const Bn = L.bench;
    const seatY = 0.565;
    SOLIDS.exempt.add('bench');
    const base = { x: Bn.x + 1.15, z: Bn.z };
    await c.go(base.x, base.z, { speed: 1.5 });
    await c.turn(-Math.PI / 2);
    watchSeat(c, Bn.x + 0.9, Bn.z, { dist: 1.2, look: { x: Bn.x, z: Bn.z, pitch: -0.9 } });
    await c.line(0, async () => {
      await c.hop(Bn.x + 0.07, Bn.z, seatY, { dur: 0.75, arc: 0.4, face: -Math.PI / 2 });
      await c.turn(Math.PI, 0.1, 1.2);
      await c.settle('sit', Math.PI);
      await c.enter();
    });
    await c.rest(1);
    await c.stand();
    await c.hop(base.x, base.z, null, { dur: 0.8, arc: 0.4, face: Math.PI / 2 });
    await copySeat(c, Bn.x + .07, Bn.z, seatY, Math.PI);
  });

  def('bench', 'knock', async (c) => {
    const Bn = L.bench;
    const T = props.trowel;
    SOLIDS.exempt.add('bench');
    const base = { x: Bn.x + 1.15, z: Bn.z - 0.2 };
    await c.go(base.x, base.z, { speed: 1.5 });
    await c.turn(-Math.PI / 2);
    // up on the seat, facing the trowel at the far end
    await c.hop(Bn.x + 0.02, Bn.z - 0.55, 0.565, { dur: 0.75, arc: 0.4, face: -Math.PI / 2 });
    await c.turn(Math.PI, 0.15, 1.2);
    if (T.state !== 'bench') T.reset();
    await c.line(0, () =>
      c.swipe(
        async () => {
          c.bg(T.fall());
          sfx('tinkle');
        },
        { dur: 1.3, hit: 0.5 }
      )
    );
    await c.wait(0.6);
    // "Nobody saw." a look left, a look right
    P.look(-1.0, 0);
    await c.wait(0.5);
    P.look(1.0, 0);
    await c.wait(0.5);
    P.look(0, 0);
    await c.rest(1);
    await c.hop(base.x, base.z, null, { dur: 0.8, arc: 0.4, face: Math.PI / 2 });
  });

  // =========================================================================================== the water butt, the trough
  def('waterButt', 'sit', async (c) => {
    const T = L.trough;
    const bx = L.butt.x;
    const bz = L.butt.z;
    SOLIDS.exempt.add('butt');
    SOLIDS.exempt.add('trough');
    const rim = { x: T.x + T.hw - 0.05, z: T.z - T.hd };
    await c.go(rim.x, rim.z - 0.95, { speed: 1.6 });
    await c.turn(0);
    pipWatch(c, bx, bz - 1.3, { dist: 1.3, look: { x: bx, z: bz, pitch: -1.0 } });
    await c.line(0, async () => {
      await c.hop(rim.x, rim.z, 0.445, { dur: 0.62, arc: 0.4, face: toward(rim.x, rim.z, bx, bz) });
      await c.turn(toward(rim.x, rim.z, bx, bz));
      // the first try does not happen
      c.look(bx, bz, -0.6);
      await c.play('wiggle', { dur: 1.1 });
      P.look(0, 0);
      P.look(0.9, 0.1);
      P.anim.slowBlink();
      P.express('content');
      await c.wait(1.0);
      P.look(0, -0.4);
      await c.turn(toward(rim.x, rim.z, bx, bz));
      // the second does
      await c.play('wiggle', { dur: 0.7 });
      await c.hop(bx + 0.02, bz - 0.1, 2.426, { dur: 1.0, arc: 1.0, face: FACE_CAM });
      P.look(0, 0);
      props.puffs.emit(bx, 2.6, bz, 0, -1, 0.5, 0.5);
      await c.settle('sit', FACE_CAM, 'proud');
      await c.enter();
    });
    pip.look(0, -1.1);
    await c.rest(1);
    // somebody else's problem
    await c.wait(0.4);
    await c.stand();
    await c.hop(rim.x, rim.z, 0.445, { dur: 1.0, arc: 0.55, face: 0 });
    await c.hop(rim.x, rim.z - 0.95, null, { dur: 0.6, arc: 0.3, face: 0 });
  });

  def('waterButt', 'meow', async (c) => {
    const bx = L.butt.x;
    const bz = L.butt.z;
    const endZ = bz + 1.2;
    // Leave room for the muzzle and the returning wave in front of
    // the pipe. With his nose inside it the outward call doubles back.
    await c.go(bx, endZ + 1.21, { speed: 1.5, face: Math.PI });
    cam.setShot({ pos: [bx - 3.1, 1.45, endZ + .6], look: [bx, .68, endZ + .64], rate: 2.3, fit: [P] });
    await c.line(0, async () => {
      await c.meow('low', 1, .4, { target: { x: bx, y: .6, z: endZ } });
      await c.wait(0.5);
      // a larger, hollower Phoebus meows back
      await c.echo(bx, .6, endZ + .02, .8, .85, .78, 1250);
      P.express('worried');
      P.anim.earBackBoost = 0;
      await c.play('flinch', { dur: 0.7 });
      await c.wait(0.4);
    });
    P.express('proud');
    await c.rest(1);
  });

  def('trough', 'sit', async (c) => {
    c.noFade('trough');
    const T = L.trough;
    SOLIDS.exempt.add('trough');
    const rimX = T.x - T.hw - 0.06; // the cat's centre line sits just outside the cap's middle so a hind foot hangs over the water
    const z = T.z + 0.15;
    await c.go(rimX - 0.95, z, { speed: 1.5 });
    await c.turn(Math.PI / 2);
    pipWatch(c, T.x - 1.0, z + 1.2, { dist: 1.0, look: { x: rimX, z, pitch: -0.2 } });
    await c.line(0, async () => {
      await c.hop(rimX, z, 0.445, { dur: 0.7, arc: 0.4, face: FACE_CAM });
      await c.settle('sit', FACE_CAM);
      await c.enter();
      const a = P.anim;
      a.footLeg = 2;
      a.footAng = 0.06;
      a.footScale = 0.8;
      a.footDip = 1;
      await c.wait(0.75);
      world.trough.ripple(rimX + 0.2, z, 3);
      sfx('plop');
      P.express('startled');
      await c.wait(0.4);
      a.footShake = 1;
      sfx('shake');
      for (let k = 0; k < 4; k++) {
        g.droplets.spray(rimX + 0.25, 0.4, z, 6);
        sfx('splash', { volume: 0.6 });
        world.trough.ripple(rimX + 0.2, z, 2);
        await c.wait(0.65);
      }
      a.footShake = 0;
      a.footDip = 0;
      P.express('worried');
      await c.wait(0.6);
    });
    P.express('proud');
    await c.rest(1);
    await c.stand();
    await c.hop(rimX - 0.95, z, null, { dur: 0.7, arc: 0.4, face: Math.PI / 2 });
  });

  def('trough', 'knock', async (c) => {
    c.noFade('trough');
    c.cleanup(() => world.trough.showFace('phoebus', false));
    const T = L.trough;
    const n = (stage.counters.troughKnocks = (stage.counters.troughKnocks || 0) + 1);
    if (n === 2 && g.moments && !state.moments.frog) return g.moments.frog(c);
    const x = T.x - T.hw - 0.52;
    const z = T.z - 0.1;
    SOLIDS.exempt.add('trough');
    await c.go(x, z, { speed: 1.5 });
    await c.turn(Math.PI / 2);
    P.mode = 'rim';
    await c.wait(0.9);
    await c.line(0, async () => {
      world.trough.showFace('phoebus', true);
      P.look(0, 0.7);
      await c.patWater(1);
      await c.wait(0.5);
      P.express('curious');
      await c.patWater(.7);
      await c.wait(0.3);
      // harder, to teach it
      P.express('startled');
      await c.patWater(.9, true);
      await c.wait(0.9);
    });
    world.trough.showFace('phoebus', false);
    P.look(0, 0);
    P.mode = 'stand';
    P.express('proud');
    await c.wait(0.4);
    await c.rest(1);
  });

  // =========================================================================================== stones and steps
  def('steppingStone', 'sit', async (c) => {
    await groundSit(c, L.stone3.x, L.stone3.z, { hold: 0.7 });
  });

  def('sunPatch', 'sit', async (c) => {
    await groundSit(c, L.sunPatch.x, L.sunPatch.z, { hold: 2.4 });
  });

  def('flagstone', 'sit', async (c) => {
    await groundSit(c, -1.5, L.flagstone.z + 0.3, { hold: 1.0 });
  });

  def('shedStep', 'sit', async (c) => {
    const St = L.shedStep;
    SOLIDS.exempt.add('shedStep');
    // from the garden side; he turns toward the camera on the way up so his tail never swings through the shed wall
    const base = { x: St.x + 1.2, z: St.z - 0.25 };
    await c.go(base.x, base.z, { speed: 1.5 });
    await c.turn(-Math.PI / 2);
    await c.line(0, async () => {
      await c.hop(St.x + 0.1, St.z - 0.05, St.h, { dur: 0.6, arc: 0.3, face: FACE_CAM });
      await c.settle('sit', FACE_CAM);
      await c.enter();
      await c.wait(0.6);
    });
    await c.rest(1);
    await c.stand();
    await c.hop(base.x, base.z, null, { dur: 0.6, arc: 0.3, face: Math.PI / 2 });
  });

  def('shedStep', 'knock', async (c) => {
    const St = L.shedStep;
    SOLIDS.exempt.add('shedStep');
    await c.go(St.x + 0.62, St.z - 0.1, { speed: 1.5 });
    await c.turn(-Math.PI / 2);
    await c.line(0, async () => {
      P.mode = 'rim';
      await c.wait(0.9);
      await c.play('pat', { dur: 0.9 });
      await c.wait(0.3);
      P.mode = 'stand';
      await c.wait(0.4);
      // looks at the latch for some time
      P.look(-0.2, -0.45);
      await c.wait(1.6);
    });
    P.look(0, 0);
    await c.rest(1);
  });

  def('shedStep', 'meow', async (c) => {
    const St = L.shedStep;
    await c.go(St.x + 1.1, St.z, { speed: 1.5 });
    await c.turn(-Math.PI / 2);
    await c.line(0, () => c.meow('long', 1, 0.45, { x: -1, z: 0 }));
    await c.rest(1);
  });

  // =========================================================================================== the sprinkler and the hose
  def('sprinkler', 'sit', async (c) => {
    const S0 = g.sprinkler;
    SOLIDS.exempt.add('sprinkler');
    const base = c.standOff(S0.x, S0.z, 1.3);
    await c.go(base.x, base.z, { speed: 1.5 });
    await c.turn({ x: S0.x, z: S0.z });
    pipWatch(c, S0.x, S0.z, { dist: 1.9 });
    await c.line(0, async () => {
      await c.hop(S0.x, S0.z, 0.1, { dur: 0.7, arc: 0.35, face: FACE_CAM });
      c.run(0.5, (u) => (S0.squash = u));
      await c.settle('sit', FACE_CAM, 'proud');
      P.look(1.15, 0);
      P.anim.slowBlink();
      await c.enter();
      await c.wait(0.9);
    });
    await c.rest(1);
    P.look(0, 0);
    await c.stand();
    c.run(0.6, (u) => (S0.squash = 1 - u));
    await c.hop(base.x, base.z, null, { dur: 0.7, arc: 0.35, face: 0 });
  });

  def('sprinkler', 'knock', async (c) => {
    const S0 = g.sprinkler;
    await c.closeTo(S0.x, S0.z, 1.0);
    await c.line(0, async () => {
      await c.swipe(
        async () => {
          // the head spins, then it fires back
          c.run(0.6, (u) => (S0.droop = Math.sin(u * Math.PI) * 0.4));
          await c.wait(0.25);
          _v.set(P.pos.x, 0.8, P.pos.z);
          for (let k = 0; k < 34; k++) {
            const T = 0.28 + Math.random() * 0.1;
            const ex = _v.x + (Math.random() - 0.5) * 0.3;
            const ez = _v.z + (Math.random() - 0.5) * 0.3;
            const ey = _v.y + (Math.random() - 0.5) * 0.2;
            const sx = S0.x;
            const sz = S0.z;
            g.droplets.emit(sx, 0.4, sz, (ex - sx) / T, (ey - 0.4 + 4.9 * T * T) / T, (ez - sz) / T, T + 0.2, 0.05);
          }
          await c.wait(0.3);
          P.play('flinch', { dur: 0.7 });
          P.anim.wet = 1;
        },
        { dur: 1.2, hit: 0.5, variant: 'bat' }
      );
      await c.wait(0.3);
      P.express('startled');
      await c.play('shake');
      g.droplets.spray(P.pos.x, 0.6, P.pos.z, 20);
      P.express('proud');
    });
    await c.rest(1);
  });

  def('hose', 'sit', async (c) => {
    const hs = props.hose;
    const S0 = g.sprinkler;
    const idx = hs.nearest(c.hx, c.hz);
    const pt = hs.samples[idx];
    await c.go(pt.x, pt.z, { speed: 1.5 });
    await c.turn(FACE_CAM);
    pipWatch(c, pt.x, pt.z, { dist: 1.4, look: { x: pt.x, z: pt.z, pitch: 0.3 } });
    const running = S0.on || S0.level > 0.05;
    await c.line(0, async () => {
      await c.settle('sit', FACE_CAM, 'proud');
      await c.enter();
      // the hose swells behind him (upstream, toward the tap)
      hs.bulgeAt = Math.max(2, idx - 14);
      hs.bulge = 1;
      await c.wait(0.5);
      if (running) {
        cam.glance = { x: S0.x, z: S0.z };
        await c.wait(0.9);
        // the sprinkler coughs, droops, goes quiet
        for (let k = 0; k < 3; k++) {
          S0.on = false;
          sfx('sprinklerCough');
          S0.level = Math.min(S0.level, 0.4);
          c.run(0.3, (u) => (S0.droop = 0.2 * Math.sin(u * Math.PI)));
          await c.wait(0.28);
          S0.on = true;
          S0.level = Math.max(S0.level, 0.7);
          await c.wait(0.22);
        }
        S0.on = false;
        c.run(1.0, (u) => (S0.droop = 0.35 + 0.45 * u));
        await c.wait(1.2);
        state.route = 'hose';
        state.flags.hose = true;
        if (g.moments && active.play.moments.hoseVictory) g.moments.found('hoseVictory');
        cam.glance = null;
      }
    });
    await c.rest(1);
    await c.stand();
    hs.bulge = 0;
  });

  // =========================================================================================== the daffodil bed
  const daffoZ = (c) => clamp(c.hz, L.bed.z0 + 0.8, L.bed.z1 - 0.8);

  def('daffodils', 'sit', async (c) => {
    const zc = daffoZ(c);
    const base = { x: -5.3, z: zc };
    await c.go(base.x, zc, { speed: 1.5 });
    await c.turn(-Math.PI / 2);
    pipWatch(c, -5.2, zc + 1.2, { dist: 1.2, look: { x: -6.3, z: zc, pitch: 0 }, expr: 'worried' });
    await c.line(0, async () => {
      await c.go(-6.12, zc, { speed: 1.2 });
      await c.turn(Math.PI);
      const d = world.daff;
      d.flat.value.set(-6.12, zc - 0.1, 1.15, 0);
      c.run(1.6, (u) => (d.flat.value.w = u));
      await c.settle('lie', Math.PI, 'content');
      await c.enter();
      await c.wait(0.8);
    });
    await c.rest(1);
    P.mode = 'stand';
    await c.wait(0.5);
    await c.go(base.x, zc, { speed: 1.3 });
    // they stay flattened for a good while, then pick themselves up
    const d = world.daff;
    const z0 = d.flat.value.y;
    props.run(40, (u) => (d.flat.value.w = u < 0.6 ? 1 : 1 - (u - 0.6) / 0.4));
  });

  def('daffodils', 'knock', async (c) => {
    const zc = daffoZ(c);
    await c.go(-5.72, zc, { speed: 1.5 });
    await c.turn(-Math.PI / 2);
    const d = world.daff;
    const nod = (amp) => {
      c.run(2.2, (u) => {
        d.nod.value.set(-6.4, zc, 1.1, Math.sin(u * 15) * amp * (1 - u));
      });
    };
    await c.line(0, async () => {
      await c.swipe(
        async () => {
          nod(1.0);
        },
        { dur: 1.1, hit: 0.5, variant: 'bat' }
      );
      await c.wait(0.7);
      await c.swipe(
        async () => {
          nod(1.5);
        },
        { dur: 1.1, hit: 0.5, variant: 'bat' }
      );
      await c.wait(1.2);
      P.look(0.5, 0);
      P.express('curious');
    });
    P.look(0, 0);
    await c.rest(1);
  });

  // =========================================================================================== the gnome
  def('gnome', 'sit', async (c) => {
    const G = props.gnome;
    SOLIDS.exempt.add('gnome');
    if (G.state !== 'up') await c.A(G.stand());
    const base = { x: G.x + 1.25, z: G.z };
    await c.go(base.x, base.z, { speed: 1.5 });
    await c.turn(-Math.PI / 2);
    pipWatch(c, G.x + 0.8, G.z + 1.1, { dist: 1.2, look: { x: G.x, z: G.z, pitch: -0.5 } });
    await c.line(0, async () => {
      await c.hop(G.x, G.z, G.seatY, { dur: 0.75, arc: 0.55, face: FACE_CAM });
      c.run(0.5, (u) => (G.squash = u));
      G.wob.kick(3);
      await c.settle('sit', FACE_CAM, 'worried');
      await c.enter();
      for (let k = 0; k < 4; k++) {
        G.wob.kick(k % 2 ? 2.4 : -2.4);
        await c.wait(0.42);
      }
    });
    await c.rest(1);
    await c.stand();
    c.run(0.5, (u) => (G.squash = 1 - u));
    await c.hop(base.x, base.z, null, { dur: 0.7, arc: 0.55, face: Math.PI / 2 });
  });

  def('gnome', 'knock', async (c) => {
    const G = props.gnome;
    if (G.state === 'up') {
      // push him over: from the north, so he goes down toward the camera
      await c.go(G.x + 0.05, G.z + 1.05, { speed: 1.5 });
      await c.turn(Math.PI);
      await c.line(0, () =>
        c.swipe(
          async () => {
            c.bg(G.knock());
            sfx('thud');
          },
          { dur: 1.3, hit: 0.5 }
        )
      );
      await c.wait(1.2);
      await c.rest(1);
    } else {
      // stand him back up with his head
      const hat = _v.set(0, 0.62, 0.02).applyMatrix4(G.inner.matrixWorld);
      const hx = hat.x;
      const hz = hat.z;
      await c.go(hx + 0.05, hz - 0.75, { speed: 1.5 });
      await c.turn(0);
      await c.line(0, async () => {
        P.lookAtPoint(hx, hz, 0.45);
        await c.play('nod', { dur: 0.6 });
        c.run(0.4, (u) => P.anim.dive = u * 0.5);
        await c.A(G.stand());
        P.anim.dive = 0;
        P.look(0, 0);
        await c.wait(0.4);
      });
      await c.rest(1);
    }
  });

  // =========================================================================================== boots
  /** nudge Phoebus along his heading until his head is over (tx,tz) */
  const solveHeadOver = (tx, tz, tries = 10) => {
    const a = P.anim;
    const saved = [a.dive, a._dive];
    a.dive = 1;
    a._dive = 1;
    const sp = [];
    for (let i = 0; i < tries; i++) {
      P.root.position.set(P.pos.x, P.root.position.y, P.pos.z);
      a.update(0.0001, 0);
      P.root.updateMatrixWorld(true);
      const hd = P.rig.head;
      hd.getWorldPosition(_w);
      const dx = tx - _w.x;
      const dz = tz - _w.z;
      if (Math.hypot(dx, dz) < 0.015) break;
      P.pos.x += dx * 0.9;
      P.pos.z += dz * 0.9;
    }
    a.dive = saved[0];
    a._dive = saved[1];
  };

  def('boots', 'sit', async (c) => {
    const boot = props.boots[0];
    SOLIDS.exempt.add('boot0');
    const m = boot.mouth(new THREE.Vector3());
    const fz = m.z + 1.05;
    await c.go(m.x, fz, { speed: 1.5 });
    await c.turn(Math.PI);
    pipWatch(c, m.x, m.z, { dist: 1.5, look: { x: m.x, z: m.z, pitch: -0.3 } });
    await c.line(0, async () => {
      // face into the boot, and stay there
      const a = P.anim;
      a.dive = 1;
      P.mode = 'stand';
      await c.wait(0.7);
      solveHeadOver(m.x, m.z + 0.0);
      await c.wait(0.5);
      boot.wob.kick(2);
      await c.enter();
      await c.wait(0.8);
    });
    pip.faceToward(P.pos.x, P.pos.z);
    await c.rest(1);
    P.anim.dive = 0;
    await c.wait(0.6);
  });

  def('boots', 'knock', async (c) => {
    const boot = props.boots[1];
    SOLIDS.exempt.add('boot1');
    if (boot.state !== 'up') await c.A(boot.restore());
    const dx = boot.x - P.pos.x;
    const dz = boot.z - P.pos.z;
    const l = Math.hypot(dx, dz) || 1;
    const p = { x: boot.x + 0.05, z: boot.z + 1.05 }; // from the garden side
    await c.go(p.x, p.z, { speed: 1.5 });
    await c.turn({ x: boot.x, z: boot.z });
    await c.line(0, async () => {
      await c.swipe(
        async () => {
          c.bg(boot.knock(dx / l, dz / l));
          sfx('thud');
        },
        { dur: 1.2, hit: 0.5 }
      );
      await c.wait(1.0);
      // he looks at the stone as if it has let everyone down
      if (boot.stone.visible) P.lookAtPoint(boot.stone.position.x, boot.stone.position.z, 0.5);
      P.express('worried');
      await c.wait(1.3);
    });
    P.look(0, 0);
    P.express('proud');
    await c.rest(1);
  });

  // =========================================================================================== the sock
  def('sock', 'sit', async (c) => {
    const k = props.sock;
    await groundSit(c, k.x, k.z, { hold: 0.7, y: 0.05 });
  });

  def('sock', 'knock', async (c) => {
    const k = props.sock;
    const p = c.standOff(k.x, k.z, 0.8);
    await c.go(p.x, p.z, { speed: 1.5 });
    await c.turn({ x: k.x, z: k.z });
    await c.line(0, async () => {
      // pick it up
      P.anim.dive = 1;
      await c.wait(0.8);
      k.carried = true;
      sfx('squeak');
      P.rig.head.add(k.group);
      k.group.position.set(0, -0.12, P.rig.dims.headR * 1.0);
      k.group.rotation.set(1.2, 0, 0.3);
      k.group.scale.setScalar(0.85);
      P.anim.dive = 0;
      P.express('proud');
      // carry it to the middle of the lawn, howling around it
      const mid = { x: -0.9, z: 2.9 };
      pip.mode = 'stand';
      c.bg(c.pipTo(mid.x - 1.0, mid.z - 1.4, { speed: 2.6, face: mid }));
      await c.A(P.goTo(mid.x, mid.z, { speed: 2.0, tol: 0.15 }));
      await c.turn(FACE_CAM);
      await c.meow('desperate', 1, 0.5);
      await c.wait(0.3);
      // lets go of it, in the middle of the lawn
      P.rig.head.getWorldPosition(_v);
      P.rig.head.remove(k.group);
      g.scene.add(k.group);
      k.group.scale.setScalar(1);
      k.carried = false;
      k.place(P.pos.x + Math.sin(P.heading) * 0.85, P.pos.z + Math.cos(P.heading) * 0.85, 0.4);
      await c.wait(0.4);
    });
    await c.rest(1);
  });

  // =========================================================================================== the watering can
  def('wateringCan', 'knock', async (c) => {
    const can = props.can;
    SOLIDS.exempt.add('can');
    await c.go(can.x - 1.0, can.z, { speed: 1.5 });
    await c.turn(Math.PI / 2);
    pipWatch(c, can.x - 0.6, can.z + 1.4, { dist: 1.0, look: { x: can.x, z: can.z, pitch: 0 } });
    if (can.state === 'up') {
      await c.line(0, async () => {
        await c.swipe(
          async () => {
            c.bg(can.knock());
            sfx('thud');
            c.bg(c.wait(0.5).then(() => sfx('splash')));
            await c.wait(0.55);
            // it was full: out it comes, and the puddle spreads toward his feet
            props.puddle.set(can.x + 0.05, can.z);
            props.puddle.target = 1.3;
            const mouth = new THREE.Vector3();
            for (let k = 0; k < 40; k++) {
              can.mouthWorld(mouth);
              g.droplets.emit(mouth.x + 0.05, 0.25, mouth.z + (Math.random() - 0.5) * 0.2, 0.7 + Math.random() * 0.7, 0.6 + Math.random() * 0.8, (Math.random() - 0.5) * 0.9, 0.55, 0.05);
              await c.wait(0.045);
            }
          },
          { dur: 1.3, hit: 0.5 }
        );
        await c.wait(1.2);
        P.express('worried');
        await c.wait(0.8);
      });
      P.express('proud');
    } else {
      // "It's empty now. My work here is done."
      await c.line(0, async () => {
        P.look(0.9, 0.2);
        await c.wait(1.2);
      });
      P.look(0, 0);
    }
    await c.rest(1);
  });

  // =========================================================================================== the washing line
  def('washingLine', 'knock', async (c) => {
    const sh = props.line.shirt;
    const sx = 3.8;
    const sz = L.line.z - 1.02;
    SOLIDS.exempt.add('line');
    await c.go(sx, sz, { speed: 1.6 });
    await c.turn(0);
    P.mode = 'rim';
    await c.wait(0.9);
    await c.line(0, async () => {
      for (let round = 0; round < 3; round++) {
        await c.play('swipe', { variant: 'bat', dur: 0.55 });
        sh.sw.kick(-2.6 + round * 0.4);
        sfx('whoosh', { volume: 0.7 });
        await c.wait(0.55 + round * 0.1);
        sh.sw.kick(1.3);
        await c.play('flinch', { dur: 0.45 });
        await c.wait(0.25);
      }
      // wins on points
      P.mode = 'stand';
      P.express('proud');
      await c.wait(1.2);
    });
    await c.rest(1);
  });

  // =========================================================================================== the bucket
  const bong = (c, size = 1) => {
    props.bucket.bong(5 * size);
    sfx('bong');
    props.puffs.emit(L.bucket.x, 0.7, L.bucket.z, 0, -1, 0.5 * size, 0.55);
    g.ui.bubbles.show({ x: L.bucket.x, y: 0.75, z: L.bucket.z }, 'BONG', { kind: 'sound', dur: 0.9 });
  };

  def('bucket', 'sit', async (c) => {
    const K = L.bucket;
    const bk = props.bucket;
    SOLIDS.exempt.add('bucket');
    const base = c.standOff(K.x, K.z, 1.25);
    await c.go(base.x, base.z, { speed: 1.5 });
    await c.turn({ x: K.x, z: K.z });
    pipWatch(c, K.x, K.z, { dist: 1.7 });
    await c.line(0, async () => {
      await c.hop(K.x, K.z, bk.seatY, { dur: 0.7, arc: 0.4, face: FACE_CAM });
      await c.settle('sit', FACE_CAM, 'proud');
      bong(c);
      await c.enter();
      await c.wait(0.9);
      P.mode = 'stand';
      await c.wait(0.8);
      P.mode = 'sit';
      await c.wait(0.45);
      bong(c);
      await c.wait(0.7);
    });
    await c.rest(1);
    await c.stand();
    await c.hop(base.x, base.z, null, { dur: 0.7, arc: 0.4, face: toward(K.x, K.z, base.x, base.z) });
  });

  def('bucket', 'knock', async (c) => {
    const K = L.bucket;
    await c.closeTo(K.x, K.z, 1.12);
    await c.line(0, async () => {
      for (let k = 0; k < 2; k++) {
        await c.swipe(
          async () => {
            bong(c);
            c.bg(c.play('hop', { dur: 0.5 }));
            P.express('startled');
          },
          { dur: 0.8, hit: 0.55, variant: 'bat' }
        );
        await c.wait(0.8);
        P.express('proud');
      }
      // he has learned nothing
      P.look(0.8, 0);
      await c.wait(0.4);
      P.look(0, 0);
    });
    await c.rest(1);
  });

  def('bucket', 'meow', async (c) => {
    const K = L.bucket;
    const bk = props.bucket;
    await c.closeTo(K.x, K.z, 1.45);
    await c.line(0, async () => {
      // Leave a gap for the visible call between the lip and the lifted rim.
      bk.setLiftSide(P.pos.x - K.x, P.pos.z - K.z);
      bk.lift = 0.3;
      await c.wait(0.5);
      P.look(0, 0.5);
      const gap = { x: K.x, y: .12, z: K.z };
      for (let k = 0; k < 5; k++) {
        const pl = P.play('meow', { variant: 'low', dur: 0.8 });
        c.puff(P, .34, { target: gap }, .2);
        await c.wait((P.anim.action?.onsets?.[0] ?? .2) + .08);
        bk.bong(2.2);
        await c.A(pl);
        await c.wait(0.12);
      }
      bk.lift = 0;
      P.look(0, 0);
      await c.wait(0.4);
    });
    await c.rest(1);
  });

  // =========================================================================================== molehill
  def('molehill', 'sit', async (c) => {
    const m = props.mole;
    await c.go(m.x, m.z, { speed: 1.4 });
    await c.turn(FACE_CAM);
    await c.line(0, async () => {
      await c.settle('sit', FACE_CAM, 'content');
      await c.enter();
      await c.wait(0.4);
      // it rises a little. He rises with it, staring straight ahead
      m.rate = 1.2;
      m.kT = 2.1;
      P.anim.noBlink = true;
      P.look(0, 0);
      P.express('stunned');
      g.props.dirt.burst(m.x, 0.2, m.z, 10, 0, 0, 1.2);
      await c.wait(2.2);
      P.anim.noBlink = false;
      P.express('proud');
    });
    await c.rest(1);
    await c.stand();
    m.kT = 1;
    m.rate = 1.0;
  });

  def('molehill', 'knock', async (c) => {
    const m = props.molehill || props.mole;
    await c.closeTo(m.x, m.z, 1.0);
    await c.line(0, async () => {
      for (let k = 0; k < 3; k++) {
        await c.swipe(
          async () => {
            m.rate = 9;
            m.kT = 0.12;
            sfx('thud', { volume: 0.7 });
            props.dirt.burst(m.x, 0.15, m.z, 7, 0, 0, 1.5);
          },
          { dur: 0.9, hit: 0.5 }
        );
        await c.wait(0.5);
        // a moment later it is not flat
        m.rate = 3;
        m.kT = 1.5;
        props.dirt.burst(m.x, 0.2, m.z, 9, 0, 0, 1.6);
        P.express('stunned');
        await c.wait(k < 2 ? 0.7 : 1.0);
        P.express('proud');
      }
      m.kT = 1;
      m.rate = 1.2;
    });
    await c.rest(1);
  });

  def('molehill', 'meow', async (c) => {
    const m = props.mole;
    await c.closeTo(m.x, m.z, 1.2);
    await c.line(0, async () => {
      P.anim.listen = 1;
      await c.wait(0.4);
      await c.meow('low', 1, 0.35, { x: m.x - P.pos.x, z: m.z - P.pos.z });
      P.anim.listen = 0;
      m.rate = 3;
      m.kT = 1.15;
      await c.wait(0.4);
      m.kT = 1;
    });
    await c.rest(1);
  });

  // =========================================================================================== the ball
  const ballChase = async (c, vx, vz) => {
    // Pip is gone before it stops
    const b = props.ball;
    if (!c.pipOn) return;
    pip.mode = 'stand';
    pip.express('happy');
    c.bg(
      (async () => {
        const t0 = props.time;
        while (props.time - t0 < 4.5 && Math.hypot(b.vx, b.vz) > 0.25) {
          await c.A(pip.goTo(b.x, b.z, { speed: 6.4, tol: 0.4, arrive: 99 }));
        }
        pip.faceToward(b.x, b.z);
        await c.pplay('pounce');
        pip.express('happy');
      })()
    );
  };

  def('ball', 'knock', async (c) => {
    const b = props.ball;
    cam.glanceFn = (o) => {
      o.x = (P.pos.x + b.x) / 2;
      o.z = (P.pos.z + b.z) / 2;
    };
    const p = c.standOff(b.x, b.z, 0.9);
    await c.go(p.x, p.z, { speed: 1.5 });
    await c.turn({ x: b.x, z: b.z });
    const first = isAction(c, 0);
    await c.line(0, async () => {
      await c.swipe(
        async () => {
          const dx = b.x - P.pos.x;
          const dz = b.z - P.pos.z;
          const l = Math.hypot(dx, dz) || 1;
          b.kick((dx / l) * 3.6, (dz / l) * 3.6);
          sfx('kick');
          await ballChase(c);
        },
        { dur: 1.0, hit: 0.5, variant: 'bat' }
      );
      await c.wait(first ? 3.0 : 1.5);
    });
    if (!first && c.lines[1]) {
      // "Do it again!" and again
    }
    await c.rest(1);
    if (!first) {
      // and the second hit, for her
      const p2 = c.standOff(b.x, b.z, 0.9);
      await c.go(p2.x, p2.z, { speed: 1.5 });
      await c.turn({ x: b.x, z: b.z });
      await c.swipe(
        async () => {
          const dx = b.x - P.pos.x;
          const dz = b.z - P.pos.z;
          const l = Math.hypot(dx, dz) || 1;
          b.kick((dx / l) * 3.6, (dz / l) * 3.6);
          sfx('kick');
          await ballChase(c);
        },
        { dur: 1.0, hit: 0.5, variant: 'bat' }
      );
      await c.wait(2.2);
    }
  });

  def('ball', 'sit', async (c) => {
    const b = props.ball;
    cam.glanceFn = (o) => {
      o.x = (P.pos.x + b.x) / 2;
      o.z = (P.pos.z + b.z) / 2;
    };
    await c.line(0, async () => {
      for (let k = 0; k < 4; k++) {
        const p = c.standOff(b.x, b.z, 0.35, P.pos);
        await c.go(p.x, p.z, { speed: 1.8, tol: 0.1 });
        await c.turn({ x: b.x, z: b.z }, 0.2, 0.8);
        P.mode = 'sit';
        await c.wait(0.45);
        if (k < 3) {
          // the ball has other ideas
          const dx = b.x - P.pos.x;
          const dz = b.z - P.pos.z;
          const l = Math.hypot(dx, dz) || 1;
          const sd = k % 2 ? 1 : -1;
          b.kick((dx / l) * 1.3 + -dz / l * sd * 1.6, (dz / l) * 1.3 + dx / l * sd * 1.6);
          P.mode = 'stand';
          P.express('stunned');
          await c.wait(0.9);
          P.express('proud');
        } else {
          // it takes four attempts and he pretends it took one
          b.held = true;
          b.vx = b.vz = 0;
          b.x = P.pos.x - Math.sin(P.heading) * 0.0;
          b.z = P.pos.z - Math.cos(P.heading) * 0.0;
          c.run(0.4, (u) => (b.squash = u));
          P.express('proud');
          await c.enter();
          await c.wait(1.0);
        }
      }
    });
    await c.rest(1);
    await c.stand();
    c.run(0.4, (u) => (b.squash = 1 - u));
    b.held = false;
    b.kick(P.pos.x - b.x > 0 ? -0.6 : 0.6, 0.4);
  });

  // =========================================================================================== the wheelbarrow
  def('wheelbarrow', 'sit', async (c) => {
    const W = props.barrow;
    SOLIDS.exempt.add('barrow');
    const base = { x: W.x - 1.45, z: W.z };
    await c.go(base.x, base.z, { speed: 1.5 });
    await c.turn(Math.PI / 2);
    pipWatch(c, W.x - 1.0, W.z - 1.2, { dist: 1.2, look: { x: W.x, z: W.z, pitch: -0.2 } });
    const seat = new THREE.Vector3();
    await c.line(0, async () => {
      W.seatPoint(seat);
      await c.hop(seat.x, seat.z, seat.y, { dur: 0.8, arc: 0.5, face: Math.PI / 2 });
      // turns round three times
      const h0 = P.heading;
      P.collide = false;
      await c.run(2.4, (u) => {
        const e = u * u * (3 - 2 * u);
        P.heading = h0 + e * Math.PI * 6;
        P.faceTarget = P.heading;
      });
      P.heading = ((P.heading % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      await c.turn(FACE_CAM);
      await c.settle('sit', FACE_CAM, 'proud');
      await c.enter();
      // and the barrow tips, very slowly, onto its nose; he goes with it
      const track = (u) => {
        W.seatPoint(seat);
        P.pos.x = seat.x;
        P.pos.z = seat.z;
        P.supportY = seat.y;
        P.tiltX = -W.tilt;
      };
      c.cleanup(() => (P.tiltX = 0));
      await c.run(3.6, (u) => {
        const e = u * u * (3 - 2 * u);
        W.tilt = 0.5 * e;
        track(u);
      });
      await c.run(0.5, track);
    });
    await c.rest(1);
    // out again
    P.express('proud');
    await c.run(0.6, (u) => {
      W.seatPoint(seat);
      P.pos.x = seat.x;
      P.pos.z = seat.z;
      P.supportY = seat.y;
      P.tiltX = -W.tilt * (1 - u);
    });
    P.tiltX = 0;
    await c.stand();
    await c.hop(base.x, base.z, null, { dur: 0.8, arc: 0.5, face: Math.PI / 2 });
    await c.run(1.4, (u) => (W.tilt = 0.5 * (1 - u * u * (3 - 2 * u))));
    W.wob.kick(3);
  });

  // =========================================================================================== the snail
  def('snail', 'knock', async (c) => {
    const sn = props.snail;
    SOLIDS.exempt.add('trough');
    const x = sn.x;
    const z = L.trough.z + L.trough.hd + 0.88;
    await c.go(x, z, { speed: 1.5 });
    await c.turn(Math.PI);
    pipWatch(c, x + 0.8, z + 0.1, { dist: 0.9, look: { x: sn.x, z: sn.z, pitch: 0.4 } });
    P.mode = 'rim';
    await c.wait(0.9);
    await c.line(0, async () => {
      P.look(0, 0.5);
      await c.play('pat', { dur: 0.7 });
      sn.target = 1;
      sfx('plop', { volume: 0.5 });
      await c.wait(0.6);
    });
    P.mode = 'sit';
    P.look(0, 0.35);
    if (c.pipOn) {
      pip.mode = 'sit';
      pip.lookAtPoint(sn.x, sn.z, 0.5);
    }
    await c.line(1);
    await c.line(2);
    // they wait. The snail does not come out. They are still waiting.
    await c.line(3, async () => {
      P.anim.slowBlink();
      await c.wait(3.6);
      P.anim.slowBlink();
      await c.wait(1.6);
    });
    P.look(0, 0);
    P.mode = 'stand';
    sn.target = 0;
  });

  // =========================================================================================== the fence, the gap, the knothole
  def('fenceGap', 'meow', async (c) => {
    const G = L.fenceGap;
    await c.go(-6.0, G.z, { speed: 1.4 });
    await c.turn(-Math.PI / 2);
    await c.line(0, async () => {
      P.look(0, 0.45);
      await c.meow('low', 1, 0.28, { x: -1, z: 0 });
      P.anim.listen = 1;
      await c.wait(1.8);
      P.anim.listen = 0;
    });
    P.look(0, 0);
    await c.rest(1);
  });

  def('knothole', 'meow', async (c) => {
    const K = L.knothole;
    const hole = { x: K.x, y: K.y, z: L.zFar - .08 };
    await c.go(K.x, hole.z - 1.3, { speed: 1.4, face: 0 });
    cam.setShot({ pos: [K.x - 2.6, 1.32, hole.z - .94], look: [K.x, .68, hole.z - .62], rate: 2.3, fit: [P] });
    await c.line(0, async () => {
      P.look(0, 0.25);
      await c.meow('low', 1, .3, { target: hole });
      await c.wait(0.9);
      g.ui.bubbles.show({ x: K.x, y: 1.0, z: 14.2 }, 'cluck', { kind: 'sound', dur: 1.2 });
      props.puffs.emit(hole.x, hole.y, hole.z, 0, -1, .35, .8);
      await c.wait(1.2);
    });
    P.look(0, 0);
    await c.rest(1);
  });

  def('fence', 'knock', async (c) => {
    const p = c.standOff(c.hx, c.hz, 1.0);
    await c.go(p.x, p.z, { speed: 1.5 });
    await c.turn({ x: c.hx, z: c.hz });
    await c.line(0, () => c.swipe(null, { dur: 1.7, hit: 0.55 }));
    await c.rest(1);
  });

  // =========================================================================================== the cat flap, the window
  def('catFlap', 'knock', async (c) => {
    const fl = world.flap;
    await c.go(0.05, -11.1, { speed: 1.4 });
    await c.turn(Math.PI);
    await c.line(0, async () => {
      fl.free = true;
      fl.target = 0;
      await c.swipe(
        async () => {
          fl.v = -5.5; // pushed in
          sfx('flap');
          await c.wait(0.55);
          fl.v = Math.max(fl.v, 7); // it swings out and keeps going
          sfx('flap');
          await c.wait(0.35);
          c.bg(c.play('flinch', { dur: 0.8 }));
          P.express('startled');
        },
        { dur: 1.1, hit: 0.5, variant: 'bat' }
      );
      await c.wait(1.2);
      fl.free = false;
      P.express('proud');
    });
    await c.rest(1);
  });

  def('catFlap', 'meow', async (c) => {
    c.voiceFrom = { x: 0, y: 1.2, z: -11.9 };
    await c.go(0.05, -10.5, { speed: 1.4 });
    await c.turn(Math.PI);
    await c.line(0, async () => {
      // the full Dinner Song: three syllables, and the wobble
      const pl = P.play('meow', { variant: 'song', dur: 2.3 });
      for (const t of [.5, .95, 1.4]) c.puff(P, .5, null, t);
      await c.A(pl);
    });
    await c.rest(1);
  });

  def('window', 'meow', async (c) => {
    const wx = c.hx > 0 ? 4.6 : -4.6;
    c.voiceFrom = { x: wx, y: 2.4, z: -11.9 };
    await c.go(wx, -10.2, { speed: 1.5 });
    await c.turn(Math.PI);
    await c.line(0, async () => {
      P.look(0, -0.9);
      await c.meow('desperate', 2, 0.5);
    });
    P.look(0, 0);
    await c.rest(1);
  });

  // =========================================================================================== the pear tree
  def('pearTree', 'knock', async (c) => {
    const T = L.tree;
    const p = c.standOff(T.x, T.z, 1.0);
    await c.go(p.x, p.z, { speed: 1.5 });
    await c.turn({ x: T.x, z: T.z });
    pipWatch(c, p.x + 0.5, p.z - 0.5, { dist: 1.0, look: { x: T.x, z: T.z, pitch: -0.5 } });
    const petal = props.petal.mesh;
    await c.line(0, async () => {
      P.mode = 'rim';
      await c.wait(0.9);
      await c.play('pat', { dur: 0.7 });
      // one petal comes down and lands on his nose
      const p0 = { x: T.x + 0.1, y: 3.2, z: T.z - 0.5 };
      petal.visible = true;
      c.bg(c.wait(2.2).then(() => sfx('petal')));
      props.petal.reset && 0;
      P.rig.head.getWorldPosition(_v);
      const nx = _v.x;
      const nz = _v.z;
      const ny = _v.y + 0.05;
      await c.run(2.2, (u) => {
        petal.position.set(lerp(p0.x, nx, u) + Math.sin(u * 14) * 0.2 * (1 - u), lerp(p0.y, ny, u * u), lerp(p0.z, nz, u) + Math.cos(u * 11) * 0.12 * (1 - u));
        petal.rotation.set(u * 9, u * 5, u * 7);
      });
      P.rig.head.add(petal);
      petal.position.set(0, P.rig.dims.headR * 0.3, P.rig.dims.headR * 1.2);
      petal.rotation.set(0.5, 0, 0);
      P.anim.cross = 1;
      P.look(0, 0.2);
      P.mode = 'stand';
      await c.wait(2.4);
    });
    // it drops off
    P.rig.head.remove(petal);
    petal.visible = false;
    g.scene.add(petal);
    P.anim.cross = 0;
    P.look(0, 0);
    await c.rest(1);
  });

  // =========================================================================================== birds
  const smallBirds = () => g.birds.birds.filter((b) => !['robin', 'blackbird', 'woodPigeon'].includes(b.sp.id));
  const chatterAt = (c, bird, text) => {
    g.ui.bubbles.show(P, text, { kind: 'sound', dur: 1.7 });
  };

  def('robin', 'meow', async (c) => {
    const b = c.h.def.bird;
    await c.turn({ x: b.pos.x, z: b.pos.z });
    await c.line(0, async () => {
      g.ui.bubbles.show(P, 'ek-ek-ek-ek', { kind: 'sound', dur: 1.7 });
      const pl = P.play('meow', { variant: 'chatter', dur: 1.7 });
      for (let k = 1; k <= 4; k++) c.puff(P, .3, { target: b.pos, duration: .28 }, .3 * k);
      await c.A(pl);
      await c.wait(0.5);
    });
    await c.rest(1);
  });

  def('blackbird', 'meow', async (c) => {
    const b = c.h.def.bird;
    await c.turn({ x: b.pos.x, z: b.pos.z });
    await c.line(0, async () => {
      await c.meow('long', 1, 0.45, { x: b.pos.x - P.pos.x, z: b.pos.z - P.pos.z });
      b.scare(P); // leaves, shouting
      await c.wait(1.2);
      P.express('startled');
      await c.wait(0.7);
    });
    P.express('proud');
    await c.rest(1);
  });

  def('woodPigeon', 'meow', async (c) => {
    const b = c.h.def.bird;
    await c.turn({ x: b.pos.x, z: b.pos.z });
    await c.line(0, async () => {
      await c.meow('long', 1, 0.45, { x: b.pos.x - P.pos.x, z: b.pos.z - P.pos.z });
      // the pigeon thinks about it for four seconds
      await c.wait(4.0);
      b.scare(P);
      await c.wait(1.4);
    });
    await c.rest(1);
  });

  def('smallBirds', 'meow', async (c) => {
    const b = c.h.def.bird;
    await c.turn({ x: b.pos.x, z: b.pos.z });
    await c.line(0, async () => {
      g.ui.bubbles.show(P, 'Ek-ek-ek', { kind: 'sound', dur: 1.4 });
      const pl = P.play('meow', { variant: 'chatter', dur: 1.4 });
      for (let k = 1; k <= 3; k++) c.puff(P, .3, { target: b.pos, duration: .28 }, .3 * k);
      await c.A(pl);
      // they all go up at once
      for (const sb of smallBirds()) if (sb.state !== 'flying') sb.scare(P);
      b.state !== 'flying' && b.scare(P);
      await c.wait(0.5);
      // he counts them: a different number each time
      for (let k = 0; k < 4; k++) {
        P.look((Math.random() - 0.5) * 1.6, -0.3 - Math.random() * 0.3);
        await c.wait(0.45);
      }
      P.look(0, 0);
    });
    await c.rest(1);
  });

  // =========================================================================================== Pip
  def('pip', 'sit', async (c) => {
    await c.turn({ x: pip.pos.x, z: pip.pos.z });
    pip.faceToward(P.pos.x, P.pos.z);
    await c.line(0, async () => {
      pip.express('curious');
      await c.wait(0.4);
      await c.play('wiggle', { dur: 0.8 }); // he considers it
      pip.express('worried');
      pip.anim.listen = 1;
      await c.wait(0.4);
    });
    pip.anim.listen = 0;
    pip.express('curious');
    await c.rest(1);
    P.express('proud');
  });

  def('pip', 'knock', async (c) => {
    const p = c.standOff(pip.pos.x, pip.pos.z, 0.95);
    await c.go(p.x, p.z, { speed: 1.6 });
    await c.turn({ x: pip.pos.x, z: pip.pos.z });
    pip.faceToward(P.pos.x, P.pos.z);
    await c.line(0, () =>
      c.swipe(
        async () => {
          pip.anim.lean = 0;
          pip.express('stunned');
          c.bg(c.pplay('nod', { dur: 0.6 }));
        },
        { dur: 1.3, hit: 0.5 }
      )
    );
    pip.express('curious');
    await c.rest(1);
  });

  def('pip', 'meow', async (c) => {
    const p = c.standOff(pip.pos.x, pip.pos.z, 1.15);
    await c.go(p.x, p.z, { speed: 1.6 });
    await c.turn({ x: pip.pos.x, z: pip.pos.z });
    pip.faceToward(P.pos.x, P.pos.z);
    if (isAction(c, 0)) {
      await c.line(0, async () => {
        for (let k = 0; k < 3; k++) {
          const pl = P.play('meow', { variant: 'short', dur: 1.0 });
          c.puff(P, .4, { listener: pip }, .25);
          await c.A(pl);
          const pp = pip.play('meow', { variant: 'tiny', dur: 0.9 });
          c.puff(pip, .28, { listener: P }, .2);
          await c.A(pp);
          await c.wait(0.15);
        }
      });
      await c.rest(1);
    } else {
      await c.line(0, async () => {
        const pl = P.play('meow', { variant: 'short', dur: 0.9 });
        c.puff(P, .35, { listener: pip }, .25);
        await c.A(pl);
      });
      await c.rest(1);
    }
  });

  // =========================================================================================== the lump (Mister Mouse)
  const mouseScene = async (c) => {
    if (g.moments) await g.moments.misterMouse(c);
  };
  def('lump', 'look', mouseScene);
  def('lump', 'knock', mouseScene);

  // =========================================================================================== Summer: the lolly stick under the lounger
  /** a small pale thing under the sun lounger: Look, and Pip carries it off as treasure for the rest of the afternoon */
  def('lollyStick', 'look', async (c) => {
    const stick = g.summerGarden.lounger.things.lollyStick;
    foundMoment(g, 'lollyStick');
    c.lines = active.play.moments.lollyStick.lines;
    c.look(stick.position.x, stick.position.z, 0.2);
    await c.wait(0.4);
    // 0 (action): Pip trots over and takes it up in her mouth
    await c.line(0, async () => {
      if (c.pipOn) {
        const sp = c.pipSpot(stick.position.x, stick.position.z, 1, 0.75);
        await c.pipTo(sp.x, sp.z, { speed: 3, face: { x: stick.position.x, z: stick.position.z }, expr: 'curious' });
        pip.anim.dive = 1;
        await c.wait(0.7);
        pip.rig.head.attach(stick);
        stick.position.set(0, -pip.dims.headR * 0.2 / pip.bodyScale, pip.dims.headR * 1.05 / pip.bodyScale);
        stick.rotation.set(0.2, Math.PI / 2, 0);
        state.flags.pipCarriesStick = true;
        pip.anim.dive = 0;
        pip.express('proud');
      } else await c.wait(0.8);
    });
    await c.rest(1);
  });

  // =========================================================================================== Summer: the Kick (catmint, Mister Mouse) and Pip's first
  /** Phoebus takes the thing (a catmint stalk, or Mister Mouse) in both front paws, flops over and kicks it */
  const kickGrab = async (c, prop, holdWith) => {
    P.anim.dive = 1;
    await c.wait(0.5);
    P.anim.dive = 0;
    g.fx.holdInPaws(prop, holdWith, prop === g.fx.stalk ? 0.35 : 0.2);
    P.express('stunned');
    const k = P.play('kick', { variant: 'short', dur: 3.8 });
    for (const t0 of [0.95, 2.05, 2.9]) c.wait(t0).then(() => sfx('kick', { volume: 0.85 })).catch(() => {});
    await c.A(k);
    P.express('proud');
  };
  /** Pip's first Kick (moment `firstKick`): she grabs it, rolls over, kicks, kicks herself on the chin and looks astonished */
  const pipFirstKick = async (c, prop, put) => {
    if (state.moments.firstKick || !state.arts.kick || !c.pipOn) return;
    foundMoment(g, 'firstKick');
    const lines = active.play.moments.firstKick.lines;
    c.lines = lines;
    // she comes over; the camera takes both of them in
    cam.glanceFn = (out) => {
      out.x = P.pos.x + (pip.pos.x - P.pos.x) * 1.6;
      out.z = P.pos.z + (pip.pos.z - P.pos.z) * 1.6;
    };
    c.cleanup(() => (cam.glanceFn = null));
    const spot = put();
    await c.A(pip.goTo(spot.x, spot.z, { speed: 3, tol: 0.1 }));
    pip.faceToward(spot.fx, spot.fz);
    pip.express('curious');
    await c.wait(0.4);
    // line 0 (action): she grabs it, rolls over and kicks; the back feet are a blur, one lands on her chin
    await c.line(0, async () => {
      pip.anim.dive = 1;
      await c.wait(0.45);
      pip.anim.dive = 0;
      g.fx.holdInPaws(prop, [pip], prop === g.fx.stalk ? 0.35 : 0.2);
      pip.express('stunned');
      const burst = () => sfx('kick', { volume: .7, pitch: 1.3 });
      await c.A(copyKick(g, g.pip, state.kickGaps ?? [470, 410], burst, c.wait, () => {
        g.fx.holdInPaws(null);
        sfx('squeak', { volume: 0.6 });
      }));
      pip.express('stunned');
    });
    P.faceToward(pip.pos.x, pip.pos.z);
    P.express('proud');
    await c.line(1, async () => {
      P.anim.slowBlink();
      await c.wait(0.4);
    });
    await c.line(2, async () => {
      pip.express('happy');
      pip.play('hop', { dur: 0.5 });
    });
    await c.line(3, async () => {
      P.look(0.5, 0);
      P.anim.slowBlink();
    });
    P.look(0, 0);
    pip.express('happy');
  };
  const letGo = (prop) => {
    g.fx.holdInPaws(null);
    if (prop === g.fx.stalk) g.fx.stalkLay(P.pos.x + 0.7, P.pos.z + 0.4, 0.8);
  };
  def('catmintPatch', 'kick', async (c) => {
    const st = g.fx.stalk;
    if (!st.visible) g.fx.stalkLay(c.hx + 0.9, c.hz - 1.3, 0.4);
    // the patch itself is the herb bed: he does it on the path beside it, with the fallen stalk
    const at = { x: st.position.x - 0.55, z: Math.min(st.position.z - 0.25, c.hz - 1.2) };
    await c.go(at.x, at.z, { speed: 1.7 });
    await c.turn({ x: st.position.x, z: st.position.z });
    if (g.toys && g.chapterDef.id === 'summer' && state.arts.kick) {
      // (Summer, once the Kick is taught: the player kicks it, a tap a burst: the Kick toy; then the line, as a verdict)
      const demo = await c.A(g.toys.kick({ hold: st, idleEnd: 4 }));
      if (c.pipOn && demo.watched) g.habits.learnKick(demo);
      await c.line(0);
    } else await c.line(0, () => kickGrab(c, st, [P]));
    letGo(st);
    await c.rest(1);
    await pipFirstKick(c, st, () => {
      g.fx.stalkLay(P.pos.x + 1.3, P.pos.z + 0.3, 0.8);
      return { x: P.pos.x + 1.6, z: P.pos.z + 0.9, fx: P.pos.x + 1.3, fz: P.pos.z + 0.3 };
    });
    g.fx.stalkLay(P.pos.x + 1.0, P.pos.z + 0.4, 1.0);
  });
  def('misterMouse', 'kick', async (c) => {
    const mouse = props.mouse;
    // Mister Mouse is in Pip's care: he takes him in both arms for the full treatment
    const mg = mouse.group;
    g.moments.mouseHold = true;
    g.scene.attach(mg);
    mouse.state = 'held';
    await c.go(mg.position.x - 0.8, mg.position.z - 0.5, { speed: 1.7 });
    await c.turn({ x: mg.position.x, z: mg.position.z });
    await c.line(0, () => kickGrab(c, mg, [P]));
    g.fx.holdInPaws(null);
    mg.position.set(P.pos.x + 0.8, world.heightAt(P.pos.x + 0.8, P.pos.z) + 0.102, P.pos.z + 0.3);
    mg.rotation.set(0, 0.6, 0);
    await c.rest(1);
    await pipFirstKick(c, mg, () => ({ x: mg.position.x + 1.1, z: mg.position.z + 0.5, fx: mg.position.x, fz: mg.position.z }));
    mg.rotation.set(0, 0.6, 0);
    mouse.state = 'down';
    g.moments.mouseHold = false;
  });

  addSummerScripts({ def, g, P, pip, props, world, cam, pipWatch, REACH });
  addTenderScripts({ def, g, P, pip, props, world, cam, pipWatch, REACH });
  // Autumn has its own table: Pip does the verbs, and many of its things share a name with Spring's or Summer's (the bench, the box)
  // Winter has its own table too (its things share names with the others': the bench, the box, the sprinkler)
  S.byChapter = { autumn: buildAutumnScripts({ g, P, props, world, cam, stage }), winter: buildWinterScripts({ g, P, pip, props, world, cam, stage, main: S }) };

  return S;
}
