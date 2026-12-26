import * as THREE from 'three';
import * as story from '../story/summer.js';
import { state, recordChoice, leadingStyle } from './state.js';
import { LAYOUT as L } from '../world/layout.js';
import { catSpheres, settleContact } from './volumes.js';
import { tallyText } from './register.js';
import { snd } from './sound.js';
import { nextBuilt } from '../chapters/index.js';
import { angDiff, clamp } from '../util/geo.js';
import { runWeave, WEAVE } from './weave.js';
import { createTreeBeat } from './summerTreeBeat.js';
import { createEvening } from './summerEvening.js';
import { copyKick } from './kick.js';

const FOLLOW_FACE = { beside: 'content', ahead: 'happy', pace: 'neutral' };
const hold = () => new Promise(() => {});
const S = L.summer;
const A = L.allot;
const H = L.hole;

/**
 * SUMMER: The Allotments. Beat numbering (skipToBeat / the save's resume point):
 *   0 chapter card, opening, free play in the garden (the sprinkler runs; the hose trick works)
 *   1 `fence` at the knothole, then both cats through into the allotments
 *   2 catmint   3 free roam, the fork on the tin, `song`   4 the Weave   5 the pear tree   6 lap   7 box   8 ending, end card
 * Stage 1 builds beats 0 and 1 and then leaves the player free to roam the allotments: see "STAGE 2 STARTS HERE".
 *
 * The chapter is an ordered script, as Spring's is: every await goes through W() so a restart (debug skip, Play again,
 * Continue) silently abandons the old run. The helpers below (converse, playLines, contactSpot, press, through...) are the
 * ones later stages use too.
 *
 * Areas: the cats are in `g.area` ('garden' | 'allot'). They change area only through the knothole (`through` + `g.setArea`).
 */
export function createChapter(g) {
  let runId = 0;
  const { phoebus, pip, ui, cam, world, goal, sprinkler, pipAI } = g;
  const dlg = ui.dialogue;
  let pending = [];
  let objective;

  // ---------- helpers ----------
  function setBeat(name, hint, goalPos, label) {
    state.beat = name;
    objective = { name, hint, goalPos, label, area: g.area };
    g.goalLabel = label || 'Go here';
    ui.setHint(hint);
    goal.set(goalPos ? goalPos.x : null, goalPos ? goalPos.z : 0);
  }

  const near = (a, x, z) => Math.hypot(a.pos.x - x, a.pos.z - z);

  function sideOf(a, b) {
    const dx = b.pos.x - a.pos.x;
    const dz = b.pos.z - a.pos.z;
    return dx * Math.cos(a.heading) - dz * Math.sin(a.heading) >= 0 ? 1 : -1;
  }

  /** Pip leans into Phoebus and he shifts his weight; pass false to release. */
  function press(on = true) {
    pip.anim.lean = on ? 1.7 * sideOf(pip, phoebus) : 0;
    phoebus.anim.lean = on ? -0.5 * sideOf(phoebus, pip) : 0;
  }

  /** where `mover` must stand so its body volume just touches `fixed`'s on the given side (+1 = fixed's left) */
  function contactSpot(fixed, mover, side, gap = 0.004, atX, atZ, heading) {
    const h = heading ?? fixed.heading;
    const fx = atX ?? fixed.pos.x;
    const fz = atZ ?? fixed.pos.z;
    const d = fixed.dims.bodyW * 0.95 + mover.dims.bodyW * 0.95 + gap;
    return { x: fx + Math.cos(h) * side * d, z: fz - Math.sin(h) * side * d };
  }

  const treeBeat = createTreeBeat(g, {
    get playLines() {
      return playLines;
    },
    enterConvo: (d) => enterConvo(d),
    exitConvo: () => exitConvo(),
    setBeat: (...a) => setBeat(...a),
    near: (...a) => near(...a),
  });

  const evening = createEvening(g, {
    get playLines() {
      return playLines;
    },
    enterConvo: (d) => enterConvo(d),
    exitConvo: () => exitConvo(),
    setBeat: (...a) => setBeat(...a),
    near: (...a) => near(...a),
    contactSpot: (...a) => contactSpot(...a),
    press: (on) => press(on),
    pressOn: (cat, dir) => {
      cat.anim.lean = 0.6 * dir;
    },
    pipOff: () => {
      pipAI.enabled = false;
      pip.cancelTask();
      phoebus.cancelTask();
    },
  });

  // ---------- the verb scenes: tap a thing, choose a verb, he walks over and does it (and the portal: the hole in the fence) ----------
  g.input.onHotspot = (h, verb) => {
    if (verb === 'portal') {
      crossFree(h);
      return;
    }
    const v = verb || 'look';
    g.examineLog[h.id] = (g.examineLog[h.id] || 0) + 1;
    if (v === 'kick') state.flags.kickTried = true;
    g.stage.run(h, v).then((rec) => {
      if (rec && g.moments && v === 'sit') g.moments.afterSit(g.stage.lastCtx || { id: h.id, entered: true });
    });
  };

  function resumeFollow(style) {
    snd.music.flag('pipFollowing', true);
    const st = style || leadingStyle();
    pipAI.setBehavior(st);
    pipAI.enabled = true;
    press(false);
    pip.look(0, 0);
    pip.anim.noBlink = false;
    pip.express(FOLLOW_FACE[st]);
    phoebus.express('proud');
  }

  async function playLines(W, lines, hooks = {}, sync = false, answersFollow = false) {
    for (let i = 0; i < lines.length; i++) {
      // The lesson occupies the place of the demonstration. Keep the
      // dialogue sheet out of the way of the player's finger.
      if (lines[i].toy) {
        dlg.hide();
        await W(hooks[lines[i].toy]());
        continue;
      }
      const question = answersFollow && i === lines.length - 1;
      if (sync || lines[i].visual) {
        // the staging for this line and the line itself finish together (the line is not done until the staging is)
        await W(Promise.all([dlg.show(lines[i], question), hooks[i] ? Promise.resolve(hooks[i]()) : null]));
        continue;
      }
      if (hooks[i]) pending.push(Promise.resolve(hooks[i]()));
      await W(dlg.show(lines[i], question));
    }
  }

  async function settle(W) {
    const p = pending;
    pending = [];
    await W(Promise.all(p));
  }

  function enterConvo(camDir) {
    g.setMode('convo');
    ui.hideHint();
    goal.set(null);
    pipAI.enabled = false;
    phoebus.cancelTask();
    cam.converse({ dir: camDir || null });
  }

  function exitConvo() {
    dlg.hide();
    cam.release();
    phoebus.look(0, 0);
    phoebus.mode = 'stand';
    phoebus.express('proud');
    g.setMode('play');
  }

  /** Full conversation: intro, three-way choice, outcome, then the `after` lines if the data has them. Returns the chosen style. */
  async function converse(W, key, { camDir, pre, introHooks, outcomeHooks, afterHooks, sync = false } = {}) {
    const conv = story.conversations[key];
    enterConvo(camDir);
    if (pre) await W(pre());
    phoebus.faceToward(pip.pos.x, pip.pos.z);
    await playLines(W, conv.intro, introHooks, sync, true);
    const idx = await W(dlg.choose(conv.options));
    const opt = conv.options[idx];
    recordChoice(key, opt.style);
    await playLines(W, opt.outcome, outcomeHooks && outcomeHooks[opt.style], sync);
    if (conv.after) await playLines(W, conv.after, afterHooks, sync);
    dlg.hide();
    await settle(W);
    return opt.style;
  }

  // ---------- through the knothole ----------
  /**
   * One cat through the hole in the far fence, in the given direction ('in' = garden to allotments). It walks to the mouth of the
   * hole on its own side by the nav grid, then in a straight line (nothing else is in the way) to the far side, head low.
   */
  async function through(cat, dir, { speed = 1.5, from = null, to = null, lookDown = 0.3 } = {}) {
    const inward = dir === 'in';
    const mouth = from || { x: H.x, z: inward ? H.z - 1.05 : H.z + 1.05 };
    const out = to || { x: H.x, z: inward ? H.z + 1.4 : H.z - 1.4 };
    const heading = inward ? 0 : Math.PI;
    cat.look(0, 0);
    if (near(cat, mouth.x, mouth.z) > 0.25) await cat.goTo(mouth.x, mouth.z, { speed: 2.4, tol: 0.12 });
    cat.crossing = H.z; // from here its area follows which side of the fence it is on
    cat.tailLow = true;
    // line up on the middle of the hole, square to it, before going in (a cat moving while still turning drifts into the boards)
    await cat.goTo(H.x, mouth.z, { ghost: true, speed: 1.6, tol: 0.04 });
    cat.face(heading);
    for (let i = 0; i < 40 && Math.abs(angDiff(cat.heading, heading)) > 0.06; i++) await g.wait(0.05);
    cat.heading = heading;
    cat.look(0, -lookDown);
    cat.tailLow = true; // the tail trails straight back, low, through the hole behind her
    await cat.goTo(out.x, out.z, { ghost: true, speed, tol: 0.08 });
    cat.crossing = 0;
    g.setCatArea(cat, inward ? 'allot' : 'garden'); // (the far side's ground is this cat's now, even while the other is still coming)
    cat.look(0, 0);
  }

  /** both cats are through: they now walk on the other side's ground */
  function arriveIn(area, stageName, ease = 0) {
    g.setArea(area);
    cam.setStage(stageName, ease);
  }

  /** the player taps the hole (after beat 1): Phoebus walks up, both cats go through, the camera moves with them */
  g.crossKnothole = (dir) => crossFree({ dir });
  let crossing = false;
  async function crossFree(h) {
    if (crossing || g.mode !== 'play') return;
    crossing = true;
    const dir = h.dir || (h.def && h.def.portal === 'allot' ? 'in' : 'out');
    const myRun = runId;
    g.setMode('convo');
    g.input.clear();
    ui.hideHint();
    goal.set(null);
    pipAI.enabled = false;
    phoebus.cancelTask();
    pip.cancelTask();
    try {
      const first = dir === 'in' ? pip : phoebus;
      const second = first === pip ? phoebus : pip;
      // Phoebus is at the mouth already (he walked there to tap the hole); Pip comes up behind him first
      const mouthZ = dir === 'in' ? H.z - 1.05 : H.z + 1.05;
      await Promise.all([phoebus.goTo(H.x + (dir === 'in' ? 0.0 : 0.0), mouthZ, { speed: 2.4, tol: 0.15 }), pip.goTo(H.x - 0.9, mouthZ + (dir === 'in' ? -1.0 : 1.0), { speed: 3.4, tol: 0.2 })]);
      if (myRun !== runId) return;
      const lead = first === phoebus ? 'phoebus' : 'pip';
      await through(first, dir, { speed: 1.6 });
      await through(second, dir, { speed: 1.6 });
      if (myRun !== runId) return;
      arriveIn(dir === 'in' ? 'allot' : 'garden', dir === 'in' ? 'allot' : 'summer', 2.2);
      await g.wait(0.3);
      void lead;
      const base = dir === 'in' ? A.start : { x: H.x, z: H.z - 2.2 };
      await Promise.all([phoebus.goTo(base.x, base.z, { speed: 2.2, tol: 0.2 }), pip.goTo(base.x - 0.9, base.z - 0.5, { speed: 3, tol: 0.2 })]);
    } finally {
      crossing = false;
      if (myRun === runId) {
        g.setMode('play');
        resumeFollow(leadingStyle());
        phoebus.express('proud');
        // A voluntary detour never consumes the invitation to come back.
        if (objective?.area === g.area) setBeat(objective.name, objective.hint, objective.goalPos, objective.label);
        else ui.setHint(g.area === 'garden' ? story.hints.backToAllot : story.hints.backToGarden);
      }
    }
  }

  // ---------- scenario set-up (also used for a clean restart) ----------
  function placeFor(n) {
    sprinkler.stop();
    sprinkler.level = 0;
    sprinkler.time = 0;
    g.zzz.stop();
    g.world.beamBoost = 0;
    g.lighting.warm(0);
    cam.drift = 0;
    for (const a of [phoebus, pip]) {
      a.cancelTask();
      a.mode = 'stand';
      a.look(0, 0);
      a.anim.lean = 0;
      a.anim.wet = 0;
      a.anim.listen = 0;
      a.anim.noBlink = false;
      a.anim.speaking = false;
      a.anim.action = null;
      a.frozen = 0;
      a.visibleScale = 1;
      a.tp = null;
      a.supportY = null;
      a.airY = 0;
      a.rigY = null;
      a.tiltX = 0;
      a.collide = true;
      a.perchFn = null;
      a.treeLoad = null;
      a._hang = null;
      a.treeY = null;
      a.anim.climb = 0;
      a.anim.climbRate = 0;
      a.anim.wobble = 0;
      a.stillTail = false;
      a.lowTail = false;
      a.inBox = false;
      a.restOn = null;
      a.tailNoOther = false;
      a._lapRide = false;
      a.anim.noFlick = false;
      a.anim.tailFlick = 0;
      a.anim.tailLay = null;
      a.anim.excite = 0;
    }
    g.noSeparate = false;
    g.musicScale = 1;
    snd.loop('purr', false, { fade: 0.2 });
    g.human.ignore.clear();
    if (n < 6) {
      evening.setEvening(false);
      g.summerGarden.eveningProps.show(false);
    }
    // the box stands by the house wall all day; in the evening it is put out by the back door
    g.summerGarden.eveningProps.showDay(n < 6);
    if (g.tenderScenes && g.tenderScenes.leafReset) g.tenderScenes.leafReset();
    phoebus.express('proud');
    pip.express('neutral');
    for (const a of [phoebus, pip]) {
      a.anim.reset();
      a._tailCurl = 0;
      a._wrapSign = 1;
      a._swayQ = 1;
      a.fwd = 0;
      a.pathPts = null;
    }
    g.portalsOpen = n >= 2;
    g.fx.stalkHide();
    if (n >= 6) {
      // the evening: the sun low, the windows lit, the cats on the lawn at the start of it (6) or at the box (7, 8)
      g.setArea('garden');
      evening.placeEvening(n);
      return;
    }
    if (n >= 4) {
      // the way back up to the house (4) and the garden near it afterwards (5): the camera looks toward the house
      g.setArea('garden');
      cam.setStage('houseWalk');
      if (n === 4) {
        phoebus.setPos(H.x + 0.3, H.z - 2.0, Math.PI);
        pip.setPos(H.x - 0.7, H.z - 2.6, Math.PI);
      } else {
        // (the pear tree) down the garden toward it: the camera looks the usual way
        cam.setStage('summer');
        phoebus.setPos(2.2, 3.2, 0);
        pip.setPos(1.3, 2.6, 0);
      }
      return;
    }
    if (n >= 2) {
      g.setArea('allot');
      cam.setStage('allot');
      phoebus.setPos(A.start.x, A.start.z, 0);
      pip.setPos(A.start.x - 0.9, A.start.z - 0.6, 0);
      return;
    }
    g.setArea('garden');
    cam.setStage('summer');
    if (n === 1) {
      phoebus.setPos(S.knotStand.x + 0.6, S.knotStand.z - 0.4, 0);
      pip.setPos(S.knotStand.x - 0.7, S.knotStand.z - 1.1, 0);
      sprinkler.start();
      return;
    }
    phoebus.setPos(S.start.x, S.start.z, 0);
    pip.setPos(0.1, -10.5, 0);
    sprinkler.start();
  }

  /** Mister Mouse and the ball come across from Spring if the save says so */
  function carryOver() {
    const c = g.save.carried();
    g.props.mouse.state = c.mouse ? g.props.mouse.state : 'hidden';
    if (c.mouse) state.flags.pipCarriesMouse = true;
    if (c.ball && !g.props.ball.active) {
      const p = c.ballAt || [3.2, 3.6];
      g.props.ball.place(p[0], p[1]);
    }
  }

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
    g.chatterOk = false;
    g.setMode('convo');
    ui.hideHint();
    ui.hideChapterCard();
    goal.set(null);
    pipAI.enabled = false;
    cam.release();
    cam.xf = null;
    placeFor(startBeat);
    cam.snap();
    carryOver();
    if (resume) g.moments.restoreWorld();
    snd.music.flag('pipFollowing', true);
    const showCard = startBeat === 0 && !resume && (newChapter || title);
    snd.amb('summerDay');

    // ---- 0. chapter card, the opening, free play in the garden ----
    if (startBeat === 0) {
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
        snd.music.play('summer', { fade: 3 });
        ui.fade(0, 1800);
      } else {
        ui.fade(0, 1000);
        snd.music.play('summer', { fade: 2 });
      }
      if (!resume) {
        await W(g.wait(0.9));
        enterConvo({ x: 1, z: -0.55 });
        phoebus.faceToward(pip.pos.x + 1, pip.pos.z + 3);
        await playLines(W, story.opening, {
          0: () => {
            // the sun: he squints up at it, unimpressed
            phoebus.look(0.2, -0.5);
            phoebus.express('proud');
            phoebus.anim.slowBlink();
          },
          1: () => {
            // the kitten, doubled in size and tripled in opinions: she comes to stand beside him, ears up, looking about
            phoebus.look(0, 0);
            const spot = contactSpot(phoebus, pip, 1, 0.12);
            pip.express('happy');
            return pip.goTo(spot.x, spot.z, { speed: 1.6, tol: 0.06, face: phoebus.heading });
          },
          2: () => {
            // Over The Fence: he turns to face the far end of the garden, and looks at it for some time
            phoebus.face(0);
            phoebus.look(0, 0.1);
            pip.faceToward(pip.pos.x, pip.pos.z + 5);
            pip.express('curious');
          },
          3: () => {
            phoebus.look(0, 0);
            phoebus.express('content');
            phoebus.anim.slowBlink();
            pip.express('happy');
          },
        });
        dlg.hide();
        await settle(W);
        exitConvo();
      } else {
        g.setMode('play');
      }
      resumeFollow(leadingStyle());
      g.chatterOk = true;
      setBeat('0 garden', story.hints.fence, { x: S.knotStand.x, z: S.knotStand.z }, 'The fence');
      g.goal.defer(7);
      await W(g.waitFor(() => g.mode === 'play' && near(phoebus, S.knotStand.x, S.knotStand.z) < 1.15));
    } else if (startBeat === 1) {
      g.setMode('play');
      ui.fade(0, 600);
      resumeFollow(leadingStyle());
      await W(g.wait(0.4));
    } else {
      g.setMode('play');
      ui.fade(0, 600);
      resumeFollow(leadingStyle());
    }

    // ---- 1. the fence ----
    if (startBeat <= 1) {
      g.save.beat(1);
      g.chatterOk = false;
      state.beat = '1 fence';
      const style = await converse(W, 'fence', {
        camDir: { x: 1, z: -0.7 },
        pre: async () => {
          g.chatterOk = false;
          sprinkler.stop();
          pip.express('curious');
          // side by side, facing the hole: Pip on its line, Phoebus a body's width off it
          await Promise.all([
            phoebus.goTo(H.x + 0.95, H.z - 1.6, { face: 0, tol: 0.1 }),
            pip.goTo(H.x - 0.05, H.z - 1.5, { speed: 3.2, face: 0, tol: 0.1 }),
          ]);
        },
        introHooks: {
          0: () => {
            // Pip looks through the hole at all of it, ears forward
            pip.look(0, 0.12);
            pip.express('worried');
          },
          1: () => {
            phoebus.look(0.2, 0);
            phoebus.express('proud');
            phoebus.anim.slowBlink();
          },
          2: async () => {
            // "Am I bigger now?" She looks across at him, then at herself, and stands as tall as she can
            pip.look(0, 0);
            pip.express('curious');
            pip.lookAtPoint(phoebus.pos.x, phoebus.pos.z, 0.1);
            await g.wait(0.5);
            pip.play('hop', { dur: 0.5 });
            await g.wait(0.7);
            pip.lookTarget = null;
            pip.look(0, 0);
          },
          3: () => {
            phoebus.look(0, 0);
            phoebus.anim.slowBlink();
            phoebus.express('content');
            pip.express('happy');
          },
        },
        outcomeHooks: {
          ahead: {
            0: async () => {
              // gone before he has finished saying it
              pip.express('happy');
              await through(pip, 'in', { speed: 5.2, to: { x: H.x, z: H.z + 4.2 } });
              pip.faceToward(H.x, H.z - 1);
            },
            2: async () => {
              phoebus.express('proud');
              await through(phoebus, 'in', { speed: 2.4 });
            },
          },
          beside: {
            0: async () => {
              // single file, nose to tail, as close as two cats can be without being one
              pip.express('worried');
              phoebus.express('content');
              await Promise.all([
                through(pip, 'in', { speed: 1.2, to: { x: H.x, z: H.z + 4.2 } }),
                (async () => {
                  await g.waitFor(() => pip.pos.z > H.z + 0.75);
                  await through(phoebus, 'in', { speed: 1.2 });
                })(),
              ]);
            },
          },
          pace: {
            0: async () => {
              // she looks for a long time; then one paw, as if testing water
              pip.express('curious');
              await pip.goTo(H.x, H.z - 0.95, { speed: 1.0, tol: 0.05, face: 0 });
              pip.look(0, -0.15);
              await g.wait(1.2);
              await pip.play('pat', { dur: 1.3 });
              pip.look(0, 0);
              pip.express('content');
            },
            2: async () => {
              phoebus.express('content');
              await through(pip, 'in', { speed: 0.8, to: { x: H.x, z: H.z + 4.2 } });
              await through(phoebus, 'in', { speed: 1.0 });
            },
          },
        },
      });
      // the ones who have not gone yet (ahead: Phoebus is through in hook 2; beside, pace: already through): make sure both are
      if (phoebus.pos.z < H.z + 0.5) await W(through(phoebus, 'in', { speed: 1.6 }));
      if (pip.pos.z < H.z + 0.5) await W(through(pip, 'in', { speed: 1.6 }));
      // both are through: the allotments' ground is theirs now, and the camera moves on with them in one authored move
      arriveIn('allot', 'allot', 3.0);
      g.portalsOpen = true;
      await W(
        Promise.all([
          phoebus.goTo(A.start.x + 0.4, A.start.z - 0.6, { speed: 1.6, tol: 0.15, face: 0 }),
          pip.goTo(A.start.x - 0.9, A.start.z - 0.7, { speed: 2.0, tol: 0.15, face: 0 }), // (facing in, her tail trails back toward the fence: not too close to it)
        ])
      );
      exitConvo();
      resumeFollow(style);
    }

    // ---- 2. the catmint ----
    if (startBeat <= 2) await catmintBeat(W);

    // ---- 3. free roam, the fork on the tin, the Dinner Song ----
    if (startBeat <= 3) await songBeat(W, startBeat);

    // ---- 4. the walk back up the garden, and the Weave ----
    if (startBeat <= 4) await weaveBeat(W, startBeat);

    // ---- 5. the pear tree ----
    if (startBeat <= 5) await treeBeat.run(W);

    // ---- 6 to 8: the end of the day ----
    if (startBeat <= 5) await evening.toEvening(W);
    if (startBeat <= 6) {
      g.save.beat(6);
      state.beat = '6 evening';
      if (!state.moments.shadow) await evening.shadowWalk(W);
      await evening.lap(W);
      await evening.humanLeaves(W);
    }
    if (startBeat <= 7) await evening.box(W);
    await evening.ending(W);
    void [settleContact, catSpheres, world, WEAVE];
  }

  // ====================================================================================================================
  // BEAT 2: the catmint. Phoebus stops dead in front of a grey-green plant and does the Kick.
  // ====================================================================================================================
  async function catmintBeat(W) {
    const C = A.catmint;
    g.save.beat(2);
    state.beat = '2 catmint';
    g.chatterOk = true;
    // Leave room on the path for his whole head when he rolls over. A
    // profile shot from the other side here goes through the greenhouse.
    const stalkAt = { x: C.x + .55, z: C.z - 2.07 };
    const kickShot = () => cam.setShot({
      pos: [C.x + .58, 2.7, C.z + .3], look: [C.x - .22, .43, C.z - 2.34],
      fit: [phoebus, pip], rate: 3,
    });
    g.fx.stalkLay(stalkAt.x, stalkAt.z, 0.5);
    setBeat('2 catmint', story.hints.catmint, { x: C.x, z: C.z - 1.5 }, 'The catmint');
    await W(g.waitFor(() => g.mode === 'play' && near(phoebus, C.x, C.z - 0.4) < 2.3 &&
      !g.input.order?.hotspot && !g.verbs.isOpen && !ui.book.isOpen && !g.stage.busy && !g.moments.busy));
    const KICK_AT = { x: C.x - .15, z: C.z - 2.45 };
    // One echo per tap, using the short Kick so Pip's first accidental
    // kick to the chin is still a surprise on a return to the herb bed.
    async function imitate(together = false) {
      const gaps = state.kickGaps ?? [380, 360];
      const copy = cat => copyKick(g, cat, gaps, i => {
        if (cat === pip) snd.sfx('kick', { volume: i ? .58 : .46, pitch: 1.25 });
      });
      // She gets the rhythm right, but comes in a whisker late.
      if (together) {
        const lead = copy(phoebus);
        await g.wait(.16);
        await Promise.all([lead, copy(pip)]);
      } else await copy(pip);
    }
    const style = await converse(W, 'catmint', {
      sync: true,
      camDir: { x: 0.9, z: 0.7 },
      pre: async () => {
        g.chatterOk = false;
        snd.music.flag('pipFollowing', true);
        await Promise.all([
          phoebus.goTo(KICK_AT.x, KICK_AT.z, { speed: 2.4, tol: 0.1, face: 0 }),
          pip.goTo(KICK_AT.x - 1.25, KICK_AT.z - 0.9, { speed: 3.2, tol: 0.15, face: 0.6 }),
        ]);
        pip.express('curious');
      },
      introHooks: {
        0: async () => {
          // he stops dead
          phoebus.faceToward(C.x, C.z);
          phoebus.express('stunned');
          phoebus.look(0, 0.1);
          await g.wait(0.9);
        },
        1: () => {
          pip.faceToward(C.x, C.z);
          pip.express('worried');
        },
        2: async () => {
          // a calm and adult sniff
          phoebus.express('content');
          phoebus.look(0, 0);
          await g.wait(0.4);
          phoebus.anim.dive = 0.9;
          await g.wait(1.6);
          phoebus.anim.dive = 0;
        },
        kick: async () => {
          // a pause; he seizes the stalk, rolls onto his back holding it with both front paws, and the back legs go
          phoebus.express('stunned');
          phoebus.anim.cross = 1;
          await g.wait(0.7);
          phoebus.anim.cross = 0;
          phoebus.faceToward(stalkAt.x, stalkAt.z);
          await phoebus.goTo(stalkAt.x - 0.3, stalkAt.z - 0.35, { speed: 1.4, tol: 0.1 });
          phoebus.faceToward(stalkAt.x, stalkAt.z);
          phoebus.anim.dive = 1;
          await g.wait(0.55);
          phoebus.anim.dive = 0;
          pip.express('startled');
          pip.lookAtPoint(phoebus.pos.x, phoebus.pos.z, 0.1);
          g.habits.learnKick(await g.toys.kick({ hold: g.fx.stalk, shot: kickShot }));
          cam.clearShot();
          await g.fx.stalkFling(phoebus.pos.x + 1.4, phoebus.pos.z - 1.6, { height: 1, dur: .65 });
        },
        4: () => {
          // 'Are you all right?': he shakes his head, and is quite himself
          phoebus.express('proud');
          phoebus.anim.cross = 0;
          pip.look(0, 0);
          pip.express('worried');
          phoebus.play('shake', { dur: 1.0 });
        },
        5: async () => {
          phoebus.anim.slowBlink();
          phoebus.look(0.4, 0);
          await g.wait(0.6);
        },
        6: () => {
          phoebus.look(0, 0);
          pip.express('happy');
          pip.play('hop', { dur: 0.5 });
          pip.faceToward(g.fx.stalk.position.x, g.fx.stalk.position.z);
        },
      },
      outcomeHooks: {
        pace: {
          0: async () => {
            // she smells it; nothing; she smells it again; her eyes go very round
            pip.mode = 'stand';
            await pip.goTo(C.x - 1.6, C.z - 1.45, { speed: 1.6, tol: 0.1 });
            pip.faceToward(C.x - 0.3, C.z);
            pip.anim.dive = 1;
            await g.wait(1.5);
            pip.anim.dive = 0;
            pip.express('neutral');
            await g.wait(0.6);
            pip.anim.dive = 1;
            await g.wait(1.5);
            pip.anim.dive = 0;
            pip.express('stunned');
            pip.anim.pupilBoost = 1;
            await g.wait(0.7);
          },
          1: async () => {
            pip.express('startled');
            snd.sfx('pipSqueak');
            g.fx.burst(pip.pos.x, 0.6, pip.pos.z, 10, { speed: 2, size: 0.055 });
            pip.play('hop', { dur: 0.5 });
            await g.wait(0.5);
            await imitate();
            pip.express('happy');
          },
        },
        beside: {
          0: async () => {
            // one stalk between them, kicked from both ends
            const mid = KICK_AT;
            phoebus.faceToward(mid.x + 1.0, mid.z);
            g.fx.stalkLay(mid.x + 0.5, mid.z, 1.57);
            await Promise.all([
              phoebus.goTo(mid.x - .44, mid.z, { speed: 2, tol: .07, face: Math.PI / 2 }),
              pip.goTo(mid.x + 1.55, mid.z, { speed: 3.4, tol: .07, face: -Math.PI / 2 }),
            ]);
            phoebus.express('stunned');
            pip.express('stunned');
            g.fx.holdInPaws(g.fx.stalk, [phoebus, pip]);
            await imitate(true);
            g.fx.holdInPaws(null);
            g.fx.stalkLay(mid.x + .5, mid.z, 1.57);
            g.fx.burst(g.fx.stalk.position.x, 0.4, g.fx.stalk.position.z, 14, { speed: 1.6, size: 0.05 });
            phoebus.express('proud');
            pip.express('happy');
          },
        },
        ahead: {
          0: async () => {
            // she kicks the stalk clean over the cabbages
            pip.mode = 'stand';
            await pip.goTo(g.fx.stalk.position.x - 0.5, g.fx.stalk.position.z, { speed: 3.2, tol: 0.1 });
            pip.faceToward(g.fx.stalk.position.x + 1, g.fx.stalk.position.z - 4);
            g.fx.stalkLay(g.fx.stalk.position.x, g.fx.stalk.position.z, 0.2);
            pip.express('proud');
            g.fx.holdInPaws(g.fx.stalk, [pip]);
            await imitate();
            g.fx.holdInPaws(null);
            await pip.play('leap', { dur: 0.6 });
            snd.sfx('kick', { volume: 0.8 });
            g.fx.stalkFling(-0.8, 15.5, { height: 4.2, dur: 1.8, spin: 11 });
            await g.wait(1.0);
          },
          1: async () => {
            // then she kicks a cabbage
            const row = { x: -0.8, z: 19.9 };
            await pip.goTo(row.x + 0.1, row.z + 0.35, { speed: 5, tol: 0.12 });
            pip.faceToward(row.x, row.z - 1);
            await pip.play('pounce', { dur: 0.9 });
            snd.sfx('thud', { volume: 0.7 });
            snd.sfx('squeak', { volume: 0.5, pitch: 1.5 });
            await g.wait(0.4);
            await pip.goTo(KICK_AT.x - 1.25, KICK_AT.z - 0.9, { speed: 5, tol: 0.15 });
            pip.faceToward(phoebus.pos.x, phoebus.pos.z);
          },
          2: () => {
            phoebus.look(0.5, 0);
            phoebus.express('worried');
            phoebus.anim.slowBlink();
          },
        },
      },
      afterHooks: {
        0: () => {
          g.learnArt('kick');
        },
      },
    });
    phoebus.anim.release();
    phoebus.anim.cross = 0;
    phoebus.anim.dive = 0;
    pip.anim.dive = 0;
    pip.anim.release();
    // The heap is off the main path. Give them a look across to it while they're
    // still together, so Pip can finish his sentence in Winter on every route.
    const heap = A.compost;
    await playLines(W, story.warmHeap, {
      0: () => {
        pip.faceToward(heap.x, heap.z);
        phoebus.faceToward(heap.x, heap.z);
        pip.express('curious');
        cam.insert = true;
        g.allot.steam.puff?.();
        cam.setShot({ pos: [heap.x + 2.4, 1.65, heap.z - 2.7], look: [heap.x, 0.85, heap.z], snap: true });
      },
      2: () => {
        cam.insert = false;
        cam.clearShot();
        cam.converse({ dir: { x: -0.75, z: 0.9 } });
        cam.snap();
        pip.faceToward(phoebus.pos.x, phoebus.pos.z);
      },
      3: () => {
        phoebus.faceToward(pip.pos.x, pip.pos.z);
        phoebus.express('content');
      },
    }, true);
    state.flags.sawHeap = true;
    dlg.hide();
    // the stalk stays on the ground: something to Kick, later
    if (!g.fx.stalk.visible || Math.hypot(g.fx.stalk.position.x - C.x, g.fx.stalk.position.z - C.z) > 6) g.fx.stalkLay(C.x + 0.9, C.z - 1.3, 0.4);
    exitConvo();
    resumeFollow(style);
    state.flags.catmintDone = true;
  }

  // ====================================================================================================================
  // BEAT 3: free roam. The distant fork is an invitation, never a deadline.
  // ====================================================================================================================
  const SONG_SPOT = { x: 1.8, z: 21.2 };
  async function songBeat(W, startBeat) {
    g.save.beat(3);
    state.beat = '3 roam';
    g.chatterOk = true;
    setBeat('3 roam', story.hints.roam);
    if (startBeat === 3) {
      g.fx.stalkLay(A.catmint.x + 0.9, A.catmint.z - 1.3, 0.4);
    }
    // No goal over the cabbages while he is looking for something to kick.
    // Neither the fork nor the lesson can take a tap from another scene.
    const exploring = () => g.area === 'allot' && g.mode === 'play' && !g.stage.busy &&
      !g.moments.busy && !dlg.visible && !ui.book.isOpen && !g.verbs.isOpen && !g.pet?.active;
    let roam = 0;
    let last = g.time;
    await W(
      g.waitFor(() => {
        const dt = g.time - last;
        last = g.time;
        if (!exploring()) return false;
        roam += dt;
        return !!state.flags.kickTried || roam >= 8;
      })
    );
    // the fork, on the tin: a long way off
    g.chatterOk = false;
    snd.sfx('fork', { volume: 0.45, pan: -0.5 });
    setBeat('3 song', story.hints.song, SONG_SPOT, 'Teach her here');
    phoebus.look(-0.6, 0.15);
    phoebus.anim.listen = 1;
    pip.anim.listen = 1;
    await W(g.wait(1.0));
    phoebus.look(0, 0);
    phoebus.anim.listen = 0;
    pip.anim.listen = 0;
    await W(g.waitFor(() => exploring() && !g.input.order && near(phoebus, SONG_SPOT.x, SONG_SPOT.z) < 1.6));
    const SP = SONG_SPOT; // (the open crossing of the two paths: room for the wind-up, nothing for the tail to catch on)
    let breath = .45, wobble = false, lean = 0;
    const scatterBirds = () => {
      for (const b of g.birds.birds) if (b.state !== 'dead') b.scare && b.scare(phoebus);
    };
    const style = await converse(W, 'song', {
      sync: true,
      camDir: { x: 1, z: -0.6 },
      pre: async () => {
        g.chatterOk = false;
        ui.hideHint();
        await Promise.all([phoebus.goTo(SP.x, SP.z, { speed: 2.8, tol: 0.1, face: Math.PI - 0.5 }), pip.goTo(SP.x - 1.15, SP.z + 0.6, { speed: 3.6, tol: 0.15, face: 0.4 })]);
        phoebus.face(Math.PI - 0.55);
      },
      introHooks: {
        0: async () => {
          // up at the house: a fork, tapped on a tin. Both pairs of ears turn toward it.
          snd.sfx('fork', { volume: 0.5, pan: -0.5 });
          phoebus.lookAtPoint(-3, -30, 0.2);
          pip.lookAtPoint(-3, -30, 0.2);
          phoebus.anim.listen = 1;
          pip.anim.listen = 1;
          await g.wait(1.6);
          phoebus.lookTarget = null;
          pip.lookTarget = null;
          phoebus.look(0, 0);
          pip.look(0, 0);
          phoebus.anim.listen = 0;
          pip.anim.listen = 0;
        },
        1: () => {
          phoebus.faceToward(pip.pos.x, pip.pos.z);
          phoebus.express('proud');
        },
        2: () => {
          pip.faceToward(phoebus.pos.x, phoebus.pos.z);
          pip.express('curious');
        },
        3: () => {
          // 'listen carefully': he clears his throat, so to speak
          phoebus.face(Math.PI - 0.55);
          phoebus.anim.slowBlink();
        },
        song: async () => {
          // Watch his chest, then his mouth. Save the way the player did
          // it for Pip's first attempt. An unattended demo casts no vote.
          pip.lookAtPoint(phoebus.pos.x, phoebus.pos.z, .08);
          pip.express('curious');
          const r = await g.toys.song({
            autoFull: true,
            onBreath(u, tilt) {
              pip.lookAtPoint(phoebus.pos.x, phoebus.pos.z, .08 - .34 * u);
              pip.anim.listen = .75 * u;
              pip.anim.headLean = .18 * u - .24 * tilt;
              if (Math.abs(tilt) > Math.abs(lean)) lean = tilt;
            },
            onSing(held, moved, pressed) {
              wobble = moved;
              if (pressed) {
                breath = clamp(held / 2.2, 0, 1);
                g.habits.learn('song', moved ? 'ahead' : held < 1 ? 'pace' : 'beside');
              }
              pip.anim.listen = pip.anim.headLean = 0;
              pip.anim.tailFlick = .7;
              pip.express(pressed && held < 1 ? 'curious' : 'startled');
              if (!pressed || held >= 1) g.wait(pressed ? .26 : .75).then(scatterBirds);
            },
          });
          cam.clearShot();
          // Keep the neighbour's answer and the joke about the wobble.
          // The player has just performed the first line themselves.
          await playLines(W, r.lines.slice(1), {}, true);
          phoebus.anim.slowBlink();
        },
        5: () => {
          pip.lookTarget = null;
          pip.look(0, 0);
          pip.express('worried');
        },
        6: () => {
          phoebus.express('proud');
          g.learnArt('song');
        },
        7: async () => {
          pip.faceToward(phoebus.pos.x, phoebus.pos.z);
          phoebus.lookAtPoint(pip.pos.x, pip.pos.z, .18);
          pip.express('proud');
          pip.anim.headLean = wobble ? lean * .26 : 0;
          pip.anim.excite = .35 + .55 * breath;
          pip.look(0, -.10 - .32 * breath);
          await g.wait(.16 + .66 * breath);
          // The bigger the wind-up, the more absurd the same tiny answer.
          pip.look();
          pip.anim.excite = pip.anim.headLean = 0;
          if (wobble) pip.anim.wobble = .8;
          const sq = pip.play('squeak', { dur: .85 });
          snd.sfx('pipSqueak');
          g.stage.puffAt(pip, .18, { listener: phoebus }, .23);
          await sq;
          pip.anim.wobble = 0;
          pip.express('stunned');
          await g.wait(.26);
          phoebus.express('content');
          phoebus.anim.slowBlink();
          phoebus.look();
        },
      },
      outcomeHooks: {
        beside: {
          0: async () => {
            // they sing it together: hers is a squeak inside his howl
            phoebus.look(0, 0);
            const a = phoebus.play('song', { dur: 2.9 });
            const b = pip.play('song', { variant: 'pip', dur: 3.3 });
            snd.sfx('dinnerSong');
            snd.sfx('dinnerSongPip', { volume: 0.8 });
            for (const t0 of [.85, 1.5, 2.2]) {
              g.stage.puffAt(phoebus, .5, null, t0);
              g.stage.puffAt(pip, .26, null, t0);
            }
            g.wait(1.0).then(scatterBirds);
            await Promise.all([a, b]);
            pip.express('happy');
          },
        },
        ahead: {
          0: async () => {
            // the biggest breath of her life; not loud, but extremely long
            pip.express('proud');
            await pip.play('squeak', { dur: 1.0 });
            const sg = pip.play('song', { variant: 'long', dur: 5.4 });
            snd.sfx('dinnerSongPip', { volume: 0.8 });
            for (const t0 of [.9, 2.1]) g.stage.puffAt(pip, .26, null, t0);
            g.wait(2.2).then(() => {
              snd.sfx('dinnerSongPip', { volume: .7, pitch: .96 });
              for (const t0 of [1.2, 2.4]) g.stage.puffAt(pip, .26, null, t0);
            });
            await sg;
            pip.express('happy');
          },
          1: () => {
            phoebus.express('stunned');
            phoebus.look(0.4, 0);
          },
        },
        pace: {
          0: () => {
            pip.express('content');
            pip.anim.slowBlink();
          },
          1: () => phoebus.anim.slowBlink(),
        },
      },
      afterHooks: {
        1: () => {
          // the Fourth Art
          phoebus.express('proud');
        },
        3: () => {
          pip.express('curious');
          g.learnArt('weave');
        },
      },
    });
    pip.anim.release();
    phoebus.anim.release();
    g.chatterOk = false;
    // they go home: through the hole, with the camera turning (an authored move: the player has no control) to look up the garden at the house
    await W(
      (async () => {
        enterConvo(null);
        dlg.hide();
        cam.release();
        const hole = H;
        await Promise.all([
          phoebus.goTo(hole.x + 0.0, A.landing.z + 1.1, { speed: 2.6, tol: 0.2 }),
          pip.goTo(hole.x - 0.9, A.landing.z + 2.0, { speed: 3.4, tol: 0.25 }),
        ]);
        await through(phoebus, 'out', { speed: 1.6, to: { x: hole.x, z: hole.z - 4.2 } });
        await through(pip, 'out', { speed: 1.6 });
        g.setArea('garden');
        cam.setStage('houseWalk', 3.2);
        await Promise.all([phoebus.goTo(H.x + 0.5, H.z - 2.3, { speed: 2.2, tol: 0.2, face: Math.PI }), pip.goTo(H.x - 0.7, H.z - 2.9, { speed: 3, tol: 0.2, face: Math.PI })]);
      })()
    );
    exitConvo();
    resumeFollow(style);
  }

  // ====================================================================================================================
  // BEAT 4: the walk back up the garden to the back door, and the Weave.
  // ====================================================================================================================
  async function weaveBeat(W, startBeat) {
    g.save.beat(4);
    state.beat = '4 weave';
    g.chatterOk = true;
    setBeat('4 weave', story.hints.weave, { x: -1.0, z: -0.3 }, 'The back door');
    await W(g.waitFor(() => g.mode === 'play' && phoebus.pos.z < 0.2 && !g.stage.busy &&
      !g.verbs.isOpen && !g.pet?.active && !g.ui.book.isOpen && !g.input.order?.hotspot));
    g.chatterOk = false;
    // the legs come out
    g.setMode('convo');
    g.input.clear();
    ui.hideHint();
    goal.set(null);
    pipAI.enabled = false;
    phoebus.cancelTask();
    const wv = runWeave(g, W);
    const emerge = wv.emerge();
    g.ui.dialogue.tailAt = () => {
      const v = new THREE.Vector3(g.human.pos.x, 1.2, g.human.pos.z).project(g.camera);
      return (v.x * 0.5 + 0.5) * window.innerWidth;
    };
    cam.glance = { x: 0, z: -9 };
    phoebus.faceToward(0, -9);
    await playLines(
      W,
      story.weave.start,
      {
        0: () => {
          g.human.hall(true);
          snd.sfx('doorCreak', { volume: 0.6 });
        },
        1: () => {
          phoebus.express('proud');
          phoebus.anim.slowBlink();
        },
      },
      true
    );
    dlg.hide();
    dlg.tailAt = null;
    cam.glance = null;
    await W(emerge);
    // Get their attention at their feet, just as Pip will in Autumn.
    pip.mode = 'stand';
    // they come up the lawn to just short of the legs, Phoebus in front, Pip off to one side to watch
    await W(
      Promise.all([
        phoebus.goTo(WEAVE.W.x - 0.5, WEAVE.W.z + 2.7, { speed: 3.2, tol: 0.25 }),
        pip.goTo(WEAVE.W.x - 2.7, WEAVE.W.z + 2.2, { speed: 3.6, tol: 0.25 }),
      ])
    );
    phoebus.faceToward(g.human.pos.x, g.human.pos.z);
    pip.faceToward(g.human.pos.x, g.human.pos.z);
    pip.express('curious');
    g.setMode('weave');
    ui.setHint(story.hints.feet);
    g.weaveStarted = g.time;
    await W(wv.play());
    ui.hideHint();
    await W(weaveArrive(W, wv));
    wv.end();
  }

  /** the pay-off: two bowls, eating, and a long look at Pip's bowl */
  async function weaveArrive(W, wv) {
    const Hm = g.human;
    const B = WEAVE.B;
    g.setMode('convo');
    g.input.clear();
    ui.hideHint();
    pipAI.enabled = false;
    cam.glance = null;
    // the picture: the legs at the left, two bowls in front of two cats that face the camera (so the long look sideways is a profile of a face)
    const zb = B.z + 0.55; // the bowls
    const zc = zb - 0.95; // the cats
    const x1 = B.x + 0.9;
    const x2 = B.x + 1.75;
    const bowl = (i) => ({ x: i ? x2 : x1, z: zb });
    cam.glanceFn = (out) => {
      out.x = phoebus.pos.x + (B.x + 1.1 - phoebus.pos.x) * 2.2;
      out.z = phoebus.pos.z + (B.z - 0.1 - phoebus.pos.z) * 2.2;
    };
    g.ui.dialogue.tailAt = () => {
      const v = new THREE.Vector3(Hm.pos.x, 1.2, Hm.pos.z).project(g.camera);
      return (v.x * 0.5 + 0.5) * window.innerWidth;
    };
    const eat = async (cat, secs) => {
      cat.anim.dive = 1;
      for (let t = 0; t < secs; t += 3) {
        const e = cat.play('eat', { dur: 3.0 });
        snd.sfx('eat', { volume: cat === pip ? 0.45 : 0.7, pitch: cat === pip ? 1.25 : 1 });
        await g.wait(1.5);
        snd.sfx('eat', { volume: cat === pip ? 0.45 : 0.7, pitch: cat === pip ? 1.25 : 1 });
        await e;
      }
    };
    await playLines(
      W,
      story.weave.arrive,
      {
        0: async () => {
          // 'There. Happy?': the legs stop, turn to the cats; a hand comes down with a bowl
          Hm.holdTin(false);
          Hm.faceTarget = 1.0;
          phoebus.goTo(x1 - 0.1, zc - 0.2, { speed: 2, tol: 0.15 });
          await g.wait(0.5);
          await Hm.putDownBowl(0, bowl(0).x, bowl(0).z);
        },
        1: async () => {
          // 'I am never happy. I am fed.': he is already at his bowl
          await phoebus.goTo(x1, zc, { speed: 2.4, tol: 0.06, face: 0 });
          phoebus.express('content');
          eat(phoebus, 6);
          pip.goTo(x2 + 0.9, zc - 0.6, { speed: 3, tol: 0.2 });
        },
        2: async () => {
          // a second, smaller bowl is put down next to his
          await Hm.putDownBowl(1, bowl(1).x, bowl(1).z);
        },
        3: async () => {
          await pip.goTo(x2, zc + 0.05, { speed: 2.4, tol: 0.06, face: 0 });
          pip.express('curious');
        },
        5: () => {
          pip.express('happy');
        },
        6: async () => {
          // she starts: little crunches at her end
          pip.anim.dive = 1;
          pip.play('eat', { dur: 3.0 });
          snd.sfx('eat', { volume: 0.45, pitch: 1.25 });
        },
        7: async () => {
          // he finishes his, licks round, looks at hers for a long time, and stays where he is
          const b0 = Hm.bowls[0].userData.food;
          phoebus.anim.release();
          for (let k = 0; k < 6; k++) {
            b0.scale.setScalar(Math.max(0.01, 1 - k * 0.18));
            await g.wait(0.2);
          }
          b0.visible = false;
          phoebus.anim.dive = 0;
          phoebus.express('content');
          await phoebus.play('lickHead', { dur: 1.6 });
          phoebus.lookAtPoint(bowl(1).x, bowl(1).z, -0.05);
          phoebus.express('longing');
          await g.wait(3.0);
          pip.anim.dive = 0;
        },
        8: () => {
          phoebus.anim.slowBlink();
        },
      },
      true
    );
    dlg.hide();
    dlg.tailAt = null;
    // the legs go back indoors; the bowls stay
    cam.glanceFn = null;
    Hm.holdTin(false);
    Hm.walkTo(0.1, -11.7, { speed: 1.1, tol: 0.2 }).then(() => {
      g.human.hall(false);
      g.wait(1.2).then(() => g.human.show(false));
    });
    phoebus.lookTarget = null;
    phoebus.look(0, 0);
    phoebus.mode = 'stand';
    pip.mode = 'stand';
    pip.anim.dive = 0;
    phoebus.anim.dive = 0;
    phoebus.express('proud');
    pip.express('happy');
    g.setMode('play');
    cam.release();
    resumeFollow(leadingStyle());
  }

  /** abandon whatever this run is doing (another chapter, or a restart through a new chapter object, takes over) */
  return { start: run, stop: () => { runId++; } };
}
