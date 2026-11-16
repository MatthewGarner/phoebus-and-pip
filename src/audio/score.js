// The music, as data. Composed for the game; the engine in this folder plays
// it. Do not change notes or structure while doing engineering work.
//
// Notation: a part is a list of bars; a bar is a string of tokens "NOTE:BEATS"
// separated by spaces. NOTE is scientific pitch (C4 = middle C, sharps as F#4)
// or "r" for a rest. BEATS are quarter notes. Every bar is 3 beats (3/4).
//
// The idea: Phoebus has a theme, a small pompous waltz. Pip has only a
// question: little rising fragments that never land. Across the year her line
// grows from two fragments into a full counter-melody, and in autumn, when he
// is missing, her instrument plays HIS tune, alone and in the minor. Only on
// the last page of winter do the two lines play together and her question
// resolve, a third above his final note. "It takes two", in the music.

export const meter = 3;

// Phoebus's theme, section A (8 bars), in C major.
export const phoebusA = [
  'E4:1 G4:1 C5:1',
  'B4:1.5 A4:0.5 G4:1',
  'A4:1 F4:1 D4:1',
  'G4:2 r:1',
  'E4:1 G4:1 C5:1',
  'D5:1.5 C5:0.5 A4:1',
  'G4:1 B4:1 D5:1',
  'C5:3',
];
export const chordsA = ['C', 'Em', 'F', 'G', 'C', 'F', 'G7', 'C'];

// Section B (8 bars): the silly middle. Staccato, with one wrong note he
// pretends was deliberate (the F#4 in bar 3).
export const phoebusB = [
  'A4:0.5 A4:0.5 C5:1 A4:1',
  'G4:0.5 G4:0.5 B4:1 G4:1',
  'F4:0.5 F4:0.5 A4:1 F#4:1',
  'G4:2 r:1',
  'A4:0.5 A4:0.5 C5:1 E5:1',
  'D5:1 B4:1 G4:1',
  'G4:1 A4:1 B4:1',
  'C5:3',
];
export const chordsB = ['Am', 'Em', 'F', 'G', 'Am', 'G', 'G7', 'C'];

// Pip's counter-melody over section A. Bars 4 and 8 are her "questions".
// `pipA` ends unresolved (on the ninth); `pipAResolved` is used once only,
// for the very last statement in winter.
export const pipA = [
  'r:2 G5:0.5 C6:0.5',
  'D6:1 r:2',
  'r:2 F5:0.5 A5:0.5',
  'B5:1 D6:1 r:1',
  'r:2 G5:0.5 C6:0.5',
  'F6:1 E6:0.5 C6:0.5 r:1',
  'r:1 D6:1 F6:1',
  'D6:3',
];
export const pipAResolved = [...pipA.slice(0, 7), 'E6:3'];

// Chord spellings (root position, around C3-C4; the engine voices them).
export const chords = {
  C: ['C3', 'E3', 'G3'],
  Em: ['E3', 'G3', 'B3'],
  F: ['F3', 'A3', 'C4'],
  G: ['G3', 'B3', 'D4'],
  G7: ['G3', 'B3', 'D4', 'F4'],
  Am: ['A3', 'C4', 'E4'],
};

// Arrangements. `transpose` is in semitones from C. `form` lists sections in
// order and then loops. `pipBars` says which bars of Pip's line sound (1-8),
// `pipLine` which version. Instruments are names the engine implements:
//   feltPiano  soft, round, slightly detuned; Phoebus's voice
//   glock      small bright music-box tone; Pip's voice
//   pizz       short plucked bass
//   pluck      light ukulele-like strum for off-beats
//   pad        very soft sustained strings
//   celesta    like glock but warmer and longer; winter
export const arrangements = {
  title: {
    tempo: 84, transpose: 0, form: ['A'],
    melody: 'feltPiano', bass: 'pizz', offbeats: null, pad: 'pad',
    pipBars: [], pipLine: 'pipA', swing: 0, volume: 0.8,
  },
  spring: {
    tempo: 100, transpose: 0, form: ['A', 'A', 'B', 'A'],
    melody: 'feltPiano', bass: 'pizz', offbeats: null, pad: null,
    pipBars: [4, 8], pipLine: 'pipA', swing: 0, volume: 0.7,
    // Pip's fragments are silent until she has left the cat flap.
    pipAfter: 'pipFollowing',
  },
  summer: {
    tempo: 116, transpose: 5, form: ['A', 'B', 'A', 'A'],
    melody: 'feltPiano', bass: 'pizz', offbeats: 'pluck', pad: null,
    pipBars: [1, 2, 3, 4, 5, 6, 7, 8], pipLine: 'pipA', swing: 0.08, volume: 0.75,
  },
  // Pip alone. Her glock plays Phoebus's section A, a diatonic third lower so
  // it falls in A minor, slowly, with hesitations (each phrase waits an extra
  // bar before the next). No bass. A cold pad underneath.
  autumnAlone: {
    tempo: 66, transpose: 0, form: ['A'], mode: 'relativeMinor',
    melody: 'glock', bass: null, offbeats: null, pad: 'pad',
    pipBars: [], pipLine: 'pipA', swing: 0, volume: 0.6, hesitate: true,
  },
  // From the moment she starts the Song at the back door: same minor version,
  // steadier, pizz bass enters, no hesitation.
  autumnResolve: {
    tempo: 80, transpose: 0, form: ['A'], mode: 'relativeMinor',
    melody: 'glock', bass: 'pizz', offbeats: null, pad: 'pad',
    pipBars: [], pipLine: 'pipA', swing: 0, volume: 0.7,
  },
  // When the shed door opens: back to C major, his piano takes the tune back
  // and her glock returns to her own line.
  autumnHome: {
    tempo: 88, transpose: 0, form: ['A'],
    melody: 'feltPiano', bass: 'pizz', offbeats: null, pad: 'pad',
    pipBars: [1, 2, 3, 4, 5, 6, 7, 8], pipLine: 'pipA', swing: 0, volume: 0.7,
  },
  winter: {
    tempo: 78, transpose: 1, form: ['A', 'B', 'A'],
    melody: 'celesta', bass: 'pizz', offbeats: null, pad: 'pad',
    pipBars: [1, 2, 3, 4, 5, 6, 7, 8], pipLine: 'pipA', swing: 0, volume: 0.65,
  },
  // The last page. One statement of A, very slow, both lines, her question
  // finally resolved; slow down over the last two bars and let the final
  // chord ring. Plays once, does not loop.
  finale: {
    tempo: 66, transpose: 1, form: ['A'], loop: false,
    melody: 'feltPiano', bass: 'pizz', offbeats: null, pad: 'pad',
    pipBars: [1, 2, 3, 4, 5, 6, 7, 8], pipLine: 'pipAResolved', swing: 0, volume: 0.8,
    ritardandoBars: 2, fermata: 4,
  },
};

// Short stingers, played over the music (ducking it slightly).
export const stingers = {
  // A new entry in the Register: a small pompous flourish.
  register: { instrument: 'feltPiano', tempo: 160, notes: 'C4:0.5 E4:0.5 G4:0.5 C5:0.5 B4:0.25 C5:1.25' },
  // A moment found: Pip's question.
  moment: { instrument: 'glock', tempo: 140, notes: 'G5:0.5 C6:0.5 D6:1.5' },
  // A chapter ends.
  chapterEnd: { instrument: 'feltPiano', tempo: 72, notes: 'G4:1 B4:1 D5:1 C5:3' },
  // A new verb is learned.
  art: { instrument: 'feltPiano', tempo: 132, notes: 'E4:0.5 G4:0.5 C5:1 r:0.5 G4:0.5 C5:1.5' },
};
