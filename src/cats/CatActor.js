import * as THREE from 'three';
import { buildCat } from './buildCat.js';
import { CatAnimator } from './animate.js';
import { angDiff, clamp, damp } from '../util/geo.js';
import { stepAgent } from '../game/nav.js';
import { LAYOUT } from '../world/layout.js';
import { cap2, bodyPushOut } from '../game/volumes.js';

let blobTexture = null;
function getBlobTexture() {
  if (blobTexture) return blobTexture;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  grad.addColorStop(0, 'rgba(20,30,20,0.5)');
  grad.addColorStop(0.55, 'rgba(20,30,20,0.24)');
  grad.addColorStop(1, 'rgba(20,30,20,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  blobTexture = new THREE.CanvasTexture(c);
  blobTexture.colorSpace = THREE.SRGBColorSpace;
  return blobTexture;
}

const _v = new THREE.Vector3();

/**
 * A cat in the world: position, heading, path-following movement (nav grid + A*), a task queue
 * (goTo promises), ground contact and a procedural animator. A `controller(dt)` returns a `want`
 * {x, z, speed, tol?, arrive?} or null; scripted tasks take priority over the controller.
 */
export class CatActor {
  constructor(game, appearance, { radius = 0.3, walkSpeed = 2.6, navKey = 'phoebus', turnRate = 6 } = {}) {
    this.game = game;
    this.rig = buildCat(appearance);
    this.anim = new CatAnimator(this.rig);
    this.anim.onPlay = (n, o) => game.onCatAction && game.onCatAction(this, n, o);
    this._ph = 0;
    this.bodyScale = 1; // growth between chapters (Pip)
    this.area = 'garden';
    this.root = this.rig.root;
    this.root.rotation.order = 'YXZ';
    this.radius = radius;
    this.walkSpeed = walkSpeed;
    this.navKey = navKey;
    this.turnRate = turnRate;
    this.accel = 9;
    this.decel = 12;
    this.pos = { x: 0, z: 0 };
    this.vel = { x: 0, z: 0 };
    this.heading = 0;
    this.fwd = 0;
    this.faceTarget = null;
    this.speed = 0;
    this.controller = null;
    this.task = null;
    this.frozen = 0;
    this.collide = true;
    this.pathPts = null;
    this.pathGoal = null;
    this.replanT = 0;
    this.stuckT = 0;
    this.onStuck = null;
    this.tp = null;
    this.lift = 0;
    this.groundY = 0;
    this.supportY = null; // a raised surface the cat rests on (bench, lid, ...): overrides the ground height
    this.airY = 0; // extra height while jumping
    this.rigY = null; // while climbing a trunk the script places the whole cat: its height (world y of the root) and pitch (tiltX); nothing is solved
    this.perchFn = null; // (cat) => the height of the branch it is on at this spot, every frame (a branch dips and wobbles under it)
    this.tiltX = 0; // pitch of the whole cat (a tipping wheelbarrow)
    this.visibleScale = 1;
    this.lookTarget = null;
    this.remaining = 0;
    this.arrived = true;
    this.pushW = 1; // share of cat-vs-cat separation this cat absorbs
    this._tailT = 0;
    this._tailCurl = 0;
    this.soles = [0, 0, 0, 0];

    const blob = new THREE.Mesh(
      new THREE.PlaneGeometry(appearance.dims.shadowR * 2.2, appearance.dims.shadowR * 2.2),
      new THREE.MeshBasicMaterial({ map: getBlobTexture(), transparent: true, depthWrite: false, opacity: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
    );
    blob.rotation.x = -Math.PI / 2;
    blob.position.y = 0.07; // (above the path stones, which stand 0.06 off the lawn: the soft shadow is a decal and must not be cut by them)
    blob.renderOrder = 2;
    this.root.add(blob);
    this.blob = blob;
    game.scene.add(this.root);
  }

  /** which area of the map this cat is in ('garden' | 'allot'): its collision and nav grid are that area's (the two cats are in different areas only while one is still going through the knothole) */
  get areaObj() {
    return this.game.areas[this.area] || this.game.areas.garden;
  }
  get nav() {
    return this.areaObj.navs[this.navKey];
  }
  get col() {
    return this.areaObj.collision;
  }

  /** the cat's dimensions at world size (rig.dims are at the cat's own scale; Pip's body is scaled up as she grows) */
  get dims() {
    const k = this.bodyScale;
    if (!this._dimsK || this._dimsK.k !== k) {
      const d = {};
      for (const key of Object.keys(this.rig.dims)) d[key] = typeof this.rig.dims[key] === 'number' ? this.rig.dims[key] * k : this.rig.dims[key];
      d.k = k;
      this._dimsK = d;
    }
    return this._dimsK;
  }

  setPos(x, z, heading) {
    this.pos.x = x;
    this.pos.z = z;
    this.vel.x = this.vel.z = 0;
    this.fwd = 0;
    this.speed = 0;
    this.pathPts = null;
    if (heading !== undefined) {
      this.heading = heading;
      this.faceTarget = heading;
    }
    this.root.position.set(x, this.game.world.heightAt(x, z), z);
    this.root.rotation.y = this.heading;
    this.lift = 0;
    this._tailReset = true; // (somewhere new: the tail's contact correction starts again from nothing)
    if (this.navKey === 'pip') {
      const inDoor = z < -10.9 && Math.abs(x) < 0.5;
      this.anim.tailFlat = inDoor ? 1 : 0;
      this.anim.tailUpMax = inDoor ? 0 : 1;
    }
  }

  // ---- convenience ----
  set mode(m) {
    this.anim.mode = m;
  }
  get mode() {
    return this.anim.mode;
  }
  faceToward(x, z) {
    this.faceTarget = Math.atan2(x - this.pos.x, z - this.pos.z);
  }
  face(rad) {
    this.faceTarget = rad;
  }
  look(yaw = 0, pitch = 0) {
    this.lookTarget = null;
    this.anim.lookYaw = yaw;
    this.anim.lookPitch = pitch;
  }
  lookAtPoint(x, z, pitch = 0) {
    if (!this.lookTarget) this.lookTarget = { x, z, pitch };
    this.lookTarget.x = x;
    this.lookTarget.z = z;
    this.lookTarget.pitch = pitch;
  }
  express(name) {
    this.anim.express(name);
  }
  play(name, opts) {
    return this.anim.play(name, opts);
  }
  freeze(sec) {
    this.frozen = sec;
  }
  distTo(x, z) {
    return Math.hypot(x - this.pos.x, z - this.pos.z);
  }

  goTo(x, z, opts = {}) {
    if (this.task) this.task.res();
    if (!opts.ghost && this.nav) {
      // targets that are not walkable (too close to scenery for this cat's body) go to the nearest reachable point
      const sp = this.nav.nearestReachable(x, z, { x: 0, z: 0 });
      x = sp.x;
      z = sp.z;
    }
    return new Promise((res) => {
      this.task = {
        x, z, res,
        speed: opts.speed ?? this.walkSpeed,
        tol: opts.tol ?? 0.12,
        face: opts.face ?? null,
        ghost: !!opts.ghost, // ignore pathfinding and collision (e.g. coming through the cat flap)
        t: 0,
        arrive: opts.arrive ?? 3.4,
      };
    });
  }

  cancelTask() {
    if (this.task) {
      const t = this.task;
      this.task = null;
      t.res();
    }
  }

  teleportFade(x, z) {
    if (this.tp) return;
    this.tp = { x, z, t: 0, moved: false };
  }

  _nearCat(x, z, o) {
    const c = cap2(o, (this._c2 ||= {}));
    const dx = c.bx - c.ax;
    const dz = c.bz - c.az;
    const l2 = dx * dx + dz * dz || 1;
    const t = clamp(((x - c.ax) * dx + (z - c.az) * dz) / l2, 0, 1);
    const bd = Math.hypot(x - (c.ax + dx * t), z - (c.az + dz * t));
    return bd < c.r + 0.1 || Math.hypot(x - c.hx, z - c.hz) < c.hr + 0.1;
  }

  /**
   * A big Pip (Autumn's and Winter's: nearly his size) has a chest and head that reach past her footprint circle, so the body itself is
   * kept out of the scenery: the same volumes the clip check measures. It acts wherever she can be: walking, in a scripted scene once a
   * step has put her down, and on scripted steps too, the straight-line ones included (a step whose end is up against something stops
   * there; a step across something goes round it). Only the hole in the fence, which she goes through, and a raised perch are left alone.
   * Called from update, and again by the frame after the cats are separated (being shoved by him must not put her into a wall).
   */
  keepBodyOut() {
    // (and either cat once it is still: settled after a step, lying down, looking at something, a head or a flank can be well past the
    // footprint)
    const big = this.navKey === 'pip' && this.bodyScale >= 1.6;
    const settled = this.fwd < 0.25;
    if ((!big && !settled) || this.crossing || this.supportY !== null || this.rigY !== null) return 0;
    if (this.visibleScale <= 0.9 || !this.root.visible || this.tp) return 0;
    if (this.pos.z < -11.4 && Math.abs(this.pos.x) < 0.45) return 0; // (in the cat flap's doorway)
    const moved = bodyPushOut(this);
    const t = this.task;
    if (moved > 0.002 && t && t.ghost && Math.hypot(t.x - this.pos.x, t.z - this.pos.z) < 0.45) this.cancelTask();
    return moved;
  }

  _wantFromTask(dt) {
    const t = this.task;
    t.t += dt;
    const dist = Math.hypot(t.x - this.pos.x, t.z - this.pos.z);
    if (this.arrived && dist <= Math.max(t.tol, 0.2) && this.fwd < 0.35) {
      if (t.face !== null) this.faceTarget = t.face;
      this.task = null;
      t.res();
      return null;
    }
    if (t.t > dist / Math.max(0.5, t.speed) * 3 + 6) {
      this.pos.x = t.x;
      this.pos.z = t.z;
      this.task = null;
      t.res();
      return null;
    }
    return { x: t.x, z: t.z, speed: t.speed, tol: t.tol, arrive: t.arrive, free: t.ghost };
  }

  update(dt) {
    // a cat going through the hole in the fence is in whichever area it is physically in (set by chapterSummer's `through`)
    if (this.crossing && this.game.areas.allot) this.area = this.pos.z > this.crossing ? 'allot' : 'garden';
    const world = this.game.world;
    const col = this.col;

    if (this.tp) {
      const tp = this.tp;
      tp.t += dt;
      if (tp.t < 0.18) this.visibleScale = 1 - tp.t / 0.18;
      else {
        if (!tp.moved) {
          this.pos.x = tp.x;
          this.pos.z = tp.z;
          this.fwd = 0;
          this.pathPts = null;
          tp.moved = true;
        }
        this.visibleScale = Math.min(1, (tp.t - 0.18) / 0.22);
        if (tp.t > 0.4) {
          this.visibleScale = 1;
          this.tp = null;
        }
      }
    }
    this.root.scale.setScalar(Math.max(0.001, this.visibleScale) * this.bodyScale);

    let want = null;
    if (this.frozen > 0) this.frozen -= dt;
    else if (this.task) want = this._wantFromTask(dt);
    else if (this.controller) want = this.controller(dt);
    if (this.tp) want = null;

    const px = this.pos.x;
    const pz = this.pos.z;
    if (want) {
      const r = stepAgent(this, dt, want);
      this.arrived = r.arrived;
      this.remaining = r.remaining;
    } else {
      this.arrived = true;
      this.pathPts = null;
      // settle: ease to a stop, then turn to face the requested direction (rate-limited, no snapping)
      this.fwd += (0 - this.fwd) * (1 - Math.exp(-this.decel * dt));
      if (this.fwd < 0.02) this.fwd = 0;
      this.pos.x += Math.sin(this.heading) * this.fwd * dt;
      this.pos.z += Math.cos(this.heading) * this.fwd * dt;
      if (this.faceTarget !== null && this.fwd < 0.3) {
        const ad = angDiff(this.heading, this.faceTarget);
        const m = this.turnRate * 0.8 * dt;
        this.heading += clamp(ad, -m, m);
      }
    }
    const ghost = want && want.free;
    const inDoorway = this.navKey === 'pip' && this.pos.z < -11.4 && Math.abs(this.pos.x) < 0.45;
    if (!ghost && this.collide) col.resolve(this.pos, this.radius, !inDoorway);
    this.keepBodyOut();


    const moved = Math.hypot(this.pos.x - px, this.pos.z - pz) / Math.max(dt, 1e-4);
    this.speed = damp(this.speed, moved, 14, dt);
    this.vel.x = Math.sin(this.heading) * this.fwd;
    this.vel.z = Math.cos(this.heading) * this.fwd;

    // stuck detection
    if (want && !ghost && this.remaining > 0.5 && want.speed > 0.8 && moved < 0.15 * Math.min(want.speed, this.remaining * 3)) {
      this.stuckT += dt;
      if (this.stuckT > 0.5) this.replanT = 0;
      if (this.stuckT > 2.2) {
        this.stuckT = 0;
        if (this.onStuck) this.onStuck();
      }
    } else this.stuckT = Math.max(0, this.stuckT - dt * 2);

    // tail avoidance: if the tail would sweep through scenery or the fence, it curls round the body instead
    const other = this.game.cats && this.game.cats.find((c) => c !== this && c.root.visible); // (a cat not in the chapter is no one's neighbour)
    this._tailT -= dt;
    if (this._tailT <= 0) {
      this._tailT = 0.12;
      const d = this.dims;
      const h = this.heading + this.anim.pose.spin;
      const bx = -Math.sin(h);
      const bz = -Math.cos(h);
      const base = d.bodyL * 0.9;
      let hit = false;
      const lx = Math.cos(h);
      const lz = -Math.sin(h);
      const blockedAt = (dist, lat) => {
        const x = this.pos.x + bx * dist + lx * lat;
        const z = this.pos.z + bz * dist + lz * lat;
        return x < col.B.minX - 0.15 || x > col.B.maxX + 0.15 || z > col.B.maxZ + 0.05 || z < col.B.minZ - 0.1 || col.blockedNoBounds(x, z, this.game.chapterDef.id !== 'spring' ? 0.2 : 0.06) || (other && this._nearCat(x, z, other));
      };
      const k = this.bodyScale;
      // a bigger cat's tail also swings wider: probe either side of the line straight back as well
      const wide = k > 1.05 || this.game.chapterDef.id !== 'spring'; // (Summer's walls and plots are close: probe either side of the line straight back for every cat)
      for (const f of [0.45, 0.75, 1.0]) for (const lat of wide ? [0, -0.22 * k, 0.22 * k] : [0]) if (blockedAt(base + d.tailLen * f * 0.85, lat)) hit = true;
      // (Summer) and wherever the tail actually is: a joint already in or beside a wall means it curls, whichever way the body is facing
      if (!hit && this.game.chapterDef.id !== 'spring') {
        for (const seg of this.rig.tail) {
          seg.getWorldPosition(_v);
          if (col.blockedNoBounds(_v.x, _v.z, 0.32)) {
            hit = true;
            break;
          }
        }
      }
      // the other cat is alongside the tail's sweep: keep the tail still instead of swishing into her
      let crowd = false;
      if (other) for (const f of [0.4, 0.8]) for (const lat of [-0.42, 0.42]) if (this._nearCat(this.pos.x + bx * (base + d.tailLen * f) + lx * lat, this.pos.z + bz * (base + d.tailLen * f) + lz * lat, other)) crowd = true;
      this._swayQ = crowd ? 0.12 : 1;
      if (this.stillTail) this._swayQ = 0; // (a still moment: the tail does not move at all)
      if (this.pos.z < -11.55 && this.navKey === 'pip') hit = false; // in the doorway the tail simply trails straight back through the opening
      if (hit) {
        // curl toward whichever side is free (a positive wrap curls toward the cat's right)
        const mid = base + d.tailLen * 0.5;
        const leftBlocked = blockedAt(mid, 0.4);
        const rightBlocked = blockedAt(mid, -0.4);
        this._tailSign = leftBlocked && !rightBlocked ? 1 : rightBlocked && !leftBlocked ? -1 : other && this._nearCat(this.pos.x + lx * 0.6, this.pos.z + lz * 0.6, other) ? 1 : -1;
      }
      this._tailCurl = hit ? 1 : 0;
    }
    if (this.rigY !== null || this.perchFn) this._tailCurl = 0; // (in a tree the tail hangs free: it does not curl round a trunk it is not touching)
    if (this.tailLow) {
      this._tailCurl = 0; // through a hole the tail simply trails straight back: no wag, no curl
      this._swayQ = 0;
    }
    this.anim.tailCurl = damp(this.anim.tailCurl, this._tailCurl, 7, dt);
    this.anim.swayQ = damp(this.anim.swayQ, this._swayQ ?? 1, this.tailLow ? 14 : 6, dt);
    // a resting tail wraps round the hip on the side away from the other cat
    if (other && this.visibleScale > 0.5) {
      const hh = this.heading + this.anim.pose.spin;
      const sideOf = Math.cos(hh) * (other.pos.x - this.pos.x) - Math.sin(hh) * (other.pos.z - this.pos.z); // + = other on his left
      const close = Math.hypot(other.pos.x - this.pos.x, other.pos.z - this.pos.z) < 1.9;
      if (close && Math.abs(sideOf) > 0.12) this._wrapSign = sideOf > 0 ? 1 : -1; // other on the left: wrap right (+1)
      else if (Math.hypot(other.pos.x - this.pos.x, other.pos.z - this.pos.z) > 2.8) this._wrapSign = 1;
    }
    this.anim.wrapSign = damp(this.anim.wrapSign, this._wrapSign || 1, 5, dt);
    // while any of the tail can still be inside the doorway it trails low and flat
    // through the hole in the far fence: down low as the head reaches it, squeezed through, and up again once she is out the other side
    {
      let duck = 0;
      if (this.crossing) {
        // (on its feet the whole way through: nothing may sit it down in the opening, under the boards)
        if (this.anim.mode !== 'stand') this.anim.mode = 'stand';
        const d = this.dims;
        const reach = d.bodyL * 1.25 + d.headR; // (from the middle of her, forward to her nose and back to her hips)
        const dz = Math.abs(this.pos.z - this.crossing);
        duck = 1 - clamp((dz - reach) / 0.4, 0, 1);
      }
      this.anim.duck = duck;
    }
    // (and the tail trails flat while a cat is going through a hole: `tailLow`, cleared once she is a body's length clear of it)
    if (this.tailLow && Math.abs(this.pos.z - 12) > 2.0) this.tailLow = false;
    const tailInDoor = (this.navKey === 'pip' && this.pos.z < -10.9 && Math.abs(this.pos.x) < 0.5) || !!this.tailLow || !!this.lowTail;
    this.anim.tailUpMax = tailInDoor ? 0.0 : 1;
    this.anim.tailFlat = damp(this.anim.tailFlat, tailInDoor ? 1 : 0, 8, dt);
    this.anim.tailSign = damp(this.anim.tailSign, this._tailSign || 1, 6, dt);

    if (this.lookTarget) {
      const lt = this.lookTarget;
      this.anim.lookYaw = clamp(angDiff(this.heading, Math.atan2(lt.x - this.pos.x, lt.z - this.pos.z)), -1.3, 1.3);
      this.anim.lookPitch = lt.pitch;
    }
    if (this.anim.yawCarry) {
      this.heading += this.anim.yawCarry;
      if (this.faceTarget !== null) this.faceTarget += this.anim.yawCarry;
      this.anim.yawCarry = 0;
    }
    if (this.perchFn) {
      this.supportY = this.perchFn(this);
      if (this._hang) {
        if (this.anim.mode === 'sit') this.anim.tailLay = this._hang; // (sitting on a branch: the tail hangs off its side)
        else {
          // standing on a branch: the tail trails behind, held up off the wood
          const hb = this.heading + Math.PI;
          // (a relaxed, swaying S held clear of the wood, not a stiff rod)
          const st = this._standTail || (this._standTail = { yaws: [0, 0, 0, 0, 0, 0], pitches: [0.8, 0.95, 0.9, 0.8, 0.95, 1.1] });
          const tt = this.game.time || 0;
          for (let i = 0; i < 6; i++) st.yaws[i] = hb + Math.sin(tt * 1.6 + i * 0.75) * (0.03 + 0.02 * i);
          this.anim.tailLay = st;
        }
      }
    }
    this.anim.perch = this.supportY !== null ? 1 : 0;
    this.anim.update(dt, this.fwd);
    // a footfall every half gait cycle, as a front paw lands (at the front of its swing, a quarter cycle on from the gait's
    // zero), asked for early by the sound's lead so that it is heard as the paw touches down
    {
      const rate = dt > 0 ? Math.max(0, (this.anim.phase - (this._phPrev ?? this.anim.phase)) / dt) : 0;
      this._phPrev = this.anim.phase;
      const lead = this.game.soundLead ? this.game.soundLead() : 0;
      const ph = Math.floor((this.anim.phase + Math.min(1.2, rate * lead) - Math.PI / 2) / Math.PI);
      if (ph !== this._ph) {
        this._ph = ph;
        if (this.speed > 0.35 && this.visibleScale > 0.5 && this.game.onFootfall) this.game.onFootfall(this);
      }
    }

    // ground contact: lift the whole cat so its lowest contact (a paw sole or the belly) rests exactly on the ground
    this.root.position.set(this.pos.x, 0, this.pos.z);
    this.root.rotation.y = this.heading + this.anim.pose.spin;
    this.root.rotation.x = this.tiltX;
    this.root.updateMatrixWorld(true);
    this._contact(world);
    if (this.rigY !== null) {
      this.lift = 0;
      this.root.position.y = this.rigY;
      this.groundY = this.rigY;
    } else {
      this.root.position.y = this.lift + this.airY;
      this.groundY = this.supportY !== null ? this.supportY : world.heightAt(this.pos.x, this.pos.z);
    }
  }

  _contact(world) {
    const sy = this.supportY;
    const hAt = sy !== null ? () => sy : (x, z) => world.heightAt(x, z);
    const d = this.rig.dims;
    const legs = this.rig.legs;
    const planted = this.fwd < 0.5 && !this.anim.busy && (this.anim.mode === 'stand' || this.anim.mode === 'sit');
    let lowest = 1e9;
    for (let pass = 0; pass < 2; pass++) {
      lowest = 1e9;
      for (let i = 0; i < 4; i++) {
        _v.set(0, -d.legLen - d.legR * 0.25, d.legR * 0.55);
        legs[i].localToWorld(_v);
        const c = _v.y - hAt(_v.x, _v.z);
        this.soles[i] = c;
        if (c < lowest) lowest = c;
      }
      if (!planted || pass === 1) break;
      // uneven ground (a step edge): reach each planted paw down to the ground beneath it
      let moved = false;
      for (let i = 0; i < 4; i++) {
        const f = this.soles[i] - lowest;
        if (f > 0.004 && f < 0.4) {
          const len = d.legLen * legs[i].scale.y;
          const k = Math.max(0.2, this.root.scale.y); // (the root is scaled up for a bigger Pip: a world-size gap is shorter in the leg's own units)
          legs[i].scale.y *= (len + f / k) / len;
          moved = true;
        }
      }
      if (!moved) break;
      this.root.updateMatrixWorld(true);
    }
    // belly: lowest point of the body ellipsoid
    const m = this.rig.body.matrixWorld.elements;
    const rx = d.bodyW, ry = d.bodyH, rz = d.bodyL;
    _v.set(0, d.bodyH * 0.7, 0.62 * d.bodyL);
    this.rig.body.localToWorld(_v);
    const ext = Math.sqrt((m[1] * rx) ** 2 + (m[5] * ry) ** 2 + (m[9] * rz) ** 2);
    const belly = _v.y - ext * 0.97 - hAt(_v.x, _v.z);
    this.belly = belly;
    if (belly < lowest) lowest = belly;
    // on his back (the Kick) the head and ears are underneath too
    if (this.anim.pose.kick > 0.05) {
      const hr = d.headR;
      _v.set(0, 0, hr * 0.3);
      this.rig.head.localToWorld(_v);
      const hb = _v.y - hr * 0.95 * this.root.scale.y - hAt(_v.x, _v.z);
      if (hb < lowest) lowest = hb;
      for (const ear of this.rig.ears) {
        _v.set(0, d.earH * 0.9, 0);
        ear.localToWorld(_v);
        const eb = _v.y - hAt(_v.x, _v.z);
        if (eb < lowest) lowest = eb;
      }
    }
    // lowest is measured with the root at y=0, so this lift puts it on the ground
    this.lift = -lowest;
  }
}
