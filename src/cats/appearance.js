// All cat colours and proportions live here. buildCat() reads only these two objects.
// Cats face +z in local space; units are roughly metres at toy scale (Phoebus is ~1 unit tall).

export const phoebusAppearance = {
  name: 'phoebus',
  dims: {
    bodyW: 0.27, // half-width of the body ellipsoid
    bodyH: 0.3, // half-height
    bodyL: 0.5, // half-length
    legLen: 0.34,
    legR: 0.07,
    headR: 0.25,
    headSquash: [1.1, 0.95, 1.0], // x, y, z multipliers on the head sphere
    earW: 0.12,
    earH: 0.21,
    eyeR: 0.058,
    eyeStyle: 'slit', // 'slit' = coloured eye with dark slit, 'round' = big dark eye + highlights
    tailLen: 0.9,
    tailR: 0.058,
    stride: 1.0, // distance covered per gait cycle (walk)
    shadowR: 0.6,
  },
  colors: {
    fur: 0x1d1d25,
    furLight: 0x2a2a35, // slightly lifted so the black cat keeps readable form
    white: 0xf7f5ee, // bib, socks, blaze, muzzle
    innerEar: 0x6b4a52,
    eye: 0xbde4a4, // pale green (it warms toward yellow under lamp light: start green)
    pupil: 0x0d0d10,
    highlight: 0xffffff,
    nose: 0xd98f95,
    chin: 0x121216, // the soul patch
    whisker: 0xf4f4f0,
    paw: 0xf7f5ee,
    lid: 0x7c8a40, // closed-eye line (readable on black fur)
    mouth: 0x4a2a30,
  },
  markings: {
    bib: true,
    socks: true,
    blaze: true,
    muzzleWhite: true,
    chinPatch: true,
    stripes: false,
    tailStripes: false,
  },
  // clean marking shapes (unit-sphere coordinates; +z forward, +y up)
  shapes: {
    blazeTop: 0.075, // blaze half-width between the eyes
    blazeBottom: 0.27, // ...widening over the muzzle
    blazeStartY: 0.82, // how far up the forehead it starts
    muzzleY: 0.12,
    bibWidth: 0.62,
    bibTopY: 0.28,
    sockHeight: 0.4, // fraction of leg length
    legBand: { leg: 1, y: 0.33, w: 0.06 }, // black ring across the left foreleg's sock (leg 1), centre height and half-width as a fraction of the leg
    chinPatch: [0, -0.5, 0.88, 0.3], // x, y, z, radius on the jaw ellipsoid
  },
};

export const pipAppearance = {
  name: 'pip',
  dims: {
    bodyW: 0.16,
    bodyH: 0.175,
    bodyL: 0.27,
    legLen: 0.17,
    legR: 0.05,
    headR: 0.185,
    headSquash: [1.12, 0.98, 1.0],
    earW: 0.095,
    earH: 0.14,
    eyeR: 0.075,
    eyeStyle: 'round',
    tailLen: 0.42,
    tailR: 0.05,
    stride: 0.55,
    shadowR: 0.34,
  },
  colors: {
    fur: 0xe89a4c,
    furLight: 0xf0a85c,
    white: 0xf8e6c4, // cream bib, muzzle, paws
    innerEar: 0xf2b6a0,
    eye: 0x1b1520,
    pupil: 0x1b1520,
    highlight: 0xffffff,
    nose: 0xe58a8a,
    chin: 0xf8e6c4,
    whisker: 0xfff6e6,
    paw: 0xf8e6c4,
    stripe: 0xc9772f,
    iris: 0x6a3a1c, // warm brown ring around the big dark pupil (its top: darker)
    irisLow: 0xa8692e, // the iris low down, where light pools: amber
    rim: 0x1e130e, // the thin dark edge round the eye
    lid: 0x7a4018,
    mouth: 0x6a3030,
  },
  markings: {
    bib: true,
    socks: true,
    blaze: false,
    muzzleWhite: true,
    chinPatch: false,
    stripes: true,
    tailStripes: true,
  },
  shapes: {
    blazeTop: 0,
    blazeBottom: 0,
    blazeStartY: 0,
    muzzleY: 0.1,
    bibWidth: 0.6,
    bibTopY: 0.3,
    sockHeight: 0.38,
    chinPatch: [0, -0.5, 0.88, 0],
  },
};
