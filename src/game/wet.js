/** If the sprinkler jet catches Phoebus he stops, shakes, sprays droplets. Comic only, no penalty. */
export function updateWet(g, dt) {
  const P = g.player;
  P.anim.wet = Math.max(0, P.anim.wet - dt / 9);
  g.wetCool = Math.max(0, (g.wetCool || 0) - dt);
  if (g.mode !== 'play' || g.wetCool > 0 || P.anim.busy || P.frozen > 0) return;
  if (!g.sprinkler.isWet(P.pos.x, P.pos.z)) return;
  g.wetCool = 5;
  P.anim.wet = 1;
  P.freeze(1.25);
  g.input.clear();
  P.express('startled');
  P.play('shake');
  g.wait(1.6).then(() => P.express('proud'));
  for (const t of [0.12, 0.38, 0.65]) {
    g.wait(t).then(() => g.droplets.spray(P.pos.x, 0.55, P.pos.z, 22));
  }
}
