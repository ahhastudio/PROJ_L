"""Raid sounds: the tower defence around the hero's house.

Many small enemies, seen from far above, and sounds fired many times a second. So every cue starts at
once, stays short and dry, and its takes are cut from different recordings. Everything is a recording:
artillery, mortars and ricochets from old film libraries, gas jets and torches for the flame, a mechanical
alarm clock for the bomb, and kettledrum, field drum, tubular bell and hand chimes played by people.
"""
import numpy as np
from scipy import ndimage

from studio import foley

RATE = foley.RATE

USC = 'usc_SSE_Library_'
RED = 'usc_Red_Library_'
GOLD = 'usc_GOLD_TAPE_'
BANK = 'first_bank/'
ACCESSORY = 'oga_fantasy-accessory-sfx-library/accessory/sfx/'

ARTILLERY = RED + 'Guns_Artillery/R12-07-Artillery Single Shots.flac'
POWDER = USC + 'EXPLOSIONS/EXPLMisc_Black powder explosion; slow; 3 versions_CHS_USC.flac'
BANGS = 'oga_25-cc0-bang-firework-sfx/25-CC0-bang-sfx/'
CLASH = BANK + 'weapons-apparel/sfx/sword-knife-clash-'
RICOCHET = USC + 'BULLETS/BLLTRico_Rifle ricochets_CS_USC.flac'
SPRING = USC + 'CARTOON/TOONBoing_Large spring snaps with a twang_CS_USC.flac'
RECURVE = BANK + 'medieval_textures_1/Scythian Recurve Shoot.wav'
CROSSBOW = BANK + 'medieval_textures_1/Crossbow Shoot.wav'
TESLA = 'oga_electricity-sound-effects-0/'
GAS = USC + 'FIRE/FIREGas_Igniting gas jets; trike and gas flame_CS_USC.flac'
FLARE = USC + 'FIRE/FIREWhsh_Flare whoosh_CS_USC.flac'
STEADY_FIRE = RED + 'Fire/R09-57-Steady Fire and Whoosh.flac'
TORCH = RED + 'Fire/R27-33-Torch Pulled Back and Forth.flac'
ACETYLENE = USC + 'FIRE/FIRETrch_Acetylene torch; multiple pops_CS_USC.flac'
SWISH = BANK + 'swishes/swishes/swish-'
SWORD_WHOOSH = RED + 'Weapons_Swords/R26-27-Sword Whooshes.flac'
FINGERS = 'commons_pdsounds/Finger_clicks.ogg'
TWIG = 'commons_pdsounds/Snapping_twig.ogg'
MORTAR = GOLD + '33_Explosions_and_War/G33-29-Mortar Gun.flac'
CORKS = RED + 'Foley_Props_5/R30-41-Pull Corks Out of Bottle.flac'
TOON_CORK = USC + 'CARTOON/TOONPop_Comedy cartoon cork pop_CS_USC.flac'
SLIDE = RED + 'Bells_Horns_Whistles/R21-51-Slide Whistle.flac'
SLIDE_DOWN = 'oga_slide-whistle-down/79671__joedeshon__slide-whistle-down-01.wav'
HEAVY_ARROW = BANK + 'medieval_textures_1/Scythian Recurve Heavy Arrow Passby.wav'
BREAKING = BANK + 'sfx_breaking_and_falling/bfh1_'
STICKS = RED + 'Foley_Props_1/R15-80-Wooden Sticks.flac'
WOOD_CLATTER = 'oga_68-workshop-sounds/workshop/workshop/workshop - wood clatter.wav'
LITTLE_BELLS = 'commons_pdsounds/Soothing_jingling_little_bells_ambience.ogg'
WIND = USC + 'WIND/WIND_Phoenix wind_CS_USC.flac'
TICKS = 'oga_ticking-clock/ticks/ticking clock - tick'
WINDING = 'oga_clock-wind-sounds/singlewind'
TIMER = USC + 'CLOCKS/CLOCKTick_Bomb timing device; mechanical timer_CS_USC.flac'
SMALL_BELL = RED + 'Bells_Horns_Whistles/R04-36-Small Bell.flac'
ALARM_CLOCK = USC + 'ALARMS/ALRMClok_Mechanical alarm clock ringing; two different_CS_USC.flac'
DULL_BLAST = USC + 'EXPLOSIONS/EXPLReal_Dull explosion_CS_USC.flac'
SWEETENERS = RED + 'Impacts/R29-27-Short Impact Sweeteners.flac'
STEAM = 'oga_steam-release-sounds/steam_hisses/steam hisses - Marker #'
EXTINGUISHER = USC + 'AIR/AIRBrst_Steam or fire extinguisher blasts_CS_USC.flac'
BUBBLES = 'oga_bubble-sound-effects/bubbles-single'
MOUTH_POPS = 'commons_pdsounds/Mouth_pop.ogg'


def balanced(x, crest=3.0):
    """Scale a sound so that its loudest 40 ms sits at 1. A click is set by its peak instead (crest times
    that level), or the shortest sound in a mix would decide how loud everything else may be."""
    y = foley.level(x)
    return (y * min(1, crest / np.abs(y).max())).astype(np.float32)


def rein(x, crest=3.5):
    """Ride the level down under the sharpest peaks, a millisecond or two each, as a limiter does on the
    way to tape. The game sets a take's loudness by its loudest 40 ms but can only turn it up until its
    highest peak is full, so a take with one hard click would otherwise come out quieter than the rest."""
    n = round(.0015 * RATE)
    window = np.hanning(2 * n + 1)
    for _ in range(2):
        held = ndimage.maximum_filter1d(np.abs(x).max(axis=1), 2 * n + 1)      # the gain moves before the peak does
        gain = np.minimum(1, crest * foley.loudest(x) / np.maximum(held, 1e-9))
        x = (x * np.convolve(gain, window / window.sum(), 'same')[:, None]).astype(np.float32)
    return x


def clip(source, start, seconds, semitones=0, lead=.003, threshold=-24):
    """An excerpt that begins just before its attack, optionally at another tape speed, balanced to 1.

    threshold says how near its peak the sound must come to count as the attack: raise it for a click
    that has a quiet run-up.
    """
    x = foley.take(source, start, seconds)
    if semitones:
        x = foley.speed(x, semitones)
    first = max(0, round((foley.attack(x, threshold) - lead) * RATE))
    return balanced(foley.fade(x[first:].copy(), .001, .008))


def stretch_of(source, start, seconds, points):
    """A stretch of a steady recording with its loudness drawn by hand, balanced to 1."""
    return foley.level(foley.shape(foley.take(source, start, seconds), points))


def loudest_at(x):
    """Seconds to the loudest moment of a sound, for laying a soft-edged sound on an accent."""
    n = round(.004 * RATE)
    return float(np.argmax(np.convolve((x ** 2).mean(axis=1), np.ones(n) / n, 'same'))) / RATE


def played(instrument, midi, velocity, seconds, tail=.3):
    """A note on a recorded instrument, damped by the player after seconds, balanced to 1."""
    return balanced(foley.cut(foley.note(instrument, midi, velocity, 1.0), 0, seconds, 0, tail))


def stroke(name, velocity, seconds, seed=0, tail=.05):
    """One stroke on a piece of percussion, damped after seconds, balanced to 1."""
    return balanced(foley.cut(foley.piece(name, velocity, seed), 0, seconds, 0, tail))


# ---------------------------------------------------------------- the raid is coming
def warning():
    """A kettledrum roll on low D under a field drum pressing forward; a tubular bell is struck at .38 s."""
    roll = foley.cut(foley.note('timpani_roll', 38, 118, 1.3), 0, 1.2, 0, .3)
    roll = foley.shape(foley.level(roll), [(0, .8), (.3, .95), (.4, 1), (.7, .55), (1.2, .2)])
    boom = played('timpani', 38, 122, .9, .4)
    skin = stroke('bass_drum', 118, .7, tail=.3)
    # the field drum closes its strokes up towards the bell, a little unevenly, as a drummer does
    nudge = np.random.default_rng(38)
    press, at = [], .02
    while at < .37:
        press.append((stroke('field_drum', 62 + 120 * at, .2, seed=len(press)), at + nudge.uniform(-.004, .004), -17 + 20 * at, .12))
        at += .062 - .07 * at
    press.append((stroke('field_drum', 118, .35, seed=1), .378, -7, .12))
    y = foley.stage([(roll, 0, -5), (boom, 0, -3), (skin, 0, -6), *press,
                     (played('tubular_bells', 62, 116, .86), .38, 1, -.1),
                     (played('tubular_bells', 74, 96, .86), .384, -10, .2)], 1.23, tail=.12)
    return foley.cut(foley.room(y, 'Masonic Lodge.wav', -20), 0, 1.23, 0, .14)


# ---------------------------------------------------------------- the companions' weapons
def cannon(shot, crack, steel, whump, seed):
    """An artillery piece fires: the report, a clang of barrel steel, and powder thumping low just after."""
    body = foley.decay(clip(ARTILLERY, shot, .75), 1.1, .12)
    bang = foley.decay(clip(BANGS + crack, 0, .6), .7, .05)
    bite = foley.decay(clip(CLASH + steel, 0, .5, -5), .35)
    iron = foley.decay(stroke('anvil', 112, .4, seed), .3)
    low = foley.decay(clip(POWDER, whump, .7, lead=.008), .9, .1)
    drum = stroke('bass_drum', 120, .5, seed, .25)
    y = foley.stage([(body, 0, 0), (bang, 0, -5, -.08), (bite, .002, -9, .18), (iron, .004, -12, -.15),
                     (low, .022, -2), (drum, .024, -6)], .67, tail=.1)
    return foley.cut(foley.room(y, 'Small Drum Room.wav', -20), 0, .67, 0, .1)


def ray(whine, semitones, string, spring, spark):
    """A beam: a bullet's ricochet falling in pitch, a bowstring's snap in front, a wire spring and a spark."""
    zing = foley.shape(clip(RICOCHET, whine, .5, semitones, lead=.002), [(0, 1), (.08, .85), (.2, .45), (.33, .1)])
    wire = foley.decay(foley.high(clip(SPRING, spring, .4, 4), 700), .22)
    y = foley.stage([(zing, 0, 0), (clip(*string, lead=.002), 0, -3, -.25), (wire, .004, -8, .3),
                     (foley.decay(clip(*spark), .2), .005, -7, .2)], .34, tail=.06)
    return foley.tilt(y, 4000, 3)


def fire(strike, roar, body, hiss, gust):
    """A flamethrower burst: the jet catches with a spit, the flame roars up, and hot air gusts out behind it."""
    spit = foley.decay(clip(GAS, strike, .25), .3)
    flame = foley.shape(clip(GAS, roar, .9, lead=.006), [(0, .85), (.12, 1), (.45, .8), (.7, .2), (.9, 0)])
    jet = stretch_of(STEADY_FIRE, hiss, .8, [(0, 0), (.025, .7), (.15, 1), (.45, .8), (.74, 0)])
    air = foley.swell(clip(TORCH, gust, .5, 3, lead=.05), .35)
    y = foley.stage([(spit, 0, -5, .12), (body, 0, -3), (flame, .06, 0), (jet, 0, -8), (foley.level(air), .11, -8, -.2)], .79, tail=.14)
    return foley.cut(foley.room(y, 'Chateau de Logne, Outside.wav', -17), 0, .79, 0, .14)


def fan(whoosh, swish, snap, thump):
    """A fan flicked open: a thin blade of air, sped up until it is tiny, and the snap of the ribs."""
    air = clip(SWORD_WHOOSH, whoosh, .3, 6)
    whiff = clip(SWISH + swish, 0, .2, 2)
    y = foley.stage([(air, 0, 0), (whiff, .002, -5, .15), (snap, .014, -7, -.1), (thump, .001, -10)], .17, tail=.03)
    return y


def mortar(thunk, cork, bottle, whistle, air):
    """A mortar thunk: the tube coughs like a cork leaving a bottle and the round whistles down and away."""
    tube = foley.decay(clip(MORTAR, thunk, .3, lead=.006), .5, .05)
    hollow = foley.decay(clip(ACCESSORY + bottle, 0, .4), .4)
    fall = foley.shape(whistle, [(0, 0), (.02, 1), (.2, .75), (.345, 0)])
    y = foley.stage([(tube, 0, 0), (cork, .001, -5, .1), (hollow, .003, -6, -.1),
                     (foley.level(fall), .03, -8, .15), (air, .045, -10, -.2)], .39, tail=.06)
    return y


# ---------------------------------------------------------------- what the weapons do
CLATTER_TIMES = [.0026 * i * i for i in range(12)]     # close together at first, then spreading out
CLATTER_PLACES = [-.3, .35, -.1, .2, -.4, .1, .3, -.25, 0, .4, -.15, .25]


def little_impacts():
    """Small hard things that can fall over: dice on a table, sticks, a plank, claves and a woodblock."""
    die = [foley.decay(clip(ACCESSORY + f'die-one-roll-0{i}.wav', 0, .1), .09) for i in (1, 2, 3)]
    stick = [foley.decay(clip(STICKS, at, .12), .1) for at in (1.13, 2.53)]
    plank = foley.decay(clip(WOOD_CLATTER, .28, .1), .1)
    clave = [foley.decay(stroke('claves', 70, .1, s), .08) for s in (0, 1)]
    block = [foley.decay(stroke('woodblock', 76, .1, s), .08) for s in (0, 1)]
    return die + stick + [plank] + clave + block


def swath(crunch, thump, debris, order, tunes, seed):
    """A swath of small enemies folds at once: a soft crunch and a dozen little things clattering down."""
    pool = little_impacts()
    nudge = np.random.default_rng(seed)
    rattle = []
    for i, at in enumerate(CLATTER_TIMES):
        tick = balanced(foley.speed(pool[order[i]], tunes[i]))
        rattle.append((tick, at + (nudge.uniform(0, .004) if i else 0), -4 + 20 * np.log10(1 - i / 17), CLATTER_PLACES[i]))
    y = foley.stage([(crunch, 0, 0), (thump, .012, -7), (debris, .03, -8, .2), *rattle], .5, tail=.02)
    return foley.cut(foley.room(y, 'Small Drum Room.wav', -14), 0, .44, 0, .08)


def halo():
    """A healing halo: hand chimes on D5 and A5, a glockenspiel an octave above, tiny bells and a breath of air."""
    bells = stretch_of(LITTLE_BELLS, 16.0, .8, [(0, 0), (.008, .7), (.25, 1), (.8, 0)])
    breath = foley.level(foley.high(foley.shape(foley.take(WIND, 4.0, .85), [(0, 0), (.008, .6), (.25, 1), (.85, 0)]), 600))
    y = foley.stage([(played('hand_chimes', 74, 96, .9), .025, 0, -.12), (played('hand_chimes', 81, 90, .84), .087, -2, .14),
                     (played('glock', 86, 70, .7), .025, -10, .2), (played('glock', 93, 62, .6), .087, -12, -.2),
                     (foley.high(bells, 2500), 0, -10), (breath, 0, -11)], .93, tail=.2)
    return foley.cut(foley.room(y, 'St Nicolaes Church.wav', -15), 0, .93, 0, .22)


# ---------------------------------------------------------------- the clockwork bomb
TICK_TIMES = [0, .13, .37, .48, .64, .71]              # three quick ratchet pairs
TICK_TUNES = [-3, -1.5, 0, 1.5, 3, 4.5]                # each one wound a little tighter


def clock_tick():
    """Three ratchet pairs of a clock being wound tighter and tighter; at .59 s its little bell shakes loose."""
    layers = []
    for i, (at, tune) in enumerate(zip(TICK_TIMES, TICK_TUNES)):
        tick = clip(TICKS + f'{(1, 3)[i % 2]}.wav', 0, .17, tune, threshold=-8)
        pawl = clip(WINDING + f'{(1, 2, 3)[i % 3]}.wav', 0, .16, tune, threshold=-8)
        layers += [(tick, at, (0, -2)[i % 2], (-.12, .12)[i % 2]), (pawl, at, -4, (.1, -.1)[i % 2])]
    whirr = stretch_of(TIMER, 2.1, .8, [(0, .5), (.55, 1), (.7, .6), (.8, 0)])
    bell = stretch_of(SMALL_BELL, .277, .36, [(0, 0), (.004, 1), (.22, .8), (.36, 0)])
    y = foley.stage([*layers, (whirr, 0, -17), (bell, .59, -3, .15)], .94, tail=.06)
    return y


def alarm():
    """The alarm clock goes off for good: a dull blast and a slam, chips flying, and its bell ringing twice."""
    blast = foley.decay(clip(DULL_BLAST, 0, 1.0, lead=.004), 1.1, .1)
    slam = foley.decay(clip(SWEETENERS, .68, .46), .6)
    skin = stroke('bass_drum', 124, .6, tail=.3)
    chips = clip(BREAKING + 'rock_breaking_01.ogg', 0, .45, 2)
    first = stretch_of(ALARM_CLOCK, .03, .3, [(0, 0), (.004, 1), (.19, .9), (.24, 0)])
    # the second ring is the clock's own last second: the hammer runs down and the bell dies away
    last = stretch_of(ALARM_CLOCK, 9.72, 1.05, [(0, 0), (.004, 1), (.5, .8), (1.05, .3)])
    y = foley.stage([(blast, 0, 0), (slam, 0, -4), (skin, .004, -5), (chips, .12, -9, .22),
                     (first, .13, -3, -.12), (last, .39, -4, .1)], 1.39, tail=.2)
    return foley.cut(foley.room(y, 'Nice Drum Room.wav', -20), 0, 1.39, 0, .2)


def spray():
    """A spray of bubbles: steam let out of a valve, and three bubbles popping in it."""
    hiss = foley.level(foley.low(foley.shape(foley.take(STEAM + '1.wav', 0, .5), [(0, 0), (.015, 1), (.14, .6), (.34, .25), (.5, 0)]), 9000))
    body = foley.shape(clip(EXTINGUISHER, 9.08, .45), [(0, 1), (.1, .5), (.25, .12), (.36, 0)])
    pops = [(clip(MOUTH_POPS, 2.47, .08, 3), .03, -3, -.2), (clip(MOUTH_POPS, 8.39, .09, 6), .10, -4, .2),
            (clip(MOUTH_POPS, 4.64, .08, -1), .18, -4, -.05)]
    # under two of the pops, a real bubble rising through water, laid so that its loudest moment meets the pop
    wet = [clip(BUBBLES + '1.wav', .05, .12, 5, threshold=-12), clip(BUBBLES + '2.wav', .05, .1, 2, threshold=-12)]
    y = foley.stage([(hiss, 0, -2), (body, 0, -9), *pops,
                     (wet[0], .10 - loudest_at(wet[0]), -7, .1), (wet[1], .18 - loudest_at(wet[1]), -8, -.1)], .52, tail=.08)
    return y


def cues():
    snap = lambda at: clip(FINGERS, at, .09)
    cork_a = foley.decay(clip(CORKS, 1.86, .2), .2)
    cork_b = foley.decay(clip(TOON_CORK, .1, .3), .25)
    whoosh = lambda at: foley.level(foley.swell(foley.take(HEAVY_ARROW, at, .2), .4))
    crunch = lambda name, soft: foley.decay(foley.low(clip(BREAKING + name, 0, .5), soft), .7, .08)
    flare_a = foley.decay(foley.tilt(clip(FLARE, .23, .72, lead=.004), 400, 5), .9, .1)
    flare_b = foley.stage([(foley.decay(clip(ACETYLENE, 8.42, .42, lead=.006), .5, .05), 0, -2),
                           (foley.decay(clip(TORCH, 12.25, .7, lead=.01), .9, .15), 0, -3)])
    return {
        'warning': [warning()],
        'raidCannon': [cannon(5.9, 'cannon_04.ogg', '38.wav', 8.97, 0), cannon(8.83, 'cannon_02.ogg', '01.wav', 6.23, 1)],
        'raidRay': [ray(3.605, 1, (RECURVE, .2, .1, 2), 2.81, (TESLA + 'spark.wav', .1, .23)),
                    ray(1.865, 4, (CROSSBOW, .83, .1, 0), 4.16, (TESLA + 'continuousspark.wav', 0, .2))],
        'raidFire': [fire(12.2, 13.05, flare_a, .6, 3.85), fire(12.7, 2.25, foley.level(flare_b), 2.6, 6.2)],
        'raidFan': [fan(13.92, '10.wav', snap(2.47), stroke('frame_high_muted', 70, .1)),
                    fan(10.07, '11.wav', clip(TWIG, 1.81, .12), stroke('bongo_high_muted', 70, .1))],
        'raidMortar': [mortar(2.4, cork_a, 'bottle-glass-uncork-01.wav', foley.speed(foley.take(SLIDE, 11.945, .42), -1.5), whoosh(2.22)),
                       mortar(10.91, cork_b, 'bottle-glass-uncork-03.wav', foley.speed(foley.take(SLIDE_DOWN, .29, .52), 5.5), whoosh(1.23))],
        'raidBreak': [swath(crunch('breaking_03.ogg', 5000), stroke('bongo_low', 80, .2), clip(BREAKING + 'rock_falling_02.ogg', 0, .4, 5),
                            [0, 3, 7, 5, 1, 9, 4, 6, 2, 8, 3, 0], [0, 3, -2, 5, 1, -3, 4, 2, -1, 6, 0, 3], 12),
                      swath(crunch('breaking_01.ogg', 4200), stroke('frame_low_muted', 84, .2), clip(BREAKING + 'breaking_02.ogg', 0, .4, 3),
                            [2, 8, 4, 0, 6, 9, 1, 5, 7, 3, 4, 2], [2, -1, 4, 0, 5, -2, 3, 1, 6, -3, 2, 0], 21)],
        'raidHalo': [halo()],
        'clockTick': [clock_tick()],
        'raidAlarm': [alarm()],
        'raidSpray': [spray()],
    }


def build():
    return {cue: [rein(take) for take in takes] for cue, takes in cues().items()}
