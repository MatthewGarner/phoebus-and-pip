import * as THREE from 'three';
import { GeoBatch, lambert, unit, mulberry, clamp } from '../util/geo.js';
import { LAYOUT as L } from './layout.js';
import { meshOf, ball, shaded, rod, texOf, occluder } from './art.js';
import { buildHedgehog } from './hedgehog.js';

const rng = mulberry(2402);
const R = (a, b) => a + rng() * (b - a);
const W = () => L.winter;
const PI = Math.PI;

/** the snow, everywhere it lies: never pure white (a phone in a white scene glares); a little blue in the hollows, a little warm on top */
export const SNOW = { top: 0xeef1f6, shade: 0xc6d0e2, deep: 0xaeb9d2 };

/**
 * Snow on every top surface, in the shader. A shared uniform turns it on (1 in Winter) and off (0: every other season looks exactly as
 * it was built). Whatever faces up turns to soft snow (with a slightly uneven edge, so that a fence rail or a roof is lined, not
 * painted); greens go to a dull winter blue-green; nothing else changes. Patched into a material's shader once, alongside Autumn's tint.
 */
export const WINTER = { value: 0 };
export function wintrise(mat, { amount = 1, plants = 1 } = {}) {
  if (!mat || mat.userData.wintrised || mat.isMeshBasicMaterial || mat.transparent) return;
  mat.userData.wintrised = true;
  const prev = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey ? mat.customProgramCacheKey.bind(mat) : () => '';
  mat.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    sh.uniforms.uWin = WINTER;
    sh.vertexShader = 'varying vec3 vWinN;\nvarying vec3 vWinP;\n' + sh.vertexShader
      .replace(
        '#include <defaultnormal_vertex>',
        `#include <defaultnormal_vertex>
  {
    vec3 wn0 = objectNormal;
    #ifdef USE_INSTANCING
      wn0 = mat3(instanceMatrix) * wn0;
    #endif
    vWinN = normalize(mat3(modelMatrix) * wn0);
  }`
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
  {
    vec4 wp0 = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
      wp0 = instanceMatrix * wp0;
    #endif
    vWinP = (modelMatrix * wp0).xyz;
  }`
      );
    sh.fragmentShader = 'uniform float uWin;\nvarying vec3 vWinN;\nvarying vec3 vWinP;\n' + sh.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
  if (uWin > 0.0) {
    vec3 c = diffuseColor.rgb;
    float gr = clamp((c.g - max(c.r, c.b)) * 3.2, 0.0, 1.0);
    float lum = dot(c, vec3(0.3, 0.59, 0.11));
    c = mix(c, vec3(0.22, 0.3, 0.3) + lum * 0.35, gr * ${plants.toFixed(2)} * uWin);
    float wob = sin(vWinP.x * 7.1 + sin(vWinP.z * 5.3)) * sin(vWinP.z * 6.7 + vWinP.y * 4.0) * 0.12;
    float up = smoothstep(0.42, 0.72, normalize(vWinN).y + wob);
    float lo = sin(vWinP.x * 0.9 + sin(vWinP.z * 0.6) * 1.5) * sin(vWinP.z * 0.8 + 1.3);
    vec3 sn = mix(vec3(0.905, 0.925, 0.96), vec3(0.94, 0.95, 0.965), 0.5 + 0.5 * lo);
    diffuseColor.rgb = mix(c, sn, up * uWin * ${amount.toFixed(2)});
  }`
    );
  };
  mat.customProgramCacheKey = () => prevKey() + '|winter' + amount + plants;
  mat.needsUpdate = true;
}

/** soft snow material for Winter's own heaps and caps (lit, receives the long blue shadows) */
const snowMat = () => lambert();
const snowBall = (b, x, y, z, sx, sy, sz, geo = unit.sphereMid, rot = [0, 0, 0]) => ball(b, SNOW.top, SNOW.shade, x, y, z, sx, sy, sz, geo, rot);

/**
 * WINTER's own pieces on the shared map (Summer's garden and allotments are re-dressed around them in world/dressing.js): soft drifts
 * along the fences and the house, the snowman, the bird table, the frozen trough, the drift at the foot of the doorstep, the snow on
 * the flagstone, the cushion of snow on the bench, a hump over the sleeping sprinkler, icicles, Conker and his drift of leaves, falling
 * snow, breath, pawprints that stay, and dents in the snow where somebody sat. Built once, shown only in Winter.
 */
export function buildWinterGarden(game) {
  const { scene } = game;
  const root = new THREE.Group();
  root.name = 'winterGarden';
  root.visible = false;
  scene.add(root);
  const allotRoot = new THREE.Group();
  allotRoot.name = 'winterAllot';
  allotRoot.visible = false;
  game.allot.root.add(allotRoot);
  const out = { root, allotRoot, updaters: [], on: false, occluders: [] };
  const mat = snowMat();

  // ---------------- drifts along the fences, the house wall, the shed and the far fence (one mesh; soft, lumpy, low) ----------------
  {
    const b = new GeoBatch();
    const along = (x0, z0, x1, z1, n, h, w, inward) => {
      for (let i = 0; i <= n; i++) {
        const u = i / n;
        const x = x0 + (x1 - x0) * u + inward[0] * R(0, 0.08);
        const z = z0 + (z1 - z0) * u + inward[1] * R(0, 0.08);
        const s = R(0.75, 1.25);
        snowBall(b, x, 0, z, w * s * (inward[0] ? 1 : 1.6), h * s, w * s * (inward[1] ? 1 : 1.6), unit.sphereLo);
      }
    };
    along(-6.92, -11.4, -6.92, 11.6, 34, 0.2, 0.42, [1, 0]);
    along(6.92, -11.4, 6.92, 11.6, 34, 0.2, 0.42, [-1, 0]);
    // (the far fence's: stopping short of the hole either side, so that the way through it is clear)
    along(-6.7, 11.9, 0.42, 11.9, 11, 0.17, 0.36, [0, -1]);
    along(3.05, 11.9, 6.7, 11.9, 5, 0.17, 0.36, [0, -1]);
    along(-6.6, -11.92, -2.9, -11.92, 6, 0.16, 0.34, [0, 1]);
    along(2.9, -11.92, 6.6, -11.92, 6, 0.16, 0.34, [0, 1]);
    // round the bottom of the shed (not across its door: the step) and the pear tree's foot
    along(-6.1, 9.0, -3.2, 9.0, 5, 0.12, 0.26, [0, -1]);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * PI * 2;
      snowBall(b, L.tree.x + Math.cos(a) * 0.42, 0, L.tree.z + Math.sin(a) * 0.42, 0.26, 0.11, 0.26, unit.sphereLo);
    }
    const m = meshOf(b, mat, { name: 'winterDrifts', cast: false, receive: true });
    root.add(m);
    // the allotments' edges
    const b2 = new GeoBatch();
    const along2 = (x0, z0, x1, z1, n, h, w) => {
      for (let i = 0; i <= n; i++) {
        const u = i / n;
        const s = R(0.75, 1.25);
        snowBall(b2, x0 + (x1 - x0) * u, 0, z0 + (z1 - z0) * u, w * s, h * s, w * s * 1.5, unit.sphereLo);
      }
    };
    along2(-6.92, 12.4, -6.92, 35.6, 30, 0.2, 0.4);
    along2(6.92, 12.4, 6.92, 35.6, 30, 0.2, 0.4);
    const m2 = meshOf(b2, mat, { name: 'winterDrifts', cast: false, receive: true });
    allotRoot.add(m2);
  }

  // ---------------- the snowman: three soft balls, coal eyes, a carrot (which comes out), stick arms, a knitted scarf ----------------
  {
    const S = W().snowman;
    const g = new THREE.Group();
    g.position.set(S.x, 0, S.z);
    g.rotation.y = Math.PI - 0.35; // (he faces the house: the way everybody comes down the garden)
    root.add(g);
    const b = new GeoBatch();
    snowBall(b, 0, 0.36, 0, 0.5, 0.42, 0.5, unit.sphereHi);
    snowBall(b, 0, 0.92, 0, 0.36, 0.32, 0.36, unit.sphereHi);
    snowBall(b, 0, 1.36, 0, 0.25, 0.24, 0.25, unit.sphereHi);
    // coal: two eyes and a little smile, and three buttons
    for (const s of [-1, 1]) ball(b, 0x30302e, 0x1a1a1a, s * 0.085, 1.42, 0.215, 0.028, 0.028, 0.02, unit.sphereLo);
    for (let i = 0; i < 5; i++) {
      const a = -0.55 + (i / 4) * 1.1;
      ball(b, 0x30302e, 0x1a1a1a, Math.sin(a) * 0.11, 1.29 - Math.cos(a) * 0.035 + 0.035, 0.225 - Math.abs(Math.sin(a)) * 0.04, 0.016, 0.016, 0.014, unit.sphereLo);
    }
    for (let i = 0; i < 3; i++) ball(b, 0x30302e, 0x1a1a1a, 0, 0.82 + i * 0.13, 0.35 - i * 0.025, 0.026, 0.026, 0.02, unit.sphereLo);
    // the scarf: a soft red ring with a hanging end
    b.addFn(new THREE.TorusGeometry(0.235, 0.055, 8, 20), shaded(0xd04a3a, 0x9a2c26, -1, 1), [0, 1.16, 0], [PI / 2, 0, 0], [1, 1, 0.8]);
    b.addFn(unit.sphereMid, shaded(0xd04a3a, 0x9a2c26, -1, 1), [0.14, 1.0, 0.2], [0.2, 0, 0.35], [0.06, 0.16, 0.035]);
    // stick arms (with twiggy fingers)
    for (const s of [-1, 1]) {
      rod(b, [s * 0.3, 0.98, 0], [s * 0.72, 1.24, 0.04], 0.018, 0x6a4a32, 5, 0.011);
      rod(b, [s * 0.6, 1.17, 0.03], [s * 0.7, 1.33, 0.06], 0.009, 0x6a4a32, 4, 0.006);
      rod(b, [s * 0.64, 1.19, 0.03], [s * 0.8, 1.22, 0.02], 0.009, 0x6a4a32, 4, 0.006);
    }
    const smMat = lambert();
    const body = meshOf(b, smMat, { name: 'snowman', cast: true, receive: true });
    g.add(body);
    const cb = new GeoBatch();
    cb.addFn(new THREE.ConeGeometry(0.035, 0.2, 10), shaded(0xf08a2a, 0xc0601c, -1, 1), [0, 0, 0.1], [PI / 2, 0, 0]);
    const carrot = meshOf(cb, lambert(), { name: 'snowmanCarrot', cast: true, receive: true });
    out.occluders.push(occluder('snowman', [[S.x - 0.55, 0, S.z - 0.55, S.x + 0.55, 1.62, S.z + 0.55]], [smMat, carrot.material]));
    carrot.position.set(0, 1.35, 0.225);
    g.add(carrot);
    const home = carrot.position.clone();
    out.snowman = {
      group: g,
      carrot,
      x: S.x,
      z: S.z,
      /** 0: in his face; 1: in a cat's paws (put back slightly wrong: `wrong`) */
      setCarrot(k, wrong = 0) {
        carrot.position.copy(home).add(new THREE.Vector3(0.05 * wrong, -0.04 * wrong + 0.12 * k, 0.35 * k));
        carrot.rotation.set(0.5 * k - 0.25 * wrong, 0.45 * wrong, 0.6 * k);
      },
      reset() {
        this.setCarrot(0, 0);
      },
    };
  }

  // ---------------- the bird table: a post, a tray with seed on it, a little roof (snow on top of all of it, by the shader) ----------------
  {
    const T = W().birdTable;
    const b = new GeoBatch();
    rod(b, [T.x, 0, T.z], [T.x, T.top, T.z], 0.045, 0x8a6a4a, 6, 0.04);
    for (const a of [0, PI / 2, PI, -PI / 2]) rod(b, [T.x + Math.sin(a) * 0.22, 0.0, T.z + Math.cos(a) * 0.22], [T.x, 0.28, T.z], 0.025, 0x7a5a3a, 5);
    b.rbox(0.52, 0.05, 0.42, 0x9a7650, [T.x, T.top, T.z], undefined, undefined, 0.015);
    for (const [dx, dz] of [[-0.24, 0], [0.24, 0], [0, -0.19], [0, 0.19]]) b.rbox(dz ? 0.52 : 0.03, 0.05, dz ? 0.03 : 0.42, 0x8a6a46, [T.x + dx, T.top + 0.04, T.z + dz], undefined, undefined, 0.01);
    for (let i = 0; i < 26; i++) ball(b, 0xd8b878, 0xa88a50, T.x + R(-0.19, 0.19), T.top + 0.035, T.z + R(-0.15, 0.15), 0.016, 0.01, 0.014, unit.sphereTiny);
    // the roof on two posts
    for (const dx of [-0.22, 0.22]) rod(b, [T.x + dx, T.top, T.z], [T.x + dx, T.top + 0.32, T.z], 0.016, 0x8a6a46, 5);
    for (const s of [-1, 1]) b.rbox(0.62, 0.035, 0.32, 0x7a5644, [T.x, T.top + 0.39, T.z + s * 0.13], [s * 0.5, 0, 0], undefined, 0.012);
    const m = meshOf(b, lambert(), { name: 'birdTable', cast: true, receive: true });
    root.add(m);
    out.occluders.push(occluder('birdTable', [[T.x - 0.5, 0, T.z - 0.45, T.x + 0.5, T.top + 0.5, T.z + 0.45]], [m.material]));
    out.birdTable = { mesh: m, x: T.x, z: T.z, top: T.top };
  }

  // ---------------- the drift at the foot of the doorstep (Pip goes in up to her chin), and the hole she leaves ----------------
  {
    const D = W().drift;
    const b = new GeoBatch();
    snowBall(b, 0, 0, 0, D.r, D.h, D.r * 0.9, unit.sphereHi);
    snowBall(b, 0.3, 0, 0.2, D.r * 0.6, D.h * 0.7, D.r * 0.55, unit.sphereMid);
    snowBall(b, -0.28, 0, -0.1, D.r * 0.55, D.h * 0.65, D.r * 0.5, unit.sphereMid);
    const m = meshOf(b, mat, { name: 'winterDrift', cast: true, receive: true });
    m.position.set(D.x, 0, D.z);
    root.add(m);
    const hole = new THREE.Mesh(new THREE.CircleGeometry(0.17, 20), new THREE.MeshBasicMaterial({ color: 0x8a98bd, transparent: true, opacity: 0.55, depthWrite: false }));
    hole.rotation.x = -PI / 2;
    hole.scale.set(1, 1.2, 1);
    hole.position.set(D.x, D.h - 0.005, D.z);
    hole.visible = false;
    root.add(hole);
    out.drift = { mesh: m, hole, x: D.x, z: D.z, top: D.h };
  }

  // ---------------- the flagstone, under the snow; and the flagstone dug out (a square of grey stone, snow heaped round it) ----------------
  {
    const F = W().flagMound;
    const b = new GeoBatch();
    snowBall(b, 0, 0, 0, F.r, F.h, F.r * 0.95, unit.sphereMid);
    const mound = meshOf(b, mat, { name: 'flagMound', cast: false, receive: true });
    mound.position.set(F.x, 0.04, F.z);
    root.add(mound);
    const sb = new GeoBatch();
    sb.rbox(0.62, 0.06, 0.62, 0xa8a49a, [0, 0.03, 0], [0, 0.2, 0], undefined, 0.02);
    const stone = meshOf(sb, lambert(), { name: 'flagDug', cast: false, receive: true });
    stone.position.set(F.x, 0.045, F.z);
    stone.visible = false;
    root.add(stone);
    // the snow he dug out, thrown up round the edges in soft overlapping heaps (the same snow as the drifts: never a grey disc)
    const hb = new GeoBatch(), banks = [];
    const heap = (x,z,w,h,d) => {
      banks.push({ x, z, w, h, d });
      snowBall(hb, x, 0, z, w, h, d, unit.sphereMid);
    };
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * PI * 2 + 0.3 + R(-0.12, 0.12);
      const r = R(0.5, 0.6);
      const s = R(0.8, 1.25);
      heap(Math.cos(a)*r, Math.sin(a)*r, .2*s, .13*s, .17*s);
    }
    // (more on the side he dug from, toward the lawn: it went behind him)
    for (let i = 0; i < 5; i++) heap(R(.45,.8), R(-.25,.45), R(.14,.22), R(.1,.17), R(.14,.2));
    const heaps = meshOf(hb, mat, { name: 'flagHeaps', cast: true, receive: true });
    heaps.position.set(F.x, 0.04, F.z);
    stone.add(heaps);
    heaps.position.set(0, 0, 0);
    out.flag = {
      mound,
      stone,
      x: F.x,
      z: F.z,
      /** 0: buried; 1: dug out */
      dig(k) {
        mound.scale.set(1 + 0.25 * k, Math.max(0.02, 1 - k), 1 + 0.25 * k);
        mound.visible = k < 0.98;
        stone.visible = k > 0.35;
        stone.scale.setScalar(0.6 + 0.4 * Math.min(1, k));
      },
    };
    out.flag.dig(0);
    // The snow shrinks as he digs, and its edges become little banks.
    // Register their actual profiles so a planted paw rides the changing
    // surface rather than disappearing into the snow down to the stone.
    game.world.bumps.push((x,z) => {
      if (!out.on || Math.abs(x-F.x) > 1.1 || Math.abs(z-F.z) > 1) return 0;
      const dx = x-F.x, dz = z-F.z;
      let y = 0;
      if (mound.visible) {
        const q = (dx*dx + (dz/.95)**2) / (F.r*mound.scale.x)**2;
        if (q < 1) y = mound.position.y + F.h*mound.scale.y*Math.sqrt(1-q);
      }
      if (stone.visible) {
        const k = stone.scale.x, u = dx/k, v = dz/k;
        if (Math.max(Math.abs(u),Math.abs(v)) < .34) y = Math.max(y,stone.position.y+.06*k);
        for (const b of banks) {
          const q = ((u-b.x)/b.w)**2 + ((v-b.z)/b.d)**2;
          if (q < 1) y = Math.max(y,stone.position.y+k*b.h*Math.sqrt(1-q));
        }
      }
      return y;
    });
  }

  // ---------------- the cushion of snow on the bench; the cat-shaped hole he leaves in it ----------------
  {
    const B = L.bench;
    const b = new GeoBatch();
    for (let i = 0; i < 5; i++) snowBall(b, R(-0.04, 0.04), 0, -0.72 + i * 0.36, 0.22, 0.07, 0.24, unit.sphereLo);
    const cushion = meshOf(b, mat, { name: 'benchSnow', cast: false, receive: true });
    cushion.position.set(B.x + 0.05, 0.56, B.z);
    root.add(cushion);
    // the hole: a soft blue cat-shaped dent (a canvas decal: round body, a head, two ears, a tail curled round)
    const tex = texOf(128, 128, (g2) => {
      g2.clearRect(0, 0, 128, 128);
      g2.fillStyle = 'rgba(120,138,182,0.85)';
      g2.beginPath();
      g2.ellipse(64, 74, 30, 36, 0, 0, PI * 2);
      g2.fill();
      g2.beginPath();
      g2.arc(64, 30, 18, 0, PI * 2);
      g2.fill();
      g2.beginPath();
      g2.moveTo(48, 22);
      g2.lineTo(50, 4);
      g2.lineTo(60, 16);
      g2.moveTo(80, 22);
      g2.lineTo(78, 4);
      g2.lineTo(68, 16);
      g2.fill();
      g2.lineWidth = 9;
      g2.strokeStyle = 'rgba(120,138,182,0.85)';
      g2.beginPath();
      g2.arc(58, 96, 30, 0.2, 2.2);
      g2.stroke();
    });
    const hole = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    hole.rotation.set(-PI / 2, 0, PI / 2);
    hole.position.set(B.x + 0.16, 0.632, B.z); // (where he sits: the front of the seat)
    hole.visible = false;
    root.add(hole);
    out.bench = { cushion, hole, show: (on) => (hole.visible = on) };
  }

  // ---------------- the sprinkler, asleep under a hump of snow (the nozzle peeks out) ----------------
  {
    const S = L.sprinkler;
    const b = new GeoBatch();
    snowBall(b, 0, 0, 0, 0.5, 0.3, 0.48, unit.sphereMid);
    snowBall(b, 0.18, 0, 0.12, 0.3, 0.22, 0.3, unit.sphereLo);
    const m = meshOf(b, mat, { name: 'sprinklerSnow', cast: true, receive: true });
    m.position.set(S.x, 0, S.z);
    root.add(m);
    out.sprinklerHump = m;
  }

  // ---------------- the gap under the garden shed (its floor stands on bearers: the dark under it, along the front) ----------------
  {
    const U = W().underShed;
    const gap = new THREE.Mesh(
      new THREE.PlaneGeometry(1.7, 0.2),
      new THREE.MeshBasicMaterial({ color: 0x1a2228, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
    );
    gap.position.set(U.x - 0.75, 0.13, L.shed.z - L.shed.hd - 0.06);
    gap.rotation.y = PI; // (it faces the house, as the shed's front does)
    root.add(gap);
    out.shedGap = gap;
  }

  // ---------------- the trough, frozen: a slab of pale ice with a few bubbles caught in it ----------------
  {
    const T = L.trough;
    const ice = new THREE.Mesh(
      new THREE.BoxGeometry(T.hw * 2 - 0.12, 0.03, T.hd * 2 - 0.12),
      new THREE.MeshPhongMaterial({ color: 0xc8dcec, shininess: 80, specular: 0x8899aa, transparent: true, opacity: 0.92 })
    );
    ice.position.set(T.x, T.water + 0.015, T.z);
    ice.receiveShadow = true;
    root.add(ice);
    const b = new GeoBatch();
    for (let i = 0; i < 9; i++) ball(b, 0xf4f8fc, 0xdde8f2, T.x + R(-0.4, 0.4), T.water + 0.032, T.z + R(-0.85, 0.85), R(0.012, 0.03), 0.004, R(0.012, 0.03), unit.sphereLo);
    const bub = meshOf(b, lambert(), { name: 'iceBubbles', cast: false, receive: false });
    root.add(bub);
    out.ice = ice;
  }

  // ---------------- icicles: a row along the shed's eave, and THE icicle, hanging from the window sill, where a cat can reach it ----------------
  {
    const icMat = new THREE.MeshPhongMaterial({ color: 0xdfeaf4, shininess: 100, specular: 0xbbccdd, transparent: true, opacity: 0.9 });
    const b = new GeoBatch();
    const ex = L.shed.x + L.shed.hw + 0.36;
    for (let i = 0; i < 9; i++) {
      const z = L.shed.z - L.shed.hd + 0.05 + i * 0.36 + R(-0.06, 0.06);
      const len = R(0.08, 0.26);
      b.add(new THREE.ConeGeometry(0.022, len, 6), 0xffffff, [ex, 2.12 - len / 2, z], [PI, 0, 0]);
    }
    const row = new THREE.Mesh(b.geometry(), icMat);
    root.add(row);
    const I = W().icicle;
    const one = new THREE.Group();
    one.position.set(I.x, I.y, I.z);
    root.add(one);
    const ic = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.42, 8), icMat);
    ic.rotation.x = PI;
    ic.position.y = -0.21;
    one.add(ic);
    out.icicle = {
      group: one,
      x: I.x,
      y: I.y,
      z: I.z,
      tipY: I.y - 0.42,
      swing: 0,
      ring(k = 1) {
        this.swing = Math.max(this.swing, k);
      },
    };
    out.updaters.push((dt, t) => {
      const I2 = out.icicle;
      I2.swing = Math.max(0, I2.swing - dt * 0.7);
      one.rotation.z = Math.sin(t * 14) * 0.12 * I2.swing;
      one.rotation.x = Math.sin(t * 11 + 1) * 0.05 * I2.swing;
    });
  }

  // ---------------- Conker, under the bench, in the last of the leaves (and the leaves) ----------------
  {
    const C = W().conker;
    const lb = new GeoBatch();
    const LEAF = [0xa8642e, 0x8a5a34, 0xc07a3a, 0x7a5232, 0x9a6a3a];
    // (a low, flat bed of leaves round him, not over him: a hollow in the middle where he sits, nothing standing up in front of his face)
    for (let i = 0; i < 84; i++) {
      const a = R(0, PI * 2);
      const u = 0.36 + Math.sqrt(rng()) * 0.64;
      const x = C.x + Math.cos(a) * u * 0.46;
      const z = C.z + Math.sin(a) * u * 0.64;
      const y = 0.075 + (1 - u) * 0.05 + R(0, 0.012); // (on top of the snow, which lies 0.065 deep on the lawn)
      lb.addFn(unit.sphereTiny, shaded(LEAF[i % LEAF.length], 0x5a3a22, -1, 1), [x, y, z], [R(-0.18, 0.18), R(0, 6), R(-0.18, 0.18)], [0.04, 0.007, 0.058]);
    }
    for (let i = 0; i < 16; i++) {
      // (and a few under him, flat, for him to sit on)
      const a = R(0, PI * 2);
      const u = Math.sqrt(rng()) * 0.3;
      lb.addFn(unit.sphereTiny, shaded(LEAF[i % LEAF.length], 0x5a3a22, -1, 1), [C.x + Math.cos(a) * u * 0.46, 0.07, C.z + Math.sin(a) * u * 0.64], [R(-0.08, 0.08), R(0, 6), R(-0.08, 0.08)], [0.04, 0.006, 0.058]);
    }
    const leaves = meshOf(lb, lambert(), { name: 'conkerLeaves', cast: false, receive: true });
    root.add(leaves);
    out.leaves = leaves;
    out.conker = buildHedgehog(scene); // (in the scene itself, not the garden's root: he goes to the allotments, which the garden's culling hides)
    out.conker.group.visible = false;
    out.conker.setPos(C.x, C.z, PI / 2 + 0.25, 0.06);
  }

  // ---------------- the hollow at the side of the compost heap (his, by the law); a few wisps of steam over the heap ----------------
  {
    const Hh = W().hollow;
    const b = new GeoBatch();
    // A thawed patch, visible even in a still frame. Keep its scalloped
    // edge and last few leaves in the hollow's existing snow-free batch.
    const C = L.allot.compost;
    const x = C.x - Hh.x, z = C.z - Hh.z;
    ball(b, 0x79563d, 0x44342c, x, -.004, z, 1.38, .019, 1.6, unit.sphereMid);
    for (let i = 0; i < 18; i++) {
      const a = i * PI / 9;
      const dx = Math.cos(a), dz = Math.sin(a);
      ball(b, 0x855839, 0x503829, x + dx * 1.14, -.003, z + dz * 1.3,
        .29 + .11 * dx, .015, .33 + .1 * dz, unit.sphereLo);
      if (i % 3 === 0) ball(b, 0xbd8135, 0x7f4b29, x + dx * 1.27, .014, z + dz * 1.42,
        .078, .008, .042, unit.sphereTiny, [0, a, 0]);
    }
    // a soft dark scoop in the side of the heap (the heap is dark and has no snow on it: it makes its own warmth)
    ball(b, 0x4a3426, 0x2a1c14, 0, 0.02, 0, 0.26, 0.05, 0.22, unit.sphereMid);
    const m = meshOf(b, lambert(), { name: 'hollow', cast: false, receive: true });
    m.position.set(Hh.x, 0, Hh.z);
    allotRoot.add(m);
    out.hollow = { mesh: m, x: Hh.x, z: Hh.z };
  }

  // ---------------- falling snow: one draw call, the flakes wrap round a box that follows the camera ----------------
  {
    const N = 900;
    const geo = new THREE.BufferGeometry();
    const seed = new Float32Array(N * 3);
    const sz = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      seed[i * 3] = rng();
      seed[i * 3 + 1] = rng();
      seed[i * 3 + 2] = rng();
      sz[i] = R(0.6, 1.4);
    }
    geo.setAttribute('position', new THREE.BufferAttribute(seed, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sz, 1));
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uTime: { value: 0 }, uC: { value: new THREE.Vector3() }, uBox: { value: new THREE.Vector3(18, 9, 18) }, uScale: { value: 400 }, uK: { value: 1 } },
      vertexShader: `
        uniform float uTime; uniform vec3 uC; uniform vec3 uBox; uniform float uScale;
        attribute float aSize; varying float vA;
        void main() {
          vec3 s = position;
          float fall = uTime * (0.07 + 0.05 * s.x);
          vec3 q = vec3(s.x + sin(uTime * 0.6 + s.z * 30.0) * 0.012, s.y - fall, s.z + cos(uTime * 0.5 + s.x * 20.0) * 0.012);
          vec3 p = fract(q - vec3(uC.x / uBox.x, 0.0, uC.z / uBox.z)) - 0.5;
          vec3 w = vec3(uC.x + p.x * uBox.x, (p.y + 0.5) * uBox.y, uC.z + p.z * uBox.z);
          vec4 mv = modelViewMatrix * vec4(w, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = aSize * uScale * 0.03 / -mv.z;
          vA = smoothstep(0.5, 0.4, abs(p.y)) * smoothstep(0.0, 0.3, w.y);
        }`,
      fragmentShader: `
        uniform float uK; varying float vA;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.15, d) * vA * 0.85 * uK;
          if (a < 0.01) discard;
          gl_FragColor = vec4(0.97, 0.975, 1.0, a);
        }`,
    });
    const pts = new THREE.Points(geo, m);
    pts.frustumCulled = false;
    pts.renderOrder = 5;
    pts.name = 'snowfall';
    scene.add(pts);
    pts.visible = false;
    out.snowfall = { points: pts, mat: m };
    out.updaters.push((dt, t) => {
      m.uniforms.uTime.value = t;
      const c = game.cam.look || game.camera.position;
      m.uniforms.uC.value.set(c.x, 0, c.z);
      const h = game.renderer.domElement.height;
      m.uniforms.uScale.value = h;
    });
  }

  // ---------------- breath and puffs of snow: one small particle pool, one draw call ----------------
  {
    const N = 80;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(N * 3);
    const size = new Float32Array(N);
    const alpha = new Float32Array(N);
    const tint = new Float32Array(N);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
    geo.setAttribute('aTint', new THREE.BufferAttribute(tint, 1));
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uScale: { value: 400 } },
      vertexShader: `
        uniform float uScale; attribute float aSize; attribute float aAlpha; attribute float aTint; varying float vA; varying float vT;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = aSize * uScale / -mv.z;
          vA = aAlpha; vT = aTint;
        }`,
      fragmentShader: `
        varying float vA; varying float vT;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.05, d) * vA;
          if (a < 0.01) discard;
          gl_FragColor = vec4(mix(vec3(0.93, 0.95, 0.99), vec3(0.97, 0.98, 1.0), vT), a);
        }`,
    });
    const pts = new THREE.Points(geo, m);
    pts.frustumCulled = false;
    pts.renderOrder = 6;
    pts.name = 'breath';
    scene.add(pts);
    pts.visible = false;
    const P = [];
    for (let i = 0; i < N; i++) P.push({ life: 0, max: 1, x: 0, y: -10, z: 0, vx: 0, vy: 0, vz: 0, s0: 0, s1: 0, a0: 0, grav: 0, tint: 0 });
    let next = 0;
    const take = () => {
      const p = P[next];
      next = (next + 1) % N;
      return p;
    };
    out.puffs = {
      points: pts,
      /** a breath: from the mouth (x,y,z), out along (dx,dz), soft and quick to go */
      breath(x, y, z, dx, dz, k = 1) {
        for (let i = 0; i < 3; i++) {
          const p = take();
          const l = Math.hypot(dx, dz) || 1;
          p.x = x + (dx / l) * 0.03 * i;
          p.y = y + 0.005 * i;
          p.z = z + (dz / l) * 0.03 * i;
          p.vx = (dx / l) * (0.22 + 0.06 * i) * k + R(-0.03, 0.03);
          p.vz = (dz / l) * (0.22 + 0.06 * i) * k + R(-0.03, 0.03);
          p.vy = 0.05 + R(0, 0.04);
          p.life = 0;
          p.max = (1.1 + 0.25 * i) * (0.8 + 0.3 * k);
          p.s0 = 0.03 * k;
          p.s1 = (0.13 + 0.04 * i) * k;
          p.a0 = 0.42 * Math.min(1, 0.6 + 0.4 * k);
          p.grav = 0;
          p.tint = 0;
        }
      },
      /** a burst of snow (a paw in a drift, a kick, a cat coming out of a hole): n flecks thrown up and falling back */
      burst(x, y, z, n = 10, spread = 1, up = 1) {
        for (let i = 0; i < n; i++) {
          const p = take();
          const a = R(0, PI * 2);
          const sp = R(0.3, 1.0) * spread;
          p.x = x + R(-0.05, 0.05);
          p.y = y;
          p.z = z + R(-0.05, 0.05);
          p.vx = Math.cos(a) * sp;
          p.vz = Math.sin(a) * sp;
          p.vy = R(0.8, 1.8) * up;
          p.life = 0;
          p.max = R(0.6, 1.1);
          p.s0 = R(0.04, 0.07);
          p.s1 = p.s0 * 0.8;
          p.a0 = 0.95;
          p.grav = 4.2;
          p.tint = 1;
        }
      },
      clear() {
        for (const p of P) p.life = p.max = 1;
      },
    };
    out.updaters.push((dt) => {
      const h = game.renderer.domElement.height;
      m.uniforms.uScale.value = h * 0.62;
      for (let i = 0; i < N; i++) {
        const p = P[i];
        if (p.life < p.max) {
          p.life += dt;
          p.vy -= p.grav * dt;
          const drag = p.grav ? 0.4 : 1.6;
          p.vx *= 1 - Math.min(1, drag * dt);
          p.vz *= 1 - Math.min(1, drag * dt);
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.z += p.vz * dt;
          if (p.grav && p.y < 0.02) {
            p.y = 0.02;
            p.vx = p.vz = p.vy = 0;
          }
        }
        const u = clamp(p.life / p.max, 0, 1);
        pos[i * 3] = p.x;
        pos[i * 3 + 1] = p.life < p.max ? p.y : -50;
        pos[i * 3 + 2] = p.z;
        size[i] = p.s0 + (p.s1 - p.s0) * Math.sqrt(u);
        alpha[i] = p.life < p.max ? p.a0 * (p.grav ? 1 - u * u : Math.min(1, u * 6) * (1 - u) * (1 - u)) : 0;
        tint[i] = p.tint;
      }
      geo.attributes.position.needsUpdate = true;
      geo.attributes.aSize.needsUpdate = true;
      geo.attributes.aAlpha.needsUpdate = true;
      geo.attributes.aTint.needsUpdate = true;
    });
  }

  // ---------------- pawprints: instanced decals that stay; when the cap is reached the oldest fade away ----------------
  {
    const N = 1100;
    const tex = texOf(64, 64, (g2) => {
      g2.clearRect(0, 0, 64, 64);
      const pad = (x, y, rx, ry, a = 0) => {
        const gr = g2.createRadialGradient(x, y, 0, x, y, Math.max(rx, ry));
        gr.addColorStop(0, 'rgba(96,114,160,0.95)');
        gr.addColorStop(0.7, 'rgba(110,128,172,0.75)');
        gr.addColorStop(1, 'rgba(130,146,190,0)');
        g2.fillStyle = gr;
        g2.beginPath();
        g2.ellipse(x, y, rx, ry, a, 0, PI * 2);
        g2.fill();
      };
      pad(32, 40, 15, 13);
      pad(15, 22, 6.5, 8, -0.35);
      pad(26, 14, 6.5, 8, -0.1);
      pad(38, 14, 6.5, 8, 0.1);
      pad(49, 22, 6.5, 8, 0.35);
    }, { aniso: 4 });
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-PI / 2);
    const fade = new Float32Array(N);
    geo.setAttribute('aFade', new THREE.InstancedBufferAttribute(fade, 1));
    const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, opacity: 0.8 });
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = 'attribute float aFade;\nvarying float vFade;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFade = aFade;');
      sh.fragmentShader = 'varying float vFade;\n' + sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.a *= vFade;');
    };
    const im = new THREE.InstancedMesh(geo, m, N);
    im.frustumCulled = false;
    im.count = 0;
    im.name = 'pawprints';
    im.renderOrder = 2;
    scene.add(im);
    im.visible = false;
    const _m = new THREE.Matrix4();
    const _q = new THREE.Quaternion();
    const _p = new THREE.Vector3();
    const _s = new THREE.Vector3();
    const _up = new THREE.Vector3(0, 1, 0);
    const list = []; // ring: { x, z, who }
    let head = 0;
    const st = new Map();
    const _v = new THREE.Vector3();
    const prints = {
      mesh: im,
      list,
      /** one print at (x, z), pointing along `heading` (its toes forward), size s; `who` 'phoebus' | 'pip' */
      stamp(x, z, heading, s, who, y = null) {
        const gy = y ?? (game.world.heightAt(x, z) + (z < 12 ? 0.002 : 0.008));
        const i = head;
        head = (head + 1) % N;
        _p.set(x, gy, z);
        _q.setFromAxisAngle(_up, heading + PI);
        _s.set(s * 0.9, 1, s);
        _m.compose(_p, _q, _s);
        im.setMatrixAt(i, _m);
        list[i] = { x, z, who };
        if (im.count < N) im.count++;
        // the oldest tenth fade out toward nothing, so that the cap is never a pop
        const n = im.count;
        const span = Math.floor(N * 0.12);
        for (let k = 0; k < n; k++) {
          const idx = (head - 1 - k + N * 2) % N;
          fade[idx] = n >= N - span ? clamp((N - 1 - k) / span, 0, 1) : 1;
        }
        im.instanceMatrix.needsUpdate = true;
        geo.attributes.aFade.needsUpdate = true;
      },
      clear() {
        im.count = 0;
        head = 0;
        list.length = 0;
        st.clear();
      },
      /** the prints near (x, z) within r (tests, and the hotspot for the pawprints) */
      near(x, z, r) {
        let n = 0;
        for (let k = 0; k < im.count; k++) {
          const q = list[k];
          if (q && Math.hypot(q.x - x, q.z - z) < r) n++;
        }
        return n;
      },
      /** a recent print of both cats close together (where the two trails run side by side): for the hotspot */
      pair() {
        if (game.time - (this._pairT ?? -9) < 0.5 && this._pairN === im.count) return this._pair;
        this._pairT = game.time;
        this._pairN = im.count;
        this._pair = this._pairNow();
        return this._pair;
      },
      _pairNow() {
        const n = im.count;
        for (let k = 0; k < Math.min(n, 300); k++) {
          const a = list[(head - 1 - k + N * 2) % N];
          if (!a || a.who !== 'phoebus') continue;
          for (let j = 0; j < Math.min(n, 160); j++) {
            const b = list[(head - 1 - j + N * 2) % N];
            if (b && b.who === 'pip' && Math.hypot(a.x - b.x, a.z - b.z) < 1.6) return { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
          }
        }
        return null;
      },
      /** each frame: a paw that has just come down on the snow leaves a print */
      track(cat, who) {
        if (!cat.root.visible || cat.visibleScale < 0.9 || cat.supportY !== null || cat.airY > 0.01 || cat.crossing || cat.pos.z < -11.75) return;
        let s0 = st.get(cat);
        if (!s0) st.set(cat, (s0 = [{ up: false, x: 1e9, z: 1e9 }, { up: false, x: 1e9, z: 1e9 }, { up: false, x: 1e9, z: 1e9 }, { up: false, x: 1e9, z: 1e9 }]));
        for (let i = 0; i < 4; i++) {
          const up = cat.soles[i] + cat.lift > .022;
          const s = s0[i];
          if (s.up && !up) {
            // Use the planted pad, after the contact solver corrected the ankle.
            cat.rig.legs[i].userData.foot.getWorldPosition(_v);
            if (Math.hypot(_v.x - s.x, _v.z - s.z) > 0.12) {
              this.stamp(_v.x, _v.z, cat.heading, who === 'pip' ? 0.135 : 0.165, who);
              s.x = _v.x;
              s.z = _v.z;
            }
          }
          s.up = up;
        }
      },
    };
    out.prints = prints;
  }

  // ---------------- breath, as they talk and as they stand: from each cat's mouth ----------------
  {
    const _mp = new THREE.Vector3();
    const _md = new THREE.Vector3();
    const bs = new Map();
    out.updaters.push((dt, t) => {
      if (!out.on) return;
      for (const cat of game.cats) {
        if (!cat.root.visible || cat.visibleScale < 0.5) continue;
        let s = bs.get(cat);
        if (!s) bs.set(cat, (s = { open: false, cool: 0, idle: R(1, 3) }));
        s.cool -= dt;
        s.idle -= dt;
        const jaw = cat.rig.jaw.rotation.x;
        const open = jaw > 0.2;
        const emit = (k) => {
          game.stage.mouthOf(cat, _mp, _md);
          out.puffs.breath(_mp.x, _mp.y, _mp.z, _md.x, _md.z, k * (cat === game.pip ? 0.85 : 1));
        };
        // a voice (a line being spoken, a meow): a puff on each syllable the jaw opens for
        if (open && !s.open && s.cool <= 0) {
          emit(1);
          s.cool = 0.28;
          s.idle = R(2.6, 4.2);
        }
        s.open = open;
        // standing quietly: a small, slow breath now and then
        if (s.idle <= 0) {
          s.idle = R(2.8, 4.4);
          if (cat.anim.mode !== 'curl' && cat.speed < 1.5) emit(0.55);
        }
      }
    });
  }

  // ---------------- each frame ----------------
  out.update = (dt) => {
    if (!out.on) return;
    const t = game.time;
    for (const u of out.updaters) u(dt, t);
    out.conker.update(dt, t);
    out.prints.track(game.phoebus, 'phoebus');
    out.prints.track(game.pip, 'pip');
  };
  out.show = (on) => {
    out.on = on;
    root.visible = on;
    allotRoot.visible = on;
    out.snowfall.points.visible = on;
    out.puffs.points.visible = on;
    out.prints.mesh.visible = on;
    out.conker.group.visible = on;
    WINTER.value = on ? 1 : 0;
  };
  out.reset = () => {
    out.prints.clear();
    out.puffs.clear();
    out.snowman.reset();
    out.flag.dig(0);
    out.bench.show(false);
    out.drift.hole.visible = false;
    out.drift.mesh.scale.set(1, 1, 1);
    out.icicle.swing = 0;
    const C = W().conker;
    const c = out.conker;
    c.setPos(C.x, C.z, PI / 2 + 0.25, 0.06); // (in his leaves, on the snow)
    c.area = 'garden';
    c.shiver = 1;
    c.curl = 0.35;
    c.sleepy = true;
    c.talking = false;
    c.lookTarget = null;
    c.group.visible = true;
  };
  return out;
}
