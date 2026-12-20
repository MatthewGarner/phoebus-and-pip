// Summer: what the garden and the allotments say back. Same shapes as
// springPlay.js. Verbs available this chapter: look, sit, knock, meow, and
// once taught: kick, song, weave. A missing verb falls back to `fallback`.
import { things as springThings } from './springPlay.js';

export const register = {
  title: 'The Register of Things I Have Sat On',
  subtitle: 'Volume Two. Summer. Includes territories overseas (Over The Fence).',
};

export const things = {
  // ---------------- the garden, in summer ----------------
  // The bench stays out, the trowel has gone back in the shed.
  bench: { name: springThings.bench.name, sit: springThings.bench.sit },
  laundryBasket: {
    name: 'The laundry basket',
    look: [[{ who: 'thought', text: 'Clean washing, straight off the line, still warm. They leave it out for me. They pretend they don\'t.' }]],
    sit: {
      warmth: 5,
      note: 'Clean. Warm. Five out of five. Left some hair as a receipt.',
      lines: [
        { who: 'action', text: 'He gets in, turns round three times, and sinks until only his ears show.' },
        { who: 'human', text: 'Phoebus! That\'s CLEAN.' },
        { who: 'thought', text: 'Yes. That\'s why I chose it.' },
      ],
    },
    kick: [[{ who: 'action', text: 'He kicks a towel until it gives in. It takes a while. The towel is very brave.' }]],
  },

  sunLounger: {
    name: 'The sun lounger',
    look: [[{ who: 'thought', text: 'A bed, outdoors, on legs. They put a book on it to keep their place. The place is mine.' }]],
    sit: {
      warmth: 4,
      note: 'Sat on their book. They were reading it. Now they\'re reading me.',
      lines: [{ who: 'action', text: 'He sits exactly on the open book, covering both pages, and looks into the middle distance.' }],
    },
    knock: [[{ who: 'action', text: 'He pushes the sunglasses off the edge. Then the pen. Then, after some thought, the hat.' }]],
  },

  paddlingPool: {
    name: 'The paddling pool',
    look: [[{ who: 'thought', text: 'They have put the trough\'s big cousin on the lawn. On purpose. Nobody knows why.' }]],
    sit: {
      warmth: 1,
      note: 'Sat on the edge. The edge is not an edge. It is a lie made of air.',
      lines: [
        { who: 'action', text: 'He steps onto the inflatable rim. The rim folds. He is in the pool, up to the elbows.' },
        { who: 'pip', text: 'How many feet went in?' },
        { who: 'phoebus', text: 'We will not be discussing the feet.' },
      ],
    },
    knock: [[{ who: 'action', text: 'He pats the water. It wobbles all the way across and comes back. He is deeply suspicious of this.' }]],
    song: [[{ who: 'action', text: 'He sings at the paddling pool. A rubber duck drifts slowly round to face him.' }, { who: 'thought', text: 'Finally. An audience.' }]],
  },

  lawnmower: {
    name: 'The Roarer',
    look: [[{ who: 'thought', text: 'The Roarer. It is asleep. It eats the lawn on Saturdays and screams the whole time. We don\'t make eye contact.' }]],
    sit: {
      warmth: 3,
      note: 'Sat on the Roarer while it slept. Nobody will believe me.',
      lines: [{ who: 'action', text: 'He sits on the lawnmower, very lightly, ready to leave at any moment.' }, { who: 'pip', text: 'You\'re so brave.' }, { who: 'phoebus', text: 'Yes. Don\'t wake it.' }],
    },
    meow: [[{ who: 'thought', text: 'I\'m not meowing at that. It might answer.' }]],
  },

  hose: {
    name: 'The hose',
    look: [[{ who: 'thought', text: 'The hose. It has a soft spot.' }]],
    sit: {
      warmth: 2,
      note: 'Sat on it. The sprinkler stopped. I am beginning to suspect I\'m magic.',
      lines: [{ who: 'action', text: 'He sits on the hose without even looking. Across the lawn, the sprinkler gives up.' }],
    },
  },

  // ---------------- over the fence ----------------
  cabbage: {
    name: 'A cabbage',
    look: [[{ who: 'thought', text: 'A cabbage. There are forty of them. I have counted. Somebody wanted this.' }]],
    sit: {
      warmth: 2,
      note: 'Firm. Cool. Squeaks.',
      lines: [{ who: 'action', text: 'He sits on a cabbage. It squeaks. He shifts. It squeaks again. He looks down at it, appalled and interested.' }],
    },
    knock: [[{ who: 'action', text: 'He pushes the cabbage. The cabbage stays. It is the most stubborn thing he has ever met, and he lives with a kitten.' }]],
    kick: [[{ who: 'action', text: 'He takes the cabbage in both arms and kicks it for all he is worth. One leaf comes off. He holds it up like a trophy.' }]],
  },

  marrow: {
    name: 'The enormous marrow',
    look: [[{ who: 'thought', text: 'Somebody has been growing a sofa.' }]],
    sit: {
      warmth: 4,
      note: 'A sofa that grew. Sun-warmed. Slightly rolls. Four out of five.',
      lines: [{ who: 'action', text: 'He lies along the marrow with a leg hanging down each side, like a very small leopard on a very fat branch.' }],
    },
    knock: [[{ who: 'action', text: 'He leans on the marrow. It rolls over, slowly, onto a smaller marrow.' }, { who: 'thought', text: 'Nature is cruel.' }]],
  },

  greenhouse: {
    name: 'The greenhouse',
    look: [[{ who: 'thought', text: 'A house made of sun. Whoever built it understood me.' }]],
    sit: {
      warmth: 5,
      note: 'A house made entirely of warm. Sat in a seed tray. The seeds will be fine. Flatter, but fine.',
      lines: [
        { who: 'action', text: 'He goes in, finds the one seed tray in full sun, and lies down in it.' },
        { who: 'pip', text: 'It\'s so warm! Can we live here?' },
        { who: 'phoebus', text: 'I\'ve asked. They said it\'s for tomatoes. Tomatoes.' },
      ],
    },
    knock: [[{ who: 'action', text: 'He nudges one flowerpot off the shelf. It lands in another, which tips into a third. He watches the whole row go, one at a time, with enormous calm.' }]],
    song: [[{ who: 'action', text: 'He sings inside the greenhouse. The glass sings back. He stops. He is honestly a little moved.' }]],
  },

  compostHeap: {
    name: 'The compost heap',
    look: [[{ who: 'thought', text: 'Everything they don\'t want, in one pile, quietly cooking. Warm all the way down.' }]],
    sit: {
      warmth: 5,
      note: 'Warm from underneath. Even at night. Even in the cold, I expect. Smells like the inside of a week.',
      lines: [{ who: 'action', text: 'He settles on top of the heap. A faint steam rises around him. He closes his eyes like a small volcano god.' }],
    },
  },

  scarecrow: {
    name: 'The scarecrow',
    look: [[{ who: 'thought', text: 'He\'s been standing there all year, wearing one of Their old jumpers. I\'ve sat on that jumper. Legally, he\'s mine.' }]],
    sit: {
      warmth: 3,
      note: 'Sat on his hat. View of everything. The crows were furious.',
      lines: [{ who: 'action', text: 'He climbs the scarecrow and sits on its hat. The scarecrow now has a cat for a head. It is a great improvement.' }],
    },
    knock: [[{ who: 'action', text: 'He pats the scarecrow\'s glove. It swings. He pats it again. They shake hands for some time.' }]],
    meow: [[{ who: 'thought', text: 'Nothing. He\'s a professional.' }]],
    weave: [[{ who: 'action', text: 'He weaves in front of the scarecrow\'s feet. The scarecrow does not trip. The scarecrow has no feet.' }, { who: 'thought', text: 'Clever.' }]],
  },

  henRun: {
    name: 'The hens',
    look: [[{ who: 'thought', text: 'Hens. Birds that have given up.' }]],
    sit: {
      warmth: 4,
      note: 'Sat on their roof. Warm. Occupied underneath. They complained in a language I don\'t recognise.',
      lines: [{ who: 'action', text: 'He sits on the roof of the hen house. Below him, a great deal of clucking, like a committee.' }],
    },
    meow: [[{ who: 'action', text: 'He meows at the hens. They all stop, and look at him with one eye each. He looks away first.' }, { who: 'pip', text: 'Did you lose?' }, { who: 'phoebus', text: 'I got bored.' }]],
    song: [[{ who: 'action', text: 'He gives them the whole Dinner Song. One hen lays an egg, out of what seems to be respect.' }]],
  },

  beanPoles: {
    name: 'The bean rows',
    look: [[{ who: 'thought', text: 'They have built a tent out of sticks and then let plants climb all over it. No discipline.' }]],
    knock: [[{ who: 'action', text: 'He leans on one pole. The whole wigwam leans with him. He stops leaning. It stays leaning.' }, { who: 'thought', text: 'It was like that.' }]],
    sitRefused: [[{ who: 'thought', text: 'I went inside. It\'s a tent. I\'ll allow that it\'s a good tent.' }]],
  },

  rhubarb: {
    name: 'The rhubarb',
    look: [[{ who: 'thought', text: 'An umbrella that grows. I\'ve nothing against it.' }]],
    sit: {
      warmth: 2,
      note: 'Sat under it, not on it. Cool. Green light. For hot days and sulking.',
      lines: [{ who: 'action', text: 'He goes under the biggest leaf and sits. From outside, there is only a tail.' }],
    },
  },

  deckchair: {
    name: 'The deckchair',
    look: [[{ who: 'thought', text: 'A chair made of one piece of cloth and a bad idea.' }]],
    sit: {
      warmth: 4,
      note: 'Folds up if you turn round three times. I turned round two and a half.',
      lines: [{ who: 'action', text: 'He turns round once. Twice. Half of a third. The deckchair closes on him, gently, like a book.' }, { who: 'phoebus', text: 'I\'m fine. Leave me.' }],
    },
  },

  // The cardboard box by the house wall, in the daytime. The first Sit plays
  // the tender moment "We used to both fit" (tender.js); the lines below are
  // for every Sit after that, and the note is the Register entry either way.
  cardboardBox: {
    name: 'The box',
    look: [[
      { who: 'thought', text: 'The box. It came with something in it once. Nobody remembers what. The box was the present.' },
    ]],
    sit: {
      warmth: 5,
      note: 'The box. Fits one. Used to fit two. I have asked the box about this and it has nothing to say.',
      lines: [
        { who: 'action', text: 'He gets in the box and becomes exactly the shape of the box. Pip rests her chin on the edge and watches him be in it.' },
        { who: 'pip', text: 'Is it good in there?' },
        { who: 'phoebus', text: 'It\'s a box.' },
        { who: 'thought', text: 'It is so good in here.' },
      ],
    },
    knock: [[
      { who: 'action', text: 'He pats the flap. It flaps. He pats it again, to see if it has learned anything. It has not.' },
    ]],
    meow: [[
      { who: 'action', text: 'He meows into the box. The box makes it bigger and gives it back.' },
      { who: 'thought', text: 'Finally. An audience that listens.' },
    ]],
  },

  strawberryNet: {
    name: 'The strawberry net',
    look: [[{ who: 'thought', text: 'A net, to keep birds off the strawberries. It doesn\'t say anything about cats.' }]],
    knock: [[{ who: 'action', text: 'He hooks the net with one claw. Now he is attached to the net. He walks away with great dignity, bringing the net.' }]],
  },

  waterTank: {
    name: 'The water tank',
    look: [[{ who: 'thought', text: 'There\'s a cat in there who looks exactly like me. Handsome. A bit wobbly.' }]],
    meow: [[{ who: 'action', text: 'He meows at his reflection. It says exactly the same thing at exactly the same time.' }, { who: 'thought', text: 'He agrees with me. A cat of taste.' }]],
  },

  allotmentShed: {
    name: 'The other shed',
    look: [[
      { who: 'phoebus', text: 'See that shelf in the shed? It gets the last of the sun in autumn. I\'m saving it.' },
      { who: 'pip', text: 'Saving it for what?' },
      { who: 'phoebus', text: 'For when I need it.' },
    ]],
    sit: {
      warmth: 3,
      note: 'The step only. The shelf inside is being kept for later.',
      lines: [{ who: 'thought', text: 'Not yet. A good spot is like a good fish. You don\'t rush it.' }],
    },
    knock: [[{ who: 'action', text: 'He pushes the shed door with his head. It swings open. It swings shut again behind him, on its own.' }, { who: 'thought', text: 'That door wants watching.' }]],
  },

  catmintPatch: {
    name: 'The catmint',
    look: [[{ who: 'thought', text: 'There it is. Looking innocent.' }]],
    sit: {
      warmth: 3,
      note: 'I don\'t remember sitting on it. I remember before, and I remember after.',
      lines: [{ who: 'action', text: 'He lies down in the catmint. His eyes go black. What follows is not sitting.' }],
    },
    kick: [[{ who: 'action', text: 'Both back feet. Tremendous speed. He kicks the catmint, the soil, a passing idea, and his own ear.' }, { who: 'pip', text: 'You did your head again.' }, { who: 'phoebus', text: 'It was asking for it.' }]],
  },

  beehive: {
    name: 'The beehive',
    look: [[{ who: 'thought', text: 'A box full of very small, very busy people who all want the same thing. I respect it. From here.' }]],
    knock: [[{ who: 'thought', text: 'No.' }]],
    meow: [[{ who: 'thought', text: 'No.' }]],
    sitRefused: [[{ who: 'thought', text: 'No. And I\'ll thank you not to suggest it again.' }]],
  },

  misterMouse: {
    name: 'Mister Mouse',
    look: [[{ who: 'thought', text: 'Mister Mouse. One ear, one eye, no squeak left. In his prime.' }]],
    kick: [[
      { who: 'action', text: 'He takes Mister Mouse in both arms and gives him the full treatment. Mister Mouse has had this coming for years and seems at peace with it.' },
      { who: 'pip', text: 'Is he all right?' },
      { who: 'phoebus', text: 'He loves it. Your turn.' },
    ]],
    sit: {
      warmth: 2,
      note: 'Sat on Mister Mouse. He\'s used to it.',
      lines: [{ who: 'thought', text: 'He doesn\'t mind. We have an understanding. I sit, he is sat on.' }],
    },
  },

  pip: {
    name: 'Pip',
    sit: null,
    sitRefused: [
      [{ who: 'thought', text: 'She has got bigger. She is still not furniture.' }],
      [{ who: 'pip', text: 'Are you thinking about sitting on me?' }, { who: 'phoebus', text: 'I think about a great many things.' }],
    ],
    knock: [[{ who: 'action', text: 'He pats her head. She pats his. He pats hers. This becomes a fight, and then a wash, and then a nap, in that order.' }]],
    meow: [
      [{ who: 'action', text: 'He meows. She answers. Her voice has got a little lower. He decides not to notice.' }],
    ],
    kick: [[{ who: 'action', text: 'He grabs her and kicks, gently, with the claws in. She kicks back, with the claws slightly less in.' }, { who: 'phoebus', text: 'Claws.' }, { who: 'pip', text: 'Sorry.' }]],
    song: [[{ who: 'action', text: 'They sing at each other until a window opens somewhere.' }]],
  },

  phoebus: {
    name: 'Phoebus',
    self: [
      [{ who: 'action', text: 'Mrrp.' }],
      [{ who: 'action', text: 'Mrrow?' }],
      [{ who: 'action', text: 'Mrrraow. (It is very hot and he would like that looked into.)' }],
      [{ who: 'action', text: 'He reaches the shade. All four legs go off duty at once.' }],
      [{ who: 'action', text: 'He washes one leg, very thoroughly, to show that the flop was a decision.' }],
    ],
    tail: [[{ who: 'action', text: 'He goes for the tail. Pip goes for the tail. For a moment he has two enemies. It is the best moment of his week.' }]],
  },
};

export const fallback = {
  sit: [[{ who: 'thought', text: 'Not sittable. I checked with my eyes.' }]],
  knock: [[{ who: 'action', text: 'He pushes it. It doesn\'t fall off anything. He loses interest immediately.' }]],
  meow: [[{ who: 'thought', text: 'I told it. It knows now.' }]],
  kick: [[{ who: 'action', text: 'He lies down beside it and kicks it with both back feet. It had it coming.' }]],
  song: [[{ who: 'action', text: 'He sings the Dinner Song at it. It does not produce dinner.' }, { who: 'thought', text: 'Worth a try. It\'s always worth a try.' }]],
  weave: [[{ who: 'thought', text: 'It has no feet to get under. A waste of the Fourth Art.' }]],
};

export const registerRemarks = [
  { atLeast: 0, text: 'A new season. A new page. The same bottom.' },
  { atLeast: 5, text: 'The empire now extends Over The Fence.' },
  { atLeast: 10, text: 'I have sat on a sofa, a house, a volcano and a man made of straw. A full summer.' },
  { atLeast: 15, text: 'Everything. Again. There is still the kitten. She\'s bigger. It\'s getting harder to say she isn\'t furniture.' },
];

export const moments = {
  firstKick: {
    title: 'Caught, not taught',
    how: 'After the catmint lesson, use Kick on Mister Mouse (if Pip has him) or on a catmint stalk while Pip is watching.',
    lines: [
      { who: 'action', text: 'Pip grabs it, rolls over, and kicks. Her back feet are a blur. She kicks herself in the chin and looks astonished.' },
      { who: 'phoebus', text: 'There it is.' },
      { who: 'pip', text: 'I kicked my own head!' },
      { who: 'phoebus', text: 'I know. I\'m very proud. Don\'t make a thing of it.' },
    ],
  },

  tangled: {
    title: 'Attached',
    how: 'Knock the strawberry net, then walk away.',
    lines: [
      { who: 'action', text: 'The net follows him across the allotment. It collects a seed tray, a cane and, eventually, Pip.' },
      { who: 'pip', text: 'I think I\'m attached.' },
      { who: 'phoebus', text: 'We\'re all attached. Keep walking. It\'ll give up before we do.' },
    ],
  },

  egg: {
    title: 'Respect',
    how: 'Use Song on the hens.',
    lines: [],
  },

  volcano: {
    title: 'Remember this place',
    how: 'Sit on the compost heap.',
    lines: [
      { who: 'pip', text: 'Can you feel it through your fur?' },
      { who: 'phoebus', text: 'All the way through to my middle.' },
      { who: 'pip', text: 'Is that a long way?' },
      { who: 'phoebus', text: 'That will do, Pip.' },
    ],
  },

  dominoes: {
    title: 'One at a time',
    how: 'Knock the flowerpots in the greenhouse.',
    lines: [],
  },

  pool: {
    title: 'The feet',
    how: 'Sit on the paddling pool.',
    lines: [],
  },

  bee: {
    title: 'A visitor',
    how: 'Unprompted, when the cats pause near the bean rows.',
    lines: [
      { who: 'action', text: 'A bumblebee lands on Phoebus\'s nose. He goes completely still. His eyes cross. Everybody waits.' },
      { who: 'action', text: 'The bee leaves. He breathes out.' },
      { who: 'phoebus', text: 'We had a talk.' },
    ],
  },

  shadow: {
    title: 'Bigger',
    how: 'Unprompted, late in the chapter, when the cats walk back toward the house with the sun behind them.',
    lines: [
      { who: 'action', text: 'Their shadows go ahead of them up the lawn. Pip stops and looks at hers.' },
      { who: 'pip', text: 'Mine\'s nearly as long as yours.' },
      { who: 'phoebus', text: 'It\'s the time of day.' },
      { who: 'thought', text: 'It is not the time of day.' },
    ],
  },

  lollyStick: {
    title: 'Treasure',
    how: 'Look at the small pale thing under the sun lounger.',
    lines: [
      { who: 'action', text: 'A lolly stick. Pip carries it for the rest of the afternoon as if it were the crown jewels.' },
      { who: 'pip', text: 'It\'s mine. I\'ve sat on it.' },
      { who: 'thought', text: 'Oh no. She\'s been listening.' },
    ],
  },
};

export const chatter = [
  [{ who: 'pip', text: 'Why don\'t the hens fly away?' }, { who: 'phoebus', text: 'They\'ve got a house, and somebody brings them dinner. Would you?' }, { who: 'pip', text: '...No.' }, { who: 'phoebus', text: 'Well, then.' }],
  [{ who: 'pip', text: 'Is the scarecrow lonely?' }, { who: 'phoebus', text: 'He\'s got crows.' }, { who: 'pip', text: 'They don\'t like him.' }, { who: 'phoebus', text: 'He doesn\'t know that.' }],
  [{ who: 'pip', text: 'Do you remember being little?' }, { who: 'phoebus', text: 'I was never little. I was compact.' }],
  [{ who: 'pip', text: 'Why do you wash so much?' }, { who: 'phoebus', text: 'I\'m not washing. I\'m maintaining.' }],
  [{ who: 'pip', text: 'Was I really that small? In spring?' }, { who: 'phoebus', text: 'Smaller.' }, { who: 'pip', text: 'How did I reach anything?' }, { who: 'phoebus', text: 'You didn\'t. You asked.' }],
  [{ who: 'pip', text: 'Can I come on patrol?' }, { who: 'phoebus', text: 'Patrol is at four.' }, { who: 'pip', text: 'It\'s four now.' }, { who: 'phoebus', text: '...So it is.' }],
  [{ who: 'pip', text: 'What if I\'m not good at being a cat?' }, { who: 'phoebus', text: 'You have four legs and you\'re asleep most of the day. You\'re a natural.' }],
  [{ who: 'pip', text: 'Do the Large Ones know you love them?' }, { who: 'phoebus', text: 'I\'ve never said anything of the kind.' }, { who: 'pip', text: 'You sit on them.' }, { who: 'phoebus', text: 'That\'s a legal matter.' }],
  [{ who: 'pip', text: 'What\'s the best place in the whole world?' }, { who: 'phoebus', text: 'It moves. Ten o\'clock, the flagstone. Two o\'clock, the bench. You have to keep up.' }, { who: 'pip', text: 'Where is it right now?' }, { who: 'phoebus', text: '...I\'d have to check.' }],
  [{ who: 'pip', text: 'Are we friends?' }, { who: 'phoebus', text: 'I don\'t know what you mean.' }, { who: 'pip', text: 'It means...' }, { who: 'phoebus', text: 'I know what it means.' }, { who: 'phoebus', text: 'Don\'t tell the robin.' }],
];

export const tallies = {
  register: 'Things sat on: {n} of {total}',
  moments: 'Moments found: {n} of {total}',
};
