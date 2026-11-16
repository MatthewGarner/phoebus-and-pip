import * as THREE from 'three';
import { GeoBatch, lambert, unit, mulberry, damp, clamp } from '../util/geo.js';
import { shaded } from './art.js';

/**
 * CONKER, a young hedgehog (Winter). The same toy look as the cats: round, small, soft. The spines are a few hundred short soft
 * lozenges, brown at the root and frost-pale at the tip, so the back reads as a soft brush and never as a pin cushion. A pale little
 * face with a pointed snout, a shiny black nose, and two black bead eyes with a highlight each (they have to read on a phone). He is
 * sleepy: the lids sit half down unless something wakes him.
 *
 * group (on the ground, turned by `heading`) -> body (breathes, shivers, curls) -> spines; head pivot -> face, snout, nose, eyes, lids, ears
 *
 * State (set by scripts, eased in update): shiver 0..1, curl 0..1 (tucked into a ball), lid 0..1 (0 open, 1 shut; `sleepy` sets the
 * resting value), talking (the snout bobs, the nose twitches), lookAt {x,z} or null, scrunch() (screws both eyes shut, hard), goTo().
 */
export function buildHedgehog(parent) {
  const rng = mulberry(77);
  const R = (a, b) => a + rng() * (b - a);
  const group = new THREE.Group();
  group.name = 'conker';
  parent.add(group);
  const mat = lambert();
  mat.userData.wintrised = true; // (no snow settles on him: he is alive and warm(ish))
  const body = new THREE.Group();
  body.position.y = 0.105;
  group.add(body);
  // ---- the body and its spines (one mesh) ----
  const BX = 0.13;
  const BY = 0.095;
  const BZ = 0.16;
  const bb = new GeoBatch();
  // the soft underbody and the skin under the spines
  bb.addFn(unit.sphereMid, shaded(0x7a5a40, 0xb08a64, -1, 1), [0, 0, 0], [0, 0, 0], [BX, BY, BZ]);
  const tip = new THREE.Color(0xd8c4a0);
  const mid = new THREE.Color(0x8a6444);
  const root = new THREE.Color(0x4a3220);
  const spineGeo = unit.sphereTiny;
  for (let i = 0; i < 300; i++) {
    // a point on the upper/back part of the ellipsoid, behind the face
    let x;
    let y;
    let z;
    for (;;) {
      const u = R(-1, 1);
      const a = R(0, Math.PI * 2);
      const s = Math.sqrt(1 - u * u);
      x = s * Math.cos(a);
      y = u;
      z = s * Math.sin(a);
      if (y > -0.25 && z < 0.55 - 0.25 * y) break;
    }
    const nx = x / BX;
    const ny = y / BY;
    const nz = z / BZ;
    const nl = Math.hypot(nx, ny, nz);
    const n = new THREE.Vector3(nx / nl, ny / nl, nz / nl);
    // spines lie back along the body (toward the tail) and a little out
    const back = new THREE.Vector3(0, 0.15, -1).normalize();
    const dir = n.clone().multiplyScalar(0.55).add(back.multiplyScalar(0.75)).normalize();
    const len = R(0.042, 0.06);
    const p = new THREE.Vector3(x * BX * 0.9, y * BY * 0.9, z * BZ * 0.9).addScaledVector(dir, len * 0.55);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
    const e = new THREE.Euler().setFromQuaternion(q);
    const lit = R(0.85, 1.1);
    bb.addFn(
      spineGeo,
      (vx, vy, vz, c) => {
        const t = clamp((vz + 1) / 2, 0, 1);
        c.copy(root).lerp(mid, Math.min(1, t * 1.6));
        if (t > 0.62) c.lerp(tip, (t - 0.62) / 0.38);
        return c.multiplyScalar(lit);
      },
      [p.x, p.y, p.z],
      [e.x, e.y, e.z],
      [0.0125, 0.0125, len]
    );
  }
  const bodyMesh = bb.mesh(mat, { cast: true, receive: true });
  bodyMesh.name = 'conkerBody';
  body.add(bodyMesh);
  // ---- the head: face, snout, nose, ears, eyes and lids ----
  const head = new THREE.Group();
  head.position.set(0, 0.0, 0.11);
  body.add(head);
  const hb = new GeoBatch();
  hb.addFn(unit.sphereMid, shaded(0xead2ae, 0xc9a77e, -1, 1), [0, 0.0, 0.02], [0, 0, 0], [0.072, 0.066, 0.068]);
  hb.addFn(unit.sphereMid, shaded(0xe8cfa8, 0xc4a078, -1, 1), [0, -0.012, 0.075], [-0.12, 0, 0], [0.04, 0.034, 0.062]);
  hb.addFn(unit.sphereMid, shaded(0x3a2a24, 0x120c0a, -1, 1), [0, -0.006, 0.134], [0, 0, 0], [0.015, 0.013, 0.012]);
  // the ears: two small round ones, tucked into the spines
  for (const s of [-1, 1]) hb.addFn(unit.sphereLo, shaded(0xd8b48a, 0xa8825c, -1, 1), [s * 0.05, 0.05, 0.0], [0, 0, 0], [0.018, 0.02, 0.012]);
  // a little smile line under the snout
  hb.add(new THREE.TorusGeometry(0.012, 0.0022, 4, 10, Math.PI * 0.8), 0x6a4a3a, [0, -0.03, 0.098], [0.25, 0, Math.PI * 1.1]);
  const headMesh = hb.mesh(mat, { cast: true, receive: true });
  head.add(headMesh);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.0085, 10, 8), new THREE.MeshPhongMaterial({ color: 0x0e0a0a, shininess: 90, specular: 0x666666 }));
  nose.position.set(0, -0.004, 0.146);
  head.add(nose);
  const eyeMat = new THREE.MeshPhongMaterial({ color: 0x0a0808, shininess: 120, specular: 0x9a9a9a });
  const hiMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const lidMat = new THREE.MeshLambertMaterial({ color: 0xd9bb92 });
  const eyes = [];
  for (const s of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(s * 0.034, 0.018, 0.074);
    head.add(pivot);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.0145, 14, 10), eyeMat);
    pivot.add(ball);
    const hi = new THREE.Mesh(new THREE.SphereGeometry(0.0042, 8, 6), hiMat);
    hi.position.set(-0.004 * s + 0.003, 0.006, 0.0115);
    pivot.add(hi);
    // the lid: a skin-coloured cap that comes down over the bead (scale.y 0 = open)
    const lid = new THREE.Mesh(new THREE.SphereGeometry(0.0162, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), lidMat);
    lid.scale.set(1, 1, 1);
    pivot.add(lid);
    eyes.push({ pivot, ball, hi, lid, s });
  }
  // ---- four tiny feet ----
  const fb = new GeoBatch();
  const feet = [];
  for (const [fx, fz] of [[-0.07, 0.07], [0.07, 0.07], [-0.07, -0.08], [0.07, -0.08]]) {
    const f = new THREE.Group();
    f.position.set(fx, 0.025, fz);
    group.add(f);
    feet.push(f);
  }
  fb.addFn(unit.sphereLo, shaded(0x9a7656, 0x5a4232, -1, 1), [0, -0.012, 0.012], [0, 0, 0], [0.022, 0.016, 0.03]);
  const footGeo = fb.geometry();
  for (const f of feet) {
    const m = new THREE.Mesh(footGeo, mat);
    m.castShadow = false;
    f.add(m);
  }

  // (for the camera's framing and the face tests: his head, in the shape frame.js reads off a cat)
  const jawStub = new THREE.Object3D();
  head.add(jawStub);
  const asCat = { name: 'Conker', root: group, rig: { root: group, head, headMesh, jaw: jawStub, ears: [] } };
  const H = {
    asCat,
    group,
    body,
    head,
    eyes,
    heading: 0,
    pos: { x: 0, z: 0 },
    y: 0,
    shiver: 0,
    curl: 0,
    lidRest: 0.35,
    lidK: 0.35,
    talking: false,
    lookTarget: null,
    lookPitch: 0,
    nod: 0,
    speed: 0,
    task: null,
    _shiv: 0,
    _curl: 0,
    _yaw: 0,
    _pitch: 0,
    _blinkT: 3,
    _scrunch: 0,
    _scrunchT: 0,
    _walkPh: 0,
    set sleepy(on) {
      this.lidRest = on ? 0.42 : 0.12;
    },
    setPos(x, z, heading = this.heading, y = 0) {
      this.pos.x = x;
      this.pos.z = z;
      this.heading = heading;
      this.y = y;
      this.task = null;
      group.position.set(x, y, z);
      group.rotation.y = heading;
    },
    faceToward(x, z) {
      this.heading = Math.atan2(x - this.pos.x, z - this.pos.z);
    },
    /** screw both eyes shut as hard as he can, and hold it, and open them very wide */
    scrunch(sec = 1.3) {
      this._scrunchT = sec;
    },
    /** trundle to (x, z) at a hedgehog's pace (the promise resolves on arrival; `wait` is the game's clock) */
    goTo(x, z, speed = 0.45) {
      return new Promise((res) => {
        this.task = { x, z, speed, res };
      });
    },
    /** the point on his face the camera's framing should keep in shot */
    headWorld(out) {
      head.updateMatrixWorld(true);
      return head.getWorldPosition(out);
    },
    update(dt, t) {
      // walking
      let moving = 0;
      if (this.task) {
        const k = this.task;
        const dx = k.x - this.pos.x;
        const dz = k.z - this.pos.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.02) {
          this.task = null;
          k.res();
        } else {
          const want = Math.atan2(dx, dz);
          let dh = want - this.heading;
          dh = Math.atan2(Math.sin(dh), Math.cos(dh));
          this.heading += clamp(dh, -dt * 3, dt * 3);
          const step = Math.min(d, k.speed * dt * (Math.abs(dh) < 1 ? 1 : 0.3));
          this.pos.x += (dx / d) * step;
          this.pos.z += (dz / d) * step;
          moving = 1;
        }
      }
      this.speed = damp(this.speed, moving, 8, dt);
      group.position.set(this.pos.x, this.y, this.pos.z);
      group.rotation.y = this.heading;
      group.scale.setScalar(1.3); // (a young hedgehog, but big enough to read on a phone next to two cats)
      // breath, shiver, curl
      this._shiv = damp(this._shiv, this.shiver, 4, dt);
      this._curl = damp(this._curl, this.curl, 5, dt);
      const br = Math.sin(t * 1.7) * 0.025 * (1 - this._curl * 0.5);
      const c = this._curl;
      body.scale.set(1 + 0.06 * c + br * 0.5, 1 + br - 0.04 * c, 1 - 0.16 * c);
      body.position.set(Math.sin(t * 58) * 0.0035 * this._shiv, 0.105 - 0.012 * c + Math.abs(Math.sin(this._walkPh)) * 0.008 * this.speed, 0);
      body.rotation.z = Math.sin(t * 47) * 0.03 * this._shiv;
      // walking feet (a small quick trundle)
      this._walkPh += dt * 14 * this.speed;
      feet.forEach((f, i) => {
        const ph = this._walkPh + (i === 0 || i === 3 ? 0 : Math.PI);
        f.position.y = 0.025 + Math.max(0, Math.sin(ph)) * 0.012 * this.speed;
        f.position.z = [0.07, 0.07, -0.08, -0.08][i] + Math.cos(ph) * 0.012 * this.speed;
        f.visible = c < 0.7;
      });
      // the head: looks round at a point, tucks in to curl, bobs when he talks
      let yaw = 0;
      let pitch = this.lookPitch;
      if (this.lookTarget) {
        const a = Math.atan2(this.lookTarget.x - this.pos.x, this.lookTarget.z - this.pos.z);
        yaw = clamp(Math.atan2(Math.sin(a - this.heading), Math.cos(a - this.heading)), -0.9, 0.9);
        pitch = this.lookTarget.pitch ?? pitch;
      }
      this._yaw = damp(this._yaw, yaw, 5, dt);
      this._pitch = damp(this._pitch, pitch, 5, dt);
      const talk = this.talking ? Math.abs(Math.sin(t * 9)) * 0.08 : 0;
      head.rotation.set(-this._pitch + 0.9 * c + talk + this.nod, this._yaw * (1 - c), 0);
      head.position.set(0, -0.035 * c, 0.11 - 0.075 * c);
      nose.position.y = -0.004 + Math.sin(t * (this.talking ? 22 : 7)) * 0.0016;
      // the lids: half down (sleepy) unless something wakes him; a slow blink now and then; shut when curled; the scrunch
      this._blinkT -= dt;
      let lid = this.lidRest;
      if (this._blinkT < 0) {
        lid = 1;
        if (this._blinkT < -0.28) this._blinkT = R(2.5, 6);
      }
      if (this._scrunchT > 0) {
        this._scrunchT -= dt;
        lid = 1;
        this._scrunch = damp(this._scrunch, 1, 14, dt);
      } else this._scrunch = damp(this._scrunch, 0, 8, dt);
      lid = Math.max(lid, c > 0.5 ? 1 : 0);
      this.lidK = damp(this.lidK, lid, 18, dt);
      for (const e of eyes) {
        // (the lid is a cap a little bigger than the bead: turned back behind it, it is open; over the top half, sleepy; over the front, shut)
        e.lid.rotation.x = -Math.PI / 2 + this.lidK * Math.PI;
        e.lid.visible = this.lidK > 0.02;
        e.hi.visible = this.lidK < 0.75;
        // the scrunch: the face screws up round the eyes
        e.pivot.scale.set(1 + 0.25 * this._scrunch, 1 - 0.45 * this._scrunch, 1);
        e.pivot.rotation.z = -e.s * 0.35 * this._scrunch;
      }
      headMesh.scale.set(1 + 0.06 * this._scrunch, 1 - 0.07 * this._scrunch, 1);
    },
  };
  return H;
}
