"""Interface, reward and notice sounds.

These are the game's small pieces of music: taps, chimes and fanfares in D major, built on the yard theme's
motif (D A B F# E D). They are played on the recorded instruments of the score (marimba, kalimba, harp,
glockenspiel, xylophone, woodwind, brass, drums) with a few recorded props: coins, a cork, paper, a slide whistle and a cow horn.
"""
from functools import lru_cache

import numpy as np

from studio import foley as f

STEP = {'c': 0, 'd': 2, 'e': 4, 'f': 5, 'g': 7, 'a': 9, 'b': 11}
SALON = 'French 18th Century Salon.wav'
STAGE = 'Scala Milan Opera Hall.wav'
OUTSIDE = 'Chateau de Logne, Outside.wav'
OPEN = .5       # the bubble or the seal of a relic breaks here; the reveal on screen uses the same time


def midi(name):
    """'f#5' -> 78. c4 is middle C."""
    return STEP[name[0]] + name.count('#') + 12 * (int(name[-1]) + 1)


@lru_cache(None)
def firm(instrument, key):
    """How loud a firm note is on this instrument, so that players balance as they would in one room."""
    y = f.piece(instrument, 100) if key is None else f.note(instrument, key, 100, 1.0)
    return f.loudest(y)


def play(instrument, notes, at=0.0, gap=0.0, vel=88, db=0.0, hold=None, grow=0.0, where=0.0, seed=0, loose=.004):
    """Notes on one instrument, as layers for f.stage. gap is the time between them; 0 plays a chord.

    hold stops each note after that many seconds; without it struck and plucked notes ring. grow is added
    to the strength of each later note. No two notes land exactly together or equally hard.
    """
    rng = np.random.default_rng(seed + sum(map(ord, instrument)))
    keys = [midi(n) for n in notes.split()]
    ref = firm(instrument, int(np.median(keys)))
    out = []
    for i, key in enumerate(keys):
        strength = int(np.clip(vel + grow * i + rng.normal(0, 3), 20, 127))
        y = f.note(instrument, key, strength, hold or 1.0, ring=hold is None, seed=int(rng.integers(1 << 30)))
        out.append((y / ref, max(0, at + i * gap + rng.normal(0, loose)), db, where))
    return out


def hit(name, at=0.0, vel=90, db=0.0, where=0.0, seed=0):
    """One stroke on a piece of percussion."""
    return [(f.piece(name, vel, seed) / firm(name, None), at, db, where)]


def prop(source, start=0.0, seconds=None, at=0.0, db=0.0, where=0.0, semitones=0.0, edit=None):
    """A recorded prop, trimmed to its start and levelled so that db is against a firm note."""
    x = f.tight(f.take(source, start, seconds))
    if semitones:
        x = f.speed(x, semitones)
    if edit:
        x = edit(x)
    return [(f.level(x), at, db, where)]


def cue(layers, seconds, room=SALON, wet=-17, ring=None, width=.5):
    """Mix the layers in a room. ring makes the instruments die away that fast, as if damped by hand.

    Small sounds are kept close to the middle: bars recorded with widely spaced microphones would thin
    out on a single speaker otherwise.
    """
    x = f.narrow(f.stage(layers, seconds=seconds + .3, tail=0), width)
    if ring:
        x = f.decay(x, *ring) if isinstance(ring, tuple) else f.decay(x, ring)
    if room:
        x = f.room(x, room, wet_db=wet, extra=0)
    return f.finish(x, seconds)


def shimmer(at, count, low, high, vel, seed, db=-9):
    """A scatter of high glockenspiel notes from the scale, thinning out as it falls quiet."""
    rng = np.random.default_rng(seed)
    scale = [m for m in range(midi(low), midi(high) + 1) if m % 12 in (2, 4, 6, 9, 11)]
    out = []
    for i in range(count):
        key = int(rng.choice(scale))
        strength = int(np.clip(vel * (1 - .5 * i / count), 25, 110))
        y = f.note('glock', key, strength, 1.0, seed=int(rng.integers(1 << 30))) / firm('glock', 91)
        out.append((y, at + i * .055 + rng.uniform(0, .02), db, float(rng.uniform(-.45, .45))))
    return out


def tada(at, notes, vel=92, brass=-7, wood=-5):
    """The toy band's short chord: mallets with a tongued clarinet and trumpet."""
    bars = 'xylophone' if min(midi(n) for n in notes.split()) >= 72 else 'marimba'
    return (play(bars, notes, at, vel=vel, where=-.15)
            + play('clarinet_short', notes, at, vel=vel - 6, db=wood, where=.2)
            + play('trumpet_short', notes, at, vel=vel - 10, db=brass, where=.3))


def held(at, notes, seconds, vel=90, brass=-7, wood=-5):
    """The same chord, held."""
    bars = 'xylophone' if min(midi(n) for n in notes.split()) >= 72 else 'marimba'
    return (play(bars, notes, at, vel=vel, where=-.15)
            + play('clarinet', notes, at, vel=vel - 6, db=wood, hold=seconds, where=.2)
            + play('trumpet', notes, at, vel=vel - 12, db=brass, hold=seconds, where=.3))


# ---------------------------------------------------------------- buttons and menus
def taps():
    # A soft mallet on a marimba bar (B4) with the small pop of a fingertip: one for each of three strokes.
    out = []
    for i, (pop, vel) in enumerate([(2, 80), (1, 76), (8, 84)]):
        layers = play('marimba', 'b4', vel=vel + 10, seed=i) + prop(f'first_bank/pops/pop{pop}.wav', db=-10, semitones=-3)
        out.append(cue(layers, .15, wet=-22, ring=(.2, .02), width=.3))
    return out


def menu_moves():
    # A fingertip on a small dry block of wood, a semitone apart so that moving through a menu has a shape.
    out = []
    for i, semitones in enumerate([0, -1, 1]):
        block = f.speed(f.piece('woodblock', 58 + 4 * i, seed=i), semitones) / firm('woodblock', None)
        out.append(cue([(block, 0, 0), *hit('claves', .001, 40, -16, seed=i)], .105, room=None, ring=.09, width=.3))
    return out


def chimes():
    made = {}
    # Thumbs on a kalimba: up for joining, down for leaving.
    made['join'] = [cue(play('kalimba', 'd4 a4 b4', gap=.054, vel=84, grow=5), .34, ring=(.5, .15))]
    made['leave'] = [cue(play('kalimba', 'f#4 e4 d4', gap=.047, vel=86, grow=-7, seed=1), .34, ring=(.45, .14))]
    # Two dull low marimba notes and a muted hand drum: no.
    made['denied'] = [cue(play('marimba', 'f#3 c#3', gap=.069, vel=74, seed=2)
                          + hit('frame_low_muted', 0, 70, -8), .34, wet=-22, ring=(.4, .08))]
    # Harp up the chord with one glockenspiel note on top.
    made['upgrade'] = [cue(play('harp', 'd4 a4 b4 d5', gap=.076, vel=88, grow=4, seed=3)
                           + play('glock', 'd6', .228, vel=66, db=-9, where=.2), .64, ring=(.9, .3))]
    # The motif on harp, the glockenspiel joining for its second half.
    made['hire'] = [cue(play('harp', 'd4 a4 b4 f#5 e5 d5', gap=.089, vel=88, grow=2, seed=4)
                        + play('glock', 'f#6 e6 d6', .267, gap=.089, vel=64, db=-10, where=.2, seed=4)
                        + play('harp', 'd3', 0, vel=70, db=-6, where=-.2), 1.16, ring=(1.6, .5))]
    # Marimba, then kalimba answering a fourth up.
    made['ready'] = [cue(play('marimba', 'a4', vel=84) + play('kalimba', 'a4 d5', .004, gap=.056, vel=86, db=-2, seed=5),
                         .45, ring=(.7, .15))]
    # Harp and glockenspiel climb to the high A.
    made['best'] = [cue(play('harp', 'a4 b4 d5 a5', gap=.082, vel=88, grow=4, seed=6)
                        + play('glock', 'a5 b5 d6 a6', gap=.082, vel=62, grow=5, db=-9, where=.2, seed=6),
                        1.03, ring=(1.5, .45))]
    # The motif broadly on marimba and glockenspiel, landing on a harp chord and a triangle.
    last = 6 * .123
    made['victory'] = [cue(play('marimba', 'd4 a4 b4 f#5 e5 d5 d6', gap=.123, vel=92, grow=2, seed=7, where=-.15)
                           + play('glock', 'd6 a6 b6 f#6 e6 d6 d7', gap=.123, vel=64, grow=3, db=-9, where=.25, seed=7)
                           + play('harp', 'd3 a3 d4 f#4 a4', last, gap=.014, vel=86, db=-2, seed=7)
                           + hit('triangle', last, 70, -12, .3), 1.68, wet=-15, ring=(2.2, 1.0))]
    # Plucked strings walk sadly down, a bassoon limps along, a soft kettledrum closes the door.
    made['defeat'] = [cue(play('violas_pizz', 'd4 a4 g#4 g4 d4', gap=.139, vel=84, grow=-3, seed=8, where=.15)
                          + play('bassoon_short', 'd3 a3 g#3 g3 d3', gap=.139, vel=76, grow=-3, db=-6, where=-.2, seed=8)
                          + play('cellos_pizz', 'd3', 5 * .139, vel=84, seed=8)
                          + play('timpani', 'd2', 5 * .139, vel=58, db=-7), 1.45, room=STAGE, wet=-15)]
    return made


def coins():
    # A real coin's clink over two bright xylophone notes, D then A. The game raises the pitch as coins chain.
    out = []
    for i, coin in enumerate([1, 5, 9]):
        layers = (play('xylophone', 'd5 a5', gap=.038, vel=86, seed=20 + i)
                  + prop(f'oga_12-coin-sound-effects/coins_-_starninjas/coin.{coin}.ogg', db=-9, where=.15))
        out.append(cue(layers, .235, wet=-22, ring=(.35, .06)))
    return out


# ---------------------------------------------------------------- relics
def common():
    # A dream bubble swells (water bubbling up, louder and louder) and pops into three droplets,
    # then a music-box phrase on the glockenspiel over a guitar chord.
    t = OPEN + .1
    swell = f.swell(f.cut(f.take('oga_bubble-sound-effects/bubbles-loop1-amp.wav'), 3.12, OPEN), .82)
    layers = [(f.level(swell), 0, -10)]
    layers += prop('oga_bubble-sound-effects/bubbles-single2.wav', at=.12, db=-14, where=-.2)
    layers += prop('oga_bubble-sound-effects/bubbles-single1.wav', at=.3, db=-12, where=.2)
    layers += prop('first_bank/pops/pop4.wav', at=OPEN, db=-5)
    layers += prop('commons_pdsounds/Mouth_pop.ogg', 2.45, .2, at=OPEN + .002, db=-10)
    for gap, note, vel in [(.07, 'b6', 60), (.12, 'f#7', 52), (.19, 'd7', 46)]:
        layers += play('glock', note, OPEN + gap, vel=vel, db=-10, where=.3)
    layers += play('glock', 'd6 a6 b6', t, gap=.075, vel=70, db=-1, seed=30)
    layers += play('glock', 'a6', t + .24, vel=76, db=-1, seed=31)
    layers += play('guitar', 'd4 f#4 a4', t + .24, gap=.012, vel=70, db=-7, where=-.2, seed=30)
    return cue(layers, 2.0, ring=(2.4, 1.0))


def rare():
    # Old stone groans (a cave roof giving way, slowed) and cracks three times; the crystal seal shatters
    # (ice and glass); the motif on the music box, a chord, a guitar and a falling sparkle.
    t = OPEN + .14
    groan = f.low(f.speed(f.take('oga_cave-in/cave_in_-_starninjas_0.ogg', .2, 1.0), -5), 600)
    groan = f.shape(groan[:round(OPEN * f.RATE)], [(0, 0), (.25, .25), (OPEN - .02, 1), (OPEN, .0)])
    layers = [(f.level(groan), 0, -14)]
    cracks = f.take('oga_rockbreaking/rock_breaking.flac')
    found = f.events(cracks, gap=.05)
    for (start, end), at, db in zip(found, [.14, .29, .4], [-13, -10, -7]):
        layers.append((f.level(f.tight(f.cut(cracks, start, min(.2, end - start)))), at, db, .15 * (1 - 2 * (at > .2))))
    layers += prop('oga_ice-breakingshattering/IceShatters_0/IceShatters/LedasLuzta2.ogg', at=OPEN, db=-4,
                   edit=lambda x: f.decay(x, .8))
    layers += prop('oga_glass-break/glass_breaking.wav', at=OPEN + .01, db=-8, where=.2, edit=lambda x: f.decay(x, .7))
    layers += hit('bass_drum', OPEN, 60, -10)
    layers += shimmer(OPEN + .02, 9, 'g6', 'g7', 58, 12, db=-12)
    layers += play('glock', 'd6 a6 b6 f#6 e6 d6', t, gap=.06, vel=68, grow=3, db=1, seed=40)
    layers += play('glock', 'd6 f#6 a6', t + .4, gap=.01, vel=72, db=-3, seed=41)
    layers += play('guitar', 'd3 a3 d4 f#4', t + .4, gap=.014, vel=72, db=-6, where=-.2, seed=40)
    layers += shimmer(t + .55, 7, 'd6', 'a6', 52, 1, db=-11)
    return cue(layers, 2.6, ring=(3.0, 1.4))


def epic():
    # A snare roll into three quick calls, then the toy band's full D chord with tuba, drum and cymbal,
    # a glockenspiel run and a sparkle.
    t, a = .01, .66
    layers = []
    for i in range(4):
        layers += hit('snare', t + i * .06, 56 + 10 * i, -2 + i, seed=i)
    for i, note in enumerate(['d5', 'a5', 'b5']):
        layers += tada(t + .24 + i * .13, note, vel=86 + 3 * i)
    layers += held(a, 'd5 f#5 a5', .7, vel=96)
    layers += play('tuba_short', 'd2', a, vel=90, db=-3)
    layers += hit('crash', a, 76, -11, .25) + hit('bass_drum', a, 84, -5)
    layers += play('glock', 'd6 f#6 a6 d7', a + .1, gap=.09, vel=74, grow=4, db=-6, where=.25, seed=50)
    layers += shimmer(a + .5, 12, 'a5', 'a6', 60, 2)
    return cue(layers, 2.4, room=STAGE, wet=-14, ring=(3.0, 1.5), width=.85)


def legendary():
    # A longer roll, a marching fanfare (D, D, D, up, then E minor to A), and the broad D chord with strings,
    # tuba, drum, cymbal and a hand clap; the glockenspiel runs up and back, and a long sparkle falls.
    t, a = .01, .34
    layers = []
    for i in range(6):
        layers += hit('snare', t + i * .055, 50 + 8 * i, -4 + i, seed=i)
    for at, notes in [(0, 'd4 f#4 a4'), (.14, 'd4 f#4 a4'), (.24, 'd4 f#4 a4'), (.36, 'f#4 a4 d5'),
                      (.64, 'e4 g4 b4'), (.8, 'e4 a4 c#5')]:
        layers += tada(a + at, notes, vel=86, brass=-9)
        layers += hit('snare', a + at, 74, -10, seed=round(at * 100))
    for at, note in [(0, 'd2'), (.36, 'd2'), (.64, 'g2'), (.8, 'a2')]:
        layers += play('tuba_short', note, a + at, vel=86, db=-4)
    e = a + 1.06
    layers += held(e, 'f#4 a4 d5 f#5', 1.15, vel=104, brass=-4, wood=-3)
    layers += play('tuba', 'd2', e, vel=90, db=-3, hold=.8)
    layers += play('violins', 'd4 f#4 a4', e, vel=84, db=-8, hold=1.1, where=-.3)
    layers += hit('crash', e, 86, -9, .3) + hit('bass_drum', e, 92, -4) + hit('clap', e, 80, -10, -.2)
    layers += play('glock', 'a5 d6 f#6 a6 d7 a6 f#6 d6', e + .12, gap=.085, vel=76, grow=1, db=-6, where=.25, seed=60)
    layers += shimmer(e + .75, 20, 'a5', 'd7', 62, 3)
    return cue(layers, 3.9, room=STAGE, wet=-13, ring=(4.5, 2.6), width=.85)


# ---------------------------------------------------------------- the buff box
WHISTLE = 'oga_slide-whistle-down/79671__joedeshon__slide-whistle-down-01.wav'


def popper(at, db):
    """A party popper: a cork's crack, a thump in the chest and a spray of paper."""
    return (prop('oga_cork/cork.flac', at=at, db=db)
            + hit('clap', at, 86, db - 5)
            + hit('bass_drum', at, 56, db - 8)
            + prop('oga_various-paper-sound-effects/sounds_6/WAV/Paper Crushed - 1.wav', at=at + .03, db=db - 9,
                   where=.25, edit=lambda x: f.decay(f.high(x, 2500), .7)))


def box_arrive():
    # Two calls on the glockenspiel, a real slide whistle falling as the parachute comes down, two notes to land.
    layers = play('glock', 'a5 d6 a5 d6', .01, gap=.1, vel=72, db=-3, seed=70)
    layers += prop(WHISTLE, at=.42, db=-9, where=-.1)
    layers += play('glock', 'd6 f#6', 1.5, gap=.008, vel=70, db=-3, seed=71)
    return cue(layers, 2.1, ring=(2.6, 1.5))


def box_sky():
    # Hit in the air: the popper and a cymbal, the slide whistle shooting up, a four-chord fanfare with tuba,
    # a clap and a drum on the last, a glockenspiel run and a long sparkle.
    t, a = .01, .31
    layers = popper(t, 5) + hit('crash', t, 80, -8, .3)
    rise = f.backwards(f.cut(f.take(WHISTLE), .2, .34, head=.05, tail=.02))      # the falling slide, run backwards
    layers.append((f.level(rise), t + .05, -11, -.25))
    for at, notes in [(0, 'a4 d5 f#5'), (.13, 'a4 d5 f#5'), (.26, 'b4 e5 g5')]:
        layers += tada(a + at, notes, vel=90)
    layers += held(a + .4, 'd5 f#5 a5', .8, vel=96)
    for at, note in [(0, 'd2'), (.26, 'a2'), (.4, 'd2')]:
        layers += play('tuba_short', note, a + at, vel=86, db=-4)
    layers += hit('clap', a + .4, 84, -9, -.2) + hit('bass_drum', a + .4, 86, -5)
    layers += play('glock', 'd6 f#6 a6 d7 f#6 a6 d7', a + .46, gap=.07, vel=74, grow=2, db=-6, where=.25, seed=80)
    layers += shimmer(a + .8, 18, 'a5', 'd7', 62, 11)
    return cue(layers, 3.1, room=STAGE, wet=-14, ring=(3.6, 1.9), width=.85)


def box_ground():
    # Opened on the ground: a smaller popper and a pop, two little chords and three music-box notes.
    t = .01
    layers = popper(t, 1) + prop('first_bank/pops/pop6.wav', at=t + .02, db=-3)
    layers += tada(t + .16, 'a4 d5', vel=84)
    layers += held(t + .3, 'd5 f#5', .4, vel=90)
    layers += play('tuba_short', 'd2', t + .3, vel=82, db=-5)
    layers += play('glock', 'f#6 a6 d7', t + .36, gap=.07, vel=70, db=-5, where=.25, seed=90)
    return cue(layers, 1.6, ring=(2.0, 1.0))


def frenzy_end():
    # The buff runs out: three music-box notes stepping down, and the slide whistle sinking under them.
    layers = play('glock', 'a5 f#5 d5', .01, gap=.15, vel=72, grow=-8, db=-3, seed=95)
    sink = f.cut(f.take(WHISTLE), .3, .62, head=.03, tail=.1)
    layers.append((f.level(sink), .1, -13, -.15))
    return cue(layers, 1.4, ring=(1.6, .5))


# ---------------------------------------------------------------- the raid notice
def pitch(x, low=300, high=800):
    """The note a blown tone is sounding, in Hz."""
    mono = x.mean(axis=1) * np.hanning(len(x))
    spec = np.abs(np.fft.rfft(mono, 8 * len(mono)))
    freq = np.fft.rfftfreq(8 * len(mono), 1 / f.RATE)
    near = (freq > low) & (freq < high)
    return float(freq[near][np.argmax(spec[near])])


def raid_horn():
    # A small goblin horn answers from the hills: a real cow horn blown twice short and once long (A, A, up
    # to D), a French horn far below it, two taps on a hand drum, heard across open ground.
    source = 'usc_Red_Library_Bells_Horns_Whistles/R12-46-Blowing Note on Cow Horn.flac'
    first, second = f.take(source, 0.0, 3.9), f.take(source, 7.12, 3.2)

    def blow(note, start, seconds, hz, head=.004):
        sounding = pitch(f.cut(note, 1.0, 1.5))         # the horn's one note, a little above B
        toot = f.cut(note, start, seconds + .1, head=head, tail=.1)
        return f.level(f.speed(toot, 12 * np.log2(hz / sounding)))

    def speaks(note):
        return max(0, f.attack(note, -14) - .02)

    # The first toot keeps the crack of the horn's start, the second is cut from the held note, the third
    # is the other blow from its start.
    layers = [(blow(first, speaks(first), .16, 440.0), .01, -2), (blow(first, 1.2, .1, 440.0, head=.015), .22, -5),
              (blow(second, speaks(second), .8, 587.33), .36, 0)]
    layers += play('horn_short', 'a3', .01, vel=84, db=-9, where=-.2)
    layers += play('horn_short', 'a3', .22, vel=74, db=-11, where=-.2, seed=1)
    layers += play('horn', 'd4', .36, vel=88, db=-9, hold=.75, where=-.2)
    layers += hit('frame_low', .01, 74, -8, .15) + hit('frame_low', .36, 88, -6, .15, seed=1)
    x = f.stage(layers, seconds=2.2, tail=0)
    x = f.room(f.low(f.high(x, 140), 6500), OUTSIDE, wet_db=-9, extra=0)
    return f.finish(x, 1.9)


def build():
    return {
        'tap': taps(), 'menuMove': menu_moves(), 'coin': coins(), **chimes(),
        'relicCommon': [common()], 'relicRare': [rare()], 'relicEpic': [epic()], 'relicLegendary': [legendary()],
        'boxArrive': [box_arrive()], 'boxSky': [box_sky()], 'boxGround': [box_ground()], 'frenzyEnd': [frenzy_end()],
        'raidHorn': [raid_horn()],
    }
