import * as THREE from 'three';
import { GeoBatch, lambert, unit, cyl, mulberry } from '../util/geo.js';

/**
 * Shared bits for building soft, rounded, toy-like scenery out of coloured primitives (Summer's garden and allotments).
 *   - geoOf(fn)           build one merged vertex-coloured geometry from fn(batch)
 *   - instancesOf(...)    an InstancedMesh of one such geometry (ground cover, cabbages, flowers, leaves)
 *   - mesh(batch, mat)    one merged mesh from a GeoBatch
 *   - alphaTex(...)       a canvas texture used with alphaTest for nets and wire
 */
export const col = (hex) => new THREE.Color(hex);
export const lerpCol = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t);

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();

export function geoOf(fn) {
  const b = new GeoBatch();
  fn(b);
  return b.geometry();
}

/**
 * items: [{ x, y, z, yaw, sx, sy, sz, color? }] (color is a multiplier on the vertex colours: per-instance variety).
 * The mesh does not cast shadows by default: ground cover grounds itself with the darker base colours painted into its geometry.
 */
export function instancesOf(geo, items, { cast = false, receive = true, mat = null } = {}) {
  const material = mat || lambert();
  const im = new THREE.InstancedMesh(geo, material, items.length);
  items.forEach((it, i) => {
    _p.set(it.x, it.y || 0, it.z);
    _e.set(it.rx || 0, it.yaw || 0, it.rz || 0);
    _q.setFromEuler(_e);
    const k = it.s ?? 1;
    _s.set((it.sx ?? 1) * k, (it.sy ?? 1) * k, (it.sz ?? 1) * k);
    _m.compose(_p, _q, _s);
    im.setMatrixAt(i, _m);
    if (it.color !== undefined) im.setColorAt(i, _c.set(it.color));
  });
  im.instanceMatrix.needsUpdate = true;
  if (im.instanceColor) im.instanceColor.needsUpdate = true;
  im.castShadow = cast;
  im.receiveShadow = receive;
  im.computeBoundingSphere();
  return im;
}

export function meshOf(batch, mat = lambert(), { cast = true, receive = true, name = '' } = {}) {
  const m = batch.mesh(mat, { cast, receive });
  m.name = name;
  return m;
}

/** a darker-at-the-bottom colour function for a unit sphere (fake ambient occlusion where a plant meets the soil) */
export function shaded(top, bottom, y0 = -1, y1 = 1) {
  const t = new THREE.Color(top);
  const b = new THREE.Color(bottom);
  const out = new THREE.Color();
  return (x, y, z, c = out) => c.copy(b).lerp(t, Math.max(0, Math.min(1, (y - y0) / (y1 - y0))));
}

/** unit sphere shaded top to bottom (use as batch.addFn(unit.sphereLo, shaded(...), pos, rot, scale)) */
export function ball(b, top, bottom, x, y, z, sx, sy, sz, geo = unit.sphereLo, rot = [0, 0, 0]) {
  return b.addFn(geo, shaded(top, bottom), [x, y, z], rot, [sx, sy, sz]);
}

/** canvas helper */
export function canvasOf(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  return c;
}

export function texOf(w, h, draw, { repeat = null, srgb = true, aniso = 4 } = {}) {
  const t = new THREE.CanvasTexture(canvasOf(w, h, draw));
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  t.anisotropy = aniso;
  return t;
}

/** a mesh grid texture for alphaTest (strawberry net, hen wire) */
export function gridTex(cell = 16, line = 2, colour = '#e8e3d4', size = 64) {
  return texOf(size, size, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = colour;
    g.lineWidth = line;
    for (let i = 0; i <= w; i += cell) {
      g.beginPath();
      g.moveTo(i + 0.5, 0);
      g.lineTo(i + 0.5, h);
      g.stroke();
      g.beginPath();
      g.moveTo(0, i + 0.5);
      g.lineTo(w, i + 0.5);
      g.stroke();
    }
  }, { aniso: 2 });
}

export const lerp = (a, b, t) => a + (b - a) * t;
export { GeoBatch, lambert, unit, cyl, mulberry };

/** soft round contact shadow blobs under things that do not cast real ones (instanced, one draw call) */
let _blobTex = null;
export function blobTexture() {
  if (_blobTex) return _blobTex;
  _blobTex = texOf(64, 64, (g) => {
    const gr = g.createRadialGradient(32, 32, 2, 32, 32, 31);
    gr.addColorStop(0, 'rgba(25,40,20,0.5)');
    gr.addColorStop(0.6, 'rgba(25,40,20,0.2)');
    gr.addColorStop(1, 'rgba(25,40,20,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
  }, { aniso: 1 });
  return _blobTex;
}

/** an occluder record in the camera's format (see world/garden.js): fades its materials when it hides a cat */
export function occluder(id, boxes, materials, soft = false) {
  return {
    id,
    boxes: boxes.map((b) => new THREE.Box3(new THREE.Vector3(b[0], b[1], b[2]), new THREE.Vector3(b[3], b[4], b[5]))),
    materials: [...new Set(materials)],
    fade: 1,
    target: 1,
    hideTo: 0.04,
    soft,
  };
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _d = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _qq = new THREE.Quaternion();
const _ee = new THREE.Euler();
/** a straight cylinder between two points (canes, rails, rafters, stalks) */
export function rod(b, from, to, r0, colour, seg = 5, r1 = r0) {
  _a.set(from[0], from[1], from[2]);
  _b.set(to[0], to[1], to[2]);
  _d.subVectors(_b, _a);
  const len = _d.length();
  if (len < 1e-5) return b;
  _qq.setFromUnitVectors(_up, _d.normalize());
  _ee.setFromQuaternion(_qq);
  return b.add(new THREE.CylinderGeometry(r1, r0, len, seg), colour, [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2], [_ee.x, _ee.y, _ee.z]);
}

/** a triangle from three points (gable ends, sails) */
export function tri(b, p, q, r, colour) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([...p, ...q, ...r], 3));
  g.computeVertexNormals();
  return b.add(g, colour);
}

/** a quad from four points in order (roof glass, sheets) */
export function quad(b, p, q, r, s, colour) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([...p, ...q, ...r, ...p, ...r, ...s], 3));
  g.computeVertexNormals();
  return b.add(g, colour);
}
