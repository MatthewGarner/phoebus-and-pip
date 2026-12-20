import * as story from '../story/summer.js';
import { state, recordChoice } from './state.js';
import { LAYOUT as L } from '../world/layout.js';
import { snd } from './sound.js';

const P = L.pear;
const PI = Math.PI;

/**
 * BEAT 5, the pear tree. A magpie lands, takes a shiny thing from the lawn and goes up into the pear tree; Pip dashes up the trunk after it;
 * the magpie leaves and Pip stays, up in the leaves. The choice; then three taps on the next branch, each bringing her down one stage with
 * that style's lines and staging; then the last drop, alone. Phoebus waits below (or, in `beside`, climbs, and gets stuck).
 *
 * `H` is the shared kit from chapterSummer.js (playLines, enterConvo, exitConvo, setBeat, near, ...). The cat motions (climb, perch, hop)
 * are in treeMoves.js; the tree itself (branches that dip, leaves that fade round a cat) in world/pearTree.js.
 */
export function createTreeBeat(g, H) {
  const { phoebus, pip, cam, ui, goal } = g;
  const dlg = ui.dialogue;
  const mv = g.treeMoves;
  const tree = () => g.summerGarden.tree;
  const magpie = () => g.birds.magpie;
  const occ = () => g.world.occluders.find((o) => o.id === 'tree');

  // the tree shot: the whole tree and the ground under it, from the lawn side, high enough that the cats at its foot sit above the dialogue sheet
  const SHOT = { pos: [-2.9, 3.05, 7.7], look: [5.6, 1.45, 7.55] };
  const SPOT = { x: 2.7, z: 5.9 }; // where the walk ends (the goal)
  const MARK_PH = { x: 3.0, z: 6.5 };
  const MARK_PIP = { x: 3.5, z: 8.1 };
  const SHINY = { x: 4.55, z: 7.25 };
  const WAIT_PH = { x: 3.9, z: 7.4 }; // Phoebus's place below the branches (ahead, pace)
  const STAGES = ['B1', 'B2', 'B3'];
  const SEAT = { T: 1.05, B1: 1.45, B2: 1.5, B3: 1.55 };
  const SEAT_BESIDE = { B1: 1.45, B2: 1.3, B3: 1.55 }; // (beside: Pip sits nearer the trunk on B2, where Phoebus is stuck alongside)
  const LAND = { x: 3.2, z: 8.9 }; // where the last drop lands

  const ph = () => phoebus;
  const upLook = (cat, k = -0.55) => {
    // keep Phoebus looking up at wherever Pip is
    let on = true;
    g.waitFor(() => {
      if (!on) return true;
      phoebus.lookAtPoint(cat.pos.x, cat.pos.z, k);
      return false;
    });
    return () => {
      on = false;
      phoebus.lookTarget = null;
      phoebus.look(0, 0);
    };
  };

  async function run(W, { skipWalk = false } = {}) {
    g.save.beat(5);
    state.beat = '5 tree';
    g.treeBeat = { awaiting: false, dot: null };
    // ---- the walk down the garden to the tree: free, the way forward up the screen ----
    g.chatterOk = true;
    cam.setStage('summer', 2.8);
    H.setBeat('5 tree', '', { x: SPOT.x, z: SPOT.z }, 'The pear tree');
    let free = 0;
    let lastT = g.time;
    await W(
      g.waitFor(() => {
        const dt = g.time - lastT;
        lastT = g.time;
        if (g.mode === 'play' && !g.stage.busy && !g.moments.busy) free += dt;
        return g.mode === 'play' && !g.stage.busy && !g.moments.busy && !dlg.visible && !ui.book.isOpen && ((H.near(phoebus, SPOT.x, SPOT.z) < 2.6 && !g.input.order) || (g.autoTree && free > 1.5) || free > 70);
      })
    );
    g.chatterOk = false;
    goal.set(null);
    ui.hideHint();
    snd.music.flag('pipFollowing', true);

    // ================= the magpie, the dash, the magpie leaves =================
    H.enterConvo(null);
    if (occ()) occ().noFade = true; // (the leaves fade in a hole round each cat; the trunk and branches stay solid while she is on them)
    cam.setShot({ pos: SHOT.pos, look: SHOT.look, rate: 1.7 });
    phoebus.cancelTask();
    pip.cancelTask();
    g.fx.shinyAt(SHINY.x, SHINY.z);
    await W(
      Promise.all([
        phoebus.goTo(MARK_PH.x, MARK_PH.z, { speed: 2.6, tol: 0.1, face: PI / 2 }),
        pip.goTo(MARK_PIP.x, MARK_PIP.z, { speed: 3.4, tol: 0.12, face: PI / 2 }),
      ])
    );
    pip.express('curious');
    phoebus.express('content');
    const M = magpie();
    const lanePip = mv.lanePivot(pip, 0.5);
    const footPip = { x: P.x + P.lane.dx * (P.trunkR(0.5) + 1.05), z: P.z + P.lane.dz * (P.trunkR(0.5) + 1.05) };
    const T = P.branches[0];
    await W(g.wait(0.5));
    await H.playLines(
      W,
      story.tree.intro.slice(0, 2),
      {
        0: async () => {
          // in over the fence, down onto the lawn, a bold strut to the shiny thing, a peck, and it has it
          M.show(7.4, 4.6, 12.0, -2.4);
          snd.sfx('magpie', { volume: 0.8, pan: 0.5 });
          const fly = M.flyTo(SHINY.x + 0.1, 0.02, SHINY.z + 0.7, { T: 1.9, arc: 0.4 });
          g.wait(0.9).then(() => {
            pip.lookAtPoint(SHINY.x, SHINY.z, 0.2);
            phoebus.lookAtPoint(SHINY.x, SHINY.z, 0.1);
            pip.express('startled');
          });
          await fly;
          M.face(-PI / 2 - 0.2);
          await g.wait(0.5);
          snd.sfx('magpie', { volume: 0.6, pan: 0.2 });
          await M.strut(SHINY.x + 0.05, SHINY.z + 0.05, 1.5);
          await M.peck(2);
          g.fx.shinyHide();
          M.carrying(g.fx.shiny);
          await g.wait(0.45);
          // up into the pear tree, the shiny thing in its beak
          const e = P.at(T, T.len * 0.92, 0, {});
          M.flyTo(e.x, e.y + 0.1, e.z, { T: 1.5, arc: 1.2 });
          // Pip goes after it before anyone can say anything
          pip.lookTarget = null;
          pip.express('happy');
          await g.wait(0.15);
          await pip.goTo(footPip.x, footPip.z, { speed: 6.2, tol: 0.2 });
          await mv.climbFrom(pip, 0.3, T.y + 0.25, 2.2, { scrabble: 15, rear: 0.35 });
          await mv.mountBranch(pip, 'T', SEAT.T, 1.0);
          pip.mode = 'sit';
          pip.express('worried');
          tree().kick('T', -1.2);
          snd.sfx('branchCreak', { volume: 0.4, pitch: 1.2 });
        },
        1: async () => {
          // the magpie leaves; Pip does not
          pip.lookAtPoint(P.x + 1.8, P.z + 2.6, 0.2);
          snd.sfx('magpie', { volume: 0.9, pan: 0.6 });
          await M.flyTo(8.5, 6.5, 14.5, { T: 1.8, arc: 0.9 });
          M.hide();
          pip.lookTarget = null;
          await g.wait(0.6);
          pip.lookAtPoint(phoebus.pos.x, phoebus.pos.z, 0.5);
          await g.wait(0.6);
        },
      },
      true
    );
    void lanePip;
    // ---- she is up; she cannot get down ----
    phoebus.faceToward(P.x, P.z);
    const unlook = upLook(pip, -0.6);
    await H.playLines(
      W,
      story.tree.intro.slice(2),
      {
        0: () => {
          pip.express('worried');
          pip.lookAtPoint(phoebus.pos.x, phoebus.pos.z, 0.55);
        },
        1: () => {
          phoebus.express('content');
          phoebus.anim.slowBlink();
        },
        2: () => {
          pip.express('worried');
          phoebus.express('proud');
        },
      },
      true
    );
    const idx = await W(dlg.choose(story.tree.options));
    const style = story.tree.options[idx].style;
    recordChoice('tree', style);
    dlg.hide();
    unlook();

    // ================= three taps: the next branch =================
    const stages = STAGES.slice();
    const lines = story.tree.branches[style];
    let beside = style === 'beside';
    state.flags.treeBeside = beside;
    let stopLook = null;
    for (let k = 0; k < 3; k++) {
      const id = stages[k];
      const seat = tree().seat(id, beside ? SEAT_BESIDE[id] : SEAT[id]);
      g.treeBeat.dot = { x: seat.x - 0.12, y: seat.y + 0.55, z: seat.z };
      g.treeBeat.awaiting = true;
      ui.setHint(story.hints.tree);
      g.setMode('tree');
      stopLook = upLook(pip, -0.55);
      if (g.autoTree) await W(g.wait(0.3));
      else await W(new Promise((res) => (g.onTreeTap = res)));
      g.onTreeTap = null;
      g.treeBeat.awaiting = false;
      ui.hideHint();
      stopLook();
      g.setMode('convo');
      g.hotspots.hideAll();
      snd.sfx('tap', { volume: 0.7 });
      await exchange(W, style, k, id, lines[k]);
    }

    // ================= the last drop, alone =================
    await lastDrop(W, style);
    if (occ()) occ().noFade = false;
    g.treeBeat = null;
    g.chatterOk = false;
  }

  // ---------------------------------------------------------------------------------------------------------------
  // one exchange: the lines of the chosen style, with the staging of the style, ending with Pip on the branch
  // ---------------------------------------------------------------------------------------------------------------
  async function exchange(W, style, k, id, lns) {
    const at = (s) => ({ id, s });
    const sSeat = style === 'beside' ? SEAT_BESIDE[id] : SEAT[id];
    const prev = k === 0 ? { id: 'T', s: SEAT.T } : { id: STAGES[k - 1], s: style === 'beside' ? SEAT_BESIDE[STAGES[k - 1]] : SEAT[STAGES[k - 1]] };
    const lane = (y) => mv.lanePivot(phoebus, y);
    void lane;
    // Phoebus's first steps to the trunk, for `beside`
    const footPh = { x: P.x + P.lane.dx * (P.trunkR(0.5) + 1.0), z: P.z + P.lane.dz * (P.trunkR(0.5) + 1.0) };
    const hooks = {};
    if (style === 'ahead') {
      if (k === 0) {
        hooks[0] = async () => {
          pip.express('startled');
          await mv.hopTo(pip, at(sSeat), { dur: 0.7, arc: 0.12, fall: true });
          pip.express('happy');
        };
        hooks[1] = () => {
          phoebus.lookAtPoint(pip.pos.x, pip.pos.z, -0.5);
          phoebus.express('stunned');
          phoebus.anim.slowBlink();
        };
        hooks[2] = () => {
          pip.express('proud');
          pip.mode = 'sit';
        };
      } else if (k === 1) {
        hooks[0] = async () => {
          pip.mode = 'stand';
          pip.express('startled');
          await mv.hopTo(pip, at(sSeat), { dur: 0.7, arc: 0.1, fall: true, via: { x: -0.25, z: 0 } });
          pip.express('happy');
        };
        hooks[1] = () => {
          phoebus.express('content');
          tree().kick('B1', 1.2);
          tree().kick('T', 1.0);
          snd.sfx('leafRustle', { volume: 0.6 });
        };
      } else {
        hooks[0] = async () => {
          pip.mode = 'stand';
          pip.express('curious');
          await mv.hopTo(pip, at(sSeat), { dur: 0.65, arc: 0.1, fall: true });
          pip.mode = 'sit';
        };
        hooks[1] = () => {
          pip.lookAtPoint(LAND.x, LAND.z, 0.6);
          pip.express('worried');
        };
      }
    } else if (style === 'pace') {
      const step = async (toId, sTo, { dur = 1.2 } = {}) => {
        // down to the branch by the trunk, carefully, then out along it
        const d = mv.defOf(toId);
        const sIn = 1.3;
        await mv.hopTo(pip, { id: toId, s: sIn }, { dur, arc: 0.12, via: { x: -0.15, z: 0 } });
        pip.express('curious');
        await g.wait(0.3);
        await mv.walkOn(pip, toId, sTo, 0.55);
        void d;
      };
      if (k === 0) {
        hooks[0] = async () => {
          pip.mode = 'stand';
          pip.express('worried');
          await mv.turnOn(pip, 'T', -1);
          await mv.walkOn(pip, 'T', 1.2, 0.5);
        };
        hooks[1] = async () => {
          pip.lookAtPoint(P.x - 0.2, P.z - 0.4, 0.8);
          await g.wait(0.4);
          await pip.play('pat', { dur: 1.1 });
        };
        hooks[2] = async () => {
          pip.lookTarget = null;
          pip.look(0, 0);
          await step('B1', sSeat, { dur: 1.3 });
        };
        hooks[3] = async () => {
          await mv.turnOn(pip, 'B1', 1);
          pip.mode = 'sit';
          pip.express('content');
          phoebus.anim.slowBlink();
        };
      } else if (k === 1) {
        hooks[0] = () => {
          pip.lookAtPoint(phoebus.pos.x, phoebus.pos.z, 0.5);
          pip.express('proud');
        };
        hooks[1] = async () => {
          pip.express('content');
          pip.anim.slowBlink();
          await g.wait(1.4);
        };
      } else {
        hooks[0] = async () => {
          pip.mode = 'stand';
          pip.express('worried');
          await mv.turnOn(pip, 'B2', -1);
          await mv.walkOn(pip, 'B2', 1.3, 0.5);
          pip.lookAtPoint(P.x + 0.2, P.z + 0.4, 0.9);
        };
        hooks[1] = async () => {
          pip.lookTarget = null;
          pip.look(0, 0);
          await step('B3', sSeat, { dur: 1.2 });
          tree().kick('B3', -2.4);
          pip.anim.wobble = 1;
          snd.sfx('branchCreak', { volume: 0.6, pitch: 1.2 });
          await g.wait(0.5);
          await mv.turnOn(pip, 'B3', 1);
          pip.mode = 'sit';
          pip.express('content');
        };
      }
    } else {
      // beside: Phoebus climbs the trunk after her, clumsily, and by the second exchange is stuck alongside
      if (k === 0) {
        hooks[0] = async () => {
          phoebus.express('proud');
          const a = (async () => {
            pip.mode = 'stand';
            await mv.hopTo(pip, at(sSeat), { dur: 0.9, arc: 0.18 });
            pip.mode = 'sit';
          })();
          await phoebus.goTo(footPh.x, footPh.z, { speed: 2.4, tol: 0.15 });
          phoebus.express('worried');
          await mv.climbFrom(phoebus, 0.4, 1.35, 3.6, { scrabble: 11, rear: 0.6, slips: [[0.3, 0.3, 0.2]] });
          await a;
        };
        hooks[1] = async () => {
          pip.lookAtPoint(phoebus.pos.x, phoebus.pos.z, 0.5);
          pip.express('curious');
          await g.wait(0.4);
          await pip.play('pat', { dur: 1.0 });
        };
        hooks[2] = async () => {
          phoebus.express('stunned');
          await mv.climbTo(phoebus, 1.8, 2.6, { scrabble: 11, slips: [[0.5, 0.45, 0.3]], wobble: 1 });
          phoebus.anim.slowBlink();
        };
      } else if (k === 1) {
        hooks[0] = async () => {
          pip.mode = 'stand';
          const a = mv.hopTo(pip, at(sSeat), { dur: 0.85, arc: 0.2, via: { x: -0.15, z: 0 } });
          await mv.climbTo(phoebus, 2.15, 2.6, { scrabble: 11, wobble: 1 });
          await a;
          pip.mode = 'sit';
          pip.express('curious');
        };
        hooks[1] = () => {
          pip.lookAtPoint(phoebus.pos.x, phoebus.pos.z, 0.2);
          phoebus.express('stunned');
          phoebus.look(0, 0);
        };
        hooks[2] = async () => {
          phoebus.express('proud');
          phoebus.anim.slowBlink();
          tree().kick('B2', -0.8);
          await mv.cling(phoebus, 2.2, { sway: 0.025 });
        };
      } else {
        hooks[0] = async () => {
          pip.mode = 'stand';
          pip.express('happy');
          await mv.hopTo(pip, at(sSeat), { dur: 0.85, arc: 0.18 });
          pip.mode = 'sit';
        };
        hooks[1] = async () => {
          phoebus.express('stunned');
          await mv.climbTo(phoebus, 1.2, 2.4, { scrabble: 9, slips: [[0.35, -0.2, 0.2]], wobble: 1 });
        };
        hooks[2] = async () => {
          // the last of it: down the trunk backwards, and a hop to the ground
          await mv.climbTo(phoebus, 0.55, 1.4, { scrabble: 9 });
          await mv.hopDown(phoebus, { x: P.x + P.lane.dx * 1.0, z: P.z + P.lane.dz * 1.0 });
          phoebus.express('proud');
          await phoebus.goTo(MARK_PH.x + 0.8, MARK_PH.z - 1.2, { speed: 2.4, tol: 0.2 });
          phoebus.faceToward(P.x, P.z);
        };
      }
    }
    // (Phoebus keeps looking up at her from the ground unless he is in the tree)
    if (style !== 'beside' && phoebus.pos.x < WAIT_PH.x - 0.6) {
      phoebus.goTo(WAIT_PH.x, WAIT_PH.z, { speed: 2.4, tol: 0.15 });
    }
    const off = style !== 'beside' ? upLook(pip, -0.55) : null;
    await H.playLines(W, lns, hooks, true);
    if (off) off();
    dlg.hide();
    // (pace, second exchange: after the lines she steps down to the next branch to sit on that one too)
    if (style === 'pace' && k === 1) {
      pip.mode = 'stand';
      pip.lookTarget = null;
      pip.look(0, 0);
      await W(mv.turnOn(pip, 'B1', -1));
      await W(mv.walkOn(pip, 'B1', 1.3, 0.5));
      await W(mv.hopTo(pip, { id: 'B2', s: 1.3 }, { dur: 1.2, arc: 0.12, via: { x: -0.15, z: 0 } }));
      await W(g.wait(0.3));
      await W(mv.walkOn(pip, 'B2', sSeat, 0.55));
      await W(mv.turnOn(pip, 'B2', 1));
      pip.mode = 'sit';
      pip.express('content');
    }
    void prev;
  }

  // ---------------------------------------------------------------------------------------------------------------
  // `tree.last`: she does the last drop alone, lands badly, and pops up delighted
  // ---------------------------------------------------------------------------------------------------------------
  async function lastDrop(W, style) {
    const lns = story.tree.last;
    // Phoebus is on the ground below, watching (he has made his way down by now)
    if (phoebus.rigY !== null) mv.toGround(phoebus);
    phoebus.collide = true;
    phoebus.mode = 'stand';
    await W(phoebus.goTo(WAIT_PH.x - 0.5, WAIT_PH.z + 0.3, { speed: 2.6, tol: 0.15 }));
    phoebus.faceToward(P.x + 0.4, P.z + 1.4);
    const off = upLook(pip, -0.55);
    await H.playLines(
      W,
      lns,
      {
        0: async () => {
          // "Don't help with this one": she stands, steps to the end of the branch, and looks down
          phoebus.express('worried');
          pip.mode = 'stand';
          pip.express('proud');
          await mv.turnOn(pip, 'B3', 1);
          await mv.walkOn(pip, 'B3', 1.9, 0.9);
          pip.lookAtPoint(LAND.x, LAND.z, 0.8);
          await g.wait(0.9);
        },
        1: async () => {
          // she does it on her own, lands badly, and is delighted
          pip.lookTarget = null;
          pip.look(0, 0);
          pip.cancelTask();
          pip.anim.crouch = 0;
          await mv.hopTo(pip, { x: LAND.x, z: LAND.z, heading: PI * 0.5 }, { dur: 0.62, arc: 0.45, fall: true });
          g.fx.burst(pip.pos.x, 0.2, pip.pos.z, 8, { speed: 1.2, size: 0.05 });
          snd.sfx('thud', { volume: 0.6, pitch: 1.3 });
          pip.express('stunned');
          await pip.play('tumble', { dur: 1.6 });
          pip.express('happy');
          pip.play('hop', { dur: 0.5 });
          snd.sfx('pipSqueak', { volume: 0.6 });
          await g.wait(0.6);
          pip.express('proud');
        },
        2: () => {
          pip.express('happy');
          pip.faceToward(phoebus.pos.x, phoebus.pos.z);
        },
        3: () => {
          phoebus.express('content');
          phoebus.anim.slowBlink();
          phoebus.faceToward(pip.pos.x, pip.pos.z);
        },
      },
      true
    );
    off();
    dlg.hide();
    pip.mode = 'stand';
    mv.toGround(pip);
    mv.toGround(phoebus);
    g.save.write();
  }

  return { run };
}
