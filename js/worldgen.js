// World generator v2. Pure data (no three.js): heightmap, water, climate,
// biomes, colors, rivers, lakes, volcanoes, settlements, roads, territories,
// breath shrines and props. Same seed => same world.
//
// Order: noise terrain -> volcanoes -> lakes -> rivers -> settlement sites
// (flattened) -> biomes and colors -> farms and roads -> props.

import { TAU, clamp, lerp, smooth, rng, makeNoise, placeName, Grid } from './core.js';
import { WORLD, BIOMES, BI, TERRITORY } from './config.js';

const NOWATER = -999;

export class World {
  constructor(seed) {
    this.seed = seed;
    this.size = WORLD.size; this.N = WORLD.cells; this.V = this.N + 1;
    this.cell = this.size / this.N; this.half = this.size / 2;
    const n = this.V * this.V;
    this.H = new Float32Array(n);      // ground height
    this.W = new Float32Array(n).fill(NOWATER); // river/lake surface height
    this.T = new Float32Array(n);      // temperature  (-1 cold .. 1 hot)
    this.M = new Float32Array(n);      // moisture     (-1 dry .. 1 wet)
    this.B = new Uint8Array(n);        // biome index
    this.C = new Uint8Array(n * 3);    // vertex color
    this.road = new Uint8Array(n);
    this.sites = { cities: [], villages: [], forts: [], sky: [], volcanoes: [], lakes: [], rivers: [], territories: [], shrines: {}, nest: null };
    this.chunkN = this.N / WORLD.chunkCells;
    this.props = []; // per chunk: array of props
    this.treeGrid = new Grid(this.size, 32);
  }
  idx(ix, iz) { return iz * this.V + ix; }
  // smooth (Catmull-Rom) ground height at world x,z: curves between grid points
  // instead of flat triangles; passes exactly through every grid height
  heightAt(x, z) {
    const fx = (x + this.half) / this.cell, fz = (z + this.half) / this.cell;
    const ix = Math.floor(fx), iz = Math.floor(fz);
    if (ix < 0 || iz < 0 || ix >= this.N || iz >= this.N) return -40;
    return this.gridHeight(ix, iz, fx - ix, fz - iz);
  }
  gridHeight(ix, iz, tx, tz) {
    const V = this.V, H = this.H, N = this.N;
    const x0 = ix > 0 ? ix - 1 : 0, x3 = ix + 2 <= N ? ix + 2 : N, x2 = ix + 1 <= N ? ix + 1 : N;
    const cr = (p0, p1, p2, p3, t) => p1 + .5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
    const row = r => { r = r < 0 ? 0 : r > N ? N : r; const o = r * V; return cr(H[o + x0], H[o + ix], H[o + x2], H[o + x3], tx); };
    const a = row(iz - 1), b = row(iz), c = row(iz + 1), d = row(iz + 2);
    const h = cr(a, b, c, d, tz);
    // keep within the cell's own range (no overshoot bumps at cliffs)
    const i = iz * V + ix, h0 = H[i], h1 = H[i + (ix < N ? 1 : 0)], h2 = H[i + (iz < N ? V : 0)], h3 = H[i + (ix < N ? 1 : 0) + (iz < N ? V : 0)];
    const lo = Math.min(h0, h1, h2, h3), hi = Math.max(h0, h1, h2, h3), pad = (hi - lo) * .25 + .3;
    return h < lo - pad ? lo - pad : h > hi + pad ? hi + pad : h;
  }
  // water surface height at x,z (sea = 0, rivers and lakes above that)
  waterAt(x, z) {
    const fx = (x + this.half) / this.cell, fz = (z + this.half) / this.cell;
    const ix = Math.round(fx), iz = Math.round(fz);
    if (ix < 0 || iz < 0 || ix > this.N || iz > this.N) return 0;
    const w = this.W[iz * this.V + ix];
    return w > 0 ? w : 0;
  }
  biomeAt(x, z) {
    const ix = clamp(Math.round((x + this.half) / this.cell), 0, this.N), iz = clamp(Math.round((z + this.half) / this.cell), 0, this.N);
    return BIOMES[this.B[iz * this.V + ix]].id;
  }
  tempAt(x, z) { const ix = clamp(Math.round((x + this.half) / this.cell), 0, this.N), iz = clamp(Math.round((z + this.half) / this.cell), 0, this.N); return this.T[iz * this.V + ix]; }
  chunkOf(x, z) { const cs = this.size / this.chunkN; return clamp(Math.floor((z + this.half) / cs), 0, this.chunkN - 1) * this.chunkN + clamp(Math.floor((x + this.half) / cs), 0, this.chunkN - 1); }
  allSettlements() { return [...this.sites.cities, ...this.sites.forts, ...this.sites.villages, ...this.sites.sky]; }
  settlementAt(x, z, pad = 0) { for (const s of this.allSettlements()) { if (Math.hypot(x - s.x, z - s.z) < s.r + pad) return s; } return null; }
}

const yieldFrame = () => new Promise(r => setTimeout(r, 0));

export async function generateWorld(seed, onProgress = () => { }) {
  const w = new World(seed);
  const { V, N, cell: CELL, half: HALF, H, W, T, M } = w;
  const r = rng(seed * 9973 + 17);
  const nz = makeNoise(seed), nc = makeNoise(seed + 101);
  const X = ix => ix * CELL - HALF;
  const climA = r() * TAU, cdx = Math.cos(climA), cdz = Math.sin(climA);
  w.climateDir = [cdx, cdz];
  const badK = new Float32Array(V * V);

  // ---------- 1. base terrain + climate ----------
  for (let iz = 0; iz < V; iz++) {
    const z = X(iz);
    for (let ix = 0; ix < V; ix++) {
      const x = X(ix), i = iz * V + ix;
      const qx = x + 170 * nz.fbm(x * .0011, z * .0011, 3), qz = z + 170 * nz.fbm(x * .0011 + 40, z * .0011 - 23, 3);
      const rr = Math.hypot(x, z) / HALF;
      const land = 0.74 - rr * 0.98 + nz.fbm(qx * .00095, qz * .00095, 4) * 0.65;
      const lat = (x * cdx + z * cdz) / HALF;
      let t = lat * 0.8 + nc.fbm(x * .0012, z * .0012, 3) * 0.5;
      let m = nc.fbm(x * .0015 + 300, z * .0015 - 200, 4) * 1.0;
      let h;
      if (land < 0) h = Math.max(-70, land * 120);
      else {
        const sh = smooth(0, .1, land);
        h = Math.pow(land, 0.85) * 36 + nz.fbm(x * .0055, z * .0055, 3) * 7 * sh + 0.6;
        const mm = smooth(0.06, 0.4, nz.fbm(qx * .0007 + 77, qz * .0007 - 12, 3)) * smooth(0.04, 0.3, land);
        if (mm > 0) { const rg = nz.ridged(qx * .0023, qz * .0023, 5); h += mm * (rg * rg * 230 + rg * 22); }
        // red canyon terraces in hot, half-dry land
        const k = smooth(.3, .45, t) * smooth(-.32, -.15, m) * (1 - smooth(.08, .2, m)) * sh * (1 - mm);
        if (k > 0.05) {
          const hh = h + k * (nz.ridged(x * .004 + 9, z * .004, 3) * 60);
          const step = 11, f = (hh / step) % 1, ter = Math.floor(hh / step) * step + smooth(0.75, 1, f) * step;
          h = lerp(h, ter, k); badK[i] = k;
        }
      }
      T[i] = t - Math.max(0, h - 12) / 130;
      M[i] = m;
      H[i] = h;
    }
    if (iz % 48 === 0) { onProgress('Raising mountains', iz / V * .35); await yieldFrame(); }
  }
  // gentle erosion: soften grid-sized bumps and needle spikes, keep big shapes
  for (let pass = 0; pass < 2; pass++) {
    const H2 = H.slice();
    for (let iz = 1; iz < N; iz++) for (let ix = 1; ix < N; ix++) {
      const i = iz * V + ix, avg = (H[i - 1] + H[i + 1] + H[i - V] + H[i + V]) * .1875 + (H[i - V - 1] + H[i - V + 1] + H[i + V - 1] + H[i + V + 1]) * .0625;
      H2[i] = H[i] * .45 + avg * .55;
    }
    H.set(H2);
  }
  const at = (x, z) => { const ix = clamp(Math.round((x + HALF) / CELL), 0, N), iz = clamp(Math.round((z + HALF) / CELL), 0, N); return iz * V + ix; };
  const hAt = (x, z) => H[at(x, z)];
  // apply fn(i, x, z, d) to verts within radius R of x,z
  const around = (x, z, R, fn) => {
    const i0 = clamp(Math.floor((x - R + HALF) / CELL), 0, N), i1 = clamp(Math.ceil((x + R + HALF) / CELL), 0, N);
    const j0 = clamp(Math.floor((z - R + HALF) / CELL), 0, N), j1 = clamp(Math.ceil((z + R + HALF) / CELL), 0, N);
    for (let iz = j0; iz <= j1; iz++) for (let ix = i0; ix <= i1; ix++) { const px = X(ix), pz = X(iz), d = Math.hypot(px - x, pz - z); if (d <= R) fn(iz * V + ix, px, pz, d); }
  };
  const randLand = (maxR = HALF * 0.8) => { const a = r() * TAU, rr = Math.sqrt(r()) * maxR; return [Math.cos(a) * rr, Math.sin(a) * rr]; };
  const farFrom = (x, z, list, d) => list.every(s => Math.hypot(s.x - x, s.z - z) > d);

  // ---------- 2. volcanoes ----------
  onProgress('Lighting volcanoes', .37); await yieldFrame();
  for (let tries = 0; tries < 3000 && w.sites.volcanoes.length < 2; tries++) {
    const [x, z] = randLand(HALF * 0.7), i = at(x, z);
    if (H[i] < 6 || H[i] > 50 || T[i] < 0.3 || !farFrom(x, z, w.sites.volcanoes, 900)) continue;
    const base = H[i], R = 150, top = base + 165, crater = 26;
    around(x, z, R, (j, px, pz, d) => {
      const cone = base + Math.pow(1 - d / R, 1.5) * 165 + nz.fbm(px * .03, pz * .03, 2) * 4 * (1 - d / R);
      const c = d < crater ? top - 38 * Math.pow(1 - d / crater, 0.6) : cone;
      H[j] = Math.max(H[j] * smooth(0, R * .3, R - d) + 0, 0) > c ? H[j] : Math.max(H[j], d < crater ? c : cone);
      if (d < crater) H[j] = c;
    });
    w.sites.volcanoes.push({ x, z, r: R, rim: hAt(x + crater, z), lavaY: top - 34, crater });
  }

  // ---------- 3. lakes ----------
  onProgress('Filling lakes', .4); await yieldFrame();
  for (let tries = 0; tries < 2000 && w.sites.lakes.length < 7; tries++) {
    const [x, z] = randLand(HALF * 0.75), i = at(x, z);
    if (H[i] < 5 || H[i] > 55 || !farFrom(x, z, w.sites.lakes, 400) || !farFrom(x, z, w.sites.volcanoes, 300)) continue;
    const R = r.range(35, 75), L = H[i] + 0.5;
    // check the ground isn't wildly uneven (no lake on a cliff)
    let lo = 1e9, hi = -1e9; for (let k = 0; k < 12; k++) { const a = k / 12 * TAU, hh = hAt(x + Math.cos(a) * R, z + Math.sin(a) * R); lo = Math.min(lo, hh); hi = Math.max(hi, hh); }
    if (hi - lo > 25 || lo < 1.5) continue;
    around(x, z, R + 30, (j, px, pz, d) => {
      const rr = R * (1 + nz.fbm(px * .02, pz * .02, 2) * .32 + nz.n2(px * .07, pz * .07) * .06);
      // gently shelving shore: shallow near the edge, deep in the middle, low natural banks
      if (d < rr) { H[j] = Math.min(H[j], L - 0.3 - 8 * smooth(0, .65, 1 - d / rr)); W[j] = L; }
      else H[j] = Math.max(H[j], lerp(L + 0.25, H[j], smooth(rr, rr + 40, d)));
    });
    w.sites.lakes.push({ x, z, r: R, level: L, name: placeName(r) + ' Lake' });
  }

  // ---------- 4. rivers ----------
  onProgress('Carving rivers', .45); await yieldFrame();
  const riverId = new Int16Array(V * V).fill(-1);
  const DX = [1, -1, 0, 0, 1, 1, -1, -1], DZ = [0, 0, 1, -1, 1, -1, 1, -1];
  const tryRiver = (sx, sz, id, startSurf) => {
    let ix = clamp(Math.round((sx + HALF) / CELL), 1, N - 1), iz = clamp(Math.round((sz + HALF) / CELL), 1, N - 1);
    let surf = startSurf ?? H[iz * V + ix] - 0.5, pdx = 0, pdz = 0;
    const path = [], seen = new Set();
    for (let step = 0; step < 2600; step++) {
      const i = iz * V + ix; seen.add(i);
      surf = Math.min(surf, H[i] - 0.5);
      path.push([ix, iz, surf]);
      if (H[i] < -1.5 && step > 4) return path;
      if (riverId[i] >= 0 && riverId[i] !== id && step > 6) return path;
      if (H[i] - surf > 45) return null; // would carve an absurd slot canyon
      const x = X(ix), z = X(iz), rr = Math.hypot(x, z) || 1;
      let best = -1, bc = 1e9;
      for (let k = 0; k < 8; k++) {
        const nx = ix + DX[k], nzz = iz + DZ[k];
        if (nx < 1 || nzz < 1 || nx >= N || nzz >= N) continue;
        const j = nzz * V + nx; if (seen.has(j)) continue;
        const diag = k >= 4 ? 1.414 : 1;
        let c = (H[j] - H[i]) / diag - (DX[k] * x + DZ[k] * z) / rr * 0.35 - (DX[k] * pdx + DZ[k] * pdz) * 0.25 + nz.n2(nx * .035 + 50, nzz * .035) * 0.9 + r() * 0.15;
        if (riverId[j] >= 0 && riverId[j] !== id) c -= 2;
        if (c < bc) { bc = c; best = k; }
      }
      if (best < 0) return null;
      pdx = DX[best]; pdz = DZ[best]; ix += pdx; iz += pdz;
    }
    return null;
  };
  // each river vertex takes the level of the NEAREST path point (not the highest),
  // so steep rivers slope smoothly instead of forming flat terraces
  const W0 = W.slice(), rD = new Float32Array(W.length).fill(1e9);
  const carve = (path, id) => {
    // even out the river's fall: no cliff steps, the drop is spread over the
    // cells upstream (carving a little gorge), so the surface slopes like a rapid
    for (let k = path.length - 2; k >= 0; k--) { if (W0[path[k][1] * V + path[k][0]] > 0.05) continue; path[k][2] = Math.min(path[k][2], path[k + 1][2] + 1.1); }
    for (let pass = 0; pass < 2; pass++) for (let k = 2; k < path.length - 2; k++) { if (W0[path[k][1] * V + path[k][0]] > 0.05) continue; let a = 0; for (let m = -2; m <= 2; m++) a += path[k + m][2]; path[k][2] = Math.min(path[k][2], a / 5); }
    path.forEach(([ix, iz, surf], s) => {
      const wdt = Math.min(3.2, 1.1 + s / 260), x = X(ix), z = X(iz);
      around(x, z, (wdt + 3.5) * CELL, (j, px, pz, d) => {
        const dc = d / CELL;
        if (dc < wdt) { H[j] = Math.min(H[j], surf - 0.6 - 1.8 * (1 - (dc / wdt) ** 2)); if (surf > 0.05 && dc < rD[j]) { rD[j] = dc; W[j] = Math.max(W0[j], surf); } riverId[j] = id; }
        else H[j] = Math.min(H[j], lerp(surf + 0.5, H[j], smooth(wdt, wdt + 3.5, dc)));
      });
    });
  };
  // sources: lake outflows, then mountain springs
  let rid = 0;
  for (const L of w.sites.lakes) {
    const a = r() * TAU; const p = tryRiver(L.x + Math.cos(a) * L.r * .9, L.z + Math.sin(a) * L.r * .9, rid, L.level);
    if (p && p.length > 20) { carve(p, rid); w.sites.rivers.push({ id: rid, from: 'lake', path: p.filter((_, k) => k % 6 === 0).map(([ix, iz]) => [X(ix), X(iz)]) }); rid++; }
  }
  for (let tries = 0; tries < 400 && w.sites.rivers.length < 13; tries++) {
    const [x, z] = randLand(HALF * 0.7), i = at(x, z);
    if (H[i] < 35 || H[i] > 120) continue;
    if (!w.sites.rivers.every(rv => rv.path.every(([px, pz]) => Math.hypot(px - x, pz - z) > 200))) continue;
    const p = tryRiver(x, z, rid);
    if (p && p.length > 60) { carve(p, rid); w.sites.rivers.push({ id: rid, from: 'spring', path: p.filter((_, k) => k % 6 === 0).map(([ix, iz]) => [X(ix), X(iz)]) }); rid++; }
  }
  // dilate water levels one ring so the water surface meets the banks
  // smooth river levels (no stair steps), then extend the surface under the banks
  for (let pass = 0; pass < 10; pass++) { const W2 = W.slice(); for (let iz = 1; iz < N; iz++) for (let ix = 1; ix < N; ix++) { const i = iz * V + ix; if (W[i] === NOWATER || W0[i] > 0.05) continue; let s = W[i], n = 1; for (let k = 0; k < 8; k++) { const v = W[i + DX[k] + DZ[k] * V]; if (v !== NOWATER) { s += v; n++; } } W2[i] = Math.min(W[i] + .15, s / n); } W.set(W2); }
  for (let ring = 0; ring < 3; ring++) { const W2 = W.slice(); for (let iz = 1; iz < N; iz++) for (let ix = 1; ix < N; ix++) { const i = iz * V + ix; if (W[i] !== NOWATER) continue; let m = NOWATER; for (let k = 0; k < 8; k++) { const v = W[i + DX[k] + DZ[k] * V]; if (v > m) m = v; } if (m !== NOWATER && H[i] > m - .2) W2[i] = m; } W.set(W2); }

  // knock down lone spikes left between carved cells near water
  for (let pass = 0; pass < 2; pass++) for (let iz = 1; iz < N; iz++) for (let ix = 1; ix < N; ix++) {
    const i = iz * V + ix; let mx = -1e9, s = 0, wet = false;
    for (let k = 0; k < 8; k++) { const j = i + DX[k] + DZ[k] * V, h = H[j]; s += h; if (h > mx) mx = h; if (W[j] !== NOWATER) wet = true; }
    if ((wet || W[i] !== NOWATER) && H[i] > mx + .8) H[i] = s / 8;
  }
  // ---------- 5. settlement sites ----------
  onProgress('Founding cities', .55); await yieldFrame();
  const S = w.sites, all = () => [...S.cities, ...S.forts, ...S.villages];
  const spread = (x, z, R) => { let lo = 1e9, hi = -1e9; for (let k = 0; k < 16; k++) { const a = k / 16 * TAU; for (const f of [.5, 1]) { const hh = hAt(x + Math.cos(a) * R * f, z + Math.sin(a) * R * f); lo = Math.min(lo, hh); hi = Math.max(hi, hh); } } return [lo, hi]; };
  const wetNear = (x, z, R) => { let n = 0; for (let k = 0; k < 16; k++) { const a = k / 16 * TAU, j = at(x + Math.cos(a) * R, z + Math.sin(a) * R); if (W[j] !== NOWATER || H[j] < 0) n++; } return n; };
  const riverIn = (x, z, R) => { let hit = false; around(x, z, R, j => { if (riverId[j] >= 0 || W[j] !== NOWATER) hit = true; }); return hit; };
  const lakeV = new Uint8Array(W.length); for (const L of w.sites.lakes) around(L.x, L.z, L.r * 1.5, (j) => { if (W[j] === L.level) lakeV[j] = 1; });
  const flatten = (x, z, R, blend, target) => {
    around(x, z, R + blend, (j, px, pz, d) => { const k = smooth(R, R + blend, d); H[j] = lerp(target, H[j], k); if (W[j] !== NOWATER) { if (W[j] < H[j] + 0.3) W[j] = NOWATER; else if (W[j] > H[j] + 1.6 && !lakeV[j]) W[j] = H[j] + 1.6; } });
  };
  for (let tries = 0; tries < 6000 && S.cities.length < 6; tries++) {
    const [x, z] = randLand(HALF * 0.78), i = at(x, z), R = r.range(62, 92);
    if (H[i] < 3 || H[i] > 40 || !farFrom(x, z, S.cities, 560) || !farFrom(x, z, S.volcanoes, 360)) continue;
    const [lo, hi] = spread(x, z, R); if (hi - lo > 16 || lo < 1.5) continue;
    if (riverIn(x, z, R + 8)) continue;
    if (tries < 3000 && wetNear(x, z, R + 90) === 0) continue;
    const y = Math.max(2.5, (lo + hi) / 2); flatten(x, z, R + 6, 40, y);
    S.cities.push({ kind: 'city', x, z, r: R, y, name: placeName(r), rot: r() * TAU });
  }
  for (let tries = 0; tries < 6000 && S.forts.length < 6; tries++) {
    const [x, z] = randLand(HALF * 0.78), i = at(x, z), R = r.range(34, 46);
    if (H[i] < 22 || H[i] > 140 || !farFrom(x, z, all(), 380) || !farFrom(x, z, S.volcanoes, 300)) continue;
    const [lo] = spread(x, z, R * 2.2); if (H[i] - lo < 8) continue; // must stand on a hill
    const [l2, h2] = spread(x, z, R); if (h2 - l2 > 28 || riverIn(x, z, R)) continue;
    const y = (l2 + h2) / 2 + 2; flatten(x, z, R + 4, 26, y);
    S.forts.push({ kind: 'fort', x, z, r: R, y, name: placeName(r) + ' Keep', rot: r() * TAU });
  }
  for (let tries = 0; tries < 8000 && S.villages.length < 12; tries++) {
    const [x, z] = randLand(HALF * 0.8), i = at(x, z), R = r.range(26, 36);
    if (H[i] < 2.5 || H[i] > 70 || !farFrom(x, z, all(), 260) || !farFrom(x, z, S.volcanoes, 280)) continue;
    const [lo, hi] = spread(x, z, R); if (hi - lo > 14 || lo < 1.5 || riverIn(x, z, R)) continue;
    const y = (lo + hi) / 2; flatten(x, z, R + 4, 22, y);
    S.villages.push({ kind: 'village', x, z, r: R, y, name: placeName(r), rot: r() * TAU });
  }
  for (let tries = 0; tries < 3000 && S.sky.length < 5; tries++) {
    const [x, z] = randLand(HALF * 0.72);
    if (!farFrom(x, z, S.sky, 480)) continue;
    const g = hAt(x, z); const y = Math.max(g + 70, r.range(150, 235));
    S.sky.push({ kind: 'sky', x, z, r: r.range(30, 50), y, name: placeName(r) + ' in the Clouds', rot: r() * TAU });
  }

  // ---------- 6. nest, territories, shrines ----------
  onProgress('Finding nest spots', .62); await yieldFrame();
  // player's starting nest: mild climate, near water and a village, not in a city
  let nest = null;
  for (let tries = 0; tries < 8000 && !nest; tries++) {
    const [x, z] = randLand(HALF * 0.75), i = at(x, z);
    if (H[i] < 3 || H[i] > 30 || T[i] > 0.3 || T[i] < -0.3) continue;
    if (!farFrom(x, z, all(), 70) || !farFrom(x, z, S.volcanoes, 400)) continue;
    if (tries < 6000 && (wetNear(x, z, 45) === 0 || (S.villages.length && farFrom(x, z, S.villages, 360)))) continue;
    if (wetNear(x, z, 10) || wetNear(x, z, 18)) continue; // dry ground, not in a lake or river
    const [lo, hi] = spread(x, z, 12); if (hi - lo > 4) continue;
    nest = { x, z, y: (lo + hi) / 2 };
  }
  if (!nest) { const [x, z] = [0, 0]; nest = { x, z, y: Math.max(3, hAt(0, 0)) }; }
  flatten(nest.x, nest.z, 7, 8, nest.y); S.nest = nest;

  // highest point: ice shrine
  let best = -1e9, bx = 0, bz = 0;
  for (let iz = 4; iz < N - 4; iz += 2) for (let ix = 4; ix < N - 4; ix += 2) { const i = iz * V + ix; if (H[i] > best && farFrom(X(ix), X(iz), S.volcanoes, 200)) { best = H[i]; bx = X(ix); bz = X(iz); } }
  S.shrines.ice = { power: 'ice', x: bx, z: bz, y: best + 2.5, r: 6 };
  if (S.volcanoes.length) { const v = S.volcanoes[0]; S.shrines.fire = { power: 'fire', x: v.x, z: v.z, y: v.lavaY + 5, r: 7 }; }
  // thunderstorm: over hills, away from cities
  for (let tries = 0; tries < 3000; tries++) {
    const [x, z] = randLand(HALF * 0.6), g = hAt(x, z);
    if (g < 15 || g > 70 || !farFrom(x, z, S.cities, 350) || Math.hypot(x - nest.x, z - nest.z) < 500) continue;
    S.shrines.lightning = { power: 'lightning', x, z, y: g + 75, r: 14, stormR: 160 }; break;
  }
  if (!S.shrines.lightning) S.shrines.lightning = { power: 'lightning', x: 300, z: -300, y: 120, r: 14, stormR: 160 };
  // deep sea whirlpool: ocean about 30 deep
  for (let tries = 0; tries < 6000; tries++) {
    const a = r() * TAU, rr = HALF * r.range(.5, .85), x = Math.cos(a) * rr, z = Math.sin(a) * rr, g = hAt(x, z);
    if (g > -24 || g < -40) continue;
    S.shrines.water = { power: 'water', x, z, y: g + 2, r: 6 }; break;
  }
  if (!S.shrines.water) S.shrines.water = { power: 'water', x: HALF * .7, z: 0, y: hAt(HALF * .7, 0) + 2, r: 6 };

  // territories held by rival dragons
  const T_ = S.territories, tFar = (x, z) => farFrom(x, z, T_, 260) && farFrom(x, z, all(), 120) && Math.hypot(x - nest.x, z - nest.z) > 250;
  const addT = (kind, x, z, y, extra = {}) => T_.push(Object.assign({ id: 't' + T_.length, kind, x, z, y, name: TERRITORY[kind].name }, extra));
  { // peaks: local maxima above 120
    const peaks = [];
    for (let iz = 8; iz < N - 8; iz += 4) for (let ix = 8; ix < N - 8; ix += 4) { const i = iz * V + ix; if (H[i] < 120) continue; let top = true; for (let k = 0; k < 8 && top; k++) if (H[i + (DX[k] + DZ[k] * V) * 4] > H[i]) top = false; if (top) peaks.push([X(ix), X(iz), H[i]]); }
    peaks.sort((a, b) => b[2] - a[2]);
    for (const [x, z, y] of peaks) { if (T_.filter(t => t.kind === 'peak').length >= 3) break; if (Math.hypot(x - S.shrines.ice.x, z - S.shrines.ice.z) < 150 || !tFar(x, z)) continue; flatten(x, z, 8, 10, y - 1); addT('peak', x, z, y - 1); }
  }
  for (let tries = 0; tries < 6000 && T_.filter(t => t.kind === 'grotto').length < 2; tries++) {
    const a = r() * TAU, rr = HALF * r.range(.4, .8), x = Math.cos(a) * rr, z = Math.sin(a) * rr, g = hAt(x, z);
    if (g > -6 || g < -14 || !tFar(x, z)) continue;
    let coast = false; for (let k = 0; k < 8; k++) { const b = k / 8 * TAU; if (hAt(x + Math.cos(b) * 60, z + Math.sin(b) * 60) > 1) coast = true; }
    if (coast) { flatten(x, z, 9, 8, g); addT('grotto', x, z, g); }
  }
  for (let tries = 0; tries < 6000 && T_.filter(t => t.kind === 'mesa').length < 2; tries++) {
    const [x, z] = randLand(HALF * .8), i = at(x, z);
    if (badK[i] < .5 || H[i] < 25 || !tFar(x, z)) continue;
    flatten(x, z, 10, 6, H[i]); addT('mesa', x, z, H[i]);
  }
  for (const v of S.volcanoes) { const a = r() * TAU, x = v.x + Math.cos(a) * (v.crater + 14), z = v.z + Math.sin(a) * (v.crater + 14), y = hAt(x, z); flatten(x, z, 7, 6, y); addT('crater', x, z, y); }
  for (let tries = 0; tries < 6000 && T_.filter(t => t.kind === 'grove').length < 2; tries++) {
    const [x, z] = randLand(HALF * .8), i = at(x, z);
    if (H[i] < 4 || H[i] > 60 || M[i] < .05 || T[i] < -.25 || !tFar(x, z)) continue;
    const [lo, hi] = spread(x, z, 14); if (hi - lo > 6) continue;
    flatten(x, z, 12, 8, H[i]); addT('grove', x, z, H[i] + 26, { tree: { h: 26, ground: H[i] } });
  }
  { const isle = S.sky.length ? null : null; // small cloud isle of its own
    for (let tries = 0; tries < 2000; tries++) { const [x, z] = randLand(HALF * .7); if (!farFrom(x, z, S.sky, 260) || !tFar(x, z)) continue; const y = Math.max(hAt(x, z) + 90, 215); addT('isle', x, z, y, { island: true }); break; } }

  // ---------- 6b. lakes that sit above lower water get a rim of land, with a little waterfall over it ----------
  {
    S.falls = [];
    const lakeOf = i => { const x = i % V * w.cell - w.half, z = Math.floor(i / V) * w.cell - w.half; return S.lakes.find(L => Math.abs(W[i] - L.level) < .02 && Math.hypot(x - L.x, z - L.z) < L.r * 1.7); };
    const edges = new Map();                                  // lake -> list of [upper corner, lower neighbour]
    for (let iz = 2; iz < N - 1; iz++) for (let ix = 2; ix < N - 1; ix++) {
      const i = iz * V + ix; if (W[i] === NOWATER) continue; const L = lakeOf(i); if (!L) continue;
      for (let k = 0; k < 8; k++) {
        const j = i + DX[k] + DZ[k] * V, lowWater = W[j] !== NOWATER && W[j] < W[i] - 3, lowLand = W[j] === NOWATER && H[j] < W[i] - .3;
        if (lowWater || lowLand) { (edges.get(L) || edges.set(L, []).get(L)).push([i, j, lowWater]); break; }
      }
    }
    for (const [L, list] of edges) {
      if (list.some(e => e[2])) {   // a lake perched on a ledge above lower water: take it away (its river still runs from here down to the sea)
        const lx = L.x, lz = L.z;
        around(lx, lz, L.r * 1.8, (j) => { if (Math.abs(W[j] - L.level) < .02) { W[j] = NOWATER; H[j] = Math.max(H[j], L.level + .3); } });
        S.lakes.splice(S.lakes.indexOf(L), 1);
        continue;
      }
      const rim = new Set(list.map(e => e[0]));
      for (const i of [...rim]) for (let k = 0; k < 8; k++) { const j = i + DX[k] + DZ[k] * V; if (W[j] === L.level && H[j] > L.level - 1.2) rim.add(j); } // two cells wide where the bed is shallow
      for (const i of rim) { H[i] = Math.max(H[i], L.level + .6); W[i] = NOWATER; }
      // round off the new bank: the land just outside the rim slopes down to it, no spikes
      const ring = new Set(); for (const i of rim) for (let k = 0; k < 8; k++) { const j = i + DX[k] + DZ[k] * V; if (!rim.has(j) && W[j] === NOWATER) ring.add(j); }
      for (const j of ring) { let s = 0, n = 0; for (let k = 0; k < 8; k++) { s += H[j + DX[k] + DZ[k] * V]; n++; } H[j] = Math.max(H[j], (H[j] + s / n) / 2); }
      // the waterfall: where the drop into lower water is biggest, cut a notch in the rim and let the lake spill over
      let best = null; for (const [i, j, lw] of list) if (lw && (!best || W[j] < best[2])) best = [i, j, W[j]];
      if (best) {
        const [i, j, low] = best, ix = i % V, iz = Math.floor(i / V), jx = j % V, jz = Math.floor(j / V);
        const dx = jx - ix, dz = jz - iz, d = Math.hypot(dx, dz);
        for (let s2 = -1; s2 <= 1; s2++) { const k = (iz + Math.round(dx / d * s2)) * V + ix - Math.round(dz / d * s2); H[k] = L.level - .35; W[k] = L.level; }
        S.falls.push({ x: ix * w.cell - w.half, z: iz * w.cell - w.half, top: L.level, bottom: low, dx: dx / d, dz: dz / d, w: w.cell * 2.6 });
      }
    }
  }

  // ---------- 6c. seal every lake and river: dry ground next to water is never lower than the water ----------
  // (otherwise the water's edge shows as a wall hanging over a dry hollow)
  {
    const bank = new Float32Array(H.length).fill(-1e9);
    for (let iz = 1; iz < N; iz++) for (let ix = 1; ix < N; ix++) {
      const i = iz * V + ix; if (W[i] !== NOWATER) continue;
      let m = -1e9; for (let k = 0; k < 8; k++) { const v = W[i + DX[k] + DZ[k] * V]; if (v !== NOWATER && v > m) m = v; }
      if (m > -1e8 && H[i] < m + .2) { H[i] = m + .2; bank[i] = H[i]; }
    }
    for (let iz = 1; iz < N; iz++) for (let ix = 1; ix < N; ix++) {     // the land behind the new bank slopes down gently, no sudden wall
      const i = iz * V + ix; if (W[i] !== NOWATER || bank[i] > -1e8) continue;
      let m = -1e9; for (let k = 0; k < 8; k++) { const v = bank[i + DX[k] + DZ[k] * V]; if (v > m) m = v; }
      if (m > -1e8 && H[i] < m - 1.2) H[i] = m - 1.2;
    }
  }

  // ---------- 7. biomes and colors ----------
  onProgress('Painting the land', .7); await yieldFrame();
  const { B, C } = w;
  const col = {}; BIOMES.forEach((b, k) => col[k] = hex(b.color));
  const rock = hex('#8c847c'), redRock = hex('#b5603a'), snow = hex('#f4f8ff'), deep = hex('#2f6f86'), lavaC = hex('#ff6a1a'), ash = hex('#3e3534'), mud = hex('#7a6a4a');
  for (let iz = 0; iz < V; iz++) for (let ix = 0; ix < V; ix++) {
    const i = iz * V + ix, h = H[i], x = X(ix), z = X(iz), t = T[i], m = M[i];
    let b;
    const wl = W[i];
    if (wl !== NOWATER && h < wl - 0.3) b = BI.lake;
    else if (h < 0.3) b = BI.ocean;
    else {
      let dv = 1e9; for (const v of S.volcanoes) dv = Math.min(dv, Math.hypot(x - v.x, z - v.z) / v.r);
      const snowLine = 150 + t * 70;
      if (dv < 0.85) b = BI.volcano;
      else if (h < 2.2 && t > -0.35) b = BI.beach;
      else if (h > snowLine) b = BI.glacier;
      else if (h > 92 + t * 20) b = BI.alpine;
      else if (badK[i] > 0.3) b = BI.badlands;
      else if (t > 0.4) b = m < -0.12 ? BI.desert : m < 0.2 ? BI.savanna : BI.jungle;
      else if (t > -0.3) b = (m > 0.36 && h < 14) ? BI.swamp : m < -0.05 ? BI.meadow : BI.forest;
      else b = m < -0.05 ? BI.tundra : BI.taiga;
    }
    B[i] = b;
    // color
    let [cr, cg, cb] = col[b];
    const sl = Math.max(Math.abs(H[Math.min(i + 1, V * V - 1)] - h), Math.abs(H[Math.min(i + V, V * V - 1)] - h)) / CELL;
    if (b !== BI.ocean && b !== BI.lake && b !== BI.glacier && b !== BI.tundra && sl > 0.75) { const rc = b === BI.badlands || b === BI.desert ? redRock : rock, k = smooth(.75, 1.2, sl); cr = lerp(cr, rc[0], k); cg = lerp(cg, rc[1], k); cb = lerp(cb, rc[2], k); }
    if (b === BI.badlands) { const band = (Math.sin(h * 0.9) * .5 + .5) * .25; cr *= 1 - band * .4; cg *= 1 - band; cb *= 1 - band; }
    if (b === BI.alpine && h > 128 + t * 60) { const k = smooth(128 + t * 60, 150 + t * 70, h) * (sl < 1 ? 1 : .4); cr = lerp(cr, snow[0], k); cg = lerp(cg, snow[1], k); cb = lerp(cb, snow[2], k); }
    if (b === BI.ocean || b === BI.lake) { const ref = b === BI.lake ? wl : 0, k = clamp((ref - h) / 22, 0, 1); cr = lerp(cr, deep[0], k); cg = lerp(cg, deep[1], k); cb = lerp(cb, deep[2], k); if (b === BI.lake && ref - h < 2) { cr = lerp(cr, mud[0], .5); cg = lerp(cg, mud[1], .5); cb = lerp(cb, mud[2], .5); } }
    if (b === BI.volcano) { for (const v of S.volcanoes) { const d = Math.hypot(x - v.x, z - v.z); if (d < v.r * .5) { const k = smooth(v.r * .5, v.r * .15, d); cr = lerp(cr, ash[0], k); cg = lerp(cg, ash[1], k); cb = lerp(cb, ash[2], k); } if (d < v.crater * .8) { cr = lavaC[0]; cg = lavaC[1]; cb = lavaC[2]; } } }
    const n = 1 + nz.n2(x * .05, z * .05) * .05 + nz.n2(x * .21, z * .21) * .03;
    C[i * 3] = clamp(cr * n, 0, 255); C[i * 3 + 1] = clamp(cg * n, 0, 255); C[i * 3 + 2] = clamp(cb * n, 0, 255);
  }

  // ---------- 8. farms and roads ----------
  onProgress('Building roads', .78); await yieldFrame();
  const paint = (i, c, k) => { C[i * 3] = lerp(C[i * 3], c[0], k); C[i * 3 + 1] = lerp(C[i * 3 + 1], c[1], k); C[i * 3 + 2] = lerp(C[i * 3 + 2], c[2], k); };
  const crops = [hex('#d9c25a'), hex('#9ccf5a'), hex('#c9a45a'), hex('#7fb04a'), hex('#e3b95e')];
  for (const s of [...S.cities, ...S.villages]) {
    const far = s.r + (s.kind === 'city' ? 120 : 70);
    around(s.x, s.z, far, (j, px, pz, d) => {
      if (d < s.r + 8 || H[j] < 1 || W[j] !== NOWATER) return;
      const b = B[j]; if (b === BI.desert || b === BI.glacier || b === BI.tundra || b === BI.alpine || b === BI.badlands) return;
      const cs = Math.cos(s.rot), sn = Math.sin(s.rot), lx = (px - s.x) * cs - (pz - s.z) * sn, lz = (px - s.x) * sn + (pz - s.z) * cs;
      const fx = Math.floor(lx / 34), fz = Math.floor(lz / 22), hsh = ((fx * 73856093) ^ (fz * 19349663) ^ seed) >>> 0;
      if (hsh % 5 === 0) return;
      const stripe = (Math.floor(lx / 3) & 1) ? .85 : 1, c = crops[hsh % crops.length];
      paint(j, [c[0] * stripe, c[1] * stripe, c[2] * stripe], .85 * (1 - smooth(far - 30, far, d)));
    });
  }
  const dirt = hex('#a88d62'), roads = [];
  const towns = [...S.cities, ...S.villages, ...S.forts];
  const linked = new Set();
  for (const a of towns) {
    const near = towns.filter(b => b !== a).sort((p, q) => Math.hypot(p.x - a.x, p.z - a.z) - Math.hypot(q.x - a.x, q.z - a.z)).slice(0, 2);
    for (const b of near) {
      const key = [a.name, b.name].sort().join('|'); if (linked.has(key)) continue; linked.add(key);
      const L = Math.hypot(b.x - a.x, b.z - a.z); if (L > 900) continue;
      const pts = [], steps = Math.ceil(L / 4);
      const nx = -(b.z - a.z) / L, nzz = (b.x - a.x) / L;
      for (let k = 0; k <= steps; k++) {
        const t = k / steps, wob = Math.sin(t * Math.PI) * nz.fbm(a.x * .01 + t * 3, b.z * .01, 2) * 90;
        pts.push([lerp(a.x, b.x, t) + nx * wob, lerp(a.z, b.z, t) + nzz * wob]);
      }
      roads.push({ a: a.name, b: b.name, pts: pts.filter((_, k) => k % 8 === 0) });
      for (const [x, z] of pts) {
        if (hAt(x, z) < 0.5) continue;
        around(x, z, 5, (j, px, pz, d) => { if (W[j] !== NOWATER && H[j] < W[j]) return; paint(j, dirt, .9 * (1 - smooth(2.5, 5, d))); w.road[j] = 1; });
      }
    }
  }
  S.roads = roads;

  // ---------- 9. props (trees, rocks, fruit) per chunk ----------
  onProgress('Growing forests', .85); await yieldFrame();
  const DENS = { meadow: .05, forest: .5, jungle: .65, swamp: .3, desert: .02, savanna: .05, badlands: .02, taiga: .45, tundra: .03, alpine: .05, beach: .05, volcano: .006 };
  const settle = w.allSettlements().filter(s => s.kind !== 'sky');
  const CN = w.chunkN, CS = w.size / CN, pr = rng(seed * 31 + 5);
  for (let cz = 0; cz < CN; cz++) for (let cx = 0; cx < CN; cx++) {
    const list = []; w.props.push(list);
    const x0 = -HALF + cx * CS, z0 = -HALF + cz * CS;
    for (let k = 0; k < 1100; k++) {
      const x = x0 + pr() * CS, z = z0 + pr() * CS, i = at(x, z), b = BIOMES[B[i]].id, d = DENS[b] || 0;
      if (pr() > d) continue;
      const g = w.heightAt(x, z);
      if (g < 0.6 || w.road[i] || (W[i] !== NOWATER && g < W[i] + 0.3)) continue;
      const sl = Math.abs(w.heightAt(x + 2, z) - g) + Math.abs(w.heightAt(x, z + 2) - g); if (sl > 2.4) continue;
      if (settle.some(s => Math.hypot(x - s.x, z - s.z) < s.r + 12)) continue;
      if (Math.hypot(x - nest.x, z - nest.z) < 10) continue;
      let type;
      const t = T[i];
      if (b === 'desert') type = 'cactus';
      else if (b === 'badlands') type = pr() < .5 ? 'cactus' : 'dead';
      else if (b === 'savanna') type = pr() < .8 ? 'acacia' : 'rock';
      else if (b === 'jungle') type = pr() < .7 ? 'jungle' : 'palm';
      else if (b === 'beach') type = t > .1 ? 'palm' : 'rock';
      else if (b === 'swamp') type = pr() < .7 ? 'willow' : 'broad';
      else if (b === 'taiga' || b === 'tundra') type = pr() < .9 ? 'pine' : 'rock';
      else if (b === 'alpine') type = g < 120 ? (pr() < .6 ? 'pine' : 'rock') : 'rock';
      else if (b === 'volcano') type = 'dead';
      else if (b === 'forest') type = t < -.1 && pr() < .5 ? 'pine' : pr() < .2 ? 'birch' : 'broad';
      else type = pr() < .7 ? 'broad' : pr() < .5 ? 'birch' : 'rock';
      list.push(makeProp(type, x, z, g, pr));
    }
  }
  // giant grove trees for territories
  for (const t of S.territories) if (t.tree) { const p = makeProp('giant', t.x, t.z, t.tree.ground, pr); w.props[w.chunkOf(t.x, t.z)].push(p); }
  for (const list of w.props) for (const p of list) if (p.solid) w.treeGrid.add(p);

  // ---------- 10. treasures to find ----------
  const tr = rng(seed * 77 + 3); w.treasures = [];
  const TK = { beach: 'shell', ocean: 'pearl', alpine: 'gem', glacier: 'gem', badlands: 'gem', forest: 'feather', jungle: 'feather', meadow: 'feather', desert: 'coin', savanna: 'coin', taiga: 'gem', swamp: 'pearl', tundra: 'gem', volcano: 'gem', lake: 'pearl' };
  for (let tries = 0; tries < 4000 && w.treasures.length < 70; tries++) {
    const [x, z] = randLand(HALF * .85), g = w.heightAt(x, z), b = w.biomeAt(x, z);
    if (g < -20) continue;
    w.treasures.push({ id: 'g' + w.treasures.length, kind: TK[b] || 'gem', x, z, y: Math.max(g, b === 'ocean' ? g : g) + .4 });
  }
  // ---------- 11. the great city in the clouds: one giant floating island out over the sea ----------
  // placed last, from its own random numbers, so everything else in an existing world stays where it was
  { const gr = rng(seed * 131 + 17), GR = 125, cands = [];
    const sea = (x, z, R) => { for (let k = 0; k < 24; k++) { const a = k / 24 * TAU; for (const f of [0, .5, 1]) if (w.heightAt(x + Math.cos(a) * R * f, z + Math.sin(a) * R * f) > -2) return false; } return true; };
    for (const lim of [1060, 1160, 1260]) for (let tries = 0; tries < 900 && cands.length < 40; tries++) {   // well inside the storm; further out only if the sea is all out there
      if (tries === 0 && cands.length) break;
      const a = gr() * TAU, rr = Math.sqrt(gr()) * (lim - GR), x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      if (!sea(x, z, lim < 1200 ? GR * .7 : GR + 50) || !farFrom(x, z, S.sky, GR + 260)) continue;
      let near = 1e9; for (let k = 0; k < 16; k++) { const a = k / 16 * TAU; for (let d = GR + 60; d < GR + 560; d += 50) if (w.heightAt(x + Math.cos(a) * d, z + Math.sin(a) * d) > 1) { near = Math.min(near, d); break; } }
      cands.push({ x, z, near });
    }
    cands.sort((a, b) => Math.abs(a.near - (GR + 170)) - Math.abs(b.near - (GR + 170)));   // out at sea, but in sight of the coast
    let c = cands[0];
    for (let tries = 0; !c && tries < 900; tries++) { const a = gr() * TAU, rr = Math.sqrt(gr()) * 900, x = Math.cos(a) * rr, z = Math.sin(a) * rr; if (farFrom(x, z, S.sky, GR + 260)) c = { x, z }; }   // no sea at all: over the land then
    if (c) S.sky.push({ kind: 'sky', great: true, x: c.x, z: c.z, r: GR, y: 205 + gr() * 25, name: placeName(gr) + ' the Great', rot: gr() * TAU });
  }
  onProgress('Ready', 1);
  return w;
}

// Prop shapes. solid = blocks walking; climb = can be climbed; top = standing height
function makeProp(type, x, z, g, r) {
  const p = { type, x, z, y: g, s: 1, solid: true, climb: false, tr: .4, top: g, pr: 0, fruit: false };
  switch (type) {
    case 'broad': p.s = r.range(.8, 1.3); p.th = 3.4 * p.s; p.cr = 2.6 * p.s; p.tr = .4 * p.s; p.climb = true; p.top = g + p.th + p.cr * 1.25; p.pr = p.cr * .7; p.fruit = r() < .45; break;
    case 'birch': p.s = r.range(.8, 1.2); p.th = 4.2 * p.s; p.cr = 1.8 * p.s; p.tr = .28 * p.s; p.climb = true; p.top = g + p.th + p.cr * 1.4; p.pr = p.cr * .6; break;
    case 'pine': p.s = r.range(.7, 1.4); p.th = 1.6 * p.s; p.cr = 1.8 * p.s; p.tr = .32 * p.s; p.climb = true; p.top = g + p.th + p.cr * 3.2; p.pr = .7; p.fruit = r() < .15; break;
    case 'jungle': p.s = r.range(1, 1.6); p.th = 6 * p.s; p.cr = 3.2 * p.s; p.tr = .5 * p.s; p.climb = true; p.top = g + p.th + p.cr * .8; p.pr = p.cr * .8; p.fruit = r() < .5; break;
    case 'palm': p.s = r.range(.8, 1.2); p.th = 6 * p.s; p.cr = 2.6 * p.s; p.tr = .3 * p.s; p.climb = true; p.top = g + p.th + .3; p.pr = 1.2; p.fruit = r() < .5; break;
    case 'acacia': p.s = r.range(.9, 1.3); p.th = 4 * p.s; p.cr = 3.6 * p.s; p.tr = .35 * p.s; p.climb = true; p.top = g + p.th + .8 * p.s; p.pr = p.cr * .85; p.fruit = r() < .2; break;
    case 'willow': p.s = r.range(.9, 1.3); p.th = 3 * p.s; p.cr = 3 * p.s; p.tr = .5 * p.s; p.climb = true; p.top = g + p.th + p.cr * 1.1; p.pr = p.cr * .6; break;
    case 'cactus': p.s = r.range(.7, 1.3); p.th = 2.6 * p.s; p.tr = .35 * p.s; p.top = g + p.th; p.fruit = r() < .5; break;
    case 'dead': p.s = r.range(.7, 1.2); p.th = 3.5 * p.s; p.tr = .3 * p.s; p.top = g + p.th; p.climb = true; p.pr = .5; break;
    case 'rock': p.s = r.range(.6, 2.2); p.tr = 1.1 * p.s; p.th = 1.2 * p.s; p.top = g + p.th; p.pr = p.tr * .8; break;
    case 'giant': p.s = 4; p.th = 18; p.cr = 9; p.tr = 2.2; p.climb = true; p.top = g + 26; p.pr = 7; break;
  }
  p.rot = r() * TAU;
  return p;
}

function hex(h) { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
export { NOWATER };
