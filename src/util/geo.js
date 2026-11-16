import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

/** Collects coloured primitives and merges them into one vertex-coloured mesh. */
export class GeoBatch {
  constructor() {
    this.parts = [];
  }

  /** pos/rot/scale are plain arrays. Returns this for chaining. */
  add(geo, color, pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1]) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.deleteAttribute('uv');
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    _p.set(pos[0], pos[1], pos[2]);
    _e.set(rot[0], rot[1], rot[2]);
    _q.setFromEuler(_e);
    _s.set(scale[0], scale[1], scale[2]);
    _m.compose(_p, _q, _s);
    g.applyMatrix4(_m);
    const c = new THREE.Color(color);
    const n = g.getAttribute('position').count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      arr[i * 3] = c.r;
      arr[i * 3 + 1] = c.g;
      arr[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    this.parts.push(g);
    return this;
  }

  box(w, h, d, color, pos, rot, scale) {
    return this.add(new THREE.BoxGeometry(w, h, d), color, pos, rot, scale);
  }

  /** Box with softly bevelled edges that catch the light (architecture). */
  rbox(w, h, d, color, pos, rot, scale, bevel = 0.03) {
    const r = Math.min(bevel, w * 0.45, h * 0.45, d * 0.45);
    return this.add(new RoundedBoxGeometry(w, h, d, 1, r), color, pos, rot, scale);
  }

  /** Like add(), but colour comes from fn(x, y, z) evaluated on the untransformed vertex (smooth markings). */
  addFn(geo, fn, pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1]) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.deleteAttribute('uv');
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    const pa = g.getAttribute('position');
    const n = pa.count;
    const arr = new Float32Array(n * 3);
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const out = fn(pa.getX(i), pa.getY(i), pa.getZ(i), c);
      arr[i * 3] = out.r;
      arr[i * 3 + 1] = out.g;
      arr[i * 3 + 2] = out.b;
    }
    _p.set(pos[0], pos[1], pos[2]);
    _e.set(rot[0], rot[1], rot[2]);
    _q.setFromEuler(_e);
    _s.set(scale[0], scale[1], scale[2]);
    _m.compose(_p, _q, _s);
    g.applyMatrix4(_m);
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    this.parts.push(g);
    return this;
  }

  geometry() {
    const g = mergeGeometries(this.parts, false);
    this.parts.forEach((p) => p.dispose());
    this.parts = [];
    return g;
  }

  mesh(material, { cast = false, receive = false } = {}) {
    const mesh = new THREE.Mesh(this.geometry(), material);
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    return mesh;
  }
}

export function lambert(opts = {}) {
  return new THREE.MeshLambertMaterial({ flatShading: false, vertexColors: true, ...opts });
}

/** a 20-face icosahedron with smooth normals: a small round thing (a floret, a berry, a leaf, a bee) for a fraction of the triangles */
const tinySphere = (() => {
  const g = new THREE.IcosahedronGeometry(1, 0);
  const pa = g.getAttribute('position');
  const na = g.getAttribute('normal');
  for (let i = 0; i < pa.count; i++) {
    const l = Math.hypot(pa.getX(i), pa.getY(i), pa.getZ(i)) || 1;
    na.setXYZ(i, pa.getX(i) / l, pa.getY(i) / l, pa.getZ(i) / l);
  }
  return g;
})();

/** Shared unit primitives. */
export const unit = {
  sphereTiny: tinySphere,
  sphere: new THREE.IcosahedronGeometry(1, 3),
  sphereLo: new THREE.IcosahedronGeometry(1, 1),
  sphereHi: new THREE.IcosahedronGeometry(1, 5), // 720 faces: smooth at the closest conversation shot
  sphereMid: new THREE.IcosahedronGeometry(1, 3), // 320 faces
  cyl6: new THREE.CylinderGeometry(1, 1, 1, 6),
  cyl8: new THREE.CylinderGeometry(1, 1, 1, 8),
  cone4: new THREE.ConeGeometry(1, 1, 4),
  cone6: new THREE.ConeGeometry(1, 1, 6),
};

export function cyl(rTop, rBot, h, seg = 8) {
  return new THREE.CylinderGeometry(rTop, rBot, h, seg);
}

export const rand = (a, b) => a + Math.random() * (b - a);

export function mulberry(seed) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));
export function angDiff(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export const smoothstep = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Index a non-indexed geometry and recompute normals so shading is smooth across the whole surface. */
export function smoothGeo(geo) {
  const g = geo.clone();
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  const m = mergeVertices(g, 1e-4);
  m.computeVertexNormals();
  return m;
}
