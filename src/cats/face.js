import { sphereShadow } from './shadow.js';
import { comb, grow } from './fur.js';
import * as THREE from 'three';
import { GeoBatch, mulberry, smoothGeo, smoothstep as sm, unit } from '../util/geo.js';
import { faceMaterial } from './markings.js';
import { eye } from './eyes.js';
import { makeTongue } from './lick.js';

function sculpt(w, h, shape) {
  const g = new THREE.SphereGeometry(1, w, h);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, ...shape(p.getX(i), p.getY(i), p.getZ(i)));
  return smoothGeo(g);
}

// A lock of fur with a rounded root and a swept point. Keep it in the
// parent batch so extra silhouette detail doesn't cost a draw per tuft.
function tuft(batch, root, tip, width, depth, bend, color, scale) {
  const dx = tip[0] - root[0],
    dy = tip[1] - root[1],
    dz = tip[2] - root[2];
  const len = Math.hypot(dx, dy);
  const geo = sculpt(10, 8, (x, y, z) => {
    const t = (y + 1) / 2;
    const across = x * width * (1.33 - 1.16 * t) + bend * t * t;
    return [
      root[0] + dx * t + (dy / len) * across,
      root[1] + dy * t - (dx / len) * across,
      root[2] + dz * t + z * depth * (1.2 - 0.97 * t),
    ];
  });
  batch.add(geo, color, [0, 0, 0], [0, 0, 0], [scale, scale, scale]);
}

// A sparse longer coat over the short underfur. Grow tapered strands
// from the actual cheek and forehead triangles, in the face batch so
// each hair takes its colour from the mask and follows the jaw morph.
function guardHairs(skin,kitten) {
  const rnd = mulberry(1593), positions = [], normals = [], indices = [];
  const {position,normal} = skin.attributes;
  const p = new THREE.Vector3(), n = p.clone(), along = p.clone(), across = p.clone(), v = p.clone();
  const vertex = (at,width,reach,fall) => {
    v.copy(p).addScaledVector(across,width).addScaledVector(n,reach).addScaledVector(along,at);
    positions.push(v.x,v.y-fall,v.z);
    normals.push(n.x,n.y,n.z);
  };
  for(let i=0;i<position.count;i++) {
    p.fromBufferAttribute(position,i);
    const cheek = sm(.65,.96,Math.abs(p.x))*sm(.34,-.14,p.y);
    const crown = sm(.38,.69,p.y);
    const chin = sm(-.54,-.79,p.y)*sm(.91,.41,p.z);
    const coat = Math.max(cheek,crown*.43,chin*.54);
    if(rnd()>.71*coat || p.z<-.46) continue;
    n.fromBufferAttribute(normal,i);
    along.set((rnd()-.5)*.52,.68*crown-.39*cheek+rnd()*.46-.23,-1);
    along.addScaledVector(n,-along.dot(n)).normalize();
    across.crossVectors(along,n).normalize();
    const reach = (.053+.072*cheek+.037*chin+.026*rnd())*(kitten ? 1.22 : 1);
    const len = (.084+.19*rnd())*(1-.42*crown), fall = .045*cheek*rnd();
    const start = positions.length/3, w = .0016+.0021*rnd();
    vertex(0,w,-.004,0);
    vertex(0,-w,-.004,0);
    vertex(len*.47,w*.55,reach*.81,fall*.27);
    vertex(len*.47,-w*.55,reach*.81,fall*.27);
    vertex(len,0,reach,fall);
    indices.push(start,start+2,start+1,start+1,start+2,start+3,start+2,start+4,start+3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  g.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
  g.setIndex(indices);
  return g;
}

// One continuous surface from forehead to chin. Build in head radii with the
// rig pivot behind the ears, as used by the contact solver and authored poses.
function skull(app, material, gape, expression, lids) {
  const {
    headR: r,
    headSquash: [sx, sy, sz],
  } = app.dims;
  const c = app.colors;
  const sh = app.shapes;
  const gauss = (u, v) => Math.exp(-u * u - v * v);
  const kitten = app.name === 'pip';
  // Keep the nose, cheek stripes and eye sockets in Pip's own facial
  // coordinates as the brow flattens and the lower jaw fills out.
  const maturity = kitten ? app.age ?? 0 : 1;
  const geo = sculpt(96, 64, (x, y, z) => {
    const ax = Math.abs(x * sx);
    const front = sm(0.1, 0.72, z);
    // A broad, low cranium. The face falls away below the cheekbones to a
    // short square muzzle, with the eyes set back under the brow.
    const cheek = gauss((ax - 0.74) / 0.36, (y + 0.12) / 0.3) + maturity * 1.12 * gauss((ax - 0.58) / 0.3, (y + 0.5) / 0.24);
    const socket = gauss((ax - sh.eyeX) / 0.23, (y - sh.eyeY) / 0.2);
    const brow = gauss((ax - sh.eyeX * 0.9) / 0.3, (y - sh.eyeY - 0.33) / 0.17);
    const pads = kitten ? gauss((ax - .193) / .246, (y + .376) / .183) : gauss((ax - .222) / .282, (y + .41) / .213);
    const bridge = kitten ? gauss(ax / 0.17, (y + 0.1) / 0.36) : gauss(ax / 0.19, (y + 0.22) / 0.27);
    const groove = gauss(ax / 0.054, (y + 0.42) / 0.12);
    const lip = gauss(ax / .31,(y+sh.lipY+.052*Math.sin(11.7*ax))/.048);
    const chin = gauss(ax / (.27 + .19*maturity), (y + .68 + .06*maturity) / .2);
    const temple = gauss((ax - 0.86) / 0.3, (y - 0.3) / 0.3);
    const tuck = sm(0.08, 0.95, -y);
    const dx = 1 + .017*cheek - .039*temple - (.45 - .1*maturity)*tuck*(.62+.38*front);
    const orbit = Math.hypot((ax-sh.eyeX)/.26,(y-sh.eyeY-.14*(ax-sh.eyeX))/.214);
    const lid = .048*Math.exp(-(((orbit-1.1)/.31)**2));
    const dz = .034*cheek - .109*socket + .083*brow + lid + (kitten ? .379 : .367)*pads + .214*bridge - .066*groove - .041*lip + (kitten ? .382 : .347)*chin
      - (.12 + .08*maturity) * sm(0.3, 0.95, y);
    const crown = y > 0 ? y * (1 - (.07 + .2*maturity) * sm(0.3, 1, y)) : y;
    return [x * sx * dx * (1 - .06*maturity * sm(.2, .8, z)), crown * sy + (kitten ? 0.1 : 0.08) * sm(0.48, 1, -y) - maturity * .112 * chin * front, sz * z + dz * front];
  });
  const b = new GeoBatch();
  const dark = new THREE.Color(c.fur),
    light = new THREE.Color(c.furLight);
  b.addFn(geo, (x, y, z, o) => o.copy(dark).lerp(light, 0.74 * sm(-0.4, 0.98, y)), [0, 0, 0.3 * r], [0, 0, 0], [r, r, r]);
  const verts = b.parts[0].attributes.position.count;
  b.add(guardHairs(geo,kitten),light,[0,0,.3*r],[0,0,0],[r,r,r]);
  const mesh = b.mesh(faceMaterial(app, material, gape, expression, lids), { cast: true });
  // Pull only the lower lip and chin down and back when speaking. The same
  // morph runs in the depth pass, so the cast silhouette follows the jaw.
  const grid = sphereShadow(mesh, 96, 64, 24, 16);
  const p = mesh.geometry.attributes.position;
  const opened = p.clone(), left = p.clone(), right = p.clone(), muzzle = p.clone();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i)/r, y = p.getY(i)/r, z = p.getZ(i)/r;
    const dx = Math.abs(x)-sh.eyeX, dy = y-sh.eyeY;
    const blink = gauss(dx/.312,dy/.249)*sm(.53,.99,z);
    const cheek = gauss(dx/.4,(dy+.24)/.223)*sm(.73,1.04,z);
    const lid = x<0 ? left : right;
    lid.setXYZ(i, r*x, r*(y-.118*blink*sm(-.12,.18,dy)+.054*cheek),
      r*(z+.129*blink+.057*cheek));
    const puff = gauss((Math.abs(x)-.251)/.245,(y+.405)/.22)*sm(.81,1.21,z);
    muzzle.setXYZ(i,r*x*(1+.118*puff),r*(y+.039*puff),r*(z+.058*puff));
    const k = sm(sh.lipY - 0.134, sh.lipY + 0.166, -p.getY(i) / r) * sm(0.5, 1.14, p.getZ(i) / r) * sm(0.83, 0.17, Math.abs(p.getX(i) / r));
    opened.setXYZ(i, p.getX(i), p.getY(i) - 0.24 * r * k, p.getZ(i) - 0.085 * r * k);
  }
  const shapes = mesh.geometry.morphAttributes.position = [opened,left,right,muzzle];
  // Move the lighting and the roots of the fur with the lid and muzzle.
  const deformed = new THREE.BufferGeometry();
  deformed.setIndex(new THREE.BufferAttribute(mesh.geometry.index.array.subarray(0,mesh.geometry.drawRange.count),1));
  mesh.geometry.morphAttributes.normal = shapes.map(shape=>{
    deformed.setAttribute('position',shape);
    deformed.computeVertexNormals();
    const n = deformed.attributes.normal.clone();
    n.array.set(mesh.geometry.attributes.normal.array.subarray(verts*3),verts*3);
    return n;
  });
  mesh.updateMorphTargets();
  // Hair parts at the nose: up over the brow, out across the cheeks, down the throat.
  const pole = new THREE.Vector3(0, -.2, .98).normalize(), side = new THREE.Vector3(1, 0, 0), up = new THREE.Vector3().crossVectors(pole, side);
  const d = new THREE.Vector3();
  comb(mesh.geometry, (x, y, z, i) => {
    x /= r; y /= r; z = z / r - .3; d.set(x, y, z).normalize();
    const a = Math.acos(clampUnit(d.dot(pole))), s = Math.max(.001, Math.sin(a));
    if (i >= verts) return [0, 1, 0, 0];
    const er = app.dims.eyeR / r, ex = z < 0 ? 9 : Math.hypot((Math.abs(x) - sh.eyeX) / er, (y - sh.eyeY) / (er * sh.eyeHeight));
    const ax = Math.abs(x);
    let len = .056 + (kitten ? .071 : .043) * sm(.5, 1.2, a) + (kitten ? .098 : .094) * sm(.5, .95, ax) * sm(.3, -.2, y) + .1 * sm(-.45, -.8, y) * sm(.5, .1, z);
    len *= sm(.95, 2.1, ex) * .82 + .18 * sm(.85, 1.05, ex);
    len *= sm(.1, .3, Math.hypot(x / 1.1, y + .28 , (z - 1.24)));
    if (Math.hypot(ax * .5, y + .5) < .09 && z > .8) len *= .2;
    return [d.dot(side) / s, d.dot(up) / s, a / 1.05, (app.dims.fluff ?? 1) * len];
  }, (x, y, z, i, f) => {
    d.set(x / r, y / r, z / r - .3).normalize();
    f.copy(d).multiplyScalar(d.dot(pole)).sub(pole);
  });
  mesh.userData.fur = grow(mesh, verts, grid, 13);
  return mesh;
}
const clampUnit = (v) => Math.max(-1, Math.min(1, v));

function ear(app, side, material) {
  const { headR: r, earW: w, earH: h } = app.dims;
  const c = app.colors, kitten = app.name === 'pip';
  const pivot = new THREE.Group();
  pivot.position.set(side * (app.name === 'pip' ? .6 : .57) * r, (app.name === 'pip' ? .49 : .47) * r, 0.306 * r);
  pivot.rotation.set(kitten ? -0.12 : 0.02, side * (kitten ? 0.27 : 0.34), -side * (kitten ? .25 + .125*(app.age ?? 0) : .42));
  // A cupped pinna. The folded lip and the pink lining share an edge.
  const lipAt = kitten ? .659 : .728;
  const bowl = (x,t) => 1-sm(lipAt-.072,lipAt+.122, Math.abs(x-side*.141*t*t) + .708*t + .31*Math.max(0,.26-t));
  const geo = sculpt(48, 32, (x, y, z) => {
    const t = (y + 1) / 2;
    const taper = (kitten ? 1.38*(1-.816*t) : 1.33*(1-.747*t))*(1-.12*side*x);
    const u = x*taper + side*.141*t*t;
    const lip = bowl(u,t), fold = Math.exp(-(((t-.25-.11*side*u)/.055)**2));
    const depth = z*(.616-.31*t) + (.195*lip*(1-lip)-.359*lip+.147*fold)*sm(.03,.66,z);
    return [u,t+.03*side*x,depth+.29*(1-t)+.069*side*x];
  });
  const b = new GeoBatch();
  const fur = new THREE.Color(c.fur),
    lip = new THREE.Color(c.furLight);
  const pink = new THREE.Color(c.innerEar),
    rose = new THREE.Color(c.earBase);
  const inside = new THREE.Color();
  b.addFn(
    geo,
    (x, t, z, o) => {
      const lining = bowl(x,t)*sm(-.034,.112,z)*sm(.074,.29,t);
      const ripple = Math.cos(43*x-5*Math.sin(t*11))*.045;
      return o
        .copy(fur)
        .lerp(lip, 0.65 * t)
        .lerp(inside.copy(rose).lerp(pink, .13+.76*sm(.23,.73,t)+ripple),lining);
    },
    [0, -0.09 * h, 0],
    [0, 0, 0],
    [w, h, w]
  );
  // Fine pale tufts inside each folded ear.
  for (let j = 0; j < 34; j++) {
    const x = side * (.553-.0091*j+.043*Math.cos(4.21*j)), y = .183+.033*j+.061*Math.sin(j*4.13);
    const fuzz = Math.sin(7.94*j+side);
    tuft(
      b,
      [x,y,.591-.18*y],
      [x-side*(.36+.181*fuzz),y+.217+.146*Math.cos(3.74*j),.55-.223*y+.092*fuzz],
      .006+.0036*fuzz,.005,
      -side*(.083+.068*fuzz),
      new THREE.Color(c.earFluff).lerp(rose,.39+.25*fuzz),
      w
    );
  }
  const verts = b.parts[0].attributes.position.count;
  const mesh = b.mesh(material, { cast: true });
  comb(mesh.geometry, (x, y, z, i) => {
    const t = y / h + .09, u = x / w, front = sm(-.05, .2, z / w - .2 * (1 - t));
    return [Math.sin(u * .9), Math.cos(u * .9), t * h / (1.05 * r), i < verts ? .057 * (1 - .86 * front) * sm(1.02, .7, t) : 0];
  }, () => {});
  const grid = sphereShadow(mesh, 48, 32, 14, 10);
  pivot.add(mesh);
  pivot.add(grow(mesh, verts, grid, 6));
  return pivot;
}



// Mystacial whiskers fan forward, then arc down under their own weight.
// Shorter guard hairs over the eyes catch the light on Phoebus's black mask.
function whiskers(app) {
  const b = new GeoBatch();
  const r = app.dims.headR;
  const kitten = app.name === 'pip';
  function hair(a, bend, end, width, color) {
    const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(...a), new THREE.Vector3(...bend), new THREE.Vector3(...end));
    const geo = new THREE.TubeGeometry(curve, 12, width, 4);
    const p = geo.attributes.position;
    const centre = new THREE.Vector3(),
      v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      const t = geo.attributes.uv.getX(i);
      curve.getPointAt(t, centre);
      v.fromBufferAttribute(p, i).lerp(centre, 0.91 * t);
      p.setXYZ(i, v.x, v.y, v.z);
    }
    b.add(geo, color, [0, 0, 0], [0, 0, 0], [r, r, r]);
  }
  for (const s of [-1, 1]) {
    for (let k = 0; k < 9; k++) {
      const variation = Math.sin(k*15.84+1.23*s);
      const len = [1.17,1.44,1.36,1.55,1.34,1.44,1.24,1.12,.89][k]*(kitten ? .91 : 1.17)+.086*variation;
      const y = -.262-.026*k+.017*variation;
      hair(
        [s * (0.222 + 0.049 * (k % 3)), y, 1.294],
        [s*(.56*len+.08),y+.242-.036*k+.057*variation,1.68+.07*variation],
        [s*len,y+(kitten ? .087-.085*k : -.057-.126*k)+.045*s+.08*Math.cos(3.8*k+s),.94+.068*k+.132*variation],
        k%2 ? .0056 : .00466,
        app.colors.whisker
      );
    }
    for (let j = 0; j < (kitten ? 2 : 3); j++) {
      const h = (kitten ? 0.49 : 0.299) + 0.016 * j;
      hair(
        [s * (0.288 + 0.051 * j), h, 1.027 - 0.031 * j],
        kitten ? [s * (0.304 + 0.071 * j), h + 0.337, 1.176] : [s * (0.3 + 0.1 * j), h + 0.5 - 0.07 * j, 1.22],
        kitten ? [s * (0.438 + 0.116 * j), h + 0.486 - 0.059 * j + 0.075 * Math.sin(s * 5 + j * 3.907), 1.055]
          : [s * (0.5 + 0.21 * j), h + 0.86 - 0.17 * j + 0.075 * Math.sin(s * 5 + j * 3.907), 0.9],
        (j === 1 ? 0.00445 : 0.0031) * (kitten ? 1 : 1.3),
        kitten ? app.colors.white : 0xdcd8d6
      );
    }
  }
  const mesh = b.mesh(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: .60, depthWrite: false }));
  const hairPoints = mesh.geometry.attributes.position;
  const left = hairPoints.clone(), right = hairPoints.clone(), forward = hairPoints.clone();
  for (let i = 0; i < hairPoints.count; i++) {
    const x = hairPoints.getX(i);
    const folded = x < 0 ? left : right;
    const q = sm(.34, 1.35, Math.abs(x) / r);
    folded.setZ(i, folded.getZ(i) - r * .81 * q);
    folded.setY(i, folded.getY(i) - r * .16 * q);
    forward.setXYZ(i, x*(1-.19*q), forward.getY(i)+.09*r*q, forward.getZ(i)+.57*r*q);
  }
  mesh.geometry.morphAttributes.position = [left,right,forward];
  mesh.updateMorphTargets();
  return mesh;
}

export function buildFace(app, material) {
  const c = app.colors,
    r = app.dims.headR, kitten = app.name === 'pip';
  const head = new THREE.Group();
  const jaw = new THREE.Group(); // the animator's jaw angle also drives the voice sync tests
  const gape = { value: 0 };
  const expression = new THREE.Vector3();
  const lids = new THREE.Vector4(0, 0, 0, 1);
  const headMesh = skull(app, material, gape, expression, lids);
  const nose = sculpt(48, 24, (x,y,z) => {
    const wing = Math.exp(-16*(Math.abs(x)-.69)**2-28*(y-.016)**2);
    const groove = Math.exp(-112*x*x);
    return [x*(1+.46*y+.12*wing),y+.122*x*x-.036*groove,
      z-(.113*groove+.29*wing)*sm(.1,.6,z)];
  });
  const b = new GeoBatch();
  const pink = new THREE.Color(c.noseLight);
  b.addFn(
    nose,
    (x, y, z, o) => o.setHex(c.nose).lerp(pink, sm(-.02,.83,y)*(.87-.2*x))
      .multiplyScalar(1-.48*sm(.09,0,Math.abs(x))),
    [0, -.281*r, app.dims.noseZ*r],
    [0.15, 0, 0],
    [(kitten ? 0.127 : 0.116) * r, (kitten ? 0.081 : 0.095) * r, 0.069 * r]
  );
  for (const side of [-1, 1]) {
    b.add(
      unit.sphereLo,
      kitten ? 0x53192a : 0x050309,
      [side*.083*r,-.274*r,(app.dims.noseZ+.038)*r],
      [.11,side*.55,side*.36],
      [.033*r,.016*r,.015*r]
    );
  }
  const leather = new THREE.MeshPhongMaterial({vertexColors:true, specular:0x463738, shininess:52});
  leather.color = material.color;
  const noseMesh = b.mesh(leather);
  sphereShadow(noseMesh,48,24,12,6,r);
  headMesh.add(noseMesh);
  const eyes = [-1, 1].map((s) => eye(app, s));
  const ears = [-1, 1].map((s) => ear(app, s, material));
  // Pip still has a little cowlick.
  if (app.name === 'pip') {
    const fur = new GeoBatch();
    for (let i=0;i<13;i++) {
      const x=-.24+.031*i, f=Math.cos(i*3.72);
      tuft(fur,[x,.85,.37],[x+.144,1.07+.04*f-.62*x*x,.39+.05*f],
        .035+.01*f,.044,.055,c.furLight,r);
    }
    const lick = fur.mesh(material);
    lick.scale.y = 1 - .19*(app.age ?? 0);
    comb(lick.geometry, (x,y) => [.1, 1, y/r, .04], () => {}); head.add(lick);
  }
  const fans = whiskers(app);
  const tongue = makeTongue(app);
  head.add(tongue.mesh);
  head.add(headMesh.userData.fur);
  head.add(headMesh, jaw, ...ears, ...eyes.map((e) => e.group), fans);
  return { head, headMesh, jaw, gape, ears, eyes, lids, nose: noseMesh, whiskers: fans, expression, tongue };
}
