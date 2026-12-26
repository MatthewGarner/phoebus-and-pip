// Summer's six taps leave at most five gaps. The paws need time to
// retract, and a long hesitation should not stall the later scenes.
export function kickGaps(seconds) {
  return seconds.slice(0, 5).map(dt => Math.max(220, Math.min(1100, Math.round(dt * 1000))));
}

export function readKick(raw) {
  return Array.isArray(raw) && raw.length <= 5 &&
    raw.every(ms => Number.isInteger(ms) && ms >= 220 && ms <= 1100) ? raw.slice() : null;
}

// Schedule against one clock. Waiting a fixed amount after each animation
// accumulates a frame of error per footfall, especially on a slow phone.
export async function copyKick(g, cat, gaps, onKick, wait = seconds => g.wait(seconds), onBonk) {
  const segment = (u0, u1, dur) => cat.play('kick', {
    variant: 'short', leg: cat === g.pip ? 1 : 0, u0, u1, dur, hold: u1 < 1,
  });
  await segment(0, .27, .58);
  let next = g.time;
  for (let i = 0; i <= gaps.length; i++) {
    const interval = (gaps[i] ?? 360) / 1000;
    onKick(i);
    if (onBonk && i === gaps.length) {
      // The last burst goes too far. Release the toy at chin contact.
      const roll = cat.play('kick', { leg: 1, u0: .62, dur: 2.1 });
      await wait(2.1 * (.78 - .62) / (1 - .62));
      onBonk();
      return roll;
    }
    next += interval;
    await segment(.27, .5, Math.min(.36, interval));
    if (next > g.time + .001) await wait(next - g.time);
  }
  await segment(.84, 1, .46);
}
