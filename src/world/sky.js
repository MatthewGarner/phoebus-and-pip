import * as THREE from 'three';
import { mulberry } from '../util/geo.js';

// A long strip wrapped round the sky. The red channel holds sunlit edges,
// green holds the cloud bodies and blue holds distant hills and tree lines.
function panorama() {
  const canvas = document.createElement('canvas');
  const w = canvas.width = 2048, h = canvas.height = 320;
  const g = canvas.getContext('2d');
  const rand = mulberry(890);
  g.fillStyle = 'black';
  g.fillRect(0, 0, w, h);
  function dab(x, y, r, b) {
    g.beginPath();
    for (let i = x + r > w ? -1 : 0; i <= (x < r ? 1 : 0); i++) {
      g.moveTo(x + i*w + r, y);
      g.ellipse(x + i*w, y, r, b, 0, 0, 2*Math.PI);
    }
    g.fill();
  }
  for (let j = 0; j < 32; j++) {
    const x = (j + rand()*.7) * w/32;
    const y = h - (j % 2 ? 23 + rand()*47 : 78 + rand() * 141);
    const r = (18 + rand()*39) * (j%2 ? .62 : 1);
    g.fillStyle = '#95f00050';
    dab(x, y, r*1.9, r*.11);
    // Small banks, with light catching the rolled upper edges.
    for (let k = 0; k < 10; k++) {
      const u = k/5 - .92, size = r*(.27 + rand()*.56)*(1 - .63*Math.abs(u));
      const top = y - size * 1.4;
      const wash = g.createLinearGradient(0, top, 0, y + r*.09);
      wash.addColorStop(0, '#ffff00f4');
      wash.addColorStop(.24, '#d4ff00f5');
      wash.addColorStop(.78, '#54e200e8');
      wash.addColorStop(1, '#3abb0050');
      g.fillStyle = wash;
      dab(x + u*r*1.15, y - size*.59, size, size*.8);
    }
    g.fillStyle = '#fff70080';
    for (let k=0;k<9;k++) dab(x + (rand()-.5)*3.3*r, y + (rand()-.6)*.26*r, r*(.08+rand()*.48), 1+rand()*1.5);
  }
  g.globalCompositeOperation = 'lighter';
  for (let layer=0;layer<2;layer++) {
    g.fillStyle = layer ? '#00005b' : '#00006c';
    g.beginPath();
    g.moveTo(0,h);
    for (let i=0;i<=w;i++) {
      const a = i * Math.PI*2/w;
      const height = layer ? 30+9*Math.cos(9*a)+5*Math.sin(22*a) :
        46+11*Math.sin(7*a)+10*Math.cos(12*a)+4*Math.cos(19*a);
      g.lineTo(i,h-height-rand()*2-Math.sin(213*a)*1.2);
    }
    g.lineTo(w,h);
    g.fill();
  }
  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = THREE.RepeatWrapping;
  return map;
}

export function createSky(scene, horizon, top) {
  const clouds = { value: new THREE.Color() };
  const drift = { value: 0 };
  const sun = { value: new THREE.Vector3() };
  const material = new THREE.MeshBasicMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
  const map = panorama();
  material.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, {
      haze: {value:scene.fog.color}, horizon: {value:horizon}, zenith: {value:top},
      panorama: {value:map}, clouds, drift, sun,
    });
    sh.vertexShader = 'varying vec2 skyUV; varying vec3 ray;\n' + sh.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nray = position / 86.; skyUV = vec2(uv.x, (uv.y - .5) * 3.2);');
    sh.fragmentShader = `
      varying vec2 skyUV;
      varying vec3 ray;
      uniform sampler2D panorama;
      uniform vec3 horizon, zenith, haze, clouds, sun;
      uniform float drift;
    ` + sh.fragmentShader.replace('#include <opaque_fragment>', `
      float height = max(0., ray.y);
      vec3 sky = mix(horizon, zenith, smoothstep(-.08,.48,height)) * diffuse;
      vec2 bank = texture2D(panorama,skyUV + vec2(drift,0.)).rg;
      float hills = texture2D(panorama,skyUV).b;
      vec3 vapour = mix(sky*.58 + clouds*.36, clouds*1.13, bank.r);
      sky = mix(sky,vapour,bank.g*.91);
      float light = max(0., dot(ray,sun));
      light *= light; light *= light; light *= light;
      sky += light * light * vec3(.39,.23,.087) * clouds;
      sky = mix(sky,haze*vec3(.52,.74,.87), hills);
      outgoingLight = mix(haze, sky, smoothstep(-.01, .06, ray.y));
      #include <opaque_fragment>
    `);
  };
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(86, 40, 24), material);
  mesh.renderOrder = 1000;
  mesh.frustumCulled = false;
  scene.add(mesh);
  return { mesh, material, tint: clouds.value, update(time, dir) {
    drift.value = time * .00034;
    sun.value.copy(dir);
  }};
}
