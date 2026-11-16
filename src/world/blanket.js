import * as THREE from 'three';
import { texOf } from './art.js';

const PI = Math.PI;

/**
 * THE BLANKET (Winter): the softest thing in the world, most of his bed. A real piece of cloth: a small verlet sheet (NX x NZ particles,
 * stretch, shear and bend links) that hangs from wherever it is held (pins: a cat's mouth, two corners), falls under its own weight,
 * lies on the ground and drags along it (friction), and drapes over round things (spheres: the cats, a hedgehog, the rim of a bed).
 * Where it drags across snow it leaves a soft trail (instanced decals along the edge that is on the ground).
 *
 *   blanket.layFlat(x, y, z, heading, { fold })     put it down flat (or folded double) and still
 *   blanket.pin(i, fn) / unpin(i) / unpinAll()     hold particle i at fn() -> {x,y,z} every step (corners: blanket.corner(name))
 *   blanket.colliders = () => [{x,y,z,r}, ...]     round things it drapes over, asked each step
 *   blanket.ground = (x, z) => y                   the surface it lies on
 *   blanket.trailOn = true                          drag marks in the snow
 *   blanket.settle(sec)                             run the cloth on its own for a while (to start a shot already lying right)
 */
export function createBlanket(game, { w = 1.5, d = 1.2, nx = 15, nz = 13 } = {}) {
  const { scene } = game;
  const N = nx * nz;
  const P = new Float32Array(N * 3);
  const Q = new Float32Array(N * 3); // previous positions
  const inv = new Float32Array(N).fill(1);
  const onGround = new Uint8Array(N);
  const links = [];
  const id = (i, j) => j * nx + i;
  const dx = w / (nx - 1);
  const dz = d / (nz - 1);
  const add = (a, b, k) => links.push([a, b, 0, k]);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      if (i < nx - 1) add(id(i, j), id(i + 1, j), 1);
      if (j < nz - 1) add(id(i, j), id(i, j + 1), 1);
      if (i < nx - 1 && j < nz - 1) {
        add(id(i, j), id(i + 1, j + 1), 0.7);
        add(id(i + 1, j), id(i, j + 1), 0.7);
      }
      if (i < nx - 2) add(id(i, j), id(i + 2, j), 0.12);
      if (j < nz - 2) add(id(i, j), id(i, j + 2), 0.12);
    }
  }
  const rest0 = () => {
    for (const L of links) {
      const a = L[0];
      const b = L[1];
      L[2] = Math.hypot((a % nx) * dx - (b % nx) * dx, Math.floor(a / nx) * dz - Math.floor(b / nx) * dz);
    }
  };
  rest0();

  // ---- the look: a soft fleece, pale cornflower and cream checks, a blanket-stitched edge; two tones so the underside reads ----
  const tex = texOf(256, 208, (g2) => {
    g2.fillStyle = '#e9e2d2';
    g2.fillRect(0, 0, 256, 208);
    // checks
    const cw = 32;
    for (let y = 0; y < 208; y += cw) for (let x = 0; x < 256; x += cw) {
      const a = (x / cw + y / cw) % 2;
      g2.fillStyle = a ? 'rgba(122,150,196,0.42)' : 'rgba(122,150,196,0.16)';
      g2.fillRect(x, y, cw, cw);
    }
    // a soft stripe through each check line
    g2.strokeStyle = 'rgba(232,170,120,0.35)';
    g2.lineWidth = 3;
    for (let x = cw / 2; x < 256; x += cw * 2) {
      g2.beginPath();
      g2.moveTo(x, 0);
      g2.lineTo(x, 208);
      g2.stroke();
    }
    for (let y = cw / 2; y < 208; y += cw * 2) {
      g2.beginPath();
      g2.moveTo(0, y);
      g2.lineTo(256, y);
      g2.stroke();
    }
    // fluff: a little speckle so it reads as fleece, not paper
    for (let k = 0; k < 2600; k++) {
      g2.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.10)' : 'rgba(90,80,70,0.06)';
      g2.fillRect(Math.random() * 256, Math.random() * 208, 1.5, 1.5);
    }
    // the edge: a band of cream with blanket stitch
    g2.strokeStyle = '#f6efe0';
    g2.lineWidth = 12;
    g2.strokeRect(6, 6, 244, 196);
    g2.strokeStyle = 'rgba(176,108,82,0.75)';
    g2.lineWidth = 2;
    for (let x = 14; x < 244; x += 9) {
      g2.beginPath();
      g2.moveTo(x, 1);
      g2.lineTo(x, 11);
      g2.moveTo(x, 197);
      g2.lineTo(x, 207);
      g2.stroke();
    }
    for (let y = 14; y < 196; y += 9) {
      g2.beginPath();
      g2.moveTo(1, y);
      g2.lineTo(11, y);
      g2.moveTo(245, y);
      g2.lineTo(255, y);
      g2.stroke();
    }
  }, { aniso: 4 });
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(N * 3);
  const uv = new Float32Array(N * 2);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    uv[id(i, j) * 2] = i / (nx - 1);
    uv[id(i, j) * 2 + 1] = 1 - j / (nz - 1);
  }
  const idx = [];
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = id(i, j);
    const b = id(i + 1, j);
    const c = id(i, j + 1);
    const e = id(i + 1, j + 1);
    idx.push(a, c, b, b, c, e);
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const mat = new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide });
  mat.userData.wintrised = true; // (no snow is painted on it: it is the warm thing)
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.name = 'blanket';
  scene.add(mesh);

  // ---- the drag marks: a soft, long, blue smear, laid along the way it was pulled ----
  const TN = 900;
  const ttex = texOf(64, 64, (g2) => {
    g2.clearRect(0, 0, 64, 64);
    const gr = g2.createRadialGradient(32, 32, 2, 32, 32, 30);
    gr.addColorStop(0, 'rgba(112,130,176,0.55)');
    gr.addColorStop(0.6, 'rgba(126,144,186,0.28)');
    gr.addColorStop(1, 'rgba(140,156,196,0)');
    g2.fillStyle = gr;
    g2.fillRect(0, 0, 64, 64);
  }, { aniso: 2 });
  const tgeo = new THREE.PlaneGeometry(1, 1);
  tgeo.rotateX(-PI / 2);
  const tmat = new THREE.MeshBasicMaterial({ map: ttex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, opacity: 0.85 });
  const trail = new THREE.InstancedMesh(tgeo, tmat, TN);
  trail.count = 0;
  trail.frustumCulled = false;
  trail.renderOrder = 2;
  trail.visible = false;
  trail.name = 'blanketTrail';
  scene.add(trail);
  let thead = 0;
  const _m = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _p = new THREE.Vector3();
  const _s = new THREE.Vector3();
  const _up = new THREE.Vector3(0, 1, 0);
  const lastMark = new Float32Array(N * 2).fill(1e9);
  const stampTrail = (x, y, z, heading, len, wid) => {
    _p.set(x, y, z);
    _q.setFromAxisAngle(_up, heading);
    _s.set(wid, 1, len);
    _m.compose(_p, _q, _s);
    trail.setMatrixAt(thead, _m);
    thead = (thead + 1) % TN;
    if (trail.count < TN) trail.count++;
    trail.instanceMatrix.needsUpdate = true;
  };

  const B = {
    mesh,
    trail,
    nx,
    nz,
    w,
    d,
    P,
    pins: new Map(),
    colliders: null,
    ground: (x, z) => game.world.heightAt(x, z),
    groundLift: 0.012,
    trailOn: false,
    trailY: null,
    friction: 0.55,
    running: false,
    on: false,
    corner(name) {
      return { nw: id(0, 0), ne: id(nx - 1, 0), sw: id(0, nz - 1), se: id(nx - 1, nz - 1), n: id((nx - 1) >> 1, 0), s: id((nx - 1) >> 1, nz - 1), w: id(0, (nz - 1) >> 1), e: id(nx - 1, (nz - 1) >> 1) }[name];
    },
    id,
    show(on) {
      B.on = on;
      mesh.visible = on;
      if (!on) B.running = false;
    },
    showTrail(on) {
      trail.visible = on;
    },
    clearTrail() {
      trail.count = 0;
      thead = 0;
      lastMark.fill(1e9);
    },
    /** flat (or folded: `fold` 0..1 brings the far half over the near), centred at (x, y, z), its rows running along `heading` */
    layFlat(x, y, z, heading = 0, { fold = 0, scale = 1, rumple = 0 } = {}) {
      const s = Math.sin(heading);
      const c = Math.cos(heading);
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        let u = (i - (nx - 1) / 2) * dx * scale;
        let v = (j - (nz - 1) / 2) * dz * scale;
        let h = 0;
        if (fold > 0 && v > 0) {
          // the far half folded back over the near one
          const a = PI * fold;
          const vv = v;
          v = Math.cos(a) * vv;
          h = Math.sin(a) * vv * 0.12 + 0.012 * fold;
        }
        const k = id(i, j) * 3;
        // (a rumple: a soft lump or two, so that it falls in folds and not as a sheet of card)
        if (rumple) h += rumple * (Math.sin(i * 1.3 + j * 0.7) * 0.5 + Math.sin(i * 0.45 - j * 1.1 + 1.0) * 0.5);
        P[k] = x + u * c + v * s;
        P[k + 1] = y + h;
        P[k + 2] = z - u * s + v * c;
        Q[k] = P[k];
        Q[k + 1] = P[k + 1];
        Q[k + 2] = P[k + 2];
      }
      B.flush();
    },
    pin(i, fn) {
      B.pins.set(i, fn);
    },
    unpin(i) {
      B.pins.delete(i);
    },
    unpinAll() {
      B.pins.clear();
    },
    /** world position of particle i */
    at(i, out = new THREE.Vector3()) {
      return out.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
    },
    centre(out = new THREE.Vector3()) {
      let x = 0;
      let y = 0;
      let z = 0;
      for (let i = 0; i < N; i++) {
        x += P[i * 3];
        y += P[i * 3 + 1];
        z += P[i * 3 + 2];
      }
      return out.set(x / N, y / N, z / N);
    },
    /** the highest point of the cloth near (x, z) within r (a cat lying on it sits on top of it) */
    topNear(x, z, r = 0.25) {
      let best = null;
      for (let i = 0; i < N; i++) if (Math.hypot(P[i * 3] - x, P[i * 3 + 2] - z) < r) best = Math.max(best ?? -1, P[i * 3 + 1]);
      return best;
    },
    step(h) {
      const g = -9.8 * h * h;
      const damp = 0.985;
      for (let i = 0; i < N; i++) {
        const k = i * 3;
        const x = P[k];
        const y = P[k + 1];
        const z = P[k + 2];
        let vx = (x - Q[k]) * damp;
        let vy = (y - Q[k + 1]) * damp;
        let vz = (z - Q[k + 2]) * damp;
        if (onGround[i]) {
          // dragging on the ground: friction (the cloth is pulled across the snow, it does not skate)
          vx *= B.friction;
          vz *= B.friction;
        }
        Q[k] = x;
        Q[k + 1] = y;
        Q[k + 2] = z;
        P[k] = x + vx;
        P[k + 1] = y + vy + g;
        P[k + 2] = z + vz;
      }
      const cols = B.colliders ? B.colliders() : null;
      for (let it = 0; it < 7; it++) {
        for (const L of links) {
          const a = L[0] * 3;
          const b = L[1] * 3;
          const ex = P[b] - P[a];
          const ey = P[b + 1] - P[a + 1];
          const ez = P[b + 2] - P[a + 2];
          const len = Math.hypot(ex, ey, ez) || 1e-6;
          let diff = (len - L[2]) / len;
          // (cloth stretches a little and does not push back hard when bunched: it buckles instead)
          if (diff < 0) diff *= 0.35;
          diff *= L[3] * 0.5;
          P[a] += ex * diff;
          P[a + 1] += ey * diff;
          P[a + 2] += ez * diff;
          P[b] -= ex * diff;
          P[b + 1] -= ey * diff;
          P[b + 2] -= ez * diff;
        }
        for (const [i, fn] of B.pins) {
          const q = fn();
          if (!q) continue;
          P[i * 3] = q.x;
          P[i * 3 + 1] = q.y;
          P[i * 3 + 2] = q.z;
        }
        if (cols) for (const s of cols) {
          const r = s.r + 0.012;
          for (let i = 0; i < N; i++) {
            if (B.pins.has(i)) continue;
            const k = i * 3;
            const ex = P[k] - s.x;
            const ey = P[k + 1] - s.y;
            const ez = P[k + 2] - s.z;
            const d2 = ex * ex + ey * ey + ez * ez;
            if (d2 < r * r) {
              const dd = Math.sqrt(d2) || 1e-6;
              P[k] = s.x + (ex / dd) * r;
              P[k + 1] = s.y + (ey / dd) * r;
              P[k + 2] = s.z + (ez / dd) * r;
            }
          }
        }
        for (let i = 0; i < N; i++) {
          const k = i * 3;
          const gy = B.ground(P[k], P[k + 2]) + B.groundLift;
          if (P[k + 1] < gy) {
            P[k + 1] = gy;
            onGround[i] = 1;
          } else onGround[i] = P[k + 1] < gy + 0.006 ? 1 : 0;
        }
      }
    },
    /** marks in the snow where the edge on the ground has been pulled along */
    marks() {
      for (let i = 0; i < N; i++) {
        if (!onGround[i]) continue;
        const col = i % nx;
        const row = Math.floor(i / nx);
        if (col % 2 && row % 2) continue; // (enough of them for a soft band, not every one)
        const k = i * 3;
        const lx = lastMark[i * 2];
        const lz = lastMark[i * 2 + 1];
        const mv = Math.hypot(P[k] - lx, P[k + 2] - lz);
        if (lx > 1e8) {
          lastMark[i * 2] = P[k];
          lastMark[i * 2 + 1] = P[k + 2];
          continue;
        }
        if (mv < 0.075) continue;
        if (mv > 0.6) {
          lastMark[i * 2] = P[k];
          lastMark[i * 2 + 1] = P[k + 2];
          continue;
        }
        const hd = Math.atan2(P[k] - lx, P[k + 2] - lz);
        const y = B.trailY ? B.trailY(P[k], P[k + 2]) : B.ground(P[k], P[k + 2]) + 0.004;
        stampTrail((P[k] + lx) / 2, y, (P[k + 2] + lz) / 2, hd, mv * 1.35, 0.16);
        lastMark[i * 2] = P[k];
        lastMark[i * 2 + 1] = P[k + 2];
      }
    },
    flush() {
      pos.set(P);
      geo.attributes.position.needsUpdate = true;
      geo.computeVertexNormals();
      geo.computeBoundingSphere();
    },
    settle(sec = 1) {
      for (let t = 0; t < sec; t += 1 / 60) B.step(1 / 60);
      B.flush();
    },
    update(dt) {
      if (!B.on || !B.running) return;
      const n = Math.min(4, Math.max(1, Math.round(dt * 60)));
      for (let s = 0; s < n; s++) B.step(dt / n);
      if (B.trailOn) B.marks();
      B.flush();
    },
  };
  return B;
}
