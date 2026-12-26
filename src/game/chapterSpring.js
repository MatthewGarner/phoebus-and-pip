import { learning } from '../story/learning.js';
import * as story from '../story/spring.js';
import { state, recordChoice, leadingStyle } from './state.js';
import { LAYOUT as L } from '../world/layout.js';
import { catSpheres, settleContact } from './volumes.js';
import { BEAT_STAGE } from './camera.js';
import { tallyText } from './register.js';
import { snd } from './sound.js';
import { nextBuilt } from '../chapters/index.js';
import * as tender from '../story/tender.js';

const ROUTE = { ahead: 'dash', beside: 'together', pace: 'around' };
const ROUTE_HINT = {
  dash: 'Run across while the sprinkler looks away',
  together: 'Walk across with Pip on your dry side',
  around: 'Take the long way round by the daffodils',
  hose: 'The sprinkler has stopped. Cross the lawn',
};
const FOLLOW_FACE = { beside: 'content', ahead: 'happy', pace: 'neutral' };
const hold = () => new Promise(() => {});

/**
 * Beat numbering (skipToBeat): 0 title+opening, 1 cat flap, 2 water butt, 3 sprinkler,
 * 4 bath, 5 sunbeam, 6 ending (then the end card).
 *
 * The chapter is an ordered script: walk-to, say, choose. Every await goes through W() so a restart
 * (debug skip, Play again) silently abandons the old run.
 */
export function createChapter(g) {
  let runId = 0;
  const { phoebus, pip, ui, cam, world, goal, sprinkler, pipAI } = g;
  const dlg = ui.dialogue;
  let pending = [];

  // ---------- helpers ----------
  function setBeat(name, hint, goalPos, label) {
    state.beat = name;
    if (/^5/.test(name)) state.flags.sunbeamReached = true;
    g.goalLabel = label || 'Go here';
    cam.setStage(BEAT_STAGE[name] || BEAT_STAGE.default);
    ui.setHint(hint);
    goal.set(goalPos ? goalPos.x : null, goalPos ? goalPos.z : 0);
  }

  const near = (a, x, z) => Math.hypot(a.pos.x - x, a.pos.z - z);

  /** +1 if b is on a's local +x side (the cat's left), else -1 */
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

  /** slide Phoebus along his heading until his muzzle just reaches the top of Pip's head at the bottom of the nod */
  function solveWash() {
    const a = phoebus.anim;
    const saved = a.action; // an earlier action (e.g. the groom) keeps running afterwards
    const sp1 = [];
    const sp2 = [];
    a.action = { name: 'lickHead', t: 0.982, dur: 3.4, variant: null, leg: 1, resolve() {} };
    for (let i = 0; i < 8; i++) {
      phoebus.root.position.set(phoebus.pos.x, phoebus.root.position.y, phoebus.pos.z);
      a.update(0.0001, 0);
      a.action.t = 0.982;
      phoebus.root.updateMatrixWorld(true);
      pip.root.updateMatrixWorld(true);
      catSpheres(phoebus, sp1);
      catSpheres(pip, sp2);
      const h1 = sp1.find((s) => s.kind === 'muzzle');
      const h2 = sp2.find((s) => s.kind === 'head');
      const dx = h2.x - h1.x;
      const dz = h2.z - h1.z;
      const hd = Math.hypot(dx, dz) || 1;
      const gap = Math.hypot(dx, h2.y - h1.y, dz) - h1.r - h2.r;
      if (Math.abs(gap) < 0.002) break;
      phoebus.pos.x += (dx / hd) * gap;
      phoebus.pos.z += (dz / hd) * gap;
    }
    a.action = saved;
  }

  // ---------- the verb scenes: tap a thing, choose Look / Sit / Knock / Meow, he walks over and does it ----------
  g.input.onHotspot = (h, verb) => {
    const v = verb || 'look';
    g.examineLog[h.id] = (g.examineLog[h.id] || 0) + 1;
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

  async function playLines(W, lines, hooks = {}, answersFollow = false) {
    for (let i = 0; i < lines.length; i++) {
      if (hooks[i]) pending.push(Promise.resolve(hooks[i]()));
      await W(dlg.show(lines[i], answersFollow && i === lines.length - 1));
      if (lines[i].visual) await settle(W);
    }
  }

  /** a tender scene's `say` and `wait` inside this chapter's script (see tenderScenes.js) */
  const sayer = (W, lines) => (i, fn) => W(Promise.all([dlg.show(lines[i]), fn ? Promise.resolve().then(fn) : null]));
  const waiter = (W) => (s) => W(g.wait(s));
  const TS = () => g.tenderScenes;
  const T = () => g.tender;

  async function settle(W) {
    const p = pending;
    pending = [];
    await W(Promise.all(p));
  }

  /** Pip comes down off the trough rim: she shuffles back from the wall still reared up, then drops (her head never dips into it) */
  function leaveRim() {
    if (pip.mode !== 'rim') return Promise.resolve();
    const x0 = pip.pos.x;
    return new Promise((res) => {
      g.tween((u) => {
        pip.pos.x = x0 - 0.55 * u;
        if (u >= .34) pip.mode = 'stand'; // the chin has cleared the wall
        if (u >= 1) {
          g.wait(.46).then(res);
        }
      }, 0.8);
    });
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

  /** Full conversation: intro, three-way choice, outcome. Returns the chosen style. */
  async function converse(W, key, { camDir, pre, introHooks, outcomeHooks, beforeChoice, onChoice, noFace } = {}) {
    const conv = story.conversations[key];
    enterConvo(camDir);
    if (pre) await W(pre());
    if (!noFace) phoebus.faceToward(pip.pos.x, pip.pos.z);
    await playLines(W, conv.intro, introHooks, !beforeChoice);
    if (beforeChoice) {
      await settle(W);
      await W(beforeChoice());
    }
    const idx = await W(dlg.choose(conv.options));
    const opt = conv.options[idx];
    if (onChoice) onChoice();
    recordChoice(key, opt.style);
    await playLines(W, opt.outcome, outcomeHooks && outcomeHooks[opt.style]);
    dlg.hide();
    await settle(W);
    return opt.style;
  }

  // ---------- scenario set-up (also used for a clean restart) ----------
  function placeFor(n) {
    const S = L.start;
    g.tender.reset();
    g.purrScripted = false;
    sprinkler.stop();
    sprinkler.level = 0;
    sprinkler.time = 0;
    world.trough.showFace('pip', false);
    world.trough.showFace('phoebus', false);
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
    }
    phoebus.express('proud');
    pip.express('worried');
    for (const a of [phoebus, pip]) {
      a.anim.reset();
      a._tailCurl = 0;
      a._wrapSign = 1;
      a._swayQ = 1;
      a.fwd = 0;
      a.pathPts = null;
    }
    phoebus.heading = 0;
    if (n <= 1) {
      phoebus.setPos(S.x, S.z, -0.5);
      phoebus.look(.15, .12);
      pip.setPos(L.flap.x, L.flap.z + .06, 0);
      pip.look(.22, -.31);
      world.flap.angle = 2.78;
      return;
    }
    if (n >= 6) {
      // the ending: where the sunbeam leaves them, side by side on the warm flagstone, facing out over the garden
      const F = L.flagstone;
      const fh = Math.PI - 0.3;
      phoebus.setPos(F.x, F.z + 0.1, fh);
      phoebus.heading = phoebus.faceTarget = fh;
      const sp = g.tender.besideSpot(1, 0.03);
      pip.setPos(sp.x, sp.z, fh);
      pip.heading = pip.faceTarget = fh;
      phoebus.mode = 'sit';
      pip.mode = 'sit';
      pip.express('content');
      phoebus.express('content');
      if (!state.route) state.route = 'together';
      return;
    }
    const spots = { 2: [1.0, -9.2], 3: [0.4, -4.2], 4: [-1.0, 5.2], 5: [-1.4, 8.2] };
    const [x, z] = spots[Math.min(6, n)];
    phoebus.setPos(x, z, 0);
    pip.setPos(x - 0.8, z - 0.9, 0);
    if (n >= 3 && !state.route) state.route = 'together';
  }

  // ---------- the chapter ----------
  async function run(startBeat = 0, { title = false, resume = false } = {}) {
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
    g.setMode('convo');
    placeFor(startBeat);
    ui.hideHint();
    goal.set(null);
    pipAI.enabled = false;
    cam.release();
    cam.xf = null;
    cam.setStage(startBeat <= 1 ? BEAT_STAGE.title : BEAT_STAGE.default);
    cam.snap();
    if (resume) g.moments.restoreWorld();

    snd.music.flag('pipFollowing', startBeat >= 2);
    if (startBeat > 0 || !title) {
      snd.music.play('spring');
      snd.amb('springMorning');
    }
    // ---- 0. title, then the opening ----
    if (startBeat === 0) {
      // Stay at cat height until the tail chase needs room. The follow camera
      // then takes over for free play, with both cats still facing the garden.
      cam.setShot({ pos: [.13, .96, -8.57], look: [.62, .77, -10.85], fit: true, snap: true });
      state.beat = 'title';
      if (title) {
        ui.fade(0, 1200);
        const choice = await W(ui.showTitle({ save: g.save.summary(), chapters: g.unlockedChapters() }));
        if (choice === 'continue') {
          // Continue: the saved tally, Register, moments and carried effects go in, and the beat starts again from its top
          const sv = g.save.summary();
          if (sv.chapter !== 'spring') {
            // the saved game is in a later chapter: that chapter's own script takes over
            g.continueSaved();
            return;
          }
          g.save.apply();
          g.ui.refreshBook();
          return run(sv.beat, { title: false, resume: true });
        }
        if (choice === 'new') {
          g.save.clear();
          state.register = {};
          ui.refreshBook();
        }
        else if (choice && choice.chapter) {
          if (choice.chapter !== 'spring') {
            g.startChapter(choice.chapter); // (picked from the chapter list: that chapter's own script runs, with the saved tally)
            return;
          }
          g.startChapter('spring');
          return;
        }
      } else ui.fade(0, 1400);
      state.beat = 'opening';
      snd.music.play('spring', { fade: 2 });
      snd.amb('springMorning');
      await W(g.wait(0.25));
      await playLines(W, story.opening, {
        2: () => {
          phoebus.anim.tailFlick = .72;
          pip.lookAtPoint(phoebus.pos.x, phoebus.pos.z - .4, .12);
        },
        3: async () => {
          // He notices his own tail. He attacks it. He loses.
          cam.setShot({ pos: [.36, 1.46, -7.67], look: [.79, .31, -10.86], fit: true, rate: 3.5 });
          pip.express('curious');
          pip.lookAtPoint(phoebus.pos.x, phoebus.pos.z + .2, -.21);
          phoebus.look(1.16, .32);
          await g.wait(.27);
          phoebus.look();
          const spin = phoebus.play('tailChase', { dur: 3.7 });
          await g.wait(2.85);
          phoebus.mode = 'sit';
          await spin;
          pip.look(.22, -.31);
          phoebus.express('proud');
          pip.express('worried');
          await g.wait(.39);
        },
      });
      dlg.hide();
      await settle(W);
      exitConvo();
    } else {
      g.setMode('play');
      ui.fade(0, 600);
    }

    // ---- 1. cat flap ----
    if (startBeat <= 1) {
      g.save.beat(1);
      setBeat('1 catflap', 'Tap Pip at the cat flap', { x: 0.1, z: -10.95 }, 'Pip');
      await W(g.waitFor(() => g.mode === 'play' && near(phoebus, 0.1, -11.0) < 1.0));
      const style = await converse(W, 'catflap', {
        camDir: { x: -1, z: 0.92 },
        pre: () => {
          cam.setShot({ pos: [-1.28, .91, -9.5], look: [.33, .24, -11.39], fit: true, rate: 4 });
          pip.look(.24, -.31);
          phoebus.look(.34, .49);
          return phoebus.goTo(.85, -10.95, { face: Math.PI - .6, tol: .1 });
        },
        introHooks: { 0: () => pip.express('curious'), 2: () => pip.express('worried') },
        onChoice: () => {
          // Once she emerges she can run in either direction.
          pip.look(0, 0);
          phoebus.look(0, 0);
          cam.clearShot();
        },
        outcomeHooks: {
          beside: {
            0: async () => {
              pip.express('content');
              await pip.goTo(0, -11.4, { ghost: true, speed: 1.6, tol: 0.1 });
              const spot = contactSpot(phoebus, pip, 1, 0.006);
              await pip.goTo(spot.x, spot.z, { speed: 1.8, tol: 0.05, face: phoebus.heading });
              press(true);
            },
          },
          ahead: {
            0: () => pip.express('happy'),
            2: async () => {
              await pip.goTo(0, -11.4, { ghost: true, speed: 5, arrive: 99, tol: 0.2 });
              await pip.goTo(-1.0, -11.0, { speed: 6.5, arrive: 99, tol: 0.3 });
              await pip.goTo(-0.6, -8.9, { speed: 7.5, arrive: 99, tol: 0.35 });
              pip.express('startled');
              await pip.play('tumble');
              pip.express('happy');
              pip.faceToward(phoebus.pos.x, phoebus.pos.z);
            },
          },
          pace: {
            0: async () => {
              pip.express('curious');
              await pip.goTo(0, -11.4, { ghost: true, speed: 0.8, tol: 0.1 });
              const spot = contactSpot(phoebus, pip, 1, 0.3);
              await pip.goTo(spot.x, spot.z, { speed: 0.9, tol: 0.06, face: phoebus.heading });
              pip.mode = 'sit';
            },
            2: () => {
              phoebus.mode = 'sit';
              phoebus.express('content');
              phoebus.anim.slowBlink();
            },
            3: () => {
              pip.mode = 'stand';
              phoebus.mode = 'stand';
              pip.express('happy');
            },
          },
        },
      });
      // one smooth authored move from the conversation camera to the down-garden stage (no player control yet)
      cam.setStage(BEAT_STAGE.default, 1.9);
      exitConvo();
      resumeFollow(style);
    } else if (startBeat >= 2) resumeFollow();

    // ---- 2. water butt ----
    if (startBeat <= 2) {
      g.save.beat(2);
      const invite = !g.habits.lesson('seat');
      setBeat('2 waterbutt', invite ? learning.seat : 'Go to the water butt', L.troughMark, 'Water');
      // Leave both seats in view while the player thinks. Walking away
      // or tapping the existing help button still skips the demonstration.
      if (invite) goal.defer(Infinity, 'Go to the water butt',
        () => g.habits.lesson('seat') || phoebus.pos.z > -7.6 || phoebus.pos.x > 2.25, L.bench);
      await W(g.waitFor(() => g.mode === 'play' && near(phoebus, L.troughMark.x, L.troughMark.z) < 1.4));
      const T = L.trough;
      await converse(W, 'waterbutt', {
        pre: async () => {
          // A promise every player hears before Pip has to find him in Autumn.
          await Promise.all([
            phoebus.goTo(2.48, -7.3, { speed: 2.1, tol: 0.12, face: -Math.PI / 2 }),
            pip.goTo(1.12, -7.4, { speed: 3.2, tol: 0.12, face: Math.PI / 2 }),
          ]);
          // Finish the turn even if a paw stopped just short of the mark.
          // Open their shoulders to the camera and meet at eye level.
          phoebus.face(-Math.PI / 2 - .33);
          pip.face(Math.PI / 2 + .38);
          cam.setShot({ pos: [1.67, 1.04, -10.08], look: [1.8, .5, -7.35], fit: true, rate: 4 });
          pip.express('worried');
          phoebus.look(.04, .35);
          pip.look(.08, -.4);
          await W(g.wait(.34));
          await playLines(W, story.lost.slice(0, 3), {
            2: () => pip.express('curious'),
          });
          // Give him just enough time to realise what he's promised.
          phoebus.look(-.64, .15);
          await W(g.wait(.44));
          phoebus.anim.slowBlink();
          await W(dlg.show(story.lost[3]));
          dlg.hide();
          cam.clearShot();
          phoebus.look(0, 0);
          pip.look(0, 0);
          await Promise.all([
            phoebus.goTo(T.x - T.hw - 1.2, T.z - 1.15, { face: Math.PI / 2 }),
            (async () => {
              await pip.goTo(T.x - T.hw - 0.9, T.z + 0.35, { speed: 3.8, face: Math.PI / 2 });
              // up onto her back feet, forepaws on the rim, chin out over the water (hips stay clear of the wall)
              cam.setShot({
                pos: [5.1, 3.53, -4.78], look: [3.62, .37, -6.77], rate: 2.6, fit: true, keepSolid: 'trough',
                subjects: Object.values(world.trough.faces).map(({ position: { x, y, z } }) => ({ x, y, z, r: .405 })),
              });
              pip.mode = 'rim';
              await g.wait(1.1); // rise first, well back from the wall, then shuffle in
              await pip.goTo(T.x - T.hw - .29, T.z + 0.35, { ghost: true, speed: 0.7, tol: 0.03, face: Math.PI / 2 });
            })(),
          ]);
          pip.look(0, .24);
        },
        introHooks: {
          0: () => {
            world.trough.showFace('pip', true);
            pip.express('worried');
          },
          3: () => pip.express('worried'),
        },
        outcomeHooks: {
          pace: {
            0: async () => {
              pip.look(1.3, 0.05);
              world.trough.showFace('pip', false);
              await g.wait(1.3);
              pip.look(0, .24);
              pip.express('curious');
              pip.anim.slowBlink();
              world.trough.showFace('pip', true);
            },
          },
          beside: {
            0: async () => {
              await phoebus.goTo(T.x - T.hw - .57, T.z - .53, { face: Math.PI / 2, speed: 1.8, tol: .055 });
              phoebus.look(0, 0.75);
              phoebus.express('worried');
              world.trough.showFace('phoebus', true);
              await g.wait(1.0);
              pip.express('happy');
            },
          },
          ahead: {
            0: async () => {
              pip.express('happy');
              const pat = pip.play('pat');
              await g.wait(0.5);
              world.trough.ripple(T.x - T.hw + .2, T.z + .26, 3);
              await pat;
              world.trough.showFace('pip', false);
              await leaveRim();
              await Promise.all([pip.goTo(T.x - T.hw - 1.0, T.z + 0.6, { speed: 4.5 }), pip.play('leap')]);
              pip.faceToward(phoebus.pos.x, phoebus.pos.z);
            },
          },
        },
      });
      world.trough.showFace('pip', false);
      world.trough.showFace('phoebus', false);
      await W(leaveRim());
      pip.mode = 'stand';
      pip.look(0, 0);
      exitConvo();
      resumeFollow(leadingStyle());
    }

    // ---- 3. sprinkler ----
    if (startBeat <= 3) {
      g.save.beat(3);
      setBeat('3 sprinkler', 'Head down the garden', L.lawnMark, 'The lawn');
      await W(g.waitFor(() => g.mode === 'play' && phoebus.pos.z > L.band.z0 + 0.7));
      sprinkler.start();
      const style = await converse(W, 'sprinkler', {
        noFace: true,
        pre: async () => {
          phoebus.face(0);
          pip.express('startled');
          phoebus.express('startled');
          phoebus.anim.listen = 1;
          // frightened, she bolts in between his front legs and looks out from there
          await W(g.wait(0.5));
          // Cancelling a walk resolves goTo. Guard the approach too,
          // so a previous sprinkler scene cannot take back the camera
          // after the player restarts a chapter mid-stride.
          await W(T().hide(5.5,W));
          pip.express('startled');
          // close and low, from in front of him: her face looking out from under his chin
          {
            const h = phoebus.heading + 0.35;
            const px = phoebus.pos.x;
            const pz = phoebus.pos.z;
            cam.setShot({ pos: [px + Math.sin(h) * 2.2, 0.95, pz + Math.cos(h) * 2.2], look: [px + Math.sin(phoebus.heading) * 0.5, 0.36, pz + Math.cos(phoebus.heading) * 0.5], rate: 2.4, fit: true });
          }
        },
        introHooks: {
          2: () => {
            phoebus.express('proud');
            phoebus.anim.listen = 0;
            phoebus.look(0, 0.55); // (he says it down to her, under his chin)
            phoebus.anim.perform('slowBlink', { side: 1 });
          },
          3: async () => {
            phoebus.look(0, 0);
            pip.express('worried');
            // she comes out, beside him
            cam.clearShot();
            await W(T().unhide(-1,1.4,W));
            pip.anim.listen = 0;
          },
        },
        beforeChoice: async () => {
          // One paw (wordless): before they decide, without looking, she puts one small paw on his
          if (!state.moments.smallPaw) T().found('smallPaw');
          await TS().smallPaw(sayer(W, tender.moments.smallPaw.lines), waiter(W));
          g.cam.clearShot();
        },
        outcomeHooks: {
          ahead: { 0: () => (T().pawOnPaw(false), pip.express('happy')) },
          beside: { 0: () => (T().pawOnPaw(false), pip.express('worried')) },
          pace: { 0: () => (T().pawOnPaw(false), pip.express('curious')) },
        },
      });
      T().pawOnPaw(false);
      phoebus.mode = 'stand';
      phoebus.look(0, 0);
      state.route = ROUTE[style];
      exitConvo();
      pipAI.setBehavior(state.route);
      pipAI.enabled = true;
      pip.express(style === 'ahead' ? 'happy' : style === 'beside' ? 'worried' : 'curious');

      const route = state.route;
      let hoseSeen = false;
      setBeat('3b sprinkler-' + route, ROUTE_HINT[route], route === 'around' ? L.aroundPath[0] : L.farMark, route === 'around' ? 'This way' : 'Across');
      // Pip follows the pulse with his eyes. The player's chosen route
      // remains available, including the long way round.
      goal.defer(8);
      const hose = g.props.hose;
      const started = g.time;
      let noticed = false;
      let wp = 0;
      let stuckSince = 0;
      await W(
        g.waitFor(() => {
          if (g.mode === 'play' && sprinkler.on && !hoseSeen && !ui.book.isOpen) {
            const phase = ((g.time - started) % 2.8) / 2.8;
            hose.bulgeAt = Math.round(54 + phase * (hose.N - 54));
            hose.bulge = .72 * Math.sin(phase * Math.PI);
            if (!noticed && phase > .4 && !g.input.order && !g.verbs.isOpen) {
              noticed = true;
              const q = hose.samples[hose.nearest(pip.pos.x, pip.pos.z)];
              pip.lookAtPoint(q.x, q.z, .42);
              pip.anim.tailFlick = .75;
              if (Math.hypot(pip.pos.x - q.x, pip.pos.z - q.z) < .85 && !pip.anim.busy) pip.play('pat', { dur: .7 });
              g.habits.say(learning.hose);
              const target = pip.lookTarget;
              g.wait(1.35).then(() => { if (pip.lookTarget === target && g.mode === 'play') pip.look(); });
            }
          }
          if (state.route === 'hose' && !hoseSeen) {
            // the player sat on the hose: the sprinkler has stopped, everyone crosses freely
            hoseSeen = true;
            goal.set(L.farMark.x, L.farMark.z);
            g.goalLabel = 'Across';
            ui.setHint(ROUTE_HINT.hose);
            pipAI.setBehavior(leadingStyle());
          }
          if (route === 'around' && state.route !== 'hose' && wp < L.aroundPath.length) {
            const w = L.aroundPath[wp];
            if (near(phoebus, w.x, w.z) < 1.5) {
              wp++;
              const nxt = wp < L.aroundPath.length ? L.aroundPath[wp] : L.farMark;
              goal.set(nxt.x, nxt.z);
            }
          }
          const done = g.mode === 'play' && phoebus.pos.z > L.band.z1 + 0.6 && pip.pos.z > L.band.z1 + 0.1;
          if (phoebus.pos.z > L.band.z1 + 0.6 && !done) {
            if (!stuckSince) stuckSince = g.time;
            if (g.time - stuckSince > 12) {
              stuckSince = g.time;
              pipAI.rescue();
            }
          }
          return done;
        })
      );
      hose.bulge = 0;
      sprinkler.stop();
      ui.hideHint();
      goal.set(null);
      await W(g.wait(0.9));
      enterConvo();
      phoebus.cancelTask();
      await W(pip.goTo(phoebus.pos.x - 0.7, phoebus.pos.z - 0.6, { speed: 4.2, face: phoebus.heading }));
      phoebus.faceToward(pip.pos.x, pip.pos.z);
      const rt = state.route === 'hose' ? 'hose' : route;
      pip.express(rt === 'dash' ? 'proud' : rt === 'together' ? 'content' : 'happy');
      phoebus.express(rt === 'dash' ? 'worried' : 'proud');
      if (rt === 'together') {
        await W(g.wait(0.8)); // let him finish turning to face her before the contact spot is worked out from his heading
        const spot = contactSpot(phoebus, pip, sideOf(phoebus, pip), 0.01);
        await W(pip.goTo(spot.x, spot.z, { speed: 2, tol: 0.05, face: phoebus.heading }));
        press(true);
        await W(g.wait(0.9)); // the lean settles, then close any overlap it caused
        settleContact(pip, phoebus, phoebus.pos.x - pip.pos.x, phoebus.pos.z - pip.pos.z);
      }
      await playLines(W, story.sprinklerAfter[rt]);
      dlg.hide();
      press(false);
      exitConvo();
      resumeFollow(leadingStyle());
    }

    // ---- 4. bath ----
    if (startBeat <= 4) {
      g.save.beat(4);
      const B = L.bath;
      state.beat = '4 bath';
      await converse(W, 'bath', {
        pre: async () => {
          await Promise.all([
            phoebus.goTo(B.x - 0.7, B.z, { face: Math.PI / 2, tol: 0.1 }),
            pip.goTo(B.x + 0.6, B.z, { speed: 3.5, face: -Math.PI / 2, tol: 0.1 }),
          ]);
          phoebus.express('proud');
          pip.express('curious');
        },
        introHooks: {
          2: () => {
            phoebus.mode = 'sit';
            pip.mode = 'sit';
            phoebus.faceToward(pip.pos.x, pip.pos.z);
            pip.faceToward(phoebus.pos.x, phoebus.pos.z);
          },
          3: () => pip.express('worried'),
          5: async () => {
            phoebus.express('proud');
            pip.look(0, .23);
            const wash = phoebus.play('groom', { dur: 3.5 });
            await g.wait(1.43);
            pip.look(0, -.28);
            pip.anim.headLean = .18;
            await wash;
            pip.anim.headLean = 0;
            pip.look();
          },
          6: () => pip.express('curious'),
        },
        outcomeHooks: {
          ahead: {
            0: async () => {
              pip.express('happy');
              await pip.play('groom', { dur: 1.25, leg: 0 });
              pip.mode = 'stand';
              pip.express('startled');
              await pip.play('tumble');
              pip.mode = 'sit';
              pip.express('happy');
              pip.faceToward(phoebus.pos.x, phoebus.pos.z);
            },
          },
          beside: {
            0: async () => {
              pip.anim.noBlink = true;
              pip.express('stunned');
              phoebus.mode = 'stand';
              await phoebus.goTo(B.x - 0.15, B.z, { speed: 1.2, tol: 0.05, face: Math.PI / 2 });
              solveWash();
              phoebus.express('content');
              await phoebus.play('lickHead');
              phoebus.express('proud');
            },
            2: () => {
              pip.anim.noBlink = false;
              pip.express('content');
              pip.anim.slowBlink();
            },
          },
          pace: {
            0: async () => {
              pip.express('curious');
              await pip.play('groom', { dur: 4.6, variant: 'pawLook', leg: 0 });
              pip.express('happy');
            },
          },
        },
      });
      pip.mode = 'stand';
      g.learnArt('bath');

      exitConvo();
      resumeFollow(leadingStyle());
    }

    // ---- 5. sunbeam ----
    if (startBeat <= 5) {
      state.flags.bathLesson = !!state.arts.bath && !g.habits.lesson('bath');
      g.save.beat(5);
      const F = L.flagstone;
      const lessonHint = tender.toys.bathLesson.hint;
      const lessonOn = () => g.tender.bathLessonOn && g.tender.bathLessonOn();
      setBeat('5 sunbeam', lessonOn() ? lessonHint : 'The sunbeam is by the shed', L.sunMark, 'Sunbeam');
      if (lessonOn()) goal.defer(8, 'The sunbeam is by the shed', () => !lessonOn());
      let hinted = lessonOn();
      await W(
        g.waitFor(() => {
          // (the lesson's hint stands until it is done; the sunbeam marker is there all along)
          if (hinted && !lessonOn() && g.mode === 'play') {
            hinted = false;
            ui.setHint('The sunbeam is by the shed');
          }
          return g.mode === 'play' && near(phoebus, F.x, F.z - 0.2) < 1.5;
        })
      );
      await converse(W, 'sunbeam', {
        camDir: { x: 0.3, z: -1 },
        pre: async () => {
          pip.express('happy');
          await Promise.all([
            phoebus.goTo(F.x - 1.3, F.z - 0.8, { tol: 0.12 }),
            pip.goTo(F.x + 0.1, F.z + 0.2, { speed: 3.8, tol: 0.1 }),
          ]);
          pip.mode = 'sit';
          pip.face(Math.PI / 2);
          phoebus.faceToward(F.x, F.z);
        },
        introHooks: {
          5: () => {
            // Pip thanks the sun, looking straight up
            pip.look(0, -1.0);
            pip.express('happy');
          },
          6: () => {
            // Phoebus looks away, unbothered
            pip.look(0, 0);
            phoebus.look(1.0, 0.05);
            phoebus.express('proud');
            phoebus.anim.slowBlink();
          },
          7: () => {
            phoebus.look(0, 0);
            pip.express('curious');
          },
        },
        outcomeHooks: {
          pace: {
            0: async () => {
              pip.express('content');
              await pip.goTo(F.x + 0.1, F.z + 0.8, { speed: 0.9, tol: 0.08 });
              pip.mode = 'sit';
              pip.face(Math.PI / 2);
              await phoebus.goTo(F.x + 0.1, F.z - 0.05, { speed: 1.6, tol: 0.08 });
              phoebus.mode = 'sit';
              phoebus.face(Math.PI / 2);
              phoebus.express('content');
            },
          },
          ahead: {
            0: async () => {
              phoebus.express('content');
              await Promise.all([
                phoebus.goTo(F.x - 0.6, F.z + 0.2, { speed: 2.4, tol: 0.1, face: Math.PI - 0.6 }),
                pip.goTo(F.x + 0.4, F.z - 0.15, { speed: 3, tol: 0.1, face: Math.PI + 0.4 }),
              ]);
              phoebus.mode = pip.mode = 'sit';
              pip.express('sleepy');
            },
            1: () => pip.play('yawn', { dur: 1.9 }),
          },
          beside: {
            0: async () => {
              // (side by side, both facing out over the garden: both faces to the camera)
              const fh = Math.PI - 0.3;
              await phoebus.goTo(F.x, F.z + 0.1, { speed: 2, tol: 0.05, face: fh });
              const spot = contactSpot(phoebus, pip, 1, 0.03, F.x, F.z + 0.1, fh);
              await T().comeTo(spot.x, spot.z, { speed: 2, tol: 0.06, face: fh }); // (round him, not through him)
              phoebus.mode = 'sit';
              pip.mode = 'sit';
              phoebus.face(fh);
              pip.face(fh);
              pip.express('content');
              phoebus.express('content');
              await g.wait(0.9);
              settleContact(pip, phoebus, phoebus.pos.x - pip.pos.x, phoebus.pos.z - pip.pos.z);
              press(true);
              // his tail curls round her (he appears not to know he does it)
              await g.wait(0.8);
              T().tuck(true);
            },
          },
        },
      });
      // her first purr, in the sunbeam at the latest: they sit touching
      if (!state.moments.firstPurr) {
        g.setMode('convo');
        cam.converse({ dir: { x: 0.3, z: -1 } });
        if (T().gap() > 0.05 || !['sit', 'lie'].includes(pip.mode)) {
          const sd = sideOf(phoebus, pip);
          const sp = T().besideSpot(sd, 0.02);
          pip.express('happy');
          await W(T().comeTo(sp.x, sp.z, { speed: 1.4, tol: 0.04 }));
          pip.face(phoebus.heading);
          if (phoebus.mode !== 'sit' && phoebus.mode !== 'lie') phoebus.mode = 'sit';
          pip.mode = 'sit';
          await W(g.wait(0.9));
          settleContact(pip, phoebus, phoebus.pos.x - pip.pos.x, phoebus.pos.z - pip.pos.z);
        }
        T().lean(true);
        T().found('firstPurr', { quiet: true });
        await TS().firstPurr(sayer(W, tender.moments.firstPurr.lines), waiter(W));
        dlg.hide();
      }
    }

    // ---- 6. ending (camera stays in the close shot) ----
    g.save.beat(6);
    state.beat = '6 ending';
    phoebus.cancelTask();
    pip.cancelTask();
    pipAI.enabled = false; // (the ending stages her itself: her follow behaviour must not move her, whichever beat the run began at)
    g.setMode('convo');
    cam.converse({ dir: { x: 0.3, z: -1 } });
    if (startBeat === 6) cam.snap(); // (started here: cut straight to the two of them, not a glide in from the play camera)
    T().untie('tuck');
    T().lean(false);
    // he lies down in the sunbeam, facing out over the garden (and the camera); she comes round to his side
    phoebus.face(Math.PI - 0.3);
    phoebus.mode = 'lie';
    phoebus.express('content');
    await W(g.wait(1.2));
    // (she settles on his side nearer the camera, so that her face, her paws and her blink are seen, not hidden behind him)
    const flank = sideOf(phoebus, { pos: g.camera.position }) || 1;
    // Biscuits: the first time she settles against his side while he is lying down (here, if it has not happened already)
    if (!state.moments.biscuits) {
      T().found('biscuits');
      await TS().biscuits(sayer(W, tender.moments.biscuits.lines), waiter(W), { side: flank });
    } else await TS().faceFlank(flank, waiter(W));
    await playLines(W, story.ending.slice(0, 2), {
      0: async () => {
        // She settles against his side, still just awake.
        T().knead(false);
        pip.anim.eyesShut = 0;
        pip.express('sleepy');
        pip.mode = 'stand';
        const spot = contactSpot(phoebus, pip, flank, 0.06, phoebus.pos.x, phoebus.pos.z, phoebus.heading);
        // Bring her cheek level with his, rather than behind his shoulder.
        await T().comeTo(spot.x + .22*Math.sin(phoebus.heading), spot.z + .22*Math.cos(phoebus.heading), { speed: 1.0, tol: 0.04 });
        pip.face(phoebus.heading);
        await g.wait(0.6);
        pip.mode = 'lie';
        pip.anim.eyesShut = 0.6;
        await g.wait(1.4);
        settleContact(pip, phoebus, phoebus.pos.x - pip.pos.x, phoebus.pos.z - pip.pos.z);
        T().lean(true);
        pip.anim.lean = 0.9 * sideOf(pip, phoebus);
        // his tail comes round her
        T().tuck(true);
      },
      1: () => {
        phoebus.express('proud');
        phoebus.look(-0.5 * flank, 0.05);
      },
    });
    dlg.hide();
    await settle(W);
    // the slow blink she does not know she has done; "There it is."
    await TS().endingBlink(sayer(W, tender.blink.spring.ending), waiter(W));
    dlg.hide();
    // He doesn't move for an hour.
    await playLines(W, story.ending.slice(2), {
      0: () => {
        phoebus.express('content');
        g.warm(1, 7);
      },
    });
    dlg.hide();
    await settle(W);
    await W(g.wait(2.2));
    // Goodnight anyway: the very last thing
    T().found('goodnight', { quiet: true });
    await TS().goodnight(sayer(W, tender.moments.goodnight.lines), waiter(W));
    g.zzz.start(() => ({ x: pip.pos.x, y: 0.5, z: pip.pos.z }));
    cam.clearShot();
    g.drift(1, 5);
    dlg.hide();
    await settle(W);
    await W(g.wait(3.2));
    await W(ui.fade(1, 1800)); // (a run that was stopped during the fade must not go on to the end card)
    g.save.complete();
    snd.music.stinger('chapterEnd');
    ui.showEndCard(tallyText(), nextBuilt(g.chapterDef.id));
    state.beat = '7 end card';
    g.setMode('end');
  }

  return { start: run, stop: () => { runId++; } };
}
