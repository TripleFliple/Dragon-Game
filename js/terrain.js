// Renders the generated world: terrain chunks with distance-based detail,
// sea, rivers and lakes, lava, and instanced trees/rocks per chunk.
// Only chunks near the camera exist on the GPU at full detail.

import { WORLD } from './config.js';
import { makeTreeGeometry, FRUIT_COLOR, propModels, variantsOf, WIND } from './models.js';
import { NOWATER } from './worldgen.js';
import { makeWaterMaterial } from './water.js';
const THREE = window.THREE, clamp01 = v => Math.max(0, Math.min(1, v));

export class Terrain {
  constructor(world, scene, quality, foodGrid) {
    this.w = world; this.scene = scene; this.q = quality; this.foodGrid = foodGrid;
    this.group = new THREE.Group(); scene.add(this.group);
    const CN = world.chunkN; this.CN = CN; this.CS = world.size / CN;
    this.chunks = [];
    for (let cz = 0; cz < CN; cz++) for (let cx = 0; cx < CN; cx++) this.chunks.push({ cx, cz, lods: [], mesh: null, lod: -1, water: null, props: null, foods: [], x: -world.half + (cx + .5) * this.CS, z: -world.half + (cz + .5) * this.CS });
    this.mat = new THREE.MeshPhongMaterial({ vertexColors: true, map: detailTexture(), shininess: 4, specular: 0x000000 }); // per-pixel light: no triangle shading
    // two scales of detail so the ground never shows an obvious repeat
    // texture is projected from three sides (triplanar) so steep cliffs don't show stretched streaks
    this.mat.onBeforeCompile = sh => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vTP; varying vec3 vTN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTP = position / 7.; vTN = normal;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTP; varying vec3 vTN;').replace('#include <map_fragment>', `
        vec3 bw = pow(abs(normalize(vTN)), vec3(4.)); bw /= (bw.x + bw.y + bw.z);
        float top = texture2D(map, vTP.xz).r * texture2D(map, vTP.xz * .137 + vec2(.31, .77)).r * 1.18;
        float sx = pow(texture2D(map, vTP.zy * vec2(1., 1.6)).r * texture2D(map, vTP.zy * .21).r, 1.6) * 1.55, sz = pow(texture2D(map, vTP.xy * vec2(1., 1.6)).r * texture2D(map, vTP.xy * .21).r, 1.6) * 1.55;
        diffuseColor.rgb *= top * bw.y + sx * bw.x + sz * bw.z;`).replace('#include <color_fragment>', `#include <color_fragment>
        { float lum = dot(diffuseColor.rgb, vec3(.3, .55, .15)); vec3 c = diffuseColor.rgb; c = mix(c, vec3(c.r * .82, c.g * .98, c.b * 1.12), smoothstep(1.2, 1.8, c.r / max(c.g, .01)) * .6); diffuseColor.rgb = mix(vec3(lum), c, .7) * vec3(1.02, 1., .96);
          float steep = 1. - smoothstep(.5, .82, normalize(vTN).y), band = .93 + .07 * sin(vTP.y * 13. + sin(vTP.x * 1.7 + vTP.z * 1.3) * 3.5 + sin(vTP.z * 3.1) * 1.2);   // rock layers on steep slopes
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.95, .92, .88) * band, steep * .55 * (1. - smoothstep(.7, .9, lum)));
          float snowK = smoothstep(.72, .9, lum);   // snow: a touch cooler and less glaring, with soft drifts from the detail texture
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.88, .92, .98) * (.84 + .2 * top), snowK); }   // a painter's grade: calmer, slightly warmer ground colours`);
    };
    this.waterMat = makeWaterMaterial(world); this.riverMat = this.waterMat;
    this.propMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }); // leaves and fronds are seen from both sides
    this.treeGeo = {};
    // sea plane follows the camera so it reaches the horizon
    this.sea = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), this.waterMat); this.sea.rotation.x = -Math.PI / 2; this.sea.renderOrder = 1; scene.add(this.sea);
    this.buildOuterFloor();
    // lava lakes in craters
    for (const v of world.sites.volcanoes) {
      const lava = new THREE.Mesh(new THREE.CircleGeometry(v.crater * .9, 24), new THREE.MeshBasicMaterial({ color: '#ff6a1a' }));
      lava.rotation.x = -Math.PI / 2; lava.position.set(v.x, v.lavaY, v.z); this.group.add(lava);
    }
    this.frame = 0;
  }
  // the sea floor beyond the height map (World.outerHeight), one mesh per side with a rounded corner; drawn only when near
  buildOuterFloor() {
    const w = this.w, { V, N, C, H, cell, half } = w, ROWS = [0, 4, 9, 15, 22, 31, 42, 55, 70, 88, 110, 140, 180, 230, 300, 380, 900], R = ROWS.length, deep = [C[0], C[1], C[2]], sand = [217, 197, 138];
    this.outer = [];
    for (let s = 0; s < 4; s++) {
      const a0 = s * Math.PI / 2, rim = [];      // each side runs along the border, then fans round the corner at its end
      for (let k = 0; k <= N; k++) { const g = [[k, 0], [N, k], [N - k, N], [0, N - k]][s]; rim.push([g[0], g[1], a0 - Math.PI / 2]); }
      const last = rim[N]; for (let q = 1; q <= 10; q++) rim.push([last[0], last[1], a0 - Math.PI / 2 + q / 10 * Math.PI / 2]);
      const P = [], K = [], UV = [], Nn = [], idx = [], n = rim.length, E = 3;
      rim.forEach(([ix, iz, a]) => {
        const i = iz * V + ix, x0 = ix * cell - half, z0 = iz * cell - half, wd = w.outerWidth(x0, z0, H[i]), ca = Math.cos(a), sa = Math.sin(a);
        for (const d of ROWS) {
          const x = x0 + ca * d, z = z0 + sa * d, h = d ? w.outerHeight(x, z) : H[i], k = clamp01(d / wd), u = h < 3 && H[i] > 0 ? clamp01((3 - h) / 2.5) : 0;
          P.push(x, h, z); UV.push(x / 7, z / 7);
          for (let c = 0; c < 3; c++) { const e = C[i * 3 + c] * (1 - u) + sand[c] * u; K.push((e + (deep[c] - e) * k * k) / 255); }
          const nx = w.heightAt(x - E, z) - w.heightAt(x + E, z), nz = w.heightAt(x, z - E) - w.heightAt(x, z + E), l = Math.hypot(nx, 2 * E, nz); Nn.push(nx / l, 2 * E / l, nz / l);
        }
      });
      for (let k = 0; k < n - 1; k++) for (let r = 0; r < R - 1; r++) { const i = k * R + r; idx.push(i, i + R, i + 1, i + 1, i + R, i + R + 1); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
      g.setIndex(idx); g.computeBoundingSphere(); const m = new THREE.Mesh(g, this.mat); m.visible = false; this.group.add(m); this.outer.push(m);
    }
  }
  buildChunkGeo(c, step) {
    const w = this.w, V = w.V, H = w.H, C = w.C, n = WORLD.chunkCells / step, ix0 = c.cx * WORLD.chunkCells, iz0 = c.cz * WORLD.chunkCells;
    const vn = (n + 1) * (n + 1), sk = 4 * (n + 1);
    const P = new Float32Array((vn + sk) * 3), N = new Float32Array((vn + sk) * 3), Cl = new Float32Array((vn + sk) * 3), UV = new Float32Array((vn + sk) * 2);
    const cell = w.cell, half = w.half;
    let v = 0;
    const put = (ix, iz, drop) => {
      const i = iz * V + ix, x = ix * cell - half, z = iz * cell - half;
      P[v * 3] = x; P[v * 3 + 1] = H[i] - drop; P[v * 3 + 2] = z;
      const l = Math.max(0, ix - step), r = Math.min(w.N, ix + step), d = Math.max(0, iz - step), u = Math.min(w.N, iz + step);
      let nx = (H[iz * V + l] - H[iz * V + r]) / ((r - l) * cell), nz = (H[d * V + ix] - H[u * V + ix]) / ((u - d) * cell), ln = Math.hypot(nx, 1, nz);
      N[v * 3] = nx / ln; N[v * 3 + 1] = 1 / ln; N[v * 3 + 2] = nz / ln;
      Cl[v * 3] = C[i * 3] / 255; Cl[v * 3 + 1] = C[i * 3 + 1] / 255; Cl[v * 3 + 2] = C[i * 3 + 2] / 255;
      UV[v * 2] = x / 7; UV[v * 2 + 1] = z / 7; v++;
    };
    for (let b = 0; b <= n; b++) for (let a = 0; a <= n; a++) put(ix0 + a * step, iz0 + b * step, 0);
    const idx = [];
    for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) { const i = b * (n + 1) + a; idx.push(i, i + n + 1, i + 1, i + 1, i + n + 1, i + n + 2); }
    // skirts hide cracks between chunks of different detail
    const drop = 4 * step, edges = [[], [], [], []];
    for (let k = 0; k <= n; k++) { edges[0].push([k, 0]); edges[1].push([n, k]); edges[2].push([n - k, n]); edges[3].push([0, n - k]); }
    for (const e of edges) {
      const start = v;
      for (const [a, b] of e) put(ix0 + a * step, iz0 + b * step, drop);
      for (let k = 0; k < n; k++) { const t0 = e[k][1] * (n + 1) + e[k][0], t1 = e[k + 1][1] * (n + 1) + e[k + 1][0], s0 = start + k, s1 = start + k + 1; idx.push(t0, s0, t1, t1, s0, s1); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
    g.setAttribute('color', new THREE.BufferAttribute(Cl, 3)); g.setAttribute('uv', new THREE.BufferAttribute(UV, 2));
    g.setIndex(idx); g.computeBoundingSphere();
    return g;
  }
  // extra-detailed ground for the chunks right around the player: 2x the grid,
  // heights follow smooth curves between grid points (no flat facets)
  buildFineGeo(c) {
    const w = this.w, V = w.V, C = w.C, S = 2, n = WORLD.chunkCells * S, gx0 = c.cx * WORLD.chunkCells, gz0 = c.cz * WORLD.chunkCells;
    const vn = (n + 1) * (n + 1), sk = 4 * (n + 1), cell = w.cell, half = w.half, N = w.N;
    const P = new Float32Array((vn + sk) * 3), Nn = new Float32Array((vn + sk) * 3), Cl = new Float32Array((vn + sk) * 3), UV = new Float32Array((vn + sk) * 2);
    const hAt = (gx, gz) => { gx = Math.max(0, Math.min(N, gx)); gz = Math.max(0, Math.min(N, gz)); let ix = Math.floor(gx), iz = Math.floor(gz); if (ix >= N) ix = N - 1; if (iz >= N) iz = N - 1; return w.gridHeight(ix, iz, gx - ix, gz - iz); };
    // heights on the fine grid, with a 1-sample border for normals
    const M = n + 3, HF = new Float32Array(M * M);
    for (let b = 0; b < M; b++) for (let a = 0; a < M; a++) HF[b * M + a] = hAt(gx0 + (a - 1) / S, gz0 + (b - 1) / S);
    let v = 0;
    const put = (a, b, drop) => {
      const gx = gx0 + a / S, gz = gz0 + b / S, x = gx * cell - half, z = gz * cell - half, h = HF[(b + 1) * M + a + 1];
      P[v * 3] = x; P[v * 3 + 1] = h - drop; P[v * 3 + 2] = z;
      const nx = (HF[(b + 1) * M + a] - HF[(b + 1) * M + a + 2]) / (2 * cell / S), nz = (HF[b * M + a + 1] - HF[(b + 2) * M + a + 1]) / (2 * cell / S), ln = Math.hypot(nx, 1, nz);
      Nn[v * 3] = nx / ln; Nn[v * 3 + 1] = 1 / ln; Nn[v * 3 + 2] = nz / ln;
      const ix = Math.min(N - 1, Math.floor(gx)), iz = Math.min(N - 1, Math.floor(gz)), tx = gx - ix, tz = gz - iz, i = iz * V + ix;
      for (let k = 0; k < 3; k++) { const c0 = C[i * 3 + k], c1 = C[(i + 1) * 3 + k], c2 = C[(i + V) * 3 + k], c3 = C[(i + V + 1) * 3 + k]; Cl[v * 3 + k] = ((c0 + (c1 - c0) * tx) * (1 - tz) + (c2 + (c3 - c2) * tx) * tz) / 255; }
      UV[v * 2] = x / 7; UV[v * 2 + 1] = z / 7; v++;
    };
    for (let b = 0; b <= n; b++) for (let a = 0; a <= n; a++) put(a, b, 0);
    const idx = [];
    for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) { const i = b * (n + 1) + a; idx.push(i, i + n + 1, i + 1, i + 1, i + n + 1, i + n + 2); }
    const edges = [[], [], [], []];
    for (let k = 0; k <= n; k++) { edges[0].push([k, 0]); edges[1].push([n, k]); edges[2].push([n - k, n]); edges[3].push([0, n - k]); }
    for (const e of edges) {
      const start = v;
      for (const [a, b] of e) put(a, b, 3);
      for (let k = 0; k < n; k++) { const t0 = e[k][1] * (n + 1) + e[k][0], t1 = e[k + 1][1] * (n + 1) + e[k + 1][0], s0 = start + k, s1 = start + k + 1; idx.push(t0, s0, t1, t1, s0, s1); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Nn, 3));
    g.setAttribute('color', new THREE.BufferAttribute(Cl, 3)); g.setAttribute('uv', new THREE.BufferAttribute(UV, 2));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(idx), 1)); g.computeBoundingSphere();
    return g;
  }
  buildWater(c) {
    const w = this.w, V = w.V, W = w.W, cell = w.cell, half = w.half, ix0 = c.cx * WORLD.chunkCells, iz0 = c.cz * WORLD.chunkCells, n = WORLD.chunkCells;
    const P = [];
    if (!this.WL) {
      // one continuous water level per grid corner: dry corners next to water take
      // their wettest neighbor's level, so neighboring cells share edges (no steps or cracks)
      const WL = this.WL = new Float32Array(V * V);
      for (let z = 0; z < V; z++) for (let x = 0; x < V; x++) {
        const i = z * V + x; let wl = W[i];
        if (!(wl > 0.05)) {
          // dry corner: average of the wet neighbors, but always tucked just under the
          // ground here, so on slopes the surface never hangs out over the bank
          let s = 0, k = 0; for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, zz = z + dz; if (xx < 0 || zz < 0 || xx >= V || zz >= V) continue; const w2 = W[zz * V + xx]; if (w2 > 0.05) { s += w2; k++; } }
          wl = k ? s / k : NOWATER;      // the flat surface carries on under the bank; the water picture trims it at the shore
        }
        WL[i] = wl;
      }
      // gentle smoothing along rivers, falls and where they meet lakes: no lumps or steps (still lakes stay flat)
      for (let it = 0; it < 4; it++) {
        const S = WL.slice();
        for (let z = 1; z < V - 1; z++) for (let x = 1; x < V - 1; x++) {
          const i = z * V + x; if (S[i] === NOWATER) continue; let s = 0, k = 0;
          for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { const v = S[i + dz * V + dx]; if (v !== NOWATER) { s += v; k++; } }
          WL[i] = s / k;
        }
      }
    }
    const WL = this.WL;
    for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) {
      const ix = ix0 + a, iz = iz0 + b; if (ix >= V - 1 || iz >= V - 1) continue;
      const i = iz * V + ix, q = [i, i + 1, i + V, i + V + 1];
      let mx = NOWATER; for (const j of q) if (W[j] > mx) mx = W[j];
      if (mx <= 0.05) continue;
      // corners without water take the cell's level; the surface runs under the
      // banks so the shoreline is where the ground cuts through it (no square edges)
      const y = q.map(j => WL[j] !== NOWATER ? WL[j] : mx);
      const x0 = ix * cell - half, z0 = iz * cell - half, x1 = x0 + cell, z1 = z0 + cell;
      P.push(x0, y[0], z0, x0, y[2], z1, x1, y[1], z0, x1, y[1], z0, x0, y[2], z1, x1, y[3], z1);
    }
    if (!P.length) return null;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeBoundingSphere();
    // smooth normals from the shared corner levels (rapids shade as a curved sheet, not facets)
    const Nn = new Float32Array(P.length), lv = (ix, iz) => { ix = Math.max(0, Math.min(V - 1, ix)); iz = Math.max(0, Math.min(V - 1, iz)); const v = WL[iz * V + ix]; return v !== NOWATER ? v : null; };
    for (let k = 0; k < P.length; k += 3) {
      const ix = Math.round((P[k] + half) / cell), iz = Math.round((P[k + 2] + half) / cell), y = P[k + 1];
      const l = lv(ix - 1, iz) ?? y, r = lv(ix + 1, iz) ?? y, d = lv(ix, iz - 1) ?? y, u = lv(ix, iz + 1) ?? y;
      const nx = l - r, nz = d - u, ny = 2 * cell, m = Math.hypot(nx, ny, nz); Nn[k] = nx / m; Nn[k + 1] = ny / m; Nn[k + 2] = nz / m;
    }
    g.setAttribute('normal', new THREE.BufferAttribute(Nn, 3));
    g.setAttribute('inland', new THREE.BufferAttribute(new Float32Array(P.length / 3).fill(1), 1)); // trimmed by the wet map (the sea is not)
    const m = new THREE.Mesh(g, this.riverMat); m.renderOrder = 1; return m;
  }
  treeGeom(type, detail) { const k = type + (detail ? '' : '_far'); return this.treeGeo[k] || (this.treeGeo[k] = makeTreeGeometry(type, !detail)); }
  propMatrix(p, out) { this._d = this._d || new THREE.Object3D(); const d = this._d; d.position.set(p.x, p.y - .15, p.z); d.rotation.set(0, p.rot, 0); d.scale.setScalar(p.type === 'giant' ? 1 : p.s); d.updateMatrix(); return out.copy(d.matrix); }
  // Props within q.propModel of the camera are drawn with the pipeline model (one instanced
  // mesh per type, rebuilt as the camera moves) and hidden in their chunk's placeholder mesh.
  updateModelRing(camPos) {
    WIND.value = performance.now() / 1000;
    const R = this.q.propModel || 0;
    if (this.ringAt && Math.hypot(camPos.x - this.ringAt.x, camPos.z - this.ringAt.z) < 10 && this.ringR === R) return;
    this.ringAt = { x: camPos.x, z: camPos.z }; this.ringR = R;
    this.ring = this.ring || {}; const m4 = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0), fill = {};
    for (const c of this.chunks) {
      if (!c.props) continue;
      const near = Math.hypot(c.x - camPos.x, c.z - camPos.z) < R + this.CS * .75;
      if (!near && !c.ringHidden) continue;
      c.ringHidden = false;
      for (const im of c.props.children) {
        const type = im.userData.type, list = im.userData.list; if (!list) continue;
        let changed = false;
        list.forEach((p, i) => {
          const inRing = near && propModels[type] && Math.hypot(p.x - camPos.x, p.z - camPos.z) < R;
          if (inRing) { (fill[type] = fill[type] || []).push(p); c.ringHidden = true; }
          if (inRing !== !!p.inRing) { p.inRing = inRing; im.setMatrixAt(i, inRing ? zero : this.propMatrix(p, m4)); changed = true; }
        });
        if (changed) im.instanceMatrix.needsUpdate = true;
      }
    }
    const col = new THREE.Color();
    for (const type in propModels) {
      if (!this.makeTreeGeometryOK(type)) continue;
      const vs = variantsOf(propModels[type]), all = fill[type] || [];
      vs.forEach((v, vi) => {
        const items = vs.length > 1 ? all.filter(p => Math.floor(p.rot * 977) % vs.length === vi) : all;
        v.parts.forEach((part, pi) => {
          const key = type + '/' + vi + '/' + pi; let im = this.ring[key];
          if (!im || im.userData.cap < items.length) {
            if (im) this.group.remove(im);
            im = new THREE.InstancedMesh(part.geo, part.mat, Math.max(32, Math.ceil(items.length * 1.5)));
            im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(im.count * 3).fill(1), 3); // every ring mesh has one (they share materials)
            im.userData.cap = im.count; im.frustumCulled = false; this.ring[key] = im; this.group.add(im);
          }
          const leafy = part.name === 'leaves' || part.name === 'foliage';
          items.forEach((p, i) => {
            im.setMatrixAt(i, this.propMatrix(p, m4));
            const h = Math.sin(p.x * 12.9898 + p.z * 78.233) * 43758.5453 % 1; // steady per tree
            if (leafy) col.setRGB(.92 + .16 * h, .95 + .1 * Math.abs(h), .9 - .12 * h); else col.setRGB(.95 + .1 * h, .95 + .1 * h, .95 + .1 * h);
            im.setColorAt(i, col);
          });
          im.count = items.length; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
        });
      });
    }
  }
  rebuildProps(c) { this.group.remove(c.props); c.props.children.forEach(m => m.dispose && m.dispose()); for (const f of c.foods) this.foodGrid.remove(f); c.props = this.buildProps(c); this.group.add(c.props); this.ringAt = null; }
  makeTreeGeometryOK(type) { return type !== 'cottage' && type !== 'island'; } // buildings are placed by settlements.js
  buildProps(c) {
    const list = this.w.props[c.cz * this.CN + c.cx], byType = {};
    for (const p of list) (byType[p.type] = byType[p.type] || []).push(p);
    const grp = new THREE.Group(), m4 = new THREE.Matrix4();
    for (const type in byType) {
      const pm = this.makeTreeGeometryOK(type) && propModels[type];
      if (pm) { // far-away versions of the world models, one mesh per look
        const vs = variantsOf(pm), col = new THREE.Color();
        vs.forEach((v, vi) => {
          const arr = vs.length > 1 ? byType[type].filter(p => Math.floor(p.rot * 977) % vs.length === vi) : byType[type];
          if (!arr.length || !v.far) return;
          const im = new THREE.InstancedMesh(c.propsDetail ? v.far.geo : v.far2.geo, v.far.mat, arr.length); im.userData.v = v;
          im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(arr.length * 3).fill(1), 3);
          arr.forEach((p, i) => { p.inRing = false; im.setMatrixAt(i, this.propMatrix(p, m4)); const h = Math.sin(p.x * 12.9898 + p.z * 78.233) * 43758.5453 % 1; col.setRGB(.92 + .16 * h, .95 + .1 * Math.abs(h), .9 - .12 * h); im.setColorAt(i, col); });
          im.frustumCulled = false; im.userData.type = type; im.userData.list = arr; im.userData.model = true; grp.add(im);
        });
        continue;
      }
      const arr = byType[type], geo = this.treeGeom(type, c.propsDetail);
      const im = new THREE.InstancedMesh(geo, this.propMat, arr.length);
      arr.forEach((p, i) => { p.inRing = false; im.setMatrixAt(i, this.propMatrix(p, m4)); });
      im.frustumCulled = false; // instances span the chunk, not the geometry's origin
      im.userData.type = type; im.userData.list = arr; grp.add(im);
    }
    // fruit lying under fruit trees (rendered by the food system)
    c.foods = [];
    let k = 0;
    for (const p of list) {
      if (!p.fruit) continue;
      const a = p.rot * 3.1, r = (p.cr || 1) * .6 + 1.2, x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r, y = this.w.heightAt(x, z);
      if (y < this.w.waterAt(x, z) + .1) continue;
      const f = { x, y: y + .25, z, kind: 'fruit', color: FRUIT_COLOR[p.type] || '#ff4d5a', alive: true, t: 0, id: c.cx + ':' + c.cz + ':' + (k++) };
      c.foods.push(f); this.foodGrid.add(f);
      if (p.climb && Math.sin(p.rot * 7) > .55) { const f2 = { x: p.x + .4, y: p.top + .25, z: p.z, kind: 'fruit', color: '#ffd23f', golden: true, alive: true, t: 0 }; c.foods.push(f2); this.foodGrid.add(f2); }
    }
    return grp;
  }
  update(camPos) {
    // stagger work: a few chunks per frame, nearest first
    const q = this.q, lodD = q.lod;
    this.sea.position.set(camPos.x, 0, camPos.z); this.sea.scale.setScalar(1 + Math.max(0, camPos.y - 300) / 400); // the sea always reaches the horizon
    let built = 0; const up = Math.max(0, camPos.y - 150);
    const hf = this.w.half, seen = lodD[2] + up * 2.2, O = this.outer; O[0].visible = camPos.z < seen - hf; O[1].visible = camPos.x > hf - seen; O[2].visible = camPos.z > hf - seen; O[3].visible = camPos.x < seen - hf;
    const order = this.chunks.map(c => [c, Math.hypot(c.x - camPos.x, c.z - camPos.z)]).sort((a, b) => a[1] - b[1]);
    for (const [c, d0] of order) {
      const d = Math.max(0, d0 - this.CS * .7);
      const far = Math.hypot(d, up);                                       // from high up the land is simpler but reaches further
      const want = far < lodD[0] ? 0 : far < lodD[1] ? 1 : d < lodD[2] + up * 2.2 ? 2 : -1;
      if (want !== c.lod) {
        if (want >= 0 && !c.lods[want]) { if (built > 2) continue; c.lods[want] = this.buildChunkGeo(c, [1, 2, 4][want]); built++; }
        if (!c.mesh) { c.mesh = new THREE.Mesh(c.lods[Math.max(0, want)] || c.lods.find(Boolean), this.mat); this.group.add(c.mesh); }
        if (want < 0) c.mesh.visible = false; else { c.mesh.geometry = c.lods[want]; c.mesh.visible = true; }
        c.lod = want;
        if (want >= 0 && want <= 1 && c.water === undefined) { /* computed below */ }
      }
      // rivers & lakes
      if (c.lod >= 0 && c.water === null && built < 4) { c.water = this.buildWater(c) || false; if (c.water) this.group.add(c.water); built++; }
      if (c.water) c.water.visible = c.lod >= 0;
      // fine detail for the nearest chunks (distance to the chunk's square, not its center)
      if (c.mesh && c.lod === 0) {
        const h2 = this.CS / 2, rd = Math.hypot(Math.max(0, Math.abs(camPos.x - c.x) - h2), Math.max(0, Math.abs(camPos.z - c.z) - h2));
        const wantFine = rd < (q.fine || 0);
        if (wantFine && !c.fineGeo && built < 2) { c.fineGeo = this.buildFineGeo(c); built += 2; }
        if (wantFine && c.fineGeo) c.mesh.geometry = c.fineGeo;
        else { c.mesh.geometry = c.lods[0]; if (c.fineGeo && rd > (q.fine || 0) + 120) { c.fineGeo.dispose(); c.fineGeo = null; } }
      }
      // props
      const near = d0 < q.treeDist;
      const detail = d0 < (q.treeDetail || 0);
      if (near && !c.props && built < 4) { c.propsDetail = detail; c.props = this.buildProps(c); this.group.add(c.props); built++; this.ringAt = null; }
      else if (c.props && c.propsDetail !== detail) { c.propsDetail = detail; for (const im of c.props.children) if (im.userData.model) im.geometry = detail ? im.userData.v.far.geo : im.userData.v.far2.geo; else if (im.userData.type) im.geometry = this.treeGeom(im.userData.type, detail); }
      else if (!near && c.props && d0 > q.treeDist + 120) { this.group.remove(c.props); c.props.children.forEach(m => m.dispose && m.dispose()); c.propsDetail = undefined; c.props = null; for (const f of c.foods) this.foodGrid.remove(f); c.foods = []; }
    }
    this.updateModelRing(camPos);
  }
  // how many chunks are fully ready around a point (for the loading screen)
  readyAround(p, r) { return this.chunks.filter(c => Math.hypot(c.x - p.x, c.z - p.z) < r).every(c => c.lod === 0 && c.props); }
}

function detailTexture() {
  // soft fractal noise (tileable), values around 0.85..1.0
  const S = 256, cv = document.createElement('canvas'); cv.width = cv.height = S; const x = cv.getContext('2d'), img = x.createImageData(S, S);
  const layer = (g) => { const v = new Float32Array(g * g).map(() => Math.random()); return (px, py) => { const fx = px / S * g, fy = py / S * g, ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy, sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty); const at = (a, b) => v[((b % g) * g) + (a % g)]; return (at(ix, iy) * (1 - sx) + at(ix + 1, iy) * sx) * (1 - sy) + (at(ix, iy + 1) * (1 - sx) + at(ix + 1, iy + 1) * sx) * sy; }; };
  const L = [layer(4), layer(8), layer(16), layer(32), layer(64)], A = [.35, .25, .18, .12, .1];
  for (let py = 0; py < S; py++) for (let px = 0; px < S; px++) { let n = 0; for (let k = 0; k < L.length; k++) n += L[k](px, py) * A[k]; const v = 200 + n * 55; const o = (py * S + px) * 4; img.data[o] = img.data[o + 1] = img.data[o + 2] = v; img.data[o + 3] = 255; }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}
