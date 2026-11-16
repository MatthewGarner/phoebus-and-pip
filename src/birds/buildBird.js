import * as THREE from 'three';
import { GeoBatch, lambert, unit, cyl } from '../util/geo.js';

const material = lambert();

// folded-wing orientations (see Bird pose code): long axis trails back, outer face points outward
const mk = (x, y, z) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
const FOLD_R = mk(new THREE.Vector3(0, 0, -1), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, -1, 0));
const FOLD_L = mk(new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0));
const OPEN_R = new THREE.Quaternion();
const OPEN_L = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);

/** Procedural low-poly bird from a species record: one merged body mesh + two wing meshes. */
export function buildBird(sp) {
  const k = sp.k;
  const [rx, ry, rz] = sp.body.map((v) => v * k);
  const legLen = sp.legs[0] * k;
  const cy = legLen + ry * 0.9;
  const col = sp.colors;
  const b = new GeoBatch();
  b.add(unit.sphere, col.body, [0, cy, 0], [0, 0, 0], [rx, ry, rz]);
  const hr = sp.head[0] * k;
  const hp = [0, cy + sp.head[1] * k, sp.head[2] * k];
  b.add(unit.sphereLo, col.head, hp, [0, 0, 0], [hr, hr, hr]);
  const bl = sp.beak[0] * k;
  const bw = sp.beak[1] * k;
  b.add(unit.cone4, col.beak, [hp[0], hp[1] - hr * 0.1, hp[2] + hr * 0.9 + bl / 2], [Math.PI / 2, Math.PI / 4, 0], [bw, bl, bw * 0.8]);
  for (const s of [-1, 1]) {
    b.add(unit.sphereLo, col.eye, [hp[0] + s * hr * 0.78, hp[1] + hr * 0.15, hp[2] + hr * 0.42], [0, 0, 0], [hr * 0.17, hr * 0.17, hr * 0.17]);
  }
  const tl = sp.tail[0] * k;
  const tw = sp.tail[1] * k;
  b.add(unit.cone4, col.tail, [0, cy + ry * 0.05, -rz * 0.8 - tl * 0.48], [Math.PI / 2 + 0.2, Math.PI / 4, 0], [tw * 1.1, tl, tw * 0.28]);
  for (const s of [-1, 1]) {
    b.add(cyl(sp.legs[1] * k, sp.legs[1] * k, legLen + 0.01, 4), col.leg, [s * rx * 0.35, legLen / 2, 0.01]);
  }
  for (const blk of sp.blocks) {
    const o = blk.part === 'head' ? hp : [0, cy, 0];
    b.add(unit.sphereLo, blk.color, [o[0] + blk.pos[0] * k, o[1] + blk.pos[1] * k, o[2] + blk.pos[2] * k], [0, 0, 0], blk.r.map((v) => v * k));
  }
  const body = b.mesh(material);

  const root = new THREE.Group();
  root.rotation.order = 'YXZ';
  const inner = new THREE.Group();
  root.add(inner);
  inner.add(body);
  // the lower beak: a small separate piece so a bird can open its beak to sing
  const jaw = new THREE.Group();
  jaw.position.set(hp[0], hp[1] - hr * 0.28, hp[2] + hr * 0.8);
  {
    const jb = new GeoBatch();
    jb.add(unit.cone4, col.beak, [0, 0, bl * 0.4], [Math.PI / 2, Math.PI / 4, 0], [bw * 0.85, bl * 0.8, bw * 0.6]);
    jaw.add(jb.mesh(material));
  }
  inner.add(jaw);

  // wing geometry: ellipsoid extending along +x from the shoulder
  const w = sp.wing;
  const L = w.len * k;
  const c = w.chord * k;
  const wb = new GeoBatch();
  wb.add(unit.sphere, w.color, [L / 2, 0, 0], [0, 0, 0], [L / 2, c * 0.22, c]);
  for (const blk of w.blocks) {
    wb.add(unit.sphereLo, blk.color, [L * blk.at[0], c * 0.1, c * blk.at[1] * 0.5], [0, 0, 0], [blk.r[0] * k, c * 0.2, blk.r[1] * k * 0.9]);
  }
  const wingGeo = wb.geometry();
  const wings = [];
  for (const s of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(s * rx * 0.85, cy + ry * 0.3, rz * 0.1);
    const mesh = new THREE.Mesh(wingGeo, material);
    pivot.add(mesh);
    inner.add(pivot);
    wings.push({ pivot, mesh, side: s, fold: s > 0 ? FOLD_R : FOLD_L, open: s > 0 ? OPEN_R : OPEN_L });
  }
  return { root, inner, body, wings, jaw, k, cy, legLen, dims: sp };
}
