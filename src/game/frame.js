import * as THREE from 'three';

/**
 * Framing faces. A close shot must keep each cat's whole head on screen, clear of the edges, below the title chip and above the
 * caption, on every frame and on every screen shape. This module measures that (headSphere, safeArea, headMargins: used by the tests)
 * and enforces it (fitShot: used by the camera for any authored shot that names the cats it must keep in frame).
 */

const _v = new THREE.Vector3();
const _m = new THREE.Matrix4();

// The groom draws an instanced ribbon. Its five template coordinates
// describe the length of a strand, not points on the cat. Measure the
// attachment points in head space just as the vertex shader does.
function surfacePositions(o) {
  const a = o.geometry.attributes;
  return a.rootAt ?? a.position;
}

/** the head's bounding sphere in the head's own space (skull, jaw, ears; not the whiskers), measured once from the geometry */
function localHeadSphere(cat) {
  const rig = cat.rig;
  if (rig._headSphere) return rig._headSphere;
  rig.root.updateMatrixWorld(true);
  const inv = _m.copy(rig.head.matrixWorld).invert();
  // (every vertex of skull, jaw and ears, in the head's space; the sphere is centred on their box and reaches the farthest of them:
  // a box's own bounding sphere reaches its corners, where there is no head, and is nearly twice the size)
  const pts = [];
  const box = new THREE.Box3();
  const parts = [rig.headMesh, rig.jaw, ...rig.ears];
  for (const part of parts) {
    part.traverse((o) => {
      if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
      const pos = surfacePositions(o);
      const M = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
      for (let i = 0; i < pos.count; i++) {
        const p = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(M);
        pts.push(p);
        box.expandByPoint(p);
      }
    });
  }
  const c = box.getCenter(new THREE.Vector3());
  let r = 0;
  for (const p of pts) r = Math.max(r, p.distanceTo(c));
  rig._headSphere = { c, r };
  return rig._headSphere;
}

/**
 * The head as a few spheres in the head's own space: the skull with its jaw, and each ear on its own. Each covers every vertex of its
 * part, so together they cover the whole head; they hug it far more closely than one sphere round skull and ears (which reaches out
 * sideways as far as the ear tips reach up).
 */
function localHeadParts(cat) {
  const rig = cat.rig;
  if (rig._headParts) return rig._headParts;
  rig.root.updateMatrixWorld(true);
  const inv = _m.copy(rig.head.matrixWorld).invert();
  const groups = [[rig.headMesh, rig.jaw], ...rig.ears.map((e) => [e])];
  const out = [];
  for (const parts of groups) {
    const pts = [];
    const box = new THREE.Box3();
    for (const part of parts) {
      if (!part) continue;
      part.traverse((o) => {
        if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
        const pos = surfacePositions(o);
        const M = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
        for (let i = 0; i < pos.count; i++) {
          const p = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(M);
          pts.push(p);
          box.expandByPoint(p);
        }
      });
    }
    if (!pts.length) continue;
    const c = box.getCenter(new THREE.Vector3());
    let r = 0;
    for (const p of pts) r = Math.max(r, p.distanceTo(c));
    out.push({ c, r });
  }
  rig._headParts = out;
  return out;
}

/** the head's covering spheres in the world: [{ x, y, z, r }] */
export function headSpheres(cat, out = []) {
  const parts = localHeadParts(cat);
  // Framing runs twice per close-up frame. Only the transforms up
  // to the skull matter here, not the coat, paws, eyes or whiskers.
  const head = cat.rig.head;
  head.updateWorldMatrix(true, false);
  const k = head.matrixWorld.getMaxScaleOnAxis();
  out.length = parts.length;
  for (let i = 0; i < parts.length; i++) {
    const q = parts[i];
    const s = out[i] ||= new THREE.Vector3();
    s.copy(q.c).applyMatrix4(head.matrixWorld);
    s.r = q.r * k;
  }
  return out;
}

/** the world bounding sphere of a cat's head: { x, y, z, r } (out is reused) */
export function headSphere(cat, out = {}) {
  const hs = localHeadSphere(cat);
  const head = cat.rig.head;
  head.updateWorldMatrix(true, false);
  _v.copy(hs.c).applyMatrix4(head.matrixWorld);
  out.x = _v.x;
  out.y = _v.y;
  out.z = _v.z;
  out.r = hs.r * head.matrixWorld.getMaxScaleOnAxis();
  return out;
}

/**
 * The safe area for faces, in CSS pixels: 24 px in from each side, below the title chip and above the caption.
 * strict: the live caption only (what the tests hold a frame to); otherwise (for composing) room is kept for a caption of up to
 * three lines whether or not one is showing, so a new line never lands on a face.
 */
export function safeArea({ strict = true, side = 24 } = {}) {
  const W = innerWidth;
  const H = innerHeight;
  let top = side;
  const pill = document.querySelector('.hud-top .pill');
  if (pill && pill.offsetParent !== null) {
    const r = pill.getBoundingClientRect();
    if (r.height > 0 && getComputedStyle(pill).opacity !== '0') top = Math.max(top, r.bottom + 4);
  }
  let bottom = H - side;
  const sheet = document.querySelector('.sheet');
  const open = sheet && sheet.classList.contains('open');
  if (open) bottom = Math.min(bottom, sheet.getBoundingClientRect().top);
  if (!strict) bottom = Math.min(bottom, H - 168);
  return { l: side, r: W - side, t: top, b: bottom, W, H };
}

/**
 * How far each head is inside the safe area (px; negative = outside by that much) for the camera as it is now.
 * Returns { worst, cats: [{ name, l, r, t, b, behind }] }.
 */
export function headMargins(camera, cats, area = safeArea()) {
  camera.updateMatrixWorld();
  const out = { worst: 1e9, cats: [] };
  const tanV = Math.tan((camera.fov * Math.PI) / 360);
  const tanH = tanV * camera.aspect;
  const inv = camera.matrixWorldInverse;
  for (const cat of cats) {
    let x0 = 1e9;
    let x1 = -1e9;
    let y0 = 1e9;
    let y1 = -1e9;
    let behind = false;
    for (const hs of headSpheres(cat)) {
      _v.set(hs.x, hs.y, hs.z).applyMatrix4(inv); // camera space: -z forward
      const Z = -_v.z;
      if (Z < 0.05) {
        behind = true;
        break;
      }
      const k = Math.sqrt(1 + (_v.x * _v.x + _v.y * _v.y) / (Z * Z)); // (a sphere off the axis projects a little wider)
      x0 = Math.min(x0, ((_v.x - hs.r * k) / (Z * tanH) + 1) * 0.5 * area.W);
      x1 = Math.max(x1, ((_v.x + hs.r * k) / (Z * tanH) + 1) * 0.5 * area.W);
      y0 = Math.min(y0, (1 - (_v.y + hs.r * k) / (Z * tanV)) * 0.5 * area.H); // (top of the head, in px from the top)
      y1 = Math.max(y1, (1 - (_v.y - hs.r * k) / (Z * tanV)) * 0.5 * area.H);
    }
    if (behind) {
      out.cats.push({ name: cat.name, behind: true });
      out.worst = -999;
      continue;
    }
    const m = { name: cat.name || (cat.rig && cat.rig.dims && ''), l: +(x0 - area.l).toFixed(1), r: +(area.r - x1).toFixed(1), t: +(y0 - area.t).toFixed(1), b: +(area.b - y1).toFixed(1) };
    out.cats.push(m);
    out.worst = Math.min(out.worst, m.l, m.r, m.t, m.b);
  }
  return out;
}

const _f = new THREE.Vector3();
const _R = new THREE.Vector3();
const _U = new THREE.Vector3();
const _T = new THREE.Vector3();
const _heads = [];
const _fit = [];
const UP = new THREE.Vector3(0, 1, 0);

/**
 * Keep the cats' heads in the safe area by moving the camera back along its line of sight and sliding it sideways/up, never
 * turning it (the authored direction stays). pos and look are changed in place. Returns true if it moved them.
 * maxBack: the furthest it will stand back beyond the authored distance.
 */
export function fitShot(camera, pos, look, cats, area, { maxBack = 3.5, pad = 6, ceil = null, subjects = null } = {}) {
  _f.subVectors(look, pos);
  const D0 = _f.length();
  if (D0 < 1e-4) return false;
  _f.divideScalar(D0);
  _R.crossVectors(_f, UP);
  if (_R.lengthSq() < 1e-6) return false;
  _R.normalize();
  _U.crossVectors(_R, _f).normalize();
  _T.copy(look);
  const tanV = Math.tan((camera.fov * Math.PI) / 360);
  const tanH = tanV * camera.aspect;
  // the safe area in tangent units (x right, y up)
  const xl = ((area.l + pad) / area.W) * 2 - 1;
  const xr = ((area.r - pad) / area.W) * 2 - 1;
  const yt = 1 - ((area.t + pad) / area.H) * 2;
  const yb = 1 - ((area.b - pad) / area.H) * 2;
  if (xr <= xl || yt <= yb) return false;
  const S = _fit;
  let count = 0;
  // A reflected face needs the same clearance as a real one, including
  // while the reply sheet is sliding up or the phone changes orientation.
  for (let i = 0; i < cats.length + (subjects ? 1 : 0); i++) {
    const spheres = i < cats.length ? headSpheres(cats[i], _heads) : subjects;
    for (const hs of spheres) {
      _v.set(hs.x - _T.x, hs.y - _T.y, hs.z - _T.z);
      const x = _v.dot(_R);
      const y = _v.dot(_U);
      const z = -_v.dot(_f); // (how much nearer the camera than the aim point)
      // (a sphere off the axis projects a little wider: by about sqrt(1 + tan^2) of its angle off the axis, from where it is now)
      const Z = Math.max(0.1, D0 - z);
      const k = Math.sqrt(1 + (x * x + y * y) / (Z * Z));
      const s = S[count++] ||= {};
      s.x = x; s.y = y; s.z = z; s.r = hs.r * k * 1.02;
    }
  }
  S.length = count;
  // camera at T - f*D + R*sx + U*sy: a head at (x, y, z) is at depth D - z, offset x - sx, y - sy.  For each axis and each pair:
  //   x_i + r_i - sx <= hi * tan * (D - z_i)   and   x_j - r_j - sx >= lo * tan * (D - z_j)
  let D = D0;
  const axis = (key, lo, hi, tan) => {
    // The two extremes are independent. Find them in a single pass.
    let right = -Infinity, left = Infinity;
    for (const a of S) {
      right = Math.max(right, a[key] + a.r + hi * tan * a.z);
      left = Math.min(left, a[key] - a.r + lo * tan * a.z);
    }
    D = Math.max(D, (right - left) / (tan * (hi - lo)));
  };
  axis('x', xl, xr, tanH);
  axis('y', yb, yt, tanV);
  for (const a of S) D = Math.max(D, a.z + a.r * 2 + 0.1); // (never inside or behind a head)
  D = Math.min(D, D0 + maxBack);
  const slide = (key, lo, hi, tan) => {
    let mn = -1e9;
    let mx = 1e9;
    for (const a of S) {
      mn = Math.max(mn, a[key] + a.r - hi * tan * (D - a.z));
      mx = Math.min(mx, a[key] - a.r - lo * tan * (D - a.z));
    }
    if (mn > mx) return (mn + mx) / 2;
    return Math.min(mx, Math.max(mn, 0));
  };
  const sx = slide('x', xl, xr, tanH);
  let sy = slide('y', yb, yt, tanV);
  // ceil: points that should stay above the top of the frame (what must never be seen, e.g. where a body is cut off), as far as the
  // heads allow: the camera slides down for them, never so far that a head leaves the picture
  if (ceil && ceil.length) {
    let lo = -1e9;
    for (const a of S) lo = Math.max(lo, a.y + a.r - yt * tanV * (D - a.z));
    let cap = 1e9;
    for (const q of ceil) {
      _v.set(q.x - _T.x, q.y - _T.y, q.z - _T.z);
      cap = Math.min(cap, _v.dot(_U) - tanV * (D + _v.dot(_f)));
    }
    if (sy > cap) sy = Math.max(cap, lo);
  }
  if (D - D0 < 1e-4 && Math.abs(sx) < 1e-4 && Math.abs(sy) < 1e-4) return false;
  look.copy(_T).addScaledVector(_R, sx).addScaledVector(_U, sy);
  pos.copy(look).addScaledVector(_f, -D);
  return true;
}
