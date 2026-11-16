import * as THREE from 'three';

/**
 * The seated human, from the hips up to just under the chin (the camera never goes higher), and the lap.
 *
 * THE LAP. One soft sheet of trouser over the tops of both thighs, from the hips to the knees and over the front of them: the two
 * thighs are rounded under it and the cloth sags a little in the hollow between them. It is rebuilt from the legs every frame
 * while the human sits, so it always lies on them. Anything set on it with `rest(cat)` presses a hollow into it: the cloth gives
 * under the cat (a soft spring as it settles, a slight rise of cloth round the edge), and the cat sits that much lower, in it,
 * not on top of it. `topAt(x, z)` is the height of the cloth (before any hollow) at a point; `SINK` is how far a resting cat goes in.
 *
 * THE UPPER BODY. A jumper: belly, chest, the round of the shoulders and a soft rolled collar; it fades in as the human sits (the
 * standing figure is seen from the knees down, with only a hem). Arms join it at the shoulders.
 */
export const SINK = 0.032;
const NU = 26; // across
const NV = 16; // hips to knees
const NW = 5; // over the front of the knees
const TROUSER = new THREE.Color(0x4a5f7f);
const JUMPER = new THREE.Color(0xe9d9b4);

export function createLap(root, legs, kOf = () => 1) {
  // ---------------------------------------------------------------- the lap sheet
  const rows = NV + NW;
  const n = (NU + 1) * (rows + 1);
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  const idx = [];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < NU; i++) {
      const a = j * (NU + 1) + i;
      const b = a + 1;
      const c = a + (NU + 1);
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(idx);
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const sheet = new THREE.Mesh(geo, mat);
  sheet.castShadow = true;
  sheet.receiveShadow = true;
  sheet.frustumCulled = false;
  sheet.visible = false;
  root.add(sheet);

  // the frame of the lap this frame: centre line from the middle of the hips to the middle of the knees, and the human's right
  const F = { hx: 0, hy: 0, hz: 0, kx: 0, ky: 0, kz: 0, rx: 1, rz: 0, half: 0.19, ax: 0, az: 1, len: 0.6, ok: false };
  const frame = () => {
    const [L, R] = legs;
    F.hx = (L.hip.x + R.hip.x) / 2;
    F.hy = (L.hip.y + R.hip.y) / 2;
    F.hz = (L.hip.z + R.hip.z) / 2;
    F.kx = (L.knee.x + R.knee.x) / 2;
    F.ky = (L.knee.y + R.knee.y) / 2;
    F.kz = (L.knee.z + R.knee.z) / 2;
    const dx = R.hip.x - L.hip.x;
    const dz = R.hip.z - L.hip.z;
    const dl = Math.hypot(dx, dz) || 1;
    F.rx = dx / dl;
    F.rz = dz / dl;
    F.half = dl / 2;
    const ax = F.kx - F.hx;
    const az = F.kz - F.hz;
    F.len = Math.hypot(ax, az) || 1;
    F.ax = ax / F.len;
    F.az = az / F.len;
    F.ok = true;
  };
  // the cloth's height over the thigh axis at lateral offset l, for thigh radius R (the two thigh tops, and the sag between them)
  const prof = (l, R, half) => {
    const a = Math.abs(l);
    if (a >= half) return Math.sqrt(Math.max(0, R * R - (a - half) ** 2));
    const c = Math.sqrt(Math.max(0, R * R - (half - a) ** 2));
    const s = R * 0.8;
    const k = 0.03;
    return (c + s + Math.sqrt((c - s) ** 2 + k * k)) / 2 - k * 0.3;
  };
  const radAt = (v) => (0.17 + (0.142 - 0.17) * Math.min(1, Math.max(0, v))) * kOf() + 0.007; // (a little proud of the thigh's own surface)

  /** the height of the cloth (no hollow) above the world point (x, z), or null if it is not over the lap */
  const topAt = (x, z) => {
    if (!F.ok) frame();
    const px = x - F.hx;
    const pz = z - F.hz;
    const v = (px * F.ax + pz * F.az) / F.len;
    if (v < -0.05 || v > 1.05) return null;
    const cx = F.hx + (F.kx - F.hx) * v;
    const cz = F.hz + (F.kz - F.hz) * v;
    const l = (x - cx) * F.rx + (z - cz) * F.rz;
    const R = radAt(v);
    if (Math.abs(l) > F.half + R) return null;
    return F.hy + (F.ky - F.hy) * Math.min(1, Math.max(0, v)) + prof(l, R, F.half);
  };

  // what rests on the lap: each presses a hollow; the cloth gives with a little spring as it settles
  const rests = new Map();
  const rest = (cat, on = true) => {
    if (!on) {
      const r = rests.get(cat);
      if (r) r.goal = 0;
      return;
    }
    const r = rests.get(cat) || { cat, w: 0, v: 0, goal: 1, x: cat.pos.x, z: cat.pos.z };
    r.goal = 1;
    rests.set(cat, r);
  };
  /** how deep the cloth is pressed down at (x, z) right now */
  const hollowAt = (x, z) => {
    let d = 0;
    for (const r of rests.values()) {
      if (r.w <= 0.001) continue;
      const c = r.cat;
      const k = c.bodyScale || 1;
      const h = c.heading;
      const fx = Math.sin(h);
      const fz = Math.cos(h);
      const dx = x - r.x;
      const dz = z - r.z;
      const along = (dx * fx + dz * fz) / (c.rig.dims.bodyL * 0.7 * k);
      const across = (dx * fz - dz * fx) / (c.rig.dims.bodyW * 1.25 * k);
      const q = along * along + across * across;
      const ring = Math.exp(-((Math.sqrt(q) - 1.35) ** 2) / 0.12);
      d += SINK * r.w * (Math.exp(-q) - 0.22 * ring);
    }
    return d;
  };

  const update = (dt, sitW) => {
    // the hollows: a soft spring toward each cat's weight (it overshoots a touch, and settles)
    for (const [cat, r] of rests) {
      const acc = (r.goal - r.w) * 90 - r.v * 13;
      r.v += acc * dt;
      r.w = Math.max(0, r.w + r.v * dt);
      // (the hollow is under the cat's middle: the back of a sitting cat, where its weight is)
      const sitBack = cat.anim ? cat.anim.sit * cat.rig.dims.bodyL * 0.25 * (cat.bodyScale || 1) : 0;
      r.x = cat.pos.x - Math.sin(cat.heading) * sitBack;
      r.z = cat.pos.z - Math.cos(cat.heading) * sitBack;
      if (r.goal === 0 && r.w < 0.002 && Math.abs(r.v) < 0.01) rests.delete(cat);
    }
    sheet.visible = sitW > 0.6;
    if (!sheet.visible) {
      F.ok = false;
      return;
    }
    frame();
    let p = 0;
    for (let j = 0; j <= rows; j++) {
      // rows 0..NV run hips -> knees; the last NW wrap down over the front of the knees
      const v = Math.min(1, j / NV);
      const wrap = j > NV ? (j - NV) / NW : 0;
      const th = wrap * Math.PI * 0.5;
      const cx = F.hx + (F.kx - F.hx) * v;
      const cy = F.hy + (F.ky - F.hy) * v;
      const cz = F.hz + (F.kz - F.hz) * v;
      const R = radAt(v);
      for (let i = 0; i <= NU; i++) {
        const u = (i / NU) * 2 - 1;
        const l = u * (F.half + R);
        const top = prof(l, R, F.half);
        // over the knee: the top swings forward and down round the knee's own curve
        const fwd = top * Math.sin(th);
        const up = top * Math.cos(th);
        let x = cx + F.rx * l + F.ax * fwd;
        let z = cz + F.rz * l + F.az * fwd;
        let y = cy + up;
        if (!wrap) y -= hollowAt(x, z);
        pos[p * 3] = x;
        pos[p * 3 + 1] = y;
        pos[p * 3 + 2] = z;
        // colour: the trouser blue, a touch darker in the crease between the thighs and down the sides
        const crease = Math.abs(l) < F.half ? 1 - 0.13 * (1 - Math.abs(l) / F.half) ** 2 : 1 - 0.1 * ((Math.abs(l) - F.half) / R) ** 2;
        col[p * 3] = TROUSER.r * crease;
        col[p * 3 + 1] = TROUSER.g * crease;
        col[p * 3 + 2] = TROUSER.b * crease;
        p++;
      }
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
    geo.computeVertexNormals();
    // (seen from below the sheet is never shown: the normals point up)
  };

  return { sheet, topAt, hollowAt, rest, update, rests, frame: F };
}

/** the seated upper body: belly, chest, shoulders, a rolled collar; faded in with sitW */
export function createUpperBody(pelvis) {
  const prof = [
    // (a thick roll neck rises well above the shoulders: the close shots cut it with the top of the frame, and nothing above it is ever seen)
    [0.255, -0.06], [0.285, 0.06], [0.29, 0.2], [0.3, 0.34], [0.315, 0.46], [0.312, 0.53], [0.29, 0.6], [0.245, 0.65], [0.2, 0.68], [0.17, 0.71], [0.162, 0.76], [0.158, 0.9], [0.15, 1.05], [0.0, 1.07],
  ];
  const geo = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 28);
  geo.scale(1.12, 1, 0.7);
  const pa = geo.getAttribute('position');
  const col = new Float32Array(pa.count * 3);
  for (let i = 0; i < pa.count; i++) {
    const y = pa.getY(i);
    // a rib at the hem, and the rolled collar a shade deeper
    const k = y < 0.0 ? 0.9 : y > 0.69 ? 0.88 : 1; // (the hem and the roll neck a shade deeper)
    col[i * 3] = JUMPER.r * k;
    col[i * 3 + 1] = JUMPER.g * k;
    col[i * 3 + 2] = JUMPER.b * k;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.visible = false;
  pelvis.add(mesh);
  const update = (on) => {
    const a = on;
    mesh.visible = a > 0.01;
    mat.opacity = a;
    const solid = a > 0.985;
    if (mat.transparent === solid) {
      mat.transparent = !solid;
      mat.depthWrite = solid;
      mat.needsUpdate = true;
    }
  };
  return { mesh, update };
}
