import * as THREE from 'three';
import { buildObstacles } from '../world/layout.js';

export const SOLIDS = buildObstacles();
SOLIDS.capsules = SOLIDS.capsules || [];
/** swap the whole scenery set (a chapter with a different world): the arrays change in place so every holder of SOLIDS sees it */
export function setSolids(o) {
  SOLIDS.circles = o.circles;
  SOLIDS.boxes = o.boxes;
  SOLIDS.planes = o.planes;
  SOLIDS.ellipsoids = o.ellipsoids;
  SOLIDS.capsules = o.capsules || [];
}
/** ids of scenery a cat is meant to be on or in right now (sitting on the bench, inside the box): skipped by the clip check, which tests the seat itself instead */
SOLIDS.exempt = new Set();
const _v = new THREE.Vector3();

// Only refresh the branches used here. Calling localToWorld on every
// tail joint walks the same chain of parents over and over.

export function catSpheres(cat, out, bodiesOnly = false) {
  const rig = cat.rig;
  const d = cat.dims; // world-size dims (Pip grows between chapters)
  // The object's matrix already includes growth. Only radii are world
  // lengths. Using world offsets here almost doubled Winter Pip's reach.
  const local = rig.dims;
  const bodyZ = 0.62 * local.bodyL;
  rig.torso.updateWorldMatrix(true, false);
  rig.body.updateWorldMatrix(false, false);
  rig.neck.updateWorldMatrix(false, false);
  rig.head.updateWorldMatrix(false, false);
  let n = 0;
  const put = (v, r, kind) => {
    const o = out[n] || (out[n] = { x: 0, y: 0, z: 0, r: 0, kind: '' });
    o.x = v.x; o.y = v.y; o.z = v.z; o.r = r; o.kind = kind;
    n++;
  };
  for (const k of [-0.55, 0, 0.55]) {
    _v.set(0, local.bodyH * 0.7, bodyZ + k * local.bodyL);
    _v.applyMatrix4(rig.body.matrixWorld);
    put(_v, d.bodyW * 0.95, 'body');
  }
  _v.set(0, 0, local.headR * 0.3);
  _v.applyMatrix4(rig.head.matrixWorld);
  put(_v, d.headR * .98, 'head');
  // The cheek sphere ends well behind the whisker pads. A smaller
  // sphere follows the moving nose without padding the back of the
  // skull, so the cats can still lean and sleep against one another.
  rig.headMesh.updateWorldMatrix(false, false);
  rig.nose.updateWorldMatrix(false, false);
  const radius = .45;
  _v.set(0, -.281, local.noseZ + .069 - radius).multiplyScalar(local.headR)
    .applyMatrix4(rig.nose.matrixWorld);
  put(_v, d.headR * radius, 'muzzle');
  if (bodiesOnly) {
    out.length = n;
    return out;
  }
  const tail = rig.tail;
  tail[0].parent.updateWorldMatrix(false, false);
  for (let i = 0; i < tail.length; i++) {
    tail[i].updateWorldMatrix(false, false);
    _v.setFromMatrixPosition(tail[i].matrixWorld);
    put(_v, d.tailR * 0.9, 'tail');
  }
  const last = tail[tail.length - 1].children[tail[tail.length - 1].children.length - 1];
  last.updateWorldMatrix(false, false);
  _v.setFromMatrixPosition(last.matrixWorld);
  put(_v, d.tailR * 0.5, 'tail');
  out.length = n;
  return out;
}

const hole = (p, s) => p.hole && s.x > p.hole.x0 && s.x < p.hole.x1 && s.y < p.hole.y1;

/** Deepest penetration of a sphere into scenery. Returns { depth, id }. */
export function sphereVsSolids(s, res = { depth: 0, id: '' }) {
  res.depth = 0;
  res.id = '';
  const upd = (d, id) => {
    if (d > res.depth) {
      res.depth = d;
      res.id = id;
    }
  };
  for (const c of SOLIDS.circles) {
    if (s.y - s.r > c.h || SOLIDS.exempt.has(c.id) || c.off) continue;
    upd(s.r + c.rv - Math.hypot(s.x - c.x, s.z - c.z), c.id);
  }
  for (const b of SOLIDS.boxes) {
    if (SOLIDS.exempt.has(b.id) || b.off) continue;
    if (b.y0 && s.y + s.r < b.y0) continue; // (a ceiling: the space beneath it is free)
    // the shed's gabled roof: its height falls off from the ridge
    const hh = b.id === 'shed' ? Math.max(2.3, 3.14 - Math.abs(s.x - b.x) * 0.446) : b.id === 'bench' ? (s.x < b.x - 0.2 ? 1.215 : 0.565) : b.h;
    if (s.y - s.r > hh) continue;
    const dx = Math.max(Math.abs(s.x - b.x) - b.vhw, 0);
    const dz = Math.max(Math.abs(s.z - b.z) - b.vhd, 0);
    // (a ceiling, the boards over a hole: a sphere below it is only as deep in it as its top reaches above the underside)
    const under = b.y0 && s.y < b.y0 ? s.y + s.r - b.y0 : 1e9;
    if (dx === 0 && dz === 0) {
      upd(Math.min(under, s.r + Math.min(b.vhw - Math.abs(s.x - b.x), b.vhd - Math.abs(s.z - b.z))), b.id);
    } else upd(Math.min(under, s.r - Math.hypot(dx, dz)), b.id);
  }
  // thin branches (capsules from a to b, radius tapering r -> r1). A sphere resting on top of one (its centre above the axis) is measured
  // against the branch's core only: a cat's body wraps over a branch it sits on, and its volume spheres are rounder than the real fur
  for (const c of SOLIDS.capsules) {
    if (SOLIDS.exempt.has(c.id)) continue;
    const dx = c.bx - c.ax;
    const dy = c.by - c.ay;
    const dz = c.bz - c.az;
    const l2 = dx * dx + dy * dy + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((s.x - c.ax) * dx + (s.y - c.ay) * dy + (s.z - c.az) * dz) / l2));
    const px = c.ax + dx * t;
    const py = c.ay + dy * t;
    const pz = c.az + dz * t;
    const r = c.r + (c.r1 - c.r) * t;
    const above = s.y > py;
    upd((above ? s.r * 0.8 + r * 0.3 : s.r + r) - Math.hypot(s.x - px, s.y - py, s.z - pz), c.id);
  }
  for (const p of SOLIDS.planes) {
    if (hole(p, s) || s.y - s.r > p.h || SOLIDS.exempt.has(p.id)) continue;
    const v = p.axis === 'x' ? s.x : s.z;
    upd(p.side === 1 ? p.pos - (v - s.r) : v + s.r - p.pos, p.id);
  }
  return res;
}

/**
 * A big cat's body is longer than its footprint circle: at Winter's size Pip's chest and head reach well past the circle the walking
 * collision keeps clear (0.34), so standing by a pot or a box her head went into it. This pushes the cat's position out until none of its
 * body or head spheres is inside scenery (the same volumes the clip checks measure). One frame's pose is used for the next: it never lags
 * by more than a frame, and it only ever moves the cat, never the pose.
 */
const _bs = [];
const _push = { x: 0, z: 0, d: 0 };
function sphereOut(s) {
  _push.d = 0;
  const take = (pen, x, z) => {
    if (pen > _push.d) {
      _push.d = pen;
      _push.x = x;
      _push.z = z;
    }
  };
  for (const c of SOLIDS.circles) {
    if (s.y - s.r > c.h || SOLIDS.exempt.has(c.id) || c.off) continue;
    const dx = s.x - c.x;
    const dz = s.z - c.z;
    const d = Math.hypot(dx, dz) || 1e-6;
    const pen = s.r + c.rv - d;
    if (pen > 0) take(pen, dx / d, dz / d);
  }
  for (const b of SOLIDS.boxes) {
    if (SOLIDS.exempt.has(b.id) || b.off) continue;
    if (b.y0 && s.y + s.r < b.y0) continue;
    const hh = b.id === 'shed' ? Math.max(2.3, 3.14 - Math.abs(s.x - b.x) * 0.446) : b.id === 'bench' ? (s.x < b.x - 0.2 ? 1.215 : 0.565) : b.h;
    if (s.y - s.r > hh) continue;
    const ox = Math.abs(s.x - b.x) - b.vhw;
    const oz = Math.abs(s.z - b.z) - b.vhd;
    if (ox <= 0 && oz <= 0) {
      if (-ox < -oz) take(s.r - ox, Math.sign(s.x - b.x) || 1, 0);
      else take(s.r - oz, 0, Math.sign(s.z - b.z) || 1);
    } else {
      const cx = Math.max(0, ox) * (Math.sign(s.x - b.x) || 1);
      const cz = Math.max(0, oz) * (Math.sign(s.z - b.z) || 1);
      const d = Math.hypot(cx, cz) || 1e-6;
      const pen = s.r - d;
      if (pen > 0) take(pen, cx / d, cz / d);
    }
  }
  for (const p of SOLIDS.planes || []) {
    if (hole(p, s) || s.y - s.r > p.h || SOLIDS.exempt.has(p.id)) continue;
    const v = p.axis === 'x' ? s.x : s.z;
    const pen = p.side === 1 ? p.pos - (v - s.r) : v + s.r - p.pos;
    if (pen > 0 && pen < s.r * 2) take(pen, p.axis === 'x' ? p.side : 0, p.axis === 'z' ? p.side : 0);
  }
  return _push;
}
export function bodyPushOut(cat) {
  const r = cat.root;
  r.position.x = cat.pos.x;
  r.position.z = cat.pos.z;
  r.rotation.y = cat.heading + ((cat.anim.pose && cat.anim.pose.spin) || 0); // (facing where she faces now: turning, last frame's facing is out by a frame)
  catSpheres(cat, _bs, true);
  let mx = 0;
  let mz = 0;
  for (let it = 0; it < 3; it++) {
    let best = null;
    for (const s0 of _bs) {
      if (s0.kind === 'tail') continue;
      const s = { x: s0.x + mx, y: s0.y, z: s0.z + mz, r: s0.r };
      const p = sphereOut(s);
      if (p.d > 0.004 && (!best || p.d > best.d)) best = { x: p.x, z: p.z, d: p.d };
    }
    if (!best) break;
    mx += best.x * (best.d + 0.004);
    mz += best.z * (best.d + 0.004);
  }
  if (mx || mz) {
    cat.pos.x += mx;
    cat.pos.z += mz;
  }
  return Math.hypot(mx, mz);
}

/** Penetration of a (bird) point of radius r into scenery incl. the tree crown. */
export function pointVsSolids(x, y, z, r, res) {
  const out = sphereVsSolids({ x, y, z, r }, res);
  for (const e of SOLIDS.ellipsoids) {
    const q = Math.hypot((x - e.x) / e.rx, (y - e.y) / e.ry, (z - e.z) / e.rz);
    const mr = Math.min(e.rx, e.ry, e.rz);
    {
      const dd = r - (q - 1) * mr; // signed-distance approximation: positive when the sphere overlaps the blob
      if (dd > out.depth) {
        out.depth = dd;
        out.id = 'crown';
      }
    }
  }
  return out;
}

export function sphereVsSphere(a, b) {
  return a.r + b.r - Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

// ---- cheap 2D versions used every frame for cat-vs-cat separation ----
function segSegDist(ax, az, bx, bz, cx, cz, dx, dz, out) {
  // closest points between segments AB and CD in 2D; returns distance, fills out.{px,pz,qx,qz}
  const ux = bx - ax, uz = bz - az, vx = dx - cx, vz = dz - cz, wx = ax - cx, wz = az - cz;
  const a = ux * ux + uz * uz, b = ux * vx + uz * vz, c = vx * vx + vz * vz, d = ux * wx + uz * wz, e = vx * wx + vz * wz;
  const D = a * c - b * b;
  let sN, sD = D, tN, tD = D;
  if (D < 1e-8) { sN = 0; sD = 1; tN = e; tD = c; }
  else {
    sN = b * e - c * d;
    tN = a * e - b * d;
    if (sN < 0) { sN = 0; tN = e; tD = c; } else if (sN > sD) { sN = sD; tN = e + b; tD = c; }
  }
  if (tN < 0) { tN = 0; if (-d < 0) sN = 0; else if (-d > a) sN = sD; else { sN = -d; sD = a; } }
  else if (tN > tD) { tN = tD; if (-d + b < 0) sN = 0; else if (-d + b > a) sN = sD; else { sN = -d + b; sD = a; } }
  const sc = Math.abs(sN) < 1e-8 ? 0 : sN / sD;
  const tc = Math.abs(tN) < 1e-8 ? 0 : tN / tD;
  out.px = ax + sc * ux; out.pz = az + sc * uz; out.qx = cx + tc * vx; out.qz = cz + tc * vz;
  return Math.hypot(out.px - out.qx, out.pz - out.qz);
}

/** 2D capsule model of a cat at its pose: a body segment + a head point. */
export function cap2(cat, o = {}) {
  const d = cat.dims;
  const h = cat.heading;
  const fx = Math.sin(h), fz = Math.cos(h);
  const half = d.bodyL * 0.55;
  o.ax = cat.pos.x - fx * half; o.az = cat.pos.z - fz * half;
  o.bx = cat.pos.x + fx * half; o.bz = cat.pos.z + fz * half;
  o.r = d.bodyW * 0.95;
  const hd = d.bodyL * 0.88 + d.headR * 0.3;
  o.hx = cat.pos.x + fx * hd; o.hz = cat.pos.z + fz * hd; o.hr = d.headR * 0.9;
  return o;
}

const _a = {}, _b = {}, _o = {};
/** Gap between two cats' 2D volumes (negative = overlap) plus the push direction a<-b. */
export function catGap(A, B, out = {}) {
  cap2(A, _a);
  cap2(B, _b);
  let best = 1e9;
  const test = (ax, az, bx, bz, ra, cx, cz, dx, dz, rb) => {
    const dist = segSegDist(ax, az, bx, bz, cx, cz, dx, dz, _o);
    const gap = dist - ra - rb;
    if (gap < best) {
      best = gap;
      out.dx = _o.px - _o.qx;
      out.dz = _o.pz - _o.qz;
    }
  };
  test(_a.ax, _a.az, _a.bx, _a.bz, _a.r, _b.ax, _b.az, _b.bx, _b.bz, _b.r);
  test(_a.hx, _a.hz, _a.hx, _a.hz, _a.hr, _b.ax, _b.az, _b.bx, _b.bz, _b.r);
  test(_a.ax, _a.az, _a.bx, _a.bz, _a.r, _b.hx, _b.hz, _b.hx, _b.hz, _b.hr);
  test(_a.hx, _a.hz, _a.hx, _a.hz, _a.hr, _b.hx, _b.hz, _b.hx, _b.hz, _b.hr);
  out.gap = best;
  return out;
}

/** Push two cats apart until their 2D volumes just touch. wa/wb = share of the correction each takes. */
export function separateCats(A, B, wa, wb) {
  const g = catGap(A, B, {});
  if (g.gap >= -0.002) return 0;
  let dx = g.dx, dz = g.dz;
  let l = Math.hypot(dx, dz);
  if (l < 1e-5) { dx = A.pos.x - B.pos.x || 1; dz = A.pos.z - B.pos.z; l = Math.hypot(dx, dz); }
  const pen = -g.gap + 0.002;
  const s = wa + wb || 1;
  A.pos.x += (dx / l) * pen * (wa / s);
  A.pos.z += (dz / l) * pen * (wa / s);
  B.pos.x -= (dx / l) * pen * (wb / s);
  B.pos.z -= (dz / l) * pen * (wb / s);
  return pen;
}

const _sa = [];
const _sb = [];
/**
 * How far A must move along the ground direction (ux, uz) to be clear of B by `margin`. Moving out of one sphere can bring
 * another into reach, so it goes on until none is.
 */
function wayOut(sa, sb, ux, uz, margin) {
  let t = 0;
  for (let again = true; again;) {
    again = false;
    for (const a of sa) {
      for (const b of sb) {
        const dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z, R = a.r + b.r + margin;
        const along = dx * ux + dz * uz;
        const c = along * along - (dx*dx + dy*dy + dz*dz - R*R);
        if (c <= 0) continue; // (passes it by)
        const far = Math.sqrt(c) - along, near = -Math.sqrt(c) - along;
        if (t > near && t < far - 1e-6) { t = far; again = true; }
      }
    }
  }
  return t;
}

/** 3D cat-vs-cat separation: push the cats apart horizontally until no pair of their spheres overlaps. */
export function separate3D(A, B, wa, wb, { bodies = false, margin = 0.002 } = {}) {
  let total = 0;
  catSpheres(A, _sa, bodies);
  catSpheres(B, _sb, bodies);
  const ax0 = A.pos.x, az0 = A.pos.z, bx0 = B.pos.x, bz0 = B.pos.z;
  const sum = wa + wb || 1;
  let settled = false;
  for (let it = 0; it < 14; it++) {
    let best = 0;
    let bx = 0;
    let bz = 0;
    let by = 0;
    for (const a of _sa) {
      for (const b of _sb) {
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        const dz = a.z - b.z;
        const radius = a.r + b.r;
        const d2 = dx*dx + dy*dy + dz*dz;
        if (d2 >= radius * radius) continue;
        const pen = radius - Math.sqrt(d2);
        if (pen > best) {
          best = pen;
          bx = dx;
          bz = dz;
          by = dy;
        }
      }
    }
    if (best < margin) { settled = true; break; }
    let l = Math.hypot(bx, bz);
    if (l < 1e-4) { bx = A.pos.x - B.pos.x; bz = A.pos.z - B.pos.z; l = Math.hypot(bx, bz) || 1; }
    // horizontal shift that removes the overlap even when the spheres are offset vertically
    const R = best + Math.hypot(bx, by, bz);
    const need = Math.sqrt(Math.max(R * R - by * by, 0)) - l + margin;
    // Separation is translation only. Carry the sphere centres along
    // for the next iteration without rebuilding either rig.
    const ax = (bx / l) * need * (wa / sum), az = (bz / l) * need * (wa / sum);
    const cx = (bx / l) * need * (wb / sum), cz = (bz / l) * need * (wb / sum);
    A.pos.x += ax; A.pos.z += az;
    B.pos.x -= cx; B.pos.z -= cz;
    for (const a of _sa) { a.x += ax; a.z += az; }
    for (const b of _sb) { b.x -= cx; b.z -= cz; }
    A.root.position.x = A.pos.x; A.root.position.z = A.pos.z;
    B.root.position.x = B.pos.x; B.root.position.z = B.pos.z;
    total = best;
  }
  if (!settled) {
    // One cat is in the crook of the other's neck, pushed out of the head into the body and back again. From where they
    // began, the shortest straight way out of all of it.
    for (const a of _sa) { a.x += ax0 - A.pos.x; a.z += az0 - A.pos.z; }
    for (const b of _sb) { b.x += bx0 - B.pos.x; b.z += bz0 - B.pos.z; }
    let least = Infinity, ux = 0, uz = 0;
    for (let k = 0; k < 24; k++) {
      const x = Math.cos(k * Math.PI / 12), z = Math.sin(k * Math.PI / 12);
      const t = wayOut(_sa, _sb, x, z, margin);
      if (t < least) { least = t; ux = x; uz = z; }
    }
    A.pos.x = ax0 + ux * least * (wa / sum); A.pos.z = az0 + uz * least * (wa / sum);
    B.pos.x = bx0 - ux * least * (wb / sum); B.pos.z = bz0 - uz * least * (wb / sum);
    A.root.position.x = A.pos.x; A.root.position.z = A.pos.z;
    B.root.position.x = B.pos.x; B.root.position.z = B.pos.z;
  }
  return total;
}

/** Move along (tx, tz) to contact, reserving optional space for the next movement. */
export function settleContact(mover, fixed, tx, tz, clearance = 0) {
  const sm = [];
  const sf = [];
  for (let i = 0; i < 10; i++) {
    mover.root.updateMatrixWorld(true);
    fixed.root.updateMatrixWorld(true);
    catSpheres(mover, sm);
    catSpheres(fixed, sf);
    let gap = 1e9;
    for (const a of sm) for (const b of sf) {
      const g = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) - a.r - b.r - clearance;
      if (g < gap) gap = g;
    }
    if (Math.abs(gap) < 0.003) return gap;
    const l = Math.hypot(tx, tz) || 1;
    // positive gap: move toward the fixed cat (direction tx,tz points from mover to fixed)
    mover.pos.x += (tx / l) * gap;
    mover.pos.z += (tz / l) * gap;
    mover.root.position.x = mover.pos.x;
    mover.root.position.z = mover.pos.z;
  }
  return 0;
}

/** switch scenery pieces on or off by id (the evening's box exists only in the evening: while off it is not tested against) */
export function setSolidsOff(ids, off) {
  for (const b of SOLIDS.boxes) if (ids.includes(b.id)) b.off = off;
  for (const c of SOLIDS.circles) if (ids.includes(c.id)) c.off = off;
}
