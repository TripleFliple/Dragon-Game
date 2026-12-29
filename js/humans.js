// Humans who live in the settlements: simple daily wandering, reactions to
// the dragon, talking, jobs (quests), rides, bonds and dragon shelters.
// Rendered with a handful of InstancedMeshes; only people near the camera
// are drawn or simulated.

import { TAU, clamp, angLerp, rng } from './core.js';
import { makeHumanGeometries, peopleParts, makePeopleMaterial } from './models.js';
import { SPECIES, speciesAt } from './critters.js';
import { OUT } from './outline.js';
const THREE = window.THREE;

export class Humans {
  constructor(game, list, max) {
    this.g = game; this.list = list; this.max = max;
    const geo = makeHumanGeometries(), mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const mk = gg => { const m = new THREE.InstancedMesh(gg, mat, max); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.setColorAt(0, new THREE.Color()); m.count = 0; game.scene.add(m); return m; };
    this.parts = { body: mk(geo.body), head: mk(geo.head), hair: mk(geo.hair), legL: mk(geo.leg), legR: mk(geo.leg), armL: mk(geo.arm), armR: mk(geo.arm) };
    this.m = new THREE.Matrix4(); this.l = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.v = new THREE.Vector3(); this.sc = new THREE.Vector3(); this.c = new THREE.Color();
    this.rider = null;
    // villagers made from the sculpted parts (when loaded): one instanced mesh per part, made when first needed
    this.fancy = peopleParts.ready;
    if (this.fancy) { for (const k in this.parts) this.parts[k].visible = false; this.pmat = makePeopleMaterial(); this.pm = {}; this.cap = 140; this.tc = [new THREE.Color(), new THREE.Color(), new THREE.Color()]; }
  }
  partMesh(name) {
    let p = this.pm[name];
    if (!p) {
      const src = peopleParts.geo[name], g = new THREE.BufferGeometry();
      for (const a of ['position', 'normal', 'color', 'tw']) g.setAttribute(a, src.attributes[a]);
      g.setIndex(src.index);
      const att = () => { const b = new THREE.InstancedBufferAttribute(new Float32Array(this.cap * 3), 3); b.setUsage(THREE.DynamicDrawUsage); return b; };
      g.setAttribute('iSkin', att()); g.setAttribute('iMain', att()); g.setAttribute('iAcc', att());
      const m = new THREE.InstancedMesh(g, this.pmat, this.cap); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.count = 0;
      this.g.scene.add(m); p = this.pm[name] = { m, n: 0, g };
    }
    return p;
  }
  putPart(name, mat, skin, main, acc) {
    const p = this.partMesh(name); if (p.n >= this.cap) return;
    const i = p.n++, g = p.g;
    p.m.setMatrixAt(i, mat); if (OUT.on) OUT.part(g, mat);
    g.attributes.iSkin.setXYZ(i, skin.r, skin.g, skin.b); g.attributes.iMain.setXYZ(i, main.r, main.g, main.b); g.attributes.iAcc.setXYZ(i, acc.r, acc.g, acc.b);
  }
  writeFancy(h) {
    const { m, l, q, e, v, sc } = this, L = h.look, meta = peopleParts.meta;
    if (!L._c) L._c = { skin: new THREE.Color(L.skinC), hair: new THREE.Color(L.hairC), eye: new THREE.Color(L.eyeC), main: new THREE.Color(L.main), acc: new THREE.Color(L.acc), pants: new THREE.Color(L.pantsC), boot: new THREE.Color(L.bootC), hat: new THREE.Color(L.hatC), white: new THREE.Color(1, 1, 1) };
    const C = L._c, cam = this.g.cam.position;
    let x = h.x, y = h.y, z = h.z, yaw = h.yaw, sit = !!h.sit;
    if (h === this.rider) { const R = this.g.P; const sz = R.size; x = R.pos.x - Math.sin(R.yaw) * .1 * sz; z = R.pos.z - Math.cos(R.yaw) * .1 * sz; y = R.pos.y + 1.05 * sz - .55; yaw = R.yaw; sit = true;
      const seat = this.g.dragon && this.g.dragon.seat; if (seat) { seat.updateWorldMatrix(true, false); const p = seat.getWorldPosition(this.seatPos || (this.seatPos = new THREE.Vector3())); x = p.x; y = p.y - .72; z = p.z; } }
    const lod = Math.hypot(x - cam.x, y - cam.y, z - cam.z) < 38 ? '' : '_lo', k = L.height || 1;
    // walking: long skirts and coats hide the legs, so those steps are short; everyone bobs a little with each step
    const LONG = L.leg === 'leg_skirt' || /body_(dress|gown|robe|kaftan)/.test(L.body), stride = LONG ? .1 : .3;
    if (h.walk && !sit) y += Math.abs(Math.sin(h.walk)) * .03 * k;
    e.set(0, yaw, 0); q.setFromEuler(e); m.compose(v.set(x, y, z), q, sc.set(k, k, k));
    // children: the head is bigger for the body (scaled about the neck), like real children
    let mh = m;
    if (L.kid) { const ny = meta.neck || 1.28, hk = 1.32 - (L.height - .6) * .8; mh = this.mh || (this.mh = new THREE.Matrix4()); mh.makeTranslation(0, ny, 0).multiply(this.l.makeScale(hk, hk, hk)).multiply(this.l2 || (this.l2 = new THREE.Matrix4()).makeTranslation(0, -ny, 0)); mh.premultiply(m); }
    else { const ny = meta.neck || 1.28, hk = 1.08; mh = this.mh || (this.mh = new THREE.Matrix4()); mh.makeTranslation(0, ny, 0).multiply(this.l.makeScale(hk, hk, hk)).multiply((this.l2 || (this.l2 = new THREE.Matrix4())).makeTranslation(0, -ny, 0)).premultiply(m); }   // a slightly bigger head, like the pictures
    if (L.f) { const t = this.mf || (this.mf = new THREE.Matrix4()); t.makeTranslation(0, -.045, 0).premultiply(mh); mh = t; }   // a woman's head sits lower: a shorter neck
    this.putPart(L.head + lod, mh, C.skin, C.hair, C.eye);
    this.putPart(L.body + lod, m, C.skin, C.main, C.acc);
    if (L.hairS && !(L.hat === 'hat_scarf')) this.putPart(L.hairS + lod, mh, C.white, C.hair, C.hair);
    if (L.beard) this.putPart(L.beard + lod, mh, C.white, C.hair, C.hair);
    if (L.hat) this.putPart(L.hat + lod, mh, C.white, C.hat, C.acc);
    const sw = Math.sin(h.walk) * stride, S = meta.shoulder, H = meta.hip, lk = LONG ? 1 : 1.16;
    for (const [side, leg] of [[1, true], [-1, true], [1, false], [-1, false]]) {
      let rx = leg ? sw * side : -Math.sin(h.walk) * .42 * side, rz = 0;
      if (leg && sit) { rx = -1.3; rz = side * .35; }
      if (!leg && h.wave && side > 0) { rx = 0; rz = 2.6 + Math.sin(this.g.T * 9) * .35; }
      if (!leg && h.state === 'talk' && side > 0) { rx = -.6 + Math.sin(this.g.T * 4) * .3; }
      if (!leg && sit) { rx = -.5; }
      const j = leg ? H : S;
      e.set(rx, 0, rz); q.setFromEuler(e); l.compose(v.set(side * j[0], j[1], j[2]), q, leg ? sc.set(lk, 1, lk) : sc.set(1, 1, 1));   // sturdier legs
      l.premultiply(m);
      const nm = (leg ? L.leg : L.arm) + lod + (side > 0 ? '' : ':R');
      if (leg) this.putPart(nm, l, C.skin, C.pants, C.boot);
      else this.putPart(nm, l, C.skin, L.arm === 'arm_puff' ? C.white : C.main, C.acc);
    }
  }
  groundY(h) { if (h.s.kind === 'sky') { const f = !h.onSky ? this.skyFloor(h.x, h.z, h.s.y + 10, 30) : this.skyFloor(h.x, h.z, h.y); if (f > -1e8) h.onSky = true; return f > -1e8 ? f : (h.onSky ? h.y : h.s.y + 1); } return Math.max(this.g.world.heightAt(h.x, h.z), this.g.world.waterAt(h.x, h.z)); }
  // in the sky, people walk only on island tops and bridges: the highest of those under x,z near their height (none = the edge)
  skyFloor(x, z, y, below = 6) {
    let floor = -1e9;
    for (const it of this.g.colliders.islands || []) { if (Math.abs(x - it.x) > it.R || Math.abs(z - it.z) > it.R) continue; const t = it.topAt(x, z); if (t !== null && t > it.y - .3 * it.k && t <= y + 3 && t >= y - below && t > floor) floor = t; }
    this.g.colliders.query(x, z, 40, c => {
      if (c.perch || c.dome) return;
      if (c.top > y + 3 || c.top < y - below) return;
      if (c.r !== undefined) { if (Math.hypot(x - c.x, z - c.z) < c.r - .4 && c.top > floor) floor = c.top; return; }
      if (!(c.hz <= 1.4)) return;  // houses are not floors; bridge planks are narrow
      const cs = Math.cos(c.ang), sn = Math.sin(c.ang), dx = x - c.x, dz = z - c.z, lx = dx * cs - dz * sn, lz = dx * sn + dz * cs;
      const t = c.top + (c.slope || 0) * lx; if (Math.abs(lx) < c.hx && Math.abs(lz) < c.hz - .3 && t > floor) floor = t;
    });
    return floor;
  }
  update(dt) {
    const P = this.g.P, cam = this.g.cam.position, bonds = this.g.save.bonds;
    let n = 0;
    const draw = [];
    for (const h of this.list) {
      const dc = Math.hypot(h.x - cam.x, h.z - cam.z);
      if (h === this.rider) { draw.push(h); continue; }
      if (h.boat) { if (dc < 200) draw.push(h); continue; }          // sailors are moved by their boat
      if (dc > 230) continue;
      const dx = P.pos.x - h.x, dz = P.pos.z - h.z, dd = Math.hypot(dx, dz), bond = bonds[h.s.name] || 0;
      h.near = dd;
      if (h.state === 'talk') { h.yaw = angLerp(h.yaw, Math.atan2(dx, dz), .2); h.walk = 0; }
      else if (dd < 9 && Math.abs(P.pos.y - h.y) < 6) {
        // react to the dragon
        h.yaw = angLerp(h.yaw, Math.atan2(dx, dz), 1 - Math.exp(-dt * 5));
        h.wave = bond >= 1 || h.look.kid;
        if (!h.wave && P.size > 1 && dd < 5) { h.x -= dx / dd * dt * 1.2; h.z -= dz / dd * dt * 1.2; h.walk += dt * 6; } else h.walk = 0;
      } else {
        h.wave = false;
        if (h.state === 'idle') { h.t -= dt; h.walk = 0; if (h.t <= 0) { const s = h.s, r = Math.random(); let p; if (h.role === 'keeper' && s.shelter) p = [s.shelter.x + (Math.random() - .5) * 10, s.shelter.z + (Math.random() - .5) * 6]; else if (h.role === 'farmer' && s.kind !== 'sky' && s.kind !== 'fort') { const a = Math.random() * TAU, d = s.r + 20 + Math.random() * 50; p = [s.x + Math.cos(a) * d, s.z + Math.sin(a) * d]; } else p = r < .5 ? s.spots[Math.floor(Math.random() * s.spots.length)] : s.doors[Math.floor(Math.random() * s.doors.length)]; h.tx = p[0] + (Math.random() - .5) * 3; h.tz = p[1] + (Math.random() - .5) * 3; h.state = 'walk'; } }
        else if (h.state === 'walk') {
          const tx = h.tx - h.x, tz = h.tz - h.z, d = Math.hypot(tx, tz);
          if (d < .6) { h.state = 'idle'; h.t = 2 + Math.random() * 6; }
          else {
            h.yaw = angLerp(h.yaw, Math.atan2(tx, tz), 1 - Math.exp(-dt * 6)); const sp = h.speed * (h.look.kid ? 1.2 : 1);
            const nx = h.x + Math.sin(h.yaw) * sp * dt, nz = h.z + Math.cos(h.yaw) * sp * dt;
            if (h.s.kind === 'sky' && this.skyFloor(nx + Math.sin(h.yaw) * .6, nz + Math.cos(h.yaw) * .6, h.y ?? h.s.y) < -1e8) { h.state = 'idle'; h.t = 1 + Math.random() * 3; } // the edge: turn back
            else { h.x = nx; h.z = nz; h.walk += dt * sp * 4.5; }
          }
        }
      }
      h.y = this.groundY(h);
      if (dc < 170) draw.push(h);
    }
    draw.sort((a, b) => (a.near || 0) - (b.near || 0));
    if (this.fancy) {
      for (const k in this.pm) this.pm[k].n = 0;
      for (const h of draw) { if (n >= this.max) break; OUT.is(h); this.writeFancy(h); n++; }
      OUT.on = false;
      for (const k in this.pm) { const p = this.pm[k]; p.m.count = p.n; if (p.n) { p.m.instanceMatrix.needsUpdate = true; const a = p.g.attributes; a.iSkin.needsUpdate = a.iMain.needsUpdate = a.iAcc.needsUpdate = true; } }
      return;
    }
    for (const h of draw) { if (n >= this.max) break; OUT.is(h); this.writeInstance(n++, h); }
    OUT.on = false;
    for (const k in this.parts) { const m = this.parts[k]; m.count = n; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  }
  writeInstance(i, h) {
    const { m, l, q, e, v, sc, c } = this, P = this.parts, kid = h.look.kid ? .72 : 1;
    let x = h.x, y = h.y, z = h.z, yaw = h.yaw, sit = false;
    if (h === this.rider) { const R = this.g.P; const sz = R.size; x = R.pos.x - Math.sin(R.yaw) * .1 * sz; z = R.pos.z - Math.cos(R.yaw) * .1 * sz; y = R.pos.y + 1.05 * sz - .55; yaw = R.yaw; sit = true;
      const seat = this.g.dragon && this.g.dragon.seat; if (seat) { seat.updateWorldMatrix(true, false); const p = seat.getWorldPosition(this.seatPos || (this.seatPos = new THREE.Vector3())); x = p.x; y = p.y - .60; z = p.z; } }
    e.set(0, yaw, 0); q.setFromEuler(e); m.compose(v.set(x, y, z), q, sc.set(kid, kid, kid));
    const set = (mesh, mat, col) => { mesh.setMatrixAt(i, mat); mesh.setColorAt(i, c.set(col)); if (OUT.on) OUT.part(mesh.geometry, mat); };
    set(P.body, m, h.look.shirt); set(P.head, m, h.look.skin); set(P.hair, m, h.look.hair);
    const sw = Math.sin(h.walk) * .6;
    for (const [mesh, side, leg] of [[P.legL, -1, true], [P.legR, 1, true], [P.armL, -1, false], [P.armR, 1, false]]) {
      let rx = leg ? sw * side : -sw * side * .8, rz = 0;
      if (leg && sit) { rx = -1.3; rz = side * .5; }
      if (!leg && h.wave && side > 0) { rx = 0; rz = 2.6 + Math.sin(this.g.T * 9) * .35; }
      if (!leg && h.state === 'talk' && side > 0) { rx = -.6 + Math.sin(this.g.T * 4) * .3; }
      e.set(rx, 0, rz); q.setFromEuler(e); l.compose(v.set(side * (leg ? .1 : .27), leg ? .62 : 1.18, 0), q, sc.set(1, 1, 1));
      set(mesh, l.premultiply(m), leg ? h.look.pants : h.look.shirt);
    }
  }
  // everyone in reach: see(person, distance)
  each(pos, r, see) { for (const h of this.list) { if (h === this.rider) continue; const d = Math.hypot(h.x - pos.x, h.z - pos.z); if (d < r && Math.abs(h.y - pos.y) < 4) see(h, d); } }
}

// ---------- jobs ----------
const QUEST_TEXT = {
  hunt: (q) => `Our stores are low. Could you catch ${q.need} ${q.what}? Come back to ${q.from} when you're done.`,
  fetch: (q) => `I lost my ${q.item} out past ${q.from}. There's a sparkle where it fell. Could you bring it back?`,
  ride: (q) => `I need to visit ${q.to}. Could I ride on your back?`,
  beacon: (q) => `The beacon on top of ${q.from} went out. A dragon with fire breath could light it!`,
  water: (q) => `The fields around ${q.from} are so dry. A dragon with water breath could help them grow!`
};
const ITEMS = ['lucky bell', 'silver spoon', 'storybook', 'red scarf', 'toy boat', 'music box', 'kite'];
export function makeQuest(game, h) {
  const s = h.s, r = rng(Math.floor(game.T * 1000) ^ s.x), others = game.world.allSettlements().filter(o => o !== s && o.kind !== 'sky');
  const opts = ['hunt', 'fetch'];
  if (game.S.stage >= 1 && s.kind !== 'sky') opts.push('ride', 'ride');
  if (s.kind === 'fort' && s.beacon && !s.beacon.lit) opts.push('beacon', 'beacon');
  if ((s.kind === 'village' || s.kind === 'city')) opts.push('water');
  const type = r.pick(opts), q = { type, from: s.name, giver: h.id, need: 0, have: 0 };
  if (type === 'hunt') {   // ask for an animal that really lives around this town
    const can = new Set(['fish']);
    for (let k = 0; k < 28; k++) { const a = k / 28 * TAU, d = s.r + 25 + (k % 4) * 30; for (const sp of speciesAt(game.world, s.x + Math.cos(a) * d, s.z + Math.sin(a) * d)) can.add(sp); }
    if (s.kind === 'sky') { can.clear(); can.add('rabbit'); can.add('fish'); }
    q.kind = r.pick([...can]); q.what = SPECIES[q.kind].plural; q.need = q.kind === 'frog' || q.kind === 'crab' ? r.int(3, 5) : r.int(2, 4);
  }
  if (type === 'fetch') {
    q.item = r.pick(ITEMS);
    for (let k = 0; k < 60; k++) { const a = r() * TAU, d = s.r + r.range(60, 200), x = s.x + Math.cos(a) * d, z = s.z + Math.sin(a) * d, g = game.world.heightAt(x, z); if (g > 1 && g < 120) { q.x = x; q.z = z; q.y = g + .5; break; } }
    if (q.x === undefined) { q.x = s.x + s.r + 40; q.z = s.z; q.y = game.world.heightAt(q.x, q.z) + .5; }
  }
  if (type === 'ride') { const to = others.sort((a, b) => Math.hypot(a.x - s.x, a.z - s.z) - Math.hypot(b.x - s.x, b.z - s.z))[r.int(0, Math.min(2, others.length - 1))]; q.to = to.name; q.tx = to.x; q.tz = to.z; q.tr = to.r; }
  if (type === 'water') { const a = r() * TAU, d = s.r + 40; q.x = s.x + Math.cos(a) * d; q.z = s.z + Math.sin(a) * d; q.y = game.world.heightAt(q.x, q.z); }
  if (type === 'beacon') { q.x = s.beacon.x; q.y = s.beacon.y; q.z = s.beacon.z; }
  q.text = QUEST_TEXT[type](q);
  return q;
}
export const BOND_NAMES = ['Strangers', 'Friends', 'Trusted friends', 'Dragon partners', 'Guardian of the town'];
