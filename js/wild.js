// More dragons in the world: friendly ones who chat, share secrets and fly along with you, proud ones who love a contest
// (beat them and they become friends), and the water dragons of the city under the sea.
// Only the nearest few are drawn, so the game stays smooth however many live here.

import { TAU, clamp, lerp, angLerp, rng } from './core.js';
import { abilities, SIZE_K } from './config.js';
import { makeDragon, disposeDragon, animDragon } from './models.js';
import { totals } from './player.js';
import { OUT } from './outline.js';
const THREE = window.THREE;
const LAND = ['Bramble', 'Pip', 'Saffron', 'Marigold', 'Rook', 'Clover', 'Juniper', 'Blaze', 'Pebble', 'Willow', 'Storm', 'Honey', 'Onyx', 'Sorrel', 'Fern', 'Rusty', 'Dawn', 'Jasper'];
const SEA = ['Queen Marina', 'Brine', 'Ripple', 'Pearl', 'Kelpie', 'Tide', 'Anemone'];
const HELLO = ['The wind is good today. I can smell the sea from here.', 'I like your tail! Mine is always getting stuck in trees.', 'Did you know you can dig your own burrow? Mine has a lovely straw bed.', 'If you stand very still in the deep forest, you may meet a unicorn.', 'The sewers under the towns are full of rats. Crunchy little snacks!', 'The big ships will carry you anywhere. Ask to steer!'];
const SEAHELLO = ['Welcome to the city! Swim through the great dome and say hello to our Queen.', 'We fold our wings and swim with our tails. Try it!', 'I found three pearls in the kelp this morning.', 'The jellyfish light our streets at night.', 'Not many dragons from above have seen this place.'];
const SECRET = 'Follow the arrow, and good luck!';

export class WildDragons {
  constructor(game) {
    this.g = game; const w = game.world, r = rng(w.seed * 613 + 9), S = w.sites, L = this.list = [], friends = game.save.dragonFriends || (game.save.dragonFriends = []); this.v = new THREE.Vector3(); this.making = 0;
    const steep = (x, z) => Math.max(Math.abs(w.heightAt(x + 5, z) - w.heightAt(x - 5, z)), Math.abs(w.heightAt(x, z + 5) - w.heightAt(x, z - 5)));
    for (let t = 0; t < 6000 && L.length < 16; t++) {
      const a = r() * TAU, d = Math.sqrt(r()) * 1220, x = Math.cos(a) * d, z = Math.sin(a) * d, y = w.heightAt(x, z); if (y < w.waterAt(x, z) + 1.2 || y > 150 || steep(x, z) > 3.2 || w.settlementAt(x, z, 45)) continue;
      const far = (o, m) => Math.hypot(o.x - x, o.z - z) > m; if (!L.every(o => far(o.home, 210)) || !S.territories.every(o => far(o, 150)) || !far(S.nest, L.length ? 90 : 60)) continue;
      let ok = true; w.treeGrid.query(x, z, 8, o => { if (Math.hypot(o.x - x, o.z - z) < 7) ok = false; }); if (!ok) continue;
      const i = L.length, rival = i % 5 === 2 || i % 5 === 4, d_ = { wings: r.pick(['bat', 'feather', 'bat', 'feather', 'tiny']), legs: r.pick(['runner', 'climber', 'runner']), tail: r.pick(['spade', 'feather', 'club', 'fin']), cover: r.pick(['scales', 'fur', 'feathers', 'scales']), horns: r.pick(['curly', 'swept', 'crown', 'nub']), color: r.int(0, 9), belly: r.int(0, 5) };
      const small = !rival && i % 6 === 3;
      L.push(this.dragon({ id: 'w' + i, name: LAND[(i * 5 + w.seed) % LAND.length], d: d_, rival, size: small ? .72 : rival ? r.range(1.35, 1.6) : r.range(1.1, 1.4), x, y, z, ang: r() * TAU, kid: small }));
    }
    const used = new Set(); for (const o of L) { let n = 0; while (used.has(o.name)) o.name = LAND[n++]; used.add(o.name); }
    const C = S.seaCity; if (C) SEA.forEach((name, i) => { const queen = i === 0; L.push(this.dragon({ id: 's' + i, name, sea: C, queen, rival: i === 1, size: queen ? 1.75 : r.range(1.05, 1.4), x: C.x, y: C.y, z: C.z, ang: i / 6 * TAU, ring: [0, 74, 56, 34, 64, 46, 88][i], lift: [0, 20, 9, 24, 14, 5, 12][i], dir: i % 2 ? 1 : -1,
      d: { wings: 'fin', legs: 'flipper', tail: 'fin', cover: 'slick', horns: queen ? 'crown' : 'nub', color: queen ? 5 : [2, 1, 6, 3, 7, 4, 8][i], belly: i % 6 } })); });
    for (const o of L) if (friends.includes(o.id)) { o.friend = true; o.rival = false; }
    this.max = { low: 2, medium: 4, high: 5 }[game.qName] || 4;
  }
  dragon(o) {
    o.wild = true; o.home = { x: o.x, y: o.y, z: o.z }; o.stats = totals(o.d); o.A = abilities(o.stats, o.d, 2); o.yaw = o.ang; o.state = o.sea ? (o.queen ? 'throne' : 'swim') : 'rest'; o.wait = 4 + (o.ang * 9) % 30; o.sp = 0; if (o.sea && !o.queen) { o.x = o.sea.x + Math.cos(o.ang) * o.ring; o.z = o.sea.z + Math.sin(o.ang) * o.ring; o.y = o.sea.y + 3 + o.lift; } o.pitch = 0; o.cool = 0;
    o.t = { kind: o.sea ? 'grotto' : o.A.canFly && o.d.wings !== 'tiny' ? 'peak' : 'mesa', id: o.id, x: o.x, y: o.y, z: o.z }; return o;      // the shape a contest needs
  }
  range(o) { return o.sea ? 190 : o.state === 'rest' ? 260 : 380; }
  update(dt) {
    const g = this.g, P = g.P; this.making -= dt; const near = [];
    for (const o of this.list) { o.dist = Math.hypot(o.x - P.pos.x, (o.y - P.pos.y) * .6, o.z - P.pos.z); if (g.contest && g.contest.rival === o || o.state === 'follow') o.dist = 0; if (o.dist < this.range(o) * (o.R ? 1.12 : 1)) near.push(o); }
    near.sort((a, b) => a.dist - b.dist - (a.R && !b.R ? 25 : 0) + (b.R && !a.R ? 25 : 0)); const show = new Set(near.slice(0, this.max));
    for (const o of this.list) {
      o.cool = Math.max(0, o.cool - dt); if (!show.has(o)) { if (o.R) { disposeDragon(o.R); o.R = null; } if (o.state === 'fly' || o.state === 'land') { o.state = 'rest'; Object.assign(o, o.home); o.wait = 5 + Math.random() * 20; } continue; }
      if (!o.R) { if (this.making > 0) continue; this.making = .25; o.R = makeDragon(o.d); o.R.g.scale.setScalar(o.size * SIZE_K); g.scene.add(o.R.g); }
      this.step(o, dt);
    }
  }
  ground(x, z) { const w = this.g.world; return Math.max(w.heightAt(x, z), w.waterAt(x, z)); }
  steer(o, tx, ty, tz, sp, dt, turn = 1.1) {      // fly towards a point like a big animal: speed builds, turns are wide
    const dx = tx - o.x, dz = tz - o.z, dh = Math.hypot(dx, dz), left = ((Math.atan2(dx, dz) - o.yaw + Math.PI) % TAU + TAU) % TAU - Math.PI; o.turn = lerp(o.turn || 0, clamp(left * 1.6, -turn, turn), 1 - Math.exp(-dt * 2.5)); o.yaw += o.turn * dt; o.R.want = left;
    o.sp = lerp(o.sp, sp * clamp(1.15 - Math.abs(left) * .35, .5, 1), 1 - Math.exp(-dt * 1.2)); const vy = clamp((ty - o.y) * .6, -9, 7); o.vy = lerp(o.vy || 0, vy, 1 - Math.exp(-dt * 1.6)); o.x += Math.sin(o.yaw) * o.sp * dt; o.z += Math.cos(o.yaw) * o.sp * dt; o.y += o.vy * dt; o.pitch = clamp(-Math.atan2(o.vy, Math.max(6, o.sp)) * .8, -.5, .5); return dh;
  }
  step(o, dt) {
    const g = this.g, P = g.P, c = g.contest && g.contest.rival === o ? g.contest : null, w = g.world; let mode = 'ground', speed = 0; const T = o.t; const dx = P.pos.x - o.x, dz = P.pos.z - o.z, pd = Math.hypot(dx, dz), close = pd < 30 && Math.abs(P.pos.y - o.y) < 14 && !g.S.dead;
    o.R.cruise = 20;
    if (c) { ({ mode, speed } = c.driveRival(dt)); o.pitch = 0; o.state = o.sea ? 'swim' : 'fly'; o.sp = speed; o.wait = 4; }
    else if (o.state === 'throne') { o.x = o.sea.throne[0]; o.y = o.sea.throne[1]; o.z = o.sea.throne[2]; o.yaw = angLerp(o.yaw, close ? Math.atan2(dx, dz) : o.sea.yaw, 1 - Math.exp(-dt * 1.5)); mode = 'ground'; }
    else if (o.state === 'swim') {
      if (close && pd < 11 + P.size * 2) { o.sp = lerp(o.sp, .3, 1 - Math.exp(-dt * 2)); o.yaw = angLerp(o.yaw, Math.atan2(dx, dz), 1 - Math.exp(-dt * 2.2)); o.pitch = lerp(o.pitch, 0, dt * 2); o.y += Math.sin(g.T * 1.3 + o.ang) * dt * .4; }
      else { o.ang += o.dir * 5.5 / o.ring * dt; const C = o.sea, R = o.ring + Math.sin(g.T * .11 + o.ring) * 6, tx = C.x + Math.cos(o.ang) * R, tz = C.z + Math.sin(o.ang) * R, ty = clamp(C.y + 3 + o.lift + Math.sin(g.T * .19 + o.ring) * 5, w.heightAt(tx, tz) + 3, -5); const d = Math.hypot(tx - o.x, tz - o.z); if (d > 40) { o.x = tx; o.y = ty; o.z = tz; } this.steer(o, tx, ty, tz, clamp(d * .9, 2, 9), dt, 1.4); o.y = Math.max(o.y, w.heightAt(o.x, o.z) + 1.5); }
      mode = 'swim'; speed = o.sp / 2;
      if (Math.random() < dt * 1.2) g.fx.emit(this.v.set(o.x + Math.sin(o.yaw) * 4, o.y + 4, o.z + Math.cos(o.yaw) * 4), ['#e8fbff', '#ffffff'], 2, .5, .28, 1.8, -2.5);
    } else if (o.state === 'follow') {               // your wingman: flies off your shoulder, lands beside you
      o.ft -= dt; const air = P.mode === 'air' || P.mode === 'swim' || o.y > this.ground(o.x, o.z) + 2.5, a = P.yaw + 1.25, side = 7 + P.size * 2.2, hs = Math.hypot(P.vel.x, P.vel.z), tx = P.pos.x + Math.sin(a) * side - Math.sin(P.yaw) * 6 + P.vel.x * .7, tz = P.pos.z + Math.cos(a) * side - Math.cos(P.yaw) * 6 + P.vel.z * .7, gy = this.ground(tx, tz), d = Math.hypot(tx - o.x, tz - o.z);
      if (d > 160) { o.x = tx - Math.sin(P.yaw) * 45; o.z = tz - Math.cos(P.yaw) * 45; o.y = Math.max(this.ground(o.x, o.z) + 9, P.pos.y); }
      if (P.mode === 'air' || air && d > 14) { this.steer(o, tx, Math.max(P.pos.y + 1.5, gy + 3), tz, clamp(hs + (d - 5) * .7, 5, 60), dt, 1.9); o.y = Math.max(o.y, this.ground(o.x, o.z) + 1); mode = o.vy < -1.5 ? 'glide' : 'flap'; speed = o.sp; }
      else { const tw = d > 3.5; o.sp = lerp(o.sp, tw ? clamp(d * 1.1, 2, 16) : 0, 1 - Math.exp(-dt * 3)); if (tw) { o.yaw = angLerp(o.yaw, Math.atan2(tx - o.x, tz - o.z), 1 - Math.exp(-dt * 3)); } else o.yaw = angLerp(o.yaw, Math.atan2(dx, dz), 1 - Math.exp(-dt * 2)); const nx = o.x + Math.sin(o.yaw) * o.sp * dt, nz = o.z + Math.cos(o.yaw) * o.sp * dt; o.x = nx; o.z = nz; o.y = Math.max(this.ground(nx, nz), o.y - dt * 7); o.pitch = lerp(o.pitch, 0, dt * 4); mode = o.y > this.ground(nx, nz) + .6 ? 'glide' : 'ground'; speed = o.sp; }
      if (o.ft <= 0 || g.S.dead) { o.state = 'land'; g.toast(`${o.name} flies home. "That was fun!"`, 2.5); }
    } else if (o.state === 'fly') {
      o.wait -= dt; o.ang += dt * .16; const R = 70 + 25 * Math.sin(o.ang * .7), tx = o.home.x + Math.cos(o.ang) * R, tz = o.home.z + Math.sin(o.ang) * R, ty = Math.max(this.ground(tx, tz), this.ground(o.x, o.z), o.home.y) + 26 + 14 * Math.sin(o.ang * 1.7);
      this.steer(o, tx, ty, tz, 17, dt); o.y = Math.max(o.y, this.ground(o.x, o.z) + 2); mode = o.vy > 1 || Math.sin(g.T * .5 + o.home.x) > 0 ? 'flap' : 'glide'; speed = o.sp; if (o.wait <= 0) o.state = 'land';
    } else if (o.state === 'land') {
      const h = o.home, d = Math.hypot(h.x - o.x, h.z - o.z); this.steer(o, h.x, h.y + Math.max(0, d - 4) * .32, h.z, clamp(d * .55, 2.5, 17), dt, 1.7); o.y = Math.max(o.y, this.ground(o.x, o.z)); mode = d < 30 ? 'glide' : o.vy > .5 ? 'flap' : 'glide'; speed = o.sp;
      if (d < 5) { o.x = lerp(o.x, h.x, dt * 2); o.z = lerp(o.z, h.z, dt * 2); } if (d < 5 && o.y - w.heightAt(o.x, o.z) < .7) { o.state = 'rest'; o.wait = 22 + Math.random() * 25; o.sp = 0; }
      if (d > 500) { Object.assign(o, h); o.state = 'rest'; o.wait = 20; }
    } else {
      o.y = lerp(o.y, w.heightAt(o.x, o.z), 1 - Math.exp(-dt * 6)); o.pitch = lerp(o.pitch, 0, dt * 4); o.sp = 0;
      if (close) { o.yaw = angLerp(o.yaw, Math.atan2(dx, dz), 1 - Math.exp(-dt * 2.4)); o.wait = Math.max(o.wait, 4); if (o.rival) { if (!o.roared) { o.roared = 2.2; g.sound(120, .7, 'sawtooth', .05); } } }
      else { o.wait -= dt; if (pd > 60) o.roared = 0; if (o.wait <= 0 && o.A.canFly) { o.state = 'fly'; o.wait = 35 + Math.random() * 35; o.vy = 4; o.ang = Math.atan2(Math.cos(o.yaw), Math.sin(o.yaw)); } }
      if (o.roared > 0) { o.roared = Math.max(.01, o.roared - dt); if (o.roared > .02) mode = 'roar'; }
    }
    if (o.rival && close && !g.rivalNear) { g.rivalNear = o; T.x = o.home.x; T.z = o.home.z; }
    o.R.g.position.set(o.x, o.y, o.z); o.R.g.rotation.set(o.pitch, o.yaw, mode === 'ground' ? 0 : (o.R.bank || 0)); animDragon(o.R, dt, mode, speed, false, o.size); if (OUT.obj === o) OUT.object(o.R.g);
    if (mode === 'roar' && Math.random() < dt * 9) g.fx.emit(o.R.mouth.getWorldPosition(this.v).clone(), ['#ffffff', '#ffe27a'], 1, 2, .4, .5, 0, new THREE.Vector3(Math.sin(o.yaw) * 5, 1, Math.cos(o.yaw) * 5), 2);
  }
  // friendly dragons near enough to talk to
  each(pos, r, see) { for (const o of this.list) if (o.R && !o.rival && (o.state === 'rest' || o.state === 'swim' || o.state === 'throne' || o.state === 'follow' && o.sp < 2)) { const d = Math.hypot(o.x - pos.x, o.z - pos.z); if (d < r + o.size * 3 && Math.abs(o.y - pos.y) < 9) see(o, d); } }
  secret(o) {        // the nearest wonder this player has not visited yet
    const g = this.g, w = g.world, P = g.P, seen = g.save.visited || (g.save.visited = []), L = []; const add = (id, x, z, y, t) => { if (!seen.includes(id)) L.push({ id, x, z, y, t, d: Math.hypot(x - P.pos.x, z - P.pos.z) }); };
    for (const G of g.unicorns.glades) if (!g.unicorns.known(G)) add('u' + G.i, G.x, G.z, w.heightAt(G.x, G.z) + 3, 'Unicorns graze in a quiet glade over that way.'); g.interiors.portals.forEach((p, i) => { if (p.id === 'cave') add('c' + p.seed, p.x, p.z, p.y + 2, 'There is a secret cave with treasure at the very back.'); }); const C = w.sites.seaCity; if (C) add('city', C.x, C.z, C.y + 12, 'Deep under the sea lies a shining city of dragons. You need slick skin to breathe down there.');
    L.sort((a, b) => a.d - b.d); return L[Math.random() < .3 && L[1] ? 1 : 0];
  }
  talk(o) {
    const g = this.g, ui = g.ui, bye = () => ui.close('ovTalk'), first = !o.friend, say = o.queen ? 'Welcome, little one from above. All dragons are one family, in the sky and in the sea.' : o.kid ? 'Hi! Hi! I am still little, but I can already fly!' : (o.sea ? SEAHELLO : HELLO)[Math.floor(Math.random() * (o.sea ? SEAHELLO : HELLO).length)], opt = [];
    if (first) { o.friend = true; g.save.dragonFriends.push(o.id); g.saveNow(); g.fx.emit(this.v.set(o.x, o.y + 6, o.z), ['#ff6f9f', '#ffd23f', '#ffffff'], 26, 3, .35, 1.4, -.6); g.sound(523, .15); setTimeout(() => g.sound(659, .2), 130); }
    const gift = o.queen ? ['Queen\'s pearl', 'pearl'] : ['Shiny scale', 'gem'];
    if (first || o.gift) { o.gift = true; opt.push({ label: `Take the ${gift[0].toLowerCase()} as a gift`, fn: () => { o.gift = false; g.P.carry.push({ name: gift[0], kind: gift[1] }); bye(); g.toast(`${o.name} gives you a ${gift[0].toLowerCase()}! Keep it in your nest or your chest.`, 3); g.sound(880, .15, 'triangle', .06); g.saveNow(); } }); }
    if (!o.sea && o.A.canFly && o.state !== 'follow') opt.push({ label: 'Come and fly with me!', fn: () => { bye(); o.state = 'follow'; o.ft = 180; g.toast(`${o.name} will fly at your side for a while. Take off!`, 3); } });
    if (o.state === 'follow') opt.push({ label: 'Thank you, fly home now', fn: () => { bye(); o.state = 'land'; o.vy = 4; } });
    if (o.queen) opt.push({ label: 'Rest here for a moment', fn: () => { bye(); g.S.health = 100; g.S.food = Math.max(g.S.food, 70); g.fx.emit(this.v.set(g.P.pos.x, g.P.pos.y + 3, g.P.pos.z), ['#bff4ff', '#ffffff', '#ffd6f5'], 40, 3, .3, 1.6, -1); g.toast('The Queen\'s magic makes you feel strong and well.', 3); } });
    const s = this.secret(o); if (s) opt.push({ label: 'Do you know any secrets?', fn: () => { g.tip = { x: s.x, y: s.y, z: s.z, id: s.id }; ui.talk(o.name, '', `${s.t} ${SECRET}`, [{ label: 'Thank you!', fn: bye }]); } });
    opt.push({ label: 'Goodbye', fn: bye }); ui.talk(o.name, first ? 'You made a new dragon friend!' : 'Your dragon friend', `"${say}"`, opt);
  }
  challenge(o, start) {
    const g = this.g, ui = g.ui, bye = () => ui.close('ovTalk'); if (g.S.stage < 1) return ui.talk(o.name, '', `"Come back when you have grown a bit, little one!"`, [{ label: 'I will!', fn: bye }]); if (o.cool > 0) return ui.talk(o.name, '', `"Phew. Let me catch my breath first."`, [{ label: 'Okay', fn: bye }]);
    const k = o.sea ? ['race', 'roar'] : ['race', ...(o.t.kind === 'peak' && g.A.canFly ? ['highest'] : []), 'roar', 'hunt'], N = { race: 'Race', highest: 'Fly highest', roar: 'Roaring contest', hunt: 'Hunting contest' };
    ui.talk(o.name, 'Win a contest to earn a treasure and a new friend.', `${o.name} stretches up tall. "Nobody around here can beat me! Want to try?"`, [...k.map(q => ({ label: N[q], fn: () => { bye(); start(o, q); } })), { label: 'Not now', fn: bye }]);
  }
  over(c) {
    const g = this.g, o = c.rival; o.state = o.sea ? 'swim' : 'land'; o.vy = 0; if (!c.win) { o.cool = 15; return g.toast(`${o.name} wins this time. Try again soon!`, 3); }
    o.rival = false; o.friend = true; g.save.dragonFriends.push(o.id); const t = [['Golden crown', 'coin'], ['Ruby', 'gem'], ['Giant pearl', 'pearl']][Math.floor(Math.random() * 3)]; g.P.carry.push({ name: t[0], kind: t[1] }); g.fx.emit(g.P.pos.clone().add(new THREE.Vector3(0, 2, 0)), ['#ffd23f', '#ffffff', '#ff9ecb'], 50, 6, .4, 1.4, 2);
    g.ui.talk('You won!', '', `${o.name} laughs and bows. "What a dragon! Take my ${t[0].toLowerCase()}. From now on we are friends."`, [{ label: 'Friends!', fn: () => g.ui.close('ovTalk') }]); g.saveNow();
  }
}
