"""Bake the two beds that lie under everything else, from recordings only.

yard.mp3    The garden on a calm day. One unbroken minute of a meadow in Brittany: small birds, and the
            far-off sea as a hush of air. It runs from one lull in the birdsong to the next, so the loop
            joins where only the air is heard. The rumble of sea and wind on the microphones is filtered off.

march.mp3   A small army on a gravel road, cut the way a film editor builds a crowd. A studio's own
            39-step loop of a march on gravel is laid twice, once a side and thirteen steps apart. A small
            platoon tramps in step in the middle, and the metal gear of an army rattles along. Around them
            go ten single walkers: every footfall is a separate recorded step, and each walker has their
            own shoes, place, lateness and wandering. Loose wood, leather and mail knock a moment after
            some of the steps. It keeps the road's own 107 steps a minute and is not tied to the music.

Nothing is generated. Random numbers only choose between recordings and nudge when and how loud they
fall, and the seed is fixed, so every bake gives the same two files.

    STUDIO_LIBRARY=/path/to/library python3 tools/bake-ambience.py [--prints DIR]
"""
import argparse
import json
import subprocess
from functools import lru_cache
from pathlib import Path

import numpy as np
from scipy import signal

from studio import dsp, foley

RATE = foley.RATE
SENT = 24000                                    # the game's beds are 24 kHz stereo MP3 at 96 kbit/s
OUT = Path(__file__).resolve().parents[1] / 'src/audio'
LEVEL = {'yard': -43.1, 'march': -28.0}         # LUFS of the beds these replace: the game's mix is balanced around them

MEADOW = 'aporee_44990_51118_ile-renote-meadow-birds/CAPSIleRenoteBirdsanddistantSeaMeadow.flac'
ROAD = 'usc_Red_Library_Footsteps_4/R27-40-March on Gravel Road.flac'
PLATOON = 'usc_Red_Library_Footsteps_4/R16-16-Small Platoon Marching.flac'
GEAR = 'usc_Red_Library_Foley_Props_5/R27-43-Metal Gear Rattles on Army.flac'
SNOW = 'oga_42-snow-and-gravel-footsteps/corsica_s-walking_in_snow/Corsica_S-Walking_in_Snow/Corsica_S-Walking_on_snow_covered_gravel_'
APPAREL = 'first_bank/weapons-apparel/sfx/'
WORN = 'oga_footsteps-leather-cloth-armor/footsteps/footsteps/step_'
CRUNCH = [f'{SNOW}{i:02d}.flac' for i in range(1, 19)] + [f'{SNOW}and_ice_{i:02d}.flac' for i in range(1, 25)]
SAND = [f'oga_fantozzis-footsteps-grasssand-stone/Fantozzi-footsteps/Fantozzi-footsteps/flac/Fantozzi-Sand{s}{i}.flac'
        for s in 'LR' for i in (1, 2, 3)]
DIRT = [f'oga_50-rpg-sound-effects/RPGsounds_Kenney/OGG/footstep{i:02d}.ogg' for i in range(10)]
BOOTS = [f'{APPAREL}boots-leather-step-{i:02d}.wav' for i in range(1, 5)]
ARMOUR = [f'{WORN}metal{n}.ogg' for n in ('', ' (2)', ' (3)', ' (4)')]
HIDE = [f'{WORN}{name}.ogg' for name in ('lth1', 'lth2', 'lth33', 'lth4', 'cloth1', 'cloth2', 'cloth3', 'cloth4')]
WALKERS = [                                     # shoes, place (-1 left .. 1 right), level dB, late s, foot size in semitones
    (CRUNCH, -.80, -7, .015, 1), (ARMOUR, -.55, -6, -.030, -1.5), (DIRT, -.35, -5, .045, -1), (SAND, -.15, -7, -.060, .5),
    (BOOTS, -.05, -4, 0, 0), (HIDE, .10, -7, .070, -2), (DIRT, .30, -6, -.020, 1.5), (CRUNCH, .50, -7, .025, -.5),
    (ARMOUR, .65, -7, -.045, 1), (SAND, .80, -8, .090, -.5),
]
STICKS = 'usc_Red_Library_Foley_Props_1/R15-80-Wooden Sticks.flac'
WORKSHOP = 'oga_68-workshop-sounds/workshop/workshop/workshop - wood '
LOOSE = [                                       # what is carried: takes, share of the steps, level, places
    ([(STICKS, .05, .93), (STICKS, 1.11, .26), (STICKS, 1.76, .63), (STICKS, 2.51, .24),
      WORKSHOP + 'clatter.wav', WORKSHOP + 'clap.wav', WORKSHOP + 'clap 2.wav',
      *[f'oga_80-cc0-rpg-sfx/80-CC0-RPG-SFX_0/{name}.ogg' for name in ('item_wood_01', 'item_wood_02', 'wood_03', 'wood_05')],
      *[f'oga_wood-wobbling-rattling/qubodup-wobble/qubodup-wobble/qubodup-wobble{i}.wav' for i in (1, 2)]],
     .4, -7, (-.55, .4)),
    ([f'{APPAREL}quiver-leather-squeeze-{i:02d}.wav' for i in range(1, 16)], .3, -12, (.25,)),
    ([f'oga_rpg-sound-pack/rpg_sound_pack/RPG Sound Pack/inventory/{name}.wav'
      for name in ('chainmail1', 'chainmail2', 'armor-light')], .2, -11, (-.2,)),
]
STEPS, LOOP = 39, 21.88775                      # the gravel road is a film loop of 39 steps
BEAT = LOOP / STEPS                             # .561 s


def garden():
    # 50.4 s and 115.7 s both lie in a lull, so the 2.6 s blend fades air into air and cuts no bird.
    meadow = foley.take(MEADOW, 50.4, 65.3 + 2.6)
    return foley.seamless(foley.high(meadow, 240, order=4), 65.3, blend=2.6)


def in_step(loop):
    """Turn a loop round until its footfalls land on the beat."""
    beat = len(loop) / STEPS
    power = (foley.high(loop, 300) ** 2).mean(axis=1)
    fold = np.bincount((np.arange(len(loop)) % beat * 64 // beat).astype(int), power, 64)
    return np.roll(loop, -round(fold.argmax() / 64 * beat), axis=0)


def lay(loop, sound, at, db=0.0, pan=0.0):
    """Add a sound to a loop at seconds. What runs past the end comes round to the start."""
    y = foley.gain(foley.pan(sound, pan), db)
    loop[(round(at * RATE) + np.arange(len(y))) % len(loop)] += y


@lru_cache(maxsize=None)
def one(source, semitones=0):
    """A single short sound, trimmed and balanced. source is a path or (path, start, seconds)."""
    x = foley.take(*source) if isinstance(source, tuple) else foley.take(source)
    return foley.level(dsp.stretch(foley.tight(x), 2 ** (semitones / 12)))     # tape speed: up is faster and higher


def paced(march, seconds, blend):
    """39 steps of a march that last seconds: slowed like a tape to the length of the loop, joined and put in step."""
    return in_step(foley.level(foley.seamless(dsp.stretch(march, seconds / LOOP), LOOP, blend)))


def march():
    rng = np.random.default_rng(1066)
    road = paced(foley.high(foley.take(ROAD, 1.0, LOOP + .3), 250), LOOP, .2)   # its crunch, without the old film's hum
    platoon = paced(foley.take(PLATOON, 5.343, 21.2045 + .4), 21.2045, .12)     # both a little over half a semitone down
    gear = paced(foley.take(GEAR, 2.0, 21.061 + .4), 21.061, .12)
    mix = np.zeros_like(road)
    lay(mix, road, 0, -12, -.6)
    lay(mix, road, 13 * BEAT, -12, .6)
    lay(mix, platoon, 0, -2)
    lay(mix, gear, 0, -6, .15)

    for shoes, place, level, late, size in WALKERS:
        drift = rng.normal(0, .012, STEPS)
        drift = np.cumsum(drift - drift.mean())  # a wandering that ends where it began
        for k in range(STEPS):
            step = one(shoes[rng.integers(len(shoes))], size)
            at = k * BEAT + late + drift[k] + rng.normal(0, .012) - foley.attack(step, -6)
            lay(mix, step, at, level + rng.normal(0, 2), place)

    for takes, share, level, places in LOOSE:   # what they carry knocks a moment after the foot lands
        for place in places:
            for k in range(STEPS):
                if rng.random() < share:
                    knock = one(takes[rng.integers(len(takes))], int(rng.integers(-2, 3)))
                    lay(mix, knock, k * BEAT + rng.uniform(.02, .14), level + rng.normal(0, 2.5), place)

    mix = foley.low(foley.high(np.tile(mix, (2, 1)), 85), 2600)[len(mix):]     # heard from down the road
    return np.roll(mix, round(.15 * RATE), axis=0)                             # the file starts between two steps


def level_curve(x, seconds):
    n = round(seconds * SENT)
    return 10 * np.log10((x[:len(x) // n * n] ** 2).mean(axis=1).reshape(-1, n).mean(axis=1) + 1e-12)


def encode(path, x):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SENT), '-ac', '2', '-i', '-',
                    '-b:a', '96k', str(path)], input=x.astype('<f4').tobytes(), check=True)


def bake(name, loop, prints):
    """Set the loudness, encode the loop as the game loads it, keep a lossless print and check the join."""
    lap = RATE // 10                            # halve the rate as a ring: the filter hears the end before the start
    sent = signal.resample_poly(np.concatenate([loop[-lap:], loop, loop[:lap]]), 1, 2, axis=0)[lap // 2:][:len(loop) // 2]
    level = dsp.db(LEVEL[name] - dsp.loudness(sent, SENT)['lufs'])
    sent, path = sent * level, OUT / f'{name}.mp3'
    if prints:
        dsp.write_wav(prints / f'ambience-{name}.wav', loop * level, RATE, bits=24)
    encode(path, sent)                          # the encoder turns everything down about half a decibel,
    lost = LEVEL[name] - dsp.loudness(dsp.read(path, SENT), SENT)['lufs']
    encode(path, sent * dsp.db(lost))           # so it is given that much more

    heard = dsp.read(path, SENT)                # FFmpeg drops the encoder's padding, as the browser does
    loud = dsp.loudness(heard, SENT)
    inside = np.percentile(np.abs(np.diff(heard, axis=0)).max(axis=1), 99.9)
    edge = round(.05 * SENT)
    rms = lambda x: 20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-9)
    fine, wide = level_curve(heard, .05), level_curve(heard, .4)
    print(f"{name}.mp3  {len(heard) / SENT:.3f} s  {path.stat().st_size / 1000:.0f} kB  {loud['lufs']:.1f} LUFS"
          f" (wanted {LEVEL[name]})  peak {loud['peak_db']:.1f} dBFS")
    print(f'  join: {len(heard)} frames decoded of {len(sent)} sent;'
          f' step across the join {np.abs(heard[0] - heard[-1]).max():.5f}, steps inside reach {inside:.5f};'
          f' level {rms(heard[:edge]) - rms(heard[-edge:]):+.1f} dB across it ({rms(sent[:edge]) - rms(sent[-edge:]):+.1f} before encoding);'
          f' coding error {rms((heard - sent)[:edge]) - rms(sent[:edge]):.0f} dB after and'
          f' {rms((heard - sent)[-edge:]) - rms(sent[-edge:]):.0f} dB before it, {rms(heard - sent) - rms(sent):.0f} dB overall')
    print(f'  loudest 50 ms {fine.max() - np.median(fine):+.1f} dB and quietest 0.4 s {wide.min() - np.median(wide):+.1f} dB against the usual level;'
          f' left against right {rms(heard[:, 0]) - rms(heard[:, 1]):+.1f} dB')
    assert len(heard) == len(sent) and abs(loud['lufs'] - LEVEL[name]) < .3 and loud['peak_db'] < -1


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    parser.add_argument('--prints', type=Path, help='also keep each loop as a lossless WAV here')
    args = parser.parse_args()
    bake('yard', garden(), args.prints)
    bake('march', march(), args.prints)
    (Path(__file__).parent / 'sfx/ambience-sources.json').write_text(
        json.dumps(foley.manifest({'ambience': list(foley.used.values())}), indent=1, ensure_ascii=False) + '\n')
