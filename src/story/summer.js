// Chapter 2 — Summer: The Allotments.
//
// Story data only, same shapes as spring.js. Lines are { who, text } with
// who: 'phoebus' | 'pip' | 'human' | 'thought' | 'action'.
// A conversation is { intro, options: [{ style, text, outcome }], after? }.
// `after` plays for every player once the chosen outcome has finished.
//
// Setting: high summer. The back garden again, in full leaf, and through the
// far fence the allotments: vegetable plots, bean rows, a herb bed, a small
// greenhouse, a compost heap, a hen run, a scarecrow. Pip is visibly bigger.
// The player learns three new verbs here: Kick, Song and Weave.

export const chapter = {
  id: 'summer',
  season: 'Summer',
  title: 'The Allotments',
};

export const opening = [
  { who: 'thought', text: 'Summer. The sun arrives early now and stays late. I have had to speak to it about boundaries.' },
  { who: 'thought', text: 'The kitten has doubled in size and tripled in opinions.' },
  { who: 'thought', text: 'Today we are going Over The Fence. I have told her it is dangerous.' },
  { who: 'thought', text: 'It is mostly cabbages.' },
];

export const hints = {
  fence: 'Take Pip through the hole in the far fence',
  catmint: 'Something in the herb bed smells important',
  song: 'A fork on a tin. Find somewhere to teach her',
  roam: 'Have a look round. Try the new Art on something.',
  weave: 'Get under their feet. Steer the legs to the bowls.',
  tree: 'Pip has gone up the pear tree',
  lap: 'Evening. Go and see who is on the doorstep',
  box: 'Pip is looking at the box',
};

export const conversations = {
  // At the knothole, before going through.
  fence: {
    intro: [
      { who: 'pip', text: 'It\'s big through there. I can see all of it and it keeps going.' },
      { who: 'phoebus', text: 'It does that.' },
      { who: 'pip', text: 'How much bigger am I now?' },
      { who: 'phoebus', text: 'Some.' },
    ],
    options: [
      { style: 'ahead', text: 'Last one through is a cabbage.', outcome: [
        { who: 'action', text: 'Pip is through the fence before he has finished saying it.' },
        { who: 'pip', text: 'You\'re the cabbage!' },
        { who: 'thought', text: 'I let her win. I want that recorded.' },
      ] },
      { style: 'beside', text: 'Same as the cat flap. I go, you go, nobody gets left.', outcome: [
        { who: 'action', text: 'They go through together. It is a tight fit for two. He does not say whose fault that is.' },
      ] },
      { style: 'pace', text: 'Have a good look first. It\'ll still be there.', outcome: [
        { who: 'action', text: 'Pip looks through the hole for some time. Then she puts one paw through, as if testing water.' },
        { who: 'pip', text: 'It\'s the same ground as our ground.' },
        { who: 'phoebus', text: 'It usually is.' },
      ] },
    ],
  },

  // The Second Art. In the allotment herb bed. Unlocks the Kick verb.
  catmint: {
    intro: [
      { who: 'action', text: 'Phoebus stops dead in front of a grey-green plant.' },
      { who: 'pip', text: 'What is it? Is it dangerous?' },
      { who: 'phoebus', text: 'It is catmint. It is the opposite of dangerous. I am going to smell it in a calm and adult manner.' },
      { who: 'action', text: 'He smells it. A pause. He seizes a fallen stalk, rolls onto his back, and kicks it with both back feet at tremendous speed.' },
      { who: 'action', text: 'He kicks the stalk. He kicks the air. He kicks his own head.' },
      { who: 'pip', text: 'Are you all right?' },
      { who: 'phoebus', text: 'I have never been better. Tell no one.' },
      { who: 'pip', text: 'Can I?' },
    ],
    options: [
      { style: 'pace', text: 'Smell it first. Kick when the kicking arrives.', outcome: [
        { who: 'action', text: 'Pip smells it. Nothing. She smells it again. Her eyes go very round.' },
        { who: 'pip', text: 'IT ARRIVED.' },
      ] },
      { style: 'beside', text: 'Hold that end. I\'ll hold this one.', outcome: [
        { who: 'action', text: 'They hold one stalk between them and kick it from both ends. It doesn\'t stand a chance.' },
        { who: 'thought', text: 'I have never shared a stalk before. It kicks better.' },
      ] },
      { style: 'ahead', text: 'Bet you can\'t kick it further than I can.', outcome: [
        { who: 'action', text: 'Pip kicks the stalk clean over the cabbages. Then she kicks a cabbage.' },
        { who: 'pip', text: 'How far was that?' },
        { who: 'phoebus', text: 'Too far. It\'s gone. That was my stalk.' },
      ] },
    ],
    after: [
      { who: 'thought', text: 'The Second Art is the Kick. It cannot be taught. It can only be caught.' },
    ],
  },

  // The Third Art. Triggered by a distant fork-on-tin sound. Unlocks Song.
  song: {
    intro: [
      { who: 'action', text: 'Up at the house, a long way off: a fork, tapped on a tin.' },
      { who: 'phoebus', text: 'Ah. Now. This is important. When you are hungry, how do they know?' },
      { who: 'pip', text: 'I wait?' },
      { who: 'phoebus', text: 'You wait. No. You tell them. Listen carefully. I will do it once.' },
      { who: 'action', text: 'He produces the most desperate, pleading, ridiculous sound a cat has ever made. It has three syllables and a wobble in the middle. Birds leave.' },
      { who: 'pip', text: 'Are you dying?' },
      { who: 'phoebus', text: 'I am informing. It is not begging. It is information, delivered with feeling. That is the Third Art: the Dinner Song. You try.' },
      { who: 'action', text: 'Pip opens her mouth. A very small squeak comes out.' },
    ],
    options: [
      { style: 'beside', text: 'Again. I\'ll sing it with you.', outcome: [
        { who: 'action', text: 'They sing it together. Hers is a squeak inside his howl, like a pea in a whistle.' },
        { who: 'phoebus', text: 'Better.' },
      ] },
      { style: 'ahead', text: 'Louder. Aim for three gardens away.', outcome: [
        { who: 'action', text: 'Pip takes the biggest breath of her life. What comes out is not loud, but it is extremely long.' },
        { who: 'phoebus', text: '...Are you finished?' },
        { who: 'pip', text: 'I think so.' },
      ] },
      { style: 'pace', text: 'That one was yours. It\'ll grow.', outcome: [
        { who: 'pip', text: 'It was small.' },
        { who: 'phoebus', text: 'So were you. Look how that\'s going.' },
      ] },
    ],
    after: [
      { who: 'pip', text: 'What if they still don\'t come?' },
      { who: 'phoebus', text: 'Then the Fourth Art. You walk in front of their feet. Slowly. Back and forth. They call it tripping them up. It is steering.' },
      { who: 'pip', text: 'Why don\'t they just know where the kitchen is?' },
      { who: 'phoebus', text: 'They are very large and not very bright. They can\'t hunt. They wash with water. Without us they would simply stand in the hall.' },
      { who: 'pip', text: 'Does the steering work?' },
      { who: 'phoebus', text: 'I have never once missed a meal. I have, on occasion, had two.' },
    ],
  },

  // After the tree, on the back doorstep in the evening.
  lap: {
    intro: [
      { who: 'action', text: 'Evening. The human is sitting on the back step with a mug. Pip gets there first, and is lifted up.' },
      { who: 'thought', text: 'That is the lap. There is one lap. I have counted.' },
      { who: 'pip', text: 'It\'s warm up here! Phoebus! There\'s room. Is there room?' },
    ],
    options: [
      { style: 'ahead', text: 'I can fit. Breathe in.', outcome: [
        { who: 'action', text: 'He jumps up. There isn\'t room. He sits on Pip, a bit, and on the lap, a bit.' },
        { who: 'human', text: 'Oof. Both of you? Really?' },
      ] },
      { style: 'pace', text: 'Stay. I\'ll take the step. The step is warm too.', outcome: [
        { who: 'action', text: 'He sits on the step, against an ankle. It is not the lap. It is next to the lap.' },
        { who: 'thought', text: 'It is a perfectly good step.' },
      ] },
      { style: 'beside', text: 'Move over, then.', outcome: [
        { who: 'action', text: 'Pip moves over a whole centimetre. He gets up beside her. They overlap.' },
      ] },
    ],
    after: [
      { who: 'action', text: 'A hand comes down and scratches the top of his head, just behind the ear.' },
      { who: 'thought', text: '...There appear to be two hands. I had not counted the hands.' },
    ],
  },

  // Later. The lap has gone in. The cardboard box is by the back door with the
  // recycling; Phoebus is sitting in it. Pip has gone quiet.
  box: {
    intro: [
      { who: 'pip', text: 'Phoebus. When the box goes back, do I go in it?' },
      { who: 'phoebus', text: 'Back where?' },
      { who: 'pip', text: 'Where I was before. I came in the box. So when it goes back...' },
      { who: 'thought', text: 'All this time I thought she was looking at the box because it\'s an excellent box.' },
      { who: 'phoebus', text: 'You\'re staying, Pip.' },
      { who: 'action', text: 'He looks down at the box.' },
      { who: 'phoebus', text: 'So\'s this. I\'ve sat in it.' },
      { who: 'pip', text: 'So?' },
      { who: 'phoebus', text: 'The Law of Sitting. Anything I\'ve sat on is mine. And what\'s mine stays. The bed. The lap. This box. That jumper.' },
      { who: 'pip', text: 'That\'s not a real law.' },
      { who: 'phoebus', text: 'It has never once been broken.' },
    ],
    options: [
      { style: 'beside', text: 'Come here. I\'ll show you how it works.', outcome: [
        { who: 'action', text: 'He gets out of the box, walks over, and sits down against her.' },
        { who: 'phoebus', text: 'There. Now it\'s the law.' },
      ] },
      { style: 'ahead', text: 'Bet I can sit on you before you can sit on me.', outcome: [
        { who: 'action', text: 'A short, undignified scuffle. It is declared a draw. Both parties have been sat on.' },
        { who: 'pip', text: 'So I\'m yours AND you\'re mine?' },
        { who: 'phoebus', text: 'I didn\'t say that. I was sat on under protest.' },
      ] },
      { style: 'pace', text: 'You don\'t have to believe it tonight. It\'ll still be true tomorrow.', outcome: [
        { who: 'pip', text: '...And the day after?' },
        { who: 'phoebus', text: 'I\'ll check. I check every day.' },
      ] },
    ],
    afterScuffle: [
      { who: 'pip', text: 'Does your tail count?' },
      { who: 'phoebus', text: 'It\'s attached.' },
      { who: 'action', text: 'She sits on his tail. He allows it.' },
    ],
    after: [
      { who: 'pip', text: '...What if somebody sits on you?' },
      { who: 'phoebus', text: 'Nobody has ever tried.' },
      { who: 'action', text: 'She sits on his tail. He allows it.' },
    ],
  },
};

// From the herb bed, before the cats are free to explore the allotments.
export const warmHeap = [
  { who: 'pip', text: 'Phoebus. Is that pile of leaves breathing?' },
  { who: 'phoebus', text: 'That\'s the compost heap. It makes its own heat. From the inside.' },
  { who: 'pip', text: 'Even at night?' },
  { who: 'phoebus', text: 'Even at night. Remember this place.' },
];

// The Weave, played up the garden to the back door after `song`. The player
// walks back and forth in front of the human's feet to steer them to the bowl.
// These lines are barks from the human during the mini-game, and the pay-off.
export const weave = {
  start: [
    { who: 'action', text: 'The back door opens. Two legs come out, holding a tin.' },
    { who: 'phoebus', text: 'Watch closely. This takes years.' },
  ],
  barks: [
    { who: 'human', text: 'Phoebus! I nearly... every single day.' },
    { who: 'human', text: 'I\'m going. I\'m going!' },
    { who: 'human', text: 'One of these days I\'ll go flying, and then who\'ll open the tins?' },
    { who: 'human', text: 'Oh, not you as well.' }, // when Pip joins in
  ],
  arrive: [
    { who: 'human', text: 'There. Happy?' },
    { who: 'thought', text: 'I am never happy. I am fed. It\'s different.' },
    { who: 'action', text: 'A second, smaller bowl is put down next to his.' },
    { who: 'pip', text: 'Is this one mine?' },
    { who: 'phoebus', text: 'Is it in front of you?' },
    { who: 'pip', text: 'Yes.' },
    { who: 'phoebus', text: 'Then it\'s yours until somebody bigger comes along.' },
    { who: 'action', text: 'He finishes his. He looks at hers. He looks at it for a long time. He stays where he is.' },
    { who: 'thought', text: 'This once.' },
  ],
};

// The pear tree. A magpie takes something shiny and goes up; Pip follows.
export const tree = {
  intro: [
    { who: 'action', text: 'A magpie drops onto the path, takes something shiny, and goes up into the pear tree. Pip goes after it before anyone can say anything.' },
    { who: 'action', text: 'The magpie leaves. Pip does not.' },
    { who: 'pip', text: 'Phoebus. I\'m up.' },
    { who: 'phoebus', text: 'I can see that.' },
    { who: 'pip', text: 'I was the right size for up. I\'m the wrong size for down.' },
  ],
  options: [
    { style: 'beside', text: 'I\'m coming up. We\'ll do it a branch at a time, together.' },
    { style: 'ahead', text: 'You got up there in four jumps. I say you can do down in three.' },
    { style: 'pace', text: 'Just the next branch. Don\'t look at the others. Just that one.' },
  ],
  // Three branches. For each, the lines for the chosen style. The player taps
  // the next branch (a hotspot) to bring her down to it.
  branches: {
    beside: [
      [{ who: 'action', text: 'He climbs. It is less elegant than he would like.' }, { who: 'pip', text: 'Which foot do I use?' }, { who: 'phoebus', text: 'The one I\'m using. Watch. ...Don\'t watch that.' }],
      [{ who: 'phoebus', text: 'There has been a development. We are now both up.' }, { who: 'pip', text: 'Are you stuck?' }, { who: 'phoebus', text: 'I am accompanying you. From here. Indefinitely.' }],
      [{ who: 'pip', text: 'I\'ll go first and you copy me.' }, { who: 'phoebus', text: 'That is not how this works.' }, { who: 'action', text: 'That is how it works.' }],
    ],
    ahead: [
      [{ who: 'pip', text: 'One!' }, { who: 'phoebus', text: 'That was a fall.' }, { who: 'pip', text: 'It was a FAST one.' }],
      [{ who: 'pip', text: 'Two!' }, { who: 'phoebus', text: 'Stop counting. You\'re making the tree nervous.' }],
      [{ who: 'pip', text: 'Is it three now?' }, { who: 'phoebus', text: 'It\'s three when you\'re on the ground.' }],
    ],
    pace: [
      [{ who: 'phoebus', text: 'Just that one. The mossy one.' }, { who: 'pip', text: 'It\'s far.' }, { who: 'phoebus', text: 'It\'s as far as it is. Take your time. I\'ve nowhere to be.' }, { who: 'thought', text: 'I have several places to be.' }],
      [{ who: 'pip', text: 'I did one.' }, { who: 'phoebus', text: 'You did. Have a sit. Branches are for sitting on as well.' }],
      [{ who: 'pip', text: 'The next one wobbles.' }, { who: 'phoebus', text: 'Then it\'ll wobble, and you\'ll still be on it.' }],
    ],
  },
  // The last branch, the same for everyone.
  last: [
    { who: 'pip', text: 'Don\'t help with this one.' },
    { who: 'action', text: 'She does it on her own, and lands badly, and is delighted.' },
    { who: 'pip', text: 'I was the right size for down!' },
    { who: 'thought', text: 'She didn\'t look back to see if I was there. I was.' },
  ],
};

export const ending = [
  { who: 'action', text: 'The last of the sun, on the back step. One cat in a box. One cat on a tail.' },
  { who: 'thought', text: 'The sun stays late in summer. I allow it.' },
];

export const endCard = {
  heading: 'End of Summer',
  next: 'Next: Autumn — The Shed',
};
