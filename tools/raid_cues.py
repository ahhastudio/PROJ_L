"""Raid notice for tools/bake-sfx.py: one minute before a raid, a small goblin horn answers from the hills.

Toy brass in G like the other cues; two notes and a drum tap, more cheeky than scary.
Baked last so that every older sound keeps its random numbers.
"""
import numpy as np
from scipy import signal

from relic_cues import R, Cue


def horn():
    c = Cue(1.9)
    for at, low, high, d, v in [(.01, 'g2', 'd4', .16, .8), (.22, 'g2', 'd4', .1, .6), (.36, 'c3', 'g4', .75, 1)]:
        c.play('tuba', at, low, d, .3 * v, .3)
        c.play('brass', at, high, d, .3 * v, .45)
    c.hit('tom', .01, .4)
    c.hit('tom', .36, .6)
    return c


def raid_cues(rate):
    y = horn().done()
    n = round(.04 * R)
    y *= .15 / np.sqrt(signal.fftconvolve(y * y, np.ones(n) / n, 'same').max())
    return {'raidHorn': signal.resample_poly(np.tanh(y * 1.05) / 1.05, rate, R)}
