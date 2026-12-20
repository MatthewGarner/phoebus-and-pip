import * as THREE from 'three';
import { lambert, mulberry, smoothstep } from '../util/geo.js';
import { texOf } from './art.js';

// One piece of cloth from the middle of the cushion over the rolled edge
// to the floor. Keep the seam and the nap in the cloth's resting coordinates
// so the stitches travel with it when a cat puts a paw on the bolster.
let fleece;
function fleeceMap() {
  if (fleece) return fleece;
  const random = mulberry(712);
  fleece = texOf(1024, 256, (c, w, h) => {
    c.fillStyle = '#faf5ed';
    c.fillRect(0, 0, w, h);
    c.lineCap = 'round';
    for (let i = 0; i < 18000; i++) {
      const x = w * random(), y = h * random();
      const len = 1 + 7 * random();
      c.lineWidth = 0.5 + 2 * random();
      c.strokeStyle = random() < 0.55 ? 'rgba(158,104,79,.09)' : 'rgba(255,255,255,.76)';
      c.beginPath();
      c.moveTo(x, y);
      c.quadraticCurveTo(x + len * 0.4, y - len * 0.72, x + len, y - len * 0.35);
      c.stroke();
    }
    // A running stitch along the darker binding, with a little shadow
    // under the raised thread.
    for (let i = 0; i < 88; i++) {
      const x = (i + 0.18) * w / 88, y = 211 + random() * 2;
      for (const shadow of [true, false]) {
        c.lineWidth = shadow ? 3.4 : 2.1;
        c.strokeStyle = shadow ? '#9d674b' : '#ffda93';
        c.beginPath();
        c.moveTo(x, y + (shadow ? 1 : 0));
        c.lineTo(x + 6.6, y - (shadow ? 0 : 1));
        c.stroke();
      }
    }
  });
  return fleece;
}

export function buildPlushBed(game, group, name, support, dent = null) {
  const { x: sx, y: sy, z: sz } = group.scale;
  const seat = support / sy;
  // Radius, height, pigment and distance along the fabric (in texels).
  const rings = [];
  for (let i = 0; i <= 9; i++) {
    rings.push([i * 0.045, seat + 0.034 - i * i * 0.00035, 0xf3dfc1, 10 * i]);
  }
  rings.push(
    [0.429, seat + 0.004, 0xb59c88, 98],
    [0.443, seat + 0.024, 0xcbac91, 104],
    [0.46, seat + 0.069, 0xe3cbae, 117],
    [0.485, 0.29, 0xf7e1bf, 128],
    [0.527, 0.322, 0xffebcb, 139],
    [0.575, 0.329, 0xffebcf, 150],
    [0.63, 0.315, 0xf7e4c6, 165],
    [0.676, 0.284, 0xf0d7b7, 180],
    [0.706, 0.24, 0xe6c8a6, 191],
    [0.72, 0.193, 0xd4ad8b, 202],
    [0.72, 0.183, 0x9a6753, 205],
    [0.727, 0.172, 0xbf8163, 209],
    [0.729, 0.156, 0xcd8966, 215],
    [0.723, 0.145, 0x8c5647, 219],
    [0.72, 0.113, 0xdcb794, 228],
    [0.7, 0.065, 0xd0a688, 239],
    [0.655, 0.021, 0xa67a69, 249],
    [0.584, 0, 0x705047, 256]
  );
  const n = 96;
  const positions = [], colours = [], uv = [], indices = [];
  for (let j = 0; j < rings.length; j++) {
    const [radius, height, tint, texel] = rings[j];
    const col = new THREE.Color(tint);
    for (let i = 0; i <= n; i++) {
      const a = (i % n) * Math.PI * 2 / n;
      const rim = smoothstep(0.39, 0.52, radius);
      const fold = Math.pow(0.5 + 0.5 * Math.cos(16 * a + Math.sin(5 * a) + height * 3), 5);
      const gather = rim * smoothstep(0.08, 0.27, height) * fold;
      const r = radius + rim * (0.009 * Math.cos(3 * a) - 0.006 * Math.sin(9 * a)) - gather * 0.009;
      const y = height + rim * height * (0.028 * Math.sin(4 * a + 1) + 0.015 * Math.cos(11 * a)) - gather * 0.017;
      positions.push(r * Math.cos(a), y, r * Math.sin(a));
      const wash = 1 - 0.13 * gather + 0.032 * Math.sin(9 * a + 18 * radius) * radius;
      colours.push(col.r * wash, col.g * wash, col.b * wash);
      uv.push(i / n, 1 - texel / 256);
      if (i < n && j) {
        const k = j * (n + 1) + i;
        indices.push(k, k - n, k + 1, k, k - n - 1, k - n);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  const p = new THREE.Float32BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', p);
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  const mesh = new THREE.Mesh(geometry, lambert({ map: fleeceMap() }));
  mesh.name = name;
  mesh.receiveShadow = mesh.castShadow = true;
  group.add(mesh);
  function normals() {
    geometry.computeVertexNormals();
    const normal = geometry.attributes.normal;
    // Share normals across the UV seam and at the pole.
    for (let i = 0; i <= n; i++) normal.setXYZ(i, 0, 1, 0);
    for (let i = n + 1; i < p.count; i += n + 1) {
      const last = i + n;
      const x = normal.getX(i) + normal.getX(last);
      const y = normal.getY(i) + normal.getY(last);
      const z = normal.getZ(i) + normal.getZ(last);
      const d = Math.hypot(x, y, z) || 1;
      normal.setXYZ(i, x / d, y / d, z / d);
      normal.setXYZ(last, x / d, y / d, z / d);
    }
  }
  normals();
  const normal = geometry.attributes.normal.setUsage(THREE.DynamicDrawUsage);
  // A settled paw may only move one or two stitches. Mark the neighbours
  // whose face normals change as well, including the welded UV seam.
  const heights = new Uint8Array(p.count);
  const slopes = new Uint8Array(p.count);
  function mark(i) {
    heights[i] = 1;
    const col = i % (n + 1);
    for (let j = i - n - 1; j <= i + n + 1; j += n + 1) {
      if (j < 0 || j >= p.count) continue;
      slopes[j] = 1;
      if (col > 0) slopes[j - 1] = 1;
      if (col < n) slopes[j + 1] = 1;
      if (col <= 1) slopes[j - col + n] = 1;
      if (col >= n - 1) slopes[j - col] = 1;
    }
  }
  function queueChanges(attr, dirty) {
    // Span small gaps rather than issuing a WebGL call per stitch.
    let start = -1, last = -1;
    for (let i = 0; i < dirty.length; i++) {
      if (!dirty[i]) continue;
      if (start < 0 || i - last > 40) {
        if (start >= 0) attr.addUpdateRange(start * 3, (last - start + 1) * 3);
        start = i;
      }
      last = i;
    }
    if (start >= 0) attr.addUpdateRange(start * 3, (last - start + 1) * 3);
    // Ranges persist while off camera. Bound their storage without
    // dropping any pending edits before the next visible frame.
    if (attr.updateRanges.length > 32) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, attr.array.length);
    }
    dirty.fill(0);
  }

  const centre = new THREE.Vector3(), foot = new THREE.Vector3();
  const cats = [game.phoebus, game.pip];
  const contacts = Array.from({ length: 12 }, () => new THREE.Vector4());
  let resting = false;
  // The ring depresses under each real paw. The two broader hollows account
  // for each cat's shoulders and rump, including a cat curled up on her side.
  function update(dt) {
    group.getWorldPosition(centre);
    let count = 0;
    for (const cat of cats) {
      if (!cat.root.visible || cat.supportY == null) continue;
      const x = cat.pos.x - centre.x, z = cat.pos.z - centre.z;
      if (Math.abs(x) > sx || Math.abs(z) > sz) continue;
      const weight = 1 - smoothstep(0, 0.18, cat.airY);
      if (!weight) continue;
      const d = cat.dims;
      const stride = d.bodyL * 0.42;
      const dx = Math.sin(cat.heading) * stride, dz = Math.cos(cat.heading) * stride;
      const radius = d.bodyW * 1.62;
      for (const sign of [-1, 1]) contacts[count++].set(x + dx * sign, z + dz * sign, 1 / (radius * radius), weight);
      for (const leg of cat.rig.legs) {
        leg.userData.foot.getWorldPosition(foot);
        const load = 1 - smoothstep(0.02, 0.145, foot.y - cat.supportY);
        if (load > 0) contacts[count++].set(foot.x - centre.x, foot.z - centre.z, 1 / (d.legR * 3.6) ** 2, weight * load);
      }
    }
    if (!count && resting) return;
    let moved = false;
    const release = 1 - Math.exp(-8 * dt);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), rest = positions[i * 3 + 1];
      let pressure = 0;
      if (dent) {
        const dx = x - dent.position.x - 0.18, dz = z - dent.position.z + 0.06;
        pressure = 1 - smoothstep(0.021, 0.099, dx * dx + dz * dz);
      }
      for (let j = 0; j < count && pressure < 1; j++) {
        const c = contacts[j], dx = x * sx - c.x, dz = z * sz - c.y;
        const q = (dx * dx + dz * dz) * c.z;
        if (q < 1) pressure = Math.max(pressure, c.w * (1 - smoothstep(0.24, 1, q)));
      }
      // Compress the whole roll in proportion to its height, preserving
      // the binding. Recover more slowly than the paw lifts.
      const crown = Math.max(rest, seat + 0.034);
      const goal = rest * (1 - pressure * (1 - seat / crown));
      const y = p.getY(i);
      if (Math.abs(goal - y) < 0.0001) continue;
      p.setY(i, goal < y ? goal : y + (goal - y) * release);
      mark(i);
      moved = true;
    }
    resting = !moved && !count;
    if (moved) {
      p.needsUpdate = true;
      normals();
      queueChanges(p, heights);
      queueChanges(normal, slopes);
    }
  }
  return update;
}
