import * as THREE from 'three';
import { GeoBatch, lambert, unit, cyl, mulberry } from '../util/geo.js';
import { LAYOUT as L } from './layout.js';
import { geoOf, instancesOf, meshOf, ball, texOf, gridTex, occluder, rod, tri, quad, shaded, col } from './art.js';
import { Hens } from './hens.js';
import { Bees, Butterflies, Steam } from './ambient.js';

const A = L.allot;
const rng = mulberry(41);
const pick = (arr) => arr[Math.floor(rng() * arr.length)];
const R = (a, b) => a + rng() * (b - a);

// ---------------------------------------------------------------------------------------------------------------
// the ground: one painted texture for the whole allotment (grass, trodden-earth paths, soil beds, the hen run's bare earth)
// ---------------------------------------------------------------------------------------------------------------
function groundTexture() {
  const W = 1024;
  const H = 1792;
  const sx = W / 14;
  const sz = H / 24.4;
  const X = (x) => (x + 7) * sx;
  const Z = (z) => (z - 12) * sz;
  const r = mulberry(17);
  return texOf(W, H, (g) => {
    g.fillStyle = '#78b24f';
    g.fillRect(0, 0, W, H);
    // large soft colour drifts (lusher, drier, bluer): no tiling, no stripes
    const tints = ['rgba(60,140,70,', 'rgba(150,190,80,', 'rgba(215,200,110,', 'rgba(95,170,95,'];
    for (let i = 0; i < 80; i++) {
      const x = r() * W;
      const y = r() * H;
      const rad = 70 + r() * 150;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      const t = tints[Math.floor(r() * tints.length)];
      gr.addColorStop(0, t + (0.08 + r() * 0.08).toFixed(3) + ')');
      gr.addColorStop(1, t + '0)');
      g.fillStyle = gr;
      g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    const soft = (cx, cz, hw, hd, rgb, a0, steps = 6, grow = 0.06) => {
      // a rounded rectangle with a soft edge: nested translucent fills from the outside in
      for (let k = steps; k >= 0; k--) {
        const e = k * grow;
        const a = k === 0 ? 1 : a0 * (1 - k / (steps + 1));
        g.fillStyle = k === 0 ? rgb : rgb.replace('rgb', 'rgba').replace(')', `,${a.toFixed(2)})`);
        const x0 = X(cx - hw - e);
        const z0 = Z(cz - hd - e);
        const w = (hw + e) * 2 * sx;
        const h = (hd + e) * 2 * sz;
        const rr = Math.min(w, h) * 0.18;
        g.beginPath();
        g.roundRect(x0, z0, w, h, rr);
        g.fill();
      }
    };
    // soil beds (dark, with furrows)
    const bed = (cx, cz, hw, hd, rgb = 'rgb(88,64,44)') => {
      soft(cx, cz, hw, hd, rgb, 0.32, 5, 0.07);
    };
    for (const row of A.cabbageRows) bed(row.x, (row.z0 + row.z1) / 2, 0.62, (row.z1 - row.z0) / 2 + 0.55);
    for (const b of A.beans) {
      g.fillStyle = 'rgba(88,64,44,0.9)';
      g.beginPath();
      g.ellipse(X(b.x), Z(b.z), 1.05 * sx, 1.05 * sz, 0, 0, 6.3);
      g.fill();
    }
    bed(A.marrow.x, A.marrow.z, 1.5, 1.0, 'rgb(102,76,50)');
    bed(A.rhubarb[0].x + 0.4, 28.4, 1.4, 0.9);
    // paths: trodden earth with worn edges, a little lighter where feet land
    for (const p of A.paths) soft(p.x, p.z, p.hw, p.hd, 'rgb(168,146,112)', 0.5, 7, 0.07);
    // the cat-sized way in from the knothole
    soft(A.landing.x, 12.6, 0.7, 0.9, 'rgb(158,134,102)', 0.6, 5, 0.08);
    // the hen run: scratched bare earth
    const H0 = A.henRun;
    soft(H0.x, H0.z, H0.hw + 0.1, H0.hd + 0.1, 'rgb(168,134,92)', 0.5, 6, 0.08);
    // the herb bed and the compost bay
    bed(A.herb.x, A.herb.z, A.herb.hw, A.herb.hd, 'rgb(96,70,48)');
    bed(A.compost.x, A.compost.z, A.compost.hw + 0.4, A.compost.hd + 0.4, 'rgb(74,54,38)');
    bed(A.strawberry.x, A.strawberry.z, A.strawberry.hw, A.strawberry.hd, 'rgb(84,60,42)');
    // Bake the worn track, furrows and soft contact under the planting.
    // The ground map is shared by the view through the garden gate.
    const pool = (x,z,w,d,colour) => {
      g.save();
      g.translate(X(x),Z(z));
      g.scale(w*sx,d*sz);
      const wash = g.createRadialGradient(0,0,.22,0,0,1);
      wash.addColorStop(0,colour);
      wash.addColorStop(1,'transparent');
      g.fillStyle = wash;
      g.fillRect(-1,-1,2,2);
      g.restore();
    };
    for (const row of A.cabbageRows)
      for (let z=row.z0;z<=row.z1;z+=.49) pool(row.x,z,.56,.44,'#1b2226bc');
    for (const p of [...A.beans,A.shed,A.greenhouse,A.strawberry,A.tank,A.henHouse,A.beehive])
      pool(p.x,p.z,(p.hw||.6)*1.82,(p.hd||.6)*1.83,'#221e2494');
    for (let z=13;z<37;z+=1.3) {
      pool(1.8+.17*Math.sin(z),z,.96,1.86,'#f0c7895a');
      for (const s of [-1,1]) pool(s*6.94,z,1.57,2.16,'#143d3777');
    }
    // wear: footprints of pebbles, tufts of grass at the path edges, scratches in the hen run
    for (let i = 0; i < 700; i++) {
      const p = A.paths[Math.floor(r() * A.paths.length)];
      const x = X(p.x + (r() * 2 - 1) * p.hw);
      const z = Z(p.z + (r() * 2 - 1) * p.hd);
      g.fillStyle = r() < 0.5 ? 'rgba(220,200,160,0.5)' : 'rgba(120,92,62,0.35)';
      g.beginPath();
      g.ellipse(x, z, 1 + r() * 3, 1 + r() * 2, r() * 3, 0, 6.3);
      g.fill();
    }
    g.strokeStyle = 'rgba(120,90,60,0.3)';
    g.lineWidth = 1.5;
    for (let i = 0; i < 90; i++) {
      const x = X(H0.x + (r() * 2 - 1) * H0.hw);
      const z = Z(H0.z + (r() * 2 - 1) * H0.hd);
      g.beginPath();
      g.moveTo(x, z);
      g.lineTo(x + (r() - 0.5) * 22, z + (r() - 0.5) * 22);
      g.stroke();
    }
    // furrows in the cabbage and bean beds
    g.strokeStyle = 'rgba(55,38,26,0.35)';
    g.lineWidth = 2;
    for (const row of A.cabbageRows) {
      for (const dx of [-0.38, 0.38]) {
        g.beginPath();
        g.moveTo(X(row.x + dx), Z(row.z0 - 0.4));
        g.lineTo(X(row.x + dx), Z(row.z1 + 0.4));
        g.stroke();
      }
    }
  });
}

// ---------------------------------------------------------------------------------------------------------------
// small plants (instanced)
// ---------------------------------------------------------------------------------------------------------------
const RHUBARB_LEAF = new THREE.IcosahedronGeometry(1, 2);
const cabbageGeo = () =>
  geoOf((b) => {
    ball(b, 0xa9d96e, 0x3e7d3c, 0, 0.17, 0, 0.2, 0.17, 0.2, new THREE.IcosahedronGeometry(1, 2));
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.3;
      ball(b, 0x8cc65f, 0x2f6a38, Math.cos(a) * 0.17, 0.11, Math.sin(a) * 0.17, 0.15, 0.065, 0.11, unit.sphereTiny, [0, -a, 0.42]);
    }
  });

const strawberryGeo = () =>
  geoOf((b) => {
    for (let i = 0; i < 3; i++) {
      const a = i * 2.1;
      ball(b, 0x6fb752, 0x2f6a38, Math.cos(a) * 0.1, 0.07, Math.sin(a) * 0.1, 0.12, 0.05, 0.09, unit.sphereTiny, [0, -a, 0.2]);
    }
    for (let i = 0; i < 3; i++) {
      const a = i * 2.1 + 1;
      b.addFn(unit.sphereTiny, shaded(0xf04a4a, 0xb02a30), [Math.cos(a) * 0.15, 0.04, Math.sin(a) * 0.15], [0, 0, 0], [0.034, 0.04, 0.034]);
    }
  });

const catmintGeo = () =>
  geoOf((b) => {
    ball(b, 0xa9c4a8, 0x5c7f62, 0, 0.07, 0, 0.2, 0.08, 0.2, unit.sphereLo);
    ball(b, 0xb7d2b3, 0x62876a, 0.12, 0.09, 0.08, 0.14, 0.07, 0.14, unit.sphereTiny);
    ball(b, 0xb7d2b3, 0x62876a, -0.11, 0.09, -0.07, 0.15, 0.07, 0.13, unit.sphereTiny);
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4;
      const rr = 0.04 + (i % 4) * 0.045;
      const h = 0.1 + (i % 3) * 0.03;
      b.add(cyl(0.01, 0.014, h, 4), 0x8aa889, [Math.cos(a) * rr, h / 2 + 0.05, Math.sin(a) * rr]);
      b.add(unit.sphereTiny, 0xb89af0, [Math.cos(a) * rr, h + 0.07, Math.sin(a) * rr], [0, 0, 0], [0.036, 0.05, 0.036]);
    }
  });

/** the same catmint in October: gone brown, flopped, the flowers dried to seed heads (Autumn) */
const catmintBrownGeo = () =>
  geoOf((b) => {
    ball(b, 0x9a7a52, 0x5a4028, 0, 0.05, 0, 0.21, 0.055, 0.21, unit.sphereLo);
    ball(b, 0xa88a5e, 0x624630, 0.12, 0.07, 0.08, 0.14, 0.05, 0.14, unit.sphereTiny);
    ball(b, 0x8e6e48, 0x5a4028, -0.11, 0.065, -0.07, 0.15, 0.05, 0.13, unit.sphereTiny);
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4;
      const rr = 0.04 + (i % 4) * 0.045;
      const h = 0.08 + (i % 3) * 0.025;
      const lean = 0.35 + (i % 2) * 0.25;
      b.add(cyl(0.008, 0.012, h, 4), 0x7a6040, [Math.cos(a) * (rr + 0.02), h / 2 + 0.04, Math.sin(a) * (rr + 0.02)], [Math.sin(a) * lean, 0, -Math.cos(a) * lean]);
      b.add(unit.sphereTiny, 0x8a7458, [Math.cos(a) * (rr + 0.05), h + 0.04, Math.sin(a) * (rr + 0.05)], [0, 0, 0], [0.026, 0.034, 0.026]);
    }
  });

const sageGeo = () =>
  geoOf((b) => {
    ball(b, 0x9fbb9a, 0x55775a, 0, 0.13, 0, 0.2, 0.14, 0.2, unit.sphereLo);
    ball(b, 0xb0c8a8, 0x5d7f61, 0.1, 0.17, 0.05, 0.12, 0.1, 0.12, unit.sphereTiny);
  });
const mintGeo = () =>
  geoOf((b) => {
    ball(b, 0x8ed36a, 0x3f8a3d, 0, 0.1, 0, 0.17, 0.1, 0.17, unit.sphereLo);
    ball(b, 0x9be07a, 0x3f8a3d, -0.09, 0.12, 0.07, 0.1, 0.08, 0.1, unit.sphereTiny);
  });
const rosemaryGeo = () =>
  geoOf((b) => {
    for (let i = 0; i < 9; i++) {
      const a = i * 2.2;
      const h = 0.18 + (i % 3) * 0.06;
      rod(b, [0, 0, 0], [Math.cos(a) * 0.1, h, Math.sin(a) * 0.1], 0.02, 0x4b7a58, 4, 0.004);
      b.add(unit.sphereTiny, 0x5b8d68, [Math.cos(a) * 0.1, h * 0.92, Math.sin(a) * 0.1], [0, 0, 0], [0.05, h * 0.38, 0.05]);
    }
  });
const thymeGeo = () =>
  geoOf((b) => {
    ball(b, 0x82b062, 0x4b7a46, 0, 0.04, 0, 0.18, 0.05, 0.18, unit.sphereLo);
    for (let i = 0; i < 4; i++) b.add(unit.sphereTiny, 0xe8a5d8, [Math.cos(i * 1.7) * 0.09, 0.075, Math.sin(i * 1.7) * 0.09], [0, 0, 0], [0.03, 0.02, 0.03]);
  });
const chivesGeo = () =>
  geoOf((b) => {
    for (let i = 0; i < 9; i++) {
      const a = i * 2.3;
      rod(b, [Math.cos(a) * 0.04, 0, Math.sin(a) * 0.04], [Math.cos(a) * 0.08, 0.16, Math.sin(a) * 0.08], 0.012, 0x5da24a, 4, 0.004);
    }
    for (let i = 0; i < 3; i++) b.addFn(unit.sphereTiny, shaded(0xcf8ae8, 0xa96bd0), [Math.cos(i * 2.1) * 0.06, 0.19, Math.sin(i * 2.1) * 0.06], [0, 0, 0], [0.045, 0.045, 0.045]);
  });

const tomatoGeo = () =>
  geoOf((b) => {
    rod(b, [0, 0, 0], [0.02, 1.6, 0], 0.012, 0xc9b58a, 4);
    for (let i = 0; i < 7; i++) {
      const y = 0.25 + i * 0.2;
      const s = i % 2 ? 1 : -1;
      ball(b, 0x7ec25a, 0x3c7a3c, s * 0.14, y, 0.02 * s, 0.17, 0.05, 0.1, unit.sphereTiny, [0, 0, s * 0.2]);
    }
    for (const [y, c] of [[0.55, 0xe63a2e], [0.8, 0xf06a3a], [1.05, 0xf3c230], [0.4, 0xe63a2e]]) {
      b.addFn(unit.sphereTiny, shaded(c, 0x9c2820), [0.1 * (y > 0.7 ? -1 : 1), y, 0.06], [0, 0, 0], [0.055, 0.052, 0.055]);
    }
  });

// ---------------------------------------------------------------------------------------------------------------
export function buildAllotments(scene, game, portrait) {
  const root = new THREE.Group();
  root.name = 'allotments';
  root.visible = false;
  scene.add(root);
  const occluders = [];
  const updaters = [];
  const out = { root, occluders, hens: null, shed: null, tank: null, steam: null, gh: null, features: {} };
  const add = (o) => {
    root.add(o);
    return o;
  };

  // ---------- ground ----------
  const groundMat = new THREE.MeshLambertMaterial({ map: groundTexture(), polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(14, 24.4), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, 0, 24.2);
  ground.receiveShadow = true;
  add(ground);
  // Looking through the gateway from the lawn, keep the horizon and
  // landmarks when the detailed plots (including hens and bees) sleep.
  const far = out.distant = new THREE.Group();
  far.visible = false;
  far.name = 'decor';
  scene.add(far);
  far.add(ground.clone());
  far.add(distantPlots());

  // ---------- the cabbage plot: 39 in three rows, plus one rogue by the path ----------
  const cabbages = [];
  for (const row of A.cabbageRows) {
    for (let i = 0; i < 13; i++) {
      const z = row.z0 + (i / 12) * (row.z1 - row.z0);
      cabbages.push({ x: row.x + R(-0.07, 0.07), y: 0, z, yaw: R(0, 6.28), s: R(0.9, 1.12), sx: 1, sy: R(0.92, 1.1), sz: 1 });
    }
  }
  cabbages.push({ x: 0.45, y: 0, z: 15.4, yaw: 1, s: 1.05, sx: 1, sy: 1, sz: 1 });
  out.cabbages = cabbages.map((c) => ({ x: c.x, z: c.z }));
  add(instancesOf(cabbageGeo(), cabbages, { cast: false }));

  // ---------- the enormous marrow (and a small one it rolls onto), on straw ----------
  {
    const mat = lambert();
    const b = new GeoBatch();
    const M = A.marrow;
    const stripe = (x, y, z, c) => {
      const a = Math.atan2(y, z);
      const t = Math.max(0, Math.sin(a * 9));
      const ends = Math.abs(x);
      c.setHex(0x3c7d3b).lerp(new THREE.Color(0x9ccb7a), t * 0.55).lerp(new THREE.Color(0xd9d46a), Math.pow(ends, 6) * 0.5);
      c.multiplyScalar(0.72 + 0.28 * Math.max(0, Math.min(1, (y + 1) / 2)));
      return c;
    };
    b.addFn(new THREE.IcosahedronGeometry(1, 4), stripe, [M.x, 0.42, M.z], [0, M.rot, 0], [M.hl + 0.12, 0.42, 0.42]);
    const m2 = A.marrow2;
    b.addFn(new THREE.IcosahedronGeometry(1, 3), stripe, [m2.x, 0.2, m2.z], [0, m2.rot, 0], [m2.hl + 0.1, 0.2, 0.2]);
    // stem and a yellow flower at the near end
    const ex = Math.cos(M.rot);
    const ez = -Math.sin(M.rot);
    b.add(cyl(0.05, 0.07, 0.2, 6), 0x7a8a3e, [M.x - ex * (M.hl + 0.18), 0.5, M.z - ez * (M.hl + 0.18)], [0, M.rot, 1.2]);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * 6.28;
      b.addFn(unit.sphereLo, shaded(0xffd23a, 0xe09a1a), [M.x + ex * (M.hl + 0.22) + Math.cos(a) * 0.09, 0.42 + Math.sin(a) * 0.09, M.z + ez * (M.hl + 0.22)], [0, 0, 0], [0.07, 0.06, 0.04]);
    }
    // great round leaves, and a pad of straw under it
    for (const [dx, dz, s] of [[-0.2, -0.75, 0.55], [0.5, 0.75, 0.5], [-1.15, 0.5, 0.45]]) {
      ball(b, 0x7cc25a, 0x3a7a3a, M.x + dx, 0.14, M.z + dz, s, 0.06, s * 0.92, unit.sphereMid, [0.08, dx, 0.05]);
    }
    b.add(cyl(1, 1, 1, 10), 0xd9c27a, [M.x + 0.1, 0.012, M.z], [0, 0.3, 0], [1.25, 0.024, 0.85]);
    add(meshOf(b, mat, { name: 'marrow' }));
    occluders.push(occluder('marrow', [[M.x - 1.3, 0, M.z - 1.0, M.x + 1.3, 1.0, M.z + 1.0]], [mat]));
  }

  // ---------- bean wigwams ----------
  {
    const mat = lambert();
    const b = new GeoBatch();
    const boxes = [];
    for (const w of A.beans) {
      const apex = [w.x, 2.15, w.z];
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + w.x;
        const base = [w.x + Math.cos(a) * 0.55, 0, w.z + Math.sin(a) * 0.55];
        rod(b, base, apex, 0.02, 0xb59a62, 5);
        for (let k = 0; k < 5; k++) {
          const t = 0.12 + k * 0.17 + R(-0.04, 0.04);
          const px = base[0] + (apex[0] - base[0]) * t + R(-0.08, 0.08);
          const py = base[1] + (apex[1] - base[1]) * t;
          const pz = base[2] + (apex[2] - base[2]) * t + R(-0.08, 0.08);
          ball(b, pick([0x6cb050, 0x57a046, 0x7bbd58]), 0x2f6a38, px, py, pz, R(0.1, 0.16), 0.04, R(0.09, 0.14), unit.sphereTiny, [R(-0.6, 0.6), R(0, 3), R(-0.6, 0.6)]);
        }
        if (i % 2 === 0) {
          const t = R(0.3, 0.8);
          const px = base[0] + (apex[0] - base[0]) * t;
          const py = base[1] + (apex[1] - base[1]) * t;
          const pz = base[2] + (apex[2] - base[2]) * t;
          b.addFn(unit.sphereTiny, shaded(0xf0442e, 0xb02a20), [px, py, pz], [0, 0, 0], [0.04, 0.04, 0.03]);
          rod(b, [px, py - 0.02, pz], [px + 0.02, py - 0.24, pz], 0.011, 0x7fbf5c, 4, 0.005);
        }
      }
      b.add(unit.sphereLo, 0x8a6a42, apex, [0, 0, 0], [0.06, 0.05, 0.06]);
      boxes.push([w.x - 0.95, 0, w.z - 0.95, w.x + 0.95, 2.2, w.z + 0.95]);
    }
    const m = meshOf(b, mat, { name: 'beans' });
    add(m);
    occluders.push(occluder('beans', boxes, [mat]));
  }

  // ---------- rhubarb ----------
  {
    const mat = lambert();
    const b = new GeoBatch();
    const boxes = [];
    for (const r of A.rhubarb) {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * 6.28 + r.x;
        const rr = r.r * 0.55;
        const lx = r.x + Math.cos(a) * rr;
        const lz = r.z + Math.sin(a) * rr;
        const ly = 0.9 + (i % 3) * 0.08;
        rod(b, [r.x + Math.cos(a) * 0.05, 0, r.z + Math.sin(a) * 0.05], [lx, ly, lz], 0.035, 0xc23a50, 5, 0.024);
        b.addFn(
          RHUBARB_LEAF,
          (x, y, z, c) => c.setHex(0x3f8a42).lerp(new THREE.Color(0x8cc760), Math.max(0, y + 0.3) * 1.2).lerp(new THREE.Color(0x6b2a3a), Math.max(0, 0.35 - Math.hypot(x, z)) * 0.5),
          [lx, ly + 0.05, lz],
          [0.12 * Math.cos(a), a, 0.12 * Math.sin(a)],
          [0.46, 0.07, 0.42]
        );
      }
      boxes.push([r.x - r.r - 0.5, 0, r.z - r.r - 0.5, r.x + r.r + 0.5, 1.15, r.z + r.r + 0.5]);
    }
    add(meshOf(b, mat, { name: 'rhubarb' }));
    occluders.push(occluder('rhubarb', boxes, [mat]));
  }

  // ---------- strawberry bed under a net ----------
  {
    const S = A.strawberry;
    const b = new GeoBatch();
    const mat = lambert();
    const t = 0.07;
    const wood = 0xa9835a;
    b.box(S.hw * 2 + 0.1, 0.22, t, wood, [S.x, 0.11, S.z - S.hd]);
    b.box(S.hw * 2 + 0.1, 0.22, t, wood, [S.x, 0.11, S.z + S.hd]);
    b.box(t, 0.22, S.hd * 2, wood, [S.x - S.hw, 0.11, S.z]);
    b.box(t, 0.22, S.hd * 2, wood, [S.x + S.hw, 0.11, S.z]);
    b.box(S.hw * 2, 0.16, S.hd * 2, 0x5d4430, [S.x, 0.08, S.z]);
    const plants = [];
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) plants.push({ x: S.x - 0.65 + i * 0.43 + R(-0.05, 0.05), y: 0.16, z: S.z - 0.45 + j * 0.45 + R(-0.05, 0.05), yaw: R(0, 6), s: R(0.9, 1.2) });
    // hoops and the net over them
    for (const dx of [-0.8, -0.27, 0.27, 0.8]) {
      const arc = new THREE.TorusGeometry(S.hd * 0.98, 0.014, 4, 14, Math.PI);
      b.add(arc, 0xe9e5d6, [S.x + dx, 0.2, S.z], [0, Math.PI / 2, 0]);
    }
    add(meshOf(b, mat, { name: 'strawberry' }));
    add(instancesOf(strawberryGeo(), plants));
    const netTex = gridTex(8, 1.4, '#f4f0e0', 64);
    netTex.repeat.set(6, 4);
    netTex.wrapS = netTex.wrapT = THREE.RepeatWrapping;
    const net = new THREE.Mesh(new THREE.CylinderGeometry(S.hd * 1.02, S.hd * 1.02, S.hw * 2 + 0.12, 14, 1, true, -Math.PI / 2, Math.PI), new THREE.MeshLambertMaterial({ map: netTex, alphaTest: 0.4, side: THREE.DoubleSide, transparent: false, color: 0xffffff }));
    net.rotation.z = Math.PI / 2;
    net.position.set(S.x, 0.2, S.z);
    net.rotation.order = 'YXZ';
    net.rotation.set(0, 0, 0);
    // the cylinder's axis is y: lay it along x, the half-round up
    net.rotation.z = Math.PI / 2;
    net.rotation.x = 0;
    net.castShadow = false;
    add(net);
    out.features.net = net;
  }

  // ---------- the herb bed, and the catmint ----------
  {
    const H = A.herb;
    const b = new GeoBatch();
    const mat = lambert();
    // edging boards, flush with the ground (a cat walks through the bed: nothing to step over, nothing to sink into)
    const w = 0x9d7a52;
    b.box(H.hw * 2 + 0.1, 0.03, 0.08, w, [H.x, 0.016, H.z - H.hd]);
    b.box(H.hw * 2 + 0.1, 0.03, 0.08, w, [H.x, 0.016, H.z + H.hd]);
    b.box(0.08, 0.03, H.hd * 2, w, [H.x - H.hw, 0.016, H.z]);
    b.box(0.08, 0.03, H.hd * 2, w, [H.x + H.hw, 0.016, H.z]);
    add(meshOf(b, mat, { name: 'herbBed', cast: false }));
    const C = A.catmint;
    const mint = [];
    for (let i = 0; i < 11; i++) {
      const a = i * 2.4;
      const rr = Math.sqrt(i / 11) * C.r;
      mint.push({ x: C.x + Math.cos(a) * rr, y: 0.06, z: C.z + Math.sin(a) * rr * 1.05, yaw: R(0, 6), s: R(0.85, 1.15) });
    }
    // (ground cover a cat walks through, below its knees: like the grass tufts it is 'decor', never scenery that hides a cat)
    const cm = add(instancesOf(catmintGeo(), mint));
    cm.name = 'decor';
    out.catmintMesh = cm;
    const cb = add(instancesOf(catmintBrownGeo(), mint));
    cb.name = 'decor';
    cb.visible = false;
    out.catmintBrown = cb;
    const place = (geo, pts) => {
      const m = add(instancesOf(geo, pts.map(([x, z, s]) => ({ x: H.x + x, y: 0.06, z: H.z + z, yaw: R(0, 6), s }))));
      m.name = 'decor';
      return m;
    };
    place(sageGeo(), [[-0.55, -1.0, 1.1], [0.55, -0.95, 1.0], [-0.6, 0.95, 1.05]]);
    place(mintGeo(), [[0.6, 0.9, 1.2], [-0.2, 1.05, 1.0]]);
    place(rosemaryGeo(), [[0.75, 0.0, 1.0], [-0.78, 0.15, 0.9]]);
    place(thymeGeo(), [[0.4, -1.1, 1.0], [-0.1, -1.15, 1.1]]);
    place(chivesGeo(), [[0.1, 1.15, 1.0], [-0.85, -0.6, 0.9]]);
    out.features.catmint = { x: C.x, z: C.z };
  }

  // ---------- the greenhouse ----------
  buildGreenhouse(root, occluders, updaters, out);
  // ---------- compost heap ----------
  buildCompost(root, occluders, updaters, out);
  // ---------- hen run, hen house and hens ----------
  buildHens(root, occluders, updaters, out);
  // ---------- scarecrow ----------
  buildScarecrow(root, occluders, updaters, out);
  // ---------- water tank, deckchair, beehive ----------
  buildTank(root, occluders, updaters, out, portrait);
  buildDeckchair(root, occluders, out);
  buildHive(root, occluders, out);
  // ---------- the allotment shed ----------
  buildShed(root, occluders, updaters, out);
  // ---------- boundary, clutter, distant trees ----------
  buildEdges(root, out);

  // living specks
  const bees = new Bees(root, [
    { x: A.catmint.x, y: 0.35, z: A.catmint.z, r: 0.8 },
    { x: A.beehive.x, y: 0.7, z: A.beehive.z - 0.5, r: 0.7 },
    { x: A.beans[0].x, y: 1.0, z: A.beans[0].z, r: 0.9 },
    { x: A.beans[1].x, y: 1.1, z: A.beans[1].z, r: 0.9 },
    { x: A.herb.x + 0.5, y: 0.3, z: A.herb.z + 0.6, r: 0.6 },
  ], 14, 8);
  const flies = new Butterflies(root, { x0: -5.5, x1: 5.5, z0: 14, z1: 31 }, [0xffffff, 0xfff4b0, 0xf0f6ff], 3, 6);
  updaters.push((dt) => bees.update(dt), (dt) => flies.update(dt));
  out.bees = bees;
  out.butterflies = flies;

  out.update = (dt) => {
    if (!root.visible) return;
    for (const u of updaters) u(dt);
  };
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
function buildGreenhouse(root, occluders, updaters, out) {
  const G = A.greenhouse;
  const D = A.ghDoor;
  const frameMat = lambert();
  const frontMat = lambert(); // the front wall (door jambs, header, the two open doors): its own fade, so a cat inside is seen through it
  const b = new GeoBatch();
  const fb = new GeoBatch();
  const x0 = G.x - G.hw;
  const x1 = G.x + G.hw;
  const z0 = G.z - G.hd;
  const z1 = G.z + G.hd;
  const eave = 1.4;
  const ridge = G.h;
  const frame = 0xe8efe4;
  const trim = 0xcfdccf;
  const post = (x, z, h0, h1) => b.box(0.07, h1 - h0, 0.07, frame, [x, (h0 + h1) / 2, z]);
  // low brick plinth round three sides and either side of the doors
  const brick = 0xc4745a;
  const plinth = (cx, cz, hw, hd, into = b) => into.add(new THREE.BoxGeometry(hw * 2, 0.26, hd * 2), brick, [cx, 0.13, cz]);
  plinth(G.x, z1, G.hw + 0.04, 0.06);
  plinth(x0, G.z, 0.06, G.hd + 0.04);
  plinth(x1, G.z, 0.06, G.hd + 0.04);
  plinth((x0 + D.x - D.hw) / 2, z0, (D.x - D.hw - x0) / 2 + 0.03, 0.06, fb);
  plinth((x1 + D.x + D.hw) / 2, z0, (x1 - D.x - D.hw) / 2 + 0.03, 0.06, fb);
  // posts: corners, door jambs, and every ~1.1 along the long (east/west) sides
  const zs = [z0, z0 + (z1 - z0) / 3, z0 + (2 * (z1 - z0)) / 3, z1];
  for (const x of [x0, x1]) for (const z of zs) post(x, z, 0.25, eave);
  for (const x of [D.x - D.hw, D.x + D.hw]) fb.box(0.07, 1.7, 0.07, frame, [x, 1.1, z0]);
  for (const x of [G.x - 1.1, G.x + 1.1, G.x]) post(x, z1, 0.25, x === G.x ? ridge : eave + (ridge - eave) * (1 - Math.abs(x - G.x) / G.hw));
  // eave plates and ridge
  b.box(0.07, 0.07, z1 - z0 + 0.07, frame, [x0, eave, G.z]);
  b.box(0.07, 0.07, z1 - z0 + 0.07, frame, [x1, eave, G.z]);
  b.box(0.08, 0.08, z1 - z0 + 0.1, frame, [G.x, ridge, G.z]);
  // rafters at each station
  for (const z of zs) {
    rod(b, [x0, eave, z], [G.x, ridge, z], 0.032, frame, 4);
    rod(b, [x1, eave, z], [G.x, ridge, z], 0.032, frame, 4);
  }
  // gable ends: a header over the doors, then the triangle's bars
  fb.box(D.hw * 2 + 0.14, 0.07, 0.07, frame, [D.x, 1.95, z0]);
  for (const zz of [z0, z1]) {
    rod(b, [x0, eave, zz], [G.x, ridge, zz], 0.032, frame, 4);
    rod(b, [x1, eave, zz], [G.x, ridge, zz], 0.032, frame, 4);
    b.box(G.hw * 2, 0.05, 0.05, trim, [G.x, eave, zz]);
  }
  // glazing bars on the roof and walls
  for (const s of [-1, 1]) {
    const ex = s < 0 ? x0 : x1;
    for (const t of [0.5]) rod(b, [ex + (G.x - ex) * t, eave + (ridge - eave) * t, z0], [ex + (G.x - ex) * t, eave + (ridge - eave) * t, z1], 0.022, trim, 4);
  }
  for (const x of [x0, x1]) rod(b, [x, 0.85, z0], [x, 0.85, z1], 0.02, trim, 4);
  // the two doors, thrown open and swung back against the south wall (glazed frames seen edge-on and from the front)
  const leaf = (hx, dir) => {
    const w = D.hw; // each leaf is half the doorway
    const ang = 1.75; // angle from closed
    const cx = hx + dir * Math.cos(ang) * w * 0.5 * -1;
    const dx = Math.cos(ang) * w;
    const dz = -Math.sin(ang) * w;
    // from the hinge point out to the leaf's free edge
    const ex = hx + dir * dx * -1;
    const ez = z0 + dz;
    const lb = (a, c, r = 0.03) => rod(fb, a, c, r, frame, 4);
    lb([hx, 0.26, z0], [ex, 0.26, ez]);
    lb([hx, 1.9, z0], [ex, 1.9, ez]);
    lb([hx, 0.26, z0], [hx, 1.9, z0]);
    lb([ex, 0.26, ez], [ex, 1.9, ez]);
    lb([(hx + ex) / 2, 0.26, (z0 + ez) / 2], [(hx + ex) / 2, 1.9, (z0 + ez) / 2], 0.02);
    return { ex, ez };
  };
  leaf(D.x - D.hw, -1);
  leaf(D.x + D.hw, 1);
  const frameMesh = meshOf(b, frameMat, { name: 'greenhouse' });
  root.add(frameMesh);
  root.add(meshOf(fb, frontMat, { name: 'greenhouse' }));

  // glass: one transparent merged mesh (never fades: a cat is always seen through it)
  const gb = new GeoBatch();
  const gcol = 0xcfeee6;
  const panel = (p, q, r, s) => quad(gb, p, q, r, s, gcol);
  // east/west walls (glass above the plinth), north gable wall, roof, south gable (with the open doorway)
  for (const x of [x0, x1]) panel([x, 0.26, z0], [x, 0.26, z1], [x, eave, z1], [x, eave, z0]);
  panel([x0, 0.26, z1], [x1, 0.26, z1], [x1, eave, z1], [x0, eave, z1]);
  tri(gb, [x0, eave, z1], [x1, eave, z1], [G.x, ridge, z1], gcol);
  quad(gb, [x0, eave, z0], [x0, eave, z1], [G.x, ridge, z1], [G.x, ridge, z0], gcol);
  quad(gb, [x1, eave, z1], [x1, eave, z0], [G.x, ridge, z0], [G.x, ridge, z1], gcol);
  tri(gb, [x0, eave, z0], [G.x, ridge, z0], [x1, eave, z0], gcol);
  panel([x0, 0.26, z0], [D.x - D.hw, 0.26, z0], [D.x - D.hw, eave, z0], [x0, eave, z0]);
  panel([D.x + D.hw, 0.26, z0], [x1, 0.26, z0], [x1, eave, z0], [D.x + D.hw, eave, z0]);
  const glassMat = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false, emissive: 0x335a50, emissiveIntensity: 0.3 });
  const glass = new THREE.Mesh(gb.geometry(), glassMat);
  glass.renderOrder = 2;
  root.add(glass);
  out.ghGlass = glass; // (Winter: frost on the inside)

  // the floor: pale paving slabs
  const floorTex = texOf(256, 256, (g) => {
    g.fillStyle = '#cfc7b4';
    g.fillRect(0, 0, 256, 256);
    g.strokeStyle = '#a79e8b';
    g.lineWidth = 3;
    for (let i = 0; i <= 256; i += 85.3) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i, 256);
      g.stroke();
      g.beginPath();
      g.moveTo(0, i);
      g.lineTo(256, i);
      g.stroke();
    }
    const r = mulberry(9);
    for (let i = 0; i < 160; i++) {
      g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(80,70,50,0.10)';
      g.fillRect(r() * 256, r() * 256, 2 + r() * 8, 2 + r() * 6);
    }
  }, { repeat: [G.hw * 2 / 0.9, G.hd * 2 / 0.9] });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(G.hw * 2, G.hd * 2), new THREE.MeshLambertMaterial({ map: floorTex, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(G.x, 0.012, G.z);
  floor.receiveShadow = true;
  root.add(floor);
  // a doormat of worn slabs spilling out
  const sill = new THREE.Mesh(new THREE.PlaneGeometry(D.hw * 2, 0.8), new THREE.MeshLambertMaterial({ map: floorTex, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
  sill.rotation.x = -Math.PI / 2;
  sill.position.set(D.x, 0.012, z0 - 0.4);
  sill.receiveShadow = true;
  root.add(sill);

  // inside: the seed-tray bench along the north wall, the pot shelf on the west wall, tomatoes on the east wall
  const ib = new GeoBatch();
  const imat = lambert();
  const wood = 0xb88f5e;
  const bz = z1 - 0.42;
  ib.rbox(2.4, 0.07, 0.62, wood, [G.x + 0.2, 0.72, bz], undefined, undefined, 0.02);
  for (const dx of [-1.05, 1.05]) for (const dz of [-0.24, 0.24]) ib.box(0.07, 0.72, 0.07, 0x8a6a42, [G.x + 0.2 + dx, 0.36, bz + dz]);
  // seed trays on the bench and one on the floor in the sun
  const tray = (x, y, z, rot = 0, low = false) => {
    const k = low ? 0.5 : 1; // (the one on the floor is a shallow propagator tray: a cat can lie in it)
    ib.box(0.62, 0.07 * k, 0.4, 0x5b4a3a, [x, y + 0.035 * k, z], [0, rot, 0]);
    ib.box(0.56, 0.02, 0.34, 0x4a3426, [x, y + 0.07 * k, z], [0, rot, 0]);
    for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) {
      const lx = (i - 2.5) * 0.09;
      const lz = (j - 1) * 0.1;
      const cx = x + Math.cos(rot) * lx + Math.sin(rot) * lz;
      const cz = z - Math.sin(rot) * lx + Math.cos(rot) * lz;
      ib.addFn(unit.sphereTiny, shaded(0x8ad06a, 0x3f8a3d), [cx, y + (low ? 0.07 : 0.1), cz], [0, 0, 0], [0.032, low ? 0.03 : 0.05, 0.032]);
    }
  };
  tray(G.x - 0.7, 0.76, bz, 0.05);
  tray(G.x + 0.1, 0.76, bz, -0.04);
  tray(G.x + 0.9, 0.76, bz, 0.02);
  tray(G.x - 0.2, 0.01, G.z - 0.15, 0.1, true); // the one in full sun
  out.features.seedTray = { x: G.x - 0.2, z: G.z - 0.15 };
  // the shelf (west wall): two planks on brackets
  for (const y of [1.05, 0.55]) {
    ib.box(0.34, 0.05, G.hd * 1.5, wood, [x0 + 0.22, y, G.z - 0.1]);
    for (const dz of [-0.9, 0, 0.9]) ib.box(0.04, 0.2, 0.04, 0x8a6a42, [x0 + 0.1, y - 0.1, G.z - 0.1 + dz]);
  }
  // grow-bags and tomato plants on the east wall
  for (const z of [G.z - 0.9, G.z - 0.15, G.z + 0.6]) {
    ib.rbox(0.5, 0.14, 0.7, 0x35383a, [x1 - 0.38, 0.07, z], undefined, undefined, 0.04);
  }
  // a watering can on the floor
  ib.add(cyl(0.12, 0.13, 0.22, 10), 0x4f86c6, [G.x + 1.2, 0.12, z0 + 0.7]);
  ib.rbox(0.05, 0.04, 0.34, 0x4f86c6, [G.x + 1.2, 0.2, z0 + 0.88], [0.5, 0, 0], undefined, 0.01);
  const interior = meshOf(ib, imat, { name: 'greenhouse' });
  root.add(interior);
  const tomatoes = [];
  for (const z of [G.z - 0.9, G.z - 0.15, G.z + 0.6]) for (const dz of [-0.14, 0.14]) tomatoes.push({ x: x1 - 0.38, y: 0.14, z: z + dz, yaw: R(0, 6), s: R(0.85, 1.05) });
  const tm = instancesOf(tomatoGeo(), tomatoes, { cast: false, mat: imat });
  root.add(tm);
  // the pots on the shelf: separate small meshes (the dominoes tip over, one at a time)
  const potMat = lambert();
  const potGeo = geoOf((p) => {
    p.add(cyl(0.085, 0.062, 0.14, 10), 0xc9714a, [0, 0.07, 0]);
    p.add(cyl(0.098, 0.098, 0.035, 10), 0xb9633f, [0, 0.155, 0]);
    p.add(cyl(0.075, 0.075, 0.01, 10), 0x4a3426, [0, 0.168, 0]);
  });
  const pots = [];
  for (let i = 0; i < 7; i++) {
    const m = new THREE.Mesh(potGeo, potMat);
    m.castShadow = true;
    m.receiveShadow = true;
    const home = { x: x0 + 0.24, y: 1.075, z: G.z - 0.1 - 0.7 + i * 0.235 };
    m.position.set(home.x, home.y, home.z);
    root.add(m);
    pots.push({ mesh: m, home, fallen: false });
  }
  // lower shelf: stacked pots
  const stack = new GeoBatch();
  for (let i = 0; i < 4; i++) {
    stack.add(cyl(0.1, 0.07, 0.14, 10), 0xc9714a, [x0 + 0.22, 0.63 + (i % 2) * 0.12, G.z - 0.7 + i * 0.4], [0, 0, 0], [1, 1, 1]);
  }
  root.add(meshOf(stack, potMat, { name: 'greenhouse' }));
  out.gh = { pots, group: frameMesh, floor, seedTray: out.features.seedTray };
  // (the frame, the interior and the tomato plants fade together if something hides a cat)
  // roof and the three other walls as separate boxes (so a cat standing inside, below the eaves, is not "inside" them: the frame
  // ghosts when it is in the way)
  occluders.push(
    occluder('greenhouse', [
      [x0 - 0.2, 1.45, z0 - 0.15, x1 + 0.2, ridge + 0.3, z1 + 0.15],
      [x1 - 0.15, 0, z0 - 0.15, x1 + 0.2, 1.5, z1 + 0.15],
      [x0 - 0.2, 0, z0 - 0.15, x0 + 0.15, 1.5, z1 + 0.15],
      [x0 - 0.2, 0, z1 - 0.15, x1 + 0.2, 1.5, z1 + 0.15],
    ], [frameMat, imat])
  );
  // (a strip along the front, doors and all, that does not contain a cat standing inside)
  occluders.push(occluder('greenhouseFront', [[D.x - D.hw - 1.4, 0, z0 - 1.3, D.x + D.hw + 1.4, 2.2, z0 + 0.45]], [frontMat]));
}

// ---------------------------------------------------------------------------------------------------------------
function buildCompost(root, occluders, updaters, out) {
  const C = A.compost;
  const mat = lambert();
  const b = new GeoBatch();
  const plank = 0x9b7a50;
  const dark = 0x84653f;
  const slats = (x, z, hw, hd, along) => {
    for (let i = 0; i < 5; i++) {
      const y = 0.12 + i * 0.2;
      if (along === 'x') b.rbox(hw * 2, 0.17, 0.06, i % 2 ? plank : dark, [x, y, z], undefined, undefined, 0.012);
      else b.rbox(0.06, 0.17, hd * 2, i % 2 ? plank : dark, [x, y, z], undefined, undefined, 0.012);
    }
  };
  slats(C.x, C.z + C.hd, C.hw, 0.03, 'x'); // back
  slats(C.x - C.hw, C.z, 0.03, C.hd, 'z'); // sides
  slats(C.x + C.hw, C.z, 0.03, C.hd, 'z');
  for (const dx of [-1, 1]) for (const dz of [-1, 1]) b.box(0.09, 1.06, 0.09, 0x6d5239, [C.x + dx * C.hw, 0.53, C.z + dz * C.hd]);
  // the heap: lumpy, dark, with the odd bright thing in it
  const lumps = [[0, 0.5, 0, 0.78, 0.5, 0.85], [-0.35, 0.62, 0.15, 0.4, 0.34, 0.4], [0.3, 0.7, -0.1, 0.38, 0.3, 0.36], [0.05, 0.86, 0.15, 0.34, 0.2, 0.32], [-0.4, 0.4, -0.4, 0.34, 0.26, 0.3], [0.45, 0.42, 0.4, 0.3, 0.24, 0.3]];
  for (const [dx, y, dz, sx, sy, sz] of lumps) ball(b, pick([0x5a4030, 0x4a3426, 0x6a4a34]), 0x2e2018, C.x + dx, y, C.z + dz, sx, sy, sz, unit.sphereMid);
  for (let i = 0; i < 16; i++) {
    const a = R(0, 6.28);
    const rr = R(0.1, 0.65);
    const c = pick([0x7aa33a, 0x8fb84a, 0xd9722b, 0xf3efe0, 0xc04030, 0xb9a24a]);
    b.add(unit.sphereLo, c, [C.x + Math.cos(a) * rr, 0.62 + (1 - rr) * 0.34 + R(-0.05, 0.05), C.z + Math.sin(a) * rr * 0.9], [R(0, 3), R(0, 3), 0], [R(0.04, 0.09), 0.025, R(0.03, 0.07)]);
  }
  out.features.compostTop = { x: C.x, y: 0.95, z: C.z };
  root.add(meshOf(b, mat, { name: 'compost' }));
  occluders.push(occluder('compost', [[C.x - C.hw - 0.2, 0, C.z - C.hd - 0.2, C.x + C.hw + 0.2, 1.1, C.z + C.hd + 0.2]], [mat]));
  const steam = new Steam(root, C.x, 0.9, C.z, { count: 16, spread: 0.45, rise: 1.5, size: 1.0 });
  steam.level = 0.5;
  updaters.push((dt) => steam.update(dt));
  out.steam = steam;
}

// ---------------------------------------------------------------------------------------------------------------
function buildHens(root, occluders, updaters, out) {
  const H = A.henRun;
  const b = new GeoBatch();
  const mat = lambert();
  const post = 0x8d6c46;
  const x0 = H.x - H.hw;
  const x1 = H.x + H.hw;
  const z0 = H.z - H.hd;
  const z1 = H.z + H.hd;
  const p = (x, z) => b.box(0.08, 1.15, 0.08, post, [x, 0.575, z]);
  for (let x = x0; x <= x1 + 0.01; x += 1.0) {
    p(x, z0);
    p(x, z1);
  }
  for (let z = z0; z <= z1 + 0.01; z += 1.07) {
    p(x0, z);
    p(x1, z);
  }
  for (const [cx, cz, hw, hd] of [[H.x, z0, H.hw, 0.04], [H.x, z1, H.hw, 0.04], [x0, H.z, 0.04, H.hd], [x1, H.z, 0.04, H.hd]]) {
    b.box(hw * 2, 0.06, hd * 2, post, [cx, 1.13, cz]);
    b.box(hw * 2, 0.05, hd * 2, post, [cx, 0.06, cz]);
  }
  // a little gate in the south side (closed), with a latch
  const gx = H.x - 0.9;
  b.box(0.9, 0.07, 0.06, 0xc7a46a, [gx, 0.95, z0]);
  b.box(0.9, 0.07, 0.06, 0xc7a46a, [gx, 0.25, z0]);
  rod(b, [gx - 0.43, 0.25, z0], [gx + 0.43, 0.95, z0], 0.03, 0xc7a46a, 4);
  b.box(0.07, 0.85, 0.06, 0xc7a46a, [gx - 0.43, 0.6, z0]);
  b.box(0.07, 0.85, 0.06, 0xc7a46a, [gx + 0.43, 0.6, z0]);
  // the hen house: on stilts, a pitched roof, a pop-hole and ramp
  const HH = A.henHouse;
  const wall = 0xe9dcc0;
  b.rbox(HH.hw * 2, 0.78, HH.hd * 2, wall, [HH.x, 0.35 + 0.39, HH.z], undefined, undefined, 0.03);
  for (const dx of [-1, 1]) for (const dz of [-1, 1]) b.box(0.08, 0.36, 0.08, 0x8d6c46, [HH.x + dx * (HH.hw - 0.08), 0.18, HH.z + dz * (HH.hd - 0.08)]);
  const ry = 1.13;
  const ro = 0.16;
  for (const s of [-1, 1]) b.rbox(HH.hw + ro + 0.04, 0.05, HH.hd * 2 + 0.3, 0xb2433a, [HH.x + (s * (HH.hw + ro)) / 2, ry + 0.02 - 0.09, HH.z], [0, 0, -s * 0.38], undefined, 0.012);
  b.box(0.1, 0.07, HH.hd * 2 + 0.34, 0x8a2f2a, [HH.x, ry + 0.17, HH.z]);
  b.add(unit.sphere, 0x2a2220, [HH.x - 0.2, 0.68, HH.z - HH.hd - 0.005], [0, 0, 0], [0.17, 0.2, 0.03]); // pop-hole
  rod(b, [HH.x - 0.2, 0.36, HH.z - HH.hd - 0.02], [HH.x - 0.2, 0.0, HH.z - HH.hd - 0.62], 0.1, 0xb48c5c, 4);
  for (let i = 1; i < 5; i++) b.box(0.2, 0.02, 0.025, 0x7a5a3a, [HH.x - 0.2, 0.36 - i * 0.07, HH.z - HH.hd - 0.02 - i * 0.12]);
  b.rbox(0.42, 0.1, 0.5, 0xc96a3e, [HH.x + HH.hw + 0.12, 0.52, HH.z], [0, 0, -0.12], undefined, 0.02); // nest-box lid
  b.rbox(0.3, 0.3, 0.02, 0x9bc9d9, [HH.x + 0.3, 0.6, HH.z - HH.hd - 0.01], undefined, undefined, 0.01); // a window
  // a feeder and a drinker
  b.add(cyl(0.1, 0.12, 0.34, 8), 0xc9c4b2, [H.x + 1.2, 0.17, H.z - 0.2]);
  b.add(cyl(0.16, 0.16, 0.03, 8), 0xc9c4b2, [H.x + 1.2, 0.015, H.z - 0.2]);
  b.add(cyl(0.2, 0.18, 0.12, 10), 0x4f86c6, [H.x - 0.6, 0.06, H.z - 0.4]);
  root.add(meshOf(b, mat, { name: 'henRun' }));
  // the wire
  const wire = gridTex(10, 1.4, '#e6e1d0', 64);
  wire.wrapS = wire.wrapT = THREE.RepeatWrapping;
  const wireMat = new THREE.MeshLambertMaterial({ map: wire, alphaTest: 0.45, side: THREE.DoubleSide, color: 0xffffff });
  const panel = (cx, cz, w, rotY) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 1.05), wireMat.clone());
    m.material.map = wire.clone();
    m.material.map.needsUpdate = true;
    m.material.map.repeat.set(w / 0.26, 4);
    m.material.map.wrapS = m.material.map.wrapT = THREE.RepeatWrapping;
    m.position.set(cx, 0.6, cz);
    m.rotation.y = rotY;
    root.add(m);
  };
  panel(H.x, z0, H.hw * 2, 0);
  panel(H.x, z1, H.hw * 2, 0);
  panel(x0, H.z, H.hd * 2, Math.PI / 2);
  panel(x1, H.z, H.hd * 2, Math.PI / 2);
  occluders.push(occluder('henHouse', [[HH.x - HH.hw - 0.4, 0, HH.z - HH.hd - 0.8, HH.x + HH.hw + 0.4, 1.4, HH.z + HH.hd + 0.3]], [mat]));
  const hens = new Hens(root, { x0: x0 + 0.35, x1: x1 - 0.35, z0: z0 + 0.45, z1: z1 - 0.35 }, { x0: HH.x - HH.hw, x1: HH.x + HH.hw + 0.3, z0: HH.z - HH.hd - 0.7, z1: HH.z + HH.hd }, 5, 4);
  out.hens = hens;
  updaters.push((dt) => hens.update(dt));
  out.features.henHouseTop = { x: HH.x, y: 1.1, z: HH.z };
}

// ---------------------------------------------------------------------------------------------------------------
function buildScarecrow(root, occluders, updaters, out) {
  const S = A.scarecrow;
  const mat = lambert();
  const b = new GeoBatch();
  const wood = 0x8a6a42;
  rod(b, [S.x, 0, S.z], [S.x, 2.2, S.z], 0.05, wood, 6);
  rod(b, [S.x - 0.9, 1.55, S.z], [S.x + 0.9, 1.55, S.z], 0.04, wood, 6);
  // the jumper: stripes round a stuffed body, sleeves along the crossbar
  const stripes = (cols, len) => (x, y, z, c) => c.setHex(cols[Math.floor(((y + 1) / 2) * len * 3) % cols.length]);
  const cols = [0xc94f4a, 0xf1e3c6, 0xe0a93a, 0xf1e3c6];
  b.addFn(unit.sphereMid, stripes(cols, 3), [S.x, 1.3, S.z], [0, 0, 0], [0.3, 0.46, 0.22]);
  for (const s of [-1, 1]) {
    b.addFn(unit.sphereMid, (x, y, z, c) => c.setHex(cols[Math.floor(((x + 1) / 2) * 7) % cols.length]), [S.x + s * 0.5, 1.5, S.z], [0, 0, 0], [0.38, 0.12, 0.12]);
    // straw sticking out of the cuffs
    for (let i = 0; i < 6; i++) rod(b, [S.x + s * 0.84, 1.5, S.z], [S.x + s * (0.98 + R(0, 0.1)), 1.5 + R(-0.14, 0.1), S.z + R(-0.08, 0.08)], 0.012, 0xe3c767, 4, 0.004);
  }
  // hem straw and two baggy legs
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * 6.28;
    rod(b, [S.x + Math.cos(a) * 0.2, 0.9, S.z + Math.sin(a) * 0.14], [S.x + Math.cos(a) * 0.26, 0.74 + R(0, 0.1), S.z + Math.sin(a) * 0.18], 0.013, 0xe3c767, 4, 0.004);
  }
  for (const s of [-1, 1]) {
    ball(b, 0x4a6c9b, 0x34507a, S.x + s * 0.11, 0.55, S.z, 0.12, 0.38, 0.12, unit.sphereMid);
  }
  // the sack head, a stitched face, a battered straw hat
  b.addFn(unit.sphereMid, shaded(0xe3cd9a, 0xc3a876), [S.x, 1.92, S.z], [0, 0, 0], [0.2, 0.22, 0.2]);
  for (const s of [-1, 1]) b.add(unit.sphereLo, 0x2a2018, [S.x + s * 0.07, 1.96, S.z - 0.185], [0, 0, 0], [0.028, 0.034, 0.012]);
  b.add(unit.cone4, 0xc98a52, [S.x, 1.9, S.z - 0.2], [-Math.PI / 2, Math.PI / 4, 0], [0.03, 0.05, 0.03]);
  for (let i = -3; i <= 3; i++) b.add(unit.sphereLo, 0x2a2018, [S.x + i * 0.028, 1.82 - Math.abs(i) * -0.004 - 0.02 + Math.pow(i / 3, 2) * -0.02, S.z - 0.183], [0, 0, 0], [0.01, 0.01, 0.008]);
  // the hat (a brim and a crown, tipped a little, a red band)
  const hat = new THREE.Group();
  hat.position.set(S.x, 2.1, S.z);
  hat.rotation.set(0.08, 0, -0.14);
  out.features.scarecrowHat = hat;
  const hb = new GeoBatch();
  hb.add(cyl(0.44, 0.44, 0.035, 14), 0xe0c46a, [0, 0, 0]);
  hb.add(cyl(0.23, 0.27, 0.22, 12), 0xe9d078, [0, 0.12, 0]);
  hb.add(cyl(0.28, 0.28, 0.05, 12), 0xb8433a, [0, 0.05, 0]);
  hb.add(unit.sphereLo, 0xe9d078, [0, 0.22, 0], [0, 0, 0], [0.23, 0.08, 0.23]);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * 6.28;
    rod(hb, [Math.cos(a) * 0.42, 0.0, Math.sin(a) * 0.42], [Math.cos(a) * 0.5, -0.04, Math.sin(a) * 0.5], 0.012, 0xe0c46a, 4, 0.004);
  }
  const hatMesh = meshOf(hb, mat, { name: 'scarecrow' });
  hat.add(hatMesh);
  root.add(hat);
  root.add(meshOf(b, mat, { name: 'scarecrow' }));
  occluders.push(occluder('scarecrow', [[S.x - 1.1, 0, S.z - 0.6, S.x + 1.1, 2.5, S.z + 0.6]], [mat]));
}

// ---------------------------------------------------------------------------------------------------------------
function buildTank(root, occluders, updaters, out, portrait) {
  const T = A.tank;
  const mat = lambert();
  const b = new GeoBatch();
  const metal = 0x9fb3bd;
  // sleepers underneath, the tank, ribs, rim, a tap
  for (const dz of [-0.35, 0.35]) b.box(1.6, 0.14, 0.18, 0x7a5d3c, [T.x, 0.07, T.z + dz]);
  const shellGeo = new THREE.CylinderGeometry(T.r, T.r * 0.98, T.h - 0.14, 20, 1, true);
  b.add(shellGeo, metal, [T.x, 0.14 + (T.h - 0.14) / 2, T.z]);
  b.add(new THREE.CylinderGeometry(T.r * 0.96, T.r * 0.96, 0.03, 20), 0x6d8089, [T.x, 0.15, T.z]);
  for (const y of [0.4, 0.7]) b.add(new THREE.TorusGeometry(T.r + 0.005, 0.022, 5, 24), 0x8aa0ab, [T.x, y, T.z], [Math.PI / 2, 0, 0]);
  b.add(new THREE.TorusGeometry(T.r, 0.04, 6, 24), 0x7b929d, [T.x, T.h, T.z], [Math.PI / 2, 0, 0]);
  // inside wall darker (looking down into it)
  b.add(new THREE.CylinderGeometry(T.r - 0.02, T.r - 0.02, T.h - 0.2, 20, 1, true), 0x5f7580, [T.x, 0.14 + (T.h - 0.2) / 2 + 0.03, T.z]);
  b.add(cyl(0.03, 0.03, 0.2, 6), 0x7a6a3a, [T.x - T.r - 0.07, 0.3, T.z], [0, 0, Math.PI / 2]);
  b.add(unit.sphereLo, 0x3e8fc9, [T.x - T.r - 0.17, 0.3, T.z], [0, 0, 0], [0.04, 0.04, 0.04]);
  root.add(meshOf(b, mat, { name: 'tank' }));
  occluders.push(occluder('tank', [[T.x - T.r - 0.3, 0, T.z - T.r - 0.3, T.x + T.r + 0.3, T.h + 0.1, T.z + T.r + 0.3]], [mat]));
  // the water, and a reflection face that appears when something looks in
  const wy = T.h - 0.1;
  const water = new THREE.Mesh(new THREE.CircleGeometry(T.r - 0.04, 24), new THREE.MeshBasicMaterial({ color: 0x6fb7d4, transparent: true, opacity: 0.94, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  water.rotation.x = -Math.PI / 2;
  water.position.set(T.x, wy, T.z);
  root.add(water);
  const tank = { wobble: 0, ripT: 1, target: 0, y: wy };
  const face = tank.face = portrait(.68, tank);
  face.position.set(T.x, wy + 0.01, T.z);
  face.renderOrder = 3;
  root.add(face);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 24), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(T.x, wy + 0.02, T.z);
  ring.renderOrder = 4;
  ring.visible = false;
  root.add(ring);
  tank.showFace = (on) => (tank.target = on ? 0.85 : 0);
  tank.ripple = () => {
    tank.ripT = 0;
    tank.wobble = 1.1;
  };
  updaters.push((dt) => {
    face.material.opacity += (tank.target - face.material.opacity) * Math.min(1, dt * 6);
    face.visible = face.material.opacity > 0.01;
    tank.wobble = Math.max(0, tank.wobble - dt * 0.9);
    if (tank.ripT < 1) {
      tank.ripT += dt / 1.1;
      ring.visible = tank.ripT < 1;
      ring.scale.setScalar(0.06 + tank.ripT * 0.4);
      ring.material.opacity = (1 - tank.ripT) * 0.7;
    }
  });
  out.tank = tank;
}

function buildDeckchair(root, occluders, out) {
  const D = A.deckchair;
  const g = new THREE.Group();
  g.position.set(D.x, 0, D.z);
  g.rotation.y = 0.5;
  const b = new GeoBatch();
  const wood = 0xc49a62;
  // frame: two A-shaped sides, cross bars, the canvas sling in blue and white stripes
  for (const s of [-1, 1]) {
    rod(b, [s * 0.36, 0.0, -0.45], [s * 0.36, 0.78, 0.2], 0.03, wood, 5);
    rod(b, [s * 0.36, 0.0, 0.5], [s * 0.36, 0.5, -0.3], 0.03, wood, 5);
    rod(b, [s * 0.36, 0.78, 0.2], [s * 0.36, 0.56, 0.55], 0.03, wood, 5);
    rod(b, [s * 0.36, 0.32, -0.05], [s * 0.36, 0.55, 0.14], 0.025, wood, 5);
    ball(b, 0xd8b078, 0xb08a58, s * 0.36, 0.7, -0.14, 0.05, 0.05, 0.12, unit.sphereLo); // an armrest knob
  }
  rod(b, [-0.36, 0.78, 0.2], [0.36, 0.78, 0.2], 0.025, wood, 5);
  rod(b, [-0.36, 0.0, -0.45], [0.36, 0.0, -0.45], 0.025, wood, 5);
  // the sling: strips from the top bar down to the front bar
  const pts = [[0.78, 0.2], [0.58, -0.02], [0.36, -0.2], [0.34, -0.45]];
  for (let i = 0; i < 12; i++) {
    const t0 = i / 12;
    const t1 = (i + 1) / 12;
    const f = (t) => {
      const k = t * (pts.length - 1);
      const j = Math.min(pts.length - 2, Math.floor(k));
      const u = k - j;
      return [pts[j][0] + (pts[j + 1][0] - pts[j][0]) * u, pts[j][1] + (pts[j + 1][1] - pts[j][1]) * u];
    };
    const a = f(t0);
    const c = f(t1);
    const colr = i % 2 ? 0xf6f1e3 : 0x4f86c6;
    quad(b, [-0.34, a[0], a[1]], [0.34, a[0], a[1]], [0.34, c[0], c[1]], [-0.34, c[0], c[1]], colr);
    quad(b, [-0.34, a[0], a[1]], [-0.34, c[0], c[1]], [0.34, c[0], c[1]], [0.34, a[0], a[1]], colr);
  }
  const mat = lambert();
  const m = meshOf(b, mat, { name: 'deckchair' });
  g.add(m);
  root.add(g);
  occluders.push(occluder('deckchair', [[D.x - 0.7, 0, D.z - 0.75, D.x + 0.7, 1.0, D.z + 0.75]], [mat]));
  out.features.deckchair = g;
}

function buildHive(root, occluders, out) {
  const Hv = A.beehive;
  const b = new GeoBatch();
  const mat = lambert();
  for (const dx of [-0.3, 0.3]) for (const dz of [-0.3, 0.3]) b.box(0.07, 0.3, 0.07, 0x8a6a42, [Hv.x + dx, 0.15, Hv.z + dz]);
  b.rbox(0.9, 0.06, 0.9, 0xa07c52, [Hv.x, 0.32, Hv.z], undefined, undefined, 0.01);
  for (let i = 0; i < 3; i++) b.rbox(0.8, 0.2, 0.8, i === 1 ? 0xf6f2e6 : 0xfffdf4, [Hv.x, 0.45 + i * 0.21, Hv.z], [0, i * 0.03, 0], undefined, 0.03);
  b.rbox(0.9, 0.08, 0.9, 0xcfd6dc, [Hv.x, 1.1, Hv.z], undefined, undefined, 0.02);
  b.rbox(0.62, 0.1, 0.62, 0xb8c1c9, [Hv.x, 1.17, Hv.z], undefined, undefined, 0.02);
  b.rbox(0.5, 0.05, 0.32, 0xcfb384, [Hv.x, 0.38, Hv.z - 0.5], [-0.12, 0, 0], undefined, 0.01); // landing board
  b.box(0.4, 0.035, 0.03, 0x2a2018, [Hv.x, 0.43, Hv.z - 0.405]); // the entrance slot
  // lavender round the base
  for (let i = 0; i < 9; i++) {
    const a = R(0, 6.28);
    const rr = R(0.7, 1.2);
    const lx = Hv.x + Math.cos(a) * rr;
    const lz = Hv.z + Math.sin(a) * rr;
    ball(b, 0x7fa86a, 0x3f6a42, lx, 0.1, lz, 0.14, 0.1, 0.14, unit.sphereTiny);
    for (let k = 0; k < 3; k++) b.addFn(unit.sphereTiny, shaded(0xb48bf0, 0x8a66d0), [lx + Math.cos(k * 1.6) * 0.06, 0.24 + (k % 2) * 0.05, lz + Math.sin(k * 1.6) * 0.06], [0, 0, 0], [0.025, 0.06, 0.025]);
  }
  root.add(meshOf(b, mat, { name: 'beehive' }));
  occluders.push(occluder('beehive', [[Hv.x - 0.6, 0, Hv.z - 0.6, Hv.x + 0.6, 1.3, Hv.z + 0.6]], [mat]));
}

// ---------------------------------------------------------------------------------------------------------------
function buildShed(root, occluders, updaters, out) {
  const S = A.shed;
  const D = A.shedDoor;
  const mat = lambert();
  const b = new GeoBatch();
  const x0 = S.x - S.hw;
  const x1 = S.x + S.hw;
  const z0 = S.z - S.hd;
  const z1 = S.z + S.hd;
  const timber = 0xa87c4e;
  const timber2 = 0x9a6f45;
  const h = S.h;
  const dl = D.x - D.hw;
  const dr = D.x + D.hw;
  const boards = (cx, cz, w, d, y0, y1, axis) => {
    // vertical boards: alternating tones, each a thin box (they read as planking)
    const n = Math.max(1, Math.round((axis === 'x' ? w : d) / 0.2));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const px = axis === 'x' ? cx - w / 2 + t * w : cx;
      const pz = axis === 'x' ? cz : cz - d / 2 + t * d;
      b.box(axis === 'x' ? w / n - 0.012 : 0.05, y1 - y0, axis === 'x' ? 0.05 : d / n - 0.012, i % 2 ? timber : timber2, [px, (y0 + y1) / 2, pz]);
    }
  };
  // south (front) wall: boards either side of the door, a header, and a window beside it
  boards((x0 + dl) / 2, z0, dl - x0, 0.05, 0.1, h, 'x');
  boards((dr + x1) / 2, z0, x1 - dr, 0.05, 0.1, 1.0, 'x');
  boards((dr + x1) / 2, z0, x1 - dr, 0.05, 1.6, h, 'x');
  boards(D.x, z0, D.hw * 2, 0.05, 1.8, h, 'x');
  // window frame (east of the door): the glass is added below
  const wx = (dr + x1) / 2;
  b.box(x1 - dr, 0.05, 0.07, 0xefe6cf, [wx, 1.0, z0 - 0.01]);
  b.box(x1 - dr, 0.05, 0.07, 0xefe6cf, [wx, 1.6, z0 - 0.01]);
  b.box(0.05, 0.6, 0.07, 0xefe6cf, [dr + 0.02, 1.3, z0 - 0.01]);
  b.box(0.05, 0.6, 0.07, 0xefe6cf, [x1 - 0.02, 1.3, z0 - 0.01]);
  // east, west, north walls
  boards(x1, S.z, 0.05, S.hd * 2, 0.1, h, 'z');
  boards(x0, S.z, 0.05, S.hd * 2, 0.1, h, 'z');
  boards(S.x, z1, S.hw * 2, 0.05, 0.1, h + 0.2, 'x');
  // base rail, corner posts
  b.box(S.hw * 2 + 0.1, 0.12, S.hd * 2 + 0.1, 0x6d5239, [S.x, 0.06, S.z]);
  for (const x of [x0, x1]) for (const z of [z0, z1]) b.box(0.1, h + 0.1, 0.1, 0x7a5a38, [x, (h + 0.1) / 2, z]);
  // jamb and a step stone
  for (const x of [dl, dr]) b.box(0.07, 1.78, 0.09, 0xefe6cf, [x, 0.99, z0 - 0.01]);
  b.rbox(1.3, 0.1, 0.5, 0xb7ad98, [D.x, 0.05, z0 - 0.38], undefined, undefined, 0.03);
  // the pent roof: a sheet of corrugated tin, higher at the back (north), overhanging at the front
  const roofTilt = -.1;
  const rl = S.hd * 2 + 0.5;
  b.box(S.hw * 2 + 0.34, 0.06, rl, 0x8d9aa5, [S.x, h + .164, S.z - 0.02], [roofTilt, 0, 0]);
  for (let i = 0; i < 14; i++) {
    const x = x0 - 0.12 + (i / 13) * (S.hw * 2 + 0.24);
    b.box(0.045, 0.045, rl, 0xa6b3bd, [x, h + .205, S.z - 0.02], [roofTilt, 0, 0]);
  }
  // Follow the roof pitch so there is no daylight between tin and walls.
  b.box(S.hw*2+.36,.13,.075,0x543c31,[S.x,h+.037,z0-.265]);
  for (const x of [x0,x1]) b.box(.07,.213,2*1.03,0x755238,[x,h+.008,S.z],[-.1,0,0]);
  b.box(S.hw*2+.1,.067,.083,0xc08253,[S.x,h-.01,z0-.041]);
  b.box(x1-dr,.059,.18,0xebc68d,[wx,.957,z0-.06]);
  b.box(.031,.55,.04,0xf3dab1,[wx,1.3,z0-.039]);
  b.box(x1-dr,.036,.04,0xf3dab1,[wx,1.3,z0-.041]);
  for (let j=0;j<5;j++) {
    const x=x0+.14+j*.51;
    b.add(unit.sphereTiny,0xbe915c,[x,h+.034,z0-.306],undefined,[.018,.018,.01]);
  }
  // the interior: floor boards, a back shelf, things on it
  b.box(S.hw * 2 - 0.1, 0.06, S.hd * 2 - 0.1, 0xc4a06c, [S.x, 0.1, S.z]);
  b.box(S.hw * 2 - 0.12, 1.9, 0.04, 0x7c5a3a, [S.x, 1.05, z1 - 0.08]); // dark inner back wall
  b.box(0.04, 1.9, S.hd * 2 - 0.12, 0x84613f, [x0 + 0.08, 1.05, S.z]);
  b.box(0.04, 1.9, S.hd * 2 - 0.12, 0x84613f, [x1 - 0.08, 1.05, S.z]);
  // the shelf the sun gets in the afternoon: a deep plank on brackets under the window side, with a folded blanket on it
  const sx = x1 - 0.82;
  b.rbox(1.3, 0.06, 0.42, 0xd2ab74, [sx, 1.0, z1 - 0.32], undefined, undefined, 0.012);
  for (const dx of [-0.5, 0.5]) rod(b, [sx + dx, 1.0, z1 - 0.12], [sx + dx, 0.72, z1 - 0.28], 0.025, 0x7a5a38, 4);
  ball(b, 0xd9a05a, 0xa8743a, sx - 0.2, 1.08, z1 - 0.32, 0.38, 0.07, 0.17, unit.sphereMid); // the old blanket
  ball(b, 0xe3b574, 0xb8843f, sx - 0.2, 1.11, z1 - 0.32, 0.3, 0.05, 0.12, unit.sphereMid);
  // a second shelf on the west side with pots, twine, a tin, seed packets
  b.rbox(1.0, 0.05, 0.3, 0xb48c58, [x0 + 0.65, 1.35, z1 - 0.26], undefined, undefined, 0.01);
  for (let i = 0; i < 4; i++) b.add(cyl(0.07 - i * 0.004, 0.05, 0.12, 8), 0xc9714a, [x0 + 0.38 + i * 0.12, 1.44, z1 - 0.26]);
  b.add(cyl(0.08, 0.08, 0.1, 10), 0xd8d2c0, [x0 + 0.95, 1.42, z1 - 0.24]); // a tin
  ball(b, 0xd9b36a, 0xa07c40, x0 + 1.1, 1.43, z1 - 0.26, 0.06, 0.06, 0.06, unit.sphereLo); // a ball of twine
  b.rbox(0.4, 0.3, 0.3, 0x9b7a4c, [x0 + 0.5, 0.25, z1 - 0.35], undefined, undefined, 0.02); // a crate
  rod(b, [x0 + 0.25, 0.1, z1 - 0.2], [x0 + 0.38, 1.75, z1 - 0.2], 0.022, 0x8a6a42, 5); // a hoe leaning in the corner
  b.box(0.2, 0.04, 0.03, 0x7c8890, [x0 + 0.4, 1.76, z1 - 0.2]);
  // a wheelbarrow-less corner: bags
  ball(b, 0xc9b88a, 0x988460, x1 - 0.45, 0.28, z1 - 0.5, 0.2, 0.2, 0.17, unit.sphereMid);
  const body = meshOf(b, mat, { name: 'allotShed' });
  root.add(body);
  // the window glass
  const gl = new THREE.Mesh(new THREE.PlaneGeometry(x1 - dr - 0.06, 0.55), new THREE.MeshLambertMaterial({ color: 0xcfeaf2, transparent: true, opacity: 0.28, depthWrite: false, emissive: 0x335a66, emissiveIntensity: 0.4 }));
  gl.position.set(wx, 1.3, z0 - 0.015);
  gl.renderOrder = 2;
  root.add(gl);
  // the door: a hinged leaf (hinge on the west jamb), ledged and braced, with a keeper for the latch
  const door = new THREE.Group();
  door.position.set(dl, 0, z0 - 0.04);
  const db = new GeoBatch();
  const dw = D.hw * 2 - 0.02;
  for (let i = 0; i < 5; i++) db.box(dw / 5 - 0.01, 1.7, 0.045, i % 2 ? 0x2f7469 : 0x2a6a60, [0.01 + (i + 0.5) * (dw / 5), 0.97, 0]);
  db.box(dw, 0.1, 0.03, 0x1f5a52, [dw / 2, 0.42, -0.035]);
  db.box(dw, 0.1, 0.03, 0x1f5a52, [dw / 2, 1.5, -0.035]);
  rod(db, [0.04, 0.42, -0.04], [dw - 0.04, 1.5, -0.04], 0.03, 0x1f5a52, 4);
  db.add(unit.sphereLo, 0xe6c15a, [dw - 0.12, 0.95, -0.06], [0, 0, 0], [0.04, 0.04, 0.04]);
  db.box(0.06, 0.12, 0.05, 0x2f343c, [dw - 0.02, 1.05, -0.06]); // the keeper on the door's free edge
  db.box(0.12, 0.05, 0.05, 0x2f343c, [0.1, 1.45, -0.05]); // hinge straps
  db.box(0.12, 0.05, 0.05, 0x2f343c, [0.1, 0.45, -0.05]);
  const doorMesh = meshOf(db, mat, { name: 'allotShed' });
  door.add(doorMesh);
  root.add(door);
  // the drop-latch: a wooden bar on a pivot on the east jamb, hanging down when idle and lying across the keeper when dropped
  const latch = new THREE.Group();
  latch.position.set(dr + 0.1, 1.05, z0 - 0.06);
  const lb = new GeoBatch();
  lb.rbox(0.34, 0.045, 0.04, 0x6d4a2c, [-0.17, 0, 0], undefined, undefined, 0.008);
  lb.add(unit.sphereLo, 0x2f343c, [0, 0, 0], [0, 0, 0], [0.035, 0.035, 0.035]);
  lb.box(0.04, 0.05, 0.05, 0x6d4a2c, [-0.33, 0.03, 0]);
  latch.add(meshOf(lb, mat, { name: 'allotShed' }));
  root.add(latch);
  const shed = {
    door, latch, doorOpen: 1.55, doorTarget: 1.55, latchAngle: 1.2, latchTarget: 1.2, x: S.x, z: S.z, front: z0, hinge: { x: dl, z: z0 - 0.04 },
    /** open the door to `a` radians (0 shut .. ~1.6 wide); the latch lifts out of the way when it opens */
    setDoor(a, ease = true) {
      shed.doorTarget = a;
      if (!ease) shed.doorOpen = a;
    },
    /** the latch: true = dropped across the keeper (the door is held shut), false = up and clear */
    setLatch(dropped, ease = true) {
      shed.latchTarget = dropped ? 0 : 1.2;
      if (!ease) shed.latchAngle = shed.latchTarget;
    },
  };
  door.rotation.y = shed.doorOpen;
  latch.rotation.z = shed.latchAngle;
  updaters.push((dt) => {
    const k = 1 - Math.exp(-dt * 7);
    shed.doorOpen += (shed.doorTarget - shed.doorOpen) * k;
    shed.latchAngle += (shed.latchTarget - shed.latchAngle) * Math.min(1, dt * 12);
    door.rotation.y = shed.doorOpen;
    latch.rotation.z = shed.latchAngle;
  });
  out.shed = shed;
  occluders.push(occluder('allotShed', [[x0 - 0.3, 0, z0 - 0.5, x1 + 0.3, h + 0.6, z1 + 0.3]], [mat]));
}

// ---------------------------------------------------------------------------------------------------------------
function distantPlots() {
  const b = new GeoBatch();
  const g = A.greenhouse, s = A.shed;
  const leaf = new THREE.IcosahedronGeometry(1,0);
  for (const row of A.cabbageRows)
    for(let z=row.z0; z<=row.z1; z+=.52)
      b.add(leaf,0x75a657,[row.x,.22,z],undefined,[.4,.32,.38]);
  for (const {x,z} of A.beans) {
    for (const n of [-1,1]) b.box(.044,2.11,.044,0xc7925a,[x+n*.22,.99,z],[0,0,n*.25]);
    for (let j=0;j<7;j++) b.add(leaf,0x6a9b56,[x+.19*Math.sin(j*3),.3+j*.22,z],undefined,[.29,.22,.29]);
  }
  b.box(2*g.hw,g.h,2*g.hd,0x80a8ad,[g.x,g.h/2,g.z]);
  for(const i of [-1,1]) {
    b.box(2.59,.072,2*g.hd+.2,0xb0c8bc,[g.x+i*g.hw/2,g.h+.47,g.z],[0,0,-i*.42]);
    b.box(2.39,.96,.04,0x88aaa9,[g.x+i*g.hw/2,g.h+.16,g.z-g.hd+.04],[0,0,-i*.36]);
  }
  for (let j=-3;j<=3;j++) b.box(.06,g.h,.05,0xe0e2bd,[g.x+j*.71,g.h/2,g.z-g.hd-.02]);
  b.box(g.hw*2,.1,.1,0xe0e2bd,[g.x,g.h,g.z-g.hd-.02]);
  b.box(2*s.hw,s.h,2*s.hd,0xa47c50,[s.x,s.h/2,s.z]);
  b.box(2*s.hw+.34,.08,2*s.hd+.5,0x738291,[s.x,s.h+.164,s.z],[-.1,0,0]);
  for (let j=0;j<24;j++) {
    const x = j%2 ? -8.48 : 8.48;
    b.add(unit.sphereLo,0x53835a,[x,.84,13+j],undefined,[1.49,1.14,1.43]);
  }
  const mesh = meshOf(b,lambert(),{name:'decor',cast:false});
  return mesh;
}

function buildEdges(root, out) {
  const mat = lambert();
  const b = new GeoBatch();
  const wood = 0xb9976a;
  // low post-and-rail fences down both sides, and across the end under the hedge
  for (const x of [-6.95, 6.95]) {
    for (let z = 12.4; z <= 35.9; z += 2.0) b.box(0.12, 1.0, 0.12, wood, [x, 0.5, z]);
    for (const y of [0.45, 0.85]) b.box(0.06, 0.08, 23.7, 0xc7a97c, [x, y, 24.15]);
  }
  root.add(meshOf(b, mat, { name: 'allotEdge', cast: true }));
  // hedges: big soft clumps along the end and beyond the side fences (instanced icospheres)
  const hedgeGeo = (detail) => geoOf((g) => g.addFn(new THREE.IcosahedronGeometry(1, detail), shaded(0x6fb455, 0x2f6a38, -0.6, 1), [0, 0, 0], [0, 0, 0], [1, 0.85, 1]));
  const back = [];
  const sides = [];
  for (let x = -9; x <= 9; x += 1.5) back.push({ x, y: 0.7, z: 37 + R(0, 0.6), s: R(1.1, 1.6), yaw: R(0, 6), color: pick([0xffffff, 0xe6f2d8, 0xd4ecc6]) });
  for (let x = -8.2; x <= 8.2; x += 2.0) back.push({ x, y: 1.6, z: 39 + R(0, 1.4), s: R(1.6, 2.2), yaw: R(0, 6), color: pick([0xffffff, 0xd4ecc6]) });
  for (const sx of [-1, 1]) for (let z = 13; z <= 37; z += 1.6) sides.push({ x: sx * (8.3 + R(0, 0.8)), y: 0.8, z, s: R(1.0, 1.5), yaw: R(0, 6), color: pick([0xffffff, 0xe6f2d8]) });
  root.add(instancesOf(hedgeGeo(2), back, { cast: false }));
  root.add(instancesOf(hedgeGeo(1), sides, { cast: false }));
  // a few far trees to close the horizon (round crowns on trunks)
  const tb = new GeoBatch();
  for (const [x, z, s] of [[-10, 42, 1.2], [4, 44, 1.5], [12, 40, 1.0], [-3, 46, 1.4]]) {
    tb.add(cyl(0.3 * s, 0.4 * s, 4 * s, 6), 0x7b5a3e, [x, 2 * s, z]);
    tb.add(new THREE.IcosahedronGeometry(1, 2), pick([0x6aa84f, 0x5f9d48, 0x7bb85a]), [x, 5.2 * s, z], [0, 0, 0], [2.4 * s, 2.0 * s, 2.4 * s]);
  }
  root.add(meshOf(tb, mat, { name: 'allotTrees', cast: false }));
  // little signs and clutter: a plot sign, two buckets, a hoe against the end of the cabbage plot
  const cb = new GeoBatch();
  for (const [x, z, c] of [[-1.2, 12.9, 0xf0e2b8], [3.2, 20.1, 0xb8d8ea]]) {
    cb.box(0.05, 0.6, 0.05, 0x7a5a38, [x, 0.3, z]);
    cb.rbox(0.42, 0.26, 0.04, c, [x, 0.68, z], undefined, undefined, 0.01);
  }
  cb.add(cyl(0.2, 0.16, 0.32, 10), 0x9aa6ad, [0.2, 0.16, 20.0]);
  cb.add(new THREE.TorusGeometry(0.19, 0.012, 4, 14), 0x8a959c, [0.2, 0.32, 20.0], [Math.PI / 2, 0, 0]);
  cb.add(cyl(0.18, 0.15, 0.3, 10), 0xc9714a, [3.0, 0.15, 30.9]);
  rod(cb, [-6.4, 0, 20.0], [-6.2, 1.2, 19.8], 0.025, 0x8a6a42, 5);
  cb.box(0.22, 0.04, 0.03, 0x7c8890, [-6.18, 1.22, 19.8]);
  root.add(meshOf(cb, mat, { name: 'allotClutter', cast: true }));
}
