// Development entry point. Uses the game rig without starting a chapter or accessing a save.
import * as THREE from 'three';
import { CatActor } from './CatActor.js';
import { attachmentError } from './checkSkin.js';
import { DURATIONS, EXPR } from './animate.js';
import { phoebusAppearance, pipAppearance } from './appearance.js';
import { solveTail } from './tailSolve.js';
import { LAYOUT } from '../world/layout.js';
import { CHAPTERS } from '../chapters/index.js';

const stages = [['Phoebus', 1], ...CHAPTERS.map((c) => ['Pip · ' + c.season, c.pip.scale])];
const modes = ['stand', 'sit', 'lie', 'sleep', 'curl', 'flop', 'rim'];
const speeds = { walk: 1.08, trot: 2.4, run: 4.4 };
const poses = [...modes, ...Object.keys(speeds), 'knead', 'blink', ...Object.keys(DURATIONS)];
const el = (id) => document.getElementById(id);
const canvas = document.querySelector('canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene(),
  camera = new THREE.PerspectiveCamera(32, 1, 0.02, 25);
scene.background = new THREE.Color(0xfff7e5);
scene.fog = new THREE.Fog(0xfff7e5, 5, 10);
const key = new THREE.DirectionalLight(0xffebcd, 2.15);
key.position.set(-3, 6, 4);
key.castShadow = true;
key.shadow.mapSize.set(1024, 1024);
key.shadow.normalBias = 0.012;
key.shadow.radius = 3;
const rim = new THREE.DirectionalLight(0xcad9ff, 1.22);
rim.position.set(3, 2, -5);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshLambertMaterial({ color: 0xe2d5bf }));
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(key, rim, new THREE.HemisphereLight(0xfffbf5, 0xdac1a3, 1.53), floor);
const ground = () => 0;
const app = { scene, world: { heightAt: ground } };
const models = [new CatActor(app, phoebusAppearance), new CatActor(app, pipAppearance, { navKey: 'pip' })];
let actor,
  motion,
  paused = false,
  checking = false,
  speed;
function populate(id, labels) {
  for (const label of labels) el(id).add(new Option(label[0].toUpperCase() + label.slice(1), label));
  el(id).onchange = choose;
}
populate(
  'cat',
  stages.map((s) => s[0])
);
populate('pose', poses);
populate('mood', Object.keys(EXPR));
function show(i, pose, expression = 'neutral') {
  actor = models[+!!i];
  for (const a of models) a.root.visible = a === actor;
  if (i) actor.setGrowth(stages[i][1]);
  actor.setPos(0, 0, 0);
  actor.express(expression);
  const anim = actor.anim;
  anim.reset();
  anim.t = anim.phase = anim.run = anim.kneadPh = 0;
  anim.blinkU = 1;
  anim.flick = 0;
  anim.noBlink = anim.noFlick = true;
  motion = pose;
  actor.mode = modes.includes(pose) ? pose : pose === 'knead' || pose === 'rub' ? 'lie' : 'stand';
  speed = actor.fwd = speeds[pose] || 0;
  anim.knead = +(pose === 'knead');
  anim.update(4, speed);
  anim.phase = 0;
  actor.placeRig();
  actor.root.updateMatrixWorld(true);
}
function tick(dt) {
  if (DURATIONS[motion] && !actor.anim.action) actor.anim.play(motion);
  if (motion === 'blink' && !actor.anim.face) actor.anim.perform('slowBlink');
  actor.anim.update(dt, speed);
  actor.placeRig();
  actor.root.updateMatrixWorld(true);
  solveTail(actor, dt, [], ground);
}
function choose() {
  show(el('cat').selectedIndex, el('pose').value, el('mood').value);
  actor.anim.noBlink = actor.anim.noFlick = false;
  tick(0);
}
const focus = new THREE.Vector3(),
  centre = new THREE.Vector3();
function draw() {
  const rad = Math.PI / 180,
    angle = +el('yaw').value * rad,
    pitch = +el('tilt').value * rad;
  const { bodyL, legLen, bodyH } = actor.dims;
  const zoom = +el('zoom').value / 100;
  actor.rig.head.getWorldPosition(focus);
  const mid = legLen + bodyH * (0.59 + 0.42 * actor.anim.sit - 0.48 * actor.anim.lie);
  focus.lerp(centre.set(0, mid, -bodyL * 0.12), THREE.MathUtils.clamp(1.6 - zoom * 0.56, 0, 1));
  const isKitten = actor.navKey === 'pip';
  const fit = isKitten ? 1 + (0.174 - 0.106 * actor.rig.age) * actor.anim.sit : 1;
  const d = (bodyL * Math.max(6.7, 7.86 / camera.aspect) * fit) / zoom;
  camera.position.setFromSphericalCoords(d, Math.PI / 2 - pitch, angle).add(focus);
  camera.lookAt(focus);
  renderer.render(scene, camera);
}
function resize() {
  renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
  camera.aspect = canvas.clientWidth / canvas.clientHeight;
  camera.updateProjectionMatrix();
}
function pause(on) {
  paused = on;
  el('pause').textContent = on ? 'Play' : 'Pause';
}
el('pause').onclick = () => pause(!paused);
el('step').onclick = () => {
  pause(true);
  tick(1 / 60);
};
let px;
canvas.onpointerdown = (e) => {
  canvas.setPointerCapture(e.pointerId);
  px = e.clientX;
};
canvas.onpointermove = (e) => {
  if (!canvas.hasPointerCapture(e.pointerId)) return;
  const yaw = el('yaw');
  yaw.value = ((+yaw.value + (px - e.clientX) * 0.73 + 540) % 360) - 180;
  px = e.clientX;
};
window.addEventListener('resize', resize);
let prev = performance.now();
function loop(t) {
  if (!checking) {
    if (!paused) tick(Math.min(0.05, (t - prev) / 1000));
    draw();
  }
  prev = t;
  requestAnimationFrame(loop);
}
resize();
choose();
requestAnimationFrame(loop);

// Inspect deformed vertices in world space. A single point on the sole
// missed a protruding heel, and an untransformed head missed the kitten's ears.
function surface(mesh) {
  let bottom = Infinity;
  const pos = mesh.geometry.attributes.position,
    e = mesh.matrixWorld.elements;
  const v = new THREE.Vector3();
  for (let j = 0; j < pos.count; j++) {
    mesh.getVertexPosition(j, v);
    bottom = Math.min(bottom, v.x * e[1] + v.y * e[5] + v.z * e[9] + e[13]);
  }
  return bottom;
}
function scan() {
  const r = actor.rig;
  const feet = r.legs.map((l) => surface(l.userData.foot.children[0]));
  // Test the animated coat in the skull's own coordinates. Even a
  // fully extended throat needs a patch tucked under the skull. This
  // catches gaps that can't be seen by a floor or collision check.
  const toSkull = new THREE.Matrix4().copy(r.head.matrixWorld).invert().multiply(r.body.matrixWorld);
  const v = new THREE.Vector3(), headRadius = r.dims.headR;
  let nearest = Infinity;
  const end = r.body.userData.skinVertices;
  for (let i = Math.floor(.63 * end); i < end; i += 3) {
    r.body.getVertexPosition(i, v).applyMatrix4(toSkull);
    v.z -= .3 * headRadius;
    nearest = Math.min(nearest, v.lengthSq());
  }
  const parts = {
    nape: (.79 * headRadius - Math.sqrt(nearest)) * actor.bodyScale,
    paws: Math.min(...feet),
    legs: surface(r.limbs),
    coat: surface(r.body),
    head: Math.min(surface(r.headMesh), surface(r.nose)),
    ears: Math.min(...r.ears.map((ear) => surface(ear.children[0]))),
  };
  const joints = r.legs.map((l) => l.userData.foot.getWorldPosition(new THREE.Vector3()));
  const radius = actor.dims.legR * (1 - 0.109 * r.age);
  parts.separation = Infinity;
  for (let i = 0; i < 4; i++)
    for (let j = i + 1; j < 4; j++) {
      const d = joints[i].clone().sub(joints[j]);
      parts.separation = Math.min(parts.separation, Math.hypot(d.x, d.y * 1.6, d.z * 0.81) - 2 * radius);
    }
  const tail = r.tail[0].parent.children.find((child) => child.isSkinnedMesh);
  parts.tail = surface(tail);
  return parts;
}
async function samplePoses(progress) {
  const rows = [],
    issues = [];
  let lastYield = performance.now();
  for (let i = 0; i < stages.length; i++)
    for (const pose of poses) {
      show(i, pose);
      const duration = DURATIONS[pose] || (pose === 'knead' ? 2 : pose === 'blink' ? 2.6 : 0);
      const fast = ['tailChase', 'hop', 'pounce', 'leap', 'tumble', 'shake', 'rub', 'pat'].includes(pose);
      const trough = i <= 1 && pose === 'rim';
      const distance = i === 0 ? .575 : .305;
      const count = trough ? 72 : speed ? 24 : pose === 'rim' ? 24 : duration ? Math.ceil(duration * (fast ? 24 : 5)) : 1;
      const row = { cat: stages[i][0], pose, count };
      for (let f = 0; f < count; f++) {
        actor.anim.phase = (f * Math.PI * 2) / count;
        if (trough && f >= 24) {
          // Dab for one second, then lower the forepaws on the way
          // back down. Testing the two end poses misses wrist pops.
          if (f === 24) actor.anim.play('pat');
          if (f === 48) actor.mode = 'stand';
          actor.look(0, .24);
          actor.reachRim(distance + .55 * THREE.MathUtils.smoothstep(f, 43, 62));
          tick(1/24);
        } else if (pose === 'rim') {
          if (trough) actor.reachRim(distance);
          actor.look(1.3 * Math.sin(f * Math.PI / 12), .24);
          tick(.12);
        } else tick(duration / count);
        const sample = scan();
        const gap = attachmentError(actor.rig);
        if (!(gap < .00001)) issues.push({ cat: row.cat, pose, frame:f, part:'leg attachment', gap });
        if (trough) {
          const [left, right] = actor.rig.legs;
          const gap = leg => surface(leg.userData.foot.children[0]) - LAYOUT.trough.rim - .045;
          if (f > 0 && f < 24 && Math.max(Math.abs(gap(left)), Math.abs(gap(right))) > .008)
            issues.push({ cat: row.cat, pose, frame: f, part: 'stone contact' });
          if (f === 35 && surface(right.userData.foot.children[0]) > LAYOUT.trough.water)
            issues.push({ cat: row.cat, pose, frame: f, part: 'missed water' });
          if (f >= 48 && Math.max(left.scale.y, right.scale.y) > 1.5)
            issues.push({ cat: row.cat, pose, frame: f, part: 'stretched foreleg' });
        }
        for (const [part, value] of Object.entries(sample)) {
          const m = value / actor.bodyScale;
          if (!Number.isFinite(m) || m < (row[part] ?? Infinity)) row[part] = m;
        }
      }
      for (const part of ['head', 'ears', 'coat', 'paws', 'legs', 'separation', 'tail', 'nape']) {
        if (!Number.isFinite(row[part]) || row[part] < -0.005)
          issues.push({ cat: row.cat, pose, part, depth: +(-row[part]).toFixed(4) });
      }
      rows.push(row);
      if (performance.now() - lastYield > 75) {
        progress?.(rows.length, poses.length * stages.length);
        await new Promise((resolve) => setTimeout(resolve, 0));
        lastYield = performance.now();
      }
    }
  return { rows, issues, frames: rows.reduce((n, r) => n + r.count, 0) };
}
async function check(progress) {
  if (checking) throw new Error('A pose check is already running');
  const controls = document.querySelectorAll('button, select, input');
  checking = true;
  for (const input of controls) input.disabled = true;
  try {
    return await samplePoses(progress);
  } finally {
    checking = false;
    for (const input of controls) input.disabled = false;
    choose();
  }
}
window.checkPoses = check;
el('check').onclick = async () => {
  const report = el('report');
  report.textContent = 'Checking the coat, paws, legs, ears and face…';
  await new Promise((resolve) => setTimeout(resolve, 50));
  const { frames, issues } = await check((n, total) => {
    report.textContent = 'Checking pose ' + n + ' of ' + total + '…';
  });
  report.textContent =
    frames + ' frames · ' + (issues.length ? issues.length + ' contacts to inspect' : 'Neck, floor clearance and paw spacing passed');
  for (const issue of issues) {
    const line = document.createElement('p');
    const at = issue.frame == null ? issue.depth : 'frame ' + issue.frame;
    line.textContent = [issue.cat, issue.pose, issue.part, at].join(' · ');
    report.append(line);
  }
};
