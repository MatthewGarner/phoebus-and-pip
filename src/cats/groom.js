import * as THREE from 'three';
import { lambert, mulberry, smoothstep } from '../util/geo.js';
import { coat } from './fur.js';
import { projectedRadius } from './shadow.js';

// A close-up layer of fine, curved guard hairs. A single five-vertex
// ribbon is instanced over the skin. Each root stores barycentric samples
// of all four shape keys, so neither brushing nor expressions unseat it.
function plant(mesh, count, face) {
  const g = mesh.geometry, src = g.attributes, triangles = g.index.array;
  const rnd = mulberry(face ? 85529 : 23077);
  const ribbons = new THREE.InstancedBufferGeometry();
  ribbons.setAttribute('position',new THREE.Float32BufferAttribute([
    -1,0,0, 1,0,0, -.59,.58,0, .59,.58,0, 0,1,0
  ],3));
  ribbons.setIndex([0,1,2,1,3,2,2,3,4]);
  const radius = mesh.material.userData.radius;
  const end = face ? mesh.userData.fur.geometry.attributes.position.count : src.position.count;
  // Sample actual triangle area. Avoid the short velvet near the eye
  // and concentrate the longer hairs along the cheeks and ruff.
  const a = new THREE.Vector3(), b = a.clone(), c = a.clone();
  const weights = [], ids = [];
  let total = 0;
  for (let i=0;i<g.drawRange.count;i+=3) {
    const j = triangles[i];
    if (j>=end || src.furAt.getW(j)<.027) continue;
    a.fromBufferAttribute(src.position,j);
    b.fromBufferAttribute(src.position,triangles[i+1]).sub(a);
    c.fromBufferAttribute(src.position,triangles[i+2]).sub(a);
    const emphasis = face ? .08+smoothstep(-.24,.78,a.z/radius)
      : .29+smoothstep(.31,-.55,src.furAt.getY(j));
    total += b.cross(c).length()*emphasis;
    ids.push(i);
    weights.push(total);
  }
  const samples = [];
  function field(name,attr,relativeTo,packed=false) {
    const stride = attr.itemSize, span = packed ? 4 : stride;
    const data = new Float32Array(span*count);
    ribbons.setAttribute(name,new THREE.InstancedBufferAttribute(data,span));
    samples.push({stride,span,data,values:attr.array,base:relativeTo?.array});
  }
  field('rootAt',src.position);
  for (const key of ['normal','color','furAt','flowAt','flowSit']) if(src[key]) field(key,src[key]);
  // Leave spare attribute slots for the mobile GL backend. Pack the
  // fourth position and normal deltas into the six unused W channels.
  for (let i=0;i<3;i++) {
    field('bend'+i,g.morphAttributes.position[i],src.position,true);
    field('tilt'+i,g.morphAttributes.normal[i],src.normal,true);
  }
  const jitter = new THREE.InstancedBufferAttribute(new Float32Array(count*3),3);
  ribbons.setAttribute('variation',jitter);
  let root, u, v, wave;
  for (let h=0;h<count;h++) {
    // Neighbours share an initial direction and then fan apart.
    if (h%4===0) {
      const t = rnd()*total;
      let lo=0, hi=weights.length-1;
      while(lo<hi) {
        const mid = (lo+hi)>>1;
        if (weights[mid]<t) lo=mid+1;
        else hi=mid;
      }
      root = ids[lo];
      u = Math.sqrt(rnd());
      v = rnd();
      wave = rnd()-.5;
    }
    const i=triangles[root], j=triangles[root+1], k=triangles[root+2];
    const p = .78*u+.22*rnd(), q = .76*v+.24*rnd();
    const x = 1-p, y = p*(1-q), z = p*q;
    for (const f of samples) {
      const {stride:s,span,data,values,base} = f;
      for (let n=0;n<s;n++) {
        const l=i*s+n, m=j*s+n, r=k*s+n;
        data[h*span+n] = values[l]*x+values[m]*y+values[r]*z
          - (base ? base[l]*x+base[m]*y+base[r]*z : 0);
      }
    }
    for (let n=0;n<3;n++) {
      const l=i*3+n, m=j*3+n, r=k*3+n;
      const pos = g.morphAttributes.position[3].array, norm = g.morphAttributes.normal[3].array;
      ribbons.attributes['bend'+n].setW(h,pos[l]*x+pos[m]*y+pos[r]*z-ribbons.attributes.rootAt.array[3*h+n]);
      ribbons.attributes['tilt'+n].setW(h,norm[l]*x+norm[m]*y+norm[r]*z-ribbons.attributes.normal.array[3*h+n]);
    }
    jitter.setXYZ(h,.65+.55*rnd(),wave*.53+.28*(rnd()-.5),rnd());
  }
  return ribbons;
}

const inputs = `
  uniform vec4 shape;
  uniform float strandWidth;
  attribute vec3 rootAt, variation;
  attribute vec4 bend0, bend1, bend2, tilt0, tilt1, tilt2;
  vec3 deform(vec4 a,vec4 b,vec4 c) {
    return a.xyz*shape.x+b.xyz*shape.y+c.xyz*shape.z+vec3(a.w,b.w,c.w)*shape.w;
  }
`;
const curve = `
  float t = position.y;
  float lengthAt = furAt.w*radius*variation.x;
  vec3 n = normalize(objectNormal);
  vec3 tangent = normalize(lie-n*dot(n,lie)+vec3(.00001));
  float wave = sin(14.*furAt.z+furAt.x*17.)*.16;
  vec3 sweep = normalize(tangent+cross(n,tangent)*(variation.y+wave));
  float height = .23 + t*(1.49-.82*t);
  vec3 slope = sweep*(.12+1.82*t)+n*(1.49-1.64*t);
  transformed += lengthAt*(height*n+(.12+.91*t)*t*sweep);
  vLayer = min(1.,height*variation.x);
  vFlow = normalMatrix*sweep;
`;
const project = `
  // Project the local tangent to make a camera-facing ribbon. Pressure
  // changes the actual curvature, and the tip travels further than its root.
  vec3 dir = mat3(modelViewMatrix)*slope;
  float unit = length(modelViewMatrix[0].xyz);
  float move = vStroke*unit*lengthAt;
  mvPosition.xyz += move*t*(vec3(drag.xy,0.)*.79-.51*normalize(normalMatrix*n));
  vec2 axis = dir.xy + dir.z*mvPosition.xy/max(.01,-mvPosition.z);
  axis += vStroke*drag.xy*unit*.61;
  vec2 across = normalize(vec2(axis.y,-axis.x)+vec2(.000001));
  mvPosition.xy += unit*radius*strandWidth*(.0014+.0019*variation.z)*position.x*across;
  gl_Position = projectionMatrix*mvPosition;
`;

function makeGroom(mesh, face, garden = false) {
  const base = mesh.material, shape = new THREE.Vector4();
  const strandWidth = {value:1};
  const count = garden ? (face ? 3200 : 5888) : (face ? 28000 : 30000);
  const g = plant(mesh,count,face);
  const mat = lambert();
  // Keep the garden's paint pass off the ribbons. Both shaders
  // define their own pigment and the strand already follows the coat.
  mat.userData.coat = true;
  mat.color = base.color;
  mat.onBeforeCompile = (sh,renderer) => {
    base.onBeforeCompile(sh,renderer);
    sh.uniforms.shape = {value:shape};
    sh.uniforms.strandWidth = strandWidth;
    sh.vertexShader = '#define STRAND\n'+inputs+sh.vertexShader
      .replace('#include <beginnormal_vertex>',`#include <beginnormal_vertex>
        objectNormal += deform(tilt0,tilt1,tilt2);`)
      .replace('#include <begin_vertex>', 'vec3 transformed = rootAt+deform(bend0,bend1,bend2);')
      .replace('vFace = position','vFace = rootAt')
      .replace('morphTargetInfluences[0]','shape.x')
      .replace('position.z-combAt.x','rootAt.z-combAt.x')
      .replace('position.y/radius','rootAt.y/radius')
      .replace('#include <skinning_vertex>',curve)
      .replace('#include <logdepthbuf_vertex>',project+'\n#include <logdepthbuf_vertex>');
    sh.fragmentShader = '#define STRAND\n'+sh.fragmentShader;
  };
  mat.customProgramCacheKey = () => base.customProgramCacheKey()+'-strands';
  const layer = new THREE.Mesh(g,mat);
  layer.name = 'groom';
  layer.raycast = ()=>{};
  layer.frustumCulled = garden;
  if (garden) g.boundingSphere = new THREE.Sphere(new THREE.Vector3(),base.userData.radius*(face ? 2 : 6));
  layer.receiveShadow = true;
  layer.renderOrder = 1;
  layer.onBeforeRender = (renderer,scene,camera) => {
    shape.fromArray(mesh.morphTargetInfluences);
    let density = coat.quality;
    if (garden) {
      // A stable prefix of the same seeded clusters: new hairs appear
      // between existing ones as the cat approaches, never in their place.
      const px = projectedRadius(mesh,base.userData.radius,renderer,camera);
      const area = Math.min(1,px*px/9409);
      density *= area*smoothstep(14,36,px)*smoothstep(.32,.81,coat.quality);
      strandWidth.value = 1+1.45*smoothstep(150,35,px);
    }
    g.instanceCount = 4*Math.floor(count*density/4);
  };
  mesh.add(layer);
  return layer;
}

// The roaming actors own a small, bounded set of guard hairs. Allocate
// the full portrait buffers only when the player visits that cat.
export function gardenGroom(rig) {
  for (const mesh of [rig.headMesh,rig.body])
    mesh.userData.outdoor = makeGroom(mesh,mesh===rig.headMesh,true);

  // Record ownership before story props are attached to the face.
  // The cornea grid is shared by both cats, as are the shader textures.
  rig.resources = new Set();
  rig.tilt.traverse(o => {
    if (!o.isMesh) return;
    if (!rig.eyes.some(eye => eye.ball === o)) rig.resources.add(o.geometry);
    rig.resources.add(o.material);
    if (o.skeleton) rig.resources.add(o.skeleton);
  });
}

export function showGroom(rig,visible) {
  for(const mesh of [rig.headMesh,rig.body]) {
    if (mesh.userData.outdoor) mesh.userData.outdoor.visible = !visible;
    if (visible && !mesh.userData.groom) {
      const groom = mesh.userData.groom = makeGroom(mesh,mesh===rig.headMesh);
      rig.resources.add(groom.geometry);
      rig.resources.add(groom.material);
    }
    if (mesh.userData.groom) mesh.userData.groom.visible = visible;
  }
}
