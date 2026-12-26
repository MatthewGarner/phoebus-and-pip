import * as THREE from 'three';
import { summerLawnTexture } from './summerGarden.js';
import { createOrchard } from './orchard.js';
import { shadeLawn } from './planting.js';
import { AUTUMN_TINT, autumnise } from './autumnGarden.js';
import { wintrise } from './winterGarden.js';

/**
 * Season dressing: one persistent map, re-dressed. A dressing is a table of palette/light/sky/foliage/ground values;
 * `dress(name)` applies one over the world. Spring is the table that matches how the world was built, so dressing
 * 'spring' again puts everything back exactly. To add art for a season, extend its table (and `extra` for props).
 */
const C = (hex) => new THREE.Color(hex);
export const DRESSINGS = {
  spring: { lawn: 0xffffff, outer: 0x8fc96a, decor: 0xffffff, crown: 0xffffff, crownScale: 1, crownVisible: true, petal: 0xffd9e4, petalSize: 1, petalsOn: true, snow: 0, sun: 0xfff5ee, hemi: 0xfbf6ff, sky: 0xffffff, fog: 0xfff0dc, sunI: 1.09, hemiI: 1.09, sunOffset: [-8, 11, 6] },
  // summer is real art, not a palette: its own lawn texture, leafy tree, flowerbed, props and the allotments (see applyWorld)
  summer: { lawn: 0xffffff, outer: 0x6aa84a, decor: 0xbfe0a4, crown: 0xffffff, crownScale: 1, crownVisible: false, petal: 0xffffff, petalSize: 0.6, petalsOn: false, snow: 0, sun: 0xfff7de, hemi: 0xe8fbff, sky: 0xf4ffff, fog: 0xfff3d5, sunI: 1.12, hemiI: .98, sunOffset: [-4.2, 15.5, -1.4] },
  // autumn is Summer's map re-dressed (see applyWorld and world/autumnGarden.js); its light is set by dusk(k) as the evening comes on
  autumn: { lawn: 0xd8c08a, outer: 0x8a8a4a, decor: 0xc8a868, crown: 0xff9a3a, crownScale: 1, crownVisible: false, petal: 0xe8742a, petalSize: 1.7, petalsOn: false, snow: 0, sun: 0xffc98a, hemi: 0xffe0c0, sky: 0xffe0c4, fog: 0xffe6cc, sunI: 0.9, hemiI: 0.95, sunOffset: [-12, 5.2, 4.5] },
  // winter is Summer's map under the first snow (see applyWorld and world/winterGarden.js): a low pale sun from the side, long blue shadows
  winter: { lawn: 0xffffff, outer: 0xf2f4f8, decor: 0xffffff, crown: 0xd0dae8, crownScale: 1, crownVisible: false, petal: 0xffffff, petalSize: 0.7, petalsOn: false, snow: 0, sun: 0xfff5ff, hemi: 0xcddcff, sky: 0xffffff, fog: 0xe4e9f2, sunI: 1.09, hemiI: 1.15, sunOffset: [-11.5, 6.8, -3.6] },
};

export function createDressing(game) {
  const { world, lighting, scene } = game;
  // a thin white cover over the whole garden for snow (hidden unless it is winter)
  const snow = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 24),
    new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })
  );
  snow.rotation.x = -Math.PI / 2;
  snow.position.y = 0.012;
  snow.visible = false;
  snow.renderOrder = 1;
  scene.add(snow);
  const orchard = createOrchard(scene);
  const springLawnMap = world.lawn.material.map;
  let summerLawn = null;
  const SPRING_ONLY_SECTIONS = ['cardboard box', 'boots', 'watering can + puddle', 'gnome', 'the escaped sock (lies on the lawn)', 'bucket', 'molehill', 'a small patch of sun', 'tennis ball', 'wheelbarrow', 'snail', 'frog', 'trowel (on the bench)', 'butterfly + a falling petal'];
  const KEEP_IN_SUMMER = ['house', 'fenceL', 'fenceR', 'fenceF', 'tree', 'shed', 'pots', 'washingLine', 'bench'];
  world.allOccluders = world.occluders.slice();
  /** one season's world: what is in the garden, which occluders are live, where the sun is */
  const applyWorld = (name) => {
    const autumn = name === 'autumn';
    const winter = name === 'winter';
    const summer = name === 'summer' || autumn || winter; // (Autumn and Winter are Summer's map: everything below that says `summer` is true for them too, unless it says otherwise)
    const cold = autumn || winter; // (the summer things are put away)
    // the lawn
    world.lawn.material.map = summer ? (summerLawn ||= shadeLawn(summerLawnTexture(), world.stones)) : springLawnMap;
    world.lawn.material.needsUpdate = true;
    // Spring's own things (`seasonOk` records that the season shows it, so the culling below never brings it back)
    const setVis = (o, v) => {
      o.userData.seasonOk = v;
      o.visible = v;
    };
    for (const id of ['trough', 'butt', 'springDeco']) if (world.groups[id]) setVis(world.groups[id].mesh, !summer || (cold && id === 'butt') || (winter && id === 'trough'));
    for (const o of world.springStatics) setVis(o, !summer);
    world.trough.clearReflections(); // also when leaving a scene mid-ripple
    for (const m of world.variantMeshes.spring || []) setVis(m, !summer);
    for (const m of world.variantMeshes.summer || []) setVis(m, summer && !(cold && m.name === 'fenceF')); // (the far fence's hole is worn bigger by Autumn)
    for (const m of world.variantMeshes.worn || []) setVis(m, cold);
    for (const m of world.variantMeshes.wornEarth || []) setVis(m, autumn);
    if (world.farDecor) setVis(world.farDecor, !summer);
    const secs = game.props.sections || {};
    for (const k of SPRING_ONLY_SECTIONS) for (const o of secs[k] || []) o.visible = !summer;
    // Mister Mouse and the ball are carried over from Spring only if the save says so (the moments show them)
    if (summer) {
      for (const o of (secs['lump + Mister Mouse'] || []).slice(0, 1)) o.visible = false;
      game.props.lump.gone = true;
    } else for (const o of (secs['lump + Mister Mouse'] || []).slice(0, 1)) o.visible = true;
    // Summer's art
    game.summerGarden.root.visible = summer;
    game.allot.root.visible = summer;
    game.allot.distant.visible = false;
    // Autumn: the summer things are put away (the lounger and everything on it, the paddling pool), nothing flies, the plants turn,
    // the pear tree is half bare, and Autumn's own pieces come out
    {
      const sg = game.summerGarden;
      const putAway = [sg.lounger.group, ...Object.values(sg.lounger.things), sg.pool.group, sg.crown.mesh, sg.tree.crown.pears, sg.bees.mesh, sg.butterflies.mesh, game.allot.bees.mesh, game.allot.butterflies.mesh];
      for (const o of putAway) o.visible = !cold;
      // (Winter: the washing is in, the mower is in the shed, the summer bed is bare)
      for (const o of [sg.basket.group, sg.mower.group, ...(sg.bedMeshes || [])]) o.visible = !winter;
      AUTUMN_TINT.value = autumn ? 1 : 0;
      if (game.autumnGarden) {
        game.autumnGarden.show(autumn);
        if (autumn) game.autumnGarden.attachCrown();
      }
      if (game.allot.catmintBrown) {
        game.allot.catmintMesh.visible = !cold;
        game.allot.catmintBrown.visible = cold;
      }
      // Winter: the first snow (world/winterGarden.js): snow on every top surface by the shader, and Winter's own pieces
      if (game.winterGarden) {
        if (winter && !applyWorld.snowed) {
          applyWorld.snowed = true;
          const skip = new Set([game.allot.hens.group]);
          const roots = [sg.root, game.allot.root, game.allot.distant, ...world.solidMeshes, ...world.decorBandMeshes, ...Object.values(world.variantMeshes).flat(), world.lawn, world.outer, world.decorMesh, world.crown.mesh, game.winterGarden.root, game.winterGarden.allotRoot];
          for (const g0 of Object.values(world.groups)) if (g0.mesh) roots.push(g0.mesh);
          for (const r0 of roots) {
            if (!r0) continue;
            const walk = (o) => {
              if (skip.has(o)) return;
              if (o.isMesh && o.material && !/compost|hollow|conker|snowmanCarrot|iceBubbles/i.test(o.name + ' ' + (o.parent ? o.parent.name : ''))) for (const m of [].concat(o.material)) wintrise(m);
              for (const c of o.children) walk(c);
            };
            walk(r0);
          }
        }
        game.winterGarden.show(winter);
        world.lawn.position.y = winter ? 0.065 : 0; // the snow covers the stepping stones
        for (const o of (game.props.sections || {})['hose (from the tap to the sprinkler)'] || []) o.visible = !winter;
        if (game.allot.ghGlass) {
          const gm = game.allot.ghGlass.material;
          gm.userData.base ||= { opacity: gm.opacity, emissive: gm.emissive.getHex() };
          gm.opacity = gm.userData.base.opacity; // (no more opaque than in summer: a cat inside must still be seen) // (white with frost on the inside)
          gm.emissive.setHex(winter ? 0xb4bed0 : gm.userData.base.emissive);
        }
        if (game.allot.steam) game.allot.steam.level = winter ? 0.7 : 0.5;
        lighting.hemi.groundColor.setHex(winter ? 0xc4cfe4 : 0xe2c9bf); // (the light bounces off snow, not grass)
      }
      if (game.allot.hens.roost) game.allot.hens.roost(autumn ? game.autumnGarden.roost : null);
      if (summer && !applyWorld.tinted) {
        applyWorld.tinted = true;
        // (the plants only: anything built of wood, glass, brick, cloth or tin keeps its colour)
        const keepNames = /allotShed|greenhouse|henRun|henHouse|scarecrow|deckchair|beehive|tank|allotEdge|allotClutter|herbBed|basket|kitchenWindow|mower|eveningProps|loungerThing|lounger|pool|duck|roost|summerClutter|pearTrunk|pearBranch|autumn/i;
        for (const r of [sg.root, game.allot.root, game.allot.distant]) {
          r.traverse((m) => {
            if (!m.isMesh || !m.material || m.material.isMeshBasicMaterial) return;
            let named = m.name;
            for (let p = m.parent; p && !named; p = p.parent) named = p.name;
            if (keepNames.test(m.name) || keepNames.test(m.parent && m.parent.name) || /autumn/i.test(named)) return;
            if (m === sg.crown.mesh) return;
            autumnise(m.material, 0.9);
          });
        }
        autumnise(world.decorMesh.material, 0.75);
        autumnise(world.lawn.material, 0.6); // (the lawn goes over too: dry, gold-brown grass, not summer's green)
        autumnise(world.outer.material, 0.6);
        if (world.decorBandMeshes) for (const m of world.decorBandMeshes) autumnise(m.material, 0.75);
      }
    }
    cullState = 'both';
    if (summer) {
      world.crown.mesh.visible = false;
      game.summerGarden.crown.mesh.visible = true;
    }
    // occluders (the camera's array is this very array)
    const keep = summer
      ? [...world.allOccluders.filter((o) => KEEP_IN_SUMMER.includes(o.id) || (cold && o.id === 'butt') || (winter && o.id === 'trough')), ...game.summerGarden.occluders.filter((o) => !(cold && (o.id === 'lounger' || o.id === 'pool'))), ...game.allot.occluders, ...(winter && game.winterGarden ? game.winterGarden.occluders : [])]
      : world.allOccluders;
    // (the shed's eaves and step reach further than its box: seen from the house side of the garden its corner hides a cat walking past, so in Summer it fades a little sooner)
    const shed = world.allOccluders.find((o) => o.id === 'shed');
    if (shed) {
      shed.baseBoxes ||= shed.boxes.map((b) => b.clone());
      shed.boxes = shed.baseBoxes.map((b) => (summer ? b.clone().expandByVector(new THREE.Vector3(0.5, 0, 0.3)) : b.clone()));
    }
    world.occluders.length = 0;
    world.occluders.push(...keep);
    // (Summer's leafy crown fades in a round hole round each cat, in its own shader (world/pearTree.js); the wood is in the occluder)
    const tree = world.allOccluders.find((o) => o.id === 'tree');
    if (tree && !tree.materials.includes(game.summerGarden.tree.woodMat)) tree.materials.push(game.summerGarden.tree.woodMat); // (the trunk and branches fade as one when they hide a cat; the leaves have their own hole)
    // the sun: high and a little behind in summer (short, soft shadows); Spring's low morning sun otherwise
    const so = DRESSINGS[name].sunOffset || [-9, 12, -2];
    lighting.setSunOffset(so[0], so[1], so[2]);
  };
  // Summer: only the half of the map the camera can see is drawn (the other half costs triangles in both passes for nothing)
  let cullState = 'both';
  const gardenParts = () => [world.planting.root, ...world.solidMeshes, ...world.decorBandMeshes, ...Object.values(world.variantMeshes).flat(), game.summerGarden.root, world.lawn, ...(api.current === 'autumn' && game.autumnGarden ? [game.autumnGarden.root] : []), ...(api.current === 'winter' && game.winterGarden ? [game.winterGarden.root] : [])];
  let held = false;
  // Summer: small static pieces far from the camera are not drawn (FAR_CULL), and small ones away from the action do not cast shadows (SHADOW_CULL):
  // each costs a draw call in the main pass and again in the shadow pass, and at that distance the picture is the same without them.
  const SUMMER_SHADOW = 11.5;
  const FAR_CULL = 18;
  const SHADOW_CULL = 9;
  const KEEP_LANDMARKS = ['allotEdge', 'allotTrees', 'allotShed', 'greenhouse', 'tank', 'scarecrow', 'beehive', 'beans', 'compost', 'marrow'];
  let farList = null;
  let farAt = 0;
  const _cp = new THREE.Vector3();
  const farCull = () => {
    if (!farList) {
      farList = [];
      for (const root of [game.allot.root, game.summerGarden.root]) {
        root.updateMatrixWorld(true);
        root.traverse((c) => {
          if (!c.isMesh) return;
          const own = c.parent === root;
          const landmark = KEEP_LANDMARKS.includes(c.name) || KEEP_LANDMARKS.includes(c.parent.name) || /eveningProps/i.test(c.name + c.parent.name);
          const f = { c, box: new THREE.Box3().setFromObject(c), far: own && root === game.allot.root && !landmark && !c.material.transparent && !c.userData.noCull, cast: c.castShadow && !landmark, was: c.castShadow };
          const sz = f.box.getSize(new THREE.Vector3());
          if (Math.max(sz.x, sz.z) > 6) f.cast = false; // (a big piece, a hedge or a lawn edge, keeps its shadow)
          if (f.far || f.cast) farList.push(f);
        });
      }
    }
    const t = game.time || 0;
    if (t - farAt < 0.2) return;
    farAt = t;
    _cp.copy(game.camera.position);
    const lx = game.cam.look.x;
    const lz = game.cam.look.z;
    for (const f of farList) {
      if (f.far) f.c.visible = held ? true : f.box.distanceToPoint(_cp) < FAR_CULL;
      if (f.cast) {
        const dx = Math.max(f.box.min.x - lx, 0, lx - f.box.max.x);
        const dz = Math.max(f.box.min.z - lz, 0, lz - f.box.max.z);
        f.c.castShadow = held || Math.hypot(dx, dz) < SHADOW_CULL;
      }
    }
  };
  const cull = () => {
    if (api.current !== 'summer' && api.current !== 'autumn' && api.current !== 'winter') return;
    farCull();
    if (held) return;
    const z = game.cam.look.z;
    const garden = !(game.area === 'allot' && z > 17.5);
    const allot = !(game.area === 'garden' && z < 4.5);
    const key = `${garden}${allot}`;
    if (key === cullState) return;
    cullState = key;
    for (const o of gardenParts()) o.visible = garden && (o.userData.seasonOk ?? true);
    game.allot.root.visible = allot;
    game.allot.distant.visible = !allot;
    world.planting.plots.visible = allot;
  };
  // ---- the end of the day (Summer beats 6 to 8): a low warm sun behind the cats, long soft shadows, a peach-and-dusk sky, the windows lit ----
  const EVE = {
    sun: C(0xffd8a0), hemi: C(0xd9c9ff), sky: C(0xffffff), fog: C(0xffdcc4),
    sunI: 1.55, hemiI: 0.82, sunOffset: [-3.6, 4.6, 13.5],
    horizon: C(0xffc99a), top: C(0x7b8fcf), horizon0: C(0xfff1d3), top0: C(0x4d9fd2),
    lawn: C(0xffe6bd), outer: C(0x7d9a4c), decor: C(0xd9bb8c),
  };
  const _c = new THREE.Color();
  const _s0 = DRESSINGS.summer;
  let eveK = 0;
  const evening = (k) => {
    eveK = k;
    const s = lighting.season;
    s.sun.setHex(_s0.sun).lerp(EVE.sun, k);
    s.hemi.setHex(_s0.hemi).lerp(EVE.hemi, k);
    s.sky.setHex(_s0.sky).lerp(EVE.sky, k);
    s.fog.setHex(_s0.fog).lerp(EVE.fog, k);
    s.sunI = _s0.sunI + (EVE.sunI - _s0.sunI) * k;
    s.hemiI = _s0.hemiI + (EVE.hemiI - _s0.hemiI) * k;
    const so = _s0.sunOffset;
    lighting.setSunOffset(so[0] + (EVE.sunOffset[0] - so[0]) * k, so[1] + (EVE.sunOffset[1] - so[1]) * k, so[2] + (EVE.sunOffset[2] - so[2]) * k);
    lighting.setShadowSize(SUMMER_SHADOW - 1 * k);
    lighting.setSky(_c.copy(EVE.horizon0).lerp(EVE.horizon, k).getHex(), new THREE.Color().copy(EVE.top0).lerp(EVE.top, k).getHex());
    world.lawn.material.color.setHex(0xffffff).lerp(EVE.lawn, k);
    world.outer.material.color.setHex(_s0.outer).lerp(EVE.outer, k);
    world.decorMesh.material.color.setHex(_s0.decor).lerp(EVE.decor, k);
    lighting.cloudTint.setHex(0xfffdf9).lerp(EVE.horizon, k);
    game.houseLights && game.houseLights(k);
    game.world.beamBoost = 0;
    lighting.warm(k);
    lighting.atmosphere("summer", k);
  };
  // ---- Autumn: late afternoon going to dusk. 0 = the last of the afternoon (a low gold sun, long soft shadows); 1 = dusk (the sun on the
  // rooftops, the light going warm-to-blue, the windows lit). Dim is a mood: the hemisphere fill and the cool rim keep every cat readable ----
  const AFT = {
    sun: C(0xffc78a), hemi: C(0xf0dcc8), sky: C(0xffffff), fog: C(0xffd6b4), sunI: 1.2, hemiI: 0.95, sunOffset: [-12, 5.2, 4.5],
    horizon: C(0xffd29e), top: C(0x8aa6d8), lawn: C(0xe8bc82), outer: C(0x8f8a52), decor: C(0xd8b878), shadow: 13, cloud: C(0xf4d6c0),
  };
  const DUSK = {
    sun: C(0xff9c62), hemi: C(0x98a0d8), sky: C(0xc8c8f0), fog: C(0x8a88b8), sunI: 0.9, hemiI: 0.92, sunOffset: [-12, 3.4, 3.0],
    horizon: C(0xf3a878), top: C(0x34427e), lawn: C(0xa89480), outer: C(0x5a5a48), decor: C(0xa89878), shadow: 12, cloud: C(0x7a7096),
  };
  // ---- and on past dusk into the dark (k 1..2): moonlight, low and blue; the windows warm; a torch is what you see by ----
  const NIGHT = {
    sun: C(0x8090d0), hemi: C(0x5c68aa), sky: C(0x9098d0), fog: C(0x3a3c64), sunI: 0.5, hemiI: 0.66, sunOffset: [-4, 9, 10],
    horizon: C(0x4c4a7c), top: C(0x161c42), lawn: C(0x9a96a0), outer: C(0x44465a), decor: C(0x80808e), shadow: 12, cloud: C(0x4c4a6c),
  };
  let duskK = 0;
  const dusk = (k) => {
    duskK = k;
    const night = k > 1;
    const a = night ? DUSK : AFT;
    const b = night ? NIGHT : DUSK;
    const u = night ? Math.min(1, k - 1) : k;
    const s = lighting.season;
    s.sun.copy(a.sun).lerp(b.sun, u);
    s.hemi.copy(a.hemi).lerp(b.hemi, u);
    s.sky.copy(a.sky).lerp(b.sky, u);
    s.fog.copy(a.fog).lerp(b.fog, u);
    s.sunI = a.sunI + (b.sunI - a.sunI) * u;
    s.hemiI = a.hemiI + (b.hemiI - a.hemiI) * u;
    const o0 = a.sunOffset;
    const o1 = b.sunOffset;
    lighting.setSunOffset(o0[0] + (o1[0] - o0[0]) * u, o0[1] + (o1[1] - o0[1]) * u, o0[2] + (o1[2] - o0[2]) * u);
    lighting.setShadowSize(a.shadow + (b.shadow - a.shadow) * u);
    lighting.setSky(_c.copy(a.horizon).lerp(b.horizon, u).getHex(), new THREE.Color().copy(a.top).lerp(b.top, u).getHex());
    world.lawn.material.color.copy(a.lawn).lerp(b.lawn, u);
    world.outer.material.color.copy(a.outer).lerp(b.outer, u);
    world.decorMesh.material.color.copy(a.decor).lerp(b.decor, u);
    // the clouds take the evening's colour: a warm peach in the afternoon going to a dusky lilac-grey (never summer's white), then night
    lighting.cloudTint.copy(a.cloud).lerp(b.cloud, u);
    game.houseLights && game.houseLights(Math.min(1, 0.25 + k));
    if (game.autumnGarden) game.autumnGarden.moon.k = Math.max(0, Math.min(1, (k - 0.3) / 0.5));
    game.world.beamBoost = 0;
    lighting.warm(night ? 0.8 - 0.55 * u : 0.55 + 0.25 * k);
    lighting.atmosphere("autumn", k);
  };
  const api = {
    cull,
    /** Autumn's light: 0 = late afternoon, 1 = dusk, 2 = night (moonlight) */
    dusk,
    get duskK() {
      return duskK;
    },
    /** 0 = high summer, 1 = the last of the sun (see EVE above); in between is a blend */
    evening,
    get eveningK() {
      return eveK;
    },
    /** (tests) keep every part of the map drawn; releasing puts the culling back */
    holdCull(on) {
      if (api.current !== 'summer' && api.current !== 'autumn' && api.current !== 'winter') return;
      held = on;
      if (on) {
        cullState = 'both';
        for (const o of gardenParts()) o.visible = o.userData.seasonOk ?? true;
        game.allot.root.visible = true;
        game.allot.distant.visible = false;
        world.planting.plots.visible = true;
      } else cull();
    },
    current: 'spring',
    dress(name) {
      const d = DRESSINGS[name];
      if (!d) return false;
      api.current = name;
      world.planting.dress(name);
      orchard(name);
      world.lawn.material.color.setHex(d.lawn);
      world.outer.material.color.setHex(d.outer);
      world.decorMesh.material.color.setHex(d.decor);
      lighting.cloudTint.setHex(0xffffff);
      world.crown.mat.color.setHex(d.crown);
      world.crown.mesh.scale.setScalar(d.crownScale);
      world.crown.mesh.visible = d.crownVisible;
      const pm = world.petals.mesh;
      pm.material.color.setHex(d.petal);
      pm.visible = d.petalsOn;
      snow.visible = d.snow > 0;
      snow.material.opacity = d.snow;
      const s = lighting.season;
      s.sun.setHex(d.sun);
      s.hemi.setHex(d.hemi);
      s.sky.setHex(d.sky);
      s.fog.setHex(d.fog);
      s.sunI = d.sunI;
      s.hemiI = d.hemiI;
      lighting.warm(0);
      lighting.atmosphere(name);
      applyWorld(name);
      eveK = 0;
      if (name === 'autumn') {
        lighting.setShadowSize(13);
        dusk(duskK);
        return true;
      }
      if (name === 'winter') {
        lighting.setShadowSize(13);
        lighting.setSky(0xf4e8e0, 0x7ea6d1); // (a pale peach haze low down, a cold clear blue overhead)
        lighting.cloudTint.setHex(0xf2f2f6);
        return true;
      }
      lighting.setShadowSize(name === 'summer' ? SUMMER_SHADOW : name === 'autumn' ? 13 : 14); // (Summer's high sun throws short shadows, so a tighter shadow frustum keeps them crisp and cuts the shadow pass's draw calls)
      if (name === "summer") lighting.setSky(0xfff1d3, 0x4d9fd2);
      else lighting.setSky(0xfff3d3, 0x62b7e3);
      return true;
    },
  };
  return api;
}
