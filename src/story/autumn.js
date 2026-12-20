// Chapter 3 — Autumn: The Shed.
//
// Story data only, same shapes as the other chapters.
// THE PLAYER IS PIP for most of this chapter. From `bed` onward, lines with
// who: 'thought' are Pip's thoughts, not Phoebus's, and should be shown in her
// colour. The one exception is `shedInside`, which cuts to Phoebus.
//
// Setting: late autumn, late afternoon going to dusk and then dark. Wind,
// falling leaves, long shadows, lit windows at the house. The same garden and
// allotments, re-dressed. Phoebus is shut in the allotment shed. Pip checks
// his favourite places one by one (the Register from earlier chapters is, in
// effect, her map), finds him, cannot open the door, and fetches the human
// with the Dinner Song and the Weave.
//
// On the way out Pip recalls individual answers. By the time she brings
// him home, the way she speaks is her own.

export const chapter = {
  id: 'autumn',
  season: 'Autumn',
  title: 'The Shed',
};

// Played as Phoebus, about a minute.
export const opening = [
  { who: 'thought', text: 'The sun has been getting careless. It arrives late and it leaves early, and yesterday it missed the flagstone altogether and landed on a shelf in the other shed.' },
  { who: 'thought', text: 'I am going to go and supervise it personally.' },
];

// After the player walks him into the allotment shed and taps the shelf.
export const door = [
  { who: 'action', text: 'He jumps onto the shelf, into the last square of sun, and sits.' },
  { who: 'thought', text: 'Mine.' },
  { who: 'action', text: 'He turns round three times and goes to sleep.' },
  { who: 'action', text: 'The wind gets up. The door swings shut. The latch drops.' },
];

// Cut to Pip, alone in the fluffy bed by the back door, as the light goes.
export const bed = [
  { who: 'thought', text: 'Phoebus is always here by now.' },
  { who: 'thought', text: 'The bed is the wrong size without him in it.' },
  { who: 'thought', text: 'He says if you\'re lost, you sit down and make a noise, and someone will come.' },
  { who: 'thought', text: 'But I\'m not the one who\'s lost.' },
];

// Three thresholds on the way out. At each, Pip stops, and says one of these.
export const thresholds = {
  doorstep: {
    hint: 'Go out through the cat flap. On your own.',
    first: [{ who: 'thought', text: 'It\'s the same step in the dark. It is.' }],
    beside: [{ who: 'thought', text: 'He\'d be right next to me. So I\'ll walk where he\'d be walking.' }],
    ahead: [{ who: 'thought', text: 'Race you to the water butt, Pip. Ready? Go.' }],
    pace: [{ who: 'thought', text: 'Only the doorstep. Then only the path. Then only the lawn.' }],
  },
  lawn: {
    hint: 'Cross the dark lawn',
    first: [{ who: 'thought', text: 'It\'s only grass. I\'ve met grass.' }],
    beside: [{ who: 'thought', text: 'Stay on the dry side. Whichever side he\'d be on.' }],
    ahead: [{ who: 'thought', text: 'We run when it turns its back. ...It\'s not looking. Go!' }],
    pace: [{ who: 'thought', text: 'The long way, round by the daffodils. I know where they were.' }],
  },
  fence: {
    hint: 'Through the hole in the far fence',
    first: [{ who: 'thought', text: 'He might be just through there.' }],
    beside: [{ who: 'thought', text: 'I go, you go, nobody gets left. ...I\'ll go for both of us.' }],
    ahead: [{ who: 'thought', text: 'Last one through is a cabbage. ...I hope it\'s me.' }],
    pace: [{ who: 'thought', text: 'Have a good look first. It\'ll still be there. So will he.' }],
  },
};

// Hints shown at the top of the screen while Pip has control.
export const hints = {
  search: 'Look in his places. He\'s always in one of them.',
  allotments: 'Try the allotments, through the hole in the far fence',
  shed: 'The other shed. Go to the door',
};

// His places, checked one by one. Each is a hotspot; Look plays these. They
// can be visited in any order and none is required, but `heard` only triggers
// once at least three have been checked.
export const search = {
  flagstone: [{ who: 'thought', text: 'The ten o\'clock. But it isn\'t ten o\'clock. It\'s nearly dark o\'clock, and the stone\'s gone cold.' }],
  bench: [{ who: 'thought', text: 'The bench. Warm from eleven until two, he says. It isn\'t two. It isn\'t warm. He isn\'t on it.' }],
  box: [{ who: 'thought', text: 'The box. It\'s still here. He said it would be. He isn\'t in it, though, and he\'s nearly always in it.' }],
  laundryBasket: [{ who: 'thought', text: 'There\'s a dent in the washing where he was. It\'s cold. I put my paw in it. There\'s room for three more.' }],
  greenhouse: [{ who: 'thought', text: 'The house made of sun. There\'s no sun left in it. Just tomatoes, in the dark, not being Phoebus.' }],
  compostHeap: [
    { who: 'thought', text: 'It\'s still warm. Even at night. He said to remember this place.' },
    { who: 'thought', text: 'I\'m remembering it. He\'s not here.' },
  ],
  henRun: [{ who: 'thought', text: 'The hens are all in a row with their heads tucked in. Nobody\'s lost in there.' }],
  scarecrow: [
    { who: 'thought', text: 'He\'s bigger in the dark.' },
    { who: 'thought', text: 'He hasn\'t got any feet. You can\'t chase anybody with no feet.' },
    { who: 'action', text: 'She walks past the scarecrow. She does not run. It is quite a near thing.' },
  ],
  catmintPatch: [{ who: 'thought', text: 'It\'s gone all brown. I had a sniff. My feet didn\'t do anything.' }],
};

// When Pip is in the allotments and has checked three or more places.
export const heard = [
  { who: 'action', text: 'From the other shed, very faintly, and trying not to sound worried: mrrp.' },
  { who: 'thought', text: 'That\'s his little one.' },
];

// At the shed door. Phoebus is a muffled voice.
export const shedDoor = [
  { who: 'phoebus', text: 'Ah. Pip. Good. I am not stuck.' },
  { who: 'pip', text: 'The door\'s shut.' },
  { who: 'phoebus', text: 'I am inside, on purpose, for longer than I planned.' },
  { who: 'pip', text: 'Is it cold in there?' },
  { who: 'phoebus', text: '...' },
  { who: 'phoebus', text: 'It is a little cold in here.' },
  { who: 'action', text: 'She tries the door. She tries the latch. She jumps for it. She is not tall enough by a long way.' },
  { who: 'pip', text: 'I\'m the wrong size for the latch.' },
  { who: 'phoebus', text: 'It doesn\'t matter. Go in. Go and get warm. Someone will come in the morning.' },
  { who: 'pip', text: 'No.' },
  { who: 'pip', text: 'If I\'m the wrong size, I\'ll go and get someone the right size.' },
];

// At the back door: the player performs the Song (hold, and add the wobble).
export const song = {
  hint: 'Sing the Dinner Song at the back door',
  before: [{ who: 'thought', text: 'It\'s not begging. It\'s information. Delivered with feeling.' }],
  // If the first squeak doesn't reach the kitchen, she remembers her lesson.
  small: { who: 'action', text: 'A small sound comes out. A light stays on, and nothing else happens.' },
  again: {
    beside: { who: 'thought', text: 'Again. I\'ll do his bit too.' },
    ahead: { who: 'thought', text: 'Three gardens away. And I only need the kitchen.' },
    pace: { who: 'thought', text: 'That one was mine. It\'ll grow. Again.' },
    first: { who: 'thought', text: 'They didn\'t hear. I\'ve got another one.' },
  },
  full: [{ who: 'action', text: 'Three syllables. A wobble in the middle. It is small, and flat, and enormous.' }],
  answered: [
    { who: 'human', text: 'Pip? What on earth... you\'ve been fed. You\'ve BEEN fed.' },
    { who: 'action', text: 'She sings it again, straight at their knees.' },
    { who: 'human', text: 'What is it? Where\'s Phoebus? Is he not with you?' },
  ],
};

// The Weave: lead the legs down the dark garden to the shed. Go too fast and
// they stop; come back and fetch them.
export const weave = {
  hint: 'Walk in front of their feet. Steer them to the shed.',
  barks: [
    { who: 'human', text: 'All right, all right, I\'m coming. Where are we going?' },
    { who: 'human', text: 'It\'s pitch dark, you daft thing.' },
    { who: 'human', text: 'Slow down. I\'ve only got two legs.' },
    { who: 'human', text: 'Not the allotments. Pip. Pip!' },
    { who: 'human', text: '...Is that him?' },
  ],
  stopped: [{ who: 'thought', text: 'They\'ve stopped. They do that. You have to go back and get under their feet again.' }],
};

// Cut to the inside of the shed, while Pip is on her way. Phoebus's thoughts.
// This is the first of the two places in the game where the silliness stops.
export const shedInside = [
  { who: 'thought', text: 'I have sat on the shelf, the flowerpot, the bag of compost and the lawnmower. By law this is now entirely my shed. It has not made it any warmer.' },
  { who: 'thought', text: 'I sent her in. That was correct. It is cold and she is small.' },
  { who: 'thought', text: 'The sun will not know where I am in the morning. I will not be there to bring it.' },
  { who: 'thought', text: 'She will think I didn\'t come.' },
  { who: 'action', text: 'A long quiet. Wind. Then, a long way off, a sound.' },
  { who: 'thought', text: 'Somewhere up the garden, someone is singing the Dinner Song. Badly. Flat. With far too many notes.' },
  { who: 'thought', text: 'It is the best thing I have ever heard.' },
];

// The torch, the latch, the door.
export const out = {
  intro: [
    { who: 'human', text: 'Phoebus? Oh, you silly old... how long have you been in there?' },
    { who: 'action', text: 'Phoebus walks out with enormous dignity and one cobweb.' },
    { who: 'phoebus', text: 'I had it under control.' },
  ],
  reply: {
    beside: [{ who: 'pip', text: 'I had to go away a bit. I came straight back.' }],
    ahead: [{ who: 'pip', text: 'Race you home. ...Stay where I can see you.' }],
    pace: [{ who: 'pip', text: 'We only have to do the path. Then only the doorstep.' }],
  },
  after: [
    { who: 'phoebus', text: '...Your song had too many notes.' },
    { who: 'pip', text: 'Sorry.' },
    { who: 'phoebus', text: 'It had exactly enough.' },
  ],
};

// Back in the fluffy bed. Played as a quiet scene, no control.
export const ending = [
  { who: 'action', text: 'The fluffy bed. He washes the top of her head, hard, for some time.' },
  { who: 'thought', text: 'She had shed on her. That is the only reason.' }, // Phoebus's thought
  { who: 'pip', text: 'You said if you\'re lost, sit down and make a noise, and someone will come.' },
  { who: 'phoebus', text: 'I did say that.' },
  { who: 'pip', text: 'It was me. I was the someone.' },
  { who: 'phoebus', text: '...Yes. You were.' },
  { who: 'action', text: 'He goes on washing her head long after it is clean.' },
];

export const endCard = {
  heading: 'End of Autumn',
  next: 'Next: Winter — First Snow',
};

// ---------------------------------------------------------------------------
// Play data for Autumn. Pip is the one doing the verbs, and it is her Register.
// Verbs: look, sit, knock, meow, kick, song, weave, bath.
// ---------------------------------------------------------------------------
export const register = {
  title: 'Things I Have Sat On, by Pip',
  subtitle: 'Copying how he does it. Autumn.',
  warmthLabels: ['Cold.', 'A bit cold.', 'All right.', 'Warm.', 'Very warm.', 'The warmest. Don\'t tell.'],
};

export const things = {
  leafPile: {
    name: 'The leaf pile',
    look: [[{ who: 'thought', text: 'Somebody has put all the leaves in one place. That can\'t be an accident.' }]],
    sit: { warmth: 2, note: 'Crunchy. I went in further than I meant to.', lines: [{ who: 'action', text: 'She sits on the leaf pile and goes straight down until only her ears are showing.' }] },
    kick: [[{ who: 'action', text: 'She jumps into the leaves and kicks them everywhere. Just the once. Even tonight. You have to.' }]],
  },
  catmintPatch: {
    name: 'The catmint',
    recall: {
      choice: 'catmint',
      beside: { look: [{ who: 'thought', text: 'I found a stalk. I left him his end.' }] },
      ahead: { look: [{ who: 'thought', text: 'I had two good sniffs. The cabbages are quite safe.' }] },
      pace: { look: [{ who: 'thought', text: 'It\'s gone all brown. I smelled it anyway. Nothing arrived.' }] },
    },
  },
  puddle: {
    name: 'The puddle',
    recall: {
      choice: 'waterbutt',
      ahead: { knock: [{ who: 'action', text: 'She pats the cat in the puddle on the nose. This time it\'s a draw. They nod to each other.' }] },
    },
    look: [[
      { who: 'thought', text: 'There\'s a cat in the water.' },
      { who: 'thought', text: 'She doesn\'t look worried. She looks busy.' },
    ]],
    knock: [[{ who: 'action', text: 'She pats the cat in the puddle on the nose. The cat pats back at exactly the same time. They nod to each other.' }]],
    sitRefused: [[{ who: 'thought', text: 'There\'s a cat in there already.' }]],
  },
  conker: {
    name: 'A conker',
    look: [[{ who: 'thought', text: 'It\'s small and round and shut tight. I think there\'s something good inside. I\'m keeping it.' }]],
    knock: [[{ who: 'action', text: 'She bats the conker. It goes a long way for something so small. She fetches it back, in case.' }]],
    sit: { warmth: 1, note: 'Sat on a conker. It\'s mine now. That\'s the law. I checked.', lines: [{ who: 'action', text: 'She sits on the conker, very carefully, the way he would. It is uncomfortable. She stays a full second.' }] },
  },
  cobweb: {
    name: 'The cobweb',
    look: [[{ who: 'thought', text: 'Somebody very small made this, and then it rained on it, and now it\'s the best thing in the garden.' }]],
    knock: [[{ who: 'thought', text: 'No. Somebody made that.' }]],
  },
  litWindow: {
    name: 'The lit window',
    look: [[{ who: 'thought', text: 'The Large Ones are in there in the yellow. They don\'t know. Nobody\'s told them yet.' }]],
    meow: [[{ who: 'action', text: 'She meows up at the window. It is too small to get through the glass.' }, { who: 'thought', text: 'Not that one. The other one. The Song.' }]],
  },
  doorstep: {
    name: 'The doorstep',
    look: [[{ who: 'thought', text: 'The doorstep used to be much further from the ground.' }]],
    sit: { warmth: 2, note: 'Where I started.', lines: [{ who: 'thought', text: 'Room for two. Still.' }] },
    recall: {
      choice: 'catflap',
      beside: { look: [{ who: 'thought', text: 'Right next to. That\'s where he stood. Just there.' }] },
      ahead: { look: [{ who: 'thought', text: 'I fell over here. I was winning at the time.' }] },
      pace: {
        look: [{ who: 'thought', text: 'Only the doorstep, he said. It was the whole world. It\'s quite a small step.' }],
        sit: [{ who: 'thought', text: 'The doorstep is good. I said that once.' }],
      },
    },
  },
  waterButt: {
    name: 'The water butt',
    look: [[{ who: 'thought', text: 'It\'s a long way from the doorstep, looking back.' }]],
    recall: {
      choice: 'catflap',
      ahead: { look: [{ who: 'thought', text: 'I won a race to this once. Or he let me. I never asked.' }] },
    },
  },
  sprinkler: {
    name: 'The sprinkler',
    look: [[{ who: 'thought', text: 'It\'s asleep for the winter. It looks smaller. He\'d say it was sulking.' }]],
    sit: { warmth: 0, note: 'Sat on his enemy for him, while he was away.', lines: [{ who: 'action', text: 'She sits on the sprinkler, looking in the other direction, exactly as she has seen it done.' }] },
  },
  moon: {
    name: 'The moon',
    look: [[{ who: 'thought', text: 'That\'s the other one. The night one. I wonder who brings that.' }]],
    song: [[{ who: 'action', text: 'She sings a little of the Song at the moon. The moon, like the sprinkler, does not negotiate.' }]],
  },
  misterMouse: {
    name: 'Mister Mouse',
    look: [[{ who: 'thought', text: 'I\'m bringing Mister Mouse. He\'s good at looking for people. He\'s had practice.' }]],
  },
  phoebus: null,
  pip: {
    name: 'Pip',
    self: [
      [{ who: 'action', text: 'Mew.' }],
      [{ who: 'action', text: 'Mew?' }],
      [{ who: 'action', text: 'Mrrow. (She is practising.)' }],
      [{ who: 'action', text: 'She sits down, washes one ear the way she was shown, and gets up again. Better.' }],
    ],
    tail: [[{ who: 'action', text: 'She looks at her own tail. She decides there isn\'t time. It is the most grown-up thing she has ever done.' }]],
  },
};

export const fallback = {
  look: [[{ who: 'thought', text: 'He\'d know what to say about that. I\'ll ask him. When I\'ve found him.' }]],
  sit: [[{ who: 'thought', text: 'Not now. I\'ll sit on it after.' }]],
  knock: [[{ who: 'action', text: 'She gives it one pat, for luck, and moves on.' }]],
  meow: [[{ who: 'action', text: 'She meows at it. It doesn\'t know where he is either.' }]],
  kick: [[{ who: 'thought', text: 'There isn\'t time for kicking. There\'s nearly always time for kicking. Not tonight.' }]],
  song: [[{ who: 'thought', text: 'I should save it. I don\'t know how many I\'ve got.' }]],
  weave: [[{ who: 'thought', text: 'There\'s no feet to get under. I need feet.' }]],
  bath: [[{ who: 'action', text: 'She washes one paw, quickly. The other one will have to wait.' }]],
};

export const moments = {
  busyCat: { title: 'She looks busy', how: 'Look at the puddle.', lines: [] },
  theConker: { title: 'Something good inside', how: 'Look at the conker. Pip then carries it for the rest of the chapter and it is beside the bed at the end. Winter refers to it.', lines: [], effect: 'pipKeepsConker' },
  leaves: { title: 'You have to', how: 'Kick the leaf pile.', lines: [] },
  pastTheScarecrow: { title: 'No feet', how: 'Look at the scarecrow.', lines: [] },
  everyPlace: {
    title: 'Everywhere he\'d be',
    how: 'Check all nine of his places before finding him.',
    lines: [{ who: 'thought', text: 'I know all his places. I didn\'t know I knew them all.' }],
  },
  owl: {
    title: 'Who',
    how: 'Unprompted, once, as Pip crosses the lawn in the dark.',
    lines: [
      { who: 'action', text: 'Something in the pear tree says: who.' },
      { who: 'pip', text: 'Pip.' },
      { who: 'action', text: 'A pause. Who.' },
      { who: 'pip', text: 'I just said.' },
    ],
  },
};

export const tallies = {
  register: 'Things sat on: {n} of {total}',
  moments: 'Moments found: {n} of {total}',
};
