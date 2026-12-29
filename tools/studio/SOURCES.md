# The recording studio behind the game's sound

Everything the game plays is made from recordings: the music is performed on sampled acoustic instruments,
the effects are cut from recordings of real things. Nothing is synthesized and no generated audio is used.
This folder holds the tools; the recordings themselves are too large for the repository and live in a
library folder beside it.

    STUDIO_LIBRARY=/path/to/library python3 tools/bake-music.py      # the three song files and their indexes
    STUDIO_LIBRARY=/path/to/library python3 tools/bake-sfx.py        # effects.wav and clips.json
    STUDIO_LIBRARY=/path/to/library python3 tools/bake-ambience.py   # the garden and marching beds
    python3 tools/audio-credits.py                                   # public/audio-credits.txt and tools/sfx/README.md
    python3 tools/sound-review.py                                    # the page that compares old and new

Without `STUDIO_LIBRARY` the tools look in `.studio-library/` at the root of the repository (ignored by git).
They need Python with NumPy and SciPy, and FFmpeg on the path.

## What is in the library

| Folder | What | Licence | From |
|---|---|---|---|
| `VSCO-2-CE/` | Versilian Studios Chamber Orchestra 2, Community Edition: strings, woodwind, brass, timpani, percussion | CC0 1.0 | https://github.com/sgossner/VSCO-2-CE |
| `VSCO-2-CE/sfz/` | key maps for the above (the `.sfz` files of the same project's SFZ branch, copied into the checkout) | CC0 1.0 | https://github.com/sgossner/VSCO-2-CE/tree/SFZ |
| `VCSL/` | Versilian Community Sample Library: marimba, vibraphone, glockenspiel, xylophone, harps, kalimba, hand chimes, recorders, hand percussion | CC0 1.0 | https://github.com/sgossner/VCSL |
| `spanish-classical-guitar/` | FreePats Spanish classical guitar | CC0 1.0 | https://github.com/freepats/spanish-classical-guitar |
| `karoryfer.meatbass/` | Karoryfer Meatbass: plucked upright bass | CC0 1.0 | https://github.com/sfzinstruments/karoryfer.meatbass |
| `rooms/` | Voxengo impulse responses: the halls and rooms the players are placed in | free to use, also commercially; the files may not be redistributed, so they stay out of the repository | https://www.voxengo.com/impulses/ |
| `sfx/` | the collected effect recordings (about 220 folders), with `INDEX.json` (licence of every folder) and `SOURCES.md` | CC0, public domain or CC BY, folder by folder | OpenGameArt, the USC Optical Sound Effects Library and radio aporee on archive.org, Wikimedia Commons |
| `_measured/` | a cache written by the tools: the pitch, start and level measured for every recording | | |

The room impulses are computed models of halls (made with Voxengo Impulse Modeler), not measurements of
buildings. They add space to the recordings and make no sound of their own.

Only `VCSL` needs the folders listed in `players.py` (`VCSL` at the top); the rest are used whole.
Folders of `sfx/` marked `UNCONFIRMED` in its `INDEX.json` are never used.

## The tools

- `sfz.py` reads instrument maps and measures every recording (where the note starts, its true pitch, its
  level), so that notes speak on time, in tune and evenly whatever the state of the library.
- `players.py` names the instruments: `get('marimba')`, `kit('snare', 'crash')`.
- `perform.py` plays a score the way people do: phrases breathe, players drift a few milliseconds and never
  hit twice alike, chords are rolled, winds slur, sustained notes swell. `verify` then listens back to the
  recording and measures whether each part is in tune and on time.
- `dsp.py` is the mixing desk: filters, compression, limiting, loudness, room convolution, file reading.
- `qa.py` checks a finished file: clipping, clicks, silence, balance, loop seam.
- `foley.py` is the effects editing room: cut, change speed, shape, filter, layer, place in a room. It can
  only work on recordings.

`tools/home_score.py` is the score and `tools/sfx_cues/` holds one module per family of effects.
`tools/sfx/README.md` lists every recording the effects and beds use and where it came from; it and the
credits that ship with the game are written by `tools/audio-credits.py` from the lists the bakes leave in
`tools/sfx/`.

## Rules

- Recordings only. No oscillators, no noise generators, no generated or AI audio.
- CC0, public domain or CC BY sources only. CC BY credits go in `public/audio-credits.txt`, which ships
  with the game.
- Loudness is set once, at the end: music to a LUFS target per cue (`CUES` in `bake-music.py`), effects to
  the level the game mixes each cue at (`tools/sfx/levels.json`).
