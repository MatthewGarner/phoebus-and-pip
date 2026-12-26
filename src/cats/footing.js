import * as THREE from 'three';
import { angDiff, clamp, smoothstep } from '../util/geo.js';

const inverse = new THREE.Matrix4(), up = new THREE.Vector3(0,1,0);
const offset = new THREE.Vector3(), rotation = new THREE.Quaternion();

// A foothold is a position on the lawn, independent of the turning
// root and of the current stride length. The visual leg solver follows
// this endpoint, leaving navigation and the authored poses untouched.
export class Footing {
  constructor() {
    this.contacts = Array.from({length:4},()=>({planted:false,dx:0,dz:0,yaw:0}));
    this.active = false;
  }

  begin(cat) {
    const a = cat.anim;
    this.active = cat.mode==='stand' && !a.busy && !a.pet && !a.daydream &&
      !cat.tp && !cat.airY && cat.rigY===null && cat.supportY===null && !cat.tiltX &&
      a.sit+a.rim+a.lie+a.curl+a.flop+a._climb < .08 && !a.reach &&
      (cat.fwd>.08 || a.pivot>.08);
    if (!this.active) this.reset();
  }

  reset() {
    this.active = false;
    for (const p of this.contacts) {
      p.planted = false;
      p.dx = p.dz = p.yaw = 0;
    }
  }

  target(cat,i) {
    const {paw} = cat.rig.legs[i].userData;
    const step = cat.anim.steps[i], p = this.contacts[i];
    const w = paw.matrixWorld.elements;
    const x = w[12], z = w[14], heading = cat.heading;
    const planted = step.swing === 0;
    if (planted) {
      if (!p.planted) {
        p.x = x;
        p.z = z;
        p.heading = heading;
      }
      // Give way on a collision or an abrupt change of direction
      // before the elbow can stretch across the other leg.
      const dx = p.x-x, dz = p.z-z;
      const limit = cat.dims.legLen*.44;
      const k = Math.min(1,limit/Math.max(.00001,Math.hypot(dx,dz)));
      p.dx = dx*k;
      p.dz = dz*k;
      p.yaw = clamp(angDiff(heading,p.heading),-.46,.46);
      p.x = x+p.dx;
      p.z = z+p.dz;
    }
    p.locked = p.planted && planted;
    p.planted = planted;
    // Carry the last correction through toe-off. Release the anchor
    // while the paw is high so a pivot doesn't snap the wrist sideways.
    const weight = (1-smoothstep(0,.64,step.swing))*smoothstep(.05,.42,Math.max(cat.fwd,cat.anim.pivot));
    p.toX = x+p.dx*weight;
    p.toZ = z+p.dz*weight;
    p.angle = heading+p.yaw*weight;
  }

  solve(cat) {
    for (let i=0;i<4;i++) this.target(cat,i);
    // A fast reversal can carry the next landing spot right over
    // a planted paw. Step around it, giving the older print priority.
    const radius = cat.dims.legR;
    const co = Math.cos(cat.heading), si = Math.sin(cat.heading);
    for (let i=0;i<4;i++) for (let j=i+1;j<4;j++) {
      const a = this.contacts[i], b = this.contacts[j];
      const dx = a.toX-b.toX, dz = a.toZ-b.toZ;
      const cross = (i<2)===(j<2);
      const ux = cross ? -co : si, uz = cross ? si : co;
      const along = dx*ux+dz*uz;
      const across = (dx*uz-dz*ux)*(cross ? .81 : 1);
      const min = radius*(cross ? 2.36 : 2.12);
      if (Math.abs(across)>=min) continue;
      const gap = Math.sqrt(min*min-across*across)/(cross ? 1 : .81)-along;
      if (gap<=0) continue;
      const share = a.locked ? 0 : b.locked ? 1 : .5;
      a.toX += ux*gap*share;
      a.toZ += uz*gap*share;
      b.toX -= ux*gap*(1-share);
      b.toZ -= uz*gap*(1-share);
    }
    for (let i=0;i<4;i++) this.place(cat,i);
  }

  place(cat,i) {
    const {paw,foot} = cat.rig.legs[i].userData;
    const step = cat.anim.steps[i], p = this.contacts[i];
    if (p.planted) {
      p.x = p.toX;
      p.z = p.toZ;
    }
    inverse.copy(paw.matrixWorld).invert();
    foot.position.set(p.toX,paw.matrixWorld.elements[13],p.toZ).applyMatrix4(inverse);
    // Inverse includes the actor's uniform growth scale. Use the
    // orthonormal basis for rotation, the full matrix for position.
    rotation.setFromRotationMatrix(inverse.extractRotation(paw.matrixWorld)).invert();
    foot.quaternion.setFromAxisAngle(up,p.angle);
    foot.quaternion.premultiply(rotation);
    foot.rotateX((i<2 ? .63 : .39)*step.height/cat.rig.dims.legLen*3);
    foot.updateMatrixWorld(true);
  }

  ground(cat,i,sole,base) {
    const {paw,foot} = cat.rig.legs[i].userData;
    const rise = cat.anim.steps[i].height*cat.root.scale.y;
    const adjust = clamp(base+rise-sole,-.51*cat.dims.legLen,.51*cat.dims.legLen);
    // Translate in world vertical, regardless of the ankle's pitch.
    const e = inverse.copy(paw.matrixWorld).invert().elements;
    offset.set(e[4],e[5],e[6]);
    foot.position.addScaledVector(offset,adjust);
    foot.updateMatrixWorld(true);
    return sole+adjust;
  }
}
