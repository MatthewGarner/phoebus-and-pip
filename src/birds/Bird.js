import { buildBird } from './buildBird.js';
import { clamp, damp, angDiff, lerp } from '../util/geo.js';
import { pointVsSolids } from '../game/volumes.js';

const R = (a, b) => a + Math.random() * (b - a);
const _pr = { depth: 0, id: '' };

/** One bird: perched / ground / flying state machine with procedural pose. */
export class Bird {
  constructor(flock, sp, label) {
    this.flock = flock;
    this.sp = sp;
    this.label = label;
    this.rig = buildBird(sp);
    this.root = this.rig.root;
    this.pos = { x: 0, y: 0, z: 0 };
    this.yaw = Math.random() * 6.28;
    this.yawT = this.yaw;
    this.state = 'perched';
    this.perch = null;
    this.fl = null;
    this.gr = null;
    this.spread = 0;
    this.flapPhase = Math.random() * 6;
    this.amp = 0;
    this.pitch = 0;
    this.roll = 0;
    this.hop = 0;
    this.settle = 0;
    this.turnT = R(0.8, 2.5);
    this.bobT = R(2, 5);
    this.bob = 0;
    this.dipT = R(2, 5);
    this.dip = 0;
    this.displaced = false;
    this.quiet = 0;
    this.sinceMove = R(0, 6);
    this.partner = null;
    this.followT = -1;
    this.leaderPerch = null;
    this.visitor = false;
    this.stumble = 0; // a heavy landing: it bounces about and pretends it meant to
    this.singT = R(6, 20); // time to the next song
    this.sing = 0; // 0..1 while singing: beak open, small body pulse
    this.strut = 0; // walks up and down the perch (the shed roof) as if nothing happened
    this.t = Math.random() * 10;
    flock.scene.add(this.root);
  }

  get flying() {
    return this.state === 'flying';
  }

  _release() {
    if (this.perch && this.perch.owner === this) this.perch.owner = null;
    this.perch = null;
  }

  placeOnPerch(p, spread = 0) {
    this._release();
    this.perch = p;
    p.owner = this;
    this.pos.x = p.x;
    this.pos.y = p.y;
    this.pos.z = p.z;
    this.state = 'perched';
    this.fl = null;
    this.gr = null;
    this.spread = spread;
  }

  placeOnGround(x, z, { stay = false } = {}) {
    this._release();
    this.pos.x = x;
    this.pos.z = z;
    this.pos.y = this.flock.game.world.heightAt(x, z);
    this.state = 'ground';
    this.fl = null;
    this.gr = { sub: 'wait', t: R(0.4, 1.4), life: stay ? R(7, 11) : R(14, 30), ph: 0, tx: x, tz: z, stay, look: Math.random() < 0.5 };
  }

  /** target: {perch} or {ground:[x,z], stay?} */
  flyTo(target, { follow = false } = {}) {
    if (this.flock.game.onBirdTakeoff && this.state !== 'flying') this.flock.game.onBirdTakeoff(this);
    const p1 = target.perch
      ? { x: target.perch.x, y: target.perch.y, z: target.perch.z }
      : { x: target.ground[0], y: this.flock.game.world.heightAt(target.ground[0], target.ground[1]), z: target.ground[1] };
    const dx = p1.x - this.pos.x;
    const dz = p1.z - this.pos.z;
    const dy = p1.y - this.pos.y;
    const dist = Math.hypot(dx, dy, dz);
    const sp = this.sp;
    const T = Math.max(0.35, dist / sp.speed) + (sp.heavy ? 0.15 : 0);
    let arc = clamp(0.25 + dist * 0.09, 0.25, 1.8);
    // lift the arc until the flight clears every solid (fence, shed, tree, butt...)
    const rr = 0.1 * sp.k + 0.09;
    for (let tries = 0; tries < 12; tries++) {
      let clear = true;
      for (let i = 1; i <= 32 && clear; i++) {
        const u = i / 33;
        const s = u * u * (3 - 2 * u);
        const x = lerp(this.pos.x, p1.x, s);
        const z = lerp(this.pos.z, p1.z, s);
        const y = lerp(this.pos.y, p1.y, s) + Math.sin(Math.PI * u) * arc + 0.1 * sp.k;
        if (u > 0.06 && u < 0.94 && pointVsSolids(x, y, z, rr, _pr).depth > 0.0) clear = false;
      }
      if (clear) break;
      arc += 0.55;
    }
    this._release();
    if (target.perch) {
      this.perch = target.perch;
      target.perch.owner = this;
    }
    this.fl = { x0: this.pos.x, y0: this.pos.y, z0: this.pos.z, ...{ x1: p1.x, y1: p1.y, z1: p1.z }, u: 0, T, arc, perch: target.perch || null, ground: target.ground || null, stay: !!target.stay };
    this.state = 'flying';
    this.sinceMove = 0;
    this.gr = null;
    this.takeoffT = 0;
    if (this.partner && !follow && this.partner.state !== 'flying' && target.perch) {
      this.partner.followT = 0.2;
      this.partner.leaderPerch = target.perch;
    }
  }

  /** a scripted flight to (x, y, z) that ignores perches and the garden's solids (into the leaves of the pear tree): onLand() is called when it arrives */
  flyFree(x, y, z, { T = 1.6, arc = 0.7, onLand = () => {} } = {}) {
    if (this.flock.game.onBirdTakeoff && this.state !== 'flying') this.flock.game.onBirdTakeoff(this);
    this._release();
    this.fl = { x0: this.pos.x, y0: this.pos.y, z0: this.pos.z, x1: x, y1: y, z1: z, u: 0, T, arc, perch: null, ground: null, stay: false, onLand };
    this.state = 'flying';
    this.sinceMove = 0;
    this.takeoffT = 0;
  }

  /** forced flee from a cat */
  scare(cat) {
    if (this.state === 'flying') return;
    const perch = this.flock.pickPerch(this, { from: cat });
    if (!perch) return;
    this.displaced = true;
    this.quiet = 0;
    this.visitor = false;
    this.flyTo({ perch });
  }

  update(dt) {
    this.t += dt;
    this.sinceMove += dt;
    if (this.state === 'flying') this._flying(dt);
    else if (this.state === 'ground') this._ground(dt);
    else if (this.state === 'script') this.spread = damp(this.spread, 0, 14, dt); // a scripted bird (the magpie): its controller sets pos, yaw, pitch, roll, hop
    else this._perched(dt);
    if (this.stumble > 0 && this.state === 'perched') {
      this.stumble = Math.max(0, this.stumble - dt * 0.8);
      this.hop += Math.abs(Math.sin(this.stumble * 17)) * 0.16 * this.sp.k * Math.min(1, this.stumble * 2);
      this.pitch += Math.sin(this.stumble * 15) * 0.4 * this.stumble;
      this.roll += Math.sin(this.stumble * 11) * 0.3 * this.stumble;
    }
    if (this.strut > 0 && this.state === 'perched' && this.perch) {
      this.strut -= dt;
      const w = this.strut * 2.6;
      this.pos.z = this.perch.z + Math.sin(w) * 0.9;
      this.yawT = Math.cos(w) > 0 ? 0 : Math.PI;
      this.yaw += angDiff(this.yaw, this.yawT) * (1 - Math.exp(-9 * dt));
      this.pitch += Math.sin(w * 4) * 0.12;
      this.roll += Math.sin(w * 2) * 0.12;
      this.hop += Math.abs(Math.sin(w * 2)) * 0.02;
      if (this.strut <= 0) this.pos.z = this.perch.z;
    }
    if (this.followT >= 0 && this.state !== 'flying') {
      this.followT -= dt;
      if (this.followT < 0) {
        this.followT = -1;
        const p = this.flock.pickPerch(this, { near: this.leaderPerch });
        if (p) this.flyTo({ perch: p }, { follow: true });
      }
    }
    this._pose(dt);
  }

  _perched(dt) {
    this.spread = damp(this.spread, 0, 14, dt);
    this.amp = damp(this.amp, 0, 14, dt);
    this.turnT -= dt;
    if (this.turnT <= 0) {
      this.turnT = Math.random() < 0.4 ? R(0.15, 0.5) : R(1, 4.5); // quick double-takes, then still
      this.yawT += (Math.random() < 0.5 ? -1 : 1) * R(0.5, 2.2);
    }
    this.yaw += angDiff(this.yaw, this.yawT) * (1 - Math.exp(-22 * dt));
    this.bobT -= dt;
    if (this.bobT <= 0) {
      this.bobT = R(2.5, 7);
      this.bob = 1;
    }
    this.bob = Math.max(0, this.bob - dt * 5);
    this.hop = Math.sin(this.bob * Math.PI) * 0.035 * this.sp.k;
    this.pitch = 0;
    this.roll = 0;
    const p = this.perch;
    if (p && p.tags.includes('trough') && this.flock.quietAround(this.pos.x, this.pos.z, 6)) {
      this.dipT -= dt;
      if (this.dipT <= 0) {
        this.dip = 1;
        this.dipT = R(2.5, 6);
      }
    }
    if (this.dip > 0) {
      this.dip = Math.max(0, this.dip - dt * 1.6);
      this.pitch = Math.sin(this.dip * Math.PI) * 0.9;
    }
    this.settle = Math.max(0, this.settle - dt * 4);
    this.quiet += dt;
    this._song(dt);
  }

  /** an occasional song from a perched bird: beak open, body pulsing, and the game plays its call */
  _song(dt) {
    if (this.sing > 0) {
      // the beak and the pulse follow the call that is actually playing (its loudness, from the moment it is heard)
      const c = this.songCue;
      this.songT += dt;
      if (c) {
        const tau = this.songT - c.lead;
        this.singLv = tau < 0 || tau >= c.end ? 0 : c.env ? c.env[Math.min(c.env.length - 1, Math.floor(tau * 100))] || 0 : 0.5 + 0.5 * Math.sin(tau * 22);
        if (tau >= c.end) this.sing = 0;
      } else {
        this.sing -= dt / 1.1;
        this.singLv = this.sing > 0 ? Math.sin((1 - this.sing) * Math.PI * 7) * 0.5 + 0.5 : 0;
      }
      if (this.sing <= 0) {
        this.sing = 0;
        this.singLv = 0;
      }
      return;
    }
    this.singT -= dt;
    if (this.singT <= 0) {
      this.singT = R(14, 38);
      // only a call that is really heard is sung (the game turns down calls off the screen or too soon after another one)
      const cue = this.flock.game.onBirdSing ? this.flock.game.onBirdSing(this) : null;
      if (!cue) return;
      this.songCue = cue.silent ? null : cue;
      this.songT = 0;
      this.sing = 1;
    }
  }

  _ground(dt) {
    const g = this.gr;
    const sp = this.sp;
    const f = this.flock;
    this.spread = damp(this.spread, 0, 14, dt);
    this.amp = damp(this.amp, 0, 14, dt);
    this.settle = Math.max(0, this.settle - dt * 4);
    this.quiet += dt;
    g.life -= dt;
    this.hop = 0;
    // While pulling at nest lining, the garden controller aims the bill.
    if (g.collecting) return;
    if (g.sub === 'wait') {
      g.t -= dt;
      g.ph += dt;
      this.pitch = 0;
      this.roll = 0;
      const frac = g.t;
      if (sp.ground === 'run') {
        // stops dead, tilts head, then a tug
        if (g.look && g.t > 0.5) this.roll = 0.45 * Math.min(1, g.ph * 6);
        else if (g.t > 0) this.pitch = Math.max(0, Math.sin(g.ph * 9)) * 0.7;
      } else if (sp.ground === 'hop') {
        this.pitch = Math.max(0, Math.sin(g.ph * 11)) * 0.5 * (g.look ? 1 : 0.4);
      } else {
        this.pitch = Math.max(0, Math.sin(g.ph * 6)) * 0.3;
      }
      this.yaw += angDiff(this.yaw, this.yawT) * (1 - Math.exp(-14 * dt));
      if (frac <= 0) {
        if (g.life <= 0) {
          const p = f.pickPerch(this, {});
          if (p) return this.flyTo({ perch: p });
          g.life = 6;
        }
        const t = f.groundSpot(this, g.stay ? 0.6 : 3.2);
        if (t && !g.stay) {
          g.sub = 'move';
          g.tx = t[0];
          g.tz = t[1];
          g.t = 0;
          this.yawT = Math.atan2(t[0] - this.pos.x, t[1] - this.pos.z);
        } else {
          g.t = R(0.5, 1.5);
          g.look = Math.random() < 0.5;
          g.ph = 0;
          if (g.stay) this.yawT += R(-1, 1);
        }
      }
    } else {
      const dx = g.tx - this.pos.x;
      const dz = g.tz - this.pos.z;
      const d = Math.hypot(dx, dz);
      const speed = sp.groundSpeed;
      const step = Math.min(d, speed * dt);
      const nx = this.pos.x + (dx / (d || 1)) * step;
      const nz = this.pos.z + (dz / (d || 1)) * step;
      if (!f.groundOk(nx, nz, 0.2)) {
        g.sub = 'wait';
        g.t = R(0.3, 0.8);
        g.ph = 0;
        return;
      }
      this.pos.x = nx;
      this.pos.z = nz;
      this.pos.y = f.game.world.heightAt(nx, nz);
      this.yawT = Math.atan2(dx, dz);
      this.yaw += angDiff(this.yaw, this.yawT) * (1 - Math.exp(-12 * dt));
      g.ph += dt;
      if (sp.ground === 'hop') {
        const hopPh = (g.ph * speed * Math.PI) / (0.25 * sp.k);
        this.hop = Math.abs(Math.sin(hopPh)) * 0.09 * sp.k;
        this.pitch = -0.15;
      } else if (sp.ground === 'run') {
        this.hop = Math.abs(Math.sin(g.ph * 22)) * 0.012;
        this.pitch = 0.18;
      } else {
        const w = g.ph * 7;
        this.pitch = Math.sin(w * 2) * 0.1; // head-bob
        this.roll = Math.sin(w) * 0.1; // waddle
        this.hop = 0;
      }
      if (d < 0.05) {
        g.sub = 'wait';
        g.t = sp.ground === 'run' ? R(1.2, 2.6) : sp.ground === 'hop' ? R(0.4, 1.2) : R(0.6, 1.6);
        g.look = Math.random() < 0.6;
        g.ph = 0;
        this.roll = 0;
      }
    }
  }

  _flying(dt) {
    const f = this.fl;
    const sp = this.sp;
    f.u = Math.min(1, f.u + dt / f.T);
    const u = f.u;
    const s = u * u * (3 - 2 * u);
    this.takeoffT += dt;
    const lift = sp.heavy ? Math.sin(Math.PI * Math.min(1, u * 3.5)) * 0.45 * (1 - u) : 0;
    const nx = lerp(f.x0, f.x1, s);
    const nz = lerp(f.z0, f.z1, s);
    const ny = lerp(f.y0, f.y1, s) + Math.sin(Math.PI * u) * f.arc + lift;
    const dx = nx - this.pos.x;
    const dz = nz - this.pos.z;
    const dy = ny - this.pos.y;
    const hs = Math.hypot(dx, dz) / Math.max(dt, 1e-4);
    const oldYaw = this.yaw;
    if (hs > 0.4) {
      this.yawT = Math.atan2(dx, dz);
      this.yaw += angDiff(this.yaw, this.yawT) * (1 - Math.exp(-10 * dt));
    }
    const yawRate = angDiff(oldYaw, this.yaw) / Math.max(dt, 1e-4);
    this.roll = damp(this.roll, clamp(-yawRate * 0.12, -0.6, 0.6), 10, dt);
    const vy = dy / Math.max(dt, 1e-4);
    this.pitch = damp(this.pitch, -clamp(Math.atan2(vy, Math.max(hs, 0.8)) * 0.7, -0.6, 0.6) - (u > 0.85 ? 0.45 : 0), 10, dt);
    this.pos.x = nx;
    this.pos.y = ny;
    this.pos.z = nz;
    this.hop = 0;
    this.spread = damp(this.spread, 1, 20, dt);
    // wings: bounding flight (flap-flap-glide) for small birds
    const heavyStart = sp.heavy && this.takeoffT < 0.5;
    this.flapPhase += dt * sp.flap * (heavyStart ? 0.75 : 1);
    let burst = 1;
    if (sp.bound && u > 0.08 && u < 0.88) burst = Math.sin(this.t * Math.PI * 2 * 3.4) > -0.2 ? 1 : 0;
    const target = u > 0.88 ? 1.1 : heavyStart ? 1.35 : burst;
    this.amp = damp(this.amp, target, 25, dt);
    if (f.u >= 1 && f.onLand) {
      // a scripted flight (the magpie): it lands where the script says, and the script takes over
      this.settle = 1;
      this.state = 'script';
      this.fl = null;
      this.pitch = 0;
      this.roll = 0;
      f.onLand();
      return;
    }
    if (f.u >= 1) {
      this.settle = 1;
      if (f.perch) this.placeOnPerch(f.perch, this.spread);
      else this.placeOnGround(f.ground[0], f.ground[1], { stay: f.stay });
      this.pitch = 0;
      this.roll = 0;
      this.quiet = 0;
      this.turnT = R(0.4, 1.2);
    }
  }

  _pose(dt) {
    const r = this.rig;
    const flying = this.state === 'flying';
    // Finish folding after touchdown, then leave both wings alone at rest.
    if (flying || !this.folded) {
      this.folded = !flying && this.spread < .0001;
      const theta = flying ? Math.sin(this.flapPhase) * .85 * this.amp + .1 : 0;
      for (const w of r.wings) {
        w.mesh.quaternion.slerpQuaternions(w.fold, w.open, this.folded ? 0 : clamp(this.spread, 0, 1));
        w.pivot.rotation.z = w.side * theta;
      }
    }
    this.root.position.set(this.pos.x, this.pos.y + this.hop, this.pos.z);
    this.root.rotation.y = this.yaw;
    const lv = this.singLv || 0;
    if (flying && this.sing > 0) {
      // (a bird that takes off mid-song stops singing: its beak closes)
      this.sing = 0;
      this.singLv = 0;
    }
    const sg = this.sing > 0 && lv > 0.06 ? Math.max(0.12, Math.min(1, lv * 1.3)) : 0; // (heard is open, however quietly)
    r.jaw.rotation.x = sg * 0.55;
    r.inner.rotation.x = this.pitch - sg * 0.12;
    r.inner.scale.set(1 + sg * 0.05, 1 + sg * 0.05, 1);
    r.inner.rotation.z = this.roll;
    r.inner.scale.y = 1 - this.settle * 0.12;
    if (flying) r.inner.position.y = Math.sin(this.flapPhase) * 0.012 * this.amp;
    else r.inner.position.y = 0;
  }
}
