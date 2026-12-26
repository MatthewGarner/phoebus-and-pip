import { LAYOUT as L } from '../world/layout.js';
import { angDiff, damp, smoothstep } from '../util/geo.js';
import { snd } from '../game/sound.js';
import * as autumnStory from '../story/autumn.js'; // (her small "Mew?", the one she practises in Autumn, is how she calls him in Winter)

const rand = (a, b) => a + Math.random() * (b - a);
/** Winter's leading, per style (see _lead): how far ahead she likes to be, when she stops to look back for him */
const LEAD = {
  beside: { ahead: 1.7, waitFar: 3.4, resume: 2.3, speed: 2.2, sitAfter: 2.5, arrive: 1.0, idleAhead: 1.3, glance: 3.2 },
  ahead: { ahead: 3.2, waitFar: 5.6, resume: 3.4, speed: 4.6, sitAfter: 99, arrive: 1.3, idleAhead: 1.9, glance: 4.5 },
  pace: { ahead: 1.4, waitFar: 3.0, resume: 2.0, speed: 1.55, sitAfter: 1.4, arrive: 0.9, idleAhead: 1.2, glance: 2.6 },
};
/** [first, then each later] seconds of him standing idle before she calls him with a small meow */
const LEAD_CALL = [9, 10];
const norm = (x, z) => {
  const l = Math.hypot(x, z) || 1;
  return { x: x / l, z: z / l };
};

// Look over the shoulder before committing to a turn. Once sitting,
// follow small changes with the head instead of swivelling on the spot.
function waitFacing(pip, at, sit, pitch, lookFirst = false) {
  const turn = angDiff(pip.heading, Math.atan2(at.x - pip.pos.x, at.z - pip.pos.z));
  if (Math.abs(turn) < .12) pip.look(turn, pitch);
  else pip.lookAtPoint(at.x, at.z, pitch);
  if (lookFirst || (sit && pip.mode === 'sit' && Math.abs(turn) < .86)) {
    pip.faceTarget = null;
    return;
  }
  pip.faceToward(at.x, at.z);
  pip.mode = sit && pip.speed < .25 && Math.abs(turn) < .06 ? 'sit' : 'stand';
}

/**
 * Pip's follow brain. `behavior` is one of
 *   beside | ahead | pace          (the three personalities, from leadingStyle())
 *   together | dash | around       (route variants during the sprinkler lawn)
 *   hold                           (stand and watch Phoebus)
 * control(dt) is installed as pip.controller and returns a "want" for the actor.
 */
/** shortest distance between 2D segments P1-P2 and Q1-Q2 */
function segSegDist(p1x, p1z, p2x, p2z, q1x, q1z, q2x, q2z) {
  const ptSeg = (px, pz, ax, az, bx, bz) => {
    const dx = bx - ax;
    const dz = bz - az;
    const l2 = dx * dx + dz * dz || 1e-9;
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2));
    return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
  };
  // proper crossing?
  const d1x = p2x - p1x, d1z = p2z - p1z, d2x = q2x - q1x, d2z = q2z - q1z;
  const den = d1x * d2z - d1z * d2x;
  if (Math.abs(den) > 1e-9) {
    const t = ((q1x - p1x) * d2z - (q1z - p1z) * d2x) / den;
    const u = ((q1x - p1x) * d1z - (q1z - p1z) * d1x) / den;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return 0;
  }
  return Math.min(ptSeg(p1x, p1z, q1x, q1z, q2x, q2z), ptSeg(p2x, p2z, q1x, q1z, q2x, q2z), ptSeg(q1x, q1z, p1x, p1z, p2x, p2z), ptSeg(q2x, q2z, p1x, p1z, p2x, p2z));
}

export class PipFollower {
  constructor(game) {
    this.g = game;
    this.behavior = 'hold';
    this.idleT = 0;
    this.dirV = { x: 0, z: 1 };
    this.sgn = 1;
    this.sub = null;
    this.t = 0;
    this.cool = 3;
    this.interest = null;
    this.visited = new Map();
    this.chase = null;
    this.hurry = 0;
    this._want = { x: 0, z: 0, speed: 0, tol: 0, arrive: 0, free: false };
    this.setBehavior('hold');
    game.pip.onStuck = () => this.rescue();
  }

  setBehavior(b) {
    this.behavior = b;
    this.sub = b === 'ahead' ? 'burst' : b === 'dash' ? 'wait' : 'follow';
    this.lead = null;
    this.interestT = 0;
    this.t = 0;
    this.cool = rand(2, 4);
    this.interest = null;
    this.goRound = false;
    this.turnW = 0;
    this._ph = null;
  }

  _w(x, z, speed, tol = 0.12, arrive = 3.5) {
    const w = this._want;
    w.x = x;
    w.z = z;
    w.speed = speed;
    w.tol = tol;
    w.arrive = arrive;
    return w;
  }

  rescue() {
    const { phoebus: P, pip, collision } = this.g;
    const spot = collision.freeSpotNear(P.pos.x, P.pos.z, pip.radius, 1.6, P.heading + Math.PI);
    pip.teleportFade(spot.x, spot.z);
  }

  /** her brain for this frame, and on top of it the scamper: he glanced back, so she hurries until she is with him again */
  control(dt) {
    let w = this._control(dt);
    const g = this.g;
    const pip = g.pip;
    const a = pip.anim;
    if (this.hurry > 0 && this.behavior !== 'lead' && this.behavior !== 'hold' && !this.override) {
      const P = g.phoebus;
      const d = Math.hypot(P.pos.x - pip.pos.x, P.pos.z - pip.pos.z);
      if (d < 1.6) this.hurry = 0;
      else {
        // faster than her follow, and visibly trying: a bounding gait, ears and tail busy, all effort (and no stopping on the way:
        // her follow brain idles between steps, the scamper does not)
        if (!w) w = this._w(pip.pos.x, pip.pos.z, 0, 0.2, 3.6);
        w.free = false;
        w.speed = Math.min(5.4, Math.max(w.speed * 1.5, P.speed * 1.35 + 0.5, 3.4));
        // (aimed at the place just behind him, not her follow brain's next short step: a near target would ease her down to a walk)
        const bx = pip.pos.x - P.pos.x;
        const bz = pip.pos.z - P.pos.z;
        const bl = Math.hypot(bx, bz) || 1;
        const q = g.navs && g.navs.pip ? g.navs.pip.nearestReachable(P.pos.x + (bx / bl) * 1.2, P.pos.z + (bz / bl) * 1.2, { x: 0, z: 0 }) : { x: P.pos.x + (bx / bl) * 1.2, z: P.pos.z + (bz / bl) * 1.2 };
        w.x = q.x;
        w.z = q.z;
        w.arrive = Math.max(w.arrive || 0, 3.6);
        a.bounce = 0.75;
        a.excite = 0.7;
        if (!this._hurryFace) {
          this._hurryFace = pip.anim.exprName || 'neutral';
          pip.express('worried');
        }
      }
    }
    if (this.hurry <= 0 && this._hurryFace) {
      pip.express(this._hurryFace === 'worried' ? 'curious' : this._hurryFace);
      this._hurryFace = null;
    }
    return w;
  }

  _control(dt) {
    const g = this.g;
    const P = g.phoebus;
    const pip = g.pip;
    const pp = P.pos;
    const me = pip.pos;
    const a = pip.anim;
    a.bounce = 0;
    a.lean = 0;
    a.excite = 0;
    pip.look(0, 0);

    const pSpeed = P.speed;
    if (pSpeed < 0.25) this.idleT += dt;
    else this.idleT = 0;
    const fwd = { x: Math.sin(P.heading), z: Math.cos(P.heading) };
    const dist = Math.hypot(pp.x - me.x, pp.z - me.z);
    this.t += dt;

    if (dist > 10) {
      this.rescue();
      return null;
    }
    // a standing behaviour can take her feet for a while (the stepping stones: tender.js)
    if (this.override) {
      const r = this.override(dt);
      if (r !== undefined) return r;
    }
    // he has stopped and is looking back for her: she stops dawdling
    if (this.hurry > 0) {
      this.hurry -= dt;
      if (this.sub === 'look') {
        this.sub = 'catchup';
        pip.look(0, 0);
      }
    }

    if (this.chase) {
      const r = this._chase(dt, P, pip, dist);
      if (r !== undefined) return r;
    }

    switch (this.behavior) {
      case 'lead':
        return this._camSafe(this._lead(dt, P, pip, dist, pSpeed), P, pip);
      case 'beside':
        return this._beside(dt, P, pip, fwd, dist, pSpeed, false);
      case 'together':
        return this._beside(dt, P, pip, fwd, dist, pSpeed, true);
      case 'ahead':
        return this._ahead(dt, P, pip, fwd, dist, pSpeed);
      case 'dash':
        return this._dash(dt, P, pip, dist);
      case 'pace':
        return this._pace(dt, P, pip, dist, pSpeed, false);
      case 'around':
        return this._pace(dt, P, pip, dist, pSpeed, true);
      default:
        pip.mode = 'stand';
        pip.faceToward(pp.x, pp.z);
        pip.lookAtPoint(pp.x, pp.z);
        return null;
    }
  }

  /**
   * Leading, in play, she must stay whole in the picture and never come between the camera and him (by Winter she is nearly his size:
   * between him and the lens she is a huge cropped shape at the bottom of the screen). Wherever the lead would take her nearer the
   * camera than he is, she goes out to his side instead (the side of where she is going); and never so low on the screen that she is cut.
   */
  _camSafe(w, P, pip) {
    const g = this.g;
    if (g.mode !== 'play' || g.cam.authored || !g.camera) return w;
    const cp = g.camera.position;
    const lk = g.cam.look;
    let fx = lk.x - cp.x;
    let fz = lk.z - cp.z;
    const fl = Math.hypot(fx, fz) || 1;
    fx /= fl;
    fz /= fl;
    const sx = fz;
    const sz = -fx;
    const depth = (x, z) => (x - cp.x) * fx + (z - cp.z) * fz;
    const lat = (x, z) => (x - P.pos.x) * sx + (z - P.pos.z) * sz;
    const dP = depth(P.pos.x, P.pos.z);
    const v = (this._camV ||= new (g.camera.position.constructor)());
    const ndcY = (x, z) => {
      v.set(x, 0.1, z).project(g.camera);
      return v.z < 1 ? v.y : -2;
    };
    const ok = (x, z) => depth(x, z) >= dP - 0.35 || Math.abs(lat(x, z)) > 1.15;
    const fix = (x, z) => {
      let px = x;
      let pz = z;
      if (!ok(px, pz)) {
        // out to his side (the side she is already on, else the side the place is on), level with him or a little beyond
        const l = lat(px, pz);
        const sg = Math.abs(lat(pip.pos.x, pip.pos.z)) > 0.4 ? Math.sign(lat(pip.pos.x, pip.pos.z)) : Math.sign(l) || 1;
        // (out at his side and still ahead of him toward the place, never in the line between him and the lens)
        px = P.pos.x + sx * sg * 1.3 - fx * 2.2;
        pz = P.pos.z + sz * sg * 1.3 - fz * 2.2;
      }
      // (and not so low on the screen that her feet, or more, are cut off)
      for (let k = 0; k < 12 && ndcY(px, pz) < -0.62; k++) {
        px += fx * 0.25;
        pz += fz * 0.25;
      }
      const q = g.navs && g.navs.pip ? g.navs.pip.nearestReachable(px, pz, { x: 0, z: 0 }) : { x: px, z: pz };
      return q;
    };
    if (w) {
      const q = fix(w.x, w.z);
      if (Math.hypot(q.x - w.x, q.z - w.z) > 0.05) {
        w.x = q.x;
        w.z = q.z;
        this._camFixed = (this._camFixed || 0) + 1;
      }
      return w;
    }
    // standing still somewhere bad (he walked round her toward the camera): she steps out of the way
    if (!ok(pip.pos.x, pip.pos.z) || ndcY(pip.pos.x, pip.pos.z) < -0.7) {
      const q = fix(pip.pos.x, pip.pos.z);
      if (Math.hypot(q.x - pip.pos.x, q.z - pip.pos.z) > 0.3) {
        pip.mode = 'stand';
        this._camFixed = (this._camFixed || 0) + 1;
        return this._w(q.x, q.z, 2.4, 0.2, 2);
      }
    }
    return w;
  }

  /**
   * ---- WINTER: Pip leads, and he follows (for the first time) ----
   * She walks on ahead toward where the story is going (`leadTo()`: a point, or null), and stops and looks back for him when he lags
   * (her version of his look-back): she turns, waits, and goes on when he is close again. She never comes back for him: if he stands
   * idle a long time while she waits, she calls him with a small meow (LEAD_CALL), from where she is. The style (`leadStyle`) colours
   * how she walks ahead:
   *   beside  steady: walks a little ahead at his pace, looks back often, waits standing where he can see her
   *   ahead   bold: bounds out in front in bursts, bounces on the spot while she waits
   *   pace    gentle: a slow walk a short way ahead, stops to look at things, sits to wait
   */
  _lead(dt, P, pip, dist, pSpeed) {
    const g = this.g;
    const okAt = (q) => (g.navs && g.navs.pip ? g.navs.pip.nearestReachable(q.x, q.z, { x: 0, z: 0 }) : q); // (never a spot in the scenery)
    const pp = P.pos;
    const me = pip.pos;
    const st = this.leadStyle || 'beside';
    const C = LEAD[st];
    const L0 = this.lead || (this.lead = { sub: 'lead', t: 0, glance: 2, callT: 0, calls: 0 });
    L0.t += dt;
    pip.anim.excite = st === 'ahead' ? 0.5 : 0;
    // where the story is going (in her area: the hole in the fence if it is on the other side)
    let tgt = this.leadTo ? this.leadTo() : null;
    if (g.input.order?.verb === 'portal' || (tgt && tgt.area && tgt.area !== pip.area && g.areas[pip.area])) {
      const H = L.hole;
      // Leave him a clear lane to the hole while she turns to check on him.
      tgt = { x: H.x - 1.35, z: pip.area === 'garden' ? H.z - 1.45 : H.z + 1.6, hole: true };
    }
    const toT = tgt ? Math.hypot(tgt.x - me.x, tgt.z - me.z) : 0;
    const hisToT = tgt ? Math.hypot(tgt.x - pp.x, tgt.z - pp.z) : 0;
    const set = (s) => {
      if (L0.sub !== s) {
        L0.sub = s;
        L0.t = 0;
      }
    };
    // he has stood idle a long while and she is waiting for him: a small meow, to call him (she does not come back for him)
    L0.callT = this.idleT > 1 && dist > 2.2 && tgt && g.mode === 'play' ? L0.callT + dt : 0;
    if (L0.callT > LEAD_CALL[0] + L0.calls * LEAD_CALL[1]) {
      L0.callT = 0;
      L0.calls++;
      this._call(pip, pp);
    }
    if (pSpeed > 0.5) L0.calls = 0;
    switch (L0.sub) {
      case 'wait': {
        // stopped, turned round, looking back for him; she goes on when he is near again
        waitFacing(pip, pp, L0.t > C.sitAfter, -.05, L0.t < .18);
        if (st === 'ahead') {
          pip.anim.bounce = .45 * smoothstep(1, .42, L0.t);
          pip.anim.excite = .32 + pip.anim.bounce;
        }
        if (dist < C.resume || (tgt && hisToT < toT - 0.3)) set('lead');
        return null;
      }
      default: {
        // leading: toward the story, at her style's pace, glancing back over her shoulder at him now and then
        if (!tgt) {
          // nowhere in particular to be: she stays near him, a little ahead of where he faces, and waits for him there
          const f = { x: Math.sin(P.heading), z: Math.cos(P.heading) };
          const q = okAt(g.collision.nearestFree(pp.x + f.x * C.idleAhead, pp.z + f.z * C.idleAhead, pip.radius));
          const d = Math.hypot(q.x - me.x, q.z - me.z);
          if (d < 0.35 || (dist < C.idleAhead + 0.6 && pSpeed < 0.3)) {
            waitFacing(pip, pp, this.idleT > C.sitAfter, -.05);
            if (st === 'ahead') pip.anim.bounce = .4 * smoothstep(.9, .4, this.idleT);
            return null;
          }
          pip.mode = 'stand';
          return this._w(q.x, q.z, Math.min(5.5, pSpeed * 1.1 + C.speed * 0.6 + d * 0.8), 0.25, 2.5);
        }
        // at the place: she waits for him there, facing him
        // Once he has joined her at the destination he may occupy the
        // exact mark. Don't keep taking a step back into his chest.
        if (tgt.hole ? toT < .4 : toT < C.arrive || (hisToT < .64 && dist < 1.62)) {
          waitFacing(pip, pp, this.idleT > C.sitAfter && st !== 'ahead', -.05);
          if (st === 'ahead') pip.anim.bounce = .5 * smoothstep(.95, .4, this.idleT);
          return null;
        }
        // he has fallen behind: she stops and looks back
        const behind = hisToT > toT - 0.3;
        if (behind && dist > C.waitFar) {
          set('wait');
          return null;
        }
        // he is ahead of her, nearer the place: she hurries to get in front again (round his side, never through him)
        pip.mode = 'stand';
        if (!behind) {
          const v = norm(tgt.x - pp.x, tgt.z - pp.z);
          const side = { x: v.z, z: -v.x };
          const sd = (me.x - pp.x) * side.x + (me.z - pp.z) * side.z >= 0 ? 1 : -1;
          const q = okAt(g.collision.nearestFree(pp.x + v.x * 1.3 + side.x * sd * 0.75, pp.z + v.z * 1.3 + side.z * sd * 0.75, pip.radius));
          return this._w(q.x, q.z, Math.min(6, pSpeed * 1.3 + 1.8 + Math.max(0, dist - 2) * 0.4), 0.3, 3);
        }
        // glance back at him over her shoulder every few seconds (just the head)
        L0.glance -= dt;
        if (L0.glance < 0 && dist > 1.6) {
          const a = Math.atan2(pp.x - me.x, pp.z - me.z);
          let d = a - pip.heading;
          d = Math.atan2(Math.sin(d), Math.cos(d));
          pip.look(Math.max(-1.3, Math.min(1.3, d * 0.8)), 0.05);
          if (L0.glance < -0.8) L0.glance = C.glance * rand(0.8, 1.3);
        }
        // the gentle one stops to look at something interesting on the way
        if (st === 'pace' && this.interestT > 0) {
          this.interestT -= dt;
          const it = this.interest;
          pip.faceToward(it.x, it.z);
          pip.look(0, 0.5);
          return null;
        }
        if (st === 'pace') {
          this.cool -= dt;
          if (this.cool <= 0) {
            this.cool = rand(6, 10);
            for (const it of g.world.interests || []) {
              if (Math.hypot(it.x - me.x, it.z - me.z) < 1.6 && performance.now() - (this.visited.get(it.id) || -1e9) > 20000) {
                this.interest = it;
                this.interestT = rand(1.2, 1.8);
                this.visited.set(it.id, performance.now());
                break;
              }
            }
          }
        }
        // the bold one goes in bursts
        let speed = C.speed;
        if (st === 'ahead') {
          const ph = (L0.t % 2.2) / 2.2;
          speed = ph < 0.55 ? 4.6 : 0.0;
          if (speed === 0) {
            waitFacing(pip, pp, false, -.05, ph < .71);
            pip.anim.bounce = 0.3;
            return null;
          }
        }
        // Match a long tap across the lawn. Keep the steadier walking
        // pace between allotment beds so her tail clears the glasshouse turn.
        if (pip.area === 'garden' && st !== 'ahead' && hisToT - toT < C.ahead + .5)
          speed = Math.max(speed, Math.min(5.55, pSpeed * 1.13 + .25));
        else if (st === 'pace' && dist < C.ahead + .5)
          speed = Math.max(speed, pSpeed * 1.12);
        // (not too far ahead of him: she slows as the gap opens, so the pace is his)
        const gap = Math.max(0, dist - C.ahead);
        speed = Math.max(0.6, speed - gap * 0.35);
        return this._w(tgt.x, tgt.z, speed, 0.2, 2.5);
      }
    }
  }

  /** Winter: she calls him, from where she is waiting (a small meow and its bubble; she stays where she is) */
  _call(pip, pp) {
    const g = this.g;
    pip.faceToward(pp.x, pp.z);
    pip.lookAtPoint(pp.x, pp.z, -0.1);
    snd.sfx('pipMew', { pitch: 0.95 });
    pip.play('meow', { variant: 'tiny', dur: 0.8, silent: true });
    if (g.stage && g.stage.puffAt) g.wait(0.2).then(() => g.stage.puffAt(pip, 0.28));
    const line = autumnStory.things.pip && autumnStory.things.pip.self && autumnStory.things.pip.self[1] && autumnStory.things.pip.self[1][0];
    if (line && g.ui && g.ui.bubbles) g.ui.bubbles.show(pip, line.text, { kind: 'sound', who: 'pip', dur: 1.8 });
  }

  // ---- bold Pip: sometimes scampers at a ground bird, watches it go, then goes back to following ----
  _chase(dt, P, pip, dist) {
    const c = this.chase;
    const g = this.g;
    const s = g.sprinkler;
    if (this.behavior !== 'ahead' || g.mode !== 'play' || dist > 6.5 || s.on || s.level > 0.01) {
      this.chase = null;
      return undefined;
    }
    c.t += dt;
    const b = c.bird;
    if (c.phase === 'run') {
      pip.mode = 'stand';
      pip.anim.excite = 1;
      const d = Math.hypot(b.pos.x - pip.pos.x, b.pos.z - pip.pos.z);
      if (b.state === 'flying' || d < 0.9 || c.t > 2.6) {
        if (b.state !== 'flying') b.scare(pip);
        c.phase = 'watch';
        c.t = 0;
        return null;
      }
      return this._w(b.pos.x, b.pos.z, 6.2, 0.2, 99);
    }
    pip.mode = 'stand';
    pip.anim.excite = 0.6;
    pip.faceToward(b.pos.x, b.pos.z);
    pip.lookAtPoint(b.pos.x, b.pos.z, -0.25);
    if (c.t > 1.4) {
      this.chase = null;
      return undefined;
    }
    return null;
  }

  // ---- steady: at his shoulder ----
  _beside(dt, P, pip, fwd, dist, pSpeed, dryside) {
    const pp = P.pos;
    const me = pip.pos;
    const left = { x: fwd.z, z: -fwd.x };
    this.flipT = (this.flipT || 0) + dt;
    // is he turning? (the dry side is never switched mid-turn)
    let dh = P.heading - (this._ph ?? P.heading);
    dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    this._ph = P.heading;
    this.turnW = damp(this.turnW, Math.abs(dh) / Math.max(dt, 1e-3), 10, dt);
    const turning = this.turnW > 0.9;
    if (dryside) {
      // the dry side only changes when it clearly should (hysteresis in distance and in time), never mid-turn
      const S = L.sprinkler;
      const dot = left.x * (pp.x - S.x) + left.z * (pp.z - S.z);
      if (Math.abs(dot) > 0.7 && (dot > 0 ? 1 : -1) !== this.sgn && this.flipT > 2.2 && !turning) {
        this.sgn = dot > 0 ? 1 : -1;
        this.flipT = 0;
      }
    } else if (turning && pSpeed < 1.5 && dist < 1.45 && this.g.input.order) {
      // Wait for the shoulder to finish coming around. Chasing a
      // turning target makes her spin against his chest on a retap.
      pip.mode = 'stand';
      pip.face(P.heading);
      return null;
    } else if ((left.x * (me.x - pp.x) + left.z * (me.z - pp.z)) * this.sgn < -.16) {
      // On a U-turn his other shoulder comes to her. Keeping an
      // arbitrary side sent Pip two body lengths past his tail and back.
      this.sgn *= -1;
      this.goRound = false;
    }
    // (when he has sat down, steady Pip sits right up against him and leans: touching, not just near)
    const seated = !dryside && this.idleT > 0.6 && P.anim.sit + P.anim.lie > 0.6 && P.supportY === null;
    const off = dryside ? 0.8 : seated ? P.dims.bodyW * 0.95 + pip.dims.bodyW * 0.95 + 0.02 : 0.68;
    // First she follows the shoulder. By Summer she can match his
    // stride, a nose in front, without anticipating a turn into him.
    const reach = dryside || turning ? -.05 : -.05 + (pip.rig.age * .86 - .18) * smoothstep(.4, 2, pSpeed);
    let tx = pp.x + left.x * this.sgn * off + fwd.x * reach;
    let tz = pp.z + left.z * this.sgn * off + fwd.z * reach;
    const tight = !dryside && pSpeed < .25 && !pip.nav.isReachable(tx, tz);
    if (tight) {
      // A nearest cell alone can be inside Phoebus (particularly at
      // the sprinkler). Tuck back along his flank before snapping.
      tx -= .64 * fwd.x;
      tz -= .64 * fwd.z;
      if (!pip.nav.isReachable(tx, tz)) {
        const q = pip.nav.nearestReachable(tx, tz, this._nearShoulder ||= {});
        tx = q.x;
        tz = q.z;
      }
    }
    const d = Math.hypot(tx - me.x, tz - me.z);
    // which side of him is she on right now? if it is the wrong one, go round his tail end (never through him)
    const sd = (left.x * (me.x - pp.x) + left.z * (me.z - pp.z)) * this.sgn;
    const near = Math.hypot(me.x - pp.x, me.z - pp.z) < 3.3;
    // only go round when the straight way to her spot would actually cut through his body or tail
    let blocked = false;
    if (near && !this.goRound && sd < -0.12) {
      blocked = segSegDist(me.x, me.z, tx, tz, pp.x + fwd.x * 0.55, pp.z + fwd.z * 0.55, pp.x - fwd.x * 1.4, pp.z - fwd.z * 1.4) < 0.46;
    }
    this.goRound = near && (this.goRound ? sd < 0.12 : blocked);
    if (this.goRound) {
      pip.mode = 'stand';
      // out past the tail tip on her own side first, then across behind him, then up to her spot
      const behind = -(fwd.x * (me.x - pp.x) + fwd.z * (me.z - pp.z));
      const cur = sd < 0 ? -this.sgn : this.sgn; // lateral side she is on now
      const lat = behind < 1.9 ? cur * 0.55 : this.sgn * 0.45;
      const via = this.g.collision.nearestFree(pp.x - fwd.x * 2.15 + left.x * lat, pp.z - fwd.z * 2.15 + left.z * lat, 0.62); // never round a corner of the scenery
      return this._w(via.x, via.z, Math.min(6.2, pSpeed * 1.05 + 3.2), 0.12, 99);
    }
    // (against him already, even if not on the exact spot: his body is in the way of the rest; she sits where she is)
    const against = seated && d < 0.45 && this.g.tender && this.g.tender.gap() < 0.05;
    // Beside a wall the snapped spot can leave room for a flank yet
    // no room for a muzzle to turn in. Settle parallel where she is.
    const alongside = !dryside && !seated && sd > .46 && (tight ? dist < 1.25 : dist < 1.08 && d < .45);
    if ((d < (pip.mode === 'sit' ? .25 : .16) || against || alongside) && this.idleT > 0.3) {
      // Pivot on four paws first. A seated turn rotates the haunches
      // and both planted paws across the ground like a turntable.
      pip.face(P.heading);
      const settled = Math.abs(angDiff(pip.heading, P.heading)) < .005 && pip.speed < .24;
      pip.mode = settled ? 'sit' : 'stand';
      if (settled) pip.anim.lean = seated ? -1.7 * this.sgn : -this.sgn;
      if (seated) pip.lookAtPoint(pp.x, pp.z, -0.3); // (and she looks up at him)
      return null;
    }
    pip.mode = 'stand';
    if (d < 0.14) {
      pip.face(P.heading);
      return null;
    }
    // The moving target cache tolerates 35 cm drift. Sitting needs
    // 16 cm precision, so take one fresh line as his shoulder settles.
    if (this.idleT > 0 && d < .7 && pip.pathGoal && Math.hypot(pip.pathGoal.x - tx, pip.pathGoal.z - tz) > .06)
      pip.pathPts = null;
    const speed = Math.min(6.2, pSpeed * 1.05 + d * 4.5);
    return this._w(tx, tz, speed, 0.08, 5);
  }

  // ---- bold: bounds out in front, short bursts, circles back ----
  _ahead(dt, P, pip, fwd, dist, pSpeed) {
    const pp = P.pos;
    const me = pip.pos;
    const g = this.g;
    if (pSpeed > 0.5) {
      const v = norm(P.vel.x, P.vel.z);
      this.dirV.x += (v.x - this.dirV.x) * Math.min(1, dt * 4);
      this.dirV.z += (v.z - this.dirV.z) * Math.min(1, dt * 4);
    } else if (g.goal.pos && Math.hypot(g.goal.pos.x - pp.x, g.goal.pos.z - pp.z) > 1.2) {
      const v = norm(g.goal.pos.x - pp.x, g.goal.pos.z - pp.z);
      this.dirV.x += (v.x - this.dirV.x) * Math.min(1, dt * 3);
      this.dirV.z += (v.z - this.dirV.z) * Math.min(1, dt * 3);
    } else {
      this.dirV.x += (fwd.x - this.dirV.x) * Math.min(1, dt * 3);
      this.dirV.z += (fwd.z - this.dirV.z) * Math.min(1, dt * 3);
    }
    const dv = norm(this.dirV.x, this.dirV.z);
    const mk = (r) => g.collision.nearestFree(pp.x + dv.x * r, pp.z + dv.z * r, pip.radius);

    // Don't retrace the last few steps just to hit an exact mark.
    // After a burst there's a little spring left, then the paws settle.
    if (this.idleT > 0.45) {
      const t = mk(1.5);
      const d = Math.hypot(t.x - me.x, t.z - me.z);
      if (d > 0.35 && (dist > 2.6 || dist < 1.16 || (me.x - pp.x) * dv.x + (me.z - pp.z) * dv.z < .3)) {
        pip.mode = 'stand';
        pip.anim.excite = 1;
        return this._w(t.x, t.z, 4.6, 0.2, 4);
      }
      pip.anim.bounce = (1 - .8 * pip.rig.age) * smoothstep(1.57, .68, this.idleT);
      pip.anim.excite = .28 + .7 * pip.anim.bounce;
      waitFacing(pip, pp, false, -.18 * (1 - pip.rig.age));
      return null;
    }

    pip.mode = 'stand';
    pip.anim.excite = 0.6;
    if (dist > 6.2 && this.sub !== 'return') {
      this.sub = 'return';
      this.t = 0;
    }
    if (this.sub === 'return') {
      // circle back: aim for a point off to one side of Phoebus so she arcs around
      const side = this.sgn;
      const t = mk(0.5);
      const px = t.x + -dv.z * side * 1.8;
      const pz = t.z + dv.x * side * 1.8;
      const f = g.collision.nearestFree(px, pz, pip.radius);
      if (dist < 2.6 || this.t > 3) {
        this.sub = 'burst';
        this.t = 0;
        this.sgn = -this.sgn;
      }
      return this._w(f.x, f.z, 6.0, 0.3, 3);
    }
    if (this.sub === 'burst') {
      const t = mk(3.4);
      const d = Math.hypot(t.x - me.x, t.z - me.z);
      // already out in front of him? just wait for him
      const ahead = (me.x - pp.x) * dv.x + (me.z - pp.z) * dv.z;
      if (d < 0.7 || this.t > 1.4 || ahead > 3.0) {
        this.sub = 'pause';
        this.t = 0;
        this.pauseDur = rand(0.35, 0.9);
      }
      return this._w(t.x, t.z, 5.8, 0.3, 2.5);
    }
    // pause: look back, little bounces, then off again
    pip.anim.bounce = .55 * (1 - pip.rig.age);
    waitFacing(pip, pp, false, -.12, this.t < .22);
    if (this.t > this.pauseDur) {
      this.sub = 'burst';
      this.t = 0;
    }
    return null;
  }

  // ---- gentle: a few lengths behind, stops to look at things, trots to catch up ----
  _pace(dt, P, pip, dist, pSpeed, daffodilsOnly) {
    const pp = P.pos;
    const me = pip.pos;
    const g = this.g;
    const growing = daffodilsOnly ? 0 : pip.rig.age;
    const maxFar = 5.4 - growing;

    if (this.sub === 'catchup') {
      pip.mode = 'stand';
      if (dist < 3.3) {
        this.sub = 'follow';
        this.t = 0;
      }
      return this._w(pp.x, pp.z, 4.6, 0.5, 3);
    }

    if (this.sub === 'look') {
      const it = this.interest;
      if (dist > maxFar) {
        this.sub = 'catchup';
        pip.look(0, 0);
        return null;
      }
      const d = Math.hypot(it.x - me.x, it.z - me.z);
      if (d > 0.3 && this.t < 2.5) {
        pip.mode = 'stand';
        return this._w(it.x, it.z, 1.7, 0.25, 3);
      }
      pip.mode = 'stand';
      const lx = it.lookX ?? it.x + (it.x - me.x);
      pip.faceToward(lx, it.z);
      pip.look(0, 0.7);
      this.lookT = (this.lookT || 0) + dt;
      if (this.lookT > this.lookDuration) {
        this.lookT = 0;
        this.sub = 'follow';
        this.cool = daffodilsOnly ? rand(1.6, 2.6) : rand(4, 7);
        this.visited.set(it.id, performance.now());
        pip.look(0, 0);
      }
      return null;
    }

    // follow
    this.cool -= dt;
    if (dist > maxFar) {
      this.sub = 'catchup';
      return null;
    }
    if (this.cool <= 0) {
      let best = null;
      let bd = 3.3;
      for (const it of g.world.interests) {
        if (daffodilsOnly && it.kind !== 'daffodil') continue;
        if (performance.now() - (this.visited.get(it.id) || -1e9) < 14000) continue;
        const d = Math.hypot(it.x - me.x, it.z - me.z);
        if (d < bd) {
          bd = d;
          best = it;
        }
      }
      if (best) {
        this.interest = best;
        this.sub = 'look';
        this.t = 0;
        this.lookT = 0;
        // Sample once per visit. Rerolling every frame cut the pause
        // shorter the faster the phone was able to draw.
        this.lookDuration = rand(1.5, 2.2) - .75 * growing;
        return null;
      }
      this.cool = 1.2;
    }
    const moving = pSpeed > 0.4;
    const want = moving ? 2.9 - 1.1 * growing : 1.9 - .7 * growing;
    if (dist > want + 0.5) {
      pip.mode = 'stand';
      // aim for a spot on the line toward Phoebus, a few lengths short of him
      const v = norm(me.x - pp.x, me.z - pp.z);
      const tx = pp.x + v.x * want;
      const tz = pp.z + v.z * want;
      const sp = dist > 4.2 ? 3.4 : 2.0;
      return this._w(tx, tz, sp, 0.25, 2.5);
    }
    waitFacing(pip, pp, this.idleT > 1.4, -.17 * (1 - growing));
    return null;
  }

  // ---- dash route: wait at the edge, bolt across when the jet has swept away ----
  safeToBolt(pip, tx, tz) {
    const S = this.g.sprinkler;
    const me = pip.pos;
    const len = Math.hypot(tx - me.x, tz - me.z);
    const v = norm(tx - me.x, tz - me.z);
    for (let tau = 0; tau <= len / 6 + 0.3; tau += 0.1) {
      const s = Math.min(len, 6 * tau);
      if (S.isWet(me.x + v.x * s, me.z + v.z * s, tau + 0.15)) return false;
    }
    return true;
  }

  _dash(dt, P, pip, dist) {
    const g = this.g;
    const pp = P.pos;
    const me = pip.pos;
    const S = L.sprinkler;
    if (this.sub === 'wait') {
      pip.mode = 'stand';
      pip.anim.bounce = 0.5;
      pip.anim.excite = 1;
      pip.faceToward(me.x, L.band.z1 + 3);
      pip.look(0, 0.1);
      if (me.z > L.band.z0 + 0.5) {
        // not at the edge yet (e.g. she was scripted elsewhere): walk back
        return this._w(me.x, L.band.z0 - 0.4, 3.5, 0.2, 3.5);
      }
      if (this.t > 0.6) {
        // try her own lane first, then either side of the sprinkler (the jet rests at one end, so one side is clear)
        const tz = L.band.z1 + 1.1;
        const own = Math.abs(me.x - S.x) < 1.0 ? S.x + (me.x < S.x ? -1.2 : 1.2) : me.x;
        for (const lane of [own, S.x - 1.4, S.x + 1.4]) {
          if (this.safeToBolt(pip, lane, tz)) {
            this.sub = 'bolt';
            this.lane = lane;
            this.t = 0;
            break;
          }
        }
      }
      return null;
    }
    if (this.sub === 'bolt') {
      pip.mode = 'stand';
      pip.anim.excite = 1;
      const tz = L.band.z1 + 1.1;
      if (me.z >= tz - 0.3 || this.t > 4) {
        this.sub = 'done';
        this.t = 0;
      }
      return this._w(this.lane, tz, 6.4, 0.2, 8);
    }
    // done: wait on the far side, bouncing, facing Phoebus
    pip.mode = 'stand';
    pip.anim.bounce = 0.8;
    pip.anim.excite = 1;
    pip.faceToward(pp.x, pp.z);
    pip.lookAtPoint(pp.x, pp.z);
    return null;
  }
}
