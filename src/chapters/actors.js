/**
 * Scripted scenes are written about "the player cat" (P) and "the other cat" (pip, in Spring). These are live views onto
 * game.player / game.follower, so the same scene code runs whichever cat the input is controlling.
 */
export function actorView(game, key) {
  return new Proxy(
    {},
    {
      get(_, k) {
        const t = game[key];
        const v = t[k];
        return typeof v === 'function' ? v.bind(t) : v;
      },
      set(_, k, v) {
        game[key][k] = v;
        return true;
      },
    }
  );
}
