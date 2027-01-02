// The skinned dragon from the Blender pipeline (C:\3d-pipeline\blender-scripts\animation\dragon_rig.py)
// and its motion. One shared skeleton for every body type; motion is procedural on top of the
// baked walk clip, so all part options move the same way.
//
// Skeleton (75 bones, Blender names, _l/_r = left/right): root, body, hips, spine_01, spine_02, chest,
// neck_01..05, head, jaw, crest, tail_01..10, fin_tail, scapula, upperarm, forearm, forefoot, foretoes,
// thigh, shin, hindfoot, hindtoes, fin_fore, fin_hind, wing_arm, wing_forearm, wing_f1..4_1..3.
// Bone axes (checked on this skeleton): Y runs along the bone. Neck, head and tail: local X+ lifts the
// tip, local Z+ turns it the same way as a positive yaw (left). Wings: X+ lifts either wing, Z sweeps
// it back as +Z on the left and -Z on the right (measured), and +Y on the left turns the leading edge down. Legs: X+ swings the leg forward.

import { COLORS, BELLY, PAINTS, BELLY_PAINTS, bodyPaint, bodyHex, bellyHex } from './config.js';
const THREE = window.THREE;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const _q = new THREE.Quaternion(), _e = new THREE.Euler();

// A dragon of this length (head to tail tip, metres) at size 1, like the placeholder.
const LENGTH = 3.4;

function cloneSkinned(src) { // SkeletonUtils.clone, which r128 does not ship
  const root = src.clone(true), bones = {};
  root.traverse(o => { if (o.isBone) bones[o.name] = o; });
  const srcMeshes = [], dstMeshes = [];
  src.traverse(o => { if (o.isSkinnedMesh) srcMeshes.push(o); });
  root.traverse(o => { if (o.isSkinnedMesh) dstMeshes.push(o); });
  root.updateMatrixWorld(true);
  dstMeshes.forEach((m, i) => {
    const s = srcMeshes[i].skeleton;
    m.bind(new THREE.Skeleton(s.bones.map(b => bones[b.name]), s.boneInverses), m.matrixWorld);
  });
  return root;
}

export function isRigDragon(gltf) { let ok = false; gltf.scene.traverse(o => { if (o.name === 'wing_arm_l') ok = true; }); return ok; }

// The realistic dragon's textures hold paint amounts, not colours: red = shadow to light, green = belly share,
// blue = brightness (both red and green full = inside of the mouth). This mixes them with the chosen paint.
const lin = hex => { const c = new THREE.Color(hex); return new THREE.Vector3(c.r, c.g, c.b).set(...[c.r, c.g, c.b].map(v => v < .04045 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4))); };
const PAINT_GLSL = `uniform vec3 pDeep,pMain,pLight,pBelly;
vec3 dragonPaint(vec3 m){float b=2.*pow(m.b,2.2);float mouth=smoothstep(.72,.92,m.r)*smoothstep(.72,.92,m.g);
 vec3 c=m.r<.5?mix(pDeep,pMain,m.r*2.):mix(pMain,pLight,m.r*2.-1.);c=mix(c,pBelly,m.g);c=mix(c,vec3(.17,.028,.032),mouth)*b;
 return pow(clamp(c,0.,1.),vec3(1./2.2));}
`;
function painted(m, d) {
  const p = bodyPaint(d), u = { pDeep: { value: lin(p[0]) }, pMain: { value: lin(p[1]) }, pLight: { value: lin(p[2]) }, pBelly: { value: lin(d.bellyCustom || BELLY_PAINTS[d.belly] || BELLY_PAINTS[0]) } };
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + PAINT_GLSL)
      .replace('#include <map_fragment>', '#ifdef USE_MAP\n diffuseColor.rgb=dragonPaint(texture2D(map,vUv).rgb);\n#endif')
      .replace('#include <color_fragment>', '#if defined(USE_COLOR)||defined(USE_COLOR_ALPHA)\n diffuseColor.rgb=dragonPaint(vColor.rgb);\n#endif')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance*=diffuseColor.rgb;');
  };
  m.customProgramCacheKey = () => 'dragonPaint';
}

// Body parts in the model are named Opt_<slot>_<choice>[-<choice>...][_detail]; only the chosen ones are shown.
const chosen = (name, d) => { const [, slot, ids] = name.split('_'); return ids.split('-').includes(d[slot]); };
// Skin pictures for the coverings other than scales, loaded the first time a dragon wears them.
const skins = {};
function wearSkin(m, cover) {
  for (const [kind, slot] of [['color', 'map'], ['normal', 'normalMap']]) {
    const url = `models/dragon/skin_${cover}_${kind}.jpg`;
    const t = skins[url] || (skins[url] = { ready: null, wait: [] });
    if (t.ready) { m[slot] = t.ready; continue; }
    t.wait.push(tex => { m[slot] = tex; m.needsUpdate = true; });
    if (t.wait.length === 1) new THREE.TextureLoader().load(url, tex => { tex.flipY = false; tex.encoding = THREE.LinearEncoding; tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.anisotropy = 2; t.ready = tex; t.wait.forEach(f => f(tex)); });
  }
}
const FINISH = { scales: [.48, 1.5], fur: [.92, 1.2], feathers: [.8, 1.4], slick: [.2, .8] }; // roughness, relief

// Flippers replace the paws: the paw under them (and any fur or feathers on it) is drawn in to a small stump inside the flipper
// and moves with it, so no toe or heel pokes through. Worked out once per mesh; other feet use the untouched shape.
const stumps = new WeakMap();
function pawInFlipper(o) {
  const src = o.geometry; let g = stumps.get(src);
  if (!g) {
    const P = src.attributes.position.clone(), J = src.attributes.skinIndex.clone(), W = src.attributes.skinWeight.clone(), names = o.skeleton.bones.map(b => b.name);
    const full = W.array instanceof Uint8Array ? 255 : W.array instanceof Uint16Array ? 65535 : 1, get = ['getX', 'getY', 'getZ', 'getW'], mid = { fore: [.33, .81], hind: [.35, -.75] };
    for (let i = 0; i < P.count; i++) {
      let b = 0; for (let k = 1; k < 4; k++) if (W[get[k]](i) > W[get[b]](i)) b = k;
      const m = /^(fore|hind)(foot|toes|_toe\d_\d)_([lr])$/.exec(names[J[get[b]](i)]), y = P.getY(i); if (!m || y > .26) continue;
      const k = clamp((.26 - y) / .14, 0, 1), q = k * k * (3 - 2 * k), c = mid[m[1]], cx = m[3] === 'l' ? c[0] : -c[0], dx = P.getX(i) - cx, dz = P.getZ(i) - c[1], f = Math.min(1, .07 / (Math.hypot(dx, dz) || 1));
      P.setXYZ(i, cx + dx * (1 + (f - 1) * q), y + (Math.max(y, .09) - y) * q, c[1] + dz * (1 + (f - 1) * q));
      if (q > .5) { J.setXYZW(i, names.indexOf(m[1] + 'toes_' + m[3]), 0, 0, 0); W.setXYZW(i, full, 0, 0, 0); }
    }
    g = src.clone(); g.setAttribute('position', P); g.setAttribute('skinIndex', J); g.setAttribute('skinWeight', W); stumps.set(src, g);
  }
  o.geometry = g;
}

export function dragonFromRig(gltf, d) {
  const root = cloneSkinned(gltf.scene);
  const box = new THREE.Box3().setFromObject(gltf.scene), k = LENGTH / (box.max.z - box.min.z);
  root.scale.setScalar(k);
  const g = new THREE.Group(); g.rotation.order = 'YXZ'; g.add(root);
  const B = {}; root.traverse(o => { if (o.isBone) { B[o.name] = o; o.userData.rest = o.quaternion.clone(); o.userData.restP = o.position.clone(); } });
  const mats = [];
  const main = new THREE.Color(bodyHex(d)), bel = new THREE.Color(bellyHex(d));
  root.traverse(o => {
    if (!o.isMesh) return;
    if (o.name.startsWith('DragonHorns_') || (o.parent && o.parent.name.startsWith('DragonHorns_'))) o.visible = (o.name.startsWith('DragonHorns_') ? o.name : o.parent.name) === 'DragonHorns_' + d.horns;
    if (/^Opt_/.test(o.name)) o.visible = chosen(o.name, d);
    if (d.legs === 'flipper' && o.isSkinnedMesh && /^(DragonBody|Opt_cover)/.test(o.name)) pawInFlipper(o);
    o.frustumCulled = false; // skinned: the bounds move with the bones
    const m = o.material = o.material.clone(); mats.push(m);
    if (m.map) m.map.encoding = THREE.LinearEncoding; // the game shows stored colours as they are
    const n = m.name;
    if (n === 'scales') m.color.copy(main);
    else if (n === 'belly') m.color.copy(bel);
    else if (n === 'membrane') { m.color.copy(main).lerp(bel, .35); m.side = THREE.DoubleSide; }
    else if (n === 'wing bone') m.color.copy(main).multiplyScalar(.8);
    else if (n === 'dragon_membrane') { m.side = THREE.DoubleSide; m.emissive.set('#ffffff'); m.emissiveIntensity = .38; painted(m, d); } // daylight glowing through the skin
    else if (n === 'dragon_skin') {
      const [rough, relief] = FINISH[d.cover] || FINISH.scales; m.roughness = rough; m.normalScale.set(relief, relief); painted(m, d);
      if (FINISH[d.cover] && d.cover !== 'scales') wearSkin(m, d.cover);
    }
    else if (n === 'dragon_web') { m.side = THREE.DoubleSide; m.emissive.set('#ffffff'); m.emissiveIntensity = .2; painted(m, d); }
    else if (n === 'dragon_plume') { m.side = THREE.DoubleSide; m.roughness = .8; m.emissive.set('#ffffff'); m.emissiveIntensity = [8].includes(d.color) ? .05 : .2; painted(m, d); }
    else if (n === 'dragon_spikes') { m.side = THREE.DoubleSide; painted(m, d); }
    else if (n === 'crest') m.color.copy(bel).lerp(main, .3);
  });
  // the baked walk loop from the pipeline; everything else is procedural
  const mixer = new THREE.AnimationMixer(root), walkClip = gltf.animations.find(a => /walk/i.test(a.name));
  const walk = walkClip ? mixer.clipAction(walkClip) : null;
  const gaits = walk ? [walk, ...gltf.animations.filter(a => /run\d/i.test(a.name)).sort((a, b) => a.name < b.name ? -1 : 1).map(a => mixer.clipAction(a))] : [];
  const dash = gltf.animations.filter(a => /sprint/i.test(a.name)).sort((a, b) => a.name < b.name ? -1 : 1).map(a => mixer.clipAction(a));
  for (const a of [...gaits, ...dash]) { a.play(); a.setEffectiveWeight(0); a.timeScale = 0; } // the stride clock below sets their time
  const R = {
    g, root, rig: true, B, mixer, walk, gaits, dash, sprint: false, back: false, mats, t: 0, walk_: 0,
    legs: [], wings: [], tail: [], parts: { wings: [], legs: [], tail: [], cover: [], horns: [] },
    body: B.body, head: B.head, neck: B.neck_01, mouth: B.jaw || B.head,
    s: { yaw: null, y: null, yawRate: 0, vy: 0, phase: 0, beat: 0, fold: 1, air: 0, tuckL: 0, tuckR: 0, flare: 0, walkW: 0, sp: {} }
  };
  R.bank = 0;
  // the game makes a hatchling's head bigger and its wings smaller through these
  R.headInner = B.head; R.wingSize = { tiny: .5, fin: .86 }[d.wings] || 1; R.wingGrow = 1;
  R.wings = [{ scale: { setScalar: k => { R.wingGrow = k; } } }];
  if (mats.some(m => m.name === 'dragon_skin')) { R.foldQ = foldedWings(root, B); R.diveQ = foldedWings(root, B, true);
    const tip = new THREE.Object3D(); tip.position.set(0, .74, 0); B.head.add(tip); R.mouth = tip;
    root.updateMatrixWorld(true); // a rider sits at the base of the neck, just in front of the wings, and moves with the back
    R.seat = new THREE.Object3D(); R.seat.position.copy(B.chest.worldToLocal(root.localToWorld(new THREE.Vector3(0, 1.69, .80)))); B.chest.add(R.seat); } // breath leaves from the front of the mouth
  return R;
}

// Closed wings, worked out from where each bone should point: upper arm back along the flank, forearm forward
// to the shoulder, fingers back along the body, with the top of the wing facing outward. Like a resting bat or bird.
function foldedWings(root, B, dive) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Quaternion(), out = {}, world = {}, q = new THREE.Quaternion(), M = new THREE.Matrix4();
  root.getWorldQuaternion(inv).invert();
  for (const [s, sg] of [['l', 1], ['r', -1]]) {
    const v = (x, up, back) => new THREE.Vector3(x * sg, up, -back).normalize();
    // folded: upper arm back along the flank, forearm forward, fingers back. Diving (dive = true): the whole wing swept
    // back into a narrow arrow, top side up, fingers trailing past the hips, like a stooping falcon
    const want = dive ? [['wing_arm_' + s, v(.42, .58, .70)], ['wing_forearm_' + s, v(.16, -.10, .98)]] : [['wing_arm_' + s, v(.24, .10, .95)], ['wing_forearm_' + s, v(.03, .06, -1)]];
    for (let k = 1; k <= 4; k++) for (let j = 1; j <= 3; j++) want.push([`wing_f${k}_${j}_${s}`, dive ? v(.10 - .03 * (k - 1) - .015 * (j - 1), -.06 - .03 * k, 1) : v(.04 - .05 * (j - 1), -.05 - .075 * (k - 1) - .05 * (j - 1), 1)]);
    for (const [n, y] of want) {
      const up = dive ? v(1, .75, 0) : v(1, .35, 0), z = up.addScaledVector(y, -up.dot(y)).normalize(), x = new THREE.Vector3().crossVectors(y, z);
      world[n] = new THREE.Quaternion().setFromRotationMatrix(M.makeBasis(x, y, z));
      const par = B[n].parent.name;
      const pq = world[par] || B[par].getWorldQuaternion(new THREE.Quaternion()).premultiply(inv);
      out[n] = q.copy(pq).invert().multiply(world[n]).clone();
    }
  }
  return out;
}

// rotate a bone away from its rest pose by (x, y, z) radians in its own axes
function pose(b, x, y, z) { if (!b) return; _q.setFromEuler(_e.set(x, y, z)); b.quaternion.copy(b.userData.rest).multiply(_q); }
// add a turn on top of whatever the bone has now (after the walk clip)
function add(b, x, y, z) { if (!b) return; _q.setFromEuler(_e.set(x, y, z)); b.quaternion.multiply(_q); }

// ---------------------------------------------------------------- motion
// Poses found with the pose lab in test-dragon.html. Wing values are for the left side;
// the right side mirrors y and z.
const FOLD = { arm: [-1.1, .7, -1.3], fore: [.35, 0, -2.75], f1: [-2.1, -1.8, -1.5, -1.2], fx: .6, f2: -.12, fingerScale: .4 };   // wings closed along the flanks
// flight legs matched to angles measured on the dragon3 picture: forearm nearly level under the chest (-24 degrees),
// hand dropping straight down from the wrist (-95), fingers down and back (-101); hind legs hanging, lower legs angled back, toes down
// and back. Measured on this rig: +X on foretoes/hindtoes and the toe bones turns fingers and toes UP and forward.
const TUCK = { thigh: .30, shin: -.63, hindfoot: -.7, hindtoes: -.65, upperarm: -.41, forearm: 1.18, forefoot: -1.09, foretoes: -1.41,
  digits: { fore: -.15, hind: -.25 } };
const lerp = (a, b, k) => a + (b - a) * k;
const smoothstep = (a, b, x) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
// carriage from the Project Quadruped video: a proud S-shaped neck rising from the shoulders,
// head held high and level, looking ahead; tail carried level
const POSTURE = { neck: [.4, .15, 0, -.2, -.3], head: -.25, tail: { 1: .05 } };
// in flight the neck reaches forward instead, like your dragon3 picture
const FLY_POSTURE = { neck: [-.25, -.05, 0, .05, .1], head: .12 };
// Strides: metres covered in one full cycle (model units) for the walk and for the full run.
// The legs always cycle at ground speed / stride, so planted feet stay where they land.
const GAIT = { stride: [1.42, 3.8], sprint: [7.0, 12.0], sprintAt: [10, 19], walkMax: 1.5, runAt: 3.9 };
// a damped spring: overshoots a little and settles, which is what makes motion feel alive
function spring(sp, key, target, freq, zeta, dt) {
  const w = freq * Math.PI * 2; let x = sp[key] || 0, v = sp[key + 'v'] || 0;
  const n = Math.max(1, Math.ceil(dt / (1 / 120))), h = dt / n;
  for (let i = 0; i < n; i++) { v += (-2 * zeta * w * v - w * w * (x - target)) * h; x += v * h; }
  sp[key] = x; sp[key + 'v'] = v; return x;
}

export function animRig(R, dt, mode, speed, show, size) {
  const S = R.s, B = R.B, sp = S.sp; R.t += dt; const t = R.t;
  if (dt <= 0) return;
  // how the dragon is moving, measured from its own transform (the game sets it after this call)
  const yaw = R.g.rotation.y, y = R.g.position.y;
  if (S.yaw === null) { S.yaw = yaw; S.y = y; }
  let dyaw = yaw - S.yaw; dyaw = ((dyaw + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  S.yawRate = damp(S.yawRate, clamp(dyaw / dt, -4, 4), 8, dt);
  S.vy = damp(S.vy, clamp((y - S.y) / dt / Math.max(.5, size), -30, 30), 6, dt);
  S.yaw = yaw; S.y = y;
  const flying = mode === 'flap' || mode === 'glide' || mode === 'air' || mode === 'dive' || mode === 'leap', swim = mode === 'swim', ground = !flying && !swim;
  const sz = Math.max(.5, size);

  // ---- slow-changing drives: wingbeat strength, fold, legs, landing flare, banking
  // second-order (critically damped) blends: they start and stop gently, so no joint ever snaps
  if (sp.fold === undefined) { sp.fold = 1; sp.gnd = ground ? 1 : 0; }
  const pace = R.cruise ? clamp(speed / R.cruise, 0, 1.3) : .8;            // 0 hanging in the air, 1 at full cruising speed
  const effort = mode === 'flap' ? lerp(1.35, .85, smoothstep(0, 1, pace)) + clamp(S.vy * .025, 0, .3) : 1;
  S.dive = clamp(spring(sp, 'dive', mode === 'dive' ? 1 : 0, mode === 'dive' ? .9 : 1.3, 1, dt), 0, 1); // nosedive: wings swept back and still
  const beatT = mode === 'flap' ? effort : mode === 'air' ? .25 : mode === 'show' ? .3 : 0;
  S.beat = clamp(spring(sp, 'beat', beatT, beatT > S.beat ? .9 : .5, 1, dt), 0, 1.1);   // beats ease in, die away more slowly
  const foldT = mode === 'leap' ? 1 : flying ? (S.vy < -9 && mode !== 'flap' && !R.diveQ ? .5 : 0) : swim ? .85 : mode === 'show' ? .25 : mode === 'roar' ? .45 : 1;
  S.fold = clamp(spring(sp, 'fold', foldT, foldT < S.fold ? .8 : .45, 1, dt), 0, 1); // open briskly to fly, close gently after landing
  S.flare = clamp(spring(sp, 'flare', mode === 'leap' ? R.landNear || 0 : flying && mode !== 'flap' && S.vy < -.8 && S.vy > -7 && speed < 6 ? 1 : 0, .5, 1, dt), 0, 1);
  S.air = clamp(spring(sp, 'air', flying ? 1 - S.flare * .75 : 0, flying ? .7 : .8, 1, dt), 0, 1); // legs tuck after take-off, reach down to land
  const gnd = clamp(spring(sp, 'gnd', ground ? 1 : 0, .6, 1, dt), 0, 1);  // standing-still details fade in and out
  const reach = S.flare * (1 - gnd);                                         // legs reach forward to land
  const turn = clamp(S.yawRate * .45, -1, 1);
  S.tuckL = spring(sp, 'tkl', flying ? Math.max(0, turn) : 0, .8, 1, dt);         // turning left: the left wing is the inside wing
  S.tuckR = spring(sp, 'tkr', flying ? Math.max(0, -turn) : 0, .8, 1, dt);
  const bankT = flying ? clamp(-S.yawRate * .5 * Math.min(1, speed / 12 + .2), -.95, .95) : clamp(-S.yawRate * .035 * Math.min(6, speed / sz / 2), -.3, .3); // leans into every turn
  // in the air the body is never perfectly still: a slow roll as it rides the air
  R.bank = spring(sp, 'bank', bankT + (1 - gnd) * (.035 * Math.sin(t * .55) + .02 * Math.sin(t * 1.3 + 2)), 1.1, .75, dt);
  // Turning like a serpent. The head swings toward where the dragon wants to go, the neck and shoulders follow it,
  // each joint a little later than the one before, and the hips and tail run along the path the body has just taken.
  // R.want is the angle still to turn: the head looks right at the new direction, never past it
  const want = R.want === undefined ? clamp(.35 * S.yawRate, -.8, .8) : clamp(R.want - .13 * S.yawRate, -1.25, 1.25) * (Math.sign(R.want) === Math.sign(R.want - .13 * S.yawRate) ? 1 : 0);
  const lead = i => spring(sp, 'ld' + i, want, 3.1 - i * .28, .72, dt);          // 0 = head ... 7 = low back
  S.yawU = (S.yawU || 0) + dyaw; S.gone = (S.gone || 0) + (Math.min(9, speed / (R.g.scale.x * R.root.scale.x)) + 2.4) * dt;
  const nose = -R.g.rotation.x;
  S.nose = S.nose === undefined ? nose : S.nose;
  const noseRate = spring(sp, 'nr', clamp((nose - S.nose) / dt, -3, 3), 1.6, .8, dt); S.nose = nose;
  const path = S.path || (S.path = []); path.push([S.gone, S.yawU, nose]); while (path.length > 2 && path[1][0] < S.gone - 5) path.shift();
  const past = (back, c) => {                                              // heading (1) or climb angle (2) when the dragon was `back` metres ago
    const d = S.gone - back; let i = path.length - 1; while (i > 0 && path[i - 1][0] > d) i--;
    if (i === 0) return path[0][c]; const a = path[i - 1], b = path[i], k = clamp((d - a[0]) / Math.max(1e-6, b[0] - a[0]), 0, 1); return lerp(a[c], b[c], k);
  };
  const climb = clamp(S.vy * .04, -.5, .5);
  const tailLift = spring(sp, 'tl', -climb, .9, .45, dt);

  // ---- wingbeat clock: about one beat a second for an adult, never perfectly even
  const hz = (mode === 'flap' ? 1.05 * lerp(1.7, .72, smoothstep(0, 1.1, pace)) : .45) / Math.sqrt(sz * Math.max(.45, R.wingSize || 1)) * (1 + .08 * Math.sin(t * 1.3) + .05 * Math.sin(t * .71 + 1));
  S.phase += dt * hz * Math.PI * 2;
  const ph = S.phase, ang = ph - .24 * Math.sin(ph);                      // top of the stroke at ang = 90 degrees; quicker, stronger downstroke, slower recovery
  const beat = S.beat, breath = .7 * Math.sin(t * 2.2) + .3 * Math.sin(t * 1.43 + .67);

  // 1. rest pose, then the walk clip by ground speed
  for (const n in B) { B[n].quaternion.copy(B[n].userData.rest); B[n].position.copy(B[n].userData.restP); }
  const wantWalk = ground && speed > .25 ? 1 : 0;
  S.walkW = clamp(spring(sp, 'walk', wantWalk, .8, 1, dt), 0, 1);
  const top = R.gaits.length - 1;
  let run = 0;
  const dash = R.dash.length ? clamp(spring(sp, 'dash', R.sprint && ground && speed > 1 ? 1 : 0, 1.8, 1, dt), 0, 1) : 0; // sprinting: the gallop takes over
  if (top >= 0) {
    const v = speed / (R.g.scale.x * R.root.scale.x);                     // ground speed in the model's own metres
    run = S.run = clamp(spring(sp, 'run', top ? clamp((v - GAIT.walkMax) / (GAIT.runAt - GAIT.walkMax), 0, 1) : 0, 1.4, 1, dt), 0, 1);
    const far = R.dash.length > 1 ? clamp((v - GAIT.sprintAt[0]) / (GAIT.sprintAt[1] - GAIT.sprintAt[0]), 0, 1) : 0;  // the faster it goes, the longer it leaps
    const stride = lerp(lerp(GAIT.stride[0], GAIT.stride[1], run), lerp(GAIT.sprint[0], GAIT.sprint[1], far), dash);
    if (S.walkW > .001) S.step = ((S.step || 0) + (R.back ? -1 : 1) * Math.min(3.2, Math.max(v / stride, wantWalk ? .25 : 0)) * dt + 1) % 1;
    const at = run * top, i0 = Math.min(top, Math.floor(at)), f = at - i0;
    R.gaits.forEach((a, i) => { a.time = (S.step || 0) * a.getClip().duration; a.setEffectiveWeight(S.walkW * (1 - dash) * (i === i0 ? 1 - f : i === i0 + 1 ? f : 0)); });
    R.dash.forEach((a, i) => { a.time = (S.step || 0) * a.getClip().duration; a.setEffectiveWeight(S.walkW * dash * (R.dash.length < 2 ? 1 : i ? far : 1 - far)); });
  }
  R.mixer.update(0);

  { const k = R.wingSize * R.wingGrow; B.wing_arm_l.scale.setScalar(k); B.wing_arm_r.scale.setScalar(k); }
  // 2. wings: shoulder, elbow and fingers each a little later than the one before
  for (const [side, sg] of [['l', 1], ['r', -1]]) {
    const tuck = side === 'l' ? S.tuckL : S.tuckR, fold = R.foldQ ? 0 : S.fold, fl = S.flare; // the realistic dragon folds just below
    const gust = .035 * Math.sin(t * 2.1 + sg * .4) + .022 * Math.sin(t * 3.3 + sg * .9);  // air pushing the membrane
    // like a bird: the open wing drives down and forward with its front edge tipped down, then the wrist folds,
    // the wing draws in and swings up and back with its front edge tipped up
    const rec = beat * smoothstep(-.25, .95, Math.cos(ang + .15)), drive = beat * smoothstep(-.1, .9, -Math.cos(ang + .1));
    const aX = .02 + gust + beat * (.05 + .42 * Math.sin(ang)) + Math.min(.12, speed / 80) - tuck * .15 + fl * .1;
    const eX = gust * .6 + beat * .24 * Math.sin(ang - .55);
    const fX = gust * 1.2 + .05 * Math.sin(t * 1.7 + sg) + beat * .24 * Math.sin(ang - 1.1) + fl * .12;
    const aY = drive * .16 - rec * .2 - fl * .3;
    const aZ = beat * .17 * Math.sin(ang + .2) + rec * .08 + tuck * .4 - fl * .2;   // + sweeps back
    const eZ = rec * .34 + tuck * .42, fZ = rec * .42 - drive * .08 + tuck * .3;   // the outer fingers fold most, so the fan closes without crumpling the inner skin
    const br = breath * .03 * fold;                                       // folded wings rise and fall with breathing
    pose(B['wing_arm_' + side], lerp(aX, FOLD.arm[0] + br, fold), sg * lerp(aY, FOLD.arm[1], fold), sg * lerp(aZ, FOLD.arm[2], fold));
    pose(B['wing_forearm_' + side], lerp(eX, FOLD.fore[0], fold), 0, sg * lerp(eZ, FOLD.fore[2], fold));
    for (let k = 1; k <= 4; k++) {
      const lag = (k - 1) * .12;                                           // outer fingers trail the inner ones
      const fx = fX * (1 - k * .08) + beat * .06 * Math.sin(ang - 1.3 - lag);
      // folded fingers also draw in, so the wing skin bunches up close to the body instead of draping over the legs
      B[`wing_f${k}_1_${side}`].scale.setScalar(lerp(1, R.foldQ ? .72 : FOLD.fingerScale, S.fold));
      pose(B[`wing_f${k}_1_${side}`], lerp(fx, FOLD.fx, fold), 0, sg * lerp(fZ * [1.2, .85, .5, .12][k - 1], FOLD.f1[k - 1], fold));
      pose(B[`wing_f${k}_2_${side}`], lerp(fx * .5 + gust * .5, 0, fold), 0, sg * lerp(0, FOLD.f2, fold));
      pose(B[`wing_f${k}_3_${side}`], lerp(fx * .3, 0, fold), 0, 0);
    }
  }

  if (R.diveQ && S.dive > .001) { const k = smoothstep(0, 1, S.dive); for (const n in R.diveQ) B[n].quaternion.slerp(R.diveQ[n], k); }
  if (R.foldQ) { // the realistic dragon closes its wings along its own body shape, from wherever the wingbeat has them
    const k = smoothstep(0, 1, S.fold);
    for (const n in R.foldQ) { B[n].quaternion.slerp(R.foldQ[n], k); if (n.startsWith('wing_arm')) add(B[n], breath * .02 * S.fold + dash * S.walkW * (.02 + .045 * Math.cos((S.step || 0) * Math.PI * 2 - 5.2)), 0, 0); } // wings stay shut, lifting a little as the front paws land
  }

  // 3. the whole body rides the wingbeat: chest heaves, spine flexes, neck steadies the head
  const unit = 1 / (R.g.children[0].scale.x || 1);                       // bone positions are in model units
  if (B.body) B.body.position.y += (beat * .09 * Math.cos(ang - .35) + gnd * breath * .012) * unit * .35;
  const drag = 1 - smoothstep(4, 16, speed) * .6;                         // fast flight straightens the body
  const swimK = swim ? 2.2 : 1;
  const wave = i => drag * swimK * (.55 * Math.sin(t * (swim ? 4.5 : 1.9) - i * .5) + .2 * Math.sin(t * 3.1 - i * .7 + .17));
  const sp1 = beat * .03 * Math.cos(ang - .4), sp2 = beat * .025 * Math.cos(ang - .7), sp3 = beat * .025 * Math.cos(ang - 1);
  const L = [0, 1, 2, 3, 4, 5, 6, 7].map(lead);
  add(B.spine_01, sp1, 0, wave(0) * .02 + R.bank * .03 + L[7] * .09);
  add(B.spine_02, sp2, 0, wave(1) * .02 + L[7] * .10);
  add(B.chest, sp3 + breath * .012, 0, wave(2) * .015 + L[6] * .10);
  add(B.hips, -beat * .03 * Math.cos(ang - .2), 0, -wave(0) * .02 - clamp(past(0, 1) - past(.7, 1), -.24, .24));
  // neck: leads into turns, looks around when idle, and moves against the heave so the head stays steady
  // walking: the head nods with each front footfall and the neck sways with the stride, as in the video
  const wph = (S.step || 0) * Math.PI * 2, ww = S.walkW * (1 - run * .6) * (1 - dash), stand = gnd * (1 - .75 * dash);
  const nod = ww * .05 * Math.sin(2 * wph - .6), swayN = ww * .05 * Math.sin(wph + .4);
  const look = lerp(.2 * Math.sin(t * .5), .5 * Math.sin(t * .37) + .3 * Math.sin(t * .83 + 1.3), gnd);
  for (let i = 1; i <= 5; i++) {
    const n = B['neck_0' + i]; if (!n) continue;
    add(n, lerp(FLY_POSTURE.neck[i - 1], POSTURE.neck[i - 1], stand) + (i > 3 ? -nod * .6 : nod * .3) + climb * .06 - (sp1 + sp2 + sp3) * [.5, .3, .1, .05, .05][i - 1] + beat * .018 * Math.cos(ang - i * Math.PI * .4) + breath * .006 + (mode === 'roar' && i > 2 ? .12 : 0) + (i < 3 ? gnd * .02 * Math.sin(t * .6) : 0) + clamp(noseRate * .045, -.09, .09),
      L[6 - i] * .10 * stand, L[6 - i] * .15 + look * .035 * (1 - Math.min(1, Math.abs(want) * 2)) - R.bank * .08 + wave(-i) * .01 + swayN * (i < 3 ? 1 : -.5));
  }
  add(B.head, lerp(FLY_POSTURE.head, POSTURE.head, stand) + nod * .5 + (mode === 'roar' ? .15 : 0) - climb * .05 + noseRate * .05 + beat * .012 * Math.cos(ang - 1.4), -R.bank * .5, L[0] * .22 + look * .03);
  // the mouth opens downward (-X on the jaw bone) and eases open and shut
  const roar = clamp(spring(sp, 'roar', mode === 'roar' ? 1 : R.breathing ? .7 : 0, 1.6, 1, dt), 0, 1);
  if (B.jaw) add(B.jaw, -(roar * (.46 + Math.sin(t * 22) * .03) + .012 + .01 * breath), 0, 0);
  // tail: a travelling wave, the flap's ripple running down it, and a whip-like follow-through on turns
  for (let i = 1; i <= 10; i++) {
    const b = B['tail_' + String(i).padStart(2, '0')]; if (!b) continue;
    const u = i / 10, d0 = .8 + .36 * (i - 1), d1 = d0 + .36;
    add(b, (POSTURE.tail[i] || 0) + tailLift * .015 * (.4 + u) + clamp(past(d0, 2) - past(d1, 2), -.12, .12) + beat * .08 * Math.sin(ang - 1.1 - i * .42) * (.3 + u) + gnd * .006 * Math.sin(t * 1.1 - i * .3),
      0, wave(i + 2) * .04 * (.25 + u) - clamp((past(d0, 1) - past(d1, 1)) * 1.15, -.24, .24) + R.bank * .035 * u);
  }

  // 4. legs: drawn up under the body in flight, swinging softly with each beat; reach down to land
  // diving down close to the ground: the front legs reach out of the dive to land on the front feet first
  S.land = clamp(spring(sp, 'land', mode === 'dive' || (flying && S.dive > .05) ? (R.landNear || 0) : 0, ground ? .9 : 2.4, 1, dt), 0, 1) || 0;
  // swimming: the legs hang in the water the same way, and the kicks quicken with speed
  const sw = S.swim = clamp(spring(sp, 'swim', swim ? 1 : 0, .8, 1, dt), 0, 1), push = smoothstep(.2, 4, swim ? speed : 0);
  S.kick = (S.kick || 0) + dt * (2.2 + 4.3 * push);
  const air = Math.max(S.air, sw), land = S.land;
  for (const [side, sg] of [['l', 1], ['r', -1]]) {
    const swing = beat * Math.sin(ang - 1.6 + (sg > 0 ? 0 : .3));
    add(B['thigh_' + side], TUCK.thigh * air + swing * .12 * air + reach * .35, 0, 0);
    add(B['shin_' + side], TUCK.shin * air + swing * .08 * air, 0, 0);
    add(B['hindfoot_' + side], TUCK.hindfoot * air + .12 * Math.sin(t * 1.6 + sg) * air, 0, 0);
    add(B['hindtoes_' + side], TUCK.hindtoes * air, 0, 0);
    const armAir = air * (1 - land);                                       // arms come out of the tuck as the ground rushes up
    add(B['upperarm_' + side], TUCK.upperarm * armAir + swing * .1 * armAir + reach * .3 + land * .5, 0, 0);
    add(B['forearm_' + side], TUCK.forearm * armAir - swing * .08 * armAir - land * .25, 0, 0);
    add(B['forefoot_' + side], TUCK.forefoot * armAir + .1 * Math.sin(t * 1.9 + sg) * armAir + land * .35, 0, 0);
    add(B['foretoes_' + side], TUCK.foretoes * armAir + .08 * Math.sin(t * 2.3 + sg * 2) * armAir + land * .2, 0, 0);
    for (const kind of ['fore', 'hind']) for (let k = 1; k <= 3; k++) { // fingers and toes hang down and back in flight, flexing now and then
      const flex = .08 * Math.sin(t * 1.1 + k * .7 + sg + (kind === 'fore' ? 0 : 2)), da = kind === 'fore' ? air * (1 - land) : air;   // fingers spread for the landing
      add(B[`${kind}_toe${k}_1_${side}`], (TUCK.digits[kind] + flex) * da, 0, 0);
      add(B[`${kind}_toe${k}_2_${side}`], (TUCK.digits[kind] * 1.2 + flex) * da, 0, 0);
    }
    if (sw > .001) { // paddling: the legs hang and trail as in flight, and kick in turn; each joint follows a little after the one above it
      const a = S.kick + (sg > 0 ? 0 : Math.PI), b = a + Math.PI * .5, K = sw * (.55 + .45 * push), c = (q, lag) => Math.sin(q - lag) + .18 * Math.sin(2 * (q - lag) + .6);
      add(B['thigh_' + side], K * .42 * c(a, 0), 0, 0); add(B['shin_' + side], K * .40 * c(a, .9), 0, 0); add(B['hindfoot_' + side], K * .34 * c(a, 1.6), 0, 0); add(B['hindtoes_' + side], K * .22 * c(a, 2.2), 0, 0);
      add(B['upperarm_' + side], K * .30 * c(b, 0), 0, 0); add(B['forearm_' + side], K * .28 * c(b, .9), 0, 0); add(B['forefoot_' + side], K * .24 * c(b, 1.6), 0, 0);
    }
  }
}
