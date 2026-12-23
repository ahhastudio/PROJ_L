"""The Giant's cat: a round ginger cat. One head, and one body for every pose; the tail is a tube the game bends itself (src/render/cat-model.ts).
+Y up, +Z is the way it faces, the ground is y = 0, the head is about 2 wide. The head is sculpted around its own centre.
  python3 tools/sculpt-cat.py /tmp/cat.glb              (numpy, scipy, scikit-image; under a minute)
  node tools/pack-dragon.mjs /tmp/cat.glb public/assets/cat.glb"""
import sys, time
import numpy as np
from sdfkit import F, Part, box, ell, rc, rot, surface, write_glb

T0 = time.time()
A = lambda *a: np.array(a, float)
def lin(h):
    c = np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])
    return np.where(c < .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
def mix(a, b, t): t = np.clip(np.asarray(t, float), 0, 1); t = t[..., None] if t.ndim else t; return a + (b - a) * t
def ease(t): t = np.clip(t, 0, 1); return t * t * (3 - 2 * t)
def step(t, e=.03): return ease(t / e * .5 + .5)
GINGER, STRIPE, CREAM, PINK, BLUSH, INK, AMBER, HONEY, WHITE, TEAL, GOLD = map(lin, (
    'f8a63f', 'd9702a', 'fff3dc', 'f58a8c', 'ff9d7a', '1d1420', 'ffd64a', 'f2962a', 'ffffff', '2f8f88', 'ffc93c'))
def P(v, s): return np.asarray(v, float) * A(s, 1, 1)

# ---------------------------------------------------------------- head, around its own centre
EAR = A(.60, .60, -.08)
def ear_frame(p, s): return (p - P(EAR, s).astype(F)) @ rot(-.12, .22 * s, -.38 * s)
def ear(s, inner=False):
    """A soft triangle, thin from front to back, leaning out."""
    def f(p):
        q = ear_frame(p, s); h = np.clip(q[:, 1] / .54, 0, 1); half = (.285 if not inner else .17) * (1 - h) + .01
        x = np.maximum(np.abs(q[:, 0]) - half, 0); y = np.maximum(np.maximum(q[:, 1] - (.48 if not inner else .36), -.34 - q[:, 1]), 0); z = q[:, 2] - (.17 if inner else 0)
        return (np.sqrt(x * x + y * y + z * z) - (.135 if not inner else .10)) * .82
    return f
head = Part(.05)
head.add(ell((0, .03, 0), (1.13, .87, .88)), 'root').pair(lambda s: ell(P((.62, -.25, .16), s), (.56, .47, .56)), 'root', .32)
head.pair(ear, 'root', .06).cuts(lambda s: ear(s, True), .05)
head.pair(lambda s: ell(P((.155, -.285, .78), s), (.205, .155, .155)), 'root', .07).add(ell((0, -.42, .66), (.24, .13, .16)), 'root', .16)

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

def face():
    EX, EY = .47, -.045
    decal('face', [(-.082, -.150), (-.045, -.128), (0, -.134), (.045, -.128), (.082, -.150), (.045, -.198), (0, -.222), (-.045, -.198)], PINK, .030)
    decal('face', oval(-.028, -.150, .020, .010, 12), WHITE, .040, 2)
    for s in (1, -1):
        stroke('face', [(0, -.225), (s * .004, -.285), (s * .070, -.345), (s * .150, -.335), (s * .195, -.285)], .0165)
        decal('face', oval(s * .755, -.285, .135, .075, 28), BLUSH, .010)
        for y, dy in ((-.23, .05), (-.30, -.03), (-.37, -.12)):
            b = cast([(s * .30, y)])[0]; e = b + A(s * .80, dy, -.16); m = (b + e) / 2 + A(0, .055, .06)
            C = spline([b - A(0, 0, .02), m, e], 12); tube('face', C, .0125 * (1 - np.linspace(0, .75, 12)), INK, 6)
        # wide awake: pupils blown open
        decal('eye_play', oval(s * EX, EY, .238, .266), INK, .010); decal('eye_play', oval(s * EX, EY - .006, .208, .234), lambda v: mix(HONEY, AMBER, ease((EY + .16 - v[:, 1]) / .34)), .016)
        decal('eye_play', oval(s * (EX - .012), EY + .006, .160, .196), INK, .022)
        decal('eye_play', oval(s * EX - .062, EY + .098, .064, .072, 20), WHITE, .030, 3); decal('eye_play', oval(s * EX + .066, EY - .095, .032, .036, 14), WHITE, .030, 2)
        # not impressed: half shut
        a = np.linspace(np.pi, 2 * np.pi, 20); half = lambda rx, ry, top: np.vstack([np.c_[s * EX + rx * np.cos(a), EY + top + ry * np.sin(a)]])
        decal('eye_lazy', half(.212, .205, .030), INK, .010); decal('eye_lazy', half(.182, .172, .020), lambda v: mix(HONEY, AMBER, ease((EY - v[:, 1]) / .15)), .016)
        decal('eye_lazy', half(.080, .150, .020), INK, .022); decal('eye_lazy', oval(s * EX - .035, EY - .035, .024, .022, 14), WHITE, .030, 2)
        stroke('eye_lazy', [(s * (EX - .235), EY + .020), (s * EX, EY + .046), (s * (EX + .245), EY + .036)], .028)
        # asleep
        stroke('eye_shut', [(s * (EX - .200), EY + .030), (s * (EX - .11), EY - .050), (s * EX, EY - .078), (s * (EX + .11), EY - .050), (s * (EX + .205), EY + .034)], .026)
        # delighted
        stroke('eye_glad', [(s * (EX - .195), EY - .060), (s * (EX - .10), EY + .055), (s * EX, EY + .092), (s * (EX + .10), EY + .055), (s * (EX + .195), EY - .060)], .028)

def head_color(v, n):
    x, y, z = np.abs(v[:, 0]), v[:, 1], v[:, 2]; col = np.broadcast_to(GINGER, v.shape).copy()
    # three marks on the brow, two on each cheek
    top = z > -.75
    for cx, w, lo in ((0, .070, .36), (.235, .062, .42)):
        t = np.clip((y - lo) / .42, 0, 1); d = w * np.sqrt(t) * (1.15 - .35 * t) - np.abs(x - cx - .10 * (y - .4) * (cx > 0)); col = mix(col, STRIPE, step(d) * top * (y > lo) * (y < .95) * step(z + .55, .1))
    for y0, w in ((-.02, .050), (-.24, .046)):
        t = np.clip((x - .80) / .3, 0, 1); d = w * np.sqrt(t) - np.abs(y - y0 + .22 * (x - .8)); col = mix(col, STRIPE, step(d) * (z > -.62) * (z < .5))
    for z0 in (-.38, -.62): d = .060 * np.sqrt(np.clip((.62 - x) / .3, 0, 1)) - np.abs(z - z0); col = mix(col, STRIPE, step(d) * (y > .2))
    m = 1 - np.sqrt((x / .47) ** 2 + ((y + .40) / .285) ** 2); blaze = .16 * np.clip((.17 - y) / .45, 0, 1) ** .8 - x
    col = mix(col, CREAM, step(np.maximum(m * .3, np.where((y < .17) & (y > -.4), blaze, -1)), .02) * (z > .1))
    for s in (1, -1):
        q = ear_frame(v.astype(F), s); d = .215 * (1 - np.clip(q[:, 1] / .42, -.35, 1)) + .015 - np.abs(q[:, 0]); col = mix(col, PINK, step(np.minimum(np.minimum(d, .42 - q[:, 1]), .070 - ear(s, True)(v.astype(F))), .025) * (q[:, 2] > -.05) * (n[:, 2] > .0))
    return col

# ---------------------------------------------------------------- bodies
def paw(part, c, r=.235, yaw=0., k=.05, toes=True):
    c = A(*c); R = rot(0, yaw); d = R @ A(0, 0, 1); x = R @ A(1, 0, 0)
    part.add(ell(c, (r, r * .72, r * 1.18), R), 'root', k); base = c + d * r * 1.10
    if toes:
        for e in (-.34, .34): part.cut(rc(base + x * e * r + A(0, r * .30, -.02) , base + x * e * r * 1.05 + A(0, -r * .45, .03) , .026, .028), .025)
def floor(part): return part.cut(box((0, -1.5, 0), (6, 1.5, 6), .01), .10)
def sit():
    b = Part(.05); b.add(ell((0, .82, -.18), (1.24, .94, 1.12)), 'root').add(ell((0, 1.42, .06), (.84, .86, .76)), 'root', .35).add(ell((0, 1.08, .50), (.66, .62, .50)), 'root', .22)
    b.pair(lambda s: ell(P((.96, .56, .16), s), (.44, .56, .68), rot(0, .15 * s)), 'root', .14)
    b.pair(lambda s: rc(P((.34, 1.00, .72), s), P((.29, .24, .98), s), .26, .215), 'root', .10)
    for s in (1, -1): paw(b, (s * .29, .16, 1.08), .245); paw(b, (s * .98, .16, .84), .24, s * .28)
    return floor(b), A(0, 2.52, .30), (0, 0, 0)
def loaf():
    b = Part(.05); b.add(ell((0, .78, -.42), (1.28, .86, 1.50)), 'root').add(ell((0, .70, .44), (.98, .70, .72)), 'root', .3)
    b.pair(lambda s: ell(P((.90, .54, -.86), s), (.48, .58, .70)), 'root', .16)
    for s in (1, -1): paw(b, (s * .29, .17, 1.12), .25, -s * .2)
    return floor(b), A(0, 1.50, .72), (0, 0, 0)
def curl():
    b = Part(.05); b.add(ell((.10, .62, -.18), (1.42, .70, 1.14)), 'root').add(ell((.82, .66, -.02), (.80, .70, .92)), 'root', .22).add(ell((-.55, .62, .02), (.74, .60, .80)), 'root', .25)
    paw(b, (.28, .24, 1.16), .235, -.75); paw(b, (.72, .19, 1.02), .24, -1.0)
    return floor(b), A(-.52, .74, .82), (.10, -.10, .16)
def crouch():
    b = Part(.05); b.add(ell((0, .62, .42), (.70, .52, .72)), 'root').add(ell((0, .92, -.38), (.78, .66, .82)), 'root', .3).add(ell((0, 1.18, -1.05), (.92, .90, .88)), 'root', .32)
    b.pair(lambda s: ell(P((.62, .82, -1.05), s), (.40, .66, .62)), 'root', .14).pair(lambda s: rc(P((.64, .50, -1.10), s), P((.66, .22, -1.02), s), .27, .20), 'root', .08)
    b.pair(lambda s: rc(P((.46, .56, .62), s), P((.56, .20, 1.22), s), .25, .20), 'root', .10)
    for s in (1, -1): paw(b, (s * .57, .16, 1.40)); paw(b, (s * .68, .15, -.86), .235, s * .12)
    return floor(b), A(0, 1.12, 1.02), (.06, 0, 0)
def leap():
    b = Part(.05); up = rot(-.42)
    b.add(ell((0, 1.62, .28), (.74, .66, .80), up), 'root').add(ell((0, 1.28, -.55), (.80, .72, .92), up), 'root', .3).add(ell((0, .98, -1.15), (.80, .72, .66), up), 'root', .25)
    b.pair(lambda s: rc(P((.52, 1.72, .60), s), P((.96, 2.02, 1.42), s), .27, .215), 'root', .10)
    b.pair(lambda s: ell(P((.60, .82, -1.25), s), (.36, .50, .54), rot(.5)), 'root', .12).pair(lambda s: rc(P((.62, .72, -1.42), s), P((.70, .34, -2.10), s), .25, .19), 'root', .08)
    b.pair(lambda s: ell(P((1.00, 2.08, 1.56), s), (.27, .29, .20), rot(-.35, .25 * s)), 'root', .06).pair(lambda s: ell(P((.71, .30, -2.24), s), (.21, .20, .27), rot(.7)), 'root', .05)
    return b, A(0, 2.30, .98), (-.06, 0, 0)
POSES = dict(sit=sit, loaf=loaf, curl=curl, crouch=crouch, leap=leap)

def body_color(name, v, n, H):
    x, y, z = v[:, 0], v[:, 1], v[:, 2]; ax = np.abs(x); col = np.broadcast_to(GINGER, v.shape).copy(); wob = .05 * np.sin(ax * 5) - .16 * ax
    # bands over the back, running down the sides and fading before the belly
    if name == 'sit': u, side, dark = y * 1.0 + .10 * ax, n[:, 2] < .25, 2.55
    elif name == 'leap': u, side, dark = z * .92 + y * .35, n[:, 1] > -.25, 0
    elif name == 'curl':
        a = np.arctan2(z + .15, x - .1); u, side, dark = a * 1.15, (n[:, 1] > -.1) & (y > .38), 0
    else: u, side, dark = z + wob, n[:, 1] > -.35, 0
    band = .5 + .5 * np.cos(u * 2 * np.pi / .56); low = ease((y - (.45 if name != 'leap' else -9)) / .5) if name != 'curl' else ease((y - .40) / .25)
    col = mix(col, STRIPE, step(band - (.80 + .20 * (1 - low)), .10) * side)
    # cream socks, bib and tummy
    if name == 'sit': bib = 1 - np.sqrt((x / .60) ** 2 + ((y - 1.22) / .98) ** 2); col = mix(col, CREAM, step(bib * .4, .03) * (z > .2)); sock = .34 - y
    elif name == 'loaf': bib = 1 - np.sqrt((x / .60) ** 2 + ((y - .62) / .62) ** 2); col = mix(col, CREAM, step(bib * .4, .03) * (z > .55)); sock = np.where(z > .72, .34 - y, -1)
    elif name == 'curl': sock = np.where((z > .92) & (x > -.1), .46 - y, -1)
    elif name == 'crouch': bib = 1 - np.sqrt((x / .46) ** 2 + ((y - .5) / .50) ** 2); col = mix(col, CREAM, step(bib * .4, .03) * (z > .75)); sock = .33 - y
    else:
        col = mix(col, CREAM, step(-n[:, 1] - .30 - ax * .5, .08) * (z < .95)); sock = np.maximum(np.where(ax > .5, z - 1.28, -1), np.where(z < -1.6, -1.98 - z, -1))
    col = mix(col, CREAM, step(sock, .03))
    if name == 'leap':       # beans
        for s in (1, -1):
            c = A(s * 1.03, 2.05, 1.74)
            for dx, dy, r in ((0, -.055, .115), (-.145, .075, .058), (-.05, .150, .060), (.05, .150, .060), (.145, .075, .058)):
                d = np.hypot(x - c[0] - dx, y - c[1] - dy); col = mix(col, PINK, step(r - d, .015) * (z > 1.55) * (n[:, 2] > .2))
    return col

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
    face()
    v, n, f = surface(head, (-1.6, -1.0, -1.15), (1.6, 1.5, 1.2), h * .9); ao = shade(v, n, [head])
    meshes = [dict(name='head', v=v, n=n, f=f, col=head_color(v, n) * (.52 + .48 * ao)[:, None] ** A(.5, 1, 1), **one(len(v)))]
    for k in only:
        b, at, tilt = POSES[k](); v, n, f = surface(b, (-2.0, -.1, -2.75), (2.0, 2.8, 2.1), h)
        ao = shade(v, n, [b, seat(at, tilt), lambda p: p[:, 1]] if k != 'leap' else [b, seat(at, tilt)]); meshes.append(dict(name=k, v=v, n=n, f=f, col=body_color(k, v, n, at) * (.46 + .54 * ao)[:, None] ** A(.5, 1, 1), **one(len(v))))
        print(k, 'head', at.tolist(), tilt, f'{time.time() - T0:.1f}s')
    for k, g in OUT.items(): meshes.append(dict(name=k, **{a: np.vstack(g[a]) for a in ('v', 'n', 'f', 'col')}, **one(g['k'])))
    write_glb(sys.argv[1], meshes, {'root': (None, A(0, 0, 0))}); print(f'{time.time() - T0:.1f}s')
