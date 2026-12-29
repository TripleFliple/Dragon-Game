// Builds cities, fortresses, villages and sky cities from the world sites.
// Each settlement becomes ONE merged mesh (one draw call) plus colliders the
// dragon can bump into and land on, plus the humans who live there.

import { caveMouth } from './caves.js';
import { TAU, rng, personName } from './core.js';
import { WORLD } from './config.js';
import { dressUp } from './wardrobe.js';
import { mergePieces, propModels, variantsOf } from './models.js';
import { IslandSolid } from './islands.js';
const THREE = window.THREE;

const WALLS = ['#efe6d2', '#e8dcc0', '#d9cbb0', '#f3efe6', '#e6d6bf'];
const STONE = ['#a79f93', '#9a9286', '#b3ab9e'];
// which house designs each kind of place builds (cottage variants: 0 tudor, 1 stone cottage, 2 log house, 3 white plaster, 4 chapel, 5 windmill, 6 smithy)
const HOUSE_POOL = { city: [0, 0, 3, 1], village: [2, 2, 1, 3], fort: [1, 1, 0], sky: [3, 3, 0] };
const ROOFS = ['#b5523b', '#c66a3d', '#5a6f8f', '#7a5a45', '#8a3f3f', '#4f7a6a'];
const SKYW = ['#fff3e0', '#fbe9f3', '#e9f2ff', '#f0fff4'];
const SKYR = ['#ff8fab', '#7ab8ff', '#ffd166', '#b39ddb', '#8fe3c8'];
const SHIRTS = ['#c0392b', '#2e86c1', '#27ae60', '#8e44ad', '#d68910', '#16a085', '#e67e22', '#5d6d7e', '#f1c40f', '#a93226'];
const SKIN = ['#f5d0b5', '#e0ac8a', '#c68863', '#8d5a3b', '#f2c6a0', '#a8714f'];
const HAIR = ['#2b1d14', '#5a3a22', '#c9a36b', '#8a4a2a', '#1a1a1a', '#d8d0c0'];

let gableGeo = null;
function gable() {
  if (gableGeo) return gableGeo;
  // unit gable roof: x -.5..+.5 (length), z -.5..+.5 (width), y 0..1
  const p = [-.5, 0, -.5, -.5, 1, 0, .5, 1, 0, -.5, 0, -.5, .5, 1, 0, .5, 0, -.5, -.5, 0, .5, .5, 1, 0, -.5, 1, 0, -.5, 0, .5, .5, 0, .5, .5, 1, 0, -.5, 0, -.5, -.5, 0, .5, -.5, 1, 0, .5, 0, -.5, .5, 1, 0, .5, 0, .5];
  gableGeo = new THREE.BufferGeometry(); gableGeo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); gableGeo.computeVertexNormals();
  return gableGeo;
}
const box = () => new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0);
const cylU = (seg = 10) => new THREE.CylinderGeometry(1, 1, 1, seg).translate(0, .5, 0);
const coneU = (seg = 10) => new THREE.ConeGeometry(1, 1, seg).translate(0, .5, 0);

export function buildSettlements(world, scene, colliders) {
  colliders.islands = [];   // floating islands, solid in the exact shape of their models
  const out = { meshes: [], humans: [], beacons: [], shelters: [], all: [], mills: [], falls: [], portals: [] };
  // floating islands: calm the bright lime grass of the island models a little (once per material), to sit with the graded ground
  if (propModels.island) for (const v of variantsOf(propModels.island)) for (const part of v.parts) { const m = part.mat; if (m && m.color && !m.userData.graded) { m.color.multiply(new THREE.Color(.9, .8, .76)); m.userData.graded = true;
      // grass on top gets soft patches of light and dark, so it isn't one flat colour up close
      m.onBeforeCompile = sh => {
        sh.vertexShader = 'varying vec3 vIP; varying float vUp;\n' + sh.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n vIP = (modelMatrix * vec4(transformed, 1.0)).xyz; vUp = normalize(mat3(modelMatrix) * objectNormal).y;');
        sh.fragmentShader = 'varying vec3 vIP; varying float vUp;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
          { vec2 q = vIP.xz; float n = sin(q.x * .31 + sin(q.y * .23) * 2.) * sin(q.y * .27 + sin(q.x * .19) * 2.) * .5 + sin(q.x * 1.7 + q.y * 1.3) * sin(q.y * 1.9 - q.x * .7) * .25;
            float up = smoothstep(.55, .85, vUp); diffuseColor.rgb *= mix(1.0, .9 + .14 * n, up); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.04, 1.0, .9), up * smoothstep(.2, .6, n) * .5); }`);
      };
    } }
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true }); mat.extensions = { derivatives: true };
  // castles, walls and towers: stone blocks drawn in the shader (rows with mortar, each block a little different)
  mat.onBeforeCompile = sh => {
    sh.vertexShader = 'varying vec3 vWP; varying vec3 vWN;\n' + sh.vertexShader.replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
      vWP = (modelMatrix * vec4(transformed, 1.0)).xyz; vWN = normalize(mat3(modelMatrix) * objectNormal);`);
    sh.fragmentShader = 'varying vec3 vWP; varying vec3 vWN;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      {
        vec3 n = normalize(vWN); vec2 q;
        if (abs(n.y) > 0.7) q = vWP.xz * vec2(0.8, 1.6);
        else { q = vec2((abs(n.x) > abs(n.z) ? vWP.z : vWP.x) * 0.8, vWP.y * 1.6); }   // project along the main axis: steady blocks on round towers too
        float row = floor(q.y); q.x += mod(row, 2.0) * 0.5;
        vec2 cell = floor(q), f = fract(q);
        float h = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
        float edge = min(min(f.x, 1.0 - f.x) * 1.25, min(f.y, 1.0 - f.y) * 0.62);
        float mortar = smoothstep(0.02, 0.07, edge);
        // stone blocks on grey stone; coloured things (wood, cloth, goods) keep only a soft grain; sloped roofs keep their tiles
        vec3 c0 = diffuseColor.rgb; float mx = max(c0.r, max(c0.g, c0.b)), mn = min(c0.r, min(c0.g, c0.b)), sat = (mx - mn) / max(mx, 0.001);
        float slope = smoothstep(0.3, 0.5, abs(n.y)) * (1.0 - smoothstep(0.9, 0.98, abs(n.y)));
        float k = max(1.0 - smoothstep(0.16, 0.34, sat), slope);
        float grain = 0.94 + 0.06 * sin(q.y * 9.0 + sin(q.x * 2.3) * 1.5);
        float far = clamp(fwidth(q.y) * 1.4 - 0.45, 0.0, 1.0);                                        // (rows only: on round towers the across-direction turns, which would fool it)                                  // far away the blocks blend to an even tone: no shimmering stripes
        diffuseColor.rgb *= mix(mix(grain, (0.86 + 0.22 * h) * (0.62 + 0.38 * mortar), k), mix(0.97, 0.8, k), far);
      }`);
  };
  const BOX = box(), CYL = cylU(), CYL6 = cylU(6), CONE = coneU(), GAB = gable();
  // paths painted into the ground colours (dark earth in villages, grey under city cobbles)
  const V = world.V, cellW = world.cell, C = world.C;
  const paintPath = (x0, z0, x1, z1, width, col) => {
    const ex = x1 - x0, ez = z1 - z0, l2 = ex * ex + ez * ez + 1e-6, pad = width + cellW;
    const ia = Math.max(0, Math.floor((Math.min(x0, x1) - pad + world.half) / cellW)), ib = Math.min(V - 1, Math.ceil((Math.max(x0, x1) + pad + world.half) / cellW));
    const ja = Math.max(0, Math.floor((Math.min(z0, z1) - pad + world.half) / cellW)), jb = Math.min(V - 1, Math.ceil((Math.max(z0, z1) + pad + world.half) / cellW));
    for (let j = ja; j <= jb; j++) for (let i = ia; i <= ib; i++) {
      const px = i * cellW - world.half, pz = j * cellW - world.half, t = Math.max(0, Math.min(1, ((px - x0) * ex + (pz - z0) * ez) / l2));
      const d = Math.hypot(px - x0 - ex * t, pz - z0 - ez * t), k = Math.max(0, Math.min(1, (width / 2 + cellW * .6 - d) / (cellW * .8))) * .85;
      if (k <= 0) continue; const n = j * V + i;
      for (let c = 0; c < 3; c++) C[n * 3 + c] += (col[c] - C[n * 3 + c]) * k;
      if (world.road) world.road[n] = 1;
    }
  };
  const DIRT = [98, 86, 68], CITYGROUND = [108, 103, 96];   // ground colours are stored 0-255
  const streets = []; // cobble strips: [x0, z0, x1, z1, width]
  const SAFE = WORLD.stormRadius - 75;                                  // the storm starts pushing 60 inside its wall: islands stay within this
  // no mountain top may poke through a floating island: lift the island until its grass is clear
  const lift = (x, z, R, y) => { for (let q = 0; q < 48; q++) { const a = q / 16 * TAU, e = R * (.35 + .4 * Math.floor(q / 16)); y = Math.max(y, world.heightAt(x + Math.cos(a) * e, z + Math.sin(a) * e) + R * .8); } return y; };
  for (const s of world.sites.sky) if (!s.great) s.y = lift(s.x, s.z, s.r, s.y);
  // the cloud isle: nudged aside if a sky city took its place, and kept out of the storm
  for (const t of world.sites.territories) if (t.island) {
    const x0 = t.x, z0 = t.z, ok = () => Math.hypot(t.x, t.z) < SAFE - 20 && world.sites.sky.every(s => Math.hypot(s.x - t.x, s.z - t.z) > s.r + (s.great ? 60 : 95));
    for (let d = 0; d < 700 && !ok(); d += 40) for (let q = 0; q < 12 && !ok(); q++) { t.x = x0 + Math.cos(q / 12 * TAU) * d; t.z = z0 + Math.sin(q / 12 * TAU) * d; }
    t.y = lift(t.x, t.z, 16, t.y);
  }
  for (const s of world.allSettlements()) {
    const r = rng(Math.floor(s.x * 13 + s.z * 7) ^ world.seed), P = [];
    const cs = Math.cos(s.rot), sn = Math.sin(s.rot);
    const W = (lx, lz) => [s.x + lx * cs + lz * sn, s.z - lx * sn + lz * cs];
    const dome = (d, R) => .06 * R * Math.max(0, 1 - (d / R) ** 2);   // island tops rise gently toward the middle
    let isl = null;                                                   // this sky city's own island, once it is placed
    const ground = (x, z) => s.great ? s.y : isl ? isl.under(x, z, 3) : s.kind === 'sky' ? s.y + dome(Math.hypot(x - s.x, z - s.z), s.r) : Math.max(world.heightAt(x, z), 0.2);
    // add an oriented box piece + collider. local pos, size, yaw
    const addBox = (lx, lz, w, d, h, color, yaw = 0, y0 = null, solid = true, roofColor = null, roofH = 0) => {
      const [x, z] = W(lx, lz), g = y0 ?? ground(x, z) - .3;
      P.push({ g: BOX, c: color, p: [x, g, z], r: [0, s.rot + yaw, 0], s: [w, h + .3, d] });
      if (roofColor) P.push({ g: GAB, c: roofColor, p: [x, g + h + .3, z], r: [0, s.rot + yaw, 0], s: [w + .8, roofH, d + .8] });
      if (solid) colliders.add({ x, z, ang: s.rot + yaw, hx: w / 2, hz: d / 2, bottom: g, top: g + h + .3 + roofH * .55, s });
      return g;
    };
    // a market stall: posts, a wooden counter with goods, and a striped cloth awning that slopes to the front
    const addStall = (lx, lz, yaw, cloth, k) => {
      const [x, z] = W(lx, lz), g = ground(x, z) - .1, th = s.rot + yaw, c = Math.cos(th), sn2 = Math.sin(th);
      const at = (u, v) => [x + u * c + v * sn2, z - u * sn2 + v * c];
      const WOOD = '#8a6440', DARKW = '#6b4a32';
      for (const [u, v, h] of [[-1.45, .95, 2.58], [1.45, .95, 2.58], [-1.45, -1.05, 2.58], [1.45, -1.05, 2.58]]) { const [px, pz] = at(u, v); P.push({ g: CYL6, c: DARKW, p: [px, g, pz], s: [.08, h, .08] }); }
      { const [px, pz] = at(0, .7); P.push({ g: BOX, c: WOOD, p: [px, g, pz], r: [0, th, 0], s: [2.9, .95, .7] }); P.push({ g: BOX, c: '#a8835a', p: [px, g + .95, pz], r: [0, th, 0], s: [3.1, .08, .85] }); }
      { const [px, pz] = at(0, -.05); P.push({ g: BOX, c: cloth, p: [px, g + 2.55, pz], r: [0, th, 0], s: [3.3, .07, 2.5] }); P.push({ g: GAB, c: cloth, p: [px, g + 2.62, pz], r: [0, th, 0], s: [3.3, .45, 2.5] }); }
      for (const u of [-1.1, 0, 1.1]) { const [px, pz] = at(u, -.05); P.push({ g: BOX, c: '#f4ede0', p: [px, g + 2.6, pz], r: [0, th, 0], s: [.45, .06, 2.52] }); }        // stripes
      for (let i = 0; i < 6; i++) { const [px, pz] = at(-1.55 + i * .62, 1.22); P.push({ g: BOX, c: i % 2 ? '#f4ede0' : cloth, p: [px, g + 2.25, pz], r: [0, th, 0], s: [.62, .32, .04] }); }   // scalloped front edge
      const goods = [['#c0392b', '#d35400', '#e67e22'], ['#7cb342', '#c0ca33', '#9ccc65'], ['#8e5a2b', '#b07a3a', '#d4a24c'], ['#e8d9b0', '#d9c49a', '#c9b07a']][k % 4];
      for (let i = 0; i < 6; i++) { const [px, pz] = at(-1.15 + i * .46, .62 + (i % 2) * .14); P.push({ g: BOX, c: goods[i % 3], p: [px, g + 1.03, pz], r: [0, th + i, 0], s: [.26, .2, .26] }); }
      { const [px, pz] = at(1.75, .2); P.push({ g: CYL, c: '#7a5634', p: [px, g, pz], s: [.32, .8, .32] }); }                                   // a barrel at the side
      { const [px, pz] = at(-1.8, .0); P.push({ g: BOX, c: '#9a7448', p: [px, g, pz], r: [0, th + .4, 0], s: [.6, .5, .6] }); }                // a crate
      colliders.add({ x, z, ang: th, hx: 1.55, hz: 1.25, bottom: g, top: g + 2.7, s });
    };
    // battlements: a row of stone teeth along both edges of a wall top (wall centre x,z, turned th, length w, depth d)
    const crenellate = (x, z, th, w, d, top, color) => {
      const c = Math.cos(th), sn2 = Math.sin(th), n = Math.max(2, Math.floor(w / 2.2));
      for (let i = 0; i < n; i++) { const t = -w / 2 + (i + .5) * w / n; for (const o of [-d / 2 + .28, d / 2 - .28]) P.push({ g: BOX, c: color, p: [x + t * c + o * sn2, top, z - t * sn2 + o * c], r: [0, th, 0], s: [w / n * .55, 1.15, .55] }); }
    };
    const DARK = '#2b2622';
    const shade = (hex, k) => '#' + [1, 3, 5].map(i => Math.round(Math.min(255, parseInt(hex.slice(i, i + 2), 16) * k)).toString(16).padStart(2, '0')).join('');
    // castle wall detail: a sloping stone footing, buttresses, a band under the battlements, slits on the outside, now and then a banner
    const wallDetail = (x, z, th, len, d, g, h, color, banner = null) => {
      const c = Math.cos(th), sn2 = Math.sin(th), dk = shade(color, .82), lt = shade(color, 1.08);
      const at = (t, o) => [x + t * c + o * sn2, z - t * sn2 + o * c];
      P.push({ g: BOX, c: dk, p: [x, g - .2, z], r: [0, th, 0], s: [len + .2, 1.7, d + 1.0] });                     // footing
      P.push({ g: BOX, c: lt, p: [x, g + h - .7, z], r: [0, th, 0], s: [len + .1, .45, d + .45] });                  // band under the battlements
      const nb = Math.max(1, Math.round(len / 6.5));
      for (let i = 1; i < nb; i++) { const t = -len / 2 + i * len / nb; for (const o of [-1, 1]) { const [px, pz] = at(t, o * (d / 2 + .25)); P.push({ g: BOX, c: dk, p: [px, g, pz], r: [0, th, 0], s: [1.0, h - 1.0, .55] }); } }   // buttresses both sides
      for (let i = 0; i < nb; i++) { const t = -len / 2 + (i + .5) * len / nb; const [px, pz] = at(t, -(d / 2 + .02)); P.push({ g: BOX, c: DARK, p: [px, g + h * .55, pz], r: [0, th, 0], s: [.22, 1.4, .08] }); }     // arrow slits
      if (banner) for (const t of [-len / 4, len / 4]) { const [px, pz] = at(t, -(d / 2 + .08)); P.push({ g: BOX, c: banner, p: [px, g + h - 4.2, pz], r: [0, th, 0], s: [1.3, 3.4, .06] }); P.push({ g: BOX, c: '#e8c45a', p: [px, g + h - 2.3, pz], r: [0, th, 0], s: [1.5, .16, .1] }); }
    };
    const addTower = (lx, lz, rad, h, color, roof, y0 = null) => {
      const [x, z] = W(lx, lz), g = y0 ?? ground(x, z) - .5, top = g + h + .5;
      P.push({ g: CYL, c: color, p: [x, g, z], s: [rad, h + .5, rad] });
      P.push({ g: CYL, c: color, p: [x, top - .9, z], s: [rad * 1.13, 1.5, rad * 1.13] });              // corbelled ring at the top
      const nm = Math.round(rad * 2.2) + 5;                                                            // merlons round the parapet
      for (let k = 0; k < nm; k++) { const a = k / nm * TAU; P.push({ g: BOX, c: color, p: [x + Math.cos(a) * rad * 1.05, top + .55, z + Math.sin(a) * rad * 1.05], r: [0, -a, 0], s: [.45, 1.05, rad * TAU / nm * .5] }); }
      for (let yy = g + 3; yy < top - 3; yy += 4.5) for (let k = 0; k < 3; k++) { const a = k / 3 * TAU + yy * .7; P.push({ g: BOX, c: DARK, p: [x + Math.cos(a) * rad * .99, yy, z + Math.sin(a) * rad * .99], r: [0, -a, 0], s: [.2, 1.3, .1] }); } // arrow slits
      if (roof) {
        P.push({ g: CONE, c: roof, p: [x, top + .1, z], s: [rad * 1.02, rad * 2.6, rad * 1.02] });
        P.push({ g: CYL6, c: '#5a4a3a', p: [x, top + rad * 2.6, z], s: [.08, 1.6, .08] });
      }
      colliders.add({ x, z, r: rad, bottom: g, top: g + h + .5 + (roof ? rad * 1.2 : 0), s });
      return [x, g + h + .5, z];
    };
    const houses = [], spots = [], cottages = [];
    // floating island model (lip at y, radius R), solid in the shape of the model
    const addIsland = (x, z, y, R, vi, rot) => placeIsland(scene, out, colliders, x, y, z, R, vi, rot);
    // a cottage at a world point (islets have their own height)
    const addCottageAt = (x, z, y, yaw, w, d) => {
      const cm = propModels.cottage; if (!cm) return;
      const vs = variantsOf(cm), pool = HOUSE_POOL.sky.filter(i => i < vs.length), v = pool.length ? pool[Math.floor(Math.abs(Math.sin(x * 12.9898 + z * 78.233)) * 1e4) % pool.length] : 0, sz0 = vs[v].size, sx = w / sz0.x, szz = d / sz0.z, sy = (sx + szz) / 2;
      cottages.push({ x, y, z, yaw, sx, sy, sz: szz, v });
      colliders.add({ x, z, ang: yaw, hx: w / 2, hz: d / 2, bottom: y, top: y + sz0.y * sy * .62, s });
      houses.push([x + Math.sin(yaw) * (d / 2 + 1.6), z + Math.cos(yaw) * (d / 2 + 1.6)]);
    };
    const addTreeAt = (x, z, y, rr) => {
      const tm = propModels.broad; if (!tm) return; const v = variantsOf(tm)[Math.floor(rr() * 3) % variantsOf(tm).length], sc = rr.range(.9, 1.3), rot = rr() * TAU;
      for (const part of v.parts) { const m = new THREE.Mesh(part.geo, part.mat); m.position.set(x, y - .15, z); m.rotation.y = rot; m.scale.setScalar(sc); scene.add(m); out.meshes.push(m); }
      if (!s.great) colliders.add(treeSolid(v, x, y - .15, z, sc));
    };
    // rope bridge: sagging planks with rope rails, walkable
    const bridge = (x0, z0, y0, x1, z1, y1) => {
      const L = Math.hypot(x1 - x0, z1 - z0), dx = (x1 - x0) / L, dz = (z1 - z0) / L, ang = Math.atan2(-dz, dx), sag = L * .06, n = Math.ceil(L / .75);
      const at = t => [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t - sag * Math.sin(Math.PI * t), z0 + (z1 - z0) * t];
      for (let i = 0; i <= n; i++) { const [x, y, z] = at(i / n); P.push({ g: BOX, c: i % 3 ? '#8a6440' : '#74523a', p: [x, y - .12, z], r: [0, ang, 0], s: [.55, .12, 2.4] }); }
      for (let i = 0; i < 12; i++) for (const o of [-1.15, 1.15]) {
        const [xa, ya, za] = at(i / 12), [xb, yb, zb] = at((i + 1) / 12), sx = -dz * o, sz = dx * o, len = Math.hypot(xb - xa, yb - ya, zb - za);
        P.push({ g: BOX, c: '#6b5236', p: [(xa + xb) / 2 + sx, (ya + yb) / 2 + .9, (za + zb) / 2 + sz], r: [0, ang, -Math.atan2(yb - ya, Math.hypot(xb - xa, zb - za))], s: [len, .07, .07] });
        if (i % 2 === 0) P.push({ g: BOX, c: '#5a4430', p: [xa + sx, ya, za + sz], s: [.12, 1, .12] });
      }
      // floor pieces that slope with the planks, so steep bridges can be walked both ways
      for (let i = 0, m = Math.ceil(L / 3); i < m; i++) { const [xa, ya, za] = at(i / m), [xb, yb, zb] = at((i + 1) / m), hx = L / m / 2; colliders.add({ x: (xa + xb) / 2, z: (za + zb) / 2, ang, hx: hx + .2, hz: 1.2, bottom: Math.min(ya, yb) - .5, top: (ya + yb) / 2, slope: (yb - ya) / (hx * 2), s }); }
    };
    // turn a house at local (lx, lz) so its front door looks at local point (tx, tz)
    const face = (lx, lz, tx, tz) => { const [x, z] = W(lx, lz), [a, b] = W(tx, tz); return Math.atan2(a - x, b - z) - s.rot; };
    let built = 0;
    // a special building (windmill...) at local lx, lz without touching the town's random numbers, so existing towns keep their layout
    const placeSpecial = (lx, lz, yaw, v) => {
      const cm = propModels.cottage; if (!cm) return; const vs = variantsOf(cm); if (v >= vs.length) return;
      const [x, z] = W(lx, lz), g = ground(x, z) - .3, k = v === 5 ? 1.25 : 1.2, sz0 = vs[v].size;
      cottages.push({ x, y: g, z, yaw: s.rot + yaw, sx: k, sy: k, sz: k, v });
      colliders.add({ x, z, r: Math.min(sz0.x, sz0.z) * k * .45, bottom: g, top: g + sz0.y * k * .5, s });
      if (v === 5) out.mills.push({ x, y: g, z, yaw: s.rot + yaw, k, spin: (x * 7.1 + z) % 6.28 });
    };
    const addHouse = (lx, lz, yaw, sky = false, special = -1) => {
      const hk = s.great ? 1.35 : 1, w = r.range(6, 9.5) * hk, d = r.range(5.5, 8) * hk, h = r.range(3.6, 6.5);   // the great city builds bigger
      const cm = propModels.cottage;
      if (cm) { // pipeline cottage, stretched to this footprint (one instanced draw per look per town)
        const [x, z] = W(lx, lz), vs = variantsOf(cm), kind = sky ? 'sky' : s.kind, n = built++;
        // each town has its own mix of house designs, plus a chapel in cities and a smithy in towns and forts
        if (special < 0 && vs.length > 6 && !sky) { if (kind === 'city' && n === 0) special = 4; else if (n === 1 && kind !== 'sky') special = 6; }
        const pool = (HOUSE_POOL[kind] || [0, 1, 2, 3]).filter(i => i < vs.length);
        const v = special >= 0 && special < vs.length ? special : pool[Math.floor(Math.abs(Math.sin(x * 12.9898 + z * 78.233)) * 1e4) % pool.length], sz0 = vs[v].size;
        const g = ground(x, z) - (sky ? .55 : .3);
        let sx = w / sz0.x, sz = d / sz0.z, sy = (sx + sz) / 2;
        if (v >= 4) { const k = v === 4 ? 1.35 : v === 5 ? 1.25 : 1.2; sx = sz = sy = k; }       // special buildings keep their own shape
        cottages.push({ x, y: g, z, yaw: s.rot + yaw, sx, sy, sz, v });
        colliders.add({ x, z, ang: s.rot + yaw, hx: v >= 4 ? sz0.x * sx / 2 : w / 2, hz: v >= 4 ? sz0.z * sz / 2 : d / 2, bottom: g, top: g + sz0.y * sy * (v === 5 ? .55 : .62), s });
        houses.push([x + Math.sin(s.rot + yaw) * (d / 2 + 1.6), z + Math.cos(s.rot + yaw) * (d / 2 + 1.6)]);  // in front of the door
        // many homes can be visited, by a dragon small enough to fit through the door
        const hh = Math.abs(Math.sin(x * 91.7 + z * 47.3) * 43758.5) % 1;
        if (v < 4 && !sky && hh < .45) { const yw = s.rot + yaw, dd = (v >= 4 ? sz0.z * sz : d) / 2, sy0 = Math.sin(yw), cy0 = Math.cos(yw);
          out.portals.push({ id: 'home', place: 'home', seed: Math.floor(hh * 1e6), maxStage: 0, name: 'A cosy home', x: x + sy0 * (dd + .15), z: z + cy0 * (dd + .15), y: g + .3, r: 1.1, ry: 2.2, out: { x: x + sy0 * (dd + 1.9), y: g + .6, z: z + cy0 * (dd + 1.9), yaw: yw } }); }
        return;
      }
      const g = addBox(lx, lz, w, d, h, sky ? r.pick(SKYW) : r.pick(WALLS), yaw, sky ? s.y + 1 : null, true, sky ? r.pick(SKYR) : r.pick(ROOFS), r.range(2.2, 3.4));
      // door
      const [dx, dz] = W(lx + Math.sin(yaw) * (d / 2 + .02) * 0, lz + d / 2 + .05);
      P.push({ g: BOX, c: '#6b4a32', p: [dx, g + .3, dz], r: [0, s.rot + yaw, 0], s: [1.2, 2.1, .12] });
      // chimney
      if (r() < .5) { const [cx, cz] = W(lx + w * .25, lz - d * .15); P.push({ g: BOX, c: '#8c7a6a', p: [cx, g + h, cz], r: [0, s.rot, 0], s: [.7, 3, .7] }); }
      houses.push(W(lx, lz + d / 2 + 1.6));
    };

    if (s.kind === 'city') {
      const R = s.r, nseg = Math.max(12, Math.round(TAU * R / 20)), wallH = 9, stoneC = r.pick(STONE);
      const gates = [0, 1, 2, 3].map(k => Math.round(k * nseg / 4) % nseg);
      for (let k = 0; k < nseg; k++) {
        const a0 = k / nseg * TAU, a1 = (k + 1) / nseg * TAU;
        const x0 = Math.cos(a0) * R, z0 = Math.sin(a0) * R, x1 = Math.cos(a1) * R, z1 = Math.sin(a1) * R;
        addTower(x0, z0, 2.6, wallH + 6, stoneC, k % 2 ? null : '#5a6f8f');
        const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, len = Math.hypot(x1 - x0, z1 - z0), yaw = -Math.atan2(z1 - z0, x1 - x0);
        if (gates.includes(k)) { // gatehouse: arch over an opening
          const [gx, gz] = W(mx, mz), g = ground(gx, gz);
          P.push({ g: BOX, c: stoneC, p: [gx, g + 7, gz], r: [0, s.rot + yaw, 0], s: [len, 3, 3] });
          crenellate(gx, gz, s.rot + yaw, len, 3, g + 10, stoneC);
          { const th = s.rot + yaw, c = Math.cos(th), sn2 = Math.sin(th), nb = Math.floor(len / 1.4); for (let i = 0; i <= nb; i++) { const t = -len / 2 + i * len / nb; P.push({ g: BOX, c: '#3a342e', p: [gx + t * c, g + 5.2, gz - t * sn2], r: [0, th, 0], s: [.22, 1.9, .22] }); } P.push({ g: BOX, c: '#3a342e', p: [gx, g + 5.6, gz], r: [0, th, 0], s: [len, .22, .22] }); } // raised portcullis
          colliders.add({ x: gx, z: gz, ang: s.rot + yaw, hx: len / 2, hz: 1.5, bottom: g + 7, top: g + 10, s });
          spots.push(W(mx * .85, mz * .85));
        } else { const gw = addBox(mx, mz, len, 2.4, wallH, stoneC, yaw), [cx2, cz2] = W(mx, mz); crenellate(cx2, cz2, s.rot + yaw, len, 2.4, gw + wallH + .3, stoneC); wallDetail(cx2, cz2, s.rot + yaw, len, 2.4, gw, wallH + .3, stoneC); }
      }
      // castle keep
      const kc = r.pick(STONE);
      for (const [ox, oz] of [[-9, -9], [9, -9], [-9, 9], [9, 9]]) addTower(ox, oz, 2.6, 22, kc, '#5a6f8f');   // corner turrets with pointed roofs
      { const [kx3, kz3] = W(0, 0); const g3 = ground(kx3, kz3); for (const th of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) wallDetail(kx3, kz3, s.rot + th, 18, 18, g3 - .3, 16.3, kc, '#2f4f8a'); }   // keep: footing, buttresses, blue banners
      { const gk2 = addBox(0, 0, 18, 18, 16, kc), [kx, kz] = W(0, 0);
        for (const [ox, oz, th] of [[0, -8.75, 0], [0, 8.75, 0], [-8.75, 0, Math.PI / 2], [8.75, 0, Math.PI / 2]]) {
          const [ex, ez] = W(ox, oz); crenellate(ex, ez, s.rot + th, 18, .6, gk2 + 16.3, kc);
          for (const yy of [6, 11]) for (const t of [-5, 0, 5]) { const c = Math.cos(s.rot + th), sn2 = Math.sin(s.rot + th), o = (ox || oz) > 0 ? .05 : -.05; P.push({ g: BOX, c: DARK, p: [ex + t * c, gk2 + yy, ez - t * sn2], r: [0, s.rot + th, 0], s: [1.1, 2.2, .14] }); } // tall windows (set into the wall, not sticking out)
        }
        void kx; void kz; }
      for (const [a, b] of [[-9, -9], [9, -9], [-9, 9], [9, 9]]) addTower(a, b, 3, 21, kc, '#5a6f8f');
      const top = addTower(0, 0, 4.2, 30, kc, r.pick(['#5a6f8f', '#8a3f3f', '#4f7a6a']));
      P.push({ g: CYL6, c: '#6b5a4a', p: [top[0], top[1] + 8, top[2]], s: [.12, 6, .12] });
      P.push({ g: BOX, c: r.pick(SHIRTS), p: [top[0] + 1.2, top[1] + 11.5, top[2]], s: [2.4, 1.5, .1] });
      // market stalls in the plaza
      for (let k = 0; k < 7; k++) { const a = k / 7 * TAU + .3, lx = Math.cos(a) * 20, lz = Math.sin(a) * 20; addStall(lx, lz, a + Math.PI, r.pick(['#c0392b', '#e0a922', '#2e7fb8', '#3a9a5a']), k); spots.push(W(lx * .8, lz * .8)); }
      // houses on a street grid
      const cell = 13, sxs = [];
      for (let gx = -R + 10; gx < R - 10; gx += cell) if (Math.round(gx / cell) % 3 === 0) sxs.push(gx);
      for (let gx = -R + 10; gx < R - 10; gx += cell) for (let gz = -R + 10; gz < R - 10; gz += cell) {
        const d = Math.hypot(gx, gz); if (d < 31 || d > R - 11) continue;
        if (Math.round(gx / cell) % 3 === 0 || Math.round(gz / cell) % 3 === 0) { if (r() < .25) spots.push(W(gx, gz)); continue; }
        if (r() < .12) continue;
        const hx = gx + r.range(-1, 1), hz = gz + r.range(-1, 1); r.int(0, 3);
        // front door to the nearest street (houses by the market square face the square)
        let best = null; for (const sx of sxs) if (!best || Math.abs(sx - gx) < best[0]) best = [Math.abs(sx - gx), sx, hz];
        for (const sz of sxs) if (Math.abs(sz - gz) < best[0]) best = [Math.abs(sz - gz), hx, sz];
        addHouse(hx, hz, Math.hypot(gx, gz) < 45 ? face(hx, hz, 0, 0) : face(hx, hz, best[1], best[2]));
      }
      // cobbled streets along the grid lines, and a paved market square
      for (const v of sxs) {
        const half = Math.sqrt(Math.max(0, (R - 6) ** 2 - v * v)); if (half < 8) continue;
        const inner = Math.abs(v) < 27 ? Math.sqrt(27 * 27 - v * v) : 0, spans = inner ? [[-half, -inner], [inner, half]] : [[-half, half]];
        for (const [a, b] of spans) if (b - a > 2) for (const [x0, z0, x1, z1] of [[v, a, v, b], [a, v, b, v]]) { const [p, q] = W(x0, z0), [p2, q2] = W(x1, z1); streets.push([p, q, p2, q2, 6]); paintPath(p, q, p2, q2, 6, CITYGROUND); }
      }
      { const [px, pz] = W(0, 0); streets.push([px, pz, px, pz, 56, 'square']); for (let k = 0; k < 12; k++) { const a = k / 12 * TAU; paintPath(px, pz, px + Math.cos(a) * 27, pz + Math.sin(a) * 27, 10, CITYGROUND); } }
      // dragon shelter outside the first gate
      const ga = gates[0] / nseg * TAU + Math.PI / nseg, sx = Math.cos(ga) * (R + 30), sz = Math.sin(ga) * (R + 30), yaw = -ga + Math.PI / 2;
      const [wx, wz] = W(sx, sz), g = ground(wx, wz) - .3;
      const fw = 24, fd = 16, fh = 9;
      const loc = (a, b) => W(sx + a * Math.cos(-yaw) - b * Math.sin(-yaw) * -1 * 0 + 0, sz); // (unused helper kept simple)
      for (const [ox, oz, w, d] of [[0, -fd / 2, fw, 1], [-fw / 2, 0, 1, fd], [fw / 2, 0, 1, fd]]) {
        const lx = sx + ox * Math.cos(yaw) + oz * Math.sin(yaw), lz = sz - ox * Math.sin(yaw) + oz * Math.cos(yaw);
        addBox(lx, lz, w, d, fh, '#8a5a3a', yaw, g);                                                   // plank walls
        { const [fx, fz] = W(lx, lz); P.push({ g: BOX, c: '#8a8580', p: [fx, g, fz], r: [0, s.rot + yaw, 0], s: [w + .5, 1.6, d + .5] }); }   // stone footing
      }
      for (const [ox, oz] of [[-fw / 2, -fd / 2], [fw / 2, -fd / 2], [-fw / 2, fd / 2], [fw / 2, fd / 2], [-fw / 6, fd / 2], [fw / 6, fd / 2]]) {   // timber posts, the front ones open
        const lx = sx + ox * Math.cos(yaw) + oz * Math.sin(yaw), lz = sz - ox * Math.sin(yaw) + oz * Math.cos(yaw), [px, pz] = W(lx, lz);
        P.push({ g: CYL6, c: '#5a3e2a', p: [px, g, pz], s: [.45, fh + .4, .45] });
      }
      { const lx = sx + (fd / 2) * Math.sin(yaw), lz = sz + (fd / 2) * Math.cos(yaw), [bx, bz] = W(lx, lz); P.push({ g: BOX, c: '#5a3e2a', p: [bx, g + fh - .4, bz], r: [0, s.rot + yaw, 0], s: [fw + .6, .7, .7] }); }   // beam over the open front
      P.push({ g: GAB, c: '#6b4a32', p: [wx, g + fh + .3, wz], r: [0, s.rot + yaw, 0], s: [fw + 1.5, 5, fd + 1.5] });
      colliders.add({ x: wx, z: wz, ang: s.rot + yaw, hx: fw / 2 + .7, hz: fd / 2 + .7, bottom: g + fh, top: g + fh + 3, s });
      P.push({ g: BOX, c: '#e8c86a', p: [wx, g + .3, wz], r: [0, s.rot + yaw, 0], s: [fw - 3, .4, fd - 3] }); // straw
      out.shelters.push({ s, x: wx, z: wz, y: g + .6, r: 9 });
      s.shelter = out.shelters[out.shelters.length - 1];
      void loc;
    } else if (s.kind === 'fort') {
      const R = s.r, n = 5 + (r() < .5 ? 1 : 0), stoneC = r.pick(STONE), wallH = 12;
      for (let k = 0; k < n; k++) {
        const a0 = k / n * TAU, a1 = (k + 1) / n * TAU, x0 = Math.cos(a0) * R, z0 = Math.sin(a0) * R, x1 = Math.cos(a1) * R, z1 = Math.sin(a1) * R;
        addTower(x0, z0, 4.5, wallH + 9, stoneC, null);
        const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, len = Math.hypot(x1 - x0, z1 - z0), yaw = -Math.atan2(z1 - z0, x1 - x0);
        if (k === 0) { const [gx, gz] = W(mx, mz), g = ground(gx, gz); P.push({ g: BOX, c: stoneC, p: [gx, g + 8, gz], r: [0, s.rot + yaw, 0], s: [len, 4, 4] }); colliders.add({ x: gx, z: gz, ang: s.rot + yaw, hx: len / 2, hz: 2, bottom: g + 8, top: g + 12, s }); spots.push(W(mx * .8, mz * .8)); }
        else { const gw = addBox(mx, mz, len, 3.5, wallH, stoneC, yaw), [cx2, cz2] = W(mx, mz); crenellate(cx2, cz2, s.rot + yaw, len, 3.5, gw + wallH + .3, stoneC); wallDetail(cx2, cz2, s.rot + yaw, len, 3.5, gw, wallH + .3, stoneC, k % 2 ? '#8a2f22' : null); }
        spots.push(W(x0 * .7, z0 * .7));
      }
      const kh = 22, gk = addBox(0, 0, 16, 16, kh, stoneC);
      for (const [ox, oz, th] of [[0, -7.75, 0], [0, 7.75, 0], [-7.75, 0, Math.PI / 2], [7.75, 0, Math.PI / 2]]) { const [ex, ez] = W(ox, oz); crenellate(ex, ez, s.rot + th, 16, .6, gk + kh + .3, stoneC); }
      { const [kx2, kz2] = W(0, 0); for (const th of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) wallDetail(kx2 + Math.sin(s.rot + th) * 0, kz2, s.rot + th, 16, 16, gk, kh + .3, stoneC, '#8a2f22'); }   // keep: footing, buttresses, banners
      for (let k = 0; k < 12; k++) { const a = k / 12 * TAU, [x, z] = W(Math.cos(a) * 7.4, Math.sin(a) * 7.4); P.push({ g: BOX, c: stoneC, p: [x, gk + kh + .3, z], s: [1.4, 1.2, 1.4] }); }
      const [bx, bz] = W(0, 0);
      P.push({ g: CYL, c: '#5a4a3a', p: [bx, gk + kh + .3, bz], s: [1.6, 1.6, 1.6] });
      out.beacons.push({ s, x: bx, y: gk + kh + 2.2, z: bz, lit: false });
      s.beacon = out.beacons[out.beacons.length - 1];
      for (let k = 0; k < 3; k++) { const hx = r.range(-R * .5, R * .5), hz = R * .45 * (k % 2 ? 1 : -1) + r.range(-3, 3); addHouse(hx, hz, face(hx, hz, 0, 0)); }
    } else if (s.kind === 'village') {
      const [wx, wz] = W(0, 0), g = ground(wx, wz);
      P.push({ g: CYL, c: '#9a9286', p: [wx, g - .3, wz], s: [1.6, 1.3, 1.6] }, { g: CYL6, c: '#6b4a32', p: [wx - 1.3, g, wz], s: [.12, 3.2, .12] }, { g: CYL6, c: '#6b4a32', p: [wx + 1.3, g, wz], s: [.12, 3.2, .12] }, { g: GAB, c: r.pick(ROOFS), p: [wx, g + 3.1, wz], r: [0, s.rot, 0], s: [3.4, 1.2, 2.4] });
      colliders.add({ x: wx, z: wz, r: 1.7, bottom: g - .3, top: g + 1, s });
      spots.push(W(4, 0), W(-4, 3));
      const n = r.int(6, 11);
      for (let k = 0; k < n; k++) { const a = k / n * TAU + r.range(-.2, .2), d = r.range(12, s.r - 6), hx = Math.cos(a) * d, hz = Math.sin(a) * d; addHouse(hx, hz, face(hx, hz, 0, 0)); }
      // dark earth paths from each door to the well, and a worn ring around it
      for (const [dx, dz] of houses) paintPath(dx, dz, wx, wz, 2.6, DIRT);
      for (let k = 0; k < 10; k++) { const a = k / 10 * TAU, b = (k + 1) / 10 * TAU; paintPath(wx + Math.cos(a) * 6, wz + Math.sin(a) * 6, wx + Math.cos(b) * 6, wz + Math.sin(b) * 6, 3, DIRT); }
      // little fenced pen
      const [fx, fz] = W(s.r * .7, 0); spots.push([fx, fz]);
      // a windmill out past the houses, on dry ground
      for (let k = 0; k < 6; k++) { const a = 2.4 + k * 1.05, d = s.r + 10, mx = Math.cos(a) * d, mz = Math.sin(a) * d, [wx2, wz2] = W(mx, mz); if (world.heightAt(wx2, wz2) > world.waterAt(wx2, wz2) + 1) { placeSpecial(mx, mz, face(mx, mz, 0, 0) + Math.PI, 5); break; } }
    } else if (s.kind === 'sky' && s.great) {
      // ---- the great city in the clouds: a walled stone plateau on a giant rock, wide streets, a palace, waterfalls into the sea ----
      const R = s.r, [cx, cz] = W(0, 0), Y = s.y, PAVE = '#c9c1b3', ST = '#a39a8d', WALLC = '#b9b0a2';
      const im = propModels.island;
      if (im) { const v = variantsOf(im)[0], k = R * .92 / 10;
        for (const part of v.parts) { const m = new THREE.Mesh(part.geo, part.mat); m.position.set(cx, Y - 8, cz); m.rotation.y = s.rot; m.scale.set(k, k * .75, k); scene.add(m); out.meshes.push(m); } }
      P.push({ g: new THREE.CylinderGeometry(1, 1, 1, 72).translate(0, .5, 0), c: WALLC, p: [cx, Y - 12, cz], s: [R * .96, 11.7, R * .96] });   // the city's stone platform
      P.push({ g: new THREE.CylinderGeometry(1, 1, 1, 72).translate(0, .5, 0), c: '#76a04f', p: [cx, Y - .5, cz], s: [R * .955, .42, R * .955] });   // lawns between the streets
      // the ground to stand on, in small tiles (the collider grid only finds things by their middle)
      for (let ix = -R; ix <= R; ix += 15) for (let iz = -R; iz <= R; iz += 15) { const d = Math.hypot(ix, iz); if (d > R * .97) continue;
        colliders.add({ x: cx + ix, z: cz + iz, r: 11.5, bottom: Y - 40, top: Y, s, island: true }); }
      const AV = [0, 1, 2, 3, 4, 5].map(k => k / 6 * TAU + .26), FALLS = [0, 2, 4].map(k => AV[k] + TAU / 12);   // six avenues; waterfalls between some of them
      const angGap = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
      const nearAvenue = (lx, lz, pad) => { const d = Math.hypot(lx, lz), a = Math.atan2(lz, lx); return AV.some(t => angGap(a, t) < Math.PI / 2 && Math.abs(Math.sin(a - t)) * d < pad); };
      const nearFall = (lx, lz, pad) => { const d = Math.hypot(lx, lz), a = Math.atan2(lz, lx); return d > 76 && FALLS.some(t => angGap(a, t) < Math.PI / 2 && Math.abs(Math.sin(a - t)) * d < pad); };
      const strip = (lx0, lz0, lx1, lz1, wd, c, y = Y - .1, h = .14) => { const [x0, z0] = W(lx0, lz0), [x1, z1] = W(lx1, lz1), L = Math.hypot(x1 - x0, z1 - z0);
        P.push({ g: BOX, c, p: [(x0 + x1) / 2, y, (z0 + z1) / 2], r: [0, Math.atan2(-(z1 - z0), x1 - x0), 0], s: [L + .2, h, wd] }); };
      // streets: two ring boulevards and six avenues, all wide enough for a grown dragon
      for (const rr of [36, 82]) for (let k = 0; k < 64; k++) { const a0 = k / 64 * TAU, a1 = (k + 1) / 64 * TAU; strip(Math.cos(a0) * rr, Math.sin(a0) * rr, Math.cos(a1) * rr, Math.sin(a1) * rr, 13, ST); }
      for (const a of AV) strip(Math.cos(a) * 24, Math.sin(a) * 24, Math.cos(a) * R * .95, Math.sin(a) * R * .95, 13, ST);
      // a low parapet round the rim, open where the avenues and waterfalls meet the edge
      for (let k = 0; k < 150; k++) { const a = (k + .5) / 150 * TAU, lx = Math.cos(a) * R * .95, lz = Math.sin(a) * R * .95;
        if (AV.some(t => angGap(a, t) < .07) || FALLS.some(t => angGap(a, t) < .05)) continue;
        const [x, z] = W(lx, lz); P.push({ g: BOX, c: WALLC, p: [x, Y - .2, z], r: [0, -a + s.rot + Math.PI / 2, 0], s: [R * TAU / 150 * .98, 1.3, .9] }); }
      // the palace in the middle: a terrace, a great hall and five towers
      P.push({ g: new THREE.CylinderGeometry(1, 1, 1, 40).translate(0, .5, 0), c: PAVE, p: [cx, Y - .3, cz], s: [27, 1.1, 27] });
      P.push({ g: new THREE.CylinderGeometry(1, 1, 1, 40).translate(0, .5, 0), c: WALLC, p: [cx, Y + .5, cz], s: [20, 1.4, 20] });
      colliders.add({ x: cx, z: cz, r: 20, bottom: Y, top: Y + 1.9, s });
      const pw = r.pick(SKYW), pr = r.pick(['#7ab8ff', '#5a7fd0', '#b39ddb']);
      addBox(0, 0, 22, 15, 11, pw, 0, Y + 1.9, true, pr, 6);
      for (const [tx, tz] of [[-12, -9], [12, -9], [-12, 9], [12, 9]]) addTower(tx, tz, 3.2, 20, pw, pr, Y + 1.9);
      addTower(0, -2, 4.6, 31, pw, pr, Y + 1.9);
      const [gx, gz] = W(0, 18); spots.push([gx, gz]);
      // houses facing the streets, in rings
      const ring = (rr, inward) => { const n = Math.floor(rr * TAU / 14.5);
        for (let k = 0; k < n; k++) { const a = (k + .5) / n * TAU, lx = Math.cos(a) * rr, lz = Math.sin(a) * rr;
          if (nearAvenue(lx, lz, 12.5) || nearFall(lx, lz, 11)) continue;
          addHouse(lx, lz, face(lx, lz, inward ? 0 : lx * 2, inward ? 0 : lz * 2), true); } };
      ring(48.5, true); ring(68.5, false); ring(95.5, true);
      // a few tall towers among the houses for the skyline
      for (let k = 0; k < 6; k++) { const a = AV[k] + TAU / 12 * (k % 2 ? 1 : -1) * .45, d = k % 2 ? 58 : 99; if (nearFall(Math.cos(a) * d, Math.sin(a) * d, 9)) continue; addTower(Math.cos(a) * d, Math.sin(a) * d, r.range(2.4, 3.2), r.range(16, 24), r.pick(SKYW), r.pick(SKYR), Y); }
      // parks between the boulevards: lawns, trees and flowers
      { const rr = rng((s.x * 7919 ^ s.z * 104729) | 0);
        for (let k = 0; k < 6; k++) { const a = AV[k] + TAU / 12, d = 59, [px, pz] = W(Math.cos(a) * d, Math.sin(a) * d);
          P.push({ g: new THREE.CylinderGeometry(1, 1, 1, 20).translate(0, .5, 0), c: '#6fa64a', p: [px, Y - .15, pz], s: [8.5, .28, 8.5] });
          for (let j = 0; j < 3; j++) { const b = rr() * TAU, e = rr.range(2, 6); addTreeAt(px + Math.cos(b) * e, pz + Math.sin(b) * e, Y - .2, rr); }
          spots.push([px + 9, pz]); }
        for (let k = 0; k < 22; k++) { const a = rr() * TAU, d = rr.range(106, 113); if (nearAvenue(Math.cos(a) * d, Math.sin(a) * d, 9) || nearFall(Math.cos(a) * d, Math.sin(a) * d, 8)) continue; const [tx, tz] = W(Math.cos(a) * d, Math.sin(a) * d); addTreeAt(tx, tz, Y - .2, rr); } }
      // waterfalls: a canal from the outer boulevard to a stone spout past the rim, then a long fall into the sea
      for (const a of FALLS) {
        const ca = Math.cos(a), sa = Math.sin(a);
        strip(ca * 88, sa * 88, ca * R * 1.03, sa * R * 1.03, 12, WALLC, Y - .6, .8);                     // stone channel and spout
        strip(ca * 88, sa * 88, ca * R * 1.03, sa * R * 1.03, 10, '#5aa6d6', Y - .05, .12);                // water in it
        for (const o of [-5.6, 5.6]) strip(ca * 88 - sa * o, sa * 88 + ca * o, ca * R * 1.03 - sa * o, sa * R * 1.03 + ca * o, .9, WALLC, Y - .2, 1);
        const [fx, fz] = W(ca * R * 1.03, sa * R * 1.03);
        const wx = fx - cx, wz = fz - cz, wl = Math.hypot(wx, wz);
        out.falls = out.falls || []; out.falls.push({ x: fx, z: fz, y: Y + .2, dx: wx / wl, dz: wz / wl, w: 10 });
        spots.push(W(ca * 76, sa * 76));
      }
      for (const a of AV) spots.push(W(Math.cos(a) * 82, Math.sin(a) * 82), W(Math.cos(a) * 36, Math.sin(a) * 36));
      // ways inside: the palace door, the giant sewer pipe in the rock below, and a drain cover in the street
      { const wyaw = (lx, lz) => { const wx = lx * cs + lz * sn, wz = -lx * sn + lz * cs; return Math.atan2(wx, wz); };
        const [dx, dz] = W(0, 7.62); P.push({ g: BOX, c: '#3a2a1e', p: [dx, Y + 1.9, dz], r: [0, s.rot, 0], s: [3.6, 5, .25] });
        P.push({ g: BOX, c: '#d8b24a', p: [dx, Y + 6.9, dz], r: [0, s.rot, 0], s: [4.4, .5, .3] });
        const [ox, oz] = W(0, 12);
        out.portals.push({ id: 'palace', place: 'palace', name: 'The palace of ' + s.name.replace(' the Great', ''), x: dx, z: dz, y: Y + 2.4, r: 2.6, ry: 3, out: { x: ox, y: Y + 2, z: oz, yaw: wyaw(0, 1) } });
        const pa = AV[3] + TAU / 12, pc = Math.cos(pa), ps = Math.sin(pa), py = Y - 36, PR = 6.5;
        const [mx, mz] = W(pc * 130, ps * 130), [bx, bz] = W(pc * 92, ps * 92), yawP = wyaw(pc, ps);
        const pipe = new THREE.Mesh(new THREE.CylinderGeometry(PR, PR, 40, 24, 1, true).rotateX(Math.PI / 2).translate(0, 0, -20), new THREE.MeshLambertMaterial({ color: '#77706a', side: THREE.DoubleSide }));
        pipe.position.set(mx, py, mz); pipe.rotation.y = yawP; scene.add(pipe); out.meshes.push(pipe);
        const rim = new THREE.Mesh(new THREE.TorusGeometry(PR + .4, .9, 8, 24), new THREE.MeshLambertMaterial({ color: '#5f5953' })); rim.position.set(mx, py, mz); rim.rotation.y = yawP; scene.add(rim); out.meshes.push(rim);
        const dark = new THREE.Mesh(new THREE.CircleGeometry(PR, 24), new THREE.MeshBasicMaterial({ color: '#0b0d0a' })); dark.position.set(mx - Math.sin(yawP) * 14, py, mz - Math.cos(yawP) * 14); dark.rotation.y = yawP; scene.add(dark); out.meshes.push(dark);
        out.falls.push({ x: mx + Math.sin(yawP) * .5, z: mz + Math.cos(yawP) * .5, y: py - PR + 1.2, dx: Math.sin(yawP), dz: Math.cos(yawP), w: 6 });
        const [ex, ez] = W(pc * 140, ps * 140);
        out.portals.push({ id: 'pipe', place: 'sewer', name: 'Into the great pipe...', x: mx - Math.sin(yawP) * 2, z: mz - Math.cos(yawP) * 2, y: py, r: PR, ry: PR, out: { x: ex, y: py, z: ez, yaw: yawP, air: true } });
        void bx; void bz;
        const ma = AV[3], [hx, hz] = W(Math.cos(ma) * 58, Math.sin(ma) * 58);
        P.push({ g: new THREE.CylinderGeometry(1, 1, 1, 20).translate(0, .5, 0), c: '#3d3a35', p: [hx, Y - .05, hz], s: [1.7, .12, 1.7] });
        for (let k = -2; k <= 2; k++) P.push({ g: BOX, c: '#5f5a52', p: [hx + Math.cos(s.rot) * k * .55, Y - .04, hz - Math.sin(s.rot) * k * .55], r: [0, s.rot, 0], s: [.18, .14, 3 * Math.sqrt(1 - (k / 2.9) ** 2)] });
        const [qx, qz] = W(Math.cos(ma) * 58 + 3.5, Math.sin(ma) * 58);
        out.portals.push({ id: 'manhole', place: 'sewer', name: 'Down the drain...', x: hx, z: hz, y: Y, r: 1.4, ry: 1.5, out: { x: qx, y: Y + .2, z: qz, yaw: wyaw(1, 0) } }); }
    } else if (s.kind === 'sky') {
      const R = s.r, [cx, cz] = W(0, 0);
      isl = addIsland(cx, cz, s.y, R, [0, 1, 3][Math.floor(r() * 3)], s.rot);
      const edge = a => isl ? isl.edge(a) : R, topAt = (x, z, d) => { const t = isl && isl.topAt(x, z); return t ?? s.y + dome(d, R); };   // (some islands are oval: keep things on the grass)
      if (!isl) {
        P.push({ g: CYL, c: '#7fc25a', p: [cx, s.y - 1.5, cz], s: [R, 2.5, R] });
        P.push({ g: new THREE.ConeGeometry(1, 1, 9).rotateX(Math.PI).translate(0, -.5, 0), c: '#a08c7a', p: [cx, s.y - 1.4, cz], s: [R * .98, R * 1.7, R * .98] });
        colliders.add({ x: cx, z: cz, r: R, bottom: s.y - R * 1.6, top: s.y + 1, s, island: true });
      }
      // a few trees and flower beds near the island's rim, from their own random numbers (the city's layout stays the same)
      { const rr = rng((s.x * 73856093 ^ s.z * 19349663) | 0);
        for (let k = 0; k < 7; k++) { const a = rr() * TAU, d = Math.min(R * rr.range(.78, .9), edge(a) * .92), tx = cx + Math.cos(a) * d, tz = cz + Math.sin(a) * d; addTreeAt(tx, tz, topAt(tx, tz, d) - .1, rr); }
        for (let k = 0; k < 10; k++) { const a = rr() * TAU, d = Math.min(R * rr.range(.55, .88), edge(a) * .92), fx = cx + Math.cos(a) * d, fz = cz + Math.sin(a) * d, fy = topAt(fx, fz, d) - .1, col = ['#e86a8a', '#f0c94a', '#ffffff', '#b58ae8', '#ff8f5a'][k % 5];
          for (let j = 0; j < 5; j++) P.push({ g: BOX, c: j ? col : '#4f8a3a', p: [fx + Math.cos(j * 1.3) * .6 * (j > 0), fy, fz + Math.sin(j * 1.3) * .6 * (j > 0)], r: [0, j, 0], s: j ? [.28, .5, .28] : [1.6, .3, 1.6] }); } }
      // homestead islets around the city, each with a cottage and a tree; some hang on rope bridges
      const nI = r.int(3, 5), placed = [];
      for (let k = 0; k < nI; k++) {
        let a = k / nI * TAU + r.range(-.3, .3), y; const Ri = r.range(7, 12), gap = Ri + r.range(14, 34), y0 = s.y + r.range(-12, 6), at = a, dist = () => Math.max(R, edge(a)) + gap;
        // keep clear of mountain tops: swing round a little, or float higher
        const clear = () => { let h = -1e9; const x = cx + Math.cos(a) * dist(), z = cz + Math.sin(a) * dist(); for (let q = 0; q < 9; q++) { const b = q / 8 * TAU, e = q ? Ri * 1.1 : 0; h = Math.max(h, world.heightAt(x + Math.cos(b) * e, z + Math.sin(b) * e)); } return h + Ri * .8; };
        const roomy = () => { const x = cx + Math.cos(a) * dist(), z = cz + Math.sin(a) * dist(); return Math.hypot(x, z) + Ri * 1.1 < SAFE && placed.every(q => Math.hypot(q[0] - x, q[1] - z) > (q[2] + Ri) * 1.15 + 4); };
        for (const m of [true, false]) { let ok = false; for (let q = 0; q < 42 && !ok; q++) { a = at + Math.ceil(q / 2) * (q % 2 ? .15 : -.15); ok = roomy() && (!m || clear() < y0); } if (ok) break; a = at; }
        y = Math.max(y0, clear());
        const ix = cx + Math.cos(a) * dist(), iz = cz + Math.sin(a) * dist(); placed.push([ix, iz, Ri]);
        const it = addIsland(ix, iz, y, Ri, k % 2 ? 3 : 0, r() * TAU), itop = (x, z, d) => { const t = it && it.topAt(x, z); return t ?? y + dome(d, Ri); };
        const yaw = Math.atan2(cx - ix, cz - iz), hx = ix + Math.cos(a) * Ri * .2, hz = iz + Math.sin(a) * Ri * .2;
        addCottageAt(hx, hz, (it ? it.under(hx, hz, 2.5) : y + dome(Ri * .2, Ri)) - .2, yaw, r.range(5.5, 7), r.range(5, 6.5));
        { const tx = ix - Math.sin(a) * Ri * .5, tz = iz + Math.cos(a) * Ri * .5; addTreeAt(tx, tz, itop(tx, tz, Ri * .5) - .1, r); }
        // the bridge starts and ends on the grass, whatever the shape of the two islands
        r(); { const d0 = edge(a) * .96, d1 = (it ? it.edge(a + Math.PI) : Ri) * .94, x0 = cx + Math.cos(a) * d0, z0 = cz + Math.sin(a) * d0, x1 = ix - Math.cos(a) * d1, z1 = iz - Math.sin(a) * d1; bridge(x0, z0, topAt(x0, z0, d0) + .1, x1, z1, itop(x1, z1, d1) + .1); }
        spots.push([ix, iz]);
      }
      const nT = r.int(3, 5);
      for (let k = 0; k < nT; k++) { const a = k / nT * TAU + r() , d = R * r.range(.15, .6); addTower(Math.cos(a) * d, Math.sin(a) * d, r.range(1.8, 3), r.range(10, 22), r.pick(SKYW), r.pick(SKYR)); }
      for (let k = 0, nh = r.int(6, 10); k < nh; k++) { const a = k / nh * TAU + r.range(-.25, .25), d = Math.min(R * r.range(.3, .78), isl ? edge(a - s.rot) - 5.5 : R), hx = Math.cos(a) * d, hz = Math.sin(a) * d; addHouse(hx, hz, face(hx, hz, 0, 0), true); }
      r(); r();                                                        // (was the blue waterfall wall)
      spots.push(W(0, 0), W(R * .3, R * .3));
    }
    for (const [vi, v] of (cottages.length ? variantsOf(propModels.cottage) : []).entries()) for (const part of v.parts) {
      const mine = cottages.filter(c => c.v === vi); if (!mine.length) continue;
      const cottages_ = mine, dm = new THREE.Object3D(), geo = new THREE.BufferGeometry(); // shares the model's GPU buffers
      for (const k in part.geo.attributes) geo.setAttribute(k, part.geo.attributes[k]);
      geo.setIndex(part.geo.index);
      const im = new THREE.InstancedMesh(geo, part.mat, cottages_.length);
      let cx = 0, cz = 0, cy = 0; cottages_.forEach(c => { cx += c.x; cz += c.z; cy += c.y; }); cx /= cottages_.length; cz /= cottages_.length; cy /= cottages_.length;
      let rad = 0;
      cottages_.forEach((c, i) => { dm.position.set(c.x - cx, c.y - cy, c.z - cz); dm.rotation.set(0, c.yaw, 0); dm.scale.set(c.sx, c.sy, c.sz); dm.updateMatrix(); im.setMatrixAt(i, dm.matrix); rad = Math.max(rad, Math.hypot(c.x - cx, c.z - cz) + 12); });
      im.position.set(cx, cy, cz);
      geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), rad + 20); // whole town, for frustum culling
      scene.add(im); out.meshes.push(im);
    }
    // ---- everyday things around town, from their own random numbers (so the town's layout stays the same) ----
    if (s.kind !== 'sky' || s.great) {
      const dr = rng((Math.floor(s.x * 31 + s.z * 17) ^ world.seed) + 77);
      const free = (x, z, rad) => { let ok = true; colliders.query(x, z, rad + 14, c => {
        let hit; if (c.hx !== undefined) { const dx = x - c.x, dz = z - c.z, ca = Math.cos(c.ang || 0), sa = Math.sin(c.ang || 0), u = dx * ca - dz * sa, v = dx * sa + dz * ca; hit = Math.abs(u) < c.hx + rad && Math.abs(v) < c.hz + rad; }
        else hit = !c.island && Math.hypot(c.x - x, c.z - z) < (c.r || 0) + rad;
        if (hit) { ok = false; return false; } }); return ok; };
      const gy = (x, z) => ground(x, z);
      const lamp = (x, z) => { const g = gy(x, z) - .1;
        P.push({ g: CYL6, c: '#2f2a26', p: [x, g, z], s: [.09, 3.3, .09] }); P.push({ g: CYL6, c: '#2f2a26', p: [x, g, z], s: [.2, .35, .2] });
        P.push({ g: BOX, c: '#ffe7a3', p: [x, g + 3.3, z], s: [.42, .5, .42] }); P.push({ g: CONE, c: '#2f2a26', p: [x, g + 3.78, z], s: [.36, .35, .36] });
        colliders.add({ x, z, r: .25, bottom: g, top: g + 4, s }); };
      const garden = (x, z, yaw, flowers) => { const g = gy(x, z) - .05, c = Math.cos(yaw), sn2 = Math.sin(yaw), at = (u, v) => [x + u * c + v * sn2, z - u * sn2 + v * c], W2 = 2.4, D2 = 1.7;
        P.push({ g: BOX, c: '#5e4a36', p: [x, g - .05, z], r: [0, yaw, 0], s: [W2 * 2 - .2, .16, D2 * 2 - .2] });                                   // dug soil
        for (let i = 0; i < 4; i++) for (let j = 0; j < 6; j++) { const [px, pz] = at(-W2 + .55 + j * .75, -D2 + .5 + i * .8), col = flowers ? ['#e86a8a', '#f0c94a', '#ffffff', '#b58ae8', '#ff8f5a'][(i + j) % 5] : ['#5f9a3a', '#7ab04a', '#4f8a36'][(i * 7 + j) % 3];
          P.push({ g: BOX, c: flowers ? '#4f8a3a' : col, p: [px, g + .1, pz], r: [0, yaw + j, 0], s: [.32, flowers ? .3 : .38, .32] }); if (flowers) P.push({ g: BOX, c: col, p: [px, g + .4, pz], r: [0, yaw + j, 0], s: [.22, .16, .22] }); }
        for (const [u0, v0, u1, v1] of [[-W2, -D2, W2, -D2], [W2, -D2, W2, D2], [W2, D2, -W2, D2], [-W2, D2, -W2, -D2]]) {            // a little fence round it
          const L = Math.hypot(u1 - u0, v1 - v0), n = Math.round(L / 1.2);
          for (let k = 0; k <= n; k++) { const [px, pz] = at(u0 + (u1 - u0) * k / n, v0 + (v1 - v0) * k / n); P.push({ g: BOX, c: '#8a6a48', p: [px, g, pz], s: [.12, .8, .12] }); }
          const [mx, mz] = at((u0 + u1) / 2, (v0 + v1) / 2); P.push({ g: BOX, c: '#9a7a54', p: [mx, g + .55, mz], r: [0, yaw + Math.atan2(-(v1 - v0), u1 - u0), 0], s: [L, .08, .06] }); }
        colliders.add({ x, z, ang: yaw, hx: W2, hz: D2, bottom: g, top: g + .8, s }); };
      const barrels = (x, z) => { const g = gy(x, z) - .05; for (let k = 0; k < 3; k++) { const a = dr() * TAU, d = k ? .7 : 0; P.push(k === 2 ? { g: BOX, c: '#9a7448', p: [x + Math.cos(a) * d, g, z + Math.sin(a) * d], r: [0, dr() * 3, 0], s: [.65, .55, .65] } : { g: CYL, c: '#7a5634', p: [x + Math.cos(a) * d, g, z + Math.sin(a) * d], s: [.33, .85, .33] }); }
        colliders.add({ x, z, r: 1, bottom: g, top: g + .9, s }); };
      // streetlamps by the doors, barrels and crates here and there
      houses.forEach((d, i) => { if (i % 2 && s.kind !== 'city') return; for (let t = 0; t < 4; t++) { const a = dr() * TAU, x = d[0] + Math.cos(a) * 2.4, z = d[1] + Math.sin(a) * 2.4; if (free(x, z, .6)) { lamp(x, z); break; } } });
      houses.forEach((d, i) => { if (i % 3 !== 1) return; const a = dr() * TAU, x = d[0] + Math.cos(a) * 3.2, z = d[1] + Math.sin(a) * 3.2; if (free(x, z, 1.2)) barrels(x, z); });
      if (s.kind === 'village' || s.kind === 'fort') {
        // gardens beside the homes, a market by the green, and a well
        houses.forEach((d, i) => { if (i % 2) return; for (let t = 0; t < 5; t++) { const a = dr() * TAU, dd = dr.range(5, 8), x = d[0] + Math.cos(a) * dd, z = d[1] + Math.sin(a) * dd; if (free(x, z, 3.2)) { garden(x, z, dr() * TAU, dr() < .4); break; } } });
        for (let k = 0, made = 0; k < 12 && made < 3; k++) { const a = dr() * TAU, dd = dr.range(6, s.r * .5), lx = Math.cos(a) * dd, lz = Math.sin(a) * dd, [x, z] = W(lx, lz); if (free(x, z, 2.6)) { addStall(lx, lz, a + Math.PI, dr.pick(['#c0392b', '#e0a922', '#2e7fb8', '#3f9a4a', '#8e44ad']), made); made++; } }
        { const [x, z] = W(0, 0); if (free(x, z, 1.6)) { const g = gy(x, z) - .1; P.push({ g: CYL, c: '#9a9286', p: [x, g, z], s: [1.1, .9, 1.1] }); P.push({ g: CYL, c: '#3a6a8a', p: [x, g + .7, z], s: [.85, .22, .85] });
          for (const o of [-.9, .9]) P.push({ g: BOX, c: '#6b4a32', p: [x + o, g, z], s: [.14, 2.4, .14] }); P.push({ g: GAB, c: '#8a3f3f', p: [x, g + 2.4, z], s: [2.4, .8, 1.6] }); colliders.add({ x, z, r: 1.2, bottom: g, top: g + 2.6, s }); } }
      }
      if (s.kind === 'village' || s.kind === 'city') {
        // farmsteads out in the countryside around the town: a cottage with a garden
        for (let k = 0, made = 0; k < 30 && made < (s.kind === 'city' ? 5 : 3); k++) {
          const a = dr() * TAU, dd = s.r + dr.range(28, 90), x = s.x + Math.cos(a) * dd, z = s.z + Math.sin(a) * dd, h = world.heightAt(x, z);
          if (h < 1.5 || h > 70 || Math.abs(world.heightAt(x + 5, z) - world.heightAt(x - 5, z)) > 2.2 || Math.abs(world.heightAt(x, z + 5) - world.heightAt(x, z - 5)) > 2.2) continue;
          if (world.waterAt(x, z) > h - .3 || world.settlementAt(x, z, 12) || !free(x, z, 9)) continue;
          const yaw = Math.atan2(s.x - x, s.z - z) + dr.range(-.4, .4);
          addCottageAt(x, z, h - .3, yaw, dr.range(6, 7.5), dr.range(5.5, 6.5));
          const gx = x + Math.cos(yaw) * 6.5, gz = z - Math.sin(yaw) * 6.5; if (free(gx, gz, 3)) garden(gx, gz, yaw, dr() < .3);
          made++;
        }
      }
    }
    if (!P.length) continue;
    const m = new THREE.Mesh(mergePieces(P), mat); scene.add(m); out.meshes.push(m); s.mesh = m;
    s.spots = spots.length ? spots : [W(0, 0)]; s.doors = houses.length ? houses : s.spots;
    // people
    const count = { city: r.int(24, 34), fort: r.int(7, 10), village: r.int(6, 10), sky: s.great ? 36 : r.int(5, 8) }[s.kind];
    s.humans = [];
    for (let k = 0; k < count; k++) {
      const home = r.pick(s.doors), role = s.kind === 'fort' ? 'guard' : (k === 0 && s.shelter ? 'keeper' : (r() < .2 ? 'farmer' : 'villager'));
      const h = {
        id: s.name + '#' + k, s, name: personName(r), role, x: home[0] + r.range(-2, 2), z: home[1] + r.range(-2, 2), y: 0, yaw: r() * TAU, tx: home[0], tz: home[1], state: 'idle', t: r() * 3, walk: 0, speed: r.range(1.1, 1.6),
        look: { shirt: role === 'guard' ? '#5d6d7e' : r.pick(SHIRTS), pants: r.pick(['#3b3b4f', '#5a4632', '#2f4f6f', '#6b5b4b']), skin: r.pick(SKIN), hair: r.pick(HAIR), kid: r() < .28 }   // about one in four is a child
      };
      dressUp(h, s.kind);
      if (role === 'keeper' && s.shelter) { h.x = s.shelter.x + 3; h.z = s.shelter.z; h.tx = h.x; h.tz = h.z; }
      s.humans.push(h); out.humans.push(h);
    }
    out.all.push(s);
  }
  // secret caves in the hillsides: a dark opening framed by rocks; inside, tunnels and chambers to explore
  { const r = rng(world.seed ^ 0xca7e), caves = world.sites.caves = [], _ = 0;
    const H = (x, z) => world.heightAt(x, z);
    for (let tries = 0; tries < 3000 && caves.length < 12; tries++) {
      const x = (r() - .5) * world.size * .8, z = (r() - .5) * world.size * .8, h = H(x, z);
      if (h < 6 || h > 130 || Math.hypot(x, z) > 1250 || world.settlementAt(x, z, 70) || caves.some(c => Math.hypot(c.x - x, c.z - z) < 260)) continue;
      const gx = (H(x + 3, z) - H(x - 3, z)) / 6, gz = (H(x, z + 3) - H(x, z - 3)) / 6, sl = Math.hypot(gx, gz);
      if (sl < .55 || sl > 1.6) continue;
      const dx = -gx / sl, dz = -gz / sl, yaw = Math.atan2(dx, dz);                       // the opening looks downhill
      const mx = x + dx * .6, mz = z + dz * .6, my = H(x + dx * .6, z + dz * .6) + .5;
      for (let k = 0; k < 10; k++) { r(); r(); r(); r(); } for (let k = 0; k < 4; k++) { r(); r(); r(); r(); r(); r(); }   // same dice as before, so caves stay where they were in older worlds
      const seed = (caves.length + 1) * 101 + (world.seed % 997), mouth = caveMouth(world, mx, my, mz, yaw, seed); scene.add(mouth); mouth.traverse(o => { if (o.isMesh) out.meshes.push(o); });
      const ox = x + dx * 6, oz = z + dz * 6;
      caves.push({ x, z, y: h });
      out.portals.push({ id: 'cave', place: 'cave', seed: caves.length * 101 + (world.seed % 997), name: 'A secret cave', x: mx, z: mz, y: my + 1.2, r: 3.2, ry: 3.5, out: { x: ox, y: H(ox, oz) + .6, z: oz, yaw } });
    } }
  // wild floating islands with nobody living on them, waiting to be found
  if (propModels.island) {
    const r = rng(world.seed ^ 0x51a7), vs = variantsOf(propModels.island), sky = world.sites.sky, isles = world.sites.isles = [], nests = world.sites.territories.filter(t => t.island);
    for (let tries = 0; tries < 400 && isles.length < 14; tries++) {
      let x = (r() - .5) * world.size * .8, z = (r() - .5) * world.size * .8; { const d = Math.hypot(x, z), m = SAFE - 40; if (d > m) { x *= m / d; z *= m / d; } }   // out of the storm
      if (sky.some(s => Math.hypot(s.x - x, s.z - z) < (s.great ? s.r + 200 : 260)) || isles.some(i => Math.hypot(i.x - x, i.z - z) < 180) || nests.some(t => Math.hypot(t.x - x, t.z - z) < 120)) continue;
      const R = r.range(8, 28), y = lift(x, z, R, Math.max(world.heightAt(x, z) + 40 + R * 2.7, 130 + r() * 110)), rot = r() * TAU, it = placeIsland(scene, out, colliders, x, y, z, R, Math.floor(r() * vs.length), rot), top = (x, z) => it.topAt(x, z) ?? y;
      const nt = Math.round(R / 6);
      for (let i = 0; i < nt; i++) { const a = r() * TAU, d = Math.min(r() * R * .6, it.edge(a) * .85), tm = propModels.broad; if (!tm) break; const tv = variantsOf(tm)[i % variantsOf(tm).length], sc = r.range(.9, 1.4), ro = r() * TAU, tx = x + Math.cos(a) * d, tz = z + Math.sin(a) * d, ty = top(tx, tz) - .25;
        for (const part of tv.parts) { const m = new THREE.Mesh(part.geo, part.mat); m.position.set(tx, ty, tz); m.rotation.y = ro; m.scale.setScalar(sc); scene.add(m); out.meshes.push(m); }
        colliders.add(treeSolid(tv, tx, ty, tz, sc)); }
      if (propModels.rock) { const a = r() * TAU, d = R * .5, rv = variantsOf(propModels.rock)[Math.floor(r() * 4) % variantsOf(propModels.rock).length], rx = x + Math.cos(a) * d, rz = z + Math.sin(a) * d, ry = top(rx, rz) - .2; let sc = 1;
        for (const part of rv.parts) { const m = new THREE.Mesh(part.geo, part.mat); m.position.set(rx, ry, rz); m.scale.setScalar(sc = r.range(.8, 1.6)); scene.add(m); out.meshes.push(m); }
        colliders.add({ x: rx, z: rz, r: (rv.size.x + rv.size.z) / 4 * sc, bottom: ry, top: ry + rv.size.y * sc, dome: true }); }   // rounded: small rocks are stepped onto
      isles.push({ x, z, y, r: R });
    }
    // the cloud isle, a prime nest spot held by a rival: a grassy island with its nest place in the middle
    for (const t of nests) {
      const R = 16, k = R / 10, vi = 3 % vs.length, probe = new IslandSolid(propModels.island, vi, t.x, 0, t.z, k, 0);
      placeIsland(scene, out, colliders, t.x, t.y - probe.topAt(t.x, t.z), t.z, R, vi, 0);
    }
  }
  // cobblestones on the city streets and squares: strips laid on the ground, stones drawn in the shader
  if (streets.length) {
    const Pp = [], Cc = [], Ii = [], gh = (x, z) => Math.max(world.heightAt(x, z), .2) + .22;   // a little proud of the ground, so far-away (coarser) land does not cover it
    const vert = (x, z) => { Pp.push(x, gh(x, z), z); const k = .9 + .2 * Math.random(); Cc.push(.56 * k, .53 * k, .5 * k); return Pp.length / 3 - 1; };
    for (const [x0, z0, x1, z1, wd, kind] of streets) {
      if (kind === 'square') { // a round paved square made of rings
        const rings = 10, segs = 36, base = Pp.length / 3;
        vert(x0, z0); for (let i = 1; i <= rings; i++) for (let k = 0; k < segs; k++) { const a = k / segs * TAU, rr = wd / 2 * i / rings; vert(x0 + Math.cos(a) * rr, z0 + Math.sin(a) * rr); }
        for (let k = 0; k < segs; k++) Ii.push(base, base + 1 + (k + 1) % segs, base + 1 + k);
        for (let i = 1; i < rings; i++) for (let k = 0; k < segs; k++) { const a = base + 1 + (i - 1) * segs, b = base + 1 + i * segs, k2 = (k + 1) % segs; Ii.push(a + k, a + k2, b + k, a + k2, b + k2, b + k); }
        continue;
      }
      const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(L / 2)), ux = (x1 - x0) / L, uz = (z1 - z0) / L, sx = -uz * wd / 2, sz = ux * wd / 2, base = Pp.length / 3;
      for (let i = 0; i <= n; i++) { const t = i / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t; vert(x - sx, z - sz); vert(x, z); vert(x + sx, z + sz); }
      for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) { const a = base + i * 3 + j, b = a + 3; Ii.push(a, a + 1, b, a + 1, b + 1, b); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(Pp, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 3)); g.setIndex(Ii); g.computeVertexNormals();
    const cm = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    cm.extensions = { derivatives: true };
    cm.onBeforeCompile = sh => {
      sh.vertexShader = 'varying vec3 vWP;\n' + sh.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n vWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = 'varying vec3 vWP;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        { vec2 q = vWP.xz * vec2(2.1, 2.7); float row = floor(q.y); q.x += mod(row, 2.0) * 0.5 + sin(row * 1.7) * 0.23;
          vec2 c = floor(q), f = fract(q) - 0.5; float h = fract(sin(dot(c, vec2(12.9898, 78.233))) * 43758.5453), h2 = fract(h * 7.31);
          f += (vec2(h, h2) - 0.5) * 0.08;                                                                         // stones not quite in line
          float stone = smoothstep(0.47, 0.33, length(max(abs(f) - vec2(0.1 + 0.05 * h2, 0.07 + 0.04 * h), 0.0)) + 0.3);   // rounded stones, soft gaps
          vec3 tint = mix(vec3(1.0, 0.96, 0.9), vec3(0.9, 0.93, 0.98), h2);
          float dome = 1.0 - 0.35 * dot(f, f) * 4.0;                                                              // stones are rounded on top
          vec3 pat = mix(vec3(0.5), (0.68 + 0.26 * h) * tint * dome, stone);
          float far = clamp(length(fwidth(q)) * 1.2 - 0.2, 0.0, 1.0);                                              // blend to an even tone far away (no shimmer)
          diffuseColor.rgb *= mix(pat, vec3(0.66), far); }`);
    };
    const m = new THREE.Mesh(g, cm); scene.add(m); out.meshes.push(m);
  }
  // windmill sails: one instanced mesh for every mill, turned a little each frame (animateMills)
  if (out.mills.length) {
    const WOOD = '#6b4a32', CLOTH = '#ece3cf', pcs = [{ g: BOX, c: WOOD, p: [0, -.3, 0], s: [.6, .6, .5] }];
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4, ca = Math.cos(a), sa = Math.sin(a);
      pcs.push({ g: BOX, c: WOOD, p: [ca * 3.1, sa * 3.1 - .1, 0], r: [0, 0, a], s: [6.2, .2, .16] });
      pcs.push({ g: BOX, c: CLOTH, p: [ca * 3.7 - sa * .08, sa * 3.7 + ca * .08, -.08], r: [0, 0, a], s: [4.3, 1.05, .05] }); }
    const sailGeo = mergePieces(pcs), mat2 = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    out.millMesh = new THREE.InstancedMesh(sailGeo, mat2, out.mills.length); out.millMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(out.millMesh);
  }
  buildFalls(out, scene);
  return out;
}

// turn the windmill sails (t = seconds); only mills near the camera need it, but they are few
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _v = new THREE.Vector3(), _s = new THREE.Vector3();
// how far a waterfall has curved out from its lip after dropping dy
export const fallOut = dy => 1.5 + 2.3 * Math.sqrt(dy);
let fallTex = null;
function waterfallTexture() {
  if (fallTex) return fallTex;
  const c = document.createElement('canvas'); c.width = 64; c.height = 256; const x = c.getContext('2d');
  x.fillStyle = 'rgba(205,230,246,.72)'; x.fillRect(0, 0, 64, 256);
  for (let i = 0; i < 70; i++) { const px = Math.random() * 64, w = 1 + Math.random() * 3, y0 = Math.random() * 256, h = 30 + Math.random() * 120, a = .25 + Math.random() * .6;
    const g = x.createLinearGradient(0, y0, 0, y0 + h); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(.5, `rgba(255,255,255,${a})`); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; for (const o of [-256, 0, 256]) x.fillRect(px, y0 + o, w, h); }
  fallTex = new THREE.CanvasTexture(c); fallTex.wrapS = fallTex.wrapT = THREE.RepeatWrapping;
  return fallTex;
}
// long falling ribbons of water from the great city's spouts down to the sea
function buildFalls(out, scene) {
  if (!out.falls.length) return;
  const tex = waterfallTexture(), mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide, color: 0xffffff });
  const pos = [], uv = [], idx = [];
  for (const f of out.falls) {
    const N = 48, M = 5, px = -f.dz, pz = f.dx;
    for (let i = 0; i <= N; i++) {
      const t = i / N, dy = (f.y + 1) * t * t, o = fallOut(dy), wd = f.w * (1 + dy / 90), y = f.y - dy;
      for (let j = 0; j <= M; j++) { const u = j / M - .5, bow = (1 - 4 * u * u) * (.6 + dy * .02);
        pos.push(f.x + f.dx * (o + bow) + px * u * wd, y, f.z + f.dz * (o + bow) + pz * u * wd); uv.push(j / M * (wd / 10), dy / 26); }
    }
    const b = pos.length / 3 - (N + 1) * (M + 1);
    for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const a = b + i * (M + 1) + j; idx.push(a, a + M + 1, a + 1, a + 1, a + M + 1, a + M + 2); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  g.computeBoundingSphere();
  const m = new THREE.Mesh(g, mat); m.renderOrder = 2; scene.add(m); out.meshes.push(m); out.fallTex = tex;
}

export function animateMills(out, t) {
  if (out.fallTex) out.fallTex.offset.y = 1 - (t * 1.3) % 1;
  if (!out.millMesh) return;
  out.mills.forEach((m, i) => {
    const hx = 0, hy = 8.0 * m.k, hz = 2.42 * m.k, cs = Math.cos(m.yaw), sn = Math.sin(m.yaw);
    _v.set(m.x + hx * cs + hz * sn, m.y + hy, m.z - hx * sn + hz * cs);
    _e.set(0, m.yaw, t * .7 + m.spin); _q.setFromEuler(_e); _m4.compose(_v, _q, _s.set(m.k, m.k, m.k)); out.millMesh.setMatrixAt(i, _m4);
  });
  out.millMesh.instanceMatrix.needsUpdate = true;
}

// a floating island model with its lip at height y and radius about R; returns its solid shape (null without the models)
function placeIsland(scene, out, colliders, x, y, z, R, vi, rot) {
  const im = propModels.island; if (!im) return null;
  const vs = variantsOf(im), v = vs[Math.abs(vi) % vs.length], k = R / 10;
  for (const part of v.parts) { const m = new THREE.Mesh(part.geo, part.mat); m.position.set(x, y, z); m.rotation.y = rot; m.scale.set(k, k, k); scene.add(m); out.meshes.push(m); }
  const it = new IslandSolid(im, vi, x, y, z, k, rot); colliders.islands.push(it); return it;
}
// a tree on an island: its trunk blocks the way, its crown can be landed on
const treeSolid = (v, x, y, z, sc) => ({ x, z, r: .4 * sc, bottom: y, top: y + v.size.y * sc * .93, perch: 1.8 * sc });

// Colliders: oriented boxes {x,z,ang,hx,hz,bottom,top} or circles {x,z,r,bottom,top}.
// Push a body (pos, radius, height) out of solids; returns highest surface under it.
// part = a piece of the dragon's body (head, tail...) rather than the dragon itself: the island it stands on doesn't push those.
export function collide(grid, pos, rad, height, onTop, part) {
  let floor = -1e9;
  if (!part) { grid.standing = null; grid.onBridge = false; }
  grid.query(pos.x, pos.z, rad + 30, c => {
    const dx = pos.x - c.x, dz = pos.z - c.z;
    if (c.r !== undefined) {
      const d = Math.hypot(dx, dz), R = c.r + rad;
      if (c.perch && d < c.perch && pos.y >= c.top - .7) { if (c.top > floor) floor = c.top; return; }
      if (d >= R) return;
      if (c.dome) { const e = Math.max(0, d - rad), at = q => c.bottom + (c.top - c.bottom) * Math.sqrt(Math.max(0, 1 - (q / c.r) ** 2)) ** .6; if (pos.y >= at(e) - Math.max(.7, rad)) { if (d < c.r) floor = Math.max(floor, at(d)); return; } }
      if (pos.y >= c.top - .6) { if (d < c.r + rad * .3 && c.top > floor) floor = c.top; return; }
      if (pos.y + height < c.bottom) return;
      const k = R / (d || .01); pos.x = c.x + dx * k; pos.z = c.z + dz * k;
    } else {
      const cs = Math.cos(c.ang), sn = Math.sin(c.ang);
      // world -> local (inverse of rotation.y = ang)
      let lx = dx * cs - dz * sn, lz = dx * sn + dz * cs;
      const ex = c.hx + rad, ez = c.hz + rad;
      if (Math.abs(lx) >= ex || Math.abs(lz) >= ez) return;
      if (c.slope !== undefined) { const t = c.top + c.slope * Math.max(-c.hx, Math.min(c.hx, lx)); if (pos.y >= t - 1.6) { if (Math.abs(lz) < c.hz + rad * .3) { if (t > floor) floor = t; if (!part && pos.y < t + 1) grid.onBridge = true; } } return; }   // a bridge: walk on it, or pass underneath
      if (pos.y >= c.top - .6) { if (Math.abs(lx) < c.hx + rad * .3 && Math.abs(lz) < c.hz + rad * .3 && c.top > floor) floor = c.top; return; }
      if (pos.y + height < c.bottom) return;
      const px = ex - Math.abs(lx), pz = ez - Math.abs(lz);
      if (px < pz) lx = Math.sign(lx || 1) * ex; else lz = Math.sign(lz || 1) * ez;
      pos.x = c.x + lx * cs + lz * sn; pos.z = c.z - lx * sn + lz * cs;
      if (onTop) onTop(c);
    }
  });
  // on a rope bridge the island at its end is a step up, not a wall
  if (grid.islands && !(part && grid.onBridge)) for (const it of grid.islands) {
    if (part && it === grid.standing) continue;
    const f = it.collide(pos, rad, height, !part && grid.onBridge); if (f > floor) { floor = f; if (!part) grid.standing = it; }
  }
  return floor;
}
