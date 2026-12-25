// Places you can go inside: the palace with its secret stair down to the crystal heart of the great sky city,
// the sewer under its streets, secret caves in the hills, and people's homes (only small enough for a baby dragon).
// Inside, the view is from the dragon's eyes: its body comes along (you see your legs and wings), only the head is
// hidden so it never blocks the view. The world outside is not drawn: each place is its own little scene.
//
// A place is a list of cells (boxes and circles, each with a floor, which can slope for stairs, and a height).
// You can walk anywhere inside the cells; walls, floors and ceilings are built from them, overlapping a little at
// every seam so there are no cracks to see through. Furniture adds solid boxes you can bump into or jump on.

import { TAU, clamp, lerp, rng } from './core.js';
import { POWERS, SIZE_K, GROW } from './config.js';
import { Particles } from './fx.js';
const THREE = window.THREE;

const MATS = {   // floor tile colours, wall and ceiling colours, tile size
  marble: { floor: ['#d6cbb6', '#a89a84'], wall: '#d9c9ab', ceil: '#cdbd9f', tile: 2.2 },
  stone: { floor: ['#8d857a', '#7e776c'], wall: '#9a9083', ceil: '#6f685e', tile: 1.2 },
  rock: { floor: ['#5d5763', '#534d59'], wall: '#625a68', ceil: '#4e4856', tile: 1.6 },
  cave: { floor: ['#5e5448', '#544b40'], wall: '#665b4e', ceil: '#4d443a', tile: 1.8 },
  sewer: { floor: ['#77806a', '#6b745f'], wall: '#7d8570', ceil: '#5e6654', tile: 1.4 },
  pipe: { floor: ['#6f6a63', '#66615a'], wall: '#7a746b', ceil: '#6a645c', tile: 2 },
  wood: { floor: ['#a57a52', '#93694a'], wall: '#efe2c8', ceil: '#7d5b3d', tile: .55, planks: true },
  woodb: { floor: ['#9a7048', '#8a6342'], wall: '#e7d9f0', ceil: '#7d5b3d', tile: .55, planks: true }
};
const hex = h => new THREE.Color(h);
const lamC = {}; const lam = c => lamC[c] || (lamC[c] = new THREE.MeshLambertMaterial({ color: c }));

function floorAt(c, x, z) {
  if (typeof c.y === 'number') return c.y;
  const r = c.y, t = clamp(((r.ax === 'z' ? z : x) - r.a) / (r.b - r.a), 0, 1);
  return lerp(r.ya, r.yb, t);
}
function within(c, x, z, m = 0) {
  if (c.t === 'circle') return Math.hypot(x - c.cx, z - c.cz) <= c.r - m;
  return x >= c.x0 + m && x <= c.x1 - m && z >= c.z0 + m && z <= c.z1 - m;
}

// ---------- the fixed places ----------
const PLACES = {
  palace: {
    name: 'The palace', bg: '#1a1612', light: ['#fff1da', '#8a7a66', .38, .22],
    cells: [
      { t: 'box', x0: -14, x1: 14, z0: -16, z1: 16, y: 0, h: 12, mat: 'marble' },
      { t: 'box', x0: -3.5, x1: 3.5, z0: -26, z1: -16, y: 0, h: 7, mat: 'stone', msg: 'A hidden passage behind the throne...' },
      { t: 'box', x0: -3.5, x1: 3.5, z0: -60, z1: -26, y: { ax: 'z', a: -26, b: -60, ya: 0, yb: -20 }, h: 7.5, mat: 'stone', steps: true },
      { t: 'box', x0: -4, x1: 4, z0: -75.6, z1: -60, y: -20, h: 8, mat: 'rock' },
      { t: 'circle', cx: 0, cz: -100, r: 25, y: -20, h: 30, mat: 'rock', dome: true, msg: 'The Heart of the Sky: the sacred crystal that keeps the city floating' }
    ],
    spawn: { x: 0, z: 13, yaw: Math.PI }, exits: [{ x: 0, z: 15.6, r: 2, portal: 'palace' }]
  },
  sewer: {
    name: 'The sewers', bg: '#0e120c', light: ['#cfe0c0', '#4a5a40', .45, .25],
    cells: [
      { t: 'box', x0: -6, x1: 6, z0: 0, z1: 20, y: 0, h: 10, mat: 'pipe' },
      { t: 'box', x0: -7, x1: -2.5, z0: 20, z1: 90, y: 0, h: 8, mat: 'sewer' },
      { t: 'box', x0: 2.5, x1: 7, z0: 20, z1: 90, y: 0, h: 8, mat: 'sewer' },
      { t: 'box', x0: -2.5, x1: 2.5, z0: 20, z1: 90, y: -.6, h: 8.6, mat: 'sewer', water: true },
      { t: 'circle', cx: 0, cz: 102, r: 14, y: 0, h: 11, mat: 'sewer' },
      { t: 'box', x0: 12, x1: 22, z0: 96, z1: 108, y: 0, h: 16, mat: 'sewer', msg: 'Light from a drain cover high above. A ladder leads up to the streets.' }
    ],
    spawns: { pipe: { x: 0, z: 6, yaw: 0 }, manhole: { x: 16, z: 102, yaw: -Math.PI / 2 } },
    exits: [{ x: 0, z: .8, r: 3, portal: 'pipe' }, { x: 21.2, z: 102, r: 1.4, portal: 'manhole' }]
  }
};
PLACES.palace.key = 'palace'; PLACES.sewer.key = 'sewer';

// ---------- a home: a living room and a bedroom, small enough that only a baby dragon fits ----------
function homeDef(seed) {
  const r = rng(seed * 9301 + 49297), m = r() < .5 ? 1 : -1, w = r.range(10, 11.5), dpt = r.range(8, 9), bw = r.range(5.5, 6.5);
  const X = (a, b) => m > 0 ? [a, b] : [-b, -a];
  const [ax, bx] = X(-w / 2, w / 2), [dx0, dx1] = X(w / 2, w / 2 + 1), [cx0, cx1] = X(w / 2 + 1, w / 2 + 1 + bw);
  const mat = r() < .5 ? 'wood' : 'woodb';
  return { key: 'home', seed, name: 'A cosy home', bg: '#120d08', light: ['#fff1dc', '#7a6248', .5, .3], maxStage: 0, m, w, dpt, bw,
    cells: [
      { t: 'box', x0: ax, x1: bx, z0: -dpt / 2, z1: dpt / 2, y: 0, h: 3.6, mat, room: 'main' },
      { t: 'box', x0: dx0, x1: dx1, z0: -2, z1: .4, y: 0, h: 2.6, mat },
      { t: 'box', x0: cx0, x1: cx1, z0: -dpt / 2, z1: 1.6, y: 0, h: 3.6, mat, room: 'bed' }
    ],
    spawn: { x: 0, z: dpt / 2 - 1.1, yaw: Math.PI }, exits: [{ x: 0, z: dpt / 2 - .15, r: .75, portal: 'home' }] };
}

// ---------- a secret cave: tunnels and domed chambers, each chamber with something different in it ----------
const CAVE_KINDS = ['crystals', 'mushrooms', 'pool', 'treasure'];
function caveDef(seed) {
  const r = rng(seed * 7717 + 3), cells = [], rooms = [];
  let x = 0, z = 0, dir = 0;                                     // dir 0: +z, 1: +x, -1: -x
  cells.push({ t: 'box', x0: -4, x1: 4, z0: 0, z1: 10, y: 0, h: 8, mat: 'cave' });
  z = 10;
  const n = r.int(2, 4), kinds = CAVE_KINDS.slice().sort(() => r() - .5);
  for (let i = 0; i < n; i++) {
    const R = r.range(11, 16), L = r.range(8, 16), H = r.range(13, 20);
    // tunnel, then a chamber at its end
    if (dir === 0) { cells.push({ t: 'box', x0: x - 4, x1: x + 4, z0: z, z1: z + L, y: 0, h: 8, mat: 'cave' }); z += L + R - .5; }
    else { const x2 = x + dir * L; cells.push({ t: 'box', x0: Math.min(x, x2), x1: Math.max(x, x2), z0: z - 4, z1: z + 4, y: 0, h: 8, mat: 'cave' }); x = x2 + dir * (R - .5); }
    const kind = i === n - 1 ? 'treasure' : kinds.filter(k => k !== 'treasure')[i % 3];
    const c = { t: 'circle', cx: x, cz: z, r: R, y: 0, h: H, mat: 'cave', dome: true, kind, msg: { crystals: 'A grotto full of glowing crystals', mushrooms: 'Glowing mushrooms! They look tasty', pool: 'A still underground pool, lit from below', treasure: 'Something glitters in the dark...' }[kind] };
    cells.push(c); rooms.push(c);
    // leave the chamber on the far side or to one side
    const nd = i % 2 === 0 ? (r() < .5 ? 1 : -1) : 0;
    if (nd === 0) { z += R - .5; dir = 0; } else { x += nd * (R - .5); dir = nd; }
  }
  return { key: 'cave', seed, name: 'A secret cave', bg: '#0b0a09', light: ['#efe4d4', '#5a4e40', .5, .28], cells, rooms,
    spawn: { x: 0, z: 4, yaw: 0 }, exits: [{ x: 0, z: .8, r: 3, portal: 'cave' }] };
}

// ---------- building a place from its cells ----------
function buildPlace(def) {
  const scene = new THREE.Scene(); scene.background = hex(def.bg); scene.fog = new THREE.Fog(def.bg, 14, 95);
  scene.add(new THREE.HemisphereLight(def.light[0], def.light[1], def.light[2]), new THREE.AmbientLight(def.light[0], def.light[3]));
  const P = [], C = [], r = rng(7 + (def.seed || 0)), cells = def.cells;
  const tri = (a, b, c, col) => { P.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) C.push(col.r, col.g, col.b); };
  const quad = (a, b, c, d, col) => { tri(a, b, c, col); tri(a, c, d, col); };
  const shade = (h, k) => hex(h).multiplyScalar(k);
  // the cell (other than self) that both ends of a wall piece open into, if any
  const opensInto = (self, pts) => { for (const c of cells) if (c !== self && pts.every(([x, z]) => within(c, x, z))) return c; return null; };
  for (const c of cells) {
    const M = MATS[c.mat], down = c.steps ? 1.4 : .4;       // walls reach a little below the floor and above the ceiling: no cracks
    if (c.t === 'box') {
      const T = M.tile, nx = Math.max(1, Math.round((c.x1 - c.x0) / (M.planks ? 2.2 : T))), nz = Math.max(1, Math.round((c.z1 - c.z0) / (c.steps ? .9 : T)));
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
        const xa = lerp(c.x0, c.x1, i / nx), xb = lerp(c.x0, c.x1, (i + 1) / nx), za = lerp(c.z0, c.z1, j / nz), zb = lerp(c.z0, c.z1, (j + 1) / nz);
        const col = shade(M.floor[(i + j * (M.planks ? 3 : 1)) & 1], .92 + r() * .14);
        if (c.water) { const y = floorAt(c, xa, za); quad([xa, y, za], [xa, y, zb], [xb, y, zb], [xb, y, za], shade('#3e4a36', 1)); continue; }
        if (c.steps) { const y0 = floorAt(c, xa, za), y1 = floorAt(c, xa, zb), hi = Math.max(y0, y1), lo = Math.min(y0, y1);
          quad([xa, lo, za], [xa, lo, zb], [xb, lo, zb], [xb, lo, za], col);
          const zr = y0 > y1 ? za : zb; quad([xa, lo - .05, zr], [xb, lo - .05, zr], [xb, hi, zr], [xa, hi, zr], shade(M.wall, .7)); continue; }
        quad([xa, floorAt(c, xa, za), za], [xa, floorAt(c, xa, zb), zb], [xb, floorAt(c, xb, zb), zb], [xb, floorAt(c, xb, za), za], col);
      }
      const cy = (x, z) => floorAt(c, x, z) + c.h;
      quad([c.x0, cy(c.x0, c.z0), c.z0], [c.x1, cy(c.x1, c.z0), c.z0], [c.x1, cy(c.x1, c.z1), c.z1], [c.x0, cy(c.x0, c.z1), c.z1], shade(M.ceil, 1));
      if (M.planks) for (let bx = c.x0 + 1.1; bx < c.x1 - .5; bx += 1.6) quad([bx - .12, cy(bx, c.z0) - .25, c.z0], [bx + .12, cy(bx, c.z0) - .25, c.z0], [bx + .12, cy(bx, c.z1) - .25, c.z1], [bx - .12, cy(bx, c.z1) - .25, c.z1], shade('#5e4430', 1)); // ceiling beams
      const edges = [[c.x0, c.z0, c.x1, c.z0, 0, -1], [c.x1, c.z0, c.x1, c.z1, 1, 0], [c.x1, c.z1, c.x0, c.z1, 0, 1], [c.x0, c.z1, c.x0, c.z0, -1, 0]];
      for (const [ax, az, bx, bz, ox, oz] of edges) {
        const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L * 2));
        for (let k = 0; k < n; k++) {
          const x0 = lerp(ax, bx, k / n), z0 = lerp(az, bz, k / n), x1 = lerp(ax, bx, (k + 1) / n), z1 = lerp(az, bz, (k + 1) / n);
          const nb = opensInto(c, [[x0 + ox * .1, z0 + oz * .1], [x1 + ox * .1, z1 + oz * .1]]), col = shade(M.wall, .9 + .06 * Math.sin(k * .9) + r() * .04);
          const f0 = floorAt(c, x0, z0), f1 = floorAt(c, x1, z1);
          if (!nb) { quad([x0, f0 - down, z0], [x1, f1 - down, z1], [x1, f1 + c.h + .2, z1], [x0, f0 + c.h + .2, z0], col); continue; }
          const mx = (x0 + x1) / 2 + ox * .1, mz = (z0 + z1) / 2 + oz * .1, nf = floorAt(nb, mx, mz), nc = nf + nb.h;
          if (nf > (f0 + f1) / 2 + .05) quad([x0, f0 - down, z0], [x1, f1 - down, z1], [x1, nf, z1], [x0, nf, z0], col);
          if (nc < (f0 + f1) / 2 + c.h - .05) quad([x0, nc, z0], [x1, nc, z1], [x1, f1 + c.h + .2, z1], [x0, f0 + c.h + .2, z0], col);
        }
        if (M.planks) { // skirting board
          const n2 = Math.max(1, Math.round(L)); for (let k = 0; k < n2; k++) { const x0 = lerp(ax, bx, k / n2), z0 = lerp(az, bz, k / n2), x1 = lerp(ax, bx, (k + 1) / n2), z1 = lerp(az, bz, (k + 1) / n2);
            if (opensInto(c, [[x0 + ox * .1, z0 + oz * .1], [x1 + ox * .1, z1 + oz * .1]])) continue;
            quad([x0 - ox * .03, 0, z0 - oz * .03], [x1 - ox * .03, 0, z1 - oz * .03], [x1 - ox * .03, .22, z1 - oz * .03], [x0 - ox * .03, .22, z0 - oz * .03], shade('#6e4e34', 1)); }
        }
      }
    } else {
      // round room: tiled floor, drawn wider than the room so it always meets the walls
      const FR = c.dome ? c.r * 1.32 : c.r + .3, rings = Math.ceil(FR / 2.2), fy = c.y - (c.dome ? .02 : 0);
      for (let i = 0; i < rings; i++) { const ra = FR * i / rings, rb = FR * (i + 1) / rings, n = Math.max(8, Math.round(rb * TAU / 2.2));
        for (let k = 0; k < n; k++) { const a0 = k / n * TAU, a1 = (k + 1) / n * TAU, col = shade(M.floor[(i + k) & 1], .9 + r() * .15);
          quad([c.cx + Math.cos(a0) * ra, fy, c.cz + Math.sin(a0) * ra], [c.cx + Math.cos(a0) * rb, fy, c.cz + Math.sin(a0) * rb], [c.cx + Math.cos(a1) * rb, fy, c.cz + Math.sin(a1) * rb], [c.cx + Math.cos(a1) * ra, fy, c.cz + Math.sin(a1) * ra], col); } }
      if (c.dome) {
        // a rough rock dome, always a little outside the walkable circle, with holes where tunnels come in
        const NA = 56, NB = 18, rough = (a, b) => 1.06 + .1 * Math.abs(Math.sin(a * 7 + b * 3)) + .06 * Math.abs(Math.sin(a * 13 - b * 5)) + .04 * Math.abs(Math.sin(b * 11 + a));
        const pt = (i, j) => { const a = i / NA * TAU, b = j / NB * Math.PI / 2, k = rough(a, b);
          return [c.cx + Math.cos(a) * Math.cos(b) * c.r * k, c.y - .5 + Math.sin(b) * (c.h + .5) * (1 + .04 * Math.sin(a * 5)), c.cz + Math.sin(a) * Math.cos(b) * c.r * k]; };
        for (let i = 0; i < NA; i++) for (let j = 0; j < NB; j++) {
          const a = pt(i, j), b = pt(i + 1, j), d = pt(i, j + 1), e = pt(i + 1, j + 1), mx = (a[0] + e[0]) / 2, my = (a[1] + e[1]) / 2, mz = (a[2] + e[2]) / 2;
          if (cells.some(o => o !== c && o.t === 'box' && within(o, mx, mz, .45) && my < floorAt(o, mx, mz) + o.h - .45)) continue;
          const col = shade(M.wall, .7 + .35 * (j / NB) + r() * .12);
          quad(a, d, e, b, col);
        }
      } else {
        const n = Math.round(c.r * TAU), M2 = MATS[c.mat];
        for (let k = 0; k < n; k++) { const a0 = k / n * TAU, a1 = (k + 1) / n * TAU, x0 = c.cx + Math.cos(a0) * c.r, z0 = c.cz + Math.sin(a0) * c.r, x1 = c.cx + Math.cos(a1) * c.r, z1 = c.cz + Math.sin(a1) * c.r;
          const o0 = [c.cx + Math.cos(a0) * (c.r + .1), c.cz + Math.sin(a0) * (c.r + .1)], o1 = [c.cx + Math.cos(a1) * (c.r + .1), c.cz + Math.sin(a1) * (c.r + .1)];
          const nb = opensInto(c, [o0, o1]), col = shade(M2.wall, .88 + r() * .1);
          if (!nb) quad([x0, c.y - .4, z0], [x1, c.y - .4, z1], [x1, c.y + c.h + .2, z1], [x0, c.y + c.h + .2, z0], col);
          else { const nc = floorAt(nb, x0, z0) + nb.h; if (nc < c.y + c.h) quad([x0, nc, z0], [x1, nc, z1], [x1, c.y + c.h + .2, z1], [x0, c.y + c.h + .2, z0], col); }
          tri([c.cx, c.y + c.h, c.cz], [x1, c.y + c.h, z1], [x0, c.y + c.h, z0], shade(M2.ceil, 1)); }
      }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.computeVertexNormals();
  scene.add(new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));
  const place = { def, scene, cells, anim: [], solids: [], food: [], pickups: [], fx: new Particles(scene, 600) };
  DECOR[def.key] && DECOR[def.key](place);
  return place;
}

// ---------- decorations ----------
function add(place, geo, mat, x, y, z, ry = 0) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = ry; place.scene.add(m); return m; }
const B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
// a solid box sitting on the floor (bottom at y), that you bump into, or land on if you jump high enough
function solid(place, w, h, d, mat, x, y, z, opt = {}) { const m = add(place, B(w, h, d), mat, x, y + h / 2, z); place.solids.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, top: y + h, ...opt }); return m; }
function torch(place, x, y, z, color = '#ffb347', light = true) {
  add(place, new THREE.CylinderGeometry(.08, .12, .7, 6), lam('#4a3a2a'), x, y, z);
  const f = add(place, new THREE.ConeGeometry(.16, .45, 6), new THREE.MeshBasicMaterial({ color }), x, y + .55, z);
  place.anim.push(t => { f.scale.y = 1 + .25 * Math.sin(t * 17 + x * 3); });
  if (light) { const l = new THREE.PointLight(color, 1.1, 22, 1.6); l.position.set(x, y + .8, z); place.scene.add(l); }
}
// soft round glow texture for halos and sparkles
let _glow = null;
function glowTex() {
  if (_glow) return _glow;
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.25, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return _glow = new THREE.CanvasTexture(c);
}
function halo(place, x, y, z, size, color, op = .5) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false }));
  s.position.set(x, y, z); s.scale.set(size, size, 1); place.scene.add(s); return s;
}
// a gem crystal: a six-sided prism with a pointed tip, a clear shell around a bright core
const CRY = {};
function crystalGeo(len) { const k = len.toFixed(1); if (CRY[k]) return CRY[k];
  const g = new THREE.CylinderGeometry(.5, .42, len, 6, 1).translate(0, len / 2, 0), tip = new THREE.ConeGeometry(.5, .9, 6).translate(0, len + .45, 0);
  const m = mergeGeos([g.toNonIndexed(), tip.toNonIndexed()]); m.computeVertexNormals(); return CRY[k] = m; }
function mergeGeos(list) { const pos = []; for (const g of list) pos.push(...g.attributes.position.array); const m = new THREE.BufferGeometry(); m.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); return m; }
const crystalMats = {};
function crystalMat(color) { return crystalMats[color] || (crystalMats[color] = {
  shell: new THREE.MeshPhongMaterial({ color, emissive: color, emissiveIntensity: .35, specular: '#ffffff', shininess: 120, transparent: true, opacity: .55, flatShading: true, side: THREE.DoubleSide, depthWrite: false }),
  core: new THREE.MeshBasicMaterial({ color: new THREE.Color(color).lerp(new THREE.Color('#ffffff'), .55), transparent: true, opacity: .85, blending: THREE.AdditiveBlending, depthWrite: false }) }); }
function crystal(place, x, y, z, size, color, rx = 0, rz = 0, ry = 0) {
  const grp = new THREE.Group(), len = 1 + size * .9 + Math.random() * .6, m = crystalMat(color), geo = crystalGeo(Math.round(len * 2) / 2);
  const shell = new THREE.Mesh(geo, m.shell), core = new THREE.Mesh(geo, m.core); core.scale.set(.45, .92, .45); core.position.y = .04;
  grp.add(core, shell); grp.position.set(x, y, z); grp.rotation.set(rx, ry, rz); grp.scale.setScalar(size * .6); place.scene.add(grp); return grp;
}
function cluster(place, x, y, z, size, colors, rr, n = 5) {
  for (let k = 0; k < n; k++) crystal(place, x + rr.range(-.3, .3) * size, y, z + rr.range(-.3, .3) * size, size * rr.range(.45, 1), colors[k % colors.length], rr.range(-.5, .5), rr.range(-.5, .5), rr() * TAU);
  halo(place, x, y + size * .6, z, size * 3.5, colors[0], .28);
}
// magic sparkles: tiny lights that drift and twinkle (one draw call, animated on the graphics card)
function sparkles(place, cx, cy, cz, R, H, n, colors) {
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), ph = new Float32Array(n), c = new THREE.Color();
  for (let i = 0; i < n; i++) { const a = Math.random() * TAU, d = Math.sqrt(Math.random()) * R; pos[i * 3] = cx + Math.cos(a) * d; pos[i * 3 + 1] = cy + Math.random() * H; pos[i * 3 + 2] = cz + Math.sin(a) * d;
    c.set(colors[i % colors.length]); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; ph[i] = Math.random() * 100; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('ph', new THREE.BufferAttribute(ph, 1));
  const mat = new THREE.ShaderMaterial({ uniforms: { t: { value: 0 }, map: { value: glowTex() }, H: { value: H }, base: { value: cy } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: true,
    vertexShader: 'attribute float ph;uniform float t,H,base;varying vec3 vC;varying float vA;void main(){vC=color;vec3 p=position;float k=t*.35+ph;p.y=base+mod(p.y-base+t*.6+ph,H);p.x+=sin(k*1.3)*.8;p.z+=cos(k*1.1)*.8;vA=(.5+.5*sin(t*3.+ph*7.))*smoothstep(0.,1.5,p.y-base)*smoothstep(H,H-2.,p.y-base);vec4 mv=modelViewMatrix*vec4(p,1.);gl_PointSize=min(40.,260./-mv.z);gl_Position=projectionMatrix*mv;}',
    fragmentShader: 'uniform sampler2D map;varying vec3 vC;varying float vA;void main(){gl_FragColor=vec4(vC,vA)*texture2D(map,gl_PointCoord);}' });
  const p = new THREE.Points(g, mat); p.frustumCulled = false; place.scene.add(p);
  place.anim.push(t => { mat.uniforms.t.value = t; });
}
function pickupGlow(place, x, y, z, color) { const h = halo(place, x, y, z, 1.6, color, .5); place.anim.push(t => { h.material.opacity = .35 + .2 * Math.sin(t * 3); }); return h; }

const DECOR = {
  palace(pl) {
    const s = pl.scene, gold = lam('#d8b24a'), red = lam('#a3283a'), col = lam('#f3ecdf');
    add(pl, B(4, .04, 28), red, 0, .02, 0);                                                                       // carpet to the throne
    for (const x of [-9, 9]) for (let z = -12; z <= 12; z += 6) { add(pl, new THREE.CylinderGeometry(.7, .8, 12, 16), col, x, 6, z); solid(pl, 2, .5, 2, col, x, 0, z, { top: 12 }); }
    solid(pl, 9, .4, 4.4, col, 0, 0, -13.8); solid(pl, 6.5, .4, 3, col, 0, .4, -14.1);                            // dais (two low steps up)
    add(pl, B(2, 1, 1.6), gold, 0, 1.3, -14.6); add(pl, B(2, 3, .4), gold, 0, 2.3, -15.3); add(pl, B(1.5, .2, 1.2), red, 0, 1.85, -14.5); // throne
    for (const x of [-3.9, 3.9]) add(pl, B(.4, 7, .12), lam('#6a1e2a'), x, 3.5, -15.9);                           // curtains by the hidden door
    add(pl, new THREE.PlaneGeometry(3.6, 5), new THREE.MeshBasicMaterial({ color: '#dff1ff' }), 0, 2.5, 15.97, Math.PI);   // daylight through the door out
    for (const [x, z] of [[-13.6, -7], [13.6, -7], [-13.6, 7], [13.6, 7]]) torch(pl, x, 3, z, '#ffc870', false);
    for (const z of [-7, 7]) { const l = new THREE.PointLight('#fff0d0', .7, 34, 1.6); l.position.set(0, 9.5, z); s.add(l); add(pl, new THREE.TorusGeometry(1.4, .08, 6, 20), gold, 0, 9.5, z).rotation.x = Math.PI / 2; }
    for (let z = -30; z > -74; z -= 8) torch(pl, 3.2, floorZ(pl, 0, z) + 2, z, '#ffb347', z % 16 === 2);
    // the sacred crystal hangs in the middle of the cave, with crystals growing from the floor and walls
    const cave = pl.cells[4], cy = cave.y, X = cave.cx, Z = cave.cz, rr = rng(11);
    const big = new THREE.Group(); s.add(big); big.position.set(X, cy + 15, Z);
    const m = crystalMat('#8fe8ff');
    const shell = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), m.shell), core = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), m.core);
    shell.scale.set(3.4, 8.5, 3.4); core.scale.set(1.6, 6, 1.6); big.add(core, shell);
    for (let k = 0; k < 6; k++) { const sm = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), m.shell); const a = k / 6 * TAU; sm.position.set(Math.cos(a) * 3.2, -2 + (k % 2) * 3, Math.sin(a) * 3.2); sm.scale.set(.7, 2.2, .7); sm.rotation.z = Math.cos(a) * .5; sm.rotation.x = Math.sin(a) * .5; big.add(sm); }
    const hal = halo(pl, X, cy + 15, Z, 26, '#7fe6ff', .45), hal2 = halo(pl, X, cy + 15, Z, 12, '#ffffff', .35);
    const rings = [0, 1, 2].map(i => add(pl, new THREE.TorusGeometry(5.5 + i * 1.6, .07, 6, 64), new THREE.MeshBasicMaterial({ color: ['#bff4ff', '#e2c8ff', '#c8fff0'][i], transparent: true, opacity: .7, blending: THREE.AdditiveBlending }), X, cy + 15, Z));
    pl.anim.push(t => { big.rotation.y = t * .25; big.position.y = cy + 15 + Math.sin(t * .8) * .6; hal.material.opacity = .38 + .1 * Math.sin(t * 1.3); hal2.position.y = big.position.y;
      rings.forEach((g, i) => { g.position.y = big.position.y; g.rotation.x = Math.PI / 2 + Math.sin(t * .4 + i * 2) * .5; g.rotation.y = t * (.3 + i * .15) * (i % 2 ? -1 : 1); }); });
    const cl = new THREE.PointLight('#7fe0ff', 2.2, 80, 1.3); cl.position.set(X, cy + 12, Z); s.add(cl);
    const cl2 = new THREE.PointLight('#d6a8ff', 1, 50, 1.5); cl2.position.set(X, cy + 2, Z); s.add(cl2);
    pl.anim.push(t => { cl.intensity = 2 + .4 * Math.sin(t * 1.3); });
    const COLS = ['#8fe8ff', '#b9a4ff', '#9dffe0', '#ffb8f0'];
    for (let k = 0; k < 16; k++) { const a = rr() * TAU, d = rr.range(9, 22); cluster(pl, X + Math.cos(a) * d, cy, Z + Math.sin(a) * d, rr.range(1.4, 3.2), [COLS[k % 4], COLS[(k + 1) % 4]], rr, rr.int(4, 7)); }
    for (let k = 0; k < 22; k++) { const a = rr() * TAU, b = rr.range(.45, 1.25), R = cave.r * 1.02; crystal(pl, X + Math.cos(a) * Math.cos(b) * R, cy + Math.sin(b) * cave.h * .98, Z + Math.sin(a) * Math.cos(b) * R, rr.range(1.2, 2.6), COLS[k % 4], Math.PI + rr.range(-.4, .4), rr.range(-.4, .4), rr() * 3); }
    solid(pl, 7, .5, 7, lam('#7a7488'), X, cy, Z, { round: 4.2 });                                               // an old round altar under it
    sparkles(pl, X, cy, Z, 22, 26, 420, ['#bff4ff', '#e2c8ff', '#ffffff', '#9dffe0']);
    pl.crystal = { x: X, y: cy, z: Z, r: 10 };
  },
  sewer(pl) {
    const s = pl.scene, pipeM = lam('#5d5a52'), rust = lam('#7a5434');
    const tex = waterTex(), wm = new THREE.MeshBasicMaterial({ map: tex, color: '#5f8a6a', transparent: true, opacity: .85 });
    const w = add(pl, new THREE.PlaneGeometry(5, 70), wm, 0, -.25, 55); w.rotation.x = -Math.PI / 2; tex.repeat.set(1, 10);
    const pool = add(pl, new THREE.CircleGeometry(6, 24), wm, 0, -.2, 102); pool.rotation.x = -Math.PI / 2;
    pl.anim.push((t, dt) => { tex.offset.y += dt * .35; });
    for (let z = 24; z < 90; z += 6) for (const x of [-7, 7]) add(pl, new THREE.CylinderGeometry(.3, .3, 6, 8), pipeM, x * .95, 6.6, z).rotation.x = Math.PI / 2;
    for (let z = 26; z < 90; z += 14) for (const x of [-6.6, 6.6]) torch(pl, x, 2.8, z, '#d8ff9a', z % 28 === 26);
    torch(pl, -13, 2.8, 102, '#d8ff9a');
    for (let k = 0; k < 7; k++) add(pl, B(.9, .1, .1), rust, 21.6, 1 + k * 2, 102);                               // ladder rungs
    for (const z of [101.6, 102.4]) add(pl, B(.1, 15, .1), rust, 21.6, 7.5, z);
    const shaft = new THREE.SpotLight('#fff6d8', 2.4, 34, .5, .6); shaft.position.set(20, 16, 102); shaft.target.position.set(18, 0, 102); s.add(shaft, shaft.target);
    add(pl, new THREE.CylinderGeometry(.8, 2.4, 15, 16, 1, true), new THREE.MeshBasicMaterial({ color: '#fff8e0', transparent: true, opacity: .06, depthWrite: false }), 20, 8, 102);
    sparkles(pl, 20, 0, 102, 2.5, 15, 60, ['#fff6d8']);                                                          // dust in the light from above
  },
  home(pl) {
    const d = pl.def, r = rng(d.seed * 31 + 7), m = d.m, W = d.w, D = d.dpt;
    const wood = lam(r.pick(['#8a5a3a', '#9a6a45', '#7a4e33'])), dark = lam('#5e3e28'), cloth = r.pick(['#c0504d', '#4f81bd', '#9bbb59', '#8064a2', '#e8a33c']);
    const X = x => x * m;
    // windows: bright panes of daylight with wooden frames
    for (const wx of [-W / 4, W / 4]) { add(pl, new THREE.PlaneGeometry(1.1, 1), new THREE.MeshBasicMaterial({ color: '#cfe8ff' }), X(wx), 1.8, -D / 2 + .02);
      add(pl, B(1.3, .1, .06), dark, X(wx), 1.3, -D / 2 + .04); add(pl, B(1.3, .1, .06), dark, X(wx), 2.3, -D / 2 + .04); add(pl, B(.06, 1, .06), dark, X(wx), 1.8, -D / 2 + .05); }
    // fireplace on a side wall, with a crackling fire
    const fx = X(-W / 2 + .45), fz = r.range(-1.5, 1);
    solid(pl, .9, 1.4, 1.9, lam('#8c7c6c'), fx, 0, fz); add(pl, B(.95, .5, 2.2), lam('#7a6a5a'), fx, 1.65, fz); add(pl, B(.7, 1.6, 1.2), lam('#8c7c6c'), fx, 2.4, fz);
    add(pl, B(.3, .8, 1.1), new THREE.MeshBasicMaterial({ color: '#1c120c' }), fx + m * .32, .5, fz);
    const fire = add(pl, new THREE.ConeGeometry(.3, .6, 7), new THREE.MeshBasicMaterial({ color: '#ff9a2a' }), fx + m * .45, .35, fz);
    const fl = new THREE.PointLight('#ffa040', 1.3, 9, 1.6); fl.position.set(fx + m * 1, 1, fz); pl.scene.add(fl);
    pl.anim.push(t => { fire.scale.set(1 + .15 * Math.sin(t * 13), 1 + .3 * Math.sin(t * 17), 1); fl.intensity = 1.2 + .25 * Math.sin(t * 11) + .15 * Math.sin(t * 23); });
    // a rug, and the table with chairs and food in the middle of the room
    add(pl, B(3.4, .02, 2.4), lam(cloth), X(r.range(-.5, .8)), .01, r.range(-1, .5));
    const tx = X(r.range(.3, 1.4)), tz = r.range(-1.2, .2);
    solid(pl, 1.8, .78, 1.1, wood, tx, 0, tz);
    for (const [ox, oz] of [[-1.25, 0], [1.25, 0], [0, -.85], [0, .85]]) { solid(pl, .45, .45, .45, wood, tx + ox, 0, tz + oz); add(pl, B(.45, .5, .06), wood, tx + ox * 1.15, .7, tz + oz * 1.15, ox ? Math.PI / 2 : 0); }
    const FOODS = [['#d64b3a', 'apple'], ['#e0b04a', 'bread'], ['#a0522d', 'roast'], ['#f0d070', 'cheese'], ['#7b3f8c', 'grapes']];
    for (let k = 0; k < 3; k++) { const ox = (k - 1) * .55, [c, kind] = FOODS[(r.int(0, 4) + k) % 5];
      add(pl, new THREE.CylinderGeometry(.22, .2, .03, 14), lam('#f2efe6'), tx + ox, .8, tz);
      const f = add(pl, kind === 'bread' ? B(.3, .14, .18) : kind === 'cheese' ? new THREE.CylinderGeometry(.14, .14, .12, 3) : new THREE.SphereGeometry(kind === 'roast' ? .16 : .1, 10, 8), lam(c), tx + ox, .9, tz);
      pl.food.push({ x: tx + ox, z: tz, y: .9, mesh: f, kind }); }
    const cdl = add(pl, new THREE.CylinderGeometry(.04, .04, .25, 6), lam('#f4ecd8'), tx + .8 * m, .91, tz + .35); halo(pl, tx + .8 * m, 1.12, tz + .35, .5, '#ffcc66', .6); void cdl;
    const tl = new THREE.PointLight('#ffd690', .5, 6, 1.6); tl.position.set(tx, 1.5, tz); pl.scene.add(tl);
    // a cupboard and shelves with pots against the back wall, barrels in a corner
    const sx = X(r.range(1.5, W / 2 - 1)); solid(pl, 1.6, 1.9, .55, wood, sx, 0, -D / 2 + .3);
    for (let k = 0; k < 3; k++) add(pl, new THREE.CylinderGeometry(.12, .1, .25, 10), lam(['#b87333', '#5f8fa8', '#c9a24a'][k]), sx - .5 + k * .5, 2.03, -D / 2 + .3);
    const shx = X(-r.range(.6, 1.8)); add(pl, B(2, .08, .35), dark, shx, 2.2, -D / 2 + .2);
    for (let k = 0; k < 4; k++) add(pl, new THREE.SphereGeometry(.11, 8, 6), lam(['#d64b3a', '#e8d36a', '#6aa84f', '#b07cc6'][k]), shx + (k - 1.5) * .4, 2.35, -D / 2 + .2);
    // pictures on the walls and a clock, so it feels lived in
    const pics = [['#6aa0d8', '#5a9a4a'], ['#f0c060', '#d86a4a'], ['#9a7ac8', '#e8e0c8']];
    for (let k = 0; k < 2; k++) { const zz = (k ? 1 : -1) * D / 5, wx = X(W / 2 - .03), [c1, c2] = pics[(d.seed + k) % 3];
      add(pl, B(.05, .9, 1.2), dark, wx, 2, zz); add(pl, B(.06, .38, 1.04), lam(c1), wx - m * .01, 2.2, zz); add(pl, B(.06, .38, 1.04), lam(c2), wx - m * .01, 1.82, zz); }
    const clk = add(pl, new THREE.CylinderGeometry(.3, .3, .06, 20).rotateX(Math.PI / 2), lam('#f4ecd8'), X(r.range(-1, 1)), 2.75, -D / 2 + .04); add(pl, B(.03, .22, .02), dark, clk.position.x, 2.8, -D / 2 + .08);
    for (let k = 0; k < 3; k++) add(pl, new THREE.ConeGeometry(.12, .45, 5).rotateX(Math.PI), lam(['#6a8a3a', '#8aa04a', '#a0b060'][k]), X(-W / 2 + 1.5 + k * .35), 3.05, -D / 2 + .5);   // drying herbs
    for (const [ox, oz] of [[0, 0], [.6, .1], [.25, .55]]) solid(pl, .5, .8, .5, lam('#7a5232'), X(W / 2 - .5 - ox), 0, D / 2 - .6 - oz, { round: .27 });
    add(pl, new THREE.CylinderGeometry(.18, .14, .3, 10), lam('#a65e3a'), X(-W / 2 + .45), .15, -D / 2 + .5); add(pl, new THREE.SphereGeometry(.25, 8, 6), lam('#5aa04a'), X(-W / 2 + .45), .5, -D / 2 + .5);
    // the bedroom: a big soft bed to bounce on, a chest and a little rug
    const bc = d.cells[2], bx = (bc.x0 + bc.x1) / 2;
    const bedX = m > 0 ? bc.x1 - 1 : bc.x0 + 1;
    solid(pl, 1.6, .5, 2.4, wood, bedX, 0, bc.z0 + 1.3, { bounce: 9.5 }); add(pl, B(1.5, .18, 2.3), lam('#f4f0e6'), bedX, .58, bc.z0 + 1.3); add(pl, B(1.55, .12, 1.6), lam(cloth), bedX, .7, bc.z0 + 1.7);
    add(pl, B(1, .16, .45), lam('#ffffff'), bedX, .72, bc.z0 + .45); add(pl, B(1.7, 1.1, .1), wood, bedX, .55, bc.z0 + .06);
    solid(pl, 1, .55, .6, dark, bx - m * .6, 0, bc.z0 + .35); add(pl, B(1.05, .08, .65), lam('#c9a24a'), bx - m * .6, .58, bc.z0 + .35);
    add(pl, new THREE.CircleGeometry(.9, 20).rotateX(-Math.PI / 2), lam(r.pick(['#d9c27a', '#b5d0e8', '#e8b5c8'])), bx - m * .4, .015, (bc.z0 + bc.z1) / 2 + .6);
    const wl = new THREE.PointLight('#ffe8c8', .45, 7, 1.6); wl.position.set(bx, 2.6, (bc.z0 + bc.z1) / 2); pl.scene.add(wl);
    add(pl, new THREE.PlaneGeometry(3.6 * 0 + 1.2, 2.2), new THREE.MeshBasicMaterial({ color: '#e8f4ff' }), 0, 1.1, D / 2 - .02, Math.PI);   // light through the front door
  },
  cave(pl) {
    const d = pl.def, rr = rng(d.seed * 13 + 1), s = pl.scene;
    torch(pl, 3.4, 2.4, 5, '#ffb347');
    for (const c of d.rooms) {
      const X = c.cx, Z = c.cz;
      if (c.kind === 'crystals') {
        const COLS = rr.pick([['#8fe8ff', '#b9a4ff'], ['#ffb8f0', '#e2c8ff'], ['#9dffe0', '#8fe8ff']]);
        for (let k = 0; k < 9; k++) { const a = rr() * TAU, dd = rr.range(3, c.r - 1.5); cluster(pl, X + Math.cos(a) * dd, 0, Z + Math.sin(a) * dd, rr.range(1, 2.4), COLS, rr, rr.int(3, 6)); }
        const l = new THREE.PointLight(COLS[0], 1.6, c.r * 3, 1.4); l.position.set(X, c.h * .5, Z); s.add(l);
        sparkles(pl, X, 0, Z, c.r * .9, c.h * .9, 160, [...COLS, '#ffffff']);
      } else if (c.kind === 'mushrooms') {
        const caps = ['#5ad6ff', '#b07bff', '#7dffb0'];
        for (let k = 0; k < 26; k++) { const a = rr() * TAU, dd = rr.range(2, c.r - 1), x = X + Math.cos(a) * dd, z = Z + Math.sin(a) * dd, h = rr.range(.4, 1.6), col = caps[k % 3];
          add(pl, new THREE.CylinderGeometry(.08 * h + .05, .12 * h + .06, h, 8), lam('#e8e2d0'), x, h / 2, z);
          const cap = add(pl, new THREE.SphereGeometry(.35 * h + .15, 12, 6, 0, TAU, 0, Math.PI / 2), new THREE.MeshBasicMaterial({ color: col }), x, h, z); cap.scale.y = .6;
          if (k % 3 === 0) halo(pl, x, h, z, 1.5 + h, col, .35);
          if (k < 6) pl.food.push({ x, z, y: h, mesh: cap, kind: 'mushroom', r: 1.2 + h * .5 }); }
        const l = new THREE.PointLight('#8fd8ff', 1.3, c.r * 3, 1.4); l.position.set(X, 3, Z); s.add(l);
        sparkles(pl, X, 0, Z, c.r * .8, c.h * .6, 120, ['#9dffe0', '#bff4ff']);
      } else if (c.kind === 'pool') {
        const wm = new THREE.MeshBasicMaterial({ color: '#2fa8c8', transparent: true, opacity: .7 }), p = add(pl, new THREE.CircleGeometry(c.r * .55, 40), wm, X, .05, Z); p.rotation.x = -Math.PI / 2;
        const l = new THREE.PointLight('#40d0ff', 1.6, c.r * 3, 1.3); l.position.set(X, -1, Z); s.add(l); halo(pl, X, .3, Z, c.r * 1.5, '#40d0ff', .3);
        pl.anim.push(t => { wm.opacity = .6 + .1 * Math.sin(t * 1.2); l.intensity = 1.5 + .3 * Math.sin(t * .9); });
        for (let k = 0; k < 8; k++) { const a = k / 8 * TAU + rr() * .4, dd = c.r * .55 + rr.range(.5, 2); add(pl, new THREE.DodecahedronGeometry(rr.range(.4, 1.1), 0), lam('#6e6458'), X + Math.cos(a) * dd, .2, Z + Math.sin(a) * dd); }
        sparkles(pl, X, .3, Z, c.r * .5, 5, 90, ['#bff4ff', '#ffffff']);
      } else {
        // a treasure chest on a rock, glittering coins around it
        const cx = X, cz = Z;
        solid(pl, 1.4, .9, 1, lam('#7a4e2a'), cx, 0, cz); add(pl, new THREE.CylinderGeometry(.5, .5, 1.4, 12, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), lam('#8a5a32'), cx, .9, cz);
        add(pl, B(1.45, .12, 1.05), lam('#d8b24a'), cx, .45, cz); add(pl, B(.2, .25, .1), lam('#d8b24a'), cx, .8, cz + .52);
        for (let k = 0; k < 30; k++) { const a = rr() * TAU, dd = rr.range(.9, 2.5); add(pl, new THREE.CylinderGeometry(.09, .09, .03, 8), lam('#f0c84a'), cx + Math.cos(a) * dd, .02, cz + Math.sin(a) * dd).rotation.x = rr.range(-.3, .3); }
        pickupGlow(pl, cx, 1.4, cz, '#ffd86a');
        pl.pickups.push({ x: cx, z: cz, r: 2.2, give: rr.pick([['Golden crown', 'coin'], ['Big gem', 'gem'], ['Old silver cup', 'coin'], ['Glowing pearl', 'pearl']]) });
        const l = new THREE.PointLight('#ffcc70', 1.2, 22, 1.5); l.position.set(cx, 3, cz); s.add(l);
        torch(pl, X - c.r * .6, 2.4, Z, '#ffb347', false); torch(pl, X + c.r * .6, 2.4, Z, '#ffb347', false);
      }
    }
  }
};
function floorZ(pl, x, z) { let f = -1e9; for (const c of pl.cells) if (within(c, x, z)) f = Math.max(f, floorAt(c, x, z)); return f; }
let _wt = null;
function waterTex() {
  if (_wt) return _wt;
  const c = document.createElement('canvas'); c.width = 64; c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#9ab89a'; x.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 40; i++) { x.fillStyle = `rgba(255,255,255,${.1 + Math.random() * .25})`; x.fillRect(Math.random() * 64, Math.random() * 64, 2 + Math.random() * 8, 1.5); }
  _wt = new THREE.CanvasTexture(c); _wt.wrapS = _wt.wrapT = THREE.RepeatWrapping; return _wt;
}
const defOf = p => p.place === 'home' ? homeDef(p.seed) : p.place === 'cave' ? caveDef(p.seed) : PLACES[p.place];

// ---------- going in and out, and moving about inside ----------
export class Interiors {
  constructor(game) { this.g = game; this.built = {}; this.cur = null; this.portals = []; this.cool = 0; this.tooBigT = 0; this.v = new THREE.Vector3(); this.head = new THREE.Vector3(); }
  setPortals(list) { this.portals = list || []; this.built = {}; }
  // outside: walking or flying into a door, pipe, drain cover or cave mouth takes you in
  check(P, dt) {
    this.tooBigT -= dt; if ((this.cool -= dt) > 0) return;
    for (const p of this.portals) if (Math.abs(P.pos.x - p.x) < p.r && Math.abs(P.pos.z - p.z) < p.r && Math.hypot(P.pos.x - p.x, P.pos.z - p.z) < p.r && Math.abs(P.pos.y - p.y) < p.ry) {
      if (p.maxStage !== undefined && this.g.S.stage > p.maxStage) { if (this.tooBigT <= 0) { this.g.toast('You are too big to fit through this door now', 2); this.tooBigT = 4; } continue; }
      this.enter(p); return;
    }
  }
  enter(p) {
    const def = defOf(p); if (!def) return;
    const key = p.place + (p.seed ?? ''), pl = this.built[key] || (this.built[key] = buildPlace(def));
    for (const f of pl.food) f.mesh.visible = true; for (const q of pl.pickups) q.taken = false;   // the table is laid again each visit
    const sp = (def.spawns && def.spawns[p.id]) || def.spawn, g = this.g;
    this.cur = pl; this.portal = p; this.pos = new THREE.Vector3(sp.x, floorZ(pl, sp.x, sp.z), sp.z); this.vy = 0; this.yaw = sp.yaw; this.pitch = -.1; this.seen = new Set(); this.ground = true;
    g.inside = this;
    const D = g.dragon; if (D) { this.oldParent = D.g.parent; pl.scene.add(D.g); D.g.visible = true; this.hide(D, true); D.g.rotation.set(0, this.yaw, 0); }
    g.toast(p.name || def.name, 2.2);
  }
  exit(id) {
    const g = this.g, p = this.portals.find(q => q.id === id && (q.seed === undefined || q.seed === this.portal.seed)) || this.portal; this.cur = null; g.inside = null; this.cool = 2;
    const D = g.dragon; if (D) { (this.oldParent || g.scene).add(D.g); this.hide(D, false); g.applyStage(); }
    if (this.oldNear !== undefined) { g.cam.near = this.oldNear; g.cam.updateProjectionMatrix(); this.oldNear = undefined; } this.headInit = false;
    if (p) { const P = g.P; P.pos.set(p.out.x, p.out.y, p.out.z); P.vel.set(0, 0, 0); P.yaw = p.out.yaw; P.mode = p.out.air ? 'air' : 'ground'; g.camYaw = p.out.yaw; g.camPitch = .2; g.camInit = false; }
    if (g.growWait) { g.growWait = false; g.player.growUp(); }
  }
  update(dt, ctrl, keys) {
    const pl = this.cur, g = this.g, S = g.S, P = g.P; if (!pl) return;
    this.yaw -= ctrl.look.dx * .006; this.pitch = clamp(this.pitch - ctrl.look.dy * .005, -1.2, 1.2);
    if (keys.ArrowLeft) this.yaw += dt * 2.4; if (keys.ArrowRight) this.yaw -= dt * 2.4; if (keys.ArrowUp) this.pitch = Math.min(1.2, this.pitch + dt * 1.5); if (keys.ArrowDown) this.pitch = Math.max(-1.2, this.pitch - dt * 1.5);
    let mx = ctrl.mv.x, my = ctrl.mv.y; const kx = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0), ky = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0); if (kx || ky) { mx = kx; my = ky; }
    const size = P.size, run = keys.ShiftLeft || keys.ShiftRight || ctrl.dblSprint, base = (S.stage === 0 ? 3.2 : 4.6) + size * .8;
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), sp = base * (run ? 1.7 : 1) * dt;
    const dx = (fx * my - fz * mx) * sp, dz = (fz * my + fx * mx) * sp, p = this.pos, rad = .25 + .32 * size;
    this.step = .3 + .28 * size;   // how high a step the dragon can walk up
    const ok = (x, z) => { const f = this.floor(x, z, p.y); if (f === null || f > p.y + this.step || this.blocked(x, z, p.y)) return false;
      for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [.7, .7], [-.7, .7], [.7, -.7], [-.7, -.7]]) { const qx = x + ox * rad, qz = z + oz * rad; if (this.floor(qx, qz, p.y) === null || this.blocked(qx, qz, p.y)) return false; } return true; };
    if (ok(p.x + dx, p.z + dz)) { p.x += dx; p.z += dz; } else if (ok(p.x + dx, p.z)) p.x += dx; else if (ok(p.x, p.z + dz)) p.z += dz;
    // jumping and falling: land on floors, furniture tops, and bounce on beds
    const f = this.floor(p.x, p.z, p.y) ?? p.y, under = this.solidUnder(p.x, p.z, p.y);
    if (this.ground && ctrl.jumpPressed) { this.vy = 5 + size * 1.5; this.ground = false; }
    if (!this.ground) { this.vy -= 20 * dt; p.y += this.vy * dt; if (p.y <= f) { p.y = f; if (under && under.bounce && this.vy < -2) { this.vy = under.bounce * (ctrl.jumpHeld ? 1.15 : .8); g.sound && g.sound(520 + Math.random() * 80, .12, 'sine', .05); } else { this.vy = 0; this.ground = true; } } }
    else if (f < p.y - .5) { this.ground = false; this.vy = 0; } else p.y = lerp(p.y, f, 1 - Math.exp(-dt * 16));
    const ceil = this.ceil(p.x, p.z); if (ceil !== null && p.y + size * 1.2 > ceil) { p.y = Math.min(p.y, ceil - size * 1.2); if (this.vy > 0) this.vy = 0; }
    // things to find: messages, food, treasure, the crystal's power
    for (const c of pl.cells) if (c.msg && !this.seen.has(c) && within(c, p.x, p.z, 1)) { this.seen.add(c); g.toast(c.msg, 3.5); }
    for (const fd of pl.food) if (fd.mesh.visible && Math.hypot(p.x - fd.x, p.z - fd.z) < (fd.r || .7 + size * .6) && S.food < 98) {
      fd.mesh.visible = false; S.food = Math.min(100, S.food + 18); if (S.stage < 2) S.growth += 12 * GROW.meal; pl.fx.emit(fd.mesh.position, ['#ffe27a', '#ffffff'], 12, 1.5, .12, .6, 1);
      g.toast({ apple: 'Crunch! A juicy apple', bread: 'Warm bread, yum!', roast: 'A tasty roast!', cheese: 'Cheese! Delicious', grapes: 'Sweet grapes', mushroom: 'The glowing mushroom tastes like honey' }[fd.kind] || 'Yum!', 1.6); g.sound && g.sound(660, .1, 'sine', .05); }
    for (const q of pl.pickups) if (!q.taken && Math.hypot(p.x - q.x, p.z - q.z) < q.r + size * .5) {
      if (P.carry.filter(i => !i.quest).length >= 3) { if (!q.full) { g.toast('Your claws are full. Take your treasures to your nest first.', 2.5); q.full = true; } continue; }
      q.taken = true; P.carry.push({ name: q.give[0], kind: q.give[1] }); g.toast(`You found a ${q.give[0].toLowerCase()}! Take it to your nest.`, 3); pl.fx.emit(new THREE.Vector3(q.x, 1.2, q.z), ['#ffd86a', '#ffffff'], 40, 3, .2, 1.2, 1); }
    if (pl.crystal && !g.save.powers.includes('crystal') && Math.hypot(p.x - pl.crystal.x, p.z - pl.crystal.z) < pl.crystal.r) {
      g.save.powers.push('crystal'); g.save.power = 'crystal'; g.saveNow && g.saveNow();
      pl.fx.emit(new THREE.Vector3(pl.crystal.x, pl.crystal.y + 3, pl.crystal.z), ['#bff4ff', '#e2c8ff', '#ffffff'], 140, 6, .4, 2, -.5);
      g.toast('The sacred crystal glows... you can breathe Crystal now!', 4); [784, 988, 1175].forEach((fq, i) => setTimeout(() => g.sound && g.sound(fq, .25, 'sine', .06), i * 160)); }
    // the dragon's body walks along under the camera; its head is hidden so the view is clear
    const D = g.dragon, hs = Math.hypot(dx, dz) / dt;
    if (D) {
      D.g.position.copy(p); D.g.rotation.set(0, this.yaw, 0); D.g.scale.setScalar(size); D.back = my < -.3; D.want = 0;
      const breathing = !!(ctrl.tBreath || keys.KeyF); D.breathing = breathing;
      g.animDragon(D, dt, this.ground ? 'ground' : 'air', hs, false, size / SIZE_K);
      this.hide(D, true);
      D.g.updateMatrixWorld(true); this.eyeBone(D).getWorldPosition(this.v);
      if (!this.headInit) { this.head.copy(this.v); this.headInit = true; } else this.head.lerp(this.v, 1 - Math.exp(-dt * 12));
      if (breathing && (this.breathT = (this.breathT || 0) - dt) <= 0) {
        this.breathT = .045; const pw = g.save.power || 'puff', def = POWERS[pw], cp = Math.cos(this.pitch);
        const dir = new THREE.Vector3(fx * cp, Math.sin(this.pitch), fz * cp), m = this.head.clone().addScaledVector(dir, 1.1 * size).add(new THREE.Vector3(0, -.2 * size, 0));
        pl.fx.emit(m, def.color, 2, 1.2, .12 + size * .1, .5, pw === 'water' ? 6 : pw === 'ice' ? 1 : -1.5, dir.multiplyScalar(def.range * 1.3), 1.8);
        S.food = Math.max(0, S.food - dt * .4);
      }
    }
    pl.fx.update(dt, innerHeight * .866);
    for (const e of pl.def.exits) if (Math.hypot(p.x - e.x, p.z - e.z) < e.r) { this.exit(e.portal); return; }
    for (const a of pl.anim) a(g.T, dt);
    // hunger and growing up go on inside too; growing up waits until you are back outside
    g.player.survival(dt);
  }
  // the neck from its middle on (with the head) is tucked away, and the view is from there: you see your chest, legs and wings
  neckBone(D) { return D.B && (D.B.neck_03 || D.B.neck_02); }
  eyeBone(D) { return this.neckBone(D) || D.head || D.headInner; }
  hide(D, on) { const n = this.neckBone(D); if (n) n.scale.setScalar(on ? .001 : 1); else D.headInner.scale.setScalar(on ? .001 : 1); }
  floor(x, z, y = this.pos.y) {
    let f = null;
    for (const c of this.cur.cells) if (within(c, x, z)) { const v = floorAt(c, x, z); if (f === null || (v > f && v <= y + Math.max(.7, this.step || 0))) f = v; }
    if (f === null) return null;
    for (const s of this.cur.solids) if (this.inSolid(s, x, z) && s.top <= y + (this.step || .45) && s.top > f) f = s.top;
    return f;
  }
  ceil(x, z) { let c0 = null; for (const c of this.cur.cells) if (within(c, x, z)) { const v = floorAt(c, x, z) + c.h; c0 = c0 === null ? v : Math.max(c0, v); } return c0; }
  inSolid(s, x, z) { return s.round ? Math.hypot(x - (s.x0 + s.x1) / 2, z - (s.z0 + s.z1) / 2) < s.round : x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1; }
  blocked(x, z, y) { for (const s of this.cur.solids) if (this.inSolid(s, x, z) && s.top > y + (this.step || .45)) return true; return false; }
  solidUnder(x, z, y) { for (const s of this.cur.solids) if (this.inSolid(s, x, z) && Math.abs(s.top - y) < .3) return s; return null; }
  render(renderer, cam) {
    const p = this.pos, size = this.g.P.size, h = this.head, ok = this.headInit && Math.abs(h.y - p.y) < 8;
    const ex = ok ? h.x : p.x, ey = ok ? h.y + .12 * size : p.y + 1.1 * size, ez = ok ? h.z : p.z;
    cam.position.set(ex, ey, ez);
    const cp = Math.cos(this.pitch); cam.lookAt(ex + Math.sin(this.yaw) * cp, ey + Math.sin(this.pitch), ez + Math.cos(this.yaw) * cp);
    if (this.oldNear === undefined) this.oldNear = cam.near;
    if (cam.fov !== 75 || cam.near > .05) { cam.fov = 75; cam.near = .05; cam.updateProjectionMatrix(); }
    renderer.render(this.cur.scene, cam);
  }
}
