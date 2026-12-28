"""One more turn in bed. Original score for Slay From Home, in quarter notes.

D–A–B / F#–E–D: the reach for adventure, followed by the sigh. The same
gesture falls into D minor in the castle. No sound library is shipped.
"""
import random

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
CH_A = 'D D/F# Bm G Em A7 D A7'.split()
CH_B = 'G F#m B7 Em Gm D/F# Em A7'.split()
CH_C = 'D A Bm G Em D/F# A7 D'.split()
MARCH = 'Dm Bb F C Gm Dm Eb A7'.split()
PAN = dict(harp=-.34, marimba=.31, acoustic_guitar=.25, pizzicato=-.15, bassoon=.17,
           clarinet=-.1, flute=.23, horn=-.21, trumpet=.23, trombone=.12, spiccato=.26,
           strings=-.26, timpani=-.17, choir_alto=.26, choir_tenor=-.28)


class Score:
    def __init__(self, bars, bpm, room=.16, seed=738):
        self.rng = random.Random(seed)
        self.events = []
        self.score = dict(kind='bgm', length=4*bars, bpm=bpm, peak_db=-2,
                          seed=seed, room=room, reverb_seconds=1.65, events=self.events)

    def play(self, voice, at, note, length, gain, pan=None, vel=82, **extra):
        # Breath and hand timing vary between players. Strong downbeats stay together.
        t = at + self.rng.uniform(0, .011 if at % 1 == 0 else .021)
        e = dict(voice=voice, at=round(t, 5), duration=round(length, 4),
                 gain=round(gain*self.rng.uniform(.94, 1.06), 4),
                 velocity=vel+self.rng.randint(-3, 3),
                 pan=PAN.get(voice, 0) if pan is None else pan, **extra)
        if note is not None:
            e['pitch'] = 440 * 2**((note-69)/12)
        self.events.append(e)

    def line(self, bar, row, voice, gain, octave=0, swing=.5, vel=82):
        notes = row.split()
        assert len(notes) == 8
        def time(i):
            return i//2 + (swing if i % 2 else 0)
        for i, n in enumerate(notes):
            if n in ('.', '-'):
                continue
            j = i+1
            while j < 8 and notes[j] == '-':
                j += 1
            self.play(voice, bar*4+time(i), int(n)+octave, (time(j)-time(i))*.87,
                      gain*(.85 if i % 2 else 1), vel=vel)

    def drum(self, t, piece, gain, vel=76):
        self.play('drums', t, None, .54, gain, vel=vel, piece=piece)


def garden(layer=False, audition=None):
    # The repeated A is answered by different players. Leave the fourth phrase
    # open for the environment and quiet UI sounds.
    parts = [(A, CH_A), (B, CH_B), (A, CH_A), (B, CH_B), (C, CH_C)]
    s = Score(40 if not audition else 8, 96, .15, 720+int(layer))
    for section, (lines, changes) in enumerate(parts[:1] if audition else parts):
        for j, (row, chord) in enumerate(zip(lines, changes)):
            i = section*8+j
            t = i*4
            bass, lo, mid, top, color = VOICINGS[chord]
            if layer:
                # Low attack, offbeat horns and brushed march, no duplicate melody.
                for at, n, power in [(0, bass, .81), (1.6, lo, .48), (2, bass, .67), (3.58, mid, .43)]:
                    s.play('spiccato', t+at, n, .34, power, -.31, 87)
                s.play('timpani', t, bass, .67, .85, vel=88)
                s.play('timpani', t+2.58, bass, .34, .45, vel=70)
                for at in [1, 3]:
                    s.drum(t+at, 'snare', .31)
                    s.drum(t+at+.63, 'snare', .115, 54)
                    s.play('horn', t+at, mid-12, .42, .46, vel=75)
                    if j % 4 in (1, 3):
                        s.play('horn', t+at, top-12, .42, .35, .23, 74)
                if j % 4 == 3:
                    for k in range(3):
                        s.drum(t+3.25+k*.25, 'snare', .11+.065*k)
                if section % 2 == 1:
                    s.play('strings', t+.16, color, 2.9, .23, .32, 73)
                continue
            # Two-beat walking bass with a lazy skip every other bar.
            s.play('pizzicato', t, bass, .68, .89, -.12, 81)
            s.play('pizzicato', t+2, lo-12, .44, .68, -.12, 72)
            if i % 2 == 0:
                s.play('pizzicato', t+2.61, bass+12, .27, .38, -.19, 65)
            strings = 'acoustic_guitar' if section in (0, 3, 4) else 'harp'
            for k, n in enumerate([mid, top, color]):
                s.play(strings, t+1+.031*k, n, .52, .44-.054*k, vel=74)
                if j % 4 != 3:
                    s.play('pizzicato', t+3+.017*k, n, .27, .31-.05*k, .39, 70)
            if section in (1, 2, 5):
                for k, n in enumerate([lo, mid, top, color]):
                    s.play('harp', t+.58+k*.5, n, .59, .19, -.48, 72)
            voice, octave = audition or [('clarinet', 0), ('flute', 12), ('marimba', 0),
                                          ('bassoon', -12), ('clarinet', 0)][section]
            if j in (3, 7) and section != 4:
                for k, n in enumerate((mid, top, color) if j == 3 else (color, top, mid)):
                    s.play('marimba', t+2.59+k*.5, n+12, .38, .38-k*.07, vel=71)
            if section != 3 or j % 4 < 2:
                s.line(i, row, voice, 1 if voice != 'flute' else .6, octave, .594, 75)
            if section in (1, 3, 4):
                s.play('strings', t+.02, lo, 3.34, .22, -.31, 67)
                s.play('strings', t+.14, top, 2.84, .18, .39, 67)
            if section == 4 or section == 0 and j < 2:
                s.line(i, row, 'harp', .41, 12, .594, 74)
    return s.score


def war(kind):
    # Unison brass gives way to sustained vowels on the releases.
    bars = dict(raid=8, battle=24, crowd=24, flight=16, team=8, lord=16)[kind]
    bpm = dict(flight=144, team=128, lord=80).get(kind, 126)
    s = Score(bars, bpm, .24 if kind in ('lord','team') else .14)
    dark = kind == 'lord'
    for i in range(bars):
        j, t = i % 8, i*4
        changes = MARCH if dark or kind in ('team','battle','crowd') and i//8 != 1 else CH_C
        bass, lo, mid, top, color = VOICINGS[changes[j]]
        if kind == 'raid':
            s.line(i, A[j], 'bassoon', .83, -12)
            for k, n in enumerate((bass, mid, lo-12, top)):
                s.play('pizzicato', t+k, n, .39, .61)
            s.drum(t+3, 'cross_stick', .29)
            continue
        if kind in ('team', 'lord', 'crowd'):
            s.play('concert_bass_drum', t, None, 1.2, 1.18, vel=99)
            for k in ([0, 2.5] if dark else [0, .75, 2, 3.5]):
                s.play('timpani', t+k, bass, .48, .93 if k % 1 == 0 else .59, vel=96)
            if j in (0, 4):
                s.play('orchestral_cymbal', t, None, 2, .52, .28, 82)
            if kind != 'crowd':
                for k, (section, n) in enumerate([('bass', bass+12 if bass<41 else bass),
                      ('tenor', lo), ('alto', mid), ('soprano', top)]):
                    s.play('choir_'+section, t+.04*k, n, 3.45 if dark else 2.83,
                           .79, vel=92, articulation='o' if dark else 'a')
            for at in ([0, 2.5] if dark else [0, 1.5, 3]):
                s.play('trombone', t+at, bass, 1.37 if dark else .67, .79, vel=97)
                s.play('horn', t+at, mid-12, 1.31 if dark else .57, .68, vel=95)
            if kind == 'crowd':
                s.drum(t+1, 'snare', .41)
                s.drum(t+3, 'snare', .52)
                continue
        if kind in ('flight', 'battle'):
            s.drum(t, 'kick', .60)
            s.drum(t+2.5, 'kick', .44)
            for k in (1, 3):
                s.drum(t+k, 'snare', .34)
                s.drum(t+k+.5, 'closed_hat', .24)
        if dark:
            s.play('tuba', t, bass-12 if bass>=40 else bass, 2.89, .82, vel=93)
            s.play('strings', t, top+12, 3.7, .43)
            for k, n in enumerate((bass+12, lo, mid, lo)):
                s.play('spiccato', t+k, n, .52, .6, vel=86)
            if i >= 8:
                s.play('horn', t+1, top, 2.65, .85, vel=96)
            continue
        for k, n in enumerate([bass, lo, mid, lo, bass, top, mid, lo]):
            s.play('spiccato', t+k*.5, n, .33, .68 if k%2==0 else .41, -.22, 88 if k%2==0 else 69)
        line = (A if i<8 else C)[j] if changes == CH_C else [
            '62 - . 69 70 - 69 .', '65 - 62 . 58 - - .', '60 62 65 . 69 - - 67', '64 - . 62 60 - . .',
            '67 - 69 70 74 - 72 .', '69 . 65 64 62 - . 57', '63 - 67 . 70 . 67 .', '64 67 69 - 73 - 69 .',
        ][j]
        lead = 'trumpet' if kind == 'team' or i>=16 else 'horn' if kind == 'battle' else 'strings'
        s.line(i, line, lead, 1.02, 12 if lead=='strings' else 0, vel=92)
        if kind == 'team' or i>=8:
            s.line(i, line, 'strings' if lead!='strings' else 'flute', .47, 12)
        if j % 4 == 3:
            for k in range(4):
                s.drum(t+3+.25*k, 'snare', .19+.1*k)
    return s.score


def cue(home):
    # One-shot music uses real seconds. Match the pullback to TitleTrip.ARRIVE (8s).
    s = Score(2, 120, .23)
    s.score.pop('bpm')
    s.score.update(kind='sfx', length=3.8 if home else 8.35)
    if not home:
        for k, n in enumerate((38, 45, 50, 53)):
            s.play('horn' if k>1 else 'trombone', .045*k, n, 2, .9, vel=96)
        s.play('concert_bass_drum', 0, None, 2.8, 1.1, vel=98)
        for k, n in enumerate((50,57,58,53,52,50,57,61)):
            t = 1.15+.43*k
            s.play('strings', t, n+12, .49, .83, vel=97)
            s.play('timpani', t, 38 if k<6 else 45, .28, .72)
            s.play('spiccato', t+.22, n, .16, .57)
        s.play('orchestral_cymbal', 3.6, None, 1.34, .57, articulation='crescendo')
        for k, n in enumerate((57,61,64,67,69,73,76,79,81)):
            s.play('harp', 4.35+.107*k, n, .5, .73)
        s.play('bassoon', 5.56, 50, .38, .98)
        s.play('pizzicato', 5.56, 38, .4, .87)
    for k, (at, n) in enumerate(zip([0,.34,.55,1.04,1.31,1.65], [62,69,71,66,64,62])):
        t = at if home else 5.99+at
        s.play('clarinet', t, n, .21 if k!=5 else .56, .95)
        s.play('marimba', t+.015, n+12, .39, .54)
        if k in (0, 2, 5):
            s.play('pizzicato', t, 38 if k!=2 else 43, .59, .82)
    return s.score
