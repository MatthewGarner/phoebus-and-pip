import { audio } from '../audio/index.js';

/**
 * The game's one door to the audio engine. Everything goes through here so that a missing or failing engine can never
 * throw into game code, and (under ?debug) every call is logged with the game time for tests that cannot hear.
 */
const KNOWN = new Set(audio.sfxNames());
/** the cats' voices: their animation follows the sound (see main.js onVocal) */
export const VOCAL = new Set(['meowShort', 'meowQuestion', 'meowLong', 'pipMew', 'pipSqueak', 'dinnerSong', 'dinnerSongPip', 'chatter', 'squeak']);
export const snd = {
  game: null,
  log: [], // ring buffer of the last 200 calls: { n, t, a }
  muted: false,
  _rec(n, a, cue) {
    const L = this.log;
    const e = { n, t: this.game ? this.game.time : 0, a };
    if (cue) e.cue = cue;
    L.push(e);
    if (L.length > 200) L.shift();
    if (this.record) this.record.push(e);
  },
  /**
   * Play a one-shot. Returns its cue (see audio/index.js: { lead, dur, end, env, sample }) or null when nothing sounded
   * (audio locked, muted engine missing, too many sounds). A cat's voice is offered to `onVocal` first, which can ask for a
   * later start (the Dinner Song lands on the top of the wind-up) and binds the cue to the animation that goes with it.
   */
  sfx(name, o) {
    let cue = null;
    let opts = o;
    // (unvoiced: a cat's sound that no cat is making just now, such as an echo: no mouth is bound to it)
    const vb = this.onVocal && VOCAL.has(name) && !(o && o.unvoiced) ? this.onVocal(name, 'pre', opts) : null;
    if (vb && vb.delay) opts = { ...(o || {}), delay: vb.delay };
    try {
      if (KNOWN.has(name)) cue = audio.sfx(name, opts) || null;
    } catch (e) { /* audio must never throw into the game */ }
    this._rec('sfx:' + name, o && o.surface, cue);
    if (vb && this.onVocal) this.onVocal(name, 'post', opts, cue, vb);
    return cue;
  },
  voice(who, text, o) {
    this._rec('voice:' + who, text.length);
    try { audio.voice(who, text, o); } catch (e) { /* */ }
  },
  voiceStop() {
    this._rec('vstop');
    try { audio.voice.stop(); } catch (e) { /* */ }
  },
  /** seconds from asking for a sound to hearing it */
  lead() {
    try { return audio.lead(); } catch (e) { return 0; }
  },
  preload(groups) {
    try { return audio.preload(groups); } catch (e) { return Promise.resolve(); }
  },
  ready(groups) {
    try { return audio.samplesReady(groups); } catch (e) { return false; }
  },
  music: {
    play(n, o) { snd._rec('music:' + n); try { audio.music.play(n, o); } catch (e) { /* */ } },
    stop(o) { snd._rec('music:stop'); try { audio.music.stop(o); } catch (e) { /* */ } },
    flag(n, on) { snd._rec('flag:' + n, on); try { audio.music.setFlag(n, on); } catch (e) { /* */ } },
    stinger(n) { snd._rec('stinger:' + n); try { audio.music.stinger(n); } catch (e) { /* */ } },
  },
  amb(n, o) {
    this._rec('amb:' + n);
    try { audio.ambience.set(n, o); } catch (e) { /* */ }
  },
  bird(species, pan) {
    let cue = null;
    try { cue = audio.ambience.bird(species, { pan, volume: 0.7 }) || null; } catch (e) { /* */ }
    this._rec('bird:' + species, pan, cue);
    return cue;
  },
  loop(name, on, o) {
    const was = this._loops[name];
    if (!!was === !!on && !(on && o)) return;
    this._loops[name] = !!on;
    this._rec('loop:' + name, on ? 1 : 0);
    try { audio.loop(name, on, o || {}); } catch (e) { /* */ }
  },
  _loops: {},
  setMuted(m) {
    this.muted = !!m;
    this._rec('mute', m);
    try { audio.setMuted(m); } catch (e) { /* */ }
    try { localStorage.setItem('pp.muted', m ? '1' : '0'); } catch (e) { /* */ }
  },
  unlock() {
    this._rec('unlock');
    try { return audio.unlock(); } catch (e) { return Promise.resolve(false); }
  },
  reset() {
    this._loops = {};
  },
};
try {
  snd.muted = localStorage.getItem('pp.muted') === '1';
  audio.setMuted(snd.muted);
  audio.setVolume({ master: 0.6 });
} catch (e) { /* */ }
