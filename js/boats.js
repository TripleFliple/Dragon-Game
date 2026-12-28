// Boats: little sailing boats that cruise along the coast, and great galleons with a crew.  Every boat is solid: a dragon
// bumps into the hull, can land on deck, walk about and be carried along.  At the wheel of a galleon it can take over
// and steer.  Boats always keep to deep water and stop before the shore.
// In a boat's own space: +z is the bow, x is sideways, y = 0 is the water line.

import { TAU, clamp, lerp, angLerp, rng, personName, smooth } from './core.js';
import { mergePieces } from './models.js';
import { dressUp } from './wardrobe.js';
import { Shell } from './caves.js';
const THREE = window.THREE, C3 = h => new THREE.Color(h);
const B1 = new THREE.BoxGeometry(1, 1, 1), CY = (a, b, n = 10) => new THREE.CylinderGeometry(a, b, 1, n), BALL = new THREE.SphereGeometry(1, 14, 10);

// ---------- the galleon: hull shape ----------
const L0 = -29, L1 = 29, HALF = 8.2, S_ = z => (z - L0) / (L1 - L0);
const bhalf = z => { const s = S_(z); return HALF * (s < .42 ? lerp(.74, 1, smooth(0, .42, s)) : Math.pow(Math.max(0, 1 - Math.pow((s - .42) / .58, 2.5)), .72)); };   // half width at deck height
const railY = z => 6.5 + 4.1 * (1 - smooth(-15.5, -11.5, z)) + 1.7 * smooth(15, 20, z) + .9 * Math.pow(Math.abs(S_(z) - .45) * 2, 2);
const Q_Y = 9.1, M_Y = 5.3, F_Y = 6.7;       // quarter deck, main deck, fore deck
const STAIR = [-13.4, -5.6], FSTAIR = [14, 17.4];
export function galleonFloor(x, z) {          // height of the deck at a point (null: outside the ship)
  if (z < L0 + .4 || z > L1 - 1.4 || Math.abs(x) > bhalf(z) - .25) return null;
  if (z < STAIR[0]) return Q_Y; if (z < STAIR[1] && Math.abs(x) < 3.4) return lerp(Q_Y, M_Y, (z - STAIR[0]) / (STAIR[1] - STAIR[0]));
  if (z > FSTAIR[1]) return F_Y; if (z > FSTAIR[0]) return lerp(M_Y, F_Y, (z - FSTAIR[0]) / (FSTAIR[1] - FSTAIR[0])); return M_Y;
}
const MASTS = [[14.5, 33, .62], [-1.5, 39, .72], [-19.5, 29, .55]];
function galleonHull() {
  const S = new Shell(21), c = new THREE.Color(), n = 64, KEEL = -4.2, wood = ['#8a5a34', '#7c4f2c', '#94633b', '#83552f'], CREAM = '#e9dcc0', RED = '#8e2a26', DARK = '#4a2e1b', GOLD = '#e0ac3c';
  const section = (z, v) => { const top = railY(z), y = lerp(KEEL, top, v), s = S_(z), bow = smooth(.72, 1, s), w = bhalf(z), belly = Math.pow(clamp((y - KEEL) / (M_Y - KEEL), 0, 1), lerp(.36, .62, bow)), tuck = 1 - .13 * smooth(M_Y, top + 2, y), stern = s < .1 ? lerp(.55, 1, smooth(0, .1, s) + (1 - smooth(0, .1, s)) * clamp((y + 3) / 6, 0, 1)) : 1; return [w * belly * tuck * Math.min(1, stern), y, z + bow * (y - 1) * .42]; };
  // planks: each row its own strip so the seams stay sharp
  const rows = 26; for (const side of [1, -1]) for (let j = 0; j < rows; j++) for (const part of [0, 1]) S.grid(n, 1, (i, q) => {
    const z = lerp(L0, L1, i / n), v0 = j / rows, v1 = (j + 1) / rows, v = part ? lerp(v1 - .006, v1, q) : lerp(v0, v1 - .006, q), p = section(z, v), y = p[1], ym = lerp(KEEL, railY(z), (j + .5) / rows), rel = railY(z) - ym;
    const hex = ym < .55 ? CREAM : rel < .5 ? GOLD : rel < 1.05 ? DARK : ym > .55 && ym < 1.1 ? RED : rel > 2.1 && rel < 2.75 ? RED : wood[(j * 7) % 4]; c.set(hex); if (part) c.multiplyScalar(.55); else if (ym > .55 && rel > 1.05) c.multiplyScalar(.94 + .12 * ((Math.floor(i / 5 + j * 1.7) * 7919) % 10) / 10);
    if (y < 1.4 && y > .2) c.multiplyScalar(.9); return [side * (p[0] + (part ? -.03 : rel < .5 ? .14 : 0)), y, p[2], c]; });
  // inside of the rails, and a cap rail
  for (const side of [1, -1]) { S.grid(n, 3, (i, j) => { const z = lerp(L0, L1 - .6, i / n), f = galleonFloor(0, z) ?? F_Y, fl = z < STAIR[1] && z > STAIR[0] ? M_Y : f, y = lerp(fl - .1, railY(z), j / 3), w = Math.max(.05, bhalf(z) * (1 - .13 * smooth(M_Y, railY(z) + 2, y)) - .28), bow = smooth(.72, 1, S_(z)); c.set(j === 3 ? DARK : '#9a6b42').multiplyScalar(j ? 1 : .75); return [side * w, y, z + bow * (y - 1) * .42, c]; }); S.grid(n, 2, (i, j) => { const z = lerp(L0, L1 - .3, i / n), y = railY(z) + .1, w = Math.max(.05, bhalf(z) * .92 + lerp(-.42, .28, j / 2)), bow = smooth(.72, 1, S_(z)); c.set(j === 1 ? '#f2c75c' : GOLD); return [side * w, y + (j === 1 ? .1 : 0), z + bow * (y - 1) * .42, c]; }); }
  // decks of long planks
  const deck = (z0, z1, y, x0 = -99, x1 = 99) => { const m = Math.round((z1 - z0) / 1.2); for (let k = 0; k < 17; k++) for (const part of [0, 1]) S.grid(m, 1, (i, q) => { const z = lerp(z0, z1, i / m), w = bhalf(z) - .2, u0 = (k / 17 - .5) * 2 * HALF, u1 = ((k + 1) / 17 - .5) * 2 * HALF, u = clamp(part ? lerp(u1 - .07, u1, q) : lerp(u0, u1 - .07, q), Math.max(-w, x0), Math.min(w, x1)); c.set(['#c79a62', '#bd8f58', '#cfa46c'][k % 3]).multiplyScalar(part ? .5 : .93 + .1 * ((k * 13 + Math.floor(i / 4) * 7) % 5) / 5); return [u, typeof y === 'function' ? y(z) : y, z, c]; }); };
  deck(L0, STAIR[0], Q_Y); deck(STAIR[0] - .1, FSTAIR[0], M_Y); deck(FSTAIR[0], FSTAIR[1], z => galleonFloor(0, z)); deck(FSTAIR[1], L1 - 1.2, F_Y);
  const P = [], put = (g, col, p, s, r) => P.push({ g, c: col, p, s, r });
  // broad steps down from the wheel, with rails
  for (let k = 0; k < 11; k++) { const t = (k + .5) / 11, z = lerp(STAIR[0], STAIR[1], t), y = lerp(Q_Y, M_Y, t) - .18; put(B1, k % 2 ? '#c08f58' : '#ad7d4a', [0, (y + M_Y) / 2, z], [6.8, Math.max(.1, y - M_Y), (STAIR[1] - STAIR[0]) / 11]); }
  for (const sd of [-1, 1]) { put(B1, '#6b4327', [sd * 3.55, (Q_Y + M_Y) / 2 + .7, (STAIR[0] + STAIR[1]) / 2], [.2, .22, 8.8], [Math.atan2(Q_Y - M_Y, STAIR[1] - STAIR[0]), 0, 0]); for (let k = 0; k < 6; k++) { const t = k / 5, z = lerp(STAIR[0], STAIR[1], t), y = lerp(Q_Y, M_Y, t); put(CY(.1, .13, 7), GOLD, [sd * 3.55, y + .4, z], [1, .95, 1]); }
    put(B1, '#7c4f2c', [sd * 5.7, (Q_Y + M_Y) / 2 - .1, STAIR[0] + .1], [4.3, Q_Y - M_Y, .25]); put(B1, '#ffd98a', [sd * 5.6, M_Y + 2.1, STAIR[0] + .26], [1.3, 1.2, .06]); put(B1, GOLD, [sd * 5.6, M_Y + 2.1, STAIR[0] + .24], [1.6, 1.5, .06]); put(B1, GOLD, [sd * 5.6, M_Y + 2.1, STAIR[0] + .3], [.08, 1.3, .05]); for (let k = 0; k < 6; k++) put(CY(.09, .12, 7), GOLD, [sd * (3.9 + k * .75), Q_Y + .45, STAIR[0] - .1], [1, .9, 1]); put(B1, '#6b4327', [sd * 5.75, Q_Y + .95, STAIR[0] - .1], [4.4, .16, .26]); }
  // gun ports: red lids with gold frames
  for (const side of [1, -1]) for (let k = 0; k < 8; k++) { const z = -11.5 + k * 3.7; const v = clamp((3 - KEEL) / (railY(z) - KEEL), 0, 1), p = section(z, v), q = section(z + .5, v), yaw = Math.atan2(-(q[0] - p[0]) * side, q[2] - p[2]); put(B1, GOLD, [side * (p[0] + .02), 3, p[2]], [.2, 1.3, 1.4], [0, -yaw * 1, 0]); put(B1, '#b3271f', [side * (p[0] + .08), 3, p[2]], [.2, 1, 1.1], [0, -yaw, 0]); put(CY(.2, .24, 10), '#3b3b40', [side * (p[0] + .5), 3, p[2]], [1, 1.1, 1], [0, 0, Math.PI / 2]); }
  // the stern: a carved back with glowing windows, gold and lanterns
  { const w = bhalf(L0) * .97; S.grid(16, 16, (i, j) => { const v = j / 16, y = lerp(KEEL, railY(L0) + 1.5 * Math.sin(i / 16 * Math.PI) * v, v), p = section(L0, clamp((y - KEEL) / (railY(L0) - KEEL), 0, 1)); c.set(j < 5 ? CREAM : j % 4 === 1 ? RED : wood[j % 4]); return [lerp(-p[0], p[0], i / 16), y, L0 - .05 - .35 * smooth(3, 9, y), c]; });
    for (const [y, m, k] of [[4.4, 5, 1], [7.5, 5, 1.1]]) for (let q = 0; q < m; q++) { const x = (q - (m - 1) / 2) * w * .36; put(B1, GOLD, [x, y, L0 - .42], [1.55 * k, 1.9 * k, .14]); put(B1, '#ffdf94', [x, y, L0 - .5], [1.2 * k, 1.5 * k, .1]); put(B1, GOLD, [x, y, L0 - .55], [.09, 1.6 * k, .08]); put(B1, GOLD, [x, y, L0 - .55], [1.25 * k, .09, .08]); }
    for (const y of [2.7, 6, 9.2]) put(B1, GOLD, [0, y, L0 - .4], [w * 1.95, .3, .5]); for (let k = 0; k < 9; k++) { const u = (k / 8 - .5) * 2; put(BALL, k % 2 ? '#f2c75c' : GOLD, [u * w * .8, 10.6 + 1.3 * (1 - u * u), L0 - .3], [.55, .55 + .4 * (1 - u * u), .3]); }
    for (const x of [-w * .72, 0, w * .72]) { const y = 12.1 + (x ? 0 : 1); put(CY(.09, .12, 7), GOLD, [x, y - .8, L0 - .3], [1, 1.8, 1]); put(CY(.42, .3, 8), '#ffe6a6', [x, y + .5, L0 - .3], [1, .95, 1]); put(new THREE.ConeGeometry(.55, .6, 8), GOLD, [x, y + 1.25, L0 - .3], 1); put(CY(.48, .48, 8), GOLD, [x, y, L0 - .3], [1, .14, 1]); }
    for (const sd of [-1, 1]) for (let k = 0; k < 4; k++) put(BALL, GOLD, [sd * w * .98, 3.6 + k * 1.9, L0 - .2], [.35, .75, .5]); }
  // golden lion under the bowsprit
  { const y = 6.4, z = L1 + 3.6, G2 = '#f3c960'; put(BALL, GOLD, [0, y - 1.4, z - 1.3], [.85, 1.9, 1.05], [.55, 0, 0]); for (let k = 0; k < 13; k++) { const a = k / 13 * TAU; put(BALL, k % 2 ? '#c98f28' : GOLD, [Math.sin(a) * .95, y + .45 + Math.cos(a) * .95, z - .05], [.42, .42, .5]); } put(BALL, G2, [0, y + .45, z + .25], [.88, .86, .8]); put(BALL, G2, [0, y + .15, z + .95], [.5, .38, .48]); put(BALL, '#5a3410', [0, y + .33, z + 1.4], [.17, .12, .1]); for (const sd of [-1, 1]) { put(BALL, '#2b1a08', [sd * .34, y + .68, z + .95], [.11, .13, .09]); put(BALL, GOLD, [sd * .62, y + 1.2, z + .1], [.26, .3, .16]); put(BALL, G2, [sd * .62, y - 1.7, z + .15], [.3, .34, .9], [-.35, 0, 0]); } }
  // masts, yards, crow's nests, bowsprit
  for (const [z, h, k] of MASTS) { const y0 = galleonFloor(0, z); put(CY(k * .55, k, 14), '#a8743f', [0, y0 + h / 2 - .5, z], [1, h + 1, 1]); for (let q = 0; q < 5; q++) put(CY(k * 1.08, k * 1.08, 14), '#5f3d22', [0, y0 + 2 + q * h * .16, z], [1, .22, 1]); put(BALL, GOLD, [0, y0 + h + .4, z], [.42, .42, .42]); if (z > -10) { const y = y0 + h * .69; put(CY(1.6, 1.15, 14), '#7c4f2c', [0, y, z], [1, 1.2, 1]); put(CY(1.75, 1.75, 14), GOLD, [0, y + .65, z], [1, .16, 1]); } }
  const yard = (z, y, w, r = 0) => put(CY(.2, .2, 9), '#8a5a30', [0, y, z], [1, w, 1], [0, 0, Math.PI / 2]);
  put(CY(.28, .5, 10), '#a8743f', [0, 10.6, L1 + 5.6], [1, 17, 1], [Math.PI / 2 - .38, 0, 0]);
  // the wheel, hatches, barrels, coiled rope
  { const z = -23.5, y = Q_Y + 1.75; put(B1, '#6b4327', [0, Q_Y + .8, z - .25], [.7, 1.6, .5]); put(new THREE.TorusGeometry(1.15, .12, 8, 26), '#9a6334', [0, y + .3, z + .12], 1); put(new THREE.TorusGeometry(.45, .1, 8, 18), GOLD, [0, y + .3, z + .12], 1); for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; put(CY(.06, .08, 6), '#b87b43', [Math.sin(a) * .85, y + .3 + Math.cos(a) * .85, z + .12], [1, 1.7, 1], [0, 0, -a]); } }
  put(B1, '#6b4327', [0, M_Y + .15, 5.6], [4.4, .3, 4.4]); for (let k = 0; k < 6; k++) { put(B1, '#3a2414', [-1.75 + k * .7, M_Y + .32, 5.6], [.3, .1, 3.9]); }
  for (const [x, z] of [[6.1, 4], [6.2, 5.5], [-6.2, 8.2], [-6, 0], [5.4, -11.5], [-5.3, -11.8]]) { const y = M_Y; put(CY(.62, .55, 12), '#9a6334', [x, y + .4, z], [1, .8, 1]); put(CY(.55, .62, 12), '#9a6334', [x, y + 1.15, z], [1, .7, 1]); for (const q of [.25, .78, 1.3]) put(CY(.65, .65, 12), '#5b5b60', [x, y + q, z], [1, .09, 1]); }
  for (const [x, z] of [[-6.3, 3.5], [4.3, 20]]) for (let k = 0; k < 3; k++) put(new THREE.TorusGeometry(.62 - k * .07, .13, 6, 18), '#d9c08a', [x, (galleonFloor(0, z)) + .13 + k * .2, z], 1, [Math.PI / 2, 0, 0]);
  // ---- sails: billowing, sewn from cloth panels
  const W = new Shell(31), sail = (z, yTop, yBot, wTop, wBot, puff) => { const nx = 20, ny = 10; W.grid(nx, ny, (i, j) => { const u = i / nx * 2 - 1, v = j / ny, w = lerp(wBot, wTop, v), bell = (1 - Math.pow(Math.abs(u), 2.4)) * Math.sin(clamp(v * .92 + .08, 0, 1) * Math.PI * .96); c.set('#f7f0df').multiplyScalar((Math.abs(((u + 1) * 4) % 1 - .5) > .4 ? .9 : 1) * (.86 + .14 * bell) * (j % 5 === 0 ? .93 : 1)); return [u * w, lerp(yBot, yTop, v) + (v < .01 ? .9 * (1 - u * u) : 0), z + .4 + puff * bell, c]; }); yard(z + .25, yTop + .12, wTop * 2.12); };
  sail(14.5, 21, 11.4, 8.6, 9.6, 3.4); sail(14.5, 30, 21.7, 6.4, 8.2, 2.9); sail(14.5, 36.4, 30.6, 4, 6, 2);
  sail(-1.5, 23, 12.2, 9.8, 10.8, 3.9); sail(-1.5, 33.4, 23.8, 7.4, 9.4, 3.3); sail(-1.5, 40.6, 34.1, 4.6, 7, 2.3);
  const tri = (A, B, D, puff) => W.grid(12, 12, (i, j) => { const a = i / 12, b = j / 12 * (1 - a), k = 1 - a - b, bell = 27 * a * b * k; c.set('#f7f0df').multiplyScalar((Math.abs((a * 6) % 1 - .5) > .4 ? .9 : 1) * (.9 + .1 * bell)); return [A[0] * k + B[0] * a + D[0] * b + puff * bell, A[1] * k + B[1] * a + D[1] * b, A[2] * k + B[2] * a + D[2] * b, c]; });
  tri([.2, 13.2, -29], [.2, 34, -14.4], [.2, 12.6, -14.5], 1.8); put(CY(.16, .2, 8), '#8a5a30', [0, 23.6, -21.8], [1, 27, 1], [.61, 0, 0]); tri([.1, 13.5, 42.2], [.1, 33.5, 15.6], [.1, 11.4, 24], 1.5); tri([.1, 12.4, 38], [.1, 25, 15.8], [.1, 10.4, 21], 1.3);
  // pennants
  const flags = []; MASTS.forEach(([z, h], k) => { const y = galleonFloor(0, z) + h + .2; W.grid(10, 1, (i, j) => { const t = i / 10; c.set(k === 1 ? '#c22f2a' : '#2f6fb8').multiplyScalar(.85 + .2 * Math.sin(t * 9)); return [Math.sin(t * 7) * .28 * t, y - .1 + (j - .5) * 1.3 * (1 - t * .8), z - t * 5, c]; }); });
  // ---- ropes
  const R = [], ln = (a, b) => R.push(...a, ...b); MASTS.forEach(([z, h, k], m) => { const y0 = galleonFloor(0, z), top = y0 + h * (m === 2 ? .8 : .69); for (const sd of [-1, 1]) { const F = []; for (let q = 0; q < 6; q++) { const zz = z - 3.4 + q * 1.05, b = [sd * (bhalf(zz) * .93), railY(zz), zz], t = [sd * .5, top, z]; ln(b, t); F.push([b, t]); } for (let q = 1; q < 12; q++) { const t = q / 13; for (let e = 0; e < 5; e++) ln(F[e][0].map((v, i) => lerp(v, F[e][1][i], t)), F[e + 1][0].map((v, i) => lerp(v, F[e + 1][1][i], t))); } } }); ln([0, 16.4, 43], [0, 39, 14.5]); ln([0, 39, 14.5], [0, 43, -1.5]); ln([0, 43, -1.5], [0, 37, -19.5]); ln([0, 37, -19.5], [0, 12, L0]);
  const rope = new THREE.BufferGeometry(); rope.setAttribute('position', new THREE.Float32BufferAttribute(R, 3));
  return { solid: [S.geo(), mergePieces(P)], sail: W.geo(), rope };
}
// ---------- the little sailing boat ----------
const SL0 = -4.6, SL1 = 5.2, sHalf = z => 1.75 * (z < 0 ? lerp(.74, 1, smooth(SL0, 0, z)) : Math.pow(Math.max(0, 1 - Math.pow(z / SL1, 2.2)), .8)), sTop = z => 1.15 + .5 * smooth(0, SL1, z) + .12 * smooth(0, SL0, z);
function sailboat(hull, flag) {
  const S = new Shell(41), c = new THREE.Color(), HC = C3(hull), dk = C3(hull).multiplyScalar(.7);
  const sec = (z, v) => { const y = lerp(-.85, sTop(z), v), bow = smooth(1.5, SL1, z); return [sHalf(z) * Math.pow(v, lerp(.42, .75, bow)), y, z + bow * (y - .3) * .45]; };
  for (const sd of [1, -1]) for (let j = 0; j < 9; j++) for (const part of [0, 1]) S.grid(30, 1, (i, q) => { const z = lerp(SL0, SL1, i / 30), v0 = j / 9, v1 = (j + 1) / 9, v = part ? lerp(v1 - .012, v1, q) : lerp(v0, v1 - .012, q), p = sec(z, v); c.copy(j < 3 ? C3('#f1ead8') : j === 8 ? C3('#a56a38') : j === 3 ? C3('#c8553d') : HC); if (part) c.multiplyScalar(.65); return [sd * (p[0] + (j === 8 ? .06 : 0)), p[1], p[2], c]; });
  S.grid(8, 8, (i, j) => { const v = j / 8, p = sec(SL0, v); c.copy(j < 3 ? C3('#f1ead8') : HC); return [lerp(-p[0], p[0], i / 8), p[1], SL0 - .02, c]; });
  for (const sd of [1, -1]) { S.grid(30, 2, (i, j) => { const z = lerp(SL0, SL1 - .15, i / 30), bow = smooth(1.5, SL1, z), y = j ? lerp(.42, sTop(z), j / 2) : .42, w = Math.max(.02, sec(z, (y + .85) / (sTop(z) + .85))[0] - .12); c.set(j === 2 ? '#c08a4e' : '#b27a43').multiplyScalar(j ? 1 : .7); return [sd * w, y, z + bow * (y - .3) * .45, c]; }); S.grid(30, 1, (i, j) => { const z = lerp(SL0 - .05, SL1, i / 30), bow = smooth(1.5, SL1, z), y = sTop(z) + .04; c.set('#c98f52'); return [sd * Math.max(.02, sHalf(z) + (j ? .13 : -.2)), y, z + bow * (y - .3) * .45, c]; }); }
  for (let k = 0; k < 7; k++) S.grid(16, 1, (i, q) => { const z = lerp(SL0, SL1 - .5, i / 16), w = Math.max(.02, sec(z, 1.3 / (sTop(z) + .85))[0] - .1), u = clamp(lerp(-1.7 + k * .486, -1.7 + (k + .95) * .486, q), -w, w); c.set(k % 2 ? '#c69a62' : '#b98b54'); return [u, .45, z, c]; });
  S.grid(12, 4, (i, j) => { const z = lerp(2.3, SL1 - .1, i / 12), w = Math.max(.02, sHalf(z) - .06), u = lerp(-w, w, j / 4), bow = smooth(1.5, SL1, z), y = sTop(z) - .02; c.set(j % 2 ? '#bd8c52' : '#a9763f'); return [u, y, z + bow * (y - .3) * .45, c]; });
  const P = [], put = (g, col, p, s, r) => P.push({ g, c: col, p, s, r }); for (const [z, w] of [[-3.2, 2.2], [-.9, 2.7]]) put(B1, '#a9763f', [0, .92, z], [w, .13, .6]);
  put(CY(.09, .13, 10), '#b27a43', [0, 5.4, 1.35], [1, 10, 1]); put(CY(.08, .08, 8), '#9a6334', [0, 2.35, -1.55], [1, 5.8, 1], [Math.PI / 2 - .03, 0, 0]); put(BALL, '#e3b23c', [0, 10.5, 1.35], [.15, .15, .15]); put(B1, '#9a6334', [0, .45, SL0 - .12], [.12, 1.7, .5]); put(CY(.05, .05, 6), '#9a6334', [0, 1.45, SL0 + .75], [1, 1.6, 1], [Math.PI / 2 - .12, 0, 0]);
  const W = new Shell(8); W.grid(14, 18, (i, j) => { const v = j / 18, u = i / 14, ch = 5.5 * Math.pow(1 - v, .62) + .25, bell = Math.sin(u * Math.PI) * Math.sin(Math.min(1, v + .12) * Math.PI * .9), bat = j % 3 === 0; c.set('#f8efd9').multiplyScalar(bat ? .8 : .95 + .05 * bell); return [bell * .8, 2.5 + v * 7.7, 1.2 - u * ch, c]; });
  W.grid(10, 10, (i, j) => { const a = i / 10, b = j / 10 * (1 - a), k = 1 - a - b, bell = 27 * a * b * k; c.set('#fff8e8').multiplyScalar(.92 + .08 * bell); return [bell * .45, 1.9 * k + 9 * a + 2.1 * b, 5.7 * k + 1.5 * a + 1.75 * b, c]; }); W.grid(6, 1, (i, j) => { const t = i / 6; c.set(flag); return [Math.sin(t * 6) * .12 * t, 10.5 + (j - .5) * .55 * (1 - t * .85), 1.3 - t * 1.6, c]; });
  return { solid: [S.geo(), mergePieces(P)], sail: W.geo() };
}

// ---------- all the boats ----------
export class Boats {
  constructor(game) {
    const g = this.g = game, w = game.world, r = rng(w.seed * 733 + 29); this.list = []; this.on = null; this.driving = null; this.v = new THREE.Vector3(); this.wake = 0;
    const solid = () => new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), sailM = () => new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissive: '#2a2720', color: '#d6d2c6' }), ropeM = new THREE.LineBasicMaterial({ color: '#5a4430', transparent: true, opacity: .75 }), big = galleonHull(), hullM = solid();
    const small = [['#2f9c97', '#e0a020'], ['#2f9c97', '#c22f2a'], ['#3f78b8', '#ffd23f'], ['#c8553d', '#2f6fb8']].map(a => sailboat(...a));
    const S = w.sites, C = S.seaCity, homes = [...S.cities, ...S.villages], free = (x, z, m) => this.list.every(b => Math.hypot(b.x - x, b.z - z) > m) && (!C || Math.hypot(C.x - x, C.z - z) > 130);
    const add = (type, x, z, i) => {
      const grp = new THREE.Group(), G = type === 'big' ? big : small[i % 4]; for (const q of G.solid) grp.add(new THREE.Mesh(q, hullM)); const sm = sailM(), sail = new THREE.Mesh(G.sail, sm); grp.add(sail); if (G.rope) grp.add(new THREE.LineSegments(G.rope, ropeM)); grp.rotation.order = 'YXZ'; g.scene.add(grp);
      const b = { type, x, z, y: 0, yaw: r() * TAU, sp: 0, want: 0, rate: 0, grp, sm, R: type === 'big' ? 31 : 5.4, cruise: type === 'big' ? 5.5 : r.range(3.2, 4.6), hx: x, hz: z, i: this.list.length, seed: r() * 20, think: r(), head: 0, dip: 0, crew: [], name: type === 'big' ? ['The Golden Lion', 'The Sea Star', 'The Merry Whale', 'The Brave Pearl'][i % 4] : ['Minnow', 'Teal', 'Bubbles', 'Skipper', 'Daisy', 'Puffin', 'Sprat', 'Dolly', 'Wren', 'Pip'][i % 10] }; b.head = b.yaw; this.list.push(b);
      // people: a captain and crew on the galleon, one or two sailors in a little boat
      const spots = type === 'big' ? [[1.9, -23, 'captain'], [5.6, 1], [-5.4, 6], [4.6, 11], [-2.5, 21], [-5.2, -17]] : [[0, -3.15, 'sailor', true], ...(r() < .45 ? [[.35, -.85, 'sailor', true]] : [])];
      spots.forEach(([lx, lz, role, sit], k) => { const h = { id: 'boat' + b.i + '-' + k, name: personName ? personName(r) : 'Sam', role: role || 'crew', s: { name: b.name, kind: 'boat', x, z, r: 30 }, look: null, x, y: 1, z, yaw: 0, state: 'idle', walk: 0, speed: 1.3, boat: b, lx, lz, hx: lx, hz: lz, ly: k * 1.9, sit: !!sit, t: r() * 5 }; Object.assign(h, sailor(h, r, role)); b.crew.push(h); g.humans.list.push(h); });
    };
    for (let t = 0; t < 4000 && this.list.length < 3; t++) { const a = r() * TAU, d = r.range(300, 1150), x = Math.cos(a) * d, z = Math.sin(a) * d; if (this.room(x, z, 75, 9) && free(x, z, 500) && homes.some(h => Math.hypot(h.x - x, h.z - z) < 520)) add('big', x, z, this.list.length); }
    for (let t = 0; t < 2500 && !this.list.length; t++) { const a = r() * TAU, d = r.range(200, 1250), x = Math.cos(a) * d, z = Math.sin(a) * d; if (this.room(x, z, 60, 7)) add('big', x, z, 0); }
    let k = 0; for (let t = 0; t < 6000 && k < 11; t++) { const h = homes[Math.floor(r() * homes.length)], a = r() * TAU, d = h.r + r.range(30, 260), x = h.x + Math.cos(a) * d, z = h.z + Math.sin(a) * d; if (Math.hypot(x, z) < 1300 && this.room(x, z, 26, 3.2) && free(x, z, 85)) add('small', x, z, k++); }
  }
  depth(x, z) { const w = this.g.world, L = w.waterAt(x, z); return Math.abs(x) > w.half - 4 || Math.abs(z) > w.half - 4 || Math.abs(L) > .4 ? -5 : L - w.heightAt(x, z); }     // only the sea, never rivers or lakes higher up
  room(x, z, R, need) { for (const d of [0, .5, 1]) for (let k = 0; k < (d ? 10 : 1); k++) if (this.depth(x + Math.cos(k * .628) * R * d, z + Math.sin(k * .628) * R * d) < need) return false; return true; }
  // how far a boat can go on a heading before the water gets shallow, the storm begins, or another boat is in the way
  clear(b, yaw, max) {
    const big = b.type === 'big', need = big ? 6 : 2.4, half = big ? 9 : 2.4, s = Math.sin(yaw), c = Math.cos(yaw), st = big ? 7 : 3.5, C = this.g.world.sites.seaCity; for (let d = b.R * .6; d <= max; d += st) for (const o of [-half, 0, half]) { const x = b.x + s * d + c * o, z = b.z + c * d - s * o; if (this.depth(x, z) < need || Math.hypot(x, z) > 1375) return Math.max(0, d - b.R); }
    for (const q of this.list) if (q !== b) { const dx = q.x - b.x, dz = q.z - b.z, al = dx * s + dz * c, ac = Math.abs(dx * c - dz * s); if (al > 0 && al < max + q.R && ac < half + q.R * .7) return Math.max(0, al - b.R - q.R * .8 - 4); } return max;
  }
  sail(b, dt) {
    const big = b.type === 'big', drive = this.driving === b, look = big ? 75 : 30; b.think -= dt;
    if (drive) {
      const g = this.g, k = g.keys, cx = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0) || g.ctrl.mv.x, cy = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0) || g.ctrl.mv.y;
      b.rate = lerp(b.rate, -cx * .34 * (.45 + .55 * clamp(Math.abs(b.sp) / 8, 0, 1)) * (b.sp < -.2 ? -1 : 1), 1 - Math.exp(-dt * 1.6)); let want = cy > .15 ? 17 * cy : cy < -.15 ? 5 * cy : 0; const ahead = want >= 0 ? this.clear(b, b.yaw, 60) : this.clear(b, b.yaw + Math.PI, 40), cap = Math.sqrt(Math.max(0, ahead - 2) * 5); if (Math.abs(want) > cap) { want = Math.sign(want) * cap; if (cap < 2.5 && Math.abs(cy) > .15) g.hint('shore', 'The ship stops before the shore. Turn, or pull back to go backwards.', 3); } b.want = want;
    } else {
      if (b.think <= 0) {      // choose the heading with the most open water, close to the present one, not too far from home
        b.think = big ? 1.4 : .9; const home = Math.atan2(b.hx - b.x, b.hz - b.z), hd = Math.hypot(b.hx - b.x, b.hz - b.z), hr = big ? 330 : 95; let best = -1e9; for (let k = -4; k <= 4; k++) { const y = b.yaw + k * .42, c = this.clear(b, y, look), off = Math.abs(((y - home + Math.PI) % TAU + TAU) % TAU - Math.PI), sc = c / look * 2.2 - Math.abs(k) * .13 - (hd > hr ? off * .5 : 0) + .25 * Math.sin(this.g.T * .05 + b.seed + k); if (sc > best) { best = sc; b.head = y; } }
        const c = this.clear(b, b.yaw, look); b.want = b.cruise * clamp((c - 3) / (look * .5), 0, 1);
        if (this.on === b && big) b.want *= 1.25;
      }
      const left = ((b.head - b.yaw + Math.PI) % TAU + TAU) % TAU - Math.PI; b.rate = lerp(b.rate, clamp(left * .5, big ? -.16 : -.45, big ? .16 : .45), 1 - Math.exp(-dt * 1.2));
      if (!big && this.on === b) b.want = Math.min(b.want, 2);
    }
    b.sp = lerp(b.sp, b.want, 1 - Math.exp(-dt * (Math.abs(b.want) < Math.abs(b.sp) ? 1.5 : big ? .45 : .8)));
    const nx = b.x + Math.sin(b.yaw) * b.sp * dt, nz = b.z + Math.cos(b.yaw) * b.sp * dt, y2 = b.yaw + b.rate * dt, end = b.R * .97, need = big ? 4.6 : 1.5, wet = (x, z, a) => [1, .5, -.5, -1].every(q => this.depth(x + Math.sin(a) * end * q, z + Math.cos(a) * end * q) > need) && Math.hypot(x, z) < 1385;
    const now = wet(b.x, b.z, b.yaw); if (!now || wet(nx, nz, b.yaw)) { b.x = nx; b.z = nz; } else { b.sp *= Math.exp(-dt * 6); } if (!now || wet(b.x, b.z, y2)) b.yaw = y2; else b.rate = 0;
  }
  update(dt) {
    const g = this.g, P = g.P, T = g.T, cam = g.cam.position; let onB = null;
    for (const b of this.list) {
      const px = b.x, pz = b.z, py = b.y, yaw0 = b.yaw, dc = Math.hypot(b.x - cam.x, b.z - cam.z), big = b.type === 'big'; b.grp.visible = dc < g.scene.fog.far + 60 || dc < 500; if (dc > 1000 && this.driving !== b) continue;
      this.sail(b, dt); const load = this.on === b ? 1 : 0; b.dip = lerp(b.dip, load * (big ? .12 : .3 * clamp(P.size / 3, .2, 1)), 1 - Math.exp(-dt * 3));
      b.y = g.world.waterAt(b.x, b.z) + Math.sin(T * (big ? .7 : 1.3) + b.seed) * (big ? .16 : .14) - b.dip; b.pitch = Math.sin(T * (big ? .55 : 1.1) + b.seed) * (big ? .008 : .035) - b.sp * (big ? .0006 : .006); b.roll = Math.sin(T * (big ? .43 : .9) + b.seed * 2) * (big ? .01 : .05) + b.rate * (big ? .1 : .16);
      b.grp.position.set(b.x, b.y, b.z); b.grp.rotation.set(b.pitch, b.yaw, b.roll);
      // whoever stands on deck is carried along
      if (this.on === b && P.mode === 'ground' && !g.S.dead) { const da = b.yaw - yaw0, dx = P.pos.x - px, dz = P.pos.z - pz, c = Math.cos(da), s = Math.sin(da); P.pos.x = b.x + dx * c + dz * s; P.pos.z = b.z - dx * s + dz * c; P.pos.y += b.y - py; P.yaw += da; g.camYaw += da; if (g.dragon && g.dragon.g) g.dragon.g.position.y += b.y - py; onB = b; }
      const see = this.driving === b ? .3 : this.on === b && big ? .55 : 1; b.fade = lerp(b.fade ?? 1, see, 1 - Math.exp(-dt * 3)); b.sm.transparent = b.fade < .97; b.sm.opacity = b.fade; b.sm.depthWrite = b.fade > .97;
      if (dc < 260 && Math.abs(b.sp) > 1) { const n = big ? 26 : 9; if (Math.random() < dt * n) { const sd = Math.random() < .5 ? -1 : 1, q = Math.random() < .55 ? b.R * .82 : -b.R * .9, wd = q > 0 ? (big ? 2.6 : .7) : (big ? 5 : 1.2) * Math.random(); g.fx.emit(this.v.set(b.x + Math.sin(b.yaw) * q + Math.cos(b.yaw) * wd * sd, g.world.waterAt(b.x, b.z) + .15, b.z + Math.cos(b.yaw) * q - Math.sin(b.yaw) * wd * sd), ['#ffffff', '#e8f8ff'], big ? 2 : 1, 1.2, big ? .9 : .4, 1.5, .4); } }
      for (const h of b.crew) this.man(b, h, dt, dc);
    }
    if (this.driving) { const b = this.driving; if (g.S.dead || P.mode !== 'ground' || this.on !== b || g.ctrl.jumpPressed) this.leave(); else { const p = this.world(b, 0, -20.2); P.pos.set(p[0], b.y + Q_Y, p[1]); P.vel.set(0, 0, 0); P.yaw = b.yaw; } }
    P.onBoat = onB;
  }
  man(b, h, dt, dc) {        // people on board: stroll about the deck, wave at you
    if (dc > 230) { h.x = b.x; h.z = b.z; return; } const P = this.g.P; if (!h.sit && h.role !== 'captain') { h.t -= dt; if (h.near < 11) { h.walk = 0; } else if (h.t < 0) { if (h.go) { h.go = false; h.t = 2 + Math.random() * 6; h.walk = 0; } else { h.go = true; h.t = 5; const a = Math.random() * TAU, d = Math.random() * 2.4; h.tx = h.hx + Math.cos(a) * d; h.tz = h.hz + Math.sin(a) * d; } } else if (h.go) { const dx = h.tx - h.lx, dz = h.tz - h.lz, d = Math.hypot(dx, dz); if (d < .2) h.t = 0; else { h.ly = angLerp(h.ly, Math.atan2(dx, dz), 1 - Math.exp(-dt * 6)); h.lx += Math.sin(h.ly) * dt; h.lz += Math.cos(h.ly) * dt; h.walk += dt * 4.5; } } }
    const p = this.world(b, h.lx, h.lz), f = b.type === 'big' ? galleonFloor(h.lx, h.lz) ?? M_Y : h.sit ? .3 : .45; h.x = p[0]; h.z = p[1]; h.y = b.y + f - Math.sin(b.pitch) * h.lz + Math.sin(b.roll) * h.lx; const dx = P.pos.x - h.x, dz = P.pos.z - h.z; h.near = Math.hypot(dx, dz); h.wave = h.near < 45 && h.near > 4 && Math.sin(this.g.T * .5 + h.t * 0 + b.seed + h.hx) > -.3; if (h.sit) h.yaw = b.yaw; else h.yaw = h.near < 14 || h.state === 'talk' ? angLerp(h.yaw, Math.atan2(dx, dz), 1 - Math.exp(-dt * 5)) : h.role === 'captain' ? angLerp(h.yaw, b.yaw, 1 - Math.exp(-dt * 4)) : b.yaw + h.ly;
  }
  world(b, x, z) { const c = Math.cos(b.yaw), s = Math.sin(b.yaw); return [b.x + x * c + z * s, b.z - x * s + z * c]; }
  local(b, x, z) { const c = Math.cos(b.yaw), s = Math.sin(b.yaw), dx = x - b.x, dz = z - b.z; return [dx * c - dz * s, dx * s + dz * c]; }
  // solid hulls and walkable decks: moves pos out of the hull and returns the deck height under it (or -1e9)
  collide(pos, rad, height, main = true) {
    let floor = -1e9, on = null;
    for (const b of this.list) {
      if (Math.abs(pos.x - b.x) > b.R + rad + 14 || Math.abs(pos.z - b.z) > b.R + rad + 14) continue; const big = b.type === 'big'; let [x, z] = this.local(b, pos.x, pos.z); const y = pos.y - b.y, half = big ? bhalf(clamp(z, L0, L1)) : sHalf(clamp(z, SL0, SL1)), z0 = big ? L0 : SL0, z1 = big ? L1 + 1.5 : SL1 + .4, bottom = big ? -4.2 : -.9; if (y + height < bottom) continue;
      if (big) {
        const f = galleonFloor(x, z), was = b === this.on && main, fast = main ? clamp(-this.g.P.vel.y * .045, 0, 4) : 0;
        if (was || (f !== null && y > f - 1.1 - fast)) {      // on deck: rails keep you aboard, masts and steps are solid
          if (was && y < Q_Y + 3) { const m = Math.min(rad * .8, 1.6); z = clamp(z, L0 + 1.2 + m, L1 - 5 - m); const h = Math.max(.6, bhalf(z) - .4 - m); if (y < (galleonFloor(0, z) ?? M_Y) + 2.2) x = clamp(x, -h, h); }
          for (const [mz, , k] of MASTS) { const dx = x, dz = z - mz, d = Math.hypot(dx, dz), R = k + rad * .55; if (d < R && y < 36) { x += (dx / (d || 1)) * (R - d) + (d < .01 ? R : 0); z += (dz / (d || 1)) * (R - d); } }
          let f2 = galleonFloor(x, z); if (f2 !== null && f2 > y + Math.max(.8, rad * .55) && b.lx !== undefined && was) { const fx = galleonFloor(x, b.lz), fz = galleonFloor(b.lx, z); if (fx !== null && fx <= y + .8) z = b.lz; else if (fz !== null && fz <= y + .8) x = b.lx; else { x = b.lx; z = b.lz; } f2 = galleonFloor(x, z); }
          if (f2 !== null) { floor = Math.max(floor, b.y + f2); if (main && y < f2 + 1.2 && this.g.P.mode !== 'swim') { on = b; b.lx = x; b.lz = z; } }
        } else if (z > z0 - rad && z < z1 + rad && Math.abs(x) < half + rad && y < railY(clamp(z, L0, L1)) + .2) { const ex = half + rad - Math.abs(x), ez = Math.min(z - z0 + rad, z1 + rad - z); if (ex < ez) x += Math.sign(x || 1) * ex; else z += (z - z0 < z1 - z ? -1 : 1) * ez; b.hit = 1; }
      } else {
        const inside = z > z0 && z < z1 - .8 && Math.abs(x) < half; if (inside && y > .1 - (main ? clamp(-this.g.P.vel.y * .045, 0, 3) : 0) && !(main && this.g.P.mode === 'swim')) { floor = Math.max(floor, b.y + .55); if (main && y < 1.9) on = b; const dx = x, dz = z - 1.35, d = Math.hypot(dx, dz), R = .15 + Math.min(rad, .5); if (d < R) { x += dx / (d || 1) * (R - d); z += dz / (d || 1) * (R - d); } if (main && this.on === b) { x = clamp(x, -half * .55, half * .55); z = clamp(z, SL0 + 1, SL1 - 2); } }
        else if (z > z0 - rad && z < z1 + rad && Math.abs(x) < half + rad && y < 1.3) { const ex = half + rad - Math.abs(x), ez = Math.min(z - z0 + rad, z1 + rad - z), sg = Math.sign(x || 1); if (ex < ez) x += sg * ex; else z += (z - z0 < z1 - z ? -1 : 1) * ez; if (this.driving !== b) { const q = this.world(b, 0, 0); b.x -= (this.world(b, sg, 0)[0] - q[0]) * Math.min(.05, ex); b.z -= (this.world(b, sg, 0)[1] - q[1]) * Math.min(.05, ex); } }   // little boats rock away when bumped
      }
      const p = this.world(b, x, z); pos.x = p[0]; pos.z = p[1];
    }
    if (main) { if (on && on !== this.on) { const g = this.g; if (on.type === 'big') g.hint('deck', `Welcome aboard ${on.name}! Walk up to the wheel at the back to steer.`, 4); else g.hint('little', 'The little boat rocks under you!', 2); } this.on = on; }
    return floor;
  }
  target() {
    const g = this.g, P = g.P; if (this.driving) return { label: 'Let go', act: () => this.leave() };
    if (this.on && this.on.type === 'big' && P.mode === 'ground') { const [x, z] = this.local(this.on, P.pos.x, P.pos.z); if (z < -17 && Math.abs(x) < 5.5) return { label: 'Steer', act: () => this.steer(this.on) }; }
    if (P.mode === 'swim' && P.pos.y > g.world.waterAt(P.pos.x, P.pos.z) - P.size * 1.4) for (const b of this.list) { const [x, z] = this.local(b, P.pos.x, P.pos.z), big = b.type === 'big'; if (Math.abs(z) < b.R + 2 && Math.abs(x) < (big ? 13 : 4.5) + P.size) return { label: 'Climb on', act: () => { const lz = big ? clamp(z, -4, 10) : -1.6, lx = big ? Math.sign(x || 1) * 3.6 : 0, p = this.world(b, lx, lz); P.pos.set(p[0], b.y + (big ? galleonFloor(lx, lz) : .55) + .3, p[1]); P.vel.set(0, 0, 0); P.mode = 'ground'; this.on = b; b.lx = lx; b.lz = lz; g.player.colFloor = P.pos.y - .3; g.fx.emit(P.pos.clone(), ['#ffffff', '#dff4ff'], 24, 4, .4, .7, 8); g.sound(260, .2, 'sine', .06); } }; }
    return null;
  }
  steer(b) { const g = this.g; this.driving = b; g.camPitch = .42; g.sound(330, .2, 'triangle', .06); setTimeout(() => g.sound(440, .25, 'triangle', .06), 160); g.toast('You are the captain! Push the stick up to sail, left and right to turn. Tap Jump to let go.', 4.5); }
  leave() { const b = this.driving; this.driving = null; if (b) { b.head = b.yaw; b.think = 1; b.hx = b.x; b.hz = b.z; this.g.toast('The crew takes the wheel again.', 2); } }
  talk(h) {
    const g = this.g, ui = g.ui, b = h.boat, bye = () => { h.state = 'idle'; ui.close('ovTalk'); }; h.state = 'talk'; const big = b.type === 'big', L = big ? ['Ahoy, dragon! Come aboard any time.', 'With a dragon on deck, no storm can scare us!', 'They say a whole city of dragons lies under these waters.', 'We sail from shore to shore, but never too close. Rocks, you know.'] : ['Lovely day for sailing! Mind the mast, big wings!', 'I nearly caught a fish as long as your tail!', 'Easy there! You are a bit heavy for my little boat.'], o = [];
    if (big && !this.driving) o.push({ label: 'May I steer the ship?', fn: () => { bye(); const p = this.world(b, 0, -20.2); g.P.pos.set(p[0], b.y + Q_Y, p[1]); g.P.mode = 'ground'; this.on = b; b.lx = 0; b.lz = -20.2; this.steer(b); } }); if ((g.T - (b.snackT ?? -999)) > 150) o.push({ label: 'Have you got any fish?', fn: () => { bye(); b.snackT = g.T; g.feed(30, 0, 12, `${h.name} throws you a big fish!`, '#9fd8ff'); } }); o.push({ label: 'Bye!', fn: bye }); ui.talk(`${h.name} of ${b.name}`, big ? (h.role === 'captain' ? 'Captain' : 'Sailor') : 'Sailing for fun', L[Math.floor(Math.random() * L.length)], o);
  }
}
function sailor(h, r, role) {      // sailors in shirts and coloured vests, the captain in navy blue and gold
  h.look = { kid: false }; dressUp(h, 'boat'); const L = h.look;
  if (!L.f) { L.body = 'body_shirt'; L.arm = r() < .5 ? 'arm_short' : 'arm_sleeve'; L.leg = 'leg_trousers'; L.main = r.pick(['#f0ebe0', '#e8dfcc', '#dfe8ee']); L.acc = role === 'sailor' ? '#c22f2a' : r.pick(['#c22f2a', '#2f4f6f', '#2f6f86']); L.hat = r() < .5 ? 'hat_cap' : null; L.hatC = L.acc; } else { L.body = 'body_apron'; L.main = '#c22f2a'; }
  if (role === 'captain') { L.hat = 'hat_tall'; L.hatC = '#22304f'; L.main = '#2c3f74'; L.acc = '#d9b44a'; if (!L.f) { L.body = 'body_kaftan'; L.arm = 'arm_wide'; L.beard = 'beard_full'; } }
  L.skin = L.skinC; L.hair = L.hairC; L.shirt = L.main; return h;
}
