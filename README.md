# Dragon game (v2 framework)

A kid-friendly open-world dragon game that runs in any modern browser, touch first.
Design a dragon inside its egg, hatch, eat to grow from hatchling to glider
to flyer, and explore a new procedurally generated world every game.

Play it: open `index.html` through any web server (GitHub Pages works as is).
On this PC: double-click `Play.cmd`. (`Play Blue Dragon.cmd`, one folder up, starts as a grown-up for testing.)
Elsewhere: `npx http-server .` then open http://localhost:8080

## The dragon

One realistic dragon with every part from the hatching screen (wings, legs, tail, covering, horns, colours) in
`models/dragon/blue-dragon.glb`, plus skin pictures `skin_<covering>_*.jpg` that load only when worn.

- Built by `C:\3d-pipeline\blender-scripts\dragon\game.py` (about 4 minutes); extra parts are in `parts.py` there.
- Parts are meshes named `Opt_<slot>_<choice>`; `js/dragonrig.js` shows the chosen ones, mixes the paint and does all the motion.
- Colours: `PAINTS` and `BELLY_PAINTS` in `js/config.js`. Speeds: `abilities()` there. Jumps and fall damage: `JUMP` there. Sizes: `STAGES` there.
- Keys: W A S D move (tap a direction twice quickly to sprint; on touch, let go of the stick and touch it again quickly), Space jump (steer it with the stick; tap again in the air to open the wings; grown dragons hold it to flap, arrows up and down while held), F breath, G grab.
- Add `?olddragon` to the address to see the first simple dragon. The game from before the switch is in
  `Dragon Game\Backups\normal-game-before-new-dragons-2026-12-19`.

## The cousins' list (December 2026)

- `js/pets.js`, `js/friends.js`: cats and dogs that follow and ride along, shy unicorns. Models: `C:\3d-pipeline\blender-scripts\world\friends.py`.
- `js/caves.js`: cave rooms and mouths, the burrow, sewer rats. `js/wild.js`: friendly dragons, rivals and sea dragons.
- `js/city.js`: the underwater dragon city. `js/boats.js`: sailing boats and galleons (ride, steer, stop before the shore).
- `js/flattrees.js`: extra trees that are pictures turning to face the camera. `SEE` in `js/models.js`: trees open up around the dragon.

## What's in v2

- **New world generator** (`js/worldgen.js`): a 3 km island with mountain ranges,
  rivers traced downhill to the sea, lakes, two volcanoes, red canyon terraces and
  14 biomes from temperature and moisture. Cities with walls, keeps, markets and a
  dragon shelter; hilltop fortresses with beacons; villages; floating sky cities;
  farms and roads between towns. Same seed = same world.
- **Humans** live in every settlement, wander, wave at dragon friends, and offer jobs:
  hunting, finding lost things, rides to other towns, lighting beacons (fire breath),
  watering fields (water breath). Jobs build your **bond** with a town. Trusted
  friends can rest in a city's dragon shelter or move in there.
- **Rival dragons** hold prime nest spots (mountain peaks, sea grottos, canyon mesas,
  volcano craters, giant trees, a cloud isle). You need a matching build to challenge
  them, then win a race, fly-highest, roaring (button tapping) or hunting contest.
- **Breath powers** earned at special places: fire (volcano crater), ice (glacier
  summit, freezes water into floating ice), lightning (inside the great thunderstorm),
  water (deep sea whirlpool, makes trees fruit). Switch with the ⇄ button.
- Weather by region, day and night, minimap and big map, treasures to carry home,
  dropped bag on death, build a nest anywhere, autosave.

## World edge and messages

- The world is a circle (`World.edge`, 200 m past the farthest island) with an invisible wall. Beyond the height map, `outerHeight` slopes the ground into the sea.
- `game.hint` shows a how-to message once ever; warnings once in each life. Town names (`arrive` in `js/main.js`) show on landing or walking in, never while flying.

## Code map

| File | What it does |
| --- | --- |
| `js/config.js` | All tuning: parts and stats, biomes, powers, territories, quality presets, model slots |
| `js/core.js` | Noise, seeded random, spatial grid, save helpers (no three.js) |
| `js/worldgen.js` | Pure-data world generator (portable to Unity C# line by line) |
| `js/terrain.js` | Terrain chunks with 3 detail levels, water, instanced trees per chunk |
| `js/settlements.js` | Builds towns as merged meshes plus colliders and residents |
| `js/models.js` | **Model slots**: placeholder dragon, trees, humans; glTF loader + rig contract |
| `js/outline.js` | The thin white line around what Grab will use (`game.findTarget` in `main.js` picks it: whatever the dragon points at) |
| `js/player.js` | Dragon movement, survival, growth, breath, death |
| `js/islands.js` | Floating islands: solid in the exact shape of their models |
| `js/humans.js` | Human behaviour, instanced rendering, job generator |
| `js/critters.js` | Animals to hunt and pickups (fruit, treasures) |
| `js/rivals.js` | Rival dragons and contests |
| `js/fx.js` | Particles, rain/snow/sand, sky and day/night |
| `js/ui.js`, `js/input.js` | Screens, HUD, maps; touch and keyboard controls |
| `js/main.js` | Glue: world setup, main loop, camera, grabbing, jobs, contests, saving |

## Swapping in real models from the Blender pipeline

Set a path in `ASSETS` in `js/config.js`, for example `dragonBase: 'models/dragon_base.glb'`.
The dragon .glb must follow the rig contract at the top of `js/models.js`:
bones `spine, neck, head, leg_FL, leg_FR, leg_BL, leg_BR, wing_L, wing_R, tail_1..tail_6`,
an empty named `mouth`, part meshes named `<slot>_<id>` (e.g. `wings_feather`),
and materials named `main` and `belly` for the player's colours.

### World props (trees, rocks, houses)

`ASSETS.props` maps a worldgen prop type (`broad`, `rock`, ...) to a .glb, and `ASSETS.buildings.cottage`
replaces the box houses in towns and villages (not sky cities). A prop .glb is one mesh with one colour
texture; the game puts its base at the origin and scales it to the placeholder's height, and stretches the
cottage to each house's footprint (front door facing +Z). Only props within `propModel` metres of the camera
(per quality preset: 60 / 100 / 150) use the model; the rest stay cheap placeholders.
Make them with `C:\3d-pipeline\blender-scripts\concepts\make_concept.py` and shrink them with
`C:\3d-pipeline\generators\prop_to_game.sh` (the game's three.js r128 loader reads quantized meshes and JPEG
textures, not meshopt or WebP).

### Drawings from the kids

Pictures in the Dragon Game\Drawings folder become models when Make 3D Models.cmd (next to it) is run
(C:\3d-pipeline\generators\drawings_to_game.ps1). It writes models/drawings/*.glb and
models/drawings/list.json; loadAssets() reads the list. Drawings named 	ree..., 
ock... or house...
replace those props; the rest stand in a slowly turning ring around the nest with name tags.

## Performance notes

Only nearby terrain is full detail; far chunks use coarser meshes or are hidden.
Trees, humans, animals and fruit are instanced (one draw call per kind).
Phones and tablets start on the "low" preset; the game also lowers its resolution
by itself if the frame rate drops. Change it under Menu > Graphics.
