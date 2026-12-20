import * as THREE from 'three';
import { createPlanting } from './planting.js';
import { GeoBatch, lambert, unit, cyl, mulberry } from '../util/geo.js';
import { LAYOUT as L, buildObstacles } from './layout.js';

const rng = mulberry(7);
const pick = (arr) => arr[Math.floor(rng() * arr.length)];

export function canvasTex(w, h, draw, { repeat, srgb = true, nearest = false } = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  t.anisotropy = 4;
  if (nearest) t.magFilter = THREE.NearestFilter;
  return t;
}

function lawnTexture() {
  return canvasTex(512, 896, (g, w, h) => {
    const r = mulberry(3);
    g.fillStyle = '#91c769';
    g.fillRect(0, 0, w, h);
    // large, soft, low-contrast colour drifts (no stripes, no speckle, nothing that tiles or has a hard edge)
    const tints = ['rgba(255,244,160,', 'rgba(70,150,80,', 'rgba(190,214,100,', 'rgba(110,190,125,'];
    for (let i = 0; i < 44; i++) {
      const x = r() * w;
      const y = r() * h;
      const rad = 90 + r() * 170;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      const t = tints[Math.floor(r() * tints.length)];
      gr.addColorStop(0, t + (0.07 + r() * 0.07).toFixed(3) + ')');
      gr.addColorStop(0.6, t + '0.025)');
      gr.addColorStop(1, t + '0)');
      g.fillStyle = gr;
      g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    // Soft pools of shade at the fence and under the spring canopy.
    for (let i = 0; i < 95; i++) {
      const x = (i % 2 ? w : 0) + (r() - .5) * w * .56;
      const y = r() * h;
      const rad = 30 + 97 * r();
      const shade = g.createRadialGradient(x,y,0,x,y,rad);
      shade.addColorStop(0,'#24635837');
      shade.addColorStop(1,'#24635800');
      g.fillStyle = shade;
      g.fillRect(x-rad,y-rad,rad*2,rad*2);
    }
    // Brush marks are baked once and filtered by the lawn's mipmaps.
    for (let i = 0; i < 9000; i++) {
      g.fillStyle = i % 3 ? '#fff68b1d' : '#208b572a';
      g.beginPath();
      g.ellipse(r()*w, r()*h, .55+r(), 1+r()*2.4, r()-.5, 0, Math.PI*2);
      g.fill();
    }
  });
}

function brickTexture() {
  return canvasTex(
    512, 256,
    (g, w, h) => {
      g.scale(4,4);
      g.fillStyle = '#c48c72';
      g.fillRect(0, 0, w, h);
      const r = mulberry(11);
      const cols = ['#bf6e52', '#b56651', '#cb785d', '#bc6956', '#c67555'];
      for (let row = 0; row < 4; row++) {
        const off = row % 2 ? 16 : 0;
        for (let col = -1; col < 4; col++) {
          g.fillStyle = cols[Math.floor(r() * cols.length)];
          const x = col * 32 + off, y = row * 16;
          g.beginPath();
          g.roundRect(x+.5, y+.55, 31, 14.95, 1.25);
          g.fill();
          const patina = g.createLinearGradient(x,y,x,y+16);
          patina.addColorStop(0,'#ffebbe55');
          patina.addColorStop(.14,'#ffcf9220');
          patina.addColorStop(.88,'#813a3214');
          patina.addColorStop(1,'#52243755');
          g.fillStyle = patina;
          g.fill();
        }
      }
    },
    { repeat: [9, 4.6] }
  );
}

export function glowTexture(inner, outer) {
  return canvasTex(128, 128, (g, w, h) => {
    const gr = g.createRadialGradient(64, 64, 4, 64, 64, 62);
    gr.addColorStop(0, inner);
    gr.addColorStop(0.55, outer);
    gr.addColorStop(1, 'rgba(255,220,140,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
  });
}

export function faceTexture(kind) {
  return canvasTex(128, 128, (g) => {
    g.clearRect(0, 0, 128, 128);
    g.globalAlpha = 0.9;
    const fur = kind === 'pip' ? '#e89a4c' : '#1d1d24';
    // ears (up = top of canvas)
    g.fillStyle = fur;
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(64 + s * 18, 38);
      g.lineTo(64 + s * 44, 6);
      g.lineTo(64 + s * 50, 50);
      g.closePath();
      g.fill();
    }
    g.beginPath();
    g.ellipse(64, 70, 48, 44, 0, 0, Math.PI * 2);
    g.fill();
    if (kind === 'pip') {
      g.fillStyle = '#f8e6c4';
      g.beginPath();
      g.ellipse(64, 92, 22, 16, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#1b1520';
      for (const s of [-1, 1]) {
        g.beginPath();
        g.ellipse(64 + s * 20, 64, 11, 13, 0, 0, Math.PI * 2);
        g.fill();
      }
      g.fillStyle = '#fff';
      for (const s of [-1, 1]) {
        g.beginPath();
        g.arc(64 + s * 20 + 4, 59, 4, 0, Math.PI * 2);
        g.fill();
      }
      // worried brows
      g.strokeStyle = '#a85d1f';
      g.lineWidth = 3;
      for (const s of [-1, 1]) {
        g.beginPath();
        g.moveTo(64 + s * 8, 42);
        g.lineTo(64 + s * 30, 48);
        g.stroke();
      }
    } else {
      g.fillStyle = '#f7f5ee';
      g.beginPath();
      g.ellipse(64, 90, 42, 22, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#bad189';
      for (const s of [-1, 1]) {
        g.beginPath();
        g.ellipse(64 + s * 24, 60, 11, 12, 0, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#0d0d10';
        g.beginPath();
        g.ellipse(64 + s * 24, 60, 4, 10, 0, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#bad189';
      }
      g.fillStyle = '#121216';
      g.beginPath();
      g.ellipse(64, 110, 7, 5, 0, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = kind === 'pip' ? '#e58a8a' : '#36232e';
    g.beginPath();
    g.ellipse(64, 84, 5, 4, 0, 0, Math.PI * 2);
    g.fill();
  });
}

export function buildGarden(scene) {
  // every tall object is its own group (mesh + material) so the camera can fade it when it hides the cats
  const groups = {};
  let solid = null;
  const gateRef = { mesh: null }; // (the gate in the far fence: world.gate)
  const use = (id) => {
    if (!groups[id]) groups[id] = { id, batch: new GeoBatch(), extra: [], variants: {} };
    solid = groups[id].batch;
  };
  use('rest');
  // ground detail (tufts, daisies, hedges, clouds) is merged into several meshes by region so the camera can cull what it
  // cannot see; the far hedges beyond the end fence are Spring-only (Summer puts the allotments there)
  const decorBands = [-6.5, 0, 6.5, 12.4].map(() => new GeoBatch());
  const decorFar = new GeoBatch();
  const decorSky = [new GeoBatch(), new GeoBatch(), new GeoBatch()];
  const decor = {
    add(geo, color, pos, rot, scale) {
      let b;
      if (pos[1] > 12) b = decorSky[Math.min(2, Math.floor(((Math.atan2(pos[2], pos[0]) + Math.PI) / (2 * Math.PI)) * 3))];
      else if (pos[2] > 12.6) b = decorFar;
      else b = decorBands[pos[2] < -6.5 ? 0 : pos[2] < 0 ? 1 : pos[2] < 6.5 ? 2 : 3];
      return b.add(geo, color, pos, rot, scale);
    },
  };
  const obstacles = buildObstacles();
  const flat = (r, h, color, x, y, z, seg = 6, rot = 0) =>
    solid.add(cyl(1, 1, 1, seg), color, [x, y, z], [0, rot, 0], [r, h, r]);

  // ---------- ground ----------
  const lawn = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 24),
    new THREE.MeshLambertMaterial({ map: lawnTexture(), polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 })
  );
  lawn.rotation.x = -Math.PI / 2;
  lawn.receiveShadow = true;
  scene.add(lawn);
  const outer = new THREE.Mesh(new THREE.PlaneGeometry(160, 160), new THREE.MeshLambertMaterial({ color: 0x8fc96a, polygonOffset: true, polygonOffsetFactor: 3, polygonOffsetUnits: 3 }));
  outer.rotation.x = -Math.PI / 2;
  outer.position.y = -0.03;
  outer.receiveShadow = true;
  scene.add(outer);

  // ---------- house ----------
  use('house');
  const wallMat = new THREE.MeshLambertMaterial({ map: brickTexture(), flatShading: false });
  wallMat.map.repeat.set(1, 1);
  const brickBox = (x0, x1, y0, y1, z0, z1) => {
    const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
    const pa = g.getAttribute('position');
    const na = g.getAttribute('normal');
    const ua = g.getAttribute('uv');
    for (let i = 0; i < pa.count; i++) {
      const x = pa.getX(i) + (x0 + x1) / 2;
      const y = pa.getY(i) + (y0 + y1) / 2;
      const z = pa.getZ(i) + (z0 + z1) / 2;
      const nz = Math.abs(na.getZ(i)) > 0.5;
      const nx = Math.abs(na.getX(i)) > 0.5;
      ua.setXY(i, (nz ? x : nx ? z : x) / 2.22, nz || nx ? y / 1.0 : z / 2.22);
    }
    const m = new THREE.Mesh(g, wallMat);
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    m.castShadow = m.receiveShadow = true;
    groups.house.extra.push(m);
    return m;
  };
  const DW = 0.95; // half-width of the doorway opening in the brickwork
  brickBox(-10.2, -DW, 0, 4.6, -15, -12);
  brickBox(DW, 10.2, 0, 4.6, -15, -12);
  brickBox(-DW, DW, 2.6, 4.6, -15, -12);
  // the passage behind the cat flap: dark hallway floor and back wall so Pip walks into a real opening
  solid.box(2 * DW, 0.06, 3, 0x2b2622, [0, -0.03, -13.5]);
  solid.box(2 * DW, 2.6, 0.1, 0x161a20, [0, 1.3, -14.9]);
  solid.box(20.4, 0.3, 3.6, 0x59606f, [0, 4.75, -13.4]); // roof edge
  solid.box(20.2, 0.12, 0.16, 0x8a919e, [0, 4.5, -11.95]); // gutter
  solid.rbox(20, 0.25, 0.1, 0xcfc7b4, [0, 0.12, -11.97], undefined, undefined, 0.02); // plinth
  for (const wx of [-4.6, 4.6]) {
    solid.rbox(1.9, 1.5, 0.12, 0xf3efe3, [wx, 2.35, -11.96], undefined, undefined, 0.025);
    solid.box(1.6, 1.2, 0.14, 0xbcdcec, [wx, 2.35, -11.93]);
    solid.box(0.08, 1.2, 0.16, 0xf3efe3, [wx, 2.35, -11.92]);
    solid.box(1.6, 0.08, 0.16, 0xf3efe3, [wx, 2.35, -11.92]);
    solid.rbox(2.1, 0.1, 0.3, 0xdcd4c0, [wx, 1.55, -11.85], undefined, undefined, 0.025); // sill
  }
  solid.box(0.18, 4.4, 0.18, 0x7c8390, [6.6, 2.3, -11.88]); // down-pipe
  // door: a frame, and a panel with a real cat-flap hole (x +-0.31, y 0..hinge)
  const HX = 0.31;
  const HY = L.flap.height;
  solid.rbox(0.12, 2.55, 0.12, 0xf3efe3, [-DW - 0.02, 1.28, -11.96], undefined, undefined, 0.02);
  solid.rbox(0.12, 2.55, 0.12, 0xf3efe3, [DW + 0.02, 1.28, -11.96], undefined, undefined, 0.02);
  solid.rbox(2 * DW + 0.28, 0.12, 0.12, 0xf3efe3, [0, 2.56, -11.96], undefined, undefined, 0.02);
  const panel = (x0, x1, y0, y1, col) => solid.rbox(x1 - x0, y1 - y0, 0.1, col, [(x0 + x1) / 2, (y0 + y1) / 2, -11.9], undefined, undefined, 0.012);
  panel(-DW + 0.05, -HX, 0, 2.5, 0x49858a);
  panel(HX, DW - 0.05, 0, 2.5, 0x49858a);
  panel(-HX, HX, HY, 2.5, 0x49858a);
  // Recessed panels and a brass knob catch the light behind Pip.
  for (const x of [-.34, .34]) {
    solid.rbox(.59, 1.12, .045, 0x32636d, [x,1.78,-11.847]);
    solid.rbox(.52, 1.04, .065, 0x6ba0a0, [x,1.77,-11.83]);
    solid.rbox(.45, .97, .086, 0x488084, [x,1.77,-11.82]);
  }
  solid.rbox(.17,.33,.065,0xb47a37,[.762,1.36,-11.82]);
  solid.addFn(unit.sphereMid, (x,y,z,o)=>o.setHex(y > .55 ? 0xffedaa : 0xeeb855),
    [.762,1.41,-11.735],[0,0,0],[.094,.094,.084]);
  solid.rbox(.025,.055,.015,0x593a32,[.762,1.265,-11.784]);
  // flap frame (light surround), and the flap itself on a hinge (animated)
  solid.box(0.05, HY + 0.04, 0.06, 0xe9e4d6, [-HX - 0.025, HY / 2, -11.86]);
  solid.box(0.05, HY + 0.04, 0.06, 0xe9e4d6, [HX + 0.025, HY / 2, -11.86]);
  solid.box(2 * HX + 0.1, 0.05, 0.06, 0xe9e4d6, [0, HY + 0.025, -11.86]);
  const flapPivot = new THREE.Group();
  flapPivot.position.set(0, HY, -11.82);
  {
    const fb = new GeoBatch();
    fb.rbox(2 * HX - 0.02, HY - 0.02, 0.025, 0x3a6165, [0, -(HY - 0.02) / 2, 0], undefined, undefined, 0.01);
    fb.box(2 * HX - 0.02, 0.04, 0.035, 0x8a9aab, [0, -(HY - 0.04), 0]);
    // The inside of the flap faces the player when it is hooked open.
    fb.rbox(.53,.76,.015,0x61888a,[0,-HY/2,-.014]);
    fb.rbox(.48,.71,.017,0x416b71,[0,-HY/2,-.019]);
    const brass = 0xe6b96c;
    fb.add(unit.sphereMid,brass,[0,-.37,-.029],[0,0,0],[.097,.079,.012]);
    for (const s of [-1,1]) {
      fb.add(unit.sphereLo,brass,[s*.052,-.517,-.029],[0,0,-s*.16],[.036,.049,.012]);
      fb.add(unit.sphereLo,brass,[s*.128,-.452,-.029],[0,0,-s*.43],[.032,.045,.012]);
    }
    const fm = fb.mesh(lambert(), { cast: true });
    flapPivot.add(fm);
    groups.house.flapMat = fm.material;
  }
  scene.add(flapPivot);
  // doorstep
  use('rest');
  solid.rbox(3.2, L.doorstep.h, 1.4, 0xd8d2c4, [0, L.doorstep.h / 2, L.doorstep.z], undefined, undefined, 0.04);
  solid.box(2.9, 0.02, 1.1, 0xe6e1d4, [0, L.doorstep.h + 0.002, L.doorstep.z]);
  // ---------- fence (one group per run so a run can fade when the camera is behind it) ----------
  const fenceCol = 0xf1ead6;
  const railCol = 0xdcd2b6;
  const picket = (x, z, rotY) => {
    const h = 1.5 + (rng() - 0.5) * 0.06;
    solid.box(0.22, h, 0.07, fenceCol, [x, h / 2, z], [0, rotY, 0]);
    solid.add(unit.cone4, fenceCol, [x, h + 0.08, z], [0, rotY + Math.PI / 4, 0], [0.125, 0.18, 0.055]);
  };
  use('fenceL');
  const GAP = L.fenceGap;
  for (let z = -11.9; z <= 11.95; z += 0.36) {
    if (Math.abs(z - GAP.z) < GAP.hw) {
      // a low gap: the pickets here start above the gap (a small arch is cut under them)
      const h = 1.5 - GAP.h;
      solid.box(0.22, h, 0.07, fenceCol, [-L.halfW, GAP.h + h / 2, z], [0, Math.PI / 2, 0]);
      solid.add(unit.cone4, fenceCol, [-L.halfW, 1.58, z], [0, Math.PI / 2 + Math.PI / 4, 0], [0.125, 0.18, 0.055]);
    } else picket(-L.halfW, z, Math.PI / 2);
  }
  solid.box(0.07, 0.11, 24, railCol, [-L.halfW + 0.05, 1.1, 0]);
  {
    // the lower rail is split around the gap
    const z0 = -12;
    const z1 = 12;
    const ga = GAP.z - GAP.hw;
    const gb = GAP.z + GAP.hw;
    solid.box(0.07, 0.11, ga - z0, railCol, [-L.halfW + 0.05, 0.4, (z0 + ga) / 2]);
    solid.box(0.07, 0.11, z1 - gb, railCol, [-L.halfW + 0.05, 0.4, (gb + z1) / 2]);
    // inside the gap: a dark arch of shadow and a worn-bare patch of earth leading in
    solid.add(unit.sphere, 0x241f1b, [-L.halfW - 0.06, 0.02, GAP.z], [0, 0, 0], [0.28, GAP.h * 0.9, GAP.hw * 0.95]);
    solid.add(cyl(1, 1, 1, 10), 0x7a6046, [-L.halfW + 0.28, 0.005, GAP.z], [0, 0, 0], [0.32, 0.012, GAP.hw * 1.1]);
  }
  for (let z = -12; z <= 12; z += 4) solid.rbox(0.24, 1.75, 0.24, 0xe7dfc6, [-L.halfW, 0.88, z], undefined, undefined, 0.02);
  use('fenceR');
  for (let z = -11.9; z <= 11.95; z += 0.36) picket(L.halfW, z, Math.PI / 2);
  for (const y of [0.4, 1.1]) solid.box(0.07, 0.11, 24, railCol, [L.halfW - 0.05, y, 0]);
  for (let z = -12; z <= 12; z += 4) solid.rbox(0.24, 1.75, 0.24, 0xe7dfc6, [L.halfW, 0.88, z], undefined, undefined, 0.02);
  use('fenceF');
  const HOLE = L.hole;
  const GATE = L.gate;
  const nearHole = (x) => Math.abs(x - HOLE.x) < 0.5;
  const inGate = (x) => x > GATE.x0 && x < GATE.x1;
  for (let x = -6.9; x <= 6.95; x += 0.36) if (!nearHole(x) && !inGate(x)) picket(x, L.zFar, 0);
  // the rails stop at the gate's posts; the middle rail's piece across the hole is the season's (Autumn's is snapped)
  const railRun = (b, y, xa, xb) => b.box(xb - xa, 0.11, 0.07, railCol, [(xa + xb) / 2, y, L.zFar - 0.05]);
  const HW = L.holeWorn;
  railRun(solid, 1.1, -7, HW.x0 - 0.12);
  railRun(solid, 1.1, HW.x1 + 0.12, GATE.x0 - 0.05);
  railRun(solid, 1.1, GATE.x1 + 0.05, 7);
  for (const x of [GATE.x0 - 0.05, GATE.x1 + 0.05]) solid.rbox(0.1, 1.66, 0.12, 0xe7dfc6, [x, 0.83, L.zFar], undefined, undefined, 0.02);
  {
    // the gate: its own pickets on a ledged-and-braced frame (the frame on the allotment side), and a thumb latch; the mesh's origin is
    // on the hinge, so turning it about y swings it open (world.gate)
    const gb = new GeoBatch();
    const w = GATE.x1 - GATE.x0;
    for (let x = -6.9; x <= 6.95; x += 0.36) {
      if (!inGate(x)) continue;
      const h = 1.48;
      gb.box(0.22, h, 0.07, fenceCol, [x - GATE.x0, h / 2 + 0.03, 0]);
      gb.add(unit.cone4, fenceCol, [x - GATE.x0, h + 0.11, 0], [0, Math.PI / 4, 0], [0.125, 0.18, 0.055]);
    }
    for (const y of [0.4, 1.1]) gb.box(w - 0.06, 0.1, 0.06, railCol, [w / 2, y, 0.07]);
    gb.box(Math.hypot(w - 0.2, 0.62), 0.08, 0.05, railCol, [w / 2, 0.75, 0.075], [0, 0, Math.atan2(0.62, w - 0.2)]);
    gb.box(0.05, 0.16, 0.05, 0x3a3f46, [w - 0.06, 1.0, -0.06]); // the thumb latch
    gb.add(unit.sphereLo, 0x3a3f46, [w - 0.06, 0.92, -0.08], [0, 0, 0], [0.03, 0.03, 0.03]);
    const gm = gb.mesh(lambert(), { cast: true, receive: true });
    gm.position.set(GATE.x0, 0, L.zFar);
    groups.fenceF.extra.push(gm);
    gateRef.mesh = gm;
  }
  // (the post that would stand at x 2 is moved east, clear of the hole: a cat going through it must not go through a post)
  for (let x = -6; x <= 6; x += 4) solid.rbox(0.24, 1.75, 0.24, 0xe7dfc6, [x === 2 ? 2.7 : x, 0.88, L.zFar], undefined, undefined, 0.02);
  // Spring: the picket with a knothole in it, and the whole lower rail
  groups.fenceF.variants.spring = new GeoBatch();
  groups.fenceF.variants.summer = new GeoBatch();
  groups.fenceF.variants.worn = new GeoBatch();
  {
    const sb = groups.fenceF.variants.spring;
    const mb = groups.fenceF.variants.summer;
    // the middle rail, whole, across the hole (Spring, Summer)
    for (const b of [sb, mb]) railRun(b, 1.1, HW.x0 - 0.12, HW.x1 + 0.12);
    const K = L.knothole;
    for (let x = -6.9; x <= 6.95; x += 0.36) if (nearHole(x)) {
      const h = 1.5 + (rng() - 0.5) * 0.06;
      sb.box(0.22, h, 0.07, fenceCol, [x, h / 2, L.zFar]);
      sb.add(unit.cone4, fenceCol, [x, h + 0.08, L.zFar], [0, Math.PI / 4, 0], [0.125, 0.18, 0.055]);
    }
    sb.add(cyl(1, 1, 1, 14), 0x7c5a3a, [K.x, K.y, L.zFar - 0.045], [Math.PI / 2, 0, 0], [0.15, 0.02, 0.15]);
    sb.add(cyl(1, 1, 1, 14), 0x16120f, [K.x, K.y, L.zFar - 0.056], [Math.PI / 2, 0, 0], [0.105, 0.02, 0.105]);
    railRun(sb, 0.4, -7, GATE.x0 - 0.05);
    railRun(sb, 0.4, GATE.x1 + 0.05, 7);
    // Summer: the same three pickets, but they start above a cat-sized arch; the lower rail stops either side of it
    const hh = 1.5 - HOLE.h;
    for (let x = -6.9; x <= 6.95; x += 0.36) if (nearHole(x)) {
      mb.box(0.22, hh, 0.07, fenceCol, [x, HOLE.h + hh / 2, L.zFar]);
      mb.add(unit.cone4, fenceCol, [x, 1.58, L.zFar], [0, Math.PI / 4, 0], [0.125, 0.18, 0.055]);
    }
    const ra = HOLE.x - 0.62;
    const rb = HOLE.x + 0.62;
    mb.box(ra + 7, 0.11, 0.07, railCol, [(ra - 7) / 2, 0.4, L.zFar - 0.05]);
    railRun(mb, 0.4, rb, GATE.x0 - 0.05);
    railRun(mb, 0.4, GATE.x1 + 0.05, 7);
    // worn-bare earth leading in and out
    mb.add(cyl(1, 1, 1, 12), 0x8a6e4e, [HOLE.x, 0.004, L.zFar - 0.5], [0, 0, 0], [0.55, 0.012, 0.8]);
    mb.add(cyl(1, 1, 1, 12), 0x8a6e4e, [HOLE.x, 0.004, L.zFar + 0.5], [0, 0, 0], [0.55, 0.012, 0.8]);

    // Autumn, Winter: the hole worn bigger. The three boards over it have broken off higher up, raggedly (pale where the wood is fresh,
    // a splinter or two hanging), and someone has nailed a batten across their tops to hold them; the middle rail has snapped, its two
    // ends splintered; the broken-off board leans against the allotment side of the fence, to the left of the hole.
    const wb = groups.fenceF.variants.worn;
    const raw = 0xd8c398; // (fresh wood, where it has broken)
    const splinter = (x, y, z, s, lean) => wb.add(unit.cone4, raw, [x, y, z], [Math.PI, Math.PI / 4, lean], [0.035 * s, 0.1 * s, 0.022 * s]);
    const bottoms = { 0: HW.h + 0.05, 1: HW.h + 0.01, 2: HW.h + 0.08 }; // (each board's broken end, a little ragged: none lower than HW.h)
    const tops = [1.49, 1.52, 1.5]; // (fixed: drawing on the garden's random stream here would move everything drawn after it, the stepping stones)
    let i = 0;
    for (let x = -6.9; x <= 6.95; x += 0.36) if (nearHole(x)) {
      const top = tops[i];
      const yb = bottoms[i++];
      wb.box(0.22, top - yb, 0.07, fenceCol, [x, (top + yb) / 2, L.zFar]);
      wb.add(unit.cone4, fenceCol, [x, top + 0.08, L.zFar], [0, Math.PI / 4, 0], [0.125, 0.18, 0.055]);
      // the broken end: a pale strip of torn wood, and two splinters hanging from it
      wb.box(0.2, 0.025, 0.06, raw, [x, yb + 0.004, L.zFar]);
      splinter(x - 0.06, yb - 0.035, L.zFar, 1, 0.12);
      splinter(x + 0.05, yb - 0.025, L.zFar, 0.7, -0.15);
    }
    // the batten holding the tops (on the garden side, across the whole boards either side)
    wb.box(HW.x1 - HW.x0 + 0.42, 0.09, 0.05, railCol, [(HW.x0 + HW.x1) / 2, 1.42, L.zFar - 0.06]);
    for (const x of [HW.x0 - 0.12, HW.x1 + 0.12]) wb.add(unit.sphereLo, 0x5a5650, [x, 1.42, L.zFar - 0.088], [0, 0, 0], [0.012, 0.012, 0.008]); // (its nails)
    // the middle rail, snapped: a stub each side, ending at the opening's edge, splintered
    railRun(wb, 1.1, HW.x0 - 0.12, HW.x0 + 0.01);
    railRun(wb, 1.1, HW.x1 - 0.01, HW.x1 + 0.12);
    for (const [x, s] of [[HW.x0 + 0.01, 1], [HW.x1 - 0.01, -1]]) {
      wb.box(0.02, 0.1, 0.065, raw, [x, 1.1, L.zFar - 0.05]);
      wb.add(unit.cone4, raw, [x + s * 0.04, 1.08, L.zFar - 0.05], [0, 0, -s * Math.PI / 2], [0.03, 0.08, 0.025]);
    }
    // the lower rail stops either side, as in Summer
    wb.box(HOLE.x - 0.62 + 7, 0.11, 0.07, railCol, [(HOLE.x - 0.62 - 7) / 2, 0.4, L.zFar - 0.05]);
    railRun(wb, 0.4, HOLE.x + 0.62, GATE.x0 - 0.05);
    // the broken-off board, leaning on the allotment side of the fence (its top against the boards, its foot out on the earth)
    {
      const P = HW.plank;
      const len = 0.82;
      const tilt = 0.16; // (rad, off upright, its foot away from the fence)
      wb.box(0.22, len, 0.05, fenceCol, [P.x, Math.cos(tilt) * len / 2 + 0.01, L.zFar + 0.065 + Math.sin(tilt) * len / 2], [-tilt, 0, 0.04]);
      // its broken top: pale, ragged
      wb.box(0.2, 0.025, 0.055, raw, [P.x - 0.012, Math.cos(tilt) * len + 0.01, L.zFar + 0.065 + 0.004], [-tilt, 0, 0.04]);
      // and a couple of bits of it in the grass by the hole
      wb.box(0.09, 0.012, 0.025, raw, [HW.x0 + 0.1, 0.006, L.zFar + 0.42], [0, 0.6, 0]);
      wb.box(0.06, 0.012, 0.02, raw, [HW.x1 + 0.05, 0.006, L.zFar - 0.38], [0, -0.9, 0]);
    }
    // worn-bare earth leading in and out (wider: two cats' worth of coming and going). Autumn only: in Winter it is under the snow
    const eb = (groups.fenceF.variants.wornEarth = new GeoBatch());
    eb.add(cyl(1, 1, 1, 24), 0x8a6e4e, [HOLE.x - 0.06, 0.004, L.zFar - 0.45], [0, 0, 0], [0.62, 0.012, 0.75]);
    eb.add(cyl(1, 1, 1, 24), 0x8a6e4e, [HOLE.x - 0.06, 0.004, L.zFar + 0.45], [0, 0, 0], [0.62, 0.012, 0.75]);
  }
  use('rest');

  // ---------- stepping stones (small, irregular, sunk into the grass) ----------
  const stones = [];
  const stoneProfile = [[0,-.45],[.93,-.45],[1,-.17],[.98,.14],[.9,.38],[.76,.46],[0,.46]]
    .map(([r,y])=>new THREE.Vector2(r,y));
  const flag = (sides) => new THREE.LatheGeometry(stoneProfile, sides);
  const pebble = (x, z, r, col) => {
    stones.push({ x, z });
    const sx = r * (0.8 + rng() * 0.45);
    const sz = r * (0.8 + rng() * 0.45);
    const sides = 8 + Math.floor(rng() * 2);
    solid.addFn(flag(sides), (u,y,v,c)=>c.setHex(col).multiplyScalar(.86+.27*y),
      [x,-.009,z],[0,rng()*3,0],[sx,.1,sz]);
  };
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const z = -9.7 + t * 6.4 + (rng() - 0.5) * 0.3;
    const x = 0.3 + Math.sin(t * 2.6) * 0.9 + (rng() - 0.5) * 0.4;
    pebble(x, z, 0.27 + rng() * 0.1, pick([0xd4d0c4, 0xc8c3b6, 0xdcd8cb, 0xcfcabd]));
  }
  {
    // the third stone from the house is the good one: a little bigger and warmer
    const S3 = stones[2];
    L.stone3.x = S3.x;
    L.stone3.z = S3.z;
    solid.add(flag(10), 0xe0d6c0, [S3.x, 0.03, S3.z], [0, 0.4, 0], [0.4, 0.06, 0.4]);
  }
  for (let i = 0; i < 5; i++) {
    const t = i / 4;
    pebble(-0.5 - t * 0.9 + (rng() - 0.5) * 0.3, 6.8 + t * 2.6 + (rng() - 0.5) * 0.25, 0.3, pick([0xd4d0c4, 0xdcd8cb]));
  }

  // ---------- water butt + trough ----------
  const T = L.trough;
  use('butt');
  solid.add(cyl(0.7, 0.72, 2.3, 10), 0x4f86c6, [L.butt.x, 1.15, L.butt.z]);
  for (const y of [0.45, 1.15, 1.85]) solid.add(cyl(0.74, 0.74, 0.09, 10), 0x3a6aa6, [L.butt.x, y, L.butt.z]);
  solid.add(cyl(0.76, 0.76, 0.12, 10), 0x2f3d57, [L.butt.x, 2.36, L.butt.z]);
  solid.add(cyl(0.3, 0.3, 0.006, 12), 0x3a4a68, [L.butt.x, 2.426, L.butt.z]); // flush lid plate (a cat sits here)
  // the down-pipe stub on the garden side: somebody can meow into it
  solid.add(cyl(0.06, 0.06, 0.62, 8), 0x7d8794, [L.butt.x, 0.6, L.butt.z + 0.86], [Math.PI / 2, 0, 0]);
  solid.add(cyl(0.085, 0.085, 0.07, 8), 0x5f6874, [L.butt.x, 0.6, L.butt.z + 1.16], [Math.PI / 2, 0, 0]);
  solid.add(cyl(0.04, 0.04, 0.075, 8), 0x14181f, [L.butt.x, 0.6, L.butt.z + 1.17], [Math.PI / 2, 0, 0]);
  use('trough');
  const stone = 0xb8b3a6;
  solid.box(T.hw * 2 + 0.1, 0.1, T.hd * 2 + 0.1, 0x9d988b, [T.x, 0.05, T.z]);
  solid.box(0.14, T.rim, T.hd * 2 + 0.1, stone, [T.x - T.hw, T.rim / 2, T.z]);
  solid.box(0.14, T.rim, T.hd * 2 + 0.1, stone, [T.x + T.hw, T.rim / 2, T.z]);
  solid.box(T.hw * 2, T.rim, 0.14, stone, [T.x, T.rim / 2, T.z - T.hd]);
  solid.box(T.hw * 2, T.rim, 0.14, stone, [T.x, T.rim / 2, T.z + T.hd]);
  solid.box(0.3, 0.05, T.hd * 2 + 0.2, 0xcdc8bb, [T.x - T.hw, T.rim + 0.02, T.z]);
  solid.box(0.3, 0.05, T.hd * 2 + 0.2, 0xcdc8bb, [T.x + T.hw, T.rim + 0.02, T.z]);
  solid.box(T.hw * 2, 0.05, 0.3, 0xcdc8bb, [T.x, T.rim + 0.02, T.z - T.hd]);
  solid.box(T.hw * 2, 0.05, 0.3, 0xcdc8bb, [T.x, T.rim + 0.02, T.z + T.hd]);

  // ---------- bench ----------
  const B = L.bench;
  use('bench');
  solid.box(0.6, 0.09, 1.9, 0xb9875a, [B.x, 0.52, B.z]);
  solid.box(0.09, 0.62, 1.9, 0xa97848, [B.x - 0.27, 0.9, B.z], [0.12, 0, 0]);
  for (const dz of [-0.8, 0.8]) for (const dx of [-0.22, 0.22]) solid.box(0.08, 0.5, 0.08, 0x6d5239, [B.x + dx, 0.25, B.z + dz]);

  use('springDeco');
  // a little flowerbed beside the bench (the trowel falls into it)
  {
    const FB = L.benchBed;
    solid.box(FB.hw * 2, 0.07, FB.hd * 2, 0x6d4f38, [FB.x, 0.035, FB.z]);
    solid.box(0.07, 0.11, FB.hd * 2 + 0.07, 0xbba88c, [FB.x - FB.hw - 0.02, 0.055, FB.z]);
    solid.box(0.07, 0.11, FB.hd * 2 + 0.07, 0xbba88c, [FB.x + FB.hw + 0.02, 0.055, FB.z]);
    solid.box(FB.hw * 2 + 0.14, 0.11, 0.07, 0xbba88c, [FB.x, 0.055, FB.z - FB.hd - 0.02]);
    solid.box(FB.hw * 2 + 0.14, 0.11, 0.07, 0xbba88c, [FB.x, 0.055, FB.z + FB.hd + 0.02]);
    for (const [dx, dz, c] of [[-0.12, -0.5, 0xff8fb0], [0.1, -0.15, 0xffe27a], [-0.08, 0.2, 0xc9a7ff], [0.12, 0.52, 0xff8fb0]]) {
      solid.add(cyl(0.012, 0.016, 0.22, 4), 0x56934a, [FB.x + dx, 0.17, FB.z + dz]);
      solid.add(unit.sphereLo, c, [FB.x + dx, 0.3, FB.z + dz], [0, 0, 0], [0.075, 0.065, 0.075]);
      solid.add(unit.sphereLo, 0x6db04e, [FB.x + dx, 0.12, FB.z + dz], [0, 0, 0], [0.11, 0.05, 0.11]);
    }
  }
  use('rest');
  // the outside tap the hose is fixed to, and the hose connector
  {
    const Tp = L.tap;
    solid.add(cyl(0.05, 0.05, 0.16, 8), 0xb8a05a, [Tp.x, 0.5, Tp.z + 0.1], [Math.PI / 2, 0, 0]);
    solid.add(cyl(0.07, 0.07, 0.05, 8), 0x8a7a40, [Tp.x, 0.5, Tp.z + 0.02], [Math.PI / 2, 0, 0]);
    solid.add(cyl(0.025, 0.025, 0.22, 6), 0xb8a05a, [Tp.x, 0.62, Tp.z + 0.1], [0, 0, 0]);
    solid.box(0.16, 0.04, 0.04, 0xd96a4a, [Tp.x, 0.74, Tp.z + 0.1]);
    solid.add(cyl(0.06, 0.06, 0.1, 8), 0x3e8fc9, [Tp.x, 0.4, Tp.z + 0.2]);
  }
  // the shed step
  {
    const St = L.shedStep;
    solid.rbox(St.hw * 2, St.h, St.hd * 2, 0xb99a6c, [St.x, St.h / 2, St.z], undefined, undefined, 0.025);
    for (const dz of [-0.28, 0, 0.28]) solid.box(St.hw * 2 - 0.02, 0.012, 0.02, 0x8f7248, [St.x, St.h + 0.002, St.z + dz]);
  }
  // ---------- shed ----------
  use('shed');
  const S = L.shed;
  const shedCol = 0x4fa598;
  const wallTop = 2.3;
  const alpha = 0.42;
  const ridgeY = wallTop + S.hw * Math.tan(alpha);
  solid.box(S.hw * 2, wallTop, S.hd * 2, shedCol, [S.x, wallTop / 2, S.z]);
  for (let i = -3; i <= 3; i++) solid.box(0.04, wallTop, S.hd * 2 + 0.04, 0x43918a, [S.x + i * 0.4, wallTop / 2, S.z]);
  solid.box(S.hw * 2 + 0.1, 0.12, S.hd * 2 + 0.1, 0x3e8a7e, [S.x, 0.06, S.z]); // base board
  // gable ends (triangles) so the roof sits on a closed box
  const tri = (zz, flip) => {
    const g = new THREE.BufferGeometry();
    const v = [-S.hw, wallTop, 0, S.hw, wallTop, 0, 0, ridgeY, 0];
    if (flip) [v[0], v[3]] = [v[3], v[0]];
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    solid.add(g, shedCol, [S.x, 0, zz]);
  };
  tri(S.z + S.hd + 0.001, false);
  tri(S.z - S.hd - 0.001, true);
  // pitched roof: two slabs with an overhang, a ridge cap and fascia boards
  const over = 0.38;
  const reach = S.hw + over;
  const slabLen = reach / Math.cos(alpha);
  for (const s2 of [-1, 1]) {
    solid.box(slabLen, 0.12, S.hd * 2 + 0.5, 0x6a5a56, [S.x + (s2 * reach) / 2, ridgeY - (reach / 2) * Math.tan(alpha) + 0.03, S.z], [0, 0, -s2 * alpha]);
    solid.box(slabLen, 0.08, S.hd * 2 + 0.56, 0x7b6a64, [S.x + (s2 * reach) / 2, ridgeY - (reach / 2) * Math.tan(alpha) + 0.1, S.z], [0, 0, -s2 * alpha]);
  }
  solid.box(0.24, 0.1, S.hd * 2 + 0.58, 0x514441, [S.x, ridgeY + 0.1, S.z]);
  // door (with a latch) and a small window on the garden-facing (+x) side
  const dx0 = S.x + S.hw;
  solid.box(0.06, 1.82, 1.14, 0xd9efe8, [dx0 + 0.015, 0.95, S.z - 0.1]); // frame
  solid.box(0.1, 1.7, 1.0, 0x2f7469, [dx0 + 0.04, 0.9, S.z - 0.1]);
  for (const zz of [-0.28, -0.1, 0.08]) solid.box(0.03, 1.62, 0.03, 0x27635a, [dx0 + 0.1, 0.9, S.z + zz]);
  solid.box(0.04, 0.06, 0.92, 0x27635a, [dx0 + 0.1, 0.45, S.z - 0.1]);
  solid.box(0.04, 0.06, 0.92, 0x27635a, [dx0 + 0.1, 1.45, S.z - 0.1]);
  // latch: hasp plate on the door, a wooden bar, and a catch on the frame
  solid.box(0.04, 0.2, 0.12, 0x2f343c, [dx0 + 0.12, 1.0, S.z + 0.28]);
  solid.box(0.05, 0.07, 0.42, 0x8a6a46, [dx0 + 0.15, 1.02, S.z + 0.12]);
  solid.add(unit.sphereLo, 0x2f343c, [dx0 + 0.15, 1.02, S.z + 0.3], [0, 0, 0], [0.05, 0.05, 0.05]);
  solid.box(0.06, 0.16, 0.1, 0x2f343c, [dx0 + 0.07, 1.0, S.z + 0.48]);
  solid.box(0.07, 0.04, 0.18, 0x2f343c, [dx0 + 0.04, 1.0, S.z + 0.42]);
  solid.add(unit.sphereLo, 0xe6c15a, [dx0 + 0.16, 1.0, S.z - 0.5], [0, 0, 0], [0.05, 0.05, 0.05]); // door pull
  // window
  solid.box(0.1, 0.84, 0.84, 0xf3efe3, [dx0 + 0.03, 1.55, S.z + 0.98]);
  solid.box(0.1, 0.68, 0.68, 0xbfe0ec, [dx0 + 0.07, 1.55, S.z + 0.98]);
  solid.box(0.06, 0.05, 0.7, 0xf3efe3, [dx0 + 0.1, 1.55, S.z + 0.98]);
  solid.box(0.06, 0.7, 0.05, 0xf3efe3, [dx0 + 0.1, 1.55, S.z + 0.98]);
  solid.box(0.18, 0.06, 0.96, 0xe3dcc8, [dx0 + 0.1, 1.1, S.z + 0.98]); // sill
  // flowerpot + watering can by the shed
  use('rest');
  solid.add(cyl(0.22, 0.16, 0.34, 7), 0xc9714a, [S.x - S.hw + 0.3, 0.17, S.z - S.hd - 0.4]);
  solid.add(cyl(0.2, 0.2, 0.34, 7), 0x5aa0c8, [S.x + S.hw + 0.6, 0.17, S.z + 1.2]);

  // ---------- sunbeam flagstone ----------
  const F = L.flagstone;
  solid.rbox(2.2, 0.07, 2.2, 0xe6dfcc, [F.x, 0.035, F.z], undefined, undefined, 0.03);
  solid.rbox(2.0, 0.02, 2.0, 0xf0e9d6, [F.x, 0.08, F.z], undefined, undefined, 0.008);
  for (const [dx, dz] of [[-1.5, 0.6], [1.5, -0.4], [0.3, -1.6]]) {
    flat(0.5, 0.06, 0xd8d2c0, F.x + dx, 0.03, F.z + dz, 7, dx);
  }

  // ---------- pear tree ----------
  use('tree');
  const P = L.tree;
  solid.add(cyl(0.2, 0.34, 2.6, 6), 0x7b5a3e, [P.x, 1.3, P.z]);
  solid.add(cyl(0.1, 0.18, 1.6, 5), 0x7b5a3e, [P.x - 0.55, 2.9, P.z + 0.1], [0, 0, 0.6]);
  solid.add(cyl(0.1, 0.18, 1.6, 5), 0x7b5a3e, [P.x + 0.55, 3.0, P.z - 0.1], [0, 0, -0.6]);
  solid.add(cyl(0.08, 0.14, 1.4, 5), 0x7b5a3e, [P.x, 3.1, P.z + 0.5], [0.6, 0, 0]);
  const blossom = [0xffdbe8, 0xffc6dc, 0xfff2f6, 0xffb9d2, 0xffd0e0];
  const blobs = L.crown;
  const crownB = new GeoBatch(); // the crown is its own mesh so the seasons can change it (blossom, leaf, bare)
  for (const [bx, by, bz, br] of blobs) {
    crownB.add(unit.sphere, pick(blossom), [P.x + bx, by, P.z + bz], [rng(), rng(), rng()], [br, br * 0.85, br]);
  }
  for (let i = 0; i < 6; i++) {
    const a = rng() * 6.28;
    crownB.add(unit.sphereLo, 0x9ccc65, [P.x + Math.cos(a) * 1.5, 3.2 + rng(), P.z + Math.sin(a) * 1.4], [rng(), rng(), 0], [0.3, 0.25, 0.3]);
  }

  use('rest');
  // ---------- daffodil bed ----------
  const Bd = L.bed;
  solid.box(Bd.x1 - Bd.x0 + 0.1, 0.14, Bd.z1 - Bd.z0, 0x6d4f38, [(Bd.x0 + Bd.x1) / 2, 0.07, (Bd.z0 + Bd.z1) / 2]);
  // the stone edging along the lawn side of the bed: tall in Spring, a low kerb in Summer (the flowers are the show, and a cat
  // beside the bed is not half hidden behind it)
  groups.rest.variants.spring = new GeoBatch();
  groups.rest.variants.summer = new GeoBatch();
  groups.rest.variants.spring.box(0.1, 0.2, Bd.z1 - Bd.z0 + 0.1, 0xbba88c, [Bd.x1 + 0.05, 0.1, (Bd.z0 + Bd.z1) / 2]);
  groups.rest.variants.summer.box(0.1, 0.1, Bd.z1 - Bd.z0 + 0.1, 0xbba88c, [Bd.x1 + 0.05, 0.05, (Bd.z0 + Bd.z1) / 2]);
  const dB = new GeoBatch(); // daffodils get their own mesh: it can flatten and nod under a shader
  const daffodils = [];
  const clumps = 15;
  for (let c = 0; c < clumps; c++) {
    const cz = Bd.z0 + 0.45 + ((Bd.z1 - Bd.z0 - 0.9) * (c + 0.5 * rng())) / clumps;
    const cx = Bd.x0 + 0.3 + rng() * (Bd.x1 - Bd.x0 - 0.6);
    daffodils.push({ x: cx, z: cz });
    const n = 5 + Math.floor(rng() * 4);
    for (let i = 0; i < n; i++) {
      const a = rng() * 6.28;
      const rr = rng() * 0.22;
      const x = cx + Math.cos(a) * rr;
      const z = cz + Math.sin(a) * rr;
      const h = 0.42 + rng() * 0.26;
      const yaw = (rng() - 0.5) * 0.9;
      dB.add(cyl(0.012, 0.016, h, 4), 0x56934a, [x, 0.14 + h / 2, z]);
      // bloom faces the garden (+x): pale petal star behind a deep-yellow trumpet
      const hx = x + 0.03;
      const hy = 0.14 + h;
      dB.add(cyl(0.17, 0.11, 0.025, 6), 0xfff1a0, [hx, hy, z], [0, yaw, -1.35]);
      dB.add(cyl(0.085, 0.05, 0.17, 6), 0xffbf14, [hx + 0.09, hy - 0.01, z], [0, yaw, -1.35]);
      dB.add(cyl(0.09, 0.09, 0.02, 6), 0xf59a0e, [hx + 0.175, hy - 0.025, z], [0, yaw, -1.35]);
    }
    for (let i = 0; i < 4; i++) {
      const a = rng() * 6.28;
      dB.add(cone(0.045, 0.5 + rng() * 0.2), 0x4f8a3c, [cx + Math.cos(a) * 0.12, 0.38, cz + Math.sin(a) * 0.12], [Math.sin(a) * 0.35, a, Math.cos(a) * 0.35]);
    }
  }
  function cone(r, h) {
    return new THREE.ConeGeometry(r, h, 4);
  }

  // ---------- decor (no shadows): tufts, petals, clouds ----------
  const greens = [0x78b655, 0x6aa64c, 0x8cc766, 0x5f9a48, 0x9fcf6a, 0xb4c95a];
  const bad = (x, z) => {
    for (const c of obstacles.circles) if (Math.hypot(x - c.x, z - c.z) < c.r + 0.2) return true;
    for (const b of obstacles.boxes) if (Math.abs(x - b.x) < b.hw + 0.2 && Math.abs(z - b.z) < b.hd + 0.2) return true;
    if (x > Bd.x0 - 0.3 && x < Bd.x1 + 0.3 && z > Bd.z0 - 0.3 && z < Bd.z1 + 0.3) return true;
    if (Math.abs(x) < 1.8 && z < -10.4) return true;
    // (Summer's cardboard box, in the day by the house wall and in the evening by the door: no grass up through its floor)
    if (L.summer) for (const p of [L.summer.dayBox, L.summer.box]) if (Math.abs(x - p.x) < L.summer.box.w / 2 + 0.3 && Math.abs(z - p.z) < L.summer.box.d / 2 + 0.45) return true;
    return false;
  };
  const bladeGeo = (() => {
    const g = new THREE.ConeGeometry(0.035, 0.2, 6, 1, true); // open at the base: it is never seen
    const n = g.getAttribute('normal');
    for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0); // shade like the lawn so tufts melt into it
    return g;
  })();
  const tuftCols = [0x93d166, 0x8acb5e, 0x9ed76c, 0x84c45a, 0xa9db74];
  const calm = (x, z) => {
    const spots = [L.bath, L.flagstone, { x: L.troughMark.x + 0.6, z: L.troughMark.z }, { x: 0, z: -10.6 }, L.sunMark, L.lawnMark];
    for (const sp of spots) if (Math.hypot(x - sp.x, z - sp.z) < 2.3) return true;
    return false;
  };
  const tuft = (x, z, scale) => {
    if (calm(x, z) && rng() < 0.85) return;
    const col = pick(tuftCols);
    const n = 4 + Math.floor(rng() * 3);
    for (let k = 0; k < n; k++) {
      const a = (k / n) * 6.28 + rng();
      decor.add(bladeGeo, col, [x + Math.cos(a) * 0.04 * scale, 0.055 * scale, z + Math.sin(a) * 0.04 * scale], [Math.sin(a) * 0.5, a, Math.cos(a) * 0.5], [1.25 * scale, (0.55 + rng() * 0.5) * scale, 0.7 * scale]);
    }
  };
  for (let i = 0; i < 60; i++) {
    const cx = (rng() - 0.5) * 13.2;
    const cz = -10.4 + rng() * 22;
    if (bad(cx, cz)) continue;
    for (let k = 0; k < 3; k++) tuft(cx + (rng() - 0.5) * 0.5, cz + (rng() - 0.5) * 0.5, 0.8 + rng() * 0.5);
  }
  for (let i = 0; i < 90; i++) {
    const x = (rng() - 0.5) * 13.4;
    const z = -10.4 + rng() * 22;
    if (!bad(x, z)) tuft(x, z, 0.7 + rng() * 0.6);
  }
  // a few daisies
  for (let i = 0; i < 46; i++) {
    const x = (rng() - 0.5) * 13;
    const z = -10 + rng() * 21;
    if (bad(x, z)) continue;
    decor.add(cyl(0.006, 0.006, 0.14, 3), 0x5fa04a, [x, 0.07, z]);
    decor.add(cyl(0.065, 0.05, 0.015, 6), 0xffffff, [x, 0.15, z], [(rng() - 0.5) * 0.4, rng() * 3, (rng() - 0.5) * 0.4]);
    decor.add(unit.sphereLo, 0xffd23a, [x, 0.16, z], [0, 0, 0], [0.025, 0.02, 0.025]);
  }
  for (let i = 0; i < 12; i++) {
    const x = pick([-1, 1]) * (6.2 + rng() * 0.5);
    const z = -10 + rng() * 21;
    const col = pick([0xfff8c8, 0xffffff, 0xffc0d0]);
    decor.add(unit.sphere, 0x6db04e, [x, 0.22, z], [0, 0, 0], [0.3, 0.22, 0.3]);
    for (let k = 0; k < 4; k++) decor.add(unit.sphereLo, col, [x + (rng() - 0.5) * 0.3, 0.3 + rng() * 0.1, z + (rng() - 0.5) * 0.3], [0, 0, 0], [0.07, 0.07, 0.07]);
  }
  for (let i = 0; i < 70; i++) {
    const a = rng() * 6.28;
    const rr = rng() < 0.6 ? rng() * 3.2 : rng() * 12;
    const x = i < 40 ? P.x + Math.cos(a) * rr * 0.8 : (rng() - 0.5) * 13;
    const z = i < 40 ? P.z + Math.sin(a) * rr * 0.8 : -9 + rng() * 20;
    if (!bad(x, z) || i < 40) {
      decor.add(unit.sphereLo, pick([0xffd3df, 0xffffff, 0xf7bcd0]), [x, 0.025, z], [0, rng() * 3, 0], [0.075, 0.012, 0.05]);
    }
  }
  const hedgeGeo = new THREE.IcosahedronGeometry(1, 2);
  const hedgeLo = new THREE.IcosahedronGeometry(1, 1);
  const cloudGeo = new THREE.IcosahedronGeometry(1, 2);
  const hedge = (x, z, r) => decor.add(Math.abs(x) > 12 || z > 18 ? hedgeLo : hedgeGeo, pick([0x6aa84f, 0x5f9d48, 0x78b657, 0x6fae52]), [x, r * 0.7, z], [rng() * 3, rng() * 3, 0], [r * 1.25, r * 0.85, r * 1.1]);
  for (let z = -13; z <= 20; z += 1.7) {
    hedge(-8.6 - rng() * 0.8, z, 1 + rng() * 0.5);
    hedge(8.6 + rng() * 0.8, z, 1 + rng() * 0.5);
  }
  for (let x = -9; x <= 9; x += 1.7) hedge(x, 14.2 + rng() * 0.8, 1.1 + rng() * 0.5);
  for (let x = -16; x <= 16; x += 3.4) hedge(x, 19 + rng() * 2, 1.8 + rng() * 0.8);
  for (let z = -16; z <= 20; z += 3.4) {
    hedge(-14 - rng() * 2, z, 1.8 + rng() * 0.8);
    hedge(14 + rng() * 2, z, 1.8 + rng() * 0.8);
  }
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * 6.28 + 0.3;
    const cx = Math.cos(a) * (38 + rng() * 14);
    const cz = Math.sin(a) * (38 + rng() * 14);
    const cy = 20 + rng() * 8;
    for (let k = 0; k < 4; k++) {
      decor.add(cloudGeo, 0xffffff, [cx + (k - 1.5) * 2.4, cy + (k % 2) * 0.8, cz + rng()], [0, 0, 0], [2.3 + rng(), 1.3, 1.8]);
    }
  }

  const occluders = [];
  const solidMeshes = [];
  const variantMeshes = {}; // 'spring' | 'summer' pieces that swap with the season (the far fence's knothole / hole)
  const BOXES = {
    house: [[-10.3, -0.1, -15.2, 10.3, 5.0, -11.9]],
    shed: [[-6.2, 0, 9.0, -2.9, 3.4, 12.0]],
    tree: [[2.9, 2.3, 4.5, 8.3, 5.9, 9.9], [5.2, 0, 6.8, 6.0, 2.6, 7.6]],
    butt: [[4.7, 0, -7.55, 6.3, 2.7, -6.05]],
    trough: [[3.3, 0, -7.9, 4.7, 0.5, -5.7]],
    fenceL: [[-7.15, 0, -12, -6.8, 1.85, 12.05]],
    fenceR: [[6.8, 0, -12, 7.15, 1.85, 12.05]],
    fenceF: [[-7.1, 0, 11.8, 7.1, 1.85, 12.15]],
    bench: [[-6.4, 0, -9.05, -5.5, 1.3, -6.95]],
  };
  for (const gr of Object.values(groups)) {
    const mat = lambert();
    const mesh = gr.batch.mesh(mat, { cast: true, receive: true });
    mesh.name = gr.id;
    scene.add(mesh);
    solidMeshes.push(mesh);
    for (const m of gr.extra) {
      m.name = gr.id;
      scene.add(m);
      solidMeshes.push(m);
    }
    gr.mesh = mesh;
    for (const [vn, vb] of Object.entries(gr.variants || {})) {
      const vm = vb.mesh(mat, { cast: true, receive: true });
      vm.name = gr.id;
      scene.add(vm);
      solidMeshes.push(vm);
      (variantMeshes[vn] ||= []).push(vm);
    }
    if (BOXES[gr.id]) {
      const mats = [mat, ...gr.extra.map((m) => m.material)];
      if (gr.flapMat) mats.push(gr.flapMat);
      occluders.push({
        id: gr.id,
        boxes: BOXES[gr.id].map((b) => new THREE.Box3(new THREE.Vector3(b[0], b[1], b[2]), new THREE.Vector3(b[3], b[4], b[5]))),
        materials: [...new Set(mats)],
        fade: 1,
        target: 1,
        soft: gr.id === 'tree', // a blossom canopy: the camera may sit inside it (it fades), unlike a wall
      });
    }
  }
  const crownMat = lambert();
  const crownMesh = crownB.mesh(crownMat, { cast: true, receive: true });
  crownMesh.name = 'tree';
  scene.add(crownMesh);
  occluders.find((o) => o.id === 'tree').materials.push(crownMat);
  const solidMesh = groups.rest.mesh;
  // daffodils: one mesh whose vertices can be pressed flat around a point and made to nod (uniforms)
  const daff = {
    flat: { value: new THREE.Vector4(0, 0, 1, 0) }, // x, z, radius, amount
    flat2: { value: new THREE.Vector4(0, 0, 1, 0) },
    nod: { value: new THREE.Vector4(0, 0, 1, 0) }, // x, z, radius, phase*amount
  };
  const daffMat = lambert();
  daffMat.onBeforeCompile = (sh) => {
    sh.uniforms.uFlat = daff.flat;
    sh.uniforms.uFlat2 = daff.flat2;
    sh.uniforms.uNod = daff.nod;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec4 uFlat; uniform vec4 uFlat2; uniform vec4 uNod;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        {
          float h = max(transformed.y - 0.12, 0.0);
          vec2 p = transformed.xz;
          float w1 = uFlat.w * (1.0 - smoothstep(uFlat.z * 0.55, uFlat.z, length(p - uFlat.xy)));
          float w2 = uFlat2.w * (1.0 - smoothstep(uFlat2.z * 0.55, uFlat2.z, length(p - uFlat2.xy)));
          float w = max(w1, w2);
          transformed.y = mix(transformed.y, 0.12 + h * 0.22, w);
          vec2 away = normalize(p - mix(uFlat.xy, uFlat2.xy, step(w1, w2)) + vec2(0.0001));
          transformed.xz += away * h * 0.45 * w;
          float wn = 1.0 - smoothstep(uNod.z * 0.5, uNod.z, length(p - uNod.xy));
          transformed.x += sin(uNod.w) * h * 0.55 * wn * step(0.0001, abs(uNod.w) + wn);
        }`
      );
  };
  const daffMesh = dB.mesh(daffMat, { cast: true, receive: true });
  daffMesh.name = 'rest';
  scene.add(daffMesh);
  const decorMat = lambert({ flatShading: false });
  const cloudMat = lambert({ flatShading: false }); // (the clouds stay white whatever tints the grass and hedges)
  const decorMeshes = [];
  const decorBandMeshes = [];
  let farDecor = null;
  for (const b of [...decorBands, decorFar, ...decorSky]) {
    if (!b.parts.length) continue;
    const m = b.mesh(decorSky.includes(b) ? cloudMat : decorMat, {});
    m.name = 'decor'; // grass tufts, daisies, clouds: soft ground detail, never counted as scenery that hides a cat
    scene.add(m);
    decorMeshes.push(m);
    if (b === decorFar) farDecor = m;
    else if (decorBands.includes(b)) decorBandMeshes.push(m);
  }
  const decorMesh = decorMeshes[0]; // (its material is shared by every decor mesh: the seasons tint it)

  // ---------- trough water, reflections, ripples ----------
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(T.hw * 2 - 0.14, T.hd * 2 - 0.14),
    new THREE.MeshBasicMaterial({ color: 0x73c2e0, transparent: true, opacity: 0.92, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
  );
  water.rotation.x = -Math.PI / 2;
  water.position.set(T.x, T.water, T.z);
  scene.add(water);

  const mkFace = (kind, size) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(size, size),
      new THREE.MeshBasicMaterial({ map: faceTexture(kind), transparent: true, opacity: 0, depthWrite: false })
    );
    m.rotation.order = 'YXZ';
    m.rotation.set(-Math.PI / 2, -Math.PI / 2, 0);
    m.position.set(T.x - 0.1, T.water + 0.01, T.z);
    m.renderOrder = 3;
    scene.add(m);
    return m;
  };
  const faces = {
    pip: mkFace('pip', 0.7),
    phoebus: mkFace('phoebus', 0.8),
  };
  faces.pip.position.z = T.z + 0.4;
  faces.phoebus.position.z = T.z - 0.42;
  faces.pip.userData.target = 0;
  faces.phoebus.userData.target = 0;

  const rippleMat = () => new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
  const ripples = [];
  for (let i = 0; i < 4; i++) {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 28), rippleMat());
    m.rotation.x = -Math.PI / 2;
    m.position.y = T.water + 0.02;
    m.renderOrder = 4;
    m.visible = false;
    scene.add(m);
    ripples.push({ mesh: m, t: 1, dur: 1 });
  }

  const trough = {
    faces,
    showFace(which, on) {
      faces[which].userData.target = on ? 0.85 : 0;
    },
    /** ring ripples at the face; also scrambles the reflection for a moment */
    ripple(x = T.x - 0.1, z = T.z + 0.4, count = 3) {
      for (let k = 0; k < count; k++) {
        const r = ripples.find((q) => q.t >= q.dur);
        if (!r) break;
        r.t = -k * 0.18;
        r.dur = 1.1;
        r.mesh.position.x = x;
        r.mesh.position.z = z;
      }
      trough.wobble = 1.2;
    },
    wobble: 0,
  };

  // ---------- sunbeam glow + shaft ----------
  const glowTex = glowTexture('rgba(255,226,150,0.6)', 'rgba(255,205,110,0.3)');
  const glow = new THREE.Mesh(
    new THREE.PlaneGeometry(3.4, 3.4),
    new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.9, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })
  );
  glow.rotation.x = -Math.PI / 2;
  glow.position.set(F.x, 0.11, F.z);
  glow.renderOrder = 2;
  scene.add(glow);
  const sunDir = new THREE.Vector3(-9, 12, -2).normalize();
  const shaftMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: { uOpacity: { value: 0.2 }, uColor: { value: new THREE.Color(1.0, 0.86, 0.55) } },
    vertexShader: `
      varying vec3 vN; varying vec3 vV; varying float vH;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        vH = position.y * 0.1 + 0.5; // 0 at the ground end .. 1 at the sky end
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform float uOpacity; uniform vec3 uColor;
      varying vec3 vN; varying vec3 vV; varying float vH;
      void main() {
        float f = abs(dot(normalize(vN), normalize(vV)));      // 1 through the middle of the volume, 0 at its silhouette
        float a = pow(f, 1.6) * uOpacity;
        a *= smoothstep(1.0, 0.25, vH) * smoothstep(0.0, 0.08, vH);   // fades toward the sky, softly at the ground
        gl_FragColor = vec4(uColor * a, a);
      }`,
  });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.05, 9, 28, 1, true), shaftMat);
  shaft.position.set(F.x, 0, F.z).addScaledVector(sunDir, 4.5);
  shaft.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), sunDir);
  shaft.renderOrder = 3;
  shaft.frustumCulled = false;
  shaft.material.userData.isShaft = true;
  scene.add(shaft);

  // dust motes drifting slowly through the shaft
  const MOTES = 34;
  const moteU = new THREE.Vector3().crossVectors(sunDir, new THREE.Vector3(0, 1, 0)).normalize();
  const moteV = new THREE.Vector3().crossVectors(sunDir, moteU).normalize();
  const moteData = [];
  for (let i = 0; i < MOTES; i++) moteData.push({ t: rng() * 8, a: (rng() - 0.5) * 1.8, b: (rng() - 0.5) * 1.8, sp: 0.05 + rng() * 0.12, ph: rng() * 6 });
  const motePos = new Float32Array(MOTES * 3);
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const moteTex = canvasTex(32, 32, (g) => {
    const gr = g.createRadialGradient(16, 16, 0, 16, 16, 15);
    gr.addColorStop(0, 'rgba(255,240,200,1)');
    gr.addColorStop(1, 'rgba(255,240,200,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 32, 32);
  });
  // The camera passes through the shaft for Biscuits. Keep foreground
  // dust fine enough that a mote can't blot out a cat's eye.
  const motes = new THREE.Points(moteGeo, new THREE.PointsMaterial({
    map: moteTex, size: 5, sizeAttenuation: false, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  // The particles stay inside this cylinder for their whole flight.
  // A fixed enclosing sphere needs no scan of the moving buffer.
  moteGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(F.x, 0, F.z).addScaledVector(sunDir, 4), 4.5);
  scene.add(motes);

  // ---------- falling petals from the pear tree ----------
  const petalGeo = new THREE.PlaneGeometry(0.12, 0.08);
  const petalMesh = new THREE.InstancedMesh(
    petalGeo,
    new THREE.MeshBasicMaterial({ color: 0xffd9e4, side: THREE.DoubleSide }),
    26
  );
  const petals = [];
  for (let i = 0; i < 26; i++) petals.push({ x: 0, y: 0, z: 0, ph: rng() * 6, sp: 0.25 + rng() * 0.3, age: rng() * 8 });
  scene.add(petalMesh);
  const dummy = new THREE.Object3D();

  // raised surfaces ramp up over 0.3 so cats step on and off rather than snapping or gliding through the riser
  const ramp = (x, z, cx, cz, hw, hd, h) => {
    const dx = Math.max(Math.abs(x - cx) - hw, 0);
    const dz = Math.max(Math.abs(z - cz) - hd, 0);
    const d = Math.hypot(dx, dz);
    const t = Math.max(0, Math.min(1, 1 - d / 0.3));
    return h * t * t * (3 - 2 * t);
  };
  const bumps = []; // dynamic height contributors registered by props (the molehill, the hose)
  const S3 = L.stone3;
  function heightAt(x, z) {
    const s = L.doorstep;
    const a = ramp(x, z, s.x, s.z, s.hw, s.hd, s.h);
    const fl = ramp(x, z, F.x, F.z, 1.1, 1.1, 0.09);
    let h = Math.max(a, fl);
    h = Math.max(h, ramp(x, z, S3.x, S3.z, 0.27, 0.27, 0.06));
    h = Math.max(h, ramp(x, z, (Bd.x0 + Bd.x1) / 2, (Bd.z0 + Bd.z1) / 2, (Bd.x1 - Bd.x0) / 2, (Bd.z1 - Bd.z0) / 2, 0.14));
    for (let i = 0; i < bumps.length; i++) h = Math.max(h, bumps[i](x, z));
    // the three round stepping stones around the flagstone (0.06 high)
    for (const [dx, dz] of [[-1.5, 0.6], [1.5, -0.4], [0.3, -1.6]]) h = Math.max(h, ramp(x, z, F.x + dx, F.z + dz, 0.42, 0.42, 0.06));
    return h;
  }

  const interests = [
    { id: 'trough', x: T.x - 1.0, z: T.z, kind: 'trough' },
    { id: 'tree', x: P.x - 0.9, z: P.z, kind: 'tree' },
    { id: 'butt', x: L.butt.x - 1.4, z: L.butt.z + 1.2, kind: 'butt' },
    { id: 'pot1', x: L.pots[0].x, z: L.pots[0].z + 0.8, kind: 'pot' },
    { id: 'bench', x: B.x + 0.9, z: B.z, kind: 'bench' },
    { id: 'shed', x: S.x + S.hw + 0.7, z: S.z - 1.0, kind: 'shed' },
    ...[-2.5, -0.5, 1.5, 3.5, 5.5].map((z, i) => ({ id: 'daff' + i, x: Bd.x1 + 0.45, z, kind: 'daffodil', lookX: Bd.x1 - 0.3 })),
  ];

  let time = 0;
  function update(dt) {
    time += dt;
    world.planting.update(time);
    const fl = world.flap;
    if (fl.free) {
      // a scripted swing: a loose, springy flap (batted by a paw)
      const n = Math.ceil(dt / 0.01);
      for (let i = 0; i < n; i++) {
        fl.v += (-70 * (fl.angle - fl.target) - 3.2 * fl.v) * (dt / n);
        fl.angle += fl.v * (dt / n);
      }
    } else fl.angle += (fl.target - fl.angle) * Math.min(1, dt * 9);
    fl.pivot.rotation.x = -fl.angle;
    // reflections
    for (const f of Object.values(faces)) {
      const m = f.material;
      m.opacity += (f.userData.target - m.opacity) * Math.min(1, dt * 6);
      f.visible = m.opacity > 0.01;
      const w = trough.wobble > 0 ? Math.sin(time * 28) * 0.08 * trough.wobble : 0;
      f.scale.set(1 + w, 1 - w, 1);
    }
    trough.wobble = Math.max(0, trough.wobble - dt * 0.9);
    for (const r of ripples) {
      if (r.t >= r.dur) {
        r.mesh.visible = false;
        continue;
      }
      r.t += dt;
      if (r.t < 0) continue;
      const u = r.t / r.dur;
      r.mesh.visible = u < 1;
      r.mesh.scale.setScalar(0.08 + u * 0.4);
      r.mesh.material.opacity = (1 - u) * 0.75;
    }
    // sunbeam shimmer
    // (beamK: how much of the sun has arrived on the flagstone, 0..1; 1 unless a scene is bringing it in)
    const bk = world.beamK ?? 1;
    shaftMat.uniforms.uOpacity.value = (0.34 + Math.sin(time * 0.9) * 0.04 + world.beamBoost) * bk;
    motes.material.opacity = 0.51 * bk;
    if (motes.visible && bk > .001) {
      for (let i = 0; i < MOTES; i++) {
        const m = moteData[i];
        m.t += m.sp * dt;
        if (m.t > 8) m.t = 0.2;
        const sa = m.a + Math.sin(time * 0.35 + m.ph) * 0.18;
        const sb = m.b + Math.cos(time * 0.3 + m.ph) * 0.18;
        motePos[i * 3] = F.x + sunDir.x * m.t + moteU.x * sa + moteV.x * sb;
        motePos[i * 3 + 1] = sunDir.y * m.t + moteU.y * sa + moteV.y * sb;
        motePos[i * 3 + 2] = F.z + sunDir.z * m.t + moteU.z * sa + moteV.z * sb;
      }
      moteGeo.attributes.position.needsUpdate = true;
    }
    glow.material.opacity = (0.62 + Math.sin(time * 1.3) * 0.05 + world.beamBoost * 1.2) * bk;
    // petals
    for (let i = 0; i < petals.length; i++) {
      const p = petals[i];
      p.age += dt * p.sp;
      if (p.age > 1 || p.age < 0) {
        p.age = 0;
        p.x = P.x + (rng() - 0.5) * 3.5;
        p.z = P.z + (rng() - 0.5) * 3.5;
        p.y0 = 3.2 + rng() * 1.4;
      }
      const y = (p.y0 ?? 3.5) * (1 - p.age) + 0.03;
      dummy.position.set(p.x + Math.sin(time * 0.8 + p.ph) * 0.5 + p.age * 1.2, y, p.z + Math.cos(time * 0.6 + p.ph) * 0.4);
      dummy.rotation.set(time * 1.5 + p.ph, p.ph, time + p.ph);
      dummy.updateMatrix();
      petalMesh.setMatrixAt(i, dummy.matrix);
    }
    petalMesh.instanceMatrix.needsUpdate = true;
  }

  const world = {
    planting: createPlanting(scene, stones),
    obstacles,
    heightAt,
    interests,
    daffodils,
    trough,
    beam: { glow, shaft },
    beamBoost: 0,
    update,
    sunDir,
    bumps,
    stones,
    daff,
    crown: { mesh: crownMesh, mat: crownMat },
    lawn,
    outer,
    decorMesh,
    cloudMat,
    gate: {
      get mesh() {
        return gateRef.mesh;
      },
      /** swing it: 0 shut .. 1 open (into the allotments, about 80 degrees) */
      set(k) {
        if (gateRef.mesh) gateRef.mesh.rotation.y = -1.4 * k;
      },
    },
    decorMeshes,
    decorBandMeshes,
    petals: { mesh: petalMesh },
    occluders,
    solidMeshes,
    variantMeshes,
    farDecor,
    groups,
    springStatics: [water, daffMesh, glow, shaft, motes, petalMesh, ...Object.values(faces), ...ripples.map((r) => r.mesh)],
    flap: { pivot: flapPivot, angle: 0, target: 0, free: false, v: 0 },
  };
  return world;
}
