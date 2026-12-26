import { brush } from './brush.js';
import { whiteMap } from './mask.js';
import { coatMaterial as furMaterial } from './fur.js';
import * as THREE from 'three';
import { lambert, mulberry } from '../util/geo.js';

// One shared noise volume in the mesh's rest pose. The short fibres follow
// the jaw and tail as they flex, and mipmaps average them away at a distance.
function makeNap() {
  const n = 32;
  const rng = mulberry(825);
  const grain = new THREE.Data3DTexture(
    Uint8Array.from({ length: n ** 3 }, () => rng() * 256),
    n,
    n,
    n
  );
  grain.format = THREE.RedFormat;
  grain.wrapS = grain.wrapT = grain.wrapR = THREE.RepeatWrapping;
  grain.generateMipmaps = true;
  grain.minFilter = THREE.LinearMipmapLinearFilter;
  grain.magFilter = THREE.LinearFilter;
  grain.needsUpdate = true;
  return grain;
}
const nap = makeNap();

// A painted coat for small animals without a pelt of their own (Conker's
// face and feet). The cats' fur is in fur.js.
export function coatMaterial(radius = 0.25) {
  const mat = lambert();
  mat.userData.coat = true;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.nap = { value: nap };
    shader.uniforms.brush = { value: brush };
    shader.uniforms.radius = { value: radius };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float radius; varying vec3 vNap;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvNap = position / radius;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vNap;
        uniform highp sampler3D nap;
        uniform sampler2D brush;`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float grain = texture(nap, vNap * 2.38).r - .5;
        float wash = texture(nap, vNap * .31).r - .5;
        float x=vNap.x, y=vNap.y, z=vNap.z;
        vec3 bristles=texture(brush,vec2(x+.72*z+.21*x*z,-y+.21*z)*1.17).rgb;
        bristles -= .5;
        float fringe = dot(bristles,vec3(.037,.073,.107))+.018*grain;
        float strokeValue = dot(bristles,vec3(.49,.42,.37))+.273*wash+.103*grain;`
      )
      .replace(
        '#include <opaque_fragment>',
        `
        float edge = 1.0 - max(0.,dot(normal,normalize(vViewPosition)));
        float velvet=edge*edge*(.16+.84*smoothstep(-.53,.8,normal.y));
        float dark=1.-smoothstep(.025,.4,diffuseColor.r);
        // Cool reflected colour in the shadows and honey on the tips.
        outgoingLight+=diffuseColor.rgb*vec3(.205,.149,.13);
        outgoingLight*=1.+strokeValue*mix(.54,.98,dark);
        outgoingLight+=vec3(.054,.048,.073)*dark*max(0.,strokeValue+.058)*(.59+.57*normal.y);
        outgoingLight+=velvet*(vec3(.083,.074,.094)+.24*outgoingLight)*max(.24,1.+strokeValue);
        // A broken line of deep plum at the contour leaves a thin lit
        // edge above it, like two passes with a loaded brush.
        float line=smoothstep(.503,.92,edge+fringe*2.13);
        outgoingLight += vec3(.092,.065,.033)*smoothstep(.206,.393,strokeValue)*(.62+.38*normal.y);
        outgoingLight=mix(outgoingLight,outgoingLight*vec3(.27,.16,.34)+vec3(.009,.003,.009),.83*line);
        // Keep detail on cream fur even in the torch and the summer sun.
        vec3 lightWash=max(outgoingLight-.685,vec3(0.));
        outgoingLight-=lightWash*lightWash/(lightWash+.381);
        #include <opaque_fragment>`
      );
  };
  mat.customProgramCacheKey = () => 'paint-coat';
  return mat;
}

const edges = `
  // One pixel of filtering on markings even in the garden overview.
  float ink(float d, float width) {
    float a = max(width, fwidth(d) * .6);
    return 1.0 - smoothstep(-a, a, d);
  }
`;

// Local coordinates stick to the skin when the jaw moves. The mouth opens
// between the pads of the muzzle and the chin, following the same gape as the mesh.
export function faceMaterial(app, base, gape, expression, lids) {
  const mat = furMaterial(app.dims.headR, 'face', 8, !app.colors.stripe);
  mat.color = base.color;
  const coat = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader) => {
    coat(shader);
    const u = shader.uniforms;
    for (const key of ['white', 'chin', 'stripe', 'mouth', 'tongue']) {
      u['c_' + key] = { value: new THREE.Color(app.colors[key] ?? app.colors.fur) };
    }
    u.gape = gape;
    u.lids = { value: lids };
    u.lidInk = { value: new THREE.Color(app.colors.lid) };
    u.expression = { value: expression };
    u.eyeAt = { value: new THREE.Vector2(app.shapes.eyeX, app.shapes.eyeY) };
    u.cheek = { value: new THREE.Color(app.colors.cheek) };
    u.radius = { value: app.dims.headR };
    u.bridge = { value: app.shapes.bridge };
    u.whiteMap = { value: app.shapes.bridge ? whiteMap() : null };
    u.lipY = { value: app.shapes.lipY };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFace;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFace = position / radius - vec3(0., 0., .3);');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 c_white, c_chin, c_stripe, c_mouth, c_tongue;
        uniform float gape, bridge, lipY;
        uniform sampler2D whiteMap;
        uniform vec4 lids;
        uniform vec3 lidInk;
        uniform vec3 expression, cheek;
        uniform vec2 eyeAt;
        varying vec3 vFace;
        ${edges}`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
      {
        float x = abs(vFace.x), y = vFace.y, z = vFace.z;
        float smile = expression.x, concern = expression.y;
        vec3 fur = diffuseColor.rgb;
        float front = smoothstep(.55, .92, z);
        float stroke = bristles.g + bristles.b;
        float px = vFace.x;
        if (bridge > 0.) {
          // mask.js holds the outline of his white. Hairs cross it further out on the cheeks than beside the nose.
          float edge=(texture2D(whiteMap,vec2(atan(px,z)/6.2831853+.5,y/2.2+.5)).r-.5)*.8;
          float ragged=mix(1.05,2.1,smoothstep(.12,.55,x));
          float snow=ink(edge+fringe*ragged,.016);
          // White hairs scattered up either side of the bridge, more on his left.
          float fan=ink(abs(x-.2-.12*max(0.,y))-.075,.05)*ink(-.02-y,.05)*ink(y-.42,.12)*(px>0.?1.:.45);
          snow=max(snow,fan*step(.8,hair.g+.1*fan)*front*.7);
          // Salt and pepper where the stripe meets the nose.
          snow*=1.-.45*ink(length(vec2(px,(y+.17)*1.5))-.1,.05);
          fur=mix(fur,c_white*diffuse,snow);
        } else {
          // Pip's forehead M, split temple stripes and creamy whisker pads.
          float centre=x+fringe-.104*smoothstep(.29,.87,y);
          float brow=abs(x-.28-.41*(y-.59)+fringe)-.085*smoothstep(.34,.81,y);
          float forehead=ink(min(centre,brow),.022)*ink(.31-y,.09)*ink(-.6-z,.25);
          float bars=min(abs(y+.16-.48*(x-.87)),abs(y+.32-.24*(x-.9)));
          float cheeks=ink(bars-.058+fringe,.026)*smoothstep(.73,1.06,x)*smoothstep(-.48,.12,z);
          fur=mix(fur,c_stripe*diffuse,.84*max(forehead,cheeks));
          float muzzle=y+.189+.218*smoothstep(.17,.64,x)-.074*smoothstep(.65,1.12,x);
          fur=mix(fur,c_white*diffuse,ink(muzzle+fringe,.05)*smoothstep(.01,.61,z));
          vec2 cheekAt=vec2((x-.627)*.86,(y+.31+.05*smile)*1.22);
          float blush=ink(length(cheekAt)-.138,.125)*smoothstep(.43,.79,z);
          fur=mix(fur,cheek*diffuse,blush*(.05+.12*smile));
        }
        // Warm socket shadow and a fine lifted stroke responding to concern.
        vec2 socket=vec2(x-eyeAt.x,y-eyeAt.y);
        float socketShade=ink(length(socket*vec2(.9,1.03))-(bridge>0.?.2:.24),.1)*front;
        fur*=1.-(bridge>0.?.1:.3)*socketShade;
        vec2 brow = socket - vec2(0.,(bridge > 0. ? .292 : .408)+.054*concern);
        float arch = brow.y + 1.37*brow.x*brow.x + brow.x * (.19+.64*concern);
        float tuft = ink(abs(arch+fringe*.35)+.63*brow.x*brow.x-.026,.018)*smoothstep(.4,.68,z);
        vec3 browInk = bridge > 0. ? vec3(.134,.117,.132) : c_stripe * diffuse * .33;
        fur = mix(fur,browInk,tuft*((bridge>0.?.0:.1)+.4*concern));
        // Paint each closed lid directly on the socket. A raised stroke
        // on the far eye used to hang in space beside the nose in profile.
        float curled = lids.z;
        float span = (bridge > 0. ? .187 : .259) * lids.w * (1. - .31*curled);
        float u = socket.x / span;
        float lidY = socket.y / span + (.31 - .36*u*u)*(1.-.58*curled) - (.165+.71*curled)*u;
        float thickness = (.123+.066*curled) * (1.-.6*u*u);
        float strokeInk = ink(max(abs(lidY)-thickness,abs(u)-1.),.041);
        float shut = px < 0. ? lids.x : lids.y;
        fur = mix(fur,lidInk,strokeInk*shut*smoothstep(.36,.693,z));
        // Curved lips, philtrum and a glimpse of tongue even at conversational volume.
        float lip = vFace.y + lipY + .053 * sin(11.7 * x) + .42*x*x - (.91*smile-.65*concern)*x*x;
        float arc = max(abs(lip) - .018, x - (.285 + .027*smile));
        float seam = max(x - .014, abs(y + lipY - .104) - .108);
        vec2 dots = vec2(x-.286, y+.336);
        float freckle = min(length(dots), min(length(dots+vec2(.065,-.04)),length(dots-vec2(.09,.012))));
        fur *= 1. - (bridge>0.?.1:.27) * ink(freckle-.018,.006) * front;
        float w = .075 + .145 * gape;
        float opening = length(vec2(x / w, (y + lipY + .005 + .062 * gape) / (.032 + .19 * gape)));
        float open = ink(opening - 1., .035) * smoothstep(.01, .16, gape);
        vec3 inside = mix(c_mouth, c_tongue, ink(y + lipY + .041 + .09 * gape + 2.1 * x*x, .018));
        // On his black chin the lips only show as skin a shade lighter than the fur.
        fur = mix(fur, (bridge>0.?vec3(.047,.033,.033):c_mouth*.6), (bridge>0.?.75:.85)*front * ink(min(seam,arc)+.008,.013));
        fur = mix(fur, inside, front * open);
        diffuseColor.rgb = fur;
      }`
      );
  };
  mat.customProgramCacheKey = () => 'face';
  return mat;
}

// One curved lens per eye. Painting the pupil and reflections on that surface
// keeps them inside the iris at any gaze angle, including during a slow blink.
export function eyeMaterial(app, gaze, aperture) {
  const mat = new THREE.MeshBasicMaterial();
  mat.onBeforeCompile = (shader) => {
    for (const key of ['iris', 'irisLow', 'pupil', 'rim', 'highlight']) {
      shader.uniforms['c_' + key] = { value: new THREE.Color(app.colors[key]) };
    }
    shader.uniforms.gaze = { value: gaze };
    shader.uniforms.aperture = aperture;
    shader.uniforms.kitten = { value: app.name === 'pip' ? 1 : 0 };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vEye;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvEye = position.xy;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 c_iris, c_irisLow, c_pupil, c_rim, c_highlight, gaze;
        uniform float aperture, kitten;
        varying vec2 vEye;
        ${edges}`
      )
      .replace(
        '#include <color_fragment>',
        `
        vec2 p = vEye;
        // Blink across the iris. The pupil and catchlights keep their shape.
        // Concentric lid margins on the cornea. Corners close first,
        // the upper lid travels further, and casts a soft band of shade.
        float open = min(1.,aperture);
        float x2 = p.x*p.x;
        float fold = .256*(x2-.71)*(1.-open);
        float top = fold+aperture*mix(.62-.23*x2,.97-.198*x2,kitten);
        float bottom = fold-open*(.988-.384*x2);
        float rim=max(p.y-top,bottom-p.y);
        if(rim>0.) discard;
        float r=length(p);
        vec2 q=p-gaze.xy;
        float pupil=length(q/vec2(gaze.z*mix(.62,.82,kitten),mix(.7,.62,kitten)));
        // Fine radial strokes suspended between the dark limbal ring
        // and a band of ochre. Average the rays out in wide shots.
        float polar=atan(q.y,q.x+.0001);
        float ray=sin(34.*polar+3.*r)+.65*cos(63.*polar-.61*r)+.45*sin(99.*polar+5.*r);
        ray*=1.-smoothstep(.028,.083,fwidth(r));
        vec3 iris=mix(c_irisLow,c_iris,smoothstep(-.93,.47,p.y));
        iris=mix(iris,c_irisLow*vec3(1.12,.75,.47),.37*ink(abs(length(q)-.58)-.048,.18));
        iris*=.8+mix(.055,.13,kitten)*ray+mix(.12,.3,kitten)*ink(abs(pupil-1.18)-.17,.18);
        iris*=mix(1.,.38,smoothstep(.62,.9,r));
        vec3 glass=mix(iris,c_pupil,ink(pupil-1.,.035));
        glass*=1.-.56*smoothstep(.18,.86,p.y);
        float reflection=ink(length((p-vec2(-.14,.25))*vec2(.9,1.68))-.68,.14);
        glass+=vec3(.063,.091,.126)*reflection*smoothstep(.01,.49,p.y+.067*p.x);
        float glint = ink(abs(r-.763)-.019,.018) * ink(p.y+.56,.16);
        glass += .39*glint*c_irisLow;
        glass=mix(c_rim,glass,ink(r-.884,.056));
        // The bright window rides the cornea as the pupil turns behind
        // it. A second, much smaller glint keeps the gaze legible at a distance.
        vec2 lens = p + gaze.xy*.12;
        float sparkle=ink(length((lens-vec2(-.24,.28))*vec2(1.,1.18))-.135,.028)
                  + .67*ink(length(lens-vec2(-.051,.182))-.046,.018)
                  + .21*ink(length((lens-vec2(.24,-.36))*vec2(.7,1.5))-.12,.12);
        glass += smoothstep(.08,.56,-p.y)*vec3(.11,.094,.042)*ink(abs(pupil-1.2)-.17,.26);
        glass=mix(glass,c_highlight,sparkle);
        glass*=1.-.43*ink(top-p.y-.093,.166);
        glass*=mix(vec3(.988,.99,.877),vec3(1.),kitten);
        diffuseColor.rgb=mix(glass,c_rim,smoothstep(-.113,-.007,rim));
      `
      );
  };
  mat.customProgramCacheKey = () => 'eye';
  return mat;
}
