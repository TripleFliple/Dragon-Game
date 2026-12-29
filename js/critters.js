// Small animals to hunt and pickups (fruit, treasures).  Animals live in two pools that follow the
// player (land and water), so a huge world costs no more than a small one.  Each animal is one of
// several species, chosen where it appears: rabbits and pheasants in open country, squirrels in
// woods, frogs at the edge of fresh water, crabs on beaches, ducks on the water and fish below.

import { TAU, clamp, angLerp } from './core.js';
import { mergePieces, animalParts, makePeopleMaterial } from './models.js';
import { PartPool, drawDragonfly, LOOKS } from './friends.js';
import { OUT } from './outline.js';
const THREE = window.THREE;

// food: [food, water(unused), grow], colours: coat (main) and markings (accent)
export const SPECIES = {
  rabbit:   { name: 'rabbit', plural: 'rabbits', pool: 'land', food: [38, 0, 32], main: ['#b89a78', '#8a6e55', '#d6c6b0', '#efe8dc', '#6e5a48', '#a07a58'], acc: ['#f4ede2', '#e8dccb'], fx: ['#ffffff', '#ffe6a1'] },
  squirrel: { name: 'squirrel', plural: 'squirrels', pool: 'land', food: [26, 0, 24], main: ['#a4552a', '#8a4a28', '#6e5a4e', '#b8662e'], acc: ['#efe0c8', '#e8d6bc'], fx: ['#ffb06a', '#ffe6a1'] },
  pheasant: { name: 'pheasant', plural: 'pheasants', pool: 'land', food: [44, 0, 36], main: ['#b0602e', '#9a5a30', '#c07a3a'], acc: ['#1f5a40', '#2a4a6a'], fx: ['#ffb03a', '#3ad08a'] },
  frog:     { name: 'frog', plural: 'frogs', pool: 'land', food: [18, 0, 18], main: ['#5f9a3c', '#7aa83a', '#4a8a5a', '#8a9a3a'], acc: ['#e0d890', '#d8e0a0'], fx: ['#8aff6a', '#ffffff'] },
  crab:     { name: 'crab', plural: 'crabs', pool: 'land', food: [24, 0, 22], main: ['#d0562a', '#e0743a', '#b0442a', '#c86a4a'], acc: ['#f4d6a8', '#f0c8a0'], fx: ['#ff7a4a', '#ffd0a0'] },
  dragonfly: { name: 'dragonfly', plural: 'dragonflies', pool: 'land', food: [14, 0, 14], main: LOOKS.dragonfly.map(l => l[0]), acc: LOOKS.dragonfly.map(l => l[1]), fx: ['#9fe6ff', '#fff0a0', '#ffffff'] },
  duck:     { name: 'duck', plural: 'ducks', pool: 'water', food: [36, 0, 30], main: ['#8a7660', '#7a6a58', '#9a8a70'], acc: ['#2f7a44', '#5a4a3a', '#7a5a3a'], fx: ['#ffffff', '#7ad37a'] },
  fish:     { name: 'fish', plural: 'fish', pool: 'water', food: [32, 6, 28], main: ['#ff8c3a', '#ffd23f', '#ff6fb5', '#7ad3ff', '#b28dff', '#9ab0b8', '#c8a868'], acc: ['#f8f2e4', '#fff8e8'], fx: ['#ff8c3a', '#7ad3ff'] }
};
const BAD_LAND = new Set(['ocean', 'lake', 'volcano', 'glacier']);
const WOODS = new Set(['forest', 'taiga', 'jungle']), OPEN = new Set(['meadow', 'savanna']), FROGGY = new Set(['swamp', 'meadow', 'forest', 'jungle', 'savanna', 'taiga']);

// which species could live at x,z (used when an animal appears, and for picking what a town asks you to catch)
export function speciesAt(w, x, z) {
  const b = w.biomeAt(x, z), h = w.heightAt(x, z), wl = w.waterAt(x, z);
  if (h < wl - .5) { const out = ['fish']; if (h < wl - .7) out.push('duck'); return out; }
  if (h < wl + .3 || BAD_LAND.has(b)) return [];
  let nearSea = b === 'beach', nearFresh = false;
  for (let k = 0; k < 4; k++) { const a = k * TAU / 4, sx = x + Math.cos(a) * 4, sz = z + Math.sin(a) * 4; if (w.heightAt(sx, sz) < w.waterAt(sx, sz) - .2) { if (w.biomeAt(sx, sz) === 'ocean') nearSea = true; else nearFresh = true; } }
  const out = ['rabbit'];
  if (nearSea) out.push('crab', 'crab');
  if (nearFresh && FROGGY.has(b)) out.push('frog', 'frog');
  if (WOODS.has(b)) out.push('squirrel', 'squirrel');
  if (OPEN.has(b)) out.push('pheasant', 'dragonfly', 'dragonfly');
  else if (nearFresh) out.push('dragonfly');
  return out;
}

export class Critters {
  constructor(game, n) {
    this.g = game; this.land = []; this.fish = [];
    this.n = n; this.meshes = {}; this.tailMesh = null;
    const fancy = animalParts.ready, mat = makePeopleMaterial();
    // simple stand-in shapes when the animal models are missing
    const bun = mergePieces([{ g: new THREE.IcosahedronGeometry(.35, 1), c: '#ffffff', p: [0, .3, 0], s: [1, .85, 1.2] }, { g: new THREE.IcosahedronGeometry(.24, 1), c: '#ffffff', p: [0, .58, .3] }, { g: new THREE.SphereGeometry(.04, 6, 4), c: '#222222', p: [-.1, .62, .5] }, { g: new THREE.SphereGeometry(.04, 6, 4), c: '#222222', p: [.1, .62, .5] }]);
    const fsh = mergePieces([{ g: new THREE.IcosahedronGeometry(.3, 1), c: '#ffffff', s: [.5, .75, 1.3] }, { g: new THREE.BoxGeometry(.04, .34, .26), c: '#ffffff', p: [0, 0, -.48] }]);
    const withTint = g => { const n = g.attributes.position.count, t = new Uint8Array(n * 3); for (let i = 0; i < n; i++) t[i * 3 + 1] = 255; g.setAttribute('tw', new THREE.BufferAttribute(t, 3, true)); return g; };
    const mk = (geo) => {
      const g = new THREE.BufferGeometry(); for (const a of ['position', 'normal', 'color', 'tw']) g.setAttribute(a, geo.attributes[a]); g.setIndex(geo.index);
      const att = () => { const b = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3); b.setUsage(THREE.DynamicDrawUsage); return b; };
      g.setAttribute('iSkin', att()); g.setAttribute('iMain', att()); g.setAttribute('iAcc', att());
      const m = new THREE.InstancedMesh(g, mat, n); m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; game.scene.add(m); return { m, g, n: 0 };
    };
    for (const k in SPECIES) if (k !== 'dragonfly') this.meshes[k] = mk(fancy ? animalParts.geo[k] : withTint(SPECIES[k].pool === 'water' ? fsh : bun));
    if (fancy) this.tailMesh = mk(animalParts.geo.fish_tail);
    this.flies = new PartPool(game.scene, n);
    for (let i = 0; i < n; i++) { this.land.push({ alive: false, t: Math.random() * 2, y: -999 }); this.fish.push({ alive: false, t: Math.random() * 2, y: -999 }); }
    this.m = new THREE.Matrix4(); this.l = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.v = new THREE.Vector3(); this.s = new THREE.Vector3(1, 1, 1); this.c1 = new THREE.Color(); this.c2 = new THREE.Color(); this.white = new THREE.Color(1, 1, 1);
    this.spawnR = [35, 120];
  }
  // the job a town gave asks for this species: help it turn up
  wanted() { const q = this.g.save.quest; if (!q || q.type !== 'hunt' || q.have >= q.need) return null; return q.kind === 'land' ? 'rabbit' : q.kind; }
  setup(o, sp, x, y, z) {
    const S = SPECIES[sp];
    Object.assign(o, { sp, x, y, z, alive: true, dizzy: 0, flee: 0, tired: 0, dir: Math.random() * TAU, ph: Math.random() * 6, turn: 0, walk: false, act: 0, fly: 0, hop: 0, gy: y,
      c: S.main[Math.floor(Math.random() * S.main.length)], ca: S.acc[Math.floor(Math.random() * S.acc.length)], k: .9 + Math.random() * .2 });
  }
  spawnLand(b) {
    const P = this.g.P, w = this.g.world, want = this.wanted();
    for (let k = 0; k < 8; k++) {
      const a = Math.random() * TAU, d = this.spawnR[0] + Math.random() * (this.spawnR[1] - this.spawnR[0]), x = P.pos.x + Math.cos(a) * d, z = P.pos.z + Math.sin(a) * d;
      if (w.settlementAt(x, z, 4)) continue;
      const can = speciesAt(w, x, z).filter(s => SPECIES[s].pool === 'land'); if (!can.length) continue;
      const sp = want && can.includes(want) && Math.random() < .6 ? want : can[Math.floor(Math.random() * can.length)];
      this.setup(b, sp, x, w.heightAt(x, z), z); if (sp === 'dragonfly') { b.hx = x; b.hz = z; b.alt = .9 + Math.random() * 1.3; b.lift = b.alt; b.tx = x; b.tz = z; const l = LOOKS.dragonfly[Math.floor(Math.random() * LOOKS.dragonfly.length)]; b.c = l[0]; b.ca = l[1]; } return true;
    }
    return false;
  }
  spawnFish(f) {
    const P = this.g.P, w = this.g.world, want = this.wanted();
    for (let k = 0; k < 8; k++) {
      const a = Math.random() * TAU, d = this.spawnR[0] + Math.random() * (this.spawnR[1] - this.spawnR[0]), x = P.pos.x + Math.cos(a) * d, z = P.pos.z + Math.sin(a) * d, h = w.heightAt(x, z), wl = w.waterAt(x, z);
      const duck = (want === 'duck' ? Math.random() < .6 : Math.random() < .25) && h < wl - .7;
      if (duck) { this.setup(f, 'duck', x, wl, z); return true; }
      if (h > wl - 1.6) continue;
      this.setup(f, 'fish', x, Math.max(h + .6, wl - .6 - Math.random() * Math.min(6, wl - h - 1)), z); return true;
    }
    return false;
  }
  put(sp, mat, o) {
    const p = this.meshes[sp]; if (p.n >= this.n) return; const i = p.n++;
    p.m.setMatrixAt(i, mat); if (OUT.obj === o) OUT.part(p.g, mat); this.c1.set(o.c); this.c2.set(o.ca);
    p.g.attributes.iSkin.setXYZ(i, 1, 1, 1); p.g.attributes.iMain.setXYZ(i, this.c1.r, this.c1.g, this.c1.b); p.g.attributes.iAcc.setXYZ(i, this.c2.r, this.c2.g, this.c2.b);
  }
  // one land animal: moves its own way, flees the dragon, and is drawn
  stepLand(b, dt, d, dx, dz) {
    if (b.sp === 'dragonfly') return this.stepFly(b, dt, d, dx, dz);
    const g = this.g, P = g.P, w = g.world, sp = b.sp, near = d < (sp === 'frog' || sp === 'crab' ? 5 : 7) && b.tired <= 0 && P.mode !== 'climb';
    let speed = 0, lift = 0, pitch = 0, roll = 0, side = false;
    if (b.dizzy > 0) { b.dizzy -= dt; b.dir += dt * 7; }
    else {
      if (near) { b.flee += dt; if (b.flee > 3) { b.tired = 1.8; b.flee = 0; } } else b.tired -= dt;
      const away = Math.atan2(dx, dz);
      if (sp === 'rabbit') {
        if (near) { b.dir = angLerp(b.dir, away, .2); speed = 5.5; } else { b.turn -= dt; if (b.turn < 0) { b.dir += (Math.random() - .5) * 2; b.turn = 1 + Math.random() * 2; b.walk = Math.random() < .6; } speed = b.walk ? 1.5 : 0; }
        b.ph += dt * (speed > 0 ? 11 : 0); lift = Math.abs(Math.sin(b.ph)) * (speed > 3 ? .5 : .25); pitch = Math.sin(b.ph * 2) * .12 * (speed > 0);
      } else if (sp === 'squirrel') {           // dashes and stops, a quick bob
        if (near) { b.dir = angLerp(b.dir, away + Math.sin(g.T * 3 + b.x) * .6, .25); speed = 6.8; }
        else { b.turn -= dt; if (b.turn < 0) { b.walk = !b.walk; b.turn = b.walk ? .5 + Math.random() * .8 : .8 + Math.random() * 2; if (b.walk) b.dir += (Math.random() - .5) * 3; } speed = b.walk ? 3.2 : 0; }
        b.ph += dt * (speed > 0 ? 18 : 0); lift = Math.abs(Math.sin(b.ph)) * .1; pitch = speed ? -.1 : Math.sin(g.T * 9 + b.z) * .04;
      } else if (sp === 'pheasant') {           // walks with a nodding head; runs, then flutters up when you get close
        if (near) { b.dir = angLerp(b.dir, away, .15); speed = 6.2; if (d < 4.5 && b.fly <= 0) b.fly = 1.6; } else { b.turn -= dt; if (b.turn < 0) { b.dir += (Math.random() - .5) * 1.6; b.turn = 1.5 + Math.random() * 2.5; b.walk = Math.random() < .7; } speed = b.walk ? .9 : 0; }
        if (b.fly > 0) { b.fly -= dt; lift = Math.sin(clamp(1 - b.fly / 1.6, 0, 1) * Math.PI) * 1.6; speed = 7.5; pitch = -.2; }
        b.ph += dt * (speed > 0 ? 9 : 0); pitch += Math.sin(b.ph) * .06;
      } else if (sp === 'frog') {               // sits, then leaps; leaps quickly away when chased
        b.act -= dt;
        if (b.hop > 0) { b.hop -= dt; speed = near ? 4.5 : 2.6; const t = 1 - b.hop / .45; lift = Math.sin(t * Math.PI) * (near ? .55 : .35); pitch = (.5 - t) * .8; }
        else if (b.act <= 0) { b.hop = .45; b.act = near ? .55 : 1.2 + Math.random() * 3; b.dir = near ? away + (Math.random() - .5) : b.dir + (Math.random() - .5) * 2; }
      } else if (sp === 'crab') {               // scuttles sideways
        side = true;
        if (near) { b.dir = angLerp(b.dir, away - Math.PI / 2, .2); speed = 4.2; } else { b.turn -= dt; if (b.turn < 0) { b.walk = Math.random() < .6; b.turn = .8 + Math.random() * 2; if (Math.random() < .3) b.dir += Math.PI; } speed = b.walk ? 1.3 : 0; }
        b.ph += dt * (speed > 0 ? 16 : 0); lift = Math.abs(Math.sin(b.ph)) * .04; roll = Math.sin(b.ph) * .08;
      }
      const mv = side ? b.dir + Math.PI / 2 : b.dir;
      const nx = b.x + Math.sin(mv) * speed * dt, nz = b.z + Math.cos(mv) * speed * dt, nh = w.heightAt(nx, nz);
      const wet = sp === 'frog' ? nh < w.waterAt(nx, nz) - .6 : nh < w.waterAt(nx, nz) + .3;
      if (wet || w.settlementAt(nx, nz, 2)) b.dir += Math.PI * .8; else { b.x = nx; b.z = nz; }
    }
    b.gy = Math.max(w.heightAt(b.x, b.z), sp === 'frog' ? w.waterAt(b.x, b.z) - .05 : -1e9);
    b.y = b.gy + (b.dizzy > 0 ? 0 : lift);
    this.e.set(pitch, b.dir, roll + (b.dizzy > 0 ? Math.sin(g.T * 12) * .3 : 0)); this.q.setFromEuler(this.e); const k = b.k;
    this.m.compose(this.v.set(b.x, b.y, b.z), this.q, this.s.set(k, k, k)); this.put(sp, this.m, b);
  }
  // dragonflies hang still in the air, then zip off to a new spot; chased, they zip away and get tired
  stepFly(b, dt, d, dx, dz) {
    const g = this.g, w = g.world; let pitch = .05, roll = 0;
    if (b.dizzy > 0) { b.dizzy -= dt; b.dir += dt * 9; roll = Math.sin(g.T * 14) * .5; b.lift = Math.max(.25, b.lift - dt * 1.5); }
    else {
      b.act -= dt; b.tired -= dt; const near = d < 6 && b.tired <= 0;
      if (near && b.act < .5 || b.act <= 0) {
        if (near) { b.flee++; if (b.flee > 3) { b.tired = 3; b.flee = 0; } }
        const a = near ? Math.atan2(dx, dz) + (Math.random() - .5) * 1.6 : Math.random() * TAU, e = near ? 7 : 2 + Math.random() * 6;
        b.tx = b.x + Math.sin(a) * e; b.tz = b.z + Math.cos(a) * e; if (!near && Math.hypot(b.tx - b.hx, b.tz - b.hz) > 16) { b.tx = b.hx; b.tz = b.hz; } b.alt = .8 + Math.random() * 1.5; b.act = near ? 1 : 1.2 + Math.random() * 2.6;
      }
      const ex = b.tx - b.x, ez = b.tz - b.z, ed = Math.hypot(ex, ez), v = Math.min(ed * 5, 11);
      if (ed > .15) { b.dir = angLerp(b.dir, Math.atan2(ex, ez), 1 - Math.exp(-dt * 12)); b.x += ex / ed * v * dt; b.z += ez / ed * v * dt; pitch = v * .025; } else b.dir += Math.sin(g.T * .8 + b.ph) * dt * .8;
      b.lift += (b.alt - b.lift) * (1 - Math.exp(-dt * 3));
    }
    b.gy = Math.max(w.heightAt(b.x, b.z), w.waterAt(b.x, b.z)); b.y = b.gy + b.lift + Math.sin(g.T * 3 + b.ph) * .07;
    OUT.is(b); drawDragonfly(this.flies, { x: b.x, y: b.y, z: b.z, yaw: b.dir, pitch, roll, k: b.k * 1.05, main: b.c, acc: b.ca, T: g.T, seed: b.ph }); OUT.on = false;
  }
  update(dt) {
    const g = this.g, P = g.P, w = g.world;
    for (const k in this.meshes) this.meshes[k].n = 0;
    this.flies.begin();
    for (const b of this.land) {
      const dx = (b.x || 0) - P.pos.x, dz = (b.z || 0) - P.pos.z, d = Math.hypot(dx, dz);
      if (!b.alive || d > 160) { b.t -= dt; if (b.t <= 0) { b.t = 1 + Math.random() * 2; if (!this.spawnLand(b)) b.alive = false; } if (!b.alive) continue; }
      this.stepLand(b, dt, d, dx, dz);
    }
    for (const f of this.fish) {
      const dx = (f.x || 0) - P.pos.x, dz = (f.z || 0) - P.pos.z, d = Math.hypot(dx, dz);
      if (!f.alive || d > 150) { f.t -= dt; if (f.t <= 0) { f.t = 1 + Math.random() * 2; if (!this.spawnFish(f)) f.alive = false; } if (!f.alive) continue; }
      if (f.sp === 'duck') { this.stepDuck(f, dt, d, dx, dz); continue; }
      let roll = 0, sp = 1.3;
      if (f.dizzy > 0) { f.dizzy -= dt; roll = g.T * 6; sp = 0; }
      else {
        if (P.mode === 'swim' && d < 4.5 && Math.abs(f.y - P.pos.y) < 3) { f.dir = angLerp(f.dir, Math.atan2(dx, dz), .15); sp = 3.4; }
        else { f.turn -= dt; if (f.turn < 0) { f.dir += (Math.random() - .5) * 2.2; f.turn = 1 + Math.random() * 2.5; } }
        const nx = f.x + Math.sin(f.dir) * sp * dt, nz = f.z + Math.cos(f.dir) * sp * dt;
        if (w.heightAt(nx, nz) > f.y - .4 || w.waterAt(nx, nz) < f.y + .3) f.dir += Math.PI * .7; else { f.x = nx; f.z = nz; }
      }
      f.ph += dt * (4 + sp * 3);
      const wag = Math.sin(f.ph) * (.12 + sp * .05);
      this.e.set(0, f.dir + wag * .4, roll); this.q.setFromEuler(this.e); const k = f.k;
      this.m.compose(this.v.set(f.x, f.y + Math.sin(g.T * 2 + f.x) * .12, f.z), this.q, this.s.set(k, k, k)); this.put('fish', this.m, f);
      if (this.tailMesh) {   // the tail swings the other way from the body
        const tj = animalParts.meta.tailJoint; this.e.set(0, -wag * 2.2, 0); this.q.setFromEuler(this.e); this.l.compose(this.v.set(tj[0], tj[1], tj[2]), this.q, this.s.set(1, 1, 1)); this.l.premultiply(this.m);
        const p = this.tailMesh; if (p.n < this.n) { const i = p.n++; p.m.setMatrixAt(i, this.l); if (OUT.obj === f) OUT.part(p.g, this.l); this.c1.set(f.c); p.g.attributes.iSkin.setXYZ(i, 1, 1, 1); p.g.attributes.iMain.setXYZ(i, this.c1.r, this.c1.g, this.c1.b); p.g.attributes.iAcc.setXYZ(i, 1, 1, 1); }
      }
    }
    const all = Object.values(this.meshes); if (this.tailMesh) all.push(this.tailMesh);
    for (const p of all) { p.m.count = p.n; if (p.n) { p.m.instanceMatrix.needsUpdate = true; const a = p.g.attributes; a.iSkin.needsUpdate = a.iMain.needsUpdate = a.iAcc.needsUpdate = true; } }
    if (this.tailMesh) this.tailMesh.n = 0;
    this.flies.end();
  }
  // ducks paddle about; chased, they splash up and fly off a little way
  stepDuck(f, dt, d, dx, dz) {
    const g = this.g, P = g.P, w = g.world;
    let speed = .7, lift = 0, pitch = 0;
    if (f.dizzy > 0) { f.dizzy -= dt; f.dir += dt * 6; speed = 0; f.fly = 0; }
    else {
      if (d < 6 && f.fly <= 0 && f.tired <= 0) { f.fly = 3; f.dir = Math.atan2(dx, dz); g.fx.emit(this.v.set(f.x, f.gy, f.z), ['#ffffff', '#bfe9ff'], 6, 1.5, .3, .6, -2); }
      f.tired -= dt;
      if (f.fly > 0) { f.fly -= dt; const t = 1 - f.fly / 3; lift = Math.sin(t * Math.PI) * 4.5; speed = 7; pitch = -.25 * Math.cos(t * Math.PI); if (f.fly <= 0) f.tired = 2.5; }
      else { f.turn -= dt; if (f.turn < 0) { f.dir += (Math.random() - .5) * 1.8; f.turn = 1.5 + Math.random() * 3; } }
      const nx = f.x + Math.sin(f.dir) * speed * dt, nz = f.z + Math.cos(f.dir) * speed * dt;
      if (f.fly <= 0 && w.heightAt(nx, nz) > w.waterAt(nx, nz) - .6) f.dir += Math.PI * .7; else { f.x = nx; f.z = nz; }
    }
    f.gy = w.waterAt(f.x, f.z); f.y = f.gy - .02 + lift + (lift ? 0 : Math.sin(g.T * 2.2 + f.x) * .03);
    this.e.set(pitch, f.dir, lift ? Math.sin(g.T * 14) * .12 : 0); this.q.setFromEuler(this.e); const k = f.k;
    this.m.compose(this.v.set(f.x, f.y, f.z), this.q, this.s.set(k, k, k)); this.put('duck', this.m, f);
  }
  daze(inCone) {
    for (const b of this.land) if (b.alive && !b.dizzy && inCone(b.x, b.y + .3, b.z)) { b.dizzy = 4; this.g.hint('daze', 'Your breath made it dizzy. Grab it quickly!', 2.5); }
    for (const f of this.fish) if (f.alive && !f.dizzy && inCone(f.x, f.y, f.z)) f.dizzy = 4;
  }
  // animals the mouth can reach: see(animal, distance)
  each(m, reach, see) {
    for (const b of this.land) if (b.alive) { const d = Math.hypot(b.x - m.x, b.y + .3 - m.y, b.z - m.z); if (d < reach + .3) see(b, d); }
    for (const f of this.fish) if (f.alive) { const d = Math.hypot(f.x - m.x, f.y - m.y, f.z - m.z); if (d < reach + .3) see(f, d); }
  }
  catch(o) { o.alive = false; o.t = 6 + Math.random() * 6; }
}

// Fruit, treasures, the lost item of a job, and the bag dropped where you fell.
export class Pickups {
  constructor(game, foodGrid) {
    this.g = game; this.foodGrid = foodGrid;
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const fruit = mergePieces([{ g: new THREE.IcosahedronGeometry(.27, 1), c: '#ffffff' }, { g: new THREE.BoxGeometry(.18, .04, .1), c: '#3a9a3a', p: [.06, .27, 0] }]);
    this.fruitMesh = new THREE.InstancedMesh(fruit, mat, 160); this.fruitMesh.frustumCulled = false; this.fruitMesh.setColorAt(0, new THREE.Color()); game.scene.add(this.fruitMesh);
    const gem = new THREE.OctahedronGeometry(.32, 0);
    this.gemMesh = new THREE.InstancedMesh(gem, new THREE.MeshBasicMaterial({ color: '#ffffff' }), 80); this.gemMesh.frustumCulled = false; this.gemMesh.setColorAt(0, new THREE.Color()); game.scene.add(this.gemMesh);
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.v = new THREE.Vector3(); this.s = new THREE.Vector3(); this.col = new THREE.Color();
    this.found = new Set(game.save.found || []);
  }
  // things that sparkle: treasures, the job item, the dropped bag
  sparkles() {
    const g = this.g, list = [];
    for (const t of g.world.treasures) if (!this.found.has(t.id)) list.push(t);
    const q = g.save.quest; if (q && q.type === 'fetch' && !q.got) list.push({ id: 'quest', kind: 'quest', x: q.x, y: q.y, z: q.z });
    const b = g.save.bag; if (b) list.push({ id: 'bag', kind: 'bag', x: b.x, y: b.y, z: b.z });
    for (const d of g.save.dropped || []) list.push(d);                 // things the dragon put down
    return list;
  }
  update(dt) {
    const g = this.g, P = g.P;
    let n = 0;
    this.foodGrid.query(P.pos.x, P.pos.z, 110, f => {
      if (!f.alive) { f.t -= dt; if (f.t <= 0) f.alive = true; return; }
      if (n >= 160) return false;
      const s = f.golden ? 1.7 : 1; this.e.set(0, f.golden ? g.T * 2 : 0, 0); this.q.setFromEuler(this.e);
      this.m.compose(this.v.set(f.x, f.y, f.z), this.q, this.s.set(s, s, s)); if (OUT.obj === f) OUT.part(this.fruitMesh.geometry, this.m); this.fruitMesh.setMatrixAt(n, this.m); this.fruitMesh.setColorAt(n++, this.col.set(f.golden ? '#ffd23f' : f.color));
    });
    this.fruitMesh.count = n; this.fruitMesh.instanceMatrix.needsUpdate = true; this.fruitMesh.instanceColor.needsUpdate = true;
    n = 0;
    const GC = { gem: '#9b6bff', shell: '#ffd6e7', pearl: '#f4f4ff', feather: '#6fd3ff', coin: '#ffd23f', quest: '#ff7b39', bag: '#ff4d8a' };
    for (const t of this.sparkles()) {
      if (Math.hypot(t.x - P.pos.x, t.z - P.pos.z) > 220 || n >= 80) continue;
      const big = t.kind === 'quest' || t.kind === 'bag' ? 1.6 : 1;
      this.e.set(0, g.T * 2 + t.x, 0); this.q.setFromEuler(this.e); this.m.compose(this.v.set(t.x, t.y + .35 + Math.sin(g.T * 3 + t.z) * .15, t.z), this.q, this.s.set(big, big * 1.3, big));
      if (OUT.obj && (OUT.obj === t || t.id && OUT.obj.id === t.id && OUT.obj.kind === t.kind)) OUT.part(this.gemMesh.geometry, this.m); this.gemMesh.setMatrixAt(n, this.m); this.gemMesh.setColorAt(n++, this.col.set(GC[t.kind] || '#ffffff'));
      if (Math.random() < dt * 2) g.fx.emit(this.v.set(t.x, t.y + .6, t.z), ['#ffffff', GC[t.kind] || '#fff'], 1, .6, .25, .8, -.5);
    }
    this.gemMesh.count = n; this.gemMesh.instanceMatrix.needsUpdate = true; this.gemMesh.instanceColor.needsUpdate = true;
  }
  eachFood(m, reach, see) { this.foodGrid.query(m.x, m.z, reach + 1, f => { if (!f.alive) return; const d = Math.hypot(f.x - m.x, f.y - m.y, f.z - m.z); if (d < reach) see(f, d); }); }
  eachSparkle(m, reach, see) { for (const t of this.sparkles()) { const d = Math.hypot(t.x - m.x, t.y + .3 - m.y, t.z - m.z); if (d < reach) see(t, d); } }
}
