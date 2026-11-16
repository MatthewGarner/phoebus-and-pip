import * as THREE from 'three';
import { GeoBatch, lambert, unit, cyl, smoothstep as sm, smoothGeo } from '../util/geo.js';
import { markingMaterial } from './markings.js';

const TAIL_SEGS = 6;
const _c1 = new THREE.Color();
const _c2 = new THREE.Color();

/** Smooth, pointed-but-soft ear: a teardrop with real thickness. */
function earGeometry(W, H, T) {
  const g = unit.sphereMid.clone();
  const pa = g.getAttribute('position');
  for (let i = 0; i < pa.count; i++) {
    const x = pa.getX(i);
    const y = pa.getY(i);
    const z = pa.getZ(i);
    const t = (y + 1) / 2; // 0 base .. 1 tip
    const taper = Math.pow(1 - t, 0.75);
    pa.setXYZ(i, x * W * taper, t * H, z * T * (0.35 + 0.65 * taper));
  }
  return smoothGeo(g);
}

/**
 * One procedural cat for both Phoebus and Pip. Everything organic is a dense, smoothly shaded
 * ellipsoid / tapered tube; markings are vertex colours with soft, deliberate boundaries.
 *
 * root -> tilt -> torso -> { body, neck -> head -> {headMesh, jaw, ears, eyes{ball,pupil,lid}, whiskers}, legs[4], tail[N] }
 */
export function buildCat(app) {
  const d = app.dims;
  const c = app.colors;
  const m = app.markings;
  const sh = app.shapes;
  const L = d.legLen;
  const { bodyW: bw, bodyH: bh, bodyL: bl, headR: hr } = d;

  const material = lambert();
  const lidMat = new THREE.MeshBasicMaterial({ color: c.lid, side: THREE.DoubleSide });
  const root = new THREE.Group();
  const tilt = new THREE.Group();
  const torso = new THREE.Group();
  root.add(tilt);
  tilt.add(torso);
  torso.position.set(0, L, -0.62 * bl);

  const shadowed = (mesh) => {
    mesh.castShadow = true;
    return mesh;
  };
  const col = (hex) => _c1.set(hex);
  const mix = (a, b, t) => _c2.copy(a).lerp(b, t);
  const white = new THREE.Color(c.white);
  const fur = new THREE.Color(c.fur);
  const furLight = new THREE.Color(c.furLight);
  const stripe = new THREE.Color(c.stripe || c.fur);
  const outc = new THREE.Color();

  // ---- body (+ bib, belly) ----
  const bodyZ = 0.62 * bl;
  const bb = new GeoBatch();
  bb.addFn(
    unit.sphereHi,
    (x, y, z) => {
      // fur gets a touch lighter on the back so the form reads
      outc.copy(fur).lerp(furLight, sm(-0.2, 0.9, y) * 0.9);
      if (m.bib) {
        const front = sm(0.3, 0.78, z);
        const low = sm(sh.bibTopY, -0.25, y);
        const wide = 1 - sm(sh.bibWidth * 0.7, sh.bibWidth * 1.15, Math.abs(x));
        const belly = sm(-0.5, -0.9, y) * sm(-0.5, 0.35, z) * (1 - sm(0.3, 0.6, Math.abs(x)));
        outc.lerp(white, Math.max(front * low * wide, belly * 0.9));
      }
      if (m.stripes) {
        const dx = Math.min(Math.abs(x - 0.45), Math.abs(x + 0.45), Math.abs(x));
        outc.lerp(stripe, (1 - sm(0.04, 0.12, dx)) * sm(0.55, 0.9, y) * 0.9);
      }
      return outc;
    },
    [0, bh * 0.7, bodyZ],
    [0, 0, 0],
    [bw, bh, bl]
  );
  // haunches (same smooth fur, blended into the body)
  for (const s of [-1, 1]) {
    bb.add(unit.sphereMid, c.fur, [s * bw * 0.55, bh * 0.45, bodyZ - bl * 0.5], [0, 0, 0], [bw * 0.62, bh * 0.78, bl * 0.4]);
  }
  const body = shadowed(bb.mesh(material));
  torso.add(body);

  // ---- neck + head ----
  const neck = new THREE.Group();
  neck.position.set(0, bh * 1.0, bodyZ + bl * 0.88);
  torso.add(neck);
  const head = new THREE.Group();
  neck.add(head);
  const hs = d.headSquash;
  const fz = hr * 0.3;
  // the skull: fur only in the vertex colours; the markings (blaze, white muzzle, tabby stripes) are painted per pixel by its own
  // material (cats/markings.js), so their edges are smooth curves however close the camera comes
  const headC = [0, 0, hr * 0.3];
  const headS = [hr * hs[0], hr * hs[1], hr * hs[2]];
  const hb = new GeoBatch();
  hb.addFn(unit.sphereHi, (x, y) => outc.copy(fur).lerp(furLight, sm(0, 0.9, y) * 0.8), headC, [0, 0, 0], headS);
  const headMesh = shadowed(hb.mesh(markingMaterial(app, 'head', headC, headS, material)));
  head.add(headMesh);
  // soft cheek ruffs (blended into the head), the inside of the mouth, the nose: the ordinary material
  const hb2 = new GeoBatch();
  for (const s of [-1, 1]) hb2.add(unit.sphereMid, c.fur, [s * hr * 0.6, -hr * 0.22, hr * 0.2], [0, 0, 0], [hr * 0.42, hr * 0.38, hr * 0.42]);
  hb2.add(unit.sphereLo, c.mouth, [0, -hr * 0.47, fz + hr * 0.62], [0, 0, 0], [hr * 0.2, hr * 0.07, hr * 0.2]); // seen when the jaw drops
  hb2.add(unit.sphereLo, c.nose, [0, -hr * 0.1, fz + hr * 1.02], [0, 0, 0], [hr * 0.1, hr * 0.07, hr * 0.065]);
  headMesh.add(shadowed(hb2.mesh(material)));

  // lower jaw (opens when the cat speaks); carries the chin patch
  const jaw = new THREE.Group();
  jaw.position.set(0, -hr * 0.4, fz + hr * 0.35);
  // (white; the chin patch is painted per pixel, as the face markings are)
  const jawC = [0, -hr * 0.18, hr * 0.23];
  const jawS = [hr * 0.28, hr * 0.2, hr * 0.28];
  const jb = new GeoBatch();
  jb.addFn(unit.sphereMid, () => outc.copy(white), jawC, [0, 0, 0], jawS);
  jaw.add(jb.mesh(markingMaterial(app, 'jaw', jawC, jawS, material)));
  head.add(jaw);

  // the inside of the mouth: dark rose with a tongue, shown only when the jaw is dropped wide (a meow, the Dinner Song)
  const maw = new THREE.Group();
  maw.position.set(0, -hr * 0.46, fz + hr * 0.56);
  maw.visible = false;
  const mwb = new GeoBatch();
  mwb.add(unit.sphereMid, 0x4d1a28, [0, 0, 0], [0, 0, 0], [hr * 0.34, hr * 0.34, hr * 0.36]);
  mwb.add(unit.sphereLo, 0xe5808f, [0, -hr * 0.1, hr * 0.06], [0, 0, 0], [hr * 0.2, hr * 0.09, hr * 0.27]);
  maw.add(mwb.mesh(material));
  head.add(maw);

  // ears (pivot at base): soft teardrops with thickness
  const ears = [];
  const earOuter = earGeometry(d.earW, d.earH, d.earW * 0.5);
  const earInner = earGeometry(d.earW * 0.62, d.earH * 0.78, d.earW * 0.3);
  for (const s of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(s * hr * 0.58, hr * 0.62, hr * 0.2);
    pivot.rotation.z = -s * 0.28;
    pivot.rotation.x = -0.12;
    const eb = new GeoBatch();
    eb.add(earOuter, c.fur, [0, -d.earH * 0.05, 0]);
    eb.add(earInner, c.innerEar, [0, d.earH * 0.02, d.earW * 0.2]);
    pivot.add(eb.mesh(material));
    head.add(pivot);
    ears.push(pivot);
  }

  // eyes: ball (iris) + pupil + closed-eye line
  const eyes = [];
  const er = d.eyeR;
  for (const s of [-1, 1]) {
    const eg = new THREE.Group();
    eg.position.set(s * hr * 0.42, hr * 0.14, fz + hr * 0.84);
    eg.rotation.y = s * 0.25;
    const ballB = new GeoBatch();
    const pupB = new GeoBatch();
    if (d.eyeStyle === 'slit') {
      ballB.add(unit.sphereMid, c.eye, [0, 0, 0], [0, 0, 0], [er * 1.15, er * 1.1, er * 0.5]);
      ballB.add(unit.sphereLo, c.highlight, [er * 0.35, er * 0.4, er * 0.5], [0, 0, 0], [er * 0.2, er * 0.2, er * 0.15]);
      pupB.add(unit.sphereMid, c.pupil, [0, 0, er * 0.3], [0, 0, 0], [er * 0.34, er * 0.95, er * 0.3]);
    } else {
      // a kitten's big round eye, built like his: a thin dark rim, a warm amber-brown iris that is darker at the top and lighter low
      // down (where light pools in an eye), a big soft pupil, and catchlights painted flush on the surface (see below)
      const top = _c1.setHex(c.iris).clone();
      const low = _c2.setHex(c.irisLow || c.iris).clone();
      // (the rim only a hair wider than the iris and set back behind it: a fine line at the edge, never a dark band round the eye)
      ballB.add(unit.sphereMid, c.rim || c.eye, [0, 0, -er * 0.07], [0, 0, 0], [er * 1.08, er * 1.15, er * 0.46]);
      ballB.addFn(unit.sphereMid, (x, y, z, o) => o.copy(top).lerp(low, sm(0.35, -0.85, y)), [0, 0, 0], [0, 0, 0], [er * 1.05, er * 1.12, er * 0.52]);
      pupB.add(unit.sphereMid, c.eye, [0, er * 0.03, er * 0.2], [0, 0, 0], [er * 0.68, er * 0.78, er * 0.33]);
    }
    const ball = ballB.mesh(material);
    const pupil = pupB.mesh(material);
    eg.add(ball, pupil);
    if (d.eyeStyle !== 'slit') {
      // the catchlights: two flat, unlit discs lying just on the front of the eye (a big one up and out, a small one low and in), so
      // they read as light in the eye rather than beads stuck to it, and stay clean in any light; they hide with the ball
      const hb = new GeoBatch();
      const onSurf = (x, y) => er * 0.52 * Math.sqrt(Math.max(0, 1 - (x / (er * 1.05)) ** 2 - (y / (er * 1.12)) ** 2)) + er * 0.06;
      const big = [er * 0.34, er * 0.4]; // (the same place in both eyes, as his are: one light)
      const sml = [-er * 0.3, -er * 0.4];
      hb.add(unit.sphereMid, c.highlight, [big[0], big[1], onSurf(big[0], big[1])], [0, 0, 0], [er * 0.27, er * 0.25, er * 0.02]);
      hb.add(unit.sphereMid, c.highlight, [sml[0], sml[1], onSurf(sml[0], sml[1])], [0, 0, 0], [er * 0.11, er * 0.1, er * 0.02]);
      const hl = hb.mesh(new THREE.MeshBasicMaterial({ vertexColors: true, color: 0xf2ede6 }));
      ball.add(hl);
    }
    const lid = new THREE.Mesh(new THREE.TorusGeometry(er * 0.95, er * 0.2, 6, 14, Math.PI), lidMat);
    lid.rotation.z = Math.PI;
    lid.position.set(0, er * 0.15, er * 0.2);
    lid.visible = false;
    eg.add(lid);
    head.add(eg);
    eyes.push({ group: eg, ball, pupil, lid, side: s });
  }

  // whiskers (thick enough not to shimmer)
  const wb = new GeoBatch();
  for (const s of [-1, 1]) {
    for (const k of [-1, 0, 1]) {
      wb.box(hr * 0.85, 0.011, 0.011, c.whisker, [s * hr * 0.7, -hr * 0.22 + k * hr * 0.08, fz + hr * 0.74], [0, s * -0.55, k * s * 0.18]);
    }
  }
  head.add(wb.mesh(material));

  // ---- legs: smooth tapered limbs with rounded paws; socks are a soft gradient ----
  const legs = [];
  const legX = bw * 0.62;
  const frontZ = bl * 1.24;
  const legDefs = [
    { x: -legX, z: frontZ, front: true },
    { x: legX, z: frontZ, front: true },
    { x: -legX, z: 0, front: false },
    { x: legX, z: 0, front: false },
  ];
  const legGeo = new THREE.CylinderGeometry(1, 0.82, 1, 14, 10);
  const r = d.legR;
  const band = sh.legBand; // a black ring across one white sock (Phoebus's left forelimb)
  legDefs.forEach((def, li) => (def.band = !!band && band.leg === li));
  for (const def of legDefs) {
    const sockH = def.band ? sh.sockHeight + 0.14 : sh.sockHeight; // the banded sock is taller so white shows above and below the ring
    const piv = new THREE.Group();
    piv.position.set(def.x, 0, def.z);
    const lb = new GeoBatch();
    lb.addFn(
      legGeo,
      (x, y) => {
        outc.copy(fur);
        if (m.socks) outc.lerp(col(c.paw), 1 - sm(-0.5 + sockH - 0.08, -0.5 + sockH + 0.1, y));
        if (def.band) {
          const f = y + 0.5;
          const bm = sm(band.y - band.w - 0.035, band.y - band.w + 0.035, f) * (1 - sm(band.y + band.w - 0.035, band.y + band.w + 0.035, f));
          outc.lerp(col(c.fur), bm);
        }
        return outc;
      },
      [0, -L / 2, 0],
      [0, 0, 0],
      [r * 1.05, L, r * 1.05]
    );
    lb.addFn(unit.sphereMid, () => outc.set(m.socks ? c.paw : c.fur), [0, -L + r * 0.45, r * 0.55], [0, 0, 0], [r * 1.25, r * 0.7, r * 1.7]);
    if (def.front) lb.add(unit.sphereMid, c.fur, [0, -L * 0.06, -r * 0.1], [0, 0, 0], [r * 1.75, L * 0.3, r * 1.9]); // shoulder blends the limb into the chest
    if (!def.front) lb.add(unit.sphereMid, c.fur, [0, -L * 0.1, -r * 0.2], [0, 0, 0], [r * 1.7, L * 0.38, r * 2.4]);
    piv.add(shadowed(lb.mesh(material)));
    if (def.front) {
      // toes: four small beans at the front of the paw, hidden until they spread (making biscuits)
      const toes = new THREE.Group();
      const beans = [];
      for (let k = 0; k < 4; k++) {
        const tb = new GeoBatch();
        tb.add(unit.sphereMid, m.socks ? c.paw : c.fur, [0, 0, 0], [0, 0, 0], [r * 0.36, r * 0.32, r * 0.4]);
        const bean = tb.mesh(material);
        toes.add(bean);
        beans.push(bean);
      }
      toes.userData.beans = beans;
      toes.position.set(0, -L + r * 0.42, r * 1.2);
      toes.visible = false;
      piv.add(toes);
      piv.userData.toes = toes;
    }
    torso.add(piv);
    legs.push(piv);
  }

  // ---- tail: a smooth tapered tube made of short overlapping capsules (curves without kinks) ----
  const tail = [];
  const segLen = d.tailLen / TAIL_SEGS;
  let parent = new THREE.Group();
  parent.position.set(0, bh * 1.0, -bl * 0.3);
  torso.add(parent);
  for (let i = 0; i < TAIL_SEGS; i++) {
    const r0 = d.tailR * (1 - (i / TAIL_SEGS) * 0.55);
    const r1 = d.tailR * (1 - ((i + 1) / TAIL_SEGS) * 0.55);
    const tb = new GeoBatch();
    const ringCol = m.tailStripes && i % 2 === 1 ? c.stripe : c.fur;
    tb.add(new THREE.CylinderGeometry(r1, r0, segLen * 1.02, 12, 1), ringCol, [0, segLen / 2, 0]);
    tb.add(unit.sphereMid, ringCol, [0, segLen, 0], [0, 0, 0], [r1 * 1.02, r1 * 1.02, r1 * 1.02]);
    const seg = new THREE.Group();
    seg.add(shadowed(tb.mesh(material)));
    parent.add(seg);
    tail.push(seg);
    const next = new THREE.Group();
    next.position.y = segLen;
    seg.add(next);
    parent = next;
  }

  return { root, tilt, torso, body, neck, head, headMesh, jaw, maw, ears, eyes, legs, tail, material, dims: d };
}
