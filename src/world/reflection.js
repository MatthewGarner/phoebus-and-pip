import * as THREE from 'three';

// A little portrait in the water. Share the actual face meshes, materials
// and expression uniforms. Draw the face and bib only when the water
// is in view. Neither the garden nor its shadow pass is rendered twice.
export function waterPortrait(cat) {
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1.36, .01, 5);
  const sky = new THREE.HemisphereLight(0xfff5e2, 0xe8dbbd, 1.94);
  const key = new THREE.DirectionalLight(0xfff0d2, 1.55);
  scene.add(sky, key, key.target);
  const head = cat.rig.head;
  const copies = [];
  function share(source) {
    if (!source.isMesh || source.name === 'fur') return; // (a ripple this small can't show single hairs)
    const copy = new THREE.Mesh(source.geometry, source.material);
    copy.matrixAutoUpdate = copy.frustumCulled = false;
    copy.morphTargetInfluences = source.morphTargetInfluences;
    copies.push({source, copy});
    scene.add(copy);
  }
  head.traverse(share);
  // Continue the fur under the chin all the way to the near lip.
  share(cat.rig.body);

  const surface = new THREE.WebGLRenderTarget(144, 170);
  const centre = new THREE.Vector3(), clear = new THREE.Color();
  function draw(renderer) {
    for (const {source, copy} of copies) {
      copy.visible = source.visible;
      if (copy.visible) copy.matrix.copy(source.matrixWorld);
    }
    const r = cat.dims.headR;
    centre.set(0, .19*cat.rig.dims.headR, .32*cat.rig.dims.headR).applyMatrix4(head.matrixWorld);
    const x = Math.sin(cat.heading), z = Math.cos(cat.heading);
    const down = cat.anim.mode === 'rim' ? .82 : .53;
    camera.position.set(centre.x+x, centre.y-down, centre.z+z);
    camera.lookAt(centre);
    camera.zoom = 1 / (1.54*r);
    camera.updateProjectionMatrix();
    key.target.position.copy(centre);
    key.position.set(centre.x+x-.54*z, centre.y+.81, centre.z+z+.54*x);

    const previous = renderer.getRenderTarget();
    const reset = renderer.info.autoReset;
    renderer.info.autoReset = false;
    renderer.getClearColor(clear);
    const alpha = renderer.getClearAlpha();
    try {
      renderer.setRenderTarget(surface);
      renderer.setClearColor(0, 0);
      renderer.render(scene, camera);
    } finally {
      renderer.info.autoReset = reset;
      renderer.setRenderTarget(previous);
      renderer.setClearColor(clear, alpha);
    }
  }
  return (size, water) => {
    const wave = { value: new THREE.Vector2() };
    const material = new THREE.MeshBasicMaterial({
      map: surface.texture, transparent: true, opacity: 0, depthWrite: false, color: 0xf2faff,
    });
    // Displace the reflection in little travelling ripples. Keep the
    // waterline still, even when a paw hits the surface.
    material.onBeforeCompile = shader => {
      shader.uniforms.wave = wave;
      shader.fragmentShader = 'uniform vec2 wave;\n' + shader.fragmentShader.replace(
        '#include <map_fragment>',
        `vec2 uv = vec2(1. - vMapUv.x, vMapUv.y);
         vec2 p = vec2(uv.x - .5, 1.18 * (uv.y - 1.) + .5);
         float r = length(p);
         uv.x += sin(uv.y * 42. + wave.x) * .004;
         uv += p * sin(48. * r - wave.x * 6.) * wave.y * .081;
         diffuseColor *= texture2D(map,uv);
         float gleam = smoothstep(.91,1.,sin(uv.y*69.+wave.x+2.*sin(uv.x*13.)));
         diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.33,.63,.72),.13+.14*gleam);
         float edge = length(vec2(p.x, max(p.y, 0.)));
         diffuseColor.a *= smoothstep(0.,.25,uv.y) * (1. - smoothstep(.41,.51,edge));`
      );
    };
    const plane = new THREE.PlaneGeometry(size, size * 1.18);
    plane.translate(0, -.09 * size, 0);
    const face = new THREE.Mesh(plane,material);
    face.rotation.set(-Math.PI / 2, -Math.PI / 2, 0, 'YXZ');
    face.renderOrder = 3;
    face.visible = false;
    face.onBeforeRender = renderer => {
      wave.value.set(cat.anim.t * 2.9, water.wobble);
      draw(renderer);
    };
    return face;
  };
}
