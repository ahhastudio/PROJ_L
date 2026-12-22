"""Lazy Hero yard and raid songs. Original synth score, no recordings or samples.

Run python3 tools/bake-scenes.py with NumPy, SciPy and ffmpeg installed. It writes
yard-song.mp3, raid-song.mp3 and scenes.json (loop points in frames) to src/audio.

yard    a hammock tune: one pass on soft nylon strings, one on felt piano
raid    tiptoeing about while the player places the heroes
battle  a pyjama parade; "crowd" is its drums, brass and running strings, played in
        lockstep on top and faded in as raiders close on the house
"""
import json
import re
import subprocess
from functools import lru_cache
from pathlib import Path

import numpy as np
from scipy import signal

R = 44100
OUT = Path(__file__).resolve().parents[1] / 'src/audio'
rng = np.random.default_rng(88)
T = 2 * np.pi
PC = dict(c=0, d=2, e=4, f=5, g=7, a=9, b=11)


def midi(n):
    m = re.fullmatch(r'([a-g])(#|&)?(\d)', n)
    return PC[m[1]] + {'#': 1, '&': -1, None: 0}[m[2]] + 12 * (int(m[3]) + 1)


hz = lambda m: 440 * 2 ** ((m - 69) / 12)
tm = lambda s: np.arange(round(s * R)) / R


def band(x, lo, hi, order=2):
    return signal.sosfilt(signal.butter(order, [lo, hi], 'band', fs=R, output='sos'), x)


def low(x, f, order=2):
    return signal.sosfilt(signal.butter(order, f, fs=R, output='sos'), x)


def gate(t, d, a, r):
    """Attack a, hold to d, release r."""
    return (1 - np.exp(-t / a)) * np.exp(-np.maximum(t - d, 0) / r)


@lru_cache(None)
def string(m, d, ring, bright, damp):
    """Karplus-Strong plucked string, tuned with linear interpolation."""
    f = hz(m)
    period = R / f - .5
    n = int(period)
    frac = period - n
    x = np.zeros(round((d + .25) * R))
    burst = low(rng.uniform(-1, 1, n + 200), bright)[200:]
    burst -= np.roll(burst, max(1, n // 5)) * .8          # pick position
    x[:n] = burst - burst.mean()
    g = 10 ** (-3 / (f * ring))
    loop = g * np.convolve([1 - frac, frac], [.5, .5])
    a = np.zeros(n + 3)
    a[0] = 1
    a[n:n + 3] -= loop
    y = signal.lfilter([1], a, x)
    t = np.arange(len(y)) / R
    y *= np.exp(-np.maximum(t - d, 0) / damp)
    return y / np.max(np.abs(y))


@lru_cache(None)
def tone(k, m, d):
    f = hz(m)
    if k == 'nylon':
        y = string(m, max(d, 1.1), 1.5, 1700, .22)
        t = np.arange(len(y)) / R
        y = low(y, 2600) * (1 - np.exp(-t / .004))            # fingertip, not fingernail
        y = y + .55 * band(y, 170, 420)
        return y / np.max(np.abs(y))
    if k == 'pizz':
        y = string(m, min(d, .3), .33, 3400, .05)
        return y + .7 * band(y, 180, 520)
    t = tm(d + {'glock': .9, 'box': .9, 'pad': 1.6, 'felt': 1, 'upright': 1}.get(k, .3))
    p = T * f * t
    if k == 'tuba':
        v = sum(np.sin(i * p) * a for i, a in enumerate([1, .62, .36, .17, .08], 1))
        return np.tanh(v * .8) * gate(t, d, .014, .035) * (.72 + .28 * np.exp(-9 * t))
    if k == 'clarinet':
        vib = .05 * np.sin(T * 5.1 * t) * np.clip(t * 4 - .8, 0, 1)
        v = sum(np.sin(i * (p + vib)) * a for i, a in [(1, 1), (2, .05), (3, .42), (4, .05), (5, .2), (7, .1), (9, .04)])
        return (v + .02 * band(rng.normal(size=len(t)), 1500, 5000)) * gate(t, d, .013, .03) * .75
    if k == 'bassoon':
        v = sum(np.sin(i * p) * (np.exp(-((i * f - 480) / 330) ** 2) + .25 / i) for i in range(1, 13))
        return v / 2.2 * gate(t, d, .012, .03) * (.8 + .3 * np.exp(-14 * t))
    if k == 'flute':
        vib = .16 * np.sin(T * 5.3 * t) * np.clip(t * 3 - .5, 0, 1)
        v = np.sin(p + vib) + .2 * np.sin(2 * (p + vib)) + .06 * np.sin(3 * p)
        return (v + band(rng.normal(size=len(t)), 1800, 5200) * (.05 + .3 * np.exp(-60 * t))) * gate(t, d, .024, .05) * .85
    if k == 'whistle':
        scoop = -.9 * np.exp(-t * 28)
        vib = .16 * np.sin(T * 5.2 * t) * np.clip(t * 2.5 - .5, 0, 1)
        ph = T * np.cumsum(f * 2 ** ((scoop + vib) / 12)) / R
        return (np.sin(ph) + .035 * np.sin(2 * ph) + .11 * band(rng.normal(size=len(t)), f * .8, f * 1.3)) * gate(t, d, .035, .06) * .8
    if k == 'brass':
        v = 0
        for det, w in [(0, 1), (.07, .7), (-.08, .7)]:
            q = T * hz(m + det) * t + .3 * np.exp(-40 * t)
            shine = .16 + .28 * np.exp(-t * 7) + .5 * np.exp(-t * 70)
            v = v + w * sum(np.sin(i * q) * i ** -.75 * np.exp(-i * shine) for i in range(1, 13))
        return v * gate(t, d, .011, .04) * .8
    if k == 'strings':
        v = 0
        for det in (-.09, .02, .1):
            q = T * hz(m + det) * t + det * 30
            v = v + sum(np.sin(i * q) / i ** 1.25 for i in range(1, 11))
        return low(v, 4200) * gate(t, d, .012, .04) * .33
    if k == 'xylo':
        return (np.sin(p) * np.exp(-t * 11) + .42 * np.sin(3 * p) * np.exp(-t * 26) + .16 * np.sin(6.2 * p) * np.exp(-t * 50)
                + .12 * band(rng.normal(size=len(t)), 1500, 5000) * np.exp(-t * 220))
    if k in ('glock', 'box'):
        slow = 3.6 if k == 'glock' else 4.6
        return (np.sin(p) * np.exp(-t * slow) + .3 * np.sin(2.76 * p) * np.exp(-t * 9) + .12 * np.sin(5.4 * p) * np.exp(-t * 20)) \
            * (1 - np.exp(-t * 900)) * np.exp(-np.maximum(t - d - .55, 0) * 14)
    if k == 'felt':
        v = sum(a * np.sin(i * p * (1 + 2e-4 * i * i)) * np.exp(-t * b) for i, a, b in [(1, 1, 2.1), (2, .3, 3.4), (3, .1, 5.5), (4, .04, 8)])
        v += .05 * low(rng.normal(size=len(t)), 700) * np.exp(-t * 45)
        return v * (1 - np.exp(-t / .006)) * np.exp(-np.maximum(t - d, 0) / .2) * .8
    if k == 'upright':
        v = np.sin(p) * np.exp(-t * 1.7) + .5 * np.sin(2 * p) * np.exp(-t * 3) + .16 * np.sin(3 * p) * np.exp(-t * 6)
        return v * (1 - np.exp(-t / .009)) * np.exp(-np.maximum(t - d, 0) / .12) * .8
    if k == 'pad':
        v = sum(np.sin(i * T * hz(m + det) * t + det * 40) / i ** 1.7 for det in (-.06, .05) for i in range(1, 6))
        return low(v, 1100) * (1 - np.exp(-t / .45)) * np.exp(-np.maximum(t - d, 0) / .45) * .4
    raise KeyError(k)


@lru_cache(None)
def perc(k):
    t = tm(dict(kick=.35, snare=.24, roll=.09, wood=.14, wood2=.14, shake=.09, clap=.2, crash=1.6, tri=.8, tom=.35, pop=.12)[k])
    e = lambda b: np.exp(-t * b)
    n = rng.normal(size=len(t))
    if k == 'kick':
        y = np.sin(T * (62 * t + 1.7 * (1 - e(42)))) * e(13) + .08 * band(n, 1500, 5000) * e(150)
    elif k in ('snare', 'roll'):
        b = 22 if k == 'snare' else 48
        y = .4 * band(n, 1500, 9000) * e(b) + .5 * np.sin(T * 215 * t) * e(38)
    elif k in ('wood', 'wood2'):
        f = 830 if k == 'wood' else 620
        y = np.sin(T * f * t) * e(48) + .4 * np.sin(T * f * 2.6 * t) * e(80)
    elif k == 'shake':
        y = band(n, 5000, 12000) * np.sin(np.pi * np.clip(t / .07, 0, 1)) ** 2
    elif k == 'clap':
        y = band(n, 900, 3800) * sum(np.where(t >= a, np.exp(-(t - a) * b), 0) for a, b in [(0, 190), (.011, 190), (.023, 27)]) * .6
    elif k == 'crash':
        y = band(n, 4200, 14000) * e(3.4) * .6
    elif k == 'tri':
        y = sum(np.sin(T * f * t) for f in (3120, 4870, 7030)) * e(6) * .35
    elif k == 'tom':
        y = np.sin(T * (118 * t + .8 * (1 - e(30)))) * e(12)
    elif k == 'pop':
        y = np.sin(T * (420 * t + 480 * t * t * 6)) * np.sin(np.pi * np.clip(t / .06, 0, 1)) ** 1.5
    return y * (1 - e(2500)) * np.clip((t[-1] - t) * 150, 0, 1)


class Part:
    def __init__(self, bars, bpm):
        self.beat = 60 / bpm
        self.n = round(bars * 4 * self.beat * R)
        self.dry = np.zeros((self.n + 4 * R, 2))
        self.wet = np.zeros_like(self.dry)

    def put(self, q, y, v, pan=0, send=.16):
        a = max(0, round(q * self.beat * R) + int(rng.integers(-90, 260)))   # hand-played timing
        v *= rng.uniform(.92, 1.06)
        z = y[:, None] * v * np.array([np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)])
        z = z[:max(0, len(self.dry) - a)]
        self.dry[a:a + len(z)] += z
        self.wet[a:a + len(z)] += z * send

    def play(self, k, q, m, d, v, pan=0, send=.16):
        self.put(q, tone(k, m, round(d * self.beat, 3)), v, pan, send)

    def hit(self, k, q, v, pan=0, send=.1):
        self.put(q, perc(k), v, pan, send)

    def line(self, k, bar, text, v, pan=0, send=.18, shift=0, legato=.86):
        """'a4.5' plays A4 for half a beat, 'r1' rests; bars are separated with |."""
        for i, chunk in enumerate(text.split('|')):
            q = 0
            for tok in chunk.split():
                m = re.fullmatch(r'(r|[a-g][#&]?\d)(\.\d+|:\d+(?:\.\d+)?)', tok)
                d = float(m[2].lstrip(':'))
                if m[1] != 'r':
                    self.play(k, (bar + i) * 4 + q, midi(m[1]) + shift, d * legato, v * (1.08 if q % 2 == 0 else 1), pan, send)
                q += d
            assert abs(q - 4) < 1e-6, f'bar {bar + i}: {q} beats: {chunk}'

    def render(self, room=1.1):
        out = self.dry.copy()
        t = tm(1.5)
        for c in range(2):
            ir = band(rng.normal(size=len(t)) * np.exp(-t * 6.9 / room) * (t > .018), 260, 7000)
            ir /= np.linalg.norm(ir)
            out[:, c] += signal.fftconvolve(self.wet[:, c] + .3 * self.wet[:, 1 - c], ir)[:len(out)]
        loop = out[:self.n].copy()
        loop[:len(out) - self.n] += out[self.n:]             # tails wrap into the first bar
        return loop


CH = {k: [midi(n) for n in v.split()] for k, v in {
    'Am': 'c4 e4 a4', 'Dm': 'd4 f4 a4', 'E7': 'd4 e4 g#4', 'F': 'c4 f4 a4', 'C': 'c4 e4 g4', 'G': 'b3 d4 g4',
    'G7': 'b3 f4 g4', 'Em': 'b3 e4 g4', 'D7': 'c4 d4 f#4', 'Em7': 'd4 e4 g4 b4', 'Am7': 'c4 e4 g4', 'Cmaj': 'c4 e4 b4', 'Gu': 'b3 d4 g4 b4'}.items()}
ROOT = dict(Am=45, Dm=38, E7=40, F=41, C=36, G=43, G7=43, Em=40)
FIFTH = dict(Am=40, Dm=45, E7=47, F=36, C=43, G=38, G7=38, Em=47)

SNEAK = ('a4.5 c5.5 e5:1 d#5.5 e5.5 c5:1|a4.5 b4.5 c5.5 b4.5 a4:1 r:1|d5.5 f5.5 a5:1 g#5.5 a5.5 f5:1|e5.5 d5.5 c5.5 b4.5 g#4:1 r:1|'
         'a4.5 c5.5 e5:1 d#5.5 e5.5 c5:1|a5.5 g5.5 f5.5 e5.5 f5:1 c5:1|d5.5 f5.5 e5.5 d5.5 b4.5 d5.5 g#4:1|a4:1 e5.5 e5.5 a5:1 r:1')
SNEAK_CH = ['Am', 'Am', 'Dm', 'E7', 'Am', 'F', ('Dm', 'E7'), 'Am']
PARADE = ('g5:1.5 e5.5 c5:1 e5:1|d5.5 e5.5 d5.5 b4.5 g4:2|c5:1.5 d5.5 e5:1 a5:1|g5.5 f5.5 e5.5 f5.5 a5:2|'
          'g5:1.5 e5.5 c5:1 e5:1|d5.5 e5.5 g#5:1 b5:1 g#5:1|a5:1 f5.5 a5.5 g5.5 f5.5 d5:1|c5:1 g4.5 g4.5 c5:1 r:1')
PARADE_CH = ['C', 'G', 'Am', 'F', 'C', 'E7', ('F', 'G7'), 'C']
BRIDGE = ('a5:2 c6:1 a5:1|b5:1.5 a5.5 g5:2|g5:2 b5:1 g5:1|a5:1.5 g5.5 e5:2|f5:1 e5.5 d5.5 f5:1 a5:1|'
          'g5:1 f5.5 d5.5 b4:2|e5:1 g5:1 c6:2|b5.5 a5.5 g5.5 f5.5 d5:1 r:1')
BRIDGE_CH = ['F', 'G', 'Em', 'Am', 'Dm', 'G7', 'C', 'G7']
OUTRO = 'd5.5 f5.5 a5:1 f5.5 d5.5 r:1|e5.5 g#5.5 b5:1 g#5.5 e5.5 r:1|a4:1 r:1 e4:1 r:1|e4.5 d4.5 c4.5 b3.5 r:2'
OUTRO_CH = ['Dm', 'E7', 'Am', 'E7']
def halves(c):
    return c if isinstance(c, tuple) else (c, c)


def yard():
    y = Part(48, 76)
    form = ['Gu', 'Em7', 'Cmaj', 'D7', 'Gu', 'Em7', 'Cmaj', 'D7', 'Gu', 'Em7', ('Am7', 'D7'), 'Gu', 'Cmaj', 'Gu', 'Am7', 'D7',
            'Gu', 'Em7', 'Cmaj', 'D7', 'Gu', 'Em7', ('Am7', 'D7'), 'Gu']
    roots = dict(Gu=43, Em7=40, Cmaj=36, D7=38, Am7=45)
    late = lambda q: q + (.09 if q % 1 == .5 else 0)
    # strings read quieter than the piano at the same peak
    for b, c in enumerate(form * 2):
        k, v0 = ('nylon', .12) if b < 24 else ('felt', .085)
        for h, ch in enumerate(halves(c)):
            q, notes = b * 4 + 2 * h, CH[ch]
            if h == 0 or isinstance(c, tuple):
                y.play('upright', q, roots[ch], 1.7 if isinstance(c, tuple) else 2.6, .17, 0, .1)
                for i, m in enumerate(notes[:3]):
                    y.play('pad', q, m, 2 if isinstance(c, tuple) else 4, .034, -.3 + .3 * i, .4)
            # a breath after the bass instead of a constant stream of eighths
            steps = [(0, 0, .8), (.5, 2, .7), (1, 1, .85), (1.5, len(notes) - 1, .6)] if h == 0 else [(.5, 1, .65), (1, 2, .75)]
            for off, j, v in steps:
                y.play(k, late(q + off), notes[j], 1.6, v * v0, -.1, .4)
    tune = ('b4:1.5 d5.5 g5:2|e5:1 d5:1 b4:2|c5:1.5 e5.5 d5:1 c5:1|a4:3 r:1|b4:1.5 d5.5 g5:1.5 a5.5|b5:1 g5:1 e5:2|c5:1 e5:1 d5:1 f#4:1|g4:3 r:1')
    answer = 'e5:1 g5:1 c6:2|d5:1 g5:1 b5:2|c5:1 e5:1 a5:2|r:1 a5:1 f#5:1 d5:1'
    # the second pass swaps who sings first
    for at, k, v, up in [(4, 'whistle', .085, 12), (16, 'flute', .075, 0), (28, 'flute', .075, 0), (40, 'whistle', .08, 12)]:
        y.line(k, at, tune, v, .15, .42, shift=up, legato=.92)
    y.line('box', 12, answer, .06, -.2, .42, shift=12)
    y.line('flute', 36, answer, .05, .15, .42, legato=.92)
    y.line('box', 36, answer, .03, -.2, .42, shift=12)
    for q, n in [(3, 'd6'), (31, 'a6'), (47, 'g6'), (66, 'd7'), (67, 'b6'), (82, 'e7'), (95, 'd6'), (99, 'b6'), (127, 'f#6'), (143, 'd7'), (178, 'e7'), (191, 'd6')]:
        y.play('box', q, midi(n), 1, .03, .3, .5)
    return y.render(1.4)


# name: chords, melody lines as (instrument, text, volume, pan, send, shift, legato)
SECTIONS = {
    'tiptoe': (['Am', 'Am', 'Dm', 'E7'], []),
    'sneak': (SNEAK_CH, [('bassoon', SNEAK, .2, .12, .18, -12, .55)]),
    'sneak2': (SNEAK_CH, [('clarinet', SNEAK, .15, .15, .18, 0, .55), ('xylo', SNEAK, .13, -.3, .18, 12, .86)]),
    'parade': (PARADE_CH, [('clarinet', PARADE, .16, .12, .18, 0, .75), ('glock', PARADE, .05, -.35, .18, 12, .86)]),
    'bridge': (BRIDGE_CH, [('flute', BRIDGE, .15, .1, .28, 0, .86)]),
    'parade2': (PARADE_CH, [('clarinet', PARADE, .15, .15, .18, 0, .75), ('flute', PARADE, .09, -.2, .24, 12, .86),
                            ('xylo', PARADE, .1, -.35, .18, 12, .86)]),
    # second half of the battle: the same tunes on other instruments, so a long raid keeps changing
    'sneak3': (SNEAK_CH, [('flute', SNEAK, .13, .15, .24, 0, .6), ('bassoon', SNEAK, .16, -.15, .18, -12, .55)]),
    'bridge2': (BRIDGE_CH, [('clarinet', BRIDGE, .14, .1, .26, 0, .86), ('glock', BRIDGE, .04, -.35, .3, 12, .86)]),
    'pause': (OUTRO_CH, [('bassoon', OUTRO, .2, .12, .18, -12, .5), ('xylo', OUTRO, .11, -.3, .18, 12, .86)]),
}
HORN = 'c5:2 a4:2|b4:2 d5:2|b4:2 g4:2|c5:2 e5:2|a4:2 d5:2|b4:2 g4:2|g4:2 e5:2|d5:2 r:2'
CROWD = {
    'sneak2': [('brass', SNEAK, .062, -.1, .22, 0, .5)],
    'parade': [('brass', PARADE, .11, -.08, .25, 0, .72), ('brass', PARADE, .055, .25, .25, -12, .72)],
    'bridge': [('brass', HORN, .065, .3, .28, 0, .9)],
    'bridge2': [('brass', HORN, .065, .3, .28, 0, .9)],
    'sneak3': [('brass', SNEAK, .062, -.1, .22, 0, .5)],
    'parade2': [('brass', PARADE, .12, -.08, .25, 0, .72), ('brass', PARADE, .065, .25, .25, -12, .72)],
}
BPM = 126


def raid(names):
    """light: woodwinds and plucks. busy: the layer that comes in with the crowd."""
    bars = [(name, i, c) for name in names for i, c in enumerate(SECTIONS[name][0])]
    li, bu = Part(len(bars), BPM), Part(len(bars), BPM)
    for b, (name, i, c) in enumerate(bars):
        q0, (c1, c2) = b * 4, halves(c)
        tiptoe, bridge, parade = name in ('tiptoe', 'pause'), name.startswith('bridge'), name.startswith('parade')
        if i == 0:
            for line in SECTIONS[name][1]:
                li.line(line[0], b, *line[1:])
            for line in CROWD.get(name, []):
                bu.line(line[0], b, *line[1:])
        for h, ch in enumerate((c1, c2)):
            q, tones = q0 + 2 * h, CH[ch]
            bass = ROOT[ch] if h == 0 or c1 != c2 else FIFTH[ch]
            if tiptoe or bridge:
                li.play('pizz', q, bass + 12, .5, .85 if tiptoe else .36, -.05, .08)
            else:
                li.play('tuba', q, bass, .5, .36, -.05, .08)
            for j, m in enumerate(tones):
                li.play('pizz', q + 1 + .015 * j, m, .3, .34 if tiptoe else .15, -.42 + .2 * j)
                if parade or (bridge and h):
                    li.play('pizz', q + 1.5 + .015 * j, m, .25, .1, -.42 + .2 * j)
                if not tiptoe:
                    bu.play('brass', q + 1, m, .22, .062, .5 - .2 * j, .22)
                if parade:
                    bu.play('brass', q + 1.5, m, .18, .05, .5 - .2 * j, .22)
            if not tiptoe:
                for j, n in enumerate([0, 1, 2, 1, 0, 1, 2, 1]):
                    bu.play('strings', q + j * .25, tones[n] + 12, .16, .085, .35 if j % 2 else -.35, .2)
        wood = .2 if tiptoe else .1
        li.hit('wood', q0 + (0 if tiptoe else 1), wood, .3)
        li.hit('wood2', q0 + (2 if tiptoe else 3), wood, .38)
        if i % 2:
            li.hit('wood', q0 + 3.5, .08, .3)
        if tiptoe:
            continue
        for j in range(8):
            li.hit('shake', q0 + j * .5, .03 if j % 2 else .017, .45)
        if i in ((1, 5) if name.startswith('sneak') else (3, 7) if name == 'parade2' else (3,)):
            li.hit('pop', q0 + 3, .12, -.5)                  # little answers from the goblins
            li.hit('pop', q0 + 3.5, .09, .5)
        bu.hit('kick', q0, .36, 0, .03)
        bu.hit('kick', q0 + 2, .33, 0, .03)
        if i % 2:
            bu.hit('kick', q0 + 2.5, .22, 0, .03)
        for off, v in [(1, .17), (3, .18), (1.75, .06), (2.75, .05), (3.5, .08)]:
            bu.hit('snare' if v > .1 else 'roll', q0 + off, v, .08, .12)
        if parade:
            bu.hit('clap', q0 + 1, .1, -.25)
            bu.hit('clap', q0 + 3, .1, -.25)
            li.hit('tri', q0 + 2, .03, .6)
        if name == 'parade2' and i in (1, 4):
            bu.line('glock', b, 'b5.5 d6.5 g6.5 d6.5 b5:1 r:1' if i == 1 else 'c6.5 e6.5 g6.5 e6.5 c6:1 r:1', .04, .4)
        if i == 0:
            bu.hit('crash', q0, .085, -.3, .2)
        if i == len(SECTIONS[name][0]) - 1:                  # fill into the next section
            for j, k in enumerate(['roll', 'roll', 'snare', 'tom', 'tom']):
                bu.hit(k, q0 + 2.75 + j * .25, .1 + .025 * j, -.3 + .15 * j)
    return li.render(.9), bu.render(.9)


def lufs(x):
    p = subprocess.run(['ffmpeg', '-nostats', '-hide_banner', '-f', 'f32le', '-ar', str(R), '-ac', '2', '-i', '-', '-af', 'ebur128=framelog=quiet', '-f', 'null', '-'],
                       input=x.astype(np.float32).tobytes(), capture_output=True, check=True)
    return float(re.findall(rb'I:\s+(-?[\d.]+) LUFS', p.stderr)[-1])


def write(name, clips):
    """Loops sit in one file with wrapped guard samples, so MP3 padding never reaches a loop point."""
    pad, parts, index, at = R // 10, [], {}, 0
    for key, x in clips.items():
        index[key] = [at + pad, at + pad + len(x)]
        parts.append(np.pad(np.tanh(x * 1.05) / 1.05, ((pad, pad), (0, 0)), mode='wrap'))
        at += len(parts[-1])
    pcm = (np.concatenate(parts) * 32767).astype('<i2')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 's16le', '-ar', str(R), '-ac', '2', '-i', '-', '-b:a', '128k', str(OUT / name)],
                   input=pcm.tobytes(), check=True)
    return index


def main():
    song = yard()
    wait, _ = raid(['tiptoe', 'sneak', 'sneak2', 'pause'])
    battle, crowd = raid(['parade', 'bridge', 'sneak2', 'parade2', 'sneak', 'bridge2', 'parade', 'sneak3'])
    song *= 10 ** ((-20 - lufs(song)) / 20)
    g = 10 ** ((-16 - lufs(battle + crowd)) / 20)
    clips = write('yard-song.mp3', dict(yard=song)) | write('raid-song.mp3', dict(raid=wait * g, battle=battle * g, crowd=crowd * g))
    (OUT / 'scenes.json').write_text(json.dumps(dict(rate=R, beat=round(60 / BPM * R), clips=clips), indent=2) + '\n')


if __name__ == '__main__':
    main()
