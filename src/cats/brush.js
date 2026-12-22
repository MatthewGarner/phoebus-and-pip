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
