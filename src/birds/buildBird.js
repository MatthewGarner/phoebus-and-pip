import * as THREE from 'three';
import { GeoBatch, lambert, unit, cyl } from '../util/geo.js';

const material = lambert();

// folded-wing orientations (see Bird pose code): long axis trails back, outer face points outward
const mk = (x, y, z) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
const FOLD_R = mk(new THREE.Vector3(0, 0, -1), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, -1, 0));
// The left wing is mirrored across the body too. Both tips fold toward -z.
const FOLD_L = mk(new THREE.Vector3(0, 0, -1), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0));
const OPEN_R = new THREE.Quaternion();
const OPEN_L = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);

// The two members of each pair share their painted geometry, never their pose.
const shapes = new WeakMap();
function shape(sp) {
  const k = sp.k;
  const [rx, ry, rz] = sp.body.map((v) => v * k);
  const legLen = sp.legs[0] * k;
  const cy = legLen + ry * 0.9;
  const col = sp.colors;
  const b = new GeoBatch();
  b.add(unit.sphere, col.body, [0, cy, 0], [0, 0, 0], [rx, ry, rz]);
  const hr = sp.head[0] * k;
  const hp = [0, cy + sp.head[1] * k, sp.head[2] * k];
  if (sp.id === 'robin') {
    // A tawny crown and a little fire round the cheeks, in the body batch.
    const russet = new THREE.Color(0xee722d);
    b.addFn(unit.sphere, (x, y, z, c) => c.setHex(col.head).multiplyScalar(1 + .32 * y)
      .lerp(russet, THREE.MathUtils.smoothstep(z - .56 * y, -.04, .56)), hp, undefined, [hr, hr, hr]);
  } else b.add(unit.sphereLo, col.head, hp, [0, 0, 0], [hr, hr, hr]);
  const bl = sp.beak[0] * k;
  const bw = sp.beak[1] * k;
  b.add(unit.cone4, col.beak, [hp[0], hp[1] - hr * 0.1, hp[2] + hr * 0.9 + bl / 2], [Math.PI / 2, Math.PI / 4, 0], [bw, bl, bw * 0.8]);
  for (const s of [-1, 1]) {
    b.add(unit.sphereLo, col.eye, [hp[0] + s * hr * 0.78, hp[1] + hr * 0.15, hp[2] + hr * 0.42], [0, 0, 0], [hr * 0.17, hr * 0.17, hr * 0.17]);
    if (sp.id === 'robin') b.add(unit.sphereTiny, 0xfff2cc, [hp[0] + s * hr * .88, hp[1] + hr * .227, hp[2] + hr * .51], undefined, [hr * .054, hr * .054, hr * .054]);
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
  const jawPoint = new THREE.Vector3(hp[0], hp[1] - hr * .28, hp[2] + hr * .8);
  const jb = new GeoBatch();
  jb.add(unit.cone4, col.beak, [0, 0, bl * 0.4], [Math.PI / 2, Math.PI / 4, 0], [bw * 0.85, bl * 0.8, bw * 0.6]);
  const bill = jawPoint.clone();
  bill.y += hr * .1;
  bill.z += bl * .9;

  // wing geometry: ellipsoid extending along +x from the shoulder
  const w = sp.wing;
  const L = w.len * k;
  const c = w.chord * k;
  const wb = new GeoBatch();
  wb.addFn(unit.sphere, (x, y, z, tint) => tint.setHex(w.color).multiplyScalar(1 - .38 * x + .12 * y),
    [L / 2, 0, 0], undefined, [L / 2, c * .22, c]);
  if (sp.id === 'robin') {
    // Layer the dark flight feathers over the paler shoulder.
    for (const i of [-1, 0, 1]) {
      wb.add(unit.sphereTiny, i ? 0x634637 : 0x493637, [L * .74, c * .105, i * c * .32],
        [0, -i * .09, 0], [L * (i ? .308 : .35), c * .09, c * .29]);
    }
  }
  for (const blk of w.blocks) {
    wb.add(unit.sphereLo, blk.color, [L * blk.at[0], c * 0.1, c * blk.at[1] * 0.5], [0, 0, 0], [blk.r[0] * k, c * 0.2, blk.r[1] * k * 0.9]);
  }
  return { bodyGeo: b.geometry(), jawGeo: jb.geometry(), wingGeo: wb.geometry(), jawPoint, bill, rx, ry, rz, k, cy, legLen };
}

export function buildBird(sp) {
  if (!shapes.has(sp)) shapes.set(sp, shape(sp));
  const { bodyGeo, jawGeo, wingGeo, jawPoint, bill, rx, ry, rz, k, cy, legLen } = shapes.get(sp);
  const root = new THREE.Group();
  root.rotation.order = 'YXZ';
  const inner = new THREE.Group();
  root.add(inner);
  const body = new THREE.Mesh(bodyGeo, material);
  inner.add(body);
  const jaw = new THREE.Group();
  jaw.position.copy(jawPoint);
  jaw.add(new THREE.Mesh(jawGeo, material));
  inner.add(jaw);
  const wings = [];
  for (const s of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(s * rx * 0.85, cy + ry * 0.3, rz * 0.1);
    const mesh = new THREE.Mesh(wingGeo, material);
    pivot.add(mesh);
    inner.add(pivot);
    wings.push({ pivot, mesh, side: s, fold: s > 0 ? FOLD_R : FOLD_L, open: s > 0 ? OPEN_R : OPEN_L });
  }
  return { root, inner, body, wings, jaw, bill, k, cy, legLen, dims: sp };
}
