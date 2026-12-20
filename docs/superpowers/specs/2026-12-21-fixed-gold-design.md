# Fixed gold, charge-linear power, hero identity, yard crowd, archer lock-on

Date: 2026-12-21. Short design (approved piece by piece in conversation).

## Why
The user kills a lot but gold barely moves, and distance-scaled gold makes balance hard.
They want flat, round gold per monster, a weak hero at zero upgrades so upgrades are felt,
clearer hero identities (archer narrow and far, sword wide, mage area) and a calmer start.

## Decisions (user's)
1. **Fixed integer gold per monster, no distance or sector growth.** Value = the largest of
   today's north/east/west gold at the middle of the zone where the type lives, rounded:
   goblin 1, wolf 1, spider 2, orc 4, skeleton 9, golem 31, demon 62.
   Special monsters (minibosses, chests, portals, landmarks, wonders, demon lord, castle,
   gatekeeper, knights, etc.) get today's value at their placement, rounded to an integer
   (largest sector value where it differs). Node/relic gold multipliers still apply.
   Region "green zone ×0.5", the sector gold ramp and the field 0.2 gold factor are gone for kills.
   Raids use the same per-monster value (a raid unit still counts `share` monsters).
2. **Charge-linear power.** Power = full power × max(0.2, charge ratio).
   At zero upgrades the sword kills about 1 near-home goblin on a tap and about 5 on a full charge
   (set sword base power by measurement).
3. **Archer and mage open strong.** Their base power matches the sword's typical power at the
   moment each unlock is bought, keeping today's class ratio to the sword (archer 0.7×, mage 1.8×).
   Measured with the balance bot. Priest unchanged.
4. **Yard crowd.** Monsters must still be out in the distance at game start; only the crowd right
   in front of the house is reduced.
5. **Keep rebalance (nodes kept, ratios changed).**
   Relaxed Cut sword.keep +0.04→+0.02/lv; Blessed Edge sword.keep +0.03→+0.015/lv;
   Pointy Tip archer.pierceKeep +0.04→+0.05/lv; Through Shot, Whetstone unchanged.
   Max sword keep 0.35, max archer pierceKeep 0.90. Clamp keep and pierceKeep at 0.95.
6. **World-map lock-on is archer-only.** Clicking a monster on the world map locks aim on it only
   when the active hero is the archer. Other heroes just turn toward the clicked point once
   (no toast). Chests (and other landmark targets shown on the map) can be locked on too.
   The two common aim nodes (Elbow Rest, Hold That Yawn) stay common.

## Non-goals
Node prices are not retuned now (a later balance pass). No save migration needed.
No new attack model (power stays "total hp a shot can cut through").

## Left to the builder
Exact sword/archer/mage base powers (by measurement), the exact yard-crowd fix (find the cause
with a headless screenshot into /mnt/d/PROJ_L/shots/), threshold updates in balance tests.
