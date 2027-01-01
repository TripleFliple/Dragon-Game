// Everything rocky and underground: the cave mouths in the hillsides, the shell and decorations inside the secret caves,
// the burrow a dragon digs for itself (one room with a straw bed and a treasure chest), and the rats of the sewer.

import { TAU, clamp, lerp, rng, makeNoise } from './core.js';
import { mergePieces, propModels, variantsOf } from './models.js';
import { PartPool, drawRat, drawPet, LOOKS } from './friends.js';
import { OUT } from './outline.js';
import { add, lam, halo, cluster, crystal, sparkles, pickupGlow, torch, solid, waterTex } from './interior.js';
const THREE = window.THREE;
const C3 = h => new THREE.Color(h);

// ---------- small geometry kit: one growing buffer with colours, shaded smoothly ----------
export class Shell {
  constructor(seed) { this.P = []; this.C = []; this.I = []; this.n = makeNoise(seed); this.r = rng(seed * 31 + 7); }
  n3(x, y, z, f) { return (this.n.n2(x * f + z * f * .61, y * f - z * f * .53) + this.n.n2(z * f + 31.7, x * f * .7 + y * f * .8)) * .5; }
  v(x, y, z, c) { this.P.push(x, y, z); this.C.push(c.r, c.g, c.b); return this.P.length / 3 - 1; }
  grid(nu, nv, f, skip) {   // f(i,j) -> [x,y,z,color]
    const b = this.P.length / 3; for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const p = f(i, j); this.v(p[0], p[1], p[2], p[3]); }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { if (skip && skip(i, j)) continue; const a = b + i * (nv + 1) + j, d = a + nv + 1; this.I.push(a, d, a + 1, a + 1, d, d + 1); }
  }
  geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 3)); g.setIndex(this.I); g.computeVertexNormals(); return g; }
  // a stone icicle: hanging (dir -1) or standing (dir 1)
  spike(x, y, z, h, rad, dir, c0, c1) {
    const lean = this.r.range(-.08, .08) * h, ph = this.r() * TAU, c = new THREE.Color();
    this.grid(8, 5, (i, j) => { const a = i / 8 * TAU, t = j / 5, k = rad * Math.pow(1 - t, 1.25) * (1 + .22 * Math.sin(a * 3 + ph + t * 4)) + .015; c.copy(c0).lerp(c1, t); return [x + Math.cos(a) * k + lean * t, y + dir * h * t, z + Math.sin(a) * k, c]; });
  }
  // a rough stone arch: a thick rope of rock over an opening, its feet running into the ground. m places it in the world
  arch(m, R, H, thick, depth, cols, legs = 1.2, moss = 0) {
    const p = new THREE.Vector3(), c = new THREE.Color(), NU = 40, NV = 14;
    this.grid(NU, NV, (i, j) => {
      const u = i / NU, a = Math.PI * (1.0 - u), b = j / NV * TAU; let x = Math.cos(a) * R, y = Math.sin(a) * H;
      if (u < .06) y = -legs * (1 - u / .06); if (u > .94) y = -legs * ((u - .94) / .06);
      const nx = Math.cos(a), ny = Math.sin(a), wob = this.n3(x * 1.3 + 9, y * 1.3, b * 1.1, .55), lump = 1 + .42 * wob + .16 * Math.sin(u * 40 + Math.sin(b * 2) * 1.4), t = thick * lump * (1 + .25 * Math.cos(a) ** 2);
      const out = Math.cos(b) * t, zz = Math.sin(b) * depth * lump; p.set(x + nx * (out + thick * .55), y + ny * (out + thick * .55), zz).applyMatrix4(m);
      c.copy(cols[0]).lerp(cols[1], clamp(.5 + wob * 1.2, 0, 1)); if (Math.cos(b) < -.3) c.multiplyScalar(.62); c.multiplyScalar(.86 + .2 * this.r());
      if (moss && Math.cos(b) > .25 && ny > .25 && this.n3(x, y, b, .9) > -.35) c.lerp(cols[2], .75 * moss);
      return [p.x, p.y, p.z, c];
    });
  }
}

export const THEMES = [   // rock dark, rock light, floor dark, floor light, moss, glow
  { a: '#5b4c40', b: '#9b8468', f0: '#4f4338', f1: '#83705a', moss: '#5f7a3e', glow: ['#8fe8ff', '#b9a4ff'], worm: '#8fe0ff', air: '#0f0c0a' },
  { a: '#454a5e', b: '#8791ad', f0: '#3d4153', f1: '#6c7590', moss: '#4a7a6a', glow: ['#9dffe0', '#8fe8ff'], worm: '#a8fff0', air: '#090b12' },
  { a: '#5e4353', b: '#ab8193', f0: '#4e3a47', f1: '#856a78', moss: '#6a7a4a', glow: ['#ffb8f0', '#e2c8ff'], worm: '#ffc8f4', air: '#100a0e' },
  { a: '#5f4a30', b: '#c09a62', f0: '#57452e', f1: '#957a50', moss: '#7a8a3e', glow: ['#ffd86a', '#ffb47a'], worm: '#ffe6a0', air: '#110d07' }];
export const BURROW = { a: '#5a3d28', b: '#96704a', f0: '#5e4530', f1: '#93714c', moss: '#6a8a3e', glow: ['#ffd86a', '#ffc27a'], worm: '#ffe6a0', air: '#120c07' };

const E = 3;      // how square the tunnels are: |u|^E + v^E = 1
const inTunnel = (c, x, y, z, m = 1) => { const along = c.ax === 'z' ? z : x, across = c.ax === 'z' ? x - (c.x0 + c.x1) / 2 : z - (c.z0 + c.z1) / 2, lo = c.ax === 'z' ? c.z0 : c.x0, hi = c.ax === 'z' ? c.z1 : c.x1, w = (c.ax === 'z' ? c.x1 - c.x0 : c.z1 - c.z0) / 2; return along > lo - 3 && along < hi + 3 && Math.pow(Math.abs(across / (w * m)), E) + Math.pow(Math.max(0, y) / (c.h * m), E) < 1; };

// the walls, floors and ceilings of a cave or burrow, all as smooth lumpy rock
export function rockShell(def) {
  const S = new Shell(def.seed || 1), T = def.theme, a = C3(T.a), b = C3(T.b), f0 = C3(T.f0), f1 = C3(T.f1), moss = C3(T.moss), c = new THREE.Color(), boxes = def.cells.filter(q => q.t === 'box'), rooms = def.cells.filter(q => q.t === 'circle');
  for (const q of boxes) q.ax = q.ax || (q.z1 - q.z0 >= q.x1 - q.x0 && !q.side ? 'z' : 'x');
  const rock = (x, y, z, low) => { const n = S.n3(x, y, z, .16), k = S.n3(x + 40, y, z, .5), band = .5 + .5 * Math.sin(y * 1.9 + n * 4); c.copy(a).lerp(b, clamp(.42 + n * .75 + k * .25 + band * .16, 0, 1)).multiplyScalar(lerp(.62, 1.06, clamp(y / low, 0, 1)));
    if (y < 2.6 && S.n3(x, y, z, .23) > .12) c.lerp(moss, .5 * clamp(1 - y / 2.6, 0, 1)); return c.clone(); };
  const ground = (x, z, edge) => { const n = S.n3(x, 0, z, .14), k = S.n3(x + 9, 3, z, .7); c.copy(f0).lerp(f1, clamp(.5 + n * .8 + k * .3, 0, 1)); if (S.n3(x - 20, 0, z, .11) > .22) c.lerp(moss, .45); return c.multiplyScalar(lerp(1.05, .6, clamp(edge, 0, 1))).clone(); };
  for (const R of rooms) {
    const doors = boxes.map(q => { const ex = clamp(R.cx, q.x0, q.x1), ez = clamp(R.cz, q.z0, q.z1); return Math.hypot(ex - R.cx, ez - R.cz) < R.r + 1 ? Math.atan2((q.z0 + q.z1) / 2 - R.cz, (q.x0 + q.x1) / 2 - R.cx) : null; }).filter(v => v !== null);
    const NA = 84, NB = 26, pt = (i, j) => {
      const an = i / NA * TAU, e = j / NB, el = e < .08 ? 0 : (e - .08) / .92 * Math.PI / 2; let near = 0; for (const d of doors) { const dd = Math.abs(((an - d + Math.PI) % TAU + TAU) % TAU - Math.PI); near = Math.max(near, clamp(1.6 - dd * 2, 0, 1) * clamp(1.4 - e * 2.4, 0, 1)); }
      const x0 = Math.cos(an) * Math.cos(el), y0 = Math.sin(el), z0 = Math.sin(an) * Math.cos(el), n = S.n3(x0 * R.r + R.cx, y0 * R.h, z0 * R.r + R.cz, .13), m = S.n3(x0 * R.r + R.cx, y0 * R.h, z0 * R.r, .42);
      const k = lerp(1.17 + .13 * n + .05 * m, 1.03, near), y = e < .08 ? -.6 + (e / .08) * .6 : y0 * R.h * (1 + .06 * n + .03 * m);
      return [R.cx + x0 * R.r * k, y, R.cz + z0 * R.r * k];
    };
    S.grid(NA, NB, (i, j) => { const p = pt(i % NA, j); return [...p, rock(p[0], p[1], p[2], R.h * .5)]; }, (i, j) => { const p = pt(i, j), q = pt((i + 1) % NA, j + 1), x = (p[0] + q[0]) / 2, y = (p[1] + q[1]) / 2, z = (p[2] + q[2]) / 2; return boxes.some(o => inTunnel(o, x, y, z, .97)); });
    S.grid(48, 12, (i, j) => { const an = i / 48 * TAU, d = j / 12 * R.r * 1.34, x = R.cx + Math.cos(an) * d, z = R.cz + Math.sin(an) * d; return [x, -.02, z, ground(x, z, (d / R.r - .75) * 2.2)]; });
  }
  for (const q of boxes) {
    const z = q.ax === 'z', lo0 = z ? q.z0 : q.x0, hi0 = z ? q.z1 : q.x1, mid = z ? (q.x0 + q.x1) / 2 : (q.z0 + q.z1) / 2, w = (z ? q.x1 - q.x0 : q.z1 - q.z0) / 2;
    const joins = (t) => rooms.some(R => Math.hypot((z ? mid : t) - R.cx, (z ? t : mid) - R.cz) < R.r), lo = joins(lo0) ? lo0 + .3 : lo0, hi = joins(hi0) ? hi0 - .3 : hi0, NL = Math.max(6, Math.round((hi - lo) / 1.1)), NS = 22;
    const at = (t, u, y) => z ? [mid + u, y, t] : [t, y, mid + u];
    S.grid(NL, NS, (i, j) => { const t = lerp(lo, hi, i / NL), an = Math.PI * j / NS, cs = Math.cos(an), sn = Math.sin(an), k = Math.pow(Math.pow(Math.abs(cs), E) + Math.pow(sn, E), -1 / E); let p = at(t, cs * k * w, sn * k * q.h); const n = S.n3(p[0], p[1], p[2], .3), m = S.n3(p[0], p[1], p[2], .8), end = Math.min(i, NL - i) < 1 ? .3 : 1, g = 1 + (.07 + .1 * n + .05 * m) * end; p = at(t, cs * k * w * g, sn * k * q.h * g - (j === 0 || j === NS ? .4 : 0)); return [...p, rock(p[0], p[1], p[2], q.h * .5)]; });
    S.grid(NL, 6, (i, j) => { const t = lerp(lo - .8, hi + .8, i / NL), u = lerp(-w * 1.25, w * 1.25, j / 6), p = at(t, u, -.01); return [...p, ground(p[0], p[2], (Math.abs(u) / w - .7) * 2)]; });
    // a rough rock rim wherever the tunnel meets a room
    for (const t of [lo0, hi0]) if (joins(t)) { const m = new THREE.Matrix4().makeRotationY(z ? 0 : Math.PI / 2); m.setPosition(...at(t + (t === lo0 ? .7 : -.7), 0, 0)); S.arch(m, w * .99, q.h * .97, .62, 1.25, [a, b, moss], .6, .4); }
  }
  // stone icicles above and below, thicker towards the walls
  if (!def.soft) for (const R of rooms) { const n = Math.round(R.r * 3.4), light = b.clone().lerp(C3('#ffffff'), .28);
    for (let k = 0; k < n; k++) { const an = S.r() * TAU, d = Math.sqrt(S.r()) * R.r * .95, y = Math.sqrt(Math.max(0, 1 - (d / (R.r * 1.17)) ** 2)) * R.h, x = R.cx + Math.cos(an) * d, z = R.cz + Math.sin(an) * d, h = S.r.range(1, 3.4) * (R.h / 14); if (R.kind === 'garden' && d < R.r * .5) continue; if (y - h > 5) S.spike(x, y + .9, z, h + .9, S.r.range(.25, .6), -1, a.clone().lerp(b, .5), light); }
    for (let k = 0; k < R.r; k++) { const an = S.r() * TAU, d = R.r * S.r.range(.99, 1.1), x = R.cx + Math.cos(an) * d, z = R.cz + Math.sin(an) * d; if (boxes.some(o => inTunnel(o, x, 1, z, 1.35))) continue; S.spike(x, -.1, z, S.r.range(.8, 3), S.r.range(.35, .8), 1, a, b); } }
  return S.geo();
}

// ---------- secret caves: which rooms, and what is in them ----------
const KINDS = ['crystals', 'mushrooms', 'pool', 'garden'];
export function caveDef(seed) {
  const r = rng(seed * 7717 + 3), cells = [], rooms = []; let x = 0, z = 0, dir = 0;            // dir 0: +z, 1: +x, -1: -x
  cells.push({ t: 'box', ax: 'z', x0: -4, x1: 4, z0: 0, z1: 12, y: 0, h: 8, mat: 'cave' }); z = 12;
  const n = r.int(3, 5), kinds = KINDS.slice().sort(() => r() - .5), first = r.range(11, 14); let R = first; z += R - .5;
  for (let i = 0; i < n; i++) {
    if (i) { const L = r.range(9, 16); R = r.range(12, 16.5); if (dir === 0) { cells.push({ t: 'box', ax: 'z', x0: x - 4, x1: x + 4, z0: z, z1: z + L, y: 0, h: 8, mat: 'cave' }); z += L + R - .5; } else { const x2 = x + dir * L; cells.push({ t: 'box', ax: 'x', x0: Math.min(x, x2), x1: Math.max(x, x2), z0: z - 4, z1: z + 4, y: 0, h: 8, mat: 'cave' }); x = x2 + dir * (R - .5); } }
    const kind = i === n - 1 ? 'treasure' : kinds[i % 4], c = { t: 'circle', cx: x, cz: z, r: R, y: 0, h: r.range(13, 19), mat: 'cave', dome: true, kind, msg: { crystals: 'A grotto full of glowing crystals', mushrooms: 'Glowing mushrooms! They look tasty', pool: 'A still pool, lit from below', garden: 'A secret garden, where the sun shines in', treasure: 'Something glitters in the dark...' }[kind] };
    cells.push(c); rooms.push(c); const nd = i % 2 === 0 ? (r() < .5 ? 1 : -1) : 0; if (nd === 0) { z += R - .5; dir = 0; } else { x += nd * (R - .5); dir = nd; }
  }
  const theme = THEMES[Math.floor(r() * THEMES.length)];
  return { key: 'cave', seed, name: 'A secret cave', rock: true, theme, bg: theme.air, light: ['#fff0de', theme.a, .5, .2], cells, rooms, spawn: { x: 0, z: 4, yaw: 0 }, exits: [{ x: 0, z: .8, r: 3, portal: 'cave' }] };
}

// daylight pouring in at the way out
function daylight(pl, w, h) {
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 64; const x = cv.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 64); g.addColorStop(0, '#bfe4ff'); g.addColorStop(.55, '#f4fbff'); g.addColorStop(.62, '#b9d69a'); g.addColorStop(1, '#8fb870'); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  add(pl, new THREE.PlaneGeometry(w * 2.6, h * 1.25), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), fog: false }), 0, h * .55, -.05); halo(pl, 0, h * .45, .6, w * 2.6, '#eaf6ff', .32);
  const l = new THREE.PointLight('#e6f3ff', 1.1, 26, 1.4); l.position.set(0, h * .5, 2); pl.scene.add(l);
}
const COIN = new THREE.CylinderGeometry(.13, .13, .04, 10);
// a heap of gold: a glittering mound with coins and gems strewn over it
export function goldHeap(pl, x, y, z, R, H, seed, gems = true) {
  const r = rng(seed), S = new Shell(seed), g0 = C3('#a86c14'), g1 = C3('#f2c244'), c = new THREE.Color(), ph = (seed * 1.7) % TAU;
  const rim = a => R * (1 + .05 * Math.sin(a * 3 + ph) + .03 * Math.sin(a * 5 - ph)), up = (a, d) => H * (1 - Math.pow(clamp(d / rim(a), 0, 1), 1.7));   // the outline, and how high the gold lies
  // (the angle runs backwards so that the faces point outwards: the other way round the mound is see-through)
  S.grid(40, 11, (i, j) => { const a = -(i % 40) / 40 * TAU, t = j / 11, d = rim(a) * (1 - t); return [x + Math.cos(a) * d, y + up(a, d) + (j ? .09 * H * S.n3(Math.cos(a) * d, 0, Math.sin(a) * d, 2.2) : 0), z + Math.sin(a) * d, c.copy(g0).lerp(g1, r())]; });
  const m = new THREE.Mesh(S.geo(), new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 40, specular: '#7a5c22', flatShading: true })); pl.scene.add(m);
  // coins lying all over the slope, and some that rolled off onto the floor
  const n = Math.round(150 * R), im = new THREE.InstancedMesh(COIN, new THREE.MeshPhongMaterial({ color: '#ffcf4a', shininess: 90, specular: '#fff3c0' }), n), o = new THREE.Object3D(), tip = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), nv = new THREE.Vector3(); im.frustumCulled = false;
  for (let k = 0; k < n; k++) { const a = r() * TAU, d = k % 4 ? Math.sqrt(r()) * rim(a) : rim(a) * r.range(.95, 1.45), s = Math.max(0, up(a, d) - up(a, d + .1)) / .1; nv.set(Math.cos(a) * s, 1, Math.sin(a) * s).normalize();
    o.position.set(x + Math.cos(a) * d, y + up(a, d) + .05, z + Math.sin(a) * d); const w = s ? .45 : .12; o.rotation.set(r.range(-w, w), r() * TAU, r.range(-w, w)); o.quaternion.premultiply(tip.setFromUnitVectors(Y, nv)); o.updateMatrix(); im.setMatrixAt(k, o.matrix); } pl.scene.add(im);
  const extra = [im, m]; if (gems) for (let k = 0; k < 7; k++) { const a = r() * TAU, d = r() * R, t = 1 - d / R, q = add(pl, new THREE.OctahedronGeometry(.16 + r() * .12, 0), new THREE.MeshPhongMaterial({ color: ['#ff4d6a', '#5ad6ff', '#7dff9a', '#c78bff'][k % 4], emissive: ['#7a1020', '#0f4a66', '#12602a', '#40207a'][k % 4], shininess: 120, specular: '#ffffff', flatShading: true }), x + Math.cos(a) * d, y + H * (1 - Math.pow(1 - t, 1.7)) + .12, z + Math.sin(a) * d); extra.push(q); }
  return extra;
}
// a proper treasure chest: planks, gold bands, a rounded lid that opens
export function chest(pl, x, y, z, k, ry = 0) {
  const g = new THREE.Group(), box = p => new THREE.Mesh(mergePieces(p), new THREE.MeshLambertMaterial({ vertexColors: true })), B = new THREE.BoxGeometry(1, 1, 1), P = [], W1 = '#8a5630', W2 = '#754624', G = '#e3b23c';
  for (let i = 0; i < 4; i++) P.push({ g: B, c: i % 2 ? W1 : W2, p: [0, .13 + i * .2, 0], s: [1.5, .19, .95] }); P.push({ g: B, c: '#3a2212', p: [0, .72, 0], s: [1.36, .2, .82] });
  for (const o of [-.62, 0, .62]) P.push({ g: B, c: G, p: [o, .42, 0], s: [.12, .86, 1.0] }); for (const o of [.06, .8]) P.push({ g: B, c: G, p: [0, o, 0], s: [1.56, .09, 1.01] }); P.push({ g: B, c: '#f4d06a', p: [0, .66, .52], s: [.24, .28, .08] }, { g: B, c: '#4a3010', p: [0, .64, .565], s: [.06, .11, .02] });
  g.add(box(P)); const L = [], cy = new THREE.CylinderGeometry(.5, .5, 1.5, 14, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2 + Math.PI / 2); L.push({ g: cy, c: W1, p: [0, 0, .48], s: [1, .82, .96] });
  for (const o of [-.62, 0, .62]) L.push({ g: new THREE.CylinderGeometry(.53, .53, .12, 14, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), c: G, p: [o, 0, .48], s: [1, .84, .97] }); L.push({ g: B, c: G, p: [0, .02, .48], s: [1.56, .08, 1.02] });
  const lid = box(L); lid.material.side = THREE.DoubleSide; lid.position.set(0, .86, -.48); g.add(lid); const glow = new THREE.Mesh(new THREE.PlaneGeometry(1.3, .76), new THREE.MeshBasicMaterial({ color: '#ffdf70' })); glow.rotation.x = -Math.PI / 2; glow.position.y = .83; g.add(glow);
  g.position.set(x, y, z); g.rotation.y = ry; g.scale.setScalar(k); pl.scene.add(g); return { g, lid, open: 0 };
}
function tufts(pl, list, colors, r) {      // grass blades and ferns, one mesh
  const S = new Shell(5), c0 = C3(colors[0]), c1 = C3(colors[1]);
  for (const [x, z, h] of list) for (let k = 0; k < 6; k++) { const a = r() * TAU, l = h * r.range(.6, 1.1), w = .07 * h + .02, b = l * r.range(.25, .6), dx = Math.cos(a), dz = Math.sin(a), px = -dz * w, pz = dx * w; const i = S.v(x + px, 0, z + pz, c0), j = S.v(x - px, 0, z - pz, c0), m = S.v(x + dx * b * .5 + px * .7, l * .7, z + dz * b * .5 + pz * .7, c1), n = S.v(x + dx * b * .5 - px * .7, l * .7, z + dz * b * .5 - pz * .7, c1), t = S.v(x + dx * b, l, z + dz * b, c1); S.I.push(i, j, m, j, n, m, m, n, t); }
  pl.scene.add(new THREE.Mesh(S.geo(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));
}
function worms(pl, R, color, n, r) {        // glow-worms: tiny steady lights on the ceiling
  const p = []; for (let k = 0; k < n; k++) { const a = r() * TAU, d = Math.sqrt(r()) * R.r * .98, y = Math.sqrt(1 - (d / (R.r * 1.17)) ** 2) * R.h * .96; p.push(R.cx + Math.cos(a) * d, y - r() * .8, R.cz + Math.sin(a) * d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); pl.scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color, size: .2, transparent: true, opacity: .95, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })));
}
function disc(size, stops) { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64); stops.forEach(([t, s]) => g.addColorStop(t, s)); x.fillStyle = g; x.fillRect(0, 0, 128, 128); const m = new THREE.Mesh(new THREE.CircleGeometry(size, 48), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false })); m.rotation.x = -Math.PI / 2; return m; }

export function caveDecor(pl) {
  const d = pl.def, r = rng(d.seed * 13 + 1), s = pl.scene, T = d.theme, boxes = d.cells.filter(c => c.t === 'box'); daylight(pl, 4, 8);
  torch(pl, 3.5, 2.6, 8.5, '#ffb347'); const clear = (x, z) => !boxes.some(o => inTunnel(o, x, .5, z, 1.15));
  const spot = (c, a, b) => { for (let k = 0; k < 12; k++) { const an = r() * TAU, dd = r.range(a, b), x = c.cx + Math.cos(an) * dd, z = c.cz + Math.sin(an) * dd; if (clear(x, z)) return [x, z]; } return [c.cx + a, c.cz + a]; };
  // little glowing sprigs along the tunnels so the way on is always easy to see
  for (const q of boxes) { const L = q.ax === 'z' ? q.z1 - q.z0 : q.x1 - q.x0; for (let t = 3; t < L - 1; t += 4.5) { const side = r() < .5 ? 1 : -1, u = side * 3.7, x = q.ax === 'z' ? (q.x0 + q.x1) / 2 + u : q.x0 + t, z = q.ax === 'z' ? q.z0 + t : (q.z0 + q.z1) / 2 + u; if (q === boxes[0] && t < 6) continue; cluster(pl, x, 0, z, r.range(.5, .9), T.glow, r, 3); } }
  for (const c of d.rooms) {
    const X = c.cx, Z = c.cz, L = (col, i, y) => { const l = new THREE.PointLight(col, i * .5, c.r * 3.2, 1.3); l.position.set(X, y, Z); s.add(l); return l; };
    if (c.kind !== 'garden') worms(pl, c, T.worm, 90, r);
    if (c.kind === 'crystals') {
      for (let k = 0; k < 11; k++) { const [x, z] = spot(c, c.r * .62, c.r * .98); cluster(pl, x, 0, z, r.range(1.2, 3), T.glow, r, r.int(4, 7)); }
      cluster(pl, X, 0, Z, 3.4, [T.glow[1], T.glow[0]], r, 8); pl.solids.push({ x0: X - 1.4, x1: X + 1.4, z0: Z - 1.4, z1: Z + 1.4, top: 6, round: 1.5 });
      for (let k = 0; k < 14; k++) { const a = r() * TAU, dd = r() * c.r * .8; crystal(pl, X + Math.cos(a) * dd, Math.sqrt(1 - (dd / (c.r * 1.17)) ** 2) * c.h + .3, Z + Math.sin(a) * dd, r.range(1, 2.3), T.glow[k % 2], Math.PI + r.range(-.3, .3), r.range(-.3, .3), r() * 3); }
      L(T.glow[0], 1.7, c.h * .45); sparkles(pl, X, 0, Z, c.r * .9, c.h * .9, 170, [...T.glow, '#ffffff']);
    } else if (c.kind === 'mushrooms') {
      const caps = ['#5ad6ff', '#c08bff', '#7dffb0', '#ff9ad2'], stem = lam('#efe7d6'), tl = [];
      for (let k = 0; k < 34; k++) { const big = k < 7, [x, z] = spot(c, big ? c.r * .6 : 2, c.r * .97), h = big ? r.range(2.2, 4.6) : r.range(.35, 1.3), col = caps[k % 4], cr = big ? h * .42 : .32 * h + .16;
        add(pl, new THREE.CylinderGeometry(cr * .2, cr * .32, h, 9), stem, x, h / 2, z);
        const cap = add(pl, new THREE.SphereGeometry(cr, 18, 9, 0, TAU, 0, Math.PI / 2), new THREE.MeshLambertMaterial({ color: col, emissive: col, emissiveIntensity: .45 }), x, h - cr * .1, z); cap.scale.y = .72; const under = add(pl, new THREE.CircleGeometry(cr * .97, 18), new THREE.MeshBasicMaterial({ color: C3(col).lerp(C3('#ffffff'), .6) }), x, h - cr * .1, z); under.rotation.x = Math.PI / 2;
        for (let q = 0; q < (big ? 7 : 3); q++) { const a = q * 2.4, e = .35 + .16 * (q % 4), dot = add(pl, new THREE.SphereGeometry(cr * .11, 7, 5), new THREE.MeshBasicMaterial({ color: '#ffffff' }), x + Math.cos(a) * Math.sin(e * 1.4) * cr, h - cr * .1 + Math.cos(e * 1.4) * cr * .72, z + Math.sin(a) * Math.sin(e * 1.4) * cr); dot.scale.y = .5; }
        if (big || k % 4 === 0) halo(pl, x, h, z, 2 + h, col, .3); if (big) pl.solids.push({ x0: x - .5, x1: x + .5, z0: z - .5, z1: z + .5, top: h, round: cr * .35 }); else if (pl.food.length < 8) pl.food.push({ x, z, y: h, mesh: cap, kind: 'mushroom', r: 1.2 + h * .5, also: under }); else tl.push([x + .6, z, .5]); }
      tufts(pl, tl.concat(Array.from({ length: 26 }, () => [...spot(c, 2, c.r), r.range(.4, .9)])), ['#1e5a4a', '#6fe0b0'], r); L('#9fd8ff', 1.5, 4); sparkles(pl, X, 0, Z, c.r * .8, c.h * .6, 130, ['#9dffe0', '#bff4ff', '#ffc8ee']);
    } else if (c.kind === 'pool') {
      const pr = c.r * .56, bed = disc(pr * 1.04, [[0, '#7ff6ff'], [.35, '#35c4e6'], [.8, '#12698f'], [.97, '#0b3f58'], [1, 'rgba(11,63,88,0)']]); bed.position.set(X, .03, Z); s.add(bed);
      const tex = waterTex().clone(); tex.needsUpdate = true; tex.repeat.set(3, 3); const top = add(pl, new THREE.CircleGeometry(pr, 48), new THREE.MeshBasicMaterial({ map: tex, color: '#bff4ff', transparent: true, opacity: .28, blending: THREE.AdditiveBlending, depthWrite: false }), X, .07, Z); top.rotation.x = -Math.PI / 2;
      const rings = [0, 1, 2].map(k => { const m = add(pl, new THREE.RingGeometry(.94, 1, 40), new THREE.MeshBasicMaterial({ color: '#e8fdff', transparent: true, depthWrite: false, side: THREE.DoubleSide }), X + r.range(-2, 2), .09, Z + r.range(-2, 2)); m.rotation.x = -Math.PI / 2; return m; });
      const l = L('#5ae0ff', 1.9, 1.4); pl.anim.push(t => { tex.offset.set(t * .02, t * .031); l.intensity = .95 + .15 * Math.sin(t * .9); rings.forEach((m, k) => { const q = (t * .33 + k / 3) % 1; m.scale.setScalar(.2 + q * 2.6); m.material.opacity = .6 * (1 - q); }); });
      const stones = new Shell(d.seed + 5), ra = C3(T.a), rb = C3(T.b); for (let k = 0; k < 30; k++) { const a = k / 30 * TAU + r.range(-.08, .08), dd = pr * r.range(.99, 1.08), q = r.range(.3, .85), px = X + Math.cos(a) * dd, pz = Z + Math.sin(a) * dd, o = k * 7.3, cc = ra.clone().lerp(rb, r()); stones.grid(8, 6, (i, j) => { const u = i / 8 * TAU, v = j / 6 * Math.PI, k2 = q * (1 + .22 * stones.n3(Math.cos(u) * Math.sin(v) + o, Math.cos(v), Math.sin(u) * Math.sin(v), 1.1)); return [px + Math.cos(u) * Math.sin(v) * k2, .05 + Math.cos(v) * k2 * .62, pz + Math.sin(u) * Math.sin(v) * k2, cc]; }); } s.add(new THREE.Mesh(stones.geo(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));
      for (let k = 0; k < 9; k++) { const a = r() * TAU, dd = r() * pr * .8, q = r.range(.35, .7), pad = add(pl, new THREE.CircleGeometry(q, 18, .3, TAU - .6), new THREE.MeshLambertMaterial({ color: '#3f9a5a', emissive: '#0f3a22', side: THREE.DoubleSide }), X + Math.cos(a) * dd, .11, Z + Math.sin(a) * dd); pad.rotation.set(-Math.PI / 2, 0, r() * 6); if (k % 3 === 0) { for (let p = 0; p < 7; p++) { const f = add(pl, new THREE.SphereGeometry(.13, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffd0ec' }), pad.position.x + Math.cos(p * .9) * .14, .22, pad.position.z + Math.sin(p * .9) * .14); f.scale.set(.6, 1.1, .6); } halo(pl, pad.position.x, .4, pad.position.z, 1.4, '#ffb8e6', .35); } }
      tufts(pl, Array.from({ length: 26 }, () => [...spot(c, pr * 1.08, c.r * .95), r.range(.5, 1.2)]), ['#1e5a4a', '#7fe6c0'], r); sparkles(pl, X, .3, Z, pr, 6, 110, ['#bff4ff', '#ffffff']);
    } else if (c.kind === 'garden') {
      const top = c.h, hole = add(pl, new THREE.CircleGeometry(c.r * .3, 30), new THREE.MeshBasicMaterial({ color: '#f4fbff', fog: false }), X, top * .955, Z); hole.rotation.x = Math.PI / 2; halo(pl, X, top * .9, Z, c.r * 1.5, '#fff6d8', .5);
      const ray = add(pl, new THREE.CylinderGeometry(c.r * .28, c.r * .52, top * .95, 28, 1, true), new THREE.MeshBasicMaterial({ color: '#fff3c8', transparent: true, opacity: .06, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }), X, top * .475, Z); pl.anim.push(t => { ray.material.opacity = .055 + .015 * Math.sin(t * .7); });
      const lawn = disc(c.r * .72, [[0, '#8fcf5a'], [.6, '#5fa53f'], [.85, 'rgba(82,130,58,.7)'], [1, 'rgba(82,130,58,0)']]); lawn.position.set(X, .02, Z); lawn.material.map.encoding = THREE.LinearEncoding; s.add(lawn); L('#fff2cc', 1.9, top * .6);
      tufts(pl, Array.from({ length: 130 }, () => { const a = r() * TAU, q = Math.sqrt(r()) * c.r * .7; return [X + Math.cos(a) * q, Z + Math.sin(a) * q, r.range(.35, .85)]; }), ['#3f7a2e', '#a6e06a'], r);
      const fl = []; for (let k = 0; k < 46; k++) { const a = r() * TAU, q = Math.sqrt(r()) * c.r * .66, x = X + Math.cos(a) * q, z = Z + Math.sin(a) * q, h = r.range(.35, .8), col = ['#ff6f9f', '#ffd23f', '#ffffff', '#b58bff', '#ff8a4a'][k % 5]; fl.push({ g: new THREE.CylinderGeometry(.02, .025, h, 4), c: '#4a8a3a', p: [x, h / 2, z] }, { g: new THREE.SphereGeometry(.07, 7, 5), c: '#ffe27a', p: [x, h + .02, z] }); for (let p = 0; p < 5; p++) fl.push({ g: new THREE.SphereGeometry(.085, 6, 4), c: col, p: [x + Math.cos(p * 1.257) * .11, h, z + Math.sin(p * 1.257) * .11], s: [1, .5, 1] }); }
      s.add(new THREE.Mesh(mergePieces(fl), new THREE.MeshLambertMaterial({ vertexColors: true })));
      const tm = propModels.birch || propModels.broad; if (tm) { const v = variantsOf(tm)[0], k = Math.min(1, (top * .62) / (v.size.y || 8)); for (const p of v.parts) { const m = new THREE.Mesh(p.geo, p.mat); m.position.set(X + 1, -.05, Z - 1); m.scale.setScalar(k); s.add(m); } pl.solids.push({ x0: X + .4, x1: X + 1.6, z0: Z - 1.6, z1: Z - .4, top: 6, round: .7 }); }
      const wing = new THREE.CircleGeometry(.16, 8); wing.scale(1, 1.3, 1); wing.translate(.15, 0, 0); wing.rotateX(-Math.PI / 2);
      for (let k = 0; k < 9; k++) { const mt = new THREE.MeshBasicMaterial({ color: ['#ffb03a', '#6fd3ff', '#ff8ac0'][k % 3], side: THREE.DoubleSide }), g = new THREE.Group(), a = new THREE.Mesh(wing, mt), b = new THREE.Mesh(wing, mt); b.rotation.z = Math.PI; g.add(a, b); s.add(g); const o = r() * 20, q = r.range(2, c.r * .6); pl.anim.push(t => { const u = t * .35 + o; g.position.set(X + Math.cos(u) * q, 1.4 + Math.sin(u * 2.3) * .7, Z + Math.sin(u * 1.3) * q); g.rotation.y = -u; const f = Math.sin(t * 13 + o) * .9; a.rotation.z = f; b.rotation.z = Math.PI - f; }); }
      sparkles(pl, X, 0, Z, c.r * .45, top * .9, 90, ['#fff6d8', '#ffffff']);
    } else {
      goldHeap(pl, X, 0, Z, 3.4, 1.5, d.seed); const way = boxes[boxes.length - 1], ch = chest(pl, X, 1.15, Z, 1.7, Math.atan2((way.x0 + way.x1) / 2 - X, (way.z0 + way.z1) / 2 - Z));   // its front faces the tunnel you come in by
      ch.lid.rotation.x = -1.15; pl.solids.push({ x0: X - 2, x1: X + 2, z0: Z - 2, z1: Z + 2, top: 1.2, round: 2 });
      pickupGlow(pl, X, 3.4, Z, '#ffd86a'); pl.pickups.push({ x: X, z: Z, r: 4, y: 2.8, give: r.pick([['Golden crown', 'coin'], ['Big gem', 'gem'], ['Old silver cup', 'coin'], ['Glowing pearl', 'pearl'], ['Ruby necklace', 'gem'], ['Star sapphire', 'gem']]) });
      L('#ffcc70', 1.7, 4.5); for (const a of [.8, 2.4, 3.9, 5.5]) { const x = X + Math.cos(a) * c.r * .93, z = Z + Math.sin(a) * c.r * .93; if (clear(x, z)) torch(pl, x, 2.6, z, '#ffb347', false); }
      for (let k = 0; k < 7; k++) { const [x, z] = spot(c, c.r * .72, c.r); cluster(pl, x, 0, z, r.range(.8, 1.7), T.glow, r, 4); } sparkles(pl, X, .5, Z, 5, 7, 90, ['#ffe27a', '#ffffff']);
    }
  }
}

// ---------- the burrow ----------
export const burrowDef = () => ({ key: 'burrow', seed: 77, name: 'Your burrow', rock: true, soft: true, theme: BURROW, bg: BURROW.air, light: ['#ffeccc', '#6a4c32', .42, .14],
  cells: [{ t: 'box', ax: 'z', x0: -3.6, x1: 3.6, z0: 0, z1: 10, y: 0, h: 7.4, mat: 'cave' }, { t: 'circle', cx: 0, cz: 20.5, r: 11, y: 0, h: 11, mat: 'cave', dome: true }], rooms: [],
  spawn: { x: 0, z: 4, yaw: 0 }, exits: [{ x: 0, z: .8, r: 2.6, portal: 'burrow' }] });
export function burrowDecor(pl) {
  const X = 0, Z = 20.5, r = rng(8), s = pl.scene; daylight(pl, 3.6, 7.4);
  // roots curling out of the ceiling and down the walls
  const S = new Shell(12), k0 = C3('#6b4a2e'), k1 = C3('#a07a4e');
  for (let k = 0; k < 15; k++) { const a = k / 15 * TAU + r.range(-.15, .15); if (Math.abs(a - Math.PI * 1.5) < .42) continue; const pts = [], e0 = r.range(1.2, 1.5); for (let q = 0; q <= 12; q++) { const t = q / 12, el = lerp(e0, .02, t), aa = a + Math.sin(t * 5 + k) * .13, R = 11 * 1.1; pts.push([X + Math.cos(aa) * Math.cos(el) * R, Math.sin(el) * 11 * .985, Z + Math.sin(aa) * Math.cos(el) * R]); }
    S.grid(12, 6, (i, j) => { const p = pts[i], b = j / 6 * TAU, w = lerp(.42, .1, i / 12) * (1 + .2 * Math.sin(i * 2 + k)); return [p[0] + Math.cos(b) * w, p[1] + Math.sin(b) * w * .8, p[2] + Math.sin(b + 1) * w, k0.clone().lerp(k1, r())]; }); }
  s.add(new THREE.Mesh(S.geo(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));
  // a big round straw bed at the back
  const bed = new Shell(3), st0 = C3('#b98a3e'), st1 = C3('#f0d27e'), bx = -4.4, bz = Z + 3.4, cc = new THREE.Color();
  bed.grid(36, 12, (i, j) => { const a = i / 36 * TAU, b = j / 12 * TAU, R = 3.3 + Math.cos(b) * .75, y = .32 + Math.sin(b) * .55 * (1 + .15 * Math.sin((i % 36) * 2.1)); return [bx + Math.cos(a) * R, y, bz + Math.sin(a) * R, cc.copy(st0).lerp(st1, r())]; });
  bed.grid(24, 5, (i, j) => { const a = i / 24 * TAU, R = 3.1 * j / 5; return [bx + Math.cos(a) * R, .22 + .05 * Math.sin(i * 3 + j), bz + Math.sin(a) * R, cc.copy(st0).lerp(st1, .3 + r() * .7)]; });
  s.add(new THREE.Mesh(bed.geo(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, flatShading: true }))); const straws = []; for (let k = 0; k < 90; k++) { const a = r() * TAU, d = r.range(1.4, 4.4); straws.push({ g: new THREE.BoxGeometry(.05, .04, r.range(.6, 1.3)), c: r() < .5 ? '#e6c36a' : '#c99a48', p: [bx + Math.cos(a) * d, d > 2.6 && d < 4 ? .85 - Math.abs(d - 3.3) * .4 : .3, bz + Math.sin(a) * d], r: [r.range(-.3, .3), r() * 6, r.range(-.3, .3)] }); } s.add(new THREE.Mesh(mergePieces(straws), new THREE.MeshLambertMaterial({ vertexColors: true })));
  pl.bed = { x: bx, z: bz, r: 4.6 };
  // the treasure chest on a flat stone, with your own hoard growing around it
  const cx = 5, cz = Z + 2.6; add(pl, new THREE.CylinderGeometry(2.3, 2.6, .3, 9), lam('#8d8274'), cx, .15, cz); pl.chest = Object.assign(chest(pl, cx, .3, cz, 1.7, -.75), { x: cx, z: cz, r: 3.4 }); pl.solids.push({ x0: cx - 1.5, x1: cx + 1.5, z0: cz - 1.5, z1: cz + 1.5, top: 2, round: 1.5 }); const gl = pickupGlow(pl, cx, 2.3, cz, '#ffd86a'); gl.scale.setScalar(4);
  // lanterns, glowing mushrooms, moss and a woven rug
  for (const [x, z, h] of [[-3.2, Z - 5.5, 6.4], [3.8, Z - 5, 6], [0, Z + 1, 7.2]]) { add(pl, new THREE.CylinderGeometry(.03, .03, 11 - h, 5), lam('#5a4028'), x, h + (11 - h) / 2 + .3, z); add(pl, new THREE.SphereGeometry(.36, 12, 9), new THREE.MeshBasicMaterial({ color: '#ffe2a0' }), x, h, z); add(pl, new THREE.TorusGeometry(.38, .05, 6, 16), lam('#6b4a2e'), x, h, z).rotation.x = Math.PI / 2; add(pl, new THREE.ConeGeometry(.34, .28, 10), lam('#6b4a2e'), x, h + .42, z); halo(pl, x, h, z, 3.4, '#ffc470', .5); }
  const l = new THREE.PointLight('#ffd9a8', .72, 34, 1.3); l.position.set(0, 6.6, Z + 1); s.add(l); const l2 = new THREE.PointLight('#ffc890', .32, 20, 1.5); l2.position.set(0, 4.5, Z - 6); s.add(l2); pl.anim.push(t => { l.intensity = .7 + .05 * Math.sin(t * 2.3) + .05 * Math.sin(t * 7.1); });
  for (let k = 0; k < 16; k++) { const a = r() * TAU, d = r.range(9, 10.7), x = X + Math.cos(a) * d, z = Z + Math.sin(a) * d; if (Math.abs(x) < 4.5 && z < Z) continue; const h = r.range(.4, 1.1), col = ['#ffd27a', '#ff9e7a', '#9fe6a0'][k % 3]; add(pl, new THREE.CylinderGeometry(.07, .11, h, 7), lam('#efe2c8'), x, h / 2, z); const c = add(pl, new THREE.SphereGeometry(.18 + h * .22, 12, 7, 0, TAU, 0, Math.PI / 2), new THREE.MeshLambertMaterial({ color: col, emissive: col, emissiveIntensity: .4 }), x, h - .04, z); c.scale.y = .7; }
  for (let k = 0; k < 4; k++) { const q = add(pl, new THREE.RingGeometry(k * .62, k * .62 + .64, 32), lam(['#c8553d', '#f0c05a', '#3f8a8c', '#f4e6c8'][k]), 0, .02 + k * .002, Z - 2); q.rotation.x = -Math.PI / 2; }
  tufts(pl, Array.from({ length: 34 }, () => { const a = r() * TAU, d = r.range(9.2, 11); return [X + Math.cos(a) * d, Z + Math.sin(a) * d, r.range(.3, .7)]; }).filter(p => !(Math.abs(p[0]) < 4 && p[1] < Z)), ['#4a6a2e', '#9ac05a'], r); sparkles(pl, X, 0, Z, 9, 8, 60, ['#ffe6a0', '#ffffff']);
  // your friends come along and curl up by the bed
  const pool = new PartPool(s, 8), seats = [[-.4, Z + 5.4, 2.7], [1.5, Z + 6.6, 3], [-1, Z + 8, 2.4]];
  pl.anim.push(t => { if (!pool.ready || !pl.game) return; pool.begin(); (pl.game.pets ? pl.game.pets.mine : []).forEach((p, i) => { const L = LOOKS[p.kind][p.look], q = seats[i % 3]; drawPet(pool, { kind: p.kind, main: L[0], acc: L[1], ears: L[2], collar: p.collar, x: q[0], y: 0, z: q[1], yaw: q[2] + .4, T: t, seed: p.seed, sit: 1, wag: .5, lookY: Math.sin(t * .6 + i * 2) * .5 }); }); pool.end(); });
}
// the hoard beside the chest grows with what you have saved
export function burrowHoard(pl, items) {
  if (pl.hoardN === items.length) return; pl.hoardN = items.length; for (const m of pl.hoard || []) { pl.scene.remove(m); m.geometry.dispose(); m.material.dispose(); } pl.hoard = []; const n = items.length; if (!n) return;
  pl.hoard = goldHeap(pl, 7.4, 0, 18.2, Math.min(3, .9 + n * .16), Math.min(2, .35 + n * .12), 21, false); const col = { gem: '#9b6bff', shell: '#ffd6e7', pearl: '#f4f4ff', feather: '#6fd3ff', coin: '#ffd23f' }, H = Math.min(2, .35 + n * .12), R = Math.min(3, .9 + n * .16);
  items.slice(-24).forEach((it, i) => { const a = i * 2.4, d = R * Math.sqrt((i + .5) / 24) * .9, t = 1 - d / R, m = add(pl, it.kind === 'pearl' ? new THREE.SphereGeometry(.22, 14, 10) : it.kind === 'coin' ? new THREE.CylinderGeometry(.26, .26, .07, 16) : new THREE.OctahedronGeometry(.27, 0), new THREE.MeshPhongMaterial({ color: col[it.kind] || '#ffd23f', emissive: col[it.kind] || '#ffd23f', emissiveIntensity: .22, shininess: 110, specular: '#ffffff', flatShading: it.kind !== 'pearl' }), 7.4 + Math.cos(a) * d, H * (1 - Math.pow(1 - t, 1.7)) + .2, 18.2 + Math.sin(a) * d); m.rotation.set(i, i * 2, .4); pl.hoard.push(m); });
}

// ---------- outside: a cave mouth in a hillside, and the burrow's mound ----------
let mouthTex = {};
function depthTexture(tint) {      // a painted view down the tunnel: rings of rock fading into the dark, a glow far inside
  if (mouthTex[tint]) return mouthTex[tint]; const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); x.fillStyle = '#17110c'; x.fillRect(0, 0, 256, 256);
  for (let k = 0; k < 9; k++) { const t = k / 9, R = 150 * (1 - t) + 14, sh = Math.round(62 * Math.pow(1 - t, 1.6)); x.fillStyle = `rgb(${sh + 12},${sh * .82 + 9 | 0},${sh * .66 + 7 | 0})`; x.beginPath(); for (let i = 0; i <= 40; i++) { const a = i / 40 * TAU, q = R * (1 + .07 * Math.sin(a * 5 + k * 2) + .04 * Math.sin(a * 11 - k)); x.lineTo(128 + Math.cos(a) * q, 176 + Math.sin(a) * q * 1.05); } x.fill(); }
  const g = x.createRadialGradient(128, 176, 0, 128, 176, 70); g.addColorStop(0, tint); g.addColorStop(.35, tint + '88'); g.addColorStop(1, tint + '00'); x.fillStyle = g; x.fillRect(0, 0, 256, 256);
  return mouthTex[tint] = new THREE.CanvasTexture(c);
}
export function caveMouth(world, x, y, z, yaw, seed, opt = {}) {
  const R = opt.R || 4, H = opt.H || 4.4, T = opt.theme || THEMES[Math.floor(rng(seed * 7717 + 3)() * 4)], S = new Shell(seed), r = rng(seed * 3 + 1), grp = new THREE.Group(), cs = Math.cos(yaw), sn = Math.sin(yaw), W = (a, b) => [x + a * cs + b * sn, z - a * sn + b * cs], cols = [C3(opt.c0 || '#6f6558'), C3(opt.c1 || '#a89c88'), C3('#6f8f42')];
  const m = new THREE.Matrix4().makeRotationY(yaw); m.setPosition(x + sn * .2, y - .3, z + cs * .2); S.arch(m, R, H, 1.15, 1.7, cols, 5, 1);
  const m2 = m.clone(); m2.setPosition(x - sn * 1.0, y - .1, z - cs * 1.0); S.arch(m2, R * 1.2, H * 1.22, 1.5, 1.9, cols, 6, 1);          // a second, bigger arch behind ties it into the hill
  // boulders at its feet
  const blob = (px, py, pz, q, k) => S.grid(9, 7, (i, j) => { const u = i / 9 * TAU, v = j / 7 * Math.PI, nx = Math.cos(u) * Math.sin(v), ny = Math.cos(v), nz = Math.sin(u) * Math.sin(v), n = S.n3(nx + k * 3.7, ny, nz, .9), e = q * (1 + .3 * n), c = cols[0].clone().lerp(cols[1], clamp(.5 + n, 0, 1)); if (ny > .45 && n > -.2) c.lerp(cols[2], .65); else if (ny < -.1) c.multiplyScalar(.7); return [px + nx * e * 1.15, py + ny * e * .85, pz + nz * e, c]; });
  for (let k = 0; k < 11; k++) { const side = k % 2 ? 1 : -1, a = side * (R + r.range(.4, 3.6)), b = r.range(-1, 3.6), [px, pz] = W(a, b), q = r.range(.45, 1.35) * (opt.k || 1); blob(px, world.heightAt(px, pz) + q * .2, pz, q, k); }
  grp.add(new THREE.Mesh(S.geo(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));
  const hole = new THREE.Mesh(new THREE.PlaneGeometry(R * 2.5, H * 1.9 + 2), new THREE.MeshBasicMaterial({ map: depthTexture(T.glow[0]) })); hole.position.set(x - sn * .7, y + H * .42 - 1, z - cs * .7); hole.rotation.y = yaw;
  // only the part under the arch: trim the plane to an arch shape
  const sh = new THREE.Shape(); sh.moveTo(-R * 1.2, -3); sh.lineTo(-R * 1.2, 0); for (let k = 0; k <= 20; k++) { const a = Math.PI * (1 - k / 20); sh.lineTo(Math.cos(a) * R * 1.2, Math.sin(a) * H * 1.2); } sh.lineTo(R * 1.2, -3); const sg = new THREE.ShapeGeometry(sh), pa = sg.attributes.position, uv = sg.attributes.uv; for (let i = 0; i < pa.count; i++) uv.setXY(i, .5 + pa.getX(i) / (R * 2.7), .32 + pa.getY(i) / (H * 2.1)); hole.geometry.dispose(); hole.geometry = sg; hole.position.y = y - .3; grp.add(hole);
  // hanging vines, flowers and ferns; crystals beside the way in hint at what is inside
  const P = [], leaf = new THREE.IcosahedronGeometry(1, 0), greens = ['#4f8a3a', '#6aa548', '#3f7634'];
  for (let k = 0; k < (opt.vines ?? 9); k++) { const u = (k + .5) / (opt.vines ?? 9) * 2 - 1 + r.range(-.05, .05), a = u * R * .92, topY = y - .3 + Math.sqrt(Math.max(0, 1 - (a / R) ** 2)) * H + .35, len = r.range(.7, 2.3) * (H / 4.4), [px, pz] = W(a, 1.75 + r.range(-.1, .2)); for (let q = 0; q < len / .23; q++) { const t = q * .23; P.push({ g: leaf, c: r.pick(greens), p: [px + Math.sin(t * 3 + k) * .1, topY - t, pz + Math.cos(t * 2.4 + k) * .08], s: [.17, .15, .15], r: [r(), r(), r()] }); if (r() < .13) P.push({ g: leaf, c: r.pick(['#ffb3d1', '#fff0f6', '#ffd86a']), p: [px + .12, topY - t, pz + .1], s: [.1, .1, .1] }); } }
  for (let k = 0; k < 16; k++) { const side = k % 2 ? 1 : -1, [px, pz] = W(side * (R + r.range(-.2, 3.4)), r.range(1.2, 4.6)), py = world.heightAt(px, pz), h = r.range(.5, 1.1); for (let q = 0; q < 6; q++) { const a = q / 6 * TAU + k; P.push({ g: new THREE.ConeGeometry(.09, h, 4), c: r.pick(greens), p: [px + Math.cos(a) * h * .3, py + h * .35, pz + Math.sin(a) * h * .3], r: [Math.sin(a) * .75, 0, -Math.cos(a) * .75] }); } if (k % 4 === 0) P.push({ g: leaf, c: r.pick(['#ff8ab8', '#ffd23f', '#ffffff', '#b58bff']), p: [px, py + h * .75, pz], s: [.16, .13, .16] }); }
  if (P.length) grp.add(new THREE.Mesh(mergePieces(P), new THREE.MeshLambertMaterial({ vertexColors: true })));
  if (opt.crystals !== false) { const Q = [], cg = new THREE.CylinderGeometry(.5, .42, 1, 6), tip = new THREE.ConeGeometry(.5, .6, 6); for (const side of [-1, 1]) for (let k = 0; k < 4; k++) { const [px, pz] = W(side * (R + .5 + k * .35), 2.4 - k * .3), py = world.heightAt(px, pz), h = r.range(.8, 2), tl = [r.range(-.35, .35), 0, r.range(-.35, .35)], w = h * .32, ax = new THREE.Vector3(0, 1, 0).applyEuler(new THREE.Euler(...tl)), c = T.glow[k % 2]; Q.push({ g: cg, c, p: [px + ax.x * h * .4, py + ax.y * h * .4, pz + ax.z * h * .4], s: [w, h, w], r: tl }, { g: tip, c: '#ffffff', p: [px + ax.x * (h * .9 + w * .3), py + ax.y * (h * .9 + w * .3), pz + ax.z * (h * .9 + w * .3)], s: [w, w, w], r: tl }); } const cm = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: C3(T.glow[0]).multiplyScalar(.45) }); grp.add(new THREE.Mesh(mergePieces(Q), cm)); }
  return grp;
}
// the burrow from outside: a grassy mound with a round door of roots and stones
export function burrowMound(world, b) {
  const S = new Shell(41), grass = C3('#6f9a48'), dirt = C3('#7d5b3a'), g2 = C3('#8fba5a'), cs = Math.cos(b.yaw), sn = Math.sin(b.yaw), base = world.heightAt(b.x, b.z), c = new THREE.Color(), W = (a, q) => [b.x + a * cs + q * sn, b.z - a * sn + q * cs];
  S.grid(48, 14, (i, j) => { const a = i / 48 * TAU, t = j / 14, R = 9.5 * (1 - t); const lx = Math.cos(a) * R, lz = Math.sin(a) * R * .95 - 7.4, [px, pz] = W(lx, lz), n = S.n3(px, 0, pz, .25), up = 7.2 * Math.sqrt(1 - (1 - t) ** 2), front = clamp((lz + .4) / 1.5, 0, 1) * clamp(1.3 - Math.abs(lx) / 4.6, 0, 1), y = Math.max(world.heightAt(px, pz) - .5, lerp(world.heightAt(px, pz), base, t)) + up * (1 + .07 * n) - (t < .02 ? .8 : 0); c.copy(grass).lerp(g2, clamp(.5 + n, 0, 1)).lerp(dirt, clamp(front + (t < .16 ? .45 : 0), 0, 1)); return [px, y, pz, c]; }, (i, j) => { const a = (i + .5) / 48 * TAU, R = 9.5 * (1 - (j + .5) / 14), lx = Math.cos(a) * R, lz = Math.sin(a) * R * .95 - 7.4; return Math.abs(lx) < 2.9 && lz > -.6; });
  const grp = new THREE.Group(); grp.add(new THREE.Mesh(S.geo(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));
  grp.add(caveMouth(world, ...(p => [p[0], base, p[1]])(W(0, 1.6)), b.yaw, 991, { R: 3, H: 3.7, theme: BURROW, c0: '#6b4a2e', c1: '#a8855a', crystals: false, vines: 6, k: .7 })); return grp;
}

// ---------- rats in the sewer ----------
export class Rats {
  constructor(pl, n = 11) { this.pl = pl; this.pool = new PartPool(pl.scene, n); this.list = []; for (let i = 0; i < n; i++) { const L = LOOKS.rat[i % 4], o = { L, k: .9 + Math.random() * .35, walk: 0, seed: i * 1.7, t: 0, alive: true }; this.place(o); this.list.push(o); } }
  place(o) { const side = Math.random() < .5 ? -1 : 1; if (Math.random() < .3) { const a = Math.random() * TAU, d = 7.5 + Math.random() * 4.5; o.x = Math.cos(a) * d; o.z = 102 + Math.sin(a) * d; } else { o.x = side * (3.2 + Math.random() * 3); o.z = 24 + Math.random() * 62; } o.dir = Math.random() * TAU; o.t = Math.random() * 2; o.alive = true; o.run = 0; o.y = 0; }
  ok(it, x, z) { for (const [a, b] of [[.35, 0], [-.35, 0], [0, .35], [0, -.35]]) { const f = it.floor(x + a, z + b, 1); if (f === null || f < -.2) return false; } return z > 20.6; }
  update(it, dt, T) {
    if (!this.pool.ready) return; const p = it.pos, pool = this.pool; pool.begin();
    for (const o of this.list) {
      if (!o.alive) { o.t -= dt; if (o.t <= 0) { for (let k = 0; k < 6; k++) { this.place(o); if (Math.hypot(o.x - p.x, o.z - p.z) > 18) break; } } continue; }
      const dx = o.x - p.x, dz = o.z - p.z, d = Math.hypot(dx, dz), near = d < 7 && !(o.tired > 0); o.t -= dt; o.tired = Math.max(0, (o.tired || 0) - dt); let sp = 0;
      if (near) { o.run += dt; if (o.run > 2.6) { o.tired = 2.2; o.run = 0; } sp = 5.4; const w = Math.atan2(dx, dz); o.dir += clamp(((w - o.dir + Math.PI) % TAU + TAU) % TAU - Math.PI, -dt * 9, dt * 9); }
      else { if (o.t <= 0) { o.go = Math.random() < .6; o.t = o.go ? .8 + Math.random() * 1.6 : 1 + Math.random() * 3; if (o.go) o.dir += (Math.random() - .5) * 2.4; } sp = o.go ? 2.1 : 0; }
      if (sp) { const nx = o.x + Math.sin(o.dir) * sp * dt, nz = o.z + Math.cos(o.dir) * sp * dt; if (this.ok(it, nx, nz)) { o.x = nx; o.z = nz; } else if (this.ok(it, o.x, nz)) o.z = nz; else o.dir += Math.PI * (.6 + Math.random() * .6); o.walk += dt * sp * 6; }
      o.y = Math.max(0, it.floor(o.x, o.z, 1) || 0); OUT.is(o); drawRat(pool, { x: o.x, y: o.y + (sp ? Math.abs(Math.sin(o.walk)) * .05 : 0), z: o.z, yaw: o.dir, pitch: sp ? Math.sin(o.walk) * .05 : (Math.sin(T * .7 + o.seed) > .6 ? -.25 : 0), k: o.k, main: o.L[0], acc: o.L[1], walk: o.walk, T, seed: o.seed }); OUT.on = false;
    }
    pool.end();
  }
  // the rat in reach that you are looking at
  nearest(p, yaw, r) { let best = null, bk = 1e9; const sn = Math.sin(yaw), cs = Math.cos(yaw); for (const o of this.list) if (o.alive) { const dx = o.x - p.x, dz = o.z - p.z, d = Math.hypot(dx, dz), a = Math.abs(Math.atan2(dx * cs - dz * sn, dx * sn + dz * cs)), k = a / .35 + .4 * d / r - (o === OUT.obj ? .12 : 0); if (d < r * (a < 1 ? 1.35 : .7) && k < bk) { bk = k; best = o; } } return best; }
}
