"""Things breaking, and two sounds of the house: a knock at the door and the sleeper's breath.

Every layer is a recording. Sticks snapped, timber splintered, stones dropped on stone, real explosions,
fire and thunder come from the USC Sound Effects Archive (vintage film sound library takes, mono); rock and
timber foley from the first bank; wood cracks and crunches from the independent.nu sound bank; poured gravel
and a knock on a panel from PDsounds; a man snoring gently in a tent. The drums and the bright tail of the
finale are notes played on recorded instruments. Nothing is generated.

The film library reels can open with a spoken or toned slate (the first quarter second of the chair-break
and brick reels is one), so excerpts are taken from inside a reel, never from its head.
"""
from studio import foley as f

FOLEY = 'first_bank/sfx_breaking_and_falling/bfh1_'
CRACKS = 'oga_35-wooden-crackshitsdestructions/independent_nu_ljudbank-wood_crack_hit_destruction/wood_impact/'
CRUNCH = 'oga_5-break-crunch-impacts/independent_nu_ljudbank-break_crunch_impact/impcrunch/'
IMPACT = 'oga_impact/qubodupImpact/qubodupImpact/qubodupImpact'
SPLINTERS = 'usc_GOLD_TAPE_26_Crashes/G26-12a-Wood Splinters.flac'
STICK = 'usc_Red_Library_Foley_Props_4/R27-08-Snap and Break Large Stick or Limb.flac'
BRICKS = 'usc_GOLD_TAPE_26_Crashes/G26-04-Bricks Fall.flac'
BOARD = 'usc_Red_Library_Impacts/R28-55-Thumps on Large Hollow Wooden Surface.flac'
STONE = 'usc_SSE_Library_ROCKS/ROCKCrsh_Heavy stone falling onto stone_CS_USC.flac'
WALL = 'usc_SSE_Library_DESTRUCTION/DESTRClpse_Wall falls down from fire damage_CS_USC.flac'
SHED = 'usc_SSE_Library_DESTRUCTION/DESTRClpse_Wooden building collapses quickly_CS_USC.flac'
ROCKFALL = 'usc_SSE_Library_NATURAL_DISASTER/NATDAval_Rocks falling_CS_USC.flac'
BOULDERS = 'usc_SSE_Library_NATURAL_DISASTER/NATDAval_Boulders crashing down mountain [two speeds]_CS_USC.flac'
GRAVEL = 'commons_pdsounds/Assorted_gravel_rock_and_stones.ogg'
BLASTS = 'usc_SSE_Library_EXPLOSIONS/EXPLReal_'
POWDER = 'usc_SSE_Library_EXPLOSIONS/EXPLMisc_Black powder explosion; slow; 3 versions_CHS_USC.flac'
THUNDER = 'usc_SSE_Library_WEATHER/THUN_'
LOG_DRUM = 'oga_muffled-distant-explosion/NenadSimic - Muffled Distant Explosion.wav'
TORCH = 'usc_Red_Library_Fire/R27-33-Torch Pulled Back and Forth.flac'
FIRE = 'usc_Red_Library_Fire/R09-57-Steady Fire and Whoosh.flac'
GAS = 'usc_SSE_Library_FIRE/FIREGas_Igniting gas jets; trike and gas flame_CS_USC.flac'
KNOCKS = 'usc_Red_Library_Doors/R09-46-Variety of Door Knocks.flac'
PANEL = 'commons_pdsounds/Knocking_on_wood_or_door.ogg'
SANDBAG = 'usc_Red_Library_Impacts/R28-56-Sand Bags Dropped onto Wood Floor.flac'
TARP = 'usc_Red_Library_Foley_Props_3/R24-18-Tent or Tarp Whoosh.flac'
SNORING = 'aporee_41749_47600_snoring-gently-in-tent/snoring.mp3'
BREATHING = 'usc_Red_Library_Voices_Men_1/R15-52-Man Breathing In and Out.flac'
OUTSIDE = 'Chateau de Logne, Outside.wav'


def hit(source, start=0.0, seconds=None, within=-24, lead=.003):
    """An excerpt that begins on its attack: where it first comes within this many dB of its peak.

    Its loudest moment is set to 1, so that layers are balanced in dB when they are staged.
    """
    x = f.take(source, start, seconds)
    return f.level(f.cut(x, max(0, f.attack(x, within) - lead), tail=.02))


def bed(source, start, seconds, head=.015, tail=.2):
    """A stretch of a longer recording (falling rock, thunder, fire), eased in and out."""
    return f.level(f.fade(f.take(source, start, seconds), head, tail))


def played(instrument, midi, velocity, seconds):
    """A note on a recorded instrument, left to ring for seconds and then eased out."""
    return f.level(f.cut(f.note(instrument, midi, velocity, seconds), 0, seconds, tail=.3 * seconds))


def struck(name, velocity, seconds):
    """One stroke on a recorded piece of percussion, eased out over its second half."""
    return f.level(f.cut(f.piece(name, velocity), 0, seconds, tail=.5 * seconds))


def die(x, after, seconds=None):
    """Let a finished mix die away to nothing by its end (or by seconds), starting after."""
    return f.shape(x, [(0, 1), (after, 1), (seconds or len(x) / f.RATE, 0)])


def placed(x, seconds, wet_db):
    """Out of doors, heard from the yard: the open-air echo of a castle court, cut to length."""
    return f.fade(f.room(x, OUTSIDE, wet_db)[:round(seconds * f.RATE)], 0, .04)


# ---------------------------------------------------------------- wood
# The thump of a board and a dry knock as the thing gives way, timber splintering, one hard crack on
# top and a piece or two dropping to the ground a moment later. Heard constantly: short, top end kept soft.
def wood(thump, knock, timber, crack, pieces, side):
    mix = f.stage([
        (f.decay(thump, .3), 0, 0),
        (f.decay(knock, .3), .003, -4),
        (f.decay(f.tilt(timber, 3000, -4), .45, after=.04), 0, -4),
        (f.tilt(crack, 4000, -4), .004, -9, .2 * side),
        (pieces, .06, -9, -.25 * side),
    ], seconds=.39)
    return die(mix, .2)


# ---------------------------------------------------------------- stone
# A heavy block landing on stone with the low weight of masonry and a dull thud under it, a hard edge
# on the first frame, the crunch of it breaking, then chips and a short run of loose rubble.
def stone(block, weight, thud, edge, crunch, chips, loose, side):
    mix = f.stage([
        (f.decay(block, .5, after=.06), .004, -4),
        (f.decay(weight, .8, after=.1), 0, 0),
        (f.decay(thud, .5), 0, -3),
        (edge, 0, -6),
        (crunch, .006, -8, .15 * side),
        (chips, .04, -14, -.25 * side),
        (f.fade(loose, .01, .25), .1, -11, .1 * side),
    ], seconds=.58)
    return die(mix, .3)


# ---------------------------------------------------------------- blast
# A real charge going off: the boom, a black-powder thump for depth, the crunch of the thing coming
# apart on the same frame, a lick of flame rolling up over it and bits coming down after.
def blast(boom, depth, crunch, flame, crackle, chips, debris, side):
    mix = f.stage([
        (boom, 0, 0),
        (depth, 0, -4),
        (crunch, .004, -7, .12 * side),
        (f.decay(flame, 1.0, after=.3), .02, -9),
        (f.decay(f.high(crackle, 900), .5), .015, -16, -.2 * side),
        (chips, .031, -13, -.25 * side),
        (debris, .3, -11, .3 * side),
    ], seconds=.94)
    return die(mix, .45)


# ---------------------------------------------------------------- house
# A whole house coming down: a long timber crack, at .1 s the thump of the frame going and the planks
# crashing in, a low rolling crash under everything, rubble settling from .26 s.
def house():
    mix = f.stage([
        (f.decay(hit(CRACKS + 'crack03.mp3.flac', .1, 1.0), 1.2, after=.25), 0, -2),
        (f.speed(hit(FOLEY + 'wood_breaking_03.ogg', within=-12), -3), 0, -6, .2),
        (f.decay(hit(BLASTS + '2 small muffled explosions_CS_USC.flac', 0, 1.2), 1.0, after=.2), .1, -1),
        (hit(POWDER, 3.5, .8), .1, -4),
        (bed(SHED, 1.08, 1.2, head=.04, tail=.5), 0, -5),
        (hit(SHED, .06, .85), .1, -3, -.15),
        (f.speed(hit(FOLEY + 'wood_falling_01.ogg', within=-8), -3), .1, -9, .3),
        (hit(FOLEY + 'rock_falling_01.ogg'), .26, -10, -.3),
        (f.fade(bed(GRAVEL, 34.23, .9), .02, .5), .26, -11),
    ], seconds=1.25)
    return placed(die(mix, .6), 1.25, -18)


# ---------------------------------------------------------------- castle
# A castle collapsing: a deep charge, a log drum under it and a thunderclap together with the first
# block landing, the thunder rolling on underneath, then stone coming down in three waves, at
# .21 s (a wall), .48 s (chips and falling rock) and .87 s (rubble and boulders).
def castle():
    mix = f.stage([
        (f.decay(f.speed(hit(BLASTS + 'Heavy explosions; 2 takes_CS_USC.flac', 5.15, 2.4), -4), 2.4, after=.15), 0, 0),
        (f.speed(hit(LOG_DRUM, 0, 1.4), -2), 0, -4),
        (f.decay(hit(THUNDER + 'Thunderclap; strong but dull; could be explo_CS_USC.flac', 0, 2.6), 3.5, after=.2), 0, -4),
        (f.decay(hit(THUNDER + 'Thunder claps with long ring out; variation_CS_USC.flac', .05, 2.4), 2.4, after=.1), .01, -7),
        (hit(STONE, 2.6, .8), .01, -8, .15),
        (hit(WALL, 2.9, 2.2), .21, -5, -.2),
        (f.speed(hit(FOLEY + 'rock_breaking_01.ogg'), -5), .48, -10, .3),
        (bed(ROCKFALL, 11.6, 1.7, tail=.8), .48, -8, .15),
        (f.speed(hit(FOLEY + 'rock_falling_01.ogg'), -5), .87, -10, -.3),
        (f.fade(bed(GRAVEL, 5.92, 1.2), .02, .6), .87, -10),
        (bed(BOULDERS, 13.0, 1.5, head=.1, tail=.9), .87, -9),
    ], seconds=2.38)
    return placed(die(mix, 1.1), 2.38, -15)


# ---------------------------------------------------------------- finale
# The last and biggest hit of a run: a kettledrum roll on low D, then at .14 s a bass drum, the charge
# and a thunderclap, with a low boom just before. From .17 s a bright tail rings on as the boom dies:
# a soft cymbal, a harp and glockenspiel run up the D major chord, two hand chimes.
def finale():
    roll = f.shape(played('timpani_roll', 38, 112, 1.5), [(0, .7), (.14, 1), (.5, .8), (1.5, 0)])
    boom = f.stage([
        (f.level(roll), 0, -3),
        (struck('bass_drum', 110, 1.2), .14, -4),
        (f.decay(hit(BLASTS + 'Large explosion with debris_CS_USC.flac', 0, 1.8), 2.4, after=.2), .14, 0),
        (f.decay(hit(THUNDER + 'Thunderclap; strong; distant; could be explo_CS_USC.flac', 0, 1.8), 2.4, after=.2), .14, -5),
        (f.speed(hit(LOG_DRUM, 0, 1.2), 2), .11, -8),
    ], seconds=1.85)
    tail = f.stage([(played('harp', n, 88, 1.5), .035 * i, 0, -.2) for i, n in enumerate((62, 69, 74, 78))]
                   + [(played('glock', n, 76, 1.5), .14 + .035 * i, 2, .25) for i, n in enumerate((86, 90, 93))]
                   + [(played('hand_chimes', n, 84, 1.6), .2 + .06 * i, 0, .3 * i - .15) for i, n in enumerate((74, 81))]
                   + [(f.high(struck('cymbal', 60, 1.6), 1500), 0, -2, .1)], seconds=1.68)
    mix = f.stage([(die(boom, .7, 1.6), 0, 0), (f.level(tail), .17, -6)], seconds=1.85)
    return placed(die(mix, 1.3), 1.85, -15)


# ---------------------------------------------------------------- doorKnock
# Knuckles on a wooden door, one knock: a knock from a film stage door, a second knock recorded close
# to a panel and laid a hair behind it for the hollow ring, and the small hard tick of the knuckle.
def door_knock():
    mix = f.stage([
        (f.low(hit(KNOCKS, 10.15, .34), 5000, 2), 0, 0),
        (f.narrow(hit(PANEL, .7, .34), .4), .003, -4),
        (f.decay(hit(IMPACT + 'Wood.flac'), .08), 0, -12, .1),
    ], seconds=.31)
    return die(mix, .12)


# ---------------------------------------------------------------- pillow
# A pillow thumping into something: a sack landing softly, the flap of heavy cloth on it, and the air
# pushed out of it: the rush of a tarp from its fullest moment on, slowed a little, dying away.
def pillow():
    air = f.speed(f.take(TARP, 4.68, .4), -4)
    mix = f.stage([
        (f.decay(hit(SANDBAG, 7.66, .31), .6, after=.06), 0, 0),
        (f.decay(hit(TARP, 8.54, .3), .4), .004, -5, -.1),
        (f.level(f.fade(air, .03, .3)), .01, -6, .15),
    ], seconds=.53)
    return die(mix, .3)


# ---------------------------------------------------------------- sleepBreath (loop)
# The sleeping hero. One gentle snore from a man asleep in a tent, low and rounded, fills the first half
# (.03-1.75 s); a short pause; then from 1.8 s a lighter breath drawn in through the nose. Both sit in the
# same small room and the cycle is laid three times, so the loop is cut from a breath that has a breath
# before and after it.
def sleep_breath():
    snore = f.speed(f.narrow(f.low(f.high(f.take(SNORING, 160.22, 2.2), 110), 1400, 4), .5), 4)
    nose = f.high(f.speed(f.take(BREATHING, 8.26, 1.16), -3), 500)
    cycle = [(f.level(f.fade(snore, .12, .45)), .03, 0, -.05), (f.level(f.fade(nose, .15, .3)), 1.8, -6, .05)]
    turns = f.stage([(x, at + 3.3 * turn, db, where) for turn in range(3) for x, at, db, where in cycle])
    return f.seamless(f.room(turns, 'Small Drum Room.wav', -24)[round(3.3 * f.RATE):], 3.3, blend=.02)


def build():
    rock, shard = FOLEY + 'rock_breaking_01.ogg', FOLEY + 'rock_breaking_03.ogg'
    return {
        'wood': [
            wood(hit(BOARD, .5, .3), hit(FOLEY + 'wood_hit_03.ogg'), hit(SPLINTERS, 2.8, .5), hit(STICK, 3.25, .2),
                 hit(FOLEY + 'wood_falling_02.ogg'), 1),
            wood(hit(FOLEY + 'wood_hit_02.ogg'), hit(FOLEY + 'wood_hit_01.ogg'), hit(CRACKS + 'crack04.mp3.flac', .18, .6, within=-10),
                 hit(FOLEY + 'wood_breaking_03.ogg', within=-12), hit(FOLEY + 'wood_falling_01.ogg', within=-8), -1),
        ],
        'stone': [
            stone(hit(STONE, .15, .8), hit(WALL, .1, .7), hit(FOLEY + 'hit_07.ogg'), hit(IMPACT + 'Stone.flac'),
                  hit(CRUNCH + 'impactcrunch02.mp3.flac'), f.speed(hit(rock), -3), bed(GRAVEL, 20.93, .6), 1),
            stone(hit(STONE, 6.6, .8), hit(BRICKS, 4.25, .8), hit(FOLEY + 'hit_02.ogg'), hit(FOLEY + 'hit_06.ogg'),
                  hit(CRUNCH + 'impactcrunch01.mp3.flac', within=-12), f.speed(hit(shard), -2), bed(GRAVEL, 40.82, .6), -1),
        ],
        'blast': [
            blast(hit(BLASTS + 'Dull explosion_CS_USC.flac', 0, 1.0), hit(POWDER, 8.9, .9),
                  hit(CRUNCH + 'impactcrunch03.mp3.flac'), bed(TORCH, 3.86, .46, head=.01), bed(FIRE, .3, .6, head=.005),
                  f.speed(hit(rock), -6), hit(FOLEY + 'falling_06.ogg'), 1),
            blast(hit(BLASTS + 'Heavy sharp explosion with reverb_CS_USC.flac', 0, 1.2), hit(POWDER, 1.2, .9),
                  hit(CRUNCH + 'impactcrunch04.mp3.flac', within=-12), bed(GAS, 10.38, 1.0, head=.01), bed(FIRE, 2.4, .6, head=.005),
                  f.speed(hit(FOLEY + 'breaking_03.ogg'), -4), hit(FOLEY + 'falling_05.ogg'), -1),
        ],
        'house': [house()],
        'castle': [castle()],
        'finale': [finale()],
        'doorKnock': [door_knock()],
        'pillow': [pillow()],
        'sleepBreath': [sleep_breath()],
    }
