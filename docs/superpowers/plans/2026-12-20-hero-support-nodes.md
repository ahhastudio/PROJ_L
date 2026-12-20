# Hero Support Nodes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Keep one attack per hero (revert the archer Pierce/Multishot rework) and add four new nodes each to the sword and the archer: two raid nodes, one hero buff and one party buff.

**Architecture:**
1. Revert the archer merge, so the tree matches `c5bc679`.
2. Give the archer arrow zigzag visuals without lightning, and narrow `archer_wide`.
3. Add 8 nodes in `nodes.json`. Four of them use existing stats. Four need new raid stats (`sword.raidBleed`, `sword.raidShove`, `archer.raidBounce`, `archer.raidRange`), read only by `RaidSim`.
4. Translate every new string last, in one pass.

**Tech Stack:** TypeScript, Vite, Vitest, three.js.

**Spec:** `docs/superpowers/specs/2026-12-20-hero-support-nodes-design.md`

## Global Constraints

- **Branch and process:**
  - Work on branch `hero-support` in worktree `/mnt/d/PROJ_L/astra`.
  - Commit only explicit paths. Never use stash, checkout, restore, reset or clean.
- **Text:** all in-game text is English. Every new or changed English string gets entries in `src/data/{de,es,ja,pt-BR,tr,zh-CN}.json` (Task 6).
- **No save migration.** Saves from the reverted version load as they are; unknown ids are ignored by the existing loader.
- **No new attack types, no right-click type choice.** Mage, priest and the other branches are unchanged, except that Spotter adds to `mage.radius`.
- **Node values are exact.** Use the spec's numbers. Cost tiers:

  | Kind | maxLevel | baseCost × costGrowth | Flag |
  |---|---|---|---|
  | Raid | 5 | 800 × 2.3 | `afterRaid: true` |
  | Hero buff | 10 | 2000 × 2.4 | |
  | Party buff | 10 | 5000 × 2.5 | |

- **Defaults for the new PartyStats fields:** `sword.raidBleed` 0, `sword.raidShove` 0, `archer.raidBounce` 0, `archer.raidRange` 1.
  - Declare them optional in the types, so existing hand-built PartyStats in tests still compile. Read them with `?? default`.
- **Known flaky tests:** `tests/sim/field.test.ts` corridorMonsters and one fence test time out under full-suite load and pass alone. Re-run those alone before calling them failures.

## Review Focus

1. **A bounced raid arrow must look like it bounces.** If the renderer caches the origin, the arrow would keep flying straight through the wall on screen. Task 5 checks that the raid view reads the projectile's current `ox`/`oy`/`bearing`, or reacts to a bounce event.
2. **A bounced arrow must not hit the same monster twice.** It also must not hit monsters behind the wall it bounced off. Task 5 tests both.
3. **A bleed kill must count once.** It gives normal gold (through `killMonster`) and is not counted again if a hit kills the monster in the same step. Task 4 tests this.
4. **Shove must not push monsters into walls or out of the grid,** and never moves bosses. Task 4 uses the horde's existing impulse path, which already respects the grid.
5. **The raid range shown and the range used must match.** With Watchtower, the placement keyhole drawn in `game.ts` and the targeting and reach in `raid.ts` must use the same `companionRange.archer × raidRange`. Task 5 routes all of them through one helper.

---

### Task 1: Revert the archer Pierce/Multishot merge

**Files:** whole tree (revert commit).

- [ ] **Step 1:** Run `git revert --no-edit -m 2 2099b9a`.
  - Expected: a clean revert commit.
  - Then `git diff --stat c5bc679 HEAD -- src tests` prints nothing. Docs may differ.
- [ ] **Step 2:** Run `npx tsc --noEmit && npm test`.
  - Expected: all pass. Only the known flaky tests may fail under load; re-run them alone.
  - Record the totals in the report.
- [ ] **Step 3:** No extra commit is needed; the revert is the commit. Amend its message to `revert: archer pierce/multishot rework (one attack per hero)` plus the Co-Authored-By line.

### Task 2: Archer arrow without lightning; Bolt Reach becomes Zigzag Flight

**Files:**
- Modify: `src/render/effects.ts`, `src/render/skill-visuals.ts`, `src/data/nodes.json` (`archer_wide` only), `src/ui/tree.ts` (STAT_TEXT label)
- Test: `tests/render/skill-visuals.test.ts`, `tests/sim/data.test.ts`

**Interfaces:**
- Produces: the English strings `Zigzag Flight` and `The arrow weaves as it flies. Hits 0.4 m wider on each side.` (translated in Task 6).

- [ ] **Step 1: Write failing tests.**
  - In `tests/render/skill-visuals.test.ts`: the archer arrow visual builds no lightning or bolt meshes at any `halfWidth`, and its zigzag sideways offset changes over flight time.
    - Port the matching assertions from commit 6737c16's version of this test (`git show 6737c16 -- tests/render/skill-visuals.test.ts`). Take only the ones about the plain arrow, not volley, ricochet or pin.
  - In `tests/sim/data.test.ts`:
    - Change the range test's archer line to `expect(max('archer.halfWidth', 0.5)).toBeCloseTo(4.5, 6)`.
    - Add a test: `archer_wide` has name `Zigzag Flight`, effect `{ stat: 'archer.halfWidth', op: 'add', value: 0.4 }`, and the same `maxLevel`, `baseCost`, `costGrowth` and `pos` as before (10, 300, 2.4, [5, -1]).
- [ ] **Step 2:** Run `npx vitest run tests/render/skill-visuals.test.ts tests/sim/data.test.ts`. Expected: the new assertions fail.
- [ ] **Step 3: Port the arrow-only part of 6737c16.**
  - Bring over from `src/render/skill-visuals.ts` and `src/render/effects.ts` only the changes that drop the arrow's lightning and keep its zigzag motion.
  - Leave out volley arrows, ricochet, pin and thick-bow effects.
  - Don't touch the relic lightning visuals (`relic.lightning`).
- [ ] **Step 4: Update the node and label.**
  - `archer_wide`: name `Zigzag Flight`, desc `The arrow weaves as it flies. Hits 0.4 m wider on each side.`, effect value `0.4`.
  - STAT_TEXT `'archer.halfWidth'` label: `Zigzag Flight`.
- [ ] **Step 5:** Run the two test files, then `npx tsc --noEmit`. Expected: pass.
- [ ] **Step 6: Commit.** Explicit paths; message `feat: archer arrow zigzags without lightning, Zigzag Flight replaces Bolt Reach`.

### Task 3: Eight new nodes and their stats

**Files:**
- Modify: `src/data/nodes.json`, `src/sim/stats.ts` (STAT_KEYS, defaults, output), `src/sim/types.ts` (PartyStats sword/archer optional fields), `src/ui/tree.ts` (STAT_TEXT), `src/ui/hero-sheet.ts`
- Test: `tests/sim/data.test.ts`, `tests/sim/hero-support-stats.test.ts` (new), `tests/ui/hero-sheet.test.ts`

**Interfaces:**
- Produces:
  - `PartyStats.sword.raidBleed?: number` (fraction of hit damage per second, 0.1/level)
  - `PartyStats.sword.raidShove?: number` (metres, 2/level)
  - `PartyStats.archer.raidBounce?: number` (bounces, 1/level)
  - `PartyStats.archer.raidRange?: number` (multiplier, 1.06^level)
  - STAT_KEYS gain `'sword.raidBleed'`, `'sword.raidShove'`, `'archer.raidBounce'`, `'archer.raidRange'`.

**Nodes** (names and descs exact; branch = the hero's):

| id | name | kind | requires | effects | desc |
|---|---|---|---|---|---|
| sword_bleed | Bleeding Edge | Raid | `["sword_edge"]` | `sword.raidBleed` add 0.1 | `Raid only. Cut raiders bleed for 3 s, taking 10% of the hit per second.` |
| sword_shove | Shoulder Shove | Raid | `["sword_bleed"]` | `sword.raidShove` add 2 | `Raid only. Cut raiders are shoved 2 m back. Bosses don't budge.` |
| sword_whetstone | Whetstone | Hero buff | `["sword_edge","archer_unlock"]`, `requiresAll: true` | `archer.pierceKeep` add 0.03 | `Sharpens the archer's tips too. Arrows keep 3% more power when piercing.` |
| sword_warcry | War Cry | Party buff | `["sword_master"]` | `sword.power` mul 1.02, `archer.power` mul 1.02, `mage.power` mul 1.02 | `A lazy yell that somehow works. Sword, archer and mage power ×1.02.` |
| archer_ricochet | Ricochet | Raid | `["archer_power"]` | `archer.raidBounce` add 1 | `Raid only. Arrows bounce off walls once more and keep flying.` |
| archer_tower | Watchtower | Raid | `["archer_ricochet"]` | `archer.raidRange` mul 1.06 | `Raid only. The archer shoots 6% farther.` |
| archer_spotter | Spotter | Hero buff | `["archer_power","mage_unlock"]`, `requiresAll: true` | `mage.radius` add 0.2 | `Points out the crowd for the mage. Blast radius +0.2 m.` |
| archer_eagle_call | Eagle Call | Party buff | `["archer_eagle"]` | `crit.chance` add 0.015 | `A sharp whistle and everyone aims better. Crit chance +1.5% for every hero.` |

- **Positions:** your call. Each must be free (the existing pos test catches clashes) and next to its first requirement. Free cells near the sword branch include (-2,-5), (-1,-6), (1,-3), (2,-3), (-3,-3). Near the archer branch: (2,-3)…(7,1); check what is free.
- **STAT_TEXT labels:**
  - `'sword.raidBleed'`: `Raid bleed (per s)`, pct
  - `'sword.raidShove'`: `Raid shove`, m
  - `'archer.raidBounce'`: `Raid wall bounces`
  - `'archer.raidRange'`: `Raid range`
  - `'crit.chance'`: `Crit chance`, pct
- **Hero sheet:** the sword shows `Raid bleed` (pct) and `Raid shove` (m); the archer shows `Raid wall bounces` and `Raid range` (×). Each row appears only when its value is above its default.

- [ ] **Step 1: Write failing tests.**
  - `tests/sim/hero-support-stats.test.ts`, using `computeStats` on `newProgress()` with levels set:
    - Defaults: `sword.raidBleed ?? 0` = 0, `sword.raidShove ?? 0` = 0, `archer.raidBounce ?? 0` = 0, `archer.raidRange ?? 1` = 1.
    - Bleed 5 gives 0.5. Shove 5 gives 10. Ricochet 5 gives 5. Watchtower 5 gives `1.06**5` (toBeCloseTo 9).
    - Whetstone 10 adds 0.3 to `archer.pierceKeep` versus without.
    - War Cry 10 multiplies sword, archer and mage power by `1.02**10`.
    - Spotter 10 adds 2 to `mage.radius`. Eagle Call 10 sets `relic.critChance` to 0.15.
    - Raid nodes have `afterRaid: true`, `maxLevel` 5, cost 800 × 2.3. Hero buffs: 10, 2000 × 2.4. Party buffs: 10, 5000 × 2.5.
    - Whetstone and Spotter have `requiresAll: true`.
  - `tests/sim/data.test.ts`:
    - The per-class count test becomes sword 11 + 2 split + 4, archer 11 + 2 split + 4, mage 11 + 2, priest 11. Update its title.
    - The "required stats per branch" test gains `sword: [..., 'sword.raidBleed', 'sword.raidShove']` and `archer: [..., 'archer.raidBounce', 'archer.raidRange']`.
  - `tests/ui/hero-sheet.test.ts`: the raid rows are absent at default and present with the right value when levels are bought.
- [ ] **Step 2:** Run the three files. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Write the node data and stat plumbing exactly as tabled above. In `computeStats`, put the four new fields into the `sword` and `archer` objects.
  - `archer.raidRange` starts at 1 in the defaults table, because it is used as a multiplier.
- [ ] **Step 4:** Run `npx tsc --noEmit` and `npm test`. Expected: pass (flaky rule applies).
  - Fix any other test that counts nodes or lists branch stats. Nothing else should change behaviour: the raid stats are not read yet.
- [ ] **Step 5: Commit.** Message `feat: sword and archer raid, hero and party buff nodes (data and stats)`.

### Task 4: Raid sword — Bleeding Edge and Shoulder Shove

**Files:**
- Modify: `src/sim/raid.ts`, `src/sim/flood.ts` (only if a single-monster push is needed)
- Test: `tests/sim/raid-hero-nodes.test.ts` (new)

**Interfaces:**
- Consumes: `stats.sword.raidBleed`, `stats.sword.raidShove` (Task 3).
- Only sword **companion** shots apply these. Those are the projectiles launched by `companionShots` with `cls === 'sword'`. Mark them (for example `p.companionRaid = true`, or track the ids in a Set) so the player's own raid shot and union shots don't bleed or shove.

**Bleed:**
- When a sword companion projectile emits `{type:'hit', monsterId, damage}`, set that monster's bleed to `{ dps: damage * raidBleed, left: 3 }`.
  - If a bleed is already running, keep the larger `dps` and reset `left` to 3. Bleeds don't stack.
- Each `step`, for each living bleeding monster: `m.hp -= dps * min(dt, left)`, then `left -= dt`.
  - When `hp <= 0`, call `killMonster(m, 'sword', stats, out)`, the same path spikes use, so gold and drops are normal.
- Store bleeds in a per-monster typed array, like `chillLeft`.
- Bosses bleed too.

**Shove:**
- On the same hits, if `raidShove > 0` and the monster is not a boss, push it away from the sword's post.
- Use the horde's impulse system (`flood.ts` `impulse`/`kickX`/`kickD`) so walls and grid rules apply.
  - If no single-monster entry exists, add `push(m: Monster, fromX: number, fromY: number, metres: number)` to the horde. It turns metres into an impulse speed using the kick's existing decay (`exp(-3.5 dt)` ⇒ speed ≈ 3.5 × metres).
- A shove never moves a monster into a wall cell.

- [ ] **Step 1: Write failing tests** in `tests/sim/raid-hero-nodes.test.ts`. Build the RaidSim the way `tests/sim/raid.test.ts` does, with the sword as a companion.
  - `bleed: a sword companion hit leaves the monster losing hp for 3 s afterwards`: with `raidBleed` 0.5, after the hit the monster's hp keeps falling. It falls by about `0.5 × damage × 3` (within 5%) over 3+ s with no further hits, then stops.
  - `bleed does not stack; a new hit refreshes to the stronger bleed`.
  - `bleed kill gives the monster's gold once`: a monster with 1 hp left after a hit dies to bleed. Exactly one `kill` event for it, with gold equal to `m.gold` (times any multiplier that `killMonster` applies).
  - `no bleed when raidBleed is 0`, and `the player's own raid shot does not bleed`.
  - `shove: with raidShove 2 a hit non-boss monster ends at least 1.5 m farther from the sword after 1 s than in the same seeded run without shove`.
  - `shove never moves bosses`, and `shoved monsters are never inside a wall cell` (check `grid.hp` at their cell every step for 3 s).
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Implement as described above.
- [ ] **Step 4:** Run the new file and `tests/sim/raid*.test.ts`, then `npx tsc --noEmit`. Expected: pass.
- [ ] **Step 5: Commit.** Message `feat: raid sword companion bleeds and shoves raiders`.

### Task 5: Raid archer — Ricochet and Watchtower

**Files:**
- Modify: `src/sim/raid.ts`, `src/game.ts` (keyhole range ~line 2131, range lookup ~line 2300, raid projectile rendering if needed)
- Test: `tests/sim/raid-hero-nodes.test.ts`

**Interfaces:**
- Consumes: `stats.archer.raidBounce`, `stats.archer.raidRange` (Task 3).
- Produces: `export function companionRange(cls: ClassId, stats: PartyStats, data: GameData): number` in `src/sim/raid.ts`.
  - It returns `balance.raid.companionRange[cls] × (cls === 'archer' ? stats.archer.raidRange ?? 1 : 1)`.
  - Use it everywhere companion range is read: `target`, the reach set in `companionShots`, and both `game.ts` sites.

**Ricochet** (archer companion projectiles only, marked the same way as in Task 4):
- In `fly`, when the arrow reaches the terrain limit (`p.endReason === 'terrain'` and `p.d >= p.endD`) and it still has bounces left:
  - Reflect its bearing off the wall face it hit.
    - The grid is cell-based. Find which cell edge was crossed (in the grid's local frame) and mirror the matching direction component.
    - At a corner, where both edges cross, reverse the direction.
  - Start a new segment from the hit point. Move it back from the wall by 0.05 m so it doesn't re-hit the same face.
  - Set `p.ox`, `p.oy` and `p.bearing`. Reset `p.d = 0`, `p.endD = 0` and `p.endReason = null`.
  - Lower the remaining reach by the distance already flown. The total path stays at the archer's range.
  - Don't carve the wall at bounce points. Carve only at the final stop, as today.
  - Count the bounce.
- Power and pierce state carry over.
- Monsters already hit by this arrow are not hit again. Reuse `p.passed: Set<number>` (record ids on hit, skip them in `fly`'s candidate loop).
- The renderer must show the new segment. If the raid view caches the origin or bearing, emit a `{type:'bounce', projId, wx, wy, bearing}` SimEvent (add it to the SimEvent union) and update the visual from it. Otherwise read the live fields.

**Watchtower:** covered by `companionRange`.

- [ ] **Step 1: Write failing tests** (same file, new `describe`):
  - `ricochet: an archer arrow aimed at a wall at an angle continues past the wall face with a reflected bearing when raidBounce >= 1`.
    - Find a post and bearing where `shotLimit` is between 10 and 60 m, as `raid.test.ts` does.
    - Assert that after the hit the projectile is still alive, its bearing differs, and its new origin is within 0.5 m of the wall point.
  - `ricochet: without raidBounce the arrow stops at the wall as before`.
  - `ricochet: bounces stop after raidBounce walls`. With raidBounce 1 in a corridor, the second wall ends the arrow.
  - `ricochet: total flown distance never exceeds companionRange`.
  - `ricochet: a monster hit before the bounce is not hit again after it`. Count the `hit` events per monster id for that projectile: at most 1.
  - `ricochet: the player's own raid arrow does not bounce`.
  - `watchtower: companionRange('archer') equals balance range × 1.06^level, and the archer targets a monster just beyond the base range but within the boosted range`.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Implement as described above. Then check the raid rendering path in `game.ts`.
- [ ] **Step 4:** Run the file, `tests/sim/raid*.test.ts`, `npx tsc --noEmit` and `npm test`. Expected: pass (flaky rule applies).
- [ ] **Step 5: Commit.** Message `feat: raid archer arrows bounce off walls (Ricochet) and reach farther (Watchtower)`.

### Task 6: Translations for all new strings

**Files:**
- Modify: `src/data/de.json`, `es.json`, `ja.json`, `pt-BR.json`, `tr.json`, `zh-CN.json`
- Test: `tests/ui/languages.test.ts`

**Strings to translate:**
- From Task 2: `Zigzag Flight` and its desc.
- From Task 3: the 8 node names and 8 descs, the 5 STAT_TEXT labels, and the hero-sheet labels `Raid bleed`, `Raid shove`, `Raid wall bounces`, `Raid range`.
- Remove the old Bolt Reach name, desc and label entries.

- [ ] **Step 1: Write a failing test** in `tests/ui/languages.test.ts`: every language has an entry for each node name and desc in `nodes.json` whose branch is `sword` or `archer`.
- [ ] **Step 2:** Run it. Expected: FAIL for the new strings.
- [ ] **Step 3: Add the translations.** Keep the style of nearby entries: short and lazy-humorous. Keep units and numbers unchanged.
- [ ] **Step 4:** Run `npx vitest run tests/ui/languages.test.ts`, then `npm test` and `npm run build`. Expected: pass.
- [ ] **Step 5: Commit.** Message `feat: translate hero support nodes`.
