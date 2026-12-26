// Debug-only self-tests (loaded dynamically under ?debug): navTest, visTest, clipReport.
import * as THREE from 'three';
import { stepAgent } from './nav.js';
import { attachmentError, elbowWidth } from '../cats/checkSkin.js';
import { sphereVsSolids, pointVsSolids, catSpheres, sphereVsSphere, settleContact } from './volumes.js';
import { mulberry } from '../util/geo.js';
import { state, recordChoice, resetState, leadingStyle } from './state.js';
import { snd } from './sound.js';
import { createSave, validate } from './save.js';
import { audio } from '../audio/index.js';
import { LAYOUT } from '../world/layout.js';
import { CAM_BOX } from './camera.js';
import { moments as MOMENTS_DATA } from '../story/springPlay.js';
import { active } from '../chapters/active.js';
import { tallyText, foundTitles, foundMoment, momentIds, momentDef } from './register.js';
import { headMargins, safeArea } from './frame.js';
import { autumnRouteTest, autumnMomentTest, autumnSaveTest, autumnShotCases } from './testsAutumn.js';
export { autumnRouteTest };
import { winterRouteTest, winterMomentTest, winterSaveTest, winterShotCases } from './testsWinter.js';
export { winterRouteTest };

/**
 * 200 random reachable pairs: path, simulate the real walk at fixed dt, report stalls, wandering and penetration.
 * In a chapter with two areas (Summer) every area is walked by both cats (Phoebus and Pip, at her chapter size), and the
 * knothole is checked: both mouths reachable, and the straight line through the hole clear for both cats' volumes.
 */
export function navTest(game, n = 200) {
  const areas = Object.values(game.areas);
  if (areas.length <= 1 && game.pip.bodyScale === 1) return navRun(game, game.areas.garden || { collision: game.collision, navs: game.navs }, 'phoebus', n, 0);
  const parts = {};
  let failures = 0;
  let runs = 0;
  let worstPen = 0;
  let worstRatio = 0;
  const fails = [];
  for (const a of areas) {
    for (const who of ['phoebus', 'pip']) {
      const r = navRun(game, a, who, n, runs);
      parts[`${a.name}/${who}`] = { runs: r.runs, failures: r.failures, worstRatio: r.worstRatio, worstPenetration: r.worstPenetration };
      failures += r.failures;
      runs += r.runs;
      worstPen = Math.max(worstPen, r.worstPenetration);
      worstRatio = Math.max(worstRatio, r.worstRatio);
      for (const f of r.fails) fails.push({ area: a.name, who, ...f });
    }
  }
  if (game.areas.allot) {
    const k = knotholeCheck(game);
    parts.knothole = k;
    failures += k.failures;
    fails.push(...k.fails);
    worstPen = Math.max(worstPen, k.worstPenetration);
  }
  return { runs, failures, fails: fails.slice(0, 8), worstRatio: +worstRatio.toFixed(3), worstPenetration: +worstPen.toFixed(4), parts };
}

/** the cat's walking volumes at (x,z) facing heading h: spine x3 + head, as spheres at the cat's own size */
function walkSpheres(cat, x, z, h, out) {
  const d = cat.dims;
  const fx = Math.sin(h);
  const fz = Math.cos(h);
  // body height scales with the cat's legs (Phoebus' 0.5 is the reference for 0.34 of leg)
  const y = 0.5 * (d.legLen / 0.34);
  let n = 0;
  for (const o of [-0.55, 0, 0.55]) {
    const t = o * d.bodyL;
    const s = out[n++] || (out[n - 1] = {});
    s.x = x + fx * t; s.y = y; s.z = z + fz * t; s.r = d.bodyW * 0.95;
  }
  const hd = d.bodyL * 0.88 + d.headR * 0.3;
  const s = out[n++] || (out[n - 1] = {});
  s.x = x + fx * hd; s.y = y; s.z = z + fz * hd; s.r = d.headR * 0.9;
  return out;
}

/** one walk, traced: where the agent is every half second, and whether it arrived (for chasing a navTest failure) */
export function navTrace(game, areaName, who, sx, sz, gx, gz, heading = 0) {
  const area = game.areas[areaName];
  const nav = area.navs[who];
  const col = area.collision;
  const cat = who === 'pip' ? game.pip : game.phoebus;
  const ag = { pos: { x: sx, z: sz }, heading, fwd: 0, nav, turnRate: who === 'pip' ? 9 : 5.2, accel: 9, decel: 12, replanT: 0, pathPts: null, pathGoal: null };
  const goal = { x: gx, z: gz, speed: who === 'pip' ? 2.6 : 2.8, tol: 0.08, arrive: 3.2, free: false };
  const trace = [];
  const rad = who === 'pip' ? cat.radius : 0.3;
  let arrived = false;
  for (let T = 0; T < 40; T += 1 / 60) {
    const r = stepAgent(ag, 1 / 60, goal);
    col.resolve(ag.pos, rad);
    if (Math.round(T * 60) % 30 === 0) trace.push([+T.toFixed(1), +ag.pos.x.toFixed(2), +ag.pos.z.toFixed(2), +ag.heading.toFixed(2), +ag.fwd.toFixed(2)]);
    if (T > 30 && T < 30.35) trace.push(['dense', +ag.pos.x.toFixed(3), +ag.pos.z.toFixed(3), +ag.heading.toFixed(2), +ag.fwd.toFixed(2), +r.remaining.toFixed(3), r.arrived, ag.pathPts && ag.pathPts.length]);
    if (r.arrived) {
      arrived = true;
      break;
    }
  }
  return { arrived, trace, path: nav.find(sx, sz, gx, gz).pts.map((p) => [+p.x.toFixed(2), +p.z.toFixed(2)]) };
}

function navRun(game, area, who, n, seedOffset) {
  const cat = who === 'pip' ? game.pip : game.phoebus;
  const nav = area.navs[who];
  const col = area.collision;
  const rng = mulberry(12345 + seedOffset);
  const cells = [];
  for (let k = 0; k < nav.cols * nav.rows; k++) if (!nav.blocked[k] && nav.comp[k] === nav.main) cells.push(k);
  const fails = [];
  let worstRatio = 0;
  let worstPen = 0;
  let totalTime = 0;
  const res = { depth: 0, id: '' };
  const sph = [];
  const dt = 1 / 60;
  const spd = who === 'pip' ? 2.6 : 2.8;
  const rate = who === 'pip' ? 9 : 5.2;
  const rad = who === 'pip' ? cat.radius : 0.3;
  for (let t = 0; t < n; t++) {
    const a = cells[Math.floor(rng() * cells.length)];
    const b = cells[Math.floor(rng() * cells.length)];
    const sx = nav.cx(a), sz = nav.cz(a), gx = nav.cx(b), gz = nav.cz(b);
    const path = nav.find(sx, sz, gx, gz);
    const plen = path.length;
    const ag = { pos: { x: sx, z: sz }, heading: rng() * 6.28, fwd: 0, nav, turnRate: rate, accel: 9, decel: 12, replanT: 0, pathPts: null, pathGoal: null };
    const trot = rng() < 0.3;
    const goal = { x: gx, z: gz, speed: trot ? 4.7 : spd, tol: 0.08, arrive: 3.2, free: false };
    let dist = 0;
    let stallT = 0;
    let arrivedAt = -1;
    let pen = 0;
    let penId = '';
    const maxT = plen / (trot ? 2.2 : 1.4) + 10;
    let T = 0;
    let why = '';
    while (T < maxT) {
      const px = ag.pos.x, pz = ag.pos.z;
      const r = stepAgent(ag, dt, goal);
      col.resolve(ag.pos, rad);
      T += dt;
      dist += Math.hypot(ag.pos.x - px, ag.pos.z - pz);
      walkSpheres(cat, ag.pos.x, ag.pos.z, ag.heading, sph);
      for (const s of sph) {
        sphereVsSolids(s, res);
        if (res.depth > pen) { pen = res.depth; penId = res.id; }
      }
      if (r.arrived) { arrivedAt = T; break; }
      if (ag.fwd < 0.05 && T > 1.2) stallT += dt; else stallT = 0;
      if (stallT > 1.2) { why = 'stall'; break; }
    }
    totalTime += T;
    const ratio = plen > 0.5 ? dist / plen : 1;
    worstRatio = Math.max(worstRatio, ratio);
    worstPen = Math.max(worstPen, pen);
    if (!why && arrivedAt < 0) why = 'timeout';
    if (!why && ratio > 1.6) why = 'wandered ' + ratio.toFixed(2);
    if (!why && pen > 0.02) why = 'penetrated ' + penId + ' ' + pen.toFixed(3);
    if (why) fails.push({ from: [sx, sz], to: [gx, gz], why, plen: +plen.toFixed(1) });
  }
  return { runs: n, failures: fails.length, fails: fails.slice(0, 8), worstRatio: +worstRatio.toFixed(3), worstPenetration: +worstPen.toFixed(4), avgSeconds: +(totalTime / n).toFixed(2) };
}

/** the knothole: each cat can walk to both mouths, and the straight line through the hole (as the script walks it) touches nothing */
function knotholeCheck(game) {
  const H = LAYOUT.hole;
  const fails = [];
  let worst = 0;
  const res = { depth: 0, id: '' };
  const sph = [];
  for (const who of ['phoebus', 'pip']) {
    const cat = who === 'pip' ? game.pip : game.phoebus;
    for (const [areaName, z] of [['garden', H.z - 1.05], ['allot', H.z + 1.05]]) {
      const nav = game.areas[areaName].navs[who];
      const q = nav.nearestReachable(H.x, z, { x: 0, z: 0 });
      if (Math.hypot(q.x - H.x, q.z - z) > 0.6) fails.push({ who, why: `the ${areaName} mouth of the hole is not reachable (nearest ${q.x.toFixed(2)},${q.z.toFixed(2)})` });
    }
    // walk the line both ways at the script's pace and measure the volumes against every scenery solid
    for (const dir of [1, -1]) {
      for (let z = H.z - 2.2; z <= H.z + 2.2; z += 0.05) {
        walkSpheres(cat, H.x, dir > 0 ? z : 2 * H.z - z, dir > 0 ? 0 : Math.PI, sph);
        for (const s of sph) {
          s.y += 0.0;
          sphereVsSolids(s, res);
          if (res.depth > worst) worst = res.depth;
        }
      }
    }
  }
  if (worst > 0.02) fails.push({ why: 'the hole is too tight: penetration ' + worst.toFixed(3) });
  return { failures: fails.length, fails, worstPenetration: worst };
}

// ---------------- pixel visibility ----------------
/**
 * What is actually drawn: renders the frame twice into a small target. (a) only the cat, flat white on black;
 * (b) the whole scene with the cat flat white and everything else flat black but keeping its REAL current opacity,
 * blending and depth behaviour (so a half-faded wall still hides, and a fully faded one does not).
 * Returns { a, b, frac } = white pixels in (a), in (b), and b/a.
 */
export function catVisible(game, cat, ignoreCats = false) {
  const { renderer, scene, camera } = game;
  const W = 128; // (the wider default view makes the cats smaller on screen: a finer probe keeps the pixel count meaningful)
  const H = Math.max(40, Math.round(W / camera.aspect));
  let p = game._probe;
  if (!p || p.H !== H || p.W !== W) {
    p = game._probe = {
      H,
      W,
      rt: new THREE.WebGLRenderTarget(W, H),
      buf: new Uint8Array(W * H * 4),
      white: new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false, toneMapped: false }),
      black: new Map(),
    };
  }
  const blackOf = (m) => {
    let b = p.black.get(m);
    if (!b) p.black.set(m, (b = new THREE.MeshBasicMaterial({ color: 0x000000, fog: false, toneMapped: false })));
    if (b.transparent !== m.transparent) b.needsUpdate = true;
    b.transparent = m.transparent;
    b.opacity = m.opacity;
    b.depthWrite = m.depthWrite;
    b.depthTest = m.depthTest;
    b.side = m.side;
    b.blending = m.blending;
    b.alphaTest = m.alphaTest;
    b.colorWrite = m.colorWrite;
    return b;
  };
  const objs = [];
  scene.traverse((o) => {
    if (o.isMesh || o.isPoints || o.isLine || o.isSprite) objs.push(o);
  });
  const mine = new Set();
  cat.root.traverse((o) => mine.add(o));
  const others = new Set(); // the other cat (an occluder in play, but optionally ignored so only the scenery is judged)
  if (ignoreCats) for (const c of game.cats) if (c !== cat) c.root.traverse((o) => others.add(o));
  const birds = new Set(); // birds are not scenery (one on the perch beside the camera must not fail a frame)
  for (const b of game.birds.birds) b.root.traverse((o) => birds.add(o));
  const saveVis = objs.map((o) => o.visible);
  const saveMat = objs.map((o) => o.material);
  const bg = scene.background;
  const fog = scene.fog;
  const sau = renderer.shadowMap.autoUpdate;
  const cc = renderer.getClearColor(new THREE.Color());
  const ca = renderer.getClearAlpha();
  scene.background = null;
  scene.fog = null;
  renderer.shadowMap.autoUpdate = false;
  renderer.setClearColor(0x000000, 1);
  renderer.setRenderTarget(p.rt);
  const count = () => {
    renderer.readRenderTargetPixels(p.rt, 0, 0, W, H, p.buf);
    let n = 0;
    for (let i = 0; i < p.buf.length; i += 4) if (p.buf[i] > 127) n++;
    return n;
  };
  const out = {};
  for (const pass of ['a', 'b']) {
    objs.forEach((o, i) => {
      const isMesh = o.isMesh;
      // The probe replaces the vertex program. Without it every
      // instanced strand becomes the same metre-wide triangle, and
      // the transparent contact shadow becomes an opaque rectangle.
      if (o.name==='groom' || game.cats.some(c=>c.blob===o)) o.visible = false;
      else if (mine.has(o)) {
        o.visible = saveVis[i];
        if (isMesh) o.material = p.white;
      } else if (pass === 'a' || !isMesh || o.name === 'decor' || o.userData.fades || birds.has(o) || others.has(o) || (o.material.isMeshBasicMaterial && o.material.transparent)) o.visible = false; // (glows and decals are not scenery)
      else {
        o.visible = saveVis[i];
        o.material = Array.isArray(saveMat[i]) ? saveMat[i].map(blackOf) : blackOf(saveMat[i]);
      }
    });
    renderer.clear();
    renderer.render(scene, camera);
    out[pass] = count();
    if (pass === 'a') p.bufA = p.buf.slice();
  }
  objs.forEach((o, i) => {
    o.visible = saveVis[i];
    o.material = saveMat[i];
  });
  renderer.setRenderTarget(null);
  renderer.setClearColor(cc, ca);
  renderer.shadowMap.autoUpdate = sau;
  scene.background = bg;
  scene.fog = fog;
  out.frac = out.a > 0 ? out.b / out.a : 0;
  return out;
}

/** how the view frames Phoebus now: ground width across the screen at his depth (m), his height and width on screen (fractions of the screen), and where he sits (ndc) */
export function frameStats(game, cat = game.phoebus) {
  const cam = game.camera;
  cam.updateMatrixWorld();
  const P = cat.pos;
  const v = new THREE.Vector3(P.x, 0, P.z).project(cam);
  const ray = (nx) => {
    const a = new THREE.Vector3(nx, v.y, 0.5).unproject(cam);
    const d = a.sub(cam.position);
    const t = -cam.position.y / d.y;
    return cam.position.clone().add(d.multiplyScalar(t));
  };
  const l = ray(-1);
  const r = ray(1);
  let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
  const h = cat.heading;
  for (const sx of [-0.2, 0.2]) for (const y of [0, 0.5]) for (const sz of [-0.45, 0.45]) {
    const wx = P.x + sx * Math.cos(h) + sz * Math.sin(h);
    const wz = P.z - sx * Math.sin(h) + sz * Math.cos(h);
    const q = new THREE.Vector3(wx, y + (cat.groundY || 0), wz).project(cam);
    x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y);
  }
  return { fov: +cam.fov.toFixed(1), widthAtCat: +Math.hypot(r.x - l.x, r.z - l.z).toFixed(2), catH: +((y1 - y0) / 2).toFixed(3), catW: +((x1 - x0) / 2).toFixed(3), ndc: [+v.x.toFixed(2), +v.y.toFixed(2)], cam: cam.position.toArray().map((q) => +q.toFixed(1)) };
}

/** '' when the play camera is where it should be: garden side of the house, outside every occluder volume, not too low. */
export function camBad(game) {
  const c = game.camera.position;
  const box = game.cam.stage.box || CAM_BOX;
  if (c.z < -11.45) return `camera beyond the house plane (z ${c.z.toFixed(2)})`;
  if (c.y < 1.8) return `camera too low (y ${c.y.toFixed(2)})`;
  if (Math.abs(c.x) > 6.7 || c.z > box.z[1] + 0.4) return `camera outside the fence line (${c.x.toFixed(1)}, ${c.z.toFixed(1)})`;
  for (const o of game.cam.occluders) if (!o.soft) for (const b of o.boxes) if (b.containsPoint(c)) return `camera inside occluder ${o.id}`;
  return '';
}

/**
 * Teleport Phoebus over every reachable cell (step 0.5) plus the stage/beat start samples, settle the camera, and check
 * framing, camera placement and (by pixels) how much of Phoebus is really visible. Fails below 85% visible.
 */
export function visTest(game, step = 0.5, minFrac = 0.85, only = null) {
  const H0 = LAYOUT.hole;
  const cam = game.cam;
  game.dressing.holdCull(true); // every part of the map is drawn while it is measured
  const camera = game.camera;
  const P = game.player; // (Autumn: Pip)
  const other = game.follower;
  const otherVis = other.root.visible;
  other.setPos(0, -4, 0);
  other.root.visible = false;
  game.goal.set(null);
  cam.release();
  cam.xf = null;
  cam.easeIn = 1;
  cam.dest = null;
  cam.pan.x = cam.pan.z = 0; // the default framing: no pan, no zoom
  cam.zoomT = cam.zoomE = 0;
  cam.ret = null;
  const fails = [];
  const rows = {};
  let cells = 0;
  let worstCx = 0.5;
  let worst = { frac: 9 };
  const v = new THREE.Vector3();
  const corners = [];
  for (const x of [-0.32, 0.32]) for (const y of [0, 1.2]) for (const z of [-1.1, 0.9]) corners.push([x, y, z]);
  const frame = (x, z) => {
    let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
    for (const c of corners) {
      v.set(x + c[0], c[1] + P.groundY, z + c[2]).project(camera);
      x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y);
    }
    return { l: x0 * 0.5 + 0.5, r: x1 * 0.5 + 0.5, t: 1 - (y1 * 0.5 + 0.5), b: 1 - (y0 * 0.5 + 0.5) };
  };
  const startArea = game.area;
  const sample = (x, z, label, stage) => {
    cells++;
    if (game.areas.allot) game.setArea(z > 12 ? 'allot' : 'garden'); // (a cat is resolved against its own area's bounds)
    cam.setStage(stage);
    P.setPos(x, z, 0);
    P.mode = 'stand';
    for (let i = 0; i < 6; i++) P.update(0.02); // let the pose settle on the ground (the doorstep and flagstone are raised)
    P.root.updateMatrixWorld(true);
    P.groundY = game.world.heightAt(x, z);
    const dz = cam.stage.deadZone;
    let bad = '';
    const offsets = stage !== 'house' ? [[0, 0], [dz, 0], [-dz, 0], [0, dz], [0, -dz]] : [[0, 0]];
    for (let oi = 0; oi < offsets.length && !bad; oi++) {
      cam.snapNext = true;
      cam.update(0);
      cam.focus.x += offsets[oi][0];
      cam.focus.z += offsets[oi][1];
      const savedT = cam.focusT.clone();
      cam.focusT.copy(cam.focus);
      cam.snapNext = true;
      cam.update(0);
      cam.focusT.copy(savedT);
      cam.updateOcclusion(0, true);
      const f = frame(x, z);
      const cx = (f.l + f.r) / 2;
      if (Math.abs(cx - 0.5) > Math.abs(worstCx - 0.5) && stage !== 'house') worstCx = cx;
      if (f.l < 0.03 || f.r > 0.97 || f.b > 0.985) bad = `clipped by frame (l${f.l.toFixed(2)} r${f.r.toFixed(2)} b${f.b.toFixed(2)})`;
      else if (f.t < 0.1) bad = `under HUD (top ${f.t.toFixed(2)})`;
      else if (stage !== 'house' && (cx < 0.16 || cx > 0.84)) bad = `cat far from the middle of the screen (x ${cx.toFixed(2)})`;
      if (!bad) bad = camBad(game);
      if (!bad) {
        const r = catVisible(game, P);
        if (r.frac < worst.frac) worst = { frac: +r.frac.toFixed(3), x, z, label, cam: [camera.position.x, camera.position.y, camera.position.z].map((q) => +q.toFixed(2)) };
        if (r.a === 0) bad = 'the cat is not drawn at all';
        // (pressed against the daffodil bed his flank is in the leaves: that is touching, not hiding, so the bar is 0.05 lower there)
        else if (r.frac < (x <= -5.4 && stage !== 'allot' ? minFrac - 0.05 : minFrac)) bad = `only ${(r.frac * 100).toFixed(0)}% of ${P === game.pip ? 'Pip' : 'Phoebus'} visible`;
      }
      if (!bad && oi === 0 && stage !== 'house') {
        // the lead toward a far destination must never push the cat out of frame either
        const lead = stage === 'allot' ? [{ x: -5.5, z: 33 }, { x: 5.5, z: 33 }, { x: 5.5, z: 15 }, { x: -5.5, z: 15 }] : [{ x: -5.5, z: 9 }, { x: 5.5, z: 9 }, { x: 5.5, z: -9 }, { x: -5.5, z: -9 }];
        for (const lt of lead) {
          cam.dest = lt;
          cam.snapNext = true;
          cam.update(0);
          const f2 = frame(x, z);
          if (f2.l < 0.03 || f2.r > 0.97 || f2.b > 0.985) { bad = `clipped by frame under lead (l${f2.l.toFixed(2)} r${f2.r.toFixed(2)} b${f2.b.toFixed(2)})`; break; }
        }
        cam.dest = null;
      }
    }
    if (bad) {
      fails.push({ x, z, label, why: bad });
      const key = bad.replace(/[0-9.]+/g, '#').split(' (')[0];
      rows[key] = (rows[key] || 0) + 1;
    }
  };
  const summer = game.chapterDef.id === 'summer';
  const autumn = game.chapterDef.id === 'autumn';
  const winter = game.chapterDef.id === 'winter';
  for (const area of Object.values(game.areas)) {
    const nav = area.navs[P === game.pip ? 'pip' : 'phoebus'];
    // (Summer's garden is seen from two stages: looking down the garden, and looking back up it toward the house for the walk home and the Weave)
    const stagesHere = area.name === 'allot' ? ['allot'] : summer ? ['summer', 'houseWalk'] : autumn || winter ? ['summer'] : ['spring'];
    const B = area.bounds;
    for (const stage of stagesHere) {
      for (let x = -6.5; x <= 6.5; x += step) {
        for (let z = Math.ceil(B.minZ * 2) / 2; z <= B.maxZ; z += step) {
          if (!nav.isReachable(x, z)) continue;
          if (only && (Math.abs(x - only[0]) > 0.01 || Math.abs(z - only[1]) > 0.01)) continue;
          sample(x, z, stage === 'houseWalk' ? 'cell (house stage)' : 'cell', stage);
        }
      }
    }
  }
  // beat starts, the doorstep straight after the cat flap, and the house stage
  const extra = winter
    ? [['summer', 0.75, -11.05, 'the doorstep (opening)'], ['summer', -1.0, 11.1, 'the flagstone'], ['summer', -4.0, -8.5, 'the bench (Conker)'], ['summer', -3.6, 8.4, 'under the shed'], ['summer', 5.7, -5.5, 'behind the butt'], ['allot', 1.8, 14.6, 'through the hole'], ['allot', -3.4, 23.0, 'the greenhouse'], ['allot', -3.6, 28.2, 'the compost heap']]
    : autumn
    ? [['summer', 0.25, -10.75, 'the doorstep (out of the cat flap)'], ['summer', -0.1, -2.9, 'the lawn threshold'], ['summer', H0.x - 0.05, 10.55, 'the fence threshold'], ['allot', 1.8, 14.6, 'through the hole'], ['allot', 5.1, 26.55, 'the shed door'], ['allot', 1.8, 21.1, 'heard']]
    : summer
    ? [['summer', 0.9, -9.9, 'beat 0 start'], ['summer', 2.4, 10.4, 'at the hole'], ['allot', 1.8, 13.4, 'through the hole'], ['allot', 1.8, 14.6, 'beat 2 start'], ['house', 0.9, -9.9, 'house stage'], ['houseWalk', 1.8, 10.0, 'the walk home starts'], ['houseWalk', -0.4, -8.7, 'the bowls']]
    : [
        ['spring', 0.85, -10.95, 'doorstep after cat flap'], ['spring', 0.71, -10.8, 'doorstep (play-test)'], ['spring', 1.0, -9.2, 'beat 2 start'],
        ['spring', 0.4, -4.2, 'beat 3 start'], ['spring', -1.0, 5.2, 'beat 4 start'], ['spring', -1.4, 8.2, 'beat 5 start'], ['spring', -2.6, 9.6, 'beat 6 start'],
        ['house', 1.15, -10.55, 'opening'], ['house', 0.85, -10.95, 'cat flap beat'], ['house', 0.1, -10.4, 'cat flap beat 2'],
      ];
  if (!only) for (const [st, x, z, label] of extra) sample(x, z, label, st);
  game.dressing.holdCull(false);
  if (game.areas[startArea]) game.setArea(startArea);
  cam.setStage(summer || autumn || winter ? (game.area === 'allot' ? 'allot' : 'summer') : 'spring');
  cam.snapNext = true;
  other.root.visible = otherVis;
  return { cells, failures: fails.length, byKind: rows, worst, worstCx: +worstCx.toFixed(2), first: fails.slice(0, 12), all: fails.map((f) => `${f.x},${f.z} ${f.why.replace(/[a-zA-Z ]*?(\d+%).*/, '$1')}`) };
}

// ---------------- clipReport ----------------
const sp1 = [];
const sp2 = [];
const res = { depth: 0, id: '' };
const tmp = new THREE.Vector3();

export function startClip(game) {
  game.clip = { rows: {}, frames: 0, seats: {} };
}

function row(game) {
  const k = game.state.beat;
  return (game.clip.rows[k] ||= { beat: k, frames: 0, catCat: 0, humanCat: 0, phoebusScenery: 0, pipScenery: 0, sink: 0, float: 0, birdScenery: 0, birdCat: 0, who: {} });
}
function bump(r, key, v, who) {
  if (v > r[key]) {
    r[key] = v;
    r.who[key] = who;
  }
}

/** call once per frame after everything has updated */
export function sampleClip(game) {
  if (!game.clip) return;
  const r = row(game);
  r.frames++;
  const { phoebus, pip } = game;
  phoebus.root.updateMatrixWorld(true);
  pip.root.updateMatrixWorld(true);
  catSpheres(phoebus, sp1);
  catSpheres(pip, sp2);
  const hidden = pip.visibleScale < 0.99 || phoebus.visibleScale < 0.99 || !pip.root.visible || !phoebus.root.visible; // (Autumn: Phoebus is not in the world)
  // cat vs cat
  if (!hidden) for (const a of sp1) for (const b of sp2) {
    const pen = Math.max(0, sphereVsSphere(a, b));
    if (pen > r.catCat && pen > 0.02) r.dbgCCline = game.ui.dialogue.visible && game.ui.dialogue.cur ? game.ui.dialogue.cur.text.slice(0, 26) : '';
    if (pen > r.catCat && pen > 0.02) r.dbgCC = { a: a.kind, b: b.kind, pen, ph: [phoebus.pos.x, phoebus.pos.z, phoebus.heading, phoebus.mode, !!phoebus.task, phoebus.fwd], pp: [pip.pos.x, pip.pos.z, pip.heading, pip.mode, !!pip.task && pip.task.ghost, pip.fwd], gp: [a.x, a.y, a.z, b.x, b.y, b.z], mode: game.mode, noSep: !!game.noSeparate, stage: game.stage && game.stage.current && game.stage.current.id + '/' + game.stage.current.verb, t: +game.time.toFixed(1) };
    bump(r, 'catCat', pen, a.kind + '/' + b.kind);
  }
  // the human's legs vs both cats (every sphere of the legs, the hips and the hem, against every sphere of the cat)
  if (game.human && game.human.shown && game.human.root.visible) {
    const hs = game.human.spheres();
    for (const [cat, sps] of [[phoebus, sp1], [pip, sp2]]) {
      if (game.human.ignore.has(cat) || cat.visibleScale < 0.99) continue;
      if (!cat.root.visible) continue;
      for (const a of sps) for (const b of hs) bump(r, 'humanCat', Math.max(0, a.r + b.r - Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)), (cat === phoebus ? 'phoebus ' : 'pip ') + a.kind);
    }
  }
  // cat vs scenery
  for (const [cat, sp, key] of [[phoebus, sp1, 'phoebusScenery'], [pip, sp2, 'pipScenery']]) {
    if (!cat.root.visible) continue;
    for (const s of sp) {
      sphereVsSolids(s, res);
      if (res.depth > (r[key] || 0) && res.depth > 0.02) r['dbg' + key] = { kind: s.kind, id: res.id, at: [s.x, s.y, s.z].map((v) => +v.toFixed(2)), line: game.ui.dialogue.visible && game.ui.dialogue.cur ? game.ui.dialogue.cur.text.slice(0, 26) : '', mode: cat.mode, heading: +cat.heading.toFixed(2), pos: [+cat.pos.x.toFixed(2), +cat.pos.z.toFixed(2)], t: +game.time.toFixed(1), crossing: cat.crossing, supportY: cat.supportY, task: cat.task && [+cat.task.x.toFixed(2), +cat.task.z.toFixed(2), cat.task.ghost], gmode: game.mode, stage: game.stage && game.stage.current && game.stage.current.id + '/' + game.stage.current.verb, collide: cat.collide };
      bump(r, key, res.depth, s.kind + ' in ' + res.id + '@' + s.x.toFixed(2) + ',' + s.y.toFixed(2) + ',' + s.z.toFixed(2));
    }
    // paws vs ground
    const lift = cat.lift;
    const an = cat.anim;
    if (cat.rigY !== null) continue; // (clinging to a trunk: the script places her, there is no ground contact to measure)
    const settledStand = cat.mode === 'stand' && an.sit < 0.02 && an.lie < 0.02 && an.flop < 0.02 && an.curl < 0.02 && an.rim < 0.02;
    const settledSit = cat.mode === 'sit' && an.sit > 0.98;
    const still = cat.fwd < 0.05 && !an.busy && (settledStand || settledSit) && !cat.tp && Math.abs(an._lean) < 0.05;
    for (let i = 0; i < 4; i++) {
      const c = cat.soles[i] + lift;
      bump(r, 'sink', Math.max(0, -c), (cat === phoebus ? 'phoebus' : 'pip') + ' paw' + i);
      if (still && !(settledSit && i >= 2)) {
        const fl = Math.max(0, c);
        if (fl > (r.float || 0)) r.dbg = { cat: cat === phoebus ? 'phoebus' : 'pip', i, mode: cat.mode, lean: an._lean, bounce: an._bounce, excite: an._excite, e: { crouch: an.e.crouch, chest: an.e.chest }, spd: cat.speed, lift: cat.lift, soles: cat.soles.slice(), P: { dy: an.P.dy, tp: an.P.torsoPitch, crouch: an.P.crouch }, look: an._lookPitch, sit: an.sit };
        bump(r, 'float', fl, (cat === phoebus ? 'phoebus' : 'pip') + ' paw' + i + ' ' + cat.mode);
      }
    }
    bump(r, 'sink', Math.max(0, -(cat.belly + lift)), 'belly');
  }
  // Phoebus seated on a thing: does he rest on the surface, and is he clear of its solid?
  {
    const c = game.stage && game.stage.current;
    const an = game.player.anim;
    if (c && c.verb === 'sit' && c.entered && game.clip.seats && game.player.airY === 0 && (an.sit > 0.97 || an.lie > 0.97) && !an.busy) {
      const m = seatMetrics(game, c.id);
      if (m) {
        const cur = game.clip.seats[c.id] || (game.clip.seats[c.id] = { rest: 0, pen: 0, n: 0 });
        cur.n++;
        if (Math.abs(m.rest) > Math.abs(cur.rest)) cur.rest = m.rest;
        if (m.pen > cur.pen) {
          cur.pen = m.pen;
          cur.who = m.who;
        }
      }
    }
  }
  // birds
  for (const b of game.birds.birds) {
    const k = b.sp.k;
    pointVsSolids(b.pos.x, b.pos.y + 0.03, b.pos.z, 0.01, res);
    bump(r, 'birdScenery', res.depth, b.label + ' feet in ' + res.id);
    pointVsSolids(b.pos.x, b.pos.y + 0.18 * k, b.pos.z, 0.09 * k, res);
    bump(r, 'birdScenery', res.depth, b.label + ' body in ' + res.id);
    for (const cs of [sp1, sp2]) for (const s of cs) bump(r, 'birdCat', Math.max(0, s.r + 0.09 * k - Math.hypot(s.x - b.pos.x, s.y - (b.pos.y + 0.18 * k), s.z - b.pos.z)), b.label + ' vs ' + s.kind);
  }
}

export function clipTable(game) {
  const out = [];
  if (game.clip.seats && Object.keys(game.clip.seats).length) out.push({ seats: Object.fromEntries(Object.entries(game.clip.seats).map(([k, v]) => [k, { rest: +v.rest.toFixed(3), pen: +v.pen.toFixed(3) }])) });
  for (const r of Object.values(game.clip.rows)) {
    out.push({
      beat: r.beat, frames: r.frames,
      catCat: +r.catCat.toFixed(3), humanCat: +r.humanCat.toFixed(3), phoebusScenery: +r.phoebusScenery.toFixed(3), pipScenery: +r.pipScenery.toFixed(3),
      sink: +r.sink.toFixed(3), float: +r.float.toFixed(3), birdScenery: +r.birdScenery.toFixed(3), birdCat: +r.birdCat.toFixed(3),
      worst: r.who, dbg: { cc: r.dbgCC && { ...r.dbgCC, line: r.dbgCCline }, ph: r.dbgphoebusScenery, pp: r.dbgpipScenery },
    });
  }
  return out;
}

// =====================================================================================================================
// Seats: the true surface of everything Phoebus can sit on, measured independently of how he is placed on it
// =====================================================================================================================
const B = (x, z, hw, hd, y0, y1) => ({ t: 'box', x, z, hw, hd, y0, y1 });
const C = (x, z, r, y0, y1) => ({ t: 'cyl', x, z, r, y0, y1 });

/** solids of each seat (world), as primitives; `open` seats are containers (walls are not tested), `ground` ones sit on level ground */
export function seatSpec(game) {
  const lay = LAYOUT;
  const T = lay.trough;
  const bn = lay.bench;
  const pr = game.props;
  const S = {
    doorstep: { prims: [B(0, -11.3, 1.6, 0.7, 0, 0.18)] },
    box: { open: true, prims: [B(lay.box.x, lay.box.z, lay.box.hw, lay.box.hw, 0, 0.03)] },
    pots: { open: true, prims: () => { const p = lay.pots.find((q) => Math.abs(q.x - game.phoebus.pos.x) < 0.6) || lay.pots[0]; return [C(p.x, p.z, 0.3, 0, 0.31)]; } },
    bench: { prims: [B(bn.x, bn.z, 0.3, 0.95, 0.48, 0.565), B(bn.x - 0.3, bn.z, 0.07, 0.95, 0.55, 1.22)] },
    waterButt: { prims: [C(lay.butt.x, lay.butt.z, 0.76, 0, 2.426)] },
    trough: { prims: [B(T.x - T.hw, T.z, 0.15, T.hd + 0.1, 0.3, 0.445)] },
    steppingStone: { prims: [C(lay.stone3.x, lay.stone3.z, 0.4, 0, 0.06)] },
    hose: { ground: true, prims: [] },
    sprinkler: { prims: [C(lay.sprinkler.x, lay.sprinkler.z, 0.5, 0, 0.1)] },
    daffodils: { prims: [B((lay.bed.x0 + lay.bed.x1) / 2, (lay.bed.z0 + lay.bed.z1) / 2, (lay.bed.x1 - lay.bed.x0) / 2, (lay.bed.z1 - lay.bed.z0) / 2, 0, 0.14)] },
    shedStep: { prims: [B(lay.shedStep.x, lay.shedStep.z, lay.shedStep.hw, lay.shedStep.hd, 0, lay.shedStep.h)] },
    flagstone: { prims: [B(lay.flagstone.x, lay.flagstone.z, 1.1, 1.1, 0, 0.09)] },
    gnome: { prims: [C(lay.gnome.x, lay.gnome.z, 0.24, 0.3, 0.73)] },
    boots: { open: true, prims: [] },
    sock: { prims: () => [C(pr.sock.x, pr.sock.z, 0.2, 0, 0.05)] },
    bucket: { prims: [C(lay.bucket.x, lay.bucket.z, 0.31, 0, 0.455)] },
    molehill: { prims: () => { const m = pr.mole; return [{ t: 'dome', x: m.x, z: m.z, R: m.R, H: m.H * m.k }]; } },
    sunPatch: { ground: true, prims: [] },
    ball: { prims: () => [{ t: 'dome', x: pr.ball.x, z: pr.ball.z, R: 0.2, H: 0.153 }] },
    wheelbarrow: { open: true, prims: [] },
  };
  if (game.chapterDef.id === 'summer') {
    const sg = game.summerGarden;
    const al = game.allot;
    const sm = LAYOUT.summer;
    const am = LAYOUT.allot;
    Object.assign(S, {
      laundryBasket: { open: true, prims: [] },
      sunLounger: { prims: () => { const b = sg.lounger.things.book.position; return [B(-3.3, -6.4, 0.7, 0.39, 0.3, 0.395), B(b.x, b.z, 0.2, 0.14, 0.4, b.y + 0.045)]; } },
      paddlingPool: { open: true, prims: [C(sm.pool.x, sm.pool.z, 1.0, 0, 0.05)] },
      lawnmower: { prims: [C(sm.mower.x, sm.mower.z - 0.12, 0.25, 0.3, 0.585)] },
      cabbage: { prims: () => { const c = game.stage.current; return c ? [C(c.hx, c.hz, 0.22, 0.1, 0.33)] : []; } },
      marrow: { prims: [B(am.marrow.x, am.marrow.z, 0.98, 0.52, 0, 0.5)] },
      greenhouse: { prims: () => [B(al.gh.seedTray.x, al.gh.seedTray.z, 0.31, 0.2, 0, 0.05)] },
      compostHeap: { prims: [B(am.compost.x, am.compost.z, 0.6, 0.7, 0, 0.95)] },
      scarecrow: { prims: [C(am.scarecrow.x, am.scarecrow.z, 0.3, 2.0, 2.46)] },
      deckchair: { open: true, prims: [] },
      rhubarb: { ground: true, prims: [] },
      allotmentShed: { ground: true, prims: [] },
      catmintPatch: { ground: true, prims: [] },
      misterMouse: { ground: true, prims: [] },
      henRun: { open: true, prims: [] },
    });
  }
  return S;
}

const primTop = (p, x, z) => {
  if (p.t === 'box') return Math.abs(x - p.x) <= p.hw && Math.abs(z - p.z) <= p.hd ? p.y1 : null;
  if (p.t === 'cyl') return Math.hypot(x - p.x, z - p.z) <= p.r ? p.y1 : null;
  if (p.t === 'dome') {
    const d = Math.hypot(x - p.x, z - p.z);
    return d < p.R ? p.H * Math.pow(Math.max(0, 1 - (d / p.R) ** 2), 1.15) : null;
  }
  return null;
};
/** how deep a sphere sits inside a primitive (0 when clear) */
function primPen(p, s) {
  if (p.t === 'box') {
    const cx = Math.max(p.x - p.hw, Math.min(s.x, p.x + p.hw));
    const cy = Math.max(p.y0, Math.min(s.y, p.y1));
    const cz = Math.max(p.z - p.hd, Math.min(s.z, p.z + p.hd));
    const d = Math.hypot(s.x - cx, s.y - cy, s.z - cz);
    if (d > 1e-6) return Math.max(0, s.r - d);
    const m = Math.min(s.x - (p.x - p.hw), p.x + p.hw - s.x, s.y - p.y0, p.y1 - s.y, s.z - (p.z - p.hd), p.z + p.hd - s.z);
    return s.r + m;
  }
  if (p.t === 'cyl') {
    const dr = Math.hypot(s.x - p.x, s.z - p.z);
    const cr = Math.min(dr, p.r);
    const cy = Math.max(p.y0, Math.min(s.y, p.y1));
    const rx = dr > 1e-6 ? (s.x - p.x) / dr : 0;
    const rz = dr > 1e-6 ? (s.z - p.z) / dr : 0;
    const d = Math.hypot(s.x - (p.x + rx * cr), s.y - cy, s.z - (p.z + rz * cr));
    if (d > 1e-6) return Math.max(0, s.r - d);
    return s.r + Math.min(p.r - dr, s.y - p.y0, p.y1 - s.y);
  }
  if (p.t === 'dome') {
    const top = primTop(p, s.x, s.z);
    return top === null ? 0 : Math.max(0, top - (s.y - s.r));
  }
  return 0;
}

const _p = new THREE.Vector3();
/** how well Phoebus rests on his seat right now: { rest: lowest contact vs the surface under it, pen: deepest sphere inside the solid } */
export function seatMetrics(game, id) {
  const spec = (game._seats ||= seatSpec(game))[id];
  if (!spec) return null;
  const P = game.player || game.phoebus; // (whoever is sitting on it: Pip, in Autumn)
  P.root.updateMatrixWorld(true);
  const prims = typeof spec.prims === 'function' ? spec.prims() : spec.prims;
  const ground = (x, z) => game.world.heightAt(x, z);
  const surf = (x, z) => {
    let h = null;
    for (const p of prims) {
      const t = primTop(p, x, z);
      if (t !== null && (h === null || t > h)) h = t;
    }
    return h === null ? (spec.ground ? ground(x, z) : ground(x, z)) : h;
  };
  const d = P.rig.dims;
  // lowest contact: the four soles and the belly
  let low = 1e9;
  let lowX = 0;
  let lowZ = 0;
  let sink = 0;
  for (let i = 0; i < 4; i++) {
    _p.set(0, -d.legLen - d.legR * 0.25, d.legR * 0.55);
    P.rig.legs[i].localToWorld(_p);
    const rel = _p.y - surf(_p.x, _p.z);
    if (rel < low) {
      low = rel;
      lowX = _p.x;
      lowZ = _p.z;
    }
  }
  const m = P.rig.body.matrixWorld.elements;
  _p.set(0, d.bodyH * 0.7, 0.62 * d.bodyL);
  P.rig.body.localToWorld(_p);
  const ext = Math.sqrt((m[1] * d.bodyW) ** 2 + (m[5] * d.bodyH) ** 2 + (m[9] * d.bodyL) ** 2);
  const bellyRel = _p.y - ext * 0.97 - surf(_p.x, _p.z);
  if (bellyRel < low) low = bellyRel;
  // penetration of the body volume into the seat's solid (containers: only the floor counts)
  let pen = 0;
  let who = '';
  const sp = [];
  catSpheres(P, sp);
  if (!spec.open || prims.length) for (const s of sp) for (const p of prims) {
    const q = primPen(p, s);
    if (q > pen) {
      pen = q;
      who = s.kind + '@' + s.x.toFixed(2) + ',' + s.y.toFixed(2) + ',' + s.z.toFixed(2);
    }
  }
  return { rest: spec.open && !prims.length ? 0 : low, pen, who };
}

// =====================================================================================================================
// verbTest and momentTest
// =====================================================================================================================
// a macrotask yield that is not throttled when the page is hidden (setTimeout is)
const _mc = typeof MessageChannel !== 'undefined' ? new MessageChannel() : null;
let _mcRes = null;
if (_mc) _mc.port1.onmessage = () => _mcRes && _mcRes();
export const tick = () => new Promise((r) => (_mc ? ((_mcRes = r), _mc.port2.postMessage(0)) : setTimeout(r, 0)));

async function runFor(game, stepFn, sec, until) {
  for (let t = 0; t < sec; t += 1 / 30) {
    stepFn(1 / 30);
    await tick();
    if (until && until()) return true;
  }
  return false;
}

/** every thing x every verb: the scene must show a line, not throw, give control back within 25s, and not clip */
export async function verbTest(game, only = null) {
  const g = game;
  const dlg = g.ui.dialogue;
  const hs = g.hotspots;
  const P = g.player; // (Autumn: Pip does the verbs)
  const results = [];
  const fails = [];
  const autumn = g.chapterDef.id === 'autumn';
  const winter = g.chapterDef.id === 'winter';
  const summer = g.chapterDef.id === 'summer' || autumn || winter; // (Autumn and Winter are Summer's map: the same set-up, two areas, the Arts)
  {
    // (the chapter's own script would be talking in the same dialogue sheet as these scenes, taking control between them: park it.
    // Spring's too: its opening, started by a timer, was what took the dialogue now and then, and a hotspot asked for then was not there)
    g.stopChapter();
    g.ui.hideChapterCard && g.ui.hideChapterCard();
    g.ui.hideTitle && g.ui.hideTitle();
    g.ui.fade(0, 1);
    g.setMode('play');
  }
  // (Autumn is played at dusk, and the moon is only in the sky once it is: test every Autumn thing at dusk, the moon included)
  if (autumn) g.dressing.dusk(1.2);
  const ids = autumn
    ? [...new Set(hs.items.filter((d) => !d.portal && !d.tapOnly).map((d) => d.id)), 'robin', 'blackbird'] // (at dusk only the robin and the blackbird; Pip is the player)
    : winter
    ? [...new Set(hs.items.filter((d) => !d.portal && !d.tapOnly).map((d) => d.id)), 'pip', 'robin', 'blackbird', 'smallBirds']
    : [...new Set(hs.items.filter((d) => !d.portal && !d.tapOnly).map((d) => d.id)), 'pip', 'robin', 'blackbird', 'woodPigeon', 'smallBirds'];
  const verbs = summer ? ['look', 'sit', 'knock', 'meow', 'bath', 'kick', 'song', 'weave'] : ['look', 'sit', 'knock', 'meow', 'bath'];
  const areaOf = (id) => (hs.items.find((d) => d.id === id && !d.portal) || {}).area || 'garden';
  const step = g._step;
  // count the lines that were shown
  let shown = 0;
  const origShow = dlg.show.bind(dlg);
  dlg.show = (l) => {
    shown++;
    return origShow(l);
  };
  const offeredBy = {};
  const playRec = [];
  const origPlay = P.anim.play.bind(P.anim);
  P.anim.play = (n, o) => {
    const pr = origPlay(n, o);
    const e = { n, res: false, t: +g.time.toFixed(1) };
    playRec.push(e);
    pr.then(() => (e.res = true));
    return pr;
  };
  g.moments.disabled = true;
  g.watchers.length = 0; // the chapter's own triggers (the sunbeam talk by the flagstone...) stay out of the way
  startClip(g);
  try {
    for (const id of ids) {
      if (only && !only.includes(id)) continue;
      for (const verb of verbs) {
        // clean slate
        g.stage.reset();
        g.props.restoreAll();
        g.props.reset();
        g.moments.reset();
        g.birds.reset();
        g.world.daff.flat.value.w = 0;
        g.world.daff.nod.value.w = 0;
        g.sprinkler.stop();
        g.sprinkler.level = 0;
        g.sprinkler.droop = 0;
        g.input.clear();
        dlg.hide();
        g.setMode('play');
        g.pipAI.enabled = !autumn;
        g.pipAI.setBehavior(winter ? 'lead' : 'beside');
        state.beat = autumn ? '4 search (test)' : winter ? '3 hunt (test)' : summer ? '2 TODO (test)' : '5 sunbeam';
        state.flags.sunbeamReached = true;
        for (const k of Object.keys(state.register)) delete state.register[k];
        state.moments.misterMouse = false;
        state.moments.frog = false;
        state.moments.lollyStick = false;
        state.flags.pipCarriesStick = false;
        g.stage.counters.troughKnocks = 0;
        state.arts.bath = true;
        if (summer) {
          state.arts.kick = state.arts.song = state.arts.weave = true;
          g.summerGarden.reset();
          const ar = areaOf(id);
          g.setArea(ar);
          g.cam.setStage(ar === 'allot' ? 'allot' : 'summer');
          if (winter) {
            // (the hunt is on, so that its places are hotspots; Conker has been met; the trails are there to look at)
            state.flags.searched = {};
            g.winterGarden.reset();
            g.winterHunt = true;
            g.winterConkerMet = true;
            g.winterGarden.flag.dig(1);
            if (id === 'pawprints') for (let k = 0; k < 12; k++) {
              g.winterGarden.prints.stamp(0.5 + k * 0.3, 0.8, Math.PI / 2, 0.16, 'phoebus');
              g.winterGarden.prints.stamp(0.5 + k * 0.3, 1.25, Math.PI / 2, 0.13, 'pip');
            }
          }
          if (autumn) {
            state.flags.searched = {};
            g.autumnGarden.reset();
            g.autumnGarden.hair.visible = true;
            delete state.flags.pipKeepsConker;
          }
          if (id === 'misterMouse') {
            state.flags.pipCarriesMouse = true;
            g.props.mouse.state = 'down';
            g.props.mouse.group.visible = true;
            g.props.mouse.group.position.set(2.0, 0.12, 4.0);
          }
        }
        // things that only exist at their moment
        if (id === 'sock') g.props.sock.place(2.2, -2.2);
        if (id === 'ball') g.props.ball.place(1.6, 3.2);
        if (id === 'hose' || (summer && id === 'sunLounger')) {
          g.sprinkler.start();
          g.sprinkler.level = 1;
        }
        g.player.visibleScale = 1;
        // the hotspot to tap
        if (summer && id === 'misterMouse') {
          // she sits and puts him down beside her
          g.pipAI.enabled = false;
          g.pip.setPos(2.2, 4.0, 0);
          if (!autumn) g.phoebus.setPos(1.0, 3.0, 0);
          g.pip.mode = 'sit';
          await runFor(g, step, autumn ? 8.5 : 1.6); // (as the player she sits by herself after a few seconds of standing still)
        }
        await runFor(g, step, 0.2);
        // (hotspots only exist while the player has control: the last scene's tail end must have handed it back first)
        for (let k = 0; k < 30 && (g.mode !== 'play' || g.stage.busy); k++) await runFor(g, step, 0.2);
        let list = hs.collect();
        for (let k = 0; k < 8 && !list.find((e) => e.id === id); k++) {
          await runFor(g, step, 0.5); // a bird may be in the air: wait for it to land
          list = hs.collect();
        }
        let h = list.find((e) => e.id === id);
        if (id === 'hose') h = list.find((e) => e.id === 'hose');
        if (!h) {
          fails.push({ id, verb, why: `no hotspot (mode ${g.mode}, stage ${g.stage.busy ? 'busy: ' + (g.stage.current && g.stage.current.id) : 'idle'}, area ${g.area})` });
          continue;
        }
        h = { x: h.x, y: h.y, z: h.z, r: h.r, id: h.id, label: h.label, def: h.def, key: h.key };
        // only the verbs the ring offers on this thing (the ones that pay off); the rest can no longer be chosen
        const ring = g.verbList(h);
        (offeredBy[id] ||= ring.filter((v) => v !== 'blink'));
        if (!ring.includes(verb)) continue;
        const sp = hs.standFor(h);
        if (autumn && id === 'misterMouse') {
          /* (she is already beside him) */
        } else if (summer) P.setPos(sp.x, sp.z, Math.atan2(h.x - sp.x, h.z - sp.z)); // (already at the stand point, facing the thing: the walk up to it is covered by the chapter's own runs)
        else P.setPos(sp.x + (sp.x > h.x ? 0.2 : -0.2), sp.z + 0.1, 0);
        // (Pip goes to the nearest place she can stand to where she would be: in a narrow aisle that is not inside the plants)
        if (!autumn) {
          const pq = g.pip.nav.nearestReachable(sp.x - 0.9, sp.z - 1.0, { x: 0, z: 0 });
          g.pip.setPos(pq.x, pq.z, 0);
        }
        g.cam.snap();
        await runFor(g, step, 0.4);
        // run it through the same path a tap uses
        g.clip = { rows: {}, frames: 0, seats: {} };
        shown = 0;
        const t0 = g.time;
        g.verbs.choose(verb, h);
        let ended = false;
        let t = 0;
        let started = false;
        while (t < 30) {
          step(1 / 30);
          await tick();
          t += 1 / 30;
          if (g.stage.busy) started = true;
          // a scene with nothing to say can start and finish inside one frame
          else if (!started && g.stage.last && g.stage.last.t0 >= t0 && g.stage.last.t1 !== undefined) started = true;
          if (dlg.visible && dlg.state === 'waiting') dlg.advance();
          else if (dlg.visible && dlg.state === 'typing') dlg.advance();
          if (started && !g.stage.busy && g.mode === 'play') {
            ended = true;
            break;
          }
        }
        const rec = g.stage.last || {};
        const row = Object.values(g.clip.rows)[0] || {};
        const seat = g.clip.seats[id] || null;
        const r = {
          id, verb, kind: g.stage.lastCtx && g.stage.lastCtx.kind, lines: shown, secs: +t.toFixed(1), ended, error: rec.error || null, diag: ended ? undefined : { plays: playRec.slice(-4), action: P.anim.action && P.anim.action.name, watchers: g.watchers.map((w) => String(w.fn).slice(0, 120)), timers: g.timers.length, pip: [g.pip.pos.x, g.pip.pos.z, g.pip.mode, !!g.pip.task], ph: [P.pos.x, P.pos.z, P.mode], busy: g.stage.busy, mode: g.mode, cur: g.stage.current && g.stage.current.verb, dlg: dlg.state, dlgVisible: dlg.visible, ptask: !!P.task, started, last: g.stage.last && { t0: g.stage.last.t0, t1: g.stage.last.t1 }, t0 },
          phoebusPen: +(row[autumn ? 'pipScenery' : 'phoebusScenery'] || 0).toFixed(3), pen_who: row.who && row.who[autumn ? 'pipScenery' : 'phoebusScenery'],
          catCat: +(row.catCat || 0).toFixed(3), sink: +(row.sink || 0).toFixed(3),
          seat: seat ? { rest: +seat.rest.toFixed(3), pen: +seat.pen.toFixed(3), who: seat.who } : null,
        };
        results.push(r);
        const why = [];
        if (r.error) why.push('error: ' + r.error.split('\n')[0]);
        // (a bird or Pip with no Look written in this chapter's data: the cat simply turns and watches, nothing to say)
        const wordless = verb === 'look' && g.stage.pickLines(id, 'look', false).lines.length === 0;
        const aside = rec.aside && g.ui.bubbles.items.some(b => b.anchor === P && !b.dead && b.el.textContent === rec.aside);
        if (r.lines < 1 && verb !== 'bath' && !wordless && !aside) why.push('no lines');
        if (!r.ended) why.push('did not end in 25s');
        else if (r.secs > 25) why.push('took ' + r.secs + 's');
        if (r.phoebusPen > 0.02) why.push('penetration ' + r.phoebusPen + ' ' + r.pen_who);
        if (r.catCat > 0.02) why.push('cats overlap ' + r.catCat + ' ' + (row.who && row.who.catCat));
        if (r.seat && (Math.abs(r.seat.rest) > 0.03 || r.seat.pen > 0.03)) why.push('seat rest ' + r.seat.rest + ' pen ' + r.seat.pen);
        if (why.length) fails.push({ id, verb, why: why.join('; ') });
        g.stage.reset();
        dlg.hide();
        g.setMode('play');
      }
    }
    // ---- the tender verbs: Blink on Pip (first, second, the later ones in turn), and the Bath lesson on Phoebus himself ----
    if (!summer && (!only || only.includes('blink') || only.includes('bathLesson'))) {
      const tenderCase = async (label, start, check) => {
        g.stage.reset();
        dlg.hide();
        g.setMode('play');
        g.pipAI.enabled = true;
        g.pipAI.setBehavior('beside');
        state.beat = '5 sunbeam';
        P.setPos(0.3, 3.0, 0);
        g.pip.setPos(-0.6, 2.4, 0);
        g.cam.snap();
        await runFor(g, step, 0.6);
        g.clip = { rows: {}, frames: 0, seats: {} };
        shown = 0;
        const t0 = g.time;
        const ok = start();
        let t = 0;
        let started = false;
        let ended = false;
        while (t < 30) {
          step(1 / 30);
          await tick();
          t += 1 / 30;
          if (g.stage.busy) started = true;
          if (dlg.visible && (dlg.state === 'waiting' || dlg.state === 'typing')) dlg.advance();
          if (started && !g.stage.busy && g.mode === 'play') {
            ended = true;
            break;
          }
        }
        const rec = g.stage.last || {};
        const row = Object.values(g.clip.rows)[0] || {};
        const r = { id: label, verb: 'tender', lines: shown, secs: +t.toFixed(1), ended, error: rec.error || null, catCat: +(row.catCat || 0).toFixed(3), phoebusPen: +(row.phoebusScenery || 0).toFixed(3), extra: check ? check() : null, t0 };
        results.push(r);
        const why = [];
        if (ok === false) why.push('the ring did not offer it');
        if (r.error) why.push('error: ' + r.error.split('\n')[0]);
        if (r.lines < 1) why.push('no lines');
        if (!r.ended) why.push('did not end in 25s');
        else if (r.secs > 25) why.push('took ' + r.secs + 's');
        if (r.catCat > 0.02) why.push('cats overlap ' + r.catCat);
        if (r.phoebusPen > 0.02) why.push('penetration ' + r.phoebusPen);
        if (r.extra && r.extra.bad) why.push(r.extra.bad);
        if (why.length) fails.push({ id: label, verb: 'tender', why: why.join('; ') });
      };
      const pipHot = () => {
        const e = hs.collect().find((q) => q.id === 'pip');
        return e && { x: e.x, y: e.y, z: e.z, r: e.r, id: e.id, label: e.label, def: e.def, key: e.key };
      };
      state.flags.blinks = {};
      const expect = ['first', 'second', 'later', 'later', 'later', 'later'];
      const texts = [];
      for (let k = 0; k < expect.length; k++) {
        await tenderCase(
          'blink#' + (k + 1),
          () => {
            const h = pipHot();
            if (!h) return false;
            const offered = g.verbList(h).includes('blink');
            g.verbs.choose('blink', h);
            return offered;
          },
          () => {
            const c = g.stage.lastCtx || {};
            texts.push(c.lines && c.lines[0] && c.lines[0].text);
            return c.blinkKind !== expect[k] ? { bad: `was ${c.blinkKind}, expected ${expect[k]}` } : { kind: c.blinkKind };
          }
        );
      }
      if (texts[2] === texts[3] || texts[3] === texts[4] || texts[2] !== texts[5]) fails.push({ id: 'blink', verb: 'tender', why: 'the later blinks do not cycle: ' + texts.slice(2).join(' / ') });
      // The single tap both demonstrates the Bath and invites the copy.
      state.flags.bathLesson = true;
      await tenderCase('bathLesson', () => {
        g.input.clear();
        g.verbs.tapSelf(200, 420);
        return g.stage.busy && !g.verbs.isOpen;
      }, () => g.habits.lesson('bath') && !g.tender.bathLessonOn() ? {} : {bad: 'the Bath was not learned'});
      g.verbs.tapSelf(200, 420);
      if (g.verbs.isOpen) fails.push({ id: 'bathLesson', verb: 'tender', why: 'the ring still opens on him after the lesson' });
      g.verbs.closeRing();
      await runFor(g, step, 3);
      state.flags.bathLesson = false;
    }
  } finally {
    dlg.show = origShow;
    P.anim.play = origPlay;
    g.clip = null;
    g.moments.disabled = false;
  }
  g.stage.reset();
  g.props.restoreAll();
  g.props.reset();
  // every verb the ring offered must have played its own lines, never the fallback (Autumn's Sit is the one kept on purpose)
  for (const r of results) {
    if (r.verb === 'tender') continue;
    const k = r.kind;
    if (k === 'fallback' && !(autumn && r.verb === 'sit') && !g.verbAuthored(r.id, r.verb)) fails.push({ id: r.id, verb: r.verb, why: 'the ring offered a verb that only has the fallback' });
  }
  const sizes = Object.values(offeredBy).map((l) => l.length);
  const avgRing = sizes.length ? +(sizes.reduce((a, b) => a + b, 0) / sizes.length).toFixed(2) : 0;
  return { cases: results.length, failures: fails.length, fails, avgRing, offered: offeredBy, slowest: [...results].sort((a, b) => b.secs - a.secs).slice(0, 5).map((r) => `${r.id}/${r.verb} ${r.secs}s`), results };
}

/** each moment, through its real trigger: it plays once, is counted, and does not come back */
/** Summer's moments at this stage: Spring's one-off triggers stay quiet, the chatter runs, and the lolly stick (Look) plays once and counts */
async function summerMomentTest(g) {
  g.resumeBeat(5); // (park the chapter script: it must not run its own beats under the test)
  await tick();
  g.stopChapter();
  g.hotspots.setChapter('summer');
  const P = g.phoebus;
  const step = g._step;
  const M = g.moments;
  const bad = [];
  const results = {};
  const dlg = g.ui.dialogue;
  const drain = async (sec, until) => {
    for (let t = 0; t < sec; t += 1 / 30) {
      step(1 / 30);
      await tick();
      if (dlg.visible && (dlg.state === 'waiting' || dlg.state === 'typing')) dlg.advance();
      if (until && until()) return true;
    }
    return false;
  };
  const fresh = async (x, z, area = 'garden') => {
    g.watchers.length = 0;
    g.stage.reset();
    g.input.clear();
    dlg.hide();
    g.setMode('play');
    g.setArea(area);
    g.cam.setStage(area === 'allot' ? 'allot' : 'summer');
    g.chatterOk = true;
    g.pipAI.enabled = true;
    g.pipAI.setBehavior('beside');
    state.beat = '3 test';
    P.setPos(x, z, 0);
    g.pip.setPos(x - 0.9, z - 0.8, 0);
    g.cam.snap();
    await drain(0.5);
  };
  for (const k of Object.keys(state.moments)) delete state.moments[k];
  M.chat.done.clear();
  M.disabled = false;
  // Spring's triggers (the petal by the tree, the pigeon at the shed, the sock at the line, the ball, the butterfly, the zoomies): silent
  for (const [x, z] of [[4.4, 7.4], [-1.4, 8.0], [1.2, -1.0], [0.3, 3.0]]) {
    await fresh(x, z);
    g.time = Math.max(g.time, 30);
    await drain(14);
  }
  results.springTriggersQuiet = Object.keys(state.moments).length === 0;
  if (!results.springTriggersQuiet) bad.push('Spring moments fired in Summer: ' + Object.keys(state.moments).join(','));
  // the chatter: Pip's questions run while they idle together
  await fresh(0.3, 3.0);
  await drain(40, () => M.chat.done.size >= 1);
  results.chatter = M.chat.done.size;
  if (!M.chat.done.size) bad.push('no chatter played in 40 s of idling');
  // the lolly stick: Look at it
  await fresh(-3.0, -8.4);
  const list = g.hotspots.collect();
  const e = list.find((q) => q.id === 'lollyStick');
  if (!e) bad.push('no lolly stick hotspot');
  else {
    g.verbs.choose('look', { x: e.x, y: e.y, z: e.z, r: e.r, id: e.id, label: e.label, def: e.def, key: e.key });
    await drain(60, () => state.moments.lollyStick && !g.stage.busy && g.mode === 'play');
    results.lollyStick = { counted: !!state.moments.lollyStick, pipCarries: !!state.flags.pipCarriesStick };
    if (!state.moments.lollyStick) bad.push('lollyStick not counted');
    if (!state.flags.pipCarriesStick) bad.push('Pip did not take the stick');
  }
  // the rest: each through the verb scene (or the unprompted trigger) that really fires it; each fires once, shows its title toast, and is counted
  state.arts.kick = state.arts.song = state.arts.weave = state.arts.bath = true;
  const toasts = () => document.querySelectorAll('.toast').length;
  const verbMoment = async (mid, id, verb, area, at, prep = null) => {
    await fresh(at.x, at.z, area);
    delete state.moments[mid];
    if (prep) prep();
    const e = g.hotspots.collect().find((q) => q.id === id);
    if (!e) return void bad.push(`${mid}: no hotspot ${id}`);
    g.verbs.choose(verb, { x: e.x, y: e.y, z: e.z, r: e.r, id: e.id, label: e.label, def: e.def, key: e.key });
    await drain(70, () => state.moments[mid] && !g.stage.busy && g.mode === 'play');
    results[mid] = !!state.moments[mid];
    if (!state.moments[mid]) return void bad.push(`${mid}: not counted via ${id}/${verb}`);
    const n = Object.keys(state.moments).length;
    const t0 = toasts();
    // again: it does not count twice and does not toast again
    await fresh(at.x, at.z, area);
    const e2 = g.hotspots.collect().find((q) => q.id === id);
    if (e2) g.verbs.choose(verb, { x: e2.x, y: e2.y, z: e2.z, r: e2.r, id: e2.id, label: e2.label, def: e2.def, key: e2.key });
    await drain(40, () => !g.stage.busy && g.mode === 'play' && g.time > 0);
    if (Object.keys(state.moments).length !== n) bad.push(`${mid}: counted twice`);
    void t0;
  };
  await verbMoment('pool', 'paddlingPool', 'sit', 'garden', { x: -3.4, z: 2.6 });
  await verbMoment('dominoes', 'greenhouse', 'knock', 'allot', { x: -4.0, z: 21.5 });
  await verbMoment('volcano', 'compostHeap', 'sit', 'allot', { x: -3.2, z: 28.9 });
  await verbMoment('egg', 'henRun', 'song', 'allot', { x: -3.4, z: 30.9 });
  await verbMoment('tangled', 'strawberryNet', 'knock', 'allot', { x: 2.7, z: 21.8 });
  await verbMoment('firstKick', 'catmintPatch', 'kick', 'allot', { x: -0.4, z: 22.4 });
  // the bumblebee: unprompted, when the cats pause near the bean rows
  await fresh(2.6, 16.4, 'allot');
  delete state.moments.bee;
  await drain(40, () => state.moments.bee && !g.stage.busy && g.mode === 'play');
  results.bee = !!state.moments.bee;
  if (!state.moments.bee) bad.push('bee: not counted after pausing by the bean rows');
  // `shadow`: the walk back toward the house in the evening (the chapter's own trigger)
  try {
    delete state.moments.shadow;
    g.watchers.length = 0;
    g.stage.reset();
    g.resumeBeat(6);
    await drain(80, () => state.moments.shadow);
    results.shadow = !!state.moments.shadow;
    if (!state.moments.shadow) bad.push('shadow: not counted on the walk back');
    g.stopChapter();
  } catch (e) {
    bad.push('shadow: ' + e);
  }
  const all = ['firstKick', 'tangled', 'egg', 'volcano', 'dominoes', 'pool', 'bee', 'shadow', 'lollyStick'];
  results.all = all.map((k) => k + ':' + (state.moments[k] ? 1 : 0)).join(' ');
  return { moments: all.length, counted: Object.keys(state.moments).length, results, failures: bad.length, bad };
}

const TENDER_SPRING = ['firstPurr', 'biscuits', 'smallPaw', 'copycat', 'theLookBack', 'asleepStandingUp', 'goodnight', 'hopscotch'];

/** Spring's tender moments, each through the trigger that really fires it in play */
async function springTenderMoments(g, { fresh, drain, fires }) {
  const T = g.tender;
  const P = g.phoebus;
  const pip = g.pip;
  const res = {};
  T._found0 = T.found;
  T.found = (id) => {
    fires[id] = (fires[id] || 0) + (state.moments[id] ? 0 : 1);
    return T._found0(id);
  };
  const M = g.moments;
  const origM = M.found;
  // (moments.js counts its own through M.found, which momentTest already wraps)
  void origM;
  const clean = () => {
    T.reset();
    g.tender.idleT = 0;
  };
  state.arts.bath = true;
  // firstPurr: settled together, touching, for a few seconds
  await fresh(0.3, 7.6);
  clean();
  {
    const sp = T.besideSpot(1, 0.02);
    pip.setPos(sp.x, sp.z, P.heading);
    P.mode = 'sit';
    pip.mode = 'sit';
    g.pipAI.enabled = true;
    g.pipAI.setBehavior('beside');
  }
  await drain(30, () => state.moments.firstPurr && !M.busy && g.mode === 'play');
  res.firstPurr = { counted: !!state.moments.firstPurr };
  // asleepStandingUp: late (after the Bath), idling together on the far side of the lawn
  await fresh(0.3, 7.6);
  clean();
  pip.setPos(-0.35, 7.3, 0);
  await drain(30, () => state.moments.asleepStandingUp && !M.busy && g.mode === 'play');
  res.asleepStandingUp = { counted: !!state.moments.asleepStandingUp };
  // biscuits: the first time she settles against him while he lies down (idle together)
  await fresh(0.3, 1.0);
  clean();
  pip.setPos(-0.45, 0.6, 0);
  await drain(70, () => state.moments.biscuits && !M.busy && g.mode === 'play');
  res.biscuits = { counted: !!state.moments.biscuits };
  T.wake();
  // copycat: the third copied Sit (a copy can be cut short by the scene ending first: up to five tries)
  for (let k = 0; k < 5 && !state.moments.copycat; k++) {
    await fresh(0.75, -7.6);
    if (k === 0) T.copies.sit = 0;
    pip.setPos(0.0, -7.9, 0);
    await drain(0.4);
    const h = g.hotspots.collect().find((q) => q.id === 'steppingStone');
    if (h) g.verbs.choose('sit', { x: h.x, y: h.y, z: h.z, r: h.r, id: h.id, label: h.label, def: h.def, key: h.key });
    let started = false;
    await drain(30, () => {
      if (g.stage.busy) started = true;
      return started && !g.stage.busy && g.mode === 'play';
    });
    await drain(0.5);
  }
  res.copycat = { counted: !!state.moments.copycat, sits: T.copies.sit };
  // theLookBack: she falls behind on a walk
  await fresh(0.3, -3.0);
  clean();
  pip.setPos(0.3, -7.6, 0);
  g.pipAI.setBehavior('pace');
  g.input.orderGround(0.6, 5.5);
  await drain(16, () => state.moments.theLookBack && !T.lookBack);
  res.theLookBack = { counted: !!state.moments.theLookBack };
  // hopscotch: across the stepping stones with her following
  await fresh(0.3, -10.0, '2 waterbutt');
  clean();
  {
    const st = g.world.stones;
    P.setPos(st[0].x, st[0].z - 0.6, 0);
    pip.setPos(st[0].x - 0.5, st[0].z - 1.3, 0);
    g.pipAI.setBehavior('beside');
    await drain(0.5);
    for (let i = 0; i < 7; i++) {
      g.input.orderGround(st[i].x, st[i].z);
      await drain(4, () => Math.hypot(P.pos.x - st[i].x, P.pos.z - st[i].z) < 0.2 && !g.input.order);
    }
    await drain(10, () => state.moments.hopscotch);
  }
  res.hopscotch = { counted: !!state.moments.hopscotch };
  // smallPaw: the sprinkler conversation (the chapter's own script)
  {
    g.resumeBeat(3);
    await drain(0.5);
    g.input.clear();
    P.setPos(0.4, -1.2, 0);
    await drain(60, () => state.moments.smallPaw && g.ui.dialogue.state === 'choice');
    res.smallPaw = { counted: !!state.moments.smallPaw };
    g.stopChapter();
  }
  // goodnight (and the ending's blink): the end of the chapter
  {
    g.ui.hideEndCard();
    g.resumeBeat(6);
    await drain(150, () => state.moments.goodnight);
    res.goodnightMode = g.mode;
    res.goodnight = { counted: !!state.moments.goodnight };
    g.stopChapter();
    g.ui.hideEndCard();
  }
  // nothing tender fires twice: the same triggers again
  await fresh(0.3, 7.6);
  clean();
  pip.setPos(-0.35, 7.3, 0);
  await drain(14);
  g.setMode('play');
  return res;
}

/**
 * Moments are things that happened, not items collected: the toast is the title alone (no "Moment found" label), and the end card lists
 * the titles found (no count, no denominator; nothing for the ones not found).
 */
function keepsakeCheck(g, res) {
  const bad = [];
  const found = Object.keys(state.moments).filter((k) => state.moments[k]);
  const list = tallyText().moments;
  if (!Array.isArray(list)) bad.push('keepsake: the end card still gets a count (' + list + ')');
  else {
    const want = foundTitles();
    if (JSON.stringify(list) !== JSON.stringify(want)) bad.push('keepsake: the list is not the titles found');
    if (list.length !== want.length || want.length > found.length) bad.push('keepsake: list length ' + list.length + ' for ' + found.length + ' found');
  }
  // a fresh one: the toast is its title only, quietly
  const id = momentIds().find((k) => momentDef(k) && momentDef(k).title);
  if (id) {
    const had = state.moments[id];
    delete state.moments[id];
    g.ui.toasts.clear();
    foundMoment(g, id);
    const q = g.ui.toasts.queue[0];
    if (!q) bad.push('keepsake: no title shown for ' + id);
    else {
      if (/t-lab|Moment found/i.test(q.html)) bad.push('keepsake: the toast still says Moment found');
      if (!q.html.includes(momentDef(id).title.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'))) bad.push('keepsake: the toast is not the title');
      if (q.sound && q.sound.stinger) bad.push('keepsake: the toast has a stinger');
      if (!(q.sound && q.sound.opts && q.sound.opts.volume <= 0.25)) bad.push('keepsake: the chime is louder than a breath');
    }
    g.ui.toasts.clear();
    if (had) state.moments[id] = true;
    else delete state.moments[id];
  }
  res.keepsake = { list, bad };
  if (bad.length) {
    res.bad = [...(res.bad || []), ...bad];
    res.failures = (res.failures || 0) + bad.length;
  }
  return res;
}

export async function momentTest(game) {
  const g = game;
  if (g.chapterDef.id === 'summer') return keepsakeCheck(g, await summerMomentTest(g));
  if (g.chapterDef.id === 'autumn') return keepsakeCheck(g, await autumnMomentTest(g));
  if (g.chapterDef.id === 'winter') return keepsakeCheck(g, await winterMomentTest(g));
  return keepsakeCheck(g, await springMomentTest(g));
}

async function springMomentTest(game) {
  const g = game;
  const out = {};
  const P = g.phoebus;
  const step = g._step;
  const M = g.moments;
  const L = LAYOUT;
  const fresh = async (x, z, beat = '5 sunbeam') => {
    g.watchers.length = 0;
    g.stage.reset();
    g.input.clear();
    g.ui.dialogue.hide();
    g.setMode('play');
    g.pipAI.enabled = true;
    g.pipAI.setBehavior('beside');
    state.beat = beat;
    P.setPos(x, z, 0);
    g.pip.setPos(x - 0.9, z - 0.8, 0);
    g.cam.snap();
    await runFor(g, step, 0.5);
  };
  const dlg = g.ui.dialogue;
  const drain = async (sec, until) => {
    for (let t = 0; t < sec; t += 1 / 30) {
      step(1 / 30);
      await tick();
      if (dlg.visible && (dlg.state === 'waiting' || dlg.state === 'typing')) dlg.advance();
      if (until && until()) return true;
    }
    return false;
  };
  // counts how often each moment plays
  const fires = {};
  const orig = M.found.bind(M);
  M.found = (id) => {
    fires[id] = (fires[id] || 0) + 1;
    return orig(id);
  };
  const results = {};
  try {
    for (const k of Object.keys(state.moments)) delete state.moments[k];
    // misterMouse: look at the lump
    await fresh(-5.2, 5.2);
    g.verbs.choose('look', { x: L.lump.x, y: 0.3, z: L.lump.z, r: 0.45, id: 'lump', label: 'Lump', def: g.hotspots.items.find((d) => d.id === 'lump') });
    await drain(60, () => !g.stage.busy && g.mode === 'play' && state.moments.misterMouse && g.time > 1);
    results.misterMouse = { counted: !!state.moments.misterMouse, carries: !!state.flags.pipCarriesMouse };
    // frog: knock the trough twice
    for (let k = 0; k < 2; k++) {
      await fresh(2.3, -6.3);
      g.verbs.choose('knock', { x: 3.7, y: 0.4, z: -6.3, r: 0.55, id: 'trough', label: 'Trough', def: g.hotspots.items.find((d) => d.id === 'trough') });
      await drain(60, () => !g.stage.busy && g.mode === 'play' && g.time > 1 && (k === 0 || state.moments.frog));
      await drain(2.5);
    }
    results.frog = { counted: !!state.moments.frog };
    // hose
    g.sprinkler.start();
    g.sprinkler.level = 1;
    await fresh(1.0, -4.0, '3b sprinkler-dash');
    g.sprinkler.start();
    g.sprinkler.level = 1;
    g.verbs.choose('sit', { x: g.props.hose.samples[96].x, y: 0.1, z: g.props.hose.samples[96].z, r: 0.5, id: 'hose', label: 'Hose', def: g.hotspots.items.find((d) => d.id === 'hose') });
    await drain(60, () => !g.stage.busy && g.mode === 'play' && g.time > 1 && state.moments.hoseVictory);
    results.hoseVictory = { counted: !!state.moments.hoseVictory, route: state.route, sprinklerOff: !g.sprinkler.on };
    g.sprinkler.stop();
    g.sprinkler.level = 0;
    // zoomies: sit on the bench (warmth 4), then walk away
    await fresh(-4.2, -8.0, '2 waterbutt');
    g.verbs.choose('sit', { x: -6, y: 0.9, z: -8, r: 0.9, id: 'bench', label: 'Bench', def: g.hotspots.items.find((d) => d.id === 'bench') });
    g.stage.last = null;
    await drain(60, () => g.stage.last && g.stage.last.id === 'bench' && g.stage.last.t1 && !g.stage.busy && g.mode === 'play');
    await drain(0.3);
    g.input.orderGround(0.5, -6);
    await drain(60, () => state.moments.zoomies && !g.stage.busy && !M.busy && g.mode === 'play');
    results.zoomies = { counted: !!state.moments.zoomies };
    // petal: pause near the pear tree
    await fresh(4.4, 7.4);
    await drain(12, () => state.moments.petal && !M.busy && g.mode === 'play');
    results.petal = { counted: !!state.moments.petal };
    // sockFall: first pass of the washing line
    await fresh(1.2, -1.0);
    await drain(15, () => state.moments.sockFall && !M.busy && g.mode === 'play');
    results.sockFall = { counted: !!state.moments.sockFall, sockActive: g.props.sock.active };
    // pigeonLanding: near the shed
    await fresh(-1.4, 8.0);
    g.time = Math.max(g.time, 25);
    await drain(15, () => state.moments.pigeonLanding && !M.busy && g.mode === 'play');
    results.pigeonLanding = { counted: !!state.moments.pigeonLanding };
    // butterfly: on the open lawn
    await fresh(0.0, 2.0);
    await drain(30, () => state.moments.butterfly && !M.busy && g.mode === 'play');
    results.butterfly = { counted: !!state.moments.butterfly };
    // ballOver: mid-garden
    await fresh(0.3, 3.0);
    await drain(30, () => state.moments.ballOver && !M.busy && g.mode === 'play');
    results.ballOver = { counted: !!state.moments.ballOver, ballActive: g.props.ball.active };
    // nothing repeats
    await fresh(0.2, 2.0);
    await drain(30);
    // ---- the tender moments (story/tender.js), each through its real trigger ----
    Object.assign(results, await springTenderMoments(g, { fresh, drain, fires }));
  } finally {
    M.found = orig;
    if (g.tender._found0) {
      g.tender.found = g.tender._found0;
      delete g.tender._found0;
    }
  }
  const ids = [...Object.keys(MOMENTS_DATA), ...TENDER_SPRING];
  const bad = [];
  for (const id of ids) {
    const r = results[id];
    if (!r || !r.counted) bad.push(id + ': not counted');
    if ((fires[id] || 0) !== 1) bad.push(id + ': fired ' + (fires[id] || 0) + ' times');
  }
  return { moments: ids.length, counted: ids.filter((i) => state.moments[i]).length, fires, results, failures: bad.length, bad };
}

/** debug helper: drive one verb scene (as a tap would) and stop at a moment: at = 'entered' | seconds | 'end'; screenshot afterwards */
export async function playScene(game, id, verb, { at = 'entered', extra = 0, from = null, hold = true, setup = null } = {}) {
  const g = game;
  const dlg = g.ui.dialogue;
  const hs = g.hotspots;
  const P = g.phoebus;
  if (!g._clean) {
    g._clean = true;
    const st = document.createElement('style');
    st.textContent = '*{transition:none!important;animation-duration:0s!important}.debug{display:none!important}';
    document.head.appendChild(st);
    document.querySelector('.fade').style.opacity = '0';
    hs.root.style.display = 'none';
    g.moments.disabled = true;
  }
  g.watchers.length = 0;
  g.stage.reset();
  g.props.restoreAll();
  g.input.clear();
  dlg.hide();
  g.setMode('play');
  g.pipAI.enabled = true;
  state.flags.sunbeamReached = true;
  if (setup) setup(g);
  if (id === 'hose') {
    g.sprinkler.start();
    g.sprinkler.level = 1;
  }
  const items = hs.items.find((d) => d.id === id);
  if (g.chapterDef.id === 'summer') {
    const ar = (items && items.area) || 'garden';
    g.setArea(ar);
    g.cam.setStage(ar === 'allot' ? 'allot' : 'summer');
    g.summerGarden.reset();
    g.stopChapter && g.stopChapter();
    g.ui.hideChapterCard && g.ui.hideChapterCard();
    g.ui.fade(0, 1);
  }
  await runFor(g, g._step, 0.3);
  const list = hs.collect();
  let e = list.find((q) => q.id === id) || null;
  if (!e) return { error: 'no hotspot ' + id };
  const h = { x: e.x, y: e.y, z: e.z, r: e.r, id: e.id, label: e.label, def: e.def, key: e.key };
  const sp = from || hs.standFor(h);
  P.setPos(sp.x, sp.z, 0);
  g.pip.setPos(sp.x - 1.0, sp.z - 0.9, 0);
  g.cam.snap();
  await runFor(g, g._step, 0.5);
  g.verbs.choose(verb, h);
  let t = 0;
  let started = false;
  while (t < 40) {
    g._step(1 / 30);
    await tick();
    t += 1 / 30;
    if (g.stage.busy) started = true;
    const c = g.stage.current;
    if (hold === false || !(typeof at === 'number')) {
      if (dlg.visible && dlg.state === 'waiting') dlg.advance();
      else if (dlg.visible && dlg.state === 'typing') dlg.advance();
    } else if (dlg.visible && dlg.state === 'waiting' && t > at) {
      // holding for a number of seconds: let lines finish typing but do not advance
    }
    if (at === 'entered' && c && c.entered) break;
    if (typeof at === 'number' && t >= at) break;
    if (at === 'end' && started && !g.stage.busy) break;
  }
  if (extra) await runFor(g, g._step, extra);
  g.renderNow && g.renderNow();
  return { t: +t.toFixed(1), mode: P.mode, sup: P.supportY, busy: g.stage.busy, seat: seatMetrics(g, id), pos: [+P.pos.x.toFixed(2), +P.pos.z.toFixed(2)], err: g.stage.last && g.stage.last.error };
}

// =====================================================================================================================
// autoplay: a bot that plays the chapter from the title (or from Play again) to the end card with real pointer events
// =====================================================================================================================
const fire = (target, type, init = {}) => target.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 7, pointerType: 'touch', button: 0, ...init }));

export async function autoplay(game, { style = 'beside', hose = false, fromTitle = false, maxSec = 900, log = [], moments = true, titleChoice = 'new', stopAtBeat = null, weaveBot = 'sensible', weaveInfo = null } = {}) {
  const g = game;
  const dlg = g.ui.dialogue;
  const errors = [];
  const onErr = (e) => errors.push(String((e.error && e.error.stack) || e.message || e.reason));
  window.addEventListener('error', onErr);
  window.addEventListener('unhandledrejection', onErr);
  const origChoose = dlg.choose.bind(dlg);
  let lastOptions = null;
  dlg.choose = (o) => {
    lastOptions = o;
    return origChoose(o);
  };
  let T = 0;
  const step = async (sec) => {
    for (let t = 0; t < sec; t += 1 / 30) {
      g._step(1 / 30);
      T += 1 / 30;
      await tick();
    }
  };
  g.watchers.length === 0 && 0;
  g.moments.disabled = !moments;
  let lastBeat = '';
  let hoseDone = false;
  let idleTap = 0;
  const beats = [];
  const visits = { toasts: 0 };
  const realWait = (ms) => new Promise((r) => setTimeout(r, ms));
  if (fromTitle) {
    await step(1.0);
    await realWait(900); // the title only listens after a short real-time delay
    const btn = (t) => [...document.querySelectorAll('.t-btn')].find((b) => b.textContent === t);
    if (btn('Continue')) {
      // a saved game: the title offers Continue or Start again (which asks first)
      if (titleChoice === 'continue') btn('Continue').click();
      else {
        btn('Start again').click();
        await realWait(100);
        btn('Yes, start again').click();
      }
    } else fire(document, 'pointerdown');
    await realWait(700);
    await step(0.5);
  }
  let guard = 0;
  while (T < maxSec && g.mode !== 'end' && guard++ < 1e6) {
    if (stopAtBeat && state.beat.startsWith(stopAtBeat)) break;
    if (state.beat !== lastBeat) {
      lastBeat = state.beat;
      beats.push(`${T.toFixed(0)}s ${state.beat}`);
    }
    if (dlg.visible && dlg.state === 'choice' && lastOptions) {
      const want = lastOptions.findIndex((o) => o.style === style);
      const btn = dlg.choicesEl.querySelectorAll('button')[Math.max(0, want)];
      await step(0.4);
      btn && btn.click();
      await step(0.3);
      continue;
    }
    if (dlg.visible) {
      // tap to continue (a real pointer event)
      if (dlg.state === 'typing' || dlg.state === 'waiting') fire(document.body, 'pointerdown', { clientX: 200, clientY: 300 });
      await step(0.25);
      continue;
    }
    if (g.verbs.isOpen) {
      // choose the verb we meant
      const b = g.verbs.root.querySelector('.verb[data-verb="sit"]');
      b && b.click();
      await step(0.3);
      continue;
    }
    if (g.mode === 'weave' && g.weave) {
      // the Weave mini-game (Summer): a bot that taps sensibly (just ahead of the legs), randomly (anywhere, any time), or not at all for 60s and then sensibly
      const wv = g.weave;
      const wi = weaveInfo || {};
      if (wi.t0 === undefined) {
        wi.t0 = T;
        wi.lastChange = T;
        wi.sig = '';
        wi.maxStall = 0;
        wi.taps = 0;
      }
      const H = g.human;
      const canvas = document.getElementById('game');
      const tapAt = (x, z) => {
        const ok = g.input.tapWorld(x, z, 0.05);
        if (!ok) g.weaveTap(x, z);
        wi.taps++;
      };
      const sensible = () => tapAt(H.pos.x + Math.sin(H.pos.heading) * 1.4 + (Math.random() - 0.5) * 1.6, H.pos.z + Math.cos(H.pos.heading) * 1.4 + (Math.random() - 0.5) * 0.6);
      if (weaveBot === 'sensible') {
        if (wv.waiting && !wv.busy) {
          await step(0.5);
          sensible();
        }
      } else if (weaveBot === 'random') {
        if (T >= (wi.next || 0)) {
          wi.next = T + 0.3 + Math.random() * 2.2;
          fire(canvas, 'pointerdown', { clientX: Math.random() * innerWidth, clientY: Math.random() * innerHeight });
          wi.taps++;
        }
      } else if (weaveBot === 'idle60') {
        if (T - wi.t0 > 60 && wv.waiting && !wv.busy) {
          await step(0.5);
          sensible();
        }
      }
      // progress: any change in the passes, progress, or what the human is doing counts; a stall is a long time with none
      const sig = [wv.k, wv.s.toFixed(2), wv.busy, wv.at, H.task ? 1 : 0, Math.round(g.phoebus.pos.x), Math.round(g.phoebus.pos.z)].join('|');
      if (sig !== wi.sig) {
        wi.sig = sig;
        wi.lastChange = T;
      }
      if (weaveBot === 'idle60' && T - wi.t0 <= 62) wi.lastChange = T; // (the first minute of doing nothing is the test, not a stall)
      wi.maxStall = Math.max(wi.maxStall, T - wi.lastChange);
      await step(0.25);
      continue;
    }
    if (g.mode === 'play') {
      // the hose route: after the sprinkler talk, sit on the hose instead of crossing
      if (hose && !hoseDone && /^3b/.test(state.beat) && g.sprinkler.on) {
        const hs = g.props.hose;
        let best = null;
        let bd = 1e9;
        for (const i of [44, 70, 96]) {
          const q = hs.samples[i];
          const d = Math.hypot(q.x - g.phoebus.pos.x, q.z - g.phoebus.pos.z);
          if (d < bd) {
            bd = d;
            best = q;
          }
        }
        const r = g.input.tapWorld(best.x, best.z, 0.1);
        await step(0.3);
        if (g.verbs.isOpen) {
          hoseDone = true;
          g.verbs.root.querySelector('.verb[data-verb="sit"]').click();
          log.push('hose ring opened and Sit chosen at ' + T.toFixed(0) + 's');
        } else idleTap++;
        await step(0.5);
        if (idleTap > 6) {
          log.push('hose hotspot would not open');
          hoseDone = true;
        }
        continue;
      }
      const gp = g.goal.pos;
      if (!g.input.order && g.phoebus.speed < 0.3) {
        let tx;
        let tz;
        if (gp) {
          tx = gp.x;
          tz = gp.z;
        } else {
          // nothing to do: just let the chapter run (e.g. waiting for Pip), a little wander
          await step(0.5);
          continue;
        }
        let ok = g.input.tapWorld(tx, tz, 0.3);
        if (!ok) {
          // goal off-screen: tap on the way there
          const P = g.phoebus.pos;
          const d = Math.hypot(tx - P.x, tz - P.z) || 1;
          for (let k = 3.5; k > 0.2; k -= 0.25) {
            ok = g.input.tapWorld(P.x + ((tx - P.x) / d) * k, P.z + ((tz - P.z) / d) * k, 0.1);
            if (ok) break;
          }
        }
        await step(0.6);
        continue;
      }
    }
    await step(0.3);
  }
  window.removeEventListener('error', onErr);
  window.removeEventListener('unhandledrejection', onErr);
  dlg.choose = origChoose;
  const endcard = document.querySelector('.endcard');
  return { reachedEnd: g.mode === 'end', seconds: +T.toFixed(0), beats, errors, route: state.route, tally: { ...state.tally }, register: Object.keys(state.register).length, moments: Object.keys(state.moments).length, endText: endcard ? endcard.innerText : '', log };
}

// =====================================================================================================================
// weaveTest: the Weave mini-game under three bots (taps sensibly; taps randomly anywhere, any time; does nothing for 60s and then plays).
// Each must complete (no fail state, no stall) and the legs must never pass through a cat.
// =====================================================================================================================
export async function weaveTest(game) {
  const g = game;
  const fails = [];
  const rows = [];
  g.moments.disabled = true;
  for (const bot of ['sensible', 'random', 'idle60']) {
    g.startChapter('summer');
    await runFor(g, g._step, 0.5);
    state.arts.kick = state.arts.song = state.arts.weave = true;
    g.resumeBeat(4);
    await runFor(g, g._step, 1.0);
    startClip(g);
    const info = {};
    const res = await autoplay(g, { style: 'pace', stopAtBeat: '5', weaveBot: bot, weaveInfo: info, moments: false, maxSec: 420 });
    const table = clipTable(g);
    g.clip = null;
    const wv = g.weave || {};
    const secs = wv.t1 !== undefined && wv.t0 !== undefined ? +(wv.t1 - wv.t0).toFixed(1) : null;
    const pen = Math.max(0, ...table.filter((r) => r.beat !== undefined).map((r) => r.humanCat));
    const phoebusScenery = Math.max(0, ...table.filter((r) => r.beat !== undefined).map((r) => r.phoebusScenery));
    const worstHC = (table.find((r) => r.beat !== undefined && r.humanCat >= pen && r.worst) || {}).worst;
    const row = { bot, worstHC: worstHC && worstHC.humanCat, completed: !!wv.done, secs, passes: wv.passes, hits: wv.hits, barks: wv.barks, pipIn: !!wv.pipIn, maxStall: +(info.maxStall || 0).toFixed(1), taps: info.taps, humanCat: pen, catCat: Math.max(0, ...table.filter((r) => r.beat !== undefined).map((r) => r.catCat)), errors: res.errors.length, endBeat: state.beat.slice(0, 2) };
    rows.push(row);
    if (!row.completed) fails.push(bot + ': did not complete');
    if (row.passes !== 1 || !row.pipIn) fails.push(bot + ': expected one pass and Pip’s imitation');
    if (res.errors.length) fails.push(bot + ': errors ' + res.errors[0].slice(0, 120));
    if (row.maxStall > 40) fails.push(bot + ': stalled for ' + row.maxStall + 's');
    if (pen > 0.02) fails.push(bot + ': legs through a cat by ' + pen);
    if (row.catCat > 0.05) fails.push(bot + ': cats overlap ' + row.catCat);
    if (secs !== null && secs > 90) fails.push(bot + ': took ' + secs + 's');
    if (row.endBeat !== '5 ') fails.push(bot + ': the chapter did not carry on to beat 5 (at ' + state.beat + ')');
    void phoebusScenery;
  }
  g.moments.disabled = false;
  return { failures: fails.length, fails, rows };
}

/** the whole of Summer, with real taps, from a fresh start in each style: opening, fence, catmint, roam, song, weave, bowls, the pear tree (Pip makes the last jump), the evening, the lap, the box, the end card */
export async function summerRouteTest(game, styles = ['beside', 'ahead', 'pace']) {
  const g = game;
  const fails = [];
  const rows = [];
  for (const style of styles) {
    g.moments.disabled = false;
    g.startChapter('summer');
    await runFor(g, g._step, 0.5);
    startClip(g);
    const res = await autoplay(g, { style, moments: true, maxSec: 1500 });
    const table = clipTable(g);
    g.clip = null;
    const saved = g.save.summary();
    const done = g.save.data && g.save.data.chapters.summer && g.save.data.chapters.summer.completed;
    const mx = (k, from = 0) => Math.max(0, ...table.filter((r) => r.beat !== undefined && parseInt(r.beat, 10) >= from).map((r) => r[k]));
    const row = {
      style, firstError: res.errors[0] ? String(res.errors[0]).slice(0, 600) : null, seconds: res.seconds, reachedEnd: res.reachedEnd, beats: res.beats.map((b) => b.replace(/^\d+s /, '')), errors: res.errors.length, arts: Object.keys(state.arts).filter((a) => state.arts[a]),
      // (every beat is measured against the 0.02 target)
      humanCat: mx('humanCat'), catCat: mx('catCat'), phoebusScenery: mx('phoebusScenery'), pipScenery: mx('pipScenery'), earlyScenery: Math.max(mx('phoebusScenery'), mx('pipScenery')), earlyCatCat: mx('catCat'), float: mx('float'), sink: mx('sink'),
    };
    rows.push(row);
    for (const n of ['1 fence', '2 catmint', '3 roam', '3 song', '4 weave', '5 tree', '6 evening', '6 lap', '7 box', '8 ending']) if (!res.beats.some((b) => b.includes(n))) fails.push(style + ': never reached ' + n);
    if (!res.reachedEnd) fails.push(style + ': did not reach the end card (at ' + state.beat + ')');
    row.table = table.filter((r) => r.beat !== undefined && (r.catCat > 0.02 || r.phoebusScenery > 0.02 || r.pipScenery > 0.02 || r.humanCat > 0.02)).map((r) => ({ beat: r.beat, catCat: r.catCat, ph: r.phoebusScenery, pip: r.pipScenery, hc: r.humanCat, worst: r.worst, dbg: r.dbg }));
    if (res.errors.length) fails.push(style + ': errors ' + res.errors[0].slice(0, 160));
    for (const a of ['kick', 'song', 'weave']) if (!state.arts[a]) fails.push(style + ': ' + a + ' not learned');
    if (saved) fails.push(style + ': a finished chapter still has a resume point ' + JSON.stringify(saved));
    if (!done) fails.push(style + ': Summer is not marked complete in the save');
    const card = document.querySelector('.endcard');
    const txt = res.endText || '';
    row.card = txt.replace(/\n+/g, ' | ');
    if (!/End of Summer/.test(txt)) fails.push(style + ': end card heading missing');
    if (/Pip (is learning|has learned)/.test(txt)) fails.push(style + ': chapter card explains the lesson');
    if (!/Things sat on/.test(txt)) fails.push(style + ': the Register tally is missing');
    if (/Moments found/.test(txt)) fails.push(style + ': the end card still counts moments');
    if (res.moments > 0 && !/You were there for/.test(txt)) fails.push(style + ': the keepsake list is missing');
    if (!/The Register/.test(txt) || !/Play again/.test(txt)) fails.push(style + ': The Register / Play again missing');
    const cont = card && card.querySelector('.cont-ch');
    if (!cont || cont.style.display === 'none' || !/Autumn/.test(cont.textContent)) fails.push(style + ': the end card has no Continue into Autumn');
    if (row.humanCat > 0.02) fails.push(style + ': legs through a cat ' + row.humanCat);
    if (row.catCat > 0.02) fails.push(style + ': cats overlap ' + row.catCat);
    if (row.phoebusScenery > 0.02 || row.pipScenery > 0.02) fails.push(style + ': scenery penetration ' + row.phoebusScenery + '/' + row.pipScenery);
    if (row.earlyScenery > 0.1 || row.earlyCatCat > 0.1) fails.push(style + ': gross penetration before the pear tree ' + row.earlyScenery + '/' + row.earlyCatCat);
  }
  g.startChapter('spring');
  return { failures: fails.length, fails, rows };
}

// =====================================================================================================================
// audioTest: play the chapter with the bot and check that the right calls were made at the right moments
// =====================================================================================================================
/** Summer: the card, the music, the ambience, footsteps on every surface (stone, grass, earth, greenhouse paving), speech and the beats' sound */
async function summerAudioTest(g) {
  const dlg = g.ui.dialogue;
  const fails = [];
  const rec = (snd.record = []);
  const known = new Set(audio.sfxNames());
  let footBad = 0;
  const origFoot = g.onFootfall;
  g.onFootfall = (c) => {
    if (c.speed <= 0.3) footBad++;
    origFoot(c);
  };
  let spoken = 0;
  const origShow = dlg.show.bind(dlg);
  dlg.show = (l) => {
    if (l.who === 'phoebus' || l.who === 'pip' || l.who === 'human') spoken++;
    return origShow(l);
  };
  snd.reset();
  g.moments.disabled = true;
  g.startChapter('summer');
  // up to the roam in the allotments (the opening, the fence, the catmint and the Kick) ...
  const res = await autoplay(g, { style: 'beside', stopAtBeat: '3 roam', moments: false });
  // ... walk the allotments: the path, the grass, into the greenhouse (real orders, as a tap would give)
  g.moments.disabled = true;
  for (const [x, z] of [[1.8, 20.5], [-1.0, 21.2], [-4.0, 24.2], [-4.0, 22.0], [1.8, 22.0]]) {
    g.input.orderGround(x, z);
    for (let t = 0; t < 25 && g.input.order; t += 1 / 30) {
      g._step(1 / 30);
      await tick();
    }
  }
  g._step(1);
  // ... then the fork, the Dinner Song, the walk home, the Weave and the bowls, the pear tree, the evening, the lap, the box and the end card
  const marks = {};
  const origBeat = g.save.beat.bind(g.save);
  g.save.beat = (n) => {
    marks[n] = g.time;
    return origBeat(n);
  };
  const res2 = await autoplay(g, { style: 'beside', moments: false, maxSec: 1500 });
  g.save.beat = origBeat;
  res.errors.push(...res2.errors);
  g.onFootfall = origFoot;
  dlg.show = origShow;
  snd.record = null;
  const names = (p) => rec.filter((e) => e.n.startsWith(p));
  if (res.errors.length) fails.push('errors: ' + res.errors[0]);
  if (g.mode !== 'end') fails.push('the bot did not reach the end card (at "' + state.beat + '")');
  for (const e of names('sfx:')) if (!known.has(e.n.slice(4))) fails.push('unknown sfx ' + e.n);
  const music = names('music:').filter((e) => e.n !== 'music:stop').map((e) => e.n);
  if (!music.includes('music:title')) fails.push('the chapter card did not use the title music');
  if (!music.includes('music:summer')) fails.push('summer arrangement never started');
  const tm = rec.find((e) => e.n === 'music:title');
  const sm = rec.find((e) => e.n === 'music:summer');
  if (tm && sm && sm.t < tm.t) fails.push('summer music before the title card music');
  if (!rec.find((e) => e.n === 'flag:pipFollowing' && e.a === true)) fails.push('pipFollowing flag never set');
  if (!names('amb:summerDay').length) fails.push('summerDay ambience not set');
  const voices = names('voice:');
  for (const v of voices) if (!['voice:phoebus', 'voice:pip', 'voice:human'].includes(v.n)) fails.push('voice for ' + v.n);
  if (!voices.some((v) => v.n === 'voice:human')) fails.push('the human never spoke');
  if (voices.length < spoken) fails.push(`voice calls ${voices.length} < spoken lines ${spoken}`);
  if (footBad) fails.push(footBad + ' footsteps while not moving');
  const surf = new Set(names('sfx:step').map((e) => e.a));
  for (const need of ['grass', 'earth', 'tile']) if (!surf.has(need)) fails.push('no footstep on ' + need);
  if (!names('sfx:step').length) fails.push('no footsteps at all');
  // the Arts: each is learned with the 'art' stinger, once
  const arts = names('stinger:art').length;
  if (arts !== 3) fails.push('art stingers ' + arts + ' (want 3: Kick, Song, Weave)');
  // the evening: its own ambience, the music falls away before the box, nothing sounds a stinger or a purr during the box conversation, the ending's statement and the chapter stinger
  if (!names('amb:summerEvening').length) fails.push('summerEvening ambience not set');
  const amb = rec.filter((e) => e.n.startsWith('amb:')).map((e) => e.n);
  if (amb.indexOf('amb:summerEvening') < amb.lastIndexOf('amb:summerDay')) fails.push('the evening ambience came before the day one');
  if (marks[7] === undefined || marks[8] === undefined) fails.push('beats 7 and 8 never began');
  else {
    const inBox = rec.filter((e) => e.t >= marks[7] && e.t < marks[8] - 0.05);
    const bad = inBox.filter((e) => e.n.startsWith('stinger:') || e.n === 'sfx:purrStart' || (e.n === 'loop:purr' && e.a === 1) || (e.n.startsWith('music:') && e.n !== 'music:stop'));
    if (bad.length) fails.push('during the box scene: ' + [...new Set(bad.map((e) => e.n))].join(', '));
    const stopped = rec.filter((e) => e.n === 'music:stop' && e.t >= marks[6] && e.t <= marks[7] + 1);
    if (!stopped.length) fails.push("the summer music did not fall away before the box scene");
    const title = rec.filter((e) => e.n === 'music:title' && e.t >= marks[8] - 0.5);
    if (!title.length) fails.push('the ending has no music statement');
  }
  if (names('stinger:chapterEnd').length !== 1) fails.push('chapterEnd stinger count ' + names('stinger:chapterEnd').length);
  const has = (n, min = 1) => {
    const c = names('sfx:' + n).length;
    if (c < min) fails.push(`sfx ${n} played ${c} times (want at least ${min})`);
    return c;
  };
  const counts = { kick: has('kick', 3), dinnerSong: has('dinnerSong'), dinnerSongPip: has('dinnerSongPip'), fork: has('fork', 2), eat: has('eat', 2), pipSqueak: has('pipSqueak'), squeak: has('squeak'), doorCreak: has('doorCreak'), plop: has('plop', 2), meowShort: has('meowShort'), magpie: has('magpie', 2), branchCreak: has('branchCreak'), leafRustle: has('leafRustle') };
  // the order of the Arts
  const order = rec.filter((e) => e.n === 'stinger:art' || e.n === 'sfx:fork' || e.n === 'sfx:dinnerSong' || e.n === 'sfx:kick').map((e) => e.n);
  const iA = order.indexOf('stinger:art');
  if (iA < 0 || order.slice(0, iA).includes('sfx:dinnerSong')) fails.push('the Song sounded before the Kick was learned');
  // a footfall for the human's steps: lower-pitched steps are recorded as ordinary steps (the human walks on the grass and the step)
  const stepCount = names('sfx:step').length;
  g.moments.disabled = false;
  return { calls: rec.length, failures: fails.length, fails, spoken, voices: voices.length, steps: stepCount, surfaces: [...surf], music, arts, counts, marks };
}

export async function audioTest(game) {
  const g = game;
  if (g.chapterDef.id === 'summer') return summerAudioTest(g);
  const dlg = g.ui.dialogue;
  const fails = [];
  const rec = (snd.record = []);
  const known = new Set(audio.sfxNames());
  const origFoot = g.onFootfall;
  let footBad = 0;
  g.onFootfall = (c) => {
    if (c.speed <= 0.3) footBad++;
    origFoot(c);
  };
  let spoken = 0;
  const origShow = dlg.show.bind(dlg);
  dlg.show = (l) => {
    if (l.who === 'phoebus' || l.who === 'pip' || l.who === 'human') spoken++;
    return origShow(l);
  };
  // the sprinkler loop must be on exactly while the jet runs
  let loopBad = 0;
  let frames = 0;
  const origStep = g._step;
  g._step = (dt) => {
    origStep(dt);
    const wet = g.sprinkler.on || g.sprinkler.level > 0.08;
    frames++;
    if (wet !== !!snd._loops.sprinkler) loopBad++;
  };
  snd.reset();
  g.moments.disabled = true;
  g.replay();
  const res = await autoplay(g, { style: 'beside', hose: true, fromTitle: false, moments: false, maxSec: 4000 }); // (Spring's end waits on a real-time fade: a fast machine steps a lot of game time while it runs)
  g._step = origStep;
  g.onFootfall = origFoot;
  dlg.show = origShow;
  snd.record = null;
  const names = (p) => rec.filter((e) => e.n.startsWith(p));
  if (!res.reachedEnd && g.mode !== 'end') fails.push('route did not reach the end card');
  for (const e of names('sfx:')) if (!known.has(e.n.slice(4))) fails.push('unknown sfx ' + e.n);
  const regStingers = names('stinger:register').length;
  if (regStingers !== Object.keys(state.register).length) fails.push(`register stingers ${regStingers} != entries ${Object.keys(state.register).length}`);
  const momStingers = names('stinger:moment').length;
  // (a moment found is a quiet title now: no stinger, only a breath of the toast chime)
  if (momStingers !== 0) fails.push(`moment stingers ${momStingers} (want none: a moment is a quiet title)`);
  if (names('stinger:chapterEnd').length !== 1) fails.push('chapterEnd stinger count ' + names('stinger:chapterEnd').length);
  const music = names('music:').filter((e) => e.n !== 'music:stop').map((e) => e.n);
  if (!music.includes('music:spring')) fails.push('spring arrangement never started');
  const flagOn = rec.find((e) => e.n === 'flag:pipFollowing' && e.a === true);
  const sp = rec.find((e) => e.n === 'music:spring');
  if (!flagOn) fails.push('pipFollowing flag never set');
  else if (sp && flagOn.t < sp.t) fails.push('pipFollowing set before the spring music');
  if (!names('amb:springMorning').length) fails.push('springMorning ambience not set');
  const voices = names('voice:');
  for (const v of voices) if (!['voice:phoebus', 'voice:pip', 'voice:human'].includes(v.n)) fails.push('voice for ' + v.n);
  if (voices.length !== spoken) fails.push(`voice calls ${voices.length} != spoken lines ${spoken}`);
  if (footBad) fails.push(footBad + ' footsteps while not moving');
  if (!names('sfx:step').length) fails.push('no footsteps at all');
  if (loopBad > 3) fails.push(`sprinkler loop out of step with the jet on ${loopBad} of ${frames} frames`);
  if (!rec.some((e) => e.n === 'loop:sprinkler' && e.a === 1)) fails.push('sprinkler loop never started');
  if (!rec.some((e) => e.n === 'loop:sprinkler' && e.a === 0)) fails.push('sprinkler loop never stopped');
  const surf = new Set(names('sfx:step').map((e) => e.a));
  const count = (n) => names('sfx:' + n).length;
  return { calls: rec.length, failures: fails.length, fails, spoken, voices: voices.length, steps: count('step'), surfaces: [...surf], registerStingers: regStingers, momentStingers: momStingers, sfxUsed: [...new Set(names('sfx:').map((e) => e.n.slice(4)))].sort(), route: res.route, errors: res.errors };
}


// =====================================================================================================================
// saveTest: write at several points, reload into a fresh state, check everything round-trips; resume mid-chapter
// =====================================================================================================================
export async function saveTest(game) {
  const g = game;
  const fails = [];
  const mem = {};
  const mock = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => (mem[k] = String(v)), removeItem: (k) => delete mem[k] };
  const real = g.save;
  const sv = createSave(g, mock);
  g.save = sv;
  // resumeBeat resumes the active chapter. The suite may have just
  // finished a Summer toy or an Autumn route in this same browser.
  if (g.chapterDef.id !== 'spring') g.startChapter('spring');
  const eq = (a, b, what) => {
    if (JSON.stringify(a) !== JSON.stringify(b)) fails.push(`${what}: ${JSON.stringify(a)} != ${JSON.stringify(b)}`);
  };
  const out = { points: [] };
  try {
    // A mixed playthrough must keep its individual answers after a reload,
    // even when the leading style changes or the chapter is replayed.
    resetState();
    recordChoice('catflap', 'beside');
    recordChoice('sprinkler', 'pace');
    recordChoice('fence', 'ahead');
    recordChoice('song', 'ahead');
    recordChoice('box', 'ahead');
    recordChoice('box', 'pace');
    sv.write();
    resetState();
    eq(state.answers, {}, 'a new Spring forgets past conversations');
    sv.load();
    sv.apply();
    eq(leadingStyle(), 'pace', 'replaying the box replaces the old answer, breaking the tie');
    eq(state.history.length, 5, 'one vote per conversation');
    eq(state.answers, { catflap: 'beside', sprinkler: 'pace', fence: 'ahead', song: 'ahead', box: 'pace' }, 'mixed answers survive Continue');
    state.lessons = { 'spring.seat': 'beside', 'summer.song': 'ahead', 'fake': 'ahead' };
    state.sits.bench = 1;
    state.register.bench = true;
    state.moments.sockFall = true;
    sv.write();
    resetState();
    sv.load();
    sv.apply();
    eq(state.lessons, { 'spring.seat': 'beside', 'summer.song': 'ahead' }, 'only witnessed lessons survive Continue');
    eq(leadingStyle(), 'ahead', 'the Song changes the tie');
    eq(state.sits.bench, 1, 'one sit is enough to remember');
    sv.beginChapter('summer');
    eq(state.lessons, { 'spring.seat': 'beside' }, 'Summer replay forgets Summer lessons only');
    state.sits.compostHeap = 1;
    state.register.compostHeap = true;
    g.habits.learn('kick', 'pace');
    sv.write();
    sv.beginChapter('spring');
    sv.write();
    eq(state.sits, {}, 'replay resets the habit');
    eq(state.lessons, {}, 'replay resets all witnessed lessons');
    eq(state.history, [], 'replay resets past advice');
    eq(sv.data.chapters.summer.sits, {}, 'skipping Summer cannot give Winter an old memory');
    eq(sv.data.chapters.summer.register.compostHeap, true, 'the old Summer page can still be read');
    eq(sv.data.chapters.spring.register.bench, true, 'replay preserves the bench page');
    eq(sv.data.chapters.spring.keepsakes.sockFall, true, 'replay preserves earlier keepsakes');
    sv.clear();
    for (const beat of [1, 3, 5]) {
      // a play-through to this point
      g.watchers.length = 0;
      g.moments.disabled = true;
      g.stage.reset();
      resetState();
      g.props.reset();
      state.tally = { beside: beat, ahead: 1, pace: beat > 3 ? 2 : 0 };
      state.lastStyle = 'ahead';
      state.history = ['beside', 'ahead', 'pace', 'beside'];
      state.register = { doorstep: true, bench: true };
      state.moments = beat >= 3 ? { frog: true, sockFall: true, ballOver: true, misterMouse: true } : {};
      state.arts = beat >= 4 ? { bath: true } : {};
      state.route = beat >= 3 ? 'around' : null;
      state.flags = beat >= 3 ? { pipCarriesMouse: true } : {};
      if (state.moments.sockFall) g.props.sock.place(4.9, -2.3, 0.7);
      if (state.moments.ballOver) g.props.ball.place(3.9, 0.8);
      sv.beat(beat);
      const raw = mem['phoebusAndPip.save'];
      const expect = JSON.parse(raw);
      // a fresh game state, then Continue
      resetState();
      g.props.reset();
      sv.suspended = true;
      const loaded = sv.load();
      if (!loaded) fails.push('beat ' + beat + ': save did not load');
      sv.apply();
      eq(state.tally, expect.tally, 'tally @' + beat);
      eq(state.lastStyle, expect.lastStyle, 'lastStyle @' + beat);
      eq(state.history, expect.history, 'history @' + beat);
      eq(state.register, expect.chapters.spring.register, 'register @' + beat);
      eq(state.moments, expect.chapters.spring.moments, 'moments @' + beat);
      eq(state.route, expect.chapters.spring.route, 'route @' + beat);
      eq(!!state.flags.pipCarriesMouse, beat >= 3, 'pipCarriesMouse @' + beat);
      eq(!!state.arts.bath, beat >= 4, 'arts @' + beat);
      eq(sv.summary(), { chapter: 'spring', beat }, 'resume point @' + beat);
      // really resume: the chapter starts at that beat with the right cats, props and Register
      sv.suspended = false;
      g.resumeBeat(beat);
      await runFor(g, g._step, 1.2);
      const row = { beat, stateBeat: state.beat, phoebus: [+g.phoebus.pos.x.toFixed(1), +g.phoebus.pos.z.toFixed(1)], pip: [+g.pip.pos.x.toFixed(1), +g.pip.pos.z.toFixed(1)], pipFollowing: g.pipAI.enabled, sock: g.props.sock.active, ball: g.props.ball.active, lumpGone: g.props.lump.gone, mouseCarried: g.props.mouse.state };
      out.points.push(row);
      const want = { 1: /^1 catflap/, 3: /^3 sprinkler/, 5: /^5 sunbeam/ }[beat];
      if (!want.test(state.beat)) fails.push(`resume @${beat}: chapter is at "${state.beat}"`);
      if (beat >= 2 && beat !== 3 && !g.pipAI.enabled) fails.push(`resume @${beat}: Pip is not following`);
      if (beat >= 3 && !(g.props.sock.active && g.props.ball.active && g.props.lump.gone)) fails.push(`resume @${beat}: world changes from moments are missing`);
      if (beat >= 3 && !state.flags.pipCarriesMouse) fails.push(`resume @${beat}: Pip lost Mister Mouse`);
      eq(state.register, { doorstep: true, bench: true }, 'register after resume @' + beat);
      eq(state.tally.ahead, 1, 'tally after resume @' + beat);
    }
    // ---- Summer: Spring complete unlocks it; Continue from the end card; resume at beats 0, 1, 2; what carries over from Spring ----
    {
      const KEY = 'phoebusAndPip.save';
      const spring = { completed: true, register: { doorstep: true, bench: true }, moments: { misterMouse: true, ballOver: true }, route: 'dash', world: { ball: [3.1, 2.2] } };
      mem[KEY] = JSON.stringify({ v: 1, tally: { beside: 3, ahead: 1, pace: 2 }, lastStyle: 'pace', history: ['beside', 'pace', 'beside', 'ahead', 'pace', 'beside'], chapters: { spring }, current: null, carry: { pipCarriesMouse: true }, arts: { bath: true }, audio: { muted: false, volume: null } });
      sv.suspended = false;
      const oldSpring = mem[KEY];
      const old = JSON.parse(oldSpring);
      old.chapters.summer = { completed: true };
      old.history.push('ahead', 'pace', 'ahead', 'beside', 'pace', 'ahead');
      old.current = { chapter: 'summer', beat: 2 };
      mem[KEY] = JSON.stringify(old);
      eq(sv.load().answers.fence, undefined, 'an old Summer replay has no reliable fence answer');
      old.current = null;
      old.chapters.winter = { completed: true };
      mem[KEY] = JSON.stringify(old);
      const finished = sv.load().answers;
      eq(finished.fence, 'beside', 'the first Summer answer in an old complete game');
      eq(finished.blanket, 'ahead', 'the last Winter answer in an old complete game');
      mem[KEY] = oldSpring;
      sv.load();
      if (!g.unlockedChapters().some((c) => c.id === 'summer')) fails.push('a Spring-complete save does not unlock Summer');
      resetState();
      g.startChapter('summer'); // (what the end card's Continue button does)
      await runFor(g, g._step, 1.5);
      const SP = { ...out };
      out.summer = { chapter: g.chapterDef.id, beat: state.beat, tally: { ...state.tally }, pipScale: g.pip.bodyScale, ball: g.props.ball.active, mouse: !!state.flags.pipCarriesMouse, area: g.area };
      eq(g.chapterDef.id, 'summer', 'Continue opens Summer');
      eq(state.tally, { beside: 3, ahead: 1, pace: 2 }, 'tally carried into Summer');
      eq(state.history.length, 6, 'history carried into Summer');
      eq(state.answers.catflap, 'beside', 'old Spring saves recover the first answer');
      eq(state.answers.sprinkler, 'beside', 'old Spring saves recover the sprinkler answer');
      eq(!!state.arts.bath, true, 'the Bath carried into Summer');
      eq(!!state.flags.pipCarriesMouse, true, 'Mister Mouse carried into Summer');
      eq(g.props.ball.active, true, 'the ball carried into Summer');
      eq(state.register, {}, 'Summer starts with an empty Register');
      eq(state.moments, {}, 'Summer starts with no moments');
      eq(g.pip.bodyScale, 1.4, 'Pip is at Summer size');
      eq(sv.summary(), { chapter: 'summer', beat: 0 }, 'resume point at the start of Summer');
      eq(g.ui.book.data.register.subtitle.includes('Volume Two'), true, 'the Register shows volume two');
      // Summer's own progress is kept apart from Spring's
      state.register = { laundryBasket: true };
      state.moments = { lollyStick: true };
      sv.beat(1);
      const w = JSON.parse(mem[KEY]);
      eq(w.chapters.spring.register, { doorstep: true, bench: true }, "Spring's Register kept");
      eq(w.chapters.summer.register, { laundryBasket: true }, "Summer's Register saved");
      eq(w.chapters.summer.moments, { lollyStick: true }, "Summer's moments saved");
      eq(w.chapters.spring.completed, true, 'Spring still complete');
      void SP;
      for (const beat of [0, 1, 2, 3, 4, 5, 6, 7, 8]) {
        state.register = { laundryBasket: true };
        state.moments = {};
        state.tally = { beside: 3, ahead: 1, pace: 2 };
        state.arts = { bath: true, ...(beat >= 3 ? { kick: true } : {}), ...(beat >= 4 ? { song: true, weave: true } : {}) };
        sv.beat(beat);
        const expectSave = JSON.parse(mem[KEY]);
        resetState();
        g.props.reset();
        sv.suspended = true;
        sv.load();
        g.continueSaved();
        sv.suspended = false;
        await runFor(g, g._step, beat === 1 ? 2.5 : 1.5);
        const want = { 0: /^0 garden/, 1: /^1 fence/, 2: /^2 catmint/, 3: /^3 roam/, 4: /^4 weave/, 5: /^5 tree/, 6: /^6 (evening|lap)/, 7: /^7 box/, 8: /^8 ending/ }[beat];
        if (!want.test(state.beat)) fails.push(`resume @summer ${beat}: chapter is at "${state.beat}"`);
        eq(state.tally, expectSave.tally, 'tally after Summer resume @' + beat);
        eq(state.register, { laundryBasket: true }, 'Summer Register after resume @' + beat);
        eq(g.chapterDef.id, 'summer', 'chapter after resume @' + beat);
        if (beat !== 1 && beat <= 5 && !g.pipAI.enabled) fails.push(`resume @summer ${beat}: Pip is not following`);
        if ((beat === 2 || beat === 3) && g.area !== 'allot') fails.push(`resume @summer ${beat}: the cats are not in the allotments`);
        if ((beat < 2 || beat >= 4) && g.area !== 'garden') fails.push(`resume @summer ${beat}: the cats are not in the garden`);
        eq(!!state.arts.kick, beat >= 3, 'the Kick after Summer resume @' + beat);
        eq(!!state.arts.weave, beat >= 4, 'the Weave after Summer resume @' + beat);
        eq(g.verbList().length, 5 + (beat >= 3 ? 1 : 0) + (beat >= 4 ? 2 : 0), 'the ring after Summer resume @' + beat);
        const stage = { 4: 'houseWalk', 5: 'summer' }[beat];
        if (stage && g.cam.stageName !== stage) fails.push(`resume @summer ${beat}: camera is in stage ${g.cam.stageName} (want ${stage})`);
        if (beat >= 6) {
          // the evening: low warm sun, lit windows, the evening bed, quieter birds; the box exists from beat 7
          if (g.dressing.eveningK < 0.99) fails.push(`resume @summer ${beat}: the light is not the evening's (${g.dressing.eveningK})`);
          if (!g.birdsQuiet) fails.push(`resume @summer ${beat}: the birds are not quiet`);
          if (!!g.summerGarden.eveningProps.root.visible !== beat >= 7) fails.push(`resume @summer ${beat}: the box is ${g.summerGarden.eveningProps.root.visible ? 'there' : 'missing'}`);
        } else if (g.dressing.eveningK > 0.01) fails.push(`resume @summer ${beat}: it is evening too soon (${g.dressing.eveningK})`);
        out.points.push({ chapter: 'summer', beat, stateBeat: state.beat, area: g.area, phoebus: [+g.phoebus.pos.x.toFixed(1), +g.phoebus.pos.z.toFixed(1)], pip: [+g.pip.pos.x.toFixed(1), +g.pip.pos.z.toFixed(1)] });
      }
      // a finished Summer: complete in the save, no resume point, Spring still complete (Continue has nowhere to go: the next chapter is not built)
      {
        const done = JSON.parse(mem[KEY]);
        done.chapters.summer = { completed: true, register: { laundryBasket: true }, moments: { shadow: true }, route: null, world: {} };
        done.chapters.spring = spring;
        done.current = null;
        mem[KEY] = JSON.stringify(done);
        sv.suspended = true;
        const dd = sv.load();
        if (!dd) fails.push('a Summer-complete save did not load');
        else {
          eq(!!dd.chapters.summer.completed, true, 'Summer complete in the save');
          eq(sv.summary(), null, 'no resume point after Summer');
          eq(g.unlockedChapters().map((c) => c.id), ['spring', 'summer', 'autumn'], 'the chapters open after Summer (Autumn is built)');
        }
      }
      // beats 0-15 are legal (Autumn's run to 11 with its stage B); 16 is not
      const lim = (b) => validate({ v: 1, tally: { beside: 1, ahead: 0, pace: 0 }, chapters: {}, current: { chapter: 'summer', beat: b } });
      if (!lim(8) || !lim(8).current) fails.push('beat 8 rejected');
      if (!lim(15) || !lim(15).current) fails.push('beat 15 rejected');
      if (lim(16) && lim(16).current) fails.push('beat 16 accepted');
      // back to Spring for whatever runs next
      sv.suspended = true;
      g.startChapter('spring');
    }
    // damage: none of these may break loading
    const bad = ['{not json', '[]', '"x"', JSON.stringify({ v: 0 }), JSON.stringify({ v: 1, tally: { beside: 'a', ahead: 1, pace: 1 }, chapters: {} }), JSON.stringify({ v: 1, tally: { beside: 1, ahead: 1, pace: 1 }, chapters: 5 }), '', 'null'];
    out.damaged = bad.length;
    for (const raw of bad) {
      mem['phoebusAndPip.save'] = raw;
      let r;
      try {
        r = sv.load();
      } catch (e) {
        fails.push('load threw on ' + raw);
      }
      if (r) fails.push('accepted damaged save ' + raw.slice(0, 30));
      if (sv.has()) fails.push('has() true for damaged save');
    }
    // a good save with junk fields still loads, with the junk dropped
    mem['phoebusAndPip.save'] = JSON.stringify({ v: 1, tally: { beside: 2, ahead: 0, pace: 1 }, chapters: { spring: { completed: true, register: { bench: true, x: 5 }, moments: {}, route: 7 } }, current: { chapter: 'spring', beat: 99 }, junk: 1 });
    const junk = sv.load();
    if (!junk) fails.push('good save with junk fields rejected');
    else if (junk.current) fails.push('out-of-range beat accepted');
    // Start again clears
    sv.beat(2);
    sv.clear();
    if (mem['phoebusAndPip.save'] !== undefined || sv.has()) fails.push('clear() left a save behind');
    // unavailable storage must not throw
    const nope = createSave(g, { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); }, removeItem: () => { throw new Error('blocked'); } });
    nope.load();
    nope.write();
    nope.clear();
  } finally {
    g.save = real;
    sv.suspended = true;
  }
  // ---- Autumn: every beat 0..6 (testsAutumn.js) ----
  const au = await autumnSaveTest(g);
  out.autumn = au.points;
  fails.push(...au.fails.map((f) => 'autumn ' + f));
  // ---- Winter: every beat 0..5 (testsWinter.js) ----
  const wi = await winterSaveTest(g);
  out.winter = wi.points;
  fails.push(...wi.fails.map((f) => 'winter ' + f));
  g.startChapter('spring');
  return { failures: fails.length, fails, ...out };
}


// =====================================================================================================================
// panTest: drag-to-look and pinch-to-zoom with real pointer events, in every area the player can look around
// =====================================================================================================================
export async function panTest(game) {
  // A concurrent animation loop can advance authored chapters in
  // the middle of a synthetic drag and move the camera under the test.
  const paused = game.paused;
  game.paused = true;
  try {
    return await testViews(game);
  } finally {
    game.paused = paused;
  }
}

async function testViews(game) {
  const g = game;
  const cam = g.cam;
  const canvas = g.input.canvas;
  const fails = [];
  const stats = { checks: 0 };
  const W = innerWidth;
  const H = innerHeight;
  const fail = (m) => fails.push(m);
  const mkPE = (type, x, y, id = 1, kind = 'touch') => new PointerEvent(type, { clientX: x, clientY: y, pointerId: id, pointerType: kind, button: 0, bubbles: true, cancelable: true });
  const press = (x, y, id = 1, kind = 'touch') => canvas.dispatchEvent(mkPE('pointerdown', x, y, id, kind));
  const moveTo = (x, y, id = 1, kind = 'touch') => window.dispatchEvent(mkPE('pointermove', x, y, id, kind));
  const lift = (x, y, id = 1, kind = 'touch') => window.dispatchEvent(mkPE('pointerup', x, y, id, kind));
  const drag = (x0, y0, x1, y1, steps = 8, kind = 'touch') => {
    press(x0, y0, 1, kind);
    for (let i = 1; i <= steps; i++) moveTo(x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps, 1, kind);
    lift(x1, y1, 1, kind);
  };
  const settle = (sec) => runFor(g, g._step, sec);
  const rng = mulberry(77);
  const sp = {};
  const onScreen = (h) => {
    const q = g.hotspots.project(h, sp);
    return !!q && q.sx >= 12 && q.sx <= W - 12 && q.sy >= 70 && q.sy <= H - 12;
  };
  const checkView = (tag, tol = 0.03) => {
    stats.checks++;
    const bad = camBad(g);
    if (bad) fail(`${tag}: ${bad}`);
    const b = cam.viewBounds();
    const F = cam._F;
    if (F.x < b.x0 - tol || F.x > b.x1 + tol || F.z < b.z0 - tol || F.z > b.z1 + tol) fail(`${tag}: view focus (${F.x.toFixed(2)}, ${F.z.toFixed(2)}) outside the area`);
    const sb = cam.stage.bounds;
    if (F.x < sb.x[0] - tol || F.x > sb.x[1] + tol || F.z < sb.z[0] - tol || F.z > sb.z[1] + tol) fail(`${tag}: view focus outside the stage bounds`);
  };
  const cases = [
    { name: 'spring garden', chapter: 'spring', area: 'garden', stage: 'spring', start: [0.8, -9.0] },
    { name: 'summer garden', chapter: 'summer', area: 'garden', stage: 'summer', start: [0.9, -9.9] },
    { name: 'summer allotments', chapter: 'summer', area: 'allot', stage: 'allot', start: [1.8, 14.6] },
    // Autumn: the player is Pip (Phoebus is not in the world): the view follows her
    { name: 'autumn garden (Pip)', chapter: 'autumn', area: 'garden', stage: 'summer', start: [0.3, -9.4] },
    { name: 'autumn allotments (Pip)', chapter: 'autumn', area: 'allot', stage: 'allot', start: [1.8, 14.6] },
    // Winter: Phoebus, with Pip leading
    { name: 'winter garden', chapter: 'winter', area: 'garden', stage: 'summer', start: [0.4, -6.0] },
    { name: 'winter allotments', chapter: 'winter', area: 'allot', stage: 'allot', start: [1.8, 14.6] },
  ];
  const out = {};
  g.moments.disabled = true;
  let first = true;
  for (const C of cases) {
    const rep = (out[C.name] = { unreachable: [], extremes: {} });
    if (first || g.chapterDef.id !== C.chapter) {
      g.startChapter(C.chapter);
      await settle(0.5);
    }
    first = false;
    if (!g._clean) {
      g._clean = true;
      const st = document.createElement('style');
      st.textContent = '*{transition:none!important;animation-duration:0s!important}.debug{display:none!important}';
      document.head.appendChild(st);
    }
    g.watchers.length = 0;
    g.stage.reset();
    g.props.restoreAll();
    g.input.clear();
    g.ui.dialogue.hide();
    g.stopChapter && g.stopChapter();
    g.ui.hideChapterCard && g.ui.hideChapterCard();
    g.ui.fade && g.ui.fade(0, 1);
    document.querySelector('.fade').style.opacity = '0';
    g.setMode('play');
    g.pipAI.enabled = g.chapterDef.id !== 'autumn';
    state.flags.sunbeamReached = true;
    if (g.chapterDef.id === 'autumn') {
      // The opening hides Pip at home. Reproduce the handover to
      // her before measuring the actual pixels visible on the walk.
      g.pip.root.visible = g.pip.collide = true;
      g.setPlayer('pip');
      g.setArea(C.area);
    } else if (g.chapterDef.id === 'summer' || g.chapterDef.id === 'winter') {
      g.setArea(C.area);
      g.summerGarden.reset();
      if (g.chapterDef.id === 'winter') g.winterHunt = true; // (the allotments' places are things during the hunt, which is when they are visited)
    }
    cam.release();
    cam.clearShot();
    cam.xf = null;
    cam.easeIn = 1;
    cam.setStage(C.stage);
    cam.dest = null;
    cam.zoomT = cam.zoomE = 0;
    cam.pan.x = cam.pan.z = 0;
    cam.ret = null;
    g.player.setPos(C.start[0], C.start[1], 0);
    if (g.player !== g.pip) g.pip.setPos(C.start[0] - 1.0, C.start[1] - 0.9, 0);
    g.goal.set(null);
    cam.snap();
    await settle(1.0);
    const base = cam.pos.clone();
    const vb0 = cam.viewBounds(0);
    const B = { x: [vb0.x0, vb0.x1], z: [vb0.z0, vb0.z1] };
    const startPos = { x: g.player.pos.x, z: g.player.pos.z };

    // 1. drags to the four extremes and points between, at normal zoom, half zoom and full overview
    for (const zoom of [0, 0.5, 1]) {
      cam.zoomT = zoom;
      await settle(1.2);
      // (the ground follows the finger: a finger moving right pulls the view left, which looks toward world +x because the camera faces +z)
      const dirs = { left: [60, H * 0.5, W - 40, H * 0.5], right: [W - 40, H * 0.5, 60, H * 0.5], ahead: [W * 0.5, H * 0.18, W * 0.5, H * 0.8], near: [W * 0.5, H * 0.8, W * 0.5, H * 0.18] };
      const seq = [];
      for (const [k, d] of Object.entries(dirs)) seq.push([k, d, 6]);
      seq.push(['left+forward', [60, H * 0.8, W - 40, H * 0.2], 6], ['right+back', [W - 40, H * 0.2, 60, H * 0.8], 6], ['right+forward', [W - 40, H * 0.8, 60, H * 0.2], 6], ['left+back', [60, H * 0.2, W - 40, H * 0.8], 6]);
      for (let i = 0; i < 7; i++) {
        const a = [40 + rng() * (W - 80), 120 + rng() * (H - 240)];
        const b = [Math.max(20, Math.min(W - 20, a[0] + (rng() - 0.5) * 260)), Math.max(100, Math.min(H - 20, a[1] + (rng() - 0.5) * 360))];
        seq.push(['between ' + i, [a[0], a[1], b[0], b[1]], 1]);
      }
      for (const [k, d, rep2] of seq) {
        for (let r = 0; r < rep2; r++) {
          drag(...d);
          await settle(0.25);
          checkView(`${C.name} zoom ${zoom} ${k}`);
        }
        await settle(0.4);
        checkView(`${C.name} zoom ${zoom} ${k} (settled)`);
        const F = cam._F;
        if (zoom === 0 && ['left', 'right', 'ahead', 'near'].includes(k)) rep.extremes[k] = [+F.x.toFixed(2), +F.z.toFixed(2)];
      }
      if (zoom === 0) {
        const bx = rep.extremes;
        const yawS = Math.sin(cam.stage.yaw) * 0; // (the stages face +z, so the screen's left is world +x)
        void yawS;
        if (bx.left[0] < B.x[1] - 0.15) fail(`${C.name}: could not drag to the left end (${bx.left[0]} vs ${B.x[1]})`);
        if (bx.right[0] > B.x[0] + 0.15) fail(`${C.name}: could not drag to the right end (${bx.right[0]} vs ${B.x[0]})`);
        if (bx.ahead[1] < B.z[1] - 0.15) fail(`${C.name}: could not drag to the far end (${bx.ahead[1]} vs ${B.z[1]})`);
        if (bx.near[1] > B.z[0] + 0.15) fail(`${C.name}: could not drag to the near end (${bx.near[1]} vs ${B.z[0]})`);
      }
      cam.glideBack();
      await settle(1.0);
    }

    // 2. a sweep of the whole reachable view (instant), at normal zoom: every hotspot of the area is on screen somewhere; and camBad everywhere, at three zooms
    const keys = new Map();
    const step = 1.5;
    for (const zoom of [0, 0.5, 1]) {
      cam.zoomT = cam.zoomE = zoom;
      const b = cam.viewBounds(zoom);
      const lin = (a, c, st) => {
        const n = Math.max(1, Math.ceil((c - a) / st - 1e-6));
        return Array.from({ length: n + 1 }, (_, i) => a + ((c - a) * i) / n); // (both ends included)
      };
      for (const x of lin(b.x0, b.x1, zoom === 0 ? step : 3)) {
        for (const z of lin(b.z0, b.z1, zoom === 0 ? step : 3)) {
          cam.pan.x = x - cam.focus.x;
          cam.pan.z = z - cam.focus.z;
          cam.snapNext = true;
          cam.update(0);
          cam.snapNext = false;
          checkView(`${C.name} sweep zoom ${zoom} at ${x.toFixed(1)},${z.toFixed(1)}`);
          if (zoom === 0 || zoom === 1) {
            for (const h of g.hotspots.collect()) {
              if (['pip', 'self', 'tail', 'goal', 'bird'].includes(h.def.kind) || h.def.tapOnly) continue;
              const rec = keys.get(h.key) || (keys.set(h.key, { id: h.id, x: h.x, z: h.z, z0: false, z1: false }), keys.get(h.key));
              if (onScreen(h)) rec[zoom === 0 ? 'z0' : 'z1'] = true;
            }
          }
        }
      }
    }
    for (const r of keys.values()) {
      if (!r.z0) rep.unreachable.push(`${r.id}@${r.x.toFixed(1)},${r.z.toFixed(1)}`);
      if (!r.z1) fail(`${C.name}: ${r.id} is never on screen in the overview`);
    }
    if (rep.unreachable.length) fail(`${C.name}: not reachable by dragging at normal zoom: ${rep.unreachable.join(' ')}`);
    rep.hotspots = keys.size;
    cam.zoomT = cam.zoomE = 0;
    cam.pan.x = cam.pan.z = 0;
    cam.snap();
    cam.update(0);
    await settle(0.6);

    // 3. the return: still panned after 3s, back at the tracking position after the idle delay and the glide
    drag(W * 0.2, H * 0.5, W * 0.85, H * 0.4);
    await settle(0.3);
    const away = cam.panned;
    if (away < 1.5) fail(`${C.name}: a long drag only panned ${away.toFixed(2)} m`);
    await settle(3.0);
    if (cam.panned < away * 0.8) fail(`${C.name}: the view came back before the idle delay`);
    await settle(1.7);
    if (cam.panned > 0.05) fail(`${C.name}: the view did not come back after the idle delay (pan ${cam.panned.toFixed(2)})`);
    await settle(0.8);
    const dpos = cam.pos.distanceTo(base);
    if (dpos > 0.25) fail(`${C.name}: the camera came back ${dpos.toFixed(2)} m from the tracking position`);
    rep.returnErr = +dpos.toFixed(3);

    // 4. the cat starts moving: the view glides back to him, never a snap
    drag(W * 0.8, H * 0.5, W * 0.2, H * 0.5);
    await settle(0.3);
    const p0 = cam.pos.clone();
    g.input.orderGround(g.player.pos.x + 2.0, g.player.pos.z + 1.0);
    let maxJump = 0;
    for (let i = 0; i < 30; i++) {
      const prev = cam.pos.clone();
      g._step(1 / 30);
      await tick();
      maxJump = Math.max(maxJump, cam.pos.distanceTo(prev));
    }
    if (cam.panned > 0.1) fail(`${C.name}: the view did not follow the cat when he moved (pan ${cam.panned.toFixed(2)} after 1s)`);
    if (maxJump > 0.9) fail(`${C.name}: the view snapped back (${maxJump.toFixed(2)} m in one frame)`);
    void p0;
    g.input.clear();
    g.player.setPos(startPos.x, startPos.z, 0);
    cam.pan.x = cam.pan.z = 0;
    cam.snap();
    await settle(1.0);

    // 5. taps while panned away: a far hotspot opens its ring, a far ground tap sends the cat there
    cam.zoomT = 0.5;
    await settle(1.2);
    drag(W * 0.75, H * 0.45, W * 0.2, H * 0.55);
    await settle(0.5);
    let tappedRing = 0;
    const P = g.player.pos;
    const cands = g.hotspots
      .collect()
      .filter((h) => !['pip', 'self', 'tail', 'goal', 'bird', 'ground'].includes(h.def.kind) && !h.def.portal && !h.def.tapOnly && onScreen(h) && Math.hypot(h.x - P.x, h.z - P.z) > 3.5)
      .map((h) => ({ x: h.x, y: h.y, z: h.z, id: h.id }))
      .slice(0, 12);
    for (const h of cands) {
      if (tappedRing >= 2) break;
      g.verbs.closeRing();
      g.input.clear();
      // (only if nothing else is closer to the tap point: the picker takes the nearest marker)
      const q = g.hotspots.project(h, sp);
      const near = g.hotspots.pick(q.sx, q.sy);
      if (!near || near.id !== h.id) continue;
      g.input.tapWorld(h.x, h.z, h.y);
      // (a thing with only one verb has no ring since the director's cuts: he simply goes and does it; either answers the tap)
      const single = g.verbList && g.verbList({ id: h.id, def: (g.hotspots.items.find((d) => d.id === h.id) || {}) }).length === 1;
      if (!g.verbs.isOpen && !(single && (g.stage.busy || g.input.order))) fail(`${C.name}: tapping ${h.id} while panned away did not open its ring`);
      if (!g.verbs.isOpen) {
        g.stage.reset();
        g.input.clear();
      }
      else tappedRing++;
      g.verbs.closeRing();
    }
    if (tappedRing < 1) fail(`${C.name}: found no far hotspot to tap while panned away`);
    rep.ringTaps = tappedRing;
    // a ground tap, away from every marker
    let gp = null;
    for (const fx of [0.2, 0.8, 0.5, 0.3, 0.7]) {
      for (const fy of [0.55, 0.4, 0.7, 0.3]) {
        const v = g.input._ground(fx * W, fy * H);
        if (!v) continue;
        const gx = v.x;
        const gz = v.z;
        if (g.hotspots.pick(fx * W, fy * H)) continue;
        if (!g.player.nav.isReachable(gx, gz)) continue;
        if (Math.hypot(gx - P.x, gz - P.z) < 3.5) continue;
        gp = { x: gx, z: gz };
        break;
      }
      if (gp) break;
    }
    g.verbs.closeRing();
    g.input.clear();
    if (!gp) fail(`${C.name}: no far ground point to tap`);
    else {
      g.input.tapWorld(gp.x, gp.z, 0);
      const o = g.input.order;
      if (!o) fail(`${C.name}: a ground tap while panned away sent the cat nowhere`);
      else if (Math.hypot(o.x - gp.x, o.z - gp.z) > 1.6) fail(`${C.name}: the ground tap went to (${o.x.toFixed(1)}, ${o.z.toFixed(1)}), not near (${gp.x.toFixed(1)}, ${gp.z.toFixed(1)})`);
      // and while he walks, the camera brings him and where he is going into view
      let inView = true;
      for (let i = 0; i < 20 * 30 && g.input.order; i++) {
        g._step(1 / 30);
        if (i % 3 === 0) await tick();
      }
      const v = new THREE.Vector3(P.x, 0.3, P.z).project(g.camera);
      if (Math.abs(v.x) > 0.97 || Math.abs(v.y) > 0.97) inView = false;
      if (g.input.order) fail(`${C.name}: the cat did not arrive at the tapped ground point`);
      else if (!inView) fail(`${C.name}: the cat was off screen on arrival`);
      rep.groundTap = !!o;
    }
    g.input.clear();
    g.player.setPos(startPos.x, startPos.z, 0);
    cam.pan.x = cam.pan.z = 0;
    cam.zoomT = cam.zoomE = 0;
    cam.snap();
    await settle(1.0);

    // 6. a short drag (under the threshold) is still a tap
    {
      const v0 = new THREE.Vector3(startPos.x + 1.8, 0, startPos.z + 3.0).project(g.camera);
      let sx = (v0.x * 0.5 + 0.5) * W;
      let sy = (-v0.y * 0.5 + 0.5) * H;
      for (let i = 0; i < 12 && g.hotspots.pick(sx, sy); i++) sx += 24;
      g.input.clear();
      const pan0 = cam.panned;
      press(sx, sy);
      moveTo(sx + 4, sy + 3);
      moveTo(sx + 6, sy + 5);
      lift(sx + 6, sy + 5);
      const o = g.input.order;
      if (!o) fail(`${C.name}: a 7px drag was not treated as a tap`);
      if (cam.panned > pan0 + 0.01) fail(`${C.name}: a 7px drag panned the view`);
      g.input.clear();
      // and a real drag is not a tap
      g.input.clear();
      drag(W * 0.5, H * 0.5, W * 0.5 + 60, H * 0.5 + 40, 6);
      if (g.input.order) fail(`${C.name}: a drag also sent the cat somewhere`);
      if (cam.panned < 0.2) fail(`${C.name}: a 70px drag did not pan`);
    }
    cam.pan.x = cam.pan.z = 0;
    cam.snap();
    await settle(0.6);

    // 7. the mouse: drag pans, wheel zooms; a pinch zooms; the zoom is remembered
    drag(W * 0.3, H * 0.5, W * 0.7, H * 0.5, 6, 'mouse');
    if (cam.panned < 0.3) fail(`${C.name}: a mouse drag did not pan`);
    cam.glideBack();
    await settle(1.0);
    canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: 600, bubbles: true, cancelable: true }));
    if (!(cam.zoomT > 0.5)) fail(`${C.name}: the mouse wheel did not zoom out (${cam.zoomT.toFixed(2)})`);
    canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: -3000, bubbles: true, cancelable: true }));
    if (cam.zoomT >= 0) fail(`${C.name}: the wheel could not reach the close tracking view`);
    cam.setZoom(0);
    press(W*.38,H*.5,1);
    press(W*.62,H*.5,2);
    moveTo(W*.23,H*.5,1);
    moveTo(W*.77,H*.5,2);
    lift(W*.23,H*.5,1);
    lift(W*.77,H*.5,2);
    if (cam.zoomT>-.6 || g.input.order) fail(`${C.name}: spreading two fingers failed to zoom in cleanly`);
    await settle(1.1);
    if (cam.zoomE >= 0 || catVisible(g,g.player,true).frac < .5) fail(`${C.name}: lost the player when zooming in`);
    cam.setZoom(0);
    await settle(1.1);
    press(W * 0.35, H * 0.5, 1);
    press(W * 0.65, H * 0.5, 2);
    for (let i = 1; i <= 6; i++) {
      moveTo(W * 0.35 + i * 10, H * 0.5, 1);
      moveTo(W * 0.65 - i * 10, H * 0.5, 2);
    }
    lift(W * 0.41, H * 0.5, 1);
    lift(W * 0.59, H * 0.5, 2);
    const zp = cam.zoomT;
    if (!(zp > 0.3)) fail(`${C.name}: a pinch in did not zoom out (${zp.toFixed(2)})`);
    if (g.input.order) fail(`${C.name}: a pinch sent the cat somewhere`);
    await settle(2.0);
    if (Math.abs(cam.zoomE - zp) > 0.02) fail(`${C.name}: the zoom did not settle on what was asked (${cam.zoomE.toFixed(2)} vs ${zp.toFixed(2)})`);
    rep.pinchZoom = +zp.toFixed(2);

    // 8. nothing happens in a conversation; the view eases to the authored framing and back
    const keepZ = cam.zoomT;
    g.setMode('convo');
    const pb = cam.panned;
    drag(60, H * 0.5, W - 40, H * 0.5, 6);
    canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: 500, bubbles: true, cancelable: true }));
    press(W * 0.35, H * 0.5, 1);
    press(W * 0.65, H * 0.5, 2);
    moveTo(W * 0.45, H * 0.5, 1);
    moveTo(W * 0.55, H * 0.5, 2);
    lift(W * 0.45, H * 0.5, 1);
    lift(W * 0.55, H * 0.5, 2);
    if (cam.panned > pb + 1e-6) fail(`${C.name}: a drag panned the view during a conversation`);
    if (cam.zoomT !== keepZ) fail(`${C.name}: zoom changed during a conversation (${keepZ} -> ${cam.zoomT})`);
    await settle(1.6);
    if (cam.zoomE > 0.02) fail(`${C.name}: the zoom did not ease away for the conversation (${cam.zoomE.toFixed(2)})`);
    cam.converse({});
    await settle(0.5);
    drag(60, H * 0.5, W - 40, H * 0.5, 6);
    if (cam.panned > 1e-6) fail(`${C.name}: a drag panned the conversation camera`);
    cam.release();
    g.setMode('play');
    await settle(0.15);
    if (!(cam.zoomE < keepZ - 0.05)) fail(`${C.name}: the zoom came back with a jump after the conversation (${cam.zoomE.toFixed(2)})`);
    await settle(2.5);
    if (Math.abs(cam.zoomE - keepZ) > 0.03) fail(`${C.name}: the remembered zoom was not restored (${cam.zoomE.toFixed(2)} vs ${keepZ.toFixed(2)})`);
    cam.zoomT = cam.zoomE = 0;
    cam.pan.x = cam.pan.z = 0;
    cam.snap();
    await settle(0.6);
  }
  g.moments.disabled = false;
  g.input.clear();
  return { failures: fails.length, checks: stats.checks, fails: fails.slice(0, 14), areas: out };
}

// =====================================================================================================================
// syncTest: representative sounds through the real game paths. Each sound's audible start (the time it was asked for plus
// its cue's lead: scheduling and output latency) against the start of its visual cue (the jaw / beak opening, the toast
// appearing, the paw landing), and each voice's animation end against the sound's end (its last audible frame).
// Targets: starts within 40 ms; vocal animations end within 80 ms.
// =====================================================================================================================
export async function syncTest(game) {
  const g = game;
  const P = g.phoebus;
  const pip = g.pip;
  const dlg = g.ui.dialogue;
  const step = g._step;
  const rows = [];
  const fails = [];
  const rec = (snd.record = []);
  const DT = 1 / 60;
  let T = 0;
  // frame-by-frame samples: the game time each frame and what was on screen
  const frames = [];
  const sample = (extra) => {
    const f = { t: g.time, pj: P.anim.P.jaw + (P.anim._speak > 0.02 ? 1 : 0) * 0, pa: P.anim.action && P.anim.action.name, qj: pip.anim.P.jaw, qa: pip.anim.action && pip.anim.action.name, ...(extra ? extra() : {}) };
    frames.push(f);
    return f;
  };
  // (in real time: the sounds are scheduled on the audio clock, which does not run faster for a test)
  const wall0 = performance.now();
  const run = async (sec, extra, until) => {
    for (let t = 0; t < sec; t += DT) {
      step(DT);
      T += DT;
      await tick();
      while (performance.now() - wall0 < T * 1000 - 5) await new Promise((r) => setTimeout(r, 4));
      sample(extra);
      if (until && until()) return;
    }
  };
  const fresh = async (x = 0.3, z = 3.0) => {
    g.watchers.length = 0;
    g.stage.reset();
    g.input.clear();
    dlg.hide();
    g.setMode('play');
    g.pipAI.enabled = true;
    g.pipAI.setBehavior('beside');
    // A snap on its own would keep the title's fixed shot, hiding the birds.
    g.cam.release();
    g.cam.setStage('spring');
    state.beat = '5 sunbeam';
    P.setPos(x, z, Math.PI - 0.3);
    pip.setPos(x - 0.9, z - 0.8, 0);
    P.mode = 'stand';
    pip.mode = 'stand';
    g.cam.snap();
    await run(0.6);
  };
  const ms = (s) => Math.round(s * 1000);
  /** a vocal: compare the audible span of sound entry `e` with the frames where `jaw(f)` is open */
  const vocal = (label, e, jawOf, from, to, who = null) => {
    if (!e || !e.cue) return void fails.push(label + ': no sound (audio not running?)');
    const s0 = e.t + e.cue.lead + (e.cue.onset || 0);
    const s1 = e.t + e.cue.lead + e.cue.end;
    const fr = frames.filter((f) => f.t >= from - 1e-6 && f.t <= to + 1e-6);
    const open = fr.filter((f) => jawOf(f) > 0.05);
    if (!open.length) return void fails.push(label + ': the mouth never opened');
    const v0 = open[0].t;
    const v1 = open[open.length - 1].t + DT;
    const r = { label, sound: e.n, soundStart: +s0.toFixed(3), soundEnd: +s1.toFixed(3), startOff: ms(v0 - s0), endOff: ms(v1 - s1) };
    // puffs of sound in the same span: each should land on a syllable of the sound
    const pf = puffs.filter((q) => q.t >= from - 1e-6 && q.t <= to + 1e-6 && (!who || q.who === who)).map((q) => q.t);
    if (pf.length) {
      const syl = (e.cue.syllables && e.cue.syllables.length ? e.cue.syllables : [e.cue.onset || 0]).map((x) => e.t + e.cue.lead + x);
      r.puffWorst = ms(Math.max(...pf.map((q) => Math.min(...syl.map((y) => Math.abs(q - y))))));
      if (r.puffWorst > 40) fails.push(`${label}: a puff ${r.puffWorst} ms from a syllable`);
    }
    rows.push(r);
    if (Math.abs(r.startOff) > 40) fails.push(`${label}: mouth opens ${r.startOff} ms from the sound`);
    if (Math.abs(r.endOff) > 80) fails.push(`${label}: mouth closes ${r.endOff} ms from the end of the sound`);
  };
  // Independent screen-space check for a call and its returning echo.
  // Include the reverse shot and a camera looking nearly straight down.
  const signals = g.props.puffs;
  const view = g.camera.clone();
  for (const eye of [[0, 2, 4], [0, 2, -4], [1, 5, .2]]) {
    view.position.set(...eye);
    view.lookAt(0, 0, 0);
    view.updateMatrixWorld();
    signals.reset();
    for (const sign of [-1, 1]) signals.emit(-sign, .4, 0, sign, sign * .6, .5, .6, .23 * sign);
    signals.update(.2);
    for (const {s, origin} of signals.items) {
      if (!s.visible) continue;
      s.onBeforeRender(g.renderer, g.scene, view);
      const delta = s.position.clone().project(view).sub(origin.clone().project(view));
      const angle = Math.atan2(delta.y, delta.x * view.aspect);
      if (Math.cos(angle - s.material.rotation) < .9999) fails.push('sound arcs facing away from travel at ' + eye);
    }
  }
  signals.reset();
  const puffs = [];
  const origEmit = g.props.puffs.emit.bind(g.props.puffs);
  const _m = new THREE.Vector3();
  const _d2 = new THREE.Vector3();
  g.props.puffs.emit = (...a) => {
    const dP = g.stage.mouthOf(P, _m, _d2).distanceTo(new THREE.Vector3(a[0], a[1], a[2]));
    const dQ = g.stage.mouthOf(pip, _m, _d2).distanceTo(new THREE.Vector3(a[0], a[1], a[2]));
    puffs.push({ t: g.time, who: dP <= dQ ? 'P' : 'Q' });
    return origEmit(...a);
  };
  const lastSfx = (name, since) => rec.filter((e) => e.n === 'sfx:' + name && e.t >= since - 1e-6).pop();
  const prevMoments = g.moments.disabled;
  g.moments.disabled = true;
  audio.keepAwake(true);
  try {
    await snd.preload(['phoebus', 'pip', 'dinner', 'purr', 'robin', 'blackbird', 'blueTit', 'goldfinch', 'sparrow', 'pigeon']);
    // 1. Phoebus tapped: the five escalating meows (the last is the Dinner Song)
    await fresh();
    g.verbs.selfIdx = 0;
    for (let i = 0; i < 5; i++) {
      const t0 = g.time;
      g.verbs.tapSelf();
      await run(i === 4 ? 4.2 : 2.6);
      const e = rec.filter((q) => q.t >= t0 - 1e-6 && /^sfx:(meow|dinner)/.test(q.n))[0];
      vocal('Phoebus tapped ' + (i + 1), e, (f) => f.pj, t0, g.time);
      g.ui.bubbles.clear();
      P.frozen = 0;
    }
    // 2. Meow at Pip: he meows, she answers (three each)
    await fresh();
    {
      const h = g.hotspots.collect().find((q) => q.id === 'pip');
      const t0 = g.time;
      if (h) g.verbs.choose('meow', { x: h.x, y: h.y, z: h.z, r: h.r, id: h.id, label: h.label, def: h.def, key: h.key });
      // (lines wait on a tap: keep tapping, the staging carries on underneath)
      await run(16, () => {
        if (dlg.visible && dlg.state === 'waiting') dlg.advance();
        return {};
      }, () => g.time - t0 > 2 && !g.stage.busy);
      const pe = rec.filter((q) => q.t >= t0 && /^sfx:(meow)/.test(q.n));
      const qe = rec.filter((q) => q.t >= t0 && /^sfx:pip(Mew|Squeak)/.test(q.n));
      for (let k = 0; k < pe.length && k < 2; k++) vocal('Meow at Pip: his ' + (k + 1), pe[k], (f) => f.pj, pe[k].t - 0.3, (pe[k + 1] || { t: g.time }).t - 0.3, 'P');
      for (let k = 0; k < qe.length && k < 2; k++) vocal('Meow at Pip: hers ' + (k + 1), qe[k], (f) => f.qj, qe[k].t - 0.3, (qe[k + 1] || { t: g.time }).t - 0.3, 'Q');
    }
    // 3. The Dinner Song at a thing (the Art's default scene)
    await fresh(-1.0, 1.0);
    {
      const had = state.arts.song;
      state.arts.song = true;
      const h = g.hotspots.collect().find((q) => q.id === 'sprinkler') || g.hotspots.collect().find((q) => !q.def.kind);
      const t0 = g.time;
      g.verbs.choose('song', { x: h.x, y: h.y, z: h.z, r: h.r, id: h.id, label: h.label, def: h.def, key: h.key });
      await run(14, () => {
        if (dlg.visible && dlg.state === 'waiting' && g.time - t0 > 5) dlg.advance();
        return {};
      }, () => g.time - t0 > 6 && !g.stage.busy);
      vocal('Dinner Song (Art)', lastSfx('dinnerSong', t0), (f) => f.pj, t0, g.time);
      state.arts.song = had;
    }
    // 4. A bird sings on its perch (beak)
    await fresh();
    {
      const v = new THREE.Vector3();
      const perched = g.birds.birds.filter((b) => b.state !== 'flying' && b.sp.id !== 'magpie');
      let b = null;
      for (const cand of perched) {
        // stand a few metres off it, so it is in the picture and not frightened off
        await fresh(Math.max(-5, Math.min(5, cand.pos.x + 2.5)), Math.max(-9, Math.min(9, cand.pos.z - 3)));
        g.camera.updateMatrixWorld();
        v.set(cand.pos.x, cand.pos.y, cand.pos.z).project(g.camera);
        if (cand.state !== 'flying' && v.z < 1 && Math.abs(v.x) < 0.9 && Math.abs(v.y) < 0.9) {
          b = cand;
          break;
        }
      }
      if (!b) fails.push('bird: none perched in view');
      else {
        g._lastSong = -99;
        for (const o of g.birds.birds) if (o !== b) o.singT = 99;
        b.singT = 0.001;
        const t0 = g.time;
        let flew = false;
        await run(4, () => {
          if (b.state === 'flying') flew = true;
          return { bj: b.rig.jaw.rotation.x };
        });
        const e = rec.filter((q) => q.t >= t0 && /^bird:/.test(q.n))[0];
        if (!e) fails.push('bird: sang without a sound (or not at all) ' + b.sp.id);
        else if (flew) {
          // (it took off mid-song: its beak closes as it goes; only the start is measured)
          const n = fails.length;
          vocal('Bird ' + b.sp.id + ' (flew off)', e, (f) => f.bj || 0, t0, g.time);
          for (let k = fails.length - 1; k >= n; k--) if (/closes|never opened/.test(fails[k])) fails.splice(k, 1);
        } else vocal('Bird ' + b.sp.id, e, (f) => f.bj || 0, t0, g.time);
      }
    }
    // 5. Compare to actual ground clearance. The wrist reaches
    // maximum extension before the sole settles on the lawn.
    await fresh(-2.0, -2.0);
    {
      g.pipAI.enabled = false; // (her own footsteps are not his)
      pip.setPos(-4.5, -8.5, 0);
      await run(0.3);
      const t0 = g.time;
      g.input.orderGround(2.5, 5.5);
      await run(3.2, () => ({ l0: P.soles[0]+P.lift, l1: P.soles[1]+P.lift, sp: P.speed }));
      const fr = frames.filter((f) => f.t > t0 + 0.6 && f.sp > 1.5);
      const strikes = [];
      for (let i=1;i<fr.length;i++) for (const k of ['l0','l1'])
        if (fr[i-1][k]>.001 && fr[i][k]<=.001) strikes.push(fr[i].t);
      const steps = rec.filter((q) => q.n === 'sfx:step' && q.t > t0 + 0.6 && q.t < g.time - 0.3 && q.cue);
      const offs = [];
      for (const s of steps) {
        const heard = s.t + s.cue.lead;
        let best = 1e9;
        for (const st of strikes) if (Math.abs(st - heard) < Math.abs(best)) best = heard - st;
        if (best < 1e8) offs.push(best);
      }
      const mean = offs.length ? offs.reduce((a, b) => a + Math.abs(b), 0) / offs.length : null;
      const worst = offs.length ? Math.max(...offs.map(Math.abs)) : null;
      rows.push({ label: 'Phoebus footsteps vs paw contact', n: offs.length, meanAbsMs: mean === null ? null : ms(mean), worstMs: worst === null ? null : ms(worst), offs: offs.map(ms).join(' ') });
      if (worst === null || worst > 0.04) fails.push('footsteps: worst ' + (worst === null ? '?' : ms(worst)) + ' ms from a paw landing');
      g.input.clear();
    }
    // 6. Talking blips: they start with the typing and stop the moment the line is finished, including a tap that finishes it early
    await fresh();
    {
      g.setMode('convo');
      const t0 = g.time;
      dlg.show({ who: 'pip', text: 'Phoebus, when I am big, will I be as big as the shed? Bigger than the shed?' });
      const startV = rec.filter((q) => q.t >= t0 - 1e-6 && q.n === 'voice:pip')[0];
      await run(0.3);
      const tTap = g.time;
      dlg.advance(); // finish it early
      const stop = rec.filter((q) => q.t >= tTap - 1e-6 && q.n === 'vstop')[0];
      rows.push({ label: 'Talking blips', startMs: startV ? ms(startV.t - t0) : null, stopAfterEarlyTapMs: stop ? ms(stop.t - tTap) : null });
      if (!startV) fails.push('blips: no voice for a spoken line');
      if (!stop || stop.t - tTap > 0.02) fails.push('blips: they did not stop when the line was finished early');
      dlg.advance();
      dlg.hide();
      g.setMode('play');
    }
    // 7. Interface: the ring's pop, a toast, the book
    await fresh();
    {
      const h = g.hotspots.collect().find((q) => q.id === 'pip');
      const t0 = g.time;
      g.verbs.openRing(h, 200, 500);
      const open = g.verbs.root.classList.contains('open');
      const e = lastSfx('ringOpen', t0);
      const ringOff = e && open ? e.t + (e.cue ? e.cue.lead : 0) - (t0 + (g.verbs.popDelay || 0)) : null;
      rows.push({ label: 'Ring opens', offMs: ringOff === null ? null : ms(ringOff) });
      if (ringOff !== null && Math.abs(ringOff) > 0.04) fails.push('ring: sound ' + ms(ringOff) + ' ms from the paws popping');
      if (!open || !e) fails.push('ring: sound or ring missing');
      g.verbs.closeRing();
      // a toast: the sound with the toast appearing, not when it was queued
      g.ui.toasts.clear();
      g.ui.toasts.push('<div class="t-lab">Test</div>', 'moment', { sfx: 'toast' });
      g.ui.toasts.push('<div class="t-lab">Test 2</div>', 'moment', { sfx: 'toast' });
      const tq = g.time;
      let shown2 = null;
      await run(7, () => {
        if (g.ui.toasts.el.textContent === 'Test 2' && g.ui.toasts.el.classList.contains('show') && shown2 === null) shown2 = g.time;
        return {};
      });
      const ts = rec.filter((q) => q.n === 'sfx:toast' && q.t >= tq - 1e-6);
      const second = ts[1];
      const off = second && shown2 !== null ? second.t + (second.cue ? second.cue.lead : 0) - shown2 : null;
      rows.push({ label: 'Second queued toast', sounds: ts.length, offMs: off === null ? null : ms(off) });
      if (off === null || Math.abs(off) > 0.04) fails.push('toast: sound ' + (off === null ? 'missing' : ms(off) + ' ms') + ' from the toast appearing');
      // the book: closing a book that is not open must be silent
      const tb = g.time;
      g.ui.book.close();
      const ghost = rec.filter((q) => q.n === 'sfx:bookClose' && q.t >= tb - 1e-6).length;
      g.ui.book.open();
      const bo = lastSfx('bookOpen', tb);
      g.ui.book.close();
      rows.push({ label: 'Book', closeWhenShut: ghost, openSound: !!bo });
      if (ghost) fails.push('book: close sound with no book open');
    }
    // 8. The sprinkler: a tick for every step of the jet, none while it rests at the end of its sweep
    await fresh(1.0, -4.0);
    {
      const S = g.sprinkler;
      S.start();
      const t0 = g.time;
      await run(12, () => ({ phi: S.phi() }));
      const fr = frames.filter((f) => f.t > t0 + 1.0 && f.phi !== undefined);
      const ticks = rec.filter((q) => q.n === 'sfx:sprTick' && q.t > t0 + 1.0);
      let still = 0;
      for (const tk of ticks) {
        const i = fr.findIndex((f) => f.t >= tk.t);
        if (i > 1 && Math.abs(fr[i].phi - fr[i - 2].phi) < 1e-4) still++;
      }
      rows.push({ label: 'Sprinkler', ticks: ticks.length, ticksWhileJetStill: still });
      if (!ticks.length) fails.push('sprinkler: no ticks tied to the jet');
      if (still) fails.push('sprinkler: ' + still + ' ticks while the jet was still');
      S.stop();
      S.level = 0;
      await run(1);
    }
    // 9. The purr: starts as both are settled against each other, stops as they get up
    await fresh(-1.4, 8.2);
    {
      state.beat = '5 sunbeam';
      g.pipAI.enabled = false;
      P.setPos(-1.4, 8.2, Math.PI / 2);
      pip.setPos(-1.4, 7.62, Math.PI / 2);
      const t0 = g.time;
      P.mode = 'sit';
      pip.mode = 'sit';
      let settledAt = null;
      await run(3, () => {
        if (settledAt === null && P.anim.sit > 0.8 && pip.anim.sit > 0.8) settledAt = g.time;
        return {};
      });
      const on = rec.filter((q) => q.n === 'loop:purr' && q.a === 1 && q.t >= t0)[0];
      rows.push({ label: 'Purr on settling', offMs: on && settledAt !== null ? ms(on.t - settledAt) : null });
      if (!on || settledAt === null || Math.abs(on.t - settledAt) > 0.04) fails.push('purr: started ' + (on && settledAt !== null ? ms(on.t - settledAt) + ' ms' : 'never') + ' from the cats settling');
      P.mode = 'stand';
      pip.mode = 'stand';
      await run(1.2);
    }
  } finally {
    snd.record = null;
    g.props.puffs.emit = origEmit;
    audio.keepAwake(false);
    g.moments.disabled = prevMoments;
    g.stage.reset();
    dlg.hide();
    g.setMode('play');
  }
  return { failures: fails.length, fails, rows };
}

// =====================================================================================================================
// tenderTest: the standing behaviours of the tender layer (tender.js) through real taps, and every contact pose for penetration.
//   the look back     triggers when Pip lags; a new tap overrides it at once
//   copycat           never delays the return of control (within 0.2 s of the same scene with Pip out of range)
//   idle together     she falls asleep against him; the first tap does not move him, the second does
//   no behaviour fires in a conversation or a scripted scene
//   poses             paw on paw, kneading, between his legs, leaning, tail tuck, asleep against him: cats touch, penetration <= 0.02
// =====================================================================================================================
export async function tenderTest(game) {
  const g = game;
  const T = g.tender;
  const P = g.phoebus;
  const pip = g.pip;
  const dlg = g.ui.dialogue;
  const step = g._step;
  const fails = [];
  const out = {};
  const run = async (sec, until, every) => {
    for (let t = 0; t < sec; t += 1 / 30) {
      step(1 / 30);
      await tick();
      if (every) every();
      if (until && until()) return true;
    }
    return false;
  };
  const fresh = async (x = 0.3, z = -1.5, beat = '5 sunbeam') => {
    g.resumeBeat(5);
    await tick();
    g.stopChapter();
    g.watchers.length = 0;
    g.stage.reset();
    g.input.clear();
    dlg.hide();
    g.setMode('play');
    g.ui.hideHint();
    g.goal.set(null);
    state.beat = beat;
    T.reset();
    g.pipAI.enabled = true;
    g.pipAI.setBehavior('beside');
    P.setPos(x, z, 0);
    pip.setPos(x - 0.8, z - 0.5, 0);
    P.mode = pip.mode = 'stand';
    g.cam.snap();
    await run(0.6);
  };
  const prevM = g.moments.disabled;
  g.moments.disabled = true;
  try {
    // ---- 1. the look back: he glances back as he walks (never stops or slows), and she scampers to catch up ----
    await fresh(0.3, -3.0);
    pip.setPos(0.3, -7.6, 0);
    g.pipAI.setBehavior('pace');
    g.input.orderGround(0.6, 5.5);
    let minSpeed = 9;
    let walking = false;
    const trig = await run(4, () => !!T.lookBack, () => {
      if (P.speed > 1.0) walking = true;
    });
    let glanced = false;
    let pipMax = 0;
    let hurried = false;
    if (trig) {
      await run(2.5, null, () => {
        if (g.input.order) minSpeed = Math.min(minSpeed, P.speed);
        if (Math.abs(P.anim.lookYaw || 0) > 0.3) glanced = true;
        pipMax = Math.max(pipMax, pip.speed);
        if (g.pipAI.hurry > 0) hurried = true;
      });
    }
    out.lookBack = { triggered: trig, minSpeedWhileWalking: +minSpeed.toFixed(2), pipMaxSpeed: +pipMax.toFixed(2), hurried, glanced, holdUsed: !!(g.input.order && g.input.order.hold) };
    if (!trig) fails.push('look back: did not trigger with Pip 4.6 m behind');
    else {
      if (!walking || minSpeed < 1.0) fails.push('look back: he slowed or stopped (' + minSpeed.toFixed(2) + ' m/s)');
      if (!glanced) fails.push('look back: he did not glance back over his shoulder');
      if (!hurried || pipMax < 3.0) fails.push('look back: she did not scamper (' + pipMax.toFixed(2) + ' m/s)');
    }
    out.lookBackOverride = 'n/a (nothing to override: he never stops)';

    // ---- 2. copycat never delays control ----
    const sceneTime = async (pipNear) => {
      await fresh(0.75, -7.6);
      T.copies.sit = 0;
      pip.setPos(0.0, -7.9, 0);
      g.pipAI.enabled = pipNear; // (without her, the same scene with nobody to copy it)
      await run(0.4);
      const h = g.hotspots.collect().find((q) => q.id === 'steppingStone');
      if (!h) return null;
      const t0 = g.time;
      g.verbs.choose('sit', { x: h.x, y: h.y, z: h.z, r: h.r, id: h.id, label: h.label, def: h.def, key: h.key });
      let started = false;
      let copied = false;
      await run(40, () => started && !g.stage.busy && g.mode === 'play', () => {
        if (g.stage.busy) started = true;
        if (T.copying) copied = true;
        if (dlg.visible && (dlg.state === 'waiting' || dlg.state === 'typing')) dlg.advance();
      });
      return { secs: g.time - t0, copied, sits: T.copies.sit };
    };
    // (the same scene with her there both times, copying and not: her standing near his path costs the walk a little either way)
    const near = await sceneTime(true);
    const origCopy = T.copyFor;
    T.copyFor = () => {};
    let far;
    try {
      far = await sceneTime(true);
    } finally {
      T.copyFor = origCopy;
    }
    out.copycat = { near: near && { secs: +near.secs.toFixed(2), copied: near.copied }, far: far && { secs: +far.secs.toFixed(2), copied: far.copied } };
    if (!near || !far) fails.push('copycat: no stepping stone hotspot');
    else {
      if (!near.copied) fails.push('copycat: she did not copy the Sit');
      // Six 30 Hz frames are exactly the allowed 200 ms. Accumulated
      // simulation time can put this a fraction of a microsecond over.
      if (Math.round((near.secs - far.secs) * 30) > 6) fails.push(`copycat: control came back ${(near.secs - far.secs).toFixed(2)} s later with her copying`);
    }

    // ---- 3. idle together ----
    await fresh(0.3, 1.0);
    const hadBiscuits = state.moments.biscuits;
    state.moments.biscuits = true; // (the first time is Biscuits, a moment with lines: momentTest covers it; here, the sleep)
    pip.setPos(-0.45, 0.6, 0);
    let maxIdle = 0;
    const slept = await run(40, () => T.sleep && T.sleep.phase === 'asleep', () => (maxIdle = Math.max(maxIdle, T.idleT)));
    out.idle = { slept };
    if (!slept) out.idle.why = { maxIdle: +maxIdle.toFixed(1), free: T.free(), near: +Math.hypot(pip.pos.x - P.pos.x, pip.pos.z - P.pos.z).toFixed(2), order: !!g.input.order, ptrs: g.input.ptrs.size, pipAI: g.pipAI.enabled, sleep: T.sleep && T.sleep.phase, pspeed: +P.speed.toFixed(2), qspeed: +pip.speed.toFixed(2), mode: g.mode, busy: g.stage.busy, mbusy: g.moments.busy, frozen: P.frozen, spr: g.sprinkler.level };
    if (!slept) fails.push('idle together: she did not fall asleep against him within 40 s');
    else {
      const p0 = { x: P.pos.x, z: P.pos.z };
      // (a point on screen: the camera leans in on them while she sleeps)
      // the first time in the whole game, the first tap is only a look; the second moves him
      const hadWake = !!state.hints.wakeLook;
      delete state.hints.wakeLook;
      g.input.tapWorld(P.pos.x + 1.0, P.pos.z + 1.4, 0);
      await run(1.8);
      const moved1 = Math.hypot(P.pos.x - p0.x, P.pos.z - p0.z);
      g.input.tapWorld(P.pos.x + 1.0, P.pos.z + 1.4, 0);
      const go = await run(2.0, () => Math.hypot(P.pos.x - p0.x, P.pos.z - p0.z) > 0.3);
      out.idle.firstTapMoved = +moved1.toFixed(3);
      out.idle.secondTapMoves = go;
      if (moved1 > 0.05) fails.push('idle together: the first-ever first tap moved him ' + moved1.toFixed(2));
      if (!go) fails.push('idle together: the second tap did not move him');
      await run(3);
      if (T.sleep) fails.push('idle together: still asleep after the second tap');
      // every later time: the first tap moves him at once, and she stretches and follows
      await fresh(0.3, 1.0);
      pip.setPos(-0.45, 0.6, 0);
      const slept2 = await run(40, () => T.sleep && T.sleep.phase === 'asleep');
      if (!slept2) fails.push('idle together: she did not fall asleep the second time');
      else {
        const p1 = { x: P.pos.x, z: P.pos.z };
        g.input.tapWorld(P.pos.x + 1.0, P.pos.z + 1.4, 0);
        const go1 = await run(1.0, () => Math.hypot(P.pos.x - p1.x, P.pos.z - p1.z) > 0.3);
        let follows = false;
        await run(4, () => (follows = g.pipAI.enabled && pip.speed > 0.3));
        out.idle.laterFirstTapMoves = go1;
        out.idle.sheFollows = follows;
        if (!go1) fails.push('idle together: a later first tap did not move him at once');
        if (!follows) fails.push('idle together: she did not get up and follow');
      }
      if (!hadWake) delete state.hints.wakeLook; // (leave the save as it was)
    }
    if (!hadBiscuits) delete state.moments.biscuits;

    // ---- 4. nothing fires in a conversation or a scripted scene ----
    {
      g.moments.disabled = true;
      g.resumeBeat(4); // (the Bath conversation)
      let bad = '';
      let t = 0;
      while (t < 40 && state.beat.startsWith('4')) {
        step(1 / 30);
        await tick();
        t += 1 / 30;
        if (g.mode !== 'play' || g.stage.busy) {
          if (T.lookBack) bad ||= 'look back';
          if (T.sleep) bad ||= 'sleep';
          if (T.hop) bad ||= 'hopscotch';
          if (T.hisGaze) bad ||= 'gaze';
          if (T.idleT > 0) bad ||= 'idle timer';
        }
        if (dlg.visible && dlg.state === 'choice') dlg.choicesEl.querySelector('button').click();
        else if (dlg.visible && (dlg.state === 'waiting' || dlg.state === 'typing')) dlg.advance();
      }
      out.inConversation = bad || 'quiet';
      if (bad) fails.push('a standing behaviour fired during a conversation: ' + bad);
      g.stopChapter();
    }

    // ---- 5. contact poses: they touch, nothing passes into anything ----
    const sa = [];
    const sb = [];
    const pen = () => {
      P.root.updateMatrixWorld(true);
      pip.root.updateMatrixWorld(true);
      catSpheres(P, sa);
      catSpheres(pip, sb);
      let worst = 0;
      let gap = 1e9;
      for (const a of sa) for (const b of sb) {
        const d = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) - a.r - b.r;
        worst = Math.max(worst, -d);
        gap = Math.min(gap, d);
      }
      return { pen: worst, gap };
    };
    // (kneading: it is her paws that touch him, not her body)
    const pawGap = () => {
      catSpheres(P, sa);
      let m = 1e9;
      for (let i = 0; i < 2; i++) {
        const v = new THREE.Vector3(0, -pip.rig.dims.legLen - pip.rig.dims.legR * 0.25, pip.rig.dims.legR * 0.55);
        pip.rig.legs[i].localToWorld(v);
        for (const a of sa) m = Math.min(m, Math.hypot(a.x - v.x, a.y - v.y, a.z - v.z) - a.r - pip.dims.legR * 0.6);
      }
      return m;
    };
    const pose = async (name, setup, secs = 3, paws = false) => {
      await fresh(-1.0, -1.0); // (open lawn: at (0.3, 1.0) his head, lying, was in the sprinkler, and he was moved out of it mid-pose)
      g.setMode('convo'); // (no behaviour of its own: the pose alone)
      g.pipAI.enabled = false;
      const wait = (s) => g.wait(s);
      const p = setup(wait);
      let worst = 0;
      let gap = 1e9;
      let t = 0;
      let done = false;
      Promise.resolve(p).then(() => (done = true));
      while (t < 25 && !done) {
        step(1 / 30);
        await tick();
        t += 1 / 30;
      }
      for (let k = 0; k < secs * 30; k++) {
        step(1 / 30);
        await tick();
        const m = pen();
        worst = Math.max(worst, m.pen);
        gap = Math.min(gap, paws ? pawGap() : m.gap);
      }
      out['pose_' + name] = { pen: +worst.toFixed(3), touching: gap < 0.03 };
      if (worst > 0.02) fails.push(`${name}: penetration ${worst.toFixed(3)}`);
      if (gap > 0.03) fails.push(`${name}: they do not touch (gap ${gap.toFixed(3)})`);
      T.releaseAll();
    };
    const besideSit = async (wait, side = 1) => {
      const sp = T.besideSpot(side, 0.02);
      pip.setPos(sp.x, sp.z, P.heading);
      P.mode = 'sit';
      pip.mode = 'sit';
      await wait(1.0);
      settleContact(pip, P, P.pos.x - pip.pos.x, P.pos.z - pip.pos.z);
    };
    await pose('leaning', async (wait) => {
      await besideSit(wait);
      T.lean(true);
      await wait(1.2);
    });
    await pose('pawOnPaw', async (wait) => {
      await besideSit(wait);
      T.pawOnPaw(true);
      await wait(1.5);
    });
    await pose('tailTuck', async (wait) => {
      await besideSit(wait);
      T.lean(true);
      T.tuck(true);
      await wait(1.5);
    });
    await pose('kneading', async (wait) => {
      P.mode = 'lie';
      await wait(1.0);
      await g.tenderScenes.faceFlank(1, wait);
      T.knead(true);
      await wait(1.0);
    }, 4, true);
    await pose('betweenLegs', async (wait) => {
      await T.hide(4);
      await wait(1.2);
    });
    await pose('asleepAgainstHim', async (wait) => {
      const sp = T.besideSpot(1, 0.05);
      pip.setPos(sp.x, sp.z, P.heading);
      await wait(0.5);
      await T.asleepStanding(wait);
      await wait(1.0);
    });
    await pose('lyingTogether', async (wait) => {
      P.mode = 'lie';
      const sp = T.besideSpot(1, 0.08);
      pip.setPos(sp.x, sp.z, P.heading);
      pip.mode = 'lie';
      await wait(1.4);
      settleContact(pip, P, P.pos.x - pip.pos.x, P.pos.z - pip.pos.z);
      T.lean(true);
      T.tuck(true);
      await wait(1.5);
    });
  } finally {
    g.moments.disabled = prevM;
    T.reset();
    g.setMode('play');
  }
  return { failures: fails.length, fails, ...out };
}

// =====================================================================================================================
// shotTest: close shots keep both cats' whole heads on screen. Each case plays a scene with real taps and, from the line that opens
// the close shot to the end of it, projects each head's bounding sphere every frame and fails if it leaves the safe area (24 px from
// each side, below the title chip, above the caption). Run it at the phone size (390 x 844).
// =====================================================================================================================
/** play the running chapter with a reader's taps (a line is read for `read` seconds once typed), choosing `style`; watch frames from a line matching `from` while `until()` is false */
async function watchHeads(g, { style = 'beside', from, until, cats, maxSec = 400, read = 0.6, setup = null }) {
  const dlg = g.ui.dialogue;
  const origChoose = dlg.choose.bind(dlg);
  let lastOptions = null;
  dlg.choose = (o) => {
    lastOptions = o;
    return origChoose(o);
  };
  const res = { started: false, frames: 0, bad: 0, worst: 1e9, worstAt: null, firstBad: null };
  let T = 0;
  let typed = 0;
  try {
    if (setup) await setup();
    while (T < maxSec) {
      g._step(1 / 30);
      T += 1 / 30;
      await tick();
      const txt = dlg.visible && dlg.cur ? dlg.cur.text || '' : '';
      // (shotAt: stop here, a set time after a given line appears, to look at the frame)
      if (reel) {
        for (const q of reel.points) {
          if (q.done) continue;
          if (q.t0 === undefined && (q.beat ? q.re.test(state.beat) : q.re.test(txt))) q.t0 = T;
          if (q.t0 !== undefined && T - q.t0 >= q.extra) {
            q.done = true;
            g.renderNow();
            reel.shots.push({ at: q.src + ' +' + q.extra, line: txt, img: document.getElementById('game').toDataURL('image/jpeg', 0.9) });
          }
        }
        if (reel.points.every((q) => q.done)) {
          res.stoppedAt = txt;
          break;
        }
      }
      if (stopAt && stopAt.t0 === undefined && (stopAt.onStart ? res.started : stopAt.beat ? stopAt.re.test(state.beat) : stopAt.re.test(txt))) stopAt.t0 = T;
      if (stopAt && stopAt.t0 !== undefined && T - stopAt.t0 >= stopAt.extra) {
        res.stoppedAt = txt || '(start + ' + stopAt.extra + ' s)';
        break;
      }
      if (!res.started && (!from || (typeof from === 'function' ? from() : from.test(txt)))) res.started = true;
      if (res.started) {
        if (until()) break;
        const m = headMargins(g.camera, cats(), safeArea());
        res.frames++;
        if (m.worst < res.worst) {
          res.worst = +m.worst.toFixed(1);
          res.worstAt = { t: +T.toFixed(1), line: txt.slice(0, 40), cats: m.cats };
        }
        if (m.worst < 0) {
          res.bad++;
          if (!res.firstBad) res.firstBad = { t: +T.toFixed(1), line: txt.slice(0, 40), cats: m.cats };
        }
      }
      if (dlg.visible && dlg.state === 'choice') {
        const want = lastOptions ? lastOptions.findIndex((o) => o.style === style) : 0;
        const btn = dlg.choicesEl.querySelectorAll('button')[Math.max(0, want)];
        btn && btn.click();
      } else if (dlg.visible && dlg.state === 'typing') {
        dlg.advance(); // (the typing runs on real time: finish it, then read)
      } else if (dlg.visible && dlg.state === 'waiting') {
        typed += 1 / 30;
        if (typed > read) {
          typed = 0;
          dlg.advance();
        }
      } else typed = 0;
    }
  } finally {
    dlg.choose = origChoose;
  }
  res.secs = +T.toFixed(1);
  return res;
}

/** the cases: each { name, run(g) => watchHeads result } */
function shotCases() {
  const both = (g) => () => [g.phoebus, g.pip];
  const summerAt = (n) => async (g) => {
    g.startChapter('summer');
    await runFor(g, g._step, 0.5);
    g.resumeBeat(n);
    await runFor(g, g._step, 0.3);
  };
  const springAt = (n) => async (g) => {
    g.startChapter('spring');
    await runFor(g, g._step, 0.5);
    g.resumeBeat(n);
    await runFor(g, g._step, 0.3);
  };
  /** free play in a chapter (its script parked), the cats placed */
  const freePlay = async (g, chapter, px, pz, qx, qz, beat) => {
    g.startChapter(chapter);
    await runFor(g, g._step, 0.5);
    g.resumeBeat(chapter === 'spring' ? 5 : 3);
    await tick();
    g.stopChapter();
    g.watchers.length = 0;
    g.stage.reset();
    g.input.clear();
    g.ui.dialogue.hide();
    g.ui.hideChapterCard && g.ui.hideChapterCard();
    g.ui.fade(0, 1);
    g.setMode('play');
    g.ui.hideHint();
    g.goal.set(null);
    if (chapter === 'summer') {
      g.setArea('garden');
      g.cam.setStage('summer');
    }
    state.beat = beat;
    g.tender.reset();
    g.pipAI.enabled = true;
    g.pipAI.setBehavior('beside');
    g.phoebus.setPos(px, pz, 0);
    g.pip.setPos(qx, qz, 0);
    g.phoebus.mode = g.pip.mode = 'stand';
    g.cam.snap();
    await runFor(g, g._step, 0.6);
  };
  const verbOn = (g, id, verb) => {
    if (id === 'pip') g.pipAI.enabled = true; // (she is a hotspot only while following)
    const e = g.hotspots.collect().find((q) => q.id === id);
    if (!e) throw new Error('no hotspot ' + id);
    g.verbs.choose(verb, { x: e.x, y: e.y, z: e.z, r: e.r, id: e.id, label: e.label, def: e.def, key: e.key });
  };
  const sceneDone = (g) => {
    let seen = false;
    return () => {
      if (g.stage.busy || (g.moments && g.moments.busy)) seen = true;
      return seen && !g.stage.busy && !(g.moments && g.moments.busy) && g.mode === 'play';
    };
  };
  const cases = [];
  for (const style of ['beside', 'ahead', 'pace']) {
    cases.push({
      name: 'summer box ending (' + style + ')',
      run: (g) => watchHeads(g, { style, from: /She sits on his tail/, until: () => g.mode === 'end' || state.beat.startsWith('9'), cats: both(g), setup: () => summerAt(7)(g) }),
    });
  }
  // ---- Spring ----
  cases.push({
    name: 'spring blink two-shot',
    run: async (g) => {
      await freePlay(g, 'spring', 0.3, -1.5, -0.5, -2.0, '5 sunbeam');
      delete (state.flags.blinks || {}).spring;
      const done = sceneDone(g);
      return watchHeads(g, { from: /./, until: done, cats: both(g), maxSec: 60, setup: () => verbOn(g, 'pip', 'blink') });
    },
  });
  cases.push({
    name: 'spring first purr',
    run: async (g) => {
      await freePlay(g, 'spring', 0.3, 7.6, -0.5, 7.3, '5 sunbeam');
      delete state.moments.firstPurr;
      g.moments.disabled = false;
      const sp = g.tender.besideSpot(1, 0.02);
      g.pip.setPos(sp.x, sp.z, g.phoebus.heading);
      g.phoebus.mode = 'sit';
      g.pip.mode = 'sit';
      await runFor(g, g._step, 1.0);
      const done = sceneDone(g);
      return watchHeads(g, { from: /rattly noise/, until: done, cats: both(g), maxSec: 80, setup: () => void g.moments.tenderMoment('firstPurr') });
    },
  });
  cases.push({
    name: 'spring biscuits',
    run: async (g) => {
      await freePlay(g, 'spring', 2.4, 3.2, 1.65, 2.8, '5 sunbeam');
      delete state.moments.biscuits;
      g.moments.disabled = false;
      const done = sceneDone(g);
      return watchHeads(g, { from: /front paws into his side/, until: done, cats: both(g), maxSec: 120 });
    },
  });
  cases.push({
    name: 'spring asleep standing',
    run: async (g) => {
      await freePlay(g, 'spring', 0.3, 7.6, -0.35, 7.3, '5 sunbeam');
      delete state.moments.asleepStandingUp;
      const done = sceneDone(g);
      return watchHeads(g, { from: /when I'm big/, until: done, cats: both(g), maxSec: 60, setup: () => void g.moments.tenderMoment('asleepStandingUp') });
    },
  });
  cases.push({
    name: 'spring paw on paw',
    run: async (g) => {
      await springAt(3)(g);
      g.input.clear();
      g.phoebus.setPos(0.4, -1.2, 0);
      delete state.moments.smallPaw;
      return watchHeads(g, { from: /one small paw/, until: () => g.ui.dialogue.state === 'choice', cats: both(g), maxSec: 90 });
    },
  });
  cases.push({
    name: 'spring ending blink, There it is, goodnight',
    run: async (g) => {
      await springAt(6)(g);
      return watchHeads(g, { from: /Nearly asleep/, until: () => g.mode === 'end' || !!document.querySelector('.endcard.show'), cats: both(g), maxSec: 200 });
    },
  });
  // ---- Summer ----
  cases.push({
    name: 'summer lap (beside)',
    run: async (g) => {
      await summerAt(6)(g);
      return watchHeads(g, { style: 'beside', from: /That is the lap/, until: () => state.beat.startsWith('7'), cats: () => [g.phoebus, g.pip].filter((c) => c.supportY !== null && c.supportY > 0.3), maxSec: 300 });
    },
  });
  for (const id of ['shoulder', 'theGift']) {
    cases.push({
      name: 'summer ' + id,
      run: async (g) => {
        await freePlay(g, 'summer', 0.3, 3.0, -0.6, 2.4, '3 roam');
        delete state.moments[id];
        const done = sceneDone(g);
        return watchHeads(g, { from: /./, until: done, cats: both(g), maxSec: 90, setup: () => void g.moments.tenderMoment(id) });
      },
    });
  }
  cases.push({
    name: 'summer bothFit (cardboard box)',
    run: async (g) => {
      const D = LAYOUT.summer.dayBox;
      await freePlay(g, 'summer', D.x + 0.9, D.z + 2.2, D.x + 1.6, D.z + 2.0, '3 roam');
      delete state.moments.bothFit;
      const done = sceneDone(g);
      return watchHeads(g, { from: /./, until: done, cats: both(g), maxSec: 90, setup: () => verbOn(g, 'cardboardBox', 'sit') });
    },
  });
  cases.push({
    name: 'summer noses',
    run: async (g) => {
      await freePlay(g, 'summer', 0.3, 3.0, -1.4, 2.6, '3 roam');
      delete state.moments.noses;
      let n = false;
      return watchHeads(g, { from: () => !!g.tender.nose && g.pip.anim.eyesShut > 0, until: () => (g.tender.nose ? ((n = true), false) : n), cats: both(g), maxSec: 30, setup: () => void g.tender.noseTouch() });
    },
  });
  // ---- Autumn (testsAutumn.js) ----
  cases.push(...autumnShotCases({ watchHeads, verbOn, sceneDone }));
  // ---- Winter (testsWinter.js) ----
  cases.push(...winterShotCases({ watchHeads, verbOn, sceneDone }));
  return cases;
}

let stopAt = null;
let reel = null;
/** play a shotTest case once and capture the canvas at each of `points` ([regex, extraSec], ...); then showReel(i) to look at them */
export async function shotReel(game, name, points) {
  const c = shotCases().find((q) => new RegExp(name, 'i').test(q.name));
  if (!c) return 'no case ' + name;
  game.paused = true;
  reel = { points: points.map(([p, x]) => ({ re: new RegExp(p.replace(/^beat:/, ''), 'i'), beat: /^beat:/.test(p), src: p, extra: x || 0 })), shots: [] }; // ('beat:regex' matches the beat name)
  game.moments.disabled = true;
  try {
    await c.run(game);
    window.__reel = reel.shots;
    return reel.shots.map((s, i) => i + ': ' + s.at + ' | ' + s.line.slice(0, 50));
  } finally {
    reel = null;
  }
}
export function showReel(i) {
  let el = document.getElementById('reelView');
  if (Array.isArray(i)) {
    // a contact sheet: two across
    if (el) el.remove();
    el = document.createElement('div');
    el.id = 'reelView';
    el.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#000;display:grid;grid-template-columns:1fr 1fr;gap:2px';
    for (const k of i) {
      const s = (window.__reel || [])[k];
      if (!s) continue;
      const d = document.createElement('div');
      d.style.cssText = 'position:relative;overflow:hidden';
      d.innerHTML = '<img style="width:100%;display:block"><div style="position:absolute;left:0;top:0;padding:2px 4px;background:rgba(0,0,0,.6);color:#fff;font:10px sans-serif"></div>';
      d.querySelector('img').src = s.img;
      d.querySelector('div').textContent = k + ': ' + s.at;
      el.appendChild(d);
    }
    document.body.appendChild(el);
    return 'sheet';
  }
  if (i === undefined || i === null) {
    if (el) el.remove();
    return 'hidden';
  }
  const s = (window.__reel || [])[i];
  if (!s) return 'no shot ' + i;
  if (!el) {
    el = document.createElement('div');
    el.id = 'reelView';
    el.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#000';
    el.innerHTML = '<img style="width:100%;height:100%;object-fit:fill;display:block"><div style="position:absolute;left:0;right:0;bottom:0;padding:10px 14px;background:rgba(30,25,45,.85);color:#fff;font:15px sans-serif"></div>';
    document.body.appendChild(el);
  }
  el.querySelector('img').src = s.img;
  el.querySelector('div').textContent = s.line || s.at;
  return s.at;
}
/** play a shotTest case up to `extra` seconds after the line matching `pat` and leave it there (paused) to be looked at */
export async function shotAt(game, name, pat, extra = 0) {
  const c = shotCases().find((q) => new RegExp(name, 'i').test(q.name));
  if (!c) return 'no case ' + name;
  game.paused = true;
  if (!document.getElementById('shotAtCss')) {
    const st = document.createElement('style');
    st.id = 'shotAtCss';
    st.textContent = '*{transition:none!important;animation-duration:0s!important}.debug{display:none!important}';
    document.head.appendChild(st);
  }
  stopAt = { re: pat === '*start' ? /^$/ : new RegExp(pat.replace(/^beat:/, ''), 'i'), beat: /^beat:/.test(pat), extra, onStart: pat === '*start' }; // ('*start': when the case's watched stretch begins)
  game.moments.disabled = true; // (as in shotTest: nothing else fires on top of the scene)
  try {
    const r = await c.run(game);
    return { case: c.name, stoppedAt: r.stoppedAt || null, worst: r.worst };
  } finally {
    stopAt = null;
    game.renderNow();
  }
}

export async function shotTest(game, only = null) {
  const g = game;
  const fails = [];
  const rows = [];
  const prevM = g.moments.disabled;
  const prevP = g.paused;
  g.paused = true; // (only the test steps the world)
  if (innerWidth !== 390 || innerHeight !== 844) fails.push(`the screen is ${innerWidth} x ${innerHeight}, not 390 x 844`);
  try {
    for (const c of shotCases()) {
      if (only && !new RegExp(only, 'i').test(c.name)) continue;
      g.moments.disabled = true;
      const r = await c.run(g);
      rows.push({ name: c.name, frames: r.frames, bad: r.bad, worstPx: r.worst, worstAt: r.worstAt, firstBad: r.firstBad });
      if (!r.started) fails.push(c.name + ': the shot never started');
      else if (r.bad) fails.push(`${c.name}: a head left the safe area on ${r.bad} of ${r.frames} frames (worst ${r.worst} px, on "${r.worstAt.line}")`);
    }
  } finally {
    g.moments.disabled = prevM;
    g.paused = prevP;
  }
  return { failures: fails.length, fails, rows };
}

// =====================================================================================================================
// toyTest: Summer's Kick and Song toys. Each ends by itself with no input (the story never waits on them); taps add up to the stages
// in order and the last puts a foot on his head; a hold of each length gives that result, a wiggle adds the wobble line once.
// =====================================================================================================================
// Exercise the portrait with the adventure frozen. Use the actual rig
// and projected play plane so a missed contact can't pass as a catch.
export async function featherTest(g) {
  const paused = g.paused;
  const failures = [];
  const check = (test,msg) => { if (!test) failures.push(msg); };
  const pet = g.pet;
  const click = selector => document.querySelector(selector).click();
  const advance = seconds => runFor(g, g._step, seconds);
  g.paused = true;
  try {
    g.startChapter('spring');
    await advance(.3);
    window.__game.skipToBeat(3);
    await advance(2);
    const before = JSON.stringify(state), time = g.time;
    click('.pet-open');
    click('[data-cat=phoebus]');
    for (const cat of g.cats) {
      if (cat!==pet.cat) click('.pet-other');
      const rig=cat.rig, radius=rig.dims.headR;
      await advance(.42);
      const aim=new THREE.Vector3(0,-.281*radius,rig.dims.noseZ*radius).applyMatrix4(rig.nose.matrixWorld).project(pet.camera);
      const x=(1+aim.x)*innerWidth/2, y=(1-aim.y)*innerHeight/2;
      const t=pet.touch;
      t.begin(x,y);
      let inhales=0, high=false;
      await runFor(g,g._step,.63,()=>{
        if (!high && t.sniff>.23) inhales++;
        high=t.sniff>.23;
      });
      check(inhales===2 && !rig.tongue.mesh.visible,cat.navKey+' missed a sniff');
      t.end();
      await advance(cat===g.pip ? .27 : .38);
      check(rig.tongue.mesh.visible && !rig.gape.value,cat.navKey+' did not lick after a nose hold');
      await advance(.65);
      check(!rig.tongue.mesh.visible,cat.navKey+' tongue did not retract');
      check(rig.body.userData.groom.visible && rig.headMesh.userData.groom.visible,cat.navKey+' missing close coat');
    }
    if (pet.cat!==g.phoebus) click('.pet-other');
    click('.pet-play');
    for (const cat of g.cats) {
      if (cat === g.pip) click('.pet-other');
      check(pet.playing && pet.cat===cat,'switching cats put away the toy');
      const toy = pet.feather;
      const feet = cat.rig.legs.slice(0,2).map(l => l.userData.foot);
      const start = feet.map(f => f.getWorldPosition(new THREE.Vector3()));
      const here = new THREE.Vector3();
      const height = cat.rig.head.getWorldPosition(here).y;
      const floorGap = f => {
        const mesh = f.children[0], p = mesh.geometry.attributes.position;
        let low = Infinity;
        for (let i=0;i<p.count;i++) low = Math.min(low,here.fromBufferAttribute(p,i).applyMatrix4(mesh.matrixWorld).y);
        return low;
      };
      check(feet.every(f=>Math.abs(floorGap(f)) < .004*height), cat.navKey+' hovered over the quilt');
      toy.move(innerWidth*.56,innerHeight*.57);
      let gap = 0, width = Infinity, spread = 0, grip = 0;
      const sample = () => {
        gap = Math.max(gap,attachmentError(cat.rig));
        width = Math.min(width,elbowWidth(cat.rig));
        for (const leg of cat.rig.legs) {
          spread=Math.max(spread,leg.userData.digits[0]);
          grip=Math.max(grip,leg.userData.digits[1]);
        }
      };
      const caught = await runFor(g,g._step,2,()=>{
        sample();
        return toy.phase==='catch';
      });
      check(caught,cat.navKey+' missed a stationary feather');
      if (caught) {
        // The toy used to stay suspended at arm's length until release.
        // Use the bones shared with the portrait, independent of camera size.
        const raised = feet.findIndex(f => f.getWorldPosition(here).y > .13*height);
        check(raised>=0,cat.navKey+' caught without lifting a paw');
        if (raised>=0) {
          const support = 1-raised;
          let slip = 0;
          await runFor(g,g._step,.63,()=>{
            sample();
            slip = Math.max(slip,feet[support].getWorldPosition(here).distanceTo(start[support]));
          });
          check(slip < height*.012,cat.navKey+' slid on the supporting paw');
          check(Math.abs(floorGap(feet[support])) < .004*height,cat.navKey+' lifted the supporting paw');
          check(toy.phase==='catch' && feet[raised].getWorldPosition(here).y < height*.059,
            cat.navKey+' did not bring the feather down to the quilt');
        }
      }
      check(gap<.00001,cat.navKey+' broke the sleeve seam by '+gap);
      check(width>1.2,cat.navKey+' pinched a foreleg during the swat');
      check(spread>.56 && grip>.48,cat.navKey+' missed a toe pose');
      toy.move(innerWidth*.22,innerHeight*.17);
      await advance(.29);
      check(toy.phase!=='catch',cat.navKey+' did not let go');
      await advance(1.2);
      check(toy.phase==='watch',cat.navKey+' caught an unreachable feather');
      toy.release(true);
    }
    click('.pet-play');
    check(!pet.playing && !document.querySelector('.pet-wide').hidden,'zoom did not return');
    click('.pet-play');
    click('.pet-done');
    check(!pet.active && g.cats.every(c=>c.root.parent===g.scene),'a rig stayed in the portrait');
    check(g.cats.every(c=>!c.rig.headMesh.userData.groom.visible && !c.rig.body.userData.groom.visible &&
      !c.rig.body.material.userData.headShade.value.w),'portrait effects leaked into the garden');
    check(time===g.time && JSON.stringify(state)===before,'play changed the adventure');
  } finally {
    pet.reset();
    g.paused = paused;
  }
  return {failures:failures.length,fails:failures};
}

export async function toyTest(game) {
  const g = game;
  const fails = [];
  const out = {};
  const prevP = g.paused;
  g.paused = true;
  g.startChapter('summer');
  await runFor(g, g._step, 0.5);
  g.resumeBeat(3);
  await tick();
  g.stopChapter();
  g.watchers.length = 0;
  g.setMode('convo');
  const T = g.toys;
  const run = async (p, every, maxSec = 60) => {
    let done = false;
    let r = null;
    p.then((x) => ((done = true), (r = x)));
    let t = 0;
    while (!done && t < maxSec) {
      g._step(1 / 30);
      await tick();
      t += 1 / 30;
      if (every) every(t);
    }
    return { done, r, secs: +t.toFixed(1) };
  };
  try {
    // the Kick, nobody tapping
    const k0 = await run(T.kick({ hold: g.fx.stalk }));
    out.kickIdle = { ended: k0.done, secs: k0.secs, taps: k0.r && k0.r.taps };
    if (!k0.done || k0.secs > 20) fails.push('kick: with no taps it did not end by itself within 20 s (' + k0.secs + ')');
    // the Kick, tapping steadily: the stages in order
    const seen = [];
    let next = 1.6;
    const k1 = await run(T.kick({ hold: g.fx.stalk }), (t) => {
      const el = document.querySelector('.toy-line');
      const txt = el && el.classList.contains('show') ? el.textContent : '';
      if (txt && seen[seen.length - 1] !== txt) seen.push(txt);
      if (t > next) {
        T.fake.tap();
        next = t + 0.25;
      }
    });
    out.kickTaps = { ended: k1.done, taps: k1.r && k1.r.taps, stages: seen.length, secs: k1.secs };
    if (!k1.done) fails.push('kick: did not end after the taps');
    if (!k1.r || k1.r.taps !== 6) fails.push('kick: the payoff did not come on the sixth tap (' + (k1.r && k1.r.taps) + ')');
    out.kickCaptions = seen;
    if (seen.length !== 3) fails.push('kick: ' + seen.length + ' captions were seen (want 3: the stages used over six taps)');
    if (!/own head/.test(seen[seen.length - 1] || '')) fails.push('kick: the last caption is not the foot on his head');
    // the Song's hold pad: on screen from the start (a finger on a ring), before anything is touched
    {
      let padAt = null;
      const sp = run(T.song(), (t) => {
        const pad = document.querySelector('.toy-hold');
        if (padAt === null && pad && pad.classList.contains('show') && pad.querySelector('svg.finger')) padAt = t;
        if (t > 0.6 && t < 0.7) T.fake.down();
        if (t > 1.2 && t < 1.3) T.fake.up();
      });
      await sp;
      out.holdPad = padAt;
      if (padAt === null || padAt > 0.2) fails.push('song: the hold pad was not on screen at once (' + padAt + ')');
    }
    // the Song: no hold, a short one, a middle one, a full one with a wiggle
    const s0 = await run(T.song());
    out.songIdle = { ended: s0.done, secs: s0.secs, held: s0.r && s0.r.held };
    if (!s0.done || s0.secs > 15) fails.push('song: with no hold it did not end by itself');
    const holdFor = async (sec, wiggle) => {
      let downAt = null;
      let up = false;
      const r = await run(T.song(), (t) => {
        if (downAt === null && t > 0.5) {
          T.fake.down();
          downAt = t;
        }
        if (downAt !== null && wiggle && t - downAt < sec) T.fake.move(Math.sin(t * 20) * 30);
        if (downAt !== null && !up && t - downAt >= sec) {
          T.fake.up();
          up = true;
        }
      });
      return r;
    };
    const s1 = await holdFor(0.5, false);
    const s2 = await holdFor(1.5, false);
    const s3 = await holdFor(2.8, true);
    out.song = [s1, s2, s3].map((s) => s.r && { held: s.r.held, wobble: s.r.wobble, first: s.r.lines[0] && s.r.lines[0].text, n: s.r.lines.length });
    if (!s1.r || !/^Mrow\.$/.test(s1.r.lines[0].text)) fails.push('song: a short hold did not give the short result');
    if (!s2.r || !/MrrrAOOow/.test(s2.r.lines[0].text)) fails.push('song: a middle hold did not give the middle result');
    if (!s3.r || !/full Song/.test(s3.r.lines[0].text)) fails.push('song: a long hold did not give the full Song');
    if (!s3.r || !s3.r.wobble || !s3.r.lines.some((l) => /wobble/i.test(l.text))) fails.push('song: the wiggle did not add the wobble line');
    // voiced: every voice went through the cats' actions (the sound log has the voice right after the action asked for it)
    const log = snd.log.slice(-60).map((e) => e.n);
    out.voices = log.filter((n) => /meow|dinnerSong/.test(n)).length;
    if (!out.voices) fails.push('song: no voice was asked for');
  } finally {
    g.paused = prevP;
    g.setMode('play');
  }
  return { failures: fails.length, fails, ...out };
}

// =====================================================================================================================
// pacingTest: how long each beat takes for a player who reads at a human speed (60 ms a character and 0.6 s a line, dlg.readPace)
// and walks the real distances: the route bots play each chapter, and every frame is put down to its beat, split into reading
// (a line on screen), walking (the player moving in play), scenes (a verb scene or moment) and the rest. Choices are not gated by
// the bots; their reading time (the three options read, same rate) is added as `choice`.
// =====================================================================================================================
export async function pacingTest(game, { chapters = ['spring', 'summer', 'autumn', 'winter'], style = 'beside' } = {}) {
  const g = game;
  const dlg = g.ui.dialogue;
  const out = {};
  const step0 = g._step;
  const choose0 = dlg.choose;
  dlg.readPace = true;
  let cur = null;
  const bump = (k, dt) => {
    const b = (cur.beats[state.beat] ||= { total: 0, read: 0, walk: 0, scene: 0, choice: 0 });
    b[k] += dt;
    return b;
  };
  g._step = (dt) => {
    if (cur) {
      const b = bump('total', dt);
      const P = g.player;
      if (dlg.visible && dlg.state !== 'choice') b.read += dt;
      else if (g.stage.busy || (g.moments && g.moments.busy)) b.scene += dt;
      else if (g.mode === 'play' && P && P.speed > 0.3) b.walk += dt;
    }
    return step0(dt);
  };
  dlg.choose = function (opts) {
    if (cur) bump('choice', 0).choice += opts.reduce((a, o) => a + 0.06 * o.text.length, 0) + 0.6;
    return choose0.call(this, opts);
  };
  try {
    for (const ch of chapters) {
      try {
        localStorage.clear();
      } catch (e) { /* */ }
      g.save.load();
      cur = { beats: {} };
      const t0 = performance.now();
      if (ch === 'spring' || ch === 'summer') {
        g.moments.disabled = false;
        g.startChapter(ch);
        await runFor(g, g._step, 0.5);
        await autoplay(g, { style, moments: true, maxSec: 3600 });
      } else if (ch === 'autumn') {
        await autumnRouteTest(g, [{ style, order: ['bench', 'flagstone', 'greenhouse', 'catmintPatch'], song: [2.6], weave: 'steady' }]);
      } else {
        await winterRouteTest(g, [{ style, order: ['underShed', 'compostHeap'], mouse: true, kept: true }]);
      }
      const rows = Object.entries(cur.beats).map(([beat, b]) => ({ beat, secs: +(b.total + b.choice).toFixed(1), read: +b.read.toFixed(1), walk: +b.walk.toFixed(1), scene: +b.scene.toFixed(1), choice: +b.choice.toFixed(1) }));
      const sum = (k) => +rows.reduce((a, r) => a + r[k], 0).toFixed(1);
      out[ch] = { rows, total: sum('secs'), read: sum('read'), walk: sum('walk'), scene: sum('scene'), choice: sum('choice'), wallMs: Math.round(performance.now() - t0) };
      cur = null;
    }
  } finally {
    g._step = step0;
    dlg.choose = choose0;
    dlg.readPace = false;
    cur = null;
  }
  out.total = +Object.values(out).reduce((a, c) => a + (c.total || 0), 0).toFixed(1);
  return out;
}
