import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { GeoBatch, lambert, unit, cyl, mulberry } from '../util/geo.js';
import { LAYOUT as L } from './layout.js';
import { geoOf, instancesOf, meshOf, ball, texOf, shaded, rod } from './art.js';

const rng = mulberry(1031);
const R = (a, b) => a + rng() * (b - a);
const pick = (arr) => arr[Math.floor(rng() * arr.length)];
const T = L.autumn;
const LEAF_COLS = [0xd9792a, 0xe8a03a, 0xc4562a, 0xa8642e, 0xe0b04a, 0xb8482a, 0x9a6a3a];

/** one fallen leaf: a soft, slightly cupped oval with a stalk (about 0.13 long), lying flat */
const leafGeo = () =>
  geoOf((b) => {
    b.addFn(unit.sphereTiny, shaded(0xffffff, 0xd8d0c8, -1, 1), [0, 0.006, 0], [0, 0, 0], [0.045, 0.008, 0.065]);
    b.add(new THREE.CylinderGeometry(0.004, 0.004, 0.04, 3), 0x7a5a3a, [0, 0.006, -0.08], [Math.PI / 2, 0, 0]);
  });

/**
 * A soft colour remap for Summer's planting in Autumn: greens turn to amber and brown (lighter greens go gold, darker ones rust),
 * a little faded. A shared uniform turns it on (1 in Autumn) and off (0: Summer looks exactly as it was built). Patched into each
 * plant material's shader once.
 */
export const AUTUMN_TINT = { value: 0 };
export function autumnise(mat, strength = 1) {
  if (!mat || mat.userData.autumnised) return;
  mat.userData.autumnised = true;
  const prev = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey ? mat.customProgramCacheKey.bind(mat) : () => '';
  mat.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    sh.uniforms.uAut = AUTUMN_TINT;
    sh.fragmentShader = 'uniform float uAut;\n' + sh.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
  {
    vec3 c = diffuseColor.rgb;
    float gr = clamp((c.g - max(c.r, c.b)) * 3.2, 0.0, 1.0);
    float lum = dot(c, vec3(0.3, 0.59, 0.11));
    vec3 au = mix(vec3(0.34, 0.19, 0.09), vec3(0.93, 0.56, 0.2), smoothstep(0.18, 0.62, lum));
    diffuseColor.rgb = mix(c, au, uAut * gr * ${strength.toFixed(2)});
  }`
    );
  };
  mat.customProgramCacheKey = () => prevKey() + '|autumn' + strength;
  mat.needsUpdate = true;
}

/**
 * AUTUMN's own pieces on the shared map (Summer's garden and allotments are re-dressed around them by world/dressing.js):
 * fallen leaves, the leaf pile, the puddle with a cat in it, a conker, a cobweb with dew on it, the moon, the fluffy bed inside the
 * back door, the hens' roost, a sparse autumn crown on the pear tree, falling leaves, the last square of sun on the shelf in the
 * other shed, and the gap under its door. Everything is built once and shown only in Autumn.
 */
export function buildAutumnGarden(game) {
  const { scene } = game;
  const root = new THREE.Group();
  root.name = 'autumnGarden';
  root.visible = false;
  scene.add(root);
  // the allotment half lives under the allotments' own root, so that it is culled with them (dressing.js)
  const allotRoot = new THREE.Group();
  allotRoot.name = 'autumnAllot';
  allotRoot.visible = false;
  game.allot.root.add(allotRoot);
  const out = { root, allotRoot, updaters: [] };
  const leafG = leafGeo();
  const leafMat = lambert();

  // ---------------- fallen leaves on the lawn and the allotment paths ----------------
  {
    const items = [];
    for (let i = 0; i < 300; i++) {
      // more of them toward the pear tree and the fences, fewer on the open lawn
      let x;
      let z;
      if (rng() < 0.35) {
        const a = rng() * 6.28;
        const rr = Math.sqrt(rng()) * 3.4;
        x = L.tree.x + Math.cos(a) * rr;
        z = L.tree.z + Math.sin(a) * rr;
      } else {
        x = R(-6.6, 6.6);
        z = R(-10.4, 11.6);
      }
      if (Math.abs(x) > 6.75 || z > 11.75 || z < -10.5) continue;
      items.push({ x, y: 0.012 + rng() * 0.006, z, yaw: rng() * 6.28, rx: R(-0.12, 0.12), rz: R(-0.12, 0.12), s: R(0.85, 1.35), color: pick(LEAF_COLS) });
    }
    const m = instancesOf(leafG, items, { mat: leafMat });
    m.name = 'decor';
    root.add(m);
    const items2 = [];
    for (let i = 0; i < 240; i++) {
      const x = R(-6.6, 6.6);
      const z = R(12.4, 35.5);
      items2.push({ x, y: 0.014, z, yaw: rng() * 6.28, rx: R(-0.12, 0.12), rz: R(-0.12, 0.12), s: R(0.85, 1.3), color: pick(LEAF_COLS) });
    }
    const m2 = instancesOf(leafG, items2, { mat: leafMat });
    m2.name = 'decor';
    allotRoot.add(m2);
  }

  // ---------------- the leaf pile (somebody has put all the leaves in one place) ----------------
  {
    const P = T.leafPile;
    const g = new THREE.Group();
    g.position.set(P.x, 0, P.z);
    root.add(g);
    const b = new GeoBatch();
    // the mound under the top leaves: warm, lumpy, darker at the foot
    ball(b, 0xc9782e, 0x6e3c1c, 0, 0.0, 0, P.r * 0.98, P.h * 0.9, P.r * 0.9, unit.sphereMid);
    ball(b, 0xd88a34, 0x7a441e, 0.22, 0.08, 0.18, 0.42, 0.32, 0.4, unit.sphereLo);
    ball(b, 0xb8602a, 0x6a3418, -0.28, 0.05, -0.12, 0.44, 0.3, 0.42, unit.sphereLo);
    const mound = meshOf(b, lambert(), { name: 'leafPile', cast: true });
    g.add(mound);
    const items = [];
    for (let i = 0; i < 150; i++) {
      const a = rng() * 6.28;
      const u = Math.sqrt(rng());
      const x = Math.cos(a) * u * P.r * 1.02;
      const z = Math.sin(a) * u * P.r * 0.94;
      const y = P.h * 0.9 * Math.sqrt(Math.max(0, 1 - u * u)) + 0.005;
      items.push({ x, y, z, yaw: rng() * 6.28, rx: R(-0.6, 0.6) * u, rz: R(-0.6, 0.6) * u, s: R(1.0, 1.6), color: pick(LEAF_COLS) });
    }
    const top = instancesOf(leafG, items, { mat: leafMat, cast: false });
    top.name = 'leafPileTop';
    g.add(top);
    out.leafPile = { group: g, mound, top, x: P.x, z: P.z, k: 1 };
  }

  // ---------------- a burst of leaves (the Kick into the pile; a paw through the puddle's edge) ----------------
  {
    const N = 46;
    const im = new THREE.InstancedMesh(leafG, leafMat, N);
    im.frustumCulled = false;
    im.name = 'decor'; // (leaves in the air: never scenery that hides a cat)
    im.count = 0;
    const cols = new THREE.Color();
    for (let i = 0; i < N; i++) im.setColorAt(i, cols.set(pick(LEAF_COLS)));
    root.add(im);
    const parts = [];
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    out.burst = {
      /** throw n leaves up from (x, y, z), spread `speed` */
      at(x, y, z, n = 30, speed = 2.2, up = 3.2) {
        for (let i = 0; i < n; i++) {
          const a = rng() * 6.28;
          const v = speed * (0.4 + rng() * 0.8);
          parts.push({ x: x + Math.cos(a) * 0.2, y, z: z + Math.sin(a) * 0.2, vx: Math.cos(a) * v, vy: up * (0.6 + rng() * 0.6), vz: Math.sin(a) * v, rx: rng() * 6, ry: rng() * 6, sp: R(4, 9), t: 0, life: R(2.2, 3.6), k: R(1.0, 1.5) });
        }
        while (parts.length > N) parts.shift();
      },
      clear() {
        parts.length = 0;
        im.count = 0;
      },
    };
    out.updaters.push((dt) => {
      let n = 0;
      for (let i = parts.length - 1; i >= 0; i--) {
        const q0 = parts[i];
        q0.t += dt;
        if (q0.t > q0.life) {
          parts.splice(i, 1);
          continue;
        }
        // drag and a flutter: a leaf falls slowly once it has lost its throw
        q0.vx *= Math.exp(-1.8 * dt);
        q0.vz *= Math.exp(-1.8 * dt);
        q0.vy = Math.max(q0.vy - 7.5 * dt, -0.7);
        q0.x += (q0.vx + Math.sin(q0.t * 5 + q0.rx) * 0.4) * dt;
        q0.y = Math.max(0.015, q0.y + q0.vy * dt);
        q0.z += q0.vz * dt;
        const flat = q0.y <= 0.016;
        if (!flat) {
          q0.rx += q0.sp * dt;
          q0.ry += q0.sp * 0.6 * dt;
        }
      }
      for (const q0 of parts) {
        const fade = Math.min(1, (q0.life - q0.t) / 0.5);
        p.set(q0.x, q0.y, q0.z);
        e.set(q0.y > 0.02 ? q0.rx : 0.05, q0.ry, 0);
        q.setFromEuler(e);
        s.setScalar(q0.k * Math.max(0.01, fade));
        m.compose(p, q, s);
        im.setMatrixAt(n++, m);
      }
      im.count = n;
      im.instanceMatrix.needsUpdate = true;
    });
  }

  // ---------------- leaves coming down on the wind, round wherever the camera is looking ----------------
  {
    const N = 34;
    const im = new THREE.InstancedMesh(leafG, leafMat, N);
    im.frustumCulled = false;
    const c = new THREE.Color();
    const fl = [];
    for (let i = 0; i < N; i++) {
      im.setColorAt(i, c.set(pick(LEAF_COLS)));
      fl.push({ ox: R(-7, 7), oz: R(-6, 9), y: R(0, 5), sp: R(0.35, 0.6), ph: rng() * 6, k: R(1.0, 1.4) });
    }
    im.name = 'decor';
    scene.add(im);
    im.visible = false;
    out.falling = im;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    out.wind = 0.5; // 0..1: how hard it is blowing (the door scene gets it up)
    out.updaters.push((dt, t) => {
      if (!im.visible) return;
      const look = game.cam.look;
      const w = out.wind;
      fl.forEach((f, i) => {
        f.y -= f.sp * dt * (0.8 + w * 0.6);
        f.ox += (0.5 + w * 2.2) * dt * 0.45;
        if (f.y < 0.02 || f.ox > 8) {
          f.y = R(3.5, 5.5);
          f.ox = R(-9, 5);
          f.oz = R(-6, 9);
        }
        const x = look.x + f.ox + Math.sin(t * 1.3 + f.ph) * 0.5;
        const z = look.z + f.oz + Math.cos(t * 0.9 + f.ph) * 0.3;
        p.set(x, f.y, z);
        e.set(t * 2.1 + f.ph, t * 1.4 + f.ph, Math.sin(t * 3 + f.ph) * 0.8);
        q.setFromEuler(e);
        s.setScalar(f.k);
        m.compose(p, q, s);
        im.setMatrixAt(i, m);
      });
      im.instanceMatrix.needsUpdate = true;
    });
  }

  // ---------------- the puddle (with a cat in it: she looks busy) ----------------
  {
    const Pd = T.puddle;
    const g = new THREE.Group();
    g.position.set(Pd.x, 0, Pd.z);
    root.add(g);
    // wet dark earth round it, then the water: a mirror that shows only Pip (and the dusk sky behind her), so a reflection costs
    // her own draw calls and only while she is close to it
    const rimMat = new THREE.MeshLambertMaterial({ color: 0x5a4632, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    const rim = new THREE.Mesh(new THREE.CircleGeometry(1, 28), rimMat);
    rim.rotation.x = -Math.PI / 2;
    rim.scale.set(Pd.rx + 0.14, Pd.rz + 0.12, 1);
    rim.position.y = 0.008;
    rim.receiveShadow = true;
    g.add(rim);
    const geo = new THREE.CircleGeometry(1, 32);
    const refl = new Reflector(geo, { textureWidth: 256, textureHeight: 256, color: 0x9aa6b8, clipBias: 0.003 });
    refl.rotation.x = -Math.PI / 2;
    refl.scale.set(Pd.rx, Pd.rz, 1);
    refl.position.y = 0.014;
    refl.visible = false;
    g.add(refl);
    // the mini scene the mirror renders: Pip is lent to it for that one render (her own lights come with it)
    const mini = new THREE.Scene();
    mini.background = new THREE.Color(0x4a5878);
    const mHemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1.2);
    const mSun = new THREE.DirectionalLight(0xffffff, 1.4);
    mSun.position.set(-3, 4, 6);
    mini.add(mHemi, mSun, mSun.target);
    const orig = refl.onBeforeRender;
    refl.onBeforeRender = function (r, s, c) {
      const pip = game.pip;
      const par = pip.root.parent;
      const lt = game.lighting;
      mHemi.color.copy(lt.hemi.color);
      mHemi.groundColor.copy(lt.hemi.groundColor);
      mHemi.intensity = lt.hemi.intensity;
      mSun.color.copy(lt.sun.color);
      mSun.intensity = lt.sun.intensity * 0.6;
      mini.add(pip.root);
      try {
        orig.call(this, r, mini, c);
      } finally {
        if (par) par.add(pip.root);
      }
    };
    // a still surface when nobody is near: the sky's colour, a little darker at the edge
    const still = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({
        map: texOf(64, 64, (c2) => {
          const gr = c2.createRadialGradient(32, 32, 4, 32, 32, 32);
          gr.addColorStop(0, '#7f8fb0');
          gr.addColorStop(0.75, '#5c6a8c');
          gr.addColorStop(1, '#3e4660');
          c2.fillStyle = gr;
          c2.fillRect(0, 0, 64, 64);
        }, { aniso: 1 }),
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
    );
    still.rotation.x = -Math.PI / 2;
    still.scale.set(Pd.rx, Pd.rz, 1);
    still.position.y = 0.014;
    g.add(still);
    // ripples: two rings that grow and fade (a paw on the water)
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xdfe8ff, transparent: true, opacity: 0, depthWrite: false });
    const rings = [0, 1].map(() => {
      const r0 = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.0, 28), ringMat.clone());
      r0.rotation.x = -Math.PI / 2;
      r0.position.y = 0.02;
      r0.renderOrder = 3;
      g.add(r0);
      return { m: r0, t: 9 };
    });
    out.puddle = {
      group: g,
      reflector: refl,
      x: Pd.x,
      z: Pd.z,
      /** rings spreading from (x, z) (world) */
      ripple(x, z) {
        rings.forEach((rg, i) => {
          rg.t = -i * 0.25;
          rg.m.position.x = x - Pd.x;
          rg.m.position.z = z - Pd.z;
        });
      },
    };
    out.updaters.push((dt) => {
      const pip = game.pip;
      const near = root.visible && pip.root.visible && Math.hypot(pip.pos.x - Pd.x, pip.pos.z - Pd.z) < 3.2;
      refl.visible = near;
      still.visible = !near;
      for (const rg of rings) {
        rg.t += dt;
        const u = Math.max(0, rg.t) / 1.4;
        rg.m.visible = rg.t > 0 && u < 1;
        if (!rg.m.visible) continue;
        rg.m.scale.setScalar(0.04 + u * 0.36);
        rg.m.material.opacity = 0.55 * (1 - u);
      }
    });
  }

  // ---------------- a conker, out of its case ----------------
  {
    const C = T.conker;
    const g = new THREE.Group();
    g.position.set(C.x, 0, C.z);
    root.add(g);
    const b = new GeoBatch();
    // the conker: shiny mahogany, a pale cream scar on one side
    const nut = new THREE.Group();
    const nb = new GeoBatch();
    nb.addFn(unit.sphereMid, shaded(0x8a3e1c, 0x4a1e0e, -1, 1), [0, 0, 0], [0, 0, 0], [0.075, 0.066, 0.072]);
    nb.add(unit.sphereLo, 0xd8c49a, [0, -0.025, 0.05], [0.5, 0, 0], [0.034, 0.02, 0.026]);
    const nm = nb.mesh(new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 70, specular: 0x6a4a3a }), { cast: true, receive: true });
    nut.add(nm);
    nut.position.y = 0.066;
    g.add(nut);
    // its case: two halves, split open, pale green going brown, with soft spikes
    for (const s of [-1, 1]) {
      const hx = 0.17 * s;
      b.addFn(unit.sphereLo, shaded(0xb8a050, 0x6a5a28, -1, 1), [hx, 0.04, -0.06], [0, 0, s * 0.5], [0.075, 0.045, 0.08]);
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * Math.PI * 2;
        b.add(unit.cone4, 0x8a7a3a, [hx + Math.cos(a) * 0.06, 0.055 + Math.sin(a) * 0.02, -0.06 + Math.sin(a) * 0.06], [Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9 * s], [0.012, 0.04, 0.012]);
      }
    }
    g.add(meshOf(b, lambert(), { name: 'conkerCase' }));
    const home = { x: C.x, z: C.z };
    const st = { state: 'ground', roll: null };
    out.conker = {
      group: g,
      nut,
      state: st,
      onGround: () => root.visible && st.state === 'ground',
      point: () => [nut.getWorldPosition(new THREE.Vector3()).x, 0.12, nut.getWorldPosition(new THREE.Vector3()).z],
      /** where the nut is now (world) */
      at() {
        const v = nut.getWorldPosition(new THREE.Vector3());
        return { x: v.x, z: v.z };
      },
      /** roll the nut to (x, z) over `dur` seconds (a bat of a paw) */
      roll(x, z, dur = 1.0) {
        return new Promise((res) => {
          const v = nut.getWorldPosition(new THREE.Vector3());
          st.roll = { x0: v.x, z0: v.z, x1: x, z1: z, t: 0, dur, res };
        });
      },
      /** in Pip's mouth (true), or back on the lawn where it was found */
      carry(on) {
        if (on) {
          st.state = 'carried';
          const head = game.pip.rig.head;
          head.attach(nut);
          const hr = game.pip.rig.dims.headR;
          nut.position.set(state0.mouse() ? hr * 0.42 : 0, -hr * 0.62, hr * 1.02);
          nut.rotation.set(0, 0, 0);
          nut.scale.setScalar(1 / game.pip.bodyScale); // (the head is scaled with her: the conker keeps its own size)
        } else {
          st.state = 'ground';
          g.add(nut);
          nut.scale.setScalar(1);
          nut.position.set(0, 0.066, 0);
          nut.rotation.set(0, 0, 0);
          g.position.set(home.x, 0, home.z);
        }
      },
      reset() {
        st.roll = null;
        out.conker.carry(false);
      },
    };
    const state0 = { mouse: () => !!(game.state.flags.pipCarriesMouse && game.props.mouse.state === 'carried') };
    out.updaters.push((dt) => {
      const r = st.roll;
      if (!r) return;
      r.t += dt;
      const u = Math.min(1, r.t / r.dur);
      const e = 1 - (1 - u) * (1 - u);
      const x = r.x0 + (r.x1 - r.x0) * e;
      const z = r.z0 + (r.z1 - r.z0) * e;
      nut.position.set(x - g.position.x, 0.066, z - g.position.z);
      nut.rotation.x += dt * 14 * (1 - u);
      if (u >= 1) {
        st.roll = null;
        // the case stays where it fell; the nut is wherever it rolled to
        r.res();
      }
    });
  }

  // ---------------- the cobweb, rained on (a canvas of threads and dew, between the shed's corner and a cane) ----------------
  {
    const W = T.cobweb;
    const tex = texOf(256, 256, (c) => {
      c.clearRect(0, 0, 256, 256);
      const cx = 128;
      const cy = 122;
      c.strokeStyle = 'rgba(240,244,255,0.75)';
      c.lineWidth = 1.4;
      const spokes = 13;
      const ends = [];
      for (let i = 0; i < spokes; i++) {
        const a = (i / spokes) * Math.PI * 2 + 0.2;
        const rr = 112 + Math.sin(i * 2.3) * 10;
        ends.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
        c.beginPath();
        c.moveTo(cx, cy);
        c.lineTo(ends[i][0], ends[i][1]);
        c.stroke();
      }
      c.lineWidth = 1.1;
      for (let ring = 0; ring < 12; ring++) {
        const f = 0.12 + ring * 0.075;
        c.beginPath();
        for (let i = 0; i <= spokes; i++) {
          const p0 = ends[i % spokes];
          const x = cx + (p0[0] - cx) * f;
          const y = cy + (p0[1] - cy) * f + Math.sin(i) * 1.5;
          if (i === 0) c.moveTo(x, y);
          else c.lineTo(x, y);
        }
        c.stroke();
      }
      // dew: tiny bright beads along the threads
      const r2 = mulberry(77);
      for (let k = 0; k < 140; k++) {
        const i = Math.floor(r2() * spokes);
        const f = 0.1 + r2() * 0.85;
        const p0 = ends[i];
        const x = cx + (p0[0] - cx) * f;
        const y = cy + (p0[1] - cy) * f;
        const rad = 1.4 + r2() * 2.4;
        const gr = c.createRadialGradient(x - rad * 0.3, y - rad * 0.3, 0.2, x, y, rad);
        gr.addColorStop(0, 'rgba(255,255,255,1)');
        gr.addColorStop(0.6, 'rgba(210,225,255,0.85)');
        gr.addColorStop(1, 'rgba(160,180,230,0)');
        c.fillStyle = gr;
        c.beginPath();
        c.arc(x, y, rad, 0, Math.PI * 2);
        c.fill();
      }
      // the anchor threads out to the shed and the cane
      c.lineWidth = 1.2;
      c.strokeStyle = 'rgba(240,244,255,0.6)';
      for (const [x0, y0] of [[0, 30], [0, 220], [256, 40], [256, 230], [128, 0]]) {
        c.beginPath();
        c.moveTo(x0, y0);
        c.lineTo(cx + (x0 - cx) * 0.8, cy + (y0 - cy) * 0.8);
        c.stroke();
      }
    }, { aniso: 4 });
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity: 0.9, color: 0xdfe6ff });
    const web = new THREE.Mesh(new THREE.PlaneGeometry(0.82, 0.8), mat);
    web.position.set(W.x, W.y, W.z);
    web.renderOrder = 3;
    root.add(web);
    // the cane it is strung to
    const b = new GeoBatch();
    rod(b, [W.x + 0.43, 0, W.z + 0.02], [W.x + 0.47, 1.25, W.z - 0.02], 0.016, 0xb59a62, 5);
    root.add(meshOf(b, lambert(), { name: 'cobwebCane' }));
    // one cobweb, for wearing (Phoebus walks out of the shed with it on his head): a small tuft of the same threads, lying on the fur
    const tuft = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.26), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity: 1, color: 0xffffff }));
    tuft.renderOrder = 4;
    tuft.visible = false;
    out.tuft = {
      mesh: tuft,
      /** on the top of a cat's head (cat), or off (null) */
      wear(cat) {
        if (!cat) {
          tuft.visible = false;
          if (tuft.parent) tuft.parent.remove(tuft);
          return;
        }
        const hr = cat.rig.dims.headR;
        cat.rig.head.add(tuft);
        // (draped over the crown, tipped forward so that it is seen from in front: a pale lace of threads on the black fur)
        tuft.position.set(hr * 0.12, hr * 1.04, hr * 0.42);
        tuft.rotation.set(-0.95, 0.25, 0.18);
        tuft.visible = true;
      },
    };
    out.cobweb = {
      web,
      mat,
      /** a breath of wind (or a paw that thought better of it): the web bellies and the dew glints */
      shiver(k = 1) {
        out.cobweb.k = Math.max(out.cobweb.k || 0, k);
      },
      k: 0,
    };
    out.updaters.push((dt, t) => {
      const cw = out.cobweb;
      cw.k = Math.max(0, cw.k - dt * 0.6);
      web.rotation.y = Math.sin(t * 1.6) * 0.04 + Math.sin(t * 7) * 0.08 * cw.k;
      mat.opacity = 0.82 + Math.sin(t * 2.3) * 0.08 + cw.k * 0.1;
    });
  }

  // ---------------- the moon (rising low over the far end: the night one) ----------------
  {
    const tex = texOf(128, 128, (c) => {
      const gr = c.createRadialGradient(64, 64, 20, 64, 64, 64);
      gr.addColorStop(0, 'rgba(255,250,228,0.55)');
      gr.addColorStop(0.45, 'rgba(255,240,200,0.18)');
      gr.addColorStop(1, 'rgba(255,240,200,0)');
      c.fillStyle = gr;
      c.fillRect(0, 0, 128, 128);
      c.fillStyle = '#fff8e2';
      c.beginPath();
      c.arc(64, 64, 22, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = 'rgba(214,206,178,0.55)';
      for (const [x, y, r] of [[58, 58, 6], [70, 66, 5], [60, 72, 3.5], [72, 54, 3]]) {
        c.beginPath();
        c.arc(x, y, r, 0, Math.PI * 2);
        c.fill();
      }
    }, { aniso: 1 });
    const moon = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, fog: false }));
    moon.renderOrder = -9;
    moon.frustumCulled = false;
    moon.visible = false;
    scene.add(moon);
    const DIST = 70;
    const dir = new THREE.Vector3();
    out.moon = {
      mesh: moon,
      k: 0, // 0 = not up yet, 1 = up
      shown: () => moon.visible && out.moon.k > 0.5,
      point: () => [moon.position.x, moon.position.y, moon.position.z],
    };
    out.updaters.push(() => {
      const cp = game.camera.position;
      // low in the sky, a little left of the way down the garden
      const az = game.area === 'allot' ? 0.05 : -0.18;
      const el = 0.065;
      dir.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
      moon.position.copy(cp).addScaledVector(dir, DIST);
      moon.quaternion.copy(game.camera.quaternion);
      moon.scale.setScalar(8.5);
      moon.material.opacity = out.moon.k;
      moon.visible = root.visible && out.moon.k > 0.01;
    });
  }

  // ---------------- the fluffy bed, just inside the back door ----------------
  {
    const B = T.bed;
    const g = new THREE.Group();
    g.position.set(B.x, 0, B.z);
    g.scale.set(1.22, 1.15, 1.08); // (big enough for the two of them: it is his bed, and she is nearly his size now)
    root.add(g);
    const b = new GeoBatch();
    // a deep round plush bed: a fat rolled rim, a soft cushion, two tones of oatmeal fleece
    const fleece = (x, y, z) => new THREE.Color(0xe9dcc6).lerp(new THREE.Color(0xb8a68a), Math.max(0, Math.min(1, 0.5 - y * 4)));
    b.addFn(new THREE.TorusGeometry(0.56, 0.17, 14, 34), (x, y, z, c) => c.copy(fleece(x, z, y)), [0, 0.16, 0], [Math.PI / 2, 0, 0], [1, 1, 0.95]);
    b.addFn(new THREE.CylinderGeometry(0.6, 0.62, 0.1, 32), shaded(0xd9c8aa, 0xa8967a, -0.5, 0.5), [0, 0.05, 0]);
    ball(b, 0xe6d8bf, 0xc4b294, 0, 0.1, 0, 0.5, 0.06, 0.5, unit.sphereMid);
    const bed = meshOf(b, lambert(), { name: 'fluffyBed' });
    g.add(bed);
    // the dent on his side of it, where he always is
    const d = new GeoBatch();
    ball(d, 0xcbb898, 0xb3a080, 0.18, 0.115, -0.06, 0.3, 0.02, 0.24, unit.sphereMid);
    const dent = meshOf(d, lambert(), { name: 'fluffyBed', cast: false });
    g.add(dent);
    // the leaf from the summer (only if he kept it): a green going gold, on the cushion on his side
    const lb = new GeoBatch();
    lb.addFn(unit.sphereLo, shaded(0xb8b84a, 0x8a9a3a, -1, 1), [0, 0, 0], [0, 0, 0], [0.07, 0.01, 0.11]);
    lb.add(new THREE.CylinderGeometry(0.005, 0.005, 0.06, 3), 0x6a5a3a, [0, 0, -0.13], [Math.PI / 2, 0, 0]);
    const leaf = meshOf(lb, lambert(), { name: 'bedLeaf', cast: false });
    leaf.position.set(0.24, 0.14, -0.1);
    leaf.rotation.set(0.05, 0.7, 0.05);
    g.add(leaf);
    // the hallway is dark: a warm glow from the kitchen spills on the wall behind the bed
    const glowTex = texOf(128, 128, (c) => {
      const gr = c.createRadialGradient(64, 64, 4, 64, 64, 62);
      gr.addColorStop(0, 'rgba(255,214,150,0.75)');
      gr.addColorStop(0.5, 'rgba(255,190,120,0.28)');
      gr.addColorStop(1, 'rgba(255,170,90,0)');
      c.fillStyle = gr;
      c.fillRect(0, 0, 128, 128);
    }, { aniso: 1 });
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.0), new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.position.set(-B.x / 1.22, 1.0 / 1.15, (-14.8 - B.z) / 1.08);
    g.add(glow);
    out.bed = { group: g, leaf, dent, x: B.x, z: B.z, top: 0.14 };
  }

  // ---------------- the hens' roost, across the run ----------------
  {
    const Rt = T.roost;
    const b = new GeoBatch();
    rod(b, [Rt.x - Rt.hw, Rt.y, Rt.z], [Rt.x + Rt.hw, Rt.y, Rt.z], 0.03, 0x8a6a42, 6);
    for (const s of [-1, 1]) rod(b, [Rt.x + s * Rt.hw, 0, Rt.z], [Rt.x + s * Rt.hw, Rt.y + 0.02, Rt.z], 0.03, 0x7a5a38, 5);
    allotRoot.add(meshOf(b, lambert(), { name: 'roost' }));
    out.roost = Rt;
  }

  // ---------------- the pear tree, half bare: a thin autumn crown on Summer's branches ----------------
  {
    const P = L.pear;
    const ambers = [0xe0902e, 0xd2702a, 0xe8b040, 0xc0582a, 0xd99a36];
    const b = new GeoBatch();
    for (const [bx, by, bz, br] of L.crown) {
      if (rng() < 0.3) continue;
      b.addFn(unit.sphereMid, shaded(pick(ambers), 0x7a3a1a, -0.9, 1.0), [P.x + bx * 1.05, by + 0.1, P.z + bz * 1.05], [rng(), rng(), rng()], [br * 0.62, br * 0.5, br * 0.62]);
    }
    for (let i = 0; i < 9; i++) {
      const a = rng() * 6.28;
      const rr = 0.8 + rng() * 1.0;
      b.addFn(unit.sphereLo, shaded(pick(ambers), 0x7a3a1a, -0.9, 1.0), [P.x + Math.cos(a) * rr, 3.1 + rng() * 1.3, P.z + Math.sin(a) * rr], [rng(), rng(), 0], [0.26, 0.2, 0.26]);
    }
    out.crownBatch = b; // (meshed with the pear crown's own material, which fades in a hole round a cat: see attachCrown)
  }

  // ---------------- the other shed: the last square of sun on the shelf, the gap under the door, one green eye ----------------
  {
    const S = T.shelf;
    const A = L.allot;
    const sunTex = texOf(64, 64, (c) => {
      const gr = c.createLinearGradient(0, 0, 64, 64);
      gr.addColorStop(0, 'rgba(255,214,140,0.95)');
      gr.addColorStop(1, 'rgba(255,170,90,0.7)');
      c.fillStyle = gr;
      c.fillRect(6, 6, 52, 52);
    }, { aniso: 1 });
    const sq = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.34), new THREE.MeshBasicMaterial({ map: sunTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
    sq.rotation.x = -Math.PI / 2;
    sq.position.set(S.x - 0.05, S.y + 0.004, S.z);
    sq.renderOrder = 3;
    allotRoot.add(sq);
    // the beam from the window to it: a soft additive slab
    const beamTex = texOf(32, 64, (c) => {
      const gr = c.createLinearGradient(0, 0, 32, 0);
      gr.addColorStop(0, 'rgba(255,210,140,0)');
      gr.addColorStop(0.5, 'rgba(255,210,140,0.5)');
      gr.addColorStop(1, 'rgba(255,210,140,0)');
      c.fillStyle = gr;
      c.fillRect(0, 0, 32, 64);
    }, { aniso: 1 });
    const beam = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 2.0), new THREE.MeshBasicMaterial({ map: beamTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, side: THREE.DoubleSide }));
    beam.position.set(S.x + 0.2, 1.3, (A.shed.z - A.shed.hd + S.z) / 2);
    beam.rotation.set(0.95, 0, 0);
    beam.renderOrder = 3;
    allotRoot.add(beam);
    // the gap under the door: a dark slot along the foot of the leaf (seen only once the door is shut)
    const z0 = A.shed.z - A.shed.hd;
    const D = A.shedDoor;
    const slot = new THREE.Mesh(new THREE.BoxGeometry(D.hw * 2 - 0.1, 0.07, 0.02), new THREE.MeshBasicMaterial({ color: 0x0b0a0c }));
    slot.position.set(D.x, 0.142, z0 - 0.072);
    slot.visible = false;
    allotRoot.add(slot);
    // one green eye in the dark of the gap (his: pale green, a black slit), which can blink
    const eye = new THREE.Group();
    const eb = new GeoBatch();
    eb.add(unit.sphereLo, 0xd3e36f, [0, 0, 0], [0, 0, 0], [0.026, 0.017, 0.006]);
    eb.add(unit.sphereLo, 0x0d0d10, [0, 0, 0.003], [0, 0, 0], [0.0055, 0.015, 0.004]);
    eb.add(unit.sphereTiny, 0xffffff, [-0.008, 0.006, 0.006], [0, 0, 0], [0.004, 0.004, 0.002]);
    const em = eb.mesh(new THREE.MeshBasicMaterial({ vertexColors: true }));
    eye.add(em);
    eye.position.set(D.x + 0.42, 0.142, z0 - 0.097); // (just proud of the dark slot, so that all of it shows)
    eye.rotation.y = Math.PI; // (looking straight out of the gap, at the one lying at it)
    eye.visible = false;
    allotRoot.add(eye);
    const ey = { open: 1, target: 1 };
    out.updaters.push((dt) => {
      ey.open += (ey.target - ey.open) * Math.min(1, dt * 7);
      eye.scale.set(2.05, 2.05 * Math.max(0.05, ey.open), 2.05); // (big enough to read in the close view of the gap, on a phone)
    });
    out.shed = {
      sun: sq,
      beam,
      slot,
      eye,
      /** the square of sun (0 = gone): the beam fades with it */
      setSun(k) {
        sq.material.opacity = k;
        beam.material.opacity = k * 0.45;
        sq.visible = beam.visible = k > 0.01;
      },
      /** his eye at the gap (on/off), and a slow blink of it (resolves when it has opened again) */
      showEye(on, x = null) {
        eye.visible = on;
        if (x !== null) eye.position.x = x;
        ey.open = ey.target = on ? 1 : 0;
      },
      async blinkEye(wait) {
        ey.target = 0.05;
        await wait(0.9);
        await wait(0.5);
        ey.target = 1;
        await wait(0.8);
      },
    };
    out.shed.setSun(0);
  }

  // ---------------- inside the other shed, at night: his things (the flowerpot, a bag of compost, the lawnmower), the cold square on the
  // shelf where the sun was, a pale square of moon on the floor from the window, and the thin line of light under the door ----------------
  {
    const S = T.shelf;
    const A = L.allot;
    const z0 = A.shed.z - A.shed.hd;
    const z1 = A.shed.z + A.shed.hd;
    const fy = 0.13; // (the shed's floor)
    const b = new GeoBatch();
    // the lawnmower: an old push mower, green deck, black wheels, its handle up toward the door
    const mx = A.shed.x + 0.66;
    const mz = A.shed.z - 0.28;
    b.rbox(0.44, 0.15, 0.5, 0x3f7550, [mx, fy + 0.13, mz], undefined, undefined, 0.04);
    b.rbox(0.36, 0.08, 0.18, 0x2f5a3c, [mx, fy + 0.23, mz - 0.12], undefined, undefined, 0.03);
    for (const sx of [-1, 1]) for (const dz of [-0.2, 0.2]) b.add(cyl(0.085, 0.085, 0.05, 16), 0x22252a, [mx + sx * 0.25, fy + 0.085, mz + dz], [0, 0, Math.PI / 2]);
    for (const sx of [-1, 1]) rod(b, [mx + sx * 0.17, fy + 0.2, mz + 0.18], [mx + sx * 0.15, fy + 0.8, mz + 0.5], 0.018, 0x7f8a92, 5);
    b.add(cyl(0.022, 0.022, 0.36, 8), 0x2a2a2e, [mx, fy + 0.81, mz + 0.51], [0, 0, Math.PI / 2]);
    // a big flowerpot on the floor inside the door, upside down (he has sat on it)
    const px = A.shed.x - 0.82;
    const pz = z0 + 0.4;
    b.add(cyl(0.12, 0.17, 0.26, 18), 0xc46a42, [px, fy + 0.13, pz]);
    b.add(new THREE.TorusGeometry(0.125, 0.025, 8, 20), 0xb85e38, [px, fy + 0.235, pz], [Math.PI / 2, 0, 0]);
    // a bag of compost, slumped against the back wall under the shelf, with its printed label
    const bx = A.shed.x - 0.12;
    const bz = z1 - 0.3;
    ball(b, 0x3c5a3a, 0x24361f, bx, fy + 0.22, bz, 0.25, 0.24, 0.15, unit.sphereMid);
    b.rbox(0.26, 0.14, 0.02, 0xe9dfc2, [bx, fy + 0.26, bz - 0.14], [0.12, 0, 0], undefined, 0.01);
    b.box(0.18, 0.03, 0.022, 0xc0543a, [bx, fy + 0.29, bz - 0.15], [0.12, 0, 0]);
    const things = meshOf(b, lambert(), { name: 'allotShed', cast: true, receive: true });
    allotRoot.add(things);
    // the cold square: where the sun was on the shelf, the boards pale and blue now
    const cold = new THREE.Mesh(new THREE.PlaneGeometry(0.48, 0.32), new THREE.MeshBasicMaterial({ color: 0xa8bce6, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    cold.rotation.x = -Math.PI / 2;
    cold.position.set(S.x - 0.05, S.y + 0.003, S.z);
    cold.renderOrder = 3;
    allotRoot.add(cold);
    // the moon through the window, on the floor
    const moonSq = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.42), new THREE.MeshBasicMaterial({ color: 0x8ea4d8, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    moonSq.rotation.x = -Math.PI / 2;
    moonSq.position.set(A.shed.x + 0.8, fy + 0.004, z0 + 0.95);
    moonSq.renderOrder = 3;
    allotRoot.add(moonSq);
    // the line of light under the door, inside: thin, along the floor
    const line = new THREE.Mesh(new THREE.PlaneGeometry(A.shedDoor.hw * 2 - 0.08, 0.1), new THREE.MeshBasicMaterial({ color: 0xffd8a0, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    line.rotation.x = -Math.PI / 2;
    line.position.set(A.shedDoor.x, fy + 0.004, z0 + 0.1);
    line.renderOrder = 3;
    allotRoot.add(line);
    const k = { cold: 0, moon: 0, line: 0 };
    out.inside = {
      things,
      cold,
      moonSq,
      line,
      /** the night inside: cold (0..1), moon (0..1), line (0..1: the light under the door; it brightens when the torch is outside) */
      set(o) {
        Object.assign(k, o);
        cold.material.opacity = 0.32 * k.cold;
        moonSq.material.opacity = 0.32 * k.moon;
        line.material.opacity = 0.8 * k.line;
        cold.visible = k.cold > 0.01;
        moonSq.visible = k.moon > 0.01;
        line.visible = k.line > 0.01;
      },
    };
    out.inside.set({ cold: 0, moon: 0, line: 0 });
  }

  // ---------------- the dark inside the greenhouse (shown while she looks in: the house made of sun, with no sun left in it) ----------------
  {
    const G = L.allot.greenhouse;
    const dark = new THREE.Mesh(
      new THREE.BoxGeometry(G.hw * 2 - 0.16, G.h - 0.12, G.hd * 2 - 0.16),
      new THREE.MeshBasicMaterial({ color: 0x0b0d16, transparent: true, opacity: 0, depthWrite: false })
    );
    dark.position.set(G.x, (G.h - 0.12) / 2 + 0.02, G.z);
    dark.renderOrder = 4;
    dark.visible = false;
    dark.name = 'ghDark';
    allotRoot.add(dark);
    const st = { k: 0, goal: 0 };
    out.ghDark = {
      mesh: dark,
      /** on: the inside goes dark (eases) */
      show(on) {
        st.goal = on ? 1 : 0;
      },
      reset() {
        st.k = st.goal = 0;
        dark.visible = false;
      },
    };
    out.updaters.push((dt) => {
      st.k += (st.goal - st.k) * Math.min(1, dt * 3);
      dark.material.opacity = 0.7 * st.k;
      dark.visible = st.k > 0.01;
    });
  }

  // ---------------- the dent in the washing (where he was), and one of his hairs on the bench ----------------
  {
    const B = L.summer.laundryBasket;
    const d = new GeoBatch();
    // a hollow in the top of the heap: a shadowed oval with a lighter lip round it
    ball(d, 0xd8d4c6, 0xbab4a2, 0, 0, 0, 0.24, 0.02, 0.19, unit.sphereMid);
    ball(d, 0xa8a294, 0x99927f, 0, 0.006, 0, 0.17, 0.016, 0.13, unit.sphereMid);
    const dent = meshOf(d, lambert(), { name: 'washingDent', cast: false });
    dent.position.set(B.x + 0.02, 0.735, B.z - 0.02);
    root.add(dent);
    const h = new GeoBatch();
    rod(h, [-0.07, 0, 0], [0, 0, 0.01], 0.0045, 0x18181e, 3);
    rod(h, [0, 0, 0.01], [0.07, 0, 0.0], 0.0045, 0xf4f2ea, 3);
    const hair = meshOf(h, lambert(), { name: 'hair', cast: false });
    hair.position.set(L.bench.x + 0.08, 0.574, L.bench.z - 0.25);
    hair.rotation.y = 0.4;
    root.add(hair);
    out.hair = hair;
  }

  /** the thin autumn crown, meshed with the summer crown's own material (it fades in a round hole wherever it would hide a cat) */
  out.attachCrown = () => {
    if (out.crown) return;
    out.crown = out.crownBatch.mesh(game.summerGarden.tree.crown.mat, { cast: true, receive: true });
    out.crown.name = 'autumnCrown';
    out.crown.userData.fades = true;
    root.add(out.crown);
  };
  out.update = (dt) => {
    // (the garden half can be culled while the camera is in the allotments: the allotment half's pieces, his eye in the gap among
    // them, still run)
    if (!root.visible && !(allotRoot.visible && game.allot.root.visible)) return;
    const t = game.time;
    for (const u of out.updaters) u(dt, t);
  };
  out.show = (on) => {
    root.visible = on;
    allotRoot.visible = on;
    out.falling.visible = on;
    if (!on) out.moon.mesh.visible = false;
  };
  out.reset = () => {
    out.burst.clear();
    out.conker.reset();
    out.shed.setSun(0);
    out.shed.showEye(false);
    out.shed.slot.visible = false;
    out.leafPile.group.scale.set(1, 1, 1);
    out.leafPile.k = 1;
    out.cobweb.k = 0;
    out.hair.visible = true;
    out.ghDark.reset();
    out.inside.set({ cold: 0, moon: 0, line: 0 });
    out.tuft.wear(null);
    out.wind = 0.5;
  };
  return out;
}
