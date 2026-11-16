// Spring: what the garden says back when Phoebus does cat things to it.
//
// Story data only. Lines use the same { who, text } shape as spring.js, plus
// who: 'human' for a voice from indoors.
//
// `things` is keyed by hotspot id. Each thing may have:
//   name      shown on the verb ring and in the Register
//   sit       { warmth: 0..5, note, lines }  sitting on it adds it to the Register
//   knock     [lines] or [[lines], [lines]]  (variants cycle)
//   meow      same
//   sitNeeds  optional id of a condition the engine must satisfy first
// "Look" stays in spring.js as `examine`.
// A verb that is missing for a thing falls back to `fallback[verb]`.

export const register = {
  title: 'The Register of Things I Have Sat On',
  subtitle: 'Being a complete and legally binding record. Spring.',
  warmthLabels: ['Cold. An insult.', 'Cool.', 'Acceptable.', 'Warm.', 'Very warm.', 'Perfect. Tell no one.'],
};

export const things = {
  doorstep: {
    name: 'The doorstep',
    look: [[{ who: 'thought', text: 'The doorstep. Everything starts here. Dinner also ends here, if you are slow.' }]],
    sit: {
      warmth: 2,
      note: 'Mine since before records began. Faces the wrong way until noon.',
      lines: [{ who: 'thought', text: 'The doorstep. A classic. You always remember your first.' }],
    },
  },

  box: {
    name: 'The cardboard box',
    look: [[{ who: 'thought', text: 'A box. Nobody has ever needed to say more than that.' }]],
    sit: {
      warmth: 3,
      note: 'Arrived yesterday. Contained one kitten. Now contains me. An improvement.',
      lines: [
        { who: 'action', text: 'He gets into the box. It is slightly too small. He fits anyway, by law.' },
        { who: 'pip', text: 'That\'s my box.' },
        { who: 'phoebus', text: 'It was your box. I have sat in it.' },
      ],
    },
    knock: [[{ who: 'thought', text: 'One does not knock over a box. One gets in it. I\'m surprised you had to ask.' }]],
    meow: [[{ who: 'thought', text: 'The box does not answer. Boxes are good listeners.' }]],
  },

  pots: {
    name: 'The flowerpot',
    sit: {
      warmth: 2,
      note: 'I fit. There was some discussion about whether I fit. I fit.',
      lines: [
        { who: 'action', text: 'He climbs into the flowerpot, on top of the flowers, and lowers himself with great dignity.' },
        { who: 'pip', text: 'You\'re sitting on the flowers.' },
        { who: 'phoebus', text: 'They were in my seat.' },
      ],
    },
    knock: [
      [{ who: 'action', text: 'He looks at the pot. He looks at you. He pushes it over, slowly, without breaking eye contact.' }],
      [{ who: 'thought', text: 'It was like that when I got here.' }],
    ],
  },

  bench: {
    name: 'The bench',
    sit: {
      warmth: 4,
      note: 'Warm from eleven until two. Slats leave stripes. Worth it.',
      lines: [{ who: 'thought', text: 'The bench. From here I can see the whole garden and disapprove of it all at once.' }],
    },
    knock: [[{ who: 'action', text: 'He pushes the trowel off the bench. It lands in the flowerbed, point down. Nobody saw.' }]],
  },

  waterButt: {
    name: 'The lid of the water butt',
    sit: {
      warmth: 3,
      note: 'High up. Good view. Getting down is somebody else\'s problem.',
      lines: [
        { who: 'action', text: 'He jumps onto the trough rim, then the lid. It takes two tries. The first try did not happen.' },
        { who: 'pip', text: 'You\'re so high! How do you get down?' },
        { who: 'phoebus', text: 'I haven\'t decided to yet.' },
      ],
    },
    meow: [[{ who: 'action', text: 'He meows into the downpipe. A larger, hollower Phoebus meows back.' }, { who: 'thought', text: 'There is a cat in the pipe and I do not care for his tone.' }]],
  },

  trough: {
    name: 'The edge of the trough',
    look: [[{ who: 'thought', text: 'The trough. A cat lives in it. He copies everything I do, and he never once gets there first.' }]],
    sit: {
      warmth: 1,
      note: 'Damp. One foot went in. We will not be discussing the foot.',
      lines: [
        { who: 'action', text: 'He sits on the rim. One back foot goes in the water. He shakes it for a long time.' },
      ],
    },
    knock: [[{ who: 'action', text: 'He pats the water. It pats back. He pats it harder, to teach it.' }]],
  },

  steppingStone: {
    name: 'The third stepping stone',
    look: [[{ who: 'thought', text: 'The third stone. Don\'t ask me about the others.' }]],
    sit: {
      warmth: 3,
      note: 'Only the third one. The others are wrong and I can\'t say why.',
      lines: [{ who: 'thought', text: 'This is the good one. I have tried them all. It\'s this one.' }],
    },
  },

  hose: {
    name: 'The hose',
    look: [[{ who: 'thought', text: 'A long green snake that drinks from the wall and spits out of the sprinkler. I have had my eye on it.' }]],
    sit: {
      warmth: 2,
      note: 'I sat on it and the sprinkler stopped. I have that sort of authority.',
      lines: [
        { who: 'action', text: 'He sits on the hose. Somewhere across the lawn, the sprinkler coughs, droops, and goes quiet.' },
        { who: 'pip', text: 'You stopped it! How did you stop it?' },
        { who: 'phoebus', text: 'I sat on it. Things I sit on tend to do as they\'re told.' },
        { who: 'thought', text: 'I have no idea how that worked. I will be doing it again.' },
      ],
    },
  },

  sprinkler: {
    name: 'The sprinkler',
    sitNeeds: 'sprinklerOff',
    sit: {
      warmth: 0,
      note: 'Sat on my enemy. It was wet. It was worth it.',
      lines: [
        { who: 'action', text: 'He sits on the sprinkler, very carefully, looking in the other direction.' },
        { who: 'thought', text: 'I win. That is what this is. This is winning.' },
      ],
    },
    knock: [[{ who: 'action', text: 'He hits the sprinkler. The sprinkler hits him back, wetly, in the face.' }, { who: 'thought', text: 'A draw.' }]],
    meow: [[{ who: 'thought', text: 'It does not negotiate.' }]],
  },

  daffodils: {
    name: 'The daffodils',
    sit: {
      warmth: 2,
      note: 'Soft. Yellow. Flat, now.',
      lines: [
        { who: 'action', text: 'He lies down in the daffodils. Several of them stop being upright.' },
        { who: 'pip', text: 'I don\'t think you\'re meant to.' },
        { who: 'phoebus', text: 'Meant to by whom?' },
      ],
    },
    knock: [[{ who: 'action', text: 'He bats a daffodil. It nods. He bats it again. It keeps agreeing with him.' }]],
  },

  shedStep: {
    name: 'The shed step',
    look: [[{ who: 'thought', text: 'The shed step. Somebody has left a door on the end of it.' }]],
    sit: {
      warmth: 3,
      note: 'Smells of creosote and string. A working cat\'s seat.',
      lines: [{ who: 'thought', text: 'The shed step. I sit here when I want people to think I have been busy.' }],
    },
    knock: [[{ who: 'action', text: 'He tries the shed door with one paw. It does not open. He looks at the latch for some time.' }, { who: 'thought', text: 'Too high. A design fault. Not mine.' }]],
    meow: [[{ who: 'thought', text: 'Nobody is in the shed. I checked by shouting.' }]],
  },

  wateringCan: {
    name: 'The watering can',
    look: [[{ who: 'thought', text: 'A can with a nose. It is full. It is always full when you least want it to be.' }]],
    knock: [
      [{ who: 'action', text: 'He pushes the watering can over. It was full. He is now standing in a puddle he made himself.' }],
      [{ who: 'thought', text: 'It\'s empty now. My work here is done.' }],
    ],
  },

  flagstone: {
    name: 'The warm flagstone',
    look: [[{ who: 'thought', text: 'The flagstone by the shed. At ten o\'clock, the most important place in the world.' }]],
    sitNeeds: 'sunbeamReached',
    sit: {
      warmth: 5,
      note: 'The ten o\'clock. I bring the sun here personally.',
      lines: [{ who: 'thought', text: 'There it is. Right where I left it.' }],
    },
  },

  catFlap: {
    name: 'The cat flap',
    knock: [[{ who: 'action', text: 'He bats the flap. It swings out, swings back, and hits him on the nose.' }, { who: 'thought', text: 'It has always been like this between us.' }]],
    meow: [
      [{ who: 'action', text: 'He performs the full Dinner Song at the back door. All three syllables. The wobble.' }, { who: 'human', text: 'You\'ve had breakfast, Phoebus.' }, { who: 'thought', text: 'That was the first breakfast. I was asking about the second.' }],
      [{ who: 'human', text: 'No.' }, { who: 'thought', text: 'They are thinking about it.' }],
    ],
  },

  window: {
    name: 'The kitchen window',
    meow: [[{ who: 'action', text: 'He stares up at the window and meows as if he has never been fed in his life.' }, { who: 'human', text: 'I can see you, you know.' }]],
  },

  fence: {
    name: 'The fence',
    knock: [[{ who: 'thought', text: 'I have pushed this fence every day for years. One day it will go over and they\'ll all be sorry.' }]],
    meow: [[{ who: 'action', text: 'He meows at the fence. Three gardens away, a dog starts up.' }, { who: 'thought', text: 'Good. Keeps him sharp.' }]],
  },

  pearTree: {
    name: 'The pear tree',
    knock: [[{ who: 'action', text: 'He leans on the trunk. One petal comes down and lands on his nose. He goes cross-eyed.' }]],
    meow: [[{ who: 'thought', text: 'I am not going up it. I am just letting it know I\'m here.' }]],
  },

  robin: {
    name: 'The robin',
    meow: [[{ who: 'action', text: 'He chatters at the robin: ek-ek-ek-ek. The robin does not move. The robin has seen it all before.' }]],
  },
  blackbird: {
    name: 'The blackbird',
    meow: [[{ who: 'action', text: 'He meows. The blackbird leaves, shouting, as if it is the one who has been insulted.' }]],
  },
  woodPigeon: {
    name: 'The pigeon',
    meow: [[{ who: 'action', text: 'He meows at the pigeon. The pigeon thinks about it for four seconds and then leaves like a dropped suitcase.' }]],
  },
  smallBirds: {
    name: 'The small birds',
    meow: [[{ who: 'action', text: 'Ek-ek-ek. They all go up at once. He counts them. He gets a different number each time.' }]],
  },

  // ---- more things. `look` here takes priority over `examine` in spring.js ----

  gnome: {
    name: 'The gnome',
    look: [[{ who: 'thought', text: 'The gnome. He has been fishing in the flowerbed for as long as I can remember. He has never caught anything. I find that reassuring.' }]],
    sit: {
      warmth: 1,
      note: 'Pointed. I sat on it anyway. Briefly.',
      lines: [{ who: 'action', text: 'He sits on the gnome\'s hat. It is not a comfortable arrangement for either of them.' }],
    },
    knock: [
      [{ who: 'action', text: 'He pushes the gnome over. The gnome carries on fishing, sideways.' }],
      [{ who: 'action', text: 'He stands the gnome back up with his head.' }, { who: 'thought', text: 'I\'m not a monster.' }],
    ],
    meow: [[{ who: 'thought', text: 'He doesn\'t answer. He never has. It\'s the best thing about him.' }]],
  },

  boots: {
    name: 'The garden boots',
    look: [[{ who: 'thought', text: 'Their outdoor feet. They take them off at the door. Imagine being able to take your feet off.' }]],
    sit: {
      warmth: 4,
      note: 'Smells powerfully of Them. Five out of five. I would have given it six.',
      lines: [
        { who: 'action', text: 'He pushes his entire face into the boot and stays there.' },
        { who: 'pip', text: 'Phoebus? Are you stuck?' },
        { who: 'phoebus', text: 'Go away. I\'m busy.' },
      ],
    },
    knock: [[{ who: 'action', text: 'He knocks the boot over. A small stone falls out. He looks at the stone as if it has let everyone down.' }]],
  },

  sock: {
    name: 'The escaped sock',
    look: [[{ who: 'thought', text: 'A sock has got off the line. I salute it.' }]],
    sit: {
      warmth: 3,
      note: 'One sock. Clean. Not any more.',
      lines: [{ who: 'thought', text: 'Mine now. They have another one. They always have another one.' }],
    },
    knock: [[
      { who: 'action', text: 'He picks up the sock and carries it to the middle of the lawn, howling around it.' },
      { who: 'pip', text: 'Why are you doing that?' },
      { who: 'phoebus', text: 'Nobody knows.' },
    ]],
    meow: [[{ who: 'thought', text: 'What I say to the sock is between me and the sock.' }]],
  },

  washingLine: {
    name: 'The washing line',
    look: [[{ who: 'thought', text: 'Their spare skins, hung out to dry. They have dozens. They change every day. They can\'t decide who to be.' }]],
    knock: [[{ who: 'action', text: 'He bats a hanging sleeve. The sleeve bats back. He takes on the whole shirt and wins on points.' }]],
  },

  bucket: {
    name: 'The bucket',
    look: [[{ who: 'thought', text: 'A bucket, upside down. Someone has got it badly wrong.' }]],
    sit: {
      warmth: 2,
      note: 'Makes a noise when sat on. I liked the noise. I sat on it again.',
      lines: [{ who: 'action', text: 'He sits on the bucket. BONG. He stands up. He sits down. BONG.' }],
    },
    knock: [[{ who: 'action', text: 'He taps the bucket. BONG. He jumps. He taps it again. BONG. He jumps again. He has learned nothing.' }]],
    meow: [[{ who: 'action', text: 'He meows under the rim. It makes him sound enormous. He does it four more times.' }]],
  },

  molehill: {
    name: 'The molehill',
    look: [[{ who: 'thought', text: 'Somebody is digging up the lawn from underneath. I admire the nerve.' }]],
    sit: {
      warmth: 3,
      note: 'Soft. Fresh. It moved. I did not. We understand each other.',
      lines: [{ who: 'action', text: 'He sits on the molehill. The molehill rises a little. He rises with it, staring straight ahead.' }],
    },
    knock: [[{ who: 'action', text: 'He pats the molehill flat. A moment later it is not flat. He pats it flat. This could go on all day.' }]],
    meow: [[{ who: 'thought', text: 'I know you\'re in there. I\'m not angry. I\'m just letting you know I know.' }]],
  },

  sunPatch: {
    name: 'A small patch of sun',
    look: [[{ who: 'thought', text: 'A small sun, on the lawn. Not the real one. An understudy.' }]],
    sit: {
      warmth: 4,
      note: 'Not the ten o\'clock. Sat in it to be polite. Stayed longer than I meant to.',
      lines: [{ who: 'thought', text: 'Just for a moment. I have somewhere to be. Just for a moment.' }],
    },
  },

  ball: {
    name: 'The ball',
    look: [[{ who: 'thought', text: 'A ball. It came over the fence without being asked. That\'s how it starts.' }]],
    sit: {
      warmth: 1,
      note: 'Round. Kept leaving. Sat on it in the end.',
      lines: [{ who: 'action', text: 'He tries to sit on the ball. The ball has other ideas. It takes four attempts and he pretends it took one.' }],
    },
    knock: [
      [{ who: 'action', text: 'He taps the ball. It rolls. Pip is gone before it stops.' }],
      [{ who: 'pip', text: 'Do it again! Do it again do it again!' }, { who: 'phoebus', text: 'I\'m not doing it for you. I\'m doing it because it\'s there.' }],
    ],
  },

  wheelbarrow: {
    name: 'The wheelbarrow',
    look: [[{ who: 'thought', text: 'The wheelbarrow. It is a bed, and they keep putting soil in it. I have complained.' }]],
    sit: {
      warmth: 4,
      note: 'A bed on a wheel. Whoever thought of it should be thanked.',
      lines: [
        { who: 'action', text: 'He jumps in and turns round three times. The wheelbarrow tips, very slowly, onto its nose.' },
        { who: 'thought', text: 'I meant that.' },
      ],
    },
  },

  snail: {
    name: 'The snail',
    look: [[{ who: 'thought', text: 'A snail. Going somewhere. Has been since Tuesday.' }]],
    knock: [[
      { who: 'action', text: 'He touches the snail, very gently, with one paw. The snail goes in.' },
      { who: 'pip', text: 'Is it scared?' },
      { who: 'phoebus', text: 'It\'s thinking.' },
      { who: 'action', text: 'They wait. The snail does not come out. They are still waiting.' },
    ]],
    meow: [[{ who: 'thought', text: 'I told it to hurry up. It\'s for its own good.' }]],
  },

  // A low gap under the fence by the daffodils. Somebody small uses it.
  fenceGap: {
    name: 'The gap under the fence',
    look: [[
      { who: 'thought', text: 'A gap under the fence. Something small comes through it at night. I\'ve never seen who. I leave it be. Everybody needs a door.' },
      { who: 'pip', text: 'Who lives through there?' },
      { who: 'phoebus', text: 'Someone small.' },
      { who: 'pip', text: 'Smaller than me?' },
      { who: 'phoebus', text: 'Hard to imagine. But yes.' },
    ]],
    meow: [[{ who: 'action', text: 'He meows into the gap, quite politely. Nothing answers. Whoever it is, they\'re asleep.' }]],
    sitRefused: [[{ who: 'thought', text: 'You don\'t sit on someone\'s door.' }]],
  },

  // A knothole in the far fence. Summer is through here.
  knothole: {
    name: 'The hole in the far fence',
    look: [[
      { who: 'thought', text: 'Through there is Over The Fence. It goes on for ever and it is full of cabbages.' },
      { who: 'pip', text: 'Can we go?' },
      { who: 'phoebus', text: 'In summer. When you\'re bigger.' },
      { who: 'pip', text: 'How much bigger?' },
      { who: 'phoebus', text: 'Some.' },
    ]],
    meow: [[{ who: 'action', text: 'He meows through the hole. A long way off, something clucks.' }, { who: 'thought', text: 'We\'ll deal with that when we come to it.' }]],
  },

  lump: {
    name: 'The lump in the flowerbed',
    look: [[{ who: 'thought', text: 'There is a lump in the flowerbed. Lumps are never nothing.' }]],
  },

  pip: {
    name: 'Pip',
    sit: null,
    // Sitting on Pip is offered on the ring, and refused, all the way to winter.
    sitRefused: [
      [{ who: 'thought', text: 'She is not furniture.' }],
      [{ who: 'thought', text: 'Probably not furniture.' }],
      [{ who: 'pip', text: 'Are you going to sit on me?' }, { who: 'phoebus', text: 'I\'m considering my position.' }],
    ],
    knock: [[{ who: 'action', text: 'He pats the top of her head, once, the way you would test a melon.' }, { who: 'pip', text: 'What was that for?' }, { who: 'phoebus', text: 'Checking.' }]],
    meow: [
      [{ who: 'action', text: 'He meows at her. She meows back, smaller and higher. He meows. She meows. This goes on.' }],
      [{ who: 'pip', text: 'What does that one mean?' }, { who: 'phoebus', text: 'It means I\'m here.' }, { who: 'pip', text: 'I know you\'re here.' }, { who: 'phoebus', text: 'Well. Now you\'re sure.' }],
    ],
  },

  // Tapping Phoebus himself. No ring: he just talks. Lines escalate, then reset.
  phoebus: {
    name: 'Phoebus',
    self: [
      [{ who: 'action', text: 'Mrrp.' }],
      [{ who: 'action', text: 'Mrrow?' }],
      [{ who: 'action', text: 'Mrrraow. (He would like to know if it is dinner.)' }],
      [{ who: 'action', text: 'MRRRAAAOOW. (It is not dinner. He is checking again in case.)' }],
      [{ who: 'action', text: 'The full Song. Three syllables and the wobble. A window opens next door and closes again.' }],
    ],
    tail: [[{ who: 'action', text: 'He sees it. He goes for it. Round and round. It gets away again, as it always does.' }, { who: 'thought', text: 'One day.' }]],
  },
};

export const fallback = {
  sit: [
    [{ who: 'thought', text: 'I could sit on that. I choose not to. That\'s different from not being able to.' }],
    [{ who: 'thought', text: 'Not sittable. I have standards, and also it\'s pointy.' }],
  ],
  knock: [
    [{ who: 'action', text: 'He pushes it. It doesn\'t fall off anything. He loses interest immediately.' }],
    [{ who: 'thought', text: 'It\'s already on the ground. There\'s nowhere left for it to go. Sad, really.' }],
  ],
  meow: [
    [{ who: 'thought', text: 'I told it. It knows now.' }],
    [{ who: 'action', text: 'He meows at it. Nothing happens. He seems satisfied with that.' }],
  ],
};

// Shown when the Register is opened, by how many of the chapter's entries are in.
export const registerRemarks = [
  { atLeast: 0, text: 'A modest start. Everything has to be sat on by somebody.' },
  { atLeast: 6, text: 'A respectable holding.' },
  { atLeast: 12, text: 'Most of the garden is now mine. The rest is a formality.' },
  { atLeast: 20, text: 'Everything. I have sat on everything. There is nothing left to sit on but the kitten.' },
];

// ---------------------------------------------------------------------------
// Moments: one-off discoveries. Each is found by doing something, plays once,
// and is counted on the end card ("Moments found: 5 of 9"). `how` tells the
// engine what triggers it; the staging is described in the action lines.
// ---------------------------------------------------------------------------
export const moments = {
  misterMouse: {
    title: 'Mister Mouse',
    how: 'Knock or Look at the lump of soil at the back of the daffodil bed (hotspot id: lump).',
    lines: [
      { who: 'action', text: 'Something grey is sticking out of the soil. He digs. He stops. He digs much faster.' },
      { who: 'thought', text: 'Mister Mouse. I thought you\'d gone. I looked everywhere. I looked in the same three places, many times.' },
      { who: 'action', text: 'He carries Mister Mouse out of the flowerbed by one ear, the way he always has.' },
      { who: 'pip', text: 'Who\'s that?' },
      { who: 'phoebus', text: 'An old friend. He doesn\'t say much. He\'s been through a great deal. Mostly me.' },
      { who: 'action', text: 'He puts Mister Mouse down in front of her. Pip picks him up. He is nearly her size. She will not be parted from him.' },
    ],
    // From here on Pip carries Mister Mouse in her mouth when walking and sets
    // him down beside her when she sits. He is in the sunbeam at the ending.
    effect: 'pipCarriesMouse',
  },

  frog: {
    title: 'The frog',
    how: 'Knock the trough a second time.',
    lines: [
      { who: 'action', text: 'A frog comes out of the trough at head height. Both cats leave the ground.' },
      { who: 'pip', text: 'WHAT WAS THAT.' },
      { who: 'phoebus', text: 'A frog. I knew it was there.' },
      { who: 'thought', text: 'I did not know it was there.' },
    ],
  },

  hoseVictory: {
    title: 'Authority',
    how: 'Sit on the hose while the sprinkler is running.',
    lines: [], // the hose's own sit lines play; this entry only counts the moment
  },

  zoomies: {
    title: 'The zoomies',
    how: 'Sit in any spot rated 4 or 5 for a few seconds, then walk away.',
    lines: [
      { who: 'action', text: 'It comes over him without warning. He is at the far fence. He is at the near fence. He is on the bench. He is sitting down, washing a paw, as if nothing has happened.' },
      { who: 'pip', text: 'What was THAT?' },
      { who: 'phoebus', text: 'What was what?' },
    ],
  },

  butterfly: {
    title: 'The butterfly',
    how: 'Unprompted, once Pip is following and the cats are on the open lawn.',
    // A butterfly wanders across. What Pip does depends on her leading style.
    lines: {
      ahead: [
        { who: 'action', text: 'Pip launches herself at the butterfly, misses by a metre, and lands in a heap. The butterfly carries on.' },
        { who: 'pip', text: 'Nearly!' },
        { who: 'phoebus', text: 'Not nearly.' },
      ],
      beside: [
        { who: 'action', text: 'Pip watches the butterfly go by from between his front legs.' },
        { who: 'pip', text: 'Is it allowed to do that?' },
        { who: 'phoebus', text: 'I\'m permitting it.' },
      ],
      pace: [
        { who: 'action', text: 'Pip sits very still. The butterfly lands on her ear. Neither of them moves for a long time.' },
        { who: 'thought', text: 'I have been trying to get one to do that for years.' },
      ],
    },
  },

  petal: {
    title: 'Bless you',
    how: 'Unprompted, the first time the cats pause near the pear tree.',
    lines: [
      { who: 'action', text: 'A petal comes down and lands on Pip\'s nose. She goes cross-eyed. She sneezes. She falls over.' },
      { who: 'phoebus', text: 'Bless you.' },
    ],
  },

  ballOver: {
    title: 'Sorry!',
    how: 'Unprompted, mid-garden, once: a tennis ball comes over the right-hand fence and becomes the `ball` hotspot.',
    lines: [
      { who: 'action', text: 'A ball comes over the fence, bounces twice, and stops.' },
      { who: 'human', text: 'Sorry!' },
      { who: 'thought', text: 'They always say that. And yet.' },
    ],
  },

  sockFall: {
    title: 'The great escape',
    how: 'Unprompted, when the cats first pass the washing line: a sock drops and becomes the `sock` hotspot.',
    lines: [{ who: 'action', text: 'The wind takes a sock off the line. It lands on the lawn and lies there, free at last.' }],
  },

  pigeonLanding: {
    title: 'Arrivals',
    how: 'Unprompted, the first time the cats come near the shed.',
    lines: [
      { who: 'action', text: 'The pigeon lands on the shed roof, far too hard, and has to walk about a bit to pretend it meant to.' },
      { who: 'thought', text: 'I know that walk. I have done that walk.' },
    ],
  },
};

// ---------------------------------------------------------------------------
// Chatter: Pip's questions. When the two cats have been standing or sitting
// near each other for a while with nothing happening, the next one plays as
// small speech bubbles over their heads. They never take control away, each
// plays once, and they stop for the chapter when they run out.
// ---------------------------------------------------------------------------
export const chatter = [
  [{ who: 'pip', text: 'Do birds have beds?' }, { who: 'phoebus', text: 'Nests.' }, { who: 'pip', text: 'Are they fluffy?' }, { who: 'phoebus', text: 'Not fluffy enough. It\'s why they\'re always in such a hurry.' }],
  [{ who: 'pip', text: 'Why is the sky that colour?' }, { who: 'phoebus', text: 'I asked for it.' }],
  [{ who: 'pip', text: 'Are you old?' }, { who: 'phoebus', text: 'I\'m established.' }],
  [{ who: 'pip', text: 'What\'s the grass for?' }, { who: 'phoebus', text: 'Eating. Then being sorry.' }],
  [{ who: 'pip', text: 'Why have you got a black bit on your chin?' }, { who: 'phoebus', text: 'It\'s distinguished.' }, { who: 'pip', text: 'It looks like you dipped it in something.' }, { who: 'phoebus', text: 'It\'s distinguished.' }],
  [{ who: 'pip', text: 'Where does the sun go at night?' }, { who: 'phoebus', text: 'I let it rest.' }],
  [{ who: 'pip', text: 'What happens if it rains?' }, { who: 'phoebus', text: 'We go in, and I complain until it stops. It has worked every single time.' }],
  [{ who: 'pip', text: 'Do the Large Ones belong to you?' }, { who: 'phoebus', text: 'I\'ve sat on both of them. So, yes.' }],
  [{ who: 'pip', text: 'Have you always lived here?' }, { who: 'phoebus', text: 'I have always lived wherever I am.' }],
  [{ who: 'pip', text: 'What do I do if I get lost?' }, { who: 'phoebus', text: 'Sit down and make a noise. Someone will come.' }, { who: 'pip', text: 'Will you come?' }, { who: 'phoebus', text: '...I said someone.' }],
  [{ who: 'pip', text: 'Is it my garden too?' }, { who: 'phoebus', text: 'Have you sat on it?' }, { who: 'action', text: 'Pip sits down, hard, on the lawn.' }, { who: 'pip', text: 'I have now.' }, { who: 'phoebus', text: 'Hm.' }],
  [{ who: 'pip', text: 'I like it here.' }, { who: 'phoebus', text: 'It\'s adequate.' }, { who: 'thought', text: 'It is the best garden in the world. I don\'t tell it so. It would get ideas.' }],
];

// End card tallies.
export const tallies = {
  register: 'Things sat on: {n} of {total}',
  moments: 'Moments found: {n} of {total}',
};
