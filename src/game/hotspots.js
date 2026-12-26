import * as THREE from 'three';
import { LAYOUT as L } from '../world/layout.js';
import { clamp } from '../util/geo.js';
import { summerHotspots } from './hotspotsSummer.js';
import { autumnHotspots } from './hotspotsAutumn.js';
import { winterHotspots } from './hotspotsWinter.js';

const MIN_R_PX = 26; // 52px across: comfortably above the 44px minimum

const inwardOf = (x, z) => (Math.abs(x) > 6 ? [-Math.sign(x), 0] : z > 10.5 ? [0, -1] : [0, 1]);

/**
 * Tappable things. Static ones are listed here; birds and Pip are dynamic. Each has an id (examine key), a label,
 * one or more marker points, a world bounding radius, a stand distance, and optionally a side Phoebus must stand on.
 */
const STATIC = [
  { id: 'sprinkler', label: 'Sprinkler', pts: [[0.5, 0.45, 1.5]], r: 0.5, standR: 1.45 },
  { id: 'waterButt', label: 'Water butt', pts: [[5.5, 1.4, -6.8]], r: 1.0, standR: 1.9 },
  { id: 'daffodils', label: 'Daffodils', pts: [[-6.4, 0.5, -2.6], [-6.4, 0.5, 0.8], [-6.4, 0.5, 4.2], [-6.4, 0.5, 6.4]], r: 0.8, standR: 1.1, side: [1, 0] },
  { id: 'pearTree', label: 'Pear tree', pts: [[5.6, 1.6, 7.2]], r: 1.4, standR: 2.0 },
  { id: 'shed', label: 'Shed', pts: [[-3.0, 1.5, 10.0]], r: 1.2, standR: 1.5, side: [1, 0] },
  { id: 'bench', label: 'Bench', pts: [[-6.0, 0.9, -8.0]], r: 0.9, standR: 1.15, side: [1, 0] },
  { id: 'pots', label: 'Flowers', pts: [[2.35, 0.9, -11.2], [-2.25, 0.9, -11.2]], r: 0.55, standR: 1.0, side: [0, 1] },
  { id: 'catFlap', label: 'Cat flap', pts: [[0, 0.4, -11.88]], r: 0.5, standR: 1.0, side: [0, 1], needsPip: true },
  { id: 'window', label: 'Window', pts: [[4.6, 2.4, -11.9], [-4.6, 2.4, -11.9]], r: 1.0, standR: 1.4, side: [0, 1] },
  { id: 'fence', label: 'Fence', pts: [[-6.95, 1.1, -6.1], [6.95, 1.1, -2.2], [0.5, 1.1, 11.95], [6.95, 1.1, 4.5]], r: 0.8, standR: 1.1, inward: true },
  // ---- things for the verbs ----
  { id: 'doorstep', label: 'Doorstep', pts: [[-1.15, 0.22, -11.0]], r: 0.5, standR: 1.5, side: [0, 1] },
  { id: 'box', label: 'Cardboard box', pts: [[L.box.x, 0.4, L.box.z]], r: 0.62, standR: 1.2, side: [0, 1] },
  { id: 'boots', label: 'Garden boots', pts: [[L.boots[0].x, 0.45, L.boots[0].z], [L.boots[1].x, 0.45, L.boots[1].z]], r: 0.5, standR: 1.2, side: [0, 1] },
  { id: 'hose', label: 'Hose', hose: true, r: 0.5, standR: 0, kind: 'ground', enabled: (g) => g.sprinkler.on || g.sprinkler.level > 0.05 },
  { id: 'wateringCan', label: 'Watering can', pts: [[L.can.x, 0.3, L.can.z]], r: 0.5, standR: 1.2, side: [-1, 0] },
  { id: 'gnome', label: 'Gnome', pts: [[L.gnome.x, 0.4, L.gnome.z]], r: 0.55, standR: 1.2, side: [1, 0] },
  { id: 'washingLine', label: 'Washing line', pts: [[3.8, 1.1, L.line.z], [4.8, 1.3, L.line.z], [5.5, 1.1, L.line.z]], r: 0.6, standR: 1.3, side: [0, -1] },
  { id: 'sock', label: 'Sock', dyn: (g, out) => (g.props.sock.active && !g.props.sock.carried ? out.push(g.props.sock.x, 0.1, g.props.sock.z) : 0), r: 0.45, standR: 1.1 },
  { id: 'bucket', label: 'Bucket', pts: [[L.bucket.x, 0.3, L.bucket.z]], r: 0.55, standR: 1.3 },
  { id: 'molehill', label: 'Molehill', pts: [[L.mole.x, 0.2, L.mole.z]], r: 0.6, standR: 1.1 },
  { id: 'sunPatch', label: 'Patch of sun', pts: [[L.sunPatch.x, 0.05, L.sunPatch.z]], r: 0.8, standR: 0.0, kind: 'ground' },
  { id: 'ball', label: 'Ball', dyn: (g, out) => (g.props.ball.active ? out.push(g.props.ball.x, 0.2, g.props.ball.z) : 0), r: 0.4, standR: 1.1 },
  { id: 'wheelbarrow', label: 'Wheelbarrow', pts: [[L.barrow.x, 0.45, L.barrow.z]], r: 0.8, standR: 1.6, side: [-1, 0] },
  { id: 'snail', label: 'Snail', pts: [[L.snail.x, 0.55, L.snail.z]], r: 0.3, standR: 1.1, side: [0, 1] },
  { id: 'fenceGap', label: 'Gap under the fence', pts: [[-6.9, 0.25, L.fenceGap.z]], r: 0.5, standR: 1.0, inward: true },
  { id: 'knothole', label: 'Knothole', pts: [[L.knothole.x, L.knothole.y, 11.9]], r: 0.4, standR: 1.0, inward: true },
  { id: 'lump', label: 'Lump of soil', pts: [[L.lump.x, 0.3, L.lump.z]], r: 0.45, standR: 1.3, side: [1, 0], enabled: (g) => !g.props.lump.gone },
  { id: 'steppingStone', label: 'Stepping stone', pts: [[L.stone3.x, 0.08, L.stone3.z]], r: 0.4, standR: 0.0, kind: 'ground' },
  { id: 'shedStep', label: 'Shed step', pts: [[L.shedStep.x, 0.3, L.shedStep.z]], r: 0.45, standR: 1.3, side: [1, 0] },
  { id: 'flagstone', label: 'Warm flagstone', pts: [[-0.75, 0.1, 10.9]], r: 0.55, standR: 0.0, kind: 'ground' },
  { id: 'trough', label: 'Trough', pts: [[3.7, 0.4, -6.3]], r: 0.55, standR: 1.3, side: [-1, 0] },
];

export class Hotspots {
  constructor(game, overlayParent) {
    this.game = game;
    this.camera = game.camera;
    this.v = new THREE.Vector3();
    this.items = [];
    this.live = []; // rebuilt every frame (from pooled entries): current tappable points
    this.revealed = new Set();
    this.pool = [];
    this.root = document.createElement('div');
    this.root.className = 'hs-layer';
    overlayParent.appendChild(this.root);
    this.label = document.createElement('div');
    this.label.className = 'hs-label';
    overlayParent.appendChild(this.label);
    this.nearKey = null;
    this.nearT = 0;
    this.entries = new Map(); // def (object) -> [entry]
    this.setChapter('spring');
    this.width = 1;
    this.height = 1;
    this._stand = { x: 0, z: 0, fx: 0, fz: 0 };
    this._tmp = [];
    this._pipE = this._entry('pip', { id: 'pip', label: 'Pip', standR: 1.15, kind: 'pip' }, 'pip', 'Pip');
    this._selfE = this._entry('self', { id: 'phoebus', label: 'Phoebus', standR: 0, kind: 'self' }, 'phoebus', 'Phoebus');
    this._tailE = this._entry('tail', { id: 'phoebus', label: 'Tail', standR: 0, kind: 'tail' }, 'phoebus', 'Tail');
    this._goalE = this._entry('goal', { id: 'goal', label: 'Go here', standR: 0, kind: 'goal' }, 'goal', 'Go here');
    this._birdE = new Map();
    this._sp = [];
    this.toReveal = [];
    this.headPoint = new THREE.Vector3();
    this.faces = [{}, {}];
  }

  /** the tappable things of a chapter (Spring's list, or Summer's, which depends on the world built for it) */
  setChapter(id) {
    this.items = [];
    this.entries = new Map();
    this.revealed.clear();
    const list = id === 'summer' ? summerHotspots(this.game) : id === 'autumn' ? autumnHotspots(this.game) : id === 'winter' ? winterHotspots(this.game) : STATIC;
    list.forEach((d, k) => {
      d.uid = d.id + (d.area ? '@' + d.area : '') + (d.portal ? '>' + d.portal : '');
      this.items.push(d);
      const n = d.pts ? d.pts.length : d.hose ? 3 : 1;
      const arr = [];
      for (let i = 0; i < n; i++) arr.push(this._entry(d.uid + i, d, d.id, d.label));
      this.entries.set(d, arr);
    });
  }

  _entry(key, def, id, label) {
    return { key, def, x: 0, y: 0, z: 0, r: 0.5, id, label };
  }

  resize(w, h) {
    this.width = w;
    this.height = h;
  }

  _enabled(d) {
    const g = this.game;
    if (d.needsPip && !g.pipAI.enabled) return false;
    if ((d.area || 'garden') !== (g.area || 'garden')) return false;
    if (d.enabled && !d.enabled(g)) return false;
    if (g.hotspotFilter && !g.hotspotFilter(d)) return false; // (a chapter can narrow what is tappable for a stretch: Autumn's opening, as Phoebus)
    return true;
  }

  /** the current list of tappable points with world position, bounding radius, and owner (entries are pooled: no per-frame allocation) */
  collect() {
    const g = this.game;
    const out = this.live;
    out.length = 0;
    if (g.mode !== 'play') return out;
    for (const d of this.items) {
      if (!this._enabled(d)) continue;
      const arr = this.entries.get(d);
      if (d.pts) {
        for (let i = 0; i < d.pts.length; i++) {
          const e = arr[i];
          const p = d.pts[i];
          e.x = p[0];
          e.y = p[1];
          e.z = p[2];
          e.r = d.r;
          out.push(e);
        }
      } else if (d.hose) {
        const hs = g.props.hose;
        for (let i = 0; i < 3; i++) {
          const q = hs.samples[[44, 70, 96][i]];
          const e = arr[i];
          e.x = q.x;
          e.y = 0.1;
          e.z = q.z;
          e.r = d.r;
          out.push(e);
        }
      } else if (d.dyn) {
        const tmp = this._tmp;
        tmp.length = 0;
        d.dyn(g, tmp);
        if (tmp.length) {
          const e = arr[0];
          e.x = tmp[0];
          e.y = tmp[1];
          e.z = tmp[2];
          e.r = d.r;
          out.push(e);
        }
      }
    }
    // Pip: only a hotspot once she is following
    if (g.pipAI.enabled) {
      const p = g.pip.pos;
      const e = this._pipE;
      e.x = p.x;
      e.y = 0.5;
      e.z = p.z;
      e.r = 0.5;
      out.push(e);
    }
    // Phoebus himself and his tail (no ring: he just talks); in Autumn the player is Pip, and it is her
    {
      const P = g.player;
      let e = this._selfE;
      const who = P === g.pip ? 'pip' : 'phoebus';
      if (e.id !== who) {
        e.id = e.def.id = this._tailE.id = this._tailE.def.id = who;
        e.label = e.def.label = who === 'pip' ? 'Pip' : 'Phoebus';
      }
      e.x = P.pos.x;
      e.y = P.root.position.y + 0.55;
      e.z = P.pos.z;
      e.r = 0.45;
      out.push(e);
      e = this._tailE;
      const tail = P.rig.tail;
      tail[3].getWorldPosition(this.v);
      e.x = this.v.x;
      e.y = this.v.y;
      e.z = this.v.z;
      e.r = 0.2;
      out.push(e);
    }
    // birds (not while flying)
    for (const b of g.birds.birds) {
      if (b.state === 'flying') continue;
      let e = this._birdE.get(b);
      if (!e) {
        const id = b.sp.id === 'robin' ? 'robin' : b.sp.id === 'blackbird' ? 'blackbird' : b.sp.id === 'woodPigeon' ? 'woodPigeon' : 'smallBirds';
        const lab = id === 'smallBirds' ? 'Birds' : id === 'woodPigeon' ? 'Pigeon' : id === 'robin' ? 'Robin' : 'Blackbird';
        e = this._entry('bird' + b.label + b.id, { id, label: lab, standR: 2.5, kind: 'bird', bird: b }, id, lab);
        this._birdE.set(b, e);
      }
      if (g.hotspotFilter && !g.hotspotFilter(e.def)) continue;
      e.x = b.pos.x;
      e.y = b.pos.y + 0.18 * b.sp.k + 0.1;
      e.z = b.pos.z;
      e.r = 0.35 * Math.max(0.8, b.sp.k);
      out.push(e);
    }
    // story goal (prominent paw marker is drawn in 3D): a generous target around it
    const gp = g.goal.pos;
    if (gp && !g.goal.deferred) {
      const e = this._goalE;
      e.def.label = e.label = g.goalLabel || 'Go here';
      e.x = gp.x;
      e.y = 0.3;
      e.z = gp.z;
      e.r = 0.9;
      out.push(e);
    }
    return out;
  }

  /** screen position (CSS px) and radius (px) of a hotspot point; null when behind the camera */
  project(h, o = this._sp, minRadius = MIN_R_PX) {
    this.v.set(h.x, h.y, h.z).project(this.camera);
    if (this.v.z > 1) return null;
    o.sx = (this.v.x * 0.5 + 0.5) * this.width;
    o.sy = (-this.v.y * 0.5 + 0.5) * this.height;
    const dist = this.camera.position.distanceTo(this.v.set(h.x, h.y, h.z));
    // The projection already includes the finger-centred close-up.
    const pxPerUnit = this.height * .5 * this.camera.projectionMatrix.elements[5] / dist;
    o.rpx = Math.max(minRadius, h.r * pxPerUnit);
    return o;
  }

  /** nearest hotspot to a finger/cursor position, or null */
  pick(px, py) {
    const list = this.collect();
    let best = null;
    let bd = 1e9;
    for (const h of list) {
      const s = this.project(h);
      if (!s) continue;
      const d = Math.hypot(s.sx - px, s.sy - py);
      if (d <= s.rpx) {
        // the story goal wins close ties; the tail is a small target, so it beats the body it hangs off
        const score = d - (h.id === 'goal' ? 8 : 0) - (h.def.kind === 'tail' ? 30 : 0) + (h.def.kind === 'self' ? 12 : 0);
        if (score < bd) {
          bd = score;
          best = h;
        }
      }
    }
    return best;
  }

  /**
   * A reachable point to stand at, and the point to face. Ring search around the thing, honouring `side`
   * (and the path length from where Phoebus is now).
   */
  standFor(h) {
    const g = this.game;
    const P = g.player.pos;
    const def = h.def;
    const nav = g.player.nav;
    const o = this._stand;
    o.fx = h.x;
    o.fz = h.z;
    if (def.here) {
      // (a thing that cannot be walked to, the moon: she looks at it from where she is)
      o.x = P.x;
      o.z = P.z;
      return o;
    }
    if (def.kind === 'goal' || def.kind === 'ground') {
      nav.nearestReachable(h.x, h.z, o);
      return o;
    }
    let side = def.side;
    if (def.inward) side = inwardOf(h.x, h.z);
    let best = null;
    let bs = 1e9;
    const R0 = def.standR;
    for (const R of [R0, R0 + 0.35, R0 + 0.7, R0 + 1.2]) {
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2;
        const sx = Math.sin(a);
        const sz = Math.cos(a);
        if (side && sx * side[0] + sz * side[1] < 0.35) continue;
        const x = h.x + sx * R;
        const z = h.z + sz * R;
        if (!nav.isReachable(x, z)) continue;
        const sc = Math.hypot(x - P.x, z - P.z) + Math.abs(R - R0) * 3;
        if (sc < bs) {
          bs = sc;
          best = { x, z };
        }
      }
      if (best) break;
    }
    if (!best) {
      nav.nearestReachable(h.x, h.z, o);
      return o;
    }
    nav.nearestReachable(best.x, best.z, o);
    return o;
  }

  // ---------- on-screen markers ----------
  _dot(i) {
    let d = this.pool[i];
    if (!d) {
      d = document.createElement('div');
      d.className = 'hs-dot';
      this.root.appendChild(d);
      this.pool[i] = d;
    }
    return d;
  }

  pressNear(px, py) {
    // brighten markers near the finger for a moment
    this.pressX = px;
    this.pressY = py;
    this.pressT = 0.45;
  }

  update(dt) {
    this.pressT = Math.max(0, (this.pressT || 0) - dt);
    const { mode, pet, ui } = this.game;
    if (mode !== 'play' || pet.active || ui.book.isOpen) return this.hideAll();
    if (this.hidden) {
      this.root.style.visibility = '';
      this.hidden = false;
    }
    const list = this.collect();
    // Even a dot on a distant prop can drift across a face in a close shot.
    // Fade the overlay at the actual projected head, keeping taps unchanged.
    let faceCount = 0;
    for (const cat of this.game.cats) {
      if (!cat.root.visible || cat.visibleScale < 0.5) continue;
      const head = cat.rig.head.getWorldPosition(this.headPoint);
      head.r = cat.dims.headR * 1.34;
      if (this.project(head, this.faces[faceCount], 0)) faceCount++;
    }
    let n = 0;
    for (const h of list) {
      if (h.id === 'goal' || h.def.kind === 'self' || h.def.kind === 'tail') continue; // the glowing paw is the goal marker
      if (h.def.dotRange && Math.hypot(h.x - this.game.player.pos.x, h.z - this.game.player.pos.z) > h.def.dotRange) continue; // a field of cabbages: only the near ones show a dot
      const s = this.project(h);
      if (!s || s.sx < 12 || s.sx > this.width - 12 || s.sy < 70 || s.sy > this.height - 12) continue;
      const d = this._dot(n++);
      // Mark a living thing just above it, leaving the face unobstructed.
      // The hit area stays on the animal.
      const lift = h.def.kind === 'pip' || h.def.kind === 'bird' ? Math.min(s.rpx * .87, 48) : 0;
      const y = Math.max(70, s.sy - lift);
      // Distant props stay tappable. Bring their glints forward on touch
      // and as the cat approaches, so a long view isn't full of dots.
      const near = this.pressT > 0 && Math.hypot(s.sx - this.pressX, s.sy - this.pressY) < Math.max(70, s.rpx * 1.4);
      const p = this.game.player.pos;
      const teach = this.game.goal.deferred?.seat &&
        (h.id === 'bench' || h.id === 'box' || h.id === 'cardboardBox');
      let opacity = near || teach ? 1 : clamp(1.32 - .127 * Math.hypot(h.x - p.x, h.z - p.z), .17, 1);
      for (let i = 0; i < faceCount; i++) {
        const f = this.faces[i];
        const edge = Math.hypot(s.sx - f.sx, y - f.sy) - f.rpx;
        opacity = Math.min(opacity, Math.max(0, (edge - 4) / 15));
      }
      d.style.opacity = opacity.toFixed(2);
      d.style.transform = `translate(${s.sx.toFixed(1)}px,${y.toFixed(1)}px)`;
      d.style.display = 'block';
      if (!this.revealed.has(h.key)) {
        this.revealed.add(h.key);
        d.classList.remove('reveal');
        this.toReveal.push(d);
      }
      d.classList.toggle('near', near || !!teach);
    }
    // Restart the pooled dots together, with one layout read for the
    // whole group when the player uncovers a new part of the garden.
    if (this.toReveal.length) {
      void this.root.offsetWidth;
      for (const d of this.toReveal) d.classList.add('reveal');
      this.toReveal.length = 0;
    }
    for (let i = n; i < this.pool.length; i++) if (this.pool[i].style.display !== 'none') this.pool[i].style.display = 'none';
  }

  /** desktop: cursor + label over a hotspot */
  hover(px, py, canvas) {
    const h = this.game.mode === 'play' ? this.pick(px, py) : null;
    canvas.style.cursor = h ? 'pointer' : 'default';
    if (h && h.def.kind !== 'self' && h.def.kind !== 'tail') {
      if (this.label.textContent !== h.label) {
        this.label.textContent = h.label;
        this.labelWidth = this.label.offsetWidth;
      }
      const x = px + 20 + this.labelWidth < this.width ? px + 14 : Math.max(6, px - this.labelWidth - 14);
      this.label.style.transform = `translate(${x}px,${Math.min(this.height - 34, py + 16)}px)`;
      this.label.style.opacity = '1';
    } else this.label.style.opacity = '0';
  }

  hideAll() {
    if (this.hidden) return;
    this.hidden = true;
    this.root.style.visibility = 'hidden';
    this.label.style.opacity = '0';
  }
}
