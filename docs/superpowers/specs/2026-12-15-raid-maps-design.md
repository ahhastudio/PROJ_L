# Raid maps: hand-made path mazes per region

## Why

The raid field looks empty and dull. Today it is one flat meadow with a single band of obstacles 47–115 m from the house. The rest is bare grass. All four regions share the same ground with only a tint change.

The goal is a field that looks full and gives the defense some shape. The reference mood is "Sir, We Have an Orc Problem": terrain fills most of the screen, and the horde pours along carved paths like a river. We borrow the mood only. No shapes, colors or layouts are copied (project rule: homage only).

## Decisions made with the user

- **A, path maze.** Terrain fills about 60–70 % of the field. Only paths stay open, 2–4 per map. Terrain shapes the fight: placing companions at chokepoints becomes the strategy.
- **Hand-made fixed maps per region.** Each raid picks one of the region's maps, with a random left/right mirror.
- **Region concepts (approved):**

| Region (sector) | Ground | Walls (block walking) | Decor | Path idea |
|---|---|---|---|---|
| North pinewood (`default`) | deep moss green, needle-strewn dirt paths | dense pine masses, mossy boulders, fallen logs | mushrooms, stumps, ferns | Y-shaped paths that split and rejoin through the woods |
| East maplewood (`autumn`) | orange/brown leaf-covered ground | maple masses, a stream crossable only at bridges, hedge rows | leaf piles, pumpkins, scarecrows | winding along a stream, narrowing at bridges |
| South kingdom (`kingdom`) | cobbled roads and wheat fields | wall pieces, houses and barns, stone walls, wells | carts, hay bales, flags | village alleys that turn corners, a few gates |
| West snowfield (`snow`) | snow and a frozen lake | glacier masses, ice cliffs, snowy rocks | icicles, snowmen, sled tracks | narrow canyons between ice walls opening onto an ice plaza |

- **More raid tiers open more paths.** A tier with 1 stream uses fewer entrances than one with 3.
- **Companion and item spots are set per map**, beside chokepoints, instead of the fixed 9 spots shared by all maps.
- **Shots:** see Open question.

## Goals

- Every raid field looks full from the raid camera. The region is clear at a glance from ground color and wall type.
- Enemies flow along paths and never get stuck in dead ends or corners.
- Each map has readable chokepoints where placement matters.
- **The horde moves like a liquid (user request).** The reference look: thousands of enemies pour down the paths like a river. They flood every open lane, fill clearings and pool up at chokepoints. The moment a wall is carved open they spill into the gap. Concretely:
  - the flow field guides the main current, and crowd pressure spreads monsters sideways into any free space, so a path fills edge to edge;
  - monsters pack tight (no gaps), and the front edge of the flood is ragged;
  - flow speed drops in a jam and surges where the path widens.
- **Knight raids get their own maps (user request).** The south kingdom maps are built for the knight raids: a castle-town look with walls, gates and houses, and room for up to 5 marching columns (`allKnights`). There are 2 maps: one with 3 entrances and one with 5.

## Non-goals

- No map editor tool. Maps are written as data by hand.
- No new 3D models from outside sources. Walls are built from the existing prop models (pine, pine2, autumnTree, rock, rock2, iceShard, snowPine, cottage, cottage2, bush, reeds, mushroom, deadTree, snowdrift, pool) plus primitive geometry where needed (wall pieces, bridges, hedges, fences).
- No balance overhaul. Retune only as far as needed to keep the raid tests and the intended win/lose outcomes.
- The world map and minimap stay unchanged.

## Anti-goals

- A maze that hides the horde. The flow of thousands of enemies must stay visible from the camera.
- Frame drops. The raid already runs ~10,000 monsters; terrain must not cost noticeable frame time.
- Enemies visibly stuck, jittering against walls, or walking through walls.

## Approach

**Map data: shape-based, not tile art.** Each map is a small JSON entry in `src/data/raid-maps.json`. Coordinates are raid-local meters: `x` to the right, `d` from the house toward the enemy.
- `paths`: polylines with a width.
- `clearings`: circles.
- `water`: polylines with a width. Not walkable; a path crossing water becomes a bridge automatically.
- `entrances`: path ends at the far edge, tagged with the minimum stream count that opens them.
- `slots`: 9 spots, in the same order as today (back row 0..4, front row 5..8).
- `landmarks`: a few named set pieces at points (a well, a gate, a big rock).

At raid start the map is rasterized onto a walk grid (about 2 m cells) covering x ±120 m and d 0..240 m. Everything not path, clearing or bridge is wall. A circle around the house (d < ~30 m) is always open, so the fence fight is unchanged. Closed entrances are sealed with wall.

Considered and dropped:
- ASCII tile maps: too laborious to author and edit at 120×120.
- Procedural generation: the user chose fixed maps.

**Movement: flow field.** On each new raid, compute a distance-to-house field over the walk grid (8-neighbor Dijkstra). Ground monsters steer down its gradient instead of straight at the house. The existing crowd rules stay as they are: jam, spread, sway, and push-out by explosions. Wall collision becomes grid push-out, which replaces the circle/capsule barrier slide for raids. Flying bosses ignore terrain as today.

**Spawning.** Monsters queue up beyond the open entrances, along each entrance path extended past the map edge. They no longer start on the wide ±0.68 rad front. Start distances keep the current 120–220 m range.

**Rendering.**
- One baked ground texture per map: path color, wall-ground color, edge shading.
- One merged mesh of wall props scattered densely over wall cells, mixed per region with seeded variety.
- Decor props along path edges.
- Set-piece landmarks.
- Everything rotates to the raid bearing, as today.

## Shots carve terrain (user decision)

Shots still stop at walls, but each hit chips the wall away bit by bit, the way the reference game's guns clear forest. Wall cells have hit points. A shot that reaches a wall damages the cells around its impact point and is spent. Cells that run out are cleared: the prop on them disappears with a small break effect, the ground under them shows, and later shots fly through.

Consequences the build must handle:
- The walk grid changes during the raid, so the flow field is recomputed when cells clear (batched, not every frame).
- Shot blocking reads the live grid.
- Prop rendering supports hiding single props.

## Calls made by Claude (user to check)

1. **Tempo stays as today.** A raid should take about as long as now and arrive as a heavy wave, not a slow trickle. To get there:
   - paths are wide, 12–24 m, not 8 m;
   - more tiers open more entrances;
   - the crowd limit on paths is loosened, so monsters may pack tighter than 4 per 2.5 m cell.

   The fence and leak tuning (`leakShare`, `fenceSeconds`) stays. Retune it only if the raid tests show a shift.
2. **Map extent.** The hand-designed part is d 0–130 m, which is what the camera sees. Past 130 m each entrance is a plain corridor out to 240 m. Monsters spawn queued along those corridors, keeping today's 120–220 m start distances. The ground texture covers the whole 240 m.
3. **Slots stay near the house: d ≤ 60 m.** That keeps companion ranges and item effects valid without retuning. Chokepoints are designed inside that band.
4. **Saved layouts are kept per map.** A mirrored map mirrors its slots, so slot 3 is always the same chokepoint on that map. The save stores layouts keyed by map id. Old saves fall back to an empty layout.
5. **Who uses which map:**
   - Normal raids come only from west, north and east, so they use those regions' maps.
   - South kingdom maps are for knight raids. They support up to 5 entrances, for `allKnights`.
   - Dragon and bones raids use the map of the region they come from.
6. **Only raiders use the walk grid.** Wandering world monsters ignore it. Space off the grid counts as open, and knockback is clamped so raiders can't be pushed into walls.
7. **Carving details:**
   - All ground shots carve: hero and companions alike.
   - Carved openings are real, so enemies can walk through them too. That trade-off is intended.
   - Carving resets every raid.
   - Wall toughness differs by region: pine < maple < house/wall < ice.

## Left to the builder

- Grid resolution, as long as paths stay at least ~8 m wide and the flow field fits the frame budget.
- Exact prop mixes, colors and densities per region, within the table above.
- Map count: 2 maps per region to start (8 maps, 16 with mirroring). More can be added later as data only.
- The test approach, which must cover:
  - every map: each entrance reaches the house, slots are not on walls, and paths have a minimum width;
  - flow-field direction;
  - a no-defense raid sim where nearly all enemies reach the house within a time bound (nobody stuck);
  - shot raycast against the grid.
