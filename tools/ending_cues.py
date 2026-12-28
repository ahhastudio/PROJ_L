"""Sounds of the ending for tools/bake-sfx.py: the barrier, the clash, the light and the dust.

The fight is glass, stone and air; the Demon Lord goes out screaming, and only then a music box is left.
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
    for f, v in [(294, .36), (311, .19), (440, .22), (887, .09)]: c.put(.004, ring(GLASS, f, 1.5, 3.2), v, .4)
    c.put(.03, np.sin(2 * np.pi * 73.42 * t) * (.55 + .45 * np.sin(2 * np.pi * 23 * t)) * np.exp(-t * 1.6), .3, .2)
    return c


def ward_crack():
    c, r = Cue(.8), np.random.default_rng(62)
    for q, v in [(0, .7), (.028, .4), (.062, .5)]: c.put(q, air(r, .06, 900, 9000) * np.exp(-tm(.06) * 75), v, .2)
    c.put(0, boom(.3, 210, 70, 13), .55, .1)
    c.put(.004, ring(GLASS, 1174.7, .6, 7), .32, .45)
    c.put(.057, ring(GLASS, 880, .55, 8), .22, .3)
    splinters(c, r, .07, 7, .31, .14)
    return c


def ward_shatter():
    c, r = Cue(2.3), np.random.default_rng(63)
    c.put(0, boom(1.3, 150, 32, 3.6), .95, .1)
    c.put(0, air(r, .8, 1500, 11000) * np.exp(-tm(.8) * 7), .62, .4)
    c.put(0, air(r, .5, 200, 1800) * np.exp(-tm(.5) * 9), .5, .2)
    c.put(.076, boom(.8, 185, 40, 5.8), .64, .14)
    splinters(c, r, .024, 54, 1.24, .22)
    splinters(c, r, .67, 15, 1.4, .13)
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
    c.put(0, sum(np.sin(2 * np.pi * np.cumsum(f * (1 + .26 * (t / n) ** 2)) / R) for f in (73.42, 110, 146.83)) / 3 * grow, .42, .15)
    for q in (.7, .98, 1.22, 1.42, 1.58, 1.7): c.hit('kick', q, .3 + .16 * q)
    c.put(1.72, chirp(.28, 400, 2600) * np.linspace(0, 1, len(tm(.28))) ** 2, .2, .3)
    return c


def light_swallow():
    c, r, t = Cue(2.6), np.random.default_rng(65), tm(2.2)
    c.put(0, boom(1.4, 90, 30, 2.6), .8, .1)
    c.put(0, SCENES.perc('crash'), .25, .4)
    c.put(0, air(r, 2.2, 700, 7600) * np.exp(-t * 1.9), .34, .5)
    c.put(.02, ring(GLASS, 1174.7, 1.2, 4), .14, .5)
    return c


def cry(r, seconds, contour, vowel, rough):
    """A creature's throat: a ragged buzz through moving formants. contour and vowel are (time 0..1, value) points."""
    t = tm(seconds)
    k = t / seconds
    f = np.interp(k, *zip(*contour)) * (1 + .035 * np.sin(2 * np.pi * 7.5 * t)) * (1 + .02 * np.interp(t, np.arange(0, seconds + .02, .012), r.normal(size=len(np.arange(0, seconds + .02, .012)))))
    p = np.cumsum(f) / R
    buzz = 2 * (p % 1) - 1 + rough * (2 * ((p / 2) % 1) - 1) + .35 * rough * r.normal(size=len(t))
    buzz *= 1 - .4 * rough * (.5 + .5 * np.sin(2 * np.pi * 61 * t))
    e = np.interp(k, *zip(*vowel))   # 0 'oo' .. 1 'eh'
    dark = SCENES.band(buzz, 250, 620) + .5 * SCENES.band(buzz, 700, 1100)
    bright = .8 * SCENES.band(buzz, 480, 860) + .9 * SCENES.band(buzz, 1500, 2300) + .5 * SCENES.band(buzz, 2500, 3500)
    y = dark * (1 - e) + bright * e
    return y / np.max(np.abs(y))


def lord_scream():
    """Pierced: a strangled "kweeeek", a choked gasp of disbelief, then a howl that breaks up with him."""
    c, r = Cue(3.9), np.random.default_rng(75)
    a = cry(r, .86, [(0, 142), (.12, 392), (.48, 329), (1, 182)], [(0, 0), (.18, 1), (1, .8)], .7)
    t = tm(.86)
    c.put(0, a * np.clip(t / .03, 0, 1) * np.clip((.86 - t) / .16, 0, 1), .6, .3)
    for q, f in [(1.0, 250), (1.2, 235)]:
        g, t = cry(r, .13, [(0, f), (1, f * .8)], [(0, .2), (1, .7)], .9), tm(.13)
        c.put(q, g * np.sin(np.pi * t / .13), .26, .2)
    n = 2.1
    t = tm(n)
    h = cry(r, n, [(0, 174), (.14, 305), (.37, 390), (.7, 264), (1, 98)], [(0, .2), (.12, 1), (.6, .8), (1, .15)], .85)
    crumble = 1 - np.clip(t / n * 1.5 - .45, 0, 1) * (.5 + .5 * np.sign(np.sin(2 * np.pi * (14 * t + 5 * t * t))))
    c.put(1.6, h * np.clip(t / .05, 0, 1) * np.clip((n - t) / .7, 0, 1) * SCENES.low(crumble, 90), .56, .45)
    return c


def dust_away():
    """The body is torn away on a gale of grit; when nothing is left the gale drops and three notes remain."""
    c, r, n = Cue(4.7), np.random.default_rng(66), 3.3
    t = tm(n)
    c.put(0, air(r, n, 500, 5200) * np.clip(t / .5, 0, 1) * np.clip((n - t) / 1.1, 0, 1) * (.7 + .3 * np.sin(2 * np.pi * 3.1 * t)), .3, .3)
    c.put(0, air(r, n, 60, 240) * np.sin(np.pi * t / n), .3, .1)
    for _ in range(170):
        q = r.beta(2.2, 2) * 2.9
        c.put(q, air(r, .03, 1800, 9000) * np.exp(-tm(.03) * 130), r.uniform(.05, .2), .3)
    for q, m in [(3.0, 'f#5'), (3.42, 'e5'), (3.92, 'd5')]: c.play('box', q, m, .6, .17, .6)
    return c


def crown_clink():
    c = Cue(.9)
    c.put(0, ring(METAL, 880, .8, 6.5), .5, .35)
    c.put(.0, ring(METAL, 1175, .5, 11), .22, .3)
    c.put(0, SCENES.perc('wood2'), .3, .1)
    c.put(.14, ring(METAL, 880, .49, 9), .14, .28)
    return c


def crown_dust():
    c, r = Cue(1.5), np.random.default_rng(71)
    c.put(0, air(r, .9, 3000, 10000) * np.sin(np.pi * tm(.9) / .9) ** 2, .16, .5)
    shimmer(c, 0, 14, 'd6', 'd7', .13, 72)
    c.play('box', .5, 'a6 d7', .8, .16, .6)
    return c


def sky_open():
    c, r, n = Cue(4.2), np.random.default_rng(73), 2.8
    t = tm(n)
    c.put(0, boom(1.8, 110, 28, 2.2), .8, .1)
    c.put(0, air(r, n, 90, 900) * np.exp(-t * 1.2), .4, .2)
    c.put(0, air(r, 1.4, 900, 7000) * np.exp(-tm(1.4) * 2.6), .24, .5)
    for q, notes, d in [(.1, 'd3 a3 d4', .9), (.95, 'g3 b3 d4', .7), (1.6, 'a3 d4 f#4 a4', 1.9)]:
        c.play('strings', q, notes, d, .13, .5)
        c.play('brass', q, notes, d, .055, .4)
    c.run('glock', 1.65, 'd6 a6 b6 d7', .1, .5, .09, .5)
    shimmer(c, 2.1, 16, 'd6', 'g7', .07, 74)
    return c


def ending_cues(rate):
    return finish([('wardClash', ward_clash, .17), ('wardCrack', ward_crack, .15), ('wardShatter', ward_shatter, .16), ('lordHold', lord_hold, .17),
                   ('lightSwallow', light_swallow, .13), ('dustAway', dust_away, .1), ('crownClink', crown_clink, .11), ('crownDust', crown_dust, .09), ('skyOpen', sky_open, .15), ('lordScream', lord_scream, .17)], rate)
