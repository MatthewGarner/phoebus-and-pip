import { LAYOUT as L } from '../world/layout.js';
import { clamp, lerp } from '../util/geo.js';
import { snd } from './sound.js';
import { SOLIDS, catSpheres } from './volumes.js';

const P = L.pear;
const TILT = -1.36; // upright on a trunk, belly to the bark (about 78 degrees nose-up)
const sm = (u) => u * u * (3 - 2 * u);
const sm2 = (a, b, x) => sm(clamp((x - a) / (b - a), 0, 1));
/** the angle from a toward b by fraction k, the short way round */
const turnTo = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;

/**
 * How a cat moves in the pear tree (Summer beat 5). Everything here is a short scripted motion run every frame through the game's
 * watchers (so a restart abandons it), and it ends with the cat in one of three settled states:
 *   on the ground     (normal: collision and the nav grid)
 *   on a branch       (`perch(cat, id, s)`: it stands, walks and sits on the branch's top surface, which dips under its weight)
 *   clinging to the trunk  (`rigY` set: the whole cat is pitched upright against the bark; the script places it)
 * Torso pivot: the point the rig is placed by (the cat's body centre, `rig.torso.position.y` above its feet when standing).
 */
export function createTreeMoves(g) {
  const tree = () => g.summerGarden.tree;
  const defOf = (id) => P.branches.find((b) => b.id === id);

  /** run fn(u, t) every frame for `dur` seconds (u 0..1 linear) */
  const motion = (dur, fn) => {
    const t0 = g.time;
    fn(0, 0);
    return g.waitFor(() => {
      const t = g.time - t0;
      const u = Math.min(1, t / dur);
      fn(u, t);
      return u >= 1;
    });
  };
  const pvOf = (cat) => cat.rig.torso.position.y * cat.bodyScale;

  /** place the cat so that its torso pivot is at (px, py, pz), facing `h`, pitched by `tilt` (0 = level, negative = nose up) */
  function rig(cat, px, py, pz, h, tilt) {
    const pv = pvOf(cat);
    const sn = Math.sin(tilt);
    const cs = Math.cos(tilt);
    cat.pos.x = px - pv * sn * Math.sin(h);
    cat.pos.z = pz - pv * sn * Math.cos(h);
    cat.heading = h;
    cat.faceTarget = h;
    cat.tiltX = tilt;
    cat.rigY = py - pv * cs;
    cat.root.position.set(cat.pos.x, cat.rigY, cat.pos.z);
  }

  /** the cat's torso pivot on the climbing lane at height py (gap: how far its belly stands off the bark) */
  function lanePivot(cat, py, o = {}) {
    const L0 = P.lane;
    const gap = o.gap ?? 0.5 * cat.dims.legLen + 0.06;
    const off = P.trunkR(py) + gap + cat.dims.bodyH * 0.55;
    const ax = o.ax ?? L0.dx;
    const az = o.az ?? L0.dz;
    return { x: P.x + ax * off, y: py, z: P.z + az * off, h: Math.atan2(-ax, -az) };
  }

  /** raise a rigged cat (re-placed by `place(y)`) until its body, head and tail root are clear of the branches */
  const _sp = [];
  function liftClear(cat, place, y0) {
    for (let k = 0; k <= 25; k++) {
      cat.root.rotation.y = cat.heading + cat.anim.pose.spin;
      cat.root.rotation.x = cat.tiltX;
      cat.root.updateMatrixWorld(true);
      catSpheres(cat, _sp);
      let worst = 0;
      for (let i = 0; i < 5; i++) {
        // (the spine, the head, and the root of the tail: the first five spheres)
        for (const c of SOLIDS.capsules) {
          const s = _sp[i];
          const dx = c.bx - c.ax;
          const dy = c.by - c.ay;
          const dz = c.bz - c.az;
          const t = clamp(((s.x - c.ax) * dx + (s.y - c.ay) * dy + (s.z - c.az) * dz) / (dx * dx + dy * dy + dz * dz || 1), 0, 1);
          const r = c.r + (c.r1 - c.r) * t;
          const py = c.ay + dy * t;
          // (measured as the clip check measures it: resting on top of a branch is allowed to press into the fur a little)
          worst = Math.max(worst, (s.y > py ? s.r * 0.8 + r * 0.3 : s.r + r) - Math.hypot(s.x - c.ax - dx * t, s.y - py, s.z - c.az - dz * t));
        }
      }
      if (worst < 0.004 || k === 25) return;
      place(y0 + (k + 1) * 0.012);
    }
  }

  /** leave the ground/branch regime: no collision, no solved contact, upright if asked */
  function grab(cat) {
    cat.cancelTask();
    cat.collide = false;
    cat.perchFn = null;
    cat.treeLoad = null;
    cat.anim.climb = 1;
    cat.stillTail = true; // (her tail hangs: it does not swish into the bark)
  }

  /** back to the ordinary: ground contact, collision */
  function drop(cat) {
    cat.rigY = null;
    cat.tiltX = 0;
    cat.perchFn = null;
    cat.treeLoad = null;
    cat._hang = null;
    cat.anim.tailLay = null;
    cat.airY = 0;
    cat.supportY = null;
    cat.collide = true;
    cat.stillTail = false;
    cat.anim.climb = 0;
    cat.anim.climbRate = 0;
    cat.anim.wobble = 0;
  }

  /**
   * Rear up at the foot of the trunk and scrabble up it to pivot height `y1` (starting from standing at the lane's foot).
   * `scrabble` is the phase speed (rad per metre climbed): the faster, the more frantic. `slips`: [[atMetre, dropBy]] comic slides back.
   */
  async function climbFrom(cat, y0, y1, dur, { slips = [], scrabble = 15, rear = 0.4, onMark = null } = {}) {
    grab(cat);
    const pv = pvOf(cat);
    const yStart = Math.max(y0, pv) + 0.1;
    const stand = { x: cat.pos.x, z: cat.pos.z, y: pv, h: cat.heading };
    cat.anim.climbRate = scrabble * 0.4;
    // rear up: from standing a stride in front of the trunk, to upright against it
    await motion(rear, (u) => {
      const e = sm(u);
      const lane = lanePivot(cat, lerp(pv, yStart, e));
      rig(cat, lerp(stand.x, lane.x, e), lerp(stand.y, lane.y, e), lerp(stand.z, lane.z, e), turnTo(stand.h, lane.h, sm2(0, 0.7, u)), lerp(0, TILT, e));
    });
    const dy = y1 - yStart;
    snd.sfx('leafRustle', { volume: 0.5 });
    let last = yStart;
    let lastT = g.time;
    await motion(dur, (u, t) => {
      // the climb: a little faster in the middle, stuttering as each paw takes hold
      let y = yStart + dy * (u + Math.sin(u * 40) * 0.006);
      for (const [at, by, w = 0.25] of slips) if (u > at && u < at + w) y -= by * Math.sin(Math.PI * clamp((u - at) / w, 0, 1));
      const dtl = Math.max(1e-3, g.time - lastT);
      const vy = (y - last) / dtl;
      last = y;
      lastT = g.time;
      cat.anim.climbRate = scrabble * clamp(vy, -2, 2) * 0.7 + (vy > 0.05 ? 3 : vy < -0.05 ? -3 : 0);
      const lane = lanePivot(cat, y);
      rig(cat, lane.x + Math.sin(t * 7) * 0.012, y, lane.z, lane.h, TILT);
      if (onMark) onMark(u, y);
    });
    cat.anim.climbRate = 0;
    cat.treeY = yStart + dy;
  }

  /** continue (or reverse) along the trunk from the cat's current height to y1 */
  async function climbTo(cat, y1, dur, { scrabble = 15, slips = [], wobble = 0, cling = true } = {}) {
    const y0 = cat.treeY ?? y1;
    const dy = y1 - y0;
    let last = y0;
    let lastT = g.time;
    await motion(dur, (u, t) => {
      let y = y0 + dy * sm2(0, 1, u * 0.85 + 0.15 * u * u);
      for (const [at, by, w = 0.25] of slips) {
        if (u > at && u < at + w) y -= by * Math.sin(Math.PI * clamp((u - at) / w, 0, 1));
      }
      const vy = (y - last) / Math.max(1e-3, g.time - lastT);
      last = y;
      lastT = g.time;
      cat.anim.climbRate = scrabble * clamp(vy, -2, 2) * 0.7 + (vy > 0.05 ? 3 : vy < -0.05 ? -3 : 0);
      const lane = lanePivot(cat, y);
      rig(cat, lane.x + Math.sin(t * 9) * 0.01 * wobble, y, lane.z, lane.h, TILT);
    });
    cat.anim.climbRate = 0;
    cat.treeY = y0 + dy;
  }

  /** hold on the trunk a moment (a slow sway, claws in) */
  function cling(cat, sec, { sway = 0.02 } = {}) {
    const y = cat.treeY ?? 1;
    return motion(sec, (u, t) => {
      const lane = lanePivot(cat, y + Math.sin(t * 2.3) * sway);
      rig(cat, lane.x, y + Math.sin(t * 2.3) * sway, lane.z, lane.h, TILT);
      cat.anim.climbRate = Math.sin(t * 3.1) * 1.2;
    });
  }

  /**
   * From clinging on the trunk (pivot height y) onto a branch's seat: over the top (the trunk is thin up there), swing round, level out,
   * walk out. `viaTop` true: go over the trunk's top (the branch is on the far side); else straight from the lane.
   */
  async function mountBranch(cat, id, s, dur = 1.1) {
    const d = defOf(id);
    const y0 = cat.treeY;
    const h1 = Math.atan2(d.dx, d.dz);
    const pv = pvOf(cat);
    const lane0 = lanePivot(cat, y0);
    const off0 = Math.hypot(lane0.x - P.x, lane0.z - P.z);
    // round the trunk (on the camera's side of it) to the branch's side, up to the branch's height, then out onto it: the whole of her stays clear of the bark
    const a0 = Math.atan2(lane0.z - P.z, lane0.x - P.x);
    const a1 = Math.atan2(d.dz, d.dx);
    let da = (a1 - a0) % (Math.PI * 2);
    if (da > 0) da -= Math.PI * 2; // the way through -x (the camera's side)
    cat.anim.climbRate = 8;
    await motion(dur, (u) => {
      const e = sm(u);
      const tgt = tree().seat(id, s);
      const orbit = sm2(0, 0.6, u);
      const ang = a0 + da * orbit;
      const off = lerp(off0, off0 + 0.05, Math.sin(Math.PI * orbit));
      const ox = P.x + Math.cos(ang) * off;
      const oz = P.z + Math.sin(ang) * off;
      const out = sm2(0.55, 1, u); // then from the trunk's side out onto the branch
      const px = lerp(ox, tgt.x, out);
      const pz = lerp(oz, tgt.z, out);
      const py = lerp(y0, tgt.y + pv, e) + 0.08 * Math.sin(Math.PI * u);
      const hOrb = Math.atan2(P.x - ox, P.z - oz); // facing the trunk while she goes round it
      const tilt = lerp(TILT, 0, sm2(0.5, 0.95, u));
      rig(cat, px, py, pz, turnTo(hOrb, h1, out), tilt);
      // (going round the trunk she passes other branches: she climbs over them, never through; her rump and the root of her tail
      // are hers to keep clear, the rest of the tail bends out of the way by itself)
      liftClear(cat, (y) => rig(cat, px, y, pz, turnTo(hOrb, h1, out), tilt), py);
      cat.anim.climb = 1 - sm2(0.5, 1, u);
      cat.anim.climbRate = 8 * (1 - u);
    });
    cat.anim.climbRate = 0;
    perch(cat, id, s);
  }

  /** stand on a branch at distance s (settle into the ordinary contact solver, riding the branch) */
  function perch(cat, id, s, { heading = null, weight = null } = {}) {
    const d = defOf(id);
    const seat = tree().seat(id, s);
    cat.anim.climb = 0;
    cat.anim.climbRate = 0;
    cat.rigY = null;
    cat.tiltX = 0;
    cat.airY = 0;
    cat.collide = false;
    cat.pos.x = seat.x;
    cat.pos.z = seat.z;
    cat.heading = heading ?? seat.heading;
    cat.faceTarget = cat.heading;
    cat.treeLoad = { id, s, w: weight ?? (cat.bodyScale > 1.1 ? 1.0 : 2.2) };
    cat.treeBranch = id;
    {
      // a cat sitting on a branch lets her tail hang down off the side of it (toward the camera), not through it
      const hy = Math.atan2(-d.dz, d.dx);
      cat._hang = { yaws: [hy, hy, hy, hy, hy, hy], pitches: [-0.35, -0.9, -1.3, -1.45, -1.5, -1.5] };
    }
    cat.perchFn = (c) => {
      const sNow = (c.pos.x - P.x) * d.dx + (c.pos.z - P.z) * d.dz;
      if (c.treeLoad) c.treeLoad.s = clamp(sNow, 0.2, d.len);
      return P.at(d, clamp(sNow, 0, d.len), tree().sagOf(id), {}).y;
    };
    cat.supportY = cat.perchFn(cat);
  }

  /** walk along the branch to distance s2 (ghost walking: straight, no collision) */
  function walkOn(cat, id, s2, speed = 1.4, tol = 0.06) {
    const t = tree().seat(id, s2);
    return cat.goTo(t.x, t.z, { ghost: true, speed, tol });
  }

  /** turn on the spot to face along the branch outward (+1) or inward (-1) */
  function turnOn(cat, id, dir = 1) {
    const d = defOf(id);
    const h = Math.atan2(d.dx * dir, d.dz * dir);
    cat.face(h);
    return g.waitFor(() => Math.abs(((cat.heading - h + Math.PI * 3) % (Math.PI * 2)) - Math.PI) < 0.12);
  }

  /**
   * A hop (or fall) from wherever the cat is to a seat on another branch or the ground. `to`: {id, s} or {x, z} (ground).
   * The cat leaves the branch it is on, flies an arc (a jump pose), lands, and the branch it lands on dips and wobbles.
   */
  async function hopTo(cat, to, { dur = 0.75, arc = 0.35, fall = false, via = null } = {}) {
    const from = { x: cat.pos.x, z: cat.pos.z, y: cat.supportY ?? 0 };
    cat.perchFn = null;
    cat.treeLoad = null;
    const tg = to.id ? tree().seat(to.id, to.s) : { x: to.x, z: to.z, y: g.world.heightAt(to.x, to.z), heading: cat.heading };
    const h0 = cat.heading;
    const h1 = to.heading ?? (to.id ? tg.heading : Math.atan2(tg.x - from.x, tg.z - from.z));
    const jump = cat.play('drop', { dur: dur + 0.25, variant: fall ? 'fall' : null });
    await g.wait(0.12);
    let up = false;
    await motion(dur, (u) => {
      if (!up && u > 0.12) {
        up = true;
        cat.mode = 'stand';
        cat._hang = null;
        cat.anim.tailLay = null;
      }
      const e = sm2(0, 1, u);
      let x = lerp(from.x, tg.x, e);
      let z = lerp(from.z, tg.z, e);
      if (via) {
        const w = Math.sin(Math.PI * u);
        x += via.x * w;
        z += via.z * w;
      }
      const y = lerp(from.y, tg.y, e);
      cat.pos.x = x;
      cat.pos.z = z;
      cat.supportY = y;
      cat.airY = Math.sin(Math.PI * u) * arc;
      const hh = h0 + Math.atan2(Math.sin(h1 - h0), Math.cos(h1 - h0)) * sm2(0, 0.6, u);
      cat.heading = hh;
      cat.faceTarget = hh;
      cat.tiltX = Math.sin(Math.PI * u * 1.0) * -0.25 + 0.4 * sm2(0.55, 1, u) * (1 - sm2(0.9, 1, u)) * (to.id ? 0.4 : 1);
    });
    cat.airY = 0;
    cat.tiltX = 0;
    if (to.id) {
      perch(cat, to.id, to.s, { heading: h1 });
      tree().kick(to.id, (fall ? -1.6 : -0.9) * (cat.bodyScale > 1.1 ? 1 : 1.8));
      cat.anim.wobble = 1;
      snd.sfx('branchCreak', { volume: 0.5, pitch: cat.bodyScale > 1.1 ? 1.2 : 0.85 });
      snd.sfx('leafRustle', { volume: 0.5 });
    } else {
      cat.supportY = null;
      cat.collide = true;
      cat.pos.x = tg.x;
      cat.pos.z = tg.z;
      snd.sfx('land', { volume: 0.8 });
      snd.sfx('leafRustle', { volume: 0.3 });
    }
    await jump;
    return cat;
  }

  /** let go of the trunk and hop down to the ground at (to.x, to.z): turns in the air, lands on its feet */
  async function hopDown(cat, to, dur = 0.55) {
    const y0 = cat.treeY ?? 1;
    const lane = lanePivot(cat, y0);
    const pv = pvOf(cat);
    const h1 = lane.h + Math.PI * 0.85;
    cat.play('drop', { dur: dur + 0.3 });
    await motion(dur, (u) => {
      const e = u * u * (3 - 2 * u);
      const py = lerp(y0, pv, u * u) + Math.sin(Math.PI * u) * 0.12;
      rig(cat, lerp(lane.x, to.x, e), py, lerp(lane.z, to.z, e), turnTo(lane.h, h1, sm2(0.1, 0.9, u)), lerp(TILT, 0, sm2(0, 0.85, u)));
      cat.anim.climb = 1 - sm2(0.1, 0.6, u);
    });
    drop(cat);
    cat.pos.x = to.x;
    cat.pos.z = to.z;
    cat.treeY = null;
    snd.sfx('land', { volume: 0.8 });
  }

  /** put a cat on the ground, ordinary again, wherever it is */
  function toGround(cat) {
    drop(cat);
  }

  return { motion, rig, lanePivot, climbFrom, climbTo, cling, mountBranch, perch, walkOn, turnOn, hopTo, hopDown, drop, toGround, defOf, TILT, pvOf };
}
