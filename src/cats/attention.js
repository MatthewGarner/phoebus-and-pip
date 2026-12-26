import { angDiff, clamp, damp, smoothstep } from '../util/geo.js';
import { voiceTimeline } from '../audio/sfx.js';

const beat = (t, start, peak, release, end) => smoothstep(start, peak, t) * (1 - smoothstep(release, end, t));

// Secondary motion never calls look(), perform() or goTo(). Scripts own those,
// including the exact poses used to solve a nose touch or a lick.
export class Attention {
  constructor(kitten) {
    this.kitten = kitten;
    this.reset();
  }
  reset() {
    this.turn = this.pitch = this.roll = this.ear = this.eyes = this.lift = this.nose = 0;
    this.blink = this.tail = this.focus = this.jaw = this.clock = this.idle = this.waiting = 0;
    this.notes = null;
    this.lineAt = -100;
    this.question = this.saying = this.hearing = false;
    this.dest = null;
    this.landedAt = -100;
    this.travel = 0;
  }

  line(cat, line, cps, time) {
    this.saying = line.who === cat.navKey;
    this.hearing = !this.saying && (line.who === 'pip' || line.who === 'phoebus');
    this.lineAt = time;
    this.question = /\?\s*$/.test(line.text);
    this.notes = this.saying ? voiceTimeline(line.who, line.text, cps) : null;
    this.note = 0;
  }

  update(g, cat, other, dt) {
    const a = cat.anim,
      pip = this.kitten;
    const age = cat.rig.age;
    const still = cat.speed < 0.22;
    const together =
      other.root.visible && other.visibleScale > 0.65 && cat.area === other.area && cat.distTo(other.pos.x, other.pos.z) < 3.6;
    const title = g.state.beat === 'title' && g.chapterDef.id === 'spring';
    const free = g.mode === 'play' && !g.stage.busy && !g.tender.sleep;
    const dialogue = g.ui.dialogue;
    if (!dialogue.visible) this.notes = null;
    const speaking = a.speaking && this.notes;
    this.waiting = dialogue.visible && dialogue.state === 'choice' ? this.waiting + dt : 0;
    const t = g.time - this.lineAt;
    // Follow the same notes as the voice, including its pauses. The typewriter
    // runs on real time, even on a phone that just dropped several frames.
    let vowel = 0;
    if (speaking) {
      const elapsed = dialogue.shown / dialogue.cps;
      while (this.note < this.notes.length && this.notes[this.note].t + 0.12 < elapsed) this.note++;
      for (let i = this.note; i < this.notes.length; i++) {
        const n = this.notes[i],
          u = elapsed - n.t;
        if (u < -0.015) break;
        vowel = Math.max(vowel, beat(u, -0.018, 0.018, n.dur * 0.63, n.dur + 0.045) * (i % 3 === 0 ? 0.51 : 0.29));
      }
    }
    this.jaw = damp(this.jaw, vowel, 29, dt);
    this.clock = title ? this.clock + dt : 0;
    this.idle = free && still && !g.input.order ? this.idle + dt : 0;
    const available =
      cat.root.visible &&
      !a.action &&
      !a.face &&
      !a.noFlick &&
      !a.noBlink &&
      !a.eyesShut &&
      !a.oneEye &&
      !a.headLean &&
      !a.nod &&
      !cat.crossing &&
      !g.noSeparate &&
      (cat.mode === 'stand' || cat.mode === 'sit') &&
      a.exprName !== 'asleep' &&
      a.exprName !== 'sleepy';
    let turn = 0,
      pitch = 0,
      roll = 0,
      ear = 0,
      lift = 0,
      blink = 0,
      focus = 0,
      sniff = 0,
      tail = 0;
    const dx = other.pos.x - cat.pos.x,
      dz = other.pos.z - cat.pos.z;
    const side = Math.sign(angDiff(cat.heading, Math.atan2(dx, dz))) || 1;
    const follower = pip && cat !== g.player && g.pipAI.enabled && !g.pipAI.override &&
      !g.pipAI.chase && !(g.pipAI.hurry > 0) && g.pipAI.sub !== 'look' &&
      (g.pipAI.behavior === 'beside' || g.pipAI.behavior === 'pace' || g.pipAI.behavior === 'ahead');
    const order = free && (cat === g.player || follower) ? g.input.order : null;
    if (this.dest !== order) {
      // Only completed ground taps get a follow-through. A retap, a
      // scene starting or a scripted move must take effect immediately.
      this.landedAt = !order && this.dest?.state === 'turn' && !this.dest.hotspot ? g.time : -100;
      this.dest = order;
      this.tapAt = g.time;
    }
    const roaming = free && !cat.task && !g.tender.nose && !g.tender.lookBack &&
      !g.habits?.active && !g.gardenLife?.active && !g.moments.busy && !dialogue.visible;

    if (available && title) {
      // Pip checks the big cat first. His ear gives him away before he looks
      // back. She tries the same slow blink a beat later, then peers out.
      const u = this.clock % 11.7;
      const look = pip ? beat(u, 1.25, 1.64, 4.88, 5.56) : beat(u, 2.15, 2.98, 4.3, 5.27);
      const curious = pip ? beat(u, 6.6, 7.25, 8.4, 9) : beat(u, 7.38, 7.95, 8.7, 9.55);
      ear = pip ? beat(u, 0.98, 1.15, 1.82, 2.7) : -beat(u, 1.67, 1.9, 2.64, 3.46);
      turn = (pip ? 0.65 : -1.09) * look + (pip ? -0.28 : 0.41) * curious;
      pitch = (pip ? -0.24 : 0.46) * look + (pip ? 0.23 : -0.14) * curious;
      // His resting gaze meets the reader before dipping towards Pip.
      if (!pip) pitch += .101 * (1 - look);
      roll = (pip ? -0.24 : 0.085) * look + (pip ? 0.29 : -0.09) * curious;
      blink = pip ? beat(u, 4.22, 4.46, 4.64, 5.05) : beat(u, 3.28, 3.64, 3.86, 4.34);
      sniff = pip ? beat(u, 6.44, 6.86, 7.72, 8.3) : beat(u, 9.48, 9.75, 10.2, 10.85);
      lift = (pip ? 0.105 : 0.055) * (curious + look);
      focus = look + curious;
      tail = -beat(u, 1.84, 2.28, 2.45, 3.22) + 0.77 * beat(u, 5.45, 5.97, 6.11, 7.18);
    } else if (available && this.waiting > 0 && together && still) {
      // She checks the way ahead, then looks back at him for an answer.
      const u = this.waiting % 8.8;
      const peek = beat(u, 1.03, 1.53, 2.21, 2.83);
      const answer = beat(u, 2.75, 3.19, 4.13, 5.34);
      if (pip) {
        turn = -side * (0.5 * peek - 0.21 * answer);
        pitch = 0.19 * peek - 0.09 * answer;
        roll = -0.16 * side * answer;
        lift = 0.081 * answer;
        ear = side * (answer - peek);
        blink = beat(u, 4.81, 5.05, 5.22, 5.58);
      } else {
        pitch = 0.086 * answer;
        ear = side * beat(u, 1.78, 2.04, 2.35, 3.03);
        blink = beat(u, 3.7, 4.07, 4.26, 4.73);
        tail = -side * peek;
      }
      focus = 0.6 * (answer + peek);
    } else if (available && dialogue.visible && (this.hearing || this.saying)) {
      const reply = this.hearing;
      const delay = reply ? (pip ? 0.09 : 0.22) : 0;
      const u = t - delay;
      const asking = this.question && !reply;
      const accent = beat(u, 0, 0.22, 0.37, 1.12);
      const listen = beat(u, 0, 0.26, 0.65, 1.85);
      ear = side * beat(u, -0.08, 0.06, 0.17, 0.58) * (reply ? 0.95 : 0.42);
      roll = (asking ? -0.17 : reply ? 0.117 : 0.042) * accent * side;
      pitch = (asking ? -0.134 : reply ? 0.073 : 0.1) * accent - 0.063 * beat(u, 0.3, 0.49, 0.56, 0.95);
      lift = (asking ? 0.11 : 0.05) * listen;
      focus = 0.6 * listen;
      tail = side * 0.65 * accent;
      if (reply && together && still && !cat.lookTarget) {
        // Respect an authored eyeline. An unoccupied listener can turn farther.
        const angle = angDiff(cat.heading, Math.atan2(dx, dz));
        const limit = Math.abs(a.lookYaw) > 0.15 ? 0.13 : 0.48;
        if (Math.abs(angle) < 2) turn = listen * clamp(angle - a.lookYaw, -limit, limit);
      }
      if (reply && this.question && !pip) blink = beat(u, 0.67, 0.89, 1.01, 1.36);
    } else if (available && order && roaming && !cat.lookTarget) {
      const u = g.time - this.tapAt;
      const start = 1 - smoothstep(.15, .52, u);
      if (follower) {
        // In Spring the first place to check is his face. In Summer
        // Pip increasingly reads the turn and looks down the path.
        const check = together ? beat(u, 0, .09, .18, .42) * (1 - 1.65 * age) : 0;
        const ahead = beat(u, .23 - age * .42, .39, .53, .77);
        const direction = angDiff(cat.heading, Math.atan2(order.x - cat.pos.x, order.z - cat.pos.z));
        turn = clamp(angDiff(cat.heading, Math.atan2(dx, dz)), -.69, .69) * check + clamp(direction, -.44, .44) * ahead;
        ear = side * start;
        pitch = -.29 * check;
        lift = .12 * (check + ahead);
        focus = .67 * (start + ahead);
      } else {
        // Lead a corner with the eyes, then the muzzle. Follow the
        // clear path around scenery and turn to the object on approach.
        const path = cat.pathPts;
        let at = path?.[0] || order;
        if (path?.length > 1 && cat.distTo(at.x, at.z) < .23 + .18 * cat.speed) at = path[1];
        else if (order.face && cat.distTo(order.x, order.z) < .84) at = order.face;
        const diff = angDiff(cat.heading, Math.atan2(at.x - cat.pos.x, at.z - cat.pos.z));
        const weight = smoothstep(.11, .46, cat.distTo(at.x, at.z));
        turn = clamp(diff, -.72, .72) * weight;
        ear = clamp(diff * 2, -1, 1) * Math.max(weight, start);
        focus = Math.max(start, Math.abs(turn));
        lift = .14 * start;
        tail = -ear * start;
      }
    } else if (available && roaming) {
      // Her answer to his deliberate slow blink. A passing blink never
      // starts another exchange. The scripted performance still owns his face.
      if (pip && together && other.anim.face?.name === 'slowBlink' && still)
        blink = beat(other.anim.face.t, 1.09, 1.46, 1.62, 2.25);
      const u = this.idle % (pip ? 6.7 : 10.3);
      const peek = beat(u, 1.4, 1.9, 2.88, 3.52);
      if (pip && together) {
        const style = g.pipAI.behavior;
        if (style === 'ahead') {
          // Already looking past him for the next interesting thing.
          pitch = -0.13 * peek;
          lift = 0.143 * peek;
          if (!cat.lookTarget) turn = -side * 0.36 * peek;
        } else if (style === 'pace') {
          // Nose down to inspect the grass, then a cautious second look.
          sniff = peek;
          pitch = 0.33 * peek;
          roll = -0.16 * side * beat(u, 2.76, 3.04, 3.72, 4.29);
        } else {
          roll = -0.18 * side * peek;
          if (!cat.lookTarget) turn = side * 0.27 * peek;
          pitch = -0.1 * peek;
        }
      }
      sniff = Math.max(sniff, beat(u, 3.54, 3.85, 4.33, 4.75));
      ear = side * beat(u, 1.22, 1.39, 1.53, 2.15);
      tail = -side * beat(u, 1.78, 2.25, 2.43, 3.28);
      focus = 0.48 * peek;
      // A short dip to smell the landing spot. The kitten tries it
      // after seeing Phoebus do it. Autumn's Pip does it first, alone.
      if (still && !cat.lookTarget && (cat === g.player || (follower && together))) {
        const v = g.time - this.landedAt - (follower ? .47 - .57 * age : 0);
        const dip = beat(v, 0, .2, .37, .72);
        pitch += .32 * dip;
        sniff = Math.max(sniff, dip);
        focus += .56 * dip;
        ear += .65 * side * beat(v, .21, .38, .47, .8);
      }
    }
    // On a shared walk Pip checks his face, then looks ahead again.
    // The nearer ear leads the glance. Phoebus listens back for her
    // without twisting his neck round when she is well behind him.
    const walking = available && roaming && !cat.lookTarget && !a.daydream &&
      !cat.supportY && cat.speed>.65 && cat.mode==='stand';
    this.travel = walking ? this.travel+dt : 0;
    if (walking) {
      const hurry = smoothstep(2.8,4.4,cat.speed);
      // As an adult Pip takes the lead. Now Phoebus is the one
      // checking a companion's face, a beat before the ear answers.
      const leads = g.pipAI.behavior === 'lead' ? pip : !pip;
      const u = this.travel % (leads ? 5.3 : 3.7) - (leads ? .68 : .24);
      const angle = angDiff(cat.heading,Math.atan2(dx,dz));
      const nearby = together ? smoothstep(2.7,1.25,Math.hypot(dx,dz)) : 0;
      const glance = nearby*beat(u,.38,.65,.86,1.23)*(1-.72*hurry);
      const visible = 1-smoothstep(1.62,2.23,Math.abs(angle));
      const interest = glance*visible*(leads ? .38 : .97)*(1 - Math.abs(turn));
      turn += clamp(angle,-.78,.78)*interest;
      roll -= .094*side*interest;
      pitch += (pip ? -.26 * (1 - age) : .14 * (1 - other.rig.age))*interest - (pip ? .093 : .047);
      lift += .105*interest;
      ear += .72*side*nearby*beat(u,.19,.34,.57,.94);
      focus += .31+.32*interest;
    }
    const dream = a.daydream;
    if (dream) {
      turn = dream.turn - a._lookYaw * dream.weight;
      pitch = dream.pitch - a._lookPitch * dream.weight;
      roll = dream.roll;
      blink = dream.blink;
      tail = dream.tail;
      focus = dream.focus;
      ear = dream.ear;
      lift = dream.lift;
      sniff = 0;
    }
    const rate = pip ? 13 - 3 * age : 8;
    this.turn = damp(this.turn, turn, rate, dt);
    this.pitch = damp(this.pitch, pitch, rate, dt);
    this.roll = damp(this.roll, roll, rate, dt);
    this.ear = damp(this.ear, ear, 19, dt);
    this.eyes = damp(this.eyes, clamp((turn - this.turn) * 1.4 + 0.11 * ear, -0.28, 0.28), 28, dt);
    this.focus = damp(this.focus, focus, 10, dt);
    this.lift = damp(this.lift, lift, 12, dt);
    this.nose = sniff * (0.5 + 0.5 * Math.sin((this.idle + this.clock) * 19));
    this.tail = damp(this.tail, tail, 9, dt);
    this.blink = blink;
  }
}
