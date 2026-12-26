import * as THREE from 'three';
import { active } from '../chapters/active.js';
import { LAYOUT as L } from '../world/layout.js';
import { state, leadingStyle } from './state.js';
import { foundMoment, momentDef } from './register.js';
import { CANCEL } from './stage.js';
import { clamp, lerp, damp } from '../util/geo.js';
import { snd } from './sound.js';

const FACE_CAM = Math.PI - 0.3;
const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const SEATED = ['sit', 'lie', 'curl', 'flop', 'sleep'];

/**
 * One-off discoveries ("moments"), the ambient chatter between the cats, and Pip carrying Mister Mouse.
 * Each moment fires once per playthrough, counts, and shows a small toast with its title.
 */
export function createMoments(g, stage) {
  const { phoebus: P, pip, props, world, cam, ui } = g;
  const dlg = ui.dialogue;
  const M = { busy: false, pending: null, lastEnd: -99, armed: null, chat: { i: 0, idle: 0, run: null, done: new Set() } };

  M.found = (id) => foundMoment(g, id);

  const sprinklerOn = () => g.sprinkler.on || g.sprinkler.level > 0.03;
  // Spring's chatter runs in its free-play beats; a later chapter's script sets `g.chatterOk` while the player is free to roam
  const beatOk = () => (active.id === 'spring' ? /^(2|3|5)/.test(state.beat) : !!g.chatterOk) && g.mode === 'play';
  const free = (ignoreOrder = false) => g.mode === 'play' && !stage.busy && !M.busy && !ui.dialogue.visible && !M.chat.run && g.time - M.lastEnd > 4 && !ui.book.isOpen && beatOk() && (ignoreOrder || !g.input.order) && P.frozen <= 0;

  /** play a moment as a light scene: control is suspended only for as long as it takes */
  const play = async (id, fn, opts = {}) => {
    if (state.moments[id]) return;
    M.busy = true;
    M.found(id);
    const lines = momentDef(id).lines;
    const lns = Array.isArray(lines) ? lines : lines[leadingStyle()];
    try {
      await stage.scene((c) => fn(c, lns), { lines: lns, unprompted: true, name: id, ...opts });
    } finally {
      M.busy = false;
      M.lastEnd = g.time;
    }
  };

  // ----------------------------------------------------------------------------------------- Mister Mouse
  M.misterMouse = async (c) => {
    if (state.moments.misterMouse) {
      // already found: the lump is just a heap of soil
      await c.all();
      return;
    }
    const lump = props.lump;
    const mouse = props.mouse;
    const lines = active.play.moments.misterMouse.lines;
    M.found('misterMouse');
    c.lines = lines;
    c.voiceFrom = { x: 0, y: 1, z: -11.9 };
    // Pip waits out on the lawn, watching
    if (c.pipOn) c.bg(c.pipTo(-4.9, L.lump.z + 0.5, { speed: 3.4, face: { x: L.lump.x, z: L.lump.z }, expr: 'curious' }));
    await c.go(-6.05, L.lump.z, { speed: 1.3 });
    await c.turn(-Math.PI / 2);
    // 0: something grey; he digs. He stops. He digs much faster.
    await c.line(0, async () => {
      P.lookAtPoint(L.lump.x, L.lump.z, 0.4);
      const dig = (variant, dur, n) => {
        const pl = P.play('dig', { variant, dur });
        const t0 = props.time;
        c.bg(
          (async () => {
            for (let k = 0; k < n; k++) {
              await c.wait(dur / n);
              props.dirt.burst(L.lump.x + 0.1, 0.25, L.lump.z, 4, 1.8, (Math.random() - 0.5) * 1.4, 1.2);
            }
          })()
        );
        return pl;
      };
      await c.A(dig('normal', 1.4, 5));
      lump.k = 0.55;
      P.anim.listen = 0;
      await c.wait(0.2);
      // he stops
      P.express('curious');
      await c.wait(0.55);
      P.express('startled');
      await c.A(dig('fast', 1.7, 14));
      lump.k = 0.15;
      // up it comes
      mouse.show();
      mouse.carrier = null;
      props.mouse.group.position.set(L.lump.x, 0.2, L.lump.z);
      props.mouse.group.rotation.set(0, Math.PI / 2, 0);
      await c.wait(0.5);
    });
    // 1: Mister Mouse. I thought you'd gone.
    await c.line(1, async () => {
      lump.gone = true;
      mouse.group.parent !== g.scene && g.scene.add(mouse.group);
      P.look(0, 0.5);
      // he takes him by one ear
      P.rig.head.attach(mouse.group);
      mouse.group.position.set(0, -P.rig.dims.headR * 0.5, P.rig.dims.headR * 1.0);
      mouse.group.rotation.set(1.15, 0, 0);
      mouse.carrier = P;
      mouse.state = 'carried';
      P.express('content');
      P.anim.slowBlink();
      await c.wait(1.0);
    });
    // 2: he carries Mister Mouse out of the flowerbed by one ear
    await c.line(2, async () => {
      cam.glance = null;
      P.look(0, 0);
      await c.go(-5.0, L.lump.z + 0.15, { speed: 1.5 });
      await c.turn(Math.PI / 2);
      P.express('proud');
    });
    await c.line(3);
    await c.line(4);
    // 5: he puts Mister Mouse down in front of her. Pip picks him up.
    await c.line(5, async () => {
      pip.faceToward(P.pos.x, P.pos.z);
      const gx = P.pos.x + Math.sin(P.heading) * 0.7;
      const gz = P.pos.z + Math.cos(P.heading) * 0.7;
      P.look(0, 0.5);
      P.anim.dive = 0.5;
      await c.wait(0.7);
      g.scene.attach(mouse.group);
      mouse.state = 'down';
      mouse.group.position.set(gx, world.heightAt(gx, gz) + 0.11, gz);
      mouse.group.rotation.set(0, P.heading + Math.PI / 2, 0);
      mouse.carrier = null;
      P.anim.dive = 0;
      P.look(0, 0);
      await c.wait(0.5);
      // Pip comes and picks him up
      if (c.pipOn) {
        await c.A(pip.goTo(gx - Math.sin(P.heading) * 0.0 + 0.0, gz + 0.45, { speed: 2.0, tol: 0.1 }));
        pip.faceToward(gx, gz);
        pip.anim.dive = 1;
        await c.wait(0.6);
        pip.anim.dive = 0;
      }
      state.flags.pipCarriesMouse = true;
      M.mouseState = null;
      mouse.state = 'down';
      await c.wait(0.4);
    });
    lump.k = 0.3;
  };

  // ----------------------------------------------------------------------------------------- the frog (knock the trough twice)
  M.frog = async (c) => {
    const T = L.trough;
    const frog = props.frog.group;
    M.found('frog');
    c.lines = active.play.moments.frog.lines;
    const x = T.x - T.hw - 0.52;
    await c.go(x, T.z - 0.2, { speed: 1.5 });
    await c.turn(Math.PI / 2);
    P.mode = 'rim';
    await c.wait(0.8);
    world.trough.showFace('phoebus', true);
    await c.line(0, async () => {
      P.look(0, 0.7);
      await c.patWater(.8);
      await c.wait(0.3);
      // a frog comes out at head height
      frog.visible = true;
      snd.sfx('frogJump');
      c.bg(c.wait(1.0).then(() => snd.sfx('frogJump', { volume: 0.7 })));
      frog.scale.setScalar(1.35);
      const x0 = T.x + 0.1;
      const z0 = T.z - 0.2;
      const hx = P.pos.x + 0.62;
      const hz = P.pos.z;
      const jump = c.run(1.4, (u) => {
        const y = 0.3 + Math.sin(Math.min(1, u * 1.15) * Math.PI) * 0.85;
        frog.position.set(lerp(x0, hx + 0.25, u), y, lerp(z0, hz, u));
        frog.rotation.set(-0.7 + u * 1.6, -Math.PI / 2, 0);
      });
      await c.wait(0.25);
      // both cats leave the ground
      P.mode = 'stand';
      P.express('startled');
      c.bg(c.play('leap', { dur: 0.7 }));
      pip.express('startled');
      c.bg(c.pplay('leap', { dur: 0.7 }));
      await jump;
      // it lands on the grass and hops off toward the pear tree
      const lx = frog.position.x;
      const lz = frog.position.z;
      for (let k = 0; k < 3; k++) {
        const sx = frog.position.x;
        const sz = frog.position.z;
        await c.run(0.38, (u) => {
          frog.position.set(sx - u * 0.6, 0.0 + Math.sin(u * Math.PI) * 0.25, sz + u * 0.45);
          frog.rotation.set(-Math.sin(u * Math.PI) * 0.3, -Math.PI / 2 + 0.6, 0);
        });
        await c.wait(0.12);
      }
      frog.visible = false;
      world.trough.showFace('phoebus', false);
      P.look(0, 0);
    });
    P.express('proud');
    pip.express('startled');
    await c.rest(1);
    pip.express('curious');
  };

  // ----------------------------------------------------------------------------------------- the zoomies
  const watchP = (cat) => cat.lookAtPoint(P.pos.x, P.pos.z, 0.05);
  M.zoomies = () =>
    play('zoomies', async (c, lines) => {
      const nav = g.navs.phoebus;
      const bench = L.bench;
      c.voiceFrom = { x: 0, y: 1, z: -11.9 };
      const stopWatch = { v: false };
      // Pip can only watch: head turning to follow him
      if (c.pipOn) {
        pip.mode = 'stand';
        pip.express('startled');
        c.bg(
          (async () => {
            while (!stopWatch.v) {
              watchP(pip);
              pip.faceToward(P.pos.x, P.pos.z);
              await c.wait(0.05);
            }
          })()
        );
      }
      await c.line(0, async () => {
        P.mode = 'stand';
        P.express('startled');
        P.anim.excite = 1;
        P.anim.tailCurl = 0;
        await c.play('wiggle', { dur: 0.55 });
        // a real loop round the garden: the far fence, the near fence, the bench
        snd.sfx('whoosh');
        const wps = [
          { x: 3.4, z: 10.0, hop: true },
          { x: -2.2, z: 10.6 },
          { x: -5.2, z: 5.0 },
          { x: -4.2, z: -3.0, hop: true },
          { x: -4.9, z: -9.0 },
        ];
        for (const w of wps) {
          await c.A(P.goTo(w.x, w.z, { speed: 7.6, tol: 0.5, arrive: 99 }));
          if (w.hop) c.bg(c.play('hop', { dur: 0.4 }));
        }
        // and he is on the bench, sitting down, washing a paw, as if nothing has happened
        P.anim.excite = 0;
        await c.go(bench.x + 1.15, bench.z, { speed: 3 });
        await c.turn(-Math.PI / 2);
        await c.hop(bench.x + 0.02, bench.z, 0.565, { dur: 0.6, arc: 0.3, face: -Math.PI / 2 });
        await c.turn(Math.PI / 2);
        P.mode = 'sit';
        P.express('proud');
        await c.wait(0.7);
        await c.play('groom', { dur: 3.2 });
      });
      stopWatch.v = true;
      pip.look(0, 0);
      if (c.pipOn) {
        pip.express('stunned');
        c.bg(c.pipTo(bench.x + 1.3, bench.z + 0.2, { speed: 3.4, face: { x: bench.x, z: bench.z } }));
      }
      await c.line(1);
      await c.line(2);
      await c.stand();
      await c.hop(bench.x + 1.15, bench.z, null, { dur: 0.7, arc: 0.35, face: Math.PI / 2 });
    });

  // ----------------------------------------------------------------------------------------- the petal ("Bless you")
  M.petal = () =>
    play('petal', async (c, lines) => {
      const petal = props.petal.mesh;
      const T = L.tree;
      if (c.pipOn) {
        const d = Math.hypot(pip.pos.x - P.pos.x, pip.pos.z - P.pos.z);
        if (d > 2.4) await c.A(pip.goTo(P.pos.x + 1.0, P.pos.z - 0.7, { speed: 3.5, tol: 0.2 }));
        pip.mode = 'stand';
        pip.faceToward(P.pos.x, P.pos.z);
        P.faceToward(pip.pos.x, pip.pos.z);
      }
      await c.line(0, async () => {
        const ph = pip.rig.head;
        ph.getWorldPosition(_v);
        const p0 = { x: _v.x + 0.2, y: 3.1, z: _v.z + 0.3 };
        petal.visible = true;
        c.bg(c.wait(1.9).then(() => snd.sfx('petal')));
        await c.run(1.9, (u) => {
          ph.getWorldPosition(_v);
          petal.position.set(lerp(p0.x, _v.x, u) + Math.sin(u * 13) * 0.18 * (1 - u), lerp(p0.y, _v.y + 0.12, u * u), lerp(p0.z, _v.z + 0.26, u) + Math.cos(u * 10) * 0.1 * (1 - u));
          petal.rotation.set(u * 9, u * 5, u * 7);
        });
        // it lands on her nose: she goes cross-eyed, sneezes, falls over
        ph.add(petal);
        petal.position.set(0, pip.rig.dims.headR * 0.15, pip.rig.dims.headR * 1.2);
        petal.rotation.set(0.5, 0, 0);
        pip.anim.cross = 1;
        pip.express('stunned');
        await c.wait(1.1);
        pip.anim.cross = 0;
        await c.A(pip.play('sneeze', { dur: 0.9 }));
        ph.remove(petal);
        petal.visible = false;
        g.scene.add(petal);
        pip.express('startled');
        await c.A(pip.play('tumble'));
        pip.express('happy');
      });
      await c.rest(1);
    });

  // ----------------------------------------------------------------------------------------- the ball ("Sorry!")
  M.ballOver = () =>
    play('ballOver', async (c, lines) => {
      const b = props.ball;
      const zb = clamp(P.pos.z + 1.0, -2.5, 6.5);
      const xe = clamp(P.pos.x + 2.5, 2.4, 5.2);
      c.voiceFrom = { x: 7.4, y: 1.2, z: zb };
      c.pipOn && pip.faceToward(P.pos.x, P.pos.z);
      await c.line(0, async () => {
        b.place(7.5, zb);
        b.flying = true;
        b.y = 2.3;
        b.vy = 1.5;
        b.vx = -(7.5 - xe) * 1.1;
        b.vz = 0;
        P.lookAtPoint(xe + 1, zb, 0.2);
        await c.wait(0.9);
        P.lookAtPoint(b.x, b.z, 0.1);
        await c.wait(1.8);
        b.flying = false;
        b.vx *= 0.3;
        await c.wait(1.0);
        P.look(0, 0);
      });
      await c.rest(1);
    });

  // ----------------------------------------------------------------------------------------- the sock ("The great escape")
  M.sockFall = () => {
    // A gust belongs to the garden. Never interrupt the sprinkler crossing.
    if (state.moments.sockFall) return;
    const sk = props.sock;
    const ln = props.line;
    const A = ln.sockA;
    const from = A.g.position.clone();
    ln.sockGone = true;
    A.sw.kick(2.4);
    sk.group.visible = true;
    sk.active = false;
    foundMoment(g, 'sockFall', {quiet: true});
    g.tween(u => {
      sk.group.position.set(lerp(from.x, 4.9, u) + Math.sin(u * 9) * .1, lerp(from.y - .15, .05, u * u), lerp(from.z, -2.3, u));
      sk.group.rotation.set(Math.sin(u * 7) * .7, u * 6, Math.cos(u * 5) * .6);
      if (u === 1) {
        sk.place(4.9, -2.3, .7);
        if (g.mode === 'play' && !g.verbs.isOpen)
          ui.bubbles.show(sk.group.position, momentDef('sockFall').lines[0].text, {kind: 'caption'});
      }
    }, 2.4);
  };

  // ----------------------------------------------------------------------------------------- the pigeon arrives
  M.pigeonLanding = () =>
    play('pigeonLanding', async (c, lines) => {
      const b = g.birds.birds.find((q) => q.sp.id === 'woodPigeon');
      const perch = g.birds.perches.find((q) => q.id === 'shed0');
      c.look(L.shed.x, L.shed.z, -0.4);
      cam.glance = { x: L.shed.x, z: L.shed.z };
      await c.line(0, async () => {
        if (b && perch) {
          b._release && b._release();
          b.pos.x = L.shed.x + 7;
          b.pos.y = 8;
          b.pos.z = L.shed.z + 6;
          perch.owner = null;
          b.flyTo({ perch });
          let guard = 0;
          while (b.state === 'flying' && guard++ < 400) await c.wait(0.05);
          b.stumble = 1;
          b.strut = 3.2;
          await c.wait(3.6);
        }
        cam.glance = null;
        P.look(0, 0);
      });
      await c.rest(1);
    });

  // ----------------------------------------------------------------------------------------- the butterfly
  M.butterfly = () =>
    play('butterfly', async (c, lines) => {
      const bf = props.butterfly;
      const style = leadingStyle();
      const fwdX = Math.sin(P.heading);
      const fwdZ = Math.cos(P.heading);
      bf.group.visible = true;
      bf.active = true;
      // it wanders in from the side and drifts across, near the cats
      const sx = P.pos.x + 5.5;
      const sz = P.pos.z + 1.0;
      let target = { x: P.pos.x + 0.9, y: 0.75, z: P.pos.z + 0.9 };
      const fly = (u, ex, ey, ez, sx0, sy0, sz0) => {
        bf.group.position.set(lerp(sx0, ex, u) + Math.sin(u * 11) * 0.4, lerp(sy0, ey, u) + Math.sin(u * 17) * 0.18 + Math.sin(u * Math.PI) * 0.4, lerp(sz0, ez, u) + Math.cos(u * 7) * 0.4);
        const dx = ex - sx0;
        bf.group.rotation.y = Math.atan2(dx, ez - sz0);
      };
      if (c.pipOn) {
        if (Math.hypot(pip.pos.x - P.pos.x, pip.pos.z - P.pos.z) > 2.6) c.bg(c.pipTo(P.pos.x + 0.9, P.pos.z - 0.9, { speed: 3.2 }));
      }
      const first = { x: sx, y: 1.5, z: sz };
      bf.group.position.set(first.x, first.y, first.z);
      if (style === 'pace') {
        // it lands on Pip's ear
        pip.faceToward(P.pos.x, P.pos.z);
      }
      await c.run(3.2, (u) => fly(u, target.x, target.y, target.z, first.x, first.y, first.z));
      await c.line(0, async () => {
        const startPos = bf.group.position.clone();
        if (style === 'ahead') {
          // Pip launches herself at it, misses by a metre, lands in a heap
          pip.mode = 'stand';
          pip.express('happy');
          pip.anim.excite = 1;
          c.bg(c.run(2.4, (u) => fly(u, target.x - 4.2, 1.3, target.z + 0.6, startPos.x, startPos.y, startPos.z)));
          await c.wait(0.25);
          pip.faceToward(bf.group.position.x, bf.group.position.z);
          await c.A(pip.goTo(pip.pos.x - 0.9, pip.pos.z + 0.5, { speed: 6.5, tol: 0.3, arrive: 99 }));
          await c.pplay('pounce');
          pip.express('startled');
          await c.pplay('tumble');
          pip.anim.excite = 0;
          pip.express('happy');
          await c.wait(0.8);
        } else if (style === 'beside') {
          // she watches it go by from between his front legs
          const px = P.pos.x + Math.sin(P.heading) * 0.8;
          const pz = P.pos.z + Math.cos(P.heading) * 0.8;
          if (c.pipOn) await c.A(pip.goTo(px, pz, { speed: 2.2, tol: 0.12 }));
          pip.mode = 'sit';
          pip.face(P.heading);
          pip.express('curious');
          c.bg(c.run(3.4, (u) => fly(u, P.pos.x - 3.8, 1.2, P.pos.z + 0.4, startPos.x, startPos.y, startPos.z)));
          for (let k = 0; k < 6; k++) {
            pip.lookAtPoint(bf.group.position.x, bf.group.position.z, -0.4);
            await c.wait(0.55);
          }
          pip.look(0, 0);
        } else {
          // it lands on her ear; neither of them moves for a long time
          pip.mode = 'sit';
          pip.express('curious');
          pip.faceToward(startPos.x, startPos.z);
          const hd = pip.rig.head;
          hd.updateMatrixWorld(true);
          const ear = pip.rig.ears[1];
          await c.run(1.9, (u) => {
            ear.getWorldPosition(_v);
            fly(u, _v.x, _v.y + 0.1, _v.z, startPos.x, startPos.y, startPos.z);
          });
          // settled on the ear
          const hold = 4.4;
          await c.run(hold, () => {
            ear.getWorldPosition(_v);
            bf.group.position.set(_v.x, _v.y + 0.08, _v.z);
            bf.flap = bf.flap; // wings slowly open and close
          });
          bf.group.position.set(bf.group.position.x, bf.group.position.y, bf.group.position.z);
        }
        // it carries on
        const fp = bf.group.position.clone();
        await c.run(2.4, (u) => fly(u, fp.x - 5, 1.6, fp.z + 1.5, fp.x, fp.y, fp.z));
        bf.active = false;
        bf.group.visible = false;
        pip.mode = 'stand';
        pip.express('happy');
      });
      await c.rest(1);
    });


  // ----------------------------------------------------------------------------------------- Summer: a bumblebee lands on his nose
  let beeObj = null;
  const beeMesh = () => {
    if (beeObj) return beeObj;
    const grp = new THREE.Group();
    const mk = (col, sx, sy, sz, x = 0, y = 0, z = 0, mat = null) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), mat || new THREE.MeshLambertMaterial({ color: col }));
      m.scale.set(sx, sy, sz);
      m.position.set(x, y, z);
      grp.add(m);
      return m;
    };
    mk(0xf2c230, 0.034, 0.03, 0.05);
    mk(0x25221e, 0.036, 0.032, 0.011, 0, 0, -0.014);
    mk(0x25221e, 0.035, 0.031, 0.01, 0, 0, 0.016);
    mk(0x3a3328, 0.02, 0.02, 0.02, 0, 0.004, 0.052);
    const wing = (sd) => mk(0xffffff, 0.04, 0.004, 0.022, sd * 0.032, 0.03, 0, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, depthWrite: false }));
    grp.userData.wings = [wing(-1), wing(1)];
    grp.visible = false;
    g.scene.add(grp);
    return (beeObj = grp);
  };
  M.bee = () =>
    play('bee', async (c, lns) => {
      const bee = beeMesh();
      const wings = bee.userData.wings;
      const nose = new THREE.Vector3();
      const dir = new THREE.Vector3();
      const buzz = (rate = 90) => wings.forEach((w, i) => (w.rotation.z = (i ? 1 : -1) * Math.sin(g.time * rate) * 0.8));
      const at = () => {
        stage.mouthOf(P, nose, dir);
        nose.y += 0.05 * P.bodyScale;
        return nose;
      };
      c.lines = lns;
      // (he turns to face the camera first, so his nose, and the bee on it, are in the picture)
      await c.turn(Math.PI - 0.3);
      // 0: it comes in on a loop, and lands on his nose; he goes completely still, and his eyes cross
      await c.line(0, async () => {
        P.freeze && P.freeze(8);
        bee.visible = true;
        snd.sfx('whoosh', { volume: 0.08, pitch: 2.6 });
        const s0 = { x: P.pos.x + 2.6, y: P.pos.y !== undefined ? 1.3 : 1.3, z: P.pos.z + 1.2 };
        await c.run(2.4, (u) => {
          const t = at();
          const e = u * u * (3 - 2 * u);
          bee.position.set(lerp(s0.x, t.x, e) + Math.sin(u * 13) * 0.25 * (1 - e), lerp(s0.y, t.y, e) + Math.sin(u * 9) * 0.12 * (1 - e), lerp(s0.z, t.z, e) + Math.cos(u * 11) * 0.25 * (1 - e));
          bee.rotation.y = Math.atan2(t.x - bee.position.x, t.z - bee.position.z);
          buzz();
        });
        P.express('stunned');
        P.anim.cross = 1;
        await c.run(1.8, () => {
          bee.position.copy(at());
          bee.rotation.y = P.heading + Math.PI;
          buzz(70);
        });
      });
      // 1: the bee leaves; he breathes out
      await c.line(1, async () => {
        P.anim.cross = 0;
        const f0 = bee.position.clone();
        await c.run(1.8, (u) => {
          bee.position.set(f0.x + u * 2.2, f0.y + u * 1.2 + Math.sin(u * 14) * 0.08, f0.z - u * 1.5);
          buzz();
        });
        bee.visible = false;
        P.express('content');
        P.anim.slowBlink();
        await c.wait(0.6);
      });
      await c.line(2, async () => {
        pip.faceToward(P.pos.x, P.pos.z);
        pip.express('curious');
        await c.wait(0.8);
      });
      bee.visible = false;
      P.anim.cross = 0;
    });

  // ----------------------------------------------------------------------------------------- unprompted triggers, chatter, the mouse
  /** after Continue: put back what the moments had changed in the world (the sock, the ball, the lump, the mouse) */
  M.restoreWorld = () => {
    const w = g.save.pendingWorld || {};
    if (state.moments.sockFall) {
      props.line.sockGone = true;
      const p = w.sock || [4.9, -2.3];
      props.sock.place(p[0], p[1], 0.7);
    }
    if (state.moments.ballOver) {
      const p = w.ball || [4.4, 1.0];
      props.ball.place(p[0], p[1]);
    }
    if (state.moments.misterMouse) {
      props.lump.gone = true;
      props.lump.k = 0.3;
    }
  };

  M.reset = () => {
    M.busy = false;
    M.pending = null;
    M.lastEnd = -99;
    M.armed = null;
    M.zoomT = 0;
    M.mouseState = null;
    const ch = M.chat;
    ch.i = 0;
    ch.idle = 0;
    ch.run = null;
    ch.done.clear();
    M.waitT = {};
    ui.bubbles.clear();
    props.mouse.reset();
    state.flags.pipCarriesMouse = false;
    state.flags.pipCarriesStick = false;
  };
  M.waitT = {};

  const hold = (key, ok, secs, dt) => {
    // a condition that has to stay true for a while (plus a little jitter so it does not feel scripted)
    if (!ok) {
      M.waitT[key] = 0;
      return false;
    }
    M.waitT[key] = (M.waitT[key] || 0) + dt;
    return M.waitT[key] > secs;
  };

  /** called when a sit scene finishes: a long enough sit in a warm spot (4 or 5) arms the zoomies */
  M.afterSit = (c) => {
    const t = active.play.things[c.id];
    if (!active.play.moments.zoomies) return; // (a chapter without the zoomies moment)
    if (!c.entered || !t || !t.sit || t.sit.warmth < 4 || state.moments.zoomies || g.time - c.enteredAt < 2) return;
    M.armed = { id: c.id, t: g.time };
  };

  M.update = (dt) => {
    // the mouse follows Pip around
    mouseUpdate(dt);
    if (M.disabled || g.pet.active) return;
    // armed zoomies fire when he next walks away
    if (M.armed) {
      if (g.time - M.armed.t > 30) M.armed = null;
      // Asking for the same seat again is not walking away. Don't
      // swallow a second Sit before Pip gets to see it.
      else if (g.input.order && free(true) && g.time - M.armed.t > .2) {
        const order = g.input.order;
        const goal = g.goal.pos;
        const repeat = order.hotspot?.id === M.armed.id;
        if (!repeat) M.armed = null;
        // Never steal a chosen verb or a tap on the story marker.
        // An ordinary walk can take a detour but still gets there.
        if (order.hotspot || (goal && Math.hypot(goal.x - order.x, goal.z - order.z) < .7)) return;
        g.input.clear();
        M.zoomies().then(() => {
          if (g.mode === 'play' && !g.input.order && g.player === P && state.moments.zoomies)
            g.input.orderGround(order.x, order.z, order.trot);
        });
        return;
      }
    }
    if (!free()) {
      // chatter bookkeeping still runs
      chatUpdate(dt);
      return;
    }
    // everything below is Spring's own one-off triggers (the petal, the pigeon, the sock, the ball, the butterfly): a later
    // chapter's script fires its moments itself (or they are triggered from its scenes)
    if (active.id !== 'spring') {
      // Summer's tender moments (story/tender.js): the gift, and up to his shoulder
      if (active.id === 'summer' && g.tender && g.pipAI.enabled && pip.visibleScale > 0.9) {
        const d = Math.hypot(P.pos.x - pip.pos.x, P.pos.z - pip.pos.z);
        // the best one: in the allotments, the first time they have been apart and she catches him up, she brings him a leaf
        if (!state.moments.theGift) {
          if (g.area === 'allot' && pip.area === 'allot' && d > 3.0) M.giftApart = (M.giftApart || 0) + dt;
          else if (d < 3.0 && (M.giftApart || 0) < 1.2) M.giftApart = 0;
          if ((M.giftApart || 0) >= 1.2 && g.area === 'allot' && d < 2.2 && !g.input.order) {
            M.giftApart = 0;
            return void M.tenderMoment('theGift');
          }
        }
        // up to here: the first time the two of them stand side by side and still
        if (!state.moments.shoulder) {
          const lat = Math.abs((pip.pos.x - P.pos.x) * Math.cos(P.heading) - (pip.pos.z - P.pos.z) * Math.sin(P.heading));
          const side = P.mode === 'stand' && pip.mode === 'stand' && P.speed < 0.08 && pip.speed < 0.1 && d < 1.3 && lat > 0.65 * d && Math.abs(Math.atan2(Math.sin(P.heading - pip.heading), Math.cos(P.heading - pip.heading))) < 0.7;
          if (hold('shoulder', side && !g.input.order, 1.4, dt)) return void M.tenderMoment('shoulder');
        }
      }
      // Summer: the bumblebee, when the cats pause near the bean rows
      if (active.id === 'summer' && !state.moments.bee && g.area === 'allot' && g.chatterOk) {
        const nearBeans = L.allot.beans.some((b) => Math.hypot(P.pos.x - b.x, P.pos.z - b.z) < 3.4);
        if (hold('bee', nearBeans && P.speed < 0.3 && g.pipAI.enabled, 2.0, dt)) return void M.bee();
      }
      return void chatUpdate(dt);
    }
    const sprAct = sprinklerOn();
    const pipOn = g.pipAI.enabled;
    const near = Math.hypot(P.pos.x - pip.pos.x, P.pos.z - pip.pos.z) < 3.2;
    const ph = P.speed < 0.3;
    // the first pause near the pear tree
    if (!state.moments.petal && pipOn && hold('petal', Math.hypot(P.pos.x - L.tree.x, P.pos.z - L.tree.z) < 3.8 && ph && near && !sprAct, 1.2, dt)) return void M.petal();
    // the first time they come near the shed
    if (!state.moments.pigeonLanding && hold('pigeon', Math.hypot(P.pos.x - L.shed.x, P.pos.z - L.shed.z) < 4.6, 0.3, dt) && g.time > 20) return void M.pigeonLanding();
    // the first time they pass the washing line
    if (!state.moments.sockFall && hold('sock', P.pos.z > L.line.z - 0.1 && P.pos.z < L.line.z + 7 && P.pos.x > -1, 0.4, dt)) return void M.sockFall();
    // open lawn, Pip following
    const onLawn = Math.abs(P.pos.x) < 4.2 && P.pos.z > -1.5 && P.pos.z < 6.5 && !sprAct;
    if (!state.moments.butterfly && pipOn && hold('bf', onLawn && /^(3b|4|5)|^3 /.test(state.beat) && g.pipAI.behavior !== 'hold' && !/^3 sprinkler/.test(state.beat), 5.5, dt)) return void M.butterfly();
    // mid-garden: a ball comes over the right-hand fence
    if (!state.moments.ballOver && hold('ball', Math.abs(P.pos.x) < 3.5 && P.pos.z > -4 && P.pos.z < 6.5 && !sprAct, 9, dt)) return void M.ballOver();
    // the tender layer (story/tender.js): after the Bath, the first purr (touching, settled) and asleep standing up (late, idle together)
    if (state.arts.bath && pipOn && g.tender) {
      const T = g.tender;
      const seated = (c) => c.anim.sit + c.anim.lie + c.anim.curl > 0.85;
      if (!state.moments.firstPurr && hold('purr', seated(P) && seated(pip) && T.gap() < 0.05 && !sprAct, 3.0, dt)) return void M.tenderMoment('firstPurr');
      if (!state.moments.asleepStandingUp && /^5/.test(state.beat) && hold('asleep', near && P.speed < 0.2 && pip.speed < 0.4 && !g.input.order, 6.0, dt)) return void M.tenderMoment('asleepStandingUp');
    }
    chatUpdate(dt);
  };

  /** a tender moment, as a light scene (the staging is in tenderScenes.js, shared with the chapters' own scripts) */
  M.tenderMoment = (id, { lie = false } = {}) =>
    play(id, async (c, lines) => {
      const say = (i, fn) => c.line(i, fn);
      const wait = (s) => c.wait(s);
      c.pipStaged = true; // (each tender scene places and turns her itself: a line of hers must not swing her round to him)
      cam.push = 0.6;
      if (lie) {
        // (he lies down where he is first: she makes biscuits on a cat who is lying down)
        P.mode = 'lie';
        P.express('content');
        await c.wait(1.0);
      }
      await g.tenderScenes[id](say, wait);
      void lines;
    });

  // ----------------------------------------------------------------------------------------- chatter (Pip's questions)
  const chatAnchor = (who) => (who === 'pip' ? pip : P);
  function chatCancel() {
    const ch = M.chat;
    if (!ch.run) return;
    ch.run.cancelled = true;
    snd.voiceStop();
    ui.bubbles.clear();
    pip.anim.speaking = false;
    P.anim.speaking = false;
    ch.run = null;
    ch.idle = -3;
  }
  function chatUpdate(dt) {
    const ch = M.chat;
    const quiet =
      g.mode === 'play' && !stage.busy && !M.busy && g.pipAI.enabled && !g.input.order && P.speed < 0.25 && pip.speed < 0.5 && Math.hypot(P.pos.x - pip.pos.x, P.pos.z - pip.pos.z) < 3.0 && !sprinklerOn() && P.frozen <= 0 && !ui.book.isOpen && beatOk();
    if (ch.run) {
      if (!quiet) chatCancel();
      return;
    }
    if (!quiet) {
      ch.idle = Math.min(0, ch.idle);
      if (ch.idle > -3) ch.idle = Math.min(ch.idle, 0);
      ch.idle = Math.min(ch.idle + dt, 0) < 0 ? ch.idle + dt : 0;
      return;
    }
    if (g.daydream.active || g.gardenLife.active || g.habits.active) return;
    ch.idle += dt;
    if (ch.idle < 8) return;
    // next entry that has not been played
    let idx = -1;
    for (let i = 0; i < active.play.chatter.length; i++) if (!ch.done.has(i)) {
      // Later questions are about the hedgehog. Idling at the doorstep mustn't give him away.
      if (active.id === 'winter' && !g.winterConkerMet && i >= active.play.beforeConker.length) break;
      idx = i;
      break;
    }
    if (idx < 0) return;
    ch.idle = 0;
    runChat(idx);
  }
  async function runChat(idx) {
    const ch = M.chat;
    const run = { cancelled: false, idx };
    ch.run = run;
    const lines = active.play.chatter[idx];
    let shown = 0;
    for (const l of lines) {
      if (run.cancelled) break;
      if (l.who === 'action') {
        // an action happens as animation, with a small italic caption
        const sub = l.text.toLowerCase().includes('sit') ? () => (pip.mode = 'sit') : null;
        if (sub) {
          sub();
          pip.play('hop', { dur: 0.35 });
        }
        await ui.bubbles.show(l.text.toLowerCase().includes('pip') ? pip : P, l.text, { kind: 'caption', dur: 2.4 });
      } else if (l.who === 'thought') {
        await ui.bubbles.show(P, l.text, { kind: 'thought', who: 'phoebus' });
      } else {
        const cat = chatAnchor(l.who);
        cat.anim.speaking = true;
        snd.voice(l.who, l.text, { cps: Math.max(10, l.text.length / Math.max(1, 0.9 + l.text.length / 15 - 0.4)), volume: 0.45 });
        await ui.bubbles.show(cat, l.text, { kind: 'speech', who: l.who });
        cat.anim.speaking = false;
        snd.voiceStop();
      }
      if (run.cancelled) break;
      shown++;
      await new Promise((r) => g.timers.push({ t: 0.3, res: r }));
    }
    pip.anim.speaking = false;
    P.anim.speaking = false;
    if (!run.cancelled) {
      ch.done.add(idx);
      ch.run = null;
      ch.idle = 0;
      M.lastEnd = g.time - 1;
    } else if (shown >= Math.ceil(lines.length / 2)) ch.done.add(idx);
  }

  // ----------------------------------------------------------------------------------------- Mister Mouse, in Pip's mouth
  const mouse = props.mouse;
  mouse.state = 'hidden';
  const seatedT = { v: 0 };
  const _t = new THREE.Vector3();
  function mouseUpdate(dt) {
    if (!state.flags.pipCarriesMouse || M.mouseHold) return; // (a Kick scene has him in its paws)
    const mg = mouse.group;
    mg.visible = true;
    const seated = SEATED.includes(pip.mode) && pip.speed < 0.5;
    seatedT.v = seated ? seatedT.v + dt : 0;
    const talking = pip.anim.speaking || (M.chat.run && !M.chat.run.cancelled && false);
    const want = (seatedT.v > 0.5 || talking) && pip.visibleScale > 0.9 ? 'down' : 'carry';
    const hr = pip.rig.dims.headR;
    if (want === 'carry') {
      if (mouse.state !== 'carried') {
        pip.rig.head.attach(mg);
        mouse.state = 'carried';
      }
      mg.position.x = damp(mg.position.x, 0, 16, dt);
      mg.position.y = damp(mg.position.y, -hr * 0.55, 16, dt);
      mg.position.z = damp(mg.position.z, hr * 1.0, 16, dt);
      mg.rotation.x = damp(mg.rotation.x, 1.15 + Math.sin(g.time * 7) * 0.05 * Math.min(1, pip.speed), 12, dt);
      mg.rotation.y = damp(mg.rotation.y, 0, 12, dt);
      mg.rotation.z = damp(mg.rotation.z, Math.sin(g.time * 9) * 0.1 * Math.min(1, pip.speed), 12, dt);
    } else {
      if (mouse.state !== 'down') {
        g.scene.attach(mg);
        mouse.state = 'down';
      }
      // beside her, on the side away from Phoebus
      let ox = pip.pos.x - P.pos.x;
      let oz = pip.pos.z - P.pos.z;
      const l = Math.hypot(ox, oz) || 1;
      ox /= l;
      oz /= l;
      // lateral to her heading, away from him
      const hx = Math.sin(pip.heading);
      const hz = Math.cos(pip.heading);
      let sx = hz;
      let sz = -hx;
      if (sx * ox + sz * oz < 0) {
        sx = -sx;
        sz = -sz;
      }
      const tx = pip.pos.x + sx * 0.4 + hx * 0.12;
      const tz = pip.pos.z + sz * 0.4 + hz * 0.12;
      mg.position.x = damp(mg.position.x, tx, 9, dt);
      mg.position.z = damp(mg.position.z, tz, 9, dt);
      const gy = world.heightAt(tx, tz) + 0.102;
      mg.position.y = damp(mg.position.y, gy, 10, dt);
      mg.rotation.x = damp(mg.rotation.x, 0, 10, dt);
      mg.rotation.z = damp(mg.rotation.z, 0, 10, dt);
      const want = Math.atan2(sx, sz) + Math.PI / 2;
      let dy = want - mg.rotation.y;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      mg.rotation.y += dy * Math.min(1, dt * 8);
    }
  }

  return M;
}
