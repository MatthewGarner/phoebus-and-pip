import * as springMain from '../story/spring.js';
import * as springPlay from '../story/springPlay.js';

/**
 * The story data of the chapter being played. Engine code reads `active.play.things` etc. at call time (never imports a
 * chapter's story file directly), so a new chapter swaps this and the same verbs, Register and moments machinery runs on
 * its data.
 */
export const active = { id: 'spring', main: springMain, play: springPlay };

export function setActive(id, main, play) {
  active.id = id;
  active.main = main;
  active.play = play;
}
