# Mage and Priest Raid Nodes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add 4 nodes each to the mage (Flamethrower raid role) and the priest (Grenade-launcher support role), and replace the sword's raid Bleeding Edge with Power Swing (Cannon role).

**Architecture:** Same pattern as the hero-support plan.
- Node data and optional PartyStats raid fields come first.
- Then one `RaidSim` task per hero, run in series because they share `src/sim/raid.ts`.
- Translations come last, in parallel with the raid tasks.
- Raid-only effects key off `RaidSim.companionProj`. Judgment is a per-raider damage-taken multiplier that only `RaidSim` sets.

**Tech Stack:** TypeScript, Vite, Vitest, three.js.

**Spec:** `docs/superpowers/specs/2026-12-20-mage-priest-raid-nodes-design.md`. It builds on `docs/superpowers/specs/2026-12-20-hero-support-nodes-design.md`.

## Global Constraints

- **Branch and process:**
  - Work on branch `hero-support` in `/mnt/d/PROJ_L/astra`.
  - Commit only explicit paths. Never use stash, checkout, restore, reset or clean.
- **Text:** all in-game text is English. Every new or changed English string gets entries in `src/data/{de,es,ja,pt-BR,tr,zh-CN}.json` (Task 5). Remove the Bleeding Edge strings.
- **Cost tiers:**

  | Kind | maxLevel | baseCost × costGrowth | Flag |
  |---|---|---|---|
  | Raid | 5 | 800 × 2.3 | `afterRaid: true` |
  | Hero buff | 10 | 2000 × 2.4 | |
  | Party buff | 10 | 5000 × 2.5 | |

- **New PartyStats fields** are optional and read with `?? default`:
  - `sword.raidSwing` 0
  - `mage.raidScorch` 0
  - `mage.raidWildfire` 0
  - `priest.raidSlowRadius` 1
  - `priest.raidSlowFactor` 1
  - `priest.raidJudgment` 0
- **Remove `sword.raidBleed`** everywhere.
- **Raid effects** (swing, scorch, wildfire, lullaby) apply only to companions placed in the raid. Never to the player's own raid shot or to union shots.
  - Judgment amplifies all damage to raiders in the priest's zone, whatever the source.
  - Priest nodes work only when the priest is placed as a companion.
- **No save migration. No main-game effect from raid nodes.** Hero and party buffs do affect the main game.
- **Known load-flaky tests** that pass alone: `tests/sim/field.test.ts` corridorMonsters, a fence test, `tests/render/assets-loading.test.ts`.

## Review Focus

1. **Wildfire chains in a dense horde must not recurse or freeze a frame.** Jumps are queued for the next tick, and each death jumps once. Task 3 tests a 200-raider clump.
2. **A raider killed by burn counts once,** with normal gold, even if a hit also lands in the same step. Task 3 tests this.
3. **Judgment must not leak into the field game.** The multiplier lives on the raider and is set only by `RaidSim`. Field monsters never have it, so their damage is unchanged. Task 4 tests a field projectile hit with and without the field present.
4. **Patches must be bounded.** At most 64 at once, the oldest dropped first, so a long raid can't grow memory or per-tick cost. Task 3 tests this.
5. **Power Swing must count only sword companion shots,** reset per raid, and leave the 1st to 4th swings unchanged. Task 2 tests this.

---

### Task 1: Node data and stats (sword swap, mage, priest)

**Files:**
- Modify: `src/data/nodes.json`, `src/sim/stats.ts`, `src/sim/types.ts`, `src/ui/tree.ts` (STAT_TEXT), `src/ui/hero-sheet.ts`, `src/ui/skill-icons.ts`
- Test: `tests/sim/data.test.ts`, `tests/sim/hero-support-stats.test.ts`, `tests/ui/hero-sheet.test.ts`, `tests/ui/tree.test.ts`

**Interfaces:**
- Produces:
  - `PartyStats.sword.raidSwing?` (power bonus per heavy swing, 0.4/level)
  - `PartyStats.mage.raidScorch?` (patch seconds, 1/level)
  - `PartyStats.mage.raidWildfire?` (jump metres, 1.5/level)
  - `PartyStats.priest.raidSlowRadius?` (mul 1.1/level, default 1)
  - `PartyStats.priest.raidSlowFactor?` (mul 0.93/level, default 1)
  - `PartyStats.priest.raidJudgment?` (add 0.06/level)
  - STAT_KEYS gain those six keys. `'sword.raidBleed'` is removed.

**Nodes** (names and descs exact):

| id | name | kind | requires | effects | desc |
|---|---|---|---|---|---|
| sword_swing (replaces sword_bleed: same pos and requires) | Power Swing | Raid | `["sword_edge"]` | `sword.raidSwing` add 0.4 | `Raid only. Every 5th swing is a big one: 40% more power and a 1.5× wider blade.` |
| sword_shove (existing) | — | — | change requires to `["sword_swing"]` | — | — |
| mage_scorch | Scorched Ground | Raid | `["mage_power"]` | `mage.raidScorch` add 1 | `Raid only. Blasts leave burning ground for 1 s. Raiders on it burn for a quarter of the blast's power per second.` |
| mage_wildfire | Wildfire | Raid | `["mage_scorch"]` | `mage.raidWildfire` add 1.5 | `Raid only. A burning raider that falls sets everyone within 1.5 m alight.` |
| mage_hearth | Warm Hearth | Hero buff | `["mage_power","priest_unlock"]`, `requiresAll: true` | `bless.power` add 0.02 | `Keeps the priest's tea warm. Blessing power +2%.` |
| mage_kindling | Kindling | Party buff | `["mage_inferno"]` | `crit.damage` add 0.1 | `Everyone's lucky hits catch fire. Crit damage +10% for every hero.` |
| priest_lullaby | Heavy Lullaby | Raid | `["priest_unlock"]` | `priest.raidSlowRadius` mul 1.1, `priest.raidSlowFactor` mul 0.93 | `Raid only. The sleepy hymn carries 10% farther and slows raiders 7% more.` |
| priest_judgment | Judgment | Raid | `["priest_lullaby"]` | `priest.raidJudgment` add 0.06 | `Raid only. Raiders in the priest's slow zone take 6% more damage from everything.` |
| priest_edge | Blessed Edge | Hero buff | `["priest_pray"]` | `sword.keep` add 0.03 | `A blessing on the blade. The sword loses 3% less power per hit.` |
| priest_group | Group Prayer | Party buff | `["priest_long"]` | `union.cooldownMult` mul 0.96 | `Praying together, resting together. Team attack cooldown ×0.96.` |

- **Positions:** your call. Free cells next to the first requirement where possible; the pos test catches clashes.
- **STAT_TEXT labels:**
  - Remove `'sword.raidBleed'`.
  - Add:
    - `'sword.raidSwing'`: `Raid heavy swing`, pct
    - `'mage.raidScorch'`: `Raid burning ground (s)`
    - `'mage.raidWildfire'`: `Raid wildfire reach`, m
    - `'priest.raidSlowRadius'`: `Raid slow zone`
    - `'priest.raidSlowFactor'`: `Raid slow`
    - `'priest.raidJudgment'`: `Raid judgment`, pct
    - `'crit.damage'`: `Crit damage`
- **Hero sheet:**
  - Sword: replace `Raid bleed` with `Raid heavy swing` (pct).
  - Mage: add `Raid burning ground` (s) and `Raid wildfire reach` (m).
  - Priest: add `Raid slow zone` (×), `Raid slow` (×) and `Raid judgment` (pct).
  - Each row appears only when its value is off its default, the same way existing raid rows do.
- **Icons:** one unique icon per new node (the skill-icons test requires it). Sword Power Swing reuses or replaces the Bleeding Edge icon.

- [ ] **Step 1: Write failing tests.**
  - `tests/sim/hero-support-stats.test.ts`:
    - Defaults as listed in the Global Constraints.
    - At level 5: swing 2.0, scorch 5, wildfire 7.5, slowRadius `1.1**5`, slowFactor `0.93**5`, judgment 0.3.
    - Warm Hearth 10 adds 0.2 to `bless.power`.
    - Kindling 10 raises `relic.critDamage` from 1.5 to 2.5.
    - Blessed Edge 10 adds 0.3 to `sword.keep`, capped by SAVE_CAP.
    - Group Prayer 10 gives `union.cooldownMult` × `0.96**10`.
    - Tiers and flags for each new node. `mage_hearth` has `requiresAll`.
    - `sword_bleed` and `sword.raidBleed` no longer exist.
  - `tests/sim/data.test.ts`:
    - Per-class counts: sword 11 + 2 + 4, archer 11 + 2 + 4, mage 11 + 2 + 4, priest 11 + 4. Use a separate "extra" tuple element instead of `Math.min`.
    - Required stats per branch: sword gains `sword.raidSwing` and loses `sword.raidBleed`; mage gains `mage.raidScorch` and `mage.raidWildfire`; priest gains `priest.raidSlowRadius`, `priest.raidSlowFactor` and `priest.raidJudgment`.
  - `tests/ui/tree.test.ts`: branch counts mage +4, priest +4.
  - `tests/ui/hero-sheet.test.ts`: the new rows are absent at default and present when bought.
- [ ] **Step 2:** Run those files. Expected: FAIL.
- [ ] **Step 3: Implement data and plumbing.**
  - In the **same commit**, keep the raid code compiling: in `src/sim/raid.ts` and `tests/sim/raid-hero-nodes.test.ts`, replace reads of `raidBleed` with nothing. Leave the bleed code paths dead behind a constant 0, or delete them now. Task 2 removes them fully.
  - Simplest is to delete the bleed code and its tests here. Then Task 2 only adds the swing.
- [ ] **Step 4:** Run `npx tsc --noEmit` and `npm test`. Expected: pass (flaky rule applies).
- [ ] **Step 5: Commit.** Message `feat: mage and priest support nodes, Power Swing replaces Bleeding Edge (data and stats)`.

### Task 2: Raid sword — Power Swing

**Files:** Modify `src/sim/raid.ts`. Test `tests/sim/raid-hero-nodes.test.ts`.

**Interfaces:** Consumes `stats.sword.raidSwing`. Uses `RaidSim.companionProj`.

- **Counter:** per `RaidSim`, count sword companion shots launched in `companionShots`. On every 5th (count % 5 === 0, counting from 1):
  - multiply the projectile's power (and `full`) by `1 + raidSwing`;
  - widen its blade 1.5×.
- **Widening:** prefer the existing per-projectile `p.giant` mechanism, which `stepProjectile` and `fly` already apply to `halfWidth`. Multiply `p.giant = (p.giant ?? 1) * 1.5`, so the hit width and the drawn blade grow together.
  - If giant also triggers relic-only behaviour (check `src/sim/projectiles.ts` around line 169 and the renderer), use a dedicated width field instead, and make both the hit test and the visual read it.
- **When raidSwing is 0,** nothing changes. The counter may still run.

- [ ] **Step 1: Write failing tests:**
  - `power swing: the 5th, 10th sword companion shots carry ×(1+raidSwing) power and a 1.5× blade; shots 1-4 are unchanged`
  - `power swing: the player's own raid shot never counts or swings`
  - `power swing: raidSwing 0 leaves every shot unchanged`
  - `power swing: a new RaidSim starts counting from zero`
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement as described above.
- [ ] **Step 4:** Run `tests/sim/raid*.test.ts`, then `npx tsc --noEmit`. Expected: pass.
- [ ] **Step 5: Commit.** Message `feat: raid sword companion lands a heavy Power Swing every 5th swing`.

### Task 3: Raid mage — Scorched Ground and Wildfire

**Files:**
- Modify: `src/sim/raid.ts`, the raid view in `src/game.ts` and/or `src/render/effects.ts` (patch disc)
- Test: `tests/sim/raid-hero-nodes.test.ts`, plus a render test if the visual has a testable builder

**Interfaces:**
- Consumes: `stats.mage.raidScorch`, `stats.mage.raidWildfire`.
- Produces:
  - `RaidSim.patches: readonly { x: number; y: number; radius: number; dps: number; left: number }[]` (world coordinates), for the view.
  - `RaidSim.burnOf(m: Monster): { dps: number; left: number }`, for tests.

**Model** (the spec's "calls after builder check"):
- **Patches:**
  - In `fly`, for each `explode` event of a mage companion projectile (`companionProj.has(p.id) && p.cls === 'mage'`) when `raidScorch > 0`, push a patch.
    - Position: the event's world point (convert with `toWorld`).
    - `radius`: the event's radius.
    - `dps`: `0.25 * (p.full ?? p.power)`.
    - `left`: `raidScorch`.
  - Cap at 64 patches; drop the oldest first.
  - Each step, patches tick down and are removed at `left <= 0`.
- **Burn:** per-raider typed arrays `burnDps` and `burnLeft`.
  - Each step, every living raider inside any patch gets `burnDps = max(running burnDps if burnLeft > 0, strongest patch dps)` and `burnLeft = 2`.
  - Then every raider with `burnLeft > 0` takes `burnDps * min(dt, burnLeft)`, and `burnLeft -= dt`.
  - At `hp <= 0` the raider dies through `killMonster(m, 'mage', stats, out)`.
  - Patch damage ignores walls in the same way the fireball blast does.
- **Wildfire** (when `raidWildfire > 0`):
  - When a raider dies while `burnLeft > 0`, from any cause, queue `{ x, y, dps }`.
  - At the start of the next step, every living raider within `raidWildfire` m of a queued point gets the burn rule applied with that dps, and `burnLeft = 2`.
  - Each death queues once. Jumps are never processed in the same step.
- **Visual:** draw each patch as a flat glowing disc on the ground, using an existing fire colour from the balance or spectacle colours. Fade it with `left`. Reuse or pool meshes; never create unbounded meshes.

- [ ] **Step 1: Write failing tests:**
  - `scorch: a mage companion blast leaves a patch lasting raidScorch seconds with dps 0.25 × launch power`
  - `scorch: raiders standing in a patch lose about dps × t hp, and keep burning 2 s after the patch ends`
  - `scorch: overlapping patches don't stack`
  - `scorch: never more than 64 patches; oldest dropped first`
  - `scorch: player's own mage raid shot leaves no patch; raidScorch 0 leaves no patch`
  - `burn kill: one kill event with normal gold, even if a hit lands the same step`
  - `wildfire: a burning raider's death sets raiders within raidWildfire m burning next step, not the same step`
  - `wildfire: a 200-raider clump all burning and dying finishes a step in under 50 ms and each death jumps once`
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement the model and the visual.
- [ ] **Step 4:** Run `tests/sim/raid*.test.ts`, `npx tsc --noEmit` and `npm test`. Expected: pass.
- [ ] **Step 5: Commit.** Message `feat: raid mage leaves burning ground that spreads (Scorched Ground, Wildfire)`.

### Task 4: Raid priest — Heavy Lullaby and Judgment

**Files:**
- Modify: `src/sim/raid.ts`, `src/sim/types.ts` (Monster), `src/sim/projectiles.ts`, `src/sim/relic-combat.ts`, the raid view in `src/game.ts` (only if it draws the slow zone)
- Test: `tests/sim/raid-hero-nodes.test.ts`, `tests/sim/run.test.ts` or a field test for the no-leak check

**Interfaces:**
- Consumes: `stats.priest.raidSlowRadius`, `raidSlowFactor`, `raidJudgment`.
- Produces:
  - `export function priestZone(stats: PartyStats, data: GameData): { radius: number; factor: number }` in `src/sim/raid.ts`:
    - `radius = balance.raid.slowRadius × (raidSlowRadius ?? 1)`
    - `factor = balance.raid.slowFactor × (raidSlowFactor ?? 1)`
  - The optional field `Monster.vulnerable?: number`, a damage-taken multiplier (absent means 1).

**Lullaby:**
- The existing slow at `raid.ts` (the `slow && ... < r.slowRadius**2 ? walkSpeed * slowFactor` line) uses `priestZone`.
- If `game.ts` draws the slow zone, it uses `priestZone().radius` too.

**Judgment:**
- Each step, before damage, set `m.vulnerable = 1 + raidJudgment` for living raiders inside the priest zone, and delete or reset it for the others.
- Do this only when the priest is a placed companion and `raidJudgment > 0`. Otherwise make sure no raider keeps a stale value.
- Apply the multiplier everywhere a raider loses hp in a raid:
  - Projectile hits and blasts in `src/sim/projectiles.ts`. Folding it into `relicHitMult`, or next to it, covers both hit paths.
  - Relic-combat damage (`src/sim/relic-combat.ts`, the `m.hp -=` sites).
  - Device damage and spikes in `raid.ts`.
  - Burn from Task 3.
- Bosses included.
- Field monsters never get the field, so the field game is unchanged.

- [ ] **Step 1: Write failing tests:**
  - `lullaby: priestZone grows radius ×1.1^lv and factor ×0.93^lv; raiders inside move slower than at level 0`
  - `judgment: a raider inside the zone loses (1 + raidJudgment) × the hp of an identical hit outside it`. Cover a companion projectile hit, a spike tick and a burn tick.
  - `judgment: bosses are amplified too`
  - `judgment: without a placed priest, or at raidJudgment 0, no raider has vulnerable set`
  - `judgment: field (non-raid) damage is unchanged`. A field projectile hit on a field monster deals the same damage as before.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement as described above.
- [ ] **Step 4:** Run `tests/sim/raid*.test.ts`, `tests/sim/run.test.ts`, `npx tsc --noEmit` and `npm test`. Expected: pass.
- [ ] **Step 5: Commit.** Message `feat: raid priest slows harder and judges raiders in its zone (Heavy Lullaby, Judgment)`.

### Task 5: Translations

**Files:** Modify `src/data/{de,es,ja,pt-BR,tr,zh-CN}.json` and `tests/ui/languages.test.ts`.

**Strings:**
- Remove the Bleeding Edge name and desc, and the `Raid bleed` / `Raid bleed (per s)` labels.
- Add:
  - the Power Swing name and desc;
  - the 8 mage and priest names and descs;
  - the new STAT_TEXT labels;
  - the hero-sheet labels.
- Take the exact English strings from Task 1's commit.

- [ ] **Step 1:** Widen the translation-coverage test from sword/archer to all branches (every node `name` and `desc` in `nodes.json`). Run it. Expected: FAIL for the new strings.
- [ ] **Step 2: Add the translations.** Keep the lazy-humour tone. Keep numbers, units and placeholders unchanged.
  - In pt-BR, use "invasão"/"invasores" for raid (fixing the earlier "ataque" wording).
  - In tr, fix the Whetstone desc to a neutral voice.
- [ ] **Step 3:** Run `npx vitest run tests/ui/languages.test.ts`, then `npm test` and `npm run build`. Expected: pass.
- [ ] **Step 4: Commit.** Message `feat: translate mage and priest support nodes and Power Swing`.
