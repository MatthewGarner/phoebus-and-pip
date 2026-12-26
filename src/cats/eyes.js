import * as THREE from 'three';
import { mulberry } from '../util/geo.js';

// A strip unwrapped around the iris. Fine fibres divide around the
// collarette in small bundles. Mipmaps keep them quiet in the garden.
function stroma() {
  const w = 512, h = 96, rnd = mulberry(5738);
  const data = new Uint8Array(w*h*4);
  const noise = n => Float32Array.from({length:n}, () => 2*rnd()-1);
  const lanes = [13,31,87,172,249].map(noise);
  function field(i,t) {
    const a = lanes[i], f = a.length*(t+1), lo = Math.floor(f), u = f-lo;
    return THREE.MathUtils.lerp(a[lo%a.length],a[(lo+1)%a.length],u*u*(3-2*u));
  }
  for (let x=0;x<w;x++) {
    const angle = x/w;
    for (let y=0;y<h;y++) {
      const r = y/h, j = 4*(w*y+x);
      const drift = field(0,angle)*.015*r + field(1,angle)*.005*Math.sin(5*r);
      const a = angle+drift;
      const fibre = field(2,a)*.56 + field(3,a-.007*r)*.3 + field(4,a+.009*r)*.14;
      const pits = .16+.06*field(0,angle)+.07*field(1,a)+.053*fibre;
      data[j] = 128+110*fibre+17*field(0,a);
      data[j+1] = 230*Math.exp(-Math.abs(r-pits)*21);
      data[j+2] = 128+55*field(0,a)+34*field(1,a)+28*field(2,a)+10*Math.sin(55*r+17*fibre);
      data[j+3] = 255;
    }
  }
  const t = new THREE.DataTexture(data,w,h);
  t.wrapS = THREE.RepeatWrapping;
  t.generateMipmaps = t.needsUpdate = true;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}
const iris = stroma();

// Each row follows a latitude on a convex cap. Lids sweep over the
// stationary iris, including the wet rim at each corner. The eye itself
// must never squash vertically when the cat blinks.
const cornea = new THREE.PlaneGeometry(2,2,44,24);
cornea.boundingSphere = new THREE.Sphere(new THREE.Vector3(),1.6);
export function eye(app, side) {
  const {headR:r,eyeR:er} = app.dims, k = app.name==='pip';
  const group = new THREE.Group(), { eyeX,eyeY,eyeHeight }=app.shapes;
  group.position.set(side*eyeX*r,eyeY*r,(k?1.137:1.131)*r);
  group.rotation.set(-.068,side*.44,side*(k ? .081 : .17));
  const gaze = new THREE.Vector3(0,0,.55), aperture = {value:1};
  const u = { irisMap:{value:iris}, opening:aperture, gaze:{value:gaze},
    side:{value:side}, kitten:{value:k ? 1 - .84*(app.age ?? 0) : 0} };
  for (const name of ['iris','irisLow','pupil','rim','highlight'])
    u[name] = {value:new THREE.Color(app.colors[name])};
  const mat = new THREE.ShaderMaterial({
    uniforms:u,
    vertexShader:`
      uniform float opening, kitten, side;
      varying vec2 lens, margin, lightAt, viewAt;
      void main(){
        float x = sin(position.x*1.5707963);
        float edge = max(.0,1.-x*x);
        float arc = sqrt(edge) * mix(.78+.22*edge,.92+.08*edge,kitten);
        float o = min(1.,opening);
        float fold = (-.235+.30*x*x)*(1.-o);
        float rise = x*side*.069*arc;
        float top = fold+arc*min(1.,opening*mix(.607,.833,kitten))+rise;
        float bottom = fold-arc*o*.917+rise;
        float y = mix(bottom,top,uv.y);
        float z = sqrt(max(0.,1.-.94*x*x-.9*y*y));
        lens = vec2(x,y);
        margin = vec2(y-bottom,top-y);
        mat3 basis = mat3(normalize(modelViewMatrix[0].xyz), normalize(modelViewMatrix[1].xyz), normalize(modelViewMatrix[2].xyz));
        vec3 view = normalize(-modelViewMatrix[3].xyz);
        vec3 windowDir = normalize((viewMatrix*vec4(-.73,.67,.58,0.)).xyz);
        lightAt = (normalize(view + windowDir)*basis).xy;
        viewAt = (view*basis).xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(x,y,z,1.);
      }`,
    fragmentShader:`
      uniform sampler2D irisMap;
      uniform vec3 iris,irisLow,pupil,rim,highlight,gaze;
      uniform float kitten, side, opening;
      varying vec2 lens,margin,lightAt,viewAt;
      float soft(float d,float w) {
        float aa = max(w,fwidth(d)*.56);
        return 1.-smoothstep(-aa,aa,d);
      }
      void main() {
        vec2 p = lens;
        float rad = length(p);
        // Parallax between the wet surface and the darker iris below.
        vec2 q = p - gaze.xy - .116*viewAt*(1.-.6*rad);
        float r = length(q);
        vec2 st = q/vec2(gaze.z*mix(.61,.86,kitten),mix(.701,.661,kitten));
        st.x *= 1.+mix(.42,.048,kitten)*st.y*st.y;
        float outline = length(st);
        float pupilR = r/max(.001,outline);
        float depth = (r-pupilR)/max(.15,1.-pupilR);
        float polar = atan(q.y,q.x+.00001)/6.2831853+.5;
        vec2 tex = vec2(polar,depth);
        vec2 grad = vec2(-q.y,q.x)/(6.2831853*max(.001,dot(q,q)));
        vec3 fibre = textureGrad(irisMap,tex,
          vec2(dot(grad,dFdx(q)),dFdx(depth)), vec2(dot(grad,dFdy(q)),dFdy(depth))).rgb;
        float mottling = fibre.b-.5;
        float pale = smoothstep(-.83,.37,q.y+.42*mottling);
        vec3 colour = mix(irisLow,iris,pale);
        colour *= .83+.79*(fibre.r-.5)+.35*mottling;
        colour += vec3(.095,.058,.022)*fibre.g;
        colour *= mix(vec3(1.14,.79,.48),vec3(1.),smoothstep(.04,.21,depth));
        colour *= 1.-.87*smoothstep(.63,.958,rad-.043*mottling);
        colour += irisLow*(.25+.27*mottling)*smoothstep(.04,.8,-p.y);
        colour = mix(colour,pupil,soft(outline-1.,.017));
        colour *= .17+.83*smoothstep(.01,.68,margin.y);
        colour = mix(rim*.43,colour,soft(rad-.953,.03));

        // The canopy is reflected high on the cornea. Two small bright
        // sky openings stay in the same light as the cat turns its head.
        // When an eye is only a few pixels wide the two reflected
        // openings merge into one catchlight under the upper lid.
        float distant = smoothstep(.026,.136,fwidth(p.x));
        vec2 l = p - mix(lightAt*.66,clamp(lightAt*.57,vec2(-.48,.08),vec2(.48,.31)),distant)
          + vec2(.093,.012);
        float sky = soft(length((l+vec2(-.14,.076))*vec2(.80,1.54))-.637,.087);
        float leaves = sin(14.*l.x+3.*sin(19.*l.y))+sin(l.y*24.+sin(12.*l.x));
        float strip = smoothstep(-.32,.06,l.y+.12*l.x+.047*leaves);
        colour += vec3(.054,.081,.116)*sky*strip*(.87+.13*leaves);
        float spot = soft(length((l-vec2(-.06,.052))*vec2(1.,1.17))-.131-.051*distant,.021);
        spot += .92*soft(length(l-vec2(.109,-.064))-.049,.012);
        float reflected = soft(length((l-vec2(.42,-.672))*vec2(.58,1.42))-.116,.072);
        colour += vec3(.066,.048,.027)*reflected;
        colour = mix(colour,highlight,clamp(spot,0.,1.));
        float water = soft(abs(margin.x-.112)-.017,.016)*soft(abs(p.x+.18)-.38,.17);
        colour += vec3(.23,.167,.091)*water;
        // Tapered lid margin and a warm tear duct, both occluding the reflection.
        float width = mix(.082,.122,step(margin.y,margin.x));
        vec3 skin = mix(rim*.39,vec3(.133,.058,.047),smoothstep(.71,1.,-side*p.x));
        colour = mix(skin,colour,smoothstep(.006,width,min(margin.x,margin.y)));
        colour = mix(skin,colour,smoothstep(.15,.43,opening));
        gl_FragColor = vec4(colour,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const ball = new THREE.Mesh(cornea,mat);
  ball.scale.set(er*(k?1.076:1.018),er*eyeHeight,er*.367);
  group.add(ball);
  return {group,ball,gaze,side,aperture};
}
