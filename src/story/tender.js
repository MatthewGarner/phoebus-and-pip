// Tenderness: the small, cute, physical things that run through the whole
// game. Story data only; not yet wired into any chapter.
//
// These are deliberately tiny. None is a plot point. Each is something a
// kitten does without knowing it matters, and something Phoebus pretends not
// to notice. Most are wordless or nearly so: the staging IS the moment, and
// the animation has to carry it (slow, close, held a beat longer than is
// comfortable). Where there are lines, the same { who, text } shapes apply.
//
// `when` describes the trigger for the engine. `once` moments are counted on
// the end card with the other moments.

// ---------------------------------------------------------------------------
// 1. THE SLOW BLINK. The spine of the game's affection.
// A cat closing its eyes slowly at you means: I trust you. Phoebus does it to
// Pip from the first day and refuses to explain it. She learns it by accident,
// then on purpose, then uses it when words are no use, then teaches it.
// "Blink" is a paw on the verb ring whenever the target is Pip (and later
// Phoebus, the human, Conker). It is always available and never runs out.
// ---------------------------------------------------------------------------
export const blink = {
  spring: {
    // The first time the player uses Blink on Pip.
    first: [
      { who: 'action', text: 'He looks at her, and closes his eyes, slowly, and opens them again.' },
      { who: 'pip', text: 'Have you got something in your eye?' },
      { who: 'phoebus', text: 'No.' },
      { who: 'pip', text: 'You did it again.' },
      { who: 'phoebus', text: 'It doesn\'t mean anything.' },
      { who: 'thought', text: 'It means a great deal. I am not explaining it. She\'ll get there.' },
    ],
    // The second time.
    second: [
      { who: 'action', text: 'Pip screws both eyes shut as hard as she can, holds it, and opens them very wide.' },
      { who: 'pip', text: 'Like that?' },
      { who: 'phoebus', text: 'Nearly. Less like a sneeze.' },
    ],
    // Any time after: wordless. He blinks; she tries; it is slightly wrong each
    // time in a different way (one eye, both too fast, forgets to open them).
    later: [
      [{ who: 'action', text: 'He blinks. She winks, with the wrong eye, twice.' }],
      [{ who: 'action', text: 'He blinks. She shuts her eyes and forgets to open them. He waits. She remembers.' }],
      [{ who: 'action', text: 'He blinks. She blinks so fast it is more of a flinch. They both let it go.' }],
    ],
    // In the sunbeam, as she falls asleep. Added to the ending, before
    // "He doesn't move for an hour." No control; hold on her face.
    ending: [
      { who: 'action', text: 'Nearly asleep, Pip looks up at him. Her eyes close, slowly, and open, and close. She has no idea she has done it.' },
      { who: 'thought', text: 'There it is.' },
    ],
  },
  summer: {
    later: [
      [{ who: 'action', text: 'He blinks. She blinks back, slowly, and nearly gets it, and then ruins it by looking pleased with herself.' }],
    ],
    // The last image of the box scene, after "She sits on his tail. He allows
    // it." No words. This replaces any need for him to say what he feels.
    box: [
      { who: 'action', text: 'She looks up at him, and blinks. Slowly. On purpose, this time.' },
      { who: 'action', text: 'He blinks back.' },
    ],
  },
  autumn: {
    // At the shed, there is a gap under the door just wide enough for one eye
    // each. Played at the very end of the shed door scene, after "If I'm the
    // wrong size, I'll go and get someone the right size." She has decided;
    // this is the goodbye. Both faces matter: hers at the gap, seen from the
    // side, and his one green eye in the dark, large enough to read.
    door: [
      { who: 'action', text: 'She lies down and puts one eye to the gap under the door. On the other side, in the dark, there is one green eye.' },
      { who: 'action', text: 'She blinks at it, slowly. After a moment, it blinks back.' },
      { who: 'pip', text: 'I\'m going to get somebody. Stay there.' },
      { who: 'phoebus', text: 'I had no other plans.' },
    ],
  },
  winter: {
    // The Blink verb on Pip in Winter. She has it now. No words, no joke:
    // he blinks, she blinks back, properly, and they hold it. Every time.
    first: [
      { who: 'action', text: 'He blinks. She blinks back, slowly, exactly right.' },
      { who: 'thought', text: 'When did she get that good? I never saw her practise.' },
    ],
    later: [
      [{ who: 'action', text: 'He blinks. She blinks back. Neither of them is in any hurry.' }],
      [{ who: 'action', text: 'She blinks first, this time. He finds he was already doing it.' }],
    ],
    // With Conker, once he is asleep-to-be in the blanket nest: after
    // `blanket.nest` and `blanket.mouse` in winter.js, not before.
    conker: [
      { who: 'action', text: 'Pip looks at the hedgehog and closes her eyes, slowly, and opens them.' },
      { who: 'conker', text: 'Have you got something in your eye?' },
      { who: 'pip', text: 'No. It means... I\'m not explaining it. You\'ll get there.' },
      { who: 'action', text: 'Conker screws both eyes shut as hard as he can.' },
      { who: 'pip', text: 'Nearly. Less like a sneeze.' },
      { who: 'thought', text: 'I never told her what it meant. She worked it out. Of course she did.' },
    ],
  },
};

// ---------------------------------------------------------------------------
// 2. One-off moments. Each plays once.
// ---------------------------------------------------------------------------
export const moments = {
  firstPurr: {
    chapter: 'spring',
    title: 'Waiting for a reason',
    when: 'The first time the two cats are sitting or lying touching for a few seconds after the Bath (the sunbeam at the latest).',
    lines: [
      { who: 'action', text: 'A small, rattly noise starts up somewhere inside the kitten.' },
      { who: 'pip', text: 'What\'s that? Phoebus. I\'m making a noise.' },
      { who: 'phoebus', text: 'That\'s your purr.' },
      { who: 'pip', text: 'I didn\'t know I had one. Where\'s it been?' },
      { who: 'phoebus', text: 'Waiting for a reason.' },
      { who: 'pip', text: 'It keeps stopping. Is it broken?' },
      { who: 'phoebus', text: 'It\'s new. Leave it running.' },
    ],
  },

  biscuits: {
    chapter: 'spring',
    title: 'Biscuits',
    when: 'The first time Pip settles against Phoebus\'s side while he is lying down.',
    lines: [
      { who: 'action', text: 'Pip pushes her front paws into his side, one and then the other, over and over, with her eyes shut.' },
      { who: 'phoebus', text: 'What are you doing?' },
      { who: 'pip', text: 'I don\'t know. My paws are doing it.' },
      { who: 'thought', text: 'Biscuits. She is making biscuits. On me. I have never been so offended, or so still.' },
    ],
  },

  smallPaw: {
    chapter: 'spring',
    title: 'One paw',
    when: 'At the sprinkler, after "THE GRASS IS SPITTING", before the choice. Wordless.',
    lines: [
      { who: 'action', text: 'Without looking, Pip puts one small paw on top of his. He looks down at it. He does not move his paw.' },
    ],
  },

  copycat: {
    chapter: 'spring',
    title: 'Doing what you\'re doing',
    when: 'Pip copies every verb Phoebus performs, a beat late and slightly wrong (he sits, she sits the same way beside him; he meows, she squeaks; he knocks, she pats the air). This is a standing behaviour, not a moment. The lines play once, the third time she copies a Sit.',
    lines: [
      { who: 'pip', text: 'I\'m doing what you\'re doing.' },
      { who: 'phoebus', text: 'I can see that. I\'m not doing anything.' },
      { who: 'pip', text: 'Me neither.' },
    ],
  },

  theLookBack: {
    chapter: 'spring',
    title: 'Pausing',
    when: 'Standing behaviour in every chapter where Pip follows: when she falls more than a few metres behind, Phoebus stops, looks back over his shoulder, and waits until she catches up before walking on. The thought plays once.',
    lines: [
      { who: 'thought', text: 'I am not waiting for her. I am pausing. The pause happens to be exactly as long as her legs.' },
    ],
  },

  asleepStandingUp: {
    chapter: 'spring',
    title: 'Mid-sentence',
    when: 'Late in the chapter, after the Bath, as an extra chatter entry.',
    lines: [
      { who: 'pip', text: 'Phoebus, when I\'m big, will I be as big as...' },
      { who: 'action', text: 'She is asleep. Standing up. He takes half a step sideways, so that she has something to fall against.' },
    ],
  },

  goodnight: {
    chapter: 'spring',
    title: 'Goodnight anyway',
    when: 'The very last thing before the end card, after "He doesn\'t move for an hour."',
    lines: [
      { who: 'pip', text: 'Goodnight, Phoebus.' },
      { who: 'phoebus', text: 'It\'s eleven o\'clock in the morning.' },
      { who: 'pip', text: 'Goodnight anyway.' },
      { who: 'phoebus', text: '...Goodnight.' },
    ],
  },

  theGift: {
    chapter: 'summer',
    title: 'The best one',
    when: 'In the allotments, the first time the cats have been apart and Pip catches up. She arrives carrying a leaf.',
    lines: [
      { who: 'action', text: 'Pip puts a leaf down in front of him, very carefully, and sits back.' },
      { who: 'pip', text: 'It\'s for you.' },
      { who: 'phoebus', text: 'It\'s a leaf.' },
      { who: 'pip', text: 'It\'s the best one. I looked at all of them.' },
      { who: 'thought', text: 'I have been given a leaf. I am going to keep it for the rest of my life.' },
    ],
    // From here on the leaf is in the fluffy bed. See `autumnBed` below.
    effect: 'phoebusKeepsLeaf',
  },

  shoulder: {
    chapter: 'summer',
    title: 'Up to here',
    when: 'The first time the two cats stand side by side and still in Summer.',
    lines: [
      { who: 'action', text: 'Pip stands beside him, very straight, and looks sideways.' },
      { who: 'pip', text: 'I\'m up to your shoulder.' },
      { who: 'phoebus', text: 'That\'s my elbow.' },
      { who: 'pip', text: 'It was your elbow in spring. It\'s your shoulder now.' },
      { who: 'thought', text: 'It is my shoulder. I checked when she wasn\'t looking.' },
    ],
  },

  bothFit: {
    chapter: 'summer',
    title: 'We used to both fit',
    when: 'Sit in the cardboard box in Summer before the evening.',
    lines: [
      { who: 'action', text: 'He gets in the box. Pip gets in the box. There is a moment where it might work. It does not work.' },
      { who: 'pip', text: 'We used to both fit.' },
      { who: 'phoebus', text: 'The box has shrunk.' },
      { who: 'pip', text: 'Has it?' },
      { who: 'phoebus', text: 'It\'s the only explanation.' },
    ],
  },

  noses: {
    chapter: 'summer',
    title: 'Hello',
    when: 'Standing behaviour from Summer on: whenever the cats come back together after being more than about ten metres apart, they touch noses before anything else. Wordless. The line plays the first time only.',
    lines: [
      { who: 'action', text: 'They touch noses. It takes no time at all, and neither of them mentions it.' },
    ],
  },
};

// ---------------------------------------------------------------------------
// 3. Pay-offs in the later chapters for things set up above.
// ---------------------------------------------------------------------------
export const payoffs = {
  // Autumn, Pip alone in the fluffy bed. Added to `bed` if phoebusKeepsLeaf.
  autumnBed: [
    { who: 'thought', text: 'There\'s a leaf in the bed. It\'s been here since summer. He thinks I don\'t know he kept it.' },
  ],
  // Autumn search: on the bench.
  autumnHair: [
    { who: 'thought', text: 'One of his hairs, on the bench. Black at one end and white at the other. I\'m keeping that too.' },
  ],
  // Autumn, the moment the shed door opens, before "I had it under control."
  autumnNoses: [
    { who: 'action', text: 'He comes out of the dark and they touch noses, and for once it takes quite a long time.' },
  ],
  // Winter: Pip's purr, which "kept stopping" in spring.
  winterPurr: [
    { who: 'action', text: 'In the bed, a purr starts up. It is deep and even and it does not stop.' },
    { who: 'thought', text: 'It used to rattle. I told her to leave it running. She did.' },
  ],
  // Winter: making biscuits on the blanket before they give it away.
  winterBiscuits: [
    { who: 'action', text: 'Pip pushes her paws into the blanket, one and then the other, one last time.' },
    { who: 'pip', text: 'My paws are doing it again.' },
    { who: 'phoebus', text: 'Let them. It\'s a good blanket. It should be told.' },
  ],
};

// ---------------------------------------------------------------------------
// 4. Staging notes that are not lines. The engine should do these everywhere.
// ---------------------------------------------------------------------------
export const always = [
  'Pip\'s eyes are large and she looks at Phoebus far more than he looks at her; when he does look at her, hold it.',
  'When frightened she goes between his front legs and looks out from there.',
  'When he sits, she sits against him without being asked, and leans.',
  'She trips over things, including her own feet, and gets up as if she meant it, exactly the way he does.',
  'If the player leaves them idle together for long enough, she falls asleep against him, and he will not get up: the first tap makes him look at the camera, then at her, then stay where he is; only the second tap moves him.',
  'He tucks his tail round her when they lie together. He appears not to know he does this.',
];

// ---------------------------------------------------------------------------
// 5. Toys: small things to DO, so that each lesson is played rather than
// watched. None can be failed. Each is a few taps long.
// ---------------------------------------------------------------------------
export const toys = {
  // Spring, straight after the Bath conversation. Hint: "Show her. Use the
  // Bath on yourself." Each time the player uses Bath on Phoebus, he washes
  // one part, Pip copies it wrong, and the next round plays. Three rounds.
  bathLesson: {
    hint: 'Show her how. Tap Phoebus and use the Bath.',
    rounds: [
      [{ who: 'action', text: 'He licks a paw. Pip licks a paw. It is the same side as his, which on her is the wrong one.' }],
      [{ who: 'action', text: 'He washes an ear. Pip washes where she believes her ear to be. It is her eye.' }, { who: 'pip', text: 'Got it.' }],
      [{ who: 'action', text: 'He washes his tail, with dignity. Pip goes for her tail. Her tail leaves. She follows it round twice and sits down, having washed nothing.' }, { who: 'phoebus', text: 'That will do.' }],
    ],
  },

  // Spring, standing behaviour on the stepping stones once Pip is following:
  // she only steps on stones he has stepped on, hopping between them. The
  // lines play once, the first time he crosses at least three stones.
  hopscotch: {
    title: 'Tested',
    lines: [
      { who: 'pip', text: 'I\'m only standing on the ones you stood on.' },
      { who: 'phoebus', text: 'Why?' },
      { who: 'pip', text: 'They\'ve been tested.' },
    ],
  },

  // Summer, in the catmint lesson and whenever Kick is used on a kickable
  // thing afterwards: the player taps to kick. Each tap is a burst of back
  // feet. The caption changes as the taps add up; at the last one a foot
  // lands on his own head. Then it resets.
  kick: {
    hint: 'Tap to kick. Keep going.',
    stages: [
      { taps: 1, text: 'He kicks it.' },
      { taps: 4, text: 'He kicks it again. He is warming to the subject.' },
      { taps: 9, text: 'He has entered a state.' },
      { taps: 15, text: 'He kicks his own head. He looks betrayed. He carries on.' },
    ],
  },

  // Summer, the Song lesson and whenever Song is used at the back door: the
  // player holds a finger down to sing and lets go to stop. The longer the
  // hold, the more of the Song comes out. Moving the finger adds the wobble.
  song: {
    hint: 'Hold to sing. Wiggle for the wobble.',
    results: [
      { atLeast: 0, lines: [{ who: 'action', text: 'Mrow.' }] },
      { atLeast: 1.0, lines: [{ who: 'action', text: 'MrrrAOOow.' }, { who: 'human', text: 'In a minute!' }] },
      { atLeast: 2.2, lines: [{ who: 'action', text: 'The full Song. All three syllables. A window opens next door.' }, { who: 'human', text: 'All RIGHT.' }] },
    ],
    wobble: [{ who: 'thought', text: 'The wobble is what gets them. Never leave out the wobble.' }],
  },
};
