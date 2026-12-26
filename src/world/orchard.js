import * as THREE from 'three';
import { mulberry } from '../util/geo.js';

// Trees beyond the fences. Paint branching silhouettes and masses of leaves
// at chapter change. One texture and one batch cover both gardens.
const colours = {
  spring: ['#234e54','#37806a','#79ac58','#b3d36a','#e3e993'],
  summer: ['#203f49','#256b56','#49914a','#8ebc48','#d9df72'],
  autumn: ['#633848','#99472d','#d46a31','#f49a39','#ffcc5c'],
  winter: ['#394259','#586378','#8e9fbc','#cedef4','#fffafa'],
};

function paint(canvas, name) {
  const g = canvas.getContext('2d');
  const rand = mulberry(344);
  const winter = name === 'winter';
  g.clearRect(0,0,canvas.width,canvas.height);
  for (let i=0;i<4;i++) {
    const ink = name === 'spring' && i === 1
      ? ['#503e59','#985774','#db8490','#ffbbc4','#fff7d9'] : colours[name];
    g.save();
    g.translate(128 + i*256, 313);
    g.beginPath();
    g.rect(-125,-310,250,310);
    g.clip();
    g.scale(.74,.9);
    g.lineCap = 'round';
    const clusters = [];
    function branch(x,y,a,len,r,n) {
      // Taper the crown toward the edge, leaving a transparent gutter.
      const dx = Math.max(-112-x, Math.min(112-x, Math.sin(a)*len));
      const dy = Math.max(-284-y, -Math.cos(a)*len);
      const x1 = x+dx, y1 = y+dy;
      const bend = (rand()-.5)*.45*len;
      g.beginPath();
      g.moveTo(x,y);
      g.quadraticCurveTo(x+dx*.52+bend,y+dy*.52,x1,y1);
      g.strokeStyle = winter ? '#60586b' : '#57424a';
      g.lineWidth = r;
      g.stroke();
      if (r>2) {
        g.lineWidth = r*.38;
        g.strokeStyle = winter ? '#dbe6f5' : '#985e45';
        g.stroke();
      }
      // Snow settles along the upward side of a bough.
      if (winter && i !== 3) {
        g.strokeStyle = '#d0def2';
        g.lineWidth = Math.max(1,r*.26);
        g.beginPath();
        g.moveTo(x,y-r*.42);
        g.quadraticCurveTo(x+dx*.52+bend,y+dy*.52-r*.42,x1,y1-r*.42);
        g.stroke();
      }
      if (n>0) {
        for (const side of [-1,1]) {
          const turn = side*(.23+.51*rand());
          branch(x1,y1,a*.74+turn,len*(.62+rand()*.28),r*.62,n-1);
        }
      } else clusters.push({x:x1,y:y1,r:22+rand()*18});
    }
    branch(0,0,rand()*.18-.09,81,13,5);
    for (const s of [-1,1]) branch(0,-71,s*.92,48,7,4);
    // From the shadowed underside up, with broken highlights on each bough.
    clusters.sort((a,b)=>b.y-a.y);
    for (const {x,y,r} of clusters) {
      const light = Math.max(0, Math.min(2, Math.floor((-y-111)/70+rand()*.9)));
      function leaves(cx,cy,w,h,tint) {
        g.fillStyle = ink[tint];
        g.beginPath();
        g.ellipse(cx,cy,w,h,-.18,0,Math.PI*2);
        g.fill();
      }
      if (winter && i !== 3) continue;
      leaves(x,y,r,r*.73,light);
      for (let j=0;j<23;j++) {
        const a = j*2.4, dist = (.48+rand()*.66)*r;
        const v = Math.sin(a);
        const d = (j<12 ? .39 : .14)*r;
        leaves(x+Math.cos(a)*dist,y+v*dist*.74,d,d*.76,
          Math.min(4,light + (v<-.3 ? 1 : 0) + (rand()<.24 ? 1 : 0)));
      }
    }
    g.restore();
  }
}

export function createOrchard(scene) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 320;
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const pos = [], norm = [], uv = [], index = [], colours = [];
  const rand = mulberry(45);
  function tree(x,z,h,id,yaw) {
    const w = h*(id===2 ? .26 : .5);
    const dx = Math.cos(yaw)*w, dz = Math.sin(yaw)*w;
    const n = pos.length/3, flip = rand()<.5;
    const tint = .63 + rand()*.26;
    for (const side of [-1,1]) for (const top of [0,1]) {
      pos.push(x+dx*side,h*top-.04,z+dz*side);
      uv.push((id + ((side===1) !== flip ? 1 : 0))/4,top);
      norm.push(.18*side,.97,.1);
      colours.push(tint,tint,tint*1.12);
    }
    index.push(n,n+1,n+2,n+1,n+3,n+2);
  }
  for (const side of [-1,1]) {
    for (let i=0;i<15;i++) {
      tree(side*(12.7 + rand()*4),-10+i*3.38+rand()*2,5+rand()*5,i%4,
        Math.PI/2+side*(rand()*.78-.21));
    }
    tree(side*8.7,17.8,7.5,side<0?1:2,-side*.48);
    tree(side*12.6,21,10.4,0,-side*.42);
  }
  for (let i=0;i<9;i++) tree(-15+3.7*i,40+rand()*4,6+rand()*7,i%4,rand()-.5);
  const geo = new THREE.BufferGeometry();
  for (const [key,data] of Object.entries({position:pos,normal:norm,uv,color:colours}))
    geo.setAttribute(key,new THREE.Float32BufferAttribute(data,key==='uv'?2:3));
  geo.setIndex(index);
  const mat = new THREE.MeshLambertMaterial({map, side:THREE.DoubleSide, vertexColors:true, alphaTest:.48});
  mat.onBeforeCompile = sh => {
    // A fully fogged tree must not blank out the distant hills behind it.
    sh.fragmentShader = sh.fragmentShader.replace('#include <alphatest_fragment>', `
      #ifdef USE_FOG
        diffuseColor.a *= 1.-smoothstep(fogFar*.64, fogFar, vFogDepth);
      #endif
      #include <alphatest_fragment>
    `).replace('#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\nnormal *= faceDirection;');
  };
  const mesh = new THREE.Mesh(geo,mat);
  mesh.name = 'decor';
  scene.add(mesh);
  let last;
  return function dress(name) {
    if (last === name) return;
    paint(canvas,name);
    map.needsUpdate = true;
    last = name;
  };
}
