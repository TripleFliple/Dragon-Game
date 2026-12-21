// Core helpers shared by every system. No three.js in here, so world generation
// can also run in a worker or be ported (e.g. to C# for Unity) line by line.

export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const angLerp = (a, b, t) => { const d = ((b - a + Math.PI) % TAU + TAU) % TAU - Math.PI; return a + d * t; };
export const angDiff = (a, b) => ((b - a + Math.PI) % TAU + TAU) % TAU - Math.PI;
export const dist2 = (ax, az, bx, bz) => { const dx = ax - bx, dz = az - bz; return dx * dx + dz * dz; };

// Seeded random (mulberry32)
export function rng(seed) {
  let a = seed | 0;
  const f = () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  f.range = (lo, hi) => lo + f() * (hi - lo);
  f.int = (lo, hi) => Math.floor(lo + f() * (hi - lo + 1));
  f.pick = arr => arr[Math.floor(f() * arr.length)];
  return f;
}

// Seeded 2D simplex noise, output roughly -1..1
export function makeNoise(seed) {
  const r = rng(seed), p = new Uint8Array(512), perm = new Uint8Array(256);
  for (let i = 0; i < 256; i++) perm[i] = i;
  for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = perm[i]; perm[i] = perm[j]; perm[j] = t; }
  for (let i = 0; i < 512; i++) p[i] = perm[i & 255];
  const gx = [1, -1, 1, -1, 1, -1, 0, 0], gz = [1, 1, -1, -1, 0, 0, 1, -1];
  const F2 = 0.5 * (Math.sqrt(3) - 1), G2 = (3 - Math.sqrt(3)) / 6;
  function n2(x, y) {
    const s = (x + y) * F2, i = Math.floor(x + s), j = Math.floor(y + s), t = (i + j) * G2;
    const x0 = x - (i - t), y0 = y - (j - t);
    const i1 = x0 > y0 ? 1 : 0, j1 = 1 - i1;
    const x1 = x0 - i1 + G2, y1 = y0 - j1 + G2, x2 = x0 - 1 + 2 * G2, y2 = y0 - 1 + 2 * G2;
    const ii = i & 255, jj = j & 255;
    let n = 0, tt, g;
    tt = 0.5 - x0 * x0 - y0 * y0; if (tt > 0) { g = p[ii + p[jj]] & 7; tt *= tt; n += tt * tt * (gx[g] * x0 + gz[g] * y0); }
    tt = 0.5 - x1 * x1 - y1 * y1; if (tt > 0) { g = p[ii + i1 + p[jj + j1]] & 7; tt *= tt; n += tt * tt * (gx[g] * x1 + gz[g] * y1); }
    tt = 0.5 - x2 * x2 - y2 * y2; if (tt > 0) { g = p[ii + 1 + p[jj + 1]] & 7; tt *= tt; n += tt * tt * (gx[g] * x2 + gz[g] * y2); }
    return 70 * n;
  }
  function fbm(x, y, oct = 4, lac = 2, gain = 0.5) {
    let s = 0, a = 1, f = 1, n = 0;
    for (let i = 0; i < oct; i++) { s += n2(x * f + i * 19.1, y * f - i * 7.7) * a; n += a; a *= gain; f *= lac; }
    return s / n;
  }
  // Ridged noise 0..1, sharp crests: mountain ranges
  function ridged(x, y, oct = 5) {
    let s = 0, a = 0.5, f = 1, w = 1, n = 0;
    for (let i = 0; i < oct; i++) {
      let v = 1 - Math.abs(n2(x * f + i * 3.3, y * f + i * 5.1)); v *= v; v *= w; w = clamp(v * 2, 0, 1);
      s += v * a; n += a; a *= 0.5; f *= 2.05;
    }
    return s / n;
  }
  return { n2, fbm, ridged };
}

// Tiny event bus so systems don't import each other in circles
const handlers = {};
export const bus = {
  on(ev, fn) { (handlers[ev] = handlers[ev] || []).push(fn); },
  emit(ev, ...a) { (handlers[ev] || []).forEach(f => f(...a)); }
};

// Uniform-grid spatial index for anything with x,z. Used for trees, food,
// colliders and humans so lookups don't scan the whole (huge) world.
export class Grid {
  constructor(size, cell) { this.cell = cell; this.half = size / 2; this.n = Math.ceil(size / cell); this.cells = new Map(); }
  key(x, z) { const n = this.n, ix = clamp(Math.floor((x + this.half) / this.cell), 0, n - 1), iz = clamp(Math.floor((z + this.half) / this.cell), 0, n - 1); return iz * n + ix; }
  add(o, x = o.x, z = o.z) { const k = this.key(x, z); let c = this.cells.get(k); if (!c) this.cells.set(k, c = []); c.push(o); o._gk = k; }
  remove(o) { const c = this.cells.get(o._gk); if (!c) return; const i = c.indexOf(o); if (i >= 0) c.splice(i, 1); }
  move(o, x, z) { const k = this.key(x, z); if (k !== o._gk) { this.remove(o); this.add(o, x, z); } }
  // calls fn for objects in cells overlapping the radius (caller does exact test)
  query(x, z, r, fn) {
    const n = this.n, c = this.cell, h = this.half;
    const x0 = clamp(Math.floor((x - r + h) / c), 0, n - 1), x1 = clamp(Math.floor((x + r + h) / c), 0, n - 1);
    const z0 = clamp(Math.floor((z - r + h) / c), 0, n - 1), z1 = clamp(Math.floor((z + r + h) / c), 0, n - 1);
    for (let iz = z0; iz <= z1; iz++) for (let ix = x0; ix <= x1; ix++) { const a = this.cells.get(iz * n + ix); if (a) for (let i = 0; i < a.length; i++) if (fn(a[i]) === false) return; }
  }
}

// Persistent save (localStorage may be missing in some viewers: always guarded)
const SAVE_KEY = 'dragonGame2';
export function loadSave() { try { return JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); } catch (e) { return null; } }
export function writeSave(obj) { try { localStorage.setItem(SAVE_KEY, JSON.stringify(obj)); return true; } catch (e) { return false; } }
export function clearSave() { try { localStorage.removeItem(SAVE_KEY); } catch (e) { } }
export function loadV1Design() { try { const s = JSON.parse(localStorage.getItem('dragonProto1') || '{}'); return s && s.design; } catch (e) { return null; } }

// Procedural names for humans and places
const SYL1 = ['Ash', 'Bram', 'Cor', 'Dun', 'El', 'Fen', 'Glen', 'Hal', 'Iver', 'Kel', 'Lun', 'Mar', 'Nor', 'Oak', 'Pen', 'Rav', 'Sil', 'Thorn', 'Wil', 'Yar', 'Brook', 'Stone', 'High', 'Mist'];
const SYL2 = ['ford', 'haven', 'wick', 'mere', 'dale', 'holm', 'stead', 'gate', 'crest', 'bury', 'moor', 'well', 'reach', 'fall', 'shire', 'watch'];
const FIRST = ['Ada', 'Bo', 'Cora', 'Dex', 'Elin', 'Finn', 'Greta', 'Hugo', 'Ivy', 'Jory', 'Kit', 'Lena', 'Milo', 'Nell', 'Otto', 'Pip', 'Quinn', 'Rosa', 'Sam', 'Tess', 'Uma', 'Vic', 'Wren', 'Zed', 'Mara', 'Teo', 'Lily', 'Arlo', 'June', 'Rory'];
export const placeName = r => r.pick(SYL1) + r.pick(SYL2);
export const personName = r => r.pick(FIRST);
