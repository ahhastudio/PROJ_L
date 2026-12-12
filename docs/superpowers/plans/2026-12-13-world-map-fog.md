# World Map with Fog of War Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a full-screen world map whose fog is cleared along each shot's flight path. The fog is saved, and the minimap uses it too.

**Architecture:**
- A pure polar-grid `Fog` in `src/sim/fog.ts` stores which cells are revealed: 360 bearing bins × 100 m rings. It encodes to a string kept in `Progress.fog`.
- `Game` reveals cells along every live projectile's path each frame.
- A shared canvas fog layer (`src/ui/fog-layer.ts`) is drawn by both the minimap and the new `WorldMap` overlay (`src/ui/world-map.ts`).

**Tech Stack:** TypeScript, Canvas 2D, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-13-world-map-fog-design.md`

## Global Constraints

- All on-screen text is in English. No guide or help text on the map.
- `src/sim` stays pure. It must not use DOM, `window`, `btoa`, `Date`, `Math.random`, or imports from `render`, `ui` or `save` (enforced by `tests/sim/purity.test.ts`).
- Bearing convention: 0 = north, clockwise; `wx = r·sin(b)`, `wy = r·cos(b)`; `bearing = atan2(wx, wy)`.
- Visible from the start:
  - the yard disc, r ≤ 200 m;
  - every sector whose `theme` is `kingdom` (south, 135°–225°), out to `balance.roadLength`.
- Key binding: **M opens and closes the map** (as in the spec). The sound toggle moves from M to V. Esc also closes the map.

## Review Focus

1. **Fast forward.** A projectile can move hundreds of metres in one frame, and the revealed band must still be continuous. Reveal the segment from the last position, not only the current point. Test: `revealSegment` over 3000 m leaves no unrevealed bin along the line.
2. **Bad save values.** A corrupt or wrong-length `fog` string must load as the default fog, never throw. Tests are in Task 1 and Task 2.
3. **Bearing wrap at north.** A disc centred at a bearing of 359.9° must reveal bins on both sides of 0°. Test in Task 1.
4. **Points at or past the map edge.** r ≥ roadLength clamps to the last ring and does not index out of range. Test in Task 1.
5. **Title screen and tree mode.** M must not open the map while the title or the skill tree is up. This is checked by hand in a screenshot run.

---

### Task 1: Fog grid (pure)

**Files:**
- Create: `src/sim/fog.ts`
- Test: `tests/sim/fog.test.ts`

**Interfaces:**
- Produces:
  - Constants: `FOG_RING = 100`, `FOG_BINS = 360`, `SHOT_REVEAL = 40`, `UNION_REVEAL = 120`.
  - `class Fog`:
    - `constructor(maxR: number)`
    - `readonly rings: number`
    - `version: number` (bumped on change)
    - `cell(ring: number, bin: number): boolean`
    - `seen(wx: number, wy: number): boolean`
    - `revealDisk(wx, wy, radius): boolean`
    - `revealSegment(x0, y0, x1, y1, radius): boolean` (samples every radius/2)
    - `revealSector(fromDeg, toDeg, minR, maxR): void`
    - `encode(): string`
    - `static decode(s: string, maxR: number): Fog | null`
  - `function loadFog(s: string, data: GameData): Fog`: decodes, or starts empty, then always ORs in the default visible areas.

- [ ] Write the tests:
  1. A new `loadFog('', data)` has seen(0, 150) true, seen(0, 1000) false, and seen(0, -5000) true (kingdom).
  2. `revealDisk` at (0, 3000) with r = 40 makes seen(0, 3000) true and seen(500, 3000) false.
  3. A disc at bearing 359.9°, r = 2000, radius 60 reveals bins 359 and 0.
  4. `revealSegment` from (0, 300) to (0, 3300) with radius 40 reveals every ring 3..32 at bin 0.
  5. `seen(0, 20000)` does not throw.
  6. `encode`/`decode` round-trips and keeps `cell` values.
  7. `decode('garbage', 10000)` returns null, and `loadFog('garbage', data)` equals the defaults.
- [ ] Run `npx vitest run tests/sim/fog.test.ts`. Expected: FAIL, because the module is missing.
- [ ] Implement. Store the bits in a `Uint8Array`. Use a hand-rolled base64 alphabet, since `btoa` is not allowed in sim. In the disc reveal, the nearest radius ρ in each candidate ring gives `cosΔ ≥ (ρ²+r²−R²)/(2ρr)`; mark the bins within Δ plus half a bin.
- [ ] Run the tests and `tests/sim/purity.test.ts`. Expected: PASS.
- [ ] Commit `feat: polar fog grid revealed along shot paths`.

### Task 2: Save the fog

**Files:**
- Modify: `src/sim/types.ts` (Progress gets `fog: string`), `src/sim/progress.ts` (`newProgress` sets `fog: ''`), `src/save/save.ts` (clean the field)
- Test: `tests/save/save.test.ts`

- [ ] Write the tests:
  - A saved `fog` string survives load.
  - A non-string, or a string over 20000 chars or with non-base64 chars, loads as `''`.
  - An old save with no field loads as `''`.
- [ ] Run. Expected: FAIL.
- [ ] Implement `cleanFog(v: unknown): string`.
- [ ] Run `npx vitest run tests/save`. Expected: PASS.
- [ ] Commit `feat: keep revealed map cells in the save`.

### Task 3: Fog layer, minimap fog and world map overlay

**Files:**
- Create: `src/ui/fog-layer.ts`, `src/ui/world-map.ts`, `src/ui/world-map.css`
- Modify: `src/ui/minimap.ts`, `src/ui/hud.ts` (map button and minimap click → `cfg.onMap`; `HudView.fog`), `src/ui/hud.css`, `src/game-view.ts`
- Test: `tests/ui/fog-layer.test.ts`

**Interfaces:**
- Consumes: `Fog`, and `mapPoint` from `minimap.ts`.
- Produces:
  - `fogRuns(fog: Fog, ring: number): [fromBin, toBin][]`: unrevealed runs in one ring. Pure and tested.
  - `drawFog(g: CanvasRenderingContext2D, fog: Fog, R: number, view: number, max: number): void`: hatched annular sectors over the unrevealed cells, using the minimap compression. A canvas cached per `fog.version` is optional.
  - `class WorldMap`:
    - `constructor(parent: HTMLElement, data: GameData)`
    - `open()`, `close()`, `toggle()`
    - `readonly isOpen: boolean`
    - `update(v: WorldMapView)`
  - `WorldMapView`:
    - `fog: Fog`
    - `landmarksDone: string[]`
    - `wondersDone: WonderId[]`
    - `castleFallen: boolean`
    - `demonLordDefeated: boolean`
    - `bestDistance: number`
    - `aim: number`
  - `HudConfig.onMap?: () => void`
  - `HudView.fog: Fog`

- [ ] Write the tests for `fogRuns`:
  - A fresh fog has one run [0, 359] in ring 30.
  - After revealing bin 0 at ring 30, the runs are [1, 359].
  - Ring 1 (the yard) has no runs.
- [ ] Run. Expected: FAIL.
- [ ] Implement `fog-layer.ts`.
- [ ] Minimap:
  - Draw `drawFog` after the land colors.
  - Draw a chest or miniboss badge only when `fog.seen` is true at its point.
  - Draw the demon castle only when its point is seen.
  - A click calls `onMap`.
- [ ] `WorldMap`, a north-up full-screen ink-style canvas, draws:
  - land colors, then the zone ring names at their mid radius;
  - gatekeeper rings and the barrier ring as dashed circles;
  - the fog on top;
  - icons for revealed chests and minibosses (taken ones crossed with an X), wonders, the human castle and the demon castle;
  - the best-distance dashed circle;
  - an aim arrow from the house;
  - compass letters N/E/S/W.
- [ ] Run the tests. Expected: PASS.
- [ ] Commit `feat: world map overlay and fogged minimap`.

### Task 4: Wire into the game

**Files:**
- Modify: `src/game.ts`

- [ ] Hold `fog = loadFog(progress.fog, data)`.
- [ ] Add `revealTrail(ps)`:
  - Keep a `WeakMap<Projectile, {x, y}>` of last positions.
  - Use `toWorld(p.d, p.x, p.ox, p.oy, p.bearing)`.
  - The radius is `UNION_REVEAL` when `p.union` is set, otherwise `SHOT_REVEAL`.
  - On any change, set `progress.fog = fog.encode()`.
  - Call it next to each `effects.sync(...projectiles)` (main run, stowed runs, raid) and for companion shots.
- [ ] Build the `WorldMap`:
  - M toggles it (skip on title, tree, repeat or modifiers).
  - Esc closes it.
  - Update it each frame while open.
  - The sound toggle moves to V.
  - Pass `onMap` to the Hud.
- [ ] Run the full suite and `npx tsc --noEmit`. Expected: all pass.
- [ ] Screenshot check with `tools/shot.ts` (game-yard, plus the map opened via debug) and read the PNG.
- [ ] Commit `feat: shots reveal the world map; M opens it, sound moves to V`.
