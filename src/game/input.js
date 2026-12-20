import * as THREE from 'three';
import { angDiff } from '../util/geo.js';
import { snd } from './sound.js';

const WALK = 2.8;
const TROT = 4.7;

/**
 * Point-and-click. One tap = one destination (or hotspot). Phoebus finds his own way (nav grid + A*).
 * No dragging, no steering keys. A second tap retargets immediately; a double-tap or a far tap trots.
 */
export class Input {
  constructor(game, canvas) {
    this.game = game;
    this.canvas = canvas;
    this.order = null;
    this.ray = new THREE.Raycaster();
    this.ndc = new THREE.Vector2();
    this.plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.hit = new THREE.Vector3();
    this._want = { x: 0, z: 0, speed: 0, tol: 0.09, arrive: 4.1, turnRate: 8 };
    this.lastTap = { t: -1e9, x: 0, y: 0 };
    this.onHotspot = null; // (hotspot) => void, set by the chapter
    this.override = null; // (groundPoint|null, px, py) => void: while the game mode is 'weave', every tap goes here

    canvas.style.touchAction = 'none';
    this.ptrs = new Map(); // pointer id -> {x, y}: the fingers (or the mouse) that are down on the view
    this.gest = null; // the current gesture: {kind: 'press' | 'pet' | 'pan' | 'pinch' | 'dead', ...}
    this.samples = []; // recent pan samples {t, x, z} (world ground point of the drag) for the release velocity
    this._g0 = new THREE.Vector3();
    canvas.addEventListener('pointerdown', (e) => this._down(e));
    window.addEventListener('pointermove', (e) => this._move(e));
    window.addEventListener('pointerup', (e) => this._up(e, false));
    window.addEventListener('pointercancel', (e) => this._up(e, true));
    window.addEventListener('blur', () => this._cancel());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this._cancel(); });
    canvas.addEventListener(
      'wheel',
      (e) => {
        const cam = game.cam;
        if (!cam.canLook()) return;
        e.preventDefault();
        const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
        cam.setZoom(cam.zoomT + dy * 0.0011);
      },
      { passive: false }
    );
    canvas.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse' || this.gest) return;
      const [px, py] = this._local(e);
      game.hotspots.hover(px, py, canvas);
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  _local(e) {
    const r = this.canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top, r];
  }

  _ground(px, py, r = this.canvas.getBoundingClientRect()) {
    this.ndc.set((px / r.width) * 2 - 1, -((py / r.height) * 2 - 1));
    this.ray.setFromCamera(this.ndc, this.game.camera);
    return this.ray.ray.intersectPlane(this.plane, this.hit) ? this.hit : null;
  }

  _down(e) {
    if (e.button !== undefined && e.button > 0) return;
    const g = this.game;
    if ((g.mode === 'weave' || g.mode === 'tap') && this.override) {
      // the Weave mini-game takes every tap (a tap anywhere sends Phoebus in for a pass)
      e.preventDefault();
      const [wx, wy] = this._local(e);
      snd.sfx('tap', { volume: 0.5 });
      this.override(this._ground(wx, wy), wx, wy);
      return;
    }
    if (g.mode === 'tree') {
      // the tree beat: the only thing to tap is the next branch (a generous target); anything else just gets a tap sound
      e.preventDefault();
      const [tx, ty] = this._local(e);
      snd.sfx('tap', { volume: 0.5 });
      g.hotspots.pressNear(tx, ty);
      const th = g.hotspots.pick(tx, ty);
      if (th && th.def.tapOnly && g.onTreeTap) g.onTreeTap(th);
      return;
    }
    if (g.mode !== 'play') return;
    e.preventDefault();
    const [px, py] = this._local(e);
    if (!g.cam.canLook()) return this._tap(px, py); // (a scripted camera: taps behave as they always did)
    this.ptrs.set(e.pointerId, { x: px, y: py });
    if (this.ptrs.size === 1) {
      g.hotspots.pressNear(px, py);
      this.gest = { kind: 'press', id: e.pointerId, sx: px, sy: py, lx: px, ly: py, t0: performance.now(), mouse: e.pointerType === 'mouse' };
      this.gest.cat = g.pet.pick(px, py);
      this.gest.since = g.time;
      g.cam.touch();
    } else if (this.ptrs.size === 2) {
      const [a, b] = [...this.ptrs.values()];
      this._endPan(false);
      g.pet.end(true);
      g.verbs.closeRing();
      g.cam.holdView(true);
      this.gest = { kind: 'pinch', d0: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)), z0: g.cam.zoomT };
    } else if (this.gest) {
      g.cam.holdView(false);
      this.gest.kind = 'dead';
    }
  }

  /** a tap: one destination or hotspot (the whole of the old pointer-down behaviour) */
  _tap(px, py) {
    const g = this.game;
    // (she is asleep against him: the first tap only makes him look; see tender.js)
    if (g.tender && g.tender.tapGate()) return;
    g.hotspots.pressNear(px, py);
    const now = performance.now();
    const dbl = now - this.lastTap.t < 380 && Math.hypot(px - this.lastTap.x, py - this.lastTap.y) < 46;
    this.lastTap = { t: now, x: px, y: py };
    // (no sound for an ordinary tap: the walk, the ring or the cat answer it)
    g.verbs.closeRing();
    // (a chapter can take a tap first: Autumn's Weave, where a tap on the legs is the Weave)
    if (g.tapHook && g.tapHook(px, py)) return;
    const h = g.hotspots.pick(px, py);
    if (h) {
      const k = h.def.kind;
      if (k === 'goal') return this.orderHotspot(h, dbl); // the glowing paw: one tap, no ring
      if (k === 'self') return g.verbs.tapSelf(px, py);
      if (k === 'tail') return g.verbs.tapTail();
      if (h.def.portal) return this.orderHotspot(h, false, 'portal'); // a way through (the hole in the fence): one tap, no ring
      return g.verbs.openRing(h, px, py);
    }
    const p = this._ground(px, py);
    if (p) this.orderGround(p.x, p.z, dbl);
  }

  _groundAt(px, py, out, rect) {
    const p = this._ground(px, py, rect);
    if (!p) return null;
    return out.copy(p);
  }

  // The original tap fires on release. Commit only on a deliberate
  // stroke on fur, or a quiet hold. A second finger always wins.
  _stroke(gs, x, y) {
    const g = this.game;
    if (!g.pet.begin(gs.cat, gs.sx, gs.sy)) return false;
    gs.kind = 'pet';
    g.cam.holdView(true);
    g.pet.move(x, y);
    return true;
  }

  updateHold() {
    const gs = this.gest;
    if (!gs) return;
    if (!this.game.cam.canLook() || this.game.ui.book.isOpen) return this._cancel();
    if (gs.kind === 'press' && gs.cat && this.game.time - gs.since >= 0.29) {
      const pt = this.ptrs.get(gs.id);
      if (pt && !this._stroke(gs, pt.x, pt.y)) gs.cat = null;
    }
  }

  _move(e) {
    const g = this.game;
    const gs = this.gest;
    const pt = this.ptrs.get(e.pointerId);
    if (!gs || !pt) return;
    if (g.mode !== 'play' || !g.cam.canLook()) return this._cancel();
    const [px, py, rect] = this._local(e);
    pt.x = px;
    pt.y = py;
    if (gs.kind === 'press' && e.pointerId === gs.id) {
      const held = performance.now() - gs.t0;
      const thr = held < 350 ? 10 : 16; // a finger that rests jitters a little more than one that is on its way
      const dist = Math.hypot(px - gs.sx, py - gs.sy);
      if (gs.cat && dist >= 5 && g.pet.pick(px, py) === gs.cat && this._stroke(gs, px, py)) return;
      if (dist <= thr) return;
      gs.kind = 'pan';
      g.verbs.closeRing();
      g.cam.holdView(true);
      g.cam.dragged++;
      this.samples.length = 0;
      gs.lx = gs.sx;
      gs.ly = gs.sy;
    }
    if (gs.kind === 'pet' && e.pointerId === gs.id) {
      g.pet.move(px, py);
    } else if (gs.kind === 'pan' && e.pointerId === gs.id) {
      // the ground point under the finger before and after this move, on the same camera: the view moves by the difference
      const a = this._groundAt(gs.lx, gs.ly, this._g0, rect);
      const b = this._ground(px, py, rect);
      gs.lx = px;
      gs.ly = py;
      if (!a || !b) return;
      const dx = a.x - b.x;
      const dz = a.z - b.z;
      if (Math.hypot(dx, dz) > 8) return;
      g.cam.dragBy(dx, dz);
      const t = performance.now() / 1000;
      this.samples.push({ t, dx, dz });
      while (this.samples.length > 8 || (this.samples.length > 2 && t - this.samples[0].t > 0.12)) this.samples.shift();
    } else if (gs.kind === 'pinch') {
      const [a, b] = [...this.ptrs.values()];
      const d = Math.max(20, Math.hypot(a.x - b.x, a.y - b.y));
      g.cam.setZoom(gs.z0 - Math.log(d / gs.d0) / Math.log(2.4)); // fingers apart: in; together: out
      g.cam.dragged++;
    }
  }

  _endPan(inertia) {
    const gs = this.gest;
    const cam = this.game.cam;
    if (!gs || gs.kind !== 'pan') return;
    let vx = 0;
    let vz = 0;
    const n = this.samples.length;
    if (inertia && n >= 2) {
      const now = performance.now() / 1000;
      const dur = this.samples[n - 1].t - this.samples[0].t;
      // (only a drag that was still moving when the finger lifted, measured over at least a few frames, throws the view)
      if (dur >= 0.03 && now - this.samples[n - 1].t < 0.09) {
        let sx = 0;
        let sz = 0;
        for (let i = 1; i < n; i++) {
          sx += this.samples[i].dx;
          sz += this.samples[i].dz;
        }
        vx = sx / dur;
        vz = sz / dur;
      }
    }
    cam.holdView(false, vx, vz);
  }

  _cancel() {
    this.game.pet?.end(true);
    this._endPan(false);
    this.game.cam.holdView(false);
    this.ptrs.clear();
    this.gest = null;
  }

  _up(e, cancelled) {
    const gs = this.gest;
    if (!this.ptrs.has(e.pointerId)) return;
    const g = this.game;
    this.ptrs.delete(e.pointerId);
    if (!gs) return;
    if (gs.kind === 'press' && e.pointerId === gs.id) {
      this.gest = null;
      g.cam.holdView(false);
      if (!cancelled && g.mode === 'play') this._tap(gs.sx, gs.sy);
    } else if (gs.kind === 'pet' && e.pointerId === gs.id) {
      g.pet.end(cancelled);
      g.cam.holdView(false);
      this.gest = null;
    } else if (gs.kind === 'pan' && e.pointerId === gs.id) {
      this._endPan(!cancelled);
      this.gest = this.ptrs.size ? { kind: 'dead' } : null;
    } else if (gs.kind === 'pinch') {
      g.cam.holdView(false);
      this.gest = this.ptrs.size ? { kind: 'dead' } : null;
    } else if (!this.ptrs.size) this.gest = null;
  }

  /** go to (x,z) (snapped to the nearest reachable point); the marker shows the snapped spot */
  orderGround(x, z, trot = false) {
    const g = this.game;
    const nav = g.player.nav;
    const s = nav.nearestReachable(x, z, { x: 0, z: 0 });
    this._set({ x: s.x, z: s.z, trot, face: null, hotspot: null }, true);
  }

  orderHotspot(h, trot = false, verb = null) {
    const g = this.game;
    const s = g.hotspots.standFor(h);
    const goal = h.def.kind === 'goal';
    // the hotspot is copied: its pooled entry changes under us every frame
    const hc = goal ? null : { x: h.x, y: h.y, z: h.z, r: h.r, id: h.id, label: h.label, def: h.def, key: h.key };
    this._set({ x: s.x, z: s.z, trot, face: goal ? null : { x: h.x, z: h.z }, hotspot: hc, verb, showMarker: true }, true);
  }

  _set(o, marker) {
    const g = this.game;
    const P = g.player.pos;
    const far = Math.hypot(o.x - P.x, o.z - P.z) > 5.5;
    o.trot = o.trot || far;
    o.state = 'walk';
    o.t = 0;
    this.order = o;
    // A deliberate retap, even a few cm away, supersedes the old route.
    // The navigation cache's 35 cm tolerance is for moving follow targets.
    g.player.pathPts = null;
    g.player._near = 0;
    g.player.faceTarget = null;
    if (g.cam.panned > .01) g.cam.glideBack();
    if (marker) g.destMarker.set(o.x, o.z);
    g.cam.dest = { x: o.x, z: o.z };
  }

  clear() {
    this.order = null;
    this.game.destMarker.clear();
    this.game.cam.dest = null;
  }

  /** controller for Phoebus */
  controller(dt) {
    const g = this.game;
    const o = this.order;
    if (!o || g.mode !== 'play') return null;
    if (o.hold) return null; // (a pause inside the walk: he is looking back for her; the order resumes, or a new tap replaces it)
    const P = g.player;
    o.t += dt;
    if (o.state === 'walk') {
      // A ground tap is complete once the remaining glide (speed / deceleration)
      // fits inside the target. Wait for a full stop before starting a scene.
      const coasting = !o.face && P.remaining < this._want.tol && P.fwd / P.decel < this._want.tol;
      if (o.started && (coasting || (P.arrived && P.remaining < 0.2))) {
        o.state = 'turn';
        o.tt = 0;
        if (o.face) P.faceToward(o.face.x, o.face.z);
        g.destMarker.arrive();
      } else {
        o.started = true;
        const w = this._want;
        w.x = o.x;
        w.z = o.z;
        w.speed = o.trot ? TROT : WALK;
        return w;
      }
    }
    if (o.state === 'turn') {
      o.tt += dt;
      const done = !o.face || Math.abs(angDiff(P.heading, P.faceTarget)) < 0.15 || o.tt > 1.4;
      if (done) {
        const h = o.hotspot;
        const verb = o.verb;
        this.order = null;
        g.cam.dest = null;
        if (h && this.onHotspot) this.onHotspot(h, verb);
      }
    }
    return null;
  }

  /** debug/test hook: tap at world coords as a real pointer event at the projected screen position */
  tapWorld(x, z, y = 0.3) {
    const g = this.game;
    g.camera.updateMatrixWorld();
    const v = new THREE.Vector3(x, y, z).project(g.camera);
    // off-screen or behind the camera: do nothing
    if (!(v.z > -1 && v.z < 1) || Math.abs(v.x) > 1 || Math.abs(v.y) > 1) return null;
    const r = this.canvas.getBoundingClientRect();
    const cx = r.left + (v.x * 0.5 + 0.5) * r.width;
    const cy = r.top + (-v.y * 0.5 + 0.5) * r.height;
    this.canvas.dispatchEvent(new PointerEvent('pointerdown', { clientX: cx, clientY: cy, pointerId: 1, pointerType: 'touch', button: 0, bubbles: true }));
    this.canvas.dispatchEvent(new PointerEvent('pointerup', { clientX: cx, clientY: cy, pointerId: 1, pointerType: 'touch', button: 0, bubbles: true }));
    return { x: cx, y: cy };
  }
}
