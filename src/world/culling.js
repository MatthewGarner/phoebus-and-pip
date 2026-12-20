import * as THREE from 'three';

// Most of the shadow camera lies outside a portrait shot. Reject a
// batch only if the whole box is behind a view plane AND sunlight takes
// its shadow further out through that plane. This keeps off-screen trees
// casting into the frame even when the evening sun is low.
export function installSceneryCulling(game) {
  const { scene, camera, lighting, torch } = game;
  const clip = new THREE.Frustum();
  const matrix = new THREE.Matrix4();
  const box = new THREE.Box3();
  const corner = new THREE.Vector3();
  const hidden = [];
  function visit(mesh) {
    if (!mesh.isMesh || !mesh.frustumCulled || mesh.children.length ||
        mesh.isInstancedMesh || mesh.isSkinnedMesh || mesh.morphTargetInfluences ||
        mesh.customDepthMaterial) return;
    const g = mesh.geometry;
    if (g.attributes.position?.usage !== THREE.StaticDrawUsage) return;
    if (!g.boundingBox) g.computeBoundingBox();
    box.copy(g.boundingBox).applyMatrix4(mesh.matrixWorld);
    for (const plane of clip.planes) {
      const n = plane.normal;
      if (mesh.castShadow && (torch.spot.visible || n.dot(lighting.offset) < 0)) continue;
      corner.set(n.x > 0 ? box.max.x : box.min.x, n.y > 0 ? box.max.y : box.min.y, n.z > 0 ? box.max.z : box.min.z);
      // Guard band for soft shadow taps, normal bias and swaying plants.
      if (plane.distanceToPoint(corner) < -0.35) {
        hidden.push(mesh);
        mesh.visible = false;
        return;
      }
    }
  }
  scene.onBeforeRender = (renderer, world, view) => {
    if (view !== camera || game.cam.zoomE > 0.6) return;
    clip.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    // Skip both rigs. The puddle mirror can borrow Pip for a second
    // camera during the render, and several limbs are posed on the GPU.
    for (const root of world.children) {
      if (root !== game.phoebus.root && root !== game.pip.root) root.traverseVisible(visit);
    }
  };
  scene.onAfterRender = () => {
    for (const mesh of hidden) mesh.visible = true;
    hidden.length = 0;
  };
}
