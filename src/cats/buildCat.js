import { shadowGrid, shadowSurface, sphereShadow } from './shadow.js';
import { bodyMesh } from './mantle.js';
import { makeLimb, joinLimbs } from './limbs.js';
import * as THREE from 'three';
import { GeoBatch, unit, smoothstep as sm, smoothGeo, clamp } from '../util/geo.js';
import { buildFace } from './face.js';
import { coatMaterial, comb, grow } from './fur.js';

function leg(app, index, material) {
  const { legLen: L, legR: r, bodyW, bodyL } = app.dims;
  const { socks, legBand } = app.shapes;
  const c = app.colors;
  const front = index < 2;
  const band = legBand?.leg === index ? legBand : null;
  const pivot = new THREE.Group();
  pivot.position.set((index % 2 ? 1 : -1) * bodyW * 0.57, 0, front ? bodyL * (app.dims.foreleg ?? 1.24) : 0);
  const b = new GeoBatch();
  const paw = new THREE.Color(c.paw);
  const tabby = new THREE.Color(c.stripe ?? c.fur);
  makeLimb(pivot, app, index, (x, y, z, o) => {
      const side = index % 2 ? 1 : -1;
      const outside = x * side,
        f = 1 + y;
      // The upper edge of each sock wanders round the wrist. The black
      // spot on his right is mostly on the back, just above his paw.
      const wobble = 0.023 * Math.sin(x * 3 + 1.6 * z) + 0.026 * x - 0.022 * z;
      let d = socks[index] - f + wobble;
      if (!c.stripe && front) {
        if (band) {
          const crest = band.y + 0.037 * outside - 0.011 * z + 0.021 * Math.sin(2 * x + z);
          const slash = 0.053 - Math.hypot(0.35 * (z - 0.13 - 1.5 * (f - 0.35)), 0.47 * (f - 0.35));
          d = Math.max(d, band.w - 0.024 * x - Math.abs(f - crest), Math.min(slash, 0.18 * (outside - 0.48)));
          d = Math.max(d, -0.189 * (x + 0.68) - Math.abs(f - 0.766) * 0.239);
        } else {
          const wrist = Math.hypot(0.211 * (z + 0.85), f - 0.149) - 0.145;
          d = Math.min(d, wrist, 0.858 - x + 0.84 * Math.abs(f - 0.179));
          d = Math.max(d, 0.7 - f - 0.117 * outside - 0.167 * Math.max(0, z));
        }
      }
      if (!c.stripe) return o.setRGB(clamp(0.5 + d / 0.2, 0, 1), 0.76 + 0.24 * sm(-1, 0.61, z), 0); // (see the body)
      const white = sm(-0.031, 0.031, d + 0.008 * Math.sin(18 * x + 43 * f));
      o.setHex(c.fur).lerp(paw, white);
      if (c.stripe) {
        const bands = Math.abs(f - 0.21 * x * 0.32 + 0.09 * z - 0.79);
        o.lerp(tabby, 0.65 * sm(0.088, 0.029, bands) * (1 - white));
      }
      return o.multiplyScalar(0.76 + 0.24 * sm(-1, 0.61, z));
  });

  // Place the paw about its sole so the actor can cancel leg stretch without
  // breaking contact. Four toe lobes, with the middle pair slightly ahead.
  const foot = new THREE.SphereGeometry(1, 48, 20);
  const clefts = x => sm(.15,0,Math.min(Math.abs(x), Math.abs(Math.abs(x)-.5)));
  const fp = foot.attributes.position;
  for (let i = 0; i < fp.count; i++) {
    const x = fp.getX(i),
      y = fp.getY(i),
      z = fp.getZ(i);
    const cleft = clefts(x)*sm(.26,.82,z);
    const heel = sm(.38,-.56,z)*Math.max(0,y);
    fp.setXYZ(i, x*(.96+.091*z), Math.max(-.8,y+.56*heel-.32*cleft-.165*sm(-.23,-.8,y)),
      z-.157*cleft+.052*sm(.65,.33,Math.abs(x))*sm(.4,.86,z));
  }
  b.addFn(
    smoothGeo(foot),
    (x, y, z, o) =>
      o
        .copy(paw)
        .multiplyScalar(
          0.59 +
            0.41 * sm(-0.84, 0.19, y) -
            0.09 * sm(0.53, 1.3, y) -
            0.38 * clefts(x) * sm(.32,.74,z)
        ),
    [0, 0.654 * r, 0.516 * r],
    [0, 0, 0],
    [1.19 * r, 0.817 * r, 1.518 * r]
  );
  // The bean shapes sit flush in the sole. They show when a paw rolls
  // toward us in a loaf, or when a hind foot kicks up with the toy.
  b.add(unit.sphereLo, c.pad, [0, 0.03 * r, 0.31 * r], [0, 0, 0], [0.54 * r, 0.051 * r, 0.43 * r]);
  for (const s of [-1, 1]) {
    b.add(unit.sphereLo, c.pad, [s * 0.31 * r, 0.04 * r, 0.13 * r], [0, 0, 0], [0.31 * r, 0.056 * r, 0.28 * r]);
    b.add(unit.sphereLo, c.pad, [s * 0.245 * r, 0.025 * r, 1.266 * r], [0, -s * 0.18, 0], [0.19 * r, 0.052 * r, 0.277 * r]);
    b.add(unit.sphereLo, c.pad, [s * 0.625 * r, 0.043 * r, 0.874 * r], [0, -s * 0.52, 0], [0.163 * r, 0.056 * r, 0.229 * r]);
  }
  const footVerts = b.parts[0].attributes.position.count;
  const pawMesh = b.mesh(material, { cast: true });
  comb(pawMesh.geometry, (x, y, z, i) => { x/=r; y=y/r-.7; z=z/r-.5;
    return [x, y, z*.24, i < footVerts ? .045*sm(-.45,.1,y) : 0]; }, (x, y, z, i, f) => f.set(0, .15, 1));
  const footGrid = sphereShadow(pawMesh, 48, 20, 12, 7);
  // Keep the pink pads just proud of the sole. Making both perfectly
  // flat here causes flicker when the cat shows us a paw during a kick.
  const sole = pawMesh.geometry.attributes.position;
  for (let j = 0; j < sole.count; j++) sole.setY(j, Math.max(-.015*r, sole.getY(j)));
  // Open the digits before contact, then curl them over the lure.
  // Keep the heel still and carry the pads with the toes.
  const open = sole.clone(), grip = sole.clone();
  for (let j=0;j<sole.count;j++) {
    const x = sole.getX(j), y = sole.getY(j), z = sole.getZ(j);
    const tip = sm(.48,1.79,z/r);
    const spread = Math.tanh(x*5/r)+Math.tanh((x/r-.58)*8)+Math.tanh((x/r+.58)*8);
    open.setXYZ(j,x+.12*r*tip*spread,y+.116*r*tip*tip,z+.152*r*tip);
    grip.setXYZ(j,x*(1-.105*tip),y*(1+.175*tip),z-.302*r*tip*tip);
  }
  pawMesh.geometry.morphAttributes.position = [open,grip];
  pawMesh.updateMorphTargets();
  pivot.userData.digits = pawMesh.morphTargetInfluences;
  // Unique toe vertices for contact. The pads add at most .015r.
  const outline = new Float32Array(fp.count*3);
  for (let j=0; j<fp.count; j++) {
    outline[j*3] = fp.getX(j)*1.19*r;
    outline[j*3+1] = (fp.getY(j)*.817+.654)*r;
    outline[j*3+2] = (fp.getZ(j)*1.518+.516)*r;
  }
  pivot.userData.outline = outline;
  // Cancel leg scaling before rotating the paw around the contact
  // sample, otherwise lifting the wrist shears the toes and drags the sole.
  const ankle = new THREE.Group();
  ankle.position.set(0, -L - 0.25 * r, 0.55 * r);
  const footPivot = new THREE.Group();
  pawMesh.position.z = -0.55 * r;
  footPivot.add(pawMesh);
  const down = grow(pawMesh, footVerts, footGrid, 6);
  down.position.copy(pawMesh.position);
  footPivot.add(down);
  ankle.add(footPivot);
  pivot.add(ankle);
  pivot.userData.paw = ankle;
  pivot.userData.foot = footPivot;
  return pivot;
}

// Keep the six animation and collision joints, but skin one soft taper over
// them. The tip remains a child of the last joint for volume sampling.
function buildTail(app, material, torso) {
  const { tailLen: length, tailR: radius, bodyH, bodyL } = app.dims;
  const n = 6,
    step = length / n;
  const base = new THREE.Group();
  const tail = [];
  let parent = base;
  for (let i = 0; i <= n; i++) {
    const joint = new THREE.Bone();
    if (i) joint.position.y = step;
    parent.add(joint);
    if (i < n) tail.push(joint);
    parent = joint;
  }
  const profile = [];
  for (let i = 0; i <= 36; i++) {
    const t = i / 36;
    profile.push(new THREE.Vector2(radius * (1 - 0.39 * t * t), length * t));
  }
  for (let i = 1; i <= 4; i++) {
    const a = (Math.PI * i) / 8;
    profile.push(new THREE.Vector2(0.61 * radius * Math.cos(a), length + 0.61 * radius * Math.sin(a)));
  }
  const geo = new THREE.LatheGeometry(profile, 20);
  const p = geo.attributes.position;
  const indices = [],
    weights = [],
    colors = [];
  const c = app.colors;
  const fur = new THREE.Color(c.fur),
    stripe = new THREE.Color(c.stripe ?? c.fur);
  const color = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) / step;
    // Quadratic weights keep the curve tangent through each joint,
    // particularly at the tip when a happy tail curls over.
    const j = Math.floor(t);
    const f = t - j;
    indices.push(clamp(j - 1, 0, n - 1), Math.min(j, n - 1), Math.min(j + 1, n - 1), 0);
    weights.push(0.5 * (1 - f) ** 2, 0.5 + f - f * f, 0.5 * f * f, 0);
    color.copy(fur).lerp(stripe, sm(0.3, 0.12, Math.abs(t / 1.6 - Math.round(t / 1.6))));
    color.toArray(colors, 3 * i);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(indices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));
  comb(geo, (x,y,z) => {
    const a = Math.hypot(x,z)||1, t = y/length;
    // The last hairs lie over the dome, avoiding a whorl where the
    // radial coordinates meet at the tip.
    const end = sm(length+.61*radius,length-.6*radius,y);
    return [x/a,z/a,y/(1.05*app.dims.headR),.125*sm(-.02,.1,t)*end*(app.colors.stripe ? 1.05 : 1)];
  },(x,y,z,i,f)=>f.set(.36*sm(.86,1,y/length),1,0));
  const mesh = new THREE.SkinnedMesh(geo, material);
  mesh.castShadow = true;
  const ring = (i, j) => j * profile.length + i;
  shadowSurface(mesh, shadowGrid(profile.length - 1, 20, 15, 8, ring, true));
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(), length + radius);
  base.add(mesh);
  base.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(tail));
  base.add(grow(mesh, p.count, { rows: profile.length - 1, cols: 20, at: ring, reverse: true, fine: 1 }, 9));
  base.position.set(0, bodyH, -0.3 * bodyL);
  torso.add(base);
  return tail;
}

export function buildCat(app) {
  const d = app.dims;
  const material = coatMaterial(d.headR, 'limb', 4, !app.colors.stripe);
  const root = new THREE.Group(),
    tilt = new THREE.Group(),
    torso = new THREE.Group();
  root.add(tilt);
  tilt.add(torso);
  torso.position.set(0, d.legLen, -0.62 * d.bodyL);

  const ink = app.colors.stripe ? null : [app.colors.fur, app.colors.white].map((c) => new THREE.Color(c));
  const mantle = coatMaterial(d.headR, 'body', 12, !app.colors.stripe, ink);
  mantle.color = material.color;
  const body = bodyMesh(app, mantle);
  const limb = coatMaterial(d.headR, 'shaft', 4, !app.colors.stripe, ink);
  limb.color = material.color;
  const neck = new THREE.Group();
  neck.position.set(0, d.bodyH, 1.5 * d.bodyL);
  const face = buildFace(app, material);
  // A head drawn smaller sits further forward on the neck: his nose reaches as far as before and the nape stays inside the skull when he curls up.
  face.head.scale.setScalar(d.headScale ?? 1);
  face.head.position.set(0, .15, .8).multiplyScalar(d.headR * (1 - (d.headScale ?? 1)));
  neck.add(face.head);
  const legs = [0, 1, 2, 3].map((i) => leg(app, i, material));
  const limbs = joinLimbs(legs, limb, d, body);
  torso.add(body, neck, ...legs, limbs);
  // Breathing, a stroke and the weight transfer before a swat transform
  // the mantle locally. Its coat must inherit that exact transform.
  // Both sides of each armhole share a single projected coat depth.
  body.userData.grid.anchor = limbs.userData.grid.anchor = torso;
  body.add(grow(body, body.userData.skinVertices, body.userData.grid, 13));
  limbs.add(grow(limbs, limbs.geometry.attributes.position.count, limbs.userData.grid, 13));
  const tail = buildTail(app, material, torso);
  return { root, tilt, torso, body, age: app.age ?? 0, neck, ...face, legs, limbs, tail, material, dims: d };
}
