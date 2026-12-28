# Slay From Home sound sources

The original mono excerpts in this directory are from [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) packs on OpenGameArt. The tables retain the source names and offsets for future edits. The tracks were downmixed to mono, resampled at 24 kHz, trimmed, filtered below 37 Hz, faded and level matched.

Run `python3 tools/bake-sfx.py` from the repository with NumPy and SciPy installed. The game loads its effects from `src/audio/effects.wav` and `src/audio/clips.json`. Each cue lists one or more pairs of start frame and frame count. Repeated sounds rotate through the pairs in order. The source clips and build script stay out of the runtime bundle.

## [Pop sounds](https://opengameart.org/content/pop-sounds-0)

These Sound Effects created by EZduzziteh from OpenGameArt.org. CC0 1.0.
`bubble1/2/3/6/8.wav` use the corresponding complete `pop1/2/3/6/8.wav` files,
downmixed to mono at 24 kHz with a 50 Hz high-pass and a 6.8 kHz low-pass.
The game combines them with impact textures and soft plucked notes.

## Garden and marching loops

Two original stereo recordings were generated with OpenAI Sound. The garden has a light breeze and intermittent birds. The march uses footfalls and loose wood. The game uses the processed loops in `src/audio/yard.mp3` and `src/audio/march.mp3`. Run `python3 tools/bake-ambience.py garden.wav march.wav` with the original or replacement stereo masters to filter, crossfade and encode. Source masters are outside the repository.

## One more turn in bed

`tools/home_score.py` contains the original music. The seven dry effects in `tools/sfx/home/` are rendered by `tools/home_impacts.py`. They are included so the effects bank can be rebuilt without downloading orchestral samples. Use [SynthDive](https://github.com/zaffre001/synthdive/tree/646085d287668636a51b1bff9b4af6686e0644ad) with sample libraries, NumPy, SciPy and FFmpeg for a fresh render.

```sh
export PYTHONPATH=/path/to/synthdive
python3 tools/home_impacts.py
python3 tools/bake-sfx.py
python3 tools/bake-music.py --scores /tmp/home-score
```

The music script updates both JSON indexes, all three song files and `public/audio-credits.txt`. Keep those credits in distributed builds. Only the optional score directory contains the lossless prints and the three opening studies. To compare against a previous copy of the audio directory run `python3 tools/sound-review.py /path/to/previous/src/audio /tmp/home-score`. Open `shots/sound-review/sound-review.html` locally.

## [Swishes Sound Pack](https://opengameart.org/content/swishes-sound-pack)

artisticdude

| Local clip | Original file | Start (s) |
|---|---|---:|
| swipe.wav | `swishes/swish-6.wav` | 0 |
| swing.wav | `swishes/swish-4.wav` | 0.01 |
| flick.wav | `swishes/swish-10.wav` | 0 |

## [Fantasy Weapons And Apparel Sfx Library](https://opengameart.org/content/fantasy-weapons-and-apparel-sfx-library)

Vehicle

| Local clip | Original file | Start (s) |
|---|---|---:|
| ring.wav | `sfx/sword-knife-clash-09.wav` | 0.045 |
| steel.wav | `sfx/sword-knife-clash-38.wav` | 0.01 |
| fletch.wav | `sfx/arrow-feathers-01.wav` | 0.008 |
| tension.wav | `sfx/arrow-grab-from-quiver-03.wav` | 0.47 |
| boot.wav | `sfx/boots-leather-step-01.wav` | 0.015 |
| step.wav | `sfx/boots-leather-step-04.wav` | 0.02 |

## [150 Combat Sound Effects](https://opengameart.org/content/150-combat-sound-effects)

untamedpixels

The pack’s LICENSES.txt identifies original creators by filename suffix. All selected sources are CC0 1.0.

- s02 [Kenney - Impact Sounds](https://kenney.nl/assets/impact-sounds)
- s03 [Kenney - RPG Audio](https://kenney.nl/assets/rpg-audio)
- s04 [Kenney - Sci-fi Sounds](https://kenney.nl/assets/sci-fi-sounds)
- s06 [lentikula - Basic Spell Impacts](https://lentikula.itch.io/freecc0-basic-spell-impacts-sfx)
- s07 [lentikula - Druid Spell Impacts](https://lentikula.itch.io/druid-spell-impacts)
- s08 [lentikula - Healing Spell Impacts](https://lentikula.itch.io/healing-spell-impacts)
- s09 [lentikula - Sci-Fi Weapon Shots SFX](https://lentikula.itch.io/sci-fi-weapon-shots-sfx-freecc0)

| Local clip | Original file | Start (s) |
|---|---|---:|
| slash.wav | `01_combat_melee/knife_slice2_48kHz_16bit_0.56s_d1b73212_s03.wav` | 0 |
| thud.wav | `01_combat_melee/impact_punch_heavy_000_48kHz_16bit_0.65s_8fb58ba7_s02.wav` | 0.003 |
| slam.wav | `01_combat_melee/impact_punch_heavy_002_48kHz_16bit_0.46s_565485a1_s02.wav` | 0 |
| thump.wav | `01_combat_melee/impact_punch_heavy_004_48kHz_16bit_0.54s_b437d453_s02.wav` | 0 |
| punch.wav | `01_combat_melee/impact_punch_medium_000_48kHz_16bit_0.36s_bd322da3_s02.wav` | 0 |
| knock.wav | `01_combat_melee/impact_punch_medium_003_48kHz_16bit_0.36s_a434f34d_s02.wav` | 0.009 |
| tap.wav | `01_combat_melee/impact_punch_medium_002_48kHz_16bit_0.42s_212c5895_s02.wav` | 0.01 |
| crunch.wav | `03_explosions_destruction/explosion_crunch_000_48kHz_16bit_0.78s_e875be4e_s04.wav` | 0 |
| blast.wav | `03_explosions_destruction/explosion_crunch_003_48kHz_16bit_1.55s_4b973e9c_s04.wav` | 0 |
| sub.wav | `03_explosions_destruction/low_frequency_explosion_001_48kHz_16bit_1s_a63b8c61_s04.wav` | 0.04 |
| burst.wav | `04_magic_spells/Fire Spell Impact 1_s06.wav` | 0.44 |
| flame.wav | `04_magic_spells/Fire Spell Impact 4_s06.wav` | 0.1 |
| flare.wav | `04_magic_spells/Fire Spell Impact 5_s06.wav` | 0.282 |
| bless.wav | `04_magic_spells/Healing Spell Impact 7_s08.wav` | 0.14 |
| heal.wav | `04_magic_spells/Healing Spell Impact 9_s08.wav` | 0.11 |
| grace.wav | `04_magic_spells/Healing Spell Impact 1_s08.wav` | 0.37 |
| gale.wav | `04_magic_spells/Wind Spell Impact 3_s07.wav` | 0.34 |
| wind.wav | `04_magic_spells/Wind Spell Impact 5_s07.wav` | 0.16 |
| crack.wav | `04_magic_spells/Lightning Spell Impact 1_s06.wav` | 0.36 |
| spark.wav | `04_magic_spells/Lightning Spell Impact 5_s06.wav` | 0.04 |
| thunder.wav | `04_magic_spells/Lightning Spell Impact 3_s06.wav` | 0.46 |
| surge.wav | `02_combat_ranged/Laser Beam 1_s09.wav` | 0.27 |
| rise.wav | `02_combat_ranged/Laser Beam 2_s09.wav` | 0.18 |
| earth.wav | `04_magic_spells/Earth Spell Impact 2_s07.wav` | 0.37 |
| rumble.wav | `04_magic_spells/Earth Spell Impact 3_s07.wav` | 0.24 |

## [75 Cc0 Breaking Falling Hit Sfx](https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx)

rubberduck

| Local clip | Original file | Start (s) |
|---|---|---:|
| chips.wav | `bfh1_rock_breaking_01.ogg` | 0 |
| rubble.wav | `bfh1_rock_falling_01.ogg` | 0 |
| rocks.wav | `bfh1_rock_falling_02.ogg` | 0 |
| split.wav | `bfh1_wood_breaking_03.ogg` | 0 |
| snap.wav | `bfh1_wood_breaking_04.ogg` | 0.02 |
| planks.wav | `bfh1_wood_falling_01.ogg` | 0 |
| wood.wav | `bfh1_wood_falling_02.ogg` | 0 |
| log.wav | `bfh1_wood_hit_03.ogg` | 0 |

## [80 Cc0 Creature Sfx](https://opengameart.org/content/80-cc0-creature-sfx)

rubberduck

| Local clip | Original file | Start (s) |
|---|---|---:|
| growl.wav | `monster_07.ogg` | 0.22 |
| snarl.wav | `roar_03.ogg` | 0.027 |
| grunt.wav | `monster_03.ogg` | 0.025 |
| bellow.wav | `roar_02.ogg` | 0.02 |
| cry.wav | `scream_02.ogg` | 0.019 |

## [Cc0 Deep Monster Roar](https://opengameart.org/content/cc0-deep-monster-roar)

trazzz123

| Local clip | Original file | Start (s) |
|---|---|---:|
| roar.wav | `monster_roar.wav` | 0.18 |

## [Medieval Sound Effects Weapon Textures](https://opengameart.org/content/medieval-sound-effects-weapon-textures)

Ben Jaszczak & Brian Nelson

| Local clip | Original file | Start (s) |
|---|---|---:|
| bow.wav | `English Longbow Shoot.wav` | 0.096 |
| bow2.wav | `English Longbow Shoot.wav` | 1.255 |
| twang.wav | `Scythian Recurve Shoot.wav` | 0.205 |
| whip.wav | `Katana Swing.wav` | 0.285 |
