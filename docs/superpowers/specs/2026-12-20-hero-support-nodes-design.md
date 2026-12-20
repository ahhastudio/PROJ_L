# Sword and archer: one attack each, plus raid, hero and party nodes

Date: 2026-12-20. Replaces two earlier specs:
- `2026-12-20-archer-pierce-multishot-design.md` (merged into main, now reverted)
- `2026-12-20-sword-sweep-cross-design.md` (built on branch `sword-types`, never merged)

## Why

Splitting each hero into two attack types made the sword and the archer overlap. Both ended up as a "go far" attack plus a "hit many" attack. The game is a simple incremental: every field monster dies in one hit, and partial damage is not kept. So a second attack type adds little choice.

The user's decision: each hero keeps **one** attack. The new depth comes from nodes that act **outside** the hero's own shot:
- **Raid:** what the hero does as a raid companion.
- **Hero buff:** making another hero stronger.
- **Party buff:** making the whole team stronger.

The roles are set like this:
- The sword handles crowds with its wide blade.
- The archer stays a narrow piercing shot. Its width grows only a little, because the sword already covers crowds.

## Approaches considered

1. **Strip the type code from the reworked branches.** Rejected. It means removing the Cross type from `sword-types` and Multishot from main, leaving a lot of removal churn.
2. **Start from the versions before both reworks (chosen).** The sword was never changed on main. The archer goes back to the state before the archer merge, which is origin main `c5bc679`.

   Cost: we lose the archer's merged power nodes and Lv5/10 bonuses, and the sword branch's Follow-through and Lv5/10 bonuses. Both old branches stay archived (`archer-types`, `sword-types`), so pieces can be brought back later.

## Starting point

- **Branch:** `hero-support`, created from `main` (2099b9a). main was already pushed, so history is not rewritten.
- **First commit:** revert the archer merge against its origin-main parent, `git revert -m 2 2099b9a`.
  - The tree becomes `c5bc679`'s tree. That includes the upstream lightning-tail tweaks (2d4c5d3, c5bc679).
  - It also removes Multishot, right-click type choice, archer milestones, archer migration and `archerMode`.
- **Kept untouched:** branches `archer-types` and `sword-types`.

## Archer: Bolt Reach becomes Zigzag Flight (no lightning)

- **Visuals:** the archer's arrow no longer draws lightning; it shows only its zigzag movement.
  - The branch `archer-types` already did this in commit 6737c16, "arrow visuals without lightning". Port just the arrow-visual part, not the volley or ricochet visuals.
  - The relic `relic.lightning` is a separate effect and stays.
- **Node `archer_wide`:** keeps its id, cost and position.
  - Name: **Zigzag Flight**.
  - Effect: `archer.halfWidth` add **0.4** per level (was 1.55).
  - Width at max level: 0.5 + 4.0 = 4.5 m on each side (was 16 m).
  - Desc: "The arrow weaves as it flies. Hits 0.4 m wider on each side."
- No other archer node changes.

## New nodes (6 per hero)

All values below are first-pass numbers. Balance comes later (project rule).

Cost tiers:

| Kind | maxLevel | baseCost × costGrowth |
|---|---|---|
| Raid | 5 | 800 × 2.3 |
| Hero buff | 10 | 2000 × 2.4 |
| Party buff | 10 | 5000 × 2.5 |

### Sword

| id | Name | Kind | Effect |
|---|---|---|---|
| sword_bleed | Bleeding Edge | Raid | Raid only. Each sword companion hit makes the monster bleed for **3 s**. Bleed deals **10% × level** of that hit's damage per second. A new hit refreshes the bleed and keeps the stronger one; bleeds don't stack. New stat `sword.raidBleed` (add 0.1). |
| sword_shove | Shoulder Shove | Raid | Raid only. Monsters hit by the sword companion are pushed back **2 m × level**, away from the sword. Bosses are not pushed. New stat `sword.raidShove` (add 2). |
| sword_whetstone | Whetstone | Hero buff | Sharpens the archer's tips. `archer.power` mul **1.04** per level. |
| sword_shield | Shield Wall | Hero buff | Covers the priest. Blessings last longer: `bless.time` add **0.8 s** per level. |
| sword_warcry | War Cry | Party buff | `sword.power`, `archer.power` and `mage.power` each mul **1.02** per level. |
| sword_charge | Lead the Charge | Party buff | Team attack comes back sooner: `union.cooldownMult` mul **0.96** per level. |

### Archer

| id | Name | Kind | Effect |
|---|---|---|---|
| archer_volley | Volley Post | Raid | Raid only. The archer companion's shot also fires **1 extra arrow per level**, fanned evenly at **6°** steps around the aimed bearing. Extra arrows have the same power and range. New stat `archer.raidVolley` (add 1). |
| archer_tower | Watchtower | Raid | Raid only. The archer companion's range grows: `archer.raidRange` mul **1.06** per level. It multiplies `companionRange.archer` for targeting and reach. |
| archer_spotter | Spotter | Hero buff | Calls targets for the mage. `mage.radius` add **0.2 m** per level. |
| archer_cover | Covering Fire | Hero buff | Covers the sword's advance. `sword.power` mul **1.04** per level. |
| archer_eagle_call | Eagle Call | Party buff | Every hero's shot can crit: `crit.chance` add **0.015** per level. This reuses the relic crit stat, which already applies to all heroes. |
| archer_signal | Signal Arrow | Party buff | `union.power` mul **1.04** per level. |

- **Descriptions:** short flavour line plus the exact effect, in English, in the style of the existing nodes.
- **Translations:** all new names and descriptions go into the existing language files (de, es, ja, pt-BR, tr, zh-CN).
- **Tree:** each hero's six nodes form a new group hanging off that hero's branch.
  - Sword nodes require `sword_root` or a later sword node.
  - Archer nodes require `archer_unlock` or a later archer node.
  - Raid nodes sit together, and buff nodes sit together.
- **Hero sheet:** the hero sheet shows the new raid stats when they are above 0.

## Saves

- **Saves from before the archer merge** have no `archerNodes` field. They load as before, with no migration.
- **Saves written by the merged archer version** have `archerNodes: 2`. Their archer node levels follow a different cost and meaning.
  - For these saves, refund all gold spent on archer nodes, using a frozen cost table of the merged version's archer nodes (taken from `archer-types` nodes.json).
  - Set every archer node to 0 except `archer_unlock`.
  - Drop `archerMode`.
- **New saves** write `archerNodes: 3`. This keeps a save from being refunded twice.
- **Tests:**
  - A marker-2 save gets exactly the expected refund.
  - A marker-3 save and a no-marker save get none.

## Non-goals

- No second attack type for any hero. No right-click type choice.
- No persistent wounds for field monsters or bosses.
- No changes to the mage, the priest or the existing common, lazy, combo, house and item branches.
- No balance pass beyond the numbers above.

## Calls made after the builder check

- A monster killed by bleed gives the same gold and drops as a direct kill.
- The refund for `archerNodes: 2` saves uses the nominal cost formula: the sum of `floor(baseCost × costGrowth^i)` over the levels bought, with `earlyCosts` where they apply. It ignores the `cost.mult` discount.
- From commit 6737c16, port only the arrow-visual change (no lightning, zigzag motion). Leave out its volley, ricochet, pin and thick-bow changes.

## Left to the builder

- Exact tree positions, so the new nodes don't overlap other branches.
- How the bleed and shove hook into `RaidSim`. Raid monsters keep their hp, and `horde.knock` already exists for pushes.
- Stat labels in `STAT_TEXT` and the hero sheet.
- Icons: reuse existing skill icons.
