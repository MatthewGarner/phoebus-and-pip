import * as THREE from 'three';
import { lambert, mulberry } from '../util/geo.js';
import { projectedRadius, shadowGrid } from './shadow.js';

// Each hair lies along +v: low at its root, high at its tip, with later hairs
// overlapping earlier ones like shingles. r = height, g = per-hair tone,
// b = signed offset across the hair (its rounded cross-section).
function furTile() {
  const n = 512, mask = n - 1, rnd = mulberry(4127);
  const top = new Float32Array(n * n), data = new Uint8Array(n * n * 4);
  for (let i = 0; i < 15000; i++) {
    const x0 = rnd() * n, y0 = Math.floor(rnd() * n);
    const l = 70 + 95 * rnd(), w = 1.1 + 1.7 * rnd() ** 2;
    const peak = 0.5 + 0.5 * rnd(), tone = rnd(), slant = (rnd() - 0.5) * 0.24, bend = (rnd() - 0.5) * 16;
    for (let y = 0; y < l; y++) {
      const t = y / l, x = x0 + slant * y + bend * t * t;
      const r = Math.max(0.55, w * Math.min(1, 6 * t) * Math.pow(1 - t, 0.45));
      const rise = peak * (0.1 + 0.9 * Math.pow(t, 0.8));
      for (let j = Math.ceil(x - r); j <= x + r; j++) {
        const u = (j - x) / r, h = rise * (1 - 0.4 * u * u);
        const k = ((y + y0) & mask) * n + (j & mask);
        if (h <= top[k]) continue;
        top[k] = h;
        data[4 * k] = 255 * h; data[4 * k + 1] = 255 * tone; data[4 * k + 2] = 127 + 127 * u; data[4 * k + 3] = 255;
      }
    }
  }
  const tile = new THREE.DataTexture(data, n, n);
  tile.wrapS = tile.wrapT = THREE.RepeatWrapping;
  tile.minFilter = THREE.LinearMipmapLinearFilter; tile.magFilter = THREE.LinearFilter;
  tile.generateMipmaps = true; tile.needsUpdate = true;
  return tile;
}
const tile = furTile();

/**
 * Lay a coat on a mesh. `fn` gives furAt: (across.x, across.y, along, length), the first two a point on a ring so the lookup
 * has no seam. `flow` writes the direction the hair lies into its last argument; it is flattened onto the skin here.
 */
export function comb(geometry, fn, flow = null) {
  const { position: p, normal } = geometry.attributes, out = new Float32Array(p.count * 4);
  for (let i = 0; i < p.count; i++) out.set(fn(p.getX(i), p.getY(i), p.getZ(i), i), i * 4);
  geometry.setAttribute('furAt', new THREE.BufferAttribute(out, 4));
  geometry.setAttribute('flowAt', lay(p, normal, flow));
}
const _n = new THREE.Vector3(), _f = new THREE.Vector3();
export function lay(p, normal, flow) {
  const out = new Float32Array(p.count * 3);
  if (flow) for (let i = 0; i < p.count; i++) {
    flow(p.getX(i), p.getY(i), p.getZ(i), i, _f.set(0, 1, 0));
    _n.fromBufferAttribute(normal, i);
    _f.addScaledVector(_n, -_f.dot(_n)).normalize().toArray(out, i * 3);
  }
  return new THREE.BufferAttribute(out, 3);
}

export function coatMaterial(radius = 0.25, part = 'limb', turns = 4, pale = false, ink = null) {
  const mat = lambert();
  mat.userData.coat = true;
  mat.userData.radius = radius;
  mat.userData.headShade = { value: new THREE.Vector4(0,0,0,0) };
  mat.userData.gardenShade = { value: new THREE.Vector4() };
  mat.userData.floorY = { value: 0 };
  if (part === 'body' || part === 'face')
    mat.userData.touch = { centre: { value: new THREE.Vector4() }, brush: { value: new THREE.Vector3() } };
  if (part === 'body') mat.userData.comb = { value: new THREE.Vector2() };
  const touch = mat.userData.touch;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { furMap: { value: tile }, radius: { value: radius }, turns: { value: turns }, layers: { value: 0 } });
    sh.uniforms.headShade = mat.userData.headShade;
    sh.uniforms.gardenShade = mat.userData.gardenShade;
    sh.uniforms.floorY = mat.userData.floorY;
    if (ink) { sh.uniforms.black = { value: ink[0] }; sh.uniforms.white = { value: ink[1] }; }
    if (touch) { sh.uniforms.contact = touch.centre; sh.uniforms.drag = touch.brush; }
    if (part === 'body') sh.uniforms.combAt = mat.userData.comb;
    sh.vertexShader = `invariant gl_Position; attribute vec4 furAt; uniform float radius, layers; varying vec4 vFur; varying float vLayer, vStroke;
      attribute vec3 flowAt; varying vec3 vFlow; ${part === 'body' ? 'attribute vec3 flowSit;' : ''}
      varying vec2 vAmbient;
      uniform vec4 headShade, gardenShade;
      uniform float floorY;
      ${part === 'shaft' ? 'attribute vec4 mantleAt; varying vec4 vMantle;' : ''}
      ${touch ? 'uniform vec4 contact; uniform vec3 drag;' : ''} ${part === 'body' ? 'uniform vec2 combAt;' : ''}
    ` + sh.vertexShader
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vFur = furAt; vLayer = 0.; vStroke = 0.;
        ${part === 'shaft' ? 'vMantle = mantleAt;' : ''}
        vec3 lie = ${part === 'body' ? 'mix(flowAt, flowSit, morphTargetInfluences[0])' : 'flowAt'};
        #ifdef USE_SKINNING
          lie = (bindMatrixInverse * (skinMatrix * (bindMatrix * vec4(lie, 0.)))).xyz;
        #endif
        vFlow = normalMatrix * lie;`)
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>
        #ifdef SHELL
          vLayer = 1. - float(gl_InstanceID) / layers;
          transformed += normalize(objectNormal) * (vLayer * furAt.w * radius);
        #endif`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vAmbient = vec2(1.,0.);
        if (headShade.w>0.) {
          vec3 world = (modelMatrix*vec4(transformed,1.)).xyz;
          vec3 delta = (world-headShade.xyz)*headShade.w;
          // Occlusion follows the actual head as it bends to a toy.
          ${part==='body' || part==='shaft' ? `
          float jaw = 1.-smoothstep(.83,1.72,length(delta*vec3(.94,1.,.82)));
          vAmbient.x -= .61*jaw;
          float elbow = (1.-smoothstep(.58,1.02,abs(world.x)*headShade.w))*smoothstep(.76,1.79,-delta.y);
          vAmbient.x *= 1.-.26*elbow;` : ''}
          vAmbient.x *= .55+.45*smoothstep(.03,.94,world.y*headShade.w);
          // Amber grazing light above cool, open shade.
          vAmbient.y = smoothstep(-1.27,1.13,delta.y+.37*delta.x);
        } else if (gardenShade.w>0.) {
          // The lawn occludes the underside of the coat. Carry a
          // smaller moving shadow under the chin, even in open shade.
          vec3 world = (modelMatrix*vec4(transformed,1.)).xyz;
          vec3 delta = (world-gardenShade.xyz)*gardenShade.w;
          float above = (world.y-floorY)*gardenShade.w;
          vAmbient.x = .5+.5*smoothstep(.01,.83,above);
          ${part==='body' || part==='shaft' ? `
          float jaw = 1.-smoothstep(.81,1.84,length(delta));
          vAmbient.x *= 1.-.52*jaw;` : ''}
          vAmbient.y = .74*smoothstep(-1.8,.56,delta.y)*smoothstep(0.,.92,above);
        }
        ${touch ? `if (drag.z > .001) {
          vec2 delta = (gl_Position.xy/gl_Position.w - contact.xy)*contact.zw;
          float falloff = max(0.,1.-dot(delta,delta));
          vStroke = drag.z*falloff*falloff;
          vFur.z += vStroke*(.05*drag.y+.09*delta.y);
          vFur.xy += vStroke*.12*(drag.x+delta.x)*vec2(furAt.y,-furAt.x);
        }` : ''}
        ${part === 'body' ? `if (combAt.y > .001) {
          float lane = (position.z-combAt.x)/radius;
          vStroke += .5*combAt.y*max(0.,1.-lane*lane)*smoothstep(.28,1.45,position.y/radius);
        }` : ''}`);
    sh.fragmentShader = `${ink ? 'uniform vec3 black, white;' : ''} varying vec3 vFlow; uniform sampler2D furMap; uniform float turns; varying vec4 vFur; varying float vLayer, vStroke; varying vec2 vAmbient;
      ${part === 'shaft' ? 'varying vec4 vMantle;' : ''}
    ` + sh.fragmentShader
      .replace('#include <map_fragment>', `
        #include <map_fragment>
        float ring = dot(vFur.xy,vFur.xy) + 1e-5, wind = turns / 6.2831853;
        vec2 at = vec2(atan(vFur.x,vFur.y)*wind, vFur.z);
        // One mip level, worked out by hand: atan jumps at the seam, where the GPU's own choice would draw a line.
        vec2 dx = vec2(dot(dFdx(vFur.xy),vec2(vFur.y,-vFur.x))/ring*wind, dFdx(vFur.z));
        vec2 dy = vec2(dot(dFdy(vFur.xy),vec2(vFur.y,-vFur.x))/ring*wind, dFdy(vFur.z));
        float level = .5*log2(max(1.,min(dot(dx,dx),dot(dy,dy))*147456.+max(dot(dx,dx),dot(dy,dy))*65536.));
        vec4 lock = textureLod(furMap, at*vec2(.25,.29)+.37, max(0.,level-1.9));
        vec4 hair = textureLod(furMap, at, level);
        ${part === 'shaft' ? `// The chest and thigh have different ring counts and
        // windings. Mix samples, never angles across the texture seam.
        vec2 torsoUV = vec2(atan(vMantle.x,vMantle.y)*1.90985932,vMantle.z);
        if (vMantle.w > .001) {
          lock = mix(lock,textureLod(furMap,torsoUV*vec2(.25,.29)+.37,max(0.,level-1.9)),vMantle.w);
          hair = mix(hair,textureLod(furMap,torsoUV,level),vMantle.w);
        }` : ''}
        float nap = hair.r*.63 + lock.r*.5;
        float furry = smoothstep(.002,.016,vFur.w);
        float reach = nap;
        #if defined(SHELL) || defined(STRAND)
          reach = vLayer;
        #endif
        #ifdef MASK
          float cover = smoothstep(-.06,.06,nap-vLayer*.93);
          if (cover < .04 || furry < .1) discard;
          gl_FragColor = vec4(0.,0.,0.,cover);
          return;
        #endif
        float tone = hair.g-.5, clump = lock.g-.5;
        ${pale ? `// A single white hair here and there through the black.
        float stray = step(.984,hair.g)*step(level,2.2);` : ''}
        // Names the marking code uses to break an edge along the hairs.
        vec3 bristles = vec3(clump, tone, hair.b-.5);
        float fringe = furry*(.044*tone + .043*clump);`)
      .replace('#include <color_fragment>', ink ? `
        // The vertices carry a soft slope from black to white; cut it here so the edge follows the hairs.
        diffuseColor.rgb = diffuse*vColor.g*mix(black,white,smoothstep(.36,.64,vColor.r+3.2*fringe));` : '#include <color_fragment>')
      .replace('#include <opaque_fragment>', `
        vec3 eye = normalize(vViewPosition);
        vec3 flow = normalize(vFlow + 1e-6);
        vec3 pigment = diffuseColor.rgb;
        ${pale ? 'outgoingLight = mix(outgoingLight, outgoingLight*14.+.05, stray*furry*(1.-smoothstep(.01,.05,pigment.g)));' : ''}
        float pale = smoothstep(.02,.45,dot(pigment,vec3(.3,.5,.2)));
        // Depth in the coat: roots sit in their neighbours' shade.
        float depth = mix(mix(.22,.42,pale), 1.1, smoothstep(.1,.85,reach));
        depth *= 1. + tone*mix(.73,.41,pale) + clump*mix(.53,.29,pale);
        #ifdef STRAND
          depth *= .82+.37*reach;
        #endif
        outgoingLight *= mix(1., depth, furry);
        // Two highlights along each hair, one off its surface and a deeper, coloured one.
        vec3 strand = normalize(flow + normal*(.34 + .5*tone + .26*clump));
        #if NUM_DIR_LIGHTS > 0
        for (int i=0; i<NUM_DIR_LIGHTS; i++) {
          vec3 l = directionalLights[i].direction;
          float facing = smoothstep(-.25,.45,dot(normal,l));
          float th = dot(strand, normalize(l+eye));
          float s = sqrt(max(0.,1.-th*th));
          float a = pow(s,90.), b = pow(s,18.);
          vec3 sheen = vec3(.030,.028,.027)*a*(.35+1.5*hair.g) + (pigment*.17 + vec3(.0024,.0023,.0024))*b;
          ${pale ? (part === 'limb' ? 'sheen *= .35;' : 'sheen *= .55;') : ''}
          // Pale fur scatters light through the rim of the coat.
          float through = pow(max(0.,1.-dot(normal,eye)),2.)*max(0.,.35+dot(-eye,l)*.65);
          vec3 sun = directionalLights[i].color;
          // Off black fur the glint is close to white, whatever the hour: tinted, he turns brown at sunset.
          vec3 glint = mix(vec3(dot(sun,vec3(.3,.55,.15)))*vec3(.96,1.,1.07), sun, .25+.75*pale);
          // Backlit guard hairs pick up a fine edge even on black velvet.
          vec3 scatter = mix(vec3(.01,.014,.022),pigment*.24,pale);
          #ifdef STRAND
          scatter += vec3(.039,.041,.045)*(.48+.88*hair.g);
          #endif
          // Soft sky reflection on the guard hairs defines a dark
          // shoulder even when the cat walks away from the light.
          float silver = pow(1.-clamp(dot(normal,eye),0.,1.), 3.) * (.32+.68*facing);
          outgoingLight += furry*(glint*sheen*facing*depth + sun*scatter*through*reach
            + vec3(.016,.021,.03)*glint*silver*(1.-pale)*reach);
        }
        #endif
        outgoingLight *= vAmbient.x;
        float fuzz = pow(clamp(1.-dot(normal,eye),0.,1.),2.7);
        outgoingLight += vAmbient.y*furry*reach*fuzz*vec3(.079,.061,.049);
        outgoingLight += vec3(.04,.033,.022)*vStroke*(.6+tone);
        outgoingLight *= 1.-.19*vStroke;
        // Cream fur keeps its modelling in full sun.
        vec3 over = max(outgoingLight-.49,vec3(0.));
        outgoingLight -= over*over/(over+.49);
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'coat-' + part + (pale ? '-stray' : '') + (ink ? '-ink' : '');
  return mat;
}

/**
 * The coat gives way first when a phone can't keep up: more than one late frame in ten takes a fifth of the shells away (two
 * fifths if most are late), down to a quarter. Easy seconds give them back, but not to a level that has already failed. With
 * fewer shells the fur is a little coarser and no shorter.
 */
export const coat = {
  quality: 1, frames: 0, late: 0, held: 0, wait: 8000, tried: false,
  pace(ms) {
    if (ms > 100) return; // (a tab coming back, or a chapter loading)
    this.frames++;
    this.held += ms;
    if (ms > 21) this.late++;
    if (this.frames < 40) return;
    const late = this.late / this.frames;
    this.frames = this.late = 0;
    if (late > .1) {
      // A thicker coat this phone could not hold is tried again only after a longer and longer wait.
      if (this.tried) this.wait = Math.min(240000, this.wait * 3);
      this.quality = Math.max(.25, this.quality * (late > .5 ? .6 : .8));
      this.tried = false;
      this.held = 0;
    } else if (this.quality < 1 && this.held > this.wait) {
      this.quality = Math.min(1, this.quality * 1.25);
      this.tried = true;
      this.held = 0;
    }
  },
};

// Decimating two grids independently leaves dark crescents around
// shoulders and haunches. Keep every edge of the sewn ring, fanning
// the coarser interior triangles out to meet it on either side.
function sewnGrid(grid, step) {
  const { rows, cols, at, opening, cuts, legs } = grid;
  const axis = (n, breaks=[]) => {
    const marks = [...new Set([0,...breaks,n])].sort((a,b)=>a-b);
    const points = [0];
    for (let i=1;i<marks.length;i++) {
      const span = marks[i]-marks[i-1], count = Math.max(1,Math.round(span/step));
      for (let t=1;t<=count;t++) points.push(marks[i-1]+Math.round(span*t/count));
    }
    return points;
  };
  const u=axis(rows,cuts?.[0]), v=axis(cols,cuts?.[1]);
  const out=[];
  for (let k=0;k<(legs??1);k++) {
    const point=(x,y)=>at(x,y%cols,k);
    for (let i=1;i<u.length;i++) for (let j=1;j<v.length;j++) {
      const a=u[i-1], b=u[i], c=v[j-1], d=v[j];
      const x=(a+b)/2, y=(c+d)/2;
      if (opening?.(x,y)) continue;
      const ac=point(a,c), ad=point(a,d), bc=point(b,c), bd=point(b,d);
      if (legs) {
        out.push(ac,ad,bc);
        if (b===rows) for (let t=c;t<d;t++) out.push(ad,point(b,t+1),point(b,t));
        else out.push(ad,bd,bc);
      } else if (opening(a-.5,y) || opening(b+.5,y)) {
        const left = opening(a-.5,y);
        for (let t=c;t<d;t++) {
          if (left) out.push(point(a,t),bc,point(a,t+1));
          else out.push(ad,point(b,t),point(b,t+1));
        }
        if (left) out.push(ad,bc,bd);
        else out.push(ac,bc,ad);
      } else if (opening(x,c-.5) || opening(x,d+.5)) {
        const low = opening(x,c-.5);
        for (let t=a;t<b;t++) {
          if (low) out.push(point(t,c),point(t+1,c),ad);
          else out.push(point(t,d),bc,point(t+1,d));
        }
        if (low) out.push(ad,bc,bd);
        else out.push(ac,bc,ad);
      } else out.push(ac,bc,ad,ad,bc,bd);
    }
  }
  return out;
}

/**
 * Concentric copies of the skin in one instanced draw, outermost first so the tips hide the roots before those are shaded.
 * `grid` is { rows, cols, at(i, j), reverse }, the skin's own vertices as a lattice: shells walk it at half or quarter
 * density. Distance picks the density and the number of shells, so a cat across the garden costs a few hundred triangles.
 */
export function grow(mesh, vertices, grid, most) {
  const src = mesh.geometry, g = new THREE.InstancedBufferGeometry();
  const cut = (a) => new THREE.BufferAttribute(a.array.slice(0, vertices * a.itemSize), a.itemSize, a.normalized);
  // The animated sleeves, their guard hairs and the shadow caster use
  // the very same vertices. Copying them leaves fur in the bind pose.
  for (const [k, a] of Object.entries(src.attributes)) g.setAttribute(k, a.count===vertices ? a : cut(a));
  for (const [k, list] of Object.entries(src.morphAttributes)) g.morphAttributes[k] = list.map(cut);
  const lattice = (n) => {
    if (n>1 && grid.anchor) return sewnGrid(grid,n);
    const out = [];
    for (let k = 0; k < (grid.legs ?? 1); k++)
      shadowGrid(grid.rows, grid.cols, Math.max(6, Math.round(grid.rows / n)), Math.max(8, Math.round(grid.cols / n)), (i, j) => grid.at(i, j, k), grid.reverse, out, grid.opening);
    return out;
  };
  // The full sleeve and mantle have 15,000 triangles between them.
  // Repeating that surface in both passes at walking distance cost
  // more than the garden itself. Reserve it for a true close-up.
  const near = lattice(grid.fine ?? 2), mid = lattice(3), far = lattice(4);
  g.setIndex([...far, ...mid, ...near]);
  g.boundingSphere = src.boundingSphere;
  let deepest = 0;
  const len = g.attributes.furAt;
  for (let i = 0; i < len.count; i++) deepest = Math.max(deepest, len.getW(i));

  // Two passes. The mask finds the hair in front at every sample and writes only depth; the coat then shades exactly
  // those samples, once each. Shading every shell as it was drawn cost twice as much in a close-up.
  const base = mesh.material, layers = { value: most };
  const draw = (pass, options) => {
    const mat = lambert(options);
    mat.color = base.color;
    mat.userData = base.userData;
    mat.onBeforeCompile = (sh, renderer) => {
      base.onBeforeCompile(sh, renderer);
      sh.uniforms.layers = layers;
      sh.vertexShader = '#define SHELL\n' + sh.vertexShader;
      sh.fragmentShader = `#define SHELL\n#define ${pass}\n` + sh.fragmentShader;
    };
    mat.customProgramCacheKey = () => base.customProgramCacheKey() + pass;
    let m;
    if (mesh.isSkinnedMesh) {
      m = new THREE.SkinnedMesh(g, mat);
      m.bind(mesh.skeleton, mesh.bindMatrix);
      m.boundingSphere = mesh.boundingSphere;
    } else {
      m = new THREE.Mesh(g, mat);
      m.morphTargetInfluences = mesh.morphTargetInfluences;
    }
    m.name = 'fur';
    m.raycast = () => {};
    return m;
  };
  const shell = draw('MASK', { alphaToCoverage: true, colorWrite: false });
  const shade = draw('SHADE', { depthFunc: THREE.EqualDepth, depthWrite: false });
  shade.receiveShadow = mesh.receiveShadow = true;
  shell.renderOrder = -2;
  shade.renderOrder = -1;
  shell.add(shade);
  const { radius } = base.userData;
  let detail = 0;
  shell.onBeforeRender = (renderer, scene, camera) => {
    const pixels = projectedRadius(grid.anchor??shell,radius,renderer,camera);
    const size = pixels * Math.sqrt(coat.quality);
    // Overlap the thresholds so breathing does not toggle tessellation.
    const full = grid.fine === 1 ? 215 : 144;
    const portrait = base.userData.headShade.value.w>0;
    detail = portrait || size > full*(detail===2 ? .86 : 1) ? 2 : size > (detail ? 79 : 92) ? 1 : 0;
    const limit = detail===2 ? most : detail ? 8 : 6;
    const depth = grid.anchor ? .33 : deepest;
    g.instanceCount = layers.value = portrait ? Math.round(Math.max(3,Math.min(most,deepest*pixels*.5)*coat.quality)) :
      Math.round(Math.max(2,Math.min(limit,depth*pixels*.48)*coat.quality));
    if (detail===2) g.setDrawRange(far.length+mid.length,near.length);
    else if (detail) g.setDrawRange(far.length,mid.length);
    else g.setDrawRange(0,far.length);
    shell.material.uniformsNeedUpdate = shade.material.uniformsNeedUpdate = true;
  };
  return shell;
}
