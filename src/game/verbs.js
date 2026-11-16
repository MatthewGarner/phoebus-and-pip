import { active } from '../chapters/active.js';
import { state } from './state.js';
import { snd } from './sound.js';
import * as THREE from 'three';
import { headSpheres } from './frame.js';

const _hv = new THREE.Vector3();
let _sabProbe = null;
/** the phone's bottom safe-area inset in px (the home bar), 0 where there is none */
function safeBottom() {
  if (!_sabProbe) {
    _sabProbe = document.createElement('div');
    _sabProbe.style.cssText = 'position:fixed;left:0;bottom:0;width:0;height:0;visibility:hidden;padding-bottom:env(safe-area-inset-bottom)';
    document.body.appendChild(_sabProbe);
  }
  return parseFloat(getComputedStyle(_sabProbe).paddingBottom) || 0;
}

const ICONS = {
  look: '<svg viewBox="0 0 24 24"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3.2"/></svg>',
  sit: '<svg viewBox="0 0 24 24"><path d="M4 20h16"/><path d="M6.5 20c-.5-5 1.5-8.5 5.5-8.5S17.5 15 17.5 20"/><circle cx="12" cy="7.5" r="3"/><path d="M9.5 5l.4-2.4 1.9 1.6M14.5 5l-.4-2.4-1.9 1.6"/></svg>',
  knock: '<svg viewBox="0 0 24 24"><path d="M5 14.5V9.5a2 2 0 0 1 4 0v-1a2 2 0 0 1 4 0v1a2 2 0 0 1 4 0v5.5a6 6 0 0 1-6 6h-.5A5.5 5.5 0 0 1 5 14.5z"/><path d="M2 5.5l2.2 1.6M2.3 10l2.6.2"/></svg>',
  meow: '<svg viewBox="0 0 24 24"><path d="M4 5.5h16v10H12l-4.5 4v-4H4z"/><path d="M8 12.5V9.5l2 2 2-2v3M15 9.5v3"/></svg>',
};
ICONS.bath = '<svg viewBox="0 0 24 24"><path d="M12 3.5c3 3.5 5 6 5 9a5 5 0 0 1-10 0c0-3 2-5.5 5-9z"/><path d="M9.5 13.5a2.6 2.6 0 0 0 2.4 2.4"/></svg>';
ICONS.kick = '<svg viewBox="0 0 24 24"><path d="M5 18l5-3 3 2 6-5"/><circle cx="6" cy="8" r="2.4"/><path d="M10 6.5l3 1M11 9l3 .6"/></svg>';
ICONS.song = '<svg viewBox="0 0 24 24"><path d="M9 17V6l9-2v11"/><circle cx="7" cy="17" r="2.4"/><circle cx="16" cy="15" r="2.4"/></svg>';
// Blink: two sleepy closed eyes (soft downward arcs, a lash or two)
ICONS.blink = '<svg viewBox="0 0 24 24"><path d="M3.5 11.5c1.6 2.6 5.4 2.6 7 0"/><path d="M13.5 11.5c1.6 2.6 5.4 2.6 7 0"/><path d="M5 14.2l-.9 1.3M9 14.2l.9 1.3M15 14.2l-.9 1.3M19 14.2l.9 1.3"/></svg>';
ICONS.weave = '<svg viewBox="0 0 24 24"><path d="M3 15c3-8 5 8 9 0s6 8 9 0"/></svg>';
/** every verb the ring can hold (Spring uses the first four; Arts join as they are taught) */
const VERB_DEFS = { look: 'Look', sit: 'Sit', knock: 'Knock', meow: 'Meow', bath: 'Bath', kick: 'Kick', song: 'Song', weave: 'Weave', blink: 'Blink' };

/**
 * The verb ring (Look, Sit, Knock, Meow) at a tapped thing, plus the taps on Phoebus himself.
 */
export function createVerbs(game, parent) {
  const g = game;
  const root = document.createElement('div');
  root.className = 'verbring';
  const dot = document.createElement('div');
  dot.className = 'vr-hint';
  root.appendChild(dot);
  const btnMap = {};
  const btnFor = (v) => {
    if (btnMap[v]) return btnMap[v];
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'verb';
    b.dataset.verb = v;
    b.innerHTML = `<i></i>${ICONS[v]}<span>${VERB_DEFS[v]}</span>`;
    b.setAttribute('aria-label', VERB_DEFS[v]);
    b.addEventListener('pointerdown', (e) => e.stopPropagation());
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      api.choose(v);
    });
    root.appendChild(b);
    return (btnMap[v] = b);
  };
  parent.appendChild(root);
  const api = { root, target: null, isOpen: false, selfIdx: 0 };

  // 1/2/3/4 on a keyboard
  window.addEventListener('keydown', (e) => {
    if (!api.isOpen) return;
    const i = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8'].indexOf(e.code);
    const vl = g.verbList(api.target);
    if (i >= 0 && vl[i]) api.choose(vl[i]);
    else if (e.code === 'Escape') api.closeRing();
  });

  const R = 100;
  const HALF = 33; // half a button, plus a margin of paw

  /** both cats' heads as screen rectangles (px), from their covering spheres */
  const headRects = () => {
    const out = [];
    const cam = g.camera;
    if (!cam) return out;
    cam.updateMatrixWorld();
    const W = window.innerWidth;
    const H = window.innerHeight;
    const tanV = Math.tan((cam.fov * Math.PI) / 360);
    for (const c of [g.phoebus, g.pip]) {
      if (!c || !c.root.visible) continue;
      let x0 = 1e9;
      let x1 = -1e9;
      let y0 = 1e9;
      let y1 = -1e9;
      for (const s of headSpheres(c)) {
        _hv.set(s.x, s.y, s.z).applyMatrix4(cam.matrixWorldInverse);
        const Z = -_hv.z;
        if (Z < 0.05) continue;
        const kx = W / 2 / (Z * tanV * cam.aspect);
        const ky = H / 2 / (Z * tanV);
        const cx = W / 2 + _hv.x * kx;
        const cy = H / 2 - _hv.y * ky;
        x0 = Math.min(x0, cx - s.r * kx);
        x1 = Math.max(x1, cx + s.r * kx);
        y0 = Math.min(y0, cy - s.r * ky);
        y1 = Math.max(y1, cy + s.r * ky);
      }
      if (x1 > x0) out.push({ x0, x1, y0, y1 });
    }
    return out;
  };

  /** open at the finger (px, py) on a hotspot: an arc above the finger, flipped below near the top, shifted in from the sides */
  api.openRing = (h, px, py) => {
    const W = window.innerWidth;
    const H = window.innerHeight;
    api.target = { x: h.x, y: h.y, z: h.z, r: h.r, id: h.id, label: h.label, def: h.def, key: h.key };
    const list = g.verbList(api.target);
    const N = list.length;
    // one thing to do with it: no ring, he just does it
    if (N === 1) {
      api.choose(list[0], api.target);
      return api;
    }
    for (const v of Object.keys(btnMap)) btnMap[v].style.display = list.includes(v) ? '' : 'none';
    const btns = list.map(btnFor);
    // two to five paws on one arc round the finger (fewer paws sit a little closer and further apart, so a pair does not look
    // like a broken five); six or more: four on the arc and the rest on a second, wider arc above them
    const bearingsFor = (n, step) => Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * step);
    const ARC = { 2: [90, 0.32], 3: [94, 0.28], 4: [100, 0.24], 5: [108, 0.215] };
    const rows = N <= 5 ? [[N, (ARC[N] || ARC[4])[0], (ARC[N] || ARC[4])[1] * Math.PI]] : [[4, R, 0.24 * Math.PI], [N - 4, R + 78, 0.2 * Math.PI]];
    const bearings = [];
    const radii = [];
    for (const [n, rad, step] of rows) for (const a of bearingsFor(n, step)) {
      bearings.push(a);
      radii.push(rad);
    }
    // (inside the safe area: below the title chip, above the home bar)
    const insetB = safeBottom();
    const minTop = 104;
    const maxBottom = H - 36 - insetB;
    const reach = N > 5 ? R + 78 : rows[0][1];
    let dir0 = -1; // up
    const upTop = py - reach - HALF - 4;
    if (upTop < minTop) dir0 = 1;
    if (dir0 === 1 && py + reach + HALF + 4 > maxBottom) dir0 = -1;
    const place = (dir) => {
      const pos = bearings.map((a, i) => ({ x: Math.sin(a) * radii[i], y: dir * Math.cos(a) * radii[i] * 0.92 - dir * 10 }));
      // keep the whole arc on screen by sliding it sideways (the finger is then outside the arc, never under a button)
      let shift = 0;
      const left = px + Math.min(...pos.map((p) => p.x)) - HALF;
      const right = px + Math.max(...pos.map((p) => p.x)) + HALF;
      if (left < 6) shift = 6 - left;
      else if (right > W - 6) shift = W - 6 - right;
      let cy = 0;
      const top = py + Math.min(...pos.map((p) => p.y)) - HALF - 6;
      const bot = py + Math.max(...pos.map((p) => p.y)) + HALF;
      if (top < minTop) cy = minTop - top;
      else if (bot > maxBottom) cy = maxBottom - bot;
      // never under the finger: every button keeps its distance from the touch point (and stays on screen)
      const out = pos.map((p) => ({ x: px + p.x + shift, y: py + p.y + cy }));
      const KEEP = 70;
      for (const o of out) {
        for (let it = 0; it < 3; it++) {
          let dx = o.x - px;
          let dy = o.y - py;
          const d = Math.hypot(dx, dy);
          if (d < KEEP) {
            if (d < 1) {
              dx = 0;
              dy = dir;
            } else {
              dx /= d;
              dy /= d;
            }
            o.x = px + dx * KEEP;
            o.y = py + dy * KEEP;
          }
          o.x = Math.max(HALF + 2, Math.min(W - HALF - 2, o.x));
          o.y = Math.max(minTop + HALF * 0.4, Math.min(maxBottom - HALF * 0.4, o.y));
        }
      }
      // buttons never overlap each other either (squeezed against an edge they fan out along it)
      for (let it = 0; it < 8; it++) {
        for (let i = 0; i < out.length; i++) {
          for (let j = i + 1; j < out.length; j++) {
            let dx = out[j].x - out[i].x;
            let dy = out[j].y - out[i].y;
            const d = Math.hypot(dx, dy) || 0.01;
            if (d < 70) {
              const k = (70 - d) / 2;
              dx /= d;
              dy /= d;
              out[i].x -= dx * k;
              out[i].y -= dy * k;
              out[j].x += dx * k;
              out[j].y += dy * k;
            }
          }
        }
        for (const o of out) {
          let dx = o.x - px;
          let dy = o.y - py;
          const d = Math.hypot(dx, dy) || 0.01;
          if (d < KEEP) {
            o.x = px + (dx / d) * KEEP;
            o.y = py + (dy / d) * KEEP;
          }
          o.x = Math.max(HALF + 2, Math.min(W - HALF - 2, o.x));
          o.y = Math.max(minTop + HALF * 0.4, Math.min(maxBottom - HALF * 0.4, o.y));
        }
      }
      return out;
    };
    // the cats' heads on screen: the ring never covers a face (near an edge it may have to slide over one: then the other way round
    // is tried, and whichever covers less of them wins)
    const heads = headRects();
    const cover = (out) => {
      let a = 0;
      for (const o of out) for (const h of heads) {
        const ox = Math.max(0, Math.min(o.x + HALF, h.x1) - Math.max(o.x - HALF, h.x0));
        const oy = Math.max(0, Math.min(o.y + HALF, h.y1) - Math.max(o.y - HALF, h.y0));
        a += ox * oy;
      }
      return a;
    };
    let out = place(dir0);
    if (heads.length && cover(out) > 0) {
      const alt = place(-dir0);
      const fits = alt.every((o) => o.y > minTop && o.y < maxBottom);
      if (fits && cover(alt) < cover(out)) out = alt;
    }
    dot.style.transform = `translate(${px}px,${py}px)`;
    btns.forEach((b, i) => {
      b.style.transform = `translate(${out[i].x.toFixed(1)}px,${out[i].y.toFixed(1)}px)`;
    });
    root.classList.remove('open');
    void root.offsetWidth;
    // the paws pop as their sound is heard (held back by the output latency, at most a few frames)
    const cue = snd.sfx('ringOpen');
    api.popDelay = Math.min(0.08, cue ? cue.lead : 0);
    root.style.setProperty('--pop-delay', api.popDelay.toFixed(3) + 's');
    root.classList.add('open');
    // a newly learned Art glows the first time the ring opens
    for (const v of Object.keys(btnMap)) btnMap[v].classList.toggle('fresh', state.newArt === v);
    if (state.newArt) state.newArt = null;
    api.isOpen = true;
    return api;
  };

  api.closeRing = (quiet = false) => {
    if (!api.isOpen) return;
    api.isOpen = false;
    root.classList.remove('open');
    if (!quiet) snd.sfx('ringClose');
  };

  /** a verb was chosen: Phoebus walks to the thing's stand point, faces it, and the scene plays */
  api.choose = (verb, h = api.target) => {
    if (!h) return;
    api.closeRing(true); // (one sound for a choice: the pick, not a close as well)
    snd.sfx('verbPick');
    if (g.mode !== 'play') return;
    if (h.id === 'phoebus' && verb === 'meow') return api.tapSelf(null, null, true); // (the ring on himself: Meow is his own meows)
    if (h.id === 'phoebus') {
      // (the Bath on himself: no walk, he is already there)
      g.input.clear();
      g.stage.run(h, verb);
      return;
    }
    g.input.orderHotspot(h, false, verb);
  };

  // ---------- tapping Phoebus himself (no ring: he just talks) and his tail ----------
  api.tapSelf = (px = null, py = null, direct = false) => {
    if (g.mode !== 'play') return;
    const P = g.player;
    // (during the Bath lesson the tap on Phoebus opens a ring with the Bath on it: "Tap Phoebus and use the Bath")
    if (!direct && px !== null && P === g.phoebus && g.tender && g.tender.bathLessonOn && g.tender.bathLessonOn()) {
      g.input.clear();
      const e = g.hotspots._selfE;
      return api.openRing({ x: P.pos.x, y: 0.5, z: P.pos.z, r: 0.5, id: 'phoebus', label: 'Phoebus', def: e ? e.def : { id: 'phoebus', kind: 'self', standR: 0 } }, px, py);
    }
    if (P !== g.phoebus && active.play.things.pip && active.play.things.pip.self) {
      // (Autumn: the player is Pip. Her own taps cycle through her `self` lines: three small noises, practised, and then a wash)
      const set = active.play.things.pip.self;
      const i = api.selfIdx;
      api.selfIdx = (i + 1) % set.length;
      const line = set[i][0];
      g.input.clear();
      P.cancelTask();
      if (/washes/.test(line.text)) {
        // she sits down, washes one ear the way she was shown, and gets up again
        P.freeze(4.2);
        P.express('content');
        P.mode = 'sit';
        g.ui.bubbles.show(P, line.text, { kind: 'caption', dur: 3.8 });
        g.wait(0.6)
          .then(() => P.play('lickHead', { dur: 2.4 }))
          .then(() => {
            P.mode = 'stand';
            P.express('proud');
          });
        return;
      }
      const dur = 0.8 + i * 0.35;
      P.freeze(dur + 0.3);
      snd.sfx('pipMew', { pitch: 1 - i * 0.06 });
      P.play('meow', { variant: i === 0 ? 'tiny' : 'short', dur, silent: true });
      for (let k = 0; k <= Math.min(i, 1); k++) g.wait(0.2 + k * 0.45).then(() => g.stage.puffAt(P, 0.24 + 0.05 * i));
      g.ui.bubbles.show(P, line.text, { kind: i === 2 ? 'caption' : 'sound', who: 'pip', dur: 2.0 + i * 0.4 });
      return;
    }
    if (P !== g.phoebus) {
      // a kitten tapped: a little mew, no speech
      snd.sfx('pipMew');
      g.input.clear();
      P.play('meow', { variant: 'tiny', dur: 0.8, silent: true });
      g.stage.puffAt(P, 0.28);
      return;
    }
    const set = active.play.things.phoebus && active.play.things.phoebus.self;
    if (!set) {
      // (a chapter with nothing written for him, Autumn's opening: a short meow, no words)
      g.input.clear();
      P.freeze(1.1);
      P.play('meow', { variant: 'short', dur: 0.9 });
      g.wait(0.25).then(() => g.stage.puffAt(P, 0.32));
      return;
    }
    const i = api.selfIdx;
    api.selfIdx = (i + 1) % set.length;
    const line = set[i][0];
    g.input.clear();
    P.cancelTask();
    const dur = 0.9 + Math.min(i, 3) * 0.25 + (i === set.length - 1 ? 1.4 : 0);
    const variant = i === 0 ? 'tiny' : i === 1 ? 'short' : i === set.length - 1 ? 'song' : 'desperate';
    // Winter: a small meow to see his breath; another, to see it again (he watches it go); then he shakes his back feet as he walks
    if (active.id === 'winter') {
      if (i < 2) {
        P.freeze(2.4);
        snd.sfx(i === 0 ? 'meowShort' : 'meowQuestion');
        P.play('meow', { variant: i === 0 ? 'tiny' : 'short', dur: 0.9, silent: true });
        g.wait(1.0).then(() => {
          P.look(i === 0 ? 0.35 : -0.3, 0.3);
          P.express('curious');
        });
        g.wait(2.2).then(() => {
          P.look(0, 0);
          P.express('proud');
        });
      } else {
        P.freeze(3.4);
        P.express('worried');
        const a = P.anim;
        const fwd = { x: Math.sin(P.heading), z: Math.cos(P.heading) };
        const to = g.navs.phoebus.nearestReachable(P.pos.x + fwd.x * 1.4, P.pos.z + fwd.z * 1.4, { x: 0, z: 0 });
        P.frozen = 0;
        P.goTo(to.x, to.z, { speed: 0.8, tol: 0.1 });
        for (const [t, leg] of [[0.2, 2], [1.1, 3], [2.0, 2]]) {
          g.wait(t).then(() => {
            a.footLeg = leg;
            a.footAng = 0.4;
            a.footScale = 0.9;
            a.footDip = 1;
            a.footShake = 1;
          });
          g.wait(t + 0.6).then(() => {
            a.footShake = 0;
            a.footDip = 0;
          });
        }
        g.wait(2.9).then(() => P.express('proud'));
      }
      g.ui.bubbles.show(P, line.text, { kind: 'caption', dur: i < 2 ? 2.8 : 3.2 });
      return;
    }
    // Summer: the last two are not meows. He flops onto his side in the shade as if he has been shot; then he washes one leg, to show it was a decision
    if (active.id === 'summer' && i >= 3) {
      const flop = i === 3;
      P.freeze(flop ? 3.6 : 3.8);
      g.ui.bubbles.show(P, line.text, { kind: 'caption', dur: 3.4 });
      if (flop) {
        P.express('stunned');
        snd.sfx('thud', { volume: 0.4, pitch: 0.8 });
        P.mode = 'flop';
        g.wait(3.3).then(() => {
          P.mode = 'stand';
          P.express('proud');
        });
      } else {
        P.express('content');
        P.play('groom', { dur: 3.2, leg: 1 }).then(() => P.express('proud'));
      }
      return;
    }
    P.freeze(variant === 'song' ? 2.4 : dur + 0.2);
    snd.sfx(['meowShort', 'meowQuestion', 'meowLong', 'meowLong', 'dinnerSong'][Math.min(i, 4)]);
    P.play('meow', { variant: variant === 'short' ? 'long' : variant, dur: variant === 'song' ? 2.3 : dur, silent: true });
    const n = variant === 'song' ? 3 : i >= 3 ? 2 : 1;
    for (let k = 0; k < n; k++) {
      g.wait(0.22 + k * 0.5).then(() => g.stage.puffAt(P, 0.3 + 0.1 * i));
    }
    g.ui.bubbles.show(P, line.text, { kind: 'sound', who: 'phoebus', dur: variant === 'song' ? 3.6 : i >= 2 ? 3.0 : 1.7 });
  };

  api.tapTail = () => {
    if (g.mode !== 'play') return;
    const P = g.player;
    if (P !== g.phoebus && active.play.things.pip && active.play.things.pip.tail) {
      // (Autumn: she looks round at her own tail, all the way, holds it, and decides there isn't time)
      const line = active.play.things.pip.tail[0][0];
      g.input.clear();
      P.cancelTask();
      P.freeze(4.4);
      P.express('curious');
      P.look(1.25, -0.15);
      P.anim.tailFlick = 1;
      g.ui.bubbles.show(P, line.text, { kind: 'caption', dur: 4.0 });
      g.wait(1.9).then(() => {
        P.look(0, 0);
        P.express('neutral');
      });
      g.wait(2.6).then(() => P.anim.slowBlink());
      return;
    }
    if (P !== g.phoebus || !active.play.things.phoebus) return;
    const lines = active.play.things.phoebus.tail[0];
    g.input.clear();
    P.cancelTask();
    P.freeze(4.7);
    P.express('curious');
    snd.sfx('whoosh');
    P.play('tailChase').then(() => P.express('proud'));
    g.ui.bubbles.show(P, lines[0].text, { kind: 'caption', dur: 3.6 });
    if (lines[1]) {
      g.wait(3.9).then(() => {
        if (g.mode === 'play') g.ui.bubbles.show(P, lines[1].text, { kind: 'thought', dur: 1.8 });
      });
    }
    // Summer: Pip goes for the tail as well; for a moment he has two enemies
    if (active.id === 'summer' && g.pipAI.enabled && g.pip.visibleScale > 0.5) {
      const pp = g.pip;
      g.pipAI.enabled = false;
      pp.cancelTask();
      (async () => {
        await pp.goTo(P.pos.x + 0.75, P.pos.z + 0.45, { speed: 3.6, tol: 0.25 });
        pp.faceToward(P.pos.x, P.pos.z);
        pp.express('happy');
        await g.wait(0.4);
        for (let k = 0; k < 3; k++) {
          pp.play('pounce', { dur: 0.8 });
          await g.wait(1.0);
        }
        await g.wait(0.6);
        pp.express('content');
        g.pipAI.enabled = true;
      })().catch(() => (g.pipAI.enabled = true));
    }
  };

  api.reset = () => {
    api.closeRing();
    api.selfIdx = 0;
  };
  return api;
}
