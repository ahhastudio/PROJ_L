# World map with fog of war — short design

## Intent

A full-screen world map shows where the landmarks, treasure chests, minibosses and barriers are. The map starts hidden and is revealed by attacking. Each shot paints its own flight path onto the map. This gives the player a reason to aim far and in new directions. It also tells them where to aim next.

## Goals

- **Full-screen map.** It opens from:
  - a click on the minimap;
  - the M key;
  - a small map button on the HUD.

  M or Esc closes it.
- **Fog.**
  - At the start only the front yard (radius 200 m) is visible.
  - The whole human kingdom sector (south, 135°–225°, out to the map edge) is also visible from the start.
  - Everything else is fogged.
- **Reveal by flight path.**
  - Every projectile clears a band along the path it actually flew. The band is wider for union (team) skills.
  - Clearing happens in the same frame the projectile passes, in runs and from companion shots. Raids do not reveal: their shots stay near the house, and revealed cells stay revealed forever.
- **What the map shows in revealed areas:**
  - sector land colors and names;
  - zone names;
  - chests and minibosses, with already-taken ones shown with an X;
  - wonders (world tree, dwarf hall, dragon, giant bones);
  - the human castle;
  - revealed arcs of the gatekeeper rings (200/1500/4000/7500 m) and of the demon barrier (9900 m);
  - the demon castle;
  - the best distance reached;
  - the current aim direction (arrow).
- **The minimap uses the same fog.** Today it shows all chests and minibosses from the start; that changes.
- **Persistence.** Revealed cells are saved with progress. Old saves load with only the default visible areas revealed.
- **Look.** It matches the minimap's ink-comic style. Fog is hatched paper.
- **Text.** All on-map text is in English. There is no guide or help text.

## Non-goals

- No map interaction beyond looking: no picking targets and no travel.
- No zoom or pan in the first version. The whole 10,000 m disc fits on screen, using the minimap's distance compression.

## Approaches

| Approach | Verdict |
| --- | --- |
| **Polar grid (chosen).** Bins of bearing × distance around the house, each revealed or not. | Fixed save size and cheap to draw and query. |
| Store each shot's path segments and redraw them. | Rejected: storage grows without limit as runs pile up. |

Separately, the user chose the reveal style: **paint the flight path**. The alternative, where only objects pop in when a shot passes near them, was rejected.

## Left to the builder

- Grid resolution and band width. Pick values that look like a painted trail at full-map size and keep the save small.
- Exact map button placement.
- Fog hatch rendering details.
