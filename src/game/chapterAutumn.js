import * as THREE from 'three';
import * as story from '../story/autumn.js';
import * as tenderStory from '../story/tender.js';
import { state, leadingStyle } from './state.js';
import { LAYOUT as L } from '../world/layout.js';
import { snd } from './sound.js';
import { angDiff } from '../util/geo.js';
import { foundMoment, tallyText } from './register.js';
import { SOLIDS } from './volumes.js';
import { learning } from '../story/learning.js';
import { SEARCH_IDS, searchedCount } from './scriptsAutumn.js';
import { createAutumnB } from './autumnB.js';

const hold = () => new Promise(() => {});
const PI = Math.PI;
const A = L.allot;
const H = L.hole;
const T = L.autumn;

/**
 * AUTUMN: The Shed. Beat numbering (skipToBeat / the save's resume point):
 *   0 chapter card, the opening (played as Phoebus: from the cold flagstone, through the hole, to the other shed)
 *   1 `door` (he takes the last square of sun on the shelf; the wind shuts the door; the latch drops)
 *   2 `bed` (cut to Pip, alone in the fluffy bed inside the back door), out through the cat flap, the `doorstep` threshold
 *   3 the dark garden: the `lawn` threshold, the owl, the `fence` threshold at the hole (his places in the garden can be checked)
 *   4 the allotments: the search (his places or straight to the door)
 *   5 `heard`, and the walk to the other shed
 *   6 `shedDoor` (with the blink through the gap under the door, tender.js blink.autumn.door)
 *   ---------------------------------------------------------------------------------------------------- STAGE B (autumnB.js)
 *   7 the run back; 8 the Song at the back door; 9 the Weave down the garden; 10 the gate and the shed from inside; 11 the Weave up
 *   the allotments; 12 out; 13 the walk home; 14 the fluffy bed; 15 the end card
 *
 * The player is Phoebus for beats 0 and 1 and Pip from beat 2 on (chapters/index.js `playAs`; g.setPlayer). Phoebus is absent from
 * the world from the cut to Pip: his body is hidden (it stands in the shed in the story, and he is a voice through the door).
 * Every await goes through W() so a restart (debug skip, Play again, Continue) silently abandons the old run, as in Spring and Summer.
 */
export function createChapter(g) {
  let runId = 0;
  const { phoebus, pip, ui, cam, goal, pipAI } = g;
  const dlg = ui.dialogue;
  let pending = [];
  const AG = () => g.autumnGarden;
  const shed = () => g.allot.shed;

  // ---------- helpers ----------
  function setBeat(name, hint, goalPos, label) {
    state.beat = name;
    g.goalLabel = label || 'Go here';
    if (hint) ui.setHint(hint);
    else ui.hideHint();
    goal.set(goalPos ? goalPos.x : null, goalPos ? goalPos.z : 0);
  }
  const near = (a, x, z) => Math.hypot(a.pos.x - x, a.pos.z - z);
  const style = () => leadingStyle();

  async function playLines(W, lines, hooks = {}, sync = false) {
    for (let i = 0; i < lines.length; i++) {
      if (sync || lines[i].visual) {
        await W(Promise.all([dlg.show(lines[i]), hooks[i] ? Promise.resolve(hooks[i]()) : null]));
        continue;
      }
      if (hooks[i]) pending.push(Promise.resolve(hooks[i]()));
      await W(dlg.show(lines[i]));
    }
  }
  async function settle(W) {
    const p = pending;
    pending = [];
    await W(Promise.all(p));
  }

  /** control is taken away for a scripted stretch: no hint, no goal, nothing tappable, the player cat stops */
  function takeControl() {
    g.setMode('convo');
    g.input.clear();
    ui.hideHint();
    goal.set(null);
    g.verbs.closeRing(true);
    g.player.cancelTask();
  }
  function giveControl() {
    dlg.hide();
    if (cam.authored) cam.easeIn = 0; // (from an authored shot back to the play camera: a glide, not a cut)
    cam.clearShot();
    cam.release();
    g.player.look(0, 0);
    g.player.lookTarget = null;
    if (g.player.mode !== 'stand') g.player.mode = 'stand';
    g.setMode('play');
  }

  /**
   * An authored close shot of one cat: the camera `dist` from the cat's head, `side` radians round from straight in front of its
   * face (+ = to the cat's left), raised `h` above the ground, looking at the head (`lookDy` above it). The framing module keeps the
   * whole head on screen (fit). `at` overrides the cat's place (a shot set up before she gets there).
   */
  function shotOn(cat, { dist = 2.4, side = 0.5, h = 0.95, lookDy = -0.12, rate = 2.4, snap = false, at = null, heading = null, fit = true, pos2 = null } = {}) {
    const p = at || cat.pos;
    const hd = heading ?? cat.heading;
    const k = cat.bodyScale || 1;
    const gy = cat.supportY !== null && !at ? cat.supportY : g.world.heightAt(p.x, p.z);
    const headY = gy + 0.62 * (cat === pip ? k * 0.95 : 1.15);
    const a = hd + side;
    const pos = [p.x + Math.sin(a) * dist, gy + h, p.z + Math.cos(a) * dist];
    cam.setShot({ pos, look: [p.x + Math.sin(hd) * 0.25, headY + lookDy, p.z + Math.cos(hd) * 0.25], rate, snap, fit: fit ? [cat] : null, pos2, dur: 8 });
  }

  /** the light: tween Autumn's dusk to k over sec */
  function duskTo(k, sec = 3) {
    const from = g.dressing.duskK;
    if (Math.abs(from - k) < 0.002) return;
    g.tween((u) => g.dressing.dusk(from + (k - from) * u), sec);
  }

  // ---------- through the hole in the far fence (one cat: Phoebus in the opening, Pip from the fence threshold on) ----------
  async function through(cat, dir, { speed = 1.5, to = null, lookDown = 0.3, ghostSpeed = 2.4 } = {}) {
    const inward = dir === 'in';
    const mouth = { x: H.x, z: inward ? H.z - 1.05 : H.z + 1.05 };
    const out = to || { x: H.x, z: inward ? H.z + 1.4 : H.z - 1.4 };
    const heading = inward ? 0 : PI;
    cat.look(0, 0);
    if (near(cat, mouth.x, mouth.z) > 0.25) await cat.goTo(mouth.x, mouth.z, { speed: ghostSpeed, tol: 0.12 });
    cat.crossing = H.z;
    cat.tailLow = true;
    await cat.goTo(H.x, mouth.z, { ghost: true, speed: 1.6, tol: 0.04 });
    cat.face(heading);
    for (let i = 0; i < 40 && Math.abs(angDiff(cat.heading, heading)) > 0.06; i++) await g.wait(0.05);
    cat.heading = heading;
    cat.look(0, -lookDown);
    cat.tailLow = true;
    await cat.goTo(out.x, out.z, { ghost: true, speed, tol: 0.08 });
    cat.crossing = 0;
    g.setCatArea(cat, inward ? 'allot' : 'garden');
    cat.look(0, 0);
  }
  function arriveIn(area, stageName, ease = 0) {
    g.setArea(area);
    cam.setStage(stageName, ease);
  }

  // ---------- the verb scenes, the hole, the shelf ----------
  let crossing = false;
  g.input.onHotspot = (h, verb) => {
    if (verb === 'portal') {
      if (h.id === 'shedDoor') return void (state.flags.triedDoor = true);
      if (h.id === 'shelf') return void (g.autumnShelfTapped = true);
      if (h.id === 'knothole' || (h.def && h.def.portal)) return void crossFree(h);
      return;
    }
    const v = verb || 'look';
    g.examineLog[h.id] = (g.examineLog[h.id] || 0) + 1;
    g.stage.run(h, v).then((rec) => {
      if (rec && g.moments && v === 'sit') g.moments.afterSit(g.stage.lastCtx || { id: h.id, entered: true });
    });
  };
  /** the player taps the hole: through it and out the other side, the camera moving with her (or him). Before the fence threshold, Pip's
   * first tap on it is the threshold itself (the chapter's own wait picks that up). */
  async function crossFree(h) {
    if (crossing || g.mode !== 'play') return;
    const dir = h.def && h.def.portal === 'garden' ? 'out' : 'in';
    if (g.player === pip && dir === 'in' && !state.flags.fenceDone) {
      g.autumnFenceTapped = true;
      return;
    }
    crossing = true;
    const myRun = runId;
    const P = g.player;
    takeControl();
    try {
      await through(P, dir, { speed: 1.7 });
      if (myRun !== runId) return;
      arriveIn(dir === 'in' ? 'allot' : 'garden', dir === 'in' ? 'allot' : 'summer', 2.0);
      await g.wait(0.2);
      const base = dir === 'in' ? A.start : { x: H.x, z: H.z - 2.2 };
      await P.goTo(base.x, base.z, { speed: 2.2, tol: 0.2 });
    } finally {
      crossing = false;
      if (myRun === runId) {
        giveControl();
        restoreHint();
      }
    }
  }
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

  // ---------- scenario set-up (also used for a clean restart) ----------
  const DUSK_AT = [0.0, 0.08, 0.5, 0.56, 0.72, 0.86, 0.95, 1.0];
  function placeFor(n) {
    g.tapHook = null; // (the Weave's tap on the legs belongs to a Weave that is running)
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
      a._tailCurl = 0;
      a._wrapSign = 1;
      a._swayQ = 1;
      a.fwd = 0;
      a.pathPts = null;
    }
    g.noSeparate = false;
    g.musicScale = 1;
    for (const o of g.world.occluders) if (o.id === 'allotShed' || o.id === 'house') o.disabled = false; // (a restart mid-scene)
    cam.insert = false;
    cam.only = null;
    snd.loop('purr', false, { fade: 0.2 });
    snd.loop('wind', false, { fade: 0.5 });
    SOLIDS.exempt.clear();
    g.summerGarden.reset();
    g.summerGarden.eveningProps.show(false);
    g.summerGarden.eveningProps.showDay(true); // (the box is still here: he said it would be)
    AG().reset();
    AG().bed.leaf.visible = !!state.flags.phoebusKeepsLeaf;
    AG().hair.visible = !(state.flags.searched && state.flags.searched.bench);
    g.dressing.dusk(DUSK_AT[Math.min(n, DUSK_AT.length - 1)] + (n === 4 ? 0.03 * Math.min(3, searchedCount()) : 0));
    // the other shed: open in the afternoon, shut and latched from the moment the wind got up
    const sh = shed();
    sh.latch.position.y = 1.72; // (Autumn: the latch is up near the top of the door, where a person's hand goes, a long way above a cat)
    sh.setDoor(n <= 1 ? 1.55 : 0, false);
    sh.setLatch(n >= 2, false);
    AG().shed.slot.visible = n >= 2;
    AG().shed.setSun(n <= 1 ? 1 : 0);
    g.portalsOpen = true;
    g.hotspotFilter = null;
    dlg.thinker = n >= 2 ? 'Pip' : null;
    if (n <= 1) {
      // Phoebus's minute: Pip is at home in the bed, out of the world
      g.setPlayer('phoebus');
      pip.root.visible = false;
      pip.collide = false;
      pip.setPos(T.bed.x, T.bed.z, PI);
      // only the way to the other shed is tappable while he is the player: the hole, and the shelf through the door
      g.hotspotFilter = (d) => !!d.portal;
      if (n === 0) {
        g.setArea('garden');
        cam.setStage('summer');
        phoebus.setPos(T.start.x, T.start.z, -0.55);
      } else {
        g.setArea('allot');
        cam.setStage('allot');
        phoebus.setPos(A.shedDoor.x, A.shedDoor.z - 1.0, 0);
      }
      return;
    }
    // Pip's: Phoebus is in the shed (his body is hidden; he is a voice through the door)
    pip.root.visible = true;
    pip.collide = true;
    g.setPlayer('pip');
    if (n === 2) {
      g.setArea('garden');
      cam.setStage('summer');
      pip.setPos(T.bed.x - 0.14, T.bed.z + 0.06, -2.8);
      return;
    }
    if (n === 3) {
      g.setArea('garden');
      cam.setStage('summer');
      pip.setPos(0.25, -10.75, 0);
      return;
    }
    if (n >= 7) return void B.place(n);
    g.setArea('allot');
    cam.setStage('allot');
    if (n === 4) pip.setPos(A.start.x, A.start.z, 0);
    else if (n === 5) pip.setPos(1.8, 21.1, 0.4);
    else pip.setPos(T.shedDoor.x - 0.2, T.shedDoor.z - 1.2, 0);
  }

  /** Mister Mouse comes across from Spring if the save says so; the conker, once she has it, stays with her */
  function carryOver() {
    const c = g.save.carried();
    g.props.mouse.state = c.mouse ? g.props.mouse.state : 'hidden';
    if (c.mouse) state.flags.pipCarriesMouse = true;
    if (state.flags.pipKeepsConker && pip.root.visible) AG().conker.carry(true);
  }

  // ---------- one-off moments that come by themselves (story/autumn.js `moments`) ----------
  let momentBusy = false;
  async function momentScene(id, fn) {
    if (state.moments[id] || momentBusy) return;
    momentBusy = true;
    g.moments.busy = true;
    foundMoment(g, id);
    const lines = story.moments[id].lines;
    try {
      await g.stage.scene((c) => fn(c, lines), { lines, unprompted: true, name: id, takePip: false });
    } finally {
      momentBusy = false;
      g.moments.busy = false;
      g.moments.lastEnd = g.time;
    }
  }
  /**
   * wait until `cond` holds while she is free to roam; and if a verb scene began in that same frame (the tap she had already made
   * arrived), let it finish and wait again: a beat never starts on top of a scene
   */
  async function whenFree(W, cond) {
    for (;;) {
      await W(
        g.waitFor(() => {
          ambient();
          return freeNow() && cond();
        })
      );
      if (freeNow() && cond()) return;
    }
  }
  const freeNow = () => g.mode === 'play' && !g.stage.busy && !momentBusy && !(g.moments && g.moments.busy) && !dlg.visible && !ui.book.isOpen && !crossing && pip.frozen <= 0;
  /** checked every frame while she roams: the owl (crossing the lawn, once), every place (all nine, before she finds him) */
  function ambient() {
    if (!freeNow() || g.player !== pip) return;
    if (!state.moments.owl && state.flags.lawnDone && g.area === 'garden' && Math.abs(pip.pos.x) < 4.6 && pip.pos.z > 0.8 && pip.pos.z < 7.5) {
      g.input.clear();
      return void owl();
    }
    if (!state.moments.everyPlace && searchedCount() >= SEARCH_IDS.length && !state.flags.shedReached) return void everyPlace();
  }
  async function owl() {
    await momentScene('owl', async (c, lines) => {
      // something in the pear tree says: who. She answers it.
      const tx = L.tree.x;
      const tz = L.tree.z;
      pip.faceToward(tx, tz);
      shotOn(pip, { dist: 2.5, side: 0.75, h: 0.75, lookDy: 0.05 });
      await c.line(0, async () => {
        await c.wait(0.3);
        snd.bird('owl', g.panOf ? g.panOf(tx, 3.5, tz) : 0.5);
        pip.anim.listen = 1;
        pip.express('startled');
        await c.wait(0.4);
        pip.lookAtPoint(tx, tz, -.55);
        await c.wait(0.8);
      });
      await c.line(1, async () => {
        pip.express('curious');
        await c.A(pip.play('meow', { variant: 'tiny', dur: 0.7, silent: true }));
      });
      await c.line(2, async () => {
        await c.wait(0.9);
        snd.bird('owl', g.panOf ? g.panOf(tx, 3.5, tz) : 0.5);
        pip.anim.headLean = 0.5;
        await c.wait(0.8);
        pip.anim.headLean = 0;
      });
      await c.line(3, async () => {
        pip.express('proud');
        pip.anim.listen = 0;
        pip.lookTarget = null;
        pip.look(0, 0.1);
        await c.wait(0.5);
      });
      cam.clearShot();
    });
  }
  async function everyPlace() {
    await momentScene('everyPlace', async (c) => {
      shotOn(pip, { dist: 2.3, side: 0.45, h: 0.85 });
      await c.line(0, async () => {
        pip.express('stunned');
        await c.wait(0.8);
        pip.anim.slowBlink();
        pip.express('content');
        await c.wait(0.8);
      });
      cam.clearShot();
    });
  }
  // the quiet edge markers, while she is looking for him: his places she has not checked yet (main.js updateLookUI)
  const SEARCH_SET = new Set(SEARCH_IDS);
  g.edgeFinds = () => (g.player === pip && state.flags.doorstepDone && !state.flags.shedReached ? { ids: SEARCH_SET, done: (id) => !!(state.flags.searched || {})[id], range: 18 } : null);
  const foundTrail = () => SEARCH_IDS.some(id => state.flags.searched?.[id] && g.habits.visits(id));
  g.onSearched = id => {
    if (g.habits.visits(id) && !state.flags.heard && g.area === 'garden') {
      goal.reveal();
      ui.setHint(story.hints.allotments);
    }
    // (each place checked, the evening comes on a little more)
    if (state.beat.startsWith('4')) duskTo(Math.min(0.86, DUSK_AT[4] + 0.03 * searchedCount()), 4);
  };

  // ---------- stage B (from the shed door to the end card) ----------
  const B = createAutumnB(g, {
    playLines,
    settle,
    takeControl,
    giveControl,
    shotOn,
    hop,
    slide,
    through,
    arriveIn,
    hintFor,
    restoreHint,
    duskTo,
    whenFree,
    currentHint: () => currentHint,
    /** through the hole as if the player had tapped it ('out': back to the garden) */
    crossHole: (dir) => crossFree({ def: { portal: dir === 'out' ? 'garden' : 'allot' } }),
    isCrossing: () => crossing,
  });

  // ---------- the chapter ----------
  async function run(startBeat = 0, { title = false, resume = false, newChapter = false } = {}) {
    const myRun = ++runId;
    g.examining = false;
    cam.push = 0;
    const W = async (p) => {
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
    g.autumnShelfTapped = false;
    g.autumnFenceTapped = false;
    g.setMode('convo');
    ui.hideHint();
    ui.hideChapterCard();
    goal.set(null);
    pipAI.enabled = false;
    cam.release();
    cam.clearShot();
    cam.xf = null;
    currentHint = { hint: '', goal: null, label: '' };
    // a fresh start of the chapter: none of his places checked yet, and the conker is still on the lawn
    if (startBeat === 0 && !resume) {
      state.flags.searched = {};
      state.flags.pipKeepsConker = false;
    }
    // what each beat takes as done (a resume starts a beat at its top: the ones before it happened)
    state.flags.doorstepDone = startBeat >= 3;
    state.flags.lawnDone = startBeat >= 4 || !!state.flags.lawnDone;
    state.flags.fenceDone = startBeat >= 4;
    state.flags.heard = startBeat >= 6;
    state.flags.shedReached = startBeat >= 6;
    state.flags.doorstepDone = state.flags.doorstepDone || startBeat >= 7;
    if (startBeat < 4) state.flags.lawnDone = false;
    placeFor(startBeat);
    cam.snap();
    carryOver();
    if (resume) g.moments.restoreWorld();
    snd.amb('autumnDusk');
    const showCard = startBeat === 0 && !resume && (newChapter || title);

    if (startBeat === 0) await opening(W, showCard);
    else ui.fade(0, 900);
    if (startBeat <= 1) await door(W);
    if (startBeat <= 2) await bed(W, startBeat);
    else snd.music.play('autumnAlone', { fade: 2 });
    if (startBeat <= 3) await garden(W, startBeat);
    if (startBeat <= 4) await allotments(W);
    if (startBeat <= 5) await heard(W);
    if (startBeat <= 6) await shedDoor(W);
    // stage B (autumnB.js): the run back, the Song, the Weave, the shed from inside, out, home, the bed, the end card
    if (startBeat <= 7) await B.runBack(W, startBeat);
    if (startBeat <= 8) await B.song(W, startBeat);
    if (startBeat <= 9) await B.weaveGarden(W, startBeat);
    if (startBeat <= 10) await B.gate(W, startBeat);
    if (startBeat <= 11) await B.weaveAllot(W, startBeat);
    if (startBeat <= 12) await B.out(W, startBeat);
    if (startBeat <= 13) await B.walkHome(W, startBeat);
    if (startBeat <= 14) await B.ending(W, startBeat);
    await B.endCard(W, startBeat);
  }

  // ====================================================================================================================
  // BEAT 0: the opening. Phoebus, by the flagstone the sun missed. Then the player walks him to the other shed.
  // ====================================================================================================================
  async function opening(W, showCard) {
    g.save.beat(0);
    state.beat = 'opening';
    if (showCard) {
      ui.fade(1, 0);
      snd.music.play('title', { fade: 1 });
      await W(g.wait(0.5));
      ui.showChapterCard(g.chapterDef.numeral, g.chapterDef.season, g.chapterDef.title);
      await W(g.wait(3.6));
      ui.hideChapterCard();
      await W(g.wait(0.9));
      snd.music.play('autumnHome', { fade: 3 });
      ui.fade(0, 1800);
    } else {
      ui.fade(0, 1000);
      snd.music.play('autumnHome', { fade: 2 });
    }
    takeControl();
    await W(g.wait(0.8));
    const F = L.flagstone;
    // he faces the camera across the cold flagstone; the shed and the far fence behind him
    const h0 = Math.atan2(F.x + 0.6 - phoebus.pos.x, F.z - 2.6 - phoebus.pos.z);
    phoebus.heading = phoebus.faceTarget = h0;
    shotOn(phoebus, { dist: 3.1, side: 0.35, h: 1.15, lookDy: -0.2, snap: true, heading: h0 });
    await playLines(
      W,
      story.opening,
      {
        0: async () => {
          // the flagstone, where the ten o'clock sun should be: he looks down at it, then up at the low sun, unimpressed
          phoebus.lookAtPoint(F.x, F.z, .42);
          phoebus.express('proud');
          await g.wait(1.4);
          phoebus.lookTarget = null;
          phoebus.look(-.8, -.45);
          await g.wait(1.2);
          phoebus.anim.slowBlink();
        },
        1: async () => {
          // he turns to the far fence (the other shed is beyond it), tail up
          phoebus.look(0, 0);
          phoebus.face(0.25);
          phoebus.express('proud');
          await g.wait(1.0);
        },
      },
      true
    );
    dlg.hide();
    await settle(W);
    giveControl();
    // the walk: to the hole in the far fence, through it, and on to the other shed (the shelf, through its open door)
    state.beat = '0 walk';
    hintFor('', { x: H.x, z: H.z - 1.3 }, 'The hole in the fence');
    g.autumnShelfTapped = false;
    await W(
      g.waitFor(() => {
        if (g.area === 'allot' && currentHint.label !== 'The other shed') hintFor('', { x: A.shedDoor.x, z: A.shedDoor.z - 0.9 }, 'The other shed');
        if (g.area === 'garden' && currentHint.label !== 'The hole in the fence') hintFor('', { x: H.x, z: H.z - 1.3 }, 'The hole in the fence');
        return g.mode === 'play' && g.area === 'allot' && !crossing && (g.autumnShelfTapped || near(phoebus, A.shedDoor.x, A.shedDoor.z - 0.9) < 1.1);
      })
    );
  }

  // ====================================================================================================================
  // BEAT 1: the door. The last square of sun, on the shelf. Mine. Three turns. The wind; the door; the latch.
  // ====================================================================================================================
  async function door(W) {
    g.save.beat(1);
    state.beat = '1 door';
    takeControl();
    g.hotspotFilter = (d) => false;
    snd.music.play('autumnHome', { fade: 1 });
    ui.fade(0, 600);
    const D = A.shedDoor;
    const Sh = T.shelf;
    const S0 = A.shed;
    SOLIDS.exempt.add('allotShed');
    // he walks up to the open door
    await W(phoebus.goTo(D.x, D.z - 0.75, { speed: 1.8, tol: 0.1 }));
    phoebus.face(0);
    // the shot: outside, low, looking in through the open door at the shelf in its square of sun
    cam.setShot({ pos: [D.x - 0.75, 1.15, D.z - 2.75], look: [Sh.x - 0.05, 1.0, Sh.z - 0.2], rate: 2.2, fit: () => [phoebus] });
    await playLines(
      W,
      story.door,
      {
        0: async () => {
          // in through the door, and up onto the shelf, into the sun; he sits, side-on to the door, so that his face is in the light
          await phoebus.goTo(D.x + 0.05, D.z + 0.5, { ghost: true, speed: 1.4, tol: 0.06 });
          await phoebus.goTo(Sh.x - 0.25, Sh.z - 0.72, { ghost: true, speed: 1.2, tol: 0.05 });
          phoebus.face(0.15);
          await g.wait(0.4);
          await hop(phoebus, Sh.x - 0.12, Sh.z - 0.02, Sh.y, { dur: 0.8, arc: 0.35 });
          phoebus.face(PI - 0.35);
          // (inside now, just within the door, close: his face in the last of the sun)
          // (the shed must not ghost round a camera standing inside it)
          const so = g.world.occluders.find((o) => o.id === 'allotShed');
          if (so) so.disabled = true;
          cam.setShot({ pos: [D.x - 0.25, 1.88, S0.z - S0.hd + 0.1], look: [Sh.x - 0.12, 1.55, Sh.z - 0.05], rate: 2.0, snap: true, fit: () => [phoebus] });
          await g.wait(0.7);
          snd.sfx('sit');
          phoebus.mode = 'sit';
          phoebus.express('content');
          await g.wait(0.8);
        },
        1: async () => {
          phoebus.anim.slowBlink();
          await g.wait(1.4);
        },
        2: async () => {
          // round three times, standing on the shelf, and down into a curl
          phoebus.mode = 'stand';
          await g.wait(0.5);
          const h0 = phoebus.heading;
          for (let i = 1; i <= 3; i++) {
            phoebus.face(h0 + i * 2 * PI - 0.01);
            const t0 = g.time;
            while (g.time - t0 < 1.0) {
              phoebus.heading = h0 + (i - 1) * 2 * PI + 2 * PI * Math.min(1, (g.time - t0) / 1.0);
              phoebus.faceTarget = phoebus.heading;
              await g.wait(1 / 30);
            }
          }
          phoebus.heading = h0;
          phoebus.faceTarget = h0;
          snd.sfx('sit', { volume: 0.6 });
          phoebus.mode = 'curl';
          await g.wait(1.6);
        },
        3: async () => {
          // the wind gets up: leaves across the door, the falling ones faster; the door swings to; the latch drops
          snd.loop('wind', true, { volume: 0.7, fade: 1.2 });
          AG().wind = 1;
          {
            const so = g.world.occluders.find((o) => o.id === 'allotShed');
            if (so) so.disabled = false;
          }
          cam.setShot({ pos: [D.x - 1.4, 1.35, D.z - 3.4], look: [D.x - 0.1, 0.95, S0.z - S0.hd], rate: 1.6 });
          await g.wait(0.8);
          snd.sfx('leafRustle', { volume: 0.9 });
          AG().burst.at(D.x - 1.2, 0.2, D.z - 1.4, 18, 2.6, 1.6);
          await g.wait(0.5);
          snd.sfx('doorCreak', { volume: 0.8 });
          shed().setDoor(0);
          g.tween((u) => AG().shed.setSun(1 - u), 0.6);
          await g.wait(0.75);
          snd.sfx('thud', { volume: 0.5, pitch: 0.8 });
          await g.wait(0.6);
          shed().setLatch(true);
          snd.sfx('latch', { volume: 0.9 });
          AG().shed.slot.visible = true;
          await g.wait(1.0);
        },
      },
      true
    );
    dlg.hide();
    await settle(W);
    ui.fade(1, 1400);
    await W(g.wait(1.5));
    snd.loop('wind', false, { fade: 2 });
    AG().wind = 0.5;
    snd.music.stop({ fade: 2 });
    await W(g.wait(1.2));
  }

  /** a cat's hop to (x, z) at support height y (null: the ground there), arcing `arc` over the higher end */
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
    cat.supportY = cur;
    const t0 = g.time;
    while (g.time - t0 < dur) {
      const u = Math.min(1, (g.time - t0) / dur);
      const e = u * u * (3 - 2 * u);
      cat.pos.x = x0 + (x - x0) * e;
      cat.pos.z = z0 + (z - z0) * e;
      const s1 = (a, b, v) => Math.max(0, Math.min(1, (v - a) / (b - a)));
      const sm = (v) => v * v * (3 - 2 * v);
      cat.supportY = up ? cur + (y1 - cur) * sm(s1(0, 0.55, u)) : cur + (y1 - cur) * sm(s1(0.45, 1, u));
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

  // ====================================================================================================================
  // BEAT 2: the bed. Pip, alone, inside the back door, as the light goes. Then out through the cat flap, on her own: the doorstep.
  // ====================================================================================================================
  async function bed(W, startBeat) {
    g.save.beat(2);
    state.beat = '2 bed';
    takeControl();
    if (startBeat < 2) placeFor(2);
    dlg.thinker = 'Pip';
    g.hotspotFilter = null;
    const B = T.bed;
    // (the camera stands inside the house: the house must not ghost round it)
    const houseOcc = g.world.occluders.find((o) => o.id === 'house');
    if (houseOcc) houseOcc.disabled = true;
    SOLIDS.exempt.add('house'); // (the bed is in the hallway behind the back door: inside the house's wall line, not inside its bricks)
    pip.supportY = AG().bed.top;
    pip.mode = 'curl';
    pip.express('sleepy');
    // the shot: from inside, behind the bed, looking at her face with the door and the dusk through the flap beyond
    cam.setShot({ pos: [B.x - 0.8, 1.08, -14.72], look: [B.x - 0.02, 0.55, B.z + 0.05], rate: 3, snap: true, fit: () => [pip] });
    cam.snap();
    snd.music.play('autumnAlone', { fade: 3 });
    ui.fade(0, 1600);
    await W(g.wait(2.0));
    const lines = story.bed.slice();
    const leaf = !!state.flags.phoebusKeepsLeaf;
    // his side of the bed is the side she is turned toward (so that when she looks at it, the camera has her face)
    const side = pip.heading + 0.75;
    const his = { x: pip.pos.x + Math.sin(side) * 0.55, z: pip.pos.z + Math.cos(side) * 0.55 };
    {
      const lf = AG().bed.leaf;
      const v = new THREE.Vector3(his.x, AG().bed.top + 0.01, his.z);
      AG().bed.group.worldToLocal(v);
      lf.position.copy(v);
      AG().bed.dent.position.set(v.x - 0.18, 0, v.z + 0.06); // (the dent where he always is, under the leaf)
    }
    // (tender.js payoffs.autumnBed: added to `bed` if he kept the leaf; it goes after the bed is the wrong size)
    if (leaf) lines.splice(2, 0, ...tenderStory.payoffs.autumnBed);
    const hooks = {
      0: async () => {
        // she wakes, and looks at his side of the bed
        pip.mode = 'lie';
        pip.express('neutral');
        await g.wait(0.9);
        pip.lookAtPoint(his.x, his.z, .35);
        pip.express('worried');
        await g.wait(0.6);
      },
      1: async () => {
        // a paw out into the dent where he should be
        await pip.play('pat', { dur: 1.3 });
        pip.express('worried');
        await g.wait(0.3);
      },
    };
    let i = 2;
    if (leaf) {
      hooks[i++] = async () => {
        // the leaf: she noses it, very gently, and leaves it where he put it
        pip.lookAtPoint(his.x, his.z, .24);
        pip.express('content');
        pip.anim.dive = 0.6;
        await g.wait(1.2);
        pip.anim.dive = 0;
        pip.anim.slowBlink();
        await g.wait(0.8);
      };
    }
    hooks[i++] = async () => {
      // she sits up and makes a small noise, the way he said
      pip.lookTarget = null;
      pip.look(0, 0.15);
      pip.mode = 'sit';
      pip.express('worried');
      await g.wait(0.9);
      snd.sfx('pipMew', { volume: 0.7 });
      const call = pip.play('meow', { variant: 'tiny', dur: 0.8, silent: true });
      g.stage.puffAt(pip, .2, null, .2);
      await call;
      await g.wait(0.6);
    };
    hooks[i++] = async () => {
      // but she is not the one who's lost: she turns her head to the cat flap and the dusk beyond it
      pip.lookAtPoint(0, -11.8, 0.05);
      pip.anim.listen = 1;
      await g.wait(0.6);
      pip.express('proud');
      await g.wait(0.6);
    };
    await playLines(W, lines, hooks, true);
    dlg.hide();
    await settle(W);
    // the hint: out through the cat flap, on her own. One tap, anywhere.
    state.beat = '2 flap';
    const th = story.thresholds.doorstep;
    g.goalLabel = 'The cat flap';
    goal.set(0, -11.55);
    ui.setHint(th.hint);
    let tapped = false;
    g.input.override = () => (tapped = true);
    g.setMode('tap');
    await W(g.waitFor(() => tapped));
    g.input.override = null;
    takeControl();
    pip.anim.listen = 0;
    pip.lookTarget = null;
    // out of the bed, to the flap, through it, onto the doorstep (seen from the garden as she comes out)
    pip.mode = 'stand';
    pip.express('curious');
    await W(g.wait(0.4));
    pip.face(0); // (round to face the door)
    for (let k = 0; k < 40 && Math.abs(angDiff(pip.heading, 0)) > 0.08; k++) await W(g.wait(0.05));
    await W(hopOut());
    cam.setShot({ pos: [0.85, 1.05, -8.95], look: [0.05, 0.42, -11.25], rate: 2.4, fit: () => [pip] });
    if (houseOcc) houseOcc.disabled = false;
    pip.tailLow = true;
    pip.lowTail = true;

    pip.face(0);
    for (let k = 0; k < 30 && Math.abs(angDiff(pip.heading, 0)) > 0.06; k++) await W(g.wait(0.05));
    pip.look(0, -0.2);
    await W(pip.goTo(0, -11.15, { ghost: true, speed: 1.0, tol: 0.05 }));
    pip.lowTail = false;
    pip.look(0, 0);
    await W(pip.goTo(0.25, -10.75, { ghost: true, speed: 1.0, tol: 0.06 }));
    pip.tailLow = false;
    pip.supportY = null;
    SOLIDS.exempt.delete('house');
    await doorstepThreshold(W);
    async function hopOut() {
      // (over the rim of the bed and down onto the floor)
      await hop(pip, 0.0, -12.3, null, { dur: 0.6, arc: 0.22 });
      pip.supportY = null;
    }
  }

  /** the doorstep: she stops, and tells herself what she was told */
  async function doorstepThreshold(W) {
    state.beat = '2 doorstep';
    const answer = state.answers.catflap;
    const st = answer || style();
    const lines = story.thresholds.doorstep[answer || 'first'];
    pip.face(0);
    shotOn(pip, { dist: 2.2, side: 0.42, h: 0.75, lookDy: -0.05, heading: 0 });
    const hooks = {
      beside: async () => {
        // she looks beside her, at the space where he would be; then she steps over into it, and walks on as if he were there
        pip.look(1.0, 0.05);
        pip.express('worried');
        await g.wait(1.2);
        pip.look(0, 0);
        await pip.goTo(-0.25, -10.25, { speed: 1.2, tol: 0.08 });
        pip.express('proud');
        await g.wait(0.4);
      },
      ahead: async () => {
        // a crouch, a wiggle, and gone: a race to the water butt with nobody
        pip.express('happy');
        await pip.play('wiggle', { dur: 0.9 });
        // (the camera stays on the doorstep and turns to watch her go: the framing keeps her head in the picture all the way)
        cam.setShot({ pos: [-0.6, 2.4, -10.9], look: [3.4, 0.5, -7.6], rate: 1.6, fit: () => [pip] });
        await pip.goTo(L.butt.x - 1.9, L.butt.z - 0.4, { speed: 4.6, tol: 0.25 });
        pip.faceToward(L.butt.x, L.butt.z);
        pip.express('proud');
        await g.wait(0.3);
      },
      pace: async () => {
        // she looks down at the step; one paw down off it; then the next; then the path
        pip.look(0, .5);
        pip.express('worried');
        await g.wait(1.0);
        await pip.play('pat', { dur: 1.0 });
        await pip.goTo(0.3, -10.15, { speed: 0.9, tol: 0.06 });
        pip.look(0, .2);
        await g.wait(0.5);
        await pip.goTo(0.35, -9.6, { speed: 0.9, tol: 0.06 });
        pip.look(0, 0);
        pip.express('content');
      },
    };
    await playLines(W, lines, { 0: hooks[st] }, true);
    dlg.hide();
    state.flags.doorstepDone = true;
    giveControl();
    cam.setStage('summer', 1.6);
  }

  // ====================================================================================================================
  // BEAT 3: the dark garden. The lawn; the owl; the hole in the far fence. His places here can be checked too.
  // ====================================================================================================================
  async function garden(W, startBeat) {
    g.save.beat(3);
    state.beat = '3 garden';
    if (startBeat === 3) giveControl();
    duskTo(DUSK_AT[3], 3);
    // cross the dark lawn: the lawn threshold is where the stepping stones end and the open grass begins
    const familiar = ['bench','box','laundryBasket','flagstone'].some(id => g.habits.visits(id));
    hintFor(familiar && !foundTrail() ? learning.garden : story.thresholds.lawn.hint, { x: .4, z: 1.6 }, 'The lawn');
    if (familiar && !foundTrail()) goal.defer(8, story.thresholds.lawn.hint, null, g.habits.visits('bench') ? L.bench : g.habits.visits('box') ? L.summer.dayBox : null);
    await whenFree(W, () => g.area === 'garden' && pip.pos.z > -3.1 && pip.pos.z < 9 && Math.abs(pip.pos.x) < 5.2);
    await lawnThreshold(W);
    // the hole in the far fence (tapping the hole, or the paw, or just getting there)
    hintFor(story.thresholds.fence.hint, { x: H.x, z: H.z - 1.35 }, 'The hole in the fence');
    g.autumnFenceTapped = false;
    await whenFree(W, () => g.area === 'garden' && (g.autumnFenceTapped || near(pip, H.x, H.z - 1.35) < 1.0));
    await fenceThreshold(W);
  }

  async function lawnThreshold(W) {
    takeControl();
    state.beat = '3 lawn';
    duskTo(0.64, 3);
    const answer = state.answers.sprinkler;
    const st = answer || style();
    const lines = story.thresholds.lawn[answer || 'first'].slice();
    if (g.habits.lesson('hose')) lines.push(learning.dry);
    const fwd = pip.heading;
    shotOn(pip, { dist: 2.3, side: 0.5, h: 0.8, lookDy: -0.05 });
    const hooks = {
      beside: async () => {
        // the dry side: she looks to the side he would be on, moves over a body's width to leave him room, and walks on
        pip.look(0.95, 0.0);
        await g.wait(1.2);
        pip.look(0, 0);
        const sx = pip.pos.x - Math.cos(fwd) * 0.55;
        const sz = pip.pos.z + Math.sin(fwd) * 0.55;
        await pip.goTo(sx + Math.sin(fwd) * 0.9, sz + Math.cos(fwd) * 0.9, { speed: 1.2, tol: 0.1 });
        pip.express('proud');
      },
      ahead: async () => {
        // She waits for the dark to turn its back, then runs.
        pip.express('happy');
        await pip.play('wiggle', { dur: 0.8 });
        const x0 = pip.pos.x;
        const z0 = pip.pos.z;
        cam.setShot({ pos: [x0 + 1.6, 2.5, z0 - 2.2], look: [x0, 0.4, z0 + 3.5], rate: 1.6, fit: () => [pip] });
        await pip.goTo(Math.max(-3, Math.min(3, x0)), Math.min(5.5, z0 + 5.5), { speed: 4.8, tol: 0.3 });
        pip.express('proud');
      },
      pace: async () => {
        // just the next stone: down at it, and onto it, and nothing else
        // (the nearest stone in front of her, not any of the others)
        let s = null;
        for (const q of g.world.stones) {
          const d = Math.hypot(q.x - pip.pos.x, q.z - pip.pos.z);
          if (q.z > pip.pos.z - 0.1 && d > 0.25 && d < 2.2 && (!s || d < Math.hypot(s.x - pip.pos.x, s.z - pip.pos.z))) s = q;
        }
        s ||= { x: pip.pos.x + Math.sin(pip.heading) * 0.6, z: pip.pos.z + Math.cos(pip.heading) * 0.6 };
        pip.lookAtPoint(s.x, s.z, .5);
        await g.wait(1.0);
        await pip.goTo(s.x, s.z, { speed: 0.8, tol: 0.08 });
        pip.lookTarget = null;
        pip.look(0, .2);
        await g.wait(0.6);
        pip.look(0, 0);
        pip.express('content');
      },
    };
    const actions = { 0: hooks[st] };
    if (g.habits.lesson('hose')) actions[lines.length - 1] = async () => {
      pip.lookAtPoint(L.sprinkler.x, L.sprinkler.z, .28);
      pip.mode = 'sit';
      await W(g.wait(1.1));
      pip.anim.slowBlink();
    };
    await playLines(W, lines, actions, true);
    dlg.hide();
    state.flags.lawnDone = true;
    giveControl();
  }

  async function fenceThreshold(W) {
    takeControl();
    state.beat = '3 fence';
    duskTo(DUSK_AT[4], 3);
    // side by side with the hole, facing it
    await W(pip.goTo(H.x - 0.05, H.z - 1.45, { speed: 1.6, tol: 0.08 }));
    pip.face(0);
    await W(g.wait(0.3));
    const answer = state.answers.fence;
    const st = answer || style();
    const lines = story.thresholds.fence[answer || 'first'];
    shotOn(pip, { dist: 2.1, side: 0.95, h: 0.7, lookDy: 0.0, heading: 0 });
    const hooks = {
      beside: async () => {
        // she looks at nobody beside her; a breath; she goes through, steady, for both of them
        pip.look(1.0, 0);
        pip.express('worried');
        await g.wait(1.6);
        pip.look(0, 0);
        pip.express('proud');
        await g.wait(0.6);
      },
      ahead: async () => {
        pip.express('happy');
        await pip.play('wiggle', { dur: 0.8 });
      },
      pace: async () => {
        // a good long look first: her nose right up to the hole
        await pip.goTo(H.x, H.z - 0.95, { speed: 0.8, tol: 0.05 });
        pip.face(0);
        pip.look(0, -0.15);
        pip.anim.dive = 0.35;
        pip.anim.listen = 1;
        await g.wait(2.0);
        pip.anim.dive = 0;
        pip.anim.listen = 0;
        pip.look(0, 0);
        pip.express('content');
      },
    };
    await playLines(W, lines, { 0: hooks[st] }, true);
    dlg.hide();
    cam.clearShot();
    await W(through(pip, 'in', { speed: st === 'ahead' ? 4.0 : st === 'pace' ? 1.1 : 1.5 }));
    state.flags.fenceDone = true;
    arriveIn('allot', 'allot', 2.4);
    await W(pip.goTo(A.start.x, A.start.z, { speed: 2.0, tol: 0.2 }));
    giveControl();
  }

  // ====================================================================================================================
  // BEAT 4: the allotments. Follow a familiar trail, or go straight to the door.
  // ====================================================================================================================
  async function allotments(W) {
    g.save.beat(4);
    state.beat = '4 search';
    state.flags.fenceDone = true;
    state.flags.lawnDone = true;
    if (g.mode !== 'play') giveControl(); // (resumed here: control straight away)
    // the hint: his places, here; back in the garden, the allotments again (the paw on the hole)
    const hint = () => {
      const lab = g.area === 'allot' ? 'search' : 'allotments';
      if (currentHint.key === lab) return;
      if (lab === 'search') {
        const trail = foundTrail();
        hintFor(trail ? learning.remembered : learning.door, T.shedDoor, 'The other shed');
        if (!trail) goal.defer(12, story.hints.shed);
      }
      else hintFor(story.hints.allotments, { x: H.x, z: H.z - 1.3 }, 'The hole in the fence');
      currentHint.key = lab;
    };
    await whenFree(W, () => {
      hint();
      return g.area === 'allot' && !g.input.order && !g.verbs.isOpen &&
        (state.flags.triedDoor || foundTrail() || near(pip, T.shedDoor.x, T.shedDoor.z) < 2.5);
    });
  }

  // ====================================================================================================================
  // BEAT 5: heard. Very faintly, from the other shed: mrrp. The shelf. Then she goes to it.
  // ====================================================================================================================
  async function heard(W) {
    g.save.beat(5);
    state.beat = '5 heard';
    state.flags.fenceDone = true;
    takeControl();
    const D = T.shedDoor;
    duskTo(DUSK_AT[5], 4);
    shotOn(pip, { dist: 2.2, side: 0.55, h: 0.8, lookDy: 0.0 });
    await playLines(
      W,
      story.heard,
      {
        0: async () => {
          // A tiny movement and a puff locate the sound on a silent phone.
          const door = A.shedDoor;
          g.props.puffs.emit(door.x, .18, door.z - .08, 0, -1, .6, 1.25);
          shed().setDoor(-.028, false);
          await W(g.wait(.14));
          shed().setDoor(0, false);
          // she stops dead; the ears go round to it; a small muffled sound from a long way off
          await g.wait(0.7);
          snd.sfx('meowShort', { volume: 0.28, pitch: 0.92, unvoiced: true, pan: g.panOf ? g.panOf(A.shed.x, 0.5, A.shed.z) : 0.4 });
          pip.express('startled');
          pip.anim.listen = 1;
          await g.wait(0.5);
          pip.lookAtPoint(A.shed.x, A.shed.z, 0.05);
          await g.wait(1.0);
        },
        1: async () => {
          // the shelf: of course. She turns to face the other shed.
          pip.express('stunned');
          await g.wait(0.6);
          pip.faceToward(A.shed.x, A.shed.z);
          pip.lookTarget = null;
          pip.look(0, 0.05);
          await g.wait(0.6);
          pip.express('proud');
        },
      },
      true
    );
    dlg.hide();
    pip.anim.listen = 0;
    state.flags.heard = true;
    giveControl();
    hintFor(story.hints.shed, { x: D.x, z: D.z }, 'The other shed');
    // (if she has gone back into the garden for one of his places there, the paw is on the hole until she is through it)
    await whenFree(W, () => {
      const lab = g.area === 'allot' ? 'The other shed' : 'The hole in the fence';
      if (currentHint.label !== lab) hintFor(g.area === 'allot' ? story.hints.shed : story.hints.allotments, g.area === 'allot' ? { x: D.x, z: D.z } : { x: H.x, z: H.z - 1.3 }, lab);
      return g.area === 'allot' && near(pip, D.x, D.z) < 1.3;
    });
  }

  // ====================================================================================================================
  // BEAT 6: the shed door. A familiar voice, slightly muffled. One eye each, under the door. The latch is the wrong size.
  // ====================================================================================================================
  async function shedDoor(W) {
    g.save.beat(6);
    state.beat = '6 shed door';
    state.flags.shedReached = true;
    takeControl();
    duskTo(DUSK_AT[6], 3);
    snd.music.flag('pipFollowing', false);
    const S0 = A.shed;
    const D = A.shedDoor;
    const front = S0.z - S0.hd; // the door's face
    const stand = { x: D.x + 0.05, z: front - 1.1 }; // (the push at the door lunges her chest forward: from here it meets the boards, not passes them)
    const latchAt = { x: D.x + D.hw + 0.02, y: shed().latch.position.y, z: front - 0.06 };
    await W(pip.goTo(stand.x, stand.z - 0.3, { speed: 1.8, tol: 0.1 }));
    pip.face(0);
    await W(g.wait(0.3));
    // the conversation: low, from beside the door (west of it, clear of the shed's corner), three-quarter on her face as she talks to
    // the boards; the door and its latch beside her
    const sideShot = (o = {}) => cam.setShot({ pos: [D.x - 2.0, 0.82, front - 0.28], look: [D.x + 0.2, 0.86, front - 0.55], rate: 2.2, fit: () => [pip], ...o });
    // the tries: a step further back and up, so that the latch, high on the jamb, is in the picture with her
    const triesShot = (o = {}) => cam.setShot({ pos: [D.x - 2.5, 1.3, front - 2.05], look: [D.x + 0.25, 1.0, front - 0.35], rate: 2.4, fit: () => [pip], ...o });
    // (the shed is what these shots are of: it never ghosts here, however close the camera stands to its corner)
    const shedOcc = g.world.occluders.find((o) => o.id === 'allotShed');
    if (shedOcc) shedOcc.disabled = true;
    sideShot({ snap: false });
    dlg.tailAt = () => {
      const v = new THREE.Vector3(D.x, 0.8, front).project(g.camera);
      return (v.x * 0.5 + 0.5) * window.innerWidth;
    };
    const lines = story.shedDoor.slice();
    // tender.js blink.autumn.door: at the very end, after "...someone the right size." She has decided; this is the goodbye.
    lines.push(...tenderStory.blink.autumn.door);
    if (g.habits.lesson('blink')) lines.splice(lines.length - 2, 0, learning.blink);
    const hooks = {};
    const by = (re, fn) => {
      const i = lines.findIndex((l) => re.test(l.text));
      if (i >= 0) hooks[i] = fn;
    };
    const lookUpAtLatch = () => pip.lookAtPoint(latchAt.x, latchAt.z, -.64);
    by(/Ah\. Pip\. Good/, async () => {
      // his voice: her ears up, the last few steps at a run, her nose to the door
      pip.express('startled');
      pip.anim.listen = 1;
      await g.wait(0.5);
      pip.express('happy');
      await pip.goTo(stand.x, stand.z, { speed: 2.6, tol: 0.05 });
      pip.face(0);
      pip.anim.listen = 0;
      pip.anim.dive = 0.15;
      await g.wait(0.5);
      pip.anim.dive = 0;
    });
    by(/The door's shut/, async () => {
      await pip.play('swipe', { dur: 1.2, variant: 'push' });
      snd.sfx('knock', { volume: 0.35 });
    });
    by(/on purpose, for longer/, async () => {
      // she sits, a little side-on to the door (toward us), and looks up at the boards
      pip.face(-0.6);
      snd.sfx('sit');
      pip.mode = 'sit';
      pip.express('curious');
      lookUpAtLatch();
      await g.wait(1.0);
    });
    by(/Is it cold in there/, async () => {
      pip.lookTarget = null;
      pip.look(0, 0);
      pip.express('worried');
      pip.anim.headLean = 0.6;
      await g.wait(0.6);
    });
    by(/^\.\.\.$/, async () => {
      pip.anim.headLean = 0;
      pip.anim.listen = 1;
      await g.wait(1.6);
    });
    by(/little cold in here/, async () => {
      pip.anim.listen = 0;
      pip.express('worried');
      pip.anim.noFlick = true;
      // (she turns her head a little from the boards, toward us: her face, as she takes that in)
      pip.look(-0.45, -0.1);
      await g.wait(1.4);
    });
    by(/She tries the door/, async () => {
      // three tries, each its own small failure: the door (a two-pawed shove: it rattles on its latch and does not give); the latch
      // (up on her back legs, paws up the boards, stretching, and the latch still miles above her); a jump for it (a crouch, a wiggle,
      // a leap with her paws up, and nowhere near), and down again in a heap, as if she meant it
      pip.look(0, 0);
      pip.mode = 'stand';
      pip.anim.noFlick = false;
      triesShot();
      await g.wait(0.4);
      await pip.goTo(stand.x, front - 1.1, { speed: 1.2, tol: 0.04 }); // (her chest just off the boards: at 1.7 scale her body reaches past her footprint)
      pip.face(0);
      pip.express('proud');
      const shove = pip.play('swipe', { dur: 1.0, variant: 'push' });
      await g.wait(0.55);
      snd.sfx('knock', { volume: 0.4 });
      shed().setDoor(-0.035, false);
      await g.wait(0.08);
      shed().setDoor(0);
      snd.sfx('latch', { volume: 0.5, pitch: 0.8 });
      await shove;
      pip.express('stunned');
      await g.wait(0.45);
      // the latch: up the door on her back legs, front paws flat on the boards, chin up; it is a long way up
      // (half a step back first: reared up, her head and paws reach well past her feet, and must touch the boards, not go into them)
      await slide(pip, stand.x, front - 1.115, 0.3);
      lookUpAtLatch();
      pip.express('curious');
      pip.mode = 'rim';
      await g.wait(0.7);
      // (a little reach with one paw up the boards, as high as it goes)
      await pip.play('swipe', { dur: 1.1, variant: 'push' });
      pip.express('worried');
      await g.wait(0.3);
      pip.mode = 'stand';
      await g.wait(0.5);
      // back a step for a run-up, and a jump straight up at it
      await slide(pip, stand.x, front - 1.15, 0.5);
      lookUpAtLatch();
      pip.express('proud');
      await pip.play('wiggle', { dur: 0.8 });
      await jumpAt(0.3);
      pip.lookTarget = null;
      pip.look(0, -0.2);
      pip.express('stunned');
      await g.wait(0.5);
    });
    by(/wrong size for the latch/, async () => {
      snd.sfx('sit', { volume: 0.6 });
      pip.mode = 'sit';
      pip.express('worried');
      sideShot();
      lookUpAtLatch();
      await g.wait(0.9);
      pip.lookTarget = null;
      pip.look(-0.4, 0);
      await g.wait(0.5);
    });
    by(/Go in\. Go and get warm/, async () => {
      pip.lookTarget = null;
      pip.look(0, -0.25);
      pip.express('worried');
      await g.wait(0.8);
    });
    by(/^No\.$/, async () => {
      pip.look(0, 0.05);
      pip.express('proud');
      pip.mode = 'stand';
      await g.wait(0.6);
    });
    by(/someone the right size/, async () => {
      // her mind made up: close on her face, square to the door
      shotOn(pip, { dist: 2.1, side: -1.15, h: 0.8, lookDy: -0.02 });
      pip.look(-0.3, 0.1);
      pip.express('proud');
      await g.wait(1.4);
      pip.look(0, 0);
    });
    // ---- the blink through the gap: she lies down facing the door, her nose to the boards and one eye to the gap; one green eye inside.
    // Three set-ups: her, lying at the door, side-on (the picture of it); the gap itself, close and straight on, with his eye in the dark
    // (an insert); her face, low and close from beside the door, for her blink and her goodbye. Cut between the last two.
    const eyeX = D.x + 0.32; // (his eye in the gap: a little along from her, looking at her)
    const lieAt = { x: D.x - 0.62, z: front - 0.36 }; // (lying along the foot of the door, facing east: her head near the middle of it)
    const headAt = { x: D.x - 0.2, y: 0.44, z: front - 0.3 };
    // her, lying at the door: low, from in front of her face and a little along the door, so that her face is turned three-quarters to the
    // gap and to us at once
    const faceShot = (o = {}) => {
      if (cam.insert) cam.insertHold = g.time + 0.12; // (the frame of the cut)
      cam.insert = false;
      cam.setShot({ pos: [D.x + 0.55, 0.42, front - 1.05], look: [headAt.x - 0.05, headAt.y - 0.02, headAt.z - 0.05], rate: 2.2, fit: () => [pip], ...o });
    };
    const gapShot = () => {
      cam.insert = true; // (an insert: the framing test does not ask for her whole head in this one)
      cam.setShot({ pos: [eyeX + 0.04, 0.19, front - 0.52], look: [eyeX - 0.03, 0.145, front], rate: 9, snap: true });
    };
    by(/puts one eye to the gap/, async () => {
      // down she goes along the foot of the door, and her head turns to the boards, low: her eye to the gap
      SOLIDS.exempt.add('allotShed');
      pip.look(0, 0);
      pip.face(PI / 2);
      for (let k = 0; k < 30 && Math.abs(angDiff(pip.heading, PI / 2)) > 0.08; k++) await g.wait(0.05);
      faceShot();
      await slide(pip, lieAt.x, lieAt.z, 0.7);
      pip.mode = 'lie';
      pip.supportY = 0.1; // (she lies on the step stone in front of the door)
      pip.express('curious');
      await g.wait(1.0);
      pip.look(-.32, .16); // (round to the door, and down: her face to the gap)
      pip.anim.dive = 0.35;
      pip.anim.headLean = -0.3;
      await g.wait(1.3);
      AG().shed.showEye(true, eyeX);
      await g.wait(0.5);
      gapShot();
      await g.wait(2.0);
    });
    by(/She blinks at it, slowly/, async () => {
      // her slow blink, on her face, in close; a held beat; then the eye, and after a moment it blinks back
      faceShot({ pos: [D.x + 0.32, 0.46, front - 1.0], snap: true, rate: 9 });
      await g.wait(0.6);
      await pip.anim.perform('slowBlink', { hold: 0.4 });
      await g.wait(1.3);
      gapShot();
      await g.wait(0.9);
      await AG().shed.blinkEye((s) => g.wait(s));
      await g.wait(0.6);
    });
    by(/going to get somebody/, async () => {
      faceShot();
      pip.express('proud');
      await g.wait(0.6);
    });
    by(/I had no other plans/, async () => {
      gapShot();
      await g.wait(2.0);
    });
    await playLines(W, lines, hooks, true);
    dlg.hide();
    dlg.tailAt = null;
    faceShot({ snap: true }); // (out of the insert before she moves)
    // up, and round toward the house
    AG().shed.showEye(false);
    pip.anim.dive = 0;
    pip.lookTarget = null;
    pip.look(0, 0);
    pip.mode = 'stand';
    pip.anim.noFlick = false;
    await W(g.wait(0.4));
    pip.anim.headLean = 0;
    await W(hop(pip, lieAt.x, front - 0.9, null, { dur: 0.5, arc: 0.12 })); // (up, and down off the step)
    pip.collide = true;
    pip.supportY = null;
    SOLIDS.exempt.delete('allotShed');
    if (shedOcc) shedOcc.disabled = false;
    pip.face(PI);
    shotOn(pip, { dist: 2.4, side: 0.3, h: 0.85, lookDy: -0.05, heading: PI });
    for (let k = 0; k < 30 && Math.abs(angDiff(pip.heading, PI)) > 0.08; k++) await W(g.wait(0.05));
    await W(g.wait(0.5));
    state.beat = '6 shed door: end';
  }

  /** a small shift of a cat's whole body to (x, z) without turning (a shuffle forward or back) */
  async function slide(cat, x, z, sec) {
    const x0 = cat.pos.x;
    const z0 = cat.pos.z;
    const t0 = g.time;
    while (g.time - t0 < sec) {
      const u = Math.min(1, (g.time - t0) / sec);
      const e = u * u * (3 - 2 * u);
      cat.pos.x = x0 + (x - x0) * e;
      cat.pos.z = z0 + (z - z0) * e;
      await g.wait(1 / 30);
    }
    cat.pos.x = x;
    cat.pos.z = z;
  }

  /** a jump straight up at the door, front paws reaching up the boards (and nowhere near the latch); `h` how high she gets */
  async function jumpAt(h = 0.32) {
    pip.express('stunned');
    snd.sfx('jump');
    const j = pip.play('jump', { dur: 0.85 });
    const t0 = g.time;
    while (g.time - t0 < 0.85) {
      const u = (g.time - t0) / 0.85;
      // (the crouch first, then up, a hang at the top with everything reaching, and down)
      const a = Math.max(0, Math.min(1, (u - 0.3) / 0.62));
      pip.airY = Math.pow(Math.sin(PI * a), 0.8) * h;
      await g.wait(1 / 30);
    }
    pip.airY = 0;
    snd.sfx('land');
    await j;
  }

  /** abandon whatever this run is doing (another chapter, or a restart through a new chapter object, takes over) */
  return {
    start: run,
    stop: () => {
      runId++;
      g.input.override = null;
      g.hotspotFilter = null;
      dlg.thinker = null;
      g.onSearched = null;
      g.edgeFinds = null;
    },
  };
}
