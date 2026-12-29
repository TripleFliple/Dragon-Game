// Floating islands you can really stand on: the solid shape is read from each island model itself,
// so hills, dips, oval shapes and the rocky underside are exactly where they look like they are.
// (Used by settlements.js for building, player.js through collide(), and humans.js for walking.)

import { TAU } from './core.js';
import { variantsOf } from './models.js';

const CELL = .3, ANG = 72, LEV = .75;   // in model units (an island model is about 10 in radius)

// read one island model once: a grid of top heights, and how far out the rock reaches at each depth and direction
function shapeOf(v) {
  if (v.solid) return v.solid;
  let half = 0, low = 0;
  const tris = [];
  for (const { geo } of v.parts) {
    const p = geo.attributes.position, ix = geo.index, n = ix ? ix.count : p.count, at = i => { const j = ix ? ix.getX(i) : i; return [p.getX(j), p.getY(j), p.getZ(j)]; };
    for (let i = 0; i < n; i += 3) { const t = [at(i), at(i + 1), at(i + 2)]; tris.push(t); for (const q of t) { half = Math.max(half, Math.abs(q[0]), Math.abs(q[2])); low = Math.min(low, q[1]); } }
  }
  const N = Math.ceil(half / CELL) + 1, W = N * 2 + 1, top = new Float32Array(W * W).fill(-1e9), L = Math.ceil(-low / LEV) + 1, side = new Float32Array(L * ANG);
  for (const [a, b, c] of tris) {
    // top: every grid point this triangle covers, seen from above
    const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
    if (Math.abs(d) > 1e-9) {
      const x0 = Math.ceil(Math.min(a[0], b[0], c[0]) / CELL), x1 = Math.floor(Math.max(a[0], b[0], c[0]) / CELL), z0 = Math.ceil(Math.min(a[2], b[2], c[2]) / CELL), z1 = Math.floor(Math.max(a[2], b[2], c[2]) / CELL);
      for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) {
        const x = i * CELL, z = j * CELL, u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d, w = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d, o = 1 - u - w;
        if (u < -1e-6 || w < -1e-6 || o < -1e-6) continue;
        const y = u * a[1] + w * b[1] + o * c[1], k = (j + N) * W + i + N; if (y > top[k]) top[k] = y;
      }
    }
    // sides: sample the triangle finely
    const len = Math.max(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]), Math.hypot(b[0] - c[0], b[1] - c[1], b[2] - c[2])), m = Math.max(1, Math.ceil(len / .3));
    for (let i = 0; i <= m; i++) for (let j = 0; j <= m - i; j++) {
      const u = i / m, w = j / m, o = 1 - u - w, y = a[1] * u + b[1] * w + c[1] * o; if (y > 0) continue;
      const x = a[0] * u + b[0] * w + c[0] * o, z = a[2] * u + b[2] * w + c[2] * o, l = Math.floor(-y / LEV), g = Math.floor(((Math.atan2(z, x) + TAU) % TAU) / TAU * ANG) % ANG, r = Math.hypot(x, z);
      if (r > side[l * ANG + g]) side[l * ANG + g] = r;
    }
  }
  let R = 0; for (const r of side) R = Math.max(R, r);
  // the lip: the outermost place in each direction that is still grass rather than the rounded-off rock edge
  const rim = new Float32Array(ANG), S = { N, W, top, L, side, R, rim };
  for (let g = 0; g < ANG; g++) { const a = (g + .5) / ANG * TAU; let r = 3; while (r < R && topAt(S, Math.cos(a) * r, Math.sin(a) * r) > -.3) r += .1; rim[g] = r - .1; }
  return v.solid = S;
}
// top height at a model point (null = past the edge)
function topAt(S, x, z) {
  const fx = x / CELL + S.N, fz = z / CELL + S.N, i = Math.floor(fx), j = Math.floor(fz); if (i < 0 || j < 0 || i >= S.W - 1 || j >= S.W - 1) return null;
  const u = fx - i, w = fz - j, T = S.top, k = j * S.W + i; let s = 0, n = 0;
  for (const [q, f] of [[k, (1 - u) * (1 - w)], [k + 1, u * (1 - w)], [k + S.W, (1 - u) * w], [k + S.W + 1, u * w]]) if (T[q] > -1e8) { s += T[q] * f; n += f; }
  return n > .25 ? s / n : null;
}

export class IslandSolid {
  constructor(model, vi, x, y, z, k, rot) {
    const vs = variantsOf(model); this.S = shapeOf(vs[Math.abs(vi) % vs.length]); this.x = x; this.y = y; this.z = z; this.k = k; this.rot = rot;
    this.cs = Math.cos(rot); this.sn = Math.sin(rot); this.R = this.S.R * k;
  }
  local(x, z) { const dx = x - this.x, dz = z - this.z; return [(dx * this.cs - dz * this.sn) / this.k, (dx * this.sn + dz * this.cs) / this.k]; }
  // height of the ground at a world point, or null past the edge
  topAt(x, z) { const [lx, lz] = this.local(x, z), t = topAt(this.S, lx, lz); return t === null ? null : this.y + t * this.k; }
  // the lowest ground under something about `r` wide, so houses never hang over a dip
  under(x, z, r) { let m = 1e9; for (const [a, b] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) { const t = this.topAt(x + a, z + b); if (t !== null && t < m) m = t; } return m < 1e8 ? m : this.y; }
  // how far the grass reaches from the middle, in a world direction
  edge(a) { const [lx, lz] = this.local(this.x + Math.cos(a), this.z + Math.sin(a)); return this.S.rim[Math.floor(((Math.atan2(lz, lx) + TAU) % TAU) / TAU * ANG) % ANG] * this.k; }
  // stand on it, or be kept outside its rock. Returns the ground under pos (-1e9 = none)
  collide(pos, rad, height, bridge = false) {
    const dx = pos.x - this.x, dz = pos.z - this.z, d = Math.hypot(dx, dz); if (d > this.R + rad) return -1e9;
    const t = this.topAt(pos.x, pos.z);
    if (t !== null && pos.y >= Math.min(t, this.y) - (bridge ? 3 : .6)) return t;       // anywhere above the lip counts as on top, however steep the hill
    const S = this.S, hi = (this.y - pos.y) / this.k, lo = (this.y - pos.y - height) / this.k; if (hi <= 0 || bridge) return -1e9;   // hi = depth of the feet, lo = depth of the head
    const l0 = Math.max(0, Math.floor(lo / LEV)), l1 = Math.min(S.L - 1, Math.floor(hi / LEV)); if (l0 > l1) return -1e9;
    const [lx, lz] = this.local(pos.x, pos.z), g = ((Math.atan2(lz, lx) + TAU) % TAU) / TAU * ANG - .5, g0 = (Math.floor(g) + ANG) % ANG, g1 = (g0 + 1) % ANG, f = g - Math.floor(g);
    let r = 0; for (let l = l0; l <= l1; l++) r = Math.max(r, S.side[l * ANG + g0] * (1 - f) + S.side[l * ANG + g1] * f);
    if (r <= 0) return -1e9;
    const R = r * this.k + rad; if (d < R) { const q = R / (d || .01); pos.x = this.x + (d ? dx : .01) * q; pos.z = this.z + dz * q; }
    return -1e9;
  }
}

