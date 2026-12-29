# Where every sound effect comes from

This file is written by `python3 tools/audio-credits.py`; do not edit it by hand.

The effects and the two ambience beds are edited from 299 recordings (419 excerpts) in 96 packs. Nothing is synthesized and nothing is generated. The recordings are not in the repository: they live in the library folder described in `tools/studio/SOURCES.md`, under `sfx/`, with the licence of every folder in its `INDEX.json`.

- `tools/sfx_cues/` builds each effect; `tools/bake-sfx.py` balances them and writes `src/audio/effects.wav` and `src/audio/clips.json`.
- `tools/bake-ambience.py` writes `src/audio/yard.mp3` and `src/audio/march.mp3`.
- `tools/sfx/levels.json` holds the length and level the game expects of every take.
- `tools/sfx/sources.json` and `tools/sfx/ambience-sources.json` are the lists below as data, with the place of every excerpt in seconds.

A build stops if a recording comes from a folder whose licence is not CC0, public domain or CC BY. Credits for the CC BY recordings ship with the game in `public/audio-credits.txt`.

## Notes on the licences

- The USC folders are the USC Optical Sound Effects Library on archive.org (studio effects from the 1930s to the 1980s, given to the USC School of Cinematic Arts). Each item page states "CC0 1.0 Universal".
- The radio aporee field recordings carry the Public Domain Mark, a label chosen by the recordist rather than a CC0 waiver.
- The PDsounds.org recordings are tagged public domain on Wikimedia Commons.

## Packs

| Pack | By | Licence | Used for | Recordings |
|---|---|---|---|---|
| [12 Coin Sound Effects](https://opengameart.org/content/12-coin-sound-effects) | StarNinjas | CC0 | menus and rewards | 3 |
| [150 Combat Sound Effects](https://opengameart.org/content/150-combat-sound-effects) | untamedpixels | CC0 | hero attacks, union attacks and guardians | 6 |
| [25 CC0 bang / firework SFX](https://opengameart.org/content/25-cc0-bang-firework-sfx) | rubberduck | CC0 | raids | 2 |
| [35 wooden cracks/hits/destructions](https://opengameart.org/content/35-wooden-crackshitsdestructions) | Independent.nu | CC0 | destruction and the house | 2 |
| [40 wet towel club/pound/hit/attack sounds](https://opengameart.org/content/40-wet-towel-clubpoundhitattack-sounds) | qubodup | CC0 | hero attacks | 3 |
| [42 Snow and Gravel Footsteps](https://opengameart.org/content/42-snow-and-gravel-footsteps) | Corsica_S | CC0 | garden and marching beds | 36 |
| [5 break, crunch impacts](https://opengameart.org/content/5-break-crunch-impacts) | Independent.nu | CC0 | destruction and the house | 4 |
| [50 RPG sound effects](https://opengameart.org/content/50-rpg-sound-effects) | Kenney | CC0 | garden and marching beds | 10 |
| [68 Workshop Sounds](https://opengameart.org/content/68-workshop-sounds) | bart | CC0 | raids, garden and marching beds | 3 |
| [75 CC0 breaking / falling / hit sfx](https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx) | rubberduck | CC0 | destruction and the house, raids | 18 |
| [80 CC0 creature SFX](https://opengameart.org/content/80-cc0-creature-sfx) | rubberduck | CC0 | hero attacks | 1 |
| [80 CC0 RPG SFX](https://opengameart.org/content/80-cc0-rpg-sfx) | rubberduck | CC0 | ending, cat and bees, garden and marching beds | 5 |
| [Breaking Bottle](https://opengameart.org/content/breaking-bottle) | spookymodem | CC BY 3.0 | ending, cat and bees | 1 |
| [Bubble Sound Effects](https://opengameart.org/content/bubble-sound-effects) | BMacZero | CC0 | menus and rewards, raids | 3 |
| [Cat Purr & Meow](https://opengameart.org/content/cat-purr-meow) | Kerzoven | CC0 | ending, cat and bees | 3 |
| [Cat SFX](https://opengameart.org/content/cat-sfx) | Macro | CC BY 3.0 | ending, cat and bees | 1 |
| [Cave In](https://opengameart.org/content/cave-in) | StarNinjas | CC0 | menus and rewards | 1 |
| [Clock Wind Sounds](https://opengameart.org/content/clock-wind-sounds) | BMacZero | CC0 | raids | 3 |
| [Coin Drop](https://opengameart.org/content/coin-drop) | Vinrax | CC0 | ending, cat and bees | 1 |
| [Cork](https://opengameart.org/content/cork) | Blender Foundation | CC BY 3.0 | menus and rewards | 1 |
| [Door Lock Sounds](https://opengameart.org/content/door-lock-sounds) | Cough-E | CC0 | hero attacks | 1 |
| [Electricity Sound Effects](https://opengameart.org/content/electricity-sound-effects-0) | BMacZero | CC0 | hero attacks, raids | 2 |
| [Fantasy Accessory SFX Library](https://opengameart.org/content/fantasy-accessory-sfx-library) | Vehicle | CC0 | hero attacks, raids, ending, cat and bees | 8 |
| [Fantasy Weapons and Apparel SFX Library](https://opengameart.org/content/fantasy-weapons-and-apparel-sfx-library) | Vehicle | CC0 | hero attacks, union attacks and guardians, raids, garden and marching beds | 22 |
| [Fantozzi's Footsteps (Grass/Sand & Stone)](https://opengameart.org/content/fantozzis-footsteps-grasssand-stone) | Fantozzi | CC0 | hero attacks, garden and marching beds | 6 |
| [Footsteps Leather, Cloth, Armor](https://opengameart.org/content/footsteps-leather-cloth-armor) | HaelDB | CC0 | garden and marching beds | 12 |
| [Glass Break](https://opengameart.org/content/glass-break) | Till Behrend | CC0 | menus and rewards, ending, cat and bees | 1 |
| [GOLD TAPE 12 Animals](https://archive.org/details/GOLD_TAPE_12_Animals) | USC School of Cinematic Arts / Sunset Editorial collection | CC0 | union attacks and guardians | 2 |
| [GOLD TAPE 26 Crashes](https://archive.org/details/GOLD_TAPE_26_Crashes) | USC School of Cinematic Arts / Sunset Editorial collection | CC0 | destruction and the house, ending, cat and bees | 3 |
| [GOLD TAPE 33 Explosions and War](https://archive.org/details/GOLD_TAPE_33_Explosions_and_War) | USC School of Cinematic Arts / Sunset Editorial collection | CC0 | raids | 1 |
| [GOLD TAPE 39 Miscellaneous](https://archive.org/details/GOLD_TAPE_39_Miscellaneous) | USC School of Cinematic Arts / Sunset Editorial collection | CC0 | ending, cat and bees | 1 |
| [GOLD TAPE 46 Thunderstorm Rain](https://archive.org/details/GOLD_TAPE_46_Thunderstorm_Rain) | USC School of Cinematic Arts / Sunset Editorial collection | CC0 | union attacks and guardians | 1 |
| [GOLD TAPE 55 56 Weather-Wind](https://archive.org/details/GOLD_TAPE_55_56_Weather-Wind) | USC School of Cinematic Arts / Sunset Editorial collection | CC0 | hero attacks, ending, cat and bees | 2 |
| [Ice breaking/shattering](https://opengameart.org/content/ice-breakingshattering) | IgnasD | CC0 | menus and rewards, ending, cat and bees | 4 |
| [Impact](https://opengameart.org/content/impact) | qubodup | CC0 | hero attacks, destruction and the house | 2 |
| [Medieval sound effects - Weapon Textures](https://opengameart.org/content/medieval-sound-effects-weapon-textures) | Ben Jaszczak and Brian Nelson | CC0 | hero attacks, raids | 4 |
| [Medieval sound effects - Weapon Textures](https://opengameart.org/content/medieval-sound-effects-weapon-textures) | Ben Jaszczak and Brian Nelson | CC0 | hero attacks | 1 |
| [Muffled Distant Explosion](https://opengameart.org/content/muffled-distant-explosion) | NenadSimic | CC0 | destruction and the house | 1 |
| [Peacock scream](https://opengameart.org/content/peacock-scream) | popthebubbles4 | CC0 | ending, cat and bees | 1 |
| [Pop sounds](https://opengameart.org/content/pop-sounds-0) | EZduzziteh | CC0 | menus and rewards, hero attacks | 7 |
| [PXMV+94 Ascou, France - The Col de Pailhères elevation 2,001 m](https://archive.org/details/aporee_67458_78074) | kaoss012 | public domain | hero attacks | 1 |
| [Red Library Animals Birds](https://archive.org/details/Red_Library_Animals_Birds) | USC School of Cinematic Arts / Sunset Editorial collection | CC0 | union attacks and guardians | 1 |
| [Red Library Animals Misc](https://archive.org/details/Red_Library_Animals_Misc) | USC School of Cinematic Arts / Sunset Editorial collection | CC0 | union attacks and guardians | 1 |
| [Red Library Bells Horns Whistles](https://archive.org/details/Red_Library_Bells_Horns_Whistles) | USC School of Cinematic Arts / Sunset Editorial collection | CC0 | menus and rewards, hero attacks, raids | 3 |
| [Red Library Crashes](https://archive.org/details/Red_Library_Crashes) | USC School of Cinematic Arts / Sunset Editorial collection | CC0 | ending, cat and bees | 1 |
| [Red Library Doors](https://archive.org/details/Red_Library_Doors) | USC School of Cinematic Arts / Sunset Editorial collection | CC0 | destruction and the house | 1 |
| [Red Library Explosions](https://archive.org/details/Red_Library_Explosions) | USC School of Cinematic Arts / Sunset Editorial collection | CC0 | union attacks and guardians | 1 |
| [Red Library Fire](https://archive.org/details/Red_Library_Fire) | USC School of Cinematic Arts / Sunset Editorial collection | CC0 | union attacks and guardians, destruction and the house, raids | 3 |
| [Red Library Foley Props 1](https://archive.org/details/Red_Library_Foley_Props_1) | USC School of Cinematic Arts / Sunset Editorial collection | CC0 | raids, garden and marching beds | 1 |
| [Red Library Foley Props 3](https://archive.org/details/Red_Library_Foley_Props_3) | USC School of Cinematic Arts / Sunset Editorial collection | CC0 | hero attacks, union attacks and guardians, destruction and the house, ending, cat and bees | 2 |
| [Red Library Foley Props 4](https://archive.org/details/Red_Library_Foley_Props_4) | USC School of Cinematic Arts / Sunset Editorial collection | CC0 | hero attacks, destruction and the house | 1 |
| [Red Library Foley Props 5](https://archive.org/details/Red_Library_Foley_Props_5) | USC School of Cinematic Arts / Sunset Editorial collection | CC0 | hero attacks, raids, garden and marching beds | 2 |
| [Red Library Footsteps 4](https://archive.org/details/Red_Library_Footsteps_4) | USC School of Cinematic Arts / Sunset Editorial collection | CC0 | garden and marching beds | 2 |
| [Red Library Guns Artillery](https://archive.org/details/Red_Library_Guns_Artillery) | USC School of Cinematic Arts / Sunset Editorial collection | CC0 | raids | 1 |
| [Red Library Impacts](https://archive.org/details/Red_Library_Impacts) | USC School of Cinematic Arts / Sunset Editorial collection | CC0 | destruction and the house, raids, ending, cat and bees | 3 |
| [Red Library Voices Men 1](https://archive.org/details/Red_Library_Voices_Men_1) | USC School of Cinematic Arts / Sunset Editorial collection | CC0 | destruction and the house | 1 |
| [Red Library Weapons Swords](https://archive.org/details/Red_Library_Weapons_Swords) | USC School of Cinematic Arts / Sunset Editorial collection | CC0 | hero attacks, union attacks and guardians, raids | 3 |
| [rock_breaking](https://opengameart.org/content/rockbreaking) | Blender Foundation | CC BY 3.0 | menus and rewards | 1 |
| [RPG Sound Pack](https://opengameart.org/content/rpg-sound-pack) | artisticdude | CC0 | ending, cat and bees, garden and marching beds | 4 |
| [Różana 4, 58-351 Różana, Poland - snoring gently](https://archive.org/details/aporee_41749_47600) | zvukac | public domain | destruction and the house | 1 |
| [Slide whistle down](https://opengameart.org/content/slide-whistle-down) | Joe DeShon | CC BY 3.0 | menus and rewards, raids | 1 |
| [Spring sounds](https://opengameart.org/content/spring-sounds) | bart | CC0 | ending, cat and bees | 1 |
| [SSE Library AIR](https://archive.org/details/SSE_Library_AIR) | USC School of Cinematic Arts / Sunset Editorial collection | CC0 | union attacks and guardians, raids | 1 |
| [SSE Library ALARMS](https://archive.org/details/SSE_Library_ALARMS) | USC School of Cinematic Arts / Sunset Editorial collection | CC0 | raids | 1 |
| [SSE Library ANIMALS](https://archive.org/details/SSE_Library_ANIMALS) | USC School of Cinematic Arts / Sunset Editorial collection | CC0 | union attacks and guardians, ending, cat and bees | 3 |
| [SSE Library BELLS](https://archive.org/details/SSE_Library_BELLS) | USC School of Cinematic Arts / Sunset Editorial collection | CC0 | ending, cat and bees | 1 |
| [SSE Library BIRDS](https://archive.org/details/SSE_Library_BIRDS) | USC School of Cinematic Arts / Sunset Editorial collection | CC0 | union attacks and guardians | 1 |
| [SSE Library BULLETS](https://archive.org/details/SSE_Library_BULLETS) | USC School of Cinematic Arts / Sunset Editorial collection | CC0 | raids | 1 |
| [SSE Library CARTOON](https://archive.org/details/SSE_Library_CARTOON) | USC School of Cinematic Arts / Sunset Editorial collection | CC0 | hero attacks, raids, ending, cat and bees | 3 |
| [SSE Library CLOCKS](https://archive.org/details/SSE_Library_CLOCKS) | USC School of Cinematic Arts / Sunset Editorial collection | CC0 | raids | 1 |
| [SSE Library CREATURES](https://archive.org/details/SSE_Library_CREATURES) | USC School of Cinematic Arts / Sunset Editorial collection | CC0 | hero attacks, union attacks and guardians, ending, cat and bees | 4 |
| [SSE Library DESTRUCTION](https://archive.org/details/SSE_Library_DESTRUCTION) | USC School of Cinematic Arts / Sunset Editorial collection | CC0 | destruction and the house | 2 |
| [SSE Library DIRT SAND](https://archive.org/details/SSE_Library_DIRT_SAND) | USC School of Cinematic Arts / Sunset Editorial collection | CC0 | hero attacks, ending, cat and bees | 1 |
| [SSE Library ELECTRICITY](https://archive.org/details/SSE_Library_ELECTRICITY) | USC School of Cinematic Arts / Sunset Editorial collection | CC0 | hero attacks, ending, cat and bees | 1 |
| [SSE Library EXPLOSIONS](https://archive.org/details/SSE_Library_EXPLOSIONS) | USC School of Cinematic Arts / Sunset Editorial collection | CC0 | union attacks and guardians, destruction and the house, raids | 6 |
| [SSE Library FIRE](https://archive.org/details/SSE_Library_FIRE) | USC School of Cinematic Arts / Sunset Editorial collection | CC0 | hero attacks, union attacks and guardians, destruction and the house, raids | 4 |
| [SSE Library GLASS](https://archive.org/details/SSE_Library_GLASS) | USC School of Cinematic Arts / Sunset Editorial collection | CC0 | ending, cat and bees | 2 |
| [SSE Library ICE](https://archive.org/details/SSE_Library_ICE) | USC School of Cinematic Arts / Sunset Editorial collection | CC0 | ending, cat and bees | 2 |
| [SSE Library NATURAL DISASTER](https://archive.org/details/SSE_Library_NATURAL_DISASTER) | USC School of Cinematic Arts / Sunset Editorial collection | CC0 | union attacks and guardians, destruction and the house | 2 |
| [SSE Library ROCKS](https://archive.org/details/SSE_Library_ROCKS) | USC School of Cinematic Arts / Sunset Editorial collection | CC0 | destruction and the house | 1 |
| [SSE Library WEAPONS](https://archive.org/details/SSE_Library_WEAPONS) | USC School of Cinematic Arts / Sunset Editorial collection | CC0 | hero attacks, union attacks and guardians | 2 |
| [SSE Library WEATHER](https://archive.org/details/SSE_Library_WEATHER) | USC School of Cinematic Arts / Sunset Editorial collection | CC0 | union attacks and guardians, destruction and the house | 3 |
| [SSE Library WHISTLES](https://archive.org/details/SSE_Library_WHISTLES) | USC School of Cinematic Arts / Sunset Editorial collection | CC0 | ending, cat and bees | 1 |
| [SSE Library WIND](https://archive.org/details/SSE_Library_WIND) | USC School of Cinematic Arts / Sunset Editorial collection | CC0 | union attacks and guardians, raids, ending, cat and bees | 2 |
| [SSE Library WOOD](https://archive.org/details/SSE_Library_WOOD) | USC School of Cinematic Arts / Sunset Editorial collection | CC0 | ending, cat and bees | 1 |
| [Steam release sounds](https://opengameart.org/content/steam-release-sounds) | bart | CC0 | raids | 1 |
| [Storm Arwen 2022](https://opengameart.org/content/storm-arwen-2022) | Tsorthan Grove | CC0 | ending, cat and bees | 1 |
| [Swishes Sound Pack](https://opengameart.org/content/swishes-sound-pack) | artisticdude | CC0 | hero attacks, raids | 5 |
| [Thunder, Very Close, Rain, 01](https://opengameart.org/content/thunder-very-close-rain-01) | InspectorJ | CC BY 3.0 | union attacks and guardians | 1 |
| [Ticking clock.](https://opengameart.org/content/ticking-clock) | bart | CC0 | raids | 2 |
| [Vallée des Traouiero, 22730 Trégastel, France - Blackbirds, Evenings birds in the valley [Valley Traouïero]](https://archive.org/details/aporee_45003_51133) | Yponomeutaneko ! | public domain | ending, cat and bees | 1 |
| [Various Paper Sound Effects](https://opengameart.org/content/various-paper-sound-effects) | Luckius | CC0 | menus and rewards | 1 |
| [Wikimedia Commons: PDsounds.org recordings](https://commons.wikimedia.org/wiki/Category:PDsounds.org) | pdsounds.org contributors | public domain | menus and rewards, destruction and the house, raids, ending, cat and bees | 13 |
| [Wind Loop](https://opengameart.org/content/wind-loop) | AntumDeluge | CC BY 3.0 | union attacks and guardians | 1 |
| [Wood Wobbling & Rattling](https://opengameart.org/content/wood-wobbling-rattling) | qubodup | CC0 | garden and marching beds | 1 |
| [Île Renote, Trégastel, France - Birds and distant Sea. Meadow [Ile Renote ]](https://archive.org/details/aporee_44990_51118) | Yponomeutaneko ! | public domain | garden and marching beds | 1 |

## Recordings

### 12 Coin Sound Effects

`oga_12-coin-sound-effects/`, CC0

- `coins_-_starninjas/coin.1.ogg`
- `coins_-_starninjas/coin.5.ogg`
- `coins_-_starninjas/coin.9.ogg`

### 150 Combat Sound Effects

`first_bank/150gameeffectsounds/`, CC0

- `01_combat_melee/impact_punch_heavy_000_48kHz_16bit_0.65s_8fb58ba7_s02.wav`
- `01_combat_melee/impact_punch_heavy_002_48kHz_16bit_0.46s_565485a1_s02.wav`
- `01_combat_melee/impact_punch_heavy_004_48kHz_16bit_0.54s_b437d453_s02.wav`
- `01_combat_melee/impact_punch_medium_000_48kHz_16bit_0.36s_bd322da3_s02.wav`
- `01_combat_melee/impact_punch_medium_002_48kHz_16bit_0.42s_212c5895_s02.wav`
- `01_combat_melee/impact_punch_medium_003_48kHz_16bit_0.36s_a434f34d_s02.wav`

### 25 CC0 bang / firework SFX

`oga_25-cc0-bang-firework-sfx/`, CC0

- `25-CC0-bang-sfx/cannon_02.ogg`
- `25-CC0-bang-sfx/cannon_04.ogg`

### 35 wooden cracks/hits/destructions

`oga_35-wooden-crackshitsdestructions/`, CC0

- `independent_nu_ljudbank-wood_crack_hit_destruction/wood_impact/crack03.mp3.flac` at 0.1 s
- `independent_nu_ljudbank-wood_crack_hit_destruction/wood_impact/crack04.mp3.flac` at 0.18 s

### 40 wet towel club/pound/hit/attack sounds

`oga_40-wet-towel-clubpoundhitattack-sounds/`, CC0

- `wet_towel_on_body/wet_towel_on_body/wet_towel_on_body-01.flac`
- `wet_towel_on_body/wet_towel_on_body/wet_towel_on_body-04.flac`
- `wet_towel_on_body/wet_towel_on_body/wet_towel_on_body-06.flac`

### 42 Snow and Gravel Footsteps

`oga_42-snow-and-gravel-footsteps/`, CC0

- `corsica_s-walking_in_snow/Corsica_S-Walking_in_Snow/Corsica_S-Walking_on_snow_covered_gravel_01.flac`
- `corsica_s-walking_in_snow/Corsica_S-Walking_in_Snow/Corsica_S-Walking_on_snow_covered_gravel_02.flac`
- `corsica_s-walking_in_snow/Corsica_S-Walking_in_Snow/Corsica_S-Walking_on_snow_covered_gravel_03.flac`
- `corsica_s-walking_in_snow/Corsica_S-Walking_in_Snow/Corsica_S-Walking_on_snow_covered_gravel_04.flac`
- `corsica_s-walking_in_snow/Corsica_S-Walking_in_Snow/Corsica_S-Walking_on_snow_covered_gravel_05.flac`
- `corsica_s-walking_in_snow/Corsica_S-Walking_in_Snow/Corsica_S-Walking_on_snow_covered_gravel_06.flac`
- `corsica_s-walking_in_snow/Corsica_S-Walking_in_Snow/Corsica_S-Walking_on_snow_covered_gravel_07.flac`
- `corsica_s-walking_in_snow/Corsica_S-Walking_in_Snow/Corsica_S-Walking_on_snow_covered_gravel_08.flac`
- `corsica_s-walking_in_snow/Corsica_S-Walking_in_Snow/Corsica_S-Walking_on_snow_covered_gravel_09.flac`
- `corsica_s-walking_in_snow/Corsica_S-Walking_in_Snow/Corsica_S-Walking_on_snow_covered_gravel_12.flac`
- `corsica_s-walking_in_snow/Corsica_S-Walking_in_Snow/Corsica_S-Walking_on_snow_covered_gravel_13.flac`
- `corsica_s-walking_in_snow/Corsica_S-Walking_in_Snow/Corsica_S-Walking_on_snow_covered_gravel_14.flac`
- `corsica_s-walking_in_snow/Corsica_S-Walking_in_Snow/Corsica_S-Walking_on_snow_covered_gravel_15.flac`
- `corsica_s-walking_in_snow/Corsica_S-Walking_in_Snow/Corsica_S-Walking_on_snow_covered_gravel_16.flac`
- `corsica_s-walking_in_snow/Corsica_S-Walking_in_Snow/Corsica_S-Walking_on_snow_covered_gravel_17.flac`
- `corsica_s-walking_in_snow/Corsica_S-Walking_in_Snow/Corsica_S-Walking_on_snow_covered_gravel_18.flac`
- `corsica_s-walking_in_snow/Corsica_S-Walking_in_Snow/Corsica_S-Walking_on_snow_covered_gravel_and_ice_02.flac`
- `corsica_s-walking_in_snow/Corsica_S-Walking_in_Snow/Corsica_S-Walking_on_snow_covered_gravel_and_ice_03.flac`
- `corsica_s-walking_in_snow/Corsica_S-Walking_in_Snow/Corsica_S-Walking_on_snow_covered_gravel_and_ice_04.flac`
- `corsica_s-walking_in_snow/Corsica_S-Walking_in_Snow/Corsica_S-Walking_on_snow_covered_gravel_and_ice_06.flac`
- `corsica_s-walking_in_snow/Corsica_S-Walking_in_Snow/Corsica_S-Walking_on_snow_covered_gravel_and_ice_07.flac`
- `corsica_s-walking_in_snow/Corsica_S-Walking_in_Snow/Corsica_S-Walking_on_snow_covered_gravel_and_ice_08.flac`
- `corsica_s-walking_in_snow/Corsica_S-Walking_in_Snow/Corsica_S-Walking_on_snow_covered_gravel_and_ice_09.flac`
- `corsica_s-walking_in_snow/Corsica_S-Walking_in_Snow/Corsica_S-Walking_on_snow_covered_gravel_and_ice_11.flac`
- `corsica_s-walking_in_snow/Corsica_S-Walking_in_Snow/Corsica_S-Walking_on_snow_covered_gravel_and_ice_12.flac`
- `corsica_s-walking_in_snow/Corsica_S-Walking_in_Snow/Corsica_S-Walking_on_snow_covered_gravel_and_ice_13.flac`
- `corsica_s-walking_in_snow/Corsica_S-Walking_in_Snow/Corsica_S-Walking_on_snow_covered_gravel_and_ice_14.flac`
- `corsica_s-walking_in_snow/Corsica_S-Walking_in_Snow/Corsica_S-Walking_on_snow_covered_gravel_and_ice_15.flac`
- `corsica_s-walking_in_snow/Corsica_S-Walking_in_Snow/Corsica_S-Walking_on_snow_covered_gravel_and_ice_16.flac`
- `corsica_s-walking_in_snow/Corsica_S-Walking_in_Snow/Corsica_S-Walking_on_snow_covered_gravel_and_ice_17.flac`
- `corsica_s-walking_in_snow/Corsica_S-Walking_in_Snow/Corsica_S-Walking_on_snow_covered_gravel_and_ice_18.flac`
- `corsica_s-walking_in_snow/Corsica_S-Walking_in_Snow/Corsica_S-Walking_on_snow_covered_gravel_and_ice_19.flac`
- `corsica_s-walking_in_snow/Corsica_S-Walking_in_Snow/Corsica_S-Walking_on_snow_covered_gravel_and_ice_20.flac`
- `corsica_s-walking_in_snow/Corsica_S-Walking_in_Snow/Corsica_S-Walking_on_snow_covered_gravel_and_ice_22.flac`
- `corsica_s-walking_in_snow/Corsica_S-Walking_in_Snow/Corsica_S-Walking_on_snow_covered_gravel_and_ice_23.flac`
- `corsica_s-walking_in_snow/Corsica_S-Walking_in_Snow/Corsica_S-Walking_on_snow_covered_gravel_and_ice_24.flac`

### 5 break, crunch impacts

`oga_5-break-crunch-impacts/`, CC0

- `independent_nu_ljudbank-break_crunch_impact/impcrunch/impactcrunch01.mp3.flac`
- `independent_nu_ljudbank-break_crunch_impact/impcrunch/impactcrunch02.mp3.flac`
- `independent_nu_ljudbank-break_crunch_impact/impcrunch/impactcrunch03.mp3.flac`
- `independent_nu_ljudbank-break_crunch_impact/impcrunch/impactcrunch04.mp3.flac`

### 50 RPG sound effects

`oga_50-rpg-sound-effects/`, CC0

- `RPGsounds_Kenney/OGG/footstep00.ogg`
- `RPGsounds_Kenney/OGG/footstep01.ogg`
- `RPGsounds_Kenney/OGG/footstep02.ogg`
- `RPGsounds_Kenney/OGG/footstep03.ogg`
- `RPGsounds_Kenney/OGG/footstep04.ogg`
- `RPGsounds_Kenney/OGG/footstep05.ogg`
- `RPGsounds_Kenney/OGG/footstep06.ogg`
- `RPGsounds_Kenney/OGG/footstep07.ogg`
- `RPGsounds_Kenney/OGG/footstep08.ogg`
- `RPGsounds_Kenney/OGG/footstep09.ogg`

### 68 Workshop Sounds

`oga_68-workshop-sounds/`, CC0

- `workshop/workshop/workshop - wood clatter.wav` at 0, 0.28 s
- `workshop/workshop/workshop - wood clap 2.wav`
- `workshop/workshop/workshop - wood clap.wav`

### 75 CC0 breaking / falling / hit sfx

`first_bank/sfx_breaking_and_falling/`, CC0

- `bfh1_breaking_01.ogg`
- `bfh1_breaking_02.ogg`
- `bfh1_breaking_03.ogg`
- `bfh1_falling_05.ogg`
- `bfh1_falling_06.ogg`
- `bfh1_hit_02.ogg`
- `bfh1_hit_06.ogg`
- `bfh1_hit_07.ogg`
- `bfh1_rock_breaking_01.ogg`
- `bfh1_rock_breaking_03.ogg`
- `bfh1_rock_falling_01.ogg`
- `bfh1_rock_falling_02.ogg`
- `bfh1_wood_breaking_03.ogg`
- `bfh1_wood_falling_01.ogg`
- `bfh1_wood_falling_02.ogg`
- `bfh1_wood_hit_01.ogg`
- `bfh1_wood_hit_02.ogg`
- `bfh1_wood_hit_03.ogg`

### 80 CC0 creature SFX

`first_bank/80-CC0-creature-SFX_0/`, CC0

- `monster_03.ogg`

### 80 CC0 RPG SFX

`oga_80-cc0-rpg-sfx/`, CC0

- `80-CC0-RPG-SFX_0/item_stone_01.ogg` at 0.13 s
- `80-CC0-RPG-SFX_0/item_wood_01.ogg`
- `80-CC0-RPG-SFX_0/item_wood_02.ogg`
- `80-CC0-RPG-SFX_0/wood_03.ogg`
- `80-CC0-RPG-SFX_0/wood_05.ogg`

### Breaking Bottle

`oga_breaking-bottle/`, CC BY 3.0

- `Bottle Break.wav` at 0.27 s

### Bubble Sound Effects

`oga_bubble-sound-effects/`, CC0

- `bubbles-loop1-amp.wav`
- `bubbles-single1.wav` at 0, 0.05 s
- `bubbles-single2.wav` at 0, 0.05 s

### Cat Purr & Meow

`oga_cat-purr-meow/`, CC0

- `cat_mewfood.wav` at 0.05 s
- `cat_mewpurr.wav` at 0.02 s
- `cat_purractive_loop.wav` at 1 s

### Cat SFX

`oga_cat-sfx/`, CC BY 3.0

- `Cat 2.wav`

### Cave In

`oga_cave-in/`, CC0

- `cave_in_-_starninjas_0.ogg` at 0.2 s

### Clock Wind Sounds

`oga_clock-wind-sounds/`, CC0

- `singlewind1.wav`
- `singlewind2.wav`
- `singlewind3.wav`

### Coin Drop

`oga_coin-drop/`, CC0

- `coin_drop.flac` at 0.46 s

### Cork

`oga_cork/`, CC BY 3.0

- `cork.flac`

### Door Lock Sounds

`oga_door-lock-sounds/`, CC0

- `DoorLockSounds/DoorLockSounds/DoorLock.wav` at 0.12 s

### Electricity Sound Effects

`oga_electricity-sound-effects-0/`, CC0

- `continuousspark.wav`
- `spark.wav` at 0, 0.1 s

### Fantasy Accessory SFX Library

`oga_fantasy-accessory-sfx-library/`, CC0

- `accessory/sfx/bottle-glass-uncork-01.wav`
- `accessory/sfx/bottle-glass-uncork-03.wav`
- `accessory/sfx/bottle-glass-uncork-04.wav`
- `accessory/sfx/bottle-glass-uncork-05.wav`
- `accessory/sfx/coin-spin-fall-01.wav` at 0.78 s
- `accessory/sfx/die-one-roll-01.wav`
- `accessory/sfx/die-one-roll-02.wav`
- `accessory/sfx/die-one-roll-03.wav`

### Fantasy Weapons and Apparel SFX Library

`first_bank/weapons-apparel/`, CC0

- `sfx/arrow-feathers-01.wav`
- `sfx/arrow-feathers-02.wav`
- `sfx/arrow-feathers-03.wav`
- `sfx/belt-buckle-01.wav`
- `sfx/boots-leather-step-01.wav`
- `sfx/boots-leather-step-04.wav`
- `sfx/sword-knife-clash-01.wav`
- `sfx/sword-knife-clash-04.wav`
- `sfx/sword-knife-clash-09.wav`
- `sfx/sword-knife-clash-12.wav`
- `sfx/sword-knife-clash-17.wav`
- `sfx/sword-knife-clash-38.wav`
- `sfx/boots-leather-step-02.wav`
- `sfx/boots-leather-step-03.wav`
- `sfx/quiver-leather-squeeze-01.wav`
- `sfx/quiver-leather-squeeze-02.wav`
- `sfx/quiver-leather-squeeze-03.wav`
- `sfx/quiver-leather-squeeze-06.wav`
- `sfx/quiver-leather-squeeze-07.wav`
- `sfx/quiver-leather-squeeze-08.wav`
- `sfx/quiver-leather-squeeze-10.wav`
- `sfx/quiver-leather-squeeze-14.wav`

### Fantozzi's Footsteps (Grass/Sand & Stone)

`oga_fantozzis-footsteps-grasssand-stone/`, CC0

- `Fantozzi-footsteps/Fantozzi-footsteps/flac/Fantozzi-SandL2.flac`
- `Fantozzi-footsteps/Fantozzi-footsteps/flac/Fantozzi-SandR3.flac`
- `Fantozzi-footsteps/Fantozzi-footsteps/flac/Fantozzi-SandL1.flac`
- `Fantozzi-footsteps/Fantozzi-footsteps/flac/Fantozzi-SandL3.flac`
- `Fantozzi-footsteps/Fantozzi-footsteps/flac/Fantozzi-SandR1.flac`
- `Fantozzi-footsteps/Fantozzi-footsteps/flac/Fantozzi-SandR2.flac`

### Footsteps Leather, Cloth, Armor

`oga_footsteps-leather-cloth-armor/`, CC0

- `footsteps/footsteps/step_cloth1.ogg`
- `footsteps/footsteps/step_cloth2.ogg`
- `footsteps/footsteps/step_cloth3.ogg`
- `footsteps/footsteps/step_cloth4.ogg`
- `footsteps/footsteps/step_lth1.ogg`
- `footsteps/footsteps/step_lth2.ogg`
- `footsteps/footsteps/step_lth33.ogg`
- `footsteps/footsteps/step_lth4.ogg`
- `footsteps/footsteps/step_metal (2).ogg`
- `footsteps/footsteps/step_metal (3).ogg`
- `footsteps/footsteps/step_metal (4).ogg`
- `footsteps/footsteps/step_metal.ogg`

### Glass Break

`oga_glass-break/`, CC0

- `glass_breaking.wav`

### GOLD TAPE 12 Animals

`usc_GOLD_TAPE_12_Animals/`, CC0

- `G12-01-Alligator Growl.flac` at 2.6 s
- `G12-45-Tiger Hiss and Growl.flac` at 4.68 s

### GOLD TAPE 26 Crashes

`usc_GOLD_TAPE_26_Crashes/`, CC0

- `G26-04-Bricks Fall.flac` at 4.25 s
- `G26-07-Windows Breaking.flac` at 11.27 s
- `G26-12a-Wood Splinters.flac` at 2.8 s

### GOLD TAPE 33 Explosions and War

`usc_GOLD_TAPE_33_Explosions_and_War/`, CC0

- `G33-29-Mortar Gun.flac` at 2.4, 10.91 s

### GOLD TAPE 39 Miscellaneous

`usc_GOLD_TAPE_39_Miscellaneous/`, CC0

- `G39-24-Steam Hiss.flac` at 4.2 s

### GOLD TAPE 46 Thunderstorm Rain

`usc_GOLD_TAPE_46_Thunderstorm_Rain/`, CC0

- `G46-10-Thunderclap and Roll.flac` at 0.45 s

### GOLD TAPE 55 56 Weather-Wind

`usc_GOLD_TAPE_55_56_Weather-Wind/`, CC0

- `G55-13-Steady Wind.flac` at 41.8 s
- `G56-31-Light Outdoor Wind.flac` at 6 s

### Ice breaking/shattering

`oga_ice-breakingshattering/`, CC0

- `IceShatters_0/IceShatters/LedasLuzta.ogg`
- `IceShatters_0/IceShatters/LedasLuzta2.ogg`
- `IceShatters_0/IceShatters/LedasLuzta33.ogg`
- `IceShatters_0/IceShatters/LedasLuzta4.ogg`

### Impact

`oga_impact/`, CC0

- `qubodupImpact/qubodupImpact/qubodupImpactStone.flac`
- `qubodupImpact/qubodupImpact/qubodupImpactWood.flac`

### Medieval sound effects - Weapon Textures

`first_bank/medieval_textures_1/`, CC0

- `Crossbow Shoot.wav` at 0.83 s
- `English Longbow Shoot.wav` at 0.07, 1.2 s
- `Scythian Recurve Heavy Arrow Passby.wav` at 1.23, 2.22 s
- `Scythian Recurve Shoot.wav` at 0.18, 0.2 s

### Medieval sound effects - Weapon Textures

`first_bank/medieval_textures_2/`, CC0

- `Sabre Draw Fast.wav` at 11.66 s

### Muffled Distant Explosion

`oga_muffled-distant-explosion/`, CC0

- `NenadSimic - Muffled Distant Explosion.wav`

### Peacock scream

`oga_peacock-scream/`, CC0

- `peacockscream.flac`

### Pop sounds

`first_bank/pops/`, CC0

- `pop1.wav`
- `pop2.wav`
- `pop3.wav`
- `pop4.wav`
- `pop6.wav`
- `pop8.wav`
- `pop9.wav`

### PXMV+94 Ascou, France - The Col de Pailhères elevation 2,001 m

`aporee_67458_78074_col-de-pailheres-mountain-wind/`, public domain

- `coldePailhresvent.flac` at 35.2, 35.6, 70.4, 79.8 s

### Red Library Animals Birds

`usc_Red_Library_Animals_Birds/`, CC0

- `R30-34-Red Tailed Hawk.flac` at 7.5 s

### Red Library Animals Misc

`usc_Red_Library_Animals_Misc/`, CC0

- `R19-13-Bear Roaring.flac` at 0.25 s

### Red Library Bells Horns Whistles

`usc_Red_Library_Bells_Horns_Whistles/`, CC0

- `R04-36-Small Bell.flac` at 0.28 s
- `R12-46-Blowing Note on Cow Horn.flac` at 0, 7.12 s
- `R21-51-Slide Whistle.flac` at 11.63, 11.95 s

### Red Library Crashes

`usc_Red_Library_Crashes/`, CC0

- `R28-11-Glass Windows Break.flac` at 4.44 s

### Red Library Doors

`usc_Red_Library_Doors/`, CC0

- `R09-46-Variety of Door Knocks.flac` at 10.15 s

### Red Library Explosions

`usc_Red_Library_Explosions/`, CC0

- `R30-06-Big Crisp Explosions.flac` at 3.1 s

### Red Library Fire

`usc_Red_Library_Fire/`, CC0

- `R09-57-Steady Fire and Whoosh.flac` at 0.15, 0.3, 0.6, 2.4, 2.6 s
- `R09-73-Campfire Crackle.flac` at 0.77, 1.54, 2.42, 2.77 s
- `R27-33-Torch Pulled Back and Forth.flac` at 3.8, 3.85, 3.86, 6.08, 6.2, 12.25 s

### Red Library Foley Props 1

`usc_Red_Library_Foley_Props_1/`, CC0

- `R15-80-Wooden Sticks.flac` at 0.05, 1.11, 1.13, 1.76, 2.51, 2.53 s

### Red Library Foley Props 3

`usc_Red_Library_Foley_Props_3/`, CC0

- `R24-18-Tent or Tarp Whoosh.flac` at 4.44, 4.5, 4.68, 8.4, 8.54, 12.8 s
- `R25-12-Large Plucked Bow on Wood.flac` at 3.25, 9.63, 13.35 s

### Red Library Foley Props 4

`usc_Red_Library_Foley_Props_4/`, CC0

- `R27-08-Snap and Break Large Stick or Limb.flac` at 3.24, 3.25, 5.33, 9.63 s

### Red Library Foley Props 5

`usc_Red_Library_Foley_Props_5/`, CC0

- `R30-41-Pull Corks Out of Bottle.flac` at 1.84, 1.86, 3.5, 5.78, 7.19 s
- `R27-43-Metal Gear Rattles on Army.flac` at 2 s

### Red Library Footsteps 4

`usc_Red_Library_Footsteps_4/`, CC0

- `R16-16-Small Platoon Marching.flac` at 5.34 s
- `R27-40-March on Gravel Road.flac` at 1 s

### Red Library Guns Artillery

`usc_Red_Library_Guns_Artillery/`, CC0

- `R12-07-Artillery Single Shots.flac` at 5.9, 8.83 s

### Red Library Impacts

`usc_Red_Library_Impacts/`, CC0

- `R28-55-Thumps on Large Hollow Wooden Surface.flac` at 0.5 s
- `R28-56-Sand Bags Dropped onto Wood Floor.flac` at 6.4, 7.66 s
- `R29-27-Short Impact Sweeteners.flac` at 0.68 s

### Red Library Voices Men 1

`usc_Red_Library_Voices_Men_1/`, CC0

- `R15-52-Man Breathing In and Out.flac` at 8.26 s

### Red Library Weapons Swords

`usc_Red_Library_Weapons_Swords/`, CC0

- `R26-27-Sword Whooshes.flac` at 5.47, 8.08, 10.04, 10.07, 13.92, 16.18 s
- `R26-32-Single Sword Hits.flac` at 19.8, 30.9 s
- `R27-03-Large Sword Rings.flac` at 2.5, 2.55, 11.43, 14.2, 17.03 s

### rock_breaking

`oga_rockbreaking/`, CC BY 3.0

- `rock_breaking.flac`

### RPG Sound Pack

`oga_rpg-sound-pack/`, CC0

- `rpg_sound_pack/RPG Sound Pack/inventory/cloth-heavy.wav`
- `rpg_sound_pack/RPG Sound Pack/inventory/armor-light.wav`
- `rpg_sound_pack/RPG Sound Pack/inventory/chainmail1.wav`
- `rpg_sound_pack/RPG Sound Pack/inventory/chainmail2.wav`

### Różana 4, 58-351 Różana, Poland - snoring gently

`aporee_41749_47600_snoring-gently-in-tent/`, public domain

- `snoring.mp3` at 160.22 s

### Slide whistle down

`oga_slide-whistle-down/`, CC BY 3.0

- `79671__joedeshon__slide-whistle-down-01.wav` at 0, 0.29 s

### Spring sounds

`oga_spring-sounds/`, CC0

- `door_springs/door springs/door spring - Region #5.wav`

### SSE Library AIR

`usc_SSE_Library_AIR/`, CC0

- `AIRBrst_Steam or fire extinguisher blasts_CS_USC.flac` at 9.08, 12.7 s

### SSE Library ALARMS

`usc_SSE_Library_ALARMS/`, CC0

- `ALRMClok_Mechanical alarm clock ringing; two different_CS_USC.flac` at 0.03, 9.72 s

### SSE Library ANIMALS

`usc_SSE_Library_ANIMALS/`, CC0

- `ANMLWcat_Lion growl & snarl_CS_USC.flac` at 19.2 s
- `ANMLWcat_Lion roars & snarls 1_CS_USC.flac` at 7.8 s
- `ANMLWild_Camels grunt and call; birds in bg_CS_USC.flac` at 0.33, 6.62, 21.3 s

### SSE Library BELLS

`usc_SSE_Library_BELLS/`, CC0

- `BELLHand_Glass bell; medium size_CS_USC.flac` at 0.13 s

### SSE Library BIRDS

`usc_SSE_Library_BIRDS/`, CC0

- `BIRDPrey_Eagle squawks & calls_CS_USC.flac` at 23.9 s

### SSE Library BULLETS

`usc_SSE_Library_BULLETS/`, CC0

- `BLLTRico_Rifle ricochets_CS_USC.flac` at 1.86, 3.6 s

### SSE Library CARTOON

`usc_SSE_Library_CARTOON/`, CC0

- `TOONBoing_Large spring snaps with a twang_CS_USC.flac` at 2.8, 2.81, 4.16 s
- `TOONPop_Comedy cartoon cork pop_CS_USC.flac` at 0.05, 0.1 s
- `TOONStrch_Stretching bow or balloon_CS_USC.flac` at 0.95 s

### SSE Library CLOCKS

`usc_SSE_Library_CLOCKS/`, CC0

- `CLOCKTick_Bomb timing device; mechanical timer_CS_USC.flac` at 2.1 s

### SSE Library CREATURES

`usc_SSE_Library_CREATURES/`, CC0

- `CREADino_Large alligator growls; dinosaur or monster_CS_USC.flac` at 1.95 s
- `CREADino_Mastodon growls; dinosaur_CS_USC.flac` at 3.72 s
- `CREADrgn_Dragon spits flame_CS_USC.flac` at 0.5, 5.75, 11.4 s
- `CREAMnstr_Big Baby monster calls; closer_CS_USC.flac` at 8.28 s

### SSE Library DESTRUCTION

`usc_SSE_Library_DESTRUCTION/`, CC0

- `DESTRClpse_Wall falls down from fire damage_CS_USC.flac` at 0.1, 2.9 s
- `DESTRClpse_Wooden building collapses quickly_CS_USC.flac` at 0.06, 1.08 s

### SSE Library DIRT SAND

`usc_SSE_Library_DIRT_SAND/`, CC0

- `DIRTMvmt_Falling rock & dirt debris_CS_USC.flac` at 0.35, 0.4, 5.6, 5.75, 6.4 s

### SSE Library ELECTRICITY

`usc_SSE_Library_ELECTRICITY/`, CC0

- `ELECSprk_Tesla coil sparking and humming_CHS_USC.flac` at 3, 4.6 s

### SSE Library EXPLOSIONS

`usc_SSE_Library_EXPLOSIONS/`, CC0

- `EXPLMisc_Black powder explosion; slow; 3 versions_CHS_USC.flac` at 1.2, 3.5, 6.23, 8.9, 8.97 s
- `EXPLReal_2 small muffled explosions_CS_USC.flac`
- `EXPLReal_Dull explosion_CS_USC.flac`
- `EXPLReal_Heavy explosions; 2 takes_CS_USC.flac` at 5.15 s
- `EXPLReal_Heavy sharp explosion with reverb_CS_USC.flac`
- `EXPLReal_Large explosion with debris_CS_USC.flac`

### SSE Library FIRE

`usc_SSE_Library_FIRE/`, CC0

- `FIREBurn_Fire burning with rumble; without crackle_CS_USC.flac` at 20.6 s
- `FIREGas_Igniting gas jets; trike and gas flame_CS_USC.flac` at 2.25, 10.38, 12.2, 12.7, 13.05 s
- `FIRETrch_Acetylene torch; multiple pops_CS_USC.flac` at 1.82, 3.4, 8.4, 8.42 s
- `FIREWhsh_Flare whoosh_CS_USC.flac` at 0.2, 0.23 s

### SSE Library GLASS

`usc_SSE_Library_GLASS/`, CC0

- `GLASBrk_Small & medium glass breaking; many takes_CS_USC.flac` at 8.94, 17.38, 25.7, 30.11, 32.42, 51.77, 53.09, 59.74, 67.56, 73.69, 81.91, 85.22 s
- `GLASCrsh_Small glass breaks_CS_USC.flac` at 0.1, 2.8, 8.04 s

### SSE Library ICE

`usc_SSE_Library_ICE/`, CC0

- `ICECrsh_Cement slab falling onto ice; ice crash;_CS_USC.flac`
- `ICECrsh_Dropping large piece of ice onto cement;_CS_USC.flac` at 0.38 s

### SSE Library NATURAL DISASTER

`usc_SSE_Library_NATURAL_DISASTER/`, CC0

- `NATDAval_Boulders crashing down mountain [two speeds]_CS_USC.flac` at 12.9, 13, 22.7 s
- `NATDAval_Rocks falling_CS_USC.flac` at 11.6 s

### SSE Library ROCKS

`usc_SSE_Library_ROCKS/`, CC0

- `ROCKCrsh_Heavy stone falling onto stone_CS_USC.flac` at 0.15, 2.6, 6.6 s

### SSE Library WEAPONS

`usc_SSE_Library_WEAPONS/`, CC0

- `WEAPArro_Five arrows whoosh by_CS_USC.flac` at 0.43, 2.59, 3.68 s
- `WEAPSwrd_Hitting large object with sword_CS_USC.flac` at 3.5 s

### SSE Library WEATHER

`usc_SSE_Library_WEATHER/`, CC0

- `THUN_Thunder claps with long ring out; variation_CS_USC.flac` at 0.05 s
- `THUN_Thunderclap; strong but dull; could be explo_CS_USC.flac`
- `THUN_Thunderclap; strong; distant; could be explo_CS_USC.flac`

### SSE Library WHISTLES

`usc_SSE_Library_WHISTLES/`, CC0

- `WHSTMisc-PARTY_Snake whistle; party favor_CS_USC.flac` at 4.1 s

### SSE Library WIND

`usc_SSE_Library_WIND/`, CC0

- `WIND_Gusty desert wind_CS_USC.flac` at 13.6, 14 s
- `WIND_Phoenix wind_CS_USC.flac` at 4 s

### SSE Library WOOD

`usc_SSE_Library_WOOD/`, CC0

- `WOODImpt_Battering ram hits castle door; big wooden_CS_USC.flac` at 4.22 s

### Steam release sounds

`oga_steam-release-sounds/`, CC0

- `steam_hisses/steam hisses - Marker #1.wav`

### Storm Arwen 2022

`oga_storm-arwen-2022/`, CC0

- `storm_arwen_2022.flac` at 56 s

### Swishes Sound Pack

`first_bank/swishes/`, CC0

- `swishes/swish-10.wav`
- `swishes/swish-11.wav`
- `swishes/swish-4.wav`
- `swishes/swish-6.wav`
- `swishes/swish-9.wav`

### Thunder, Very Close, Rain, 01

`oga_thunder-very-close-rain-01/`, CC BY 3.0

- `Thunder, Very Close, Rain, 01.wav` at 1.45 s

### Ticking clock.

`oga_ticking-clock/`, CC0

- `ticks/ticking clock - tick1.wav`
- `ticks/ticking clock - tick3.wav`

### Vallée des Traouiero, 22730 Trégastel, France - Blackbirds, Evenings birds in the valley [Valley Traouïero]

`aporee_45003_51133_traouiero-blackbirds-evening/`, public domain

- `CAPSValleyTraoueroBlackbirdsEveningsbirds.flac` at 48.3 s

### Various Paper Sound Effects

`oga_various-paper-sound-effects/`, CC0

- `sounds_6/WAV/Paper Crushed - 1.wav`

### Wikimedia Commons: PDsounds.org recordings

`commons_pdsounds/`, public domain

- `Air_duster_short.ogg` at 1.5 s
- `Assorted_gravel_rock_and_stones.ogg` at 5.92, 20.93, 34.23, 40.82 s
- `Binging_glass.ogg` at 10.78, 12.77, 23.49 s
- `Deep_twang_of_loose_bow_string.ogg` at 9.26 s
- `Finger_clicks.ogg` at 2.47 s
- `Hummel_bee.ogg` at 15.39, 15.6, 19.46 s
- `Knocking_on_wood_or_door.ogg` at 0.7 s
- `Mouth_pop.ogg` at 2.45, 2.47, 4.64, 8.39 s
- `Small_pebbles_on_concrete.ogg` at 0.85 s
- `Snapping_twig.ogg` at 1.81 s
- `Soothing_jingling_little_bells_ambience.ogg` at 16 s
- `Striking_a_bell_15cm_large.ogg` at 46.28 s
- `Ting.ogg` at 0.3 s

### Wind Loop

`oga_wind-loop/`, CC BY 3.0

- `wind-01_0.flac` at 3, 8, 13, 20, 26 s

### Wood Wobbling & Rattling

`oga_wood-wobbling-rattling/`, CC0

- `qubodup-wobble/qubodup-wobble/qubodup-wobble1.wav`

### Île Renote, Trégastel, France - Birds and distant Sea. Meadow [Ile Renote ]

`aporee_44990_51118_ile-renote-meadow-birds/`, public domain

- `CAPSIleRenoteBirdsanddistantSeaMeadow.flac` at 50.4 s
