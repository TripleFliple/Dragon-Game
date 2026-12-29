// Rival dragons guarding prime nest spots, and the territory contests:
// race, fly highest, roaring (button tapping) and hunting. No fighting.

import { TAU, clamp, lerp, angLerp, rng } from './core.js';
import { TERRITORY, abilities, SIZE_K } from './config.js';
import { makeDragon, disposeDragon, animDragon } from './models.js';
import { totals } from './player.js';
import { OUT } from './outline.js';
const THREE = window.THREE;

const DESIGNS = {
  peak: { wings: 'feather', legs: 'climber', tail: 'feather', cover: 'fur', horns: 'swept' },
  isle: { wings: 'feather', legs: 'runner', tail: 'feather', cover: 'feathers', horns: 'crown' },
  grotto: { wings: 'fin', legs: 'flipper', tail: 'fin', cover: 'slick', horns: 'nub' },
  mesa: { wings: 'tiny', legs: 'runner', tail: 'club', cover: 'scales', horns: 'crown' },
  crater: { wings: 'bat', legs: 'runner', tail: 'club', cover: 'scales', horns: 'spiky' },
  grove: { wings: 'tiny', legs: 'climber', tail: 'spade', cover: 'feathers', horns: 'curly' }
};
const NAMES = ['Ember', 'Skyla', 'Thistle', 'Brine', 'Cinder', 'Zephyr', 'Moss', 'Glimmer', 'Talon', 'Nimbus', 'Coral', 'Flint'];

export class Rivals {
  constructor(game) {
    this.g = game; const r = rng(game.world.seed * 5 + 1);
    this.list = game.world.sites.territories.map((t, i) => {
      const d = Object.assign({ color: r.int(0, 9), belly: r.int(0, 5) }, DESIGNS[t.kind]);
      if (d.horns === 'spiky') d.horns = 'swept';
      const stats = totals(d);
      return { t, d, name: NAMES[i % NAMES.length], stats, A: abilities(stats, d, 2), x: t.x, y: t.y, z: t.z, yaw: r() * TAU, R: null, mode: 'ground', ang: r() * TAU, cool: 0, gone: false };
    });
  }
  owned(t) { return (this.g.save.territories || []).includes(t.id); }
  update(dt) {
    const g = this.g, P = g.P; g.rivalNear = null;
    for (const rv of this.list) {
      const d = Math.hypot(rv.t.x - P.pos.x, rv.t.z - P.pos.z);
      const show = d < 420 && !this.owned(rv.t);
      if (show && !rv.R) { rv.R = makeDragon(rv.d); rv.R.g.scale.setScalar(1.35 * SIZE_K); g.scene.add(rv.R.g); }
      if (!show && rv.R) { disposeDragon(rv.R); rv.R = null; }
      if (!rv.R) continue;
      rv.cool -= dt;
      const c = g.contest && g.contest.rival === rv ? g.contest : null;
      let mode = 'ground', speed = 0;
      if (c) ({ mode, speed } = c.driveRival(dt));
      else {
        // patrol: circle the spot, fly above it if it can
        const pd = Math.hypot(P.pos.x - rv.x, P.pos.z - rv.z);
        if (pd < 30 && Math.abs(P.pos.y - rv.y) < 20) { rv.yaw = angLerp(rv.yaw, Math.atan2(P.pos.x - rv.x, P.pos.z - rv.z), 1 - Math.exp(-dt * 3)); mode = rv.startle > 0 ? 'roar' : 'ground'; g.rivalNear = rv; }
        else if (rv.t.kind === 'grotto') { rv.ang += dt * .15; rv.x = rv.t.x + Math.cos(rv.ang) * 6; rv.z = rv.t.z + Math.sin(rv.ang) * 6; rv.y = rv.t.y + 1 + Math.sin(g.T) * .5; rv.yaw = rv.ang + Math.PI; mode = 'swim'; speed = 1; }
        else { rv.x = lerp(rv.x, rv.t.x, dt); rv.z = lerp(rv.z, rv.t.z, dt); rv.y = lerp(rv.y, rv.t.y, dt * 2); mode = Math.sin(g.T * .3 + rv.ang) > .7 ? 'roar' : 'ground'; }
        rv.startle = Math.max(0, (rv.startle || 0) - dt);
      }
      rv.R.g.position.set(rv.x, rv.y, rv.z); rv.R.g.rotation.set(0, rv.yaw, 0);
      animDragon(rv.R, dt, mode, speed, false, 1.35); if (OUT.obj === rv) OUT.object(rv.R.g);
      if (mode === 'roar' && Math.random() < dt * 8) g.fx.emit(rv.R.mouth.getWorldPosition(new THREE.Vector3()), ['#ffffff', '#ffe27a'], 1, 2, .4, .5, 0, new THREE.Vector3(Math.sin(rv.yaw) * 5, 1, Math.cos(rv.yaw) * 5), 2);
    }
  }
}

// ---------- contests ----------
export const CONTEST_INFO = {
  race: { name: 'Race', how: 'Fly, run or swim through the glowing rings in order. First to the last ring wins.' },
  highest: { name: 'Fly highest', how: 'Climb as high as you can in 25 seconds. Hold Jump and drag it up.' },
  roar: { name: 'Roaring contest', how: 'Tap the big ROAR button as fast as you can for 7 seconds!' },
  hunt: { name: 'Hunting contest', how: 'Catch more food than your rival in 60 seconds.' }
};
export function canChallenge(game, rv) {
  const T = TERRITORY[rv.t.kind], st = game.S.stats[T.stat], label = ['Land', 'Air', 'Water'][T.stat];
  if (game.S.stage < 1) return { ok: false, why: `You're too little to challenge ${rv.name}. Grow up first!` };
  if (st < T.need) return { ok: false, why: `This ${T.name.toLowerCase()} needs a dragon built for it: ${label} ${T.need} or more. Yours is ${label} ${st}.` };
  if (rv.cool > 0) return { ok: false, why: `${rv.name} needs a little rest. Try again soon.` };
  return { ok: true };
}

const clearSpot = (w, x, z) => { let ok = true; w.treeGrid.query(x, z, 9, t => { if (Math.hypot(t.x - x, t.z - z) < 9) ok = false; }); return ok; };

export class Contest {
  constructor(game, rv, kind) {
    this.g = game; this.rival = rv; this.kind = kind; this.t = 0; this.done = false; this.me = 0; this.them = 0;
    this.info = CONTEST_INFO[kind]; this.meshes = [];
    const T = rv.t, w = game.world;
    if (kind === 'race') {
      // route: rings around the spot, suited to where the spot is
      const water = T.kind === 'grotto', air = !water && game.A.canFly && rv.A.canFly && T.kind !== 'mesa' && T.kind !== 'grove';
      this.route = []; const n = 6, big = SIZE_K > 1, R = big ? (air ? 190 : water ? 80 : 120) : 70; // wider course and bigger rings for the big, fast dragons
      for (let k = 0; k < n; k++) {
        const a = k / n * TAU + rv.ang; let x, z;
        // swimming rings go in deep water and running rings on dry, open ground: move closer to the nest until one fits
        for (const f of big && !air ? [1, .88, .76, .64, .52, .4, .28] : [1]) {
          x = T.x + Math.cos(a) * R * f * (k % 2 ? 1.2 : .9); z = T.z + Math.sin(a) * R * f * (k % 2 ? 1.2 : .9);
          const depth = w.waterAt(x, z) - w.heightAt(x, z); if (air || (water ? depth > 4 : depth < -.5 && clearSpot(w, x, z))) break;
        }
        const gh = w.heightAt(x, z), wl = w.waterAt(x, z);
        const y = rv.sea ? T.y + 10 + 7 * Math.sin(k * 1.7) : water ? Math.max(gh + 1.5, wl - 1.2) : air ? (big ? Math.max(Math.max(gh, wl) + 16, T.y + 14 + 12 * Math.sin(k * 1.9)) : Math.max(gh, wl) + 12 + k * 3) : Math.max(gh, wl) + 1.6;
        this.route.push(new THREE.Vector3(x, y, z));
      }
      this.route.push(new THREE.Vector3(T.x, T.y + (air ? 8 : 1.5), T.z));
      this.routeMode = water ? 'swim' : air ? 'flap' : 'ground';
      const ringMat = new THREE.MeshBasicMaterial({ color: '#ffd23f', transparent: true, opacity: .8 });
      for (const p of this.route) { const m = new THREE.Mesh(new THREE.TorusGeometry(big ? 11 : 3.2, big ? .7 : .3, 6, 28), ringMat.clone()); m.position.copy(p); game.scene.add(m); this.meshes.push(m); }
      this.myIdx = 0; this.rIdx = 0; this.rp = new THREE.Vector3(rv.x, rv.y, rv.z);
      const stat = water ? rv.A.swim * 1.9 : air ? rv.A.fly * 1.1 : (SIZE_K > 1 ? rv.A.sprint * .95 : rv.A.walk * 1.8 * 1.1);
      this.rSpeed = stat * (big ? .60 : .78); // the big dragons are fast but need room to turn, so rivals leave a fair chance
      this.limit = 120;
    }
    if (kind === 'highest') { this.limit = 25; this.startY = game.P.pos.y; game.P.maxY = game.P.pos.y; this.rTarget = T.y + rv.A.lift * 1.1 * this.limit * (.55 + Math.random() * .2); }
    if (kind === 'roar') { this.limit = 7; this.rRate = 5 + Math.random() * 2; }
    if (kind === 'hunt') { this.limit = 60; this.rNext = 8 + Math.random() * 4; game.critters.spawnR = [12, 45]; }
  }
  // returns {mode, speed} for the rival's animation and moves it
  driveRival(dt) {
    const rv = this.rival, T = rv.t;
    if (this.kind === 'race') {
      const tgt = this.route[Math.min(this.rIdx, this.route.length - 1)], d = this.rp.distanceTo(tgt);
      // gentle rubber band keeps it exciting
      const gap = this.rIdx - this.myIdx, sp = this.rSpeed * (gap > 1 ? .8 : gap < -1 ? 1.15 : 1);
      if (d < 2) this.rIdx++; else this.rp.addScaledVector(tgt.clone().sub(this.rp).normalize(), Math.min(d, sp * dt));
      if (this.routeMode === 'ground') this.rp.y = Math.max(this.g.world.heightAt(this.rp.x, this.rp.z), this.rp.y - dt * 10);
      rv.yaw = angLerp(rv.yaw, Math.atan2(tgt.x - this.rp.x, tgt.z - this.rp.z), .2);
      rv.x = this.rp.x; rv.y = this.rp.y; rv.z = this.rp.z;
      if (this.rIdx >= this.route.length) this.finish(false);
      return { mode: this.routeMode, speed: sp };
    }
    if (this.kind === 'highest') { rv.y = lerp(rv.y, T.y + (this.rTarget - T.y) * Math.min(1, this.t / (this.limit * .8)), dt * 2); this.them = Math.round(rv.y); return { mode: 'flap', speed: 3 }; }
    if (this.kind === 'roar') { this.them = Math.floor(this.t * this.rRate); return { mode: 'roar', speed: 0 }; }
    if (this.kind === 'hunt') { this.rNext -= dt; if (this.rNext <= 0) { this.them++; this.rNext = 8 + Math.random() * 5; } const a = this.g.T * .4; rv.x = T.x + Math.cos(a) * 25; rv.z = T.z + Math.sin(a) * 25; rv.y = this.g.world.heightAt(rv.x, rv.z); rv.yaw = a + Math.PI; return { mode: 'ground', speed: 4 }; }
    return { mode: 'ground', speed: 0 };
  }
  update(dt) {
    if (this.done) return;
    this.t += dt; const g = this.g, P = g.P;
    if (this.kind === 'race') {
      const tgt = this.route[this.myIdx];
      this.meshes.forEach((m, i) => { m.visible = i >= this.myIdx; m.material.color.set(i === this.myIdx ? '#ffd23f' : '#ffffff'); m.material.opacity = i === this.myIdx ? .9 : .35; m.lookAt(g.cam.position); });
      if (P.pos.distanceTo(tgt) < (SIZE_K > 1 ? 10 + P.size * 1.5 : 4 + P.size * 1.5) || (this.routeMode === 'ground' && Math.hypot(P.pos.x - tgt.x, P.pos.z - tgt.z) < 4)) { this.myIdx++; g.sound(700 + this.myIdx * 60, .12, 'triangle', .06); g.fx.emit(tgt, ['#ffd23f', '#ffffff'], 16, 4, .4, .6); if (this.myIdx >= this.route.length) this.finish(true); }
      this.me = this.myIdx; this.them = Math.min(this.rIdx, this.route.length);
    }
    if (this.kind === 'highest') this.me = Math.round(P.maxY);
    if (!this.done && this.t >= this.limit) this.finish(this.kind === 'race' ? false : this.me > this.them);
  }
  tap() { if (this.kind === 'roar' && !this.done) { this.me++; const m = this.g.player.mouthPos(); this.g.fx.emit(m.clone(), ['#ffffff', '#ffe27a'], 3, 3, .5, .4, 0, new THREE.Vector3(Math.sin(this.g.P.yaw) * 8, 1, Math.cos(this.g.P.yaw) * 8), 2); this.g.sound(150 + Math.random() * 60, .08, 'sawtooth', .03); } }
  caught() { if (this.kind === 'hunt') this.me++; }
  finish(win) {
    if (this.done) return; this.done = true; this.win = win;
    this.meshes.forEach(m => { this.g.scene.remove(m); m.geometry.dispose(); });
    this.g.critters.spawnR = [35, 120];
    this.g.contestOver(this);
  }
}
