import { state, forgetChoice, resetState } from './state.js';
import { readSits } from './habits.js';
import { readKick } from './kick.js';
import { CHAPTERS } from '../chapters/index.js';

const KEY = 'phoebusAndPip.save';
const VERSION = 1;
const STYLES = ['beside', 'ahead', 'pace'];

// Only old saves need the original order. Replaying Summer can append more choices,
// so only recover its answers when the history fits a single pass.
const SPRING = ['catflap', 'waterbutt', 'sprinkler', 'bath', 'sunbeam'];
const LESSONS = {
  spring: ['seat', 'hose', 'bath', 'blink', 'purr', 'feather'],
  summer: ['seat', 'hose', 'kick', 'song', 'weave', 'blink', 'purr', 'feather'],
};

function readLessons(raw, until) {
  const result = {};
  for (const [chapter, names] of Object.entries(LESSONS)) {
    if (chapter === until) break;
    for (const name of names) {
      const key = chapter + '.' + name;
      if (STYLES.includes(raw?.[key])) result[key] = raw[key];
    }
  }
  return result;
}

const SUMMER = ['fence', 'catmint', 'song', 'tree', 'lap', 'box'];
function readAnswers(d) {
  const answers = {};
  if (isObj(d.answers)) {
    for (const key of [...SPRING, ...SUMMER, 'blanket']) {
      if (STYLES.includes(d.answers[key])) answers[key] = d.answers[key];
    }
  } else if (Array.isArray(d.history) && d.chapters.spring && d.history.length < 200) {
    const keys = [...SPRING];
    // A twelfth answer might be a replay of the fence rather than the blanket.
    // Don't assign a previous Summer's lines to a player replaying that chapter.
    const summer = d.chapters.summer;
    const count = d.history.length - SPRING.length;
    if (d.chapters.spring.completed && summer) {
      if (!summer.completed && count <= SUMMER.length) keys.push(...SUMMER);
      else if (summer.completed && d.current?.chapter !== 'summer') {
        if (count === SUMMER.length) keys.push(...SUMMER);
        else if (count === SUMMER.length + 1 && d.chapters.winter) keys.push(...SUMMER, 'blanket');
      }
    }
    keys.forEach((key, i) => {
      if (STYLES.includes(d.history[i])) answers[key] = d.history[i];
    });
  }
  return answers;
}

const isObj = (o) => o && typeof o === 'object' && !Array.isArray(o);
const boolMap = (o) => {
  const r = {};
  if (isObj(o)) for (const k of Object.keys(o)) if (o[k] === true) r[k] = true;
  return r;
};

/** a save that is not exactly what we wrote (corrupted, older, hand-edited) is dropped: the game starts fresh */
export function validate(d) {
  if (!isObj(d) || d.v !== VERSION) return null;
  if (!isObj(d.tally) || !STYLES.every((s) => Number.isFinite(d.tally[s]) && d.tally[s] >= 0)) return null;
  if (!isObj(d.chapters)) return null;
  const out = {
    v: VERSION,
    tally: { beside: d.tally.beside | 0, ahead: d.tally.ahead | 0, pace: d.tally.pace | 0 },
    lastStyle: STYLES.includes(d.lastStyle) ? d.lastStyle : null,
    answers: readAnswers(d),
    lessons: readLessons(d.lessons),
    kickGaps: STYLES.includes(d.lessons?.['summer.kick']) ? readKick(d.kickGaps) : null,
    history: Array.isArray(d.history) ? d.history.filter((s) => STYLES.includes(s)).slice(-200) : [],
    chapters: {},
    current: null,
    finished: d.finished === true, // (the whole game has been played to its end: every chapter is open in the chapter list)
    carry: { pipCarriesMouse: !!(d.carry && d.carry.pipCarriesMouse === true), pipKeepsConker: !!(d.carry && d.carry.pipKeepsConker === true), phoebusKeepsLeaf: !!(d.carry && d.carry.phoebusKeepsLeaf === true) },
    arts: boolMap(d.arts),
    hints: boolMap(d.hints),
    audio: { muted: !!(d.audio && d.audio.muted === true), volume: d.audio && Number.isFinite(d.audio.volume) ? Math.max(0, Math.min(1, d.audio.volume)) : null },
  };
  for (const c of CHAPTERS) {
    const r = d.chapters[c.id];
    if (!isObj(r)) continue;
    out.chapters[c.id] = {
      completed: r.completed === true,
      // Older saves have no marker. Dinner follows the lesson on every route.
      sawHeap: c.id === 'summer' && (r.sawHeap === true || (r.sawHeap == null && !!out.answers.song)),
      register: boolMap(r.register),
      sits: readSits(r.sits, c.id),
      blinks: Number.isInteger(r.blinks) && r.blinks > 0 ? Math.min(255, r.blinks) : 0,
      moments: boolMap(r.moments),
      keepsakes: boolMap(r.keepsakes || r.moments),
      route: typeof r.route === 'string' ? r.route : null,
      searched: boolMap(r.searched), // (Autumn: which of his places she has checked)
      world: isObj(r.world) ? { ball: Array.isArray(r.world.ball) ? r.world.ball.map(Number) : null, sock: Array.isArray(r.world.sock) ? r.world.sock.map(Number) : null } : {},
    };
  }
  if (isObj(d.current) && CHAPTERS.some((c) => c.id === d.current.chapter && c.built) && Number.isInteger(d.current.beat) && d.current.beat >= 0 && d.current.beat <= 15) out.current = { chapter: d.current.chapter, beat: d.current.beat };
  return out;
}

/**
 * One versioned localStorage key holding the whole game: chapters completed, the choice tally (which carries across the
 * whole game), per-chapter Register entries and moments, effects that carry forward, and the sound settings.
 * Written at every beat boundary and on every Register entry or moment.
 */
export function createSave(game, storage = null) {
  const store = () => {
    try {
      return storage || window.localStorage;
    } catch (e) {
      return null;
    }
  };
  let data = null; // the last value loaded or written
  const api = {
    chapterId: 'spring',
    beatNo: 0,
    suspended: false,
    load() {
      try {
        const raw = store() && store().getItem(KEY);
        data = raw ? validate(JSON.parse(raw)) : null;
      } catch (e) {
        data = null;
      }
      return data;
    },
    get data() {
      return data;
    },
    has() {
      return !!(data && data.current);
    },
    /** snapshot the live game into a save object */
    snapshot() {
      const prev = data || { chapters: {} };
      const chapters = { ...(prev.chapters || {}) };
      const w = {};
      if (game.props.ball.active) w.ball = [game.props.ball.x, game.props.ball.z];
      if (game.props.sock.active) w.sock = [game.props.sock.x, game.props.sock.z];
      chapters[api.chapterId] = {
        completed: !!(prev.chapters && prev.chapters[api.chapterId] && prev.chapters[api.chapterId].completed) || api.done === true,
        register: { ...state.register },
        sits: { ...state.sits },
        sawHeap: api.chapterId === 'summer' && !!state.flags.sawHeap,
        blinks: state.flags.blinks?.[api.chapterId] || 0,
        moments: { ...state.moments },
        keepsakes: { ...prev.chapters[api.chapterId]?.keepsakes, ...state.moments },
        route: state.route,
        searched: { ...((state.flags && state.flags.searched) || {}) },
        world: w,
      };
      let vol = null;
      try {
        vol = game.audioVolume ? game.audioVolume() : null;
      } catch (e) { /* */ }
      return {
        v: VERSION,
        tally: { ...state.tally },
        lastStyle: state.lastStyle,
        history: state.history.slice(-200),
        answers: { ...state.answers },
        lessons: { ...state.lessons },
        kickGaps: state.kickGaps?.slice() ?? null,
        chapters,
        current: api.done ? null : { chapter: api.chapterId, beat: api.beatNo },
        finished: !!(prev.finished || api.finished),
        carry: { pipCarriesMouse: !!state.flags.pipCarriesMouse, pipKeepsConker: !!state.flags.pipKeepsConker, phoebusKeepsLeaf: !!(state.flags.phoebusKeepsLeaf || (prev.carry && prev.carry.phoebusKeepsLeaf)) },
        arts: { ...state.arts },
        hints: { ...state.hints },
        audio: { muted: !!game.snd.muted, volume: vol },
      };
    },
    write() {
      if (api.suspended) return;
      try {
        data = api.snapshot();
        const s = store();
        if (s) s.setItem(KEY, JSON.stringify(data));
      } catch (e) { /* storage full or blocked: the game carries on unsaved */ }
    },
    /** a new beat begins: this is where Continue will resume */
    beat(n) {
      api.beatNo = n;
      api.done = false;
      api.write();
    },
    complete() {
      api.done = true;
      api.write();
    },
    /** the last chapter is done: the whole story has been played (every chapter is open from now on) */
    finish() {
      api.finished = true;
      api.done = true;
      api.write();
    },
    clear() {
      data = null;
      api.done = api.finished = false;
      try {
        const s = store();
        if (s) s.removeItem(KEY);
      } catch (e) { /* */ }
    },
    /**
     * A new chapter begins (Continue from the end card, or picked from the chapter list). What carries over from the saved
     * game: the choice tally and its history, the Arts learned, and the carried effects (Pip's Mister Mouse). What starts
     * fresh: witnessed habits, moment triggers and the route. The Register and keepsakes survive replays.
     */
    beginChapter(id) {
      const d = data;
      api.chapterId = id;
      api.beatNo = 0;
      api.done = false;
      if (!d || id === 'spring') {
        resetState();
        // Chapter select can skip Summer after a Spring replay. Its pages
        // still exist, but this Pip hasn't watched a single Summer sit yet.
        if (d?.chapters.summer) {
          d.chapters.summer.sits = {};
          d.chapters.summer.sawHeap = false;
        }
      } else {
        state.tally = { ...d.tally };
        state.lastStyle = d.lastStyle;
        state.history = d.history.slice();
        state.answers = { ...d.answers };
        state.lessons = readLessons(d.lessons, id);
        state.kickGaps = id === 'summer' ? null : readKick(d.kickGaps);
        // Replaying a chapter replaces this part of the relationship.
        forgetChoice('blanket');
        if (id === 'summer') {
          for (const key of [...SUMMER].reverse()) forgetChoice(key);
        }
        state.arts = id === 'summer' ? (d.arts.bath ? { bath: true } : {}) : { ...d.arts };
        state.hints = { ...d.hints };
        state.flags = {};
        if (d.carry.pipCarriesMouse) state.flags.pipCarriesMouse = true;
        if (d.carry.pipKeepsConker) state.flags.pipKeepsConker = true;
        if (d.carry.phoebusKeepsLeaf) state.flags.phoebusKeepsLeaf = true;
      }
      const prior = d && d.chapters[id];
      state.register = { ...prior?.register };
      state.newArt = null;
      state.sits = {};
      state.moments = {};
      state.route = null;
      api.pendingWorld = {};
      return prior || null;
    },
    /** what the saved Spring left behind that Summer shows: the ball, Mister Mouse (see moments.restoreWorld for Spring's own) */
    carried() {
      const sp = (data && data.chapters.spring) || null;
      return {
        mouse: !!state.flags.pipCarriesMouse,
        ball: !!(sp && sp.moments && sp.moments.ballOver) || !!state.moments.ballOver,
        ballAt: sp && sp.world && sp.world.ball ? sp.world.ball : null,
      };
    },
    /** put a loaded save into the live game state (tally, Register, moments, carried effects, arts, route) */
    apply(d = data) {
      if (!d) return false;
      if (d.current) api.chapterId = d.current.chapter;
      state.tally = { ...d.tally };
      state.lastStyle = d.lastStyle;
      state.history = d.history.slice();
      state.answers = { ...d.answers };
      state.lessons = { ...d.lessons };
      state.kickGaps = readKick(d.kickGaps);
      state.newArt = null;
      state.arts = { ...d.arts };
      state.hints = { ...d.hints };
      const c = d.chapters[api.chapterId] || { register: {}, moments: {}, route: null, world: {} };
      state.register = { ...c.register };
      state.sits = { ...c.sits };
      state.moments = { ...c.moments };
      state.route = c.route;
      state.flags = {};
      if (c.blinks) state.flags.blinks = { [api.chapterId]: c.blinks };
      if (c.sawHeap) state.flags.sawHeap = true;
      if (d.carry.pipCarriesMouse) state.flags.pipCarriesMouse = true;
      if (d.carry.pipKeepsConker) state.flags.pipKeepsConker = true;
      if (d.carry.phoebusKeepsLeaf) state.flags.phoebusKeepsLeaf = true;
      if (c.searched && Object.keys(c.searched).length) state.flags.searched = { ...c.searched };
      api.pendingWorld = c.world || {};
      return true;
    },
    summary() {
      return data && data.current ? { chapter: data.current.chapter, beat: data.current.beat } : null;
    },
  };
  return api;
}
