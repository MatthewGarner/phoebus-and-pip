import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { shadowGrid, shadowSurface } from './shadow.js';
import { comb as furComb } from './fur.js';
import * as THREE from 'three';
import { clamp, smoothstep as sm, lerp } from '../util/geo.js';

// The action tracks and the path follower supply sole targets. The visible
// limb has its own coordinates and never inherits the stretch of the target.
const slices = 36,
  sides = 20;
const radial = Array.from({ length: sides }, (_, i) => [
  Math.sin((i * 2 * Math.PI) / sides),
  Math.cos((i * 2 * Math.PI) / sides),
]);
export function makeLimb(pivot, app, index, pigment) {
  const { legR: r, legLen: L } = app.dims;
  const front = index < 2;
  const rest = [], axes = [],
    colours = [],
    indices = [],
    rings = [];
  const col = new THREE.Color();
  for (let i = 0; i <= slices; i++) {
    const u = i / slices;
    const f = 1.35 * u;
    const muscle = sm(0.371, 1.146, f) * (front ? sm(1.3, 0.8, f) : 1);
    const width = (0.865 + 0.055 * Math.sin(9 * f) + muscle * (front ? 0.437 : 1.046)) * sm(0, 0.056, u) * sm(1, front ? 0.62 : 0.66, u);
    const depth = width * (1 + muscle * (front ? 0.12 : 0.275));
    rings.push({ p: new THREE.Vector3(), width, depth });
    for (let j = 0; j < sides; j++) {
      const [x, z] = radial[j];
      rest.push(x * r * width, (f - 1) * L, z * r * depth);
      axes.push(x, 0, z);
      pigment(x * width, f - 1, z * depth, col);
      colours.push(col.r, col.g, col.b);
      if (i < slices) {
        const a = i * sides + j,
          b = i * sides + ((j + 1) % sides);
        indices.push(a, b, a + sides, b, b + sides, a + sides);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setIndex(indices);
  for (let i=0; i<=slices; i++) {
    const delta = rings[Math.max(i-1,0)].width - rings[Math.min(i+1,slices)].width;
    for (let j=0; j<sides; j++) axes[3*(i*sides+j)+1] = delta;
  }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(rest, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(axes, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  furComb(geo, (x, y, z, i) => { const u = Math.floor(i/sides)/slices, [a,c] = radial[i%sides]; return [a, c, -1.35*u*L/(1.05*app.dims.headR), (app.dims.fluff??1)*(.05+.07*sm(.35,.8,u))*sm(.0,.08,u)]; });
  Object.assign(pivot.userData, {
    profile: geo,
    rings,
    front,
    shoulder: new THREE.Vector3(),
    elbow: new THREE.Vector3(),
    wrist: new THREE.Vector3(),
  });
}

// One draw for all four legs. Send just the centre and width of each
// ring. Both passes reconstruct the same oval at all 20 sample points.
const ringCount = slices + 1;
const expand = `
  int k = gl_VertexID / ${sides};
  int ring = k % ${ringCount};
  vec4 joint = joints[k];
  vec3 line = joints[ring == ${slices} ? k : k+1].xyz - joints[ring == 0 ? k : k-1].xyz;
  float invLength = inversesqrt(max(dot(line,line),1.e-8));
  vec3 along = line * invLength;
  vec3 ref = abs(along.x) > .975 ? vec3(0.,1.,0.) : vec3(1.,0.,0.);
  vec3 side = normalize(ref - along * dot(along,ref));
  vec3 outward = cross(side,along);
  vec3 surface = joint.xyz + (side*position.x + outward*position.z)*joint.w;
  vec3 placed = surface + support.xyz * max(0., support.w-dot(support.xyz,surface));
`;
const comb = `
  float u = float(ring) / ${slices}.;
  bool fore = k < ${2*ringCount};
  float slope = normal.y * (fore ? shape.z : shape.w) * invLength;
  vec3 strand = side * normal.x + outward * normal.z + along * slope;
  vec3 flank = vec3(surface.xy * shape.xy - vec2(0.,.62), fore ? .38 : -.38);
  vec3 objectNormal = mix(strand, flank, smoothstep(.55,.96,u));
`;

export function joinLimbs(legs, material, dims) {
  const profiles = legs.map(l => l.userData.profile);
  const geometry = mergeGeometries(profiles);
  const shadow = [];
  legs.forEach((l, index) => {
    delete l.userData.profile;
    shadowGrid(slices,sides,10,9,(i,j)=>(index * ringCount + i)*sides+j,true,shadow);
  });
  const joints = new Float32Array(4*ringCount*4);
  const shape = new THREE.Vector4(1/dims.bodyW, 1/dims.bodyH, 0, 0);
  const support = new THREE.Vector4(0,1,0,-100);
  const mesh = new THREE.Mesh(geometry,material);
  mesh.castShadow = true;
  mesh.customDepthMaterial = new THREE.MeshDepthMaterial();
  for(const mat of [material,mesh.customDepthMaterial]) {
    const depth = mat === mesh.customDepthMaterial;
    const previous = mat.onBeforeCompile;
    const coat = depth ? '' : mat.customProgramCacheKey(); // (his coat and Pip's compile to different shaders)
    mat.customProgramCacheKey = () => depth ? 'legDepth' : 'legPaint-' + coat;
    mat.onBeforeCompile = (shader,renderer) => {
      previous.call(mat,shader,renderer);
      Object.assign(shader.uniforms,{ joints:{value:joints}, shape:{value:shape}, support:{value:support} });
      shader.vertexShader = 'uniform vec4 joints['+4*ringCount+'], shape, support;\n' +
        shader.vertexShader.replace('void main() {','void main() {\n'+expand)
          .replace('#include <beginnormal_vertex>',comb)
          .replace('vec3 transformed = vec3( position );','vec3 transformed = placed;').replace('#include <begin_vertex>','vec3 transformed = placed;');
    };
  }
  mesh.userData = {joints,shape,support};
  // All four legs as one lattice. The shells' winding needs each leg closed,
  // so rows run through a leg and columns step leg by leg.
  mesh.userData.grid = { legs: 4, rows: slices, cols: sides, at: (i, j, leg) => (leg * ringCount + i) * sides + j, reverse: true };
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0,0,dims.bodyL*.62), dims.bodyL*3);
  shadowSurface(mesh,shadow);
  // Mirror the vertex shader on demand for CPU raycasts and the pose room.
  mesh.getVertexPosition = (index, target) => {
    const k = Math.floor(index/sides), ring = k%ringCount;
    tangent.fromArray(joints,4*(ring === slices?k:k+1)).sub(point.fromArray(joints,4*(ring?k-1:k))).normalize();
    across.copy(Math.abs(tangent.x)>.975 ? Y : X);
    across.addScaledVector(tangent,-across.dot(tangent)).normalize();
    outward.crossVectors(across,tangent);
    const p=geometry.attributes.position, scale=joints[4*k+3];
    target.fromArray(joints,4*k).addScaledVector(across,p.getX(index)*scale).addScaledVector(outward,p.getZ(index)*scale);
    return target.addScaledVector(support,Math.max(0,support.w-target.dot(support)));
  };
  return mesh;
}

const point = new THREE.Vector3(),
  axis = new THREE.Vector3(),
  pole = new THREE.Vector3();
const across = new THREE.Vector3(),
  outward = new THREE.Vector3(),
  tangent = new THREE.Vector3();
const X = new THREE.Vector3(1, 0, 0),
  Y = new THREE.Vector3(0, 1, 0);
const inv = new THREE.Matrix4(),
  matrix = new THREE.Matrix4();
// Smooth a corner over a short span without rounding the foot or shoulder.
function corner(t, at, w) {
  const u = t - at;
  return u < -w ? 0 : u > w ? u : ((u + w) * (u + w)) / (4 * w);
}

export function solveLimbs(cat) {
  const { rig: r, anim } = cat,
    { legLen: L, legR: R } = r.dims;
  const rest = Math.min(1, anim.lie + anim.curl + anim.flop),
    sit = anim.sit * (1 - rest);
  const sidePose = Math.min(1, anim.flop + anim.curl + anim.pose.kick);
  const tilt = r.torso.rotation.x,
    co = Math.cos(tilt),
    si = Math.sin(tilt);
  const radius = R * (1 - 0.109 * r.age);
  inv.copy(r.torso.matrixWorld).invert();
  const { joints, shape, support } = r.limbs.userData;
  // A unit plane in torso space also handles Pip's non-unit scale.
  const e = r.torso.matrixWorld.elements;
  const floor = cat.rigY === null && !cat.airY ? cat.groundY - cat.lift : -100;
  support.set(e[1],e[5],e[9],floor-e[13]).multiplyScalar(1/Math.max(.00001,Math.hypot(e[1],e[5],e[9])));
  let cursor = 0;
  for (const leg of r.legs) {
    const { rings, front, shoulder, elbow, wrist, foot } = leg.userData;
    matrix.multiplyMatrices(inv, foot.matrixWorld);
    // The last ring lives inside the heel. Wrist / hock rotate with the
    // paw even when an action rolls the cat onto its back.
    point.set(0, radius * 0.699, -radius * 0.317).applyMatrix4(matrix);
    // Fold the wrist back along the forearm when the chest is down.
    // Keep the heel inside the paw while the toes stay flat.
    const angle = front ? 0.126 + 1.308 * rest : 0.5 + 0.727 * Math.max(sit, rest);
    const length = L * (front ? 0.223 : 0.461);
    wrist.set(0, radius * 0.699 + length * Math.cos(angle), -radius * 0.317 - length * Math.sin(angle)).applyMatrix4(matrix);
    const reachZ = (point.z - leg.position.z) * co + (point.y - leg.position.y) * si;
    const rise = L * ((front ? 0.471 : 0.536) - (front ? 0.67 : 0.066) * sit - 0.203 * rest);
    const advance = reachZ * (0.423 - 0.27 * rest) + L * (front ? 0.01 - 0.028 * sit : -0.106 - 0.31 * sit);
    shoulder.copy(leg.position);
    shoulder.y += co * rise + si * advance;
    shoulder.z += co * advance - si * rise;
    shoulder.x *= 0.922 - (front ? 0.046 : 0.223) * sit;
    // Two fixed-length bones and a gliding shoulder blade. If an action
    // reaches beyond full extension, the shoulder goes with the reach.
    const upper = L * (front ? 0.581 : 0.663),
      lower = L * (front ? 0.609 : 0.647);
    axis.subVectors(wrist, shoulder);
    let dist = axis.length();
    if (dist < 1e-5) axis.set(0, -1, 0);
    else axis.multiplyScalar(1 / dist);
    dist = clamp(dist, Math.abs(upper - lower) + 0.005, (upper + lower) * 0.997);
    shoulder.copy(wrist).addScaledVector(axis, -dist);
    const along = (dist * dist + upper * upper - lower * lower) / (2 * dist);
    const flex = Math.sqrt(Math.max(0, upper * upper - along * along));
    const sign = front ? -1 : 1;
    pole.set(Math.sign(leg.position.x) * (0.04 + 0.18 * sidePose), si * sign, co * sign);
    pole.addScaledVector(axis, -pole.dot(axis)).normalize();
    elbow.copy(shoulder).addScaledVector(axis, along).addScaledVector(pole, flex);

    // A swept oval from the heel through the two joints into the body.
    // The frame follows the centreline, so the sock stays put as it bends.
    const a = front ? 0.165 : 0.24,
      b = front ? 0.551 : 0.578;
    for (let i = 0; i <= slices; i++) {
      const u = i / slices,
        v = corner(u, a, 0.154),
        w = corner(u, b, 0.257);
      const k0 = (u - v) / a,
        k1 = (v - w) / (b - a),
        k2 = w / (1 - b);
      rings[i].p
        .copy(point)
        .multiplyScalar(1 - k0)
        .addScaledVector(wrist, k0 - k1)
        .addScaledVector(elbow, k1 - k2)
        .addScaledVector(shoulder, k2);
      // Blend the top of the leg into the shoulder instead of letting
      // the last ring end in a crease above the elbow.
      const tuck = sm(0.485, 1, u);
      const cap = tuck * L * (front ? 0.24 + 0.262 * sit : 0.18) * (1 - rest);
      rings[i].p.y += co * cap;
      // Inverse pitch converts a vertical rise into torso space.
      // Using +sin here folded the shoulder back down into a sitting elbow.
      rings[i].p.z -= si * cap;
      rings[i].p.x *= 1 - 0.225 * tuck;
      if (front) { // the upper arm lies inside the chest; only its muscle shows through the coat
        const sink = sm(.4,.8,u) * L * r.dims.elbowTuck * sit;
        rings[i].p.z -= co * sink; rings[i].p.y -= si * sink;
      }
      if (front && r.dims.foreleg) {
        // However far he reaches, the shoulder stays under the coat of a narrow chest.
        const bury = sm(.46, .86, u) * (1 - sit);
        rings[i].p.z += bury * Math.min(0, .98 * r.dims.bodyL - rings[i].p.z);
        rings[i].p.x *= 1 - .22 * bury;
      }
      if (front && anim.pet) {
        // A folding wrist mustn't push the shoulder through the bib.
        const settle = L * (.195+.08*anim.pet.pressure) * sit * sm(.58,.94,u);
        rings[i].p.y -= si * settle;
        rings[i].p.z -= co * settle;
      }
    }
    const size = radius * (1 - 0.139 * rest - (front ? 0.058 : 0.095) * sit);
    if (front) shape.z = size;
    else shape.w = size;
    for (let i = 0; i <= slices; i++) {
      const p = rings[i].p;
      const press = front ? 1 - sit * 0.134 * sm(0.29, 0.71, i / slices) : 1;
      joints[cursor++] = p.x;
      joints[cursor++] = p.y;
      joints[cursor++] = p.z;
      joints[cursor++] = size * press / R;
    }
  }
}
