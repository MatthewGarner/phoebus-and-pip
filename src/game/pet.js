import * as THREE from 'three';
import { clamp, damp, smoothstep as ease } from '../util/geo.js';
import { snd } from './sound.js';

// Hit the moving silhouette in CSS pixels. Four small volumes and the
// individual ears avoid raycasting thousands of animated hairs on touch.
export function createPet(g) {
  const v = new THREE.Vector3();
  const head = new THREE.Vector3(), left = new THREE.Vector3(), right = new THREE.Vector3();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const p = {
    cat: null, active: false, down: false, purring: false,
    pressure: 0, side: 0, scratch: 0, back: 0, nudge: 0, brush: 0, curl: 0,
  };
  let elapsed = 0, away = 0, still = 0, release = 0, buzz = 0, travel = 0;
  let startX, startY, startEar, startSide;
  let x, y, desiredSide, along, radius, ear, spine, zoom = 0, ax = 0, ay = 0;

  function eligible(cat) {
    return g.cam.canLook() && !g.ui.book.isOpen && !g.ui.dialogue.visible &&
      !g.input.order && !g.stage.busy && !g.moments.busy && !g.tender.sleep && !g.tender.nose &&
      !g.noSeparate && !g.tender.bathLessonOn?.() && !cat.crossing && !cat.task &&
      cat.root.visible && cat.visibleScale > 0.95 && cat.speed < 0.38 && !cat.anim.busy &&
      (cat === g.player || g.pipAI.enabled && cat.area === g.area) &&
      (cat.mode === 'sit' || cat.mode === 'stand' || cat.mode === 'lie');
  }

  function screen(out, part, y, z) {
    out.set(0, y, z).applyMatrix4(part.matrixWorld).applyMatrix4(g.camera.matrixWorldInverse);
    const depth = -out.z;
    out.applyMatrix4(g.camera.projectionMatrix);
    out.set((out.x + 1) * innerWidth * 0.5, (1 - out.y) * innerHeight * 0.5, depth);
  }

  function pinpoint(cat, px, py, slack) {
    const r = cat.rig, d = r.dims;
    screen(head, r.head, 0, d.headR * 0.3);
    if (head.z < g.camera.near) return Infinity;
    const scale = innerHeight * 0.5 * g.camera.projectionMatrix.elements[5] / head.z;
    radius = cat.dims.headR * scale;
    if (radius < 8) return Infinity;
    const pad = slack + 4;
    screen(left, r.ears[0], d.earH * 0.46, 0);
    screen(right, r.ears[1], d.earH * 0.46, 0);
    const dl = Math.hypot(left.x - px, left.y - py);
    const dr = Math.hypot(right.x - px, right.y - py);
    const dh = Math.hypot(head.x - px, head.y - py);
    const de = Math.min(dl, dr);
    const earSide = dl < dr ? -1 : 1;
    ear = 1 - ease(0.26, 0.84, de / radius);
    desiredSide = earSide * Math.min(1, Math.abs(dl-dr) / radius + 0.38 * ear);
    const closest = Math.min(dh - radius, de - radius * 0.53);
    let body = Infinity;
    // Project three cross sections along the back. Use the closest
    // depth to disambiguate the cats when they overlap in the picture.
    for (let i = 0; i < 3; i++) {
      screen(v, r.body, d.bodyH * 0.94, d.bodyL * (0.07 + i * 0.5));
      const ds = Math.hypot(px - v.x, py - v.y) - cat.dims.bodyW * scale;
      if (ds < body) {
        body = ds;
        spine = i * 0.5;
        along = v.z;
      }
    }
    if (Math.min(closest, body) > pad) return Infinity;
    if (closest <= body || ear > 0.2) {
      spine = -1;
      // Prefer a visible ear or muzzle over the broad approximation
      // of the other cat's back when both cats lean in together.
      return head.z - cat.dims.headR * Math.max(ear, 1 - dh / radius);
    }
    ear = 0;
    return along;
  }

  p.pick = (px, py) => {
    let depth = Infinity, target = null;
    for (const cat of g.cats) {
      if (!eligible(cat)) continue;
      const d = pinpoint(cat, px, py, 0);
      if (d < depth) { target = cat; depth = d; }
    }
    return target;
  };

  p.begin = (cat, px, py) => {
    if (!eligible(cat) || pinpoint(cat, px, py, 5) === Infinity) return false;
    if (p.cat && p.cat !== cat) p.reset();
    g.verbs.closeRing();
    p.cat = cat;
    cat.anim.pet = p;
    p.active = p.down = true;
    elapsed = still = away = travel = release = 0;
    x = startX = px;
    y = startY = py;
    startEar = ear;
    startSide = desiredSide;
    if (zoom < 0.01) {
      ax = x / innerWidth;
      ay = y / innerHeight;
    }
    return true;
  };
  p.move = (px, py) => {
    if (!p.down) return;
    const dist = Math.hypot(px - x, py - y);
    x = px;
    y = py;
    if (dist < 0.7 || away > 0) return;
    travel += dist;
    p.brush = Math.min(1, p.brush + dist / Math.max(12, radius));
    still = 0;
  };
  p.end = (cancelled = false) => {
    if (!p.down) return;
    p.down = false;
    if (cancelled) return p.reset();
    // A quick sweep gets a blink. After a good scratch the cat waits
    // for the hand, then quietly tucks its cheek under it once more.
    release = elapsed > 0.45 && away < 0.18 ? 1.36 : 0.42;
    if (travel > radius && elapsed > 0.34) g.gardenLife?.shed(p.cat);
  };
  p.reset = () => {
    if (p.cat) {
      p.cat.anim.pet = null;
      p.cat.rig.body.material.userData.comb.value.set(0, 0);
    }
    p.cat = null;
    p.active = p.down = p.purring = false;
    p.pressure = p.side = p.scratch = p.back = p.brush = p.nudge = p.curl = 0;
  };
  p.update = (dt) => {
    const c = p.cat;
    if (!c) return;
    if (!eligible(c)) return p.reset();
    if (p.down) {
      let touched = pinpoint(c, x, y, Math.max(9, 0.44 * radius)) !== Infinity;
      // The near ear folds away from the finger. Keep the original
      // point of contact until the hand leaves that small circle.
      if (startEar > 0) {
        const anchor = startEar * (1 - ease(.27, .79, Math.hypot(x - startX, y - startY) / radius));
        if (anchor > ear) {
          touched = true;
          spine = -1;
          desiredSide = startSide;
          ear = anchor;
        }
      }
      away = touched ? 0 : away + dt;
      if (away > 0.32) return p.end();
      if (touched) elapsed += dt;
      still += dt;
      p.side = damp(p.side, desiredSide, 11, dt);
      if (spine >= 0) p.curl = damp(p.curl, spine, 13, dt);
      p.back = damp(p.back, spine >= 0 ? 1 : 0, 11, dt);
      p.scratch = damp(p.scratch, ear, 16, dt);
      if (elapsed > 0.21) p.purring = true;
      // One soft pair of pulses per purr, only on a moving ear scratch.
      // Unsupported phones still get the breathing, sound and ear flick.
      if (p.purring && !away && ear > 0.36 && p.brush > 0.16 && g.time > buzz &&
          !reduced.matches && !snd.muted && navigator.vibrate && !document.hidden) {
        buzz = g.time + 0.78;
        try { navigator.vibrate([9, 58, 6]); } catch { /* optional in embedded browsers */ }
      }
    } else {
      release -= dt;
      if (release <= 0) return p.reset();
    }
    const ask = p.down ? ease(0.42, 0.83, still) * (1 - ease(0.92, 1.3, still))
      : ease(0.27, 0.71, release) * (1 - ease(0.92, 1.21, release));
    p.nudge = damp(p.nudge, ask, 14, dt);
    p.brush *= Math.exp(-6 * dt);
    const hold = p.down && !away ? 0.78 + 0.22 * p.brush : 0;
    p.pressure = damp(p.pressure, Math.max(hold, ask * 0.94), p.down ? 12 : 9, dt);
    if (release > 0 && release < 0.33) p.purring = false;
    const comb = c.rig.body.material.userData.comb.value;
    comb.set((0.07 + p.curl) * c.rig.dims.bodyL, p.pressure * p.back * (0.45 + p.brush * 0.55));
  };

  // Zoom about the point of contact, so the ear stays under the finger.
  // Keep the tracker's position and the world-space rays intact.
  p.frame = (camera, dt) => {
    const follow = g.cam.canLook() && g.input.gest?.kind !== 'pinch';
    const target = p.down && follow && !reduced.matches ? 0.57 * ease(0.12, 0.78, elapsed) : 0;
    if (!zoom && !target) return;
    zoom = follow ? damp(zoom, target, p.down ? 6 : 4, dt) : 0;
    if (zoom < 0.001 && !target) {
      zoom = 0;
      camera.clearViewOffset();
      return;
    }
    const w = innerWidth / (1 + zoom), h = innerHeight / (1 + zoom);
    camera.setViewOffset(innerWidth, innerHeight, (innerWidth - w) * clamp(ax, 0.05, 0.95),
      (innerHeight - h) * clamp(ay, 0.05, 0.95), w, h);
  };
  return p;
}
