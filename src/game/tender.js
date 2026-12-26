import * as THREE from 'three';
import { state } from './state.js';
import { snd } from './sound.js';
import { catSpheres, settleContact } from './volumes.js';
import { foundMoment } from './register.js';
import { active } from '../chapters/active.js';
import * as tenderStory from '../story/tender.js';
import { angDiff, clamp } from '../util/geo.js';

/**
 * The tenderness layer: the small physical things the two cats do with each other, shared by every chapter where they are
 * together (story data: src/story/tender.js). Poses are built from the cat animator's tender channels (animate.js: perform,
 * knead, reach, stanceWide, eyesShut, dent, sway, nod, headLean) and are tied to the cats here, frame by frame.
 *
 * Poses (each returns a promise or an `undo` function; all are safe to call in a scene or in free play):
 *   T.lean(on)              Pip leans her weight on him (she must be beside him); he shifts to take it
 *   T.tuck(on)              his tail curls round her (sitting or lying together); solved each moment so it never passes through her
 *   T.pawOnPaw(on)          her nearer front paw on top of his, and left there
 *   T.knead(on)             she makes biscuits on his flank (she must be lying facing his side); the flank gives under each push
 *   T.hide()                she bolts between his front legs and looks out; T.unhide() brings her out beside him
 *   T.asleepStanding()      head nodding down in stages, a sway, a tip sideways against him; he takes half a step to catch her
 *   T.besideSpot(side, gap) where she stands so that her body just touches his on that side
 *
 * Standing behaviours (update(dt), every frame; none fires in a conversation, a scripted scene or a moment):
 *   the look back           he pauses mid-walk while she is far behind, looks back over his shoulder, and walks on when she is near
 *   copycat                 she copies the verb he is performing, a beat late, slightly wrong (stage.js calls copyFor)
 *   idle together           25 s idle beside each other: she settles against him and sleeps; the first tap only makes him look
 *   hopscotch               (Spring) on the stepping stones she steps only on stones he has stepped on
 *   gaze                    she looks up at him far more than he looks at her; when he does look, he holds it
 */
const TOGETHER_IDLE = 25;
const LOOKBACK_FAR = 3.5;
const direct = promise => promise;
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();

export function createTender(g) {
  const P = g.phoebus;
  const pip = g.pip;
  const T = { ties: new Map(), sleep: null, lookBack: null, hop: null, idleT: 0, gazeT: 8, copies: { sit: 0 } };
  const sa = [];
  const sb = [];

  const moment = (id) => tenderStory.moments[id] || (id === 'hopscotch' ? { title: tenderStory.toys.hopscotch.title, lines: tenderStory.toys.hopscotch.lines, chapter: 'spring' } : null);
  T.moment = moment;
  /** is this tender moment counted in the current chapter? */
  T.counts = (id) => {
    const m = moment(id);
    return !!m && m.chapter === active.id;
  };
  T.found = (id, opts) => (T.counts(id) ? foundMoment(g, id, opts) : false);
  T.bathLessonOn = () => state.flags.bathLesson && active.id === 'spring';

  // ------------------------------------------------------------------------------------------------ ties (per-frame bindings)
  /** run fn(dt) every frame until untied; returns the untie function */
  const tie = (name, fn, undo) => {
    untie(name);
    T.ties.set(name, { fn, undo });
    return () => untie(name);
  };
  const untie = (name) => {
    const t = T.ties.get(name);
    if (!t) return;
    T.ties.delete(name);
    try {
      if (t.undo) t.undo();
    } catch (e) { /* */ }
  };
  T.untie = untie;
  T.tied = (name) => T.ties.has(name);

  const sideOf = (a, b) => {
    const dx = b.pos.x - a.pos.x;
    const dz = b.pos.z - a.pos.z;
    return dx * Math.cos(a.heading) - dz * Math.sin(a.heading) >= 0 ? 1 : -1;
  };
  T.sideOf = sideOf;
  /**
   * Pip comes to (x, z) beside him without passing through him: if the straight line runs through his body she first walks round
   * the nearer end of him (his head or his tail end, a body-length out), and only the last little way is a ghost move (the one that
   * may brush his fur as she settles). She stands to walk (never slides along sitting).
   */
  T.comeTo = async (x, z, { speed = 1.6, tol = 0.05, face = undefined, wait = direct } = {}) => {
    pip.mode = 'stand';
    // (round him on an oval that keeps her body clear of his, from where she joins it to where she leaves it for her spot: the shorter way
    // round. Straight to it when the straight line does not go through him. From right behind him, round an end of him was still through him)
    const h = P.faceTarget ?? P.heading; // (the way he is about to face, if he is still turning)
    const fx = Math.sin(h);
    const fz = Math.cos(h);
    const lx = Math.cos(h);
    const lz = -Math.sin(h);
    const cx0 = P.pos.x + fx * P.dims.bodyL * 0.6; // (his volume is forward of his feet: chest and head)
    const cz0 = P.pos.z + fz * P.dims.bodyL * 0.6;
    const A = P.dims.bodyL * 1.6 + pip.dims.bodyL * 1.1 + 0.12;
    const Bw = P.dims.bodyW + pip.dims.bodyW + pip.dims.bodyL * 0.5 + 0.12;
    const loc = (px, pz) => ({ u: ((px - cx0) * fx + (pz - cz0) * fz) / A, v: ((px - cx0) * lx + (pz - cz0) * lz) / Bw });
    const through = (ax, az, bx, bz) => {
      const a = loc(ax, az);
      const b = loc(bx, bz);
      const du = b.u - a.u;
      const dv = b.v - a.v;
      const t = Math.max(0, Math.min(1, -(a.u * du + a.v * dv) / (du * du + dv * dv || 1e-9)));
      return Math.hypot(a.u + du * t, a.v + dv * t) < 0.98;
    };
    // (a spot against him is inside the oval: what matters is the way to the edge of the oval beside it; and from inside it already, she
    // is beside him and simply steps across)
    const tq = loc(x, z);
    const tr = Math.hypot(tq.u, tq.v);
    const ex = tr < 1 ? cx0 + (fx * tq.u * A + lx * tq.v * Bw) * (1.02 / Math.max(tr, 0.05)) : x;
    const ez = tr < 1 ? cz0 + (fz * tq.u * A + lz * tq.v * Bw) * (1.02 / Math.max(tr, 0.05)) : z;
    let sq = loc(pip.pos.x, pip.pos.z);
    // (from right against him, tucked under his chin, to his side: the straight way is across his chest. Out first, straight away from
    // him to the edge of the oval, and round from there)
    if (Math.hypot(sq.u, sq.v) <= 1) {
      const a = loc(pip.pos.x, pip.pos.z);
      const b = loc(x, z);
      const du = b.u - a.u;
      const dv = b.v - a.v;
      const t = Math.max(0, Math.min(1, -(a.u * du + a.v * dv) / (du * du + dv * dv || 1e-9)));
      const mid = Math.hypot(a.u + du * t, a.v + dv * t);
      if (mid < Math.min(Math.hypot(a.u, a.v), Math.hypot(b.u, b.v)) - 0.08) {
        const r = Math.max(Math.hypot(sq.u, sq.v), 0.05);
        await wait(pip.goTo(cx0 + (fx * sq.u * A + lx * sq.v * Bw) * (1.04 / r), cz0 + (fz * sq.u * A + lz * sq.v * Bw) * (1.04 / r), { speed, tol: 0.12, ghost: true, arrive: 99 }));
        sq = loc(pip.pos.x, pip.pos.z);
      }
    }
    if (Math.hypot(sq.u, sq.v) > 1 && through(pip.pos.x, pip.pos.z, ex, ez)) {
      const N = 14;
      const at = (i) => {
        const ang = ((((i % N) + N) % N) / N) * Math.PI * 2;
        return { x: cx0 + fx * Math.cos(ang) * A * 1.04 + lx * Math.sin(ang) * Bw * 1.04, z: cz0 + fz * Math.cos(ang) * A * 1.04 + lz * Math.sin(ang) * Bw * 1.04 };
      };
      const angOf = (px, pz) => {
        const q = loc(px, pz);
        return Math.round((Math.atan2(q.v, q.u) / (Math.PI * 2)) * N);
      };
      const i0 = angOf(pip.pos.x, pip.pos.z);
      const i1 = angOf(x, z);
      let d = i1 - i0;
      d = ((d % N) + N) % N;
      const step = d <= N / 2 ? 1 : -1;
      const n = step > 0 ? d : N - d;
      for (let k = 0; k <= n; k++) {
        const w = at(i0 + k * step);
        await wait(pip.goTo(w.x, w.z, { speed, tol: 0.18, arrive: 99 }));
        if (!through(pip.pos.x, pip.pos.z, ex, ez)) break;
      }
    }
    // (the last steps in: she stops where she touches him, not inside him; the scene settles the contact once she has turned)
    const inTo = pip.goTo(x, z, { speed, tol, ghost: true, face });
    // (stopped a frame's step short, so that the frame she would have gone in on never comes)
    await wait(Promise.race([inTo, g.waitFor(() => !pip.task || gap() < 0.006 + speed / 30)]));
    if (pip.task) {
      pip.cancelTask();
      if (face !== undefined) pip.face(face);
    }
  };
  const gap = () => {
    P.root.updateMatrixWorld(true);
    pip.root.updateMatrixWorld(true);
    catSpheres(P, sa);
    catSpheres(pip, sb);
    let m = 1e9;
    for (const a of sa) {
      if (a.kind === 'tail') continue;
      for (const b of sb) {
        if (b.kind === 'tail') continue;
        m = Math.min(m, Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) - a.r - b.r);
      }
    }
    return m;
  };
  T.gap = gap;

  /** where Pip stands so her body just touches his on `side` (+1 = his left), at his heading */
  T.besideSpot = (side = sideOf(P, pip), extra = 0.0, back = 0) => {
    const d = P.dims.bodyW * 0.95 + pip.dims.bodyW * 0.95 + extra;
    const h = P.heading;
    return { x: P.pos.x + Math.cos(h) * side * d - Math.sin(h) * back, z: P.pos.z - Math.sin(h) * side * d - Math.cos(h) * back };
  };

  // ------------------------------------------------------------------------------------------------ lean
  /** she shifts her weight onto him: her body tips toward him, her head rests over; he shifts a fraction to take it */
  T.lean = (on = true) => {
    if (!on) return untie('lean');
    const s = sideOf(pip, P); // he is on her +1 side
    pip.anim.lean = 1.7 * s;
    pip.anim.headLean = -0.22 * s;
    P.anim.lean = -0.55 * sideOf(P, pip);
    return tie(
      'lean',
      () => {
        // (re-aim every frame: either may have turned)
        const s2 = sideOf(pip, P);
        pip.anim.lean = 1.7 * s2;
        pip.anim.headLean = -0.22 * s2;
        P.anim.lean = -0.55 * sideOf(P, pip);
      },
      () => {
        pip.anim.lean = 0;
        pip.anim.headLean = 0;
        P.anim.lean = 0;
      }
    );
  };

  // ------------------------------------------------------------------------------------------------ tail tuck
  // His tail is laid along a path that leaves his rump, goes out behind her, and curls forward round her far side, as close as it
  // can hug her without passing into her (her body and head volumes, and the ground). Re-solved a few times a second.
  const NT = P.rig.tail.length;
  const tuckPath = { yaws: new Array(NT).fill(0), pitches: new Array(NT).fill(0) };
  let tuckT = 0;
  function solveTuck() {
    P.root.updateMatrixWorld(true);
    pip.root.updateMatrixWorld(true);
    catSpheres(pip, sb);
    const body = sb.filter((s) => s.kind !== 'tail');
    P.rig.tail[0].getWorldPosition(_v);
    const base = _v.clone();
    const segLen = P.dims.tailLen / NT;
    const tr = P.dims.tailR * 0.9;
    const s = sideOf(P, pip);
    const h = P.heading;
    let best = null;
    // candidates: how hard the tail turns toward her at the root (k0) and along its length (dk)
    for (const k0 of [0.35, 0.55, 0.75, 0.95]) {
      for (const dk of [0.3, 0.38, 0.46, 0.54, 0.62]) {
        let x = base.x;
        let y = base.y;
        let z = base.z;
        let clear = 1e9;
        let wrap = 0;
        const yaws = [];
        const pits = [];
        for (let i = 0; i < NT; i++) {
          const k = k0 + dk * i;
          const yaw = h + s * (Math.PI - k);
          // Lay the actual chain on the surface. Clamping only the
          // predicted height left the animated tip inside the flagstone
          // where the ground solve would kick it up through Pip.
          const sx = Math.sin(yaw), sz = Math.cos(yaw);
          const floor = g.world.heightAt(x + sx * segLen, z + sz * segLen) + tr + .009;
          const pit = Math.asin(clamp((floor - y) / segLen, -.78, .78));
          yaws.push(yaw);
          pits.push(pit);
          const run = Math.cos(pit) * segLen;
          const dx = sx * run, dy = Math.sin(pit) * segLen, dz = sz * run;
          for (const b of body) {
            const bx = b.x - x, by = b.y - y, bz = b.z - z;
            const u = clamp((bx * dx + by * dy + bz * dz) / (segLen * segLen), 0, 1);
            clear = Math.min(clear, Math.hypot(bx - u * dx, by - u * dy, bz - u * dz) - b.r - tr);
          }
          x += dx;
          y += dy;
          z += dz;
        }
        // how far round her the tip has come (forward along her flank is the goal)
        wrap = (x - pip.pos.x) * Math.sin(h) + (z - pip.pos.z) * Math.cos(h);
        const score = clear < 0.026 ? -1e9 + clear : wrap - Math.max(0, clear - 0.05) * 3;
        if (!best || score > best.score) best = { score, yaws, pits, clear };
      }
    }
    if (best) {
      for (let i = 0; i < NT; i++) {
        tuckPath.yaws[i] = best.yaws[i];
        tuckPath.pitches[i] = best.pits[i];
      }
    }
    return best;
  }
  T.tuck = (on = true) => {
    if (!on) return untie('tuck');
    solveTuck();
    P.anim.tailLay = tuckPath;
    P.stillTail = true;
    tuckT = 0;
    let settleAt = 1.2;
    return tie(
      'tuck',
      (dt) => {
        // (the tail swinging round may nudge her off him: she settles back against him, now and then)
        if ((settleAt -= dt) <= 0) {
          settleAt = 1.0;
          if (T.gap() > 0.015) settleContact(pip, P, P.pos.x - pip.pos.x, P.pos.z - pip.pos.z);
        }
        tuckT -= dt;
        if (tuckT <= 0) {
          tuckT = 0.2;
          T.tuckInfo = solveTuck();
        }
        P.anim.tailLay = tuckPath;
      },
      () => {
        P.anim.tailLay = null;
        P.stillTail = false;
      }
    );
  };

  // ------------------------------------------------------------------------------------------------ a paw on his paw
  /** her nearer front paw goes on top of his and stays; `on` false lifts it */
  T.pawOnPaw = (on = true) => {
    if (!on) return untie('paw');
    const s = sideOf(pip, P); // he is on her +1 side (her left)
    const herLeg = s > 0 ? 1 : 0; // (leg 1 is at +x, her left)
    const hisLeg = sideOf(P, pip) > 0 ? 1 : 0; // his paw on her side
    pip.anim.reach = { leg: herLeg, x: 0, y: 0, z: 0, w: 1 };
    return tie(
      'paw',
      () => {
        // the top of his paw, a little back from the toes
        const leg = P.rig.legs[hisLeg];
        const d = P.rig.dims;
        _v.set(0, -d.legLen + d.legR * 0.95, d.legR * 0.55);
        leg.localToWorld(_v);
        const R = pip.anim.reach;
        if (R) {
          R.x = _v.x;
          R.y = _v.y + pip.dims.legR * 0.35;
          R.z = _v.z;
        }
      },
      () => {
        pip.anim.reach = null;
      }
    );
  };

  // ------------------------------------------------------------------------------------------------ kneading
  /** she makes biscuits on his flank: paws push in turn, toes spread, eyes shut; his flank gives under each push */
  T.knead = (on = true, rate = 0.95) => {
    if (!on) return untie('knead');
    pip.anim.knead = 1;
    pip.anim.kneadRate = rate;
    pip.anim.eyesShut = 1;
    // A flank is almost vertical, unlike the blanket in Winter. Anchor
    // the two presses to his moving coat, on either side of a rib.
    const side = sideOf(P, pip);
    const targets = [new THREE.Vector3(), new THREE.Vector3()];
    return tie(
      'knead',
      () => {
        P.anim.dent = pip.anim.kneadPress || 0;
        const d = P.rig.dims;
        for (let i = 0; i < 2; i++) {
          // Press below her chin, on the lower curve of his flank. A
          // target at mid-height puts her wrist inside her cheek.
          const z = .572 * d.bodyL + (i ? side : -side) * .51 * pip.dims.bodyW;
          targets[i].set(side * (.86 * d.bodyW + .33 * pip.dims.legR), .22 * d.bodyH, z);
          P.rig.body.localToWorld(targets[i]);
        }
        pip.anim.kneadTargets = targets;
      },
      () => {
        pip.anim.kneadTargets = null;
        pip.anim.knead = 0;
        P.anim.dent = 0;
      }
    );
  };

  // ------------------------------------------------------------------------------------------------ hiding between his legs
  /** frightened: she bolts in between his front legs and looks out from there; his stance widens to make room */
  T.hide = async (speed = 5, wait = direct) => {
    const h = P.heading;
    const fw = { x: Math.sin(h), z: Math.cos(h) };
    P.anim.stanceWide = 1;
    P.anim.lean = 0;
    // (in under him she is down on her belly: his chest is just above her back, her head out under his chin)
    const d = P.dims.bodyL * 0.95;
    pip.mode = 'stand';
    // (round him to in front of him, not through him, wherever she starts)
    await wait(T.comeTo(P.pos.x + fw.x * (d + 0.5), P.pos.z + fw.z * (d + 0.5), { speed, wait, tol: 0.1 }));
    g.noSeparate = true; // (she ducks in under him: the bodies are kept apart by the pose, not by pushing)
    pip.face(h);
    pip.mode = 'lie';
    pip.express('worried');
    await wait(g.wait(0.25));
    // (in toward him, and no further than touching: she is stopped by his chest, not slid inside it and pushed out again)
    const inTo = pip.goTo(P.pos.x + fw.x * d, P.pos.z + fw.z * d, { ghost: true, speed: 0.8, tol: 0.03 });
    await wait(Promise.race([inTo, g.waitFor(() => !pip.task || gap() < 0.012)]));
    pip.cancelTask();
    pip.face(h);
    pip.anim.listen = 1;
    await wait(g.wait(0.5));
    // forward until nothing of her is inside him, then back in until she is pressed against him
    for (let k = 0; k < 30 && T.gap() < 0; k++) {
      pip.pos.x += fw.x * 0.02;
      pip.pos.z += fw.z * 0.02;
      pip.root.position.x = pip.pos.x;
      pip.root.position.z = pip.pos.z;
    }
    settleContact(pip, P, -fw.x, -fw.z);
    g.noSeparate = false;
    return tie(
      'hide',
      () => {
        pip.look(0, -0.15);
      },
      () => {
        P.anim.stanceWide = 0;
        pip.anim.listen = 0;
        pip.look(0, 0);
        g.noSeparate = false;
      }
    );
  };
  T.unhide = async (side = 1, speed = 1.6, wait = direct) => {
    untie('hide');
    // out forward first (she is under him), then round to his side
    const h = P.heading;
    pip.mode = 'stand';
    await wait(pip.goTo(pip.pos.x + Math.sin(h) * 0.35, pip.pos.z + Math.cos(h) * 0.35, { ghost: true, speed, tol: 0.08 }));
    const sp = T.besideSpot(side, 0.02);
    await wait(T.comeTo(sp.x, sp.z, { speed, wait, tol: 0.05 })); // (round the front of him to his side, not across his chest)
    pip.face(P.heading);
  };

  // ------------------------------------------------------------------------------------------------ asleep standing up
  /** she is asleep, standing up: the head goes down in stages, she sways, and tips sideways against him; he steps in to catch her */
  T.asleepStanding = async (wait) => {
    const s = sideOf(pip, P);
    pip.mode = 'stand';
    pip.express('sleepy');
    pip.anim.sway = 0.6;
    for (const [n, shut] of [[0.18, 0.4], [0.36, 0.7], [0.56, 1]]) {
      pip.anim.nod = n;
      pip.anim.nodRate = 9;
      pip.anim.eyesShut = shut;
      await wait(0.75);
      pip.anim.nod = n - 0.08; // (a little bob back up each time)
      await wait(0.35);
    }
    pip.anim.nod = 0.5;
    pip.anim.sway = 1;
    await wait(0.9);
    // he takes half a step sideways, so that she has something to fall against
    const sp = T.besideSpot(sideOf(P, pip), -0.02);
    const toward = { x: pip.pos.x - sp.x, z: pip.pos.z - sp.z };
    const ph = P.heading;
    await P.goTo(P.pos.x + toward.x * 0.6, P.pos.z + toward.z * 0.6, { ghost: true, speed: 0.6, tol: 0.03 });
    P.face(ph);
    pip.anim.sway = 0;
    pip.anim.lean = 2.4 * s;
    pip.anim.headLean = -0.3 * s;
    pip.express('asleep');
    P.anim.lean = -0.6 * sideOf(P, pip);
    await wait(0.8);
    // (and she rests against him: the last of the gap closes)
    settleContact(pip, P, P.pos.x - pip.pos.x, P.pos.z - pip.pos.z);
    await wait(0.4);
  };
  T.wakeUp = () => {
    pip.anim.nod = 0;
    pip.anim.nodRate = 2.5;
    pip.anim.sway = 0;
    pip.anim.eyesShut = 0;
    pip.anim.lean = 0;
    pip.anim.headLean = 0;
    P.anim.lean = 0;
  };

  // ------------------------------------------------------------------------------------------------ the two-shot
  /**
   * A close two-shot: the camera side-on to the line between their faces, both faces in the picture, on the side of the camera
   * as it is now (so it never swings round). dist: metres from the middle; up: how far above their heads; lead: + toward Pip.
   * push: { dist, dur } a slow push in to that distance. Held until cam.release() / clearShot().
   */
  T.twoShot = ({ dist = 1.9, up = 0.32, lead = 0.0, push = null, rate = 2.2, snap = false, look = -0.06, fit = true } = {}) => {
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    P.root.updateMatrixWorld(true);
    pip.root.updateMatrixWorld(true);
    P.rig.head.getWorldPosition(a);
    pip.rig.head.getWorldPosition(b);
    const M = a.clone().lerp(b, 0.5 + lead);
    let nx = -(b.z - a.z);
    let nz = b.x - a.x;
    const l = Math.hypot(nx, nz) || 1;
    nx /= l;
    nz /= l;
    const cp = g.camera.position;
    // (on the side their faces are turned to, if they are turned one way: two faces, not the back of a head; else the camera's side)
    const fsum = nx * (Math.sin(P.heading) + Math.sin(pip.heading)) + nz * (Math.cos(P.heading) + Math.cos(pip.heading));
    if (Math.abs(fsum) > 0.4 ? fsum < 0 : nx * (cp.x - M.x) + nz * (cp.z - M.z) < 0) {
      nx = -nx;
      nz = -nz;
    }
    const at = (d) => [M.x + nx * d, M.y + up * (d / dist), M.z + nz * d];
    const lk = [M.x, M.y + look, M.z];
    g.cam.setShot({ pos: at(dist), look: lk, pos2: push ? at(push.dist) : null, look2: push ? lk : null, dur: push ? push.dur : 10, rate, snap, fit });
    return { x: nx, z: nz };
  };

  // ------------------------------------------------------------------------------------------------ freeing everything
  T.releaseAll = () => {
    for (const k of [...T.ties.keys()]) untie(k);
    for (const c of [P, pip]) c.anim.clearTender();
    P.anim.lean = 0;
    pip.anim.lean = 0;
    P.stillTail = false;
    P.anim.tailLay = null;
  };

  // ======================================================================================================== standing behaviours
  const scenery = () => g.mode === 'play' && !g.stage.busy && !(g.moments && g.moments.busy) && !g.ui.dialogue.visible && g.player === P && P.root.visible;
  T.free = scenery;

  // ---- the look back ----
  // He never stops or slows a walk the player asked for. When she has fallen behind, he glances back over his shoulder as he walks (the
  // head only), and she scampers to catch up (pipFollow.js `hurry`). The thought plays once, as a bubble that blocks nothing.
  const GLANCE = 1.3;
  function lookBackUpdate(dt) {
    const lb = T.lookBack;
    const o = g.input.order;
    if (lb) {
      if (!scenery() || g.input.order !== lb.order) return endLookBack(false);
      lb.t += dt;
      // over the shoulder and back (eased: a turn of the head, not a snap)
      if (lb.t < GLANCE) P.lookAtPoint(pip.pos.x, pip.pos.z, 0.05);
      if (lb.t > 0.5 && !lb.thought && !state.moments.theLookBack && T.counts('theLookBack')) {
        lb.thought = true;
        T.found('theLookBack', { quiet: true });
        g.ui.bubbles.show(P, moment('theLookBack').lines[0].text, { kind: 'thought', who: 'phoebus', dur: 4.2 });
      }
      if (lb.t >= GLANCE) endLookBack(true);
      return;
    }
    T.lbCool = Math.max(0, (T.lbCool || 0) - dt);
    if (!o || o.state !== 'walk' || !scenery() || !g.pipAI.enabled || T.lbCool > 0 || P.speed < 0.6 || pip.visibleScale < 0.9) return;
    if (g.pipAI.behavior === 'lead') return; // (Winter: she leads; the looking back is hers now, pipFollow.js _lead)
    const dx = pip.pos.x - P.pos.x;
    const dz = pip.pos.z - P.pos.z;
    const d = Math.hypot(dx, dz);
    const behind = dx * Math.sin(P.heading) + dz * Math.cos(P.heading) < 0;
    const left = Math.hypot(o.x - P.pos.x, o.z - P.pos.z);
    if (d > LOOKBACK_FAR && behind && left > 1.6) {
      T.lookBack = { order: o, t: 0, thought: false };
      T.lookBackCount = (T.lookBackCount || 0) + 1;
      // she sees him look, and hurries (a scamper, until she is back with him)
      if (g.pipAI.hurry !== undefined) g.pipAI.hurry = 6;
    }
  }
  function endLookBack(resume) {
    T.lookBack = null;
    T.lbCool = 5;
    P.look(0, 0);
    void resume;
  }
  T.endLookBack = endLookBack;

  // ---- idle together: she falls asleep against him; the first tap only makes him look ----
  function idleUpdate(dt) {
    if (T.sleep) return;
    const near = Math.hypot(pip.pos.x - P.pos.x, pip.pos.z - P.pos.z) < 2.4;
    const ok = scenery() && !g.pet.active && !g.daydream?.active && !g.input.order && P.speed < 0.1 && pip.speed < 0.3 && near && g.pipAI.enabled && P.frozen <= 0 && !(g.sprinkler.on || g.sprinkler.level > 0.05) && !g.ui.book.isOpen && !T.lookBack && g.tenderIdleOk !== false;
    // (a player looking round the garden is not leaving them idle: any drag, pinch or touch starts the clock again)
    const touched = (g.input.ptrs && g.input.ptrs.size > 0) || g.cam.dragged !== T._dragged0;
    T._dragged0 = g.cam.dragged;
    if (touched) T.idleT = 0;
    // (Pip's chatter is idling together too: the clock holds while they talk, and she settles when the talk is done)
    const talking = !!(g.moments.chat && g.moments.chat.run && !g.moments.disabled);
    if (touched) T.idleT = 0;
    else if (!talking) T.idleT = ok ? T.idleT + dt : 0;
    else if (!near || g.input.order) T.idleT = 0;
    if (T.idleT > TOGETHER_IDLE && !talking) {
      T.idleT = 0;
      settleTogether();
    }
  }
  async function settleTogether() {
    // the first time she settles against him while he is lying down, it is Biscuits (a moment; then she sleeps)
    if (T.counts('biscuits') && !state.moments.biscuits && g.moments && g.moments.tenderMoment) {
      T.biscuitsThenSleep = true;
      await g.moments.tenderMoment('biscuits', { lie: true });
      T.biscuitsThenSleep = false;
      if (g.mode !== 'play' || g.stage.busy) return;
    }
    const sl = (T.sleep = { phase: 'settling', taps: 0, t: 0 });
    g.pipAI.enabled = false;
    pip.cancelTask();
    // he lies down where he is; she comes round to his side and curls up against it
    P.mode = 'lie';
    P.express('content');
    const side = sideOf(P, pip);
    const sp = T.besideSpot(side, 0.12);
    pip.mode = 'stand';
    pip.express('sleepy');
    await pip.goTo(sp.x, sp.z, { speed: 1.2, tol: 0.06 });
    if (T.sleep !== sl) return;
    pip.face(P.heading);
    pip.mode = 'curl';
    pip.express('asleep');
    await g.wait(1.2);
    if (T.sleep !== sl) return;
    g.purrOk = true;
    g.purrVolume = 0.22;
    T.tuck(true);
    sl.phase = 'asleep';
    g.cam.push = 0.9; // (in a little on the two of them asleep: it eases back when he moves)
    g.zzz.start(() => ({ x: pip.pos.x, y: 0.45, z: pip.pos.z }));
  }
  /** a tap while she sleeps against him: the first is only a look (to the camera, then down at her); the second wakes them */
  T.tapGate = () => {
    const sl = T.sleep;
    if (!sl || sl.phase === 'waking') return false;
    sl.taps++;
    // (the swallowed first tap, a look to the camera and down at her, happens once in the whole game; after that a tap moves him at once)
    if (sl.taps === 1 && !state.hints.wakeLook) {
      state.hints.wakeLook = true;
      if (g.save) g.save.write();
      (async () => {
        // he looks at the camera, then at her, and stays where he is
        const camYaw = Math.atan2(g.camera.position.x - P.pos.x, g.camera.position.z - P.pos.z);
        // Lift clear of the ground (and low garden props) before the
        // sideways sweep. The paws stay planted through this first tap.
        P.look(0, -.58);
        P.express('stunned');
        await g.wait(.23);
        if (T.sleep !== sl) return;
        P.look(clamp(angDiff(P.heading, camYaw), -1.2, 1.2), -.58);
        await g.wait(.87);
        if (T.sleep !== sl) return;
        P.lookAtPoint(pip.pos.x, pip.pos.z, -.58);
        P.express('fond');
        await g.wait(.27);
        if (T.sleep !== sl) return;
        P.lookAtPoint(pip.pos.x, pip.pos.z, .55);
        await g.wait(.33);
        if (T.sleep === sl) P.anim.perform('slowBlink', { side: sideOf(P, pip) });
      })();
      return true;
    }
    wake();
    return false; // (the second tap goes through: he moves at once)
  };
  function wake() {
    const sl = T.sleep;
    if (!sl) return;
    sl.phase = 'waking';
    T.sleep = null;
    g.cam.push = 0;
    g.purrOk = false;
    g.purrVolume = 0;
    g.zzz.stop();
    untie('tuck');
    P.look(0, 0);
    P.mode = 'stand';
    P.express('proud');
    pip.mode = 'stand';
    pip.express('sleepy');
    (async () => {
      await pip.play('stretch');
      pip.express('content');
      if (!T.sleep && g.mode === 'play') g.pipAI.enabled = true;
    })();
  }
  T.wake = wake;

  // ---- hopscotch (Spring): only the stones he has stood on ----
  function hopUpdate(dt) {
    const stones = g.world.stones;
    if (active.id !== 'spring' || !stones || !g.pipAI.enabled || !scenery()) {
      if (T.hop) endHop();
      return;
    }
    const onStone = (c) => stones.findIndex((s) => Math.hypot(s.x - c.pos.x, s.z - c.pos.z) < 0.3);
    const ps = onStone(P);
    if (!T.hop) {
      if (ps < 0 || P.speed < 0.5) return;
      T.hop = { trail: [ps], i: -1, t: 0, crossed: new Set([ps]), cool: 0 };
      g.pipAI.override = hopControl;
      return;
    }
    const H = T.hop;
    H.t += dt;
    if (ps >= 0 && H.trail[H.trail.length - 1] !== ps) {
      H.trail.push(ps);
      H.crossed.add(ps);
      H.lastOn = H.t;
    } else if (ps >= 0) H.lastOn = H.t;
    if (H.crossed.size >= 3 && !state.moments.hopscotch && T.counts('hopscotch') && !H.said) {
      H.said = true;
      sayLines(moment('hopscotch').lines, 0.6).then(() => T.found('hopscotch'));
    }
    // he has left the stones and she has caught up with the end of his trail: back to following
    if (H.t - (H.lastOn || 0) > 1.2 && H.i >= H.trail.length - 1 && !H.moving) endHop();
    else if (H.t > 40) endHop();
  }
  function hopControl(dt) {
    const H = T.hop;
    if (!H) return undefined;
    const stones = g.world.stones;
    if (H.moving) {
      const s = stones[H.trail[H.i]];
      // If he doubles back mid-hop, leave him the stone. Otherwise both
      // cats can keep pressing towards its centre forever.
      if (P.distTo(s.x, s.z) < .75) {
        endHop();
        return undefined;
      }
      if (Math.hypot(s.x - pip.pos.x, s.z - pip.pos.z) < 0.08) {
        H.moving = false;
        H.wait = 0.25;
        pip.mode = 'stand';
      } else return { x: s.x, z: s.z, speed: 2.4, tol: 0.05, arrive: 99, free: true };
    }
    if (H.wait > 0) {
      H.wait -= dt;
      pip.lookAtPoint(P.pos.x, P.pos.z, -0.1);
      return null;
    }
    // the next stone he stood on, if he is far enough ahead
    if (H.i < H.trail.length - 1) {
      const nextS = stones[H.trail[H.i + 1]];
      if (P.distTo(nextS.x, nextS.z) < 1.02) {
        pip.faceToward(P.pos.x, P.pos.z);
        pip.lookAtPoint(P.pos.x, P.pos.z, -.12);
        return null;
      }
      const d = Math.hypot(nextS.x - pip.pos.x, nextS.z - pip.pos.z);
      if (H.i < 0 && d > 2.2) return { x: nextS.x, z: nextS.z, speed: 3, tol: 0.3, arrive: 3 }; // (walk up to the first one)
      H.i++;
      H.moving = true;
      pip.play('hop', { dur: Math.min(0.55, 0.25 + d * 0.3) });
      return { x: nextS.x, z: nextS.z, speed: 2.4, tol: 0.05, arrive: 99, free: true };
    }
    pip.faceToward(P.pos.x, P.pos.z);
    pip.lookAtPoint(P.pos.x, P.pos.z, -0.15);
    return null;
  }
  function endHop() {
    T.hop = null;
    if (g.pipAI.override === hopControl) g.pipAI.override = null;
  }

  /** a few lines as speech bubbles over their heads (non-blocking: control stays with the player) */
  async function sayLines(lines, gapS = 0.3) {
    for (const l of lines) {
      if (l.who === 'thought') await g.ui.bubbles.show(P, l.text, { kind: 'thought', who: 'phoebus' });
      else if (l.who === 'action') await g.ui.bubbles.show(pip, l.text, { kind: 'caption', dur: 2.6 });
      else {
        const cat = l.who === 'pip' ? pip : P;
        cat.anim.speaking = true;
        snd.voice(l.who, l.text, { cps: Math.max(10, l.text.length / 1.4), volume: 0.45 });
        await g.ui.bubbles.show(cat, l.text, { kind: 'speech', who: l.who });
        cat.anim.speaking = false;
        snd.voiceStop();
      }
      await g.wait(gapS);
    }
  }
  T.sayLines = sayLines;

  // ---- gaze: she looks up at him a great deal; he looks at her rarely, and holds it ----
  function gazeUpdate(dt) {
    if (!scenery() || !g.pipAI.enabled || T.sleep || T.lookBack) return;
    const d = Math.hypot(pip.pos.x - P.pos.x, pip.pos.z - P.pos.z);
    T.gazeT -= dt;
    const hg = T.hisGaze;
    if (hg) {
      hg.t += dt;
      P.lookAtPoint(pip.pos.x, pip.pos.z, 0.2);
      if (hg.t > 0.9 && !hg.blinked && hg.blink) {
        hg.blinked = true;
        P.anim.perform('slowBlink', { side: sideOf(P, pip) });
      }
      if (hg.t > 3.2 || P.speed > 0.4 || d > 3.5) {
        T.hisGaze = null;
        P.look(0, 0);
        P.express('proud');
        T.gazeT = 20 + Math.random() * 18;
      }
      return;
    }
    if (!g.pet.active && !g.daydream?.active && T.gazeT <= 0 && P.speed < 0.1 && d < 2.6 && !g.input.order) {
      T.hisGaze = { t: 0, blink: Math.random() < 0.4 };
      P.express('fond');
    }
  }

  // ---- noses (Summer on): whenever they come back together after being far apart, they touch noses before anything else ----
  const NOSE_FAR = 10;
  const NOSE_NEAR = 2.2;
  function nosesUpdate() {
    if (active.id === 'spring' || !P.root.visible || pip.visibleScale < 0.5) return;
    const d = Math.hypot(pip.pos.x - P.pos.x, pip.pos.z - P.pos.z);
    if (d > NOSE_FAR || pip.area !== P.area) T.noseApart = true;
    // (only once they are both on the same side of everything, in free play, and nothing is between them)
    // (never while he is walking somewhere the player sent him: it waits until he stands, and a tap ends it at once)
    if (!T.noseApart || T.nose || d > NOSE_NEAR || !scenery() || !g.pipAI.enabled || T.lookBack || T.sleep || g.habits?.active || g.pet.active || g.daydream.active || g.input.order || P.speed > 0.3) return;
    if (pip.area !== P.area || pip.crossing || P.crossing || pip.tailLow || P.tailLow) return;
    if (pip.col.blocked((pip.pos.x + P.pos.x) / 2, (pip.pos.z + P.pos.z) / 2, 0.15)) return;
    T.noseApart = false;
    noseTouch();
  }
  async function noseTouch() {
    const n = (T.nose = {});
    g.pipAI.enabled = false;
    const live = () => T.nose === n && scenery() && !g.input.order;
    const done = () => {
      if (T.nose !== n) return;
      T.nose = null;
      g.cam.push = 0;
      P.look(0, 0);
      pip.look(0, 0);
      if (g.mode === 'play' && !g.stage.busy) g.pipAI.enabled = true;
    };
    try {
      // she comes straight up to him, nose first; he turns his head to meet her
      const dx = P.pos.x - pip.pos.x;
      const dz = P.pos.z - pip.pos.z;
      const l = Math.hypot(dx, dz) || 1;
      const reach = P.dims.headR + pip.dims.headR + P.dims.bodyL * 0.6;
      pip.mode = 'stand';
      const tx = P.pos.x - (dx / l) * reach;
      const tz = P.pos.z - (dz / l) * reach;
      if (pip.col.blocked(tx, tz, pip.radius)) return done(); // (no room to come nose to nose here: they will next time)
      await pip.goTo(tx, tz, { speed: 2.0, tol: 0.1 });
      if (!live()) return done();
      pip.faceToward(P.pos.x, P.pos.z);
      if (!g.input.order) P.faceToward(pip.pos.x, pip.pos.z);
      await g.wait(0.35);
      if (!live()) return done();
      // (in until they touch: the nearest of their volumes, which, facing, are their faces; never into the scenery)
      const sx = pip.pos.x;
      const sz = pip.pos.z;
      settleContact(pip, P, dx, dz);
      if (pip.col.blocked(pip.pos.x, pip.pos.z, pip.radius)) {
        pip.pos.x = sx;
        pip.pos.z = sz;
      }
      // (the camera in a little on the two of them; each turned a little to it, and looking the rest of the way with the head: nose to
      // nose, both faces three-quarters, not two profiles)
      g.cam.push = 0.85;
      {
        const cp = g.camera.position;
        for (const [c, o] of [[pip, P], [P, pip]]) {
          if (c === P && g.input.order) continue;
          const toO = Math.atan2(o.pos.x - c.pos.x, o.pos.z - c.pos.z);
          let d = Math.atan2(cp.x - c.pos.x, cp.z - c.pos.z) - toO;
          d = Math.atan2(Math.sin(d), Math.cos(d));
          const h = toO + Math.max(-0.55, Math.min(0.55, d * 0.4));
          c.heading = c.faceTarget = h;
          let y = toO - h;
          y = Math.atan2(Math.sin(y), Math.cos(y));
          c.look(y * 0.8, c === pip ? -0.05 : 0.1);
        }
      }
      pip.anim.eyesShut = 0.6;
      P.anim.eyesShut = 0.6;
      if (!state.moments.noses && T.counts('noses')) {
        T.found('noses');
        g.ui.bubbles.show(pip, moment('noses').lines[0].text, { kind: 'caption', dur: 2.8 });
      }
      await g.wait(1.5); // (long enough to be seen, and for the camera to come in)
      pip.anim.eyesShut = 0;
      P.anim.eyesShut = 0;
      g.cam.push = 0;
    } finally {
      done();
    }
  }
  T.noseTouch = noseTouch;

  // ======================================================================================================== copycat
  const COPY = new Set(['sit', 'meow', 'knock', 'bath', 'look']);
  /** stage.js: a verb scene is starting; Pip (taken off her brain for it) copies it, unless the scene stages her itself */
  T.copyFor = (c, verb) => {
    if (!COPY.has(verb) || !c.pipOn || g.player !== P) return;
    // These scenes stage the entire jump, even in a minified build.
    if (verb === 'sit' && (c.id === 'bench' || c.id === 'box')) return;
    // An authored turn always takes precedence, including after bundling
    // has renamed every local variable in the scene.
    if (c.id === 'cardboardBox' || c.id === 'laundryBasket') return;
    if (c.id === 'pip' || c.id === 'phoebus') return;
    const d = Math.hypot(pip.pos.x - P.pos.x, pip.pos.z - P.pos.z);
    if (d > 3.6 || pip.visibleScale < 0.9) return;
    c.bg(copyRun(c, verb).catch((e) => {
      if (!e || !e.cancelled) throw e;
    }));
  };
  async function copyRun(c, verb) {
    const alive = () => c.alive() && g.stage.current === c && !c.pipStaged && !pip.task && !pip.anim.busy;
    const wait = (s) => c.wait(s);
    const until = async (fn, max = 8) => {
      let t = 0;
      while (!fn() && t < max) {
        await wait(0.1);
        t += 0.1;
      }
      return fn();
    };
    T.copying = verb;
    try {
      if (verb === 'sit') {
        // he sits: a beat later she sits the same way, against him, and leans
        if (!(await until(() => ['sit', 'lie', 'flop'].includes(P.mode) && P.anim.sit + P.anim.lie > 0.5, 10))) return;
        await wait(active.id === 'spring' ? .35 : .19);
        if (!alive()) return;
        const side = sideOf(P, pip);
        const sp = T.besideSpot(side, 0.03);
        if (!g.navs.pip.isReachable(sp.x, sp.z) || g.collision.blocked(sp.x, sp.z, pip.radius)) return;
        pip.mode = 'stand';
        pip.express('curious');
        await c.A(pip.goTo(sp.x, sp.z, { speed: 1.8, tol: 0.05 }));
        pip.face(P.heading);
        pip.mode = P.mode === 'lie' ? 'lie' : 'sit';
        await wait(0.5);
        if (!alive()) return;
        T.lean(true);
        pip.express('content');
        T.copies.sit++;
        T.copiedSitThisScene = c;
      } else if (verb === 'meow') {
        // he meows: she squeaks
        if (!(await until(() => P.anim.action && P.anim.action.name === 'meow', 8))) return;
        await until(() => !(P.anim.action && P.anim.action.name === 'meow'), 4);
        await wait(active.id === 'spring' ? .28 : .13);
        if (!alive()) return;
        pip.faceToward(P.pos.x, P.pos.z);
        pip.express('happy');
        const sq = pip.play('squeak', { dur: 0.9 });
        snd.sfx('pipSqueak', { volume: 0.8 });
        g.stage.puffAt(pip, 0.2);
        await c.A(sq);
        pip.express('proud');
      } else if (verb === 'knock') {
        // he knocks it: she pats the air, at nothing in particular
        if (!(await until(() => P.anim.action && P.anim.action.name === 'swipe', 8))) return;
        await until(() => !(P.anim.action && P.anim.action.name === 'swipe'), 4);
        await wait(active.id === 'spring' ? .25 : .1);
        if (!alive()) return;
        pip.faceToward(c.hx, c.hz);
        pip.express('happy');
        await c.A(pip.play('swipe', { variant: 'bat', dur: 0.8, leg: 1 }));
        if (active.id !== 'spring') {
          pip.express('proud');
          pip.faceToward(P.pos.x, P.pos.z);
          return;
        }
        await wait(0.15);
        await c.A(pip.play('swipe', { variant: 'bat', dur: 0.7, leg: 0 }));
        pip.express('proud');
        pip.faceToward(P.pos.x, P.pos.z);
      } else if (verb === 'bath') {
        // he washes: she licks a paw, the wrong one
        if (!(await until(() => P.anim.action && P.anim.action.name === 'groom', 8))) return;
        await wait(active.id === 'spring' ? .8 : .32);
        if (!alive()) return;
        pip.mode = 'sit';
        pip.express('content');
        const hisLeg = P.anim.action ? P.anim.action.leg : 1;
        const shown = g.habits.lesson('bath');
        await c.A(pip.play('groom', { dur: 2.4, leg: 1 - hisLeg, variant: shown ? null : 'eye' }));
        pip.express('proud');
      } else if (verb === 'look') {
        // he looks at it: she looks at it, then at him, then at it
        await wait(active.id === 'spring' ? .56 : .28);
        if (!alive()) return;
        const look = (x, z, p) => pip.lookAtPoint(x, z, p);
        pip.express('curious');
        pip.faceToward(c.hx, c.hz);
        look(c.hx, c.hz, 0.1);
        await wait(1.2);
        if (!alive()) return;
        look(P.pos.x, P.pos.z, -0.15);
        await wait(0.9);
        if (!alive()) return;
        look(c.hx, c.hz, 0.1);
        await wait(1.1);
      }
    } finally {
      T.copying = null;
    }
  }
  /** stage.js, as a scene ends: the third copied Sit gets its lines (once), as bubbles while control is back with the player */
  T.afterScene = (c) => {
    if (T.copiedSitThisScene === c) {
      T.copiedSitThisScene = null;
      untie('lean');
      if (T.copies.sit >= 3 && T.counts('copycat') && !state.moments.copycat) {
        T.found('copycat');
        // (the play camera leans in on the two of them for it, so the pair reads on a phone; it eases back after)
        g.cam.push = 0.9;
        sayLines(moment('copycat').lines, 0.35).finally(() => (g.cam.push = 0));
      }
    }
  };

  /** any scene or moment is starting: the standing behaviours let go at once (she wakes, he stops looking back) */
  T.beforeScene = () => {
    if (T.lookBack) endLookBack(false);
    if (T.sleep) wake();
    if (T.hop) endHop();
    T.nose = null;
    if (T.hisGaze) {
      T.hisGaze = null;
      P.look(0, 0);
    }
    T.idleT = 0;
  };

  // ======================================================================================================== frame
  T.update = (dt) => {
    for (const [, t] of T.ties) t.fn(dt);
    if (g.tenderOff || !P.root.visible) return;
    lookBackUpdate(dt);
    nosesUpdate(dt);
    idleUpdate(dt);
    hopUpdate(dt);
    gazeUpdate(dt);
    if (T.sleep && T.sleep.phase === 'asleep') {
      // nothing else may take her: a scene starting (a goal reached, a chapter beat) wakes them both
      if (g.mode !== 'play' || g.stage.busy) wake();
      else P.anim.dent = 0;
    }
  };

  T.reset = () => {
    if (T.sleep) {
      T.sleep = null;
      g.zzz.stop();
    }
    g.purrOk = false;
    g.purrVolume = 0;
    if (T.lookBack) endLookBack(false);
    endHop();
    T.hisGaze = null;
    T.nose = null;
    T.noseApart = false;
    T.idleT = 0;
    T.gazeT = 8;
    T.copies.sit = 0;
    T.copiedSitThisScene = null;
    T.releaseAll();
  };
  return T;
}
