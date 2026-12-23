"""Sounds of the ending for tools/bake-sfx.py: the barrier, the clash, the light and the dust.

The fight is glass, stone and air; once the light takes the Demon Lord only a music box is left.
All in G, so the homecoming music can follow. Times match src/ending-cinema.ts.
"""
import numpy as np

from relic_cues import Cue, SCENES, R, chirp, finish, shimmer, tm

GLASS = [(1, 1), (2.32, .62), (3.85, .4), (5.73, .27), (8.1, .16)]
METAL = [(1, 1), (1.51, .55), (2.76, .7), (4.07, .3), (5.4, .42), (8.93, .2)]


def ring(partials, f, seconds, decay):
    t = tm(seconds)
    return sum(np.sin(2 * np.pi * f * k * t + i) * a * np.exp(-t * decay * (1 + .45 * i)) for i, (k, a) in enumerate(partials)) / 2


def air(r, seconds, lo, hi):
    y = SCENES.band(r.normal(size=len(tm(seconds))), lo, hi)
    return y / np.max(np.abs(y))


def boom(seconds, start, end, decay):
    return chirp(seconds, start, end) * np.exp(-tm(seconds) * decay)


def splinters(c, r, at, n, spread, v):
    """Glass falling: many tiny rings, dense at first."""
    for _ in range(n):
        q = r.uniform(0, 1) ** 2
        c.put(at + q * spread, ring(GLASS, r.uniform(1500, 4300), .22, 26), v * r.uniform(.4, 1) * (1 - .7 * q), .4)


def ward_clash():
    c, r, t = Cue(1.7), np.random.default_rng(61), tm(1.5)
    c.put(0, boom(1.1, 130, 38, 4.5), .85, .1)
    c.put(0, air(r, .35, 300, 7000) * np.exp(-tm(.35) * 13), .55, .3)
    for f, v in [(392, .34), (415, .22), (622, .2)]: c.put(.004, ring(GLASS, f, 1.5, 3.2), v, .4)
    c.put(.03, np.sin(2 * np.pi * 98 * t) * (.55 + .45 * np.sin(2 * np.pi * 23 * t)) * np.exp(-t * 1.6), .3, .2)
    return c


def ward_crack():
    c, r = Cue(.8), np.random.default_rng(62)
    for q, v in [(0, .7), (.028, .4), (.062, .5)]: c.put(q, air(r, .06, 900, 9000) * np.exp(-tm(.06) * 75), v, .2)
    c.put(0, boom(.3, 210, 70, 13), .55, .1)
    c.put(.004, ring(GLASS, 1174.7, .6, 7), .32, .45)
    splinters(c, r, .05, 9, .35, .16)
    return c


def ward_shatter():
    c, r = Cue(2.3), np.random.default_rng(63)
    c.put(0, boom(1.3, 150, 32, 3.6), .95, .1)
    c.put(0, air(r, .8, 1500, 11000) * np.exp(-tm(.8) * 7), .62, .4)
    c.put(0, air(r, .5, 200, 1800) * np.exp(-tm(.5) * 9), .5, .2)
    splinters(c, r, .01, 70, 1.5, .24)
    return c


def lord_hold():
    """From the catch to the light: two seconds of a beam that will not stop."""
    c, r, n = Cue(2.25), np.random.default_rng(64), 2.0
    t = tm(n)
    grow = .5 + .5 * (t / n) ** 1.6
    c.put(0, boom(.9, 170, 36, 4), .8, .1)
    c.put(0, SCENES.perc('crash'), .3, .3)
    flutter = .72 + .28 * np.sin(2 * np.pi * (17 * t + 3.2 * t * t))
    c.put(0, air(r, n, 180, 2600) * flutter * grow, .36, .2)
    c.put(0, sum(np.sin(2 * np.pi * np.cumsum(f * (1 + .26 * (t / n) ** 2)) / R) for f in (98, 147.4, 196.5)) / 3 * grow, .42, .15)
    for q in (.7, .98, 1.22, 1.42, 1.58, 1.7): c.hit('kick', q, .3 + .16 * q)
    c.put(1.72, chirp(.28, 400, 2600) * np.linspace(0, 1, len(tm(.28))) ** 2, .2, .3)
    return c


def light_swallow():
    c, r, t = Cue(2.6), np.random.default_rng(65), tm(2.2)
    c.put(0, boom(1.4, 90, 30, 2.6), .6, .1)
    c.put(0, air(r, 2.2, 700, 7600) * np.exp(-t * 1.9), .3, .6)
    c.play('strings', .02, 'g4 b4 d5 g5', 1.5, .1, .7)
    c.run('box', .05, 'd7 b6 g6 d6', .11, .5, .13, .6)
    return c


def dust_away():
    """The body leaves on the wind over a lullaby that slows down; the last note lands with the crown alone."""
    c, r, n = Cue(4.7), np.random.default_rng(66), 3.6
    t = tm(n)
    c.put(0, air(r, n, 1400, 6500) * np.sin(np.pi * t / n) ** 1.3 * (.7 + .3 * np.sin(2 * np.pi * .9 * t)), .15, .5)
    at = .05
    for i, m in enumerate('d6 b5 g5 a5 b5 g5 e5 d5 g5'.split()):
        c.play('box', at, m, .6, .3 - .012 * i, .5)
        if i % 3 == 0: c.play('nylon', at, ['g3 d4', 'c4 e4', 'g3 b3'][i // 3], 1.1, .1, .35)
        at += .3 + .034 * i
    for q in (.5, 1.3, 2.0): shimmer(c, q, 11, 'g6', 'd7', .05, 67 + int(q * 10))
    return c


def crown_clink():
    c = Cue(.9)
    c.put(0, ring(METAL, 932, .8, 6.5), .5, .35)
    c.put(.0, ring(METAL, 1244, .5, 11), .22, .3)
    c.put(0, SCENES.perc('wood2'), .3, .1)
    return c


def crown_dust():
    c, r = Cue(1.5), np.random.default_rng(71)
    c.put(0, air(r, .9, 3000, 10000) * np.sin(np.pi * tm(.9) / .9) ** 2, .16, .5)
    shimmer(c, 0, 14, 'd6', 'd7', .13, 72)
    c.play('box', .5, 'g6 d7', .8, .16, .6)
    return c


def sky_open():
    c, r, n = Cue(4.2), np.random.default_rng(73), 2.8
    t = tm(n)
    c.put(0, boom(1.8, 110, 28, 2.2), .8, .1)
    c.put(0, air(r, n, 90, 900) * np.exp(-t * 1.2), .4, .2)
    c.put(0, air(r, 1.4, 900, 7000) * np.exp(-tm(1.4) * 2.6), .24, .5)
    for q, notes, d in [(.1, 'g3 d4 g4', .9), (.95, 'c4 e4 g4', .7), (1.6, 'd4 g4 b4 d5', 1.9)]:
        c.play('strings', q, notes, d, .13, .5)
        c.play('brass', q, notes, d, .055, .4)
    c.run('glock', 1.65, 'g6 b6 d7 g7', .1, .5, .09, .5)
    shimmer(c, 2.1, 16, 'd6', 'g7', .07, 74)
    return c


def ending_cues(rate):
    return finish([('wardClash', ward_clash, .17), ('wardCrack', ward_crack, .15), ('wardShatter', ward_shatter, .16), ('lordHold', lord_hold, .17),
                   ('lightSwallow', light_swallow, .13), ('dustAway', dust_away, .1), ('crownClink', crown_clink, .11), ('crownDust', crown_dust, .09), ('skyOpen', sky_open, .15)], rate)
