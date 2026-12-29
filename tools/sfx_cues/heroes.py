"""The heroes' own sounds: their steps, the charge and the flight, the four attacks and what they do to a monster.

Everything is cut from recordings: studio sword, bow and fire takes from the USC optical library, foley packs
from OpenGameArt, a wind from a mountain pass, and notes struck on recorded chimes, bars and drums. Nothing
is generated. The offsets were found by measuring the files (foley.events), not by ear.
"""
import numpy as np

from studio import foley
from studio.foley import (cut, decay, fade, high, level, low, note, pan, piece, room, shape, speed, stage, swell,
                          take, tight, tilt)

RATE = foley.RATE

# first_bank: the CC0 packs behind the earlier bank
APPAREL = 'first_bank/weapons-apparel/sfx/'
SWISHES = 'first_bank/swishes/swishes/'
BOWS = 'first_bank/medieval_textures_1/'
BLADES = 'first_bank/medieval_textures_2/'
PUNCHES = 'first_bank/150gameeffectsounds/01_combat_melee/'
POPS = 'first_bank/pops/'
CREATURES = 'first_bank/80-CC0-creature-SFX_0/'
# USC optical sound effects library (studio recordings, mono)
SWORD_AIR = 'usc_Red_Library_Weapons_Swords/R26-27-Sword Whooshes.flac'
SWORD_RING = 'usc_Red_Library_Weapons_Swords/R27-03-Large Sword Rings.flac'
BOW_PLUCK = 'usc_Red_Library_Foley_Props_3/R25-12-Large Plucked Bow on Wood.flac'
ARROWS_BY = 'usc_SSE_Library_WEAPONS/WEAPArro_Five arrows whoosh by_CS_USC.flac'
FLAME = 'usc_SSE_Library_CREATURES/CREADrgn_Dragon spits flame_CS_USC.flac'
TORCH_POPS = 'usc_SSE_Library_FIRE/FIRETrch_Acetylene torch; multiple pops_CS_USC.flac'
FIRE_RUMBLE = 'usc_SSE_Library_FIRE/FIREBurn_Fire burning with rumble; without crackle_CS_USC.flac'
STICKS = 'usc_Red_Library_Foley_Props_4/R27-08-Snap and Break Large Stick or Limb.flac'
CORKS = 'usc_Red_Library_Foley_Props_5/R30-41-Pull Corks Out of Bottle.flac'
TOON_CORK = 'usc_SSE_Library_CARTOON/TOONPop_Comedy cartoon cork pop_CS_USC.flac'
SLIDE_WHISTLE = 'usc_Red_Library_Bells_Horns_Whistles/R21-51-Slide Whistle.flac'
TARP = 'usc_Red_Library_Foley_Props_3/R24-18-Tent or Tarp Whoosh.flac'
WIND = 'usc_GOLD_TAPE_55_56_Weather-Wind/G55-13-Steady Wind.flac'
TESLA = 'usc_SSE_Library_ELECTRICITY/ELECSprk_Tesla coil sparking and humming_CHS_USC.flac'
DEBRIS = 'usc_SSE_Library_DIRT_SAND/DIRTMvmt_Falling rock & dirt debris_CS_USC.flac'
# field recording and OpenGameArt packs
PASS_WIND = 'aporee_67458_78074_col-de-pailheres-mountain-wind/coldePailhresvent.flac'
SAND = 'oga_fantozzis-footsteps-grasssand-stone/Fantozzi-footsteps/Fantozzi-footsteps/flac/'
TOWEL = 'oga_40-wet-towel-clubpoundhitattack-sounds/wet_towel_on_body/wet_towel_on_body/'
BOTTLE = 'oga_fantasy-accessory-sfx-library/accessory/sfx/'
DOOR_LOCK = 'oga_door-lock-sounds/DoorLockSounds/DoorLockSounds/DoorLock.wav'
WOOD_KNOCK = 'oga_impact/qubodupImpact/qubodupImpact/qubodupImpactWood.flac'
SPARK = 'oga_electricity-sound-effects-0/spark.wav'

YARD = 'Chateau de Logne, Outside.wav'      # an open courtyard: the heroes stand outdoors
CHURCH = 'St Nicolaes Church.wav'


def clip(source, start=0.0, seconds=None, onset_db=-40):
    """One sound out of a recording, cut to where it begins, at a known loudness."""
    return level(tight(take(source, start, seconds), threshold_db=onset_db))


def outdoors(x, seconds, wet_db=-21, tail=.04):
    """The dry edit set in the open air, trimmed back to its length."""
    return cut(room(x, YARD, wet_db), 0, seconds, head=0, tail=tail)


def tame(x, crest=3.4):
    """Hold the sharpest peaks down, as a limiter on the desk would, so a snappy take is not left quieter than the rest.

    The bank sets every take to one loudness but will not let a peak clip, so a take that is all peak ends up soft.
    """
    for _ in range(4):
        if np.abs(x).max() <= (crest + .2) * foley.loudest(x):
            break
        x = foley.dsp.limit(x, RATE, ceiling=crest * foley.loudest(x), lookahead=.002, release=.03)
    return x


def struck(instrument, midi, velocity=80, ring=1.6):
    """A note on a recorded chime or bar, left to ring for a while and then let go."""
    return level(decay(note(instrument, midi, velocity)[:round(2.2 * RATE)], ring, after=.05))


def chime(source, shift=0, velocity=82, ring=1.5):
    """A hand chime. Each chime was recorded once, so a second and a third ringer are the neighbouring chimes
    played at tape speed: chime(72, 2) is the C chime sounding D."""
    x = note('hand_chimes', source, velocity)[:round(2.6 * RATE)]
    return level(decay(speed(x, shift) if shift else x, ring, after=.05))


def stroke(name, velocity, which):
    """One stroke on a drum, naming which of its recorded strokes is used."""
    return level(piece(name, velocity, take=which))


def loop(x, seconds, blend=.25, hop=.004):
    """A seamless loop, cut where the end of the recording runs most naturally into its start."""
    n, k, step = round(seconds * RATE), round(blend * RATE), round(hop * RATE)
    mono = x.mean(axis=1)
    best, where = -2.0, 0
    for a in range(0, len(x) - n - k, step):
        head, tail = mono[a:a + k], mono[a + n:a + n + k]
        match = float((head * tail).sum() / (np.sqrt((head ** 2).sum() * (tail ** 2).sum()) + 1e-12))
        if match > best:
            best, where = match, a
    return foley.seamless(x[where:], seconds, blend)


def even(x, window=.08):
    """Level a finished loop all the way round, so that it does not pulse once per turn."""
    n = len(x)
    return foley.steady(np.tile(x, (3, 1)), window, floor_db=-4, ceiling_db=4)[n:2 * n]


# ---------------------------------------------------------------- walking
# step: a leather boot comes down on the garden path. The soft heel of the boot, a little grit under the sole.
def step(boot, grit, side):
    heel = decay(clip(APPAREL + boot), .32, after=.03)
    path = low(high(clip(SAND + grit), 500), 6000)
    return stage([(heel, 0, 0), (path, .006, -13, side)], seconds=.21)


# ---------------------------------------------------------------- the two beds
# charge (loop): the held charge. Cellos shivering on D and A, an electric hum above, a furnace rumble below.
# The game raises the playback speed as the charge fills, so the chord climbs with it.
def charge():
    d = level(loop(note('cellos_trem', 38, 78, 6.0)[round(1.2 * RATE):round(4.6 * RATE)], 1.0, .3))
    a = level(loop(note('cellos_trem', 45, 70, 6.0)[round(1.2 * RATE):round(4.6 * RATE)], 1.0, .3))
    # a Tesla coil hums on the mains (240 and 360 Hz); a tape slowed by a semitone and a half brings that to A and E
    hum = level(loop(low(speed(take(TESLA, 4.6, 3.2), -1.5), 1800), 1.0, .3))
    furnace = level(loop(low(high(foley.steady(take(FIRE_RUMBLE, 20.6, 3.0), .2), 45), 260), 1.0, .3))
    bed = d + a * foley.dsp.db(-5) + pan(hum, .25) * foley.dsp.db(-15) + furnace * foley.dsp.db(-7)
    return even(bed)


# flight (loop): air rushing past. A steady studio wind in the middle, a mountain-pass wind around it.
def flight():
    body = level(loop(tilt(high(foley.steady(take(WIND, 41.8, 2.6)), 60), 3500, -5), 1.4, .35))
    around = level(loop(high(foley.steady(take(PASS_WIND, 35.2, 2.6)), 90), 1.4, .35))
    return even(body + around * foley.dsp.db(-5), .12)


# ---------------------------------------------------------------- the four attacks
# sword: a swing. The blade whips through the air and its steel rings on after it.
def sword(whoosh, weight, ring, clash, side):
    air = clip(SWORD_AIR, *whoosh, onset_db=-20)                    # a real sword swung past the microphone
    body = level(low(speed(clip(SWISHES + weight, onset_db=-20), -3), 2500))     # the heavier push of air under it
    steel = decay(clip(SWORD_RING, *ring, onset_db=-30), .55, after=.04)
    tick = cut(clip(APPAREL + clash, onset_db=-30), 0, .09)             # a touch of steel on steel
    mix = stage([(air, 0, 0), (body, .004, -6), (tick, .042, -15, -side), (steel, .034, -11, side)], seconds=.6)
    return outdoors(mix, .52)


# archer: a bow let go. The string snaps home with a twang, the arrow hisses away, its feathers flutter.
def archer(shot, pluck, whoosh, fletch, side):
    string = clip(BOWS + shot[0], *shot[1:], onset_db=-30)
    thrum = decay(cut(clip(BOW_PLUCK, *pluck, onset_db=-30), 0, .22), .4, after=.03)     # a big bow plucked: the limbs answer
    arrow = level(fade(take(ARROWS_BY, whoosh, .3), .04, .1))                # an arrow passing the microphone
    feathers = low(cut(clip(APPAREL + fletch, onset_db=-30), 0, .25, tail=.08), 9000)     # the fletching; its ticks rounded off
    mix = stage([(string, 0, 0), (thrum, .002, -4), (arrow, .02, -6, side), (feathers, .07, -13, -side)], seconds=.55)
    return outdoors(mix, .46)


# mage: a fire spell. A burst of flame goes up with a whoomph, a dry crack on top, a drum thump underneath.
def mage(flame, pop, crack, drum, side):
    whoomph = clip(FLAME, flame, 1.2, onset_db=-16)                 # a jet of flame let go: the long body
    burst = clip(TORCH_POPS, pop, .5, onset_db=-20)                 # a torch catching: the push at the front
    snap = cut(clip(STICKS, *crack, onset_db=-14), 0, .14)          # a dry stick broken
    thump = decay(low(stroke('bass_drum', *drum), 180), .55)
    mix = stage([(whoomph, 0, 0), (burst, .0, -3), (snap, .004, -9, side), (thump, .06, -3)], seconds=1.0)
    mix = shape(mix, [(0, 1), (.4, 1), (.89, .3)])
    return outdoors(mix, .89, -19, tail=.2)


# priest: a blessing. Three hand chimes, D A D, rung almost together, a glockenspiel glint, a breath of air.
# ringers: the chimes in the order they are rung, as (recorded chime, tape-speed semitones).
def priest(ringers, sparkle, air, ring=1.5):
    weight = {74: 0.0, 81: -1.5, 86: -3.0}                          # the low D carries it, the upper notes sit back
    bells = [(chime(m, by, ring=ring), .022 * i, weight[m + by], (-.25, .05, .3)[i]) for i, (m, by) in enumerate(ringers)]
    glint = [(struck('glock', m, v, .9), .03 + .05 * i, -13, .35 - .5 * i) for i, (m, v) in enumerate(sparkle)]
    breath = swell(high(take(PASS_WIND, air, .8), 700), .3)         # a breath of mountain air, rising and gone
    mix = stage(bells + glint + [(level(breath), .0, -11)], seconds=1.25)
    return cut(room(mix, CHURCH, -17), 0, 1.12, head=0, tail=.22)


# sanctuary: a larger blessing. Chimes climb D A D over a soft organ chord, and a church takes the tail.
def sanctuary():
    rise = [(62, 0.0), (69, .11), (74, .22)]
    bells = [(struck('hand_chimes', m, 86, 2.2), at, 0, (-.3, .0, .3)[i]) for i, (m, at) in enumerate(rise)]
    bars = [(struck('vibes', m, 70, 2.0), at + .004, -6, (.25, -.1, -.3)[i]) for i, (m, at) in enumerate(rise)]
    halo = level(fade(note('organ', 62, 60, 1.6, ring=False)[:round(1.6 * RATE)], .5, .5)
                 + fade(note('organ', 69, 60, 1.6, ring=False)[:round(1.6 * RATE)], .5, .5))
    mix = stage(bells + bars + [(halo, .05, -12)], seconds=1.7)
    return cut(room(mix, CHURCH, -13), 0, 1.53, head=0, tail=.4)


# ---------------------------------------------------------------- cut-ins
# slice: one very fast, bright stroke of a blade: a sword through the air and a sabre leaving its sheath.
def slice_():
    air = level(speed(clip(SWORD_AIR, 8.08, .36, onset_db=-18), 4))
    shing = level(speed(fade(take(BLADES + 'Sabre Draw Fast.wav', 11.66, .34), .01, .05), 2))
    edge = cut(clip(APPAREL + 'sword-knife-clash-38.wav', onset_db=-30), 0, .08)
    return stage([(air, 0, 0), (shing, .0, -6, .2), (edge, .0, -14, -.2)], seconds=.31)


# echo: an airy answer to a blessing. Three light chime notes climb D A D while a sheet of cloth swishes past.
def echo():
    rise = [(74, 0, -5), (81, .075, -3), (86, .15, -1)]
    bells = [(chime(m, 0, 74, 1.0), at, db, .3 - .3 * i) for i, (m, at, db) in enumerate(rise)]
    glint = [(struck('glock', m, 58, .7), at + .003, db - 7, -.3 + .3 * i) for i, (m, at, db) in enumerate(rise)]
    swish = level(fade(take(TARP, 8.4, .5), .07, .22))             # a tarp swung through the air
    mix = stage(bells + glint + [(swish, .0, -8)], seconds=.75)
    return cut(room(mix, CHURCH, -19), 0, .61, head=0, tail=.16)


# late: arrived late, comic. A cork pops, a slide whistle whips upward, a flick of air.
def late():
    whistle = level(fade(speed(take(SLIDE_WHISTLE, 11.63, .31), 3), .012, .08))     # the upward half of one slide
    cork = clip(CORKS, 1.84, .13, onset_db=-20)
    flick = clip(SWISHES + 'swish-10.wav', onset_db=-20)
    return stage([(flick, 0, -4, -.2), (cork, .017, -3), (whistle, .0, 0, .15)], seconds=.27)


# lock: two things locking together. A firm wooden clack, a thud behind it, a door latch snapping shut.
def lock():
    clack = cut(clip(WOOD_KNOCK, onset_db=-30), 0, .2)
    thud = decay(clip(PUNCHES + 'impact_punch_heavy_002_48kHz_16bit_0.46s_565485a1_s02.wav'), .3)
    latch = level(fade(take(DOOR_LOCK, .12, .166), .003, .03))        # the bolt going home
    buckle = cut(clip(APPAREL + 'belt-buckle-01.wav', onset_db=-30), 0, .1)
    return stage([(clack, 0, 0), (thud, .0, -4), (latch, .0, -5, .2), (buckle, .03, -16, -.25)], seconds=.39)


# ---------------------------------------------------------------- what the attacks do
# pulse: a soft thump of energy. A cork leaving a bottle over a frame drum, with a prickle of static.
def pulse():
    bottle = decay(clip(BOTTLE + 'bottle-glass-uncork-01.wav', onset_db=-26), .3)
    cork = clip(CORKS, 5.78, .16, onset_db=-20)
    drum = decay(low(stroke('frame_low', 70, 0), 400), .3)
    static = low(cut(clip(SPARK, onset_db=-24), 0, .09), 7000)
    return low(stage([(bottle, 0, 0), (cork, .0, -5), (drum, .004, -4), (static, .008, -19, .2)], seconds=.27), 6500)


# hit: a small smack on a monster. A fist-sized thud with the slap of a wet towel on it, kept soft on top.
def hit(punch, slap, side):
    thud = decay(clip(PUNCHES + punch, onset_db=-30), .2)
    skin = low(decay(clip(TOWEL + slap, onset_db=-26), .12), 4200)
    return low(stage([(thud, 0, 0), (skin, .0, -7, side)], seconds=.155), 7000)


# pop: a monster pops away. A cork out of a bottle, a round mouth pop, the hollow of the bottle under them.
def pop(cork, bubble, bottle, side):
    pull = decay(clip(CORKS if cork else TOON_CORK, *(cork or (.05, .3)), onset_db=-20), .25, after=.02)
    mouth = level(speed(clip(POPS + bubble, onset_db=-26), -4))
    hollow = decay(clip(BOTTLE + bottle, onset_db=-20), .35)
    return stage([(pull, 0, 0), (mouth, .009, -4, side), (hollow, .0, -3)], seconds=.225)


# boss: a heavy hit on a big monster. A deep drum-and-fist thud, the creature's grunt, earth pattering down.
def boss():
    thud = clip(PUNCHES + 'impact_punch_heavy_000_48kHz_16bit_0.65s_8fb58ba7_s02.wav')
    drum = decay(low(stroke('bass_drum', 90, 1), 160), .8)
    grunt = level(speed(clip(CREATURES + 'monster_03.ogg', onset_db=-26), -2))
    earth = level(shape(take(DEBRIS, 6.4, .7), [(0, 0), (.04, 1), (.25, .6), (.7, 0)]))
    mix = stage([(thud, 0, 0), (drum, .0, -2), (grunt, .03, -3, -.1), (earth, .1, -12, .25)], seconds=.95)
    return outdoors(mix, .85, -20)


def build():
    cues = {
        'step': [step('boots-leather-step-01.wav', 'Fantozzi-SandL2.flac', .2),
                 step('boots-leather-step-04.wav', 'Fantozzi-SandR3.flac', -.2)],
        'charge': [charge()],
        'flight': [flight()],
        'sword': [sword((5.47, .4), 'swish-6.wav', (2.5, .95), 'sword-knife-clash-38.wav', .25),
                  sword((10.04, .4), 'swish-4.wav', (11.43, .7), 'sword-knife-clash-09.wav', -.25),
                  sword((16.18, .62), 'swish-9.wav', (17.03, .78), 'sword-knife-clash-12.wav', .2)],
        'archer': [archer(('English Longbow Shoot.wav', .07, .24), (3.25, .46), .43, 'arrow-feathers-01.wav', .3),
                   archer(('Scythian Recurve Shoot.wav', .18, .19), (13.35, .43), 2.59, 'arrow-feathers-03.wav', -.3),
                   archer(('English Longbow Shoot.wav', 1.2, .3), (9.63, .49), 3.68, 'arrow-feathers-02.wav', .25)],
        'mage': [mage(.5, 1.82, (3.24, .26), (105, 0), .25),
                 mage(11.4, 8.4, (5.33, .16), (105, 1), -.25),
                 mage(5.75, 3.4, (9.63, .3), (85, 0), .2)],
        'priest': [priest([(74, 0), (81, 0), (86, 0)], [(86, 62), (93, 62)], 35.6),
                   priest([(84, 2), (80, 1), (72, 2)], [(93, 40)], 70.4, ring=1.1),
                   priest([(78, 3), (76, -2), (88, -2)], [(98, 62), (86, 40)], 79.8)],
        'sanctuary': [sanctuary()],
        'slice': [slice_()],
        'echo': [echo()],
        'late': [late()],
        'lock': [lock()],
        'pulse': [pulse()],
        'hit': [hit('impact_punch_medium_003_48kHz_16bit_0.36s_a434f34d_s02.wav', 'wet_towel_on_body-04.flac', .15),
                hit('impact_punch_medium_000_48kHz_16bit_0.36s_bd322da3_s02.wav', 'wet_towel_on_body-06.flac', -.15),
                hit('impact_punch_medium_002_48kHz_16bit_0.42s_212c5895_s02.wav', 'wet_towel_on_body-01.flac', .1)],
        'pop': [pop((3.5, .2), 'pop3.wav', 'bottle-glass-uncork-01.wav', .15),
                pop((7.19, .2), 'pop9.wav', 'bottle-glass-uncork-04.wav', -.15),
                pop(None, 'pop8.wav', 'bottle-glass-uncork-05.wav', .1)],
        'boss': [boss()],
    }
    return {cue: takes if cue in ('charge', 'flight') else [tame(t) for t in takes] for cue, takes in cues.items()}
