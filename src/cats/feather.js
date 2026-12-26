import * as THREE from 'three';
import { clamp, damp, GeoBatch, lerp, smoothstep as ease, unit } from '../util/geo.js';
import { snd } from '../game/sound.js';

// A painted lure made at the scale of the seated cat. The narrow bands
// of each vane curl away from the quill and split at the ragged ends.
function lure() {
  const b = new GeoBatch();
  const vertices = [], colours = [], triangles = [];
  const c = new THREE.Color();
  function feather(angle, length, width, z, root, tip) {
    const dark = new THREE.Color(root), light = new THREE.Color(tip);
    function point(t, side, shade) {
      const v = t + .09*Math.abs(side)*Math.sin(Math.PI*t);
      const w = width*Math.sin(Math.PI*Math.pow(t,1.36))**.69;
      const x = w*side + .026*t*t, y = -length*v;
      vertices.push(x*Math.cos(angle)-y*Math.sin(angle), y*Math.cos(angle)+x*Math.sin(angle),
        z+.035*t*t-.02*Math.abs(side));
      c.copy(dark).lerp(light,ease(.12,.88,v));
      if (v>.81 || v>.64 && v<.71) c.lerp(cream,.91);
      if (side === 0) c.lerp(cream,.48);
      colours.push(c.r*shade,c.g*shade,c.b*shade);
    }
    for (let i=0;i<34;i++) {
      for (const sign of [-1,1]) {
        const n = vertices.length/3;
        const split = (i*sign+37)%9 === 3;
        const value = (sign===1 ? .83 : 1.08) * (1 + .075*Math.sin(i*1.74));
        point(i/34,0,value);
        point(i/34,sign*(split ? .75 : 1),value);
        point((i+1)/34,0,value);
        point((i+1)/34,sign,value);
        triangles.push(n,n+1,n+2,n+2,n+1,n+3);
      }
    }
  }
  const cream = new THREE.Color(0xffefb5);
  feather(-.65,.232,.044,-.01,0x8b2346,0xeb5263);
  feather(.46,.25,.046,0,0xab3325,0xfba642);
  feather(-.18,.297,.05,.024,0x135174,0x16b999);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colours,3));
  g.setIndex(triangles);
  g.computeVertexNormals();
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
  const target = new THREE.Vector2(), aim = new THREE.Vector2(), paw = new THREE.Vector3(), screen = new THREE.Vector3();
  const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0,0,1));
  const reach = {leg:0, x:0, y:0, z:0, w:0, swat:true};
  let cat, pip, h, reduced, down, time, rest, next, phase, clock, side, depth, anchor, limit;
  function start(actor, height, calm) {
    cat = actor;
    pip = cat.rig.dims.eyeStyle === 'round';
    h = height;
    reduced = calm;
    root.scale.setScalar(h);
    root.visible = true;
    down = false;
    depth = pip ? .34 : .38;
    knot.position.z = depth;
    time = rest = clock = 0;
    next = .94;
    side = anchor = -1;
    phase = 'watch';
    pos.set(-.24,.69);
    hand.copy(pos);
    vel.set(0,0);
    fans.rotation.z = 0;
    reach.w = 0;
  }
  function stop() {
    root.visible = false;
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
    if (idle) {
      hand.x = reduced ? -.25 : .26*Math.sin(time*2.14-2.9);
      hand.y = reduced ? .72 : .665+.215*Math.cos(time*2.87);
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
      pos.y = clamp(pos.y,.308,1.46);
      pos.x = clamp(pos.x,-limit,limit);
    }
    const a = cat.anim, gaze = a.attention;
    // Pip darts early. Phoebus watches, loads one shoulder and commits
    // to the place he saw, so a quick flick can make him miss.
    const y = pos.y-.135;
    if (phase==='watch' && time>=next && (!idle || !reduced) && y<.84 && Math.abs(pos.x)<.46) {
      side = Math.abs(pos.x)<.05 ? -side : Math.sign(pos.x);
      reach.leg = side>0 ? 1 : 0;
      phase = 'wind';
      clock = 0;
    }
    if (phase==='wind') {
      const t = ease(0,pip ? .13 : .245,clock);
      target.set(side*.24,.32);
      reach.w = .48*t;
      if (t===1) {
        phase = 'bat';
        clock = 0;
        aim.set(clamp(pos.x,-.36,.36),clamp(y,.25,.77));
      }
    }
    if (phase==='bat') {
      const t = ease(0,pip ? .117 : .151,clock);
      target.set(side*.24,.32).lerp(aim,t);
      reach.w = lerp(.48,1,t);
      if (clock>.21) {
        phase = 'return';
        clock = 0;
        if (!idle) onBeat('miss');
      }
    }
    if (phase==='catch') {
      target.y = damp(target.y,.31,5,dt);
      target.x = damp(target.x,side*.215,5,dt);
      const tug = Math.hypot(hand.x-target.x, hand.y-target.y-.135);
      if (clock>.18 && (down && tug>.32 || clock>1.42)) {
        if (clock>1.42) {
          cat.anim.slowBlink();
          snd.sfx('purrStart',{volume:.37});
        }
        phase = 'return';
        clock = 0;
        vel.set(-side*1.9, reduced ? 1 : 3.7);
        onBeat('free');
      }
    }
    if (phase==='return') {
      reach.w = 1-ease(0,.32,clock);
      if (reach.w===0) {
        phase = 'watch';
        next = time + (idle ? 1.45 : pip ? .17 : .37);
      }
    }
    reach.x = target.x*h;
    reach.y = target.y*h;
    reach.z = (depth-.025)*h;
    a.reach = reach;
    cat.look(clamp(pos.x*1.45,-.78,.78),clamp((.91-y)*.94,-.55,.63));
    a.express(phase==='catch' ? 'proud' : 'longing');
    a.excite = phase==='wind' ? 1 : .37;
    gaze.roll = damp(gaze.roll,phase==='wind' ? -.19*side : -.12*pos.x,9,dt);
    gaze.focus = .85;
    gaze.eyes = clamp(.2*pos.x+.041*vel.x,-.24,.24);
    gaze.ear = .7*pos.x;
    gaze.tail = Math.sin(time*10)*.54;
  }

  // Test AFTER the elbow, wrist and ground contact solvers. The bell
  // only sounds if the toe really crosses the moving feather fan.
  function pose(dt) {
    const leg = cat.rig.legs[reach.leg];
    paw.set(0,.42*cat.rig.dims.legR,0).applyMatrix4(leg.userData.foot.matrixWorld).divideScalar(h);
    if (phase==='bat' && reach.w>.78 && Math.hypot(paw.x-pos.x,paw.y-pos.y+.135,paw.z-depth)<.137) {
      const held = down && vel.length()<1.3;
      phase = held ? 'catch' : 'return';
      clock = 0;
      if (!held) vel.set(-side*(reduced ? 1 : 3.5),reduced ? 1 : 4.3);
      if (down || time<rest) {
        snd.sfx('tinkle',{volume:.31,pitch:pip?1.13:.87,pan:pos.x});
        onBeat(held?'catch':'hit');
      }
    }
    if (phase==='catch') {
      pos.x = damp(pos.x,paw.x-side*.076,32,dt);
      pos.y = damp(pos.y,paw.y+.145,32,dt);
      vel.set(0,0);
    }
    const z = phase==='catch' ? paw.z-.071 : depth;
    knot.position.set(pos.x,pos.y,damp(knot.position.z,z,35,dt));
    const sway = clamp(-vel.x*.165,-.83,.83);
    fans.rotation.z = damp(fans.rotation.z,sway,13,dt);
    fans.rotation.y = .29*Math.sin(time*4)+sway*.52;
    knot.rotation.z = .11*Math.sin(time*5)-sway*.24;
    const line = ribbon.geometry.attributes.position;
    // Draw the cord out to the nearest edge, clear of the eyes. Let it
    // trail as the hand crosses from one side of the face to the other.
    if (Math.abs(pos.x)>.04) anchor = damp(anchor,Math.sign(pos.x),12,dt);
    for (let i=0;i<=16;i++) {
      const t = i/16;
      const x = pos.x-.118*Math.sin(knot.rotation.z)+t*(anchor-pos.x)+(.16*anchor-.023*vel.x)*Math.sin(t*Math.PI);
      const y = pos.y+.118+1.72*t;
      line.setXYZ(2*i,x-.004,y,knot.position.z);
      line.setXYZ(2*i+1,x+.004,y,knot.position.z);
    }
    line.needsUpdate = true;
  }
  return { start, stop, move, release, update, pose, get phase(){return phase;} };
}
