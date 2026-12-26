// Coat, face and proportions. Faces look along +z. Face coordinates are in head radii.
export const phoebusAppearance = {
  name: 'phoebus',
  dims: {
    bodyW: 0.27,
    bodyH: 0.3,
    bodyL: 0.5,
    legLen: 0.39,
    legR: 0.060,
    headR: 0.25,
    noseZ: 1.592,
    headSquash: [.965, 1.03, .99],
    earW: 0.108,
    earH: 0.282,
    eyeR: 0.051,
    eyeStyle: 'slit',
    tailLen: 0.9,
    tailR: 0.052,
    stride: 1.0,
    shadowR: 0.6,
    headScale: 0.808,
    neckLift: 0.31, // how much higher he carries his head than Pip, in head radii
    foreleg: 1.13, // his chest stands proud of his forelegs
    elbowTuck: 0.06, // how far the upper arm sinks into the chest when he sits
    fluff: 0.8,
  },
  colors: {
    fur: 0x0e0e10,
    furLight: 0x131214,
    white: 0xf6f1e8,
    innerEar: 0x925257,
    earBase: 0x1d1312,
    earFluff: 0x857b78,
    iris: 0x89a678,
    irisLow: 0xb3ad81,
    rim: 0x110f19,
    pupil: 0x100e19,
    highlight: 0xfffcf1,
    cheek: 0xf19c94,
    nose: 0x171214,
    noseLight: 0x4f4549,
    chin: 0x0f0e0f,
    whisker: 0xfffaeb,
    paw: 0xf6f1e8,
    pad: 0x422f3b,
    lid: 0x695856,
    mouth: 0x381723,
    tongue: 0xf48891,
  },
  shapes: {
    eyeX: 0.43,
    eyeY: 0.115,
    eyeHeight: 0.84,
    bridge: 0.137,
    lipY: 0.58,
    bibWidth: 1.04,
    // Cat's right (-x) has the tall white sock. His left has a white
    // chevron above a black cuff and a little white slash on the outside.
    // Front view C743, left profile 1121, soles 84DE in cat-pics.
    socks: [0.554, 0.167, 0.19, 0.22],
    legBand: { leg: 1, y: 0.597, w: 0.085 },
  },
};

export const pipAppearance = {
  name: 'pip',
  dims: {
    bodyW: 0.16,
    bodyH: 0.175,
    bodyL: 0.27,
    legLen: 0.17,
    legR: 0.041,
    headR: 0.185,
    noseZ: 1.637,
    headSquash: [1.033, 1, 1],
    earW: 0.09,
    earH: 0.192,
    eyeR: 0.0445,
    eyeStyle: 'round',
    tailLen: 0.42,
    tailR: 0.034,
    stride: 0.55,
    shadowR: 0.34,
    headScale: 0.93,
    elbowTuck: 0.3,
    fluff: 1.05,
  },
  colors: {
    fur: 0xc9783a,
    furLight: 0xdc9a5a,
    white: 0xf4e6d0,
    innerEar: 0xffb19d,
    earBase: 0xcc6049,
    earFluff: 0xffd7a4,
    iris: 0x976328,
    irisLow: 0xe4a34c,
    rim: 0x57281d,
    pupil: 0x271725,
    highlight: 0xfffcf1,
    cheek: 0xe96444,
    nose: 0xd55d65,
    noseLight: 0xffadb1,
    chin: 0xffedcd,
    whisker: 0xfff7df,
    paw: 0xf4e6d0,
    pad: 0xf28b7a,
    lid: 0x55251b,
    mouth: 0x652931,
    tongue: 0xff909a,
    stripe: 0x96481d,
  },
  shapes: {
    eyeX: 0.44,
    eyeY: 0.06,
    eyeHeight: 0.93,
    bridge: 0,
    lipY: 0.494,
    bibWidth: 0.65,
    socks: [0.31, 0.35, 0.29, 0.26],
  },
};

// World lengths at the end of Winter. The skeleton grows much faster
// than the skull and feet. Interpolate in world space, then convert
// back to root units once so the same joints drive skin and contacts.
const adult = {
  bodyW: .25, bodyH: .278, bodyL: .475, legLen: .378, legR: .056,
  headR: .246, earW: .112, earH: .286, eyeR: .053,
  tailLen: .854, tailR: .048, stride: .941, shadowR: .56,
};

export function pipAtScale(scale) {
  const age = Math.min(1, Math.max(0, (scale - 1) / .9));
  const mix = (start, end) => start + (end - start) * age;
  const { dims, shapes } = pipAppearance;
  const d = { ...dims };
  for (const [key, length] of Object.entries(adult)) d[key] = mix(dims[key], length) / scale;
  d.headScale = mix(dims.headScale, .802);
  d.headSquash = [mix(1.033, .972), mix(1, 1.02), 1];
  d.neckLift = .34 * age;
  d.elbowTuck = mix(dims.elbowTuck, .095);
  d.fluff = mix(dims.fluff, .815);
  return { ...pipAppearance, age, dims: d, shapes: { ...shapes,
    eyeY: mix(shapes.eyeY, .099), eyeHeight: mix(shapes.eyeHeight, .885),
  } };
}
