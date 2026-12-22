import { sphereShadow } from './shadow.js';
import { comb, grow } from './fur.js';
import * as THREE from 'three';
import { GeoBatch, smoothGeo, smoothstep as sm, unit } from '../util/geo.js';
import { eyeMaterial, faceMaterial } from './markings.js';

function sculpt(w, h, shape) {
  const g = new THREE.SphereGeometry(1, w, h);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, ...shape(p.getX(i), p.getY(i), p.getZ(i)));
  return smoothGeo(g);
}

// A lock of fur with a rounded root and a swept point. Keep it in the
// parent batch so extra silhouette detail doesn't cost a draw per tuft.
function tuft(batch, root, tip, width, depth, bend, color, scale) {
  const dx = tip[0] - root[0],
    dy = tip[1] - root[1],
    dz = tip[2] - root[2];
  const len = Math.hypot(dx, dy);
  const geo = sculpt(10, 8, (x, y, z) => {
    const t = (y + 1) / 2;
    const across = x * width * (1.33 - 1.16 * t) + bend * t * t;
    return [
      root[0] + dx * t + (dy / len) * across,
      root[1] + dy * t - (dx / len) * across,
      root[2] + dz * t + z * depth * (1.2 - 0.97 * t),
    ];
  });
  batch.add(geo, color, [0, 0, 0], [0, 0, 0], [scale, scale, scale]);
}

// One continuous surface from forehead to chin. Build in head radii with the
// rig pivot behind the ears, as used by the contact solver and authored poses.
function skull(app, material, gape, expression, lids) {
  const {
    headR: r,
    headSquash: [sx, sy, sz],
  } = app.dims;
  const c = app.colors;
  const sh = app.shapes;
  const gauss = (u, v) => Math.exp(-u * u - v * v);
  const kitten = app.name === 'pip';
  const geo = sculpt(80, 56, (x, y, z) => {
    const ax = Math.abs(x * sx);
    const front = sm(0.1, 0.72, z);
    // A broad, low cranium. The face falls away below the cheekbones to a
    // short square muzzle, with the eyes set back under the brow.
    const cheek = gauss((ax - 0.74) / 0.36, (y + 0.12) / 0.3) + (kitten ? 0 : 1.5 * gauss((ax - 0.58) / 0.3, (y + 0.5) / 0.24));
    const socket = gauss((ax - sh.eyeX) / 0.23, (y - sh.eyeY) / 0.2);
    const brow = gauss((ax - sh.eyeX * 0.9) / 0.3, (y - sh.eyeY - 0.33) / 0.17);
    const pads = kitten ? gauss((ax - 0.17) / 0.215, (y + 0.4) / 0.2) : gauss((ax - 0.23) / 0.26, (y + 0.42) / 0.22);
    const bridge = kitten ? gauss(ax / 0.17, (y + 0.1) / 0.36) : gauss(ax / 0.19, (y + 0.22) / 0.27);
    const groove = gauss(ax / 0.05, (y + 0.42) / 0.12);
    const chin = kitten ? gauss(ax / 0.27, (y + 0.68) / 0.2) : gauss(ax / 0.46, (y + 0.74) / 0.2);
    const temple = gauss((ax - 0.86) / 0.3, (y - 0.3) / 0.3);
    const tuck = sm(0.08, 0.95, -y);
    const dx = 1 + 0.05 * cheek - 0.05 * temple - (kitten ? 0.36 : 0.35) * tuck * (0.55 + 0.45 * front);
    const dz = 0.05 * cheek - 0.13 * socket + 0.045 * brow + (kitten ? 0.36 : 0.32) * pads + 0.2 * bridge - 0.05 * groove + (kitten ? 0.36 : 0.31) * chin
      - (kitten ? 0.12 : 0.2) * sm(0.3, 0.95, y);
    const crown = y > 0 ? y * (1 - (kitten ? 0.07 : 0.27) * sm(0.3, 1, y)) : y;
    return [x * sx * dx * (1 - (kitten ? 0 : .06) * sm(.2, .8, z)), crown * sy + (kitten ? 0.1 : 0.08) * sm(0.48, 1, -y) - (kitten ? 0 : 0.17 * chin * front), sz * z + dz * front];
  });
  const b = new GeoBatch();
  const dark = new THREE.Color(c.fur),
    light = new THREE.Color(c.furLight);
  b.addFn(geo, (x, y, z, o) => o.copy(dark).lerp(light, 0.74 * sm(-0.4, 0.98, y)), [0, 0, 0.3 * r], [0, 0, 0], [r, r, r]);
  const verts = b.parts[0].attributes.position.count;
  const mesh = b.mesh(faceMaterial(app, material, gape, expression, lids), { cast: true });
  // Pull only the lower lip and chin down and back when speaking. The same
  // morph runs in the depth pass, so the cast silhouette follows the jaw.
  const grid = sphereShadow(mesh, 80, 56, 20, 14);
  const p = mesh.geometry.attributes.position;
  const opened = p.clone();
  for (let i = 0; i < p.count; i++) {
    const k = sm(sh.lipY - 0.134, sh.lipY + 0.166, -p.getY(i) / r) * sm(0.5, 1.14, p.getZ(i) / r) * sm(0.83, 0.17, Math.abs(p.getX(i) / r));
    opened.setXYZ(i, p.getX(i), p.getY(i) - 0.24 * r * k, p.getZ(i) - 0.085 * r * k);
  }
  mesh.geometry.morphAttributes.position = [opened];
  mesh.updateMorphTargets();
  // Hair parts at the nose: up over the brow, out across the cheeks, down the throat.
  const pole = new THREE.Vector3(0, -.2, .98).normalize(), side = new THREE.Vector3(1, 0, 0), up = new THREE.Vector3().crossVectors(pole, side);
  const d = new THREE.Vector3();
  comb(mesh.geometry, (x, y, z, i) => {
    x /= r; y /= r; z = z / r - .3; d.set(x, y, z).normalize();
    const a = Math.acos(clampUnit(d.dot(pole))), s = Math.max(.001, Math.sin(a));
    if (i >= verts) return [0, 1, 0, 0];
    const er = app.dims.eyeR / r, ex = z < 0 ? 9 : Math.hypot((Math.abs(x) - sh.eyeX) / er, (y - sh.eyeY) / (er * sh.eyeHeight));
    const ax = Math.abs(x);
    let len = .045 + (kitten ? .075 : .05) * sm(.5, 1.2, a) + (kitten ? .12 : .1) * sm(.5, .95, ax) * sm(.3, -.2, y) + .1 * sm(-.45, -.8, y) * sm(.5, .1, z);
    len *= sm(.95, 2.1, ex) * .82 + .18 * sm(.85, 1.05, ex);
    len *= sm(.1, .3, Math.hypot(x / 1.1, y + .28 , (z - 1.24)));
    if (Math.hypot(ax * .5, y + .5) < .09 && z > .8) len *= .2;
    return [d.dot(side) / s, d.dot(up) / s, a / 1.05, (app.dims.fluff ?? 1) * len];
  }, (x, y, z, i, f) => {
    d.set(x / r, y / r, z / r - .3).normalize();
    f.copy(d).multiplyScalar(d.dot(pole)).sub(pole);
  });
  mesh.userData.fur = grow(mesh, verts, grid, 13);
  return mesh;
}
const clampUnit = (v) => Math.max(-1, Math.min(1, v));

function ear(app, side, material) {
  const { headR: r, earW: w, earH: h } = app.dims;
  const c = app.colors, kitten = app.name === 'pip';
  const pivot = new THREE.Group();
  pivot.position.set(side * (app.name === 'pip' ? .6 : .57) * r, (app.name === 'pip' ? .49 : .47) * r, 0.306 * r);
  pivot.rotation.set(kitten ? -0.12 : 0.02, side * (kitten ? 0.27 : 0.34), -side * (kitten ? .25 : .42));
  // A cupped pinna. The folded lip and the pink lining share an edge.
  const lipAt = kitten ? 0.58 : 0.7;
  const bowl = (x, t) => 1 - sm(lipAt, lipAt + 0.2, Math.abs(x) + 0.74 * t + 0.23 * Math.max(0, 0.21 - t));
  const geo = sculpt(32, 22, (x, y, z) => {
    const t = (y + 1) / 2;
    const taper = kitten ? 1.39 * (1 - 0.863 * t) : 1.36 * (1 - 0.68 * t) * (1 - 0.1 * side * x);
    const u = x * taper;
    const depth = z * (0.59 - 0.29 * t) - 0.275 * bowl(u, t) * sm(0.05, 0.68, z);
    return [u + side * 0.122 * t * t, t, depth + 0.27 * (1 - t)];
  });
  const b = new GeoBatch();
  const fur = new THREE.Color(c.fur),
    lip = new THREE.Color(c.furLight);
  const pink = new THREE.Color(c.innerEar),
    rose = new THREE.Color(c.earBase);
  const inside = new THREE.Color();
  b.addFn(
    geo,
    (x, t, z, o) => {
      const lining = bowl(x, t) * sm(0.032, 0.133, z) * sm(0.04, 0.26, t);
      return o
        .copy(fur)
        .lerp(lip, 0.65 * t)
        .lerp(inside.copy(rose).lerp(pink, sm(0.17, 0.72, t)), lining);
    },
    [0, -0.09 * h, 0],
    [0, 0, 0],
    [w, h, w]
  );
  // Fine pale tufts inside each folded ear.
  for (let j = 0; j < 7; j++) {
    const x = side * (0.084 + j * 0.072);
    tuft(
      b,
      [x, 0.014, 0.526],
      kitten ? [x - side * (0.345 - 0.014 * j), 0.971 - 0.074 * j + 0.119 * Math.sin(j * 3.64), 0.382 + j * 0.036]
        : [x - side * (0.62 - 0.03 * j), 0.62 - 0.05 * j + 0.1 * Math.sin(j * 3.64), 0.3 + j * 0.03],
      (0.018 + 0.006 * Math.cos(j * 4)) * (kitten ? 1 : 0.45),
      kitten ? 0.013 : 0.007,
      -side * (0.096 + 0.062 * Math.sin(j * 3.9)),
      c.earFluff,
      w
    );
  }
  const verts = b.parts[0].attributes.position.count;
  const mesh = b.mesh(material, { cast: true });
  comb(mesh.geometry, (x, y, z, i) => {
    const t = y / h + .09, u = x / w, front = sm(-.05, .2, z / w - .2 * (1 - t));
    return [Math.sin(u * .9), Math.cos(u * .9), t * h / (1.05 * r), i < verts ? .04 * (1 - .95 * front) * sm(1.02, .7, t) : 0];
  }, () => {});
  const grid = sphereShadow(mesh, 32, 22, 12, 9);
  pivot.add(mesh);
  pivot.add(grow(mesh, verts, grid, 6));
  return pivot;
}

function eye(app, side) {
  const { headR: r, eyeR: er } = app.dims;
  const sh = app.shapes;
  const group = new THREE.Group();
  group.position.set(side * sh.eyeX * r, sh.eyeY * r, (app.name === 'pip' ? 1.13 : 1.125) * r);
  group.rotation.set(-0.08, side * 0.436, side * (app.name === 'pip' ? 0.081 : 0.32));
  const gaze = new THREE.Vector3(0, 0, 0.55);
  const aperture = { value: 1 };
  const ball = new THREE.Mesh(
    sculpt(42, 26, (x, y, z) => [x, y * (1 - (app.name === 'pip' ? 0.14 : 0.32) * x * x), z]),
    eyeMaterial(app, gaze, aperture)
  );
  ball.scale.set(er * (app.name === 'pip' ? 1.085 : 1.014), er * sh.eyeHeight, er * .336);
  group.add(ball);
  return { group, ball, gaze, side, aperture };
}

// Mystacial whiskers fan forward, then arc down under their own weight.
// Shorter guard hairs over the eyes catch the light on Phoebus's black mask.
function whiskers(app) {
  const b = new GeoBatch();
  const r = app.dims.headR;
  const kitten = app.name === 'pip';
  function hair(a, bend, end, width, color) {
    const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(...a), new THREE.Vector3(...bend), new THREE.Vector3(...end));
    const geo = new THREE.TubeGeometry(curve, 12, width, 4);
    const p = geo.attributes.position;
    const centre = new THREE.Vector3(),
      v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      const t = geo.attributes.uv.getX(i);
      curve.getPointAt(t, centre);
      v.fromBufferAttribute(p, i).lerp(centre, 0.91 * t);
      p.setXYZ(i, v.x, v.y, v.z);
    }
    b.add(geo, color, [0, 0, 0], [0, 0, 0], [r, r, r]);
  }
  for (const s of [-1, 1]) {
    for (let k = 0; k < 6; k++) {
      const len = [1.24, 1.48, 1.39, 1.49, 1.19, 0.99][k] * (kitten ? 0.92 : 1.28);
      const y = -0.259 - 0.034 * k;
      hair(
        [s * (0.222 + 0.049 * (k % 3)), y, 1.294],
        [s * 0.921, y + (kitten ? 0.167 : 0.12) - k * (kitten ? 0.023 : 0.05), 1.61],
        [s * len, y + (kitten ? 0.153 - k * 0.133 : -0.16 - k * 0.17) + 0.045 * s + 0.045 * Math.cos(3.8 * k + s), 1.03 + 0.086 * k],
        k % 2 ? 0.00746 : 0.00556,
        app.colors.whisker
      );
    }
    for (let j = 0; j < (kitten ? 2 : 3); j++) {
      const h = (kitten ? 0.49 : 0.299) + 0.016 * j;
      hair(
        [s * (0.288 + 0.051 * j), h, 1.027 - 0.031 * j],
        kitten ? [s * (0.304 + 0.071 * j), h + 0.337, 1.176] : [s * (0.3 + 0.1 * j), h + 0.5 - 0.07 * j, 1.22],
        kitten ? [s * (0.438 + 0.116 * j), h + 0.486 - 0.059 * j + 0.075 * Math.sin(s * 5 + j * 3.907), 1.055]
          : [s * (0.5 + 0.21 * j), h + 0.86 - 0.17 * j + 0.075 * Math.sin(s * 5 + j * 3.907), 0.9],
        (j === 1 ? 0.00485 : 0.00339) * (kitten ? 1 : 1.6),
        kitten ? app.colors.white : 0xdcd8d6
      );
    }
  }
  const mesh = b.mesh(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: .60, depthWrite: false }));
  const hairPoints = mesh.geometry.attributes.position;
  const folded = hairPoints.clone();
  for (let i = 0; i < folded.count; i++) {
    const q = sm(.34, 1.35, Math.abs(folded.getX(i)) / r);
    folded.setZ(i, folded.getZ(i) - r * .81 * q);
    folded.setY(i, folded.getY(i) - r * .16 * q);
  }
  mesh.geometry.morphAttributes.position = [folded];
  mesh.updateMorphTargets();
  return mesh;
}

export function buildFace(app, material) {
  const c = app.colors,
    r = app.dims.headR, kitten = app.name === 'pip';
  const head = new THREE.Group();
  const jaw = new THREE.Group(); // the animator's jaw angle also drives the voice sync tests
  const gape = { value: 0 };
  const expression = new THREE.Vector3();
  const lids = new THREE.Vector4(0, 0, 0, 1);
  const headMesh = skull(app, material, gape, expression, lids);
  const nose = sculpt(24, 16, (x, y, z) => [x * (1 + 0.47 * y), y + 0.09 * x * x, z - 0.08 * Math.exp(-180 * x * x)]);
  const b = new GeoBatch();
  const pink = new THREE.Color(c.noseLight);
  b.addFn(
    nose,
    (x, y, z, o) => o.setHex(c.nose).lerp(pink, sm(-0.1, 0.99, y) * 0.93),
    [0, -0.276 * r, 1.54 * r],
    [0.15, 0, 0],
    [(kitten ? 0.127 : 0.116) * r, (kitten ? 0.081 : 0.095) * r, 0.069 * r]
  );
  for (const side of [-1, 1]) {
    b.add(
      unit.sphereLo,
      c.rim,
      [side * 0.082 * r, -0.265 * r, 1.59 * r],
      [0.11, side * 0.41, side * 0.29],
      [0.032 * r, 0.014 * r, 0.012 * r]
    );
  }
  const noseMesh = b.mesh(material);
  comb(noseMesh.geometry, () => [0, 1, 0, 0], () => {});
  headMesh.add(noseMesh);
  const eyes = [-1, 1].map((s) => eye(app, s));
  const ears = [-1, 1].map((s) => ear(app, s, material));
  // Pip still has a little cowlick.
  if (app.name === 'pip') {
    const fur = new GeoBatch();
    tuft(fur, [-0.16, 0.878, 0.32], [0.124, 1.118, 0.432], 0.134, 0.142, 0.068, c.furLight, r);
    tuft(fur, [0.035, 0.895, 0.337], [0.289, 1.051, 0.387], 0.077, 0.089, 0.059, c.furLight, r);
    const lick = fur.mesh(material); comb(lick.geometry, (x,y) => [.1, 1, y/r, .04], () => {}); head.add(lick);
  }
  const fans = whiskers(app);
  head.add(headMesh.userData.fur);
  head.add(headMesh, jaw, ...ears, ...eyes.map((e) => e.group), fans);
  return { head, headMesh, jaw, gape, ears, eyes, lids, nose: noseMesh, whiskers: fans, expression };
}
