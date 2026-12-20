// Hidden choice tally. Pip leans toward whichever style the player uses most.
export const state = {
  tally: { beside: 0, ahead: 0, pace: 0 },
  lastStyle: null,
  history: [],
  answers: {}, // The last answer at each conversation, independent of Pip's overall temperament.
  route: null, // 'dash' | 'together' | 'around'
  beat: 'opening',
  register: {}, // thing id -> true (things sat on)
  sits: {}, // Phoebus's chosen sits with Pip this chapter, up to two per place
  moments: {}, // moment id -> true
  flags: {}, // sunbeamReached etc.
  arts: {}, // verbs learned (bath, ...)
  newArt: null, // the Art whose paw should glow the next time the ring opens
  hints: {}, // one-time hints already shown (kept in the save)
};

export function resetState() {
  state.tally = { beside: 0, ahead: 0, pace: 0 };
  state.lastStyle = null;
  state.history = [];
  state.answers = {};
  state.route = null;
  state.beat = 'opening';
  state.register = {};
  state.sits = {};
  state.moments = {};
  state.flags = {};
  state.arts = {};
  state.newArt = null;
}

export function recordChoice(key, style) {
  state.answers[key] = style;
  state.tally[style] += 1;
  state.lastStyle = style;
  state.history.push(style);
}

/** Highest tally; a tie goes to the most recent of the tied styles (lastStyle if it is tied). */
export function leadingStyle() {
  const entries = Object.entries(state.tally);
  const max = Math.max(...entries.map(([, v]) => v));
  if (max === 0) return state.lastStyle || 'beside';
  const tied = entries.filter(([, v]) => v === max).map(([k]) => k);
  if (tied.length === 1) return tied[0];
  if (state.lastStyle && tied.includes(state.lastStyle)) return state.lastStyle;
  for (let i = state.history.length - 1; i >= 0; i--) if (tied.includes(state.history[i])) return state.history[i];
  return tied[0];
}
