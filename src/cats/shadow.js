// The soft shadow map cannot resolve individual hairs or toe pads. Reuse
// the actual animated vertices at wider intervals for depth only. The
// colour pass, ray casts and contact tests keep the complete surface.
export function shadowGrid(rows, sides, rowCount, sideCount, vertex, reverse = false, out = [], opening) {
  function triangle(a, b, c) {
    if (a !== b && b !== c && a !== c) out.push(a, reverse ? c : b, reverse ? b : c);
  }
  const point = (i, j) => vertex(Math.round(i * rows / rowCount), Math.round(j * sides / sideCount) % sides);
  for (let i = 0; i < rowCount; i++) {
    for (let j = 0; j < sideCount; j++) {
      if (opening?.((i+.5)*rows/rowCount,(j+.5)*sides/sideCount)) continue;
      const a = point(i, j), b = point(i + 1, j), c = point(i, j + 1), d = point(i + 1, j + 1);
      triangle(a, b, c);
      triangle(c, b, d);
    }
  }
  return out;
}

export function shadowSurface(mesh, shadow) {
  const geo = mesh.geometry;
  const full = geo.index.count;
  geo.setIndex([...geo.index.array, ...shadow]);
  geo.setDrawRange(0, full);
  mesh.onBeforeShadow = () => geo.setDrawRange(full, shadow.length);
  mesh.onAfterShadow = () => geo.setDrawRange(0, full);
}

// The first member of each face, ear and paw batch is a welded sphere.
// Reconstruct the original latitude rings from its triangle order. The
// poles and seam are shared after smoothing.
export function sphereGrid(mesh, w, h) {
  const index = mesh.geometry.index.array;
  const grid = new Uint32Array((h + 1) * w);
  let n = 0;
  for (let i = 0; i < h; i++) {
    for (let j = 0; j < w; j++) {
      // Three emits (a,b,d), (b,c,d) except at the poles. The
      // bottom pole is d in the last strip, which has no second face.
      grid[i * w + j] = index[n + (i > 0 ? 1 : 0)];
      if (i === h - 1) grid[h * w + j] = index[n + 2];
      n += (i === 0 || i === h - 1) ? 3 : 6;
    }
  }
  return { rows: h, cols: w, at: (i, j) => grid[i * w + j] };
}

export function sphereShadow(mesh, w, h, cols, rows) {
  const grid = sphereGrid(mesh, w, h);
  shadowSurface(mesh, shadowGrid(h, w, rows, cols, grid.at));
  return grid;
}
