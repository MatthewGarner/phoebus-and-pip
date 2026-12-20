// Debug-only tests for Winter (stage A: the opening to the seam before `blanket`). Loaded with tests.js under ?debug.
import * as THREE from 'three';
import { state } from './state.js';
import { LAYOUT } from '../world/layout.js';
import { createSave } from './save.js';
import { momentIds } from './register.js';
import { SPOT_IDS } from './hotspotsWinter.js';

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
  if (document.getElementById('wiTestCss')) return;
  const st = document.createElement('style');
  st.id = 'wiTestCss';
  st.textContent = '*{transition:none!important;animation-duration:0s!important}.debug{display:none!important}';
  document.head.appendChild(st);
};
const SETS = { beside: { beside: 6, ahead: 1, pace: 1 }, ahead: { beside: 1, ahead: 6, pace: 1 }, pace: { beside: 1, ahead: 1, pace: 6 } };
const fresh = async (g, beat = 0, style = 'beside') => {
  try {
    localStorage.clear();
  } catch (e) { /* */ }
  g.save.load();
  g.startChapter('winter');
  state.tally = { ...SETS[style] };
  state.lastStyle = style;
  state.answers = { catflap: style };
  await runFor(g, 0.3);
  if (beat) g.resumeBeat(beat);
  await runFor(g, 0.3);
};

/**
 * Plays Winter's stage A with real taps (pointer events at projected screen points, the verb ring's own buttons), from the chapter card
 * to the seam card, in each style; the hunt tests the places in the given order (a place in the other part of the map: the hole first).
 * Records how Pip led: how often she was ahead of him, how often she stopped to look back, how often she came back for him.
 */
export async function winterRouteTest(g, routes = null) {
  noCss();
  routes ||= [
    { style: 'beside', order: ['underShed', 'behindButt', 'greenhouse', 'compostHeap'], mouse: true, kept: true },
    { style: 'ahead', catflap: 'beside', order: ['compostHeap'], mouse: false, kept: false },
    { style: 'pace', order: ['behindButt', 'greenhouse', 'underShed', 'compostHeap'], wander: true, mouse: true, kept: false },
  ];
  const fails = [];
  const rows = [];
  const prevPaused = g.paused;
  g.paused = true;
  const canvas = g.input.canvas;
  const v = new THREE.Vector3();
  const onScreen = (x, y, z) => {
    v.set(x, y, z).project(g.camera);
    return v.z < 1 && Math.abs(v.x) < 0.9 && v.y < 0.8 && v.y > -0.88;
  };
  const tapScreen = (x, y) => {
    const r = canvas.getBoundingClientRect();
    const o = { clientX: r.left + x, clientY: r.top + y, pointerId: 1, pointerType: 'touch', button: 0, bubbles: true };
    canvas.dispatchEvent(new PointerEvent('pointerdown', o));
    window.dispatchEvent(new PointerEvent('pointerup', o));
  };
  const tapToward = (x, z) => {
    const P = g.player.pos;
    for (const f of [1, 0.6, 0.4, 0.25]) {
      const tx = P.x + (x - P.x) * f;
      const tz = P.z + (z - P.z) * f;
      if (!onScreen(tx, 0, tz)) continue;
      const sq = g.hotspots.project({ x: tx, y: 0, z: tz, r: 0.1 }, {});
      if (sq && g.hotspots.pick(sq.sx, sq.sy)) continue;
      const r = g.input.tapWorld(tx, tz, 0);
      // (a tap that asked for a walk to where he already is: the walk the tap meant)
      const o = g.input.order;
      if (!o || Math.hypot(o.x - P.x, o.z - P.z) < 0.7) g.input.orderGround(tx, tz);
      return r;
    }
    const f = Math.min(1, 3 / Math.max(0.01, Math.hypot(x - P.x, z - P.z)));
    g.input.orderGround(P.x + (x - P.x) * f, P.z + (z - P.z) * f);
    return null;
  };
  for (const R of routes) {
    const row = { style: R.style, order: R.order.join(' '), beats: [], tested: [], errors: [], seconds: 0, lead: { ahead: 0, behind: 0, frames: 0, waits: 0, calls: 0, cameBack: 0 } };
    rows.push(row);
    const errs = [];
    const onErr = (e) => errs.push(String(e.error ? e.error.stack || e.error : e.message || e));
    window.addEventListener('error', onErr);
    const origErr = console.error;
    console.error = (...a) => {
      errs.push(a.map((x) => String((x && x.stack) || x)).join(' ').slice(0, 400));
      origErr(...a);
    };
    try {
      localStorage.clear();
    } catch (e) { /* */ }
    g.save.load();
    g.moments.disabled = false;
    g.startChapter('winter', { title: true });
    state.tally = { ...SETS[R.style] };
    state.lastStyle = R.style;
    const catflap = R.catflap || R.style;
    state.answers = { catflap };
    const echo = g.chapterDef.story.main.conker.answer[catflap][0];
    // (what she carries over from the autumn: Mister Mouse, and whether she kept the conker)
    if (R.mouse) state.flags.pipCarriesMouse = true;
    else delete state.flags.pipCarriesMouse;
    if (R.kept) state.flags.pipKeepsConker = true;
    else delete state.flags.pipKeepsConker;
    g.clip = { rows: {}, frames: 0, seats: {} };
    const dlg0 = g.ui.dialogue;
    const origChoose = dlg0.choose.bind(dlg0);
    let lastOptions = null;
    dlg0.choose = (o) => {
      lastOptions = o;
      return origChoose(o);
    };
    row.choices = [];
    let T = 0;
    let last = '';
    let tapCool = 0;
    let pending = R.order.slice();
    let lastSub = '';
    let wanderDone = false;
    let lastPos = null;
    let stuckT = 0;
    try {
      while (T < 1500) {
        g._step(1 / 30);
        await tick();
        T += 1 / 30;
        tapCool -= 1 / 30;
        if (state.beat !== last) {
          last = state.beat;
          row.beats.push(state.beat);
        }
        if (g.mode === 'end') break;
        if (dlg0.visible && dlg0.cur === echo) row.heardEcho = true;
        // a choice (the blanket's): the one in this route's style, with a real tap on its button
        {
          const d = g.ui.dialogue;
          if (d.visible && d.state === 'choice' && tapCool <= 0) {
            const want = lastOptions ? lastOptions.findIndex((o) => o.style === R.style) : 0;
            const btn = d.choicesEl.querySelectorAll('button')[Math.max(0, want)];
            if (btn) {
              row.choices.push(lastOptions && lastOptions[Math.max(0, want)] ? lastOptions[Math.max(0, want)].style : '?');
              btn.click();
            }
            tapCool = 0.5;
            continue;
          }
        }
        // the Register's clue: only after a place tested that is not the heap
        if (/^3/.test(state.beat) && g.ui.book.isOpen && !row.clue) row.clue = { wrong: g.huntWrong || 0, heapTested: !!(state.flags.searched || {}).compostHeap, hl: !!document.querySelector('.book .hl, .hl') };
        // how she leads, while the player has him
        if (g.mode === 'play' && g.pipAI.enabled && g.pipAI.behavior === 'lead') {
          const L0 = g.pipAI.lead;
          const tgt = g.pipAI.leadTo && g.pipAI.leadTo();
          if (tgt && tgt.area === g.area) {
            row.lead.frames++;
            const dP = Math.hypot(tgt.x - g.phoebus.pos.x, tgt.z - g.phoebus.pos.z);
            const dQ = Math.hypot(tgt.x - g.pip.pos.x, tgt.z - g.pip.pos.z);
            // (ahead of him toward the place; or, where the place is toward the camera, out at his side and level with him or beyond:
            // she may not lead from between him and the lens)
            const cp = g.camera.position;
            const towardCam = (tgt.x - g.phoebus.pos.x) * (cp.x - g.phoebus.pos.x) + (tgt.z - g.phoebus.pos.z) * (cp.z - g.phoebus.pos.z) > 0;
            const side = Math.hypot(g.pip.pos.x - g.phoebus.pos.x, g.pip.pos.z - g.phoebus.pos.z) > 0.9;
            if (towardCam) row.lead.towardCam = (row.lead.towardCam || 0) + 1;
            const near2 = Math.hypot(g.pip.pos.x - g.phoebus.pos.x, g.pip.pos.z - g.phoebus.pos.z) < 2.2;
            if (dQ < dP - 0.2 || (towardCam && side && near2 && dQ < dP + 1.0)) row.lead.ahead++;
            else {
              row.lead.behind++;
              const sub = (L0 && L0.sub) || '?';
              (row.lead.behindBy ||= {})[sub] = ((row.lead.behindBy || {})[sub] || 0) + 1;
            }
          }
          if (L0 && L0.sub !== lastSub) {
            if (L0.sub === 'wait') row.lead.waits++;
            lastSub = L0.sub;
          }
        }
        const d = g.ui.dialogue;
        if (d.visible && (d.state === 'typing' || d.state === 'waiting')) {
          if (tapCool <= 0) {
            d.advance();
            tapCool = d.state === 'typing' ? 0.05 : 0.45;
          }
          continue;
        }
        if (g.verbs.isOpen && tapCool <= 0) {
          const want = /^3/.test(state.beat) ? 'sit' : 'look';
          const b = document.querySelector(`.verbring .verb[data-verb="${want}"]`) || document.querySelector('.verbring .verb[data-verb="look"]');
          if (b) b.click();
          tapCool = 0.6;
          continue;
        }
        if (g.mode !== 'play' || g.stage.busy || (g.moments && g.moments.busy) || tapCool > 0) continue;
        const P = g.player.pos;
        // (an order that has not moved him for a while: a player would tap again)
        if (g.input.order) {
          if (lastPos && Math.hypot(P.x - lastPos.x, P.z - lastPos.z) < 0.01) stuckT += 1 / 30;
          else stuckT = 0;
          lastPos = { x: P.x, z: P.z };
          if (stuckT < 3) continue;
          stuckT = 0;
          row.stuck = (row.stuck || 0) + 1;
          g.input.clear();
          // (a player whose tap has not moved him taps somewhere else first: a step back toward the middle of the lawn)
          if (row.stuck % 2) {
            g.input.orderGround(P.x * 0.7, P.z - 0.9);
            tapCool = 1.5;
            continue;
          }
        }
        tapCool = 0.5;
        // the wanderer: once, in the walk to the flagstone, he goes off the other way and waits (she should come back for him)
        if (R.wander && !wanderDone && state.beat === '0 walk' && P.z > -7.5) {
          wanderDone = true;
          g.input.orderGround(5.4, -3.0);
          // (the 22 seconds he stands over there, watched: she waits where she is, and calls him with a small meow; she does not come
          // back for him)
          const ai = g.pipAI;
          const call0 = ai._call;
          ai._call = (...a) => {
            row.lead.calls++;
            return call0.apply(ai, a);
          };
          let dMin = 1e9;
          let d0 = null;
          try {
            row.lead.wandered = true;
            for (let w = 0; w < 26; w += 1 / 30) {
              g._step(1 / 30);
              await tick();
              const dd = Math.hypot(g.pip.pos.x - g.phoebus.pos.x, g.pip.pos.z - g.phoebus.pos.z);
              if (w > 5) {
                if (d0 === null) d0 = dd;
                dMin = Math.min(dMin, dd);
              }
            }
          } finally {
            ai._call = call0;
          }
          if (d0 !== null && dMin < d0 - 2.0) row.lead.cameBack++;
          continue;
        }
        if (/^3 hunt/.test(state.beat)) {
          pending = pending.filter((id) => !(state.flags.searched || {})[id]);
          const id = pending[0];
          const def = g.hotspots.items.find((q) => q.id === id);
          const area = def && def.area === 'allot' ? 'allot' : 'garden';
          if (id && area !== g.area) {
            const hole = g.hotspots.collect().find((q) => q.id === 'knothole');
            if (hole && onScreen(hole.x, hole.y, hole.z) && Math.hypot(hole.x - P.x, hole.z - P.z) < 6) g.input.tapWorld(hole.x, hole.z, hole.y);
            else tapToward(LAYOUT.hole.x, g.area === 'allot' ? 13.0 : 10.6);
            continue;
          }
          const e = id && g.hotspots.collect().find((q) => q.id === id);
          if (e) {
            if (onScreen(e.x, e.y, e.z) && Math.hypot(e.x - P.x, e.z - P.z) < 9) g.input.tapWorld(e.x, e.z, e.y);
            else tapToward(e.x, e.z);
          }
          continue;
        }
        const gp = g.goal.pos;
        if (gp) {
          const ge = g.hotspots.collect().find((q) => q.id === 'goal');
          if (ge && onScreen(ge.x, ge.y, ge.z)) {
            const sp = g.hotspots.project(ge, {});
            const hit = sp ? g.hotspots.pick(sp.sx, sp.sy) : null;
            if (hit && hit.id === 'goal') tapScreen(sp.sx, sp.sy);
            else tapToward(gp.x, gp.z);
          } else tapToward(gp.x, gp.z);
        }
      }
    } finally {
      window.removeEventListener('error', onErr);
      console.error = origErr;
      dlg0.choose = origChoose;
    }
    row.seconds = +T.toFixed(0);
    row.tested = Object.keys(state.flags.searched || {});
    row.moments = Object.keys(state.moments).filter((k) => state.moments[k]);
    row.errors = errs.slice(0, 3);
    const rs = Object.values(g.clip.rows);
    const mx = (k) => Math.max(0, ...rs.map((r) => r[k] || 0));
    row.phoebusScenery = +mx('phoebusScenery').toFixed(3);
    row.pipScenery = +mx('pipScenery').toFixed(3);
    row.catCat = +mx('catCat').toFixed(3);
    row.worst = rs.filter((r) => (r.pipScenery || 0) > 0.02 || (r.phoebusScenery || 0) > 0.02).slice(0, 6).map((r) => ({ beat: r.beat, pip: +(r.pipScenery || 0).toFixed(3), ph: +(r.phoebusScenery || 0).toFixed(3), who: r.who, dbg: r.dbgpipScenery || r.dbgphoebusScenery }));
    row.catRows = rs.filter((r) => (r.catCat || 0) > 0.02).map((r) => ({ beat: r.beat, cc: +r.catCat.toFixed(3), who: r.who.catCat, line: r.dbgCCline, dbg: r.dbgCC && { ph: r.dbgCC.ph.map((v) => (typeof v === 'number' ? +v.toFixed(2) : v)), pp: r.dbgCC.pp.map((v) => (typeof v === 'number' ? +v.toFixed(2) : v)), mode: r.dbgCC.mode, noSep: r.dbgCC.noSep, stage: r.dbgCC.stage, t: r.dbgCC.t, kinds: r.dbgCC.a + '/' + r.dbgCC.b } }));
    g.clip = null;
    const card = document.querySelector('.finalcard');
    row.card = card ? card.innerText.replace(/\n+/g, ' | ').slice(0, 160) : '';
    row.unlocked = g.unlockedChapters().map((c) => c.id).join(',');
    const tag = R.style + (R.mouse ? '+mouse' : '');
    const want = ['opening', '0 walk', "1 ten o'clock", '2 bench', '2 conker', '3 spots', '3 hunt', '4 claimed', '5 blanket', '5 nest', '5 conker blink', '6 duet', '6 duet: garden', '6 duet: next door', '6 duet: door', '7 bed', '7 bed: asleep', '8 last page', '8 last page: Pip', '8 last page: Phoebus', '9 coda', '9 coda: ' + R.style, '10 end card'];
    if (R.mouse) want.push('5 mouse');
    for (const n of want) if (!row.beats.some((b) => b.startsWith(n))) fails.push(`${tag}: never reached ${n}`);
    if (!R.mouse && row.beats.some((b) => b.startsWith('5 mouse'))) fails.push(`${tag}: Mister Mouse was put down, and she has not got him`);
    if (!row.heardEcho) fails.push(tag + ': Pip forgot the cat flap');
    if (row.choices[0] !== R.style) fails.push(`${tag}: the blanket choice taken was ${row.choices[0]}`);
    if (g.mode !== 'end' || !/The End/.test(row.card)) fails.push(`${tag}: no end card (at ${state.beat}, ${row.seconds}s): ${row.card}`);
    if (row.unlocked !== 'spring,summer,autumn,winter') fails.push(`${tag}: chapters open after the end: ${row.unlocked}`);
    for (const id of R.order) if (!(state.flags.searched || {})[id]) fails.push(`${tag}: ${id} was never tested`);
    if (!state.moments.first) fails.push(`${tag}: Pip's first step into the snow never came`);
    if (row.lead.frames && row.lead.ahead < row.lead.frames * 0.5) fails.push(`${tag}: Pip was ahead only ${row.lead.ahead} of ${row.lead.frames} frames`);
    if (R.order[0] === 'compostHeap' && row.clue) fails.push(`${tag}: straight to the heap, and the Register's clue still opened`);
    if (R.order[0] !== 'compostHeap' && !row.clue) fails.push(`${tag}: a wrong place was tested and the Register's clue never opened`);
    if (row.clue && (row.clue.wrong < 1 || !row.clue.hl)) fails.push(`${tag}: the clue opened before a wrong test, or without the heap highlighted (${JSON.stringify(row.clue)})`);
    if (R.wander && !row.lead.wandered) fails.push(`${tag}: the wander never ran`);
    else if (R.wander && !row.lead.calls) fails.push(`${tag}: he stood idle away from her and she never called him`);
    if (R.wander && row.lead.cameBack) fails.push(`${tag}: she came back to fetch him (cut: she waits and calls)`);
    if (errs.length) fails.push(`${tag}: errors: ${errs[0].slice(0, 200)}`);
    if (row.pipScenery > 0.02 || row.phoebusScenery > 0.02) fails.push(`${tag}: scenery penetration pip ${row.pipScenery} / phoebus ${row.phoebusScenery}`);
    if (row.catCat > 0.02) fails.push(`${tag}: the cats overlap ${row.catCat}`);
  }
  g.paused = prevPaused;
  return { failures: fails.length, fails, rows };
}

/** Winter's moments through their real triggers: each plays once and counts once */
export async function winterMomentTest(g) {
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
    await drain(45, () => {
      if (g.stage.busy) seen = true;
      return seen && !g.stage.busy && g.mode === 'play';
    });
  };
  await fresh(g, 0);
  out.ids = momentIds();
  // `first`: by itself, as soon as he moves off the doorstep
  await drain(30, () => g.mode === 'play' && !dlg.visible && /0 walk/.test(state.beat));
  g.input.orderGround(0.4, -8.5);
  if (!(await drain(40, () => !!state.moments.first))) fails.push('Pip never stepped into the drift');
  await drain(30, () => g.mode === 'play' && !g.moments.busy && !dlg.visible);
  // the others: free play in the hunt
  await fresh(g, 3);
  await drain(30, () => g.mode === 'play' && !dlg.visible && /3 hunt/.test(state.beat));
  // (a walk together first, so there are two trails of prints for the pawprints)
  g.input.orderGround(1.5, -2.0);
  await drain(12);
  g.input.orderGround(0.5, 4.0);
  await drain(12);
  for (const [id, v, m, at] of [['pawprints', 'look', 'twoLines'], ['snowman', 'sit', 'quietest', [2.6, 3.0]], ['bench', 'sit', 'catShaped', [-4.6, -7.4]], ['birdTable', 'meow', 'truce', [-2.0, -4.0]], ['box', 'look', 'stillHere', [-4.2, -8.6]]]) {
    if (at) {
      g.phoebus.setPos(at[0], at[1], 0);
      g.cam.snap();
      await drain(0.5);
    }
    await verb(id, v);
    if (!state.moments[m]) fails.push(`${v} ${id}: the moment ${m} was not found`);
  }
  const n0 = Object.keys(state.moments).filter((k) => state.moments[k]).length;
  await verb('box', 'look');
  if (Object.keys(state.moments).filter((k) => state.moments[k]).length !== n0) fails.push('a moment counted twice');
  out.found = Object.keys(state.moments).filter((k) => state.moments[k]);
  g.paused = prevPaused;
  return { failures: fails.length, fails, out };
}

/** Winter's save: every beat 0..5 resumes where it should, with the places tested and Conker where the story left him */
export async function winterSaveTest(g) {
  const fails = [];
  const points = [];
  const mem = {};
  const mock = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => (mem[k] = String(v)), removeItem: (k) => delete mem[k] };
  const real = g.save;
  const sv = createSave(g, mock);
  g.save = sv;
  const want = { 0: /^opening/, 1: /^1 ten/, 2: /^2 (bench|conker)/, 3: /^3 (spots|hunt)/, 4: /^4 claimed/, 5: /^5 blanket/, 6: /^6 duet/, 7: /^7 bed/, 8: /^8 last page/, 9: /^9 coda/, 10: /^10 end/ };
  try {
    for (let beat = 0; beat <= 10; beat++) {
      sv.clear();
      g.startChapter('winter');
      await runFor(g, 0.2);
      state.tally = { beside: 1, ahead: 4, pace: 1 };
      state.register = beat >= 2 ? { snow: true } : {};
      state.moments = beat >= 1 ? { first: true } : {};
      state.flags.searched = beat >= 3 ? { underShed: true } : {};
      sv.beat(beat);
      sv.load();
      const sum = sv.summary();
      if (!sum || sum.chapter !== 'winter' || sum.beat !== beat) fails.push(`@${beat}: resume point is ${JSON.stringify(sum)}`);
      g.stopChapter();
      g.continueSaved();
      await runFor(g, 1.5);
      const k = g.winterGarden.conker;
      const row = { beat, stateBeat: state.beat, player: g.player === g.pip ? 'pip' : 'phoebus', area: g.area, tested: Object.keys(state.flags.searched || {}).join(','), register: Object.keys(state.register).join(','), conker: k.area + ' ' + k.pos.x.toFixed(1) + ',' + k.pos.z.toFixed(1), flag: g.winterGarden.flag.stone.visible, hole: g.winterGarden.drift.hole.visible };
      points.push(row);
      if (!want[beat].test(state.beat)) fails.push(`@${beat}: the chapter is at "${state.beat}"`);
      if (row.player !== 'phoebus') fails.push(`@${beat}: playing as ${row.player}`);
      if (beat < 10 && (!g.pip.root.visible || !g.phoebus.root.visible)) fails.push(`@${beat}: a cat is missing`);
      if (beat >= 3 && row.tested !== 'underShed') fails.push(`@${beat}: places tested came back as "${row.tested}"`);
      if (beat >= 2 && row.register !== 'snow') fails.push(`@${beat}: Register came back as "${row.register}"`);
      if (beat >= 2 && beat <= 6 && !row.flag) fails.push(`@${beat}: the flagstone is buried again`);
      if (beat >= 1 && beat <= 6 && !row.hole) fails.push(`@${beat}: no hole in the drift where Pip went in`);
      const allot = beat >= 4 && beat <= 6;
      if (beat <= 9 && allot !== (g.area === 'allot')) fails.push(`@${beat}: in the ${g.area}`);
      if (allot && k.area !== 'allot') fails.push(`@${beat}: Conker is not at the heap`);
      if (beat === 6 && !g.blanket.mesh.visible) fails.push(`@6: no blanket in the nest`);
      if (beat === 7 && !g.winterHall.on) fails.push(`@7: not in the hall`);
      if (beat === 8 && !(g.winterB && g.winterB.page && g.winterB.page.isOpen)) fails.push(`@8: the Register's last page is not open`);
      if (beat === 10 && (g.mode !== 'end' || !(g.winterB && g.winterB.final.shown))) fails.push(`@10: no end card`);
    }
  } finally {
    g.save = real;
  }
  return { failures: fails.length, fails, points };
}

/** shotTest cases for Winter's close shots (tests.js passes its helpers in) */
export function winterShotCases({ watchHeads, verbOn, sceneDone }) {
  const K = (g) => g.winterGarden.conker.asCat;
  const both = (g) => () => [g.phoebus, g.pip].filter((c) => c.root.visible);
  const cases = [];
  // (a shot names whose faces matter: the cats it is of, and Conker when it is his)
  const whoFor = (g) => () => {
    const a = g.cam.authored;
    if (!a || !a.fit) return [];
    const f = typeof a.fit === 'function' ? a.fit() : a.fit === true ? [g.phoebus, g.pip] : a.fit;
    if (g.cam.insert || g.time < (g.cam.insertHold || 0)) return []; // (the frame of a cut, while the camera lands: not judged)
    return (Array.isArray(f) ? f : []).filter((c) => c && c.root.visible);
  };
  cases.push({ name: 'winter opening (the doorstep)', run: (g) => watchHeads(g, { from: /Ten o'clock/, until: () => g.mode === 'play' || !!state.moments.first, cats: both(g), setup: () => fresh(g, 0), maxSec: 60 }) });
  cases.push({
    name: 'winter first (the drift)',
    run: (g) =>
      watchHeads(g, {
        from: /disappears up to her chin/,
        until: () => !!state.moments.first && !g.moments.busy,
        cats: whoFor(g),
        setup: () => fresh(g, 0), // (it plays by itself, straight after the opening)
        maxSec: 90,
      }),
  });
  cases.push({ name: "winter ten o'clock", run: (g) => watchHeads(g, { from: /wrong colour/, until: () => /^2/.test(state.beat), cats: whoFor(g), setup: () => fresh(g, 1), maxSec: 150 }) });
  for (const st of ['beside', 'ahead', 'pace']) {
    cases.push({
      name: 'winter conker (' + st + ')',
      run: (g) =>
        watchHeads(g, {
          style: st,
          from: /something small and round/,
          until: () => /^3/.test(state.beat),
          cats: whoFor(g),
          setup: async () => {
            await fresh(g, 2, st);
            g.phoebus.setPos(LAYOUT.winter.conker.x + 2.2, LAYOUT.winter.conker.z + 0.6, 0);
            g.cam.snap();
          },
          maxSec: 200,
        }),
    });
  }
  cases.push({ name: 'winter spots intro', run: (g) => watchHeads(g, { from: /needs a nest/, until: () => /3 hunt/.test(state.beat), cats: whoFor(g), setup: () => fresh(g, 3), maxSec: 60 }) });
  const spot = (id, area) => ({
    name: 'winter spot: ' + id,
    run: async (g) => {
      await fresh(g, 3);
      await runFor(g, 40, () => {
        const d = g.ui.dialogue;
        if (d.visible && (d.state === 'typing' || d.state === 'waiting')) d.advance();
        return /3 hunt/.test(state.beat) && g.mode === 'play' && !g.ui.book.isOpen;
      });
      g.stopChapter();
      g.watchers.length = 0;
      g.winterHunt = true;
      g.setMode('play');
      if (area === 'allot') {
        g.setArea('allot');
        g.cam.setStage('allot');
        g.phoebus.setPos(-2.0, 22.5, 0);
        g.pip.setPos(-1.2, 22.0, 0);
      } else {
        g.phoebus.setPos(id === 'underShed' ? -3.0 : 5.3, id === 'underShed' ? 7.2 : -4.6, 0);
        g.pip.setPos(id === 'underShed' ? -2.2 : 4.6, id === 'underShed' ? 7.0 : -4.4, 0);
      }
      g.cam.snap();
      await runFor(g, 0.5);
      const done = sceneDone(g);
      return watchHeads(g, { from: /./, until: done, cats: whoFor(g), maxSec: 90, setup: () => verbOn(g, id, 'sit') });
    },
  });
  for (const id of ['underShed', 'behindButt']) cases.push(spot(id, 'garden'));
  for (const id of ['greenhouse', 'compostHeap']) cases.push(spot(id, 'allot'));
  cases.push({ name: 'winter claimed', run: (g) => watchHeads(g, { from: /Is it mine/, until: () => /^5/.test(state.beat), cats: whoFor(g), setup: () => fresh(g, 4), maxSec: 150 }) });
  // ---- stage B ----
  const freshWith = (beat, st, flags = {}) => async (g) => {
    try {
      localStorage.clear();
    } catch (e) { /* */ }
    g.save.load();
    g.startChapter('winter');
    state.tally = { ...SETS[st] };
    state.lastStyle = st;
    Object.assign(state.flags, flags);
    await runFor(g, 0.3);
    g.resumeBeat(beat);
    await runFor(g, 0.3);
  };
  for (const st of ['beside', 'ahead', 'pace']) {
    cases.push({ name: 'winter blanket: intro, biscuits, ' + st + ' outcome, the carry', run: (g) => watchHeads(g, { style: st, from: /needs something soft/, until: () => /^5 nest/.test(state.beat), cats: whoFor(g), setup: () => freshWith(5, st)(g), maxSec: 200 }) });
  }
  cases.push({ name: 'winter nest, Mister Mouse, the blink for Conker', run: (g) => watchHeads(g, { from: /turns round three times in the blanket/, until: () => /^6/.test(state.beat), cats: whoFor(g), setup: () => freshWith(5, 'beside', { pipCarriesMouse: true })(g), maxSec: 300 }) });
  cases.push({ name: 'winter duet', run: (g) => watchHeads(g, { from: /fork, on a tin/, until: () => /^7/.test(state.beat), cats: whoFor(g), setup: () => freshWith(6, 'beside')(g), maxSec: 200 }) });
  cases.push({ name: 'winter last page', run: (g) => watchHeads(g, { from: () => true, until: () => /^9/.test(state.beat), cats: () => [], setup: () => freshWith(8, 'beside')(g), maxSec: 120 }) });
  cases.push({ name: 'winter bed', run: (g) => watchHeads(g, { from: /wrong size/, until: () => /^8/.test(state.beat), cats: whoFor(g), setup: () => freshWith(7, 'beside')(g), maxSec: 300 }) });
  for (const st of ['beside', 'ahead', 'pace']) {
    cases.push({ name: 'winter coda (' + st + ')', run: (g) => watchHeads(g, { style: st, from: /brought it back/, until: () => /^10/.test(state.beat), cats: whoFor(g), setup: () => freshWith(9, st)(g), maxSec: 150 }) });
  }
  void K;
  return cases;
}
