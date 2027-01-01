// Game glue: boot, world setup, main loop, camera, grabbing, jobs, rides,
// breath powers, contests, nest and saving. Systems live in their own files.

import { TAU, clamp, lerp, angLerp, smooth, Grid, loadSave, writeSave, loadV1Design } from './core.js';
import { WORLD, QUALITY, DEFAULT_DESIGN, POWERS, TERRITORY, STAGES, PARTS, SIZE_K, GROW } from './config.js';
import { generateWorld } from './worldgen.js';
import { Terrain } from './terrain.js';
import { buildSettlements, animateMills, fallOut, collide } from './settlements.js';
import { Interiors } from './interior.js';
import { burrowMound } from './caves.js';
import { Grass } from './grass.js';
import { makeDragon, disposeDragon, animDragon, loadAssets, mesh, drawingModels, cloudModels, propModels, variantsOf, SEE } from './models.js';
import { Particles, Weather, Sky } from './fx.js';
import { Humans, makeQuest, BOND_NAMES } from './humans.js';
import { Critters, Pickups, SPECIES } from './critters.js';
import { Pets, Unicorns } from './pets.js';
import { WildDragons } from './wild.js';
import { FlatTrees } from './flattrees.js';
import { carveCity, SeaCity } from './city.js';
import { Boats } from './boats.js';
import { Rivals, Contest, CONTEST_INFO, canChallenge } from './rivals.js';
import { Player, P, S, partOf } from './player.js';
import { ctrl, keys, initInput } from './input.js';
import { UI } from './ui.js';
import { OUT } from './outline.js';
const THREE = window.THREE, V3 = THREE.Vector3;
const $ = id => document.getElementById(id);

// ---------- save ----------
let save = loadSave();
if (!save || save.v !== 2) { const first = loadV1Design(); save = { v: 2, design: Object.assign({}, DEFAULT_DESIGN, first || {}), quality: 'auto', seed: null, look: first ? 0 : 1 }; }
// saves made with the first simple dragon keep their look: the old colour numbers become the closest new colours, once
if (SIZE_K > 1 && !save.look) {
  const body = [1, 2, 0, 3, 4, 5, 6, 7, 8, 9], belly = [1, 0, 0, 3, 4, 5];
  for (const d of new Set([save.design, save.designAtHatch])) if (d) { d.color = body[d.color] ?? 0; d.belly = belly[d.belly] ?? 0; }
  save.look = 1;
}
for (const p of PARTS) if (p.opts && !p.opts.some(o => o.id === save.design[p.k])) save.design[p.k] = p.opts[0].id;
const freshWorldSave = seed => Object.assign(save, { seed, nest: null, bonds: {}, stored: [], found: [], powers: ['puff'], power: 'puff', territories: [], quest: null, bag: null, dropped: [], beacons: [], burrow: null, chest: [], pets: [], unicorns: [], dragonFriends: [], visited: [], state: null, designAtHatch: null });

const game = {
  phase: 'custom', paused: false, T: 0, dayT: .32, seen: {}, camYaw: 0, camPitch: .3, lastLook: -9, save, ctrl, keys, P, S,
  contest: null, rivalNear: null, rideHuman: null, curBiome: 'meadow', beacons: [], colliders: null,
  get A() { return game.player.A; }
};
window.__dragon = game; // handy for testing in the console

// ---------- renderer & quality ----------
const touch = matchMedia('(pointer:coarse)').matches;
function qualityName() { const q = save.quality || 'auto'; return q !== 'auto' ? q : (touch && Math.min(screen.width, screen.height) < 1100 ? 'low' : 'medium'); }
game.qName = qualityName(); let Q = QUALITY[game.qName];
const renderer = new THREE.WebGLRenderer({ antialias: Q.antialias, powerPreference: 'high-performance' });
let pr = Math.min(window.devicePixelRatio || 1, Q.pixelRatio); renderer.setPixelRatio(pr); renderer.setSize(innerWidth, innerHeight);
document.body.insertBefore(renderer.domElement, document.body.firstChild);
const cam = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, .1, Q.view + 500); game.cam = cam; game.renderer = renderer;
function layout() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h); cam.aspect = w / h; if (game.phase === 'custom') { if (w > h) { const pw = Math.min(430, w * .46); cam.setViewOffset(w, h, pw / 2, 0, w, h); } else cam.setViewOffset(w, h, 0, h * .19, w, h); } else cam.clearViewOffset(); cam.updateProjectionMatrix(); }
addEventListener('resize', layout);
game.cycleQuality = () => { const order = ['auto', 'low', 'medium', 'high'], i = order.indexOf(save.quality || 'auto'); save.quality = order[(i + 1) % 4]; game.qName = qualityName(); Q = QUALITY[game.qName]; pr = Math.min(window.devicePixelRatio || 1, Q.pixelRatio); renderer.setPixelRatio(pr); cam.far = Q.view + 500; cam.updateProjectionMatrix(); if (game.terrain) game.terrain.q = Q; if (game.humans) game.humans.max = Math.min(Q.humans, 140); saveNow(); };

// ---------- sound ----------
let AC = null;
game.sound = (f = 520, d = .12, type = 'sine', v = .07) => { try { AC = AC || new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === 'suspended') AC.resume(); const t = AC.currentTime, o = AC.createOscillator(), g = AC.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 1.7, t + d); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.001, t + d); o.connect(g); g.connect(AC.destination); o.start(t); o.stop(t + d + .02); } catch (e) { } };

const ui = new UI(game); game.ui = ui;
game.toast = (m, d) => ui.toast(m, d);
game.hint = (k, m, d) => { if (game.seen[k]) return; game.seen[k] = 1; ui.toast(m, d); };
const input = initInput(game);
game.player = new Player(game);

// ---------- designer scene ----------
const cScene = new THREE.Scene(); cScene.background = new THREE.Color('#ffd9a8');
cScene.add(new THREE.HemisphereLight('#fff6e0', '#c98b5a', .95));
{ const l = new THREE.DirectionalLight('#ffffff', .7); l.position.set(3, 6, 4); cScene.add(l);
  const PH = c => new THREE.MeshPhongMaterial({ color: c, flatShading: true, shininess: 8 });
  cScene.add(mesh(new THREE.CylinderGeometry(2.6, 3, .8, 12), PH('#f4a85e'), 0, -.4, 0));
  const ring = mesh(new THREE.TorusGeometry(1.75, .32, 6, 16), PH('#a8743f'), 0, .08, 0); ring.rotation.x = Math.PI / 2; cScene.add(ring); }
const cFx = new Particles(cScene, 200);
let DR = null;
function newDragon(scene) { disposeDragon(DR); DR = makeDragon(save.design); game.dragon = DR; scene.add(DR.g); game.player.refresh(); }
game.saveNow = () => saveNow();
game.designChanged = cat => { save.design = Object.assign({}, save.design); const yaw = DR ? DR.g.rotation.y : 0; newDragon(cScene); DR.g.rotation.y = yaw; if (cat) (DR.parts[cat] || []).forEach(o => { o.userData.pop = 0; o.userData.bs = o.scale.x; o.scale.setScalar(.01); }); saveNow(); };
game.startCustomizer = () => { game.phase = 'custom'; ui.closeAll(); newDragon(cScene); ui.showCustomizer(!!(save.seed && save.state)); layout(); };
game.applyStage = () => { if (!DR) return; P.size = STAGES[S.stage].size; DR.headInner.scale.setScalar([1.3, 1.12, 1][S.stage]); DR.wings.forEach(w => w.scale.setScalar([.55, .8, 1][S.stage])); DR.g.scale.setScalar(P.size); };

// ---------- world setup ----------
let scene = null, sky, fx, weather, terrain, humans, critters, pickups, rivals, pets, unicorns, wild, city, flats, boats, foodGrid, clouds, stormMat, nestGroup, drawGroup, shrineObjs = [], whirl, stormCloud;
async function buildWorld(seed) {
  ui.loading(true, 'Making a brand new world…', 'Raising mountains', 0);
  const world = await generateWorld(seed, (msg, f) => ui.loading(true, null, msg, f * .8));
  carveCity(world);
  if (propModels.rock) { // rocks are solid in the shape of the model each one shows, and can be stood on
    const vs = variantsOf(propModels.rock);
    for (const list of world.props) for (const p of list) if (p.type === 'rock') {
      const sz = vs[Math.floor(p.rot * 977) % vs.length].size;
      p.tr = (sz.x + sz.z) / 4 * p.s; p.top = p.y - .15 + sz.y * p.s; p.th = p.top - p.y; p.pr = p.tr * .8; p.stand = true;
    }
  }
  game.world = world;
  OUT.detach(); game.target = null;
  if (scene) scene.traverse(o => { if (o.geometry) o.geometry.dispose(); });
  scene = new THREE.Scene(); game.scene = scene;
  scene.fog = new THREE.Fog('#d6f1ff', Q.fog * .12, Q.fog * 1.1); scene.background = new THREE.Color('#d6f1ff');
  sky = new Sky(scene); fx = new Particles(scene, 1400); game.fx = fx; weather = new Weather(scene, Q.precip);
  foodGrid = new Grid(world.size, 32);
  terrain = new Terrain(world, scene, Q, foodGrid); game.terrain = terrain;
  game.grass = new Grass(world, scene, Q);
  game.colliders = new Grid(world.size, 32);
  ui.loading(true, null, 'Building cities and castles', .82); await new Promise(r => setTimeout(r, 0));
  const st = buildSettlements(world, scene, game.colliders);
  game.beacons = st.beacons; game.shelters = st.shelters; game.settle = st;
  game.animDragon = animDragon; game.interiors = game.interiors || new Interiors(game); game.interiors.setPortals(st.portals); game.inside = null;
  game.townMeshes = st.meshes.map(m => { m.updateMatrixWorld(true); const bs = (m.geometry.boundingSphere || (m.geometry.computeBoundingSphere(), m.geometry.boundingSphere)); return { m, c: bs.center.clone().applyMatrix4(m.matrixWorld), r: bs.radius * Math.max(m.scale.x, m.scale.y, m.scale.z) }; });
  for (const b of st.beacons) if ((save.beacons || []).includes(b.s.name)) b.lit = true;
  humans = new Humans(game, st.humans, Math.min(Q.humans, 140)); game.humans = humans;
  critters = new Critters(game, Q.critters); game.critters = critters;
  pickups = new Pickups(game, foodGrid); game.pickups = pickups;
  rivals = new Rivals(game); game.rivals = rivals;
  pets = new Pets(game); game.pets = pets; unicorns = new Unicorns(game); game.unicorns = unicorns;
  city = new SeaCity(game); game.city = city; wild = new WildDragons(game); game.wild = wild; boats = new Boats(game); game.boats = boats; flats = new FlatTrees(game, scene); game.flats = flats; game.tip = null;
  buildDecor(world);
  ui.buildMapImage();
}
// spots where water tumbles down steeply: mist rises there (waterfalls, rapids)
function findMists(w) {
  const V = w.V, W = w.W, out = [], seen = new Set();
  for (let iz = 1; iz < w.N; iz++) for (let ix = 1; ix < w.N; ix++) {
    const i = iz * V + ix, a = W[i]; if (!(a > 0.05)) continue;
    let drop = 0; for (const j of [i + 1, i - 1, i + V, i - V]) { const b = W[j]; if (b > 0.05 && a - b > drop) drop = a - b; }
    if (drop < 1.2 || a < 4) continue;
    const key = (ix >> 3) + ',' + (iz >> 3); if (seen.has(key)) continue; seen.add(key);
    out.push({ x: ix * w.cell - w.half, z: iz * w.cell - w.half, y: a - drop * .5, s: Math.min(3, drop / 1.2) });
  }
  return out;
}
function buildDecor(world) {
  game.mists = findMists(world);
  // where a lake spills over its rim into lower water: mist rising from the bottom of the fall
  // the great sky city's waterfalls: big clouds of spray where they hit the sea
  for (const f of (game.settle && game.settle.falls) || []) { const o = fallOut(f.y); game.mists.push({ x: f.x + f.dx * o, z: f.z + f.dz * o, y: .5, s: 3 }, { x: f.x + f.dx * (o - 4), z: f.z + f.dz * (o - 4), y: .5, s: 3 }); }
  for (const f of world.sites.falls || []) {
    const D = f.top - f.bottom;
    game.mists.push({ x: f.x + f.dx * (1 + Math.min(4, D * .25)), z: f.z + f.dz * (1 + Math.min(4, D * .25)), y: f.bottom + .5, s: Math.min(3, D / 1.2) });
  }
  // clouds: one instanced mesh
  const n = game.qName === 'low' ? 36 : 70, cm = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial({ color: '#ffffff', transparent: true, opacity: .9, fog: false }), n * 4), d = new THREE.Object3D();
  clouds = { mesh: cm, list: [] };
  for (let i = 0; i < n; i++) { const a = Math.random() * TAU, r = Math.sqrt(Math.random()) * world.half * .9, y = 110 + Math.random() * 120; const c = { x: Math.cos(a) * r, y, z: Math.sin(a) * r, puffs: [] }; for (let k = 0; k < 4; k++) c.puffs.push([(k - 1.5) * 7, Math.random() * 3, Math.random() * 6, 6 + Math.random() * 7]); clouds.list.push(c); }
  if (cloudModels.length) { // modelled clouds: one instanced mesh per shape, each cloud one instance
    cm.visible = false;
    const cmat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#4a4c5c', fog: false });
    clouds.shapes = cloudModels.map(g => { const m = new THREE.InstancedMesh(g, cmat, n); m.frustumCulled = false; m.count = 0; scene.add(m); return m; });
    for (const c of clouds.list) { c.shape = Math.floor(Math.random() * cloudModels.length); c.s = 8 + Math.random() * 7; c.yaw = Math.random() * TAU; c.flat = .75 + Math.random() * .35; }
  }
  cm.frustumCulled = false; scene.add(cm);
  // the great thunderstorm (lightning breath)
  const ls = world.sites.shrines.lightning;
  stormCloud = new THREE.Group(); const sm = new THREE.MeshLambertMaterial({ color: '#5b6275', transparent: true, opacity: .93 });
  for (let k = 0; k < 14; k++) { const p = mesh(new THREE.IcosahedronGeometry(1, 1), sm, (Math.random() - .5) * 60, (Math.random() - .3) * 14, (Math.random() - .5) * 60); p.scale.set(16 + Math.random() * 14, 8 + Math.random() * 6, 16 + Math.random() * 14); stormCloud.add(p); }
  stormCloud.position.set(ls.x, ls.y + 6, ls.z); scene.add(stormCloud);
  // whirlpool above the deep sea shrine
  const ws = world.sites.shrines.water, cv = document.createElement('canvas'); cv.width = cv.height = 128; const x = cv.getContext('2d'); x.translate(64, 64); x.strokeStyle = '#ffffffcc'; x.lineWidth = 4; for (let k = 0; k < 4; k++) { x.rotate(Math.PI / 2); x.beginPath(); for (let t = 0; t < 1; t += .02) x.lineTo(Math.cos(t * 6) * t * 60, Math.sin(t * 6) * t * 60); x.stroke(); }
  whirl = mesh(new THREE.CircleGeometry(14, 24), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false }), ws.x, .15, ws.z); whirl.rotation.x = -Math.PI / 2; scene.add(whirl);
  // shrine crystals
  shrineObjs = [];
  for (const k in world.sites.shrines) { const s = world.sites.shrines[k], c = POWERS[k].color[0]; const m = mesh(new THREE.OctahedronGeometry(1.4, 0), new THREE.MeshBasicMaterial({ color: c }), s.x, s.y, s.z); m.scale.y = 1.8; scene.add(m); shrineObjs.push({ k, s, m }); }
  // storm wall at the edge
  const cv2 = document.createElement('canvas'); cv2.width = 64; cv2.height = 256; const cx = cv2.getContext('2d'); cx.fillStyle = 'rgba(95,95,130,.55)'; cx.fillRect(0, 0, 64, 256); cx.strokeStyle = 'rgba(235,240,255,.75)'; cx.lineWidth = 2;
  for (let i = 0; i < 40; i++) { const xx = Math.random() * 64, yy = Math.random() * 256; cx.beginPath(); cx.moveTo(xx, yy); cx.lineTo(xx - 4, yy + 22); cx.stroke(); }
  const tex = new THREE.CanvasTexture(cv2); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(200, 3);
  stormMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: .8, side: THREE.DoubleSide, depthWrite: false, fog: false });
  scene.add(mesh(new THREE.CylinderGeometry(WORLD.stormRadius, WORLD.stormRadius, 500, 96, 1, true), stormMat, 0, 180, 0));
  // nest
  nestGroup = new THREE.Group(); scene.add(nestGroup);
  const PH = c => new THREE.MeshLambertMaterial({ color: c });
  const ring = mesh(new THREE.TorusGeometry(1.9, .38, 6, 16), PH('#a8743f'), 0, .15, 0); ring.rotation.x = Math.PI / 2; nestGroup.add(ring);
  nestGroup.add(mesh(new THREE.CylinderGeometry(1.7, 1.7, .12, 12), PH('#c89a5c'), 0, .06, 0));
  const sh = new THREE.SphereGeometry(.45, 10, 6, 0, TAU, Math.PI / 2, Math.PI / 2), shm = new THREE.MeshLambertMaterial({ color: '#fff4dc', side: THREE.DoubleSide });
  const e1 = mesh(sh, shm, .6, .45, .3); e1.rotation.z = .5; nestGroup.add(e1);
  nestGroup.add(mesh(new THREE.CylinderGeometry(.7, .7, 80, 10, 1, true), new THREE.MeshBasicMaterial({ color: '#fff3a0', transparent: true, opacity: .22, depthWrite: false, side: THREE.DoubleSide }), 0, 40, 0));
  game.treasureMeshes = [];
  // drawing garden: 3D models made from the kids' drawings stand in a ring around the nest
  drawGroup = new THREE.Group(); scene.add(drawGroup);
  for (const d of drawingModels) {
    const k = d.height / (d.size.y || 1), m = new THREE.Mesh(d.geo, d.mat); m.scale.setScalar(k);
    const holder = new THREE.Group(); holder.add(m); holder.userData.r = Math.max(d.size.x, d.size.z) * k / 2;
    holder.add(nameTag(d.name, d.height + .6)); drawGroup.add(holder);
  }
}
function nameTag(text, y) { // little floating label with the drawing's name
  const cv = document.createElement('canvas'), c = cv.getContext('2d'), font = 'bold 34px sans-serif';
  c.font = font; const w = Math.ceil(c.measureText(text).width) + 24; cv.width = w; cv.height = 64; // sized to the name
  c.font = font; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.lineWidth = 7; c.strokeStyle = 'rgba(60,30,90,.85)'; c.strokeText(text, w / 2, 32); c.fillStyle = '#fff6c8'; c.fillText(text, w / 2, 32);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), depthWrite: false, fog: false }));
  s.scale.set(.6 * w / 64, .6, 1); s.position.y = y; return s;
}
function placeNest() {
  const n = save.nest; nestGroup.position.set(n.x, n.y, n.z);
  const items = drawGroup ? drawGroup.children : [], w = game.world;
  const R = 5 + Math.max(0, ...items.map(o => o.userData.r * 2));
  items.forEach((o, i) => { // evenly round the nest, standing on the ground
    const a = i / items.length * TAU + .4, x = n.x + Math.cos(a) * R, z = n.z + Math.sin(a) * R;
    o.position.set(x, n.kind === 'start' || n.kind === 'wild' ? w.heightAt(x, z) : n.y, z); o.rotation.y = -a - Math.PI / 2; // front faces the nest, so the dragon sees it on coming home
  });
}

async function startWorld(seed, restore) {
  game.phase = 'loading'; ui.closeAll(); $('custom').style.display = 'none';
  if (!game.world || game.world.seed !== seed) await buildWorld(seed);
  if (!save.nest) save.nest = Object.assign({ kind: 'start' }, game.world.sites.nest);
  for (const it of game.colliders.islands || []) { const n = save.nest, t = it.topAt(n.x, n.z); if (t !== null && Math.abs(t - n.y) < 12) n.y = t; }   // a nest on a floating island sits on its grass
  {   // land that changed since this game was saved (a lake that became a field): nests and dropped things stay on the ground
    const w = game.world, n = save.nest, g = w.heightAt(n.x, n.z);
    if (n.kind === 'underwater' && g > w.waterAt(n.x, n.z)) n.kind = 'wild';
    if (n.kind === 'wild') n.y = g;
    for (const d of [save.bag, ...(save.dropped || [])]) if (d) d.y = Math.max(d.y, w.heightAt(d.x, d.z) + .2);
  }
  placeNest(); clearForBurrow(); placeBurrow();
  newDragon(scene);
  const st = save.state, changed = JSON.stringify(save.design) !== JSON.stringify(save.designAtHatch);
  if (restore && st && !changed) {
    Object.assign(S, { stage: st.stage, growth: st.growth, food: st.food, water: st.water, health: Math.max(30, st.health), dead: false });
    game.player.refresh(); S.oxy = game.player.A.oxy; P.pos.set(...st.pos); P.vel.set(0, 0, 0); P.mode = 'ground'; P.yaw = st.yaw || 0; P.carry = st.carry || []; game.dayT = st.dayT ?? .32;
    P.pos.y = Math.max(P.pos.y, game.world.heightAt(P.pos.x, P.pos.z));
    if (save.quest && save.quest.type === 'ride') save.quest = null; // riders go home on reload
    game.applyStage();
  } else { game.player.respawn(); P.carry = []; }
  save.designAtHatch = Object.assign({}, save.design);
  game.camYaw = P.yaw; game.camInit = false;
  // build the land around the player before showing it
  ui.loading(true, 'Almost ready…', 'Growing the forest around your nest', .85);
  for (let k = 0; k < 400 && !terrain.readyAround(P.pos, 300); k++) { terrain.update(P.pos); if (k % 6 === 0) { ui.loading(true, null, 'Growing the forest around your nest', .85 + k / 400 * .15); await new Promise(r => setTimeout(r, 0)); } }
  ui.loading(false); ui.showHUD(); game.phase = 'game'; layout();
  game.curBiome = game.world.biomeAt(P.pos.x, P.pos.z);
  if (!restore || !st) ui.toast('You hatched! Use the stick to walk. Press Grab near fruit to eat.', 5);
  else ui.toast('Welcome back!', 2);
  saveNow();
}
game.hatch = async mode => {
  game.sound(523, .12); setTimeout(() => game.sound(784, .2), 120);
  cFx.emit(new V3(0, 1, 0), ['#fff4dc', '#ffd23f', '#ffffff'], 40, 5, .3, .9, 6);
  await new Promise(r => setTimeout(r, 350));
  // 'continue' = same dragon, same world; 'egg' = new hatchling at the nest, same world; 'new' = new world
  if (mode === 'new' || !save.seed) freshWorldSave(Math.floor(Math.random() * 90000) + 10000);
  startWorld(save.seed, mode === 'continue');
};
game.newWorld = () => { freshWorldSave(Math.floor(Math.random() * 90000) + 10000); startWorld(save.seed, false); };

// ---------- saving ----------
function saveNow() {
  if (game.phase === 'game' && !S.dead) save.state = { stage: S.stage, growth: S.growth, food: S.food, water: S.water, health: S.health, pos: [P.pos.x, P.pos.y, P.pos.z], yaw: P.yaw, carry: P.carry, dayT: game.dayT };
  save.found = pickups ? [...pickups.found] : save.found || [];
  writeSave(save);
}
game.saveNow = saveNow;
addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); });
addEventListener('pagehide', saveNow);

// ---------- death and the nest ----------
const WHY = { food: 'Your dragon got too hungry.', water: 'Your dragon got too thirsty.', fall: 'Your dragon fell from too high up.', oxy: 'Your dragon stayed under water too long.', storm: 'The storm at the edge of the world was too strong.' };
game.onDeath = () => { $('deadWhy').textContent = WHY[S.lastHurt] || 'Your dragon got very tired.'; setTimeout(() => ui.open('ovDead'), 1600); if (game.contest) game.contest.finish(false); };
game.afterDeath = () => { game.player.respawn(); ui.toast('A new hatchling wakes up in the nest', 2.5); saveNow(); };
game.giveUp = () => { if (P.carry.length) { save.bag = { x: P.pos.x, y: Math.max(P.pos.y, game.world.heightAt(P.pos.x, P.pos.z)) + .3, z: P.pos.z, items: P.carry.slice() }; P.carry = []; } if (game.rideHuman) game.endRide(false); if (game.contest) game.contest.finish(false); game.player.respawn(); fx.emit(P.pos.clone().add(new V3(0, .5, 0)), ['#ffffff', '#ffd23f'], 24, 3, .3, .8, 2); ui.toast('Back at the nest as a new hatchling', 2.5); saveNow(); };
game.buildNestHere = () => {
  const w = game.world;
  if (P.mode === 'air' || P.mode === 'climb') return ui.toast('Land first, then build your nest', 2);
  const town = w.settlementAt(P.pos.x, P.pos.z, 4); if (town) return ui.toast(`Humans live here. Ask about the dragon shelter in a city instead.`, 3);
  const rv = rivals.list.find(r => !rivals.owned(r.t) && Math.hypot(r.t.x - P.pos.x, r.t.z - P.pos.z) < 45); if (rv) return ui.toast(`This spot belongs to ${rv.name}. Win a contest to make it yours!`, 3);
  const y = P.mode === 'swim' ? w.heightAt(P.pos.x, P.pos.z) : P.pos.y;
  save.nest = { x: P.pos.x, y, z: P.pos.z, kind: P.mode === 'swim' ? 'underwater' : y > w.heightAt(P.pos.x, P.pos.z) + 2 ? 'high' : 'wild' };
  placeNest(); fx.emit(new V3(P.pos.x, y + 1, P.pos.z), ['#ffd23f', '#ffffff', '#a8743f'], 30, 4, .4, 1); game.sound(523, .15); setTimeout(() => game.sound(784, .2), 150);
  ui.toast('Your new nest is ready! Your treasures moved here too.', 3); saveNow();
};

// ---------- sleeping, and the burrow ----------
game.sleep = where => {
  const el = $('sleep'); if (game.sleeping) return; game.sleeping = true; game.paused = true; el.classList.add('on'); [392, 330, 262].forEach((f, i) => setTimeout(() => game.sound(f, .5, 'sine', .05), i * 380));
  setTimeout(() => {
    S.health = 100; S.food = Math.max(S.food, 50); S.oxy = game.player.A.oxy; const t = game.dayT % 1; game.dayT = Math.floor(game.dayT) + (t < .28 ? .3 : 1.3);   // the next morning
    if (!game.inside) { P.vel.set(0, 0, 0); } saveNow();
  }, 1700);
  setTimeout(() => { el.classList.remove('on'); game.sleeping = false; game.paused = false; ui.toast(`Good morning! You slept well in ${where} and feel as good as new.`, 3); game.sound(523, .15); setTimeout(() => game.sound(784, .25), 160); }, 2600);
};
const treasures = n => `${n} treasure${n === 1 ? '' : 's'}`;
game.openChest = done => {
  const mine = P.carry.filter(i => !i.quest), chest = save.chest || (save.chest = []), count = {}; for (const i of chest) count[i.name] = (count[i.name] || 0) + 1;
  const list = Object.entries(count).map(([n, k]) => k > 1 ? `${n} x${k}` : n).join(', '), o = [];
  if (mine.length) o.push({ label: `Put in ${treasures(mine.length)}`, fn: () => { chest.push(...mine); P.carry = P.carry.filter(i => i.quest); ui.close('ovTalk'); ui.toast('Safe in your chest! Nothing can take them from here.', 2.5); game.sound(880, .15, 'triangle', .06); saveNow(); done && done(); } });
  if ((save.stored || []).length) o.push({ label: `Bring ${treasures(save.stored.length)} from my nest`, fn: () => { chest.push(...save.stored); save.stored = []; ui.close('ovTalk'); ui.toast('Your nest treasures are in the chest now.', 2.5); saveNow(); done && done(); } });
  if (chest.length && mine.length < 3) o.push({ label: 'Take one out', fn: () => { const i = chest.pop(); P.carry.push(i); ui.close('ovTalk'); ui.toast(`You take the ${i.name.toLowerCase()}.`, 2); saveNow(); done && done(); } });
  o.push({ label: 'Close the chest', fn: () => ui.close('ovTalk') });
  ui.talk('Your treasure chest', treasures(chest.length), chest.length ? list : 'It is empty. Bring the treasures you find here, and they stay safe for ever.', o);
};
let mound = null, moundStones = [];
function placeBurrow() {
  if (mound) { scene.remove(mound); mound.traverse(o => { if (o.geometry) o.geometry.dispose(); }); mound = null; } for (const c of moundStones) game.colliders.remove(c); moundStones = [];
  const b = save.burrow, ps = game.interiors.portals; const i = ps.findIndex(p => p.id === 'burrow'); if (i >= 0) ps.splice(i, 1); if (!b) return;
  mound = burrowMound(game.world, b); scene.add(mound);
  const sn = Math.sin(b.yaw), cs = Math.cos(b.yaw), y = game.world.heightAt(b.x, b.z);
  for (const [rr, h] of [[7.6, 2.6], [6, 4.7], [4, 6.2], [2, 7]]) { const c = { x: b.x - sn * 6.2, z: b.z - cs * 6.2, r: rr, bottom: y - 4, top: y + h, burrow: true }; game.colliders.add(c); moundStones.push(c); }      // you can stand on the mound
  const px = b.x + sn * 2, pz = b.z + cs * 2, ox = b.x + sn * 9, oz = b.z + cs * 9;
  ps.push({ id: 'burrow', place: 'burrow', name: 'Your burrow', x: px, z: pz, y: y + 1, r: 2.9, ry: 4, out: { x: ox, y: game.world.heightAt(ox, oz) + .4, z: oz, yaw: b.yaw } });
}
game.digBurrow = () => {
  const w = game.world, h = w.heightAt(P.pos.x, P.pos.z);
  if (P.mode !== 'ground' || Math.abs(P.pos.y - h) > .8) return ui.toast('Stand on solid ground to dig', 2.2);
  const bx = P.pos.x + Math.sin(P.yaw) * (6 + P.size * 1.4), bz = P.pos.z + Math.cos(P.yaw) * (6 + P.size * 1.4), yaw = P.yaw + Math.PI;
  for (const [x, z] of [[bx, bz], [bx - Math.sin(yaw) * 11, bz - Math.cos(yaw) * 11]]) { if (w.heightAt(x, z) < w.waterAt(x, z) + .8) return ui.toast('Too wet to dig here. Find drier ground.', 2.4); if (w.settlementAt(x, z, 10)) return ui.toast('The humans live here. Dig your burrow outside the town.', 2.6); }
  if (Math.hypot(bx - save.nest.x, bz - save.nest.z) < 14) return ui.toast('Dig a little further away from your nest', 2.4);
  if (game.interiors.portals.some(p => p.id !== 'burrow' && Math.hypot(p.x - bx, p.z - bz) < 18)) return ui.toast('There is already a way in right here', 2.4);
  const moved = !!save.burrow; save.burrow = { x: bx, z: bz, yaw }; w.treeGrid.query(bx - Math.sin(yaw) * 5, bz - Math.cos(yaw) * 5, 12, t => { if (Math.hypot(t.x - bx + Math.sin(yaw) * 5, t.z - bz + Math.cos(yaw) * 5) < 11) (game.cleared = game.cleared || []).push(t); }); clearTrees(); flats.clear(bx - Math.sin(yaw) * 4, bz - Math.cos(yaw) * 4, 16);
  for (let k = 0; k < 5; k++) setTimeout(() => { fx.emit(new V3(bx + (Math.random() - .5) * 4, w.heightAt(bx, bz) + .6, bz + (Math.random() - .5) * 4), ['#8a6440', '#a57c50', '#6b4a2e'], 26, 7, .5, 1, 12); game.sound(110 + Math.random() * 50, .16, 'triangle', .07); }, k * 190);
  setTimeout(() => { placeBurrow(); ui.toast(moved ? 'New burrow dug! Your chest and treasures moved along.' : 'You dug a burrow! Walk in to see your room and your treasure chest.', 3.6); game.sound(523, .15); setTimeout(() => game.sound(784, .2), 150); saveNow(); }, 1000);
};
// trees and rocks standing where the burrow is are gone for good
function clearTrees() { for (const t of game.cleared || []) { if (t.gone) continue; t.gone = true; game.world.treeGrid.remove(t); for (const l of game.world.props) { const i = l.indexOf(t); if (i >= 0) { l.splice(i, 1); break; } } for (const c of terrain.chunks) if (c.props && Math.abs(c.x - t.x) < terrain.CS / 2 + 1 && Math.abs(c.z - t.z) < terrain.CS / 2 + 1) terrain.rebuildProps(c); } game.cleared = []; }
function clearForBurrow() { const b = save.burrow; if (!b) return; const x = b.x - Math.sin(b.yaw) * 5, z = b.z - Math.cos(b.yaw) * 5; game.cleared = []; game.world.treeGrid.query(x, z, 12, t => { if (Math.hypot(t.x - x, t.z - z) < 11) game.cleared.push(t); }); clearTrees(); }

// ---------- grabbing ----------
const tmp = new V3();
game.findTarget = () => {
  if (game.inside) return game.inside.target();
  const w = game.world, m = game.player.mouthPos(), reach = 1.7 + P.size * 1.8;
  if (game.contest && game.contest.kind === 'roar') return null;
  const bt = !game.contest && boats.target(); if (bt) return bt;
  // Everything in reach is a candidate; the one the dragon points at wins, nearer ones first when two are about in line.
  // Angles are seen from just behind the hips, so something under the chin or beside the head still counts as ahead.
  const sn = Math.sin(P.yaw), cs = Math.cos(P.yaw), ox = P.pos.x - sn * P.size * .8, oz = P.pos.z - cs * P.size * .8, ahead = [null, 1e9], beside = [null, 1e9], myPet = [null, 1e9];
  const look = (label, reach, act, mine) => (o, d) => {
    const dx = o.x - ox, dz = o.z - oz, a = Math.abs(Math.atan2(dx * cs - dz * sn, dx * sn + dz * cs)), k = a / .35 + .4 * d / reach - (o === aimed || o.id && aimed && o.id === aimed.id ? .12 : 0);   // sticks a little, so the line does not flicker between two
    const best = a < 1 ? ahead : mine ? myPet : beside; if (k < best[1]) { best[0] = { label, o, act: () => act(o) }; best[1] = k; }
  };
  const aimed = game.target && game.target.o;
  pickups.eachFood(m, reach, look('Eat', reach, eatFood)); critters.each(m, reach, look('Eat', reach, eatCritter)); pickups.eachSparkle(m, reach + .6, look('Pick up', reach, pickUp));
  if (!game.contest) {
    const rv = game.rivalNear, rd = rv ? Math.hypot(rv.x - P.pos.x, rv.z - P.pos.z) : 99; if (rd < 16) look('Challenge', 16, () => rv.wild ? wild.challenge(rv, startContest) : openChallenge(rv))(rv, rd);
    let r; wild.each(P.pos, r = 4 + P.size * 2.6, look('Talk', r, o => wild.talk(o))); unicorns.each(P.pos, r = 4 + P.size * 1.6, look('Say hello', r, o => unicorns.greet(o)));
    pets.each(P.pos, r = 2.2 + P.size * 1.9, false, look('Pet', r, o => pets.befriend(o))); humans.each(P.pos, r = 2.6 + P.size * 2, look('Talk', r, talkTo));
    if (P.mode === 'ground') pets.each(P.pos, r = 2.4 + P.size * 1.9, true, look('Pet', r, o => pets.menu(o), true));
  }
  if (ahead[0]) return ahead[0];
  const nn = save.nest; if (!game.contest && P.mode !== 'air' && Math.hypot(P.pos.x - nn.x, P.pos.z - nn.z) < 3 + P.size && Math.abs(P.pos.y - nn.y) < 4) return { label: 'Sleep', o: nestGroup, act: () => game.sleep('your nest') };
  if (beside[0]) return beside[0];
  for (const sh of game.shelters) if (Math.hypot(sh.x - P.pos.x, sh.z - P.pos.z) < sh.r) return { label: 'Rest', act: () => rest(sh) };
  if (P.mode !== 'climb') { let best = null; w.treeGrid.query(P.pos.x, P.pos.z, 6, t => { if (!t.climb) return; const d = Math.hypot(P.pos.x - t.x, P.pos.z - t.z); if (d < t.tr + P.size * .5 + .9 && P.pos.y < t.top - .5) best = t; }); if (best) return { label: 'Climb', act: () => game.player.startClimb(best) }; }
  return myPet[0];
};
function feed(food, water, grow, msg, color) {
  S.food = Math.min(100, S.food + food); S.full = Math.min(180, (S.full || 0) + food * 2); S.water = Math.min(100, S.water + water);
  let g = grow * GROW.meal; if (S.water < 20 && grow > 0) { g *= .4; game.hint('needwater', 'Drink some water too, or you grow slowly', 3); }
  if (S.stage < 2) S.growth += g; game.sound(520 + Math.random() * 200, .14, 'sine', .08); fx.emit(game.player.mouthPos().clone(), color, 10, 3, .3 * P.size + .1, .6, 4); ui.toast(msg + (S.stage < 2 ? ` (+${Math.round(g)} grow)` : ''), 1.6);
}
game.feed = feed;
function eatFood(f) { f.alive = false; f.t = f.golden ? 120 : 60; if (f.golden) feed(40, 10, 50, 'Golden fruit!', '#ffd23f'); else feed(25, 4, 22, 'Yum, fruit', [f.color, '#fff3a0']); }
function eatCritter(c) { critters.catch(c); const S = SPECIES[c.sp] || SPECIES.rabbit; feed(S.food[0], S.food[1], S.food[2], `Caught a ${S.name}!`, S.fx); questCatch(c.sp); if (game.contest) game.contest.caught(); }
function atWater() {
  const w = game.world, wl = w.waterAt(P.pos.x, P.pos.z);
  if (P.mode === 'swim' || (w.heightAt(P.pos.x, P.pos.z) < wl - .1 && P.pos.y - wl < 2.5)) return true;
  for (let k = 0; k < 12; k++) { const a = k / 12 * TAU; for (const rr of [1, 2, 3]) { const x = P.pos.x + Math.sin(a) * rr * Math.max(1, P.size * 1.5), z = P.pos.z + Math.cos(a) * rr * Math.max(1, P.size * 1.5); if (w.heightAt(x, z) < w.waterAt(x, z) - .05 && Math.abs(w.waterAt(x, z) - P.pos.y) < 2.5 + P.size) return true; } }
  return false;
}
function drink() { S.water = Math.min(100, S.water + 35); if (S.stage < 2) S.growth += 6; game.sound(300, .2, 'sine', .07); fx.emit(game.player.mouthPos().clone(), ['#7fd4ff', '#ffffff'], 10, 2.5, .25, .6, 5); ui.toast(S.stage < 2 ? 'Slurp! (+6 grow)' : 'Slurp!', 1.2); }
const TNAME = { gem: 'Sparkly gem', shell: 'Pretty shell', pearl: 'Pearl', feather: 'Shiny feather', coin: 'Old gold coin' };
function pickUp(sp) {
  if (sp.kind === 'bag') { P.carry.push(...save.bag.items); save.bag = null; ui.toast('You found your lost things!', 2); }
  else if (sp.dropped) { if (P.carry.filter(i => !i.quest).length >= 3) return ui.toast('Your claws are full. Tap a picture by the map to put something down.', 2.8); save.dropped = save.dropped.filter(d => d !== sp); P.carry.push({ name: sp.name, kind: sp.kind }); ui.toast(`You take the ${sp.name.toLowerCase()} again.`, 1.8); }
  else if (sp.kind === 'quest') { save.quest.got = true; P.carry.push({ name: save.quest.item, quest: true }); ui.toast(`Found the ${save.quest.item}! Take it back to ${save.quest.from}.`, 3); }
  else { if (P.carry.filter(i => !i.quest).length >= 3) return ui.toast('Your claws are full. Take your treasures to your nest first.', 2.5); pickups.found.add(sp.id); P.carry.push({ name: TNAME[sp.kind], kind: sp.kind }); ui.toast(`${TNAME[sp.kind]}! Bring it to your nest to keep it safe.`, 2.6); }
  game.sound(880, .15, 'triangle', .06); fx.emit(new V3(sp.x, sp.y + .5, sp.z), ['#ffffff', '#ffd23f'], 14, 3, .3, .7); saveNow();
}
// put something down (tapping its picture on the panel): it lies sparkling on the ground below until it is picked up again
game.canPutDown = () => {
  if (game.phase !== 'game' || S.dead) return false;
  if (game.inside) { ui.toast('Go outside first, then you can put it down.', 2.2); return false; }
  if (P.onBoat) { ui.toast('Not on the boat! It could roll into the sea. Put it down on land.', 2.6); return false; }
  return true;
};
game.putDown = item => {
  if (!item || !game.canPutDown()) return;
  const w = game.world, a = P.yaw + (Math.random() - .5), d = P.mode === 'ground' ? .8 + P.size * .9 : 0; let x = P.pos.x + Math.sin(a) * d, z = P.pos.z + Math.cos(a) * d;
  const under = (px, pz) => { const q = new V3(px, P.pos.y + .3, pz); const f = collide(game.colliders, q, .1, .5); return Math.max(game.player.groundAt(px, P.pos.y + .3, pz), Math.hypot(q.x - px, q.z - pz) < .01 ? f : -1e9); };
  let y = under(x, z); if (P.mode === 'ground' && P.pos.y - y > 2) { x = P.pos.x; z = P.pos.z; y = under(x, z); }      // not over the edge of an island
  if (P.mode !== 'swim' || P.pos.y > w.waterAt(x, z) - 3) y = Math.max(y, w.waterAt(x, z));      // it floats, unless put down deep under water
  P.carry = P.carry.filter(i => i !== item);
  if (item.quest) { if (save.quest) Object.assign(save.quest, { got: false, x, y: y + .2, z }); }
  else (save.dropped || (save.dropped = [])).push({ id: 'drop' + Date.now() + Math.random(), dropped: true, name: item.name, kind: item.kind, x, y: y + .2, z });
  ui.toast(`You put the ${item.name.toLowerCase()} down.`, 1.8); game.sound(440, .12, 'triangle', .06); fx.emit(new V3(x, y + .5, z), ['#ffffff', '#ffd23f'], 10, 2, .25, .6); saveNow();
};
function rest(sh) {
  const bond = save.bonds[sh.s.name] || 0;
  if (bond < 2) return ui.talk(`${sh.s.name} dragon shelter`, '', `The shelter keeper says: "This shelter is for dragon friends of ${sh.s.name}. Help our town and you're always welcome!" (Needs: ${BOND_NAMES[2].toLowerCase()})`, [{ label: 'Okay', fn: () => ui.close('ovTalk') }]);
  ui.talk(`${sh.s.name} dragon shelter`, BOND_NAMES[bond], 'Warm straw, fresh water and a bucket of fish. Time for a nap?', [
    { label: 'Rest here', fn: () => { S.food = S.water = S.health = 100; ui.close('ovTalk'); ui.toast('You feel rested and full!', 2); game.dayT = (Math.floor(game.dayT) + 1.3); } },
    { label: 'Make this shelter my home', fn: () => { save.nest = { x: sh.x, y: sh.y, z: sh.z, kind: 'shelter', town: sh.s.name }; placeNest(); ui.close('ovTalk'); ui.toast(`You live with the humans of ${sh.s.name} now. This is your nest.`, 3); saveNow(); } },
    { label: 'Not now', fn: () => ui.close('ovTalk') }]);
}

// ---------- jobs, talking, rides ----------
const LINES = ['Lovely day for flying, isn\'t it?', 'My grandma says dragons bring good luck!', 'Have you seen the castles in the clouds?', 'The fish in the river are extra tasty this year.', 'Watch out for the storm at the edge of the world.', 'I wish I had wings like yours!', 'The market has the best apples.', 'They say unicorns live in the deepest part of the forest. Keep still and they may come to you.', 'My dog would love a ride on a dragon!'];
game.questHome = () => game.world.allSettlements().find(s => s.name === save.quest.from) || { x: 0, z: 0 };
game.questLine = () => {
  const q = save.quest; if (!q) return save.bag ? 'Your lost things: pink ring on the map' : '';
  if (q.type === 'hunt') return q.have >= q.need ? `Job done! Tell ${q.from}` : `Job: catch ${q.what} ${q.have}/${q.need}`;
  if (q.type === 'fetch') return q.got ? `Bring the ${q.item} to ${q.from}` : `Job: find the ${q.item} (orange ring)`;
  if (q.type === 'ride') return `Job: carry your rider to ${q.to}, then land`;
  if (q.type === 'beacon') return q.done ? `Beacon lit! Tell ${q.from}` : `Job: light the beacon at ${q.from} with fire`;
  if (q.type === 'water') return q.done ? `Fields watered! Tell ${q.from}` : `Job: water the fields at ${q.from}`;
  return '';
};
function questCatch(kind) { const q = save.quest; if (q && q.type === 'hunt' && (q.kind === kind || (q.kind === 'land' && kind === 'rabbit')) && q.have < q.need) { q.have++; if (q.have >= q.need) ui.toast(`That's enough! Go back to ${q.from}.`, 2.5); } }
// Where the current job or challenge wants the dragon to go (not while hunting: prey moves about)
game.goal = () => jobGoal() || game.tip || null;      // a secret a dragon told you about shows when no job is waiting
const jobGoal = () => {
  const c = game.contest;
  if (c && c.kind === 'race' && c.route && !c.done && c.myIdx < c.route.length) { const p = c.route[c.myIdx]; return { x: p.x, y: p.y, z: p.z }; }
  const q = save.quest, w = game.world, at = (x, z, y) => ({ x, z, y: y !== undefined ? y : Math.max(w.heightAt(x, z), w.waterAt(x, z)) });
  const town = s => at(s.x, s.z, s.kind === 'sky' ? s.y : undefined);   // the middle of the town, on its own ground (sky towns: up on the island)
  if (q) {
    if (q.type === 'hunt' && q.have < q.need) return null;
    if (q.type === 'ride') return at(q.tx, q.tz);
    const home = game.questHome();
    if (questDone(q)) { const h = questPerson(q, home); return h ? at(h.x, h.z, h.y + 1.2) : town(home); }
    if (q.type === 'beacon' && home.beacon) return at(home.beacon.x, home.beacon.z, home.beacon.y);
    if (q.x !== undefined) return at(q.x, q.z, q.y);
    return town(home);
  }
  if (save.bag) return at(save.bag.x, save.bag.z, save.bag.y);
  return null;
};
// who to tell when a job is done: the villager who gave it, once their town is close enough for people to be moving about
const questPerson = (q, home) => {
  if (!humans || Math.hypot(home.x - P.pos.x, home.z - P.pos.z) > home.r + 90) return null;
  let best = null, bd = 1e9;
  for (const h of humans.list) {
    if (h.boat || h === humans.rider || !h.s || h.s.name !== home.name) continue;
    const d = Math.hypot(h.x - P.pos.x, h.z - P.pos.z); if (d > 190) continue;   // people farther off stand still and have no height yet
    if (h.id === q.giver) return h;
    if (d < bd) { bd = d; best = h; }
  }
  return best;
};
// A white 3D arrow at the top of the screen. Far from the goal it lies level like a compass needle and shows only which way
// to head (seen from a little above, like an arrow painted on the ground), however high or low the goal is. On the way in it tips over smoothly, until
// it points from its own place on the screen straight at the spot where the goal is seen (race rings: always like that).
// A close goal behind the camera makes it point to the side to turn to.
const goalArrow = (() => {
  const sc = new THREE.Scene(), ac = new THREE.PerspectiveCamera(60, 1, .1, 20); ac.position.set(0, 0, 2.5);
  sc.add(new THREE.HemisphereLight('#ffffff', '#8a8a9a', .75)); const dl = new THREE.DirectionalLight('#ffffff', .55); dl.position.set(1, 3, 2); sc.add(dl);
  const shape = new THREE.Shape(); // arrow outline pointing along +Y
  [[0, 1], [.55, .25], [.2, .25], [.2, -1], [-.2, -1], [-.2, .25], [-.55, .25]].forEach(([x, y], i) => i ? shape.lineTo(x, y) : shape.moveTo(x, y)); shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: .18, bevelEnabled: true, bevelThickness: .04, bevelSize: .04, bevelSegments: 1 }); geo.translate(0, 0, -.09);
  geo.rotateX(-Math.PI / 2); // now points along -Z (forward)
  const g = new THREE.Group();
  g.add(new THREE.Mesh(geo, [new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#555555' }), new THREE.MeshLambertMaterial({ color: '#aab4c8', emissive: '#3c4048' })]));   // darker edges, so you can see which way it lies
  const hull = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#000000', side: THREE.BackSide })); hull.scale.setScalar(1.07); g.add(hull); // black outline
  g.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 20), new THREE.LineBasicMaterial({ color: '#000000' })));
  sc.add(g);
  const d = new THREE.Vector3(), nx = new THREE.Vector3(), ny = new THREE.Vector3(), nz = new THREE.Vector3(), mt = new THREE.Matrix4(), tq = new THREE.Quaternion(), info = document.getElementById('info');
  let top = 4, wait = 0, side = 1;
  const EXACT = 50, LEVEL = 220, TILT = .42;   // points right at the goal within EXACT metres, level beyond LEVEL; TILT: how far from above the level arrow is seen
  const lq = new THREE.Quaternion(), yq = new THREE.Quaternion(), tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), TILT), UP = new THREE.Vector3(0, 1, 0), HALF = new THREE.Quaternion(0, 0, 1, 0);
  return { draw() {
    const t = game.phase === 'game' && !game.paused && game.goal && game.goal(); if (!t) return;
    const W = renderer.domElement.clientWidth, S = Math.min(70, W * .12);
    if (--wait < 0) { wait = 20; const b = info.getBoundingClientRect(); top = b.height ? b.bottom + 2 : 4; } // sits just under the job line
    const gx = t.x - P.pos.x, gz = t.z - P.pos.z, racing = game.contest && game.contest.kind === 'race';
    cam.updateMatrixWorld(); d.set(t.x, t.y, t.z).applyMatrix4(cam.matrixWorldInverse);          // the goal as the camera sees it
    const H = renderer.domElement.clientHeight, dist = d.length() || 1, ty = (1 - 2 * (top + S / 2) / H) * Math.tan(cam.fov * Math.PI / 360), front = -d.z / dist;
    let sx = d.x, sy = d.y - ty * Math.abs(d.z);                                                  // on the screen: from the arrow to the goal
    if (d.z <= 0) side = d.x < 0 ? -1 : 1;
    else { if (Math.abs(d.x) > d.z * .4) side = d.x < 0 ? -1 : 1; sx = side * Math.hypot(d.x, d.z); sy = d.y; }                     // behind the camera: turn this way
    const sl = Math.hypot(sx, sy) || 1e-6, lean = front > 0 ? front * (.7 + .6 * (1 - Math.min(1, sl / dist / .12))) : front * .5; // tips into the screen, most when the goal is right behind the arrow
    nz.set(-sx / sl * Math.cos(lean), -sy / sl * Math.cos(lean), Math.sin(lean));                  // the arrow's tip is along -nz
    ny.set(0, 0, 1).addScaledVector(nz, -nz.z).normalize(); nx.crossVectors(ny, nz);               // its flat side faces the player
    tq.setFromRotationMatrix(mt.makeBasis(nx, ny, nz));
    const far = racing ? 0 : smooth(0, 1, smooth(EXACT, LEVEL, Math.hypot(gx, gz)));   // eased twice: soft at both ends, brisk where the arrow is seen end-on
    if (far > 0) lq.copy(tilt).multiply(yq.setFromAxisAngle(UP, Math.atan2(gx, gz) - game.camYaw));   // level: just the heading, as seen from behind the dragon
    // both faces look the same, so show the one that lets the arrow tip nose first instead of swinging round sideways
    const ref = far > 0 ? lq : g.quaternion; if (Math.abs(tq.dot(ref)) < Math.abs(yq.copy(tq).multiply(HALF).dot(ref))) tq.copy(yq);
    if (far > 0) tq.slerp(lq, far);
    g.quaternion.slerp(tq, .25);
    renderer.autoClear = false; renderer.clearDepth();
    renderer.setViewport((W - S) / 2, renderer.domElement.clientHeight - S - top, S, S); renderer.setScissor((W - S) / 2, renderer.domElement.clientHeight - S - top, S, S); renderer.setScissorTest(true);
    renderer.render(sc, ac);
    renderer.setScissorTest(false); renderer.setViewport(0, 0, W, renderer.domElement.clientHeight); renderer.autoClear = true;
  } };
})();
const questDone = q => (q.type === 'hunt' && q.have >= q.need) || (q.type === 'fetch' && q.got) || (q.type === 'beacon' && q.done) || (q.type === 'water' && q.done);
function reward(townName, msg) {
  const b = save.bonds[townName] = Math.min(4, (save.bonds[townName] || 0) + 1);
  S.food = Math.min(100, S.food + 30); if (S.stage < 2) S.growth += 30 * GROW.meal;
  ui.toast(`${msg} ${townName}: ${BOND_NAMES[b]}!`, 3.2); game.sound(523, .15); setTimeout(() => game.sound(659, .15), 150); setTimeout(() => game.sound(784, .25), 300);
  fx.emit(P.pos.clone().add(new V3(0, P.size * 1.5, 0)), ['#ff9ecb', '#ffd23f', '#ffffff'], 30, 4, .35, 1.2, 1); saveNow();
}
function talkTo(h) {
  if (h.boat) return boats.talk(h);
  h.state = 'talk'; const s = h.s, bond = save.bonds[s.name] || 0, q = save.quest;
  const bye = () => { h.state = 'idle'; h.t = 1; ui.close('ovTalk'); };
  const title = `${h.name} of ${s.name}`, bondTxt = 'Your bond with ' + s.name + ': ' + BOND_NAMES[bond];
  const opts = [];
  if (q && q.from === s.name && questDone(q)) {
    return ui.talk(title, bondTxt, q.type === 'fetch' ? `My ${q.item}! Thank you, dragon friend!` : 'You did it! Thank you so much!', [{ label: 'You\'re welcome!', fn: () => { if (q.type === 'fetch') P.carry = P.carry.filter(i => !i.quest); save.quest = null; bye(); reward(s.name, 'Job done!'); } }]);
  }
  let text;
  if (h.role === 'keeper' && s.shelter) { text = bond >= 2 ? 'Welcome back! The shelter is ready for you any time.' : `I look after the dragon shelter. Help ${s.name} and you can stay here.`; }
  else if (!q) {
    const nq = makeQuest(game, h); text = nq.text;
    opts.push({ label: 'I\'ll do it!', fn: () => { save.quest = nq; if (nq.type === 'ride') startRide(h, nq); bye(); ui.toast('New job! Check the orange ring on your map.', 2.5); saveNow(); } });
  } else text = LINES[Math.floor(Math.random() * LINES.length)] + (q.from !== s.name ? ' Looks like you\'re busy helping ' + q.from + '.' : '');
  if (bond >= 1 && (game.T - (s.snackT ?? -999)) > 120) opts.push({ label: 'Ask for a snack', fn: () => { s.snackT = game.T; feed(30, 20, 10, `${h.name} shares a snack!`, '#ffd23f'); bye(); } });
  const gift = P.carry.find(i => !i.quest);
  if (gift && bond < 2) opts.push({ label: `Give the ${gift.name.toLowerCase()}`, fn: () => { P.carry.splice(P.carry.indexOf(gift), 1); bye(); reward(s.name, `${h.name} loves the gift!`); } });
  if (q && (q.type !== 'ride')) opts.push({ label: 'Give up my job', fn: () => { if (q.type === 'fetch') P.carry = P.carry.filter(i => !i.quest); save.quest = null; bye(); ui.toast('Job cancelled', 1.5); } });
  opts.push({ label: opts.length ? 'Not now' : 'Bye!', fn: bye });
  ui.talk(title, bondTxt, text, opts);
}
function startRide(h, q) { game.rideHuman = h; h.state = 'ride'; humans.rider = h; ui.toast(`${h.name} climbs on your back! Take them to ${q.to}.`, 3); }
game.endRide = ok => { const h = game.rideHuman; if (!h) return; humans.rider = null; game.rideHuman = null; h.state = 'idle'; h.t = 3; if (ok) { const to = game.world.allSettlements().find(s => s.name === save.quest.to); h.x = P.pos.x + 1.5; h.z = P.pos.z; h.s = to; h.y = P.pos.y; } else { h.x = h.s.spots[0][0]; h.z = h.s.spots[0][1]; } if (!ok) save.quest = null; };
function checkRide() {
  const q = save.quest; if (!q || q.type !== 'ride' || !game.rideHuman) return;
  if (P.mode === 'ground' && Math.hypot(P.pos.x - q.tx, P.pos.z - q.tz) < q.tr + 25) { const from = q.from; game.endRide(true); save.quest = null; reward(from, 'What a ride!'); save.bonds[q.to] = Math.max(save.bonds[q.to] || 0, 1); }
}
game.lightBeacon = b => { b.lit = true; save.beacons = [...new Set([...(save.beacons || []), b.s.name])]; ui.toast(`The beacon of ${b.s.name} is burning bright!`, 3); const q = save.quest; if (q && q.type === 'beacon' && q.from === b.s.name) q.done = true; saveNow(); };
game.waterAt = (m, dir, range, inCone) => {
  const q = save.quest; if (q && q.type === 'water' && !q.done && Math.hypot(q.x - m.x, q.z - m.z) < range + 18) { q.done = true; ui.toast('The thirsty fields drink it all up!', 2.5); }
  if (Math.random() < .1) game.world.treeGrid.query(m.x + dir.x * range * .6, m.z + dir.z * range * .6, 5, t => {
    if (!['broad', 'jungle', 'palm', 'acacia', 'pine'].includes(t.type) || game.T - (t.watered || -99) < 30) return;
    t.watered = game.T; const a = Math.random() * TAU, x = t.x + Math.cos(a) * 2, z = t.z + Math.sin(a) * 2;
    const f = { x, y: game.world.heightAt(x, z) + .25, z, kind: 'fruit', color: '#ff4d5a', alive: true, t: 0 }; foodGrid.add(f); fx.emit(new V3(x, f.y + 1, z), ['#7fe07f', '#ffffff'], 10, 2, .3, .7);
    ui.toast('Water breath made the tree grow fruit!', 1.8); return false;
  });
};

// ---------- contests ----------
function openChallenge(rv) {
  const T = TERRITORY[rv.t.kind], ok = canChallenge(game, rv);
  if (!ok.ok) return ui.talk(`${rv.name}'s ${T.name.toLowerCase()}`, '', ok.why, [{ label: 'Okay', fn: () => ui.close('ovTalk') }]);
  const kinds = T.contests.filter(k => k !== 'highest' || game.A.canFly);
  ui.talk(`${rv.name}'s ${T.name.toLowerCase()}`, 'Win a contest and this nest spot is yours.', `${rv.name} puffs up proudly. "Think you can take my ${T.name.toLowerCase()}? Pick a contest!"`,
    [...kinds.map(k => ({ label: `${CONTEST_INFO[k].name}`, fn: () => { ui.close('ovTalk'); startContest(rv, k); } })), { label: 'Not now', fn: () => ui.close('ovTalk') }]);
}
function startContest(rv, kind) {
  game.contest = new Contest(game, rv, kind);
  ui.toast(CONTEST_INFO[kind].how, 4); game.sound(440, .2, 'square', .04);
}
game.contestOver = c => {
  const rv = c.rival; game.contest = null; if (rv.wild) return wild.over(c);
  if (c.win) {
    save.territories = [...new Set([...(save.territories || []), rv.t.id])];
    fx.emit(P.pos.clone().add(new V3(0, 2, 0)), ['#ffd23f', '#ffffff', '#ff9ecb'], 50, 6, .4, 1.4, 2);
    ui.talk('You won!', '', `${rv.name} bows its head and flies off to find a new home. The ${TERRITORY[rv.t.kind].name.toLowerCase()} is yours.`, [
      { label: 'Make it my nest', fn: () => { save.nest = { x: rv.t.x, y: rv.t.y, z: rv.t.z, kind: rv.t.kind }; placeNest(); ui.close('ovTalk'); ui.toast('Your new nest is ready!', 2.5); saveNow(); } },
      { label: 'Keep my old nest', fn: () => ui.close('ovTalk') }]);
    saveNow();
  } else { rv.cool = 20; ui.toast(`${rv.name} wins this time. Rest up and try again!`, 3); }
};

// ---------- camera ----------
const camTarget = new V3(), camWant = new V3(), FOG_SEA = new THREE.Color('#2f8fb8'), FOG_CITY = new THREE.Color('#2a86b4');
function updateCam(dt) {
  game.camYaw -= ctrl.look.dx * .011; game.camPitch = clamp(game.camPitch + ctrl.look.dy * .005, -.35, 1.2); if (ctrl.look.dx || ctrl.look.dy) game.lastLook = game.T;
  camTarget.set(P.pos.x, P.pos.y + 1.1 * P.size, P.pos.z);
  const ship = game.boats && game.boats.driving; if (ship) { camTarget.set(ship.x, ship.y + 14, ship.z); if (game.T - game.lastLook > 1.2) game.camYaw = angLerp(game.camYaw, ship.yaw, 1 - Math.exp(-dt * 1.5)); }
  const hs = Math.hypot(P.vel.x, P.vel.z);
  if (game.T - game.lastLook > .6 && hs > 1 && P.mode !== 'climb') game.camYaw = angLerp(game.camYaw, P.yaw, 1 - Math.exp(-dt * (P.mode === 'air' ? 3.2 : 2.2)));
  if (DR.rig) { // speed you can feel: the view widens and the dragon pulls ahead a little
    const rush = clamp((hs - 12) / 45, 0, 1); game.rush = lerp(game.rush || 0, rush, 1 - Math.exp(-dt * 2.5));
    const fov = 60 + 20 * game.rush; if (Math.abs(cam.fov - fov) > .05) { cam.fov = fov; cam.updateProjectionMatrix(); }
    if (P.sprint && hs > 14 && (game.dustT = (game.dustT || 0) - dt) < 0) { game.dustT = .035; const b = P.size * (Math.random() * 1.1 - .4), s = P.size * (Math.random() - .5) * .5; fx.emit(new V3(P.pos.x - Math.sin(P.yaw) * b + Math.cos(P.yaw) * s, P.pos.y + .1, P.pos.z - Math.cos(P.yaw) * b - Math.sin(P.yaw) * s), ['#d9cba9', '#efe6cf', '#ffffff'], 2, 1.6 + P.size * .5, .075 * P.size, .45, 3); }
  }
  const dist = 3 + P.size * 3.2 + (P.mode === 'air' ? 3 : 0) + (game.contest && game.contest.kind === 'highest' ? 4 : 0) + (ship ? 50 : 0);
  const cp = Math.cos(game.camPitch);
  camWant.set(camTarget.x - Math.sin(game.camYaw) * cp * dist, camTarget.y + Math.sin(game.camPitch) * dist, camTarget.z - Math.cos(game.camYaw) * cp * dist);
  const gh = game.world.heightAt(camWant.x, camWant.z) + .6; if (camWant.y < gh) camWant.y = gh;
  let up = camWant.y; for (const t of [.2, .4, .6, .8]) { const h = game.world.heightAt(lerp(camWant.x, camTarget.x, t), lerp(camWant.z, camTarget.z, t)) + .5; up = Math.max(up, (h - camTarget.y * t) / (1 - t)); } camWant.y = Math.min(up, camWant.y + dist);      // look over a hill that would hide the dragon
  if (!game.camInit) { cam.position.copy(camWant); game.camInit = true; } else cam.position.lerp(camWant, 1 - Math.exp(-dt * 11));
  cam.lookAt(camTarget); SEE.value = Math.max(0, cam.position.distanceTo(camTarget) - P.size * .8);
}

// ---------- per-frame world logic ----------
let saveT = 0, bTimer = 0, flash = 0, perfT = 0, perfN = 0, perfSum = 0;
function stepGame(dt) {
  const w = game.world;
  game.dayT += dt / 720; // 12 minute days
  boats.update(dt);
  if (!S.dead) {
    // falling fast, move in small steps so the dragon lands on roofs and ledges instead of dropping through them
    const press = ctrl.jumpPressed, steps = P.mode === 'air' ? clamp(Math.ceil(-P.vel.y * dt / .4), 1, 12) : 1;
    for (let i = 0; i < steps; i++) { game.player.update(dt / steps); ctrl.jumpPressed = false; }
    ctrl.jumpPressed = press;
    bTimer -= dt; if (bTimer <= 0) { bTimer = .3; const nb = w.biomeAt(P.pos.x, P.pos.z); if (nb !== game.curBiome) { game.curBiome = nb; const c = game.player.comfort(P.mode === 'swim' ? 'ocean' : nb); if (c === 'harsh') ui.toast(`Not comfy for your ${partOf(save.design, 'cover').name.toLowerCase()}. You'll get hungry faster here.`, 3.2); } }
    game.player.survival(dt);
    if (ctrl.grabPressed && !game.paused) { const t = game.target || game.findTarget(); if (t) t.act(); else ui.toast('Nothing to grab here', 1.2); }   // exactly what has the line around it
    game.target = game.phase === 'game' && !game.inside ? game.findTarget() : null;
    DR.breathing = !!(ctrl.tBreath || keys.KeyF); if (DR.breathing) game.player.breath(dt);
    const hs = Math.hypot(P.vel.x, P.vel.z);
    const diving = DR.rig && P.mode === 'air' && P.wings && (P.diving && P.vel.y < -2 || P.vel.y < -9 && P.vel.y < -hs * .3 && (!ctrl.jumpHeld || ctrl.tjs.y < -.3 || keys.ArrowDown)); // falling steeply: a nosedive
    DR.cruise = game.A.fly * STAGES[S.stage].speed;
    { const gap = P.pos.y - Math.max(game.player.groundAt(P.pos.x, P.pos.y, P.pos.z), game.world.waterAt(P.pos.x, P.pos.z)), tti = gap / Math.max(4, -P.vel.y), k = clamp((1.25 - tti) / .95, 0, 1) * clamp((P.size * 14 - gap) / (P.size * 4), 0, 1); // by time left before touching down
      DR.landNear = P.mode === 'air' && P.vel.y < -4 ? k * k * (3 - 2 * k) : 0; }      // diving toward the ground: get the front feet ready
    const am = game.contest && game.contest.kind === 'roar' ? 'roar' : diving ? 'dive' : P.mode === 'air' ? (!P.wings ? (DR.rig ? 'leap' : 'air') : game.A.canFly && ctrl.jumpHeld ? 'flap' : P.vel.y < 0 ? 'glide' : 'air') : P.mode;
    animDragon(DR, dt, am, P.mode === 'swim' ? hs / 2 : P.mode === 'climb' ? Math.abs(P.climbV || 0) : hs, false, P.size / SIZE_K);
    let pitch = 0, roll = 0; const airPitch = DR.rig && P.mode === 'air'; DR.back = P.mode === 'climb' ? P.climbV < 0 : P.back; DR.sprint = P.sprint || hs > game.A.walk * STAGES[S.stage].speed * 1.35; DR.want = P.mode === 'climb' ? 0 : P.turnLeft;
    if (DR.rig && P.mode === 'air') pitch = clamp(Math.atan2(-P.vel.y, Math.max(hs, 6)) * (diving ? 1 : P.wings ? .8 : .4), -.55, 1.25) * (1 - .78 * (DR.landNear || 0)); // pulls up out of a dive just before touching down // nose follows the flight path, down to a steep dive
    else if (P.mode === 'ground' && DR.rig && Math.abs(P.pos.y - w.heightAt(P.pos.x, P.pos.z)) < .3) { // stand along the slope of the hill
      const r = P.size * .7, sx = Math.sin(P.yaw) * r, cz = Math.cos(P.yaw) * r, h = (x, z) => w.heightAt(P.pos.x + x, P.pos.z + z);
      pitch = clamp(-Math.atan2(h(sx, cz) - h(-sx, -cz), 2 * r), -.6, .6); roll = clamp(Math.atan2(h(cz * .5, -sx * .5) - h(-cz * .5, sx * .5), r), -.35, .35);
    }
    DR.roll = lerp(DR.roll || 0, roll, 1 - Math.exp(-dt * 6));
    if (P.mode === 'air' && !airPitch) pitch = clamp(-P.vel.y * .05, -.5, .5); else if (P.mode === 'swim') pitch = clamp(-P.vel.y * .12, -.7, .7); else if (P.mode === 'climb') pitch = -1.25;
    DR.g.rotation.set(lerp(DR.g.rotation.x, pitch, 1 - Math.exp(-dt * 6)), P.yaw, (DR.bank || 0) + DR.roll); // bank: leans into turns
    DR.g.position.copy(P.pos);
    if (P.mode === 'climb') { DR.g.position.x += Math.sin(P.yaw) * .55 * P.size; DR.g.position.z += Math.cos(P.yaw) * .55 * P.size; }
    DR.g.scale.setScalar(P.size);
    // nest: store treasures
    const n = save.nest; if (P.carry.some(i => !i.quest) && Math.hypot(P.pos.x - n.x, P.pos.z - n.z) < 4 && Math.abs(P.pos.y - n.y) < 3) { const t = P.carry.filter(i => !i.quest); save.stored = [...(save.stored || []), ...t]; P.carry = P.carry.filter(i => i.quest); ui.toast(`Stored ${t.length} treasure${t.length > 1 ? 's' : ''} at your nest. They're safe here!`, 2.5); saveNow(); }
    // breath power places
    for (const o of shrineObjs) {
      o.m.rotation.y += dt; o.m.position.y = o.s.y + Math.sin(game.T * 2) * .4;
      const have = save.powers.includes(o.k); o.m.visible = !have;
      if (!have && P.pos.distanceTo(o.m.position) < o.s.r + P.size * 2) { save.powers.push(o.k); save.power = o.k; fx.emit(o.m.position, POWERS[o.k].color, 60, 7, .5, 1.5, 1); game.sound(392, .2); setTimeout(() => game.sound(587, .2), 150); setTimeout(() => game.sound(784, .3), 300); ui.toast(`You earned ${POWERS[o.k].name.toUpperCase()} breath! Use the ⇄ button to switch breaths.`, 4.5); saveNow(); }
      else if (!have && Math.random() < dt * 6 && P.pos.distanceTo(o.m.position) < 300) fx.emit(o.m.position, POWERS[o.k].color, 1, 1.5, .5, 1);
    }
    checkRide();
    if (game.tip && Math.hypot(game.tip.x - P.pos.x, game.tip.z - P.pos.z) < 26) { save.visited = [...new Set([...(save.visited || []), game.tip.id])]; game.tip = null; ui.toast('You found the secret place!', 2.5); game.sound(784, .25); }
    if (game.interiors && !game.rideHuman) game.interiors.check(P, dt);
  } else { game.target = null; S.deadT += dt; DR.g.scale.setScalar(Math.max(.001, P.size * (1 - S.deadT / 1.4))); if (S.deadT > 1.4) DR.g.visible = false; }
  if (!S.dead) DR.g.visible = true;
  OUT.begin(scene, game.target && game.target.o); if (OUT.obj === nestGroup) OUT.object(nestGroup);
  if (game.contest) game.contest.update(dt);
  terrain.update(cam.position);
  if (game.grass) game.grass.update(P.pos, game.paused ? 0 : dt);
  humans.update(dt); critters.update(dt); if (game.settle) animateMills(game.settle, game.T); pickups.update(dt); rivals.update(dt); wild.update(dt); pets.update(dt); unicorns.update(dt);
  // lit beacons
  for (const b of game.beacons) if (b.lit && Math.random() < dt * 20 && Math.hypot(b.x - P.pos.x, b.z - P.pos.z) < 400) fx.emit(new V3(b.x, b.y, b.z), ['#ff5a14', '#ffb03a', '#ffe27a'], 1, 1, 1.2, 1, -3);
  // mist over waterfalls and rapids
  for (const m of game.mists) { const d = Math.hypot(P.pos.x - m.x, P.pos.z - m.z); if (d < 320 && Math.random() < dt * (1.2 + m.s * 1.3)) fx.emit(new V3(m.x + (Math.random() - .5) * 6, m.y + Math.random() * 2, m.z + (Math.random() - .5) * 6), ['#f4fbff', '#e6f2f6'], 1, .8, 2.5 + m.s, 1.8, -.35, null, 1.8, .22); }
  // volcano smoke
  for (const v of w.sites.volcanoes) if (Math.random() < dt * 5 && Math.hypot(P.pos.x - v.x, P.pos.z - v.z) < 700) fx.emit(new V3(v.x + (Math.random() - .5) * 20, v.lavaY + 6, v.z + (Math.random() - .5) * 20), ['#8a8a8a', '#b0a8a0'], 1, 1, 5, 5, -1.2, new V3(0, 4, 0), 2.5);
  // clouds drift
  if (clouds.shapes) { const d = clouds.dummy || (clouds.dummy = new THREE.Object3D()); clouds.shapes.forEach(m => m.count = 0); for (const c of clouds.list) { c.x += dt * 1.5; if (c.x > w.half) c.x = -w.half; const m = clouds.shapes[c.shape]; d.position.set(c.x, c.y, c.z); d.rotation.set(0, c.yaw, 0); d.scale.set(c.s, c.s * c.flat, c.s); d.updateMatrix(); m.setMatrixAt(m.count++, d.matrix); } clouds.shapes.forEach(m => m.instanceMatrix.needsUpdate = true); }
  else { const d = clouds.dummy || (clouds.dummy = new THREE.Object3D()); let i = 0; for (const c of clouds.list) { c.x += dt * 1.5; if (c.x > w.half) c.x = -w.half; for (const [ox, oy, oz, s] of c.puffs) { d.position.set(c.x + ox, c.y + oy, c.z + oz); d.scale.set(s, s * .6, s); d.updateMatrix(); clouds.mesh.setMatrixAt(i++, d.matrix); } } clouds.mesh.instanceMatrix.needsUpdate = true; }
  whirl.rotation.z += dt * 1.5;
  stormMat.map.offset.y += dt * .8; stormMat.opacity = clamp((Math.hypot(P.pos.x, P.pos.z) - (WORLD.stormRadius - 300)) / 250, .05, .85);
  // weather
  const ls = w.sites.shrines.lightning, inStorm = 1 - smooth(ls.stormR * .6, ls.stormR, Math.hypot(P.pos.x - ls.x, P.pos.z - ls.z));
  const b = game.curBiome, wet = Math.sin(game.T * .012 + w.seed) > .35;
  if (P.pos.y > 280) weather.set(weather.kind, 0);                         // above the clouds it is always clear
  else if (inStorm > .05) weather.set(0, inStorm);
  else if (['tundra', 'glacier', 'taiga'].includes(b) || (b === 'alpine' && P.pos.y > 110)) weather.set(1, wet ? .9 : .35);
  else if (['jungle', 'swamp'].includes(b)) weather.set(0, wet ? .8 : 0);
  else if (b === 'forest' || b === 'meadow') weather.set(0, wet ? .5 : 0);
  else if (b === 'desert') weather.set(2, wet ? .6 : 0);
  else weather.set(weather.kind, 0);
  if (inStorm > .3 && Math.random() < dt * .5) { flash = 1; } // thunder sound removed until we have a real recording
  flash = Math.max(0, flash - dt * 4);
  // save now and then
  saveT -= dt; if (saveT <= 0) { saveT = 8; saveNow(); }
  return inStorm;
}

// ---------- main loop ----------
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  game.T += dt; if (ctrl.jumpHeld) ctrl.holdT += dt;
  const pxScale = innerHeight * pr * .866;
  if (game.phase === 'custom') {
    DR.g.rotation.y += dt * .45; animDragon(DR, dt, 'show', 0, true, 1);
    const near = DR.rig ? .74 : 1; if (innerWidth > innerHeight) cam.position.set(0, 2.2 * near, 5.4 * near); else cam.position.set(0, 2.6 * near, 6.6 * near); cam.lookAt(0, DR.rig ? .95 : .8, 0);
    cFx.update(dt, pxScale); renderer.render(cScene, cam);
  } else if (game.phase === 'game') {
    let storm = 0;
    if (game.inside) { game.target = null;   // inside a building or a tunnel: first person, only that place is drawn
      if (!game.paused) game.inside.update(dt, ctrl, keys);
      if (game.inside) { game.inside.render(renderer, cam); ui.update(dt); input.endFrame(); return; }
    }
    if (!game.paused) storm = stepGame(dt);
    updateCam(dt);
    const fogC = sky.update(game.dayT % 1, cam, storm);
    const uw = cam.position.y < game.world.waterAt(cam.position.x, cam.position.z) - .1;
    const cn = uw ? city.near(cam.position) : 0; scene.fog.color.copy(uw ? FOG_SEA : fogC); if (cn) scene.fog.color.lerp(FOG_CITY, cn); if (flash > 0) scene.fog.color.lerp(new THREE.Color('#ffffff'), flash * .5);
    const up = Math.max(0, cam.position.y - 150), far = Q.view + 500 + up * 3;  // the higher you fly, the more of the world you see
    if (Math.abs(cam.far - far) > 20) { cam.far = far; cam.updateProjectionMatrix(); }
    scene.fog.near = uw ? 2 : Q.fog * .12 + up * .9; scene.fog.far = uw ? 62 + 118 * cn : Q.fog * 1.1 * (1 - storm * .5) + up * 2.4; scene.background.copy(scene.fog.color); sky.dome.visible = !uw;
    city.update(dt, cam.position); flats.update(cam.position, sky);
    terrain.waterMat.update(game.paused ? 0 : dt, scene.fog, uw ? null : sky);
    if (!game.paused) { fx.update(dt, pxScale); weather.update(dt, cam, game.T, pxScale); }
    ui.update(dt);
    if ((game.townT = (game.townT || 0) - dt) <= 0 && game.townMeshes) { game.townT = .4; const far = scene.fog.far * 1.05; for (const t of game.townMeshes) t.m.visible = t.c.distanceTo(cam.position) < far + t.r; } // towns hidden in the fog are not drawn
    // keep frame rate smooth: lower resolution a little if the device struggles (before drawing: changing it wipes the picture)
    perfSum += dt; perfN++; perfT += dt;
    if (perfT > 2) { const avg = perfSum / perfN; const maxPr = Math.min(window.devicePixelRatio || 1, Q.pixelRatio); if (avg > 1 / 40 && pr > .6) { pr = Math.max(.6, pr - .1); renderer.setPixelRatio(pr); } else if (avg < 1 / 57 && pr < maxPr) { pr = Math.min(maxPr, pr + .05); renderer.setPixelRatio(pr); } perfT = perfSum = perfN = 0; }
    renderer.render(scene, cam);
    goalArrow.draw();
  }
  input.endFrame();
}

// ---------- boot ----------
(async () => {
  await loadAssets();
  game.startCustomizer();
  ui.loading(false);
  requestAnimationFrame(frame);
})();
