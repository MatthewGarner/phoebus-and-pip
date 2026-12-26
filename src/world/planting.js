import * as THREE from 'three';
import { mulberry } from '../util/geo.js';
import { LAYOUT as L, buildObstacles } from './layout.js';

const TAU = Math.PI * 2;
const ROSE = 0,
  DAISY = 1,
  COSMOS = 2,
  BLUE = 3;
const LEAF = 4,
  FROND = 5,
  GRASS = 6,
  STALK = 7;
const HIP = 8,
  OAT = 9,
  SEEDS = 10,
  PETAL = 11;

// Paint the specimens once. Each cell has a transparent gutter for the mipmaps.
// The leaves are neutral so the same paint can take all four seasons' colours.
function paintAtlas() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 768;
  const g = canvas.getContext('2d');
  const random = mulberry(715);
  const cell = (id, paint) => {
    g.save();
    g.translate(256 * (id % 4), 256 * Math.floor(id / 4));
    g.scale(2, 2);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    paint();
    g.restore();
  };
  const dab = (x, y, w, h, angle, colour) => {
    g.beginPath();
    g.ellipse(x, y, w, h, angle, 0, TAU);
    g.fillStyle = colour;
    g.fill();
  };
  const line = (x, y, u, v, x1, y1, width, colour) => {
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(u, v, x1, y1);
    g.strokeStyle = colour;
    g.lineWidth = width;
    g.stroke();
  };
  const flower = (id, petals, outer, middle, inside, layers) =>
    cell(id, () => {
      g.translate(64, 64);
      const ink = g.createLinearGradient(0, -55, 0, -6);
      ink.addColorStop(0, outer);
      ink.addColorStop(0.48, middle);
      ink.addColorStop(1, inside);
      for (let layer = 0; layer < layers; layer++) {
        g.save();
        g.scale(1 - layer * 0.28, 1 - layer * 0.28);
        g.rotate(layer * 0.54);
        for (let i = 0; i < petals; i++) {
          g.save();
          g.rotate(TAU * (i / petals) + random() * 0.13);
          const size = 0.88 + random() * 0.16;
          g.scale(size * (10 / petals), size);
          g.beginPath();
          g.moveTo(0, -4);
          g.bezierCurveTo(-9, -14, -26, -49, -8, -55);
          g.quadraticCurveTo(-3, -57, 0, -53);
          g.bezierCurveTo(13, -62, 25, -45, 0, -4);
          g.fillStyle = ink;
          g.fill();
          g.lineWidth = 1.3;
          g.strokeStyle = '#78353b3d';
          g.stroke();
          line(-10, -43, -11, -51, -6, -51, 2.8, '#fff9d7ba');
          line(-1, -14, -4, -21, -6, -31, 1.9, '#fff3c38f');
          g.restore();
        }
        g.restore();
      }
      dab(0, 1, 17, 16, 0, '#bb4b2f');
      dab(-1, -2, 15, 14, 0, '#ffb435');
      dab(-4, -5, 10, 9, 0, '#ffe77c');
      for (let i = 0; i < 11; i++) {
        const a = (TAU * i) / 11;
        dab(12 * Math.cos(a), 12 * Math.sin(a), 2.6, 2.4, a, i % 3 ? '#fff3ae' : '#d78229');
      }
    });
  flower(ROSE, 6, '#ffe0d1', '#fa8993', '#b43c65', 3);
  flower(DAISY, 11, '#fffdf1', '#fff7db', '#ecad82', 1);
  flower(COSMOS, 7, '#ffbea6', '#ff6156', '#a72a56', 1);
  flower(BLUE, 5, '#dacaff', '#9285df', '#573766', 1);
  cell(LEAF, () => {
    g.beginPath();
    g.moveTo(64, 125);
    g.bezierCurveTo(9, 105, -14, 48, 70, 4);
    g.bezierCurveTo(126, 34, 146, 94, 64, 125);
    const paint = g.createLinearGradient(0, 5, 0, 125);
    paint.addColorStop(0, '#ffffff');
    paint.addColorStop(0.57, '#dbdec8');
    paint.addColorStop(1, '#757790');
    g.fillStyle = paint;
    g.fill();
    g.clip();
    g.fillStyle = '#212f552a';
    g.beginPath();
    g.moveTo(64, 130);
    g.quadraticCurveTo(41, 75, 70, 4);
    g.lineTo(132, 0);
    g.lineTo(132, 132);
    g.fill();
    line(64, 121, 42, 76, 67, 20, 4.4, '#faffc9c0');
    for (let i = 0; i < 3; i++) {
      const y = 100 - i * 20;
      line(56, y, 36, y - 10, 24, y - 28, 3, '#ffffc485');
      line(56, y, 78, y - 8, 91, y - 25, 3, '#ffffc485');
    }
  });
  cell(FROND, () => {
    line(64, 125, 44, 75, 78, 10, 5, '#babbb3');
    for (let i = 0; i < 5; i++) {
      const x = 56 + i * i,
        y = 107 - i * 18;
      for (const s of [-1, 1]) {
        dab(x + s * (22 - 2 * i), y - 10, 24 - i * 2.5, 8, -s * 0.49, i < 2 ? '#adc1af' : '#e7edd9');
      }
    }
  });
  cell(GRASS, () => {
    for (let i = 0; i < 11; i++) {
      const x = 9 + random() * 110,
        y = 7 + random() * 64;
      const base = 45 + random() * 40;
      g.beginPath();
      g.moveTo(base, 125);
      g.quadraticCurveTo(x + 6, y + 34, x, y);
      g.quadraticCurveTo(x + 19, y + 45, base + 15, 125);
      g.fillStyle = ['#fffeed', '#fbffef', '#ecf1ec', '#fffbdc'][i % 4];
      g.fill();
    }
  });
  cell(STALK, () => {
    g.fillStyle = '#fffeed';
    g.fillRect(12, 1, 104, 126);
  });
  cell(HIP, () => {
    for (const [x, y] of [
      [38, 51],
      [84, 34],
      [76, 84],
    ]) {
      line(61, 116, 62, 94, x, y, 6, '#714345');
      dab(x, y, 23, 25, 0.2, '#a93b39');
      dab(x - 2, y - 4, 21, 20, 0.2, '#f36a47');
      dab(x - 10, y - 10, 7, 4, -0.74, '#ffe8be');
      dab(x + 1, y - 20, 7, 4, 0.3, '#533449');
    }
  });
  cell(OAT, () => {
    line(63, 126, 53, 54, 80, 9, 4, '#ab6842');
    for (let i = 0; i < 11; i++) {
      const x = 59 + i * i * 0.13,
        y = 109 - i * 8,
        s = i % 2 ? 1 : -1;
      line(x, y, x + s * 18, y - 13, x + s * 25, y - 26, 2, '#ffd998');
      dab(x + s * 11, y - 9, 16, 7, -s * 0.68, i % 2 ? '#ffc878' : '#ffe0a2');
    }
  });
  cell(SEEDS, () => {
    for (let i = 0; i < 12; i++) {
      const x = 15 + random() * 98,
        y = 14 + random() * 44;
      line(64, 124, 56, 61, x, y, 3, '#a2784d');
      dab(x, y, 9, 7, random() * 2, '#cf9558');
      dab(x, y - 4, 10, 7, random(), '#fff7df');
    }
  });
  cell(PETAL, () => dab(64, 64, 46, 52, 0.2, '#fff3eb'));

  // Broken flecks of lighter and darker pigment, baked once into the paper.
  g.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < 11000; i++) {
    g.fillStyle = i % 2 ? '#fff9be32' : '#34426516';
    g.fillRect(random() * canvas.width, random() * canvas.height, 1 + random() * 3, 1 + random() * 5);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 2;
  return map;
}

const seasons = {
  spring: { foliage: [0x327962, 0x559a61, 0x96bd55, 0xb5ce65], flowers: [DAISY, BLUE, DAISY, ROSE], scale: 1 },
  summer: { foliage: [0x266957, 0x348b6c, 0x61a453, 0x9dc74f], flowers: [COSMOS, DAISY, BLUE, COSMOS], scale: 1.16 },
  autumn: { foliage: [0x80533d, 0xb45137, 0xf39838, 0xd5a640], flowers: [OAT, OAT, HIP, SEEDS], scale: 0.86 },
  winter: { foliage: [0x335663, 0x45736a, 0x80a59e, 0xc1d6dd], flowers: [SEEDS, HIP], scale: 0.64 },
};

// Bake the shade in crevices into the existing lawn maps. A step or a
// stone still has weight when a cloud passes or the sun moves round.
export function shadeLawn(map, stones) {
  const { width, height } = map.image;
  const g = map.image.getContext('2d');
  g.save();
  g.scale(width/14, height/24);
  g.translate(7,12);
  function hollow(x,z,w,h,alpha) {
    g.save();
    g.translate(x,z);
    g.scale(w,h);
    const shade = g.createRadialGradient(0,0,.32,0,0,1);
    shade.addColorStop(0,'#192f36');
    shade.addColorStop(.48,'#21434288');
    shade.addColorStop(1,'#24544500');
    g.globalAlpha = alpha;
    g.fillStyle = shade;
    g.fillRect(-1,-1,2,2);
    g.restore();
  }
  // Ochre wear and a narrow lip of shade where stone meets turf.
  for (const {x,z,r} of stones) {
    const halo = g.createRadialGradient(x,z,r*.61,x,z,r*2.3);
    halo.addColorStop(0,'#ffcd7999');
    halo.addColorStop(1,'#ffc66700');
    g.fillStyle = halo;
    g.fillRect(x-r*2.3,z-r*2.3,r*4.6,r*4.6);
    hollow(x,z+.016,r*1.59,r*1.59,.78);
  }
  for (const p of [L.shed,L.doorstep,L.shedStep,L.bench,{...L.flagstone,hw:1.1,hd:1.1}])
    hollow(p.x,p.z,p.hw*1.91,p.hd*1.92,.65);
  hollow(L.tree.x,L.tree.z,2.55,2.33,.48);
  hollow(L.sprinkler.x,L.sprinkler.z,.79,.79,.73);
  hollow(L.bed.x1,(L.bed.z0+L.bed.z1)/2,1.2,L.bed.z1-L.bed.z0,.65);
  for (let i=-12;i<=12;i++) {
    for (const s of [-1,1]) hollow(7*s,i,1.84,2.16,.37);
    hollow(i,12,2.12,1.53,.42);
  }
  g.restore();
  map.needsUpdate = true;
  return map;
}

// Shallow folds along the midribs give the painted leaves volume at grazing
// angles. Build indexed strips directly, since each patch contains hundreds.
function plantGarden(name, stones, hedges, allotment = false) {
  const winter = name === 'winter';
  const autumn = name === 'autumn';
  const rand = mulberry(378);
  const between = (a, b) => a + rand() * (b - a);
  const choose = (items) => items[Math.floor(rand() * items.length)];
  const { foliage, flowers, scale } = seasons[name];
  const grassY = winter ? 0.064 : 0;
  const pos = [],
    uv = [],
    colour = [],
    normals = [],
    sway = [],
    index = [];
  const v = new THREE.Vector3(),
    rot = new THREE.Euler(),
    c = new THREE.Color();
  function spray(id, x, y, z, w, h, yaw, tilt, roll, tint, wind, centered = false) {
    const i = pos.length / 3;
    const fold = id === LEAF ? 0.21 : 0.08;
    const columns = id === GRASS ? 1 : 2;
    rot.set(tilt, yaw, roll, 'YXZ');
    c.setHex(tint);
    for (let j = 0; j <= columns; j++) {
      const f = j / columns;
      for (let k = 0; k <= 1; k++) {
        v.set((f - 0.5) * w, (k - (centered ? 0.5 : 0)) * h, f === .5 ? w * fold : 0).applyEuler(rot);
        pos.push(x + v.x, y + v.y, z + v.z);
        uv.push(((id % 4) + f) / 4, 1 - (Math.floor(id / 4) + 1 - k) / 3);
        // Mostly skylight through the thin leaves on either side.
        normals.push(0.25 * Math.sin(yaw) + (f - 0.5) * 0.4, 0.95, 0.25 * Math.cos(yaw));
        const light = id === GRASS ? (k ? 1.31 : .86) : centered ? 1 : k ? 1.04 : 0.55;
        colour.push(c.r * light, c.g * light, c.b * light);
        sway.push(wind * (centered ? 1 : k));
      }
    }
    index.push(i, i + 2, i + 1, i + 1, i + 2, i + 3);
    if (columns === 2) index.push(i + 2, i + 4, i + 3, i + 3, i + 4, i + 5);
  }

  // A cluster of low leaves, a contrasting flower or two, then fine stems
  // breaking the silhouette. Keep all the taller groups against the fence.
  function drift(x, z, size, bloom, count = 3, base = grassY) {
    const h = size * scale;
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4;
      const u = x + between(-0.53, 0.53) * h,
        v = z + between(-0.38, 0.38) * h;
      const t = between(0.44, 0.85) * h;
      spray(
        i % 3 === 0 ? GRASS : i % 5 ? LEAF : FROND,
        u,
        base,
        v,
        t * 0.77,
        t,
        a,
        between(-1.1, -0.29),
        between(-0.48, 0.48),
        choose(foliage),
        0.06 * t
      );
    }
    for (let i = 0; i < count; i++) {
      const u = x + (i - (count - 1) / 2) * h * 0.48,
        v = z + between(-0.29, 0.29) * h;
      const yaw = between(-0.55, 0.55) + (z > 0 ? Math.PI : 0);
      const wind = h * 0.084;
      const tall = between(0.62, 1.03) * h;
      const id = i === 0 || i % 3 ? bloom : choose(flowers);
      const wide = h * between(0.43, 0.74);
      const stalk = h * 0.046;
      for (const a of [yaw, yaw + Math.PI / 2]) spray(STALK, u, base, v, stalk, tall, a, 0, 0, foliage[1], wind);
      spray(
        id,
        u,
        base + tall,
        v,
        wide,
        id === OAT || id === SEEDS ? 0.92 * h : wide,
        yaw,
        between(-1.23, -0.33),
        rand() * 0.7,
        0xffffff,
        wind,
        true
      );
    }
  }

  if (allotment) {
    // Seed heads along the plot boundaries and untidy islands of marigolds
    // and herbs. Keep the path and all four winter hiding places readable.
    const A = L.allot;
    for (const side of [-1,1]) {
      for(let i=0;i<45;i++) {
        const z = 12.6 + i*.51;
        const x = side*between(6.54,6.9);
        if (side<0 && z>31) continue;
        drift(x,z,between(.18,.54),choose(flowers),i%3 ? 1 : 3,0);
      }
    }
    for (const p of [...A.beans,A.herb,A.strawberry,A.greenhouse,A.shed]) {
      const r = p===A.greenhouse ? 2.22 : 1;
      for(let i=0;i<7;i++) {
        const a = i*2.4;
        const u = p.x + Math.sin(a)*r, v = p.z + Math.cos(a)*r;
        if(Math.abs(u-A.goal.x)<1.04 || (p===A.shed && Math.abs(u-p.x)<.75)) continue;
        drift(u,v,between(.16,.34),choose(flowers),2,0);
      }
    }
    if(name==='summer') {
      // Scarlet runners climbing each cane, with the ties left visible.
      for (const w of A.beans) for (let i=0;i<7;i++) {
        const a = i*TAU/7+w.x;
        for(let j=0;j<7;j++) {
          const t=.08+j*.119, r=.55*(1-t);
          const x=w.x+Math.cos(a)*r, z=w.z+Math.sin(a)*r;
          const lean = (j%2 ? 1 : -1)*.58;
          spray(LEAF,x,t*2.15,z,.197,.29,a,-1.23,lean,choose(foliage),.022);
          if((j+i)%4===1) spray(COSMOS,x,t*2.15+.04,z,.137,.137,a,-.54,lean,0xff8c60,.018,true);
        }
      }
    }
    if(!winter) {
      for (const side of [-1,1]) for(let i=0;i<240;i++) {
        const x = A.goal.x + side*between(.9,1.48), z = between(12.9,35.55);
        if (Math.abs(z-21.1)<.95 || Math.abs(z-30.4)<.8 || Math.sin(z*2+side)>.73) continue;
        const h = between(.061,.16);
        spray(GRASS,x,0,z,h*1.86,h,rand()*TAU,-.67,0,choose(foliage),h*.16);
        if(i%14===0) drift(x,z,h*1.51,choose(flowers),1,0);
      }
    }
    return finish();
  }

  // Loose asymmetrical groups around the step. The open space in between is
  // where Pip walks. Bunch the rest by the outer edges of the stepping stones.
  for (const [x, z, h] of [
    [-0.34, -10.45, 0.25],
    [-0.12, -10.25, 0.16],
    [1.32, -10.43, 0.24],
    [1.06, -10.16, 0.13],
    [-1.47, -10.41, 0.27],
    [1.76, -10.62, 0.31],
    [-2.56, -10.77, 0.23],
    [2.68, -10.62, 0.19],
  ]) {
    if (x < -1 && name !== 'spring') continue;
    drift(x, z, h, choose(flowers));
  }
  for (let i = 0; i < stones.length; i++) {
    if (i % 4 === 2 || winter) continue;
    const { x, z } = stones[i];
    const side = i % 4 < 2 ? -1 : 1;
    drift(x + side * between(0.46, 0.72), z, between(0.14, 0.245), choose(flowers), 2);
  }
  for (const [x, z, h] of [
    [-0.39, 9.17, 0.24],
    [-2.54, 9.1, 0.22],
    [-2.22, 11.6, 0.32],
    [-0.48, 11.62, 0.26],
    [-4.08, 8.9, 0.39],
    [0.49, 11.69, 0.35],
    [4.66, 11.66, 0.39],
    [5.72, 7.45, 0.32],
    [6.03, 7.32, 0.24],
    [3.46, -7.98, 0.23],
    [4.2, -5.52, 0.19],
    [5.85, -7.43, 0.36],
    [-2.8, -11.73, 0.44],
    [2.98, -11.73, 0.39],
  ]) {
    drift(x, z, h, choose(flowers), 4);
  }
  for (const side of [-1, 1]) {
    for (let k = 0; k < 51; k++) {
      const z = between(-11.5, 11.6);
      if (side < 0 && Math.abs(z - L.fenceGap.z) < 0.65) continue;
      const inBed = side < 0 && z > L.bed.z0 && z < L.bed.z1;
      drift(side * between(6.72, 6.9), z, between(0.17, 0.51), choose(flowers), 3, inBed ? 0.14 : grassY);
    }
  }

  // The arch follows the wall, with short branchlets and a hanging spray over
  // each window. Rose hips remain after the last petals drop.
  for (const side of [-1, 1]) {
    for (const pts of [
      [
        [1.98, 0.03],
        [1.88, 1.03],
        [1.84, 1.93],
        [1.39, 2.59],
        [0.75, 2.86],
        [0.03, 2.96],
      ],
      [
        [1.81, 1.62],
        [2.26, 2.14],
        [2.58, 2.85],
        [3.28, 3.25],
        [4.08, 3.21],
        [4.56, 2.85],
      ],
      [
        [1.53, 2.4],
        [1.31, 2.2],
        [1.19, 1.85],
        [1.4, 1.72],
      ],
    ]) {
      const vine = new THREE.CatmullRomCurve3(pts.map(([x, y]) => new THREE.Vector3(side * x, y, -11.86)));
      const count = Math.ceil(vine.getLength() / 0.098);
      for (let j = 0; j < count; j++) {
        const p = vine.getPointAt(j / count),
          q = vine.getPointAt((j + 1) / count);
        const angle = Math.atan2(p.x - q.x, q.y - p.y);
        spray(STALK, p.x, p.y, p.z, 0.045, p.distanceTo(q) + 0.016, 0, 0, angle, 0x67452f, 0);
        if (winter && j % 3) continue;
        const direction = j % 2 ? 1 : -1;
        const length = between(0.22, 0.39);
        const a = angle + direction * between(0.61, 1.49);
        spray(j % 5 ? LEAF : FROND, p.x, p.y, p.z + 0.013, length * 0.58, length, 0, 0.17, a, choose(foliage), 0.009);
        if (j % 6 !== 0) continue;
        const size = between(0.21, 0.38) * scale;
        spray(autumn || winter ? HIP : ROSE, p.x, p.y, p.z + 0.132, size, size, 0, 0, rand() * TAU, 0xffffff, 0.004, true);
      }
    }
  }
  if (!winter)
    for (let j = 0; j < 68; j++) {
      const x = between(-1.7, 1.85);
      const z = between(-10.57, -8.68);
      const size = between(0.04, 0.105);
      spray(
        autumn ? LEAF : PETAL,
        x,
        0.008,
        z,
        size * 0.69,
        size,
        rand() * TAU,
        -Math.PI / 2,
        0,
        autumn ? choose(foliage) : choose([0xff8595, 0xffdece, 0xfda789]),
        0,
        true
      );
    }

  // Spilling over the sill, down the sides of the shed, then along the
  // fence. Leave the step, the cat-sized hole and the gate clear.
  const front = L.shed.z - L.shed.hd;
  const sillStart = index.length;
  for (let i=-3;i<=3;i++) drift(L.shed.x+i*.21,front-.26,between(.22,.38),choose(flowers),3,.83);
  const sill = index.splice(sillStart);
  for (let i=0;i<32;i++) {
    const x = between(-6.52,6.48);
    if (Math.abs(x-L.hole.x)<.86 || (x>2.7 && x<4.4)) continue;
    if (x < L.shed.x+L.shed.hw) drift(x,front-.19,between(.22,.47),choose(flowers),3);
    else drift(x,11.72,between(.26,.62),choose(flowers),4);
  }

  // Break up the clipped silhouette with leaf sprays growing out of the
  // actual hedge ellipsoids. Their pale tips catch the evening light.
  for (const {x,z,r} of hedges) {
    if (name !== 'spring' && z>12.6) continue;
    for (let i=0;i<(winter ? 17 : 36);i++) {
      const a = (Math.abs(x)>8 ? -Math.sign(x)*Math.PI/2 : Math.PI) + between(-1.3,1.3);
      const b = between(.12,1.55), width = between(.19,.47);
      const u = x + 1.24*r*Math.sin(a)*Math.cos(b), v = z + 1.09*r*Math.cos(a)*Math.cos(b);
      const y = r*(.65+.84*Math.sin(b));
      if (winter) {
        // Emerging through snow only at the crown. Isolated leaves along
        // the side would read as floating over the white surface.
        if (b>1.1) {
          spray(FROND,u,y-.13,v,width*.86,width,a,.04,between(-.76,.76),foliage[1],.014);
          spray(HIP,u,y+.03,v,.18,.18,a,-.65,0,0xffffff,.018,true);
        }
        continue;
      }
      const ink = foliage[Math.min(3,Math.floor(b*1.52+.56+rand()))];
      spray(i%5 ? LEAF : FROND,u,y-.05,v,width*.74,width,a,.76-b*.75,between(-1.2,1.2),ink,.043);
      if (i%13 === 0) spray(winter || autumn ? HIP : DAISY,u,y+.12,v,.2,.2,a,-.65,0,0xffffff,.024,true);
    }
  }

  if (!winter) {
    const {circles,boxes} = buildObstacles(name);
    const clear = (x,z) => {
      if (z < -10.55 || x < -5.9 && z>L.bed.z0 && z<L.bed.z1) return false;
      if (Math.abs(x-L.flagstone.x)<1.28 && z>9 || z>11 && Math.abs(x-L.hole.x)<.62) return false;
      for (const p of stones) if ((x-p.x)**2 + (z-p.z)**2 < (p.r+.04)**2) return false;
      for (const p of circles) if ((x-p.x)**2 + (z-p.z)**2 < (p.r+.07)**2) return false;
      for (const p of boxes) if (Math.abs(x-p.x)<p.hw+.07 && Math.abs(z-p.z)<p.hd+.07) return false;
      return true;
    };
    const blades = autumn ? [0xb9ad53,0xf1c769,0xd9a55e] :
      name === 'spring' ? [0x9fce6d,0xc2df80,0xd3e88f,0x89c366] : [0x87b746,0x94bd50,0xbdca5c,0x6ca653];
    // Most of the lawn is short. Leave runs of longer, tufted grass
    // round the borders and pockets of clover on either side of the path.
    for (let i=0;i<1300;i++) {
      const cx = between(-6.7,6.7), cz = between(-10.6,11.84);
      const verge = Math.abs(cx)>4.6 || cz>7.6;
      const tall = between(.082,verge ? .24 : .14);
      if (!verge && Math.sin(cx*1.87)+Math.cos(cz*2+cx) > .44) continue;
      for (let j=0;j<(verge ? 5 : 3);j++) {
        const x = cx + between(-.31,.31), z = cz + between(-.28,.28);
        if (!clear(x,z)) continue;
        const h = tall*between(.7,1.26);
        spray(GRASS,x,0,z,1.98*h,h,rand()*TAU,between(-1.08,-.18),0,choose(blades),h*.26);
        if (j === 0 && rand() < (verge ? .21 : .078)) drift(x,z,h*1.59,choose(flowers),2);
      }
    }
  }

  // Spreading clumps beside the path, with low flowering heads above
  // the clover. Leave the paw trail and its tap targets clear.
  if (!winter) {
    for (let i=0; i<stones.length; i++) {
      const { x, z, r } = stones[i];
      const s = i%3 ? 1 : -1;
      for (let k=0;k<15;k++) {
        const u=x+s*(r+between(.075,.41)), v=z+between(-.25,.25);
        const a=rand()*TAU, size=between(.07,.17);
        spray(LEAF,u,.014,v,size*.75,size,a,-1.11,0,choose(foliage),.005);
        if (k%5===0) spray(choose(flowers),u,.091,v,.105,.105,a,-1.23,0,0xffffff,.009,true);
      }
    }
  }

  return finish(sill);

  function finish(sill = []) {
    const geometry = new THREE.BufferGeometry();
    for (const [key, data, stride] of [
      ['position', pos, 3],
      ['color', colour, 3],
      ['normal', normals, 3],
      ['uv', uv, 2],
      ['sway', sway, 1],
    ])
      geometry.setAttribute(key, new THREE.Float32BufferAttribute(data, stride));
    // Keep the window box flowers with their support when a cat walks
    // behind the shed. The rest of the garden stays opaque in one draw.
    geometry.addGroup(0, index.length, 0);
    geometry.addGroup(index.length, sill.length, 1);
    geometry.setIndex(index.concat(sill));
    return geometry;
  }
}

export function createPlanting(scene, stones, hedges, shed) {
  const time = { value: 0 };
  const tracks = { value: [new THREE.Vector3(),new THREE.Vector3()] };
  const material = new THREE.MeshLambertMaterial({
    map: paintAtlas(),
    vertexColors: true,
    // Alpha-to-coverage leaves white MSAA samples around distant leaves
    // on Metal. Keep the silhouette in the mipmapped cutout instead.
    alphaTest: 0.41,
    side: THREE.DoubleSide,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.gardenTime = time;
    shader.uniforms.tracks = tracks;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float gardenTime; uniform vec3 tracks[2]; attribute float sway;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float phase = position.x * 1.2 + position.z * .67 + gardenTime * 1.61;
        transformed.x += sway * (.74*sin(phase) + .26*sin(phase*2.4 + gardenTime*.48));
        if (position.y < .6 && sway > 0.) {
          for (int i=0; i<2; i++) {
            vec2 delta = position.xz-tracks[i].xy;
            float bend = 1.-smoothstep(.025,.24,dot(delta,delta));
            float weight = bend*tracks[i].z*min(1.,sway*55.);
            transformed.xz += delta*.5*weight;
            transformed.y *= 1.-.76*weight;
          }
        }
      `
      );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\nnormal *= faceDirection;'
    );
  };
  let current = 'spring';
  const sill = material.clone();
  sill.onBeforeCompile = material.onBeforeCompile;
  sill.forceSinglePass = true;
  shed.materials.push(sill);
  const root = new THREE.Mesh(plantGarden(current, stones, hedges), [material, sill]);
  root.name = 'decor';
  // Test the cut-out leaves against the already painted opaque scene.
  root.renderOrder = 1;
  root.receiveShadow = true;
  const plots = new THREE.Mesh(new THREE.BufferGeometry(),material);
  plots.visible = false;
  plots.name = 'decor';
  plots.renderOrder = 1;
  plots.receiveShadow = true;
  scene.add(root,plots);
  return {
    root, plots,
    update(t, cats) {
      time.value = t;
      for (let i=0;i<2;i++) {
        const cat = cats[i];
        tracks.value[i].set(cat.pos.x,cat.pos.z,cat.root.visible && cat.root.position.y<.38 ? 1 : 0);
      }
    },
    dress(name) {
      root.visible = true;
      plots.visible = name!=='spring';
      if (current === name) return;
      current = name;
      root.geometry.dispose();
      root.geometry = plantGarden(name, stones, hedges);
      plots.geometry.dispose();
      plots.geometry = plots.visible ? plantGarden(name,stones,hedges,true) : new THREE.BufferGeometry();
    },
  };
}
