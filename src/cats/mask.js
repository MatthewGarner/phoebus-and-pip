import * as THREE from 'three';

// Phoebus's white, as outlines on his skull: degrees round from the nose (his left is +) and height in head radii.
// Traced from where eight photographs agree. His right cheek is a wedge of white under a black hook that runs down
// into the chin; his left is white from the lower lid to the collar.
const white = [
  [[-6, .06], [-10, -.02], [-20, -.13], [-30, -.17], [-40, -.25], [-50, -.34], [-54, -.38], [-45, -.45], [-34, -.53], [-24, -.61], [-14, -.67], [-7, -.61],
    [-4, -.53], [-1.5, -.44], [-2, -.36], [-9, -.31], [-6, -.25], [-2, -.17], [-4, -.05]],
  [[8, .07], [13, -.03], [20, -.09], [30, -.08], [42, -.12], [55, -.21], [70, -.25], [87, -.2], [95, -.07], [104, .08], [112, .13],
    [122, -.1], [132, -.5], [150, -.85], [180, -1], [180, -1.2], [-180, -1.2], [-180, -1], [-150, -.85], [-130, -.62], [-119, -.33], [-110, -.18], [-97, -.36], [-87, -.5],
    [-75, -.63], [-60, -.71], [-45, -.8], [-30, -.87], [-15, -.9], [0, -.91], [14, -.87], [17, -.74], [12, -.58], [12, -.42], [9, -.28], [5, -.15], [5.5, -.03]],
];

/** Signed distance to the edge of the white (inside is negative), packed as .5 + d / .8, over -180..180 degrees and -1.1..1.1 radii. */
export function whiteMap() {
  const w = 256, h = 128, data = new Uint8Array(w * h);
  const shapes = white.map((s) => s.map(([a, y]) => [a * Math.PI / 180, y]));
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = ((i + .5) / w * 2 - 1) * Math.PI, y = ((j + .5) / h * 2 - 1) * 1.1;
    let best = 9, inside = false;
    for (const s of shapes) for (let k = 0, l = s.length - 1; k < s.length; l = k++) {
      const [ax, ay] = s[l], [bx, by] = s[k], dx = bx - ax, dy = by - ay;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
      best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy));
      if (ay > y !== by > y && x < ax + (y - ay) / dy * dx) inside = !inside;
    }
    data[j * w + i] = 255 * Math.max(0, Math.min(1, .5 + (inside ? -best : best) / .8));
  }
  const map = new THREE.DataTexture(data, w, h, THREE.RedFormat);
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.wrapS = THREE.RepeatWrapping;
  map.needsUpdate = true;
  return map;
}
