import { hangTowel } from './towel.js';
import * as THREE from 'three';
import { GeoBatch, lambert, unit, cyl, clamp, lerp, damp } from '../util/geo.js';
import { LAYOUT as L } from './layout.js';
import { snd } from '../game/sound.js';

const TAU = Math.PI * 2;
const sm = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** a damped spring (wobbles, swings) */
class Spring {
  constructor(k = 90, c = 5) {
    this.x = 0;
    this.v = 0;
    this.k = k;
    this.c = c;
  }
  kick(v) {
    this.v += v;
  }
  update(dt) {
    const n = Math.max(1, Math.ceil(dt / 0.008));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      this.v += (-this.k * this.x - this.c * this.v) * h;
      this.x += this.v * h;
    }
  }
  reset() {
    this.x = this.v = 0;
  }
}

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Painted waves, pooled across meows, the Dinner Song and replies from the scenery. */
export class SoundPuffs {
  constructor(scene) {
    const tex = canvasTex(96, 96, (g) => {
      g.lineCap = 'round';
      // A warm under-stroke keeps the cream lines legible against the pale sky.
      for (const [r, w] of [[22, 6], [36, 6], [50, 5]]) {
        g.beginPath();
        g.arc(10, 48, r, -0.62, 0.62);
        g.strokeStyle = 'rgba(111,66,43,0.42)';
        g.lineWidth = w + 4;
        g.stroke();
        g.strokeStyle = '#fff6db';
        g.lineWidth = w;
        g.stroke();
      }
    });
    const from = new THREE.Vector3(), to = new THREE.Vector3();
    this.items = [];
    for (let i = 0; i < 8; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, opacity: 0 }));
      s.center.set(10 / 96, .5); // the arcs share a centre behind their leading edges
      s.renderOrder = 8;
      s.visible = false;
      scene.add(s);
      const it = { s, origin: new THREE.Vector3(), direction: new THREE.Vector3() };
      this.items.push(it);
      s.onBeforeRender = (_, world, camera) => {
        // Sprites face the screen. Project BOTH ends of this ray with the
        // final camera of the frame. World x alone reverses on a reverse
        // shot and NDC angles are distorted on portrait screens.
        from.copy(it.origin).applyMatrix4(camera.matrixWorldInverse);
        to.copy(s.position).applyMatrix4(camera.matrixWorldInverse);
        const x = from.x * to.z - to.x * from.z;
        const y = from.y * to.z - to.y * from.z;
        if (x * x + y * y > 1e-10) s.material.rotation = Math.atan2(y, x);
      };
    }
    this.reset();
  }
  reset() {
    this.k = 0;
    this.active = false;
    for (const it of this.items) it.s.visible = false;
  }
  emit(x, y, z, dx, dz, size = .4, dur = .6, dy = 0) {
    const it = this.items[this.k++ % this.items.length];
    it.t = 0;
    it.dur = dur;
    it.size = size;
    it.origin.set(x, y, z);
    it.direction.set(dx, dy, dz).normalize();
    if (!it.direction.lengthSq()) it.direction.y = 1;
    it.s.position.copy(it.origin);
    it.s.material.rotation = Math.PI / 2;
    it.s.material.opacity = 0;
    it.s.visible = this.active = true;
  }
  update(dt) {
    if (!this.active) return;
    this.active = false;
    for (const it of this.items) {
      const { s } = it;
      if (!s.visible) continue;
      const u = (it.t += dt) / it.dur;
      if (u >= 1) {
        s.visible = false;
        continue;
      }
      this.active = true;
      s.position.copy(it.origin).addScaledVector(it.direction, .035 + it.size * .72 * u);
      s.scale.setScalar(it.size * (.6 + u * .9));
      s.material.opacity = .97 * sm(0, .13, u) * (1 - sm(.32, 1, u));
    }
  }
}

const propMat = lambert();
const mesh = (b, cast = true) => b.mesh(propMat, { cast, receive: true });
const gmesh = (b, mat, cast = true) => b.mesh(mat || propMat, { cast, receive: true });

/** nested pivot: rotate `pivot` to turn the thing about a world-ish point (px,py,pz) in the parent's frame */
function pivoted(parent, px, py, pz) {
  const pivot = new THREE.Group();
  pivot.position.set(px, py, pz);
  const inner = new THREE.Group();
  inner.position.set(-px, -py, -pz);
  pivot.add(inner);
  parent.add(pivot);
  return { pivot, inner };
}

export function createProps(game) {
  const { scene, world } = game;
  // which scene objects each section below adds (so a chapter can put Spring's things away)
  const sections = {};
  let curSec = 'misc';
  scene.add = function (...objs) {
    for (const o of objs) (sections[curSec] ||= []).push(o);
    return THREE.Object3D.prototype.add.apply(this, objs);
  };
  const jobs = [];
  const P = { jobs, time: 0, returns: [] };
  const hAt = (x, z) => world.heightAt(x, z);

  /** run fn(u, dt) for `sec` seconds of game time; resolves at the end (u in 0..1, linear) */
  P.run = (sec, fn) =>
    new Promise((res) => {
      jobs.push({ t: 0, dur: Math.max(1e-3, sec), fn, res });
    });
  P.wait = (sec) => P.run(sec, () => {});

  const decorMats = []; // occluder materials
  const updaters = [];
  const resetters = [];
  const reg = (obj) => {
    if (obj.update) updaters.push(obj);
    if (obj.reset) resetters.push(obj);
    return obj;
  };

  P.puffs = new SoundPuffs(scene);

  // =============================================================== pots
  curSec = 'pots';
  {
    const potMat = lambert();
    const bodyGeo = () => {
      const b = new GeoBatch();
      b.add(cyl(0.46, 0.32, 0.56, 28), 0xc9714a, [0, 0.28, 0]);
      b.add(cyl(0.52, 0.52, 0.1, 28), 0xb9633f, [0, 0.6, 0]);
      b.add(cyl(.438,.432,.029,28),0xffac74,[0,.441,0]);
      b.add(cyl(0.4, 0.4, 0.05, 28), 0x5b4332, [0, 0.63, 0]);
      return b;
    };
    const flowerGeo = (seed) => {
      const b = new GeoBatch();
      for (let i = 0; i < 5; i++) {
        const a = i * 1.3 + seed;
        const fx = Math.cos(a) * 0.17;
        const fz = Math.sin(a) * 0.17;
        const h = 0.5 + (i % 3) * 0.09;
        b.add(cyl(0.017, 0.02, h, 5), 0x4f8a3c, [fx, h / 2, fz]);
        const tint = i % 2 ? 0xff86ac : 0xfff2ac;
        for (let j=0;j<6;j++) {
          const angle = j*TAU/6+a;
          const y = Math.cos(angle)*.078;
          b.add(unit.sphereLo,tint,[fx+Math.sin(angle)*.09,h+y,fz-.54*y],
            [-.5,0,-angle],[.064,.088,.043]);
        }
        b.add(unit.sphereLo,0xffb139,[fx,h+.02,fz+.043],[0,0,0],[.067,.062,.064]);
        for (let j=0;j<4;j++) {
          const t = j*1.6 + a;
          b.add(unit.sphereLo,j%2 ? 0x55944b : 0x91be56,
            [fx+.089*Math.sin(t),.089+j*.054,fz+.089*Math.cos(t)],[.35,t,.35],[.084,.051,.196]);
        }
      }
      return b;
    };
    P.pots = L.pots.map((p, idx) => {
      const g = new THREE.Group();
      g.position.set(p.x, 0, p.z);
      scene.add(g);
      const { pivot, inner } = pivoted(g, 0, 0, 0);
      const body = gmesh(bodyGeo(), potMat);
      inner.add(body);
      const flowers = new THREE.Group();
      flowers.position.y = 0.63;
      flowers.add(gmesh(flowerGeo(idx * 2), potMat));
      inner.add(flowers);
      decorMats.push(potMat);
      const pot = reg({
        id: 'pots' + idx, group: g, pivot, inner, body, flowers, x: p.x, z: p.z, state: 'up', dir: p.x > 0 ? 1 : -1,
        seatY: 0.31, wob: new Spring(160, 6), squash: 0, since: 0,
        update(dt) {
          this.wob.update(dt);
          flowers.scale.y = lerp(1, 0.28, this.squash);
          flowers.rotation.z = this.squash * 0.35 * this.dir + this.wob.x * 0.5;
          if (this.state === 'up') pivot.rotation.z = this.wob.x * 0.4;
        },
        reset() {
          this.state = 'up';
          pivot.rotation.set(0, 0, 0);
          inner.rotation.set(0, 0, 0);
          g.position.set(this.x, 0, this.z);
          g.rotation.set(0, 0, 0);
          this.squash = 0;
          this.wob.reset();
        },
        /** tip over (slowly), then roll a short way. resolves when it has come to rest */
        async knock(dir = this.dir, { slow = true } = {}) {
          if (this.state !== 'up') return;
          this.state = 'moving';
          snd.sfx('potTip');
          const rb = 0.4;
          // pivot about the base edge on the side it falls toward
          pivot.position.set(dir * rb, 0, 0);
          inner.position.set(-dir * rb, 0, 0);
          const T = slow ? 1.7 : 0.8;
          await P.run(T, (u) => {
            const e = u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) * (1 - u);
            // a hesitation: it rocks, then goes
            const rock = Math.sin(u * 14) * 0.05 * (1 - sm(0.3, 0.55, u)) * sm(0, 0.1, u);
            pivot.rotation.z = -dir * (e * 1.5 + rock);
          });
          snd.sfx('potRoll');
          const x0 = g.position.x;
          await P.run(1.3, (u) => {
            const e = 1 - (1 - u) * (1 - u);
            g.position.x = x0 + dir * 0.75 * e;
            inner.rotation.y = dir * 5.2 * e; // spins about its own axis as it rolls
            g.rotation.y = dir * -0.35 * e;
          });
          pivot.position.y = 0;
          this.state = 'down';
          this.since = P.time;
          P.returns.push(this);
        },
        async restore() {
          if (this.state !== 'down') return this.reset();
          this.state = 'moving';
          const gx = g.position.x;
          const rz = pivot.rotation.z;
          const ry = inner.rotation.y;
          const gr = g.rotation.y;
          await P.run(1.0, (u) => {
            const e = sm(0, 1, u);
            g.position.x = lerp(gx, this.x, e);
            pivot.rotation.z = rz * (1 - e);
            inner.rotation.y = ry * (1 - e);
            g.rotation.y = gr * (1 - e);
          });
          this.reset();
        },
      });
      return pot;
    });
  }

  // =============================================================== cardboard box
  curSec = 'cardboard box';
  {
    const hw = L.box.hw;
    const g = new THREE.Group();
    g.position.set(L.box.x, 0, L.box.z);
    const b = new GeoBatch();
    const wall = 0xcba46c;
    const inner = 0xa9814d;
    b.box(hw * 2, 0.03, hw * 2, 0xb28953, [0, 0.015, 0]);
    for (const [sx, sz, w, d] of [[0, -1, hw * 2, 0.04], [0, 1, hw * 2, 0.04], [-1, 0, 0.04, hw * 2], [1, 0, 0.04, hw * 2]]) {
      b.rbox(w, 0.55, d, wall, [sx * (hw - 0.02), 0.275, sz * (hw - 0.02)], undefined, undefined, 0.012);
      b.box(sx ? 0.012 : hw * 2 - 0.08, 0.5, sz ? 0.012 : hw * 2 - 0.08, inner, [sx * (hw - 0.05), 0.28, sz * (hw - 0.05)]);
    }
    // four flaps folded outwards
    for (const [sx, sz] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
      const len = 0.3;
      const rot = sx ? [0, 0, -sx * 0.9] : [sz * 0.9, 0, 0];
      b.rbox(sx ? len : hw * 2 - 0.04, 0.025, sx ? hw * 2 - 0.04 : len, 0xd7b27c, [sx * (hw + 0.1), 0.62, sz * (hw + 0.1)], rot, undefined, 0.008);
    }
    b.box(hw * 2 - 0.1, 0.1, 0.01, 0xe6d6ae, [0, 0.33, -hw - 0.003]); // tape / label
    b.box(0.14, 0.14, 0.012, 0xa05a3a, [-0.18, 0.4, hw + 0.004]);
    g.add(mesh(b));
    scene.add(g);
    P.box = reg({
      group: g, x: L.box.x, z: L.box.z, hw, seatY: 0.04, wob: new Spring(220, 7), dip: 0,
      update(dt) {
        this.wob.update(dt);
        g.rotation.z = this.wob.x * 0.5;
        g.rotation.x = this.wob.x * 0.3;
        g.scale.y = 1 - Math.max(0, this.dip) * 0.04;
      },
      reset() {
        this.wob.reset();
        this.dip = 0;
      },
    });
  }

  // =============================================================== boots
  curSec = 'boots';
  {
    const bootGeo = () => {
      const b = new GeoBatch();
      b.add(cyl(0.24, 0.265, 0.56, 14), 0x4c7a45, [0, 0.36, 0]);
      b.add(unit.sphere, 0x4c7a45, [0, 0.17, 0.22], [0, 0, 0], [0.26, 0.17, 0.42]);
      b.rbox(0.54, 0.07, 1.0, 0x3a2c20, [0, 0.035, 0.18], undefined, undefined, 0.03);
      b.add(cyl(0.28, 0.28, 0.05, 14), 0xe2c04a, [0, 0.62, 0]);
      b.add(cyl(0.2, 0.2, 0.04, 14), 0x1c2a1a, [0, 0.6, 0]); // the dark inside
      b.add(cyl(0.22, 0.22, 0.02, 14), 0x6fa062, [0, 0.64, 0]);
      return b;
    };
    P.boots = L.boots.map((p, i) => {
      const g = new THREE.Group();
      g.position.set(p.x, 0, p.z);
      g.rotation.y = p.rot;
      scene.add(g);
      const { pivot, inner } = pivoted(g, 0.27, 0, 0);
      inner.add(mesh(bootGeo()));
      // the stone that falls out
      const stone = new THREE.Mesh(unit.sphereLo, new THREE.MeshLambertMaterial({ color: 0x8d8f94 }));
      stone.scale.set(0.07, 0.055, 0.065);
      stone.castShadow = true;
      stone.visible = false;
      scene.add(stone);
      return reg({
        id: 'boots' + i, group: g, pivot, inner, stone, x: p.x, z: p.z, rot: p.rot, state: 'up', wob: new Spring(180, 8),
        seatY: 0.0,
        /** world point of the boot's opening */
        mouth(out) {
          g.updateMatrixWorld(true);
          return out.set(0, 0.62, 0).applyMatrix4(g.matrixWorld);
        },
        update(dt) {
          this.wob.update(dt);
          if (this.state === 'up') pivot.rotation.z = this.wob.x * 0.3;
        },
        reset() {
          this.state = 'up';
          pivot.rotation.set(0, 0, 0);
          g.position.set(this.x, 0, this.z);
          stone.visible = false;
          this.wob.reset();
        },
        /** dir = world direction (dx,dz) it falls toward */
        async knock(dx, dz) {
          if (this.state !== 'up') return;
          this.state = 'moving';
          // local x axis of the boot is (cos rot, -sin rot) in world
          const lx = Math.cos(this.rot);
          const lz = -Math.sin(this.rot);
          const s = dx * lx + dz * lz >= 0 ? 1 : -1;
          pivot.position.set(s * 0.27, 0, 0);
          inner.position.set(-s * 0.27, 0, 0);
          await P.run(0.9, (u) => {
            const e = u * u;
            pivot.rotation.z = -s * e * 1.5;
          });
          // the stone drops out of the opening and bounces away
          const p0 = new THREE.Vector3(0, 0.3, 0);
          g.updateMatrixWorld(true);
          p0.applyMatrix4(g.matrixWorld);
          p0.x += s * lx * 0.55;
          p0.z += s * lz * 0.55;
          p0.y = 0.5;
          stone.visible = true;
          stone.position.copy(p0);
          const dirx = s * lx * 0.8 + dx * 0.2;
          const dirz = s * lz * 0.8 + dz * 0.2;
          await P.run(0.85, (u) => {
            const t = u * 0.85;
            stone.position.set(p0.x + dirx * t * 0.9, Math.max(0.055, p0.y - 4.9 * t * t + Math.abs(Math.sin(u * 8)) * 0.08 * (1 - u) * sm(0.3, 0.5, u)), p0.z + dirz * t * 0.9);
          });
          this.state = 'down';
          this.since = P.time;
          P.returns.push(this);
        },
        async restore() {
          if (this.state !== 'down') return this.reset();
          this.state = 'moving';
          const rz = pivot.rotation.z;
          await P.run(0.8, (u) => {
            pivot.rotation.z = rz * (1 - sm(0, 1, u));
            stone.scale.setScalar(1 - sm(0.6, 1, u));
          });
          stone.scale.set(0.07, 0.055, 0.065);
          this.reset();
        },
      });
    });
  }

  // =============================================================== hose (from the tap to the sprinkler)
  curSec = 'hose (from the tap to the sprinkler)';
  {
    const pts = L.hose.map((q, i) => new THREE.Vector3(q[0], i === 0 ? 0.5 : i === 1 ? 0.08 : 0.04, q[1]));
    const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.4);
    const N = 110;
    const SEG = 6;
    const samples = curve.getSpacedPoints(N);
    const hoseMat = new THREE.MeshLambertMaterial({ color: 0x45a65a });
    const pos = new Float32Array((N + 1) * SEG * 3);
    const idx = [];
    for (let i = 0; i < N; i++) {
      for (let k = 0; k < SEG; k++) {
        const a = i * SEG + k;
        const b = i * SEG + ((k + 1) % SEG);
        const c = (i + 1) * SEG + k;
        const d = (i + 1) * SEG + ((k + 1) % SEG);
        idx.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(idx);
    const hm = new THREE.Mesh(geo, hoseMat);
    hm.castShadow = true;
    hm.receiveShadow = true;
    hm.frustumCulled = false;
    scene.add(hm);
    // connectors
    const cb = new GeoBatch();
    cb.add(cyl(0.075, 0.075, 0.14, 8), 0xe0b64a, [samples[0].x, 0.34, samples[0].z + 0.02]);
    cb.add(cyl(0.085, 0.085, 0.1, 8), 0xe0b64a, [samples[N].x, 0.06, samples[N].z], [0, 0, 0]);
    scene.add(mesh(cb));
    const T = new THREE.Vector3();
    const S = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    const hose = reg({
      samples, N, bulgeAt: -1, bulge: 0, _bulge: 0, _at: -2, visible: true,
      _build() {
        const bu = this._bulge;
        const at = this.bulgeAt;
        for (let i = 0; i <= N; i++) {
          const p = samples[i];
          const q = samples[Math.min(N, i + 1)];
          const o = samples[Math.max(0, i - 1)];
          T.subVectors(q, o);
          T.y = 0;
          if (T.lengthSq() < 1e-8) T.set(0, 0, 1);
          T.normalize();
          S.crossVectors(up, T).normalize();
          const near = at >= 0 ? Math.exp(-(((i - at) / 7) ** 2)) : 0;
          const m = 1 + bu * 1.25 * near;
          const rx = 0.05 * m;
          const ry = 0.043 * m;
          const lifted = p.y > 0.06 ? 0 : 1; // the first run rises up the wall to the tap
          const cy = Math.max(ry, p.y) - (lifted ? 0.003 : 0);
          for (let k = 0; k < SEG; k++) {
            const a = (k / SEG) * TAU;
            const o3 = (i * SEG + k) * 3;
            pos[o3] = p.x + S.x * Math.cos(a) * rx;
            pos[o3 + 1] = (i < 4 ? p.y : cy) + Math.sin(a) * ry;
            pos[o3 + 2] = p.z + S.z * Math.cos(a) * rx;
          }
        }
        geo.attributes.position.needsUpdate = true;
        geo.computeVertexNormals();
      },
      /** nearest sample index to a point */
      nearest(x, z) {
        let bi = 0;
        let bd = 1e9;
        for (let i = 0; i <= N; i++) {
          const d = (samples[i].x - x) ** 2 + (samples[i].z - z) ** 2;
          if (d < bd) {
            bd = d;
            bi = i;
          }
        }
        return bi;
      },
      height(x, z) {
        let bd = 1e9, index = 0;
        for (let i = 4; i <= N; i += 1) {
          const dx = samples[i].x - x;
          if (dx > 0.3 || dx < -0.3) continue;
          const d = dx * dx + (samples[i].z - z) ** 2;
          if (d < bd) { bd = d; index = i; }
        }
        if (bd > 0.09) return 0;
        const m = 1 + this._bulge * Math.exp(-(((index - this.bulgeAt) / 7) ** 2));
        return 0.075 * m * (1 - sm(0.025, 0.2, Math.sqrt(bd)));
      },
      update(dt) {
        this._bulge = damp(this._bulge, this.bulge, 3.2, dt);
        if (Math.abs(this._bulge - this._at) > 0.004 || (this._bulge > .01 && this._lastIndex !== this.bulgeAt)) {
          this._lastIndex = this.bulgeAt;
          this._at = this._bulge;
          this._build();
        }
      },
      reset() {
        this.bulge = this._bulge = 0;
        this.bulgeAt = -1;
        this._at = -2;
        this._build();
      },
    });
    world.bumps.push((x, z) => hose.height(x, z));
    hose._build();
    P.hose = hose;
  }

  // =============================================================== watering can + puddle
  curSec = 'watering can + puddle';
  {
    const g = new THREE.Group();
    g.position.set(L.can.x, 0, L.can.z);
    scene.add(g);
    const b = new GeoBatch();
    b.add(cyl(0.2, 0.23, 0.34, 12), 0x7fb0c8, [0, 0.17, 0]);
    b.add(cyl(0.21, 0.21, 0.035, 12), 0x5f93ad, [0, 0.35, 0]);
    b.add(cyl(0.17, 0.17, 0.02, 12), 0x274a5c, [0, 0.352, 0]); // dark water-line inside
    b.add(cyl(0.035, 0.05, 0.42, 8), 0x7fb0c8, [-0.36, 0.3, 0], [0, 0, 0.9]);
    b.add(cyl(0.075, 0.03, 0.09, 10), 0x5f93ad, [-0.55, 0.43, 0], [0, 0, 0.9]);
    b.add(new THREE.TorusGeometry(0.15, 0.02, 6, 14, Math.PI), 0x5f93ad, [0.14, 0.3, 0], [0, 0, -0.9]);
    const { pivot, inner } = pivoted(g, 0.23, 0, 0);
    inner.add(mesh(b));
    // water puddle
    const pm = new THREE.Mesh(
      new THREE.CircleGeometry(1, 28),
      new THREE.MeshBasicMaterial({ color: 0x7ec4e6, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })
    );
    pm.rotation.x = -Math.PI / 2;
    pm.renderOrder = 2;
    pm.visible = false;
    scene.add(pm);
    P.puddle = {
      mesh: pm, r: 0, target: 0, alpha: 0, x: 0, z: 0,
      set(x, z) {
        this.x = x;
        this.z = z;
        pm.position.set(x, hAt(x, z) + 0.02, z);
      },
      update(dt) {
        this.r = damp(this.r, this.target, 1.6, dt);
        this.alpha = damp(this.alpha, this.target > 0 ? 0.6 : 0, 1.2, dt);
        pm.visible = this.alpha > 0.01;
        pm.scale.setScalar(Math.max(0.01, this.r));
        pm.material.opacity = this.alpha;
      },
      reset() {
        this.r = this.target = this.alpha = 0;
        pm.visible = false;
      },
    };
    reg(P.puddle);
    P.can = reg({
      group: g, pivot, inner, x: L.can.x, z: L.can.z, state: 'up', wob: new Spring(160, 7),
      update(dt) {
        this.wob.update(dt);
        if (this.state === 'up') pivot.rotation.z = this.wob.x * 0.3;
      },
      reset() {
        this.state = 'up';
        pivot.rotation.set(0, 0, 0);
        this.wob.reset();
      },
      /** falls toward +x (away from the cat on the west side). Water pours out of the mouth. */
      async knock() {
        if (this.state !== 'up') return;
        this.state = 'moving';
        await P.run(0.75, (u) => {
          pivot.rotation.z = -1.55 * u * u + this.wob.x;
        });
        this.state = 'down';
        this.since = P.time;
        P.returns.push(this);
      },
      mouthWorld(out) {
        g.updateMatrixWorld(true);
        return out.set(0, 0.35, 0).applyMatrix4(inner.matrixWorld);
      },
      async restore() {
        if (this.state !== 'down') return this.reset();
        this.state = 'moving';
        P.puddle.target = 0;
        const rz = pivot.rotation.z;
        await P.run(0.8, (u) => {
          pivot.rotation.z = rz * (1 - sm(0, 1, u));
        });
        this.reset();
      },
    });
  }

  // =============================================================== gnome
  curSec = 'gnome';
  {
    const g = new THREE.Group();
    g.position.set(L.gnome.x, 0, L.gnome.z);
    g.rotation.y = -Math.PI / 2; // faces the daffodil bed (-x)
    scene.add(g);
    const b = new GeoBatch();
    b.add(cyl(0.14, 0.22, 0.38, 12), 0x3d6fb6, [0, 0.19, 0]);
    b.add(cyl(0.225, 0.225, 0.04, 12), 0x232a3b, [0, 0.07, 0]);
    b.add(cyl(0.18, 0.18, 0.03, 12), 0x232a3b, [0, 0.22, 0]);
    b.add(unit.sphere, 0xf6efe0, [0, 0.4, 0.1], [0, 0, 0], [0.15, 0.17, 0.11]); // beard
    b.add(unit.sphere, 0xf3c9a5, [0, 0.49, 0.1], [0, 0, 0], [0.095, 0.095, 0.09]); // face
    b.add(unit.sphereLo, 0xe9998f, [0, 0.485, 0.19], [0, 0, 0], [0.035, 0.03, 0.03]); // nose
    b.add(unit.sphereLo, 0x2a2a2a, [0.035, 0.515, 0.18], [0, 0, 0], [0.012, 0.012, 0.01]);
    b.add(unit.sphereLo, 0x2a2a2a, [-0.035, 0.515, 0.18], [0, 0, 0], [0.012, 0.012, 0.01]);
    b.add(cyl(0.2, 0.275, 0.15, 12), 0xd2453b, [0, 0.655, 0.02]); // the (rather flat) pointed hat
    b.add(cyl(0.285, 0.285, 0.03, 12), 0xb73a31, [0, 0.585, 0.02]);
    b.add(unit.sphereLo, 0xf6efe0, [-0.1, 0.34, 0.14], [0, 0, 0], [0.05, 0.05, 0.05]); // hands
    b.add(unit.sphereLo, 0xf6efe0, [0.1, 0.34, 0.14], [0, 0, 0], [0.05, 0.05, 0.05]);
    // fishing rod, line and float
    b.add(cyl(0.012, 0.016, 0.7, 5), 0x8a6a46, [0, 0.52, 0.42], [-1.0, 0, 0]);
    b.add(cyl(0.004, 0.004, 0.42, 4), 0xf0f0f0, [0, 0.43, 0.74]);
    b.add(unit.sphereLo, 0xe5483a, [0, 0.22, 0.74], [0, 0, 0], [0.025, 0.025, 0.025]);
    const { pivot, inner } = pivoted(g, 0, 0, 0.2);
    inner.add(mesh(b));
    P.gnome = reg({
      group: g, pivot, inner, x: L.gnome.x, z: L.gnome.z, state: 'up', seatY: 0.73, wob: new Spring(200, 8), squash: 0,
      update(dt) {
        this.wob.update(dt);
        if (this.state === 'up') {
          pivot.rotation.x = this.wob.x * 0.5;
          inner.scale.y = 1 - this.squash * 0.12;
        }
      },
      reset() {
        this.state = 'up';
        pivot.rotation.set(0, 0, 0);
        inner.scale.set(1, 1, 1);
        g.position.set(this.x, 0, this.z);
        this.wob.reset();
        this.squash = 0;
      },
      /** topples sideways (toward +z) and carries on fishing, now sideways */
      async knock() {
        if (this.state !== 'up') return;
        this.state = 'moving';
        pivot.position.set(0, 0, 0.2);
        // fall toward the camera-facing side: the gnome's local +x is world... he faces -x, so his right is +z
        await P.run(0.9, (u) => {
          const e = u * u;
          pivot.rotation.z = e * 1.52;
          g.position.z = this.z + e * 0.05;
        });
        await P.run(0.3, (u) => {
          pivot.rotation.z = 1.52 - Math.sin(u * Math.PI) * 0.06;
        });
        this.state = 'down';
      },
      async stand() {
        if (this.state !== 'down') return;
        this.state = 'moving';
        const rz = pivot.rotation.z;
        const gz = g.position.z;
        await P.run(1.0, (u) => {
          const e = sm(0, 1, u);
          pivot.rotation.z = rz * (1 - e) - Math.sin(e * Math.PI) * 0.1;
          g.position.z = lerp(gz, this.z, e);
        });
        this.state = 'up';
        this.reset();
      },
      async restore() {
        return this.stand();
      },
    });
  }

  // =============================================================== washing line
  curSec = 'washing line';
  {
    const lineY = (x) => {
      const u = (x - L.line.x0) / (L.line.x1 - L.line.x0);
      return L.line.y - 0.16 * 4 * u * (1 - u);
    };
    const bat = new GeoBatch();
    for (const x of [L.line.x0, L.line.x1]) {
      bat.add(cyl(0.05, 0.07, L.line.y + 0.12, 8), 0x8a6a46, [x, (L.line.y + 0.12) / 2, L.line.z]);
      bat.add(unit.sphereLo, 0x8a6a46, [x, L.line.y + 0.12, L.line.z], [0, 0, 0], [0.07, 0.07, 0.07]);
    }
    const steps = 14;
    for (let i = 0; i < steps; i++) {
      const x0 = lerp(L.line.x0, L.line.x1, i / steps);
      const x1 = lerp(L.line.x0, L.line.x1, (i + 1) / steps);
      const y0 = lineY(x0);
      const y1 = lineY(x1);
      bat.add(cyl(0.012, 0.012, Math.hypot(x1 - x0, y1 - y0) + 0.01, 4), 0xf4f4f0, [(x0 + x1) / 2, (y0 + y1) / 2, L.line.z], [0, 0, Math.PI / 2 - Math.atan2(y1 - y0, x1 - x0)]);
    }
    const lineMat = lambert();
    const towel = hangTowel(scene, bat, lineY, lambert());
    const lineMesh = gmesh(bat, lineMat);
    scene.add(lineMesh);
    const mats = [lineMat, towel.m, towel.peg.material];
    const cloth = (x, build) => {
      const m = lambert();
      mats.push(m);
      const g = new THREE.Group();
      g.position.set(x, lineY(x), L.line.z);
      if (build.isBufferGeometry) {
        const mesh = new THREE.Mesh(build, m);
        mesh.castShadow = mesh.receiveShadow = true;
        g.add(mesh);
      } else {
        const b = new GeoBatch();
        build(b);
        g.add(gmesh(b, m));
      }
      scene.add(g);
      return { g, sw: new Spring(26, 1.4), ph: Math.random() * 6, x, m };
    };
    const shirt = cloth(3.8, (b) => {
      b.rbox(0.5, 0.62, 0.08, 0x5b9bd5, [0, -0.33, 0], undefined, undefined, 0.03);
      b.rbox(0.51, 0.1, 0.085, 0xf4f4f0, [0, -0.2, 0], undefined, undefined, 0.02);
      b.rbox(0.51, 0.1, 0.085, 0xf4f4f0, [0, -0.44, 0], undefined, undefined, 0.02);
      b.rbox(0.22, 0.14, 0.08, 0x5b9bd5, [-0.33, -0.1, 0], [0, 0, 0.55], undefined, 0.03);
      b.rbox(0.22, 0.14, 0.08, 0x5b9bd5, [0.33, -0.1, 0], [0, 0, -0.55], undefined, 0.03);
      b.rbox(0.25, 0.14, 0.09, 0x5b9bd5, [-0.42, -0.22, 0], [0, 0, 0.9], undefined, 0.03); // the left sleeve hangs lower
      b.box(0.04, 0.07, 0.1, 0xe8c15a, [-0.12, 0.0, 0]);
      b.box(0.04, 0.07, 0.1, 0xe8c15a, [0.12, 0.0, 0]);
    });
    const sockGeo = (b) => {
      b.rbox(0.13, 0.32, 0.05, 0xd9443a, [0, -0.17, 0], undefined, undefined, 0.02);
      b.rbox(0.135, 0.05, 0.055, 0xffffff, [0, -0.1, 0], undefined, undefined, 0.012);
      b.rbox(0.135, 0.05, 0.055, 0xffffff, [0, -0.2, 0], undefined, undefined, 0.012);
      b.rbox(0.2, 0.1, 0.05, 0xd9443a, [0.04, -0.34, 0], undefined, undefined, 0.025);
      b.box(0.04, 0.07, 0.07, 0xe8c15a, [0, 0, 0]);
    };
    const sockA = cloth(4.7, sockGeo);
    const sockB = cloth(4.95, sockA.g.children[0].geometry);
    const cloths = [shirt, sockA, sockB];
    const bx = (x0, y0, z0, x1, y1, z1) => new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1));
    world.occluders.push({ id: 'washingLine', boxes: [bx(L.line.x0 - 0.2, 0.8, L.line.z - 0.2, L.line.x1 + 0.2, 1.95, L.line.z + 0.2)], materials: mats, fade: 1, target: 1 });
    P.line = reg({
      shirt, towel, sockA, sockB, cloths: [shirt, towel, sockA, sockB], lineY,
      sockGone: false, gustTime: -1,
      gust() {
        if (this.gustTime !== -1) return;
        this.gustTime = 0;
        shirt.sw.kick(-2.55);
        snd.sfx('whoosh', { volume: .21, pitch: .84 });
      },
      update(dt) {
        const t = this.gustTime;
        if (t >= 0 && t < 4) {
          this.gustTime = Math.min(4, t + dt);
          if (t < .12 && this.gustTime >= .12) {
            sockA.sw.kick(-3.25);
            sockB.sw.kick(-3.9);
          }
          if (t < 1.15 && this.gustTime >= 1.15 && game.mode === 'play') {
            snd.sfx('knock', { volume: .16, pitch: 1.85 });
          }
          towel.pose(this.gustTime);
        }
        towel.g.rotation.x = towel.swing + .035 * Math.sin(.9 * P.time + 2);

        for (const c of cloths) {
          if (Math.abs(c.sw.v) + Math.abs(c.sw.x) > .0005) c.sw.update(dt);
          const breeze = Math.sin(P.time * 0.9 + c.ph) * 0.035 + Math.sin(P.time * 2.3 + c.ph * 2) * 0.012;
          c.g.rotation.x = c.sw.x + breeze;
          c.g.rotation.z = c.sw.x * 0.18;
        }
        sockA.g.visible = !this.sockGone;
      },
      reset() {
        this.sockGone = false;
        this.gustTime = -1;
        towel.pose(0);
        for (const c of cloths) c.sw.reset();
      },
    });
  }

  // =============================================================== the escaped sock (lies on the lawn)
  curSec = 'the escaped sock (lies on the lawn)';
  {
    const b = new GeoBatch();
    b.rbox(0.34, 0.05, 0.13, 0xd9443a, [0, 0.025, 0], undefined, undefined, 0.02);
    b.rbox(0.07, 0.055, 0.135, 0xffffff, [-0.07, 0.027, 0], undefined, undefined, 0.012);
    b.rbox(0.07, 0.055, 0.135, 0xffffff, [0.03, 0.027, 0], undefined, undefined, 0.012);
    b.rbox(0.13, 0.05, 0.2, 0xd9443a, [0.2, 0.025, 0.04], [0, 0.5, 0], undefined, 0.02);
    const g = new THREE.Group();
    g.add(mesh(b));
    g.visible = false;
    scene.add(g);
    P.sock = reg({
      group: g, x: 0, z: 0, active: false, carried: false, seatY: 0.055, home: { x: 4.9, z: -2.1 },
      place(x, z, rot = 0.6) {
        this.x = x;
        this.z = z;
        g.position.set(x, hAt(x, z) + 0.002, z);
        g.rotation.set(0, rot, 0);
        g.visible = true;
        this.active = true;
      },
      reset() {
        this.active = false;
        this.carried = false;
        g.visible = false;
        if (g.parent !== scene) scene.add(g);
      },
    });
  }

  // =============================================================== bucket
  curSec = 'bucket';
  {
    const g = new THREE.Group();
    g.position.set(L.bucket.x, 0, L.bucket.z);
    scene.add(g);
    const b = new GeoBatch();
    b.add(cyl(0.31, 0.38, 0.44, 14), 0xd45d4a, [0, 0.22, 0]);
    b.add(cyl(.438,.432,.029,28),0xffac74,[0,.441,0]);
      b.add(cyl(0.4, 0.4, 0.05, 28), 0xb44a3a, [0, 0.025, 0]);
    b.add(cyl(0.285, 0.285, 0.02, 14), 0xe06f5b, [0, 0.445, 0]);
    b.add(new THREE.TorusGeometry(0.2, 0.014, 5, 16, Math.PI), 0x8b8f96, [0.5, 0.04, 0.1], [Math.PI / 2, 0, 0.3]);
    const { pivot, inner } = pivoted(g, 0, 0, 0);
    inner.add(mesh(b));
    P.bucket = reg({
      group: g, pivot, inner, x: L.bucket.x, z: L.bucket.z, seatY: 0.455, wob: new Spring(230, 5), lift: 0, _lift: 0, lifted: false,
      update(dt) {
        this.wob.update(dt);
        this._lift = damp(this._lift, this.lift, 7, dt);
        // Tip about the tangent to the rim on the side opposite the cat.
        const dir = this.liftDir;
        pivot.rotation.z = this.wob.x * .7 + this._lift * (dir?.x || 0);
        pivot.rotation.x = -this._lift * (dir?.z || 0);
        if (dir && this._lift < .001 && !this.lift) this.centerPivot();
        inner.position.y = 0;
        inner.scale.y = 1 + this.wob.x * 0.15;
      },
      reset() {
        this.wob.reset();
        this.lift = this._lift = 0;
        this.centerPivot();
      },
      centerPivot() {
        this.liftDir = null;
        pivot.position.set(0, 0, 0);
        inner.position.set(0, 0, 0);
      },
      bong(amp = 5) {
        this.wob.kick(amp);
      },
      /** pivot on the edge furthest from `dx,dz` so the near side lifts */
      setLiftSide(dx, dz) {
        const l = Math.hypot(dx, dz) || 1;
        pivot.position.set((-dx / l) * 0.38, 0, (-dz / l) * 0.38);
        inner.position.set((dx / l) * 0.38, 0, (dz / l) * 0.38);
        this.liftDir = { x: dx / l, z: dz / l };
      },
    });
  }

  // =============================================================== molehill
  curSec = 'molehill';
  {
    const R = L.mole.r;
    const H = L.mole.h;
    const prof = (r) => Math.pow(Math.max(0, 1 - (r / R) ** 2), 1.15);
    const pts = [];
    for (let i = 0; i <= 14; i++) {
      const r = (i / 14) * R;
      pts.push(new THREE.Vector2(r, prof(r)));
    }
    const lg = new THREE.LatheGeometry(pts, 20);
    lg.deleteAttribute('uv');
    const cols = new Float32Array(lg.attributes.position.count * 3);
    const c1 = new THREE.Color(0x7a5a3c);
    const c2 = new THREE.Color(0x967552);
    const tc = new THREE.Color();
    for (let i = 0; i < lg.attributes.position.count; i++) {
      tc.copy(c1).lerp(c2, lg.attributes.position.getY(i));
      cols[i * 3] = tc.r;
      cols[i * 3 + 1] = tc.g;
      cols[i * 3 + 2] = tc.b;
    }
    lg.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    const g = new THREE.Group();
    g.position.set(L.mole.x, 0, L.mole.z);
    const m = new THREE.Mesh(lg, propMat);
    m.castShadow = m.receiveShadow = true;
    m.scale.y = H;
    g.add(m);
    const rb = new GeoBatch();
    rb.add(cyl(R * 1.18, R * 1.25, 0.012, 16), 0x6b4f35, [0, 0.006, 0]);
    for (let i = 0; i < 7; i++) rb.add(unit.sphereLo, 0x7a5a3c, [Math.cos(i * 0.9) * R * 1.25, 0.02, Math.sin(i * 0.9) * R * 1.25], [0, 0, 0], [0.07, 0.04, 0.06]);
    g.add(mesh(rb, false));
    scene.add(g);
    const mole = reg({
      group: g, mound: m, x: L.mole.x, z: L.mole.z, R, H, k: 1, kT: 1,
      height(x, z) {
        const d = Math.hypot(x - this.x, z - this.z);
        return d >= R ? 0 : H * this.k * prof(d);
      },
      update(dt) {
        if (this.rate) this.k = damp(this.k, this.kT, this.rate, dt);
        m.scale.y = Math.max(0.01, H * this.k);
      },
      reset() {
        this.k = this.kT = 1;
        this.rate = 0;
      },
    });
    world.bumps.push((x, z) => mole.height(x, z));
    P.mole = mole;
  }

  // =============================================================== a small patch of sun
  curSec = 'a small patch of sun';
  {
    const tex = canvasTex(128, 128, (g, w, h) => {
      const gr = g.createRadialGradient(64, 64, 4, 64, 64, 62);
      gr.addColorStop(0, 'rgba(255,230,150,0.75)');
      gr.addColorStop(0.55, 'rgba(255,210,110,0.4)');
      gr.addColorStop(1, 'rgba(255,220,140,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
    });
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(2.1, 2.1),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.8, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })
    );
    m.rotation.x = -Math.PI / 2;
    m.position.set(L.sunPatch.x, 0.05, L.sunPatch.z);
    m.renderOrder = 2;
    scene.add(m);
    P.sunPatch = reg({ mesh: m, x: L.sunPatch.x, z: L.sunPatch.z, update() { m.material.opacity = 0.74 + Math.sin(P.time * 1.1) * 0.06; } });
  }

  // =============================================================== tennis ball
  curSec = 'tennis ball';
  {
    const b = new GeoBatch();
    b.add(unit.sphere, 0xd9e84a, [0, 0, 0], [0, 0, 0], [0.17, 0.17, 0.17]);
    b.add(new THREE.TorusGeometry(0.168, 0.012, 5, 18), 0xf4f7d8, [0, 0, 0], [0, 0.6, 0]);
    b.add(new THREE.TorusGeometry(0.168, 0.012, 5, 18), 0xf4f7d8, [0, 0, 0], [1.2, 0.2, 0]);
    const g = new THREE.Group();
    const inner = new THREE.Group();
    inner.add(mesh(b));
    g.add(inner);
    g.visible = false;
    scene.add(g);
    P.ball = reg({
      group: g, inner, x: 0, z: 0, y: 0.17, vx: 0, vz: 0, vy: 0, active: false, r: 0.17, squash: 0, held: false, seatY: 0.1, flying: false,
      place(x, z) {
        this.x = x;
        this.z = z;
        this.y = 0.17;
        this.vx = this.vz = this.vy = 0;
        this.active = true;
        g.visible = true;
        this.sync();
      },
      sync() {
        g.position.set(this.x, this.y - 0.17 * (1 - 1), this.z);
      },
      kick(vx, vz) {
        this.vx = vx;
        this.vz = vz;
      },
      update(dt) {
        if (!this.active) return;
        if (!this.held) {
          // gravity + bounce, ground friction
          if (this.y > 0.17 || this.vy !== 0) {
            this.vy -= 9.8 * dt;
            this.y += this.vy * dt;
            if (this.y <= 0.17) {
              this.y = 0.17;
              if (Math.abs(this.vy) > 1.2) snd.sfx('boing', { volume: Math.min(0.8, Math.abs(this.vy) * 0.2) });
              this.vy = Math.abs(this.vy) > 0.9 ? -this.vy * 0.55 : 0;
            }
          }
          const sp = Math.hypot(this.vx, this.vz);
          if (sp > 0.02) {
            const f = Math.max(0, 1 - (this.y > 0.2 ? 0.1 : 1.1) * dt);
            this.vx *= f;
            this.vz *= f;
            let nx = this.x + this.vx * dt;
            let nz = this.z + this.vz * dt;
            if (!this.flying) {
              if (game.collision.blockedNoBounds(nx, this.y < 0.5 ? nz : nz, 0.12) || nx > 6.8 || nx < -6.7 || nz > 11.6 || nz < -11.6) {
                if (game.collision.blockedNoBounds(nx, this.z, 0.12) || nx > 6.8 || nx < -6.7) this.vx *= -0.5;
                else this.vz *= -0.5;
                nx = this.x + this.vx * dt;
                nz = this.z + this.vz * dt;
              }
            }
            this.x = nx;
            this.z = nz;
            inner.rotation.x += (this.vz * dt) / this.r;
            inner.rotation.z -= (this.vx * dt) / this.r;
          } else {
            this.vx = this.vz = 0;
          }
          // the cats nudge it along
          if (!this.flying && this.y < 0.3) {
            for (const c of game.cats) {
              if (c.visibleScale < 0.9) continue;
              const dx = this.x - c.pos.x;
              const dz = this.z - c.pos.z;
              const rr = c === game.phoebus ? 0.42 : 0.3;
              const d = Math.hypot(dx, dz);
              if (d < rr && c.speed > 0.4) {
                this.vx += (dx / (d || 1)) * Math.max(1.6, c.speed * 0.9);
                this.vz += (dz / (d || 1)) * Math.max(1.6, c.speed * 0.9);
              }
            }
          }
        }
        const gy = hAt(this.x, this.z);
        const sq = 1 - this.squash * 0.55;
        inner.scale.set(1 + this.squash * 0.3, sq, 1 + this.squash * 0.3);
        g.position.set(this.x, (this.held ? this.y : this.y + gy) - 0.17 * this.squash * 0.55, this.z);
      },
      /** height of the ball's top under (x,z): only while it is held down under a seated cat */
      bump(x, z) {
        if (!this.held || !this.active) return 0;
        const d = Math.hypot(x - this.x, z - this.z);
        return d >= 0.2 ? 0 : 0.153 * Math.pow(1 - (d / 0.2) ** 2, 1.15);
      },
      reset() {
        this.active = false;
        g.visible = false;
        this.vx = this.vz = this.vy = 0;
        this.squash = 0;
        this.held = false;
        this.flying = false;
      },
    });
  }

  world.bumps.push((x, z) => P.ball.bump(x, z));

  // =============================================================== wheelbarrow
  curSec = 'wheelbarrow';
  {
    const g = new THREE.Group();
    g.position.set(L.barrow.x, 0, L.barrow.z);
    scene.add(g);
    const b = new GeoBatch();
    const tray = 0x3f8d6c;
    b.rbox(0.74, 0.05, 0.92, tray, [0, 0.36, 0], undefined, undefined, 0.02);
    for (const s of [-1, 1]) b.rbox(0.05, 0.28, 0.98, tray, [s * 0.395, 0.5, 0], [0, 0, -s * 0.12], undefined, 0.02);
    b.rbox(0.82, 0.28, 0.05, tray, [0, 0.5, 0.49], [-0.14, 0, 0], undefined, 0.02);
    b.rbox(0.8, 0.22, 0.05, tray, [0, 0.47, -0.49], [0.1, 0, 0], undefined, 0.02);
    b.add(unit.sphere, 0x5b4332, [0, 0.41, 0], [0, 0, 0], [0.34, 0.07, 0.42]); // the soil they keep putting in
    // wheel at the nose
    b.add(new THREE.TorusGeometry(0.19, 0.065, 8, 18), 0x2f3138, [0, 0.2, 0.62], [0, Math.PI / 2, 0]);
    b.add(unit.sphereLo, 0xb0b4bc, [0, 0.2, 0.62], [0, 0, 0], [0.07, 0.07, 0.07]);
    for (const s of [-1, 1]) b.box(0.03, 0.04, 0.4, 0x6b6e75, [s * 0.1, 0.34, 0.52], [0.25, 0, 0]);
    // legs and handles at the back
    for (const s of [-1, 1]) {
      b.add(cyl(0.025, 0.025, 0.34, 6), 0x8a6a46, [s * 0.27, 0.17, -0.36]);
      b.add(cyl(0.03, 0.03, 0.72, 6), 0xb99a6c, [s * 0.3, 0.4, -0.78], [Math.PI / 2 - 0.12, 0, 0]);
      b.add(unit.sphereLo, 0xb99a6c, [s * 0.3, 0.37, -1.12], [0, 0, 0], [0.04, 0.04, 0.05]);
    }
    const { pivot, inner } = pivoted(g, 0, 0, 0.62);
    inner.add(mesh(b));
    P.barrow = reg({
      group: g, pivot, inner, x: L.barrow.x, z: L.barrow.z, tilt: 0, seatY: 0.43, wob: new Spring(150, 6),
      update(dt) {
        this.wob.update(dt);
        pivot.rotation.x = this.tilt + this.wob.x * 0.4;
      },
      reset() {
        this.tilt = 0;
        this.wob.reset();
      },
      /** the point on the soil where a cat sits, at the current tilt (world) */
      seatPoint(out) {
        g.updateMatrixWorld(true);
        return out.set(0, 0.45, -0.06).applyMatrix4(inner.matrixWorld);
      },
    });
  }

  // =============================================================== snail
  curSec = 'snail';
  {
    const g = new THREE.Group();
    g.position.set(L.snail.x, L.snail.y + 0.002, L.snail.z);
    g.rotation.y = 0.9;
    scene.add(g);
    const sb = new GeoBatch();
    sb.add(unit.sphere, 0xb5733a, [0, 0.09, -0.01], [0, 0, 0], [0.065, 0.09, 0.09]);
    sb.add(new THREE.TorusGeometry(0.045, 0.014, 6, 12), 0xd9a15f, [0.058, 0.09, -0.01], [0, Math.PI / 2, 0]);
    sb.add(new THREE.TorusGeometry(0.045, 0.014, 6, 12), 0xd9a15f, [-0.058, 0.09, -0.01], [0, Math.PI / 2, 0]);
    sb.add(unit.sphereLo, 0xd9a15f, [0, 0.12, -0.01], [0, 0, 0], [0.035, 0.035, 0.035]);
    g.add(mesh(sb));
    const bodyG = new THREE.Group();
    const bb = new GeoBatch();
    bb.add(unit.sphere, 0xc9bf9f, [0, 0.03, 0.1], [0, 0, 0], [0.04, 0.032, 0.14]);
    bb.add(unit.sphere, 0xc9bf9f, [0, 0.05, 0.22], [0, 0, 0], [0.035, 0.035, 0.04]);
    bb.add(cyl(0.006, 0.006, 0.07, 4), 0xc9bf9f, [-0.016, 0.1, 0.24], [0.2, 0, 0.1]);
    bb.add(cyl(0.006, 0.006, 0.07, 4), 0xc9bf9f, [0.016, 0.1, 0.24], [0.2, 0, -0.1]);
    bb.add(unit.sphereLo, 0x222222, [-0.02, 0.138, 0.25], [0, 0, 0], [0.011, 0.011, 0.011]);
    bb.add(unit.sphereLo, 0x222222, [0.02, 0.138, 0.25], [0, 0, 0], [0.011, 0.011, 0.011]);
    bodyG.add(mesh(bb, false));
    g.add(bodyG);
    P.snail = reg({
      group: g, bodyG, x: L.snail.x, z: L.snail.z, y: L.snail.y, retract: 0, _r: 0, target: 0,
      update(dt) {
        this._r = damp(this._r, this.target, this.target > this._r ? 9 : 1.2, dt);
        bodyG.scale.set(1, 1 - this._r * 0.6, Math.max(0.05, 1 - this._r * 0.96));
        bodyG.visible = this._r < 0.97;
      },
      reset() {
        this.target = this._r = 0;
      },
    });
  }

  // =============================================================== frog
  curSec = 'frog';
  {
    const b = new GeoBatch();
    b.add(unit.sphere, 0x6fbf5a, [0, 0.1, 0], [0, 0, 0], [0.12, 0.1, 0.16]);
    b.add(unit.sphere, 0xcfe69a, [0, 0.07, 0.04], [0, 0, 0], [0.09, 0.07, 0.1]);
    for (const s of [-1, 1]) {
      b.add(unit.sphereLo, 0x6fbf5a, [s * 0.065, 0.185, 0.1], [0, 0, 0], [0.04, 0.04, 0.04]);
      b.add(unit.sphereLo, 0x1e2a1a, [s * 0.065, 0.19, 0.135], [0, 0, 0], [0.022, 0.022, 0.01]);
      b.add(unit.sphere, 0x5aab4a, [s * 0.1, 0.06, -0.08], [0, 0, 0], [0.04, 0.05, 0.11]);
    }
    const g = new THREE.Group();
    g.add(mesh(b));
    g.visible = false;
    scene.add(g);
    P.frog = reg({
      group: g,
      reset() {
        g.visible = false;
      },
    });
  }

  // =============================================================== lump + Mister Mouse
  curSec = 'lump + Mister Mouse';
  {
    const lb = new GeoBatch();
    lb.add(unit.sphere, 0x6b4a32, [0, 0, 0], [0, 0, 0], [0.26, 0.13, 0.24]);
    lb.add(unit.sphereLo, 0x7e5b3e, [0.12, 0.02, 0.1], [0, 0, 0], [0.1, 0.06, 0.09]);
    lb.add(unit.sphereLo, 0x9a9aa4, [0.0, 0.1, 0.02], [0, 0, 0], [0.04, 0.07, 0.025]); // something grey: an ear
    lb.add(cyl(0.008, 0.008, 0.16, 4), 0xd9a0a0, [-0.14, 0.07, -0.08], [0.6, 0, 0.9]); // and a bit of tail
    const lg = new THREE.Group();
    lg.position.set(L.lump.x, 0.14, L.lump.z);
    lg.add(mesh(lb));
    scene.add(lg);
    P.lump = reg({
      group: lg, x: L.lump.x, z: L.lump.z, gone: false, k: 1,
      update() {
        lg.visible = !this.gone;
        lg.scale.y = this.k;
      },
      reset() {
        this.gone = false;
        this.k = 1;
      },
    });
    // Mister Mouse: small, battered, grey, one ear. Origin = the base of the ear he is carried by.
    const mb = new GeoBatch();
    const E = [0, 0.1, 0.08];
    const at = (x, y, z) => [x - E[0], y - E[1], z - E[2]];
    mb.add(unit.sphere, 0x9d9da8, at(0, 0.06, -0.02), [0, 0, 0], [0.07, 0.062, 0.12]);
    mb.add(unit.sphere, 0x9d9da8, at(0, 0.075, 0.1), [0, 0, 0], [0.052, 0.05, 0.07]);
    mb.add(unit.sphereLo, 0xe08c94, at(0, 0.07, 0.17), [0, 0, 0], [0.016, 0.014, 0.014]);
    mb.add(unit.sphere, 0xa9a9b4, at(0.035, 0.12, 0.07), [0, 0, 0.2], [0.04, 0.055, 0.012]); // the one ear
    mb.add(unit.sphereLo, 0xe9a9b2, at(0.04, 0.12, 0.078), [0, 0, 0.2], [0.026, 0.038, 0.01]);
    mb.add(unit.sphereLo, 0x77777f, at(-0.03, 0.115, 0.07), [0, 0, 0], [0.018, 0.012, 0.012]); // a torn stump where the other was
    mb.add(unit.sphereLo, 0x1c1c22, at(0.028, 0.095, 0.14), [0, 0, 0], [0.011, 0.011, 0.008]);
    mb.add(unit.sphereLo, 0x4d4d56, at(-0.028, 0.095, 0.14), [0, 0, 0], [0.012, 0.012, 0.008]); // a button for the other eye
    mb.box(0.045, 0.008, 0.012, 0x56565e, at(0.0, 0.123, -0.02)); // a stitched patch
    mb.box(0.012, 0.008, 0.045, 0x56565e, at(0.0, 0.123, -0.02));
    for (let i = 0; i < 6; i++) mb.add(unit.sphereLo, 0xd9a0a0, at(Math.sin(i * 0.9) * 0.03, 0.03 + i * 0.002, -0.13 - i * 0.04), [0, 0, 0], [0.011, 0.011, 0.03]);
    const mg = new THREE.Group();
    const mm = mesh(mb);
    mg.add(mm);
    mg.visible = false;
    scene.add(mg);
    P.mouse = reg({
      group: mg, mode: 'hidden', carrier: null, E,
      show() {
        mg.visible = true;
      },
      reset() {
        mg.visible = false;
        this.mode = 'hidden';
        this.carrier = null;
        if (mg.parent !== scene) scene.add(mg);
        mg.rotation.set(0, 0, 0);
        mg.scale.setScalar(1);
      },
    });
  }

  // =============================================================== trowel (on the bench)
  curSec = 'trowel (on the bench)';
  {
    const b = new GeoBatch();
    b.add(cyl(0.022, 0.022, 0.15, 8), 0xd9742f, [0, 0, -0.1], [Math.PI / 2, 0, 0]);
    b.box(0.07, 0.012, 0.2, 0xbac2ca, [0, 0, 0.06]);
    b.add(cyl(0.012, 0.012, 0.05, 6), 0x8b8f96, [0, 0, -0.02], [Math.PI / 2, 0, 0]);
    const g = new THREE.Group();
    g.add(mesh(b));
    const home = { x: L.trowel.x, y: 0.585, z: L.trowel.z };
    g.position.set(home.x, home.y, home.z);
    g.rotation.y = 0.6;
    scene.add(g);
    P.trowel = reg({
      group: g, home, state: 'bench',
      reset() {
        this.state = 'bench';
        g.position.set(home.x, home.y, home.z);
        g.rotation.set(0, 0.6, 0);
      },
      async fall(dx, dz) {
        if (this.state !== 'bench') return;
        this.state = 'falling';
        const x0 = g.position.x;
        const z0 = g.position.z;
        const x1 = L.benchBed.x + 0.05;
        const z1 = L.benchBed.z - 0.15;
        await P.run(0.62, (u) => {
          g.position.set(lerp(x0, x1, u), lerp(home.y, 0.1, u * u) + Math.sin(u * Math.PI) * 0.18, lerp(z0, z1, u));
          g.rotation.x = u * 1.0; // blade-first
          g.rotation.y = 0.6 + u * 1.8;
        });
        // lands point down, leaning
        g.position.set(x1, 0.04, z1);
        g.rotation.set(1.2, 2.4, 0);
        this.state = 'down';
      },
    });
  }

  // =============================================================== butterfly + a falling petal
  curSec = 'butterfly + a falling petal';
  {
    const wing = new THREE.Group();
    const wb = new GeoBatch();
    wb.add(unit.sphere, 0xff9a3c, [0.07, 0, 0], [0, 0, 0], [0.09, 0.006, 0.07]);
    wb.add(unit.sphere, 0xfff0d0, [0.06, 0, -0.03], [0, 0, 0], [0.035, 0.007, 0.03]);
    const wm = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    const w1 = new THREE.Group();
    w1.add(wb.mesh(wm, {}));
    const w2 = new THREE.Group();
    const wb2 = new GeoBatch();
    wb2.add(unit.sphere, 0xff9a3c, [-0.07, 0, 0], [0, 0, 0], [0.09, 0.006, 0.07]);
    wb2.add(unit.sphere, 0xfff0d0, [-0.06, 0, -0.03], [0, 0, 0], [0.035, 0.007, 0.03]);
    w2.add(wb2.mesh(wm, {}));
    const bodyb = new GeoBatch();
    bodyb.add(unit.sphereLo, 0x3a2d28, [0, 0, 0], [0, 0, 0], [0.012, 0.012, 0.06]);
    const g = new THREE.Group();
    g.add(w1, w2, bodyb.mesh(propMat, {}));
    g.visible = false;
    scene.add(g);
    P.butterfly = reg({
      group: g, w1, w2, active: false, flap: 0,
      update(dt) {
        if (!this.active) return;
        this.flap += dt * 28;
        const a = Math.sin(this.flap) * 0.9 + 0.2;
        w1.rotation.z = a;
        w2.rotation.z = -a;
      },
      reset() {
        this.active = false;
        g.visible = false;
      },
    });
    const pm = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshLambertMaterial({ color: 0xffd0df }));
    pm.scale.set(0.075, 0.012, 0.05);
    pm.visible = false;
    scene.add(pm);
    P.petal = reg({
      mesh: pm,
      reset() {
        pm.visible = false;
        if (pm.parent !== scene) scene.add(pm);
      },
    });
  }

  // =============================================================== dirt flung by digging (instanced spheres)
  curSec = 'dirt flung by digging (instanced spheres)';
  {
    const im = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ color: 0x6b4a32 }), 64);
    im.frustumCulled = false;
    im.visible = false;
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < 64; i++) im.setMatrixAt(i, zero);
    scene.add(im);
    const pp = new Float32Array(64 * 3);
    const vv = new Float32Array(64 * 3);
    const age = new Float32Array(64).fill(99);
    const dm = new THREE.Object3D();
    let nx = 0;
    P.dirt = {
      emit(x, y, z, vx, vy, vz) {
        const i = nx++ % 64;
        pp[i * 3] = x;
        pp[i * 3 + 1] = y;
        pp[i * 3 + 2] = z;
        vv[i * 3] = vx;
        vv[i * 3 + 1] = vy;
        vv[i * 3 + 2] = vz;
        age[i] = 0;
        im.visible = true;
      },
      burst(x, y, z, n, dirx, dirz, spread = 1) {
        for (let k = 0; k < n; k++) this.emit(x, y, z, dirx * (1 + Math.random() * 1.6) + (Math.random() - 0.5) * spread, 1.5 + Math.random() * 1.6, dirz * (1 + Math.random() * 1.6) + (Math.random() - 0.5) * spread);
      },
      update(dt) {
        let dirty = false;
        for (let i = 0; i < 64; i++) {
          if (age[i] > 90) continue;
          age[i] += dt;
          const b = i * 3;
          vv[b + 1] -= 9.8 * dt;
          pp[b] += vv[b] * dt;
          pp[b + 1] += vv[b + 1] * dt;
          pp[b + 2] += vv[b + 2] * dt;
          if (pp[b + 1] < 0.02 || age[i] > 1.4) {
            im.setMatrixAt(i, zero);
            age[i] = 99;
            dirty = true;
            continue;
          }
          dm.position.set(pp[b], pp[b + 1], pp[b + 2]);
          dm.scale.setScalar(0.04 + (i % 3) * 0.012);
          dm.updateMatrix();
          im.setMatrixAt(i, dm.matrix);
          dirty = true;
        }
        if (dirty) im.instanceMatrix.needsUpdate = true;
        else if (im.visible) im.visible = false;
      },
      reset() {
        for (let i = 0; i < 64; i++) {
          age[i] = 99;
          im.setMatrixAt(i, zero);
        }
        im.instanceMatrix.needsUpdate = true;
      },
    };
    reg(P.dirt);
  }

  // ------------------------------------------------------------------- frame update, reset, tidy-up
  const fr = new THREE.Frustum();
  const pm4 = new THREE.Matrix4();
  const v3 = new THREE.Vector3();
  let retT = 0;
  P.update = (dt) => {
    P.time += dt;
    P.puffs.update(dt);
    for (let i = jobs.length - 1; i >= 0; i--) {
      const j = jobs[i];
      j.t += dt;
      const u = Math.min(1, j.t / j.dur);
      j.fn(u, dt);
      if (u >= 1) {
        jobs.splice(i, 1);
        j.res();
      }
    }
    for (let i = 0; i < updaters.length; i++) updaters[i].update(dt);
    // knocked things go back to where they belong, once nobody is looking
    retT -= dt;
    if (retT <= 0 && P.returns.length) {
      retT = 1;
      game.camera.updateMatrixWorld();
      pm4.multiplyMatrices(game.camera.projectionMatrix, game.camera.matrixWorldInverse);
      fr.setFromProjectionMatrix(pm4);
      for (let i = P.returns.length - 1; i >= 0; i--) {
        const r = P.returns[i];
        if (r.state !== 'down') {
          P.returns.splice(i, 1);
          continue;
        }
        const age = P.time - r.since;
        const cx = r.group.position.x;
        const cz = r.group.position.z;
        const seen = fr.containsPoint(v3.set(cx, 0.4, cz));
        if (game.mode === 'play' && age > 22 && (!seen || age > 70) && !game.busyProp) {
          P.returns.splice(i, 1);
          r.restore();
        }
      }
    }
  };
  P.reset = () => {
    jobs.length = 0;
    P.puffs.reset();
    P.returns.length = 0;
    P.puddle.reset();
    for (const r of resetters) r.reset();
    P.line.sockGone = false;
    P.sock.reset();
  };
  P.restoreAll = () => {
    for (const r of P.returns.splice(0)) r.reset();
    for (const p of P.pots) p.reset();
    for (const b of P.boots) b.reset();
    P.can.reset();
    P.puddle.reset();
    P.gnome.reset();
    P.trowel.reset();
  };
  P.occluderMats = decorMats;

  // pots belong to the occluder set: a tall pot can hide a cat standing behind it
  {
    const bx = (x0, y0, z0, x1, y1, z1) => new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1));
    world.occluders.push({
      id: 'pots',
      boxes: L.pots.map((p) => bx(p.x - 0.55, 0, p.z - 0.55, p.x + 0.55, 1.3, p.z + 0.55)),
      materials: [...new Set(decorMats)],
      fade: 1,
      target: 1,
    });
  }
  P.reset();
  delete scene.add;
  P.sections = sections;
  return P;
}
