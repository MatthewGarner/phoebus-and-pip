import * as THREE from 'three';
import { clamp, damp, lerp, smoothstep as ease } from '../util/geo.js';
import { Stroke } from '../game/strokes.js';
import { snd } from '../game/sound.js';

// Project the landmarks of the moving rig, not rectangles tied to a
// particular screen. All coordinates here are CSS pixels.
const point = new THREE.Vector3();
function project(camera, part, x, y, z) {
  point.set(x,y,z).applyMatrix4(part.matrixWorld).project(camera);
  point.x = (1+point.x)*innerWidth/2;
  point.y = (1-point.y)*innerHeight/2;
  return point;
}

export function touchMap(cat, camera, x, y, hit) {
  const r = cat.rig, d = r.dims, h = d.headR;
  const scale = innerHeight * .5 * camera.projectionMatrix.elements[5];
  const centre = project(camera, r.head, 0, 0, .32*h);
  const cx = centre.x, cy = centre.y;
  const depth = -point.setFromMatrixPosition(r.head.matrixWorld).applyMatrix4(camera.matrixWorldInverse).z;
  const R = hit.radius = cat.dims.headR * scale / depth;
  const dx = (x - cx) / R, dy = (y - cy) / R;
  hit.side = clamp(dx*1.42,-1,1);
  hit.top = dy;
  hit.along = .5;
  for (let i=0;i<2;i++) {
    project(camera,r.ears[i],0,d.earH*.43,0);
    if (Math.hypot(x-point.x,(y-point.y)*.68) < R*.41) {
      hit.side = i ? 1 : -1;
      return 'ear';
    }
  }
  project(camera,r.head,0,-.27*h,1.55*h);
  const nx = (x-point.x)/R, ny = (y-point.y)/R;
  if (Math.hypot(nx,ny) < .205) return 'nose';
  if (ny > .14 && ny < .78 && Math.abs(nx)<.5) return 'chin';
  if (dx*dx + dy*dy < 1.13) {
    if (dy < -.27) return 'crown';
    return 'cheek';
  }
  // The curled tip lies in front of the haunch, and the far hind
  // foot is hidden by it. Pick the nearest visible set of toes.
  for (let i=r.tail.length-1;i>=2;i--) {
    project(camera,r.tail[i],0,d.tailLen/r.tail.length*.5,0);
    if (Math.hypot(x-point.x,y-point.y) < Math.max(15,R*.29)) return 'tail';
  }
  let toe = Infinity;
  for (let i=0;i<3;i++) {
    const leg = r.legs[i];
    project(camera,leg.userData.foot,0,d.legR*.47,d.legR*.45);
    const dist = Math.hypot(x-point.x,y-point.y);
    if (dist < toe && dist < Math.max(18,R*(i===2 ? .33 : .44))) {
      hit.leg = i;
      hit.side = Math.sign(leg.position.x);
      toe = dist;
    }
  }
  if (toe < Infinity) return 'paw';
  let best = Infinity;
  for (let i=0;i<=6;i++) {
    project(camera,r.body,0,d.bodyH*.93,d.bodyL*(i/4-.14));
    const dist = Math.hypot(x-point.x, y-point.y);
    if (dist < best) {
      best = dist;
      hit.along = i/6;
      hit.side = clamp((x-point.x)/R,-1,1);
      hit.top = (y-point.y)/R;
    }
  }
  if (best < R * (cat.dims.bodyW/cat.dims.headR + .19)) {
    return cat.anim.sit > .55 && Math.abs(dx)<.67 && dy<2.46 ? 'bib' : 'back';
  }
  return '';
}

export function createTouch(kitten, reduced, onResponse) {
  const stroke = new Stroke(), hit = {};
  const p = {
    zone:'', motion:'', down:false, touching:false, purring:false, shed:false,
    pressure:0, side:0, scratch:0, back:0, nudge:0, brush:0, curl:0,
    comfort:0, chin:0, cheek:0, roll:0, paw:0, leg:0, boop:0, ruffle:0,
  };
  let x, y, startZone, canTap, anchorSide, anchorX, anchorY, cat, cam;
  let time = 0, contact = 0, hold = 0, released = 0, buzz = 0, lastSound = -10;
  let lift = 0, impulse = 0, spin = 0, reflex = 0, fade = 0, tease = 0;
  let glideX = 0, glideY = 0;
  let previousAlong = .5, trace = 0, lastResponse = '', nextResponse = 0;

  function locate() {
    const zone = touchMap(cat, cam, x, y, hit);
    // Don't lose the ear or cheek just because it moved into the rub.
    const keep = Math.hypot(x-anchorX,y-anchorY) < .43*hit.radius;
    if (keep && startZone && startZone !== 'back') {
      hit.side = anchorSide;
      return startZone;
    }
    return zone;
  }
  function response(key) {
    if (time < nextResponse || (lastResponse === key && time < nextResponse+1.8)) return;
    lastResponse = key;
    nextResponse = time + .72;
    onResponse(key, x, y, hit.radius);
  }
  function flick() {
    cat.anim.flickSide = p.side > 0 ? 1 : 0;
    cat.anim.flick = 1;
    cat.anim.tailFlick = .84;
  }
  function voice() {
    if (time - lastSound < 3.6 || cat.anim.busy) return;
    lastSound = time;
    cat.anim.play(kitten ? 'squeak' : 'meow', { dur:kitten ? .42 : .69 });
    const cue = snd.sfx(kitten ? 'pipMew' : 'meowShort',{ unvoiced:true, volume:.43 });
    if (cue) cat.anim.bindCue(cue);
  }
  p.begin = (px,py) => {
    if (!cat) return;
    x = anchorX = px;
    y = anchorY = py;
    startZone = touchMap(cat,cam,x,y,hit);
    anchorSide = hit.side;
    stroke.begin(x,y,hit.radius,time);
    contact = hold = released = trace = 0;
    previousAlong = hit.along;
    p.down = true;
    p.touching = canTap = !!startZone;
    if (startZone === 'paw') { p.leg = hit.leg; lift = 1; }
    p.zone = startZone;
  };
  p.move = (px,py) => {
    if (!p.down) return;
    x = px;
    y = py;
    stroke.sample(x,y,time);
  };
  p.end = (cancelled=false) => {
    if (!p.down && !cancelled) return;
    p.down = p.touching = false;
    released = 0;
    if (cancelled) {
      hold = fade = lift = 0;
      p.purring = false;
      return;
    }
    if (canTap && stroke.tap(time)) {
      if (startZone === 'nose') {
        impulse = 1;
        cat.anim.blinkU = 0;
        cat.anim.blinkDur = .23;
        response('nose');
        voice();
      } else if (startZone === 'paw') {
        lift = 1;
        response('paw');
      } else if (startZone === 'tail' || startZone === 'ear') {
        flick();
        response('flick');
      } else {
        cat.anim.slowBlink();
        response('blink');
      }
    } else if (contact > .49 && p.zone) {
      released = 1;
      fade = 1.45;
      if (contact > 1.35 && time-lastSound > 7 && kitten) voice();
    }
    if (trace > .95 && contact > .35) p.shed = true;
  };

  p.update = (actor, camera, dt) => {
    cat = actor;
    cam = camera;
    time += dt;
    const a = cat.anim, gaze = a.attention;
    const zone = p.zone = p.down ? locate() : '';
    const motion = p.motion = !zone ? '' : p.touching ? stroke.kind(time) : 'touch';
    const resting = motion === 'rest', circle = motion === 'circle';
    const scratch = motion === 'scratch';
    const moving = zone && time-stroke.last < .14 && motion !== 'touch';
    const fast = motion === 'swish';
    const head = zone === 'crown' || zone === 'ear';
    const chin = zone === 'chin' || zone === 'bib';
    const cheek = zone === 'cheek' || zone === 'nose';
    const back = zone === 'back';
    const near = zone && motion !== 'swish' && zone !== 'tail';
    const favourite = kitten ? cheek || chin : head;
    const before = p.touching;
    p.touching = !!zone;
    if (zone) {
      if (!before) {
        contact = 0;
        anchorX = x;
        anchorY = y;
        anchorSide = hit.side;
        startZone = zone;
        previousAlong = hit.along;
        stroke.begin(x,y,hit.radius,time);
      }
      trace = Math.max(trace,stroke.distance);
      contact += dt;
      hold = resting ? hold+dt : 0;
      p.side = damp(p.side,hit.side,12,dt);
      if (back) {
        p.curl = damp(p.curl,hit.along,15,dt);
        const against = hit.along - previousAlong;
        if (against > .16 && moving) tease = 1;
        previousAlong = lerp(previousAlong,hit.along,1-Math.exp(-5*dt));
      }
      if (fast || zone === 'tail') {
        if (!reflex) flick();
        reflex = .4;
      }
      if (near && contact > .15) fade = .95;
      if (zone === 'paw' && !before) { p.leg = hit.leg; lift = 1; }
      if (scratch || circle) {
        spin += dt * (kitten ? 21 : 16);
        if (p.comfort > .15) response(circle ? 'circle' : 'scratch');
        if (!reduced && !snd.muted && navigator.vibrate && time > buzz && !document.hidden) {
          buzz = time + .89;
          try { navigator.vibrate([8,53,5]); } catch { /* optional */ }
        }
      } else if (tease > .74) response('ruffle');
      else if (trace > .85 && back && moving) response('back');
      else if (hold > .52) response('hold');
      else if (contact > .32 && moving && (head || cheek || chin)) response(zone);
    } else {
      // Sliding onto a nose or paw from outside is not a tap, even
      // if only the very last sample landed on the cat.
      canTap = false;
      hold = 0;
    }

    const petting = near && contact>.105;
    const warmth = petting ? (moving ? .41 : .19) + (favourite ? .2 : 0) + (scratch || circle ? .18 : 0) : -.115;
    p.comfort = clamp(p.comfort+dt*warmth,0,1);
    fade = Math.max(0,fade-dt);
    released = Math.max(0,released-dt*.79);
    reflex = Math.max(0,reflex-dt);
    tease = Math.max(0,tease-dt*1.1);
    impulse = Math.max(0,impulse-dt*1.48);
    lift = Math.max(0,lift-dt*1.18);
    const pulse = (t) => Math.sin(t*Math.PI);
    const nuzzle = hold ? pulse(Math.min(1,(hold%2.85)/1.13))**2 : pulse(released);
    p.nudge = damp(p.nudge,nuzzle,10,dt);
    p.boop = pulse(impulse);
    p.paw = pulse(lift);
    p.ruffle = damp(p.ruffle,Math.max(tease,reflex*2),14,dt);
    p.pressure = damp(p.pressure,near ? .88 + .12*nuzzle : nuzzle*.82,near?11:6,dt);
    p.back = damp(p.back,back?1:0,10,dt);
    p.chin = damp(p.chin,chin?1:0,9,dt);
    p.cheek = damp(p.cheek,cheek?1:0,10,dt);
    p.scratch = damp(p.scratch,zone==='ear' ? (scratch||circle ? 1 : .67) : 0,13,dt);
    p.brush = damp(p.brush,moving ? Math.min(1,stroke.speed*.4) : 0,10,dt);
    p.roll = damp(p.roll,circle ? 1 : scratch ? .8 : 0,12,dt);
    const loud = p.purring;
    p.purring = fade>0 && p.comfort>(loud ? .055 : kitten ? .22 : .15);
    if (!loud && p.purring) response('purr');
    // Ears lead a scratch. The chin tips up, the cheek rolls into the
    // hand, then the eyes follow with a slower, asymmetrical blink.
    const w = p.pressure, side = p.side, beat = Math.sin(spin)*p.roll;
    const wait = Math.sin(time*1.5);
    const sleepy = p.purring && p.comfort>.55;
    const rub = p.roll * Math.cos(spin*(circle ? .36 : 1));
    const rate = kitten ? 12 : 9;
    a.lean = w*(glideX*.32 + (circle ? .28*rub : .11*beat));
    // Follow a long stroke, knead into a circular one, shiver to the
    // faster rhythm of a scratch. The eyes settle before the nose.
    const follow = moving && motion === 'stroke';
    glideX = damp(glideX,follow ? stroke.dx : 0,10,dt);
    glideY = damp(glideY,follow ? stroke.dy : 0,10,dt);
    const turn = side*w*(.16 + .095*p.cheek + .06*p.nudge) + .11*glideX + .047*beat;
    gaze.turn = damp(gaze.turn,turn + .057*wait*(1-w),rate,dt);
    gaze.pitch = damp(gaze.pitch,w*(-.085-.36*p.chin-.11*p.nudge+.16*p.back)+.09*p.boop+.058*rub+.12*glideY,rate,dt);
    gaze.roll = damp(gaze.roll,-side*w*(.15+.112*p.scratch+.085*p.cheek)+.07*beat+.048*wait,rate,dt);
    gaze.lift = damp(gaze.lift,w*(.066 + .085*p.nudge+.049*p.chin)+.02*beat,10,dt);
    gaze.ear = damp(gaze.ear,side*w+.29*beat,18,dt);
    gaze.nose = p.boop*(.6+.4*Math.cos(31*time));
    gaze.eyes = damp(gaze.eyes,zone ? .22*side + .09*glideX : .07*a._lookYaw+.05*wait,16,dt);
    gaze.focus = damp(gaze.focus,p.ruffle+.48*p.boop,11,dt);
    gaze.tail = w*(.48+.42*p.brush)*Math.sin(time*(kitten?6:4));
    const close = w*(.34+.35*p.comfort+.4*p.nudge+.41*p.chin+.44*p.roll+.36*p.scratch);
    gaze.blink = damp(gaze.blink,clamp(close+.24*sleepy-.4*p.ruffle,0,1),6,dt);
    a.knead = ease(.57,.89,p.comfort)*(p.purring ? 1 : 0);
    if (a.lie>.8 && p.comfort>.51 && !zone) gaze.blink = damp(gaze.blink,1,10,dt);
    a.kneadRate = kitten ? 2.4 : 1.7;
    a.whiskerFold = .57*p.cheek*w;
    a.cross = p.boop*.68;
    a.express(p.purring ? 'fond' : 'neutral');
    for (const mesh of [cat.rig.body,cat.rig.headMesh]) {
      const { centre, brush } = mesh.material.userData.touch;
      if (zone) {
        const r = Math.max(hit.radius*.61, 36);
        centre.value.set(2*x/innerWidth-1,1-2*y/innerHeight,innerWidth/(2*r),innerHeight/(2*r));
      }
      const b = brush.value;
      const strength = zone ? .34 + .65*p.brush : 0;
      b.set(damp(b.x,stroke.dx || 0,14,dt),damp(b.y,-stroke.dy || 0,14,dt),damp(b.z,strength,14,dt));
    }
    const comb = cat.rig.body.material.userData.comb.value;
    comb.set((p.curl*1.5-.14)*cat.rig.dims.bodyL,p.back*w*(.45+.55*p.brush));
  };
  return p;
}

