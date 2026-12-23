# Ending: from the castle barrier to home

**Status:** requested by the user 2026-12-23. The four-hero union staging stays as it is; only what follows the arrival at the Demon Castle changes. The flow stays: the union shot breaks the barrier, hits the Demon Lord, he turns to dust.

**Why:** the barrier was not visible, the throne room was a row of boxes, the hit happened inside flat yellow shapes, and the dust was the body cut into horizontal strips.

| Seconds | Shot |
|---|---|
| 0 | The flight camera carries straight on at the same angle. The shot slams into a dome of hexagons round the castle; one impact frame. |
| 0.4 | The four guardian seals light up on the dome, side by side in one row right above the point the beam is hitting. Then, one at a time (1.2, 1.8, 2.4, 2.9), a guardian leaps out of the beam, grows, crouches, and rams its own seal; the emblem itself breaks into pieces and cracks spread over the dome. The next one starts only after the seal before it is broken. At 3.3 the dome shatters and its shards fly with the camera. |
| 3.8 | Through the gate and down the nave of a gothic hall lit by the passing shot, still at the flight angle. Just before the end the guardians dive into the beam. |
| 5.2 | He catches it with both hands, slides back, grits his teeth, and gives way. Only the beam pushes here; no guardians circle it. |
| 7.2 | Inside the light it goes through his chest and bends him back. Close on his face: from the clash until he is dust both eyes stay squeezed shut like > <, never open and never just one, over gritted teeth, then a wail. He thrashes and cries out while arms, body, face and horns are torn away as dust. No cracks on his body and no thin rays in front of it. He must be in pain, not smiling, but the face stays cute: no bulging eyes, veins or twisted mouth. |
| 11.9 | A quiet hall with a hole in the wall and the dawn behind it. The crown drops, bounces, settles, and turns to dust. |
| 14.8 | A pillar of light opens the clouds, the red sky turns to dawn, the castle collapses. |
| 19 | The bedroom, unchanged. |

Changed 2026-12-23 after the user's reviews: the sneering Demon Lord shot at the barrier is gone, the camera keeps the flight angle, and his body no longer cracks.

- Everything is a function of the time since arrival (`src/ending-cinema.ts`), so skipping, slow frames and the storyboard all show the same picture for the same moment.
- The dust is about 42,000 flakes sampled from the real surface of the model. The body is erased along the same front, so a flake leaves exactly where the body disappears.
- Impact frames appear twice only, and not at all when screen shake is turned off; white flashes are weaker then.
- The version where the barrier holds (not all four guardians awake) uses the same hall.
- Ten new sounds (`tools/ending_cues.py`), baked last so every earlier sound stays bit-identical. Music rests from the moment the light takes him until home.
