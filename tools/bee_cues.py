"""World Tree bee sounds for tools/bake-sfx.py: a fat lazy buzz, a cheeky "bzz-bzz!" and a knock that lets the air out.

Baked last so that every older sound keeps its random numbers.
"""
import numpy as np
from scipy import signal

from relic_cues import R, SCENES, Cue, chirp, shimmer, tm


def track(u, points):
    return np.interp(u, *zip(*points))


def buzz(seconds, pitch, loud, bright, flutter=23):
    """Wings through a soft nose. pitch (Hz), loud and bright (0..1): [(0..1, value)] tracks."""
    t = tm(seconds)
    u = t / t[-1]
    f = track(u, pitch) * (1 + .018 * np.sin(2 * np.pi * 5.3 * t) + .012 * np.sin(2 * np.pi * flutter * t))
    phase, open_ = 2 * np.pi * np.cumsum(f) / R, track(u, bright)
    y = np.zeros(len(t))
    for n in range(1, 26):
        h = f * n
        # A round body, and a nasal hump that opens and closes: the "z" of the buzz
        gain = np.exp(-h / 420) + (.09 + .27 * open_) * np.exp(-((h - 700 - 750 * open_) / 420) ** 2) + .05 / n
        y += gain * np.sin(n * phase + .7 * n * n)
    y /= np.max(np.abs(y))
    y *= 1 - .28 * (.5 + .5 * np.sin(2 * np.pi * flutter * t))
    return y * track(u, loud) * np.clip(t / .015, 0, 1) * np.clip((t[-1] - t) / .03, 0, 1)


def hum():
    c = Cue(1.45)
    c.put(.01, buzz(1.35, [(0, 98), (.35, 147), (.56, 165), (.78, 110), (1, 92)], [(0, 0), (.38, 1), (.6, .85), (1, 0)], [(0, 0), (.45, .8), (1, .05)]), .6, .12)
    return c


def tease():
    c = Cue(.66)
    c.put(.01, buzz(.19, [(0, 185), (.4, 220), (1, 196)], [(0, .6), (.3, 1), (1, .5)], [(0, .2), (.5, .8), (1, .3)], 31), .5, .1)
    c.put(.25, buzz(.3, [(0, 233), (.35, 311), (1, 294)], [(0, .7), (.3, 1), (.75, .8), (1, 0)], [(0, .4), (.4, 1), (1, .7)], 31), .6, .14)
    return c


STAR = 2.1    # the bee becomes a star here (GONE in src/render/bees-view.ts)


def hit():
    c = Cue(2.6)
    # Boing: a pop, a rubber thump and a spring that wobbles to rest
    t = tm(.34)
    c.hit('pop', .01, .8)
    c.put(.01, np.sin(2 * np.pi * (70 * t + 3 * (1 - np.exp(-t * 30)))) * np.exp(-t * 13), .7, .1)
    f = 196 * (1 + 1.1 * t / t[-1]) * (1 + .34 * np.exp(-t * 6) * np.sin(2 * np.pi * 15 * t))
    p = 2 * np.pi * np.cumsum(f) / R
    c.put(.02, (np.sin(p) + .3 * np.sin(2 * p) + .14 * np.sin(3 * p)) * np.exp(-t * 6.5) * np.clip(t / .004, 0, 1) * np.clip((t[-1] - t) / .05, 0, 1), .62, .15)
    # Air leaves the balloon: loose lips flap ever faster while the squeal climbs in loops and grows distant
    t = tm(STAR - .24)
    u = t / t[-1]
    away = (1 - u) ** .95 * np.clip(t / .03, 0, 1)
    loop = np.sin(2 * np.pi * 2.6 * u ** .85)
    f = 392 * 3 ** (u ** 1.2) * (1 + .17 * loop * (1 - .6 * u) + .02 * np.sin(2 * np.pi * 17 * t))
    p = 2 * np.pi * np.cumsum(f) / R
    flap = 2 * np.pi * np.cumsum(track(u, [(0, 26), (.5, 38), (1, 58)]) * (1 + .15 * loop)) / R
    lips = np.maximum(0, np.sin(flap)) ** 1.4
    air = SCENES.band(np.random.default_rng(31).normal(size=len(t)), 500, 3600)
    c.put(.22, (np.sin(p) + .22 * np.sin(2 * p) + .1 * np.sin(3 * p)) * (.35 + .65 * lips) * away, .62, .3)
    c.put(.22, buzz(t[-1] + 1 / R, [(0, 104), (.5, 139), (1, 208)], [(0, 1), (.35, .6), (.8, 0), (1, 0)], [(0, .6), (1, 1)], 29)[:len(t)] * lips, .75, .12)
    c.put(.22, air * lips * away ** 1.5, .2, .2)
    c.run('glock', STAR, 'a6 d7', .05, .4, .17, .5)
    shimmer(c, STAR + .06, 4, 'g6', 'd7', .05, 32)
    return c


def bee_cues(rate):
    cues = {}
    for name, make, loud in [('beeBuzz', hum, .13), ('beeHit', hit, .2), ('beeTease', tease, .14)]:
        y = make().done()
        n = round(.04 * R)
        y *= loud / np.sqrt(signal.fftconvolve(y * y, np.ones(n) / n, 'same').max())
        cues[name] = signal.resample_poly(np.tanh(y * 1.05) / 1.05, rate, R)
    return cues
