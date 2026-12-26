import * as THREE from 'three';
import { cyl, unit } from '../util/geo.js';

// One board from foot to chamfered tip. No floating cones or open seams
// when looking along the fence from a cat's height.
const outline = [[-.11,0],[.11,0],[.11,1],[.038,1.095],[0,1.106],[-.038,1.095],[-.11,1]];
const board = new THREE.ExtrudeGeometry(new THREE.Shape(outline.map(p=>new THREE.Vector2(...p))), {
  depth:.07, bevelEnabled:false,
}).translate(0,0,-.035);
const paint = (x,y,z,c) => c.setHex(0xadae91).lerp(cream,Math.min(1,y+.04));
const cream = new THREE.Color(0xfff2d8);

export function picket(batch,x,y,z,h,yaw) {
  batch.addFn(board,paint,[x,y,z],[0,yaw,0],[1,h,1]);
}

export function post(batch,x,z) {
  batch.rbox(.24,1.72,.24,0xe7dfc6,[x,.86,z],undefined,undefined,.02);
  batch.box(.265,.04,.265,0xc7b796,[x,1.65,z]);
  batch.box(.31,.052,.31,0xffeed0,[x,1.71,z]);
  batch.add(cyl(.092,.209,.092,4),0xf6dfbf,[x,1.78,z],[0,Math.PI/4,0]);
}

export function bench(batch,{x,z}) {
  for (let i=-1;i<=1;i++) {
    const timber = i===0 ? 0xc28e56 : 0xd69f66;
    batch.rbox(.19,.09,1.9,timber,[x+i*.202,.52,z],undefined,undefined,.015);
    batch.rbox(.075,.157,1.9,timber,[x-.27-i*.019,.931+i*.169,z],[0,0,.11],undefined,.014);
    for (const s of [-1,1])
      batch.add(unit.cyl8,0x805334,[x+i*.202,.565,z+s*.76],undefined,[.018,.006,.018]);
  }
  for (const s of [-1,1]) {
    const v = z+.76*s;
    batch.box(.57,.083,.075,0x315858,[x,.442,v]);
    batch.box(.082,.69,.086,0x335659,[x-.306,.854,v],[0,0,.11]);
    for (const t of [-1,1]) {
      batch.box(.074,.46,.08,0x325155,[x+.213*t,.22,v],[0,0,.15*t]);
      batch.box(.086,.056,.098,0xbc8243,[x+.246*t,.041,v]);
    }
    batch.box(.44,.062,.06,0x315858,[x,.2,v]);
  }
}

export function shedTrim(batch,shed) {
  const {x,z,hw,hd} = shed;
  const front = z-hd;
  for (const s of [-1,1]) {
    const edge = x+s*hw;
    batch.box(.085,2.25,.087,0xc2dcc2,[edge,1.13,front]);
    batch.box(.08,.084,2*hd+.51,0x345157,[edge+s*.325,2.107,z]);
    // Straps with brass studs. Keep the centre of the door clear for
    // the story latch, which is worked by a reaching paw.
    const y = .95+s*.515;
    batch.box(.03,.077,.31,0x354649,[x+hw+.135,y,z-.487]);
    for (const dz of [-.58,-.393])
      batch.add(unit.sphereLo,0xeeb867,[x+hw+.158,y,z+dz],undefined,[.014,.019,.019]);
    for (let j=0;j<8;j++)
      batch.box(.018,.026,2*hd,0x36786e,[edge,j*.27+.18,z]);
    // Paint the shadow under the eaves, where the boards meet the roof.
    batch.box(1.71,.112,.06,0x33625f,[x+s*.767,2.57,front-.024],[0,0,-s*.42]);
    batch.box(.069,.27,.12,0x6f4034,[x+s*.57,.63,front-.131]);
    batch.box(.069,.06,.33,0x663d39,[x+s*.57,.524,front-.238]);
  }
  batch.box(2*hw,.065,.057,0xcae3c6,[x,2.121,front-.025]);
  batch.box(1.68,.078,.148,0xffeecb,[x,1.947,front-.092]);
  batch.box(1.61,.047,.119,0xb3997e,[x,1.892,front-.075]);
  // A small brass sun on the ridge cap.
  batch.add(cyl(.077,.077,.047,12),0xe7a04f,[x,3.012,front-.38],[Math.PI/2,0,0]);
  batch.add(unit.sphereLo,0xffd388,[x,3.012,front-.405],undefined,[.05,.05,.023]);
}
