// Animals made of moving parts: cats and dogs, unicorns, sewer rats and dragonflies.
// This file draws and poses them (shared by the world and the inside places). What they do lives in
// pets.js (cats, dogs, unicorns), critters.js (dragonflies) and interior.js (rats).

import { friendParts, makePeopleMaterial } from './models.js';
import { OUT } from './outline.js';
const THREE = window.THREE;

// One instanced mesh per part, filled again every frame.
export class PartPool {
  constructor(scene, cap = 24) {
    this.scene = scene; this.cap = cap; this.pm = {}; this.mat = makePeopleMaterial(); this.wingMat = null;
    this.ready = friendParts.ready;
  }
  part(name) {
    let p = this.pm[name]; if (p) return p;
    const src = friendParts.geo[name], g = new THREE.BufferGeometry(), wing = /_wing/.test(name);
    for (const a of ['position', 'normal', 'color', 'tw']) g.setAttribute(a, src.attributes[a]);
    g.setIndex(src.index);
    const att = () => { const b = new THREE.InstancedBufferAttribute(new Float32Array(this.cap * 3), 3); b.setUsage(THREE.DynamicDrawUsage); return b; };
    g.setAttribute('iSkin', att()); g.setAttribute('iMain', att()); g.setAttribute('iAcc', att());
    if (wing && !this.wingMat) { this.wingMat = makePeopleMaterial(); this.wingMat.side = THREE.DoubleSide; this.wingMat.transparent = true; this.wingMat.opacity = .62; this.wingMat.depthWrite = false; }
    const m = new THREE.InstancedMesh(g, wing ? this.wingMat : this.mat, this.cap); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.count = 0; this.scene.add(m);
    return this.pm[name] = { m, g, n: 0 };
  }
  begin() { for (const k in this.pm) this.pm[k].n = 0; }
  put(name, mat, main, acc) {
    const p = this.part(name); if (p.n >= this.cap) return; const i = p.n++, a = p.g.attributes;
    if (OUT.on) OUT.part(p.g, mat);
    p.m.setMatrixAt(i, mat); a.iSkin.setXYZ(i, 1, 1, 1); a.iMain.setXYZ(i, main.r, main.g, main.b); a.iAcc.setXYZ(i, acc.r, acc.g, acc.b);
  }
  end() { for (const k in this.pm) { const p = this.pm[k]; p.m.count = p.n; if (!p.n) continue; const a = p.g.attributes; p.m.instanceMatrix.needsUpdate = a.iMain.needsUpdate = a.iAcc.needsUpdate = a.iSkin.needsUpdate = true; } }
  dispose() { for (const k in this.pm) { this.scene.remove(this.pm[k].m); this.pm[k].g.dispose(); } this.pm = {}; }
}

const V = () => new THREE.Vector3(), M4 = () => new THREE.Matrix4();
const v = V(), one = new THREE.Vector3(1, 1, 1), s3 = V(), q = new THREE.Quaternion(), e = new THREE.Euler(), root = M4(), body = M4(), a1 = M4(), a2 = M4(), t1 = M4();
const cols = new Map(), col = h => { let c = cols.get(h); if (!c) cols.set(h, c = new THREE.Color(h)); return c; };
const J = n => friendParts.meta.joints[n];
// matrix of a part hanging on `parent` at joint j (side flips it to the other side)
function hang(out, parent, j, side, rx, ry = 0, rz = 0) { e.set(rx, ry, rz); q.setFromEuler(e); return out.compose(v.set(j[0] * side, j[1], j[2]), q, one).premultiply(parent); }
function base(o) {
  if (o.mat) return root.copy(o.mat);
  e.set(o.pitch || 0, o.yaw || 0, o.roll || 0, 'YXZ'); q.setFromEuler(e); e.order = 'XYZ'; const k = o.k || 1; return root.compose(v.set(o.x, o.y, o.z), q, s3.set(k, k, k));
}

const SIT = { cat: { a: .5, hip: .42 }, dog: { a: .62, hip: .38 } };
// o: {kind, x,y,z,yaw,pitch,roll,k or mat, main,acc, collar, ears, walk (phase), pace 0..1 (0 still, 1 running), sit 0..1, lookY, lookX, wag 0..1, T}
export function drawPet(pool, o) {
  const K = o.kind, S = SIT[K], main = col(o.main), acc = col(o.acc), T = o.T, sit = o.sit || 0, pace = o.pace || 0;
  const fj = J(K + '_legf'), bj = J(K + '_legb'), h = bj[1];
  base(o);
  // sitting turns the body up about the hips and lowers them; running rocks it
  const run = pace > .6 ? 1 : 0, bob = Math.abs(Math.sin(o.walk || 0)) * h * (.05 + .22 * run) * Math.min(1, pace * 4), rock = run * Math.sin((o.walk || 0) + .6) * .13;
  const ang = -S.a * sit + rock, drop = h * (1 - S.hip) * sit;
  t1.makeTranslation(0, bj[1] - drop + bob, bj[2]); e.set(ang, 0, 0); a1.makeRotationFromEuler(e); body.makeTranslation(0, -bj[1], -bj[2]).premultiply(a1).premultiply(t1).premultiply(root);
  pool.put(K + '_body', body, main, acc);
  const breathe = Math.sin(T * 2.2 + (o.seed || 0)) * .02;
  const head = hang(a1, body, J(K + '_head'), 1, (o.lookX || 0) - ang * .9 + breathe, o.lookY || 0, o.tilt || 0);
  pool.put(K === 'dog' ? 'dog_head_' + (o.ears || 'flop') : 'cat_head', head, main, acc);
  if (K === 'dog') pool.put('dog_collar', hang(a2, body, J('dog_collar'), 1, 0), main, col(o.collar || '#d23b3b'));
  const w = o.walk || 0, amp = Math.min(1, pace * 3) * (.42 + .4 * run);
  for (const side of [1, -1]) {
    const pf = run ? w + side * .35 : w + (side > 0 ? 0 : Math.PI), pb = run ? w + Math.PI * .9 + side * .3 : w + (side > 0 ? Math.PI : 0);   // trot: opposite corners; run: front pair, then back pair
    pool.put(K + '_legf', hang(a2, body, fj, side, Math.sin(pf) * amp - ang * (sit > .5 ? 1 : .4)), main, acc);
    pool.put(K + '_legb', hang(a2, body, bj, side, (Math.sin(pb) * amp) * (1 - sit) - (1.22 - S.a) * sit - ang * (1 - sit) * .4, 0, side * .16 * sit), main, acc);
  }
  const wag = o.wag || 0;
  if (K === 'cat') pool.put('cat_tail', hang(a2, body, J('cat_tail'), 1, sit * .9 + Math.sin(T * 1.3 + (o.seed || 0)) * .12 + run * .5, Math.sin(T * 1.7 + (o.seed || 0)) * .35 + sit * .9), main, acc);
  else pool.put('dog_tail', hang(a2, body, J('dog_tail'), 1, sit * .5 + run * .3, Math.sin(T * (7 + wag * 7)) * (.18 + .5 * wag)), main, acc);
}

// o: {x,y,z,yaw,pitch,k, main,acc, walk, pace 0..1, graze 0..1, rear 0..1, lookY, T, seed}
export function drawUnicorn(pool, o) {
  const main = col(o.main), acc = col(o.acc), T = o.T, w = o.walk || 0, pace = o.pace || 0, run = pace > .55 ? (pace - .55) / .45 : 0, step = Math.min(1, pace * 5), rear = o.rear || 0, graze = o.graze || 0;
  base(o); const hip = J('uni_hinda');
  const bob = (Math.abs(Math.sin(w)) * .035 + run * Math.max(0, Math.sin(w + .5)) * .16) * step, ang = run * Math.sin(w + 1) * .1 - rear * .55;
  t1.makeTranslation(0, hip[1] + bob, hip[2]); e.set(ang, 0, 0); a1.makeRotationFromEuler(e); body.makeTranslation(0, -hip[1], -hip[2]).premultiply(a1).premultiply(t1).premultiply(root);
  pool.put('uni_body', body, main, acc);
  pool.put('uni_neck', hang(a1, body, J('uni_neck'), 1, graze * 1.28 - ang * .6 + run * .3 + Math.sin(w * 1) * .05 * step + Math.sin(T * 1.1 + (o.seed || 0)) * .03 + graze * Math.sin(T * 3) * .04, (o.lookY || 0) * .8, 0), main, acc);
  const amp = (.34 + run * .42) * step, sf = J('uni_shinf'), sb = J('uni_shinb');
  for (const side of [1, -1]) {
    const pf = run > .1 ? w + side * .4 : w + (side > 0 ? 0 : Math.PI), pb = run > .1 ? w + 2.7 + side * .35 : w + (side > 0 ? Math.PI * .8 : Math.PI * 1.8);
    const f = Math.sin(pf), b = Math.sin(pb), fl = Math.max(0, -Math.cos(pf)), bl = Math.max(0, -Math.cos(pb));     // the leg folds while it swings forward
    const up = hang(a1, body, J('uni_forea'), side, f * amp - rear * (1.0 + side * .2) - ang * .5 * (1 - rear)); pool.put('uni_forea', up, main, acc);
    pool.put('uni_shin', hang(a2, up, sf, 1, fl * (.7 + run * .8) * step + rear * 1.7), main, acc);
    const hu = hang(a1, body, J('uni_hinda'), side, b * amp - ang * .9); pool.put('uni_hinda', hu, main, acc);
    pool.put('uni_shin', hang(a2, hu, sb, 1, bl * (.55 + run * .6) * step), main, acc);
  }
  pool.put('uni_tail', hang(a2, body, J('uni_tail'), 1, run * .75 + Math.sin(T * 1.4 + (o.seed || 0)) * .05, Math.sin(T * 1.9 + (o.seed || 0)) * .16), main, acc);
}

export function drawRat(pool, o) {
  const main = col(o.main), acc = col(o.acc); base(o);
  pool.put('rat', root, main, acc);
  pool.put('rat_tail', hang(a2, root, J('rat_tail'), 1, 0, Math.sin((o.walk || 0) * .5) * .35 + Math.sin(o.T * 2 + (o.seed || 0)) * .15), main, acc);
}

export function drawDragonfly(pool, o) {
  const main = col(o.main), acc = col(o.acc); base(o);
  pool.put('dragonfly', root, main, acc);
  const f = o.still ? .12 : Math.sin(o.T * 46 + (o.seed || 0)) * .5 + .12;
  pool.put('dragonfly_wing', hang(a2, root, J('dragonfly_wing'), 1, 0, 0, f), main, acc);
  pool.put('dragonfly_wing:R', hang(a2, root, J('dragonfly_wing'), -1, 0, 0, -f), main, acc);
}

export const LOOKS = {
  cat: [['#d98a45', '#fbeedd'], ['#77736f', '#f1eeea'], ['#33302f', '#f4f2ee'], ['#e9ddc9', '#8a6a55'], ['#b98d64', '#f7ead6'], ['#f3efe8', '#e8b27a']],
  dog: [['#c98f4e', '#f7e6c8', 'flop'], ['#54443a', '#f3e8da', 'flop'], ['#2f2d30', '#c98a4d', 'up'], ['#ece5d8', '#fffaf0', 'up'], ['#a5613a', '#fbf1e2', 'flop'], ['#8c8f97', '#f2f3f5', 'up']],
  unicorn: [['#fdfaff', '#d9a2ef'], ['#fffaf6', '#ffa9cb'], ['#f6fbff', '#8fc6f5'], ['#fff9ec', '#8fdcc4'], ['#f1ecfb', '#a896f2']],
  rat: [['#8a7b70', '#d9cabb'], ['#6d6460', '#c2b4a8'], ['#a08a76', '#e6d8c6'], ['#5a5353', '#a89c94']],
  dragonfly: [['#2f9fe0', '#9fe6ff'], ['#3cc27a', '#d5f7a8'], ['#e0483c', '#ffc07a'], ['#8a5be0', '#e3b8ff'], ['#f0a52a', '#fff0a0'], ['#18b6b0', '#c8fff2']]
};
export const PET_NAMES = { cat: ['Mittens', 'Pumpkin', 'Shadow', 'Biscuit', 'Clover', 'Tiger', 'Marble', 'Olive', 'Whiskers', 'Pebble'], dog: ['Buddy', 'Scout', 'Maple', 'Rusty', 'Daisy', 'Cooper', 'Bear', 'Poppy', 'Ranger', 'Waffles'] };
