import { LAYOUT as L } from '../world/layout.js';
import { notes as journal, learning } from '../story/learning.js';
import { leadingStyle } from './state.js';
import { kickGaps } from './kick.js';
import { angDiff, clamp } from '../util/geo.js';

// His seat, and where she can wait without taking his spot. Some places
// only become familiar in Summer. The box changes name between chapters.
const A = L.allot;
const places = [
  { id: 'bench', at: L.bench, wait: [-4.84, -8.78], pitch: -0.12 },
  { id: 'box', at: L.summer.dayBox, wait: [-3.18, -9.02], pitch: 0.14 },
  { id: 'doorstep', at: L.doorstep, wait: [0.96, -10.66], pitch: 0.21 },
  { id: 'steppingStone', at: L.stone3, wait: [1.96, -8.44], pitch: 0.28 },
  { id: 'flagstone', at: L.flagstone, wait: [-0.22, 10.18], pitch: 0.28 },
  { id: 'shedStep', at: L.shedStep, wait: [-1.86, 8.94], pitch: 0.2 },
  { id: 'laundryBasket', at: L.summer.laundryBasket, pitch: -0.08 },
  { id: 'greenhouse', at: A.ghDoor, pitch: -0.14 },
  { id: 'compostHeap', at: A.compost, pitch: -0.3 },
  { id: 'henRun', at: A.henRun, pitch: -0.38 },
  { id: 'scarecrow', at: A.scarecrow, pitch: -0.36 },
  { id: 'catmintPatch', at: A.catmint, pitch: 0.28 },
];

// Clear the spot where Phoebus lands when he jumps down. Summer's box
// is a different box, in a different place.
const springSeats = {
  bench: { id: 'bench', at: L.bench, wait: [-4.86, -9.25] },
  box: { id: 'box', at: L.box, wait: [-2.06, -10.08] },
};

function available({ id, wait }, chapter) {
  if (chapter === 'spring') return !!wait;
  return chapter === 'summer' && (!wait || id === 'bench' || id === 'box');
}

// The Register also includes scripted sits and ones before they met.
// It can't tell us that Pip saw him choose a place twice.
export function readSits(raw, chapter) {
  const sits = {};
  if (!raw || typeof raw !== 'object') return sits;
  for (const place of places) {
    if (!available(place, chapter)) continue;
    const { id } = place;
    if (raw[id] === 1 || raw[id] === 2) sits[id] = raw[id];
  }
  return sits;
}

const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const following = new Set(['beside', 'ahead', 'pace']);

export function createHabits(g) {
  const { pip, phoebus: P, pipAI, state } = g;
  const want = { x: 0, z: 0, speed: 4.2, tol: .16, arrive: 4.2 };
  let detour, openingRun;
  let remembered, target, delay = 0, elapsed = 0, waiting = 0, faced, glance, tilt;

  const visits = id => {
    const saved = g.save.data?.chapters;
    return (saved?.spring?.sits?.[id] || 0) + (g.save.chapterId === 'autumn' ? saved?.summer?.sits?.[id] || 0 : 0);
  };
  const lesson = name => state.lessons['summer.' + name] || state.lessons['spring.' + name] || null;
  const notes = chapter => Object.entries(journal).flatMap(([name, text]) => {
    const style = state.lessons[chapter + '.' + name];
    return style ? [typeof text === 'string' ? text : text[style]] : [];
  });
  function learn(name, style) {
    const chapter = g.save.chapterId;
    if (!['spring', 'summer'].includes(chapter) || !following.has(style)) return false;
    const key = chapter + '.' + name;
    if (state.lessons[key] === style) return false;
    state.lessons[key] = style;
    g.save.write();
    const lead = leadingStyle();
    if (following.has(pipAI.behavior) && pipAI.behavior !== lead) pipAI.setBehavior(lead);
    return true;
  }
  function learnKick({ taps, intervals }) {
    if (!taps || g.save.chapterId !== 'summer') return;
    state.kickGaps = kickGaps(intervals);
    const mean = intervals.length ? intervals.reduce((sum, dt) => sum + dt, 0) / intervals.length : Infinity;
    // A second demonstration can change the rhythm without changing the style.
    if (!learn('kick', mean < .36 ? 'ahead' : mean > .85 ? 'pace' : 'beside')) g.save.write();
  }
  function say(text) {
    if (pip.root.visible && pip.area === g.area && !g.ui.dialogue.visible)
      g.ui.bubbles.show(pip, text, { who: 'pip', dur: 2.55 });
  }
  function record(c) {
    if (c.verb !== 'sit' || !c.pipOn || g.player !== P || !pip.root.visible) return false;
    const chapter = g.save.chapterId;
    const id = c.id === 'cardboardBox' ? 'box' : c.id;
    if (id === 'hose') return learn('hose', 'ahead');
    const n = state.sits[id] || 0;
    if (n >= 2 || !places.some(p => p.id === id && available(p, chapter))) return false;
    state.sits[id] = n + 1;
    if (chapter === 'spring') { remembered = null; delay = 1; }
    if (!state.lessons[chapter + '.seat']) {
      c.sharedSeat = true;
      learn('seat', 'beside');
    }
    // First, an imitation. On the next approach he can recognise it himself.
    if (!c.copySeat && (id === 'bench' || id === 'box')) {
      c.bg(c.wait(.28).then(() => {
        if (!pip.task && pip.mode === 'stand') {
          pip.face(P.heading);
          pip.mode = 'sit';
          pip.express('content');
          pip.anim.slowBlink();
        }
      }));
    }
    return true;
  }

  function cancel() {
    openingRun = false;
    if (!target) return;
    if (pipAI.override === waitForHim) {
      pipAI.override = null;
      if (pip.anim.bounce === .25) pip.anim.bounce = 0;
      if (pip.faceTarget === faced) pip.faceTarget = null;
      if (waiting && pip.mode === 'sit') pip.mode = 'stand';
      if (!pip.lookTarget) pip.look();
    }
    if (glance) {
      if (pip.lookTarget === glance && glance.x === target.at.x && glance.z === target.at.z) pip.look();
      if (pip.anim.headLean === tilt) pip.anim.headLean = 0;
    }
    target = glance = faced = null;
    delay = 4;
  }

  // Only the follower's usual steering request changes. No movement task,
  // timeouts in the chapter script, or teleport if she can't get there.
  function waitForHim(dt) {
    if (detour) {
      if (distance(pip.pos, detour) > .38) return detour;
      detour = null;
    }
    if (!waiting && distance(pip.pos, want) > .24) {
      pip.anim.bounce = .25;
      return want;
    }
    if (!waiting) pip.anim.tailFlick = .7;
    const before = waiting;
    waiting += dt;
    const turn = angDiff(pip.heading, Math.atan2(P.pos.x - pip.pos.x, P.pos.z - pip.pos.z));
    if (pip.mode === 'stand') {
      pip.faceToward(P.pos.x, P.pos.z);
      faced = pip.faceTarget;
      if (waiting > .38 && pip.speed < .25 && Math.abs(turn) < .22) pip.mode = 'sit';
    }
    pip.look(clamp(turn, -1.15, 1.15), waiting < .42 ? .14 : -.09);
    if (before < .75 && waiting >= .75) {
      // A book, ring or another order can interrupt the run. Only use
      // up the return visit when the player actually gets the welcome.
      if (openingRun) state.flags.recognised = true;
      const index = remembered.indexOf(target);
      if (index >= 0) remembered.splice(index, 1);
      say(g.save.chapterId === 'spring' || visits(target.id) > 1 ? learning.race : learning.again);
    }
    if (before < 1.15 && waiting >= 1.15) pip.anim.slowBlink();
    return null;
  }

  function free(follower) {
    if (g.mode !== 'play' || g.stage.busy || g.ui.dialogue.visible || g.ui.book.isOpen || g.verbs.isOpen ||
        g.moments.busy || g.moments.chat?.run || g.pet?.active || g.gardenLife?.active || g.daydream?.active ||
        !pip.root.visible || pip.task || pip.tp || pip.crossing || pip.frozen > 0 || pip.anim.busy) return false;
    if (!follower) return g.player === pip && state.flags.doorstepDone && !state.flags.heard && !state.flags.shedReached && !pipAI.enabled;
    const t = g.tender;
    return g.area === 'garden' && g.player === P && P.root.visible && !P.task && !P.crossing && P.frozen <= 0 &&
      pip.area === P.area && pipAI.enabled && following.has(pipAI.behavior) && !pipAI.chase && !(pipAI.hurry > 0) &&
      !t.sleep && !t.nose && !t.hop && !t.lookBack &&
      (target ? pipAI.override === waitForHim : !pipAI.override);
  }

  function update(dt) {
    if ((delay -= dt) > 0) return;
    const chapter = g.save.chapterId;
    const spring = chapter === 'spring';
    const summer = chapter === 'summer';
    const follower = spring || summer;
    if (!follower && chapter !== 'autumn') return;
    if (spring && !target && !g.input.order) return;
    if (!target) {
      delay = .2;
      if (!remembered) {
        remembered = places.filter(({id, wait}) => (!follower || wait) && visits(id))
          .map(place => spring ? springSeats[place.id] || place : place)
          .sort((a,b) => visits(b.id) - visits(a.id));
      }
      if (!remembered.length) { delay = Infinity; return; }
      if (!free(follower) || (!follower && (pip.lookTarget || pip.anim.headLean))) return;
      const order = g.input.order;
      const here = g.player.pos;
      // On the first Summer walk he can recognise the seat from the doorstep.
      const firstWalk = summer && state.beat === '0 garden' && !order && !state.flags.recognised;
      let best = firstWalk ? 8 : follower && order ? 5.7 : 4;
      for (const place of remembered) {
        const { id, at, wait } = place;
        if (state.flags.searched?.[id] || (at.z > 12 ? 'allot' : 'garden') !== g.area) continue;
        const d = distance(here, at);
        if (d >= best || (order?.hotspot && order.hotspot.id !== (summer && id === 'box' ? 'cardboardBox' : id))) continue;
        if (follower) {
          if (spring && (order?.hotspot?.id !== id || order.verb !== 'sit')) continue;
          const goal = order || here;
          if ((!firstWalk && distance(goal, at) > 2.9) || !pip.nav.isReachable(...wait)) continue;
          if (Math.hypot(goal.x - wait[0], goal.z - wait[1]) < 1.1 ||
              Math.hypot(pip.pos.x - wait[0], pip.pos.z - wait[1]) > 7 ||
              Math.hypot(here.x - wait[0], here.z - wait[1]) > 6.7) continue;
        } else if (Math.abs(angDiff(pip.heading, Math.atan2(at.x - here.x, at.z - here.z))) > 1.95) continue;
        target = place;
        if (firstWalk) break;
        best = d;
      }
      if (!target) return;
      if (!follower) remembered.splice(remembered.indexOf(target), 1);
      delay = elapsed = waiting = 0;
      if (follower) {
        openingRun = firstWalk;
        if (firstWalk && g.goal?.deferred) g.goal.deferred.seat = target.at;
        [want.x, want.z] = target.wait;
        want.speed = spring || visits(target.id) > 1 ? 5 : 3.55;
        // The opening leaves Phoebus between Pip and the bench. Go out
        // onto the lawn first, around his forepaws.
        detour = firstWalk && want.x < -2 && pip.pos.x > here.x
          ? { ...want, x: here.x + 1.05, z: here.z + 1.68 } : null;
        // On resuming an interrupted approach Phoebus can be beside
        // a planter. Compare against the waypoint the grid can reach.
        if (detour) pip.nav.nearestReachable(detour.x, detour.z, detour);
        pip.mode = 'stand';
        pipAI.override = waitForHim;
      } else pip.anim.tailFlick = .45;
    } else if (!free(follower)) {
      const interrupted = g.ui.book.isOpen || g.verbs.isOpen;
      cancel();
      if (interrupted) delay = .22;
      return;
    }

    elapsed += dt;
    if (follower) {
      const order = g.input.order;
      if (waiting > 4 || (!waiting && (elapsed > 5 || pip.stuckT > .65)) ||
          distance(P.pos, want) > 6.8 || (order && (distance(order, target.at) > 3.2 || distance(order, want) < 1.1))) cancel();
    } else {
      // Pip is the player now. Only her eyes and head check his place.
      // Follow the empty seat up, hesitate, then glance down again.
      const { at, pitch } = target;
      if (elapsed > 1.82 || distance(pip.pos, at) > 4.4 || (glance && (pip.lookTarget !== glance ||
          glance.x !== at.x || glance.z !== at.z || pip.anim.headLean !== tilt))) return cancel();
      pip.lookAtPoint(at.x, at.z, elapsed < .26 ? .28 : elapsed < 1.36 ? pitch : pitch + .19);
      tilt = elapsed > .26 && elapsed < 1.22 ? .17 : 0;
      pip.anim.headLean = tilt;
      glance = pip.lookTarget;
    }
  }

  return {
    learn, learnKick, lesson, visits, notes, say, record, cancel, update,
    springSeat: id => g.save.chapterId === 'spring' && !lesson('seat') ? springSeats[id] : null,
    reset() { cancel(); remembered = null; delay = 0; },
    get active() { return !!target; },
    get returning() { return !!target && openingRun && waiting < 1.5; },
    get target() { return target?.id || null; },
  };
}
