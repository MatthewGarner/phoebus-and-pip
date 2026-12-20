import * as THREE from 'three';
import { angDiff, clamp, smoothstep as ease } from '../util/geo.js';
import { canvasTex } from '../world/garden.js';

const beat = (t, a, b, c, d) => ease(a, b, t) * (1 - ease(c, d, t));

// A break in the leaves. Bake the broken edges and smaller lights together
// so the whole patch costs one transparent quad, only while it is moving.
function sunlight(g) {
  const source = g.props.sunPatch.mesh;
  const mat = source.material.clone();
  mat.map = canvasTex(96, 96, ctx => {
    function dab(x, y, r, alpha) {
      const wash = ctx.createRadialGradient(x, y, r * .18, x, y, r);
      wash.addColorStop(0, 'rgba(255,222,131,' + alpha + ')');
      wash.addColorStop(1, 'rgba(255,215,114,0)');
      ctx.fillStyle = wash;
      ctx.fillRect(0, 0, 96, 96);
    }
    dab(49, 48, 45, .34);
    dab(39, 53, 28, .49);
    dab(61, 39, 21, .38);
    dab(61, 68, 12, .48);
    dab(27, 29, 10, .48);
    dab(18, 40, 5, .54);
    dab(80, 56, 7, .52);
  });
  const patch = new THREE.Mesh(source.geometry, mat);
  patch.rotation.x = -Math.PI / 2;
  patch.renderOrder = 1;
  patch.scale.set(.58, .46, 1);
  patch.visible = false;
  g.scene.add(patch);
  return patch;
}

export function createDaydream(g) {
  const { phoebus: P, pip } = g;
  const patch = sunlight(g);
  const foot = new THREE.Vector3(), screen = new THREE.Vector3();
  const pose = {};
  let cat, side, aim, t, still = 0, next = 0, sawShadow = false, dozed = false;

  function settled(c) {
    return c.root.visible && c.visibleScale > .95 && c.speed < .09 && c.frozen <= 0 &&
      !c.anim.busy && !c.task && !c.tp && !c.crossing && (c.mode === 'sit' || c.mode === 'stand');
  }

  function quiet() {
    const tender = g.tender;
    return g.mode === 'play' && g.area === 'garden' && g.cam.canLook() && g.pipAI.enabled &&
      !g.input.order && !g.input.gest && !g.pipAI.override && !g.noSeparate &&
      !g.ui.book.isOpen && !g.ui.dialogue.visible && !g.verbs.isOpen && !g.stage.busy &&
      !g.moments.busy && !g.moments.disabled && !g.moments.chat.run && !g.gardenLife.active &&
      !g.pet.active && !g.habits.active && !tender.sleep && !tender.nose && !tender.lookBack &&
      !tender.hop && !tender.bathLessonOn() && settled(P) && settled(pip);
  }

  function inView(c) {
    screen.setFromMatrixPosition(c.rig.head.matrixWorld).project(g.camera);
    return screen.z < 1 && screen.z > -1 && Math.abs(screen.x) < .72 && Math.abs(screen.y) < .78;
  }

  function begin(spring) {
    // Only a shadow falling in front of her is within swatting distance.
    const sun = g.lighting.offset;
    aim = angDiff(pip.heading, Math.atan2(-sun.x, -sun.z));
    if (spring && !sawShadow && Math.abs(aim) < 1.24 && inView(pip)) {
      cat = pip;
      side = aim < 0 ? -1 : 1;
    } else if (!dozed && P.mode === 'sit' && still > 1.35 && inView(P)) {
      side = Math.sin(Math.atan2(g.camera.position.x - P.pos.x, g.camera.position.z - P.pos.z) - P.heading) > 0 ? 1 : -1;
      foot.setFromMatrixPosition(P.rig.legs[side > 0 ? 1 : 0].userData.paw.matrixWorld);
      if (!g.birds.groundOk(foot.x, foot.z, .45)) return;
      foot.y = g.world.heightAt(foot.x, foot.z) + .018;
      patch.visible = true;
      cat = P;
    } else return;
    pose.warm = 0;
    pose.leg = side > 0 ? 1 : 0;
    pose.side = side;
    cat.anim.daydream = pose;
    t = 0;
  }

  function shadow() {
    const watch = beat(t, 0, .47, 2.39, 2.74);
    const pat = beat(t, .72, 1.05, 1.22, 1.43) + beat(t, 1.61, 1.74, 1.8, 1.95);
    const hop = beat(t, 1.94, 2.1, 2.23, 2.66);
    const check = beat(t, 2.5, 2.98, 3.51, 3.98);
    const toHim = angDiff(pip.heading, Math.atan2(P.pos.x - pip.pos.x, P.pos.z - pip.pos.z));
    pose.weight = watch + check;
    pose.turn = aim * .69 * watch + clamp(toHim, -1.19, 1.19) * check;
    pose.pitch = .51 * watch - .31 * hop - .17 * check;
    pose.roll = side * (.28 * beat(t, .23, .54, .68, 1.1) - .18 * check);
    pose.ear = side * (watch - 1.8 * hop);
    pose.tail = side * (.51 * watch + .44 * Math.sin(21 * t) * (pat + hop));
    pose.focus = watch;
    pose.blink = beat(t, 3.11, 3.24, 3.31, 3.52);
    pose.lift = .21 * hop;
    pose.raise = .5 * pat;
    pose.reach = .67 * beat(t, .92, 1.36, 1.43, 1.7) + .74 * beat(t, 1.69, 1.92, 1.96, 2.16);
    if (t > 2) sawShadow = true;
    if (t > 4) finish();
  }

  function sun() {
    const warm = beat(t, 0, .85, 4.5, 5.32);
    const drift = ease(1.45, 2.36, t);
    const peek = beat(t, 1.98, 2.38, 3.2, 3.99);
    const follow = beat(t, 2.56, 3.31, 4.31, 5.13);
    patch.position.set(foot.x + Math.sin(P.heading) * .46 * drift, foot.y,
      foot.z + Math.cos(P.heading) * .46 * drift);
    patch.material.opacity = warm * (.81 + .04 * Math.sin(t * 5));
    pose.warm = warm * (1 - .69 * drift + .48 * follow);
    pose.weight = warm;
    pose.turn = side * .23 * peek;
    pose.pitch = .19 * warm + .21 * peek;
    pose.roll = side * (.12 * warm - .23 * peek);
    pose.ear = side * beat(t, 1.8, 2.01, 2.11, 2.51);
    pose.tail = -side * peek;
    pose.focus = .53 * peek;
    pose.blink = warm * (1 - .86 * peek);
    pose.lift = .12 * peek;
    pose.raise = .16 * (beat(t, 2.48, 2.85, 2.94, 3.35) + beat(t, 4.26, 4.56, 4.71, 5.13));
    pose.reach = .61 * follow;
    if (t > 3.3) dozed = true;
    if (t > 5.32) finish();
  }

  function finish() {
    if (cat) cat.anim.daydream = null;
    cat = null;
    patch.visible = false;
    still = 0;
    next = g.time + 7;
  }
  return {
    get active() { return !!cat; },
    get event() { return cat ? (cat === pip ? 'shadow' : 'sun') : ''; },
    reset() {
      finish();
      next = 0;
      sawShadow = dozed = false;
    },
    update(dt) {
      if (!cat) {
        const season = g.chapterDef.id;
        const spring = season === 'spring';
        if ((!spring && season !== 'summer') || (dozed && (!spring || sawShadow)) || g.time < next) return;
        if (!quiet()) { still = 0; return; }
        if ((still += dt) < 1.15) return;
        begin(spring);
        if (!cat) { next = g.time + .32; return; }
      } else if (!quiet()) return finish();
      t += dt;
      if (cat === pip) shadow();
      else sun();
    },
  };
}
