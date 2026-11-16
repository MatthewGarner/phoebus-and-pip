import { warmthMarks } from './overlays.js';
import { snd } from '../game/sound.js';
import { register as springRegister } from '../story/springPlay.js';

/** The Register of Things I Have Sat On: a full-screen ledger, slightly pompous. */
export class RegisterBook {
  /** `source` is a function returning the active chapter's { register, things, registerRemarks } (so the book follows the chapter) */
  constructor(parent, source, getFound) {
    this.source = source;
    this.getFound = getFound;
    this.el = document.createElement('div');
    this.el.className = 'book';
    this.el.innerHTML =
      '<div class="book-page"><button type="button" class="book-close" aria-label="Close the Register">' +
      '<svg viewBox="0 0 24 24"><path d="M5 5l14 14M19 5L5 19" stroke-width="2.6" stroke-linecap="round"/></svg></button>' +
      '<div class="book-scroll"><div class="book-head"><h2></h2><div class="sub"></div><div class="rule"></div>' +
      '<div class="count"></div><div class="remark"></div><div class="vols"></div></div><ol class="book-rows"></ol><div class="book-foot">&#10086;</div></div></div>';
    parent.appendChild(this.el);
    this.rows = this.el.querySelector('.book-rows');
    this.scroll = this.el.querySelector('.book-scroll');
    this.el.querySelector('.book-close').addEventListener('click', () => this.close());
    this.el.addEventListener('pointerdown', (e) => e.stopPropagation());
    window.addEventListener('keydown', (e) => {
      if (this.isOpen && (e.code === 'Escape')) this.close();
    });
    this.onClose = null;
    this.onOpen = null;
  }
  get data() {
    const s = this.source();
    return { register: s.register, things: s.things, remarks: s.registerRemarks };
  }
  get isOpen() {
    return this.el.classList.contains('open');
  }
  sittable() {
    return Object.entries(this.data.things).filter(([, t]) => t.sit).map(([id, t]) => [id, t]);
  }
  total() {
    return this.sittable().length;
  }
  remarkFor(n) {
    if (!this.data.remarks || !this.data.remarks.length) return '';
    let r = this.data.remarks[0].text;
    for (const e of this.data.remarks) if (n >= e.atLeast) r = e.text;
    return r;
  }
  render() {
    const { register } = this.data;
    const found = this.getFound();
    const list = this.sittable();
    const n = list.filter(([id]) => found[id]).length;
    this.el.querySelector('h2').textContent = register.title;
    this.el.querySelector('.sub').textContent = register.subtitle;
    this.el.querySelector('.count').textContent = `${n} of ${list.length}`;
    this.el.querySelector('.remark').textContent = this.remarkFor(n);
    // the volumes: Spring is open; the others are closed until they are built and played
    const vols = this.el.querySelector('.vols');
    vols.innerHTML = '';
    for (const v of (this.getVolumes ? this.getVolumes() : [])) {
      const d = document.createElement('div');
      d.className = 'vol ' + (v.open ? 'open' : 'closed');
      d.innerHTML = `<span class="vn">Vol. ${v.numeral}</span><span class="vs"></span><span class="vc"></span>`;
      d.querySelector('.vs').textContent = v.season;
      d.querySelector('.vc').textContent = v.open ? `${v.n} of ${v.total}` : v.built ? (v.n ? `${v.n} found` : 'unopened') : 'closed';
      vols.appendChild(d);
    }
    this.rows.innerHTML = '';
    list.forEach(([id, t], i) => {
      const li = document.createElement('li');
      li.className = found[id] ? 'row found' : 'row';
      const num = `<span class="no">${String(i + 1).padStart(2, '0')}</span>`;
      if (found[id]) {
        li.innerHTML = `${num}<div class="body"><div class="nm"></div><div class="warm"><span class="marks">${warmthMarks(t.sit.warmth)}</span><span class="lbl"></span></div><div class="note"></div></div>`;
        li.querySelector('.nm').textContent = t.name;
        li.querySelector('.lbl').textContent = (register.warmthLabels || springRegister.warmthLabels)[t.sit.warmth];
        li.querySelector('.note').textContent = t.sit.note;
      } else {
        li.innerHTML = `${num}<div class="body"><div class="nm unknown">? ? ? ? ? ?</div></div>`;
      }
      this.rows.appendChild(li);
    });
  }
  /** open at another chapter's volume (Winter's clue: the summer's page about the compost heap), one row picked out; close() puts it back */
  showOther(source, found, highlight = null) {
    const keep = { source: this.source, getFound: this.getFound, getVolumes: this.getVolumes, onClose: this.onClose };
    this.source = () => source;
    this.getFound = () => found;
    this.getVolumes = null;
    this.onClose = () => {
      Object.assign(this, keep);
      if (keep.onClose) keep.onClose();
    };
    this.render();
    const ids = this.sittable().map(([id]) => id);
    const i = ids.indexOf(highlight);
    const li = i >= 0 ? this.rows.children[i] : null;
    if (li) li.classList.add('hl');
    this.el.classList.add('open');
    snd.sfx('bookOpen');
    if (li) this.scroll.scrollTop = Math.max(0, li.offsetTop - this.scroll.clientHeight * 0.45);
  }
  open() {
    this.render();
    this.scroll.scrollTop = 0;
    this.el.classList.add('open');
    snd.sfx('bookOpen');
    if (this.onOpen) this.onOpen();
  }
  close() {
    const was = this.el.classList.contains('open');
    this.el.classList.remove('open');
    if (was) snd.sfx('bookClose'); // (a chapter starting closes it whether it was open or not: only a real close is heard)
    if (this.onClose) this.onClose();
  }
}
