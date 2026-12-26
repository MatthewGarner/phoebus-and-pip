import * as THREE from 'three';
import { mulberry } from '../util/geo.js';

// Colour in the shade comes from reflected light. The far garden drops into
// soft washes sooner on a frosty day, and the rim light turns gold at sunset.
const palette = (rim, power, shade, patches, reach, dust) => ({
  rim: new THREE.Color(rim),
  power,
  shade: new THREE.Color(shade),
  patches,
  reach,
  dust,
});
const LIGHT = {
  spring: palette(0xffe4a1, 0.88, 0xaccfdb, 0.94, 31, 0.64),
  summer: palette(0xffdeb1, 0.92, 0xaccfda, 1, 32, 0.78),
  evening: palette(0xffb374, 1.03, 0xc4aed9, 0.46, 25, 1),
  autumn: palette(0xffbe6b, 1.05, 0xc0abd4, 0.71, 28, 0.67),
  dusk: palette(0xff9e73, 0.65, 0xb4abd7, 0.26, 24, 0.23),
  moon: palette(0x9ebdff, 0.84, 0xc4cdf3, 0, 21, 0),
  winter: palette(0xffdabf, 0.84, 0xb3cffb, 0.34, 23, 0),
};

// One draw for seed fluff caught in the light. It hangs in the air rather
// than following the camera. The existing snow takes its place in Winter.
function dustInSunlight(scene) {
  const rnd = mulberry(192);
  const count = 980;
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array(3 * count);
  for (let i = 0; i < count; i++) {
    positions[3 * i] = (rnd() - 0.5) * 14;
    positions[3 * i + 1] = 0.25 + rnd() * 3.6;
    positions[3 * i + 2] = -11.86 + 47 * rnd();
  }
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const time = { value: 0 },
    strength = { value: 0 };
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { time, strength },
    vertexShader: `
      uniform float time, strength;
      varying float density;
      void main(){
        float seed = position.x * 43. + position.z;
        vec3 p = position;
        float t = time * .69 + seed;
        p += vec3(.32*sin(t), .24*cos(.75*t), .16*sin(.53*t));
        vec4 pos = modelViewMatrix * vec4(p, 1.);
        float d = -pos.z;
        density = strength * (.45 + .29*sin(t*2.3)) * smoothstep(.58,1.4,d) * (1.-smoothstep(6.,12.,d));
        gl_Position = projectionMatrix * pos;
        gl_PointSize = clamp((13.+6.*cos(seed)) / max(d,.1),1.,18.);
      }`,
    fragmentShader: `
      varying float density;
      void main(){
        float r = length(gl_PointCoord-.5);
        float a = .34 * (1.-smoothstep(.08,.5,r)) + .66 * (1.-smoothstep(.08,.21,r));
        gl_FragColor = vec4(1.,.87,.56,a*density);
        #include <colorspace_fragment>
      }`,
  });
  const dust = new THREE.Points(geo, mat);
  dust.name = 'decor';
  scene.add(dust);
  return { time, strength, dust };
}

// Fade the shadow out toward the edge of the shadow camera so there is no visible cut-off line where it ends.
// (Patches the directional/spot `getShadow` variants only; the point-light ones are left alone.)
{
  const pars = THREE.ShaderChunk.shadowmap_pars_fragment;
  const cut = pars.indexOf('float getPointShadow');
  const needle = 'return mix( 1.0, shadow, shadowIntensity );';
  const fade =
    'shadow = mix( 1.0, shadow, smoothstep( 0.0, 0.2, min( min( shadowCoord.x, 1.0 - shadowCoord.x ), min( shadowCoord.y, 1.0 - shadowCoord.y ) ) ) );\n\t\t\t';
  if (cut > 0 && !pars.includes('smoothstep( 0.0, 0.2, min( min( shadowCoord')) {
    THREE.ShaderChunk.shadowmap_pars_fragment =
      pars
        .slice(0, cut)
        .split(needle)
        .join(fade + needle) + pars.slice(cut);
  }
}

/** Sun + hemisphere fill + a cool rim light, a gradient sky dome, and a texel-snapped shadow frustum. */
export function createLighting(scene) {
  const horizon = new THREE.Color(0xdcefff);
  scene.background = horizon.clone();
  scene.fog = new THREE.Fog(0xd5eaff, 6, 48);

  // gradient sky: pale blue overhead, light haze at the horizon
  const skyGeo = new THREE.SphereGeometry(86, 24, 14);
  const pa = skyGeo.getAttribute('position');
  const cols = new Float32Array(pa.count * 3);
  const top = new THREE.Color(0x86bff2);
  const tmpc = new THREE.Color();
  const paintSky = () => {
    for (let i = 0; i < pa.count; i++) {
      const t = Math.max(0, Math.min(1, pa.getY(i) / 86));
      tmpc.copy(horizon).lerp(top, Math.pow(t, 0.7));
      cols[i * 3] = tmpc.r;
      cols[i * 3 + 1] = tmpc.g;
      cols[i * 3 + 2] = tmpc.b;
    }
  };
  paintSky();
  const skyAttr = new THREE.BufferAttribute(cols, 3);
  skyGeo.setAttribute('color', skyAttr);
  const skyMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, depthWrite: false, fog: false });
  // The outer ground plane ends in solid fog. Continue that exact colour
  // below the horizon even as the evening palette changes.
  skyMat.onBeforeCompile = (sh) => {
    sh.uniforms.haze = { value: scene.fog.color };
    sh.vertexShader = 'varying float altitude;\n' + sh.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\naltitude = position.y;');
    sh.fragmentShader = 'varying float altitude; uniform vec3 haze;\n' + sh.fragmentShader.replace('#include <opaque_fragment>',
      'outgoingLight = mix(haze, outgoingLight, smoothstep(-1., 9., altitude));\n#include <opaque_fragment>');
  };
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  // Opaque surfaces can reject sky fragments before shading. The dome
  // still draws before glass, sprites and the other transparent passes.
  skyMesh.renderOrder = 1000;
  skyMesh.frustumCulled = false;
  scene.add(skyMesh);

  const hemi = new THREE.HemisphereLight(0xd6e8ff, 0xe2c9bf, 1.5);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xffe6b8, 2.35);
  sun.position.set(-9, 12, -2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -14;
  sc.right = 14;
  sc.top = 14;
  sc.bottom = -14;
  sc.near = 2;
  sc.far = 44;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.035;
  sun.shadow.radius = 2.5;
  scene.add(sun, sun.target);

  // cool back/rim light from behind the cats (no shadow) keeps Phoebus from becoming a flat black shape
  const rim = new THREE.DirectionalLight(0xa8c8ff, 0.7);
  rim.position.set(5, 6, -9);
  scene.add(rim);

  const cool = { sun: new THREE.Color(0xffe6b8), hemi: new THREE.Color(0xd6e8ff), sky: new THREE.Color(1, 1, 1) };
  const warmC = { sun: new THREE.Color(0xffc27a), hemi: new THREE.Color(0xffe6c8), sky: new THREE.Color(1.0, 0.86, 0.74) };
  const offset = new THREE.Vector3(-9, 12, -2);
  const dir = offset.clone().normalize();
  const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), dir).normalize();
  const up = new THREE.Vector3().crossVectors(dir, right).normalize();
  let texel = (sc.right - sc.left) / sun.shadow.mapSize.x;
  const tmp = new THREE.Vector3();

  // the season's multipliers on top of the morning/golden-hour blend (spring = all ones)
  const season = {
    sun: new THREE.Color(1, 1, 1),
    hemi: new THREE.Color(1, 1, 1),
    sky: new THREE.Color(1, 1, 1),
    fog: new THREE.Color(1, 1, 1),
    sunI: 1,
    hemiI: 1,
    k: 0,
  };
  const hemiI0 = hemi.intensity;
  const dust = dustInSunlight(scene);
  const shade = new THREE.Color();
  return {
    season,
    atmosphere(name, k = 0) {
      const late = name === 'autumn' && k > 1;
      const a = late ? LIGHT.dusk : LIGHT[name];
      const b = late ? LIGHT.moon : name === 'summer' ? LIGHT.evening : LIGHT.dusk;
      const t = Math.min(1, Math.max(0, late ? k - 1 : k));
      const mix = (x, y) => x + (y - x) * t;
      rim.color.copy(a.rim).lerp(b.rim, t);
      rim.intensity = mix(a.power, b.power);
      this.paint.season(mix(a.patches, b.patches), shade.copy(a.shade).lerp(b.shade, t));
      scene.fog.near = 3.6;
      scene.fog.far = mix(a.reach, b.reach);
      dust.strength.value = mix(a.dust, b.dust);
      dust.dust.visible = dust.strength.value > 0;
    },
    /** move the sun (offset from the look point): a high midday sun has short shadows, a low evening one long ones */
    setSunOffset(x, y, z) {
      offset.set(x, y, z);
      dir.copy(offset).normalize();
      right.crossVectors(new THREE.Vector3(0, 1, 0), dir).normalize();
      up.crossVectors(dir, right).normalize();
      sun.position.copy(sun.target.position).add(offset);
    },
    offset,
    /** the sky dome's colours: the haze at the horizon and the colour overhead (the evening turns them peach and dusk-blue) */
    setSky(horizonHex, topHex) {
      horizon.set(horizonHex);
      top.set(topHex);
      paintSky();
      skyAttr.needsUpdate = true;
      this.warm(season.k);
    },
    /** half the side of the shadow camera's square, in world units: a low sun throws long shadows, so it is kept tighter for a crisp edge */
    setShadowSize(h) {
      sc.left = -h;
      sc.right = h;
      sc.top = h;
      sc.bottom = -h;
      sc.updateProjectionMatrix();
      texel = (2 * h) / sun.shadow.mapSize.x;
    },
    sun,
    hemi,
    sky: skyMesh,
    /** keep the shadow frustum around the action, snapped to whole texels so shadows never shimmer */
    follow(x, z, camPos, time = 0) {
      this.paint.update(time);
      dust.time.value = time;
      tmp.set(x, 0, z);
      const a = tmp.dot(right);
      const b = tmp.dot(up);
      tmp.addScaledVector(right, Math.round(a / texel) * texel - a).addScaledVector(up, Math.round(b / texel) * texel - b);
      sun.target.position.copy(tmp);
      sun.position.copy(tmp).add(offset);
      if (camPos) skyMesh.position.copy(camPos);
    },
    /** 0 = bright morning, 1 = warm gold */
    warm(k) {
      season.k = k;
      sun.color.copy(cool.sun).lerp(warmC.sun, k).multiply(season.sun);
      hemi.color.copy(cool.hemi).lerp(warmC.hemi, k).multiply(season.hemi);
      skyMat.color.copy(cool.sky).lerp(warmC.sky, k).multiply(season.sky);
      scene.fog.color.setRGB(0.835 + 0.16 * k, 0.918 - 0.05 * k, 1 - 0.2 * k).multiply(season.fog);
      scene.background.copy(horizon).multiply(season.fog);
      sun.intensity = (2.35 - 0.3 * k) * season.sunI;
      hemi.intensity = hemiI0 * season.hemiI;
    },
  };
}
