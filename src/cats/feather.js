import * as THREE from 'three';
import { clamp, damp, GeoBatch, lerp, mulberry, smoothstep as ease, unit } from '../util/geo.js';
import { snd } from '../game/sound.js';

// A painted lure made at the scale of the seated cat. The narrow bands
// of each vane curl away from the quill and split at the ragged ends.
function lure() {
  const b = new GeoBatch();
  const vertices = [], colours = [], triangles = [];
  const c = new THREE.Color();
  function feather(angle,length,width,z,root,tip) {
    const dark=new THREE.Color(root), light=new THREE.Color(tip);
    const cos=Math.cos(angle), sin=Math.sin(angle);
    // The two edges of each barb leave the spine together. The finer
    // ends separate as they sweep down, letting light through the vane.
    function point(t,s,shade,stalk=false) {
      const w = width*Math.pow(Math.max(0,Math.sin(Math.PI*t**1.17)),.71);
      const l = Math.abs(s), along=t+.148*l*Math.sin(Math.PI*t);
      const x = (stalk ? s*.0028*(1-.79*t) : w*s) + angle*.087*t*t;
      const y=-length*along;
      vertices.push(x*cos-y*sin,y*cos+x*sin,z+.038*t*t+(stalk ? .003 : -.023*l*l));
      c.copy(dark).lerp(light,ease(.03,.96,along));
      const bar = Math.abs(t-.678+.065*l);
      const mottled = .84*ease(.755,.886,t)+.58*ease(.067,.034,bar);
      c.lerp(cream,stalk ? .91 : mottled);
      colours.push(c.r*shade,c.g*shade,c.b*shade);
    }
    const steps=109;
    for(let i=0;i<steps;i++) {
      const t=i/steps;
      for (const sign of [-1,1]) {
        const n=vertices.length/3;
        const split = .12*random()+(random()<.063 ? .29 : 0);
        const f = sign*(1.02-split+.035*Math.sin(69*t+sign));
        const value = (sign===1 ? .78 : 1.06)*(.76+.42*random());
        point(t,0,value*.57);
        point(t+.002*random(),f,value*1.22);
        point(Math.min(1,(i+1.17)/steps),0,value*.69);
        point((i+.79)/steps,f*1.036,value*1.1);
        triangles.push(n,n+1,n+2,n+2,n+1,n+3);
      }
      const n=vertices.length/3;
      for (const v of [t,(i+1)/steps]) for(const sign of [-1,1]) point(v,sign,.86,true);
      triangles.push(n,n+1,n+2,n+2,n+1,n+3);
    }
  }
  const cream = new THREE.Color(0xffe8b2), random=mulberry(371);
  feather(-.64,.241,.044,-.024,0x831f50,0xff5265);
  feather(.46,.255,.042,-.011,0xa73419,0xffb641);
  feather(-.14,.297,.049,.017,0x0c446c,0x0dc2a2);
  const g = new THREE.BufferGeometry();
  const shaft = new THREE.Float32BufferAttribute(vertices,3);
  g.setAttribute('position',shaft);
  g.setAttribute('color',new THREE.Float32BufferAttribute(colours,3));
  g.setIndex(triangles);
  g.computeVertexNormals();
  // Two independent bends. Tension holds down the roots first and
  // the tips whip through slightly later when the toes let go.
  const flutter = shaft.clone(), fold = shaft.clone();
  for(let i=0;i<shaft.count;i++) {
    const x=shaft.getX(i), y=shaft.getY(i), z=shaft.getZ(i), t=y/.295;
    flutter.setXYZ(i,x+.111*t*t*(1-2*x),y,z-.068*t*t);
    fold.setXYZ(i,x*(1-.37*t*t),y*(1-.12*t*t),z+.129*t*t);
  }
  g.morphAttributes.position=[flutter,fold];
  const fans = new THREE.Mesh(g,new THREE.MeshLambertMaterial({side:THREE.DoubleSide,vertexColors:true}));
  const gold = 0xfbb648;
  b.add(unit.sphere, gold, [0,.057,0], [0,0,0], [.057,.055,.057]);
  b.add(new THREE.TorusGeometry(.055,.005,6,24),0xffdd80,[0,.061,0],[Math.PI/2,0,0]);
  b.add(new THREE.TorusGeometry(.023,.006,6,16),gold,[0,.12,0]);
  for (const s of [-1,1]) b.add(unit.sphereLo,0x552734,[s*.023,.038,.049],[0,0,0],[.009,.009,.007]);
  b.box(.046,.005,.009,0x552734,[0,.038,.051]);
  b.add(unit.sphereLo,0xfff8c2,[-.019,.087,.042],[0,0,-.3],[.014,.009,.006]);
  for (let i=0;i<4;i++) b.add(unit.cyl8,i===2?0xffcea7:0xbf3a41,[0,.012-i*.011,.006],[0,0,0],[.033,.012,.034]);
  const knot = b.mesh(new THREE.MeshPhongMaterial({vertexColors:true, specular:0xffeaa1, shininess:31}));
  knot.add(fans);
  const cord = new THREE.PlaneGeometry(1,1,1,16);
  const ribbon = new THREE.Mesh(cord,new THREE.MeshBasicMaterial({color:0xb03e49,side:THREE.DoubleSide}));
  ribbon.frustumCulled = false;
  return {knot, fans, ribbon};
}

export function createFeather(scene, camera, onBeat) {
  const {knot, fans, ribbon} = lure();
  const root = new THREE.Group();
  root.add(knot,ribbon);
  root.visible = false;
  scene.add(root);
  const hand = new THREE.Vector2(), pos = new THREE.Vector2(), vel = new THREE.Vector2();
  const target = new THREE.Vector3(), aim = new THREE.Vector3(), paw = new THREE.Vector3(), screen = new THREE.Vector3();
  const home = new THREE.Vector3(), raised = new THREE.Vector3(), from = new THREE.Vector3();
  const grip = new THREE.Vector2(), lineEnd = new THREE.Vector3(), muzzle = new THREE.Vector3();
  const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0,0,1));
  const reach = {leg:0, x:0, y:0, z:0, w:0, swat:true, pitch:0, yaw:0, roll:0, spread:0, grip:0};
  let lookX, lookY, pitch, roll, yaw, pin, load, sweep, pulled, liftTime, strokeTime;
  let cat, pip, h, reduced, down, time, rest, next, phase, clock, side, depth, anchor, limit;
  function start(actor, height, calm) {
    cat = actor;
    pip = cat.rig.dims.eyeStyle === 'round';
    h = height;
    reduced = calm;
    root.scale.setScalar(h);
    root.visible = true;
    down = false;
    cat.anim.pet.hunting = true;
    depth = pip ? .36 : .39;
    knot.position.z = depth;
    time = rest = clock = 0;
    next = pip ? .54 : .82;
    side = anchor = -1;
    phase = 'watch';
    pos.set(-.24,.69);
    hand.copy(pos);
    vel.set(0,0);
    target.set(0,0,0);
    lookX = lookY = pin = load = sweep = pulled = 0;
    reach.pitch = reach.roll = reach.yaw = 0;
    reach.spread = reach.grip = 0;
    knot.rotation.set(0,0,0);
    fans.rotation.z = 0;
    fans.morphTargetInfluences.fill(0);
    reach.w = 0;
  }
  function stop() {
    root.visible = false;
    cat.anim.pet.hunting = false;
    cat.anim.noBlink = false;
    cat.anim.reach = null;
    cat.anim.excite = 0;
    cat = null;
  }
  // Touch a point on the actual play plane, independent of camera aspect,
  // device pixel ratio and Pip's growth. A tap holds it there briefly.
  function move(x,y) {
    down = true;
    rest = time+1.1;
    ray.setFromCamera(screen.set(2*x/innerWidth-1,1-2*y/innerHeight,0),camera);
    plane.constant = -h*depth;
    if (!ray.ray.intersectPlane(plane,paw)) return;
    hand.set(clamp(paw.x/h,-limit,limit),clamp(paw.y/h+.115,.32,1.39));
  }
  function release(cancelled) {
    down = false;
    rest = cancelled ? time : time+.82;
  }
  function update(dt) {
    time += dt;
    clock += dt;
    const idle = !down && time>rest;
    // Leave the bell within reach of a thumb, even on a narrow screen.
    limit = Math.min(.68, Math.max(.31, camera.aspect*.88-.09));
    if (idle && !reduced) {
      // Short dashes broken by stillness give the cat a chance to aim.
      hand.x = .27*Math.tanh(2.1*Math.sin(time*2.08-2.5));
      hand.y = .73+.23*Math.cos(time*2.87)+.105*Math.sin(time*4.9);
    }
    // A spring rather than a lerp: changing direction sends the bell
    // past the hand, with a longer lag in the vanes. Bound the substep.
    const steps = phase==='catch' ? 0 : Math.ceil(dt*120);
    for (let i=0;i<steps;i++) {
      const s = dt/steps;
      const f = down ? 23 : 13, drag = reduced ? 2 : down ? 1.33 : 1.1;
      vel.x += s*f*((hand.x-pos.x)*f-drag*vel.x);
      vel.y += s*f*((hand.y-pos.y)*f-drag*vel.y);
      pos.addScaledVector(vel,s);
      pos.y = clamp(pos.y,.308-.24*pin,1.46);
      pos.x = clamp(pos.x,-limit,limit);
    }
    const a = cat.anim, p = a.pet, gaze = a.attention;
    const y = pos.y-.135;
    if (phase==='watch' && time>=next && (!idle || !reduced) && y<.76 && Math.abs(pos.x)<.43 && a.lie<.04) {
      side = Math.abs(pos.x)<.036 ? -side : Math.sign(pos.x);
      reach.leg = side>0 ? 1 : 0;
      cat.rig.legs[reach.leg].userData.foot.getWorldPosition(home).divideScalar(h);
      // Load this shoulder, shift onto the other paw, then lift the
      // flexed wrist just outside the target. Higher targets need more lift.
      raised.set(side*clamp(.15+Math.abs(pos.x)*.49,.17,.31),clamp(y+.008,.225,.42),pip ? .215 : .195);
      liftTime = (pip ? .23 : .345) + .075*y;
      strokeTime = (pip ? .116 : .151) + .025*Math.abs(pos.x);
      phase = 'wind';
      clock = 0;
    }
    if (phase==='wind') {
      const t = Math.min(1,clock/liftTime);
      load = .135*ease(0,.28,t)-.35*ease(.24,.76,t);
      const up = ease(.25,1,t);
      target.copy(home).lerp(raised,up);
      target.z -= .026*Math.sin(up*Math.PI);
      reach.w = ease(.21,.35,t);
      reach.pitch = .58*Math.sin(up*2.32);
      reach.yaw = -side*.28*up;
      reach.roll = -side*.29*up;
      if (t===1) {
        phase = 'bat';
        clock = 0;
        // Commit once. A flick during the outward stroke can beat the paw.
        aim.set(clamp(pos.x,-.36,.36),clamp(y-.019,.14,.59),depth-.008);
        remember();
      }
    }
    if (phase==='bat') {
      const t = ease(0,strokeTime,clock);
      target.copy(from).lerp(aim,t);
      target.y += .035*Math.sin(t*Math.PI);
      reach.pitch = lerp(pitch,-.42,t);
      reach.yaw = lerp(yaw,-side*.49,t);
      reach.roll = lerp(roll,-side*.71,t);
      load = -.215+.15*t;
      sweep = t;
      if (clock>strokeTime+.045) {
        recover();
        if (!idle) onBeat('miss');
      }
    }
    if (phase==='catch') {
      const draw = ease(.045,pip ? .38 : .52,clock);
      const dx = hand.x-grip.x, dy = hand.y-grip.y;
      pulled = down ? clamp(Math.hypot(dx,dy)/.26,0,1) : 0;
      target.set(side*(pip ? .16 : .14)+clamp(dx,-.2,.2)*.13,.022+.014*pulled,.265+.035*pulled);
      target.lerpVectors(from,target,draw);
      // Hook inwards, turn the pads down, then pin the toy to the quilt.
      target.x -= side*.047*Math.sin(Math.PI*draw);
      reach.pitch = lerp(pitch,-.04,draw)+.37*Math.sin(draw*Math.PI);
      reach.yaw = lerp(yaw,-side*.21,draw);
      reach.roll = lerp(roll,-side*.056,draw);
      pin = ease(.13,.97,draw);
      sweep = 1-.24*draw;
      load = -.065+.17*draw;
      if (clock>.13 && (pulled>=1 || clock>1.48)) {
        if (clock>1.48) {
          a.slowBlink();
          snd.sfx('purrStart',{volume:.37});
        }
        recover();
        vel.set(-side*(reduced ? .6 : 1.55), reduced ? .65 : 2.52);
        onBeat('free');
      }
    }
    if (phase==='return') {
      const t = ease(0,pip ? .295 : .39,clock);
      // Peel the toes off the toy. Return below the outgoing arc,
      // extending the wrist before the pads take weight again.
      const curl = Math.sin(t*Math.PI);
      target.copy(from).lerp(home,t);
      target.y += .106*curl;
      target.x += side*.056*curl;
      reach.pitch = (1-t)*pitch+.49*curl;
      reach.yaw = (1-t)*yaw;
      reach.roll = (1-t)*roll;
      reach.w = 1-ease(.71,1,t);
      load = damp(load,-.115*curl,19,dt);
      sweep = damp(sweep,0,12,dt);
      pin = damp(pin,0,16,dt);
      if (t===1) {
        phase = 'watch';
        next = time + (idle ? 1.5 : pip ? .31 : .54);
        load = sweep = pin = 0;
      }
    }
    reach.x = target.x*h;
    reach.y = target.y*h;
    reach.z = target.z*h;
    reach.height = target.y;
    const wide = phase==='wind' ? ease(.7,1,clock/liftTime)
      : phase==='bat' ? 1-ease(.63,1,clock/strokeTime) : 0;
    reach.spread = damp(reach.spread,wide,36,dt);
    reach.grip = damp(reach.grip,phase==='catch' ? .82-.57*pin+.17*pulled : 0,26,dt);
    a.reach = reach;

    // The eyes settle while the head is still turning. Keep watching
    // the actual fan, including a miss, independent of the paw's aim.
    const hunt = phase==='wind' || phase==='bat';
    const bearing = clamp(Math.atan2(pos.x,.48),-.69,.69);
    const elevation = clamp(Math.atan2(.93-y,.68),-.48,.91);
    lookX = damp(lookX,bearing,pip?21:16,dt);
    lookY = damp(lookY,elevation,pip?20:15,dt);
    cat.look(.79*lookX,(pip ? .67 : .78)*lookY);
    a.noBlink = hunt;
    a.express(phase==='catch' ? 'curious' : 'longing');
    a.excite = hunt ? 1 : .37;
    a.cross = .065+.103*pin;
    p.fan = damp(p.fan,hunt ? .94 : phase==='catch' ? .72 : .39,13,dt);
    gaze.roll = damp(gaze.roll,-.12*lookX-.33*side*load,10,dt);
    gaze.focus = damp(gaze.focus,hunt ? 1 : .64,18,dt);
    gaze.eyes = clamp(.14*lookX+.37*(lookX-a._lookYaw),-.29,.29);
    p.aimY = clamp(.77*(lookY-a._lookPitch),-.4,.48);
    gaze.ear = damp(gaze.ear,.79*bearing,24,dt);
    p.shift = damp(p.shift,side*load + .14*lookX,18,dt);
    p.dip = damp(p.dip,.19*lookY+.46*sweep+.36*pin,12,dt);
    p.tip = damp(p.tip,(reduced ? .24 : 1)*side*(1.66*load-.27*sweep+.145*pulled),15,dt);
  }
  function remember() {
    from.copy(target);
    pitch = reach.pitch;
    yaw = reach.yaw;
    roll = reach.roll;
  }
  function recover() {
    remember();
    clock = pulled = 0;
    phase = 'return';
  }

  function pose(dt) {
    const leg = cat.rig.legs[reach.leg];
    paw.set(0,.42*cat.rig.dims.legR,0).applyMatrix4(leg.userData.foot.matrixWorld).divideScalar(h);
    if (phase==='bat' && clock>=strokeTime*.74 && Math.hypot(paw.x-pos.x,paw.y-pos.y+.135,paw.z-depth)<.103) {
      const held = down && vel.length()<1.3;
      if (held) {
        remember();
        grip.copy(hand);
        phase = 'catch';
        clock = 0;
      } else {
        recover();
        vel.set(-side*(reduced ? 1 : 3.5),reduced ? 1 : 4.3);
      }
      if (down || time<rest) {
        snd.sfx('tinkle',{volume:.31,pitch:pip?1.13:.87,pan:pos.x});
        onBeat(held?'catch':'hit');
      }
    }
    const caught = phase==='catch';
    if (caught) {
      pos.x = damp(pos.x,paw.x-side*.061,35,dt);
      pos.y = damp(pos.y,paw.y+.134-.079*pin,35,dt);
      vel.set(0,0);
    }
    // Tip the bell out over the nose while the feather stays under
    // the paw. Use the moving muzzle, since Pip grows between chapters.
    const r = cat.rig.dims.headR;
    muzzle.set(0,-.281*r,(pip ? 1.637 : 1.592)*r).applyMatrix4(cat.rig.nose.matrixWorld).divideScalar(h);
    const gap = Math.hypot(pos.x-muzzle.x,pos.y+.076-muzzle.y);
    const guard = ease(.34,.11,gap);
    const z = caught ? paw.z-.064+.209*pin : depth + .21*ease(.68,1.03,pos.y);
    const clear = lerp(z,Math.max(z,muzzle.z+.076),guard);
    knot.position.set(pos.x,pos.y,damp(knot.position.z,clear,35,dt));
    const sway = clamp(-vel.x*.165,-.83,.83)*(1-pin);
    fans.rotation.z = damp(fans.rotation.z,sway,13,dt);
    const shape = fans.morphTargetInfluences;
    shape[0] = damp(shape[0],clamp(fans.rotation.z+.56*(sway-fans.rotation.z),-.83,.83),7,dt);
    shape[1] = damp(shape[1],.14*clamp(vel.y,-2,2)+pin*(.21+.41*pulled),14,dt);
    fans.rotation.y = (.29*Math.sin(time*4)+sway*.52)*(1-pin);
    knot.rotation.set(pin*1.53+.81*guard,side*pin*.28,(.11*Math.sin(time*5)-sway*.24)*(1-pin),'YXZ');
    lineEnd.set(0,.118,0).applyQuaternion(knot.quaternion).add(knot.position);
    const line = ribbon.geometry.attributes.position;
    if (Math.abs(pos.x)>.04) anchor = damp(anchor,Math.sign(pos.x),12,dt);
    for (let i=0;i<=16;i++) {
      const t = i/16;
      const bend = (.40*anchor-.023*vel.x)*(1-pulled);
      const x = lerp(lineEnd.x,anchor,t)+bend*Math.sin(t*Math.PI);
      const y = lineEnd.y+1.72*t;
      line.setXYZ(2*i,x-.004,y,lineEnd.z);
      line.setXYZ(2*i+1,x+.004,y,lineEnd.z);
    }
    line.needsUpdate = true;
  }
  return { start, stop, move, release, update, pose, get phase(){return phase;} };
}
