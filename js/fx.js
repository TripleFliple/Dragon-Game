// Particles (one draw call for all of them), weather (GPU-animated rain and
// snow) and the sky with a gentle day/night cycle.

import { clamp, lerp, smooth } from './core.js';
const THREE = window.THREE;

export class Particles {
  constructor(scene, max = 1200) {
    this.max = max; this.i = 0;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 3); this.col = new Float32Array(max * 3); this.size = new Float32Array(max); this.alpha = new Float32Array(max);
    this.vel = new Float32Array(max * 3); this.life = new Float32Array(max); this.maxLife = new Float32Array(max); this.grav = new Float32Array(max); this.grow = new Float32Array(max); this.s0 = new Float32Array(max); this.amax = new Float32Array(max);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1)); g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { scale: { value: 400 } }, transparent: true, depthWrite: false, vertexColors: true,
      vertexShader: 'attribute float size;attribute float alpha;varying vec3 vC;varying float vA;uniform float scale;void main(){vC=color;vA=alpha;vec4 mv=modelViewMatrix*vec4(position,1.);gl_PointSize=size*scale/max(.5,-mv.z);gl_Position=projectionMatrix*mv;}',
      fragmentShader: 'varying vec3 vC;varying float vA;void main(){vec2 d=gl_PointCoord-.5;float r=dot(d,d);if(r>.25)discard;gl_FragColor=vec4(vC,vA*smoothstep(.25,.12,r));}'
    });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; this.points.renderOrder = 3; scene.add(this.points);
    this.tmpC = new THREE.Color();
  }
  emit(p, colors, n, spd, size, life, grav = 0, dir = null, grow = 0, amax = 1) {
    for (let k = 0; k < n; k++) {
      const i = this.i = (this.i + 1) % this.max, j = i * 3;
      this.pos[j] = p.x; this.pos[j + 1] = p.y; this.pos[j + 2] = p.z;
      this.tmpC.set(Array.isArray(colors) ? colors[k % colors.length] : colors); this.col[j] = this.tmpC.r; this.col[j + 1] = this.tmpC.g; this.col[j + 2] = this.tmpC.b;
      let vx = Math.random() - .5, vy = Math.random() - .5, vz = Math.random() - .5; const l = Math.hypot(vx, vy, vz) || 1, s = spd * (.4 + Math.random() * .6) / l;
      this.vel[j] = vx * s + (dir ? dir.x : 0); this.vel[j + 1] = vy * s + (dir ? dir.y : 0); this.vel[j + 2] = vz * s + (dir ? dir.z : 0);
      this.life[i] = this.maxLife[i] = life * (.7 + Math.random() * .6); this.grav[i] = grav; this.grow[i] = grow; this.s0[i] = size; this.amax[i] = amax;
    }
  }
  update(dt, pixelScale) {
    this.mat.uniforms.scale.value = pixelScale;
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) { if (this.alpha[i]) { this.alpha[i] = 0; this.size[i] = 0; } continue; }
      this.life[i] -= dt; const j = i * 3;
      this.vel[j + 1] -= this.grav[i] * dt;
      this.pos[j] += this.vel[j] * dt; this.pos[j + 1] += this.vel[j + 1] * dt; this.pos[j + 2] += this.vel[j + 2] * dt;
      const k = Math.max(0, this.life[i] / this.maxLife[i]);
      this.size[i] = this.grow[i] ? this.s0[i] * (1 + (1 - k) * this.grow[i]) : this.s0[i] * Math.sqrt(k);
      this.alpha[i] = Math.min(1, k * 2) * this.amax[i] * (this.amax[i] < 1 ? Math.min(1, (1 - k) * 4) : 1);
    }
    const g = this.points.geometry; g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = g.attributes.size.needsUpdate = g.attributes.alpha.needsUpdate = true;
  }
}

// Rain/snow/sand: a box of points that follows the camera; motion is in the shader.
export class Weather {
  constructor(scene, count) {
    const g = new THREE.BufferGeometry(), p = new Float32Array(count * 3);
    for (let i = 0; i < count * 3; i++) p[i] = Math.random();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { t: { value: 0 }, center: { value: new THREE.Vector3() }, kind: { value: 0 }, amount: { value: 0 }, scale: { value: 400 }, col: { value: new THREE.Color('#ffffff') } },
      transparent: true, depthWrite: false,
      vertexShader: `uniform float t;uniform vec3 center;uniform float kind;uniform float amount;uniform float scale;varying float vA;
void main(){float B=70.;vec3 b=position*B;float sp=kind<.5?28.:kind<1.5?3.5:9.;
b.y-=t*sp;if(kind>1.5)b.x+=t*14.;if(kind>.5)b.x+=sin(t*1.3+position.z*40.)*2.;
vec3 wp=center+mod(b-center,B)-B*.5;vA=step(position.x,amount)*.8;vec4 mv=modelViewMatrix*vec4(wp,1.);
gl_PointSize=clamp((kind<.5?.5:kind<1.5?.25:.18)*scale/max(4.,-mv.z),1.,(kind<.5?40.:12.));gl_Position=projectionMatrix*mv;}`,
      fragmentShader: 'uniform vec3 col;uniform float kind;varying float vA;void main(){if(vA<.01)discard;vec2 d=gl_PointCoord-.5;if(kind<.5){if(abs(d.x)>.04)discard;}else if(dot(d,d)>.25)discard;gl_FragColor=vec4(col,vA*(kind<.5?.6:1.));}'
    });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; this.points.renderOrder = 4; scene.add(this.points);
    this.kind = 0; this.amount = 0; this.target = 0;
  }
  // kind: 0 rain, 1 snow, 2 sand
  set(kind, amount) { if (kind !== this.kind && this.amount > .05) { this.target = 0; return; } this.kind = kind; this.target = amount; }
  update(dt, cam, t, pixelScale) {
    this.amount = lerp(this.amount, this.target, 1 - Math.exp(-dt * .6));
    const u = this.mat.uniforms; u.t.value = t; u.center.value.copy(cam.position); u.kind.value = this.kind; u.amount.value = this.amount; u.scale.value = pixelScale;
    u.col.value.set(this.kind === 0 ? '#cfe3ff' : this.kind === 1 ? '#ffffff' : '#e8c88a');
    this.points.visible = this.amount > .01;
  }
}

// Sky dome, sun, moon, lights. dayT 0..1: 0 = midnight, .25 sunrise, .5 noon.
export class Sky {
  constructor(scene) {
    this.scene = scene;
    this.hemi = new THREE.HemisphereLight('#e8f6ff', '#6f8f55', .85); scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight('#fff5e0', .8); scene.add(this.sun); scene.add(this.sun.target);
    const g = new THREE.SphereGeometry(1800, 24, 12);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { top: { value: new THREE.Color('#4aa8ff') }, bottom: { value: new THREE.Color('#d6f1ff') }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color('#fff3b0') } },
      side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
      vertexShader: 'varying vec3 vP;void main(){vP=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: 'uniform vec3 top;uniform vec3 bottom;uniform vec3 sunDir;uniform vec3 sunCol;varying vec3 vP;void main(){float h=clamp(vP.y,0.,1.);vec3 c=mix(bottom,top,pow(h,.55));float s=max(dot(vP,sunDir),0.);c+=sunCol*(pow(s,600.)*1.6+pow(s,12.)*.25);gl_FragColor=vec4(c,1.);}'
    });
    this.dome = new THREE.Mesh(g, this.mat); this.dome.renderOrder = -2; scene.add(this.dome);
    this.stars = (() => { const n = 500, p = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, y = Math.random() * .9 + .1, r = Math.sqrt(1 - y * y); p[i * 3] = Math.cos(a) * r * 1700; p[i * 3 + 1] = y * 1700; p[i * 3 + 2] = Math.sin(a) * r * 1700; } const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.BufferAttribute(p, 3)); const m = new THREE.PointsMaterial({ color: '#ffffff', size: 2.2, sizeAttenuation: false, transparent: true, fog: false, depthWrite: false }); const pts = new THREE.Points(gg, m); this.dome.add(pts); return pts; })();
    this.fogDay = new THREE.Color('#d6f1ff'); this.fogNight = new THREE.Color('#33406a'); this.fogSet = new THREE.Color('#ffc59a');
    this.topDay = new THREE.Color('#4aa8ff'); this.topNight = new THREE.Color('#141c3c');
    this.fog = new THREE.Color(); this.dir = new THREE.Vector3();
  }
  update(dayT, cam, storm = 0) {
    const a = (dayT - .25) * Math.PI * 2; // sun angle, 0 at sunrise
    const sy = Math.sin(a), sx = Math.cos(a);
    this.dir.set(sx * .8, sy, .45).normalize();
    const day = smooth(-.18, .25, sy), dusk = (1 - Math.abs(sy) * 3.5) > 0 ? 1 - Math.abs(sy) * 3.5 : 0;
    // nights stay fairly bright: kid-friendly, still readable
    this.fog.copy(this.fogNight).lerp(this.fogDay, day).lerp(this.fogSet, dusk * .45);
    const st = new THREE.Color('#6f7a8a'); this.fog.lerp(st, storm * .6);
    this.mat.uniforms.bottom.value.copy(this.fog);
    this.mat.uniforms.top.value.copy(this.topNight).lerp(this.topDay, day).lerp(st, storm * .5);
    this.mat.uniforms.sunDir.value.copy(this.dir.y > -.1 ? this.dir : this.dir.clone().negate());
    this.mat.uniforms.sunCol.value.set(this.dir.y > -.1 ? '#fff3b0' : '#cfe0ff');
    this.hemi.intensity = .42 + day * .5 - storm * .15;
    this.sun.intensity = Math.max(.12, day * .8) * (1 - storm * .5);
    this.sun.color.set(dusk > .3 ? '#ffd2a0' : '#fff5e0');
    const ld = this.dir.y > 0 ? this.dir : this.dir.clone().negate().setY(.6);
    this.sun.position.copy(cam.position).addScaledVector(ld, 200); this.sun.target.position.copy(cam.position);
    this.stars.material.opacity = clamp(1 - day * 1.6, 0, 1);
    // keep the sky dome inside the camera's far limit, or the middle of it gets cut away
    this.dome.position.copy(cam.position); this.dome.scale.setScalar(Math.min(1, cam.far * .85 / 1800));
    return this.fog;
  }
}
