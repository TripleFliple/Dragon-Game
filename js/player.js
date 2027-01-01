// The player's dragon: movement (walk, climb, glide, fly, swim), survival,
// growth, grabbing (eat, drink, talk, rest, carry), breath, death and the nest.

import { TAU, clamp, lerp, angLerp } from './core.js';
import { WORLD, STAGES, POWERS, abilities, PARTS, GROW, JUMP } from './config.js';
import { collide } from './settlements.js';
const THREE = window.THREE;
const V3 = THREE.Vector3;

export const P = { pos: new V3(), vel: new V3(), yaw: 0, mode: 'ground', size: .6, tree: null, climbCD: 0, push: 0, exert: 1, carry: [], maxY: 0 };
export const S = { stage: 0, growth: 0, food: 100, water: 100, health: 100, oxy: 20, dead: false, deadT: 0, stats: [0, 0, 0], lastHurt: '' };

export function partOf(design, k) { return PARTS.find(p => p.k === k).opts.find(o => o.id === design[k]); }
export function totals(design) { const t = [0, 0, 0]; for (const p of PARTS) { if (!p.opts) continue; const o = partOf(design, p.k); for (let i = 0; i < 3; i++) t[i] += o.s[i]; } return t.map(v => Math.max(0, v)); }

// Free fall: gravity pulls harder each second until air resistance balances it
// at terminal speed vt (drag grows with speed squared, like a real falling body).
const GRAV = 15;
const SAFE_V = Math.sqrt(2 * GRAV * JUMP.safeFall);            // touching down slower than this never hurts
export const leapUp = size => 6 + size * 2.5;                    // upward speed of a jump
function fallStep(vel, dt, vt) {
  const k = GRAV / (vt * vt), v = vel.y;
  vel.y += (-GRAV - k * v * Math.abs(v)) * dt;
}

export class Player {
  constructor(game) { this.g = game; this.A = null; this.colFloor = -1e9; this.breathT = 0; this.floes = []; this.tmp = new V3(); this.tmp2 = new V3(); this.mouth = new V3(); }
  get A_() { return this.A; }
  refresh() { const g = this.g; S.stats = totals(g.save.design); this.A = abilities(S.stats, g.save.design, S.stage); P.size = STAGES[S.stage].size; }
  comfort(b) { const c = partOf(this.g.save.design, 'cover'); return c.comfy.includes(b) ? 'comfy' : c.harsh.includes(b) ? 'harsh' : 'ok'; }
  mouthPos() { const D = this.g.dragon; D.g.updateMatrixWorld(); return D.mouth.getWorldPosition(this.mouth); }
  // highest walkable surface under the dragon at x,z (terrain, tree tops, buildings, ice)
  groundAt(x, y, z) {
    let g = this.g.world.heightAt(x, z);
    this.g.world.treeGrid.query(x, z, 10, p => {
      const dx = x - p.x, dz = z - p.z, d2 = dx * dx + dz * dz;
      if (p.stand) { // rocks: a rounded top, so the dragon walks up onto low ones and stands on the high ones
        if (d2 >= p.tr * p.tr) return; const h = p.y + (p.top - p.y) * Math.sqrt(1 - d2 / (p.tr * p.tr)) ** .6;
        if (y >= h - Math.max(.7, P.size * .45) && h > g) g = h; return;
      }
      if (!p.climb) return; if (d2 < p.pr * p.pr && y >= p.top - .7 && p.top > g) g = p.top; });
    for (const f of this.floes) { const dx = x - f.x, dz = z - f.z; if (dx * dx + dz * dz < f.r * f.r && y >= f.y - .5 && f.y > g) g = f.y; }
    return g;
  }
  update(dt) {
    const g = this.g, ctrl = g.ctrl, keys = g.keys, A = this.A, w = g.world;
    if (g.boats && g.boats.driving) { P.vel.set(0, 0, 0); P.turnLeft = 0; P.sprint = false; P.exert = 1; return; }      // at the wheel of a ship: the stick steers it
    if (P.mode !== 'air') { P.air = null; P.wings = P.falling = false; }                    // every jump starts with the wings closed
    const sm = STAGES[S.stage].speed, size = P.size, rad = .45 * size;
    const fx = Math.sin(g.camYaw), fz = Math.cos(g.camYaw), rx = -fz, rz = fx;
    let mx = ctrl.mv.x, my = ctrl.mv.y;
    const kx = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0), ky = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0); if (kx || ky) { mx = kx; my = ky; }
    const mm = Math.min(1, Math.hypot(mx, my)); let wx = fx * my + rx * mx, wz = fz * my + rz * mx;
    const big = !!(g.dragon && g.dragon.rig);                             // the realistic dragon moves like a heavy animal
    P.sprint = big && !!(keys.ShiftLeft || keys.ShiftRight || ctrl.dblSprint) && mm > .3 && P.mode === 'ground';
    const held = ctrl.jumpHeld;
    const side = (held ? ctrl.tjs.x : 0) + ((keys.KeyE ? 1 : 0) - (keys.KeyQ ? 1 : 0));
    const vert = held ? clamp(ctrl.tjs.y + ((keys.ArrowUp ? 1 : 0) - (keys.ArrowDown ? 1 : 0)), -1, 1) : 0;
    if (keys.ArrowLeft) { g.camYaw += dt * 2.8; g.lastLook = g.T; } if (keys.ArrowRight) { g.camYaw -= dt * 2.8; g.lastLook = g.T; }
    // pulling back on the stick (or S) walks/swims backwards: keep facing ahead so the camera doesn't spin round
    const back = my < -.3 && Math.abs(mx) < -my * 1.2 && P.mode !== 'climb'; // walking, swimming and flying
    if (big && back && P.mode === 'air') this.steer(dt, false, mm, fx * -my + rx * mx, fz * -my + rz * mx); // diving (or braking) in the air: left still turns left
    else if (big && P.mode !== 'climb') this.steer(dt, back, mm, wx, wz);
    else if (mm > .1 && P.mode !== 'climb') P.yaw = angLerp(P.yaw, back ? Math.atan2(-wx, -wz) : Math.atan2(wx, wz), 1 - Math.exp(-dt * (P.mode === 'air' ? 5 : back ? 4 : 10)));
    P.back = back; if (back) P.sprint = false;
    const hx = Math.sin(P.yaw), hz = Math.cos(P.yaw), drx = -hz, drz = hx;
    const sl = Math.max(1, Math.hypot(wx, wz)), stx = wx / sl, stz = wz / sl;               // where the stick points, whichever way the body faces
    if (big && mm > .1 && P.mode !== 'climb') { // it travels where its body points, slowing down to come round, never sliding sideways
      const along = Math.cos(P.turnLeft || 0), ease = P.mode === 'air' ? clamp(.6 + .4 * along, .5, 1) : clamp(.35 + .65 * along, .22, 1), f = mm * (back ? -1 : 1) * ease;
      wx = hx * f; wz = hz * f;
    }
    const wl = w.waterAt(P.pos.x, P.pos.z), floatY = wl - .62 * size;
    P.exert = 1; P.climbCD -= dt;
    const tH = w.heightAt(P.pos.x, P.pos.z);
    if (g.contest && g.contest.kind === 'roar') { P.vel.set(0, 0, 0); }
    else if (P.mode === 'ground') {
      const sp = (P.sprint ? A.sprint : A.walk * (P.back ? .55 : held && !big ? 1.8 : 1)) * sm; if (P.sprint || (held && mm > .1)) P.exert = 1.6;
      const k = 1 - Math.exp(-dt * (g.dragon && g.dragon.rig ? (mm > .1 ? 2.2 : 5) : 10)); // a big animal gathers speed: walk, then run
      P.vel.x = lerp(P.vel.x, wx * sp + drx * side * sp * .7, k); P.vel.z = lerp(P.vel.z, wz * sp + drz * side * sp * .7, k); P.vel.y = 0;
      P.pos.x += P.vel.x * dt; P.pos.z += P.vel.z * dt;
      const gg = Math.max(this.groundAt(P.pos.x, P.pos.y, P.pos.z), this.colFloor), tt = w.heightAt(P.pos.x, P.pos.z);
      if (gg < P.pos.y - .6) P.mode = 'air'; else P.pos.y = gg;
      if (P.mode === 'ground' && gg <= tt + .01 && tt < floatY) { P.mode = 'swim'; P.pos.y = Math.max(tt, floatY); g.fx.emit(P.pos, '#ffffff', 8, 3, .3, .5, 6); }
      if ((ctrl.jumpPressed || P.again) && P.mode !== 'swim') { this.launch(stx, stz, mm, hx, hz); P.vel.y = leapUp(size); P.mode = 'air'; g.sound(380, .12, 'triangle', .05); }
      P.again = false;
    } else if (P.mode === 'air') {
      if (ctrl.jumpPressed && !P.wings && P.vel.y < 0 && P.vel.y > -SAFE_V && P.pos.y - Math.max(this.groundAt(P.pos.x, P.pos.y, P.pos.z), this.colFloor) < -P.vel.y * JUMP.chain) { P.again = true; ctrl.jumpPressed = false; } // about to land: hop again on touching down
      if (!P.air) { const v = Math.hypot(P.vel.x, P.vel.z); P.air = { v, free: 0, dx: v > .01 ? P.vel.x / v : hx, dz: v > .01 ? P.vel.z / v : hz }; } // speed and direction at take-off
      // the wings only open when asked: a second tap of Jump in the air, or a grown dragon holding Jump to flap
      if (A.canGlide && !P.wings && (ctrl.jumpPressed || (A.canFly && held && ctrl.holdT > JUMP.hold))) { P.wings = true; g.sound(240, .16, 'sine', .05); }
      const flapping = P.wings && A.canFly && held;
      if (flapping) {
        P.exert = 1.7; let tvy = vert * A.lift * sm + .2;
        if (vert < -.3) fallStep(P.vel, dt, (big ? 95 : 55) * -vert); // diving: wings tucked, gravity takes over up to a top speed
        else P.vel.y = lerp(P.vel.y, tvy, 1 - Math.exp(-dt * 3));
        const sp = A.fly * sm * (P.back ? (big ? .25 : .5) : 1), k = 1 - Math.exp(-dt * (big ? 3.4 : 2.5));
        if (big) { // speed builds steadily with each wingbeat and is kept by the wings, turning stays crisp
          const want = (wx * hx + wz * hz) * sp, fwd = P.vel.x * hx + P.vel.z * hz, latx = P.vel.x - hx * fwd, latz = P.vel.z - hz * fwd;
          const gain = A.fly * sm / (fwd < want ? 3.6 : 1.6) * dt, s = fwd + Math.max(-gain, Math.min(gain, want - fwd)), keep = Math.exp(-dt * 4);
          P.vel.x = hx * s + latx * keep + drx * side * sp * .3 * (1 - keep); P.vel.z = hz * s + latz * keep + drz * side * sp * .3 * (1 - keep);
        } else { P.vel.x = lerp(P.vel.x, wx * sp + drx * side * sp * .6, k); P.vel.z = lerp(P.vel.z, wz * sp + drz * side * sp * .6, k); }
      } else if (P.wings && P.vel.y < 0 && big && P.back) { // pulling back while gliding: fold the wings and nosedive
        P.diving = true;
        P.vel.y = Math.max(P.vel.y - 24 * dt, -95);
        const fwd = Math.max(P.vel.x * hx + P.vel.z * hz, A.glide * sm * .6), k = 1 - Math.exp(-dt * 2);
        P.vel.x = lerp(P.vel.x, hx * fwd, k); P.vel.z = lerp(P.vel.z, hz * fwd, k);
      } else if (P.wings && P.vel.y < 0) {
        P.vel.y = P.vel.y < -A.sink ? lerp(P.vel.y, -A.sink, 1 - Math.exp(-dt * 1.6)) : Math.max(P.vel.y - 11 * dt, -A.sink); // wings catch the air after a dive
        const sp = A.glide * sm * (P.back ? (big ? -.15 : .35) : Math.max(.55, mm)), k = 1 - Math.exp(-dt * 2); // pulling back while gliding brakes; the big dragon then drifts slowly backward
        P.vel.x = lerp(P.vel.x, hx * sp + drx * side * sp * .5, k); P.vel.z = lerp(P.vel.z, hz * sp + drz * side * sp * .5, k);
        g.hint('glide', A.canFly ? 'Gliding! Hold Jump to flap and fly' : 'Gliding! Steer with the stick', 2.5);
      } else if (P.wings) { // wings open and still rising: keep the speed it has
        fallStep(P.vel, dt, big ? 75 : 42);
        const sp = Math.min(A.glide * sm, Math.hypot(P.vel.x, P.vel.z)) * (P.back ? .5 : 1), k = 1 - Math.exp(-dt * 3);
        P.vel.x = lerp(P.vel.x, hx * sp, k); P.vel.z = lerp(P.vel.z, hz * sp, k);
      } else this.leap(dt, stx, stz, mm, size, big);
      P.falling = !P.wings || (P.falling && P.vel.y < -SAFE_V * .55);       // opening the wings in time breaks the fall
      if (!(P.wings && P.vel.y < 0 && big && P.back && P.mode === 'air')) P.diving = false;
      P.pos.addScaledVector(P.vel, dt); // no height limit: every dragon may fly as high as it likes
      const gg = Math.max(this.groundAt(P.pos.x, P.pos.y, P.pos.z), this.colFloor), tt = w.heightAt(P.pos.x, P.pos.z), fl2 = w.waterAt(P.pos.x, P.pos.z) - .62 * size;
      if (gg <= tt + .01 && tt < fl2 && P.pos.y <= fl2) { P.mode = 'swim'; P.again = false; P.vel.y *= .3; g.fx.emit(this.tmp.set(P.pos.x, fl2 + .6 * size, P.pos.z), '#ffffff', 14, 4, .35, .6, 8); g.sound(200, .2, 'sine', .06); }
      else if (P.pos.y <= gg) { P.pos.y = gg; if (P.falling) this.touchDown(-P.vel.y); P.vel.y = 0; P.mode = 'ground'; }
    } else if (P.mode === 'swim') {
      const sp = A.swim * sm * (P.back ? .55 : held ? 1.9 : 1); if (held) P.exert = 1.4;
      const k = 1 - Math.exp(-dt * 4);
      // holding Swim with no stick swims straight ahead where the dragon faces
      const fwd = held && mm < .1 && !P.back ? 1 : 0;
      P.vel.x = lerp(P.vel.x, wx * sp + hx * fwd * sp + drx * side * sp * .7, k); P.vel.z = lerp(P.vel.z, wz * sp + hz * fwd * sp + drz * side * sp * .7, k);
      const tvy = held ? vert * sp * .9 : 0; P.vel.y = lerp(P.vel.y, tvy, k); // stays at its depth; hold Swim centered = level, drag up/down to rise/dive
      P.pos.addScaledVector(P.vel, dt);
      const fy = w.waterAt(P.pos.x, P.pos.z) - .62 * size;
      if (P.pos.y > fy) {
        // breaching: rising fast from below carries the dragon right out of the water
        if (P.vel.y > 3 && P.diveDepth > 1.2) { const up = S.stage >= 1 ? Math.max(P.vel.y * 1.7, 9 + size * 2.5) : Math.max(P.vel.y * 1.2, 5 + size * 1.5); P.vel.y = up; P.vel.x *= 1.25; P.vel.z *= 1.25; P.mode = 'air'; P.pos.y = fy + .05; P.diveDepth = 0; g.fx.emit(this.tmp.set(P.pos.x, fy + .6 * size, P.pos.z), ['#ffffff', '#dff4ff'], 24, 6, .5, .8, 9); g.sound(260, .2, 'sine', .06); }
        else { P.pos.y = fy; if (P.vel.y > 0) P.vel.y = 0; P.diveDepth = 0; }
      } else P.diveDepth = Math.max(P.diveDepth || 0, fy - P.pos.y); // deepest point since last at the surface
      const fl = w.heightAt(P.pos.x, P.pos.z); if (P.pos.y < fl) P.pos.y = fl;
      const floe = this.groundAt(P.pos.x, P.pos.y + 1, P.pos.z);
      if (fl > fy + .05) { P.mode = 'ground'; P.pos.y = fl; }
      else if (floe > fy + .2 && floe > fl + .5) { P.mode = 'ground'; P.pos.y = floe; }
      const leapUp = S.stage >= 1 ? 3 : .4; // young and grown dragons can burst out from below the surface
      if (ctrl.jumpReleased && ctrl.holdT < .25 && P.pos.y > fy - leapUp) { P.vel.y = S.stage >= 1 ? 11 + size * 3 : 7 + size * 2; const f = S.stage >= 1 ? 1.4 : 1; P.vel.x *= f; P.vel.z *= f; P.mode = 'air'; P.pos.y = Math.max(P.pos.y, fy) + .05; if (S.stage >= 1) g.fx.emit(this.tmp.set(P.pos.x, fy + .6 * size, P.pos.z), ['#ffffff', '#dff4ff'], 20, 6, .5, .8, 9); g.fx.emit(this.tmp.set(P.pos.x, fy + .6 * size, P.pos.z), '#ffffff', 14, 4, .35, .6, 8); }
      g.hint('swim', 'Swimming! You stay at your depth. Hold Swim to swim ahead, drag it up or down to rise or dive. Tap it at the surface to leap out.', 3.2);
    } else if (P.mode === 'climb') {
      const t = P.tree; let nx = P.pos.x - t.x, nz = P.pos.z - t.z; const d = Math.hypot(nx, nz) || 1; const an = Math.atan2(nx / d, nz / d) - mx * dt * 1.6; nx = Math.sin(an); nz = Math.cos(an);
      const R = t.tr + rad * .9; P.pos.x = t.x + nx * R; P.pos.z = t.z + nz * R; P.yaw = Math.atan2(-nx, -nz); P.vel.set(0, 0, 0);
      P.climbV = my * A.climb * sm; P.pos.y += P.climbV * dt; if (Math.abs(my) > .2) P.exert = 1.3;
      if (P.pos.y <= tH) { P.pos.y = tH; P.mode = 'ground'; P.climbCD = .6; }
      else if (P.pos.y >= t.top - .25) { P.pos.set(t.x + nx * t.pr * .35, t.top, t.z + nz * t.pr * .35); P.mode = 'ground'; P.climbCD = .6; P.yaw = Math.atan2(nx, nz); g.hint('treetop', A.canGlide ? 'Treetop! Jump, then tap Jump again to glide' : 'Treetop! When you grow, you can glide from here', 2.8); }
      if (ctrl.jumpPressed) { P.vel.set(nx * 5, 6, nz * 5); P.mode = 'air'; P.climbCD = .6; P.yaw = Math.atan2(nx, nz); }
    }
    // trees and rocks block the way (and can be climbed by pushing into them)
    if (P.mode !== 'climb') {
      let pushing = false;
      w.treeGrid.query(P.pos.x, P.pos.z, 6, t => {
        const dx = P.pos.x - t.x, dz = P.pos.z - t.z, R = t.tr + rad; if (dx > R || dx < -R || dz > R || dz < -R) return;
        const d2 = dx * dx + dz * dz;
        const de = Math.max(0, Math.sqrt(d2) - rad), rockH = t.stand ? t.y + (t.top - t.y) * Math.sqrt(Math.max(0, 1 - de * de / (t.tr * t.tr))) ** .6 : 0; // height where the dragon's front meets it
        if (t.stand && P.pos.y >= rockH - Math.max(.7, size * .45)) return;                     // low enough to step onto
        if (d2 < R * R && P.pos.y < t.top - (t.type === 'rock' ? .3 : (t.cr || 1) * 1.5) && P.pos.y + size > t.y) {
          const d = Math.sqrt(d2) || .01; P.pos.x = t.x + dx / d * R; P.pos.z = t.z + dz / d * R;
          if (t.climb && P.climbCD <= 0 && P.mode !== 'swim' && mm > .3 && -(wx * dx + wz * dz) / (d * mm) > .6) { pushing = true; P.push += dt; if (P.push > .25) { this.startClimb(t); P.push = 0; } }
        }
      });
      if (!pushing) P.push = 0;
    }
    // buildings, walls, towers, floating islands
    this.colFloor = collide(g.colliders, P.pos, rad, size * 1.2);
    if (g.boats) this.colFloor = Math.max(this.colFloor, g.boats.collide(P.pos, rad, size * 1.2));
    // the realistic dragon is long: its chest, neck, head and tail must not sink into trunks, rocks or walls either
    const D = g.dragon;
    if (D && D.rig && D.B && D.B.head && P.mode !== 'climb') {
      const shift = this.tmp.copy(P.pos).sub(D.g.position), q = this.tmp2, cq = this.cq || (this.cq = new V3());
      for (const [n, r0] of [['chest', .9], ['neck_03', .5], ['head', .55], ['tail_03', .45]]) {
        const b = D.B[n]; if (!b) continue;
        q.setFromMatrixPosition(b.matrixWorld).add(shift); const rr = r0 * size / 3;
        w.treeGrid.query(q.x, q.z, 6, t => {
          const dx = q.x - t.x, dz = q.z - t.z, R = t.tr + rr, d2 = dx * dx + dz * dz; if (d2 >= R * R) return;
          const d = Math.sqrt(d2) || .01, de = Math.max(0, d - rr);
          const solidTop = t.stand ? t.y + (t.top - t.y) * Math.sqrt(Math.max(0, 1 - de * de / (t.tr * t.tr))) ** .6 : t.y + (t.th || 2);   // rock dome or tree trunk
          if (q.y - rr > solidTop || q.y + rr < t.y) return;
          const k = (R - d) / d; P.pos.x += dx * k; P.pos.z += dz * k; q.x += dx * k; q.z += dz * k;
        });
        cq.set(q.x, q.y - rr, q.z); const bx = cq.x, bz = cq.z;
        collide(g.colliders, cq, rr, rr * 2, null, true); if (g.boats && !g.boats.on) g.boats.collide(cq, rr, rr * 2, false);
        P.pos.x += cq.x - bx; P.pos.z += cq.z - bz;
      }
    }
    // storm at the edge of the world
    const r = Math.hypot(P.pos.x, P.pos.z), RS = WORLD.stormRadius;
    if (r > RS - 60) {
      const k = (r - (RS - 60)) / 60; P.pos.x -= P.pos.x / r * k * k * 18 * dt; P.pos.z -= P.pos.z / r * k * k * 18 * dt; g.hint('storm', 'A big storm! The wind pushes you back', 2.5);
      if (r > RS) { S.health -= 10 * dt; S.lastHurt = 'storm'; } if (r > RS + 20) { P.pos.x *= (RS + 20) / r; P.pos.z *= (RS + 20) / r; }
    }
    P.maxY = Math.max(P.maxY, P.pos.y);
    // melt ice floes
    for (const f of this.floes) { f.t -= dt; if (f.t < 3) { f.mesh.material.transparent = true; f.mesh.material.opacity = f.t / 3; } }
    if (this.floes.length && this.floes[0].t <= 0) { const f = this.floes.shift(); g.scene.remove(f.mesh); f.mesh.material.dispose(); }
  }
  // speeds [stick held forward, no stick] that make a standing hop cover JUMP.hop and JUMP.tap
  hopSpeeds() {
    const K = JUMP.steer, T = 2 * leapUp(P.size) / GRAV, e = (1 - Math.exp(-K * T)) / K, tap = JUMP.tap * P.size / T;
    return [(JUMP.hop * P.size - tap * e) / (T - e), tap];
  }
  // push off: a hop from standing (or from the last hop's landing) always starts the same, so every hop in a row covers the same ground
  launch(sx, sz, mm, hx, hz) {
    const [hop, tap] = this.hopSpeeds(); let v = Math.hypot(P.vel.x, P.vel.z), dx = hx, dz = hz;
    if (v > hop * 1.06) { dx = P.vel.x / v; dz = P.vel.z / v; }
    else { const l = Math.hypot(sx, sz), stick = mm > .1 && l > .01; const kx = stick ? sx / l : hx, kz = stick ? sz / l : hz; P.vel.x = kx * tap; P.vel.z = kz * tap; v = tap; if (stick && !P.back) { dx = kx; dz = kz; } }
    P.air = { v, free: tap, dx, dz };
  }
  // a jump with the wings closed. Holding the stick the way it leapt keeps the take-off speed, letting go slows it,
  // pulling back stops it and drifts back a little, and sideways bends the path: that is how you aim a landing.
  leap(dt, sx, sz, mm, size, big) {
    fallStep(P.vel, dt, big ? 75 : 42);
    const a = P.air, [hop] = this.hopSpeeds();
    const run = this.A.walk * STAGES[S.stage].speed, far = a.v > run ? run + (a.v - run) * JUMP.sprintKeep : a.v;        // a sprint carries farther than a run, but not by its full speed
    const now = Math.hypot(P.vel.x, P.vel.z), cap = Math.max(hop, far);
    if (now > cap) { const q = lerp(now, cap, 1 - Math.exp(-dt * JUMP.bleed)) / now; P.vel.x *= q; P.vel.z *= q; }
    let top = 0;
    if (mm > .1) { const c = (sx * a.dx + sz * a.dz) / (Math.hypot(sx, sz) || 1), fwd = cap, side = Math.max(hop, far * .45); top = c > 0 ? lerp(side, fwd, c) : lerp(side, hop, -c); }
    const k = 1 - Math.exp(-dt * (mm > .1 ? JUMP.steer : JUMP.release)), free = a.free * (1 - (mm > .1 ? mm : 0));   // no stick: a leap drifts on at the speed of a small hop
    P.vel.x = lerp(P.vel.x, sx * top + a.dx * free, k); P.vel.z = lerp(P.vel.z, sz * top + a.dz * free, k);
    if (this.A.canGlide && P.vel.y < -7) this.g.hint('wings', 'Tap Jump again to open your wings!', 2.5);
  }
  // landing with the wings closed: a high fall hurts
  touchDown(v) {
    if (v <= SAFE_V) return;
    const g = this.g, hurt = Math.min(JUMP.worst, JUMP.firstHurt + (v * v / (2 * GRAV) - JUMP.safeFall) * JUMP.perMetre);
    S.health -= hurt; S.lastHurt = 'fall'; P.vel.x *= .3; P.vel.z *= .3; g.hurtT = g.T + .35;
    g.fx.emit(this.tmp.copy(P.pos).add(this.tmp2.set(0, .2, 0)), ['#d9cba9', '#efe6cf', '#ffffff'], 26, 3 + P.size, .3, .7, 4); g.sound(95, .3, 'triangle', .12);
    g.hint('fall', this.A.canGlide ? 'Ouch! Tap Jump in the air to open your wings before you land' : 'Ouch! That was a high fall', 3);
  }
  // turning with weight: the turn builds up, has a top rate, and eases off as the dragon comes onto its new heading
  steer(dt, back, mm, wx, wz) {
    const A = this.A, hs = Math.hypot(P.vel.x, P.vel.z), air = P.mode === 'air';
    let left = 0;
    if (mm > .1) { const want = back ? Math.atan2(-wx, -wz) : Math.atan2(wx, wz); left = ((want - P.yaw + Math.PI) % TAU + TAU) % TAU - Math.PI; }
    const pace = clamp(hs / (A.walk * STAGES[S.stage].speed), 0, 1);
    const top = (air ? 2.0 * A.turnAir : P.mode === 'swim' ? 1.8 : P.sprint ? 2.1 * A.turnLand : lerp(3.0, 2.7, pace) * A.turnLand) * [1.3, 1.15, 1][S.stage];
    P.turnV = lerp(P.turnV || 0, clamp(left * 3.2, -top, top), 1 - Math.exp(-dt * (air ? 4 : 5.5)));
    P.yaw += P.turnV * dt; P.turnLeft = left;
  }
  startClimb(t) { P.mode = 'climb'; P.tree = t; P.vel.set(0, 0, 0); this.g.hint('climb', 'Climbing! Push the stick up to climb, Jump to leap off', 3); }

  // ---------- survival ----------
  survival(dt) {
    const g = this.g, A = this.A, b = P.mode === 'swim' ? 'ocean' : g.curBiome, c = this.comfort(b), mul = (c === 'harsh' ? 1.8 : c === 'comfy' ? .75 : 1) * (1 + (P.exert - 1) * .6) * (g.T < (g.blessT || 0) ? .5 : 1);
    S.full = Math.max(0, (S.full || 0) - dt);                          // a good meal keeps you full for a while before the bar goes down again
    S.food = Math.max(0, S.food - (S.full > 0 ? .02 : .115) * mul * dt); S.water = 100; // no more thirst: food is the only need
    const under = P.pos.y + 1.25 * P.size < g.world.waterAt(P.pos.x, P.pos.z) - .05;
    S.under = under;
    if (under && g.save.design.cover === 'slick') { S.oxy = A.oxy; g.hint('gills', 'Your slick skin breathes under water. Stay down as long as you like!', 3); }
    else if (under) { S.oxy = Math.max(0, S.oxy - dt); if (S.oxy < A.oxy * .35) g.hint('oxy', 'Running out of air! Swim up', 2); } else S.oxy = Math.min(A.oxy, S.oxy + dt * 5);
    if (S.food <= 0 || S.water <= 0) { S.health -= 1.2 * dt; S.lastHurt = S.food <= 0 ? 'food' : 'water'; g.hint('starve' + S.lastHurt, S.lastHurt === 'food' ? 'So hungry! Find food fast' : 'So thirsty! Find water fast', 2.5); }
    else if (S.oxy <= 0) { S.health -= 12 * dt; S.lastHurt = 'oxy'; }
    else if (S.food > 30 && S.water > 50) S.health = Math.min(100, S.health + 3 * dt);
    if (S.food < 25) g.hint('lowfood', 'Getting hungry. Look for fruit, small animals or fish', 2.5);
    if (S.stage < 2 && S.food > 40 && S.water > 40) S.growth += GROW.passive * dt;   // slow on its own: eating is what makes a dragon grow
    if (S.stage < 2 && S.growth >= 100) {
      if (g.inside) { S.growth = 100; if (!g.growWait) { g.growWait = true; g.toast("It's time to grow up and fly away.", 4); } }   // grows once back outside
      else this.growUp();
    }
    if (S.health <= 0) this.die();
  }
  growUp() {
    const g = this.g; S.stage = Math.min(2, S.stage + 1); S.growth = 0; this.refresh(); g.applyStage();
    [523, 659, 784].forEach((f, i) => setTimeout(() => g.sound(f, .2, 'sine', .08), i * 150));
    g.fx.emit(this.tmp.copy(P.pos).add(this.tmp2.set(0, P.size, 0)), ['#ffd23f', '#ffffff', '#ff9ecb'], 40, 6, .4, 1.2, 3);
    const wing = g.save.design.wings !== 'none';
    g.toast(S.stage === 1 ? (wing ? 'You grew into a young dragon! Jump from high places, then tap Jump again to open your wings.' : 'You grew into a young dragon! Faster and stronger.') : (wing ? 'You are grown up! Hold Jump in the air to flap and fly. Drag it up to climb higher.' : 'You are grown up! No wings, so the land and water are yours.'), 4.5);
    g.saveNow();
  }
  die() {
    const g = this.g; if (S.dead) return; S.dead = true; S.deadT = 0;
    g.fx.emit(this.tmp.copy(P.pos).add(this.tmp2.set(0, P.size * .8, 0)), ['#ffffff', '#ffe6a1', '#c4e4ff', '#ffd3df'], 60, 2.5, .35, 2, -1);
    g.sound(660, .5, 'sine', .06); setTimeout(() => g.sound(440, .6, 'sine', .05), 250);
    // carried things stay where the dragon fell
    if (P.carry.length) { g.save.bag = { x: P.pos.x, y: Math.max(P.pos.y, g.world.heightAt(P.pos.x, P.pos.z)) + .3, z: P.pos.z, items: P.carry.slice() }; P.carry = []; }
    if (g.rideHuman) g.endRide(false);
    g.onDeath();
  }
  respawn() {
    const g = this.g, n = g.save.nest;
    S.stage = /[?&]grown/.test(location.search) ? 2 : 0; S.growth = 0;   // ?grown: start grown up, for testing
    S.food = 100; S.full = 60; S.water = 100; S.health = 100; S.dead = false; S.lastHurt = '';
    this.refresh(); S.oxy = this.A.oxy;
    P.pos.set(n.x, n.y + .12, n.z); P.vel.set(0, 0, 0); P.mode = 'ground'; P.tree = null; P.yaw = 0;
    g.applyStage();
    for (const k of ['oxy', 'starvefood', 'starvewater', 'lowfood', 'lowwater', 'storm', 'fall', 'wings']) delete g.seen[k];
  }

  // ---------- breath ----------
  breath(dt) {
    const g = this.g; this.breathT -= dt; if (this.breathT > 0) return; this.breathT = .045;
    const pw = g.save.power || 'puff', def = POWERS[pw], m = this.mouthPos(), hx = Math.sin(P.yaw), hz = Math.cos(P.yaw);
    const pitch = g.dragon.g.rotation.x, dir = this.tmp2.set(hx * Math.cos(pitch), -Math.sin(pitch) * .6, hz * Math.cos(pitch));
    const range = def.range * (.6 + P.size * .4);
    if (pw === 'lightning') { if (Math.random() < .35) { for (let k = 0; k < 6; k++) g.fx.emit(this.tmp.copy(m).addScaledVector(dir, range * k / 6 + Math.random()), def.color, 1, .5, .3, .25); } }
    else g.fx.emit(m.clone(), def.color, 2, 1.2, .25 + P.size * .25, .5, pw === 'water' ? 6 : pw === 'ice' ? 1 : -1.5, this.tmp.copy(dir).multiplyScalar(range * 1.4).add(P.vel), 1.8);
    S.food = Math.max(0, S.food - dt * .15);
    const inCone = (x, y, z) => { const dx = x - m.x, dy = y - m.y, dz = z - m.z, d = Math.hypot(dx, dy, dz); return d < range && (dx * dir.x + dz * dir.z) / (d || 1) > (pw === 'lightning' ? .85 : .65); };
    g.critters.daze(inCone, pw);
    if (g.rivalNear && inCone(g.rivalNear.x, g.rivalNear.y + 1, g.rivalNear.z)) g.rivalNear.startle = 1;
    // power-specific effects
    if (pw === 'fire') for (const b of g.beacons) if (!b.lit && inCone(b.x, b.y, b.z)) g.lightBeacon(b);
    if (pw === 'water') g.waterAt(m, dir, range, inCone);
    if (pw === 'ice' && !this.iceCD) {
      const tx = m.x + dir.x * range * .7, tz = m.z + dir.z * range * .7, wl = g.world.waterAt(tx, tz);
      if (g.world.heightAt(tx, tz) < wl - .5 && Math.abs(m.y - wl) < 8) { this.addFloe(tx, wl + .3, tz); this.iceCD = true; setTimeout(() => this.iceCD = false, 500); }
    }
  }
  addFloe(x, y, z) {
    if (this.floes.some(f => Math.hypot(f.x - x, f.z - z) < 2.2)) return;
    const r = 2.6, m = new THREE.Mesh(new THREE.CylinderGeometry(r, r * .9, 1.2, 9), new THREE.MeshLambertMaterial({ color: '#e8f8ff' }));
    m.position.set(x, y - .6, z); m.renderOrder = 2; this.g.scene.add(m);
    this.floes.push({ x, y, z, r, t: 30, mesh: m }); if (this.floes.length > 24) { const f = this.floes.shift(); this.g.scene.remove(f.mesh); }
    this.g.hint('ice', 'Ice breath freezes water into floating ice you can stand on!', 3);
  }
}
