import * as THREE from 'three';
import { lambert } from '../util/geo.js';

/**
 * Face markings painted per pixel. The head and jaw are smooth spheres, but at the closest shots a marking painted into the vertex
 * colours shows the triangles: a narrow blaze between the eyes is only a vertex or two wide, and its edge steps from one triangle to
 * the next. Here the vertex colours carry only the fur, and the markings (the blaze, the white muzzle, the chin patch, the tabby
 * stripes) are worked out in the fragment shader from the same shapes (cat appearance `shapes`), so their edges are smooth curves at
 * any distance, with an edge softness that never drops below a pixel (no shimmer when they are small on screen).
 *
 * kind: 'head' (blaze, muzzle, stripes) or 'jaw' (chin patch). center/scale: where the unit sphere the shapes are written on sits
 * in the mesh's own space. base: the cat's own material, whose colour (the wet tint) this one shares.
 */
export function markingMaterial(app, kind, center, scale, base = null) {
  const m = app.markings;
  const sh = app.shapes;
  const c = app.colors;
  const mat = lambert();
  if (base) mat.color = base.color; // (one tint for the whole cat: getting wet darkens the face with the rest of him)
  const uniforms = {
    uMarkC: { value: new THREE.Vector3(...center) },
    uMarkS: { value: new THREE.Vector3(...scale) },
    uWhite: { value: new THREE.Color(c.white) },
    uStripe: { value: new THREE.Color(c.stripe || c.fur) },
    uChin: { value: new THREE.Color(c.chin) },
    uShape: { value: new THREE.Vector4(sh.blazeTop, sh.blazeBottom, sh.blazeStartY, sh.muzzleY) },
    uChinP: { value: new THREE.Vector4(...(sh.chinPatch || [0, 0, 0, 0])) },
  };
  const defs = [];
  if (kind === 'head') {
    if (m.muzzleWhite) defs.push('#define MK_MUZZLE');
    if (m.blaze) defs.push('#define MK_BLAZE');
    if (m.stripes) defs.push('#define MK_STRIPES');
  } else if (kind === 'jaw' && m.chinPatch && sh.chinPatch && sh.chinPatch[3] > 0) defs.push('#define MK_CHIN');
  mat.onBeforeCompile = (sh0) => {
    Object.assign(sh0.uniforms, uniforms);
    sh0.vertexShader = sh0.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uMarkC;\nuniform vec3 uMarkS;\nvarying vec3 vMarkP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMarkP = (position - uMarkC) / uMarkS;');
    sh0.fragmentShader = sh0.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
${defs.join('\n')}
uniform vec3 uWhite;
uniform vec3 uStripe;
uniform vec3 uChin;
uniform vec4 uShape;
uniform vec4 uChinP;
varying vec3 vMarkP;
// smoothstep that also runs downhill (a > b), as the marking shapes are written
float smk(float a, float b, float x) { float t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
// the same, widened to at least a pixel and a half on screen (a fine edge far away blurs a touch rather than crawling)
float smaa(float a, float b, float x) { float w = fwidth(x) * 0.75; return a < b ? smk(a - w, b + w, x) : smk(a + w, b - w, x); }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  vec3 p = vMarkP;
  float ax = abs(p.x);
#ifdef MK_MUZZLE
  float mz = smaa(0.5, 0.9, p.z) * smaa(uShape.w + 0.12, uShape.w - 0.32, p.y);
  float mw = 1.0 - smaa(0.26, 0.56, ax);
  diffuseColor.rgb = mix(diffuseColor.rgb, uWhite, mz * mw);
#endif
#ifdef MK_BLAZE
  // a white wedge: narrow between the eyes, widening down over the muzzle; a clean edge, soft only over a few millimetres
  float wdt = uShape.x + (uShape.y - uShape.x) * smk(uShape.z, -0.05, p.y);
  float bl = (1.0 - smaa(wdt * 0.8, wdt * 1.04, ax)) * smaa(0.2, 0.5, p.z) * smaa(uShape.z + 0.08, uShape.z - 0.08, p.y);
  diffuseColor.rgb = mix(diffuseColor.rgb, uWhite, bl);
#endif
#ifdef MK_STRIPES
  float dx = min(min(abs(p.x - 0.3), abs(p.x + 0.3)), ax);
  float st = (1.0 - smaa(0.035, 0.1, dx)) * smaa(0.52, 0.72, p.y) * smaa(0.15, 0.4, p.z) * (1.0 - smaa(0.88, 0.97, p.y)) * 0.9;
  diffuseColor.rgb = mix(diffuseColor.rgb, uStripe, st);
#endif
#ifdef MK_CHIN
  float dd = length(vec3((p.x - uChinP.x) * 1.15, (p.y - uChinP.y) * 1.1, p.z - uChinP.z));
  diffuseColor.rgb = mix(diffuseColor.rgb, uChin, 1.0 - smaa(uChinP.w * 0.78, uChinP.w * 1.04, dd));
#endif
}`
      );
  };
  mat.customProgramCacheKey = () => 'markings:' + kind + ':' + defs.join(',');
  return mat;
}
