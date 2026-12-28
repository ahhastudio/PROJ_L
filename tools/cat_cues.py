"""The giant cat's voice for tools/bake-sfx.py: a sung meow, a purr, a chirrup as it pounces and a soft poof.

Baked last so that every older sound keeps its random numbers.
"""
import numpy as np
from scipy import signal

from relic_cues import R, SCENES, Cue, chirp, shimmer, tm


def voice(seconds, pitch, mouth, seed, breath=.05):
    """A buzzing throat through two moving formants. pitch and mouth: [(0..1, value)] tracks."""
    t = tm(seconds)
    u = t / t[-1]
    f = np.interp(u, *zip(*pitch)) * (1 + .012 * np.sin(2 * np.pi * 6.2 * t))
    open_ = np.interp(u, *zip(*mouth))
    phase = 2 * np.pi * np.cumsum(f) / R
    f1, f2 = 420 + 620 * open_, 2350 - 950 * open_
    y = np.zeros(len(t))
    for n in range(1, 22):
        h = f * n
        gain = np.exp(-((h - f1) / 260) ** 2) + .55 * np.exp(-((h - f2) / 420) ** 2) + .12 / n
        y += gain * np.sin(n * phase) * (h < R * .42)
    air = SCENES.band(np.random.default_rng(seed).normal(size=len(t)), 1800, 6500)
    y = y / np.max(np.abs(y)) + breath * air
    return y * np.clip(t / .05, 0, 1) * np.clip((t[-1] - t) / .16, 0, 1)


def meow():
    c = Cue(1.5)
    c.put(.02, voice(.85, [(0, 294), (.16, 415), (.35, 494), (.58, 440), (1, 285)], [(0, .05), (.2, .55), (.5, 1), (1, .15)], 21), .62, .3)
    return c


def purr():
    c = Cue(1.7)
    t = tm(1.45)
    beat = np.maximum(0, np.sin(2 * np.pi * (22 * t + 1.6 * t*t))) ** 2
    low = SCENES.band(np.random.default_rng(22).normal(size=len(t)), 60, 420)
    c.put(.02, (low * 1.3 + .5 * np.sin(2 * np.pi * 86 * t)) * beat * np.sin(np.pi * t / t[-1]) ** .6, .6, .1)
    c.put(.75, voice(.42, [(0, 420), (.48, 494), (1, 382)], [(0, .1), (.5, .5), (1, .2)], 23), .3, .3)
    return c


def pounce():
    c = Cue(.7)
    t = tm(.3)
    trill = voice(.3, [(0, 440), (.45, 750), (1, 587)], [(0, .2), (1, .6)], 24) * (.55 + .45 * np.sin(2 * np.pi * 27 * t))
    c.put(.01, trill, .5, .25)
    c.put(.12, chirp(.24, 300, 900) * np.exp(-tm(.24) * 8), .16, .3)
    return c


def poof():
    c = Cue(1.3)
    t = tm(.5)
    c.put(.01, SCENES.band(np.random.default_rng(25).normal(size=len(t)), 250, 3200) * np.exp(-t * 11), .6, .3)
    c.hit('pop', .02, .6)
    c.put(.06, chirp(.3, 900, 260) * np.exp(-tm(.3) * 7), .22, .3)
    c.run('box', .16, 'f#6 e6 d6', .076, .28, .14, .34)
    shimmer(c, .3, 6, 'd6', 'a6', .075, 26)
    return c


def cat_cues(rate):
    cues = {}
    for name, make, loud in [('catMeow', meow, .17), ('catPurr', purr, .12), ('catPounce', pounce, .13), ('catPoof', poof, .16)]:
        y = make().done()
        n = round(.04 * R)
        y *= loud / np.sqrt(signal.fftconvolve(y * y, np.ones(n) / n, 'same').max())
        cues[name] = signal.resample_poly(np.tanh(y * 1.05) / 1.05, rate, R)
    return cues
