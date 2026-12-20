// Shared garden layout. x is across (-7..7), z runs from the house (-12) to the far end (+12).
export const LAYOUT = {
  halfW: 7,
  zHouse: -12,
  zFar: 12,
  bounds: { minX: -6.55, maxX: 6.55, minZ: -11.6, maxZ: 11.55 },

  flap: { x: 0, z: -12, height: 0.86 },
  doorstep: { x: 0, z: -11.3, hw: 1.6, hd: 0.7, h: 0.18 },
  start: { x: 1.15, z: -11.13 },

  trough: { x: 4.0, z: -6.8, hw: 0.6, hd: 1.05, rim: 0.4, water: 0.32 },
  butt: { x: 5.5, z: -6.8, r: 0.78 },
  troughMark: { x: 2.55, z: -6.6 },

  sprinkler: { x: 0.5, z: 1.5 },
  band: { z0: -2.4, z1: 3.7 },
  jetReach: 4.6,
  jetCenter: -Math.PI / 2, // wipes across the near side of the sprinkler
  jetSweep: 1.3,
  jetPeriod: 11,
  jetDwell: 0.3, // fraction of each half-sweep the jet rests at the end
  lawnMark: { x: 0.2, z: -0.9 },
  farMark: { x: -0.4, z: 5.8 },
  bath: { x: -1.0, z: 6.3 }, // where the Bath conversation happens, just past the lawn band
  aroundPath: [
    { x: -5.0, z: -2.6 },
    { x: -5.1, z: 1.6 },
    { x: -4.8, z: 5.4 },
    { x: -2.8, z: 6.4 },
  ],

  bed: { x0: -6.85, x1: -5.95, z0: -3.8, z1: 7.0 },
  tree: { x: 5.6, z: 7.2 },
  crown: [
    [0, 3.9, 0, 1.35], [-1.3, 3.5, 0.3, 1.0], [1.3, 3.6, -0.2, 1.1], [0.2, 4.6, 0.3, 1.0],
    [-0.6, 3.5, -1.0, 0.95], [0.7, 3.4, 1.0, 1.0], [-1.0, 4.3, -0.3, 0.8], [1.0, 4.4, 0.4, 0.85],
  ],
  shed: { x: -4.6, z: 10.5, hw: 1.55, hd: 1.45 },
  flagstone: { x: -1.5, z: 10.3 },
  sunMark: { x: -1.5, z: 9.4 },
  bench: { x: -6.0, z: -8.0, hw: 0.4, hd: 0.95 },
  pots: [
    { x: -2.25, z: -11.2, r: 0.52 },
    { x: 2.35, z: -11.2, r: 0.52 },
  ],

  // ---- things added for the verbs (see world/props.js) ----
  box: { x: -3.5, z: -10.85, hw: 0.44 },
  boots: [
    { x: 3.25, z: -10.7, rot: 0.5, r: 0.38 },
    { x: 3.95, z: -10.95, rot: -0.9, r: 0.34 },
  ],
  tap: { x: 4.3, z: -11.9 },
  hose: [[4.3, -11.72], [4.34, -11.15], [4.1, -10.3], [3.3, -9.35], [2.2, -8.2], [1.55, -6.7], [1.65, -5.1], [2.1, -3.7], [1.7, -1.9], [1.0, -0.2], [0.55, 1.35]],
  can: { x: 6.5, z: -4.75 },
  gnome: { x: -5.7, z: 2.4 },
  line: { z: -3.4, x0: 3.0, x1: 6.3, y: 1.42 },
  bucket: { x: -4.6, z: -5.9 },
  mole: { x: 2.9, z: 5.0, r: 0.5, h: 0.22 },
  sunPatch: { x: -2.7, z: -4.0 },
  barrow: { x: 2.2, z: 9.2 },
  snail: { x: 3.62, z: -5.74, y: 0.45 },
  fenceGap: { z: -4.7, hw: 0.37, h: 0.34 },
  knothole: { x: 1.8, y: 0.55 },
  lump: { x: -6.55, z: 5.2 },
  shedStep: { x: -2.72, z: 10.05, hw: 0.3, hd: 0.3, h: 0.2 },
  benchBed: { x: -5.95, z: -9.85, hw: 0.45, hd: 0.55 },
  trowel: { x: -5.95, z: -8.62 },
  stone3: { x: 0.75, z: -8.4 },
};

/**
 * SUMMER. The garden keeps Spring's house, fences, pear tree, shed, flagstone, doorstep and sprinkler; Spring's trough,
 * butt, bench, boots, gnome etc. are put away and the summer things below stand in their place (stage 4 scripts the verbs).
 * The allotments are the same persistent map, beyond the far fence (z 12 .. 36), their own Collision and NavGrid
 * (`area: 'allot'`), joined through the knothole.
 */
LAYOUT.areas = {
  garden: { bounds: LAYOUT.bounds, walls: { x0: -6.95, x1: 6.95, z0: -11.98, z1: 11.93 } },
  allot: { bounds: { minX: -6.55, maxX: 6.55, minZ: 12.25, maxZ: 35.4 }, walls: { x0: -6.95, x1: 6.95, z0: 12.07, z1: 35.9 } },
};
/** the cat-sized hole in the far fence (Summer): x centre, half width, arch height */
LAYOUT.hole = { x: 1.8, hw: 0.36, h: 1.0, z: 12.0 };
/** Autumn and Winter: the same hole, worn bigger (Pip has grown nearly to his size). The three boards over it are broken off higher up
 * (their tops held by a batten), the middle rail is snapped: open from the whole board each side (x0..x1) up to `h`. A broken-off board
 * leans against the allotment side of the fence to the left of it (`plank`). Its own solids: see buildSummerObstacles. */
LAYOUT.holeWorn = { x0: 1.13, x1: 2.35, h: 1.2, plank: { x: 0.62, z: 12.13 } };
/** a person-sized gate in the far fence, east of the hole (hinged on its west post, it opens into the allotments). The cats never use it:
 * it is how the human gets through in Autumn. It stays shut, and solid to the cats, in every chapter (the fence's own solids cover it). */
LAYOUT.gate = { x0: 3.0, x1: 4.04, z: 12.0 };
LAYOUT.summer = {
  start: { x: 0.9, z: -9.9 },
  laundryBasket: { x: 4.9, z: -4.5, r: 0.44 },
  lounger: { x: -3.4, z: -6.4, hw: 1.05, hd: 0.46, h: 0.48 },
  book: { x: -3.75, y: 0.5, z: -6.4 },
  sunglasses: { x: -3.05, y: 0.5, z: -6.55 },
  pen: { x: -3.35, y: 0.5, z: -6.25 },
  hat: { x: -2.75, y: 0.5, z: -6.35 },
  lollyStick: { x: -3.0, z: -6.9 },
  pool: { x: -3.4, z: 5.3, r: 1.2, rv: 1.15, h: 0.32 },
  duck: { x: -3.2, z: 5.2 },
  mower: { x: 4.6, z: -8.7, hw: 0.5, hd: 0.78, h: 0.92 },
  mark: { x: 0.8, z: 9.6 }, // the goal in free play: the far fence
  knotStand: { x: 1.8, z: 10.9 }, // where Phoebus stands for the fence conversation
  bed: { x0: -6.85, x1: -5.95, z0: -3.8, z1: 7.0 },
  // the evening (beats 6 to 8): the cardboard box lying on its side by the back door, its open front toward the garden, and a small recycling pile
  box: { x: -1.45, z: -10.05, w: 1.14, d: 1.3, h: 1.52, t: 0.03, cutH: 1.0, cutZ0: -0.25 },
  pile: { x: -2.97, z: -10.25 },
  // in the day the same box stands over by the house wall, open toward the garden (Sit: "We used to both fit"); in the evening it has
  // been put out by the back door with the recycling
  dayBox: { x: -4.45, z: -10.4 },
  stepSeat: { x: 0.2 }, // where the human sits on the doorstep
};
/**
 * The pear tree for Summer's beat 5 (it is the same tree as Spring's, at LAYOUT.tree). Four branches stand on the +z side (screen
 * right in the tree stage), one above the next, each a little turned from the one below it; the climbing lane is the trunk's -z face.
 * A branch: `y` its height on the trunk axis, (dx,dz) its horizontal direction (unit), `len`, `rise` over the whole length, radius
 * `r0` at the trunk and `r1` at the tip. Axis point at distance s: (x + dx s, y + rise s/len, z + dz s) (plus its sag).
 * `seat` is where Pip sits, `seat2` where a second (heavier) cat sits, both distances along the branch.
 */
LAYOUT.pear = {
  x: 5.6,
  z: 7.2,
  trunkR: (y) => (y < 2.6 ? 0.34 - (0.14 * y) / 2.6 : Math.max(0.07, 0.2 - 0.09 * ((y - 2.6) / 1.5))), // (the trunk's radius at height y)
  lane: { dx: -0.2, dz: -0.98, off: 0.64 }, // a climbing cat's centre line, off the trunk axis (unit direction from the axis, distance)
  branches: [
    { id: 'T', y: 3.5, dx: 0.38, dz: 0.925, len: 1.7, rise: 0.3, r0: 0.09, r1: 0.04, seat: 1.05, seat2: 0.45 },
    { id: 'B1', y: 2.75, dx: -0.5, dz: 0.866, len: 2.1, rise: 0.3, r0: 0.12, r1: 0.05, seat: 1.45, seat2: 0.6 },
    { id: 'B2', y: 2.0, dx: 0.5, dz: 0.866, len: 2.2, rise: 0.28, r0: 0.13, r1: 0.05, seat: 1.5, seat2: 0.62 },
    { id: 'B3', y: 1.3, dx: -0.45, dz: 0.893, len: 2.3, rise: 0.25, r0: 0.14, r1: 0.055, seat: 1.55, seat2: 0.62 },
  ],
};
/** a branch's top surface at distance s along it, with the branch's current `sag` (radians, + = tip up): { x, y, z, ax, ay (axis height), r } */
LAYOUT.pear.at = (b, s, sag = 0, out = {}) => {
  const P = LAYOUT.pear;
  const u = s / b.len;
  out.x = P.x + b.dx * s;
  out.z = P.z + b.dz * s;
  out.r = b.r0 + (b.r1 - b.r0) * u;
  out.ay = b.y + b.rise * u + sag * s;
  out.y = out.ay + out.r;
  return out;
};

/**
 * The allotments (x -7..7, z 12..36). Paths of trodden earth; the camera looks +z, so "up the screen" is deeper in.
 * Every feature has one entry; hotspot ids in game/hotspots.js and the scripts of later stages use these.
 */
LAYOUT.allot = {
  paths: [
    { x: 1.8, z: 16.6, hw: 0.95, hd: 4.6 }, // from the knothole to the first cross path
    { x: 1.8, z: 28.6, hw: 0.95, hd: 7.0 }, // the spine, up to the hen end
    { x: 0, z: 21.1, hw: 6.6, hd: 0.85 }, // first cross path
    { x: 0, z: 30.4, hw: 6.6, hd: 0.7 }, // second cross path
  ],
  landing: { x: 1.8, z: 13.0 }, // just through the knothole
  start: { x: 1.8, z: 14.6 },
  cabbageRows: [{ x: -5.8, z0: 13.3, z1: 19.2 }, { x: -3.3, z0: 13.3, z1: 19.2 }, { x: -0.8, z0: 13.3, z1: 19.2 }], // 13 per row = 39, plus 1 loose
  marrow: { x: 4.4, z: 13.6, hl: 0.85, hw: 0.4, rot: 0.2 },
  marrow2: { x: 3.55, z: 14.5, hl: 0.4, hw: 0.2, rot: -0.5 },
  beans: [{ x: 4.0, z: 16.4 }, { x: 5.6, z: 17.9 }, { x: 4.1, z: 19.2 }], // cane wigwams
  greenhouse: { x: -4.0, z: 25.1, hw: 2.2, hd: 1.7, h: 2.4 }, // the doors (a 2.2 gap) are in the south (-z) wall, thrown open
  ghDoor: { x: -4.0, z: 23.4, hw: 1.1 },
  herb: { x: -0.35, z: 24.4, hw: 1.05, hd: 1.5 },
  catmint: { x: -0.4, z: 24.5, r: 0.75 },
  rhubarb: [{ x: -1.7, z: 28.1, r: 0.6 }, { x: -0.9, z: 28.7, r: 0.55 }],
  compost: { x: -5.4, z: 28.9, hw: 0.85, hd: 1.0 },
  strawberry: { x: 4.05, z: 23.2, hw: 0.95, hd: 0.8, h: 0.5 },
  shed: { x: 5.1, z: 28.4, hw: 1.15, hd: 1.0, h: 2.1 }, // the door is in the south (-z) wall, 0.9 wide, hinged on the west
  shedDoor: { x: 5.1, z: 27.4, hw: 0.45 },
  deckchair: { x: 3.7, z: 32.2, hw: 0.45, hd: 0.5 },
  tank: { x: 6.1, z: 25.2, r: 0.6, h: 1.0 },
  henRun: { x: -4.6, z: 33.4, hw: 2.0, hd: 1.6 }, // fenced run (x -6.6..-2.6, z 31.8..35.0), hen house on its north side
  henHouse: { x: -4.6, z: 34.4, hw: 0.7, hd: 0.5, h: 1.0 },
  scarecrow: { x: -0.5, z: 33.2, r: 0.34 },
  beehive: { x: 5.9, z: 34.2, hw: 0.4, hd: 0.4, h: 0.95 },
  goal: { x: 1.8, z: 18.0 },
};

/**
 * Solid scenery. `r`/`hw`/`hd` are collision sizes (with a little margin); `rv`/`vhw`/`vhd` are the visible sizes
 * used when measuring clipping. `h` is the height.
 */
export function buildObstacles(chapter = 'spring') {
  if (chapter === 'summer') return buildSummerObstacles();
  if (chapter === 'autumn') return buildAutumnObstacles();
  if (chapter === 'winter') return buildWinterObstacles();
  const L = LAYOUT;
  const circles = [
    { id: 'butt', x: L.butt.x, z: L.butt.z, r: L.butt.r, rv: 0.75, h: 2.5 },
    { id: 'sprinkler', x: L.sprinkler.x, z: L.sprinkler.z, r: 0.55, rv: 0.5, h: 0.4 },
    { id: 'tree', x: L.tree.x, z: L.tree.z, r: 0.42, rv: 0.33, h: 3.2 },
    ...L.pots.map((p, i) => ({ id: 'pot' + i, x: p.x, z: p.z, r: p.r, rv: 0.5, h: 0.68 })),
    { id: 'boot0', x: L.boots[0].x, z: L.boots[0].z, r: L.boots[0].r, rv: 0.3, h: 0.7 },
    { id: 'boot1', x: L.boots[1].x, z: L.boots[1].z, r: L.boots[1].r, rv: 0.28, h: 0.7 },
    { id: 'gnome', x: L.gnome.x, z: L.gnome.z, r: 0.3, rv: 0.25, h: 0.72 },
    { id: 'can', x: L.can.x, z: L.can.z, r: 0.27, rv: 0.22, h: 0.42 },
    { id: 'bucket', x: L.bucket.x, z: L.bucket.z, r: 0.4, rv: 0.36, h: 0.44 },
    { id: 'pole0', x: L.line.x0, z: L.line.z, r: 0.14, rv: 0.08, h: 1.9 },
    { id: 'pole1', x: L.line.x1, z: L.line.z, r: 0.14, rv: 0.08, h: 1.9 },
  ];
  const boxes = [
    { id: 'trough', x: L.trough.x, z: L.trough.z, hw: L.trough.hw, hd: L.trough.hd, vhw: L.trough.hw + 0.05, vhd: L.trough.hd + 0.05, h: 0.46 },
    { id: 'bench', x: L.bench.x, z: L.bench.z, hw: L.bench.hw, hd: L.bench.hd, vhw: 0.33, vhd: 0.95, h: 1.25 },
    { id: 'shed', x: L.shed.x, z: L.shed.z, hw: L.shed.hw, hd: L.shed.hd, vhw: L.shed.hw, vhd: L.shed.hd, h: 3.2 },
    { id: 'box', x: L.box.x, z: L.box.z, hw: L.box.hw + 0.02, hd: L.box.hw + 0.02, vhw: L.box.hw, vhd: L.box.hw, h: 0.55 },
    { id: 'benchBed', x: L.benchBed.x, z: L.benchBed.z, hw: L.benchBed.hw + 0.02, hd: L.benchBed.hd + 0.02, vhw: L.benchBed.hw, vhd: L.benchBed.hd, h: 0.12 },
    // (the washing line: walked round as if it came to the ground, but all there is to touch is the rope along the top: y0)
    { id: 'line', x: (L.line.x0 + L.line.x1) / 2, z: L.line.z, hw: (L.line.x1 - L.line.x0) / 2 + 0.1, hd: 0.12, vhw: (L.line.x1 - L.line.x0) / 2, vhd: 0.08, h: L.line.y, y0: L.line.y - 0.06 },
    { id: 'barrow', x: L.barrow.x, z: L.barrow.z, hw: 0.44, hd: 0.74, vhw: 0.4, vhd: 0.7, h: 0.7 },
    { id: 'shedStep', x: L.shedStep.x, z: L.shedStep.z, hw: L.shedStep.hw, hd: L.shedStep.hd, vhw: L.shedStep.hw - 0.02, vhd: L.shedStep.hd - 0.02, h: L.shedStep.h },
  ];
  // flat walls: a cat's volumes must stay on the `side` of `pos` (axis x or z)
  const planes = [
    { id: 'fenceL', axis: 'x', pos: -6.95, side: 1, h: 1.72 },
    { id: 'fenceR', axis: 'x', pos: 6.95, side: -1, h: 1.72 },
    { id: 'fenceF', axis: 'z', pos: 11.93, side: -1, h: 1.72 },
    { id: 'house', axis: 'z', pos: -11.98, side: 1, h: 4.7, hole: { x0: -0.31, x1: 0.31, y1: LAYOUT.flap.height } }, // the cat flap
  ];
  // tree blossom blobs (birds only)
  const ellipsoids = L.crown.map(([dx, y, dz, r]) => ({ x: L.tree.x + dx, y, z: L.tree.z + dz, rx: r, ry: r * 0.85, rz: r }));
  return { circles, boxes, planes, ellipsoids, capsules: [] };
}

/**
 * Summer's solids: the garden (area 'garden') and the allotments (area 'allot') together, for the clip checks and the
 * birds. Each Collision/NavGrid takes only its own area (see `forArea`). `walk: false` marks low things that count for
 * clipping but not for walking (none yet).
 */
function buildSummerObstacles(worn = false) {
  const L = LAYOUT;
  const S = L.summer;
  const A = L.allot;
  // the opening in the far fence: Summer's arch, or (Autumn, Winter) the worn hole, with the boards over it as a lintel and the
  // broken-off board leaning on the allotment side (neither is walked round: the cats only ever go through the hole on a scripted line)
  const HW = L.holeWorn;
  const hx0 = worn ? HW.x0 : L.hole.x - L.hole.hw;
  const hx1 = worn ? HW.x1 : L.hole.x + L.hole.hw;
  const holeSolids = worn
    ? [
        { id: 'fenceArch', x: (hx0 + hx1) / 2, z: 12, hw: (hx1 - hx0) / 2, hd: 0.08, vhw: (hx1 - hx0) / 2, vhd: 0.06, h: 1.72, y0: HW.h, walk: false },
        { id: 'loosePlank', area: 'allot', x: HW.plank.x, z: HW.plank.z, hw: 0.13, hd: 0.08, vhw: 0.12, vhd: 0.07, h: 0.86, walk: false },
      ]
    : [];
  const circles = [
    { id: 'sprinkler', x: L.sprinkler.x, z: L.sprinkler.z, r: 0.55, rv: 0.5, h: 0.4 },
    { id: 'tree', x: L.tree.x, z: L.tree.z, r: 0.42, rv: 0.33, h: 3.2 },
    ...L.pots.map((p, i) => ({ id: 'pot' + i, x: p.x, z: p.z, r: p.r, rv: 0.5, h: 0.68 })),
    { id: 'pole0', x: L.line.x0, z: L.line.z, r: 0.14, rv: 0.08, h: 1.9 },
    { id: 'pole1', x: L.line.x1, z: L.line.z, r: 0.14, rv: 0.08, h: 1.9 },
    { id: 'laundryBasket', x: S.laundryBasket.x, z: S.laundryBasket.z, r: S.laundryBasket.r + 0.04, rv: S.laundryBasket.r, h: 0.55 },
    { id: 'paddlingPool', x: S.pool.x, z: S.pool.z, r: S.pool.r, rv: S.pool.rv, h: S.pool.h },
    // ---- allotments ----
    ...A.beans.map((b, i) => ({ id: 'beans' + i, area: 'allot', x: b.x, z: b.z, r: 0.7, rv: 0.6, h: 2.1 })),
    ...A.rhubarb.map((b, i) => ({ id: 'rhubarb' + i, area: 'allot', x: b.x, z: b.z, r: b.r + 0.1, rv: b.r, h: 1.0 })),
    { id: 'tank', area: 'allot', x: A.tank.x, z: A.tank.z, r: A.tank.r + 0.05, rv: A.tank.r, h: A.tank.h },
    { id: 'scarecrow', area: 'allot', x: A.scarecrow.x, z: A.scarecrow.z, r: A.scarecrow.r + 0.06, rv: A.scarecrow.r, h: 2.4 },
    { id: 'bucketA', area: 'allot', x: 0.2, z: 20.0, r: 0.3, rv: 0.2, h: 0.34 },
    { id: 'bucketB', area: 'allot', x: 3.0, z: 30.9, r: 0.28, rv: 0.18, h: 0.3 },
  ];
  const boxes = [
    { id: 'shed', x: L.shed.x, z: L.shed.z, hw: L.shed.hw, hd: L.shed.hd, vhw: L.shed.hw, vhd: L.shed.hd, h: 3.2 },
    // (the washing line: walked round as if it came to the ground, but all there is to touch is the rope along the top: y0)
    { id: 'line', x: (L.line.x0 + L.line.x1) / 2, z: L.line.z, hw: (L.line.x1 - L.line.x0) / 2 + 0.1, hd: 0.12, vhw: (L.line.x1 - L.line.x0) / 2, vhd: 0.08, h: L.line.y, y0: L.line.y - 0.06 },
    { id: 'shedStep', x: L.shedStep.x, z: L.shedStep.z, hw: L.shedStep.hw, hd: L.shedStep.hd, vhw: L.shedStep.hw - 0.02, vhd: L.shedStep.hd - 0.02, h: L.shedStep.h },
    { id: 'sunLounger', x: S.lounger.x, z: S.lounger.z, hw: S.lounger.hw + 0.03, hd: S.lounger.hd + 0.03, vhw: S.lounger.hw, vhd: S.lounger.hd, h: S.lounger.h },
    { id: 'lawnmower', x: S.mower.x, z: S.mower.z, hw: S.mower.hw + 0.03, hd: S.mower.hd + 0.03, vhw: S.mower.hw, vhd: S.mower.hd, h: S.mower.h },
    // the far fence with its hole: two boxes either side of the lane (fence boards 1.72 high; the arch above the hole is 'tall')
    { id: 'fenceF0', x: (-7 + hx0) / 2, z: 12, hw: (hx0 + 7) / 2, hd: 0.08, vhw: (hx0 + 7) / 2, vhd: 0.06, h: 1.72 },
    { id: 'fenceF1', x: (hx1 + 7) / 2, z: 12, hw: (7 - hx1) / 2, hd: 0.08, vhw: (7 - hx1) / 2, vhd: 0.06, h: 1.72 },
    ...holeSolids,
    // the evening's box (lying on its side, open toward the garden): switched on by the script while it is there; it is not walked round (off the nav grids)
    ...eveningBoxSolids(),
    ...eveningBoxSolids('day'),
    // ---- allotments ----
    ...A.cabbageRows.map((r, i) => ({ id: 'cabbageRow' + i, area: 'allot', x: r.x, z: (r.z0 + r.z1) / 2, hw: 0.32, hd: (r.z1 - r.z0) / 2 + 0.28, vhw: 0.28, vhd: (r.z1 - r.z0) / 2 + 0.22, h: 0.34 })),
    { id: 'marrow', area: 'allot', x: A.marrow.x, z: A.marrow.z, hw: 0.98, hd: 0.52, vhw: 0.92, vhd: 0.46, h: 0.5 },
    { id: 'strawberry', area: 'allot', x: A.strawberry.x, z: A.strawberry.z, hw: A.strawberry.hw, hd: A.strawberry.hd, vhw: A.strawberry.hw - 0.05, vhd: A.strawberry.hd - 0.05, h: A.strawberry.h },
    { id: 'compost', area: 'allot', x: A.compost.x, z: A.compost.z, hw: A.compost.hw, hd: A.compost.hd, vhw: A.compost.hw - 0.04, vhd: A.compost.hd - 0.04, h: 1.0 },
    { id: 'deckchair', area: 'allot', x: A.deckchair.x, z: A.deckchair.z, hw: A.deckchair.hw, hd: A.deckchair.hd, vhw: A.deckchair.hw - 0.04, vhd: A.deckchair.hd - 0.04, h: 0.85 },
    { id: 'beehive', area: 'allot', x: A.beehive.x, z: A.beehive.z, hw: A.beehive.hw + 0.04, hd: A.beehive.hd + 0.04, vhw: A.beehive.hw, vhd: A.beehive.hd, h: A.beehive.h },
    { id: 'henHouse', area: 'allot', x: A.henHouse.x, z: A.henHouse.z, hw: A.henHouse.hw, hd: A.henHouse.hd, vhw: A.henHouse.hw - 0.03, vhd: A.henHouse.hd - 0.03, h: 1.3 },
    // the hen run: four wire sides (a gate gap on the south side is closed, hens stay in)
    { id: 'henRunS', area: 'allot', x: A.henRun.x, z: A.henRun.z - A.henRun.hd, hw: A.henRun.hw + 0.06, hd: 0.06, vhw: A.henRun.hw + 0.03, vhd: 0.03, h: 1.1 },
    { id: 'henRunW', area: 'allot', x: A.henRun.x - A.henRun.hw, z: A.henRun.z, hw: 0.06, hd: A.henRun.hd, vhw: 0.03, vhd: A.henRun.hd, h: 1.1 },
    { id: 'henRunE', area: 'allot', x: A.henRun.x + A.henRun.hw, z: A.henRun.z, hw: 0.06, hd: A.henRun.hd, vhw: 0.03, vhd: A.henRun.hd, h: 1.1 },
    // the greenhouse: south wall in two halves round the open door; the rest closed; benches inside
    ...greenhouseBoxes(A),
    // the allotment shed: one solid (the interior is a diorama seen through the open door until stage 4 opens it up)
    { id: 'allotShed', area: 'allot', x: A.shed.x, z: A.shed.z, hw: A.shed.hw, hd: A.shed.hd, vhw: A.shed.hw, vhd: A.shed.hd, h: 2.3 },
  ];
  const planes = [
    { id: 'fenceL', axis: 'x', pos: -6.95, side: 1, h: 1.72 },
    { id: 'fenceR', axis: 'x', pos: 6.95, side: -1, h: 1.72 },
    { id: 'allotEnd', axis: 'z', pos: 35.9, side: -1, h: 1.9 },
    { id: 'house', axis: 'z', pos: -11.98, side: 1, h: 4.7, hole: { x0: -0.31, x1: 0.31, y1: LAYOUT.flap.height } },
  ];
  const ellipsoids = L.crown.map(([dx, y, dz, r]) => ({ x: L.tree.x + dx, y, z: L.tree.z + dz, rx: r, ry: r * 0.85, rz: r }));
  // the pear tree's branches (thin horizontal capsules: a cat resting on one is measured against its top, see volumes.js)
  const capsules = L.pear.branches.map((b) => {
    const a = L.pear.at(b, 0.2);
    const e = L.pear.at(b, b.len);
    return { id: 'branch' + b.id, ax: a.x, ay: a.ay, az: a.z, bx: e.x, by: e.ay, bz: e.z, r: b.r0, r1: b.r1, home: [a.ay, e.ay] };
  });
  return { circles, boxes, planes, ellipsoids, capsules };
}

/**
 * AUTUMN: Summer's map (the garden and the allotments), re-dressed. The summer things that would not be out in October are put
 * away (the sun lounger, the paddling pool); Spring's water butt and bench are back. The autumn things (the leaf pile, the
 * puddle, the conker, the fluffy bed) are in LAYOUT.autumn; only the leaf pile is solid, and only to walking (a cat goes into it
 * in its own scene).
 */
LAYOUT.autumn = {
  start: { x: -0.9, z: 9.4 }, // Phoebus, by the cold flagstone, at the start of the opening
  leafPile: { x: -3.3, z: 4.6, r: 0.78, h: 0.5 },
  puddle: { x: -1.5, z: -6.9, rx: 0.66, rz: 0.46 }, // (on the grass beside the stepping stones, clear of the hose)
  conker: { x: 3.3, z: 2.1 },
  cobweb: { x: -2.62, z: 9.0, y: 0.78 }, // between the corner of the shed and the tomato cane
  bed: { x: 0.0, z: -12.88 }, // the fluffy bed, just inside the back door
  roost: { x: -4.75, z: 33.0, y: 0.5, hw: 1.1 }, // the hens' perch, across the run
  shedDoor: { x: 5.1, z: 26.55 }, // where Pip stands at the allotment shed door
  shelf: { x: 5.43, y: 1.03, z: 29.08 }, // the shelf in the allotment shed, the last square of sun
};
function buildAutumnObstacles() {
  const o = buildSummerObstacles(true);
  const L = LAYOUT;
  const away = new Set(['sunLounger', 'paddlingPool']);
  o.circles = o.circles.filter((c) => !away.has(c.id));
  o.boxes = o.boxes.filter((b) => !away.has(b.id));
  o.circles.push({ id: 'butt', x: L.butt.x, z: L.butt.z, r: L.butt.r, rv: 0.75, h: 2.5 });
  o.boxes.push({ id: 'bench', x: L.bench.x, z: L.bench.z, hw: L.bench.hw, hd: L.bench.hd, vhw: 0.33, vhd: 0.95, h: 1.25 });
  const P = L.autumn.leafPile;
  o.circles.push({ id: 'leafPile', x: P.x, z: P.z, r: P.r + 0.05, rv: P.r - 0.1, h: P.h - 0.12 });
  // the cobweb is strung across the way between the shed's corner and a cane: nobody walks through it
  const W = L.autumn.cobweb;
  o.boxes.push({ id: 'cobweb', x: W.x + 0.02, z: W.z, hw: 0.46, hd: 0.07, vhw: 0.4, vhd: 0.005, h: 1.2 });
  return o;
}

/**
 * WINTER: Summer's map (the garden and the allotments) under the first snow. Spring's trough (frozen), water butt and bench are back;
 * the summer things are put away. Winter's own things are in LAYOUT.winter: the snowman and the bird table are solid; the drift at the
 * foot of the doorstep and the hump of snow over the flagstone are solid only to walking (a cat goes into them in their own scenes).
 */
LAYOUT.winter = {
  phoebus0: { x: 0.75, z: -11.05 }, // on the doorstep, just out of the cat flap
  pip0: { x: -0.35, z: -11.0 },
  drift: { x: -1.05, z: -9.75, r: 0.66, h: 0.5 }, // the deep drift at the foot of the doorstep (Pip's `first`)
  flagMound: { x: -1.5, z: 10.3, r: 0.75, h: 0.16 }, // the snow on the flagstone
  snowman: { x: 2.7, z: 4.4, r: 0.52 },
  birdTable: { x: -2.75, z: -4.6, r: 0.16, h: 1.3, top: 1.18 },
  conker: { x: -5.9, z: -9.12 }, // under the end of the bench, in the last of the leaves
  hollow: { x: -4.32, z: 28.55 }, // the hollow at the side of the compost heap (east side)
  underShed: { x: -2.93, z: 10.95 }, // where he goes under the garden shed (its east side)
  behindButt: { x: 6.55, z: -6.95 }, // in the gap between the water butt and the fence
  icicle: { x: -2.93, y: 1.07, z: 11.3 }, // hanging from the shed window's sill, low enough for a cat on his back legs
};
function buildWinterObstacles() {
  const o = buildSummerObstacles(true);
  const L = LAYOUT;
  const W = L.winter;
  const away = new Set(['sunLounger', 'paddlingPool', 'laundryBasket', 'lawnmower']);
  o.circles = o.circles.filter((c) => !away.has(c.id));
  o.boxes = o.boxes.filter((b) => !away.has(b.id));
  o.circles.push({ id: 'butt', x: L.butt.x, z: L.butt.z, r: L.butt.r, rv: 0.75, h: 2.5 });
  o.boxes.push({ id: 'bench', x: L.bench.x, z: L.bench.z, hw: L.bench.hw, hd: L.bench.hd, vhw: 0.33, vhd: 0.95, h: 1.25 });
  o.boxes.push({ id: 'trough', x: L.trough.x, z: L.trough.z, hw: L.trough.hw, hd: L.trough.hd, vhw: L.trough.hw + 0.05, vhd: L.trough.hd + 0.05, h: 0.46 });
  o.circles.push({ id: 'snowman', x: W.snowman.x, z: W.snowman.z, r: W.snowman.r + 0.06, rv: W.snowman.r, h: 1.55 });
  o.circles.push({ id: 'birdTable', x: W.birdTable.x, z: W.birdTable.z, r: 0.24, rv: 0.07, h: W.birdTable.h });
  o.circles.push({ id: 'drift', x: W.drift.x, z: W.drift.z, r: W.drift.r + 0.05, rv: W.drift.r - 0.1, h: W.drift.h - 0.1 });
  return o;
}

function eveningBoxSolids(which = 'evening') {
  const B = which === 'day' ? { ...LAYOUT.summer.box, ...LAYOUT.summer.dayBox } : LAYOUT.summer.box;
  const pre = which === 'day' ? 'day' : '';
  const t = B.t;
  const mk = (id, x, z, hw, hd, h, y0 = 0) => ({ id: pre + id, x, z, hw, hd, vhw: hw, vhd: hd, h, y0, off: true, walk: false });
  return [
    // (the day box is walked round: its whole footprint is on the nav grids, but it is nothing for the clip checks)
    ...(which === 'day' ? [{ id: 'dayBoxFoot', x: B.x, z: B.z + 0.05, hw: B.w / 2 + 0.06, hd: B.d / 2 + 0.06, vhw: 0, vhd: 0, h: -1 }] : []),
    mk('boxL', B.x - B.w / 2 + t / 2, B.z, t / 2, B.d / 2, B.h),
    // the right wall has a doorway cut low in it (from cutZ0 to the open front, up to cutH): his tail goes out through it
    mk('boxRtop', B.x + B.w / 2 - t / 2, B.z, t / 2, B.d / 2, B.h, B.cutH),
    mk('boxRback', B.x + B.w / 2 - t / 2, B.z + (-B.d / 2 + B.cutZ0) / 2, t / 2, (B.cutZ0 + B.d / 2) / 2, B.cutH),
    mk('boxBack', B.x, B.z - B.d / 2 + t / 2, B.w / 2, t / 2, B.h),
    mk('boxTop', B.x, B.z, B.w / 2, B.d / 2, B.h, B.h - t),
  ];
}

function greenhouseBoxes(A) {
  const G = A.greenhouse;
  const D = A.ghDoor;
  const t = 0.05;
  const gz0 = G.z - G.hd;
  const gz1 = G.z + G.hd;
  const dl = D.x - D.hw;
  const dr = D.x + D.hw;
  const x0 = G.x - G.hw;
  const x1 = G.x + G.hw;
  const mk = (id, x, z, hw, hd, h = 2.1) => ({ id, area: 'allot', x, z, hw: hw + 0.04, hd: hd + 0.04, vhw: hw, vhd: hd, h });
  return [
    mk('ghSouthW', (x0 + dl) / 2, gz0, (dl - x0) / 2, t),
    mk('ghSouthE', (dr + x1) / 2, gz0, (x1 - dr) / 2, t),
    mk('ghNorth', G.x, gz1, G.hw, t),
    mk('ghWest', x0, G.z, t, G.hd),
    mk('ghEast', x1, G.z, t, G.hd),
    // inside: the seed-tray bench along the north wall, and the pot shelf along the west wall (both low enough to hop onto)
    { id: 'ghBench', area: 'allot', x: G.x + 0.2, z: gz1 - 0.42, hw: 1.2, hd: 0.3, vhw: 1.15, vhd: 0.28, h: 0.75 },
    { id: 'ghShelf', area: 'allot', x: x0 + 0.22, z: G.z - 0.1, hw: 0.2, hd: 0.8, vhw: 0.18, vhd: 0.75, h: 1.1 },
  ];
}

/** the part of the full obstacle set one area's Collision and NavGrid use */
export function forArea(o, area, walkOnly = true) {
  const keep = (e) => (e.area || 'garden') === area && (!walkOnly || e.walk !== false);
  return { circles: o.circles.filter(keep), boxes: o.boxes.filter(keep) };
}

/**
 * Named perch points for the garden birds. One bird per perch (owner is set by the flock).
 * Tags: fence, bed (fence beside the daffodils), shed, tree, butt, trough, bench, pot, low.
 */
export function buildPerches() {
  const L = LAYOUT;
  const list = [];
  const add = (id, x, y, z, tags) => list.push({ id, x, y, z, tags, owner: null });
  for (let z = -9; z <= 9.8; z += 1.5) {
    const bed = z > L.bed.z0 && z < L.bed.z1;
    add(`fenceL${z}`, -6.93, 1.74, z, bed ? ['fence', 'bed'] : ['fence']);
    if (Math.abs(z - L.tree.z) > 3.4) add(`fenceR${z}`, 6.93, 1.74, z, ['fence']);
  }
  for (const x of [-1.2, 1.4, 3.6, 5.4]) add(`fenceF${x}`, x, 1.74, 11.93, ['fence']);
  const S = L.shed;
  for (const dz of [-0.9, 0, 0.9]) add(`shed${dz}`, S.x, 3.13, S.z + dz, ['shed']);
  const P = L.tree;
  // perches sit on the top surface of the blossom blobs (the highest blob at that spot)
  const crownTop = (x, z) => {
    let top = 0;
    for (const [bx, by, bz, br] of L.crown) {
      const q = ((x - bx) / br) ** 2 + ((z - bz) / br) ** 2;
      if (q < 1) top = Math.max(top, by + br * 0.85 * Math.sqrt(1 - q));
    }
    return top;
  };
  for (const i of [1, 2, 3, 4, 5]) {
    const [dx, , dz] = L.crown[i];
    add(`tree${dx}`, P.x + dx, crownTop(dx, dz) + 0.02, P.z + dz, ['tree']);
  }
  for (const dx of [-0.4, 0.4]) add(`butt${dx}`, L.butt.x + dx, 2.44, L.butt.z, ['butt']);
  const T = L.trough;
  for (const [dx, dz] of [[-1, -0.55], [-1, 0.55], [1, -0.55], [1, 0.55]]) {
    add(`trough${dx}${dz}`, T.x + dx * T.hw, 0.46, T.z + dz * T.hd, ['trough', 'low']);
  }
  const B = L.bench;
  for (const dz of [-0.55, 0.55]) add(`benchBack${dz}`, B.x - 0.27, 1.23, B.z + dz, ['bench', 'low']);
  add('benchSeat', B.x + 0.05, 0.58, B.z, ['bench', 'low']);
  // (no perches on the flower pots: their collision volume includes the flowers, so a bird on the rim would be 'inside' it)
  return list;
}
