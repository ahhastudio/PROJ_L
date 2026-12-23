"""Relic discovery sounds for tools/bake-sfx.py, played on the instruments of tools/bake-scenes.py.

Chests (common, rare) creak open into a music box. Minibosses and wonders (epic, legendary)
earn a toy fanfare that ends in the same sparkle. All in G, the key of the yard, flight and team music.
"""
import importlib.util
from pathlib import Path

import numpy as np
from scipy import signal

spec = importlib.util.spec_from_file_location('bake_scenes', Path(__file__).with_name('bake-scenes.py'))
SCENES = importlib.util.module_from_spec(spec)
spec.loader.exec_module(SCENES)
R, midi, tm = SCENES.R, SCENES.midi, SCENES.tm


class Cue:
    """Like Part, but in seconds and without humanised timing."""
    def __init__(self, seconds):
        self.x = np.zeros(round(seconds * R))
        self.wet = self.x.copy()
    def put(self, at, y, v, send=.2):
        a = round(at * R)
        y = y[:max(0, len(self.x) - a)] * v
        self.x[a:a + len(y)] += y
        self.wet[a:a + len(y)] += y * send
    def play(self, k, at, notes, d, v, send=.2):
        for n in notes.split():
            self.put(at, SCENES.tone(k, midi(n), d), v, send)
    def run(self, k, at, notes, gap, d, v, send=.2, grow=1):
        for i, n in enumerate(notes.split()):
            self.play(k, at + i * gap, n, d, v * grow ** i, send)
    def hit(self, k, at, v, send=.1): self.put(at, SCENES.perc(k), v, send)
    def done(self):
        t = tm(1.1)
        ir = SCENES.band(np.random.default_rng(4).normal(size=len(t)) * np.exp(-t * 6) * (t > .012), 300, 8000)
        y = self.x + signal.fftconvolve(self.wet, ir / np.linalg.norm(ir))[:len(self.x)]
        return y * np.clip((len(y) - np.arange(len(y))) / (.12 * R), 0, 1)


def lid(c, at=0):
    """Squeaky hinge, wooden knock, then the lid pops."""
    t = tm(.2)
    u = t / t[-1]
    f = 430 + 520 * u ** 1.6 + 26 * np.sin(2 * np.pi * 31 * t)
    creak = signal.sawtooth(2 * np.pi * np.cumsum(f) / R) * (.55 + .45 * np.sign(np.sin(2 * np.pi * 38 * t))) * np.sin(np.pi * u) ** .7
    c.put(at, SCENES.band(creak, 600, 2600), .16, .1)
    c.hit('wood2', at + .2, .5)
    c.hit('tom', at + .2, .3)
    c.hit('pop', at + .23, .5)


def shimmer(c, at, n, lo, hi, v, seed):
    r = np.random.default_rng(seed)
    scale = [m for m in range(midi(lo), midi(hi) + 1) if m % 12 in (7, 9, 11, 2, 4)]
    for i in range(n):
        c.put(at + i * .055 + r.uniform(0, .02), SCENES.tone('box', int(r.choice(scale)), .3), v * (1 - .55 * i / n), .5)


def tada(c, at, notes, d, brass=.0):
    c.play('xylo', at, notes, d, .3, .2)
    c.play('clarinet', at, notes, d, .16, .2)
    if brass: c.play('brass', at, notes, d, brass, .3)


def common():
    c, t = Cue(1.7), .3
    lid(c)
    c.run('box', t, 'd6 g6 b6', .075, .3, .3, .35)
    c.play('box', t + .24, 'd7', .7, .32, .45)
    c.play('nylon', t + .24, 'g4 b4 d5', .8, .13)
    return c


def rare():
    c, t = Cue(2.2), .3
    lid(c)
    c.run('box', t, 'd6 e6 g6 a6 b6 d7', .06, .3, .25, .35, 1.05)
    c.play('box', t + .4, 'g6 b6 g7', .9, .2, .45)
    c.play('nylon', t + .4, 'g3 d4 g4 b4', 1.1, .15)
    shimmer(c, t + .55, 7, 'g6', 'd7', .09, 1)
    return c


def epic():
    c, t = Cue(2.4), .01
    for i in range(4): c.hit('roll', t + i * .06, .14 + .05 * i)
    for i, n in enumerate(['d5', 'g5', 'b5']): tada(c, t + .24 + i * .13, n, .09, .12)
    a = t + .65
    tada(c, a, 'g5 b5 d6', .7, .11)
    c.play('tuba', a, 'g2', .5, .33)
    c.hit('crash', a, .25, .3)
    c.hit('kick', a, .5)
    c.run('glock', a + .1, 'g6 b6 d7 g7', .09, .4, .1, .4)
    shimmer(c, a + .5, 12, 'd6', 'd7', .1, 2)
    return c


def legendary():
    c, t = Cue(3.9), .01
    for i in range(6): c.hit('roll', t + i * .055, .1 + .04 * i)
    a = t + .33
    for q, n, d in [(0, 'g4 b4 d5', .1), (.14, 'g4 b4 d5', .07), (.24, 'g4 b4 d5', .07), (.36, 'b4 d5 g5', .22), (.64, 'a4 c5 e5', .1), (.8, 'a4 d5 f#5', .16)]:
        tada(c, a + q, n, d, .1)
        c.hit('snare', a + q, .2)
    for q, n in [(0, 'g2'), (.36, 'g2'), (.64, 'c3'), (.8, 'd3')]: c.play('tuba', a + q, n, .14, .32)
    e = a + 1.06
    tada(c, e, 'b4 d5 g5 b5', 1.15, .11)
    c.play('tuba', e, 'g2', .8, .36)
    c.hit('crash', e, .33, .35)
    c.hit('kick', e, .6)
    c.hit('clap', e, .3)
    c.run('glock', e + .12, 'd6 g6 b6 d7 g7 d7 b6 g6', .085, .4, .1, .4)
    c.play('strings', e, 'g4 b4 d5', 1.1, .1, .4)
    shimmer(c, e + .75, 20, 'd6', 'g7', .11, 3)
    return c


def relic_cues(rate):
    """Finished mono cues at the bank's sample rate; rarer relics are a little louder."""
    cues = {}
    for name, make, loud in [('relicCommon', common, .17), ('relicRare', rare, .19), ('relicEpic', epic, .21), ('relicLegendary', legendary, .23)]:
        y = make().done()
        n = round(.04 * R)
        y *= loud / np.sqrt(signal.fftconvolve(y * y, np.ones(n) / n, 'same').max())
        cues[name] = signal.resample_poly(np.tanh(y * 1.05) / 1.05, rate, R)
    return cues
