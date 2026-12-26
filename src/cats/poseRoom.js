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
  const radius = actor.dims.legR;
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
// Even a watertight sleeve can fold its fur back through itself. At
// full stride check the inner elbow up to the edge of the bib.
function forelegFold(rig) {
  const { rows, cols, at } = rig.limbs.userData.grid;
  const n = rig.limbs.geometry.attributes.normal;
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  for (let leg=0; leg<2; leg++) {
    const inner = cols*(leg ? .75 : .25);
    for (let j=inner-3; j<=inner+3; j++) {
      for (let i=Math.ceil(rows*.46); i<rows*.85; i++) {
        a.fromBufferAttribute(n,at(i,j,leg));
        b.fromBufferAttribute(n,at(i+1,j,leg));
        if (a.dot(b)<0) return true;
      }
    }
  }
  return false;
}
// Sampling a cycle with a stationary root cannot catch a planted paw
// skating across the lawn. Carry the root through a walk, a pivot and
// a bound, using the same contact pass as a tap-to-walk order.
function travel(i, issues) {
  show(i,'stand');
  const { rig, anim, footing, pos } = actor;
  const row = { cat:stages[i][0], pose:'travel', count:150, slip:0, support:0, separation:Infinity };
  const last = [null,null,null,null];
  // Growth lengthens Pip's legs faster than her paws widen. Use the
  // rendered paw radius here, as in the stationary separation check.
  const radius = actor.dims.legR;
  const dt = 1/60;
  for (let f=0;f<row.count;f++) {
    const turn = f>=50 && f<78 ? 6 : 0;
    const speed = actor.fwd = f<50 ? 1.12 : turn ? 0 : f<114 ? 2.8 : 4.7;
    actor.heading += turn*dt;
    pos.x += Math.sin(actor.heading)*speed*dt;
    pos.z += Math.cos(actor.heading)*speed*dt;
    anim.corner = THREE.MathUtils.damp(anim.corner,turn ? 1 : 0,8,dt);
    anim.update(dt,speed,turn);
    footing.begin(actor);
    actor.placeRig();
    rig.root.updateMatrixWorld(true);
    // Scale creep can hide inside a perfect ground contact: the sole
    // still touches after the foot has flattened to a sliver.
    for (const leg of rig.legs) {
      const s = leg.userData.foot.scale;
      if (!(s.x >= 1 && s.x < 1.1 && s.y > .9 && s.y <= 1 && s.z === 1)) {
        issues.push({...row,frame:f,part:'paw compression'});
        return row;
      }
    }
    const feet = rig.legs.map(l=>l.userData.foot.getWorldPosition(new THREE.Vector3()));
    for (let k=0;k<4;k++) {
      const foot = feet[k];
      for (let j=0;j<k;j++) {
        const other = feet[j];
        const span = Math.hypot(foot.x-other.x,foot.z-other.z);
        row.separation = Math.min(row.separation,span/radius);
      }
      const hold = footing.contacts[k].planted;
      if (hold && last[k] && f>=12 && f<50) {
        row.support++;
        row.slip = Math.max(row.slip,foot.distanceTo(last[k]));
      }
      last[k] = hold ? foot : null;
    }
    if (attachmentError(rig)>.00001) issues.push({...row,frame:f,part:'moving seam'});
  }
  if (row.support<20 || row.slip>.002) issues.push({...row,part:'planted paw',depth:row.slip});
  if (row.separation<1.98) issues.push({...row,part:'turning paws',depth:row.separation});
  return row;
}

async function samplePoses(progress) {
  const rows = [],
    issues = [];
  let lastYield = performance.now();
  for (let i = 0; i < stages.length; i++) {
    rows.push(travel(i,issues));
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
        if (pose==='walk' && forelegFold(actor.rig)) issues.push({cat:row.cat,pose,frame:f,part:'inner elbow'});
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
        progress?.(rows.length, (poses.length+1) * stages.length);
        await new Promise((resolve) => setTimeout(resolve, 0));
        lastYield = performance.now();
      }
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
