# Raid placement depth: several of each item, two new items, hero aim

## Why

Before a raid the player places 4 heroes and 3 defense items (Pillow Cannon, Alarm Clock, Electric Fan), exactly one of each, anywhere on open ground 17–70 m from the house. That is 7 drops and the decision is over. The reference the user compared against ("Sir, We Have an Orc Problem") also has about 7 tower types, but the player places many of each and sets each tower's firing arc, so "where do I mass them, which way do they face" stays interesting for the whole game. Only that idea is borrowed; no names, shapes or numbers are copied (project rule).

The user asked for all three levers at once:
1. several copies of each defense item,
2. two more item types,
3. an aim direction per hero.

Goal: placement gives real choices (how many where, which way, how to bend the flow) while heroes stay unique characters.

## Decisions made with the user (2026-12-16)

1. **Heroes stay one each.** Only items multiply.
2. **Copies follow the item's skill level:** Lv 1–2 → 1 copy, Lv 3–4 → 2 copies, Lv 5 → 3 copies. No new tree nodes for counts.
3. **New items: Sofa Barricade and Sprinkler.**
4. **Hero aim is a keyhole:** a companion hero fires in any direction inside a small circle around them, and beyond that circle only inside the arc they face, out to full range. Shots at targets inside the arc get a bonus. (The user's answer after review showed that a pure arc would leave monsters gnawing the fence untouched: "a narrow circle around them + long range in one direction".)

## Non-goals

- Balance tuning. Numbers below are starting values in `balance.json`; the user tunes balance later (standing project decision).
- New sound effects. No new clips are recorded; the sofa and the sprinkler are silent for now.
- Phone-specific layout work. PC is the target; touch must keep working but is not polished here.
- Changing the main hero. The player still aims and fires the main hero by hand from the placed spot; the arc rule applies to companions only.
- More than these two items, item selling/loadouts, or a shared item cap.

## Anti-goals

- A player who never touches the aim handle must still get a sensible defense: default facing points away from the house, and the near circle lets front-row heroes keep shooting monsters at the fence.
- No guide text on the play screen (project rule). Every new control must explain itself by shape.
- Placement must never make a raid unwinnable or unloseable by sealing the map.

## Design

### 1. Instances

A placed thing is an **instance**: heroes keep their class id as key (`sword`), items use `<item>:<n>` with n from 0 (`pillow:0`, `pillow:1`).

- `copies(level) = level >= 5 ? 3 : level >= 3 ? 2 : level >= 1 ? 1 : 0` (exported from the sim, used by sim, UI and tree text).
- Every copy works at the item's full level power. Timers and state are per instance (each pillow cannon has its own reload, each clock its own ring/rest).
- Sim events of type `item` already carry `x, y`; they are emitted per instance. Renderers key their models by instance.
- `RaidSim.positionOf / canPlace / placeAt / layout / applyLayout` take instance keys. `placeGap` (3 m) applies between all instances.
- Default spot for a copy with no saved place: the item's existing default post for copy 0; later copies take the nearest free ground to copy 0 (existing `freeNear`).

### 2. Saved layouts

`RaidLayout` becomes `Record<string, [x, d] | [x, d, facing]>` keyed by instance key. `facing` is a bearing in radians in map space (mirrored with the map like x).

- Old saves: a bare item key (`pillow`) is read as `pillow:0`. Entries without `facing` get the default facing. Unknown keys and malformed values are dropped (as `cleanLayouts` does today).
- Copies the player does not own yet are kept in the save and ignored for spacing, the same way absent heroes are today.

### 3. Facing

Things with a facing: the four heroes (as companions), Electric Fan, Sofa Barricade. Pillow Cannon, Alarm Clock and Sprinkler have none.

- **Default facing:** straight away from the house through the instance's position (what the fan does today).
- **Heroes (companions):** `target()` considers a monster in range only if it is within `raid.aim.near` metres of the hero (any direction) or its bearing from the hero is within `raid.aim.half` of the facing. Starting values: `near = 24` m, `half = 0.9` rad (about 103° total arc). A shot at a target inside the arc (near or far) gets `raid.aim.power = 1.25` × power; a near-circle shot outside the arc gets normal power. Target choice among allowed monsters is unchanged (sword/priest nearest, archer closest to the house, mage densest).
- **Main hero:** unaffected; no arc, no bonus.
- **Fan:** the breeze cone points along its facing instead of always outward. Overlapping breezes from several fans do not multiply: a monster in any cone gets the slow once.
- **Sofa:** the facing sets which way the sofa looks; the wall runs perpendicular to it.

### 4. Sofa Barricade (`sofa`)

A low wall that bends the flow.

- Occupies a straight run of grid cells centered on its position, perpendicular to its facing. The run is snapped to the grid: horizontal or vertical only, whichever is nearer (no diagonals). Length: 3 cells (6 m) at Lv 1–2, 4 cells at Lv 3–4, 5 cells at Lv 5.
- Cells become solid for monsters (they path around it through the existing flow field).
- Hero shots and item projectiles fly over it: it does not block `shotLimit`/`covered`, and blasts do not carve it. It is marked with a new surface code so those checks can tell it from a wall.
- It lasts the whole raid and is removed when the raid ends (the grid is rebuilt per raid).
- **Placement rule:** every cell of the run must be at least 26 m from the house (inside 25 m monsters steer straight at the house and ignore walls, so a sofa there would do nothing), open ground inside the placement zone, not under another instance, and the wall must not cut the house off: after adding the cells, the monster entry band must still have a route to the house. Otherwise the drop is refused like any other bad spot. Rotating a placed sofa is refused the same way if the new run does not fit.
- Other instances cannot be placed on sofa cells.

### 5. Sprinkler (`sprinkler`)

Soaks a circle; soaked monsters take more damage from everything.

- Radius `14 + 2 × (level − 1)` m around the instance. A monster inside is wet, and stays wet for `linger = 3` s after leaving.
- Wet monsters take `1 + bonus` × damage from every source that subtracts monster hp in a raid (hero shots, priest burn, item blasts, fence spikes, relic effects). `bonus = 0.25 + 0.05 × (level − 1)`. Several sprinklers do not stack; overlapping just refreshes the timer.
- No damage of its own, no slow.

### 6. Skill tree

Two new nodes in the `item` branch, continuing the existing row after `item_fan`, `afterRaid: true`, `maxLevel: 5`, same `costGrowth` 2.75:

- `item_sofa` "Sofa Barricade", requires `item_fan`, base cost 14000.
- `item_sprinkler` "Sprinkler", requires `item_sofa`, base cost 20000.

All five item descriptions say what a level does and that Lv 3 and Lv 5 add another copy. New strings get zh-CN entries.

### 7. Placement screen

- One pad per owned instance (up to 4 heroes + 15 items). Pads of the same item look the same; no numbering.
- Dragging or tap-then-tap moves an instance exactly as today.
- **Aim handle:** every instance with a facing shows, while the placement screen is open, a ground wedge for its arc (heroes: firing arc out to their range; fan: breeze cone; sofa: the wall run itself as a bar) and a round handle at the wedge tip. Dragging the handle turns the facing toward the pointer. Mouse wheel over a pad or while dragging it turns it in 15° steps.
- The wedge for a hero is the keyhole: the near circle plus the arc out to the hero's range.
- The hover preview while dragging shows the same wedge/bar and turns red when the spot is refused.
- Every successful move or turn saves the layout immediately (as moves do today).

### 7b. Placement time

`raid.placeSeconds` goes from 20 to 45: there are up to 19 pads and 10 aim handles now. The Start button still skips the wait.

### 8. During the raid

- Companion heroes stand turned to their facing.
- New 3D props in the existing low-poly item style: a sofa per run (stretched to its length) and a sprinkler with a faint wet ground disc.
- Monsters visibly flow around sofas because the sim routes them.

## Approaches considered

- **Copies:** (a) by skill level — picked by the user: no new nodes, levels feel bigger; (b) separate "one more" nodes — five more tree nodes for little gain; (c) one shared cap across items — more choice but needs a loadout screen.
- **Aim:** (a) hard arc with a bonus — picked by the user, then refined by them into the keyhole (near circle + arc) so the fence is still defended; (b) preferred direction with fallback — safer but the choice barely matters; (c) only the fan turns — smallest change.
- **Sofa as grid cells vs. a separate obstacle list:** grid cells reuse the flow field, the cell cap and the body renderer's wall callback with no new collision code. A separate list would need its own avoidance. Grid cells picked.
- **Sofa durability:** indestructible with a no-seal rule (picked: deterministic, simple) vs. monsters gnawing it down (needs passable-at-a-cost routing in the fluid sim; deferred).
- **Aim control:** a draggable handle on the ground (picked: self-explanatory without text, works with touch) vs. right-drag or keys only (invisible without a hint).

## Left to the builder

- Exact meshes, colors and the wedge look, within the existing raid item and place-ring style.
- Internal data shapes (how instances and per-instance timers are stored), file splits, and test layout.
- How the no-seal check is computed, as long as it uses the same reachability the horde uses.
- Where the wet multiplier is applied, as long as every raid damage source listed above is covered and tested.

## Risks noted for later

- Three copies of every item at Lv 5 triples item output, and sofas can squeeze the horde through a narrow gap. Both are expected to need balance passes.
- The hard arc makes a badly aimed hero useless for that raid; if playtests show frustration, the fallback rule (approach b) is a values-only change away.
