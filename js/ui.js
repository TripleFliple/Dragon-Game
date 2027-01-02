// All the screens: dragon designer, HUD, minimap and big map, menus,
// talking to humans, contests and the breath power picker.

import { TAU, clamp } from './core.js';
import { PARTS, COLORS, BELLY, COLOR_NAMES, BIOMES, POWERS, STAGES, hexToHsl, hslToHex } from './config.js';
import { partOf, totals, S, P } from './player.js';
import { itemPic, petPic, BAG, EMPTY_ITEM, EMPTY_PET } from './icons.js';
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const BN = Object.fromEntries(BIOMES.map(b => [b.id, b.name]));

export class UI {
  constructor(game) {
    this.g = game; this.tab = 'wings'; this.toastT = 0; this.hudT = 0; this.mapImg = null;
    $('tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; this.tab = b.dataset.t; this.renderTabs(); this.renderOpts(); game.sound(700, .06, 'triangle', .04); });
    $('opts').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return; const d = game.save.design; let cat = this.tab;
      if (b.dataset.wt) { this.wheelFor = b.dataset.wt; this.renderOpts(); return; }
      if (b.dataset.c !== undefined) { d.color = +b.dataset.c; delete d.custom; cat = null; } else if (b.dataset.b !== undefined) { d.belly = +b.dataset.b; delete d.bellyCustom; cat = null; } else d[this.tab] = b.dataset.o;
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
    $('mBurrow').addEventListener('click', () => { this.close('ovMenu'); game.digBurrow(); });
    $('mQuality').addEventListener('click', () => { game.cycleQuality(); this.openMenu(); });
    document.body.classList.toggle('swapped', !!game.save.swap);
    $('mSwap').addEventListener('click', () => { game.save.swap = !game.save.swap; document.body.classList.toggle('swapped', game.save.swap); game.saveNow && game.saveNow(); this.openMenu(); });
    $('mNewWorld').addEventListener('click', () => { this.close('ovMenu'); game.newWorld(); });
    $('mNewEgg').addEventListener('click', () => { this.close('ovMenu'); game.startCustomizer(); });
    $('bNest').addEventListener('click', () => { this.close('ovMenu'); this.open('ovNest'); });
    $('nNo').addEventListener('click', () => this.close('ovNest'));
    $('nYes').addEventListener('click', () => { this.close('ovNest'); game.giveUp(); });
    $('dAgain').addEventListener('click', () => { this.close('ovDead'); game.afterDeath(); });
    $('mini').addEventListener('click', () => this.openMap());
    // tap a picture on the panel: a small popup asks first, then the item is put down or the pet goes home
    // the button on the panel folds the pictures of things and pets away, and opens them again (folded at first, then remembered)
    $('bBag').addEventListener('click', () => { game.save.mineOpen = !game.save.mineOpen; this.foldMine(); game.saveNow(); });
    $('bBag').innerHTML = BAG + '<small>Bag</small>'; $('bBag').setAttribute('aria-label', 'Your things and pets: show or hide');
    this.foldMine();
    $('items').addEventListener('click', e => { const b = e.target.closest('[data-i]'); const i = b && P.carry[+b.dataset.i]; if (i && game.canPutDown()) this.askLet(itemPic(i), `Put down the ${i.name.toLowerCase()}?`, 'Put down', () => { if (P.carry.includes(i)) game.putDown(i); }); });
    $('pals').addEventListener('click', e => { const b = e.target.closest('[data-p]'), p = b && game.pets.list.find(q => q.id === b.dataset.p); if (p && p.mine) this.askLet(petPic(p), `Let ${p.name} go home?`, 'Go home', () => { if (p.mine) game.pets.release(p); }); });
    // the little "let go?" popup: keeping is always the safe answer, also when tapping outside it
    $('letNo').addEventListener('click', () => this.close('ovLet'));
    $('letYes').addEventListener('click', () => { this.close('ovLet'); const f = this.letFn; this.letFn = null; f && f(); });
    $('ovLet').addEventListener('click', e => { if (e.target === $('ovLet')) this.close('ovLet'); });
    $('mapClose').addEventListener('click', () => this.close('ovMap'));
    this.wireMap();
    $('bPower').addEventListener('click', () => this.togglePowers());
    $('powers').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; game.save.power = b.dataset.p; this.togglePowers(false); });
    $('tOpts').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const f = this.talkFns[+b.dataset.i]; f && f(); });
  }
  open(id) { $(id).style.display = 'grid'; this.g.paused = true; }
  // the colour wheel: any colour for the body or the belly (angle = colour, distance from the middle = how strong, slider = light or dark)
  wheelHtml(d) {
    const f = this.wheelFor || 'body', cur = f === 'body' ? d.custom : d.bellyCustom, l = cur ? Math.round(hexToHsl(cur)[2] * 100) : 50;
    return `<div class="wheelbox"><h3 style="margin:0;font-size:15px">Colour wheel</h3><div class="wt"><button data-wt="body" class="${f === 'body' ? 'on' : ''}">Body</button><button data-wt="belly" class="${f === 'belly' ? 'on' : ''}">Belly</button></div>
      <canvas id="wheel" width="190" height="190" aria-label="Colour wheel"></canvas><input id="wheelV" type="range" min="15" max="85" value="${l}" aria-label="Light or dark"></div>`;
  }
  wireWheel() {
    const D = () => this.g.save.design;   // the design object is replaced on every change: always use the current one
    const cv = $('wheel'), sl = $('wheelV'); if (!cv) return; const c = cv.getContext('2d'), R = 95, f = this.wheelFor || 'body', game = this.g;
    const draw = () => {
      const L = +sl.value / 100, img = c.createImageData(190, 190);
      for (let y = 0; y < 190; y++) for (let x = 0; x < 190; x++) { const dx = x - R, dy = y - R, r = Math.hypot(dx, dy) / R; if (r > 1) continue; const hex = hslToHex((Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360, r, L), n = parseInt(hex.slice(1), 16), i = (y * 190 + x) * 4; img.data[i] = n >> 16 & 255; img.data[i + 1] = n >> 8 & 255; img.data[i + 2] = n & 255; img.data[i + 3] = 255; }
      c.putImageData(img, 0, 0);
      const cur = f === 'body' ? D().custom : D().bellyCustom;
      if (cur) { const [h, s] = hexToHsl(cur), a = h * Math.PI / 180; c.strokeStyle = '#fff'; c.lineWidth = 3; c.beginPath(); c.arc(R + Math.cos(a) * s * R, R + Math.sin(a) * s * R, 8, 0, Math.PI * 2); c.stroke(); c.strokeStyle = '#0006'; c.lineWidth = 1; c.stroke(); }
    };
    let last = 0;
    const pick = e => { const b = cv.getBoundingClientRect(), x = (e.clientX - b.left) * 190 / b.width - R, y = (e.clientY - b.top) * 190 / b.height - R, r = Math.min(1, Math.hypot(x, y) / R);
      const hex = hslToHex((Math.atan2(y, x) * 180 / Math.PI + 360) % 360, r, +sl.value / 100); if (f === 'body') D().custom = hex; else D().bellyCustom = hex;
      draw(); const now = performance.now(); if (now - last > 120) { last = now; game.designChanged(null); } };
    cv.addEventListener('pointerdown', e => { e.preventDefault(); cv.setPointerCapture(e.pointerId); pick(e); cv.onpointermove = pick; });
    cv.addEventListener('pointerup', () => { cv.onpointermove = null; game.designChanged(null); this.renderTotals(); document.querySelectorAll(f === 'body' ? '.sw.on[data-c]' : '.sw.on[data-b]').forEach(b => b.classList.remove('on')); });
    sl.addEventListener('input', () => { const cur = f === 'body' ? D().custom : D().bellyCustom; draw(); if (cur) { const [h, s] = hexToHsl(cur), hex = hslToHex(h, s, +sl.value / 100); if (f === 'body') D().custom = hex; else D().bellyCustom = hex; game.designChanged(null); } });
    draw();
  }
  close(id) { $(id).style.display = 'none'; this.g.paused = ['ovMenu', 'ovNest', 'ovDead', 'ovTalk', 'ovMap', 'ovLet'].some(k => $(k).style.display === 'grid'); }
  closeAll() { ['ovMenu', 'ovNest', 'ovDead', 'ovTalk', 'ovMap', 'ovLet'].forEach(k => $(k).style.display = 'none'); this.g.paused = false; }
  toast(msg, d = 2.6) { const t = $('toast'); t.textContent = msg; t.style.opacity = 1; this.toastT = d; }
  place(name, kind) { const e = $('place'); e.innerHTML = `<i>${{ city: '🏰', fort: '🛡️', village: '🏡', sky: '☁️', sea: '🐚' }[kind] || '🏡'}</i>${esc(name)}`; e.classList.remove('show'); void e.offsetWidth; e.classList.add('show'); this.g.sound(587, .18, 'sine', .045); setTimeout(() => this.g.sound(784, .25, 'sine', .045), 130); }
  loading(on, title, sub, frac) { $('load').style.display = on ? 'grid' : 'none'; if (title) $('loadT').textContent = title; $('loadS').textContent = sub || ''; $('loadB').style.width = Math.round((frac || 0) * 100) + '%'; }

  // ---------- designer ----------
  showCustomizer(canContinue) { $('hud').style.display = 'none'; $('custom').style.display = 'block'; $('cContinue').hidden = !canContinue; const hasWorld = !!this.g.save.seed; $('hatch').textContent = hasWorld ? 'Hatch in my world!' : 'Hatch in a new world!'; $('hatchNew').hidden = !hasWorld; this.renderTabs(); this.renderOpts(); this.renderTotals(); }
  showHUD() { $('custom').style.display = 'none'; $('hud').style.display = 'block'; }
  chips(s) { const n = ['land', 'air', 'water'], c = ['var(--land)', 'var(--air)', 'var(--wat)']; return s.map((v, i) => v ? `<span class="chip" style="background:${c[i]}">${v > 0 ? '+' : ''}${v} ${n[i]}</span>` : '').join('') || '<span class="chip" style="background:#9a90a8">no stats</span>'; }
  renderTabs() { $('tabs').innerHTML = PARTS.map(p => `<button data-t="${p.k}" class="${p.k === this.tab ? 'on' : ''}">${p.label}</button>`).join(''); }
  renderOpts() {
    const d = this.g.save.design;
    if (this.tab === 'color') { $('opts').innerHTML = `<div class="sws"><h3>Body</h3>${COLORS.map((c, i) => `<button class="sw ${i === d.color && !d.custom ? 'on' : ''}" data-c="${i}" style="background:${c}" title="${COLOR_NAMES[i] || ''}" aria-label="Body color ${COLOR_NAMES[i] || i + 1}"></button>`).join('')}</div><div class="sws"><h3>Belly</h3>${BELLY.map((c, i) => `<button class="sw ${i === d.belly && !d.bellyCustom ? 'on' : ''}" data-b="${i}" style="background:${c}" aria-label="Belly color ${i + 1}"></button>`).join('')}</div>` + this.wheelHtml(d); this.wireWheel(); return; }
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
    $('mSwap').textContent = s.swap ? 'Stick on the right (tap to swap)' : 'Stick on the left (tap to swap)';
    $('mQuality').textContent = 'Graphics: ' + (s.quality || 'auto') + (s.quality === 'auto' || !s.quality ? ` (${g.qName})` : '');
    const stored = (s.stored || []).length, bonds = Object.entries(s.bonds || {}).filter(([, v]) => v > 0).length;
    $('nestInfo').textContent = `Treasures at your nest: ${stored}, in your burrow chest: ${(s.chest || []).length}. Towns that know you: ${bonds}. Breath powers: ${(s.powers || ['puff']).map(p => POWERS[p].name).join(', ')}. Nest spots won: ${(s.territories || []).length}.`;
    this.open('ovMenu');
  }
  togglePowers(force) {
    const el = $('powers'), on = force ?? el.style.display !== 'flex';
    if (on) { const s = this.g.save; el.innerHTML = (s.powers || ['puff']).map(p => `<button data-p="${p}" class="${p === s.power ? 'on' : ''}">${POWERS[p].name}</button>`).join('') + (s.powers.length < 2 ? '<div class="pill" style="font-size:13px;padding:6px 10px">Find special places to earn more breath powers</div>' : ''); }
    el.style.display = on ? 'flex' : 'none';
  }
  cyclePower() { const s = this.g.save, l = s.powers || ['puff'], i = l.indexOf(s.power); s.power = l[(i + 1) % l.length]; }
  talk(title, bond, text, options) {
    $('tName').textContent = title; $('tBond').textContent = bond || ''; $('tText').textContent = text;
    this.talkFns = options.map(o => o.fn);
    $('tOpts').innerHTML = options.map((o, i) => `<button class="${i === 0 ? 'big' : 'soft'}" data-i="${i}">${esc(o.label)}</button>`).join('');
    this.open('ovTalk');
  }

  // ---------- maps ----------
  buildMapImage() {
    const w = this.g.world, R = Math.ceil(w.edge / 2), cv = document.createElement('canvas'); cv.width = cv.height = R;
    const x = cv.getContext('2d'), img = x.createImageData(R, R), V = w.V;
    for (let j = 0; j < R; j++) for (let i = 0; i < R; i++) {
      const px = (i / (R - 1) * 2 - 1) * w.edge, pz = (j / (R - 1) * 2 - 1) * w.edge, ix = clamp(Math.round((px + w.half) / w.cell), 0, w.N), iz = clamp(Math.round((pz + w.half) / w.cell), 0, w.N), inside = Math.abs(px) <= w.half && Math.abs(pz) <= w.half, k = iz * V + ix, o = (j * R + i) * 4;
      let r = w.C[k * 3], gg = w.C[k * 3 + 1], b = w.C[k * 3 + 2]; const h = inside ? w.H[k] : w.outerHeight(px, pz), wl = inside && w.W[k] > 0 ? w.W[k] : 0;
      if (h < wl) { const dd = clamp((wl - h) / 25, 0, 1); r = 70 - dd * 30; gg = 175 - dd * 50; b = 225 - dd * 30; }
      else { const sh = clamp((w.H[Math.min(k + 1, V * V - 1)] - h) * .05, -.3, .3); r *= 1 + sh; gg *= 1 + sh; b *= 1 + sh; }
      img.data[o] = r; img.data[o + 1] = gg; img.data[o + 2] = b; img.data[o + 3] = 255;
    }
    x.putImageData(img, 0, 0);
    // roads
    x.strokeStyle = '#8a6a44'; x.lineWidth = 2;
    for (const rd of w.sites.roads) { x.beginPath(); rd.pts.forEach(([px, pz], i) => { const u = (px / w.edge + 1) / 2 * R, v = (pz / w.edge + 1) / 2 * R; i ? x.lineTo(u, v) : x.moveTo(u, v); }); x.stroke(); }
    this.mapImg = cv;
  }
  marks() {
    const g = this.g, w = g.world, S_ = w.sites, s = g.save, out = [];
    S_.cities.forEach(c => out.push([c.x, c.z, '#e74c3c', 5, c.name])); S_.forts.forEach(c => out.push([c.x, c.z, '#8e44ad', 4, c.name])); S_.villages.forEach(c => out.push([c.x, c.z, '#ff9a3c', 3, c.name])); S_.sky.forEach(c => out.push([c.x, c.z, '#ffffff', 4, c.name]));
    S_.territories.forEach(t => out.push([t.x, t.z, (s.territories || []).includes(t.id) ? '#2ecc71' : '#222222', 3]));
    for (const k in S_.shrines) { const sh = S_.shrines[k]; out.push([sh.x, sh.z, (s.powers || []).includes(k) ? '#2ecc71' : '#ffd23f', 4, 'star']); }
    if (g.boats) for (const b of g.boats.list) if (b.type === 'big') out.push([b.x, b.z, '#a5673a', 4, b.name]);
    if (S_.seaCity && (s.visited || []).includes('city')) out.push([S_.seaCity.x, S_.seaCity.z, '#35e0d0', 5, 'star']);
    return out;
  }
  drawMap(cv, cx, cz, span, rotate) {
    const g = this.g, w = g.world, x = cv.getContext('2d'), sharp = cv === $('bigMap') ? cv.width / 512 : 1, W = cv.width / sharp, R = this.mapImg.width;   // the big map is drawn in a 512 grid, at the screen's full sharpness
    const sc = W / span, toPx = (px, pz) => [(px - cx) * sc + W / 2, (pz - cz) * sc + W / 2];
    x.save(); x.scale(sharp, sharp); x.clearRect(0, 0, W, W); x.fillStyle = '#287dc3'; x.fillRect(0, 0, W, W);
    const E = w.edge, s0 = (cx - span / 2 + E) / (2 * E) * R, t0 = (cz - span / 2 + E) / (2 * E) * R, sp = span / (2 * E) * R;
    x.imageSmoothingEnabled = true; x.drawImage(this.mapImg, s0, t0, sp, sp, 0, 0, W, W);
    for (const [px, pz, col, r, kind] of this.marks()) {
      const [u, v] = toPx(px, pz); if (u < -5 || v < -5 || u > W + 5 || v > W + 5) continue;
      x.fillStyle = col; x.strokeStyle = '#000a'; x.lineWidth = 1;
      if (kind === 'star') { x.beginPath(); for (let k = 0; k < 10; k++) { const a = k / 10 * TAU - Math.PI / 2, rr = k % 2 ? r * .5 : r * 1.4; x.lineTo(u + Math.cos(a) * rr, v + Math.sin(a) * rr); } x.closePath(); x.fill(); x.stroke(); }
      else { x.beginPath(); x.arc(u, v, r * (W > 300 ? 1.4 : 1), 0, TAU); x.fill(); x.stroke(); }
    }
    const s = g.save, n = s.nest;
    const ring = (px, pz, col) => { const [u, v] = toPx(px, pz); x.strokeStyle = col; x.lineWidth = 3; x.beginPath(); x.arc(u, v, 6, 0, TAU); x.stroke(); };
    ring(n.x, n.z, '#ffd23f'); if (s.burrow) ring(s.burrow.x, s.burrow.z, '#a8743f');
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
  openMap() {
    $('mapTitle').textContent = 'Map of world #' + this.g.save.seed; this.mv = { x: 0, z: 0, zoom: 1 }; this.open('ovMap');
    const cv = $('bigMap'), px = Math.max(512, Math.min(1120, Math.round(cv.clientWidth * (window.devicePixelRatio || 1)))); if (cv.width !== px) cv.width = cv.height = px;
    this.mapFinger = {}; this.moveMap();
  }
  // the big map's view: zoom 1 = the whole world, up to 11 times closer; never shows past the world's edge
  moveMap() {
    const m = this.mv, size = this.g.world.edge * 2; m.zoom = clamp(m.zoom, 1, 11); const lim = size / 2 - size / m.zoom / 2; m.x = clamp(m.x, -lim, lim); m.z = clamp(m.z, -lim, lim);
    $('mapIn').disabled = m.zoom >= 10.99; $('mapOut').disabled = m.zoom <= 1.01;
    if (!this.mapDue) { this.mapDue = true; requestAnimationFrame(() => { this.mapDue = false; if ($('ovMap').style.display === 'grid') this.drawMap($('bigMap'), m.x, m.z, size / m.zoom, false); }); }
  }
  // zoom by k while the world point under (u, v) stays put (u, v = -.5 to .5 across the map)
  zoomMap(k, u = 0, v = 0) { const m = this.mv, size = this.g.world.edge * 2, a = size / m.zoom, z = clamp(m.zoom * k, 1, 11), b = size / z; m.x += u * (a - b); m.z += v * (a - b); m.zoom = z; this.moveMap(); }
  wireMap() {
    const cv = $('bigMap'), ov = $('ovMap'), at = e => { const b = cv.getBoundingClientRect(); return { u: (e.clientX - b.left) / b.width - .5, v: (e.clientY - b.top) / b.height - .5 }; };
    this.mapFinger = {};
    // one finger drags, two fingers pinch; the mouse wheel zooms too
    cv.addEventListener('pointerdown', e => { e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch (_) { /* already lifted */ } this.mapFinger[e.pointerId] = at(e); });
    cv.addEventListener('pointermove', e => {
      const F = this.mapFinger, old = F[e.pointerId]; if (!old) return; const p = at(e), m = this.mv, span = this.g.world.edge * 2 / m.zoom, id = Object.keys(F).find(k => k !== String(e.pointerId));
      if (id === undefined) { m.x -= (p.u - old.u) * span; m.z -= (p.v - old.v) * span; this.moveMap(); }
      else { const q = F[id], d0 = Math.hypot(old.u - q.u, old.v - q.v), d1 = Math.hypot(p.u - q.u, p.v - q.v), cu = (old.u + q.u) / 2, cv2 = (old.v + q.v) / 2;
        m.x -= (p.u - old.u) / 2 * span; m.z -= (p.v - old.v) / 2 * span; this.zoomMap(d1 / Math.max(.02, d0), cu + (p.u - old.u) / 2, cv2 + (p.v - old.v) / 2); }
      F[e.pointerId] = p;
    });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) cv.addEventListener(n, e => { delete this.mapFinger[e.pointerId]; });
    cv.addEventListener('wheel', e => { e.preventDefault(); const p = at(e); this.zoomMap(Math.exp(-clamp(e.deltaY, -120, 120) * .0025), p.u, p.v); }, { passive: false });
    // from the whole map, + goes to where the dragon is
    $('mapIn').addEventListener('click', () => { const m = this.mv; if (m.zoom < 1.01) { m.x = P.pos.x; m.z = P.pos.z; m.zoom = 1.8; this.moveMap(); } else this.zoomMap(1.8); });
    $('mapOut').addEventListener('click', () => this.zoomMap(1 / 1.8));
    // a tap outside the window closes it (it must start and end outside, so dragging the map off its edge doesn't)
    let outside = false; ov.addEventListener('pointerdown', e => { outside = e.target === ov; });
    ov.addEventListener('click', e => { if (outside && e.target === ov) this.close('ovMap'); outside = false; });
  }

  foldMine() { const shut = !this.g.save.mineOpen; $('mine').hidden = shut; $('bBag').setAttribute('aria-expanded', !shut); }
  askLet(pic, q, yes, fn) { this.letFn = fn; $('letPic').innerHTML = pic; $('letQ').textContent = q; $('letYes').textContent = yes; $('letNo').textContent = 'Keep'; this.open('ovLet'); }
  // the pictures on the mini-map panel; redrawn only when something changes, so a tap never lands on a picture being swapped
  renderMine() {
    const g = this.g, pets = g.pets ? (g.save.pets || []).map(id => g.pets.list.find(p => p.id === id)).filter(Boolean) : [], old = this.mineKeys || [[], []];
    const ik = P.carry.map(i => i.name + (i.quest ? '!' : '')), pk = pets.map(p => p.id);
    const fill = (el, tiles, empty) => { while (tiles.length < 3) tiles.push(`<div class="slot empty">${empty}</div>`); $(el).innerHTML = tiles.join(''); };
    if (!this.mineKeys || ik.join('|') !== old[0].join('|')) fill('items', P.carry.map((i, k) => `<button class="slot${i.quest ? ' job' : ''}${k >= old[0].length ? ' pop' : ''}" data-i="${k}" title="${esc(i.name)}" aria-label="Put down ${esc(i.name)}">${itemPic(i)}</button>`), EMPTY_ITEM);
    if (!this.mineKeys || pk.join('|') !== old[1].join('|')) fill('pals', pets.map(p => `<button class="slot${old[1].includes(p.id) ? '' : ' pop'}" data-p="${esc(p.id)}" title="${esc(p.name)}" aria-label="Let ${esc(p.name)} the ${p.kind} go home">${petPic(p)}</button>`), EMPTY_PET);
    this.mineKeys = [ik, pk];
  }

  // ---------- HUD ----------
  update(dt) {
    const g = this.g;
    this.toastT -= dt; if (this.toastT <= 0) $('toast').style.opacity = 0;
    const c = g.contest;
    $('contest').style.display = c ? 'block' : 'none'; $('roarBtn').style.display = c && c.kind === 'roar' && !c.done ? 'block' : 'none';
    if (c) { $('cName').textContent = c.info.name + ' vs ' + c.rival.name; $('cTime').textContent = Math.max(0, Math.ceil(c.limit - c.t)) + 's'; const unit = c.kind === 'race' ? ' rings' : c.kind === 'highest' ? ' high' : c.kind === 'roar' ? ' roars' : ' caught'; $('cScore').textContent = `You ${c.me}${unit}  ·  ${c.rival.name} ${c.them}${unit}`; }
    this.hudT -= dt; if (this.hudT > 0) return; this.hudT = .1;
    const A = g.player.A;
    $('mFood').style.width = S.food + '%';
    { // getting hungry: the bar turns red and pulses, faster and stronger the emptier it is
      const k = clamp((35 - S.food) / 35, 0, 1), row = $('mFood').closest('.m'); row.classList.toggle('hungry', k > 0);
      if (k > 0) row.style.setProperty('--beat', (1.25 - .75 * k).toFixed(2) + 's');
    } $('mHealth').style.width = Math.max(0, S.health) + '%';
    $('mGrow').style.width = (S.stage >= 2 ? 100 : Math.min(100, S.growth)) + '%'; $('stage').textContent = STAGES[S.stage].name; $('growRow').style.display = S.stage >= 2 ? 'none' : '';
    $('mFood').closest('.m').classList.toggle('full', S.food > 60); $('mHealth').closest('.m').classList.toggle('full', S.health > 60);      // fainter while all is well
    const under = S.oxy < A.oxy - .01; $('oxyRow').style.display = under ? '' : 'none'; $('mOxy').style.width = S.oxy / A.oxy * 100 + '%';
    if (under) { // default blue, slowly turning red over the last quarter of air; a gentle white pulse while underwater
      const f = S.oxy / A.oxy, r = f < .25 ? 1 - f / .25 : 0, base = [127 + (235 - 127) * r, 224 + (64 - 224) * r, 255 + (64 - 255) * r];
      const pl = S.under ? (.5 - .5 * Math.cos(performance.now() / 1000 * Math.PI * 1.6)) * .38 : 0;
      $('mOxy').style.background = `rgb(${base.map(c => Math.round(c + (255 - c) * pl)).join(',')})`;
    }
    this.renderMine();
    const b = P.mode === 'swim' ? (g.world.biomeAt(P.pos.x, P.pos.z) === 'lake' ? 'lake' : 'ocean') : g.curBiome, cf = g.player.comfort(b);
    // how this skin likes the weather here: a little face beside the food bar
    const cold = ['tundra', 'glacier', 'taiga', 'alpine'].includes(b), wet = b === 'ocean' || b === 'lake' || b === 'swamp', harsh = cf === 'harsh';
    $('comfort').textContent = harsh ? (cold ? '🥶' : wet ? '💧' : '🥵') : cf === 'comfy' ? '😊' : '';
    $('info').style.display = c ? 'none' : '';
    $('alt').textContent = P.mode === 'air' && A.canFly ? `↑ ${Math.round(P.pos.y)}` : '';
    $('quest').textContent = g.questLine();
    const gt = g.inside ? g.inside.aim : g.target, gb = $('bGrab');
    gb.textContent = gt ? gt.label : 'Grab'; gb.classList.toggle('ready', !!gt);
    { const jl = P.mode === 'swim' ? 'Swim' : P.mode === 'air' && A.canGlide ? (!P.wings ? 'Wings' : A.canFly ? 'Fly' : 'Glide') : 'Jump', js = $('bJump').firstElementChild; if (js.textContent !== jl) js.textContent = jl; }
    $('hurt').classList.toggle('on', g.T < (g.hurtT || 0));
    $('bPower').style.display = (g.save.powers || []).length > 1 ? '' : 'none';
    $('bBreath').textContent = (g.save.power || 'puff') === 'puff' ? 'Breath' : POWERS[g.save.power].name;
    if (this.mapImg) this.drawMap($('mini'), P.pos.x, P.pos.z, 520, false);
  }
}
