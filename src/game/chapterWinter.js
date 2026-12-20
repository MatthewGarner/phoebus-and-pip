import * as THREE from 'three';
import * as story from '../story/winter.js';
import * as tenderStory from '../story/tender.js';
import * as summerPlay from '../story/summerPlay.js';
import { state, leadingStyle } from './state.js';
import { LAYOUT as L } from '../world/layout.js';
import { snd } from './sound.js';
import { angDiff } from '../util/geo.js';
import { foundMoment, tallyText } from './register.js';
import { SOLIDS } from './volumes.js';
import { SPOT_IDS } from './hotspotsWinter.js';
import { testedCount } from './scriptsWinter.js';
import { createWinterB } from './winterB.js';

const hold = () => new Promise(() => {});
const PI = Math.PI;
const A = L.allot;
const H = L.hole;
const W = L.winter;
const C = A.compost;

/** where each of the hunt's places is, for Pip to lead toward (the near side of it, where a cat would stand) */
export const SPOT_AT = {
  underShed: { x: W.underShed.x + 0.55, z: L.shed.z - L.shed.hd - 1.25, area: 'garden' },
  behindButt: { x: W.behindButt.x - 2.0, z: W.behindButt.z + 1.5, area: 'garden' },
  greenhouse: { x: A.ghDoor.x + 1.6, z: A.ghDoor.z - 1.3, area: 'allot' },
  compostHeap: { x: C.x + C.hw + 1.7, z: C.z - 1.6, area: 'allot' },
};
/** the claim at the heap: where everyone is (stage B starts from here) */
export const HEAP = {
  seat: { x: C.x + 0.15, z: C.z + 0.1, y: 0.97 }, // Phoebus, on top of the heap
  pip: { x: W.hollow.x + 0.62, z: W.hollow.z - 0.38 }, // Pip, by the hollow (a little to its south-east), facing it (clear of the greenhouse's north wall behind her)
  conker: { x: W.hollow.x, z: W.hollow.z }, // Conker, in the hollow at the side of the heap
};

/**
 * WINTER: First Snow. Beat numbering (skipToBeat / the save's resume point):
 *   0 the chapter card; `opening` on the doorstep; Pip's `first` (the drift); the walk to the flagstone, Pip leading
 *   1 `tenOClock` at the flagstone (he digs it out)
 *   2 the walk to the bench ("Something under the bench is shivering"), and `conker`
 *   3 `spots`: the intro, the Register's clue, and the hunt (Sit tests a place; four places; the compost heap ends it)
 *   4 `claimed`, at the compost heap, and Pip's blink for Conker (tender.blink.winter.conker)
 *   -------------------------------------------------------------------------------------------- STAGE B
 *   5 `blanket` (stage B starts here: until it exists, a "To be continued" card)
 *
 * The player is Phoebus; Pip leads (pipFollow.js `lead`: g.pipAI.leadTo is where the story is going). Every await goes through W() so a
 * restart (debug skip, Play again, Continue) silently abandons the old run, as in the other chapters.
 */
export function createChapter(g) {
  let runId = 0;
  const { phoebus, pip, ui, cam, goal, pipAI } = g;
  const dlg = ui.dialogue;
  let pending = [];
  const WG = () => g.winterGarden;
  const K = () => g.winterGarden.conker;

  // ---------- helpers ----------
  const near = (a, x, z) => Math.hypot(a.pos.x - x, a.pos.z - z);
  const style = () => leadingStyle();
  async function playLines(W0, lines, hooks = {}, sync = true) {
    for (let i = 0; i < lines.length; i++) {
      if (sync) {
        await W0(Promise.all([dlg.show(lines[i]), hooks[i] ? Promise.resolve(hooks[i]()) : null]));
        continue;
      }
      if (hooks[i]) pending.push(Promise.resolve(hooks[i]()));
      await W0(dlg.show(lines[i]));
    }
  }
  async function settle(W0) {
    const p = pending;
    pending = [];
    await W0(Promise.all(p));
  }
  function takeControl() {
    g.setMode('convo');
    g.input.clear();
    ui.hideHint();
    goal.set(null);
    g.verbs.closeRing(true);
    phoebus.cancelTask();
    pipAI.enabled = false;
    pip.cancelTask();
    g.chatterOk = false;
  }
  function giveControl() {
    dlg.hide();
    if (cam.authored) cam.easeIn = 0;
    cam.clearShot();
    cam.release();
    for (const c of [phoebus, pip]) {
      c.look(0, 0);
      c.lookTarget = null;
      if (c.mode !== 'stand') c.mode = 'stand';
    }
    lead();
    g.setMode('play');
  }
  /** Pip leads, in her style, toward wherever the story is going */
  function lead() {
    pipAI.setBehavior('lead');
    pipAI.leadStyle = style();
    pipAI.leadTo = () => leadTarget;
    pipAI.enabled = true;
    snd.music.flag('pipFollowing', true);
  }
  let leadTarget = null;
  const leadToward = (p) => (leadTarget = p);
  /** an authored close shot of one cat (see chapterAutumn's): the framing keeps the head on screen */
  function shotOn(cat, { dist = 2.4, side = 0.5, h = 0.95, lookDy = -0.12, rate = 2.4, snap = false, at = null, heading = null, fit = null } = {}) {
    const p = at || cat.pos;
    const hd = heading ?? cat.heading;
    const gy = cat.supportY !== null && !at ? cat.supportY : g.world.heightAt(p.x, p.z);
    const headY = gy + 0.62 * (cat === pip ? 0.95 * Math.min(1.3, cat.bodyScale) : 1.15);
    const a = hd + side;
    cam.setShot({ pos: [p.x + Math.sin(a) * dist, gy + h, p.z + Math.cos(a) * dist], look: [p.x + Math.sin(hd) * 0.25, headY + lookDy, p.z + Math.cos(hd) * 0.25], rate, snap: snap || !!cam.authored, fit: fit || [cat] });
    if (snap || cam.authored) cam.insertHold = g.time + 0.12;
  }
  /** a shot from `pos` at `look` that keeps the given heads (cats, or Conker's) in frame */
  // (a change of shot inside a conversation is a cut, not a glide: a glide between two close set-ups would pass through somebody)
  const shot = (pos, look, who, o = {}) => {
    const snap = o.snap ?? true;
    cam.setShot({ pos, look, rate: 2.2, fit: () => who().filter((q) => q && q.root.visible), ...o, snap });
    if (snap) cam.insertHold = g.time + 0.12; // (the frame of the cut, while the camera lands)
  };
  let currentHint = { hint: '', goal: null, label: '' };
  function hintFor(hint, goalPos, label) {
    currentHint = { hint, goal: goalPos, label };
    restoreHint();
  }
  function restoreHint() {
    g.goalLabel = currentHint.label || 'Go here';
    if (currentHint.hint) ui.setHint(currentHint.hint);
    else ui.hideHint();
    goal.set(currentHint.goal ? currentHint.goal.x : null, currentHint.goal ? currentHint.goal.z : 0);
  }
  /** a cat's hop to (x, z) at support height y (null: the ground there) */
  async function hop(cat, x, z, y, { dur = 0.72, arc = 0.4 } = {}) {
    const cur = cat.supportY !== null ? cat.supportY : g.world.heightAt(cat.pos.x, cat.pos.z);
    const y1 = y === null ? g.world.heightAt(x, z) : y;
    const x0 = cat.pos.x;
    const z0 = cat.pos.z;
    cat.collide = false;
    cat.cancelTask();
    const up = y1 >= cur;
    snd.sfx('jump');
    const jump = cat.play('jump', { dur });
    const t0 = g.time;
    const s1 = (a, b, v) => Math.max(0, Math.min(1, (v - a) / (b - a)));
    const sm = (v) => v * v * (3 - 2 * v);
    while (g.time - t0 < dur) {
      const u = Math.min(1, (g.time - t0) / dur);
      // (up onto something: she rises first and goes over it after, so that the chest leading the leap clears its top edge)
      const e = up ? sm(s1(0.15, 1, u)) : sm(u);
      cat.pos.x = x0 + (x - x0) * e;
      cat.pos.z = z0 + (z - z0) * e;
      cat.supportY = up ? cur + (y1 - cur) * sm(s1(0, 0.45, u)) : cur + (y1 - cur) * sm(s1(0.45, 1, u));
      cat.airY = Math.sin(PI * u) * arc;
      await g.wait(1 / 30);
    }
    cat.pos.x = x;
    cat.pos.z = z;
    cat.airY = 0;
    cat.supportY = y === null ? null : y1;
    snd.sfx('land');
    await jump;
  }
  async function turnTo(cat, hd, W0) {
    cat.face(hd);
    for (let k = 0; k < 40 && Math.abs(angDiff(cat.heading, hd)) > 0.07; k++) await W0(g.wait(0.05));
  }

  // ---------- the hole in the far fence: both of them, Pip first (she leads) ----------
  async function through(cat, dir, { speed = 1.5 } = {}) {
    const inward = dir === 'in';
    const mouth = { x: H.x, z: inward ? H.z - 1.05 : H.z + 1.05 };
    const out = { x: H.x, z: inward ? H.z + 1.4 : H.z - 1.4 };
    const heading = inward ? 0 : PI;
    cat.look(0, 0);
    if (near(cat, mouth.x, mouth.z) > 0.25) await cat.goTo(mouth.x, mouth.z, { speed: 2.4, tol: 0.12 });
    cat.crossing = H.z;
    cat.tailLow = true;
    await cat.goTo(H.x, mouth.z, { ghost: true, speed: 1.6, tol: 0.04 });
    cat.face(heading);
    for (let i = 0; i < 40 && Math.abs(angDiff(cat.heading, heading)) > 0.06; i++) await g.wait(0.05);
    cat.heading = heading;
    cat.look(0, 0.3);
    await cat.goTo(out.x, out.z, { ghost: true, speed, tol: 0.08 });
    cat.crossing = 0;
    cat.tailLow = false;
    g.setCatArea(cat, inward ? 'allot' : 'garden');
    cat.look(0, 0);
  }
  let crossing = false;
  async function crossFree(h) {
    if (crossing || g.mode !== 'play') return;
    crossing = true;
    const dir = h.def && h.def.portal === 'garden' ? 'out' : 'in';
    const myRun = runId;
    g.setMode('convo');
    g.input.clear();
    ui.hideHint();
    goal.set(null);
    pipAI.enabled = false;
    phoebus.cancelTask();
    pip.cancelTask();
    try {
      const mouthZ = dir === 'in' ? H.z - 1.05 : H.z + 1.05;
      const back = dir === 'in' ? -1 : 1;
      // she goes first (it is her walk); he waits his turn a step behind her
      // (far enough off her line that her tail, swinging round as she squares up to the hole, does not reach his face)
      await Promise.all([pip.goTo(H.x, mouthZ, { speed: 2.6, tol: 0.15 }), phoebus.goTo(H.x - 1.2, mouthZ + back * 1.25, { speed: 2.4, tol: 0.2 })]);
      if (myRun !== runId) return;
      await through(pip, dir, { speed: 1.7 });
      const base0 = dir === 'in' ? A.start : { x: H.x, z: H.z - 2.2 };
      pip.goTo(base0.x - 0.7, base0.z + (dir === 'in' ? 0.5 : -0.5), { speed: 2.0, tol: 0.2 }); // (on a few steps, and she waits for him)
      await through(phoebus, dir, { speed: 1.6 });
      if (myRun !== runId) return;
      g.setArea(dir === 'in' ? 'allot' : 'garden');
      cam.setStage(dir === 'in' ? 'allot' : 'summer', 2.2);
      await g.wait(0.2);
      const base = dir === 'in' ? A.start : { x: H.x, z: H.z - 2.2 };
      await phoebus.goTo(base.x, base.z, { speed: 2.2, tol: 0.2 });
    } finally {
      crossing = false;
      if (myRun === runId) {
        g.setMode('play');
        lead();
        restoreHint();
      }
    }
  }
  g.input.onHotspot = (h, verb) => {
    if (verb === 'portal') {
      if (h.id === 'knothole' || (h.def && h.def.portal)) crossFree(h);
      return;
    }
    const v = verb || 'look';
    g.examineLog[h.id] = (g.examineLog[h.id] || 0) + 1;
    g.stage.run(h, v).then((rec) => {
      if (rec && g.moments && v === 'sit') g.moments.afterSit(g.stage.lastCtx || { id: h.id, entered: true });
    });
  };

  // ---------- scenario set-up (also used for a clean restart and for a resume) ----------
  function placeFor(n) {
    if (g.winterB && g.winterB.stop) g.winterB.stop(); // (stage B's set pieces put away: the hall, the blanket, the last page)
    g.sprinkler.stop();
    g.sprinkler.level = 0;
    g.sprinkler.time = 0;
    g.zzz.stop();
    cam.drift = 0;
    for (const a of [phoebus, pip]) {
      a.cancelTask();
      a.mode = 'stand';
      a.look(0, 0);
      a.lookTarget = null;
      a.anim.lean = 0;
      a.anim.wet = 0;
      a.anim.listen = 0;
      a.anim.noBlink = false;
      a.anim.speaking = false;
      a.anim.action = null;
      a.anim.dive = 0;
      a.anim.eyesShut = 0;
      a.anim.headLean = 0;
      a.frozen = 0;
      a.visibleScale = 1;
      a.tp = null;
      a.supportY = null;
      a.airY = 0;
      a.rigY = null;
      a.tiltX = 0;
      a.perchFn = null;
      a.treeLoad = null;
      a._hang = null;
      a.inBox = false;
      a.restOn = null;
      a.crossing = 0;
      a.tailLow = false;
      a.anim.reset();
      a.fwd = 0;
      a.pathPts = null;
      a.root.visible = true;
      a.collide = true;
    }
    g.noSeparate = false;
    g.musicScale = 1;
    cam.insert = false;
    cam.only = null;
    snd.loop('purr', false, { fade: 0.2 });
    SOLIDS.exempt.clear();
    g.summerGarden.reset();
    g.summerGarden.eveningProps.show(false);
    g.summerGarden.eveningProps.showDay(true); // (the box is still here: he checks every day)
    WG().reset();
    g.portalsOpen = true;
    g.hotspotFilter = null;
    g.winterHunt = false;
    g.huntWrong = 0;
    g.setPlayer('phoebus');
    dlg.names = { conker: n >= 3 ? 'Conker' : 'A hedgehog' };
    g.winterConkerMet = n >= 3;
    // the world as the story has left it
    if (n >= 2) WG().flag.dig(1);
    if (n >= 1 || state.moments.first) WG().drift.hole.visible = true;
    const k = K();
    if (n >= 4) {
      k.area = 'allot';
      k.setPos(HEAP.conker.x, HEAP.conker.z, -PI / 2 + 0.4);
      k.shiver = 0.2;
      k.curl = 0.1;
    } else {
      k.area = 'garden';
      if (n === 3) {
        k.shiver = 0.6;
        k.curl = 0.1;
        k.sleepy = true;
      }
    }
    if (n >= 4) {
      g.setArea('allot');
      cam.setStage('allot');
      phoebus.setPos(HEAP.seat.x, HEAP.seat.z, PI / 2 + 0.25);
      phoebus.supportY = HEAP.seat.y;
      phoebus.collide = false;
      phoebus.mode = 'sit';
      pip.setPos(HEAP.pip.x, HEAP.pip.z, -0.35);
      pip.mode = 'sit';
      return;
    }
    g.setArea('garden');
    cam.setStage('summer');
    if (n === 0) {
      phoebus.setPos(W.phoebus0.x, W.phoebus0.z, 0);
      pip.setPos(W.pip0.x, W.pip0.z, 0.2);
    } else if (n === 1) {
      phoebus.setPos(-0.6, 8.6, -0.6);
      pip.setPos(0.1, 8.9, -0.9);
    } else if (n === 2) {
      phoebus.setPos(-0.75, 9.1, PI);
      pip.setPos(-0.1, 8.5, PI);
    } else {
      phoebus.setPos(-4.75, -7.35, -PI / 2);
      pip.setPos(-4.55, -8.45, -PI / 2);
    }
  }
  function carryOver() {
    const c = g.save.carried();
    g.props.mouse.state = c.mouse ? g.props.mouse.state : 'hidden';
    if (c.mouse) state.flags.pipCarriesMouse = true;
  }

  // ---------- one-off moments that come by themselves ----------
  let momentBusy = false;
  async function momentScene(id, fn) {
    if (state.moments[id] || momentBusy) return;
    momentBusy = true;
    g.moments.busy = true;
    foundMoment(g, id);
    const lines = story.moments[id].lines;
    try {
      await g.stage.scene((c) => fn(c, lines), { lines, unprompted: true, name: id, takePip: true });
    } finally {
      momentBusy = false;
      g.moments.busy = false;
      g.moments.lastEnd = g.time;
    }
  }
  const freeNow = () => g.mode === 'play' && !g.stage.busy && !momentBusy && !(g.moments && g.moments.busy) && !dlg.visible && !ui.book.isOpen && !crossing && phoebus.frozen <= 0;
  async function whenFree(W0, cond) {
    for (;;) {
      await W0(g.waitFor(() => freeNow() && cond()));
      if (freeNow() && cond()) return;
    }
  }
  // the edge markers, during the hunt: the places he has not tested yet
  const SPOT_SET = new Set(SPOT_IDS);
  g.edgeFinds = () => (g.winterHunt ? { ids: SPOT_SET, done: (id) => !!(state.flags.searched || {})[id], range: 24 } : null);

  // ---------- the chapter ----------
  async function run(startBeat = 0, { title = false, resume = false, newChapter = false } = {}) {
    const myRun = ++runId;
    g.examining = false;
    cam.push = 0;
    const W0 = async (p) => {
      const r = await p;
      if (myRun !== runId) await hold();
      return r;
    };
    g.input.clear();
    g.stage.reset();
    g.ui.bubbles.clear();
    dlg.cancel();
    pending = [];
    crossing = false;
    momentBusy = false;
    g.chatterOk = false;
    g.setMode('convo');
    ui.hideHint();
    ui.hideChapterCard();
    goal.set(null);
    pipAI.enabled = false;
    cam.release();
    cam.clearShot();
    cam.xf = null;
    currentHint = { hint: '', goal: null, label: '' };
    leadTarget = null;
    if (startBeat === 0 && !resume) state.flags.searched = {};
    if (startBeat < 4) state.flags.claimed = false;
    placeFor(startBeat);
    cam.snap();
    carryOver();
    snd.amb('winterSnow');
    const showCard = startBeat === 0 && !resume && (newChapter || title);
    if (startBeat === 0) await opening(W0, showCard);
    else {
      ui.fade(0, 900);
      snd.music.play('winter', { fade: 2 });
    }
    if (startBeat <= 1) await tenOClock(W0);
    if (startBeat <= 2) await conkerBeat(W0, startBeat);
    if (startBeat <= 3) await spots(W0, startBeat);
    if (startBeat === 4) await claimed(W0, null);
    await blanket(W0, startBeat);
  }

  // ====================================================================================================================
  // BEAT 0: the opening. The doorstep, ten o'clock, and a garden that has gone the wrong colour. Then Pip leads him to the flagstone.
  // ====================================================================================================================
  async function opening(W0, showCard) {
    g.save.beat(0);
    state.beat = 'opening';
    if (showCard) {
      ui.fade(1, 0);
      snd.music.play('title', { fade: 1 });
      await W0(g.wait(0.5));
      ui.showChapterCard(g.chapterDef.numeral, g.chapterDef.season, g.chapterDef.title);
      await W0(g.wait(3.6));
      ui.hideChapterCard();
      await W0(g.wait(0.9));
      snd.music.play('winter', { fade: 3 });
      ui.fade(0, 2200);
    } else {
      ui.fade(0, 1000);
      snd.music.play('winter', { fade: 2 });
    }
    takeControl();
    // the two of them on the doorstep, from the garden, low: the house behind them, the white garden in front of them
    phoebus.heading = phoebus.faceTarget = 0.1;
    pip.heading = pip.faceTarget = 0.35;
    shot([0.95, 0.95, -8.95], [0.15, 0.55, -11.0], () => [phoebus, pip], { snap: true, rate: 2 });
    await W0(g.wait(1.4));
    await playLines(W0, story.opening, {
      0: async () => {
        // ten o'clock: he arrives, as he always does, chest out, tail up, and looks down the garden to where the sun should be
        phoebus.express('proud');
        phoebus.look(0, -0.2);
        await g.wait(1.2);
        phoebus.anim.slowBlink();
        pip.lookAtPoint(phoebus.pos.x, phoebus.pos.z, -0.1);
        await g.wait(0.8);
      },
      1: async () => {
        // and then he sees it: everything. He looks one way, the other, down at the step under his paws
        phoebus.express('stunned');
        phoebus.look(0.7, -0.05);
        await g.wait(0.9);
        phoebus.look(-0.7, -0.05);
        await g.wait(0.9);
        phoebus.look(0, 0.45);
        pip.lookTarget = null;
        pip.look(-0.4, -0.1);
        pip.express('curious');
        await g.wait(0.9);
        phoebus.look(0, 0);
        phoebus.express('worried');
      },
    });
    dlg.hide();
    await settle(W0);
    state.beat = '0 walk';
    // Pip's first step into deep snow (moments.first): she is first off the doorstep, the moment they set out
    if (!state.moments.first) {
      g.setMode('play'); // (the moment is a scene of its own: it takes control and gives it back)
      await firstSnow(W0);
      takeControl();
    }
    // (off the doorstep and out onto the lawn, the two of them together, seen from behind over the step: the first thing the player
    // is given is the white garden, all of it, not the roof edge a play camera tight against the house would have to look down from)
    await W0(stepOut());
    giveControl();
    leadToward({ x: -0.9, z: 9.2, area: 'garden' });
    hintFor(story.hints.flagstone, { x: -1.15, z: 9.4 }, 'The flagstone');
    g.chatterOk = true;
    await whenFree(W0, () => g.area === 'garden' && near(phoebus, W.flagMound.x, W.flagMound.z) < 1.45);
  }

  /** down off the step and out onto the lawn (scripted, a few seconds): the camera behind them over the doorstep, looking down the garden */
  async function stepOut() {
    const sx = 0.35;
    const P1 = { x: sx + 0.35, z: -6.15 };
    const Q1 = { x: sx - 0.75, z: -5.75 };
    phoebus.mode = 'stand';
    pip.mode = 'stand';
    // (high over the step, behind them, the same way the play camera looks: the white garden in front of them, the two of them walking into it)
    cam.setShot({ pos: [sx + 0.9, 2.35, -11.05], look: [sx - 0.2, 0.2, -4.6], pos2: [sx + 0.9, 2.95, -10.3], look2: [sx - 0.3, 0.1, -2.6], dur: 5.5, rate: 2.2, fit: () => [phoebus, pip] });
    const a = phoebus.goTo(P1.x, P1.z, { speed: 1.25, tol: 0.15 });
    await g.wait(0.35);
    const b = pip.goTo(Q1.x, Q1.z, { speed: 1.35, tol: 0.15 });
    await Promise.race([Promise.all([a, b]), g.wait(7)]);
    pip.lookAtPoint(phoebus.pos.x, phoebus.pos.z, -0.05);
    await g.wait(0.4);
    cam.setStage('summer');
  }

  /** moments.first: "Pip steps off the doorstep and disappears up to her chin." */
  async function firstSnow(W0) {
    const D = WG().drift;
    await W0(momentScene('first', async (c) => {
      c.pipStaged = true;
      phoebus.cancelTask();
      phoebus.express('curious');
      // she trots to the edge of the step, over the drift (her head is over the snow from here: the drift is hers to go into)
      SOLIDS.exempt.add('drift');
      c.cleanup(() => SOLIDS.exempt.delete('drift'));
      const edge = { x: D.x + 0.15, z: D.z - 0.55 };
      pip.mode = 'stand';
      await c.A(pip.goTo(edge.x, edge.z, { speed: 1.6, tol: 0.08 }));
      pip.faceToward(D.x, D.z);
      phoebus.faceToward(D.x, D.z);
      // (from the lawn, low, looking back at the step: her face as she comes off it and goes in)
      shot([D.x + 0.55, 0.7, D.z + 1.75], [D.x + 0.05, 0.38, D.z - 0.2], () => [pip], { rate: 2.4 });
      // 0: Pip steps off the doorstep and disappears up to her chin.
      await c.line(0, async () => {
        await c.wait(0.4);
        pip.collide = false;
        SOLIDS.exempt.add('drift');
        c.cleanup(() => SOLIDS.exempt.delete('drift'));
        // (in she goes, and down: until only her head is above the snow)
        pip.root.updateMatrixWorld(true);
        const hp = new THREE.Vector3();
        pip.rig.head.getWorldPosition(hp);
        const chin = hp.y - pip.root.position.y - pip.rig.dims.headR * pip.bodyScale * 0.55;
        const sink = D.top - 0.06 - chin; // (the chin just on the snow: the back of her is under it)
        const x0 = pip.pos.x;
        const z0 = pip.pos.z;
        pip.play('hop', { dur: 0.5 });
        snd.sfx('crunchSnow', { volume: 0.9 });
        pip.supportY = 0;
        await c.run(0.55, (u) => {
          const e = u * u * (3 - 2 * u);
          pip.pos.x = x0 + (D.x - x0) * e;
          pip.pos.z = z0 + (D.z - z0) * e;
          pip.supportY = sink * e;
          pip.airY = Math.sin(PI * u) * 0.18;
        });
        pip.airY = 0;
        WG().puffs.burst(D.x, D.top, D.z, 18, 0.8, 1.1);
        pip.face(Math.atan2(0.55, 1.75)); // (round to us, in the snow, slowly: her face over the white)
        pip.express('stunned');
        pip.look(0, -0.25);
        await c.wait(1.1);
      });
      // 1: It's too big out here!
      await c.line(1, async () => {
        pip.express('worried');
        pip.look(0.6, -0.2);
        await c.wait(0.6);
        pip.look(-0.6, -0.2);
        await c.wait(0.6);
        pip.look(0, -0.15);
      });
      // 2: She thinks about that. She starts to laugh, or whatever it is that cats do.
      await c.line(2, async () => {
        pip.anim.headLean = 0.3;
        await c.wait(1.0);
        pip.anim.headLean = 0;
        pip.express('happy');
        const y0 = pip.supportY;
        await c.run(1.6, (u) => {
          pip.supportY = y0 + Math.abs(Math.sin(u * PI * 5)) * 0.035;
          if (Math.random() < 0.1) WG().puffs.burst(D.x, D.top, D.z, 2, 0.3, 0.4);
        });
        pip.supportY = y0;
      });
      // 3: I'm exactly the right size for it.
      await c.line(3, async () => {
        pip.express('proud');
        pip.lookAtPoint(phoebus.pos.x, phoebus.pos.z, -0.1);
        await c.wait(0.6);
      });
      // out, with a bound, and a shake; the hole she leaves
      const out = { x: D.x + 0.55, z: D.z + 0.65 };
      pip.lookTarget = null;
      pip.look(0, 0);
      snd.sfx('jump');
      const j = pip.play('jump', { dur: 0.6 });
      const y0 = pip.supportY;
      await c.run(0.6, (u) => {
        const e = u * u * (3 - 2 * u);
        pip.pos.x = D.x + (out.x - D.x) * e;
        pip.pos.z = D.z + (out.z - D.z) * e;
        pip.supportY = y0 * (1 - e);
        pip.airY = Math.sin(PI * u) * 0.32;
      });
      pip.airY = 0;
      pip.supportY = null;
      pip.collide = true;
      D.hole.visible = true;
      WG().puffs.burst(D.x, D.top, D.z, 14, 0.9, 1.2);
      snd.sfx('land');
      await c.A(j);
      pip.express('happy');
      await c.A(pip.play('shake', { dur: 1.0 }));
    }));
  }

  // ====================================================================================================================
  // BEAT 1: ten o'clock, at the flagstone, which is under the snow. He digs it out, sits on it to make a point, and gets up again.
  // ====================================================================================================================
  async function tenOClock(W0) {
    g.save.beat(1);
    state.beat = '1 ten o\'clock';
    takeControl();
    const F = WG().flag;
    // he stands at the near edge of the buried flagstone, facing it; she comes up on his left
    const st = { x: F.x + 0.55, z: F.z + 0.35 };
    await W0(phoebus.goTo(st.x, st.z, { speed: 1.6, tol: 0.1 }));
    await W0(turnTo(phoebus, Math.atan2(F.x - st.x, F.z - st.z), W0));
    const ps = { x: F.x + 1.4, z: F.z - 0.35 };
    pip.mode = 'stand';
    await W0(pip.goTo(ps.x, ps.z, { speed: 1.8, tol: 0.12 }));
    pip.faceToward(F.x - 0.8, F.z - 1.6);
    // (the fence and the shed behind the camera must not ghost over the shot)
    const keep = ['fenceF'].map((id) => g.world.occluders.find((o) => o.id === id)).filter(Boolean);
    for (const o of keep) o.disabled = true;
    // (from in front of them, low, from the shed side of the lawn: both faces, the white garden behind)
    const two0 = { x: F.x - 0.55, z: F.z - 2.35 };
    const two = () => shot([F.x - 0.55, 1.0, F.z - 2.35], [F.x + 0.75, 0.4, F.z + 0.45], () => [phoebus, pip]);
    two();
    await W0(g.wait(0.6));
    await playLines(W0, story.tenOClock, {
      0: async () => {
        // she looks round at all of it, and then at him
        pip.express('curious');
        pip.look(0.8, -0.15);
        await g.wait(0.9);
        pip.look(-0.6, -0.1);
        await g.wait(0.8);
        pip.lookAtPoint(phoebus.pos.x, phoebus.pos.z, -0.1);
      },
      1: async () => {
        // indignant, at the sky: the low pale sun, which has not come round to the flagstone
        phoebus.express('proud');
        phoebus.look(-0.5, -0.55);
        await g.wait(1.0);
        phoebus.look(0, 0.3);
      },
      2: async () => {
        // a paw at the white, where it is a little higher over the stone
        pip.faceToward(F.x, F.z);
        pip.lookAtPoint(F.x, F.z, 0.4);
        await pip.play('pat', { dur: 1.0 });
        WG().puffs.burst(F.x + 0.55, 0.12, F.z - 0.05, 5, 0.3, 0.4);
        pip.lookAtPoint(phoebus.pos.x, phoebus.pos.z, -0.1);
      },
      3: async () => {
        // He digs. He finds the flagstone. It is cold. He sits on it anyway, to make a point, and stands up again very quickly.
        shot([F.x - 0.9, 1.4, F.z - 2.4], [F.x + 0.35, 0.25, F.z - 0.1], () => [phoebus, pip]);
        phoebus.lookAtPoint(F.x, F.z, 0.6);
        await g.wait(0.2);
        const dig = phoebus.play('dig', { dur: 2.4 });
        for (let k = 0; k < 6; k++) {
          await g.wait(0.36);
          WG().puffs.burst(F.x + 0.2, 0.08, F.z + 0.3, 6, 0.6, 1.0);
          F.dig(Math.min(1, (k + 1) / 6));
        }
        await dig;
        F.dig(1);
        phoebus.express('proud');
        await g.wait(0.5);
        // (onto it, and down: to make a point)
        await phoebus.goTo(F.x + 0.05, F.z + 0.05, { ghost: true, speed: 1.0, tol: 0.05 });
        phoebus.face(Math.atan2(two0.x - F.x, two0.z - F.z));
        await g.wait(0.4);
        snd.sfx('sit', { volume: 0.5 });
        phoebus.mode = 'sit';
        phoebus.express('proud');
        await g.wait(1.0);
        // (and up again, very quickly)
        phoebus.express('stunned');
        phoebus.mode = 'stand';
        snd.sfx('squeak', { volume: 0.3, pitch: 1.3 });
        await phoebus.play('hop', { dur: 0.35 });
        await phoebus.goTo(st.x - 0.05, st.z + 0.1, { ghost: true, speed: 1.6, tol: 0.06 });
        phoebus.faceToward(two0.x, two0.z);
        for (let q = 0; q < 30 && Math.abs(angDiff(phoebus.heading, phoebus.faceTarget)) > 0.08; q++) await g.wait(0.05);
        phoebus.lookAtPoint(pip.pos.x, pip.pos.z, -0.05);
        phoebus.express('worried');
        two();
        await g.wait(0.3);
      },
      4: async () => {
        // the hard one: close, on him, low, quiet
        // (from his right, away from her: nothing between the camera and his face)
        shotOn(phoebus, { dist: 2.0, side: -0.55, h: 0.75, lookDy: -0.1, heading: phoebus.faceTarget ?? phoebus.heading });
        phoebus.lookTarget = null;
        phoebus.express('worried');
        phoebus.look(0, 0.3);
        await g.wait(1.2);
        phoebus.look(-0.3, -0.35);
      },
      5: async () => {
        // she comes in against his side (the side away from the shed, so the camera has both faces), faces the way he faces, and looks up
        const h = phoebus.heading;
        const fx = Math.sin(h);
        const fz = Math.cos(h);
        let lx = fz;
        let lz = -fx;
        if (lx < 0) {
          lx = -lx;
          lz = -lz;
        }
        // (never the side toward the back fence: there is no room for her there)
        if (phoebus.pos.z + lz * 0.9 > 11.0) {
          lx = -lx;
          lz = -lz;
        }
        const gap = phoebus.dims.bodyW * 0.95 + pip.dims.bodyW * 0.95 + 0.14; // (her way in clears his flank: the lean takes her the rest of the way)
        const sp = { x: phoebus.pos.x + lx * gap - fx * 0.12, z: phoebus.pos.z + lz * gap - fz * 0.12 };
        pip.express('content');
        // (from in front of them and a little to her side: when they look at each other, both faces turn toward the camera)
        const mx = phoebus.pos.x + lx * gap * 0.5;
        const mz = phoebus.pos.z + lz * gap * 0.5;
        shot([mx + fx * 2.0 + lx * 1.3, 0.85, mz + fz * 2.0 + lz * 1.3], [mx, 0.45, mz], () => [phoebus, pip]);
        // (round to his side first, out from him, then in: never across the front of him)
        await Promise.race([pip.goTo(sp.x + lx * 0.55, sp.z + lz * 0.55, { speed: 1.8, tol: 0.1 }), g.wait(4)]);
        await Promise.race([pip.goTo(sp.x, sp.z, { ghost: true, speed: 1.0, tol: 0.04 }), g.wait(2)]);
        pip.cancelTask();
        pip.face(h);
        await g.wait(0.3);
        pip.mode = 'sit';
        phoebus.mode = 'sit';
        pip.lookAtPoint(phoebus.pos.x, phoebus.pos.z, -0.35);
        g.tender.lean(true);
        await g.wait(0.5);
      },
      6: async () => {
        phoebus.lookAtPoint(pip.pos.x, pip.pos.z, 0.15);
        phoebus.express('stunned');
        await g.wait(1.2);
        phoebus.express('content');
        phoebus.anim.slowBlink();
        await g.wait(0.6);
      },
    });
    dlg.hide();
    await settle(W0);
    g.tender.lean(false);
    for (const o of keep) o.disabled = false;
  }

  // ====================================================================================================================
  // BEAT 2: something under the bench is shivering. Pip leads him up the garden to it; and `conker`, which is hers.
  // ====================================================================================================================
  const CONK = W.conker;
  async function conkerBeat(W0, startBeat) {
    g.save.beat(2);
    state.beat = '2 bench';
    if (startBeat < 2) WG().flag.dig(1);
    giveControl();
    leadToward({ x: -4.3, z: -6.1, area: 'garden' }); // (she waits a little way off the bench, where she can see under it)
    hintFor(story.hints.conker, { x: -4.85, z: -7.5 }, 'The bench');
    g.chatterOk = true;
    // she hears it first, now and then: a small shiver of leaves under the bench (the hedgehog is shivering already)
    await whenFree(W0, () => g.area === 'garden' && near(phoebus, CONK.x, CONK.z) < 2.3);
    await conkerScene(W0);
  }

  async function conkerScene(W0) {
    state.beat = '2 conker';
    takeControl();
    const k = K();
    const st = state.answers.catflap || style();
    // she gets to him first and lies down, low, nose toward the leaves; he stands a little way behind her
    const pAt = { x: CONK.x + 1.8, z: CONK.z + 0.75 }; // (clear of the cardboard box behind her)
    const hAt = { x: CONK.x + 1.4, z: CONK.z + 1.85 }; // (a step back from her, toward the bench's end: from the hedgehog's side he is clear of her)
    pip.mode = 'stand';
    // She goes first and he follows.
    phoebus.cancelTask();
    await W0(Promise.race([pip.goTo(pAt.x + 0.4, pAt.z - 0.1, { speed: 1.7, tol: 0.15 }), g.wait(6)]));
    // The player can arrive on either side. Let him pass before her last step,
    // or his path to the bench can push her behind him for the whole conversation.
    await W0(Promise.race([phoebus.goTo(hAt.x, hAt.z, { speed: 1.6, tol: 0.1 }), g.wait(6)]));
    phoebus.cancelTask();
    pip.collide = false;
    await W0(pip.goTo(pAt.x, pAt.z, { ghost: true, speed: 1.0, tol: 0.04 }));
    // (they face each other, each cheated a little toward the lawn side, where the camera is)
    const pipHd = Math.atan2(CONK.x - pAt.x, CONK.z - pAt.z) - 0.35;
    pip.face(pipHd);
    phoebus.faceToward(CONK.x, CONK.z);
    k.heading = Math.atan2(pAt.x - CONK.x, pAt.z - CONK.z) + 0.75;
    SOLIDS.exempt.add('bench');
    const benchOcc = g.world.occluders.find((o) => o.id === 'bench');
    if (benchOcc) benchOcc.disabled = true;
    // The box is in the foreground of the reverse angles. Leave its collision
    // alone and take it out of the shot until we cut back to the hunt.
    g.summerGarden.eveningProps.day.visible = false;
    // the shots, shot and reverse shot: Conker close, low, in front of him (her beyond); Pip close, from just past him; and the three
    const kFront = { x: CONK.x + Math.sin(k.heading) * 0.74, z: CONK.z + Math.cos(k.heading) * 0.74 };
    const conkerShot = (o = {}) => shot([kFront.x, 0.3, kFront.z], [CONK.x, 0.17, CONK.z], () => [k.asCat], { rate: 2.6, ...o });
    const pipHead = () => ({ x: pip.pos.x + Math.sin(pipHd) * 0.35, z: pip.pos.z + Math.cos(pipHd) * 0.35 });
    const pipShot = (o = {}) => {
      const h = pipHead();
      shot([CONK.x + 0.12, 0.47, CONK.z - 0.42], [h.x, 0.34, h.z], () => [pip], { rate: 2.6, ...o }); // (from by Conker, under the end of the bench, clear of the box)
    };
    // (the three: from in front of them, on the hedgehog's side, from between the day box and the fence: their faces are all turned
    // to him, so the camera is on his side of them)
    const threeShot = (o = {}) => shot([CONK.x - 0.22, 1.1, CONK.z - 1.85], [CONK.x + 1.3, 0.35, CONK.z + 0.5], () => [pip, phoebus, k.asCat], o); // (west of the box, past the hedgehog)
    const intro = story.conker.intro;
    const answer = story.conker.answer[state.answers.catflap || 'first'];
    const after = state.answers.catflap ? story.conker.after : story.conker.firstMeeting;
    const naming = state.flags.pipKeepsConker ? story.conker.naming.kept : story.conker.naming.plain;
    const kLook = (pitch = 0.35) => (k.lookTarget = { x: pip.pos.x, z: pip.pos.z - 0.5, pitch });
    pip.mode = 'lie';
    pip.express('curious');
    conkerShot({ snap: true });
    await W0(g.wait(0.5));
    await playLines(W0, intro, {
      0: async () => {
        // the leaves shiver; something small and round in them is shivering
        k.shiver = 1;
        k.curl = 0.45;
        k.sleepy = true;
        snd.sfx('leafRustle', { volume: 0.25 });
        await g.wait(2.2);
      },
      1: async () => {
        // he uncurls enough to look out at her, sleepy and sorry
        k.curl = 0.1;
        kLook();
        await g.wait(0.8);
      },
      2: async () => {
        pipShot();
        pip.lookAtPoint(CONK.x, CONK.z, 0.3);
        pip.anim.headLean = 0.3;
        await g.wait(0.6);
      },
      3: async () => {
        // a very small word; he looks out past her at the white garden
        conkerShot();
        pip.anim.headLean = 0;
        k.lookTarget = { x: CONK.x + 2, z: CONK.z - 3, pitch: 0.2 };
        k.shiver = 1;
        await g.wait(0.9);
      },
      4: async () => {
        // I know this one. I open my mouth: he steps up, mouth open to say it
        threeShot();
        phoebus.express('fond');
        await Promise.race([phoebus.goTo(hAt.x - 0.12, hAt.z - 0.08, { speed: 0.9, tol: 0.05 }), g.wait(2)]); // (a step in: not into her)
        phoebus.faceToward(CONK.x, CONK.z);
        phoebus.lookAtPoint(CONK.x, CONK.z, 0.4);
        await g.wait(0.5);
        phoebus.play('meow', { variant: 'short', dur: 2.4, silent: true }); // (the mouth opens; nothing comes out yet)
        await g.wait(0.7);
      },
      5: async () => {
        conkerShot();
        kLook(0.4);
        k.curl = 0.3;
        k.sleepy = false;
        await g.wait(0.8);
      },
      6: async () => {
        // Pip gets there first: she shuffles in, nearer him
        threeShot();
        phoebus.anim.action = null;
        phoebus.express('stunned');
        phoebus.lookAtPoint(pip.pos.x, pip.pos.z, 0.2);
        pip.express('proud');
        pip.anim.dive = 0.25;
        await g.wait(0.9);
        pip.anim.dive = 0;
      },
    });
    // her answer: what the player said to her at the cat flap, in spring
    pipShot();
    await playLines(W0, answer, {
      0: async () => {
        if (st === 'beside') {
          // she settles lower, her chin on her paws, as near him as she can be
          pip.express('content');
          pip.anim.dive = 0.3;
          await g.wait(1.0);
        } else if (st === 'ahead') {
          // a little wiggle where she lies, and a sparkle in the eye: an invitation, not a race yet
          pip.express('happy');
          pip.anim.excite = 1;
          await g.wait(1.0);
          pip.anim.excite = 0;
        } else {
          // she looks up at the bench over them both: today, only this
          pip.express('content');
          pip.lookAtPoint(CONK.x, CONK.z, -0.6);
          await g.wait(1.0);
          pip.lookAtPoint(CONK.x, CONK.z, 0.3);
        }
        k.shiver = 0.5;
        k.curl = 0.05;
        await g.wait(0.5);
      },
    });
    pip.anim.dive = 0;
    // Stay just above the leaves for his reaction. A wider shot from behind
    // the box puts its flap between the lens and Pip on narrow screens.
    shot([CONK.x + 0.12, 0.82, CONK.z - 0.55], [CONK.x + 1.32, 0.54, CONK.z + 0.92], () => [pip, phoebus]);
    await playLines(W0, after, {
      0: async () => {
        phoebus.lookAtPoint(pip.pos.x, pip.pos.z, 0.25);
        phoebus.express('stunned');
        await g.wait(1.0);
      },
      1: async () => {
        phoebus.express('fond');
        await g.wait(0.6);
        phoebus.anim.slowBlink();
        await g.wait(0.6);
      },
    });
    // the name
    await playLines(W0, naming, {
      0: async () => {
        pipShot();
        pip.anim.headLean = 0.25;
        await g.wait(0.4);
      },
      1: async () => {
        conkerShot();
        pip.anim.headLean = 0;
        kLook(0.4);
        k.nod = 0.15;
        await g.wait(0.6);
        k.nod = 0;
      },
      2: async () => {
        pipShot();
        pip.express('happy');
        k.shiver = 0.3;
        await g.wait(0.6);
        // (and him, taking the name in)
        conkerShot();
        k.sleepy = false;
        await g.wait(1.2);
      },
    });
    dlg.names = { conker: 'Conker' };
    g.winterConkerMet = true;
    k.sleepy = true;
    k.lookTarget = null;
    dlg.hide();
    await settle(W0);
    pip.anim.lean = 0;
    pip.anim.headLean = 0;
    pip.mode = 'stand';
    pip.collide = true;
    SOLIDS.exempt.delete('bench');
    if (benchOcc) benchOcc.disabled = false;
    g.summerGarden.eveningProps.day.visible = true;
  }

  // ====================================================================================================================
  // BEAT 3: the hunt for the warmest place. Pip asks him (he knows all the warm places); the Register remembers one; Sit tests each.
  // ====================================================================================================================
  async function spots(W0, startBeat) {
    g.save.beat(3);
    state.beat = '3 spots';
    takeControl();
    if (startBeat === 3) await W0(g.wait(0.6));
    g.tender.twoShot({ dist: 2.3, up: 0.3, snap: true });
    cam.insertHold = g.time + 0.12;
    await playLines(W0, story.spots.intro, {
      0: async () => {
        pip.faceToward(phoebus.pos.x, phoebus.pos.z);
        pip.lookAtPoint(phoebus.pos.x, phoebus.pos.z, -0.15);
        pip.express('proud');
        phoebus.faceToward(pip.pos.x, pip.pos.z);
        await g.wait(0.6);
      },
      1: async () => {
        phoebus.express('proud');
        phoebus.look(0.3, -0.4);
        await g.wait(1.0);
        phoebus.anim.slowBlink();
        await g.wait(0.5);
      },
    });
    dlg.hide();
    // (the clue, the Register open at the compost heap, waits until he has tried somewhere that is not it: see below)
    giveControl();
    g.winterHunt = true;
    state.beat = '3 hunt';
    hintFor(story.hints.spots, null, '');
    g.chatterOk = true;
    // she leads toward the nearest place he has not tried yet (in whichever part of the map it is)
    const nextSpot = () => {
      let best = null;
      let bd = 1e9;
      for (const id of SPOT_IDS) {
        if ((state.flags.searched || {})[id]) continue;
        const p = SPOT_AT[id];
        const d = Math.hypot(p.x - pip.pos.x, p.z - pip.pos.z) + (p.area !== g.area ? 8 : 0);
        if (d < bd) {
          bd = d;
          best = p;
        }
      }
      return best;
    };
    // the first place tested that is not the heap: the Register opens by itself, to the summer, to the page he once wrote about a
    // compost heap (the heap highlighted). A player who goes straight to the heap never needs it, and never sees it.
    g.huntWrong = SPOT_IDS.filter((id) => id !== 'compostHeap' && (state.flags.searched || {})[id]).length;
    let clueShown = false;
    for (;;) {
      await whenFree(W0, () => {
        leadToward(nextSpot());
        return !!state.flags.claimed || (!clueShown && g.huntWrong > 0);
      });
      if (state.flags.claimed) break;
      clueShown = true;
      takeControl();
      await W0(g.wait(0.4));
      // (his thought first: he keeps records; then the book opens by itself at the heap's row)
      if (story.spots.clue) {
        await playLines(W0, story.spots.clue, {
          0: async () => {
            phoebus.express('stunned');
            phoebus.look(0, -0.3);
            await g.wait(0.9);
            phoebus.express('proud');
          },
        });
        dlg.hide();
        phoebus.look(0, 0);
      }
      await W0(registerClue());
      giveControl();
      restoreHint();
    }
    g.winterHunt = false;
  }

  /** the Register's own clue: Volume Two, Summer, the compost heap, written in his own paw */
  async function registerClue() {
    const book = ui.book;
    const saved = g.save.data && g.save.data.chapters && g.save.data.chapters.summer;
    const found = { ...((saved && saved.register) || {}), compostHeap: true };
    book.showOther({ register: summerPlay.register, things: summerPlay.things, registerRemarks: summerPlay.registerRemarks }, found, 'compostHeap');
    await g.wait(4.2);
    book.close();
    await g.wait(0.5);
  }

  // ====================================================================================================================
  // BEAT 4: claimed. Pip brings him; is it his?; the law. Then her blink, for him (tender.blink.winter.conker).
  // ====================================================================================================================
  /** `A` wraps every await (the chapter's W, or the compost scene's own c.A when it runs inside that scene) */
  async function claimed(A0, c = null) {
    g.save.beat(4);
    state.beat = '4 claimed';
    state.flags.claimed = true;
    if (g.save) g.save.write();
    const k = K();
    const seat = HEAP.seat;
    if (!c) {
      takeControl();
      placeFor(4);
      SOLIDS.exempt.add('compost');
      ui.fade(0, 800);
    }
    phoebus.supportY = seat.y;
    phoebus.mode = 'sit';
    phoebus.collide = false;
    const occ = g.world.occluders.find((o) => o.id === 'compost');
    if (occ) occ.disabled = true;
    // Pip goes to fetch him (off along the path, out of the picture); the camera stays with Phoebus, warm on his heap, eyes half shut
    if (c) c.keepPose = true; // (the scene must not let go of him on top of the heap when it ends: the seam takes over from here)
    if (c) {
      pip.mode = 'stand';
      pip.express('happy');
      pip.goTo(1.4, 27.2, { speed: 3.0, tol: 0.2 }); // (off down the path toward the hole, out of the picture)
      shotOn(phoebus, { dist: 2.4, side: 0.5, h: 0.6, lookDy: -0.05 });
      g.allot.steam.level = 1.2;
      await A0(g.wait(1.4));
      phoebus.anim.eyesShut = 0.55;
      phoebus.express('content');
      await A0(g.wait(2.4));
      // (and back: Pip, and beside her, very slowly, a hedgehog, walking in her pawprints)
      k.area = 'allot';
      k.group.visible = true;
      k.setPos(0.3, 29.75, -PI / 2);
      k.curl = 0;
      k.shiver = 0.3;
      k.sleepy = true;
      pip.setPos(0.8, 29.3, -PI / 2);
      (async () => {
        await Promise.race([pip.goTo(W.hollow.x + 1.3, W.hollow.z + 0.2, { speed: 0.7, tol: 0.2 }), g.wait(9)]);
        await pip.goTo(HEAP.pip.x, HEAP.pip.z, { ghost: true, speed: 0.6, tol: 0.05 }); // (the last steps by the heap: a narrow place)
      })();
      shot([C.x + 3.4, 1.2, C.z - 3.0], [C.x + 1.4, 0.4, C.z - 1.2], () => [pip, k.asCat, phoebus]);
      phoebus.anim.eyesShut = 0;
      phoebus.lookAtPoint(HEAP.pip.x, HEAP.pip.z, 0.4);
      // (round the north of the rhubarb, in her pawprints, and down to the side of the heap)
      await A0(k.goTo(-2.6, 29.75, 0.7));
      await A0(k.goTo(HEAP.conker.x + 0.55, HEAP.conker.z - 0.35, 0.7));
      phoebus.express('fond');
    }
    // (each faces the one they are talking to, cheated toward the camera on the path side, east)
    pip.face(Math.atan2(HEAP.conker.x - HEAP.pip.x, HEAP.conker.z - HEAP.pip.z) + 0.6);
    pip.mode = 'sit';
    phoebus.heading = phoebus.faceTarget = PI / 2 + 0.25;
    k.heading = Math.atan2(HEAP.pip.x - HEAP.conker.x, HEAP.pip.z - HEAP.conker.z) - 0.7;
    // the shot: from the path, low; him on top of the heap, the two of them at its foot
    const wide = () => shot([C.x + 3.1, 1.0, C.z - 0.6], [C.x + 1.0, 0.55, C.z - 0.45], () => [phoebus, pip, k.asCat]);
    const low = () => shot([W.hollow.x + 1.45, 0.42, W.hollow.z - 0.35], [W.hollow.x + 0.2, 0.22, W.hollow.z - 0.5], () => [pip, k.asCat]);
    // (shot and reverse shot for the two of them at the hollow: him close and low, in front of his face; her, from his side)
    const kClose = () => {
      const kh = k.heading;
      shot([HEAP.conker.x + Math.sin(kh) * 0.72, 0.3, HEAP.conker.z + Math.cos(kh) * 0.72], [HEAP.conker.x, 0.17, HEAP.conker.z], () => [k.asCat], { rate: 2.6 });
    };
    const pClose = () => {
      // (from about where he is, a little to the open side and low: looking back up at her face)
      const h = pip.heading;
      const fx = Math.sin(h);
      const fz = Math.cos(h);
      let sx = fz;
      let sz = -fx;
      if (sx < 0) {
        sx = -sx;
        sz = -sz;
      }
      const hd = { x: pip.pos.x + fx * 0.35, z: pip.pos.z + fz * 0.35 };
      shot([pip.pos.x + fx * 1.15 + sx * 0.55, 0.5, pip.pos.z + fz * 1.15 + sz * 0.55], [hd.x, 0.62, hd.z], () => [pip], { rate: 2.6 });
    };
    wide();
    // (Pip's blink for Conker, tender.blink.winter.conker, comes later: once he is in the nest, after `blanket.nest` and `mouse`)
    const lines = story.spots.claimed;
    await playLines(A0, lines, {
      0: async () => {
        // Is it mine? (close, low, on him; then he looks up at the one on the heap)
        kClose();
        k.lookTarget = { x: seat.x, z: seat.z, pitch: 0.7 };
        await g.wait(0.6);
        k.lookTarget = { x: pip.pos.x, z: pip.pos.z, pitch: 0.35 };
      },
      1: async () => {
        // Have you sat in it?
        pClose();
        pip.lookTarget = null;
        pip.look(0, 0.3); // (straight down her nose at him: she is cheated toward the camera, so that is her face)
        pip.anim.headLean = 0.25;
        await g.wait(0.5);
      },
      2: async () => {
        // Conker sits down in the hollow at the side of the heap.
        pip.anim.headLean = 0;
        low();
        await k.goTo(HEAP.conker.x, HEAP.conker.z, 0.5);
        k.heading = Math.atan2(HEAP.pip.x - HEAP.conker.x, HEAP.pip.z - HEAP.conker.z) - 0.7;
        await g.wait(0.3);
        k.curl = 0.25;
        k.shiver = 0;
        snd.sfx('leafRustle', { volume: 0.2 });
        await g.wait(0.9);
      },
      3: async () => {
        // I have now.
        kClose();
        k.curl = 0.12;
        k.lookTarget = { x: pip.pos.x, z: pip.pos.z, pitch: 0.4 };
        k.sleepy = false;
        await g.wait(0.4);
      },
      4: async () => {
        // Then that's the law.
        pClose();
        pip.express('proud');
        pip.lookAtPoint(seat.x, seat.z, -0.6);
        await g.wait(0.6);
        pip.lookTarget = null;
        pip.look(0, 0.3);
      },
      5: async () => {
        // Oh no. There are two of them now.
        wide();
        phoebus.express('stunned');
        phoebus.lookAtPoint(HEAP.conker.x, HEAP.conker.z, 0.6);
        await g.wait(1.0);
        phoebus.express('fond');
      },
    });
    dlg.hide();
    k.lookTarget = null;
    k.sleepy = true;
    // the end of stage A: a slow fade (stage B picks up from here, with everyone where they are)
    await A0(ui.fade(1, 1400));
  }
  g.winterClaim = (A0, c) => claimed(A0, c);

  // ====================================================================================================================
  // BEAT 5: `blanket`. STAGE B starts here. Until it is built: a "To be continued" card, so the chapter never dead-ends.
  // ====================================================================================================================
  async function blanket(W0, startBeat) {
    g.save.beat(5);
    state.beat = '5 blanket';
    takeControl();
    seamPlace();
    if (g.winterB && g.winterB.run) return void (await g.winterB.run(W0, startBeat, seamApi));
    ui.fade(1, 0);
    snd.music.stinger('chapterEnd');
    ui.showEndCard(tallyText(), null, { heading: 'To be continued', next: '' });
    g.setMode('end');
  }
  /** everyone where `claimed` left them: Phoebus on the heap, Pip at its foot by the hollow, Conker in it (stage B's starting point) */
  function seamPlace() {
    placeFor(5);
    SOLIDS.exempt.add('compost');
    const k = K();
    k.heading = Math.atan2(HEAP.pip.x - HEAP.conker.x, HEAP.pip.z - HEAP.conker.z) - 0.7;
    k.curl = 0.25;
    k.shiver = 0;
    pip.face(Math.atan2(HEAP.conker.x - HEAP.pip.x, HEAP.conker.z - HEAP.pip.z) + 0.6);
  }
  /** what stage B is handed (see the report): the chapter's own helpers, and the world */
  const seamApi = {
    playLines, settle, takeControl, giveControl, lead, leadToward, shotOn, shot, hop, through, crossFree, hintFor, restoreHint, whenFree, momentScene, seamPlace, placeFor, turnTo, HEAP, SPOT_AT,
    world: () => WG(),
    runId: () => runId,
  };
  g.winterSeam = seamApi;
  g.winterB = createWinterB(g, seamApi);

  return {
    start: run,
    stop: () => {
      runId++;
      if (g.winterB && g.winterB.stop) g.winterB.stop();
      g.input.override = null;
      g.hotspotFilter = null;
      g.edgeFinds = null;
      g.winterHunt = false;
      g.winterClaim = null;
      dlg.names = null;
      pipAI.leadTo = null;
    },
  };
}
