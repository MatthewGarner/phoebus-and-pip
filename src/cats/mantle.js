import { shadowGrid, shadowSurface } from './shadow.js';
import { comb, lay } from './fur.js';
import * as THREE from 'three';
import { smoothstep as sm } from '../util/geo.js';

// Paired section drawings of the same skin from the tail root to the nape.
// Walking: dorsal Z/Y, ventral Z/Y, half width. Sitting: back Y/Z,
// chest Y/Z, half width. Keeping the rings in correspondence also keeps
// the bib, stripes and the roots of the guard hairs in place through a sit.
const sections = [
  [-0.435, 0.74, -0.435, 0.74, 0, -0.402, -0.16, -0.402, -0.16, 0],
  [-0.395, 1.1, -0.39, 0.34, 0.46, -0.354, -0.46, -0.38, 0.157, 0.71],
  [-0.239, 1.43, -0.216, -0.06, 0.86, 0.063, -0.655, -0.26, 0.386, 1.02],
  [0.024, 1.6, 0.021, -0.13, 0.94, 0.627, -0.675, 0.139, 0.538, 1.08],
  [0.325, 1.62, 0.325, -0.05, 0.86, 1.03, -0.562, 0.542, 0.57, 0.926],
  [0.665, 1.58, 0.67, -0.08, 0.82, 1.428, -0.367, 0.973, 0.661, 0.815],
  [0.975, 1.61, 0.96, -0.16, 0.85, 1.878, -0.179, 1.264, 0.717, 0.863],
  // The seated throat curves back under the jaw. Its last rings must
  // end inside the skull even at full yaw, clear of the cheek markings.
  [1.215, 1.7, 1.242, -0.21, 0.94, 2.194, -0.089, 1.476, 0.797, 0.929],
  [1.38, 1.83, 1.481, -0.094, 0.91, 2.438, 0.005, 1.786, 0.808, 0.877],
  [1.49, 1.891, 1.692, 0.289, 0.85, 2.593, 0.107, 2.19, 0.734, 0.78],
  [1.568, 1.823, 1.788, 0.738, 0.771, 2.71, 0.242, 2.54, 0.595, 0.641],
  [1.645, 1.633, 1.793, 1.135, 0.573, 2.783, 0.403, 2.715, 0.529, 0.439],
  [1.731, 1.428, 1.731, 1.428, 0, 2.807, 0.461, 2.807, 0.461, 0],
];

// Phoebus full grown: a tucked waist, a chest no wider than his head and a neck that rises out of the shoulders.
const grown = [
  [-0.435, 0.74, -0.435, 0.74, 0, -0.402, -0.16, -0.402, -0.16, 0],
  [-0.395, 1.04, -0.39, 0.4, 0.5, -0.36, -0.5, -0.38, 0.157, 0.86],
  [-0.239, 1.36, -0.216, 0.14, 0.78, 0.063, -0.76, -0.26, 0.386, 1.22],
  [0.024, 1.47, 0.021, 0.2, 0.77, 0.627, -0.84, 0.139, 0.538, 1.2],
  [0.325, 1.46, 0.325, 0.2, 0.71, 1.06, -0.72, 0.542, 0.56, 1.02],
  [0.665, 1.43, 0.67, 0.13, 0.7, 1.48, -0.5, 0.973, 0.63, 0.86],
  [0.975, 1.48, 0.96, 0.05, 0.73, 1.93, -0.26, 1.264, 0.68, 0.79],
  [1.215, 1.61, 1.242, 0.05, 0.73, 2.25, -0.1, 1.52, 0.71, 0.77],
  [1.38, 1.79, 1.44, 0.22, 0.65, 2.5, 0.03, 1.86, 0.7, 0.72],
  [1.49, 1.95, 1.61, 0.6, 0.57, 2.68, 0.2, 2.24, 0.72, 0.64],
  [1.58, 1.99, 1.72, 1.05, 0.52, 2.81, 0.37, 2.6, 0.68, 0.55],
  [1.655, 1.87, 1.76, 1.42, 0.4, 2.9, 0.52, 2.83, 0.64, 0.38],
  [1.731, 1.69, 1.731, 1.69, 0, 2.93, 0.58, 2.93, 0.58, 0],
];

const sides = 56,
  rows = 60;
// Four openings in the section drawings. Their perimeter vertices are
// the shoulder and hip seams in every pose, including the growth morphs.
const openings = [[32,36],[32,20],[14,39],[14,17]];
const half = 5;
function opening(i,j) {
  return openings.some(([u,v]) => Math.abs(i-u)<half && Math.abs(j-v)<half);
}
function rim([u,v]) {
  const loop = [];
  for (let i=0;i<half*8;i++) {
    const axis = (n) => THREE.MathUtils.clamp(Math.abs(n%(8*half)-4*half)-2*half,-half,half);
    // Wrap the last quadrant back to zero. Clamping an unwrapped
    // distance collapses the last four edges of each opening.
    loop.push((u+axis(i))*sides+v+axis(i+2*half));
  }
  return loop;
}
function section(t, k, sections) {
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
  // Keep the stripes in row space as the belly lifts and the throat
  // lengthens. Blend the seated sections too, before cutting the sockets.
  const maturity = tabby ? app.age ?? 0 : 1;
  const form = maturity === 0 ? sections : maturity === 1 ? grown :
    sections.map((row, i) => row.map((v, j) => THREE.MathUtils.lerp(v, grown[i][j], maturity)));
  const colours = [],
    indices = [];
  const sin = Math.sin(0.95),
    cos = Math.cos(0.95);
  function sculpt(pose) {
    const points = [];
    for (let i = 0; i <= rows; i++) {
      for (let j = 0; j < sides; j++) {
        // Round each square patch into a socket, carrying the pigment
        // coordinates and every morph through the same transformation.
        let row=i, column=j;
        for (const [u,v] of openings) {
          const a=(i-u)/half, b=(j-v)/half;
          const w=sm(1.6,1,Math.max(Math.abs(a),Math.abs(b)));
          if (!w) continue;
          row += (.25-.36*Math.min(1,b*b))*w*(i-u);
          column += (.26-.36*Math.min(1,a*a))*w*(j-v);
        }
        const t = row*(form.length-1)/rows;
        const sec = form[0].map((_, k) => section(t,k,form));
        const theta = (column * 2 * Math.PI) / sides;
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
          const edge = sm(5.84, tabby ? 8.31 : 9.7, t + 0.21 * side) * (0.532 + 0.078 * side) * (tabby ? 0.58 : 1) + (tabby ? 0 : (0.05 - 0.11 * side) * sm(8, 10, t)); // (the collar runs further round on his right)
          // The black patch at the foot of his bib, just to his left of centre, that runs on down that leg.
          const notch = tabby ? 0 : sm(0.12, -0.08, Math.abs(side - 0.1 - 0.13 * (7.4 - t)) - 0.05 - 0.13 * (7.4 - t)) * sm(7.6, 7.1, t) * sm(4.6, 5.4, t);
          const belly = tabby ? sm(2.86, 3.4, t) * sm(5.24, 4.65, t) * 0.066 : sm(1.2, 2.4, t) * 0.085;
          const out = top - Math.max(edge, belly) + 0.021 + scallop;
          const shade = 0.77 + 0.23 * sm(0.01, 0.39, top);
          // Black and white: how far inside the white, and the shade. The coat draws the edge itself, hair by hair.
          if (!tabby) col.setRGB(Math.min(THREE.MathUtils.clamp(0.5 - out / 0.24, 0, 1), 1 - notch), shade, 0);
          else col.lerp(gold, sm(0.032, -0.028, out + 0.009 * Math.cos(33 * theta)) * (1 - notch)).multiplyScalar(shade);
          colours.push(col.r, col.g, col.b);
          if (i < rows) {
            const a = i * sides + j,
              b = i * sides + ((j + 1) % sides);
            indices.push(a, a + sides, b, b, a + sides, b + sides);
          }
        } else if (pose === 1) {
          const Y = h * (THREE.MathUtils.lerp(sec[7], sec[5], top) - scallop - 0.133 * sm(4.5, 1.37, t));
          const Z = l * (THREE.MathUtils.lerp(sec[8], sec[6], top) + 0.111 * sm(3.4, 5.62, t) * sm(9.54, 6.08, t) * (1 - top));
          x = w * side * (sec[9] - .14 * sm(.4, 1.75, t) * sm(4.8, 2.9, t));
          y = Y * cos - Z * sin;
          z = Y * sin + Z * cos;
        } else if (pose === 2) {
          // The flank spreads where her ribs settle onto the floor.
          const floor = -0.143 * L - z * 0.141;
          // His neck comes down off the shoulders when he settles.
          y -= maturity * h * (0.42 * sm(7, 10.2, t) + 0.1 * sm(4, 7, t) * top);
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
    return { p: new THREE.Float32BufferAttribute(points, 3), n: new THREE.Float32BufferAttribute(normals, 3) };
  }
  const skin = sculpt(0),
    keys = [1, 2, 3, 4].map(sculpt);
  const g = new THREE.BufferGeometry();
  const surface = [];
  for(let i=0;i<rows;i++) for(let j=0;j<sides;j++){
    if (opening(i+.5,j+.5)) continue;
    const n = 6*(i*sides+j);
    for (let k=0;k<6;k++) surface.push(indices[n+k]);
  }
  g.setIndex(surface);
  g.setAttribute('position', skin.p);
  g.setAttribute('normal', skin.n);
  g.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  g.morphAttributes.position = keys.map((k) => k.p);
  g.morphAttributes.normal = keys.map((k) => k.n);
  const mesh = new THREE.Mesh(g, material);
  mesh.userData.skinVertices = (rows + 1) * sides;
  mesh.userData.seams = openings.map(rim);
  mesh.userData.grid = { fine: 1, rows, cols: sides, at: (i, j) => i * sides + j, opening,
    cuts: [0,1].map(axis => openings.flatMap(p=>[p[axis]-half,p[axis]+half])) };
  // Fur runs from the nape to the tail and down the bib. Rows are paired sections, so measure along the back.
  const back = new THREE.Vector3();
  const toward = (q) => (x, y, z, i, f) => {
    const j = i % sides, row = Math.min(rows - 1, Math.max(1, Math.floor(i / sides)));
    f.fromBufferAttribute(q, (row - 1) * sides + j).sub(back.fromBufferAttribute(q, (row + 1) * sides + j)).normalize();
  };
  const R = app.dims.headR, at = [0], q = skin.p;
  for (let i = 1; i <= rows; i++) {
    const a = i * sides, b = a - sides, m = sides >> 1;
    const d = (k) => Math.hypot(q.getX(a+k)-q.getX(b+k), q.getY(a+k)-q.getY(b+k), q.getZ(a+k)-q.getZ(b+k));
    at.push(at[i-1] + .5 * (d(0) + d(m)));
  }
  comb(g, (x, y, z, i) => {
    const row = Math.floor(i / sides), th = (i % sides) * 2 * Math.PI / sides, t = row * (sections.length - 1) / rows;
    const under = .5 - .5 * Math.cos(th);
    // Loose over the haunch and belly, dense at the ruff, and never quite even: the outline breaks into locks.
    const ragged = .86 + .2 * Math.sin(th * 5 + row * .83) * Math.sin(row * .47 - th * 2) + .14 * Math.sin(th * 11 - row * 1.31);
    const len = ragged * (.14 + .1 * sm(5.5, 9, t) * under + .15 * sm(.25, .8, under) * sm(6, 3, t) + .05 * sm(6, 2, t) + .05 * sm(8.5, 10.5, t));
    return [Math.sin(th), Math.cos(th), -at[row] / (1.05 * R), (app.dims.fluff ?? 1) * len];
  }, toward(skin.p));
  g.setAttribute('flowSit', lay(keys[0].p, keys[0].n, toward(keys[0].p)));
  mesh.castShadow = true;
  shadowSurface(mesh, shadowGrid(rows, sides, 18, 20, (i, j) => i * sides + j));
  return mesh;
}
