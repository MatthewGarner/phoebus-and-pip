import { LAYOUT as L } from '../world/layout.js';

/**
 * Autumn's tappable things (see hotspots.js for the shape). Every id is a `things` entry or a `search` place in story/autumn.js (or a
 * portal, or a dynamic one). The search places are Phoebus's places: Look plays the `search` lines and the staged moment at his empty
 * place (scriptsAutumn.js); the other verbs on them play the chapter's `fallback`.
 */
export function autumnHotspots(game) {
  const S = L.summer;
  const A = L.allot;
  const T = L.autumn;
  const moonAt = (g, out) => (g.autumnGarden && g.autumnGarden.moon.shown() ? out.push(...g.autumnGarden.moon.point()) : 0);
  const list = [
    // ---------------- the garden ----------------
    { id: 'doorstep', label: 'The doorstep', pts: [[-1.15, 0.22, -11.0]], r: 0.5, standR: 1.5, side: [0, 1] },
    { id: 'litWindow', label: 'The lit window', pts: [[2.25, 2.15, -11.9]], r: 0.8, standR: 1.7, side: [0, 1] },
    { id: 'waterButt', label: 'The water butt', pts: [[L.butt.x, 1.4, L.butt.z]], r: 1.0, standR: 2.0 },
    { id: 'puddle', label: 'The puddle', pts: [[T.puddle.x, 0.04, T.puddle.z]], r: 0.6, standR: 0.95, side: [0, 1] },
    { id: 'conker', label: 'A conker', dyn: (g, out) => (g.autumnGarden && g.autumnGarden.conker.onGround() ? out.push(...g.autumnGarden.conker.point()) : 0), r: 0.36, standR: 0.95 },
    { id: 'leafPile', label: 'The leaf pile', pts: [[T.leafPile.x, 0.35, T.leafPile.z]], r: 0.85, standR: 1.45 },
    { id: 'cobweb', label: 'The cobweb', pts: [[T.cobweb.x, T.cobweb.y, T.cobweb.z]], r: 0.42, standR: 1.05, side: [1, -0.4] },
    { id: 'sprinkler', label: 'The sprinkler', pts: [[L.sprinkler.x, 0.4, L.sprinkler.z]], r: 0.5, standR: 1.75 },
    { id: 'flagstone', label: 'The warm flagstone', pts: [[-0.75, 0.1, 10.9]], r: 0.6, standR: 0.0, kind: 'ground' },
    { id: 'bench', label: 'The bench', pts: [[L.bench.x, 0.9, L.bench.z]], r: 0.9, standR: 1.2, side: [1, 0] },
    { id: 'box', label: 'The cardboard box', pts: [[S.dayBox.x, 0.65, S.dayBox.z + 0.35]], r: 0.8, standR: 1.55, side: [0, 1] },
    { id: 'laundryBasket', label: 'The laundry basket', pts: [[S.laundryBasket.x, 0.45, S.laundryBasket.z]], r: 0.65, standR: 1.6 },
    { id: 'moon', label: 'The moon', dyn: moonAt, r: 1.6, standR: 0, here: true },
    { id: 'misterMouse', label: 'Mister Mouse', dyn: (g, out) => (g.props.mouse.state === 'down' && g.state.flags.pipCarriesMouse ? out.push(g.props.mouse.group.position.x, 0.12, g.props.mouse.group.position.z) : 0), r: 0.4, standR: 1.0 },
    { id: 'knothole', label: 'The hole in the fence', pts: [[L.hole.x, 0.35, 11.96]], r: 0.5, standR: 1.1, inward: true, portal: 'allot', enabled: (g) => g.portalsOpen },
    // ---------------- the allotments ----------------
    { id: 'knothole', label: 'The hole back to the garden', area: 'allot', pts: [[L.hole.x, 0.35, 12.04]], r: 0.5, standR: 1.1, inward: true, portal: 'garden', enabled: (g) => g.portalsOpen },
    { id: 'shedDoor', label: 'The other shed', area: 'allot', pts: [[A.shedDoor.x, 1.05, A.shedDoor.z]], r: 1.45,
      standR: 1.06, side: [0, -1], portal: 'shedDoor', enabled: g => g.player === g.pip && !g.state.flags.shedReached },
    { id: 'greenhouse', label: 'The greenhouse', area: 'allot', pts: [[A.ghDoor.x, 0.9, A.ghDoor.z - 0.1]], r: 1.1, standR: 1.25, side: [0, -1] },
    { id: 'compostHeap', label: 'The compost heap', area: 'allot', pts: [[A.compost.x, 0.8, A.compost.z]], r: 1.2, standR: 1.95, side: [1, 0] },
    { id: 'henRun', label: 'The hens', area: 'allot', pts: [[A.henRun.x, 0.5, A.henRun.z]], r: 1.6, standR: 2.1, side: [0, -1] },
    { id: 'scarecrow', label: 'The scarecrow', area: 'allot', pts: [[A.scarecrow.x, 1.3, A.scarecrow.z]], r: 0.9, standR: 1.6, side: [0, -1] },
    { id: 'catmintPatch', label: 'The catmint', area: 'allot', pts: [[A.catmint.x, 0.2, A.catmint.z]], r: 0.9, standR: 0, kind: 'ground' },
    { id: 'moon', label: 'The moon', area: 'allot', dyn: moonAt, r: 1.6, standR: 0, here: true },
    // (the opening, played as Phoebus: the shelf in its square of sun, seen through the open door; one tap, like the hole)
    { id: 'shelf', label: 'The shelf', area: 'allot', pts: [[T.shelf.x, T.shelf.y + 0.12, T.shelf.z]], r: 0.55, standR: 1.9, side: [0, -1], portal: 'shelf', enabled: (g) => g.player === g.phoebus && g.allot.shed.doorOpen > 1 },
    { id: 'misterMouse', label: 'Mister Mouse', area: 'allot', dyn: (g, out) => (g.props.mouse.state === 'down' && g.state.flags.pipCarriesMouse ? out.push(g.props.mouse.group.position.x, 0.12, g.props.mouse.group.position.z) : 0), r: 0.4, standR: 1.0 },
  ];
  return list;
}
