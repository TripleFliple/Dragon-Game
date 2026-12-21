// Realistic water for the sea, rivers and lakes: one shader with moving
// waves (two scrolling normal maps), sky reflection with a Fresnel term, sun
// glints, shallow-to-deep color from a baked depth map, and foam at shores.

const THREE = window.THREE;

// Tileable wave normal map built once (sum of sines with whole-number
// frequencies, so it repeats without seams).
function waveNormalMap(S = 256) {
  const h = new Float32Array(S * S), waves = [];
  for (let k = 0; k < 18; k++) { const a = Math.round((Math.random() - .5) * 2 * (2 + k)), b = Math.round((Math.random() - .5) * 2 * (2 + k)); if (!a && !b) continue; waves.push([a, b, Math.random() * 6.28, 1 / Math.hypot(a, b)]); }
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { let v = 0; for (const [a, b, p, amp] of waves) v += Math.sin((a * x + b * y) / S * 6.2832 + p) * amp; h[y * S + x] = v; }
  const cv = document.createElement('canvas'); cv.width = cv.height = S; const ctx = cv.getContext('2d'), img = ctx.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = h[y * S + (x + 1) % S] - h[y * S + (x - 1 + S) % S], dy = h[((y + 1) % S) * S + x] - h[((y - 1 + S) % S) * S + x];
    let nx = -dx * 1.4, ny = -dy * 1.4, nz = 1; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const o = (y * S + x) * 4; img.data[o] = (nx * .5 + .5) * 255; img.data[o + 1] = (ny * .5 + .5) * 255; img.data[o + 2] = (nz * .5 + .5) * 255; img.data[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}

// Depth map: how deep the water is over every point of the world (0 = shore).
function depthMap(world) {
  const V = world.V, data = new Uint8Array(V * V);
  const W = world.W, H = world.H, D = new Float32Array(V * V);
  // corners just outside the water take their wettest neighbor's level, so the
  // depth runs smoothly to zero where the ground rises through the surface
  for (let z = 0; z < V; z++) for (let x = 0; x < V; x++) {
    const i = z * V + x; let wl = W[i];
    if (!(wl > 0.05)) { wl = -1e9; for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, zz = z + dz; if (xx < 0 || zz < 0 || xx >= V || zz >= V) continue; const w2 = W[zz * V + xx]; if (w2 > 0.05 && w2 > wl) wl = w2; } }
    if (wl < -1e8) wl = 0; // open sea
    D[i] = Math.max(0, wl - H[i]);
  }
  for (let z = 0; z < V; z++) for (let x = 0; x < V; x++) {
    const i = z * V + x; let s = 0, k = 0;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, zz = z + dz; if (xx < 0 || zz < 0 || xx >= V || zz >= V) continue; s += D[zz * V + xx]; k++; }
    const d = Math.min(D[i], s / k * 1.0 + D[i] * 0) * .5 + D[i] * .5; data[i] = Math.max(0, Math.min(255, d / 22 * 255));
  }
  const t = new THREE.DataTexture(data, V, V, THREE.LuminanceFormat, THREE.UnsignedByteType);
  t.unpackAlignment = 1; t.magFilter = t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true;
  return t;
}

// 1 where there is river or lake water, 0 on dry land, softened so its half-way line is a smooth curve
function wetMap(world) {
  const V = world.V, W = world.W, A = new Float32Array(V * V), data = new Uint8Array(V * V);
  for (let i = 0; i < V * V; i++) A[i] = W[i] > 0.05 ? 1 : 0;
  for (let z = 0; z < V; z++) for (let x = 0; x < V; x++) {
    let s = 0, k = 0; for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, zz = z + dz; if (xx < 0 || zz < 0 || xx >= V || zz >= V) continue; const wgt = dx && dz ? 1 : dx || dz ? 2 : 4; s += A[zz * V + xx] * wgt; k += wgt; }
    data[z * V + x] = Math.round(s / k * 255);
  }
  const t = new THREE.DataTexture(data, V, V, THREE.LuminanceFormat, THREE.UnsignedByteType);
  t.unpackAlignment = 1; t.magFilter = t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true;
  return t;
}
export function makeWaterMaterial(world) {
  const u = {
    t: { value: 0 }, nMap: { value: waveNormalMap() }, dMap: { value: depthMap(world) }, wMap: { value: wetMap(world) }, worldSize: { value: world.size + world.cell },
    sunDir: { value: new THREE.Vector3(.3, .8, .4).normalize() }, sunCol: { value: new THREE.Color('#fff3d0') },
    skyTop: { value: new THREE.Color('#4aa8ff') }, skyHor: { value: new THREE.Color('#d6f1ff') },
    shallow: { value: new THREE.Color('#2f8f8a') }, deep: { value: new THREE.Color('#0d3f63') },
    fogColor: { value: new THREE.Color() }, fogNear: { value: 300 }, fogFar: { value: 900 }, light: { value: 1 }
  };
  const mat = new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `attribute float inland;varying vec3 vW;varying vec3 vN;varying float vIn;
void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;vN=mat3(modelMatrix)*normal;vIn=inland;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader: `uniform sampler2D nMap;uniform sampler2D dMap;uniform float t;uniform float worldSize;uniform vec3 sunDir;uniform vec3 sunCol;uniform vec3 skyTop;uniform vec3 skyHor;uniform vec3 shallow;uniform vec3 deep;uniform vec3 fogColor;uniform float fogNear;uniform float fogFar;uniform float light;
varying vec3 vW;varying vec3 vN;varying float vIn;uniform sampler2D wMap;
vec3 nrm(vec2 uv){vec3 n=texture2D(nMap,uv).xyz*2.-1.;return vec3(n.x,n.z,n.y);}
void main(){
 vec2 p=vW.xz;
 // lakes and rivers end along a smooth shore line (the wet map, smoothly sampled), not along the square cells
 float wet=1.;if(vIn>.5){wet=texture2D(wMap,(p+worldSize*.5)/worldSize).r;if(wet<.5)discard;}
 vec3 a=nrm(p*.031+vec2(t*.011,t*.007)),b=nrm(p*.083-vec2(t*.019,-t*.015)),c=nrm(p*.0093+vec2(-t*.0035,t*.005));
 // calm on flat water, rolling on slopes (rapids)
 float rough=smoothstep(.997,.93,abs(normalize(vN).y));
 vec3 N=normalize(vec3(a.x+b.x*.7+c.x*mix(.45,1.6,rough),mix(6.,2.4,rough),a.z+b.z*.7+c.z*mix(.45,1.6,rough)));
 vec3 toC=cameraPosition-vW;float dist=length(toC);vec3 V=toC/dist;
 if(V.y<0.){N.y=-N.y;}
 N=normalize(mix(N,vec3(0.,sign(V.y+1e-4),0.),smoothstep(120.,700.,dist)*.75));
 float d=texture2D(dMap,(p+worldSize*.5)/worldSize).r;vec2 od=max(abs(p)-worldSize*.5,0.);d=mix(d,1.,smoothstep(0.,90.,max(od.x,od.y)));
 float cosT=clamp(abs(dot(N,V)),0.,1.);float fres=.02+.98*pow(1.-cosT,5.);
 vec3 R=reflect(-V,N);vec3 refl=mix(skyHor,skyTop,clamp(R.y*1.6,0.,1.));
 float spec=pow(max(dot(R,sunDir),0.),220.)*2.2*light+pow(max(dot(R,sunDir),0.),18.)*.08*light;
 float dq=sqrt(d);vec3 body=mix(shallow,deep,smoothstep(.05,.62,dq))*(.55+.45*light);
 vec3 col=mix(body,refl,clamp(fres*.9,0.,1.))+sunCol*spec;
 float fn=texture2D(nMap,p*.19+vec2(t*.03,0.)).r;
 float edge=d+(fn-.5)*.025;
 float foam=smoothstep(.02,.0,edge)*(.35+.3*sin(t*1.3+p.x*.21+p.y*.17));
 col=mix(col,vec3(.93,.96,.97)*(.6+.4*light),clamp(foam,0.,1.)*.7);
 float al=mix(.6,.95,smoothstep(0.,.12,d))*smoothstep(.5,.62,wet);al=max(al,fres);al=max(al,foam*.8);al*=smoothstep(.0,.06,d+(fn-.5)*.02);if(al<.01)discard;
 // white water where the river runs down a slope (rapids, small falls)
 vec3 sn=normalize(vN);float steep=smoothstep(.96,.82,abs(sn.y));
 if(steep>0.){vec2 fl=normalize(sn.xz+1e-4);float st=texture2D(nMap,vec2(dot(p,vec2(fl.y,-fl.x))*.12,dot(p,fl)*.05-t*.9)).r;
  float wf=steep*smoothstep(.35,.65,st+steep*.35);col=mix(col,vec3(.9,.95,.97)*(.55+.45*light),wf);al=max(al,steep*.85*smoothstep(.0,.014,d+.02));}
 col=mix(col,fogColor,smoothstep(fogNear,fogFar,dist));
 gl_FragColor=vec4(col,al);
}`
  });
  mat.update = (dt, fog, sky) => {
    u.t.value += dt; u.fogColor.value.copy(fog.color); u.fogNear.value = fog.near; u.fogFar.value = fog.far;
    if (sky) { u.skyTop.value.copy(sky.mat.uniforms.top.value); u.skyHor.value.copy(sky.mat.uniforms.bottom.value); u.sunDir.value.copy(sky.dir.y > 0 ? sky.dir : sky.dir.clone().negate()); u.light.value = Math.max(.25, sky.sun.intensity / .8); }
  };
  return mat;
}
