import { shadowGrid, shadowSurface } from './shadow.js';
import * as THREE from 'three';
import { mulberry, smoothstep as sm } from '../util/geo.js';

// Paired section drawings of the same skin from the tail root to the nape.
// Walking: dorsal Z/Y, ventral Z/Y, half width. Sitting: back Y/Z,
// chest Y/Z, half width. Keeping the rings in correspondence also keeps
// the bib, stripes and the roots of the guard hairs in place through a sit.
const sections = [
  [-0.435, 0.74, -0.435, 0.74, 0, -0.402, -0.16, -0.402, -0.16, 0],
  [-0.395, 1.1, -0.39, 0.34, 0.46, -0.354, -0.46, -0.38, 0.157, 0.71],
  [-0.239, 1.5, -0.216, -0.12, 0.88, 0.063, -0.655, -0.26, 0.386, 1.02],
  [0.024, 1.708, 0.021, -0.276, 1, 0.627, -0.675, 0.139, 0.538, 1.08],
  [0.325, 1.637, 0.325, -0.191, 0.907, 1.03, -0.562, 0.542, 0.57, 0.926],
  [0.665, 1.548, 0.67, -0.137, 0.811, 1.428, -0.367, 0.973, 0.661, 0.815],
  [0.975, 1.58, 0.96, -0.167, 0.848, 1.878, -0.179, 1.264, 0.717, 0.863],
  // The seated throat curves back under the jaw. Its last rings must
  // end inside the skull even at full yaw, clear of the cheek markings.
  [1.215, 1.7, 1.242, -0.21, 0.94, 2.194, -0.089, 1.476, 0.797, 0.929],
  [1.38, 1.83, 1.481, -0.094, 0.91, 2.438, 0.005, 1.786, 0.808, 0.877],
  [1.49, 1.891, 1.692, 0.289, 0.85, 2.593, 0.107, 2.19, 0.734, 0.78],
  [1.568, 1.823, 1.788, 0.738, 0.771, 2.71, 0.242, 2.54, 0.595, 0.641],
  [1.645, 1.633, 1.793, 1.135, 0.573, 2.783, 0.403, 2.715, 0.529, 0.439],
  [1.731, 1.428, 1.731, 1.428, 0, 2.807, 0.461, 2.807, 0.461, 0],
];

const sides = 56,
  rows = 60;
function section(t, k) {
  const i = Math.min(sections.length - 2, Math.floor(t)),
    u = t - i;
  const a = sections[Math.max(0, i - 1)][k],
    b = sections[i][k];
  const c = sections[i + 1][k],
    d = sections[Math.min(i + 2, sections.length - 1)][k];
  return b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)));
}

export function bodyMesh(app, material) {
  const { bodyL: l, bodyH: h, bodyW: w, legLen: L } = app.dims;
  const c = app.colors,
    tabby = !!c.stripe,
    gold = new THREE.Color(c.white);
  const base = new THREE.Color(c.fur),
    light = new THREE.Color(c.furLight);
  const bar = new THREE.Color(c.stripe ?? c.fur),
    col = new THREE.Color();
  const colours = [],
    indices = [],
    tufts = [];
  const random = mulberry(1719);
  // Keep the tip triangles attached to their own surface patch in every key.
  for (let i = 0; i < 2460; i++) {
    const row = 3 + Math.floor(random() * (rows - 6)),
      j = Math.floor(random() * sides);
    const bib = row > 35 && Math.cos((j * 2 * Math.PI) / sides) < 0.46;
    const len = w * (bib ? 0.092 : 0.053) * (0.53 + 0.92 * random());
    tufts.push({
      a: row * sides + j,
      b: row * sides + ((j + 1) % sides),
      f: random(),
      len,
      thick: len * (0.113 + 0.126 * random()),
      sway: random() - 0.5,
      hue: 0.89 + random() * 0.21,
    });
  }
  const sin = Math.sin(0.95),
    cos = Math.cos(0.95);
  function sculpt(pose) {
    const points = [];
    for (let i = 0; i <= rows; i++) {
      const t = (i * (sections.length - 1)) / rows;
      const sec = sections[0].map((_, k) => section(t, k));
      for (let j = 0; j < sides; j++) {
        const theta = (j * 2 * Math.PI) / sides;
        const top = (1 + Math.cos(theta)) * 0.5,
          side = Math.sin(theta);
        const cuff = sm(6.4, 8.8, t) * sm(11.1, 9.1, t) * (1 - top);
        const scallop = (0.024 * Math.sin(side * 15 + 0.83) + 0.016 * Math.cos(24 * side + 1.9)) * cuff;
        let x = w * side * sec[4],
          y = h * THREE.MathUtils.lerp(sec[3], sec[1], top),
          z = l * THREE.MathUtils.lerp(sec[2], sec[0], top);
        y -= h * scallop;
        if (pose === 0) {
          const back = sm(0.15, 0.93, top);
          col.copy(base).lerp(light, 0.56 * back + 0.1 * sm(4, 10, t));
          if (tabby) {
            const stripe = t + side * side * 0.49 + 0.103 * Math.sin(4 * t + theta);
            const d = Math.abs(stripe - 1.31 * Math.round(stripe / 1.31));
            col.lerp(bar, sm(0.39, 0.112, d) * sm(0.29, 0.89, top) * sm(10.7, 8.8, t) * 0.76);
            col.lerp(bar, 0.58 * sm(0.15, 0.039, Math.abs(top - 0.367 + 0.175 * (t - 2.56))) * sm(4.02, 2.83, t));
          }
          const edge = sm(5.84, 8.31, t + 0.21 * side) * (0.532 + 0.078 * side) * (tabby ? 0.58 : 1);
          const notch = tabby ? 0 : sm(0.146, 0.041, Math.abs(side + 0.21 - 0.077 * t + 0.369)) * sm(7.26, 6.6, t);
          const belly = sm(2.86, 3.4, t) * sm(5.24, 4.65, t) * 0.066;
          const snow =
            sm(0.032, -0.028, top - Math.max(edge, belly) + 0.021 + scallop + 0.009 * Math.cos(33 * theta)) * (1 - notch);
          col.lerp(gold, snow).multiplyScalar(0.77 + 0.23 * sm(0.01, 0.39, top));
          colours.push(col.r, col.g, col.b);
          if (i < rows) {
            const a = i * sides + j,
              b = i * sides + ((j + 1) % sides);
            indices.push(a, a + sides, b, b, a + sides, b + sides);
          }
        } else if (pose === 1) {
          const Y = h * (THREE.MathUtils.lerp(sec[7], sec[5], top) - scallop - 0.133 * sm(4.5, 1.37, t));
          const Z = l * (THREE.MathUtils.lerp(sec[8], sec[6], top) + 0.111 * sm(3.4, 5.62, t) * sm(9.54, 6.08, t) * (1 - top));
          x = w * side * (sec[9] + 0.081 * sm(0.62, 2.05, t) * sm(4.8, 2.9, t));
          y = Y * cos - Z * sin;
          z = Y * sin + Z * cos;
        } else if (pose === 2) {
          // The flank spreads where her ribs settle onto the floor.
          const floor = -0.143 * L - z * 0.141;
          y = Math.max(floor, y - 0.096 * h * (1 - top));
          x *= 1 + 0.095 * (1 - top);
          z -= 0.105 * l * sm(7, 11, t);
        } else if (pose === 3) {
          // Shoulder blades travel in opposition with the front feet.
          const lift = sm(5.5, 7.78, t) * sm(10.06, 7.9, t) * side;
          y += h * 0.127 * lift;
          z += l * 0.17 * lift;
          x += w * 0.058 * lift * side;
        } else {
          x += w * sm(7.2, 11.4, t) * 0.314;
        }
        points.push(x, y, z);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    geo.setIndex(indices.slice(0, rows * sides * 6));
    geo.computeVertexNormals();
    const n = geo.attributes.normal,
      normals = Array.from(n.array);
    const p = new THREE.Vector3(),
      axis = new THREE.Vector3(),
      along = new THREE.Vector3(),
      up = new THREE.Vector3();
    const positions = geo.attributes.position;
    for (const { a, b, f, len, thick, sway, hue } of tufts) {
      p.fromBufferAttribute(positions, a).lerp(axis.fromBufferAttribute(positions, b), f);
      up.fromBufferAttribute(n, a).lerp(axis.fromBufferAttribute(n, b), f).normalize();
      along
        .fromBufferAttribute(positions, a - sides)
        .sub(axis.fromBufferAttribute(positions, a + sides))
        .normalize();
      axis.crossVectors(along, up).normalize();
      along.addScaledVector(axis, sway * 0.51).addScaledVector(up, 0.22);
      const index = points.length / 3;
      if (!pose) indices.push(index, index + 1, index + 2);
      p.addScaledVector(up, -0.082 * len);
      for (const v of [-1, 1, 0]) {
        const dir = v ? axis : along,
          amount = v ? v * thick : len;
        points.push(p.x + amount * dir.x, p.y + amount * dir.y, p.z + amount * dir.z);
        normals.push(up.x, up.y, up.z);
        if (!pose) for (let k = 0; k < 3; k++) colours.push(colours[a * 3 + k] * hue);
      }
    }
    return { p: new THREE.Float32BufferAttribute(points, 3), n: new THREE.Float32BufferAttribute(normals, 3) };
  }
  const skin = sculpt(0),
    keys = [1, 2, 3, 4].map(sculpt);
  const g = new THREE.BufferGeometry();
  g.setIndex(indices);
  g.setAttribute('position', skin.p);
  g.setAttribute('normal', skin.n);
  g.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  g.morphAttributes.position = keys.map((k) => k.p);
  g.morphAttributes.normal = keys.map((k) => k.n);
  const mesh = new THREE.Mesh(g, material);
  mesh.userData.skinVertices = (rows + 1) * sides;
  mesh.castShadow = true;
  shadowSurface(mesh, shadowGrid(rows, sides, 18, 20, (i, j) => i * sides + j));
  return mesh;
}
