import * as THREE from 'three';
import { mulberry } from '../util/geo.js';

// A tile of overlapping, split-tipped brush strokes. Lay the wash, smaller
// locks and individual hairs in separate channels so the renderer can vary
// the contrast on black, white and ginger without three texture lookups.
function brushTile() {
  const n = 512,
    mask = n - 1;
  const rnd = mulberry(19501);
  const data = new Uint8Array(n * n * 4).fill(128);
  function layer(channel, count, length, width) {
    for (let i = 0; i < count; i++) {
      const x0 = rnd() * n,
        y0 = Math.floor(rnd() * n);
      const l = length * (0.38 + 0.83 * rnd()),
        w = width * (0.36 + 0.72 * rnd());
      const bend = l * (rnd() - 0.5) * 0.17,
        slant = (rnd() - 0.5) * 0.28;
      const value = 128 + (rnd() - 0.5) * 248;
      const split = rnd() * 5;
      for (let y = 0; y < l; y++) {
        const t = y / l,
          curve = 4 * t * (1 - t);
        const x = x0 + bend * curve + y * slant;
        const radius = 0.56 + w * Math.sqrt(curve) * (1.27 - 0.92 * t);
        for (let j = Math.ceil(x - radius); j <= x + radius; j++) {
          const u = (j - x) / radius;
          const k = 4 * (((y + y0) & mask) * n + (j & mask)) + channel;
          const drag = 0.76 + 0.22 * Math.cos(13 * u + split + t * 3);
          const a = Math.min(1, (1 - u * u) * 2.3) * drag * Math.min(1, curve * 3);
          data[k] += Math.round((value - data[k]) * a);
        }
      }
    }
  }
  layer(0, 510, 86, 12);
  layer(1, 4000, 42, 3.25);
  layer(2, 15800, 22, 0.88);
  const tile = new THREE.DataTexture(data, n, n);
  tile.wrapS = tile.wrapT = THREE.RepeatWrapping;
  tile.minFilter = THREE.LinearMipmapLinearFilter;
  tile.magFilter = THREE.LinearFilter;
  tile.generateMipmaps = true;
  tile.needsUpdate = true;
  return tile;
}
export const brush = brushTile();

// Grow fine tapered tips out of an existing triangle batch. Interpolate the
// coat normal and pigment at the root, so there is no lighting seam. The face
// shader and jaw morph apply to these vertices exactly as to the skin.
export function fringe(batch, scale, count, direction) {
  const { position, normal, color } = batch.parts[0].attributes;
  const indices = batch.parts[0].index.array;
  const random = mulberry(519 + count);
  const positions = [],
    normals = [],
    colours = [];
  const root = new THREE.Vector3(),
    n = new THREE.Vector3(),
    paint = new THREE.Vector3();
  const tmp = new THREE.Vector3(),
    across = new THREE.Vector3(),
    dir = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    const idx = Math.floor((random() * indices.length) / 3) * 3;
    const u = random(),
      v = (1 - u) * random();
    function sample(attr, out) {
      return out
        .fromBufferAttribute(attr, indices[idx])
        .multiplyScalar(u)
        .addScaledVector(tmp.fromBufferAttribute(attr, indices[idx + 1]), v)
        .addScaledVector(tmp.fromBufferAttribute(attr, indices[idx + 2]), 1 - u - v);
    }
    sample(position, root);
    sample(normal, n).normalize();
    const length = direction(root, dir) * scale * (0.52 + 0.64 * random());
    if (!length) continue;
    sample(color, paint).multiplyScalar(0.85 + 0.31 * random());
    across.crossVectors(n, dir).normalize();
    dir
      .addScaledVector(n, -dir.dot(n))
      .normalize()
      .addScaledVector(across, (random() - 0.5) * 0.52);
    const w = length * (0.064 + 0.132 * random());
    const h = length * (0.095 + 0.22 * random());
    function point(x, y, z) {
      tmp.copy(root).addScaledVector(across, x).addScaledVector(dir, y).addScaledVector(n, z);
      positions.push(tmp.x, tmp.y, tmp.z);
      normals.push(n.x, n.y, n.z);
      colours.push(paint.x, paint.y, paint.z);
    }
    point(w, 0, -length * 0.06);
    point(-w, 0, -length * 0.06);
    point(0, length, h);
  }
  const tips = new THREE.BufferGeometry();
  tips.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  tips.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  tips.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  batch.parts.push(tips);
}
