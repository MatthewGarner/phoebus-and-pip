import * as THREE from 'three';
import { lambert, unit, cyl, mulberry } from '../util/geo.js';
import { geoOf, ball, rod } from './art.js';

const PALETTES = [
  { top: 0xc7763a, low: 0x8e4a26, wing: 0xa65d2c, tail: 0x5b3320, breast: 0xd88b4a }, // brown
  { top: 0xfbf6e8, low: 0xd8d0bb, wing: 0xefe7d2, tail: 0xc9c0aa, breast: 0xffffff }, // white
  { top: 0x9a9388, low: 0x6b655d, wing: 0x7e776c, tail: 0x3d3a36, breast: 0xb4ada0 }, // speckled grey
  { top: 0x3a3a40, low: 0x1f1f24, wing: 0x2c2c33, tail: 0x15151a, breast: 0x4a4a52 }, // black
  { top: 0xe3b25a, low: 0xb98030, wing: 0xcf9742, tail: 0x8a5d22, breast: 0xf0c880 }, // gold
];

function bodyGeo(p) {
  return geoOf((b) => {
    ball(b, p.top, p.low, 0, 0.28, 0, 0.155, 0.165, 0.2, new THREE.IcosahedronGeometry(1, 2));
    ball(b, p.breast, p.low, 0, 0.3, 0.1, 0.13, 0.15, 0.13, new THREE.IcosahedronGeometry(1, 2));
    // tail: a little fan that sits up
    ball(b, p.tail, p.tail, 0, 0.4, -0.2, 0.045, 0.12, 0.08, unit.sphereTiny, [-0.5, 0, 0]);
    ball(b, p.tail, p.tail, 0.05, 0.37, -0.19, 0.03, 0.09, 0.07, unit.sphereTiny, [-0.5, 0, -0.4]);
    ball(b, p.tail, p.tail, -0.05, 0.37, -0.19, 0.03, 0.09, 0.07, unit.sphereTiny, [-0.5, 0, 0.4]);
    // wings folded along the sides
    ball(b, p.wing, p.low, 0.135, 0.29, -0.02, 0.04, 0.115, 0.17, unit.sphereTiny, [0, 0, 0.15]);
    ball(b, p.wing, p.low, -0.135, 0.29, -0.02, 0.04, 0.115, 0.17, unit.sphereTiny, [0, 0, -0.15]);
    // legs and feet
    for (const s of [-1, 1]) {
      rod(b, [s * 0.05, 0.16, 0.01], [s * 0.05, 0.015, 0.03], 0.011, 0xe39a3a, 5);
      b.add(unit.sphereTiny, 0xe39a3a, [s * 0.05, 0.008, 0.06], [0, 0, 0], [0.035, 0.009, 0.06]);
    }
  });
}

function headGeo(p) {
  return geoOf((b) => {
    ball(b, p.top, p.low, 0, 0.0, 0.01, 0.05, 0.09, 0.05, unit.sphereTiny, [0.25, 0, 0]); // neck
    ball(b, p.top, p.breast, 0, 0.09, 0.045, 0.058, 0.058, 0.066, unit.sphereLo);
    b.add(unit.cone4, 0xf0a63a, [0, 0.085, 0.13], [Math.PI / 2, Math.PI / 4, 0], [0.022, 0.06, 0.016]); // beak
    ball(b, 0xe23b3b, 0xb02424, 0, 0.17, 0.035, 0.018, 0.04, 0.05, unit.sphereTiny); // comb
    ball(b, 0xe23b3b, 0xb02424, 0, 0.145, 0.07, 0.014, 0.03, 0.02, unit.sphereTiny);
    ball(b, 0xe23b3b, 0xb02424, 0, 0.045, 0.1, 0.014, 0.034, 0.018, unit.sphereTiny); // wattle
    for (const s of [-1, 1]) {
      b.add(unit.sphereTiny, 0x151210, [s * 0.05, 0.1, 0.07], [0, 0, 0], [0.012, 0.014, 0.01]);
      b.add(unit.sphereTiny, 0xffe9a8, [s * 0.047, 0.103, 0.075], [0, 0, 0], [0.005, 0.006, 0.004]);
    }
  });
}

/** Hens that peck, mill about and watch, inside a rectangle of the run (clear of the hen house). */
export class Hens {
  constructor(parent, run, avoid, count = 5, seed = 3) {
    this.rng = mulberry(seed);
    this.run = run; // { x0, x1, z0, z1 }
    this.avoid = avoid; // { x0, x1, z0, z1 } the hen house footprint
    this.group = new THREE.Group();
    parent.add(this.group);
    this.hens = [];
    this.watchT = 0;
    this.watchP = null;
    this.time = 0;
    this.cats = null; // the cats (set by the game): a hen near one scatters a little and regroups; all of them turn to look when one meows
    this.eggs = [];
    this.eggMat = new THREE.MeshLambertMaterial({ color: 0xf3ead6 });
    this.parent = parent;
    const mat = lambert();
    for (let i = 0; i < count; i++) {
      const p = PALETTES[i % PALETTES.length];
      const g = new THREE.Group();
      const body = new THREE.Mesh(bodyGeo(p), mat);
      body.castShadow = true;
      body.receiveShadow = true;
      const headPivot = new THREE.Group();
      headPivot.position.set(0, 0.36, 0.17);
      const head = new THREE.Mesh(headGeo(p), mat);
      head.castShadow = true;
      headPivot.add(head);
      g.add(body, headPivot);
      this.group.add(g);
      const h = {
        g, body, headPivot, state: 'peck', t: 0, dur: 1, pecks: 0, peckPhase: 0, tx: 0, tz: 0, yaw: this.rng() * 6.28, speed: 0, bob: this.rng() * 6,
        headYaw: 0, headTilt: 0, headDip: 0, scale: 0.92 + this.rng() * 0.2, sleepy: 0,
      };
      this.place(h);
      g.scale.setScalar(h.scale);
      this.hens.push(h);
    }
  }

  place(h) {
    for (let k = 0; k < 40; k++) {
      const x = this.run.x0 + this.rng() * (this.run.x1 - this.run.x0);
      const z = this.run.z0 + this.rng() * (this.run.z1 - this.run.z0);
      if (this.clear(x, z, 0.3)) {
        h.g.position.set(x, 0, z);
        return;
      }
    }
    h.g.position.set(this.run.x0 + 0.4, 0, this.run.z0 + 0.4);
  }

  clear(x, z, m = 0.25) {
    const a = this.avoid;
    if (x > a.x0 - m && x < a.x1 + m && z > a.z0 - m && z < a.z1 + m) return false;
    for (const o of this.hens) if (o.g.position.distanceToSquared(new THREE.Vector3(x, 0, z)) < 0.12) return false;
    return true;
  }

  /**
   * Autumn dusk: the hens go up on the roost (a perch across the run, R = { x, z, y, hw }) and sit in a row with their heads tucked
   * into their backs, fluffed up, breathing. A cat that meows close by makes them all bring their heads out and look. null: back down.
   */
  roost(R) {
    this.roosting = R || null;
    const n = this.hens.length;
    this.hens.forEach((h, i) => {
      h.body.rotation.set(0, 0, 0);
      if (!R) {
        h.headPivot.position.set(0, 0.36, 0.17);
        h.headPivot.rotation.set(0, 0, 0);
        h.g.scale.setScalar(h.scale);
        h.state = 'peck';
        h.t = 0;
        h.dur = 1;
        h.speed = 0;
        this.place(h);
        return;
      }
      const x = R.x - R.hw * 0.78 + (i / Math.max(1, n - 1)) * R.hw * 1.56;
      h.g.position.set(x, R.y - 0.085, R.z + (i % 2 ? 0.02 : -0.02));
      h.yaw = Math.PI + (i % 2 ? 0.22 : -0.18);
      h.g.rotation.set(0, h.yaw, 0);
      h.tuck = 1;
      h.side = i % 2 ? 1 : -1;
    });
  }

  /** every hen stops and looks at (x,z), one eye at a time */
  watch(x, z, sec = 3) {
    this.watchT = sec;
    this.watchP = { x, z };
  }

  /** one hen lays an egg (squats, shivers, and there it is on the ground behind her) */
  layEgg(i = 1) {
    const h = this.hens[i % this.hens.length];
    h.state = 'lay';
    h.t = 0;
    h.dur = 2.2;
    h.laid = false;
    h.speed = 0;
    this.layer = h;
  }

  clearEggs() {
    for (const e of this.eggs) e.parent && e.parent.remove(e);
    this.eggs.length = 0;
  }

  pickState(h) {
    const r = this.rng();
    h.t = 0;
    if (r < 0.5) {
      h.state = 'peck';
      h.pecks = 2 + Math.floor(this.rng() * 4);
      h.dur = h.pecks * 0.55;
    } else if (r < 0.82) {
      h.state = 'walk';
      for (let k = 0; k < 20; k++) {
        const x = Math.max(this.run.x0, Math.min(this.run.x1, h.g.position.x + (this.rng() - 0.5) * 2.2));
        const z = Math.max(this.run.z0, Math.min(this.run.z1, h.g.position.z + (this.rng() - 0.5) * 1.8));
        if (this.clear(x, z, 0.3)) {
          h.tx = x;
          h.tz = z;
          break;
        }
      }
      h.dur = 4;
    } else {
      h.state = 'look';
      h.dur = 1 + this.rng() * 1.6;
      h.lookYaw = (this.rng() - 0.5) * 1.6;
    }
  }

  update(dt) {
    this.time += dt;
    // a cat that meows near the run: they all turn to look
    if (this.cats) {
      for (const c of this.cats) {
        if (c.area !== 'allot' || !c.anim.action || c.anim.action.name !== 'meow') continue;
        if (Math.hypot(c.pos.x - this.run.x0 - (this.run.x1 - this.run.x0) / 2, c.pos.z - this.run.z0 - (this.run.z1 - this.run.z0) / 2) < 7) this.watch(c.pos.x, c.pos.z, 2.5);
      }
    }
    const watching = this.watchT > 0;
    if (watching) this.watchT -= dt;
    if (this.roosting) {
      // on the roost: fluffed and still, heads tucked round into their backs; when something meows close by the heads come out and look
      for (const h of this.hens) {
        const want = watching ? 0 : 1;
        h.tuck += (want - h.tuck) * Math.min(1, dt * (watching ? 6 : 1.2));
        const u = h.tuck;
        const br = 1 + Math.sin(this.time * 1.7 + h.bob) * 0.018;
        h.g.scale.set(h.scale * 1.08 * br, h.scale * 0.94 * br, h.scale * 1.02);
        let lookYaw = 0;
        if (watching) {
          const dx = this.watchP.x - h.g.position.x;
          const dz = this.watchP.z - h.g.position.z;
          let rel = Math.atan2(dx, dz) - h.yaw;
          rel = Math.atan2(Math.sin(rel), Math.cos(rel));
          lookYaw = Math.max(-1.1, Math.min(1.1, rel));
        }
        h.headPivot.position.set(0.05 * h.side * u, 0.36 - 0.05 * u, 0.17 - 0.2 * u);
        h.headPivot.rotation.set(0.35 * u, (1 - u) * lookYaw + u * 2.5 * h.side, 0.25 * u * h.side);
      }
      return;
    }
    for (const h of this.hens) {
      h.t += dt;
      // a hen with a cat close by (just the other side of the wire) scatters a little; she regroups toward the middle of the run afterwards
      if (this.cats && h.state !== 'lay') {
        for (const c of this.cats) {
          if (c.area !== 'allot') continue;
          const dx = h.g.position.x - c.pos.x;
          const dz = h.g.position.z - c.pos.z;
          const d = Math.hypot(dx, dz);
          if (d < 1.7 && c.speed > 0.4 && h.state !== 'flee') {
            h.state = 'flee';
            h.t = 0;
            h.dur = 0.8 + this.rng() * 0.5;
            h.fy = Math.atan2(dx, dz) + (this.rng() - 0.5) * 0.7;
          }
        }
      }
      let wantYaw = 0;
      let wantTilt = 0;
      let wantDip = 0;
      let moving = false;
      if (h.state === 'lay') {
        wantDip = 0.1;
        h.speed *= 0.7;
        h.g.scale.setScalar(h.scale * (1 - 0.08 * Math.min(1, h.t * 3)));
        h.body.rotation.z = Math.sin(h.t * 28) * 0.05 * (h.t < 1.6 ? 1 : 0);
        if (h.t > 1.1 && !h.laid) {
          h.laid = true;
          const egg = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), this.eggMat);
          egg.scale.set(0.05, 0.068, 0.05);
          egg.position.set(h.g.position.x - Math.sin(h.yaw) * 0.22, 0.05, h.g.position.z - Math.cos(h.yaw) * 0.22);
          egg.castShadow = true;
          this.parent.add(egg);
          this.eggs.push(egg);
        }
        if (h.t > h.dur) {
          h.g.scale.setScalar(h.scale);
          h.body.rotation.z = 0;
          h.state = 'look';
          h.t = 0;
          h.dur = 1.5;
          h.lookYaw = 0.6;
        }
      } else if (h.state === 'flee') {
        // (skipped while a cat is being watched: they freeze and look instead)
        h.yaw += Math.atan2(Math.sin(h.fy - h.yaw), Math.cos(h.fy - h.yaw)) * Math.min(1, dt * 8);
        h.speed += (1.15 - h.speed) * Math.min(1, dt * 8);
        moving = true;
        wantDip = 0.25;
        if (h.t > h.dur) {
          h.state = 'walk';
          h.t = 0;
          h.dur = 3;
          h.tx = this.run.x0 + (this.run.x1 - this.run.x0) / 2 + (this.rng() - 0.5) * 1.2;
          h.tz = this.run.z0 + (this.run.z1 - this.run.z0) / 2 + (this.rng() - 0.5) * 0.8;
          if (!this.clear(h.tx, h.tz, 0.3)) {
            h.tx = this.run.x0 + 0.5;
            h.tz = this.run.z0 + 0.5;
          }
        }
      } else if (watching) {
        // head turned to put one eye on the thing, a little tilted: a "committee"
        const dx = this.watchP.x - h.g.position.x;
        const dz = this.watchP.z - h.g.position.z;
        let rel = Math.atan2(dx, dz) - h.yaw;
        rel = Math.atan2(Math.sin(rel), Math.cos(rel));
        if (Math.abs(rel) > 0.9) h.yaw += rel * Math.min(1, dt * 2);
        wantYaw = Math.max(-1.1, Math.min(1.1, rel)) * 0.9;
        wantTilt = (rel > 0 ? -1 : 1) * 0.45;
        wantDip = -0.1;
        h.speed *= 0.8;
      } else {
        if (h.t > h.dur) this.pickState(h);
        if (h.state === 'peck') {
          const ph = (h.t / 0.55) % 1;
          wantDip = ph < 0.35 ? Math.sin((ph / 0.35) * Math.PI) * 1.15 : 0;
          wantTilt = Math.sin(h.t * 1.5) * 0.12;
          h.speed *= 0.8;
        } else if (h.state === 'walk') {
          const dx = h.tx - h.g.position.x;
          const dz = h.tz - h.g.position.z;
          const d = Math.hypot(dx, dz);
          if (d < 0.12) h.t = h.dur;
          else {
            let rel = Math.atan2(dx, dz) - h.yaw;
            rel = Math.atan2(Math.sin(rel), Math.cos(rel));
            h.yaw += Math.max(-1, Math.min(1, rel)) * Math.min(1, dt * 4.5);
            h.speed += (Math.abs(rel) < 0.6 ? 0.42 - h.speed : -h.speed) * Math.min(1, dt * 4);
            moving = true;
          }
          wantDip = Math.sin(h.t * 7 + h.bob) * 0.18 + 0.12; // the head bobs as it walks
        } else {
          wantYaw = h.lookYaw;
          wantTilt = Math.sin(h.t * 3) * 0.15;
          h.speed *= 0.8;
        }
      }
      if (h.speed > 0.01) {
        const nx = h.g.position.x + Math.sin(h.yaw) * h.speed * dt;
        const nz = h.g.position.z + Math.cos(h.yaw) * h.speed * dt;
        if (nx > this.run.x0 && nx < this.run.x1 && nz > this.run.z0 && nz < this.run.z1 && this.clearMove(h, nx, nz)) {
          h.g.position.x = nx;
          h.g.position.z = nz;
        } else h.t = h.dur;
      }
      const k = Math.min(1, dt * 12);
      h.headYaw += (wantYaw - h.headYaw) * k;
      h.headTilt += (wantTilt - h.headTilt) * k;
      h.headDip += (wantDip - h.headDip) * k;
      h.headPivot.rotation.set(h.headDip, h.headYaw, h.headTilt);
      h.g.rotation.y = h.yaw;
      h.g.rotation.z = moving ? Math.sin(this.time * 7 + h.bob) * 0.05 : 0;
      h.g.position.y = moving ? Math.abs(Math.sin(this.time * 7 + h.bob)) * 0.012 : 0;
      h.body.rotation.x = h.state === 'peck' && !watching ? h.headDip * 0.18 : 0;
    }
  }

  clearMove(h, x, z) {
    const a = this.avoid;
    if (x > a.x0 - 0.2 && x < a.x1 + 0.2 && z > a.z0 - 0.2 && z < a.z1 + 0.2) return false;
    return true;
  }
}
