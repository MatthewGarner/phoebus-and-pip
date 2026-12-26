// Debug-only tests for Autumn (stage A: the opening to the shed door). Loaded with tests.js under ?debug.
import * as THREE from 'three';
import { state } from './state.js';
import { LAYOUT } from '../world/layout.js';
import { createSave } from './save.js';
import { momentIds } from './register.js';
import { SEARCH_IDS, searchedCount } from './scriptsAutumn.js';
import { ROUTE_GARDEN, ROUTE_ALLOT, routeOf } from './autumnB.js';

const tick = () => new Promise((r) => setTimeout(r, 0));
async function runFor(g, sec, until) {
  for (let t = 0; t < sec; t += 1 / 30) {
    g._step(1 / 30);
    await tick();
    if (until && until()) return true;
  }
  return false;
}
const noCss = () => {
  if (document.getElementById('auTestCss')) return;
  const st = document.createElement('style');
  st.id = 'auTestCss';
  st.textContent = '*{transition:none!important;animation-duration:0s!important}.debug{display:none!important}';
  document.head.appendChild(st);
};
const SETS = { beside: { beside: 6, ahead: 1, pace: 1 }, ahead: { beside: 1, ahead: 6, pace: 1 }, pace: { beside: 1, ahead: 1, pace: 6 } };

/**
 * Plays the whole of Autumn with real taps (pointer events at the projected screen point; a tap on the ground toward a thing that is off
 * the screen), from the chapter card to the end card, visiting his places in the given order. Each route: { style, order, song, wobble,
 * weave }: `song` the seconds the finger is held on each try of the Song toy (a short one first is "mine", and it tries again);
 * `wobble` wiggles the finger; `weave` how the legs are led: 'steady' (a little ahead of them), 'rush' (far ahead: they stop, and she
 * has to go back for them), 'dawdle' (she hangs about by their feet for a while before every few steps).
 */
export async function autumnRouteTest(g, routes = null) {
  noCss();
  routes ||= [
    { style: 'beside', order: [], song: [2.6], weave: 'steady' },
    { style: 'beside', answers: { catflap: 'pace', sprinkler: 'ahead' }, order: ['bench', 'flagstone', 'greenhouse', 'catmintPatch'], song: [0.4, 0.6], weave: 'steady' },
    { style: 'ahead', order: ['laundryBasket', 'box', 'compostHeap', 'henRun', 'scarecrow', 'catmintPatch', 'greenhouse', 'bench', 'flagstone'], song: [1.8], wobble: true, weave: 'rush' },
    { style: 'pace', order: ['flagstone', 'scarecrow', 'henRun', 'compostHeap'], song: [3.6], weave: 'dawdle' },
  ];
  const fails = [];
  const rows = [];
  const prevPaused = g.paused;
  g.paused = true;
  const canvas = g.input.canvas;
  const tapScreen = (x, y) => {
    const r = canvas.getBoundingClientRect();
    const o = { clientX: r.left + x, clientY: r.top + y, pointerId: 1, pointerType: 'touch', button: 0, bubbles: true };
    canvas.dispatchEvent(new PointerEvent('pointerdown', o));
    window.dispatchEvent(new PointerEvent('pointerup', o));
  };
  const v = new THREE.Vector3();
  const onScreen = (x, y, z) => {
    v.set(x, y, z).project(g.camera);
    return v.z < 1 && Math.abs(v.x) < 0.9 && v.y < 0.8 && v.y > -0.88;
  };
  /** a real tap toward (x, z): on it if it is on the screen, otherwise on the ground part of the way there */
  const tapToward = (x, z, y = 0.3) => {
    if (onScreen(x, y, z)) return g.input.tapWorld(x, z, y);
    const P = g.player.pos;
    for (const f of [0.6, 0.4, 0.25, 0.12]) {
      const tx = P.x + (x - P.x) * f;
      const tz = P.z + (z - P.z) * f;
      if (!onScreen(tx, 0, tz)) continue;
      const sq = g.hotspots.project({ x: tx, y: 0, z: tz, r: 0.1 }, {});
      if (sq && g.hotspots.pick(sq.sx, sq.sy)) continue; // (a thing is under that spot: a tap there would open its ring)
      return g.input.tapWorld(tx, tz, 0);
    }
    const f = Math.min(1, 3 / Math.max(0.01, Math.hypot(x - P.x, z - P.z)));
    g.input.orderGround(P.x + (x - P.x) * f, P.z + (z - P.z) * f); // (the walk a tap on open ground would have asked for)
    return null;
  };
  for (const R of routes) {
    const row = { style: R.style, order: R.order.join(' '), beats: [], checked: [], moments: [], errors: [], seconds: 0 };
    rows.push(row);
    try {
      localStorage.clear();
    } catch (e) { /* */ }
    g.save.load();
    g.moments.disabled = false;
    g.startChapter('autumn', { title: true });
    state.tally = { ...SETS[R.style] };
    state.lastStyle = R.style;
    state.answers = { catflap: R.style, sprinkler: R.style, fence: R.style, song: R.style, ...R.answers };
    const thresholds = g.chapterDef.story.main.thresholds;
    const expected = [
      thresholds.doorstep[state.answers.catflap][0],
      thresholds.lawn[state.answers.sprinkler][0],
      thresholds.fence[state.answers.fence][0],
    ];
    if (R.from) {
      // (a stage-B-only run: straight to that beat)
      await runFor(g, 0.3);
      g.resumeBeat(R.from);
    }
    const errs = [];
    const onErr = (e) => errs.push(String(e.error ? e.error.stack || e.error : e.message || e));
    window.addEventListener('error', onErr);
    const origErr = console.error;
    console.error = (...a) => {
      errs.push(a.map((x) => String((x && x.stack) || x)).join(' ').slice(0, 400));
      origErr(...a);
    };
    g.clip = { rows: {}, frames: 0, seats: {} };
    let T = 0;
    let last = '';
    let pending = R.order.slice();
    let heardWhen = null;
    let tapCool = 0;
    let lastPos = null;
    let stuckT = 0;
    let songF = null;
    let songTry = 0;
    let dawdle = 0;
    let weaveTaps = 0;
    const RG = routeOf(ROUTE_GARDEN);
    const RA = routeOf(ROUTE_ALLOT);
    row.songs = [];
    try {
      while (T < 1600) {
        g._step(1 / 30);
        await tick();
        T += 1 / 30;
        tapCool -= 1 / 30;
        if (state.beat !== last) {
          last = state.beat;
          row.beats.push(state.beat);
          if (/^5 heard/.test(state.beat) && heardWhen === null) heardWhen = { checked: searchedCount(), area: g.area };
        }
        if (g.mode === 'end') break;
        const d = g.ui.dialogue;
        if (d.visible && (d.state === 'typing' || d.state === 'waiting')) {
          if (d.cur === expected[0]) expected.shift();
          if (tapCool <= 0) {
            d.advance();
            tapCool = d.state === 'typing' ? 0.05 : 0.5;
          }
          continue;
        }
        // the Song toy: a scripted finger, held for this route's time on each try (and wiggled for the wobble)
        if (g.toys.busy && /^8/.test(state.beat)) {
          if (songF === null) {
            songF = { t: 0, hold: (R.song || [1.6])[Math.min(songTry, (R.song || [1.6]).length - 1)], up: false };
            songTry++;
            row.songs.push(songF.hold);
            g.toys.fake.down();
          } else if (!songF.up) {
            songF.t += 1 / 30;
            if (R.wobble) g.toys.fake.move(Math.sin(songF.t * 20) * 40);
            if (songF.t >= songF.hold) {
              songF.up = true;
              g.toys.fake.up();
            }
          }
          continue;
        }
        if (songF && !g.toys.busy) songF = null;
        // the Weave: lead the legs (or rush off, or dawdle), and go back for them when they stop
        const Bw = g.autumnB && g.autumnB.weave;
        if (/^(9|11) weave/.test(state.beat) && Bw && !Bw.done && g.mode === 'play' && !g.stage.busy && !Bw.busy) {
          if (tapCool > 0) continue;
          const Hm = g.human;
          const RR = Bw.leg === 'garden' ? RG : RA;
          tapCool = 0.9;
          // (a tap on open ground: if a thing, or Pip herself, is under that spot, the walk such a tap asks for)
          const tapGround = (x, z) => {
            const sq = onScreen(x, 0, z) ? g.hotspots.project({ x, y: 0, z, r: 0.1 }, {}) : null;
            if (sq && !g.hotspots.pick(sq.sx, sq.sy)) g.input.tapWorld(x, z, 0);
            else g.input.orderGround(x, z);
          };
          if (Bw.mode === 'stopped') {
            // one tap on their legs, from wherever she is: she goes back and weaves
            if (!g.input.tapWorld(Hm.pos.x, Hm.pos.z, 0.45)) tapGround(Hm.pos.x + Math.sin(Hm.pos.heading) * 0.95, Hm.pos.z + Math.cos(Hm.pos.heading) * 0.95);
            continue;
          }
          weaveTaps++;
          if (R.weave === 'dawdle' && weaveTaps % 4 === 0 && dawdle < 9) {
            dawdle += 0.9; // (hanging about by their feet: no tap)
            continue;
          }
          dawdle = 0;
          const sP = RR.project(g.player.pos.x, g.player.pos.z).s;
          const p = RR.at(R.weave === 'rush' ? Bw.s + 7.5 : Math.max(Bw.s + 2.6, sP + 1.2));
          tapGround(p.x, p.z);
          continue;
        }
        // the run back: in the allotments, the paw is by the hole; beside it, the hole itself
        if (/^7/.test(state.beat) && g.area === 'allot' && g.mode === 'play' && Math.hypot(g.player.pos.x - LAYOUT.hole.x, g.player.pos.z - (LAYOUT.hole.z + 1.3)) < 1.5 && tapCool <= 0) {
          const hole = g.hotspots.collect().find((q) => q.id === 'knothole');
          if (hole) g.input.tapWorld(hole.x, hole.z, hole.y);
          tapCool = 1;
          continue;
        }
        if (g.mode === 'tap' && tapCool <= 0) {
          tapScreen(innerWidth * 0.5, innerHeight * 0.45);
          tapCool = 1;
          continue;
        }
        if (g.verbs.isOpen && tapCool <= 0) {
          const b = document.querySelector('.verbring .verb[data-verb="look"]');
          if (b) b.click();
          tapCool = 0.6;
          continue;
        }
        if (g.mode !== 'play' || g.stage.busy || (g.moments && g.moments.busy) || tapCool > 0) continue;
        // stuck: nothing has moved for a long while with an order out
        const P = g.player.pos;
        if (lastPos && Math.hypot(P.x - lastPos.x, P.z - lastPos.z) < 0.01 && g.input.order) stuckT += 1 / 30;
        else stuckT = 0;
        lastPos = { x: P.x, z: P.z };
        if (g.input.order && stuckT < 3) continue;
        tapCool = 0.4;
        const pip = g.player === g.pip;
        pending = pending.filter((id) => !(state.flags.searched || {})[id]);
        // Phoebus's walk, and the thresholds and the shed: the glowing paw, or the hole
        const placesHere = pip && state.flags.doorstepDone ? pending.filter((id) => (g.hotspots.items.find((q) => q.id === id) || {}).area === (g.area === 'allot' ? 'allot' : undefined)) : [];
        const wantArea = pending.length ? ((g.hotspots.items.find((q) => q.id === pending[0]) || {}).area === 'allot' ? 'allot' : 'garden') : null;
        if (pip && pending.length && /^(3|4|5)/.test(state.beat) && (placesHere.length || wantArea === g.area) && !(state.beat.startsWith('3') && wantArea === 'allot')) {
          const id = pending.find((q) => placesHere.includes(q)) || pending[0];
          const e = g.hotspots.collect().find((q) => q.id === id);
          if (e) {
            const close = Math.hypot(e.x - P.x, e.z - P.z) < 3.2;
            v.set(e.x, e.y, e.z).project(g.camera);
            const inCanvas = v.z < 1 && Math.abs(v.x) < 0.97 && Math.abs(v.y) < 0.97;
            // (a big thing whose middle is just off the edge: a finger taps the part of it that is on the screen)
            const sp = g.hotspots.project(e, {});
            const ex = sp ? Math.max(24, Math.min(innerWidth - 24, sp.sx)) : 0;
            const ey = sp ? Math.max(90, Math.min(innerHeight - 24, sp.sy)) : 0;
            const edge = sp && close && Math.hypot(ex - sp.sx, ey - sp.sy) < sp.rpx * 0.8 && (g.hotspots.pick(ex, ey) || {}).id === id;
            if ((Math.hypot(e.x - P.x, e.z - P.z) < 9 && onScreen(e.x, e.y, e.z)) || (close && inCanvas)) {
              g.input.tapWorld(e.x, e.z, e.y);
              tapCool = 0.6;
            } else if (edge) {
              tapScreen(ex, ey);
              tapCool = 0.6;
            } else tapToward(e.x, e.z, 0);
            continue;
          }
        }
        // a place on the other side of the fence (after the fence): the hole
        if (pip && pending.length && wantArea && wantArea !== g.area && state.flags.fenceDone) {
          const hole = g.hotspots.collect().find((q) => q.id === 'knothole');
          if (hole && onScreen(hole.x, hole.y, hole.z)) g.input.tapWorld(hole.x, hole.z, hole.y);
          else tapToward(LAYOUT.hole.x, g.area === 'allot' ? 13.0 : 10.9, 0);
          continue;
        }
        // otherwise the story: the glowing paw (the hole, when the paw is on it and she or he is beside it)
        if (g.area === 'garden' && parseInt(state.beat, 10) < 7 && (pip ? state.flags.fenceDone : true) && Math.hypot(P.x - LAYOUT.hole.x, P.z - (LAYOUT.hole.z - 1.3)) < 1.4) {
          const hole = g.hotspots.collect().find((q) => q.id === 'knothole');
          if (hole) g.input.tapWorld(hole.x, hole.z, hole.y);
          continue;
        }
        const gp = g.goal.pos;
        if (gp) {
          // the paw itself if a tap there lands on it (and not on a thing beside it), otherwise the ground toward it
          const ge = g.hotspots.collect().find((q) => q.id === 'goal');
          const sp = ge && g.hotspots.project(ge, {});
          const hit = sp && sp.sx > 20 && sp.sx < innerWidth - 20 && sp.sy > 80 && sp.sy < innerHeight - 30 ? g.hotspots.pick(sp.sx, sp.sy) : null;
          if (hit && hit.id === 'goal') g.input.tapWorld(ge.x, ge.z, ge.y);
          else {
            const P2 = g.player.pos;
            const dd = Math.hypot(gp.x - P2.x, gp.z - P2.z);
            const f = Math.min(1, 3.0 / Math.max(dd, 0.01));
            const tx = P2.x + (gp.x - P2.x) * f;
            const tz = P2.z + (gp.z - P2.z) * f;
            const sq = g.hotspots.project({ x: tx, y: 0, z: tz, r: 0.1 }, {});
            const other = sq ? g.hotspots.pick(sq.sx, sq.sy) : null;
            if (sq && !other && onScreen(tx, 0, tz)) g.input.tapWorld(tx, tz, 0);
            else g.input.orderGround(tx, tz); // (a thing is under that spot: the walk the tap would have asked for)
          }
        }
      }
    } finally {
      window.removeEventListener('error', onErr);
      console.error = origErr;
    }
    row.seconds = +T.toFixed(0);
    row.checked = Object.keys(state.flags.searched || {});
    row.moments = Object.keys(state.moments).filter((k) => state.moments[k]);
    row.errors = errs.slice(0, 3);
    row.heardAt = heardWhen;
    const rs = Object.values(g.clip.rows);
    const mx = (k) => Math.max(0, ...rs.map((r) => r[k] || 0));
    row.pipScenery = +mx('pipScenery').toFixed(3);
    row.phoebusScenery = +mx('phoebusScenery').toFixed(3);
    row.catCat = +mx('catCat').toFixed(3);
    row.catRows = rs.filter((r) => (r.catCat || 0) > 0.02).map((r) => ({ beat: r.beat, cc: +r.catCat.toFixed(3), who: r.who.catCat, dbg: r.dbgCC && { mode: r.dbgCC.mode, stage: r.dbgCC.stage, t: r.dbgCC.t, kinds: r.dbgCC.a + '/' + r.dbgCC.b, ph: r.dbgCC.ph, pp: r.dbgCC.pp } }));
    row.sink = +mx('sink').toFixed(3);
    row.worst = rs.filter((r) => (r.pipScenery || 0) > 0.02 || (r.phoebusScenery || 0) > 0.02).map((r) => ({ beat: r.beat, pip: +r.pipScenery.toFixed(3), ph: +r.phoebusScenery.toFixed(3), who: r.who, dbg: r.dbgpipScenery || r.dbgphoebusScenery }));
    g.clip = null;
    const card = document.querySelector('.endcard');
    row.card = card ? card.innerText.replace(/\n+/g, ' | ') : '';
    const tag = R.style + ' (' + R.order[0] + '...)';
    const wv = g.autumnB && g.autumnB.weave;
    row.weave = wv ? { leg: wv.leg, stops: wv.stops, rubs: wv.rubs } : null;
    row.weaveLog = g.autumnB && g.autumnB.weaveLog ? g.autumnB.weaveLog.slice() : null;
    // rushing is not punished: a careless player loses them two or three times on the whole route at most
    if (row.weaveLog) {
      const stops = row.weaveLog.reduce((a, w) => a + w.stops, 0);
      row.weaveStops = stops;
      if (stops > 3) fails.push(`${R.style} (${R.weave}): the legs stopped ${stops} times on the Weave (want 3 at most)`);
    }
    const want = ['opening', '0 walk', '1 door', '2 bed', '2 doorstep', '3 garden', '3 lawn', '3 fence', '4 search', '5 heard', '6 shed door', '7 run back', '8 song', '9 weave', '10 gate', '10 shed inside', '11 weave', '12 out', '13 walk home', '14 ending', '15 end card'];
    for (const n of want) if ((!R.from || parseInt(n, 10) >= R.from) && !row.beats.some((b) => b.startsWith(n))) fails.push(`${tag}: never reached ${n}`);
    if (g.mode !== 'end') fails.push(`${tag}: did not reach the end card (at ${state.beat}, ${row.seconds}s)`);
    if (!/End of Autumn/.test(row.card)) fails.push(`${tag}: no "End of Autumn" card: ${row.card}`);
    if (!/Winter/.test(row.card)) fails.push(`${tag}: the end card does not name Winter`);
    {
      // (Winter is built: the end card offers it)
      const cb = document.querySelector('.endcard .cont-ch');
      if (!cb || cb.style.display === 'none' || !/Winter/.test(cb.textContent)) fails.push(`${tag}: no Continue into Winter on the end card`);
    }
    if (!R.from && expected.length) fails.push(tag + ': missing memory ' + expected[0].text);
    if (!R.from && (!heardWhen || (!R.order.length && heardWhen.checked !== 0) || heardWhen.area !== 'allot')) fails.push(`${tag}: heard came at ${JSON.stringify(heardWhen)} (expected the shed in the allotments without a search quota)`);
    if (!R.from) for (const id of R.order) if (!(state.flags.searched || {})[id]) fails.push(`${tag}: ${id} was never checked`);
    if (!R.from && !state.moments.owl) fails.push(`${tag}: the owl never came`);
    if (R.order.length === SEARCH_IDS.length && !state.moments.everyPlace) fails.push(`${tag}: all nine checked but no "Everywhere he'd be"`);
    if (errs.length) fails.push(`${tag}: errors: ${errs[0].slice(0, 200)}`);
    if (row.pipScenery > 0.02 || row.phoebusScenery > 0.02) fails.push(`${tag}: scenery penetration pip ${row.pipScenery} / phoebus ${row.phoebusScenery}`);
    if (row.catCat > 0.02) fails.push(`${tag}: the cats overlap ${row.catCat}`);
  }
  g.paused = prevPaused;
  return { failures: fails.length, fails, rows };
}

/** Autumn's moments through their real triggers: each plays once, counts once, and the conker stays with her */
export async function autumnMomentTest(g) {
  noCss();
  const fails = [];
  const out = {};
  const prevPaused = g.paused;
  g.paused = true;
  const dlg = g.ui.dialogue;
  const drain = async (sec, until) => {
    for (let t = 0; t < sec; t += 1 / 30) {
      g._step(1 / 30);
      await tick();
      if (dlg.visible && (dlg.state === 'typing' || dlg.state === 'waiting')) dlg.advance();
      if (until && until()) return true;
    }
    return false;
  };
  const verb = async (id, v) => {
    const e = g.hotspots.collect().find((q) => q.id === id);
    if (!e) return fails.push('no hotspot ' + id);
    g.verbs.choose(v, { x: e.x, y: e.y, z: e.z, r: e.r, id: e.id, label: e.label, def: e.def, key: e.key });
    let seen = false;
    await drain(40, () => {
      if (g.stage.busy) seen = true;
      return seen && !g.stage.busy && g.mode === 'play';
    });
  };
  try {
    localStorage.clear();
  } catch (e) { /* */ }
  g.save.load();
  g.startChapter('autumn');
  await runFor(g, 0.3);
  out.ids = momentIds();
  if (out.ids.length !== 6) fails.push('Autumn should count six moments: ' + out.ids.join(','));
  // the garden: beat 3, Pip free. First across the lawn's edge (its threshold plays), then the middle of the lawn (the owl)
  g.resumeBeat(3);
  await drain(2);
  g.player.setPos(0.2, -2.6, 0);
  g.cam.snap();
  await drain(30, () => state.flags.lawnDone && g.mode === 'play' && !dlg.visible);
  g.player.setPos(0.4, 1.4, 0);
  g.cam.snap();
  const owl = await drain(12, () => !!state.moments.owl);
  if (!owl) fails.push('the owl did not come on the lawn');
  await drain(30, () => g.mode === 'play' && !g.moments.busy && !dlg.visible);
  const seq = [['puddle', 'look', 'busyCat'], ['leafPile', 'kick', 'leaves'], ['conker', 'look', 'theConker']];
  for (const [id, v, m] of seq) {
    await verb(id, v);
    if (!state.moments[m]) fails.push(`${v} ${id}: the moment ${m} was not found`);
  }
  out.conker = { carried: g.autumnGarden.conker.state.state, flag: !!state.flags.pipKeepsConker, hotspot: !!g.hotspots.collect().find((q) => q.id === 'conker') };
  if (out.conker.carried !== 'carried' || !out.conker.flag || out.conker.hotspot) fails.push('the conker is not with her: ' + JSON.stringify(out.conker));
  // the same again: nothing new is counted
  const n0 = Object.keys(state.moments).length;
  await verb('puddle', 'look');
  await verb('leafPile', 'kick');
  if (Object.keys(state.moments).length !== n0) fails.push('a moment counted twice');
  // the scarecrow and every place: the allotments, beat 4
  g.resumeBeat(4);
  await drain(1.5);
  state.flags.searched = { flagstone: true, bench: true, box: true, laundryBasket: true, greenhouse: true, compostHeap: true, henRun: true, catmintPatch: true };
  g.stopChapter(); // (heard would come first: this is the moments, not the story)
  g.input.onHotspot = g.input.onHotspot || null;
  await verb('scarecrow', 'look');
  if (!state.moments.pastTheScarecrow) fails.push('Look at the scarecrow: no "No feet"');
  out.searched = searchedCount();
  // (everyPlace is the chapter's own: run beat 4 again with all nine checked)
  g.resumeBeat(4);
  const ev = await drain(20, () => !!state.moments.everyPlace);
  if (!ev) fails.push('all nine places checked and no "Everywhere he\'d be"');
  await drain(20, () => g.mode === 'play' && !g.moments.busy && !dlg.visible);
  out.found = Object.keys(state.moments).filter((k) => state.moments[k]);
  g.paused = prevPaused;
  return { failures: fails.length, fails, out };
}

/** Autumn's save: every beat 0..14 resumes where it should, as the right cat, with the places checked and the conker kept */
export async function autumnSaveTest(g) {
  const fails = [];
  const points = [];
  const mem = {};
  const mock = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => (mem[k] = String(v)), removeItem: (k) => delete mem[k] };
  const real = g.save;
  const sv = createSave(g, mock);
  g.save = sv;
  const want = { 0: /^opening/, 1: /^1 door/, 2: /^2 bed/, 3: /^3 garden/, 4: /^4 search/, 5: /^5 heard/, 6: /^6 shed door/, 7: /^7 run back/, 8: /^8 song/, 9: /^9 weave/, 10: /^10 (gate|shed inside)/, 11: /^11 weave/, 12: /^12 out/, 13: /^13 walk home/, 14: /^14 ending/ };
  const allotAt = (b) => b === 1 || (b >= 4 && b <= 7) || (b >= 11 && b <= 13);
  try {
    for (let beat = 0; beat <= 14; beat++) {
      sv.clear();
      g.startChapter('autumn');
      await runFor(g, 0.2);
      state.tally = { beside: 1, ahead: 4, pace: 1 };
      state.register = beat >= 3 ? { leafPile: true } : {};
      state.moments = beat >= 4 ? { busyCat: true, owl: true } : {};
      state.flags.searched = beat >= 4 ? { bench: true, greenhouse: true } : {};
      state.flags.pipKeepsConker = beat >= 4;
      state.flags.phoebusKeepsLeaf = true;
      sv.beat(beat);
      // a new session: load, then Continue
      sv.load();
      const sum = sv.summary();
      if (!sum || sum.chapter !== 'autumn' || sum.beat !== beat) fails.push(`@${beat}: resume point is ${JSON.stringify(sum)}`);
      g.stopChapter();
      g.continueSaved();
      await runFor(g, 1.5);
      const row = { beat, stateBeat: state.beat, player: g.player === g.pip ? 'pip' : 'phoebus', phoebusShown: g.phoebus.root.visible, pipShown: g.pip.root.visible, area: g.area, searched: Object.keys(state.flags.searched || {}).join(','), conker: g.autumnGarden.conker.state.state, register: Object.keys(state.register).join(','), leaf: g.autumnGarden.bed.leaf.visible };
      points.push(row);
      if (!want[beat].test(state.beat)) fails.push(`@${beat}: the chapter is at "${state.beat}"`);
      const asPip = beat >= 2;
      if (row.player !== (asPip ? 'pip' : 'phoebus')) fails.push(`@${beat}: playing as ${row.player}`);
      if (asPip && row.phoebusShown && beat < 12) fails.push(`@${beat}: Phoebus is in the world`);
      if (beat >= 13 && !row.phoebusShown) fails.push(`@${beat}: Phoebus is not back`);
      if (beat >= 9 && beat <= 13 && !g.human.shown) fails.push(`@${beat}: the human is not out`);
      if (beat >= 9 && beat <= 13 && !g.torch.held) fails.push(`@${beat}: no torch`);
      if (!asPip && row.pipShown) fails.push(`@${beat}: Pip is in the world during his minute`);
      if (beat >= 4 && row.searched !== 'bench,greenhouse') fails.push(`@${beat}: places checked came back as "${row.searched}"`);
      if (beat >= 4 && beat < 14 && row.conker !== 'carried') fails.push(`@${beat}: the conker is ${row.conker}`); // (in the bed scene it is put down beside the bed)
      if (beat >= 3 && row.register !== 'leafPile') fails.push(`@${beat}: Register came back as "${row.register}"`);
      if (beat >= 4 && !(state.moments.busyCat && state.moments.owl)) fails.push(`@${beat}: moments lost`);
      if (beat === 2 && !row.leaf) fails.push('@2: the leaf from the summer is not in the bed');
      if (allotAt(beat) !== (g.area === 'allot')) fails.push(`@${beat}: in the ${g.area}`);
    }
  } finally {
    g.save = real;
  }
  return { failures: fails.length, fails, points };
}

/** shotTest cases for Autumn's close shots: { name, run(g) } where run returns watchHeads' result (tests.js passes its helpers in) */
export function autumnShotCases({ watchHeads, verbOn, sceneDone }) {
  const pipOnly = (g) => () => [g.player].filter((c) => c.root.visible);
  // (an insert, a frame on purpose without a whole head in it, and the one frame of a cut while the camera lands: not judged)
  const skip = (g) => g.cam.insert || g.time < (g.cam.insertHold || 0);
  const at = (beat, style = 'beside') => async (g) => {
    try {
      localStorage.clear();
    } catch (e) { /* */ }
    g.save.load();
    g.startChapter('autumn');
    await runFor(g, 0.3);
    state.tally = { ...SETS[style] };
    state.answers = { catflap: style, sprinkler: style, fence: style, song: style };
    if (beat) g.resumeBeat(beat);
    await runFor(g, 0.3);
  };
  const cases = [];
  cases.push({ name: 'autumn opening (Phoebus)', run: (g) => watchHeads(g, { from: /getting careless/, until: () => g.mode === 'play', cats: pipOnly(g), setup: () => at(0)(g), maxSec: 120 }) });
  cases.push({ name: 'autumn door (the shelf)', run: (g) => watchHeads(g, { from: /^Mine/, until: () => /wind gets up/.test((g.ui.dialogue.cur || {}).text || ''), cats: pipOnly(g), setup: () => at(1)(g), maxSec: 120 }) });
  cases.push({ name: 'autumn bed', run: (g) => watchHeads(g, { from: /always here by now/, until: () => g.mode === 'tap', cats: pipOnly(g), setup: () => at(2)(g), maxSec: 120 }) });
  for (const st of ['beside', 'ahead', 'pace']) {
    cases.push({
      name: 'autumn doorstep (' + st + ')',
      run: (g) =>
        watchHeads(g, {
          from: /walk where he'd|Race you to the water|Only the doorstep/,
          until: () => g.mode === 'play' || !g.ui.dialogue.visible,
          cats: pipOnly(g),
          maxSec: 150,
          setup: async () => {
            await at(2, st)(g);
            const t0 = g.time;
            await runFor(g, 120, () => {
              const d = g.ui.dialogue;
              if (/walk where he'd|Race you to the water|Only the doorstep/.test((d.visible && d.cur && d.cur.text) || '')) return true;
              if (d.visible && (d.state === 'typing' || d.state === 'waiting')) d.advance();
              if (g.mode === 'tap') {
                g.input.override && g.input.override();
              }
              return g.time - t0 > 110;
            });
          },
        }),
    });
  }
  const threshold = (name, pat, pos) => ({
    name,
    run: (g) =>
      watchHeads(g, {
        from: pat,
        until: () => g.mode === 'play' && !g.ui.dialogue.visible,
        cats: pipOnly(g),
        maxSec: 120,
        setup: async () => {
          await at(3)(g);
          if (name.includes('fence')) state.flags.lawnDone = true;
          g.input.orderGround(pos[0], pos[1]);
        },
      }),
  });
  cases.push(threshold('autumn lawn threshold', /dry side/, [0.2, -2.0]));
  cases.push({
    name: 'autumn fence threshold',
    run: (g) =>
      watchHeads(g, {
        from: /nobody gets left/,
        until: () => !g.ui.dialogue.visible, // (the line's shot: once it is read she goes through the hole on the play camera)
        cats: pipOnly(g),
        maxSec: 120,
        setup: async () => {
          await at(3)(g);
          g.player.setPos(0.4, -2.5, 0);
          await runFor(g, 40, () => {
            const d = g.ui.dialogue;
            if (d.visible && (d.state === 'typing' || d.state === 'waiting')) d.advance();
            return state.flags.lawnDone && g.mode === 'play' && !d.visible;
          });
          state.moments.owl = true; // (the owl is its own case)
          g.player.setPos(LAYOUT.hole.x - 0.3, LAYOUT.hole.z - 2.4, 0);
          g.cam.snap();
          g.input.orderGround(LAYOUT.hole.x, LAYOUT.hole.z - 1.35);
        },
      }),
  });
  cases.push({
    name: 'autumn owl',
    run: (g) =>
      watchHeads(g, {
        from: /in the pear tree says/,
        until: () => g.mode === 'play' && !g.ui.dialogue.visible && !!state.moments.owl,
        cats: pipOnly(g),
        maxSec: 120,
        setup: async () => {
          await at(3)(g);
          g.moments.disabled = false;
          g.player.setPos(0.4, -2.5, 0);
          await runFor(g, 40, () => {
            const d = g.ui.dialogue;
            if (d.visible && (d.state === 'typing' || d.state === 'waiting')) d.advance();
            return state.flags.lawnDone && g.mode === 'play' && !d.visible;
          });
          g.player.setPos(0.4, 1.6, 0);
          g.cam.snap();
        },
      }),
  });
  cases.push({
    name: 'autumn heard',
    run: (g) => watchHeads(g, { from: /very faintly/, until: () => g.mode === 'play', cats: pipOnly(g), setup: () => at(5)(g), maxSec: 60 }),
  });
  cases.push({
    name: 'autumn shed door and the blink',
    run: (g) => watchHeads(g, { from: /Ah\. Pip/, until: () => /6 shed door: end|7/.test(state.beat), cats: () => (skip(g) ? [] : pipOnly(g)()), setup: () => at(6)(g), maxSec: 300 }),
  });
  // ---- stage B's close shots ----
  const runThrough = (g, sec, stop) =>
    runFor(g, sec, () => {
      const d = g.ui.dialogue;
      if (stop && stop()) return true;
      if (d.visible && (d.state === 'typing' || d.state === 'waiting')) d.advance();
      return false;
    });
  const both = (g) => () => [g.pip, g.phoebus].filter((c) => c.root.visible);
  cases.push({ name: 'autumn song at the back door', run: (g) => watchHeads(g, { from: /not begging/, until: () => /^9/.test(state.beat), cats: pipOnly(g), setup: () => at(8)(g), maxSec: 120 }) });
  cases.push({
    name: 'autumn gate',
    run: (g) => watchHeads(g, { from: /Not the allotments/, until: () => /shed inside/.test(state.beat), cats: pipOnly(g), setup: () => at(10)(g), maxSec: 60 }),
  });
  cases.push({
    name: 'autumn shed inside (Phoebus)',
    run: (g) => watchHeads(g, { from: /entirely my shed/, until: () => /gate: open/.test(state.beat), cats: () => (skip(g) || !g.phoebus.root.visible || g.ui.fadeLevel > 0.5 ? [] : [g.phoebus]), setup: () => at(10)(g), maxSec: 150 }),
  });
  cases.push({
    name: 'autumn out (the reunion)',
    run: (g) => watchHeads(g, { from: /how long have you been in there/, until: () => /^13/.test(state.beat), cats: () => (skip(g) ? [] : g.cam.only ? g.cam.only.filter((c) => c.root.visible) : both(g)()), setup: () => at(12)(g), maxSec: 150 }),
  });
  cases.push({
    name: 'autumn ending (the bed)',
    run: (g) => watchHeads(g, { from: /The fluffy bed/, until: () => /^15/.test(state.beat) || g.ui.dialogue.visible === false && /^14/.test(state.beat) && g.time > 0 && !g.autumnB.endingOn, cats: () => (skip(g) ? [] : both(g)()), setup: () => at(14)(g), maxSec: 150 }),
  });
  void runThrough;
  for (const id of SEARCH_IDS) {
    cases.push({
      name: 'autumn place: ' + id,
      run: async (g) => {
        const garden = ['flagstone', 'bench', 'box', 'laundryBasket'].includes(id);
        await at(garden ? 3 : 4)(g);
        g.stopChapter();
        g.watchers.length = 0;
        g.ui.dialogue.hide();
        g.setMode('play');
        state.flags.searched = {};
        await runFor(g, 0.5);
        const done = sceneDone(g);
        return watchHeads(g, { from: /./, until: done, cats: () => (skip(g) ? [] : pipOnly(g)()), maxSec: 90, setup: () => verbOn(g, id, 'look') });
      },
    });
  }
  return cases;
}
