import * as THREE from 'three';
import { mulberry, smoothstep } from '../util/geo.js';
import { LAYOUT as L } from './layout.js';

// The roses over the step and the pear tree share one set of cupped
// petals. Reserve the last few for the little flurry behind running paws.
export function createBlossom(scene) {
  const rng = mulberry(930);
  const geo = new THREE.CircleGeometry(1,12);
  const p = geo.attributes.position;
  const colors = [];
  for (let i=0;i<p.count;i++) {
    const x = p.getX(i), y = p.getY(i);
    p.setXYZ(i, .047*x*(1+.32*y), .058*y, .021*x*x+.012*y*y);
    const light = .75 + .23*y + .07*x;
    colors.push(light+.06,light,light+.04);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors,3));
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({side:THREE.DoubleSide,vertexColors:true}),52);
  mesh.name = 'decor';
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  // A bound taken from the first frame would lose later gusts at the door.
  mesh.frustumCulled = false;
  scene.add(mesh);
  const petals = Array.from({length:mesh.count},(_,i)=>{
    mesh.setColorAt(i,new THREE.Color([0xff99a8,0xfff5dd,0xffc7b6,0xffffff][i%4]));
    const door = i>=26;
    return {
      x:door ? rng()*3.7-1.7 : L.tree.x+rng()*3-1.8,
      z:door ? -11.69+rng()*.86 : L.tree.z+rng()*3.2-1.6,
      height:door ? 2.44+rng()*.7 : 3.24+rng()*1.3,
      phase:rng()*6.28, rate:.17+rng()*.12, age:i<34 ? rng() : 1,
    };
  });
  const dummy = new THREE.Object3D();
  let cursor = 34;
  function scatter(cat) {
    const {x,z} = cat.pos;
    const dx = Math.sin(cat.heading), dz = Math.cos(cat.heading);
    for (let i=0;i<3;i++) {
      const q = petals[cursor++];
      if (cursor===petals.length) cursor = 34;
      const side = (rng()-.5)*1.35;
      q.x = x-dx*.21+dz*side*.25;
      q.z = z-dz*.21-dx*side*.25;
      q.vx = -dx*.35+dz*side;
      q.vz = -dz*.35-dx*side;
      q.height = .11+.25*rng();
      q.age = 0;
    }
  }
  function update(dt,time) {
    if (!mesh.visible) return;
    let count = 0;
    for (let i=0;i<petals.length;i++) {
      const q = petals[i];
      const kicked = i>=34;
      if (kicked && q.age>=1) continue;
      q.age += dt*(kicked ? 1.21 : q.rate);
      const t = time*1.9+q.phase;
      const u = kicked ? Math.min(1,q.age) : q.age%1;
      const rise = kicked ? 4*u*(1-u) : 1-u;
      const x = kicked ? q.x+q.vx*u : q.x+.36*Math.sin(t)+.43*u;
      const z = kicked ? q.z+q.vz*u : q.z+.19*Math.cos(t)+.74*u;
      const floor = z<-10.6 && Math.abs(x)<1.6 ? L.doorstep.h : 0;
      const y = .025+rise*q.height;
      dummy.position.set(x,y,z);
      dummy.rotation.set(1.8*t,q.phase,t);
      dummy.scale.setScalar((i>=26 ? .59 : 1)*smoothstep(0,.085,u)*smoothstep(floor,floor+.12,y));
      dummy.updateMatrix();
      mesh.setMatrixAt(count++,dummy.matrix);
    }
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
  }
  return {mesh,scatter,update};
}
