import * as THREE from 'three';
import { LAYOUT } from '../world/layout.js';
import { SOLIDS } from '../game/volumes.js';

/**
 * The tail's contact solve. The animator poses the tail open-loop (sway, wrap, curl, a laid-out path) without knowing what is
 * round it; this pass runs once per frame after every body has moved, and bends the tail out of whatever it would pass through:
 * the scenery solids (the same ones the clip check measures), the ground, the other cat and the human's legs.
 *
 * Each segment carries a correction rotation (in its parent's frame) on top of the animated pose. Every frame the corrections
 * relax a little toward nothing, and are then pushed back out by a few Jacobian-transpose steps: each sample point along the
 * tail that is inside something asks to move out along the push direction, and that move is shared over every segment above
 * it in proportion to its lever. The tail therefore swings away from, or comes to lie along, whatever is near it; and since the
 * correction is carried from one frame to the next and only relaxes slowly, it does not pop.
 */

// A perch is exempt from navigation while a cat is sitting on it.
// The tail still needs to feel both the seat and its narrow backrest.
const bench = LAYOUT.bench;
const seat = { ...bench, vhw: .3, vhd: bench.hd, h: .565, y0: .475 };
const backrest = { ...seat, x: bench.x - .27, vhw: .05, y0: .55, h: 1.215 };
const MARGIN = 0.012; // clearance kept from scenery and the ground (the other cat moves after this pass; this absorbs it)
const CAT_MARGIN = 0.006; // clearance kept from the other cat and the human
const RELAX = 1.6; // per second: how fast a correction lets go once it is no longer needed
const MAX_STEP = 0.45; // rad per iteration per segment
const MAX_ANGLE = 2.4; // rad: the most any one segment is bent from its animated pose
const ITERS = 6;

const _q = new THREE.Quaternion();
const _qp = new THREE.Quaternion();
const _ax = new THREE.Vector3();
const _p = new THREE.Vector3();
const _o = new THREE.Vector3();
const _r = new THREE.Vector3();
const _w = new THREE.Vector3();
const _d = new THREE.Vector3();
const _sample = { x: 0, y: 0, z: 0, r: 0 };
const _push = { x: 0, y: 0, z: 0, depth: 0 };
const ID = new THREE.Quaternion();

/** add the push (out of the solid) for sphere s to `out`; returns the depth */
function pushOutOfSolids(s, near, out) {
  let deepest = 0;
  const add = (x, y, z, d) => {
    out.x += x * d;
    out.y += y * d;
    out.z += z * d;
    if (d > deepest) deepest = d;
  };
  for (const c of near.circles) {
    if (s.y - s.r > c.h) continue;
    const dx = s.x - c.x;
    const dz = s.z - c.z;
    const l = Math.hypot(dx, dz);
    const d = s.r + c.rv - l;
    if (d <= 0) continue;
    const up = c.h - (s.y - s.r);
    if (up < d) add(0, 1, 0, up);
    else if (l > 1e-5) add(dx / l, 0, dz / l, d);
    else add(1, 0, 0, d);
  }
  for (const b of near.boxes) {
    if (b.y0 && s.y + s.r < b.y0) continue;
    const hh = b.id === 'shed' ? Math.max(2.3, 3.14 - Math.abs(s.x - b.x) * 0.446) : b.h;
    if (s.y - s.r > hh) continue;
    const ax = Math.abs(s.x - b.x);
    const az = Math.abs(s.z - b.z);
    const dx = Math.max(ax - b.vhw, 0);
    const dz = Math.max(az - b.vhd, 0);
    let d;
    let nx = 0;
    let nz = 0;
    if (dx === 0 && dz === 0) {
      const ex = b.vhw - ax;
      const ez = b.vhd - az;
      if (ex < ez) {
        d = s.r + ex;
        nx = Math.sign(s.x - b.x) || 1;
      } else {
        d = s.r + ez;
        nz = Math.sign(s.z - b.z) || 1;
      }
    } else {
      const l = Math.hypot(dx, dz);
      d = s.r - l;
      nx = (Math.sign(s.x - b.x) * dx) / l;
      nz = (Math.sign(s.z - b.z) * dz) / l;
    }
    if (d <= 0) continue;
    const up = hh - (s.y - s.r);
    const down = b.y0 ? s.y + s.r - b.y0 : 1e9;
    if (up < d && up <= down) add(0, 1, 0, up);
    else if (down < d) add(0, -1, 0, down);
    else add(nx, 0, nz, d);
  }
  for (const c of near.capsules) {
    const dx = c.bx - c.ax;
    const dy = c.by - c.ay;
    const dz = c.bz - c.az;
    const l2 = dx * dx + dy * dy + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((s.x - c.ax) * dx + (s.y - c.ay) * dy + (s.z - c.az) * dz) / l2));
    const px = s.x - (c.ax + dx * t);
    const py = s.y - (c.ay + dy * t);
    const pz = s.z - (c.az + dz * t);
    const r = c.r + (c.r1 - c.r) * t;
    const l = Math.hypot(px, py, pz);
    const d = (py > 0 ? s.r * 0.8 + r * 0.3 : s.r + r) - l;
    if (d <= 0) continue;
    if (l > 1e-5) add(px / l, py / l, pz / l, d);
    else add(0, 1, 0, d);
  }
  for (const p of near.planes) {
    if (p.hole && s.x > p.hole.x0 && s.x < p.hole.x1 && s.y < p.hole.y1) continue;
    if (s.y - s.r > p.h) continue;
    const v = p.axis === 'x' ? s.x : s.z;
    const d = p.side === 1 ? p.pos - (v - s.r) : v + s.r - p.pos;
    if (d <= 0) continue;
    const up = p.h - (s.y - s.r);
    if (up < d) add(0, 1, 0, up);
    else if (p.axis === 'x') add(p.side, 0, 0, d);
    else add(0, 0, p.side, d);
  }
  return deepest;
}

function pushOutOfSpheres(s, list, margin, out) {
  let deepest = 0;
  for (const b of list) {
    const dx = s.x - b.x;
    const dy = s.y - b.y;
    const dz = s.z - b.z;
    const l = Math.hypot(dx, dy, dz);
    const d = s.r + b.r + margin - l;
    if (d <= 0) continue;
    if (l > 1e-5) {
      out.x += (dx / l) * d;
      out.y += (dy / l) * d;
      out.z += (dz / l) * d;
    } else out.y += d;
    if (d > deepest) deepest = d;
  }
  return deepest;
}

/** the solids within reach of a point (x, z) in the plane, `reach` metres, that are not switched off or exempt */
function gatherNear(x, z, reach, near) {
  near.circles.length = near.boxes.length = near.capsules.length = near.planes.length = 0;
  for (const c of SOLIDS.circles) if (!c.off && !SOLIDS.exempt.has(c.id) && Math.hypot(x - c.x, z - c.z) < reach + c.rv) near.circles.push(c);
  for (const b of SOLIDS.boxes) {
    if (b.off || Math.abs(x - b.x) >= reach + b.vhw || Math.abs(z - b.z) >= reach + b.vhd) continue;
    if (b.id === 'bench') near.boxes.push(seat, backrest);
    else if (!SOLIDS.exempt.has(b.id)) near.boxes.push(b);
  }
  for (const c of SOLIDS.capsules || []) {
    if (SOLIDS.exempt.has(c.id)) continue;
    const mx = Math.min(c.ax, c.bx) - reach;
    const Mx = Math.max(c.ax, c.bx) + reach;
    const mz = Math.min(c.az, c.bz) - reach;
    const Mz = Math.max(c.az, c.bz) + reach;
    if (x > mx && x < Mx && z > mz && z < Mz) near.capsules.push(c);
  }
  for (const p of SOLIDS.planes) if (Math.abs((p.axis === 'x' ? x : z) - p.pos) < reach) near.planes.push(p);
  return near;
}

/**
 * Bend one cat's tail out of everything near it. `others` are sphere lists ({x,y,z,r}) of bodies to keep clear of (the other
 * cat, the human's legs). `ground(x, z)` is the ground height.
 */
export function solveTail(cat, dt, others, ground) {
  const tail = cat.rig.tail;
  const NT = tail.length;
  const st = (cat._tailSolve ||= {
    D: tail.map(() => new THREE.Quaternion()),
    anim: tail.map(() => new THREE.Quaternion()),
    near: { circles: [], boxes: [], capsules: [], planes: [] },
    samples: [],
    acc: tail.map(() => new THREE.Vector3()),
    depth: 0,
  });
  if (cat._tailReset) {
    for (const q of st.D) q.identity();
    cat._tailReset = false;
  }
  const k = cat.root.scale.y; // (Pip grows: the rig's lengths are scaled by her root)
  const d = cat.rig.dims;
  const segLen = (d.tailLen / NT) * k;
  // the animated pose, then the carried correction, relaxed a little
  const relax = 1 - Math.exp(-RELAX * dt);
  for (let i = 0; i < NT; i++) {
    st.anim[i].copy(tail[i].quaternion);
    st.D[i].slerp(ID, relax);
    tail[i].quaternion.copy(st.D[i]).multiply(st.anim[i]);
  }
  tail[0].parent.updateWorldMatrix(true, false); // (the chain from the root down to the tail's base: not the whole rig)
  tail[0].updateMatrixWorld(true);
  _o.setFromMatrixPosition(tail[0].matrixWorld);
  if (!cat.anim.pet) gatherNear(_o.x, _o.z, d.tailLen * k + 0.3, st.near);
  // sample points: each joint (the clip check's spheres: r = 0.9 tailR, the tip 0.5 tailR) and the middle of each segment
  const S = st.samples;
  if (!S.length) {
    for (let i = 0; i < NT; i++) {
      S.push({ seg: i, f: 0.5, rr: 0.9 * (1 - ((i + 0.5) / NT) * 0.55) }); // mid-segment, at the tube's own radius there
      S.push({ seg: i, f: 1, rr: i === NT - 1 ? 0.5 : 0.9 }); // the joint at its end (the next segment's origin), or the tip
    }
  }
  let worst = 0;
  for (let it = 0; it < ITERS; it++) {
    for (const a of st.acc) a.set(0, 0, 0);
    let any = 0;
    for (const sm of S) {
      _p.set(0, segLen * sm.f / k, 0).applyMatrix4(tail[sm.seg].matrixWorld); // (matrices are kept current below: no walk up the parents)
      const s = _sample;
      s.x = _p.x;
      s.y = _p.y;
      s.z = _p.z;
      s.r = d.tailR * k * sm.rr + MARGIN;
      _push.x = _push.y = _push.z = 0;
      let dep = pushOutOfSolids(s, st.near, _push);
      // the ground
      const gy = ground(s.x, s.z);
      const gd = gy + s.r - MARGIN * 0.5 - s.y;
      if (gd > 0) {
        _push.y += gd;
        dep = Math.max(dep, gd);
      }
      s.r -= MARGIN - CAT_MARGIN;
      for (const list of others) dep = Math.max(dep, pushOutOfSpheres(s, list, 0, _push));
      if (dep <= 0.0005) continue;
      any = Math.max(any, dep);
      _d.set(_push.x, _push.y, _push.z);
      const dl = _d.length();
      if (dl < 1e-6) continue;
      // share the move over every segment above this point, each in proportion to its lever (Jacobian transpose, normalised)
      let sum = 0;
      for (let j = 0; j <= sm.seg; j++) {
        _o.setFromMatrixPosition(tail[j].matrixWorld);
        _r.subVectors(_p, _o);
        sum += _r.lengthSq();
      }
      if (sum < 1e-8) continue;
      // a push straight along the tail cannot be met by bending it: lift it as well
      _o.setFromMatrixPosition(tail[0].matrixWorld);
      _r.subVectors(_p, _o).normalize();
      const along = Math.abs(_r.dot(_d)) / dl;
      if (along > 0.85) _d.y += dl * 0.6;
      for (let j = 0; j <= sm.seg; j++) {
        _o.setFromMatrixPosition(tail[j].matrixWorld);
        _r.subVectors(_p, _o);
        _w.crossVectors(_r, _d).multiplyScalar(1 / sum);
        st.acc[j].add(_w);
      }
    }
    if (it === 0) worst = any;
    if (!any) break;
    // apply, root first (each segment's parent frame already holds the corrections above it)
    for (let j = 0; j < NT; j++) {
      const w = st.acc[j];
      let ang = w.length();
      if (ang < 1e-6) continue;
      ang = Math.min(ang * 1.1, MAX_STEP);
      tail[j].parent.matrixWorld.decompose(_o, _qp, _r);
      _ax.copy(w).normalize().applyQuaternion(_qp.invert());
      _q.setFromAxisAngle(_ax, ang);
      st.D[j].premultiply(_q);
      // (never bent further than MAX_ANGLE from the animated pose)
      const a = 2 * Math.acos(Math.min(1, Math.abs(st.D[j].w)));
      if (a > MAX_ANGLE) st.D[j].slerp(ID, 1 - MAX_ANGLE / a);
      tail[j].quaternion.copy(st.D[j]).multiply(st.anim[j]);
      tail[j].updateMatrixWorld(true);
    }
  }
  st.depth = worst;
  return worst;
}
