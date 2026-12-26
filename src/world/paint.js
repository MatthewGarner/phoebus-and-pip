import * as THREE from 'three';
import { mulberry } from '../util/geo.js';

// A repeating sheet of pigment. Red is a grainy wash, green the long marks
// of a dry brush, blue a canopy of gaps between leaves. One tile, two scales.
function pigment() {
  const canvas = document.createElement('canvas');
  const n = (canvas.width = canvas.height = 512);
  const g = canvas.getContext('2d', { willReadFrequently: true });
  const rnd = mulberry(985);
  const data = new Uint8Array(n * n * 4);
  const scatter = (count, size, alpha, leaf) => {
    for (let i = 0; i < count; i++) {
      let x = rnd() * n,
        y = rnd() * n;
      const a = size * (0.24 + 0.76 * rnd()),
        b = a * (leaf ? 0.4 : 0.14 + 0.28 * rnd());
      const angle = (leaf ? 2.8 : 0.55) * (rnd() - 0.5) - 0.53;
      const c = rnd() < 0.49 ? 248 : 10;
      g.fillStyle = 'rgba(' + c + ',' + c + ',' + c + ',' + alpha + ')';
      const dx = x < a ? n : x > n - a ? -n : 0;
      const dy = y < a ? n : y > n - a ? -n : 0;
      g.beginPath();
      for (let u = 0; u <= (dx ? 1 : 0); u++)
        for (let v = 0; v <= (dy ? 1 : 0); v++) {
          const cx = x + u * dx,
            cy = y + v * dy;
          g.moveTo(cx, cy);
          g.ellipse(cx, cy, a, b, angle, 0, Math.PI * 2);
        }
      g.fill();
    }
  };
  for (let layer = 0; layer < 3; layer++) {
    g.fillStyle = '#808080';
    g.fillRect(0, 0, n, n);
    if (layer === 0) {
      scatter(700, 56, 0.105);
      scatter(3500, 15, 0.11);
      scatter(14500, 6, 0.14);
    } else if (layer === 1) {
      scatter(1000, 29, 0.24);
      scatter(9800, 9, 0.28);
    } else {
      scatter(210, 94, 0.18, true);
      scatter(430, 46, 0.155, true);
      scatter(680, 21, 0.21, true);
    }
    const src = g.getImageData(0, 0, n, n).data;
    for (let j = 0; j < data.length; j += 4) {
      data[j + layer] = src[j];
      data[j + 3] = rnd() * 256;
    }
  }
  const map = new THREE.DataTexture(data, n, n);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

// One surface pass. The paint adheres to the timber, bricks and lawn. Only
// the shadows of the overhead leaves move as the garden stirs.
const colour = `
  vec3 paperPos = (vec4(-vViewPosition,0.) * viewMatrix).xyz + cameraPosition;
  vec2 page = paperPos.xz + vec2(-.42,.9)*paperPos.y;
  vec4 marks = texture(uPaint,page*.63);
  vec4 wash = texture(uPaint,page*.144);
  vec2 canopy = paperPos.xz + paperPos.y * vec2(.33,-.74);
  float gap = texture(uPaint,canopy*.109 + uWind).b;
  float fleck = marks.r-.5;
  float stripe = marks.g-.5;
  float light = smoothstep(.34,.67,gap+.09*fleck+.075*(wash.r-.5));
  float shade = (1.-light) * uSunPatch;
  float pigment = 1. + .305*fleck + .17*stripe + .27*(wash.r-.5) + .109*(marks.a-.5);
  float lit = dot(reflectedLight.directDiffuse,vec3(.28,.58,.14));
  float value = dot(outgoingLight,vec3(.28,.58,.14));
  float shadow = 1. - smoothstep(.1,.58,lit/(value+.03));
  vec3 bounced = mix(uBounce,vec3(1.1,1.025,.94),1.-shadow);
  outgoingLight *= mix(vec3(1.),bounced,.56);
  outgoingLight *= mix(vec3(1.10,1.055,1.),uBounce,shade);
  outgoingLight += (.022*shadow+.014*shade) * vec3(.57,.49,1.);
  outgoingLight *= pigment;
  // Keep a thin, broken edge of colour on the shaded side of forms.
  float grazing = abs(dot(normal,normalize(vViewPosition)));
  float inkEdge = 1.-smoothstep(.07,.31,grazing+.085*stripe);
  outgoingLight *= 1.-.24*inkEdge;
  #include <opaque_fragment>
`;

export function paintScenery(scene) {
  const shared = {
    uPaint: { value: pigment() },
    uWind: { value: new THREE.Vector2() },
    uSunPatch: { value: 1 },
    uBounce: { value: new THREE.Color() },
  };
  const seen = new Set();
  const paint = (mat) => {
    if (!mat?.isMeshLambertMaterial || mat.userData.coat || seen.has(mat)) return;
    seen.add(mat);
    const compile = mat.onBeforeCompile;
    const key = mat.customProgramCacheKey();
    mat.customProgramCacheKey = () => key + '|paint';
    mat.onBeforeCompile = (sh, renderer) => {
      compile.call(mat, sh, renderer);
      Object.assign(sh.uniforms, shared);
      sh.fragmentShader =
        `
        uniform sampler2D uPaint;
        uniform vec2 uWind;
        uniform vec3 uBounce;
        uniform float uSunPatch;
      ` + sh.fragmentShader.replace('#include <opaque_fragment>', colour);
    };
  };
  scene.traverse((o) => {
    if (Array.isArray(o.material)) o.material.forEach(paint);
    else paint(o.material);
  });
  return {
    season(strength, shade) {
      shared.uSunPatch.value = strength;
      shared.uBounce.value.copy(shade);
    },
    update(time) {
      shared.uWind.value.set(0.005 * Math.sin(0.85 * time) + 0.002 * Math.sin(time * 1.74), 0.004 * Math.cos(0.62 * time));
    },
  };
}
