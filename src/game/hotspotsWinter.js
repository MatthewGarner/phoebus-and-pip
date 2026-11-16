import { LAYOUT as L } from '../world/layout.js';

/** the places he can test for Conker's nest (story/winter.js `spots`): each is a hotspot during the hunt; Sit tests it */
export const SPOT_IDS = ['underShed', 'behindButt', 'greenhouse', 'compostHeap'];

/**
 * Winter's tappable things (see hotspots.js for the shape). Every id is a `things` entry in story/winter.js, a place in its `spots`
 * (only while the hunt is on), or a portal. The snow is everywhere: it has a few ground points on the open lawn and in the allotments.
 */
export function winterHotspots(game) {
  const S = L.summer;
  const A = L.allot;
  const W = L.winter;
  const WG = () => game.winterGarden;
  const hunting = (g) => !!g.winterHunt;
  const list = [
    // ---------------- the garden ----------------
    { id: 'snow', label: 'The snow', pts: [[-0.9, 0.05, -6.2], [1.3, 0.05, 7.0], [-3.9, 0.05, 1.6], [4.2, 0.05, -1.4]], r: 0.55, standR: 0.0, kind: 'ground' },
    { id: 'snowman', label: 'The snowman', pts: [[W.snowman.x, 1.0, W.snowman.z]], r: 0.75, standR: 1.35 },
    { id: 'frozenTrough', label: 'The trough', pts: [[L.trough.x - 0.25, 0.42, L.trough.z + 0.45]], r: 0.6, standR: 1.25, side: [-1, 0] },
    { id: 'sprinkler', label: 'The sprinkler', pts: [[L.sprinkler.x, 0.32, L.sprinkler.z]], r: 0.5, standR: 1.45 },
    { id: 'bench', label: 'The bench', pts: [[L.bench.x, 0.85, L.bench.z + 0.35]], r: 0.8, standR: 1.2, side: [1, 0] },
    { id: 'birdTable', label: 'The bird table', pts: [[W.birdTable.x, 1.2, W.birdTable.z]], r: 0.45, standR: 1.15 },
    { id: 'pawprints', label: 'The pawprints', dyn: (g, out) => {
      const p = WG() && WG().on ? WG().prints.pair() : null;
      if (p && p.z < 11.8) out.push(p.x, 0.04, p.z);
    }, r: 0.45, standR: 0.95 },
    { id: 'icicle', label: 'The icicle', pts: [[W.icicle.x, W.icicle.y - 0.25, W.icicle.z]], r: 0.32, standR: 0.95, side: [1, 0] },
    { id: 'box', label: 'The cardboard box', pts: [[S.dayBox.x, 0.65, S.dayBox.z + 0.35]], r: 0.8, standR: 1.55, side: [0, 1] },
    { id: 'blanketBed', label: 'The fluffy bed', pts: [[0, 0.32, -11.86]], r: 0.45, standR: 1.05, side: [0, 1] },
    { id: 'conker', label: 'Conker', dyn: (g, out) => {
      const c = WG() && WG().on ? WG().conker : null;
      if (c && c.group.visible && g.winterConkerMet && c.area === g.area) out.push(c.pos.x, c.y + 0.14, c.pos.z);
    }, r: 0.32, standR: 0.95 },
    { id: 'knothole', label: 'The hole in the fence', pts: [[L.hole.x, 0.35, 11.96]], r: 0.5, standR: 1.1, inward: true, portal: 'allot', enabled: (g) => g.portalsOpen },
    // the hunt: the places under the snow he can test (garden)
    { id: 'underShed', label: 'Under the shed', pts: [[W.underShed.x - 0.75, 0.15, L.shed.z - L.shed.hd - 0.05]], r: 0.5, standR: 1.1, side: [0, -1], enabled: hunting },
    { id: 'behindButt', label: 'Behind the water butt', pts: [[W.behindButt.x, 0.4, W.behindButt.z + 0.85]], r: 0.45, standR: 1.0, side: [0, 1], enabled: hunting },
    // ---------------- the allotments ----------------
    { id: 'knothole', label: 'The hole back to the garden', area: 'allot', pts: [[L.hole.x, 0.35, 12.04]], r: 0.5, standR: 1.1, inward: true, portal: 'garden', enabled: (g) => g.portalsOpen },
    { id: 'snow', label: 'The snow', area: 'allot', pts: [[1.8, 0.05, 18.8], [-2.4, 0.05, 21.2], [3.4, 0.05, 27.6]], r: 0.55, standR: 0.0, kind: 'ground' },
    { id: 'greenhouse', label: 'The greenhouse', area: 'allot', pts: [[A.ghDoor.x, 0.9, A.ghDoor.z - 0.1]], r: 1.1, standR: 1.25, side: [0, -1], enabled: hunting },
    { id: 'compostHeap', label: 'The compost heap', area: 'allot', pts: [[A.compost.x, 0.8, A.compost.z]], r: 1.1, standR: 1.95, side: [1, 0], enabled: hunting },
    { id: 'pawprints', label: 'The pawprints', area: 'allot', dyn: (g, out) => {
      const p = WG() && WG().on ? WG().prints.pair() : null;
      if (p && p.z > 12.3) out.push(p.x, 0.04, p.z);
    }, r: 0.45, standR: 0.95 },
    { id: 'conker', label: 'Conker', area: 'allot', dyn: (g, out) => {
      const c = WG() && WG().on ? WG().conker : null;
      if (c && c.group.visible && g.winterConkerMet && c.area === 'allot') out.push(c.pos.x, c.y + 0.14, c.pos.z);
    }, r: 0.32, standR: 0.95 },
  ];
  return list;
}
