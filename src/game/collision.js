import { LAYOUT, buildObstacles } from '../world/layout.js';


/** Simple circle/box collision with sliding, plus a look-ahead steering helper. */
export class Collision {
  constructor(o = buildObstacles(), bounds = LAYOUT.bounds) {
    this.B = bounds;
    this.circles = o.circles;
    this.boxes = o.boxes;
  }

  inBounds(x, z, r = 0) {
    const B = this.B;
    return x > B.minX + r * 0.3 && x < B.maxX - r * 0.3 && z > B.minZ && z < B.maxZ;
  }

  blocked(x, z, r) {
    if (!this.inBounds(x, z, r)) return true;
    for (const c of this.circles) {
      const dx = x - c.x;
      const dz = z - c.z;
      const rr = c.r + r;
      if (dx * dx + dz * dz < rr * rr) return true;
    }
    for (const b of this.boxes) {
      const cx = Math.max(b.x - b.hw, Math.min(x, b.x + b.hw));
      const cz = Math.max(b.z - b.hd, Math.min(z, b.z + b.hd));
      const dx = x - cx;
      const dz = z - cz;
      if (dx * dx + dz * dz < r * r) return true;
    }
    return false;
  }

  /** obstacle test ignoring the garden bounds (used for tail sweeps near the fence, handled separately) */
  blockedNoBounds(x, z, r) {
    for (const c of this.circles) {
      const dx = x - c.x;
      const dz = z - c.z;
      const rr = c.rv + r;
      if (dx * dx + dz * dz < rr * rr) return true;
    }
    for (const b of this.boxes) {
      const cx = Math.max(b.x - b.vhw, Math.min(x, b.x + b.vhw));
      const cz = Math.max(b.z - b.vhd, Math.min(z, b.z + b.vhd));
      if ((x - cx) ** 2 + (z - cz) ** 2 < r * r) return true;
    }
    return false;
  }

  /** Push pos ({x,z}) out of obstacles and back inside the garden. */
  resolve(pos, r, bounds = true) {
    for (let iter = 0; iter < 2; iter++) {
      for (const c of this.circles) {
        const dx = pos.x - c.x;
        const dz = pos.z - c.z;
        const rr = c.r + r;
        const d2 = dx * dx + dz * dz;
        if (d2 < rr * rr) {
          const d = Math.sqrt(d2) || 0.0001;
          pos.x = c.x + (dx / d) * rr;
          pos.z = c.z + (dz / d) * rr;
        }
      }
      for (const b of this.boxes) {
        const cx = Math.max(b.x - b.hw, Math.min(pos.x, b.x + b.hw));
        const cz = Math.max(b.z - b.hd, Math.min(pos.z, b.z + b.hd));
        let dx = pos.x - cx;
        let dz = pos.z - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 < r * r) {
          if (d2 < 1e-8) {
            // centre inside the box: exit along the shallowest axis
            const px = b.hw - Math.abs(pos.x - b.x);
            const pz = b.hd - Math.abs(pos.z - b.z);
            if (px < pz) pos.x = b.x + Math.sign(pos.x - b.x || 1) * (b.hw + r);
            else pos.z = b.z + Math.sign(pos.z - b.z || 1) * (b.hd + r);
          } else {
            const d = Math.sqrt(d2);
            pos.x = cx + (dx / d) * r;
            pos.z = cz + (dz / d) * r;
          }
        }
      }
    }
    if (bounds) {
      pos.x = Math.max(this.B.minX, Math.min(this.B.maxX, pos.x));
      pos.z = Math.max(this.B.minZ, Math.min(this.B.maxZ, pos.z));
    }
    return pos;
  }

  /** Returns a direction (unit) that avoids obstacles ahead, preferring `prefSign` turns. */
  steer(x, z, dx, dz, r, look = 0.85, prefSign = 1) {
    if (!this.blocked(x + dx * look, z + dz * look, r)) return { dx, dz, sign: prefSign };
    const angles = [0.5, 1.0, 1.5, 2.0];
    for (const a of angles) {
      for (const s of [prefSign, -prefSign]) {
        const c = Math.cos(a * s);
        const sn = Math.sin(a * s);
        const nx = dx * c - dz * sn;
        const nz = dx * sn + dz * c;
        if (!this.blocked(x + nx * look, z + nz * look, r)) return { dx: nx, dz: nz, sign: s };
      }
    }
    return { dx, dz, sign: prefSign };
  }

  nearestFree(x, z, r) {
    const p = { x, z };
    this.resolve(p, r + 0.05);
    return p;
  }

  /** A free spot roughly `dist` from (x,z), trying a few bearings. */
  freeSpotNear(x, z, r, dist = 1.4, bearing = 0) {
    for (let i = 0; i < 16; i++) {
      const a = bearing + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.4;
      const px = x + Math.sin(a) * dist;
      const pz = z + Math.cos(a) * dist;
      if (!this.blocked(px, pz, r + 0.05)) return { x: px, z: pz };
    }
    return this.nearestFree(x, z, r);
  }
}
