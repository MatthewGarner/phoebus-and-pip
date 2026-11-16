import * as THREE from 'three';
import { GeoBatch, lambert, unit, mulberry } from '../util/geo.js';
import { LAYOUT as L } from './layout.js';
import { geoOf, instancesOf, shaded, rod } from './art.js';
import { SOLIDS } from '../game/volumes.js';

const rng = mulberry(311);
const pick = (arr) => arr[Math.floor(rng() * arr.length)];
const BARK = 0x84633f;
const BARK_D = 0x6a4d32;

const pearGeo = () =>
  geoOf((b) => {
    b.addFn(unit.sphereLo, shaded(0xb7d45a, 0x7c9e3a), [0, -0.1, 0], [0, 0, 0], [0.11, 0.13, 0.11]);
    b.addFn(unit.sphereLo, shaded(0xb7d45a, 0x7c9e3a), [0, 0.01, 0], [0, 0, 0], [0.065, 0.09, 0.065]);
    b.add(new THREE.CylinderGeometry(0.008, 0.008, 0.08, 4), 0x6d5a3a, [0, 0.12, 0]);
  });

/**
 * The summer pear tree for the tree beat: the trunk carried up through the crown, four real branches (a cat sits and walks on them,
 * and they dip and wobble under her weight), and the crown of leaves, which fades in a soft round hole wherever it would hide a cat
 * (a shader on the crown's material: `setHole(cameraPosition, [{x, y, z, r}...])` each frame).
 */
export function buildPearTree(parent) {
  const P = L.pear;
  const root = new THREE.Group();
  root.name = 'pearTree';
  parent.add(root);
  const wood = lambert();

  // ---- the trunk, up through the crown ----
  {
    const b = new GeoBatch();
    rod(b, [P.x, 2.4, P.z], [P.x + 0.03, 4.4, P.z - 0.02], 0.22, BARK, 10, 0.055);
    const m = b.mesh(wood, { cast: true, receive: true });
    m.name = 'pearTrunk';
    root.add(m);
  }

  // ---- the branches: each is a group at its base on the trunk axis, turned to its direction, so its sag is a rotation about its base ----
  const branches = P.branches.map((def) => {
    const g = new THREE.Group();
    g.position.set(P.x, def.y, P.z);
    g.rotation.order = 'YXZ';
    g.rotation.y = Math.atan2(def.dx, def.dz);
    const b = new GeoBatch();
    rod(b, [0, 0, 0], [0, def.rise, def.len], def.r0 * 1.08, BARK, 9, def.r1);
    // a swelling where it leaves the trunk, and a few twigs
    b.addFn(unit.sphereLo, shaded(BARK, BARK_D, -1, 1), [0, 0.02, 0.2], [0, 0, 0], [def.r0 * 1.7, def.r0 * 1.45, 0.3]);
    for (const [u, side, up, ln] of [[0.42, 1, 0.5, 0.5], [0.66, -1, 0.45, 0.42], [0.86, 1, 0.4, 0.3]]) {
      const s0 = def.len * u;
      const y0 = def.rise * u;
      rod(b, [0, y0, s0], [side * ln * 0.7, y0 + up * ln * 0.55, s0 + ln * 0.65], def.r0 * 0.3 + 0.012, BARK, 5, 0.012);
    }
    const mesh = b.mesh(wood, { cast: true, receive: true });
    mesh.name = 'pearBranch' + def.id;
    g.add(mesh);
    root.add(g);
    return { def, group: g, sag: 0, vel: 0, target: 0, load: [], kickT: 0 };
  });
  const byId = Object.fromEntries(branches.map((b) => [b.def.id, b]));

  // ---- the crown ----
  const greens = [0x5ea84a, 0x6cb653, 0x52a042, 0x76bf5a, 0x63ae4c];
  const crownB = new GeoBatch();
  for (const [bx, by, bz, br] of L.crown) {
    crownB.addFn(unit.sphereMid, shaded(pick(greens), 0x2f6a38, -0.9, 1.0), [P.x + bx, by, P.z + bz], [rng(), rng(), rng()], [br * 1.06, br * 0.9, br * 1.06]);
  }
  for (let i = 0; i < 12; i++) {
    const a = rng() * 6.28;
    const rr = 0.9 + rng() * 0.9;
    crownB.addFn(unit.sphereLo, shaded(pick(greens), 0x2f6a38, -0.9, 1.0), [P.x + Math.cos(a) * rr, 2.9 + rng() * 1.4, P.z + Math.sin(a) * rr], [rng(), rng(), 0], [0.38, 0.3, 0.38]);
  }
  // a tuft of leaves at the end of each branch, and one along it
  for (const br of branches) {
    const d = br.def;
    for (const [u, k, dy] of [[1.02, 0.36, 0.34], [0.5, 0.28, 0.62]]) {
      const e = P.at(d, d.len * u);
      crownB.addFn(unit.sphereMid, shaded(pick(greens), 0x2f6a38, -0.9, 1.0), [e.x, e.ay + dy + 0.1, e.z], [rng(), rng(), 0], [k * 1.1, k * 0.8, k * 1.1]);
    }
  }
  const crownMat = lambert({ transparent: true });
  const hole = { cam: new THREE.Vector3(), t: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 0, 0)) };
  crownMat.onBeforeCompile = (sh) => {
    sh.uniforms.uHCam = { value: hole.cam };
    sh.uniforms.uHT = { value: hole.t };
    sh.vertexShader = 'varying vec3 vHW;\n' + sh.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\n vec4 hw4 = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\n hw4 = instanceMatrix * hw4;\n#endif\n vHW = (modelMatrix * hw4).xyz;'
    );
    sh.fragmentShader =
      'varying vec3 vHW;\nuniform vec3 uHCam;\nuniform vec4 uHT[4];\n' +
      sh.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
  {
    float ha = 1.0;
    for (int i = 0; i < 4; i++) {
      vec4 T = uHT[i];
      if (T.w > 0.0) {
        vec3 d = T.xyz - uHCam;
        float Ln = length(d);
        vec3 n = d / Ln;
        vec3 pp = vHW - uHCam;
        float t = dot(pp, n);
        float perp = length(pp - n * t);
        float seg = smoothstep(0.3, 1.2, t) * (1.0 - smoothstep(Ln - 0.1, Ln + 0.55, t));
        float fall = 1.0 - smoothstep(T.w * 0.5, T.w, perp);
        ha = min(ha, 1.0 - 0.95 * seg * fall);
      }
    }
    diffuseColor.a *= ha;
  }`
      );
  };
  crownMat.customProgramCacheKey = () => 'pearCrownHole';
  const crownMesh = crownB.mesh(crownMat, { cast: true, receive: true });
  crownMesh.name = 'tree';
  crownMesh.userData.fades = true;
  root.add(crownMesh);
  const pears = [];
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * 6.28 + 0.3;
    const rr = 0.7 + rng() * 1.1;
    pears.push({ x: P.x + Math.cos(a) * rr, y: 2.75 + rng() * 0.7, z: P.z + Math.sin(a) * rr, yaw: rng() * 6, s: 0.9 + rng() * 0.25 });
  }
  const pearMesh = instancesOf(pearGeo(), pears, { cast: true, mat: crownMat });
  pearMesh.userData.fades = true;
  root.add(pearMesh);

  // ---- weight and wobble ----
  const api = {
    root,
    woodMat: wood,
    crown: { mesh: crownMesh, mat: crownMat, pears: pearMesh },
    branches,
    byId,
    /** the cats resting on branches this frame: [{ id, s, w }] (the branch dips under them) */
    setLoads(list) {
      for (const b of branches) b.load.length = 0;
      for (const l of list) byId[l.id].load.push(l);
    },
    /** a landing or a scramble: set a branch bouncing (amount in radians/sec of initial tip velocity) */
    kick(id, amount) {
      const b = byId[id];
      if (b) b.vel += amount;
    },
    sagOf: (id) => (byId[id] ? byId[id].sag : 0),
    /** the leaves fade in a round hole round each line from the camera to a target: [{ x, y, z, r }] (up to 4) */
    setHole(cam, targets) {
      hole.cam.copy(cam);
      for (let i = 0; i < 4; i++) {
        const t = targets[i];
        if (t) hole.t[i].set(t.x, t.y, t.z, t.r);
        else hole.t[i].set(0, 0, 0, 0);
      }
    },
    update(dt) {
      if (!root.visible) return;
      for (const b of branches) {
        // the target dip: a weight w at distance s bends the tip down by about w * s * k (thinner branches bend more)
        let tg = 0;
        for (const l of b.load) tg -= l.w * (l.s / b.def.len) * (0.075 / (0.6 + b.def.r0 * 5));
        b.target = tg;
        const k = 70;
        const c = 2.6;
        const sub = Math.min(3, Math.ceil(dt / 0.016));
        const h = dt / sub;
        for (let i = 0; i < sub; i++) {
          b.vel += (-k * (b.sag - b.target) - c * b.vel) * h;
          b.sag += b.vel * h;
        }
        b.sag = Math.max(-0.2, Math.min(0.1, b.sag));
        b.group.rotation.x = -b.sag;
      }
      // the capsules the clip checks read follow the branches
      for (const c of SOLIDS.capsules) {
        const br = byId[c.id.slice(6)];
        if (!br) continue;
        const d = br.def;
        c.ay = d.y + d.rise * (0.2 / d.len) + br.sag * 0.2;
        c.by = d.y + d.rise + br.sag * d.len;
      }
    },
    /** where a cat sits on branch `id` at distance s (the top surface, with the branch's sag): { x, y, z, heading, r } */
    seat(id, s) {
      const b = byId[id];
      const d = b.def;
      const o = P.at(d, s, b.sag, {});
      o.heading = Math.atan2(d.dx, d.dz);
      return o;
    },
    reset() {
      for (const b of branches) {
        b.sag = b.vel = b.target = 0;
        b.load.length = 0;
        b.group.rotation.x = 0;
      }
    },
  };
  return api;
}
