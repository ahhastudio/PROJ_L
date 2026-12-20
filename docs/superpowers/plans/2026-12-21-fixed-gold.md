# Fixed Gold, Charge-Linear Power, Hero Identity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Flat integer gold per monster, charge-linear power with a weak zero-upgrade sword, strong archer/mage openings, a sword-weak/archer-strong keep split, a calmer yard at start, and archer-only world-map lock-on (chests included).

**Architecture:** Data-driven where possible (monsters.json, landmarks.json, nodes.json, classes.json, balance.json); sim formulas in spawn.ts/field.ts/aim.ts/projectiles.ts lose their distance terms; game.ts gates lock-on by active hero.

**Tech Stack:** TypeScript, Vite, Vitest, three.js. Repo worktree /mnt/d/PROJ_L/astra, branch `fixed-gold`.

**Spec:** docs/superpowers/specs/2026-12-21-fixed-gold-design.md

## Global Constraints
- All in-game text English.
- No save migration.
- Node prices unchanged.
- Gold per monster type (integer): goblin 1, wolf 1, spider 2, orc 4, skeleton 9, golem 31, demon 62.
- Power = full × max(0.2, chargeRatio); `balance.minChargeMult` = 0.2.
- Keep: Relaxed Cut sword.keep +0.02/lv; Blessed Edge sword.keep +0.015/lv; Pointy Tip archer.pierceKeep +0.05/lv; keep and pierceKeep clamped to ≤ 0.95 where used.
- Screenshots only headless into /mnt/d/PROJ_L/shots/ (never open windows or a dev server left running).
- Balance-test thresholds may be updated to the new economy; every changed threshold is listed in the task report with old → new.

## Review Focus
1. A kill anywhere (field, yard visitor, landmark, wonder, raid, union, relic) pays the fixed integer × multipliers, never a distance term.
2. A tap shot (ratio 0) at zero upgrades kills exactly 1 near goblin; a full charge kills about 5 (4–6).
3. Keep/pierceKeep can never reach 1 (no endless shots) even with relics stacking.
4. A non-archer clicking a monster on the world map does not lock on; switching hero away from archer drops an existing lock.
5. At game start there are still monsters visible in the distance.

---

### Task 1: Fixed integer gold

**Files:** src/data/monsters.json, src/data/landmarks.json, src/sim/spawn.ts, src/sim/field.ts, src/sim/yard-visitors.ts, src/sim/raid.ts, src/sim/regions.ts (only if kill gold uses it), src/sim/types.ts, tests (new tests/sim/fixed-gold.test.ts; update failing ones).

**Interfaces:** Produces `monsterGold(type: string, data: GameData): number` (no distance) — every caller updated. `MonsterDef.gold: number` replaces `goldMult`. `LandmarkDef.gold: number` replaces `goldMult`.

- [ ] Write failing tests: `monsterGold` returns 1,1,2,4,9,31,62 for goblin..demon; a field goblin at 30 m and at 1400 m in north/east/west has `gold === 1`; a landmark monster's gold equals its `gold` field; a raid unit's gold equals `monsterGold(type) * share`.
- [ ] Set `gold` integers in monsters.json for the 7 field types above. For every other type and every landmark, compute today's gold at its placement (landmarks: `baseGold × goldMult × e^(hpGrowthPerMeter × goldExponent × r)`; types placed by code — demonLord, humanCastle, wonders, gatekeeper, barrier, knight, miniboss/portal/chest — at the distance the code places them; take the largest sector value if sector-scaled), round to integer (min 1 unless today 0), and record the table in the report.
- [ ] Remove the distance, sector-ramp, `fieldGold`/`field.gold` and region green-zone factors from kill gold (field cellMonsters, landmarkMonster, wonder/lord/castle makers, yard visitors, raid units and boss). Keep `stats.goldMult`, union and relic multipliers. Leave region clear bonus as is.
- [ ] Run tests, fix or retune broken ones (list threshold changes), `npx tsc --noEmit`, commit.

### Task 2: Charge-linear power, zero-upgrade sword, keep split

**Files:** src/sim/aim.ts, src/data/balance.json, src/data/classes.json, src/data/nodes.json, src/sim/projectiles.ts, tests (tests/sim/aim.test.ts and a new tests/sim/zero-upgrade.test.ts).

**Interfaces:** `chargeMult(ratio, b) = Math.max(b.minChargeMult, ratio)`; `minChargeMult` 0.2.

- [ ] Failing tests: `chargeMult(0)=0.2`, `chargeMult(0.4)=0.4`, `chargeMult(1)=1`; with `newProgress()` stats, a sword shot at ratio 0 through a dense line of near goblins (≥ 30 m, inside the field zone) kills exactly 1 and at ratio 1 kills 4–6; max-level keep stats give sword.keep 0.35 and archer.pierceKeep 0.90; a stats object with keep 1.5 still ends a shot (clamp 0.95).
- [ ] Implement chargeMult; set sword base power in classes.json so the kill test holds (report the value); update node values (Relaxed Cut 0.02, Blessed Edge 0.015, Pointy Tip 0.05) and their desc text numbers; clamp `classFactor` keep at 0.95 in projectiles.ts.
- [ ] Run tests, retune broken thresholds (list them), tsc, commit.

### Task 3: Archer and mage opening power

**Files:** src/data/classes.json, tools/balance-bot.ts (read/use only unless a measuring flag is needed), tests.

- [ ] Using the balance bot (`npm run bot`) or a small script, measure the sword's power at the moment the bot first buys `archer_unlock` and `mage_unlock`. Set archer base power = 0.7 × that sword power and mage = 1.8 × (round to integers). Report the measurements.
- [ ] Add a test: archer and mage base power ≥ sword power after the sword nodes the bot owns at that point (or simply pin the chosen values with a comment pointing to the report).
- [ ] Run tests, tsc, commit.

### Task 4: Calmer yard at game start

**Files:** to be found (likely src/data/zones.json yard density, src/sim/yard-visitors.ts, src/sim/population.ts constants STOP_IN/STOP_OUT, balance.safeRadius).

- [ ] Take a headless screenshot of a fresh game start into /mnt/d/PROJ_L/shots/ (tools/shot-game.ts or tools/shot.ts) and identify what crowds the house (field packs inside ~150 m, yard visitors, or portal troops stopping at 70–400 m).
- [ ] Reduce only the near-house crowd (inside roughly the first 100–150 m) so the start shows open ground in front of the house and monsters further out. Do not reduce far density.
- [ ] Test: count of monsters within the near radius at start drops (pin numbers), and monsters exist beyond it. Second screenshot to confirm. Run tests, tsc, commit.

### Task 5: Archer-only world-map lock-on, chests targetable

**Files:** src/game.ts (worldMap.density.onTarget, trackMonster), src/ui/density-map.ts (pins), src/ui/world-map.ts if chests are drawn there, tests in tests/ui.

- [ ] Lock-on (`this.tracked`) only when the active hero is the archer. Otherwise a monster click behaves like a point aim (turn toward it once, no toast). Switching active hero away from archer clears `tracked`.
- [ ] Chests (found, visible landmark chests) on the world map are clickable lock-on targets for the archer; lock-on on a chest keeps aiming at it until it is opened/destroyed.
- [ ] Extract the decision into a pure function (e.g. `mapClickAction(hero, target)`) and unit-test it; run tests, tsc, commit.
