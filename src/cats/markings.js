import { brush } from './brush.js';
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

// Project the paint in each mesh's rest pose. The face has a change of
// direction at the cheekbone. The saddle sweeps back, the bib flows down.
export function coatMaterial(radius = 0.25, part = 'limb') {
  const mat = lambert();
  mat.userData.coat = true;
  if (part === 'body' || part === 'face') {
    mat.userData.touch = { centre: { value: new THREE.Vector4() }, brush: { value: new THREE.Vector3() } };
  }
  if (part === 'body') mat.userData.comb = { value: new THREE.Vector2() };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.nap = { value: nap };
    shader.uniforms.brush = { value: brush };
    shader.uniforms.radius = { value: radius };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float radius; varying vec3 vNap;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvNap = position / radius;');
    // Move the nap with the finger in projected space. This is evaluated
    // on vertices, retaining the painted markings and existing texture reads.
    const touch = mat.userData.touch;
    if (touch) {
      shader.uniforms.contact = touch.centre;
      shader.uniforms.drag = touch.brush;
      shader.vertexShader = 'uniform vec4 contact; uniform vec3 drag; varying float vStroke;\n'
        + shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
          vStroke = 0.;
          if (drag.z > .001) {
            vec2 delta = (gl_Position.xy/gl_Position.w - contact.xy)*contact.zw;
            float falloff = max(0.,1.-dot(delta,delta));
            vStroke = drag.z * falloff * falloff;
            vNap.xy += vStroke * (.076*drag.xy + .13*delta);
          }`);
      shader.fragmentShader = 'varying float vStroke;\n' + shader.fragmentShader;
    }
    // Work in resting coordinates so a combed strip follows the
    // shoulder as it arches. Re-use the nap and brush texture samples.
    if (part === 'body') {
      shader.uniforms.comb = mat.userData.comb;
      shader.vertexShader = 'uniform vec2 comb; varying float vComb;\n' + shader.vertexShader.replace(
        'vNap = position / radius;',
        `vNap = position / radius;
         vComb = 0.;
         if (comb.y > .001) {
           float lane = (position.z-comb.x)/radius;
           vComb = comb.y * max(0., 1.-lane*lane) * smoothstep(.28,1.45,vNap.y);
           vNap.z += .073*vComb;
         }`
      );
      shader.fragmentShader = 'varying float vComb;\n' + shader.fragmentShader;
    }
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
        vec3 bristles;
        {
          float x=vNap.x, y=vNap.y, z=vNap.z;
          ${
            part === 'face'
              ? `
            float fan = smoothstep(.13,.79,abs(x))*(1.-smoothstep(.09,.56,y));
            vec2 crown = vec2(x*(1.04-.53*y),y+.48*(1.-z));
            vec2 side = vec2(y+.24*abs(x)-.16*x*x+.082*z, abs(x) - .59*z);
            bristles = mix(texture(brush,crown*.595).rgb, texture(brush,side*.638).rgb,fan);`
              : part === 'body'
                ? `
            vec2 saddle=vec2(x*(.66+.163*y)+y*.76, z-.46*y+.087*x*x);
            vec2 bib=vec2(x*(1.-.163*y),-y+.53*z+.38*abs(x));
            bristles=mix(texture(brush,saddle*.475).rgb,texture(brush,bib*.49).rgb,smoothstep(1.68,2.95,z));`
                : `
            bristles=texture(brush,vec2(x+.72*z+.21*x*z,-y+.21*z)*1.17).rgb;`
          }
        }
        bristles -= .5;
        float fringe = dot(bristles,vec3(.037,.073,.107))+.018*grain;
        float strokeValue = dot(bristles,vec3(.49,.42,.37))+.273*wash+.103*grain;`
      )
      .replace(
        '#include <opaque_fragment>',
        `
        float edge = 1.0 - max(0.,dot(normal,normalize(vViewPosition)));
        ${part === 'body' ? 'outgoingLight += vec3(.037,.03,.026)*vComb*max(0.,1.+strokeValue*2.);' : ''}
        ${touch ? 'outgoingLight += vec3(.097,.064,.027)*vStroke*max(0.,1.+strokeValue*3.);' : ''}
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
  mat.customProgramCacheKey = () => 'paint-' + part;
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
  const mat = coatMaterial(app.dims.headR, 'face');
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
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFace;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFace = position / radius - vec3(0., 0., .3);');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 c_white, c_chin, c_stripe, c_mouth, c_tongue;
        uniform float gape, bridge;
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
          // His left cheek is open white into the bib. On his right the
          // black mask hooks right under the whisker pad and into the chin.
          float fleck=.67*fringe+.011*sin(35.*px+6.*y);
          float lowerLid=-.082-.058*sin(4.6*x-.95)+.033*px+.021*sin(8.*x);
          float cheekWhite=ink(y-lowerLid+fleck,.018);
          float stripe = bridge + .012*sin(12.*y+.9) + .048*smoothstep(-.22,.09,y);
          float bridgeInk=ink(abs(px-.009)-stripe+fleck*.86,.021);
          float snow = ink(length(vec2((px+.065)*1.03,(y+.232)*1.73))-.093+fleck*1.22,.036);
          bridgeInk *= 1.-.82*snow;
          float curl = length(vec2((px+.312)/.357,(y+.349)/.266));
          float hook=ink(.89-curl+fleck*1.36,.065)*ink(px+.112,.07)*ink(-y-.76,.045)*ink(-z+.012,.25);
          float hood=ink(z+.17*x+.44*smoothstep(.18,.71,-y)+fringe,.07);
          float black=max(hood,max(hook,bridgeInk*ink(-y-.237,.048)));
          fur=mix(fur,c_white*diffuse,cheekWhite*(1.-black));
          // The dark nose runs into an off-centre, comma-shaped mark on
          // the upper lip, then widens again under the chin.
          float dab=length(vec2(px-.096,(y+.379)*1.22))-.103;
          float line=abs(px-.022)-.054-.048*smoothstep(.41,.59,-y);
          float chin=length(vec2((px+.031)*.875,(y+.715)*.93))-.213;
          float chinInk=ink(min(dab,min(line,chin))+fringe*.82,.021)*ink(y+.238,.025);
          fur=mix(fur,c_chin*diffuse,chinInk*smoothstep(.23,.66,z));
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
          fur=mix(fur,cheek*diffuse,blush*(.36+.19*smile+.18*stroke));
        }
        // Warm socket shadow and a fine lifted stroke responding to concern.
        vec2 socket=vec2(x-eyeAt.x,y-eyeAt.y);
        float socketShade=ink(length(socket*vec2(.9,1.03))-(bridge>0.?.237:.326),.121)*front;
        fur*=1.-.54*socketShade;
        vec2 brow = socket - vec2(0.,(bridge > 0. ? .292 : .408)+.054*concern);
        float arch = brow.y + 1.37*brow.x*brow.x + brow.x * (.19+.64*concern);
        float tuft = ink(abs(arch+fringe*.35)+.63*brow.x*brow.x-.026,.018)*smoothstep(.4,.68,z);
        vec3 browInk = bridge > 0. ? vec3(.134,.117,.132) : c_stripe * diffuse * .33;
        fur = mix(fur,browInk,tuft*((bridge>0.?.21:.67)+.39*concern));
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
        float lip = vFace.y + .494 + .053 * sin(11.7 * x) - (.91*smile-.65*concern)*x*x;
        float arc = max(abs(lip) - .018, x - (.285 + .027*smile));
        float seam = max(x - .014, abs(y + .39) - .108);
        vec2 dots = vec2(x-.286, y+.336);
        float freckle = min(length(dots), min(length(dots+vec2(.065,-.04)),length(dots-vec2(.09,.012))));
        fur *= 1. - .27 * ink(freckle-.018,.006) * front;
        float w = .075 + .145 * gape;
        float opening = length(vec2(x / w, (y + .499 + .062 * gape) / (.032 + .19 * gape)));
        float open = ink(opening - 1., .035) * smoothstep(.01, .16, gape);
        vec3 inside = mix(c_mouth, c_tongue, ink(y + .535 + .09 * gape + 2.1 * x*x, .018));
        fur = mix(fur, (bridge>0.?vec3(.002,.001,.003):c_mouth), front * ink(min(seam,arc),.009));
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
        float top = fold+aperture*mix(.743-.287*x2,1.04-.198*x2,kitten);
        float bottom = fold-open*(.988-.384*x2);
        float rim=max(p.y-top,bottom-p.y);
        if(rim>0.) discard;
        float r=length(p);
        vec2 q=p-gaze.xy;
        float pupil=length(q/vec2(gaze.z,.768));
        // Fine radial strokes suspended between the dark limbal ring
        // and a band of ochre. Average the rays out in wide shots.
        float polar=atan(q.y,q.x+.0001);
        float ray=sin(34.*polar+3.*r)+.65*cos(63.*polar-.61*r)+.45*sin(99.*polar+5.*r);
        ray*=1.-smoothstep(.028,.083,fwidth(r));
        vec3 iris=mix(c_irisLow,c_iris,smoothstep(-.93,.47,p.y));
        iris=mix(iris,c_irisLow*vec3(1.12,.75,.47),.37*ink(abs(length(q)-.58)-.048,.18));
        iris*=.86+.148*ray+.228*ink(abs(pupil-1.18)-.17,.18);
        vec3 glass=mix(iris,c_pupil,ink(pupil-1.,.035));
        glass*=1.-.56*smoothstep(.18,.86,p.y);
        float reflection=ink(length((p-vec2(-.14,.25))*vec2(.9,1.68))-.68,.14);
        glass+=vec3(.063,.091,.126)*reflection*smoothstep(.01,.49,p.y+.067*p.x);
        float glint = ink(abs(r-.763)-.019,.018) * ink(p.y+.56,.16);
        glass += .39*glint*c_irisLow;
        glass=mix(c_rim,glass,ink(r-.884,.056));
        float sparkle=ink(length(p-vec2(-.28,.316))-.154,.014)
                  + .91*ink(length(p-vec2(-.045,.434))-.047,.013)
                  + .82*ink(length(p-vec2(.301,-.33))-.059,.012);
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
