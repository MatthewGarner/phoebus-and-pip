import * as THREE from 'three';
import { buildPlushBed } from './plushBed.js';
import { GeoBatch, lambert, unit, cyl, mulberry } from '../util/geo.js';
import { meshOf, ball, shaded, texOf, rod } from './art.js';
import { SOLIDS } from '../game/volumes.js';

const PI = Math.PI;
const rng = mulberry(4417);
const R = (a, b) => a + rng() * (b - a);

/** where the hallway set stands: well away from the garden, so that nothing of it is ever in the shot (the set is closed on every side the camera looks) */
export const HALL = { x: 0, z: -52 };

/**
 * THE HALL, at night (Winter's last scene, and the fluffy bed for the blanket earlier in the day). Just inside the back door: warm lamp
 * light from a lamp on a little table, a radiator on the wall the bed is against, the back door with its cat flap and four panes of glass,
 * and a window over the bed, where the light is blue and the snow is falling. A set, built once and shown only for these scenes.
 *
 * Local coordinates: the bed's middle is the origin; the back wall (door and window) is at z = -WALL, the side wall at x = -SIDE; the
 * camera is always somewhere in front (+z), looking in.
 *   hall.enter(night) / hall.leave()    the set's light in place of the garden's (and back): lamp-warm key, blue fill, no fog
 *   hall.bed                            { x, z, top, colliders() }: the bed, and the round things a blanket drapes over in it
 *   hall.at(x, z)                       local -> world
 */
export function buildWinterHall(game) {
  const { scene } = game;
  const root = new THREE.Group();
  root.name = 'winterHall';
  root.position.set(HALL.x, 0, HALL.z);
  root.visible = false;
  scene.add(root);
  const WALL = 1.3;
  const SIDE = 2.3;
  const RIGHT = 2.6;
  const H = 2.6;
  const at = (x, z) => ({ x: HALL.x + x, z: HALL.z + z });

  // ---------------- the floor: warm boards, and a round rag rug under the bed ----------------
  {
    const tex = texOf(256, 256, (g2) => {
      for (let i = 0; i < 8; i++) {
        const base = [168, 116, 72];
        const v = R(-14, 14);
        g2.fillStyle = `rgb(${base[0] + v},${base[1] + v * 0.8},${base[2] + v * 0.6})`;
        g2.fillRect(0, i * 32, 256, 32);
        g2.fillStyle = 'rgba(60,34,18,0.45)';
        g2.fillRect(0, i * 32, 256, 2);
        // the grain
        for (let k = 0; k < 9; k++) {
          g2.strokeStyle = `rgba(90,56,30,${R(0.06, 0.16)})`;
          g2.lineWidth = 1;
          g2.beginPath();
          const y = i * 32 + R(4, 30);
          g2.moveTo(0, y);
          g2.bezierCurveTo(80, y + R(-3, 3), 170, y + R(-3, 3), 256, y + R(-2, 2));
          g2.stroke();
        }
        // a butt joint
        const jx = R(20, 236);
        g2.fillStyle = 'rgba(60,34,18,0.4)';
        g2.fillRect(jx, i * 32, 2, 32);
      }
    }, { repeat: [3, 3] });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(SIDE + RIGHT + 1, WALL + 6), new THREE.MeshLambertMaterial({ map: tex }));
    floor.rotation.x = -PI / 2;
    floor.position.set((RIGHT - SIDE) / 2, 0.001, -WALL + (WALL + 6) / 2);
    floor.receiveShadow = true;
    root.add(floor);
    // the rug: rings of warm colour, soft-edged
    const rtex = texOf(256, 256, (g2) => {
      g2.clearRect(0, 0, 256, 256);
      const cols = ['#b5523e', '#e0a85a', '#8a3a30', '#d9c39a', '#b5523e', '#6c7a9a', '#e0a85a', '#b5523e'];
      for (let i = 0; i < cols.length; i++) {
        g2.fillStyle = cols[i];
        g2.beginPath();
        g2.arc(128, 128, 126 - i * 15, 0, PI * 2);
        g2.fill();
      }
      for (let j=0;j<65;j++) {
        const a = j*2*PI/65;
        g2.beginPath();
        g2.ellipse(128+103*Math.cos(a),128+103*Math.sin(a),5.5,2.4,a+.6,0,2*PI);
        g2.fillStyle = '#f7cf8b';
        g2.fill();
      }
      for (let k = 0; k < 1800; k++) {
        const a = R(0, PI * 2);
        const r = R(0, 124);
        g2.fillStyle = Math.random() < 0.5 ? 'rgba(255,240,210,0.10)' : 'rgba(40,20,10,0.10)';
        g2.fillRect(128 + Math.cos(a) * r, 128 + Math.sin(a) * r, 2, 2);
      }
    });
    const rug = new THREE.Mesh(new THREE.CircleGeometry(1.15, 48), new THREE.MeshLambertMaterial({ map: rtex, transparent: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
    rug.rotation.x = -PI / 2;
    rug.scale.set(1.25, 1, 1);
    rug.position.set(0.1, 0.006, 0.1);
    rug.receiveShadow = true;
    root.add(rug);
  }

  // ---------------- walls: a warm cream paint above a dado rail, a deeper colour below; skirting ----------------
  const winX = 0.32; // the window over the bed
  const winW = 1.0;
  const winY0 = 0.62;
  const winY1 = 1.78;
  const doorX = -1.42;
  const doorW = 0.86;
  const doorH = 2.02;
  {
    const wtex = texOf(384, 768, (g2) => {
      g2.scale(3,3);
      const gr = g2.createLinearGradient(0, 0, 0, 256);
      gr.addColorStop(0, '#efe0c2');
      gr.addColorStop(0.62, '#ead6b2');
      gr.addColorStop(0.63, '#7e8f6c');
      gr.addColorStop(1, '#6f7f5e');
      g2.fillStyle = gr;
      g2.fillRect(0, 0, 128, 256);
      // Printed honeysuckle on the paper above the dado. The repeat
      // continues round the empty spaces for the door and glazing.
      for (let x=0;x<128;x+=16) {
        g2.fillStyle = '#3d57494a';
        g2.fillRect(x,162,1,94);
        g2.fillStyle = '#fff1c53c';
        g2.fillRect(x+1,162,.8,94);
        for (let j=0;j<7;j++) {
          const y = j*24 + (x%32 ? 5 : 17);
          g2.beginPath();
          g2.moveTo(x,y+6);
          g2.bezierCurveTo(x-1,y-4,x-5,y-5,x,y-11);
          g2.strokeStyle = '#9476507d';
          g2.lineWidth = .45;
          g2.stroke();
          for (const s of [-1,1]) {
            g2.fillStyle = '#70835763';
            g2.beginPath();
            g2.ellipse(x+2*s,y-1+3*s,1.32,3.44,s*.86,0,2*PI);
            g2.fill();
          }
          g2.fillStyle = '#b55b444d';
          g2.beginPath();
          g2.arc(x,y-10,2.25,0,2*PI);
          g2.fill();
        }
      }
      for (let k = 0; k < 900; k++) {
        g2.fillStyle = 'rgba(80,60,40,0.035)';
        g2.fillRect(Math.random() * 128, Math.random() * 256, 2, 2);
      }
    });
    wtex.wrapS = THREE.RepeatWrapping;
    const wm = new THREE.MeshLambertMaterial({ map: wtex });
    // the back wall in pieces round the window and the door (so they are real holes)
    const b = new THREE.Group();
    const piece = (x0, x1, y0, y1) => {
      const g = new THREE.PlaneGeometry(x1 - x0, y1 - y0);
      // (the texture runs floor to ceiling: each piece takes its own band of it)
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++)
        uv.setXY(i,(x0 + uv.getX(i)*(x1-x0))*2/H, (uv.getY(i) * (y1 - y0) + y0) / H);
      const m = new THREE.Mesh(g, wm);
      m.position.set((x0 + x1) / 2, (y0 + y1) / 2, -WALL);
      m.receiveShadow = true;
      b.add(m);
    };
    piece(-SIDE, doorX - doorW / 2, 0, H);
    piece(doorX - doorW / 2, doorX + doorW / 2, doorH, H);
    piece(doorX + doorW / 2, winX - winW / 2, 0, H);
    piece(winX - winW / 2, winX + winW / 2, 0, winY0);
    piece(winX - winW / 2, winX + winW / 2, winY1, H);
    piece(winX + winW / 2, RIGHT, 0, H);
    root.add(b);
    const side = new THREE.Mesh(new THREE.PlaneGeometry(WALL + 6, H), wm);
    side.geometry.getAttribute('uv').setX(1,(WALL+6)*2/H).setX(3,(WALL+6)*2/H);
    side.rotation.y = PI / 2;
    side.position.set(-SIDE, H / 2, -WALL + (WALL + 6) / 2);
    side.receiveShadow = true;
    root.add(side);
    const right = new THREE.Mesh(side.geometry, wm);
    right.rotation.y = -PI / 2;
    right.position.set(RIGHT, H / 2, -WALL + (WALL + 6) / 2);
    right.receiveShadow = true;
    root.add(right);
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(SIDE + RIGHT, WALL + 6), new THREE.MeshLambertMaterial({ color: 0xf2e6cc }));
    ceil.rotation.x = PI / 2;
    ceil.position.set((RIGHT - SIDE) / 2, H, -WALL + (WALL + 6) / 2);
    root.add(ceil);
  }
  // the joinery, the door, the window frame, the radiator, the table, the lamp's stand: one merged mesh
  {
    const b = new GeoBatch();
    const wood = 0xf3ead8;
    // skirting along both walls, and the dado rail
    b.rbox(SIDE + RIGHT, 0.12, 0.03, wood, [(RIGHT - SIDE) / 2, 0.06, -WALL + 0.015], undefined, undefined, 0.008);
    b.rbox(0.03, 0.12, WALL + 6, wood, [-SIDE + 0.015, 0.06, -WALL + (WALL + 6) / 2], undefined, undefined, 0.008);
    b.rbox(SIDE + RIGHT, 0.035, 0.025, wood, [(RIGHT - SIDE) / 2, 0.96, -WALL + 0.012], undefined, undefined, 0.006);
    b.rbox(0.025, 0.035, WALL + 6, wood, [-SIDE + 0.012, 0.96, -WALL + (WALL + 6) / 2], undefined, undefined, 0.006);
    // the window: a deep sill, a frame, a cross of glazing bars
    const wx = winX;
    b.rbox(winW + 0.2, 0.05, 0.2, wood, [wx, winY0 - 0.02, -WALL + 0.07], undefined, undefined, 0.012);
    b.rbox(0.07, winY1 - winY0, 0.12, wood, [wx - winW / 2 - 0.035, (winY0 + winY1) / 2, -WALL], undefined, undefined, 0.01);
    b.rbox(0.07, winY1 - winY0, 0.12, wood, [wx + winW / 2 + 0.035, (winY0 + winY1) / 2, -WALL], undefined, undefined, 0.01);
    b.rbox(winW + 0.14, 0.07, 0.12, wood, [wx, winY1 + 0.035, -WALL], undefined, undefined, 0.01);
    b.rbox(0.035, winY1 - winY0, 0.05, wood, [wx, (winY0 + winY1) / 2, -WALL - 0.02]);
    b.rbox(winW, 0.035, 0.05, wood, [wx, (winY0 + winY1) / 2 + 0.08, -WALL - 0.02]);
    // the back door: a cream panelled door, glazed in its top half; its frame; the cat flap; the handle
    const dx = doorX;
    b.rbox(0.07, doorH + 0.05, 0.1, wood, [dx - doorW / 2 - 0.035, doorH / 2, -WALL], undefined, undefined, 0.01);
    b.rbox(0.07, doorH + 0.05, 0.1, wood, [dx + doorW / 2 + 0.035, doorH / 2, -WALL], undefined, undefined, 0.01);
    b.rbox(doorW + 0.14, 0.07, 0.1, wood, [dx, doorH + 0.035, -WALL], undefined, undefined, 0.01);
    const door = 0xe9dcc2;
    const dz = -WALL - 0.03;
    b.rbox(doorW, 0.95, 0.04, door, [dx, 0.475, dz], undefined, undefined, 0.01); // the lower half (solid)
    b.rbox(doorW, 0.1, 0.04, door, [dx, doorH - 0.05, dz]);
    b.rbox(0.09, doorH - 0.95, 0.04, door, [dx - doorW / 2 + 0.045, 0.95 + (doorH - 0.95) / 2, dz]);
    b.rbox(0.09, doorH - 0.95, 0.04, door, [dx + doorW / 2 - 0.045, 0.95 + (doorH - 0.95) / 2, dz]);
    b.rbox(0.05, doorH - 0.95, 0.045, door, [dx, 0.95 + (doorH - 0.95) / 2, dz]);
    b.rbox(doorW, 0.05, 0.045, door, [dx, 0.95 + (doorH - 1.05) / 2 + 0.05, dz]);
    // (two moulded panels on the solid half)
    for (const s of [-1, 1]) b.rbox(0.28, 0.6, 0.012, 0xe2d3b6, [dx + s * 0.19, 0.5, dz + 0.024], undefined, undefined, 0.006);
    b.rbox(0.36, 0.33, 0.05, 0x5a5650, [dx, 0.2, dz + 0.005], undefined, undefined, 0.02); // the cat flap's frame
    b.rbox(0.29, 0.26, 0.012, 0x3a3a40, [dx, 0.2, dz + 0.03], undefined, undefined, 0.01); // its flap
    b.add(unit.sphereLo, 0xc8a050, [dx + doorW / 2 - 0.1, 1.0, dz + 0.05], [0, 0, 0], [0.03, 0.03, 0.03]);
    // the radiator, on the side wall by the bed: white, ribbed, warm
    for (let i = 0; i < 9; i++) b.rbox(0.035, 0.52, 0.09, 0xf6f4ee, [-SIDE + 0.09, 0.42, -0.62 + i * 0.075], undefined, undefined, 0.012);
    b.rbox(0.05, 0.03, 0.7, 0xeceae2, [-SIDE + 0.09, 0.69, -0.32]);
    rod(b, [-SIDE + 0.09, 0.12, -0.7], [-SIDE + 0.09, 0.18, -0.7], 0.015, 0xd8d0c0, 6);
    // the little table, and the lamp's base and stem
    const tx = 1.42;
    const tz = -0.72;
    b.rbox(0.5, 0.04, 0.42, 0x8a5a36, [tx, 0.62, tz], undefined, undefined, 0.01);
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) rod(b, [tx + sx * 0.2, 0, tz + sz * 0.16], [tx + sx * 0.19, 0.61, tz + sz * 0.15], 0.018, 0x7a4e2e, 6);
    b.add(cyl(0.09, 0.11, 0.05, 16), 0x6a6a72, [tx - 0.05, 0.665, tz - 0.04]);
    rod(b, [tx - 0.05, 0.68, tz - 0.04], [tx - 0.05, 1.02, tz - 0.04], 0.012, 0x8a8a92, 6);
    // a book on the table, and a mug
    b.rbox(0.18, 0.035, 0.24, 0x7a2e2e, [tx + 0.13, 0.66, tz + 0.06], [0, 0.3, 0], undefined, 0.008);
    b.add(cyl(0.04, 0.036, 0.09, 12), 0xf0ece4, [tx + 0.15, 0.725, tz - 0.12]);
    // a pair of wellies by the door, with snow melting off them
    for (const s of [0, 1]) {
      const x = dx + 0.62 + s * 0.17;
      b.rbox(0.13, 0.36, 0.13, 0x2f4a3a, [x, 0.18, -WALL + 0.25 + s * 0.04], [0, 0.2 * s, 0], undefined, 0.04);
      b.rbox(0.14, 0.07, 0.26, 0x2a4234, [x, 0.035, -WALL + 0.31 + s * 0.04], [0, 0.2 * s, 0], undefined, 0.03);
      ball(b, 0xf2f4f8, 0xd0d8e4, x, 0.075, -WALL + 0.42 + s * 0.04, 0.05, 0.02, 0.05, unit.sphereLo);
    }
    // A wool coat under the brass hooks, a striped scarf and the
    // little seedling brought indoors for winter.
    const cx = dx+doorW/2+.305;
    b.rbox(.59,.106,.055,0x8d5235,[cx+.04,1.78,-WALL+.035]);
    for(const s of [-1,0,1]) b.add(unit.sphereLo,0xffca65,[cx+s*.206,1.78,-WALL+.094],undefined,[.032,.032,.037]);
    b.add(cyl(.102,.184,.713,14),0x994132,[cx,1.319,-WALL+.107],undefined,[1,1,.43]);
    ball(b,0xc86141,0x8a3830,cx,1.67,-WALL+.134,.148,.118,.079,unit.sphereLo);
    for (const s of [-1,1]) {
      const a = s*.124;
      b.rbox(.09,.556,.091,0xb44e36,[cx+s*.139,1.39,-WALL+.15],[0,0,a],undefined,.04);
      b.rbox(.075,.19,.032,0xe09d68,[cx+s*.046,1.571,-WALL+.179],[0,0,s*.42],undefined,.013);
      b.box(.081,.076,.023,0xaf452e,[cx+s*.094,1.19,-WALL+.17],[0,0,s*.11]);
    }
    for(let j=0;j<4;j++) b.add(unit.sphereLo,0xe9ae62,[cx,1.39-j*.104,-WALL+.181],undefined,[.015,.015,.01]);
    const sx = cx+.217;
    b.rbox(.081,.62,.049,0xca4332,[sx,1.484,-WALL+.176],[0,0,.067],undefined,.018);
    for(let j=0;j<7;j++) b.box(.079,.023,.052,0xffb572,[sx+.019-j*.006,1.206+j*.085,-WALL+.176],[0,0,.067]);
    for(let j=0;j<5;j++) b.box(.008,.047,.01,0xffb572,[sx-.012+j*.016,1.157,-WALL+.177]);
    const px = wx+.352;
    b.add(cyl(.072,.048,.107,12),0xd57352,[px,winY0+.06,-WALL+.106]);
    b.add(cyl(.078,.078,.028,12),0xe69b6c,[px,winY0+.115,-WALL+.106]);
    for(let j=-3;j<=3;j++) {
      const a = j*.316;
      b.add(unit.sphereLo,j%2 ? 0x559c72 : 0x80b052,[px+.081*Math.sin(a),winY0+.124+.086*Math.cos(a),-WALL+.106+.031*Math.sin(j*2)],[0,0,-a],[.026,.092,.03]);
    }
    const m = meshOf(b, lambert(), { name: 'hallJoinery', cast: true, receive: true });
    root.add(m);
  }

  // ---------------- outside: the garden at night under snow, through the glass (a painted backdrop), and the snow falling ----------------
  const outside = new THREE.Group();
  root.add(outside);
  let backMat;
  const paintOutside = (night) => texOf(512, 384, (g2) => {
      const sky = g2.createLinearGradient(0, 0, 0, 384);
      sky.addColorStop(0, night ? '#1d2a52' : '#9fb8da');
      sky.addColorStop(0.55, night ? '#36508a' : '#d6e0ee');
      sky.addColorStop(0.75, night ? '#5b75ad' : '#f1e6de');
      sky.addColorStop(1, night ? '#5b75ad' : '#f1e6de');
      g2.fillStyle = sky;
      g2.fillRect(0, 0, 512, 384);
      // a few far lit windows over the fences (the next street), warm and small
      for (let i = 0; i < (night ? 9 : 0); i++) {
        g2.fillStyle = `rgba(255,${R(190, 220) | 0},${R(120, 150) | 0},${R(0.55, 0.85)})`;
        g2.fillRect(R(10, 500), R(190, 225), 7, 9);
      }
      // the far trees, dark against the sky, with snow on them
      g2.fillStyle = night ? '#26365e' : '#8a9ab4';
      for (let i = 0; i < 14; i++) {
        g2.beginPath();
        g2.ellipse(R(0, 512), R(222, 240), R(26, 50), R(22, 40), 0, 0, PI * 2);
        g2.fill();
      }
      // the pear tree, bare, with snow along its branches
      g2.strokeStyle = '#1f2b4c';
      g2.lineCap = 'round';
      const branch = (x, y, a, len, w, d) => {
        const x2 = x + Math.cos(a) * len;
        const y2 = y - Math.sin(a) * len;
        g2.lineWidth = w;
        g2.strokeStyle = night ? '#1f2b4c' : '#5a4a3e';
        g2.beginPath();
        g2.moveTo(x, y);
        g2.lineTo(x2, y2);
        g2.stroke();
        g2.lineWidth = Math.max(1, w * 0.45);
        g2.strokeStyle = 'rgba(225,232,248,0.85)';
        g2.beginPath();
        g2.moveTo(x, y - w * 0.4);
        g2.lineTo(x2, y2 - w * 0.4);
        g2.stroke();
        if (d > 0) {
          branch(x2, y2, a + R(0.3, 0.6), len * 0.7, w * 0.62, d - 1);
          branch(x2, y2, a - R(0.3, 0.6), len * 0.7, w * 0.62, d - 1);
        }
      };
      branch(340, 300, PI / 2, 70, 12, 4);
      // the fence, its top edged with snow
      for (let x = 0; x < 512; x += 22) {
        g2.fillStyle = night ? '#2c3d66' : '#a28466';
        g2.fillRect(x, 238, 17, 70);
        g2.fillStyle = night ? '#dfe6f4' : '#ffffff';
        g2.beginPath();
        g2.ellipse(x + 8.5, 239, 10, 4, 0, 0, PI * 2);
        g2.fill();
      }
      // the snow on the ground, blue in the night, with a warm square of light from this very window lying on it
      const gnd = g2.createLinearGradient(0, 290, 0, 384);
      gnd.addColorStop(0, night ? '#9eb0d8' : '#e8edf6');
      gnd.addColorStop(1, night ? '#c6d2ec' : '#f6f8fc');
      g2.fillStyle = gnd;
      g2.beginPath();
      g2.moveTo(0, 300);
      for (let x = 0; x <= 512; x += 32) g2.lineTo(x, 296 + Math.sin(x * 0.03) * 6);
      g2.lineTo(512, 384);
      g2.lineTo(0, 384);
      g2.fill();
      if (!night) return;
      const warm = g2.createRadialGradient(256, 360, 4, 256, 360, 120);
      warm.addColorStop(0, 'rgba(255,200,130,0.45)');
      warm.addColorStop(1, 'rgba(255,200,130,0)');
      g2.fillStyle = warm;
      g2.fillRect(120, 300, 272, 84);
      // the moon, behind a little cloud
      g2.fillStyle = 'rgba(248,244,228,0.95)';
      g2.beginPath();
      g2.arc(110, 70, 20, 0, PI * 2);
      g2.fill();
      g2.fillStyle = 'rgba(70,90,140,0.55)';
      g2.beginPath();
      g2.ellipse(130, 82, 48, 12, 0, 0, PI * 2);
      g2.fill();
    });
  const outsideTex = { night: paintOutside(true), day: paintOutside(false) };
  {
    const back = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 4.8), (backMat = new THREE.MeshBasicMaterial({ map: outsideTex.night, fog: false })));
    back.position.set(-0.6, 1.25, -WALL - 1.9);
    outside.add(back);
    // the glass: very faintly there (a cool sheen), the window's and the door's
    const gm = new THREE.MeshBasicMaterial({ color: 0xbcd0f4, transparent: true, opacity: 0.1, depthWrite: false, fog: false });
    const g1 = new THREE.Mesh(new THREE.PlaneGeometry(winW, winY1 - winY0), gm);
    g1.position.set(winX, (winY0 + winY1) / 2, -WALL - 0.035);
    outside.add(g1);
    const g2m = new THREE.Mesh(new THREE.PlaneGeometry(doorW - 0.1, doorH - 1.05), gm);
    g2m.position.set(doorX, 0.95 + (doorH - 1.05) / 2, -WALL - 0.04);
    outside.add(g2m);
    // the light from the window: a cool wash on the wall below it and on the floor, the shape of the panes
    const lt = texOf(64, 64, (c) => {
      const gr = c.createRadialGradient(32, 32, 2, 32, 32, 31);
      gr.addColorStop(0, 'rgba(140,170,240,0.55)');
      gr.addColorStop(1, 'rgba(140,170,240,0)');
      c.fillStyle = gr;
      c.fillRect(0, 0, 64, 64);
    }, { aniso: 1 });
    const wash = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.6), new THREE.MeshBasicMaterial({ map: lt, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.5, fog: false }));
    wash.position.set(winX, (winY0 + winY1) / 2, -WALL + 0.012);
    outside.add(wash);
  }
  // the snow falling outside the window (its own few flakes: the garden's snowfall is put away in here)
  const flakes = (() => {
    const N = 260;
    const geo = new THREE.BufferGeometry();
    const seed = new Float32Array(N * 3);
    const sz = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      seed[i * 3] = rng();
      seed[i * 3 + 1] = rng();
      seed[i * 3 + 2] = rng();
      sz[i] = R(0.6, 1.5);
    }
    geo.setAttribute('position', new THREE.BufferAttribute(seed, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sz, 1));
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uTime: { value: 0 }, uScale: { value: 800 }, uO: { value: new THREE.Vector3(HALL.x - 0.6, 0, HALL.z - WALL - 1.0) }, uBox: { value: new THREE.Vector3(5.0, 2.6, 1.5) } },
      vertexShader: `
        uniform float uTime; uniform float uScale; uniform vec3 uO; uniform vec3 uBox; attribute float aSize; varying float vA;
        void main() {
          vec3 s = position;
          float fall = uTime * (0.06 + 0.05 * s.x);
          vec3 q = vec3(s.x + sin(uTime * 0.5 + s.z * 30.0) * 0.01, s.y - fall, s.z);
          vec3 p = fract(q) - 0.5;
          vec3 w = uO + vec3(p.x * uBox.x, (p.y + 0.5) * uBox.y, p.z * uBox.z);
          vec4 mv = modelViewMatrix * vec4(w, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = aSize * uScale * 0.03 / -mv.z;
          vA = smoothstep(0.5, 0.42, abs(p.y));
        }`,
      fragmentShader: `
        varying float vA;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.12, d) * vA * 0.9;
          if (a < 0.01) discard;
          gl_FragColor = vec4(0.93, 0.95, 1.0, a);
        }`,
    });
    const pts = new THREE.Points(geo, m);
    pts.frustumCulled = false;
    pts.renderOrder = 1;
    scene.add(pts);
    pts.visible = false;
    return { pts, m };
  })();

  // ---------------- the lamp: a warm fabric shade, glowing; its glow on the wall ----------------
  const lampAt = { x: 1.37, y: 1.08, z: -0.76 };
  let shadeMat;
  {
    const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.2, 0.24, 24, 1, true), (shadeMat = new THREE.MeshBasicMaterial({ color: 0xffd28e, side: THREE.DoubleSide, fog: false })));
    shade.position.set(lampAt.x, lampAt.y, lampAt.z);
    root.add(shade);
    const gt = texOf(128, 128, (c) => {
      const gr = c.createRadialGradient(64, 64, 4, 64, 64, 63);
      gr.addColorStop(0, 'rgba(255,214,150,0.85)');
      gr.addColorStop(0.4, 'rgba(255,190,120,0.32)');
      gr.addColorStop(1, 'rgba(255,170,90,0)');
      c.fillStyle = gr;
      c.fillRect(0, 0, 128, 128);
    }, { aniso: 1 });
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.2), new THREE.MeshBasicMaterial({ map: gt, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.75, fog: false }));
    glow.position.set(lampAt.x - 0.1, lampAt.y, -WALL + 0.02);
    root.add(glow);
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 3.0), new THREE.MeshBasicMaterial({ map: gt, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.3, fog: false }));
    pool.rotation.x = -PI / 2;
    pool.position.set(lampAt.x - 0.5, 0.012, lampAt.z + 0.5);
    root.add(pool);
    // a soft glow round the shade itself (seen against the wall it reads as light, not a cylinder)
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: gt, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.85, fog: false }));
    halo.scale.set(0.9, 0.9, 1);
    halo.position.set(lampAt.x, lampAt.y, lampAt.z);
    root.add(halo);
  }

  // ---------------- the fluffy bed (by the radiator), with most of its blanket gone ----------------
  const BED = { x: 0, z: -0.15, sx: 1.4, sy: 1.15, sz: 1.22 }; // (big enough for two grown cats lying together)
  const bedTop = 0.165 * BED.sy;
  const bedGroup = new THREE.Group();
  bedGroup.position.set(BED.x, 0, BED.z);
  bedGroup.scale.set(BED.sx, BED.sy, BED.sz);
  root.add(bedGroup);
  const settleBed = buildPlushBed(game, bedGroup, 'hallBed', bedTop + 0.02);

  // ---------------- the light: the set's own (the garden's is put back on leave) ----------------
  const saved = {};
  const L = game.lighting;
  const api = {
    root,
    HALL,
    WALL,
    at,
    lampAt: at(lampAt.x, lampAt.z),
    window: { ...at(winX, -WALL), y: (winY0 + winY1) / 2 },
    door: at(doorX, -WALL),
    bed: {
      ...at(BED.x, BED.z),
      top: bedTop,
      r: 0.56 * BED.sx,
      /** what a blanket in it drapes over: the soft rim (a ring of balls) and the cushion */
      colliders() {
        const out = [];
        const c = at(BED.x, BED.z);
        for (let i = 0; i < 18; i++) {
          const a = (i / 18) * PI * 2;
          out.push({ x: c.x + Math.cos(a) * 0.58 * BED.sx, y: 0.17 * BED.sy, z: c.z + Math.sin(a) * 0.58 * BED.sz, r: 0.169 * BED.sy });
        }
        return out;
      },
      /** the surface inside it (the cushion), else the floor */
      groundAt(x, z) {
        const c = at(BED.x, BED.z);
        const r = Math.hypot((x - c.x) / BED.sx, (z - c.z) / BED.sz);
        return r < 0.52 ? 0.19 * BED.sy - 0.01 : r < 0.78 ? 0.2 * BED.sy : 0.0; // (the cushion's top; the rim's soft inside)
      },
    },
    on: false,
    night: true,
    enter(night = true) {
      if (api.on) api.leave();
      api.on = true;
      api.night = night;
      root.visible = true;
      flakes.pts.visible = night;
      const wg = game.winterGarden;
      saved.snow = wg && wg.snowfall.points.visible;
      if (wg) wg.snowfall.points.visible = false;
      saved.fogNear = game.scene.fog.near;
      saved.fogFar = game.scene.fog.far;
      saved.bg = game.scene.background.clone();
      saved.hemiC = L.hemi.color.clone();
      saved.hemiG = L.hemi.groundColor.clone();
      saved.hemiI = L.hemi.intensity;
      saved.sunC = L.sun.color.clone();
      saved.sunI = L.sun.intensity;
      saved.off = L.offset.clone();
      saved.sky = L.sky.visible;
      SOLIDS.exempt.add('house'); // (the set stands where the garden's map has the inside of the house: none of the garden's solids is here)
      game.scene.fog.near = 60;
      game.scene.fog.far = 140;
      game.scene.background.setHex(0x1b1d2a);
      L.sky.visible = false;
      api.light(night);
      api.hold = true;
    },
    /** the set's light: night (the lamp warm, the window blue) or a winter afternoon (the window bright, the lamp off) */
    light(night) {
      api.night = night;
      flakes.pts.visible = night;
      backMat.map = night ? outsideTex.night : outsideTex.day;
      backMat.needsUpdate = true;
      shadeMat.color.setHex(night ? 0xffd28e : 0xe8dcc4);
      root.traverse((o) => {
        if (o.material && o.material.blending === THREE.AdditiveBlending && o.material.map) o.visible = night || o === undefined;
      });
      if (night) {
        L.hemi.color.setHex(0x8ea4d8);
        L.hemi.groundColor.setHex(0x6a5848);
        L.hemi.intensity = 0.95;
        L.sun.color.setHex(0xffc786);
        L.sun.intensity = 1.85;
        L.setSunOffset(6.5, 6.2, 4.0); // (the lamp is up and to the right of the bed)
      } else {
        L.hemi.color.setHex(0xdfe6f4);
        L.hemi.groundColor.setHex(0x9a8a74);
        L.hemi.intensity = 1.35;
        L.sun.color.setHex(0xf4ecdf);
        L.sun.intensity = 1.25;
        L.setSunOffset(2.0, 7.5, -5.5); // (daylight from the window and the door's glass)
      }
    },
    leave() {
      if (!api.on) return;
      api.on = false;
      api.hold = false;
      SOLIDS.exempt.delete('house');
      root.visible = false;
      flakes.pts.visible = false;
      const wg = game.winterGarden;
      if (wg && wg.on) wg.snowfall.points.visible = saved.snow !== false;
      game.scene.fog.near = saved.fogNear;
      game.scene.fog.far = saved.fogFar;
      game.scene.background.copy(saved.bg);
      L.hemi.color.copy(saved.hemiC);
      L.hemi.groundColor.copy(saved.hemiG);
      L.hemi.intensity = saved.hemiI;
      L.sun.color.copy(saved.sunC);
      L.sun.intensity = saved.sunI;
      L.setSunOffset(saved.off.x, saved.off.y, saved.off.z);
      L.sky.visible = saved.sky !== false;
    },
    update(dt) {
      if (!api.on) return;
      settleBed(dt);
      flakes.m.uniforms.uTime.value = game.time;
      flakes.m.uniforms.uScale.value = game.renderer.domElement.height;
      // (the light is the set's, every frame: nothing in the garden's dressing may put the day back while we are in here)
      if (api.night) {
        L.sun.intensity = 1.85;
        L.hemi.intensity = 0.95;
      }
    },
  };
  return api;
}
