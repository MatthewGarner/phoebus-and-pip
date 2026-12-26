import * as THREE from 'three';
import { solveLimbs } from './limbs.js';
import { pipAtScale } from './appearance.js';
import { buildCat } from './buildCat.js';
import { gardenGroom } from './groom.js';
import { Footing } from './footing.js';
import { CatAnimator } from './animate.js';
import { angDiff, clamp, damp, getBlobTexture, smoothstep } from '../util/geo.js';
import { stepAgent } from '../game/nav.js';
import { LAYOUT } from '../world/layout.js';
import { cap2, bodyPushOut } from '../game/volumes.js';

const _v = new THREE.Vector3();
const _shadow = new THREE.Matrix4();
const _toRoot = new THREE.Matrix4();

// A wrist can turn through ninety degrees while the sole target stays
// still. Project the toe envelope onto gravity in the final foot pose.
function heelHeight(leg) {
  const { foot, outline } = leg.userData;
  const e = foot.children[0].matrixWorld.elements;
  let y = Infinity;
  // Rolled-over paws can land on the edge of a raised pad. Only
  // pay for those extra vertices when the sole is actually tilted.
  const points = e[5] < .97 * Math.hypot(e[1], e[5], e[9])
    ? foot.children[0].geometry.attributes.position.array : outline;
  for (let i = 0; i < points.length; i += 3)
    y = Math.min(y, e[1]*points[i] + e[5]*points[i+1] + e[9]*points[i+2]);
  return e[13]+y;
}

// Project the base mesh and the active morphs onto gravity, reconstructing
// only the winning world point. This is the same affine blend as Three's
// getVertexPosition for the absolute, float32 targets on the cat meshes.
// When lying down, both cats can be resting on a single guard hair.
const sources = new Array(5);
const weights = new Float64Array(5);
function clearance(mesh, hAt, stride = 1, count = mesh.geometry.attributes.position.count) {
  const e = mesh.matrixWorld.elements;
  const x = e[1], y = e[5], z = e[9];
  const geo = mesh.geometry;
  const targets = geo.morphAttributes.position;
  const skin = geo.attributes.position.array;
  let active = 0, base = 1;
  if (targets) {
    for (let i = 0; i < targets.length; i++) {
      const w = mesh.morphTargetInfluences[i];
      if (!w) continue;
      sources[active] = targets[i].array;
      weights[active++] = w;
      base -= w;
    }
  }
  let bottom = Infinity, vertex = 0;
  for (let i = 0; i < count * 3; i += stride * 3) {
    let h = base * (x * skin[i] + y * skin[i + 1] + z * skin[i + 2]);
    for (let j = 0; j < active; j++) {
      const a = sources[j];
      h += weights[j] * (x * a[i] + y * a[i + 1] + z * a[i + 2]);
    }
    if (h < bottom) {
      bottom = h;
      vertex = i;
    }
  }
  mesh.getVertexPosition(vertex / 3, _v).applyMatrix4(mesh.matrixWorld);
  return bottom + e[13] - hAt(_v.x, _v.z);
}

/**
 * A cat in the world: position, heading, path-following movement (nav grid + A*), a task queue
 * (goTo promises), ground contact and a procedural animator. A `controller(dt)` returns a `want`
 * {x, z, speed, tol?, arrive?} or null; scripted tasks take priority over the controller.
 */
export class CatActor {
  constructor(game, appearance, { radius = 0.3, walkSpeed = 2.6, navKey = 'phoebus', turnRate = 6, portraitOf = null } = {}) {
    this.game = game;
    // The adventure is suspended during a portrait. Reuse every mesh
    // and material while keeping the pose and contact solvers independent.
    this.rig = portraitOf ? portraitOf.rig : buildCat(appearance);
    this.anim = new CatAnimator(this.rig, portraitOf?.anim);
    this.anim.onPlay = (n, o) => game.onCatAction && game.onCatAction(this, n, o);
    this._strikes = [-1, -1];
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
    this.footing = new Footing();

    if (portraitOf) {
      this.blob = portraitOf.blob;
      return;
    }

    gardenGroom(this.rig);
    // One draw for the body shadow and four smaller contact shadows.
    const blob = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: getBlobTexture(), transparent: true, depthWrite: false, opacity: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
      5
    );
    blob.frustumCulled = false;
    blob.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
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
      const d = { ...this.rig.dims, k };
      for (const key of ['bodyW', 'bodyH', 'bodyL', 'legLen', 'legR', 'tailLen', 'tailR', 'stride', 'shadowR']) d[key] *= k;
      for (const key of ['headR', 'eyeR', 'earW', 'earH']) d[key] *= k * this.rig.head.scale.x;
      this._dimsK = d;
    }
    return this._dimsK;
  }

  setGrowth(k) {
    if (this.bodyScale === k) return;
    // Growth happens between chapters. Keep the scene root and contact
    // shadow stable, and only ever hold one season's skin on the GPU.
    const rig = buildCat(pipAtScale(k));
    gardenGroom(rig);
    this.root.remove(this.rig.tilt);
    for (const resource of this.rig.resources) resource.dispose();
    this.root.add(rig.tilt);
    rig.root = this.root;
    this.rig = rig;
    const anim = new CatAnimator(rig);
    anim.onPlay = this.anim.onPlay;
    this.anim = anim;
    this.footing.reset();
    this._tailReset = true;
    this.bodyScale = k;
    this._dimsK = null;
    this.radius = 0.18 * k;
    this.root.scale.setScalar(k);
  }

  setPos(x, z, heading) {
    this.footing.reset();
    this.anim.pivot = this.anim.tailLag = 0;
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
    // While following, the rump can sweep into a raised bed on a turn
    // even when the navigation circle clears its edge.
    const roaming = this.game.mode === 'play' && this.collide && !this.task;
    if ((!big && !roaming && this.fwd >= .25) || this.crossing || this.supportY !== null || this.rigY !== null) return 0;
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
    else if (this.controller && !this.anim.pet && !this.anim.daydream) want = this.controller(dt);
    if (this.tp) want = null;

    const px = this.pos.x;
    const pz = this.pos.z;
    const beforeTurn = this.heading;
    if (want) {
      // The first push comes from the haunches. Let the head turn on
      // the tap, but don't slide seated paws across the lawn as he rises.
      let strideDt = dt;
      if (this.anim.sit > .08 && this.mode === 'stand' && !this.task && this.game.mode === 'play' &&
          (want.player || !this.game.pipAI.override)) {
        this.anim.sit *= Math.exp(-8 * dt);
        strideDt *= smoothstep(.67, .14, this.anim.sit);
      }
      const r = stepAgent(this, strideDt, want);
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
      // A resting controller can still have a previous turn pending.
      // Keep the weight over the planted paws during a pat or a scratch.
      if (this.faceTarget !== null && this.fwd < 0.3 && !this.anim.pet && !this.anim.daydream) {
        const ad = angDiff(this.heading, this.faceTarget);
        const m = this.turnRate * 0.8 * dt;
        this.heading += clamp(ad, -m, m);
      }
    }
    const turn = angDiff(beforeTurn, this.heading) / Math.max(dt,.001);
    this.anim.corner = damp(this.anim.corner, clamp(turn/4,-1,1), 8, dt);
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
    // On the bench the open side takes precedence. A sweep towards
    // the backrest can trap the tip behind it while the hips turn.
    const b = LAYOUT.bench;
    if (this.supportY !== null && Math.abs(this.pos.x-b.x) < b.hw && Math.abs(this.pos.z-b.z) < b.hd) {
      const across = Math.cos(this.heading);
      if (Math.abs(across) > .25) this._wrapSign = across < 0 ? 1 : -1;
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
    this.anim.rimEdge = null;
    if (this.mode === 'rim' || this.anim.rim > .001) {
      const trough = LAYOUT.trough;
      const distance = trough.x - trough.hw - this.pos.x;
      if (this.game.chapterDef.id === 'spring' && Math.abs(this.pos.z - trough.z) < trough.hd &&
          distance > 0 && distance < 1 && Math.sin(this.heading) > .96) {
        this.reachRim(distance);
      }
    }
    const freeTurn = this.mode==='stand' && !this.anim.busy && this.rigY===null && !this.airY;
    this.anim.update(dt, this.fwd, freeTurn ? turn : 0);
    this.footing.begin(this);
    // The forepaws land half a stride apart at a walk, but close together
    // in a bound. Use each actual gait offset and schedule for audio latency.
    const rate = dt > 0 ? Math.max(0, (this.anim.phase - (this._phPrev ?? this.anim.phase)) / dt) : 0;
    this._phPrev = this.anim.phase;
    const lead = this.game.soundLead ? this.game.soundLead() : 0;
    // Gait phase continues through the braking glide as the paw returns
    // under the shoulder. That settling motion has no fresh footfall.
    const settling = this.fwd < this.speed && this.remaining < this.radius * .7;
    for (let i = 0; i < 2; i++) {
      // The limbs extend before touchdown. Time sound to the start
      // of the ground hold, even when the cat is braking or bounding.
      const phi = this.anim.phase + this.anim.offs[i] + Math.min(1.2, rate * lead);
      const stride = Math.floor((phi - Math.PI*.5)/(Math.PI*2));
      const last = this._strikes[i];
      this._strikes[i] = stride;
      if (stride > last && !settling && this.speed > .35 && this.visibleScale > .5) this.game.onFootfall?.(this);
    }

    this.placeRig();
  }

  reachRim(distance) {
    const edge = this._edge ||= {};
    edge.height = LAYOUT.trough.rim + .045 - this.lift;
    edge.z = clamp(distance - .016, .21 * this.bodyScale, 1.78 * this.dims.legLen);
    this.anim.rimEdge = edge;
  }

  placeRig() {
    const world = this.game.world;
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
    if (this.root.visible && this.visibleScale > .001) {
      solveLimbs(this);
      // Contact was solved with the root at zero. Project the head
      // into the same world space the GPU sees after applying the lift.
      const { head, headMesh, body, limbs, material } = this.rig;
      _v.set(0,0,.38*this.rig.dims.headR).applyMatrix4(head.matrixWorld);
      _v.y += this.root.position.y;
      const inv = 1/this.dims.headR;
      for (const m of [material,body.material,limbs.material,headMesh.material]) {
        m.userData.gardenShade.value.set(_v.x,_v.y,_v.z,inv);
        m.userData.floorY.value = this.groundY;
      }
    }
  }

  _contact(world) {
    const sy = this.supportY;
    const hAt = sy !== null ? () => sy : (x, z) => world.heightAt(x, z);
    const d = this.rig.dims;
    const legs = this.rig.legs;
    // Stand starts before the wrists are down. Terrain correction would
    // otherwise stretch both raised forelegs to reach the grass.
    const walking = this.footing.active;
    const planted = !walking && !this.anim.pet && this.anim.rim < .02 && this.fwd < 0.5 && !this.anim.busy && (this.anim.mode === 'stand' || this.anim.mode === 'sit');
    const base = walking ? -.25*d.legR*this.root.scale.y-hAt(this.pos.x,this.pos.z) : 0;
    let lowest = 1e9;
    for (let pass = 0; pass < 2; pass++) {
      lowest = 1e9;
      for (const leg of legs) {
        leg.userData.foot.position.setScalar(0);
        leg.userData.paw.scale.y = 1 / Math.max(.05, leg.scale.y);
        leg.userData.paw.updateMatrixWorld(true);
      }
      if (walking) this.footing.solve(this);
      for (let i = 0; i < 4; i++) {
        const leg = legs[i];
        const { digits, foot } = leg.userData;
        _v.setFromMatrixPosition(foot.matrixWorld);
        const c = digits[0] || digits[1] ? clearance(foot.children[0],hAt) : heelHeight(leg)-hAt(_v.x,_v.z);
        this.soles[i] = walking ? this.footing.ground(this,i,c,base) : c;
        lowest = Math.min(lowest,this.soles[i]);
      }
      if (!planted || pass === 1) break;
      // uneven ground (a step edge): reach each planted paw down to the ground beneath it
      let moved = false;
      for (let i = 0; i < 4; i++) {
        if (this.anim.daydream?.leg === i && this.anim.daydream.raise > .01) continue;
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
    // In the short suspension phase of a trot, let all four paws
    // clear the ground. Pinning the lowest one cancels the spring.
    if (walking) lowest = Math.min(lowest,base);
    const a = this.anim;
    const low = a.lie + a.flop + a.curl + a.pose.kick > .01 || (a.busy && this.airY === 0);
    const body = this.rig.body;
    // A coarse ring sample is enough to rule out contact. Close to the
    // floor a rolling cat can land on the fringe between two samples.
    const margin = .05 * this.root.scale.y;
    this.belly = clearance(body, hAt, low ? 5 : 19, body.userData.skinVertices);
    if (this.belly < lowest + margin) this.belly = clearance(body, hAt);
    lowest = Math.min(lowest, this.belly);
    if (low || this.rig.head.matrixWorld.elements[13] - lowest < this.dims.headR * 1.72) {
      const { headMesh, nose, ears } = this.rig;
      if (clearance(headMesh, hAt, 29) < lowest + margin) lowest = Math.min(lowest, clearance(headMesh, hAt));
      lowest = Math.min(lowest, clearance(nose, hAt));
      for (const ear of ears) lowest = Math.min(lowest, clearance(ear.children[0], hAt));
    }
    // lowest is measured with the root at y=0, so this lift puts it on the ground
    // Rig contact corrects any vertical offset applied to the torso.
    // Add the ballistic arc only after grounding the folded pose.
    const flight = this.airY === 0 && this.rigY === null ? a.pose.flight * this.root.scale.y : 0;
    this.lift = -lowest + flight;

    // In a portrait the folded hocks set the body's height. Plant the
    // supporting forefoot vertically without pulling a reaching paw
    // back down or shifting the anchor horizontally as the chest moves.
    if (a.pet && a.sit > 0) {
      for (let i=0;i<2;i++) {
        const {paw,foot} = legs[i].userData;
        const lifted = Math.max(a.pet.leg===i ? a.pet.paw : 0, a.reach?.leg===i ? a.reach.w : 0, a.kneadPress || 0);
        const drop = (this.soles[i]-lowest)*a.sit*(1-a.lie)*clamp(1-3*lifted,0,1);
        if (!(drop>0)) continue;
        foot.position.setFromMatrixPosition(paw.matrixWorld);
        foot.position.y -= drop;
        paw.worldToLocal(foot.position);
        foot.updateMatrixWorld(true);
        this.soles[i] -= drop;
      }
    }

    // Project the contact shadow onto the actual support plane.
    const k = this.root.scale.y;
    this.blob.visible = this.airY < 0.12 && this.rigY === null && Math.abs(this.tiltX) < .05;
    _toRoot.copy(this.root.matrixWorld).invert();
    const r = d.shadowR;
    // The contact shadow belongs on the surface. A fixed offset above
    // the belly lift slices a dark band through the toes in close shots.
    const floor = hAt(this.pos.x, this.pos.z) - this.lift;
    const shadow = r / (1 + flight * .8);
    this.blob.setMatrixAt(0, _shadow.makeScale(1.86*shadow, 1, 2.6*shadow).setPosition(0, (floor+.006)/k, 0));
    for (let i = 0; i < legs.length; i++) {
      const leg = legs[i];
      const at = leg.userData.foot.matrixWorld;
      _v.setFromMatrixPosition(at).applyMatrix4(_toRoot);
      const gap = this.soles[i] - lowest + flight;
      const size = d.legR * 5.9 * clamp(1 - gap / (.14*k),0,1);
      const y = (hAt(at.elements[12],at.elements[14]) - this.lift + .003)/k;
      _shadow.makeScale(size,1,size*1.35).setPosition(_v.x,y,_v.z);
      this.blob.setMatrixAt(i+1, _shadow);
    }
    this.blob.instanceMatrix.needsUpdate = true;
  }
}
