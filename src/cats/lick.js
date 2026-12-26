import * as THREE from 'three';
import { smoothstep as ease } from '../util/geo.js';

// A narrow tongue unrolls from behind the lip, sweeps over the
// nose leather, then tucks in. Its flattened section follows the
// tangent, including the little groove down the centre.
export function makeTongue(app) {
  const kitten = app.name==='pip';
  const lip = app.shapes.lipY, rows=20, sides=16;
  const geo = new THREE.BufferGeometry();
  const pos = new THREE.BufferAttribute(new Float32Array(3*sides*(rows+1)),3);
  const color = new THREE.BufferAttribute(new Float32Array(pos.array.length),3);
  const indices=[], root=new THREE.Color(app.colors.mouth), tip=new THREE.Color(app.colors.tongue);
  const shade = root.clone();
  for(let i=0;i<=rows;i++) {
    const t=i/rows;
    for(let j=0;j<sides;j++) {
      const k=i*sides+j, q=i*sides+(j+1)%sides;
      if (i<rows) indices.push(k,q,k+sides,q,q+sides,k+sides);
      shade.copy(root).lerp(tip,ease(.105,.62,t))
        .multiplyScalar(1-.23*Math.exp(-25*Math.sin(j*Math.PI*2/sides)**2));
      color.setXYZ(k,shade.r,shade.g,shade.b);
    }
  }
  geo.setAttribute('position',pos.setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('color',color);
  geo.setIndex(indices);
  const mesh = new THREE.Mesh(geo,new THREE.MeshPhongMaterial({
    vertexColors:true, specular:0x683642, shininess:39,
  }));
  mesh.name='tongue';
  mesh.visible=false;
  mesh.frustumCulled=false;
  mesh.scale.setScalar(app.dims.headR);
  const path = new THREE.CubicBezierCurve3(
    new THREE.Vector3(0,-lip,1.17), new THREE.Vector3(0,-lip-.102,1.83),
    new THREE.Vector3(0,-.435,1.89), new THREE.Vector3(0,-.217,kitten ? 1.764 : 1.713));
  const p = new THREE.Vector3(), d=p.clone();
  function pose(t,side) {
    mesh.visible=t>.001 && t<1;
    if (!mesh.visible) return;
    const extend = ease(0,.53,t)*(1-ease(.61,1,t));
    const sweep = side*(kitten ? .123 : .153)*Math.sin(t*Math.PI);
    path.v2.x=sweep;
    path.v3.x=sweep*(1.19-1.6*t);
    path.v1.y=-lip-.134*(1-extend);
    for(let i=0;i<=rows;i++) {
      const f=i/rows,u=f*extend;
      path.getPoint(u,p);
      path.getTangent(u,d);
      const edge = Math.max(0,(f-.76)/.24);
      const w = Math.sqrt(Math.max(0,1-edge*edge))*(.065+.04*ease(.18,.66,f));
      for(let j=0;j<sides;j++) {
        const a = j*Math.PI*2/sides, x=Math.sin(a);
        const n = w*(.265*Math.cos(a)-.078*Math.exp(-29*x*x));
        pos.setXYZ(i*sides+j,p.x+w*x,p.y-n*d.z,p.z+n*d.y);
      }
    }
    pos.needsUpdate=true;
    geo.computeVertexNormals();
  }
  return {mesh,pose};
}
