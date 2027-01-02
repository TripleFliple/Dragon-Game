// Game data and tuning. Change numbers here, not in the systems.

export const WORLD = {
  size: 3072,          // world units across (dragon hatchling ~0.6, grown ~1.25)
  cells: 768,          // heightmap cells per side (cell = 4 units)
  chunkCells: 64,      // terrain chunk = 64 cells = 256 units
  edgeMargin: 200,     // open sea between the farthest island and the invisible wall around the world
  seaFloor: -46,       // depth of the open sea beyond the height map
  seaLevel: 0
};

// Quality presets. 'auto' picks low on phones/tablets, medium elsewhere.
export const QUALITY = {
  low:    { pixelRatio: 1.0, view: 700,  lod: [180, 380, 700],  fine: 60,  grass: 75,    treeDist: 280, treeDetail: 100, propModel: 60, fog: 620,  humans: 50,  critters: 24, precip: 500, antialias: false },
  medium: { pixelRatio: 1.35, view: 950, lod: [240, 520, 950],  fine: 140, grass: 120,   treeDist: 460, treeDetail: 200, propModel: 100, fog: 850,  humans: 90,  critters: 36, precip: 900, antialias: true },
  high:   { pixelRatio: 1.75, view: 1300, lod: [320, 700, 1300], fine: 220, grass: 170,   treeDist: 620, treeDetail: 270, propModel: 150, fog: 1150, humans: 140, critters: 48, precip: 1400, antialias: true }
};

// Body parts: s = [land, air, water]. 'model' is the slot name a glTF part can fill later.
export const PARTS = [
  { k: 'wings', label: 'Wings', opts: [
    { id: 'bat', name: 'Leather wings', s: [0, 4, 0], note: 'Strong flyer' },
    { id: 'feather', name: 'Feather wings', s: [0, 5, -1], note: 'Fastest flyer, soggy in water' },
    { id: 'tiny', name: 'Tiny wings', s: [1, 2, 0], note: 'Short, low flights' },
    { id: 'fin', name: 'Fin wings', s: [0, 2, 2], note: 'Flies and swims' },
    { id: 'none', name: 'No wings', s: [1, 0, 1], note: 'Never flies' }] },
  { k: 'legs', label: 'Legs', opts: [
    { id: 'runner', name: 'Runner legs', s: [5, 0, 0], note: 'Fastest on land' },
    { id: 'climber', name: 'Climber claws', s: [3, 0, 0], note: 'Climbs trees fast' },
    { id: 'stubby', name: 'Paddle feet', s: [2, 0, 2], note: 'Bit of both' },
    { id: 'flipper', name: 'Flippers', s: [0, 0, 5], note: 'Slow on land' }] },
  { k: 'tail', label: 'Tail', opts: [
    { id: 'spade', name: 'Spade tail', s: [1, 1, 0], note: 'Classic' },
    { id: 'feather', name: 'Feather tail', s: [0, 2, 0], note: 'Steers in the air' },
    { id: 'fin', name: 'Fin tail', s: [0, 0, 3], note: 'Pushes through water' },
    { id: 'club', name: 'Balance tail', s: [2, 0, 0], note: 'Steady when running' }] },
  { k: 'cover', label: 'Covering', opts: [
    { id: 'scales', name: 'Heat-proof scales', s: [1, 0, 1], comfy: ['desert', 'volcano', 'badlands', 'savanna'], harsh: ['tundra', 'glacier', 'taiga'], note: 'Loves heat' },
    { id: 'fur', name: 'Fluffy fur', s: [1, 0, 0], comfy: ['tundra', 'glacier', 'taiga', 'alpine'], harsh: ['desert', 'volcano', 'jungle', 'savanna'], note: 'Loves the cold' },
    { id: 'feathers', name: 'Feathers', s: [0, 2, -1], comfy: ['forest', 'meadow', 'jungle', 'alpine'], harsh: ['volcano', 'ocean', 'swamp'], note: 'Light and airy' },
    { id: 'slick', name: 'Slick skin', s: [0, 0, 2], comfy: ['ocean', 'beach', 'swamp', 'lake'], harsh: ['desert', 'volcano', 'badlands'], note: 'Breathes under water!' }] },
  { k: 'horns', label: 'Horns', opts: [
    { id: 'curly', name: 'Curly horns', s: [0, 0, 0], note: 'Just for looks' },
    { id: 'swept', name: 'Swept horns', s: [0, 0, 0], note: 'Just for looks' },
    { id: 'crown', name: 'Crown of horns', s: [0, 0, 0], note: 'Just for looks' },
    { id: 'nub', name: 'Little nubs', s: [0, 0, 0], note: 'Just for looks' },
    { id: 'none', name: 'No horns', s: [0, 0, 0], note: 'Just for looks' }] },
  { k: 'color', label: 'Colors' }
];
// The realistic dragon is the game's dragon. ?olddragon in the address shows the first simple one, for comparing.
const BLUE = !/[?&](old|draft)dragon/.test(location.search);
// Paint for the realistic dragon: [shadow along the back, main colour, light edges and wing skin]. The first is the approved blue.
export const PAINTS = [
  ['#0f2952', '#1c4d7f', '#5795b1'], // sapphire
  ['#08301d', '#16703c', '#74c27c'], // emerald
  ['#3c070d', '#a01b22', '#ea7a58'], // ruby
  ['#210d4c', '#5d2fa3', '#ad8de6'], // amethyst
  ['#4d2405', '#c47c10', '#f6d46c'], // gold
  ['#043332', '#0f837c', '#71d6c4'], // turquoise
  ['#56112f', '#d04c84', '#f9aecb'], // rose
  ['#15181e', '#4a515d', '#9ba6b4'], // storm
  ['#617084', '#b9c5d1', '#f1f6fa'], // snow
  ['#040508', '#181b26', '#505a76']  // midnight
];
export const BELLY_PAINTS = ['#c5d4da', '#f0dfb6', '#e6b94e', '#f2c6c2', '#cdeac0', '#d2c3f0']; // pearl (approved), cream, gold, blush, mint, lilac
export const COLOR_NAMES = BLUE ? ['Sapphire', 'Emerald', 'Ruby', 'Amethyst', 'Gold', 'Turquoise', 'Rose', 'Storm', 'Snow', 'Midnight'] : [];
export const COLORS = BLUE ? PAINTS.map(p => p[1]) : ['#3fbf6f', '#ef5a43', '#4a8fe7', '#9b5de5', '#f2b134', '#22b8a8', '#f781b0', '#6b6f7a', '#e9eef5', '#2c3e66'];
export const BELLY = BLUE ? BELLY_PAINTS : ['#ffe6a1', '#fff6ea', '#c4e4ff', '#ffd3df', '#dff3c4', '#d8c3ff'];
// a colour from the colour wheel becomes a full paint: deep shade, main colour, light highlight
export function hexToHsl(hex) { const c = parseInt(hex.slice(1), 16), r = (c >> 16 & 255) / 255, g = (c >> 8 & 255) / 255, b = (c & 255) / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  let h = 0, s = 0; if (d) { s = d / (1 - Math.abs(2 * l - 1)); h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; if (h < 0) h += 360; } return [h, s, l]; }
export function hslToHex(h, s, l) { s = Math.max(0, Math.min(1, s)); l = Math.max(0, Math.min(1, l)); const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l), f = n => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return '#' + [f(0), f(8), f(4)].map(x => Math.round(x * 255).toString(16).padStart(2, '0')).join(''); }
export function paintFrom(hex) { const [h, s, l] = hexToHsl(hex); return [hslToHex(h, Math.min(1, s * 1.1 + .05), l * .32), hex, hslToHex(h, s * .75, l + (1 - l) * .55)]; }
export const bodyPaint = d => d.custom ? paintFrom(d.custom) : (PAINTS[d.color] || PAINTS[0]);
export const bodyHex = d => d.custom || COLORS[d.color] || COLORS[0];
export const bellyHex = d => d.bellyCustom || BELLY[d.belly] || BELLY[0];
export const DEFAULT_DESIGN = { wings: 'bat', legs: 'runner', tail: 'spade', cover: 'scales', horns: BLUE ? 'swept' : 'curly', color: 0, belly: 0 };

// the realistic dragon is a big animal: a grown-up's shoulder is above a person's head. SIZE_K: how much bigger than the old dragon
// growing up: how fast a well-fed dragon grows on its own (per second) and how much of each meal goes into growing
export const GROW = { passive: .25, meal: .4 };
export const SIZE_K = BLUE ? 2.4 : 1;
export const STAGES = BLUE ? [
  { name: 'Hatchling', size: 1.1, speed: 0.55 },
  { name: 'Young dragon', size: 2.0, speed: 0.8 },
  { name: 'Grown-up dragon', size: 3.0, speed: 1.1 }
] : [
  { name: 'Hatchling', size: 0.6, speed: 0.75 },
  { name: 'Young dragon', size: 0.9, speed: 0.9 },
  { name: 'Grown-up dragon', size: 1.25, speed: 1.1 }
];

// Jumping. A jump carries the speed the dragon leaves the ground with; the stick steers it all the way down.
// hop, tap: metres covered on flat ground from a standstill, per unit of dragon size, with the stick held forward all the
// way and with no stick at all (a grown dragon, size 3: 20 feet and 10 feet).
// chain: a tap this many seconds before landing is saved for the next hop instead of opening the wings.
// sprintKeep: how much of the speed above a normal run a sprinting jump keeps (the rest goes into the leap, quickly but smoothly, at rate bleed).
// safeFall: a drop (metres) that never hurts. Beyond it each metre costs perMetre health, up to worst.
// hold: how long (seconds) Jump is held after leaping before a grown dragon starts to flap.
export const JUMP = { hop: 2.03, tap: 1.015, chain: .16, steer: 3, release: 1.6, sprintKeep: .15, bleed: 5, safeFall: 16, firstHurt: 8, perMetre: 1.8, worst: 85, hold: .28 };

// Abilities from stats. There is no height limit; sky cities sit at 150-240.
export function abilities(stats, design, stage) {
  const [L, A, W] = stats, wing = design.wings !== 'none';
  // the realistic dragon flies faster and can sprint; land points (legs, tail) raise the sprint, air points (wings, tail) raise flying
  const F = BLUE ? 2.6 : 1;
  return {
    sprint: (3.4 + L * 0.6) * 3.1 + L * .9,
    turnLand: 1 + (design.tail === 'club' ? .25 : 0), turnAir: 1 + (design.tail === 'feather' ? .3 : 0),
    walk: 3.4 + L * 0.6, climb: (1.8 + L * 0.25 + (design.legs === 'climber' ? 2.5 : 0)) * (BLUE ? 1.8 : 1),
    swim: (1.8 + W * 0.65) * F, glide: (8 + A * 1.0) * F, sink: Math.max(1.2, 5.5 - A * 0.45),
    fly: (10 + A * 1.5) * F, lift: (3.5 + A * 0.8) * (F > 1 ? 1.9 : 1),
    oxy: 10 + W * 2.5 + (design.cover === 'slick' ? 5 : 0),
    canGlide: wing && stage >= 1, canFly: wing && stage >= 2
  };
}

// Biomes. id order matters (stored as bytes in the world data).
export const BIOMES = [
  { id: 'ocean', name: 'Ocean', color: '#d9c58a' },
  { id: 'beach', name: 'Beach', color: '#e9d79b' },
  { id: 'meadow', name: 'Meadow', color: '#7fa85a' },
  { id: 'forest', name: 'Forest', color: '#4a8642' },
  { id: 'jungle', name: 'Jungle', color: '#2f7836' },
  { id: 'swamp', name: 'Swamp', color: '#5d7a45' },
  { id: 'desert', name: 'Desert', color: '#e8c27a' },
  { id: 'savanna', name: 'Savanna', color: '#c4b25a' },
  { id: 'badlands', name: 'Red canyons', color: '#c9774a' },
  { id: 'taiga', name: 'Pine woods', color: '#4d7d5a' },
  { id: 'tundra', name: 'Snowy plains', color: '#e6eef5' },
  { id: 'alpine', name: 'Mountains', color: '#8a8f86' },
  { id: 'glacier', name: 'Glacier', color: '#f4f9ff' },
  { id: 'volcano', name: 'Volcano', color: '#5a4a48' },
  { id: 'lake', name: 'Lake', color: '#cdb98a' }
];
export const BI = Object.fromEntries(BIOMES.map((b, i) => [b.id, i]));

// Breath powers. 'puff' is what every hatchling has.
export const POWERS = {
  puff: { name: 'Warm puff', color: ['#ffb03a', '#ffe27a'], range: 5, where: 'Every dragon has it' },
  fire: { name: 'Fire', color: ['#ff5a14', '#ffb03a', '#ffe27a'], range: 9, where: 'Inside a volcano crater' },
  ice: { name: 'Ice', color: ['#bff4ff', '#ffffff', '#7fd4ff'], range: 8, where: 'On top of the glacier peak' },
  lightning: { name: 'Lightning', color: ['#fff9a8', '#a8c8ff', '#ffffff'], range: 16, where: 'Inside the great thunderstorm' },
  water: { name: 'Water', color: ['#3db5e6', '#bff4ff', '#ffffff'], range: 9, where: 'At the deep sea whirlpool' },
  crystal: { name: 'Crystal', color: ['#bff4ff', '#e2c8ff', '#9dffe0', '#ffffff'], range: 11, where: 'At the sacred crystal, deep under the great sky city' }
};

// Territory spot kinds: which stat is needed, and which contests can be held there
export const TERRITORY = {
  peak:   { name: 'Mountain peak nest', stat: 1, need: 6, contests: ['highest', 'race', 'roar'] },
  grotto: { name: 'Sea grotto nest', stat: 2, need: 5, contests: ['race', 'hunt', 'roar'] },
  mesa:   { name: 'Canyon mesa nest', stat: 0, need: 5, contests: ['race', 'hunt', 'roar'] },
  crater: { name: 'Warm crater nest', stat: 0, need: 4, contests: ['roar', 'race'] },
  grove:  { name: 'Giant tree nest', stat: 0, need: 4, contests: ['hunt', 'roar', 'race'] },
  isle:   { name: 'Cloud isle nest', stat: 1, need: 7, contests: ['highest', 'race'] }
};

// Model slots. Set a URL to a .glb exported from the Blender pipeline and the
// game uses it instead of the placeholder. See js/models.js for the rig contract.
export const ASSETS = {
  // the skinned Blender dragon with every body part (built by C:\3d-pipeline\blender-scripts\dragon\game.py)
  dragonBase: BLUE ? 'models/dragon/blue-dragon.glb' : /draftdragon/.test(location.search) ? 'models/dragon/dragon-draft.glb' : null,
  dragonParts: {},      // e.g. { 'wings/feather': 'models/wings_feather.glb' }
  human: null,
  // Static world props: a type from worldgen -> .glb. Used for nearby props; far ones stay simple.
  props: {},
  clouds: [1, 2, 3, 4].map(i => `models/world/cloud${i}.glb`),
  // World models from C:\3d-pipeline\blender-scripts\world (several looks per type; each prop picks one)
  world: Object.fromEntries(Object.entries({ broad: 3, birch: 2, pine: 2, willow: 1, acacia: 2, palm: 2, jungle: 2, dead: 2, cactus: 2 })
    .map(([t, n]) => [t, Array.from({ length: n }, (_, i) => `models/world/tree_${t}${i + 1}.glb`)]).concat([['rock', [1, 2, 3, 4].map(i => `models/world/rock${i}.glb`)], ['cottage', [1, 2, 3, 4, 5, 6, 7].map(i => `models/world/house${i}.glb`)], ['island', [1, 2, 3, 4].map(i => `models/world/island${i}.glb`)]])),
  // Village and town houses (not sky cities). Scaled to each house's footprint.
  buildings: {} // houses are in world.cottage
};
