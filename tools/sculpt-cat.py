"""The Giant's cat: a fat, heavy-lidded ginger cat. One head, and one body for every pose; the tail is a tube the game bends itself (src/render/cat-model.ts).
The fur meshes carry no colours: red is the stripe field, green the cream field (both together: pink), blue the hollow shade. The edge is at one half,
so the game draws it sharp at any distance.
+Y up, +Z is the way it faces, the ground is y = 0, the head is about 2 wide. The head is sculpted around its own centre.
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
PINK, BLUSH, INK, AMBER, HONEY, WHITE, LID, DROOL = map(lin, ('f0797f', 'ff8f66', '1d1420', 'ffe05a', 'f0a02c', 'ffffff', 'e98a30', 'bfeaff'))
def field(d, e=.16): return np.clip(.5 + np.asarray(d, float) / e, 0, 1)
def P(v, s): return np.asarray(v, float) * A(s, 1, 1)

# ---------------------------------------------------------------- head, around its own centre
EAR = A(.74, .50, -.08)
def ear_frame(p, s): return (p - P(EAR, s).astype(F)) @ rot(-.12, .24 * s, -.52 * s)
def ear(s, inner=False):
    """A soft triangle, thin from front to back, leaning out."""
    def f(p):
        q = ear_frame(p, s); h = np.clip(q[:, 1] / .50, 0, 1); half = (.275 if not inner else .165) * (1 - h) + .01
        x = np.maximum(np.abs(q[:, 0]) - half, 0); y = np.maximum(np.maximum(q[:, 1] - (.45 if not inner else .33), -.34 - q[:, 1]), 0); z = q[:, 2] - (.17 if inner else 0)
        return (np.sqrt(x * x + y * y + z * z) - (.125 if not inner else .10)) * .82
    return f
def tuft(a, b, r, bend=(0, 0, 0), end=.012):
    """A lock of fur: fat at the root, ending in a point."""
    a, b = A(*a), A(*b); m = (a + b) / 2 + A(*bend); f, g = rc(a, m, r, r * .66), rc(m, b, r * .66, end)
    return lambda p: smin(f(p), g(p), r * .25)
EX, EY = .47, .02
head = Part(.05)
# wide and low, with jowls that hang past the chin
head.add(ell((0, .04, -.02), (1.24, .80, .88)), 'root').pair(lambda s: ell(P((.72, -.27, .18), s), (.70, .52, .62)), 'root', .30)
head.pair(ear, 'root', .06).cuts(lambda s: ear(s, True), .05)
head.add(tuft((-.04, .76, .14), (.13, .98, .13), .125, (-.07, .05, 0), .045), 'root', .12)
head.pair(lambda s: ell(P((EX, EY + .02, .70), s), (.29, .27, .20)), 'root', .07)                                    # the lids bulge
head.pair(lambda s: ell(P((.175, -.33, .80), s), (.235, .175, .175)), 'root', .06).add(ell((0, -.50, .70), (.20, .12, .16)), 'root', .10)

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
def flat_top(o, y): o = o.copy(); o[:, 1] = np.minimum(o[:, 1], y(o[:, 0]) if callable(y) else y); return o
def flat_low(o, y): o = o.copy(); o[:, 1] = np.maximum(o[:, 1], y(o[:, 0]) if callable(y) else y); return o

def face():
    decal('face', [(-.105, -.165), (-.055, -.135), (0, -.143), (.055, -.135), (.105, -.165), (.058, -.228), (0, -.258), (-.058, -.228)], INK, .022)
    decal('face', [(-.082, -.169), (-.045, -.150), (0, -.156), (.045, -.150), (.082, -.169), (.045, -.216), (0, -.238), (-.045, -.216)], PINK, .034)
    decal('face', oval(-.032, -.170, .022, .010, 12), WHITE, .044, 2)
    for s in (1, -1):
        stroke('face', [(0, -.255), (s * .004, -.325), (s * .075, -.395), (s * .165, -.390), (s * .225, -.335)], .0215)
        decal('face', oval(s * .86, -.27, .135, .080, 28), BLUSH, .008)
        for k in range(3): stroke('face', [(s * (.80 + .055 * k), -.235), (s * (.775 + .055 * k), -.305)], .009, 6, .012, lin('d9603f'))
        for x, y in ((.20, -.285), (.275, -.325), (.21, -.355)): decal('face', oval(s * x, y, .0135, .0135, 10), INK, .010, 2)
        for y, dy in ((-.27, .10), (-.345, -.01), (-.42, -.13)):
            b = cast([(s * .36, y)])[0]; e = b + A(s * .98, dy, -.20); m = (b + e) / 2 + A(0, .075, .08)
            C = spline([b - A(0, 0, .02), m, e], 14); tube('face', C, .019 * (1 - np.linspace(0, .80, 14)), INK, 6)
        rim, eye = oval(s * EX, EY, .272, .262, 44), oval(s * EX, EY, .238, .228, 44)
        def ball(g, top, px, py, rx, ry, glint):
            """One eye, open up to a line; the lid above it is fur coloured."""
            y = lambda x: top + .035 * (1 - ((x - s * EX) / .24) ** 2) - .05 * (s * x - EX)
            decal(g, rim, INK, .008); decal(g, flat_top(eye, y), lambda v: mix(HONEY, AMBER, ease((EY + .14 - v[:, 1]) / .30)), .016)
            decal(g, flat_top(oval(s * EX + px, EY + py, rx, ry), y), INK, .024)
            for x, yy, a, b in glint: decal(g, oval(s * EX + px + x, EY + py + yy, a, b, 16), WHITE, .034, 2)
            if top < .2:
                decal(g, flat_low(eye, y), lambda v: mix(LID, lin('f8a63f'), ease((v[:, 1] - EY) / .24)), .030)
                xs = np.linspace(s * EX - .262, s * EX + .262, 7); stroke(g, np.c_[xs, y(xs)], .036, 16, .036)
        ball('eye_play', .5, -s * .010, .004, .186, .194, ((-.068, .084, .062, .068), (.074, -.088, .032, .034)))
        ball('eye_lazy', EY + .010, -s * .020, -.055, .092, .135, ((-.030, -.012, .022, .020),))
        for k, (a, b) in enumerate(((.18, .17), (.11, .11))): stroke('eye_lazy', [(s * (EX - a), EY - .285 - .03 * k), (s * EX, EY - .318 - .03 * k), (s * (EX + a), EY - .280 - .03 * k)], .013 - .003 * k, 10)
        # asleep: the lid is all the way down, like the heroes'
        decal('eye_shut', oval(s * EX, EY, .252, .242, 44), INK, .004); decal('eye_shut', eye, lambda v: mix(LID, lin('f8a63f'), ease((v[:, 1] - EY + .10) / .30)), .014)
        stroke('eye_shut', [(s * (EX - .245), EY - .035), (s * (EX - .13), EY - .112), (s * EX, EY - .135), (s * (EX + .13), EY - .105), (s * (EX + .25), EY - .020)], .034, 16, .020)
        stroke('eye_glad', [(s * (EX - .23), EY - .095), (s * (EX - .12), EY + .050), (s * EX, EY + .092), (s * (EX + .12), EY + .050), (s * (EX + .23), EY - .095)], .036)
        # fur on the cheeks, the brow and the lobes of the ears
        for a, b in (((.98, .30, .36), (1.10, .16, .30)), ((1.08, .20, .28), (1.18, .05, .22)), ((.90, -.52, .52), (1.05, -.60, .42)), ((.76, -.60, .56), (.90, -.70, .46))): tick('face', head, P(a, s), P(b, s), .018, .02 * s)
    # a string of drool
    o = np.array([(-.005, .10), (.028, .02), (.042, -.05), (.026, -.105), (-.008, -.120), (-.040, -.100), (-.052, -.045), (-.034, .02)]) * A(-1, 1) + A(-.205, -.445)
    o = spline(np.vstack([o, o[:1]]), 25)[:-1]; decal('eye_shut', o.mean(0) + (o - o.mean(0)) * 1.28, INK, .022); decal('eye_shut', o, DROOL, .032); decal('eye_shut', oval(-.225, -.485, .011, .022, 10), WHITE, .040, 2)

def head_fields(v, n):
    x, y, z = np.abs(v[:, 0]), v[:, 1], v[:, 2]; dark = np.full(len(v), -1.)
    def add(d, on=True): nonlocal dark; dark = np.maximum(dark, np.where(on, d, -1))
    # brow: three wedges, wide on top, pointed at the eyes
    for cx, w, lo, lean in ((0, .098, .30, 0), (.27, .082, .40, .22)):
        t = np.clip((y - lo) / .34, 0, 1); add(w * t ** .75 - np.abs(x - cx - lean * (y - .5)), (y > lo - .05) & (z > -.55))
    for y0, w, a in ((.06, .070, .92), (-.20, .072, .98)): t = np.clip((x - a) / .30, 0, 1); add(w * t ** .7 - np.abs(y - y0 + .25 * (x - .9)), (x > a - .05) & (z < .55) & (z > -.60))
    for z0, w in ((-.36, .080), (-.64, .080)): add(w * np.clip((.74 - x) / .45, 0, 1) ** .6 - np.abs(z - z0 + .25 * x * x), y > .05)
    m = .33 * (1 - np.sqrt((x / .54) ** 2 + ((y + .47) / .34) ** 2)); blaze = np.where((y < .24) & (y > -.45), .165 * np.clip((.22 - y) / .46, 0, 1) ** .9 - x, -1)
    cream = np.where(z > .12, np.maximum(m, blaze), -1)
    for s in (1, -1):
        q = ear_frame(v.astype(F), s); d = np.minimum(.205 * (1 - np.clip(q[:, 1] / .42, -.35, 1)) + .015 - np.abs(q[:, 0]), .075 - ear(s, True)(v.astype(F)))
        d = np.where((q[:, 2] > -.05) & (n[:, 2] > 0), d, -1); dark, cream = np.maximum(dark, d), np.maximum(cream, d)
    return dark, cream

# ---------------------------------------------------------------- bodies
PAWS = []
def paw(part, c, r=.255, yaw=0., k=.05):
    c = A(*c); R = rot(0, yaw); part.add(ell(c, (r * 1.04, r * .74, r * 1.18), R), 'root', k); PAWS.append((c, r, R))
def floor(part): return part.cut(box((0, -1.5, 0), (6, 1.5, 6), .01), .10)
def sit():
    b = Part(.05); b.add(ell((0, .72, -.16), (1.46, .84, 1.26)), 'root').add(ell((0, 1.34, .04), (1.12, .86, .92)), 'root', .40).add(ell((0, .62, .56), (.86, .60, .74)), 'root', .22)
    b.pair(lambda s: ell(P((1.12, .54, .22), s), (.50, .58, .76), rot(0, .15 * s)), 'root', .10)
    b.pair(lambda s: ell(P((.62, 1.26, .46), s), (.40, .54, .46)), 'root', .20).pair(lambda s: rc(P((.56, 1.00, .84), s), P((.44, .28, 1.22), s), .33, .26), 'root', .07)
    for s in (1, -1): paw(b, (s * .44, .18, 1.32), .29); paw(b, (s * 1.14, .17, 1.02), .27, s * .30)
    return floor(b), A(0, 2.36, .42), (.05, 0, 0)
def loaf():
    b = Part(.05); b.add(ell((0, .72, -.46), (1.50, .82, 1.62)), 'root').add(ell((0, .68, .48), (1.18, .70, .82)), 'root', .3)
    b.pair(lambda s: ell(P((1.08, .52, -.92), s), (.52, .58, .78)), 'root', .12)
    for s in (1, -1): paw(b, (s * .34, .18, 1.32), .29, -s * .25)
    return floor(b), A(0, 1.46, .86), (.06, 0, 0)
def curl():
    b = Part(.05); b.add(ell((.20, .66, -.28), (1.64, .78, 1.26)), 'root').add(ell((1.05, .70, -.06), (.92, .76, 1.04)), 'root', .14).add(ell((-.62, .64, -.02), (.90, .64, .90)), 'root', .25)
    paw(b, (.48, .23, 1.34), .28, -.95); paw(b, (1.02, .20, 1.10), .28, -1.1)
    return floor(b), A(-.52, .78, .88), (.10, -.10, .13)
def crouch():
    b = Part(.05); b.add(ell((0, .60, .46), (.96, .54, .86)), 'root').add(ell((0, 1.00, -.44), (1.04, .76, .96)), 'root', .3).add(ell((0, 1.34, -1.22), (1.22, 1.04, 1.04)), 'root', .32)
    b.pair(lambda s: ell(P((.86, .92, -1.18), s), (.48, .78, .74)), 'root', .10).pair(lambda s: rc(P((.86, .52, -1.24), s), P((.86, .26, -1.10), s), .32, .24), 'root', .08)
    b.pair(lambda s: rc(P((.72, .58, .70), s), P((.86, .24, 1.42), s), .31, .25), 'root', .10)
    for s in (1, -1): paw(b, (s * .88, .18, 1.62), .29, s * .12); paw(b, (s * .90, .17, -.92), .27, s * .15)
    return floor(b), A(0, 1.06, 1.20), (.04, 0, 0)
def leap():
    b = Part(.05); up = rot(-.42)
    b.add(ell((0, 1.66, .22), (1.00, .82, .92), up), 'root').add(ell((0, 1.26, -.66), (1.12, .92, 1.04), up), 'root', .3).add(ell((0, .92, -1.36), (1.04, .84, .74), up), 'root', .25)
    b.pair(lambda s: rc(P((.72, 1.84, .54), s), P((1.52, 2.50, 1.34), s), .34, .27), 'root', .12)
    b.pair(lambda s: ell(P((.78, .78, -1.44), s), (.44, .56, .60), rot(.5)), 'root', .10).pair(lambda s: rc(P((.84, .66, -1.62), s), P((1.02, .24, -2.34), s), .30, .23), 'root', .08)
    b.pair(lambda s: ell(P((1.60, 2.60, 1.46), s), (.34, .36, .24), rot(-.35, .25 * s, -.4 * s)), 'root', .06).pair(lambda s: ell(P((1.04, .20, -2.48), s), (.26, .25, .30), rot(.7)), 'root', .05)
    return b, A(0, 2.34, 1.04), (-.10, 0, 0)
POSES = dict(sit=sit, loaf=loaf, curl=curl, crouch=crouch, leap=leap)

def lines(name, b):
    """Toes, the fold of the thigh, a few licks of fur."""
    g = 'ink_' + name; q = lambda *pts: ink(g, b, pts, .022, 14, False)
    for c, r, R in PAWS:
        for e in (-.36, .36): ink(g, b, [c + R @ A(e * r, r * .34, r * 1.02), c + R @ A(e * r * 1.08, r * .02, r * 1.20), c + R @ A(e * r * 1.05, -r * .30, r * 1.16)], .021, 9)
    for s in (1, -1):
        w = lambda *p: P(p, s); t = lambda a, c: tick(g, b, P(a, s), P(c, s), .020, .03 * s)
        if name == 'sit':
            q(w(1.02, 1.08, .62), w(.82, .92, .92), w(.76, .62, 1.02), w(.86, .34, 1.02))
            for a, c in (((1.40, 1.00, .10), (1.50, .82, .16)), ((1.46, .80, .30), (1.52, .62, .36)), ((1.02, 1.62, .30), (1.12, 1.46, .32)), ((1.12, 1.40, .42), (1.20, 1.24, .44)), ((.34, 1.16, 1.0), (.27, 1.00, 1.08))): t(a, c)
        elif name == 'loaf':
            q(w(1.16, 1.04, -.44), w(1.36, .82, -.20), w(1.44, .50, -.18), w(1.38, .26, -.30))
            for a, c in (((1.44, .78, -.70), (1.50, .60, -.62)), ((1.46, .84, -1.0), (1.52, .66, -.92)), ((1.00, .98, .52), (1.10, .82, .56)), ((1.10, .76, .66), (1.14, .60, .68))): t(a, c)
        elif name == 'crouch':
            q(w(.96, 1.52, -.66), w(1.18, 1.18, -.52), w(1.20, .78, -.66), w(1.08, .50, -.84))
            for a, c in (((1.24, 1.60, -1.20), (1.32, 1.40, -1.12)), ((1.30, 1.34, -1.40), (1.36, 1.14, -1.32)), ((.98, .84, .30), (1.04, .68, .36))): t(a, c)
        elif name == 'leap':
            q(w(.96, 1.10, -1.06), w(1.14, .86, -1.14), w(1.16, .58, -1.36))
            for a, c in (((1.00, 1.50, -.30), (1.10, 1.32, -.36)), ((1.08, 1.30, -.62), (1.14, 1.12, -.68))): t(a, c)
    if name == 'sit': tick(g, b, (.02, .98, 1.15), (-.03, .82, 1.2), .020, .03)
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
        cream = np.maximum(np.where(z > .35, ell2(0, 1.02, .72, 1.02, x, y), -1), np.where(z > .62, .40 - y, -1))
    elif name == 'loaf':
        dark = bands(z + .16 * ax - .10, .52, (y - .42 + .12 * np.sin(z * 9)) / .55, (y > .40) & (z < .75)); cream = np.maximum(np.where(z > .72, ell2(0, .60, .78, .74, x, y), -1), np.where(z > 1.02, .42 - y, -1))
    elif name == 'curl':
        a = np.arctan2(z + .3, x - .1); dark = bands(a * 1.45, .62, (y - .42) / .55, (y > .40) & (np.hypot(x - .1, z + .3) > .35)); cream = np.where((z > 1.0) & (x > .1), .52 - y + (z > 1.18) * .2, -1)
    elif name == 'crouch':
        dark = bands(z + .14 * ax, .54, (y - .55) / .70, (y > .5) & (z < .9)); cream = np.maximum(np.where(z > .9, ell2(0, .5, .66, .60, x, y), -1), np.where((z > 1.34) | (z < -.4) & (ax > .4), .40 - y, -1))
    else:
        dark = bands(z * .90 + y * .40, .52, (n[:, 1] + .35) / .8, (n[:, 1] > -.35) & (z < .6) & (ax < 1.25)); cream = np.maximum(np.where(z < 1.3, np.maximum((-n[:, 1] - .22 - ax * .38) * .35, np.where(z > .45, .50 - ax, -1)), -1), np.maximum(np.where(ax > .9, z - 1.16, -1), -2.18 - z))
        dark = np.where(cream > -.03, np.minimum(dark, -.03 - cream), dark); c = rot(-.35, .25, -.4)
        for s in (1, -1):       # beans
            q = (P(v, s) - A(1.60, 2.60, 1.46)) @ c
            for dx, dy, r in ((0, -.075, .150), (-.185, .080, .070), (-.068, .175, .076), (.068, .175, .076), (.185, .080, .070)):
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
    return lambda p: head(((p - at) @ R).astype(F))

if __name__ == '__main__':
    fine = '--fast' not in sys.argv; h = .024 if fine else .04; only = [a[2:] for a in sys.argv if a.startswith('--') and a[2:] in POSES] or list(POSES)
    one = lambda k: dict(bones=['root'], w=np.ones((k, 1)))
    face(); pack = lambda dark, cream, ao: np.c_[field(dark), field(cream), ao]
    v, n, f = surface(head, (-1.85, -1.1, -1.15), (1.85, 1.5, 1.25), h * .9); ao = shade(v, n, [head])
    meshes = [dict(name='head', v=v, n=n, f=f, col=pack(*head_fields(v, n), ao), **one(len(v)))]
    for k in only:
        PAWS.clear(); b, at, tilt = POSES[k](); lines(k, b); v, n, f = surface(b, (-2.2, -.1, -3.0), (2.2, 3.1, 2.1), h)
        ao = shade(v, n, [b, seat(at, tilt), lambda p: p[:, 1]] if k != 'leap' else [b, seat(at, tilt)]); meshes.append(dict(name=k, v=v, n=n, f=f, col=pack(*body_fields(k, v, n), ao), **one(len(v))))
        print(k, 'head', at.tolist(), tilt, f'{time.time() - T0:.1f}s')
    for k, g in OUT.items(): meshes.append(dict(name=k, **{a: np.vstack(g[a]) for a in ('v', 'n', 'f', 'col')}, **one(g['k'])))
    write_glb(sys.argv[1], meshes, {'root': (None, A(0, 0, 0))}); print(f'{time.time() - T0:.1f}s')
