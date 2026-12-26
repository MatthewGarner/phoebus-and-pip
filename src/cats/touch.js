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
  project(camera,r.nose,0,-.281*h,r.dims.noseZ*h);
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
    shift:0, dip:0, aimY:0, hunting:false, tip:0, rubY:0, fan:0,
    sniff:0, lick:0, lickSide:1, interest:0,
  };
  let x, y, startZone, canTap, anchorSide, anchorX, anchorY, cat, cam;
  let time = 0, contact = 0, hold = 0, released = 0, buzz = 0, lastSound = -10;
  let lift = 0, impulse = 0, reflex = 0, fade = 0, tease = 0;
  let rubStart = -10, nextRub = 0, aside = 0, listenAt = kitten ? 1.8 : 3.2, glance = 0;
  let lickAt = -10, offered = 0, lastSide = kitten ? -1 : 1;
  let glanceY = 0, earTurn = 0;
  let feelX = 0, feelY = 0;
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
    offered = 0;
    nextRub = time + (kitten ? .23 : .36);
    rubStart = -10;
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
      offered = p.sniff = p.lick = 0;
      lickAt = -10;
      p.purring = false;
      return;
    }
    if (offered>.46 && p.zone==='nose' && stroke.distance<.47) {
      // Wait until the fingertip lifts so it doesn't hide the lick.
      lickAt = time + (kitten ? .065 : .14);
      p.lickSide = Math.abs(anchorSide)>.23 ? Math.sign(anchorSide) : lastSide;
      lastSide = -p.lickSide;
      fade=1.15;
      listenAt=time+2;
    } else if (canTap && stroke.tap(time)) {
      if (startZone === 'nose') {
        impulse = 1;
        cat.anim.blinkU = 0;
        cat.anim.blinkDur = .23;
        response('nose');
        voice();
      } else if (startZone === 'paw') {
        response('paw');
      } else if (startZone === 'tail' || startZone === 'ear') {
        flick();
        response('flick');
      } else {
        cat.anim.slowBlink();
        response('blink');
      }
    } else if (contact > .49 && p.zone) {
      if (['cheek','chin','ear','crown','bib'].includes(p.zone)) released = 1;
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
      if (near && zone!=='paw' && contact > .15) fade = .95;
      if (zone === 'paw' && !before) { p.leg = hit.leg; lift = 1; }
      if (scratch || circle) {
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

    const scent = zone==='nose' && stroke.distance<.47;
    offered = scent ? offered+dt : 0;
    if (p.hunting || zone) lickAt=-10;
    const tongueTime = (time-lickAt)/(kitten ? .405 : .505);
    p.lick = tongueTime>0 && tongueTime<1 ? tongueTime : 0;
    const lick = Math.sin(p.lick*Math.PI);
    const inhale = t=>ease(0,.08,t)*(1-ease(.084,.221,t));
    p.sniff = damp(p.sniff,(inhale(offered-.037)+inhale(offered-.286))*(reduced ? .48 : 1),26,dt);
    const petting = near && contact>.105 && zone!=='paw' && !scent;
    const warmth = petting ? (moving ? .41 : .19) + (favourite ? .2 : 0) + (scratch || circle ? .18 : 0) : -.115;
    p.comfort = clamp(p.comfort+dt*warmth,0,1);
    fade = Math.max(0,fade-dt);
    released = Math.max(0,released-dt*.79);
    reflex = Math.max(0,reflex-dt);
    tease = Math.max(0,tease-dt*1.1);
    impulse = Math.max(0,impulse-dt*1.48);
    lift = Math.max(0,lift-dt*1.18);
    // A stationary hand is a surface the cat can rub against. A cheek
    // passes across it once, rests, then offers another rub after a pause.
    if (zone || p.hunting) {
      listenAt = time + 2.2;
      aside = 0;
    } else if (time >= listenAt && !reduced) {
      if (aside) {
        aside = 0;
        listenAt = time + 2.4 + 4*Math.random();
      } else {
        aside = (Math.random()<.5 ? -1 : 1) * (kitten ? .36 : .24);
        listenAt = time + .47 + .71*Math.random();
      }
    }
    const facial = head || cheek || chin;
    if (facial && petting && time >= nextRub && (resting || scratch || circle)) {
      rubStart = time;
      nextRub = time + (kitten ? 1.68 : 2.11) + Math.random()*1.42;
    }
    const u = (time-rubStart)/(kitten ? .91 : 1.23);
    const bunt = facial ? ease(0,.29,u)*(1-ease(.47,1,u)) : 0;
    const slide = facial ? ease(.13,.61,u)*(1-ease(.62,1.07,u)) : 0;
    const ask = ease(.97,.68,released)*ease(0,.61,released);
    const nuzzle = Math.max(bunt,ask*.78)*(reduced ? .37 : 1);
    p.nudge = damp(p.nudge,nuzzle,13,dt);
    p.boop = ease(.99,.84,impulse)*ease(.17,.79,impulse);
    p.paw = ease(.98,.77,lift)*ease(.12,.6,lift);
    p.ruffle = damp(p.ruffle,Math.max(tease,reflex*2),14,dt);
    p.pressure = damp(p.pressure,petting ? .82 + .18*nuzzle : nuzzle*.79,petting?11:6,dt);
    p.back = damp(p.back,back?1:0,10,dt);
    p.chin = damp(p.chin,chin?1:0,9,dt);
    p.cheek = damp(p.cheek,cheek?1:0,10,dt);
    p.scratch = damp(p.scratch,zone==='ear' ? (scratch||circle ? 1 : .67) : 0,13,dt);
    p.brush = damp(p.brush,moving ? Math.min(1,stroke.speed*.4) : 0,10,dt);
    p.roll = damp(p.roll,circle ? 1 : scratch ? .8 : 0,12,dt);
    const loud = p.purring;
    p.purring = fade>0 && p.comfort>(loud ? .055 : kitten ? .22 : .15);
    if (!loud && p.purring) response('purr');

    // Follow the actual change of direction under the finger. The touched
    // ear travels first, then the cheek and, more slowly, the shoulders.
    const w = p.pressure, side = p.side;
    const small = reduced ? .3 : 1;
    const rate = kitten ? 12 : 9;
    const sleepy = p.purring && p.comfort>.55;
    const rubbing = moving && (scratch || circle);
    feelX = damp(feelX,rubbing ? stroke.dx*small : 0,22,dt);
    feelY = damp(feelY,rubbing ? stroke.dy*small : 0,22,dt);
    p.rubY = feelY;
    const follow = moving && motion === 'stroke';
    glideX = damp(glideX,follow ? stroke.dx : 0,9,dt);
    glideY = damp(glideY,follow ? stroke.dy : 0,9,dt);
    glance = damp(glance,aside,kitten ? 9 : 6,dt);
    // Move the cheek towards the hand and turn the nose past it. A fast
    // stroke the wrong way interrupts the rub and draws the head back.
    // A fingertip just outside the face gets an eye movement first,
    // then the nearer ear and a slower turn of the head.
    const watching = !zone && p.down && Math.abs(hit.top)<1.42;
    const want = watching ? hit.side*small : 0;
    p.interest = damp(p.interest,want,kitten ? 6.6 : 4.8,dt);
    earTurn = damp(earTurn,want,15,dt);
    glanceY = damp(glanceY,watching ? hit.top*small : 0,9,dt);
    const quiet = !zone && !p.hunting && !p.purring && !watching ? small : 0;
    const tilt = quiet*(kitten ? -.11 : .054)*(.56+.44*Math.sin(time*1.22));
    const turn = side*w*(.09 - .22*p.cheek - .31*slide + .11*p.scratch)
      + .36*p.interest + quiet*(.053*Math.sin(.89*time+.32) + (kitten ? .055 : -.064))
      + .105*glideX + .038*feelX + side*.22*p.ruffle;
    gaze.turn = damp(gaze.turn,turn + glance + .145*side*p.paw,rate,dt);
    gaze.pitch = damp(gaze.pitch,w*(-.08-.30*p.chin-.123*p.nudge+.125*p.back)+.13*p.boop+.038*feelY+.107*glideY+.29*p.paw
      +.22*glanceY-.085*p.sniff-.127*lick+quiet*(.044+.039*Math.sin(time*1.62)),rate,dt);
    gaze.roll = damp(gaze.roll,-side*w*(.113+.15*p.scratch+.125*p.cheek+.123*bunt)+.043*feelX-.17*glance+tilt-.112*p.interest+.065*lick*p.lickSide,rate,dt);
    gaze.lift = damp(gaze.lift,w*(.042 + .095*p.nudge+.058*p.chin)-.035*p.ruffle,10,dt);
    gaze.ear = damp(gaze.ear,side*w+.27*feelX+1.62*aside+.57*earTurn+.86*tilt,18,dt);
    gaze.nose = p.boop*(.69+.31*Math.cos(impulse*19))+.94*p.sniff;
    gaze.eyes = damp(gaze.eyes,zone ? .14*side+.07*glideX : .72*(aside-glance)+.25*want-.158*p.interest-.7*tilt,24,dt);
    gaze.focus = damp(gaze.focus,p.ruffle+.48*p.boop+Math.abs(aside),11,dt);
    if (!p.hunting) {
      p.fan = damp(p.fan,.28*p.nudge+.39*p.boop+.67*p.sniff+.3*Math.abs(p.interest),13,dt);
      p.aimY = damp(p.aimY,.25*p.paw+.34*glanceY+.25*p.sniff,16,dt);
      p.shift = damp(p.shift,side*(w*(.10+.09*p.nudge)-.115*p.paw)+.045*glideX,6,dt);
      p.dip = damp(p.dip,.17*p.paw+.095*p.back-.13*p.chin-.145*p.ruffle,8,dt);
      p.tip = damp(p.tip,.37*glance + .36*p.ruffle + .18*feelX,9,dt);
    }
    const close = w*(.29+.31*p.comfort+.63*p.nudge+.33*p.chin+.33*p.roll+.31*p.scratch);
    const restEyes = a.lie>.8 && p.comfort>.51 && !zone;
    const savor = ease(.01,.25,p.lick)*(1-ease(.76,1,p.lick));
    const lid = restEyes ? 1 : Math.max(ease(0,.83,close+.21*sleepy-.49*p.ruffle),savor);
    gaze.blink = damp(gaze.blink,lid,lid>gaze.blink ? 8 : 4,dt);
    a.knead = p.hunting ? 0 : ease(.57,.89,p.comfort)*(p.purring ? 1 : 0);
    a.kneadRate = kitten ? 1.29 : .9;
    a.whiskerFold = .57*p.cheek*w;
    a.cross = p.boop*.45+.28*p.sniff;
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
