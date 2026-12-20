import { LAYOUT as L } from '../world/layout.js';

/**
 * Summer's tappable things (see hotspots.js for the shape). `area: 'allot'` ones only exist while the cats are in the
 * allotments. Every id here has an entry in story/summerPlay.js `things` (or is a dynamic/portal entry); anything without
 * a staged script in scripts.js plays the default scenes.
 */
export function summerHotspots(game) {
  const S = L.summer;
  const A = L.allot;
  const list = [
    // ---------------- the garden ----------------
    { id: 'bench', label: 'Bench', pts: [[L.bench.x, 0.9, L.bench.z]], r: 0.9, standR: 1.15, side: [1, 0] },
    { id: 'laundryBasket', label: 'Laundry basket', pts: [[S.laundryBasket.x, 0.4, S.laundryBasket.z]], r: 0.65, standR: 1.45 },
    { id: 'sunLounger', label: 'Sun lounger', pts: [[S.lounger.x, 0.55, S.lounger.z]], r: 1.15, standR: 1.6 },
    { id: 'lollyStick', label: 'Something pale', pts: [[S.lollyStick.x, 0.05, S.lollyStick.z]], r: 0.34, standR: 1.45, side: [0, -1], enabled: (g) => !g.state.flags.pipCarriesStick },
    { id: 'paddlingPool', label: 'Paddling pool', pts: [[S.pool.x, 0.3, S.pool.z]], r: 1.35, standR: 2.25 },
    { id: 'lawnmower', label: 'The Roarer', pts: [[S.mower.x, 0.55, S.mower.z]], r: 0.9, standR: 1.75 },
    { id: 'hose', label: 'Hose', hose: true, r: 0.5, standR: 0, kind: 'ground', enabled: (g) => g.sprinkler.on || g.sprinkler.level > 0.05 },
    { id: 'knothole', label: 'The hole in the fence', pts: [[L.hole.x, 0.35, 11.96]], r: 0.5, standR: 1.1, inward: true, portal: 'allot', enabled: (g) => g.portalsOpen },
    { id: 'cardboardBox', label: 'The cardboard box', pts: [[S.dayBox.x, 0.65, S.dayBox.z + 0.35]], r: 0.8, standR: 1.5, enabled: (g) => !!(g.summerGarden.eveningProps.day && g.summerGarden.eveningProps.day.visible) },
    { id: 'misterMouse', label: 'Mister Mouse', dyn: (g, out) => (g.props.mouse.state === 'down' && g.state.flags.pipCarriesMouse ? out.push(g.props.mouse.group.position.x, 0.12, g.props.mouse.group.position.z) : 0), r: 0.4, standR: 1.1 },
    // the tree beat (mode 'tree'): the branch Pip is to come down to next, a big soft target
    { id: 'treeBranch', label: 'The next branch', tapOnly: true, dyn: (g, out) => (g.treeBeat && g.treeBeat.dot ? out.push(g.treeBeat.dot.x, g.treeBeat.dot.y, g.treeBeat.dot.z) : 0), r: 0.9, standR: 0, enabled: (g) => g.mode === 'tree' && !!g.treeBeat && g.treeBeat.awaiting },
    // ---------------- the allotments ----------------
    { id: 'knothole', label: 'The hole back to the garden', area: 'allot', pts: [[L.hole.x, 0.35, 12.04]], r: 0.5, standR: 1.1, inward: true, portal: 'garden', enabled: (g) => g.portalsOpen },
    { id: 'cabbage', label: 'Cabbage', area: 'allot', pts: game.allot.cabbages.map((c) => [c.x, 0.22, c.z]), r: 0.3, standR: 1.25, dotRange: 3.4 },
    { id: 'marrow', label: 'The enormous marrow', area: 'allot', pts: [[A.marrow.x, 0.5, A.marrow.z]], r: 1.0, standR: 1.8 },
    { id: 'beanPoles', label: 'Bean rows', area: 'allot', pts: A.beans.map((b) => [b.x, 1.0, b.z]), r: 0.8, standR: 1.5 },
    { id: 'rhubarb', label: 'Rhubarb', area: 'allot', pts: A.rhubarb.map((b) => [b.x, 0.6, b.z]), r: 0.8, standR: 1.45 },
    { id: 'greenhouse', label: 'Greenhouse', area: 'allot', pts: [[A.greenhouse.x, 1.0, A.greenhouse.z - 0.3]], r: 1.15, standR: 0, kind: 'ground' },
    { id: 'compostHeap', label: 'Compost heap', area: 'allot', pts: [[A.compost.x, 0.9, A.compost.z]], r: 1.2, standR: 2.0, side: [1, 0] },
    { id: 'scarecrow', label: 'Scarecrow', area: 'allot', pts: [[A.scarecrow.x, 1.3, A.scarecrow.z]], r: 0.9, standR: 1.6 },
    { id: 'henRun', label: 'Hens', area: 'allot', pts: [[A.henRun.x, 0.4, A.henRun.z]], r: 1.9, standR: 3.5, side: [0, -1] },
    { id: 'deckchair', label: 'Deckchair', area: 'allot', pts: [[A.deckchair.x, 0.4, A.deckchair.z]], r: 0.85, standR: 1.65 },
    { id: 'strawberryNet', label: 'Strawberry net', area: 'allot', pts: [[A.strawberry.x, 0.5, A.strawberry.z]], r: 1.3, standR: 2.25, side: [0, -1] },
    { id: 'waterTank', label: 'Water tank', area: 'allot', pts: [[A.tank.x, 0.8, A.tank.z]], r: 0.9, standR: 1.6, side: [-1, 0] },
    { id: 'allotmentShed', label: 'The other shed', area: 'allot', pts: [[A.shed.x, 1.1, A.shed.z - 1.0]], r: 1.4, standR: 2.05, side: [0, -1] },
    { id: 'catmintPatch', label: 'Catmint', area: 'allot', pts: [[A.catmint.x, 0.2, A.catmint.z]], r: 0.9, standR: 0, kind: 'ground' },
    { id: 'beehive', label: 'Beehive', area: 'allot', pts: [[A.beehive.x, 0.6, A.beehive.z]], r: 0.8, standR: 2.6 },
  ];
  return list;
}
