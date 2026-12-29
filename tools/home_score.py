"""One more turn in bed. Original score for Slay From Home, and how the band plays it.

D–A–B / F#–E–D: the reach for adventure, followed by the sigh. The same gesture falls into D minor in
the castle. The notes below are the composition. The functions arrange them for players: who takes the
tune, who answers, how each one sits on the beat. tools/studio performs the arrangement on recordings of
real instruments (see tools/studio/SOURCES.md); no sound library is shipped.
"""
from studio.perform import Band
from studio.players import get, kit

# Bass and four upper voices. Keep the extra parts on the same harmony as the yard.
VOICINGS = {
    'D': (38, 57, 62, 66, 71), 'A': (45, 57, 61, 64, 71),
    'Bm': (47, 54, 59, 62, 69), 'G': (43, 55, 59, 62, 69),
    'Em': (40, 55, 59, 62, 66), 'A7': (45, 55, 61, 64, 69),
    'F#m': (42, 54, 57, 61, 64), 'D/F#': (42, 57, 62, 66, 69),
    'Gm': (43, 55, 58, 62, 64), 'B7': (47, 57, 63, 66, 71),
    'Dm': (38, 57, 62, 65, 69), 'Bb': (46, 53, 58, 62, 65),
    'C': (48, 55, 60, 64, 67), 'Eb': (39, 55, 58, 63, 67),
    'F': (41, 57, 60, 65, 69),
}
# Eight swung eighths. A dash ties the previous note, a dot is a rest.
A = [
    '62 - . 69 71 - 69 .', '66 - 64 . 62 - . 61', '59 - 62 66 69 - . 66', '64 - - . 62 . . .',
    '67 . 66 64 62 - . 59', '61 - 64 . 67 . 66 64', '62 - - . . 57 59 62', '64 - . 66 64 . . .',
]
B = [
    '71 - 69 67 66 . 67 .', '69 - - 66 64 . 62 .', '63 - 66 . 69 71 69 66', '67 - - . 64 - . .',
    '67 . 70 - 69 . 67 .', '66 - . 64 62 - 61 .', '59 62 64 67 71 - 69 .', '67 - 64 . 61 - . 57',
]
C = [
    '62 64 66 . 69 - - 71', '73 - 71 . 69 . . 66', '71 69 66 62 59 - . 57', '55 - . 62 59 - . .',
    '64 . 67 . 71 - 69 67', '66 - 69 . 74 - . 73', '71 . 67 66 64 - . 61', '62 - - - . . . .',
]
# The tune as the castle hears it.
D = [
    '62 - . 69 70 - 69 .', '65 - 62 . 58 - - .', '60 62 65 . 69 - - 67', '64 - . 62 60 - . .',
    '67 - 69 70 74 - 72 .', '69 . 65 64 62 - . 57', '63 - 67 . 70 . 67 .', '64 67 69 - 73 - 69 .',
]
CH_A = 'D D/F# Bm G Em A7 D A7'.split()
CH_B = 'G F#m B7 Em Gm D/F# Em A7'.split()
CH_C = 'D A Bm G Em D/F# A7 D'.split()
MARCH = 'Dm Bb F C Gm Dm Eb A7'.split()
MOTIF = list(zip([0, .34, .55, 1.04, 1.31, 1.65], [62, 69, 71, 66, 64, 62]))

SWING = .594        # where the off-beat eighth falls in the yard: a lazy lilt, not a shuffle
YARD = dict(seed=720, swing=SWING, breathe=.012)


def garden(layer=False):
    """The yard, 40 bars at 96. With layer, the defence parts that join it when the house is attacked.

    Both are played to the same breathing tempo so the layer stays in step wherever it joins.
    """
    band = Band(40, 96, **YARD)
    parts = [(A, CH_A), (B, CH_B), (A, CH_A), (B, CH_B), (C, CH_C)]
    if layer:
        low = band.part('low strings', {'long': get('cellos_short')}, level=0, pan=.22, room=.3, loose=9, touch=5, lead=1)
        basses = band.part('basses', {'long': get('bass_short')}, level=-4, pan=.3, room=.3, loose=10, lead=1)
        timpani = band.part('timpani', get('timpani'), level=-3, pan=-.17, room=.4, ring=True, loose=8, late=3, low_cut=45)
        drum = band.part('field drum', kit('field_snare'), level=-7, pan=.08, room=.35, loose=7, touch=6, low_cut=90)
        horns = band.part('horns', {'long': get('horn_short')}, level=-5, pan=-.24, room=.45, loose=11, late=8, roll=9)
        colour = band.part('violas', get('violas'), level=-11, pan=.1, room=.5, loose=18, swell=2.5, low_cut=110, lead=1, late=-15)
        for section, (lines, changes) in enumerate(parts):
            for j, chord in enumerate(changes):
                t = (section * 8 + j) * 4
                bass, lo, mid, top, color = VOICINGS[chord]
                # A low march under the tune: no second melody, only weight and a steady step.
                for at, n, vel in [(0, bass, 88), (1.5, lo, 66), (2, bass, 80), (3.5, mid, 62)]:
                    low.note(t + at, n, .34, vel, short=True)
                basses.note(t, bass, .4, 84, short=True)
                basses.note(t + 2, bass, .4, 74, short=True)
                timpani.note(t, bass, .67, 84)
                timpani.note(t + 2.5, bass, .34, 58)
                for at in (1, 3):
                    drum.hit(t + at, 'field_snare', 62)
                    drum.hit(t + at + .5, 'field_snare', 36)
                    horns.chord(t + at, [mid - 12, top - 12] if j % 4 in (1, 3) else [mid - 12], .42, 70)
                if j % 4 == 3:
                    for k in range(3):
                        drum.hit(t + 3.25 + k * .25, 'field_snare', 44 + 12 * k)
                if section % 2 == 1:
                    colour.note(t + .12, color, 2.9, 58)
        return band

    bass = band.part('bass', get('upright_bass'), level=-1, pan=-.08, room=.12, late=7, loose=9, touch=5, legato=1, release=.16, tone=[('bell', 700, 2.5)])
    guitar = band.part('guitar', get('guitar'), level=-6.5, pan=.27, room=.2, late=3, loose=8, roll=26, legato=1, release=.35, low_cut=70, air=3)
    pluck = band.part('plucked strings', get('violas_pizz'), level=-9, pan=.38, room=.35, loose=9, roll=11, ring=True, low_cut=110, air=2)
    harp = band.part('harp', get('harp'), level=-6, pan=-.34, room=.3, loose=8, roll=30, ring=True, late=-2, low_cut=50, air=3)
    vibes = band.part('vibraphone', get('vibes'), level=0, pan=-.06, room=.26, loose=9, legato=1, release=.5, touch=5, low_cut=140, air=2)
    clarinet = band.part('clarinet', {'long': get('clarinet'), 'short': get('clarinet_short')}, release=.1, level=-4.5, pan=-.14, room=.3,
                         loose=10, late=5, slur=.04, swell=2.2, short_under=.2, touch=3.5, low_cut=120)
    flute = band.part('flute', {'long': get('flute'), 'short': get('flute_short')}, release=.1, level=-1, pan=.2, room=.34,
                      loose=10, late=4, slur=.035, swell=1.6, short_under=.2, touch=3.5, low_cut=220)
    marimba = band.part('marimba', get('marimba'), level=-.5, pan=.3, room=.26, loose=8, ring=True, touch=5, low_cut=60, air=2)
    lead_guitar = band.part('second guitar', get('guitar'), level=-.5, pan=-.2, room=.22, loose=9, late=6, legato=1, release=.4, low_cut=60, air=3)
    cellos = band.part('cellos', get('cellos'), level=-12, pan=.3, room=.5, loose=18, swell=2.5, low_cut=55, lead=1)
    violas = band.part('violas', get('violas'), level=-13, pan=-.3, room=.5, loose=18, swell=2.5, low_cut=110, lead=1, late=-15)
    shaker = band.part('shaker', kit('shaker_down', 'shaker_up'), level=-14, pan=.12, room=.25, loose=6, touch=6, low_cut=900)
    loud = [66, 72, 70, 58, 76]                      # how strongly each of the five phrases is played
    for section, (lines, changes) in enumerate(parts):
        for j, (row, chord) in enumerate(zip(lines, changes)):
            i = section * 8 + j
            t = i * 4
            v = loud[section]
            bass_note, lo, mid, top, color = VOICINGS[chord]
            # Two-beat bass with a lazy skip every other bar.
            skip = i % 2 == 0
            bass.note(t, bass_note, 2, v + 8)
            bass.note(t + 2, lo - 12, .5 if skip else 1.6, v - 2)
            if skip:
                bass.note(t + 2.5, bass_note + 12 if bass_note + 12 <= 55 else bass_note + 7, .45, v - 16)
            # Beat two belongs to a strummed chord, beat four to a plucked answer.
            (guitar if section in (0, 4) else harp).chord(t + 1, [mid, top, color], 1.3, v - 8)
            if j % 4 != 3:
                pluck.chord(t + 3, [mid, top, color], .5, v - 12)
            if section in (1, 2):
                for k, n in enumerate([lo, mid, top, color]):
                    harp.note(t + .5 + k * .5, n, .6, v - 14 + 2 * k)
            if j in (3, 7) and section != 4:
                answer = vibes if section == 2 else marimba
                for k, n in enumerate((mid, top, color) if j == 3 else (color, top, mid)):
                    answer.note(t + 2.5 + k * .5, n + 12, .45, v - 8 - 3 * k)
            # The tune passes from player to player. The fourth phrase leaves room for the garden itself.
            if section in (0, 4):
                vibes.line(i, row, 0, v + 4)
                clarinet.line(i, row, 0, v)
            elif section == 1:
                flute.line(i, row, 12, v)
            elif section == 2:
                marimba.line(i, row, 0, v + 6)
            elif j % 4 < 2:
                lead_guitar.line(i, row, -12, v + 10)
            if section in (1, 3, 4):
                cellos.note(t, lo, 3.4, v - 14)
                violas.note(t + .12, top, 2.9, v - 16)
            if section == 4 or section == 0 and j < 2:
                harp.line(i, row, 12, v - 8)
            if section in (2, 4):
                for k in range(8):
                    shaker.hit(t + k * .5, 'shaker_up' if k % 2 else 'shaker_down', (v - 22 if k % 2 else v - 14) + (4 if k in (2, 6) else 0))
    return band


def war(kind):
    """The marches. raid: the quiet placing of defenders; battle with its crowd layer; flight, team and lord."""
    bars = dict(raid=8, battle=24, crowd=24, flight=16, team=8, lord=16)[kind]
    bpm = dict(flight=144, team=128, lord=80).get(kind, 126)
    dark = kind == 'lord'
    # The raid hands over to the battle on a beat and the crowd layer rides on the battle, so these keep a strict pulse.
    band = Band(bars, bpm, seed=738 + len(kind), swing=.5, breathe=.008 if dark else 0, phrase=8)
    wide = dict(room=.5) if dark or kind == 'team' else dict(room=.3)
    if kind == 'raid':
        bassoon = band.part('bassoon', {'long': get('bassoon'), 'short': get('bassoon_short')}, release=.1, level=0, pan=.17, late=4, loose=9,
                            slur=.035, swell=1.6, short_under=.26, **wide)
        low = band.part('cellos plucked', get('cellos_pizz'), level=-4, pan=.25, loose=8, ring=True, air=2, **wide)
        high = band.part('violas plucked', get('violas_pizz'), level=-6, pan=-.2, loose=8, ring=True, air=2, **wide)
        stick = band.part('rim', kit('sidestick'), level=-9, pan=.05, loose=6, **wide)
        for i in range(bars):
            j, t = i % 8, i * 4
            bass, lo, mid, top, color = VOICINGS[CH_C[j]]
            bassoon.line(i, A[j], -12, 74)
            for k, n in enumerate((bass, mid, lo - 12, top)):
                (low if n < 54 else high).note(t + k, n, .5, 70 if k == 0 else 62)
            stick.hit(t + 3, 'sidestick', 58)
        return band

    drums = band.part('drums', kit('cajon_low', 'snare', 'tambourine', 'field_snare'), level=-8, pan=0, loose=5, touch=5, room=.25)
    big = band.part('bass drum', kit('bass_drum'), level=-10 if kind == 'crowd' else -7, pan=-.05, loose=7, low_cut=42, **wide)
    cymbal = band.part('cymbals', kit('crash'), level=-9, pan=.28, loose=9, **wide)
    timpani = band.part('timpani', get('timpani'), level=-4, pan=-.17, ring=True, loose=7, late=2, low_cut=45, **wide)
    low = band.part('low strings', {'long': get('cellos_short')}, level=-3, pan=.24, loose=7, touch=4, lead=1, **wide)
    basses = band.part('basses', {'long': get('bass_short')}, level=-6, pan=.3, loose=9, lead=1, **wide)
    violins = band.part('violins', {'long': get('violins'), 'short': get('violins_short')}, level=-1, pan=-.3, loose=12,
                        swell=1.5, slur=.03, short_under=.26, lead=1, late=-8, **wide)
    horn = band.part('horn', {'long': get('horn'), 'short': get('horn_short')}, release=.1, level=0, pan=-.22, loose=10, late=6,
                     swell=1.5, slur=.03, short_under=.26, **wide)
    trumpet = band.part('trumpet', {'long': get('trumpet'), 'short': get('trumpet_short')}, release=.1, level=0, pan=.2, loose=9, late=3,
                        swell=1.2, slur=.03, short_under=.26, **wide)
    flute = band.part('flute', {'long': get('flute'), 'short': get('flute_short')}, release=.1, level=-7, pan=.14, loose=10,
                      slur=.03, short_under=.26, **wide)
    brass = band.part('low brass', {'long': get('trombone'), 'short': get('trombone_short')}, level=-4, pan=.14, loose=10, late=5,
                      short_under=.5, **wide)
    horns = band.part('horns', {'long': get('horn'), 'short': get('horn_short')}, level=-6, pan=-.26, loose=11, late=7,
                      short_under=.5, **wide)
    tuba = band.part('tuba', get('tuba'), level=-5, pan=.08, loose=10, late=6, swell=1.5, **wide)
    cellos = band.part('cellos', get('cellos'), level=-7, pan=.26, loose=16, swell=2, lead=1, late=-10, **wide)
    violas = band.part('violas', get('violas'), level=-9, pan=.08, loose=16, swell=2, lead=1, late=-10, **wide)
    for i in range(bars):
        j, t = i % 8, i * 4
        changes = MARCH if dark or kind in ('team', 'battle', 'crowd') and i // 8 != 1 else CH_C
        bass, lo, mid, top, color = VOICINGS[changes[j]]
        if kind in ('team', 'lord', 'crowd'):
            big.hit(t, 'bass_drum', 100)
            for k in ([0, 2.5] if dark else [0, .75, 2, 3.5]):
                timpani.note(t + k, bass, .48, 96 if k % 1 == 0 else 72)
            if j in (0, 4):
                cymbal.hit(t, 'crash', 84)
            if kind != 'crowd':
                # Where a choir would hold the chord, the strings do.
                hold = 3.45 if dark else 2.83
                cellos.note(t, bass + 12 if bass < 41 else bass, hold, 80)
                violas.note(t + .04, lo, hold, 78)
                violins.note(t + .08, mid, hold, 76, voice='long')
                violins.note(t + .12, top, hold, 78, voice='long')
            for at in ([0, 2.5] if dark else [0, 1.5, 3]):
                brass.note(t + at, bass, 1.37 if dark else .67, 96, short=not dark)
                horns.note(t + at, mid - 12, 1.31 if dark else .57, 92, short=not dark)
            if kind == 'crowd':
                drums.hit(t + 1, 'field_snare', 84)
                drums.hit(t + 3, 'field_snare', 94)
                continue
        if kind in ('flight', 'battle'):
            drums.hit(t, 'cajon_low', 92)
            drums.hit(t + 2.5, 'cajon_low', 76)
            for k in (1, 3):
                drums.hit(t + k, 'snare', 74)
                drums.hit(t + k + .5, 'tambourine', 52)
        if dark:
            tuba.note(t, bass - 12 if bass >= 40 else bass, 2.89, 90)
            violins.note(t, top + 12, 3.7, 62, voice='long')
            for k, n in enumerate((bass + 12, lo, mid, lo)):
                low.note(t + k, n, .52, 84 if k == 0 else 74, short=True)
            if i >= 8:
                horn.note(t + 1, top, 2.65, 96)
            continue
        for k, n in enumerate([bass, lo, mid, lo, bass, top, mid, lo]):
            low.note(t + k * .5, n, .33, 88 if k % 2 == 0 else 68, short=True)
        basses.note(t, bass, .4, 86, short=True)
        basses.note(t + 2, bass, .4, 78, short=True)
        line = (A if i < 8 else C)[j] if changes == CH_C else D[j]
        if kind == 'team' or i >= 16:
            trumpet.line(i, line, 0, 92)
        elif kind == 'battle':
            horn.line(i, line, 0, 92)
        else:
            violins.line(i, line, 12, 92)
        if kind == 'team' or i >= 8:
            (violins if kind != 'flight' else flute).line(i, line, 12, 76)
        if j % 4 == 3:
            for k in range(4):
                drums.hit(t + 3 + .25 * k, 'snare', 52 + 13 * k)
    return band


def cue(home):
    """One-shots, written in seconds: the title reveal (the pullback lands at 8 s) and the welcome home."""
    band = Band(3, 60, seed=611, swing=.5, loop=False, phrase=2)
    clarinet = band.part('clarinet', {'long': get('clarinet'), 'short': get('clarinet_short')}, release=.1, level=-2, pan=-.14, room=.4,
                         loose=7, late=4, swell=1.5, short_under=.3)
    marimba = band.part('marimba', get('marimba'), level=-3, pan=.3, room=.35, loose=7, ring=True)
    vibes = band.part('vibraphone', get('vibes'), level=-5, pan=-.06, room=.35, loose=7, legato=1, release=.6)
    bass = band.part('bass', get('upright_bass'), level=-2, pan=-.08, room=.2, loose=7, late=5, ring=True)
    start = 0 if home else 5.99
    for k, (at, n) in enumerate(MOTIF):
        t = start + at
        last = k == 5
        clarinet.note(t, n, .56 if last else .21, 84, short=not last)
        marimba.note(t + .012, n + 12, .39, 78)
        vibes.note(t, n, .8 if last else .3, 70)
        if k in (0, 2, 5):
            bass.note(t, 38 if k != 2 else 43, .59, 82)
    if home:
        return band
    brass = band.part('low brass', get('trombone'), level=-3, pan=.14, room=.55, loose=9, swell=1.5, roll=30)
    horns = band.part('horns', get('horn'), level=-3, pan=-.24, room=.55, loose=9, swell=1.5, roll=30)
    big = band.part('bass drum', kit('bass_drum'), level=-6, pan=-.05, room=.5, low_cut=38)
    violins = band.part('violins', {'long': get('violins')}, level=-1, pan=-.3, room=.5, loose=11, slur=.03, lead=1)
    timpani = band.part('timpani', get('timpani'), level=-4, pan=-.17, room=.5, ring=True, loose=7)
    low = band.part('low strings', {'long': get('cellos_short')}, level=-6, pan=.24, room=.5, loose=7, lead=1)
    swell = band.part('cymbal roll', kit('cymbal_swell'), level=-8, pan=.25, room=.5)
    harp = band.part('harp', get('harp'), level=-3, pan=-.34, room=.45, loose=4, ring=True)
    bassoon = band.part('bassoon', get('bassoon'), level=-5, pan=.17, room=.4)
    brass.chord(0, [38, 45], 2, 94)
    horns.chord(.09, [50, 53], 2, 94)
    big.hit(0, 'bass_drum', 100)
    for k, n in enumerate((50, 57, 58, 53, 52, 50, 57, 61)):
        t = 1.15 + .43 * k
        violins.note(t, n + 12, .49, 90 + k, slur=k < 7)
        timpani.note(t, 38 if k < 6 else 45, .28, 78 + 2 * k)
        low.note(t + .22, n, .16, 76, short=True)
    swell.hit(3.6, 'cymbal_swell', 90)
    for k, n in enumerate((57, 61, 64, 67, 69, 73, 76, 79, 81)):
        harp.note(4.35 + .107 * k, n, .5, 66 + 3 * k)
    bassoon.note(5.56, 50, .38, 84)
    bass.note(5.56, 38, .4, 84)
    return band
