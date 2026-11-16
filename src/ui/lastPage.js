import { pawSvg } from './overlays.js';

const PI = Math.PI;
/** the two hands. His: a looping copperplate, pompous. Hers: small, careful, wobbly capitals-and-joins, each letter on its own. */
const HANDS = {
  phoebus: { font: "'Snell Roundhand', 'Savoye LET', 'Apple Chancery', 'Segoe Script', 'Lucida Handwriting', cursive", name: 34, note: 25, ink: '#2b1d14', cps: 9.5, jitter: 0 },
  pip: { font: "'Bradley Hand', 'Noteworthy', 'Segoe Print', 'Comic Sans MS', 'Chalkboard SE', cursive", name: 25, note: 18.5, ink: '#3b3352', cps: 6.2, jitter: 1 },
};

/**
 * THE REGISTER'S LAST PAGE (Winter, after the bed). The book opens by itself to its last page; two entries write themselves in, one
 * after the other, as handwriting (drawn on a canvas and uncovered as the pen moves along it, so a joined hand stays joined); the warmth
 * paws are pressed in one at a time; the second entry is in a different, smaller, wobblier hand. Then the book closes.
 *
 * Everything is driven by the game's clock (g.wait / g.waitFor), never by CSS transitions: it plays the same whether the frames are
 * real or stepped by a test.
 */
export function createLastPage(parent, game) {
  const el = document.createElement('div');
  el.className = 'lastpage';
  el.innerHTML =
    '<div class="lp-page"><div class="lp-scroll"><div class="lp-head"><h2></h2><div class="sub"></div><div class="rule"></div></div>' +
    '<ol class="lp-rows"></ol><div class="lp-foot">&#10086;</div></div></div>';
  parent.appendChild(el);
  el.addEventListener('pointerdown', (e) => e.stopPropagation());
  const page = el.querySelector('.lp-page');
  const rowsEl = el.querySelector('.lp-rows');
  const dpr = () => Math.min(2, window.devicePixelRatio || 1);

  /** draw `text` in a hand onto an offscreen canvas `width` css px wide (wrapped); returns { canvas, lines: [{ x0, x1, y }], h } */
  function inked(text, hand, size, width, seed = 1) {
    const H0 = HANDS[hand];
    const r = dpr();
    const c = document.createElement('canvas');
    const g2 = c.getContext('2d');
    const font = `${size}px ${H0.font}`;
    g2.font = font;
    // wrap by words
    const words = text.split(' ');
    const lines = [];
    let cur = '';
    // (her hand draws each letter on its own, a little bigger and a little apart: wrap by what it will take, not by the font's own width)
    const measure = (t) => (H0.jitter ? g2.measureText(t).width * 1.08 + t.length * 1.25 : g2.measureText(t).width);
    for (const w of words) {
      const t = cur ? cur + ' ' + w : w;
      if (measure(t) > width - 8 && cur) {
        lines.push(cur);
        cur = w;
      } else cur = t;
    }
    if (cur) lines.push(cur);
    const lh = size * (hand === 'pip' ? 1.45 : 1.3);
    const h = Math.ceil(lh * lines.length + size * 0.5);
    c.width = Math.ceil(width * r);
    c.height = Math.ceil(h * r);
    g2.scale(r, r);
    g2.font = font;
    g2.fillStyle = H0.ink;
    g2.textBaseline = 'alphabetic';
    let rs = seed * 9301 + 49297;
    const rnd = () => ((rs = (rs * 9301 + 49297) % 233280) / 233280);
    const out = [];
    lines.forEach((ln, i) => {
      const y = size * 1.0 + i * lh;
      if (!H0.jitter) {
        g2.fillText(ln, 4, y);
        out.push({ x0: 4, x1: 4 + g2.measureText(ln).width, y, top: y - size, bot: y + size * 0.4 });
        return;
      }
      // her hand: one letter at a time, each a little off its line, a little tipped, some a touch bigger, the line wandering
      let x = 4;
      const drift = (rnd() - 0.5) * 3;
      for (let k = 0; k < ln.length; k++) {
        const ch = ln[k];
        const s = size * (0.94 + rnd() * 0.14);
        g2.save();
        g2.font = `${s.toFixed(1)}px ${H0.font}`;
        const wch = g2.measureText(ch).width;
        g2.translate(x + wch / 2, y + Math.sin(k * 0.9 + seed) * 1.6 + drift * (k / Math.max(1, ln.length)) + (rnd() - 0.5) * 1.8);
        g2.rotate((rnd() - 0.5) * 0.16);
        g2.fillText(ch, -wch / 2, 0);
        g2.restore();
        x += wch + (ch === ' ' ? 1.5 : 0.6 + rnd() * 1.2);
      }
      out.push({ x0: 4, x1: x, y, top: y - size, bot: y + size * 0.45 });
    });
    return { canvas: c, lines: out, h, len: out.reduce((a, l) => a + (l.x1 - l.x0), 0) };
  }

  /** a visible canvas that uncovers `ink` up to `p` (0..1 of its length), with the nib at the front */
  function writer(ink, width) {
    const r = dpr();
    const c = document.createElement('canvas');
    c.width = ink.canvas.width;
    c.height = ink.canvas.height;
    c.style.width = width + 'px';
    c.style.height = ink.h + 'px';
    const g2 = c.getContext('2d');
    let shown = -1;
    return {
      el: c,
      set(p) {
        if (Math.abs(p - shown) < 0.0005) return;
        shown = p;
        g2.clearRect(0, 0, c.width, c.height);
        let left = p * ink.len;
        for (const L of ink.lines) {
          const w = L.x1 - L.x0;
          const u = Math.max(0, Math.min(w, left));
          left -= w;
          if (u <= 0) break;
          // (the band of this line, from its left edge up to the pen)
          const sx = 0;
          const sy = Math.max(0, L.top - 4) * r;
          const sw = (L.x0 + u + 2) * r;
          const sh = (L.bot - L.top + 10) * r;
          g2.drawImage(ink.canvas, sx, sy, sw, sh, sx, sy, sw, sh);
          // the last few px still wet: a little darker, and a soft nib glint while the pen is on this line
          if (u < w && p < 1) {
            g2.fillStyle = 'rgba(40,24,14,0.18)';
            g2.beginPath();
            g2.arc((L.x0 + u + 1) * r, (L.y - 4) * r, 2.2 * r, 0, PI * 2);
            g2.fill();
          }
        }
      },
    };
  }

  const api = {
    el,
    isOpen: false,
    /**
     * Build the page: `head` { title, sub }, `first` the number of the first new row, `entries` [{ name, warmth, note, hand, label }].
     * Returns per-row handles the script writes with.
     */
    build({ title, sub }, first, entries) {
      el.querySelector('h2').textContent = title;
      el.querySelector('.sub').textContent = sub;
      rowsEl.innerHTML = '';
      const W = Math.min(window.innerWidth || 390, 560) - 112; // (the page's padding and the number column)
      return entries.map((e, i) => {
        const li = document.createElement('li');
        li.className = 'lp-row ' + e.hand;
        li.innerHTML = `<span class="no">${String(first + i).padStart(2, '0')}</span><div class="body"><div class="nm"></div><div class="warm"><span class="marks"></span><span class="lbl"></span></div><div class="note"></div></div>`;
        rowsEl.appendChild(li);
        const H0 = HANDS[e.hand];
        const nmInk = inked(e.name, e.hand, H0.name, W, 3 + i * 7);
        const ntInk = inked(e.note, e.hand, H0.note, W, 11 + i * 5);
        const nm = writer(nmInk, W);
        const nt = writer(ntInk, W);
        li.querySelector('.nm').appendChild(nm.el);
        li.querySelector('.note').appendChild(nt.el);
        const marks = li.querySelector('.marks');
        const paws = [];
        for (let k = 0; k < 5; k++) {
          const s = document.createElement('span');
          s.className = 'lp-paw';
          s.innerHTML = pawSvg(k < e.warmth);
          s.style.opacity = '0';
          if (e.hand === 'pip') s.style.setProperty('--tilt', `${((k * 37) % 11) - 5}deg`);
          marks.appendChild(s);
          paws.push(s);
        }
        const lbl = li.querySelector('.lbl');
        lbl.textContent = e.label || '';
        lbl.style.opacity = '0';
        nm.set(0);
        nt.set(0);
        return { li, nm, nt, nmInk, ntInk, paws, lbl, hand: e.hand };
      });
    },
    /** the book's opening and closing: 0 shut (edge-on, gone), 1 open flat */
    setOpen(k) {
      api.isOpen = k > 0.001;
      el.style.display = api.isOpen ? 'flex' : 'none';
      el.style.opacity = String(Math.min(1, k * 1.6));
      const e = k * k * (3 - 2 * k);
      page.style.transform = `perspective(1200px) rotateY(${(-78 * (1 - e)).toFixed(2)}deg) scale(${(0.92 + 0.08 * e).toFixed(3)})`;
    },
    hide() {
      api.setOpen(0);
    },
  };
  api.setOpen(0);
  return api;
}

/**
 * The very end: the game's own end card. The title, "The End", the dedication; what was found across all four chapters; Play again,
 * and every chapter.
 */
export function createFinalCard(parent) {
  const el = document.createElement('div');
  el.className = 'finalcard';
  el.innerHTML =
    '<div class="fc-inner"><div class="fc-paw"></div><h1></h1><div class="fc-sub"></div><div class="fc-rule"></div><div class="fc-ded"></div>' +
    '<div class="fc-totals"></div><div class="fc-keep"></div><div class="fc-btns"><button type="button" class="fc-again">Play again</button><button type="button" class="fc-ch">Chapters</button></div>' +
    '<div class="fc-list"></div></div>';
  parent.appendChild(el);
  el.addEventListener('pointerdown', (e) => e.stopPropagation());
  el.querySelector('.fc-paw').innerHTML = pawSvg(true);
  const api = {
    el,
    onAgain: null,
    onChapter: null,
    shown: false,
    show({ heading, sub, dedication, totals, chapters, keepsakes = [] }) {
      el.querySelector('h1').textContent = heading;
      el.querySelector('.fc-sub').textContent = sub;
      el.querySelector('.fc-ded').textContent = dedication;
      const t = el.querySelector('.fc-totals');
      t.innerHTML = '';
      for (const line of totals) {
        const d = document.createElement('div');
        d.className = 'fc-t';
        d.innerHTML = '<span class="k"></span><span class="v"></span>';
        d.querySelector('.k').textContent = line.k;
        d.querySelector('.v').textContent = line.v;
        t.appendChild(d);
      }
      // what this player was there for, across the year (by season; a short list that scrolls when it is long)
      const keep = el.querySelector('.fc-keep');
      keep.innerHTML = '';
      const groups = keepsakes.filter((k) => k.titles.length);
      if (groups.length) {
        const hd = document.createElement('div');
        hd.className = 'ks-h';
        hd.textContent = 'You were there for:';
        const box = document.createElement('div');
        box.className = 'fc-ks';
        for (const gr of groups) {
          const s = document.createElement('div');
          s.className = 'ks-season';
          s.textContent = gr.season;
          const ul = document.createElement('ul');
          ul.className = 'ks';
          for (const t of gr.titles) {
            const li = document.createElement('li');
            li.textContent = t;
            ul.appendChild(li);
          }
          box.append(s, ul);
        }
        keep.append(hd, box);
      }
      const list = el.querySelector('.fc-list');
      list.innerHTML = '';
      list.classList.remove('open');
      for (const c of chapters) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'fc-chb';
        b.innerHTML = `<span class="n">${c.numeral}</span><span class="s"></span><span class="tt"></span>`;
        b.querySelector('.s').textContent = c.season;
        b.querySelector('.tt').textContent = c.title;
        b.addEventListener('click', () => api.onChapter && api.onChapter(c.id));
        list.appendChild(b);
      }
      el.classList.add('show');
      el.style.opacity = '1';
      api.shown = true;
    },
    hide() {
      el.classList.remove('show');
      el.style.opacity = '0';
      api.shown = false;
    },
  };
  el.querySelector('.fc-again').addEventListener('click', () => api.onAgain && api.onAgain());
  el.querySelector('.fc-ch').addEventListener('click', () => el.querySelector('.fc-list').classList.toggle('open'));
  return api;
}
