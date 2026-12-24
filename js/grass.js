// Swaying grass tufts around the player. One instanced draw call; positions are
// re-laid on a jittered grid that follows the player, only on grassy ground.
// Sway runs on the GPU. Tufts shrink toward the edge so there is no hard border.

import { BI } from './config.js';
const THREE = window.THREE;

const GRASSY = new Set(['meadow', 'forest', 'jungle', 'savanna', 'taiga', 'swamp'].map(b => BI[b]));

function tuftGeometry() {
  // three thin curved blades fanned around the center
  const P = [], C = [];
  for (let k = 0; k < 5; k++) {
    const a = k / 5 * Math.PI + .3, ca = Math.cos(a), sa = Math.sin(a), lean = (k - 2) * .14, w = .09;
    const base = [[-w, 0], [w, 0]], mid = [[-w * .6, .55], [w * .6, .55]], tip = [0, 1];
    const pt = (x, y) => [x * ca + lean * y * y * sa, y, x * sa - lean * y * y * ca];
    const tri = (p, q, r) => { for (const v of [p, q, r]) { P.push(...v); C.push(v[1]); } };
    const b0 = pt(...base[0]), b1 = pt(...base[1]), m0 = pt(...mid[0]), m1 = pt(...mid[1]), t = pt(...tip);
    tri(b0, b1, m1); tri(b0, m1, m0); tri(m0, m1, t);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(P.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute('ht', new THREE.Float32BufferAttribute(C, 1));
  return g;
}

export class Grass {
  constructor(world, scene, quality) {
    this.w = world;
    // quality.grass = reach in meters; tufts thin out and grow with distance
    this.R = quality.grass || 0; this.count = this.R;
    this.spacing = 1.5;
    this.side = Math.ceil(this.R * 2 / this.spacing);
    this.time = { value: 0 };
    if (!this.count) return;
    const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    mat.onBeforeCompile = sh => {
      sh.uniforms.gT = this.time;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float gT; attribute float ht; varying float vHt;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vHt = ht;
          vec4 ip = instanceMatrix * vec4(0., 0., 0., 1.);
          float s = sin(gT * 1.7 + ip.x * .21 + ip.z * .17) + .5 * sin(gT * 3.1 + ip.x * .53);
          transformed.x += s * .16 * ht * ht; transformed.z += s * .09 * ht * ht;`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vHt;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= .78 + .4 * vHt; { float lum = dot(diffuseColor.rgb, vec3(.3, .55, .15)); diffuseColor.rgb = mix(vec3(lum), diffuseColor.rgb, .72) * vec3(1.02, 1., .96); }').replace(/gl_FrontFacing/g, 'true'); // both blade sides lit like the ground
    };
    this.mesh = new THREE.InstancedMesh(tuftGeometry(), mat, this.side * this.side);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.side * this.side * 3), 3);
    this.mesh.frustumCulled = false; this.mesh.count = 0;
    scene.add(this.mesh);
    this.cx = 1e9; this.cz = 1e9;
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.v = new THREE.Vector3(); this.sc = new THREE.Vector3();
  }
  update(pos, dt) {
    if (!this.count) return;
    this.time.value += dt;
    // re-lay when the player has moved a few meters
    if (Math.hypot(pos.x - this.cx, pos.z - this.cz) < 5) return;
    this.cx = pos.x; this.cz = pos.z;
    const w = this.w, sp = this.spacing, R = this.R, V = w.V, half = w.half, cell = w.cell, N = w.N;
    const gx0 = Math.floor((pos.x - R) / sp), gz0 = Math.floor((pos.z - R) / sp);
    let n = 0;
    const col = this.mesh.instanceColor.array, mat = this.mesh.instanceMatrix.array;
    for (let b = 0; b < this.side; b++) for (let a = 0; a < this.side; a++) {
      const gx = gx0 + a, gz = gz0 + b;
      // stable per-spot random numbers (the same tuft always grows in the same place)
      let h = Math.imul(gx * 374761393 ^ gz * 668265263, 1274126177); h ^= h >>> 13; h = Math.imul(h, 1103515245);
      const r1 = ((h >>> 8) & 1023) / 1023, r2 = ((h >>> 18) & 1023) / 1023, r3 = (h & 255) / 255;
      const x = (gx + r1) * sp, z = (gz + r2) * sp;
      const d = Math.hypot(x - pos.x, z - pos.z); if (d > R) continue;
      const ix = Math.round((x + half) / cell), iz = Math.round((z + half) / cell);
      if (ix < 1 || iz < 1 || ix >= N || iz >= N) continue;
      const i = iz * V + ix;
      if (!GRASSY.has(w.B[i]) || w.road[i]) continue;
      const y = w.heightAt(x, z);
      if (w.W[i] > -900 && w.W[i] > y - .2) continue;
      const slope = Math.abs(w.H[i + 1] - w.H[i - 1]) + Math.abs(w.H[i + V] - w.H[i - V]);
      if (slope > 7 || r3 < .12) continue;
      // full density close by, thinner (but bigger tufts) farther out
      const near = 22, keep = d < near ? 1 : Math.pow(near / d, 1.5);
      if (((Math.imul(h, 747796405) >>> 12) & 1023) / 1023 > keep) continue;
      const fade = Math.min(1, (R - d) / (R * .25));
      const s = (.45 + r3 * .5) * fade * (1 + Math.max(0, d - near) / 45);
      this.e.set(0, r1 * 6.28, 0); this.q.setFromEuler(this.e);
      this.m.compose(this.v.set(x, y - .05, z), this.q, this.sc.set(s * 1.4, s * (.7 + r2 * .6), s * 1.4));
      this.m.toArray(mat, n * 16);
      const k = .9 + r2 * .25;
      col[n * 3] = Math.min(1, w.C[i * 3] / 255 * k * .95); col[n * 3 + 1] = Math.min(1, w.C[i * 3 + 1] / 255 * k * 1.08); col[n * 3 + 2] = Math.min(1, w.C[i * 3 + 2] / 255 * k * .85);
      n++;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true; this.mesh.instanceColor.needsUpdate = true;
  }
}
