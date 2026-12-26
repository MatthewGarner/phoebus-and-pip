import * as THREE from 'three';
import { GeoBatch, lambert, unit } from '../util/geo.js';
import { clamp } from '../util/geo.js';

/**
 * Small things Summer's beats need: the catmint stalk (carried in a cat's paws, flung, lying on the ground), a pooled burst
 * of little bright specks (the feedback when the Weave lands), and `holdInPaws` (an object kept between a cat's front paws).
 */
export function createSummerFx(game) {
  const { scene, world } = game;
  const mat = lambert();
  const fx = {};

  // ---------------- the catmint stalk ----------------
  const stalk = new THREE.Group();
  {
    const b = new GeoBatch();
    const LEN = 0.9;
    b.add(new THREE.CylinderGeometry(0.012, 0.016, LEN, 6, 1), 0x7f9c78, [0, 0, 0]);
    for (let i = 0; i < 6; i++) {
      const y = -LEN * 0.4 + i * 0.1;
      for (const s of [-1, 1]) b.add(unit.sphereLo, 0x9fbaa2, [s * 0.035, y, 0.0], [0, 0, s * -0.6], [0.045, 0.012, 0.022]);
    }
    for (let i = 0; i < 5; i++) {
      const y = LEN * 0.22 + i * 0.07;
      for (const k of [0, 1, 2]) {
        const a = k * 2.1 + i;
        b.add(unit.sphereLo, i % 2 ? 0xb89be0 : 0xa886d8, [Math.cos(a) * 0.022, y, Math.sin(a) * 0.022], [0, 0, 0], [0.026, 0.03, 0.026]);
      }
    }
    b.add(unit.sphereLo, 0xb89be0, [0, LEN * 0.5, 0], [0, 0, 0], [0.025, 0.04, 0.025]);
    const m = b.mesh(mat, { cast: true, receive: false });
    stalk.add(m);
    stalk.visible = false;
    scene.add(stalk);
  }
  fx.stalk = stalk;
  stalk.userData = { fly: null };
  /** lay it on the ground at (x,z), lying along `yaw` */
  fx.stalkLay = (x, z, yaw = 0.6) => {
    stalk.userData.fly = null;
    stalk.userData.held = null;
    stalk.visible = true;
    stalk.position.set(x, world.heightAt(x, z) + 0.03, z);
    stalk.rotation.set(0, yaw, Math.PI / 2);
  };
  fx.stalkHide = () => {
    stalk.userData.fly = null;
    stalk.userData.held = null;
    stalk.visible = false;
  };
  /** fling it in an arc to (x,z): resolves when it lands */
  fx.stalkFling = (x, z, { height = 2.2, dur = 1.1, spin = 9 } = {}) => {
    stalk.userData.held = null;
    stalk.visible = true;
    const p = stalk.position;
    const f = { x0: p.x, y0: p.y, z0: p.z, x1: x, z1: z, y1: world.heightAt(x, z) + 0.03, t: 0, dur, height, spin };
    stalk.userData.fly = f;
    return new Promise((res) => (f.res = res));
  };

  // ---------------- the shiny thing (the magpie's): a bottle-top, a crumple of foil, a glint ----------------
  const shiny = new THREE.Group();
  {
    const b = new GeoBatch();
    b.add(new THREE.CylinderGeometry(0.075, 0.075, 0.02, 14), 0xdfe7f0, [0, 0.012, 0]);
    b.add(new THREE.TorusGeometry(0.075, 0.012, 6, 16), 0xf4f8ff, [0, 0.02, 0], [Math.PI / 2, 0, 0]);
    b.add(unit.sphereLo, 0xffe6a0, [0.03, 0.035, -0.02], [0, 0, 0], [0.04, 0.025, 0.035]);
    const m = new THREE.Mesh(b.geometry(), new THREE.MeshBasicMaterial({ vertexColors: true }));
    shiny.add(m);
    const gl = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: (() => {
          const c = document.createElement('canvas');
          c.width = c.height = 64;
          const g = c.getContext('2d');
          const gr = g.createRadialGradient(32, 32, 0, 32, 32, 30);
          gr.addColorStop(0, 'rgba(255,255,255,1)');
          gr.addColorStop(0.25, 'rgba(255,248,210,0.55)');
          gr.addColorStop(1, 'rgba(255,248,210,0)');
          g.fillStyle = gr;
          g.fillRect(0, 0, 64, 64);
          g.strokeStyle = 'rgba(255,255,255,0.95)';
          g.lineWidth = 3;
          g.beginPath();
          g.moveTo(32, 2);
          g.lineTo(32, 62);
          g.moveTo(2, 32);
          g.lineTo(62, 32);
          g.stroke();
          return new THREE.CanvasTexture(c);
        })(),
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    gl.scale.set(0.4, 0.4, 1);
    gl.position.y = 0.1;
    shiny.userData.glint = gl;
    shiny.add(gl);
    shiny.visible = false;
    scene.add(shiny);
  }
  fx.shiny = shiny;
  fx.shinyAt = (x, z) => {
    shiny.visible = true;
    shiny.position.set(x, world.heightAt(x, z) + 0.01, z);
    shiny.rotation.set(0, 0.7, 0);
  };
  fx.shinyHide = () => {
    shiny.visible = false;
  };

  // ---------------- things held between a cat's front paws ----------------
  const _v = new THREE.Vector3();
  const _m = new THREE.Vector3();
  const axis = new THREE.Vector3(0, 1, 0);
  const grips = [new THREE.Vector3(), new THREE.Vector3()];
  fx.paws = null;
  /** keep `obj` between the front paws of each of `cats` (the midpoint of all of them), leaning `lean` radians; null to let go */
  fx.holdInPaws = (obj, cats, lean = 0.5) => {
    if (fx.paws?.cats.length === 2) stalk.scale.y = 1;
    fx.paws = obj ? { obj, cats: Array.isArray(cats) ? cats : [cats], lean } : null;
    if (obj) obj.visible = true;
    stalk.userData.fly = null;
  };

  // ---------------- a burst of specks ----------------
  // (one InstancedMesh: a burst used to be up to 36 separate meshes, i.e. up to 36 draw calls in one frame; the specks fade by shrinking)
  const N = 36;
  const specks = [];
  const colors = [0xffe36b, 0xff9ec1, 0xffffff, 0xa6e3ff];
  const spkMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: 0xffffff, depthWrite: false }), N);
  spkMesh.frustumCulled = false;
  spkMesh.visible = false;
  spkMesh.renderOrder = 5;
  const _spkD = new THREE.Object3D();
  const _zero = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < N; i++) {
    spkMesh.setColorAt(i, new THREE.Color(colors[i % colors.length]));
    spkMesh.setMatrixAt(i, _zero);
    specks.push({ x: 0, y: 0, z: 0, t: 1, dur: 1, vx: 0, vy: 0, vz: 0, s: 0.05, on: false });
  }
  scene.add(spkMesh);
  let nextSpeck = 0;
  /** n specks fly out from a point (x,y,z), upward-biased, and fade */
  fx.burst = (x, y, z, n = 10, { speed = 2.4, size = 0.055, up = 1.2 } = {}) => {
    for (let i = 0; i < n; i++) {
      const s = specks[nextSpeck++ % N];
      const a = Math.random() * Math.PI * 2;
      const sp = speed * (0.5 + Math.random() * 0.7);
      s.x = x;
      s.y = y;
      s.z = z;
      s.vx = Math.cos(a) * sp;
      s.vz = Math.sin(a) * sp;
      s.vy = up + Math.random() * 1.6;
      s.t = 0;
      s.dur = 0.55 + Math.random() * 0.35;
      s.s = size * (0.7 + Math.random() * 0.8);
      s.on = true;
      spkMesh.visible = true;
    }
  };

  fx.update = (dt) => {
    if (shiny.visible) shiny.userData.glint.material.opacity = 0.55 + 0.45 * Math.sin(game.time * 7.5);
    // the stalk: in flight, or held
    const fl = stalk.userData.fly;
    if (fl) {
      fl.t += dt;
      const u = clamp(fl.t / fl.dur, 0, 1);
      stalk.position.x = fl.x0 + (fl.x1 - fl.x0) * u;
      stalk.position.z = fl.z0 + (fl.z1 - fl.z0) * u;
      stalk.position.y = fl.y0 + (fl.y1 - fl.y0) * u + Math.sin(u * Math.PI) * fl.height;
      stalk.rotation.z += fl.spin * dt;
      stalk.rotation.x += fl.spin * 0.6 * dt;
      if (u >= 1) {
        stalk.userData.fly = null;
        stalk.rotation.set(0, Math.random() * 3, Math.PI / 2);
        stalk.position.y = fl.y1;
        if (fl.res) fl.res();
      }
    }
    const pw = fx.paws;
    if (pw?.cats.length === 2 && pw.obj === stalk) {
      // The shared stalk runs from paw to paw, even as they roll at
      // slightly different times. Its length stays fixed through the tug.
      for (let i = 0; i < 2; i++) {
        const cat = pw.cats[i];
        cat.root.updateMatrixWorld(true);
        grips[i].set(0, 0, 0);
        for (let j = 0; j < 2; j++) {
          const foot = cat.rig.legs[j].userData.foot;
          grips[i].add(_v.set(0, .5 * cat.rig.dims.legR, 0).applyMatrix4(foot.matrixWorld));
        }
        grips[i].multiplyScalar(.5);
      }
      stalk.position.lerpVectors(grips[0], grips[1], .5);
      stalk.quaternion.setFromUnitVectors(axis, _v.subVectors(grips[1], grips[0]).normalize());
      stalk.scale.y = 1.28;
    } else if (pw) {
      _m.set(0, 0, 0);
      let n = 0;
      for (const c of pw.cats) {
        c.root.updateMatrixWorld(true);
        for (const i of [0, 1]) {
          _v.set(0, -c.rig.dims.legLen, 0);
          c.rig.legs[i].localToWorld(_v);
          _m.add(_v);
          n++;
        }
      }
      _m.multiplyScalar(1 / Math.max(1, n));
      pw.obj.position.copy(_m);
      pw.obj.position.y += 0.1;
      pw.obj.rotation.set(0, pw.cats[0].heading, pw.lean + Math.sin(game.time * 14) * 0.03 * (pw.cats[0].anim.busy ? 1 : 0));
    }
    if (spkMesh.visible) {
      let live = false;
      for (let i = 0; i < N; i++) {
        const s = specks[i];
        if (!s.on) continue;
        if (s.t >= s.dur) {
          s.on = false;
          spkMesh.setMatrixAt(i, _zero);
          continue;
        }
        live = true;
        s.t += dt;
        s.vy -= 5.5 * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.z += s.vz * dt;
        const k = clamp(1 - s.t / s.dur, 0, 1);
        _spkD.position.set(s.x, s.y, s.z);
        _spkD.scale.setScalar(s.s * (0.15 + 0.85 * k));
        _spkD.updateMatrix();
        spkMesh.setMatrixAt(i, _spkD.matrix);
      }
      spkMesh.instanceMatrix.needsUpdate = true;
      if (!live) spkMesh.visible = false;
    }
  };
  fx.reset = () => {
    fx.paws = null;
    stalk.scale.y = 1;
    shiny.visible = false;
    stalk.visible = false;
    stalk.userData.fly = null;
    for (let i = 0; i < N; i++) {
      specks[i].on = false;
      spkMesh.setMatrixAt(i, _zero);
    }
    spkMesh.visible = false;
  };
  return fx;
}
