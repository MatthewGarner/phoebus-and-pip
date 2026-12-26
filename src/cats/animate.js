import * as THREE from 'three';
import { bound, chase, chaseSteps } from './play.js';
import { Attention } from './attention.js';
import { clamp, damp, lerp } from '../util/geo.js';

const _qa = new THREE.Quaternion();
const _qb = new THREE.Quaternion();
const _dv = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _Y = new THREE.Vector3(0, 1, 0);
const _wrist = new THREE.Euler();

const TAU = Math.PI * 2;
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export const DURATIONS = { lickTail: 3.6, stretch: 2.4, shake: 1.15, tumble: 1.8, rub: 1.85, pat: 1.0, pounce: 1.0, leap: 0.55, hop: 0.5, tailChase: 4.6, groom: 3.6, lickHead: 3.4, swipe: 1.5, meow: 1.4, jump: 0.7, dig: 2.0, sneeze: 0.9, flinch: 0.7, nod: 0.8, wiggle: 0.9, kick: 7.0, song: 2.9, squeak: 1.5, eat: 3.0, drop: 0.9 };
const SIT_PITCH = 0.95;
/** actions that are a voice: a sound played with one is bound to it (see bindCue) */
const VOICED = new Set(['meow', 'song', 'squeak']);
// At a walk the rear paw precedes the front one on the same side.
// The diagonal pair comes into phase as they speed up to a trot.
const WALK_OFF = [0, Math.PI, .44*Math.PI, 1.44*Math.PI];
const TROT_OFF = [0, Math.PI, Math.PI, TAU];
const RUN_OFF = [0, .64, Math.PI-.22, Math.PI+.49];

// ---- expressions: eyes, ears, tail and posture set together ----
const BASE = {
  eye: 1, pupil: 0, earBack: 0, earOut: 0, earFwd: 0, tailUp: 0.45, hook: 0, puff: 0,
  swayAmp: 0.22, swayRate: 1.5, headPitch: 0, headRoll: 0, crouch: 0, chest: 0,
};
const E = (o) => ({ ...BASE, ...o });
export const EXPR = {
  neutral: E({}),
  happy: E({ eye: 0.92, tailUp: 1, hook: 1, swayAmp: 0.12, swayRate: 3, chest: 0.05, earFwd: 0.1 }),
  worried: E({ eye: 1.18, pupil: 0.5, earBack: 0.35, earOut: 0.15, tailUp: 0.05, swayAmp: 0.08, swayRate: 1.2, headPitch: 0.18, crouch: 0.3 }),
  startled: E({ eye: 1.4, pupil: 1, earBack: 0.95, tailUp: 0.85, puff: 1, swayAmp: 0.06, swayRate: 26, crouch: 0.12, chest: 0.12 }),
  content: E({ eye: 0.42, earBack: 0.12, tailUp: 0.3, swayAmp: 0.38, swayRate: 0.9, headPitch: 0.08 }),
  curious: E({ eye: 1.12, pupil: 0.3, earFwd: 0.3, tailUp: 0.7, hook: 0.5, headRoll: 0.22, swayAmp: 0.2, swayRate: 2 }),
  proud: E({ eye: 0.88, earFwd: 0.1, tailUp: 1, hook: 0.8, headPitch: -0.123, chest: 0.103, swayAmp: 0.1, swayRate: 1.4 }),
  stunned: E({ eye: 1.3, pupil: 0.4, earFwd: 0.15, earOut: 0.05, tailUp: 0.2, swayAmp: 0.02, swayRate: 1, crouch: 0.1 }),
  sleepy: E({ eye: 0.22, earBack: 0.25, tailUp: 0.15, swayAmp: 0.12, swayRate: 0.8, headPitch: 0.2 }),
  asleep: E({ eye: 0, earBack: 0.2, tailUp: 0.2, swayAmp: 0.06, swayRate: 0.6, headPitch: 0.15 }),
  // fond: soft, open, a little tilted; looking at someone he likes and pretending not to
  fond: E({ eye: .796, pupil: .34, earBack: 0.06, earOut: 0.06, tailUp: 0.5, hook: 0.6, swayAmp: 0.18, swayRate: 1.0, headPitch: 0.05, headRoll: 0.06 }),
  // the Weave: eyes half shut with pleasure, tail straight up with the tip curled over
  weave: E({ eye: 0.55, earFwd: 0.15, tailUp: 1, hook: 1.7, swayAmp: 0.2, swayRate: 2.2, headPitch: -0.06, chest: 0.12 }),
  // a long look at somebody else's dinner: eyes huge and dark, ears pricked, tail low with a slow tip-twitch
  longing: E({ eye: 1.08, pupil: 0.9, earFwd: 0.4, tailUp: 0.18, swayAmp: 0.34, swayRate: 1.1, headRoll: 0.14, headPitch: 0.02, chest: 0.05 }),
};
const KEYS = Object.keys(BASE);

const P0 = () => ({
  track: 0, turnFeet: 0, fan: 0, flick: 0, flight: 0, fold: 0, grab: 0,
  dy: 0, roll: 0, torsoPitch: 0, torsoYaw: 0, headPitch: 0, headYaw: 0, headRoll: 0,
  flail: 0, patLeg: 0, earBack: 0, earBackR: 0, tailWhip: 0, stretch: 0, eyesWide: 0, spin: 0,
  crouch: 0, jaw: 0, legUp: 0, legSweep: 0, legFace: 0, pupil: 0, legIdx: 1,
  reach: 0, sweep: 0, air: 0, dig: 0, digRate: 0, cross: 0,
  kick: 0, kHL: 0, kHR: 0, kF: 0, neckZ: 0, stoop: 0, inhale: 0, dive: 0, kHold: 0,
});
const PKEYS = Object.keys(P0());

/**
 * Procedural pose driver. Everything is a smoothed channel so states blend.
 *   mode: 'stand' | 'sit' | 'lie' (loaf) | 'flop' (on side) | 'curl' | 'sleep' (loaf, eyes closed)
 *   express(name): neutral happy worried startled content curious proud sleepy asleep
 *   play(name, opts): shake tumble pat pounce leap hop tailChase groom lickHead swipe meow jump dig sneeze flinch nod
 */
export class CatAnimator {
  constructor(rig, rest) {
    this.rig = rig;
    this.attention = new Attention(rig.dims.eyeStyle === 'round');
    this.mode = 'stand';
    this.exprName = 'neutral';
    this.e = { ...BASE };
    // curled-up crescent: head tucked into the flank, nose toward the hips, tail laid round to rest across the nose
    this.curlK = { body: 0.35, yaw: 2.3, neckX: .48 * rig.dims.bodyW, neckZ: -.4 * rig.dims.bodyL, neckY: -.067 * rig.dims.bodyH, pitch: 0.55, roll: 0.3, tail: 1.3, tailYaw: 0, tailX0: 2.2 };
    // Forepaws up on a ledge and chin over the water
    this.rimK = { pitch: .57, legAng: -1.9, legScale: .9, spread: .05, head: .4 };
    this.t = Math.random() * 10;
    this.phase = 0;
    this.corner = 0;
    this.sit = 0;
    this.lie = 0;
    this.rim = 0;
    this.flop = 0;
    this.curl = 0;
    this.run = 0;
    this.lookYaw = 0;
    this.lookPitch = 0;
    this._lookYaw = 0;
    this._lookPitch = 0;
    this.lean = 0;
    this._lean = 0;
    this.bounce = 0;
    this._bounce = 0;
    this.excite = 0;
    this._excite = 0;
    this.wet = 0;
    this.warm = 0;
    this.listen = 0;
    this._listen = 0;
    this.speaking = false;
    this._speak = 0;
    this.tailSign = 1;
    this.tailFlat = 0; // 1 = tail trails flat and low (in the cat-flap doorway)
    this.tailUpMax = 1; // lowered by the actor in tight spots (the cat flap)
    this.swayQ = 1; // 0..1 scales the tail's side-to-side sway (the actor stills it next to the other cat)
    this.wrapSign = 1; // which way a resting tail wraps (+1 = round the right hip); the actor turns it away from the other cat
    this.tailCurl = 0; // set by the actor when the tail would hit something: it wraps instead
    this.whiskerFold = 0;
    this.noBlink = false;
    this.footLeg = 2; // a hind foot that can dangle (into the trough) and be shaken
    this.footDip = 0;
    this._footDip = 0;
    this.footShake = 0;
    this.footAng = 0.1;
    this.footScale = 0.8;
    this.perch = 0; // 1 while resting on a raised surface: the tail hangs clear of it instead of lying through it
    this._perch = 0;
    this.dive = 0; // 0..1: nose down, chest low (face pushed into a boot)
    this._dive = 0;
    this.duck = 0; // 0..1: squeezing under something (the hole in the fence): low in the legs, head down and forward, ears flat
    this._duck = 0;
    this.cross = 0; // pupils converge (cross-eyed)
    this.climb = 0; // 0..1: clinging to a trunk (the whole cat is pitched upright by the actor): front paws reach up in turn, hind legs push
    this._climb = 0;
    this.climbPhase = 0;
    this.climbRate = 0; // phase speed (rad/s): positive going up, negative reversing down
    this.wobble = 0; // 0..1: a cat on a thin branch sways and the branch bobs
    this.noFlick = false; // ears stay where they are (a very still moment)
    this.tailFlick = 0; // 0..1: one sharp flick of the tail (set to 1; it settles by itself)
    this.tailLay = null; // { yaws: [world heading of each tail segment], pitches: [their slope (negative = down)] } the tail lies out on the ground along that path
    this._tailLay = 0;
    this._cross = 0;
    this.action = null;
    this.flick = 0;
    this.flickT = 2 + Math.random() * 3;
    this.flickSide = 0;
    this.blinkU = 1;
    this.blinkDur = 0.16;
    this.blinkSlow = false;
    this.blinkT = 1.5 + Math.random() * 3;
    this.earBase = rest?.earBase ?? rig.ears.map((e) => e.rotation.z);
    this.neckY0 = rest?.neckY0 ?? rig.neck.position.y;
    this.neckZ0 = rest?.neckZ0 ?? rig.neck.position.z;
    this.P = P0();
    this.pose = this.P;
    this.offs = [0, 0, 0, 0];
    this.steps = rig.legs.map(()=>({ swing:0, height:0 }));
    this.reset();
  }

  /** snap every blend to its target (used when a cat is re-placed, e.g. Play again) */
  reset() {
    this.attention.reset();
    this.rimEdge = null;
    this.corner = 0;
    this.pivot = this.trot = this.tailLag = 0;
    this.sit = this.lie = this.flop = this.curl = this.rim = 0;
    this.flopSide = 1;
    this.flopCurl = 0;
    this.hindReach = null;
    this._hindW = 0;
    this.footOut = 0;
    this.oneEye = null;
    this._oneOpen = 0;
    this.tailCurl = 0;
    this.wrapSign = 1;
    this.swayQ = 1;
    this.tailFlat = 0;
    this.tailSign = 1;
    this.lean = this._lean = 0;
    this.bounce = this._bounce = 0;
    this.excite = this._excite = 0;
    this.listen = this._listen = 0;
    this.speaking = false;
    this._speak = 0;
    this.whiskerFold = 0;
    this.noBlink = false;
    this.wet = 0;
    this.action = null;
    this.footDip = this._footDip = this.footShake = 0;
    this.cross = this._cross = 0;
    this.dive = this._dive = 0;
    this.duck = this._duck = 0;
    this.climb = this._climb = this.climbRate = 0;
    this.wobble = 0;
    this.clearTender();
    Object.assign(this.e, EXPR[this.exprName]);
    this._lookYaw = this.lookYaw = 0;
    this._lookPitch = this.lookPitch = 0;
  }

  express(name) {
    this.exprName = EXPR[name] ? name : 'neutral';
  }

  /** let go of every tender-layer channel (face, held-shut eyes, kneading, stance, reach, dent, sway, nod, head lean) */
  clearTender() {
    if (this.face) {
      const f = this.face;
      this.face = null;
      f.resolve();
    }
    this.eyesShut = 0;
    this.knead = this._knead = 0;
    this.kneadTargets = this._lastFlank = null;
    this.stanceWide = 0;
    this.reach = null;
    this.dent = 0;
    this.sway = 0;
    this.nod = 0;
    this.headLean = 0;
  }

  slowBlink() {
    this.blinkSlow = true;
    this.blinkT = 0;
  }

  play(name, opts = {}) {
    if (this.onPlay) this.onPlay(name, opts);
    if (this.action) this.action.resolve();
    const pc = this.pendingCue; // (a voice played this frame, just before this action: by onPlay, or by the scene)
    this.pendingCue = null;
    return new Promise((resolve) => {
      this.action = { name, t: 0, dur: opts.dur || DURATIONS[name] || 1, variant: opts.variant || null, leg: opts.leg ?? 1, resolve, u0: opts.u0 ?? 0, u1: opts.u1 ?? 1, hold: !!opts.hold, done: false, born: this.t };
      if (opts.inhaled != null) this.action.inhaled = opts.inhaled;
      if (pc && pc.at === this.t && VOICED.has(name)) this.bindCue(pc.cue, pc.delay);
    });
  }

  /**
   * A face performance, layered over whatever the body is doing (sitting, lying, standing). Resolves when it is over.
   *   slowBlink   the deliberate one: both eyes close slowly (0.9 s), stay shut (0.5 s), open slowly; the head tilts, ears soften
   *   sneeze      eyes screwed tight, the whole face scrunched, held, then popped wide open
   *   wink        the wrong eye, twice
   *   forget      shut for two seconds and more; then, with a start, she remembers to open them
   *   flinch      far too fast: a snap shut and open with a jerk of the head
   *   sleepy      the real one, nearly asleep: slow, soft, close, open half way, close again (and they stay closed)
   * opts: { side: +1|-1 (which way the head tilts / which eye winks), hold: extra seconds shut (slowBlink, forget) }
   */
  perform(name, opts = {}) {
    if (this.face && this.face.resolve) this.face.resolve();
    const hold = opts.hold || 0;
    const dur = { slowBlink: 2.3 + hold, sneeze: 2.7, wink: 2.0, forget: 3.6 + hold, flinch: 0.75, sleepy: 4.6, bonk: 0.8 }[name] || 1;
    return new Promise((resolve) => {
      this.face = { name, t: 0, dur, side: opts.side || 1, hold, resolve };
    });
  }

  /** the face channel for this frame: per-eye closing, squeeze, head tilt/dip, ears, widening */
  _facePose(dt) {
    const F = this.FP || (this.FP = { l: 0, r: 0, squeeze: 0, tilt: 0, dip: 0, ear: 0, earSoft: 0, wide: 0, crouch: 0, yaw: 0 });
    F.l = F.r = F.squeeze = F.tilt = F.dip = F.ear = F.earSoft = F.wide = F.crouch = F.yaw = 0;
    const f = this.face;
    if (!f) return F;
    f.t += dt;
    const t = f.t;
    const sd = f.side;
    const ease = (a, b, x) => smooth(a, b, x);
    switch (f.name) {
      case 'slowBlink': {
        const h = f.hold;
        const c = ease(0.0, 0.9, t) * (1 - ease(1.4 + h, 2.3 + h, t));
        F.l = F.r = c;
        const soft = ease(0, 0.7, t) * (1 - ease(1.6 + h, 2.3 + h, t));
        F.tilt = 0.13 * sd * soft;
        F.dip = 0.09 * soft;
        F.earSoft = soft;
        break;
      }
      case 'sneeze': {
        // in (0.25 s), held trembling, then popped wide (1.45 s), held wide, back to normal
        const sq = ease(0.0, 0.25, t) * (1 - ease(1.35, 1.45, t));
        F.l = F.r = sq;
        F.squeeze = sq * (1 + 0.06 * Math.sin(t * 40));
        F.dip = 0.16 * sq;
        F.ear = 0.85 * sq;
        F.crouch = 0.12 * sq;
        F.tilt = 0.03 * Math.sin(t * 31) * sq;
        const pop = ease(1.4, 1.5, t) * (1 - ease(2.3, 2.7, t));
        F.wide = 1.1 * pop;
        F.dip -= 0.12 * pop;
        F.ear -= 0.25 * pop;
        break;
      }
      case 'wink': {
        // one eye (not both), shut and open, twice; the head leans into it
        const w = (a) => ease(a, a + 0.22, t) * (1 - ease(a + 0.45, a + 0.65, t));
        const c = Math.max(w(0.15), w(1.05));
        if (sd > 0) F.r = c;
        else F.l = c;
        F.squeeze = 0.35 * c;
        F.tilt = 0.12 * sd * ease(0.05, 0.3, t) * (1 - ease(1.6, 2.0, t));
        F.wide = 0.25 * c; // (the other eye, very open, very hopeful)
        break;
      }
      case 'forget': {
        // shut, slowly and seriously; nothing; nothing; then the start of remembering
        const h = f.hold;
        const c = ease(0.0, 0.7, t) * (1 - ease(2.8 + h, 2.9 + h, t));
        F.l = F.r = c;
        F.dip = 0.06 * c;
        F.tilt = 0.08 * sd * c;
        const start = ease(2.8 + h, 2.9 + h, t) * (1 - ease(3.1 + h, 3.6 + h, t));
        F.wide = 0.9 * start;
        F.ear = -0.25 * start;
        F.dip -= 0.1 * start;
        break;
      }
      case 'flinch': {
        const c = ease(0.0, 0.05, t) * (1 - ease(0.1, 0.17, t));
        F.l = F.r = c;
        F.squeeze = 0.6 * c;
        F.dip = 0.14 * c;
        F.ear = 0.5 * ease(0, 0.06, t) * (1 - ease(0.2, 0.6, t));
        F.wide = 0.35 * ease(0.17, 0.25, t) * (1 - ease(0.4, 0.75, t));
        break;
      }
      case 'bonk': {
        // struck on the head (by a sleeping kitten's feet): the head knocked over to one side, a wobble back; the ears flatten
        const hit = ease(0.0, 0.06, t);
        const back = Math.exp(-Math.max(0, t - 0.06) * 5.5);
        F.tilt = -0.42 * sd * hit * back * Math.cos(Math.max(0, t - 0.06) * 11);
        F.yaw = -0.22 * sd * hit * back;
        F.dip = -0.12 * hit * back;
        F.ear = 0.7 * hit * (1 - ease(0.3, 0.75, t));
        break;
      }
      case 'sleepy': {
        // close (slowly), open half way, close again, and stay closed
        const c1 = ease(0.0, 1.2, t) * (1 - ease(1.6, 2.6, t));
        const c2 = ease(2.6, 2.9, t) * 0.3; // (only part open in between)
        const c3 = ease(3.2, 4.5, t);
        F.l = F.r = Math.max(c1, c2, c3);
        F.tilt = 0.1 * sd * ease(0, 1.0, t);
        F.dip = 0.1 * ease(0, 4.5, t);
        F.earSoft = ease(0, 1.0, t);
        break;
      }
    }
    if (t >= f.dur) {
      this.face = null;
      if (f.name === 'sleepy') this.eyesShut = 1; // (they stay closed: she is asleep)
      f.resolve();
    }
    return F;
  }

  /**
   * The front legs' tender layer, over whatever pose the body is in:
   *   knead (0..1)       making biscuits: the front paws push alternately (kneadRate pushes per second each), toes spreading on each push
   *   stanceWide (0..1)  front legs set wider (a kitten underneath)
   *   reach              { leg, x, y, z (world), w }  one front paw placed on a world point (a paw on a paw) and left there
   */
  _tenderLegs(dt, t, L) {
    const r = this.rig;
    this._knead = damp(this._knead || 0, this.knead || 0, 3, dt);
    this._stance = damp(this._stance || 0, this.stanceWide || 0, 4, dt);
    // A swat supplies its own wind-up and recovery. Smoothing it like a
    // resting paw would delay contact until after the toy had bounced.
    if (this.reach) this._reachLast = this.reach;
    const reachWeight = this.reach ? this.reach.w ?? 1 : 0;
    this._reachW = this._reachLast?.swat ? reachWeight : damp(this._reachW || 0, reachWeight, 2.6, dt);
    const kn = this._knead;
    if (this.kneadTargets) this._lastFlank = this.kneadTargets;
    if (kn < .003) this._lastFlank = null;
    this.kneadPress = 0;
    if (kn < 0.003 && this._stance < 0.003 && this._reachW < 0.003) {
      return;
    }
    this.kneadPh = (this.kneadPh || 0) + dt * (this.kneadRate || 1.0) * Math.PI;
    for (let i = 0; i < 2; i++) {
      const leg = r.legs[i];
      if (kn > 0.003) {
        const s = Math.sin(this.kneadPh + i * Math.PI);
        const press = Math.max(0, -s);
        const lift = Math.max(0, s);
        // Keep the planted wrist at its resting height. Lengthening the
        // downward leg to knead made the whole kitten bounce off the bed.
        const out = this.lie * kn;
        const rr = r.dims.legR;
        if (!this.pet) leg.position.z += rr * (1.87 * press + .48) * out;
        const fold = (this.pet ? .135 : .36) * lift * kn;
        leg.rotation.x -= fold;
        leg.scale.y *= 1 - (this.pet ? .087 : .126) * lift * kn;
        leg.userData.foot.rotation.x += .55 * fold;
        // Compress the actual paw and spread the toes under load so their
        // pads, contact geometry and colour all move together.
        const foot = leg.userData.foot;
        foot.scale.x *= 1 + .133 * press * kn;
        foot.scale.y *= 1 - .127 * press * kn;
        if (this.pet) {
          // Weight travels from one forefoot to the other.
          foot.rotation.x += .37 * fold;
          foot.scale.z *= 1 + .055 * press * kn;
          r.body.position.x += (i ? 1 : -1) * r.dims.bodyW * .081 * press * kn;
        }
        if (this._lastFlank) {
          _dv.copy(this._lastFlank[i]);
          _dv.y += L * .18 * lift;
          r.torso.worldToLocal(_dv).sub(leg.position);
          _dv.z -= L * .25 * (1 - press);
          // The sole sits a little forward of the bone. Include that
          // offset when aiming the wrist or it misses the ribs on contact.
          const toe = rr * .55;
          const len = Math.sqrt(Math.max(.0001, _dv.lengthSq() - toe * toe));
          const pitch = Math.atan2(-_dv.z, -_dv.y) + Math.atan2(toe, Math.sqrt(Math.max(0, len * len - _dv.x * _dv.x)));
          leg.rotation.x = lerp(leg.rotation.x, pitch, kn);
          leg.rotation.z = lerp(leg.rotation.z, Math.asin(clamp(_dv.x / len, -1, 1)), kn);
          leg.scale.y = lerp(leg.scale.y, len / (L + .25 * rr), kn);
          foot.rotation.x = lerp(foot.rotation.x, -1.133 - r.torso.rotation.x - pitch, kn);
        }
        this.kneadPress = Math.max(this.kneadPress, press * kn);
      }
      if (this._stance > 0.003) {
        const st = this._stance;
        leg.rotation.z += (i === 0 ? -1 : 1) * 0.3 * st;
        leg.scale.y *= 1 + 0.04 * st;
      }
      const R = this._reachLast;
      if (R && i === R.leg && this._reachW > 0.003) {
        // point the leg at the world point: in the torso's frame, leg = (sin z, -cos z cos x, -cos z sin x) * length
        r.torso.updateWorldMatrix(true, false);
        _dv.set(R.x, R.y, R.z);
        r.torso.worldToLocal(_dv);
        _dv.sub(leg.position);
        if (R.swat) {
          // R follows the sole pivot. The ankle sits forward of the leg
          // axis, so its offset must rotate with the reach.
          const toe = .55 * r.dims.legR;
          const yz = Math.sqrt(Math.max(.00001, _dv.y**2 + _dv.z**2 - toe**2));
          const pitch = Math.atan2(-_dv.z, -_dv.y) + Math.atan2(toe, yz);
          const w = this._reachW;
          leg.rotation.x = lerp(leg.rotation.x, pitch, w);
          leg.rotation.z = lerp(leg.rotation.z, Math.atan2(_dv.x, yz), w);
          leg.scale.y = lerp(leg.scale.y, Math.hypot(yz,_dv.x)/(L + .25*r.dims.legR), w);
          const foot = leg.userData.foot;
          // Keep the wrist's orientation independent of the elbow.
          leg.getWorldQuaternion(_qa).invert();
          _qb.setFromEuler(_wrist.set(R.pitch, R.yaw, R.roll,'YXZ'));
          foot.quaternion.slerp(_qa.multiply(_qb), w);
          continue;
        }
        const len = _dv.length() || 1e-3;
        const zr = Math.asin(clamp(_dv.x / len, -1, 1));
        const xr = Math.atan2(-_dv.z, -_dv.y);
        const sc = len / (L + r.dims.legR * 0.25);
        const w = this._reachW;
        leg.rotation.x = lerp(leg.rotation.x, xr, w);
        leg.rotation.z = lerp(leg.rotation.z, zr, w);
        leg.scale.y = lerp(leg.scale.y, sc, w);
      }
    }
  }

  /**
   * Both hind feet to one world point (a kick in her sleep, into somebody's face): hindReach = { x, y, z (world), w 0..1 }. w is
   * followed fast (a kick is a strike, not a reach); the two feet land a little apart, side by side.
   */
  _hindReach(dt, L) {
    const H = this.hindReach;
    this._hindW = H ? damp(this._hindW || 0, H.w ?? 1, 28, dt) : 0;
    if (H) this._hindLast = H;
    const w = this._hindW;
    const R = this._hindLast;
    if (!R || w < 0.003) return;
    const r = this.rig;
    r.torso.updateMatrixWorld(true);
    for (let i = 2; i < 4; i++) {
      if (R.legs && !R.legs.includes(i)) continue;
      const leg = r.legs[i];
      _dv.set(R.x, R.y, R.z);
      r.torso.worldToLocal(_dv);
      _dv.x += leg.position.x * 0.35; // (side by side at the far end, not crossed)
      _dv.sub(leg.position);
      const len = _dv.length() || 1e-3;
      const zr = Math.asin(clamp(_dv.x / len, -1, 1));
      const xr = Math.atan2(-_dv.z, -_dv.y);
      const sc = clamp(len / (L + r.dims.legR * 0.25), 0.4, 1.7);
      leg.rotation.x = lerp(leg.rotation.x, xr, w);
      leg.rotation.z = lerp(leg.rotation.z, zr, w);
      leg.scale.y = lerp(leg.scale.y, sc, w);
    }
  }

  /** the voice action that started this frame (a sound played in the same breath belongs to it), or null */
  freshVoice() {
    const a = this.action;
    return a && a.born === this.t && a.t === 0 && VOICED.has(a.name) ? a : null;
  }

  /**
   * Tie the running voice action to the sound that goes with it (a cue from game/sound.js): the mouth follows the recording's
   * own loudness, frame by frame, from the moment it is heard (its lead: scheduling plus output latency, plus `delay` if the
   * sound was asked to wait for the wind-up), and the action ends as the sound does. Puffs of sound wait for its syllables.
   */
  bindCue(cue, delay = 0) {
    const a = this.action;
    if (!a || !cue || !VOICED.has(a.name)) return false;
    a.cue = cue;
    a.soundAt = a.t + (cue.lead || 0) + delay;
    a.segs = [{ at: a.soundAt, cue }];
    a.span = Math.max(0.1, cue.end);
    a.dur = a.soundAt + a.span;
    a.u0 = 0;
    a.u1 = 1;
    a.onsets = (cue.syllables && cue.syllables.length ? cue.syllables : [cue.onset || 0]).map((s) => a.soundAt + s);
    a.puffI = 0;
    a.puffQ = [];
    return true;
  }

  /** a second sound for a voice action that is already bound (a long song sung in two breaths): the action runs on to its end */
  extendCue(cue) {
    const a = this.action;
    if (!a || !a.cue || !cue) return false;
    const at = a.t + (cue.lead || 0);
    a.segs.push({ at, cue });
    a.span = Math.max(a.span, at + cue.end - a.soundAt);
    a.dur = a.soundAt + a.span;
    for (const s of cue.syllables && cue.syllables.length ? cue.syllables : [cue.onset || 0]) a.onsets.push(at + s);
    return true;
  }

  /** a puff of sound for this cat's voice: held back to the next syllable of the sound that is playing, if there is one */
  deferPuff(emit) {
    const a = this.action;
    if (!a || !a.onsets) return false;
    while (a.puffI < a.onsets.length && a.onsets[a.puffI] < a.t - 0.06) a.puffI++;
    if (a.puffI >= a.onsets.length) return true; // (all its syllables have had their puff: a puff between them would be a lie)
    a.puffQ.push({ at: a.onsets[a.puffI++], emit });
    return true;
  }

  /** the loudness (0..1) of the bound sound at action time t: the recording's envelope, or a plain shape for a synthesised one */
  _cueLevel(a, t) {
    let best = 0;
    for (const s of a.segs) {
      const tau = t - s.at;
      const end = s.cue.end;
      if (tau < 0 || tau >= end) continue;
      const v = s.cue.env ? s.cue.env[Math.min(s.cue.env.length - 1, Math.floor(tau * 100))] || 0 : smooth(0, 0.05, tau) * (1 - smooth(end - 0.08, end, tau));
      if (v > best) best = v;
    }
    return best;
  }

  get busy() {
    return !!this.action;
  }

  /** let go of a held action pose */
  release() {
    if (this.action) {
      const a = this.action;
      this.action = null;
      a.resolve();
    }
  }

  _actionPose(dt, L) {
    const P = this.P;
    for (let i = 0; i < PKEYS.length; i++) P[PKEYS[i]] = 0;
    P.legIdx = 1;
    const a = this.action;
    if (!a) return P;
    a.t += dt;
    const raw = a.t / a.dur;
    // (a scene may play part of an action (u0..u1) and `hold` the last pose until the next part takes over: the Kick, in the catmint scene)
    const u = (a.u0 ?? 0) + ((a.u1 ?? 1) - (a.u0 ?? 0)) * Math.min(raw, 1);
    const t = a.t;
    if (a.puffQ && a.puffQ.length) {
      for (let i = a.puffQ.length - 1; i >= 0; i--) {
        if (t >= a.puffQ[i].at) {
          const q = a.puffQ.splice(i, 1)[0];
          try { q.emit(); } catch (e) { /* a puff never breaks a pose */ }
        }
      }
    }
    if (raw >= 1) {
      if (a.hold) {
        if (!a.done) {
          a.done = true;
          a.resolve();
        }
        a.t = a.dur;
      } else {
        this.action = null;
        a.resolve();
        return P;
      }
    }
    switch (a.name) {
      case 'shake': {
        // The head starts a shake. The shoulders, hips and loose ear
        // tips follow it in sequence, losing amplitude on each pass.
        const strength = smooth(0, .12, u) * (1 - smooth(.55, 1, u));
        const phase = TAU * (3.9*u + .6*u*u);
        P.torsoYaw = .21 * strength * Math.sin(phase - 1.34);
        P.roll = .076 * strength * Math.sin(phase - 2.35);
        P.headYaw = .43 * strength * Math.sin(phase);
        P.headRoll = .26 * strength * Math.sin(phase - .16);
        P.earBack = strength * (.45 + .24 * Math.cos(phase - .73));
        P.earBackR = -.24 * strength * Math.cos(phase - .73);
        P.tailWhip = .23 * strength * Math.sin(phase - 3);
        P.eyesWide = -.97 * strength;
        break;
      }
      case 'tumble': {
        // Stumble onto one shoulder, tuck, scrabble, then push back
        // upright. Keep her proportions through the recovery.
        const trip = smooth(0,.13,u) * (1-smooth(.15,.36,u));
        const side = smooth(.1,.45,u) * (1-smooth(.62,.91,u));
        const paws = smooth(.21,.47,u) * (1-smooth(.59,.86,u));
        const push = smooth(.61,.75,u) * (1-smooth(.76,.94,u));
        P.roll = -1.56 * side - .14 * paws * Math.sin(27*u);
        P.torsoPitch = .18 * trip - .09 * push;
        P.headPitch = .21 * trip - .2 * push;
        P.headRoll = .45 * side;
        P.dy = -L * (.13 * trip + .31 * side - .11 * push);
        P.flail = .43 * paws;
        P.crouch = .54 * trip + .31 * push;
        P.earBack = .53 * side;
        P.eyesWide = .78 * smooth(.04,.17,u) * (1-smooth(.87,1,u));
        break;
      }
      case 'rub': {
        // Cheek first, then the shoulder. A second, smaller rub in
        // the leaves before he tucks his paws back underneath him.
        const cheek = smooth(0,.19,u) * (1 - smooth(.72,1,u));
        const side = smooth(.09,.37,u) * (1 - smooth(.62,.91,u));
        const rub = side * Math.sin(TAU * (u-.33) * 2.6);
        P.roll = -1.06 * side - .19 * rub;
        P.torsoYaw = -.13 * side + .08 * rub;
        P.headRoll = -.32 * cheek + .16 * side;
        P.headYaw = -.22 * cheek + .18 * rub;
        P.headPitch = .26 * cheek + .11 * rub;
        P.earBack = .38 * cheek;
        break;
      }
      case 'pat': {
        const env = smooth(0, 0.2, u) * (1 - smooth(0.8, 1, u));
        const free = 1 - this.rim; // reared up on a ledge she dabs without nodding her head down into it
        P.torsoPitch = 0.35 * env * free;
        P.headPitch = 0.5 * env * free - .13 * env * this.rim;
        P.patLeg = smooth(.06, .49, u) * (1 - smooth(.55, .95, u));
        break;
      }
      case 'pounce':
      case 'leap':
      case 'hop':
        bound(P, u, L, a.name);
        break;
      case 'tailChase':
        if (!a.swept && u >= .28) {
          a.swept = true;
          this.onPlay?.('chaseTurn', a);
        }
        chase(P, u, L);
        break;
      case 'groom': {
        P.legIdx = a.leg;
        const pawLook = a.variant === 'pawLook';
        P.legUp = smooth(0, 0.12, u) * (1 - smooth(0.88, 0.97, u));
        const lickEnd = pawLook ? 0.4 : 0.46;
        const lw = u > 0.12 && u < lickEnd ? (u - 0.12) / (lickEnd - 0.12) : -1;
        const bob = lw >= 0 ? Math.sin(lw * TAU * 2) : 0;
        // Two licks into the paw. Let the shoulders yield towards the
        // supporting foot, then carry the weight back as the paw drops.
        const side = a.leg === 1 ? -1 : 1;
        P.roll = side * .052 * P.legUp;
        P.torsoPitch = .046 * P.legUp + .035 * bob;
        P.headYaw = side * .14 * P.legUp;
        P.headPitch = 0.32 * P.legUp + 0.14 * bob;
        P.jaw = lw >= 0 ? 0.25 * Math.max(0, bob) : 0;
        if (pawLook) {
          P.legFace = smooth(0.42, 0.54, u) * (1 - smooth(0.9, 0.97, u));
          P.headPitch = lerp(P.headPitch, -0.02, P.legFace);
          P.eyesWide = 0.7 * P.legFace;
          P.pupil = 0.5 * P.legFace;
          P.headRoll = Math.sin(t * 2.2) * 0.06 * P.legFace;
        } else if (a.variant === 'eye') {
          // she aims for her ear and washes her eye: the paw comes to the front of the face, the eye screwed shut behind it
          const sw = smooth(.49, .61, u) * (1 - smooth(.78, .89, u));
          P.legFace = sw;
          P.headPitch = lerp(P.headPitch, 0.05, sw);
          P.headRoll = (a.leg === 1 ? -0.18 : 0.18) * sw + Math.sin(t * 9) * 0.05 * sw;
          P.eyesWide = -1.6 * sw + .72 * smooth(.84,.91,u) * (1 - smooth(.94,1,u));
          P.earBack = 0.3 * sw;
        } else {
          // The damp paw reaches high, folds the ear, then draws down
          // the cheek. A little second pass follows the first.
          const sw = smooth(.46, .59, u) * (1 - smooth(.75, .88, u))
            * (1 - .24 * Math.sin(Math.PI * smooth(.595,.75,u)));
          P.legSweep = sw;
          P.headRoll = side * .35 * sw;
          P.earBackR = 0.5 * sw;
          P.eyesWide = -.8 * sw;
        }
        break;
      }

      case 'swipe': {
        // 'push' (default): a slow, deliberate shove. 'bat': a quick flick across.
        P.legIdx = a.leg;
        if (a.variant === 'bat') {
          const wind = smooth(0, 0.3, u) * (1 - smooth(0.34, 0.4, u));
          const hit = smooth(0.32, 0.42, u) * (1 - smooth(0.55, 0.78, u));
          P.reach = Math.min(1, 0.5 * wind + hit) * (1 - smooth(0.85, 1, u));
          P.sweep = (hit * 1.0 - wind * 0.6);
          P.torsoPitch = 0.12 * hit;
          P.headPitch = 0.1 * hit;
          P.eyesWide = 0.4 * wind;
        } else {
          const wind = smooth(0, 0.28, u);
          const push = smooth(0.4, 0.62, u);
          const back = smooth(0.84, 1, u);
          P.reach = (0.5 * wind + 0.5 * push) * (1 - back);
          P.torsoPitch = (0.08 * wind + 0.2 * push) * (1 - back);
          P.headPitch = 0.12 * wind * (1 - back);
        }
        break;
      }
      case 'meow': {
        if (a.cue) {
          // bound to its sound: the head comes up a breath before it, the jaw opens exactly as loud as the recording is, and
          // everything is down again as the sound ends
          const end = a.span;
          const tau = t - a.soundAt;
          const lv = this._cueLevel(a, t);
          const head = smooth(-0.14, 0.04, tau) * (1 - smooth(end - 0.2, end, tau));
          const v = a.variant;
          const maxOpen = v === 'tiny' ? 0.36 : v === 'low' ? 0.5 : v === 'desperate' ? 0.66 : v === 'song' ? 0.7 : 0.56;
          P.headPitch = (v === 'low' ? 0.3 : v === 'tiny' ? -0.35 : -0.62) * head;
          P.torsoPitch = (v === 'low' ? 0.12 : v === 'desperate' ? -0.2 : -0.1) * head;
          P.crouch = v === 'desperate' ? 0.28 * head : 0;
          P.eyesWide = -0.4 * head;
          P.earBack = 0.25 * head;
          let open = maxOpen * Math.min(1, lv * 1.25);
          if (lv > 0.06) open = Math.max(open, 0.07); // (audible is open, however quiet)
          if (v === 'chatter') open = lv > 0.06 ? (Math.sin(t * 38) > 0 ? 0.42 : 0.07) : 0;
          if (v === 'song') {
            // the wobble rides the loudest, last part of the Song
            P.headRoll = Math.sin(t * 27) * 0.13 * lv * smooth(0.45, 0.6, tau / end);
            P.inhale = 0.25 * head;
          }
          P.jaw = open;
          break;
        }
        const env = smooth(0, 0.16, u) * (1 - smooth(0.84, 1, u));
        P.headPitch = -0.62 * env;
        P.torsoPitch = -0.1 * env;
        P.eyesWide = -0.4 * env;
        P.earBack = 0.25 * env;
        let open = 0.42 + 0.12 * Math.sin(t * 13);
        if (a.variant === 'song') {
          const k = clamp((u - 0.12) / 0.66, 0, 1);
          open = (u > 0.12 && u < 0.78 ? Math.pow(Math.max(0, Math.sin(k * 3 * Math.PI)), 0.55) : 0) * 0.62;
          P.headRoll = Math.sin(t * 27) * 0.12 * smooth(0.55, 0.62, u) * (1 - smooth(0.78, 0.85, u));
        } else if (a.variant === 'desperate') {
          P.crouch = 0.28 * env;
          P.torsoPitch = -0.2 * env;
          open += 0.1;
        } else if (a.variant === 'tiny') {
          P.headPitch = -0.35 * env;
          open *= 0.7;
        } else if (a.variant === 'low') {
          // into a hole or a pipe: the head stays down
          P.headPitch = 0.3 * env;
          P.torsoPitch = 0.12 * env;
          open = 0.5;
        } else if (a.variant === 'chatter') {
          // ek-ek-ek: jaw rattling, head up
          P.headPitch = -0.3 * env;
          open = Math.sin(t * 38) > 0 ? 0.42 : 0.04;
        }
        P.jaw = open * env;
        break;
      }
      case 'drop': {
        // down off a branch: a quick crouch, then in the air with the legs spread (variant 'fall': flailing, eyes wide), then a landing that bends the knees
        const pre = smooth(0, 0.16, u) * (1 - smooth(0.18, 0.24, u));
        const air = smooth(0.18, 0.3, u) * (1 - smooth(0.78, 0.9, u));
        const land = smooth(0.84, 0.92, u) * (1 - smooth(0.92, 1, u));
        const fall = a.variant === 'fall' ? 1 : 0;
        P.crouch = 0.5 * pre + 0.6 * land;
        P.air = air;
        P.flail = fall * air * 0.55;
        P.torsoPitch = (-0.1 - 0.2 * fall) * air + 0.1 * land;
        P.eyesWide = (0.5 + 0.7 * fall) * air;
        P.earBack = 0.5 * fall * air;
        P.tailWhip = 0.6 * fall * air;
        break;
      }
      case 'jump': {
        const pre = smooth(0, 0.28, u) * (1 - smooth(0.3, 0.38, u));
        const air = smooth(0.3, 0.42, u) * (1 - smooth(0.8, 0.96, u));
        const land = smooth(0.86, 0.94, u) * (1 - smooth(0.94, 1, u));
        P.crouch = 0.55 * pre + 0.45 * land;
        P.air = air;
        P.torsoPitch = -0.3 * air + 0.08 * land;
        P.eyesWide = 0.5 * air;
        break;
      }
      case 'dig': {
        const env = smooth(0, 0.1, u) * (1 - smooth(0.92, 1, u));
        P.dig = env;
        P.digRate = a.variant === 'fast' ? 30 : a.variant === 'mix' ? 18 + 12 * smooth(0.5, 0.7, u) : 18;
        P.torsoPitch = 0.34 * env;
        P.headPitch = 0.5 * env;
        P.crouch = 0.3 * env;
        P.tailWhip = 0.3 * env;
        break;
      }
      case 'sneeze': {
        const inh = smooth(0, 0.5, u);
        const snap = smooth(0.52, 0.6, u);
        const rel = smooth(0.78, 1, u);
        P.headPitch = -0.55 * inh * (1 - snap) + 0.9 * snap * (1 - rel);
        P.torsoPitch = 0.22 * snap * (1 - rel);
        P.jaw = 0.5 * smooth(0.5, 0.58, u) * (1 - smooth(0.7, 0.85, u));
        P.eyesWide = -1.2 * (smooth(0.45, 0.52, u) * (1 - smooth(0.8, 0.95, u)));
        P.earBack = 0.5 * snap * (1 - rel);
        break;
      }
      case 'flinch': {
        const hit = smooth(0, 0.08, u) * (1 - smooth(0.2, 0.7, u));
        P.headPitch = -0.7 * hit;
        P.torsoPitch = -0.18 * hit;
        P.eyesWide = -0.9 * hit;
        P.earBack = 0.8 * hit;
        P.crouch = 0.2 * hit;
        break;
      }
      case 'wiggle': {
        // crouch and wiggle the back end: the run-up to a jump (that may not happen)
        const env = smooth(0, 0.15, u) * (1 - smooth(0.8, 1, u));
        P.crouch = 0.6 * env;
        P.torsoYaw = Math.sin(t * 24) * 0.2 * env;
        P.tailWhip = 0.7 * env;
        P.headPitch = -0.15 * env;
        P.eyesWide = 0.3 * env;
        break;
      }
      case 'nod': {
        const k = Math.sin(clamp(u, 0, 1) * Math.PI * 3) * (1 - u);
        P.headPitch = 0.3 * k;
        break;
      }
      case 'kick': {
        // The Kick. Seize the stalk, flop onto his back, front paws clutching it, back legs going like pistons in bursts; (full) one
        // kick lands on his own head and he freezes, astonished; then he rolls back up, dignified. variant 'short' skips the head kick.
        const full = a.variant !== 'short';
        const sgn = a.leg === 0 ? -1 : 1;
        const seize = smooth(0, 0.08, u) * (1 - smooth(0.1, 0.2, u));
        const down = smooth(0.1, 0.23, u) * (1 - smooth(full ? 0.93 : 0.9, 1, u));
        const burst = (a0, a1) => smooth(a0, a0 + 0.015, u) * (1 - smooth(a1 - 0.015, a1, u));
        const bursts = full ? [[0.25, 0.4, 28], [0.44, 0.58, 33], [0.62, 0.765, 40]] : [[0.27, 0.5, 30], [0.56, 0.84, 38]];
        let kb = 0;
        let rate = 30;
        for (const [a0, a1, r] of bursts) {
          const b = burst(a0, a1);
          if (b > kb) {
            kb = b;
            rate = r;
          }
        }
        const hit = full ? smooth(0.77, 0.79, u) * (1 - smooth(0.9, 0.93, u)) : 0; // the foot is on the head, and stays there
        const freeze = full ? smooth(0.8, 0.83, u) * (1 - smooth(0.9, 0.93, u)) : 0; // astonishment
        const tuck = full ? smooth(0.66, 0.77, u) * (1 - smooth(0.9, 0.93, u)) : 0;
        kb *= 1 - freeze;
        P.kick = down;
        P.roll = 2.65 * down * sgn;
        P.dy = -L * 0.35 * down;
        P.kF = -0.95 + Math.sin(t * 15) * 0.1 * kb - 0.2 * tuck;
        P.kHL = -0.5 + Math.sin(t * rate) * 0.8 * kb - 0.7 * (1 - kb) * 0.4;
        P.kHR = -0.5 + Math.sin(t * rate + 2.4) * 0.8 * kb - 0.7 * (1 - kb) * 0.4;
        P.kHold = hit; // the right hind foot goes to the head and stays
        // Roll onto the shoulder blades, tuck the chin and fold the
        // ears. An upright neck leaves the inverted cat balancing on
        // the tips of the ears, with its entire back in the air.
        P.torsoPitch = .14 * down + 0.12 * seize + 0.25 * tuck - 0.1 * kb * Math.sin(t * rate);
        P.crouch = 0.4 * seize;
        P.headPitch = .46 * down * (1 - tuck) + 0.25 * seize + (0.35 * Math.sin(t * 9) * (1 - kb) + 0.15 * Math.sin(t * rate * 0.5)) * down * 0.5 + 0.55 * tuck;
        P.headRoll = (Math.sin(t * 11) * 0.22 * (1 - kb) + Math.sin(t * rate) * 0.07 * kb) * down + 0.5 * hit * sgn - 0.2 * freeze * sgn;
        P.headYaw = Math.sin(t * 7) * 0.2 * down * (1 - kb) * (1 - hit);
        P.neckZ = -0.1 * tuck;
        P.tailWhip = 0.5 * kb;
        P.earBack = Math.max(.78 * down, 0.35 * kb + 0.7 * hit * (1 - freeze));
        P.eyesWide = -0.45 * down * (1 - hit) * (1 - freeze) - 1.3 * hit * (1 - freeze) + 1.1 * freeze;
        P.pupil = 0.7 * freeze + 0.4 * down;
        P.jaw = 0.12 * freeze + 0.18 * down * Math.max(0, Math.sin(t * 6)) * (1 - kb);
        break;
      }
      case 'song': {
        // The Dinner Song, phoebus: wind-up (crouch, breath in, ears back), up on his toes with the head thrown back, three notes
        // (the middle one has the wobble: head and whole body shiver), the third climbs and cracks, then he deflates.
        // variant 'pip': the same, smaller and thinner, for the kitten ('long': her extremely long one).
        const pipV = a.variant === 'pip' || a.variant === 'long' || a.variant === 'pipOne';
        const one = a.variant === 'one' || a.variant === 'pipOne';
        const amp = pipV ? 0.62 : 1;
        const w0 = pipV && a.variant === 'long' ? 0.12 : 0.0;
        let wind = smooth(0, 0.17, u) * (1 - smooth(0.17, 0.3, u));
        let rise = smooth(0.15, 0.32, u) * (1 - smooth(0.9, 1, u));
        const note = (a0, a1) => smooth(a0, a0 + 0.03, u) * (1 - smooth(a1 - 0.035, a1, u));
        let n1 = note(0.3, 0.47);
        let n2 = note(0.5, 0.72);
        let n3 = note(0.75, 0.9 + w0);
        if (a.cue) {
          // bound to the recording: the wind-up fills the time before it is heard, the three notes are its loudness in
          // thirds (the wobble in the middle one), and he deflates as it fades
          const s0 = a.soundAt;
          const end = a.span;
          const tau = t - s0;
          const lv = this._cueLevel(a, t);
          const pos = clamp(tau / end, 0, 1);
          wind = smooth(0, Math.max(0.1, s0 * 0.7), t) * (1 - smooth(s0 - 0.12, s0 + 0.12, t));
          rise = smooth(s0 - 0.3, s0 + 0.05, t) * (1 - smooth(s0 + end - 0.3, s0 + end, t));
          const w1 = 1 - smooth(0.25, 0.4, pos);
          const w3 = smooth(0.62, 0.76, pos);
          n1 = lv * w1;
          n3 = lv * w3;
          n2 = lv * Math.max(0, 1 - w1 - w3);
        }
        // A finger has already wound up the pose. Carry that exact
        // compression into the attack, even if the audio is unavailable.
        if (a.inhaled != null) {
          const lift = smooth(0, (a.soundAt || 0) + .16, t);
          wind = smooth(0, 1, a.inhaled) * (1 - lift);
          rise = lift * (1 - smooth(.86, 1, raw));
          if (one) {
            n1 = a.cue ? this._cueLevel(a, t) : smooth(0, .18, raw) * (1 - smooth(.64, .94, raw));
            n2 = n3 = 0;
            rise *= .76;
          }
        }
        const any = Math.min(1, n1 + n2 + n3);
        P.crouch = 0.6 * wind * amp;
        P.inhale = (0.9 * wind + 0.45 * rise * (1 - any * 0.4)) * amp;
        P.torsoPitch = (0.32 * wind - 0.3 * rise - 0.12 * n3 - 0.04 * n1) * amp;
        P.dy = L * 0.1 * rise * amp;
        P.headPitch = (0.3 * wind - 0.34 * rise - 0.16 * n1 - 0.08 * n2 - 0.26 * n3) * amp;
        const wob = Math.sin(t * 26);
        P.headRoll = (wob * 0.3 * n2 + 0.1 * Math.sin(t * 5) * n1) * amp;
        P.torsoYaw = Math.sin(t * 26 + 1.2) * 0.1 * n2 * amp;
        P.roll = Math.sin(t * 26 + 0.4) * 0.05 * n2 * amp;
        P.tailWhip = (0.5 * n2 + 0.25 * n3) * amp;
        P.earBack = (0.55 * wind + 0.5 * any) * amp;
        P.eyesWide = (-0.9 * any + 0.3 * wind) * amp;
        P.jaw = Math.max(0.62 * n1, 0.76 * n2, 0.92 * n3) * (pipV ? 0.7 : 1);
        if (a.cue && this._cueLevel(a, t) > 0.06) P.jaw = Math.max(P.jaw, 0.07);
        P.headYaw = Math.sin(t * 9) * 0.06 * rise;
        break;
      }
      case 'squeak': {
        // Pip's small squeak: a little hop onto her toes, chin up, a tiny mouth, an astonished face when it comes out so small
        let up = smooth(0, 0.18, u) * (1 - smooth(0.82, 1, u));
        let sq = smooth(0.25, 0.32, u) * (1 - smooth(0.58, 0.68, u));
        if (a.cue) {
          const tau = t - a.soundAt;
          const end = a.span;
          up = smooth(-0.2, 0.02, tau) * (1 - smooth(end - 0.15, end, tau));
          sq = Math.min(1, this._cueLevel(a, t) * 1.6);
          P.headPitch = -0.45 * up - 0.12 * sq;
          P.torsoPitch = -0.12 * up;
          P.dy = L * 0.05 * up + Math.sin(sq * Math.PI * 0.5) * 0.03;
          P.jaw = sq > 0.09 ? Math.max(0.07, 0.4 * sq) : 0.4 * sq;
          P.eyesWide = 0.4 * up - 0.5 * sq;
          P.earBack = 0.2 * sq;
          P.inhale = 0.4 * up * (1 - sq);
          P.tailWhip = 0.15 * sq;
          break;
        }
        P.headPitch = -0.45 * up - 0.12 * sq;
        P.torsoPitch = -0.12 * up;
        P.dy = L * 0.05 * up + Math.sin(sq * Math.PI) * 0.03;
        P.jaw = 0.22 * sq;
        P.eyesWide = 0.4 * up - 0.5 * sq;
        P.earBack = 0.2 * sq;
        P.inhale = 0.4 * smooth(0, 0.25, u) * (1 - sq);
        P.tailWhip = 0.15 * sq;
        break;
      }
      case 'eat': {
        // head in the bowl: nose down, chest low, jaw working, little bobs forward at the bowl
        const env = smooth(0, 0.1, u) * (1 - smooth(0.92, 1, u));
        const chew = Math.max(0, Math.sin(t * 9.5));
        P.jaw = 0.2 * chew * env;
        P.headPitch = (0.05 * Math.sin(t * 4.7) + 0.06 * Math.max(0, Math.sin(t * 2.3))) * env;
        P.torsoPitch = 0.02 * Math.sin(t * 4.7) * env;
        P.tailWhip = 0.12 * env * Math.sin(t * 5);
        P.earBack = 0.1 * env;
        break;
      }
      case 'lickTail': {
        // the tail, with dignity: he turns his head right round to his hip and washes along it, slowly, with long licks
        const env = smooth(0, 0.18, u) * (1 - smooth(0.85, 1, u));
        const sd = a.leg === 1 ? 1 : -1;
        const lick = Math.max(0, Math.sin(t * 6));
        P.headYaw = 1.25 * sd * env;
        P.torsoYaw = 0.42 * sd * env;
        P.headPitch = 0.42 * env + 0.08 * lick * env;
        P.jaw = 0.22 * lick * env;
        P.eyesWide = -0.6 * env;
        P.tailWhip = 0;
        break;
      }
      case 'yawn': {
        const open = smooth(0.04, 0.52, u) * (1 - smooth(0.65, 0.94, u));
        P.jaw = 0.9 * open;
        P.headPitch = -0.34 * open;
        P.eyesWide = -open;
        P.earBack = 0.3 * open;
        break;
      }
      case 'stretch': {
        // waking: front paws out long, chest down, back end up, a yawn at the top of it, then a shake of the head
        const down = smooth(0, 0.3, u) * (1 - smooth(0.62, 0.85, u));
        const yawn = smooth(0.22, 0.38, u) * (1 - smooth(0.55, 0.68, u));
        P.torsoPitch = 0.42 * down;
        P.headPitch = -0.35 * down - 0.25 * yawn;
        P.reach = 0;
        P.crouch = 0.15 * down;
        P.jaw = 0.7 * yawn;
        P.eyesWide = -1.0 * Math.max(yawn, 0.5 * down);
        P.earBack = 0.4 * yawn;
        P.stretch = 0.08 * down;
        P.tailWhip = 0.1 * down;
        P.headRoll = Math.sin(t * 18) * 0.12 * smooth(0.82, 0.88, u) * (1 - smooth(0.9, 1, u));
        break;
      }
      case 'lickHead': {
        const env = smooth(0.08, 0.25, u) * (1 - smooth(0.88, 1, u));
        const nod = Math.sin(t * 8) * 0.2 * env;
        P.torsoPitch = 0.28 * env;
        P.headPitch = 0.55 * env + nod;
        P.stoop = env; // (a long neck comes down and forward to whoever is being washed)
        P.jaw = Math.max(0, nod) * 1.2;
        P.eyesWide = -0.55 * env;
        break;
      }
    }
    return P;
  }

  update(dt, speed, turn = 0) {
    const r = this.rig;
    const d = r.dims;
    const L = d.legLen;
    const m = this.mode;
    const t = (this.t += dt);

    // A settling portrait blends directly from the seat to the loaf.
    // sitW below already accounts for the fraction lying down.
    this.sit = damp(this.sit, m === 'sit' || this.pet ? 1 : 0, 6, dt);
    this.lie = damp(this.lie, m === 'lie' || m === 'sleep' ? 1 : 0, this.pet ? 3.4 : 5, dt);
    this.flop = damp(this.flop, m === 'flop' ? 1 : 0, 4, dt);
    this.curl = damp(this.curl, m === 'curl' ? 1 : m === 'flop' ? this.flopCurl || 0 : 0, 3, dt); // (flopCurl: on her side and curled round, like a C)
    this.rim = damp(this.rim, m === 'rim' ? 1 : 0, 4, dt);
    this._lookYaw = damp(this._lookYaw, this.lookYaw, 7, dt);
    this._lookPitch = damp(this._lookPitch, this.lookPitch, 7, dt);
    this._lean = damp(this._lean, this.lean, 5, dt);
    this._bounce = damp(this._bounce, this.bounce, 6, dt);
    this._excite = damp(this._excite, this.excite, 4, dt);
    this._listen = damp(this._listen, this.listen, 9, dt);
    this._speak = damp(this._speak, this.speaking ? 1 : 0, 14, dt);
    this._footDip = damp(this._footDip, this.footDip, 7, dt);
    this._cross = damp(this._cross, this.cross, 8, dt);
    this._dive = damp(this._dive, this.dive, 5, dt);
    this._duck = damp(this._duck, this.duck, 9, dt);
    this._perch = damp(this._perch, this.perch, 6, dt);
    this._climb = damp(this._climb, this.climb, 9, dt);
    this.climbPhase += this.climbRate * dt;
    const cl = this._climb;
    this.run = damp(this.run, smooth(3.0, 4.3, speed), 8, dt);

    // expression blend (sleeping modes force the asleep face)
    const asleepMode = m === 'sleep' || m === 'curl';
    const target = EXPR[asleepMode ? 'asleep' : this.exprName];
    const e = this.e;
    for (let i = 0; i < KEYS.length; i++) e[KEYS[i]] = damp(e[KEYS[i]], target[KEYS[i]], 7, dt);

    const lieAny = clamp(this.lie + this.flop + this.curl, 0, 1);
    const loaf = this.lie;
    const flop = this.flop;
    const curl = this.curl;
    const sitW = this.sit * (1 - lieAny);
    const standW = Math.max(0, 1 - lieAny - sitW);
    // A tight pivot moves the feet even when the centre is stationary.
    // Let the inside paw carry the weight, then take a short last step.
    const pivotSpeed = Math.abs(turn)*d.bodyL*r.root.scale.y;
    this.pivot = damp(this.pivot, smooth(.19,1.03,pivotSpeed),pivotSpeed>.19 ? 26 : 13,dt);
    const pivot = this.pivot*(1-smooth(.4,2.2,speed));
    const moving = Math.max(smooth(.08,.65,speed),pivot) * standW;
    const run = this.run;

    const A = this._actionPose(dt, L);
    if (this.pet) {
      // A little answer to a tap on the nose, right beside the player.
      A.headPitch *= .24;
      A.torsoPitch *= .22;
      A.jaw *= .68;
    }
    const FP = this._facePose(dt);
    this._eyesShut = damp(this._eyesShut || 0, this.eyesShut || 0, 2.2, dt);
    this._oneOpen = damp(this._oneOpen || 0, this.oneEye ? this.oneEye.open ?? 1 : 0, 6, dt);

    // gait
    const kitten = this.attention.kitten ? 1 - r.age : 0;
    const trot = this.trot = damp(this.trot,smooth(1.38,2.65,speed),12,dt);
    const stride = d.stride * (.978+.164*trot+.59*run);
    const worldStride = stride * Math.max(.01, r.root.scale.y);
    const pace = Math.hypot(speed,worldStride*pivot*(1.56+.45*kitten));
    if (pace > .05) this.phase += dt*pace*TAU/worldStride;
    if (this.phase > 5000) this.phase -= 780 * TAU;
    const ph = this.phase;

    // torso height / pitch
    const dive = this._dive + A.dive;
    const crouch = e.crouch + A.crouch + 0.34 * dive + FP.crouch + 0.75 * this._duck;
    const sitY = L * 0.4;
    const weight = moving*(1-run);
    const shift = weight*Math.sin(ph-.42);
    const bank = this.corner*moving;
    this.tailLag = damp(this.tailLag,bank,6,dt);
    const bob = moving*L*((.076+.028*kitten)*Math.sin(ph-.37)**2*(1-run)
      + run*(.083+.101*Math.sin(ph-.63)));
    const bounceY = Math.abs(Math.sin(t * 9)) * 0.3 * L * this._bounce * standW;
    // The same stone is only chest high on Phoebus. He leans over
    // it on bent forelegs, while Pip needs to stand on her hind feet.
    const lowRim = this.rimEdge && !kitten ? 1 : 0;
    const pivY = L * standW * (1 - crouch * 0.3) + sitY * sitW + L * 0.14 * loaf + L * 0.2 * flop + L * 0.16 * curl + bob + bounceY + A.dy + L * (.34 - .16*lowRim) * this.rim * standW;
    r.torso.position.y = pivY;

    const runPitch = Math.sin(ph+.33)*.127*run*moving + .016*weight*Math.sin(2*ph);
    const rimW = this.rim * standW;
    const RK = this.rimK;
    const chest = this.pet ? 0 : e.chest;
    const rx = -SIT_PITCH * sitW - (RK.pitch - .21*lowRim) * rimW + A.torsoPitch + 0.5 * dive + runPitch + crouch * 0.18 * standW - chest * 0.5 * (standW + sitW * 0.5) - 0.14 * loaf;
    r.torso.rotation.x = rx;
    const CK = this.curlK;
    const cs = this.wrapSign; // the side the curl closes on (head and tail share it)
    r.torso.rotation.y = A.torsoYaw - cs * CK.body * curl;
    const fs = this.flopSide || 1; // (which side she lies on: 1 her right, -1 her left)
    r.tilt.rotation.z = -this._lean * 0.2 + A.roll - 1.45 * flop * fs;
    r.tilt.position.y = 0.26 * flop;
    r.tilt.position.x = -0.22 * flop * fs + (A.kick > 0 ? 0.3 * L * Math.sin(A.roll) : 0); // rolling over keeps him above the same spot
    r.tilt.scale.y = 1 + A.stretch;
    if (cl > 0.002) {
      r.torso.rotation.x += Math.sin(this.climbPhase * 2) * 0.1 * cl;
      r.tilt.rotation.z += Math.sin(this.climbPhase) * 0.1 * cl;
    }
    if (this.wobble > 0.002) {
      const wb = this.wobble;
      r.tilt.rotation.z += Math.sin(t * 9) * 0.07 * wb;
      r.torso.rotation.x += Math.sin(t * 7.3 + 1) * 0.04 * wb;
    }

    // breathing
    const asleep = e.eye < 0.1 ? 1 : 0;
    const beat = this.attention;
    const pet = this.pet, press = pet ? pet.pressure : 0;
    const dream = this.daydream;
    const breathRate = lerp(beat.kitten ? 2.92 : 2.16, 1.1, asleep);
    const breathAmp = lerp(0.022, 0.045, asleep) + this._bounce * 0.02;
    const br = Math.sin(t * breathRate + .23 * Math.sin(t * .79)) * breathAmp;
    // One continuous coat from the nape to the hips. The matching
    // sections of the seated and resting shapes keep the bib attached.
    // Hindquarters and shoulder blades counter-rotate. Let the
    // ribcage lead a bend while the tail still follows the old line.
    r.body.rotation.y = -.052*shift+.067*bank;
    r.body.position.x = d.bodyW*(.065*shift-.084*bank);
    r.body.rotation.z = .039*shift-.074*bank;
    r.body.morphTargetInfluences[0] = sitW;
    r.body.morphTargetInfluences[1] = loaf + .73*curl;
    r.body.morphTargetInfluences[2] = moving * Math.cos(ph - .15) * (1 - .64*run)*(1-.62*pivot);
    r.body.morphTargetInfluences[3] = Math.sin(this._lookYaw + A.headYaw)*.55 - cs*.82*curl;
    r.body.scale.set(1 + br * .48 + A.inhale * .13,
      1 + br*.76 + A.inhale*.081, 1 + A.inhale*.03);
    // The old fixed 30 cm reach could put the kitten's whole skull
    // beyond her coat. Extend the shoulder and nape from the hip, then
    // leave only the last part of the reach to the neck.
    if (rimW > .001) r.body.scale.z += .21 * rimW;
    if (pet) {
      // Move the ribcage over the support without sliding the paws.
      r.body.position.x += d.bodyW * (.49 * pet.shift + .028 * pet.side * press);
      r.body.rotation.y += .1 * pet.shift + .026 * pet.side * press;
      r.body.rotation.x = .104 * pet.dip;
      r.body.scale.y *= 1 + press * (.034 + pet.back * .072) + .026 * pet.ruffle;
      r.body.scale.x *= 1 + .018 * pet.roll;
      // A head bunt starts in the shoulders to keep the throat covered.
      r.body.scale.z += (.037 * pet.nudge + .041 * pet.chin) * press;
    } else r.body.rotation.x = 0;
    if (dream) r.body.position.x -= d.bodyW * dream.side * dream.raise * .31;
    // being kneaded: the flank gives a little under each push (dent 0..1, set by whoever is pushing)
    this._dent = damp(this._dent || 0, this.dent || 0, 14, dt);
    if (this._dent > 0.001) r.body.scale.x *= 1 - 0.07 * this._dent;
    // dozing on her feet: a slow sway, and the head nodding down in stages (nod, rad); a head that leans on something (headLean)
    this._sway = damp(this._sway || 0, this.sway || 0, 2, dt);
    if (this._sway > 0.002) {
      r.tilt.rotation.z += Math.sin(t * 1.25) * 0.07 * this._sway;
      r.torso.rotation.x += Math.sin(t * 0.9 + 1) * 0.03 * this._sway;
    }
    this._nod = damp(this._nod || 0, this.nod || 0, this.nodRate || 2.5, dt);
    this._headLean = damp(this._headLean || 0, this.headLean || 0, 3, dt);

    // legs
    const frontZ = d.bodyL * 1.24;
    const frontY = pivY - frontZ * Math.sin(rx);
    const swingAmp = moving * lerp(0.55, 0.9, run) + A.flail * 0.9;
    for (let i = 0; i < 4; i++) this.offs[i] = lerp(lerp(WALK_OFF[i],TROT_OFF[i],trot),RUN_OFF[i],run);
    const gaitPh = A.flail > 0.01 ? t * 22 : ph;
    for (let i = 0; i < 4; i++) {
      const leg = r.legs[i];
      const front = i < 2;
      const side = i%2 ? 1 : -1;
      leg.position.z = front ? frontZ * (1-.085*sitW) : 0;
      leg.position.x = side * d.bodyW * (.57 + (front ? -.095+.052*kitten : .068)*sitW);
      leg.userData.foot.rotation.set(0, 0, 0);
      // Pad compression is relative to the rest shape on each step.
      // Accumulating it makes a long walk flatten the feet into ribbons.
      leg.userData.foot.scale.setScalar(1);
      const digits = leg.userData.digits;
      const active = pet && this.reach?.swat && this.reach.leg===i;
      digits[0] = active ? this.reach.spread : (pet && pet.leg===i ? .57*pet.paw : 0);
      digits[1] = active ? this.reach.grip : 0;
      let ang = -swingAmp * Math.sin(gaitPh + this.offs[i] + (A.flail > 0.01 ? i * 1.3 : 0));
      const sitReach = (.026 + .053*kitten)*sitW;
      if (front) {
        ang += -rx-sitReach;
        leg.userData.foot.rotation.x = sitReach;
      } else ang += (.304+.093*kitten)*sitW;
      ang = lerp(ang, front ? -0.9 : -0.4, flop);
      ang = lerp(ang, -1.3, curl);
      let z = side * (.22 * flop - (front ? .035 * sitW : 0));
      const h = front ? frontY + (frontZ-leg.position.z)*Math.sin(rx) : pivY;
      let sc = clamp(h / L, 0.18, 2.1);
      if (!front) {
        // The folded hind foot sits just ahead of the hock. Aim
        // its sole forward without presenting the pads to the camera.
        const folded = (sitY + .84*d.legR)/(.797*(L+.25*d.legR));
        sc = lerp(sc,folded,sitW);
        leg.userData.foot.rotation.x = (.646-.093*kitten)*sitW;
      }
      // Loaf with folded wrists and pads down. A slight offset breaks
      // the mirror symmetry, leaving space for a chin on the nearer paw.
      const restAngle = front ? (i ? -.59 - .441*this.footOut : -.823) : -.91;
      const contact = (h + .012 - d.legR*.55*Math.sin(restAngle))
        / ((L+d.legR*.25)*Math.cos(restAngle));
      ang = lerp(ang, restAngle-rx, loaf);
      leg.userData.foot.rotation.x = lerp(leg.userData.foot.rotation.x, -restAngle, loaf);
      sc = lerp(sc, Math.max(.19,contact), loaf);
      sc = lerp(sc, 1, flop);
      sc = lerp(sc, 0.4, curl);
      // Reach for a point on the ground. During stance the paw moves
      // backwards by exactly the distance the body travels. On the return
      // the elbow folds first and the toes follow, uncurling before contact.
      const plant = moving * (1-A.flail) * (1-cl) * (1-A.air);
      const track = this.steps[i];
      track.swing = track.height = 0;
      if(plant>0){
        const cycle = ((gaitPh+this.offs[i]+.75*TAU)%TAU)/TAU;
        const support = .567-.166*trot-.148*run;
        const swing = Math.max(0,(cycle-support)/(1-support));
        const toeOff = Math.sin(Math.PI*swing);
        const arc = toeOff*toeOff;
        const fold = arc * (1+.36*Math.cos(Math.PI*swing));
        // Match ground speed at both ends. Taper the extra travel in
        // mid-swing to let the hind paw pass the departing forefoot.
        const step = cycle<support ? .5*support-cycle :
          support*(smooth(0,1,swing)-.5) + (1-support)*swing*(1-swing)*(2*swing-1)*(1-arc);
        const toe = d.legR*.55;
        const rise = L * (front?.318:.253) * (1+run*.52+kitten*.19)*(1-.39*pivot);
        const clearance = rise*fold;
        track.swing = swing;
        track.height = clearance*plant;
        const press = plant*(1-smooth(.03,.19,swing))*smooth(0,.1,cycle);
        leg.userData.foot.scale.x *= 1+.077*press;
        leg.userData.foot.scale.y *= 1-.092*press;
        // Stagger the tracks at full extension so the two paws on
        // one side clear each other as the hind paw takes over.
        const goalZ = toe + step*stride*speed/Math.max(.01,pace) + (front?.132:-.149)*L*(1-pivot);
        const y = Math.max(.045, h+.25*d.legR-clearance);
        const reach = Math.sqrt(Math.max(.001,y*y+goalZ*goalZ-toe*toe));
        const pitch = Math.atan2(toe,reach)-Math.atan2(goalZ,y);
        ang = lerp(ang, pitch-rx, plant);
        sc = lerp(sc,reach/(L+d.legR*.25),plant);
        // Soft wrist pad first. Bring the toes down flat and let them
        // point back as they leave the ground.
        leg.userData.foot.rotation.x += plant*((front?.642:.362)*fold-pitch);
        const pass = smooth(.01,.22,front ? -step : step);
        const lane = front ? -.063-.41*pass*d.legR/L : -.047+.94*pass*d.legR/L;
        z += side*plant*(.071*arc+lane) + (front ? 1 : -1)*bank*step*.53;
      }
      if (front && rimW > .001) {
        // Above a ledge the pad, not its pink underside, faces down.
        // On the trough keep both wrists level with the stone as the
        // body leans. One paw lifts clear of the lip before dipping.
        const edge = this.rimEdge;
        const pat = i === 1 ? A.patLeg : 0;
        const dip = smooth(.5, 1, pat);
        const over = smooth(0, .6, pat);
        const y = edge ? pivY - leg.position.z * Math.sin(rx) - edge.height - .087*over + .156*dip : 0;
        const dz = edge ? edge.z + .62*d.bodyL - leg.position.z*Math.cos(rx) + .214*over : 0;
        const length = Math.sqrt(Math.max(.0001, y*y + dz*dz - (.55*d.legR)**2));
        const angle = edge ? Math.atan2(.55*d.legR, length) - Math.atan2(dz,y) - rx : RK.legAng;
        ang = lerp(ang, angle, rimW);
        // As the chest lowers, fold the wrists under it. A target on
        // the stone is only reachable once her shoulders are up.
        const reach = edge ? length/(L+.25*d.legR) : RK.legScale;
        sc = lerp(sc, Math.min(reach, 1.14 + .22*lowRim + 1.2*over), rimW);
        z = lerp(z, edge ? 0 : side * RK.spread, rimW);
        leg.userData.foot.rotation.x = lerp(leg.userData.foot.rotation.x, -(angle + rx) + .47*dip, rimW);
      }
      if (i === 1 && A.patLeg > 0 && rimW < .001) {
        ang = lerp(ang, -.94 - .51 * A.patLeg, A.patLeg);
        leg.userData.foot.rotation.x = .69 * A.patLeg;
      }
      if (A.air > 0) ang = lerp(ang, front ? -1.15 : 1.0, A.air);
      if (A.dig > 0 && front) ang = lerp(ang, -0.55 + Math.sin(t * A.digRate + i * Math.PI) * 0.85, A.dig);
      if (A.reach > 0 && i === A.legIdx) {
        ang = lerp(ang, -1.55, A.reach);
        sc = lerp(sc, 1.0, A.reach);
        z += (i === 1 ? 1 : -1) * A.sweep * 0.55;
      }
      if (this._footDip > 0.002 && i === this.footLeg) {
        const fd = this._footDip;
        ang = lerp(ang, this.footAng, fd) + Math.sin(t * 34) * 0.6 * this.footShake * fd;
        sc = lerp(sc, this.footScale, fd);
        z += (i === 1 || i === 3 ? 1 : -1) * 0.12 * fd;
      }
      if (A.kick > 0) {
        // on his back: front paws up together clutching the stalk, back legs kicking
        const k = A.kick;
        if (front) {
          ang = lerp(ang, A.kF, k);
          sc = lerp(sc, 0.8, k);
          z += (i % 2 ? -1 : 1) * 0.3 * k;
        } else {
          let ha = i === 2 ? A.kHL : A.kHR;
          let hs = 1;
          if (i === 3 && A.kHold > 0) {
            ha = lerp(ha, -1.5, A.kHold); // the right hind foot goes up to his own head and stays there
            hs = 1 + 0.38 * A.kHold;
            z += -0.18 * A.kHold;
          }
          ang = lerp(ang, ha, k);
          sc = lerp(sc, hs, k);
          z += (i % 2 ? -1 : 1) * 0.1 * k;
        }
      }
      if (cl > 0.002) {
        // clinging to a trunk (the actor has pitched the whole cat upright, belly to the bark): paws reach up one after the other, hind legs bent and pushing
        const cph = this.climbPhase + (i % 2 ? Math.PI : 0);
        const sn = Math.sin(cph);
        if (front) {
          ang = lerp(ang, -1.1 - 0.55 * sn, cl);
          sc = lerp(sc, 1.05 + 0.1 * sn, cl);
        } else {
          const sh = Math.sin(cph + 1.7);
          ang = lerp(ang, -0.45 - 0.5 * sh, cl);
          sc = lerp(sc, 0.92, cl);
        }
        z += (i % 2 ? -1 : 1) * 0.09 * cl;
      }
      if (i === A.legIdx) {
        const sd = i === 1 ? 1 : -1;
        ang = lerp(ang, -1.75, A.legUp);
        ang = lerp(ang, -2.6, A.legSweep);
        ang = lerp(ang, -2.35 - rx, A.legFace);
        z += sd * A.legSweep * 0.5;
        sc = lerp(sc, 0.272 / L, A.legUp);
        sc = lerp(sc, 0.24 / L, A.legFace);
      }
      if (!A.turnFeet && (A.fold || A.grab)) {
        const fold = front ? .26 : .45;
        ang = lerp(ang, -rx + (front ? -.43 : .58), A.fold);
        sc *= 1 - fold * A.fold;
        if (front) {
          const reach = .54 * A.grab;
          ang -= reach;
          sc /= Math.cos(reach);
          leg.userData.foot.rotation.x = reach + A.fold * .62;
        }
      }
      if (dream?.leg === i) {
        // Move the toes in ground space. Keep the pads level at contact
        // and let the two-bone solver bend the elbow on the way up.
        const y = Math.cos(ang + rx) * sc - dream.raise;
        const forward = -Math.sin(ang + rx) * sc + dream.reach;
        ang = -rx - Math.atan2(forward, y);
        sc = Math.hypot(y, forward);
        z += side * (dream.raise * .34 + dream.reach * .2);
        leg.userData.foot.rotation.x = -(ang + rx) - dream.raise * .34;
      }
      leg.rotation.x = ang;
      leg.rotation.z = z;
      leg.scale.y = sc;
    }
    if (A.turnFeet) chaseSteps(r, A);
    if (pet && pet.paw) {
      const raised = r.legs[pet.leg], weight = pet.paw * (pet.leg<2 ? 1 - .43*loaf : .42);
      raised.rotation.x -= (.23 - .32*loaf) * weight;
      raised.scale.y *= 1 - .19 * weight;
      raised.userData.foot.rotation.x += (.63 - .56*loaf) * weight;
      raised.userData.foot.rotation.y = (pet.leg ? -1 : 1)*.37*weight;
    }
    this._tenderLegs(dt, t, L);
    this._hindReach(dt, L);

    // neck + head (turn toward what the cat is looking at, shared between neck and head)
    // Clear the pressing paws with her chin so we can see the slow
    // alternation, then settle it back down as she stops.
    const baking = this._knead * loaf;
    const hy = (this._lookYaw + beat.turn) * (1 - A.track) + A.headYaw - cs * CK.yaw * curl + (pet ? 0 : 0.05 * Math.sin(t * 0.7) * (1 - asleep)) + FP.yaw + .145*bank - .026*shift;
    const hp =
      -rx * 0.85 + this._lookPitch + beat.pitch + A.headPitch + 0.55 * dive + 0.32 * this._duck + e.headPitch + asleep * 0.1 - run * 0.1 + FP.dip + (this._nod || 0) +
      Math.sin(ph * 2) * 0.03 * moving - 0.1 * loaf - .238 * baking + 0.3 * flop + CK.pitch * curl + RK.head * rimW;
    r.neck.rotation.y = hy * 0.45;
    r.head.rotation.y = hy * 0.55;
    // Right the seated neck before turning the skull. Otherwise the
    // torso's steep pitch banks the cheeks into the bib at full yaw.
    const upright = .47 * sitW + .29 * rimW;
    r.neck.rotation.x = hp * 0.4 + upright;
    r.head.rotation.x = hp * 0.6 - upright;
    r.neck.position.y = this.neckY0 + d.headR * (beat.lift + .437 * baking + br * .64 + .316*standW + .072*sitW + (d.neckLift ?? 0) * (standW + .45*sitW + .3*loaf)) - .52*bob - d.headR * (d.neckLift ?? 0) * 1.1 * A.stoop - d.headR * .088 * loaf + .054 * d.headR * rimW + CK.neckY * curl;
    r.neck.position.z = this.neckZ0 + d.headR*(.211*sitW-.117*loaf-.156*baking + .4*(d.neckLift ?? 0)*sitW) + .76 * d.headR * rimW + CK.neckZ * curl + A.neckZ + d.headR * (d.neckLift ?? 0) * .7 * A.stoop;
    r.neck.position.x = -cs * CK.neckX * curl + d.headR * (.066*shift+.15*bank);
    // The forequarters rise twice per stride. Keep the gaze level
    // while the shoulder blades move under the nape.
    r.neck.position.y += .81*runPitch*this.neckZ0 - .16*bob - .69*d.headR*A.kick;
    r.neck.position.z += .032*d.headR*weight*Math.cos(2*ph-.6);
    r.neck.position.x += d.headR * .14 * (sitW + rimW) * Math.sin(hy);
    if (pet) {
      r.neck.position.x += d.headR * (pet.side * press * .136 + .74 * pet.shift);
      r.neck.position.z += d.headR * (.10*pet.nudge - .088*pet.boop - .19*pet.dip + .118*pet.sniff);
      r.neck.position.y -= d.headR * (.46 * pet.dip + .12 * pet.boop);
    }
    const cant = pet ? .24*e.headRoll : e.headRoll + Math.sin(t * 0.4) * .02;
    r.head.rotation.z = -.127*bank + cant + beat.roll + A.headRoll + 0.35 * flop * (this.flopSide || 1) - cs * CK.roll * curl + FP.tilt + (this._headLean || 0);

    // jaw (speaking)
    const talk = beat.notes ? beat.jaw : this._speak * (0.14 + 0.2 * Math.abs(Math.sin(t * 10 + Math.sin(t * 3.1) * 2)));
    const mood = this.exprName;
    const worry = mood === 'worried' ? 1 : mood === 'startled' ? .62 : 0;
    const smile = mood === 'happy' || mood === 'fond' || mood === 'content' ? 1 : mood === 'proud' ? .42 : 0;
    r.expression.x = damp(r.expression.x, lerp(smile - worry, 1, press), 8, dt);
    r.expression.y = damp(r.expression.y, worry + .4 * beat.focus, 9, dt);
    r.expression.z = beat.nose;
    r.nose.position.y = d.headR * (.032 * beat.nose + .017 * talk);
    r.whiskers.scale.x = (1.119 - .109*kitten) + .057 * beat.focus - .08 * e.earBack;
    const folded = this.whiskerFold || 0;
    const rubSide = pet ? pet.side : 0;
    // Only the whiskers actually brushed by the finger fold back.
    r.whiskers.morphTargetInfluences[0] = folded * (1-Math.max(0,rubSide));
    r.whiskers.morphTargetInfluences[1] = folded * (1+Math.min(0,rubSide));
    r.whiskers.morphTargetInfluences[2] = pet ? pet.fan : 0;
    r.whiskers.rotation.x = .047 * (worry - smile) - .054 * beat.nose + .026 * press;
    r.jaw.rotation.x = talk + A.jaw;
    r.tongue.pose(pet?.lick || 0,pet?.lickSide || 1);
    // The little painted tongue belongs to speech. Only the lower
    // jaw follows the real tongue while the cat licks its nose.
    r.gape.value = Math.min(1,r.jaw.rotation.x);
    r.headMesh.morphTargetInfluences[0] = Math.max(r.gape.value,pet ? .144*Math.sin(Math.PI*pet.lick) : 0);
    r.headMesh.morphTargetInfluences[3] = clamp(.24*smile+.48*press+.38*beat.nose+.45*(pet?.fan || 0),0,1);
    r.nose.position.z = d.headR*.051*r.headMesh.morphTargetInfluences[3];

    // tail: N short segments; total bend is spread over them so it curves smoothly
    const up = Math.min(e.tailUp, this.tailUpMax);
    const NT = r.tail.length;
    const k = 3 / NT;
    const flat = this.tailFlat;
    const standBase = -1.65 + 1.39 * up - .48*moving - 0.26 * run - this._excite * 0.35 - 0.32 * flat;
    // Account for the seated pelvis pitch. A vertical tail driven into
    // the ground makes the first joint buckle back through the next one.
    r.tail[0].parent.position.set(0, d.bodyH * (1 - .24 * sitW), (-.3 + .077 * sitW) * d.bodyL);
    r.tail[0].rotation.x = standBase * standW - 1.08 * sitW - 1.6 * (loaf + flop) - CK.tailX0 * curl + this._perch * (0.9 * sitW + 0.7 * (loaf + flop));
    if (A.kick > 0) r.tail[0].rotation.x = lerp(r.tail[0].rotation.x, -1.45, A.kick); // the tail lies out behind, clear of the ground
    const settled = clamp(sitW + lieAny, 0, 1);
    const swayAmp = (lerp(e.swayAmp, e.swayAmp * 0.45, settled) * lerp(1, 0.4, moving) + this._excite * 0.25) * this.swayQ;
    const swayRate = e.swayRate + this._excite * 4;
    const wrap = (0.75 * sitW + 0.8 * loaf + 0.3 * flop + CK.tail * curl + 1.9 * A.kick) * k * this.wrapSign + this.tailCurl * 0.5 * this.tailSign;
    const puff = 1 + 0.85 * e.puff;
    this.tailFlick = Math.max(0, this.tailFlick - dt * 2.2);
    const tf = Math.sin(this.tailFlick * Math.PI) * Math.sin(this.tailFlick * 30) * 0.9;
    for (let i = 0; i < NT; i++) {
      if (i > 0) {
        const f = i / (NT - 1); // 0..1 along the tail
        r.tail[i].rotation.x =
          ((0.55 * (1 - run) + this._excite * 0.4) * (1 - f) + (e.hook * .823 + .31 * (1 - run) + this._excite * 0.3) * f * (0.4 + f)) * standW * k * (1 - .41*moving) +
          0.154 * k;
        r.tail[i].rotation.x = r.tail[i].rotation.x * (1 - flat) - 0.2 * k * flat;
      }
      r.tail[i].rotation.z =
        .157*lerp(bank,this.tailLag,i/(NT-1))*(1-.63*i/NT) + weight*.041*Math.sin(ph-i*.56) + Math.sin(t * swayRate - i * 0.55) * swayAmp * (0.3 + (i / NT) * 0.9) * k +
        beat.tail * .24 * smooth(2, NT-1, i) * (1-flat) + Math.sin(t * 30) * A.tailWhip * 0.5 * k + A.tailWhip * 0.4 * k + wrap + tf * k * (0.4 + (i / NT) * 0.9);
      if (A.fan) {
        // Swing forward along the flank he is watching. The tip lags
        // behind the turn instead of whipping through the whole coat.
        const segment = r.tail[i];
        segment.rotation.x = lerp(segment.rotation.x, i ? .24*k : -1.31, A.fan);
        segment.rotation.z = lerp(segment.rotation.z, i ? -1.01*k + A.flick : -.69, A.fan);
      }
      if (i === 0) {
        r.tail[i].scale.set(puff, 1, puff);
        r.tail[i].rotation.y = cs * CK.tailYaw * curl; // swings the whole tail out along the flank before it wraps
      } else r.tail[i].rotation.y = 0; // (set every frame: the contact solve, cats/tailSolve.js, bends the pose after this, and none of that may carry over)
    }

    // a tail laid out on the ground along a given path (world headings per segment), blended in and out
    this._tailLay = damp(this._tailLay, this.tailLay ? 1 : 0, 5, dt);
    if (this._tailLay > 0.003 && this.tailLay) {
      const w = this._tailLay;
      // Solve down the chain once. Updating the root and every
      // descendant per joint also walked the entire coat and face.
      r.tail[0].parent.updateWorldMatrix(true, false);
      const T = this.tailLay;
      for (let i = 0; i < NT; i++) {
        const seg = r.tail[i];
        const yaw = T.yaws[Math.min(i, T.yaws.length - 1)];
        const pit = T.pitches[Math.min(i, T.pitches.length - 1)];
        _dv.set(Math.sin(yaw) * Math.cos(pit), Math.sin(pit), Math.cos(yaw) * Math.cos(pit));
        _qa.setFromUnitVectors(_Y, _dv); // the world rotation that points the segment's axis (+y) along the wanted direction
        seg.parent.matrixWorld.decompose(_dv, _qb, _scale);
        _qb.invert().multiply(_qa);
        seg.quaternion.slerp(_qb, w);
        seg.updateWorldMatrix(false, false);
      }
    }

    // ears (independent): back/out/forward from expression, listening swivel, flick
    this.flickT -= dt;
    if (this.flickT <= 0 && this.noFlick) this.flickT = 1;
    if (this.flickT <= 0) {
      this.flickT = 3 + Math.random() * 5;
      this.flick = 1;
      this.flickSide = Math.random() < 0.5 ? 0 : 1;
    }
    this.flick = Math.max(0, this.flick - dt * 4.5);
    const flickAmt = Math.sin(this.flick * Math.PI) * 0.55;
    for (let i = 0; i < 2; i++) {
      const s = i === 0 ? -1 : 1;
      const back = clamp(e.earBack + A.earBack + (i ? A.earBackR : 0) + this.wet * 0.5 + FP.ear + 0.12 * FP.earSoft + 0.9 * this._duck, 0, 1.2);
      const listening = Math.max(0, s * beat.ear);
      const rub = pet && s * pet.side > 0 ? pet.scratch * press * (.44 + .13*pet.rubY) : 0;
      r.ears[i].rotation.y = s * (.27 + .51 * listening - .18 * beat.focus);
      r.ears[i].rotation.z = this.earBase[i] - s * rub * 0.62 - s * (.18 * listening + .12 * beat.blink) - s * (back * 0.7 + e.earOut + 0.22 * FP.earSoft) + (i === this.flickSide ? s * flickAmt * 0.4 : 0);
      r.ears[i].rotation.x = -rub - .25 * (pet?.ruffle || 0) - 0.12 + .23 * listening - back * 0.9 + e.earFwd * 0.5 + (s > 0 ? 1 : -1) * this._listen * 0.4 + (i === this.flickSide ? -flickAmt * 0.5 : 0);
    }

    // eyes: irregular blinks, slow blinks, widen/half-close, pupil shift + dilation, closed-eye line
    this.blinkT -= dt;
    // Keep a random blink from obscuring the exchange on the doorstep.
    const exchanging = beat.clock > 0 && beat.clock % 11.7 < 5.7 || beat.waiting > 0 && beat.waiting % 8.8 < 5.8;
    if (this.blinkT <= 0 && exchanging) this.blinkT = 1.3;
    if (this.blinkT <= 0 && this.blinkU >= 1 && !this.noBlink && !this.face) {
      this.blinkU = 0;
      const slow = this.blinkSlow || (this.exprName === 'content' && Math.random() < 0.5);
      this.blinkDur = slow ? 1.05 : 0.14 + Math.random() * 0.06;
      this.blinkSlow = false;
      this.blinkT = Math.random() < 0.18 ? 0.22 : Math.min(7, 1.3 + -Math.log(1 - Math.random()) * 2.6);
    }
    if (this.blinkU < 1) this.blinkU = Math.min(1, this.blinkU + dt / this.blinkDur);
    let closed = Math.sin(this.blinkU * Math.PI);
    if (this.blinkDur > 0.5) {
      if (pet) {
        // A small half-blink, a narrow pause, then the longer close.
        const u = this.blinkU;
        closed = .51 * smooth(0,.13,u) - .25 * smooth(.13,.26,u)
          + .74 * smooth(.27,.51,u) - smooth(.68,1,u);
      } else closed = Math.min(1, closed * 1.6);
    }
    const wide = A.eyesWide + FP.wide;
    const lickBlink = pet ? smooth(.09,.38,pet.lick)*(1-smooth(.73,.98,pet.lick)) : 0;
    const open = clamp((e.eye + .08 * beat.focus) * (1 - Math.max(closed,beat.blink,lickBlink)) * (1 + wide * (wide > 0 ? 0.25 : 0.6)), 0, 1.6);
    // The eyes get to a new target first, then centre again as the neck turns.
    const px = clamp(hy * .17 + beat.eyes + .31 * (this.lookYaw-this._lookYaw), -.41, .41) * d.eyeR;
    const py = -clamp(this._lookPitch + beat.pitch + A.headPitch * 0.5 + (pet?.aimY || 0), -1, 1) * d.eyeR * (pet ? .197 : .35);
    const dil = lerp(.394, .65, kitten) + lerp(.394, .145, kitten) * (e.pupil + A.pupil);
    const alert = pet ? Math.abs(pet.interest)+pet.sniff*.6+pet.fan*.44 : 0;
    this._pupil = damp(this._pupil ?? dil,dil+.068*beat.focus+.21*alert,alert>.1 ? 9 : 4,dt);
    for (const eye of r.eyes) {
      // each eye on its own (a wink), and a held shut (asleep, or making biscuits) on top of the expression
      // (oneEye: { side, open 0..1 }: that eye opens while the other stays as it is; one eye, opened, at whoever has woken him)
      const OE = this.oneEye;
      const shut = OE && eye.side === OE.side ? this._eyesShut * (1 - (this._oneOpen || 0)) : this._eyesShut;
      const fc = Math.max(eye.side > 0 ? FP.l : FP.r, shut);
      const lean = pet && pet.side * eye.side > 0 ? pet.cheek * press * .39 : 0;
      const o = open * (1 - fc) * (1 - lean) * (pet ? 1 - .18*smooth(.15,.7,this._lookPitch) : 1);
      // (a performed close goes to the soft closed arc early: a slow blink must never pass through a scowl)
      const lines = pet ? o < .17 : o < (FP.l + FP.r + FP.squeeze > 0.05 || this._eyesShut > 0.05 || beat.blink > .1 ? .37 : .256);
      // Let the outside corners settle as he relaxes into a blink.
      eye.group.rotation.z = eye.side * lerp(.052 + .137 * smooth(.52, 1.16, o), .069, kitten);
      eye.aperture.value = Math.min(1.16, o);
      r.headMesh.morphTargetInfluences[eye.side<0 ? 1 : 2] = 1-smooth(-.12,.71,o);
      eye.ball.visible = !lines;
      // The lid margin on the fur emerges as the last sliver of iris
      // disappears. Keep the authored blinks legible in distant shots.
      const lid = pet ? smooth(.26,.155,o) : Number(lines);
      if (eye.side < 0) r.lids.x = lid;
      else r.lids.y = lid;
      r.lids.z = FP.squeeze;
      r.lids.w = d.eyeStyle === 'round' ? (d.eyeR/d.headR)/.241 : 1;
      eye.gaze.set(px / d.eyeR - eye.side * (0.078 + (this._cross + A.cross) * 0.42), py / d.eyeR, Math.min(.86,this._pupil));
    }

    const W = this.wet;
    const wm = dream?.warm ? Math.max(this.warm, dream.warm) : this.warm;
    r.material.color.setRGB(1 - 0.38 * W + 0.12 * wm, 1 - 0.28 * W + 0.05 * wm, 1 - 0.1 * W - 0.12 * wm);
  }
}
