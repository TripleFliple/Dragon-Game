// The character maker: dresses each villager from the two approved bases (a man and a woman) with
// a hair style and colour, a shade of peach skin, clothes in two colours, legs and shoes, and
// sometimes a beard or a hat.  Uses its own random stream (seeded from the villager's id) so the
// towns themselves are laid out exactly as before.

import { rng } from './core.js';

// skin: shades of peach, light to sun-tanned
export const SKIN_TONES = ['#f7dcc8', '#f3d0b6', '#efc4a4', '#e9b793', '#e2aa84', '#d99c76', '#f5d5bc', '#ecbd9b', '#dfa47c', '#d2946b'];
export const HAIR_COLOURS = ['#2a1a10', '#3d2616', '#5a3a22', '#7a5233', '#a77a4b', '#d2ad6e', '#e3c78f', '#8e3f1c', '#b4552a', '#1b1714'];
const GREYS = ['#9a948c', '#c8c2b8', '#e6e1d8'];
const EYES = ['#5b3a1e', '#6e4a28', '#3f6f8a', '#5a7f63', '#7a6a3a', '#4b5f86'];
const CLOTH = ['#a83228', '#c25a2e', '#d6a437', '#6f8f3a', '#3f7a52', '#2f6f86', '#3c4f8a', '#6a4a8a', '#8a3a5a', '#7a5a3a', '#8c8678', '#e8dfcc', '#5d6d7e', '#b8432f', '#4f6b3a'];
const TRIM = ['#e8d9b0', '#d9b44a', '#a83228', '#2f4f6f', '#f0ebe0', '#6b3f22', '#3a2a1e'];
const PANTS = ['#3b3b4f', '#5a4632', '#2f4f6f', '#6b5b4b', '#7d7468', '#4a3e30'];
const BOOTS = ['#6b3f22', '#4a2e1c', '#8a2f22', '#2e241c', '#5c4a3a'];
const HATS = ['#5a4a38', '#3d3a36', '#7a2a22', '#2f4060', '#6b5a3a', '#8a7a5a'];
const SCARF = ['#c0392b', '#e8dfcc', '#2e86c1', '#d68910', '#7d3c98', '#27ae60', '#f0b8a8'];

const FEMALE = new Set(['Ada', 'Cora', 'Elin', 'Greta', 'Ivy', 'Lena', 'Nell', 'Rosa', 'Tess', 'Uma', 'Wren', 'Mara', 'Lily', 'June']);
const MALE = new Set(['Bo', 'Dex', 'Finn', 'Hugo', 'Jory', 'Milo', 'Otto', 'Teo', 'Arlo', 'Zed']);

function seedOf(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

export function dressUp(h, kind) {
  const r = rng(seedOf(h.id + ':look')), L = h.look, kid = L.kid;
  const f = FEMALE.has(h.name) ? true : MALE.has(h.name) ? false : r() < .5;
  const royal = kind === 'city' && /#1$/.test(h.id);   // each city has an old king or queen
  const elder = royal || (!kid && r() < .18), rich = royal || (kind === 'city' && r() < .25);
  const p = (a) => r.pick(a), chance = (x) => r() < x;
  L.f = f; L.elder = elder;
  L.skinC = p(SKIN_TONES);
  L.hairC = elder ? p(GREYS) : p(HAIR_COLOURS);
  L.eyeC = p(EYES);
  L.main = h.role === 'guard' ? '#6d7680' : p(CLOTH);
  L.acc = h.role === 'guard' ? '#8a2f22' : p(TRIM);
  L.pantsC = p(PANTS); L.bootC = p(BOOTS);
  L.hatC = p(HATS); L.beard = null; L.hat = null;
  if (f) {
    L.head = 'head_f';
    L.body = rich ? 'body_gown' : (chance(.45) ? 'body_apron' : 'body_dress');
    L.arm = L.body === 'body_gown' ? 'arm_wide' : (chance(.6) ? 'arm_puff' : 'arm_sleeve');
    L.leg = 'leg_skirt';
    L.hairS = kid ? p(['hair_long', 'hair_braid', 'hair_bob']) : elder ? p(['hair_bun', 'hair_braid']) : p(['hair_long', 'hair_long', 'hair_bun', 'hair_braid', 'hair_bob']);
    if (!kid && chance(elder ? .5 : .2)) { L.hat = 'hat_scarf'; L.hatC = p(SCARF); }
    else if (h.role === 'farmer' && chance(.5)) L.hat = 'hat_straw';
  } else {
    L.head = 'head_m';
    L.body = h.role === 'guard' ? 'body_tunic' : rich || (elder && chance(.5)) ? (elder && chance(.5) ? 'body_robe' : 'body_kaftan') : (chance(.5) ? 'body_tunic' : 'body_shirt');
    L.arm = (L.body === 'body_kaftan' || L.body === 'body_robe') ? 'arm_wide' : (L.body === 'body_shirt' && chance(.4) ? 'arm_short' : 'arm_sleeve');
    L.leg = (h.role === 'farmer' || kind === 'village') && chance(.5) ? 'leg_wraps' : 'leg_trousers';
    L.hairS = chance(.75) ? 'hair_short' : 'hair_longm';
    if (!kid) { const b = r(); L.beard = elder ? (b < .7 ? 'beard_full' : 'beard_short') : b < .25 ? 'beard_full' : b < .45 ? 'beard_short' : b < .58 ? 'beard_stache' : null; }
    const hb = r();
    if (h.role === 'farmer') L.hat = hb < .6 ? 'hat_straw' : null;
    else if (rich || h.role === 'guard') L.hat = hb < .6 ? 'hat_tall' : null;
    else L.hat = hb < .35 ? 'hat_cap' : null;
  }
  if (royal) {   // grey or white hair, a crown, a royal robe or gown
    L.kid = false; L.hairC = p(['#c8c2b8', '#e6e1d8', '#f2efe8']); L.hat = 'hat_crown';
    if (f) { L.body = 'body_gown'; L.arm = 'arm_wide'; L.hairS = 'hair_bun'; L.main = p(['#7a1f2b', '#2f3f7a', '#5a2a6a']); L.acc = '#d9b44a'; }
    else { L.body = 'body_robe'; L.arm = 'arm_wide'; L.hairS = 'hair_longm'; L.beard = 'beard_full'; L.main = p(['#7a1f2b', '#2f3f7a', '#5a2a6a']); L.acc = '#d9b44a'; }
    L.royal = true;
  }
  if (L.body === 'body_shirt') L.acc = p(['#5a3a22', '#3a2a1e', '#6b5b4b', '#2f4f6f', '#7a2a22']);      // the vest
  if (L.body === 'body_robe' && !royal) L.main = p(['#3c4f8a', '#6a4a8a', '#7a5a3a', '#2f6f86', '#8a3a5a']);
  L.height = L.kid ? .6 + r() * .18 : (f ? .95 : 1) * (.96 + r() * .08);   // children from little ones to nearly grown
  // the simple villagers (used when the models aren't loaded) get matching colours
  L.skin = L.skinC; L.hair = L.hairC; L.shirt = L.main;
  return h;
}
