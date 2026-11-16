import * as THREE from 'three';
import { Bird } from './Bird.js';
import { SPECIES } from './species.js';
import { angDiff, clamp, damp } from '../util/geo.js';

/**
 * THE MAGPIE (Summer beat 5): not one of the garden's regulars. It lands, struts about with its chest out, takes the shiny thing and goes
 * up into the pear tree, then leaves. A scripted bird: the chapter drives it with promises.
 *   show(x, y, z, yaw)  hide()
 *   flyTo(x, y, z, { T, arc })           -> resolves on landing (it flies straight, into the leaves if it likes)
 *   strut(x, z, speed)                   -> a bold walk across the ground, head bobbing
 *   peck(n)  look(yaw)  face(yaw)  hold(dur)
 *   carrying(obj)                        something in its beak (an object that follows the head)
 */
export function createMagpie(flock) {
  const game = flock.game;
  const b = new Bird(flock, SPECIES.magpie, 'magpie');
  b.root.visible = false;
  b.state = 'script';
  const sh = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: flock.shadows.material.map, transparent: true, depthWrite: false })
  );
  sh.renderOrder = 1;
  sh.visible = false;
  flock.scene.add(sh);
  let carried = null;
  let walk = null;
  let pecking = 0;
  let peckT = 0;
  const M = {
    bird: b,
    get shown() {
      return b.root.visible;
    },
    show(x, y, z, yaw = 0) {
      b.root.visible = true;
      b.state = 'script';
      b.fl = null;
      b.pos.x = x;
      b.pos.y = y;
      b.pos.z = z;
      b.yaw = b.yawT = yaw;
      b.pitch = b.roll = b.hop = 0;
      b.spread = 0;
      b.settle = 0;
    },
    hide() {
      b.root.visible = false;
      sh.visible = false;
      walk = null;
      pecking = 0;
      b.state = 'script';
      b.fl = null;
      if (carried) carried.visible = false;
      carried = null;
    },
    flyTo(x, y, z, { T = 1.6, arc = 0.7 } = {}) {
      walk = null;
      return new Promise((res) => b.flyFree(x, y, z, { T, arc, onLand: () => res() }));
    },
    /** a bold walk to (x, z): the chest out, the head going back and forth, a small swagger */
    strut(x, z, speed = 1.5) {
      return new Promise((res) => (walk = { x, z, speed, ph: 0, res }));
    },
    face(yaw) {
      b.yawT = yaw;
    },
    peck(n = 3) {
      return new Promise((res) => {
        pecking = n;
        peckT = 0;
        M._peckRes = res;
      });
    },
    hold(sec) {
      return game.wait(sec);
    },
    carrying(obj) {
      carried = obj;
    },
    /** called every frame by the flock */
    update(dt) {
      if (!b.root.visible) {
        sh.visible = false;
        return;
      }
      if (b.state === 'script') {
        if (walk) {
          const w = walk;
          const dx = w.x - b.pos.x;
          const dz = w.z - b.pos.z;
          const d = Math.hypot(dx, dz);
          if (d < 0.06) {
            const r = w.res;
            walk = null;
            b.hop = 0;
            b.pitch = 0;
            b.roll = 0;
            r();
          } else {
            const step = Math.min(d, w.speed * dt);
            b.pos.x += (dx / d) * step;
            b.pos.z += (dz / d) * step;
            b.pos.y = game.world.heightAt(b.pos.x, b.pos.z);
            b.yawT = Math.atan2(dx, dz);
            w.ph += dt * 5.4;
            b.hop = Math.abs(Math.sin(w.ph)) * 0.05;
            b.pitch = Math.sin(w.ph * 2 + 1) * 0.16 - 0.1; // the chest out, the head nodding with each stride
            b.roll = Math.sin(w.ph) * 0.12;
          }
        } else if (pecking > 0) {
          peckT += dt;
          const ph = peckT * 11;
          b.pitch = Math.max(0, Math.sin(ph)) * 0.95;
          b.hop = 0;
          if (ph > Math.PI * 2 * pecking) {
            pecking = 0;
            b.pitch = 0;
            const r = M._peckRes;
            M._peckRes = null;
            if (r) r();
          }
        } else {
          b.pitch = damp(b.pitch, 0, 8, dt);
          b.roll = damp(b.roll, 0, 8, dt);
          b.hop = damp(b.hop, 0, 8, dt);
        }
        b.yaw += angDiff(b.yaw, b.yawT) * (1 - Math.exp(-11 * dt));
      }
      // (the bird's own state machine is bypassed while scripted; flights run through Bird._flying)
      b.update(dt);
      if (carried) {
        // a shiny thing in the beak
        const hy = b.pos.y + b.rig.cy + b.sp.head[1] * b.rig.k;
        const reach = (b.sp.head[2] + 0.1) * b.rig.k + 0.07;
        carried.position.set(b.pos.x + Math.sin(b.yaw) * reach, hy - 0.06, b.pos.z + Math.cos(b.yaw) * reach);
        carried.visible = true;
      }
      // its soft shadow on the ground
      const gy = game.world.heightAt(b.pos.x, b.pos.z);
      const h = b.pos.y - gy;
      const s = h > 1.4 ? 0 : b.sp.k * 0.5 * clamp(1 - h / 1.6, 0, 1);
      sh.visible = s > 0.02;
      sh.position.set(b.pos.x, gy + 0.03, b.pos.z);
      sh.scale.set(s, 1, s);
    },
  };
  return M;
}
