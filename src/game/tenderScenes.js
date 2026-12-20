import * as THREE from 'three';
import { snd } from './sound.js';
import { state } from './state.js';
import { GeoBatch, lambert, unit } from '../util/geo.js';
import { settleContact } from './volumes.js';
import { audio } from '../audio/index.js';
import * as tender from '../story/tender.js';

/**
 * The tender moments as staging, written once and played either inside a chapter's own script (a conversation: `say` shows a
 * line and runs its staging at the same moment) or as a light scene in free play (moments.js: `say` is the scene's c.line).
 *   say(i, fn)   show line i of the moment, run fn alongside it; resolves when the line is read AND the staging is done
 *   wait(s)      a pause that a restart abandons
 * Each takes the lines from story/tender.js and stages every action line as it says.
 */
export function createTenderScenes(g) {
  const P = g.phoebus;
  const pip = g.pip;
  const T = () => g.tender;
  const S = {};

  /** the first purr: rattly, stopping and starting, from "A small, rattly noise starts up" until "It keeps stopping." */
  S.firstPurr = async (say, wait) => {
    const lines = tender.moments.firstPurr.lines;
    g.purrScripted = true;
    snd.loop('purr', false, { fade: 0.05 });
    const purrOn = () => snd.loop('purr', true, { volume: 0.24, stutter: true });
    try {
      // 0: A small, rattly noise starts up somewhere inside the kitten.
      await say(0, async () => {
        purrOn();
        pip.express('stunned');
        pip.anim.listen = 1;
        await wait(0.6);
        pip.look(0, 0.45); // (she looks down at herself)
      });
      // 1: What's that? Phoebus. I'm making a noise.
      await say(1, async () => {
        pip.look(0, 0);
        pip.lookAtPoint(P.pos.x, P.pos.z, -0.15);
        pip.express('worried');
      });
      // 2: That's your purr.
      await say(2, async () => {
        P.lookAtPoint(pip.pos.x, pip.pos.z, 0.3);
        P.express('fond');
      });
      // 3: I didn't know I had one. Where's it been?
      await say(3, async () => {
        pip.express('curious');
        pip.anim.headLean = 0.18 * T().sideOf(pip, P);
      });
      // 4: Waiting for a reason.
      await say(4, async () => {
        P.look(0.6 * -T().sideOf(P, pip), 0.05);
        P.express('proud');
        await wait(0.8);
        P.anim.perform('slowBlink', { side: T().sideOf(P, pip) });
      });
      // 5: It keeps stopping. Is it broken?
      await say(5, async () => {
        snd.loop('purr', false, { fade: 0.06 });
        pip.express('worried');
        pip.anim.headLean = 0;
        pip.look(0, 0.4);
      });
      // 6: It's new. Leave it running.
      await say(6, async () => {
        P.lookAtPoint(pip.pos.x, pip.pos.z, 0.3);
        P.express('fond');
        pip.look(0, 0);
        pip.express('content');
      });
    } finally {
      pip.anim.listen = 0;
      snd.loop('purr', false, { fade: 0.3 });
      g.purrScripted = false; // (from here on, the ordinary soft purr when they settle together)
    }
    void lines;
  };

  /**
   * Biscuits: she is lying against his side, facing it, and her paws push into him in turn with her eyes shut; his flank gives.
   * `place` (default true) brings her round to face his flank first (he must be lying down).
   */
  S.biscuits = async (say, wait, { place = true, side = T().sideOf(P, pip) } = {}) => {
    if (place) await S.faceFlank(side, wait);
    S.flankShot(side);
    // Her paws keep going even as her eyelids get heavy.
    await say(0, async () => {
      pip.express('content');
      T().knead(true, 0.9);
      pip.anim.eyesShut = 0.15;
      await wait(1.1);
      pip.anim.eyesShut = 0.65;
      await wait(1.5);
    });
    // 1: What are you doing?
    await say(1, async () => {
      P.lookAtPoint(pip.pos.x, pip.pos.z, 0.45);
      P.express('stunned');
    });
    // 2: I don't know. My paws are doing it.
    await say(2, async () => {
      pip.express('happy');
    });
    // 3: Biscuits. She is making biscuits. On me. I have never been so offended, or so still.
    await say(3, async () => {
      P.look(0, 0.05);
      P.express('proud');
      await wait(1.0);
      P.express('content');
    });
    T().knead(false);
    pip.anim.eyesShut = 0;
  };

  /** close on the two of them from in front of his face, a little round to her side: his face, her profile, her paws on his flank */
  S.flankShot = (side, { dist = 1.7, rate = 2.2, turn = .704 } = {}) => {
    const h = P.heading + side * turn;
    P.root.updateMatrixWorld(true);
    pip.root.updateMatrixWorld(true);
    const a = P.rig.head.getWorldPosition(new (P.root.position.constructor)());
    const b = pip.rig.head.getWorldPosition(new (P.root.position.constructor)());
    const mx = (a.x + b.x) / 2;
    const mz = (a.z + b.z) / 2;
    const my = Math.min(a.y, b.y) - 0.05;
    // (well round toward her side and above: her face against his flank, eyes shut, and her paws, not the back of her head)
    g.cam.setShot({ pos: [mx + Math.sin(h) * dist, my + .446, mz + Math.cos(h) * dist], look: [mx, my, mz], pos2: [mx + Math.sin(h) * (dist - 0.35), my + .298, mz + Math.cos(h) * (dist - 0.35)], look2: [mx, my, mz], dur: 8, rate, fit: true });
  };

  /** she comes round to lie facing his flank (on `side`), her chest a hand's width from him */
  S.faceFlank = async (side, wait) => {
    const h = P.heading;
    const lx = Math.cos(h) * side;
    const lz = -Math.sin(h) * side;
    const d = P.dims.bodyW * 0.95 + pip.dims.bodyL * 0.95 + 0.06;
    // (at the middle of his flank, back from his shoulder)
    const x = P.pos.x + lx * d - Math.sin(h) * 0.24;
    const z = P.pos.z + lz * d - Math.cos(h) * 0.24;
    pip.mode = 'stand';
    // (from his other side she goes round in front of his face, not through him)
    if (T().sideOf(P, pip) !== side) {
      const fx = Math.sin(h);
      const fz = Math.cos(h);
      const r = P.dims.bodyL * 1.9 + pip.dims.bodyL + 0.25;
      await pip.goTo(P.pos.x + fx * r - lx * 0.3, P.pos.z + fz * r - lz * 0.3, { speed: 1.5, tol: 0.15 });
      await pip.goTo(P.pos.x + fx * r + lx * 0.5, P.pos.z + fz * r + lz * 0.5, { speed: 1.5, tol: 0.15 });
    }
    // (in to his flank until she touches it: stopped by him, not walked inside him and pushed out again)
    await T().comeTo(x, z, { speed: 1.3, tol: 0.05 });
    // (facing into his flank, but turned a little toward his head end, where the close shot is: her face is seen, not her ear)
    pip.face(Math.atan2(-lx + Math.sin(h) * 0.75, -lz + Math.cos(h) * 0.75));
    // (turning and lying down, her head swings along his flank: the frame's own contact pass keeps her touching him, not in him)
    await wait(0.5);
    pip.mode = 'lie';
    await wait(0.9);
    // close the last gap: she settles until her chest touches him (her paws, out in front, are pressed into his fur)
    settleContact(pip, P, -lx, -lz);
  };

  /** Mid-sentence: she falls asleep standing up; he takes half a step so that she has something to fall against */
  S.asleepStandingUp = async (say, wait) => {
    // they stand side by side, facing the camera (she comes to his side if she is not there)
    const toCam = Math.atan2(g.camera.position.x - P.pos.x, g.camera.position.z - P.pos.z);
    P.mode = 'stand';
    P.face(toCam - 0.25);
    await wait(0.7);
    const side = T().sideOf(P, pip);
    const sp = T().besideSpot(side, 0.05);
    P.mode = 'stand';
    pip.mode = 'stand';
    await pip.goTo(sp.x, sp.z, { speed: 1.6, tol: 0.06 });
    pip.face(P.heading);
    pip.express('happy');
    T().twoShot({ dist: 1.7, up: 0.3, look: -0.12 });
    await wait(0.8);
    // 0: Phoebus, when I'm big, will I be as big as...
    await say(0, async () => {
      pip.lookAtPoint(P.pos.x, P.pos.z, -0.2);
      await wait(0.9);
      pip.look(0, 0);
      pip.express('sleepy');
      pip.anim.nod = 0.12;
    });
    // 1: She is asleep. Standing up. He takes half a step sideways, so that she has something to fall against.
    await say(1, async () => {
      await T().asleepStanding(wait);
      P.lookAtPoint(pip.pos.x, pip.pos.z, 0.4);
      P.express('fond');
      await wait(1.6);
    });
    // (a moment later she wakes with a start, and walks on as if she meant it)
    pip.anim.nod = 0;
    pip.anim.eyesShut = 0;
    pip.express('startled');
    pip.anim.lean = 0;
    pip.anim.headLean = 0;
    P.anim.lean = 0;
    pip.anim.sway = 0;
    await wait(0.5);
    pip.express('proud');
    P.look(0, 0);
    P.express('proud');
    await wait(0.4);
  };

  /** One paw: wordless. She puts one small paw on top of his. He looks down at it. He does not move his paw. */
  S.smallPaw = async (say, wait) => {
    const side = T().sideOf(P, pip);
    const sp = T().besideSpot(side, 0.04, -0.02);
    await T().comeTo(sp.x, sp.z, { speed: 1.2, tol: 0.04 });
    pip.face(P.heading);
    P.mode = 'sit';
    pip.mode = 'sit';
    await wait(0.8);
    // a low close shot from in front of them: their faces, and the two paws
    const h = P.heading;
    const mx = (P.pos.x + pip.pos.x) / 2 + Math.sin(h) * 0.25;
    const mz = (P.pos.z + pip.pos.z) / 2 + Math.cos(h) * 0.25;
    g.cam.setShot({ pos: [mx + Math.sin(h) * 1.7 + Math.cos(h) * 0.35, 0.75, mz + Math.cos(h) * 1.7 - Math.sin(h) * 0.35], look: [mx, 0.32, mz], pos2: [mx + Math.sin(h) * 1.35 + Math.cos(h) * 0.25, 0.62, mz + Math.cos(h) * 1.35 - Math.sin(h) * 0.25], look2: [mx, 0.27, mz], dur: 6, rate: 1.6, fit: true });
    await wait(0.8);
    await say(0, async () => {
      pip.express('worried');
      pip.look(0, 0); // (without looking)
      await wait(0.6);
      T().pawOnPaw(true);
      await wait(1.4);
      // he looks down at it
      P.look(side * 0.35, 0.75);
      P.express('stunned');
      await wait(1.3);
      P.express('fond');
      await wait(1.6);
    });
  };

  /** the ending's slow blink: nearly asleep, she looks up at him, and her eyes close, open, close. "There it is." */
  S.endingBlink = async (say, wait) => {
    const B = tender.blink.spring.ending;
    void B;
    const side = T().sideOf(P, pip);
    // a slow push in to her face, from over his shoulder (where his face is: she is looking up at him)
    P.root.updateMatrixWorld(true);
    pip.root.updateMatrixWorld(true);
    const V = P.root.position.constructor;
    const v = pip.rig.head.getWorldPosition(new V());
    const ph = P.rig.head.getWorldPosition(new V());
    let dx = ph.x - v.x;
    let dz = ph.z - v.z;
    const l = Math.hypot(dx, dz) || 1;
    dx /= l;
    dz /= l;
    // (a little round toward the open side, so his head does not fill the frame)
    const toCam = Math.atan2(g.camera.position.x - v.x, g.camera.position.z - v.z);
    let a0 = Math.atan2(dx, dz);
    let dd = toCam - a0;
    dd = Math.atan2(Math.sin(dd), Math.cos(dd));
    a0 += Math.max(-0.85, Math.min(0.85, dd));
    const at = (d, up) => [v.x + Math.sin(a0) * d, v.y + up, v.z + Math.cos(a0) * d];
    g.cam.setShot({ pos: at(1.4, 0.7), look: [v.x, v.y + 0.02, v.z], pos2: at(0.68, 0.36), look2: [v.x, v.y + 0.03, v.z], dur: 9, rate: 1.4, fit: true });
    // Her first proper slow blink, just before she says goodnight.
    await say(0, async () => {
      pip.anim.eyesShut = 0;
      pip.express('fond'); // (soft, heavy, but open enough for the opening to be seen)
      // (she looks up toward his face, which is toward the camera)
      const yawTo = Math.atan2(g.camera.position.x - pip.pos.x, g.camera.position.z - pip.pos.z);
      let dy = yawTo - pip.heading;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      pip.look(Math.max(-1.3, Math.min(1.3, dy)), -0.5);
      await wait(1.6);
      await pip.anim.perform('slowBlink', { side: -side, hold: 0.4 });
      pip.look(0, 0.2);
      pip.express('sleepy');
      await wait(0.8);
    });
    // 1: There it is.  (he is looking down at her)
    await say(1, async () => {
      P.look(side*.52,.391);
      P.express('fond');
      // (the camera eases back and round in front of them, to take in his face looking down at her)
      const m = [(P.pos.x + pip.pos.x) / 2, 0.42, (P.pos.z + pip.pos.z) / 2];
      const ca = P.heading + side * 0.305;
      g.cam.setShot({ pos: [m[0] + Math.sin(ca) * 1.9, 0.95, m[2] + Math.cos(ca) * 1.9], look: [m[0], 0.36, m[2]], rate: 1.0, fit: true });
      await wait(1.4);
      await P.anim.perform('slowBlink', { side, hold: 0.6 });
    });
  };

  /** Goodnight anyway: the last thing before the end card */
  S.goodnight = async (say, wait) => {
    const side = T().sideOf(P, pip);
    const head = P.rig.head.getWorldPosition(P.root.position.clone());
    const mid = head.lerp(pip.rig.head.getWorldPosition(head.clone()), .5);
    const a = P.heading + side*.26;
    const at = d => [mid.x + Math.sin(a)*d, mid.y+.485, mid.z+Math.cos(a)*d];
    g.cam.setShot({ pos: at(2.31), pos2: at(1.91), look: mid.toArray(), dur: 12, rate: 1.7, fit: true });
    await say(0, async () => {
      pip.express('fond');
      pip.look(-side*.432, -.267);
    });
    await say(1, async () => {
      P.look(0.4 * -T().sideOf(P, pip), 0.1);
      P.express('proud');
    });
    await say(2, async () => {
      P.express('content');
    });
    await say(3, async () => {
      P.look(side*.42,.356);
      P.express('fond');
      pip.look(-side*.159,.22);
      pip.anim.eyesShut = 1;
      pip.express('asleep');
      await wait(1.2);
    });
  };

  // ======================================================================================================== Summer
  /** the leaf she gives him: a small green leaf with a stem, carried in her mouth and then left on the ground in front of him */
  let leaf = null;
  const leafMesh = () => {
    if (leaf) return leaf;
    const b = new GeoBatch();
    b.add(unit.sphereMid, 0x6f9e3f, [0, 0, 0], [0, 0, 0], [0.075, 0.012, 0.13]);
    b.add(unit.sphereLo, 0x5b8a33, [0, 0.008, 0], [0, 0, 0], [0.008, 0.006, 0.11]); // the midrib
    b.add(new THREE.CylinderGeometry(0.006, 0.006, 0.07, 6), 0x5b8a33, [0, 0, -0.16], [Math.PI / 2, 0, 0]);
    leaf = b.mesh(lambert(), { cast: true, receive: false });
    leaf.visible = false;
    g.scene.add(leaf);
    return leaf;
  };
  S.leafReset = () => {
    if (!leaf) return;
    g.scene.attach(leaf);
    leaf.visible = false;
  };

  /**
   * The best one: she arrives carrying a leaf, puts it down in front of him, very carefully, and sits back. He looks at it. He is going
   * to keep it for the rest of his life.
   */
  S.theGift = async (say, wait) => {
    const lf = leafMesh();
    // in her mouth as she comes up to him
    pip.rig.head.attach(lf);
    const hr = pip.rig.dims.headR;
    lf.position.set(0, -hr * 0.55, hr * 1.02);
    lf.rotation.set(0.25, 0, 0.2);
    lf.visible = true;
    const h = P.heading;
    const fx = Math.sin(h);
    const fz = Math.cos(h);
    // (she comes round to stand in front of him, a little to the camera side, facing him)
    const d = P.dims.bodyL * 0.95 + pip.dims.bodyL * 0.9 + 0.32;
    const sx = P.pos.x + fx * d;
    const sz = P.pos.z + fz * d;
    P.mode = 'stand';
    pip.mode = 'stand';
    pip.express('proud');
    await pip.goTo(sx, sz, { speed: 1.6, tol: 0.06 });
    pip.faceToward(P.pos.x, P.pos.z);
    P.faceToward(pip.pos.x, pip.pos.z);
    await wait(0.6);
    T().twoShot({ dist: 2.7, up: 0.55, look: -0.22, rate: 1.6 });
    const gx = (P.pos.x + pip.pos.x) / 2;
    const gz = (P.pos.z + pip.pos.z) / 2;
    // 0: Pip puts a leaf down in front of him, very carefully, and sits back.
    await say(0, async () => {
      pip.look(0, 0.6);
      await wait(0.9);
      g.scene.attach(lf);
      const y0 = lf.position.y;
      const x0 = lf.position.x;
      const z0 = lf.position.z;
      const r0 = lf.rotation.x;
      const gy = g.world.heightAt(gx, gz) + 0.014;
      await new Promise((res) => {
        const t0 = g.time;
        g.waitFor(() => {
          const u = Math.min(1, (g.time - t0) / 0.6);
          const e = u * u * (3 - 2 * u);
          lf.position.set(x0 + (gx - x0) * e, y0 + (gy - y0) * e, z0 + (gz - z0) * e);
          lf.rotation.x = r0 * (1 - e);
          lf.rotation.z = 0.2 * (1 - e);
          if (u >= 1) res();
          return u >= 1;
        });
      });
      lf.rotation.y = Math.atan2(gx - pip.pos.x, gz - pip.pos.z);
      pip.look(0, 0.1);
      pip.mode = 'sit';
      pip.express('happy');
      await wait(0.6);
    });
    // 1: It's for you.
    await say(1, async () => {
      pip.lookAtPoint(P.pos.x, P.pos.z, -0.15);
    });
    // 2: It's a leaf.
    await say(2, async () => {
      P.lookAtPoint(gx, gz, 0.7);
      P.express('stunned');
    });
    // 3: It's the best one. I looked at all of them.
    await say(3, async () => {
      pip.express('proud');
      pip.play('hop', { dur: 0.35 });
    });
    // 4: I have been given a leaf. I am going to keep it for the rest of my life.
    await say(4, async () => {
      P.lookAtPoint(gx, gz, 0.75);
      P.express('fond');
      await wait(1.2);
      P.lookAtPoint(pip.pos.x, pip.pos.z, 0.3);
      await wait(0.5);
      P.anim.perform('slowBlink', { side: T().sideOf(P, pip) });
      await wait(1.0);
    });
    state.flags.phoebusKeepsLeaf = true;
    if (g.save) g.save.write();
  };

  /** Up to here: she stands beside him, very straight, and looks sideways. "I'm up to your shoulder." "That's my elbow." */
  S.shoulder = async (say, wait) => {
    const side = T().sideOf(P, pip);
    const sp = T().besideSpot(side, 0.04);
    P.mode = 'stand';
    pip.mode = 'stand';
    P.face(P.heading);
    await pip.goTo(sp.x, sp.z, { speed: 1.4, tol: 0.05 });
    pip.face(P.heading);
    // (round until she faces the way he does: side by side, both toward the camera)
    for (let i = 0; i < 30 && Math.abs(Math.atan2(Math.sin(pip.heading - P.heading), Math.cos(pip.heading - P.heading))) > 0.12; i++) await wait(0.1);
    await wait(0.3);
    settleContact(pip, P, P.pos.x - pip.pos.x, P.pos.z - pip.pos.z);
    {
      // from in front of the two of them (they stand side by side, facing the same way): both faces, and the height of each
      const fx = Math.sin(P.heading);
      const fz = Math.cos(P.heading);
      const mx = (P.pos.x + pip.pos.x) / 2;
      const mz = (P.pos.z + pip.pos.z) / 2;
      g.cam.setShot({ pos: [mx + fx * 2.2 + fz * 0.25, 0.85, mz + fz * 2.2 - fx * 0.25], look: [mx, 0.55, mz], pos2: [mx + fx * 1.8 + fz * 0.2, 0.78, mz + fz * 1.8 - fx * 0.2], look2: [mx, 0.56, mz], dur: 10, rate: 1.8, fit: true });
    }
    // (sideways and up at him: her head part of the way round, her eyes the rest, so her face is not hidden behind his)
    const sideways = () => {
      const yaw = Math.atan2(P.pos.x - pip.pos.x, P.pos.z - pip.pos.z) - pip.heading;
      pip.look(Math.max(-0.6, Math.min(0.6, Math.atan2(Math.sin(yaw), Math.cos(yaw)))), -0.32);
    };
    // 0: Pip stands beside him, very straight, and looks sideways.
    await say(0, async () => {
      pip.express('proud'); // (chin up, chest out: as tall as she goes)
      pip.anim.excite = 0.3;
      await wait(0.6);
      sideways();
      await wait(0.6);
    });
    // 1: I'm up to your shoulder.  (she stays side by side, only her head turns)
    const keepSide = () => {
      pip.face(P.heading);
      sideways();
    };
    await say(1, async () => {
      keepSide();
      pip.anim.excite = 0;
    });
    // 2: That's my elbow.
    await say(2, async () => {
      P.lookAtPoint(pip.pos.x, pip.pos.z, 0.35);
      P.express('proud');
    });
    // 3: It was your elbow in spring. It's your shoulder now.
    await say(3, async () => {
      keepSide();
      pip.express('happy');
      pip.look(0, 0);
      P.look(0, 0);
    });
    // 4: It is my shoulder. I checked when she wasn't looking. (she looks away; he looks round at her, at the level of his shoulder)
    await say(4, async () => {
      pip.lookAtPoint(pip.pos.x + Math.sin(pip.heading) * 3, pip.pos.z + Math.cos(pip.heading) * 3, 0.0);
      await wait(0.7);
      P.lookAtPoint(pip.pos.x, pip.pos.z, 0.05);
      P.express('stunned');
      await wait(1.2);
      P.look(0, 0);
      P.express('proud');
    });
  };

  S.audioLead = () => audio.lead();
  return S;
}
