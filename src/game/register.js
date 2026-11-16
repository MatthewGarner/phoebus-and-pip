import { active } from '../chapters/active.js';
import { state } from './state.js';
import { pawSvg } from '../ui/overlays.js';
import * as tender from '../story/tender.js';

/** every thing in this chapter that can go in the Register */
export const sittableIds = () => Object.entries(active.play.things).filter(([, t]) => t.sit).map(([id]) => id);
/** this chapter's tender moments (story/tender.js, `chapter` matches): counted with the chapter's own moments */
const tenderIds = () => [...Object.keys(tender.moments).filter((k) => tender.moments[k].chapter === active.id), ...(active.id === 'spring' ? ['hopscotch'] : [])];
export const momentIds = () => [...Object.keys(active.play.moments), ...tenderIds()];
/** a moment's data, from the chapter's play data or from the tender layer */
export const momentDef = (id) => active.play.moments[id] || tender.moments[id] || (id === 'hopscotch' ? tender.toys.hopscotch : null);

const esc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);

/** add a thing to the Register (once). Returns true when it is new. */
export function enterRegister(g, id) {
  const t = active.play.things[id];
  if (!t || !t.sit || state.register[id]) return false;
  state.register[id] = true;
  if (g.save) g.save.write();
  const w = t.sit.warmth;
  const paws = Array.from({ length: 5 }, (_, i) => pawSvg(i < w)).join('');
  g.ui.toasts.push(`<div class="t-lab">Entered in the Register</div><div class="t-nm">${esc(t.name)}</div><div class="paws">${paws}</div>`, 'register', { stinger: 'register', sfx: 'toast' });
  g.ui.refreshBook();
  const b = g.ui.bookBtn;
  b.classList.remove('pulse');
  void b.offsetWidth;
  b.classList.add('pulse');
  g.lastEntered = id;
  return true;
}

/** a moment has been found (once): count it and show its title */
export function foundMoment(g, id, { quiet = false } = {}) {
  if (state.moments[id]) return false;
  state.moments[id] = true;
  if (g.save) g.save.write();
  // a moment is something that happened, not an item collected: its title, quietly, in the caption style (no label, no fanfare: a breath
  // of a chime); `quiet` (the look back) shows nothing at all
  if (!quiet) g.ui.toasts.push(`<div class="t-nm">${esc(momentDef(id).title)}</div>`, 'moment', { sfx: 'toast', opts: { volume: 0.18, pitch: 0.75 } });
  return true;
}
/** the titles of the moments this player was there for, in this chapter (or in a saved chapter's record), in story order */
export function foundTitles(chapterId = active.id, moments = state.moments, play = active.play) {
  const ids = [...Object.keys(play.moments || {}), ...Object.keys(tender.moments).filter((k) => tender.moments[k].chapter === chapterId), ...(chapterId === 'spring' ? ['hopscotch'] : [])];
  const def = (id) => (play.moments && play.moments[id]) || tender.moments[id] || (id === 'hopscotch' ? tender.toys.hopscotch : null);
  return ids.filter((id) => moments[id] && def(id) && def(id).title).map((id) => def(id).title);
}

export const registerCount = () => sittableIds().filter((id) => state.register[id]).length;

export function tallyText() {
  return {
    register: active.play.tallies.register.replace('{n}', registerCount()).replace('{total}', sittableIds().length),
    moments: foundTitles(), // (no count: the titles of the moments this player found, shown as a keepsake list)
  };
}
