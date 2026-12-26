import { portrait } from './illustrations.js';
import { snd } from '../game/sound.js';

const CPS = 80; // typing speed, characters per second

/** Bottom-sheet dialogue: typed lines, tap/Space/Enter to advance, three-way choice. */
export class Dialogue {
  constructor(parent) {
    this.el = document.createElement('div');
    this.el.className = 'sheet';
    this.el.innerHTML =
      '<div class="tail"></div><div class="line-heading">'+portrait(false)+portrait(true)+'<div class="speaker"></div></div><div class="text"></div><div class="choices"></div><div class="cont">tap to continue ▾</div>';
    parent.appendChild(this.el);
    this.speaker = this.el.querySelector('.speaker');
    this.tail = this.el.querySelector('.tail');
    this.tailAt = null; // () => screen x (px) of where an off-screen voice comes from
    this.text = this.el.querySelector('.text');
    // Keep the invisible end of the line in the flow so nothing jumps
    // as words wrap. Reuse these nodes for the whole game.
    this.typed = document.createTextNode('');
    this.rest = document.createElement('span');
    this.rest.className = 'rest';
    this.text.append(this.typed, this.rest);
    this.lastPress = -Infinity;
    this.choicesEl = this.el.querySelector('.choices');
    this.cont = this.el.querySelector('.cont');
    this.state = 'idle'; // typing | waiting | choice | idle
    this.visible = false;
    this.full = '';
    this.shown = 0;
    this.timer = null;
    this.resolveLine = null;
    this.resolveChoice = null;
    this.choiceCount = 0;
    this.lineStart = 0;
    this.onTyping = null; // (line|null) -> who is speaking right now
    this.cps = CPS; // typing speed (a scene can slow it: the box)
    this.minHold = 0; // ms a finished line stays before a tap can move it on (a scene can ask for a longer look)
    this.now = () => performance.now(); // (the game sets this to its own clock)
    this.doneAt = 0;
    this.cur = null;

    document.addEventListener('pointerdown', (e) => {
      if (!this.visible || this.state === 'choice') return;
      if (e.target.closest && e.target.closest('button')) return;
      this.lastPress = performance.now();
      this.advance();
    });
    window.addEventListener('keydown', (e) => {
      if (!this.visible) return;
      if (e.code === 'Space' || e.code === 'Enter') {
        if (this.state === 'choice') return; // keep native button activation
        e.preventDefault();
        if (!e.repeat) this.advance();
      } else if (this.state === 'choice' && ['Digit1', 'Digit2', 'Digit3', 'Numpad1', 'Numpad2', 'Numpad3'].includes(e.code)) {
        this.pick(Number(e.code.slice(-1)) - 1);
      }
    });
  }

  _render() {
    const t = this.full;
    this.typed.data = t.slice(0, this.shown);
    this.rest.textContent = t.slice(this.shown);
  }

  _open() {
    this.visible = true;
    this.el.classList.add('open');
  }

  /** Show a line, type it out, resolve when the player advances past it. */
  show(line, answersFollow = false) {
    // The chapter still waits for the animation. Only redundant descriptions
    // are opt-in. Voices, thoughts, jokes and audible cues always stay.
    if (line.visual && line.who === 'action' && !this.describe?.()) {
      this.hide();
      return Promise.resolve();
    }
    this._open();
    this.choicesEl.innerHTML = '';
    this.el.classList.remove('thought', 'action', 'phoebus', 'pip', 'human', 'conker');
    this.el.classList.add(line.who);
    const thinker = this.thinkerFn ? this.thinkerFn() : this.thinker;
    this.el.classList.toggle('pipmind', line.who === 'thought' && thinker === 'Pip'); // (Autumn: the thoughts are Pip's, in her colour)
    this.cur = line;
    if (this.onTyping) this.onTyping(line);
    this.text.classList.remove('enter');
    void this.text.offsetWidth;
    this.text.classList.add('enter');
    this.speaker.textContent = line.who === 'phoebus' ? 'Phoebus' : line.who === 'pip' ? 'Pip' : line.who === 'human' ? 'A Large One' : line.who === 'conker' ? (this.names && this.names.conker) || 'Conker' : line.who === 'thought' ? (thinker || 'Phoebus') + ' thinks' : '';
    if (line.who === 'human') {
      // a voice from off-screen: a small speech tail points toward where it comes from (the back door, a window, over the fence)
      const w = this.el.clientWidth || 360;
      const x = this.tailAt ? this.tailAt() : w * 0.3;
      this.tail.style.left = Math.max(30, Math.min(w - 30, x - (window.innerWidth - w) / 2)) + 'px';
    }
    this.full = line.text;
    this.answersFollow = answersFollow;
    this.shown = 0;
    this.cont.classList.remove('show');
    this.state = 'typing';
    this.lineStart = performance.now();
    this.lineAt = this.now();
    // spoken lines get a voice, paced to the real typing speed; thoughts and stage directions are silent
    snd.voiceStop();
    if (line.who === 'phoebus' || line.who === 'pip' || line.who === 'human' || line.who === 'conker') snd.voice(line.who, line.text, { cps: this.cps });
    this._render();
    clearInterval(this.timer);
    const start = performance.now();
    this.timer = setInterval(() => {
      const n = Math.floor(((performance.now() - start) / 1000) * this.cps);
      if (n !== this.shown) {
        this.shown = Math.min(this.full.length, n);
        this._render();
      }
      if (this.shown >= this.full.length) this._doneTyping();
    }, 16);
    return new Promise((res) => (this.resolveLine = res));
  }

  _doneTyping() {
    snd.voiceStop();
    clearInterval(this.timer);
    this.shown = this.full.length;
    this._render();
    this.state = 'waiting';
    this.doneAt = this.now();
    this.cont.classList.add('show');
    if (this.onTyping) this.onTyping(null);
    // A question stays on the page above its answers. Don't ask for
    // another tap just to uncover them.
    if (this.answersFollow) this.advance();
  }

  advance() {
    // (tests, `readPace`: a reader at human speed, about 60 ms a character and 0.6 s more, however fast the taps come)
    if (this.readPace && (this.state === 'typing' || this.state === 'waiting') && this.now() - (this.lineAt || 0) < 60 * (this.full || '').length + 600) return; // (ms: the game's clock)
    if (this.state === 'typing') {
      this._doneTyping();
    } else if (this.state === 'waiting') {
      if (this.minHold && this.now() - this.doneAt < this.minHold) return;
      snd.sfx('lineAdvance');
      this.state = 'idle';
      this.cont.classList.remove('show');
      const r = this.resolveLine;
      this.resolveLine = null;
      if (r) r();
    }
  }

  /** Show options (in the order given). Resolves with the chosen index. */
  choose(options) {
    this._open();
    this.state = 'choice';
    this.cont.classList.remove('show');
    clearInterval(this.timer);
    if (this.onTyping) this.onTyping(null);
    if (this.shown < this.full.length) {
      this.shown = this.full.length;
      this._render();
    }
    snd.sfx('choiceShow');
    this.choicesEl.innerHTML = '';
    this.choiceCount = options.length;
    const ready = Math.max(performance.now() + 180, this.lastPress + 315);
    options.forEach((o, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.innerHTML = '<span class="key">' + (i + 1) + '</span><span class="label"></span>';
      b.querySelector('.label').textContent = o.text;
      // Advancing on pointerdown can put a new choice under that same
      // finger before its click arrives. Only accept presses begun here.
      let pressed = false;
      b.addEventListener('pointerdown', () => { pressed = performance.now() >= ready; });
      b.addEventListener('pointercancel', () => { pressed = false; });
      b.addEventListener('click', (e) => {
        if (pressed || e.detail === 0) this.pick(i); // keyboard / assistive activation
      });
      this.choicesEl.appendChild(b);
    });
    return new Promise((res) => (this.resolveChoice = res));
  }

  pick(i) {
    if (this.state !== 'choice' || !Number.isInteger(i) || i < 0 || i >= this.choiceCount) return;
    snd.sfx('choicePick');
    this.state = 'idle';
    this.choicesEl.innerHTML = '';
    const r = this.resolveChoice;
    this.resolveChoice = null;
    if (r) r(i);
  }

  hide() {
    snd.voiceStop();
    this.visible = false;
    this.state = 'idle';
    clearInterval(this.timer);
    if (this.onTyping) this.onTyping(null);
    this.el.classList.remove('open');
    this.cont.classList.remove('show');
  }

  /** Drop any pending waits (used when the script is restarted from the debug hook). */
  cancel() {
    this.resolveLine = null;
    this.resolveChoice = null;
    this.choicesEl.innerHTML = '';
    this.hide();
  }
}
