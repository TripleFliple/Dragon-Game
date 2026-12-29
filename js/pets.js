// Cats and dogs in the towns, and the shy unicorns of the deep forest.  Nobody can hunt these.
// Pets: say hello to one and it follows you.  The moment you leave the ground (or swim, climb or sprint) it hops
// onto your back, and it hops down again when you walk.  Unicorns: stand still near them and they come to you.

import { TAU, clamp, lerp, angLerp, rng } from './core.js';
import { PartPool, drawPet, drawUnicorn, LOOKS, PET_NAMES } from './friends.js';
const THREE = window.THREE;
const MAX = 3, HEARTS = ['#ff6f9f', '#ffb3cc', '#ffffff'];
const flat = (g, x, z) => Math.max(g.world.heightAt(x, z), g.world.waterAt(x, z));

export class Pets {
  constructor(game) {
    this.g = game; this.list = []; this.pool = new PartPool(game.scene, 40); this.v = new THREE.Vector3(); this.q = new THREE.Quaternion(); this.qp = new THREE.Quaternion(); this.s = new THREE.Vector3(); this.off = new THREE.Vector3();
    const w = game.world, r = rng(w.seed * 977 + 5), used = {};
    for (const s of [...w.sites.cities, ...w.sites.villages]) {
      const n = w.sites.cities.includes(s) ? r.int(5, 7) : r.int(2, 4);
      for (let i = 0; i < n; i++) {
        const kind = (i + Math.floor(r() * 2)) % 2 ? 'cat' : 'dog', look = r.int(0, LOOKS[kind].length - 1), sp = r.pick(s.spots || [[s.x, s.z]]), names = PET_NAMES[kind], u = used[kind] = (used[kind] ?? r.int(0, 9)) + 1;
        this.list.push({ id: s.name + '~' + i, kind, look, name: names[u % names.length], s, x: sp[0] + r.range(-4, 4), z: sp[1] + r.range(-4, 4), y: 0, yaw: r() * TAU, t: r() * 4, state: 'idle', walk: 0, pace: 0, sit: r() < .5 ? 1 : 0, wantSit: 0, wag: 0, seed: r() * 20, collar: r.pick(['#d23b3b', '#2f7fd0', '#3aa655', '#e0a020', '#9a4fd0']), love: 0, lookY: 0 });
      }
    }
    const mine = game.save.pets || (game.save.pets = []);
    for (const p of this.list) if (mine.includes(p.id)) { p.mine = true; p.state = 'follow'; this.beside(p, mine.indexOf(p.id)); }
    this.mat = new THREE.Matrix4();
    this.bubble = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 18, 12), new THREE.MeshPhongMaterial({ color: '#bfefff', transparent: true, opacity: .28, shininess: 120, specular: '#ffffff', depthWrite: false }), MAX); this.bubble.frustumCulled = false; this.bubble.count = 0; this.bubble.renderOrder = 3; game.scene.add(this.bubble);
  }
  get mine() { return this.list.filter(p => p.mine); }
  beside(p, i) { const P = this.g.P, a = P.yaw + Math.PI + (i - 1) * .6; p.x = P.pos.x + Math.sin(a) * (2 + P.size); p.z = P.pos.z + Math.cos(a) * (2 + P.size); p.y = flat(this.g, p.x, p.z); p.state = 'follow'; p.going = false; }
  // seats along the dragon's back, measured once on its body, fixed to the chest and hips so they move with it
  seats() {
    const D = this.g.dragon; if (!D || !D.rig || !D.root) return null; if (D.petSeats) return D.petSeats;
    const bodyMesh = []; D.root.traverse(o => { if (o.isSkinnedMesh && (/DragonBody/.test(o.name) || (o.parent && /DragonBody/.test(o.parent.name)))) bodyMesh.push(o); }); if (!bodyMesh.length) return null;
    const keep = {}; for (const n in D.B) keep[n] = D.B[n].quaternion.clone();
    for (const n in D.B) { const b = D.B[n]; if (b.userData.rest) b.quaternion.copy(b.userData.rest); } D.root.updateMatrixWorld(true);
    const zs = [.18, -.32, -.80], top = zs.map(() => 0);
    for (const m of bodyMesh) { const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); if (Math.abs(x) > .12) continue; zs.forEach((zz, k) => { if (Math.abs(z - zz) < .07 && y > top[k]) top[k] = y; }); } }
    D.petSeats = zs.map((z, k) => { const bone = k === 0 ? D.B.chest : k === 1 ? (D.B.spine_02 || D.B.chest) : (D.B.hips || D.B.spine_01), o = new THREE.Object3D(); o.position.copy(bone.worldToLocal(D.root.localToWorld(this.v.set(0, (top[k] || 1.6) + .015, z)))); bone.add(o); return o; });
    for (const n in keep) D.B[n].quaternion.copy(keep[n]); D.root.updateMatrixWorld(true);
    return D.petSeats;
  }
  seatPos(i, out) { const S = this.seats(), P = this.g.P; if (S) { S[i % S.length].updateWorldMatrix(true, false); return S[i % S.length].getWorldPosition(out); } return out.set(P.pos.x, P.pos.y + 1.1 * P.size, P.pos.z); }
  befriend(p) {
    const g = this.g;
    if (!p.mine) {
      if (this.mine.length >= MAX) return g.toast('Three pets fit on your back. Tap one of your pets by the map to let it go home first.', 3);
      p.mine = true; g.save.pets.push(p.id); p.state = 'follow'; g.toast(`${p.name} the ${p.kind} is your friend now! It follows you and rides on your back when you take off.`, 4); g.saveNow && g.saveNow();
    }
    this.cuddle(p);
  }
  cuddle(p) { p.love = 2.2; const g = this.g; g.fx.emit(this.v.set(p.x, p.y + .9, p.z), HEARTS, 14, 1.6, .22, 1.1, -1); if (p.kind === 'cat') { g.sound(620, .22, 'triangle', .04); } else { g.sound(300, .08, 'square', .03); setTimeout(() => g.sound(330, .08, 'square', .03), 150); } }
  // let a pet go home. From the ground it runs; from the dragon's back (in the air, at sea) it is simply home again, safe and sound
  release(p) {
    const g = this.g, riding = p.state === 'ride' || p.state === 'up' || p.state === 'down' || !!g.inside || g.world.heightAt(p.x, p.z) < g.world.waterAt(p.x, p.z) - .25;
    g.fx.emit(this.v.set(p.x, p.y + .9, p.z), HEARTS, 14, 1.6, .22, 1.1, -1); g.sound(p.kind === 'cat' ? 620 : 330, .2, 'triangle', .05);
    p.mine = false; p.sit = 0; g.save.pets = g.save.pets.filter(i => i !== p.id);
    if (riding) { const c = p.s.spots[Math.floor(Math.random() * p.s.spots.length)]; p.x = c[0]; p.z = c[1]; p.y = flat(g, p.x, p.z); p.state = 'idle'; p.t = 2; p.pace = 0; } else { p.state = 'home'; p.t = 25; }
    g.toast(`Bye, ${p.name}! ${p.name} goes home to ${p.s.name}.`, 2.5); g.saveNow();
  }
  menu(p) {
    const g = this.g, ui = g.ui, bye = () => ui.close('ovTalk');
    ui.talk(p.name, `Your ${p.kind}`, p.kind === 'cat' ? `${p.name} purrs and rubs against your leg.` : `${p.name} wags and looks up at you.`, [
      { label: 'Cuddle', fn: () => { bye(); this.cuddle(p); } },
      { label: `Let ${p.name} go home`, fn: () => { bye(); this.release(p); } },
      { label: 'Not now', fn: bye }]);
  }
  // the nearest pet in reach; of several, the one the dragon is facing
  nearest(pos, r, mine) { let best = null, bd = 1e9; const yaw = this.g.P.yaw; for (const p of this.list) { if (!!p.mine !== mine || p.state === 'ride' || p.state === 'up') continue; const dx = p.x - pos.x, dz = p.z - pos.z, d = Math.hypot(dx, dz), k = d * 1.5 - .5 * (dx * Math.sin(yaw) + dz * Math.cos(yaw)); if (d < r && k < bd && Math.abs(p.y - pos.y) < 4) { bd = k; best = p; } } return best; }
  goTo(p, tx, tz, sp, dt, stop = .5) {      // trot towards a point, round trees and out of water
    const w = this.g.world, dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz); if (d < stop) { p.pace = lerp(p.pace, 0, 1 - Math.exp(-dt * 8)); return true; }
    p.yaw = angLerp(p.yaw, Math.atan2(dx, dz), 1 - Math.exp(-dt * 9)); sp = Math.min(sp, d * 3);
    let nx = p.x + Math.sin(p.yaw) * sp * dt, nz = p.z + Math.cos(p.yaw) * sp * dt;
    w.treeGrid.query(nx, nz, 5, t => { const ex = nx - t.x, ez = nz - t.z, R = t.tr + .35, e2 = ex * ex + ez * ez; if (e2 < R * R) { const e = Math.sqrt(e2) || .01; nx = t.x + ex / e * R; nz = t.z + ez / e * R; } });
    const wet = w.heightAt(nx, nz) < w.waterAt(nx, nz) - .25; if (!wet || p.mine) { p.x = nx; p.z = nz; } else return true;
    p.walk += dt * (sp > 6 ? 5 + sp * .75 : sp * 3.4); p.pace = lerp(p.pace, sp > 5.5 ? 1 : clamp(sp / 9, .1, .55), 1 - Math.exp(-dt * 8)); p.sit = Math.max(0, p.sit - dt * 5); return false;
  }
  update(dt) {
    const g = this.g, P = g.P, w = g.world, T = g.T, pool = this.pool; if (!pool.ready) return;
    pool.begin(); const cam = g.cam.position; let bn = 0;
    const hs = Math.hypot(P.vel.x, P.vel.z), wl = w.waterAt(P.pos.x, P.pos.z), low = P.pos.y - Math.max(w.heightAt(P.pos.x, P.pos.z), wl) < 1.3;
    const ride = P.mode !== 'ground' || !low || !!P.onBoat || (P.sprint && hs > 9) || g.S.dead;      // off the ground: hop on, at once
    this.downT = ride ? .5 : (this.downT || 0) - dt;
    const mine = g.save.pets || []; let slot = 0;
    for (const p of this.list) {
      const dc = Math.hypot(p.x - cam.x, p.z - cam.z), L = LOOKS[p.kind][p.look]; p.love = Math.max(0, p.love - dt); p.wag = lerp(p.wag, p.love > 0 || p.near ? 1 : .15, 1 - Math.exp(-dt * 4));
      const o = { kind: p.kind, main: L[0], acc: L[1], ears: L[2], collar: p.collar, T, seed: p.seed, wag: p.wag, k: 1 };
      if (p.mine) {
        const i = slot++;
        if (Math.hypot(p.x - P.pos.x, p.z - P.pos.z) > 90 && p.state !== 'ride') { if (ride) p.state = 'ride'; else this.beside(p, i); }
        if (ride && p.state !== 'ride' && p.state !== 'up') { p.state = 'up'; p.hop = 0; p.from = [p.x, p.y, p.z]; if (!p.told) { p.told = true; g.hint('petride', `${p.name} hops onto your back!`, 2); } }
        if (!ride && this.downT <= 0 && (p.state === 'ride' || p.state === 'up')) { p.state = 'down'; p.hop = 0; this.seatPos(i, this.v); p.from = [this.v.x, this.v.y, this.v.z]; const a = P.yaw + Math.PI * .5 * (i % 2 ? 1 : -1) + (i === 2 ? Math.PI * .5 : 0), d = 1.2 + P.size * 1.1; p.to = [P.pos.x + Math.sin(a) * d, P.pos.z + Math.cos(a) * d]; }
        if (p.state === 'up') {      // a quick leap up onto the back
          p.hop = Math.min(1, p.hop + dt / .32); this.seatPos(i, this.v); const h = p.hop;
          p.x = lerp(p.from[0], this.v.x, h); p.z = lerp(p.from[2], this.v.z, h); p.y = lerp(p.from[1], this.v.y, h) + Math.sin(h * Math.PI) * .8; p.yaw = angLerp(p.yaw, P.yaw, .3); p.pace = 1; p.walk = 1.2; p.sit = 0; if (h >= 1) { p.state = 'ride'; p.sit = 0; }
        } else if (p.state === 'down') {
          p.hop = Math.min(1, p.hop + dt / .42); const h = p.hop, gy = flat(g, p.to[0], p.to[1]); p.x = lerp(p.from[0], p.to[0], h); p.z = lerp(p.from[2], p.to[1], h); p.y = lerp(p.from[1], gy, h * h) + Math.sin(h * Math.PI) * .5; p.pace = 1; p.walk = 1.2; p.sit = 0; if (h >= 1) { p.state = 'follow'; p.going = false; p.idle = 0; }
        } else if (p.state === 'ride') {
          this.seatPos(i, this.v); p.x = this.v.x; p.y = this.v.y; p.z = this.v.z; p.yaw = P.yaw; p.sit = Math.min(1, p.sit + dt * 5); p.pace = 0;
          const D = g.dragon.g; o.mat = this.mat.compose(this.v, D.quaternion, this.s.set(1, 1, 1)); o.sit = p.sit; o.lookY = Math.sin(T * .7 + p.seed) * .5; o.lookX = -.05; o.wag = .6; drawPet(pool, o);
          if (p.y + .5 < w.waterAt(p.x, p.z)) { this.bubble.setMatrixAt(bn++, this.mat.compose(this.off.set(p.x, p.y + .5, p.z), this.qp.identity(), this.s.setScalar(.85 + .03 * Math.sin(T * 3 + i)))); }   // a bubble of air under water
          continue;
        } else {
          const a = P.yaw + Math.PI + (i - 1) * .55, d = 1.6 + P.size * 1.9 + i * .5, tx = P.pos.x + Math.sin(a) * d, tz = P.pos.z + Math.cos(a) * d, dd = Math.hypot(tx - p.x, tz - p.z);
          // a pet waits where it is, so the dragon can turn round and face it; it comes along once the dragon is a good way off
          const pd = Math.hypot(P.pos.x - p.x, P.pos.z - p.z); if (pd > 9 + P.size * 3) p.going = true; else if (pd < d + 1.2) p.going = false;
          if (p.love > 0 || !p.going) { p.pace = lerp(p.pace, 0, 1 - Math.exp(-dt * 8)); p.idle = (p.idle || 0) + dt; if (p.idle > 1.5) p.sit = Math.min(1, p.sit + dt * 3); p.yaw = angLerp(p.yaw, Math.atan2(P.pos.x - p.x, P.pos.z - p.z), 1 - Math.exp(-dt * 3)); }
          else { p.idle = 0; this.goTo(p, tx, tz, Math.max(3.5, dd * 1.6 + hs * .6), dt, .6); }
          p.y = flat(g, p.x, p.z);
        }
      } else {
        if (dc > 170) continue;
        const dx = P.pos.x - p.x, dz = P.pos.z - p.z, dd = Math.hypot(dx, dz); p.near = dd < 14 && Math.abs(P.pos.y - p.y) < 6;
        if (p.state === 'home') { p.t -= dt; const s = p.s; if (this.goTo(p, s.x, s.z, 9, dt, 6) || p.t < 0) { p.state = 'idle'; p.t = 1; const c = s.spots[Math.floor(Math.random() * s.spots.length)]; if (dc > 60) { p.x = c[0]; p.z = c[1]; } } }
        else if (p.near && dd > 1.5) {          // dogs come to say hello, cats sit and watch
          if (p.kind === 'dog' && dd > 3 + P.size * 1.2 && p.love <= 0) this.goTo(p, P.pos.x, P.pos.z, 5, dt, 2.5 + P.size); else { p.pace = lerp(p.pace, 0, 1 - Math.exp(-dt * 8)); p.sit = Math.min(1, p.sit + dt * 3); p.yaw = angLerp(p.yaw, Math.atan2(dx, dz), 1 - Math.exp(-dt * 4)); }
          if (dd < 9) g.hint('pets', `A friendly ${p.kind}! Press Grab next to it to make friends.`, 3);
        } else if (p.state === 'idle') { p.t -= dt; p.pace = lerp(p.pace, 0, 1 - Math.exp(-dt * 8)); p.sit = clamp(p.sit + (p.wantSit ? dt : -dt) * 3, 0, 1); if (p.t <= 0) { const s = p.s, c = s.spots[Math.floor(Math.random() * s.spots.length)]; p.tx = c[0] + (Math.random() - .5) * 8; p.tz = c[1] + (Math.random() - .5) * 8; p.state = 'walk'; p.t = 14; p.sp = Math.random() < .25 ? 5.8 : 1.5; } }
        else if (p.state === 'walk') { p.t -= dt; if (this.goTo(p, p.tx, p.tz, p.sp, dt) || p.t < 0) { p.state = 'idle'; p.t = 3 + Math.random() * 8; p.wantSit = Math.random() < .6; } }
        p.y = flat(g, p.x, p.z); if (p.kind === 'cat' && dc > 110) continue;
      }
      Object.assign(o, { x: p.x, y: p.y, z: p.z, yaw: p.yaw, walk: p.walk, pace: p.pace, sit: p.sit, lookY: p.sit > .5 ? Math.sin(T * .6 + p.seed) * .5 : 0, tilt: p.love > 0 ? Math.sin(T * 5) * .18 : 0 }); drawPet(pool, o);
      if (p.love > 0 && Math.random() < dt * 5) g.fx.emit(this.v.set(p.x, p.y + .9, p.z), HEARTS, 1, .8, .2, 1, -1);
    }
    this.bubble.count = bn; if (bn) this.bubble.instanceMatrix.needsUpdate = true;
    pool.end();
  }
}

// ---------- unicorns ----------
export class Unicorns {
  constructor(game) {
    this.g = game; this.pool = new PartPool(game.scene, 24); this.v = new THREE.Vector3(); this.glades = [];
    const w = game.world, r = rng(w.seed * 1301 + 77), deep = (x, z, b, R) => { for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; if (w.biomeAt(x + Math.cos(a) * R, z + Math.sin(a) * R) !== b) return false; } return true; };
    for (const [bio, R, most] of [['forest', 75, 7], ['forest', 45, 7], ['jungle', 60, 8], ['taiga', 60, 9]]) for (let t = 0; t < 1500 && this.glades.length < most; t++) {
      const a = r() * TAU, d = Math.sqrt(r()) * 1250, x = Math.cos(a) * d, z = Math.sin(a) * d; if (w.biomeAt(x, z) !== bio || !deep(x, z, bio, R)) continue;
      const h = w.heightAt(x, z); if (h < w.waterAt(x, z) + 1 || w.settlementAt(x, z, 60) || this.glades.some(q => Math.hypot(q.x - x, q.z - z) < 190)) continue;
      const G = { i: this.glades.length, x, z, herd: [], trust: 0 }, n = r.int(2, 4);
      for (let k = 0; k < n; k++) { const b = r() * TAU, e = r.range(4, 14); G.herd.push({ G, x: x + Math.cos(b) * e, z: z + Math.sin(b) * e, y: 0, yaw: r() * TAU, look: r.int(0, LOOKS.unicorn.length - 1), k: k === n - 1 && n > 2 ? .62 : r.range(.95, 1.08), walk: r() * 6, pace: 0, graze: 0, t: r() * 5, state: 'graze', seed: r() * 20, rear: 0, lookY: 0 }); }
      this.glades.push(G);
    }
  }
  known(G) { return (this.g.save.unicorns || []).includes(G.i); }
  nearest(pos, r) { let best = null, bd = r; for (const G of this.glades) for (const u of G.herd) { if (u.y === 0 || u.state === 'flee') continue; const d = Math.hypot(u.x - pos.x, u.z - pos.z); if (d < bd && Math.abs(u.y - pos.y) < 5) { bd = d; best = u; } } return best && (this.known(best.G) || best.G.trust >= .6) ? best : null; }
  greet(u) {
    const g = this.g, S = g.S, first = !this.known(u.G);
    if (first) { g.save.unicorns = [...(g.save.unicorns || []), u.G.i]; g.saveNow(); }
    u.rear = 1.6; S.health = 100; S.food = Math.max(S.food, 60); g.blessT = g.T + 240;
    g.fx.emit(this.v.set(u.x, u.y + 2.4, u.z), ['#ffd6f5', '#d9c2ff', '#fff3b0', '#ffffff', '#b8f0ff'], 60, 3.5, .3, 1.8, -.4); [784, 988, 1175, 1568].forEach((f, i) => setTimeout(() => g.sound(f, .3, 'sine', .05), i * 130));
    g.toast(first ? 'The unicorn touches you with its horn. You are friends now, and its magic keeps you full for longer!' : 'The unicorn is happy to see you. Its magic makes you feel brand new!', 4);
  }
  update(dt) {
    const g = this.g, P = g.P, w = g.world, T = g.T, pool = this.pool; if (!pool.ready) return; pool.begin();
    const sp = P.vel.length(), calm = sp < 1.2 && P.mode === 'ground' && !(g.dragon && g.dragon.breathing);
    for (const G of this.glades) {
      if (Math.hypot(G.x - P.pos.x, G.z - P.pos.z) > 330) { G.trust = 0; continue; }
      const known = this.known(G); let near = 1e9, first = null;
      for (const u of G.herd) { const d = Math.hypot(u.x - P.pos.x, u.z - P.pos.z); if (d < near) { near = d; first = u; } }
      if (near < 40 && calm) G.trust = Math.min(1, G.trust + dt / (known ? 1.5 : 5)); else if (sp > 9 && near < 40) G.trust = Math.max(0, G.trust - dt); else G.trust = Math.max(0, G.trust - dt * .05);
      if (near < 60 && !known) g.hint('uni', 'Unicorns! They are shy. Stay still and let them come to you.', 4);
      const scare = !g.S.dead && ((!known && near < 24 && sp > 7) || near < 15 && sp > 16 || (g.dragon && g.dragon.breathing && near < 22));
      for (const u of G.herd) {
        const dx = P.pos.x - u.x, dz = P.pos.z - u.z, d = Math.hypot(dx, dz), gx = G.x - u.x, gz = G.z - u.z, gd = Math.hypot(gx, gz); let speed = 0, want = null, graze = 0, look = 0; u.t -= dt; u.rear = Math.max(0, u.rear - dt);
        if (scare && d < 34 && u.state !== 'flee') { u.state = 'flee'; u.t = 3.5 + Math.random() * 1.5; u.dir = Math.atan2(-dx, -dz) + (Math.random() - .5) * .9; G.trust = 0; }
        if (u.state === 'flee') { speed = 15; want = gd > 85 ? Math.atan2(gx, gz) : u.dir; if (Math.random() < dt * 14) g.fx.emit(this.v.set(u.x, u.y + 1, u.z), ['#ffd6f5', '#d9c2ff', '#ffffff'], 1, 1, .25, 1.2, -.3); if (u.t <= 0) { u.state = 'graze'; u.t = 2; } }
        else if (G.trust > .55 && u === first && d < 45 && d > 3.2 + P.size * 1.35) { speed = 2; want = Math.atan2(dx, dz); if (Math.random() < dt * 5) g.fx.emit(this.v.set(u.x + Math.sin(u.yaw) * 1.2, u.y + 2.4, u.z + Math.cos(u.yaw) * 1.2), ['#fff3b0', '#ffffff', '#ffd6f5'], 1, .5, .22, 1.2, -.3); }
        else if (d < 30 && (d < 18 || G.trust > .2)) { want = d < 12 ? Math.atan2(dx, dz) : null; look = 1; if (!known && G.trust < .3 && d < 11) { speed = 2.2; want = Math.atan2(-dx, -dz); } }       // lift their heads and watch
        else if (u.state === 'walk') { speed = 1.4; want = Math.atan2(u.tx - u.x, u.tz - u.z); if (Math.hypot(u.tx - u.x, u.tz - u.z) < 1.5 || u.t <= 0) { u.state = 'graze'; u.t = 4 + Math.random() * 8; } }
        else { graze = Math.sin(T * .23 + u.seed) > -.2 ? 1 : 0; if (u.t <= 0) { const a = Math.random() * TAU, e = Math.random() * 22; u.tx = G.x + Math.cos(a) * e; u.tz = G.z + Math.sin(a) * e; u.state = 'walk'; u.t = 18; } }
        if (u.rear > 0) { speed = 0; graze = 0; }
        if (want !== null) u.yaw = angLerp(u.yaw, want, 1 - Math.exp(-dt * (speed > 5 ? 4 : 2.5)));
        u.sp = lerp(u.sp || 0, speed, 1 - Math.exp(-dt * 3));
        if (u.sp > .05) { let nx = u.x + Math.sin(u.yaw) * u.sp * dt, nz = u.z + Math.cos(u.yaw) * u.sp * dt;
          w.treeGrid.query(nx, nz, 6, t => { const ex = nx - t.x, ez = nz - t.z, R = t.tr + .75, e2 = ex * ex + ez * ez; if (e2 < R * R) { const e = Math.sqrt(e2) || .01; nx = t.x + ex / e * R; nz = t.z + ez / e * R; } });
          if (w.heightAt(nx, nz) > w.waterAt(nx, nz) - .3 && !w.settlementAt(nx, nz, 3)) { u.x = nx; u.z = nz; } else { u.dir = (u.dir || 0) + 2.2; u.yaw += dt * 5; } }
        u.y = w.heightAt(u.x, u.z); u.walk += dt * (u.sp > 6 ? 9.5 : u.sp * 2.6); u.pace = clamp(u.sp / 14, 0, 1); u.graze = lerp(u.graze, graze, 1 - Math.exp(-dt * 2));
        const rel = look ? clamp(((Math.atan2(dx, dz) - u.yaw + Math.PI) % TAU + TAU) % TAU - Math.PI, -.8, .8) : 0; u.lookY = lerp(u.lookY, rel, 1 - Math.exp(-dt * 3));
        const e = 1.1, pitch = -Math.atan2(w.heightAt(u.x + Math.sin(u.yaw) * e, u.z + Math.cos(u.yaw) * e) - w.heightAt(u.x - Math.sin(u.yaw) * e, u.z - Math.cos(u.yaw) * e), 2 * e), L = LOOKS.unicorn[u.look];
        drawUnicorn(pool, { x: u.x, y: u.y, z: u.z, yaw: u.yaw, pitch: clamp(pitch, -.5, .5), k: u.k * 1.12, main: L[0], acc: L[1], walk: u.walk, pace: u.pace, graze: u.graze * 1, rear: Math.sin(clamp(u.rear / 1.6, 0, 1) * Math.PI), lookY: u.lookY, T, seed: u.seed });
        if (Math.random() < dt * .8) g.fx.emit(this.v.set(u.x + (Math.random() - .5) * 2, u.y + .5 + Math.random() * 2, u.z + (Math.random() - .5) * 2), ['#fff3b0', '#ffffff', '#ffd6f5'], 1, .3, .16, 1.6, -.2);
      }
    }
    pool.end();
  }
}
