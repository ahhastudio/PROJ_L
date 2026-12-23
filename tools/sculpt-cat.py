"""The Giant's cat: a round, soft-cheeked ginger kitten. One head, and one body for every pose; the tail is a tube the game bends itself (src/render/cat-model.ts).
The fur meshes carry no colours: red is the stripe field, green the cream field (both together: pink), blue the hollow shade. The edge is at one half,
so the game draws it sharp at any distance.
+Y up, +Z is the way it faces, the ground is y = 0, the unscaled head is 2.6 wide. The head is sculpted around its own centre.
  python3 tools/sculpt-cat.py /tmp/cat.glb              (numpy, scipy, scikit-image; under a minute)
  node tools/pack-dragon.mjs /tmp/cat.glb public/assets/cat.glb"""
import sys, time
import numpy as np
from sdfkit import F, Part, box, ell, rc, rot, smin, surface, write_glb

T0 = time.time()
A = lambda *a: np.array(a, float)
def lin(h):
    c = np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])
    return np.where(c < .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
def mix(a, b, t): t = np.clip(np.asarray(t, float), 0, 1); t = t[..., None] if t.ndim else t; return a + (b - a) * t
def ease(t): t = np.clip(t, 0, 1); return t * t * (3 - 2 * t)
def step(t, e=.03): return ease(t / e * .5 + .5)
PINK, BLUSH, INK, AMBER, HONEY, WHITE = map(lin, ('ff8196', 'ff9180', '301929', 'ffda76', 'bb592c', 'fffcf3'))
PUPIL, WARM = lin('24172c'), lin('713b39')
def field(d, e=.16): return np.clip(.5 + np.asarray(d, float) / e, 0, 1)
def P(v, s): return np.asarray(v, float) * A(s, 1, 1)

# ---------------------------------------------------------------- head, around its own centre
EAR = A(.75, .53, -.04)
def ear_frame(p, s): return (p - P(EAR, s).astype(F)) @ rot(-.12, .27 * s, -.36 * s)
def ear(s, inner=False):
    """A soft triangle, thin from front to back, leaning out."""
    def f(p):
        q = ear_frame(p, s); h = np.clip(q[:, 1] / .58, 0, 1); half = (.305 if not inner else .195) * (1 - h) + .01
        x = np.maximum(np.abs(q[:, 0]) - half, 0); y = np.maximum(np.maximum(q[:, 1] - (.54 if not inner else .42), -.34 - q[:, 1]), 0); z = q[:, 2] - (.17 if inner else 0)
        return (np.sqrt(x * x + y * y + z * z) - (.125 if not inner else .10)) * .82
    return f
def tuft(a, b, r, bend=(0, 0, 0), end=.012):
    """A lock of fur: fat at the root, ending in a point."""
    a, b = A(*a), A(*b); m = (a + b) / 2 + A(*bend); f, g = rc(a, m, r, r * .66), rc(m, b, r * .66, end)
    return lambda p: smin(f(p), g(p), r * .25)
EX, EY = .49, -.065
HEAD_SCALE = 1.27
head = Part(.05)
# Broad forehead, small muzzle and two soft cheeks below the eyes.
head.add(ell((0, .035, -.02), (1.214, .902, .96)), 'root')
head.pair(lambda s: ell(P((.614, -.235, .15), s), (.682, .556, .71)), 'root', .35)
head.pair(ear, 'root', .09).cuts(lambda s: ear(s, True), .05)
head.add(tuft((-.06, .84, .14), (.133, 1.026, .16), .115, (-.036, .056, 0), .032), 'root', .09)
head.pair(lambda s: ell(P((EX, EY + .035, .718), s), (.353, .341, .228)), 'root', .12)
head.pair(lambda s: ell(P((.134, -.309, .823), s), (.208, .16, .166)), 'root', .135)
head.add(ell((0, -.427, .696), (.31, .216, .182)), 'root', .19)

def cast(xy, f=head, z0=1.6):
    """Straight back onto the face."""
    xy = np.atleast_2d(np.asarray(xy, float)); z = np.full(len(xy), z0)
    for _ in range(90):
        e = f(np.c_[xy, z].astype(F)); z = z - e * .7
    return np.c_[xy, z]
OUT = {}
def put(group, v, f, col):
    g = OUT.setdefault(group, dict(v=[], f=[], col=[], n=[], k=0))
    v, f = np.asarray(v, float), np.asarray(f, int); n = np.zeros_like(v); fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    for k in range(3): np.add.at(n, f[:, k], fn)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
    g['v'].append(v); g['f'].append(f + g['k']); g['n'].append(n); g['k'] += len(v); g['col'].append(np.broadcast_to(col, v.shape).copy())
def decal(group, outline, col, lift, rings=7):
    """A flat shape pressed onto the face. The outline is seen from its own middle."""
    o = np.asarray(outline, float); c = o.mean(0); n = len(o); pts = [c[None]] + [c + (o - c) * k / rings for k in range(1, rings + 1)]
    v = cast(np.vstack(pts)); v[:, 2] += lift; f = [(0, 1 + j, 1 + (j + 1) % n) for j in range(n)]
    for r in range(rings - 1):
        a, b = 1 + r * n, 1 + (r + 1) * n
        for j in range(n): q = (j + 1) % n; f += [(a + j, b + j, b + q), (a + j, b + q, a + q)]
    f = np.array(f); e = v[f[0]]
    if np.cross(e[1] - e[0], e[2] - e[0])[2] < 0: f = f[:, ::-1]
    put(group, v, f, col if np.ndim(col) == 1 else col(v))
def oval(x, y, rx, ry, n=36, tilt=0., sq=2.):
    a = np.arange(n) / n * 2 * np.pi; c, s = np.cos(a), np.sin(a); u, w = rx * np.sign(c) * np.abs(c) ** (2 / sq), ry * np.sign(s) * np.abs(s) ** (2 / sq)
    return np.c_[x + u * np.cos(tilt) - w * np.sin(tilt), y + u * np.sin(tilt) + w * np.cos(tilt)]
def spline(pts, n):
    p = np.asarray(pts, float); p = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]]); k = len(p) - 3; out = []
    for u in np.linspace(0, k, n):
        i = min(int(u), k - 1); t = u - i; a, b, c, d = p[i:i + 4]
        out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return np.array(out)
def tube(group, C, r, col, ring=8):
    C = np.asarray(C, float); T = np.gradient(C, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True); v = []; X = A(0, .3, 1.)
    for i in range(len(C)):
        X = X - T[i] * (X @ T[i]); X /= np.linalg.norm(X); Y = np.cross(T[i], X); a = np.arange(ring) / ring * 2 * np.pi
        v.append(C[i] + r[i] * (np.cos(a)[:, None] * X + np.sin(a)[:, None] * Y))
    v = np.vstack(v + [C[:1], C[-1:]]); n = len(C); f = []
    for i in range(n - 1):
        for j in range(ring): q = (j + 1) % ring; f += [(i * ring + j, i * ring + q, (i + 1) * ring + q), (i * ring + j, (i + 1) * ring + q, (i + 1) * ring + j)]
    for j in range(ring): q = (j + 1) % ring; f += [(n * ring, q, j), (n * ring + 1, (n - 1) * ring + j, (n - 1) * ring + q)]
    put(group, v, f, col)
def stroke(group, pts, r, n=16, lift=.006, col=INK):
    C = cast(spline(pts, n)); C[:, 2] += lift; u = np.linspace(0, 1, n); tube(group, C, r * (.45 + .55 * np.sin(np.pi * np.clip(u, .03, .97)) ** .6), col)

def ink(group, part, pts, r=.017, n=14, taper=True):
    """A pen stroke lying on any surface: the points only need to be near it."""
    C = spline(pts, n)
    for _ in range(12):
        d = part(C.astype(F)); C = C - part.normal(C.astype(F), .01) * np.clip(d, -.1, .1)[:, None]
    C = C + part.normal(C.astype(F), .01) * r * .35; u = np.linspace(0, 1, n)
    tube(group, C, r * (1 - .88 * u ** 1.6) * np.clip(.45 + u * 8, 0, 1) if taper else r * (.4 + .6 * np.sin(np.pi * np.clip(u, .04, .96)) ** .6), INK, 7)
def tick(group, part, at, to, r=.017, bow=.03):
    a, b = A(*at), A(*to); d = b - a; side = np.cross(d, A(0, 0, 1)) if abs(d[2]) < .7 * np.linalg.norm(d) else np.cross(d, A(1, 0, 0)); side /= max(np.linalg.norm(side), 1e-6)
    ink(group, part, [a, (a + b) / 2 + side * bow, b], r, 9)
def face():
    # Keep the nose and mouth small and high on the muzzle.
    nose = np.array([(-.086, .012), (-.047, .043), (0, .04), (.047, .043), (.086, .012), (.042, -.035), (0, -.055), (-.042, -.035)])
    decal('face', nose + (0, -.218), INK, .016)
    decal('face', nose * .76 + (0, -.215), PINK, .028)
    decal('face', oval(-.023, -.202, .017, .009, 12), WHITE, .038, 2)
    for s in (1, -1):
        stroke('face', [(0, -.263), (0, -.302), (s * .066, -.357), (s * .139, -.350), (s * .185, -.305)], .020)
        decal('face', oval(s * .82, -.336, .152, .078, 32, .08 * s), BLUSH, .010)
        for k in range(2):
            x = s * (.788 + .061 * k)
            stroke('face', [(x + .016, -.309), (x - .016, -.36)], .010, 6, .018, lin('ed655b'))
        for x, y in ((.238, -.275), (.298, -.314), (.24, -.352)):
            decal('face', oval(s * x, y, .011, .011, 10), lin('804434'), .010, 2)
        for y, dy in ((-.32, .085), (-.423, -.098)):
            b = cast([(s * .425, y)])[0]
            e = b + A(s * .975, dy, -.29)
            C = spline([b - A(0, 0, .025), (b + e) / 2 + A(0, .061, .133), e], 14)
            tube('face', C, .0155 * (1 - np.linspace(0, .80, 14)), INK, 6)

        def ball(g, sleepy):
            # Crop every disc against the same lid, then project onto the curved face.
            cx = s * EX
            def lid(x):
                return EY + .082 - .096 * ((x - cx) / .31) ** 2 - .10 * (s * x - EX)
            def disc(dx, dy, rx, ry, col, lift):
                o = oval(cx + dx, EY + dy, rx, ry, 48)
                if sleepy: o[:, 1] = np.minimum(o[:, 1], lid(o[:, 0]))
                decal(g, o, col, lift)
            h = .262 if sleepy else .315
            disc(0, 0, .297, h, INK, .008)
            disc(0, -.012, .257, h - .045, lambda v: mix(HONEY, AMBER, ease((EY + .045 - v[:, 1]) / h)), .016)
            disc(-s * .012, -.009 if sleepy else .008, .218 if sleepy else .226, h - .076,
                 lambda v: mix(PUPIL, WARM, ease((EY - v[:, 1]) / h)), .024)
            for dx, dy, r in ((-.086, -.015, .057), (.082, -.124, .024)) if sleepy else ((-.092, .112, .077), (.094, -.079, .035), (-.033, -.164, .014)):
                decal(g, oval(cx + dx, EY + dy, r, r, 20), WHITE, .034, 3)
            if sleepy:
                xs = np.linspace(cx - .309, cx + .309, 9)
                stroke(g, np.c_[xs, lid(xs)], .033, 18, .036)
        ball('eye_play', False)
        ball('eye_lazy', True)
        for g, arc in [('eye_shut', (-.004, -.070, -.090, -.065, .012)),
                       ('eye_glad', (-.065, .051, .089, .055, -.065))]:
            stroke(g, [(s * (EX + dx), EY + dy) for dx, dy in zip((-.212, -.117, 0, .117, .212), arc)], .034, 20, .016)
        for a, b in (((.91, .35, .4), (1.03, .24, .35)), ((.985, .29, .31), (1.08, .17, .29))):
            tick('face', head, P(a, s), P(b, s), .014, .018 * s)

def head_fields(v, n):
    x, y, z = np.abs(v[:, 0]), v[:, 1], v[:, 2]; dark = np.full(len(v), -1.)
    def add(d, on=True): nonlocal dark; dark = np.maximum(dark, np.where(on, d, -1))
    # brow: three wedges, wide on top, pointed at the eyes
    for cx, w, lo, lean in ((0, .10, .36, 0), (.265, .077, .445, .23)):
        t = np.clip(np.minimum((y - lo) / .34, (z + .322) / .34), 0, 1)
        add(w * t ** .75 - np.abs(x - cx - lean * (y - .5)), (y > lo - .05) & (z > -.33))
    for y0, w, a in ((.06, .071, .87), (-.149, .058, .972)): t = np.clip((x - a) / .30, 0, 1); add(w * t ** .7 - np.abs(y - y0 + .25 * (x - .9)), (x > a - .05) & (z < .72) & (z > -.60))
    for z0, w in ((-.452, .066), (-.698, .08)): add(w * np.clip((.74 - x) / .45, 0, 1) ** .6 - np.abs(z - z0 + .25 * x * x), y > .05)
    m = .33 * (1 - np.sqrt((x / .54) ** 2 + ((y + .473) / .38) ** 2)); blaze = np.where((y < .24) & (y > -.45), .174 * np.clip((.09 - y) / .36, 0, 1) ** .9 - x, -1)
    cream = np.where(z > .12, np.maximum(m, blaze), -1)
    for s in (1, -1):
        q = ear_frame(v.astype(F), s); d = np.minimum(.205 * (1 - np.clip(q[:, 1] / .51, -.35, 1)) + .015 - np.abs(q[:, 0]), .075 - ear(s, True)(v.astype(F)))
        d = np.where((q[:, 2] > -.05) & (n[:, 2] > 0), d, -1); dark, cream = np.maximum(dark, d), np.maximum(cream, d)
    return dark, cream

# ---------------------------------------------------------------- bodies
PAWS = []
def paw(part, c, r=.255, yaw=0., k=.05):
    c = A(*c); R = rot(0, yaw); part.add(ell(c, (r * 1.04, r * .74, r * 1.18), R), 'root', k); PAWS.append((c, r, R))
def floor(part): return part.cut(box((0, -1.5, 0), (6, 1.5, 6), .01), .10)
def sit():
    b = Part(.05); b.add(ell((0, .72, -.16), (1.46, .84, 1.26)), 'root').add(ell((0, 1.34, .04), (1.12, .86, .92)), 'root', .40).add(ell((0, .62, .56), (.86, .60, .74)), 'root', .22)
    b.pair(lambda s: ell(P((1.12, .54, .22), s), (.51, .58, .76), rot(0, .15 * s)), 'root', .10)
    b.pair(lambda s: ell(P((.62, 1.26, .46), s), (.40, .54, .46)), 'root', .20).pair(lambda s: rc(P((.56, .90, .84), s), P((.421, .28, 1.22), s), .36, .275), 'root', .14)
    for s in (1, -1): paw(b, (s * .421, .205, 1.32), .344); paw(b, (s * 1.124, .185, 1.02), .304, s * .30)
    return floor(b), A(0, 2.51, .42), (-.025, .0, -.045)
def loaf():
    b = Part(.05); b.add(ell((0, .72, -.46), (1.50, .82, 1.62)), 'root').add(ell((0, .68, .48), (1.18, .70, .82)), 'root', .3)
    b.pair(lambda s: ell(P((1.08, .52, -.92), s), (.52, .58, .78)), 'root', .12)
    for s in (1, -1): paw(b, (s * .364, .181, 1.27), .317, -s * .25)
    return floor(b), A(0, 1.62, .86), (.025, 0, .075)
def curl():
    b = Part(.05); b.add(ell((.20, .66, -.28), (1.64, .78, 1.26)), 'root').add(ell((1.05, .70, -.06), (.92, .76, 1.04)), 'root', .14).add(ell((-.62, .64, -.02), (.90, .64, .90)), 'root', .25)
    paw(b, (.48, .23, 1.34), .28, -.95); paw(b, (1.02, .20, 1.10), .28, -1.1)
    return floor(b), A(-.52, 1.053, .88), (.07, .16, .14)
def crouch():
    b = Part(.05); b.add(ell((0, .60, .46), (.96, .54, .86)), 'root').add(ell((0, 1.00, -.44), (1.04, .76, .96)), 'root', .3).add(ell((0, 1.34, -1.22), (1.22, 1.04, 1.04)), 'root', .32)
    b.pair(lambda s: ell(P((.86, .92, -1.18), s), (.48, .78, .74)), 'root', .10).pair(lambda s: rc(P((.86, .52, -1.24), s), P((.86, .26, -1.10), s), .32, .24), 'root', .08)
    b.pair(lambda s: rc(P((.72, .58, .70), s), P((.86, .24, 1.42), s), .31, .25), 'root', .10)
    for s in (1, -1): paw(b, (s * .85, .203, 1.74), .337, s * .12); paw(b, (s * .90, .19, -.92), .30, s * .15)
    return floor(b), A(0, 1.249, 1.20), (-.045, 0, 0)
def leap():
    b = Part(.05); up = rot(-.42)
    b.add(ell((0, 1.66, .22), (1.00, .82, .92), up), 'root').add(ell((0, 1.26, -.66), (1.12, .92, 1.04), up), 'root', .3).add(ell((0, .92, -1.36), (1.04, .84, .74), up), 'root', .25)
    b.pair(lambda s: rc(P((.69, 1.55, .54), s), P((1.26, 1.68, 2.03), s), .349, .301), 'root', .12)
    b.pair(lambda s: ell(P((.78, .78, -1.44), s), (.44, .56, .60), rot(.5)), 'root', .10).pair(lambda s: rc(P((.84, .66, -1.62), s), P((1.02, .24, -2.34), s), .30, .23), 'root', .08)
    b.pair(lambda s: ell(P((1.31, 1.72, 2.25), s), (.403, .424, .298), rot(-.35, .25 * s, -.4 * s)), 'root', .06).pair(lambda s: ell(P((1.04, .20, -2.48), s), (.31, .294, .355), rot(.7)), 'root', .05)
    return b, A(0, 2.61, 1.04), (-.10, 0, 0)
def walk():
    # The four feet stay separate up to the shoulder so the game can plant each paw.
    b = Part(.05)
    b.add(ell((0, 1.19, -.25), (1.015, .764, 1.59)), 'root')
    b.add(ell((0, 1.44, .68), (.89, .75, .84)), 'root', .26)
    for s in (1, -1):
        for x, z in ((.584, .85), (.654, -1.14)):
            b.add(ell((s*x, 1.085, z), (.43, .69, .49)), 'root', .20)
            b.add(rc((s*x, 1.03, z), (s*x, .235, z), .345, .249), 'root', .14)
            paw(b, (s*x, .191, z + .079), .322)
    return floor(b), A(0, 2.025, 1.264), (0, 0, 0)
POSES = dict(sit=sit, loaf=loaf, curl=curl, crouch=crouch, leap=leap, walk=walk)

def lines(name, b):
    """Toes, the fold of the thigh, a few licks of fur."""
    g = 'ink_' + name; q = lambda *pts: ink(g, b, pts, .022, 14, False)
    for c, r, R in PAWS:
        for e in (-.36, .36): ink(g, b, [c + R @ A(e * r, r * .34, r * 1.02), c + R @ A(e * r * 1.08, r * .02, r * 1.20), c + R @ A(e * r * 1.05, -r * .30, r * 1.16)], .021, 9)
    for s in (1, -1):
        w = lambda *p: P(p, s); t = lambda a, c: tick(g, b, P(a, s), P(c, s), .020, .03 * s)
        if name == 'sit':
            q(w(1.02, 1.08, .62), w(.82, .92, .92), w(.76, .62, 1.02), w(.86, .34, 1.02))
            for a, c in (((1.40, 1.00, .10), (1.50, .82, .16)), ((1.46, .80, .30), (1.52, .62, .36)), ((1.02, 1.62, .30), (1.12, 1.46, .32)), ((1.12, 1.40, .42), (1.20, 1.24, .44)), ((.42, 1.25, 1.0), (.35, 1.12, 1.08))): t(a, c)
        elif name == 'loaf':
            q(w(1.16, 1.04, -.44), w(1.36, .82, -.20), w(1.44, .50, -.18), w(1.38, .26, -.30))
            for a, c in (((1.44, .78, -.70), (1.50, .60, -.62)), ((1.46, .84, -1.0), (1.52, .66, -.92)), ((1.00, .98, .52), (1.10, .82, .56)), ((1.10, .76, .66), (1.14, .60, .68))): t(a, c)
        elif name == 'crouch':
            q(w(.96, 1.52, -.66), w(1.18, 1.18, -.52), w(1.20, .78, -.66), w(1.08, .50, -.84))
            for a, c in (((1.24, 1.60, -1.20), (1.32, 1.40, -1.12)), ((1.30, 1.34, -1.40), (1.36, 1.14, -1.32)), ((.98, .84, .30), (1.04, .68, .36))): t(a, c)
        elif name == 'leap':
            q(w(.96, 1.10, -1.06), w(1.14, .86, -1.14), w(1.16, .58, -1.36))
            for a, c in (((1.00, 1.50, -.30), (1.10, 1.32, -.36)), ((1.08, 1.30, -.62), (1.14, 1.12, -.68))): t(a, c)
    if name == 'curl':
        q((1.00, 1.28, .66), (1.40, 1.04, .82), (1.72, .74, .74), (1.82, .44, .56)); t = lambda a, c: tick(g, b, a, c, .020, .03)
        for a, c in (((.50, 1.36, .22), (.66, 1.26, .36)), ((.24, 1.36, .30), (.38, 1.26, .44)), ((1.70, 1.02, .10), (1.84, .84, .14)), ((1.36, 1.36, -.10), (1.52, 1.26, -.04)), ((-.30, 1.34, -.50), (-.46, 1.26, -.42))): t(a, c)

def body_fields(name, v, n):
    x, y, z = v[:, 0], v[:, 1], v[:, 2]; ax = np.abs(x); none = np.full(len(v), -1.)
    # wedges over the back that run down the sides and end in points
    rump = 9. if name in ('sit', 'curl') else (n[:, 2] + .62) / .45       # bands stop short of the rump, or they close into a ring there
    def bands(u, width, depth, on): depth = np.minimum(depth, rump); d = np.abs((u / width + .5) % 1 - .5) * width; return np.where(on, .115 * np.clip(depth, 0, 1) ** .7 - d - .04 * (depth <= .02), -1)
    ell2 = lambda cx, cy, rx, ry, a, b: min(rx, ry) * (1 - np.sqrt(((a - cx) / rx) ** 2 + ((b - cy) / ry) ** 2))
    if name == 'sit':
        dark = bands(y + .22 * ax - .06, .50, (.62 - z - .25 * (y > 1.5)) / .75, (z < .8) & (y > .42) & ~((ax > .9) & (z > .45) & (y < 1.1)))
        cream = np.maximum(np.where(z > .35, ell2(0, .98, .736, 1.17, x, y), -1), np.where(z > .62, .40 - y, -1))
    elif name == 'loaf':
        dark = bands(z + .16 * ax - .10, .52, (y - .42 + .12 * np.sin(z * 9)) / .55, (y > .40) & (z < .75)); cream = np.maximum(np.where(z > .72, ell2(0, .60, .78, .74, x, y), -1), np.where(z > 1.02, .42 - y, -1))
    elif name == 'curl':
        a = np.arctan2(z + .3, x - .1); dark = bands(a * 1.45, .62, (y - .42) / .55, (y > .40) & (np.hypot(x - .1, z + .3) > .35)); cream = np.where((z > 1.0) & (x > .1), .52 - y + (z > 1.18) * .2, -1)
    elif name == 'walk':
        dark = bands(z + .14 * ax, .54, (y - .90) / .78, z < .68)
        cream = np.maximum(.43 - y, np.where(z > .69, ell2(0, 1.24, .57, .78, x, y), -1))
    elif name == 'crouch':
        dark = bands(z + .14 * ax, .54, (y - .55) / .70, (y > .5) & (z < .9)); cream = np.maximum(np.where(z > .9, ell2(0, .5, .66, .60, x, y), -1), np.where((z > 1.34) | (z < -.4) & (ax > .4), .40 - y, -1))
    else:
        dark = bands(z * .90 + y * .40, .52, (n[:, 1] + .35) / .8, (n[:, 1] > -.35) & (z < .6) & (ax < 1.25)); cream = np.maximum(np.where(z < 1.3, np.maximum((-n[:, 1] - .22 - ax * .38) * .35, np.where(z > .45, .50 - ax, -1)), -1), np.maximum(np.where(ax > .9, z - 1.86, -1), -2.18 - z))
        dark = np.where(cream > -.03, np.minimum(dark, -.03 - cream), dark); c = rot(-.35, .25, -.4)
        for s in (1, -1):       # beans
            q = (P(v, s) - A(1.31, 1.72, 2.25)) @ c
            for dx, dy, r in ((0, -.094, .17), (-.223, .081, .082), (-.082, .204, .086), (.082, .204, .086), (.223, .081, .082)):
                d = np.where(q[:, 2] > .02, r - np.hypot(q[:, 0] - dx, q[:, 1] - dy), -1); dark, cream = np.maximum(dark, d), np.maximum(cream, d + .02)
        return dark, cream
    return np.where(cream > -.03, np.minimum(dark, -.03 - cream), dark), cream

def shade(p, nn, solids):
    occ = np.zeros(len(p))
    for d, w in ((.05, .30), (.13, .40), (.30, .30)):
        q = (p + nn * d).astype(F); occ += w * np.clip((d - np.min([s(q) for s in solids], axis=0)) / d, 0, 1.2)
    return np.clip(1 - occ, 0, 1)
def seat(at, tilt):
    R = rot(*tilt)
    return lambda p: HEAD_SCALE * head(((p - at) @ R / HEAD_SCALE).astype(F))

if __name__ == '__main__':
    fine = '--fast' not in sys.argv; h = .024 if fine else .04; only = [a[2:] for a in sys.argv if a.startswith('--') and a[2:] in POSES] or list(POSES)
    one = lambda k: dict(bones=['root'], w=np.ones((k, 1)))
    face(); pack = lambda dark, cream, ao: np.c_[field(dark), field(cream), ao]
    v, n, f = surface(head, (-1.85, -1.1, -1.15), (1.85, 1.5, 1.25), h * .9); ao = shade(v, n, [head])
    meshes = [dict(name='head', v=v, n=n, f=f, col=pack(*head_fields(v, n), ao), **one(len(v)))]
    for k in only:
        PAWS.clear(); b, at, tilt = POSES[k](); lines(k, b); v, n, f = surface(b, (-2.2, -.1, -3.0), (2.2, 3.1, 2.8), h)
        ao = shade(v, n, [b, seat(at, tilt), lambda p: p[:, 1]] if k != 'leap' else [b, seat(at, tilt)]); meshes.append(dict(name=k, v=v, n=n, f=f, col=pack(*body_fields(k, v, n), ao), **one(len(v))))
        print(k, 'head', at.tolist(), tilt, f'{time.time() - T0:.1f}s')
    for k, g in OUT.items(): meshes.append(dict(name=k, **{a: np.vstack(g[a]) for a in ('v', 'n', 'f', 'col')}, **one(g['k'])))
    write_glb(sys.argv[1], meshes, {'root': (None, A(0, 0, 0))}); print(f'{time.time() - T0:.1f}s')
