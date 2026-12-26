// Chapter 1 — Spring: The Doorstep.
//
// Story data only. Engine code reads this; it never contains dialogue itself.
//
// A line is { who, text }:
//   who: 'phoebus' | 'pip'   spoken aloud
//        'thought'           Phoebus's private narration
//        'action'            a stage direction, shown as narration
//
// A conversation is { intro: [line], options: [{ style, text, outcome: [line] }] }.
// Every conversation has exactly one three-way choice. `style` is one of
// 'beside' | 'ahead' | 'pace' and is never shown to the player. Options are
// shown in the order written here (the order is deliberately varied).

export const chapter = {
  id: 'spring',
  season: 'Spring',
  title: 'The Doorstep',
};

export const opening = [
  { who: 'thought', text: 'Every morning at ten o\'clock I bring the sun to the warm flagstone by the shed. I do this by arriving.' },
  { who: 'thought', text: 'I have never been late, and it has never failed to come. These facts are connected.' },
  { who: 'thought', text: 'It is important work and I do it alone.' },
  { who: 'action', visual: true, text: 'He notices his own tail. He attacks it. He loses.' },
  { who: 'thought', text: 'This morning there is a complication. The complication is called Pip.' },
  { who: 'thought', text: 'She arrived yesterday in a cardboard box. I have sat in the box, so the box is now mine. Nobody has explained what happens to the contents.' },
];

export const lost = [
  { who: 'pip', text: 'What do I do if I get lost?' },
  { who: 'phoebus', text: 'Sit down and make a noise. Someone will come.' },
  { who: 'pip', text: 'Will you come?' },
  { who: 'phoebus', text: '...I said someone.' },
];

export const conversations = {
  catflap: {
    intro: [
      { who: 'pip', text: 'Phoebus? Is that outside?' },
      { who: 'phoebus', text: 'That is the garden. It\'s where the sunbeam is.' },
      { who: 'pip', text: 'What if it\'s too big out there? What if I\'m not the right size for it?' },
    ],
    options: [
      {
        style: 'beside',
        text: 'It is big. I\'ll be right next to you.',
        outcome: [
          { who: 'action', visual: true, text: 'Pip squeezes out of the cat flap and presses herself against his side.' },
          { who: 'pip', text: 'Right next to. You said.' },
          { who: 'phoebus', text: 'I said.' },
        ],
      },
      {
        style: 'ahead',
        text: 'Race you to the water butt.',
        outcome: [
          { who: 'pip', text: 'What\'s a water butt?' },
          { who: 'phoebus', text: 'I\'ll tell you when you beat me.' },
          { who: 'action', visual: true, text: 'Pip shoots out of the cat flap, overshoots the doorstep, and falls over.' },
          { who: 'pip', text: 'I\'m winning!' },
        ],
      },
      {
        style: 'pace',
        text: 'Then today we only do the doorstep.',
        outcome: [
          { who: 'action', visual: true, text: 'Pip puts one paw on the step. Then another. She sits.' },
          { who: 'pip', text: 'The doorstep is good.' },
          { who: 'thought', text: 'We sit. A minute passes. My sunbeam is not getting any closer.' },
          { who: 'pip', text: '...Maybe one more step than the doorstep.' },
        ],
      },
    ],
  },

  waterbutt: {
    intro: [
      { who: 'pip', text: 'There\'s a kitten in the water. She looks worried.' },
      { who: 'phoebus', text: 'That\'s you.' },
      { who: 'pip', text: 'Oh.' },
      { who: 'pip', text: 'Is she always going to look like that?' },
    ],
    options: [
      {
        style: 'pace',
        text: 'Look again when you\'re ready. She\'ll wait.',
        outcome: [
          { who: 'action', visual: true, text: 'Pip looks away. Then, carefully, back.' },
          { who: 'pip', text: 'She blinked when I blinked.' },
          { who: 'phoebus', text: 'She does that.' },
        ],
      },
      {
        style: 'beside',
        text: 'Watch. Now there are two of us in there.',
        outcome: [
          { who: 'action', visual: true, text: 'Phoebus leans over the edge. A second, larger face appears beside hers.' },
          { who: 'pip', text: 'You look worried too.' },
          { who: 'phoebus', text: 'That\'s just my face.' },
        ],
      },
      {
        style: 'ahead',
        text: 'Pat her on the nose and see what she does.',
        outcome: [
          { who: 'action', visual: true, text: 'Pip pats. The kitten explodes into ripples. Pip leaps back, delighted.' },
          { who: 'pip', text: 'I beat her!' },
          { who: 'phoebus', text: 'A famous victory.' },
        ],
      },
    ],
  },

  // The chosen style here also picks the route across the lawn:
  //   ahead  -> 'dash'      run through when the sprinkler turns away
  //   beside -> 'together'  walk across with Pip on Phoebus's dry side
  //   pace   -> 'around'    the long way, past the daffodils
  sprinkler: {
    intro: [
      { who: 'action', text: 'Something in the middle of the lawn goes tck-tck-tck-tck. Then it rains sideways.' },
      { who: 'pip', text: 'THE GRASS IS SPITTING.' },
      { who: 'phoebus', text: 'It\'s the sprinkler. It does that. It\'s undignified, but it isn\'t dangerous.' },
      { who: 'pip', text: 'It got my tail! How do we get past?' },
    ],
    options: [
      {
        style: 'ahead',
        text: 'We run when it turns its back. Ready? Go!',
        outcome: [
          { who: 'pip', text: 'Go go go go go!' },
        ],
      },
      {
        style: 'beside',
        text: 'Stay on my dry side. We\'ll walk it together.',
        outcome: [
          { who: 'pip', text: 'Dry side. Dry side. Which side is dry?' },
          { who: 'phoebus', text: 'Whichever one I\'m on.' },
        ],
      },
      {
        style: 'pace',
        text: 'We go the long way, round by the daffodils.',
        outcome: [
          { who: 'pip', text: 'I like the long way. It has flowers.' },
        ],
      },
    ],
  },

  // The First Art. Plays on the far side of the lawn, straight after
  // `sprinklerAfter`, before the walk to the sunbeam.
  bath: {
    intro: [
      { who: 'phoebus', text: 'Stop. We do not arrive at a sunbeam looking like this.' },
      { who: 'pip', text: 'Like what?' },
      { who: 'phoebus', text: 'Like something that happened outdoors. Sit. This is the First Art. It is called the Bath.' },
      { who: 'pip', text: 'There isn\'t any water.' },
      { who: 'phoebus', text: 'You are the water. Watch.' },
      { who: 'action', visual: true, text: 'He licks one paw with great ceremony and draws it over one ear.' },
      { who: 'pip', text: 'That\'s just licking.' },
      { who: 'phoebus', text: 'It is licking the way the sea is just wet.' },
    ],
    options: [
      {
        style: 'ahead',
        text: 'First one with a clean ear wins.',
        outcome: [
          { who: 'action', visual: true, text: 'Pip washes one ear so fast that she falls over.' },
          { who: 'pip', text: 'Clean! Is it clean? I can\'t see it.' },
          { who: 'phoebus', text: 'It\'s the cleanest ear in the garden. Do the other one before it finds out.' },
        ],
      },
      {
        style: 'beside',
        text: 'You do that side. I\'ll get the bit you can\'t reach.',
        outcome: [
          { who: 'action', visual: true, text: 'He leans over and washes the top of her head. Pip goes very still.' },
          { who: 'thought', text: 'I had not planned to do that.' },
          { who: 'pip', text: '...Is that part of the lesson?' },
          { who: 'phoebus', text: 'It\'s an advanced part.' },
        ],
      },
      {
        style: 'pace',
        text: 'One paw. That\'s the whole lesson for today.',
        outcome: [
          { who: 'action', visual: true, text: 'Pip washes one paw. She holds it up and looks at it for some time.' },
          { who: 'pip', text: 'It\'s so clean. Was it always this colour?' },
          { who: 'phoebus', text: 'That\'s the Bath. It shows you what you\'ve got.' },
        ],
      },
    ],
  },

  sunbeam: {
    intro: [
      { who: 'action', text: 'The warm flagstone by the shed. Ten o\'clock. The sunbeam, right on time.' },
      { who: 'pip', text: 'It\'s here! It came!' },
      { who: 'phoebus', text: 'Of course it came. I\'m here.' },
      { who: 'pip', text: 'You make the sun come?' },
      { who: 'phoebus', text: 'I don\'t like to make a fuss about it.' },
      { who: 'pip', text: 'Thank you for coming, sun.' },
      { who: 'phoebus', text: 'Don\'t thank it. It\'ll get ideas.' },
      { who: 'pip', text: 'It\'s only big enough for one.' },
    ],
    options: [
      {
        style: 'pace',
        text: 'You have it. I\'ll take the edge.',
        outcome: [
          { who: 'action', text: 'Pip considers the whole sunbeam. Then she shuffles over until there is exactly a Phoebus-sized space.' },
          { who: 'pip', text: 'It\'s better with the edge filled in.' },
        ],
      },
      {
        style: 'ahead',
        text: 'First one asleep wins.',
        outcome: [
          { who: 'pip', text: 'I\'m going to win. I\'m so good at—' },
          { who: 'action', text: 'The rest of the sentence comes out as a yawn.' },
        ],
      },
      {
        style: 'beside',
        text: 'Then we\'ll have to sit very close.',
        outcome: [
          { who: 'action', visual: true, text: 'They sit very close.' },
        ],
      },
    ],
  },
};

// Shown once both cats are across the lawn, keyed by the route taken.
export const sprinklerAfter = {
  dash: [
    { who: 'action', text: 'They arrive on the far side. One of them is slightly wet and extremely pleased.' },
    { who: 'pip', text: 'Again?' },
    { who: 'phoebus', text: 'No.' },
  ],
  together: [
    { who: 'action', text: 'They arrive on the far side, dry on the inside edges.' },
    { who: 'pip', text: 'You got wet for me.' },
    { who: 'phoebus', text: 'I got wet near you. It\'s different.' },
  ],
  around: [
    { who: 'action', text: 'The long way takes a while. Pip stops to smell every daffodil.' },
    { who: 'pip', text: 'They all smell the same!' },
    { who: 'pip', text: 'I\'m going to check the last one anyway.' },
  ],
};

// If the player stops the sprinkler by sitting on the hose (the cat's way),
// this plays instead of the route's own lines once both cats are across.
sprinklerAfter.hose = [
  { who: 'action', text: 'They walk across the lawn in complete safety. The sprinkler watches them go.' },
  { who: 'pip', text: 'You\'re magic.' },
  { who: 'phoebus', text: 'I don\'t like to make a fuss about it.' },
];

// Plays after the sunbeam conversation, for every player.
export const ending = [
  { who: 'action', visual: true, text: 'Pip tucks her nose against his side.' },
  { who: 'thought', text: 'I have a patrol at four. I have a fence to inspect.' },
  { who: 'action', text: 'He doesn\'t move for an hour.' },
];

export const endCard = {
  heading: 'End of Spring',
  next: 'Next: Summer — The Allotments',
};

// Things Phoebus can be sent to look at (point-and-click hotspots). Tapping one
// walks him over and plays the next entry for that id; entries cycle. These
// never offer a choice and never touch the tally. Keys are hotspot ids.
export const examine = {
  sprinkler: [
    [{ who: 'thought', text: 'The sprinkler. We have met. It started it.' }],
    [{ who: 'thought', text: 'It is not doing anything at the moment. That is exactly what it wants me to think.' }],
  ],
  waterButt: [
    [{ who: 'thought', text: 'The water butt. A barrel of rain, kept for no reason I have ever been able to establish.' }],
  ],
  daffodils: [
    [{ who: 'thought', text: 'Daffodils. They taste of nothing, and then of regret.' }],
    [{ who: 'pip', text: 'They\'re all looking at me.' }, { who: 'phoebus', text: 'They\'re looking at the sun. Everyone is. I arranged it.' }],
  ],
  pearTree: [
    [{ who: 'thought', text: 'The pear tree. I have climbed it exactly once. I do not discuss it.' }],
  ],
  shed: [
    [{ who: 'thought', text: 'The shed. It is full of things nobody has ever sat on. A waste.' }],
  ],
  bench: [
    [{ who: 'thought', text: 'The bench. Warm from eleven until two. Reserved.' }],
  ],
  pots: [
    [{ who: 'thought', text: 'Flowers, in a pot. I have knocked it over twice. It keeps coming back.' }],
  ],
  catFlap: [
    [{ who: 'thought', text: 'My door. It is exactly my size. This is not a coincidence.' }],
  ],
  window: [
    [{ who: 'thought', text: 'The Large Ones are indoors, doing whatever it is they do when they are not opening tins.' }],
  ],
  fence: [
    [{ who: 'thought', text: 'The fence. Patrol is at four. It is not four.' }],
  ],
  robin: [
    [{ who: 'thought', text: 'The robin believes this is his garden. I let him believe it.' }],
  ],
  blackbird: [
    [{ who: 'thought', text: 'The blackbird is pulling up the lawn. I approve. It is not my lawn.' }],
  ],
  woodPigeon: [
    [{ who: 'thought', text: 'A pigeon. Enormous. Unbothered. I respect that, and I resent it.' }],
  ],
  smallBirds: [
    [{ who: 'thought', text: 'Small. Fast. Too many to keep track of. I have decided they are all one bird.' }],
  ],
  pip: [
    [{ who: 'pip', text: 'Phoebus. Phoebus. What are we doing now?' }, { who: 'phoebus', text: 'Walking.' }, { who: 'pip', text: 'I love walking.' }],
    [{ who: 'pip', text: 'Is the sun far?' }, { who: 'phoebus', text: 'It is exactly as far as it needs to be.' }],
    [{ who: 'pip', text: 'Is that a bird? Is THAT a bird?' }, { who: 'phoebus', text: 'They are all birds. Try to pace yourself.' }],
  ],
};
