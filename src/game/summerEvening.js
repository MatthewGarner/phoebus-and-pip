import * as story from '../story/summer.js';
import * as play from '../story/summerPlay.js';
import { state, recordChoice } from './state.js';
import { LAYOUT as L } from '../world/layout.js';
import { snd } from './sound.js';
import { tallyText, foundMoment } from './register.js';
import { nextBuilt } from '../chapters/index.js';
import { catSpheres } from './volumes.js';
import { angDiff } from '../util/geo.js';
import * as tenderStory from '../story/tender.js';

const PI = Math.PI;
const BOX = L.summer.box;
const SEAT_X = L.summer.stepSeat.x;
/** his tail, from inside the box out through the cut in its side and along the ground (world headings and slopes of each segment) */
/**
 * The tail-sit (beat 7): his tail out through the cut and curling forward round the front corner of the box; which stretch of it she
 * sits on; which way she faces (three-quarters to the camera); how far her head turns toward him; the camera (relative to the box).
 */
const BOX_SIT = {
  yaws: [1.0, 1.1, 1.3, 1.5, 1.0, 0.5],
  pitches: [-0.5, -0.3, -0.08, 0, 0, 0],
  seg: 5,
  along: 0.6,
  rumpFwd: 0.16,
  h: 0.15,
  herTurn: 0.45,
  cam: { pos: [0.55, 1.0, 2.0], look: [0.64, 0.76, 0.5], pos2: [0.58, 0.88, 1.3] }, // (the push ends close: fit stops it where both whole heads still have room)
};
const TAIL_OUT = { yaws: [1.25, 1.42, 1.5, 1.52, 1.54, 1.56], pitches: [-0.5, -0.35, -0.1, 0, 0, 0] }; // (out through the cut in the side of the box and along the ground)

/**
 * THE END OF THE DAY (Summer beats 6, 7 and 8). The sun goes low and gold; the windows light.
 *   6  the walk back (their long shadows: the moment `shadow`), then `lap`: the human on the back step with a mug, Pip lifted onto the lap, the
 *      choice, the outcome, and the hand scratching his head
 *   7  `box`: the cardboard box by the door; Phoebus in it, Pip a little apart, looking at it. The first serious moment: everything slows down
 *   8  `ending`: a last held shot of the step at dusk, then the end card
 */
export function createEvening(g, H) {
  const { phoebus, pip, cam, ui } = g;
  const dlg = ui.dialogue;
  const mv = g.treeMoves;
  const human = () => g.human;
  g._boxSit = BOX_SIT; // (for tuning under ?debug)

  // ---------------------------------------------------------------------------------------------------------------
  // the day turns: dressing, sky, windows, the garden birds, the ambience (instant, or over a few seconds)
  // ---------------------------------------------------------------------------------------------------------------
  function setEvening(on = true, { sec = 0 } = {}) {
    const k0 = g.dressing.eveningK;
    const k1 = on ? 1 : 0;
    g.birdsQuiet = on;
    g.musicScale = on ? g.musicScale : 1;
    snd.amb(on ? 'summerEvening' : 'summerDay', { fade: sec || 1 });
    if (sec > 0) g.tween((u) => g.dressing.evening(k0 + (k1 - k0) * u), sec);
    else g.dressing.evening(k1);
  }

  /** resume or restart at beat n: the world as it is at the start of that beat (everything from beat 6 on is in the evening) */
  function placeEvening(n) {
    setEvening(true);
    g.chatterOk = false;
    g.noSeparate = false;
    g.summerGarden.eveningProps.show(n >= 7);
    for (const c of [phoebus, pip]) {
      c.stillTail = false;
      c.anim.noFlick = false;
    }
    g.musicScale = n >= 7 ? 0 : 1;
    cam.setStage('houseWalk');
    if (n >= 7) {
      human().reset();
      sitInBox(phoebus);
      pip.setPos(BOX.x + 1.65, BOX.z + 0.78, -PI / 2);
      pip.mode = 'sit';
      pip.face(-PI / 2);
    } else {
      phoebus.setPos(2.2, 5.4, PI);
      pip.setPos(1.2, 5.0, PI);
    }
  }

  // ---------------------------------------------------------------------------------------------------------------
  // small helpers
  // ---------------------------------------------------------------------------------------------------------------
  const rise = (...args) => mv.motion(...args);
  const lerp = (a, b, t) => a + (b - a) * t;
  const sm = (u) => u * u * (3 - 2 * u);

  function sitInBox(cat) {
    cat.cancelTask();
    cat.collide = false;
    cat.setPos(BOX.x + 0.2, BOX.z + 0.68, 0); // (forward in the mouth and over toward the right wall: his tail goes out through the cut in it and lies along the ground outside)
    cat.heading = 0;
    cat.faceTarget = 0;
    cat.mode = 'sit';
    cat.express('content');
    cat.supportY = 0.03;
    cat.inBox = true;
    // his tail comes round the side of him and lies out on the ground by the mouth of the box (where it can be sat on)
    cat.anim.tailLay = { yaws: [...TAIL_OUT.yaws], pitches: [...TAIL_OUT.pitches] };
    cat.anim._tailLay = 1;
  }

  /** put a cat on the lap (or a raised place) and keep it there: the human's legs and the other cat leave it alone */
  function onLap(cat, x, z, y, heading = 0) {
    cat.cancelTask();
    cat.collide = false;
    cat.pos.x = x;
    cat.pos.z = z;
    cat.heading = heading;
    cat.faceTarget = heading;
    cat.supportY = y;
    human().ignore.add(cat);
  }
  function offLap(cat) {
    cat._lapRide = false;
    human().rest(cat, false);
    cat.supportY = null;
    cat.collide = true;
    cat.airY = 0;
    cat.tiltX = 0;
    human().ignore.delete(cat);
  }

  /** the lowest height at which `upper` rests clear of `lower` (no pair of their volume spheres overlaps), found by raising it */
  function clearAbove(upper, lower, y0, step = 0.01, margin = 0.004) {
    const a = [];
    const b = [];
    const base = upper.lift - (upper.supportY ?? 0); // (what its root rides above the surface it rests on)
    for (let y = y0; y < y0 + 1.0; y += step) {
      upper.supportY = y;
      upper.root.position.y = y + base + upper.airY;
      upper.root.updateMatrixWorld(true);
      lower.root.updateMatrixWorld(true);
      catSpheres(upper, a);
      catSpheres(lower, b);
      let worst = -1e9; // (so a negative margin, a gap, can be asked for)
      for (const p of a) for (const q of b) worst = Math.max(worst, p.r + q.r - Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z));
      if (worst < margin) return y;
    }
    // (never found a clear height: put it back where it was, not at the top of the scan, or a caller that runs this every frame climbs forever)
    upper.supportY = y0;
    upper.root.position.y = y0 + base + upper.airY;
    upper.root.updateMatrixWorld(true);
    return y0;
  }

  // ---------------------------------------------------------------------------------------------------------------
  // the transition: "Evening."
  // ---------------------------------------------------------------------------------------------------------------
  async function toEvening(W) {
    g.chatterOk = false;
    g.setMode('convo');
    g.input.clear();
    ui.hideHint();
    g.goal.set(null);
    ui.fade(1, 1300);
    await W(g.wait(1.4));
    ui.showCaption('Evening.');
    // (behind the black) the day turns, and the cats stand at the far end of the lawn with the house ahead of them
    setEvening(true);
    g.fx.shinyHide();
    g.summerGarden.eveningProps.showDay(false);
    placeEvening(6);
    cam.release();
    cam.setStage('houseWalk');
    cam.snap();
    phoebus.express('content');
    pip.express('content');
    await W(g.wait(2.6));
    ui.hideCaption();
    await W(g.wait(1.0));
    ui.fade(0, 2400);
    await W(g.wait(0.6));
  }

  // ---------------------------------------------------------------------------------------------------------------
  // the walk back, and their shadows
  // ---------------------------------------------------------------------------------------------------------------
  async function shadowWalk(W) {
    state.beat = '6 evening';
    cam.release();
    const lines = play.moments.shadow.lines;
    H.pipOff();
    g.setMode('convo');
    // they walk up the lawn toward the house, the long shadows ahead of them
    phoebus.goTo(0.9, -5.6, { speed: 1.9, tol: 0.2 });
    pip.goTo(0.0, -5.2, { speed: 2.0, tol: 0.25 });
    await W(g.wait(3.2));
    foundMoment(g, 'shadow');
    await H.playLines(
      W,
      lines,
      {
        0: async () => {
          // Pip stops, and looks at hers
          pip.cancelTask();
          pip.express('curious');
          await g.wait(0.7);
          pip.lookAtPoint(pip.pos.x + 0.25, pip.pos.z - 1.3, 0.85);
          pip.express('stunned');
          await g.wait(0.9);
        },
        1: async () => {
          phoebus.cancelTask();
          pip.lookAtPoint(phoebus.pos.x + 0.25, phoebus.pos.z - 1.5, 0.8);
          await g.wait(0.8);
          pip.express('happy');
          pip.look(0, 0);
        },
        2: () => {
          phoebus.look(0.3, 0.5);
          phoebus.express('proud');
        },
        3: () => {
          phoebus.anim.slowBlink();
          phoebus.look(0, 0);
        },
      },
      true
    );
    dlg.hide();
  }

  // ---------------------------------------------------------------------------------------------------------------
  // BEAT 6: the lap
  // ---------------------------------------------------------------------------------------------------------------
  const LAP_SHOT = { pos: [1.55, 1.7, -5.0], look: [0.4, 0.3, -10.6] };
  const LAP_K = 2.0; // the human's size in the close lap shots (human.kSeat): a lap that two of these cats fit on. The change of size is
  // made on a cut (the wide shot of the step is at the ordinary size), so it is never seen happening

  /** a point on the lap: `along` 0 at the hips .. 1 at the knees; `across` (in the human's size) + to the human's right */
  const lapAt = (along, across = 0) => human().lapSpot(along, across * human().k);

  /**
   * The lap close shots. Portrait, and the human is never seen above the collar: the camera is at chest height a little way
   * in front of the feet, tipped down, so the frame runs from the jumper's collar at the top, through the lap and the cats, to the
   * feet; `focus` is kept a little above the middle (the words sit at the bottom).
   */
  function lapShot({ x = SEAT_X - 0.08, back = 2.7, up = 2.2, side = 0.25, lookY = 0.55, lookZ = 0.75, rate = 1.2, snap = false, fit = true } = {}) {
    const z0 = human().seat.z;
    // (fit: both cats' whole heads stay on screen; the camera stands back along its own line only as far as a screen needs)
    cam.setShot({ pos: [x + side, up, z0 + back], look: [x, lookY, z0 + lookZ], rate, snap, fit, ceil: () => (human().upperOn ? human().collarTop() : null) });
    if (snap) cam.snap();
  }

  /** a cat settles on the lap: it presses a hollow there and sits in it (its height follows the cloth as it gives) */
  function ride(cat, extra = null) {
    const Hm = human();
    Hm.rest(cat, true);
    cat._lapRide = true;
    g.waitFor(() => {
      if (!cat._lapRide) return true;
      const r = Hm.lap.rests.get(cat);
      const x = r ? r.x : cat.pos.x;
      const z = r ? r.z : cat.pos.z;
      const top = Hm.lapTop(x, z);
      if (top !== null) cat.supportY = top - Hm.lap.hollowAt(x, z) + (extra ? extra() : 0);
      return false;
    });
  }

  async function lap(W) {
    g.save.beat(6);
    state.beat = '6 lap';
    const Hm = human();
    const conv = story.conversations.lap;
    H.pipOff();
    g.setMode('convo');
    cam.release();
    cam.setStage('houseWalk');
    H.enterConvo(null);
    cam.setShot({ pos: LAP_SHOT.pos, look: LAP_SHOT.look, rate: 1.4, fit: true });
    // the cats wait on the lawn; the human comes out of the back door with a mug
    phoebus.goTo(-0.6, -8.1, { speed: 2.2, tol: 0.15, face: PI });
    pip.goTo(0.15, -8.5, { speed: 2.6, tol: 0.15, face: PI });
    Hm.reset();
    Hm.show(true);
    Hm.setPos(0.0, -12.4, 0);
    // the first line sets the scene: the human on the step, Pip lifted up, the lap
    await H.playLines(
      W,
      [conv.intro[0]],
      {
        0: async () => {
          Hm.hall(true);
          snd.sfx('doorCreak', { volume: 0.5 });
          Hm.holdMug(true);
          await g.wait(0.5);
          // Pip gets there first
          pip.express('happy');
          pip.goTo(SEAT_X + 0.95, -9.0, { speed: 4.6, tol: 0.15, face: PI });
          await Hm.sitOnStep(SEAT_X, 0);
          Hm.hall(false);
          g.noSeparate = true;
          snd.sfx('sit', { volume: 0.3 });
          // the hand comes down, lifts her, and sets her on the lap
          await liftPip(W);
        },
      },
      true
    );
    // cut to close: the lap, Pip on it, the human from the collar down (the lap shots are at their own size: see LAP_K)
    Hm.kSeat = LAP_K;
    Hm.k = LAP_K;
    Hm.upperOn = true;
    Hm.update(0);
    {
      const to = lapAt(PIP_LAP.along, PIP_LAP.across);
      pip.pos.x = to.x;
      pip.pos.z = to.z;
      pip.supportY = to.y - Hm.SINK;
    }
    phoebus.setPos(SEAT_X + 1.1, Hm.seat.z + 2.3, PI);
    lapShot({ snap: true });
    await H.playLines(
      W,
      conv.intro.slice(1),
      {
        0: () => {
          phoebus.faceToward(SEAT_X, -10.5);
          phoebus.express('stunned');
          phoebus.anim.slowBlink();
        },
        1: () => {
          pip.express('happy');
          pip.lookAtPoint(phoebus.pos.x, phoebus.pos.z, 0.25);
        },
      },
      true
    );
    const idx = await W(dlg.choose(conv.options));
    const opt = conv.options[idx];
    recordChoice('lap', opt.style);
    const style = opt.style;
    const outcomeHooks = lapOutcome(style, W);
    await H.playLines(W, opt.outcome, outcomeHooks, true);
    // after: the hand comes down on his head, behind the ear, and he leans into it; then the other hand, for her
    await H.playLines(W, conv.after, lapAfter(style, W), true);
    dlg.hide();
    // a long moment of it: the hands keep on, he keeps leaning, the purr
    await W(g.wait(3.6));
    return style;
  }

  /** where Pip sits on the lap, by the style chosen (beside / ahead: over to the left thigh, toward the knee; pace: the middle) */
  const PIP_LAP = { along: 0.72, across: -0.16 };

  async function liftPip(W) {
    const Hm = human();
    pip.cancelTask();
    pip.collide = false;
    Hm.ignore.add(pip);
    pip.faceToward(SEAT_X, -10.3);
    await W(g.wait(0.35));
    // the hand comes down from above, under her chest; she goes up in it, hanging, and is set down on the lap
    const side = 1;
    const x0 = pip.pos.x;
    const z0 = pip.pos.z;
    const gy = g.world.heightAt(x0, z0);
    pip.express('startled');
    pip.anim.excite = 0.6;
    snd.sfx('squeak', { volume: 0.4, pitch: 1.5 });
    const k = Hm.k;
    await W(
      rise(1.0, (u) => {
        const e = sm(Math.min(1, u * 1.6));
        Hm.hand.reach(pip.pos.x + 0.05, gy + 0.32 * k + 0.06 * e, pip.pos.z, { side, curl: 0.5, speed: 9 });
      })
    );
    const to = lapAt(PIP_LAP.along, PIP_LAP.across);
    await W(
      rise(1.25, (u) => {
        const e = sm(u);
        pip.pos.x = lerp(x0, to.x, e);
        pip.pos.z = lerp(z0, to.z, e);
        pip.airY = Math.sin(Math.PI * Math.min(1, e * 1.0)) * 0.15 + lerp(0, to.y + 0.1, e);
        pip.heading = lerp(pip.heading, 0.15, 0.1);
        pip.faceTarget = 0.15;
        Hm.hand.reach(pip.pos.x + 0.03, gy + 0.32 * k + pip.airY * 0.98, pip.pos.z, { side, curl: 0.5, speed: 12 });
      })
    );
    // set down on the lap: she sinks into it a little, and sits
    pip.airY = 0;
    onLap(pip, to.x, to.z, to.y, 0.15);
    ride(pip);
    // (she settles straight down into a loaf: the lap gives under her)
    pip.mode = 'lie';
    pip.anim.excite = 0;
    pip.express('happy');
    snd.sfx('sit', { volume: 0.25 });
    Hm.hand.reach(pip.pos.x, to.y + 0.75, pip.pos.z, { side, curl: 0, speed: 6 });
    await W(g.wait(0.5));
    Hm.hand.hide();
  }

  /** for `sec` seconds, every frame, lift `upper` just enough that it rests clear of `lower` (a body changing shape on top of another) */
  function keepAbove(upper, lower, sec) {
    const t0 = g.time;
    g.waitFor(() => {
      const y = clearAbove(upper, lower, upper.supportY ?? 0, 0.005, -0.012); // (resting on her: a hair clear, so a pose blending in a frame behind does not overlap)
      if (y > (upper.supportY ?? 0)) upper.supportY = y;
      else upper.supportY = upper.supportY ?? 0;
      return g.time - t0 > sec;
    });
  }

  /** (beside, on the lap) move `cat` sideways until its volumes just touch `other`'s: touching, never overlapping */
  function touchSideways(cat, other) {
    const dir = Math.sign(other.pos.x - cat.pos.x) || 1;
    let gap = 1;
    for (let i = 0; i < 30 && Math.abs(gap) > 0.003; i++) {
      cat.root.updateMatrixWorld(true);
      other.root.updateMatrixWorld(true);
      const a = [];
      const b = [];
      catSpheres(cat, a);
      catSpheres(other, b);
      gap = 1e9;
      for (const p of a) for (const q of b) gap = Math.min(gap, Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) - p.r - q.r);
      cat.pos.x += dir * gap * 0.8;
      cat.root.position.x = cat.pos.x;
    }
  }
  /** for `sec` seconds keep `cat` just touching `other` (poses change shape as they settle) */
  function keepTouching(cat, other, sec) {
    const t0 = g.time;
    g.waitFor(() => {
      if (!cat._lapRide) return true;
      touchSideways(cat, other);
      return g.time - t0 > sec;
    });
  }

  /** on the lap his tail comes round to the side and lies along his hip (it would trail back through the human otherwise) */
  function lapTail() {
    phoebus.anim.tailLay = { yaws: [1.5, 1.1, 0.7, 0.35, 0.1, 0], pitches: [-0.15, -0.2, -0.2, -0.2, -0.15, -0.1] };
  }

  /** a jump from the lawn up onto the lap at (to), ending facing `face` */
  async function jumpOnto(to, face, dur = 0.78, arc = 0.5, clearOf = null) {
    const Hm = human();
    phoebus.cancelTask();
    phoebus.collide = false;
    Hm.ignore.add(phoebus);
    phoebus.play('jump', { dur: dur + 0.2 });
    const from = { x: phoebus.pos.x, z: phoebus.pos.z, h: phoebus.heading };
    await rise(dur, (u) => {
      const e = sm(u);
      phoebus.pos.x = lerp(from.x, to.x, e);
      phoebus.pos.z = lerp(from.z, to.z, e);
      const r = sm(Math.min(1, u / 0.5)); // (round to face the camera while he is still well clear of her)
      phoebus.heading = from.h + angDiff(from.h, face) * r;
      phoebus.faceTarget = phoebus.heading;
      phoebus.supportY = lerp(0, to.y, e);
      phoebus.airY = Math.sin(PI * u) * arc;
      // (over another cat, never through her: lifted just clear of her, in the same frame)
      if (clearOf) phoebus.supportY = Math.max(phoebus.supportY, clearAbove(phoebus, clearOf, phoebus.supportY, 0.01, -0.06));
    });
    phoebus.airY = 0;
    phoebus.heading = face;
    phoebus.face(face);
    snd.sfx('land', { volume: 0.4 });
  }

  function lapOutcome(style, W) {
    const Hm = human();
    if (style === 'ahead') {
      return {
        0: async () => {
          // I was going to sit there first anyway: a wiggle, and up he goes. There is not room.
          phoebus.express('proud');
          // (round to the side of the human's right leg, and up from there: in front, the legs are in the way)
          await phoebus.goTo(SEAT_X + 1.2, Hm.seat.z + 1.1, { speed: 2.0, tol: 0.12, face: -PI / 2 });
          await Promise.race([g.waitFor(() => Math.abs(angDiff(phoebus.heading, -PI / 2)) < 0.15), g.wait(1.5)]);
          await phoebus.play('wiggle', { dur: 0.7 });
          pip.lookAtPoint(phoebus.pos.x, phoebus.pos.z, 0.3);
          const to = lapAt(PIP_LAP.along - 0.14, PIP_LAP.across + 0.21); // (half over her back, half on the lap)
          to.y += 0.7; // (he comes down on top of her: the arc ends above her, and he settles from there)
          phoebus.restOn = pip; // (from here he is kept on her, never in her: see main.js restOnOthers)
          await jumpOnto(to, -0.1, 0.85, 0.75);
          // (he comes down in a loaf, half on her and half on the lap)
          phoebus.mode = 'lie';
          lapShot({ x: phoebus.pos.x - 0.1, lookY: 0.95 });
          // there is not room: she is squashed down flat under him, and he settles onto her back and the lap (every frame he is
          // kept just clear of her, so he comes to rest ON her)
          pip.lookTarget = null;
          pip.look(0, 0);
          pip.express('startled');
          pip.mode = 'lie';
          pip.play('flinch', { dur: 0.7 });
          snd.sfx('pipSqueak', { volume: 0.6 });
          const top = (Hm.lapTop(phoebus.pos.x, phoebus.pos.z) ?? to.y) - Hm.SINK;
          const y0 = phoebus.supportY;
          await rise(0.7, (u) => {
            // (down onto her: each frame no lower than just clear of her)
            const y = lerp(y0, top, sm(u));
            phoebus.supportY = y;
          });
          await g.wait(0.6);
          Hm.rest(phoebus, true);
          lapTail();
          await g.wait(0.4);
        },
        1: () => {
          // 'Oof. Both of you? Really?': the mug goes up, a little
          Hm.lean = -0.1;
          phoebus.express('proud');
          pip.express('stunned');
          g.wait(1.4).then(() => (Hm.lean = 0));
        },
      };
    }
    if (style === 'pace') {
      return {
        0: async () => {
          // Stay. I'll take the step: he hops up onto the step beside the human and sits against the leg. Not the lap. Next to it.
          phoebus.express('content');
          const F = Hm.lap.frame;
          const sx = SEAT_X + (F.half + 0.17 * Hm.k + phoebus.dims.bodyW * 0.95 + 0.02);
          const sz = Hm.seat.z + 0.32;
          await phoebus.goTo(sx + 0.15, -9.6, { speed: 1.6, tol: 0.1, face: PI });
          await g.waitFor(() => Math.abs(angDiff(phoebus.heading, PI)) < 0.15);
          phoebus.cancelTask();
          phoebus.collide = false;
          Hm.ignore.add(phoebus);
          phoebus.play('jump', { dur: 0.8 });
          const f2 = { x: phoebus.pos.x, z: phoebus.pos.z };
          const stepY = L.doorstep.h;
          await rise(0.62, (u) => {
            const e = sm(u);
            phoebus.pos.x = lerp(f2.x, sx, e);
            phoebus.pos.z = lerp(f2.z, sz, e);
            phoebus.supportY = lerp(0, stepY, e);
            phoebus.airY = Math.sin(PI * u) * 0.22;
            phoebus.heading = lerp(PI, 0.25, sm(u));
            phoebus.faceTarget = phoebus.heading;
          });
          phoebus.airY = 0;
          phoebus.mode = 'sit';
          phoebus.face(0.25);
          // (his tail lies out along the step, away from the human)
          phoebus.anim.tailLay = { yaws: [2.4, 1.9, 1.5, 1.2, 0.9, 0.7], pitches: [-0.5, -0.35, -0.1, 0, 0, 0] };
          await g.wait(0.6);
          // he leans against the leg: in until his flank just touches it
          for (let i = 0; i < 30; i++) {
            phoebus.root.updateMatrixWorld(true);
            const a = [];
            catSpheres(phoebus, a);
            let gap = 1e9;
            for (const p of a) gap = Math.min(gap, Hm.gapTo(p.x, p.y, p.z, p.r));
            if (Math.abs(gap) < 0.004) break;
            phoebus.pos.x -= gap * 0.7;
            phoebus.root.position.x = phoebus.pos.x;
          }
          pip.lookAtPoint(phoebus.pos.x, phoebus.pos.z, 0.5);
          phoebus.anim.lean = 0.12;
          // (wider, to take in both: her on the lap, him on the step against the leg)
          lapShot({ x: (pip.pos.x + phoebus.pos.x) / 2 - 0.12, back: 3.3, side: 0.05, lookY: 0.4, lookZ: 0.6 });
          await g.wait(0.9);
        },
        1: () => {
          phoebus.anim.slowBlink();
          phoebus.express('content');
          pip.lookTarget = null;
          pip.look(0, 0);
        },
      };
    }
    // beside: Move over, then. Pip moves over a whole centimetre. He gets up beside her. They overlap.
    return {
      0: async () => {
        phoebus.express('content');
        // (round to the side of the human's right leg, and up from there: in front, the legs are in the way)
        await phoebus.goTo(SEAT_X + 1.2, Hm.seat.z + 1.1, { speed: 2.0, tol: 0.12, face: -PI / 2 });
        await Promise.race([g.waitFor(() => Math.abs(angDiff(phoebus.heading, -PI / 2)) < 0.15), g.wait(1.5)]);
        await g.wait(0.3);
        // Pip moves over a whole centimetre (it is visible)
        pip.lookAtPoint(phoebus.pos.x, phoebus.pos.z, 0.2);
        pip.express('worried');
        const px0 = pip.pos.x;
        await rise(0.5, (u) => {
          pip.pos.x = lerp(px0, px0 - 0.012, sm(u));
        });
        await g.wait(0.6);
        // up, beside her on the other thigh, a little further back (nearer the human: there is not room for two heads in a row)
        const to = lapAt(0.38, 0.17);
        await jumpOnto(to, -0.12);
        phoebus.mode = 'sit';
        onLap(phoebus, phoebus.pos.x, phoebus.pos.z, to.y, -0.12);
        ride(phoebus);
        g.noSeparate = false; // (side by side on the lap: the ordinary separation keeps them touching and never through each other)
        pip.lookTarget = null;
        pip.look(0, 0);
        await g.wait(0.7);
        // they overlap: as close as two cats can be without being one
        touchSideways(phoebus, pip);
        H.press(true);
        lapTail();
        pip.express('happy');
        phoebus.express('content');
      },
    };
  }

  /** after: the hand on his head, and then a second hand, for her */
  function lapAfter(style, W) {
    const Hm = human();
    return {
      0: async () => {
        // A hand comes down and scratches the top of his head, just behind the ear.
        phoebus.express('content');
        pip.express('content');
        if (style === 'pace') {
          Hm.lean = 0.12;
          phoebus.face(0.45);
        } else {
          // he sinks into a loaf on the lap
          phoebus.mode = 'lie';
          if (style === 'beside') keepTouching(phoebus, pip, 60); // (for as long as they are on the lap: their poses keep changing shape)

          await g.wait(1.0);
        }
        // in close on him: the arm comes over from the shoulder, the hand lands on his head
        phoebus.root.updateMatrixWorld(true);
        const hz = phoebus.pos.z - Hm.seat.z;
        lapShot({ x: phoebus.pos.x - 0.02, back: hz + 1.75, up: 2.1, side: 0.12, lookY: style === 'pace' ? 0.35 : 0.8, lookZ: hz - 0.1, rate: 1.0 });
        Hm.scratch(phoebus, { side: 1 });
        await g.wait(1.4);
        phoebus.anim.slowBlink();
        // head pushing up into the hand
        let on = true;
        g.waitFor(() => {
          if (!on) return true;
          phoebus.look(0, -0.3 - 0.08 * Math.sin(g.time * 2.4));
          return false;
        });
        phoebus.lapPush = () => (on = false);
        snd.sfx('purrStart', { volume: 0.5 });
        snd.loop('purr', true, { volume: 0.55, fade: 1.6 });
        await g.wait(1.4);
        phoebus.express('sleepy');
      },
      1: async () => {
        // '...There appear to be two hands. I had not counted the hands.' The mug goes down on the step; the other hand comes
        // to her. He melts: eyes shut, ears soft, his head pushed up into the hand, leaning in.
        phoebus.anim.eyesShut = 1;
        phoebus.express('asleep');
        phoebus.anim.lean = style === 'pace' ? 0.4 : 0.5;
        phoebus.anim.headLean = -0.12;
        await putMugDown();
        if (style === 'pace') lapShot({ x: (phoebus.pos.x + pip.pos.x) / 2 - 0.12, back: 3.3, side: 0.05, lookY: 0.6, lookZ: 0.6, rate: 0.8 });
        else if (style === 'ahead') lapShot({ x: (phoebus.pos.x + pip.pos.x) / 2, back: 2.6, up: 2.2, side: 0.15, lookY: 0.95, lookZ: 0.7, rate: 0.8 });
        else lapShot({ x: (phoebus.pos.x + pip.pos.x) / 2, back: 2.45, up: 2.15, side: 0.15, lookY: 0.75, lookZ: 0.7, rate: 0.8 });
        Hm.stroke(pip, { side: -1, head: true }); // (on her head, where it is seen from in front, not along a back the camera cannot see)
        await g.wait(0.9);
        pip.anim.eyesShut = 1;
        pip.express('content');
        await g.wait(1.2);
        phoebus.anim.slowBlink();
      },
    };
  }

  /** the mug goes down on the step beside the human (and stays there), so that both hands are free */
  async function putMugDown() {
    const Hm = human();
    const x = Hm.seat.x - (Hm.lap.frame.half + 0.36 * Hm.k);
    const z = Hm.seat.z + 0.12;
    await Hm.putMugDown(x, z, L.doorstep.h);
  }

  // after the lap: the human gets up and goes in; the cats are left in the last of the light
  async function humanLeaves(W) {
    const Hm = human();
    if (phoebus.lapPush) phoebus.lapPush();
    phoebus.look(0, 0);
    phoebus.anim.eyesShut = 0;
    pip.anim.eyesShut = 0;
    phoebus.anim.headLean = 0;
    Hm.stopScratch();
    Hm.stopStroke();
    Hm.lean = 0;
    snd.loop('purr', false, { fade: 1.8 });
    phoebus.anim.lean = 0;
    pip.anim.lean = 0;
    // the cats get down (a little reluctantly), and the human puts the mug away and goes in
    for (const c of [phoebus, pip]) {
      if (c.supportY !== null && c.supportY > 0.1) {
        c.mode = 'stand';
      }
    }
    const sx = Hm.legs[0].ankle.x;
    void sx;
    if (phoebus.restOn) {
      // (he jumps down from where he really is: on top of her)
      phoebus.supportY = (phoebus.supportY ?? 0) + Math.max(0, phoebus.root.position.y - (phoebus.lift + phoebus.airY));
      phoebus.restOn = null;
    }
    for (const c of [phoebus, pip]) {
      c._lapRide = false; // (the cloth lets go of them as they jump down)
      Hm.rest(c, false);
    }
    await W(
      Promise.all(
        [phoebus, pip].map(async (c) => {
          if (c.supportY === null || c.supportY < 0.1) return;
          const from = { x: c.pos.x, z: c.pos.z, y: c.supportY };
          // (down to the lawn either side of the legs, not in among them)
          const F = Hm.lap.frame;
          const off = F.half + 0.17 * Hm.k + c.dims.bodyW + 0.25;
          const to = { x: SEAT_X + (c === pip ? -off : off), z: Hm.seat.z + 1.15 + (c === pip ? 0 : 0.2) };
          // (she goes a moment after him, and each turns outward on the way down: never round into the other)
          if (c === pip) await g.wait(0.35);
          const h0 = c.heading;
          const h1 = c === pip ? -PI / 2 : PI / 2;
          c.play('jump', { dur: 0.8 });
          await rise(0.6, (u) => {
            const e = sm(u);
            c.pos.x = lerp(from.x, to.x, e);
            c.pos.z = lerp(from.z, to.z, e);
            c.heading = h0 + angDiff(h0, h1) * sm(Math.min(1, u * 1.4));
            c.faceTarget = c.heading;
            c.supportY = lerp(from.y, 0, e * e);
            c.airY = Math.sin(PI * u) * 0.28;
          });
          c.airY = 0;
        })
      )
    );
    for (const c of [phoebus, pip]) offLap(c);
    phoebus.anim.tailLay = null;
    H.press(false);
    g.noSeparate = false;
    // the human picks the mug up off the step; then (on a cut back to the wide shot of the step, at the ordinary size) stands and goes in
    await W(g.wait(0.4));
    await W(Hm.pickUpMug());
    await W(g.wait(0.5));
    Hm.kSeat = 1;
    Hm.k = 1;
    Hm.upperOn = false;
    Hm.update(0);
    for (const c of [phoebus, pip]) {
      c.mode = 'sit';
      c.face(PI);
    }
    phoebus.setPos(SEAT_X + 0.9, Hm.seat.z + 1.5, PI);
    pip.setPos(SEAT_X - 0.75, Hm.seat.z + 1.4, PI);
    cam.setShot({ pos: LAP_SHOT.pos, look: LAP_SHOT.look, rate: 1.4, snap: true, fit: true });
    cam.snap();
    await W(g.wait(0.6));
    await W(Hm.standUp());
    Hm.hall(true);
    snd.sfx('doorCreak', { volume: 0.4 });
    await W(Hm.walkTo(0.05, -12.2, { speed: 0.9, tol: 0.2 }));
    Hm.hall(false);
    await W(g.wait(0.6));
    Hm.show(false);
  }

  // ---------------------------------------------------------------------------------------------------------------
  // BEAT 7: the box
  // ---------------------------------------------------------------------------------------------------------------
  const BOX_SHOT = { pos: [-0.5, 1.4, -4.9], look: [-0.5, 0.5, -10.2] };
  const BOX_SHOT2 = { pos: [-0.52, 1.28, -5.7], look: [-0.52, 0.55, -10.2] };

  async function box(W) {
    g.save.beat(7);
    state.beat = '7 box';
    const conv = story.conversations.box;
    g.chatterOk = false;
    // the music falls away before the scene; the evening ambience stays, low
    snd.music.stop({ fade: 3.5 });
    g.musicScale = 0;
    snd.loop('purr', false, { fade: 0.5 });
    // set the scene: the box and the recycling are there; Phoebus is in the box; Pip sits a little apart, looking at it
    g.setMode('convo');
    H.pipOff();
    ui.hideHint();
    dlg.hide();
    ui.fade(1, 900);
    await W(g.wait(1.0));
    g.summerGarden.eveningProps.show(true);
    human().reset();
    g.noSeparate = false;
    cam.release();
    H.enterConvo(null);
    sitInBox(phoebus);
    phoebus.look(0, 0.02);
    const pipSpot = { x: BOX.x + 1.65, z: BOX.z + 0.78 };
    pip.cancelTask();
    pip.setPos(pipSpot.x, pipSpot.z, -PI / 2 - 0.1);
    pip.collide = true;
    pip.mode = 'sit';
    pip.express('neutral');
    pip.stillTail = true;
    pip.lowTail = true;
    pip.anim.noFlick = true;
    phoebus.stillTail = false;
    phoebus.lowTail = true;
    cam.setShot({ pos: BOX_SHOT.pos, look: BOX_SHOT.look, pos2: BOX_SHOT2.pos, look2: BOX_SHOT2.look, dur: 150, rate: 6, snap: true });
    cam.snap();
    // everything slower: the words come more slowly, they stay longer, and there is a pause between one and the next
    dlg.cps = 40;
    dlg.minHold = 1300;
    await W(g.wait(0.2));
    ui.fade(0, 1800);
    await W(g.wait(0.4));
    // hold on Pip, completely still, for a couple of seconds before her first line
    await W(g.wait(3.2));
    const gap = (sec) => g.wait(sec);
    const slow = async (lines, hooks = {}, gapSec = 1.5) => {
      for (let i = 0; i < lines.length; i++) {
        const h = hooks[i] ? Promise.resolve(hooks[i]()) : null;
        await W(Promise.all([dlg.show(lines[i]), h]));
        dlg.hide();
        await W(gap(gapSec));
      }
    };
    const intro = conv.intro;
    await slow(
      intro,
      {
        0: () => {
          // 'do I go in it?': his ears turn toward her
          phoebus.anim.listen = 1;
          phoebus.lookAtPoint(pip.pos.x, pip.pos.z, -0.05);
        },
        1: () => {
          phoebus.anim.listen = 0;
          phoebus.look(0.0, 0.0);
        },
        3: async () => {
          // his thought: he looks from the box to her
          phoebus.lookTarget = null;
          phoebus.look(0, 0.35);
          await g.wait(2.0);
          phoebus.lookAtPoint(pip.pos.x, pip.pos.z, 0.0);
        },
        4: () => {
          // Let his eyes reach her before he turns. Keep the second
          // eye just in view below the open flap.
          phoebus.look(.976, -.142);
          phoebus.express('fond');
          pip.look(.163, -.204);
        },
        5: () => {
          phoebus.lookTarget = null;
          phoebus.look(0.1, 0.5);
        },
        8: () => {
          phoebus.lookAtPoint(pip.pos.x, pip.pos.z, 0);
          phoebus.express('proud');
        },
        10: () => phoebus.express('content'),
      },
      1.6
    );
    pip.look(0,0);
    dlg.minHold = 1300;
    const idx = await W(dlg.choose(conv.options));
    const opt = conv.options[idx];
    recordChoice('box', opt.style);
    const style = opt.style;
    const outHooks = boxOutcome(style, W);
    await slow(opt.outcome, outHooks, 1.6);
    // after: she sits on his tail; one flick; he keeps still and allows it
    await slow(style === 'ahead' ? conv.afterScuffle : conv.after, boxAfter(style, W), 1.7);
    // the last image of the scene, without words: she looks up at him, and blinks, slowly, on purpose; he blinks back
    await slow(tenderStory.blink.summer.box, boxBlink(), 2.4);
    dlg.minHold = 0;
    dlg.cps = 80;
    dlg.hide();
    return style;
  }

  /** the world positions of Phoebus's tail joints (root to tip) */
  function tailPoints() {
    phoebus.root.updateMatrixWorld(true);
    return phoebus.rig.tail.map((seg) => {
      const v = new (phoebus.root.position.constructor)();
      seg.getWorldPosition(v);
      return v;
    });
  }
  /** the deepest overlap of a cat's body spheres with Phoebus's tail spheres (negative: how far clear of it) */
  function clearOfTail(cat) {
    cat.root.updateMatrixWorld(true);
    phoebus.root.updateMatrixWorld(true);
    const a = [];
    const b = [];
    catSpheres(cat, a);
    catSpheres(phoebus, b);
    let worst = -1e9; // (negative: the clearance, so a margin clear of it can be asked for)
    // (her body, and the root of her own tail, which sits on her rump: the rest of her tail bends clear by itself)
    for (let i = 0; i < a.length; i++) {
      const p = a[i];
      if (p.kind !== 'body' && i !== 4) continue;
      for (const q of b) if (q.kind === 'tail') worst = Math.max(worst, p.r + q.r - Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z));
    }
    return worst;
  }

  /** his tail stays out through the doorway until he is clear of the box (a tail swinging up through the roof would clip it) */
  function tailOffWhenOut() {
    g.waitFor(() => {
      if (phoebus.pos.z > BOX.z + BOX.d / 2 + 0.45 || !phoebus.anim.tailLay) {
        phoebus.anim.tailLay = null;
        return true;
      }
      return false;
    });
  }

  function boxOutcome(style, W) {
    const out = {};
    const B = BOX;
    if (style === 'beside') {
      out[0] = async () => {
        // he gets out of the box, walks over, and sits down against her
        phoebus.express('content');
        phoebus.look(0, 0);
        phoebus.cancelTask();
        phoebus.mode = 'stand';
        phoebus.supportY = null;
        phoebus.collide = true;
        await g.wait(0.9);
        phoebus.inBox = false;
        tailOffWhenOut();
        await phoebus.goTo(B.x + 0.0, B.z + B.d / 2 + 1.5, { speed: 0.85, tol: 0.12 });
        const spot = H.contactSpot(pip, phoebus, 1, 0.01, pip.pos.x, pip.pos.z, pip.heading);
        await phoebus.goTo(spot.x, spot.z, { speed: 1.0, tol: 0.06, face: pip.heading });
        phoebus.mode = 'sit';
        phoebus.face(pip.heading);
        H.press(true);
        await g.wait(1.2);
      };
      out[1] = () => {
        phoebus.anim.slowBlink();
        pip.anim.slowBlink();
      };
    } else if (style === 'ahead') {
      out[0] = async () => {
        // a short, undignified scuffle: out of the box, a pounce, a roll, a tangle of legs and tails; a draw; both sat on
        phoebus.cancelTask();
        tailOffWhenOut();
        phoebus.inBox = false;
        phoebus.mode = 'stand';
        phoebus.supportY = null;
        phoebus.collide = true;
        phoebus.express('content');
        pip.stillTail = false;
        pip.anim.noFlick = false;
        pip.express('happy');
        pip.mode = 'stand';
        await phoebus.goTo(B.x + 0.0, B.z + B.d / 2 + 1.5, { speed: 1.8, tol: 0.15 });
        await phoebus.goTo(B.x + 1.4, B.z + 1.9, { speed: 2.6, tol: 0.2 });
        phoebus.faceToward(pip.pos.x, pip.pos.z);
        pip.faceToward(phoebus.pos.x, phoebus.pos.z);
        await g.wait(0.3);
        pip.play('pounce', { dur: 0.9 });
        phoebus.play('swipe', { dur: 0.9, variant: 'bat', leg: 1 });
        await g.wait(0.45);
        g.stage.puffAt(pip, 0.3);
        g.stage.puffAt(phoebus, 0.35);
        const a = pip.play('tumble', { dur: 1.7 });
        await g.wait(0.35);
        const b = phoebus.play('tumble', { dur: 1.8 });
        await Promise.all([a, b]);
        pip.mode = 'flop';
        phoebus.mode = 'flop';
        g.fx.burst(pip.pos.x, 0.3, pip.pos.z, 8, { speed: 1.4, size: 0.05 });
        pip.express('happy');
        phoebus.express('stunned');
        await g.wait(1.0);
      };
      out[1] = () => {
        pip.express('curious');
        pip.anim.slowBlink();
      };
      out[2] = () => {
        phoebus.express('proud');
        phoebus.mode = 'sit';
      };
    } else {
      out[0] = async () => {
        // he stays in the box; they look at each other
        phoebus.look(0, 0);
        phoebus.lookAtPoint(pip.pos.x, pip.pos.z, 0.0);
        await g.wait(1.0);
        pip.lookAtPoint(phoebus.pos.x, phoebus.pos.z, 0.0);
        pip.stillTail = false;
        await g.wait(2.2);
        phoebus.anim.slowBlink();
        pip.anim.slowBlink();
      };
      out[1] = () => {
        pip.express('content');
        phoebus.express('content');
      };
    }
    return out;
  }

  /**
   * The box blink (tender.blink.summer.box): the emotional peak of the chapter. A close two-shot pushing slowly in; she looks up at
   * him and blinks, slowly, on purpose; a long moment; he looks down at her and blinks back; and it is held a beat longer than is
   * comfortable before the scene lets go.
   */
  function boxBlink() {
    const herSide = () => g.tender.sideOf(pip, phoebus);
    const hisSide = () => g.tender.sideOf(phoebus, pip);
    return {
      0: async () => {
        // She looks up at him, and blinks. Slowly. On purpose, this time.
        boxTwoShot(16);
        herLookUp();
        pip.express('neutral'); // (eyes wide open first, so the slow close reads)
        // (he is looking at her, eyes open: he sees it)
        hisLookDown(0.28);
        phoebus.express('stunned');
        await g.wait(1.8);
        await pip.anim.perform('slowBlink', { side: herSide(), hold: 0.8 });
        pip.express('fond');
        await g.wait(1.2);
      },
      1: async () => {
        // He blinks back.
        hisLookDown(0.28);
        phoebus.express('fond');
        await g.wait(1.7);
        await phoebus.anim.perform('slowBlink', { side: hisSide(), hold: 1.0 });
        phoebus.express('fond');
        await g.wait(2.8);
      },
    };
  }

  /**
   * The tail-sit two-shot, for a phone held upright: from in front of the box and a little above, so his face in the mouth of the
   * box is high in the picture and hers, nearer and lower, below it: one diagonal. The camera keeps both whole heads on screen
   * (fit), standing back from the authored place only if a screen needs it. push: seconds of a slow push in.
   */
  function boxTwoShot(push) {
    const K = BOX_SIT;
    const o = { pos: K.cam.pos.map((v, i) => v + [BOX.x, 0, BOX.z][i]), look: K.cam.look.map((v, i) => v + [BOX.x, 0, BOX.z][i]), rate: 1.2, fit: true };
    if (push) Object.assign(o, { pos2: K.cam.pos2.map((v, i) => v + [BOX.x, 0, BOX.z][i]), look2: o.look, dur: push });
    cam.setShot(o);
  }
  /** his look down at her: the head goes part of the way round and the eyes the rest, so his face stays to the camera */
  function hisLookDown(pitch) {
    const yaw = Math.atan2(pip.pos.x - phoebus.pos.x, pip.pos.z - phoebus.pos.z);
    phoebus.lookTarget = null;
    phoebus.look(Math.max(-0.6, Math.min(0.6, angDiff(phoebus.heading, yaw) * 0.45)), pitch);
  }
  /** her look up at him: turned toward him and tipped up, but only so far round that her face (both eyes) stays to the camera */
  function herLookUp() {
    phoebus.root.updateMatrixWorld(true);
    const hp = new (phoebus.root.position.constructor)();
    phoebus.rig.head.getWorldPosition(hp);
    const yaw = Math.atan2(hp.x - pip.pos.x, hp.z - pip.pos.z);
    pip.lookTarget = null;
    pip.look(Math.max(-BOX_SIT.herTurn, Math.min(BOX_SIT.herTurn, angDiff(pip.heading, yaw))), -0.42);
  }

  /** `after`: she sits on his tail; one flick; he keeps still and allows it */
  function boxAfter(style, W) {
    const B = BOX;
    const out = {};
    out[0] = async () => {
      // for the two who got out of the box: he goes back in (it is his), she follows him to the front of it
      pip.stillTail = false;
      pip.anim.noFlick = false;
      pip.lookTarget = null;
      pip.look(0, 0);
      if (style !== 'pace') {
        H.press(false);
        pip.mode = 'stand';
        phoebus.mode = 'stand';
        phoebus.express('content');
        await phoebus.goTo(B.x + 0.1, B.z + 1.5, { speed: 0.9, tol: 0.1, face: 0 });
        await g.waitFor(() => Math.abs(angDiff(phoebus.heading, 0)) < 0.12);
        phoebus.collide = false;
        phoebus.goTo(B.x + 0.1, B.z + 0.6, { ghost: true, speed: 0.9, tol: 0.05, face: 0 });
        await g.wait(1.0);
        sitInBox(phoebus);
        pip.goTo(B.x + 0.9, B.z + 0.95, { speed: 1.0, tol: 0.15 });
        await g.wait(1.0);
      }
      phoebus.look(0, 0);
      phoebus.express('content');
      pip.faceToward(phoebus.pos.x, phoebus.pos.z);
    };
    out[1] = () => {
      phoebus.look(0, 0.05);
    };
    out[2] = async () => {
      // She sits on his tail. He allows it. Composed for a phone held upright: the two of them on a diagonal, his face up in the mouth
      // of the box and hers below and nearer, looking up at him. His tail comes out of the box through the cut in its side and curls
      // forward along the ground in front of the corner; she comes round, turns three-quarters to us, and sits with her haunch on the
      // end of it. The tail stays where it is under her (it does not dodge her: phoebus.tailNoOther), and she rests ON it: lifted at the
      // back just enough.
      const K = BOX_SIT;
      phoebus.anim.tailLay = { yaws: [...K.yaws], pitches: [...K.pitches] };
      phoebus.stillTail = true;
      phoebus.look(0, 0.05);
      boxTwoShot(0);
      // she walks round in front, to just short of the place (her own path: round the front of him, never through him)
      pip.mode = 'stand';
      pip.express('happy');
      pip.lookTarget = null;
      pip.look(0, 0);
      await g.wait(0.6); // (the tail has settled into its path)
      const t = tailPoints();
      // (the tail crosses under the back of her haunch, from the box side to the far side: seen going in and coming out)
      const P = K.seg < t.length - 1 ? t[K.seg].clone().lerp(t[K.seg + 1], K.along) : t[K.seg].clone().lerp(t[K.seg - 1], -K.along);
      const h = K.h;
      // (where she will sit: her haunch, which in a sitting kitten is ~0.4 behind her front paws, over the tail)
      const S = { x: P.x + Math.sin(h) * (K.rumpFwd + 0.4), z: P.z + Math.cos(h) * (K.rumpFwd + 0.4) };
      await pip.goTo(S.x + 0.3, S.z + 0.45, { speed: 0.8, tol: 0.12 });
      pip.collide = false;
      g.noSeparate = true;
      await pip.goTo(S.x, S.z, { ghost: true, speed: 0.5, tol: 0.04 });
      pip.face(h);
      await g.waitFor(() => Math.abs(angDiff(pip.heading, h)) < 0.08);
      pip.mode = 'sit';
      pip.anim.tailLay = { yaws: [h + 2.0, h + 1.7, h + 1.4, h + 1.2, h + 1.1, h + 1.1], pitches: [-0.3, -0.2, 0, 0, 0, 0] }; // (her own tail round the other way, clear of his)
      await g.wait(0.9);
      // her haunch over the tail: slide her until the back of her is above it
      const seat = () => {
        for (let i = 0; i < 4; i++) {
          pip.root.updateMatrixWorld(true);
          const sp = [];
          catSpheres(pip, sp);
          const rear = sp[0];
          pip.pos.x += (P.x + Math.sin(h) * K.rumpFwd - rear.x) * 0.9;
          pip.pos.z += (P.z + Math.cos(h) * K.rumpFwd - rear.z) * 0.9;
          pip.root.position.x = pip.pos.x;
          pip.root.position.z = pip.pos.z;
        }
      };
      seat();
      // and rests on it: tipped a little nose-down (front paws on the ground, the back of her lifted by the tail), found by trying
      // (searched from level each time, so a passing overlap while the pose blends in cannot ratchet her forward; it eases down)
      const tipUp = () => {
        const was = pip.tiltX;
        let tilt = 0;
        for (; tilt < 0.4; tilt += 0.01) {
          // (placed as the frame will place her: tipped, then lifted until her lowest paw or belly is on the ground)
          pip.root.position.y = 0;
          pip.root.rotation.x = tilt;
          pip.root.updateMatrixWorld(true);
          pip._contact(g.world);
          pip.root.position.y = pip.lift + pip.airY;
          if (clearOfTail(pip) <= -0.012) break; // (a hair clear: a frame's lag as the pose settles must not take her into it)
        }
        pip.tiltX = Math.max(tilt, was - 0.01);
        pip.root.rotation.x = pip.tiltX;
      };
      tipUp();
      // (from now his tail stays put under her: until she was on it, it kept out of her way by itself)
      phoebus.tailNoOther = true;
      // (and again each frame while she settles: the sitting pose is still blending in; she rests on the tail, never in it)
      {
        const t0 = g.time;
        void t0;
        g.waitFor(() => {
          if (!phoebus.tailNoOther || pip.mode !== 'sit') return true;
          tipUp();
          return false;
        });
      }
      snd.sfx('sit', { volume: 0.2 });
      await g.wait(1.1);
      // he looks down at what has happened to his tail (his face stays to us: the head goes part of the way, the eyes the rest)
      hisLookDown(0.35);
      phoebus.express('stunned');
      await g.wait(1.6);
      // then he keeps still, and allows it; she looks up at him
      phoebus.express('fond');
      hisLookDown(0.28);
      herLookUp();
      pip.express('curious');
      await g.wait(1.8);
    };
    return out;
  }

  // ---------------------------------------------------------------------------------------------------------------
  // BEAT 8: the ending, a last held shot, and the end card
  // ---------------------------------------------------------------------------------------------------------------
  const END_SHOT = { pos: [-0.2, 1.7, -2.8], look: [-0.15, 0.95, -10.5] };

  async function ending(W) {
    g.save.beat(8);
    state.beat = '8 ending';
    g.setMode('convo');
    dlg.hide();
    dlg.cps = 60;
    dlg.minHold = 900;
    cam.release();
    H.enterConvo(null);
    // the last held shot: the step at dusk, one cat in a box and one on a tail, the lit window above
    cam.setShot({ pos: END_SHOT.pos, look: END_SHOT.look, pos2: [END_SHOT.pos[0] - 0.05, END_SHOT.pos[1] - 0.05, END_SHOT.pos[2] - 0.3], look2: END_SHOT.look, dur: 40, rate: 2.0 });
    // a soft statement of the tune comes back, low (the 'title' arrangement; nothing else in the score is slow and sparse enough)
    g.musicScale = 0.5;
    snd.music.play('title', { fade: 3 });
    await W(g.wait(1.4));
    await H.playLines(
      W,
      story.ending,
      {
        0: () => {
          phoebus.express('content');
          pip.express('content');
        },
      },
      true
    );
    dlg.hide();
    dlg.cps = 80;
    dlg.minHold = 0;
    // hold the picture a moment, the window glowing; then to black
    await W(g.wait(4.2));
    ui.fade(1, 2200);
    await W(g.wait(2.3));
    g.save.complete();
    snd.music.stinger('chapterEnd');
    ui.showEndCard(tallyText(), nextBuilt(g.chapterDef.id));
    state.beat = '9 end card';
    g.setMode('end');
  }

  return { setEvening, placeEvening, toEvening, shadowWalk, lap, humanLeaves, box, ending, sitInBox };
}
