import { coat } from './cats/fur.js';
import * as THREE from 'three';
import './ui/styles.css';
import { buildGarden } from './world/garden.js';
import { installSceneryCulling } from './world/culling.js';
import { createLighting } from './world/lighting.js';
import { paintScenery } from './world/paint.js';
import { Sprinkler } from './world/sprinkler.js';
import { Droplets, GoalMarker, DestMarker, Zzz } from './world/fx.js';
import { LAYOUT as L } from './world/layout.js';
import { CatActor } from './cats/CatActor.js';
import { PipFollower } from './cats/pipFollow.js';
import { phoebusAppearance, pipAppearance } from './cats/appearance.js';
import { Collision } from './game/collision.js';
import { buildObstacles, forArea } from './world/layout.js';
import { buildSummerGarden } from './world/summerGarden.js';
import { buildAllotments } from './world/allotments.js';
import { buildAutumnGarden } from './world/autumnGarden.js';
import { buildWinterGarden } from './world/winterGarden.js';
import { buildWinterHall } from './world/winterHall.js';
import { createBlanket } from './world/blanket.js';
import { CameraRig } from './game/camera.js';
import { createHabits } from './game/habits.js';
import { createDaydream } from './game/daydream.js';
import { createPet } from './game/pet.js';
import { createGardenLife } from './game/gardenLife.js';
import { Input } from './game/input.js';
import { NavGrid } from './game/nav.js';
import { Hotspots } from './game/hotspots.js';
import { state, leadingStyle, resetState } from './game/state.js';
import { updateWet } from './game/wet.js';
import { createChapter } from './game/chapterSpring.js';
import { createUI } from './ui/hud.js';
import { Flock } from './birds/flock.js';
import { createProps } from './world/props.js';
import { createStage } from './game/stage.js';
import { createVerbs } from './game/verbs.js';
import { createMoments } from './game/moments.js';
import { createTender } from './game/tender.js';
import { createToys } from './game/toys.js';
import { createTorch } from './game/torch.js';
import { createTenderScenes } from './game/tenderScenes.js';
import { tallyText, registerCount, sittableIds } from './game/register.js';
import { Bubbles } from './ui/overlays.js';
import { snd } from './game/sound.js';
import { createSave } from './game/save.js';
import { CHAPTERS, chapterById, nextBuilt } from './chapters/index.js';
import { active } from './chapters/active.js';
import { createDressing } from './world/dressing.js';
import { createHuman } from './game/human.js';
import { createSummerFx } from './game/summerFx.js';
import { createTreeMoves } from './game/treeMoves.js';
import { audio } from './audio/index.js';
import { RegisterBook } from './ui/book.js';
import { createFrameMeter } from './ui/frameMeter.js';
import { separate3D, setSolids, catSpheres } from './game/volumes.js';
import { solveTail } from './cats/tailSolve.js';
import * as volumesMod from './game/volumes.js';

const debug = new URLSearchParams(location.search).has('debug');
const testsMod = debug ? await import('./game/tests.js') : null;

const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false; // (updated by the loop: every frame, except in the pinched-out overview: see frame())
let inLoop = false;
{
  // (any render outside the loop's own, e.g. the test hooks', draws fresh shadows)
  const render0 = renderer.render.bind(renderer);
  renderer.render = (sc, cam) => {
    if (!inLoop) renderer.shadowMap.needsUpdate = true;
    render0(sc, cam);
  };
}

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, 1, 0.3, 90);

// The coat drops a few layers first. Only sustained pressure gets as
// far as the drawing buffer. Keep the HUD, input and projection in CSS
// pixels, and avoid a double buffer allocation on orientation changes.
let width, height, ratio;
function sizeBuffer() {
  const full = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(3600000/(width*height)));
  const scale = coat.quality < .36 ? .69 : coat.quality < .55 ? .84 : 1;
  const next = Math.max(Math.min(1,full),full*scale);
  if (ratio === next && canvas.width === Math.floor(width*next) && canvas.height === Math.floor(height*next)) return;
  ratio = next;
  renderer.setDrawingBufferSize(width,height,next);
}
function resize() {
  const w = Math.max(1, window.innerWidth);
  const h = Math.max(1, window.innerHeight);
  width = w;
  height = h;
  sizeBuffer();
  camera.aspect = w / h;
  // narrow portrait screens get a wider vertical FOV so the garden is not a keyhole
  camera.fov = camera.aspect < 1 ? Math.min(80, Math.max(50, (2 * Math.atan(Math.tan((48 * Math.PI) / 360) / camera.aspect) * 180) / Math.PI)) : 50;
  camera.updateProjectionMatrix();
  if (game.hotspots) game.hotspots.resize(w, h);
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 150));
if (window.visualViewport) window.visualViewport.addEventListener('resize', resize);
// block pinch-zoom / double-tap zoom gestures on iOS
for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(ev, (e) => e.preventDefault());
document.addEventListener(
  'touchmove',
  (e) => {
    if (e.target.closest && e.target.closest('.book-scroll')) return; // the Register scrolls
    e.preventDefault();
  },
  { passive: false }
);

const game = {
  _player: null,
  _follower: null,
  get player() {
    return this._player;
  },
  get follower() {
    return this._follower;
  },
  renderer, scene, camera, state, mode: 'convo', time: 0, examineLog: {}, examining: false, goalLabel: 'Go here',
  timers: [], watchers: [], tweens: [],
  wait(sec) {
    return new Promise((res) => this.timers.push({ t: sec, res }));
  },
  waitFor(fn) {
    return new Promise((res) => this.watchers.push({ fn, res }));
  },
  tween(fn, sec) {
    this.tweens.push({ fn, t: 0, dur: sec });
  },
  setMode(m) {
    this.mode = m;
    if (m !== 'play') this.input.clear();
  },
};

game.world = buildGarden(scene);
game.lighting = createLighting(scene);
/**
 * Areas. The garden and the allotments are one persistent map (z -12..36), but each has its own Collision and NavGrid
 * (cats walk in one area at a time; the knothole links them: see game.crossKnothole in the chapter script). `game.area`
 * names the one the cats are in; `game.collision` and `game.navs` always belong to it. Rebuilt per chapter (Spring has
 * only the garden; its scenery and Summer's differ) and whenever Pip's size changes (her nav clearance scales with her).
 */
game.areas = {};
game.area = 'garden';
game.buildAreas = (chapterId) => {
  const full = buildObstacles(chapterId);
  setSolids(full);
  const pk = game.pip ? game.pip.bodyScale : 1;
  game.areas = {};
  for (const name of chapterId === 'summer' || chapterId === 'autumn' || chapterId === 'winter' ? ['garden', 'allot'] : ['garden']) {
    const A = L.areas[name];
    const col = new Collision(forArea(full, name), A.bounds);
    // walkable-area grids: Phoebus needs more room than Pip (clearance covers body, head and tail swing)
    const wm = name === 'garden' ? { l: 1.22, r: 0.82, f: 0.82, h: 0.82 } : 0.82;
    game.areas[name] = {
      name,
      bounds: A.bounds,
      collision: col,
      // (Autumn's Pip, nearly his size, keeps a little more room in the allotments' narrow places: the wire, the heap)
      navs: { phoebus: new NavGrid(col, 0.78, wm, 0.25, A), pip: new NavGrid(col, 0.56 + (pk - 1) * 0.35, name === 'garden' ? 0.55 + (pk - 1) * 0.5 : 0.7 + (pk - 1) * 0.3 + (chapterId === 'autumn' ? 0.1 : 0), 0.25, A) },
    };
  }
  game.setArea(game.areas[game.area] ? game.area : 'garden');
};
/** switch which area the cats are in (their collision and nav grid follow) */
game.setArea = (name) => {
  const a = game.areas[name];
  if (!a) return false;
  game.area = name;
  game.collision = a.collision;
  game.navs = a.navs;
  for (const c of game.cats || []) {
    c.area = name;
    c.pathPts = null;
  }
  return true;
};
/** one cat changes area (it has gone through the hole in the fence; the other is still on the near side) */
game.setCatArea = (cat, name) => {
  if (!game.areas[name] || cat.area === name) return;
  cat.area = name;
  cat.pathPts = null;
};
game.areaAt = (z) => (game.areas.allot && z > 12 ? 'allot' : 'garden');
game.buildAreas('spring');
game.droplets = new Droplets(scene);
game.sprinkler = new Sprinkler(scene, game.droplets);
game.goal = new GoalMarker(scene, game);
game.destMarker = new DestMarker(scene, game);
game.zzz = new Zzz(scene);
game.phoebus = new CatActor(game, phoebusAppearance, { radius: 0.3, walkSpeed: 2.8, navKey: 'phoebus', turnRate: 5.2 });
game.pip = new CatActor(game, pipAppearance, { radius: 0.18, walkSpeed: 2.6, navKey: 'pip', turnRate: 9 });
game.phoebus.pushW = 0.25;
game.cats = [game.phoebus, game.pip];
const phoebusPortrait = game.world.trough.bind(game.pip, game.phoebus);
game._player = game.phoebus;
game._follower = game.pip;
game.snd = snd;
game.chapterDef = CHAPTERS[0];
game.cam = new CameraRig(camera, game);
game.cam.occluders = game.world.occluders;
game.pipAI = new PipFollower(game);
game.pipAI.enabled = false;
game.ui = createUI(document.getElementById('ui'), { debug });
game.hotspots = new Hotspots(game, document.getElementById('ui'));
game.input = new Input(game, canvas);
game.birds = new Flock(game);
game.props = createProps(game);
game.summerGarden = buildSummerGarden(scene, game.world);
game.human = createHuman(game);
game.torch = createTorch(game); // (Autumn, after dark: the human's torch)
game.fx = createSummerFx(game);
game.human.onFoot = (i, f) => {
  const z = f.z;
  const surf = game.world.heightAt(f.x, f.z) > 0.12 ? 'stone' : 'grass';
  snd.sfx('step', { surface: surf, pitch: 0.55, volume: 0.55, pan: game.panOf ? game.panOf(f.x, 0.1, z) : 0 });
};
game.allot = buildAllotments(scene, game, phoebusPortrait);
game.allot.hens.cats = game.cats;
game.autumnGarden = buildAutumnGarden(game);
game.winterGarden = buildWinterGarden(game);
game.winterHall = buildWinterHall(game);
game.blanket = createBlanket(game);
installSceneryCulling(game);
game.summerGarden.cats = game.cats;
game.treeMoves = createTreeMoves(game);
game.houseLights = (k) => game.summerGarden.windows.setLit(k);
game.ui.toasts.onSound = (s) => {
  if (s.stinger) snd.music.stinger(s.stinger);
  const cue = s.sfx ? snd.sfx(s.sfx, s.opts) : null;
  return cue ? cue.lead : s.stinger ? snd.lead() : 0;
};
game.ui.bubbles = new Bubbles(document.getElementById('ui'), game);
game.ui.book = new RegisterBook(document.getElementById('ui'), () => active.play, () => state.register);
game.ui.book.getVolumes = () =>
  CHAPTERS.map((c) => {
    const cur = c.id === game.chapterDef.id;
    const sv = game.save.data && game.save.data.chapters[c.id];
    return { numeral: c.numeral, season: c.season, built: c.built, open: cur, n: cur ? registerCount() : sv ? Object.keys(sv.register).length : 0, total: cur ? sittableIds().length : 0 };
  });
game.ui.refreshBook = () => {
  const n = registerCount();
  game.ui.bookBtn.querySelector('.badge').textContent = n ? String(n) : '';
};
game.ui.bookBtn.addEventListener('click', () => {
  if (game.mode === 'play' || game.mode === 'end') game.ui.book.open();
});
game.ui.onBook = () => game.ui.book.open();
game.verbs = createVerbs(game, document.getElementById('ui'));
game.stage = createStage(game);
game.moments = createMoments(game, game.stage);
game.tender = createTender(game);
game.tenderScenes = createTenderScenes(game);
game.pet = createPet(game);
game.gardenLife = createGardenLife(game);
game.daydream = createDaydream(game);
game.toys = createToys(game); // (Summer's lesson toys: the Kick and the Song, played with taps)

// ---------------- sound: the game's hooks into the audio engine (all through game/sound.js, which can never throw) ----------------
snd.game = game;
{
  const _pv = new THREE.Vector3();
  const panOf = (x, y, z) => {
    _pv.set(x, y, z).project(camera);
    return Math.max(-1, Math.min(1, _pv.x * 0.9));
  };
  game.panOf = panOf;
  const surfaceAt = (c) => {
    const x = c.pos.x;
    const z = c.pos.z;
    if (game.chapterDef.id === 'winter' && c.supportY === null) return 'snow'; // (everything is under it)
    if ((game.chapterDef.id === 'summer' || game.chapterDef.id === 'autumn') && z > 12) {
      // the allotments: paving inside the greenhouse, trodden earth on the paths, grass between
      const G = L.allot.greenhouse;
      if (Math.abs(x - G.x) < G.hw && Math.abs(z - G.z) < G.hd + 0.4) return 'tile';
      for (const p of L.allot.paths) if (Math.abs(x - p.x) < p.hw + 0.15 && Math.abs(z - p.z) < p.hd + 0.15) return 'earth';
      return 'grass';
    }
    if (c.supportY !== null) {
      if (game.chapterDef.id !== 'spring') return 'wood';
      if (Math.abs(x - L.bench.x) < 0.6 && Math.abs(z - L.bench.z) < 1.1) return 'wood';
      if (Math.abs(x - L.shedStep.x) < 0.5 && Math.abs(z - L.shedStep.z) < 0.5) return 'wood';
      return 'stone';
    }
    if (game.world.heightAt(x, z) > 0.12) return 'stone'; // the doorstep and the flagstone
    for (const s of game.world.stones) if (Math.hypot(s.x - x, s.z - z) < 0.36) return 'stone';
    if (Math.abs(x - L.flagstone.x) < 1.1 && Math.abs(z - L.flagstone.z) < 1.1) return 'stone';
    if (game.chapterDef.id === 'autumn') return 'leaves'; // (the lawn is deep in fallen leaves)
    return 'grass';
  };
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  game.onFootfall = (c) => {
    const pip = c === game.pip;
    const surface = surfaceAt(c);
    snd.sfx('step', { surface, pitch: pip ? 1.25 : 1, volume: pip ? 0.55 : 0.8, pan: panOf(c.pos.x, 0.3, c.pos.z) });
    if (calm.matches || c.speed < 3.1 || c.supportY !== null || game.mode !== 'play') return;
    const {x,z} = c.pos;
    if (surface === 'leaves') game.autumnGarden.burst.at(x,.06,z,2,.86,1.58);
    if (surface === 'snow') game.winterGarden.puffs.burst(x,.09,z,3,.56,.68);
    if (game.chapterDef.id === 'spring' && surface === 'grass' && (z < -7.8 || z > 4.5 && x > 2))
      game.world.petals.scatter(c);
  };
  // (how far ahead of a paw landing its footstep must be asked for, so that it is heard as the paw lands)
  game.soundLead = () => snd.lead();
  /**
   * A cat's voice and its animation are one thing. When a voice sound is played, the cat's voice action that started in the
   * same frame (or the one that starts straight after it) is bound to the sound's cue: the jaw follows the recording, the
   * action lasts exactly as long as the sound, and its puffs wait for the syllables. A Dinner Song that comes with the full
   * wind-up is held back until the wind-up has peaked.
   */
  snd.onVocal = (name, phase, opts, cue, vb) => {
    const cat = /^pip/.test(name) || name === 'dinnerSongPip' ? game.pip : game.phoebus;
    const an = cat.anim;
    if (phase === 'pre') {
      const a = an.freshVoice();
      const delay = a && a.name === 'song' && !a.cue ? Math.max(0, Math.min(0.9, a.dur * 0.2)) : 0;
      return { a, delay };
    }
    if (!cue) return null;
    const cur = an.action;
    // (the cue's lead already includes any delay the sound was asked to wait)
    if (vb.a && cur === vb.a) an.bindCue(cue);
    else if (cur && cur.cue && cur.name === 'song' && /^dinner/.test(name)) an.extendCue(cue); // (a long song in two breaths)
    else if (cur && !cur.cue && (cur.name === 'squeak' || cur.name === 'song' || cur.name === 'meow') && cur.t > 0) an.bindCue(cue); // (the sound comes partway into a voice action that was already drawing breath)
    else an.pendingCue = { cue, delay: 0, at: an.t };
    return null;
  };
  game.onCatAction = (c, name, o) => {
    if (o && o.silent) return;
    const pip = c === game.pip;
    const v = (o && o.variant) || '';
    if (name === 'meow') {
      if (pip) snd.sfx(v === 'squeak' ? 'pipSqueak' : 'pipMew');
      else snd.sfx(v === 'song' ? 'dinnerSong' : v === 'chatter' ? 'chatter' : v === 'short' || v === 'tiny' ? 'meowShort' : 'meowLong');
    } else if (name === 'sneeze') snd.sfx('sneeze');
    else if (name === 'shake') snd.sfx('shake');
    else if (name === 'tumble') snd.sfx('thud');
    else if (name === 'flinch') snd.sfx(pip ? 'pipSqueak' : 'squeak', { volume: 0.7 });
    else if (name === 'groom' || name === 'lickHead' || name === 'lick') snd.sfx('lick');
    else if (name === 'chaseTurn') snd.sfx('whoosh', { volume: pip ? .18 : .29 });
    else if (name === 'leap') snd.sfx('boing', { volume: 0.7 });
    else if (name === 'dig') snd.sfx(game.chapterDef.id === 'winter' ? 'crunchSnow' : 'crunchLeaves', { volume: 0.8 });
  };
  game.onBirdTakeoff = (b) => snd.sfx('wingFlap', { size: b.sp.id === 'woodPigeon' || b.sp.id === 'magpie' ? 'pigeon' : 'small', pan: panOf(b.pos.x, b.pos.y, b.pos.z), volume: 0.7 });
  game.onBirdSing = (b) => {
    // sparse: only birds that are on screen, one song at a time
    if (game.mode === 'end' || game.time - (game._lastSong || -99) < (game.birdsQuiet ? 26 : 6)) return null;
    _pv.set(b.pos.x, b.pos.y, b.pos.z).project(camera);
    if (_pv.z > 1 || Math.abs(_pv.x) > 1.05 || Math.abs(_pv.y) > 1.05) return null;
    game._lastSong = game.time;
    const id = b.sp.id;
    // (no sound at all yet, before the first touch: the bird still sings, silently, as it always did)
    return snd.bird(id === 'smallBirds' ? 'sparrow' : id, Math.max(-1, Math.min(1, _pv.x * 0.9))) || (audio.status().state === 'running' ? null : { silent: true });
  };
  // the first touch anywhere unlocks audio (browsers need a gesture)
  window.addEventListener('pointerdown', () => snd.unlock(), { capture: true });
  window.addEventListener('keydown', () => snd.unlock(), { capture: true });
  snd.music.play('title');
  game.ui.muteBtn.classList.toggle('off', snd.muted);
  game.ui.muteBtn.addEventListener('click', () => {
    snd.setMuted(!snd.muted);
    game.ui.muteBtn.classList.toggle('off', snd.muted);
    snd.sfx('tap');
  });
}

game.ui.dialogue.now = () => game.time * 1000;
// whose thoughts these are: Phoebus's, except in Autumn once the player is Pip (an Autumn script may still set dialogue.thinker itself)
game.ui.dialogue.thinkerFn = () => game.ui.dialogue.thinker || (game.chapterDef.id === 'autumn' && game.player === game.pip ? 'Pip' : null);
game.ui.dialogue.onTyping = (line) => {
  if (line) for (const cat of game.cats) cat.anim.attention.line(cat, line, game.ui.dialogue.cps, game.time);
  game.phoebus.anim.speaking = !!line && line.who === 'phoebus';
  game.pip.anim.speaking = !!line && line.who === 'pip';
  game.winterGarden.conker.talking = !!line && line.who === 'conker';
};
game.phoebus.controller = (dt) => game.input.controller(dt);
game.phoebus.onStuck = () => game.input.clear();
game.pip.controller = (dt) => (game.pipAI.enabled ? game.pipAI.control(dt) : null);

game.drift = (to, sec) => {
  const from = game.cam.drift;
  game.tween((u) => (game.cam.drift = from + (to - from) * u), sec);
};
game.warm = (to, sec) => {
  game.tween((u) => {
    game.lighting.warm(to * u);
    game.world.beamBoost = 0.12 * to * u;
  }, sec);
};

// ---------------- chapter framework: save, players, verbs, Arts, dressing, growth ----------------
game.save = createSave(game);
game.save.load();
game.habits = createHabits(game);
if (game.save.data && game.save.data.audio) {
  snd.setMuted(game.save.data.audio.muted);
  if (game.save.data.audio.volume !== null) audio.setVolume({ master: game.save.data.audio.volume });
}
game.audioVolume = () => audio.getVolume().master;
game.lighting.paint = paintScenery(scene);
game.dressing = createDressing(game);

const VERB_ORDER = ['look', 'sit', 'knock', 'meow', 'bath', 'kick', 'song', 'weave', 'blink'];
/**
 * The ring's verbs: the chapter's own list, plus every Art learned so far. On Pip, while she is with him, there is always Blink
 * (it never runs out). On Phoebus himself (only during the Bath lesson) the ring is the Bath and his own Meow.
 */
game.verbList = (target = null) => {
  if (target && target.id === 'phoebus') return ['bath', 'meow'];
  const set = new Set([...game.chapterDef.verbs, ...Object.keys(state.arts).filter((a) => state.arts[a])]);
  if (target && target.id === 'pip' && game.follower === game.pip && game.player === game.phoebus && (game.pipAI.enabled || state.flags.pipFollowing)) set.add('blink');
  const all = VERB_ORDER.filter((v) => set.has(v));
  if (!target) return all;
  // only the verbs that pay off on this thing: Look always, Blink on Pip, and every verb with an authored reaction
  return all.filter((v) => v === 'look' || v === 'blink' || game.verbAuthored(target.id, v));
};
/** moments the scripts bind to a verb on a thing that has no lines of its own for it (Spring's lump: Knock digs up Mister Mouse) */
const VERB_BINDINGS = { spring: { lump: ['knock'] } };
const BIRDS = ['robin', 'blackbird', 'woodPigeon', 'smallBirds'];
/** does thing `id` have its own reaction to verb `v` in this chapter's story data (not the fallback)? */
game.verbAuthored = (id, v) => {
  const T = active.play.things[id];
  const b = VERB_BINDINGS[active.id];
  if (b && b[id] && b[id].includes(v)) return true;
  if (v === 'sit') {
    if (BIRDS.includes(id)) return !!(T && T.sit); // (nobody sits on a robin, even to be fair)
    if (active.id === 'autumn') return true; // (Autumn's fallback Sit, "Not now. I'll sit on it after.", is part of the chapter's feeling)
    if (active.id === 'winter' && game.winterHunt) return true; // (the hunt: Sit tests a place, and anything that isn't one gets `spots.wrong`)
    if (!T) return false;
    if (T.sit) return game.stage.sitAllowed(id);
    return !!T.sitRefused;
  }
  return !!(T && T[v]);
};
/** a new Art is learned: a flourish, the stinger, and the new paw glows the next time the ring opens */
game.learnArt = (id) => {
  if (state.arts[id]) return;
  state.arts[id] = true;
  state.newArt = id;
  const label = (game.chapterDef.arts && game.chapterDef.arts[id]) || id;
  game.ui.toasts.push(`<div class="t-lab">A new Art is learned</div><div class="t-nm">${label}</div>`, 'moment', { stinger: 'art' });
  for (let k = 0; k < 4; k++) game.wait(0.12 * k).then(() => game.stage.puffAt(game.player, 0.35 + 0.08 * k, { x: Math.cos(k * 1.7), z: Math.sin(k * 1.7) }));
  game.save.write();
};
game.unlockedChapters = () => {
  const out = [];
  const sv = game.save.data;
  CHAPTERS.forEach((c, i) => {
    if (sv && sv.finished && c.built) return void out.push({ id: c.id, numeral: c.numeral, season: c.season, title: c.title }); // (the whole game played through: every chapter is open)
    const prevDone = i === 0 || (sv && sv.chapters[CHAPTERS[i - 1].id] && sv.chapters[CHAPTERS[i - 1].id].completed);
    if (c.built && prevDone) out.push({ id: c.id, numeral: c.numeral, season: c.season });
  });
  return out;
};
/** switch to a built chapter's story data, world dressing, music, player and Pip's size */
game.openChapter = (id) => {
  const def = chapterById(id);
  if (!def || !def.built) return false;
  game.chapterDef = def;
  active.id = id;
  active.main = def.story.main;
  active.play = def.story.play;
  game.save.chapterId = id;
  if (id !== 'autumn') game.autumnGarden.tuft.wear(null);
  game.dressing.dress(def.dressing);
  game.area = 'garden';
  game.hotspots.setChapter(id);
  game.birds.setChapter(id);
  game.ui.setChapter({ season: def.season, title: def.title, endCard: def.story.main.endCard });
  game.setPipGrowth(def.pip.scale); // (also rebuilds the areas: the scenery and Pip's clearance depend on the chapter)
  game.setPlayer(def.player);
  // the cats' voices and this chapter's birds are decoded before anything can ask for them (after the first touch; before
  // it the engine is not running and nothing is heard or drawn as singing)
  snd.preload(['phoebus', 'pip', 'dinner', 'purr', 'robin', 'blackbird', 'blueTit', 'goldfinch', 'sparrow', 'pigeon']);
  return true;
};
/** Pip's size (she grows between chapters): her body scale, collision radius and nav clearance all follow */
game.setPipGrowth = (k) => {
  game.pip.setGrowth(k);
  game.buildAreas(game.chapterDef.id);
};
/** which cat the tap-to-walk input drives. Phoebus is absent when Pip is the player. */
game.setPlayer = (who) => {
  const a = who === 'pip' ? game.pip : game.phoebus;
  const b = a === game.pip ? game.phoebus : game.pip;
  game._player = a;
  game._follower = b;
  a.controller = (dt) => game.input.controller(dt);
  a.onStuck = () => game.input.clear();
  if (b === game.phoebus) {
    b.controller = null;
    b.root.visible = false;
    b.collide = false;
    game.pipAI.enabled = false;
  } else {
    b.controller = (dt) => (game.pipAI.enabled ? game.pipAI.control(dt) : null);
    b.onStuck = () => game.pipAI.rescue();
    game.phoebus.root.visible = true;
    game.phoebus.collide = true;
  }
  // (a kitten is framed closer than a grown cat; Pip grows between chapters, and by Autumn she is nearly his size)
  game.cam.sizeK = a === game.pip ? Math.min(1, 0.45 + 0.27 * game.pip.bodyScale) : 1;
  game.input.clear();
  game.cam.snap();
};

let chapter = game.chapterDef.create(game);
game.stopChapter = () => {
  game.tapHook = null;
  return chapter && chapter.stop && chapter.stop();
};
game.resumeBeat = (n) => {
  game.resetScene();
  game.ui.hideEndCard();
  game.timers.length = 0;
  game.watchers.length = 0;
  game.tweens.length = 0;
  chapter.start(n, { title: false, resume: true });
};
/**
 * Begin a chapter from its start (Continue on the end card, or picked from the chapter list). The choice tally, its history,
 * the Arts and Pip's carried things come across from the saved game; the Register and moments start fresh. `again` (Play again)
 * puts back what the chapter began with.
 */
/** a fresh start for the cats and the evening's switches (a chapter begins, or begins again): nothing from the last one lingers */
game.resetScene = () => {
  game.noSeparate = false;
  game.hotspotFilter = null;
  game.musicScale = 1;
  game.birdsQuiet = false;
  game.treeBeat = null;
  game.onTreeTap = null;
  {
    const to = game.world.occluders.find((o) => o.id === 'tree');
    if (to) to.noFade = false;
  }
  for (const c of game.cats) {
    c.rigY = null;
    c.tiltX = 0;
    c.perchFn = null;
    c.treeLoad = null;
    c._hang = null;
    c.stillTail = false;
    c.lowTail = false;
    c.tailNoOther = false; // (Summer's box: his tail stays under her. Left set, his tail ignored her for the rest of the session)
    c.crossing = 0;
    c.tailLow = false;
    c.airY = 0;
    c.supportY = null;
    c.collide = !(c === game.phoebus && !game.phoebus.root.visible);
    c.anim.climb = 0;
    c.anim.climbRate = 0;
    c.anim.wobble = 0;
    c.anim.noFlick = false;
    c.anim.tailFlick = 0;
    c.anim.tailLay = null;
    c.anim._tailLay = 0;
  }
  const dl = game.ui.dialogue;
  dl.cps = 80;
  dl.minHold = 0;
  game.human.ignore.clear();
  game.input._cancel();
  game.pet.reset();
  game.gardenLife.reset();
  game.daydream.reset();
  game.tender.reset();
  game.purrScripted = false;
  snd.loop('purr', false, { fade: 0.1 });
};
/**
 * Compile the shaders the chapter will need, now, behind the title or the chapter card. A lit material's shader depends on how many
 * lights there are and which cast shadows, so the torch's light coming on later would recompile every one of them at that moment (a
 * visible hitch). Only Autumn uses the torch, so compile both variants there.
 */
game.precompile = () => {
  const sp = game.chapterDef.id === 'autumn' && game.torch.spot;
  const vis0 = sp ? sp.visible : false;
  try {
    renderer.compile(scene, camera);
    if (sp) {
      sp.visible = !vis0;
      renderer.compile(scene, camera);
    }
  } finally {
    if (sp) sp.visible = vis0;
  }
};
game.startChapter = (id, { again = false, title = false } = {}) => {
  if (!game.openChapter(id)) return false;
  game.resetScene();
  game.ui.hideTitle();
  if (chapter && chapter.stop) chapter.stop(); // (the old chapter's run must not carry on underneath the new one)
  chapter = game.chapterDef.create(game);
  game.ui.hideEndCard();
  game.timers.length = 0;
  game.watchers.length = 0;
  game.tweens.length = 0;
  game.stage.reset();
  game.props.reset();
  game.summerGarden.reset();
  game.fx.reset();
  game.human.reset();
  game.torch.reset();
  game.moments.reset();
  game.verbs.reset();
  game.ui.toasts.clear();
  game.ui.book.close();
  game.birds.reset();
  game.pipAI.setBehavior('hold');
  game.pipAI.chase = null;
  if (again && game.chapterStart) {
    const c = game.chapterStart;
    state.tally = { ...c.tally };
    state.lastStyle = c.lastStyle;
    state.history = c.history.slice();
    state.answers = { ...c.answers };
    state.arts = { ...c.arts };
    state.flags = { ...c.flags };
    state.register = {};
    state.sits = {};
    state.moments = {};
    state.route = null;
  } else {
    if (id === 'spring') resetState();
    else game.save.beginChapter(id);
    game.chapterStart = { tally: { ...state.tally }, lastStyle: state.lastStyle, history: state.history.slice(), answers: { ...state.answers }, arts: { ...state.arts }, flags: { ...state.flags } };
  }
  game.ui.refreshBook();
  game.save.write(); // (the new chapter is now the current one: a reload resumes it at its start)
  chapter.start(0, { title, newChapter: true });
  game.precompile();
  return true;
};
/** Continue from the title screen into a saved game that is in a later chapter */
game.continueSaved = () => {
  const sv = game.save.summary();
  if (!sv || !game.openChapter(sv.chapter)) return false;
  game.resetScene();
  if (chapter && chapter.stop) chapter.stop();
  chapter = game.chapterDef.create(game);
  game.ui.hideTitle();
  game.save.apply();
  game.ui.refreshBook();
  game.chapterStart = { tally: { ...state.tally }, lastStyle: state.lastStyle, history: state.history.slice(), answers: { ...state.answers }, arts: { ...state.arts }, flags: { ...state.flags } };
  chapter.start(sv.beat, { title: false, resume: true });
  game.precompile();
  return true;
};

/** Play again: full in-place reset, then the opening plays again (no title, no reload). */
game.replay = () => {
  if (game.chapterDef.id !== 'spring') return game.startChapter(game.chapterDef.id, { again: true });
  game.ui.hideEndCard();
  game.timers.length = 0;
  game.watchers.length = 0;
  game.tweens.length = 0;
  resetState();
  game.stage.reset();
  game.props.reset();
  game.moments.reset();
  game.verbs.reset();
  game.ui.toasts.clear();
  game.ui.book.close();
  game.ui.refreshBook();
  game.birds.reset();
  game.world.daff.flat.value.w = 0;
  game.world.daff.flat2.value.w = 0;
  game.world.daff.nod.value.w = 0;
  game.pipAI.setBehavior('hold');
  game.pipAI.chase = null;
  game.input._cancel();
  game.pet.reset();
  game.gardenLife.reset();
  game.daydream.reset();
  game.tender.reset();
  game.purrScripted = false;
  chapter.start(0, { title: false });
};
game.ui.onReplay = game.replay;
game.ui.onContinue = () => {
  const n = nextBuilt(game.chapterDef.id);
  if (n) game.startChapter(n.id);
};

resize();
game.phoebus.setPos(L.start.x, L.start.z, 0);
game.pip.setPos(L.flap.x, L.flap.z - 0.15, 0);

const _av = new THREE.Vector3();
let _duck = false;
let _ms = 1;
let _purr = false;
function soundUpdate(dt) {
  try {
    audio.update(dt);
  } catch (e) { /* */ }
  // the music sits a little lower while somebody is talking
  const talk = game.ui.dialogue.visible;
  const ms = game.musicScale ?? 1;
  if (talk !== _duck || ms !== _ms) {
    _duck = talk;
    _ms = ms;
    try {
      audio.setVolume({ music: (talk ? 0.42 : 0.7) * (game.musicScale ?? 1) });
    } catch (e) { /* */ }
  }
  // the sprinkler: its hiss while the water runs, and a tck for every step the jet takes (none while it rests at the end of a
  // sweep), and a breathy whip as it swings back
  const sp = game.sprinkler;
  const wet = sp.on || sp.level > 0.08;
  if (wet) snd.loop('sprinkler', true, { volume: 0.5 * Math.min(1, sp.level + 0.2) });
  else snd.loop('sprinkler', false, { fade: 0.4 });
  {
    const phi = sp.phi();
    const lead = snd.lead();
    // (ask a little ahead, by the sound's lead, so each tck is heard as the head clicks round)
    const ahead = sp.level > 0.3 ? sp.phi(sp.time + lead) : phi;
    const STEP = 0.16;
    const k = Math.floor(ahead / STEP);
    if (wet && sp.level > 0.3 && _sprK !== null && k !== _sprK) {
      snd.sfx('sprTick', { volume: 0.55 * Math.min(1, sp.level), pan: game.panOf(sp.x, 0.2, sp.z) });
      const half = Math.floor(ahead / Math.PI);
      if (half !== _sprHalf && _sprHalf !== null) snd.sfx('sprWhip', { volume: 0.4, pan: game.panOf(sp.x, 0.2, sp.z) });
      _sprHalf = half;
    }
    _sprK = wet ? k : null;
    if (!wet) _sprHalf = null;
  }
  // two cats settled close together (the sunbeam, the ending): a very soft purr, from the moment both are down
  // (a scene that stages its own purr, the first one, sets game.purrScripted and drives it itself)
  const a = game.phoebus;
  const b = game.pip;
  const down = (c) => c.anim.sit + c.anim.lie + c.anim.curl + c.anim.flop > 0.8;
  const settled = !game.purrScripted && down(a) && down(b) && Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z) < 1.4 && game.chapterDef.id === 'spring' && (/^(5|6)/.test(state.beat) || game.purrOk) && game.mode !== 'end';
  const purring = settled;
  if (!game.purrScripted && purring !== _purr) {
    _purr = purring;
    if (purring) snd.sfx('purrStart');
    snd.loop('purr', purring, { volume: game.purrVolume || 0.35, fade: settled ? 1.5 : 0.8 });
  } else if (game.purrScripted) _purr = false;
}
let _sprK = null;
let _sprHalf = null;
let idleT = 0;
// a cat lying on top of the other (cat.restOn = other): after both have moved and posed for the frame, it is lifted just clear of
// her (never through her, never floating: the staging lowers it, this keeps it on her) — the same frame, so a pose change cannot lag
const _roA = [];
const _roB = [];
function restOnOthers() {
  for (const c of game.cats) {
    const o = c.restOn;
    if (!o || !c.root.visible) continue;
    let lifted = 0;
    for (let i = 0; i < 40; i++) {
      c.root.updateMatrixWorld(true);
      catSpheres(c, _roA);
      catSpheres(o, _roB);
      let worst = -1;
      for (const p of _roA) for (const q of _roB) worst = Math.max(worst, p.r + q.r - Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z));
      if (worst < -0.003) break;
      const dy = Math.max(0.004, worst + 0.004);
      c.root.position.y += dy;
      lifted += dy;
    }
    void lifted; // (not kept: each frame it is found again from where the staging puts it)
  }
}
// the tails' contact solve: once every body has moved for the frame, each tail bends out of the scenery, the ground, the other cat and the legs
const _tsA = [];
const _tsB = [];
const _tsOthers = [];
const _tsGround = (x, z) => game.world.heightAt(x, z);
/**
 * Touching, never through: while a scene has the cats (not in free play), anything the frame has done after the usual separation, a
 * scripted step that is not separated, a pose easing in, a turn that swings a head across, can leave one in the other. Last thing in the
 * frame she is slid out of him along the line between the two spheres deepest in each other, until their bodies just touch; a scripted
 * step whose end is in him stops where she is. Scenes that keep the bodies apart by their poses (`noSeparate`) and the hole in the fence
 * are left alone. (Winter has its own pass, winterB's keepApart, which this stands in for elsewhere.)
 */
const _kaA = [];
const _kaB = [];
function keepApartInScenes() {
  const ph = game.phoebus;
  const pip = game.pip;
  if (game.chapterDef.id === 'winter' || game.mode === 'play' || game.noSeparate || pip.crossing || ph.crossing) return;
  if (!ph.root.visible || !pip.root.visible || pip.visibleScale < 0.99 || ph.visibleScale < 0.99) return;
  catSpheres(ph, _kaA, true);
  catSpheres(pip, _kaB, true);
  let worst = 0;
  for (const a of _kaA) {
    for (const b of _kaB) {
      worst = Math.max(worst, a.r + b.r - Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z));
    }
  }
  if (worst < 0.004) return;
  const x0 = pip.pos.x;
  const z0 = pip.pos.z;
  separate3D(pip, ph, 1, 0, { bodies: true, margin: 0.004 });
  let dx = pip.pos.x - x0;
  let dz = pip.pos.z - z0;
  const m = Math.hypot(dx, dz);
  if (m > 0.12) {
    dx *= 0.12 / m;
    dz *= 0.12 / m;
  }
  pip.pos.x = x0 + dx;
  pip.pos.z = z0 + dz;
  pip.root.position.x = pip.pos.x;
  pip.root.position.z = pip.pos.z;
  pip.root.updateMatrixWorld(true);
  const t = pip.task;
  if (t && t.ghost && Math.hypot(t.x - pip.pos.x, t.z - pip.pos.z) < 0.45) pip.cancelTask();
}
function solveTails(dt) {
  const [a, b] = [game.phoebus, game.pip];
  if (game.tailSolveOff) return; // (debug: to measure what it costs, or see what the tails do without it)
  const shown = (c) => c.root.visible && c.visibleScale > 0.5;
  for (const [cat, other, theirs] of [[a, b, _tsB], [b, a, _tsA]]) {
    if (!shown(cat)) continue;
    _tsOthers.length = 0;
    if (shown(other) && !cat.tailNoOther) {
      catSpheres(other, theirs);
      _tsOthers.push(theirs);
    }
    if (game.human.shown && game.human.root.visible && !game.human.ignore.has(cat)) _tsOthers.push(game.human.spheres());
    solveTail(cat, dt, _tsOthers, _tsGround);
  }
}
function update(dt) {
  // A portrait borrows the character's rig. Keep the adventure exactly
  // where it was, including its timers, camera, AI and queued story beats.
  if (game.pet.active) {
    game.pet.update(dt);
    try { audio.update(dt); } catch { /* Sound is optional. */ }
    return;
  }
  game.time += dt;
  for (let i = game.timers.length - 1; i >= 0; i--) {
    const t = game.timers[i];
    t.t -= dt;
    if (t.t <= 0) {
      game.timers.splice(i, 1);
      t.res();
    }
  }
  for (let i = game.tweens.length - 1; i >= 0; i--) {
    const t = game.tweens[i];
    t.t += dt;
    const u = Math.min(1, t.t / t.dur);
    t.fn(u * u * (3 - 2 * u));
    if (u >= 1) game.tweens.splice(i, 1);
  }
  for (let i = game.watchers.length - 1; i >= 0; i--) {
    const w = game.watchers[i];
    if (w.fn()) {
      game.watchers.splice(i, 1);
      w.res();
    }
  }

  // Phoebus sits after a while if left alone
  if (game.mode === 'play') {
    const P = game.player;
    if (P.speed > 0.3 || game.input.order || P.anim.action?.name === 'tailChase') {
      idleT = 0;
      if (P.mode === 'sit') P.mode = 'stand';
    } else if ((idleT += dt) > 7 && P.mode === 'stand' && !P.anim.busy) P.mode = 'sit';
  }

  {
    const F = L.flagstone;
    const SP = L.sunPatch;
    for (const c of game.cats) {
      const d = Math.hypot(c.pos.x - F.x, c.pos.z - F.z);
      const d2 = Math.hypot(c.pos.x - SP.x, c.pos.z - SP.z);
      c.anim.warm += ((d < 1.35 || d2 < 0.7 ? 1 : 0) - c.anim.warm) * Math.min(1, dt * 2.5);
    }
  }
  updateWet(game, dt);
  game.input.updateHold();
  game.tender.update(dt);
  game.habits.update(dt);
  game.daydream.update(dt);
  game.phoebus.anim.attention.update(game, game.phoebus, game.pip, dt);
  game.pip.anim.attention.update(game, game.pip, game.phoebus, dt);
  game.phoebus.update(dt);
  game.pip.update(dt);
  if (!game.phoebus.root.visible) {
    // Phoebus is not in this chapter: keep his hidden self under Pip so nothing reacts to him elsewhere
    game.phoebus.pos.x = game.pip.pos.x;
    game.phoebus.pos.z = game.pip.pos.z;
  } else if ((!(game.pip.task && game.pip.task.ghost) || game.mode === 'weave') && game.pip.pos.z > -11.7 && game.pip.visibleScale > 0.99 && !game.pip.crossing) {
    // (not while she is going through the hole in the fence: she is on its line, and shoved off it she would go through the boards)
    // (Winter: Pip is nearly his size and leads; when they meet it is she who steps aside: him being shoved back while he walks to
    // where the player sent him leaves him walking on the spot, short of it, for ever)
    // Then the scenery: being shoved by him must not push her into it. Her footprint (Summer, Winter: the nearest legal spot) and, for a
    // big Pip, her body: shoved toward a wall, the wall wins. Pinned between him and a wall she slides along it (a few passes of each); only
    // in free play, when that is not enough, does he give way: in a scene he stands where the scene put him.
    const pipOut = () => {
      let m = 0;
      const x0 = game.pip.pos.x;
      const z0 = game.pip.pos.z;
      if ((game.chapterDef.id === 'summer' || game.chapterDef.id === 'winter') && game.pip.collide && !(game.pip.task && game.pip.task.ghost)) game.pip.col.resolve(game.pip.pos, game.pip.radius, true);
      m += Math.hypot(game.pip.pos.x - x0, game.pip.pos.z - z0);
      m += game.pip.keepBodyOut();
      game.pip.root.position.x = game.pip.pos.x;
      game.pip.root.position.z = game.pip.pos.z;
      return m;
    };
    if (!game.noSeparate) {
      separate3D(game.pip, game.phoebus, 1, game.phoebus.fwd > 0.3 && game.chapterDef.id !== 'winter' ? 0.6 : 0);
      for (let i = 0; i < 3 && pipOut() > 0.002; i++) separate3D(game.pip, game.phoebus, 1, 0);
      pipOut();
      // (still in him, pinned against something: in free play he gives way; in a scene too, but only the part she cannot)
      if (game.mode === 'play') separate3D(game.pip, game.phoebus, 0, 1);
      else separate3D(game.pip, game.phoebus, 0, 1, { margin: 0.01 });
    } else pipOut();
  }
  restOnOthers(); // (here as well as below: the hands that rest on a cat's head must find it where it really is this frame)
  game.human.update(dt);
  game.torch.update(dt);
  if (game.human.shown) {
    // the legs and the cats keep out of each other, and the cats out of each other: two passes, so that pushing one out of the legs does not push it into the other cat
    game.human.separate();
    if (game.phoebus.root.visible && game.pip.visibleScale > 0.99 && !game.noSeparate) separate3D(game.pip, game.phoebus, 1, 0.5);
    game.human.separate();
  }
  game.fx.update(dt);
  game.sprinkler.update(dt);
  game.gardenLife.update(dt);
  game.birds.update(dt);
  game.droplets.update(dt);
  game.world.update(dt, game.cats);
  if (game.chapterDef.id === 'summer') game.summerGarden.tree.setLoads(game.cats.filter((c) => c.treeLoad).map((c) => c.treeLoad));
  game.summerGarden.update(dt);
  game.allot.update(dt);
  game.autumnGarden.update(dt);
  game.winterGarden.update(dt);
  game.winterHall.update(dt);
  game.props.update(dt);
  game.ui.toasts.update(dt);
  game.moments.update(dt);
  game.ui.bookBtn.classList.toggle('show', (game.mode === 'play' || game.mode === 'end') && !game.ui.book.isOpen);
  game.ui.muteBtn.classList.toggle('show', (game.mode === 'play' || game.mode === 'end') && !game.ui.book.isOpen);
  restOnOthers();
  game.blanket.update(dt);
  if (game.winterB && game.winterB.update) game.winterB.update(dt);
  keepApartInScenes();
  if (game.chapterDef.id === 'autumn') game.autumnB?.touch?.();
  solveTails(dt);
  soundUpdate(dt);
  if (game.clip) testsMod?.sampleClip(game);
  game.goal.update(dt);
  game.destMarker.update(dt);
  // the cat flap swings while Pip is in the doorway
  {
    const p = game.pip.pos;
    const sm = (a, b, x) => Math.max(0, Math.min(1, (x - a) / (b - a)));
    const open = Math.abs(p.x) < 0.5 ? Math.min(sm(-12.8, -12.3, p.z), 1 - sm(-11.6, -10.9, p.z)) : 0;
    // The flap must lift above the ears, including while Pip looks up at Phoebus.
    const heldUp = game.chapterDef.id === 'spring' && !game.pipAI.enabled && p.z < -11.4;
    game.world.flap.target = (heldUp ? 2.78 : 1.62) * open * open * (3 - 2 * open);
    if (open > 0.35 !== !!game._flapOn) {
      game._flapOn = open > 0.35;
      if (game.mode !== 'convo' || game.pipAI.enabled) snd.sfx('flap', { volume: 0.6 });
    }
  }
  {
    // edge arrow toward the goal when it is off-screen
    const gp = game.goal.pos;
    let show = false;
    if (gp && game.mode === 'play') {
      _av.set(gp.x, 0.3, gp.z).project(camera);
      const off = _av.z > 1 || Math.abs(_av.x) > 0.92 || _av.y < -0.9 || _av.y > 0.86;
      if (off) {
        let dx = _av.x;
        let dy = _av.y;
        if (_av.z > 1) { dx = -dx; dy = -dy; }
        const m = Math.max(Math.abs(dx) / 0.84, Math.abs(dy) / 0.8, 1e-3);
        game.ui.setArrow(true, ((dx / m) * 0.5 + 0.5) * innerWidth, (-(dy / m) * 0.5 + 0.5) * innerHeight, (Math.atan2(dx, dy) * 180) / Math.PI);
        game.ui.arrowPos = { x: ((dx / m) * 0.5 + 0.5) * innerWidth, y: (-(dy / m) * 0.5 + 0.5) * innerHeight };
        show = true;
      }
    }
    if (!show) {
      game.ui.setArrow(false);
      game.ui.arrowPos = null;
    }
  }
  game.zzz.update(dt);
  if (!game.camHold) game.cam.update(dt);
  // Use the same view as the rendered cats.
  game.ui.bubbles.update(dt);
  game.hotspots.update(dt);
  updateLookUI(dt);
  // Summer's pear crown fades in a round hole round each cat that it would hide (two points per cat: the body and the head)
  if ((game.chapterDef.id === 'summer' || game.chapterDef.id === 'autumn' || game.chapterDef.id === 'winter') && game.summerGarden.root.visible) {
    const hp = (game._holePts ||= [new THREE.Vector3(), new THREE.Vector3()]);
    const tg = (game._holeT ||= []);
    tg.length = 0;
    for (const c of game.cats) {
      if (!c.root.visible || c.visibleScale < 0.5 || Math.hypot(c.pos.x - 5.6, c.pos.z - 7.2) > 4.5) continue;
      c.root.updateMatrixWorld(true);
      c.rig.torso.getWorldPosition(hp[0]);
      c.rig.head.getWorldPosition(hp[1]);
      const k = c.bodyScale;
      tg.push({ x: hp[0].x, y: hp[0].y, z: hp[0].z, r: 0.42 * k + 0.1 }, { x: hp[1].x, y: hp[1].y, z: hp[1].z, r: 0.3 * k + 0.1 });
    }
    game.summerGarden.tree.setHole(camera.position, tg);
  }
  game.dressing.cull();
  game.lighting.follow(game.cam.look.x, game.cam.look.z, camera.position, game.time);
  if (debug) {
    const t = state.tally;
    game.ui.setDebug(
      `beat ${state.beat}\nbeside ${t.beside}  ahead ${t.ahead}  pace ${t.pace}\nlead ${leadingStyle()}  last ${state.lastStyle}\nroute ${state.route}  pip ${game.pipAI.behavior}/${game.pipAI.sub}\nbirds ${game.birds.count} flying ${game.birds.flying}`
    );
  }
}

// ---- looking around: the back-to-Phoebus button, the quiet edge markers and the one-time hint ----
game.ui.arrow.addEventListener('click', () => {
  if (game.mode !== 'play' || !game.goal.pos || !game.ui.arrowPos) return;
  if (game.tender && game.tender.tapGate()) return;
  game.verbs.closeRing();
  const { x, z } = game.goal.pos;
  game.input.orderGround(x, z);
});
game.ui.backBtn.addEventListener('click', () => game.cam.glideBack());
const _hudRects = [];
let _hudT = 0;
const _rect = (el, grow = 0) => {
  if (!el) return;
  const r = el.getBoundingClientRect();
  if (r.width > 0) _hudRects.push({ l: r.left - grow, r: r.right + grow, t: r.top - grow, b: r.bottom + grow });
};
const lookUI = { hintT: 0, hintOn: false, sit: null };
function updateLookUI(dt) {
  const ui = game.ui;
  const cam = game.cam;
  const play = game.mode === 'play' && !ui.book.isOpen && !ui.dialogue.visible;
  // the beat hint is shown only while the player has control: any scene, conversation or moment takes it away until control is back
  ui.gateHint((play || (game.mode === 'tap' && !ui.dialogue.visible)) && !game.stage.busy && !(game.moments && game.moments.busy) && !game.ui.endShown); // ('tap': one tap wanted, anywhere: Autumn's cat flap)
  const W = innerWidth;
  const H = innerHeight;
  // back to Phoebus: panned away and he is off the screen
  let showBack = false;
  if (play && cam.canLook() && cam.panned > 1.2) {
    const P = game.player.pos;
    _av.set(P.x, 0.4, P.z).project(camera);
    showBack = _av.z > 1 || Math.abs(_av.x) > 0.93 || _av.y > 0.9 || _av.y < -0.88;
  }
  ui.backBtn.classList.toggle('show', showBack);
  // the one-time hint (Spring, the first time the player has control)
  if (game.chapterDef.id === 'spring' && !state.hints.look) {
    const ready = play && cam.canLook() && !ui.toasts.busy && !game.stage.busy;
    if (ready) lookUI.hintT += dt;
    if (cam.dragged > 0 || lookUI.hintT > 6) {
      state.hints.look = true;
      if (game.save) game.save.write();
    }
    lookUI.hintOn = ready && lookUI.hintT > 0.8;
  } else lookUI.hintOn = false;
  ui.lookHint.classList.toggle('show', lookUI.hintOn);
  game.pet.offer(play);
  // quiet edge markers for sittable things not in the Register yet, off the screen, within 12 m (nearest first, three at most)
  const finds = ui.finds;
  let n = 0;
  // (only once he has stood still a few seconds: a nudge for a player who has stopped, never a checklist on screen while walking)
  const still = play && !game.input.order && game.player.speed < 0.15 && !game.stage.busy;
  lookUI.stillT = still ? (lookUI.stillT || 0) + dt : 0;
  if (play && cam.canLook() && cam.zoomE < 0.6 && lookUI.stillT > 3.5) {
    if (!lookUI.sit || lookUI.sitFor !== active.id) {
      lookUI.sit = new Set(sittableIds());
      lookUI.sitFor = active.id;
    }
    _hudT -= dt;
    if (_hudT <= 0) {
      _hudT = 0.2;
      _hudRects.length = 0;
      _rect(document.querySelector('.hud-top'), 6);
      _rect(ui.toasts.el, 6);
      _rect(ui.bookBtn, 8);
      _rect(ui.muteBtn, 8);
      _rect(game.pet.button, 8);
      _rect(ui.backBtn, 12);
      _rect(ui.lookHint, 8);
    }
    const P = game.player.pos;
    const best = new Map();
    // (a chapter can point them at something else: Autumn's search points them at his places she has not checked yet)
    const custom = game.edgeFinds ? game.edgeFinds() : null;
    const ids = custom ? custom.ids : lookUI.sit;
    for (const h of game.hotspots.live) {
      if (!ids.has(h.id) || (custom ? custom.done(h.id) : state.register[h.id])) continue;
      const d = Math.hypot(h.x - P.x, h.z - P.z);
      if (d > (custom ? custom.range : 12)) continue;
      _av.set(h.x, h.y, h.z).project(camera);
      const behind = _av.z > 1;
      if (!behind && Math.abs(_av.x) < 0.97 && Math.abs(_av.y) < 0.97) continue; // already in view
      const prev = best.get(h.id);
      if (!prev || d < prev.d) best.set(h.id, { d, x: behind ? -_av.x : _av.x, y: behind ? -_av.y : _av.y });
    }
    const list = [...best.values()].sort((a, b) => a.d - b.d).slice(0, 3);
    const gp = game.goal.pos;
    for (const c of list) {
      const m = Math.max(Math.abs(c.x) / (1 - 26 / (W / 2)), Math.abs(c.y) / (1 - 26 / (H / 2)), 1e-3);
      let px = ((c.x / m) * 0.5 + 0.5) * W;
      let py = (-(c.y / m) * 0.5 + 0.5) * H;
      let ok = true;
      for (let pass = 0; pass < 2 && ok; pass++) {
        for (const r of _hudRects) {
          if (px > r.l - 11 && px < r.r + 11 && py > r.t - 11 && py < r.b + 11) {
            if (pass === 1) ok = false;
            else py = py < H / 2 ? r.b + 12 : r.t - 12;
          }
        }
      }
      if (ok && game.goal.pos && ui.arrowPos && Math.hypot(ui.arrowPos.x - px, ui.arrowPos.y - py) < 56) ok = false;
      if (!ok) continue;
      const f = finds[n++];
      f.style.transform = `translate(${px.toFixed(1)}px,${py.toFixed(1)}px)`;
      f.classList.add('show');
    }
  }
  for (let i = n; i < finds.length; i++) finds[i].classList.remove('show');
}

game._step = update;
game.renderNow = () => {
  if (game.pet.cat) return game.pet.render(renderer);
  renderer.render(scene, camera);
};
const meter = new URLSearchParams(location.search).has('perf') ? createFrameMeter(renderer) : null;
let last = 0;
let shadowFrame = 0;
document.addEventListener('visibilitychange', () => {
  last = 0;
  meter?.reset();
});
function frame(now) {
  requestAnimationFrame(frame);
  if (document.hidden && !debug) return;
  // A 120 Hz phone needs only every second tick. Allow normal jitter at
  // 60 Hz without accidentally turning a slightly early frame into 30 Hz.
  if (last && now - last < 9.5) return;
  if (last && !(game.ui.book.isOpen && width <= 560)) {
    const quality = coat.quality;
    coat.pace(now-last);
    if (quality !== coat.quality) sizeBuffer();
  }
  const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
  last = now;
  if (!game.paused) update(dt);
  // The opaque Register covers the entire canvas below its CSS max-width.
  // Continue the story and audio so closing the book is seamless.
  if (game.ui.book.isOpen && window.innerWidth <= 560) {
    meter?.reset();
    return;
  }
  // the shadow pass is most of the overview's cost (the whole garden casts): pinched right out, where every shadow is a few pixels,
  // it is redrawn every fourth frame; otherwise every frame
  shadowFrame = (shadowFrame + 1) % 4;
  renderer.shadowMap.needsUpdate = !!game.pet.cat || !(game.cam && game.cam.zoomE > 0.6) || shadowFrame === 0;
  inLoop = true;
  game.renderNow();
  inLoop = false;
  meter?.sample(now);
}
requestAnimationFrame(frame);

// Match the lighting of a new game to a resumed Spring chapter.
game.dressing.dress(game.chapterDef.dressing);
chapter.start(0, { title: true });
game.precompile();

if (debug) {
  window.__game = {
    state,
    game,
    dress: (n) => game.dressing.dress(n),
    playAs: (who) => game.setPlayer(who),
    audio,
    vol: volumesMod,
    audioLog: snd.log,
    snd,
    birds: game.birds,
    pause(on = true) {
      game.paused = on;
    },
    /** advance the simulation by `sec` seconds without waiting for animation frames (headless testing) */
    step(sec = 1) {
      for (let t = 0; t < sec; t += 1 / 30) update(1 / 30);
      game.renderNow();
    },
    /** like step(), but lets promises (the scripted scenes) run between frames: await it */
    async stepAsync(sec = 1) {
      for (let t = 0; t < sec; t += 1 / 30) {
        update(1 / 30);
        await testsMod.tick();
      }
      game.renderNow();
    },
    stage: game.stage,
    human: game.human,
    treeMoves: () => game.treeMoves,
    fx: game.fx,
    props: game.props,
    moments: game.moments,
    verbs: game.verbs,
    teleport(x, z) {
      game.phoebus.setPos(x, z);
      game.input.clear();
      game.cam.snap();
    },
    skipToBeat(n) {
      game.ui.hideEndCard();
      game.ui.hideTitle();
      game.timers.length = 0;
      game.watchers.length = 0;
      chapter.start(n);
    },
    /** manual director for looking at scenes: dir.runTo('regex', extraSec) taps through dialogue until a line (or choice) matching appears, steps `extra` more seconds, and pauses */
    dir: {
      style: 'beside',
      /** fresh Summer at beat n, no transitions, debug panel hidden */
      async init(n, style = 'beside', choice = null) {
        const st = document.createElement('style');
        st.textContent = '*{transition:none!important;animation-duration:0s!important}';
        document.head.appendChild(st);
        window.hideDbg = () => {
          const x = [...document.querySelectorAll('div,pre')].find((e) => /^beat /.test(e.textContent) && e.children.length === 0);
          if (x) x.style.display = 'none';
        };
        game.startChapter('summer');
        await window.__game.stepAsync(1);
        window.__game.skipToBeat(n);
        window.__game.dir.style = style;
        window.__game.dir.choice = choice;
        await window.__game.stepAsync(0.3);
        window.hideDbg();
        return 'init ' + n;
      },
      async runTo(pat, extra = 0, maxSec = 300) {
        const dlg = game.ui.dialogue;
        const re = new RegExp(pat, 'i');
        game.paused = true;
        let t = 0;
        while (t < maxSec) {
          const txt = dlg.visible ? (dlg.state === 'choice' ? dlg.choicesEl.innerText : (dlg.cur && dlg.cur.text) || '') : '';
          if (dlg.visible && re.test(txt)) {
            if (extra > 0) await window.__game.stepAsync(extra);
            game.paused = true;
            return 'hit: ' + txt.slice(0, 60) + ' | beat=' + state.beat;
          }
          if (dlg.visible && dlg.state === 'choice') {
            const opts = [...dlg.choicesEl.querySelectorAll('button')];
            const want = ['beside', 'ahead', 'pace'].indexOf(window.__game.dir.style);
            const byRe = window.__game.dir.choice ? opts.find((b) => new RegExp(window.__game.dir.choice, 'i').test(b.innerText)) : null;
            (byRe || opts[Math.max(0, want)] || opts[0]).click();
          } else if (dlg.visible && (dlg.state === 'typing' || dlg.state === 'waiting')) document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 200, clientY: 300 }));
          if (game.mode === 'tree' && game.treeBeat && game.treeBeat.awaiting && game.treeBeat.dot) {
            const d = game.treeBeat.dot;
            game.input.tapWorld(d.x, d.z, d.y);
          }
          await window.__game.stepAsync(0.2);
          t += 0.2;
        }
        return 'timeout beat=' + state.beat + ' mode=' + game.mode;
      },
    },
    navTest: (n) => testsMod.navTest(game, n),
    navTrace: (...a) => testsMod.navTrace(game, ...a),
    verbTest: (only) => testsMod.verbTest(game, only),
    /** run a long test in the background: bg('verbTest', [...ids]) then poll bgResult() */
    bg(name, ...args) {
      window.__bg = { name, done: false, result: null };
      Promise.resolve(window.__game[name](...args)).then((r) => { window.__bg.done = true; window.__bg.result = r; }, (e) => { window.__bg.done = true; window.__bg.result = { crashed: String(e && e.stack || e) }; });
      return 'started';
    },
    momentTest: () => testsMod.momentTest(game),
    autoplay: (o) => testsMod.autoplay(game, o),
    audioTest: () => testsMod.audioTest(game),
    saveTest: () => testsMod.saveTest(game),
    syncTest: () => testsMod.syncTest(game),
    tenderTest: () => testsMod.tenderTest && testsMod.tenderTest(game),
    weaveTest: () => testsMod.weaveTest(game),
    summerRouteTest: (styles) => testsMod.summerRouteTest(game, styles),
    autumnRouteTest: (routes) => testsMod.autumnRouteTest(game, routes),
    shotTest: (only) => testsMod.shotTest(game, only),
    shotAt: (name, pat, extra) => testsMod.shotAt(game, name, pat, extra),
    shotReel: (name, pts) => testsMod.shotReel(game, name, pts),
    showReel: (i) => testsMod.showReel(i),
    /** shotAt, then render (localStorage cleared first) */
    async freeze(name, pat, extra) {
      try { localStorage.clear(); } catch (e) { /* */ }
      const r = await testsMod.shotAt(game, name, pat, extra);
      game.renderNow();
      return r;
    },
    /** both heads' world positions */
    heads() {
      const f = (c) => {
        c.root.updateMatrixWorld(true);
        return c.rig.head.getWorldPosition(new THREE.Vector3());
      };
      return { hp: f(game.phoebus), hq: f(game.pip) };
    },
    /** try an authored shot (with fit) on the frozen scene, from a point between the heads (f: 0 his, 1 hers); returns where fit put it */
    tryShot(f, ox, oy, oz, ly = -0.1, who) {
      const { hp, hq } = window.__game.heads();
      const M = hp.clone().lerp(hq, f);
      game.camHold = false;
      game.cam.setShot({ pos: [M.x + ox, M.y + oy, M.z + oz], look: [M.x, M.y + ly, M.z], rate: 2, fit: who || (() => [game.phoebus, game.pip]), snap: true });
      for (let i = 0; i < 12; i++) game.cam.update ? game.cam.update(1 / 30) : game._step(0);
      renderer.render(scene, camera);
      return [camera.position.x - M.x, camera.position.y - M.y, camera.position.z - M.z].map((v) => +v.toFixed(2));
    },
    toyTest: () => testsMod.toyTest(game),
    featherTest: () => testsMod.featherTest(game),
    pacingTest: (o) => testsMod.pacingTest(game, o),
    play: (id, verb, o) => testsMod.playScene(game, id, verb, o),
    keep: (on = true) => (game.paused = on),
    seatMetrics: (id) => testsMod.seatMetrics(game, id),
    visTest: (step, min, only) => testsMod.visTest(game, step, min, only),
    catVisible: (cat, ignoreCats) => testsMod.catVisible(game, cat || game.phoebus, ignoreCats),
    camBad: () => testsMod.camBad(game),
    panTest: () => testsMod.panTest(game),
    frameStats: (c) => testsMod.frameStats(game, c),
    /** one frame's cost as rendered now (the shadow pass included): draw calls, triangles, shader programs */
    drawStats() {
      renderer.render(scene, camera);
      const i = renderer.info;
      return { calls: i.render.calls, triangles: i.render.triangles, programs: i.programs ? i.programs.length : null, geometries: i.memory.geometries, textures: i.memory.textures };
    },
    clipReport: (on = true) => {
      if (on) testsMod.startClip(game);
      else return testsMod.clipTable(game);
    },
    tapWorld: (x, z, y) => game.input.tapWorld(x, z, y),
    /** Autumn, for looking at it: au.go(beat) starts the chapter fresh and resumes at that beat (paused, transitions off); au.to('regex', s)
     * taps through to a line; au.adv() reads on until control comes back; au.tapGoal() walks to the glowing paw with real taps */
    au: {
      async go(beat = 0, sec = 1) {
        if (!document.getElementById('auCss')) {
          const st = document.createElement('style');
          st.id = 'auCss';
          st.textContent = '*{transition:none!important;animation-duration:0s!important}.debug{display:none!important}';
          document.head.appendChild(st);
        }
        game.paused = true;
        try { localStorage.clear(); } catch (e) { /* */ }
        game.save.load();
        game.startChapter('autumn');
        await window.__game.stepAsync(0.3);
        if (beat) game.resumeBeat(beat);
        await window.__game.stepAsync(sec);
        document.querySelector('.fade').style.opacity = '0';
        return state.beat;
      },
      async to(pat, extra = 0) {
        const r = await window.__game.dir.runTo(pat, extra, 200);
        document.querySelector('.fade').style.opacity = '0';
        renderer.render(scene, camera);
        return r;
      },
      async adv(sec = 10) {
        const d = game.ui.dialogue;
        for (let t = 0; t < sec; t += 0.2) {
          if (d.visible && (d.state === 'waiting' || d.state === 'typing')) d.advance();
          await window.__game.stepAsync(0.2);
          if (game.mode === 'play' && !d.visible) break;
        }
        return game.mode;
      },
      async tapGoal(max = 40) {
        for (let t = 0; t < max; t += 0.5) {
          const p = game.goal.pos;
          if (game.mode === 'play' && !game.input.order && p && !game.input.tapWorld(p.x, p.z, 0.3)) game.input.orderGround(p.x, p.z);
          await window.__game.stepAsync(0.5);
          if (game.mode !== 'play') break;
        }
        return state.beat + ' ' + game.mode + ' ' + game.area;
      },
    },
    /** Winter, for looking at it: wi.go(beat, style) starts the chapter fresh (with the tally set to a style) and resumes at that beat */
    wi: {
      async go(beat = 0, style = 'beside', sec = 1) {
        if (!document.getElementById('auCss')) {
          const st = document.createElement('style');
          st.id = 'auCss';
          st.textContent = '*{transition:none!important;animation-duration:0s!important}.debug{display:none!important}';
          document.head.appendChild(st);
        }
        game.paused = true;
        try { localStorage.clear(); } catch (e) { /* */ }
        game.save.load();
        game.startChapter('winter');
        state.tally = { beside: style === 'beside' ? 6 : 1, ahead: style === 'ahead' ? 6 : 1, pace: style === 'pace' ? 6 : 1 };
        state.lastStyle = style;
        await window.__game.stepAsync(0.3);
        if (beat) game.resumeBeat(beat);
        await window.__game.stepAsync(sec);
        document.querySelector('.fade').style.opacity = '0';
        return state.beat;
      },
    },
    winterRouteTest: (o) => testsMod.winterRouteTest && testsMod.winterRouteTest(game, o),
    /** for looking at poses: Spring at beat n with the chapter script parked, moments off, the clock paused, the HUD hidden */
    async shotPrep(n = 5) {
      game.startChapter('spring');
      await window.__game.stepAsync(0.3);
      window.__game.skipToBeat(n);
      await window.__game.stepAsync(0.5);
      game.stopChapter();
      game.watchers.length = 0;
      game.moments.disabled = true;
      game.setMode('play');
      game.pipAI.enabled = false;
      game.paused = true;
      if (!document.getElementById('shotcss')) {
        const st = document.createElement('style');
        st.id = 'shotcss';
        st.textContent = '*{transition:none!important;animation-duration:0s!important}.debug,.hud-top,.book-btn,.mute-btn,.edge-arrow{display:none!important}';
        document.head.appendChild(st);
      }
      document.querySelector('.fade').style.opacity = '0';
      game.hotspots.root.style.display = 'none';
      game.ui.lookHint.style.display = 'none';
      return 'ready';
    },
    /** hold the camera `dist` from a cat's head, `yaw` off the line of its face, raised `dy`; aimed `lookDy` above the head */
    closeUp(cat, dist = 1.2, yaw = 0.3, dy = 0.1, lookDy = -0.04) {
      const h = new THREE.Vector3();
      cat.root.updateMatrixWorld(true);
      cat.rig.head.getWorldPosition(h);
      const a = cat.heading + yaw;
      window.__game.cam(h.x + Math.sin(a) * dist, h.y + dy, h.z + Math.cos(a) * dist, h.x, h.y + lookDy, h.z);
    },
    /** render, wait for the pane to show it, render again (screenshots lag a frame) */
    async frame(fn) {
      if (fn) fn();
      else renderer.render(scene, camera);
      await new Promise((r) => setTimeout(r, 750));
      if (fn) fn();
      else renderer.render(scene, camera);
      return 'framed';
    },
    /** free debug camera: cam(px,py,pz,tx,ty,tz) holds it; cam() releases it */
    cam(px, py, pz, tx, ty, tz) {
      if (px === undefined) {
        game.camHold = false;
        return;
      }
      game.camHold = true;
      camera.position.set(px, py, pz);
      camera.lookAt(tx, ty, tz);
      camera.updateMatrixWorld();
      game.renderNow();
    },
    choose(i) {
      game.ui.dialogue.pick(i);
    },
    advance() {
      game.ui.dialogue.advance();
    },
  };
}
