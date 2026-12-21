// All the screens: dragon designer, HUD, minimap and big map, menus,
// talking to humans, contests and the breath power picker.

import { TAU, clamp } from './core.js';
import { PARTS, COLORS, BELLY, COLOR_NAMES, BIOMES, POWERS, STAGES } from './config.js';
import { partOf, totals, S, P } from './player.js';
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const BN = Object.fromEntries(BIOMES.map(b => [b.id, b.name]));

export class UI {
  constructor(game) {
    this.g = game; this.tab = 'wings'; this.toastT = 0; this.hudT = 0; this.mapImg = null;
    $('tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; this.tab = b.dataset.t; this.renderTabs(); this.renderOpts(); game.sound(700, .06, 'triangle', .04); });
    $('opts').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return; const d = game.save.design; let cat = this.tab;
      if (b.dataset.c !== undefined) { d.color = +b.dataset.c; cat = null; } else if (b.dataset.b !== undefined) { d.belly = +b.dataset.b; cat = null; } else d[this.tab] = b.dataset.o;
      game.designChanged(cat); game.sound(cat ? 440 + Math.random() * 200 : 900, .15, 'sine', .07); this.renderOpts(); this.renderTotals();
    });
    // with a saved world, the big button hatches the new egg at the old nest in the SAME world
    $('hatch').addEventListener('click', () => game.hatch(this.g.save.seed ? 'egg' : 'new'));
    $('hatchNew').addEventListener('click', () => game.hatch('new'));
    $('cContinue').addEventListener('click', () => game.hatch('continue'));
    $('bMenu').addEventListener('click', () => this.openMenu());
    $('mClose').addEventListener('click', () => this.close('ovMenu'));
    $('mMap').addEventListener('click', () => { this.close('ovMenu'); this.openMap(); });
    $('mGrowUp').addEventListener('click', () => { this.close('ovMenu'); if (S.stage < 2) game.player.growUp(); else this.toast('Already grown up', 1.5); });
    $('mRefill').addEventListener('click', () => { S.food = S.water = S.health = 100; this.close('ovMenu'); });
    $('mBuild').addEventListener('click', () => { this.close('ovMenu'); game.buildNestHere(); });
    $('mQuality').addEventListener('click', () => { game.cycleQuality(); this.openMenu(); });
    $('mNewWorld').addEventListener('click', () => { this.close('ovMenu'); game.newWorld(); });
    $('mNewEgg').addEventListener('click', () => { this.close('ovMenu'); game.startCustomizer(); });
    $('bNest').addEventListener('click', () => this.open('ovNest'));
    $('nNo').addEventListener('click', () => this.close('ovNest'));
    $('nYes').addEventListener('click', () => { this.close('ovNest'); game.giveUp(); });
    $('dAgain').addEventListener('click', () => { this.close('ovDead'); game.afterDeath(); });
    $('mini').addEventListener('click', () => this.openMap());
    $('mapClose').addEventListener('click', () => this.close('ovMap'));
    $('bPower').addEventListener('click', () => this.togglePowers());
    $('powers').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; game.save.power = b.dataset.p; this.togglePowers(false); this.toast(POWERS[b.dataset.p].name + ' breath ready', 1.4); });
    $('tOpts').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const f = this.talkFns[+b.dataset.i]; f && f(); });
  }
  open(id) { $(id).style.display = 'grid'; this.g.paused = true; }
  close(id) { $(id).style.display = 'none'; this.g.paused = ['ovMenu', 'ovNest', 'ovDead', 'ovTalk', 'ovMap'].some(k => $(k).style.display === 'grid'); }
  closeAll() { ['ovMenu', 'ovNest', 'ovDead', 'ovTalk', 'ovMap'].forEach(k => $(k).style.display = 'none'); this.g.paused = false; }
  toast(msg, d = 2.6) { const t = $('toast'); t.textContent = msg; t.style.opacity = 1; this.toastT = d; }
  loading(on, title, sub, frac) { $('load').style.display = on ? 'grid' : 'none'; if (title) $('loadT').textContent = title; $('loadS').textContent = sub || ''; $('loadB').style.width = Math.round((frac || 0) * 100) + '%'; }

  // ---------- designer ----------
  showCustomizer(canContinue) { $('hud').style.display = 'none'; $('custom').style.display = 'block'; $('cContinue').hidden = !canContinue; const hasWorld = !!this.g.save.seed; $('hatch').textContent = hasWorld ? 'Hatch in my world!' : 'Hatch in a new world!'; $('hatchNew').hidden = !hasWorld; this.renderTabs(); this.renderOpts(); this.renderTotals(); }
  showHUD() { $('custom').style.display = 'none'; $('hud').style.display = 'block'; }
  chips(s) { const n = ['land', 'air', 'water'], c = ['var(--land)', 'var(--air)', 'var(--wat)']; return s.map((v, i) => v ? `<span class="chip" style="background:${c[i]}">${v > 0 ? '+' : ''}${v} ${n[i]}</span>` : '').join('') || '<span class="chip" style="background:#9a90a8">no stats</span>'; }
  renderTabs() { $('tabs').innerHTML = PARTS.map(p => `<button data-t="${p.k}" class="${p.k === this.tab ? 'on' : ''}">${p.label}</button>`).join(''); }
  renderOpts() {
    const d = this.g.save.design;
    if (this.tab === 'color') { $('opts').innerHTML = `<div class="sws"><h3>Body</h3>${COLORS.map((c, i) => `<button class="sw ${i === d.color ? 'on' : ''}" data-c="${i}" style="background:${c}" title="${COLOR_NAMES[i] || ''}" aria-label="Body color ${COLOR_NAMES[i] || i + 1}"></button>`).join('')}</div><div class="sws"><h3>Belly</h3>${BELLY.map((c, i) => `<button class="sw ${i === d.belly ? 'on' : ''}" data-b="${i}" style="background:${c}" aria-label="Belly color ${i + 1}"></button>`).join('')}</div>`; return; }
    const p = PARTS.find(q => q.k === this.tab);
    $('opts').innerHTML = p.opts.map(o => `<button class="opt ${d[p.k] === o.id ? 'on' : ''}" data-o="${o.id}"><strong>${o.name}</strong><small>${o.note}</small><div class="chips">${this.chips(o.s)}</div></button>`).join('');
  }
  renderTotals() {
    const d = this.g.save.design, t = totals(d);
    [['L', 0], ['A', 1], ['W', 2]].forEach(([k, i]) => { $('t' + k).style.width = Math.min(100, t[i] / 12 * 100) + '%'; $('n' + k).textContent = t[i]; });
    const [L, Ai, W] = t, mx = Math.max(L, Ai, W), wing = d.wings !== 'none';
    const type = mx - Math.min(L, Ai, W) <= 3 ? 'All-rounder' : mx === Ai ? 'Sky flyer' : mx === W ? 'Swimmer' : 'Runner';
    const fly = !wing ? 'No wings, so it stays on land and in water' : Ai >= 7 ? 'Flies very fast when grown' : Ai >= 4 ? 'Flies when grown' : 'Short, low flights when grown';
    const c = partOf(d, 'cover'), nm = a => a.map(b => BN[b].toLowerCase()).join(', ');
    $('life').innerHTML = `<b>${type}.</b> ${fly}. Comfy in ${nm(c.comfy)}. Gets hungry fast in ${nm(c.harsh)}.`;
  }

  // ---------- menus ----------
  openMenu() {
    const g = this.g, s = g.save;
    $('worldNo').textContent = `World #${s.seed}. Every new world is different.`;
    $('mQuality').textContent = 'Graphics: ' + (s.quality || 'auto') + (s.quality === 'auto' || !s.quality ? ` (${g.qName})` : '');
    const stored = (s.stored || []).length, bonds = Object.entries(s.bonds || {}).filter(([, v]) => v > 0).length;
    $('nestInfo').textContent = `Treasures at your nest: ${stored}. Towns that know you: ${bonds}. Breath powers: ${(s.powers || ['puff']).map(p => POWERS[p].name).join(', ')}. Nest spots won: ${(s.territories || []).length}.`;
    this.open('ovMenu');
  }
  togglePowers(force) {
    const el = $('powers'), on = force ?? el.style.display !== 'flex';
    if (on) { const s = this.g.save; el.innerHTML = (s.powers || ['puff']).map(p => `<button data-p="${p}" class="${p === s.power ? 'on' : ''}">${POWERS[p].name}</button>`).join('') + (s.powers.length < 2 ? '<div class="pill" style="font-size:13px;padding:6px 10px">Find special places to earn more breath powers</div>' : ''); }
    el.style.display = on ? 'flex' : 'none';
  }
  cyclePower() { const s = this.g.save, l = s.powers || ['puff'], i = l.indexOf(s.power); s.power = l[(i + 1) % l.length]; this.toast(POWERS[s.power].name + ' breath ready', 1.4); }
  talk(title, bond, text, options) {
    $('tName').textContent = title; $('tBond').textContent = bond || ''; $('tText').textContent = text;
    this.talkFns = options.map(o => o.fn);
    $('tOpts').innerHTML = options.map((o, i) => `<button class="${i === 0 ? 'big' : 'soft'}" data-i="${i}">${esc(o.label)}</button>`).join('');
    this.open('ovTalk');
  }

  // ---------- maps ----------
  buildMapImage() {
    const w = this.g.world, R = 384, cv = document.createElement('canvas'); cv.width = cv.height = R;
    const x = cv.getContext('2d'), img = x.createImageData(R, R), V = w.V;
    for (let j = 0; j < R; j++) for (let i = 0; i < R; i++) {
      const ix = Math.round(i / (R - 1) * w.N), iz = Math.round(j / (R - 1) * w.N), k = iz * V + ix, o = (j * R + i) * 4;
      let r = w.C[k * 3], gg = w.C[k * 3 + 1], b = w.C[k * 3 + 2]; const h = w.H[k], wl = w.W[k] > 0 ? w.W[k] : 0;
      if (h < wl) { const dd = clamp((wl - h) / 25, 0, 1); r = 70 - dd * 30; gg = 175 - dd * 50; b = 225 - dd * 30; }
      else { const sh = clamp((w.H[Math.min(k + 1, V * V - 1)] - h) * .05, -.3, .3); r *= 1 + sh; gg *= 1 + sh; b *= 1 + sh; }
      img.data[o] = r; img.data[o + 1] = gg; img.data[o + 2] = b; img.data[o + 3] = 255;
    }
    x.putImageData(img, 0, 0);
    // roads
    x.strokeStyle = '#8a6a44'; x.lineWidth = 1;
    for (const rd of w.sites.roads) { x.beginPath(); rd.pts.forEach(([px, pz], i) => { const u = (px + w.half) / w.size * R, v = (pz + w.half) / w.size * R; i ? x.lineTo(u, v) : x.moveTo(u, v); }); x.stroke(); }
    this.mapImg = cv;
  }
  marks() {
    const g = this.g, w = g.world, S_ = w.sites, s = g.save, out = [];
    S_.cities.forEach(c => out.push([c.x, c.z, '#e74c3c', 5, c.name])); S_.forts.forEach(c => out.push([c.x, c.z, '#8e44ad', 4, c.name])); S_.villages.forEach(c => out.push([c.x, c.z, '#ff9a3c', 3, c.name])); S_.sky.forEach(c => out.push([c.x, c.z, '#ffffff', 4, c.name]));
    S_.territories.forEach(t => out.push([t.x, t.z, (s.territories || []).includes(t.id) ? '#2ecc71' : '#222222', 3]));
    for (const k in S_.shrines) { const sh = S_.shrines[k]; out.push([sh.x, sh.z, (s.powers || []).includes(k) ? '#2ecc71' : '#ffd23f', 4, 'star']); }
    return out;
  }
  drawMap(cv, cx, cz, span, rotate) {
    const g = this.g, w = g.world, x = cv.getContext('2d'), W = cv.width, R = this.mapImg.width;
    const sc = W / span, toPx = (px, pz) => [(px - cx) * sc + W / 2, (pz - cz) * sc + W / 2];
    x.save(); x.clearRect(0, 0, W, W); x.fillStyle = '#3db5e6'; x.fillRect(0, 0, W, W);
    const s0 = (cx - span / 2 + w.half) / w.size * R, t0 = (cz - span / 2 + w.half) / w.size * R, sp = span / w.size * R;
    x.imageSmoothingEnabled = true; x.drawImage(this.mapImg, s0, t0, sp, sp, 0, 0, W, W);
    for (const [px, pz, col, r, kind] of this.marks()) {
      const [u, v] = toPx(px, pz); if (u < -5 || v < -5 || u > W + 5 || v > W + 5) continue;
      x.fillStyle = col; x.strokeStyle = '#000a'; x.lineWidth = 1;
      if (kind === 'star') { x.beginPath(); for (let k = 0; k < 10; k++) { const a = k / 10 * TAU - Math.PI / 2, rr = k % 2 ? r * .5 : r * 1.4; x.lineTo(u + Math.cos(a) * rr, v + Math.sin(a) * rr); } x.closePath(); x.fill(); x.stroke(); }
      else { x.beginPath(); x.arc(u, v, r * (W > 300 ? 1.4 : 1), 0, TAU); x.fill(); x.stroke(); }
    }
    const s = g.save, n = s.nest;
    const ring = (px, pz, col) => { const [u, v] = toPx(px, pz); x.strokeStyle = col; x.lineWidth = 3; x.beginPath(); x.arc(u, v, 6, 0, TAU); x.stroke(); };
    ring(n.x, n.z, '#ffd23f');
    const q = s.quest; if (q) { const tx = q.type === 'ride' ? q.tx : q.got || (q.type === 'hunt' && q.have >= q.need) ? g.questHome().x : q.x, tz = q.type === 'ride' ? q.tz : q.got || (q.type === 'hunt' && q.have >= q.need) ? g.questHome().z : q.z; if (tx !== undefined) ring(tx, tz, '#ff7b39'); }
    if (s.bag) ring(s.bag.x, s.bag.z, '#ff4d8a');
    if (W < 300 && g.goal) { const t = g.goal(); if (t) { // the goal: a ring if on the mini-map, else a pointer at its edge
      let [u, v] = toPx(t.x, t.z); const du = u - W / 2, dv = v - W / 2, m = W / 2 - 9;
      if (Math.abs(du) > m || Math.abs(dv) > m) {
        const k = m / Math.max(Math.abs(du), Math.abs(dv)); u = W / 2 + du * k; v = W / 2 + dv * k;
        x.save(); x.translate(u, v); x.rotate(Math.atan2(dv, du)); x.fillStyle = '#ff7b39'; x.strokeStyle = '#000'; x.lineWidth = 2;
        x.beginPath(); x.moveTo(8, 0); x.lineTo(-6, -7); x.lineTo(-3, 0); x.lineTo(-6, 7); x.closePath(); x.fill(); x.stroke(); x.restore();
      } else ring(t.x, t.z, '#ff7b39');
    } }
    // player arrow
    const [u, v] = toPx(P.pos.x, P.pos.z); x.translate(u, v); x.rotate(-P.yaw + Math.PI);
    x.fillStyle = '#ffd23f'; x.strokeStyle = '#2b2140'; x.lineWidth = 2; x.beginPath(); x.moveTo(0, -8); x.lineTo(6, 7); x.lineTo(0, 3); x.lineTo(-6, 7); x.closePath(); x.fill(); x.stroke();
    x.restore();
  }
  openMap() { $('mapTitle').textContent = 'Map of world #' + this.g.save.seed; this.drawMap($('bigMap'), 0, 0, this.g.world.size, false); this.open('ovMap'); }

  // ---------- HUD ----------
  update(dt) {
    const g = this.g;
    this.toastT -= dt; if (this.toastT <= 0) $('toast').style.opacity = 0;
    const c = g.contest;
    $('contest').style.display = c ? 'block' : 'none'; $('roarBtn').style.display = c && c.kind === 'roar' && !c.done ? 'block' : 'none';
    if (c) { $('cName').textContent = c.info.name + ' vs ' + c.rival.name; $('cTime').textContent = Math.max(0, Math.ceil(c.limit - c.t)) + 's'; const unit = c.kind === 'race' ? ' rings' : c.kind === 'highest' ? ' high' : c.kind === 'roar' ? ' roars' : ' caught'; $('cScore').textContent = `You ${c.me}${unit}  ·  ${c.rival.name} ${c.them}${unit}`; }
    this.hudT -= dt; if (this.hudT > 0) return; this.hudT = .1;
    const A = g.player.A;
    $('mFood').style.width = S.food + '%'; $('mHealth').style.width = Math.max(0, S.health) + '%';
    $('mGrow').style.width = (S.stage >= 2 ? 100 : Math.min(100, S.growth)) + '%'; $('stage').textContent = STAGES[S.stage].name;
    const under = S.oxy < A.oxy - .01; $('oxyRow').style.display = under ? '' : 'none'; $('mOxy').style.width = S.oxy / A.oxy * 100 + '%';
    if (under) { // default blue, slowly turning red over the last quarter of air; a gentle white pulse while underwater
      const f = S.oxy / A.oxy, r = f < .25 ? 1 - f / .25 : 0, base = [127 + (235 - 127) * r, 224 + (64 - 224) * r, 255 + (64 - 255) * r];
      const pl = S.under ? (.5 - .5 * Math.cos(performance.now() / 1000 * Math.PI * 1.6)) * .38 : 0;
      $('mOxy').style.background = `rgb(${base.map(c => Math.round(c + (255 - c) * pl)).join(',')})`;
    }
    $('carry').textContent = P.carry.length ? 'Carrying: ' + P.carry.map(i => i.name).join(', ') : '';
    const b = P.mode === 'swim' ? (g.world.biomeAt(P.pos.x, P.pos.z) === 'lake' ? 'lake' : 'ocean') : g.curBiome, cf = g.player.comfort(b);
    const town = g.world.settlementAt(P.pos.x, P.pos.z, 10);
    $('biome').textContent = town ? town.name : BN[b];
    const ce = $('comfort'); ce.className = cf; ce.textContent = cf === 'comfy' ? 'Comfy here' : cf === 'harsh' ? (['tundra', 'glacier', 'taiga', 'alpine'].includes(b) ? 'Too cold: hungry fast' : b === 'ocean' || b === 'lake' || b === 'swamp' ? 'Soggy: hungry fast' : 'Too hot: hungry fast') : '';
    $('alt').textContent = P.mode === 'air' && A.canFly ? `Height ${Math.round(P.pos.y)}` : '';
    $('quest').textContent = g.questLine();
    const gt = P.mode === 'climb' ? null : g.findTarget(), gb = $('bGrab');
    gb.textContent = gt ? gt.label : 'Grab'; gb.classList.toggle('ready', !!gt);
    { const jl = P.mode === 'swim' ? 'Swim' : P.mode === 'air' && A.canFly ? 'Fly' : 'Jump', js = $('bJump').firstElementChild; if (js.textContent !== jl) js.textContent = jl; }
    $('bPower').style.display = (g.save.powers || []).length > 1 ? '' : 'none';
    $('bBreath').textContent = (g.save.power || 'puff') === 'puff' ? 'Breath' : POWERS[g.save.power].name;
    if (this.mapImg) this.drawMap($('mini'), P.pos.x, P.pos.z, 520, false);
  }
}
