import * as THREE from 'three';
import { fitShot, safeArea } from './frame.js';
import { clamp, damp } from '../util/geo.js';

const UP = new THREE.Vector3(0, 1, 0);
const _f = new THREE.Vector3();
const _u = new THREE.Vector3();
const _p = new THREE.Vector3();
const _c = new THREE.Vector3();
const _d = new THREE.Vector3();
const _q = new THREE.Vector3();
const CLOSE = -.72;

/**
 * Camera staging per beat (data, so later chapters can author their own).
 * yaw is the fixed direction the camera looks (0 = toward +z, down the garden); it never changes while the
 * player is in control. pitch is the downward look angle; dist is the distance to the tracked point.
 */
export const STAGES = {
  // down the garden, house behind the camera. pitch = camera axis below horizontal; dist = portrait distance
  spring: { yaw: -0.3, pitch: 0.72, dist: 6.4, land: 0.95, lead: 0.25, leadMax: 0.9, leadLat: 0.5, deadZone: 0.3, view: [-5.7, 6.1], bounds: { x: [-6.3, 6.3], z: [-11.0, 10.4] }, box: { x: [-6.65, 6.65], z: [-11.25, 11.3] }, ovW: 18.5, ovL: 19 },
  // toward the house from the garden: the house is the solid backdrop, doorstep low-centre, Pip's face in the flap
  // Summer: the garden leg (same direction as Spring's) and the allotment leg, a little turned so the plots read as a different place
  summer: { yaw: -0.3, pitch: 0.72, dist: 6.4, land: 0.95, lead: 0.25, leadMax: 0.9, leadLat: 0.5, deadZone: 0.3, view: [-5.7, 6.1], bounds: { x: [-6.3, 6.3], z: [-11.0, 10.6] }, box: { x: [-6.65, 6.65], z: [-11.25, 11.3] }, ovW: 18.5, ovL: 19 },
  allot: { yaw: 0.2, pitch: 0.7, dist: 6.6, land: 0.95, lead: 0.25, leadMax: 0.9, leadLat: 0.5, deadZone: 0.3, view: [-5.6, 5.6], bounds: { x: [-6.1, 6.1], z: [13.0, 34.0] }, box: { x: [-6.65, 6.65], z: [10.6, 35.4] }, ovW: 18.5, ovL: 22, world: { x: [-9.5, 9.5], z: [10.0, 39.5] } },
  // Summer: the walk back up the garden to the back door (and the Weave): the camera looks toward the house, so the way forward is still up the screen
  houseWalk: { yaw: Math.PI + 0.3, pitch: 0.64, dist: 6.4, land: 0.95, lead: 0.25, leadMax: 0.9, leadLat: 0.5, deadZone: 0.3, ovW: 18.5, ovL: 19, bounds: { x: [-5.8, 5.8], z: [-10.9, 10.6] }, box: { x: [-6.4, 6.4], z: [-11.25, 11.3] } },
  house: { yaw: Math.PI, pitch: 0.31, dist: 4.55, land: 1.0, lead: 0, deadZone: 0.35, bounds: { x: [-5.7, 6.1], z: [-11.2, 10.4] }, ndcP: -0.16, ndcL: -0.2 },
};
/** where the play camera may be: garden side of the house (z -11.98) and inside the fence line (a stage may set its own `box`) */
export const CAM_BOX = { x: [-6.4, 6.4], z: [-11.25, 11.3] };
/** the world a conversation camera may stand in (a stage may set its own `world`) */
const SHOT_WORLD = { x: [-9.5, 9.5], z: [-13.5, 14.5] };
/** which stage each beat uses: the title, opening and cat flap look at the house, everything after goes down the garden */
export const BEAT_STAGE = { default: 'spring', title: 'house', opening: 'house', '1 catflap': 'house' };

/**
 * Staged camera. Play: fixed direction, translate-only tracking with a dead zone and a lead toward the destination.
 * Conversation: authored side-on shot (side chosen by testing occluders and bounds). Anything between the camera and
 * the cats or the destination fades (see updateOcclusion).
 */
export class CameraRig {
  constructor(camera, game) {
    this.camera = camera;
    this.game = game;
    this.stageName = 'spring';
    this.stage = STAGES.spring;
    this.mode = 'follow';
    this.convo = null;
    this.drift = 0;
    this.push = 0; // 0..1 lighter push-in for examine moments
    this._push = 0;
    this.pos = new THREE.Vector3(0, 10, -10);
    this.look = new THREE.Vector3();
    this.focus = new THREE.Vector3();
    this.focusT = new THREE.Vector3();
    this.snapNext = true;
    this.shotDir = { x: 0, z: -1 };
    this.shotKey = '';
    this.occluders = [];
    this._M = new THREE.Vector3();
    this._la = new THREE.Vector3();
    this.dest = null; // {x,z} of the current destination (for lead + occlusion)
    this.glance = null; // {x,z}: briefly shift the framing toward something else (the sprinkler across the lawn)
    this._gw = 0;
    this.sizeK = 1; // the player's size: a kitten is framed closer than a grown cat
    this.glanceFn = null; // (out) => fills out.x/out.z every frame: frame the cat and something that moves (a ball)
    this._g = { x: 0, z: 0 };
    this.ray = new THREE.Ray();
    this.hit = new THREE.Vector3();
    this.pts = [];
    for (let i = 0; i < 18; i++) this.pts.push(new THREE.Vector3());
    this.authored = null; // an authored shot: a fixed position and aim for the length of a scene (see setShot())
    this._fit = 0;
    // Negative zoom lowers the camera to the cats. Zero is the usual
    // walking view, one the overview. Scripts ease both gestures away.
    this.pan = { x: 0, z: 0 };
    this.panV = { x: 0, z: 0 };
    this.ret = null; // {t, from:{x,z}}: the glide back to the tracking position
    this.idle = 0; // seconds since the player last touched the view
    this.dragging = false;
    this.zoomT = 0; // the zoom the player asked for (remembered)
    this.zoomE = 0; // the zoom on screen (eased)
    this.dragged = 0; // how many drags the player has made (the one-time hint listens)
    this._mv = false;
    this._F = new THREE.Vector3();
    this.retTime = 0.6;
    this.idleReturn = 4;
  }

  /** may the player look around right now? (play mode, the staged follow camera, not mid stage change) */
  canLook() {
    return this.game.mode === 'play' && this.mode === 'follow' && !this.authored && !this.xf;
  }

  /** the view is away from the tracking position */
  get panned() {
    return Math.hypot(this.pan.x, this.pan.z);
  }

  /** the focus point the camera looks at: the tracking focus plus the player's pan, kept inside the area (the zone shrinks toward its middle as the view zooms out) */
  viewBounds(zoom = this.zoomE) {
    zoom = Math.max(0,zoom);
    const b = this.stage.bounds;
    const vx = this.stage.view || b.x; // (the view stays a little inside the fence line, where the camera is not squeezed against it)
    const ax = (vx[0] + vx[1]) / 2;
    const az = (b.z[0] + b.z[1]) / 2;
    const kx = 1 - 0.92 * zoom;
    const kz = 1 - 0.8 * zoom;
    const hx = ((vx[1] - vx[0]) / 2) * kx;
    const hz = ((b.z[1] - b.z[0]) / 2) * kz;
    return { x0: ax - hx, x1: ax + hx, z0: az - hz, z1: az + hz };
  }

  /** drag the view by (dx, dz) metres of ground (the camera moves with the finger's ground point, so the ground follows the finger) */
  dragBy(dx, dz) {
    this.ret = null;
    this.idle = 0;
    const b = this.viewBounds();
    const fx = clamp(this.focus.x + this.pan.x + dx, b.x0, b.x1);
    const fz = clamp(this.focus.z + this.pan.z + dz, b.z0, b.z1);
    this.pan.x = fx - this.focus.x;
    this.pan.z = fz - this.focus.z;
  }

  touch() {
    this.idle = 0;
    this.ret = null;
    this.panV.x = this.panV.z = 0;
  }

  /** the finger is down (true) or up, with the release velocity in metres/second */
  holdView(on, vx = 0, vz = 0) {
    this.dragging = on;
    this.idle = 0;
    if (on) {
      this.ret = null;
      this.panV.x = this.panV.z = 0;
    } else {
      const sp = Math.hypot(vx, vz);
      const k = sp > 14 ? 14 / sp : 1;
      this.panV.x = vx * k;
      this.panV.z = vz * k;
    }
  }

  setZoom(z) {
    this.zoomT = clamp(z, CLOSE, 1);
    this.idle = 0;
  }

  /** glide back to the tracking position (about 0.6s, eased) */
  glideBack() {
    this.panV.x = this.panV.z = 0;
    if (this.panned > 0.01) this.ret = { t: 0, from: { x: this.pan.x, z: this.pan.z } };
  }

  /** advance pan, return and zoom for this frame (play camera only) */
  _look(dt) {
    const g = this.game;
    const P = g.player;
    const ok = this.canLook();
    this.zoomE = damp(this.zoomE, ok ? this.zoomT : 0, 7, dt);
    if (Math.abs(this.zoomE - (ok ? this.zoomT : 0)) < 0.0005) this.zoomE = ok ? this.zoomT : 0;
    if (!ok) {
      // anything scripted takes the view back to the authored framing (an ease, never a cut)
      this.dragging = false;
      this.panV.x = this.panV.z = 0;
      if (this.panned > 0.01 && !this.ret) this.glideBack();
    } else {
      const order = g.input && g.input.order;
      const mv = (!!order && order.state === 'walk') || P.speed > 0.4;
      // the cat starts moving: back to him
      if (mv && !this._mv && !this.dragging && this.panned > 0.01) this.glideBack();
      this._mv = mv;
      if (!this.dragging) {
        if (Math.abs(this.panV.x) + Math.abs(this.panV.z) > 0.02) {
          const b = this.viewBounds();
          const nx = this.focus.x + this.pan.x + this.panV.x * dt;
          const nz = this.focus.z + this.pan.z + this.panV.z * dt;
          if (nx < b.x0 || nx > b.x1) this.panV.x = 0;
          if (nz < b.z0 || nz > b.z1) this.panV.z = 0;
          const keep = this.idle;
          this.dragBy(this.panV.x * dt, this.panV.z * dt);
          this.idle = keep; // (inertia is not a touch)
          const d = Math.exp(-4.2 * dt);
          this.panV.x *= d;
          this.panV.z *= d;
        } else this.panV.x = this.panV.z = 0;
        this.idle += dt;
        if (this.idle > this.idleReturn && this.panned > 0.01 && !this.ret) this.glideBack();
      }
    }
    if (this.ret) {
      this.ret.t += dt;
      const u = clamp(this.ret.t / this.retTime, 0, 1);
      const e = u * u * (3 - 2 * u);
      this.pan.x = this.ret.from.x * (1 - e);
      this.pan.z = this.ret.from.z * (1 - e);
      if (u >= 1) {
        this.ret = null;
        this.pan.x = this.pan.z = 0;
      }
    }
  }

  /** the overview's distance for this stage and screen: the whole width of the area (and most of its length) in frame */
  _ovDist(pitch) {
    const cam = this.camera;
    const st = this.stage;
    const vf = (cam.fov * Math.PI) / 180;
    const hf = 2 * Math.atan(Math.tan(vf / 2) * cam.aspect);
    const dW = (st.ovW ?? 15.4) / 2 / Math.tan(hf / 2);
    const dL = ((st.ovL ?? 19) * Math.sin(pitch)) / (2 * Math.tan(vf / 2));
    return Math.max(dW, dL);
  }

  /**
   * An authored shot: the camera stands at `pos` looking at `look` (world points, [x, y, z]) whatever the cats do. `drift` pushes it
   * slowly to `pos2`/`look2` over `dur` seconds (a gentle push-in); `rate` how quickly it settles into the shot (a cut is snap()).
   * It holds until clearShot() or release().
   */
  setShot({ pos, look, pos2 = null, look2 = null, dur = 10, rate = 3, snap = false, fit = null, ceil = null, keepSolid = null, subjects = null }) {
    // fit: the cats (an array, or a function returning one) whose whole heads this shot must keep on screen, clear of the edges,
    // the title chip and the caption. The shot keeps its direction; it stands back and slides only as far as that needs.
    this.authored = { pos: new THREE.Vector3(...pos), look: new THREE.Vector3(...look), pos2: pos2 && new THREE.Vector3(...pos2), look2: look2 && new THREE.Vector3(...look2), dur, rate, t: 0, p: new THREE.Vector3(), l: new THREE.Vector3(), fit, ceil, keepSolid, subjects };
    if (snap) this.snapNext = true;
  }
  clearShot() {
    this.authored = null;
  }
  _fitCats(a) {
    const c = typeof a.fit === 'function' ? a.fit() : a.fit === true ? [this.game.phoebus, this.game.pip] : a.fit;
    return c.filter((x) => x && x.root.visible);
  }
  _convoCats() {
    const g = this.game;
    return [g.phoebus, g.pip].filter((c) => c.root.visible && c.visibleScale > 0.5);
  }
  /** the safe area for faces, with room kept for a caption whether or not one is showing (a new line never lands on a face) */
  _area() {
    return this.frameArea ||= safeArea({ strict: false });
  }

  snap() {
    this.snapNext = true;
  }

  /** Change stage between beats. Without `ease` it cuts; with `ease` (seconds) the camera orbits/eases there as one move. */
  setStage(name, ease = 0) {
    if (name === this.stageName) return;
    const from = this.stage;
    this.stageName = name;
    this.stage = STAGES[name];
    if (ease > 0) {
      this.xf = { t: 0, dur: ease, from: { yaw: from.yaw, pitch: from.pitch, dist: this._dist || from.dist, ndc: this._ndc ?? -0.3 } };
    } else {
      this.xf = null;
      this.snap();
    }
  }

  converse(opts = {}) {
    this.convo = opts;
    this.mode = 'convo';
    this.shot = null;
  }

  release() {
    if (this.mode !== 'follow') this.easeIn = 0; // glide back to the play camera instead of cutting
    if (this.xf && this.xf.t === 0 && this.mode !== 'follow') {
      // start the stage change from where the conversation camera actually is, so the orbit has no jump at its start
      const P = this.game.player.pos;
      const dx = this.look.x - this.pos.x;
      const dy = this.look.y - this.pos.y;
      const dz = this.look.z - this.pos.z;
      this.xf.from.yaw = Math.atan2(dx, dz);
      this.xf.from.pitch = Math.atan2(-dy, Math.hypot(dx, dz));
      this.xf.from.dist = Math.hypot(this.pos.x - P.x, this.pos.y - 0.3, this.pos.z - P.z);
    }
    this.mode = 'follow';
    this.convo = null;
    this.authored = null;
  }

  _boxHit(box, a, b) {
    // segment a->b vs AABB (slab test); a start point inside the box counts as a hit
    _d.subVectors(b, a);
    const len = _d.length();
    if (len < 1e-6) return box.containsPoint(a);
    this.ray.origin.copy(a);
    this.ray.direction.copy(_d).divideScalar(len);
    const r = this.ray.intersectBox(box, this.hit);
    if (!r) return false;
    return a.distanceTo(this.hit) <= len || box.containsPoint(a);
  }

  /** is any occluder box in the way of segment cam->p (optionally ignoring a list of ids)? returns the occluder or null */
  blocker(camPos, p, ignore) {
    for (const o of this.occluders) {
      if (ignore && ignore.includes(o.id)) continue;
      for (const b of o.boxes) if (!b.containsPoint(p) && this._boxHit(b, camPos, p)) return o;
    }
    return null;
  }

  _blocked(p) {
    for (const o of this.occluders) if (!o.soft) for (const b of o.boxes) if (b.distanceToPoint(p) < 0.12) return true;
    return false;
  }

  /** points that must stay visible for a cat: head, chest, tail base (world) */
  catPoints(cat, out, k) {
    const d = cat.dims;
    const h = cat.heading;
    const fx = Math.sin(h);
    const fz = Math.cos(h);
    const gy = cat.groundY || 0;
    out[k].set(cat.pos.x + fx * d.bodyL * 0.88, gy + d.legLen + d.bodyH * 1.9, cat.pos.z + fz * d.bodyL * 0.88);
    out[k + 1].set(cat.pos.x, gy + d.legLen + d.bodyH * 0.9, cat.pos.z);
    out[k + 2].set(cat.pos.x - fx * d.bodyL * 0.9, gy + d.legLen + d.bodyH * 1.1, cat.pos.z - fz * d.bodyL * 0.9);
    out[k + 3].set(cat.pos.x + fx * d.bodyL * 0.3, gy + 0.12, cat.pos.z + fz * d.bodyL * 0.3); // the paws
  }

  /** fade whatever hides Phoebus, Pip or the destination (alpha-hashed so there is no sorting or popping) */
  updateOcclusion(dt, snap = false) {
    const g = this.game;
    // (a cat who is not in the scene, such as Phoebus in Autumn, steers nothing: the one who is stands in for both)
    const ca = g.phoebus.root.visible ? g.phoebus : g.pip;
    const cb = g.pip.root.visible ? g.pip : g.phoebus;
    this.catPoints(ca, this.pts, 0);
    this.catPoints(cb, this.pts, 4);
    let n = 8;
    if (this.dest) {
      this.pts[8].set(this.dest.x, 0.3, this.dest.z);
      n = 9;
    }
    if (this.mode === 'follow' && g.goal.pos) {
      this.pts[n].set(g.goal.pos.x, 0.3, g.goal.pos.z);
      n++;
    }
    // and the two flanks of each body (a corner of the shed can hide a cat's side while the line to its middle is clear)
    for (const c of [ca, cb]) {
      const d = c.dims;
      const h = c.heading;
      const sx = Math.cos(h) * d.bodyW * 1.1;
      const sz = -Math.sin(h) * d.bodyW * 1.1;
      const y = (c.groundY || 0) + d.legLen + d.bodyH * 1.0;
      this.pts[n++].set(c.pos.x + sx, y, c.pos.z + sz);
      this.pts[n++].set(c.pos.x - sx, y, c.pos.z - sz);
    }
    const play = this.mode === 'follow';
    for (const o of this.occluders) {
      let hide = false;
      // A paw reaching over a ledge can trip the flank ray. Keep the
      // featured prop solid for the lifetime of its authored shot.
      if (o.disabled || o.noFade || (this.authored?.keepSolid && this.authored.keepSolid === o.id)) {
        o.target = 1;
        o.fade = snap ? 1 : damp(o.fade, 1, 9, dt);
        for (const m of o.materials) {
          if (m.transparent) m.needsUpdate = true;
          m.transparent = false;
          m.depthWrite = true;
          m.opacity = 1;
        }
        continue;
      }
      // only the play camera may fade anything, and a box that contains the target point (a cat in a doorway) is not "in the way"
      if (play) {
        for (let i = 0; i < n && !hide; i++) {
          for (const b of o.boxes) if (!b.containsPoint(this.pts[i]) && this._boxHit(b, this.pos, this.pts[i])) { hide = true; break; }
        }
        // the camera sitting inside a box always hides it
        if (!hide) for (const b of o.boxes) if (b.containsPoint(this.pos)) hide = true;
      } else if (o.id !== 'house') {
        for (let i = 0; i < n && !hide; i++) {
          for (const b of o.boxes) if (!b.containsPoint(this.pts[i]) && this._boxHit(b, this.pos, this.pts[i])) { hide = true; break; }
        }
      }
      o.target = hide ? o.hideTo ?? 0.12 : 1; // (a many-layered thing, like a leafy crown, ghosts further so the layers do not add up to a wall)
      o.fade = snap ? o.target : damp(o.fade, o.target, 7, dt);
      for (const m of o.materials) {
        // real sorted transparency (no dither noise): solid when clear, ghosted without depth writes when it hides a cat
        const ghost = o.fade < 0.995;
        // flipping `transparent` changes the compiled shader (OPAQUE define), so it needs a refresh or the fade is ignored
        if (m.transparent !== ghost) m.needsUpdate = true;
        m.transparent = ghost;
        m.depthWrite = !ghost;
        m.opacity = o.fade;
      }
    }
  }

  /** the horizontal distance from M at which both cats' whole bodies (nose to tail tip) fit across the frame, seen from the current shot's side */
  _fitDist(M) {
    const g = this.game;
    const ang = this.shot ? this.shot.ang : 0;
    const rx = Math.cos(ang);
    const rz = -Math.sin(ang);
    let ext = 0.9;
    for (const c of [g.phoebus, g.pip]) {
      if (!c.root.visible || c.visibleScale < 0.5) continue;
      const d = c.dims;
      const hx = Math.sin(c.heading);
      const hz = Math.cos(c.heading);
      for (const k of [d.bodyL + d.headR * 1.9, -(d.bodyL + d.tailLen * 0.4)]) {
        const lat = (c.pos.x + hx * k - M.x) * rx + (c.pos.z + hz * k - M.z) * rz;
        ext = Math.max(ext, Math.abs(lat) + d.bodyW * 0.5);
      }
    }
    const cam = this.camera;
    const hv = Math.tan((cam.fov * Math.PI) / 360) * cam.aspect;
    return (ext * 1.14) / hv;
  }

  /** does `cat`'s body sit between the camera and point p? */
  _catHides(cam, cat, p) {
    const r = cat.dims.bodyW * 1.15;
    _d.subVectors(p, cam);
    const len = _d.length();
    _d.divideScalar(len);
    for (const k of [-0.5, 0, 0.5]) {
      const fx = Math.sin(cat.heading) * cat.dims.bodyL * k;
      const fz = Math.cos(cat.heading) * cat.dims.bodyL * k;
      _p.set(cat.pos.x + fx - cam.x, (cat.groundY || 0) + cat.dims.legLen + cat.dims.bodyH * 0.7 - cam.y, cat.pos.z + fz - cam.z);
      const t = _p.dot(_d);
      if (t < 0 || t > len - 0.2) continue;
      const dd = Math.sqrt(Math.max(_p.lengthSq() - t * t, 0));
      if (dd < r) return true;
    }
    // and its head (it is the part that sits highest and hides a face behind it)
    const dm = cat.dims;
    _p.set(
      cat.pos.x + Math.sin(cat.heading) * dm.bodyL * 0.88 - cam.x,
      (cat.groundY || 0) + dm.legLen + dm.bodyH * 1.9 - cam.y,
      cat.pos.z + Math.cos(cat.heading) * dm.bodyL * 0.88 - cam.z
    );
    const th = _p.dot(_d);
    if (th > 0 && th < len - 0.2 && Math.sqrt(Math.max(_p.lengthSq() - th * th, 0)) < dm.headR * 1.3) return true;
    return false;
  }

  /** choose the conversation camera side by testing both for occluders and bounds */
  _chooseShot(M, A, B, dist, height, hint) {
    const cands = [];
    const base = hint ? Math.atan2(hint.x, hint.z) : null;
    let px = -(B.z - A.z);
    let pz = B.x - A.x;
    const l = Math.hypot(px, pz);
    if (l < 0.3) {
      px = Math.cos(this.game.phoebus.heading);
      pz = -Math.sin(this.game.phoebus.heading);
    } else {
      px /= l;
      pz /= l;
    }
    const pa = Math.atan2(px, pz);
    // candidate camera bearings: the authored hint first, then the whole circle ordered by closeness to side-on
    const sorted = [];
    if (base !== null) sorted.push(base);
    const ring = [];
    for (let k = 0; k < 18; k++) {
      const off = (k / 18) * Math.PI * 2;
      const ang = pa + off;
      const sideOn = Math.abs(Math.cos(off)); // 1 = perfectly side-on (either side)
      const mid = Math.sin(ang) * (0 - M.x) + Math.cos(ang) * (-1 - M.z); // prefers the side facing the garden
      ring.push({ ang, score: -sideOn * 2 - mid * 0.03 });
    }
    ring.sort((a, b2) => a.score - b2.score);
    for (const r of ring) sorted.push(r.ang);
    for (const ang of sorted) cands.push(ang);
    const hp = this.pts;
    this.catPoints(this.game.phoebus, hp, 0);
    this.catPoints(this.game.pip, hp, 4);
    for (const ang of cands) {
      for (const dm of [1, 0.85, 0.7]) if (this._shotValid(M, ang, dm, dist, height)) return { ang, dm };
    }
    return { ang: cands[0], dm: 1 };
  }

  /** is a camera at bearing `ang` clear of scenery, inside the world, and not hidden behind either cat? */
  _shotValid(M, ang, dm, dist, height) {
    const hp = this.pts;
    _c.set(M.x + Math.sin(ang) * dist * dm, height * dm + 0.5, M.z + Math.cos(ang) * dist * dm);
    const W = this.stage.world || SHOT_WORLD;
    if (_c.x < W.x[0] || _c.x > W.x[1] || _c.z < W.z[0] || _c.z > W.z[1]) return false;
    for (const o of this.occluders) for (const b of o.boxes) if (b.distanceToPoint(_c) < 0.9) return false; // never right up against scenery
    if (this.blocker(_c, hp[0]) || this.blocker(_c, hp[4]) || this.blocker(_c, hp[1]) || this.blocker(_c, hp[5]) || this.blocker(_c, hp[3]) || this.blocker(_c, hp[7])) return false;
    // and neither cat may hide the other's face
    if (this._catHides(_c, this.game.pip, hp[0]) || this._catHides(_c, this.game.phoebus, hp[4])) return false;
    return true;
  }

  update(dt) {
    const g = this.game;
    this.frameArea = null;
    const cam = this.camera;
    const portrait = cam.aspect < 1;
    const P = g.player.pos;
    const st = this.stage;
    this._push = damp(this._push, this.push, 3, dt);
    let posRate = 6;
    let lookRate = 7;

    if (this.authored) {
      this.dragging = false;
      this.ret = null;
      this.pan.x = this.pan.z = this.panV.x = this.panV.z = 0;
      this.zoomE = 0;
      const a = this.authored;
      a.t += dt;
      const u0 = a.pos2 ? clamp(a.t / a.dur, 0, 1) : 0;
      const u = u0 * u0 * (3 - 2 * u0);
      a.p.copy(a.pos);
      a.l.copy(a.look);
      if (a.pos2) a.p.lerp(a.pos2, u);
      if (a.look2) a.l.lerp(a.look2, u);
      if (a.fit) fitShot(cam, a.p, a.l, this._fitCats(a), this._area(), { ceil: a.ceil && a.ceil(), subjects: a.subjects });
      var desiredPos = a.p;
      var desiredLook = a.l;
      posRate = a.rate;
      lookRate = a.rate * 1.2;
    } else if (this.mode === 'follow') {
      // translate-only tracking with a dead zone, leading slightly toward the destination
      const leadTo = this.dest || (!g.goal.deferred && g.goal.pos);
      this.focusT.set(P.x, g.player.supportY !== null ? g.player.supportY * 0.85 : 0, P.z);
      if (this.glanceFn) {
        this.glanceFn(this._g);
        this.glance = this._g;
      }
      this._gw = damp(this._gw, this.glance ? 1 : 0, 2.2, dt);
      if (this.glance && this._gw > 0.001) {
        this.focusT.x += (this.glance.x - this.focusT.x) * 0.42 * this._gw;
        this.focusT.z += (this.glance.z - this.focusT.z) * 0.42 * this._gw;
      }
      if (leadTo && st.lead > 0) {
        _p.set(leadTo.x - P.x, 0, leadTo.z - P.z);
        const l = _p.length();
        if (l > 0.01) {
          _p.multiplyScalar(Math.min(l * st.lead, st.leadMax ?? 1e9) / l);
          if (st.leadLat !== undefined) {
            // sideways lead is kept small so the cat stays in the middle third of the screen; the rest of the lead goes up/down it
            const rx = Math.cos(st.yaw);
            const rz = -Math.sin(st.yaw);
            const lat = _p.x * rx + _p.z * rz;
            const over = lat - clamp(lat, -st.leadLat, st.leadLat);
            _p.x -= over * rx;
            _p.z -= over * rz;
          }
          this.focusT.add(_p);
        }
      }
      const bx = st.bounds.x;
      const bz = st.bounds.z;
      this.focusT.x = clamp(this.focusT.x, bx[0], bx[1]);
      this.focusT.z = clamp(this.focusT.z, bz[0], bz[1]);
      if (this.snapNext) this.focus.copy(this.focusT);
      else {
        this.focus.y = damp(this.focus.y, this.focusT.y, 3.2, dt);
        _p.set(this.focusT.x - this.focus.x, 0, this.focusT.z - this.focus.z);
        const d = _p.length();
        if (d > st.deadZone) {
          _p.multiplyScalar((d - st.deadZone) / d);
          // At a full bound the walking lag plus the dead zone can
          // push the leading cat's nose past a portrait screen edge.
          const rate = 4.6 + 4*clamp((g.player.speed-2.8)/1.7,0,1);
          this.focus.x = damp(this.focus.x, this.focus.x + _p.x, rate, dt);
          this.focus.z = damp(this.focus.z, this.focus.z + _p.z, rate, dt);
        }
      }
      this._look(dt);
      // the view focus: the tracking focus plus the player's pan, kept inside the area
      const F = this._F;
      {
        const vb = this.viewBounds();
        F.set(clamp(this.focus.x + this.pan.x, vb.x0, vb.x1), this.focus.y, clamp(this.focus.z + this.pan.z, vb.z0, vb.z1));
      }
      const vf = (cam.fov * Math.PI) / 180;
      // while a dialogue sheet is up the cat sits higher in the frame, clear of it (a gentle shift, not a cut)
      this._sheet = damp(this._sheet || 0, g.ui.dialogue.visible && g.mode !== 'end' ? 1 : 0, 3, dt);
      let ndc = (portrait ? (st.ndcP ?? -0.34) : (st.ndcL ?? -0.18)) + (portrait ? 0.3 : 0.12) * this._sheet;
      let yaw = st.yaw;
      let pitch = st.pitch;
      let dist0 = st.dist * (portrait ? 1 : st.land) * this.sizeK;
      // Keep the authored yaw and the usual overview. Lower the eye
      // line for ordinary play, with a further push in on a spread.
      // Leave the doorway and directed story shots on their own marks.
      const roaming = this.canLook() && st.ovW && !this.glance ? 1 : 0;
      this.roam = this.snapNext ? roaming : damp(this.roam || 0,roaming,5,dt);
      const z = clamp(this.zoomE/CLOSE,0,1);
      const close = z*z*(3-2*z)*this.roam;
      const walk = this.roam*(1-Math.max(0,this.zoomE));
      pitch += (.51-pitch)*walk - .324*close;
      dist0 *= 1-.127*walk-.31*close;
      ndc += ((portrait ? -.29 : -.19)-ndc)*walk + (portrait ? .072 : -.043)*close;
      if (close > .001) {
        // Shorten the tracking lag at this magnification. When Pip
        // is alongside, share the frame without chasing a distant cat.
        const pal = g.player===g.pip ? g.phoebus : g.pip;
        const together = pal.root.visible && pal.area===g.player.area
          ? .42*clamp((3.5-pal.distTo(P.x,P.z))/1.5,0,1)*pal.visibleScale : 0;
        const x = P.x + together*(pal.pos.x-P.x) + this.pan.x;
        const z = P.z + together*(pal.pos.z-P.z) + this.pan.z;
        const b = this.viewBounds();
        F.x += (clamp(x,b.x0,b.x1)-F.x)*.72*close;
        F.z += (clamp(z,b.z0,b.z1)-F.z)*.72*close;
        // Protect the leading paw on very narrow screens.
        const span = Math.tan(vf/2)*cam.aspect;
        dist0 = Math.max(dist0,(1.29+g.player.dims.bodyL)/span*close);
      }
      // The two seats are to the right of the doorstep on a portrait screen.
      // Share the frame during the invitation and Pip's return. Give it back
      // smoothly as soon as the player moves, pans or pinches.
      const seat = g.goal.deferred?.seat;
      const show = seat && !this.dragging && !this.panned && !this.zoomT &&
        !g.input.order && !this.glance && this.mode === 'follow' && g.mode === 'play';
      const mix = this.seatMix = this.snapNext ? +!!show : damp(this.seatMix || 0, show ? 1 : 0, 4.6, dt);
      if (show) {
        this.seatX = (P.x + seat.x) * .5 + .34;
        this.seatZ = (P.z + seat.z) * .5;
        const width = Math.abs(P.x - seat.x) + 2.45;
        this.seatDist = Math.max(dist0, width / (2 * Math.tan(vf / 2) * cam.aspect));
      }
      if (mix > .001) {
        F.x += (this.seatX - F.x) * mix;
        F.z += (this.seatZ - F.z) * mix;
        dist0 += (this.seatDist - dist0) * mix;
        ndc += ((portrait ? -.65 : -.39) - ndc) * mix;
      }
      posRate = this.dragging ? 30 : 14;
      lookRate = this.dragging ? 30 : 14;
      const xf = this.xf;
      if (xf) {
        // one authored move between stages: orbit the focus, easing yaw/pitch/distance together
        xf.t += dt;
        const u0 = clamp(xf.t / xf.dur, 0, 1);
        const u = u0 * u0 * (3 - 2 * u0);
        let dy = (yaw - xf.from.yaw) % (Math.PI * 2);
        if (dy > Math.PI) dy -= Math.PI * 2;
        if (dy < -Math.PI) dy += Math.PI * 2; // the short way round
        yaw = xf.from.yaw + dy * u;
        pitch = xf.from.pitch + (st.pitch - xf.from.pitch) * u;
        dist0 = xf.from.dist + (dist0 - xf.from.dist) * u;
        ndc = xf.from.ndc + (ndc - xf.from.ndc) * u;
        posRate = 3.2 + 10.8 * u * u;
        lookRate = 4 + 10 * u * u;
        if (u0 >= 1) this.xf = null;
      }
      // zoom: raise and pull back toward the overview (same yaw, steeper pitch, the focus nearer the middle of the screen)
      if (this.zoomE > 0.0005) {
        const e = this.zoomE * this.zoomE * (3 - 2 * this.zoomE);
        const pOv = 1.38;
        dist0 += (this._ovDist(pOv) - dist0) * e;
        pitch += (pOv - pitch) * e;
        ndc += (-0.06 - ndc) * e;
      }
      // after a conversation the camera glides back rather than cutting (never faster than this, whatever else is easing)
      if (this.easeIn !== undefined && this.easeIn < 1) {
        this.easeIn = Math.min(1, this.easeIn + dt / 1.3);
        const k = this.easeIn * this.easeIn;
        posRate = Math.min(posRate, 3 + 11 * k);
        lookRate = Math.min(lookRate, 4 + 10 * k);
      }
      const delta = Math.atan(-ndc * Math.tan(vf / 2));
      let pr = pitch + delta; // pitch of the ray to the focus point
      const fx = Math.sin(yaw);
      const fz = Math.cos(yaw);
      const dist = dist0 * (1 - 0.32 * this._push);
      if (close>.001) {
        // A landscape screen has a narrower vertical field. Stay
        // above the washing line and low props even at full zoom.
        const safe = Math.asin(clamp((1.85-F.y)/dist,0,.98));
        pitch += Math.max(0,safe-pr);
        pr = Math.max(pr,safe);
      }
      // the camera never goes behind the house or past the fence line: when the room behind the cat runs out, keep the
      // yaw and distance, and rise / steepen instead (smoothly, because the reach limit varies continuously with position)
      {
        const box = st.box || CAM_BOX;
        const bx = box.x;
        const bz = box.z;
        let L = 1e9;
        const dx = -fx;
        const dz = -fz;
        if (dx > 1e-4) L = Math.min(L, (bx[1] - F.x) / dx);
        else if (dx < -1e-4) L = Math.min(L, (bx[0] - F.x) / dx);
        if (dz > 1e-4) L = Math.min(L, (bz[1] - F.z) / dz);
        else if (dz < -1e-4) L = Math.min(L, (bz[0] - F.z) / dz);
        L = Math.max(L, 0);
        const reach = Math.cos(pr) * dist;
        if (reach > L) {
          const pr2 = Math.min(1.5, Math.acos(clamp(L / dist, 0, 1)));
          // seen steeply the cat's far end drops out of frame, so let it sit a little higher on the screen as it steepens
          const k = clamp((pr2 - pr) / 0.5, 0, 1);
          ndc *= 1 - 0.5 * k;
          const d2 = Math.atan(-ndc * Math.tan(vf / 2));
          pitch = pr2 - d2;
          pr = pr2;
        }
        // and never inside a solid volume (tree crown, water butt, ...): try nearby pitches, steeper first, then flatter
        const at = (q) => _q.set(F.x - Math.cos(q) * fx * dist, Math.sin(q) * dist + F.y, F.z - Math.cos(q) * fz * dist);
        if (this._blocked(at(pr))) {
          for (let k = 1; k <= 40; k++) {
            let done = false;
            for (const sgn of [1, -1]) {
              const q = pr + sgn * k * 0.03;
              if (q > 1.5 || q < 0.5 || Math.cos(q) * dist > L + 1e-6 || Math.sin(q)*dist+F.y<1.8) continue;
              if (!this._blocked(at(q))) {
                pitch += q - pr;
                pr = q;
                done = true;
                break;
              }
            }
            if (done) break;
          }
        }
      }
      this._dist = dist0;
      this._ndc = ndc;
      _c.set(F.x - Math.cos(pr) * fx * dist, Math.sin(pr) * dist + F.y, F.z - Math.cos(pr) * fz * dist);
      this._la.set(_c.x + Math.cos(pitch) * fx, _c.y - Math.sin(pitch), _c.z + Math.cos(pitch) * fz);
      var desiredPos = _c;
      var desiredLook = this._la;
    } else {
      this.dragging = false;
      this.ret = null;
      this.pan.x = this.pan.z = this.panV.x = this.panV.z = 0;
      this.zoomE = 0;
      const A = g.phoebus.pos;
      const B = g.pip.pos;
      const M = this._M.set((A.x + B.x) / 2, 0.45, (A.z + B.z) / 2);
      const sep = Math.hypot(A.x - B.x, A.z - B.z);
      let dist = clamp(1.68 + sep * 1.02, 2.55, 6.0) + this.drift * 6.5;
      // Summer's cats are bigger (and Pip's tail and Phoebus's whole length can span the frame): stand back until both are whole in the picture
      if (g.chapterDef.id !== 'spring') {
        this._fit = damp(this._fit || 0, this._fitDist(M), 4, dt);
        dist = Math.max(dist, this._fit);
      }
      const height = dist * 0.33 + 0.28 + this.drift * 4.5;
      // re-test the current side a few times a second and only move to another side if something now hides a face
      this.shotT = (this.shotT ?? 0) - dt;
      if (this.drift === 0 && (!this.shot || this.shotT <= 0)) {
        this.shotT = 0.25;
        this.catPoints(g.phoebus, this.pts, 0);
        this.catPoints(g.pip, this.pts, 4);
        if (!this.shot || !this._shotValid(M, this.shot.ang, this.shot.dm, dist, height)) {
          this.shot = this._chooseShot(M, A, B, dist, height, this.convo && this.convo.dir);
        }
      }
      const shot = this.shot || { ang: 0, dm: 1 };
      _c.set(M.x + Math.sin(shot.ang) * dist * shot.dm, height * shot.dm + 0.5, M.z + Math.cos(shot.ang) * dist * shot.dm);
      _f.copy(M).sub(_c);
      const D = _f.length();
      _f.normalize();
      _u.copy(UP).addScaledVector(_f, -UP.dot(_f)).normalize();
      const ndc = portrait ? 0.26 : 0.16;
      const shift = ndc * Math.tan((cam.fov * Math.PI) / 360) * D;
      this._la.copy(M).addScaledVector(_u, -shift);
      desiredPos = _c;
      desiredLook = this._la;
      posRate = this.drift > 0 ? 0.8 : 2.8;
      lookRate = 4;
      // (a conversation keeps both whole faces on screen too: it stands back along its own line if a screen needs it)
      fitShot(cam, desiredPos, desiredLook, this._convoCats(), this._area());
    }

    if (this.snapNext) {
      this.pos.copy(desiredPos);
      this.look.copy(desiredLook);
      this.snapNext = false;
    } else {
      this.pos.x = damp(this.pos.x, desiredPos.x, posRate, dt);
      this.pos.y = damp(this.pos.y, desiredPos.y, posRate, dt);
      this.pos.z = damp(this.pos.z, desiredPos.z, posRate, dt);
      this.look.x = damp(this.look.x, desiredLook.x, lookRate, dt);
      this.look.y = damp(this.look.y, desiredLook.y, lookRate, dt);
      this.look.z = damp(this.look.z, desiredLook.z, lookRate, dt);
    }
    if (this.mode === 'follow' && !this.authored) {
      const box = st.box || CAM_BOX;
      // (the camera slides along the fence/house line as one rigid move: the view never turns)
      const cx = clamp(this.pos.x, box.x[0], box.x[1]) - this.pos.x;
      const cz = clamp(this.pos.z, box.z[0], box.z[1]) - this.pos.z;
      this.pos.x += cx;
      this.pos.z += cz;
      this.look.x += cx;
      this.look.z += cz;
    }
    // (and on the frame itself, not only where it is heading: a face never leaves the picture while the camera settles)
    if (this.authored && this.authored.fit) fitShot(cam, this.pos, this.look, this._fitCats(this.authored), this._area(), { pad: 2, ceil: this.authored.ceil && this.authored.ceil(), subjects: this.authored.subjects });
    else if (!this.authored && this.mode === 'convo') fitShot(cam, this.pos, this.look, this._convoCats(), this._area(), { pad: 2 });
    cam.position.copy(this.pos);
    cam.lookAt(this.look);
    cam.updateMatrixWorld();
    this.updateOcclusion(dt);
  }
}
