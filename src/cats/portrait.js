import * as THREE from 'three';
import { CatActor } from './CatActor.js';
import { showGroom } from './groom.js';
import { solveTail } from './tailSolve.js';
import { damp, lerp, mulberry, smoothstep as sm } from '../util/geo.js';

// A painted, out-of-focus garden behind the blanket. Bake the washes
// once, instead of drawing the whole garden and blurring it every frame.
function paint(w, h, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (draw) draw(ctx, mulberry(101));
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

function garden(ctx, season) {
  const random = mulberry(101);
  const wash = ctx.createLinearGradient(0, 0, 0, 960);
  for (const [y, colour] of [[0,'#8fb9bc'],[.29,'#fff0c8'],[.52,'#d5d589'],[.78,'#75936e'],[1,'#435f55']])
    wash.addColorStop(y, colour);
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, 768, 960);
  function dab(x, y, w, h, ink, a) {
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.ellipse(x, y, w, h, a, 0, Math.PI*2);
    ctx.fill();
  }
  for (let i = 0; i < 350; i++) {
    const x = random()*800;
    dab(x, 430 + 210*random() - .27*Math.abs(x-340), 55, 91,
      ['#dbe58f58','#8da96545','#66936d40','#79975c3e'][i%4], random());
  }
  ctx.fillStyle = '#fff3c6ae';
  for (let i = 0; i < 13; i++) {
    const y = 410 + 11*Math.sin(i);
    ctx.beginPath();
    ctx.moveTo(i*68, y);
    ctx.lineTo(i*68+18, y-35);
    ctx.lineTo(i*68+36, y);
    ctx.lineTo(i*68+36, 670);
    ctx.lineTo(i*68, 670);
    ctx.fill();
  }
  ctx.fillRect(0, 460, 768, 32);
  // Leaves overhanging both sides, warm flecks of sunlight, hollyhocks.
  for (const side of [0,1]) {
    ctx.save();
    if (side) { ctx.translate(768, 0); ctx.scale(-1, 1); }
    for (let i=0;i<540;i++) {
      const x = random()**2 * 385;
      const y = random()*510 - x*1.12 - (side ? 0 : 108);
      dab(x, y, 31 + 19*random(), 14 + random()*18,
        ['#35575252','#50765155','#9bb65e66','#dbe68483','#72935770'][i%5], random()*4);
    }
    for (let i=0;i<190;i++) {
      const x = random()**1.4 * 328;
      const y = 438 + 300*random() + x*.3;
      dab(x, y, 23, 44, ['#32645b99','#88ac58ba','#466d4c6e'][i%3], random()*3);
      if (!(i%5)) dab(x,y-36,23,20,['#ffde989e','#ec9e85bc','#ebccceaa'][i%3],random());
    }
    ctx.restore();
  }
  // Keep the same view of the garden as the leaves turn.
  if (season === 'autumn' || season === 'winter') {
    ctx.save();
    ctx.globalCompositeOperation = 'color';
    ctx.fillStyle = season === 'winter' ? '#83abc3' : '#cc743b';
    ctx.fillRect(0,0,768,960);
    ctx.restore();
    if (season === 'winter') {
      ctx.fillStyle = '#e3effa57';
      ctx.fillRect(0,0,768,960);
    }
  }
  const sun = ctx.createRadialGradient(216, 211, 0, 216, 211, 355);
  sun.addColorStop(0, '#fffbe5');
  sun.addColorStop(.5, season === 'winter' ? '#fff9e299' : '#ffffc67d');
  sun.addColorStop(1, '#ffeba000');
  ctx.fillStyle = sun;
  ctx.fillRect(0,0,768,960);
  // A small intermediate image gives soft edges even in mobile Safari.
  const soft = document.createElement('canvas');
  soft.width = 78;
  soft.height = 98;
  const s = soft.getContext('2d');
  s.imageSmoothingQuality = 'high';
  s.drawImage(ctx.canvas,0,0,78,98);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(soft,0,0,768,960);
  for (let i=0; i<6; i++) {
    ctx.globalAlpha = .28;
    ctx.drawImage(soft,10*Math.cos(i),10*Math.sin(i),768,960);
  }
  ctx.globalAlpha = 1;
  const depth = ctx.createLinearGradient(560,0,358,730);
  depth.addColorStop(0,'#183b48c9');
  depth.addColorStop(.38,'#162f483b');
  depth.addColorStop(.58,'#eda54718');
  depth.addColorStop(1,'#132c43ac');
  ctx.fillStyle = depth;
  ctx.fillRect(0,0,768,960);
  for (let i=0;i<155;i++) {
    const r = 2 + random()**3 * 34, x=random()*768,y=random()*645;
    const glint=ctx.createRadialGradient(x,y,r*.17,x,y,r);
    const warm = Math.abs(x-280)<188 && y<390;
    glint.addColorStop(0,warm?'#fff8c66c':'#d4ffff2e');
    glint.addColorStop(.82,warm?'#fff5bf80':'#fff5b939');
    glint.addColorStop(1,'#ffffdb00');
    dab(x,y,r,r,glint,0);
    if (season === 'winter') dab(random()*768,random()*810,4,4,'#ffffffa8',0);
    else if (i%3===0 && season !== 'summer')
      dab(random()*768,random()*750,10,5,season === 'autumn'?'#fcbe6996':'#ffe3df97',random()*4);
  }
  const glow = ctx.createRadialGradient(243,336,5,243,336,306);
  glow.addColorStop(0,'#fffeebd6');
  glow.addColorStop(.47,season==='winter'?'#fffffa49':'#ffd26960');
  glow.addColorStop(1,'#ffcf8800');
  ctx.fillStyle=glow;
  ctx.fillRect(0,0,768,960);
}

function blanket(ctx, rand) {
  ctx.fillStyle = '#eedcb2';
  ctx.fillRect(0, 0, 512, 512);
  for (let i=0;i<2;i++) {
    ctx.save();
    if (i) { ctx.translate(512,0); ctx.rotate(Math.PI/2); }
    for (let k=0;k<512;k+=256) {
      ctx.fillStyle = '#be664e64';
      ctx.fillRect(k,0,111,512);
      ctx.fillStyle = '#944f3947';
      ctx.fillRect(k+13,0,3,512);
      ctx.fillRect(k+95,0,3,512);
      ctx.fillStyle = '#9097587c';
      ctx.fillRect(k+165,0,14,512);
      ctx.fillRect(k+186,0,3,512);
      for (let j=0;j<512;j+=12) {
        ctx.fillStyle = '#fff6e6a0';
        ctx.fillRect(k+3,j,2,8);
        ctx.fillRect(k+106,j,2,8);
      }
    }
    ctx.restore();
  }
  for (let i=0;i<20000;i++) {
    ctx.fillStyle = i%2 ? '#fff4bf39' : '#7d523a1e';
    ctx.fillRect(rand()*512,rand()*512,rand()*6,1.3);
  }
}

const floor = () => 0;
const alone = [];
export function createPortrait() {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(29, 1, .035, 30);
  const sky = scene.background = paint(768,960);
  let season;
  const fabric = paint(512,512,blanket);
  fabric.wrapS = fabric.wrapT = THREE.RepeatWrapping;
  fabric.repeat.set(6,6);
  fabric.anisotropy = 4;
  const mat = new THREE.MeshLambertMaterial({ map: fabric, transparent: true });
  // Soft occlusion at the quilt. A paw that rolls or lifts gradually
  // loses its contact shadow, independently of the longer sun shadow.
  const paws = Array.from({length:4},()=>new THREE.Vector4());
  const foot = new THREE.Vector3();
  mat.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec2 quiltXZ;\n' + shader.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\nquiltXZ = (modelMatrix*vec4(position,1.)).xz;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>',
      `float shade = 0.;
      for (int i=0; i<4; i++) {
        vec2 p = (quiltXZ-paws[i].xy)*paws[i].z*vec2(1.,.77);
        shade = max(shade, paws[i].w * exp2(-dot(p,p)));
      }
      outgoingLight *= 1.-shade*vec3(.87,.91,.93);
      diffuseColor.a *= 1. - smoothstep(1.25, 3.85, length(vViewPosition - vec3(0.,0.,cameraDistance)));
      #include <opaque_fragment>`);
    shader.fragmentShader = 'uniform vec4 paws[4]; varying vec2 quiltXZ; uniform float cameraDistance;\n' + shader.fragmentShader;
    shader.uniforms.paws = {value:paws};
    shader.uniforms.cameraDistance = distance;
  };
  const distance = { value: 3 };
  const quilt = new THREE.Mesh(new THREE.PlaneGeometry(9,9), mat);
  quilt.rotation.set(-Math.PI/2, 0, .4);
  quilt.receiveShadow = true;
  quilt.renderOrder = -2;
  const sun = new THREE.DirectionalLight(0xffe5c6, 3.28);
  sun.position.set(-4.97, 3.75, 2.32);
  sun.target.position.set(0,.55,0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024,1024);
  Object.assign(sun.shadow.camera, {left:-1.27,right:1.27,top:1.27,bottom:-1.27,near:3,far:9});
  sun.shadow.normalBias = .006;
  sun.shadow.bias = -.0004;
  sun.shadow.radius = 5;
  const rim = new THREE.DirectionalLight(0xffe0ad, 4.6);
  rim.position.set(1.89,1.97,-4);
  scene.add(quilt, sun, sun.target, rim, new THREE.HemisphereLight(0xd3e6ff, 0xdeb4ad, 1.04));

  const local = { scene, world: {heightAt:floor} };
  const models = new Map();
  // A few pollen grains in the sunbeam. Depth-test against the actual
  // portrait so a drifting fleck never passes over either cat's eyes.
  const particles = new THREE.BufferGeometry();
  const seeds = mulberry(714);
  particles.setAttribute('position',new THREE.Float32BufferAttribute(
    Float32Array.from({length:96*3},seeds),3));
  const wind = {value:0}, span = {value:1}, snow = {value:0};
  const dust = new THREE.Points(particles,new THREE.ShaderMaterial({
    uniforms:{wind,span,snow},transparent:true,depthWrite:false,
    vertexShader:`
      uniform float wind,span,snow;
      varying float brightness;
      void main(){
        vec3 p = position;
        float phase = p.z*37.+wind*.74;
        float y = fract(p.y+wind*mix(.023,-.061,snow)*(.5+p.z));
        vec3 at = vec3((p.x-.5)*3.4+.091*sin(phase),y*2.6+.05*cos(phase*.54),-.98-.65*p.z);
        vec4 view = modelViewMatrix*vec4(at*span,1.);
        gl_Position = projectionMatrix*view;
        gl_PointSize = (5.+p.z*p.z*29.)*span/max(.1,-view.z);
        brightness = (.28+.24*sin(phase)) * smoothstep(.02,.28,y)*(1.-smoothstep(.8,1.,y));
      }`,
    fragmentShader:`
      uniform float snow;
      varying float brightness;
      void main(){
        float d = length(gl_PointCoord-.5);
        gl_FragColor = vec4(mix(vec3(1.,.91,.58),vec3(1.),snow),brightness*(1.-smoothstep(.09,.49,d)));
        #include <colorspace_fragment>
      }`
  }));
  dust.frustumCulled = false;
  scene.add(dust);
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const focus = new THREE.Vector3(), centre = new THREE.Vector3();
  const shadeAt = new THREE.Vector3();
  function shade(visible) {
    const r = actor.rig;
    shadeAt.set(0,0,.42*r.dims.headR).applyMatrix4(r.head.matrixWorld);
    for (const m of [r.material,r.body.material,r.limbs.material,r.headMesh.material])
      m.userData.headShade.value.set(shadeAt.x,shadeAt.y,shadeAt.z,visible ? 1/actor.dims.headR : 0);
  }
  let actor, source, owner, wide = 0;
  function pose(dt) {
    dust.visible = !motion.matches;
    if (dust.visible) wind.value += Math.min(.05,dt);
    // Curl the tail round the near hip. Only the tip follows the
    // excitement of a stroke. Keep the root resting on the blanket.
    const a = actor.anim, p = a.pet, tail = a.tailLay;
    // Settle only after the hand lifts. Sliding the head out from
    // under a stroking finger makes the contact feel broken.
    if (wide < .65 || p.comfort < .25 || p.ruffle > .6) actor.mode = 'sit';
    else if (!p.down && p.comfort > .74 && wide > .82) actor.mode = 'lie';
    // The last joint follows the tip of the preceding one on the quilt.
    const swish = p.tip + .1*p.nudge + .21*a.tailFlick;
    tail.yaws[4] = damp(tail.yaws[4],.29 + swish,13,dt);
    tail.yaws[5] = damp(tail.yaws[5],1.21 + 1.32*swish,8,dt);
    tail.pitches[4] = .04 + .15*p.back;
    tail.pitches[5] = damp(tail.pitches[5],.09 + p.back*.29 + .53*p.ruffle + .22*a.tailFlick + .39*Math.abs(swish),14,dt);
    a.update(dt,0);
    actor.placeRig();
    actor.root.updateMatrixWorld(true);
    shade(true);
    const radius = actor.dims.legR;
    for (let i=0;i<4;i++) {
      actor.rig.legs[i].userData.foot.getWorldPosition(foot);
      paws[i].set(foot.x,foot.z,.8/radius,1-sm(.05,3.2,foot.y/radius));
    }
    solveTail(actor,dt,alone,floor);
  }
  function setView(amount, dt, snap, playing = false) {
    wide = snap ? amount : damp(wide, amount, 7, dt);
    if (Math.abs(wide-amount)<.001) wide = amount;
    const aspect = innerWidth / innerHeight;
    const d = actor.dims, r = d.headR;
    const span = playing ? centre.y * Math.max(1.94, .94/aspect) : lerp(Math.max(5.08*r, 3.12*r/aspect),
      Math.max(7.45*r, (d.bodyL*2.1+1.92*r)/aspect),wide);
    const reach = span / (2 * Math.tan(camera.fov * Math.PI / 360));
    const yaw = playing ? -.07 : -.18 - wide*.95, pitch = playing ? .13 : .07 + .27*wide;
    focus.copy(centre);
    focus.z += wide * (-.12*d.bodyL-focus.z);
    focus.x -= .46 * wide * d.bodyL;
    focus.y -= r*(.63 + .49*wide);
    focus.y -= d.legLen * 1.03 * actor.anim.lie;
    focus.z += d.bodyL * .32 * actor.anim.lie;
    if (playing) focus.set(0,centre.y*.65,centre.y*.11);
    camera.position.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch));
    camera.position.multiplyScalar(reach).add(focus);
    distance.value = reach;
    camera.lookAt(focus);
    camera.updateMatrixWorld();
    if (camera.aspect !== aspect) {
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      sky.repeat.set(Math.min(1,aspect/.8), Math.min(1,.8/aspect));
      sky.offset.set((1-sky.repeat.x)/2,(1-sky.repeat.y)/2);
    }
    actor.look(yaw * (.89-.42*wide), .09 - .2*wide - .13*actor.anim.lie);
  }
  function leave() {
    if (!source) return;
    actor.anim.pet = null;
    showGroom(actor.rig,false);
    shade(false);
    actor.rig.body.material.userData.comb.value.set(0,0);
    actor.rig.body.material.userData.touch.brush.value.set(0,0,0);
    actor.rig.headMesh.material.userData.touch.brush.value.set(0,0,0);
    owner.add(source.root);
    source.anim.update(0, source.fwd);
    source.placeRig();
    source.root.updateMatrixWorld(true);
    source = null;
  }
  function seat(cat, touch, amount) {
    leave();
    if (season !== cat.game.chapterDef.id) {
      season = cat.game.chapterDef.id;
      snow.value = season==='winter' ? 1 : 0;
      garden(sky.image.getContext('2d'), season);
      sky.needsUpdate = true;
      rim.color.set(season === 'winter' ? 0xeaf5ff : season === 'autumn' ? 0xffaf6b : 0xffd49b);
    }
    source = cat;
    owner = cat.root.parent;
    if (!models.has(cat)) models.set(cat,new CatActor(local,null,{navKey:cat.navKey,portraitOf:cat}));
    actor = models.get(cat);
    actor.bodyScale = cat.bodyScale;
    actor.anim.eyeSize = cat.anim.eyeSize;
    scene.add(actor.root);
    showGroom(actor.rig,true);
    actor.anim.reset();
    actor.anim.blinkU = 1;
    actor.anim.blinkT = 2.3;
    actor.anim.flick = actor.anim.tailFlick = 0;
    actor.setPos(0,0,0);
    actor.anim.pet = touch;
    actor.anim.tailLay = { yaws:[-1.95,-1.51,-.96,-.52,0,0], pitches:[-.73,-.52,-.22,-.06,0,0] };
    actor.mode = 'sit';
    actor.express('neutral');
    actor.look(-.16,.09);
    actor.anim.warm = .25;
    // Measure the seated pose even when returning to a sleepy cat.
    // Using the lower head as the reference crops both ears on zoom-in.
    wide = 0;
    pose(3);
    actor.rig.head.getWorldPosition(centre);
    span.value = centre.y;
    setView(amount,0,true);
    return actor;
  }
  return { scene, camera, pose, setView, leave, seat, get height(){return centre.y;} };
}

