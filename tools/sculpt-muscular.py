"""Muscular swordsman (work in progress, not used by the game). Sculpts the body from signed distance shapes and writes hero.glb
into the current folder. +Y up, +Z is the way he faces, +X is his left. Every bone has an identity rest rotation.
  python3 tools/sculpt-muscular.py                                                     (numpy, scipy, scikit-image)
  node tools/pack-muscular.mjs hero.glb public/preview/muscular-sword.glb . .14        (small static copy for muscular.html)"""
import json, struct, sys, time
import numpy as np
from scipy import ndimage
from skimage.measure import marching_cubes

F = np.float32
V = lambda *a: np.array(a, F)

# ---------------------------------------------------------------- skeleton
B = {}          # name -> (parent, rest position)
def bone(n, parent, p): B[n] = (parent, np.array(p, float))
bone('hips', None, (0, .98, 0)); bone('spine', 'hips', (0, 1.08, 0)); bone('chest', 'spine', (0, 1.21, -.005))
bone('neck', 'chest', (0, 1.45, -.018)); bone('head', 'neck', (0, 1.535, -.004))
AD = np.array([.766, -.643, 0.])            # arm direction in the rest pose
AN = np.array([.643, .766, 0.])             # back of the hand
SH = np.array([.206, 1.402, -.014]); EL = SH + AD * .290 + [0, 0, -.006]; WR = EL + AD * .262 + [0, 0, .012]
HS = 1.22                                   # hand scale
FING = {'index': (.033, .076, .0100), 'middle': (.011, .085, .0104), 'ring': (-.011, .078, .0100), 'pinky': (-.032, .061, .0088)}
def finger_points(s):
    m = np.array([s, 1, 1.]); out = {}
    for f, (z, L, r) in FING.items():
        base = WR + AD * (.092 - abs(z - .008) * .16) * HS + np.array([0, 0, z * HS])
        d = AD + np.array([0, 0, z * .9]); d /= np.linalg.norm(d)
        ps = [base, base + d * L * .44 * HS, base + d * L * .75 * HS, base + d * L * HS]
        out[f] = ([p * m for p in ps], r * HS)
    base = WR + (AD * .022 + np.array([0, 0, .030]) - AN * .006) * HS
    d = AD * .62 + np.array([0, 0, .72]) - AN * .22; d /= np.linalg.norm(d)
    out['thumb'] = ([(base + d * t * HS) * m for t in (0, .040, .073, .098)], .0128 * HS)
    return out
HIP = np.array([.095, .925, 0]); KN = np.array([.112, .505, .016]); AK = np.array([.120, .085, -.022]); TO = np.array([.132, .030, .105])
for s, S in ((1, 'L'), (-1, 'R')):
    m = np.array([s, 1, 1.])
    bone('clav' + S, 'chest', (.03 * s, 1.42, -.01)); bone('arm' + S, 'clav' + S, SH * m); bone('fore' + S, 'arm' + S, EL * m); bone('hand' + S, 'fore' + S, WR * m)
    for f, (ps, r) in finger_points(s).items():
        for i in range(3): bone(f'{f}{i}{S}', 'hand' + S if i == 0 else f'{f}{i-1}{S}', ps[i])
    bone('thigh' + S, 'hips', HIP * m); bone('shin' + S, 'thigh' + S, KN * m); bone('foot' + S, 'shin' + S, AK * m); bone('toe' + S, 'foot' + S, TO * m)
NAMES = list(B); IDX = {n: i for i, n in enumerate(NAMES)}

# ---------------------------------------------------------------- distance shapes
def rc(a, b, r1, r2):
    a, b = np.asarray(a, F), np.asarray(b, F); ab = b - a; L2 = float(ab @ ab)
    def f(p):
        t = np.clip(((p - a) @ ab) / L2, 0, 1)
        return np.linalg.norm(p - a - t[:, None] * ab, axis=1) - (r1 + (r2 - r1) * t)
    return f
def rot(rx=0, ry=0, rz=0):
    c, s = np.cos, np.sin
    X = np.array([[1, 0, 0], [0, c(rx), -s(rx)], [0, s(rx), c(rx)]]); Y = np.array([[c(ry), 0, s(ry)], [0, 1, 0], [-s(ry), 0, c(ry)]]); Z = np.array([[c(rz), -s(rz), 0], [s(rz), c(rz), 0], [0, 0, 1]])
    return (Y @ X @ Z).astype(F)
def ell(c, r, R=None):
    c, r = np.asarray(c, F), np.asarray(r, F)
    def f(p):
        q = p - c
        if R is not None: q = q @ R
        k0 = np.linalg.norm(q / r, axis=1); k1 = np.linalg.norm(q / (r * r), axis=1)
        return np.where(k1 > 1e-6, k0 * (k0 - 1) / np.maximum(k1, 1e-6), -r.min())
    return f
def box(c, h, rad, R=None):
    c, h = np.asarray(c, F), np.asarray(h, F)
    def f(p):
        q = p - c
        if R is not None: q = q @ R
        q = np.abs(q) - (h - rad)
        return np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(1), 0) - rad
    return f
def plane(n, d):
    n = np.asarray(n, F); return lambda p: p @ n - d
def smin(a, b, k):
    if k <= 0: return np.minimum(a, b)
    h = np.maximum(k - np.abs(a - b), 0) / k; return np.minimum(a, b) - h * h * k * .25

class Part:
    """ops run in order. Each added shape belongs to one bone, which later gives the skin weights."""
    def __init__(s, name, step, soft=.014): s.name, s.step, s.soft, s.ops, s.warp = name, step, soft, [], None
    def add(s, f, bone, k=.02): s.ops.append(('+', f, bone, k)); return s
    def pair(s, make, bone, k=.02):
        for m, S in ((1, 'L'), (-1, 'R')): s.add(make(m), bone + S if bone in SIDED else bone, k)
        return s
    def cut(s, f, k=.0): s.ops.append(('-', f, None, k)); return s
    def keep(s, f, k=.0): s.ops.append(('&', f, None, k)); return s
    def grow(s, r): s.ops.append(('o', r, None, 0)); return s
    def __call__(s, p):
        p = p.astype(F); d = None
        for op, f, _, k in s.ops:
            if op == 'o': d = d - f; continue
            e = f(p)
            if op == '+': d = e if d is None else smin(d, e, k)
            elif op == '-': d = -smin(-d, e, k)
            else: d = -smin(-d, -e, k)
        return d if s.warp is None else d + s.warp(p)
SIDED = {'clav', 'arm', 'fore', 'hand', 'thigh', 'shin', 'foot', 'toe'}

def mesh(part, lo, hi):
    h = part.step; c = 4; lo, hi = np.array(lo, float), np.array(hi, float)
    n = np.ceil((hi - lo) / (h * c)).astype(int) + 1
    ax = [lo[i] + np.arange(n[i]) * h * c for i in range(3)]
    G = np.stack(np.meshgrid(*ax, indexing='ij'), -1).reshape(-1, 3)
    D = part(G).reshape(n)
    fine = (n - 1) * c + 1
    vol = ndimage.zoom(D, fine / n, order=1, grid_mode=False).astype(F)
    near = np.abs(D) < h * c * 2.2
    near = ndimage.binary_dilation(near, iterations=1)
    mask = np.zeros(fine, bool)
    for i, j, k in np.argwhere(near):
        a = np.array([i, j, k]) * c; l = np.maximum(a - 2, 0); u = a + 3
        mask[l[0]:u[0], l[1]:u[1], l[2]:u[2]] = True
    ids = np.argwhere(mask); P = lo + ids * h
    out = np.concatenate([part(P[i:i + 400000]) for i in range(0, len(P), 400000)])
    vol[mask] = out
    v, f, _, _ = marching_cubes(vol, 0, spacing=(h, h, h)); v = v + lo
    def grad(p, e):
        g = np.stack([part(p + np.eye(3)[i] * e) - part(p - np.eye(3)[i] * e) for i in range(3)], 1)
        return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)
    for _ in range(2): v = v - grad(v, h * .4) * np.clip(part(v), -h, h)[:, None]
    nrm = grad(v, h * .8)
    a, b, cc = v[f[:, 0]], v[f[:, 1]], v[f[:, 2]]
    if np.mean(np.einsum('ij,ij->i', np.cross(b - a, cc - a), nrm[f[:, 0]])) < 0: f = f[:, ::-1]
    # skin weights
    bones = sorted({o[2] for o in part.ops if o[0] == '+'}, key=lambda n: IDX[n])
    dist = np.full((len(v), len(bones)), 9., F)
    for op, fn, bn, _ in part.ops:
        if op == '+': j = bones.index(bn); dist[:, j] = np.minimum(dist[:, j], fn(v.astype(F)))
    dist -= dist.min(1, keepdims=True)
    w = np.exp(-dist / part.soft)
    return dict(name=part.name, v=v, n=nrm, f=f, bones=bones, w=w)

# ---------------------------------------------------------------- body
def torso(p, k=.03):
    p.add(ell((0, .97, .0), (.140, .115, .098)), 'hips', k)
    p.add(ell((0, 1.095, .004), (.130, .13, .092)), 'spine', .045)
    p.add(ell((0, 1.285, -.010), (.172, .150, .112)), 'chest', .045)
    p.pair(lambda s: ell((.080 * s, 1.322, .076), (.090, .062, .044), rot(-.15, .28 * s, -.14 * s)), 'chest', .012)
    p.pair(lambda s: ell((.138 * s, 1.272, -.040), (.062, .118, .070), rot(0, 0, -.26 * s)), 'chest', .024)
    p.pair(lambda s: rc((.022 * s, 1.488, -.032), (.165 * s, 1.428, -.022), .046, .042), 'chest', .035)
    for y, r in ((1.045, .020), (1.10, .023), (1.158, .024)):
        p.pair(lambda s: ell((.036 * s, y, .083), (.035, r + .006, .024)), 'spine', .007)
    p.pair(lambda s: rc((.015 * s, 1.405, .052), (.150 * s, 1.425, .022), .010, .012), 'chest', .016)
    return p
body = torso(Part('skin', .005))
body.add(rc((0, 1.40, -.024), (0, 1.56, -.008), .070, .062), 'neck', .03)
body.pair(lambda s: rc((.052 * s, 1.55, -.010), (.014 * s, 1.425, .050), .015, .012), 'neck', .014)
M = lambda p, s: np.asarray(p) * [s, 1, 1]
al = lambda t, o=(0, 0, 0): SH + (EL - SH) * t + np.array(o)
fo = lambda t, o=(0, 0, 0): EL + (WR - EL) * t + np.array(o)
body.pair(lambda s: ell(M(SH + [.010, -.012, 0], s), (.086, .104, .088), rot(0, 0, .75 * s)), 'arm', .014)
body.pair(lambda s: rc(M(al(.1), s), M(al(1), s), .058, .044), 'arm', .02)
body.pair(lambda s: rc(M(al(.46, (.004, .005, .024)), s), M(al(.70, (.004, .005, .024)), s), .055, .049), 'arm', .014)
body.pair(lambda s: rc(M(al(.36, (0, 0, -.028)), s), M(al(.62, (0, 0, -.026)), s), .054, .044), 'arm', .014)
body.pair(lambda s: rc(M(fo(0), s), M(fo(1), s), .045, .029), 'fore', .016)
body.pair(lambda s: rc(M(fo(.10, (.004, .006, .008)), s), M(fo(.44, (.002, .003, .004)), s), .054, .044), 'fore', .014)

wrap = Part('wrap', .004)
wrap.pair(lambda s: rc(M(fo(.22), s), M(fo(1.02), s), .0590, .0340), 'fore', .01)
wrap.pair(lambda s: rc(M(WR, s), M(WR + AD * .035, s), .033, .033), 'hand', .015)
wrap.pair(lambda s: box(M(WR + AD * .045, s), (.022, .0185, .040), .016, rot(0, 0, np.arctan2(AD[1], AD[0] * s) if s > 0 else np.arctan2(-AD[1], -AD[0] * s) )), 'hand', .015)
def wrap_cut(p):
    s = np.sign(p[:, 0]); q = p.copy(); q[:, 0] = np.abs(p[:, 0]); t = (q - EL.astype(F)) @ AD.astype(F); return np.maximum(.090 - t, t - (.262 + .066))
wrap.keep(wrap_cut)
def wrap_ridge(p):
    q = p.copy(); q[:, 0] = np.abs(p[:, 0]); r = q - EL.astype(F); t = r @ AD.astype(F); a = np.arctan2(r @ AN.astype(F), r[:, 2])
    u = (t / .024 + a / 6.2832 + .35 * np.sin(t * 60)) % 1.; return -.0030 * u
wrap.warp = wrap_ridge

hand = Part('hand', .0028, .006)
for s, S in ((1, 'L'), (-1, 'R')):
    ang = np.arctan2(AD[1], AD[0]) * s
    hand.add(rc(M(WR - AD * .01, s), M(WR + AD * .03 * HS, s), .024, .024), 'hand' + S, .012)
    hand.add(box(M(WR + AD * .052 * HS - AN * .002, s), (.044 * HS, .0145 * HS, .043 * HS), .013, rot(0, 0, ang)), 'hand' + S, .014)
    hand.add(ell(M(WR + (AD * .040 - AN * .010 + np.array([0, 0, .026])) * HS, s), (.032 * HS, .016 * HS, .020 * HS), rot(0, 0, ang)), 'hand' + S, .012)
    for f, (ps, r) in finger_points(s).items():
        for i in range(3):
            q = [r * 1.04, r * .96, r * .92, r * .78]
            hand.add(rc(ps[i], ps[i + 1], q[i], q[i + 1]), f'{f}{i}{S}', .004 if i else .007)

leg = Part('leg', .0035)
leg.pair(lambda s: rc(M((.115, .33, .0), s), M(AK, s), .048, .031), 'shin', .015)
leg.pair(lambda s: rc(M((.120, .075, -.030), s), M((.120, .046, -.052), s), .036, .031), 'foot', .016)
leg.pair(lambda s: rc(M((.120, .080, .0), s), M((.131, .048, .085), s), .036, .024), 'foot', .022)
leg.pair(lambda s: rc(M((.116, .046, .02), s), M((.118, .044, .095), s), .025, .022), 'foot', .02)
leg.pair(lambda s: rc(M((.139, .043, .02), s), M((.150, .040, .085), s), .024, .019), 'foot', .02)
for i, (x, z, r) in enumerate(((.106, .142, .0155), (.126, .143, .0118), (.142, .136, .0110), (.157, .125, .0104), (.170, .110, .0098))):
    leg.pair(lambda s: rc(M((x * .985 + .003, .040, z - .045), s), M((x, .033, z), s), r * 1.05, r), 'toe', .006)

slip = Part('slip', .004)
def sole(s):
    a, b, c = V(.118 * s, 0, -.052), V(.134 * s, 0, .055), V(.136 * s, 0, .112)
    f1, f2 = rc(a, b, .044, .052), rc(b, c, .052, .055)
    def f(p):
        q = p.copy(); y = q[:, 1] + 0; q[:, 1] = 0
        d = smin(f1(q), f2(q), .01); e = np.abs(y - .010) - .012
        return np.minimum(np.maximum(d, e), 0) + np.hypot(np.maximum(d, 0), np.maximum(e, 0)) - .004
    return f
slip.pair(sole, 'foot', 0)
strap = Part('strap', .0035)
strap.pair(lambda s: rc(M((.120, .080, .0), s), M((.131, .050, .088), s), .046, .036), 'foot', .022)
strap.pair(lambda s: rc(M((.112, .044, .02), s), M((.112, .042, .098), s), .037, .034), 'foot', .02)
strap.pair(lambda s: rc(M((.145, .042, .02), s), M((.157, .038, .090), s), .034, .030), 'foot', .02)
strap.keep(lambda p: np.maximum(.030 - p[:, 2] + .25 * (p[:, 1] - .05), p[:, 2] - .098 - .35 * (p[:, 1] - .05)), .006)
strap.keep(plane((0, -1, 0), -.012))

tank = torso(Part('tank', .005, .03)); tank.grow(.0075)
tank.cut(ell((0, 1.475, .085), (.083, .125, .110)), .006); tank.cut(ell((0, 1.50, -.08), (.082, .085, .10)), .006)
tank.pair  # straps are what is left between the neck and the arm holes
for s in (1, -1): tank.cut(ell((.250 * s, 1.392, -.004), (.108, .134, .22), rot(0, 0, -.18 * s)), .006)
tank.keep(lambda p: 1.02 - p[:, 1]); tank.keep(lambda p: p[:, 1] - 1.45)
def tank_fold(p):
    a = np.arctan2(p[:, 0], p[:, 2] + .02); y = p[:, 1]
    low = np.clip((1.17 - y) / .13, 0, 1); side = np.clip((np.abs(p[:, 0]) - .05) / .07, 0, 1)
    return .0042 * low * np.sin(a * 5 + y * 58 * np.sign(p[:, 0]) + 1.2) * (.35 + .65 * side)
tank.warp = tank_fold

pants = Part('pants', .006, .030)
pants.add(ell((0, .965, .0), (.146, .125, .110)), 'hips', .03)
pants.add(ell((0, .855, -.002), (.098, .085, .098)), 'hips', .05)
pants.pair(lambda s: rc(M((.100, .905, 0), s), M((.128, .54, .022), s), .098, .102), 'thigh', .030)
pants.pair(lambda s: rc(M((.128, .52, .020), s), M((.130, .285, -.006), s), .107, .098), 'shin', .03)
pants.pair(lambda s: rc(M((.130, .285, -.006), s), M((.121, .172, -.018), s), .098, .047), 'shin', .03)
pants.keep(lambda p: p[:, 1] - 1.045); pants.keep(lambda p: .160 - p[:, 1], .01)
def pant_fold(p):
    s = np.sign(p[:, 0]); x = np.abs(p[:, 0]); y = p[:, 1]
    a = np.arctan2(x - .125, p[:, 2] - .01)
    knee = np.exp(-((y - .50) / .11) ** 2); cuff = np.clip((.36 - y) / .16, 0, 1); top = np.clip((y - .80) / .16, 0, 1); b = np.arctan2(p[:, 0], p[:, 2])
    d = .0085 * knee * np.sin(a * 2 + y * 62 + .8 * s) + .0085 * cuff * np.sin(a * 6 + y * 24) * (.4 + .6 * np.sin(y * 40 + a))
    d += .0065 * (1 - knee) * (1 - cuff) * np.sin(a * 3 + y * 17 + 1.5) + .0050 * top * np.sin(b * 11 + y * 12)
    return d
pants.warp = pant_fold
cuff = Part('cuff', .004)
cuff.pair(lambda s: rc(M((.1215, .182, -.017), s), M((.1205, .152, -.018), s), .049, .046), 'shin', 0)
cuff.keep(lambda p: np.maximum(.146 - p[:, 1], p[:, 1] - .188), .006)
belt = Part('belt', .005, .03)
belt.add(ell((0, 1.0, .0), (.160, .150, .126)), 'hips', .03); belt.keep(lambda p: np.maximum(1.000 - p[:, 1], p[:, 1] - 1.050), .008)

scarf = Part('scarf', .005, .03)
for i in range(18):
    a0, a1 = i / 18 * 2 * np.pi, (i + 1) / 18 * 2 * np.pi
    def pt(a, k=1.): return np.array([np.sin(a) * .122 * k, 1.487 - .040 * np.cos(a) + .010 * np.sin(a * 2 + .6), -.022 + np.cos(a) * .108 * k])
    r = lambda a: .043 + .007 * np.sin(a * 3 + 1) + .004 * np.sin(a * 5)
    scarf.add(rc(pt(a0), pt(a1), r(a0), r(a1)), 'chest', .012)
    scarf.add(rc(pt(a0, 1.10) + [0, -.030, .0], pt(a1, 1.10) + [0, -.030, 0], r(a0 + 1) * .80, r(a1 + 1) * .80), 'chest', .012)
def scarf_fold(p):
    a = np.arctan2(p[:, 0], p[:, 2] + .022); return .0055 * np.sin(p[:, 1] * 150 + a * 3 + 2 * np.sin(a * 2))
scarf.warp = scarf_fold

# ---------------------------------------------------------------- head (local origin HO)
HO = np.array([0, 1.640, .004])
def h(*p): return np.array(p) + HO
head = Part('face', .0028)
head.add(ell(h(0, .040, -.018), (.0835, .098, .100)), 'head', 0)
head.add(ell(h(0, -.012, .022), (.0700, .092, .0705)), 'head', .030)
head.add(ell(h(0, -.066, .030), (.0465, .050, .0500)), 'head', .030)
head.pair(lambda s: rc(h(.0580 * s, -.052, -.012), h(.0165 * s, -.1105, .058), .0165, .0130), 'head', .022)
head.add(ell(h(0, -.1080, .0615), (.0185, .0145, .0155)), 'head', .016)
head.pair(lambda s: ell(h(.0390 * s, -.036, .056), (.0270, .0240, .0250)), 'head', .022)
head.add(rc(h(0, .006, .0905), h(0, -.0350, .1020), .0042, .0058), 'head', .013)
head.add(ell(h(0, -.0380, .0985), (.0090, .0052, .0085)), 'head', .007)
head.add(ell(h(0, -.0760, .0800), (.0150, .0070, .0085)), 'head', .012)
head.add(rc((0, 1.42, -.022), (0, 1.56, -.008), .056, .052), 'neck', .018)
head.pair(lambda s: ell(h(.0365 * s, .004, .1010), (.0240, .0150, .0105)), 'head', 0)
head.ops.pop(); head.ops.pop()                                            # sockets are carved, not added
for s in (1, -1): head.cut(ell(h(.0365 * s, .002, .1075), (.0260, .0150, .0200)), .012)
for s in (1, -1):
    R = rot(0, .42 * s, -.10 * s)
    head.add(ell(h(.0845 * s, -.004, -.020), (.0085, .0320, .0190), R), 'head', .006)
    head.cut(ell(h(.0935 * s, .002, -.013), (.0065, .0200, .0105), R), .004)
head.keep(lambda p: 1.445 - p[:, 1])
cap = Part('scalp', .004)
cap.add(ell(h(0, .043, -.021), (.0895, .1035, .1050)), 'head', 0)
cap.cut(ell(h(0, -.030, .100), (.0760, .098, .092)), .01)
cap.cut(lambda p: np.maximum(p[:, 1] - (HO[1] - .030), -(p[:, 2] - .0)))
for s in (1, -1): cap.cut(ell(h(.095 * s, -.012, -.012), (.030, .036, .026)), .008)
cap.keep(lambda p: (HO[1] - .068) - p[:, 1], .01)

# ---------------------------------------------------------------- hair: swept, pointed locks
SC, SR = h(0, .043, -.021), np.array([.086, .099, .101])
def scalp(az, el):
    az, el = np.radians(az), np.radians(el); n = np.array([np.sin(az) * np.cos(el), np.sin(el), np.cos(az) * np.cos(el)]); return SC + n * SR, n
def lock(P0, P1, P2, P3, width, thick, side, seg=16, ring=10, fat=.35):
    t = np.linspace(0, 1, seg + 1)[:, None]
    C = (1 - t) ** 3 * P0 + 3 * (1 - t) ** 2 * t * P1 + 3 * (1 - t) * t * t * P2 + t ** 3 * P3
    T = np.gradient(C, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True)
    vs, uv = [], []
    for i in range(seg + 1):
        u = t[i, 0]; prof = (min(1, (.55 + u / fat * .45)) if u < fat else (1 - ((u - fat) / (1 - fat)) ** 1.55))
        X = side - T[i] * (side @ T[i]); X /= np.linalg.norm(X); Y = np.cross(T[i], X)
        for j in range(ring):
            a = j / ring * 2 * np.pi; ca, sa = np.cos(a), np.sin(a)
            flat = np.sign(sa) * abs(sa) ** 1.35                              # a soft ridge along the lock
            vs.append(C[i] + X * ca * width * prof * .5 + Y * flat * thick * prof * .5); uv.append((j / ring, u))
    f = []
    for i in range(seg):
        for j in range(ring):
            a, b, c, d = i * ring + j, i * ring + (j + 1) % ring, (i + 1) * ring + j, (i + 1) * ring + (j + 1) % ring
            f += [(a, b, d), (a, d, c)]
    v = np.array(vs); f = np.array(f); n = np.zeros_like(v)
    fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    for k in range(3): np.add.at(n, f[:, k], fn)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
    mid = v.reshape(seg + 1, ring, 3).mean(1).repeat(ring, 0)
    if np.mean(np.einsum('ij,ij->i', n, v - mid)) < 0: f = f[:, ::-1]; n = -n
    tip = np.arange((seg) * ring, (seg + 1) * ring); n[tip] = np.repeat(T[-1:], ring, 0)
    return v, n, f, np.array(uv)
LOCKS = []
rng = np.random.default_rng(7)
def spike(az, el, L, W, up=.5, back=.35, out=1., droop=0., bend=.35):
    p, n = scalp(az, el); d = n * out + np.array([0, up, -back]); d /= np.linalg.norm(d)
    tip = p + d * L + np.array([0, -droop, 0]); side = np.cross(n, d)
    if np.linalg.norm(side) < .15: side = np.array([np.cos(np.radians(az)), 0, -np.sin(np.radians(az))])
    side /= np.linalg.norm(side)
    LOCKS.append(lock(p - n * .016, p + n * L * bend, p + d * L * .62 + n * L * .06, tip, W, W * .55, side))
# crown: long blades swept up and back
for az, el, L, W, up, back in ((0, 66, .150, .062, .85, .15), (38, 62, .150, .058, .65, .25), (-38, 62, .158, .060, .7, .22), (85, 60, .150, .060, .45, .30), (-85, 60, .146, .060, .5, .30),
                               (140, 62, .165, .062, .45, .55), (-140, 62, .160, .062, .5, .5), (180, 76, .175, .064, .75, .6)): spike(az, el, L, W, up, back)
# upper ring
for i, az in enumerate((58, 84, 112, 140, 168, -164, -138, -110, -82, -56)): spike(az, 33 + 5 * (i % 2), .135 + .022 * ((i * 7) % 3) / 2, .058, .28 + .1 * (i % 2), .40, 1.)
# middle ring and nape
for i, az in enumerate((78, 104, 130, 156, 180, -156, -130, -104, -78)): spike(az, 6 - 4 * (i % 2), .112 + .02 * (i % 2), .054, .02, .38, 1., .012)
for i, az in enumerate((112, 138, 162, -174, -150, -126, -108)): spike(az, -22, .088 + .012 * (i % 2), .046, -.45, .20, .8, .012)
# bangs: they lift off the hairline and fall between and beside the eyes
def bang(az, el, tip, lift, W, side=(1, 0, 0)):
    p, n = scalp(az, el); T = h(*tip); c = p + n * lift + np.array([0, .012, .012]); m = T + np.array([0, .045, .020])
    LOCKS.append(lock(p - n * .014, c, m, T, W, W * .42, np.array(side, float), fat=.45))
bang(4, 52, (.010, -.008, .118), .050, .036); bang(-16, 50, (-.030, .012, .116), .050, .040); bang(20, 50, (.040, .016, .112), .050, .042)
bang(-36, 46, (-.066, .004, .088), .046, .042, (.85, 0, .5)); bang(42, 46, (.074, .000, .080), .046, .042, (.8, 0, -.6)); bang(-8, 56, (-.008, .030, .122), .058, .030)
bang(-60, 34, (-.0905, -.052, .040), .032, .036, (.3, 0, .95)); bang(62, 34, (.0915, -.056, .036), .032, .036, (.3, 0, -.95)); bang(-78, 26, (-.096, -.040, .012), .026, .030, (.1, 0, 1)); bang(80, 26, (.097, -.044, .008), .026, .030, (.1, 0, -1))
# his curl
p0, n0 = scalp(-10, 80)
LOCKS.append(lock(p0 - n0 * .015, p0 + np.array([-.020, .15, .0]), p0 + np.array([.105, .215, .015]), p0 + np.array([.092, .098, .020]), .040, .026, np.array([0, 0, 1.]), seg=26, fat=.25))
vs, ns, fs, us, o = [], [], [], [], 0
for v, n, f, u in LOCKS: vs.append(v); ns.append(n); fs.append(f + o); us.append(u); o += len(v)
hair = dict(name='hair', v=np.concatenate(vs), n=np.concatenate(ns), f=np.concatenate(fs), uv=np.concatenate(us), bones=['head'], w=np.ones((o, 1)))

# ---------------------------------------------------------------- build
t0 = time.time()
JOBS = [(body, (-.68, .84, -.19), (.68, 1.60, .19)), (wrap, (-.78, .86, -.10), (.78, 1.26, .12)), (hand, (-.86, .76, -.12), (.86, 1.12, .17)), (leg, (-.24, -.01, -.12), (.24, .40, .19)),
        (slip, (-.24, -.02, -.13), (.24, .05, .20)), (strap, (-.24, -.01, -.06), (.24, .16, .16)), (tank, (-.30, 1.0, -.20), (.30, 1.48, .18)), (pants, (-.28, .13, -.17), (.28, 1.08, .17)),
        (cuff, (-.2, .13, -.09), (.2, .20, .05)), (belt, (-.21, .98, -.17), (.21, 1.07, .17)), (scarf, (-.24, 1.33, -.23), (.24, 1.62, .19)), (head, (-.12, 1.42, -.15), (.12, 1.80, .14)), (cap, (-.12, 1.54, -.15), (.12, 1.81, .12))]
only = set(sys.argv[1].split(',')) if len(sys.argv) > 1 else None
from concurrent.futures import ProcessPoolExecutor
def run(i): return mesh(*JOBS[i])
if __name__ == '__main__':
    with ProcessPoolExecutor(8) as ex: parts = list(ex.map(run, range(len(JOBS))))
    parts.append(hair)
    solids = [body, tank, pants, scarf, head, cap, hand, wrap, leg]
    def D(p): return np.min([s(p) for s in solids], axis=0)
    for m in parts:
        occ = np.zeros(len(m['v']))
        for d, w in ((.012, .35), (.035, .40), (.075, .25)): occ += w * np.clip((d - D((m['v'] + m['n'] * d).astype(F))) / d, 0, 1.2)
        m['ao'] = np.clip(1 - occ, 0, 1)
        if m['name'] == 'hair': m['uv2'] = m['uv']
        elif m['name'] == 'face': m['uv2'] = np.stack([(m['v'][:, 0] - HO[0]) / .20 + .5, (m['v'][:, 1] - HO[1] + .135) / .20], 1)
        elif m['name'] == 'tank': m['uv2'] = np.stack([m['v'][:, 0] / .5 * np.where(m['n'][:, 2] < 0, -1, 1) * .5 + np.where(m['n'][:, 2] < 0, .75, .25), (m['v'][:, 1] - 1.0) / .5], 1)
        else: m['uv2'] = np.stack([m['v'][:, 0], m['v'][:, 1]], 1)
    blob, views, acc, prims = bytearray(), [], [], []
    def put(a, typ, comp, target=None, mm=False):
        while len(blob) % 4: blob.append(0)
        views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': a.nbytes, **({'target': target} if target else {})}); blob.extend(a.tobytes())
        e = {'bufferView': len(views) - 1, 'componentType': comp, 'count': len(a), 'type': typ}
        if mm: e['min'], e['max'] = a.min(0).tolist(), a.max(0).tolist()
        acc.append(e); return len(acc) - 1
    meshes, nodes, mats = [], [], []
    for m in parts:
        k = min(4, m['w'].shape[1]); top = np.argsort(-m['w'], 1)[:, :k]; w = np.take_along_axis(m['w'], top, 1); w /= w.sum(1, keepdims=True)
        J = np.zeros((len(w), 4), np.uint8); W = np.zeros((len(w), 4), F); J[:, :k] = np.array([IDX[b] for b in m['bones']])[top]; W[:, :k] = w; J[W == 0] = 0
        col = np.stack([m['ao'], np.ones(len(w)), m['uv2'][:, 1] if m['name'] == 'hair' else np.zeros(len(w)), np.ones(len(w))], 1).astype(F)
        at = {'POSITION': put(m['v'].astype(F), 'VEC3', 5126, 34962, True), 'NORMAL': put(m['n'].astype(F), 'VEC3', 5126, 34962), 'TEXCOORD_0': put(m['uv2'].astype(F), 'VEC2', 5126, 34962),
              'COLOR_0': put(col, 'VEC4', 5126, 34962), 'JOINTS_0': put(J, 'VEC4', 5121, 34962), 'WEIGHTS_0': put(W, 'VEC4', 5126, 34962)}
        mats.append({'name': m['name']}); meshes.append({'name': m['name'], 'primitives': [{'attributes': at, 'indices': put(m['f'].astype(np.uint32).reshape(-1), 'SCALAR', 5125, 34963), 'material': len(mats) - 1}]})
        print(m['name'], len(m['v']), 'verts', len(m['f']), 'tris')
    J0 = len(meshes)
    nodes = [{'name': m['name'], 'mesh': i, 'skin': 0} for i, m in enumerate(meshes)]
    for n in NAMES:
        p, r = B[n]; q = r - (B[p][1] if p else 0)
        nodes.append({'name': n, 'translation': q.tolist(), 'children': [J0 + IDX[c] for c in NAMES if B[c][0] == n]})
        if not nodes[-1]['children']: del nodes[-1]['children']
    ibm = np.tile(np.eye(4, dtype=F), (len(NAMES), 1, 1))
    for n in NAMES: ibm[IDX[n], 3, :3] = -B[n][1]
    skin = {'inverseBindMatrices': put(ibm.reshape(-1, 16), 'MAT4', 5126), 'joints': [J0 + i for i in range(len(NAMES))]}
    g = {'asset': {'version': '2.0', 'generator': 'awakened spike'}, 'scene': 0, 'scenes': [{'nodes': list(range(J0)) + [J0]}], 'nodes': nodes, 'meshes': meshes, 'materials': mats, 'skins': [skin], 'accessors': acc, 'bufferViews': views, 'buffers': [{'byteLength': len(blob)}]}
    js = json.dumps(g).encode(); js += b' ' * (-len(js) % 4); blob.extend(b'\0' * (-len(blob) % 4))
    with open('hero.glb', 'wb') as fp: fp.write(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(blob)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(blob), 0x004E4942) + blob)
    print('tris', sum(len(m['f']) for m in parts), 'bytes', 28 + len(js) + len(blob), f'{time.time()-t0:.1f}s')
