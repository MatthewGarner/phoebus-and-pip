import { sphereShadow } from './shadow.js';
import { fringe } from './brush.js';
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
    const front = sm(0.19, 0.69, z);
    const cheek = gauss((ax - 0.73) / 0.41, (y + 0.178) / 0.33);
    const socket = gauss((ax - sh.eyeX) / 0.238, (y - sh.eyeY) / 0.217);
    const pads = gauss((ax - 0.212) / 0.27, (y + 0.384) / 0.227);
    const bridge = gauss(ax / 0.192, (y + 0.14) / 0.387);
    const groove = gauss(ax / 0.064, (y + 0.39) / 0.14);
    const chin = gauss(ax / 0.392, (y + 0.666) / 0.23);
    const temple = gauss((ax - 0.83) / 0.33, (y - 0.41) / 0.32);
    const tuck = sm(0.166, 0.952, -y);
    const dx = 1 + 0.031 * cheek - 0.047 * temple - (kitten ? 0.283 : 0.415) * tuck;
    const dz = 0.061 * cheek - 0.061 * socket + 0.291 * pads + 0.137 * bridge - 0.044 * groove + 0.319 * chin;
    return [x * sx * dx, y * sy + (kitten ? 0.094 : 0.093) * sm(0.48, 1, -y), sz * z + dz * front];
  });
  const b = new GeoBatch();
  const dark = new THREE.Color(c.fur),
    light = new THREE.Color(c.furLight);
  b.addFn(geo, (x, y, z, o) => o.copy(dark).lerp(light, 0.74 * sm(-0.4, 0.98, y)), [0, 0, 0.3 * r], [0, 0, 0], [r, r, r]);
  fringe(b, r, 3700, (p, v) => {
    const x = p.x / r,
      y = p.y / r,
      z = p.z / r;
    if (Math.abs(x) > 0.67 && y < 0.25) {
      v.set(x, -0.53, -0.74);
      return (kitten ? 0.143 : 0.127) * sm(0.67, 0.91, Math.abs(x));
    }
    if (z > 0.954 || y < -0.76) return 0;
    v.set(x, 0.41, -1);
    return 0.059;
  });
  const mesh = b.mesh(faceMaterial(app, material, gape, expression, lids), { cast: true });
  // Pull only the lower lip and chin down and back when speaking. The same
  // morph runs in the depth pass, so the cast silhouette follows the jaw.
  sphereShadow(mesh, 80, 56, 20, 14);
  const p = mesh.geometry.attributes.position;
  const opened = p.clone();
  for (let i = 0; i < p.count; i++) {
    const k = sm(0.36, 0.66, -p.getY(i) / r) * sm(0.5, 1.14, p.getZ(i) / r) * sm(0.83, 0.17, Math.abs(p.getX(i) / r));
    opened.setXYZ(i, p.getX(i), p.getY(i) - 0.24 * r * k, p.getZ(i) - 0.085 * r * k);
  }
  mesh.geometry.morphAttributes.position = [opened];
  mesh.updateMorphTargets();
  return mesh;
}

function ear(app, side, material) {
  const { headR: r, earW: w, earH: h } = app.dims;
  const c = app.colors;
  const pivot = new THREE.Group();
  pivot.position.set(side * 0.593 * r, 0.501 * r, 0.306 * r);
  pivot.rotation.set(-0.12, side * 0.27, -side * (app.name === 'pip' ? .269 : .209));
  // A cupped pinna. The folded lip and the pink lining share an edge.
  const bowl = (x, t) => 1 - sm(0.58, 0.78, Math.abs(x) + 0.74 * t + 0.23 * Math.max(0, 0.21 - t));
  const geo = sculpt(32, 22, (x, y, z) => {
    const t = (y + 1) / 2;
    const taper = 1.39 * (1 - 0.863 * t);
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
      [x - side * (0.345 - 0.014 * j), 0.971 - 0.074 * j + 0.119 * Math.sin(j * 3.64), 0.382 + j * 0.036],
      0.018 + 0.006 * Math.cos(j * 4),
      0.013,
      -side * (0.096 + 0.062 * Math.sin(j * 3.9)),
      c.earFluff,
      w
    );
  }
  const mesh = b.mesh(material, { cast: true });
  sphereShadow(mesh, 32, 22, 12, 9);
  pivot.add(mesh);
  return pivot;
}

function eye(app, side) {
  const { headR: r, eyeR: er } = app.dims;
  const sh = app.shapes;
  const group = new THREE.Group();
  group.position.set(side * sh.eyeX * r, sh.eyeY * r, 1.168 * r);
  group.rotation.set(-0.08, side * 0.436, side * (app.name === 'pip' ? 0.081 : 0.175));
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
      const len = [1.24, 1.48, 1.39, 1.49, 1.19, 0.99][k] * (kitten ? 0.92 : 1);
      const y = -0.259 - 0.034 * k;
      hair(
        [s * (0.222 + 0.049 * (k % 3)), y, 1.294],
        [s * 0.921, y + 0.167 - k * 0.023, 1.61],
        [s * len, y + 0.153 - k * 0.133 + 0.045 * s + 0.045 * Math.cos(3.8 * k + s), 1.03 + 0.086 * k],
        k % 2 ? 0.00746 : 0.00556,
        app.colors.whisker
      );
    }
    for (let j = 0; j < (kitten ? 2 : 3); j++) {
      const h = (kitten ? 0.49 : 0.299) + 0.016 * j;
      hair(
        [s * (0.288 + 0.051 * j), h, 1.027 - 0.031 * j],
        [s * (0.304 + 0.071 * j), h + 0.337, 1.176],
        [s * (0.438 + 0.116 * j), h + 0.486 - 0.059 * j + 0.075 * Math.sin(s * 5 + j * 3.907), 1.055],
        j === 1 ? 0.00485 : 0.00339,
        kitten ? app.colors.white : 0xbcb6b6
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
    r = app.dims.headR;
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
    [0.127 * r, 0.081 * r, 0.069 * r]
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
  headMesh.add(noseMesh);
  const eyes = [-1, 1].map((s) => eye(app, s));
  const ears = [-1, 1].map((s) => ear(app, s, material));
  // Pip still has a little cowlick.
  if (app.name === 'pip') {
    const fur = new GeoBatch();
    tuft(fur, [-0.16, 0.878, 0.32], [0.124, 1.118, 0.432], 0.134, 0.142, 0.068, c.furLight, r);
    tuft(fur, [0.035, 0.895, 0.337], [0.289, 1.051, 0.387], 0.077, 0.089, 0.059, c.furLight, r);
    head.add(fur.mesh(material));
  }
  const fans = whiskers(app);
  head.add(headMesh, jaw, ...ears, ...eyes.map((e) => e.group), fans);
  return { head, headMesh, jaw, gape, ears, eyes, lids, nose: noseMesh, whiskers: fans, expression };
}
