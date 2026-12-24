# World Tree Bees Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The archer shoots giant bees out of the sky above the World Tree by direct aim; the dragon takes direct aim too; the archer becomes a pointy-eared elf.

**Architecture:** Bee motion, aim and progress are a pure module (`src/sim/bees.ts`). A shot released with the crosshair on a bee carries `Launch.sky.bee`; `RunSim` flies it to that point, pays the gold and reports `RunResult.bee`. Drawing lives in `src/render/bees-view.ts`; `game.ts` only wires them. The dragon's old bearing lock is replaced by the same crosshair test.

**Tech Stack:** TypeScript, three.js, vitest, Playwright screenshots, Blender/Python for the archer model.

**Spec:** `docs/superpowers/specs/2026-12-24-world-tree-bees-design.md`

## Global Constraints

- Only a manual, fully charged, solo archer shot counts. No union, auto-fire, partial charge, cat or other hero.
- On-screen text is English through `tr()`; every new string goes into all of `zh-CN, de, es, pt-BR, tr, ja` (same key set).
- No new controls, screens, timers, penalties or comics.
- `src/sim` stays pure (no three.js, no DOM, no `Math.random`; pass an rng).
- Tree at (2711, 1503). Bees 1050-1250 m high, body 200 m, queen 300 m; hit radius 3 degrees; dart 1 s; rest 1.6 s, queen 1 s; 3 workers then the queen; gold 1224 each, queen 3x.
- Reach needs `bestDistance >= 3100` (the tree's distance).
- Screenshots go to files only; never open a window. Do not push or touch `main` or the `dwarf-hall` worktree.

## Review Focus

- Leaving a run early (raid starts, ending, reload) right after a bee is hit: the bee stays down and gold is paid once.
- An old save with `landmarkEvents.tree`: keeps the bow, shows no bees, does not lose `wondersDone`.
- A corrupt `bees` value in a save (negative, 99, string): the save still loads, bees restart.
- Dragon wakes while other shots are already flying: those shots do not hit it unless they were aimed.
- Crosshair on a bee and a gift box at once: the gift opens, as today.

---

### Task 1: Bee rules

**Files:** Create `src/sim/bees.ts`, `tests/sim/bees.test.ts`. Modify `src/sim/buff-box.ts` (`underAim`), `src/sim/types.ts`, `src/sim/run.ts`, `src/sim/field.ts`, `src/sim/progress.ts`, `src/sim/landmark-events.ts`, `src/save/save.ts`, `src/data/wonders.json`, `tests/sim/wonders.test.ts`, `tests/save/save.test.ts`.

**Interfaces (produces):**
- `underAim(eye, dir, at, radius = AIM_RADIUS, least = AIM_MIN): boolean`
- `Launch.sky.bee?: number`, `Launch.atDragon?: true`; `RunResult.bee?: number`; `Progress.bees?: number` (bit mask of downed workers, 1..7)
- `bees.ts`: `QUEEN = 3`; `BEE_AIM = 3 * Math.PI / 180`; `beesLeft(p): number[]` (ids 0-2, then `[3]`, then `[]`); `downBee(p, id): boolean` (true when the queen falls); `catchesBee(launch, main, union: boolean): boolean`; `beeReach(p, data): boolean`; `beeGold(id, stats, data): number`; `towardBee(launch, bee: BeeSpot, height0): Launch`; `readBees(v): number | undefined`; `interface BeeSpot { id; wx; wy; h; resting: boolean; brace: number /* 0..1 shiver before resting */ }`; `class Swarm { constructor(data, rng); step(dt, left: readonly number[]); spots: BeeSpot[]; held: number | null }`

Steps: write the tests, see them fail, implement, see them pass, run the whole suite, commit.

- [ ] Tests: bees stay between 1050 and 1250 m and within 520 m sideways of the tree for 120 s; a resting bee does not move; rest lasts 1.6 s and the queen's 1 s; the held bee stays put; `beesLeft` goes 3 workers -> queen -> none; `catchesBee` is true only for a full manual solo archer shot (table over auto, .99 charge, union, mage, cat, dash); a `towardBee` launch run through `RunSim` finishes at the bee, reports `bee`, pays 1224 x goldMult, has no `bearing`; `applyRunResult` marks the bee once (a repeated id changes nothing), and the queen puts `tree` in `wondersDone`, gives the bow and `ACH_WORLD_TREE`; the tree is never in `corridorMonsters`; `readBees` drops -1, 8, 99, '3', 1.5; an old save with `landmarkEvents.tree` loads with `tree` in `wondersDone`.

### Task 2: Only the sword wakes the cat

**Files:** `src/sim/giant-cat.ts`, `src/sim/run.ts`, `tests/sim/wonders.test.ts`, later wired in `game.ts`.

**Produces:** `wakesCat(launch: Launch, main: ClassId, union: boolean): boolean`; `RunResult.wonders.bones` is set only when it is true.

- [ ] Tests: sword full charge wakes; archer, mage, union with sword, partial charge do not; the shot still stops at the bones.

### Task 3: Dragon by direct aim

**Files:** `src/game.ts` (remove `dragonLock`, `SKY_LOCK`, `view.low` use), `src/render/dragon-view.ts` (remove `low`/`lowness`), `tests/render/dragon-view.test.ts`, `docs/superpowers/specs/2026-12-23-dragon-flight-design.md`, `docs/landmark-events.md`.

- [ ] `aimsAtDragon()` uses `underAim` with the camera, the dragon's `at` and radius `span * .6`.
- [ ] `towardDragon` returns the launch unchanged unless aimed; when aimed sets `atDragon`, bearing to the dragon and (soar) `sky.prey`, whatever the pitch.
- [ ] `worldRun` leaves an awake dragon out unless `launch.atDragon`; companions set it. Shots already flying when it wakes get `carryDragon(null)` unless aimed.
- [ ] Crosshair changes (`hud.onBox`) and the lock label shows only while aimed.
- [ ] Scenario `game-dragon-aim`: with real Space presses, on target hurts it, off target (same bearing, low) does not.

### Task 4: Bee model, view and sounds (independent)

**Files:** Create `src/render/bees-view.ts`, `src/render/bee-model.ts`, `tests/render/bees-view.test.ts`, `tools/bee_cues.py`. Modify `tools/bake-sfx.py`, `src/audio/*` generated files and cue list, `src/main.ts` (scene `bees`).

**Produces:** `class BeesView { constructor(stage: Stage); update(dt: number, spots: readonly BeeSpot[], shown: boolean): void; knock(id: number, bearing: number): void; tease(id: number): void; get falling(): { at: THREE.Vector3; span: number; t: number } | null; }`, `KNOCK_SECONDS`, cues `beeBuzz`, `beeHit`, `beeTease`.

### Task 5: Wire the bees into the game

**Files:** `src/game.ts`, `src/render/wonders.ts` (elves cheer, tree hidden while the camera is inside), language files, `tools/shot-game.ts`.

- [ ] Yard: step the swarm, crosshair, buzz when looking that way; a released eligible shot on a bee becomes `towardBee`; too far, dodge and miss reactions.
- [ ] Run: hold the bee, knock it when the shot arrives, bee camera, queen finale with the bow.
- [ ] Scenario `game-bees` with real Space presses: hit, miss, mage, too far, queen; asserts progress and gold.

### Task 6: Elf archer (independent)

**Files:** `tools/hero_detail.py`, `public/assets/archer.glb`, `src/ui/portraits/archer.png`, `src/ui/title/art.webp`.

### Task 7: Whole check

- [ ] `npx tsc --noEmit`, `npm test`, `npm run build`, all scenarios, look at every screenshot, update docs, one fresh reviewer over the branch diff.
