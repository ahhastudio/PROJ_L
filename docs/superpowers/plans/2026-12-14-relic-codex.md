# Relic Codex Phase 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 40 relics obtainable at fixed places, auto-applied, shown in a codex screen; phase-1 effects working.

**Architecture:** Relic data in `src/data/relics.json`; ownership derived from saved progress (`landmarksDone`, `wondersDone`, `castleFallen`); relic effects feed the same stat pipeline as nodes in `computeStats`; a few new stats hook into projectiles/kill/launch; a DOM overlay `Codex` like the world map.

**Tech Stack:** TypeScript, Three.js, vitest.

**Spec:** docs/superpowers/specs/2026-12-14-relic-codex-design.md

## Global Constraints
- All in-game text English. No guide text on non-menu screens.
- Relic ids exactly as astra `public/assets/relics/manifest.json`.
- Phase-2 relics: `"phase2": true`, no effects.
- Do not edit inside /mnt/d/PROJ_L/astra.

## Review Focus
- Old saves (no new fields) load and relics already earned (e.g. bones) show as owned.
- A hidden chest never appears on minimap, world map, or as a sky pillar, even after fog reveal.
- Crit / greed rolls are deterministic (same shot → same result) so sim tests stay stable.
- Node cost discount shows the same price in the tree UI as what `buyNode` charges.
- Missing SVG file → placeholder, no broken image.

---

### Task 1: Relic data + ownership + stat effects
**Files:** Create `src/data/relics.json`, `src/sim/relics.ts`, `tests/sim/relics.test.ts`. Modify `src/sim/types.ts` (RelicDef, GameData.relics, LandmarkDef.hidden?), `src/sim/data.ts`, `src/data/landmarks.json` (+16 chests, +10 hidden chests), `src/sim/stats.ts`.

**Interfaces (produces):**
- `RelicDef { id; name; rarity: 'common'|'rare'|'epic'|'legendary'; source: { kind: 'landmark'|'wonder'|'castle'; id: string }; desc: string; hint: string; lore?: string; phase2?: boolean; effects: NodeEffect[]; file: string }`
- `ownedRelics(p: Progress, data: GameData): RelicDef[]`, `relicOwned(def, p): boolean`
- New stat keys: `crit.chance`(0) `crit.damage`(1.5) `boost.full`(1) `boost.auto`(1) `boost.sun`(1) `gold.double`(0) `cost.mult`(1) `boss.mult`(1) `reach.power`(0) `yard.income`(0); PartyStats gets `crit {chance, damage}`, `boost {full, auto, sun}`, `greed`, `costMult`, `bossMult`, `reachPower`, `yardIncome`.
- bones `relicPower` line in stats.ts removed; primordial_greatsword carries `×1.25` power for every class.

- [ ] Tests: 40 relics, ids == manifest ids; each source exists in data; every chest landmark is the source of exactly one relic; 20 common sources are visible chests, 10 rare are `hidden` chests; empty progress owns 0; `wondersDone:['bones']` owns primordial_greatsword and sword.power ×1.25 vs none; `landmarksDone:['moss_stash']` changes the mapped common stat; phase2 relics have no effects.
- [ ] Run → FAIL, implement, run → PASS, full suite, commit.

### Task 2: Combat/economy hooks
**Files:** `src/sim/projectiles.ts`, `src/sim/types.ts` (Launch.boost?), `src/sim/progress.ts` (nodeCost mult), `src/ui/tree.ts`, `src/sim/relics.ts` (`launchBoost`, `roll`), `src/game.ts` (launch boost; yard income), `tests/sim/relics.test.ts`.
- `launchBoost(stats, chargeRatio, auto, shotNo): number` = (ratio>=1 ? boost.full : 1)·(auto ? boost.auto : 1)·(shotNo%5===4 ? boost.sun : 1); projectiles power ×`launch.boost ?? 1`.
- `roll(a: number, b: number): number` deterministic 0..1 hash. Hit mult ×`crit.damage` when `roll(projId, m.id) < crit.chance`; ×`bossMult` when `m.boss || m.blocksRoad`; ×`(1 + reachPower·m.d/1000)`. Same in `explodeAt`.
- killMonster gold ×2 when `roll(m.id, 7) < greed`.
- `nodeCost(def, level, mult = 1)`; callers pass `computeStats(p,data).costMult`.
- Yard income: in yard every 60 s add `yardIncome · progress.bestRunGold` (new optional save field `bestRunGold`, updated in applyRunResult).
- [ ] Tests for each (boost combos, crit determinism + higher damage, greed doubles some kills, cost mult, bestRunGold kept/saved). FAIL→PASS, suite, commit.

### Task 3: Hidden chests off the maps
**Files:** `src/game-view.ts`, `src/ui/world-map.ts`, `src/render/landmarks.ts`, test in `tests/sim/relics.test.ts` or `tests/ui`.
- Hidden landmarks excluded from minimap view list, world map badges, sky markers. The chest actor still renders.
- [ ] Test the game-view filter. Commit.

### Task 4: Codex screen + HUD button + found pop
**Files:** Create `src/ui/codex.ts`, `src/ui/codex.css`, `tests/ui/codex.test.ts`. Modify `src/ui/hud.ts` (codex button key C, dot), `src/ui/icons.ts`/ICON, `src/game.ts` (toggleCodex, KeyC, found pop, codexSeen), `src/save/save.ts` (`codexSeen` count), copy `public/assets/relics/*` from astra.
- `codexEntries(p, data): { def, owned }[]` (pure, tested): grouped by rarity order; not owned → shows hint only.
- Codex overlay: 40 slots, rarity frames, click slot → detail (name, desc, lore for legendary, "Coming soon" note for phase2? no: just desc). Esc / × closes. Opens only in yard like the map.
- Relic found: goldBurst text `Relic found: <name>` for sources tied to a relic.
- [ ] Tests for codexEntries; tsc; scenario `game-codex` screenshot. Commit.
