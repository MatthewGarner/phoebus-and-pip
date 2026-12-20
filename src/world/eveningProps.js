import * as THREE from 'three';
import { GeoBatch, lambert, unit } from '../util/geo.js';
import { LAYOUT as L } from './layout.js';
import { rod } from './art.js';
import { setSolidsOff } from '../game/volumes.js';

const B = L.summer.box;
const PL = L.summer.pile;

/**
 * Summer's evening props (beats 6 to 8): the cardboard box that Pip arrived in, lying on its side by the back door with its open front toward
 * the garden (a cat can sit in it, face to the room, tail out on the ground), and a small recycling pile beside it: a stack of flattened
 * boxes, a bundle of newspapers with string, two bottles. `show(on)` puts them there (and switches the box's walls on for the clip checks).
 */
export function buildEveningProps(parent) {
  const root = new THREE.Group();
  root.name = 'eveningProps';
  root.visible = false;
  parent.add(root);
  const mat = lambert();
  const CARD = 0xcaa06a;
  const CARD_D = 0xa88150;
  const INNER = 0x93703f;
  // ---- the box (built at (cx, cz): by the back door in the evening, over by the house wall in the day) ----
  const boxAt = (cx, cz, parentG) => {
    const b = new GeoBatch();
    const t = B.t;
    // outer faces (corrugated cardboard, rounded edges), then a darker lining just inside so the inside reads as the inside
    b.rbox(t, B.h, B.d, CARD, [cx - B.w / 2 + t / 2, B.h / 2, cz], undefined, undefined, 0.012);
    // the right wall: with a doorway cut low in it (a cat-sized hole: the edge of the cut is a little ragged)
    const wz0 = cz - B.d / 2;
    const wz1 = cz + B.d / 2;
    const hz0 = cz + B.cutZ0;
    const hz1 = wz1;
    const wx = cx + B.w / 2 - t / 2;
    b.rbox(t, B.h - B.cutH, B.d, CARD, [wx, B.cutH + (B.h - B.cutH) / 2, cz], undefined, undefined, 0.012);
    b.rbox(t, B.cutH, hz0 - wz0, CARD, [wx, B.cutH / 2, (wz0 + hz0) / 2], undefined, undefined, 0.012);
    b.box(t + 0.004, 0.012, hz1 - hz0, CARD_D, [wx, B.cutH, (hz0 + hz1) / 2]); // the cut edge along the top of the doorway
    b.rbox(B.w, B.h, t, CARD_D, [cx, B.h / 2, cz - B.d / 2 + t / 2], undefined, undefined, 0.012);
    b.rbox(B.w, t, B.d, CARD, [cx, B.h - t / 2, cz], undefined, undefined, 0.012);
    b.rbox(B.w - 2 * t, t, B.d - t, INNER, [cx, t / 2, cz + t / 2], undefined, undefined, 0.01); // the floor
    // inner lining
    b.box(0.006, B.h - 2 * t, B.d - t, INNER, [cx - B.w / 2 + t + 0.003, B.h / 2, cz + t / 2]);
    // The dark lining follows the same two panels as the collision shape.
    // A full sheet here used to close the opening round his tail.
    const liningX = wx - t / 2 - 0.003;
    b.box(0.006, B.h - B.cutH - t, B.d - t, INNER, [liningX, (B.h + B.cutH - t) / 2, cz + t / 2]);
    b.box(0.006, B.cutH - t, hz0 - wz0 - t, INNER, [liningX, (B.cutH + t) / 2, (hz0 + wz0 + t) / 2]);
    b.box(B.w - 2 * t, B.h - 2 * t, 0.006, INNER, [cx, B.h / 2, cz - B.d / 2 + t + 0.003]);
    b.box(B.w - 2 * t, 0.006, B.d - t, INNER, [cx, B.h - t - 0.003, cz + t / 2]);
    // brown tape down the top and the front edge, a printed arrow and a label
    b.box(0.1, 0.004, B.d + 0.002, 0xb98f4e, [cx, B.h + 0.001, cz]);
    b.box(B.w * 0.5, B.h * 0.14, 0.004, 0xf3ede0, [cx - 0.18, B.h * 0.5, cz - B.d / 2 - 0.001]); // a label on the back (never seen from the front)
    // side flaps curling out at the front corners
    b.rbox(0.28, 0.025, 0.4, CARD_D, [cx - B.w / 2 - 0.06, 0.2, cz + B.d / 2 + 0.17], [0, -0.55, 1.45], undefined, 0.008);
    parentG.add(b.mesh(mat, { cast: true, receive: true }));
    // Score the lid at the actual lip. Keep the fold shallow enough to see
    // both ears when he turns to Pip, including the tip of a swivelling ear.
    const fb = new GeoBatch();
    const pitch = 0.14;
    const lip = 0.33;
    const centre = [0, -Math.sin(pitch) * lip / 2, Math.cos(pitch) * lip / 2];
    fb.rbox(B.w - 0.02, 0.026, lip, CARD, centre, [pitch, 0, 0], undefined, 0.009);
    fb.box(0.1, 0.004, lip, 0xb98f4e, [0, centre[1] + 0.014, centre[2]], [pitch, 0, 0]);
    fb.rbox(B.w - 0.024, 0.019, 0.008, CARD_D, [0, centre[1] * 2, centre[2] * 2], [pitch, 0, 0], undefined, 0.003);
    const lid = fb.mesh(mat, { cast: true, receive: true });
    lid.position.set(cx, B.h - 0.014, wz1 - 0.006);
    parentG.add(lid);

    // A short loose flap at paw height. The day-box pat swings it about
    // the bottom fold, beside the doorway rather than across the cat.
    const tab = new GeoBatch();
    tab.rbox(0.32, 0.018, 0.28, CARD_D, [0.15, 0.072, 0.118], [-0.55, 0, 0], undefined, 0.008);
    const flap = new THREE.Group();
    flap.position.set(cx - B.w / 2 + 0.01, t - 0.01, wz1 - 0.005);
    flap.add(tab.mesh(mat, { cast: true, receive: true }));
    parentG.add(flap);
    return flap;
  };
  boxAt(B.x, B.z, root);
  const day = new THREE.Group();
  day.name = 'dayBox';
  day.visible = false;
  parent.add(day);
  day.userData.flap = boxAt(L.summer.dayBox.x, L.summer.dayBox.z, day);
  // ---- the recycling: flattened boxes, a bundle of newspapers, two bottles ----
  {
    const b = new GeoBatch();
    const x = PL.x;
    const z = PL.z;
    b.rbox(0.95, 0.05, 0.7, CARD, [x, 0.03, z], [0, 0.35, 0], undefined, 0.012);
    b.rbox(0.9, 0.05, 0.62, CARD_D, [x + 0.04, 0.08, z - 0.02], [0, 0.55, 0.02], undefined, 0.012);
    b.rbox(0.7, 0.04, 0.5, CARD, [x - 0.03, 0.125, z + 0.02], [0, 0.2, -0.015], undefined, 0.01);
    // papers, tied with string
    b.rbox(0.42, 0.13, 0.3, 0xe8e2d0, [x + 0.62, 0.065, z + 0.35], [0, -0.3, 0], undefined, 0.012);
    b.box(0.43, 0.012, 0.03, 0x8a6a40, [x + 0.62, 0.133, z + 0.35], [0, -0.3, 0]);
    b.box(0.03, 0.14, 0.31, 0x8a6a40, [x + 0.62, 0.066, z + 0.35], [0, -0.3, 0]);
    // bottles
    for (const [dx, dz, col, h] of [[0.5, -0.42, 0x4f9a63, 0.3], [0.68, -0.5, 0xd9e6ea, 0.26]]) {
      b.add(new THREE.CylinderGeometry(0.052, 0.054, h * 0.7, 12), col, [x + dx, h * 0.35, z + dz]);
      b.add(unit.sphereLo, col, [x + dx, h * 0.7, z + dz], [0, 0, 0], [0.052, 0.05, 0.052]);
      b.add(new THREE.CylinderGeometry(0.022, 0.03, h * 0.3, 10), col, [x + dx, h * 0.85, z + dz]);
      b.add(new THREE.CylinderGeometry(0.026, 0.026, 0.02, 10), 0xd8d8d8, [x + dx, h * 1.0, z + dz]);
    }
    rod(b, [x + 0.2, 0.15, z - 0.2], [x + 0.35, 0.18, z - 0.35], 0.006, 0x8a6a40, 4);
    root.add(b.mesh(mat, { cast: true, receive: true }));
  }
  return {
    root,
    day,
    show(on) {
      root.visible = on;
      setSolidsOff(['boxL', 'boxRtop', 'boxRback', 'boxBack', 'boxTop'], !on);
    },
    /** the box in the day, by the house wall (Summer before the evening) */
    showDay(on) {
      day.visible = on;
      setSolidsOff(['dayboxL', 'dayboxRtop', 'dayboxRback', 'dayboxBack', 'dayboxTop'], !on);
    },
  };
}
