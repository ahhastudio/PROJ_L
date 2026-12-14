# Relic Codex — Phase 1 Design

## Intent
A collection book of 40 relics. Every relic found is applied automatically (no equip slots). The fun is filling the empty slots; each slot is a sure reward at a fixed place, never a random drop.

## Goals (phase 1)
- All 40 relics can be obtained at fixed places.
- A codex screen (menu screen) shows all 40.
- Effects for the 20 common relics, plus the relics whose effect is cheap: Primordial Giant's Greatsword, Dwarf King's Golden Hammer, Black Knight's Helm, Beast King's Lance.

## Non-goals (phase 1)
- Special-attack effects of the 10 rare relics, Earthsplitter Pick, Frost Lord's Scepter, Frostpeak Gauntlet, World Tree Longbow, Dragon King's Heartstone, First King's Crown. Phase 2, a few at a time. In phase 1 they are collected and shown, but do nothing yet.
- Random drops, duplicates, relic levels, equip slots.

## Anti-goals
- No guide text on non-menu screens (a short "Relic found" pop like the gold burst is fine).
- All in-game text English. No borrowed names from other works.

## Approaches (decided)
- Acquisition: **B, fixed places** (user's pick). Rejected: random drops on kills (A), mixed (C).
- Scope: **phase 1 first** (user's pick), special effects later.
- Effects: **all collected relics apply** (user's pick).

## Where each relic comes from
| Rarity | Count | Source |
|---|---|---|
| Common | 20 | Relic chests: the 4 existing chest landmarks + 16 new ones. Shown on the map once the fog over them is revealed. Shoot through to open. |
| Rare | 10 | Hidden chests: off the main bearings, in forest/waste regions. Never drawn on the map or minimap. Visible in the world. The codex shows a one-line region hint ("Somewhere past the east forest"). |
| Epic | 5 | The 5 existing minibosses (boar_chief, yawning_knight, sand_mole, snowman_captain, yeti_bro). |
| Legendary | 5 | Wonders tree, dwarf, dragon, bones; the human castle falling. |

Owning a relic is derived from progress that is already saved (landmarksDone, wondersDone, castleFallen). No new save field.

Chests are placed so roughly a few are reachable per region, spread across the 9 regions in the order the 2-hour run reaches them.

## Common relic effects (one each, no levels)
| Relic | Effect |
|---|---|
| Steel Longsword | All hero power ×1.06 |
| Wind Dagger | Flight speed ×1.06 |
| Giant's Battleaxe | Attack width ×1.06 (mage radius too) |
| Piercing Spear | Blade keep +0.02, arrow pierce keep +0.02 |
| Hawk Eye Ring | 8% critical hits (new crit system, base ×1.5) |
| Red Fang Necklace | Critical damage +0.5 |
| Storm Gloves | Charge time ×0.94 |
| Berserker Helm | Full-charge shots power ×1.1 |
| Boots of Swiftness | Sway ×0.9 |
| Mana Bracelet | Auto-fire delay −0.15 s |
| Mage's Crystal Ball | Auto-fire shot power ×1.15 |
| Sage's Necklace | Team cooldown ×0.94 |
| Sun Pendant | Every 5th shot power ×1.5 |
| Silver Battle Cloak | Team attack power ×1.1 |
| Golden Ring | Gold ×1.06 |
| Crown of Greed | 10% of kills pay double gold |
| Merchant's Seal | Node costs ×0.95 |
| Guardian Shield | House toughness ×1.1 |
| Smith's Hammer | Cleanup (repair) time ×0.85 |
| Commander's Banner | Ally firing interval in raids ×0.92, spikes ×1.1 |

## Phase-1 epic/legendary effects
- Primordial Giant's Greatsword: the existing bones reward (all power ×1.25) moves here.
- Dwarf King's Golden Hammer: each minute in the yard gives 5% of the best single-shot gold.
- Black Knight's Helm: damage to bosses and road-blocking walls/barriers ×1.3.
- Beast King's Lance: power +3% per 1,000 m flown (×1.3 at the map edge).

## Codex screen
- New button in the right button column, key C.
- 40-slot grid grouped by rarity, rarity frame colors (common grey, rare blue, epic purple, legendary orange).
- Not found: dark silhouette + where to find it (region hint). Found: icon, name, effect.
- Legendary relics show a short story (English, 2–3 sentences): gear the heroes of the prequel used, rediscovered by today's lazy heroes.
- When a relic is found: short "Relic found" pop with the icon; the codex button gets a dot until opened.

## Icons
Codex (astra) is drawing the 40 SVGs into public/assets/relics/ with manifest.json (id, ko, en, rarity, source, file). The game uses those ids. Until a file exists, the slot shows a rarity-colored placeholder.

## Left to the builder
Exact chest coordinates and names, hint wording, lore wording, crit and Sun Pendant counting details, UI layout.

## Risks
- Commons add up to roughly +20–30% effective power and +10–15% gold, so the 2-hour balance shortens a bit. The balance bot does not aim at chests; measure after.
- Phase-2 relics show effect text that does not work yet until phase 2.
