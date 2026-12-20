import * as THREE from 'three';
import { SPECIES, POPULATION } from './species.js';
import { Bird } from './Bird.js';
import { buildPerches, LAYOUT as L } from '../world/layout.js';
import { leadingStyle } from '../game/state.js';
import { clamp } from '../util/geo.js';
import { createMagpie } from './magpie.js';

const R = (a, b) => a + Math.random() * (b - a);

function blobTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(16, 16, 1, 16, 16, 15);
  gr.addColorStop(0, 'rgba(20,30,20,0.5)');
  gr.addColorStop(1, 'rgba(20,30,20,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}

/** Owns every background bird: perches, flee/return, ambient traffic, and Pip-trait reactions. */
export class Flock {
  constructor(game) {
    this.game = game;
    this._cats = [[], [game.phoebus], [game.pip], [game.phoebus, game.pip]];
    this.scene = game.scene;
    this.perches = buildPerches();
    this.birds = [];
    this.focus = null;
    this.returnT = R(4, 8);
    this.trafficT = R(5, 10);
    this.visitT = 8;
    this.chaseT = R(12, 20);
    this.pipStill = 0;
    const pairs = {};
    for (const e of POPULATION) {
      const b = new Bird(this, SPECIES[e.sp], e.sp);
      b.id = this.birds.length;
      b.pop = e;
      if (e.start.perch) b.placeOnPerch(this.startPerch(e.start.perch));
      else b.placeOnGround(e.start.ground[0], e.start.ground[1]);
      b.yaw = b.yawT = Math.random() * 6.28;
      if (e.pairId) {
        if (pairs[e.pairId]) {
          b.partner = pairs[e.pairId];
          pairs[e.pairId].partner = b;
        } else pairs[e.pairId] = b;
      }
      this.birds.push(b);
    }
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);
    this.shadows = new THREE.InstancedMesh(
      geo,
      new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false }),
      this.birds.length
    );
    this.shadows.frustumCulled = false;
    this.shadows.renderOrder = 1;
    this.scene.add(this.shadows);
    this.magpie = createMagpie(this); // (not one of the regulars: the Summer script brings it in)
    this.shadows.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  }

  /**
   * Summer puts the trough and water butt away: their perches are closed (nobody lands on a thing that is not there),
   * and any bird that started on one starts on a fence perch instead.
   */
  setChapter(id) {
    const shut = id === 'summer' ? ['trough', 'butt'] : id === 'autumn' ? ['trough'] : [];
    this.shut = shut;
    // Autumn is dusk: only the robin and the blackbird are still about (the others have gone to roost)
    this._all ||= this.birds.slice();
    // (Winter: the robin, the blackbird, the blue tits and the sparrows stay all year; the goldfinches and the pigeon are elsewhere)
    const keep = id === 'autumn' ? (b) => b.sp.id === 'robin' || b.sp.id === 'blackbird' : id === 'winter' ? (b) => !['goldfinch', 'woodPigeon'].includes(b.sp.id) : () => true;
    this.birds = this._all.filter(keep);
    for (const b of this._all) b.root.visible = keep(b);
    if (this.shadows) this.shadows.count = this.birds.length;
    for (const p of this.perches) {
      p.closed = p.tags.some((t) => shut.includes(t));
      if (p.closed) p.owner = this;
      else if (p.owner === this) p.owner = null;
    }
    this.reset();
  }

  startPerch(id) {
    const p = this.perches.find((q) => q.id === id) || this.perches[0];
    if (!p.closed) return p;
    return this.perches.find((q) => !q.closed && !q.owner && q.tags.includes('fence')) || this.perches.find((q) => !q.closed) || p;
  }

  get count() {
    return this.birds.length;
  }
  get flying() {
    return this.birds.filter((b) => b.flying).length;
  }

  cats() {
    // (a cat who is not in the chapter, such as Phoebus in Autumn, frightens nobody)
    return this._cats[(this.game.phoebus.root.visible ? 1 : 0) + (this.game.pip.root.visible ? 2 : 0)];
  }

  /** Back to the starting arrangement (Play again). */
  reset() {
    for (const p of this.perches) p.owner = p.closed ? this : null;
    this.birds.forEach((b, i) => {
      const st = (b.pop || POPULATION[i]).start;
      b.tame = false;
      b.fl = null;
      b.gr = null;
      b.visitor = false;
      b.displaced = false;
      b.followT = -1;
      b.settle = 0;
      b.pitch = b.roll = b.hop = 0;
      b.spread = 0;
      b.perch = null;
      if (st.perch) b.placeOnPerch(this.startPerch(st.perch));
      else b.placeOnGround(st.ground[0], st.ground[1]);
      b.sinceMove = 3;
    });
    this.pipStill = 0;
    this.visitT = 8;
    this.chaseT = 15;
    this.returnT = 5;
    this.trafficT = 8;
    if (this.magpie) this.magpie.hide();
  }

  radiusFor(bird, cat, pipFactor) {
    let r = bird.sp.flee;
    r *= cat.speed > 3.2 ? 1.7 : cat.speed > 1.2 ? 1.15 : 1;
    if (cat === this.game.pip) r *= pipFactor;
    const y = bird.pos.y;
    return r * (y > 2.4 ? 0.55 : y > 1.5 ? 0.85 : 1);
  }

  quietAround(x, z, r) {
    for (const c of this.cats()) {
      const dx = c.pos.x - x, dz = c.pos.z - z;
      if (dx * dx + dz * dz <= r * r) return false;
    }
    return true;
  }

  sprinklerActive() {
    const s = this.game.sprinkler;
    return s.on || s.level > 0.02;
  }

  groundOk(x, z, r = 0.2) {
    const g = this.game;
    if (g.collision.blocked(x, z, r)) return false;
    if (this.sprinklerActive() && z > L.band.z0 - 0.6 && z < L.band.z1 + 0.6) return false;
    if (this.focus && Math.hypot(x - this.focus.x, z - this.focus.z) < 6) return false;
    return true;
  }

  groundSpot(bird, minCat) {
    const sp = bird.sp;
    const z = sp.zone;
    if (!z) return null;
    const maxStep = sp.ground === 'run' ? 3.2 : sp.ground === 'hop' ? 1.5 : 1.2;
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * 6.283;
      const d = R(0.4, maxStep);
      const x = bird.pos.x + Math.sin(a) * d;
      const zz = bird.pos.z + Math.cos(a) * d;
      if (x < z.x[0] || x > z.x[1] || zz < z.z[0] || zz > z.z[1]) continue;
      if (!this.groundOk(x, zz, 0.25)) continue;
      if (!this.quietAround(x, zz, Math.max(minCat, sp.flee * 1.1))) continue;
      return [x, zz];
    }
    return null;
  }

  zonePoint(bird) {
    const z = bird.sp.zone;
    if (!z) return null;
    for (let i = 0; i < 12; i++) {
      const x = R(z.x[0], z.x[1]);
      const zz = R(z.z[0], z.z[1]);
      if (!this.groundOk(x, zz, 0.3)) continue;
      if (!this.quietAround(x, zz, bird.sp.flee * 1.5 + 1)) continue;
      return [x, zz];
    }
    return null;
  }

  _segDist(ax, az, bx, bz, px, pz) {
    const dx = bx - ax;
    const dz = bz - az;
    const l2 = dx * dx + dz * dz || 1;
    const t = clamp(((px - ax) * dx + (pz - az) * dz) / l2, 0, 1);
    return Math.hypot(ax + dx * t - px, az + dz * t - pz);
  }

  /** Free perch for this bird. opts: from (cat to get away from), near (perch to be next to), strict (preferred tags only) */
  pickPerch(bird, { from = null, near = null, strict = false } = {}) {
    const sp = bird.sp;
    const cats = this.cats();
    const cam = this.game.camera.position;
    let best = null;
    let bs = -1e9;
    for (const p of this.perches) {
      if (p.owner && p.owner !== bird) continue;
      if (p === bird.perch) continue;
      if (sp.k > 1.2 && p.tags.includes('tree')) continue; // too big for the blossom branches
      let rank = sp.perch.findIndex((t) => p.tags.includes(t));
      if (rank < 0) {
        if (strict || near) continue;
        rank = sp.perch.length + 2;
      }
      let minD = Infinity;
      for (const c of cats) minD = Math.min(minD, Math.hypot(p.x - c.pos.x, p.z - c.pos.z));
      if (minD < sp.flee * 1.3 + 1.0) continue;
      if (this.focus) {
        if (Math.hypot(p.x - this.focus.x, p.z - this.focus.z) < 7.5) continue;
        if (this._segDist(bird.pos.x, bird.pos.z, p.x, p.z, this.focus.x, this.focus.z) < 3.2) continue;
        if (this._segDist(bird.pos.x, bird.pos.z, p.x, p.z, cam.x, cam.z) < 2.5) continue;
      }
      const dist = Math.hypot(p.x - bird.pos.x, p.z - bird.pos.z, p.y - bird.pos.y);
      let score = -rank * 1.5 + Math.random() * 1.5 - dist * 0.06;
      if (from) score += Math.min(minD, 14) * 0.25;
      if (near) {
        const dn = Math.hypot(p.x - near.x, p.y - near.y, p.z - near.z);
        if (dn > 4) continue;
        score = -dn * 2 + Math.random() * 0.5;
      } else if (sp.pair && bird.partner && bird.partner.perch) {
        const pp = bird.partner.perch;
        score -= Math.hypot(p.x - pp.x, p.z - pp.z) * 0.4;
      }
      if (score > bs) {
        bs = score;
        best = p;
      }
    }
    return best;
  }

  update(dt) {
    const g = this.game;
    const A = g.phoebus.pos;
    const B = g.pip.pos;
    this.focus = g.mode !== 'play' ? { x: (A.x + B.x) / 2, z: (A.z + B.z) / 2 } : null;

    for (const b of this.birds) b.update(dt);
    this.magpie.update(dt);

    // Same remembered style for the whole flock, including any chase.
    const style = g.pipAI.enabled ? leadingStyle() : '';
    const pipFactor = style === 'pace' ? .33 : style === 'ahead' ? .6 : 1;
    const cats = this.cats();
    for (const b of this.birds) {
      if (b.state === 'flying' || b.tame) continue; // (tame: a scene has it sitting by a cat on purpose, and it stays)
      for (const c of cats) {
        const dx = c.pos.x - b.pos.x, dz = c.pos.z - b.pos.z;
        const r = this.radiusFor(b, c, pipFactor);
        if (dx * dx + dz * dz < r * r) {
          b.scare(c);
          break;
        }
      }
      if (b.state === 'ground' && this.sprinklerActive() && b.pos.z > L.band.z0 - 0.4 && b.pos.z < L.band.z1 + 0.4) b.scare(null);
    }

    this._returns(dt);
    this._traffic(dt);
    this._pipTraits(dt, style);
    this._shadows();
  }

  _returns(dt) {
    this.returnT -= dt;
    if (this.returnT > 0) return;
    const cand = this.birds.filter((b) => b.displaced && b.state !== 'flying' && b.quiet > 8);
    if (!cand.length) {
      this.returnT = 2;
      return;
    }
    const b = cand[Math.floor(Math.random() * cand.length)];
    const p = this.pickPerch(b, { strict: true });
    this.returnT = R(3, 7);
    if (!p) return;
    b.displaced = false;
    b.flyTo({ perch: p });
  }

  _traffic(dt) {
    this.trafficT -= dt;
    if (this.trafficT > 0) return;
    this.trafficT = R(6, 14);
    const cand = this.birds.filter((b) => b.state !== 'flying' && !b.visitor && b.sinceMove > 5 && b.quiet > 3 && b.followT < 0);
    if (!cand.length) return;
    const b = cand[Math.floor(Math.random() * cand.length)];
    const sp = b.sp;
    if (b.state === 'ground') {
      const p = this.pickPerch(b, { strict: true });
      if (p) b.flyTo({ perch: p });
      return;
    }
    if (sp.ground && (!sp.groundRare || Math.random() < 0.15) && Math.random() < 0.55) {
      const pt = this.zonePoint(b);
      if (pt) return b.flyTo({ ground: pt });
    }
    if (sp.pair && b.perch && Math.random() < 0.7) {
      const p = this.pickPerch(b, { near: b.perch, strict: true });
      if (p) return b.flyTo({ perch: p });
    }
    const p = this.pickPerch(b, { strict: true });
    if (p) b.flyTo({ perch: p });
  }

  _pipTraits(dt, style) {
    const g = this.game;
    const pip = g.pip;
    this.pipStill = pip.speed < 0.25 ? this.pipStill + dt : 0;
    this.visitT -= dt;
    this.chaseT -= dt;
    if (g.mode !== 'play' || !g.pipAI.enabled) return;
    const P = pip.pos;
    if (style === 'pace' && this.pipStill > 3 && this.visitT <= 0) {
      const cand = this.birds.filter(
        (b) => b.sp.k < 1.2 && b.state !== 'flying' && !b.visitor && b.quiet > 2 && Math.hypot(b.pos.x - P.x, b.pos.z - P.z) < 7
      );
      this.visitT = R(10, 18);
      if (!cand.length) return;
      const b = cand[Math.floor(Math.random() * cand.length)];
      for (let i = 0; i < 8; i++) {
        const a = Math.random() * 6.283;
        const d = R(0.8, 1.0);
        const x = P.x + Math.sin(a) * d;
        const z = P.z + Math.cos(a) * d;
        if (this.groundOk(x, z, 0.2) && Math.hypot(x - g.phoebus.pos.x, z - g.phoebus.pos.z) > 1.0) {
          b.visitor = true;
          b.displaced = false;
          b.flyTo({ ground: [x, z], stay: true });
          break;
        }
      }
    }
    if (style === 'ahead' && this.chaseT <= 0 && !g.pipAI.chase && !this.sprinklerActive()) {
      const dP = Math.hypot(P.x - g.phoebus.pos.x, P.z - g.phoebus.pos.z);
      const target = this.birds.find((b) => {
        if (b.state !== 'ground' || b.gr?.collecting) return false;
        const d = Math.hypot(b.pos.x - P.x, b.pos.z - P.z);
        return d > 1.8 && d < 4.5;
      });
      if (target && dP < 4.5 && g.phoebus.speed < 3.5) {
        g.pipAI.chase = { bird: target, t: 0, phase: 'run' };
        this.chaseT = R(20, 35);
      }
    }
  }

  _shadows() {
    // Skip high perches entirely. These matrices start at identity and
    // only ever change scale in x/z and position. Compare at GPU precision.
    const matrices = this.shadows.instanceMatrix;
    const a = matrices.array;
    let count = 0;
    let first = a.length, end = 0;
    for (const b of this.birds) {
      const ground = this.game.world.heightAt(b.pos.x, b.pos.z);
      const h = b.pos.y - ground;
      let s = b.sp.k * .5;
      if (b.flying) s *= clamp(1 - h / 4, 0, 1);
      else if (h > .6) continue;
      if (s <= 0) continue;
      const i = count++ * 16;
      const x = Math.fround(b.pos.x), y = Math.fround(ground + .03), z = Math.fround(b.pos.z);
      s = Math.fround(s);
      if (a[i] === s && a[i+12] === x && a[i+13] === y && a[i+14] === z) continue;
      a[i] = a[i+10] = s;
      a[i+12] = x;
      a[i+13] = y;
      a[i+14] = z;
      first = Math.min(first, i);
      end = i + 15;
    }
    this.shadows.count = count;
    if (!end) return;
    // Coalesce changes if several simulation ticks precede the next draw.
    const pending = matrices.updateRanges[0];
    if (pending) {
      first = Math.min(first, pending.start);
      end = Math.max(end, pending.start + pending.count);
      matrices.clearUpdateRanges();
    }
    matrices.addUpdateRange(first, end - first);
    matrices.needsUpdate = true;
  }
}
