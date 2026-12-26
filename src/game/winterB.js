import * as THREE from 'three';
import * as story from '../story/winter.js';
import * as tenderStory from '../story/tender.js';
import { state, recordChoice, leadingStyle } from './state.js';
import { LAYOUT as L } from '../world/layout.js';
import { snd } from './sound.js';
import { angDiff, clamp, GeoBatch, lambert, cyl } from '../util/geo.js';
import { SOLIDS, catSpheres, settleContact, separate3D } from './volumes.js';
import { CHAPTERS } from '../chapters/index.js';
import { foundTitles } from './register.js';
import { createLastPage, createFinalCard } from '../ui/lastPage.js';
import { wintrise } from '../world/winterGarden.js';

const PI = Math.PI;
const A = L.allot;
const W = L.winter;
const C = A.compost;
const HO = L.hole;
const F = L.flagstone;
const sm = (u) => u * u * (3 - 2 * u);

/** the nest: in the hollow at the side of the heap, the blanket bunched round it */
export const NEST = { x: -4.02, z: 28.42 };

/**
 * WINTER, stage B: from the blanket to the end of the game. Beats (save / resume points, chapterWinter's numbering goes on):
 *   5 `blanket`: the intro at the heap; the choice; the fluffy bed (the biscuits, tender.payoffs.winterBiscuits); the outcome by the
 *     style chosen; the carry down the garden; `nest`, `mouse` (if she has Mister Mouse), and her blink for Conker (tender.blink.winter.conker)
 *   6 `duet`: a fork on a tin; the Dinner Song together, all the way up the garden; a light next door; the human at the door
 *   7 `bed`: indoors, the hall, at night (tender.payoffs.winterPurr after the scratching). No control.
 *   8 `finalEntries`: the Register's last page writes itself in
 *   9 `coda`: spring again, ten o'clock, the sunbeam; `common`; the variant by Pip's leading style
 *  10 the end card (the game's own)
 *
 * THE CARRY (house to heap). It is played as a few short scripted shots, not walked by the player: the blanket's two ends are in two
 * mouths and a tap-to-walk Phoebus would be either a tug of war with Pip's AI or a slow walk the length of both areas with nothing to do.
 * Each style's outcome line is its own shot down the white garden (the long line it draws; Pip running with it and him towed behind on
 * his bottom; the pace one gets its wordless carry after his last lie-down), then one shot through the hole and one up to the hollow.
 */
export function createWinterB(g, api) {
  const { phoebus, pip, ui, cam } = g;
  const dlg = ui.dialogue;
  const Hm = g.human;
  const WG = () => g.winterGarden;
  const K = () => g.winterGarden.conker;
  const hall = () => g.winterHall;
  const bl = () => g.blanket;
  const B = { tinTap: 0 };
  // (built once for the whole game, however many times the chapter is started)
  if (!g._winterUI) {
    const parent = ui.bookBtn.parentNode;
    const page0 = createLastPage(parent, g);
    const final0 = createFinalCard(parent);
    // (anything that ends the card's life: a chapter starting, Play again, a debug skip)
    const hideEnd0 = ui.hideEndCard;
    ui.hideEndCard = () => {
      hideEnd0();
      final0.hide();
      page0.hide();
    };
    final0.onAgain = () => g.startChapter('spring');
    final0.onChapter = (id) => g.startChapter(id);
    g._winterUI = { page: page0, final: final0 };
  }
  const page = g._winterUI.page;
  const final = g._winterUI.final;
  B.page = page;
  B.final = final;

  // ------------------------------------------------------------------------------------------------ helpers
  const _v = new THREE.Vector3();
  const _d = new THREE.Vector3();
  const mouth = (cat, fwd = 0.03, dy = -0.02) => {
    g.stage.mouthOf(cat, _v, _d);
    return { x: _v.x + _d.x * fwd, y: _v.y + dy, z: _v.z + _d.z * fwd };
  };
  const headOf = (cat) => {
    cat.root.updateMatrixWorld(true);
    return cat.rig.head.getWorldPosition(new THREE.Vector3());
  };
  const shot = (pos, look, who = () => [phoebus, pip], o = {}) => {
    const snap = o.snap ?? true;
    cam.setShot({ pos, look, rate: 2.2, fit: () => who().filter((q) => q && q.root.visible), ...o, snap });
    if (snap) cam.insertHold = g.time + 0.12;
  };
  const turnTo = async (cat, hd, W0) => {
    cat.face(hd);
    for (let k = 0; k < 40 && Math.abs(angDiff(cat.heading, hd)) > 0.07; k++) await W0(g.wait(0.05));
  };
  /** run fn(u) for `sec` of game time (u 0..1), one call a frame */
  const run = (sec, fn) => {
    const t0 = g.time;
    return g.waitFor(() => {
      const u = Math.min(1, (g.time - t0) / sec);
      fn(u);
      return u >= 1;
    });
  };
  const cats = () => [phoebus, pip];
  /** a look at the other cat: the head goes part of the way (k), the rest is in the eyes, so the face stays to the camera */
  const lookPart = (cat, other, k = 0.4, pitch = 0.05) => {
    const yaw = Math.atan2(other.pos.x - cat.pos.x, other.pos.z - cat.pos.z);
    let d = yaw - cat.heading;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    cat.lookTarget = null;
    cat.look(Math.max(-1.2, Math.min(1.2, d * k)), -(pitch));
  };
  /** face `at`, turned a share `k` of the way toward the camera's spot `cp` (stage blocking: both faces are seen) */
  const faceCheat = (cat, at, cp, k = 0.45) => {
    const toA = Math.atan2(at.x - cat.pos.x, at.z - cat.pos.z);
    const toC = Math.atan2(cp.x - cat.pos.x, cp.z - cat.pos.z);
    let d = toC - toA;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    cat.heading = cat.faceTarget = toA + d * k;
  };
  /** the garden birds off the ground near where a shot will be (nothing big and black at the lens) */
  const clearBirds = (x, z, r = 3.2) => {
    for (const b of g.birds.birds) if (b.state !== 'flying' && !b.tame && Math.hypot(b.pos.x - x, b.pos.z - z) < r) b.scare(phoebus);
  };
  const reset = (c) => {
    c.cancelTask();
    c.mode = 'stand';
    c.look(0, 0);
    c.lookTarget = null;
    c.anim.lean = 0;
    c.anim.headLean = 0;
    c.anim.eyesShut = 0;
    c.anim.dive = 0;
    c.anim.listen = 0;
    c.anim.knead = 0;
    c.anim.action = null;
    c.anim.tailLay = null;
    c.anim.hindReach = null;
    c.anim.oneEye = null;
    c.anim.flopSide = 1;
    c.anim.flopCurl = 0;
    c.supportY = null;
    c.airY = 0;
    c.tiltX = 0;
    c.collide = true;
    c.root.visible = true;
    c.visibleScale = 1;
    c.fwd = 0;
  };
  /** turn round three times on the spot and lie down (the way he always does: a tight little circle, the nose following the tail) */
  async function threeTurns(cat, W0, { lap = 1.1, r = 0.06, then = 'curl' } = {}) {
    cat.mode = 'stand';
    const cx = cat.pos.x;
    const cz = cat.pos.z;
    const h0 = cat.heading;
    await W0(run(lap * 3, (u) => {
      const a = h0 + sm(u) * PI * 6;
      cat.heading = cat.faceTarget = a;
      // (round a small circle: the body walks it, the head leads)
      cat.pos.x = cx + Math.sin(a - PI / 2) * r - Math.sin(h0 - PI / 2) * r;
      cat.pos.z = cz + Math.cos(a - PI / 2) * r - Math.cos(h0 - PI / 2) * r;
      cat.fwd = 0.35;
    }));
    cat.fwd = 0;
    cat.pos.x = cx;
    cat.pos.z = cz;
    cat.heading = cat.faceTarget = h0;
    if (then) {
      snd.sfx('sit', { volume: 0.45, pitch: 0.9 });
      cat.mode = then;
    }
  }
  function pipSong(dur, volume = .9) {
    pip.express('proud');
    const singing = pip.play('song', { variant: 'pip', dur });
    snd.sfx('dinnerSongPip', { volume, pan: g.panOf ? g.panOf(pip.pos.x, 0.5, pip.pos.z) : 0 });
    g.stage.songPuffs(pip, null, .75);
    return singing;
  }

  // Summer's lesson comes back in the way Pip takes over. Even a little
  // mew from Phoebus (or no touch at all) is enough to get her started.
  async function startDuet(W0) {
    const learned = g.habits.lesson('song');
    let answer;
    async function join(held, wobble) {
      const full = held >= 1;
      const delay = learned === 'ahead' ? .15 : learned === 'pace' ? (full ? 1.35 : .7) : .5;
      pip.anim.listen = 1;
      lookPart(pip, phoebus, .45);
      await W0(g.wait(delay));
      pip.anim.listen = 0;
      pip.look(0, -.1);
      pip.anim.wobble = learned === 'ahead' || wobble ? .6 : 0;
      await W0(pipSong(3.15, learned === 'pace' ? .72 : .9));
      pip.anim.wobble = 0;
    }
    await W0(g.toys.song({
      hint: story.hints.duet, shot: false, fullAt: 1, idleEnd: 8,
      onSing(held, wobble) { answer = join(held, wobble); },
    }));
    lookPart(phoebus, pip, .45);
    phoebus.express('fond');
    await W0(answer);
    phoebus.look(0, -.1);
  }

  /** both voices, the Dinner Song, through the cue system (mouth and sound together) */
  function duetOnce(dur = 2.9) {
    phoebus.express('proud');
    const a = phoebus.play('song', { dur });
    snd.sfx('dinnerSong', { pan: g.panOf ? g.panOf(phoebus.pos.x, 0.5, phoebus.pos.z) : 0 });
    g.stage.songPuffs(phoebus);
    return Promise.all([a, pipSong(dur + .25)]);
  }

  // ------------------------------------------------------------------------------------------------ the light of the day
  /** Winter's daylight back (a resume, or the start of stage B) */
  function daylight() {
    g.dressing.dress('winter');
    g.houseLights && g.houseLights(0);
    nextDoor.lit(0);
    g.world.beamK = 1;
    WG().prints.mesh.material.color.setRGB(1, 1, 1);
    D0.sunI = null;
  }
  /** the end of the afternoon (the duet): the sun nearly gone, the snow blue, the windows warm. k 0..1 */
  const D0 = { sunI: null };
  function dusk(k) {
    const Lt = g.lighting;
    const s = Lt.season;
    if (D0.sunI === null) {
      D0.sunI = s.sunI;
      D0.hemiI = s.hemiI;
      D0.sun = s.sun.clone();
      D0.hemi = s.hemi.clone();
      D0.fog = s.fog.clone();
    }
    s.sunI = D0.sunI * (1 - 0.62 * k);
    s.hemiI = D0.hemiI * (1 - 0.3 * k);
    s.sun.copy(D0.sun).lerp(new THREE.Color(0xffa070), k);
    s.hemi.copy(D0.hemi).lerp(new THREE.Color(0x8fa2d8), k);
    s.fog.copy(D0.fog).lerp(new THREE.Color(0x8e98c4), k);
    Lt.warm(s.k);
    Lt.cloudTint.setHex(0xf2f2f6).lerp(new THREE.Color(0xe8acad), k);
    const top = new THREE.Color(0x7ea6d1).lerp(new THREE.Color(0x3e5a94), k);
    const hor = new THREE.Color(0xf4e8e0).lerp(new THREE.Color(0xe8a890), k);
    Lt.setSky(hor.getHex(), top.getHex());
    g.houseLights && g.houseLights(Math.min(1, k * 1.3));
    // (the prints darken with the snow: in the blue of the evening they must still read as two lines of feet)
    WG().prints.mesh.material.color.setRGB(1 - 0.45 * k, 1 - 0.42 * k, 1 - 0.3 * k);
  }

  // ------------------------------------------------------------------------------------------------ next door (a house over the right-hand fence)
  const nextDoor = (g._nextDoor ||= (() => {
    const root = new THREE.Group();
    root.name = 'nextDoor';
    WG().root.add(root); // (Winter only)
    const tex = (() => {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 256;
      const x = c.getContext('2d');
      x.fillStyle = '#a5523e';
      x.fillRect(0, 0, 256, 256);
      for (let r = 0; r < 32; r++) for (let k = 0; k < 9; k++) {
        const off = (r % 2) * 14;
        const v = (Math.random() - 0.5) * 22;
        x.fillStyle = `rgb(${172 + v},${88 + v * 0.6},${66 + v * 0.5})`;
        x.fillRect(k * 28 + off - 14, r * 8 + 1, 26, 6);
      }
      const t = new THREE.CanvasTexture(c);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(3, 3);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    })();
    const wall = new THREE.MeshLambertMaterial({ map: tex });
    // the gable end of the house next door, side-on to the garden, its roof showing over the fence
    const x0 = 7.6;
    const body = new THREE.Mesh(new THREE.BoxGeometry(5.0, 4.4, 6.5), wall);
    body.position.set(x0 + 2.5, 2.2, -7.6);
    body.castShadow = true;
    body.receiveShadow = true;
    root.add(body);
    const roofM = new THREE.MeshLambertMaterial({ color: 0x5a5f6e });
    wintrise(wall, { amount: 0.6 }); // (the snow lies on its sills and its roof, as it does on everything)
    wintrise(roofM);
    const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 3.7, 2.2, 4, 1), roofM);
    roof.rotation.y = PI / 4;
    roof.scale.set(1, 1, 1.25);
    roof.position.set(x0 + 2.5, 5.5, -7.6);
    root.add(roof);
    // snow along the roof's eaves and on the ridge (the shader puts snow on top: the roof is wintrised with the garden)
    // its windows: two on the garden side, upstairs and down; the upstairs one is the one that lights
    const glassOff = new THREE.Color(0x2a3248);
    const glassOn = new THREE.Color(0xffd894);
    const casing = new GeoBatch();
    const chimney = x0+1.48;
    casing.box(.92,1.66,.82,0xb36043,[chimney,5.46,-8.68]);
    casing.box(1.04,.14,.94,0xf2ece4,[chimney,6.31,-8.68]);
    for(const z of [-8.89,-8.47])
      casing.add(cyl(.14,.16,.4,9),0x984c35,[chimney,6.55,z]);
    casing.box(.2,.2,6.67,0x414856,[x0-.06,4.34,-7.6]);
    casing.box(.29,.08,6.79,0xf1f2ff,[x0-.085,4.47,-7.6]);
    casing.box(.108,4.38,.12,0x515464,[x0-.06,2.19,-4.81]);
    const winMats = [];
    for (const [y, z] of [[3.1, -6.3], [1.3, -6.3], [3.1, -9.0]]) {
      casing.box(.06,1,.86,0xf0ece4,[x0-.03,y,z]);
      casing.box(.18,.1,1.04,0xf8f3ed,[x0-.09,y-.54,z]);
      for (let k=-3;k<=3;k++)
        casing.box(.09,.15,.134,0xc08265,[x0-.05,y+.58,z+k*.14],[k*.047,0,0]);
      const m = new THREE.MeshBasicMaterial({ color: glassOff.clone() });
      const gl = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.86), m);
      gl.rotation.y = -PI / 2;
      gl.position.set(x0 - 0.065, y, z);
      root.add(gl);
      casing.box(.02,.86,.03,0xf0ece4,[x0-.07,y,z]);
      casing.box(.025,.04,.72,0xf0ece4,[x0-.07,y+.046,z]);
      winMats.push(m);
    }
    root.add(casing.mesh(lambert(),{receive:true}));
    const glowTex = (() => {
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const x = c.getContext('2d');
      const gr = x.createRadialGradient(32, 32, 2, 32, 32, 31);
      gr.addColorStop(0, 'rgba(255,214,150,0.8)');
      gr.addColorStop(1, 'rgba(255,190,120,0)');
      x.fillStyle = gr;
      x.fillRect(0, 0, 64, 64);
      return new THREE.CanvasTexture(c);
    })();
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
    halo.scale.set(2.2, 2.2, 1);
    halo.position.set(x0 - 0.3, 3.1, -6.3);
    root.add(halo);
    return {
      root,
      winAt: { x: x0, y: 3.1, z: -6.3 },
      lit(k) {
        winMats[0].color.copy(glassOff).lerp(glassOn, k);
        winMats[1].color.copy(glassOff).lerp(glassOn, k * 0.25);
        halo.material.opacity = 0.7 * k;
      },
    };
  })());
  B.nextDoor = nextDoor;

  // ------------------------------------------------------------------------------------------------ the blanket's set-ups
  const gardenGround = (x, z) => g.world.heightAt(x, z) + (z < 12 ? 0.002 : 0.008);
  const catCols = () => {
    const out = [];
    const sp = [];
    for (const c of cats()) {
      if (!c.root.visible) continue;
      c.root.updateMatrixWorld(true);
      catSpheres(c, sp);
      for (const s of sp) if (s.kind !== 'tail') out.push({ x: s.x, y: s.y, z: s.z, r: s.r * 0.92 });
    }
    return out;
  };
  /** the blanket in the fluffy bed, in the hall: draped over the rim and the cushion, the way it always lies */
  function blanketInBed() {
    const b = bl();
    const H = hall();
    b.unpinAll();
    b.ground = (x, z) => H.bed.groundAt(x, z);
    b.colliders = () => H.bed.colliders(); // (not the cats: a cat lying on it would push it out from under herself)
    b.groundLift = 0.01;
    b.trailOn = false;
    b.show(true);
    b.layFlat(H.bed.x + 0.05, H.bed.top + 0.42, H.bed.z - 0.02, 0.3, { rumple: 0.07 });
    b.settle(2.6);
    b.running = true;
  }
  /** the nest: bunched up in the hollow, a ring of it round where he will sit */
  const nestCols = (withConker) => {
    const out = [];
    // (a soft ring, the blanket's edge rolled up all round: the bowl he sleeps in)
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * PI * 2;
      out.push({ x: NEST.x + Math.cos(a) * 0.3, y: 0.06, z: NEST.z + Math.sin(a) * 0.3, r: 0.11 });
    }
    if (withConker) {
      const k = K();
      out.push({ x: k.pos.x, y: k.y + 0.13, z: k.pos.z, r: 0.15 });
    }
    return out;
  };
  function blanketInNest(settle = true) {
    const b = bl();
    b.unpinAll();
    b.ground = gardenGround;
    b.groundLift = 0.012;
    b.colliders = () => nestCols(!!B.conkerInNest); // (the cats sit beside it, not on it: they are kept off it by the blocking)
    b.trailOn = false;
    b.show(true);
    // (folded double, toward the path: the fold comes over from the heap's side, so none of it is under the heap's boards)
    b.layFlat(NEST.x + 0.05, 0.42, NEST.z, -PI / 2 + 0.3, { scale: 0.7, rumple: 0.06 });
    // (its middle pressed down into the hollow, where he will lie: the rest falls over the ring into a bowl)
    const mid = b.id((b.nx - 1) >> 1, (b.nz - 1) >> 1);
    b.pin(mid, () => ({ x: NEST.x, y: gardenGround(NEST.x, NEST.z) + 0.012, z: NEST.z }));
    if (settle) b.settle(2.5);
    b.running = true;
  }

  // ------------------------------------------------------------------------------------------------ Mister Mouse (if she has him)
  const mouse = () => g.props.mouse;
  const hasMouse = () => !!state.flags.pipCarriesMouse;
  /** while the blanket is carried he rides on it (her mouth is full); `where` () => {x,y,z,heading} or null to give him back */
  function mouseRide(where) {
    if (!hasMouse()) return;
    const m = mouse();
    if (!where) {
      g.moments.mouseHold = false;
      B.mouseAt = null;
      return;
    }
    g.moments.mouseHold = true;
    if (m.group.parent !== g.scene) g.scene.attach(m.group);
    m.group.visible = true;
    m.state = 'down';
    B.mouseAt = where;
  }

  // ------------------------------------------------------------------------------------------------ per frame
  B.update = (dt) => {
    if (B.mouseAt) {
      const p = B.mouseAt();
      if (p) {
        const mg = mouse().group;
        mg.position.set(p.x, p.y, p.z);
        mg.rotation.set(0, p.heading ?? 0, 0);
      }
    }
    // the tin, tapped with a fork: it jumps in the hand on each tap
    if (B.tinTap > 0) {
      B.tinTap = Math.max(0, B.tinTap - dt * 6);
      Hm.tin.rotation.z += Math.sin(B.tinTap * 9) * 0.25 * B.tinTap;
      Hm.tin.position.y += 0.02 * B.tinTap;
    }
  };

  // ==============================================================================================================================
  // RUN (from the seam: everyone where `claimed` left them)
  // ==============================================================================================================================
  let runIdAt = 0;
  B.run = async (W0, startBeat, seam) => {
    runIdAt = seam.runId();
    B.seam = seam;
    if (startBeat <= 5) await blanket(W0, startBeat);
    if (startBeat <= 6) await duet(W0, startBeat);
    if (startBeat <= 7) await bed(W0, startBeat);
    if (startBeat <= 8) await finalEntries(W0, startBeat);
    if (startBeat <= 9) await coda(W0, startBeat);
    await endCard(W0, startBeat);
  };
  B.stop = () => {
    B.apartAnchor = null;
    B.apartOff = false;
    hallLight(0);
    for (const id of ['fenceF', 'compost']) {
      const o = g.world.occluders.find((q) => q.id === id);
      if (o) o.disabled = false;
    }
    if (B.robinHold) B.robinHold.tame = false;
    B.robinHold = null;
    B.mouseAt = null;
    B.purrOn = false;
    if (hall().on) hall().leave();
    bl().show(false);
    bl().showTrail(false);
    page.hide();
  };

  // ==============================================================================================================================
  // BEAT 5: the blanket
  // ==============================================================================================================================
  async function blanket(W0, startBeat) {
    const S = B.seam;
    g.save.beat(5);
    state.beat = '5 blanket';
    S.takeControl();
    daylight();
    bl().show(false);
    bl().clearTrail();
    bl().showTrail(true);
    g.noSeparate = false;
    // (the seam has placed them: Phoebus on the heap, Pip at its foot by the hollow, Conker in it)
    const k = K();
    const occ = g.world.occluders.find((o) => o.id === 'compost');
    if (occ) occ.disabled = true;
    // (she comes round to the east side of the hollow, level with him, so that the camera, south of them, has both faces: his three
    // quarters from up on the heap, hers turned up to him; the hedgehog in his hollow between them, low)
    pip.setPos(-3.42, 28.95, -PI / 2 - 0.8);
    pip.mode = 'sit';
    phoebus.heading = phoebus.faceTarget = PI / 2 + 0.55;
    phoebus.lookAtPoint(pip.pos.x, pip.pos.z, 0.5);
    pip.look(-0.35, -0.4); // (up at him, her face still to us: the eyes do the rest)
    pip.express('proud');
    const heapShot = () => shot([C.x + 1.05, 0.95, C.z - 3.35], [C.x + 1.05, 0.62, C.z - 0.2], () => [phoebus, pip, k.asCat]);
    heapShot();
    cam.snap();
    ui.fade(0, 1200);
    await W0(g.wait(1.3));
    await S.playLines(W0, story.blanket.intro, {
      0: async () => {
        pip.express('curious');
        pip.anim.headLean = 0.18;
        await g.wait(0.8);
        pip.anim.headLean = 0;
      },
      1: async () => {
        // the softest thing in the world: close on him; he looks away up the garden, to the house, and his eyes go soft
        S.shotOn(phoebus, { dist: 2.2, side: 0.45, h: 0.45, lookDy: -0.05 });
        phoebus.express('fond');
        phoebus.lookTarget = null;
        phoebus.look(0.55, -0.15);
        await g.wait(1.2);
        phoebus.anim.eyesShut = 0.45;
        await g.wait(1.2);
        phoebus.anim.eyesShut = 0;
      },
    });
    // the choice (Phoebus answers her)
    heapShot();
    phoebus.lookAtPoint(pip.pos.x, pip.pos.z, 0.5);
    phoebus.look(0, 0);
    phoebus.lookAtPoint(pip.pos.x, pip.pos.z, 0.5);
    const opts = story.blanket.options;
    const idx = await W0(dlg.choose(opts));
    const opt = opts[idx];
    recordChoice('blanket', opt.style);
    B.choice = opt.style;
    state.flags.blanketStyle = opt.style;
    dlg.hide();
    if (g.save) g.save.write();
    await W0(ui.fade(1, 700));
    await W0(g.wait(0.75));

    // ---- the fluffy bed, in the hall (the afternoon light through the door's glass): the blanket, and her paws ----
    const H = hall();
    H.enter(false);
    g.setArea('garden');
    for (const c of cats()) reset(c);
    phoebus.collide = false;
    pip.collide = false;
    g.noSeparate = true;
    blanketInBed();
    // she is in the bed, on the blanket, kneading it; he sits beside the bed, watching
    const bed = H.bed;
    // (she is in the front half of the bed; he sits beside it, level with her: each turned half toward the other and half toward us,
    // so that looking at each other they are both three-quarters to the camera, and neither is ever in front of the other)
    pip.setPos(bed.x - 0.15, bed.z + 0.22, 0.75);
    pip.supportY = bed.top + 0.04;
    pip.mode = 'stand';
    phoebus.setPos(bed.x + 1.32, bed.z + 0.25, -0.8);
    phoebus.mode = 'sit';
    const bedTwo = () => shot([bed.x + 0.58, 1.05, bed.z + 1.75], [bed.x + 0.58, 0.6, bed.z + 0.22], cats); // (a little above: the blanket in the bed is seen, not just its rim)
    bedTwo();
    cam.snap();
    if (hasMouse()) mouseRide(() => ({ x: bed.x - 0.42, y: bed.top + 0.15, z: bed.z - 0.2, heading: 0.8 }));
    ui.fade(0, 900);
    await W0(g.wait(1.0));
    await S.playLines(W0, tenderStory.payoffs.winterBiscuits, {
      0: async () => {
        // Pip pushes her paws into the blanket, one and then the other, one last time (eyes shut, slow)
        pip.mode = 'lie';
        pip.anim.knead = 1;
        pip.anim.kneadRate = 0.85;
        pip.anim.eyesShut = 0.9;
        pip.express('content');
        await g.wait(3.2);
      },
      1: async () => {
        pip.anim.eyesShut = 0.2;
        lookPart(pip, phoebus, 0.55, -0.12);
        pip.express('curious');
        await g.wait(0.6);
      },
      2: async () => {
        phoebus.express('fond');
        lookPart(phoebus, pip, 0.55, 0.15);
        await g.wait(0.6);
        phoebus.anim.slowBlink();
        pip.anim.eyesShut = 0.85;
        await g.wait(1.2);
      },
    });
    dlg.hide();
    pip.anim.knead = 0;
    pip.anim.eyesShut = 0;

    // ---- the outcome, staged as it is written ----
    const st = opt.style;
    if (st === 'pace') {
      await paceOutcome(W0, opt.outcome);
      await W0(carryShot(W0, 'pace', null));
    } else {
      await W0(ui.fade(1, 600));
      await W0(carryShot(W0, st, opt.outcome));
    }
    // ---- to the heap: through the hole, and up to the hollow ----
    await toTheNest(W0);
    await nest(W0);
  }

  /** "Give me a moment with it first. ...All right.": he lies on it one last time, turns round three times, gets up */
  async function paceOutcome(W0, lines) {
    const S = B.seam;
    const bed = hall().bed;
    const two = () => shot([bed.x + 0.15, 0.95, bed.z + 2.15], [bed.x - 0.02, 0.35, bed.z], cats);
    await S.playLines(W0, lines, {
      0: async () => {
        // she gets out of his way; he gets in, on to it
        pip.mode = 'stand';
        pip.supportY = null;
        await pip.goTo(bed.x - 1.38, bed.z - 0.1, { ghost: true, speed: 1.0, tol: 0.05 }); // (clear of the rim)
        faceCheat(pip, { x: bed.x, z: bed.z }, { x: bed.x + 0.15, z: bed.z + 2.15 }, 0.45); // (watching him, her face to us)
        pip.mode = 'sit';
        two();
        phoebus.mode = 'stand';
        await phoebus.goTo(bed.x + 1.3, bed.z + 0.25, { ghost: true, speed: 0.9, tol: 0.05 });
        phoebus.faceToward(bed.x, bed.z);
        await g.wait(0.2);
        // (over the rim and in)
        await S.hop(phoebus, bed.x + 0.05, bed.z + 0.02, bed.top + 0.06, { dur: 0.8, arc: 0.3 });
        phoebus.supportY = bed.top + 0.06;
        await g.wait(0.3);
        // three times round, exactly as he always does, and down
        await threeTurns(phoebus, (p) => p, { lap: 1.05, r: 0.05, then: 'curl' });
        phoebus.express('content');
        phoebus.anim.eyesShut = 0.85;
        await g.wait(1.8);
        // and up again
        phoebus.anim.eyesShut = 0;
        phoebus.mode = 'stand';
        await g.wait(0.8);
      },
      1: async () => {
        // It was a very good blanket. It still is. It's just going to be somewhere else. (close, on him, looking down at it)
        S.shotOn(phoebus, { dist: 2.0, side: -0.45, h: 0.6, lookDy: -0.1 }); // (from the side away from her: she is not between)
        phoebus.look(0, 0.5);
        phoebus.express('fond');
        await g.wait(1.4);
        phoebus.anim.slowBlink();
        await g.wait(0.6);
      },
    });
    dlg.hide();
    await W0(ui.fade(1, 700));
  }

  /**
   * The carry, down the white garden (a shot, its own line): beside, one at each end, the line it draws; ahead, she runs with the heavy
   * end and he is towed along behind his own blanket, sitting; pace (no line), the two of them carrying it, slowly.
   */
  async function carryShot(W0, st, lines) {
    const S = B.seam;
    const H = hall();
    H.leave();
    daylight();
    g.setArea('garden');
    cam.setStage('summer');
    for (const c of cats()) reset(c);
    phoebus.collide = false;
    pip.collide = false;
    g.noSeparate = true;
    const b = bl();
    b.unpinAll();
    b.ground = gardenGround;
    b.groundLift = 0.012;
    b.colliders = catCols;
    b.trailOn = false;
    b.show(true);
    b.clearTrail();
    b.showTrail(true);
    // the cat flap is still swinging: they have just come through it with it
    g.world.flap.v = (g.world.flap.v || 0) + 3;
    const x0 = 0.3;
    const z0 = -9.3;
    let pathP;
    let pathQ;
    if (st === 'ahead') {
      // she has the heavy end (the front edge, both corners bunched in her mouth) and runs; he has the light end and sits on it, towed
      pip.setPos(x0 - 0.1, z0 + 1.15, 0);
      phoebus.setPos(x0, z0 - 0.4, 0);
      phoebus.mode = 'sit';
      b.layFlat(x0, gardenGround(x0, z0) + 0.02, z0 + 0.4, 0, { scale: 0.95 });
      b.pin(b.corner('sw'), () => mouth(pip, 0.02, -0.03));
      b.pin(b.corner('se'), () => mouth(pip, 0.04, -0.01));
      b.pin(b.corner('n'), () => mouth(phoebus));
    } else {
      // one at each end of the front edge, side by side, the rest of it trailing on the snow between and behind them
      pip.setPos(x0 - 0.62, z0 + 0.6, 0);
      phoebus.setPos(x0 + 0.62, z0 + 0.6, 0);
      b.layFlat(x0, gardenGround(x0, z0) + 0.02, z0 - 0.0, 0, { scale: 1 });
      b.pin(b.corner('sw'), () => mouth(pip));
      b.pin(b.corner('se'), () => mouth(phoebus));
    }
    b.settle(0.6);
    b.running = true;
    b.trailOn = true;
    if (hasMouse()) mouseRide(() => {
      const c = b.centre();
      return { x: c.x, y: c.y + 0.11, z: c.z, heading: 0 };
    });
    // the shot: from down the garden, low, looking back up at them coming (both faces, the blanket between and behind them, the
    // line it is drawing); it backs away down the garden in front of them and rises, so the line shows all the way to the door
    const camPath =
      st === 'ahead'
        ? (u) => ({ pos: [x0 + 2.5, 0.95 + 0.35 * u, z0 + 2.4 + 6.4 * u], look: [x0 - 0.2, 0.35, z0 + 1.0 + 6.0 * u] }) // (alongside, a little ahead: her running, him towed)
        : (u) => ({ pos: [x0 - 1.2 - 0.3 * u, 1.05 + 1.25 * u, z0 + 3.6 + 5.2 * u], look: [x0 - 0.1, 0.3, z0 + 0.4 + 3.6 * u] });
    for (let u = 0; u <= 1; u += 0.25) clearBirds(camPath(u).pos[0], camPath(u).pos[2]);
    {
      const p0 = camPath(0);
      const p1 = camPath(1);
      cam.setShot({ pos: p0.pos, look: p0.look, pos2: p1.pos, look2: p1.look, dur: st === 'pace' ? 7.5 : st === 'ahead' ? 5.5 : 9.5, rate: 9, snap: true, fit: () => cats() });
      cam.insertHold = g.time + 0.12; // (the frame of the cut, while the camera lands)
      cam.snap();
    }
    ui.fade(0, 700);
    const go = async () => {
      if (st === 'ahead') {
        // she runs; he is towed along behind, sitting, sliding, the blanket taut between them
        pip.express('happy');
        phoebus.express('stunned');
        const runTo = { x: x0 - 0.3, z: z0 + 8.8 };
        pip.goTo(runTo.x, runTo.z, { ghost: true, speed: 2.1, tol: 0.1 });
        const slack = 1.8;
        await run(5.5, (u) => {
          // (his position: on the end of the blanket, a blanket's length behind her)
          const dx = phoebus.pos.x - pip.pos.x;
          const dz = phoebus.pos.z - pip.pos.z;
          const d = Math.hypot(dx, dz) || 1;
          if (d > slack) {
            phoebus.pos.x = pip.pos.x + (dx / d) * slack;
            phoebus.pos.z = pip.pos.z + (dz / d) * slack;
          }
          phoebus.heading = phoebus.faceTarget = Math.atan2(pip.pos.x - phoebus.pos.x, pip.pos.z - phoebus.pos.z);
          phoebus.anim.lean = Math.sin(g.time * 7) * 0.25;
          if (u > 0.3) phoebus.express('proud'); // (with dignity, if he must)
          // a groove where he slides
          if (Math.random() < 0.35) WG().puffs.burst(phoebus.pos.x, gardenGround(phoebus.pos.x, phoebus.pos.z), phoebus.pos.z, 2, 0.3, 0.4);
        });
        phoebus.anim.lean = 0;
      } else {
        const sp = st === 'pace' ? 0.75 : 0.95;
        const dz = st === 'pace' ? 4.4 : 5.4;
        phoebus.express('proud');
        pip.express('happy');
        const a = phoebus.goTo(x0 + 0.62, z0 + 0.6 + dz, { ghost: true, speed: sp, tol: 0.1 });
        const c2 = pip.goTo(x0 - 0.62, z0 + 0.6 + dz, { ghost: true, speed: sp, tol: 0.1 });
        // (they glance at each other over it, now and then)
        g.wait(2.2).then(() => {
          pip.look(0.6, -0.05);
          phoebus.look(-0.5, 0.0);
        });
        g.wait(3.6).then(() => {
          pip.look(0, 0);
          phoebus.look(0, 0);
        });
        await Promise.race([Promise.all([a, c2]), g.wait(dz / sp + 2)]);
      }
    };
    if (lines) {
      await S.playLines(W0, lines, { 0: go });
      dlg.hide();
    } else await W0(go());
    await W0(g.wait(0.6));
    await W0(ui.fade(1, 700));
    b.trailOn = false;
  }

  /** through the hole (a short shot of the far fence), and up the allotment path to the hollow */
  async function toTheNest(W0) {
    const b = bl();
    // ---- the allotments: up the path to the heap, the blanket between them, Conker waiting in his hollow ----
    g.setArea('allot');
    cam.setStage('allot');
    for (const c of cats()) reset(c);
    phoebus.collide = false;
    pip.collide = false;
    const k = K();
    k.area = 'allot';
    k.group.visible = true;
    k.setPos(W.hollow.x - 0.05, W.hollow.z + 0.12, PI / 2 + 0.6);
    k.curl = 0.35;
    k.shiver = 0.6;
    k.sleepy = true;
    b.unpinAll();
    // (along the top of the plots, north of the rhubarb, coming west toward the heap, and down to the hollow: the gap between the
    // rhubarb and the greenhouse is too narrow for two cats and a blanket)
    const sx = 0.2;
    const sz = 30.1;
    pip.setPos(sx, sz + 0.55, -PI / 2);
    phoebus.setPos(sx + 0.15, sz - 0.45, -PI / 2);
    b.layFlat(sx + 0.75, 0.03, sz, -PI / 2, { scale: 0.95 });
    b.pin(b.corner('se'), () => mouth(pip));
    b.pin(b.corner('sw'), () => mouth(phoebus));
    b.ground = gardenGround;
    b.colliders = catCols;
    b.settle(0.5);
    b.running = true;
    b.trailOn = true;
    // (from by the heap, low, looking back east along the top path: the two of them coming toward us with it)
    shot([NEST.x - 0.15, 0.85, NEST.z + 2.15], [NEST.x + 2.6, 0.35, NEST.z + 1.25], () => [phoebus, pip, k.asCat], { rate: 2.4 });
    cam.snap();
    ui.fade(0, 700);
    k.lookTarget = { x: sx, z: sz, pitch: 0.2 };
    k.sleepy = false;
    const a1 = pip.goTo(-2.95, sz + 0.55, { ghost: true, speed: 0.85, tol: 0.08 });
    const c1 = phoebus.goTo(-2.85, sz - 0.45, { ghost: true, speed: 0.85, tol: 0.08 });
    await W0(Promise.race([Promise.all([a1, c1]), g.wait(6)]));
    // (down to the hollow in single file, him first: side by side a metre apart, both turning down at once would swing her chest into
    // his back end. She lets him get a body's length ahead, then follows, the blanket between them)
    const c2 = phoebus.goTo(NEST.x + 0.8, NEST.z - 0.45, { ghost: true, speed: 0.8, tol: 0.05 });
    const z1 = phoebus.pos.z;
    await W0(Promise.race([g.waitFor(() => z1 - phoebus.pos.z > 1.0), g.wait(2.0)]));
    const a = pip.goTo(NEST.x + 0.75, NEST.z + 1.0, { ghost: true, speed: 0.8, tol: 0.05 });
    await W0(Promise.race([Promise.all([a, c2]), g.wait(4)]));
    pip.cancelTask();
    phoebus.cancelTask();
    b.trailOn = false;
    mouseRide(null);
  }

  /** `nest`, `mouse`, and her blink for Conker */
  async function nest(W0) {
    const S = B.seam;
    state.beat = '5 nest';
    const k = K();
    const b = bl();
    // they put it down: let go, and it falls into the hollow and they push it into a ring round him (the shot cuts on the push)
    b.unpinAll();
    pip.express('content');
    phoebus.express('proud');
    await W0(g.wait(0.6));
    // (Conker out of the hollow while they make it; then in)
    k.setPos(NEST.x + 0.3, NEST.z + 0.62, PI + 0.5);
    k.curl = 0.1;
    blanketInNest(true);
    // (the heap's box is west of the nest: the camera is east of it, low, looking back at the nest with the heap behind it; Pip north
    // of the nest, Phoebus south of it, each facing into it and turned a little out toward the camera)
    const camN = { x: NEST.x + 0.42, z: NEST.z - 1.6 };
    pip.cancelTask(); // (the walk up to it may still be going: it ends here)
    phoebus.cancelTask();
    pip.setPos(NEST.x + 0.02, NEST.z + 0.7, 0);
    phoebus.setPos(NEST.x + 1.15, NEST.z + 0.78, 0);
    pip.mode = 'sit';
    phoebus.mode = 'sit';
    faceCheat(pip, NEST, camN, 0.45);
    faceCheat(phoebus, NEST, camN, 0.45);
    // the shots: the nest close and low, the two of them either side of it looking down into it (all three faces); Conker's own
    const nestShot = (o = {}) => shot([camN.x, 0.72, camN.z], [NEST.x + 0.42, 0.42, NEST.z + 0.55], () => [phoebus, pip, k.asCat], { rate: 2.4, ...o });
    const kClose = () => {
      // Before Pip blinks, he faces out of the nest. Later he turns to her.
      const a = k.oneEye ? k.heading + 0.16 : Math.atan2(pip.pos.x - k.pos.x, pip.pos.z - k.pos.z) + 0.35;
      shot([k.pos.x + Math.sin(a) * 0.7, k.y + (k.oneEye ? 0.3 : 0.5), k.pos.z + Math.cos(a) * 0.7], [k.pos.x, k.y + 0.14, k.pos.z], () => [k.asCat], { rate: 2.6 });
    };
    const pClose = () => {
      // (on the far side of the nest from her, on the line she looks down: her face, turned to the hedgehog, is turned to us)
      const hp = headOf(pip);
      let dx = NEST.x - pip.pos.x;
      let dz = NEST.z - pip.pos.z;
      const l = Math.hypot(dx, dz) || 1;
      dx /= l;
      dz /= l;
      shot([hp.x + dx * 1.45 + dz * 0.2, hp.y + 0.02, hp.z + dz * 1.45 - dx * 0.2], [hp.x, hp.y - 0.1, hp.z], () => [pip], { rate: 2.6 });
    };
    nestShot();
    cam.snap();
    await W0(g.wait(0.4));
    // He has one eye on Pip until she blinks at him.
    await S.playLines(W0, story.blanket.nest, {
      0: async () => {
        k.lookTarget = null;
        k.sleepy = false;
        // in, over the edge of it
        await k.goTo(NEST.x, NEST.z, 0.35);
        B.conkerInNest = true;
        k.y = 0.045; // (down in the bowl of it, his face over its rim)
        await g.wait(0.3);
        // three times round, the way Phoebus does: the same tight circle, the nose after the tail
        const h0 = Math.atan2(camN.x - NEST.x, camN.z - NEST.z) - 0.35; // (he ends facing out of the nest toward us)
        const t0 = g.time;
        await run(3.3, (u) => {
          const a = h0 + sm(u) * PI * 6;
          k.heading = a;
          k.pos.x = NEST.x + Math.sin(a - PI / 2) * 0.035;
          k.pos.z = NEST.z + Math.cos(a - PI / 2) * 0.035;
          k._walkPh += 0.25;
          void t0;
        });
        k.heading = h0;
        k.pos.x = NEST.x;
        k.pos.z = NEST.z;
        k.curl = 0.18;
        k.shiver = 0;
        k.sleepy = true;
        k.oneEye = true;
        kClose();
        snd.sfx('leafRustle', { volume: 0.15 });
        phoebus.express('stunned');
        await g.wait(1.4);
        phoebus.express('fond');
      },
      1: async () => {
        S.shotOn(phoebus, { dist: 2.0, side: -0.55, h: 0.55, lookDy: -0.05 }); // (from his side away from her: she is not in the way)
        phoebus.express('proud');
        phoebus.lookAtPoint(NEST.x, NEST.z, 0.6);
        await g.wait(0.8);
        lookPart(phoebus, pip, 0.6, -0.1);
      },
      2: async () => {
        // "Ours.": the two of them over the nest, her face turned to him and to us
        nestShot();
        lookPart(pip, phoebus, 0.6, -0.15);
        pip.express('proud');
        await g.wait(0.4);
      },
      3: async () => {
        S.shotOn(phoebus, { dist: 2.0, side: -0.55, h: 0.55, lookDy: -0.05 });
        phoebus.express('stunned');
        await g.wait(0.8);
        phoebus.express('fond');
        phoebus.look(0.3, -0.1);
        await g.wait(0.5);
      },
    });
    dlg.hide();
    // mouse: only if she has Mister Mouse
    if (hasMouse()) {
      state.beat = '5 mouse';
      const m = mouse();
      const edge = { x: NEST.x + 0.38, z: NEST.z + 0.08 }; // (the east side of it, looking out along the path: not between us and the nest)
      await S.playLines(W0, story.blanket.mouse, {
        0: async () => {
          // she picks him up (from where he rode in, on the blanket's edge), and puts him down at the edge of the nest, facing out
          nestShot();
          pip.mode = 'stand';
          const mg = m.group;
          g.moments.mouseHold = true;
          B.mouseAt = null;
          // (in her mouth: the way she carries him)
          pip.rig.head.attach(mg);
          const hr = pip.rig.dims.headR;
          mg.position.set(0, -hr * 0.55, hr * 1.0);
          mg.rotation.set(1.15, 0, 0);
          m.state = 'carried';
          await pip.goTo(edge.x + 0.1, edge.z + 0.48, { ghost: true, speed: 0.6, tol: 0.04 }); // (from the far side of the edge: her face to us as she puts him down)
          pip.faceToward(edge.x, edge.z);
          await g.wait(0.5);
          pip.look(0, 0.6);
          await g.wait(0.5);
          g.scene.attach(mg);
          m.state = 'down';
          const out = Math.atan2(edge.x - NEST.x, edge.z - NEST.z);
          mg.position.set(edge.x, (b.topNear(edge.x, edge.z, 0.15) ?? 0.03) + 0.1, edge.z);
          mg.rotation.set(0, out, 0);
          B.mouseAt = () => ({ x: edge.x, y: (b.topNear(edge.x, edge.z, 0.15) ?? 0.03) + 0.1, z: edge.z, heading: out });
          snd.sfx('plop', { volume: 0.12, pitch: 1.6 });
          pip.look(0, 0);
          await g.wait(0.4);
          await pip.goTo(NEST.x + 0.02, NEST.z + 0.7, { ghost: true, speed: 0.6, tol: 0.04 });
          faceCheat(pip, NEST, camN, 0.45);
          pip.mode = 'sit';
          await g.wait(0.4);
        },
        1: async () => {
          pClose();
          pip.express('proud');
          await g.wait(0.4);
        },
        2: async () => {
          S.shotOn(phoebus, { dist: 2.0, side: -0.55, h: 0.55, lookDy: -0.05 });
          phoebus.lookAtPoint(edge.x, edge.z, 0.6);
          phoebus.express('fond');
          await g.wait(0.6);
        },
      });
      dlg.hide();
    }
    // her blink, for him (tender.blink.winter.conker), now that he is in the nest
    state.beat = '5 conker blink';
    k.oneEye = false;
    k.sleepy = false;
    // (he turns round in the nest, to her: a hedgehog's head does not go round over its own back)
    k.heading = Math.atan2(pip.pos.x - k.pos.x, pip.pos.z - k.pos.z) - 0.3;
    k.curl = 0.35; // (not quite asleep yet: he looks out of the blanket at her)
    await S.playLines(W0, tenderStory.blink.winter.conker, {
      0: async () => {
        // Pip looks at the hedgehog and closes her eyes, slowly, and opens them (on her face: this is the one that matters)
        pip.lookAtPoint(NEST.x, NEST.z, 0.5);
        await g.wait(0.25);
        pClose();
        pip.express('content');
        k.lookTarget = { x: pip.pos.x, z: pip.pos.z, pitch: 0.45 };
        await g.wait(0.7);
        await pip.anim.perform('slowBlink', { hold: 0.35 });
        await g.wait(0.6);
      },
      1: async () => {
        kClose();
        k.curl = 0.25;
        await g.wait(0.3);
      },
      2: async () => {
        pClose();
        pip.express('proud');
        pip.anim.headLean = 0.15;
        await g.wait(0.4);
      },
      3: async () => {
        // Conker screws both eyes shut as hard as he can
        kClose();
        await g.wait(0.3);
        k.scrunch(1.7);
        await g.wait(1.9);
      },
      4: async () => {
        pClose();
        pip.anim.headLean = 0;
        pip.express('fond');
        await g.wait(1.1);
        nestShot();
        phoebus.anim.slowBlink();
        k.lookTarget = null;
        k.curl = 0.8;
        k.sleepy = true;
        await g.wait(1.2);
      },
    });
    dlg.hide();
    await W0(ui.fade(1, 1400));
  }

  // ==============================================================================================================================
  // BEAT 6: the duet
  // ==============================================================================================================================
  function placeNestScene() {
    // (a resume: the nest made, Conker asleep in it, the two of them beside it)
    const k = K();
    k.area = 'allot';
    k.group.visible = true;
    k.setPos(NEST.x, NEST.z, -PI / 2 + 0.4);
    B.conkerInNest = true;
    blanketInNest(true);
    k.y = 0.045;
    k.curl = 0.8;
    k.shiver = 0;
    k.sleepy = true;
    if (hasMouse()) {
      const edge = { x: NEST.x + 0.38, z: NEST.z + 0.08 };
      const out = Math.atan2(edge.x - NEST.x, edge.z - NEST.z);
      mouseRide(() => ({ x: edge.x, y: (bl().topNear(edge.x, edge.z, 0.15) ?? 0.03) + 0.1, z: edge.z, heading: out }));
    }
  }
  async function duet(W0, startBeat) {
    const S = B.seam;
    g.save.beat(6);
    state.beat = '6 duet';
    S.takeControl();
    if (startBeat === 6) {
      daylight();
      placeNestScene();
    }
    for (const c of cats()) reset(c);
    phoebus.collide = false;
    pip.collide = false;
    g.noSeparate = false;
    bl().showTrail(true);
    g.setArea('allot');
    cam.setStage('allot');
    dusk(0.55);
    snd.music.stop({ fade: 2 });
    // they are by the nest, where they were, Conker asleep in it; the light going (the house, and the sound, are toward the camera)
    const camN = { x: NEST.x + 0.42, z: NEST.z - 1.6 };
    pip.cancelTask(); // (the walk up to it may still be going: it ends here)
    phoebus.cancelTask();
    pip.setPos(NEST.x + 0.02, NEST.z + 0.7, 0);
    phoebus.setPos(NEST.x + 1.15, NEST.z + 0.78, 0);
    pip.mode = 'sit';
    phoebus.mode = 'sit';
    faceCheat(pip, NEST, camN, 0.45);
    faceCheat(phoebus, NEST, camN, 0.45);
    pip.lookAtPoint(NEST.x, NEST.z, 0.55);
    phoebus.lookAtPoint(NEST.x, NEST.z, 0.55);
    const two = () => shot([camN.x, 0.8, camN.z], [NEST.x + 0.45, 0.45, NEST.z + 0.6], () => [phoebus, pip, K().asCat]);
    two();
    cam.snap();
    ui.fade(0, 1000);
    await W0(g.wait(1.4));
    const lines = story.duet;
    await S.playLines(W0, [lines[0]], {
      0: async () => {
        // a fork on a tin, a long way off (up at the house): ears up, both heads come round; they look at each other
        for (let i = 0; i < 3; i++) {
          snd.sfx('fork', { volume: 0.35, pan: 0.2 });
          await g.wait(0.42);
        }
        phoebus.anim.listen = 1;
        pip.anim.listen = 1;
        phoebus.lookAtPoint(HO.x, HO.z, -0.15);
        pip.lookAtPoint(HO.x, HO.z, -0.15);
        await g.wait(1.0);
        for (let i = 0; i < 3; i++) {
          snd.sfx('fork', { volume: 0.32, pan: 0.2 });
          await g.wait(0.42);
        }
        // and at each other: the same thought
        phoebus.anim.listen = 0;
        pip.anim.listen = 0;
        phoebus.lookAtPoint(pip.pos.x, pip.pos.z, -0.05);
        pip.lookAtPoint(phoebus.pos.x, phoebus.pos.z, -0.05);
        phoebus.express('stunned');
        pip.express('stunned');
        await g.wait(1.1);
        phoebus.express('proud');
        pip.express('happy');
        await g.wait(0.6);
      },
    });
    dlg.hide();
    // Side by side at the nest, facing the house. Clear the caption and
    // its tap target before the player can take a breath for the Song.
    for (const cat of cats()) {
      cat.mode = 'stand';
      cat.lookTarget = null;
    }
    await W0(Promise.race([Promise.all([phoebus.goTo(NEST.x + 1.05, NEST.z + 0.62, { ghost: true, speed: 0.9, tol: 0.05 }), pip.goTo(NEST.x + 0.02, NEST.z + 0.52, { ghost: true, speed: 0.9, tol: 0.05 })]), g.wait(2)]));
    phoebus.face(Math.atan2(camN.x - phoebus.pos.x, camN.z - phoebus.pos.z) + 0.25);
    pip.face(Math.atan2(camN.x - pip.pos.x, camN.z - pip.pos.z) - 0.25);
    await W0(g.wait(0.6));
    phoebus.look(0, -0.1);
    pip.look(0, -0.1);
    await startDuet(W0);
    await W0(g.wait(0.3));
    await S.playLines(W0, lines.slice(1), {
      0: async () => {
        // (ii) the garden: up the lawn from the hole, singing, side by side, toward us; two trails of prints behind them
        state.beat = '6 duet: garden';
        g.setArea('garden');
        cam.setStage('summer');
        dusk(0.75);
        bl().showTrail(true);
        const z0 = 7.2;
        const PX = -0.95; // (his line up the lawn: clear of the sprinkler's hump, the snowman and the bird table)
        const QX = -1.95; // (hers, a cat's width to his left)
        phoebus.setPos(PX, z0, PI);
        pip.setPos(QX, z0 + 0.15, PI);
        phoebus.collide = false;
        pip.collide = false;
        // (prints behind them already, from the hole, so the two trails run all the way back to the far fence)
        {
          const P0 = { x: HO.x - 0.3, z: HO.z - 0.6 };
          for (let k = 0; k <= 22; k++) {
            const u = k / 22;
            const side = k % 2 ? 1 : -1;
            const hx = P0.x + (PX - P0.x) * u;
            const hz = P0.z + (z0 + 0.25 - P0.z) * u;
            const hd = Math.atan2(PX - P0.x, z0 - P0.z);
            WG().prints.stamp(hx + Math.cos(hd) * 0.07 * side, hz - Math.sin(hd) * 0.07 * side, hd, 0.165, 'phoebus');
            const qx = P0.x - 0.7 + (QX - P0.x + 0.7) * u;
            WG().prints.stamp(qx + Math.cos(hd) * 0.06 * side, hz + 0.1 - Math.sin(hd) * 0.06 * side, hd, 0.15, 'pip');
          }
        }
        const zEnd = -6.6;
        const camAt = (u) => {
          const zz = z0 + (zEnd - z0) * u;
          return { pos: [PX + 0.05, 0.8, zz - 2.7], look: [PX - 0.55, 0.5, zz + 0.4] };
        };
        for (let u = 0; u <= 1; u += 0.2) clearBirds(camAt(u).pos[0], camAt(u).pos[2], 3.5);
        // (the camera goes backwards up the garden in front of them, at their pace: a little above them, so that the two lines of
        // prints they leave show behind them all the way back)
        let following = true;
        const follow = () => {
          const mx = (phoebus.pos.x + pip.pos.x) / 2;
          const mz = Math.min(phoebus.pos.z, pip.pos.z);
          cam.setShot({ pos: [mx + 0.35, 1.45, mz - 2.75], look: [mx - 0.05, 0.42, mz + 0.55], rate: 2.6, fit: () => cats() });
        };
        follow();
        cam.snap();
        cam.insertHold = g.time + 0.12;
        g.waitFor(() => {
          if (following && !cam.only) follow();
          return !following;
        });
        // walk and sing, walk and sing (they stop for each one: it takes the whole body)
        const legs = [5.6, 3.6, 1.6, -0.6, -2.8, -4.8, zEnd];
        let n = 0;
        for (const zz of legs) {
          const a = phoebus.goTo(PX, zz, { ghost: true, speed: 1.35, tol: 0.08 });
          const b2 = pip.goTo(QX, zz + 0.1, { ghost: true, speed: 1.35, tol: 0.08 });
          // cancelTask resolves a walk. Check the run before this old pair
          // can start another verse over a restarted duet.
          await W0(Promise.race([Promise.all([a, b2]), g.wait(4)]));
          if (n === 0 || zz === zEnd) {
            // (each turns a little out, away from the other: a V toward us, the two heads apart, both faces ours)
            phoebus.face(PI - 0.3);
            pip.face(PI + 0.3);
            await g.wait(0.25);
            await W0(duetOnce(2.7));
          }
          n++;
          if (n === 3) {
            // a light comes on next door: the reverse, from the lawn, the houses, the window, the two of them small, mid-song
            following = false;
            state.beat = '6 duet: next door';
            await g.wait(0.05);
            // (a cut-in: the house next door, over the fence, in the dusk; the song going on, off; its upstairs window)
            const wa = nextDoor.winAt;
            shot([2.2, 1.1, -0.6], [wa.x - 0.4, wa.y - 0.55, wa.z], cats, { rate: 2.4, fit: () => [] });
            await g.wait(0.6);
            const p = duetOnce(2.9);
            await g.wait(1.4);
            snd.sfx('latch', { volume: 0.25, pitch: 1.8 });
            await run(0.35, (u) => nextDoor.lit(u));
            await W0(p);
            await g.wait(0.6);
            following = true;
            state.beat = '6 duet: garden';
            follow();
            cam.snap();
            cam.insertHold = g.time + 0.12;
          }
        }
        following = false;
      },
      1: async () => {
        // ---- All right! ALL RIGHT. Both of you. Honestly. The back door; the hall light; the legs ----
        state.beat = '6 duet: door';
        const sx = 0.15;
        phoebus.setPos(sx + 0.55, -9.55, PI);
        pip.setPos(sx - 0.55, -9.45, PI);
        phoebus.mode = 'sit';
        pip.mode = 'sit';
        Hm.show(true);
        Hm.ignore.clear();
        Hm.setPos(0.05, -12.9, 0);
        Hm.hall(true);
        Hm.holdTin(true);
        // from low on the lawn behind them: the door opening, the light, the legs, the two of them sat up, faces turned up
        shot([sx + 0.75, 0.62, -6.75], [sx - 0.1, 1.0, -11.2], cats, { rate: 2.4 });
        g.houseLights && g.houseLights(1);
        hallLight(1);
        snd.sfx('doorCreak', { volume: 0.5, pitch: 1.2 });
        Hm.walkTo(0.05, -11.15, { speed: 0.9, tol: 0.12, free: true });
        for (const c of cats()) {
          c.lookAtPoint(0.05, -11.3, -0.7);
          c.express('proud');
        }
        await g.wait(1.6);
        // the fork on the tin, once more, for emphasis
        for (let i = 0; i < 2; i++) {
          snd.sfx('fork', { volume: 0.5 });
          B.tinTap = 1;
          await g.wait(0.35);
        }
        // He considers the matter settled. She gets the last word.
        await W0(pipSong(2.4, .72));
        phoebus.express('proud');
        pip.express('happy');
        await g.wait(0.4);
      },
    });
    dlg.hide();
    await W0(g.wait(0.6));
    await W0(ui.fade(1, 1400));
    Hm.holdTin(false);
    Hm.show(false);
    Hm.hall(false);
    hallLight(0);
  }
  /** the hall behind the back door's glass: lit (1) or dark (0) */
  function hallLight(k) {
    const hall0 = Hm.door && Hm.door.userData && Hm.door.userData.hall;
    if (hall0) hall0.material.color.setRGB(0.106 + (0.74 - 0.106) * k, 0.086 + (0.52 - 0.086) * k, 0.07 + (0.3 - 0.07) * k);
  }

  // ==============================================================================================================================
  // BEAT 7: the bed. Indoors, the hall, at night. No control. The silliness stops.
  // ==============================================================================================================================
  async function bed(W0, startBeat) {
    const S = B.seam;
    g.save.beat(7);
    state.beat = '7 bed';
    S.takeControl();
    ui.fade(1, 0);
    snd.music.stop({ fade: 2.5 });
    snd.amb('winterSnow', { volume: 0.4 });
    const H = hall();
    H.enter(true);
    bl().show(false);
    bl().showTrail(false);
    mouseRide(null);
    if (hasMouse()) mouse().group.visible = false; // (he is on watch at the nest)
    g.moments.mouseHold = true;
    g.setArea('garden');
    for (const c of cats()) reset(c);
    phoebus.collide = false;
    pip.collide = false;
    g.noSeparate = true;
    g.purrScripted = true;
    B.apartOff = true; // (in the bed every place is measured: nothing slides her about)
    const bd = H.bed;
    const top = bd.top + 0.02;
    // the arrangement, the two of them head to tail (her back feet will be by his head): he is in it first, lying, facing the camera's
    // left a little; she comes in over the rim on the near side and lies the other way along his front
    // (he lies facing us, his head up; she lies across in front of him, against his chest and his front paws, her head to the left and
    // her back end under his chin: both faces to the camera, his above hers. When she kicks in her sleep, it is up, into his face.)
    const hdP = -0.186; // (his: toward us, a little toward her)
    phoebus.setPos(bd.x + 0.319, bd.z - 0.414, hdP);
    phoebus.supportY = top;
    phoebus.mode = 'lie';
    phoebus.express('content');
    pip.setPos(bd.x - 1.6, bd.z + 1.7, PI / 2 + 0.6); // (out of the picture: he is alone in it, to begin with)
    pip.mode = 'stand';
    // (side by side, both faces to us and a little toward each other; she is on his right, the camera's left)
    const pipIn = { x: bd.x - 0.496, z: bd.z - 0.427 }; // (her head far enough from his that neither is ever in front of the other)
    const hdQ = 0.298; // (hers: toward us, and a little toward him)
    // the shots
    const camBase = { x: bd.x + 0.0, z: bd.z + 2.1 };
    const two = (o = {}) => shot([camBase.x, 1.55, camBase.z - 0.1], [bd.x + 0.0, 0.3, bd.z + 0.0], cats, { rate: 2.2, ...o });
    const hisFace = (o = {}) => {
      const hp = headOf(phoebus);
      const a = phoebus.heading - 0.2; // (just off his front, a little on her side: he looks at her, and so toward us)
      cam.setShot({ pos: [hp.x + Math.sin(a) * 1.05, hp.y + 0.3, hp.z + Math.cos(a) * 1.05], look: [hp.x, hp.y - 0.1, hp.z], rate: 2.0, fit: () => [phoebus], snap: true, ...o });
      cam.insertHold = g.time + 0.12;
    };
    const both = (o = {}) => {
      const a = headOf(phoebus);
      const b2 = headOf(pip);
      const M = a.clone().lerp(b2, 0.5);
      cam.setShot({ pos: [M.x + 0.1, M.y + 0.12, M.z + 1.7], look: [M.x, M.y + 0.0, M.z], rate: 2.0, fit: () => cats(), snap: true, ...o }); // (level with their faces, from in front)
      cam.insertHold = g.time + 0.12;
    };
    // the hand's human, standing by the bed (the legs, in slippers, in the wide)
    // (the human comes later: for the hand)
    Hm.show(false);
    Hm.hall(false);
    const hp0 = H.at(-1.2, -0.3); // (beside the bed, toward the wall: not between us and them)
    two({ snap: true });
    cam.snap();
    ui.fade(0, 2600);
    await W0(g.wait(2.4));
    const lines = story.bed.slice();
    // tender.payoffs.winterPurr: her deep, even purr, after the hand (it is what starts it)
    const iHand = lines.findIndex((l) => /hand comes down/i.test(l.text));
    lines.splice(iHand + 1, 0, ...tenderStory.payoffs.winterPurr);
    const hooks = {};
    const on = (re, fn) => {
      const i = lines.findIndex((l) => re.test(l.text));
      if (i >= 0) hooks[i] = fn;
    };
    on(/wrong size/, async () => {
      // he is in it alone: it is too big, with the blanket gone; he looks round it, at the space beside him
      hisFace();
      phoebus.look(-0.5, 0.25);
      phoebus.express('worried');
      await g.wait(1.4);
      phoebus.look(0.4, 0.3);
      await g.wait(1.2);
      phoebus.look(0, 0.1);
    });
    on(/Pip climbs in/, async () => {
      two();
      pip.express('content');
      await pip.goTo(pipIn.x - 0.2, pipIn.z + 0.95, { ghost: true, speed: 0.7, tol: 0.04 });
      pip.faceToward(pipIn.x, pipIn.z);
      await g.wait(0.3);
      const turnAt = { x: pipIn.x - 0.1, z: pipIn.z + 0.3 }; // (out from him: her head sweeps round as she turns, and must not pass through his)
      await S.hop(pip, turnAt.x, turnAt.z, top, { dur: 0.7, arc: 0.2 });
      pip.supportY = top;
      lookPart(phoebus, pip, 0.5, -0.2);
      await g.wait(0.2);
      pip.heading = pip.faceTarget = hdQ;
      // (he tucks his head down out of her way while she goes round: she is nearly his size, and the bed is not)
      phoebus.mode = 'curl';
      await g.wait(0.5);
      await threeTurns(pip, (p) => p, { lap: 1.0, r: 0.05, then: 'lie' });
      // (and settles back against him: as far as touching, and no further)
      await Promise.race([pip.goTo(pipIn.x, pipIn.z, { ghost: true, speed: 0.45, tol: 0.03 }), g.wait(2.2)]);
      pip.cancelTask();
      pip.heading = pip.faceTarget = hdQ;
      B.apartAnchor = null;
      phoebus.mode = 'lie'; // (and up again, now that she is down)
      pip.heading = pip.faceTarget = hdQ;
      pip.mode = 'lie';
      pip.express('content');
      pip.anim.tailLay = { yaws: [3.28, 3.52, 3.95, 4.62, 5.22, 5.57], pitches: [-.41,-.25,-.12,0,.02,.06] };
      await g.wait(0.8);
    });
    on(/right size/, async () => {
      both();
      phoebus.express('fond');
      lookPart(phoebus, pip, 0.5, -0.15);
      lookPart(pip, phoebus, 0.1, 0.12) /* (her eyes up to him: he is above and behind her) */;
      await g.wait(1.0);
      phoebus.anim.slowBlink();
      await g.wait(0.8);
    });
    on(/hand comes down/, async () => {
      // (the human, standing by the bed, in slippers: only the legs in the wide; the arm comes down into the close one)
      Hm.show(true);
      Hm.ignore.clear();
      Hm.ignore.add(phoebus);
      Hm.ignore.add(pip);
      Hm.setPos(hp0.x, hp0.z, PI / 2 - 0.2);
      both();
      phoebus.lookTarget = null;
      pip.lookTarget = null;
      phoebus.look(0, -0.15);
      await g.wait(0.6);
      Hm.scratch(phoebus, { side: 1 });
      phoebus.express('content');
      phoebus.anim.eyesShut = 0.8;
      await g.wait(2.4);
      Hm.stopScratch();
      phoebus.anim.eyesShut = 0.2;
      await g.wait(0.7);
      Hm.scratch(pip, { side: 1 });
      pip.express('content');
      pip.anim.eyesShut = 0.85;
      await g.wait(2.4);
      Hm.stopScratch();
      await g.wait(0.8);
      // (and the legs go, quietly, out of the room)
      Hm.walkTo(hp0.x - 1.6, hp0.z + 1.4, { speed: 0.7, tol: 0.2, free: true }).then(() => Hm.show(false));
    });
    on(/a purr starts up/, async () => {
      // her purr: deep and even, and it does not stop
      both();
      snd.sfx('purrStart');
      snd.loop('purr', true, { volume: 0.42, fade: 2.0 });
      B.purrOn = true;
      pip.anim.eyesShut = 0.8;
      phoebus.anim.eyesShut = 0;
      lookPart(phoebus, pip, 0.5, -0.2);
      await g.wait(1.8);
    });
    on(/used to rattle/, async () => {
      hisFace();
      phoebus.express('fond');
      await g.wait(1.6);
      phoebus.anim.slowBlink();
      await g.wait(0.8);
    });
    on(/sun did not come/, async () => {
      // Hold on him for the admission, then let us see them together.
      const hp = headOf(phoebus);
      const a = phoebus.heading + 0.5;
      cam.setShot({ pos: [hp.x + Math.sin(a) * 1.15, hp.y + 0.32, hp.z + Math.cos(a) * 1.15], look: [hp.x, hp.y - 0.1, hp.z], pos2: [hp.x + Math.sin(a) * 0.92, hp.y + 0.26, hp.z + Math.cos(a) * 0.92], look2: [hp.x, hp.y - 0.08, hp.z], dur: 5, rate: 2, fit: () => [phoebus], snap: true });
      cam.insertHold = g.time + 0.12;
      phoebus.lookTarget = null;
      phoebus.look(0.35, -0.05);
      phoebus.express('worried');
      await g.wait(2.2);
    });
    on(/stick a foot out/, async () => {
      // and on the two of them: he looks down at her
      const a = headOf(phoebus);
      const b2 = headOf(pip);
      const M = a.clone().lerp(b2, 0.5);
      cam.setShot({ pos: [M.x + .12, M.y + .30, M.z + 2.65], look: [M.x, M.y - .063, M.z], pos2: [M.x + .08, M.y + .24, M.z + 2.32], look2: [M.x, M.y - .048, M.z], dur: 10, rate: 2, fit: () => cats(), snap: true });
      cam.insertHold = g.time + 0.12;
      phoebus.look(-.268,.116);
      phoebus.express('fond');
      pip.look(.111,.122);
      // One paw creeps out past the other as she takes the warm bit.
      g.tween(u => { phoebus.anim.footOut = u; }, 1.36);
      await g.wait(1.6);
      phoebus.anim.slowBlink();
      await g.wait(1.0);
    });
    on(/sat next to you for a whole year/, async () => {
      // nearly asleep, she looks up at him
      both();
      pip.anim.eyesShut = 0.05;
      lookPart(pip, phoebus, 0.1, 0.12) /* (her eyes up to him: he is above and behind her) */;
      pip.express('fond');
      await g.wait(1.0);
    });
    on(/^You have\./, async () => {
      lookPart(phoebus, pip, 0.5, -0.2);
      await g.wait(0.6);
    });
    on(/So by the law/, async () => {
      pip.anim.eyesShut = 0.55;
      await g.wait(0.6);
    });
    on(/I checked\. You're mine/, async () => {
      phoebus.express('proud');
      await g.wait(0.6);
      phoebus.express('fond');
    });
    on(/^A pause\./, async () => {
      // nothing at all happens, for a while: he looks away, at the window and the snow; he looks back
      phoebus.lookAtPoint(H.window.x, H.window.z, -0.35);
      phoebus.express('content');
      await g.wait(2.2);
      lookPart(phoebus, pip, 0.5, -0.2);
      await g.wait(1.4);
    });
    on(/also sat next to you/, async () => {
      phoebus.express('proud');
      await g.wait(0.8);
    });
    on(/So you're/, async () => {
      pip.anim.eyesShut = 0.25;
      pip.express('happy');
      lookPart(pip, phoebus, 0.1, 0.12) /* (her eyes up to him: he is above and behind her) */;
      await g.wait(0.8);
    });
    on(/Go to sleep/, async () => {
      phoebus.express('fond');
      lookPart(phoebus, pip, 0.5, -0.3);
      await g.wait(0.4);
      pip.anim.eyesShut = 0.7;
      await g.wait(0.6);
      // she does: her eyes shut, her head goes down on his paw, and she curls
      pip.lookTarget = null;
      pip.look(0, 0.3);
      pip.anim.eyesShut = 1;
      await g.wait(0.6);
      pip.look(0.15, 0.45); // (her head down, on his paw: lying, not curled, so her face is still to us)
      snd.sfx('sit', { volume: 0.3, pitch: 0.95 });
      await g.wait(1.0);
      snuggle();
      await g.wait(1.4);
    });
    on(/box is still by the back door/, async () => {
      // (his thought, while she sleeps: on the two of them, and his eyes go to the door)
      // After Pip settles against him, a full turn to the door puts
      // his muzzle through the near ear. Lift his chin for the glance.
      const door = Math.atan2(H.door.x - phoebus.pos.x, H.door.z - phoebus.pos.z);
      phoebus.look(clamp(angDiff(phoebus.heading, door), -.48, .48), -.32);
      phoebus.express('content');
      await g.wait(2.4);
      lookPart(phoebus, pip, .36, -.26);
      await g.wait(1.4);
      // (and he puts his head down, and his eyes shut: lying, not curled, so his face is still there to be kicked)
      phoebus.lookTarget = null;
      phoebus.look(0, 0.12);
      phoebus.express('content');
      phoebus.anim.eyesShut = 1;
      await g.wait(1.2);
    });
    // the kick: in her sleep she has stretched out, on her side, her back feet up by his face; both faces to us
    // (measured with him at heading 0.4: her place and heading, and the camera, turn with him)
    const KQ0 = { dx: -0.4, dz: 0.6, dh: -1.75, curl: 0.6 };
    const kq = () => {
      const a = phoebus.heading - 0.4;
      const c = Math.cos(a);
      const s2 = Math.sin(a);
      return { x: phoebus.pos.x + KQ0.dx * c + KQ0.dz * s2, z: phoebus.pos.z - KQ0.dx * s2 + KQ0.dz * c, h: phoebus.heading + KQ0.dh, curl: KQ0.curl, rot: a };
    };
    let KQ = kq();
    const kickShot = () => {
      const a = headOf(phoebus);
      const b2 = headOf(pip);
      const M = a.clone().lerp(b2, 0.5);
      const c = Math.cos(KQ.rot);
      const s2 = Math.sin(KQ.rot);
      cam.setShot({ pos: [M.x + 0.96 * c + 1.75 * s2, M.y + 1.15, M.z - 0.96 * s2 + 1.75 * c], look: [M.x, M.y - 0.12, M.z], rate: 2, fit: () => cats(), snap: true }); // (from his left and above: his face clear of her feet)
      cam.insertHold = g.time + 0.12;
    };
    /** a point on his face, on her side of it (where her feet land: on him, not in him) */
    const faceSpot = (out = 0.3, drop = 0) => {
      const h = headOf(phoebus);
      pip.root.updateMatrixWorld(true);
      const hip = pip.rig.legs[2].getWorldPosition(new THREE.Vector3()).lerp(pip.rig.legs[3].getWorldPosition(new THREE.Vector3()), 0.5);
      const d = hip.sub(h);
      d.y = 0; // (level with his eyes: the cheek, not the chin)
      d.normalize();
      return { x: h.x + d.x * out, y: h.y - 0.08 - drop, z: h.z + d.z * out };
    };
    on(/kicks him in the head/, async () => {
      // her back feet, both of them, in his face, hard, fast, three times; she does not wake; his head rocks, and he opens one eye
      pip.cancelTask();
      pip.lookTarget = null;
      phoebus.lookTarget = null;
      // (he has shifted in his sleep too, round toward her: the arrangement the kick is measured in)
      phoebus.setPos(bd.x + 0.2, bd.z - 0.45, 0.4);
      phoebus.supportY = top;
      phoebus.anim.footOut = 0;
      KQ = kq();
      pip.setPos(KQ.x, KQ.z, KQ.h);
      pip.supportY = top;
      pip.mode = 'flop';
      pip.anim.flopSide = -1; // (on her left side: her belly and her feet to us)
      pip.anim.flopCurl = KQ.curl; // (and curled round, so her face and her feet are both up by his)
      pip.anim.flop = 1;
      pip.anim.curl = KQ.curl;
      pip.anim.lie = 0;
      pip.anim.eyesShut = 1;
      pip.express('content');
      pip.look(0.35, 0.05); // (her face turned up, to us)
      // (her tail laid out along the cushion and round in front of her, not up past his face)
      {
        const hb = KQ.h + PI;
        pip.anim.tailLay = { yaws: [hb - 0.7, hb - 1.2, hb - 1.7, hb - 2.2, hb - 2.6, hb - 2.9], pitches: [-0.35, -0.2, -0.08, 0, 0, 0] };
      }
      phoebus.mode = 'lie';
      phoebus.anim.eyesShut = 1;
      // Settle the poses before measuring the distance between them.
      for (let i = 0; i < 40; i++) {
        phoebus.anim.update(1 / 30, 0);
        pip.anim.update(1 / 30, 0);
      }
      // Leave room for his cheek to rock back towards her tail root.
      // hindReach still brings the paws to the moving face on each kick.
      settleContact(pip, phoebus, phoebus.pos.x - pip.pos.x, phoebus.pos.z - pip.pos.z, 0.03);
      kickShot();
      await g.wait(1.3);
      const rhythm = g.habits.lesson('kick');
      const gap = rhythm === 'ahead' ? .1 : rhythm === 'pace' ? .48 : .24;
      for (let k = 0; k < 3; k++) {
        pip.anim.hindReach = { ...faceSpot(0.3), w: 1 };
        await g.wait(0.08);
        snd.sfx('knock', { volume: 0.32 - k * 0.06, pitch: 1.5 });
        phoebus.anim.perform('bonk', { side: 1 });
        if (k === 0) {
          snd.sfx('squeak', { volume: 0.16, pitch: 1.3 });
          phoebus.anim.oneEye = { side: 1, open: 1 }; // (the far one, clear of her feet: one eye, open, flat, at nobody)
          phoebus.express('stunned');
        }
        await g.wait(0.16);
        pip.anim.hindReach = { ...faceSpot(0.48), w: 0.45 };
        await g.wait(gap);
      }
      // (and her feet come to rest against his chest, under his chin: touching him, clear of his face)
      pip.anim.hindReach = { ...faceSpot(0.34, 0.2), w: 0.85 };
      phoebus.express('content');
      await g.wait(1.4);
    });
    on(/Second Art/, async () => {
      // (the one eye, still open; proud of her; and shut again)
      phoebus.lookTarget = null;
      phoebus.look(0.1, 0.05);
      phoebus.express('proud');
      await g.wait(1.6);
      phoebus.anim.oneEye = { side: 1, open: 0 };
      phoebus.express('content');
      await g.wait(1.0);
    });
    await S.playLines(W0, lines, hooks, true);
    dlg.hide();
    // ---- the last image before the Register: both asleep, curled into each other, his tail round her, the snow at the window ----
    state.beat = '7 bed: asleep';
    // (she stays as she is, curled on her side with her feet against him and her face up; he puts his head down beside hers, his face
    // to us, and his tail comes round her)
    phoebus.mode = 'lie';
    phoebus.anim.oneEye = null;
    phoebus.anim.eyesShut = 1;
    phoebus.lookTarget = null;
    phoebus.look(0.25, 0.2);
    phoebus.express('content');
    pip.anim.eyesShut = 1;
    await W0(g.wait(1.0));
    // (his tail: out from behind him, round his flank on her side, and over her)
    {
      const hb = phoebus.heading + PI;
      phoebus.anim.tailLay = { yaws: [hb + 1.35, hb + 1.8, hb + 2.3, hb + 2.8, hb + 3.25, hb + 3.6], pitches: [-0.6, -0.15, 0.35, 0.2, -0.15, -0.35] };
    }
    {
      const a = headOf(phoebus);
      const b2 = headOf(pip);
      const M = a.clone().lerp(b2, 0.5);
            cam.setShot({ pos: [M.x + 0.6, M.y + 2.4, M.z + 1.4], look: [M.x, M.y - 0.08, M.z], pos2: [M.x + 0.45, M.y + 1.95, M.z + 1.1], look2: [M.x, M.y - 0.1, M.z], dur: 9, rate: 2, fit: () => cats(), snap: true }); // (from above: his tail over her, both faces, the snow in the window)
      cam.insertHold = g.time + 0.12; // (the frame of the cut, while the camera lands)
    }
    await W0(g.wait(6.5));
  }

  // ==============================================================================================================================
  // BEAT 8: the Register's last page
  // ==============================================================================================================================
  async function finalEntries(W0, startBeat) {
    const S = B.seam;
    g.save.beat(8);
    state.beat = '8 last page';
    S.takeControl();
    if (startBeat === 8) {
      // (a resume: the hall, the two of them asleep behind the book)
      hall().enter(true);
      g.setArea('garden');
      B.apartOff = true;
      g.noSeparate = true;
      for (const c of cats()) reset(c);
      const bd = hall().bed;
      phoebus.setPos(bd.x + 0.2, bd.z - 0.45, 0.4);
      pip.setPos(bd.x - 0.2, bd.z + 0.15, -1.35);
      for (const c of cats()) {
        c.supportY = bd.top + 0.02;
        c.collide = false;
        c.anim.eyesShut = 1;
      }
      // (as the bed scene left them: she curled on her side, her face up; he lying, his face to us, his tail round her)
      phoebus.mode = 'lie';
      phoebus.look(0.25, 0.2);
      pip.mode = 'flop';
      pip.anim.flopSide = -1;
      pip.anim.flopCurl = 0.6;
      phoebus.mode = 'lie';
      for (let i = 0; i < 60; i++) {
        phoebus.anim.update(1 / 30, 0);
        pip.anim.update(1 / 30, 0);
      }
      settleContact(pip, phoebus, phoebus.pos.x - pip.pos.x, phoebus.pos.z - pip.pos.z);
      {
        const hb = phoebus.heading + PI;
        phoebus.anim.tailLay = { yaws: [hb + 1.35, hb + 1.8, hb + 2.3, hb + 2.8, hb + 3.25, hb + 3.6], pitches: [-0.6, -0.15, 0.35, 0.2, -0.15, -0.35] };
      }
      const M = headOf(phoebus).lerp(headOf(pip), 0.5);
      cam.setShot({ pos: [M.x + 0.45, M.y + 1.95, M.z + 1.1], look: [M.x, M.y - 0.1, M.z], rate: 9, fit: () => cats(), snap: true });
      cam.insertHold = g.time + 0.12; // (the frame of the cut, while the camera lands)
      cam.snap();
      snd.loop('purr', true, { volume: 0.42, fade: 1 });
      ui.fade(0, 900);
      await W0(g.wait(1.0));
    }
    const reg = story.register;
    const labels = reg.warmthLabels;
    const things = story.things;
    const n0 = Object.values(things).filter((t) => t && t.sit).length;
    const entries = story.finalEntries.map((e) => ({ ...e, label: labels[e.warmth] }));
    const rows = page.build({ title: reg.title, sub: reg.subtitle }, n0 + 1, entries);
    B.rows = rows;
    // the book opens by itself (the pages riffle to the last one)
    snd.sfx('bookOpen');
    await W0(run(1.3, (u) => page.setOpen(sm(u))));
    for (let i = 0; i < 3; i++) {
      snd.sfx('pageTurn', { volume: 0.8 - i * 0.2 });
      await W0(g.wait(0.16));
    }
    await W0(g.wait(1.6));
    // the two entries, one after the other: the name; the paws pressed in; the note
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const e = entries[i];
      state.beat = '8 last page: ' + e.name;
      const pip_ = e.hand === 'pip';
      const write = async (w, ink) => {
        const cps = pip_ ? 6.2 : 9.5;
        const chars = Math.max(1, ink.len / (pip_ ? 11 : 12));
        const dur = chars / cps;
        let nextScratch = 0;
        const t0 = g.time;
        await W0(g.waitFor(() => {
          let u = (g.time - t0) / dur;
          // (her hand stops now and then, the way a kitten's would, to think about the next letter)
          if (pip_) u = u + Math.sin(u * 23) * 0.012 - Math.max(0, Math.sin(u * 7.3)) * 0.02;
          u = Math.min(1, Math.max(0, u));
          w.set(u);
          if (g.time >= nextScratch && u < 1) {
            snd.sfx('pen', { volume: pip_ ? 0.6 : 0.75, pitch: pip_ ? 1.15 : 0.95 });
            nextScratch = g.time + (pip_ ? 0.24 : 0.17) + Math.random() * 0.08;
          }
          return u >= 1;
        }));
      };
      await write(r.nm, r.nmInk);
      await W0(g.wait(0.5));
      // the paws, pressed in one at a time
      for (let k = 0; k < r.paws.length; k++) {
        const pw = r.paws[k];
        snd.sfx('knock', { volume: 0.12, pitch: pip_ ? 2.4 : 1.9 });
        await W0(run(0.22, (u) => {
          pw.style.opacity = String(u);
          pw.style.transform = `scale(${(1.5 - 0.5 * sm(u)).toFixed(3)}) rotate(var(--tilt, 0deg))`;
        }));
        await W0(g.wait(pip_ ? 0.24 : 0.14));
      }
      await W0(run(0.6, (u) => (r.lbl.style.opacity = String(u))));
      await W0(g.wait(0.4));
      await write(r.nt, r.ntInk);
      await W0(g.wait(i === 0 ? 2.4 : 4.2));
    }
    // and the book closes
    state.beat = '8 last page: closing';
    await W0(run(1.1, (u) => page.setOpen(1 - sm(u))));
    snd.sfx('bookClose');
    page.hide();
    await W0(g.wait(0.6));
    snd.loop('purr', false, { fade: 2.5 });
    B.purrOn = false;
    await W0(ui.fade(1, 2200));
    await W0(g.wait(1.0));
  }

  // ==============================================================================================================================
  // BEAT 9: the coda. Spring again; ten o'clock; two cats walk down the garden; the sunbeam arrives on the flagstone as they do.
  // ==============================================================================================================================
  async function coda(W0, startBeat) {
    const S = B.seam;
    g.save.beat(9);
    state.beat = '9 coda';
    S.takeControl();
    ui.fade(1, 0);
    if (hall().on) hall().leave();
    B.apartAnchor = null;
    B.apartOff = false;
    Hm.show(false);
    g.tender.tuck(false);
    g.purrScripted = false;
    snd.loop('purr', false, { fade: 0.5 });
    bl().showTrail(false);
    g.dressing.dress('spring');
    g.world.beamK = 0;
    g.setArea('garden');
    cam.setStage('summer');
    for (const c of cats()) reset(c);
    phoebus.collide = false;
    pip.collide = false;
    g.noSeparate = false;
    if (hasMouse()) mouse().group.visible = false;
    snd.amb('springMorning');
    snd.music.play('finale', { fade: 1.5 });
    // two cats walk down the garden, side by side (she is nearly his size), toward the flagstone; the camera waits for them there
    const end = { x: F.x + 0.15, z: F.z - 0.4 };
    phoebus.setPos(end.x + 0.75, end.z - 7.2, 0.05);
    pip.setPos(end.x - 0.45, end.z - 7.1, 0.05);
    // (the camera on the lawn beside their way, low; it drifts round in front of the flagstone as they reach it)
    const camAt = [F.x + 1.35, 0.85, F.z - 2.7];
    const lookAt = [F.x - 0.05, 0.42, F.z - 0.4];
    cam.setShot({ pos: [F.x + 2.4, 0.95, F.z - 4.6], look: [F.x - 0.4, 0.35, F.z - 3.2], pos2: camAt, look2: lookAt, dur: 9, rate: 9, snap: true, fit: () => cats() });
    cam.insertHold = g.time + 0.12; // (the frame of the cut, while the camera lands)
    cam.snap();
    ui.fade(0, 1600);
    phoebus.express('content');
    pip.express('happy');
    const a = phoebus.goTo(end.x + 0.38, end.z, { ghost: true, speed: 0.95, tol: 0.06 });
    const b2 = pip.goTo(end.x - 0.4, end.z + 0.08, { ghost: true, speed: 0.95, tol: 0.06 });
    // (the sun comes round onto the flagstone as they reach it)
    g.wait(5.4).then(() => g.tween((u) => (g.world.beamK = sm(u)), 2.6));
    g.wait(2.4).then(() => {
      pip.look(0.5, -0.05);
      phoebus.look(-0.3, 0);
    });
    g.wait(4.2).then(() => {
      pip.look(0, 0);
      phoebus.look(0, 0);
    });
    await W0(Promise.race([Promise.all([a, b2]), g.wait(10)]));
    await W0(g.wait(0.6));
    // they sit, side by side, in it, facing out over the garden (and us), the way they sat in it on the first day
    phoebus.face(PI - 0.2);
    pip.face(PI + 0.2);
    await W0(g.wait(0.5));
    phoebus.mode = 'sit';
    pip.mode = 'sit';
    pip.lookAtPoint(F.x, F.z + 2, -0.75); // (up, into the light)
    phoebus.express('content');
    await W0(g.wait(1.6));
    const two = () => {
      const M = headOf(phoebus).lerp(headOf(pip), 0.5);
      cam.setShot({ pos: [M.x + 0.15, M.y + 0.12, M.z - 1.8], look: [M.x, M.y - 0.04, M.z], rate: 2.0, fit: () => cats(), snap: true });
      cam.insertHold = g.time + 0.12;
    };
    await S.playLines(W0, story.coda.common, {
      0: async () => {
        two();
        pip.lookAtPoint(phoebus.pos.x, phoebus.pos.z, -0.1);
        pip.express('happy');
        await g.wait(0.6);
      },
      1: async () => {
        phoebus.express('proud');
        phoebus.look(0.2, -0.35);
        await g.wait(1.1);
        phoebus.lookAtPoint(pip.pos.x, pip.pos.z, 0.05);
        phoebus.express('fond');
        await g.wait(0.6);
        phoebus.anim.slowBlink();
        await g.wait(0.6);
      },
    });
    dlg.hide();
    const st = leadingStyle();
    state.beat = '9 coda: ' + st;
    if (st === 'beside') await codaBeside(W0);
    else if (st === 'ahead') await codaAhead(W0);
    else await codaPace(W0);
    await W0(g.wait(2.0));
    await W0(ui.fade(1, 2600));
    await W0(g.wait(0.8));
  }

  /** beside: by the compost heap, a small round shape is waking up; Pip has sat beside it every day; she is there now */
  async function codaBeside(W0) {
    const S = B.seam;
    await W0(ui.fade(1, 900));
    g.setArea('allot');
    cam.setStage('allot');
    g.allot.root.visible = true;
    const k = K();
    k.area = 'allot';
    k.group.visible = true;
    k.setPos(NEST.x, NEST.z, PI / 2);
    B.conkerInNest = true;
    blanketInNest(true);
    k.y = 0.045;
    k.curl = 0.9;
    k.shiver = 0;
    k.sleepy = true;
    k.lookTarget = null;
    // (from the path, east of the nest, low: the greenhouse is just south of it and must not be between)
    const camB = { x: NEST.x + 1.7, z: NEST.z - 0.35 };
    pip.setPos(NEST.x - 0.12, NEST.z + 0.7, 0); // (on the far side of the nest from us: looking down into it, she looks our way)
    pip.mode = 'sit';
    pip.lookTarget = null;
    pip.look(0.1, 0.3);
    phoebus.lookTarget = null;
    phoebus.look(0, 0);
    faceCheat(pip, NEST, camB, 0.55);
    k.heading = Math.atan2(camB.x - NEST.x, camB.z - NEST.z) + 0.5;
    phoebus.setPos(HEAPSEAT.x, HEAPSEAT.z, PI / 2 + 0.5);
    phoebus.supportY = HEAPSEAT.y;
    phoebus.mode = 'sit';
    SOLIDS.exempt.add('compost');
    const occ = g.world.occluders.find((o) => o.id === 'compost');
    if (occ) occ.disabled = true;
    shot([camB.x, 0.62, camB.z], [NEST.x - 0.1, 0.42, NEST.z + 0.25], () => [pip, k.asCat, phoebus], { rate: 2.2 });
    cam.snap();
    ui.fade(0, 1100);
    await S.playLines(W0, story.coda.beside, {
      0: async () => {
        await g.wait(1.4);
        // he wakes: uncurls, the snout first, a twitch of the nose, the eyes open, and he looks up, and she is there
        k.curl = 0.5;
        await g.wait(1.0);
        k.curl = 0.12;
        k.sleepy = false;
        k.talking = true;
        await g.wait(0.6);
        k.talking = false;
        k.lookTarget = { x: pip.pos.x, z: pip.pos.z, pitch: 0.5 };
        pip.lookTarget = null;
        pip.look(0.15, 0.4); // (down, in front of her, into the nest: her face is ours)
        pip.express('happy');
        await g.wait(1.2);
        await pip.anim.perform('slowBlink', { hold: 0.3 });
        await g.wait(0.4);
        k.scrunch(0.6); // (he does it back: nearly; less like a sneeze)
        await g.wait(1.4);
        phoebus.lookAtPoint(NEST.x, NEST.z, 0.6);
        phoebus.express('fond');
        await g.wait(1.2);
      },
    });
    dlg.hide();
  }
  const HEAPSEAT = { x: C.x + 0.15, z: C.z + 0.1, y: 0.97 };

  /** ahead: Pip is already on top of a fence he has never crossed, looking back at him. "Race you." */
  async function codaAhead(W0) {
    const S = B.seam;
    const fx = -6.93;
    const fz = F.z - 2.1;
    const ftop = 1.78;
    const camPos = [F.x + 0.9, 0.75, F.z - 2.9];
    shot(camPos, [(F.x + fx) / 2 - 0.2, 0.9, F.z - 1.2], cats, { rate: 2.2 });
    // (before the line: "already" on top of it) she is off, across the lawn, a run and a leap, and up on top of the fence
    pip.mode = 'stand';
    pip.express('happy');
    // (he turns where he sits, to watch her go: three-quarters to us, his face toward the fence)
    phoebus.face(Math.atan2(fx - phoebus.pos.x, fz - phoebus.pos.z) + 0.55);
    phoebus.lookAtPoint(fx, fz, -0.4);
    await W0(pip.goTo(-2.6, fz - 0.55, { ghost: true, speed: 3.6, tol: 0.15 })); // (round the front of the shed, not through its corner)
    await W0(pip.goTo(fx + 1.15, fz + 0.2, { ghost: true, speed: 3.6, tol: 0.08 }));
    pip.faceToward(fx, fz);
    await W0(g.wait(0.15));
    await W0(S.hop(pip, fx + 0.06, fz, ftop, { dur: 0.85, arc: 0.45 }));
    pip.supportY = ftop;
    pip.face(PI / 2 + 0.6);
    await W0(g.wait(0.4));
    await S.playLines(W0, story.coda.ahead, {
      0: async () => {
        // she turns, and looks back at him
        pip.lookAtPoint(phoebus.pos.x, phoebus.pos.z, 0.25);
        phoebus.express('stunned');
        await g.wait(1.0);
        phoebus.express('fond');
      },
      1: async () => {
        // (close on her, up there, looking back down at him)
        S.shotOn(pip, { dist: 1.9, side: 0.3, h: 0.1, lookDy: -0.02, fit: [pip], heading: Math.atan2(phoebus.pos.x - pip.pos.x, phoebus.pos.z - pip.pos.z) }); // (from his way: where she is looking)
        pip.express('happy');
        pip.anim.excite = 1;
        await g.wait(0.8);
        pip.anim.excite = 0;
        phoebus.express('proud');
        phoebus.mode = 'stand';
        await g.wait(0.6);
      },
    });
    dlg.hide();
  }

  /** pace: the robin lands on the flagstone next to Pip. It stays. */
  async function codaPace(W0) {
    const S = B.seam;
    const robin = g.birds.birds.find((b) => b.sp.id === 'robin');
    const spot = { x: pip.pos.x - 0.55, z: pip.pos.z - 0.25 };
    const M = headOf(phoebus).lerp(headOf(pip), 0.5);
    shot([M.x - 0.3, M.y + 0.14, M.z - 1.9], [M.x - 0.2, M.y - 0.18, M.z], cats, { rate: 2.0 });
    await S.playLines(W0, story.coda.pace, {
      0: async () => {
        await g.wait(0.6);
        if (robin) {
          robin._release && robin._release();
          robin.pos.x = spot.x - 3.5;
          robin.pos.y = 2.4;
          robin.pos.z = spot.z - 2.5;
          robin.state = 'perched';
          let landed = false;
          robin.flyFree(spot.x, g.world.heightAt(spot.x, spot.z) + 0.02, spot.z, { T: 1.7, arc: 0.6, onLand: () => (landed = true) });
          await g.waitFor(() => landed || robin.state !== 'flying');
          robin.placeOnGround(spot.x, spot.z, { stay: true });
          robin.tame = true;
          B.robinHold = robin;
        }
        // she turns her head, very slowly, and looks at it; it looks at her; nobody moves
        pip.lookAtPoint(spot.x, spot.z, 0.45);
        pip.express('content');
        phoebus.lookAtPoint(spot.x, spot.z, 0.4);
        await g.wait(1.6);
        await pip.anim.perform('slowBlink', { hold: 0.4 });
        await g.wait(2.0);
        phoebus.express('fond');
        phoebus.lookAtPoint(pip.pos.x, pip.pos.z, 0.1);
        await g.wait(1.2);
      },
    });
    dlg.hide();
  }

  // ==============================================================================================================================
  // BEAT 10: the end
  // ==============================================================================================================================
  async function endCard(W0, startBeat) {
    g.save.beat(10);
    state.beat = '10 end card';
    ui.fade(1, 0);
    g.save.finish();
    snd.music.stinger('chapterEnd');
    const ec = story.endCard;
    final.show({ heading: ec.heading, sub: ec.sub, dedication: ec.dedication, totals: totals(), keepsakes: keepsakes(), chapters: CHAPTERS.filter((c) => c.built).map((c) => ({ id: c.id, numeral: c.numeral, season: c.season, title: c.title })) });
    g.setMode('end');
    void W0;
    void startBeat;
  }
  /** Across all four chapters, including the two entries on the last page. */
  function totals() {
    const sv = (g.save.data && g.save.data.chapters) || {};
    let sat = 0;
    let satT = 0;
    for (const c of CHAPTERS) {
      if (!c.built) continue;
      const play = c.story.play;
      const sitIds = Object.entries(play.things || {}).filter(([, t]) => t && t.sit).map(([id]) => id);
      const cur = c.id === g.chapterDef.id;
      const reg = cur ? state.register : (sv[c.id] && sv[c.id].register) || {};
      sat += sitIds.filter((id) => reg[id]).length;
      satT += sitIds.length;
    }
    // (moments are not counted: the keepsake list below the totals names the ones this player was there for)
    return [
      { k: 'Things sat on', v: `${sat} of ${satT}` },
      { k: 'Entries in the Register', v: `${sat + story.finalEntries.length}` },
    ];
  }
  B.totals = totals;
  /** the titles of the moments found, chapter by chapter, across the whole game */
  function keepsakes() {
    const sv = (g.save.data && g.save.data.chapters) || {};
    return CHAPTERS.filter((c) => c.built).map((c) => {
      const cur = c.id === g.chapterDef.id;
      const archived = sv[c.id]?.keepsakes || sv[c.id]?.moments || {};
      const mo = cur ? { ...archived, ...state.moments } : archived;
      return { season: c.season, titles: foundTitles(c.id, mo, c.story.play) };
    });
  }
  B.keepsakes = keepsakes;

  // ------------------------------------------------------------------------------------------------ the robin stays
  const robinUpdate = () => {
    const r = B.robinHold;
    if (!r) return;
    if (r.gr) r.gr.life = 99;
    if (g.mode !== 'convo' && g.mode !== 'end') {
      r.tame = false;
      B.robinHold = null;
    }
  };
  // ------------------------------------------------------------------------------------------------ touching, never through
  // In Winter's scripted scenes the cats lie and sit against each other (the bed, the nest, the flagstone), and a pose that eases in
  // (a lean, a curl, a head turned) can carry a head into the other cat. While a scene has the cats (not in play), she is slid, a few
  // millimetres a frame, out of him along the line between them, until their true volumes just touch.
  function keepApart() {
    if (g.chapterDef.id !== 'winter' || g.mode === 'play' || !phoebus.root.visible || !pip.root.visible || B.apartOff) return;
    if (pip.visibleScale < 0.99 || phoebus.visibleScale < 0.99) return;
    if (pip.crossing) return; // (going through the hole in the fence: she stays on its line)
    const gp = g.tender.gap();
    if (gp >= 0.002) return;
    // (out along the line between the two spheres that are deepest in each other, by exactly as much as it takes: sliding her along the
    // line between their middles does little when they are side by side and her head has swung across into him)
    const x0 = pip.pos.x;
    const z0 = pip.pos.z;
    separate3D(pip, phoebus, 1, 0, { bodies: true, margin: 0.004 });
    let dx = pip.pos.x - x0;
    let dz = pip.pos.z - z0;
    let m = Math.hypot(dx, dz);
    if (m > 0.12) {
      dx *= 0.12 / m;
      dz *= 0.12 / m;
      m = 0.12;
    }
    // (where a scene has put her somewhere on purpose, the bed, she may be slid only a little way from it: she shifts, she does not leave)
    const an = B.apartAnchor;
    if (an && Math.hypot(x0 + dx - an.x, z0 + dz - an.z) > an.max) m = 0;
    if (m <= 0) {
      dx = dz = 0;
    }
    pip.pos.x = x0 + dx;
    pip.pos.z = z0 + dz;
    // (and the body with it, this frame: what is drawn, and measured, is where she is now)
    pip.root.position.x = pip.pos.x;
    pip.root.position.z = pip.pos.z;
    pip.root.updateMatrixWorld(true);
    if (m <= 0) return;
    // (a scripted step whose end is in him: she has got as close as she can, and that is where she stops)
    const t = pip.task;
    if (t && Math.hypot(t.x - pip.pos.x, t.z - pip.pos.z) < 0.45) pip.cancelTask();
  }
  B.keepApart = keepApart;
  /** curled up: she is slid in toward him until they just touch (their true volumes, this pose) */
  function snuggle(max = 0.4) {
    let moved = 0;
    for (let i = 0; i < 60 && moved < max; i++) {
      const gp = g.tender.gap();
      if (gp < 0.008) break;
      let dx = phoebus.pos.x - pip.pos.x;
      let dz = phoebus.pos.z - pip.pos.z;
      const l = Math.hypot(dx, dz) || 1;
      const st = Math.min(0.02, gp - 0.004);
      pip.pos.x += (dx / l) * st;
      pip.pos.z += (dz / l) * st;
      pip.root.position.x = pip.pos.x;
      pip.root.position.z = pip.pos.z;
      pip.root.updateMatrixWorld(true);
      moved += st;
    }
    return moved;
  }
  B.snuggle = snuggle;
  const upd0 = B.update;
  B.update = (dt) => {
    upd0(dt);
    robinUpdate();
    keepApart();
  };
  void clamp;
  void runIdAt;
  return B;
}
