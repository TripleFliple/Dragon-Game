// Model slots. Everything visual that will later come from the Blender
// pipeline is created here, behind small factory functions:
//   makeDragon(design) -> rig      makeTreeGeometry(type)   building pieces
// Today they return placeholder art built from primitives. When a .glb is
// listed in config ASSETS, loadAssets() swaps it in.
//
// DRAGON RIG CONTRACT (what the game animates). A glTF dragon must contain
// these bone or node names (shared skeleton from the pipeline):
//   spine, neck, head, leg_FL, leg_FR, leg_BL, leg_BR, wing_L, wing_R,
//   tail_1 .. tail_6, and an empty 'mouth' at the mouth tip.
// Part meshes are named <slot>_<id>, e.g. wings_feather, legs_runner,
// tail_fin, horns_crown, cover_fur. Only the chosen ones stay visible.
// Materials named 'main' and 'belly' get the player's colors.

import { COLORS, BELLY, ASSETS, bodyHex, bellyHex } from './config.js';
import { isRigDragon, dragonFromRig, animRig } from './dragonrig.js';
const THREE = window.THREE;
const V3 = THREE.Vector3;

// ---------- shared helpers ----------
const GC = {};
export const G = (k, f) => GC[k] || (GC[k] = f());
export const M = (color, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color, roughness: .7, metalness: 0 }, o));
export const L = (color, o = {}) => new THREE.MeshLambertMaterial(Object.assign({ color }, o));
export function mesh(geo, mat, x = 0, y = 0, z = 0) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); return m; }
export function shade(hex, amt) { const c = new THREE.Color(hex), h = {}; c.getHSL(h); c.setHSL(h.h, h.s, Math.min(1, Math.max(0, h.l + amt))); return c; }

// Merge primitive pieces into one vertex-colored geometry (one draw call).
// pieces: [{ g: geometry, c: color, p:[x,y,z], r:[x,y,z], s:[x,y,z] | number }]
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new V3(), _s = new V3(), _c = new THREE.Color();
export function mergePieces(pieces, opts = {}) {
  let total = 0; const parts = [];
  for (const pc of pieces) {
    const g = pc.g.index ? pc.g.toNonIndexed() : pc.g;
    _p.set(...(pc.p || [0, 0, 0])); _e.set(...(pc.r || [0, 0, 0])); _q.setFromEuler(_e);
    const s = pc.s === undefined ? 1 : pc.s; if (typeof s === 'number') _s.set(s, s, s); else _s.set(...s);
    _m.compose(_p, _q, _s);
    const pos = g.attributes.position.clone().applyMatrix4(_m);
    const nm = new THREE.Matrix3().getNormalMatrix(_m);
    let nor = (g.attributes.normal || (g.computeVertexNormals(), g.attributes.normal)).clone().applyMatrix3(nm);
    if (pc.sn) { // soft, rounded shading for leafy crowns: normals point out from the crown's middle
      nor = pos.clone(); const a = nor.array; for (let i = 0; i < a.length; i += 3) { a[i] -= _p.x; a[i + 1] -= _p.y - (pc.sn === 'low' ? .6 : 0); a[i + 2] -= _p.z; }
    }
    parts.push({ pos, nor, c: _c.set(pc.c).clone(), n: pos.count, v: pc.v || 0 }); total += pos.count;
  }
  const P = new Float32Array(total * 3), N = new Float32Array(total * 3), C = new Float32Array(total * 3);
  let o = 0;
  for (const pt of parts) {
    P.set(pt.pos.array, o * 3);
    for (let i = 0; i < pt.n; i++) { const k = (o + i) * 3; let x = pt.nor.array[i * 3], y = pt.nor.array[i * 3 + 1], z = pt.nor.array[i * 3 + 2]; const l = Math.hypot(x, y, z) || 1; N[k] = x / l; N[k + 1] = y / l; N[k + 2] = z / l; let f = 1; if (pt.v) { const px = P[k], py = P[k + 1], pz = P[k + 2], hsh = Math.sin(px * 12.9898 + py * 78.233 + pz * 37.719) * 43758.5453; f = 1 + (hsh - Math.floor(hsh) - .5) * pt.v; }
      C[k] = pt.c.r * f; C[k + 1] = pt.c.g * f; C[k + 2] = pt.c.b * f; }
    o += pt.n;
  }
  if (opts.ao) { // darker low down and inside the crown, like real shade
    let lo = 1e9, hi = -1e9; for (let i = 1; i < P.length; i += 3) { lo = Math.min(lo, P[i]); hi = Math.max(hi, P[i]); }
    for (let i = 0; i < P.length; i += 3) { const t = (P[i + 1] - lo) / (hi - lo || 1), f = opts.ao[0] + (1 - opts.ao[0]) * Math.pow(t, opts.ao[1] || 1); C[i] *= f; C[i + 1] *= f; C[i + 2] *= f; }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(P, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  out.setAttribute('color', new THREE.BufferAttribute(C, 3));
  out.computeBoundingSphere();
  return out;
}

// ---------- trees and rocks (instanced per terrain chunk) ----------
const cyl = (rt, rb, h, seg = 5) => { const g = new THREE.CylinderGeometry(rt, rb, h, seg); g.translate(0, h / 2, 0); return g; };
const ico = (r, d = 0) => new THREE.IcosahedronGeometry(r, d);
const cone = (r, h, seg = 7) => { const g = new THREE.ConeGeometry(r, h, seg); g.translate(0, h / 2, 0); return g; };
// unit trees: instance scale carries the prop's size
// lumpy leaf cluster: an icosahedron with each corner pushed in or out a little
function blob(r, seed = 0, detail = 0) {
  const g = new THREE.IcosahedronGeometry(r, detail), a = g.attributes.position.array;
  for (let i = 0; i < a.length; i += 3) { const h = Math.sin(a[i] * 3.1 + a[i + 1] * 5.7 + a[i + 2] * 4.3 + seed * 1.7) * 43758.55, f = 1 + ((h - Math.floor(h)) - .5) * .42; a[i] *= f; a[i + 1] *= f; a[i + 2] *= f; }
  return g;
}
// a branch from (x,y,z) leaning out at angle a (around the trunk) and tilt t
const branchFull = (P, x, y, z, a, t, len, r, c) => P.push({ g: cyl(r * .55, r, len, 5), c, p: [x, y, z], r: [Math.cos(a) * t, 0, -Math.sin(a) * t] });
const tip = (x, y, z, a, t, len) => [x + Math.sin(a) * Math.sin(t) * len, y + Math.cos(t) * len, z + Math.cos(a) * Math.sin(t) * len];

export function makeTreeGeometry(type, simple = false) {
  const bark = '#6e4a33', P = []; let ao = [.55, .8];
  // far-away version: one big cluster, no branches (a fraction of the triangles)
  const branch = simple ? () => {} : branchFull;
  const crown = (cx, cy, cz, r, cols, n, spread, flat = 1, seed = 0) => {
    if (simple) { P.push({ g: blob(r + spread * .55, seed), c: cols[0], p: [cx, cy, cz], s: [1, flat, 1], sn: 1, v: .25 }); return; }
    // several overlapping leaf clusters make an irregular, natural crown
    P.push({ g: blob(r, seed), c: cols[0], p: [cx, cy, cz], s: [1, flat, 1], sn: 1, v: .22 });
    for (let k = 0; k < n; k++) {
      const a = k / n * Math.PI * 2 + seed, rr = spread * (.75 + .25 * Math.sin(k * 2.3 + seed)), h = Math.sin(k * 1.9 + seed) * r * .35 * flat;
      P.push({ g: blob(r * (.62 + .18 * Math.cos(k * 1.3 + seed)), seed + k + 1), c: cols[1 + k % (cols.length - 1)], p: [cx + Math.sin(a) * rr, cy + h, cz + Math.cos(a) * rr], s: [1, flat, 1], sn: 1, v: .25 });
    }
  };
  switch (type) {
    case 'broad': { // oak-like: stout trunk, forked branches, broad lumpy crown
      P.push({ g: cyl(.26, .46, 3.6, 7), c: bark, v: .15 });
      for (let k = 0; k < 3; k++) { const a = k * 2.1 + .4; branch(P, 0, 2.6 + k * .3, 0, a, .75, 2.1, .2, bark); }
      crown(0, 5.2, 0, 1.9, ['#3f8a37', '#4e9a40', '#357a31', '#5aa847'], 6, 1.65, .78, 1);
      break;
    }
    case 'birch': {
      P.push({ g: cyl(.15, .24, 5.6, 6), c: '#ebe6dc', v: .12 });
      for (let k = 0; k < 4; k++) P.push({ g: cyl(.245 - k * .02, .25 - k * .02, .12, 6), c: '#3b3530', p: [0, .8 + k * 1.15, 0] });
      for (let k = 0; k < 2; k++) branch(P, 0, 3.4 + k * .8, 0, k * 3 + .5, .6, 1.4, .08, '#d8d2c6');
      crown(0, 5.6, 0, 1.25, ['#7fb84e', '#8cc456', '#6fa944', '#9bcc62'], 5, 1.0, 1.35, 2);
      break;
    }
    case 'pine': { // layered, slightly ragged tiers getting smaller to the top
      P.push({ g: cyl(.16, .3, 6.4, 6), c: '#5e4330' });
      const cols = ['#24583e', '#2c6646', '#1f4f37', '#336f4c'];
      for (let k = 0; k < 5; k++) { const r = 1.95 - k * .34, h = 1.6 - k * .1; const g = new THREE.ConeGeometry(r, h, 8, 1, true); g.translate(0, h / 2, 0); const a = g.attributes.position.array; for (let i = 0; i < a.length; i += 3) if (a[i + 1] < .01) { const j = 1 + Math.sin(i * 7.7 + k) * .16; a[i] *= j; a[i + 2] *= j; a[i + 1] -= Math.abs(Math.sin(i * 3.3)) * .25; } P.push({ g, c: cols[k % 4], p: [0, 1.3 + k * 1.05, 0], r: [0, k * .7, 0], v: .2 }); }
      P.push({ g: cone(.32, 1.1, 6), c: '#336f4c', p: [0, 6.5, 0] });
      ao = [.5, .7];
      break;
    }
    case 'jungle': {
      P.push({ g: cyl(.32, .55, 7, 7), c: '#5f4430', v: .15 });
      for (let k = 0; k < 4; k++) P.push({ g: cone(.35, 1.3, 4), c: '#5f4430', p: [Math.sin(k * 1.57) * .45, 0, Math.cos(k * 1.57) * .45], r: [Math.cos(k * 1.57) * .5, 0, -Math.sin(k * 1.57) * .5] }); // buttress roots
      for (let k = 0; k < 3; k++) branch(P, 0, 5.6, 0, k * 2.1, .9, 2.4, .18, '#5f4430');
      crown(0, 7.2, 0, 2.6, ['#1f7a33', '#2b8a3a', '#237f36', '#36a046'], 6, 2.4, .5, 3);
      break;
    }
    case 'palm': { // curved trunk in segments, drooping fronds
      let x = 0, y = 0;
      for (let k = 0; k < 6; k++) { const t = .06 + k * .035; P.push({ g: cyl(.24 - k * .015, .3 - k * .015, 1.08, 6), c: k % 2 ? '#9a7448' : '#8a663e', p: [x, y, 0], r: [0, 0, -t] }); x += Math.sin(t) * 1.05; y += Math.cos(t) * 1.05; }
      for (let k = 0; k < 8; k++) {
        const a = k / 8 * Math.PI * 2, g = new THREE.PlaneGeometry(.75, 3.4, 1, 3); g.rotateX(-Math.PI / 2); g.translate(0, 0, 1.7);
        const pa = g.attributes.position.array; for (let i = 0; i < pa.length; i += 3) { const d = pa[i + 2]; pa[i + 1] -= d * d * .09; pa[i] *= 1 - d / 4; }
        P.push({ g, c: k % 2 ? '#3f9a3a' : '#4fae45', p: [x, y, 0], r: [0, a, 0], v: .2 });
      }
      P.push({ g: ico(.32, 0), c: '#6a4a22', p: [x, y - .25, 0] });
      ao = [.7, 1];
      break;
    }
    case 'acacia': { // forked trunk, flat umbrella crown
      P.push({ g: cyl(.2, .34, 2.4, 6), c: '#6e5134' });
      branch(P, 0, 2.2, 0, .3, .45, 2.3, .17, '#6e5134'); branch(P, 0, 2.2, 0, 3.4, .5, 2.2, .16, '#6e5134');
      crown(0, 4.6, 0, 2, ['#7f9a3a', '#6f8c33', '#8aa544', '#74913a'], 6, 2.2, .32, 4);
      break;
    }
    case 'willow': {
      P.push({ g: cyl(.32, .52, 3.2, 7), c: '#5a4632', v: .15 });
      crown(0, 4.4, 0, 2.2, ['#5f8a4a', '#6a9852', '#557d42'], 5, 1.6, .9, 5);
      for (let k = 0; k < 9; k++) { const a = k / 9 * Math.PI * 2; P.push({ g: blob(.9, k + 9), c: k % 2 ? '#5c8848' : '#6b9a54', p: [Math.sin(a) * 2.3, 2.6, Math.cos(a) * 2.3], s: [.55, 2.1, .55], sn: 'low', v: .2 }); }
      break;
    }
    case 'cactus': {
      const cc = '#4a9a52';
      P.push({ g: cyl(.3, .36, 2.6, 8), c: cc, v: .15 }, { g: ico(.3, 1), c: cc, p: [0, 2.6, 0], s: [1, .6, 1] });
      P.push({ g: cyl(.17, .2, .5, 7), c: cc, p: [.3, 1, 0], r: [0, 0, -1.3] }, { g: cyl(.17, .19, .9, 7), c: cc, p: [.72, 1.08, 0] }, { g: ico(.17, 0), c: cc, p: [.72, 1.98, 0] });
      P.push({ g: cyl(.16, .19, .45, 7), c: cc, p: [-.3, 1.4, 0], r: [0, 0, 1.3] }, { g: cyl(.15, .18, .7, 7), c: cc, p: [-.68, 1.46, 0] }, { g: ico(.15, 0), c: cc, p: [-.68, 2.16, 0] });
      ao = [.7, 1];
      break;
    }
    case 'dead': {
      P.push({ g: cyl(.16, .3, 3.8, 6), c: '#6a5a4c', v: .2 });
      for (let k = 0; k < 4; k++) { const a = k * 1.7, y = 2 + k * .45, t = .7 + (k % 2) * .3; branch(P, 0, y, 0, a, t, 1.6 - k * .15, .1, '#6a5a4c'); const [tx, ty, tz] = tip(0, y, 0, a, t, 1.5 - k * .15); branch(P, tx, ty, tz, a + .8, .35, .7, .05, '#6a5a4c'); }
      ao = [.75, 1];
      break;
    }
    case 'rock': {
      P.push({ g: blob(1.1, 3, 1), c: '#8f877e', s: [1.25, .72, 1.05], p: [0, .3, 0], v: .3 }, { g: blob(.6, 7, 0), c: '#a1998f', p: [.85, .15, .35], v: .3 }, { g: blob(.35, 11, 0), c: '#857d75', p: [-.75, .05, -.4], v: .3 });
      ao = [.6, .6];
      break;
    }
    case 'giant': { // ancient tree with a nest platform on top
      P.push({ g: cyl(1.5, 2.6, 19, 10), c: '#5f4430', v: .15 });
      for (let k = 0; k < 6; k++) P.push({ g: cone(.9, 4, 5), c: '#5f4430', p: [Math.sin(k * 1.05) * 2, 0, Math.cos(k * 1.05) * 2], r: [Math.cos(k * 1.05) * .55, 0, -Math.sin(k * 1.05) * .55] });
      for (let k = 0; k < 4; k++) branch(P, 0, 15 + k, 0, k * 1.6, .9, 6, .7, '#5f4430');
      crown(0, 21.5, 0, 7.5, ['#356f33', '#3e8f3c', '#2f6a2e', '#4aa244'], 7, 6, .55, 6);
      P.push({ g: cyl(7.5, 7.5, .6, 14), c: '#8a6a44', p: [0, 25.6, 0] });
      break;
    }
  }
  return mergePieces(P, { ao });
}
export const FRUIT_COLOR = { broad: '#ff4d5a', pine: '#6a6dff', jungle: '#ffb02e', palm: '#c98a3a', acacia: '#ff8a3a', cactus: '#ff6fb5' };

// ---------- dragon (placeholder procedural model) ----------
export function makeDragon(d) {
  if (loaded.dragonBase) return isRigDragon(loaded.dragonBase) ? dragonFromRig(loaded.dragonBase, d) : dragonFromGLTF(loaded.dragonBase, d);
  const cov = d.cover, main = bodyHex(d), bel = bellyHex(d);
  const mo = { roughness: cov === 'slick' ? .25 : cov === 'fur' ? 1 : cov === 'feathers' ? .85 : .45, metalness: cov === 'scales' ? .25 : 0, flatShading: cov === 'scales' };
  const DS = { side: THREE.DoubleSide };
  const mMain = M(main, mo), mBelly = M(bel, mo), mDark = M(shade(main, -.17), mo), mLight = M(shade(main, .16), mo);
  const mMem = M(shade(main, -.1), Object.assign({}, mo, DS, { transparent: true, opacity: .92 })), mBellyDS = M(bel, Object.assign({}, mo, DS)), mLightDS = M(shade(main, .14), Object.assign({}, mo, DS));
  const mFin = M(new THREE.Color(main).lerp(new THREE.Color('#8ff0ff'), .6), { transparent: true, opacity: .85, side: THREE.DoubleSide, roughness: .3 });
  const mHorn = M('#fff1cf', { roughness: .4 }), mEyeW = new THREE.MeshBasicMaterial({ color: '#ffffff' }), mEyeB = new THREE.MeshBasicMaterial({ color: '#1b1530' });
  const g = new THREE.Group(); g.rotation.order = 'YXZ';
  const R = { g, legs: [], wings: [], tail: [], parts: { wings: [], legs: [], tail: [], cover: [], horns: [] }, t: 0, walk: 0, mats: [mMain, mBelly, mDark, mLight, mMem, mBellyDS, mLightDS, mFin, mHorn, mEyeW, mEyeB] };
  const body = new THREE.Group(); body.position.y = .75; g.add(body); R.body = body;
  // slimmer, more elegant torso
  const torso = mesh(G('dTorso', () => new THREE.SphereGeometry(.5, 14, 10)), mMain); torso.scale.set(.74, .7, 1.2); body.add(torso);
  const belly = mesh(G('dBelly', () => new THREE.SphereGeometry(.42, 12, 8)), mBelly, 0, -.15, .1); belly.scale.set(.66, .55, 1.08); body.add(belly);
  const chest = mesh(G('dChest', () => new THREE.SphereGeometry(.36, 12, 8)), mMain, 0, .08, .42); chest.scale.set(.85, .9, 1); body.add(chest);
  // two-part neck for a graceful curve
  const neck = new THREE.Group(); neck.position.set(0, .2, .55); neck.rotation.x = .7; body.add(neck); R.neck = neck;
  neck.add(mesh(G('dNeck1', () => { const c = new THREE.CylinderGeometry(.16, .23, .5, 10); c.translate(0, .25, 0); return c; }), mMain));
  const neck2 = new THREE.Group(); neck2.position.y = .46; neck2.rotation.x = -.5; neck.add(neck2);
  neck2.add(mesh(G('dNeck2', () => { const c = new THREE.CylinderGeometry(.13, .16, .42, 10); c.translate(0, .21, 0); return c; }), mMain));
  const head = new THREE.Group(); head.position.set(0, .44, .02); head.rotation.x = -.2; neck2.add(head); R.head = head;
  const headTilt = new THREE.Group(); head.add(headTilt); R.headInner = headTilt;
  const sk = mesh(G('dSkull', () => new THREE.SphereGeometry(.24, 14, 10)), mMain); sk.scale.set(1, .88, 1.1); headTilt.add(sk);
  const sn = mesh(G('dSnout', () => { const c = new THREE.CylinderGeometry(.11, .17, .36, 10); c.rotateX(Math.PI / 2); return c; }), mMain, 0, -.05, .26); headTilt.add(sn);
  headTilt.add(mesh(G('dJaw', () => new THREE.BoxGeometry(.2, .06, .3)), mBelly, 0, -.14, .22));
  for (const s of [-1, 1]) { headTilt.add(mesh(G('eye', () => new THREE.SphereGeometry(.075, 10, 8)), mEyeW, s * .14, .07, .14)); headTilt.add(mesh(G('pup', () => new THREE.SphereGeometry(.045, 8, 6)), mEyeB, s * .16, .08, .19)); headTilt.add(mesh(G('nost', () => new THREE.SphereGeometry(.02, 5, 4)), mEyeB, s * .05, .03, .44)); }
  R.mouth = new THREE.Object3D(); R.mouth.position.set(0, -.06, .46); headTilt.add(R.mouth);
  // horns
  const hg = new THREE.Group(); headTilt.add(hg); R.parts.horns.push(hg);
  for (const s of [-1, 1]) {
    if (d.horns === 'curly') { const h = mesh(G('curl', () => new THREE.TorusGeometry(.12, .035, 6, 12, Math.PI * 1.4)), mHorn, s * .14, .2, -.1); h.rotation.set(0, Math.PI / 2, -.6); hg.add(h); }
    else if (d.horns === 'swept') { const h = mesh(G('swept', () => { const c = new THREE.ConeGeometry(.05, .55, 6); c.translate(0, .27, 0); return c; }), mHorn, s * .1, .16, -.12); h.rotation.set(-1.25, 0, -s * .18); hg.add(h); }
    else if (d.horns === 'crown') { for (let k = 0; k < 3; k++) { const h = mesh(G('crn', () => { const c = new THREE.ConeGeometry(.035, .26, 5); c.translate(0, .13, 0); return c; }), mHorn, s * (.06 + k * .07), .19 - k * .02, -.06 - k * .06); h.rotation.set(-.7, 0, -s * (.2 + k * .25)); hg.add(h); } }
    else if (d.horns === 'nub') hg.add(mesh(G('nub', () => new THREE.ConeGeometry(.06, .14, 6)), mHorn, s * .11, .24, -.02));
  }
  // legs
  [[-.24, -.24, .36], [.24, -.24, .36], [-.24, -.24, -.32], [.24, -.24, -.32]].forEach(([x, y, z]) => {
    const hp = new THREE.Group(); hp.position.set(x, y, z); body.add(hp); R.legs.push(hp); R.parts.legs.push(hp);
    const Lg = d.legs;
    if (Lg === 'runner') { hp.add(mesh(G('lgR', () => new THREE.CylinderGeometry(.09, .06, .52, 8)), mMain, 0, -.25, 0)); hp.add(mesh(G('ftR', () => new THREE.BoxGeometry(.13, .06, .22)), mDark, 0, -.5, .05)); }
    else if (Lg === 'climber') { hp.add(mesh(G('lgC', () => new THREE.CylinderGeometry(.12, .09, .44, 8)), mMain, 0, -.22, 0)); hp.add(mesh(G('paw', () => new THREE.SphereGeometry(.12, 8, 6)), mMain, 0, -.45, .03)); for (const c of [-1, 0, 1]) { const cl = mesh(G('claw', () => new THREE.ConeGeometry(.025, .14, 5)), mHorn, c * .055, -.5, .14); cl.rotation.x = 1.9; hp.add(cl); } }
    else if (Lg === 'stubby') { hp.add(mesh(G('lgS', () => new THREE.CylinderGeometry(.13, .12, .42, 8)), mMain, 0, -.25, 0)); hp.add(mesh(G('padS', () => new THREE.BoxGeometry(.26, .05, .3)), mDark, 0, -.5, .06)); }
    else { hp.add(mesh(G('lgF', () => new THREE.CylinderGeometry(.1, .09, .36, 8)), mMain, 0, -.2, 0)); const fl = mesh(G('flip', () => new THREE.BoxGeometry(.28, .04, .46)), mDark, x > 0 ? .1 : -.1, -.44, .06); fl.rotation.z = x > 0 ? -.35 : .35; hp.add(fl); }
  });
  // wings
  if (d.wings !== 'none') for (const s of [-1, 1]) {
    const wr = new THREE.Group(); wr.position.set(s * .2, .28, .16); wr.scale.x = s; body.add(wr);
    const pv = new THREE.Group(); wr.add(pv); R.wings.push(pv); R.parts.wings.push(pv);
    const bone = G('bone', () => { const c = new THREE.CylinderGeometry(.045, .03, 1, 6); c.rotateZ(-Math.PI / 2); c.translate(.5, 0, 0); return c; });
    if (d.wings === 'feather') {
      const arm = mesh(bone, mMain); arm.scale.x = 1.4; pv.add(arm);
      for (let j = 0; j < 7; j++) { const f = mesh(G('fth', featherGeo), j % 2 ? mLightDS : mBellyDS, .12 + j * .2, 0, 0); f.scale.z = .45 + j * .12; f.rotation.y = -j * .09; pv.add(f); }
    } else {
      const sc = d.wings === 'tiny' ? .5 : 1.1;
      const mem = mesh(G('mem', memGeo), d.wings === 'fin' ? mFin : mMem); mem.scale.setScalar(sc); pv.add(mem);
      const arm = mesh(bone, mMain); arm.scale.set(1.45 * sc, sc, sc); arm.rotation.y = .1; arm.position.y = .04 * sc; pv.add(arm);
    }
  }
  // long elegant tail
  let par = body;
  for (let i = 0; i < 6; i++) {
    const sg = new THREE.Group(); if (i === 0) sg.position.set(0, -.04, -.5); else sg.position.z = -.3; sg.rotation.x = i ? .05 : -.18; par.add(sg); R.tail.push(sg);
    const r0 = .19 - i * .028, r1 = r0 - .028;
    sg.add(mesh(G('tl' + i, () => { const c = new THREE.CylinderGeometry(r1, r0, .34, 8); c.rotateX(-Math.PI / 2); c.translate(0, 0, -.15); return c; }), mMain)); par = sg;
  }
  const tip = new THREE.Group(); tip.position.z = -.32; par.add(tip); R.parts.tail.push(tip);
  if (d.tail === 'spade') { const sp = mesh(G('octa', () => new THREE.OctahedronGeometry(.22, 0)), mDark, 0, 0, -.16); sp.scale.set(1.1, .22, 1.4); tip.add(sp); }
  else if (d.tail === 'feather') { for (let j = -2; j <= 2; j++) { const f = mesh(G('fth', featherGeo), j % 2 ? mLightDS : mBellyDS); f.scale.set(.9, 1, .55); f.rotation.y = j * .32; tip.add(f); } }
  else if (d.tail === 'fin') { const fn = mesh(G('octa', () => new THREE.OctahedronGeometry(.22, 0)), mFin, 0, .06, -.16); fn.scale.set(.15, 1.5, 1.5); tip.add(fn); }
  else { const fn = mesh(G('tbal', () => new THREE.SphereGeometry(.12, 8, 6)), mDark, 0, 0, -.06); fn.scale.set(1, .7, 1.6); tip.add(fn); for (const s of [-1, 1]) { const v = mesh(G('tvane', () => new THREE.BoxGeometry(.24, .03, .16)), mDark, s * .14, 0, -.06); v.rotation.y = s * .4; tip.add(v); } }
  // covering extras
  const cg = new THREE.Group(); body.add(cg); R.parts.cover.push(cg);
  if (cov === 'scales') { for (let i = 0; i < 5; i++) { const sp = mesh(G('spk', () => new THREE.ConeGeometry(.055, .18, 5)), mBelly, 0, .34 - i * .015, .32 - i * .2); sp.rotation.x = -.35; cg.add(sp); } }
  else if (cov === 'fur') { for (let i = 0; i < 7; i++) { const a = -1.5 + i * .5; cg.add(mesh(G('tuft', () => ico(.12, 0)), mLight, Math.sin(a) * .22, .2 + Math.cos(a) * .1, .42)); } const tf = mesh(G('tuft2', () => ico(.15, 0)), mLight, 0, 0, -.2); tip.add(tf); R.parts.cover.push(tf); }
  else if (cov === 'feathers') { const cr = new THREE.Group(); headTilt.add(cr); R.parts.cover.push(cr); for (let j = 0; j < 3; j++) { const f = mesh(G('crest', () => { const b = new THREE.BoxGeometry(.04, .32, .1); b.translate(0, .16, 0); return b; }), j === 1 ? mLight : mBelly, 0, .18, -.08 - j * .08); f.rotation.x = -.6 - j * .2; cr.add(f); } }
  else { cg.add(mesh(G('ridge', () => new THREE.BoxGeometry(.035, .09, .7)), mLight, 0, .36, 0)); for (const [x, z] of [[.18, .1], [-.2, -.15], [.14, -.3]]) { const s = mesh(G('spot', () => ico(.09, 0)), mLight, x, .25, z); s.scale.y = .4; cg.add(s); } }
  g.traverse(o => { if (o.isMesh) o.castShadow = false; });
  return R;
}
function memGeo() { const P = [[0, 0, 0], [.7, .12, .05], [1.45, .05, -.15], [1.1, 0, -.55], [.75, 0, -.7], [.35, 0, -.62], [.05, 0, -.45]]; const T = [[0, 1, 2], [0, 2, 3], [0, 3, 4], [0, 4, 5], [0, 5, 6]]; const a = []; for (const t of T) for (const i of t) a.push(...P[i]); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(a, 3)); g.computeVertexNormals(); return g; }
function featherGeo() { const b = new THREE.BoxGeometry(.15, .025, 1); b.translate(0, 0, -.5); return b; }
export function disposeDragon(R) { if (!R) return; if (R.g.parent) R.g.parent.remove(R.g); R.mats.forEach(m => m.dispose && m.dispose()); }

// One animation routine for every dragon (player and rivals), procedural so it
// also works on a glTF skeleton that follows the rig contract.
export function animDragon(R, dt, mode, speed, show = false, size = 1) {
  if (R.rig) return animRig(R, dt, mode, speed, show, size);
  R.t += dt; const t = R.t;
  R.walk += dt * speed * 4 / Math.max(.5, size);
  const sw = Math.min(1, speed / 3) * .8;
  R.legs.forEach((l, i) => {
    const ph = (i === 0 || i === 3) ? 0 : Math.PI;
    l.rotation.x = mode === 'swim' ? Math.sin(t * 6 + ph) * .6 * (speed > .3 ? 1 : .3) : (mode === 'air' || mode === 'flap' || mode === 'glide') ? .7 : mode === 'climb' ? Math.sin(R.walk + ph) * .6 - .5 : Math.sin(R.walk + ph) * sw;
  });
  let wz = 1.15, wy = .75, inst = false;
  if (mode === 'flap') { wz = Math.sin(t * 9) * .95; wy = 0; inst = true; }
  else if (mode === 'glide') { wz = .08 + Math.sin(t * 2) * .05; wy = 0; }
  else if (mode === 'show') { wz = .35 + Math.sin(t * 1.6) * .4; wy = .15; inst = true; }
  else if (mode === 'roar') { wz = .2 + Math.sin(t * 20) * .1; wy = .1; inst = true; }
  else if (mode === 'swim') { wz = 1.3; wy = .9; }
  const kk = inst ? 1 : 1 - Math.exp(-dt * 8);
  R.wings.forEach(w => { w.rotation.z += (wz - w.rotation.z) * kk; w.rotation.y += (wy - w.rotation.y) * kk; });
  R.tail.forEach((s, i) => { s.rotation.y = Math.sin(t * (mode === 'swim' ? 5 : 2.2) - i * .6) * .14 * (mode === 'swim' ? 1.8 : 1); });
  R.body.position.y = .75 + (mode === 'ground' && speed > .3 ? Math.abs(Math.sin(R.walk)) * .04 : Math.sin(t * 2) * .02);
  if (R.neck) R.neck.rotation.x = .7 + (mode === 'roar' ? -.35 : 0) + (show ? Math.sin(t * .9) * .06 : Math.sin(t * 1.3) * .03);
  for (const cat in R.parts) for (const o of R.parts[cat]) { const u = o.userData; if (u.pop === undefined || u.pop >= 1) continue; u.pop = Math.min(1, u.pop + dt * 2.6); const p = u.pop; o.scale.setScalar(u.bs * (1 - Math.pow(2, -10 * p) * Math.cos(p * 10))); }
}

// ---------- humans (instanced; see humans.js) ----------
export function makeHumanGeometries() {
  const body = mergePieces([{ g: cyl(.2, .26, .62, 8), c: '#ffffff', p: [0, .62, 0] }, { g: new THREE.SphereGeometry(.2, 8, 6), c: '#ffffff', p: [0, 1.22, 0], s: [1, .6, 1] }]);
  const head = mergePieces([{ g: new THREE.SphereGeometry(.17, 10, 8), c: '#ffffff', p: [0, 1.48, 0] }]);
  const hair = mergePieces([{ g: new THREE.SphereGeometry(.18, 10, 6, 0, Math.PI * 2, 0, Math.PI * .55), c: '#ffffff', p: [0, 1.5, -.01] }]);
  const leg = mergePieces([{ g: cyl(.07, .08, .62, 6), c: '#ffffff', p: [0, -.62, 0] }]); // pivot at hip
  const arm = mergePieces([{ g: cyl(.055, .06, .5, 6), c: '#ffffff', p: [0, -.5, 0] }]);
  return { body, head, hair, leg, arm };
}

// ---------- villagers made from parts (models/people: built by people_game.py) ----------
// Each part has per-vertex detail colour and three tint weights (skin, main, accent); the material
// mixes in each villager's own colours, so one material and a few meshes draw everyone.
export const peopleParts = { ready: false, geo: {}, meta: null };
export const animalParts = { ready: false, geo: {}, meta: null };
export const friendParts = { ready: false, geo: {}, meta: null };   // cat, dog, unicorn, rat, dragonfly (js/friends.js)
async function loadPack(base, into, mirror) {
  try {
    const [meta, buf] = await Promise.all([fetch(base + '.json').then(r => r.json()), fetch(base + '.bin').then(r => r.arrayBuffer())]);
    for (const [nm, d] of Object.entries(meta.parts)) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(buf, d.p, d.verts * 3), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(buf, d.n, d.verts * 3), 3, true));
      g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(buf, d.c, d.verts * 3), 3, true));
      g.setAttribute('tw', new THREE.BufferAttribute(new Uint8Array(buf, d.w, d.verts * 3), 3, true));
      g.setIndex(new THREE.BufferAttribute(d.i32 ? new Uint32Array(buf, d.i, d.tris * 3) : new Uint16Array(buf, d.i, d.tris * 3), 1));
      into.geo[nm] = g;
      if (mirror && mirror.test(nm)) into.geo[nm + ':R'] = mirrorX(g);   // the other side
    }
    into.meta = meta; into.ready = true;
  } catch (e) { console.warn('Models missing: ' + base + ', using simple shapes', e); }
}
export const loadPeople = () => loadPack('models/people/people', peopleParts, /^(arm|leg)_/);
export const loadAnimals = () => Promise.all([loadPack('models/animals/animals', animalParts, null), loadPack('models/animals/friends', friendParts, /_wing$/)]);
function mirrorX(g) {
  const m = new THREE.BufferGeometry(), p = g.attributes.position.array.slice(), n = g.attributes.normal.array.slice(), ix = g.index.array.slice();
  for (let i = 0; i < p.length; i += 3) { p[i] = -p[i]; n[i] = -n[i]; }
  for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; }
  m.setAttribute('position', new THREE.BufferAttribute(p, 3)); m.setAttribute('normal', new THREE.BufferAttribute(n, 3, true));
  m.setAttribute('color', g.attributes.color); m.setAttribute('tw', g.attributes.tw); m.setIndex(new THREE.BufferAttribute(ix, 1));
  return m;
}
export function makePeopleMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  const k = (peopleParts.meta && peopleParts.meta.colourScale || 1).toFixed(3);
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 tw;\nattribute vec3 iSkin;\nattribute vec3 iMain;\nattribute vec3 iAcc;')
      .replace('#include <color_vertex>', '#include <color_vertex>\n  vColor.xyz *= ' + k + ' * (tw.x * iSkin + tw.y * iMain + tw.z * iAcc + vec3(max(0.0, 1.0 - tw.x - tw.y - tw.z)));');
  };
  return m;
}

// ---------- optional glTF assets ----------
const loaded = {};
let loaderPromise = null;
function loadScript(src) { return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); }); }
export async function loadAssets() {
  await Promise.all([loadPeople(), loadAnimals()]);
  const props = Object.entries(ASSETS.props || {}).concat(Object.entries(ASSETS.buildings || {})).filter(([, url]) => url);
  // drawings made by Make 3D Models (models/drawings/list.json); missing list = no drawings yet
  let drawings = [];
  try { const r = await fetch('models/drawings/list.json?v=' + Date.now(), { cache: 'no-store' }); if (r.ok) drawings = await r.json(); } catch (e) { /* none */ }
  if (!Array.isArray(drawings)) drawings = [drawings];
  if (!ASSETS.dragonBase && !props.length && !drawings.length) return;
  try {
    loaderPromise = loaderPromise || loadScript('vendor/GLTFLoader.js');
    await loaderPromise;
  } catch (e) { console.warn('GLTFLoader missing, using placeholder art', e); return; }
  const loader = new THREE.GLTFLoader();
  if (ASSETS.dragonBase) {
    try { loaded.dragonBase = await loader.loadAsync(ASSETS.dragonBase); weldWings(loaded.dragonBase.scene); }
    catch (e) { console.warn('Dragon model load failed, using placeholder art', e); }
  }
  await Promise.all((ASSETS.clouds || []).map(async u => {
    try {
      const gl = await loader.loadAsync(u); let src = null; gl.scene.updateMatrixWorld(true); gl.scene.traverse(o => { if (o.isMesh && !src) src = o; });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', floatAttr(src.geometry.attributes.position).applyMatrix4(src.matrixWorld));
      g.setAttribute('normal', floatAttr(src.geometry.attributes.normal).applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(src.matrixWorld)));
      const c = floatAttr(src.geometry.attributes.color), n = c.itemSize, a = c.array, out = new Float32Array(c.count * 3);
      for (let i = 0; i < c.count; i++) { out[i * 3] = a[i * n]; out[i * 3 + 1] = a[i * n + 1]; out[i * 3 + 2] = a[i * n + 2]; }
      g.setAttribute('color', new THREE.BufferAttribute(out, 3)); if (src.geometry.index) g.setIndex(src.geometry.index);
      g.computeBoundingBox(); cloudModels.push(g);
    } catch (e) { console.warn('Cloud model failed', u, e); }
  }));
  await Promise.all(Object.entries(ASSETS.world || {}).map(async ([type, urls]) => {
    const vs = (await Promise.all(urls.map(u => loader.loadAsync(u).then(g => worldFromGLTF(g, type), e => { console.warn('World model failed', u, e); return null; })))).filter(Boolean);
    if (vs.length) propModels[type] = Object.assign({ variants: vs }, vs[0]);
  }));
  await Promise.all(props.map(async ([type, url]) => {
    try { propModels[type] = propFromGLTF(await loader.loadAsync(url), type); }
    catch (e) { console.warn(`Model ${url} failed, using placeholder ${type}`, e); }
  }));
  // a drawing named tree.../rock.../house... replaces that prop; the others stand around the nest
  await Promise.all(drawings.map(async d => {
    try {
      const gltf = await loader.loadAsync(d.file + '?v=' + d.t);
      if (d.replaces) propModels[d.replaces] = propFromGLTF(gltf, d.replaces);
      else drawingModels.push(Object.assign({ name: d.name, height: d.height || 2.5 }, propFromGLTF(gltf, 'drawing')));
    } catch (e) { console.warn(`Drawing ${d.file} failed`, e); }
  }));
  drawingModels.sort((a, b) => a.name.localeCompare(b.name));
}
// Wing skin is weighted on its own, so in the middle of folding (elbow bent far) it could pull away from the arm and
// finger bones beside it, or from the flank. Here the skin near a bone or the body takes that part's weights exactly,
// fading back to its own weights a little further out: the skin then moves as one piece with what it is joined to.
function weldWings(root) {
  const skins = [], limbs = []; let body = null;
  root.traverse(o => {
    if (!o.isSkinnedMesh) return; const mn = o.material && o.material.name;
    if (/^Opt_wings_/.test(o.name) && (mn === 'dragon_membrane' || mn === 'dragon_web')) skins.push(o);
    else if (/^Opt_wings_/.test(o.name) && mn === 'dragon_skin') limbs.push(o);
    else if (o.name === 'DragonBody') body = o;
  });
  const read = g => ({ P: floatAttr(g.attributes.position).array, I: floatAttr(g.attributes.skinIndex).array, W: floatAttr(g.attributes.skinWeight).array, n: g.attributes.position.count });
  const grid = (src, cell) => { const m = new Map(); for (let i = 0; i < src.n; i++) { const k = Math.floor(src.P[i * 3] / cell) + ',' + Math.floor(src.P[i * 3 + 1] / cell) + ',' + Math.floor(src.P[i * 3 + 2] / cell); (m.get(k) || m.set(k, []).get(k)).push(i); } return m; };
  const nearest = (src, G, cell, x, y, z) => { let best = -1, bd = 1e9; const cx = Math.floor(x / cell), cy = Math.floor(y / cell), cz = Math.floor(z / cell);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) for (const i of G.get((cx + a) + ',' + (cy + b) + ',' + (cz + c)) || []) { const d = (src.P[i * 3] - x) ** 2 + (src.P[i * 3 + 1] - y) ** 2 + (src.P[i * 3 + 2] - z) ** 2; if (d < bd) { bd = d; best = i; } }
    return [best, Math.sqrt(bd)]; };
  const R0 = .05, R1 = .16, cell = R1;
  const sources = [...limbs.map(m => read(m.geometry)), ...(body ? [read(body.geometry)] : [])].map(s => Object.assign(s, { G: grid(s, cell) }));
  for (const m of skins) {
    const g = m.geometry, S = read(g), I = new Uint16Array(S.n * 4), W = new Float32Array(S.n * 4); let welded = 0;
    for (let v = 0; v < S.n; v++) {
      const x = S.P[v * 3], y = S.P[v * 3 + 1], z = S.P[v * 3 + 2], acc = new Map();
      let best = null, bd = 1e9; for (const src of sources) { const [i, d] = nearest(src, src.G, cell, x, y, z); if (i >= 0 && d < bd) { bd = d; best = [src, i]; } }
      const t = best ? 1 - Math.min(1, Math.max(0, (bd - R0) / (R1 - R0))) : 0, k = t * t * (3 - 2 * t);
      for (let j = 0; j < 4; j++) { const w = S.W[v * 4 + j] * (1 - k); if (w > 0) acc.set(S.I[v * 4 + j], (acc.get(S.I[v * 4 + j]) || 0) + w); }
      if (k > 0) { const [src, i] = best; for (let j = 0; j < 4; j++) { const w = src.W[i * 4 + j] * k; if (w > 0) acc.set(src.I[i * 4 + j], (acc.get(src.I[i * 4 + j]) || 0) + w); } welded++; }
      const top = [...acc.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4), sum = top.reduce((s, e) => s + e[1], 0) || 1;
      top.forEach(([b, w], j) => { I[v * 4 + j] = b; W[v * 4 + j] = w / sum; });
    }
    // copies of one point (seams between skin panels) get the same weights, so the panels cannot part
    const same = new Map(); let seams = 0;
    for (let v = 0; v < S.n; v++) { const k = S.P[v * 3].toFixed(4) + ',' + S.P[v * 3 + 1].toFixed(4) + ',' + S.P[v * 3 + 2].toFixed(4); (same.get(k) || same.set(k, []).get(k)).push(v); }
    for (const vs of same.values()) {
      if (vs.length < 2) continue; seams++;
      const acc = new Map(); for (const v of vs) for (let j = 0; j < 4; j++) if (W[v * 4 + j] > 0) acc.set(I[v * 4 + j], (acc.get(I[v * 4 + j]) || 0) + W[v * 4 + j] / vs.length);
      const top = [...acc.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4), sum = top.reduce((s, e) => s + e[1], 0) || 1;
      for (const v of vs) for (let j = 0; j < 4; j++) { I[v * 4 + j] = top[j] ? top[j][0] : 0; W[v * 4 + j] = top[j] ? top[j][1] / sum : 0; }
    }
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(I, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(W, 4));
    m.userData.welded = welded + ' seams ' + seams;
  }
}
export const drawingModels = []; // { name, height, geo, mat, size }

// ---------- static world props from the pipeline (trees, rocks, houses) ----------
// propModels[type] = { geo, mat, size }: one textured geometry, base centred at the
// origin and sized like the placeholder it replaces, so worldgen sizes stay valid.
export const propModels = {};
const PROP_AO = { rock: [.7, .8], cottage: [.75, .5], drawing: [.82, .6] }; // darker low down, like the placeholders
function floatAttr(attr) { // un-quantize (KHR_mesh_quantization) into plain floats
  // works for interleaved attributes too (quantized vec3s are padded to 4 values)
  const a = attr.isInterleavedBufferAttribute ? attr.data.array : attr.array, n = attr.itemSize, out = new Float32Array(attr.count * n);
  const div = !attr.normalized ? 1 : a instanceof Int8Array ? 127 : a instanceof Uint8Array ? 255 : a instanceof Int16Array ? 32767 : a instanceof Uint16Array ? 65535 : 1;
  const get = [attr.getX, attr.getY, attr.getZ, attr.getW];
  for (let i = 0; i < attr.count; i++) for (let j = 0; j < n; j++) { const v = get[j].call(attr, i); out[i * n + j] = div === 1 ? v : Math.max(v / div, -1); }
  return new THREE.BufferAttribute(out, n);
}
// ---------- world models (trees ...): several meshes, materials picked by name ----------
export const WIND = { value: 0 };
export const cloudModels = []; // cloud shapes (BufferGeometry with colours), about 3-7 units long
const texLoader = new THREE.TextureLoader(), worldMats = {};
function worldTex(name, repeat) {
  const t = texLoader.load('models/world/' + name, name === 'leaves.png' ? leafMips : undefined); t.encoding = THREE.LinearEncoding; t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
// trees that stand between the camera and the dragon open up around it, so they never hide the view (SEE = how far away the dragon is)
export const SEE = { value: 0 };
export const SEE_CUT = 'float sd=-vSee.z;if(uSee>0.&&sd<uSee){float sr=length(vSee.xy)/max(sd,.1);float sh=max(smoothstep(.62,.36,sr)*smoothstep(0.,2.,uSee-sd),smoothstep(5.,2.5,sd));if(sh>.02&&fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))))<sh)discard;}';
function seeThrough(m) {
  const old = m.onBeforeCompile; m.onBeforeCompile = (sh, r) => { if (old) old.call(m, sh, r); sh.uniforms.uSee = SEE;
    sh.vertexShader = 'varying vec3 vSee;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvSee = mvPosition.xyz;');
    sh.fragmentShader = 'uniform float uSee; varying vec3 vSee;\n' + sh.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + SEE_CUT); };
  const key = (old || '').toString(); m.customProgramCacheKey = () => 'see' + key; return m;
}
function worldMat(name) {
  if (worldMats[name]) return worldMats[name];
  let m;
  if (name === 'leaves') {
    m = new THREE.MeshLambertMaterial({ map: worldTex('leaves.png'), alphaTest: .5, side: THREE.DoubleSide, vertexColors: true });
    m.onBeforeCompile = sh => {
      sh.uniforms.uWind = WIND;
      sh.vertexShader = 'uniform float uWind;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
        vec3 wp = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        #else
        vec3 wp = vec3(0.0);
        #endif
        float sway = max(position.y, 0.0) * 0.012;
        float ph = uWind * 1.6 + wp.x * 0.13 + wp.z * 0.11;
        transformed.x += sway * (sin(ph) + 0.4 * sin(ph * 2.3 + position.z * 1.7));
        transformed.z += sway * 0.7 * cos(ph * 0.8 + position.x * 1.3);`);
      // cards are lit as the crown (their normals point out of it), from whichever side they are seen
      sh.fragmentShader = sh.fragmentShader.split('gl_FrontFacing ) ?').join('true ) ?');
    };
  } else if (name === 'foliage') { // round leaf clumps: leaves wrapped on from three sides, swaying like the cards
    m = new THREE.MeshLambertMaterial({ map: worldTex('foliage.jpg', true), vertexColors: true });
    m.onBeforeCompile = sh => {
      sh.uniforms.uWind = WIND;
      sh.vertexShader = 'uniform float uWind; varying vec3 vTP; varying vec3 vTN;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        vTP = position; vTN = normal;
        #ifdef USE_INSTANCING
        vec3 wp = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        #else
        vec3 wp = vec3(0.0);
        #endif
        float sway = max(position.y, 0.0) * 0.008, ph = uWind * 1.3 + wp.x * 0.13 + wp.z * 0.11;
        transformed.x += sway * sin(ph); transformed.z += sway * 0.7 * cos(ph * 0.8);`);
      sh.fragmentShader = 'varying vec3 vTP; varying vec3 vTN;\n' + sh.fragmentShader.replace('#include <map_fragment>', `
        vec3 bw = pow(abs(normalize(vTN)), vec3(4.0)); bw /= dot(bw, vec3(1.0));
        vec3 q = vTP * 0.55;
        vec4 tc = texture2D(map, q.zy) * bw.x + texture2D(map, q.xz) * bw.y + texture2D(map, q.xy) * bw.z;
        diffuseColor *= tc;`);
    };
  } else if (name === 'far') {
    m = new THREE.MeshLambertMaterial({ vertexColors: true });
  } else if (name.startsWith('bark_')) {
    m = new THREE.MeshLambertMaterial({ map: worldTex(name + '.jpg', true), vertexColors: true });
  } else m = new THREE.MeshLambertMaterial({ vertexColors: true });
  if (name === 'leaves' || name === 'foliage' || name === 'far' || name.startsWith('bark_')) seeThrough(m);
  return worldMats[name] = m;
}
function worldFromGLTF(gltf, type) {
  gltf.scene.updateMatrixWorld(true);
  const byMat = {};
  gltf.scene.traverse(o => {
    if (!o.isMesh) return;
    const src = o.geometry, g = new THREE.BufferGeometry();
    g.setAttribute('position', floatAttr(src.attributes.position).applyMatrix4(o.matrixWorld));
    g.setAttribute('normal', floatAttr(src.attributes.normal).applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(o.matrixWorld)));
    if (src.attributes.uv) g.setAttribute('uv', floatAttr(src.attributes.uv));
    g.setAttribute('color', src.attributes.color ? floatAttr(src.attributes.color) : new THREE.BufferAttribute(new Float32Array(src.attributes.position.count * 3).fill(1), 3));
    if (g.attributes.color.itemSize === 4) { const a = g.attributes.color.array, c = new Float32Array(a.length / 4 * 3); for (let i = 0, j = 0; i < a.length; i += 4, j += 3) { c[j] = a[i]; c[j + 1] = a[i + 1]; c[j + 2] = a[i + 2]; } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); }
    if (src.index) g.setIndex(src.index);
    const name = /_far$/.test(o.name) ? '_far' : (o.material && o.material.name) || 'plain';
    (byMat[name] = byMat[name] || []).push({ g, map: o.material && o.material.map });
  });
  const farList = byMat._far; delete byMat._far;
  const parts = Object.entries(byMat).map(([name, list]) => {
    const geo = list.length === 1 ? list[0].g : mergeGeos(list.map(l => l.g));
    let mat = worldMat(name);
    if (list[0].map) { const map = list[0].map; map.encoding = THREE.LinearEncoding; map.anisotropy = 4; mat = new THREE.MeshLambertMaterial({ map, vertexColors: true }); }
    return { geo, mat, name };
  });
  // base at the origin, sized like the placeholder it replaces
  const box = new THREE.Box3(); parts.forEach(p => { p.geo.computeBoundingBox(); box.union(p.geo.boundingBox); });
  const h = box.max.y; // models are built with the ground at height 0 (roots and rock bottoms go below it)
  const ph = type === 'cottage' || type === 'island' ? null : makeTreeGeometry(type); if (ph) ph.computeBoundingBox(); const fit = ph ? ph.boundingBox.max.y - ph.boundingBox.min.y : h;
  const bw = Math.max(box.max.x - box.min.x, box.max.z - box.min.z), pw = ph ? Math.max(ph.boundingBox.max.x - ph.boundingBox.min.x, ph.boundingBox.max.z - ph.boundingBox.min.z) : bw;
  const k = type === 'rock' ? pw / bw : fit / h; // rocks keep the placeholder's footprint
  parts.forEach(p => { p.geo.scale(k, k, k); p.geo.computeBoundingBox(); p.geo.computeBoundingSphere(); });
  const size = box.getSize(new THREE.Vector3()).multiplyScalar(k); size.y = box.max.y * k; // height above the ground
  if (farList) { // the model brings its own light far-away copy
    const fg = farList[0].g; fg.scale(k, k, k); fg.computeBoundingSphere();
    const far = { geo: fg, mat: worldMat('far') };
    return { parts, size, geo: parts[0].geo, mat: parts[0].mat, far, far2: far };
  }
  return { parts, size, geo: parts[0].geo, mat: parts[0].mat, far: farVersion(parts, type, fit, 3, 1.55, .03), far2: farVersion(parts, type, fit, 8, 2.3, .08) };
}
function mergeGeos(gs) {
  const out = new THREE.BufferGeometry(); let n = 0; const idx = [];
  for (const k of ['position', 'normal', 'uv', 'color']) {
    if (!gs.every(g => g.attributes[k])) continue;
    const sz = gs[0].attributes[k].itemSize, arr = new Float32Array(gs.reduce((s, g) => s + g.attributes[k].count * sz, 0)); let o = 0;
    for (const g of gs) { arr.set(g.attributes[k].array, o); o += g.attributes[k].array.length; }
    out.setAttribute(k, new THREE.BufferAttribute(arr, sz));
  }
  for (const g of gs) { const c = g.attributes.position.count; if (g.index) for (const i of g.index.array) idx.push(i + n); else for (let i = 0; i < c; i++) idx.push(i + n); n += c; }
  out.setIndex(idx); return out;
}
// Far-away trees: one mesh in the leaf material. Every third leaf card (bigger), only the thicker bark
// (drawn on the picture's white patch in its own colour). Other models are drawn whole.
const BARK_COL = { bark_oak: [.36, .27, .19], bark_birch: [.80, .78, .72], bark_pine: [.42, .27, .18], bark_palm: [.48, .40, .29], bark_cactus: [.30, .48, .24], bark_dead: [.45, .41, .37] };
function farVersion(parts, type, fit, every, grow, twig) {
  const leaves = parts.find(p => p.name === 'leaves'), barks = parts.filter(p => p.name.startsWith('bark_'));
  if (!leaves && !barks.length || parts.some(p => !p.name.startsWith('bark_') && p.name !== 'leaves')) return { geo: parts[0].geo, mat: parts[0].mat, whole: parts.length === 1 };
  const P = [], N = [], U = [], C = [], I = [];
  const push = (g, i, f) => { const n = P.length / 3; P.push(...f(g.attributes.position, i)); N.push(g.attributes.normal.getX(i), g.attributes.normal.getY(i), g.attributes.normal.getZ(i)); return n; };
  if (leaves) {
    const g = leaves.geo, idx = g.index.array, quads = type !== 'palm';
    const step = quads ? 6 : 0;
    if (quads) {
      for (let q = 0; q < idx.length; q += 6 * every) {
        const vs = [...new Set(Array.from(idx.slice(q, q + 6)))], cx = vs.reduce((s, i) => s + g.attributes.position.getX(i), 0) / vs.length, cy = vs.reduce((s, i) => s + g.attributes.position.getY(i), 0) / vs.length, cz = vs.reduce((s, i) => s + g.attributes.position.getZ(i), 0) / vs.length;
        const map = {};
        for (const i of vs) { map[i] = push(g, i, (a, j) => [cx + (a.getX(j) - cx) * grow, cy + (a.getY(j) - cy) * grow, cz + (a.getZ(j) - cz) * grow]); U.push(g.attributes.uv.getX(i), g.attributes.uv.getY(i)); C.push(g.attributes.color.getX(i), g.attributes.color.getY(i), g.attributes.color.getZ(i)); }
        for (let k = q; k < q + 6; k++) I.push(map[idx[k]]);
      }
    } else {
      const base = P.length / 3;
      for (let i = 0; i < g.attributes.position.count; i++) { push(g, i, (a, j) => [a.getX(j), a.getY(j), a.getZ(j)]); U.push(g.attributes.uv.getX(i), g.attributes.uv.getY(i)); C.push(g.attributes.color.getX(i), g.attributes.color.getY(i), g.attributes.color.getZ(i)); }
      for (const i of idx) I.push(base + i);
    }
  }
  const tmp = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], minA = (fit * twig) ** 2;
  for (const b of barks) {
    const g = b.geo, idx = g.index.array, bc = BARK_COL[b.name] || [.4, .3, .2], map = {};
    for (let t = 0; t < idx.length; t += 3) {
      for (let k = 0; k < 3; k++) tmp[k].fromBufferAttribute(g.attributes.position, idx[t + k]);
      if (tmp[1].clone().sub(tmp[0]).cross(tmp[2].clone().sub(tmp[0])).length() / 2 < minA) continue;   // thin twigs vanish far away
      for (let k = 0; k < 3; k++) { const i = idx[t + k]; if (map[i] === undefined) { map[i] = push(g, i, (a, j) => [a.getX(j), a.getY(j), a.getZ(j)]); U.push(.4865, .0137); C.push(g.attributes.color.getX(i) * bc[0], g.attributes.color.getY(i) * bc[1], g.attributes.color.getZ(i) * bc[2]); } I.push(map[i]); }
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); out.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); out.setIndex(I);
  out.computeBoundingSphere();
  return { geo: out, mat: worldMat('leaves') };
}
// Smaller copies of the leaf picture normally lose their see-through edges and far crowns fade
// to sticks; these copies keep the same share of solid leaf at every size.
function leafMips(t) {
  const img = t.image, mips = []; let w = img.width, h = img.height, cov0 = -1;
  while (w >= 1 && h >= 1) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d');
    x.drawImage(mips.length ? mips[mips.length - 1] : img, 0, 0, w, h);
    const d = x.getImageData(0, 0, w, h), a = d.data;
    const cov = k => { let n = 0; for (let i = 3; i < a.length; i += 4) if (a[i] * k > 127) n++; return n / (a.length / 4); };
    if (cov0 < 0) cov0 = cov(1);
    else if (w > 2) { let lo = 1, hi = 8; for (let it = 0; it < 12; it++) { const m = (lo + hi) / 2; if (cov(m) < cov0) lo = m; else hi = m; } const k = (lo + hi) / 2; for (let i = 3; i < a.length; i += 4) a[i] = Math.min(255, a[i] * k); x.putImageData(d, 0, 0); }
    mips.push(c);
    if (w === 1 && h === 1) break; w = Math.max(1, w >> 1); h = Math.max(1, h >> 1);
  }
  t.mipmaps = mips; t.generateMipmaps = false; t.needsUpdate = true;
}
export function variantsOf(m) { return m.variants || (m.variants = [{ parts: [{ geo: m.geo, mat: m.mat }], size: m.size, far: { geo: m.geo, mat: m.mat }, far2: { geo: m.geo, mat: m.mat } }]); } // drawings made into models have one look
function propFromGLTF(gltf, type) {
  gltf.scene.updateMatrixWorld(true);
  let src = null; gltf.scene.traverse(o => { if (o.isMesh && !src) src = o; });
  const g = new THREE.BufferGeometry();
  const pos = floatAttr(src.geometry.attributes.position).applyMatrix4(src.matrixWorld);
  const nor = floatAttr(src.geometry.attributes.normal).applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(src.matrixWorld));
  g.setAttribute('position', pos); g.setAttribute('normal', nor);
  if (src.geometry.attributes.uv) g.setAttribute('uv', floatAttr(src.geometry.attributes.uv));
  if (src.geometry.index) g.setIndex(src.geometry.index);
  // put the base (lowest 5% of the model) at the origin and scale to the placeholder's height
  g.computeBoundingBox(); const bb = g.boundingBox, h = bb.max.y - bb.min.y, P = pos.array;
  let bx = 0, bz = 0, bn = 0; for (let i = 0; i < P.length; i += 3) if (P[i + 1] < bb.min.y + h * .05) { bx += P[i]; bz += P[i + 2]; bn++; }
  bx /= bn; bz /= bn;
  let fit = h;
  if (type !== 'cottage' && type !== 'drawing') { const ph = makeTreeGeometry(type); ph.computeBoundingBox(); fit = ph.boundingBox.max.y - ph.boundingBox.min.y; }
  const k = fit / h; g.translate(-bx, -bb.min.y, -bz); g.scale(k, k, k);
  // gentle height shading as vertex colours (multiplied with the texture)
  const ao = PROP_AO[type] || [.6, .8], C = new Float32Array(P.length);
  for (let i = 0; i < P.length; i += 3) { const t = P[i + 1] / fit, f = ao[0] + (1 - ao[0]) * Math.pow(Math.max(0, t), ao[1]); C[i] = C[i + 1] = C[i + 2] = f; }
  g.setAttribute('color', new THREE.BufferAttribute(C, 3));
  g.computeBoundingBox(); g.computeBoundingSphere();
  const map = src.material.map;
  // the game renders in linear colour (like its vertex colours), so read the texture the same way
  if (map) { map.encoding = THREE.LinearEncoding; map.anisotropy = 2; map.needsUpdate = true; }
  const mat = new THREE.MeshLambertMaterial({ map, vertexColors: true });
  const s = g.boundingBox.getSize(new THREE.Vector3());
  return { geo: g, mat, size: s };
}
function dragonFromGLTF(gltf, d) {
  const root = gltf.scene.clone(true), g = new THREE.Group(); g.add(root); g.rotation.order = 'YXZ';
  const find = n => root.getObjectByName(n);
  const R = { g, legs: ['leg_FL', 'leg_FR', 'leg_BL', 'leg_BR'].map(find).filter(Boolean), wings: ['wing_L', 'wing_R'].map(find).filter(Boolean), tail: [1, 2, 3, 4, 5, 6].map(i => find('tail_' + i)).filter(Boolean), parts: { wings: [], legs: [], tail: [], cover: [], horns: [] }, t: 0, walk: 0, mats: [] };
  R.body = find('spine') || root; R.neck = find('neck'); R.head = find('head') || R.body; R.mouth = find('mouth') || R.head;
  const want = new Set(['wings_' + d.wings, 'legs_' + d.legs, 'tail_' + d.tail, 'horns_' + d.horns, 'cover_' + d.cover]);
  root.traverse(o => {
    const m = /^(wings|legs|tail|horns|cover)_(\w+)$/.exec(o.name); if (m) { o.visible = want.has(o.name); if (o.visible) R.parts[m[1]].push(o); }
    if (o.isMesh) { o.material = o.material.clone(); R.mats.push(o.material); if (o.material.name === 'main') o.material.color.set(bodyHex(d)); if (o.material.name === 'belly') o.material.color.set(bellyHex(d)); }
  });
  return R;
}
