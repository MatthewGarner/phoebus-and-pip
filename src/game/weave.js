import { Vector3 } from 'three';
import * as story from '../story/summer.js';
import { snd } from './sound.js';
import { clamp } from '../util/geo.js';

// The Weave. A tap near the human gets their attention, just as it will
// for Pip at the rescue. The first pass is Phoebus's. Pip tries the other
// foot, trips on her own and gets a much bigger response.
export const WEAVE = {
  W: { x: 0.7, z: -5.4 }, // where the legs wander off to and stop (clear of the washing line)
  B: { x: -0.4, z: -8.7 }, // the bowl spot, near the back door
  door: { x: 0, z: -11.3 },
};

export function runWeave(g, W) {
  const { phoebus, pip, cam, ui } = g;
  const H = g.human;
  const WP = WEAVE;
  const st = (g.weave = { active: true, k: 0, s: 0, busy: false, pipIn: false, idle: 0, taps: 0, passes: 0, waiting: false, done: false, hits: 0, lastSign: 1, barks: 0, log: [] });
  const anchor = { getWorld: (out) => out.set(H.pos.x, 1.85, H.pos.z) };
  const driftHeading = Math.atan2(WP.W.x - WP.B.x, WP.W.z - WP.B.z);
  g.humanAnchor = anchor;

  // ---- the human's voice: a bark over the legs (not a dialogue sheet: the player keeps control)
  const bark = (i) => {
    const l = story.weave.barks[i];
    if (!l) return;
    st.barks++;
    snd.voice('human', l.text, { cps: Math.max(10, l.text.length / 1.6), volume: 0.5 });
    ui.bubbles.show(anchor, l.text, { kind: 'speech', who: 'human' });
  };

  // ---- paths: a cat follows a smooth curve through a list of points without stopping at each one (pure pursuit on a Catmull-Rom spline)
  function drive(c, pts, speed, cb, endTol = 0.15) {
    return new Promise((res) => {
      // (a point inside a plot, a lounger or the washing line moves to the nearest place a cat can stand)
      const free = pts.map((q) => {
        if (!c.nav || c.nav.isReachable(q.x, q.z)) return q;
        const f = c.nav.nearestReachable(q.x, q.z, { x: 0, z: 0 });
        return { x: f.x, z: f.z };
      });
      const ctl = [{ x: c.pos.x, z: c.pos.z }, ...free];
      const P = (i) => ctl[clamp(i, 0, ctl.length - 1)];
      const sm = [];
      const ctlAt = []; // sample index of each control point
      for (let i = 0; i < ctl.length - 1; i++) {
        const p0 = P(i - 1);
        const p1 = P(i);
        const p2 = P(i + 1);
        const p3 = P(i + 2);
        const n = Math.max(2, Math.ceil(Math.hypot(p2.x - p1.x, p2.z - p1.z) / 0.06));
        for (let k = 0; k < n; k++) {
          const t = k / n;
          const t2 = t * t;
          const t3 = t2 * t;
          const f = (a, b, cc, d) => 0.5 * (2 * b + (-a + cc) * t + (2 * a - 5 * b + 4 * cc - d) * t2 + (-a + 3 * b - 3 * cc + d) * t3);
          sm.push({ x: f(p0.x, p1.x, p2.x, p3.x), z: f(p0.z, p1.z, p2.z, p3.z) });
        }
        ctlAt[i + 1] = sm.length;
      }
      sm.push({ x: ctl[ctl.length - 1].x, z: ctl[ctl.length - 1].z });
      const arc = [0];
      for (let i = 1; i < sm.length; i++) arc[i] = arc[i - 1] + Math.hypot(sm[i].x - sm[i - 1].x, sm[i].z - sm[i - 1].z);
      c.goTo(sm[Math.min(8, sm.length - 1)].x, sm[Math.min(8, sm.length - 1)].z, { ghost: true, speed, tol: 0.08, arrive: 6 });
      const task = c.task;
      let k = 0;
      let cbi = 1;
      const look = clamp(speed * 0.4, 0.45, 1.2);
      let lx = c.pos.x;
      let lz = c.pos.z;
      let lt = g.time;
      const done = () => {
        res();
        return true;
      };
      g.watchers.push({
        fn: () => {
          if (!c.task || c.task !== task) return done(); // (the final arrival, or someone else took the cat over)
          task.t = 0;
          // never pinned: a cat that has gone nowhere for a couple of seconds (something in the way) gives the path up and the scene goes on
          if (Math.hypot(c.pos.x - lx, c.pos.z - lz) > 0.06) {
            lx = c.pos.x;
            lz = c.pos.z;
            lt = g.time;
          } else if (g.time - lt > 1.3) {
            c.cancelTask();
            return done();
          }
          const d = (i) => Math.hypot(c.pos.x - sm[i].x, c.pos.z - sm[i].z);
          while (k < sm.length - 1 && d(k + 1) <= d(k)) k++;
          while (cb && cbi < ctl.length && k >= ctlAt[cbi] - 1) cb(cbi - 1), cbi++;
          let kc = k;
          while (kc < sm.length - 1 && arc[kc] < arc[k] + look) kc++;
          task.x = sm[kc].x;
          task.z = sm[kc].z;
          task.speed = speed;
          if (kc >= sm.length - 1) {
            task.tol = endTol;
            task.arrive = 3.4;
          } else {
            task.tol = 0.02;
            task.arrive = 8;
          }
          return false;
        },
        res: () => {},
      });
    });
  }

  // a route that does not run through the legs
  const around = (from, to, clear = 1.05) => {
    const hx = H.pos.x;
    const hz = H.pos.z;
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const l2 = dx * dx + dz * dz || 1;
    const u = clamp(((hx - from.x) * dx + (hz - from.z) * dz) / l2, 0, 1);
    const px = from.x + dx * u;
    const pz = from.z + dz * u;
    const d = Math.hypot(hx - px, hz - pz);
    if (d >= clear) return [to];
    let nx = px - hx;
    let nz = pz - hz;
    let nl = Math.hypot(nx, nz);
    if (nl < 0.05) {
      nx = -dz;
      nz = dx;
      nl = Math.hypot(nx, nz) || 1;
    }
    return [{ x: hx + (nx / nl) * (clear + 0.3), z: hz + (nz / nl) * (clear + 0.3) }, to];
  };

  // A generous hit along the shins as well as the ground at their feet.
  // Taps elsewhere move Phoebus but the distracted human stays put.
  const foot = new Vector3();
  function nearLegs(p, px, py) {
    if (p && Math.hypot(p.x - H.pos.x, p.z - H.pos.z) < 2) return true;
    for (const y of [.15, .5, .9]) {
      foot.set(H.pos.x, y, H.pos.z).project(g.camera);
      const x = (.5 + .5 * foot.x) * innerWidth;
      const sy = (.5 - .5 * foot.y) * innerHeight;
      if (Math.hypot(px - x, py - sy) < 62) return true;
    }
    return false;
  }

  async function regainAttention() {
    st.waiting = true;
    let tap;
    g.input.override = (p, px, py) => {
      if (!st.waiting || tap) return;
      st.taps++;
      if (nearLegs(p, px, py)) {
        tap = p ? { x: p.x, z: p.z } : { x: H.pos.x, z: H.pos.z };
        st.lesson = st.wandered ? 'ahead' : st.idle > 3 ? 'pace' : 'beside';
        return;
      }
      if (!p) return;
      st.wandered = true;
      const dx = p.x - H.pos.x, dz = p.z - H.pos.z;
      const scale = Math.min(1, 3.6 / Math.hypot(dx, dz));
      phoebus.goTo(H.pos.x + dx * scale, H.pos.z + dz * scale, { speed: 3.5, tol: .18 });
      pip.lookAtPoint(H.pos.x, H.pos.z, -.1);
    };
    g.weaveTap = (x, z) => g.input.override?.({ x: x ?? H.pos.x, z: z ?? H.pos.z });
    await W(g.waitFor(() => {
      const before = st.idle;
      st.idle = g.time - st.t0;
      if (before < 4 && st.idle >= 4 && !tap) {
        pip.faceToward(H.pos.x, H.pos.z);
        pip.play('squeak', { dur: .85 });
        snd.sfx('pipSqueak', { volume: .7 });
        g.stage.puffAt(pip, .2);
        H.stepOver();
      }
      // No hit or speed requirement. Given time Phoebus shows her.
      return !!tap || st.idle > 10;
    }));
    st.waiting = false;
    g.input.override = null;
    g.weaveTap = null;
    pip.look(0, 0);
    phoebus.cancelTask();
    if (!tap) st.auto = 1;
    return tap;
  }

  function legReach(Fx, Fz) {
    let reach = 0.2;
    for (const q of H.spheres()) if (q.y < 1.0) reach = Math.max(reach, (q.x - H.pos.x) * Fx + (q.z - H.pos.z) * Fz + q.r);
    return reach;
  }

  // ---- one pass
  async function pass(tap) {
    st.busy = true;
    st.idle = 0;
    ui.hideHint();
    H.setDither(false);
    H.stopWalking();
    H.faceTarget = H.pos.heading;
    const fh = H.pos.heading;
    const Fx = Math.sin(fh);
    const Fz = Math.cos(fh);
    const Rx = Math.cos(fh);
    const Rz = -Math.sin(fh);
    const hx = H.pos.x;
    const hz = H.pos.z;
    const P = (lat, fwd) => ({ x: hx + Rx * lat + Fx * fwd, z: hz + Rz * lat + Fz * fwd });
    // which side he starts from: the side of the legs that was tapped, else the one he is nearer to
    let sg;
    if (tap) sg = (tap.x - hx) * Rx + (tap.z - hz) * Rz >= 0 ? 1 : -1;
    else sg = ((phoebus.pos.x - hx) * Rx + (phoebus.pos.z - hz) * Rz >= 0 ? 1 : -1);
    st.lastSign = sg;
    // how far in front of the pelvis the legs reach (knees, shins, clogs): the pass goes just clear of that
    const fw = legReach(Fx, Fz) + 0.27; // (a body's half-width, and a little air)
    const A = [
      P(sg * 1.5, fw + 0.9), P(sg * 1.4, fw + 0.4), P(sg * 0.95, fw + 0.05), P(sg * 0.4, fw), P(0, fw), P(-sg * 0.4, fw), P(-sg * 0.95, fw + 0.06),
      P(-sg * 1.45, fw + 0.4), P(-sg * 1.1, fw + 0.9), P(-sg * 0.5, fw + 0.6), P(0, fw + 0.5), P(sg * 0.5, fw + 0.52), P(sg * 1.1, fw + 0.7), P(sg * 1.5, fw + 1.1),
    ];
    // run up to the staging point (round the legs), at a trot
    phoebus.express('happy');
    phoebus.look(0, 0);
    const route = around(phoebus.pos, A[0]);
    for (const q of route) await W(drive(phoebus, [q], 3.6));
    phoebus.face(Math.atan2(A[1].x - A[0].x, A[1].z - A[0].z));
    // the pass
    phoebus.express('weave');
    let rubbing = 0;
    const reactAt = 4;
    const catRight = () => {
      const h = phoebus.heading;
      return (H.pos.x - phoebus.pos.x) * Math.cos(h) - (H.pos.z - phoebus.pos.z) * Math.sin(h) >= 0 ? 1 : -1;
    };
    const lean = g.watchers; // (the lean is set every frame while he is close to the legs)
    const leanW = {
      fn: () => {
        const d = Math.hypot(H.pos.x - phoebus.pos.x, H.pos.z - phoebus.pos.z);
        const close = d < 1.15 ? 1 : 0;
        phoebus.anim.lean = close * 1.35 * catRight();
        if (close) phoebus.lookAtPoint(H.pos.x, H.pos.z, 0.25);
        else phoebus.lookTarget = null;
        return !st.busy || rubbing < 0;
      },
      res: () => {},
    };
    lean.push(leanW);
    let reacted = false;
    await W(
      drive(phoebus, A.slice(1), 1.85, (i) => {
        // i is the index of the point just reached (within A.slice(1)): A[i + 1]
        if (i + 1 === reactAt && !reacted) {
          reacted = true;
          react(sg);
        }
        if (i + 1 === 10) snd.sfx('meowShort', { volume: 0.5 });
      })
    );
    if (!reacted) {
      reacted = true;
      react(sg);
    }
    rubbing = -1;
    phoebus.anim.lean = 0;
    phoebus.lookTarget = null;
    phoebus.look(0, 0);
    st.passes++;
  }

  function react(sg) {
    st.hits++;
    const contact = { x: (phoebus.pos.x + H.pos.x) / 2, z: (phoebus.pos.z + H.pos.z) / 2 };
    g.fx.burst(contact.x, 0.55, contact.z, 12, { speed: 2.2, size: 0.06, up: 1.4 });
    g.fx.burst(H.pos.x, 0.9, H.pos.z, 6, { speed: 1.6, size: 0.05, up: 1.8 });
    snd.sfx('boing', { volume: 0.4, pitch: 1.4 });
    if (st.lesson === 'ahead') H.hop();
    else if (st.lesson === 'pace') H.stopShort();
    else H.stumble(sg);
    bark(st.lesson === 'pace' ? 1 : st.lesson === 'ahead' ? 2 : 0);
  }

  // ---- Pip joins in, clumsily
  async function pipJoin() {
    st.pipIn = true;
    st.pipHit = st.hits;
    const fh = H.pos.heading;
    const Fx = Math.sin(fh);
    const Fz = Math.cos(fh);
    const Rx = Math.cos(fh);
    const Rz = -Math.sin(fh);
    const sg = -st.lastSign;
    const hx = H.pos.x;
    const hz = H.pos.z;
    const P = (lat, fwd) => ({ x: hx + Rx * lat + Fx * fwd, z: hz + Rz * lat + Fz * fwd });
    const fwp = legReach(Fx, Fz) + 0.3;
    pip.express('happy');
    pip.mode = 'stand';
    st.at = 'pip route';
    const route = around(pip.pos, P(sg * 1.5, fwp + 0.9));
    for (const q of route) await W(drive(pip, [q], 4.6, null, 0.3));
    st.at = 'pip pass';
    const pts = [P(sg * 1.3, fwp + 0.4), P(sg * 0.7, fwp + 0.08), P(sg * 0.2, fwp)];
    await W(drive(pip, pts, 2.0, null, 0.4));
    st.at = 'pip tumble';
    // she trips on her own paws in front of the shins: the legs hop, and say so
    pip.play('tumble', { dur: 1.7 });
    snd.sfx('squeak', { volume: 0.6 });
    bark(3);
    H.hop();
    g.fx.burst(pip.pos.x, 0.5, pip.pos.z, 12, { speed: 2, size: 0.06 });
    g.fx.burst(H.pos.x, 1.0, H.pos.z, 6, { speed: 1.6, size: 0.05, up: 1.8 });
    await W(g.wait(1.9));
    st.at = 'pip leave';
    pip.express('happy');
    pip.play('hop', { dur: 0.5 });
    await W(drive(pip, [P(sg * 1.1, fwp + 0.6), P(sg * 1.7, fwp + 1.3)], 3.0)); // (back the way she came: Phoebus is waiting on the other side)
  }

  // Lead them to the bowls, just to the side of their path.
  async function lead() {
    const T = WP.B;
    const ahead = { x: T.x + 1, z: T.z - .45 };
    st.at = 'nudge';
    const walk = H.walkTo(T.x, T.z, { speed: 1.15, tol: 0.15 });
    st.walking = true;
    const route = around(phoebus.pos, ahead, 1.15);
    phoebus.express('happy');
    for (const q of route) await W(drive(phoebus, [q], 3.2));
    phoebus.faceToward(T.x, T.z);
    phoebus.look(0.15, 0);
    // (the legs stop short if he is in their way, and go on when he is not: no stalls)
    st.at = 'nudge walk';
    await W(Promise.race([walk, g.wait(9)]));
    st.walking = false;
    if (H.task) H.stopWalking();
    phoebus.express('proud');
    phoebus.look(0, 0);
    phoebus.faceToward(H.pos.x, H.pos.z);
  }

  // ---- the start: the legs come out holding a tin, head for the bowl spot, wander off and stop
  H.show(true);
  H.setPos(0, -12.9, 0);
  H.ignore.clear();
  H.hall(true);
  H.holdTin(true);
  H.turnRate = 2.4;
  // (the camera keeps the legs in the picture with Phoebus)
  cam.glanceFn = (out) => {
    // (the camera pulls 42% of the way toward this point: put it far enough that the legs and Phoebus share the frame)
    if (st.at && st.at.startsWith('pip')) {
      // (Pip's pass: the frame is centred between her and the legs, so her pass is never cropped at the bottom)
      const mx = (pip.pos.x + H.pos.x) / 2;
      const mz = (pip.pos.z + H.pos.z) / 2 + 0.3;
      out.x = phoebus.pos.x + (mx - phoebus.pos.x) / 0.42;
      out.z = phoebus.pos.z + (mz - phoebus.pos.z) / 0.42;
      return;
    }
    const k = 1.3;
    out.x = phoebus.pos.x + (H.pos.x - phoebus.pos.x) * k;
    out.z = phoebus.pos.z + (H.pos.z - phoebus.pos.z) * k;
  };
  return {
    st,
    /** the legs walk out of the door, toward the bowl spot, and veer off to the far side of the lawn and stop (resolves when they have) */
    async emerge() {
      await W(g.wait(0.9));
      await W(H.walkTo(0.35, -9.2, { speed: 1.1, tol: 0.2 }));
      await W(H.walkTo(WP.W.x, WP.W.z, { speed: 1.0, tol: 0.2 }));
      H.setDither(true, { x: WP.W.x, z: WP.W.z, heading: driftHeading });
    },
    async play() {
      st.t0 = g.time;
      await pass(await regainAttention());
      st.k++;
      st.s = 1 / 3;
      // He steps aside so she can try it herself.
      const away = { x: H.pos.x + Math.cos(H.pos.heading) * st.lastSign * 2.2, z: H.pos.z - Math.sin(H.pos.heading) * st.lastSign * 2.2 };
      await W(drive(phoebus, around(phoebus.pos, away), 3.2));
      phoebus.faceToward(H.pos.x, H.pos.z);
      await pipJoin();
      if (st.lesson) g.habits.learn('weave', st.lesson);
      st.s = 2 / 3;
      await lead();
      st.s = 1;
      st.done = true;
      st.t1 = g.time;
      st.busy = false;
    },
    end() {
      st.active = false;
      cam.glanceFn = null;
      g.input.override = null;
    },
  };
}
