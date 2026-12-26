import * as THREE from 'three';

// Debug only. Position comparisons alone miss repeated vertices: the
// sleeve can meet the same point four times and still leave a slit.
export function attachmentError(rig) {
  const { body, limbs, legs } = rig;
  // A sibling coat can drift even when the skin is watertight.
  for (const part of [body,limbs]) {
    const shell = part.children.find(o=>o.name==='fur');
    if (!shell || !shell.matrixWorld.equals(part.matrixWorld) ||
        shell.geometry.attributes.position !== part.geometry.attributes.position ||
        shell.morphTargetInfluences !== part.morphTargetInfluences) return Infinity;
  }
  const { rows, cols, at } = limbs.userData.grid;
  const torso = new THREE.Vector3(), sleeve = new THREE.Vector3();
  let gap = 0;
  for (let k=0;k<legs.length;k++) {
    const seam = legs[k].userData.seam;
    if (new Set(seam).size !== cols) return Infinity;
    for (let j=0;j<cols;j++) {
      const step = Math.abs(seam[j]-seam[(j+1)%cols]);
      if (step!==1 && step!==body.userData.grid.cols) return Infinity;
      body.getVertexPosition(seam[j],torso).applyMatrix4(body.matrixWorld);
      limbs.getVertexPosition(at(rows,j,k),sleeve).applyMatrix4(limbs.matrixWorld);
      gap = Math.max(gap,torso.distanceToSquared(sleeve));
    }
  }
  return Math.sqrt(gap);
}

// At full wrist flexion the seam can stay closed while a twisted
// cross-section collapses the elbow. Sample opposing vertices.
export function elbowWidth(rig) {
  const { rows, cols, at } = rig.limbs.userData.grid;
  const p = rig.limbs.geometry.attributes.position;
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  let min = Infinity;
  for (let k=0;k<2;k++)
    for (let i=Math.floor(.41*rows);i<=.74*rows;i++)
      for (let j=0;j<cols/2;j++) {
        a.fromBufferAttribute(p,at(i,j,k));
        b.fromBufferAttribute(p,at(i,j+cols/2,k));
        min = Math.min(min,a.distanceToSquared(b));
      }
  return Math.sqrt(min)/rig.dims.legR;
}
