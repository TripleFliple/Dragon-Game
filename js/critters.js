// Small animals to hunt (puffhoppers on land, fish in water) and pickups
// (fruit, treasures). Animals live in a pool that follows the player, so a
// huge world costs no more than a small one.

import { TAU, clamp, angLerp } from './core.js';
import { mergePieces } from './models.js';
const THREE = window.THREE;

const BAD_LAND = new Set(['ocean', 'lake', 'volcano', 'glacier']);
export class Critters {
  constructor(game, n) {
    this.g = game; this.land = []; this.fish = [];
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const bun = mergePieces([
      { g: new THREE.IcosahedronGeometry(.35, 1), c: '#ffffff', p: [0, .3, 0], s: [1, .85, 1.2] }, { g: new THREE.IcosahedronGeometry(.24, 1), c: '#ffffff', p: [0, .58, .3] },
      { g: new THREE.BoxGeometry(.07, .34, .11), c: '#ffffff', p: [-.09, .88, .24], r: [0, 0, -.15] }, { g: new THREE.BoxGeometry(.07, .34, .11), c: '#ffffff', p: [.09, .88, .24], r: [0, 0, .15] },
      { g: new THREE.SphereGeometry(.04, 6, 4), c: '#222222', p: [-.1, .62, .5] }, { g: new THREE.SphereGeometry(.04, 6, 4), c: '#222222', p: [.1, .62, .5] }, { g: new THREE.IcosahedronGeometry(.12, 0), c: '#ffb3c7', p: [0, .35, -.42] }]);
    const fsh = mergePieces([{ g: new THREE.IcosahedronGeometry(.3, 1), c: '#ffffff', s: [.5, .75, 1.3] }, { g: new THREE.BoxGeometry(.04, .34, .26), c: '#ffffff', p: [0, 0, -.48] }, { g: new THREE.SphereGeometry(.04, 6, 4), c: '#222222', p: [.12, .06, .25] }]);
    this.bunMesh = new THREE.InstancedMesh(bun, mat, n); this.fishMesh = new THREE.InstancedMesh(fsh, mat, n);
    for (const m of [this.bunMesh, this.fishMesh]) { m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.setColorAt(0, new THREE.Color()); game.scene.add(m); }
    const BC = ['#ffffff', '#e8d2b0', '#c9c3bd', '#f3e3c8', '#d9b48a'], FC = ['#ff8c3a', '#ffd23f', '#ff6fb5', '#7ad3ff', '#b28dff'];
    for (let i = 0; i < n; i++) { this.land.push({ x: 0, z: 0, y: -999, dir: 0, ph: 0, turn: 0, flee: 0, tired: 0, dizzy: 0, alive: false, t: Math.random() * 2, c: BC[i % BC.length] }); this.fish.push({ x: 0, z: 0, y: -999, dir: 0, turn: 0, dizzy: 0, alive: false, t: Math.random() * 2, c: FC[i % FC.length] }); }
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.v = new THREE.Vector3(); this.s = new THREE.Vector3(1, 1, 1); this.col = new THREE.Color();
    this.spawnR = [35, 120];
  }
  spawnLand(b) {
    const P = this.g.P, w = this.g.world;
    for (let k = 0; k < 6; k++) {
      const a = Math.random() * TAU, d = this.spawnR[0] + Math.random() * (this.spawnR[1] - this.spawnR[0]), x = P.pos.x + Math.cos(a) * d, z = P.pos.z + Math.sin(a) * d, h = w.heightAt(x, z);
      if (h < w.waterAt(x, z) + .3 || BAD_LAND.has(w.biomeAt(x, z)) || w.settlementAt(x, z, 4)) continue;
      Object.assign(b, { x, z, y: h, alive: true, dizzy: 0, flee: 0, tired: 0 }); return true;
    }
    return false;
  }
  spawnFish(f) {
    const P = this.g.P, w = this.g.world;
    for (let k = 0; k < 6; k++) {
      const a = Math.random() * TAU, d = this.spawnR[0] + Math.random() * (this.spawnR[1] - this.spawnR[0]), x = P.pos.x + Math.cos(a) * d, z = P.pos.z + Math.sin(a) * d, h = w.heightAt(x, z), wl = w.waterAt(x, z);
      if (h > wl - 1.6) continue;
      Object.assign(f, { x, z, y: Math.max(h + .6, wl - .6 - Math.random() * Math.min(6, wl - h - 1)), alive: true, dizzy: 0 }); return true;
    }
    return false;
  }
  update(dt) {
    const g = this.g, P = g.P, w = g.world;
    let n = 0;
    for (const b of this.land) {
      const dx = b.x - P.pos.x, dz = b.z - P.pos.z, d = Math.hypot(dx, dz);
      if (!b.alive || d > 160) { b.t -= dt; if (b.t <= 0) { b.t = 1 + Math.random() * 2; if (!this.spawnLand(b)) b.alive = false; } if (!b.alive) continue; }
      if (b.dizzy > 0) { b.dizzy -= dt; b.dir += dt * 7; }
      else {
        let sp = 0;
        if (d < 7 && b.tired <= 0 && P.mode !== 'climb') { b.flee += dt; b.dir = angLerp(b.dir, Math.atan2(dx, dz), .2); sp = 5.5; if (b.flee > 3) { b.tired = 1.8; b.flee = 0; } }
        else { b.tired -= dt; b.turn -= dt; if (b.turn < 0) { b.dir += (Math.random() - .5) * 2; b.turn = 1 + Math.random() * 2; b.walk = Math.random() < .6; } sp = b.walk ? 1.5 : 0; }
        const nx = b.x + Math.sin(b.dir) * sp * dt, nz = b.z + Math.cos(b.dir) * sp * dt, nh = w.heightAt(nx, nz);
        if (nh < w.waterAt(nx, nz) + .3 || w.settlementAt(nx, nz, 2)) b.dir += Math.PI * .8; else { b.x = nx; b.z = nz; }
        b.ph += dt * (sp > 0 ? 11 : 0);
      }
      b.y = w.heightAt(b.x, b.z) + (b.dizzy > 0 ? 0 : Math.abs(Math.sin(b.ph)) * .5);
      this.e.set(0, b.dir, 0); this.q.setFromEuler(this.e); this.m.compose(this.v.set(b.x, b.y, b.z), this.q, this.s.set(.85, .85, .85));
      this.bunMesh.setMatrixAt(n, this.m); this.bunMesh.setColorAt(n++, this.col.set(b.c));
    }
    this.bunMesh.count = n; this.bunMesh.instanceMatrix.needsUpdate = true; this.bunMesh.instanceColor.needsUpdate = true;
    n = 0;
    for (const f of this.fish) {
      const dx = f.x - P.pos.x, dz = f.z - P.pos.z, d = Math.hypot(dx, dz);
      if (!f.alive || d > 150) { f.t -= dt; if (f.t <= 0) { f.t = 1 + Math.random() * 2; if (!this.spawnFish(f)) f.alive = false; } if (!f.alive) continue; }
      let roll = 0;
      if (f.dizzy > 0) { f.dizzy -= dt; roll = g.T * 6; }
      else {
        let sp = 1.3;
        if (P.mode === 'swim' && d < 4.5 && Math.abs(f.y - P.pos.y) < 3) { f.dir = angLerp(f.dir, Math.atan2(dx, dz), .15); sp = 3.4; }
        else { f.turn -= dt; if (f.turn < 0) { f.dir += (Math.random() - .5) * 2.2; f.turn = 1 + Math.random() * 2.5; } }
        const nx = f.x + Math.sin(f.dir) * sp * dt, nz = f.z + Math.cos(f.dir) * sp * dt;
        if (w.heightAt(nx, nz) > f.y - .4 || w.waterAt(nx, nz) < f.y + .3) f.dir += Math.PI * .7; else { f.x = nx; f.z = nz; }
      }
      this.e.set(0, f.dir, roll); this.q.setFromEuler(this.e); this.m.compose(this.v.set(f.x, f.y + Math.sin(g.T * 2 + f.x) * .12, f.z), this.q, this.s.set(1, 1, 1));
      this.fishMesh.setMatrixAt(n, this.m); this.fishMesh.setColorAt(n++, this.col.set(f.c));
    }
    this.fishMesh.count = n; this.fishMesh.instanceMatrix.needsUpdate = true; this.fishMesh.instanceColor.needsUpdate = true;
  }
  daze(inCone) {
    for (const b of this.land) if (b.alive && !b.dizzy && inCone(b.x, b.y + .3, b.z)) { b.dizzy = 4; this.g.hint('daze', 'Your breath made it dizzy. Grab it quickly!', 2.5); }
    for (const f of this.fish) if (f.alive && !f.dizzy && inCone(f.x, f.y, f.z)) f.dizzy = 4;
  }
  nearest(m, reach) {
    let best = null, bd = reach;
    for (const b of this.land) if (b.alive) { const d = Math.hypot(b.x - m.x, b.y + .4 - m.y, b.z - m.z); if (d < bd + .3) { bd = d; best = { type: 'land', o: b }; } }
    for (const f of this.fish) if (f.alive) { const d = Math.hypot(f.x - m.x, f.y - m.y, f.z - m.z); if (d < bd + .3) { bd = d; best = { type: 'fish', o: f }; } }
    return best;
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
    return list;
  }
  update(dt) {
    const g = this.g, P = g.P;
    let n = 0;
    this.foodGrid.query(P.pos.x, P.pos.z, 110, f => {
      if (!f.alive) { f.t -= dt; if (f.t <= 0) f.alive = true; return; }
      if (n >= 160) return false;
      const s = f.golden ? 1.7 : 1; this.e.set(0, f.golden ? g.T * 2 : 0, 0); this.q.setFromEuler(this.e);
      this.m.compose(this.v.set(f.x, f.y, f.z), this.q, this.s.set(s, s, s)); this.fruitMesh.setMatrixAt(n, this.m); this.fruitMesh.setColorAt(n++, this.col.set(f.golden ? '#ffd23f' : f.color));
    });
    this.fruitMesh.count = n; this.fruitMesh.instanceMatrix.needsUpdate = true; this.fruitMesh.instanceColor.needsUpdate = true;
    n = 0;
    const GC = { gem: '#9b6bff', shell: '#ffd6e7', pearl: '#f4f4ff', feather: '#6fd3ff', coin: '#ffd23f', quest: '#ff7b39', bag: '#ff4d8a' };
    for (const t of this.sparkles()) {
      if (Math.hypot(t.x - P.pos.x, t.z - P.pos.z) > 220 || n >= 80) continue;
      const big = t.kind === 'quest' || t.kind === 'bag' ? 1.6 : 1;
      this.e.set(0, g.T * 2 + t.x, 0); this.q.setFromEuler(this.e); this.m.compose(this.v.set(t.x, t.y + .35 + Math.sin(g.T * 3 + t.z) * .15, t.z), this.q, this.s.set(big, big * 1.3, big));
      this.gemMesh.setMatrixAt(n, this.m); this.gemMesh.setColorAt(n++, this.col.set(GC[t.kind] || '#ffffff'));
      if (Math.random() < dt * 2) g.fx.emit(this.v.set(t.x, t.y + .6, t.z), ['#ffffff', GC[t.kind] || '#fff'], 1, .6, .25, .8, -.5);
    }
    this.gemMesh.count = n; this.gemMesh.instanceMatrix.needsUpdate = true; this.gemMesh.instanceColor.needsUpdate = true;
  }
  nearestFood(m, reach) { let best = null, bd = reach; this.foodGrid.query(m.x, m.z, reach + 1, f => { if (!f.alive) return; const d = Math.hypot(f.x - m.x, f.y - m.y, f.z - m.z); if (d < bd) { bd = d; best = f; } }); return best; }
  nearestSparkle(m, reach) { let best = null, bd = reach; for (const t of this.sparkles()) { const d = Math.hypot(t.x - m.x, t.y + .3 - m.y, t.z - m.z); if (d < bd) { bd = d; best = t; } } return best; }
}
