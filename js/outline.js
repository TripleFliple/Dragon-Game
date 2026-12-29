// The thin white line around whatever the Grab button will use (game.findTarget in main.js picks it).
// The game draws its people and animals as many moving parts, so while the chosen one is being drawn (OUT.on) each
// part is also noted here.  Those parts are stamped into the stencil buffer, then drawn again shifted a few pixels
// in eight directions wherever the stamp is not: what sticks out is an even line around the whole figure.

const THREE = window.THREE;
const LINE = 2.4, SHADE = 3.9;      // line width in screen pixels; a faint dark edge outside it keeps it readable on snow and white walls
const DIRS = [0, 0]; for (let k = 0; k < 8; k++) DIRS.push(Math.cos(k * Math.PI / 4), Math.sin(k * Math.PI / 4));

const VERT = `attribute vec2 dir; uniform vec2 uPx;
#include <common>
#include <skinning_pars_vertex>
void main() {
  #include <begin_vertex>
  #include <skinbase_vertex>
  #include <skinning_vertex>
  vec4 mv = modelViewMatrix * vec4(transformed, 1.0), c = projectionMatrix * mv;
  vec4 n = projectionMatrix * vec4(mv.xyz * (1.0 - min(0.5, 0.35 / max(0.1, -mv.z))), 1.0);  // depth a little nearer: grass and ground do not eat the line
  c.xy += dir * uPx * c.w; c.z = n.z / n.w * c.w;
  gl_Position = c;
}`;
const FRAG = 'uniform vec4 uCol; void main() { gl_FragColor = uCol; }';
const px = [new THREE.Vector2(), new THREE.Vector2()];
function mat(skinning, colour, alpha, size, o) {
  return new THREE.ShaderMaterial(Object.assign({ vertexShader: VERT, fragmentShader: FRAG, skinning, side: THREE.DoubleSide, transparent: true, depthWrite: false, stencilWrite: true, stencilRef: 1, stencilZPass: THREE.ReplaceStencilOp,
    uniforms: { uCol: { value: new THREE.Vector4(colour, colour, colour, alpha) }, uPx: { value: size } } }, o));
}
const passes = skin => [
  mat(skin, 1, 0, px[0], { depthTest: false, colorWrite: false, stencilFunc: THREE.AlwaysStencilFunc }),          // the stamp
  mat(skin, 1, 1, px[0], { stencilFunc: THREE.NotEqualStencilFunc }),                                            // the line
  mat(skin, 1, .4, px[0], { stencilFunc: THREE.NotEqualStencilFunc, depthFunc: THREE.GreaterDepth }),            // fainter where something stands in front
  mat(skin, .08, .3, px[1], { stencilFunc: THREE.NotEqualStencilFunc })];                                        // the dark edge
const MATS = { plain: passes(false), skin: passes(true) };
const stampOnly = function () { this.geometry.instanceCount = 1; }, ring = function () { this.geometry.instanceCount = 9; }, still = () => { };

const geos = new Map();
function outlineGeo(src) {      // own copies of the buffers, so clearing away a world or a dragon never touches them
  const key = src.attributes.position; let g = geos.get(key); if (g) return g;
  g = new THREE.InstancedBufferGeometry(); const copy = a => a.isInterleavedBufferAttribute ? a.clone() : new THREE.BufferAttribute(a.array, a.itemSize, a.normalized);
  for (const n of ['position', 'skinIndex', 'skinWeight']) if (src.attributes[n]) g.setAttribute(n, copy(src.attributes[n]));
  if (src.index) g.setIndex(copy(src.index));
  g.setAttribute('dir', new THREE.InstancedBufferAttribute(new Float32Array(DIRS), 2)); g.instanceCount = 9;
  geos.set(key, g); return g;
}

class Outline {
  constructor() { this.group = new THREE.Group(); this.sets = { plain: [], skin: [] }; this.used = { plain: 0, skin: 0 }; this.obj = null; this.on = false; }
  // each frame, before things are drawn: what is chosen now, and the scene it is in
  begin(scene, obj) {
    this.obj = obj || null; this.on = false; if (this.group.parent !== scene) scene.add(this.group);
    for (const k in this.sets) { this.used[k] = 0; for (const s of this.sets[k]) for (const m of s) m.visible = false; }
    px[0].set(2 * LINE / innerWidth, 2 * LINE / innerHeight); px[1].set(2 * SHADE / innerWidth, 2 * SHADE / innerHeight);
  }
  detach() { this.obj = null; if (this.group.parent) this.group.parent.remove(this.group); }
  is(o) { return this.on = !!this.obj && this.obj === o; }
  take(kind, geo) {
    const L = this.sets[kind], i = this.used[kind]++; let s = L[i];
    if (!s) s = L[i] = MATS[kind].map((mt, k) => {
      const m = kind === 'skin' ? new THREE.SkinnedMesh(geo, mt) : new THREE.Mesh(geo, mt);
      m.renderOrder = 60 + k; m.frustumCulled = false; m.matrixAutoUpdate = false; m.updateMatrixWorld = still; m.onBeforeRender = k ? ring : stampOnly; this.group.add(m); return m;
    });
    for (const m of s) { m.geometry = geo; m.visible = true; } return s;
  }
  part(geo, matrix) { for (const m of this.take('plain', outlineGeo(geo))) m.matrixWorld.copy(matrix); }
  // a whole object made of ordinary or skinned meshes (dragons, the nest, the chest)
  object(root) {
    const walk = o => {
      if (!o.visible) return;
      if (o.isSkinnedMesh) for (const m of this.take('skin', outlineGeo(o.geometry))) { m.matrixWorld = o.matrixWorld; m.skeleton = o.skeleton; m.bindMatrix = o.bindMatrix; m.bindMatrixInverse = o.bindMatrixInverse; }
      else if (o.isMesh && !o.material.transparent) { o.updateWorldMatrix(true, false); this.part(o.geometry, o.matrixWorld); }
      for (const c of o.children) walk(c);
    };
    walk(root);
  }
}
export const OUT = new Outline();
