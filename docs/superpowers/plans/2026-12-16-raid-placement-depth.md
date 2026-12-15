# Raid Placement Depth Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the player place several copies of each defense item, add Sofa Barricade and Sprinkler, and give companion heroes a keyhole aim (near circle + facing arc).

**Architecture:** `RaidSim` keeps positions and facings per *instance key* (`sword`, `pillow:1`). Item timers become per instance. Sofas are grid cells with a new surface code so the existing flow field routes monsters around them while shots pass over. Sprinklers set a per-monster damage multiplier that every raid damage site reads. Renderers and the placement UI key everything by instance.

**Tech Stack:** TypeScript, three.js, vitest. Sim under `src/sim`, renderers `src/render`, UI `src/ui`, glue `src/game.ts`.

**Spec:** `docs/superpowers/specs/2026-12-16-raid-placement-depth-design.md`

## Global Constraints

- Game text is English; every new string gets a `src/data/zh-CN.json` entry.
- No guide text on the play screen.
- Names and looks are original (homage only).
- Balance numbers are starting values in `src/data/balance.json`; no tuning pass.
- Old saves and old call sites keep working: a bare item id (`pillow`) means `pillow:0`.
- Run `npm test` and `npx tsc --noEmit -p .` green before each commit.

## Review Focus

- A save written before this change (`{pillow:[x,d]}`) loads with the pillow where it was.
- A sofa dropped across the only bridge/chokepoint is refused; the horde can always reach the house.
- A sofa inside 26 m of the house is refused.
- Item level drops (e.g. debug reset) while a layout holds 3 copies: extra copies are ignored, not crashed on.
- Wet bonus applies to hero shots, priest burn, item blasts, fence spikes and relic hits, and is gone 3 s after leaving.

---

### Task 1: Instances, copies and saved layouts

**Files:** Modify `src/sim/types.ts`, `src/sim/raid.ts`, `src/sim/stats.ts`, `src/save/save.ts`, `src/data/balance.json`, plus the minimum in `src/ui/raid-place.ts`, `src/ui/tree.ts`, `src/render/raid-items.ts`, `src/game.ts` to keep `tsc` green. Test: `tests/sim/raid-instances.test.ts`, `tests/save/` (existing save test file).

**Interfaces — Produces:**
- `types.ts`: `ItemId = 'pillow'|'clock'|'fan'|'sofa'|'sprinkler'`; `ITEM_ORDER` in that order; `type Placeable = string` (instance key); `RaidLayout = Record<string, [number, number] | [number, number, number]>`; item event gains `n?: number` (copy index).
- `src/sim/instances.ts`: `MAX_COPIES = 3`; `copies(level: number): number` (0,1,1,2,2,3 for 0..5); `instanceKey(item: ItemId, n: number): string`; `itemOf(key: string): ItemId | null` (bare id and `id:n`); `copyOf(key: string): number`; `normalizeKey(key: string): string` (`pillow` → `pillow:0`); `ownedInstances(items: Record<ItemId, number>): string[]`.
- `RaidSim`: `positionOf(key)`, `canPlace(key,x,y,present?)`, `placeAt(key,x,y,present?)`, `layout()`, `applyLayout(layout, present?)` all accept instance keys and bare ids. Default `present` = four classes + copy 0 of pillow/clock/fan (old behaviour).
- `stats.items` has all five ids.

- [ ] Test: `copies` table; `itemOf('pillow:2') === 'pillow'`; `normalizeKey('fan') === 'fan:0'`.
- [ ] Test: with `items.pillow = 5`, three pillow cannons each fire on their own timer (≥ 3 `shot` events with 3 distinct origins within the first 2 s of a raid with monsters in range); with level 1 only one origin.
- [ ] Test: two alarm clocks at level 3 ring and rest independently (trigger one only → one `blast`, the other still armed).
- [ ] Test: `placeAt('pillow:1', …)` then `layout()` → `applyLayout` on a fresh sim restores it; a legacy layout `{ pillow: [x,d] }` restores copy 0; copies not in `present` are ignored for spacing.
- [ ] Test (save): `cleanLayouts` keeps `pillow:1`, maps `pillow` → `pillow:0`, keeps a finite third number as facing, drops `bogus:9`, `pillow:7` and non-finite values.
- [ ] Implement; default spot of copy n>0 = `freeNear` around copy 0.
- [ ] Commit.

### Task 2: Facing, keyhole aim, fan direction

**Files:** Modify `src/sim/raid.ts`, `src/data/balance.json` (`raid.aim: { near: 24, half: 0.9, power: 1.25 }`, `placeSeconds: 45`), balance type. Test: `tests/sim/raid-aim.test.ts`.

**Interfaces — Produces:** `RaidSim.facingOf(key): number` (bearing rad; default `atan2(x, y)` of its position, i.e. away from the house), `RaidSim.turn(key, bearing, present?): boolean`, `hasFacing(key): boolean` exported from `instances.ts` (classes, fan, sofa). `layout()` writes `[x, d, facing]` (facing in map space, mirrored with x) for facing instances; `applyLayout` reads it.

- [ ] Test: companion with a monster behind it at 40 m does not fire; same monster at 15 m (inside `near`) is shot at normal power; a monster in the arc at 40 m is shot with ×1.25 power (compare projectile `power`).
- [ ] Test: after `turn(cls, π + facing)` the far-behind monster is shot.
- [ ] Test: main hero's `fire()` is unaffected.
- [ ] Test: fan cone follows `turn('fan:0', …)`; a monster in two overlapping fan cones walks at `slow`, not `slow²` (compare displacement over N steps with one fan vs two).
- [ ] Test: facing survives `layout()` → `applyLayout()` including on a mirrored map.
- [ ] Implement. Commit.

### Task 3: Sofa Barricade

**Files:** Modify `src/sim/flood.ts`, `src/sim/raid.ts`, `src/data/balance.json` (`items.sofa: { cells: 3, cellsLevel: 0.5, minHouse: 26 }` → cells = 3,3,4,4,5 for Lv 1..5), `src/render/flood-view.ts` (treat surface 4 as ground when painting). Test: `tests/sim/raid-sofa.test.ts`.

**Interfaces — Produces:**
- `FloodGrid.FURNITURE = 4` surface; `FloodGrid.setFurniture(cells: readonly number[]): void` (clears previous furniture, marks cells `hp = 255, surface = 4`, rebuilds the flow field now); `FloodGrid.sealedBy(cells: readonly number[]): boolean` (true if any cell with `d ≥ 100` that is reachable now would become unreachable); `raycast` passes over surface 4; `carve` already skips 255.
- `RaidSim.sofaCells(key, x, y, facing): number[] | null` (null if any cell is off-grid); `canPlace`/`turn` enforce the sofa rules; `RaidSim.equip(present: readonly string[], items: Record<ItemId, number>): void` stores who is present and item levels and re-applies furniture; `placeAt`, `turn`, `applyLayout` re-apply furniture. `step()` calls `equip` once from `stats` if it was never called.
- Non-sofa instances cannot be placed on furniture cells (falls out of `hp` check).

- [ ] Test: a level-1 sofa blocks 3 cells perpendicular to its facing; level 5 blocks 5.
- [ ] Test: monsters never occupy sofa cells during a raid (sample positions each step for 20 s), and the flow distance of the cell just upstream of the sofa is larger than without it.
- [ ] Test: `shotLimit`/`covered` ignore the sofa (a companion shoots a monster straight across it).
- [ ] Test: placement refused when a cell is under 26 m from the house, on a wall, or when the run seals the map (build a tiny custom map with a 3-cell-wide corridor; a 3-cell sofa across it is refused, a 2-cell-offset one is accepted).
- [ ] Test: moving the sofa frees its old cells.
- [ ] Implement. Commit.

### Task 4: Sprinkler

**Files:** Modify `src/sim/types.ts` (`Monster.wet?: number`), `src/sim/raid.ts`, `src/sim/projectiles.ts`, `src/sim/relic-combat.ts`, `src/data/balance.json` (`items.sprinkler: { radius: 14, radiusLevel: 2, bonus: 0.25, bonusLevel: 0.05, linger: 3 }`). Test: `tests/sim/raid-sprinkler.test.ts`.

**Interfaces — Produces:** `Monster.wet` = damage multiplier while soaked (e.g. 1.25), `undefined` otherwise. Every `hp -=` site in a raid multiplies by `m.wet ?? 1`. Event `{ type:'item', item:'sprinkler', act:'ring' }` is not emitted (silent).

- [ ] Test: a monster inside the radius has `wet === 1.25` at level 1 and `1.45` at level 5; outside it is undefined; 3.1 s after being shoved out it is undefined again, at 2.9 s still set.
- [ ] Test: two overlapping sprinklers give the same multiplier as one.
- [ ] Test: the same hero shot removes 1.25× the hp from a wet monster as from a dry one (and likewise an alarm clock blast and fence spikes).
- [ ] Implement. Commit.

### Task 5: Skill tree data and text

**Files:** Modify `src/data/nodes.json`, `src/sim/stats.ts`, `src/ui/tree.ts`, `src/ui/skill-icons.ts`, `src/ui/raid-place.ts` (icons/labels), `src/data/zh-CN.json`. Tests: existing data/skill-icon/tree tests.

- [ ] Add nodes `item_sofa` (pos [7,4], requires `item_fan`, baseCost 14000) and `item_sprinkler` (pos [8,4], requires `item_sofa`, baseCost 20000), `afterRaid`, `maxLevel 5`, `costGrowth 2.75`, effects `item.sofa` / `item.sprinkler` add 1. Check the positions are free in the tree layout; shift if taken.
- [ ] Descriptions (all five items) end with "Lv. 3 and Lv. 5 add another one."
- [ ] Labels `Sofa Barricade level`, `Sprinkler level`; icons for both; zh-CN for every new/changed string.
- [ ] Run data, tree and icon tests. Commit.

### Task 6: Renderers, placement screen and glue

**Files:** Modify `src/render/raid-items.ts`, `src/render/place-ring.ts`, `src/render/actors.ts`, `src/ui/raid-place.ts`, `src/ui/raid-place.css`, `src/game.ts`, `tools/raid-flood.ts` if it breaks. Tests: `tests/ui/raid-place-view.test.ts` for any pure helper extracted (e.g. handle position math); headless screenshots for the rest.

- [ ] `RaidItemsView`: models per instance key; `place(key, at | null, facing, length?)`; sofa mesh stretched to its run; sprinkler mesh + faint wet disc of its radius; per-instance recoil/ringing using event `n`; all fans spin.
- [ ] `PlaceRing`: persistent keyhole wedges for placed heroes and cones for fans (`setArcs`), hover preview as wedge/bar, red when refused.
- [ ] `Party.setPosts` takes per-class facing so companions stand turned.
- [ ] `RaidPlace`: one pad per instance; a round aim handle per facing instance (`PlaceView.units[].handle?: {x,y}`), `PlaceHandlers.turn(key, x, y)` and `spin(key, steps)`; wheel = 15° per notch.
- [ ] `game.ts`: `ownedInstances`, `sim.equip`, `reachOf` by item, handle positions projected from world, save layout on move/turn.
- [ ] Headless screenshots: placement screen with max items (debug stats), a raid in progress showing sofas diverting the flow and a sprinkler disc. No shader/console errors.
- [ ] Full `npm test`, `tsc`, `vite build`. Commit.

### Task 7: Whole-branch review

- [ ] Fresh reviewer over the branch diff with the spec, this plan and the Review Focus list; fix Critical/Important findings test-first; ledger the rest.
