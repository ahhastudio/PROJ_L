# Buff Box ("Pillow Drop") Design

2026-12-23 · approved 2026-12-23 · base `origin/main`

**[Decided]** = the user said so. **[Call]** = filled in while designing; the user can overturn it.

## Intent
Relic chests are one-time treasures and run out. The buff box keeps coming, so the yard always has something to look up at: a short, skilful moment (shoot it out of the air) that starts a burst of power for the whole party.

## Goals
- Opening the box is always worth it. **[Decided]**
- Shooting it in the air is much better than opening it on the ground. **[Decided]**
- In the air it plays like a shooter: what is under the crosshair is hit at once, with no travel time. **[Decided]**
- It feels different from the priest's blessing: whole party, short frenzy. **[Decided]**

## Non-goals
- The new look of relic chests. That is a separate piece of work after this one, starting from pictures to choose from. **[Call]**
- Several box types, upgrades for the box, boxes in raids.

## Anti-goals
- A box the player cannot reach, or misses because the camera was elsewhere.
- Making the priest pointless, or cutting the roughly 3 hour first clear by a lot.

## Approaches
| | Trade-off |
|---|---|
| A. Lands in front of the yard | Always visible and reachable, but passive |
| B. Appears far out in the field | Exploration, but early shots die in the crowd before reaching it |
| C. Flies across the sky | Fun to hit, but a miss is a loss |
| **Picked: A + C** | The user's idea. It flies in (skill, big reward) and lands near the house if missed (safe, smaller reward) |

## Behaviour
1. **Arrival.** One box at a time. **[Decided: one at a time]** It glides in under a pillow parachute from about 120 m out and 35 m up, within 35° of where the player is looking, swaying a little, and lands 30-40 m from the house after about 12 s (measured: with a full yard of goblins a new player's tap often dies at 18-40 m, a full charge always gets past 50 m). A sound announces it, and an arrow at the screen edge points to it when it is out of view. **[Call]**
2. **In the air.** When the player releases a shot, short or charged, with the box under the crosshair, it bursts at once. That shot does not also fly off, so the camera stays in the yard. The hit area is generous and does not shrink with distance. The crosshair changes when it is on the box. A miss is an ordinary shot. **[Call, from the decided instant hit]**
3. **On the ground.** It stays until opened. Any shot the player fires opens it on contact; it has no health. **[Decided: any player attack]** Shots hit it in the normal way, with travel time.
4. **Who can open it.** Only the player. Auto-fire and companions pass through. **[Decided]** Charged shots, team attacks and a priest lead all count. **[Call]**
5. **Clock.** The box flies only while the player is in the yard, so it never lands unseen. The wait for the next one also runs while following a shot (otherwise a player who charges every shot would see a box only every 25 minutes or so). Raids, menus and the map stop both. **[Call]**
6. **Next box.** 3 minutes after the last one was opened; the first comes 90 s into a session. **[Call]**

## The buff
Whole party, 60 s. **[Decided]** It multiplies with the priest's blessing. **[Call]**

| | Power | Range | Speed |
|---|---:|---:|---:|
| Opened on the ground | ×1.5 | ×1.2 | ×1.2 |
| **Shot in the air** | **×3** | **×1.5** | **×1.5** |
| Priest's blessing, for comparison (one hero, 12 s) | ×1.3 | ×1.15 | ×1.15 |

- Speed means charge time, auto-fire delay and companion attack rate.
- The clock stops during raids **[Decided]** and the buff does not apply there, so raid balance stays about placement. **[Call]**
- Not saved, like blessings. **[Call]**
- Numbers are starting values in `balance.json`. Measure the first-clear time with the balance bot before and after, and lower the numbers if it falls by more than about 10%. **[Call]**

## Look and sound
- A fat, bright gift box hanging from a pillow, readable against the sky and unlike a wooden chest.
- Air hit: a big bang with confetti and feathers raining down. **[Decided]** Ground: a smaller pop.
- A bright tracer joins the hero and the box on an air hit, so the instant shot can be seen. **[Call]**
- Heroes show the buff themselves: a burst when it starts and an aura while it lasts, unlike the priest's ring. **[Decided: hero effects]** The HUD shows the time left; the last seconds blink.
- New sounds in the style of the relic cues: arrival, air hit (a jackpot), ground open, buff ending.
- On-screen text is English, with the existing translations filled in.

## Left to the builder
- Rules (flight path, hit tests, clocks, buff maths) go in a pure module under `src/sim` with tests; drawing, HUD and sound stay outside it.
- Exact model, colours, effect timing and hit radius, checked with screenshots.
