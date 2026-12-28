// Extra forest: trees drawn as one flat picture that always turns to face you, so it looks like a whole tree.
// The pictures are taken from the real tree models when a world starts, from three heights (level, from above, from
// high above), and each tree shows the one that fits where you are looking from.  Two triangles a tree.

import { TAU, clamp, rng } from './core.js';
import { propModels, variantsOf, SEE, SEE_CUT } from './models.js';
const THREE = window.THREE;
const KINDS = ['broad', 'birch', 'pine', 'jungle', 'willow', 'acacia', 'palm', 'dead'], EL = [.12, .62, 1.12], PAD = 1.1;

export class FlatTrees {
  constructor(game, scene) {
    this.g = game; this.w = game.world; this.group = new THREE.Group(); scene.add(this.group); this.cols = {}; this.chunks = null;
    const looks = []; for (const t of KINDS) if (propModels[t]) { this.cols[t] = []; variantsOf(propModels[t]).forEach(v => { const wd = Math.max(v.size.x, v.size.z), s = Math.max(v.size.y, wd) * PAD * 1.06; this.cols[t].push({ i: looks.length, s, cy: v.size.y * .5, wd, h: v.size.y }); looks.push(v); }); }
    this.n = looks.length; if (!this.n) return;
    this.uni = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { map: { value: null }, light: { value: new THREE.Color(1, 1, 1) }, cols: { value: this.n } }]); this.uni.uSee = SEE;
    this.mat = new THREE.ShaderMaterial({
      uniforms: this.uni, fog: true, side: THREE.DoubleSide,
      vertexShader: `attribute vec3 iPos;attribute vec4 iTree;attribute vec3 iTint;uniform float cols;varying vec2 vUv;varying vec3 vTint;varying float vD;varying vec3 vSee;
#include <fog_pars_vertex>
void main(){
 vec3 c=iPos+vec3(0.,iTree.z,0.);vec3 to=cameraPosition-c;float hd=max(length(to.xz),.01);vec3 h=vec3(to.x/hd,0.,to.z/hd);float e=atan(to.y,hd);
 float row=e<.36?0.:e<.86?1.:2.;float el=row<.5?${EL[0]}:row<1.5?${EL[1]}:${EL[2]};
 vec3 right=vec3(h.z,0.,-h.x),up=vec3(-sin(el)*h.x,cos(el),-sin(el)*h.z);float s=iTree.y;
 vec3 p=c+right*position.x*s+up*position.y*s;vec4 mvPosition=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mvPosition;vSee=mvPosition.xyz;
 float u=(position.x*iTree.w+.5);vUv=vec2((iTree.x+clamp(u,.01,.99))/cols,(row+clamp(position.y+.5,.01,.99))/3.);vTint=iTint;vD=length(to);
#include <fog_vertex>
}`,
      fragmentShader: `uniform sampler2D map;uniform vec3 light;varying vec2 vUv;varying vec3 vTint;varying float vD;varying vec3 vSee;uniform float uSee;
#include <fog_pars_fragment>
void main(){
 vec4 c=texture2D(map,vUv);float a=c.a*(1.+smoothstep(60.,500.,vD)*1.1);
 ${SEE_CUT}
 if(a<.5)discard;gl_FragColor=vec4(c.rgb/max(c.a,.35)*light*vTint,1.);
#include <fog_fragment>
}` });
    this.photo(looks);
  }
  photo(looks) {
    SEE.value = 0;       // whole trees for the pictures
    const g = this.g, R = g.renderer, cell = g.qName === 'low' ? 160 : 256, rt = new THREE.WebGLRenderTarget(cell * this.n, cell * 3, { minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, format: THREE.RGBAFormat }); rt.texture.anisotropy = 4;
    const sc = new THREE.Scene(); sc.add(new THREE.HemisphereLight('#e8f6ff', '#6f8f55', .92)); const sun = new THREE.DirectionalLight('#fff5e0', .8), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 400), old = R.getRenderTarget(), cc = new THREE.Color(); R.getClearColor(cc); const ca = R.getClearAlpha(), ac = R.autoClear; sc.add(sun, sun.target);
    R.setRenderTarget(rt); R.setClearColor('#3c5a2a', 0); R.clear(); R.autoClear = false;
    const all = Object.values(this.cols).flat();
    looks.forEach((v, i) => { const q = all[i], grp = new THREE.Group(); for (const p of v.parts) grp.add(new THREE.Mesh(p.geo, p.mat)); sc.add(grp);
      EL.forEach((e, row) => { const s = q.s / 2; cam.left = -s; cam.right = s; cam.top = s; cam.bottom = -s; cam.position.set(0, q.cy + Math.sin(e) * 150, Math.cos(e) * 150); cam.lookAt(0, q.cy, 0); cam.updateProjectionMatrix(); sun.position.set(-60, 130, 110); rt.viewport.set(i * cell, row * cell, cell, cell); rt.scissor.set(i * cell, row * cell, cell, cell); rt.scissorTest = true; R.setRenderTarget(rt); R.render(sc, cam); });
      sc.remove(grp); });
    rt.scissorTest = false; rt.viewport.set(0, 0, cell * this.n, cell * 3); R.autoClear = ac; R.setRenderTarget(old); R.setClearColor(cc, ca); this.rt = rt; this.uni.map.value = rt.texture;
  }
  // pictures need the leaf textures: taken again once those have loaded
  retake() { if (this.n && this.rt) { this.rt.dispose(); this.photo(Object.keys(this.cols).flatMap(t => variantsOf(propModels[t]))); } }
  plan(c) {      // extra trees stand among the real ones of the same kind, so every forest just grows thicker
    const g = this.g, w = this.w, r = rng(w.seed * 379 + c.cx * 71 + c.cz * 9173), list = [], base = w.props[c.cz * g.terrain.CN + c.cx] || [], want = { low: .8, medium: 1.4, high: 1.9 }[g.qName] || 1.4, doors = (g.interiors && g.interiors.portals) || [], b = g.save.burrow;
    for (const p of base) {
      const cols = this.cols[p.type]; if (!cols || p.type === 'dead' && r() < .6) continue; const n = Math.floor(want + r());
      for (let k = 0; k < n; k++) {
        const a = r() * TAU, d = r.range(6, 24), x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d, s = p.s * r.range(.7, 1.12), q = cols[Math.floor(r() * cols.length)], fl = r() < .5 ? -1 : 1, t = r(), y = w.heightAt(x, z);
        if (Math.abs(x) > w.half - 8 || Math.abs(z) > w.half - 8 || y < w.waterAt(x, z) + .7 || w.settlementAt(x, z, 14)) continue;
        if (Math.abs(w.heightAt(x + 3, z) - y) > 3 || Math.abs(w.heightAt(x, z + 3) - y) > 3) continue;                       // not on cliffs
        const gi = Math.round((z + w.half) / w.cell) * w.V + Math.round((x + w.half) / w.cell); if (w.road && w.road[gi]) continue;
        if (doors.some(o => Math.hypot(o.x - x, o.z - z) < 20) || (b && Math.hypot(b.x - x, b.z - z) < 20) || Math.hypot(g.save.nest ? g.save.nest.x - x : 99, g.save.nest ? g.save.nest.z - z : 99) < 9 || w.sites.territories.some(o => Math.hypot(o.x - x, o.z - z) < 24)) continue;
        let ok = true; w.treeGrid.query(x, z, 6, o => { const e = Math.hypot(o.x - x, o.z - z); if (e < (o.flat ? 3.4 : 4) + (o.type === 'giant' ? 12 : 0)) ok = false; }); if (!ok) continue;
        const o = { flat: true, type: 'flat', x, y: y - .15, z, s, q, fl, t, tr: Math.max(.3, .035 * q.h * s), top: y + q.h * s, th: q.h * s * .4, pr: 0, cr: q.wd * s * .4, climb: false }; list.push(o); w.treeGrid.add(o);
      }
    }
    return list;
  }
  build(c) {
    const L = c.flat.filter(o => !o.gone), n = L.length; if (c.flatMesh) { this.group.remove(c.flatMesh); c.flatMesh.geometry.dispose(); c.flatMesh = null; } if (!n) return;
    const G = new THREE.InstancedBufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0], 3)); G.setIndex([0, 1, 2, 0, 2, 3]); G.instanceCount = n;
    const P = new Float32Array(n * 3), D = new Float32Array(n * 4), C = new Float32Array(n * 3), box = new THREE.Box3(), v = new THREE.Vector3();
    L.forEach((o, i) => { P.set([o.x, o.y, o.z], i * 3); D.set([o.q.i, o.q.s * o.s, o.q.cy * o.s, o.fl], i * 4); C.set([.88 + .2 * o.t, .92 + .14 * o.t, .88 + .1 * (1 - o.t)], i * 3); box.expandByPoint(v.set(o.x, o.y, o.z)); });
    G.setAttribute('iPos', new THREE.InstancedBufferAttribute(P, 3)); G.setAttribute('iTree', new THREE.InstancedBufferAttribute(D, 4)); G.setAttribute('iTint', new THREE.InstancedBufferAttribute(C, 3)); G.boundingSphere = box.getBoundingSphere(new THREE.Sphere()); G.boundingSphere.radius += 30;
    c.flatMesh = new THREE.Mesh(G, this.mat); this.group.add(c.flatMesh);
  }
  clear(x, z, r) { for (const c of this.g.terrain.chunks) if (c.flat) { let hit = false; for (const o of c.flat) if (!o.gone && Math.hypot(o.x - x, o.z - z) < r) { o.gone = true; this.w.treeGrid.remove(o); hit = true; } if (hit) this.build(c); } }
  update(cam, sky) {
    if (!this.n) return; const g = this.g, lit = clamp((sky.hemi.intensity + sky.sun.intensity) / 1.72, .25, 1.1); this.uni.light.value.copy(sky.sun.color).lerp(new THREE.Color(1, 1, 1), .6).multiplyScalar(lit);
    if (!this.shot2 && g.T > (this.t0 = this.t0 || g.T) + 1.5) { this.shot2 = true; this.retake(); }
    const far = g.scene.fog.far + 60; let made = 0;
    for (const c of g.terrain.chunks) { const d = Math.max(0, Math.hypot(c.x - cam.x, c.z - cam.z) - g.terrain.CS * .71); if (d < far && !c.flat && made < 1) { c.flat = this.plan(c); this.build(c); made++; } if (c.flatMesh) c.flatMesh.visible = d < far; }
  }
}
