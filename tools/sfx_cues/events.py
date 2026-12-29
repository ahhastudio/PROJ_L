"""The set pieces: the ending at the Demon Lord's castle, the giant cat and the World Tree bees.

Glass, ice and a slab for the barrier; tremolo strings, a coil and steam for the beam that will not stop;
a peacock and a studio monster for the Demon Lord; wind and falling dirt for what is left of him. The cat
is a cat and the bees are a bumblebee. Notes are played on recorded instruments, in D like the rest of the
game. Accents fall where src/ending-cinema.ts, src/render/giant-cat.ts and src/render/bees-view.ts put them.
"""
import numpy as np

from studio import foley as f

RATE = f.RATE
F = np.float32

USC = 'usc_SSE_Library_'
ICE_SLAB = USC + 'ICE/ICECrsh_Cement slab falling onto ice; ice crash;_CS_USC.flac'
ICE_DROP = USC + 'ICE/ICECrsh_Dropping large piece of ice onto cement;_CS_USC.flac'
ICE_CRACK = 'oga_ice-breakingshattering/IceShatters_0/IceShatters/LedasLuzta%s.ogg'
RAM = USC + 'WOOD/WOODImpt_Battering ram hits castle door; big wooden_CS_USC.flac'
GLASS_BELL = 'usc_SSE_Library_BELLS/BELLHand_Glass bell; medium size_CS_USC.flac'
TABLE_BELL = 'commons_pdsounds/Striking_a_bell_15cm_large.ogg'
GLASS_TINGS = 'commons_pdsounds/Binging_glass.ogg'
GLASS_BREAK = 'oga_glass-break/glass_breaking.wav'
BOTTLE = 'oga_breaking-bottle/Bottle Break.wav'
WINDOW = 'usc_Red_Library_Crashes/R28-11-Glass Windows Break.flac'
WINDOWS = 'usc_GOLD_TAPE_26_Crashes/G26-07-Windows Breaking.flac'
GLASS_SMALL = USC + 'GLASS/GLASCrsh_Small glass breaks_CS_USC.flac'
GLASS_TAKES = USC + 'GLASS/GLASBrk_Small & medium glass breaking; many takes_CS_USC.flac'
COIL = USC + 'ELECTRICITY/ELECSprk_Tesla coil sparking and humming_CHS_USC.flac'
STEAM = 'usc_GOLD_TAPE_39_Miscellaneous/G39-24-Steam Hiss.flac'
PEACOCK = 'oga_peacock-scream/peacockscream.flac'
CAMELS = USC + 'ANIMALS/ANMLWild_Camels grunt and call; birds in bg_CS_USC.flac'
MONSTER = USC + 'CREATURES/CREAMnstr_Big Baby monster calls; closer_CS_USC.flac'
STORM = 'oga_storm-arwen-2022/storm_arwen_2022.flac'
DESERT_WIND = USC + 'WIND/WIND_Gusty desert wind_CS_USC.flac'
DIRT = USC + 'DIRT_SAND/DIRTMvmt_Falling rock & dirt debris_CS_USC.flac'
PEBBLES = 'commons_pdsounds/Small_pebbles_on_concrete.ogg'
COIN = 'oga_coin-drop/coin_drop.flac'
COIN_SPIN = 'oga_fantasy-accessory-sfx-library/accessory/sfx/coin-spin-fall-01.wav'
TING = 'commons_pdsounds/Ting.ogg'
STONE = 'oga_80-cc0-rpg-sfx/80-CC0-RPG-SFX_0/item_stone_01.ogg'
LIGHT_WIND = 'usc_GOLD_TAPE_55_56_Weather-Wind/G56-31-Light Outdoor Wind.flac'
BLACKBIRDS = 'aporee_45003_51133_traouiero-blackbirds-evening/CAPSValleyTraoueroBlackbirdsEveningsbirds.flac'
CAT_MEOW = 'oga_cat-sfx/Cat 2.wav'
CAT_PURR = 'oga_cat-purr-meow/cat_purractive_loop.wav'
CAT_MEW_FOOD = 'oga_cat-purr-meow/cat_mewfood.wav'
CAT_MEW_PURR = 'oga_cat-purr-meow/cat_mewpurr.wav'
SAND_BAGS = 'usc_Red_Library_Impacts/R28-56-Sand Bags Dropped onto Wood Floor.flac'
CLOTH = 'oga_rpg-sound-pack/rpg_sound_pack/RPG Sound Pack/inventory/cloth-heavy.wav'
TARP = 'usc_Red_Library_Foley_Props_3/R24-18-Tent or Tarp Whoosh.flac'
BUMBLEBEE = 'commons_pdsounds/Hummel_bee.ogg'
BOING = USC + 'CARTOON/TOONBoing_Large spring snaps with a twang_CS_USC.flac'
DOOR_SPRING = 'oga_spring-sounds/door_springs/door springs/door spring - Region #5.wav'
BOW_STRING = 'commons_pdsounds/Deep_twang_of_loose_bow_string.ogg'
BALLOON = USC + 'CARTOON/TOONStrch_Stretching bow or balloon_CS_USC.flac'
PARTY_BLOWER = USC + 'WHISTLES/WHSTMisc-PARTY_Snake whistle; party favor_CS_USC.flac'
AIR_DUSTER = 'commons_pdsounds/Air_duster_short.ogg'

HALL, CHURCH, CONCERT, SALON, YARD = 'Masonic Lodge.wav', 'St Nicolaes Church.wav', 'Musikvereinsaal.wav', 'French 18th Century Salon.wav', 'Chateau de Logne, Outside.wav'


# ---------------------------------------------------------------- the editing bench
def clip(source, start=0.0, seconds=None, threshold=-40):
    """An excerpt with the silence before and after it cut away, at a common loudness."""
    return f.level(f.tight(f.take(source, start, seconds), threshold))


def played(instrument, midi, velocity=90, seconds=1.0, ring=True, keep=None):
    """A note on a recorded instrument, trimmed to its attack and brought to the common loudness."""
    x = f.tight(f.note(instrument, midi, velocity, seconds, ring=ring), -34)
    return f.level(x if keep is None else f.cut(x, 0, keep, tail=min(.25, keep / 3)))


def struck(name, velocity=90, keep=None, ring=None):
    """One stroke on a piece of percussion; ring shortens its tail (seconds to fall 60 dB)."""
    x = f.tight(f.piece(name, velocity), -34)
    x = x if ring is None else f.decay(x, ring)
    return f.level(x if keep is None else f.cut(x, 0, keep, tail=min(.25, keep / 3)))


def glide(x, bends):
    """A tape whose speed changes while it plays. bends: [(share of the recording 0..1, semitones)]."""
    n = len(x)
    rate = 2 ** (np.interp(np.linspace(0, 1, n), *zip(*bends)) / 12)
    clock = np.concatenate([[0.0], np.cumsum(1 / rate[:-1])])       # when each recorded sample is heard
    at = np.interp(np.arange(int(clock[-1])), clock, np.arange(n))
    i = at.astype(int)
    k = (at - i)[:, None]
    return (x[i] * (1 - k) + x[np.minimum(i + 1, n - 1)] * k).astype(F)


def drift(x, start, end):
    """Carry a sound across the stereo picture while it plays."""
    u = np.linspace(0, 1, len(x))[:, None]
    return (f.pan(x, start) * (1 - u) + f.pan(x, end) * u).astype(F)


def recede(x, hz=1600):
    """Let a sound go away from the listener: it dulls as it plays."""
    u = np.linspace(0, 1, len(x))[:, None] ** 1.5
    return (x * (1 - u) + f.low(x, hz) * u).astype(F)


def crumble(x, after, rate=(12, 21), depth=.92):
    """A fader chops the sound from `after` seconds on, faster and deeper, until it is in pieces."""
    end = len(x) / RATE
    points, t = [(0, 1), (after, 1)], after
    while t < end:
        u = (t - after) / (end - after)
        period = 1 / (rate[0] + (rate[1] - rate[0]) * u)
        floor = 1 - depth * min(1, 1.7 * u)
        points += [(t + .3 * period, 1), (t + .5 * period, floor), (t + .8 * period, floor), (t + period, 1)]
        t += period
    return f.shape(x, points)


def scatter(pieces, count, start, spread, seed, loud=(-7, -19), side=.65):
    """Small pieces falling one after another, dense at first: layers for stage().

    Chance only picks the piece and the moment; the later a piece falls, the quieter it is, and they
    land left and right in turn.
    """
    rng = np.random.default_rng(seed)
    out = []
    for i in range(count):
        q = rng.uniform(0, 1) ** 2
        piece = pieces[int(rng.integers(len(pieces)))]
        out.append((piece, start + q * spread, loud[0] + (loud[1] - loud[0]) * q, side * (1 if i % 2 else -1) * (.3 + .7 * (i % 5) / 4)))
    return out


def sparkle(notes, start, step, seed, instrument='glock', velocity=50, loud=-18, fall=6):
    """A few high notes one after another, a little uneven in time: layers for stage()."""
    rng = np.random.default_rng(seed)
    return [(played(instrument, midi, velocity, .6, keep=1.2), start + i * step + rng.uniform(-.2, .2) * step, loud - fall * i / max(1, len(notes) - 1), .5 * (1 if i % 2 else -1))
            for i, midi in enumerate(notes)]


# ---------------------------------------------------------------- the ending
def ward_clash():
    # The strike lands on the barrier: a slab coming down on ice with a bass drum under it and the weight of a
    # battering ram, and the barrier answers like a struck bowl: a glass hand bell rung once and left to ring
    # (tape-slowed until its tone is D), a hand chime on the same D holding the note under it, a wine-glass
    # ting on the hit, and tremolo cellos on a low D shuddering away.
    slab = f.decay(clip(ICE_SLAB, 0, 2.2, -26), 1.5)
    ram = f.low(f.decay(clip(RAM, 4.22, 1.3), 1.0), 500)
    drum = struck('bass_drum', 120, 1.4, ring=1.6)
    bell = f.high(f.speed(clip(GLASS_BELL, .13, 2.6), -5.4), 380, 4)
    bowl = f.decay(f.level(f.stage([(bell, 0, 0), (played('hand_chimes', 74, 110, 2.6), 0, 2)], 2.9)), 7.0)
    ting = clip(GLASS_TINGS, 12.77, .42)
    shudder = f.decay(played('cellos_trem', 38, 100, 1.4, ring=False, keep=1.5), 1.5)
    y = f.stage([(slab, 0, 0), (ram, 0, -5), (drum, 0, -3), (bowl, .004, 2, .12), (ting, .002, -7, -.1),
                 (shudder, .03, -10)], 1.9)
    return f.finish(f.room(y, HALL, -19), 1.7)


def ward_crack():
    # A seal gives: three ice cracks a few hundredths apart (left, middle, right), a lump of ice landing for
    # weight, two struck glasses ringing D and A, then a few slivers of glass dropping.
    first = f.decay(clip(ICE_CRACK % ''), .5)
    second = f.decay(f.cut(clip(ICE_CRACK % '4'), 0, .4), .32)
    third = f.decay(f.cut(clip(ICE_CRACK % '33'), 0, .5), .38)
    lump = f.low(f.decay(clip(ICE_DROP, .38, .6), .5), 700)
    ring_d = f.decay(f.speed(clip(GLASS_TINGS, 10.78, .42), 1.45), .7)
    ring_a = f.decay(f.speed(clip(GLASS_TINGS, 23.49, .3), -3.55), .6)
    slivers = clip(GLASS_SMALL, 2.80, .5)
    last = clip(GLASS_TAKES, 25.70, .25)
    y = f.stage([(first, 0, 0), (second, .028, -5, .3), (third, .062, -4, -.3), (lump, 0, -5), (ring_d, .004, -10, .2), (ring_a, .057, -13, -.2),
                 (slivers, .09, -15, .4), (last, .26, -17, -.4)], .8)
    return f.finish(y, .8)


def ward_shatter():
    # The whole barrier goes: a pane smashed close up, two windows breaking just behind it and a bottle, a
    # bass drum and the ice slab for the size of it; then the pieces come down, thick at first and thinning
    # out, with the last of them still tinkling as it ends.
    smash = clip(GLASS_BREAK)
    window = clip(WINDOW, 4.44, 1.9, -30)
    windows = clip(WINDOWS, 11.27, 1.65)
    bottle = clip(BOTTLE, .27, .8, -30)
    drum = struck('bass_drum', 120, 1.6, ring=1.8)
    slab = f.low(clip(ICE_SLAB, 0, 2.3, -26), 900)
    pieces = [clip(GLASS_TAKES, a, n) for a, n in [(8.94, .44), (17.38, .40), (25.70, .25), (30.11, .27), (32.42, .46), (51.77, .29), (53.09, .28),
                                                   (59.74, .42), (67.56, .24), (73.69, .30), (81.91, .33), (85.22, .46)]]
    early, settle = clip(GLASS_SMALL, .10, 1.2), clip(GLASS_SMALL, 8.04, 1.22)
    layers = [(smash, 0, 0), (window, 0, -3), (windows, .076, -4, .3), (bottle, .03, -7, -.3), (drum, 0, -2), (slab, 0, -6),
              (early, .3, -9, -.2), (settle, .95, -9, .25)]
    y = f.stage(layers + scatter(pieces, 26, .05, 1.5, 63) + scatter(pieces, 9, .7, 1.45, 64, loud=(-13, -21)), 2.5)
    return f.finish(f.room(y, HALL, -22), 2.3)


def lord_hold():
    # The Demon Lord catches the beam: a bass drum and clashed cymbals on the catch, then two seconds of
    # strain. Tremolo cellos and violins on D and A with a timpani roll, a sparking coil and steam, all on a
    # tape that runs faster and faster (up a major third by the end) and louder; bass and frame drum thumps
    # close in (.70 .98 1.22 1.42 1.58 1.70) and a cymbal played backwards rushes up into the light at 2.0.
    n = 2.05
    grow = lambda x: f.shape(x, [(0, .42), (.5 * n, .6), (n, 1)])
    strain = lambda x: f.cut(glide(x, [(0, 0), (.5, 1), (1, 4)]), 0, n, tail=.06)
    string = lambda name, midi: f.fade(played(name, midi, 105, 2.5, ring=False, keep=2.4), .03, 0)
    strings = f.stage([(string('cellos_trem', 38), 0, 0), (string('cellos_trem', 45), 0, -3, -.25), (string('violins_trem', 62), 0, -4, .25),
                       (string('violins_trem', 69), 0, -7, .4)], 2.4)
    roll = f.fade(played('timpani_roll', 38, 110, 2.5, ring=False, keep=2.4), .05, 0)
    coil, steam = clip(COIL, 3.0, 2.4), f.high(clip(STEAM, 4.2, 2.4), 900)
    catch = [(struck('bass_drum', 125, 1.0, ring=1.3), 0, 0), (struck('crash', 100, 1.4, ring=1.6), 0, -8, .2), (struck('frame_low', 110, .6), 0, -6, -.1)]
    bed = [(grow(strain(f.level(strings))), 0, -3), (grow(strain(roll)), 0, -7), (grow(strain(coil)), 0, -11, -.3), (grow(strain(steam)), 0, -14, .3)]
    thumps = []
    for i, at in enumerate((.70, .98, 1.22, 1.42, 1.58, 1.70)):
        thumps += [(struck('bass_drum', 75 + 9 * i, .5, ring=.6), at, -9 + .9 * i), (struck('frame_low', 70 + 8 * i, .4), at, -11 + .9 * i, .15 if i % 2 else -.15)]
    rush = f.backwards(f.cut(struck('cymbal', 120), .02, .5, tail=.3))
    y = f.stage(catch + bed + thumps + [(rush, 1.52, -5)], 2.25, tail=.16)
    return f.finish(f.room(y, HALL, -20), 2.25)


def light_swallow():
    # Light swallows everything: clashed cymbals and a soft bass drum where it bursts, a suspended cymbal for
    # the white of it, tremolo violins blooming on D, A and a high D, and a small table bell ringing D
    # through the wash; all of it in a church, falling away over two seconds.
    burst = struck('crash', 110, 2.5, ring=3.2)
    white = f.high(struck('cymbal', 120, 2.5, ring=3.6), 700)
    drum = f.low(struck('bass_drum', 100, 1.5, ring=1.6), 300)
    bloom = lambda midi: f.shape(played('violins_trem', midi, 105, 2.0, ring=False, keep=2.5), [(0, 0), (.06, .5), (.28, 1), (1.0, .8), (2.4, 0)])
    bell = f.decay(f.speed(clip(TABLE_BELL, 46.28, 2.4), 1.0), 2.4)
    y = f.stage([(burst, 0, -2), (white, .01, -3, .2), (drum, 0, -4), (bloom(74), 0, -3, -.3), (bloom(81), 0, -4, .3), (bloom(86), 0, -6),
                 (bell, .02, -10, -.15)], 2.6)
    y = f.shape(f.room(y, CHURCH, -11), [(0, 1), (1.7, .85), (2.55, 0)])
    return f.finish(y, 2.6)


def lord_scream():
    # Pierced. A strangled "kweeeek": a peacock's scream on slowed tape. Two choked gulps of disbelief at 1.0
    # and 1.2: camel grunts cut short. Then the howl from 1.6: a studio "big baby monster" call, slowed, its
    # tape running down as it goes, chopped into pieces by the fader as he breaks up. In the throne hall.
    kweek = f.tilt(f.speed(clip(PEACOCK), -3), 3200, -4)
    kweek = f.cut(kweek, 0, .9, tail=.16)
    gulp = lambda start, seconds: f.low(f.cut(f.speed(clip(CAMELS, start, .45), 4), 0, seconds, tail=.05), 3000)
    howl = glide(f.speed(clip(MONSTER, 8.28, 1.8), -4), [(0, -3), (.12, 0), (.5, 0), (1, -7)])
    howl = f.fade(crumble(f.cut(howl, 0, 2.25, tail=.02), 1.0), 0, .7)
    y = f.stage([(kweek, 0, 0), (gulp(.33, .17), 1.0, -7, -.1), (gulp(6.62, .15), 1.2, -8, .1), (howl, 1.6, -1)], 3.9)
    return f.finish(f.room(y, HALL, -15), 3.9)


def dust_away():
    # A gale takes him apart: storm wind in stereo over a gusty desert wind, grit carried in it (falling
    # dirt, twice over, and a scatter of pebbles) thickest in the middle. By 3.3 the gale has dropped, and
    # three soft notes are left on a kalimba and a vibraphone: F sharp, E, D at 3.00, 3.42 and 3.92.
    n = 3.3
    blow = lambda x: f.shape(f.cut(x, 0, n, tail=.3), [(0, 0), (.5, 1), (n - 1.1, 1), (n, 0)])
    storm = blow(f.level(f.tilt(f.high(clip(STORM, 56.0, 3.6), 140), 1000, 7)))
    desert = blow(f.level(f.tilt(f.high(clip(DESERT_WIND, 13.6, 3.6), 160), 1000, 5)))
    grit = lambda start, seconds: f.swell(f.high(clip(DIRT, start, seconds), 1300), .5)
    pebbles = f.fade(f.high(clip(PEBBLES, .85, .9), 700), .01, .1)
    note = lambda midi: f.stage([(played('kalimba', midi, 62, .8, keep=1.4), 0, 0), (played('vibes', midi, 50, .8, keep=1.4), .004, -8)])
    notes = f.room(f.stage([(note(78), 0, 0, -.15), (note(76), .42, -1), (note(74), .92, -1, .15)], 2.0), SALON, -15, extra=0)
    y = f.stage([(storm, 0, 0), (desert, 0, -4), (grit(.35, 1.5), .5, -3, -.35), (grit(5.6, 1.5), 1.2, -3, .35), (pebbles, 1.0, -8, .2),
                 (pebbles, 1.9, -11, -.3), (notes, 3.0, -8)], 4.7, tail=.55)
    return f.finish(y, 4.7)


def crown_clink():
    # The crown lands on the stone floor: a coin dropped on a table, slowed a little for a heavier thing,
    # with a dull stone knock under it; a struck "ting" and a small table bell (both tape-tuned to D) ring on.
    # The coin's own next bounce is moved to .14, and it rattles round to rest like a spun coin.
    drop = f.speed(clip(COIN, .46, .34), -2)
    land, hop = f.cut(drop, 0, .1, tail=.02), f.cut(drop, .104, .26, head=.004, tail=.08)
    stone = f.cut(clip(STONE, .13, .32, -20), 0, .2, tail=.08)
    ting = f.speed(clip(TING, .3, .7), -.93)
    bell = f.decay(f.speed(clip(TABLE_BELL, 46.28, 1.0), 1.0), 1.5)
    rattle = f.fade(clip(COIN_SPIN, .78, .5), .05, .2)
    y = f.stage([(land, 0, 0), (stone, .001, -9), (ting, .002, -1, .12), (bell, .002, -3, -.15), (hop, .14, -4, .1), (ting, .142, -13, -.1),
                 (rattle, .3, -18, -.1)], .9)
    return f.finish(y, .9)


def crown_dust():
    # The crown goes to dust: dry dirt trickling down, swelling and thinning, a few pebbles in it, with a
    # sparkle of soft glockenspiel notes and two that stay a moment, A and D, at half a second.
    trickle = f.swell(f.high(f.cut(clip(DIRT, 5.75, 1.3), 0, 1.25), 2200), .38)
    under = f.swell(f.high(f.cut(clip(DIRT, .4, 1.2), 0, 1.1), 1200), .45)
    pebbles = f.fade(f.high(clip(PEBBLES, .85, .9), 900), .01, .1)
    stay = [(played('glock', 93, 64, .8, keep=1.0), .5, -9, -.2), (played('glock', 98, 60, .8, keep=.95), .55, -10, .25)]
    y = f.stage([(trickle, 0, 0), (under, .05, -5, -.3), (pebbles, .12, -9, .3)] + sparkle([86, 90, 93, 88, 95, 98], .06, .13, 72, loud=-17) + stay, 1.5)
    return f.finish(f.room(y, SALON, -20, extra=0), 1.5)


def sky_open():
    # The sky opens: a soft bass drum and a breath of wind, then strings and horn through three slow chords,
    # each fuller than the last (D at .10, G at .95, D over A from 1.60), a harp running up into the last
    # one, a glockenspiel answering D A B D at 1.65 and hand chimes glinting above it. As the chord lets go
    # a blackbird is singing again.
    held = lambda name, midi, seconds, velocity: f.fade(played(name, midi, velocity, seconds, ring=False, keep=seconds + .8), .22, 0)
    chords = []
    for at, seconds, loud, velocity, voices in [(.10, .9, -7, 60, [('cellos', 50), ('violas', 57), ('violins', 62), ('horn', 50)]),
                                                (.95, .7, -4, 75, [('cellos', 55), ('violas', 59), ('violins', 62), ('horn', 55)]),
                                                (1.60, 1.35, 0, 95, [('cellos', 57), ('violas', 62), ('violins', 66), ('violins', 69), ('horn', 62)])]:
        for i, (name, midi) in enumerate(voices):
            chords.append((held(name, midi, seconds, velocity), at, loud - (7 if name == 'horn' else 2 + i), 0 if name == 'horn' else (-.35, -.1, .25, .4)[i]))
    harp = [(played('harp', midi, 84, .8, keep=1.6), 1.36 + .05 * i, -8 + i, -.3 + .15 * i) for i, midi in enumerate((62, 69, 74, 78, 81))]
    bells = [(played('glock', midi, 70, .8, keep=1.5), 1.65 + .1 * i, -10, .1 * i) for i, midi in enumerate((86, 93, 95, 98))]
    glints = sparkle([98, 93, 100, 95, 90, 98, 93, 100, 86, 98], 2.1, .15, 74, instrument='hand_chimes', velocity=70, loud=-15, fall=7)
    drum = f.low(struck('bass_drum', 90, 1.8, ring=2.0), 400)
    music = f.room(f.stage([(drum, 0, -5)] + chords + harp + bells + glints, 4.3), CONCERT, -12, extra=0)
    wind = f.shape(f.high(clip(LIGHT_WIND, 6.0, 2.6), 150), [(0, 0), (.06, 1), (2.4, 0)])
    birds = f.shape(f.high(clip(BLACKBIRDS, 48.3, 2.2), 900), [(0, 0), (.6, 1), (1.75, 1), (2.15, 0)])
    y = f.stage([(music, 0, 0), (wind, 0, -14), (birds, 2.05, -8)], 4.2, tail=.3)
    return f.finish(y, 4.2)


# ---------------------------------------------------------------- the giant cat
def cat_meow():
    # A sung meow: one real meow on slowed tape (three semitones down, for a cat the size of a house),
    # out in the yard.
    meow = f.high(f.speed(clip(CAT_MEOW), -3), 140)
    return f.finish(f.room(f.stage([(meow, .01, 0)], 1.5), YARD, -22, extra=0), 1.5)


def cat_purr():
    # A purr, close: a real purr slowed three semitones, its rattle lifted over its rumble, rising and
    # settling like one breath, with a small questioning "mrr?" in the middle of it (.75).
    purr = f.tilt(f.high(f.speed(clip(CAT_PURR, 1.0, 1.42), -3), 85, 4), 400, 6)
    purr = f.level(f.shape(f.cut(purr, 0, 1.62), [(0, 0), (.14, .5), (.75, 1), (1.1, .9), (1.62, 0)]))
    mrr = f.fade(f.high(f.speed(clip(CAT_MEW_FOOD, .05, .37), -3), 200), .012, .04)
    return f.finish(f.stage([(purr, .02, 0), (mrr, .75, -15, .15)], 1.7), 1.7)


def cat_pounce():
    # The chirrup of a cat about to jump: a real "mrrr-ow" trill, slowed two semitones.
    trill = f.high(f.speed(clip(CAT_MEW_PURR, .02, .66), -2), 200)
    return f.finish(f.stage([(f.cut(trill, 0, .69, tail=.08), .004, 0)], .7), .7)


def cat_poof():
    # A soft poof as it settles: a sandbag let down, a heavy cloth and the puff of a tarp for the air going
    # out of it; then three kalimba notes stepping down (F sharp, E, D) and a few glockenspiel glints.
    bag = f.low(f.decay(clip(SAND_BAGS, 6.40, .7), .6), 1400)
    cloth = clip(CLOTH)
    puff = f.decay(f.high(clip(TARP, 4.44, 1.0, -30), 250), .9)
    steps = [(played('kalimba', midi, 70, .5, keep=.8), .16 + .076 * i, -13, -.25 + .25 * i) for i, midi in enumerate((90, 88, 86))]
    y = f.stage([(bag, 0, 0), (cloth, .004, -4, -.2), (puff, .006, -4, .2)] + steps + sparkle([86, 93, 90, 98], .34, .09, 26, loud=-20, fall=4), 1.3)
    return f.finish(f.room(y, YARD, -22, extra=0), 1.3)


# ---------------------------------------------------------------- the World Tree bees
def bee_buzz():
    # A fat bumblebee drifts by, left to right: one real bumblebee on a slowed tape that speeds up as it
    # nears and sags as it leaves, loudest a little before the middle.
    bee = f.high(clip(BUMBLEBEE, 15.60, 1.25, -60), 90)
    bee = glide(bee, [(0, -6), (.38, -1.5), (.58, -1), (.8, -5), (1, -7)])
    n = len(bee) / RATE
    bee = f.shape(bee, [(0, 0), (.38 * n, 1), (.6 * n, .85), (n, 0)])
    return f.finish(f.stage([(drift(f.level(bee), -.5, .5), .01, 0)], 1.45), 1.45)


def bee_tease():
    # "Bzz-bzz!": two short bursts of the same bumblebee taking off, the second longer and a fourth higher.
    first = f.cut(f.speed(f.high(clip(BUMBLEBEE, 15.39, .24, -60), 90), 1), 0, .19, head=.012, tail=.04)
    second = f.cut(f.speed(f.high(clip(BUMBLEBEE, 19.46, .46, -60), 90), 6), 0, .30, head=.012, tail=.06)
    return f.finish(f.stage([(first, .003, -2, -.1), (second, .25, 0, .14)], .66), .66)


def bee_hit():
    # Knocked out of the air: a big spring twangs (a door spring snapping with it) over the deep thud of a
    # slack bowstring. From .22 the bee goes off like a let-go balloon: a party blower's razz and the
    # squeal of stretched balloon rubber on a tape that climbs and wobbles, with air hissing out, all
    # going away to nothing by 2.1, where two glockenspiel notes (A, D) and a few glints mark the star.
    star = 2.1
    twang, snap = clip(BOING, 2.80, .72), clip(DOOR_SPRING)
    thud = f.decay(clip(BOW_STRING, 9.26, .76), .7)
    n = star - .22
    bends = [-3.0, -1.4, -1.1, -1.7, -2.5, -2.9, -2.6, -1.6, -.4, .7, 1.3, 1.5, 1.3, 1.0, .9, 1.1, 1.7, 2.6, 3.6, 4.4, 5.0, 5.4, 5.5, 5.5, 5.6]
    loops = [(k / (len(bends) - 1), semitones) for k, semitones in enumerate(bends)]      # the tape speed, drawn by hand: up in loops
    away = lambda x, power=1.0: f.shape(f.cut(x, 0, n, tail=.1), [(n * k / 12, (1 - k / 12) ** power) for k in range(13)])
    razz = f.fade(away(recede(glide(clip(PARTY_BLOWER, 4.10, 2.5), loops), 2400)), .012, 0)
    squeal = f.fade(away(recede(glide(f.backwards(clip(BALLOON, .95, 2.4)), loops))), .015, 0)
    hiss = f.fade(away(f.high(clip(AIR_DUSTER, 1.5, 1.7, -60), 2000), 1.5), .02, 0)
    notes = [(played('glock', 93, 76, .6, keep=.5), star, -9, -.15), (played('glock', 98, 76, .6, keep=.45), star + .05, -9, .2)]
    y = f.stage([(twang, .01, 0), (snap, .02, -7, .2), (thud, .01, -2), (drift(f.level(razz), 0, .45), .22, -3), (drift(f.level(squeal), .1, .5), .22, -5),
                 (hiss, .22, -15, .3)] + notes + sparkle([91, 95, 93, 98], star + .06, .05, 32, loud=-19, fall=4), 2.6)
    return f.finish(y, 2.6)


def build():
    return {'wardClash': [ward_clash()], 'wardCrack': [ward_crack()], 'wardShatter': [ward_shatter()], 'lordHold': [lord_hold()],
            'lightSwallow': [light_swallow()], 'lordScream': [lord_scream()], 'dustAway': [dust_away()], 'crownClink': [crown_clink()],
            'crownDust': [crown_dust()], 'skyOpen': [sky_open()],
            'catMeow': [cat_meow()], 'catPurr': [cat_purr()], 'catPounce': [cat_pounce()], 'catPoof': [cat_poof()],
            'beeBuzz': [bee_buzz()], 'beeTease': [bee_tease()], 'beeHit': [bee_hit()]}
