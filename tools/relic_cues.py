"""Relic discovery sounds for tools/bake-sfx.py, played on the instruments of tools/bake-scenes.py.

A dream bubble (common) pops and a sealed shrine (rare) shatters into a music box. Minibosses and wonders (epic, legendary)
earn a toy fanfare that ends in the same sparkle. The reward fanfares resolve in D, like the yard theme.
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


OPEN = .5   # the bubble or the seal breaks here; the reveal on screen (hud.css --open) uses the same time


def chirp(seconds, start, end, wobble=0, rate=9):
    t = tm(seconds)
    f = start * (end / start) ** (t / t[-1]) * (1 + wobble * np.sin(2 * np.pi * rate * t))
    return np.sin(2 * np.pi * np.cumsum(f) / R)


def bubble(c):
    """A dream bubble swells with a wobble, then pops into droplets."""
    t = tm(OPEN)
    c.put(0, chirp(OPEN, 250, 640, .07) * np.sin(np.pi * t / t[-1]) ** .8 * (.35 + .65 * t / t[-1]), .2, .25)
    c.put(OPEN, chirp(.05, 520, 1900) * np.exp(-tm(.05) * 45), .6, .3)
    c.hit('pop', OPEN, .75)
    for q, f, v in [(.07, 1250, .14), (.12, 1700, .11), (.19, 1450, .08)]:
        c.put(OPEN + q, chirp(.05, f, f * 1.7) * np.exp(-tm(.05) * 60), v, .45)


def seal(c):
    """Old stone hums and cracks three times, then the crystal seal shatters."""
    t, r = tm(OPEN), np.random.default_rng(12)
    c.put(0, SCENES.band(r.normal(size=len(t)), 70, 420) * (t / t[-1]) ** 2, .32, .2)
    c.put(0, np.sin(2 * np.pi * 98 * t) * (t / t[-1]) ** 1.5, .22, .2)
    for q, v in [(.14, .3), (.29, .4), (.4, .5)]: c.hit('wood2', q, v)
    s = tm(.7)
    c.put(OPEN, SCENES.band(r.normal(size=len(s)), 2600, 11000) * np.exp(-s * 13), .4, .45)
    c.put(OPEN, np.sin(2 * np.pi * (62 * s + 2 * (1 - np.exp(-s * 30)))) * np.exp(-s * 9), .5, .1)
    for i in range(9): c.put(OPEN + .02 + i * .034, SCENES.tone('glock', int(r.integers(91, 105)), .16), .13 * (1 - i / 11), .5)


def shimmer(c, at, n, lo, hi, v, seed):
    r = np.random.default_rng(seed)
    scale = [m for m in range(midi(lo), midi(hi) + 1) if m % 12 in (2, 4, 6, 9, 11)]
    for i in range(n):
        c.put(at + i * .055 + r.uniform(0, .02), SCENES.tone('box', int(r.choice(scale)), .3), v * (1 - .55 * i / n), .5)


def tada(c, at, notes, d, brass=.0):
    c.play('xylo', at, notes, d, .3, .2)
    c.play('clarinet', at, notes, d, .16, .2)
    if brass: c.play('brass', at, notes, d, brass, .3)


def common_tune(c, t):
    c.run('box', t, 'd6 a6 b6', .075, .3, .3, .35)
    c.play('box', t + .24, 'a6', .7, .32, .45)
    c.play('nylon', t + .24, 'd4 f#4 a4', .8, .13)


def rare_tune(c, t):
    c.run('box', t, 'd6 a6 b6 f#6 e6 d6', .06, .3, .25, .35, 1.05)
    c.play('box', t + .4, 'd6 f#6 a6', .9, .2, .45)
    c.play('nylon', t + .4, 'd3 a3 d4 f#4', 1.1, .15)
    shimmer(c, t + .55, 7, 'd6', 'a6', .09, 1)


def common():
    c = Cue(2)
    bubble(c)
    common_tune(c, OPEN + .1)
    return c


def rare():
    c = Cue(2.6)
    seal(c)
    rare_tune(c, OPEN + .14)
    return c


def epic():
    c, t = Cue(2.4), .01
    for i in range(4): c.hit('roll', t + i * .06, .14 + .05 * i)
    for i, n in enumerate(['d5', 'a5', 'b5']): tada(c, t + .24 + i * .13, n, .09, .12)
    a = t + .65
    tada(c, a, 'd5 f#5 a5', .7, .11)
    c.play('tuba', a, 'd2', .5, .33)
    c.hit('crash', a, .25, .3)
    c.hit('kick', a, .5)
    c.run('glock', a + .1, 'd6 f#6 a6 d7', .09, .4, .1, .4)
    shimmer(c, a + .5, 12, 'a5', 'a6', .1, 2)
    return c


def legendary():
    c, t = Cue(3.9), .01
    for i in range(6): c.hit('roll', t + i * .055, .1 + .04 * i)
    a = t + .33
    for q, n, d in [(0, 'd4 f#4 a4', .1), (.14, 'd4 f#4 a4', .07), (.24, 'd4 f#4 a4', .07), (.36, 'f#4 a4 d5', .22), (.64, 'e4 g4 b4', .1), (.8, 'e4 a4 c#5', .16)]:
        tada(c, a + q, n, d, .1)
        c.hit('snare', a + q, .2)
    for q, n in [(0, 'd2'), (.36, 'd2'), (.64, 'g2'), (.8, 'a2')]: c.play('tuba', a + q, n, .14, .32)
    e = a + 1.06
    tada(c, e, 'f#4 a4 d5 f#5', 1.15, .11)
    c.play('tuba', e, 'd2', .8, .36)
    c.hit('crash', e, .33, .35)
    c.hit('kick', e, .6)
    c.hit('clap', e, .3)
    c.run('glock', e + .12, 'a5 d6 f#6 a6 d7 a6 f#6 d6', .085, .4, .1, .4)
    c.play('strings', e, 'd4 f#4 a4', 1.1, .1, .4)
    shimmer(c, e + .75, 20, 'a5', 'd7', .11, 3)
    return c


def finish(recipes, rate):
    """Finished mono cues at the bank's sample rate; rarer relics are a little louder."""
    cues = {}
    for name, make, loud in recipes:
        y = make().done()
        n = round(.04 * R)
        y *= loud / np.sqrt(signal.fftconvolve(y * y, np.ones(n) / n, 'same').max())
        cues[name] = signal.resample_poly(np.tanh(y * 1.05) / 1.05, rate, R)
    return cues


def relic_cues(rate):
    # The instruments share one random stream, and these notes used to be drawn first. Drawing them in the
    # same order keeps the fanfares and every cue baked after them exactly as they were approved.
    for k in ('wood2', 'tom', 'pop'): SCENES.perc(k)
    common_tune(Cue(2), 0)
    rare_tune(Cue(2.6), 0)
    return finish([('relicEpic', epic, .21), ('relicLegendary', legendary, .23)], rate)


def shrine_cues(rate):
    """Bake last: these two may draw new random numbers."""
    return finish([('relicCommon', common, .17), ('relicRare', rare, .19)], rate)
