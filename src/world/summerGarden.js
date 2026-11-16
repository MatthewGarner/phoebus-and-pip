import * as THREE from 'three';
import { GeoBatch, lambert, unit, cyl, mulberry } from '../util/geo.js';
import { LAYOUT as L } from './layout.js';
import { geoOf, instancesOf, meshOf, ball, texOf, shaded, rod, quad, occluder } from './art.js';
import { Bees, Butterflies } from './ambient.js';
import { buildPearTree } from './pearTree.js';
import { buildEveningProps } from './eveningProps.js';

const S = L.summer;
const rng = mulberry(77);
const pick = (arr) => arr[Math.floor(rng() * arr.length)];
const R = (a, b) => a + rng() * (b - a);

/** deep green lawn with a few dry, strawy patches and soft drifts of colour (a swap for Spring's lawn texture) */
export function summerLawnTexture() {
  const W = 512;
  const H = 896;
  const X = (x) => ((x + 7) / 14) * W;
  const Z = (z) => ((z + 12) / 24) * H;
  const r = mulberry(23);
  return texOf(W, H, (g) => {
    g.fillStyle = '#5da23f';
    g.fillRect(0, 0, W, H);
    const tints = ['rgba(40,120,60,', 'rgba(120,175,60,', 'rgba(70,150,70,', 'rgba(160,190,70,'];
    for (let i = 0; i < 50; i++) {
      const x = r() * W;
      const y = r() * H;
      const rad = 80 + r() * 160;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      const t = tints[Math.floor(r() * tints.length)];
      gr.addColorStop(0, t + (0.1 + r() * 0.1).toFixed(3) + ')');
      gr.addColorStop(0.6, t + '0.03)');
      gr.addColorStop(1, t + '0)');
      g.fillStyle = gr;
      g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    // dry patches: ragged overlapping blobs of straw colour, softest at the edge
    for (const [px, pz, rr] of [[3.3, -0.4, 1.5], [-1.2, 3.2, 1.2], [2.0, 8.4, 1.7], [-5.0, 9.0, 1.1], [5.2, 3.6, 0.9], [-0.6, -7.8, 1.0]]) {
      for (let k = 0; k < 9; k++) {
        const a = r() * 6.28;
        const d = r() * rr * 0.7;
        const rad = (0.4 + r() * 0.6) * rr * (W / 14);
        const gr = g.createRadialGradient(X(px + Math.cos(a) * d), Z(pz + Math.sin(a) * d), 0, X(px + Math.cos(a) * d), Z(pz + Math.sin(a) * d), rad);
        gr.addColorStop(0, 'rgba(206,190,104,0.55)');
        gr.addColorStop(0.65, 'rgba(190,184,96,0.22)');
        gr.addColorStop(1, 'rgba(190,184,96,0)');
        g.fillStyle = gr;
        g.fillRect(X(px + Math.cos(a) * d) - rad, Z(pz + Math.sin(a) * d) - rad, rad * 2, rad * 2);
      }
    }
    // a worn track from the door
    g.strokeStyle = 'rgba(190,176,110,0.16)';
    g.lineCap = 'round';
    g.lineWidth = 34;
    g.beginPath();
    g.moveTo(X(0.2), Z(-10.6));
    g.quadraticCurveTo(X(1.2), Z(-6), X(0.6), Z(-1.5));
    g.stroke();
  });
}

// ---------------------------------------------------------------------------------------------------------------
const lupinGeo = () =>
  geoOf((b) => {
    ball(b, 0x6fb352, 0x2f6a38, 0, 0.1, 0, 0.17, 0.1, 0.17, unit.sphereLo);
    for (let i = 0; i < 4; i++) ball(b, 0x7cc05a, 0x32703a, Math.cos(i * 1.6) * 0.1, 0.22, Math.sin(i * 1.6) * 0.1, 0.05, 0.16, 0.05, unit.sphereTiny, [Math.sin(i) * 0.4, 0, Math.cos(i * 1.6) * 0.5]);
    rod(b, [0, 0.1, 0], [0, 0.95, 0], 0.016, 0x5a9a48, 4);
    const tones = [0x8a7bf0, 0x6a8cf0, 0xd882e8, 0xf29ac8];
    for (let i = 0; i < 9; i++) {
      const t = i / 8;
      const y = 0.45 + t * 0.55;
      const r = 0.07 * (1 - t * 0.8) + 0.02;
      for (let k = 0; k < 2; k++) b.addFn(unit.sphereTiny, shaded(tones[(i + k) % 4], 0x6a5ad0, -1, 1), [Math.cos(k * 2.1 + i) * r, y, Math.sin(k * 2.1 + i) * r], [0, 0, 0], [0.04 * (1 - t * 0.5), 0.05, 0.04 * (1 - t * 0.5)]);
    }
  });

const foxgloveGeo = () =>
  geoOf((b) => {
    ball(b, 0x6aaa4f, 0x2f6a38, 0, 0.08, 0, 0.22, 0.08, 0.2, unit.sphereLo);
    ball(b, 0x78b858, 0x2f6a38, 0.05, 0.14, 0.05, 0.14, 0.08, 0.12, unit.sphereTiny);
    rod(b, [0, 0.1, 0], [0.04, 1.3, 0], 0.02, 0x5a9a48, 4, 0.01);
    for (let i = 0; i < 9; i++) {
      const t = i / 8;
      const y = 0.5 + t * 0.75;
      const s = 0.062 * (1 - t * 0.55);
      const a = i * 2.4;
      const c = i % 3 === 0 ? 0xd96ab0 : 0xc860a8;
      b.addFn(unit.sphereTiny, shaded(c, 0xf3d6ee, -1, 0.6), [0.04 * t + Math.cos(a) * 0.05, y, Math.sin(a) * 0.05], [0.6 * Math.sin(a), 0, 0.5 * Math.cos(a)], [s, s * 1.35, s]);
    }
  });

const marigoldGeo = () =>
  geoOf((b) => {
    ball(b, 0x7cc05a, 0x2f6a38, 0, 0.12, 0, 0.17, 0.12, 0.17, unit.sphereLo);
    for (const [dx, dy, dz, c] of [[0.0, 0.3, 0.0, 0xf5a21a], [0.1, 0.24, 0.07, 0xffc83a], [-0.09, 0.22, -0.05, 0xf08a14], [0.04, 0.2, -0.1, 0xffb52a]]) {
      b.addFn(unit.sphereTiny, shaded(c, 0xc6700a, -1, 1), [dx, dy, dz], [0, 0, 0], [0.065, 0.05, 0.065]);
    }
  });

// ---------------------------------------------------------------------------------------------------------------
export function buildSummerGarden(scene, world) {
  const root = new THREE.Group();
  root.name = 'summerGarden';
  root.visible = false;
  scene.add(root);
  const occluders = [];
  const updaters = [];
  const out = { root, occluders, features: {} };

  // ---- the pear tree in full leaf, small green pears, and real branches (world/pearTree.js) ----
  const tree = buildPearTree(root);
  out.crown = tree.crown;
  out.tree = tree;
  updaters.push((dt) => tree.update(dt));

  // ---- the summer bed: lupins, foxgloves and marigolds ----
  const Bd = S.bed;
  const lup = [];
  const fox = [];
  const mar = [];
  for (let i = 0; i < 12; i++) lup.push({ x: R(Bd.x0 + 0.2, Bd.x1 - 0.2), y: 0.14, z: Bd.z0 + 0.4 + (i / 11) * (Bd.z1 - Bd.z0 - 0.8) + R(-0.2, 0.2), yaw: rng() * 6, s: R(0.9, 1.25), color: pick([0xffffff, 0xf2e8ff, 0xffe4f0, 0xe6ecff]) });
  for (let i = 0; i < 9; i++) fox.push({ x: R(Bd.x0 + 0.15, Bd.x1 - 0.15), y: 0.14, z: Bd.z0 + 0.6 + (i / 8) * (Bd.z1 - Bd.z0 - 1.2) + R(-0.3, 0.3), yaw: rng() * 6, s: R(0.9, 1.2) });
  for (let i = 0; i < 18; i++) mar.push({ x: R(Bd.x0 + 0.25, Bd.x1 - 0.18), y: 0.14, z: Bd.z0 + 0.3 + (i / 17) * (Bd.z1 - Bd.z0 - 0.6) + R(-0.2, 0.2), yaw: rng() * 6, s: R(0.85, 1.2) });
  const bedMat = lambert();
  const flowers = [instancesOf(lupinGeo(), lup, { mat: bedMat }), instancesOf(foxgloveGeo(), fox, { mat: bedMat }), instancesOf(marigoldGeo(), mar, { mat: bedMat })];
  for (const f of flowers) root.add(f);
  out.bedMeshes = flowers; // (Winter: the bed is bare)
  // tall enough to hide a cat standing in front of the bed: it fades like any other scenery
  occluders.push(occluder('summerBed', [[Bd.x0 - 0.3, 0, Bd.z0, Bd.x1 + 0.15, 1.5, Bd.z1]], [bedMat]));
  out.bedFlowers = lup.concat(fox, mar).map((f) => ({ x: f.x, z: f.z }));

  // ---- the laundry basket ----
  {
    const B = S.laundryBasket;
    const g = new THREE.Group();
    g.position.set(B.x, 0, B.z);
    const bb = new GeoBatch();
    const mat = lambert();
    // woven: bands of two tones round a tapered drum, a rolled rim, two handle loops
    for (let i = 0; i < 6; i++) {
      const y = 0.06 + i * 0.075;
      const rr = 0.36 + i * 0.016;
      bb.add(new THREE.CylinderGeometry(rr + 0.012, rr, 0.08, 16), i % 2 ? 0xd9b878 : 0xc9a560, [0, y + 0.04, 0]);
    }
    bb.add(new THREE.TorusGeometry(0.45, 0.032, 6, 18), 0xb8924e, [0, 0.52, 0], [Math.PI / 2, 0, 0]);
    for (const s of [-1, 1]) bb.add(new THREE.TorusGeometry(0.08, 0.016, 5, 10, Math.PI), 0xb8924e, [s * 0.46, 0.4, 0], [0, 0, 0]);
    g.add(meshOf(bb, mat, { name: 'basket' }));
    // the washing heaped in it
    const lb = new GeoBatch();
    ball(lb, 0xfdfbf4, 0xc9c7bc, 0, 0.55, 0.0, 0.4, 0.2, 0.38, unit.sphereMid);
    ball(lb, 0x7fb4e0, 0x4a80b0, -0.15, 0.66, 0.05, 0.22, 0.12, 0.2, unit.sphereMid, [0, 0.5, 0]);
    ball(lb, 0xf6f0e0, 0xc0b8a0, 0.14, 0.65, -0.08, 0.2, 0.1, 0.22, unit.sphereMid, [0, -0.4, 0]);
    ball(lb, 0xf08a8a, 0xb85a5a, 0.0, 0.7, 0.12, 0.14, 0.08, 0.12, unit.sphereLo);
    // a sleeve hanging over the front, and a sock
    ball(lb, 0x7fb4e0, 0x4a80b0, -0.3, 0.42, -0.3, 0.07, 0.17, 0.08, unit.sphereLo, [0.4, 0, 0.3]);
    ball(lb, 0xffd23a, 0xd8a81a, 0.33, 0.48, 0.1, 0.05, 0.12, 0.06, unit.sphereLo, [0, 0, -0.3]);
    const laundry = meshOf(lb, mat, { name: 'basket' });
    g.add(laundry);
    root.add(g);
    occluders.push(occluder('basket', [[B.x - 0.6, 0, B.z - 0.6, B.x + 0.6, 0.9, B.z + 0.6]], [mat]));
    out.basket = { group: g, laundry, x: B.x, z: B.z };
  }

  // ---- the sun lounger, with a book, sunglasses, a pen and a hat on it ----
  {
    const Lg = S.lounger;
    const g = new THREE.Group();
    g.position.set(Lg.x, 0, Lg.z);
    const mat = lambert();
    const fb = new GeoBatch();
    const alu = 0xe9edf0;
    // two tubular side rails with legs, a seat cushion, a backrest propped on a stay
    for (const s of [-1, 1]) {
      rod(fb, [-1.02, 0.28, s * 0.4], [0.98, 0.28, s * 0.4], 0.025, alu, 6);
      rod(fb, [-1.0, 0.0, s * 0.4], [-0.85, 0.28, s * 0.4], 0.025, alu, 6);
      rod(fb, [0.95, 0.0, s * 0.4], [0.9, 0.28, s * 0.4], 0.025, alu, 6);
      rod(fb, [-0.45, 0.0, s * 0.4], [-0.62, 0.3, s * 0.4], 0.02, alu, 5);
    }
    rod(fb, [0.95, 0.28, -0.4], [0.95, 0.28, 0.4], 0.022, alu, 5);
    rod(fb, [-1.0, 0.0, -0.4], [-1.0, 0.0, 0.4], 0.02, alu, 5);
    rod(fb, [0.95, 0.0, -0.4], [0.95, 0.0, 0.4], 0.02, alu, 5);
    // seat cushion, striped across (blue and cream)
    const stripe = (x, y, z, c) => c.setHex(Math.floor((x + 1.3) * 4.2) % 2 ? 0xf6efde : 0x4f86c6);
    fb.addFn(new THREE.BoxGeometry(1, 1, 1, 8, 1, 1), stripe, [0.1, 0.35, 0], [0, 0, 0], [1.4, 0.09, 0.78]);
    fb.addFn(new THREE.BoxGeometry(1, 1, 1, 6, 1, 1), (x, y, z, c) => c.setHex(Math.floor((x + 1.3) * 5) % 2 ? 0xf6efde : 0x4f86c6), [-0.68, 0.55, 0], [0, 0, 0.52], [0.75, 0.09, 0.78]);
    rod(fb, [-0.62, 0.3, 0], [-0.3, 0.4, 0], 0.02, alu, 4);
    // a raised head-end pillow
    ball(fb, 0xfaf3e0, 0xd8cdb2, -0.96, 0.62, 0, 0.15, 0.07, 0.3, unit.sphereMid, [0, 0, 0.52]);
    g.add(meshOf(fb, mat, { name: 'lounger' }));
    root.add(g);
    occluders.push(occluder('lounger', [[Lg.x - 1.3, 0, Lg.z - 0.7, Lg.x + 1.3, 0.9, Lg.z + 0.7]], [mat]));
    // the things on it, each its own object (they get pushed off one at a time)
    const things = {};
    const mk = (name, build, pos, rot = [0, 0, 0]) => {
      const bt = new GeoBatch();
      build(bt);
      const m = meshOf(bt, mat, { name: 'loungerThing' });
      const grp = new THREE.Group();
      grp.add(m);
      grp.position.set(...pos);
      grp.rotation.set(...rot);
      grp.userData.home = { pos: pos.slice(), rot: rot.slice() };
      root.add(grp);
      things[name] = grp;
      return grp;
    };
    // an open book, face down? no: open and flat, pages fanned, a ribbon marker
    mk('book', (bt) => {
      bt.rbox(0.36, 0.025, 0.26, 0x9a3a2e, [0, 0.0, 0], undefined, undefined, 0.01);
      bt.rbox(0.17, 0.04, 0.24, 0xfaf6e8, [-0.092, 0.03, 0], [0, 0, 0.06], undefined, 0.01);
      bt.rbox(0.17, 0.04, 0.24, 0xfaf6e8, [0.092, 0.03, 0], [0, 0, -0.06], undefined, 0.01);
      for (let i = 0; i < 4; i++) {
        bt.box(0.13, 0.002, 0.004, 0xb9b4a4, [-0.092, 0.052, -0.08 + i * 0.05], [0, 0, 0.06]);
        bt.box(0.13, 0.002, 0.004, 0xb9b4a4, [0.092, 0.052, -0.08 + i * 0.05], [0, 0, -0.06]);
      }
      bt.box(0.012, 0.004, 0.14, 0xd83a4a, [0.02, 0.04, 0.17]);
    }, [S.book.x + 0.15, 0.4 + 0.04 + 0.02, S.book.z], [0, 0.15, 0]);
    // sunglasses: two dark rounded lenses on a thin frame, arms folded
    mk('sunglasses', (bt) => {
      for (const s of [-1, 1]) {
        bt.add(new THREE.TorusGeometry(0.036, 0.007, 5, 12), 0x23262c, [s * 0.05, 0, 0], [Math.PI / 2, 0, 0]);
        bt.add(cyl(0.034, 0.034, 0.006, 10), 0x2a3340, [s * 0.05, 0, 0]);
        rod(bt, [s * 0.083, 0.0, 0.0], [s * 0.083, 0.0, -0.12], 0.005, 0x23262c, 4);
      }
      bt.box(0.03, 0.008, 0.008, 0x23262c, [0, 0.005, 0]);
    }, [S.sunglasses.x, 0.4 + 0.045 + 0.012, S.sunglasses.z], [0, 0.5, 0]);
    // a blue pen
    mk('pen', (bt) => {
      bt.add(cyl(0.011, 0.011, 0.26, 8), 0x3a6fd8, [0, 0, 0], [0, 0, Math.PI / 2]);
      bt.add(cyl(0.012, 0.012, 0.05, 8), 0xf0f0f0, [-0.09, 0, 0], [0, 0, Math.PI / 2]);
      bt.add(unit.cone6, 0xd9d4c0, [0.14, 0, 0], [0, 0, -Math.PI / 2], [0.011, 0.04, 0.011]);
      bt.box(0.1, 0.004, 0.006, 0x2a4fa0, [0.0, 0.012, 0]);
    }, [S.pen.x, 0.4 + 0.045 + 0.013, S.pen.z], [0, 1.2, 0]);
    // a floppy straw sun hat with a red ribbon
    mk('hat', (bt) => {
      bt.addFn(unit.sphereMid, shaded(0xf1d98a, 0xcdb15a), [0, 0, 0], [0, 0, 0], [0.26, 0.035, 0.26]);
      bt.addFn(unit.sphereMid, shaded(0xf6e29a, 0xd8bc62), [0, 0.07, 0], [0, 0, 0], [0.14, 0.11, 0.14]);
      bt.add(cyl(0.142, 0.15, 0.04, 12), 0xd84a4a, [0, 0.045, 0]);
    }, [S.hat.x, 0.4 + 0.045 + 0.035, S.hat.z], [0, 0.4, 0.05]);
    // the lolly stick under the lounger (a pale flat stick, one end stained red)
    mk('lollyStick', (bt) => {
      bt.rbox(0.24, 0.012, 0.04, 0xe8d3a0, [0, 0, 0], undefined, undefined, 0.005);
      bt.box(0.07, 0.013, 0.041, 0xd8514a, [0.085, 0, 0]);
    }, [S.lollyStick.x, 0.008, S.lollyStick.z], [0, 0.7, 0]);
    out.lounger = { group: g, things };
  }

  // ---- the paddling pool: a ring of inflatable, water, a rubber duck ----
  {
    const Pl = S.pool;
    const g = new THREE.Group();
    g.position.set(Pl.x, 0, Pl.z);
    const mat = lambert();
    const pb = new GeoBatch();
    const stripeTone = (x, y, z, c) => c.setHex(Math.floor((Math.atan2(z, x) / (Math.PI * 2) + 0.5) * 16) % 2 ? 0x57b4e8 : 0xf6f2e4);
    pb.addFn(new THREE.TorusGeometry(Pl.rv - 0.12, 0.17, 12, 36), stripeTone, [0, 0.17, 0], [Math.PI / 2, 0, 0]);
    pb.add(new THREE.TorusGeometry(Pl.rv - 0.12, 0.15, 10, 36), 0x3f9ad8, [0, 0.33, 0], [Math.PI / 2, 0, 0], [1, 1, 0.9]);
    pb.add(cyl(Pl.rv - 0.1, Pl.rv - 0.1, 0.04, 28), 0x8fd0f0, [0, 0.04, 0]);
    g.add(meshOf(pb, mat, { name: 'pool' }));
    // water: a flat disc with moving sparkle
    const wTex = texOf(128, 128, (c) => {
      c.fillStyle = '#6fc5ea';
      c.fillRect(0, 0, 128, 128);
      const r = mulberry(5);
      for (let i = 0; i < 18; i++) {
        c.strokeStyle = `rgba(255,255,255,${0.2 + r() * 0.3})`;
        c.lineWidth = 2;
        c.beginPath();
        const x = r() * 128;
        const y = r() * 128;
        c.arc(x, y, 6 + r() * 12, 0, Math.PI * (0.5 + r() * 0.8));
        c.stroke();
      }
    }, { repeat: [3, 3], aniso: 1 });
    const water = new THREE.Mesh(new THREE.CircleGeometry(Pl.rv - 0.2, 32), new THREE.MeshBasicMaterial({ map: wTex, transparent: true, opacity: 0.88, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    water.rotation.x = -Math.PI / 2;
    water.position.y = 0.22;
    g.add(water);
    // the duck
    const duck = new THREE.Group();
    duck.position.set(S.duck.x - Pl.x, 0.24, S.duck.z - Pl.z);
    const dbt = new GeoBatch();
    ball(dbt, 0xffe04a, 0xe0a81a, 0, 0.08, 0, 0.11, 0.085, 0.14, unit.sphereMid);
    ball(dbt, 0xffe04a, 0xe0a81a, 0, 0.19, 0.09, 0.075, 0.075, 0.075, unit.sphereMid);
    dbt.add(unit.cone4, 0xf08a2a, [0, 0.185, 0.17], [Math.PI / 2, Math.PI / 4, 0], [0.04, 0.06, 0.025]);
    ball(dbt, 0xffe04a, 0xe0a81a, 0, 0.12, -0.14, 0.04, 0.05, 0.05, unit.sphereLo, [0.4, 0, 0]);
    for (const s of [-1, 1]) dbt.add(unit.sphereLo, 0x1a1a1a, [s * 0.04, 0.215, 0.14], [0, 0, 0], [0.012, 0.014, 0.01]);
    duck.add(meshOf(dbt, mat, { name: 'duck' }));
    g.add(duck);
    root.add(g);
    updaters.push((dt) => {
      wTex.offset.x += dt * 0.012;
      wTex.offset.y += dt * 0.006;
      duck.position.y = 0.235 + Math.sin(performance.now() * 0.0016) * 0.012;
      // the duck drifts round to face a cat that sings or meows near the pool (or one a scene points it at), then goes back to bobbing
      const pl = out.pool;
      let aim = null;
      if (pl.duckAim && pl.duckAim.t > 0) {
        pl.duckAim.t -= dt;
        aim = pl.duckAim.yaw;
      } else if (out.cats) {
        for (const c of out.cats) {
          if (c.area !== 'garden' || !c.anim.action || (c.anim.action.name !== 'song' && c.anim.action.name !== 'meow')) continue;
          if (Math.hypot(c.pos.x - Pl.x, c.pos.z - Pl.z) < 6.5) aim = Math.atan2(c.pos.x - (Pl.x + duck.position.x), c.pos.z - (Pl.z + duck.position.z));
        }
      }
      const idle = Math.sin(performance.now() * 0.0007) * 0.5 + 0.4;
      pl.duckW = (pl.duckW || 0) + ((aim !== null ? 1 : 0) - (pl.duckW || 0)) * Math.min(1, dt * 1.6);
      if (aim !== null) pl.duckYaw = aim;
      const target = pl.duckYaw ?? idle;
      let d = target - duck.rotation.y;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      duck.rotation.y = pl.duckW > 0.02 ? duck.rotation.y + d * Math.min(1, dt * 2.2) : idle;
      duck.rotation.z = Math.sin(performance.now() * 0.0011) * 0.04;
    });
    out.pool = { group: g, duck, water };
    occluders.push(occluder('pool', [[Pl.x - 1.35, 0, Pl.z - 1.35, Pl.x + 1.35, 0.5, Pl.z + 1.35]], [mat, water.material]));
  }

  // ---- the Roarer, parked ----
  {
    const M = S.mower;
    const g = new THREE.Group();
    g.position.set(M.x, 0, M.z);
    g.rotation.y = 0.2;
    const mat = lambert();
    const mb = new GeoBatch();
    // deck shell (red, rounded), a dark grass bag at the back, handle bars coming back toward the house, four wheels
    ball(mb, 0xe04a3a, 0xa8281e, 0, 0.36, 0.1, 0.4, 0.2, 0.55, unit.sphereMid);
    mb.rbox(0.74, 0.08, 1.0, 0x9a2a20, [0, 0.2, 0.1], undefined, undefined, 0.03);
    ball(mb, 0x4a4c52, 0x2a2c30, 0, 0.5, -0.2, 0.2, 0.08, 0.22, unit.sphereMid); // engine cap
    mb.add(cyl(0.05, 0.05, 0.07, 8), 0xe6d04a, [0.08, 0.6, -0.2]); // the pull-cord handle
    mb.rbox(0.5, 0.36, 0.42, 0x3f5a3a, [0, 0.38, 0.8], undefined, undefined, 0.05); // the grass bag
    for (const [x, z, r] of [[-0.42, -0.35, 0.16], [0.42, -0.35, 0.16], [-0.42, 0.5, 0.12], [0.42, 0.5, 0.12]]) {
      mb.add(cyl(r, r, 0.1, 12), 0x24262a, [x, r, z], [0, 0, Math.PI / 2]);
      mb.add(cyl(r * 0.5, r * 0.5, 0.11, 8), 0xd0d4d8, [x, r, z], [0, 0, Math.PI / 2]);
    }
    for (const s of [-1, 1]) rod(mb, [s * 0.28, 0.4, -0.15], [s * 0.3, 0.92, -0.78], 0.022, 0x2a2c30, 5);
    rod(mb, [-0.3, 0.92, -0.78], [0.3, 0.92, -0.78], 0.028, 0x2a2c30, 5);
    mb.add(cyl(0.035, 0.035, 0.16, 8), 0xe04a3a, [-0.2, 0.92, -0.78], [0, 0, Math.PI / 2]);
    mb.add(cyl(0.035, 0.035, 0.16, 8), 0xe04a3a, [0.2, 0.92, -0.78], [0, 0, Math.PI / 2]);
    g.add(meshOf(mb, mat, { name: 'mower' }));
    root.add(g);
    occluders.push(occluder('mower', [[M.x - 0.7, 0, M.z - 1.1, M.x + 0.7, 1.05, M.z + 1.0]], [mat]));
    out.mower = { group: g };
  }

  // ---- a few things that are only part of the picture: a watering can by the shed, a deckchair-less lawn edge ----
  {
    const b = new GeoBatch();
    const mat = lambert();
    // tomato canes by the shed wall and a leaning rake
    rod(b, [-2.2, 0, 10.2], [-2.5, 1.4, 10.4], 0.02, 0xb59a62, 5);
    b.box(0.3, 0.04, 0.03, 0x7c8890, [-2.5, 1.42, 10.4], [0, 0, 0.2]);
    root.add(meshOf(b, mat, { name: 'summerClutter' }));
  }

  // ---- bees and butterflies ----
  const bees = new Bees(root, [
    { x: -6.4, y: 0.7, z: 0.0, r: 0.7 },
    { x: -6.4, y: 0.7, z: 3.4, r: 0.7 },
    { x: -6.4, y: 0.7, z: -2.4, r: 0.6 },
    { x: -6.4, y: 0.7, z: 6.0, r: 0.6 },
    { x: 5.6, y: 3.2, z: 7.2, r: 1.0 },
  ], 12, 3);
  const flies = new Butterflies(root, { x0: -4, x1: 4.5, z0: -3, z1: 9 }, [0xffffff, 0xfff1a8, 0xffb86b], 3, 14);
  updaters.push((dt) => bees.update(dt), (dt) => flies.update(dt));
  out.bees = bees;
  out.butterflies = flies;

  // ---- the windows: a kitchen window beside the back door (it is only glass and a curtain by day, and lit at the end of the day), and a glow in the two big ones ----
  {
    const frameMat = lambert();
    const fb = new GeoBatch();
    const KX = 2.25;
    const KY = 2.15;
    fb.rbox(1.5, 1.4, 0.1, 0xf3efe3, [KX, KY, -11.955], undefined, undefined, 0.02); // the frame
    fb.rbox(1.74, 0.09, 0.28, 0xdcd4c0, [KX, KY - 0.74, -11.83], undefined, undefined, 0.02); // the sill
    fb.box(0.05, 1.12, 0.05, 0xf3efe3, [KX, KY, -11.885]); // the glazing bars
    fb.box(1.22, 0.05, 0.05, 0xf3efe3, [KX, KY + 0.06, -11.885]);
    const fm = fb.mesh(frameMat, { cast: false, receive: true });
    fm.name = 'kitchenWindow';
    root.add(fm);
    const mkGlass = (w, h, x, y, z) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: 0x31475c }));
      m.position.set(x, y, z);
      m.rotation.y = Math.PI; // faces the garden (+z)
      m.rotation.y = 0;
      return m;
    };
    const panes = [mkGlass(1.22, 1.12, KX, KY, -11.862), mkGlass(1.6, 1.2, -4.6, 2.35, -11.846), mkGlass(1.6, 1.2, 4.6, 2.35, -11.846)];
    const curtain = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 1.12), new THREE.MeshBasicMaterial({ color: 0xe8a35a, transparent: true, opacity: 0 }));
    curtain.position.set(KX - 0.38, KY, -11.858);
    const curtain2 = curtain.clone();
    curtain2.material = curtain.material;
    curtain2.position.x = KX + 0.38;
    // a soft glow of light round the window, added over the wall
    const glowTex = texOf(128, 128, (g) => {
      const gr = g.createRadialGradient(64, 64, 4, 64, 64, 62);
      gr.addColorStop(0, 'rgba(255,226,150,0.9)');
      gr.addColorStop(0.45, 'rgba(255,190,100,0.38)');
      gr.addColorStop(1, 'rgba(255,170,80,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, 128, 128);
    }, { aniso: 1 });
    const glows = [[KX, KY, 3.4, 3.0], [-4.6, 2.35, 3.6, 3.0], [4.6, 2.35, 3.6, 3.0]].map(([x, y, w, h]) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
      m.position.set(x, y, -11.8);
      m.renderOrder = 4;
      return m;
    });
    const day = new THREE.Color(0x31475c);
    const lit = new THREE.Color(0xffd27a);
    root.add(...panes, curtain, curtain2, ...glows);
    out.windows = {
      /** 0 = dark glass, 1 = lit (the kitchen window glows warm, with curtains drawn half across; the two big ones glow a little less) */
      setLit(k) {
        panes.forEach((p, i) => p.material.color.copy(day).lerp(lit, i === 0 ? k : k * 0.75));
        curtain.material.opacity = k * 0.85;
        glows.forEach((g, i) => (g.material.opacity = k * (i === 0 ? 0.95 : 0.5)));
      },
    };
    out.windows.setLit(0);
  }

  out.eveningProps = buildEveningProps(root);

  /** put the things on the lounger back (a new run of the chapter, a restart) */
  out.reset = () => {
    tree.reset();
    out.eveningProps.show(false);
    out.windows.setLit(0);
    for (const [name, grp] of Object.entries(out.lounger.things)) {
      if (grp.parent !== root) root.attach(grp);
      grp.position.set(...grp.userData.home.pos);
      grp.rotation.set(...grp.userData.home.rot);
    }
  };

  out.update = (dt) => {
    if (!root.visible) return;
    for (const u of updaters) u(dt);
  };
  return out;
}
