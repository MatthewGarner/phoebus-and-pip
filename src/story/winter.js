// Chapter 4 — Winter: First Snow.
//
// Story data only, same shapes as the other chapters. The player is Phoebus
// again, and 'thought' lines are his. For the first time he is the one
// following: Pip leads, and Pip does the talking to Conker.
//
// Setting: the first morning of snow. Everything white and quiet, breath
// showing, pawprints left behind, the sun low and pale. The same garden and
// allotments.
//
// Her temperament leads the walk. Her words to Conker come from the cat flap.

export const chapter = {
  id: 'winter',
  season: 'Winter',
  title: 'First Snow',
};

export const opening = [
  { who: 'thought', text: 'Ten o\'clock. I am on time. I am, in fact, early.' },
  { who: 'thought', text: 'Something has happened to the garden.' },
];

export const hints = {
  flagstone: 'Go and bring the sun, as usual',
  conker: 'Something under the bench is shivering',
  spots: 'Find a warm nest. Meow at Pip for a clue.',
  register: 'Which seat stayed warm all night? Check Summer in the Register.',
  fence: 'Follow Pip through the hole in the far fence',
  steam: 'Look for steam. Sit where the snow has melted.',
  blanket: 'It needs the softest thing there is',
  duet: 'Hold to start the Dinner Song. Let Pip finish.',
  bed: 'Go in',
};

// At the flagstone, which is under the snow.
export const tenOClock = [
  { who: 'pip', text: 'The garden\'s the wrong colour.' },
  { who: 'phoebus', text: 'I was on time. I was early.' },
  { who: 'pip', text: 'Maybe it\'s under the white.' },
  { who: 'action', text: 'He digs. He finds the flagstone. It is cold. He sits on it anyway, to make a point, and stands up again very quickly.' },
  { who: 'phoebus', text: 'I have brought the sun every day of my life, and today it has simply not come. I don\'t know what I did.' },
  { who: 'pip', text: 'Maybe it\'s not you. Maybe it\'s just winter.' },
  { who: 'thought', text: 'That had not occurred to me. I am not sure I like it.' },
];

// Under the bench, in a drift of leaves.
export const conker = {
  intro: [
    { who: 'action', text: 'Under the bench, in the last of the leaves, something small and round is shivering.' },
    { who: 'conker', text: 'I\'m supposed to be asleep. Everyone else is asleep. I wasn\'t big enough in time.' },
    { who: 'pip', text: 'In time for what?' },
    { who: 'conker', text: 'Winter.' },
    { who: 'thought', text: 'I know this one. I know how this goes. I open my mouth.' },
    { who: 'conker', text: 'What if it\'s too big out there? What if I\'m not the right size for it?' },
    { who: 'action', visual: true, text: 'Pip gets there first.' },
  ],
  // What Pip says is what the player said to her at the cat flap, in spring.
  answer: {
    first: [{ who: 'pip', text: 'There\'s room by me. I\'ll tuck my feet in.' }],
    beside: [{ who: 'pip', text: 'It is big. I\'ll be right next to you.' }],
    ahead: [{ who: 'pip', text: 'Race you to the end of the bench. You say when.' }],
    pace: [{ who: 'pip', text: 'Then today we only do the bench.' }],
  },
  after: [
    { who: 'thought', text: 'The doorstep. I was only trying to get to my sunbeam.' },
    { who: 'thought', text: 'I had no idea anyone was listening.' },
  ],
  // A chapter started on its own may have no record of that spring morning.
  firstMeeting: [
    { who: 'thought', text: 'I had my mouth open.' },
    { who: 'thought', text: 'I think I\'ll leave this one to her.' },
  ],
  // Naming him. Use `kept` if Pip found the conker in autumn, else `plain`.
  naming: {
    kept: [
      { who: 'pip', text: 'What\'s your name?' },
      { who: 'conker', text: 'I haven\'t got one yet.' },
      { who: 'pip', text: 'I found something like you once. Small and round and shut tight, with something good inside. You can be Conker.' },
    ],
    plain: [
      { who: 'pip', text: 'What\'s your name?' },
      { who: 'conker', text: 'I haven\'t got one yet.' },
      { who: 'pip', text: 'You\'re small and round and shut tight. You look like a conker. There\'s something good inside those.' },
    ],
  },
};

// The hunt for the warmest spot. Finding warm places is the one thing Phoebus
// knows better than anyone alive. Each candidate is a hotspot; Sit tests it.
// Pip can help even if Phoebus never wrote down the temperature.
export const spots = {
  intro: [
    { who: 'pip', text: 'He needs a nest. Somewhere warm. Phoebus, you know all the warm places.' },
    { who: 'thought', text: 'I do. It is the only thing I have ever really studied.' },
  ],
  clue: {
    remembered: { who: 'pip', text: 'Remember the pile of leaves that was breathing? Come on.' },
    first: { who: 'pip', text: 'Look for the bit the snow won’t stay on. I’ll show you.' },
  },
  underShed: [
    { who: 'action', visual: true, text: 'He goes under the shed and sits, very still, with his eyes half shut.' },
    { who: 'phoebus', text: 'Dry. Out of the snow. ...No. There\'s a draught. It comes straight under and out the other side.' },
    { who: 'phoebus', text: 'Two out of five. I wouldn\'t put a hedgehog in it.' },
  ],
  behindButt: [
    { who: 'action', visual: true, text: 'He squeezes in behind the water butt and sits.' },
    { who: 'phoebus', text: 'Sheltered. But damp. Damp is just cold wearing a disguise.' },
    { who: 'phoebus', text: 'One.' },
  ],
  greenhouse: [
    { who: 'action', visual: true, text: 'He sits in the greenhouse. The glass is white with frost on the inside.' },
    { who: 'phoebus', text: 'A house made of sun is only as good as the sun. Three, at noon. One, by night.' },
  ],
  compostHeap: [
    { who: 'action', visual: true, text: 'He sits on the compost heap. The snow has not settled on it. A little steam is coming off the top.' },
    { who: 'phoebus', text: 'Warm from underneath. No sun on it at all. It makes its own.' },
    { who: 'pip', text: 'From the inside.' },
    { who: 'phoebus', text: 'You remembered.' },
    { who: 'pip', text: 'You said to remember this place.' },
    { who: 'phoebus', text: 'Five. This is the one.' },
  ],
  // In Summer he makes a point of telling her how far the heat travels.
  rememberedSit: { who: 'pip', text: 'All the way through to your middle. You never said how far that was.' },
  firstHeap: [
    { who: 'phoebus', text: 'How did you know?' },
    { who: 'pip', text: 'Look. The leaves are breathing.' },
  ],
  wrong: [
    [{ who: 'phoebus', text: 'Cold. I can tell from here, but I sat on it to be fair.' }],
    [{ who: 'phoebus', text: 'No. And I\'d like it noted that I\'m sitting in snow for somebody else.' }],
  ],
  claimed: [
    { who: 'conker', text: 'Is it mine?' },
    { who: 'pip', text: 'Have you sat in it?' },
    { who: 'action', visual: true, text: 'Conker sits down in the hollow at the side of the heap.' },
    { who: 'conker', text: 'I have now.' },
    { who: 'pip', text: 'Then that\'s the law.' },
    { who: 'thought', text: 'Oh no. There are two of them now.' },
  ],
};

// The softest thing.
export const blanket = {
  intro: [
    { who: 'pip', text: 'It needs something soft. The softest thing there is.' },
    { who: 'thought', text: 'I know where the softest thing in the world is. It is in my bed. It is most of my bed.' },
  ],
  options: [
    { style: 'beside', text: 'We\'ll carry it together. Take a corner.', outcome: [
      { who: 'action', visual: true, text: 'They carry it between them, one at each end, down the white garden. It draws a long line in the snow behind them.' },
    ] },
    { style: 'ahead', text: 'Last one to the cat flap carries the heavy end.', outcome: [
      { who: 'action', text: 'Pip takes the heavy end and runs. He takes the light end and is towed along behind his own blanket.' },
    ] },
    { style: 'pace', text: 'Give me a moment with it first. ...All right.', outcome: [
      { who: 'action', visual: true, text: 'He lies on it one last time. He turns round three times. He gets up.' },
      { who: 'thought', text: 'It was a very good blanket. It still is. It\'s just going to be somewhere else.' },
    ] },
  ],
  nest: [
    { who: 'action', visual: true, text: 'Conker turns round three times in the blanket. He leaves one eye open.' },
    { who: 'phoebus', text: 'I should mention that I have sat on that blanket. Legally, the hedgehog is now mine.' },
    { who: 'pip', text: 'Ours.' },
    { who: 'phoebus', text: '...I\'ll allow it.' },
  ],
  // Only if Pip has Mister Mouse.
  mouse: [
    { who: 'action', visual: true, text: 'Pip puts Mister Mouse down at the edge of the nest, facing outwards.' },
    { who: 'pip', text: 'He\'ll keep watch. He\'s good at it.' },
    { who: 'phoebus', text: 'He\'s had practice.' },
  ],
};

export const duet = [
  { who: 'action', text: 'Up at the house: a fork, on a tin. The two cats look at each other.' },
  { who: 'action', text: 'They sing the Dinner Song together, all the way up the garden. It is appalling. A light comes on next door.' },
  { who: 'human', text: 'All right! ALL RIGHT. Both of you. Honestly.' },
];

// Indoors. The fluffy bed, with most of its blanket gone. No control.
// This is the second of the two places where the silliness stops.
export const bed = [
  { who: 'thought', text: 'The bed is the wrong size.' },
  { who: 'action', visual: true, text: 'Pip climbs in and turns round three times.' },
  { who: 'thought', text: 'No. It\'s the right size.' },
  { who: 'action', visual: true, text: 'A hand comes down. One head is scratched, and then the other.' },
  { who: 'thought', text: 'The sun did not come today. I didn\'t bring it. I don\'t think I ever did.' },
  { who: 'thought', text: 'I\'ve given away most of my bed. I\'m going to have to stick a foot out.' },
  { who: 'pip', text: 'Phoebus. I\'ve sat next to you for a whole year.' },
  { who: 'phoebus', text: 'You have.' },
  { who: 'pip', text: 'So by the law...' },
  { who: 'phoebus', text: 'Yes. I checked. You\'re mine.' },
  { who: 'action', visual: true, text: 'A pause.' },
  { who: 'phoebus', text: 'I have also sat next to you for a whole year.' },
  { who: 'pip', text: 'So you\'re...' },
  { who: 'phoebus', text: 'Go to sleep.' },
  { who: 'thought', text: 'The box is still by the back door. Nobody has taken it anywhere. Nobody is going to.' },
  { who: 'action', visual: true, text: 'Pip, asleep, kicks him in the head with both back feet.' },
  { who: 'thought', text: 'The Second Art. I taught her that.' },
];

// After `bed`: the Register opens by itself to its last page and two new
// entries write themselves in, one after the other. The second is in a
// different, smaller, wobblier hand.
export const finalEntries = [
  { name: 'Pip', warmth: 5, note: 'Sat next to, for one year. Mine.', hand: 'phoebus' },
  { name: 'Phoebus', warmth: 5, note: 'Mine. That\'s the law. I checked.', hand: 'pip' },
];

// One last shot. Spring again, ten o'clock; two cats walk down the garden and
// the sunbeam arrives on the flagstone as they do.
export const coda = {
  common: [
    { who: 'pip', text: 'You brought it back!' },
    { who: 'phoebus', text: '...We were on time.' },
  ],
  beside: [{ who: 'action', text: 'By the compost heap, a small round shape is waking up. Pip has sat beside it every day. She is there now.' }],
  ahead: [{ who: 'action', text: 'Pip is already on top of a fence he has never crossed, looking back at him.' }, { who: 'pip', text: 'Race you.' }],
  pace: [{ who: 'action', text: 'The robin lands on the flagstone next to Pip. It stays.' }],
};

export const endCard = {
  heading: 'Phoebus & Pip',
  sub: 'The End',
  dedication: 'For Phoebus, who is real, and is probably asleep.',
};

// ---------------------------------------------------------------------------
// Play data for Winter. Verbs: look, sit, knock, meow, kick, song, weave, bath.
// ---------------------------------------------------------------------------
export const register = {
  title: 'The Register of Things I Have Sat On',
  subtitle: 'Volume Four. Winter. Conditions were against me.',
  warmthLabels: ['Cold. An insult.', 'Cool.', 'Acceptable.', 'Warm.', 'Very warm.', 'Perfect. Tell no one.'],
};

export const things = {
  snow: {
    name: 'The snow',
    look: [[{ who: 'thought', text: 'It is cold, and it is everywhere, and it was not here yesterday. Nobody has explained it and nobody is going to.' }]],
    sit: { warmth: 0, note: 'Sat on the whole garden at once. Cold. An insult. On every side.', lines: [{ who: 'action', text: 'He sits in the snow. He lifts one paw. He lifts another. He runs out of paws.' }] },
    knock: [[{ who: 'action', text: 'He pats the snow. His paw goes in. He pulls it out and shakes it. He does this with all four, in order, like a very slow dance.' }]],
    kick: [[{ who: 'action', text: 'He kicks the snow. It goes up. It comes down on him. He blames the kitten.' }]],
  },
  snowman: {
    name: 'The snowman',
    look: [[{ who: 'thought', text: 'They have built a third Large One, out of weather. He is the quietest of them. I like him best.' }]],
    sit: { warmth: 0, note: 'Sat on his head. He didn\'t mind. He\'s the only one of them who never moves when I\'m comfortable.', lines: [{ who: 'action', text: 'He climbs the snowman and sits on its head. The snowman now has a hat that purrs.' }] },
    knock: [[{ who: 'action', text: 'He pulls the carrot out. He looks at it. He puts it back, slightly wrong.' }, { who: 'thought', text: 'Nobody will notice.' }]],
    weave: [[{ who: 'thought', text: 'No feet. Like the scarecrow. I\'m beginning to think it\'s deliberate.' }]],
  },
  frozenTrough: {
    name: 'The trough',
    look: [[{ who: 'thought', text: 'The trough has gone hard. The cat who lives in it has gone. I hope he\'s somewhere warm.' }]],
    knock: [[{ who: 'action', text: 'He pats the ice. His paw slides. He pats it again. All four feet slide, in four directions.' }]],
    sit: { warmth: 0, note: 'Sat on water. It let me. First time for everything.', lines: [{ who: 'action', text: 'He sits on the ice, astonished, and very slowly rotates.' }] },
  },
  sprinkler: {
    name: 'The sprinkler',
    look: [[{ who: 'thought', text: 'My enemy is asleep under the snow. I have decided to let him. It\'s that sort of day.' }]],
  },
  bench: {
    name: 'The bench',
    look: [[{ who: 'thought', text: 'The bench has grown a cushion. A cold one. Typical.' }]],
    sit: { warmth: 1, note: 'Warm from eleven until two, in other seasons.', lines: [{ who: 'action', text: 'He sits in the snow on the bench. It leaves a perfect cat-shaped hole when he gets up.' }] },
  },
  birdTable: {
    name: 'The bird table',
    look: [[{ who: 'thought', text: 'The Large Ones have started feeding the birds. In my garden. Without a word to me. ...It is cold, I suppose.' }]],
    meow: [[{ who: 'action', text: 'He opens his mouth to chatter at the robin. He shuts it again.' }, { who: 'thought', text: 'It\'s that sort of day.' }]],
  },
  pawprints: {
    name: 'The pawprints',
    look: [[
      { who: 'thought', text: 'Two lines of feet, all the way down the garden. Mine, and next to them, hers.' },
      { who: 'thought', text: 'Hers used to be much smaller.' },
    ]],
  },
  icicle: {
    name: 'The icicle',
    look: [[{ who: 'thought', text: 'The shed is growing a tooth.' }]],
    knock: [[{ who: 'action', text: 'He bats the icicle. It rings. He bats it again, very gently, just to hear it.' }]],
  },
  box: {
    name: 'The cardboard box',
    look: [[{ who: 'thought', text: 'Still here. I check every day.' }]],
    recall: {
      choice: 'box',
      beside: { look: [{ who: 'thought', text: 'Still here. I check every day. She checks on me checking.' }] },
      ahead: { look: [{ who: 'thought', text: 'Still here. I check every day. My tail still counts.' }] },
      pace: { look: [{ who: 'thought', text: 'Still here. I check every day. I told her I would.' }] },
    },
    sit: { warmth: 3, note: 'Third entry for the same box. I\'m allowed. It\'s my book.', lines: [{ who: 'action', text: 'He gets in the box. Pip gets in the box. It was not built for this and it holds.' }] },
  },
  blanketBed: {
    name: 'The fluffy bed',
    look: [[{ who: 'thought', text: 'The fluffy bed. The best blanket in the world is in it. I\'ve had it since before records began.' }]],
  },
  conker: {
    name: 'Conker',
    look: [[{ who: 'thought', text: 'Very small. Entirely points. Nothing like a kitten. And yet.' }]],
    sitRefused: [[{ who: 'thought', text: 'He is not furniture. He is also mostly spikes.' }]],
    knock: [[{ who: 'action', text: 'He pats the hedgehog, once, extremely carefully, the way he once tested a kitten.' }, { who: 'conker', text: 'What was that for?' }, { who: 'phoebus', text: 'Checking.' }]],
    meow: [[{ who: 'action', text: 'He meows at Conker. Conker makes a very small sniffing sound back. They leave it there.' }]],
  },
  pip: {
    name: 'Pip',
    sit: null,
    sitRefused: [
      [{ who: 'thought', text: 'She is not furniture. I\'ve been saying that for a year. I am no longer sure what else she is.' }],
    ],
    knock: [[{ who: 'action', text: 'He pats the top of her head. He has to reach up a little, now.' }]],
    meow: [[{ who: 'action', text: 'He meows. She answers. It\'s the same note as his, nearly.' }, { who: 'pip', text: 'I know. You\'re here.' }]],
    bath: [[{ who: 'action', text: 'He washes the snow off her ears. She washes the snow off his. Nobody remarks on it.' }]],
  },
  phoebus: {
    name: 'Phoebus',
    self: [
      [{ who: 'action', text: 'Mrrp. (His breath shows. He watches it go.)' }],
      [{ who: 'action', text: 'Mrrow. (He does it again to see the breath again.)' }],
      [{ who: 'action', text: 'He shakes one back foot, then the other, as he walks. It does not help.' }],
    ],
    tail: [[{ who: 'action', text: 'He looks at his tail. There is snow on the end of it. He decides it has suffered enough.' }]],
  },
};

export const fallback = {
  sit: [[{ who: 'thought', text: 'It\'s under the snow. Everything is. I\'m not sitting on all of it individually.' }]],
  knock: [[{ who: 'action', text: 'He pats it. Snow falls off. Underneath, it is the same thing as before, only colder.' }]],
  meow: [[{ who: 'action', text: 'He meows at it. The sound doesn\'t go anywhere. Snow keeps things.' }]],
  kick: [[{ who: 'thought', text: 'Too cold for kicking. I\'d have to lie down.' }]],
  song: [[{ who: 'thought', text: 'Not yet. I\'ll know when.' }]],
  weave: [[{ who: 'thought', text: 'Nobody\'s feet are out here. They have more sense. For once.' }]],
  bath: [[{ who: 'action', text: 'He washes a shoulder. One must keep up standards, especially in weather.' }]],
};

export const moments = {
  twoLines: { title: 'Two lines of feet', how: 'Look at the pawprints.', lines: [] },
  quietest: { title: 'The quietest of them', how: 'Sit on the snowman.', lines: [] },
  catShaped: { title: 'A cat-shaped hole', how: 'Sit on the bench.', lines: [] },
  truce: { title: 'That sort of day', how: 'Meow at the bird table.', lines: [] },
  stillHere: { title: 'I check every day', how: 'Look at the box.', lines: [] },
  first: {
    title: 'First',
    how: 'Unprompted, the first time Pip steps into deep snow.',
    lines: [
      { who: 'action', visual: true, text: 'Pip steps off the doorstep and disappears up to her chin.' },
      { who: 'pip', text: 'It\'s too big out here!' },
      { who: 'action', text: 'She thinks about that. She starts to laugh, or whatever it is that cats do.' },
      { who: 'pip', text: 'I\'m exactly the right size for it.' },
    ],
  },
};

export const beforeConker = [
  [{ who: 'phoebus', text: 'What is it?' }, { who: 'pip', text: 'I don\'t know. I\'ve never had one either.' }, { who: 'phoebus', text: 'It\'s cold, and it\'s everywhere, and it wasn\'t here yesterday.' }, { who: 'pip', text: 'Like me. In spring.' }, { who: 'phoebus', text: '...You weren\'t cold.' }],
  [{ who: 'pip', text: 'Am I in your way?' }, { who: 'phoebus', text: 'Yes.' }, { who: 'pip', text: 'I\'ll move.' }, { who: 'phoebus', text: 'Then I\'d only have to come and sit by you again.' }],
  [{ who: 'phoebus', text: 'You ask fewer questions these days.' }, { who: 'pip', text: 'I\'ve got some answers now.' }, { who: 'phoebus', text: 'Hm. Don\'t get too many. It spoils the walk.' }],
];

export const chatter = [
  ...beforeConker,
  [{ who: 'pip', text: 'Will he remember us when he wakes up?' }, { who: 'phoebus', text: 'He\'ll remember he was warm. That\'s the main thing anybody remembers.' }],
  [{ who: 'pip', text: 'Which Art is this one? Looking after somebody?' }, { who: 'phoebus', text: 'It isn\'t one of the Arts.' }, { who: 'pip', text: 'It should be.' }, { who: 'phoebus', text: 'I\'ll put it to the committee.' }, { who: 'pip', text: 'Who\'s on the committee?' }, { who: 'phoebus', text: 'Me.' }],
];

export const tallies = {
  register: 'Things sat on: {n} of {total}',
  moments: 'Moments found: {n} of {total}',
};
