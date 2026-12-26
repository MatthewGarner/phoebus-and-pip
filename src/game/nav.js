import { LAYOUT } from '../world/layout.js';
import { angDiff, clamp } from '../util/geo.js';

const SQ2 = Math.SQRT2;

/** Navigation grid over the garden with A*, string-pulling and nearest-reachable lookup. */
export class NavGrid {
  constructor(collision, clearance, wallMargin = 0.8, cell = 0.25, area = null) {
    const B = (this.B = area ? area.bounds : LAYOUT.bounds);
    const W = area ? area.walls : { x0: -6.95, x1: 6.95, z0: -11.98, z1: 11.93 };
    this.col = collision;
    this.cl = clearance;
    this.cell = cell;
    this.x0 = B.minX;
    this.z0 = B.minZ;
    this.cols = Math.ceil((B.maxX - B.minX) / cell) + 1;
    this.rows = Math.ceil((B.maxZ - B.minZ) / cell) + 1;
    const n = this.cols * this.rows;
    this.blocked = new Uint8Array(n);
    for (let j = 0; j < this.rows; j++) {
      for (let i = 0; i < this.cols; i++) {
        const x = this.x0 + i * cell;
        const z = this.z0 + j * cell;
        // keep a head's length away from the fence and house so a cat facing the wall never pokes through
        const wm = typeof wallMargin === 'number' ? { l: wallMargin, r: wallMargin, f: wallMargin, h: wallMargin } : wallMargin;
        const wall = x < W.x0 + wm.l || x > W.x1 - wm.r || z > W.z1 - wm.f || z < W.z0 + wm.h;
        this.blocked[j * this.cols + i] = wall || collision.blocked(x, z, clearance) ? 1 : 0;
      }
    }
    // connected components (so unreachable pockets are never targets)
    this.comp = new Int32Array(n).fill(-1);
    let id = 0;
    const stack = [];
    for (let k = 0; k < n; k++) {
      if (this.blocked[k] || this.comp[k] >= 0) continue;
      this.comp[k] = id;
      stack.push(k);
      while (stack.length) {
        const c = stack.pop();
        const ci = c % this.cols;
        const cj = (c / this.cols) | 0;
        for (let dj = -1; dj <= 1; dj++)
          for (let di = -1; di <= 1; di++) {
            if (!di && !dj) continue;
            const ni = ci + di;
            const nj = cj + dj;
            if (ni < 0 || nj < 0 || ni >= this.cols || nj >= this.rows) continue;
            const nk = nj * this.cols + ni;
            if (this.blocked[nk] || this.comp[nk] >= 0) continue;
            this.comp[nk] = id;
            stack.push(nk);
          }
      }
      id++;
    }
    // main component = the largest
    const counts = new Map();
    for (let k = 0; k < n; k++) if (this.comp[k] >= 0) counts.set(this.comp[k], (counts.get(this.comp[k]) || 0) + 1);
    let best = -1;
    let bc = 0;
    for (const [c, v] of counts) if (v > bc) { bc = v; best = c; }
    this.main = best;
    this._g = new Float32Array(n);
    this._from = new Int32Array(n);
    this._open = new Uint8Array(n);
    this._closed = new Uint8Array(n);
    this._heap = [];
  }

  idx(x, z) {
    const i = clamp(Math.round((x - this.x0) / this.cell), 0, this.cols - 1);
    const j = clamp(Math.round((z - this.z0) / this.cell), 0, this.rows - 1);
    return j * this.cols + i;
  }
  cx(k) {
    return this.x0 + (k % this.cols) * this.cell;
  }
  cz(k) {
    return this.z0 + ((k / this.cols) | 0) * this.cell;
  }
  isReachable(x, z) {
    const k = this.idx(x, z);
    return !this.blocked[k] && this.comp[k] === this.main;
  }

  /** nearest cell centre in the main walkable region */
  nearestReachable(x, z, out = { x: 0, z: 0 }) {
    const k0 = this.idx(x, z);
    if (!this.blocked[k0] && this.comp[k0] === this.main && Math.abs(this.cx(k0) - x) < this.cell && Math.abs(this.cz(k0) - z) < this.cell) {
      out.x = clamp(x, this.B.minX, this.B.maxX);
      out.z = clamp(z, this.B.minZ, this.B.maxZ);
      // keep the exact point when its own cell is walkable
      return out;
    }
    let best = -1;
    let bd = 1e9;
    const ci = k0 % this.cols;
    const cj = (k0 / this.cols) | 0;
    for (let rad = 0; rad < Math.max(this.cols, this.rows); rad++) {
      for (let dj = -rad; dj <= rad; dj++)
        for (let di = -rad; di <= rad; di++) {
          if (Math.max(Math.abs(di), Math.abs(dj)) !== rad) continue;
          const ni = ci + di;
          const nj = cj + dj;
          if (ni < 0 || nj < 0 || ni >= this.cols || nj >= this.rows) continue;
          const k = nj * this.cols + ni;
          if (this.blocked[k] || this.comp[k] !== this.main) continue;
          const d = Math.hypot(this.cx(k) - x, this.cz(k) - z);
          if (d < bd) { bd = d; best = k; }
        }
      if (best >= 0 && rad * this.cell > bd + this.cell) break;
    }
    out.x = this.cx(best);
    out.z = this.cz(best);
    return out;
  }

  /** straight-line walkability (sampled) */
  los(ax, az, bx, bz) {
    const dx = bx - ax;
    const dz = bz - az;
    const d = Math.hypot(dx, dz);
    const n = Math.ceil(d / 0.1);
    for (let s = 1; s <= n; s++) {
      const t = s / n;
      if (this.blocked[this.idx(ax + dx * t, az + dz * t)]) return false;
    }
    return true;
  }

  _push(h, f, k) {
    h.push([f, k]);
    let i = h.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (h[p][0] <= h[i][0]) break;
      [h[p], h[i]] = [h[i], h[p]];
      i = p;
    }
  }
  _pop(h) {
    const top = h[0];
    const last = h.pop();
    if (h.length) {
      h[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < h.length && h[l][0] < h[m][0]) m = l;
        if (r < h.length && h[r][0] < h[m][0]) m = r;
        if (m === i) break;
        [h[m], h[i]] = [h[i], h[m]];
        i = m;
      }
    }
    return top;
  }

  /**
   * Path from (sx,sz) to (gx,gz). Returns { pts:[{x,z}], goal:{x,z}, snapped, length } where goal is the
   * nearest reachable point to the request (so an unwalkable tap goes to the nearest reachable spot).
   */
  find(sx, sz, gx, gz) {
    const goal = this.nearestReachable(gx, gz, { x: 0, z: 0 });
    const snapped = Math.hypot(goal.x - gx, goal.z - gz) > 0.2;
    // a start that is inside an inflated cell (e.g. after a scripted move) is moved to the nearest free cell for planning
    const st = this.nearestReachable(sx, sz, { x: 0, z: 0 });
    const start = { x: sx, z: sz };
    if (this.los(st.x, st.z, goal.x, goal.z) && Math.hypot(st.x - sx, st.z - sz) < 0.6) {
      const pts = Math.hypot(st.x - sx, st.z - sz) > 0.05 ? [start, { x: st.x, z: st.z }, goal] : [start, goal];
      return { pts: this._tidy(pts), goal, snapped, length: this._len(pts) };
    }
    const n = this.cols * this.rows;
    const g = this._g;
    const from = this._from;
    const closed = this._closed;
    const openM = this._open;
    g.fill(1e9);
    closed.fill(0);
    openM.fill(0);
    const sk = this.idx(st.x, st.z);
    const gk = this.idx(goal.x, goal.z);
    const heap = this._heap;
    heap.length = 0;
    g[sk] = 0;
    from[sk] = -1;
    const gcx = this.cx(gk);
    const gcz = this.cz(gk);
    const hfn = (k) => {
      const dx = Math.abs(this.cx(k) - gcx);
      const dz = Math.abs(this.cz(k) - gcz);
      return (Math.max(dx, dz) + (SQ2 - 1) * Math.min(dx, dz));
    };
    this._push(heap, hfn(sk), sk);
    let found = false;
    while (heap.length) {
      const [, k] = this._pop(heap);
      if (closed[k]) continue;
      closed[k] = 1;
      if (k === gk) { found = true; break; }
      const ci = k % this.cols;
      const cj = (k / this.cols) | 0;
      for (let dj = -1; dj <= 1; dj++)
        for (let di = -1; di <= 1; di++) {
          if (!di && !dj) continue;
          const ni = ci + di;
          const nj = cj + dj;
          if (ni < 0 || nj < 0 || ni >= this.cols || nj >= this.rows) continue;
          const nk = nj * this.cols + ni;
          if (this.blocked[nk] || closed[nk]) continue;
          if (di && dj && (this.blocked[cj * this.cols + ni] || this.blocked[nj * this.cols + ci])) continue; // no corner cutting
          const ng = g[k] + (di && dj ? SQ2 : 1) * this.cell;
          if (ng < g[nk]) {
            g[nk] = ng;
            from[nk] = k;
            this._push(heap, ng + hfn(nk) * this.cell, nk);
          }
        }
    }
    if (!found) return { pts: [start, { x: st.x, z: st.z }], goal: st, snapped: true, length: 0 };
    const cells = [];
    for (let k = gk; k !== -1; k = from[k]) cells.push(k);
    cells.reverse();
    let pts = [start, ...cells.map((k) => ({ x: this.cx(k), z: this.cz(k) }))];
    pts[pts.length - 1] = { x: goal.x, z: goal.z };
    // string pulling: from each anchor jump to the farthest point it can see
    const out = [pts[0]];
    let a = 0;
    while (a < pts.length - 1) {
      let b = pts.length - 1;
      while (b > a + 1 && !this.los(pts[a].x, pts[a].z, pts[b].x, pts[b].z)) b--;
      out.push(pts[b]);
      a = b;
    }
    return { pts: this._tidy(out), goal, snapped, length: this._len(out) };
  }

  _tidy(pts) {
    // drop zero-length hops
    const o = [pts[0]];
    for (let i = 1; i < pts.length; i++) if (Math.hypot(pts[i].x - o[o.length - 1].x, pts[i].z - o[o.length - 1].z) > 0.02) o.push(pts[i]);
    if (o.length === 1) o.push(pts[pts.length - 1]);
    return o;
  }
  _len(pts) {
    let l = 0;
    for (let i = 1; i < pts.length; i++) l += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    return l;
  }
}

/**
 * Advance an agent along a path to goal g = {x,z,speed,tol,arrive,free}.
 * agent: { pos:{x,z}, heading, fwd, path, pathGoal, replanT, nav, turnRate }
 * Forward-only motion with a rate-limited heading: it arcs through turns, eases out, and never overshoots.
 * Used by both CatActor and the nav self-test, so the test exercises the real logic.
 */
export function stepAgent(a, dt, g) {
  const pos = a.pos;
  let remaining = Math.hypot(g.x - pos.x, g.z - pos.z);
  let cx = g.x;
  let cz = g.z;
  if (!g.free && a.nav) {
    a.replanT -= dt;
    if (!a.pathPts || !a.pathGoal || Math.hypot(a.pathGoal.x - g.x, a.pathGoal.z - g.z) > 0.35 || (a.replanT <= 0 && remaining > 0.7)) {
      const r = a.nav.find(pos.x, pos.z, g.x, g.z);
      a.pathPts = r.pts.slice(1);
      a.pathSnap = r.goal;
      a.pathGoal = { x: g.x, z: g.z };
      a.replanT = 0.5;
    }
    const p = a.pathPts;
    while (p.length > 1 && Math.hypot(p[0].x - pos.x, p[0].z - pos.z) < 0.22) p.shift();
    let ci = 0;
    for (let k = 1; k < Math.min(p.length, 3); k++) if (a.nav.los(pos.x, pos.z, p[k].x, p[k].z)) ci = k;
    if (ci > 0) p.splice(0, ci); // the agent is heading past the earlier waypoints: they are done (else `remaining` counts them forever and it circles the goal)
    cx = p[0].x;
    cz = p[0].z;
    remaining = Math.hypot(p[0].x - pos.x, p[0].z - pos.z);
    for (let k = 1; k < p.length; k++) remaining += Math.hypot(p[k].x - p[k - 1].x, p[k].z - p[k - 1].z);
  }
  const tol = g.tol ?? 0.1;
  let arrived = remaining < tol;
  // an agent that cannot turn tightly enough to land inside a small tolerance circles the goal: close enough for long enough is arrival
  if (!arrived && remaining < 0.25 && !g.free) {
    a._near = (a._near || 0) + dt;
    if (a._near > 0.7) {
      arrived = true;
      a._near = 0;
    }
  } else if (remaining >= 0.25) a._near = 0;
  let tgt = arrived ? 0 : Math.min(g.speed, remaining * (g.arrive ?? 3.4));
  const cd = Math.hypot(cx - pos.x, cz - pos.z);
  let brake = 0;
  if (cd > 0.04 && !arrived) {
    const want = Math.atan2(cx - pos.x, cz - pos.z);
    const ad = angDiff(a.heading, want);
    // A player-directed turn can start quickly at rest. Leave the
    // authored pace of walks in scenes and Pip's following unchanged.
    const extra = Math.max(0, (g.turnRate ?? 0) - a.turnRate);
    const maxT = (a.turnRate + extra * clamp(1 - a.fwd / 4.7, 0, 1)) * dt;
    a.heading += clamp(ad, -maxT, maxT);
    const al = Math.abs(ad);
    // A second tap behind a running cat should plant the outside paw
    // straight away. Keep the weight of a straight run and of scene walks.
    if (g.player) brake = clamp((al - .55) / 1.05, 0, 1);
    tgt *= al > 1.5 ? 0 : 1 - clamp((al - 0.35) / 1.2, 0, 1) * 0.9; // slow through sharp turns so it arcs
    // close to a point that is off to one side the turning circle cannot fit inside the distance (it would orbit the goal): turn on the spot first
    if (cd < 0.7 && al > 0.5) tgt = 0;
    else if (al > 0.6 && cd < 1.0) tgt = Math.min(tgt, a.turnRate * cd * 0.45);
  }
  const rate = tgt > a.fwd ? a.accel + (g.player ? 2 : 0) : a.decel + 10 * brake;
  a.fwd += (tgt - a.fwd) * (1 - Math.exp(-rate * dt));
  if (a.fwd < 0.02 && tgt === 0) a.fwd = 0;
  pos.x += Math.sin(a.heading) * a.fwd * dt;
  pos.z += Math.cos(a.heading) * a.fwd * dt;
  return { arrived: arrived && a.fwd < 0.35, remaining };
}
