import * as THREE from 'three';

/** a small filled or outlined paw print (the warmth marks) */
export function pawSvg(filled) {
  return (
    `<svg class="paw ${filled ? 'on' : 'off'}" viewBox="0 0 24 24" aria-hidden="true">` +
    '<ellipse cx="12" cy="16.2" rx="5.2" ry="4.4"/><ellipse cx="5.2" cy="10.6" rx="2.1" ry="2.8"/><ellipse cx="9.4" cy="6.2" rx="2.1" ry="2.9"/>' +
    '<ellipse cx="14.6" cy="6.2" rx="2.1" ry="2.9"/><ellipse cx="18.8" cy="10.6" rx="2.1" ry="2.8"/></svg>'
  );
}
export const warmthMarks = (n, total = 5) => Array.from({ length: total }, (_, i) => pawSvg(i < n)).join('');

/** Small toasts under the hint pill: one at a time, queued, never in the way of play. */
export class Toasts {
  constructor(parent) {
    this.el = document.createElement('div');
    this.el.className = 'toast';
    parent.appendChild(this.el);
    this.queue = [];
    this.cur = null;
    this.t = 0;
  }
  /** queue a toast; `sound` ({ sfx, stinger }) plays the moment it appears, not when it was queued */
  push(html, kind = 'register', sound = null) {
    this.queue.push({ html, kind, sound });
  }
  clear() {
    this.queue.length = 0;
    this.cur = null;
    this.showIn = 0;
    this.el.classList.remove('show');
  }
  get busy() {
    return !!this.cur || this.queue.length > 0;
  }
  update(dt) {
    if (this.cur && this.showIn > 0) {
      // (held back by the sound's output latency, so the toast and its chime arrive together)
      this.showIn -= dt;
      if (this.showIn <= 0) this.el.classList.add('show');
      return;
    }
    if (this.cur) {
      this.t -= dt;
      if (this.t <= 0) {
        this.cur = null;
        this.el.classList.remove('show');
        this.gap = 0.35;
      }
      return;
    }
    if (this.gap > 0) {
      this.gap -= dt;
      return;
    }
    if (this.queue.length) {
      this.cur = this.queue.shift();
      this.t = 2.7;
      this.el.className = 'toast ' + this.cur.kind;
      this.el.innerHTML = this.cur.html;
      void this.el.offsetWidth;
      const lead = this.cur.sound && this.onSound ? this.onSound(this.cur.sound) || 0 : 0;
      this.showIn = Math.min(0.15, lead);
      if (!(this.showIn > 0)) this.el.classList.add('show');
    }
  }
}

/**
 * World-space bubbles above heads: speech (a tail), thought (a cloud), sound (a loud word) and caption (small italic).
 * One line at a time per call; they are clamped away from the top HUD, the toast and the dialogue sheet.
 */
export class Bubbles {
  constructor(parent, game) {
    this.game = game;
    this.root = document.createElement('div');
    this.root.className = 'bubbles';
    parent.appendChild(this.root);
    this.items = [];
    this.pool = [];
    this.v = new THREE.Vector3();
  }

  /**
   * anchor: a cat actor, or {x,y,z} (a point, or an object with getWorld(out)).
   * Resolves when the bubble has gone. opts: { kind, who, dur }
   */
  show(anchor, text, { kind = 'speech', who = '', dur = 0 } = {}) {
    const el = this.pool.pop() || document.createElement('div');
    el.className = `bubble ${kind} ${who}`;
    el.innerHTML = '';
    const m = /^(.*?)(\s*\(.*\))$/.exec(text);
    if (kind === 'sound' && m) {
      const a = document.createElement('div');
      a.className = 'snd';
      a.textContent = m[1];
      const b = document.createElement('div');
      b.className = 'sub';
      b.textContent = m[2].trim();
      el.append(a, b);
    } else {
      const a = document.createElement('div');
      a.className = 'txt';
      a.textContent = text;
      el.appendChild(a);
    }
    el.style.opacity = '0';
    this.root.appendChild(el);
    const readable = Math.max(1.7, 0.9 + text.length / 15);
    return new Promise((res) => {
      const it = { el, anchor, kind, t: 0, dur: dur || readable, res, w: 0, h: 0, x: -999, y: -999, dead: false };
      this.items.push(it);
    });
  }

  /** end every bubble now (a cat walked off) */
  clear() {
    for (const it of this.items) it.dead = true;
  }

  _anchorPoint(a, out) {
    if (a.rig) {
      // a cat: just above its head
      a.rig.head.getWorldPosition(out);
      out.y += a.dims.headR * 1.5 + 0.12;
      return out;
    }
    if (a.getWorld) return a.getWorld(out);
    return out.set(a.x, a.y, a.z);
  }

  update(dt) {
    if (!this.items.length) return;
    const g = this.game;
    const W = window.innerWidth;
    const H = window.innerHeight;
    const sheet = g.ui && g.ui.dialogue && g.ui.dialogue.visible;
    const minY = Math.min(158, H * .24);
    const maxY = H - Math.min(sheet ? 230 : 120, H * (sheet ? .38 : .22));
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.t += dt;
      const fadeIn = Math.min(1, it.t / 0.14);
      const fadeOut = it.dead ? Math.max(0, 1 - (it.t - (it.deadAt ?? (it.deadAt = it.t))) / 0.2) : Math.min(1, (it.dur - it.t) / 0.25);
      const o = Math.max(0, Math.min(fadeIn, fadeOut));
      if (it.t >= it.dur || (it.dead && o <= 0)) {
        it.el.remove();
        this.pool.push(it.el);
        this.items.splice(i, 1);
        it.res();
        continue;
      }
      if (!it.w) {
        it.w = it.el.offsetWidth;
        it.h = it.el.offsetHeight;
      }
      this._anchorPoint(it.anchor, this.v);
      // Leave the meow room to travel between the mouth and the
      // sound caption, even in an overhead shot or a close-up.
      this.v.applyMatrix4(g.camera.matrixWorldInverse);
      const space = it.kind === 'sound' && it.anchor.rig ?
        Math.min(.18 * H, Math.max(28, .39 * H * g.camera.projectionMatrix.elements[5] / -this.v.z)) : 0;
      this.v.applyMatrix4(g.camera.projectionMatrix);
      let x = (this.v.x * 0.5 + 0.5) * W;
      let y = (-this.v.y * 0.5 + 0.5) * H;
      if (this.v.z > 1) {
        x = W - x;
        y = H - y;
      }
      const half = it.w / 2;
      x = Math.max(10 + half, Math.min(W - 10 - half, x));
      let top = y - it.h - 12 - space;
      top = Math.max(minY, Math.min(maxY - it.h, top));
      // do not sit on top of another bubble
      for (const o2 of this.items) {
        if (o2 === it || o2.w === 0) continue;
        if (Math.abs(x - o2.x) < (half + o2.w / 2) * 0.96 && top < o2.top + o2.h + 4 && top + it.h + 4 > o2.top) top = o2.top - it.h - 6;
      }
      if (top < minY - 4) top = minY - 4;
      it.x = x;
      it.top = top;
      // the tail points back at the head (clamped sideways when the bubble was pushed)
      const tailX = Math.max(14, Math.min(it.w - 14, ((this.v.x * 0.5 + 0.5) * W - (x - half))));
      it.el.style.setProperty('--tail', tailX.toFixed(0) + 'px');
      it.el.style.transform = `translate(${(x - half).toFixed(1)}px,${top.toFixed(1)}px)`;
      it.el.style.opacity = o.toFixed(2);
    }
  }
}
