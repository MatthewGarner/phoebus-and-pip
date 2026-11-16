import * as THREE from 'three';
import { lambert, mulberry, unit } from '../util/geo.js';
import { geoOf, texOf } from './art.js';

/**
 * Small living specks (Summer): bees that hang round flowers, butterflies that drift across the lawn, and soft steam.
 * Each is one draw call. They are decoration: they never block, and nothing reacts to them (except the odd cat, in a moment).
 */

/** bees: each loops round one of `anchors` ({x,y,z,r}) on a lazy, bobbing path */
export class Bees {
  constructor(scene, anchors, count = 16, seed = 5) {
    const rng = mulberry(seed);
    this.anchors = anchors;
    const geo = geoOf((b) => {
      // a little striped bean with two wing smudges
      b.addFn(unit.sphereTiny, (x, y, z, c) => c.setHex(Math.sin(z * 9) > 0.1 ? 0x2a2218 : 0xf3c63a), [0, 0, 0], [0, 0, 0], [0.032, 0.03, 0.05]);
      b.add(new THREE.IcosahedronGeometry(1, 0), 0xf4f8ff, [0.03, 0.03, 0], [0, 0, 0.4], [0.03, 0.006, 0.022]);
      b.add(new THREE.IcosahedronGeometry(1, 0), 0xf4f8ff, [-0.03, 0.03, 0], [0, 0, -0.4], [0.03, 0.006, 0.022]);
    });
    this.mesh = new THREE.InstancedMesh(geo, lambert(), count);
    this.mesh.frustumCulled = false;
    this.items = [];
    for (let i = 0; i < count; i++) {
      this.items.push({ a: anchors[i % anchors.length], ph: rng() * 6.28, sp: 0.7 + rng() * 0.9, rr: 0.5 + rng() * 0.7, hy: 0.15 + rng() * 0.35, tilt: rng() });
    }
    this.dummy = new THREE.Object3D();
    this.t = 0;
    scene.add(this.mesh);
    this.update(0);
  }

  update(dt) {
    this.t += dt;
    const d = this.dummy;
    this.items.forEach((it, i) => {
      const a = it.a;
      const th = this.t * it.sp + it.ph;
      const rr = a.r * it.rr;
      const x = a.x + Math.cos(th) * rr + Math.sin(th * 2.3) * 0.12;
      const z = a.z + Math.sin(th * 1.3) * rr * 0.8;
      const y = a.y + it.hy + Math.sin(th * 3.1) * 0.08;
      d.position.set(x, y, z);
      d.rotation.set(0, Math.atan2(-Math.sin(th) * rr, Math.cos(th * 1.3) * rr) + Math.PI / 2, Math.sin(th * 9) * 0.25);
      d.updateMatrix();
      this.mesh.setMatrixAt(i, d.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** butterflies: wander over a rectangle, wings flapping (the wingspan breathes in and out) */
export class Butterflies {
  constructor(scene, rect, colours = [0xffffff, 0xfff1a8, 0xf4f4ff], count = 3, seed = 9) {
    const rng = mulberry(seed);
    this.rect = rect;
    const geo = geoOf((b) => {
      for (const s of [-1, 1]) {
        b.add(new THREE.IcosahedronGeometry(1, 1), 0xffffff, [s * 0.05, 0, -0.01], [0, s * 0.3, 0], [0.058, 0.004, 0.045]);
      }
      b.add(new THREE.IcosahedronGeometry(1, 0), 0x4a4038, [0, 0, 0], [0, 0, 0], [0.008, 0.01, 0.04]);
    });
    this.mesh = new THREE.InstancedMesh(geo, lambert(), count);
    this.mesh.frustumCulled = false;
    this.items = [];
    for (let i = 0; i < count; i++) {
      this.items.push({ ph: rng() * 6.28, sx: 0.12 + rng() * 0.1, sz: 0.1 + rng() * 0.08, fl: 11 + rng() * 4, hy: 0.7 + rng() * 0.7 });
      this.mesh.setColorAt(i, new THREE.Color(colours[i % colours.length]));
    }
    this.dummy = new THREE.Object3D();
    this.t = 0;
    scene.add(this.mesh);
    this.update(0);
  }

  update(dt) {
    this.t += dt;
    const R = this.rect;
    const d = this.dummy;
    this.items.forEach((it, i) => {
      const x = (R.x0 + R.x1) / 2 + Math.sin(this.t * it.sx + it.ph) * (R.x1 - R.x0) * 0.46;
      const z = (R.z0 + R.z1) / 2 + Math.sin(this.t * it.sz + it.ph * 1.7) * (R.z1 - R.z0) * 0.46;
      const dx = Math.cos(this.t * it.sx + it.ph) * it.sx;
      const dz = Math.cos(this.t * it.sz + it.ph * 1.7) * it.sz * 1.3;
      d.position.set(x, it.hy + Math.sin(this.t * 1.7 + it.ph) * 0.18, z);
      d.rotation.set(0, Math.atan2(dx, dz), Math.sin(this.t * 2 + it.ph) * 0.2);
      const flap = Math.abs(Math.cos(this.t * it.fl + it.ph));
      d.scale.set(0.35 + 0.65 * flap, 1, 1);
      d.updateMatrix();
      this.mesh.setMatrixAt(i, d.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** soft rising steam over a point (the compost heap): puffs grow, drift and fade */
export class Steam {
  constructor(scene, x, y, z, { count = 14, spread = 0.5, rise = 1.3, size = 0.9 } = {}) {
    this.count = count;
    this.p = { x, y, z };
    this.rise = rise;
    this.spread = spread;
    this.level = 0.5; // 0 none .. 1 a lot
    const tex = texOf(64, 64, (g) => {
      const gr = g.createRadialGradient(32, 32, 1, 32, 32, 31);
      gr.addColorStop(0, 'rgba(255,255,255,0.55)');
      gr.addColorStop(0.5, 'rgba(255,255,255,0.22)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, 64, 64);
    }, { aniso: 1 });
    const geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(count * 3);
    this.age = new Float32Array(count);
    this.seed = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      this.age[i] = i / count;
      this.seed[i] = Math.random() * 6.28;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('aAge', new THREE.BufferAttribute(this.age, 1));
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uTex: { value: tex }, uSize: { value: size * 260 }, uLevel: { value: 0.5 } },
      vertexShader: `
        attribute float aAge; varying float vA; uniform float uSize;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          float s = 0.5 + aAge * 1.3;
          gl_PointSize = uSize * s / -mv.z;
          vA = sin(aAge * 3.14159);
        }`,
      fragmentShader: `
        uniform sampler2D uTex; uniform float uLevel; varying float vA;
        void main() { vec4 t = texture2D(uTex, gl_PointCoord); gl_FragColor = vec4(t.rgb, t.a * vA * uLevel); }`,
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 4;
    scene.add(this.points);
  }

  update(dt) {
    this.mat.uniforms.uLevel.value = this.level;
    if (this.level <= 0.01) {
      this.points.visible = false;
      return;
    }
    this.points.visible = true;
    for (let i = 0; i < this.count; i++) {
      let a = this.age[i] + dt * 0.28;
      if (a > 1) {
        a -= 1;
        this.seed[i] = Math.random() * 6.28;
      }
      this.age[i] = a;
      const s = this.seed[i];
      this.pos[i * 3] = this.p.x + Math.cos(s) * this.spread * (0.4 + a * 0.6) + Math.sin(a * 5 + s) * 0.1;
      this.pos[i * 3 + 1] = this.p.y + a * this.rise;
      this.pos[i * 3 + 2] = this.p.z + Math.sin(s * 1.7) * this.spread * (0.4 + a * 0.6);
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.aAge.needsUpdate = true;
  }
}
