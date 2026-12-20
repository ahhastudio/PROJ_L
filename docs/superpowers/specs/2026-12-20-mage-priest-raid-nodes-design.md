# Mage and priest support nodes, sword Power Swing

Date: 2026-12-20. This is the follow-up to `2026-12-20-hero-support-nodes-design.md`. That spec covers the sword and archer and is being built on branch `hero-support`. This one completes all four heroes on the same branch.

## Why

Every hero keeps one attack. Depth comes from raid, hero-buff and party-buff nodes.

Raid roles borrow the turret roles of "Sir, We Have an Orc Problem". We take only the roles, not names, art or numbers. Each hero gets a role no other hero has:

| Hero | Turret role | Raid signature |
|---|---|---|
| Sword | Cannon | a periodic heavy swing; knockback |
| Archer | Laser | bounces off walls; long range (already specced) |
| Mage | Flamethrower | burning ground; fire that spreads |
| Priest | Grenade launcher (support) | stronger slow; raiders in the slow zone take more damage |

Only the mage deals damage over time, so the sword's bleed is replaced. Only the priest amplifies damage taken.

Hero buffs form a ring, so collecting heroes makes them stronger together:
sword → archer (pierce) → mage (blast radius) → priest (blessing power) → sword (power kept per hit).

Party buffs are all different:
- sword: power
- archer: crit chance
- mage: crit damage
- priest: team-attack cooldown

## Approach

Build on `hero-support` after its current plan finishes. Reuse what that plan built:
- the raid companion marker `RaidSim.companionProj`
- the optional PartyStats raid fields pattern
- STAT_TEXT and hero-sheet rows
- the translation test

Considered and rejected:
- **A separate branch.** It would duplicate the raid marker and hit hooks.
- **Keeping the sword's bleed next to mage fire.** The user ruled it overlaps.

## Sword: Bleeding Edge becomes Power Swing

Replace node `sword_bleed` with **`sword_swing`, Power Swing**. It is a Raid node: maxLevel 5, 800 × 2.3, `afterRaid: true`. It keeps Bleeding Edge's position and requires (`sword_edge`). `sword_shove` now requires `sword_swing`.

- **Effect:** raid only. Every **5th** shot of the sword companion is a heavy swing.
  - Power ×(1 + **0.4** × level).
  - Blade half-width ×**1.5**.
  - The count is per raid and counts sword companion shots only.
- **Stat:** `sword.raidSwing`, add 0.4 per level, default 0. It replaces `sword.raidBleed`.
- **Remove:** the bleed code, the bleed stat, the `bleedOf` method and the bleed tests.
- **Desc:** `Raid only. Every 5th swing is a big one: 40% more power and a 1.5× wider blade.`
- **Visual:** the heavy swing's blade is drawn 1.5× wider, following the projectile's width. No new effect asset.

## Mage (Flamethrower)

| id | Name | Kind | Effect |
|---|---|---|---|
| mage_scorch | Scorched Ground | Raid | See below. |
| mage_wildfire | Wildfire | Raid | See below. |
| mage_hearth | Warm Hearth | Hero buff | `bless.power` add **0.02** per level. |
| mage_kindling | Kindling | Party buff | `crit.damage` add **0.1** per level. `crit.damage` is the relic crit multiplier for all heroes; base 1.5. |

**Scorched Ground** (raid only):
- Where a mage companion fireball explodes, a burning patch is left behind.
  - Radius: that blast's radius.
  - Duration: **1 s × level**.
- Raiders inside a patch take damage per second equal to **25%** of that fireball's power after companion scaling. Overlapping patches don't stack: a raider takes the strongest patch only.
- Raiders inside a patch are **burning**. Burning lasts **2 s** after they leave the patch.
- Patch damage ignores walls in the same way the fireball blast already does.
- Kills give normal gold through `killMonster(m, 'mage', ...)`.
- **Stat:** `mage.raidScorch` (seconds, add 1).

**Wildfire** (raid only; requires `mage_scorch`):
- When a burning raider dies, fire jumps to every raider within **1.5 m × level**.
- Those raiders burn for 2 s. They take the patch dps that the dead raider carried.
- Chained jumps are allowed, one hop per death.
- **Stat:** `mage.raidWildfire` (metres, add 1.5).

**Placement and visuals:**
- **Requires:**
  - `mage_scorch` requires `mage_power`.
  - `mage_wildfire` requires `mage_scorch`.
  - `mage_hearth` requires `mage_power` and `priest_unlock`, with `requiresAll`.
  - `mage_kindling` requires `mage_inferno`.
- **Patch visual:** a flat glowing disc on the ground, using an existing fire or burn colour. Raiders that are burning tint or flicker if an existing burn visual exists. Otherwise the disc alone is enough.

## Priest (Grenade launcher)

| id | Name | Kind | Effect |
|---|---|---|---|
| priest_lullaby | Heavy Lullaby | Raid | See below. |
| priest_judgment | Judgment | Raid | See below. |
| priest_edge | Blessed Edge | Hero buff | `sword.keep` add **0.03** per level, capped by the existing SAVE_CAP. |
| priest_group | Group Prayer | Party buff | `union.cooldownMult` mul **0.96** per level. |

**Heavy Lullaby** (raid only):
- The priest companion's slow zone grows: `slowRadius` ×**1.1** per level.
- Raiders inside get slower: `slowFactor` ×**0.93** per level (0.55 → ≈0.38 at level 5).
- **Stats:**
  - `priest.raidSlowRadius` (mul 1.1, default 1)
  - `priest.raidSlowFactor` (mul 0.93, default 1)
- The slow zone shown on screen grows with it.

**Judgment** (raid only):
- Raiders inside the priest's slow zone take **+6% × level** damage from every source in the raid:
  - hero, companion and union hits
  - Scorched Ground and Wildfire
  - spikes
  - raid devices
- **Stat:** `priest.raidJudgment` (add 0.06).

**Requires:**
- `priest_lullaby` requires `priest_unlock`.
- `priest_judgment` requires `priest_lullaby`.
- `priest_edge` requires `priest_pray`.
- `priest_group` requires `priest_long`.

## Shared rules

- **Cost tiers:**

  | Kind | maxLevel | baseCost × costGrowth | Flag |
  |---|---|---|---|
  | Raid | 5 | 800 × 2.3 | `afterRaid: true` |
  | Hero buff | 10 | 2000 × 2.4 | |
  | Party buff | 10 | 5000 × 2.5 | |

- **Raid effects** apply only to companion shots placed in the raid. They never apply to the player's own raid shot or to union shots.
  - Exception: Judgment amplifies all damage to raiders in the zone, whatever the source.
- **New PartyStats fields** are optional and read with `?? default`.
- **Text:** all names, descs, STAT_TEXT labels and hero-sheet rows are in English and translated into the six language files.
  - The removed Bleeding Edge strings are deleted, and the Power Swing strings are added.
- **Tests:** node counts become sword 17, archer 18 (unchanged), mage 15 + unlock, priest 15 + unlock.
- **No save migration.** Test saves restart.
- Values are first-pass. Balance comes later.

## Calls made after the builder check

- **Priest raid nodes need the priest placed as a companion.** A main-hero priest has no slow zone in the raid today, and none is added. This matches the sword and archer raid nodes, which work only through the placed companion.
- **One burn model for the mage.**
  - Each raider has a burn `{ dps, left }`, and the strongest dps wins.
  - Standing in a patch refreshes the burn to `{ patch dps, 2 s }` every tick.
  - A burning raider takes `dps` per second while `left > 0`, so it keeps burning for 2 s after leaving a patch.
  - "Burning" means `left > 0`.
  - Wildfire puts the same burn on raiders within reach of a burning raider that died.
  - Wildfire jumps are queued and applied on the next tick, not recursively in the same tick.
- **Patches come from every `explode` event of a mage companion projectile.** That includes its split or fragment blasts. Each patch takes that event's `radius` and dps = 25% of the projectile's launch power after companion scaling (`p.full`). At most 64 patches are active; the oldest drops first.
- **Judgment applies to bosses too, and to every damage path in the raid.** That covers hits in projectiles.ts, relic-combat damage, devices, spikes and burn. Touching `projectiles.ts` and `relic-combat.ts` is in scope. The multiplier is set per raider only inside `RaidSim`, so the field game never sees it. Kills and gold use the normal paths.
- **Hero and party buffs affect the main game too.** Warm Hearth (`bless.power`) and Blessed Edge (`sword.keep`) are not raid nodes.
- **`requiresAll` already exists** (see requirementsMet in src/sim/progress.ts).

## Non-goals

- No new attack types.
- No main-game (field) effect for any raid node.
- No changes to the archer's raid nodes.

## Left to the builder

- Exact tree positions.
- How patches are stored and drawn.
- How Judgment hooks every damage path. One shared "damage a raider" helper is preferred.
- Icons: reuse existing skill-icon patterns, one unique icon per node, as the icon test requires.
