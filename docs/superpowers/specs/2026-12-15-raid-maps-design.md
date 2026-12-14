# Raid maps: flood raids through hand-made mazes

## Why

The raid field looked empty and dull: one flat meadow with a single band of obstacles. The reference mood is "Sir, We Have an Orc Problem": terrain fills the screen and a huge horde pours along the open ground like a liquid. Only the mood is borrowed. No shapes, colors or layouts are copied (project rule: homage only).

Codex has built a debug-only prototype (`?debug=flood`, commits cf54f75 and f9f0966):
- **Sim:** `FloodGrid` + `FloodHorde` in `src/sim/flood.ts`. A FLIP crowd fluid runs on a 2 m grid (120×120 cells) with a flow field, carvable wall cells, river/bridge/ice surfaces and a raycast.
- **Render:** `FloodView` + `floodLandscape` in `src/render/flood-view.ts`.

Review of the prototype (2026-12-15):
- The liquid flow looks right.
- Regions read clearly.
- The sim costs about 14 ms per 20 Hz step at 100k monsters.
- Problems:
  - all 8 layouts share one funnel shape;
  - the play area is cut as a straight trapezoid;
  - wall edges show 2 m stair-steps;
  - monsters merge into a single purple paint;
  - placement still uses the 9 fixed spots;
  - there are no automated tests;
  - normal raids do not use it.

## Decisions made with the user

1. **Flood raids become the real raids.** Every raid (normal tiers, knights, allKnights, dragon, bones) uses the flood sim and renderer. The old circle-obstacle terrain and `Horde` are retired.
2. **Huge counts stay.** The user found 20k too thin to read as a flood. Normal tiers run in the tens of thousands up to 100k. The debug 200k/300k presets stay for testing.
3. **Maps follow the original plan: hand-made path mazes per region.** Each region gets its own map shapes:
   - narrow paths, forks, chokepoints and dead-end pockets;
   - not the one shared funnel.

   | Region (sector) | Ground | Walls | Decor | Path idea |
   |---|---|---|---|---|
   | North pinewood (`default`) | deep moss green, needle-strewn dirt | dense pine masses, mossy boulders, fallen logs | mushrooms, stumps, ferns | Y-shaped paths that split and rejoin |
   | East maplewood (`autumn`) | orange/brown leaf ground | maple masses, a stream crossable only at bridges, hedge rows | leaf piles, pumpkins, scarecrows | winding along the stream, narrowing at bridges |
   | South kingdom (`kingdom`), knight raids | cobbled roads, wheat fields | wall pieces, houses, barns, stone walls | carts, hay bales, flags | village alleys, gates; room for 5 columns (`allKnights`) |
   | West snowfield (`snow`) | snow and a frozen lake | glacier masses, ice cliffs, snowy rocks | icicles, snowmen, sled tracks | narrow ice canyons opening onto a lake plaza |

4. **The map edge is fixed while designing.** No straight trapezoid cut. The playfield boundary is ragged terrain (dense forest, cliffs, ice) that fades into the world beyond. Wall edges are smoothed, so no 2 m stair-steps show.
5. **Shots carve walls.** This is already in the prototype; it stays. Carved gaps are real, and the flood pours into them.
6. **Monsters are drawn in their own colors.**
   - Each sprite uses its type's palette, taken from the real 3D models: goblin green, wolf grey-brown, orc dark green/brown, skeleton bone white, knight silver/blue, and so on.
   - Each sprite has a transparent rim of 1–2 px, so packed monsters still read as separate bodies.
7. **Free placement.** This replaces the 9 fixed spots. As in the reference's build phase:
   - companions and items are placed anywhere on open (non-wall) ground within ~70 m of the house;
   - while placing, the range circle shows;
   - layouts are remembered per map, in map-local coordinates, and mirrored with the map.

## Goals

- Every raid field looks full. The region is clear at a glance.
- The horde moves like a liquid along paths, floods gaps, and pools at chokepoints.
- Individual monsters stay readable inside the flood.
- Placement is a real decision: the player finds the chokepoints.
- No monster ever stands inside a wall or gets stuck.

## Non-goals

- A map editor tool.
- New outside 3D assets.
- A balance overhaul beyond keeping the raid outcome tests (no defense fails, a proper party wins) true.

## Anti-goals

- Frame drops. Keep the sim near today's ~14 ms per 20 Hz step at 100k, and keep rendering at 60 fps on a desktop GPU.
- A maze that hides the horde from the camera.
- Guide text on the raid screen. The range circle is drawn in the world, not as text.

## Calls made by Claude (user to check)

- **Count per tier:** 40k / 60k / 80k / 100k for the four tiers. Endless raids are capped at 100k. Knights 30k, allKnights 60k, dragon 15k, bones 30k (10× today). Total HP per raid is unchanged (`budget/count` share), so balance holds.
- **Camera:** the fight view comes in closer than today's ~160 m height and follows the front of the flood. Tuned by screenshots.
- **Maps:** 2 per region (8 total), plus a random mirror. Normal raids come from north, east and west; kingdom maps are for knight raids. One kingdom map has 5 entrances.
- **Placement zone:** within 70 m of the house, on any non-wall cell, at least 3 m from another placed unit. A unit stays where it is if the cell under it gets carved, since carving only clears walls.
- **Old saves:** the old slot-number layout is dropped, and the default spots are used.

## Left to the builder

- How map shapes are authored (polylines rasterized into `FloodGrid`, or another compact form). They must be hand-designed, not ellipse islands.
- How edge smoothing is done in the renderer.
- Sprite art details within decision 6.
- The test layout. It must cover:
  - every map: entrances reach the house, and the placement zone has open ground;
  - no monster inside walls during a no-defense run;
  - the no-defense raid fails and a full party wins;
  - free-placement rules;
  - per-map layout round trip with mirroring.
