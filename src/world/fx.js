import * as THREE from 'three';
import { unit } from '../util/geo.js';

/** Pool of small water droplets (one InstancedMesh). */
export class Droplets {
  constructor(scene, count = 520) {
    this.count = count;
    this.mesh = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(1, 0), // (a droplet is a few pixels: 8 triangles are plenty)
      new THREE.MeshBasicMaterial({ color: 0xcdeeff, transparent: true, opacity: 0.85 }),
      count
    );
    this.mesh.frustumCulled = false;
    this.mesh.visible = false; // nothing is drawn until something is emitted
    this.p = new Float32Array(count * 3);
    this.v = new Float32Array(count * 3);
    this.age = new Float32Array(count).fill(99);
    this.life = new Float32Array(count).fill(0);
    this.size = new Float32Array(count).fill(0.05);
    this.next = 0;
    this.dummy = new THREE.Object3D();
    scene.add(this.mesh);
    this.zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < count; i++) this.mesh.setMatrixAt(i, this.zero);
  }

  emit(x, y, z, vx, vy, vz, life, size = 0.05) {
    const i = this.next;
    this.next = (this.next + 1) % this.count;
    this.p[i * 3] = x; this.p[i * 3 + 1] = y; this.p[i * 3 + 2] = z;
    this.v[i * 3] = vx; this.v[i * 3 + 1] = vy; this.v[i * 3 + 2] = vz;
    this.age[i] = 0;
    this.life[i] = life;
    this.size[i] = size;
    this.mesh.visible = true;
  }

  /** burst of spray in all horizontal directions (wet-cat shake) */
  spray(x, y, z, n = 24) {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 1.2 + Math.random() * 2.4;
      this.emit(x, y + Math.random() * 0.3, z, Math.cos(a) * sp, 0.8 + Math.random() * 1.6, Math.sin(a) * sp, 0.7, 0.04 + Math.random() * 0.03);
    }
  }

  update(dt) {
    if (!this.mesh.visible) return;
    const d = this.dummy;
    let dirty = false;
    let alive = false;
    for (let i = 0; i < this.count; i++) {
      if (this.age[i] >= this.life[i]) {
        if (this.age[i] < 90) {
          this.mesh.setMatrixAt(i, this.zero);
          this.age[i] = 99;
          dirty = true;
        }
        continue;
      }
      alive = true;
      this.age[i] += dt;
      const b = i * 3;
      this.v[b + 1] -= 9.8 * dt;
      this.p[b] += this.v[b] * dt;
      this.p[b + 1] += this.v[b + 1] * dt;
      this.p[b + 2] += this.v[b + 2] * dt;
      if (this.p[b + 1] < 0.03) {
        this.age[i] = this.life[i];
        continue;
      }
      d.position.set(this.p[b], this.p[b + 1], this.p[b + 2]);
      d.scale.setScalar(this.size[i]);
      d.updateMatrix();
      this.mesh.setMatrixAt(i, d.matrix);
      dirty = true;
    }
    if (dirty) this.mesh.instanceMatrix.needsUpdate = true;
    if (!alive && !dirty) this.mesh.visible = false;
  }
}

function pawTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 6, 64, 64, 62);
  gr.addColorStop(0, 'rgba(255,244,170,0.85)');
  gr.addColorStop(0.6, 'rgba(255,214,110,0.45)');
  gr.addColorStop(1, 'rgba(255,200,90,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = '#fff5ce';
  g.lineWidth = 2;
  g.beginPath();
  g.arc(64,64,48,0,Math.PI*2);
  g.stroke();
  g.shadowColor = '#854714';
  g.shadowBlur = 5;
  g.shadowOffsetY = 2;
  g.fillStyle = '#fffbea';
  g.beginPath();
  g.moveTo(64,59);
  g.bezierCurveTo(50,59,30,97,54,90);
  g.quadraticCurveTo(64,86,74,90);
  g.bezierCurveTo(98,97,78,59,64,59);
  g.fill();
  for (const [x, y, r] of [[40, 54, 7.5], [54, 40, 8], [74, 40, 8], [88, 54, 7.5]]) {
    g.beginPath();
    g.ellipse(x, y, r * 0.85, r * 1.1, 0, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Soft glowing paw print + faint light column marking the current goal. */
export class GoalMarker {
  constructor(scene, game) {
    this.game = game;
    this.group = new THREE.Group();
    const paw = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 1.5),
      new THREE.MeshBasicMaterial({ map: pawTexture(), transparent: true, depthWrite: false })
    );
    paw.rotation.x = -Math.PI / 2;
    paw.position.y = 0.06;
    paw.renderOrder = 5;
    this.paw = paw;
    const col = document.createElement('canvas');
    col.width = 4;
    col.height = 64;
    const g = col.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, 64);
    gr.addColorStop(0, 'rgba(255,240,170,0)');
    gr.addColorStop(1, 'rgba(255,240,170,0.9)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 4, 64);
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.25, 0.45, 1.8, 14, 1, true),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(col), transparent: true, opacity: 0.052, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
    );
    beam.position.y = 0.9;
    beam.renderOrder = 5;
    this.group.add(paw, beam);
    this.group.visible = false;
    this.t = 0;
    this.pos = null;
    scene.add(this.group);
  }
  set(x, z) {
    this.pos = x === null ? null : { x, z };
    if (this.pos) this.group.position.set(x, this.game ? this.game.world.heightAt(x,z) : 0, z);
    this.group.visible = !!this.pos;
    this.deferred = null;
    if (this.game?.ui) this.game.ui.hint.disabled = true;
  }
  // Keep the destination for navigation but suppress both its glint and
  // its hit area while the player has a chance to find another solution.
  defer(seconds, prompt, ready, seat) {
    if (!this.pos) return;
    this.deferred = { seconds, prompt, ready, seat };
    this.group.visible = false;
    this.game.ui.hint.disabled = false;
  }
  reveal() {
    if (!this.deferred) return;
    const { prompt } = this.deferred;
    this.deferred = null;
    this.group.visible = !!this.pos;
    this.game.ui.hint.disabled = true;
    if (prompt) this.game.ui.setHint(prompt);
  }
  update(dt) {
    this.t += dt;
    if (!this.pos) return;
    if (this.deferred) {
      const g = this.game;
      if (g.mode !== 'play' || g.ui.book.isOpen || g.verbs.isOpen || g.ui.dialogue.visible) return;
      if (!g.input.order && !g.input.gest && !g.habits.returning) this.deferred.seconds -= dt;
      if (this.deferred.seconds <= 0 || this.deferred.ready?.()) this.reveal();
    }
    const s = 1 + Math.sin(this.t * 3) * 0.08;
    this.paw.scale.set(s, s, 1);
    this.paw.rotation.z = Math.sin(this.t * 1.1) * 0.12;
  }
}

/** Brief soft ripple where the player tapped. */
export class TapRipples {
  constructor(scene) {
    this.items = [];
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(
        new THREE.RingGeometry(0.62, 1, 32),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide })
      );
      m.rotation.x = -Math.PI / 2;
      m.visible = false;
      m.renderOrder = 5;
      scene.add(m);
      this.items.push({ m, t: 1 });
    }
    this.k = 0;
  }
  spawn(x, z) {
    const it = this.items[this.k++ % this.items.length];
    it.t = 0;
    it.m.position.set(x, 0.07, z);
    it.m.visible = true;
  }
  update(dt) {
    for (const it of this.items) {
      if (it.t >= 1) continue;
      it.t += dt / 0.6;
      const u = Math.min(1, it.t);
      it.m.scale.setScalar(0.2 + u * 0.7);
      it.m.material.opacity = (1 - u) * 0.6;
      if (u >= 1) it.m.visible = false;
    }
  }
}

function zTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.font = 'bold 48px Nunito, system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 6;
  g.strokeStyle = 'rgba(60,70,120,0.7)';
  g.strokeText('z', 32, 34);
  g.fillStyle = '#ffffff';
  g.fillText('z', 32, 34);
  return new THREE.CanvasTexture(c);
}

/** Floating "z" sprites above a sleeping cat. */
export class Zzz {
  constructor(scene) {
    this.sprites = [];
    const tex = zTexture();
    for (let i = 0; i < 3; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0 }));
      s.scale.setScalar(0.3);
      s.renderOrder = 6;
      scene.add(s);
      this.sprites.push(s);
    }
    this.on = false;
    this.target = null; // () => THREE.Vector3
    this.t = 0;
  }
  start(getPos) {
    this.on = true;
    this.target = getPos;
  }
  stop() {
    this.on = false;
  }
  update(dt) {
    this.t += dt;
    for (let i = 0; i < 3; i++) {
      const s = this.sprites[i];
      if (!this.on || !this.target) {
        s.material.opacity = Math.max(0, s.material.opacity - dt * 2);
        continue;
      }
      const u = (this.t * 0.35 + i / 3) % 1;
      const p = this.target();
      s.position.set(p.x + 0.15 + u * 0.4 + Math.sin(u * 6 + i) * 0.05, p.y + u * 0.9, p.z);
      s.scale.setScalar(0.18 + u * 0.22);
      s.material.opacity = Math.sin(u * Math.PI) * 0.95;
    }
  }
}

/** Soft ring at the tapped destination (the snapped spot), shrinking as Phoebus arrives. */
export class DestMarker {
  constructor(scene, game) {
    this.game = game;
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    g.shadowColor = '#69331a99';
    g.shadowBlur = 4;
    g.strokeStyle = '#fff3b8';
    g.lineWidth = 3;
    g.lineCap = 'round';
    g.translate(64,64);
    for(let k=0;k<4;k++) {
      g.rotate(Math.PI/2);
      g.beginPath();
      g.arc(0,0,45,.17,Math.PI/2-.17);
      g.stroke();
      g.fillStyle = '#fffbd9';
      g.beginPath();
      g.moveTo(45,-7);
      g.quadraticCurveTo(46,0,53,0);
      g.quadraticCurveTo(46,0,45,7);
      g.quadraticCurveTo(44,0,37,0);
      g.quadraticCurveTo(44,0,45,-7);
      g.fill();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 })
    );
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.renderOrder = 6;
    this.mesh.visible = false;
    scene.add(this.mesh);
    this.pos = null;
    this.alpha = 0;
    this.target = 0;
    this.d0 = 1;
    this.t = 0;
  }
  set(x, z) {
    this.pos = { x, z };
    this.mesh.position.set(x, this.game.world.heightAt(x,z) + 0.048, z);
    this.d0 = Math.max(1.2, Math.hypot(x - this.game.player.pos.x, z - this.game.player.pos.z));
    this.target = 1;
    this.alpha = Math.max(this.alpha, 0.72);
    this.mesh.visible = true;
    this.t = 0;
  }
  arrive() {
    this.target = 0;
  }
  clear() {
    this.target = 0;
    this.pos = null;
  }
  update(dt) {
    this.t += dt;
    this.alpha += (this.target - this.alpha) * Math.min(1, dt * (this.target ? 10 : 5));
    if (this.alpha < 0.01 && !this.target) this.mesh.visible = false;
    if (!this.pos) return;
    const P = this.game.player.pos;
    const d = Math.hypot(this.pos.x - P.x, this.pos.z - P.z);
    const s = 0.45 + 0.73 * Math.min(1, d / Math.min(this.d0, 4));
    const pulse = 1 + Math.sin(this.t * 6) * 0.04;
    this.mesh.scale.setScalar(s * pulse);
    this.mesh.material.opacity = 0.85 * this.alpha;
  }
}
