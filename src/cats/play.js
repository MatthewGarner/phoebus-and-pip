import * as THREE from 'three';
import { clamp, lerp, smoothstep as ease } from '../util/geo.js';

const turn = 2 * Math.PI;
const beat = (t, a, b, c, d) => ease(a,b,t) * (1-ease(c,d,t));

// Two gathering steps, a quicker pursuit, then the tail slips away.
// Finish facing the reader. The final frame agrees with the actor's
// heading even if the simulation steps straight over the end of the clip.
export function chase(p, u, L) {
  const t = u * 4.6;
  const notice = beat(t, .13, .58, 2.34, 2.9);
  const stalk = beat(t, .57, 1.03, 1.27, 1.73);
  const gather = beat(t, 2.29, 2.61, 2.63, 2.86);
  const spring = ease(2.64, 2.97, t);
  const miss = beat(t, 2.9, 3.1, 3.32, 3.86);
  const chase = beat(t, .93, 1.45, 2.21, 2.79);
  const recover = beat(t, 3.43, 3.95, 4.16, 4.6);
  // Overlap the two arcs to avoid a dead stop at the change of pace.
  p.spin = turn * (.32 * ease(.91, 1.89, t) + .68 * ease(1.51, 2.98, t));
  p.turnFeet = beat(t, .65, .9, 3.15, 3.57);
  p.track = notice;
  p.headYaw = notice * (1.17 - .38 * chase) - .31 * miss;
  p.headRoll = -.16 * beat(t, .4, .68, .81, 1.15) + .14 * miss;
  p.headPitch = .09 * notice - .24 * gather + .28 * miss - .19 * recover;
  p.eyesWide = .87 * notice + .47 * miss - .19 * recover;
  p.pupil = .4 * notice;
  p.earBack = .27 * chase + .52 * miss;
  p.crouch = .55 * stalk + .24 * chase + .5 * gather + .63 * miss;
  p.torsoYaw = .19 * notice + .083 * stalk * Math.sin(24*t) - .13 * miss;
  p.roll = -.082 * chase - .047 * stalk * Math.sin(24*t);
  p.dy = L * (.045 * chase * Math.sin(8*p.spin) - .15 * miss);
  p.torsoPitch = .052 * chase - .128 * gather + .041 * miss;
  p.fan = beat(t, .02, .59, 2.47, 3.18);
  p.flick = .17 * Math.sin(11*t) * (1-chase) + .09 * Math.sin(6*t);
  p.grab = beat(t, 2.69, 2.97, 3.17, 3.62);
  p.flight = L * .47 * 4 * spring * (1 - spring);
  p.fold = Math.sin(spring * Math.PI);
}

// Keep stance paws fixed on the ground while the ribcage turns above
// them. The opposite diagonal pair lifts and catches up. Solve for the
// ankle first so the existing elbow / wrist rig can follow the pad.
const inv = new THREE.Matrix4(), target = new THREE.Vector3();
const toBody = new THREE.Quaternion(), q = new THREE.Quaternion(), targetYaw = new THREE.Quaternion();
const Y = new THREE.Vector3(0,1,0);

export function chaseSteps(r, p) {
  const { bodyL, bodyW, legR, legLen } = r.dims;
  r.tilt.updateMatrix();
  r.torso.updateMatrix();
  inv.multiplyMatrices(r.tilt.matrix, r.torso.matrix).invert();
  toBody.setFromRotationMatrix(inv);
  const steps = 6, phase = steps * p.spin / turn;
  const toe = legR * .55;
  for (let i = 0; i < 4; i++) {
    const leg = r.legs[i], foot = leg.userData.foot;
    const front = i < 2, side = i % 2 ? 1 : -1;
    const offset = (i === 0 || i === 3) ? 0 : .5;
    const cycle = Math.floor(phase - offset) + offset;
    const swing = cycle < 0 ? .5 + .5 * ease(0, .34, phase)
      : cycle + 1 > steps ? .5 * ease(steps - .34, steps, phase)
      : ease(.24, .76, phase - cycle);
    const arc = Math.sin(Math.PI * swing) * ease(0,.13,Math.min(phase,steps-phase));
    const bearing = clamp(cycle + swing, 0, steps) * turn / steps - p.spin;
    // Leave room for the inside paw as the outer one passes it.
    const width = .57 + .185 * ease(0, .8, p.track) + .14 * p.grab;
    const x = side * bodyW * (width + .06 * arc + (front ? .12 * p.grab : 0));
    const z = bodyL * (front ? .62 + .079*r.age : -.62) + toe +
      legLen * (front ? .54 * p.grab : -.13 * p.fold);
    const y = legLen * (.24 * arc + (front ? .16 : .34) * p.fold) - legR * .25;
    const s = Math.sin(bearing), c = Math.cos(bearing);
    target.set(x*c + z*s, y, z*c - x*s).applyMatrix4(inv).sub(leg.position);
    const reach = Math.sqrt(Math.max(.0001, target.y**2 + target.z**2 - toe**2));
    const pitch = Math.atan2(toe,reach) - Math.atan2(target.z,-target.y);
    const roll = Math.atan2(target.x,reach);
    const w = p.turnFeet;
    leg.rotation.x = lerp(leg.rotation.x, pitch, w);
    leg.rotation.z = lerp(leg.rotation.z, roll, w);
    leg.scale.y = lerp(leg.scale.y, Math.hypot(reach,target.x)/(legLen+.25*legR), w);
    q.copy(leg.quaternion).invert().multiply(toBody);
    foot.quaternion.slerp(q.multiply(targetYaw.setFromAxisAngle(Y,bearing)),w);
    foot.rotation.x += .28 * arc * w;
  }
}

// The hind legs load first. The wrists fold during flight, then reach
// out to land before the hind feet come through.
export function bound(p, u, L, kind) {
  const hunt = kind === 'pounce', hop = kind === 'hop';
  const start = hunt ? .38 : .17, end = hunt ? .74 : .73;
  const v = clamp((u-start)/(end-start),0,1);
  const load = beat(u, 0, start*.76, start, start+.105);
  const land = beat(u, end-.055, end+.059, end+.08, 1);
  const lift = 4*v*(1-v);
  p.flight = L * (hunt ? .87 : hop ? .62 : 1.13) * lift;
  p.fold = Math.sin(Math.PI*v);
  p.crouch = (hunt ? .72 : .45) * load + .58 * land;
  p.dy = -L * .12 * (load + land);
  p.torsoPitch = -.23 * Math.sin(turn*v) + .07 * land;
  p.headPitch = -.59*p.torsoPitch - .08 * load;
  p.eyesWide = (hop ? .32 : .8) * beat(u,0,start,end,1);
  p.torsoYaw = hunt ? .075 * Math.sin(u*42) * load : 0;
  p.grab = beat(u, start, start+.29, end, 1) * (hop ? .35 : .82);
}
