// All bird appearance and behaviour numbers. Birds face +z; units match the cats (Phoebus ~1 tall).
// Sizes are exaggerated about 1.5x so they read on a phone.
//
// body/head/wing dims are at k = 1 (robin); k scales the whole bird.
//   body: [rx, ry, rz] ellipsoid radii        head: [radius, y above body centre, z forward]
//   beak: [length, width]   tail: [length, width]   legs: [length, thickness]
//   blocks: extra colour patches on 'body' or 'head' {part, pos, r, color} (in k=1 units, relative to part centre)
//   wing: {len, chord, color, blocks:[{at:[fx (0..1 out along wing), fz (-1..1 across)], r:[x,z], color}]}
//   perch: preferred perch tags, best first.
// behaviour: flee = radius in world units for a walking cat (running cats x1.7).

export const SPECIES = {
  robin: {
    id: 'robin', k: 1,
    body: [0.125, 0.125, 0.15], head: [0.088, 0.11, 0.13], beak: [0.055, 0.02], tail: [0.17, 0.05], legs: [0.1, 0.009],
    colors: { body: 0x8c6242, head: 0x8c6242, beak: 0x3a2f2c, eye: 0x15110f, leg: 0x6b4f45, tail: 0x76523a },
    blocks: [
      { part: 'body', pos: [0, -0.005, 0.085], r: [0.1, 0.105, 0.095], color: 0xe8602a },
      { part: 'body', pos: [0, -0.075, -0.015], r: [0.095, 0.06, 0.12], color: 0xf1e6d2 },
      { part: 'head', pos: [0, -0.012, 0.05], r: [0.072, 0.065, 0.045], color: 0xe8602a },
      { part: 'head', pos: [0, -0.03, 0.025], r: [0.077, 0.045, 0.06], color: 0xe8602a },
    ],
    wing: { len: 0.2, chord: 0.075, color: 0x74513a, blocks: [] },
    flee: 1.6, speed: 6.5, flap: 30, bound: true,
    ground: 'hop', groundSpeed: 2.4, zone: { x: [-4, 4], z: [-10, -3] },
    perch: ['low', 'fence'],
  },
  blackbird: {
    id: 'blackbird', k: 1.45,
    body: [0.1, 0.1, 0.17], head: [0.08, 0.1, 0.15], beak: [0.07, 0.026], tail: [0.28, 0.06], legs: [0.12, 0.009],
    colors: { body: 0x1c1c22, head: 0x1c1c22, beak: 0xff9a14, eye: 0x0a0a0a, leg: 0x4a3a32, tail: 0x17171c },
    blocks: [
      { part: 'head', pos: [0.066, 0.02, 0.05], r: [0.014, 0.026, 0.026], color: 0xffb21c },
      { part: 'head', pos: [-0.066, 0.02, 0.05], r: [0.014, 0.026, 0.026], color: 0xffb21c },
    ],
    wing: { len: 0.2, chord: 0.07, color: 0x16161b, blocks: [] },
    flee: 3.2, speed: 7, flap: 26, bound: false,
    ground: 'run', groundSpeed: 3.6, zone: { x: [-4.5, 4.5], z: [-6, 9] },
    perch: ['fence', 'bench', 'low'],
  },
  blueTit: {
    id: 'blueTit', k: 0.8,
    body: [0.1, 0.1, 0.12], head: [0.085, 0.1, 0.1], beak: [0.04, 0.018], tail: [0.15, 0.045], legs: [0.07, 0.008],
    colors: { body: 0xf2d23c, head: 0xffffff, beak: 0x2c2c32, eye: 0x101018, leg: 0x4a5a6a, tail: 0x4f86c8 },
    blocks: [
      { part: 'body', pos: [0, 0.04, -0.03], r: [0.098, 0.07, 0.1], color: 0x93a84e },
      { part: 'head', pos: [0, 0.05, 0.0], r: [0.078, 0.045, 0.078], color: 0x3f7fd8 },
      { part: 'head', pos: [0.067, 0.015, 0.045], r: [0.014, 0.014, 0.04], color: 0x1d2640 },
      { part: 'head', pos: [-0.067, 0.015, 0.045], r: [0.014, 0.014, 0.04], color: 0x1d2640 },
    ],
    wing: { len: 0.19, chord: 0.07, color: 0x4f86c8, blocks: [] },
    flee: 2.4, speed: 8, flap: 38, bound: true,
    ground: null, perch: ['tree', 'trough', 'butt'],
  },
  goldfinch: {
    id: 'goldfinch', k: 0.85,
    body: [0.095, 0.095, 0.125], head: [0.082, 0.1, 0.1], beak: [0.05, 0.02], tail: [0.15, 0.045], legs: [0.07, 0.008],
    colors: { body: 0xd6aa7c, head: 0xfbf6ec, beak: 0xf1d9b4, eye: 0x101010, leg: 0x8a6a58, tail: 0x1d1d22 },
    blocks: [
      { part: 'head', pos: [0, -0.005, 0.055], r: [0.058, 0.05, 0.04], color: 0xd8262e },
      { part: 'head', pos: [0, 0.055, -0.005], r: [0.066, 0.035, 0.07], color: 0x1a1a1e },
      { part: 'body', pos: [0, 0.035, -0.03], r: [0.09, 0.06, 0.1], color: 0xc4905f },
    ],
    wing: {
      len: 0.2, chord: 0.075, color: 0x1d1d22,
      blocks: [{ at: [0.55, 0], r: [0.035, 0.08], color: 0xffd21a }],
    },
    flee: 2.4, speed: 7.5, flap: 36, bound: true,
    ground: null, perch: ['bed', 'fence'],
  },
  woodPigeon: {
    id: 'woodPigeon', k: 2.4,
    body: [0.13, 0.125, 0.15], head: [0.065, 0.115, 0.14], beak: [0.04, 0.025], tail: [0.2, 0.07], legs: [0.07, 0.012],
    colors: { body: 0x8b91a2, head: 0x7d8496, beak: 0xe8b4a4, eye: 0xe8a040, leg: 0xd86a78, tail: 0x555b6c },
    blocks: [
      { part: 'body', pos: [0, -0.01, 0.09], r: [0.11, 0.105, 0.08], color: 0xd89aa6 },
      { part: 'head', pos: [0, -0.055, -0.03], r: [0.078, 0.03, 0.06], color: 0xffffff },
    ],
    wing: {
      len: 0.2, chord: 0.085, color: 0x7a8194,
      blocks: [{ at: [0.8, 0], r: [0.03, 0.08], color: 0xf2f2f4 }],
    },
    flee: 3.6, speed: 5.2, flap: 20, bound: false, heavy: true,
    ground: 'waddle', groundSpeed: 0.9, zone: { x: [-3, 4], z: [5.5, 10.5] },
    perch: ['shed', 'fence'],
  },
  // (not in the garden's population: the Summer chapter brings one in, see birds/magpie.js) black and white, a long tail with a green-blue sheen, big and bold
  magpie: {
    id: 'magpie', k: 1.8,
    body: [0.1, 0.1, 0.17], head: [0.078, 0.1, 0.16], beak: [0.085, 0.032], tail: [0.34, 0.06], legs: [0.13, 0.011],
    colors: { body: 0x17191f, head: 0x17191f, beak: 0x101012, eye: 0x0a0a0a, leg: 0x2c2c30, tail: 0x1b3a40 },
    blocks: [
      { part: 'body', pos: [0, -0.04, 0.03], r: [0.094, 0.062, 0.125], color: 0xf6f5f0 }, // white belly
      { part: 'body', pos: [0.074, 0.032, 0.02], r: [0.034, 0.052, 0.09], color: 0xf6f5f0 }, // white shoulders
      { part: 'body', pos: [-0.074, 0.032, 0.02], r: [0.034, 0.052, 0.09], color: 0xf6f5f0 },
      { part: 'body', pos: [0, 0.07, -0.05], r: [0.07, 0.04, 0.1], color: 0x1d3f46 }, // a green-blue sheen on the back
    ],
    wing: {
      len: 0.23, chord: 0.085, color: 0x1a1c22,
      blocks: [
        { at: [0.5, 0], r: [0.065, 0.1], color: 0xf6f5f0 },
        { at: [0.9, 0], r: [0.04, 0.08], color: 0x24606a },
      ],
    },
    flee: 3.8, speed: 6.2, flap: 21, bound: false, heavy: true,
    ground: 'strut', groundSpeed: 1.6, zone: { x: [-3, 4], z: [4, 9] },
    perch: ['tree'],
  },
  houseSparrow: {
    id: 'houseSparrow', k: 0.95,
    body: [0.1, 0.1, 0.13], head: [0.082, 0.1, 0.105], beak: [0.045, 0.02], tail: [0.15, 0.045], legs: [0.075, 0.009],
    colors: { body: 0xcfcac0, head: 0x8a5a36, beak: 0x4a3f3a, eye: 0x0e0b09, leg: 0x9a7a66, tail: 0x7a4f30 },
    blocks: [
      { part: 'body', pos: [0, 0.045, -0.02], r: [0.098, 0.065, 0.11], color: 0x8a5a36 },
      { part: 'body', pos: [0.05, 0.075, -0.03], r: [0.016, 0.012, 0.07], color: 0x3b2a1c },
      { part: 'body', pos: [-0.05, 0.075, -0.03], r: [0.016, 0.012, 0.07], color: 0x3b2a1c },
      { part: 'head', pos: [0, 0.055, 0], r: [0.066, 0.036, 0.068], color: 0x8e9197 },
      { part: 'head', pos: [0.05, -0.022, 0.04], r: [0.035, 0.04, 0.035], color: 0xe6e0d2 },
      { part: 'head', pos: [-0.05, -0.022, 0.04], r: [0.035, 0.04, 0.035], color: 0xe6e0d2 },
      { part: 'head', pos: [0, -0.05, 0.065], r: [0.038, 0.04, 0.022], color: 0x1b1b1b },
    ],
    wing: {
      len: 0.2, chord: 0.075, color: 0x7a4f30,
      blocks: [{ at: [0.6, 0], r: [0.03, 0.08], color: 0xeadfc8 }],
    },
    flee: 2.6, speed: 7, flap: 34, bound: true,
    ground: 'hop', groundRare: true, groundSpeed: 2.2, zone: { x: [3.5, 6], z: [-9, 0] },
    perch: ['fence'], pair: true,
  },
};

// start positions: perch tag (+ index among matches) or ground point
export const POPULATION = [
  { sp: 'robin', start: { perch: 'benchSeat' } },
  { sp: 'blackbird', start: { ground: [-1.8, -3.6] } },
  { sp: 'blueTit', start: { perch: 'tree-1.3' } },
  { sp: 'blueTit', start: { perch: 'tree0.7' } },
  { sp: 'goldfinch', start: { perch: 'fenceL1.5' } },
  { sp: 'goldfinch', start: { perch: 'fenceL3' } },
  { sp: 'woodPigeon', start: { perch: 'shed0' } },
  { sp: 'houseSparrow', start: { perch: 'fenceR-1.5' }, pairId: 'a' },
  { sp: 'houseSparrow', start: { perch: 'fenceR0' }, pairId: 'a' },
];
