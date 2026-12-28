"""Buff box sounds for tools/bake-sfx.py, on the same toy instruments and key (D) as the relic cues.

A slide whistle brings the pillow parachute down; a hit in the air is a party popper and a tiny fanfare.
Baked after the relic cues so that every older sound keeps its random numbers.
"""
import numpy as np
from scipy import signal

from relic_cues import R, SCENES, Cue, shimmer, tada, tm


def slide(seconds, start, end, wobble=0):
    """Slide whistle from start to end Hz, with an optional flutter."""
    t = tm(seconds)
    u = t / t[-1]
    f = start * (end / start) ** (u ** .8) * (1 + wobble * np.sin(2 * np.pi * 7 * t))
    p = 2 * np.pi * np.cumsum(f) / R
    air = SCENES.band(np.random.default_rng(8).normal(size=len(t)), 1200, 4200)
    return (np.sin(p) + .12 * np.sin(2 * p) + .07 * air) * np.clip(t / .03, 0, 1) * np.clip((t[-1] - t) / .09, 0, 1)


def popper(c, at, v):
    """Party popper: a crack, a chest thump and a spray of paper."""
    t = tm(.9)
    n = np.random.default_rng(9).normal(size=len(t))
    c.put(at, SCENES.band(n, 700, 9000) * np.exp(-t * 75), .95 * v, .25)
    c.put(at, np.sin(2 * np.pi * (58 * t + 2.6 * (1 - np.exp(-t * 34)))) * np.exp(-t * 11), .95 * v, .1)
    paper = SCENES.band(n[::-1], 3500, 12000) * np.exp(-t * 5) * np.clip(t / .05, 0, 1)
    c.put(at + .03, paper * (.6 + .4 * np.sign(np.sin(2 * np.pi * 27 * t))), .16 * v, .3)


def arrive():
    c = Cue(2.1)
    c.run('glock', .01, 'a5 d6 a5 d6', .1, .3, .24, .4)
    c.put(.42, slide(1.15, 1480, 620, .022), .24, .35)
    c.play('box', 1.5, 'd6 f#6', .4, .2, .4)
    return c


def sky():
    c, t = Cue(3.1), .01
    popper(c, t, 1)
    c.hit('crash', t, .3, .3)
    c.put(t + .05, slide(.32, 520, 1900), .16, .3)
    a = t + .3
    for q, n, d in [(0, 'a4 d5 f#5', .1), (.13, 'a4 d5 f#5', .1), (.26, 'b4 e5 g5', .1), (.4, 'd5 f#5 a5', .8)]:
        tada(c, a + q, n, d, .11)
    for q, n in [(0, 'd2'), (.26, 'a2'), (.4, 'd2')]: c.play('tuba', a + q, n, .3, .33)
    c.hit('clap', a + .4, .4)
    c.hit('kick', a + .4, .5)
    c.run('glock', a + .46, 'd6 f#6 a6 d7 f#6 a6 d7', .07, .35, .11, .4)
    shimmer(c, a + .8, 18, 'a5', 'd7', .11, 11)
    return c


def ground():
    c, t = Cue(1.6), .01
    popper(c, t, .5)
    c.hit('pop', t + .02, .6)
    tada(c, t + .16, 'a4 d5', .1)
    tada(c, t + .3, 'd5 f#5', .4)
    c.play('tuba', t + .3, 'd2', .3, .28)
    c.run('box', t + .36, 'f#6 a6 d7', .07, .3, .2, .4)
    return c


def end():
    c = Cue(1.4)
    c.run('box', .01, 'a5 f#5 d5', .15, .4, .3, .4, .85)
    c.put(.1, slide(.6, 700, 330), .07, .3)
    return c


def box_cues(rate):
    cues = {}
    for name, make, loud in [('boxArrive', arrive, .13), ('boxSky', sky, .24), ('boxGround', ground, .18), ('frenzyEnd', end, .11)]:
        y = make().done()
        n = round(.04 * R)
        y *= loud / np.sqrt(signal.fftconvolve(y * y, np.ones(n) / n, 'same').max())
        cues[name] = signal.resample_poly(np.tanh(y * 1.05) / 1.05, rate, R)
    return cues
