import * as THREE from 'three';
import { GeoBatch, lambert, smoothstep } from '../util/geo.js';
import { LAYOUT as L } from './layout.js';

// A gust runs from the shirt to the towel. The last peg holds, so both
// the swing and the narrowing folds pivot at that point on the cord.
export function hangTowel(scene, line, lineY, material) {
  const x = 5.5, pin = x + 0.184;
  const y = lineY(pin);
  const left = x - 0.184;
  const colours = [];
  const index = [];
  const rows = [0, .025, .06, .21, .235, .318, .34, .5, .66, .682, .765, .79, .94, .97, 1];
  const cols = 12;
  const tint = new THREE.Color();
  function drape(loose, puff) {
    const pos = [];
    for (let j = 0; j < rows.length; j++) {
      const v = rows[j];
      for (let i = 0; i <= cols; i++) {
        const u = i / cols;
        const across = u * .5 - .434;
        const fall = v * .56;
        const fold = Math.sin(u * 16 + v * 1.6);
        const hem = v === 1 && i % 2 === 0 ? .014 : 0;
        const drop = y - lineY(pin + across) + .035 * (u - .87) ** 2 + fall + hem;
        // Loose cloth falls into longer tapered pleats, the lower hem
        // lagging behind the bulge of wind travelling down the towel.
        const wide = 1 - loose * .41 * (1 - v * .5);
        const billow = puff * Math.sin(Math.PI * v * .88) * (.12 + .05 * fold);
        const depth = (.024 + loose * .052) * fold * (.12 + v) + billow;
        pos.push(across * wide + .022 * v * fold, -drop + .1 * v * puff, depth);
        if (!loose && !puff) {
          const stripe = (v >= .235 && v <= .318) || (v >= .682 && v <= .765);
          tint.setHex(stripe ? 0xfff5dc : v === .97 || !i || i === cols ? 0xc4506c : 0xf18ea1);
          tint.multiplyScalar(.95 + .055 * fold - .13 * v);
          colours.push(tint.r, tint.g, tint.b);
          if (j && i) {
            const k = j * (cols + 1) + i;
            index.push(k, k - 1, k - cols - 1, k - 1, k - cols - 2, k - cols - 1);
          }
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setIndex(index);
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return g;
  }
  const geo = drape(0, 0);
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  // Upload these shapes once. Only two weights change while it flaps.
  const keys = [drape(0, 1), drape(1, 0)];
  for (const attr of ['normal', 'position']) geo.morphAttributes[attr] = keys.map(k => k.attributes[attr]);
  material.side = THREE.DoubleSide;
  const towel = new THREE.Mesh(geo, material);
  towel.castShadow = towel.receiveShadow = true;
  towel.position.set(pin, y, L.line.z);
  scene.add(towel);

  function clip(b, px, py, pz) {
    for (const side of [-1, 1]) {
      b.box(.046, .127, .027, 0xffc050, [px, py + .018, pz + side * .021], [side * .115, 0, 0]);
    }
    b.box(.054, .018, .08, 0x805040, [px, py + .014, pz]);
  }
  clip(line, pin, y, L.line.z);
  const wood = new GeoBatch();
  clip(wood, 0, 0, 0);
  const peg = wood.mesh(lambert(), { receive: true });
  scene.add(peg);
  const top = lineY(left);
  const bottom = .046;
  // One short bounce. Keep the peg where it fell for the rest of the day.
  const flight = Math.sqrt(2 * (top - bottom) / 9.81);
  const cloth = { g: towel, x, m: material, pose, peg, swing: 0 };
  function pose(t) {
    const age = Math.max(0, t - .64);
    const loose = smoothstep(0, .44, age);
    const puff = smoothstep(0, .48, t) * (1 - smoothstep(.5, .97, t));
    towel.morphTargetInfluences[0] = puff;
    towel.morphTargetInfluences[1] = loose * (1 - puff);
    cloth.swing = -.72 * puff - .63 * Math.sin(age * 7) * Math.exp(-age * 1.95);
    towel.rotation.z = loose * .58 * (1 - .78 * Math.cos(age * 10.1) * Math.exp(-age * 2.2));
    const air = Math.min(age, flight);
    const bounce = Math.min(Math.max(age - flight, 0), .21);
    peg.position.set(left + .47 * air + bounce * .19,
      top - 4.905 * air * air + 4.905 * bounce * (.21 - bounce),
      L.line.z + .71 * air + bounce * .2);
    peg.rotation.set(.38 * Math.sin(Math.PI * air / flight), 2 * air, 2.5 * Math.PI * air / flight + 1.1 * bounce);
  }
  pose(0);
  return cloth;
}
