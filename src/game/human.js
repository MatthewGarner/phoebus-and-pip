import * as THREE from 'three';
import { GeoBatch, lambert, unit } from '../util/geo.js';
import { angDiff, clamp, damp, lerp } from '../util/geo.js';
import { LAYOUT as L } from '../world/layout.js';
import { catSpheres } from './volumes.js';
import { snd } from './sound.js';
import { createLap, createUpperBody, SINK } from './humanLap.js';

/**
 * THE HUMAN ("A Large One"). Seen from the knees down: two legs in cropped trousers, bare shins, terracotta clogs, with the
 * hem of a jumper fading out at the top of the frame. Feet are planted in the world and step when the body has moved on, so
 * there is no sliding whatever the body does (walk, shuffle, turn on the spot, sidestep, hop, sit). A hand and forearm come
 * in when needed (set down a bowl, scratch a head, lift a kitten).
 *
 * Driving it (game.human, built in main.js):
 *   setPos(x, z, heading)  show(on)  hall(on|false, sec)   the back door (a leaf swinging inward over the dark hall)
 *   walkTo(x, z, { speed, face })    -> Promise (resolves on arrival; the human stops short if a cat is in the way)
 *   stopWalking()  turnTo(heading)  dither(on, anchor)   (shuffle on the spot, undecided)
 *   stopShort()  stumble(sideSign)  hop()  sidestep(sign)  stepOver(cat)   comic reactions, all overlays on whatever it is doing
 *   sitOnStep()  standUp()  sit(on)   (the back step: z -10.95, legs bent, a lap)   lapSpot()
 *   scratch(cat) stopScratch()   a hand on the top of the cat's head behind the ear, rubbing
 *   hand.reach(x, y, z, { side, curl })  hand.hang(side)  hand.hide()   putDownBowl(i, x, z)   holdTin(on)
 * Collision: spheres along both legs (spheres()) against the cats' spheres (separate()), run every frame after the cats move.
 */
const T = 0.62; // thigh
const S = 0.6; // shin
const ANK = 0.1; // ankle height above the sole
const HIPX = 0.19;
const PELV = 1.17; // pelvis height standing
const SKIN = 0xe3b48f;
const TROUSER = 0x4a5f7f;
const CLOG = 0xc2663c;
const SOLE = 0x6b3a22;
const JUMPER = 0xe9d9b4;

const _v = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _DOWN = new THREE.Vector3(0, -1, 0);
const _tmp = new THREE.Vector3();

function fadeMap() {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 64);
  gr.addColorStop(0, '#000'); // top of the cylinder: gone
  gr.addColorStop(0.3, '#000');
  gr.addColorStop(0.72, '#fff');
  gr.addColorStop(1, '#fff');
  g.fillStyle = gr;
  g.fillRect(0, 0, 4, 64);
  const t = new THREE.CanvasTexture(c);
  return t;
}

/** two-bone IK: knee position for a hip and ankle, bending toward `hint` */
function kneeFor(hip, ankle, hint, out, k = 1) {
  const Tk = T * k;
  const Sk = S * k;
  _a.subVectors(ankle, hip);
  let d = _a.length();
  const max = (Tk + Sk) * 0.998;
  const min = Math.abs(Tk - Sk) + 0.02;
  d = clamp(d, min, max);
  _a.normalize();
  const a = (d * d + Tk * Tk - Sk * Sk) / (2 * d);
  const h = Math.sqrt(Math.max(0, Tk * Tk - a * a));
  _b.copy(hint).addScaledVector(_a, -hint.dot(_a));
  if (_b.lengthSq() < 1e-6) _b.set(0, 0, 1);
  _b.normalize();
  out.copy(hip).addScaledVector(_a, a).addScaledVector(_b, h);
  return out;
}

function limbPoint(m, from, to) {
  // a mesh built along -y from its origin, placed at `from`, aimed at `to`
  m.position.copy(from);
  _v.subVectors(to, from).normalize();
  m.quaternion.setFromUnitVectors(_DOWN, _v);
}

export function createHuman(game) {
  const { scene, world } = game;
  const mat = lambert();
  const root = new THREE.Group();
  root.visible = false;
  scene.add(root);

  // ---------- geometry ----------
  const mk = (b, cast = true) => {
    const m = b.mesh(mat, { cast, receive: false });
    return m;
  };
  const thighGeo = () => {
    const b = new GeoBatch();
    b.add(new THREE.CylinderGeometry(0.17, 0.14, T, 18, 1), TROUSER, [0, -T / 2, 0]);
    b.add(unit.sphereMid, TROUSER, [0, 0, 0], [0, 0, 0], [0.17, 0.17, 0.17]);
    b.add(unit.sphereMid, TROUSER, [0, -T, 0], [0, 0, 0], [0.142, 0.142, 0.142]);
    return mk(b);
  };
  const shinGeo = () => {
    const b = new GeoBatch();
    b.add(new THREE.CylinderGeometry(0.14, 0.135, 0.36, 18, 1), TROUSER, [0, -0.18, 0]); // cropped trousers, to mid-calf
    b.add(new THREE.TorusGeometry(0.138, 0.018, 8, 20), 0x3a4c68, [0, -0.36, 0], [Math.PI / 2, 0, 0]); // the turned-up hem
    b.add(new THREE.CylinderGeometry(0.095, 0.066, S - 0.3, 14, 1), SKIN, [0, -(0.3 + (S - 0.3) / 2), 0]);
    b.add(unit.sphereMid, SKIN, [0, -S + 0.02, 0], [0, 0, 0], [0.068, 0.068, 0.068]);
    return mk(b);
  };
  const footGeo = () => {
    const b = new GeoBatch();
    // origin at the ankle; +z is the toe; the sole is ANK below
    b.rbox(0.19, 0.05, 0.5, SOLE, [0, -ANK + 0.025, 0.13], undefined, undefined, 0.02);
    b.add(unit.sphereMid, CLOG, [0, -ANK + 0.1, 0.2], [0, 0, 0], [0.105, 0.075, 0.27]);
    b.add(unit.sphereMid, CLOG, [0, -ANK + 0.09, -0.04], [0, 0, 0], [0.1, 0.09, 0.12]);
    b.add(unit.sphereMid, SKIN, [0, -ANK + 0.14, 0.0], [0, 0, 0], [0.065, 0.045, 0.1]); // the top of the foot, in the clog's mouth
    return mk(b);
  };
  const legs = [-1, 1].map((side) => {
    const o = { side, thigh: thighGeo(), shin: shinGeo(), foot: footGeo() };
    root.add(o.thigh, o.shin, o.foot);
    o.hip = new THREE.Vector3();
    o.knee = new THREE.Vector3();
    o.ankle = new THREE.Vector3();
    o.f = { x: 0, z: 0, y: 0, yaw: 0, pitch: 0, state: 'plant', t: 0, dur: 0.3, from: { x: 0, z: 0, y: 0, yaw: 0 }, to: { x: 0, z: 0, y: 0, yaw: 0 }, lift: 0.1 };
    return o;
  });
  // pelvis (trousers) and the jumper's hem, fading out above
  const pelvis = new THREE.Group();
  root.add(pelvis);
  {
    const b = new GeoBatch();
    b.add(unit.sphereMid, TROUSER, [0, -0.02, 0], [0, 0, 0], [0.4, 0.2, 0.26]);
    pelvis.add(mk(b));
    // the jumper: a soft rounded torso from the hips to about chest height, fading out smoothly toward the top (never a head)
    const prof = [[0.27, -0.06, 1], [0.29, 0.06, 1], [0.275, 0.2, 1], [0.285, 0.38, 1], [0.305, 0.52, 1], [0.3, 0.62, 0.9], [0.275, 0.74, 0.55], [0.235, 0.86, 0.2], [0.17, 0.98, 0]];
    const geo = new THREE.LatheGeometry(prof.map((q) => new THREE.Vector2(q[0], q[1])), 22);
    geo.scale(1, 1, 0.74);
    const pa = geo.getAttribute('position');
    const col = new Float32Array(pa.count * 4);
    const base = new THREE.Color(JUMPER);
    const alphaAt = (y) => {
      for (let i = 0; i < prof.length - 1; i++) if (y <= prof[i + 1][1]) return prof[i][2] + (prof[i + 1][2] - prof[i][2]) * ((y - prof[i][1]) / (prof[i + 1][1] - prof[i][1]));
      return 0;
    };
    for (let i = 0; i < pa.count; i++) {
      const y = pa.getY(i);
      const hem = y < 0.0 ? 0.9 : 1; // a slightly darker rib at the hem
      col[i * 4] = base.r * hem;
      col[i * 4 + 1] = base.g * hem;
      col[i * 4 + 2] = base.b * hem;
      col[i * 4 + 3] = alphaAt(y);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 4));
    const torsoMat = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: false });
    const torso = new THREE.Mesh(geo, torsoMat);
    torso.position.y = 0.0;
    torso.renderOrder = 3;
    pelvis.add(torso);
    pelvis.userData.torso = torso;
  }
  // seated: the upper body (belly, chest, shoulders, collar) and the lap (a sheet of trouser over both thighs that gives under a cat)
  const upper = createUpperBody(pelvis);
  let H_collar = null;
  /** the top of the seated upper body (the roll neck, where the figure is cut off): a close shot keeps it above the frame */
  H_collar = () => {
    upper.mesh.updateWorldMatrix(true, false);
    return [-0.16, 0, 0.16].map((x) => upper.mesh.localToWorld(new THREE.Vector3(x, 1.04, 0)));
  };
  const lap = createLap(root, legs, () => H.k);

  // ---------- arms and hands ----------
  const handBatch = (side) => {
    const b = new GeoBatch();
    b.add(unit.sphereMid, SKIN, [0, 0, 0.0], [0, 0, 0], [0.095, 0.05, 0.11]);
    return mk(b);
  };
  const sleeveMat = new THREE.MeshLambertMaterial({ color: JUMPER, transparent: true, alphaMap: (() => {
    const c = document.createElement('canvas');
    c.width = 4;
    c.height = 32;
    const g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, 32);
    gr.addColorStop(0, '#c8c8c8');
    gr.addColorStop(0.3, '#fff');
    gr.addColorStop(1, '#fff');
    g.fillStyle = gr;
    g.fillRect(0, 0, 4, 32);
    return new THREE.CanvasTexture(c);
  })(), depthWrite: false });
  sleeveMat.userData.fade = sleeveMat.alphaMap;
  const UP = 0.5;
  const FORE = 0.44;
  const arms = [-1, 1].map((side) => {
    const o = { side, on: false, mode: 'hidden', t: 0, w: 0, target: new THREE.Vector3(), tgtGoal: new THREE.Vector3(), curl: 0, curlGoal: 0, hint: new THREE.Vector3(0, -0.3, -1), palm: 1 };
    o.g = new THREE.Group();
    o.g.visible = false;
    // upper arm: a sleeve fading at the shoulder; forearm: bare; hand: palm + four fingers + a thumb
    const upG = new THREE.CylinderGeometry(0.1, 0.085, UP, 12, 1, true);
    upG.translate(0, -UP / 2, 0);
    o.upper = new THREE.Mesh(upG, sleeveMat);
    o.upper.renderOrder = 3;
    const fb = new GeoBatch();
    fb.add(new THREE.CylinderGeometry(0.075, 0.055, FORE, 12, 1), SKIN, [0, -FORE / 2, 0]);
    fb.add(unit.sphereMid, SKIN, [0, -FORE, 0], [0, 0, 0], [0.056, 0.056, 0.056]);
    fb.add(unit.sphereMid, JUMPER, [0, -0.04, 0], [0, 0, 0], [0.09, 0.09, 0.09]); // the rolled cuff
    o.fore = mk(fb);
    o.hand = new THREE.Group();
    o.hand.add(handBatch(side));
    o.fingers = [];
    const fgb = (len) => {
      const b = new GeoBatch();
      b.add(new THREE.CapsuleGeometry(0.0175, len, 4, 8), SKIN, [0, 0, len / 2 + 0.02], [Math.PI / 2, 0, 0]);
      return mk(b, false);
    };
    for (let i = 0; i < 4; i++) {
      const pv = new THREE.Group();
      const x = (i - 1.5) * 0.04;
      pv.position.set(x, 0.0, 0.075 - Math.abs(i - 1.5) * 0.008);
      pv.add(fgb(0.07 - Math.abs(i - 1.5) * 0.008));
      pv.userData.spread = (i - 1.5) * 0.09;
      o.hand.add(pv);
      o.fingers.push(pv);
    }
    const th = new THREE.Group();
    th.position.set(-0.06 * side, 0, 0.0);
    th.rotation.y = -0.7 * side;
    th.add(fgb(0.05));
    th.userData.spread = 0;
    o.hand.add(th);
    o.thumb = th;
    const shb = new GeoBatch();
    shb.add(unit.sphereMid, JUMPER, [0, 0, 0], [0, 0, 0], [0.108, 0.108, 0.108]); // the rounded shoulder, where the sleeve joins the jumper
    o.shoulder = new THREE.Mesh(shb.geometry(), new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.62, depthWrite: false }));
    o.shoulder.renderOrder = 3;
    o.g.add(o.upper, o.fore, o.hand, o.shoulder);
    root.add(o.g);
    return o;
  });

  // ---------- things the hands carry and put down ----------
  const bowlMat = lambert();
  const makeBowl = (R, h, body, rim, food) => {
    const g = new THREE.Group();
    const b = new GeoBatch();
    b.add(new THREE.CylinderGeometry(R, R * 0.72, h, 24, 1), body, [0, h / 2, 0]);
    b.add(new THREE.TorusGeometry(R, h * 0.11, 8, 28), rim, [0, h, 0], [Math.PI / 2, 0, 0]);
    b.add(new THREE.CylinderGeometry(R * 0.78, R * 0.7, h * 0.18, 20, 1), 0x2b2c33, [0, h * 0.2, 0]);
    const m = b.mesh(bowlMat, { cast: true, receive: true });
    const fb = new GeoBatch();
    fb.add(unit.sphereMid, food, [0, 0, 0], [0, 0, 0], [R * 0.78, h * 0.55, R * 0.78]);
    const fm = fb.mesh(bowlMat, { cast: false, receive: false });
    fm.position.y = h * 0.62;
    g.add(m, fm);
    g.userData = { food: fm, R, h, fullY: h * 0.62 };
    g.visible = false;
    scene.add(g);
    return g;
  };
  const bowls = [makeBowl(0.3, 0.15, 0x4f7fb5, 0xf2eee0, 0x7a4a2c), makeBowl(0.21, 0.11, 0xe38ba0, 0xf6efe3, 0x7a4a2c)];
  const tinG = new THREE.Group();
  {
    const b = new GeoBatch();
    b.add(new THREE.CylinderGeometry(0.095, 0.095, 0.12, 18, 1), 0xc8ccd2, [0, 0, 0]);
    b.add(new THREE.CylinderGeometry(0.097, 0.097, 0.07, 18, 1), 0xd8553b, [0, 0, 0]);
    b.add(new THREE.TorusGeometry(0.095, 0.008, 6, 18), 0xe6e8ec, [0, 0.06, 0], [Math.PI / 2, 0, 0]);
    b.add(new THREE.TorusGeometry(0.095, 0.008, 6, 18), 0xe6e8ec, [0, -0.06, 0], [Math.PI / 2, 0, 0]);
    tinG.add(mk(b));
    tinG.visible = false;
    scene.add(tinG);
  }

  // a mug (white, with a handle), held in the left hand in front of the belly
  const mugG = new THREE.Group();
  {
    const b = new GeoBatch();
    b.add(new THREE.CylinderGeometry(0.058, 0.05, 0.1, 14), 0xf2efe6, [0, 0.05, 0]);
    b.add(new THREE.CylinderGeometry(0.048, 0.048, 0.01, 14), 0x6a4630, [0, 0.098, 0]); // the tea
    b.add(new THREE.TorusGeometry(0.03, 0.009, 6, 12, Math.PI), 0xf2efe6, [0.062, 0.052, 0], [0, 0, -Math.PI / 2]);
    mugG.add(mk(b));
    mugG.visible = false;
    scene.add(mugG);
  }

  // ---------- the back door: a leaf that swings in over a dark hall ----------
  const door = new THREE.Group();
  {
    const hall = new THREE.Mesh(new THREE.PlaneGeometry(1.86, 2.5), new THREE.MeshBasicMaterial({ color: 0x1b1612 }));
    hall.position.set(0, 1.25, -11.8);
    hall.renderOrder = 1;
    const hb = new GeoBatch();
    hb.rbox(1.8, 2.48, 0.05, 0x6f8aa3, [0.9, 0, 0], undefined, undefined, 0.012);
    hb.box(1.2, 0.8, 0.02, 0x5e7890, [0.9, 0.55, 0.03]);
    hb.box(1.2, 0.7, 0.02, 0x5e7890, [0.9, -0.5, 0.03]);
    hb.add(unit.sphereLo, 0xe6c15a, [1.5, 0.15, 0.05], [0, 0, 0], [0.06, 0.06, 0.06]);
    const leaf = hb.mesh(lambert(), { cast: false, receive: false });
    const lp = new THREE.Group();
    lp.position.set(-0.9, 1.25, -11.77);
    lp.add(leaf);
    door.add(hall, lp);
    door.userData = { lp, hall };
    door.visible = false;
    scene.add(door);
  }

  // ---------- state ----------
  const H = {
    root, legs, arms, bowls, tin: tinG, door,
    pos: { x: 0, z: -13, heading: 0 }, vel: 0, speed: 0,
    sitW: 0, sitting: false, seat: { x: 0.2, z: -10.95, y: 0.34 },
    task: null, dither: null, ignore: new Set(), blocked: 0, hand: null,
    ev: null, liftY: 0, lean: 0, lurchX: 0, lurchZ: 0, bob: 0, holdingTin: false, scratching: null, standT: 0,
    turnRate: 3.2, shown: false, tinSwing: 0, stepSide: 0, footfalls: 0,
    k: 1, // overall size this frame (1 standing; it grows toward kSeat as the human sits)
    kSeat: 1, // the size seated (the evening sets it: a lap that two cats fit on; the growth is hidden in the sitting down)
  };
  H.open = 0;
  H.doorT = { goal: 0, v: 0 };
  H.lap = lap;
  H.SINK = SINK;
  /** the cloth of the lap at (x, z): its height before any hollow (null off the lap) */
  H.lapTop = (x, z) => lap.topAt(x, z);
  /** a cat settles on the lap (it presses a hollow, which springs as it takes the weight); rest(cat, false) when it gets off */
  H.rest = (cat, on = true) => lap.rest(cat, on);

  H.setPos = (x, z, heading = H.pos.heading) => {
    H.pos.x = x;
    H.pos.z = z;
    H.pos.heading = heading;
    H.vel = 0;
    H.speed = 0;
    H.task = null;
    placeFeet(true);
  };
  H.show = (on) => {
    H.shown = on;
    root.visible = on;
    if (!on) {
      for (const b of bowls) b.visible = false;
      tinG.visible = false;
      mugG.visible = false;
      H.mugOn = false;
    }
  };
  /** the back door: open (true) or shut; the leaf swings in over the dark hall */
  H.hall = (on) => {
    H.doorT.goal = on ? 1 : 0;
  };
  const yAt = (x, z) => world.heightAt(x, z);

  // where each foot wants to be (world), given the body
  const fwd = () => ({ x: Math.sin(H.pos.heading), z: Math.cos(H.pos.heading) });
  const idealFoot = (i, lead) => {
    const f = fwd();
    const side = legs[i].side;
    const rx = Math.cos(H.pos.heading) * side; // heading's right-hand (+x when heading 0) is... (cos h, -sin h)
    const rz = -Math.sin(H.pos.heading) * side;
    const off = 0.2 * H.k;
    const seatAhead = 1.0 * H.k; // (sitting: the feet well forward, so the thighs lie nearly level and make a lap)
    const ahead = lerp(lead * H.k, seatAhead, H.sitW);
    return { x: H.pos.x + rx * off + f.x * ahead, z: H.pos.z + rz * off + f.z * ahead };
  };
  const placeFeet = (snap) => {
    legs.forEach((lg, i) => {
      const p = idealFoot(i, i === 0 ? 0.04 : -0.04);
      const f = lg.f;
      f.x = p.x;
      f.z = p.z;
      f.y = yAt(p.x, p.z);
      f.yaw = H.pos.heading;
      f.state = 'plant';
      f.pitch = 0;
    });
  };

  function startStep(i, tx, tz, dur, lift) {
    const f = legs[i].f;
    f.state = 'swing';
    f.t = 0;
    f.dur = dur;
    f.lift = lift;
    f.from.x = f.x;
    f.from.z = f.z;
    f.from.y = f.y;
    f.from.yaw = f.yaw;
    f.to.x = tx;
    f.to.z = tz;
    f.to.y = yAt(tx, tz);
    f.to.yaw = H.pos.heading;
  }

  // ---------- motion ----------
  H.walkTo = (x, z, o = {}) => {
    if (H.task) H.task.res(false);
    H.dither = null;
    return new Promise((res) => {
      H.task = { x, z, speed: o.speed ?? 1.15, face: o.face ?? null, tol: o.tol ?? 0.12, res, t: 0, free: !!o.free };
    });
  };
  H.stopWalking = () => {
    if (H.task) {
      const t = H.task;
      H.task = null;
      t.res(false);
    }
  };
  H.turnTo = (heading) => {
    H.faceTarget = heading;
  };
  /** shuffle on the spot, undecided: small turns, little steps. `anchor` {x,z} is what it wanders around */
  H.setDither = (on, anchor = null) => {
    if (!on) {
      H.dither = null;
      return;
    }
    H.stopWalking();
    H.dither = { x: anchor ? anchor.x : H.pos.x, z: anchor ? anchor.z : H.pos.z, t: 0, ph: Math.random() * 6, base: anchor && anchor.heading !== undefined ? anchor.heading : H.pos.heading };
  };
  const overlay = (name, dur, data = {}) => {
    H.ev = { name, t: 0, dur, ...data };
    return new Promise((res) => (H.ev.res = res));
  };
  const finishEv = () => {
    const r = H.ev && H.ev.res;
    H.ev = null;
    if (r) r();
  };
  /** the body brakes hard (a cat is suddenly underfoot): a lurch back, arms-out wobble implied by the pelvis */
  H.stopShort = () => {
    H.speed = 0;
    H.vel = 0;
    if (H.task) H.task.hold = 0.6;
    return overlay('short', 0.8);
  };
  /** a stumble to one side (+1 = the human's right) */
  H.stumble = (sign = 1) => overlay('stumble', 1.1, { sign });
  /** both feet leave the ground, briefly */
  H.hop = () => overlay('hop', 0.55);
  /** a quick sidestep (+1 = the human's right) */
  H.sidestep = (sign = 1, dist = 0.5) => {
    const f = fwd();
    const rx = Math.cos(H.pos.heading) * sign;
    const rz = -Math.sin(H.pos.heading) * sign;
    return overlay('side', 0.7, { dx: rx * dist, dz: rz * dist, done: 0 });
  };
  /** lift a foot high over a cat on the ground ahead, and carry on */
  H.stepOver = () => overlay('over', 0.9);

  /** put everything away (a chapter starts, a debug skip): hidden, standing, hands away, the door shut */
  H.reset = () => {
    H.stopWalking();
    H.task = null;
    H.dither = null;
    H.ev = null;
    H.sitW = 0;
    H.sitGoal = 0;
    H.sitting = false;
    H.walkBackTo = null;
    H.scratching = null;
    H.bowlHeld = null;
    H.holdingTin = false;
    H.mugOn = false;
    H.mugDown = false;
    H.stroking = null;
    mugG.visible = false;
    H.faceTarget = null;
    H.speed = 0;
    H.ignore.clear();
    H.k = 1;
    H.kSeat = 1;
    H.upperOn = false;
    for (const a of arms) {
      a.mode = 'hidden';
      a.g.visible = false;
    }
    H.doorT.goal = 0;
    H.doorT.v = 0;
    door.visible = false;
    H.show(false);
  };

  // ---------- the back step ----------
  H.sitOnStep = async (x = 0.2, heading = 0) => {
    H.stopWalking();
    H.dither = null;
    H.seat.x = x;
    H.sitting = true;
    H.sitHeading = heading;
    // walk to just in front of the step, turn to face away from it, then lower
    const sz = H.seat.z;
    await H.walkTo(x, sz + 0.9, { speed: 1.0, tol: 0.1 });
    H.faceTarget = heading;
    for (let i = 0; i < 60 && Math.abs(angDiff(H.pos.heading, heading)) > 0.12; i++) await game.wait(0.05);
    // step back onto the seat as the body lowers
    H.walkBackTo = { x, z: sz };
    H.sitGoal = 1;
    for (let i = 0; i < 80 && (H.sitW < 0.97 || H.walkBackTo); i++) await game.wait(0.05);
  };
  H.standUp = async () => {
    H.sitGoal = 0;
    H.sitting = false;
    for (let i = 0; i < 60 && H.sitW > 0.05; i++) await game.wait(0.05);
  };
  /** sit instantly (resume): no walking */
  H.sitNow = (x = 0.2, heading = 0) => {
    H.stopWalking();
    H.dither = null;
    H.seat.x = x;
    H.sitting = true;
    H.sitGoal = 1;
    H.sitW = 1;
    H.k = H.kSeat;
    H.walkBackTo = null;
    H.pos.x = x;
    H.pos.z = H.seat.z;
    H.pos.heading = heading;
    H.faceTarget = heading;
    placeFeet(true);
  };
  /** the lap: where a cat can lie. centre (x,z), height of the thighs' top there */
  H.lapSpot = (along = 0.5, across = 0) => {
    // (a point on the lap: `along` 0 at the hips .. 1 at the knees, `across` metres to the human's right)
    const F = lap.frame;
    if (!F.ok) {
      const f = fwd();
      return { x: H.pos.x + f.x * 0.3, z: H.pos.z + f.z * 0.3, y: 0.62, heading: H.pos.heading, width: 0.72 };
    }
    const x = F.hx + (F.kx - F.hx) * along + F.rx * across;
    const z = F.hz + (F.kz - F.hz) * along + F.rz * across;
    return { x, z, y: lap.topAt(x, z) ?? 0.62, heading: H.pos.heading, width: (F.half + 0.17) * 2 };
  };

  // ---------- the hand ----------
  const sh = (a) => {
    // shoulder world position of arm a (pelvis space: out to the side, up the stub)
    const side = a.side;
    const cx = Math.cos(H.pos.heading + H.pitchYaw) * side * 0.33 * H.k;
    const cz = -Math.sin(H.pos.heading + H.pitchYaw) * side * 0.33 * H.k;
    const lean = H.sitW * 0.0;
    return _tmp.set(H.pos.x + cx + Math.sin(H.pos.heading) * lean, H.pelvisY + (H.pelvisPos ? H.pelvisPos.y - H.pelvisY : 0) + 0.52 * H.k, H.pos.z + cz + Math.cos(H.pos.heading) * lean);
  };
  H.pitchYaw = 0;
  H.collarTop = () => H_collar();
  H.debugArms = arms;
  H.pelvisY = PELV;
  H.hand = {
    /** the hand to (x,y,z) (palm down), from the human's `side` (+1 right, -1 left); curl 0 flat .. 1 fist */
    reach(x, y, z, { side = 1, curl = 0.3, speed = 7, elbow = null } = {}) {
      const a = arms[side > 0 ? 1 : 0];
      if (elbow) a.hint.set(elbow[0], elbow[1], elbow[2]);
      else if (a.hintSet) a.hint.set(0, -0.3, -1);
      a.hintSet = !!elbow;
      const other = arms[side > 0 ? 0 : 1];
      if (a.mode === 'hidden') {
        // it comes down from above: start high over the target
        a.target.set(x, y + 1.1, z);
        a.w = 0;
      }
      a.mode = 'reach';
      a.tgtGoal.set(x, y, z);
      a.curlGoal = curl;
      a.speed = speed;
      a.g.visible = true;
      void other;
      return a;
    },
    hang(side = 1) {
      const a = arms[side > 0 ? 1 : 0];
      a.mode = 'hang';
      a.g.visible = true;
      a.curlGoal = 0.8;
      return a;
    },
    hide(side = 0) {
      for (const a of arms) if ((!side || a.side === side) && a.mode !== 'hidden') {
        a.mode = 'away';
        a.away = 0;
      }
    },
    get active() {
      return arms.some((a) => a.mode !== 'hidden');
    },
  };
  /** a mug in the left hand, held in front of the belly (call holdMug(false) to put it away) */
  H.holdMug = (on) => {
    H.mugOn = on;
    mugG.visible = on;
    if (!on) H.hand.hide(-1);
  };
  /** the left hand sets the mug down at (x, y, z) (on the step beside the human) and leaves it there */
  H.putMugDown = async (x, z, y) => {
    if (!H.mugOn) return;
    H.mugOn = false;
    H.mugDown = true;
    const a = arms[0];
    const p0 = mugG.position.clone();
    const t0 = game.time;
    await game.waitFor(() => {
      const u = Math.min(1, (game.time - t0) / 0.9);
      const e = u * u * (3 - 2 * u);
      // (the mug follows the hand down, in an arc out to the side)
      const mx = lerp(p0.x, x, e);
      const mz = lerp(p0.z, z, e);
      const my = lerp(p0.y, y, e) + Math.sin(Math.PI * e) * 0.08 * H.k;
      H.hand.reach(mx, my + 0.05 * H.k, mz, { side: -1, curl: 0.6, speed: 14 });
      mugG.position.set(mx, my, mz);
      return u >= 1;
    });
    mugG.position.set(x, y, z);
    snd.sfx('plop', { volume: 0.25, pitch: 1.4 });
    H.hand.reach(x, y + 0.4 * H.k, z, { side: -1, curl: 0.2, speed: 6 });
    await game.wait(0.25);
    void a;
  };
  /** the left hand picks the mug up off the step again */
  H.pickUpMug = async () => {
    if (!H.mugDown) return;
    const p = mugG.position.clone();
    H.hand.reach(p.x, p.y + 0.05 * H.k, p.z, { side: -1, curl: 0.6, speed: 9 });
    await game.wait(0.6);
    H.mugDown = false;
    H.mugOn = true;
    await game.wait(0.3);
  };
  H.holdTin = (on) => {
    H.holdingTin = on;
    tinG.visible = on;
    if (on) H.hand.hang(1);
    else H.hand.hide(1);
  };
  /** the hand comes down on the cat's head, behind the ear, and rubs; resolve is immediate, call stopScratch() to end */
  H.scratch = (cat, { side = 1 } = {}) => {
    H.scratching = { cat, side, t: 0 };
    const hp = new THREE.Vector3();
    cat.rig.head.getWorldPosition(hp);
    // (the elbow is lifted high and back so the arm arcs over the cats and the hand comes DOWN onto the head: the whole arm shows against the wall, not inside the cats)
    H.hand.reach(hp.x, hp.y + cat.dims.headR * 1.0 + 0.04, hp.z, { side, curl: 0.15, elbow: [-1.5 * side, 6, 1.5] });
    arms[side > 0 ? 1 : 0].handBig = 1.2;
  };
  /** the hand comes down on the cat's back and strokes it, slowly, from the head toward the tail; stopStroke() lifts it */
  H.stroke = (cat, { side = -1, head = false } = {}) => {
    H.stroking = { cat, side, t: 0, kind: head ? 'head' : 'stroke' };
    const hp = new THREE.Vector3();
    cat.rig.head.getWorldPosition(hp);
    H.hand.reach(hp.x, hp.y + 0.2, hp.z, { side, curl: 0.12, elbow: [-1.5 * side, 6, 1.5] });
    arms[side > 0 ? 1 : 0].handBig = 1.2;
  };
  H.stopStroke = () => {
    if (!H.stroking) return;
    const side = H.stroking.side;
    H.stroking = null;
    arms[side > 0 ? 1 : 0].handBig = 1;
    H.hand.hide(side);
  };
  H.stopScratch = () => {
    H.scratching = null;
    for (const a of arms) a.handBig = 1;
    H.hand.hide();
  };
  /** the forearm sets a bowl down on the ground at (x,z); resolves when it is down and the hand has gone */
  H.putDownBowl = async (i, x, z) => {
    const b = bowls[i];
    const side = H.pos.x > x ? -1 : 1;
    b.visible = true;
    b.userData.food.visible = true;
    b.userData.food.scale.setScalar(1);
    b.userData.food.position.y = b.userData.fullY;
    H.bowlHeld = { b, x, z };
    const y0 = yAt(x, z);
    // up high at the hand, then lowered
    const from = new THREE.Vector3(H.pos.x + Math.sin(H.pos.heading) * 0.5 + side * 0.15, 1.1, H.pos.z + Math.cos(H.pos.heading) * 0.5);
    b.position.copy(from);
    H.hand.reach(from.x, from.y - 0.05, from.z, { side, curl: 0.7, speed: 12 });
    await game.wait(0.45);
    H.bowlHeld.state = 'lowering';
    H.hand.reach(x, y0 + b.userData.h + 0.1, z, { side, curl: 0.7, speed: 5 });
    await Promise.race([game.waitFor(() => arms[side > 0 ? 1 : 0].w > 0.9 && Math.hypot(b.position.x - x, b.position.z - z) < 0.06), game.wait(3.5)]);
    snd.sfx('plop', { volume: 0.5 });
    H.bowlHeld = null;
    b.position.set(x, y0, z);
    H.hand.reach(x, y0 + 0.55, z, { side, curl: 0.0, speed: 6 });
    await game.wait(0.35);
    H.hand.hide();
  };
  H.bowlPos = (i) => bowls[i].position;

  // ---------- spheres (collision) ----------
  const sph = [];
  H.spheres = () => {
    let n = 0;
    const put = (x, y, z, r) => {
      const o = sph[n] || (sph[n] = { x: 0, y: 0, z: 0, r: 0 });
      o.x = x; o.y = y; o.z = z; o.r = r;
      n++;
    };
    for (const lg of legs) {
      const seg = (p, q, r0, r1, k) => {
        for (let j = 0; j <= k; j++) {
          const u = j / k;
          put(lerp(p.x, q.x, u), lerp(p.y, q.y, u), lerp(p.z, q.z, u), lerp(r0, r1, u));
        }
      };
      const K = H.k;
      seg(lg.hip, lg.knee, 0.17 * K, 0.14 * K, 3);
      seg(lg.knee, lg.ankle, 0.14 * K, 0.085 * K, 3);
      const f = lg.f;
      const fx = Math.sin(f.yaw);
      const fz = Math.cos(f.yaw);
      for (const d of [-0.04, 0.12, 0.28]) put(lg.ankle.x + fx * d * K, f.y + 0.1 * K, lg.ankle.z + fz * d * K, 0.1 * K);
    }
    put(H.pos.x, H.pelvisY, H.pos.z, 0.3 * H.k);
    put(H.pos.x, H.pelvisY + 0.35 * H.k, H.pos.z, 0.3 * H.k);
    sph.length = n;
    return sph;
  };
  const csA = [];
  /** push a cat horizontally until none of its spheres overlap the human's. Returns the deepest overlap found before correcting */
  H.separateCat = (cat) => {
    if (!H.shown || !root.visible || H.ignore.has(cat) || cat.visibleScale < 0.99) return 0;
    let worst = 0;
    const hs = H.spheres();
    for (let it = 0; it < 6; it++) {
      cat.root.updateMatrixWorld(true);
      catSpheres(cat, csA);
      let best = 0;
      let bx = 0;
      let bz = 0;
      let by = 0;
      for (const a of csA) {
        for (const b of hs) {
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const dz = a.z - b.z;
          const pen = a.r + b.r - Math.hypot(dx, dy, dz);
          if (pen > best) {
            best = pen;
            bx = dx;
            bz = dz;
            by = dy;
          }
        }
      }
      worst = Math.max(worst, best);
      if (best < 0.003) break;
      let l = Math.hypot(bx, bz);
      if (l < 1e-4) {
        bx = cat.pos.x - H.pos.x;
        bz = cat.pos.z - H.pos.z;
        l = Math.hypot(bx, bz) || 1;
      }
      const R = best + Math.hypot(bx, by, bz);
      const need = Math.sqrt(Math.max(R * R - by * by, 0)) - l + 0.004;
      // (a cat with something solid behind her is not shoved into it: the legs give way to her instead, for a moment)
      const col = cat.col;
      const r0 = cat.radius * 0.85;
      if (col && col.blocked && col.blocked(cat.pos.x + (bx / l) * need, cat.pos.z + (bz / l) * need, r0) && !col.blocked(cat.pos.x, cat.pos.z, r0)) {
        H.yieldT = 0.6;
        break;
      }
      cat.pos.x += (bx / l) * need;
      cat.pos.z += (bz / l) * need;
      cat.root.position.x = cat.pos.x;
      cat.root.position.z = cat.pos.z;
    }
    return worst;
  };
  H.separate = () => {
    if (!root.visible) return 0;
    let w = 0;
    for (const c of game.cats) w = Math.max(w, H.separateCat(c));
    return w;
  };
  /** gap from a point to the nearest human volume (negative = inside) */
  H.gapTo = (x, y, z, r = 0) => {
    let best = 1e9;
    for (const s of H.spheres()) best = Math.min(best, Math.hypot(x - s.x, y - s.y, z - s.z) - s.r - r);
    return best;
  };

  // ---------- the cat in the way ----------
  const blockedBy = () => {
    // a cat in the lane ahead of the legs
    const f = fwd();
    const reach = 0.55 + H.speed * 0.5;
    for (const c of game.cats) {
      if (H.ignore.has(c) || c.visibleScale < 0.9) continue;
      const rx = c.pos.x - H.pos.x;
      const rz = c.pos.z - H.pos.z;
      const ahead = rx * f.x + rz * f.z;
      const lat = Math.abs(rx * f.z - rz * f.x);
      const reachC = c.dims.bodyW + 0.18;
      if (ahead > 0.05 && ahead < reach + c.dims.bodyL * 0.7 + 0.3 && lat < 0.34 + reachC * 0.8) return c;
    }
    return null;
  };
  H.blockedBy = blockedBy;

  // ---------- per frame ----------
  H.update = (dt) => {
    if (!H.shown) return;
    // the door
    {
      const D = H.doorT;
      const g = door;
      D.v = damp(D.v, D.goal, 4.2, dt);
      if (Math.abs(D.v - D.goal) < 0.002) D.v = D.goal;
      g.visible = D.v > 0.001 || D.goal > 0;
      g.userData.lp.scale.x = Math.max(0.04, 1 - D.v * 0.97);
      g.userData.lp.visible = D.v < 0.995;
      H.open = D.v;
    }
    const wasStep = [legs[0].f.state, legs[1].f.state];
    const ev = H.ev;
    // --- body steering
    let want = 0;
    let tx = null;
    let tz = null;
    const t = H.task;
    if (t) {
      t.t += dt;
      tx = t.x;
      tz = t.z;
      const dx = tx - H.pos.x;
      const dz = tz - H.pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < t.tol) {
        H.task = null;
        if (t.face !== null) H.faceTarget = t.face;
        t.res(true);
      } else {
        H.faceTarget = Math.atan2(dx, dz);
        const turnErr = Math.abs(angDiff(H.pos.heading, H.faceTarget));
        want = t.speed * clamp(1 - turnErr / 1.3, 0, 1) * clamp(dist / 0.5, 0.35, 1);
        const hold = (t.hold = Math.max(0, (t.hold || 0) - dt));
        const blk = !t.free ? blockedBy() : null;
        H.blocked = blk ? 1 : 0;
        if (blk || hold > 0) {
          want = 0;
          if (blk && H.speed > 0.35 && !H.ev) H.stopShort();
        }
      }
    } else if (H.dither) {
      // shuffle: undecided heading, small drifts around the anchor
      const d = H.dither;
      d.t += dt;
      H.faceTarget = d.base + Math.sin(d.t * 0.9 + d.ph) * 0.9 + Math.sin(d.t * 2.3) * 0.25;
      const ax = d.x + Math.sin(d.t * 0.8 + d.ph) * 0.13;
      const az = d.z + Math.cos(d.t * 0.6 + d.ph) * 0.1;
      H.pos.x += (ax - H.pos.x) * Math.min(1, dt * 1.8);
      H.pos.z += (az - H.pos.z) * Math.min(1, dt * 1.8);
    }
    if (H.yieldT > 0) {
      // (giving way to a cat that has nowhere to go: they stop, and wait for her to move)
      H.yieldT -= dt;
      want = 0;
    }
    H.speed = damp(H.speed, want, want > H.speed ? 3.2 : 9, dt);
    if (H.speed < 0.02) H.speed = 0;
    if (H.faceTarget !== undefined && H.faceTarget !== null) {
      const ad = angDiff(H.pos.heading, H.faceTarget);
      const m = H.turnRate * (H.sitW > 0.3 ? 0.4 : 1) * dt;
      H.pos.heading += clamp(ad, -m, m);
    }
    if (H.speed > 0) {
      H.pos.x += Math.sin(H.pos.heading) * H.speed * dt;
      H.pos.z += Math.cos(H.pos.heading) * H.speed * dt;
    }
    // --- seat
    H.sitGoal = H.sitGoal ?? 0;
    if (H.walkBackTo && H.sitGoal > 0) {
      // back onto the seat (backwards) as the body lowers
      const dx = H.walkBackTo.x - H.pos.x;
      const dz = H.walkBackTo.z - H.pos.z;
      const l = Math.hypot(dx, dz);
      if (l < 0.03) {
        H.walkBackTo = null;
        H.pos.x = H.seat.x;
        H.pos.z = H.seat.z;
      } else {
        const sp = Math.min(l, 0.55 * dt);
        H.pos.x += (dx / l) * sp;
        H.pos.z += (dz / l) * sp;
      }
    }
    if (H.sitGoal === 0 && H.sitW > 0 && !H.sitting && H.pos.z < H.seat.z + 0.5 && !H.task) {
      // standing up: move forward off the step
      H.pos.z += Math.min(0.5 * dt, 0.5);
    }
    const sitSpeed = H.sitGoal > H.sitW ? 0.9 : 1.2;
    H.sitW = clamp(H.sitW + clamp(H.sitGoal - H.sitW, -sitSpeed * dt, sitSpeed * dt), 0, 1);
    H.k = 1 + (H.kSeat - 1) * H.sitW * H.sitW * (3 - 2 * H.sitW);

    // --- overlays
    let ox = 0;
    let oz = 0;
    let oy = 0;
    let pitch = 0;
    let roll = 0;
    let swing = 0;
    let liftIdx = -1;
    let liftAmt = 0;
    if (ev) {
      ev.t += dt;
      const u = clamp(ev.t / ev.dur, 0, 1);
      const bell = Math.sin(u * Math.PI);
      if (ev.name === 'short') {
        pitch = -0.2 * Math.sin(Math.min(1, u * 3) * Math.PI * 0.5) * (1 - smooth(0.35, 1, u));
        roll = Math.sin(u * 11) * 0.06 * (1 - u);
        oy = -0.03 * bell;
      } else if (ev.name === 'stumble') {
        const s = ev.sign;
        const rx = Math.cos(H.pos.heading) * s;
        const rz = -Math.sin(H.pos.heading) * s;
        const k = Math.sin(Math.min(1, u * 1.6) * Math.PI * 0.5) * (1 - smooth(0.55, 1, u));
        ox = rx * 0.22 * k;
        oz = rz * 0.22 * k;
        roll = -s * 0.2 * k + Math.sin(u * 17) * 0.05 * (1 - u);
        pitch = 0.12 * bell;
        if (!ev.stepped && u > 0.1) {
          ev.stepped = true;
          const i = s > 0 ? 1 : 0;
          const q = idealFoot(i, 0.1);
          if (legs[i].f.state === 'plant') startStep(i, q.x + rx * 0.2, q.z + rz * 0.2, 0.22, 0.2);
        }
        if (!ev.stepped2 && u > 0.45) {
          ev.stepped2 = true;
          const i = s > 0 ? 0 : 1;
          const q = idealFoot(i, 0.12);
          if (legs[i].f.state === 'plant') startStep(i, q.x + rx * 0.1, q.z + rz * 0.1, 0.22, 0.14);
        }
      } else if (ev.name === 'hop') {
        oy = Math.sin(u * Math.PI) * 0.32;
        liftIdx = 2;
        liftAmt = Math.sin(u * Math.PI) * 0.34;
        pitch = -0.08 * bell;
      } else if (ev.name === 'side') {
        const k = smooth(0, 0.7, u);
        const prev = ev.done || 0;
        const dk = k - prev;
        ev.done = k;
        H.pos.x += ev.dx * dk;
        H.pos.z += ev.dz * dk;
        roll = Math.sin(u * Math.PI) * 0.08;
      } else if (ev.name === 'over') {
        liftIdx = 0;
        liftAmt = bell * 0.62;
        pitch = 0.06 * bell;
        oy = 0.04 * bell;
      }
      if (u >= 1) finishEv();
    }
    H.pitchYaw = 0;

    // --- body height and pose
    const sitW = H.sitW;
    const bobAmp = 0.022 * Math.min(1, H.speed / 1.1);
    const stepPhase = Math.abs(Math.sin(legs[0].f.state === 'swing' ? Math.PI * (legs[0].f.t / legs[0].f.dur) : legs[1].f.state === 'swing' ? Math.PI * (legs[1].f.t / legs[1].f.dur) : 0));
    const sway = Math.sin(game.time * 0.9) * 0.012;
    const K = H.k;
    const pelvisY = lerp(PELV * K - bobAmp * (1 - stepPhase) + oy, H.seat.y + 0.12 * K + oy * 0.2, sitW);
    H.pelvisY = pelvisY;
    const baseY = lerp(yAt(H.pos.x, H.pos.z), 0, sitW);
    const pr = new THREE.Vector3(H.pos.x + ox + sway * (1 - sitW), pelvisY + baseY, H.pos.z + oz);
    H.pelvisPos = pr;
    pelvis.position.copy(pr);
    pelvis.scale.setScalar(K);
    pelvis.rotation.set(pitch * (1 - sitW) + 0.1 * sitW + H.lean, H.pos.heading, roll, 'YXZ');
    // the jumper's hem leans a little with the body; when sitting it stays up
    // --- feet
    const lead = 0.28 * Math.min(1, H.speed / 1.0);
    const velF = fwd();
    for (let i = 0; i < 2; i++) {
      const lg = legs[i];
      const f = lg.f;
      if (f.state === 'swing') {
        f.t += dt;
        const u = clamp(f.t / f.dur, 0, 1);
        const e = u * u * (3 - 2 * u);
        f.x = lerp(f.from.x, f.to.x, e);
        f.z = lerp(f.from.z, f.to.z, e);
        f.yaw = f.from.yaw + angDiff(f.from.yaw, f.to.yaw) * e;
        const base = lerp(f.from.y, f.to.y, e);
        f.y = base + Math.sin(u * Math.PI) * f.lift;
        f.pitch = -0.35 * Math.sin(u * Math.PI) + 0.25 * smooth(0.7, 1, u);
        if (u >= 1) {
          f.state = 'plant';
          f.y = f.to.y;
          f.pitch = 0;
          // a footfall: the sound of a clog on whatever is underfoot
          H.footfalls++;
          if (H.onFoot && !H.sitting) H.onFoot(i, f);
        }
      }
    }
    // a foot steps when it is too far from where the body wants it (and the other is on the ground)
    const moving = H.speed > 0.1;
    const still = !moving && !H.dither;
    for (let i = 0; i < 2; i++) {
      const lg = legs[i];
      const f = lg.f;
      const o = legs[1 - i].f;
      if (f.state !== 'plant' || o.state !== 'plant' || H.ev && H.ev.name === 'hop') continue;
      const ideal = idealFoot(i, lead * (moving ? 1 : 0) + (i === 0 ? 0.03 : -0.03));
      const d = Math.hypot(ideal.x - f.x, ideal.z - f.z);
      const dOther = Math.hypot(idealFoot(1 - i, lead).x - o.x, idealFoot(1 - i, lead).z - o.z);
      const thr = moving ? 0.26 : H.dither ? 0.16 : sitW > 0.5 ? 0.3 : 0.2;
      const yawErr = Math.abs(angDiff(f.yaw, H.pos.heading));
      if ((d > thr || (still && yawErr > 0.6 && d > 0.1)) && d >= dOther - 0.01) {
        const k = Math.min(1, H.speed / 1.2);
        const px = ideal.x + velF.x * H.speed * 0.22;
        const pz = ideal.z + velF.z * H.speed * 0.22;
        startStep(i, px, pz, lerp(0.3, 0.2, k), lerp(0.08, 0.13, k));
        break;
      }
    }
    // --- IK, meshes
    const hipY = pelvisY + baseY;
    for (let i = 0; i < 2; i++) {
      const lg = legs[i];
      const f = lg.f;
      const side = lg.side;
      const rx = Math.cos(H.pos.heading) * side;
      const rz = -Math.sin(H.pos.heading) * side;
      lg.hip.set(pr.x + rx * HIPX * K, hipY - 0.02 * K, pr.z + rz * HIPX * K);
      let fy = f.y;
      // overlays that lift a foot clear of the ground (a hop, a step over a cat)
      if (liftIdx === 2 || liftIdx === i) fy += liftAmt;
      lg.ankle.set(f.x, fy + ANK * K, f.z);
      // keep the foot within reach of the hip
      _v.subVectors(lg.ankle, lg.hip);
      const dl = _v.length();
      if (dl > (T + S) * K * 0.995) {
        _v.multiplyScalar(((T + S) * K * 0.995) / dl);
        lg.ankle.copy(lg.hip).add(_v);
      }
      // the knee points where the foot points (up, when sitting)
      const hint = _a.set(Math.sin(f.yaw) * lerp(1, 0.25, sitW), lerp(0, 1.0, sitW), Math.cos(f.yaw) * lerp(1, 0.25, sitW));
      kneeFor(lg.hip, lg.ankle, hint.clone(), lg.knee, K);
      lg.thigh.scale.setScalar(K);
      lg.shin.scale.setScalar(K);
      lg.foot.scale.setScalar(K);
      limbPoint(lg.thigh, lg.hip, lg.knee);
      limbPoint(lg.shin, lg.knee, lg.ankle);
      lg.foot.position.copy(lg.ankle);
      lg.foot.rotation.set(f.pitch, f.yaw, 0, 'YXZ');
    }
    // the hem of the jumper is on the pelvis; seated, the lap and the upper body
    lap.update(dt, sitW);
    // the upper body is for the close shots only (H.upperOn, set by the scene on a cut): further off the figure is the legs and a hem
    upper.update(H.upperOn ? 1 : 0);
    {
      pelvis.userData.torso.visible = !H.upperOn;
      // (with it, the sleeves and the round of the shoulder are solid: they join the jumper instead of fading out)
      const solid = !!H.upperOn;
      if (sleeveMat.userData.solid !== solid) {
        sleeveMat.userData.solid = solid;
        sleeveMat.alphaMap = solid ? null : sleeveMat.userData.fade;
        sleeveMat.transparent = !solid;
        sleeveMat.depthWrite = solid;
        sleeveMat.needsUpdate = true;
        for (const ar of arms) {
          const m = ar.shoulder.material;
          m.opacity = solid ? 1 : 0.62;
          m.transparent = !solid;
          m.depthWrite = solid;
          m.needsUpdate = true;
        }
      }
    }
    // --- arms
    if (H.mugOn) {
      const f = fwd();
      const lx = Math.cos(H.pos.heading) * -1;
      const lz = -Math.sin(H.pos.heading) * -1;
      // (in front of the belly standing; sitting, out by the left thigh, clear of the lap)
      const fw = lerp(0.36, 0.26, sitW);
      const sd = lerp(0.2, 0.5, sitW);
      H.hand.reach(pr.x + (f.x * fw + lx * sd) * K, pr.y + lerp(0.3, 0.34, sitW) * K + Math.sin(game.time * 0.9) * 0.01, pr.z + (f.z * fw + lz * sd) * K, { side: -1, curl: 0.6, speed: 6 });
    }
    updateArms(dt);
    if (H.mugOn) {
      arms[0].hand.getWorldPosition(_v);
      mugG.position.set(_v.x, _v.y - 0.05 * K, _v.z);
      mugG.scale.setScalar(K);
    }
    // --- the tin and the bowl held
    if (H.holdingTin) {
      const a = arms[1];
      const hp = a.hand.getWorldPosition(_v);
      tinG.position.set(hp.x, hp.y - 0.12, hp.z);
      tinG.rotation.set(0, H.pos.heading, 0);
    }
    if (H.bowlHeld) {
      const bh = H.bowlHeld;
      const a = arms[bh.state === 'lowering' ? (bh.side || (H.pos.x > bh.x ? 0 : 1)) : H.pos.x > bh.x ? 0 : 1];
      const hp = a.hand.getWorldPosition(_v);
      const yG = yAt(bh.x, bh.z);
      bh.b.position.set(hp.x, hp.y - 0.1, hp.z);
      if (bh.state === 'lowering') {
        const k = clamp((hp.y - 0.1 - yG) / 0.5, 0, 1);
        bh.b.position.x = lerp(bh.x, hp.x, k);
        bh.b.position.z = lerp(bh.z, hp.z, k);
        bh.b.position.y = Math.max(yG, hp.y - 0.1);
      }
    }
    void wasStep;
  };

  const smooth = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };

  const _el = new THREE.Vector3();
  const _w = new THREE.Vector3();
  const _fw = new THREE.Vector3();
  const _ray = new THREE.Raycaster();
  const _rayHits = [];
  /** the height of a cat's fur straight below (x, z), from `fromY` down (its head and body meshes), or null */
  function surfaceBelow(cat, x, z, fromY, part = cat.rig.torso) {
    _ray.set(_tmp.set(x, fromY, z), _DOWN);
    _ray.far = 3;
    _rayHits.length = 0;
    part.updateMatrixWorld(true);
    _ray.intersectObject(part, true, _rayHits);
    for (const h of _rayHits) if (h.object.visible && h.object.isMesh) return h.point.y;
    return null;
  }
  H.surfaceBelow = surfaceBelow;
  function updateArms(dt) {
    for (const a of arms) {
      if (a.mode === 'hidden') continue;
      const S0 = sh(a).clone();
      a.shoulder.position.copy(S0).sub(a.g.position);
      let goal = a.tgtGoal;
      if (a.mode === 'hang') {
        const f = fwd();
        const sw = Math.sin(game.time * 5.2) * 0.05 * Math.min(1, H.speed);
        goal = _fw.set(S0.x + (Math.cos(H.pos.heading) * a.side * 0.12 + f.x * (0.1 + sw)) * H.k, S0.y - 0.86 * H.k, S0.z + (-Math.sin(H.pos.heading) * a.side * 0.12 + f.z * (0.1 + sw)) * H.k);
        a.w = 1;
      }
      if (a.mode === 'away') {
        // withdrawn upward, then hidden
        goal = _fw.set(a.target.x, a.target.y + 1.2, a.target.z);
        a.w = Math.max(0, a.w - dt * 3);
        a.away = (a.away || 0) + dt;
        if (a.away > 0.45) {
          a.mode = 'hidden';
          a.g.visible = false;
          continue;
        }
      }
      if (a.mode === 'reach') {
        a.w = damp(a.w, 1, 6, dt);
        let gx = goal.x;
        let gy = goal.y;
        let gz = goal.z;
        const sc = H.scratching && H.scratching.cat && a.side === (H.scratching.side > 0 ? 1 : -1) ? H.scratching : H.stroking && a.side === (H.stroking.side > 0 ? 1 : -1) ? H.stroking : null;
        if (sc) {
          // the hand rests ON the head (or the back): the palm's underside on the fur, found by a ray straight down onto the cat;
          // it rubs in small slow circles (scratching) or long slow strokes (stroking), and rides up when the head pushes up into it
          sc.t += dt;
          const c = sc.cat;
          const hr = c.dims.headR;
          const hp = _el;
          c.rig.head.getWorldPosition(hp);
          const fx = Math.sin(c.heading);
          const fz = Math.cos(c.heading);
          let px;
          let pz;
          if (sc.kind === 'head') {
            // long slow strokes over the top of the head, from the brow back between the ears (seen from in front: on the head)
            const u = 0.5 - 0.5 * Math.cos(sc.t * 1.9);
            px = hp.x + fx * hr * (0.25 - 0.55 * u);
            pz = hp.z + fz * hr * (0.25 - 0.55 * u);
          } else if (sc.kind === 'stroke') {
            // along the back, from behind the head toward the tail and back again
            const u = 0.5 - 0.5 * Math.cos(sc.t * 1.6);
            const back = c.dims.bodyL * (0.15 + 0.55 * u);
            px = c.pos.x - fx * back;
            pz = c.pos.z - fz * back;
          } else {
            // the crown of the head, between the ears; small circles
            px = hp.x - fx * hr * 0.05 + Math.sin(sc.t * 7) * 0.018 * H.k;
            pz = hp.z - fz * hr * 0.05 + Math.cos(sc.t * 7) * 0.014 * H.k;
          }
          // (on the head itself when it is the head; the body under the hand otherwise)
          const top = (sc.kind === 'stroke' ? null : surfaceBelow(c, px, pz, hp.y + 1.5, c.rig.head)) ?? surfaceBelow(c, px, pz, hp.y + 1.5);
          const palm = 0.05 * H.k * (a.handBig || 1); // (the palm's half-thickness)
          gx = px;
          gy = (top ?? hp.y + hr) + palm - 0.006; // (pressed a few millimetres into the fur)
          gz = pz;
          a.tgtGoal.set(gx, gy, gz);
          a.contact = top;
        }
        const kx = 1 - Math.exp(-(sc ? Math.max(a.speed, 14) : a.speed) * dt);
        a.target.x += (gx - a.target.x) * kx;
        a.target.y += (gy - a.target.y) * kx;
        a.target.z += (gz - a.target.z) * kx;
      }
      a.curl = damp(a.curl, a.curlGoal, 8, dt);
      const hand = a.mode === 'reach' || a.mode === 'away' ? a.target : goal;
      // wrist is `0.0` above the hand; the forearm ends at the wrist, the hand extends along its direction
      const wrist = _w.copy(hand);
      wrist.y += 0.0;
      // elbow by IK in the plane of shoulder, wrist and a hint
      _el.subVectors(wrist, S0);
      let d = _el.length();
      const Uk = UP * H.k;
      const Fk = FORE * H.k;
      for (const m of [a.upper, a.fore, a.shoulder]) m.scale.setScalar(H.k);
      a.hand.scale.setScalar(H.k * (a.handBig || 1));
      const maxR = (Uk + Fk) * 0.995;
      if (d > maxR) {
        _el.multiplyScalar(maxR / d);
        d = maxR;
        wrist.copy(S0).add(_el);
      }
      const dir = _el.clone().normalize();
      const aa = (d * d + Uk * Uk - Fk * Fk) / (2 * d);
      const hh = Math.sqrt(Math.max(0, Uk * Uk - aa * aa));
      const hint = new THREE.Vector3(Math.cos(H.pos.heading) * a.side * 0.9, -0.15, -Math.sin(H.pos.heading) * a.side * 0.9).add(a.hint.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), H.pos.heading).multiplyScalar(0.6));
      hint.addScaledVector(dir, -hint.dot(dir)).normalize();
      const elbow = S0.clone().addScaledVector(dir, aa).addScaledVector(hint, hh);
      limbPoint(a.upper, S0, elbow);
      limbPoint(a.fore, elbow, wrist);
      // hand: along the forearm's direction, palm down; fingers curl by `curl`
      a.hand.position.copy(wrist);
      _fw.subVectors(wrist, elbow);
      const yawF = Math.atan2(_fw.x, _fw.z);
      const reachDown = a.mode === 'reach' ? 1 : 0;
      a.hand.rotation.set(0.0, a.mode === 'hang' ? H.pos.heading : yawF, 0, 'YXZ');
      a.hand.position.y -= 0.0;
      for (const fg of a.fingers) {
        fg.rotation.set(a.curl * 1.15 + (a.mode === 'reach' ? Math.sin(game.time * 11) * 0.12 * (H.scratching ? 1 : 0) : 0), fg.userData.spread * (1 - a.curl), 0);
      }
      a.thumb.rotation.x = a.curl * 0.5;
      void reachDown;
    }
  }

  return H;
}
