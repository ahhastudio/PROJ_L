# Raid timer in the yard

**Status:** approved in conversation, 2026-12-23.

**Why:** nothing in the yard says when the next raid comes, so players cannot decide between buying defence and saving gold. The yard must stay lazy, so there is no clock ticking all the time.

**Approaches:** a clock that always shows numbers (exact, but makes the yard feel rushed); an alert only in the last minute (cleanest, too late to plan); **a quiet gauge that grows as the raid gets close (picked)**.

| State | When | Screen |
|---|---|---|
| calm | more than 60 s left | a goblin with a flag runs along a short road to the house under the minimap; its place is the time left, no number |
| soon | 60 s or less | the goblin runs faster beside `RAID IN 0:59`, one short horn on entering |
| now | 10 s or less | larger, red, the number pounds |
| due | time is up, shots still in the air | `RAID INCOMING!` |
| cleaning | time is up, heroes still cleaning after a lost raid | `CLEANING UP` |

- It reads the existing raid clock, which runs only in the yard and while following a shot. Intervals and difficulty do not change.
- Revenge raids (dragon, castle, wonders) stay a surprise: the gauge does not announce them.
- Hidden in raids, menus and the ending, and when no monsters are left to raid.
- Loading a save inside the last minute shows the text without the horn.
- Reduced motion: the goblin moves along the road but does not run or pound.

**Not now:** a "start the raid now" button (it would shorten the game further).
