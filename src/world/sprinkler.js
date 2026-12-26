import * as THREE from 'three';
import { GeoBatch, lambert, cyl, unit, angDiff, clamp } from '../util/geo.js';
import { LAYOUT as L } from './layout.js';

/** Oscillating lawn sprinkler: pooled droplets arcing out, with an analytic "is it wet here" test. */
export class Sprinkler {
  constructor(scene, droplets) {
    this.droplets = droplets;
    this.on = false;
    this.squash = 0; // 0..1: the head sinks into its base (a cat sits on it)
    this.droop = 0; // 0..1: the head nods down (it has run out of water)
    this.level = 0; // 0..1 spray strength (winds down)
    this.time = 0;
    this.acc = 0;
    const S = L.sprinkler;
    this.x = S.x;
    this.z = S.z;

    const b = new GeoBatch();
    // Enamel rim, rubber foot and recessed brass fitting.
    b.add(cyl(.482,.491,.035,28),0x364450,[0,.018,0]);
    b.add(cyl(.461,.493,.056,28),0xdc5732,[0,.061,0]);
    b.add(cyl(.425,.461,.022,28),0xffad55,[0,.098,0]);
    b.add(cyl(.37,.383,.017,28),0xe66e35,[0,.115,0]);
    b.add(cyl(.146,.185,.034,14),0x9d402a,[0,.133,0]);
    b.add(cyl(.123,.124,.04,14),0xe4ab58,[0,.161,0]);
    for (let i=0;i<6;i++) {
      const a = i*Math.PI/3;
      b.add(unit.cyl6,0xfdd27b,[.326*Math.cos(a),.125,.326*Math.sin(a)],undefined,[.019,.012,.019]);
    }
    this.base = b.mesh(lambert(), { cast: true });
    this.base.position.set(S.x, 0, S.z);
    scene.add(this.base);

    const hb = new GeoBatch();
    hb.add(cyl(0.05, 0.05, 0.3, 6), 0x555c66, [0, 0.15, 0]);
    hb.add(cyl(.112,.117,.14,14),0x257c91,[0,.34,0]);
    hb.add(cyl(.093,.119,.04,14),0x75c6c1,[0,.43,0]);
    hb.add(cyl(.049,.05,.013,8),0xeebe70,[0,.456,0]);
    const along = [0,0,-Math.PI/2];
    hb.add(cyl(.046,.059,.421,10),0x499aa2,[.231,.38,0],along);
    for (const u of [.125,.41,.475]) hb.add(cyl(.061,.061,.032,10),0xf5c066,[u,.38,0],along);
    hb.add(cyl(.035,.035,.015,10),0x28394e,[.49,.38,0],along);
    this.head = hb.mesh(lambert(), { cast: true });
    this.head.position.set(S.x, 0, S.z);
    scene.add(this.head);

    // darker swept fan (the region the jet wipes) and a bright moving wedge
    this.fan = new THREE.Mesh(
      new THREE.CircleGeometry(L.jetReach, 48),
      new THREE.MeshBasicMaterial({ color: 0x2c6a4a, transparent: true, opacity: 0, depthWrite: false })
    );
    this.fan.rotation.x = -Math.PI / 2;
    this.fan.position.set(S.x, 0.035, S.z);
    this.fan.renderOrder = 1;
    scene.add(this.fan);
    const w = 0.13;
    this.wedge = new THREE.Mesh(
      new THREE.CircleGeometry(L.jetReach, 10, -w, w * 2),
      new THREE.MeshBasicMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0, depthWrite: false })
    );
    this.wedge.rotation.order = 'YXZ';
    this.wedge.rotation.x = -Math.PI / 2;
    this.wedge.position.set(S.x, 0.045, S.z);
    this.wedge.renderOrder = 2;
    scene.add(this.wedge);
  }

  /**
   * Jet direction (radians in the x/z plane). It wipes a half turn through the near side (left to right),
   * dwells at the right edge, wipes back through the far side, dwells at the left edge, and repeats.
   * Dwell gives a long, readable gap on the opposite side to dash through.
   */
  phi(t = this.time) {
    const h = L.jetPeriod / 2;
    const k = Math.floor(t / h);
    const u = (t - k * h) / h;
    const dwell = L.jetDwell;
    const x = clamp((u - dwell) / (1 - dwell), 0, 1);
    const e = x * x * (3 - 2 * x);
    return Math.PI + Math.PI * (k + e);
  }

  start() {
    this.on = true;
  }
  stop() {
    this.on = false;
  }

  /** Would a cat standing at (x,z) be sprayed `tau` seconds from now? */
  isWet(x, z, tau = 0) {
    if (this.level < 0.3) return false;
    const dx = x - this.x;
    const dz = z - this.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.9 || d > L.jetReach) return false;
    const delay = 0.7 * (d / L.jetReach);
    const diff = Math.abs(angDiff(Math.atan2(dz, dx), this.phi(this.time + tau - delay)));
    return diff < 0.1 + 0.3 / d;
  }

  update(dt) {
    this.level += ((this.on ? 1 : 0) - this.level) * Math.min(1, dt * (this.on ? 3 : 1.6));
    if (this.level < 0.02 && !this.on) this.level = 0;
    if (this.level > 0) this.time += dt;
    const ph = this.phi();
    this.head.rotation.y = -ph;
    this.head.scale.y = Math.max(0.03, 1 - this.squash * 0.97);
    this.head.rotation.z = -this.droop * 0.5;
    this.fan.material.opacity = 0.14 * this.level;
    this.wedge.rotation.y = -ph;
    this.wedge.material.opacity = 0.2 * this.level;
    if (this.level > 0.05) {
      this.acc += dt * 150 * this.level;
      while (this.acc >= 1) {
        this.acc -= 1;
        const a = ph + (Math.random() - 0.5) * 0.07;
        const vy = 4.0 + Math.random() * 0.5;
        const T = (2 * vy) / 9.8;
        const range = L.jetReach * (0.45 + 0.55 * Math.pow(Math.random(), 0.45));
        const vh = range / T;
        this.droplets.emit(this.x + Math.cos(a) * 0.45, 0.4, this.z + Math.sin(a) * 0.45, Math.cos(a) * vh, vy, Math.sin(a) * vh, T + 0.05, 0.045);
      }
    }
  }
}
