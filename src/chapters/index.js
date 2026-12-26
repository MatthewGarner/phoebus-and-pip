import * as springMain from '../story/spring.js';
import * as springPlay from '../story/springPlay.js';
import * as summerMain from '../story/summer.js';
import * as summerPlay from '../story/summerPlay.js';
import * as autumnMain from '../story/autumn.js';
import * as winterMain from '../story/winter.js';
import { createChapter as createSpring } from '../game/chapterSpring.js';
import { createChapter as createSummer } from '../game/chapterSummer.js';
import { createChapter as createAutumn } from '../game/chapterAutumn.js';
import { createChapter as createWinter } from '../game/chapterWinter.js';

/**
 * A chapter is declared here, as data plus one beat-script factory. The engine (input, camera, hotspots, verb ring,
 * Register, moments, save) is shared. To add a chapter, see docs in README-style comment at the end of this file.
 *
 *   id, numeral, season, title     names (also the Register volume)
 *   built                          false = shown closed in the Register and never offered to play
 *   story: { main, play }          story data modules (chapter conversations; things/moments/chatter/register)
 *   player                         'phoebus' | 'pip'   the cat the tap-to-walk input controls
 *   verbs                          verb ids on the ring at the start (Arts learned later are added as they are taught)
 *   arts                           { verbId: label }   Arts this chapter teaches (a new paw appears, stinger 'art')
 *   dressing                       world season dressing: 'spring' | 'summer' | 'autumn' | 'winter'
 *   music, ambience                audio arrangement and bed names
 *   pip                            { scale }  Pip's size relative to the spring kitten (she grows between chapters)
 *   present                        { phoebus: bool }  who is in the chapter
 *   create(game)                   -> { start(beatIndex, { title }) }  the beat script (the only chapter-specific code)
 */
export const CHAPTERS = [
  {
    id: 'spring', numeral: 'I', season: 'Spring', title: 'The Doorstep', built: true,
    story: { main: springMain, play: springPlay },
    player: 'phoebus', verbs: ['look', 'sit', 'knock', 'meow'], arts: { bath: 'The Bath' },
    dressing: 'spring', music: 'spring', ambience: 'springMorning', pip: { scale: 1.0 }, present: { phoebus: true },
    create: createSpring,
  },
  {
    id: 'summer', numeral: 'II', season: 'Summer', title: summerMain.chapter.title, built: true, story: { main: summerMain, play: summerPlay },
    player: 'phoebus', verbs: ['look', 'sit', 'knock', 'meow', 'bath'], arts: { kick: 'The Kick', song: 'The Dinner Song', weave: 'The Weave' },
    dressing: 'summer', music: 'summer', ambience: 'summerDay', pip: { scale: 1.4 }, present: { phoebus: true },
    create: createSummer,
  },
  {
    // Autumn's story is one file: its play data (things, fallback, moments, the Register) sits beside the conversations. There is no
    // chatter (Pip is on her own). The chapter opens as Phoebus (the opening and the door), then the player is Pip for the rest of it:
    // `player` is who the input drives once the cut to Pip has happened; `playAs` is the beat-by-beat truth (see chapterAutumn.js).
    id: 'autumn', numeral: 'III', season: 'Autumn', title: autumnMain.chapter.title, built: true,
    story: { main: autumnMain, play: { ...autumnMain, things: Object.fromEntries(Object.entries(autumnMain.things).filter(([, t]) => t)), chatter: [] } }, // (`phoebus: null`: he is not a thing here)
    player: 'pip', playAs: { opening: 'phoebus', door: 'phoebus' }, verbs: ['look', 'sit', 'knock', 'meow', 'bath', 'kick', 'song', 'weave'], arts: {},
    dressing: 'autumn', music: 'autumnAlone', ambience: 'autumnDusk', pip: { scale: 1.7 }, present: { phoebus: false },
    create: createAutumn,
  },
  {
    // Winter's story is one file too (its play data sits beside the conversations). The player is Phoebus again, and for the first time
    // Pip leads (pipFollow.js `lead`). Stage A (chapterWinter.js) runs from the opening to the end of the hunt for the warmest place;
    // stage B (the blanket, the duet, the bed, the last page, the coda, the end card) starts at the `blanket` beat.
    id: 'winter', numeral: 'IV', season: 'Winter', title: winterMain.chapter.title, built: true,
    story: { main: winterMain, play: winterMain },
    player: 'phoebus', verbs: ['look', 'sit', 'knock', 'meow', 'bath', 'kick', 'song', 'weave'], arts: {},
    dressing: 'winter', music: 'winter', ambience: 'winterSnow', pip: { scale: 1.9 }, present: { phoebus: true },
    create: createWinter,
  },
];

export const chapterById = (id) => CHAPTERS.find((c) => c.id === id);
export const nextBuilt = (id) => {
  const i = CHAPTERS.findIndex((c) => c.id === id);
  const n = CHAPTERS[i + 1];
  return n && n.built ? n : null;
};

/*
 * HOW TO ADD A CHAPTER (Summer, say)
 *  1. Story data: src/story/summer.js (conversations, ending...) and summerPlay.js (things, register, moments, chatter) exist.
 *  2. Beat script: copy the shape of game/chapterSpring.js into game/chapterSummer.js: export createChapter(g) returning
 *     { start(beat, { title }) }; call g.save.beat(n) at each beat start, g.learnArt('kick') where an Art is taught,
 *     setBeat(...) for hints/goals, converse(...) for conversations. Nothing in the engine needs forking.
 *  3. Declare it above: set built: true, story.play, verbs, arts, player, dressing, music/ambience, pip.scale, create.
 *  4. World: the garden is one persistent map; extra geometry (the allotments) goes in world/ as a dressing layer
 *     (world.dress(name) swaps palette/light/sky/foliage; add per-season props to world/dressing.js).
 *     AREAS: a chapter may use more than one walkable area on that map (Summer: 'garden' and 'allot'). layout.js
 *     buildObstacles(chapter) returns every solid, tagged `area`; main.js game.buildAreas(chapter) makes a Collision and a
 *     NavGrid pair per area; game.area / game.setArea(name) say which one the cats are in, and a cat going through a hole
 *     between areas uses chapterSummer's `through` (the cat's own `area` follows it). Camera: camera.js STAGES entries carry
 *     their own `bounds`, `box` (where the camera may stand) and `world`. Hotspots: game/hotspotsSummer.js lists a chapter's
 *     things (hotspots.js setChapter(id) swaps the list; `area` filters). Per-chapter world pieces are shown/hidden in
 *     world/dressing.js applyWorld(). Spring-only moment triggers are guarded by active.id in game/moments.js.
 *     CARRY-OVER: game.startChapter(id) (save.beginChapter) carries the tally, history, Arts and carry-over flags and resets
 *     moment triggers, habits and route while keeping the Register; game.continueSaved() resumes a saved game in whichever chapter it was in.
 *  5. Things: add hotspots (game/hotspots.js STATIC list entries have an `enabled(g)` hook), props (world/props.js),
 *     and scripted scenes (game/scripts.js def(id, verb, fn)); anything without a script gets the default scenes.
 */
