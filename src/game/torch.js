import * as THREE from 'three';
import { GeoBatch, lambert, unit, cyl } from '../util/geo.js';

const PI = Math.PI;

/**
 * THE TORCH (Autumn, after dark). The human carries it in the left hand, low, in front of the hips; a warm cone of light sweeps the
 * ground ahead (a little to and fro, the way a torch does in a hand that is walking), and that pool of light is what makes the dark
 * garden readable. One SpotLight, the only extra shadow-casting light in the game; a soft additive cone shows the beam in the air.
 *
 *   torch.hold(on)          in the human's hand (on) or put away
 *   torch.aimAt(x, z, y)    where the beam points (the ground ahead; the sweep is added on top). aimAt(null) lets it follow the walk
 *   torch.sweep             0..1 how much it wanders (0 = held still on its point)
 *   torch.level             0..1 the light (eases): 0 off
 *   torch.update(dt)        every frame (main loop)
 */
export function createTorch(g) {
  const { scene } = g;
  const H = g.human;
  const root = new THREE.Group();
  root.visible = false;
  scene.add(root);
  // the torch itself: a dark barrel, a wider head with a bright lens, along +z
  const b = new GeoBatch();
  b.add(cyl(0.03, 0.026, 0.19, 14), 0x2b3440, [0, 0, -0.02], [PI / 2, 0, 0]);
  b.add(cyl(0.046, 0.032, 0.07, 16), 0x3a4654, [0, 0, 0.1], [PI / 2, 0, 0]);
  b.add(unit.sphereLo, 0xd9a03a, [0, 0.03, -0.02], [0, 0, 0], [0.012, 0.008, 0.02]); // the switch
  const body = b.mesh(lambert(), { cast: false, receive: false });
  root.add(body);
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.04, 20), new THREE.MeshBasicMaterial({ color: 0xfff1cc }));
  lens.position.z = 0.136;
  root.add(lens);
  // a glow round the lens (seen from the front: the torch pointed at you is bright)
  const glowTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d');
    const gr = x.createRadialGradient(32, 32, 2, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,240,200,1)');
    gr.addColorStop(0.3, 'rgba(255,220,160,0.45)');
    gr.addColorStop(1, 'rgba(255,200,140,0)');
    x.fillStyle = gr;
    x.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.8 }));
  glow.scale.setScalar(0.15);
  glow.position.z = 0.15;
  root.add(glow);

  // the light
  const spot = new THREE.SpotLight(0xffe0a8, 0, 13, 0.4, 0.6, 1.6);
  spot.castShadow = true;
  spot.shadow.mapSize.set(512, 512);
  spot.shadow.bias = -0.0008;
  spot.shadow.normalBias = 0.03;
  spot.shadow.radius = 3;
  spot.shadow.camera.near = 0.15;
  spot.shadow.camera.far = 13;
  spot.visible = false;
  scene.add(spot, spot.target);

  // the beam in the air: a long soft cone, brightest at the torch, gone by the far end
  const beamTex = (() => {
    const c = document.createElement('canvas');
    c.width = 4;
    c.height = 64;
    const x = c.getContext('2d');
    const gr = x.createLinearGradient(0, 0, 0, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); // (the apex end of the cone: the torch)
    gr.addColorStop(0.4, 'rgba(255,255,255,0.35)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = gr;
    x.fillRect(0, 0, 4, 64);
    return new THREE.CanvasTexture(c);
  })();
  const coneGeo = new THREE.ConeGeometry(1, 1, 28, 1, true);
  coneGeo.translate(0, -0.5, 0); // (the apex at the origin)
  coneGeo.rotateX(-PI / 2); // (opening along +z)
  const beam = new THREE.Mesh(coneGeo, new THREE.MeshBasicMaterial({ color: 0xffdca0, alphaMap: beamTex, transparent: true, opacity: 0.0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false }));
  beam.name = 'decor'; // (light in the air: never scenery that hides a cat)
  beam.renderOrder = 5;
  beam.frustumCulled = false;
  scene.add(beam);
  beam.visible = false;

  const _v = new THREE.Vector3();
  const _a = new THREE.Vector3();
  const T = {
    root,
    spot,
    beam,
    held: false,
    level: 0,
    goal: 0,
    sweep: 1,
    aim: null, // { x, y, z } or null: ahead of the walk
    intensity: 24,
    hold(on) {
      T.held = on;
      root.visible = on;
      if (!on) {
        T.goal = 0;
        T.level = 0;
        spot.visible = false;
        spot.intensity = 0;
        beam.visible = false;
        H.hand.hide(-1);
      }
    },
    /** the light on (eases up) or off */
    on(v = true) {
      T.goal = v ? 1 : 0;
    },
    aimAt(x, z, y = 0) {
      T.aim = x === null ? null : { x, y, z };
    },
    /** (tests) where the middle of the pool is */
    pool: new THREE.Vector3(),
    /** lend the light to a scene that needs one more lamp (Autumn's moon through the shed window) and take it back: while lent, the
     * torch leaves it alone; given back, it is the torch's again (its colour and shape put back, and off) */
    lent: false,
    lend(on) {
      T.lent = on;
      if (!on) {
        spot.color.setHex(0xffe0a8);
        spot.angle = 0.4;
        spot.penumbra = 0.6;
        spot.intensity = 0;
        spot.visible = false;
      }
    },
    update(dt) {
      if (T.lent) {
        beam.visible = false;
        root.visible = false;
        return;
      }
      root.visible = T.held;
      if (!T.held || !H.shown) {
        if (beam.visible) beam.visible = false;
        if (spot.visible) spot.visible = false;
        return;
      }
      T.level += (T.goal - T.level) * Math.min(1, dt * 5);
      const hd = H.pos.heading;
      const fx = Math.sin(hd);
      const fz = Math.cos(hd);
      const lx = -Math.cos(hd); // (the human's left)
      const lz = Math.sin(hd);
      const K = H.k || 1;
      // the hand: low in front of the left hip, swinging a little with the walk
      const sw = Math.sin(g.time * 5.2) * 0.03 * Math.min(1, H.speed);
      const hx = H.pos.x + (fx * (0.4 + sw) + lx * 0.22) * K;
      const hz = H.pos.z + (fz * (0.4 + sw) + lz * 0.22) * K;
      const hy = (H.pelvisPos ? H.pelvisPos.y : 1.17) - 0.22 * K;
      H.hand.reach(hx, hy, hz, { side: -1, curl: 0.75, speed: 9 });
      // the aim: its point, or a little ahead of the walk; and the sweep on top
      let ax;
      let az;
      let ay = 0;
      if (T.aim) {
        ax = T.aim.x;
        az = T.aim.z;
        ay = T.aim.y;
      } else {
        ax = H.pos.x + fx * 2.6;
        az = H.pos.z + fz * 2.6;
      }
      const s = T.sweep * (Math.sin(g.time * 0.9) * 0.45 + Math.sin(g.time * 2.1 + 1) * 0.12);
      ax += lx * s;
      az += lz * s;
      // the torch at the hand, pointing at the aim
      const arm = H.debugArms[0];
      if (arm && arm.g.visible) arm.hand.getWorldPosition(_v);
      else _v.set(hx, hy, hz);
      root.position.set(_v.x + fx * 0.03, _v.y + 0.02, _v.z + fz * 0.03);
      _a.set(ax, ay, az);
      root.lookAt(_a);
      // the light from the lens
      lens.getWorldPosition(_v);
      spot.position.copy(_v);
      spot.target.position.copy(_a);
      spot.target.updateMatrixWorld();
      // (the pool of light keeps one brightness however near it is: close up, a full-strength torch turns a black cat grey)
      const dA = _v.distanceTo(_a);
      spot.intensity = T.intensity * T.level * Math.min(1, Math.max(0.2, Math.pow(dA / 3.2, 1.6)));
      spot.visible = T.level > 0.02;
      T.pool.copy(_a);
      // the beam: from the lens to just short of the ground, as wide as the light
      const len = Math.max(0.5, _v.distanceTo(_a) * 0.92);
      const r = Math.tan(spot.angle) * len * 0.85;
      beam.position.copy(_v);
      beam.lookAt(_a);
      beam.scale.set(r, r, len);
      beam.material.opacity = 0.16 * T.level;
      beam.visible = T.level > 0.02 && T.showBeam !== false; // (showBeam false: the light without the cone in the air, for a close shot it would cross)
      glow.material.opacity = 0.85 * T.level;
      lens.material.color.setRGB(0.55 + 0.45 * T.level, 0.52 + 0.43 * T.level, 0.45 + 0.35 * T.level);
    },
    reset() {
      T.intensity = 24;
      if (T.lent) T.lend(false);
      T.hold(false);
      T.aim = null;
      T.sweep = 1;
      T.showBeam = true;
    },
  };
  return T;
}
