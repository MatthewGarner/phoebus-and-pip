import * as THREE from 'three';
import { angDiff, GeoBatch, lambert, smoothstep as ease, unit } from '../util/geo.js';
import { LAYOUT as L } from '../world/layout.js';

// A pale lock with a few longer guard hairs. One mesh travels all the
// way from the coat to the grass and then between the two halves of the bill.
function nestLining() {
  const b = new GeoBatch();
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4;
    b.add(unit.sphereTiny, i % 3 ? 0xfff4d3 : 0xe1d8ce,
      [.049 * Math.sin(a), .013 * Math.cos(a), .018 * Math.sin(2 * a)],
      [0, .45 * Math.sin(a), .12 * Math.cos(a)], [.064, .024, .029]);
    b.add(unit.cone4, i % 4 ? 0xfff7e5 : 0x7c6355,
      [.082 * Math.sin(a), .01, .033 * Math.cos(a)],
      [.48 * Math.cos(a), 0, -Math.sign(Math.sin(a)) * 1.3], [.009, .137, .006]);
  }
  const fluff = b.mesh(lambert());
  fluff.visible = false;
  return fluff;
}

export function createGardenLife(game) {
  const { birds, props: { line }, scene, camera } = game;
  const robin = birds.birds.find(b => b.sp.id === 'robin');
  const fluff = nestLining();
  const origin = new THREE.Vector3(), landing = new THREE.Vector3(), patch = new THREE.Vector3();
  const screen = new THREE.Vector3();
  scene.add(fluff);
  let phase = '', flight, yaw, time = 0, quiet = 0, next = 0;
  let donor, offered, collected, petVisit = -Infinity;

  function inView(x, y, z) {
    screen.set(x, y, z).project(camera);
    return screen.z > -1 && screen.z < 1 && Math.abs(screen.x) < .85 && Math.abs(screen.y) < .76;
  }

  function findPatch(cat) {
    // Keep the head in profile, with room for the wings, and choose the
    // unobstructed side of the frame. A skittish bird can always fly off.
    const m = camera.matrixWorld.elements;
    const { x, z } = cat.pos;
    if (!inView(x, .6, z)) return false;
    const side = screen.x > 0 ? -1 : 1;
    const reach = Math.hypot(robin.rig.bill.y, robin.rig.bill.z);
    for (const sign of [side, -side]) {
      for (const a of [.65, -.45, 1.02]) {
        const dx = sign * Math.cos(a) * m[0] + Math.sin(a) * m[2];
        const dz = sign * Math.cos(a) * m[2] - Math.sin(a) * m[0];
        const bx = x + dx * 1.95, bz = z + dz * 1.95;
        if (!inView(bx, .2, bz) || !birds.groundOk(bx, bz, .38) || !birds.quietAround(bx, bz, 1.84)) continue;
        const fx = x + dx * (1.95 - reach), fz = z + dz * (1.95 - reach);
        const y = game.world.heightAt(bx, bz);
        if (!birds.groundOk(fx, fz, .14) || Math.abs(game.world.heightAt(fx, fz) - y) > .02) continue;
        landing.set(bx, y, bz);
        patch.set(fx, y + .036, fz);
        yaw = Math.atan2(-dx, -dz);
        cat.rig.head.getWorldPosition(origin);
        origin.x += dx * cat.dims.headR * .78;
        origin.z += dz * cat.dims.headR * .78;
        return true;
      }
    }
    return false;
  }

  function finish() {
    if (phase === 'arrive' && robin.fl === flight) flight.stay = false;
    if (robin.gr?.collecting) {
      robin.gr.collecting = false;
      robin.gr.stay = false;
    }
    if (phase && phase !== 'drift') robin.visitor = false;
    fluff.visible = false;
    if (fluff.parent !== scene) scene.add(fluff);
    phase = '';
    flight = null;
    next = game.time + (collected ? 45 : 6);
  }

  function visit(dt) {
    time += dt;
    // The robin sets off as the fur comes free. Even a short approach
    // has to wait for the lock to settle before the first peck.
    const drift = 1.38;
    if (phase === 'drift' || (phase === 'arrive' && time - dt < drift)) {
      const u = Math.min(time / drift, 1);
      const arc = Math.sin(Math.PI * u);
      fluff.scale.setScalar(ease(0, .32, u));
      fluff.position.lerpVectors(origin, patch, ease(0, 1, u));
      fluff.position.y += .31 * arc;
      fluff.position.x += .09 * Math.sin(10 * u) * arc;
      fluff.rotation.set(.48 * arc, yaw + 1.9 * arc, .55 * Math.sin(11 * u) * arc);
    }
    if (phase === 'drift') {
      if (time < .62) return;
      if (robin.flying || robin.tame || robin.visitor || !birds.quietAround(landing.x, landing.z, 1.7)) return finish();
      robin.visitor = true;
      robin.displaced = false;
      robin.flyTo({ ground: [landing.x, landing.z], stay: true });
      flight = robin.fl;
      phase = 'arrive';
    }
    if (phase === 'arrive') {
      if (robin.fl === flight) {
        if (!birds.quietAround(landing.x, landing.z, 1.35)) {
          const perch = birds.pickPerch(robin);
          if (perch) robin.flyTo({ perch });
          finish();
        }
        return;
      }
      if (!robin.gr?.stay) return finish();
      if (time < drift) return;
      phase = 'peck';
      time = 0;
      robin.gr.collecting = true;
      robin.yawT = yaw;
    }
    if (phase === 'peck') {
      if (!robin.gr?.collecting) return finish();
      // A doubtful glance, a tentative peck, then a much firmer tug.
      robin.yaw += angDiff(robin.yaw, yaw) * (1 - Math.exp(-13 * dt));
      robin.roll = .38 * ease(.1, .26, time) * (1 - ease(.36, .55, time));
      const bill = robin.rig.bill;
      const bend = Math.atan2(bill.y, bill.z) - .09;
      robin.pitch = .34 * ease(.46, .62, time) * (1 - ease(.62, .8, time))
        + bend * ease(.87, 1.08, time) * (1 - ease(1.18, 1.37, time));
      if (time >= 1.08 && fluff.parent === scene) {
        robin.rig.inner.add(fluff);
        fluff.position.copy(bill);
        fluff.rotation.set(-bend, 0, 0);
        collected = true;
      }
      if (fluff.parent !== scene) fluff.rotation.x = -bend * (1 - ease(1.2, 1.55, time));
      if (time < 1.85) return;
      const perch = birds.pickPerch(robin, { strict: true }) || birds.pickPerch(robin);
      if (!perch) return finish();
      robin.flyTo({ perch });
      flight = robin.fl;
      phase = 'carry';
    }
    if (phase === 'carry') {
      if (robin.fl !== flight) return finish();
      fluff.rotation.x = .28 * Math.sin(robin.flapPhase);
      fluff.scale.setScalar(1 - ease(.85, 1, flight.u));
    }
  }

  return {
    get active() { return !!phase || (line.gustTime >= 0 && line.gustTime < 3.2); },
    get event() { return phase || (this.active ? 'gust' : ''); },
    reset() {
      finish();
      donor = null;
      collected = false;
      petVisit = -Infinity;
      quiet = next = 0;
    },
    shed(cat) {
      if (phase || game.time - petVisit < 45) return;
      donor = cat;
      offered = game.time;
      next = Math.min(next, offered + .4);
    },
    update(dt) {
      const season = game.chapterDef.id;
      if (season !== 'spring' && season !== 'summer') {
        if (phase) finish();
        return;
      }
      const free = game.mode === 'play' && game.area === 'garden' && !game.stage.busy &&
        !game.moments.busy && !game.moments.chat.run && !game.ui.book.isOpen && !game.ui.dialogue.visible;
      if (phase) {
        if (!free && phase !== 'carry') finish();
        else visit(dt);
        return;
      }
      if (!free || game.pet?.active || game.habits?.active || game.daydream?.active || !game.pipAI.enabled) {
        quiet = 0;
        return;
      }
      quiet += dt;
      if (quiet < .35 || this.active) return;
      if (line.gustTime < 0 && Math.abs(game.player.pos.z - L.line.z) < 4 && inView(5.5, 1.1, L.line.z)) {
        line.gust();
        quiet = 0;
        return;
      }
      if (donor && game.time - offered > 6) donor = null;
      if (game.time < next || (!donor && (collected || quiet < 2.6))) return;
      if (game.player.speed > .4 || game.input.order || robin.tame || robin.visitor || robin.flying) return;
      const cat = donor || game.phoebus;
      if (cat.speed > .4 || !cat.root.visible || !findPatch(cat)) {
        next = game.time + .55;
        return;
      }
      if (donor) petVisit = game.time;
      donor = null;
      phase = 'drift';
      time = 0;
      fluff.visible = true;
      fluff.scale.setScalar(0);
    },
  };
}
