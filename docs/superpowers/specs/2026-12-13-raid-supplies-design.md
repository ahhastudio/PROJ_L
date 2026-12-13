# Raid: obstacle tuning, hero and supply placement

## Why
Raids are a homage to the wave-defense feel of "Sir, We Have an Orc Problem": a sea of monsters flows at the house, our side holds a line and blasts holes in it. With only four heroes there was little to place, so household supplies join the line. The user asked to finish the raid: tune the obstacles if they are too much, then hero and supply placement. The earlier open question (do placed supplies stay?) is settled by the recommended option: they stay and level up.

## Decisions
- **Obstacles shape movement only.** Shots of the hero, companions and supplies fly over trees, walls and ice. Before this, 77–94% of directions toward the front were blocked and the first raid took twice as long to clear.
- **Thinner groves.** Pine and maple groves get fewer trees and the central glacier one block less, so the horde still splits and bunches but jams less.
- **Nine slots instead of five posts.** Two rows in front of the house (4 at 26 m, 5 at 40 m). Heroes and supplies share them: tap one, tap another to move or swap, as today.
- **Supplies are skill-tree nodes** in the house branch, bought with gold, one of each, level 1–5:
  - **Pillow Cannon** lobs a pillow at the nearest monster in range; it bursts and pushes the crowd back.
  - **Alarm Clock** rings when monsters come close, then blasts a wide ring; rearms after a while.
  - **Electric Fan** blows a cone toward the front; monsters inside walk slowly.
- **Damage is a share of the raid's monster health**, like the spiked fence, so supplies stay useful at every raid size; levels raise the share.
- **The layout is saved** (`Progress.raidLayout`, slot per hero or supply) and reused next raid, relative to where the raid comes from.
- Placement opens when there is any companion or supply to place.
- All new numbers live in `balance.json` under `raid.items` and `raid.slots`.

## Not doing
- No new currency, no shop screen, no multiple copies of a supply.
- No changes to raid counts, health or rewards beyond the obstacle change.
