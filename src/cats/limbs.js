import { shadowGrid, shadowSurface } from './shadow.js';
import * as THREE from 'three';
import { clamp, smoothstep as sm, lerp } from '../util/geo.js';

// Each arm ends in the perimeter of an opening on the moving mantle.
// The last ring uses the mantle's exact positions, normals and pigment.
// The wrist, elbow and shoulder guide the intervening skin.
const sides = 40, slices = 28, stride = (slices+1)*sides;
const radial = Array.from({length:sides}, (_,j) => {
  const a = 2*Math.PI*j/sides;
  return [Math.sin(a),Math.cos(a)];
});
const innerArm = [-1,1].map(side => radial.map(([x]) => ({
  drape: sm(-.3,.79,-side*x), shoulder: sm(-.85,-.1,-side*x), elbow: sm(.15,.81,-side*x),
})));
const vertex = (i,j,k) => k*stride + i*sides + j;

export function makeLimb(pivot, app, index, pigment) {
  const front = index < 2;
  const rings = [];
  for (let i=0;i<=slices;i++) {
    const t = i/slices;
    const forearm = sm(.13,.44,t);
    const muscle = sm(.36,.65,t);
    const ankle = .91 + .06*Math.cos(t*14) - .095*sm(.17,.04,t);
    const width = (ankle + .17*forearm + (front ? .155 : .49)*muscle)*sm(0,.051,t);
    rings.push({p:new THREE.Vector3(),width,depth:width*(1+.11*muscle)});
  }
  Object.assign(pivot.userData, {index, front, rings, pigment, shoulder:new THREE.Vector3(),
    elbow:new THREE.Vector3(), wrist:new THREE.Vector3()});
}

export function joinLimbs(legs, material, dims, body) {
  const g = new THREE.BufferGeometry();
  const pos = new THREE.BufferAttribute(new Float32Array(stride*12),3).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('position',pos);
  g.setAttribute('normal',pos.clone());
  g.setAttribute('flowAt',pos.clone());
  const colour = new THREE.BufferAttribute(new Float32Array(stride*12),3);
  const comb = new THREE.BufferAttribute(new Float32Array(stride*16),4);
  g.setAttribute('color',colour);
  g.setAttribute('furAt',comb);
  const mantle = new THREE.BufferAttribute(new Float32Array(stride*16),4);
  g.setAttribute('mantleAt',mantle);
  const indices=[], shadow=[];
  const base = new THREE.Color(), tip = new THREE.Color();
  for (const leg of legs) {
    const { index:k, pigment, rings } = leg.userData;
    const seam = leg.userData.seam = body.userData.seams[k];
    for (let i=0;i<=slices;i++) {
      const u = i/slices, {width,depth} = rings[i];
      for (let j=0;j<sides;j++) {
        const [x,z] = radial[j];
        const id = vertex(i,j,k);
        pigment(x*width,u*1.35-1,z*depth,base);
        tip.fromBufferAttribute(body.geometry.attributes.color,seam[j]);
        base.lerp(tip,sm(.54,.91,u));
        colour.setXYZ(id,base.r,base.g,base.b);
        const coat = body.geometry.attributes.furAt;
        const length = lerp((.058+.047*sm(.16,.72,u))*sm(.01,.13,u)*(dims.fluff??1),
          coat.getW(seam[j]),sm(.46,.89,u));
        comb.setXYZW(id,x,z,-1.35*u*dims.legLen/(1.05*dims.headR),length);
        // Extrapolate the torso's fur pattern along the arm. Both
        // sides of the cut must sample identical hairs at the rim.
        const v = seam[j], theta = Math.atan2(coat.getX(v),coat.getY(v));
        const a = theta+(1-u)*.89*x;
        mantle.setXYZW(id,Math.sin(a),Math.cos(a),coat.getZ(v)+(1-u)*1.27,sm(.64,.94,u));
      }
    }
    delete leg.userData.pigment;
    const at = (i,j) => vertex(i,j,k);
    shadowGrid(slices,sides,slices,sides,at,true,indices);
    shadowGrid(slices,sides,12,10,at,true,shadow);
  }
  g.setIndex(indices);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0,0,dims.bodyL*.62), dims.bodyL*3);
  const mesh = new THREE.Mesh(g,material);
  mesh.castShadow = true;
  mesh.userData.grid = { legs:4, rows:slices, cols:sides, at:vertex, reverse:true, fine:1 };
  shadowSurface(mesh,shadow);
  return mesh;
}

const support = new THREE.Vector4(), normalMatrix = new THREE.Matrix3();
const position = new THREE.Vector3(), normal = new THREE.Vector3(), edge = new THREE.Vector3();
const derivative = new THREE.Vector3(), direction = new THREE.Vector3();
const seamPoints = radial.map(()=>new THREE.Vector3()), seamNormals=radial.map(()=>new THREE.Vector3());
const knee = new THREE.Vector3(), centreOfSeam = new THREE.Vector3();
const inward = radial.map(()=>new THREE.Vector3()), grain = radial.map(()=>new THREE.Vector3());

function skin(r, leg, radius, rest, sit, reach) {
  const {rings, seam, index, front} = leg.userData;
  const {body,limbs} = r, {position:p,normal:n,flowAt:flow} = limbs.geometry.attributes;
  const g = body.geometry, morph = g.morphAttributes.normal;
  centreOfSeam.set(0,0,0);
  for (let j=0;j<sides;j++) {
    const v = seam[j];
    body.getVertexPosition(v,seamPoints[j]).applyMatrix4(body.matrix);
    centreOfSeam.add(seamPoints[j]);
    grain[j].fromBufferAttribute(g.attributes.flowAt,v).lerp(
      edge.fromBufferAttribute(g.attributes.flowSit,v),body.morphTargetInfluences[0]).transformDirection(body.matrix);
    const N = seamNormals[j].fromBufferAttribute(g.attributes.normal,v);
    normal.copy(N);
    for (let m=0;m<morph.length;m++) {
      const w = body.morphTargetInfluences[m];
      if (w!==0) N.addScaledVector(edge.fromBufferAttribute(morph[m],v).sub(normal),w);
    }
    N.applyNormalMatrix(normalMatrix);
  }
  centreOfSeam.multiplyScalar(1/sides);
  for (let j=0;j<sides;j++) {
    const d=inward[j].subVectors(centreOfSeam,seamPoints[j]);
    d.addScaledVector(seamNormals[j],-d.dot(seamNormals[j]));
  }
  const R = radius*(1-.095*rest);
  const side = index % 2 ? 1 : -1;
  const inner = innerArm[index % 2];
  const si = Math.sin(r.torso.rotation.x), co = Math.cos(r.torso.rotation.x);
  // Transport the frame from the chest down. Starting at a flexed
  // wrist can carry a half-turn all the way to the shoulder, pinching
  // the elbow closed as its ring blends with the fixed opening.
  across.copy(X);
  for (let i=slices;i>=0;i--) {
    const u = i/slices, {p:centre,width,depth}=rings[i];
    tangent.subVectors(rings[Math.min(slices,i+1)].p,rings[Math.max(0,i-1)].p).normalize();
    tangent.lerp(edge.set(0,co,-si),sm(.42,.68,u)).normalize();
    outward.crossVectors(across,tangent).normalize();
    across.crossVectors(tangent,outward);
    const blend = sm(front ? .39 : .28,1,u);
    const fullness = (front ? .18 : .66) * R * 4*blend*(1-blend);
    // At full extension the inner forearm runs under the bib. Let
    // the armpit unfold below the chest before blending into the
    // socket. A straight blend cuts through the underside of the bib.
    const drape = reach * R * .32 * 4*blend*(1-blend);
    const fold = !front ? sit*sm(.018,.34,u) : 0;
    const thigh = sm(.04,.76,u), fan = sm(.18,.99,u);
    for (let j=0;j<sides;j++) {
      const id=vertex(i,j,index);
      const [x,z]=radial[j];
      position.copy(centre).addScaledVector(across,R*width*x).addScaledVector(outward,R*depth*z);
      if (blend) {
        position.lerp(seamPoints[j],blend);
        position.addScaledVector(seamNormals[j],fullness);
        if (drape) {
          const drop = drape * inner[j].drape;
          position.y -= co*drop;
          position.z += si*drop;
        }
      }
      if (fold) {
        // In a sit the heel folds back under a wide, forward-facing
        // stifle. The outer thigh carries the silhouette up to the hip.
        const h = R*(.67+4.8*thigh), d = R*(-.57+1.42*thigh);
        knee.copy(rings[0].p);
        knee.x += R*(x*(1+.53*thigh)+side*(.43+1.12*thigh));
        knee.y += co*(h+R*z*.81) + si*(d+z*R*1.59);
        knee.z += co*(d+z*R*1.59) - si*(h+R*z*.81);
        knee.lerp(seamPoints[j],fan);
        position.lerp(knee,fold);
      }
      if (blend) position.addScaledVector(inward[j],blend*(1-u)*1.31);
      const gap=support.w-(position.x*support.x+position.y*support.y+position.z*support.z);
      if (gap>0 && i<slices) position.addScaledVector(support,gap);
      p.setXYZ(id,position.x,position.y,position.z);
    }
  }
  // Tangents from the solved rings give the fur, lighting and shadows
  // the same elbow crease. Ease into the torso's normals on the seam.
  for (let i=0;i<=slices;i++) {
    const u = i/slices, k = vertex(i,0,index);
    const outerMix = sm(.42,.85,u);
    const innerMix = reach ? sm(.42+.28*reach,.85+.15*reach,u) : outerMix;
    const stretch = front ? (1-sit)*(1-rest)*sm(.42,.6,u) : 0;
    for (let j=0;j<sides;j++) {
      const id=k+j;
      const mix = lerp(outerMix,innerMix,inner[j].shoulder);
      direction.fromBufferAttribute(p,i<slices?id+sides:id).sub(edge.fromBufferAttribute(p,i?id-sides:id)).normalize();
      derivative.fromBufferAttribute(p,k+(j+1)%sides).sub(edge.fromBufferAttribute(p,k+(j+sides-1)%sides));
      normal.crossVectors(derivative,direction).normalize();
      // A paw reaching forward puts the inner elbow nearly opposite
      // the bib normal. Follow the arm round to the side first, or
      // the coat shells turn inside out halfway through the blend.
      if (stretch && mix < 1 && inner[j].elbow) {
        const [x,z] = radial[j];
        normal.lerp(edge.set(x,0,z),stretch * inner[j].elbow);
      }
      if (mix || stretch) normal.lerp(seamNormals[j],mix).normalize();
      n.setXYZ(id,normal.x,normal.y,normal.z);
      direction.negate().lerp(grain[j],mix);
      flow.setXYZ(id,direction.x,direction.y,direction.z);
    }
  }
}

const point = new THREE.Vector3(),
  axis = new THREE.Vector3(),
  pole = new THREE.Vector3();
const across = new THREE.Vector3(),
  outward = new THREE.Vector3(),
  tangent = new THREE.Vector3();
const X = new THREE.Vector3(1, 0, 0);
const inv = new THREE.Matrix4(),
  matrix = new THREE.Matrix4();
// Smooth a corner over a short span without rounding the foot or shoulder.
function corner(t, at, w) {
  const u = t - at;
  return u < -w ? 0 : u > w ? u : ((u + w) * (u + w)) / (4 * w);
}

export function solveLimbs(cat) {
  const { rig: r, anim } = cat,
    { legLen: L, legR: radius } = r.dims;
  const rest = Math.min(1, anim.lie + anim.curl + anim.flop),
    sit = anim.sit * (1 - rest);
  const sidePose = Math.min(1, anim.flop + anim.curl + anim.pose.kick);
  const tilt = r.torso.rotation.x,
    co = Math.cos(tilt),
    si = Math.sin(tilt);
  inv.copy(r.torso.matrixWorld).invert();
  normalMatrix.getNormalMatrix(r.body.matrix);
  // A unit plane in torso space also handles Pip's non-unit scale.
  const e = r.torso.matrixWorld.elements;
  const floor = cat.rigY === null && !cat.airY ? cat.groundY - cat.lift : -100;
  support.set(e[1],e[5],e[9],floor-e[13]).multiplyScalar(1/Math.max(.00001,Math.hypot(e[1],e[5],e[9])));
  for (const leg of r.legs) {
    const { rings, front, shoulder, elbow, wrist, foot } = leg.userData;
    matrix.multiplyMatrices(inv, foot.matrixWorld);
    // The last ring lives inside the heel. Wrist / hock rotate with the
    // paw even when an action rolls the cat onto its back.
    point.set(0, radius * .53, -radius * .18).applyMatrix4(matrix);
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
    if (front && anim.pet) {
      shoulder.x += r.dims.bodyW * anim.pet.shift * .78;
      shoulder.y -= L * anim.pet.dip * .19;
      shoulder.z += L * anim.pet.dip * .056;
    }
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
    const swat = front && anim.pet && anim.reach?.swat && leg === r.legs[anim.reach.leg];
    if (swat) {
      // When the wrist draws alongside the shoulder there is almost
      // no fore/aft separation to define a plane. Bias the elbow back
      // and down through the lift so the fold doesn't reverse there.
      const w = anim.reach.w;
      const below = sm(.14,.46,anim.reach.height);
      pole.x += Math.sign(leg.position.x)*.19*w;
      pole.y -= co * below * w;
      pole.z += si * below * w;
    }
    pole.addScaledVector(axis, -pole.dot(axis)).normalize();
    elbow.copy(shoulder).addScaledVector(axis, along).addScaledVector(pole, flex);
    if (swat) {
      // The shoulder blade slides down the ribs as the paw scoops
      // inward. Leave the elbow below the wrist on the outward stroke.
      const scoop = L * anim.reach.w * sm(.14,.45,anim.reach.height);
      elbow.x += Math.sign(leg.position.x)*scoop*.106;
      elbow.y -= scoop*(co*.235+si*.077);
      elbow.z += scoop*(si*.235-co*.077);
    }

    // The centreline runs out of the heel, through the wrist and
    // elbow, then flares around the scapula or the folded haunch.
    const a = front ? .165 : .24, b=front ? .54 : .56;
    for (let i=0;i<=slices;i++) {
      // A long hock used to lift the first full ring right out of
      // the paw. Start inside the heel and space the lower rings by
      // pad size, blending back to bone length before the elbow.
      const t = i/slices;
      const u = lerp(t, t * (radius * a * 5.8 / length), sm(a,0,t));
      const v = corner(u,a,.152), w = corner(u,b,.194);
      const k0 = (u-v)/a, k1 = (v-w)/(b-a), k2 = w/(1-b);
      const c = rings[i].p.copy(point).multiplyScalar(1-k0)
        .addScaledVector(wrist,k0-k1).addScaledVector(elbow,k1-k2).addScaledVector(shoulder,k2);
      if (front) {
        const forward = L * sit * sm(.31,.62,u) * (.14 - r.dims.elbowTuck*.28);
        c.x += Math.sign(leg.position.x) * r.dims.bodyW*.048*sit*sm(.13,.55,u);
        c.y += si*forward;
        c.z += co*forward;
      }
    }
    const reach = front ? sm(.24,.91,reachZ/L)*(1-sit)*(1-rest) : 0;
    skin(r,leg,radius,rest,sit,reach);
  }
  const {position,normal,flowAt} = r.limbs.geometry.attributes;
  position.needsUpdate = normal.needsUpdate = flowAt.needsUpdate = true;
}
