"""The joint attacks and the four guardian beasts.

Every layer is a recording. The beasts are animals: lions and a tiger, an alligator, a bear, camels, a
red-tailed hawk and an eagle, from the USC optical effects library (film stage recordings, mono), played a
little slower where a beast has to be bigger than the animal was. Thunder, wind, fire, torches, steam,
explosions and falling boulders are from the same library, with one close thunder strike and one wind
recorded in stereo. The steel is that library's sword hits and sword rings, with a pair of light blades
(first bank) for the bright edge. Drums, bells, harp, strings, organ, the mark tree and the rubbed wine
glasses are notes played on recorded instruments. Nothing is generated.

Offsets in the comments are seconds into the recording. The times in each cue follow the old design, so that
the game's flashes and shakes still land on the same accents.
"""
from studio import dsp, foley as f

CATS = 'usc_SSE_Library_ANIMALS/ANMLWcat_'
LION = CATS + 'Lion roars & snarls 1_CS_USC.flac'                 # a short snarl at 7.87
LION_LOW = CATS + 'Lion growl & snarl_CS_USC.flac'                # chest roars at 19.24 and 30.04
TIGER = 'usc_GOLD_TAPE_12_Animals/G12-45-Tiger Hiss and Growl.flac'       # hisses from 3.3, long growls at 26 and 45.5
GATOR = 'usc_GOLD_TAPE_12_Animals/G12-01-Alligator Growl.flac'            # a bellow near 50 Hz from 2.5
BIG_GATOR = 'usc_SSE_Library_CREATURES/CREADino_Large alligator growls; dinosaur or monster_CS_USC.flac'
MASTODON = 'usc_SSE_Library_CREATURES/CREADino_Mastodon growls; dinosaur_CS_USC.flac'     # deep roars at 0.07 and 3.76
BEAR = 'usc_Red_Library_Animals_Misc/R19-13-Bear Roaring.flac'
CAMELS = 'usc_SSE_Library_ANIMALS/ANMLWild_Camels grunt and call; birds in bg_CS_USC.flac'  # low groans at 21.05, 23.07, 25.02
HAWK = 'usc_Red_Library_Animals_Birds/R30-34-Red Tailed Hawk.flac'        # screams at 2.62, 7.58 and 11.92
EAGLE = 'usc_SSE_Library_BIRDS/BIRDPrey_Eagle squawks & calls_CS_USC.flac'
CLAP = 'usc_GOLD_TAPE_46_Thunderstorm_Rain/G46-10-Thunderclap and Roll.flac'      # the clap at 0.56, its roll from 1.95
STRIKE = 'oga_thunder-very-close-rain-01/Thunder, Very Close, Rain, 01.wav'        # stereo; crackles at 1.12, breaks at 1.55
FAR_THUNDER = 'usc_SSE_Library_WEATHER/THUN_Thunderclap; strong; distant; could be explo_CS_USC.flac'
BLASTS = 'usc_SSE_Library_EXPLOSIONS/EXPLReal_'
BIG_BLASTS = 'usc_Red_Library_Explosions/R30-06-Big Crisp Explosions.flac'         # at 3.17, 9.77 and 24.71
FLARE = 'usc_SSE_Library_FIRE/FIREWhsh_Flare whoosh_CS_USC.flac'                   # a low whoosh of flame at 0.24
FLAME = 'usc_SSE_Library_CREATURES/CREADrgn_Dragon spits flame_CS_USC.flac'        # jets of flame at 0.57, 5.81, 11.45, 16.28
TORCH = 'usc_Red_Library_Fire/R27-33-Torch Pulled Back and Forth.flac'             # passes at 1.39, 3.85, 5.86, 9.59, 12.26
FIRE = 'usc_Red_Library_Fire/R09-57-Steady Fire and Whoosh.flac'                   # catches at 0.21, bright
CRACKLE = 'usc_Red_Library_Fire/R09-73-Campfire Crackle.flac'
GUSTS = 'usc_SSE_Library_WIND/WIND_Gusty desert wind_CS_USC.flac'
STEAM = 'usc_SSE_Library_AIR/AIRBrst_Steam or fire extinguisher blasts_CS_USC.flac'      # blasts of air, one at 12.75
WIND = 'oga_wind-loop/wind-01_0.flac'                                              # stereo
TARP = 'usc_Red_Library_Foley_Props_3/R24-18-Tent or Tarp Whoosh.flac'             # whooshes at 4.54, 8.44 and 12.83
BOULDERS = 'usc_SSE_Library_NATURAL_DISASTER/NATDAval_Boulders crashing down mountain [two speeds]_CS_USC.flac'
CLASH = 'first_bank/weapons-apparel/sfx/sword-knife-clash-'                        # light blades, bright and long
RINGS = 'usc_Red_Library_Weapons_Swords/R27-03-Large Sword Rings.flac'             # rings at 2.60 (long), 14.28, 26.94
BLOWS = 'usc_Red_Library_Weapons_Swords/R26-32-Single Sword Hits.flac'             # full clangs at 19.87 and 30.97
CLANG = 'usc_SSE_Library_WEAPONS/WEAPSwrd_Hitting large object with sword_CS_USC.flac'     # a swing and a low clang at 3.68
PUNCH = 'first_bank/150gameeffectsounds/01_combat_melee/impact_punch_'
HEAVY = PUNCH + 'heavy_000_48kHz_16bit_0.65s_8fb58ba7_s02.wav'
HEAVY_2 = PUNCH + 'heavy_004_48kHz_16bit_0.54s_b437d453_s02.wav'
MEDIUM = PUNCH + 'medium_000_48kHz_16bit_0.36s_bd322da3_s02.wav'
CHURCH = 'St Nicolaes Church.wav'
HALL = 'Musikvereinsaal.wav'
OUTSIDE = 'Chateau de Logne, Outside.wav'

# Two instruments of the sample library that studio.players has no name for yet.
TREE = 'Struck Idiophones/Mark Trees/Legacy/windchimes_'
GLASSES = 'Friction Idiophones/Wine Glasses/Sustains/Fast/'
GLASS = {       # rubbed wine glasses: the take, and the semitones that bring that glass to the note of the chord
    74: ('glass1_D#4_Fast_1_main.wav', -1.36),      # sounds 635 Hz, D5 is 587
    78: ('glass2_F#4_Fast_1_Main.wav', .09),        # 736 Hz, F#5 is 740
    81: ('glass3_A#4_Fast_1_Main.wav', -1.58),      # 964 Hz, A5 is 880
    86: ('glass4_D5_Fast_1_Main.wav', -.11),        # 1182 Hz, D6 is 1175
}


# ---------------------------------------------------------------- the hands
def hit(source, start=0.0, seconds=None, within=-24, lead=.003):
    """An excerpt that begins on its attack. Its loudest moment is set to 1, so layers are balanced in dB.

    The attack is the first moment within this many dB of the loudest. A blade that scrapes before it rings,
    or thunder that crackles before it breaks, needs a small figure, so that the cut falls on the blow itself.
    """
    x = f.take(source, start, seconds)
    return f.level(f.cut(x, max(0, f.attack(x, within) - lead), tail=.02))


def bed(source, start, seconds, head=.02, tail=.2):
    """A stretch of a longer recording (wind, a growl, falling rock), eased in and out."""
    return f.level(f.fade(f.take(source, start, seconds), head, tail))


def struck(instrument, midi, velocity=95, seconds=1.2):
    """A note that is struck or plucked and left to ring for seconds."""
    x = f.note(instrument, midi, velocity, seconds)
    return f.level(f.cut(x, max(0, f.attack(x) - .002), seconds, tail=min(.3, seconds / 3)))


def held(instrument, midi, seconds, velocity=88, head=.1, tail=.3):
    """A bowed, blown or rolled note held for seconds, starting where the player's sound begins."""
    x = f.note(instrument, midi, velocity, seconds + .6)
    return f.level(f.fade(f.cut(x, f.attack(x, -30), seconds, head=.004, tail=.01), head, tail))


def stroke(name, velocity=100, seconds=1.0):
    """One stroke on a piece of percussion, stopped by hand after seconds."""
    x = f.piece(name, velocity)
    return f.level(f.cut(x, max(0, f.attack(x) - .002), seconds, tail=min(.25, seconds / 3)))


def library(path, start=0.0, seconds=None):
    """A recording from the instrument library, for the two instruments the players do not know."""
    return dsp.read(f.LIBRARY / 'VCSL' / 'Idiophones' / path, f.RATE, start, seconds)


def tree(stroke_name, start, seconds, tail=.3):
    """The mark tree (a row of small brass chimes) swept with a finger: asc1 is a slow sweep upwards, fastAsc1 a
    quick one, desc1 a sweep downwards."""
    return f.level(f.fade(library(f'{TREE}{stroke_name}.wav', start, seconds), .01, tail))


def glass(midi, seconds, start=2.0):
    """A wet finger circling the rim of a wine glass, tuned to the chord by tape speed and evened out."""
    name, semitones = GLASS[midi]
    x = f.speed(library(GLASSES + name, start, seconds * 1.12 + .5), semitones)
    return f.level(f.steady(x[:round(seconds * f.RATE)].copy(), window=.12))


def halo(notes, seconds, to=.5, start=2.0):
    """Several rubbed glasses sounding a chord that swells and falls away, spread a little left and right."""
    places = (-.35, .3, -.15, .4)
    chord = f.stage([(glass(m, seconds, start + .7 * i), 0, -1.5 * i, places[i % 4]) for i, m in enumerate(notes)], seconds)
    return f.level(f.swell(chord, to))


def gust(start, seconds, to=.4, source=WIND):
    """Wind rising to a peak and falling away."""
    return f.level(f.swell(f.take(source, start, seconds), to))


def riser(seconds):
    """A roll on a hanging cymbal growing louder: the last seconds of it, up to its loudest."""
    return f.level(f.fade(f.cut(f.piece('cymbal_swell', 100), 1.25 - seconds, seconds), .05, .1))


def outdoors(x, seconds, tail, wet_db=-14):
    """The finished mix heard in the open air, which also gives the one-microphone film recordings some width."""
    return f.stage([(f.room(x, OUTSIDE, wet_db), 0, 0)], seconds=seconds, tail=tail)


def steel(blow, ring, blade, semitones=0.0):
    """A sword stroke in three recordings: the clang of the blow, a large blade ringing on after it and a light
    blade for the bright edge. blow and ring are (start, seconds) in BLOWS and RINGS; semitones moves the whole
    stroke up or down by tape speed."""
    whole = f.stage([
        (hit(BLOWS, *blow), 0, 0),
        (f.decay(hit(RINGS, *ring), 1.0), .004, -3),
        (f.decay(hit(CLASH + blade, 0, 1.3, -6), 1.1), .002, -11),
    ])
    return f.level(f.tilt(f.speed(whole, semitones) if semitones else whole, 6000, -3))


def pops(times, level_db=-12):
    """Single snaps out of a campfire, placed at these times: [(seconds, where the snap is in the recording, pan)]."""
    return [(f.high(hit(CRACKLE, at, .07), 1200), when, level_db, side) for when, at, side in times]


# ---------------------------------------------------------------- roar
# The surge before a joint attack. A bass drum and a crack of thunder on the beat, a kettledrum roll swelling
# underneath, a torch swept past that rises through it and a cymbal roll opening out at the end.
def roar():
    return f.stage([
        (f.decay(stroke('bass_drum', 116, .75), .8), 0, 0),
        (f.shape(held('timpani_roll', 38, .78, 105, head=.008), [(0, .6), (.35, 1), (.78, .4)]), 0, -6),
        (f.decay(hit(CLAP, .45, .5, -8), .45), 0, -3, .2),
        (bed(TORCH, 6.08, .7, .012, .3), 0, -3, -.15),
        (f.high(riser(.78), 700), 0, -13),
    ], seconds=.78, tail=.15)


# ---------------------------------------------------------------- union
# The four-hero attack fires. Bass drum, kettledrum and a sharp explosion land together, a jet of flame bursts
# out of them with a low whoosh, thunder cracks an eighth of a second later, and what is left is light: rubbed
# glasses holding a D chord, two hand chimes and a sweep of the mark tree, ringing in a church.
def union():
    boom = f.stage([
        (f.decay(stroke('bass_drum', 122, 1.5), 1.5), 0, -1),
        (struck('timpani', 38, 118, 1.4), 0, -5),
        (f.low(f.decay(hit(BLASTS + 'Heavy sharp explosion with reverb_CS_USC.flac', 0, 2.0), 1.4, after=.1), 4000), 0, 0),
        (f.tilt(f.decay(hit(FLAME, .5, 1.5), 1.2, after=.25), 2000, 4), 0, -2, -.1),
        (hit(FLARE, .2, .7), .03, -4, .1),
        (f.decay(hit(STRIKE, 1.45, 1.6, -8), 1.0, after=.1), .13, -2),
    ], seconds=1.78)
    light = f.stage([
        (halo((74, 78, 81, 86), 1.6, to=.35), 0, 0),
        (struck('hand_chimes', 74, 96, 1.5), 0, -4, -.25),
        (struck('hand_chimes', 81, 96, 1.5), .03, -5, .25),
        (tree('fastAsc1', .1, 1.5, .6), .05, -8),
    ], seconds=1.6)
    return f.stage([
        (f.room(boom, OUTSIDE, -15), 0, 0),
        (f.room(light, CHURCH, -9), .17, -8),
    ], seconds=1.78, tail=.5)


# ---------------------------------------------------------------- assemble
# Heroes gathering. A harp runs up D F# A D A with a glockenspiel an octave above, a finger sweeps up the
# mark tree behind them and a tarp is swung once for air.
def assemble():
    places = (-.3, .25, -.15, .15, 0)
    run = []
    for i, m in enumerate((62, 66, 69, 74, 81)):
        run.append((struck('harp', m, 94 + 4 * i, .9), .04 * i, -1, places[i]))
        run.append((f.decay(struck('glock', m + 12, 84, .8), .9), .04 * i + .003, -10, -places[i]))
    return f.stage(run + [
        (struck('hand_chimes', 62, 92, .9), .006, -6, .2),
        (struck('hand_chimes', 81, 92, .9), .166, -6, -.2),
        (f.high(tree('fastAsc1', .1, .8), 2500), .02, -11),
        (f.high(hit(TARP, 8.4, .7), 600), 0, -12),
    ], seconds=.81, tail=.2)


# ---------------------------------------------------------------- rush
# Everything surging forward. A gust of wind rising and passing, a tarp whipped through the air on top of it
# with a blast of steam for the hiss of the air, and for weight a low whoosh of flame, a short kettledrum roll
# and a soft bass drum.
def rush():
    return f.stage([
        (f.tilt(gust(3.0, .95, .38), 1200, 6), 0, 0),
        (f.swell(bed(GUSTS, 14.0, .9, .01, .01), .4), 0, -5),
        (hit(TARP, 4.5, .9), .02, -2, .2),
        (f.high(f.swell(hit(STEAM, 12.7, .9), .35), 800), 0, -9, -.2),
        (f.low(hit(FLARE, .2, .7), 500), .03, -5),
        (f.swell(held('timpani_roll', 38, .8, 100, head=.008), .3), .04, -9),
        (f.decay(stroke('bass_drum', 96, .6), .7), 0, -7),
    ], seconds=.93, tail=.2)


# ---------------------------------------------------------------- duo
# Two heroes strike. One sword rings, a second rings four semitones higher 83 ms later from the other side, a
# heavy body blow and a bass drum under the first, and a whoosh of flame, a torch swept past and a swung tarp
# carry it forward.
def duo():
    return f.stage([
        (steel((30.9, .4), (2.55, .9), '09.wav', -2), 0, 0, -.3),
        (steel((19.8, .4), (14.2, .5), '17.wav', 2), .083, -1, .3),
        (hit(HEAVY, 0, .5), 0, -1),
        (f.decay(stroke('bass_drum', 110, .8), .8), 0, -5),
        (hit(FLARE, .2, .7), 0, -3),
        (hit(TORCH, 3.8, .6), .05, -5, -.1),
        (hit(TARP, 12.8, .9), .02, -6, .15),
    ], seconds=1.04, tail=.3)


# ---------------------------------------------------------------- trio
# Three heroes strike. A kettledrum roll runs under everything, thunder cracks at 0.08, bass drum and a dull
# explosion land at 0.15 with a jet of flame, a gust follows, and a sweep of the mark tree with three
# glockenspiel notes is the healing light on top.
def trio():
    return f.stage([
        (f.shape(held('timpani_roll', 38, 1.26, 110, head=.008), [(0, .6), (.15, 1), (.5, .7), (1.26, .2)]), 0, -4),
        (f.decay(hit(CLAP, .45, .5, -8), .5), .08, -4, .2),
        (f.decay(stroke('bass_drum', 120, 1.1), 1.1), .15, -1),
        (f.low(f.decay(hit(BLASTS + 'Dull explosion_CS_USC.flac', 0, .9), .9), 2200), .15, -2),
        (f.decay(hit(FLAME, 5.75, 1.3), 1.1, after=.2), 0, -3, -.15),
        (gust(8.0, 1.0, .35), .17, -8),
        (f.high(tree('fastAsc1', .1, 1.0), 2000), .2, -13),
        (f.decay(struck('glock', 86, 84, .9), .9), .22, -14, -.3),
        (f.decay(struck('glock', 90, 84, .9), .9), .27, -14, .3),
        (f.decay(struck('glock', 93, 84, .9), .9), .32, -14, 0),
    ], seconds=1.26, tail=.4)


# ---------------------------------------------------------------- awaken
# A guardian beast waking. Three rubbed glasses swell on a D chord over a viola, while a finger climbs the mark
# tree; a soft hand chime marks the start, and a few sparks snap out of a fire as the light comes up.
def awaken():
    light = f.stage([
        (halo((74, 78, 81), 1.56, to=.42), 0, 0),
        (f.swell(held('violas', 62, 1.56, 70, head=.25), .45), 0, -9),
        (tree('asc1', .25, 1.5, .4), 0, -8),
        (struck('hand_chimes', 74, 80, 1.4), 0, -3, -.2),
        (struck('hand_chimes', 81, 76, 1.0), .52, -8, .25),
    ] + pops([(.32, 1.545, .3), (.58, 2.415, -.35), (.83, .765, .2), (1.06, 2.765, -.15)], -13), seconds=1.56)
    return f.stage([(f.room(light, CHURCH, -12), 0, 0)], seconds=1.56, tail=.35)


# ---------------------------------------------------------------- pack
# All four beasts arrive together. A tarp whipped through the air and a bass drum with a gust behind them, a
# lion's snarl straight after, boulders and a kettledrum roll from 0.21, a flare of fire at 0.38, a bear's roar
# slowed down at 0.55, and at 0.86 a torch swept past with a cymbal roll, rising into the merge.
def pack():
    arrival = f.stage([
        (hit(TARP, 4.5, .9), 0, -2, .15),
        (f.decay(stroke('bass_drum', 118, 1.0), 1.0), 0, 0),
        (f.tilt(gust(13.0, 1.2, .25), 1200, 4), 0, -3),
        (hit(LION, 7.8, .9), .06, -2, -.2),
        (bed(BOULDERS, 12.9, 1.2, .03, .4), .21, -3),
        (f.swell(held('timpani_roll', 38, 1.1, 106, head=.008), .25), .22, -3),
        (hit(FLARE, .2, .7), .38, -5, .25),
        (f.fade(f.speed(hit(BEAR, .25, 1.0), -4), 0, .3), .55, -3, .2),
        (hit(TORCH, 3.8, .6), .86, -8, -.1),
        (f.high(riser(.5), 600), .86, -15),
    ], seconds=1.54)
    return outdoors(f.shape(arrival, [(0, 1), (1.0, 1), (1.54, .25)]), 1.54, .15)


# ---------------------------------------------------------------- pierce
# The beam goes through the castle. A sword clangs on something heavy and rings on, slowed to a bigger blade,
# with a body blow; bass drum, kettledrum and a large explosion follow at 0.08 with a close thunder strike and
# a whoosh of flame. Through the middle strings, organ and rubbed glasses hold a D chord that swells and
# fades, and two groups of bells answer at 0.86 and 1.39, the second with a sweep down the mark tree.
def pierce():
    strike = f.stage([
        (hit(CLANG, 3.5, .6, -6), 0, -3),
        (f.decay(f.speed(hit(RINGS, 2.55, .9), -4), 1.4), .003, -5, .2),
        (f.decay(f.speed(hit(CLASH + '04.wav', 0, 1.6, -6), -5), 1.6), .002, -8, -.2),
        (hit(HEAVY_2, 0, .5), 0, -4),
        (f.decay(stroke('bass_drum', 122, 1.6), 1.6), .08, 0),
        (struck('timpani', 38, 118, 1.6), .08, -5),
        (f.low(f.decay(hit(BIG_BLASTS, 3.1, 2.6), 2.0, after=.15), 3000), .08, 0),
        (f.decay(hit(STRIKE, 1.45, 2.8, -8), 2.2, after=.15), .075, -4),
        (hit(FLARE, .2, .7), .13, -5),
    ], seconds=2.93)
    shine = f.swell(f.stage([
        (held('cellos', 50, 2.9, 92, head=.3), 0, -2, -.25),
        (held('violas', 57, 2.9, 90, head=.3), 0, -3, .2),
        (held('violins', 62, 2.9, 90, head=.3), 0, -2, -.1),
        (held('violins', 69, 2.9, 90, head=.3), 0, -3, .3),
        (held('organ', 50, 2.9, 80, head=.3), 0, -7),
        (halo((74, 81, 86), 2.9, to=.5, start=6.0), 0, -7),
        (f.high(gust(20.0, 2.9, .5), 300), 0, -14),
    ], seconds=2.9), .5)
    bells = f.stage([
        (struck('tubular_bells', 62, 88, 2.0), .86, -3, -.2),
        (struck('hand_chimes', 74, 92, 2.0), .86, -4, .15),
        (struck('hand_chimes', 78, 92, 2.0), .88, -6, -.3),
        (struck('hand_chimes', 81, 92, 1.5), 1.39, -4, .3),
        (struck('hand_chimes', 86, 92, 1.5), 1.41, -5, -.15),
        (f.decay(struck('glock', 93, 80, 1.2), 1.2), 1.39, -12),
        (tree('desc1', .2, 1.5, .8), 1.39, -9),
    ], seconds=2.93)
    return f.stage([
        (f.room(strike, OUTSIDE, -15), 0, 0),
        (f.room(shine, HALL, -10), 0, -7),
        (f.room(bells, CHURCH, -10), 0, -9),
    ], seconds=2.93, tail=.9)


# ---------------------------------------------------------------- tiger
# The white tiger. A lion's snarl up front, a tiger's hiss on its edge and a lion's chest roar slowed a little
# underneath, with a body blow and a bass drum as it lands.
def tiger():
    call = f.stage([
        (f.tilt(hit(LION, 7.8, .9), 1500, 4), 0, 0),
        (f.speed(hit(LION_LOW, 19.2, .8), -2), 0, -3, -.15),
        (hit(TIGER, 4.68, .8), .01, -3, .2),
        (hit(MEDIUM, 0, .3), 0, -4),
        (f.decay(stroke('bass_drum', 108, .6), .6), 0, -6),
    ], seconds=.78)
    return outdoors(f.decay(call, 1.6, after=.3), .78, .2)


# ---------------------------------------------------------------- dragon
# The blue dragon. A deep roar (the library's mastodon) over a large alligator's growl, slowed; thunder a tenth
# of a second in, rolling away, and a gust of wind around it.
def dragon():
    call = f.stage([
        (f.speed(hit(MASTODON, 3.72, 1.0), -2), 0, 0),
        (f.speed(bed(BIG_GATOR, 1.95, .85, .03, .05), -3), 0, -3, .15),
        (f.decay(hit(FAR_THUNDER, 0, 1.2), 1.0, after=.2), .11, -4, -.1),
        (f.high(gust(26.0, 1.0, .35), 200), 0, -7),
    ], seconds=1.0)
    return outdoors(call, 1.0, .3)


# ---------------------------------------------------------------- phoenix
# The phoenix. A red-tailed hawk's scream, slowed a little, with an eagle's call just behind it; fire catching
# underneath with a low whoosh and a torch swept past, and two snaps of sparks.
def phoenix():
    call = f.stage([
        (f.speed(hit(HAWK, 7.5, .9), -2), 0, 0),
        (hit(EAGLE, 23.9, .9), .03, -4, .3),
        (f.decay(hit(FIRE, .15, 1.0), 1.0, after=.2), 0, -5, -.15),
        (hit(FLARE, .2, .7), 0, -3),
        (hit(TORCH, 3.8, .6), .04, -4, .1),
    ] + pops([(.056, 2.415, .3), (.21, 1.545, -.3)], -12), seconds=.91)
    return outdoors(call, .91, .3)


# ---------------------------------------------------------------- tortoise
# The black tortoise. A camel's low groan slowed down, an alligator's bellow under it near the bottom of
# hearing, boulders rolling, and a kettledrum: a soft roll from the start and one stroke at 0.128.
def tortoise():
    call = f.stage([
        (f.speed(bed(CAMELS, 21.3, 1.0, .05, .05), -3), 0, 0),
        (bed(GATOR, 2.6, 1.03, .04, .3), 0, -4),
        (f.low(bed(BOULDERS, 22.7, 1.03, .03, .3), 900), 0, -6, .15),
        (f.shape(held('timpani_roll', 38, 1.0, 100, head=.008), [(0, 1), (.3, .6), (1.0, .2)]), 0, -6),
        (struck('timpani', 38, 112, .9), .128, -3),
    ], seconds=1.03)
    return outdoors(f.shape(call, [(0, 1), (.65, 1), (1.03, .3)]), 1.03, .25)


def build():
    return {
        'roar': [roar()], 'union': [union()], 'assemble': [assemble()], 'rush': [rush()],
        'duo': [duo()], 'trio': [trio()], 'awaken': [awaken()], 'pack': [pack()], 'pierce': [pierce()],
        'tiger': [tiger()], 'dragon': [dragon()], 'phoenix': [phoenix()], 'tortoise': [tortoise()],
    }
