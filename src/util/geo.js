import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

// Weld each shared primitive once, before transforming it. Keep hard
// edges (normals) and triangle order, including the faces the fur grows on.
const indexed = new WeakMap();
function part(geo) {
  let base = geo.index && geo.attributes.normal ? geo : indexed.get(geo);
  if (!base) {
    base = new THREE.BufferGeometry();
    base.setAttribute('position', geo.attributes.position);
    if (geo.attributes.normal) base.setAttribute('normal', geo.attributes.normal);
    base.setIndex(geo.index);
    if (!base.attributes.normal) base.computeVertexNormals();
    if (!base.index && base.attributes.position.count >= 36) base = mergeVertices(base, 1e-6);
    indexed.set(geo, base);
  }
  // Only the vertex positions and normals will be transformed.
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', base.attributes.position.clone());
  g.setAttribute('normal', base.attributes.normal.clone());
  g.setIndex(base.index);
  return g;
}

const bevelBox = part(new RoundedBoxGeometry(1, 1, 1, 1, 0.1));
const bevelSigns = Int8Array.from(bevelBox.attributes.position.array, Math.sign);

/** Collects coloured primitives and merges them into one vertex-coloured mesh. */
export class GeoBatch {
  constructor() {
    this.parts = [];
  }

  /** pos/rot/scale are plain arrays. Returns this for chaining. */
  add(geo, color, pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1]) {
    const g = part(geo);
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
    // Corner directions and indices are independent of the dimensions.
    // add() snapshots the scratch positions before applying its transform.
    const { position, normal } = bevelBox.attributes;
    for (let i = 0; i < position.count; i++) {
      position.setXYZ(i,
        bevelSigns[3*i] * (w * 0.5 - r) + normal.getX(i) * r,
        bevelSigns[3*i+1] * (h * 0.5 - r) + normal.getY(i) * r,
        bevelSigns[3*i+2] * (d * 0.5 - r) + normal.getZ(i) * r
      );
    }
    return this.add(bevelBox, color, pos, rot, scale);
  }

  /** Like add(), but colour comes from fn(x, y, z) evaluated on the untransformed vertex (smooth markings). */
  addFn(geo, fn, pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1]) {
    const g = part(geo);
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
    // Write straight into the final buffers. Expanding indexed spheres
    // to triangle soup used to duplicate each painted vertex ~six times.
    let vertices = 0, count = 0;
    for (const p of this.parts) {
      vertices += p.attributes.position.count;
      count += p.index?.count ?? p.attributes.position.count;
    }
    const g = new THREE.BufferGeometry();
    const indices = vertices < 65536 ? new Uint16Array(count) : new Uint32Array(count);
    const positions = new Float32Array(vertices * 3);
    const normals = new Int16Array(vertices * 3);
    const colours = new Float32Array(vertices * 3);
    let offset = 0, at = 0;
    for (const p of this.parts) {
      const { position, normal, color } = p.attributes;
      const source = p.index?.array;
      const n = source?.length ?? position.count;
      for (let i = 0; i < n; i++) indices[at++] = offset + (source ? source[i] : i);
      positions.set(position.array, 3 * offset);
      colours.set(color.array, 3 * offset);
      for (let i = 0; i < normal.array.length; i++) normals[3 * offset + i] = Math.round(normal.array[i] * 32767);
      offset += position.count;
    }
    g.setIndex(new THREE.BufferAttribute(indices, 1));
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(normals, 3, true));
    g.setAttribute('color', new THREE.BufferAttribute(colours, 3));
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

let blobTexture = null;
export function getBlobTexture() {
  if (blobTexture) return blobTexture;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  grad.addColorStop(0, 'rgba(20,30,20,0.5)');
  grad.addColorStop(0.55, 'rgba(20,30,20,0.24)');
  grad.addColorStop(1, 'rgba(20,30,20,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  blobTexture = new THREE.CanvasTexture(c);
  blobTexture.colorSpace = THREE.SRGBColorSpace;
  return blobTexture;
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
