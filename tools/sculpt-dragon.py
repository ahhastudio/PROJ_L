"""The Late-Rising Dragon: sculpts the body from signed distance shapes, lays plates, spines, horns and wings on it and skins it all to one rig.
+Y up, +Z is the way it faces, +X is its left, one half of the wingspan is 4. Every bone has an identity rest rotation.
  python3 tools/sculpt-dragon.py /tmp/dragon.glb              (numpy, scipy, scikit-image; about a minute)
  node tools/pack-dragon.mjs /tmp/dragon.glb public/assets/dragon.glb"""
import sys, time
import numpy as np
from sdfkit import F, Part, box, ell, rc, rot, surface, write_glb

T0 = time.time()
A = lambda *a: np.array(a, float)
MIRROR = A(-1, 1, 1)
def lin(h):
    c = np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])
    return np.where(c < .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
def mix(a, b, t): t = np.clip(np.asarray(t, float), 0, 1); t = t[..., None] if t.ndim else t; return a + (b - a) * t
def ease(t): t = np.clip(t, 0, 1); return t * t * (3 - 2 * t)
RED, DARK, HOT, MAROON, CREAM, AMBER, IVORY, BONE, FILM, GLOW, MOUTH, TONGUE, INK = map(lin, (
    'd92d2a', '78101f', 'f0592f', '5c0f22', 'ffdc97', 'e08a3c', 'fbf0d3', 'a8764a', 'd8402a', 'ffb03c', '3d0a18', 'f2616a', '1d1420'))

# ---------------------------------------------------------------- skeleton
B = {}
def bone(n, parent, p): B[n] = (parent, np.array(p, float))
NECK = [A(0, .26, .62), A(0, .62, .98), A(0, 1.02, 1.13)]
HEAD = A(0, 1.34, 1.28); HS = 1.34
TAIL = [A(0, .02, -1.02), A(0, -.02, -1.42), A(0, -.07, -1.84), A(0, -.11, -2.26), A(0, -.13, -2.68), A(0, -.13, -3.10), A(0, -.10, -3.50), A(0, -.05, -3.88)]
TIP = A(0, .02, -4.28)
def hd(x, y, z): return HEAD + HS * A(x, y, z)
JAW = hd(0, -.05, .0)
SHO, ELB, WRI = A(.42, .34, .26), A(1.18, .60, -.16), A(2.02, .74, .52)
FING = {'f1': (A(3.1, .98, .66), A(4.0, .62, .02)), 'f2': (A(3.0, .98, -.10), A(3.50, .52, -1.06)), 'f3': (A(2.58, .94, -.50), A(2.62, .46, -1.66)), 'f4': (A(2.02, .90, -.58), A(1.66, .42, -1.78))}
UPA, FOR, PAW = A(.44, -.02, .40), A(.62, -.46, .22), A(.60, -.86, .46)
HIPJ, KNEE, ANK, TOE = A(.40, .02, -.80), A(.56, -.46, -.50), A(.58, -.86, -.90), A(.58, -1.10, -.72)
bone('hips', None, (0, .0, -.72)); bone('spine', 'hips', (0, .05, -.28)); bone('chest', 'spine', (0, .08, .16))
for i, p in enumerate(NECK): bone(f'neck{i + 1}', f'neck{i}' if i else 'chest', p)
bone('head', 'neck3', HEAD); bone('jaw', 'head', JAW)
for i, p in enumerate(TAIL): bone(f'tail{i + 1}', f'tail{i}' if i else 'hips', p)
for s, S in ((1, 'L'), (-1, 'R')):
    m = A(s, 1, 1)
    bone('wing' + S, 'chest', SHO * m); bone('fore' + S, 'wing' + S, ELB * m); bone('wrist' + S, 'fore' + S, WRI * m)
    for f in FING: bone(f + S, 'wrist' + S, WRI * m)
    bone('arm' + S, 'chest', UPA * m); bone('elbow' + S, 'arm' + S, FOR * m); bone('paw' + S, 'elbow' + S, PAW * m)
    bone('thigh' + S, 'hips', HIPJ * m); bone('shin' + S, 'thigh' + S, KNEE * m); bone('foot' + S, 'shin' + S, ANK * m)
NAMES = list(B); IDX = {n: i for i, n in enumerate(NAMES)}

# ---------------------------------------------------------------- hide
def P(v, s): return np.asarray(v, float) * A(s, 1, 1)
hide = Part(.055)
hide.add(ell((0, .02, .34), (.50, .56, .60)), 'chest').add(ell((0, .02, -.14), (.46, .46, .56)), 'spine', .25).add(ell((0, .00, -.62), (.36, .37, .50)), 'hips', .25).add(ell((0, .02, -.90), (.40, .37, .36)), 'hips', .2)
hide.add(ell((0, -.20, .52), (.33, .36, .40)), 'chest', .16)                                            # keel of the chest
hide.pair(lambda s: ell(P((.36, .22, .24), s), (.27, .26, .38), rot(0, .25 * s, .3 * s)), 'chest', .14)     # flight muscles
hide.pair(lambda s: ell(P((.24, -.10, .56), s), (.24, .28, .26)), 'chest', .10)
# neck: a thick S, strongest at the root
hide.add(rc((0, .16, .50), NECK[1] + A(0, .02, -.02), .44, .315), 'neck1', .20).add(rc(NECK[1], NECK[2] + A(0, .04, 0), .315, .265), 'neck2', .10).add(rc(NECK[2], HEAD + A(0, .02, -.04), .265, .27), 'neck3', .10)
hide.pair(lambda s: rc(P((.24, .20, .52), s), P((.17, .74, 1.0), s), .16, .10), 'neck1', .10)
for i, (a, b) in enumerate(zip(TAIL, TAIL[1:] + [TIP])):
    r = lambda k: .335 * (1 - k / 8) ** 1.12 + .035
    hide.add(rc(a, b, r(i), r(i + 1)), f'tail{i + 1}', .12 if i == 0 else .05)
trunk = Part(.055); trunk.ops = list(hide.ops)                 # neck, body and tail only: the belly plates lie on these
# wings: a powerful upper arm, a leaner forearm
hide.pair(lambda s: rc(P(SHO - A(.10, .02, 0), s), P(ELB, s), .20, .115), 'wing', .16, True)
hide.pair(lambda s: ell(P((.72, .50, .12), s), (.30, .12, .17), rot(0, .5 * s, .32 * s)), 'wing', .10, True)
hide.pair(lambda s: rc(P(ELB, s), P(WRI, s), .118, .085), 'fore', .05, True)
hide.pair(lambda s: ell(P((1.44, .67, .06), s), (.26, .10, .12), rot(0, -.68 * s, .1 * s)), 'fore', .08, True)
hide.pair(lambda s: ell(P(WRI, s), (.13, .11, .14)), 'wrist', .05, True)
# fore legs
hide.pair(lambda s: ell(P((.48, -.10, .40), s), (.19, .32, .25), rot(.1, 0, -.25 * s)), 'arm', .12, True)
hide.pair(lambda s: rc(P((.54, -.24, .34), s), P(FOR, s), .17, .125), 'arm', .06, True)
hide.pair(lambda s: rc(P(FOR, s), P(PAW, s), .13, .088), 'elbow', .05, True)
hide.pair(lambda s: ell(P((.62, -.56, .28), s), (.12, .17, .13)), 'elbow', .06, True)
hide.pair(lambda s: ell(P(PAW + A(0, -.05, .06), s), (.125, .085, .15)), 'paw', .05, True)
# hind legs: a big haunch, a hock, long toes
hide.pair(lambda s: ell(P((.42, -.14, -.74), s), (.24, .42, .36), rot(-.35, 0, -.16 * s)), 'thigh', .12, True)
hide.pair(lambda s: rc(P((.50, -.28, -.62), s), P(KNEE, s), .24, .165), 'thigh', .08, True)
hide.pair(lambda s: rc(P(KNEE, s), P(ANK, s), .165, .085), 'shin', .06, True)
hide.pair(lambda s: ell(P((.57, -.60, -.70), s), (.12, .19, .15), rot(-.7)), 'shin', .06, True)
hide.pair(lambda s: rc(P(ANK, s), P(TOE, s), .088, .10), 'foot', .04, True)
TOES = [('paw', PAW + A(0, -.06, .10), .062, .115, (-.09, 0, .09)), ('foot', TOE + A(0, -.01, .02), .072, .15, (-.105, 0, .105))]
for b, at, r, L, xs in TOES:
    for x in xs: hide.pair(lambda s, x=x, at=at, r=r, L=L: rc(P(at + A(x * .6, 0, 0), s), P(at + A(x * 1.5, -.05, L), s), r * .95, r * .78), b, .03, True)
# head: skull, long muzzle, hooked beak, heavy brows that sweep back into the horns
def H(s, x, y, z): return P(hd(x, y, z), s)
def muzzle(p):
    q = (p - hd(0, .045, .50).astype(F)) / HS; t = np.clip((q[:, 2] + .40) / .80, 0, 1)
    sx, sy = 1.28 - .44 * t, 1.42 - .56 * t
    q = np.abs(np.stack([q[:, 0] / sx, (q[:, 1] + .02 * np.sin(t * 6)) / sy, q[:, 2]], 1)) - (A(.170, .118, .40) - .085)
    return (np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(1), 0) - .085) * .84 * HS
r3 = lambda *r: np.array(r) * HS
hide.add(ell(hd(0, .10, .00), r3(.285, .255, .33)), 'head', .10).add(muzzle, 'head', .10)
hide.pair(lambda s: ell(H(s, .235, -.085, .02), r3(.12, .16, .20)), 'head', .06)                          # jaw muscle
hide.pair(lambda s: ell(H(s, .235, .035, .17), r3(.11, .10, .22), rot(0, .12 * s)), 'head', .06)              # cheekbone
hide.add(ell(hd(0, .115, .82), r3(.135, .085, .11)), 'head', .06).add(ell(hd(0, -.055, .875), r3(.075, .075, .06)), 'head', .05)
hide.pair(lambda s: ell(H(s, .078, .155, .845), r3(.052, .048, .078), rot(0, .35 * s)), 'head', .025)
hide.add(rc(hd(0, .30, .16), hd(0, .165, .72), .062 * HS, .036 * HS), 'head', .07)
hide.pair(lambda s: rc(H(s, .080, .205, .57), H(s, .283, .283, .30), .040 * HS, .062 * HS), 'head', .04)      # brow
hide.pair(lambda s: rc(H(s, .283, .283, .30), H(s, .268, .355, -.14), .062 * HS, .072 * HS), 'head', .07)
hide.pair(lambda s: rc(H(s, .135, .005, .72), H(s, .285, -.005, .12), .034 * HS, .046 * HS), 'head', .04)      # lip ridge
hide.cuts(lambda s: ell(H(s, .108, .165, .905), r3(.026, .022, .05), rot(0, .5 * s)), .012)                    # nostrils
hide.cuts(lambda s: ell(H(s, .262, .185, .325), r3(.100, .104, .140), rot(0, .42 * s)), .03)                   # eye sockets
hide.cut(box(hd(0, -.300, .60), r3(.40, .205, .52), .03), .02)                                                 # the bite

jaw = Part(.03)
jaw.pair(lambda s: rc(H(s, .205, -.115, .04), H(s, .125, -.165, .70), .078 * HS, .062 * HS), 'jaw', .03).add(ell(hd(0, -.165, .72), r3(.135, .062, .11)), 'jaw', .05)
jaw.add(ell(hd(0, -.170, .36), r3(.185, .062, .38)), 'jaw', .05).cut(ell(hd(0, -.075, .40), r3(.125, .062, .36)), .02).cut(box(hd(0, .10, .5), r3(.5, .195, .9), .01), .015)

# ---------------------------------------------------------------- pieces laid on the hide
OUT = {}
def put(group, v, f, col, w):
    g = OUT.setdefault(group, dict(v=[], f=[], col=[], w=[], n=[], k=0))
    v = np.asarray(v, float); f = np.asarray(f, int); n = np.zeros_like(v); fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    for k in range(3): np.add.at(n, f[:, k], fn)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
    g['v'].append(v); g['f'].append(f + g['k']); g['n'].append(n); g['k'] += len(v)
    g['col'].append(np.broadcast_to(col, v.shape).copy()); g['w'].append(w)
def on(b, n): w = np.zeros((n, len(NAMES))); w[:, IDX[b]] = 1; return w
def like(part, p):
    bones, w = part.weights(p); out = np.zeros((len(p), len(NAMES))); out[:, [IDX[b] for b in bones]] = w; return out
def spline(pts, n):
    p = np.asarray(pts, float); p = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]]); k = len(p) - 3; out = []
    for u in np.linspace(0, k, n):
        i = min(int(u), k - 1); t = u - i; a, b, c, d = p[i:i + 4]
        out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return np.array(out)
def tube(pts, radii, seg=14, ring=10, side=(1, 0, 0), flat=1.):
    """-> v, f, along (0..1 per vertex). Rounded at the start, pointed at the end."""
    C = spline(pts, seg + 1); u = np.linspace(0, 1, seg + 1); R = radii(u) if callable(radii) else np.interp(u, np.linspace(0, 1, len(radii)), radii)
    T = np.gradient(C, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True); v = [C[:1] - T[:1] * R[0] * .4]
    X = np.asarray(side, float)
    for i in range(seg + 1):
        X = X - T[i] * (X @ T[i]); X /= np.linalg.norm(X); Y = np.cross(T[i], X); a = np.arange(ring) / ring * 2 * np.pi
        v.append(C[i] + R[i] * (np.cos(a)[:, None] * X + np.sin(a)[:, None] * Y * flat))
    v.append(C[-1:] + T[-1:] * R[-1] * .6); v = np.vstack(v); f = []
    for j in range(ring):
        k = (j + 1) % ring; f.append((0, 1 + k, 1 + j)); e = 1 + seg * ring; f.append((e + j, e + k, len(v) - 1))
        for i in range(seg):
            a, b, c, d = 1 + i * ring + j, 1 + i * ring + k, 1 + (i + 1) * ring + j, 1 + (i + 1) * ring + k; f += [(a, b, d), (a, d, c)]
    return v, np.array(f), np.r_[0, np.repeat(u, ring), 1]
def flip(v, f): return v * MIRROR, np.asarray(f)[:, ::-1]
def both(group, v, f, col, w):
    """w: a weight matrix for the left side, or a bone stem."""
    for s, S in ((1, 'L'), (-1, 'R')):
        vv, ff = (v, f) if s == 1 else flip(v, f)
        if isinstance(w, str): ww = on(w + S if w + S in IDX else w, len(v))
        elif callable(w): ww = w(vv)
        else: ww = w if s == 1 else swap(w)
        put(group, vv, ff, col, ww)
def swap(w):
    out = np.zeros_like(w)
    for n, i in IDX.items():
        out[:, IDX[n[:-1] + 'R'] if n[-1] == 'L' and n[:-1] + 'R' in IDX else i] += w[:, i]
    return out
def horn(group, pts, r0, r1, bone, rings=0, base=BONE, tip=IVORY, seg=18, ring=10, one=False, flat=1.):
    def radii(u):
        r = r0 + (r1 - r0) * u ** .85
        return r * (1 + .11 * (1 - u) * (1 - ((u * rings) % 1) * 1.6)) if rings else r
    v, f, u = tube(pts, radii, seg, ring, flat=flat)
    col = mix(base, tip, ease(u / .42))
    if rings: col = mix(col, base * .8, (1 - ease(((u * rings) % 1) / .3)) * .55 * (1 - u))
    (put if one else both)(group, v, f, col, on(bone, len(v)) if one else bone)

for pts, r0, rings in ((((.165, .355, -.08), (.285, .565, -.36), (.420, .700, -.80), (.405, .930, -1.16)), .104, 9), (((.285, .235, -.12), (.420, .275, -.38), (.540, .420, -.70)), .062, 6)):
    horn('trim', [hd(*p) for p in pts], r0 * HS, .010, 'head', rings, seg=36 if rings == 9 else 24)
for pts, r0 in ((((.285, .02, .0), (.400, -.02, -.18), (.500, .02, -.36)), .050), (((.280, -.12, .02), (.375, -.20, -.12), (.440, -.23, -.28)), .042), (((.255, -.21, .08), (.310, -.32, -.02), (.335, -.40, -.13)), .034)):
    horn('trim', [hd(*p) for p in pts], r0 * HS, .008, 'head', base=DARK, tip=AMBER)
horn('trim', [hd(0, .175, .74), hd(0, .30, .755), hd(0, .425, .665)], .056 * HS, .008, 'head', one=True)
horn('trim', [hd(0, -.20, .70), hd(0, -.32, .705), hd(0, -.42, .60)], .042 * HS, .007, 'jaw', one=True)
# claws
for b, at, r, L, xs in TOES:
    for x in xs:
        a = at + A(x * 1.5, -.045, L)
        horn('trim', [a, a + A(x * .25, .035, .11), a + A(x * .35, -.07, .20)], r * .72, .006, b, base=MAROON, seg=8)
horn('trim', [WRI + A(0, .04, .06), WRI + A(.02, .14, .26), WRI + A(.0, .04, .44)], .062, .006, 'wrist', base=MAROON, seg=10)
# teeth
def tooth(p, d, L, r, bone): horn('trim', [p, p + d * L * .55, p + d * L + A(0, 0, -.02)], r, .004, bone, base=lin('e6cf9c'), tip=lin('fffdf0'), seg=6, ring=8)
for (x, y, z), L, r in (((.075, -.070, .875), .115, .030), ((.128, -.075, .765), .175, .040), ((.150, -.075, .640), .085, .027), ((.168, -.075, .530), .105, .029), ((.190, -.075, .420), .075, .025), ((.208, -.075, .315), .060, .022)):
    tooth(hd(x, y, z), A(.10, -1, .04), L * HS, r * HS, 'head')
for (x, y, z), L, r in (((.062, -.125, .800), .085, .026), ((.108, -.125, .700), .120, .031), ((.132, -.125, .580), .070, .024), ((.150, -.125, .470), .080, .024), ((.166, -.125, .360), .055, .020)):
    tooth(hd(x, y, z), A(.02, 1, .03), L * HS, r * HS, 'jaw')
v, f, u = tube([hd(0, -.135, .10), hd(0, -.105, .34), hd(0, -.085, .56), hd(0, -.115, .72)], [.062 * HS, .078 * HS, .070 * HS, .022 * HS], 14, 10, flat=.42)
put('trim', v, f, mix(TONGUE * .6, TONGUE, u * 2), on('jaw', len(v)))

# ear fins: three spines and a web
EAR = hd(.285, .085, -.06); ETIP = [hd(.530, .330, -.36), hd(.680, .130, -.46), hd(.600, -.100, -.36)]
def web(rows, thick, group, col, w):
    """rows: (r, c, 3) grid. Closes it into a thin leaf."""
    g = np.asarray(rows, float); R, C = g.shape[:2]; du, dv = np.gradient(g, axis=0), np.gradient(g, axis=1); n = np.cross(du, dv); n /= np.maximum(np.linalg.norm(n, axis=2, keepdims=True), 1e-9)
    v = np.vstack([(g + n * thick).reshape(-1, 3), (g - n * thick).reshape(-1, 3)]); q = R * C; f = []
    for i in range(R - 1):
        for j in range(C - 1): a, b, c, d = i * C + j, i * C + j + 1, (i + 1) * C + j, (i + 1) * C + j + 1; f += [(a, c, d), (a, d, b), (q + a, q + d, q + c), (q + a, q + b, q + d)]
    rim = [i * C for i in range(R)] + [(R - 1) * C + j for j in range(1, C)] + [i * C + C - 1 for i in range(R - 2, -1, -1)] + [j for j in range(C - 2, 0, -1)]
    for a, b in zip(rim, rim[1:] + rim[:1]): f += [(a, q + a, q + b), (a, q + b, b)]
    f = np.array(f)
    if np.mean(np.einsum('ij,ij->i', np.cross(v[f[:2 * (R - 1) * (C - 1) * 2, 1]] - v[f[:2 * (R - 1) * (C - 1) * 2, 0]], v[f[:2 * (R - 1) * (C - 1) * 2, 2]] - v[f[:2 * (R - 1) * (C - 1) * 2, 0]]), np.where((f[:2 * (R - 1) * (C - 1) * 2, 0] < q)[:, None], n.reshape(-1, 3)[f[:2 * (R - 1) * (C - 1) * 2, 0] % q], -n.reshape(-1, 3)[f[:2 * (R - 1) * (C - 1) * 2, 0] % q]))) < 0: f = f[:, ::-1]
    col = np.vstack([np.asarray(col, float).reshape(-1, 3)] * 2)
    both(group, v, f, col, w if isinstance(w, str) else np.vstack([w, w]))
for a, b in zip(ETIP, ETIP[1:]):
    U, Vv = np.linspace(0, 1, 9), np.linspace(.05, 1, 7); g = []
    for t in Vv: g.append([EAR + ((1 - u) * (a - EAR) + u * (b - EAR)) * t * (1 - .30 * np.sin(np.pi * u) * t) * .97 for u in U])
    web(g, .008, 'film', [[mix(FILM, GLOW, ease(t * 1.1 - .1)) for _ in U] for t in Vv], 'head')
for t in ETIP: horn('trim', [EAR, EAR + (t - EAR) * .55 + A(.02, .02, .03), t + (t - EAR) * .06], .036 * HS, .008, 'head', base=DARK, tip=AMBER, seg=10, ring=8)

# spine line: from between the horns to the end of the tail
MID = spline([HEAD + A(0, .10, -.10), NECK[2] + A(0, .04, 0), NECK[1], A(0, .30, .62), A(0, .10, .16), A(0, .06, -.28), A(0, .02, -.80)] + TAIL[1:] + [TIP], 200)
TAN = np.gradient(MID, axis=0); TAN /= np.linalg.norm(TAN, axis=1, keepdims=True); LEN = np.r_[0, np.cumsum(np.linalg.norm(np.diff(MID, axis=0), axis=1))]
def frame(s):
    p = np.array([np.interp(s, LEN, MID[:, k]) for k in range(3)]); t = np.array([np.interp(s, LEN, TAN[:, k]) for k in range(3)]); t /= np.linalg.norm(t)
    return p, t, np.cross(t, A(1, 0, 0)) * -1 if np.cross(t, A(1, 0, 0))[1] < 0 else np.cross(t, A(1, 0, 0))
def cast(p, d, start=.0, far=1.1, on=None):
    """From inside, along d, to the hide."""
    p, d = np.atleast_2d(p), np.atleast_2d(d); t = np.full(len(p), far)
    for _ in range(60):
        e = (on or hide)((p + d * t[:, None]).astype(F)); t = np.where(e > 1e-3, t - e * .8, t)
    return p + d * np.maximum(t, start)[:, None]
END = LEN[-1]
s, i = .10, 0
while s < END - .18:
    k = s / END; p, t, up = frame(s)
    big = np.interp(k, [0, .10, .24, .34, .46, .62, .85, 1], [.17, .30, .42, .44, .34, .26, .17, .09])
    at = cast(p, up)[0] - up * .03; L = big * 1.05; prof = []
    # a curved fin: steep back edge, long front edge
    rows = []
    for w in np.linspace(0, 1, 7):
        half = L * .5 * (1 - w) ** .8; c = at + up * big * w + t * (L * (.10 + .62 * w ** 1.5)); th = .050 * (big / .3) * (1 - w) ** .7 + .004
        a = np.arange(10) / 10 * 2 * np.pi; rows.append(c + np.cos(a)[:, None] * t * half + np.sin(a)[:, None] * A(1, 0, 0) * th * np.where(np.abs(np.cos(a)) > .7, .55, 1)[:, None])
    v = np.vstack(rows + [at[None] + up * big * 1.04 + t * L * .76]); f = []
    for a in range(6):
        for j in range(10): q = (j + 1) % 10; f += [(a * 10 + j, a * 10 + q, (a + 1) * 10 + q), (a * 10 + j, (a + 1) * 10 + q, (a + 1) * 10 + j)]
    f += [(60 + j, 60 + (j + 1) % 10, 70) for j in range(10)]; f = np.array(f)
    if np.linalg.det(np.stack([t, A(1, 0, 0), up])) < 0: f = f[:, ::-1]
    base = like(hide, np.repeat(at[None], len(v), 0)); put('trim', v, f, mix(MAROON, AMBER, ease(np.r_[np.repeat(np.linspace(0, 1, 7), 10), 1] * 1.15 - .1)), base)
    s += L * .86; i += 1
# tail blade
blade = [(0, .10), (.09, .02), (.25, -.04), (.21, -.20), (.12, -.36), (0, -.62)]
o = np.array([[x, z] for x, z in blade] + [[-x, z] for x, z in blade[-2:0:-1]]); g = len(o); at = TIP + A(0, .01, 0)
v = np.vstack([at + np.c_[o[:, 0], np.zeros(g), o[:, 1]], [at + A(0, .075, -.15)], [at + A(0, -.075, -.15)]]); f = []
for j in range(g): q = (j + 1) % g; f += [(j, q, g), (q, j, g + 1)]
f = np.array(f); n0 = np.cross(v[f[0, 1]] - v[f[0, 0]], v[f[0, 2]] - v[f[0, 0]]); f = f if n0[1] > 0 else f[:, ::-1]
put('trim', v, f, np.vstack([mix(DARK, AMBER, np.clip(np.hypot(o[:, 0], o[:, 1]) * 1.4, 0, 1)), [MAROON], [MAROON]]), on('tail8', len(v)))
# belly plates: overlapping shields from the throat to the middle of the tail
s, first = .16, True
while s < END * .80:
    k = s / END; hs = np.interp(k, [0, .2, .4, .6, .8], [.075, .105, .125, .105, .07]); wide = np.radians(np.interp(k, [0, .06, .2, .35, .5, .65, .8], [38, 46, 46, 48, 46, 42, 30]))
    th = np.linspace(-1, 1, 15); rows = []
    for e, lift in ((-1.2, .006), (-.6, .034), (.1, .044), (.80, .056), (.93, .056), (1.0, .040)):
        ss = s + e * hs * (1 - .42 * np.abs(th) ** 3.2); P0, D = [], []
        for a, q in zip(th, ss):
            p, t, up = frame(np.clip(q, 0, END)); P0.append(p); D.append(-up * np.cos(a * wide) + A(1, 0, 0) * np.sin(a * wide))
        D = np.array(D); rows.append(cast(np.array(P0), D, on=trunk) + D * (lift * (1 - .8 * np.abs(th) ** 5))[:, None])
    g = np.array(rows); inner = np.array([r - (r - np.array([frame(np.clip(s, 0, END))[0]] * 15)) * .06 for r in g]); R, C = 6, 15; v = np.vstack([g.reshape(-1, 3), inner.reshape(-1, 3)]); q = R * C; f = []
    for a in range(R - 1):
        for b in range(C - 1): m = a * C + b; f += [(m, m + 1, m + C + 1), (m, m + C + 1, m + C), (q + m, q + m + C + 1, q + m + 1), (q + m, q + m + C, q + m + C + 1)]
    rim = [a * C for a in range(R)] + [(R - 1) * C + b for b in range(1, C)] + [a * C + C - 1 for a in range(R - 2, -1, -1)] + [b for b in range(C - 2, 0, -1)]
    for a, b in zip(rim, rim[1:] + rim[:1]): f += [(a, q + a, q + b), (a, q + b, b)]
    f = np.array(f); c0 = g[2, 7]; n0 = np.cross(v[f[0, 1]] - v[f[0, 0]], v[f[0, 2]] - v[f[0, 0]])
    if n0 @ (g[0, 0] - frame(np.clip(s, 0, END))[0]) < 0: f = f[:, ::-1]
    shade = np.array([.2, .75, 1., 1., .95, .9])[:, None] * (1 - .45 * np.abs(th) ** 3)[None]; col = mix(AMBER, CREAM, shade.reshape(-1)); col[-15:] = lin('7a3a1c')
    put('trim', v, f, np.vstack([col, np.broadcast_to(lin('5a2a18'), col.shape)]), like(hide, v)); s += hs * 1.72

# ---------------------------------------------------------------- wings
def bez(a, b, c, t): t = np.asarray(t, float)[..., None]; return (1 - t) ** 2 * a + 2 * (1 - t) * t * b + t * t * c
def ray(k, t): m, e = FING[k]; return bez(WRI, 2 * m - (WRI + e) / 2, e, t)
def W(**kw):
    """bone stem -> weight array, for the left side"""
    n = len(next(iter(kw.values()))); w = np.zeros((n, len(NAMES)))
    for b, a in kw.items(): w[:, IDX[b + 'L' if b + 'L' in IDX else b]] += a
    return w / w.sum(1, keepdims=True)
for k, r in (('f1', .066), ('f2', .056), ('f3', .054), ('f4', .052)):
    t = np.linspace(0, 1.03, 7); v, f, u = tube([ray(k, x) for x in t], lambda u, r=r: r * (1 - .80 * u) + .012 * np.exp(-((u - .5) / .05) ** 2), 22, 8)
    both('limb', v, f, mix(DARK, AMBER, ease(u * 1.6 - .75)), k)
def leaf(rows, col, w): web(rows, .009, 'film', col, w)
U = np.linspace(0, 1, 15); Vv = np.linspace(.02, 1, 14)
def tint(edge): return mix(mix(FILM, lin('f27a35'), ease(edge * 1.3)), GLOW, ease(edge * 2 - 1))
for a, b, dip in (('f1', 'f2', .24), ('f2', 'f3', .24), ('f3', 'f4', .22)):
    g, c, wa = [], [], []
    for t in Vv:
        tt = t * (1 - dip * np.sin(np.pi * U) * t ** 1.5) * .985; pa, pb = ray(a, tt), ray(b, tt); q = pa + (pb - pa) * U[:, None]; q[:, 1] -= .15 * np.sin(np.pi * U) * t; g.append(q); c.append(tint(np.full(15, t))); wa.append(U)
    u = np.array(wa).reshape(-1); leaf(g, c, W(**{a: 1 - ease(u), b: ease(u) + 1e-6}))
# the big panel behind the arm: body side, arm, fourth finger
ROOT = A(.30, .16, -.92)
def armline(t): t = np.asarray(t, float); return np.where((t < .46)[..., None], SHO + (ELB - SHO) * (t / .46)[..., None], ELB + (WRI - ELB) * ((t - .46) / .54)[..., None])
U2 = np.linspace(0, 1, 21); g, c, ws = [], [], []
END4 = FING['f4'][1]
for t in np.linspace(0, 1, 15):
    top = armline(U2) + A(0, .02, 0); low = bez(ROOT, (ROOT + END4) / 2 + A(-.05, .24, .62), END4, U2); side_in = 1 - ease(U2 / .5)
    q = top + (low - top) * t; f4 = ray('f4', np.array([t * .985]))[0]; q = q + (f4 - (WRI + (END4 - WRI) * t)) * (ease(U2 * 1.3 - .3) ** 2)[:, None]
    q[:, 1] -= .16 * np.sin(np.pi * U2) * np.sin(np.pi * min(1, t * .8)); g.append(q); c.append(tint(np.full(21, t ** 1.15)))
    up, fo = 1 - ease((U2 - .36) / .2), ease((U2 - .36) / .2)
    ws.append(W(wing=(1 - t) * up + 1e-6, fore=(1 - t) * fo + t * .5 * np.sin(np.pi * U2) * .5, f4=t * ease(U2 * 1.25 - .15), spine=t * (1 - ease(U2 / .55)) * .5, hips=t * (1 - ease(U2 / .55)) * .5))
leaf(g, c, np.vstack(ws))
# the small panel in front of the elbow
g, c, ws = [], [], []; FRONT = bez(A(.38, .34, .56), A(1.1, .60, .34), WRI + A(-.02, .02, .05), U2)
for t in np.linspace(0, 1, 6): q = armline(U2) + (FRONT - armline(U2)) * t; g.append(q); c.append(tint(np.full(21, t * .8))); up = 1 - ease((U2 - .36) / .25); ws.append(W(wing=up * (1 - .5 * t * (1 - U2)) + 1e-6, fore=1 - up, chest=.5 * t * (1 - U2) ** 2))
leaf(g, c, np.vstack(ws))

# ---------------------------------------------------------------- eyes: open, shut, screwed up
EYE, ER = hd(.232, .185, .318), r3(.082, .080, .100); LOOK = A(.66, .06, .75); LOOK /= np.linalg.norm(LOOK); SIDE = np.cross(A(0, 1, 0), LOOK); SIDE /= np.linalg.norm(SIDE); UPV = np.cross(LOOK, SIDE)
def orb(c, r, frame3, n=18, squash=None):
    a, b = np.meshgrid(np.linspace(0, np.pi, n // 2 + 1), np.arange(n) / n * 2 * np.pi, indexing='ij'); q = np.stack([np.sin(a) * np.cos(b), np.sin(a) * np.sin(b), np.cos(a)], -1).reshape(-1, 3)
    v = c + (q * r) @ np.array(frame3); f = []
    for i in range(n // 2):
        for j in range(n): k = (j + 1) % n; f += [(i * n + j, (i + 1) * n + j, (i + 1) * n + k), (i * n + j, (i + 1) * n + k, i * n + k)]
    f = np.array(f); return v, f, q
BASIS = (SIDE, UPV, LOOK)
v, f, q = orb(EYE, A(.138, .134, .112), BASIS); d = np.hypot(q[:, 0], q[:, 1]); col = np.where((q[:, 2] > 0)[:, None], mix(lin('fff07a'), lin('ff9a1e'), ease((d - .30) / .55)), INK); both('eye', v, f, col, 'head')
v, f, q = orb(EYE + LOOK * .100, A(.028, .096, .022), BASIS, 12); both('eye', v, f, INK, 'head')
v, f, q = orb(EYE + LOOK * .112 + UPV * .046 + SIDE * -.038, A(.026, .026, .012), BASIS, 10); both('eye', v, f, lin('ffffff'), 'head')
v, f, q = orb(EYE - LOOK * .004, A(.151, .147, .106), BASIS); both('rim', v, f, INK, 'head')
v, f, q = orb(EYE, A(.143, .139, .116), BASIS); both('shut', v, f, mix(RED, HOT, ease(q[:, 1] * .5 + .5)), 'head')
def stroke(group, pts, r):
    p = [EYE + SIDE * x + UPV * y + LOOK * (.116 * np.sqrt(max(.05, 1 - (x / .16) ** 2 - (y / .16) ** 2)) + .008) for x, y in np.array(pts) * 1.22]
    v, f, u = tube(p, lambda u: r * (.35 + .65 * np.sin(np.pi * np.clip(u * .92 + .04, 0, 1))), 10, 8); both(group, v, f, INK, 'head')
stroke('lash', [(-.095, .030), (-.05, -.030), (.0, -.050), (.05, -.030), (.095, .030)], .018)
stroke('wince', [(-.080, .072), (.020, .014), (.082, .000)], .024); stroke('wince', [(-.080, -.066), (.020, -.012), (.082, .000)], .024)

# ---------------------------------------------------------------- mesh, shade, write
if __name__ == '__main__':
    print(f'pieces {time.time() - T0:.1f}s')
    v, n, f = surface(hide, (-2.3, -1.35, -4.45), (2.3, 2.25, 2.75), .0235); print(f'hide {time.time() - T0:.1f}s')
    vj, nj, fj = surface(jaw, hd(-.36, -.34, -.14), hd(.36, .06, .98), .0125)
    def shade(p, nn, solid):
        occ = np.zeros(len(p))
        for d, w in ((.03, .30), (.08, .40), (.18, .30)): occ += w * np.clip((d - np.minimum(hide((p + nn * d).astype(F)), jaw((p + nn * d).astype(F)))) / d, 0, 1.2)
        return np.clip(1 - occ, 0, 1)
    ao = shade(v, n, hide)
    # crimson that burns toward orange below and sinks into maroon along the back, the feet and the tip of the tail
    back = ease(n[:, 1] * 1.3 - .10) * ease((1.9 - np.abs(v[:, 0])) / 1.2); low = ease(-n[:, 1] * .8 + .1)
    col = mix(mix(RED, HOT, low * .6), DARK, back * .92)
    feet = np.maximum(ease((-v[:, 1] - .62) / .45), ease((-v[:, 2] - 2.4) / 1.9)); col = mix(col, DARK, feet * .85)
    hl = (v - HEAD) / HS; face = hl[:, 2] > -.1; face &= v[:, 1] > .9
    col = mix(col, DARK, np.where(face, ease((hl[:, 2] - .55) / .35) * .6, 0))
    bite = face & (n[:, 1] < -.35) & (hl[:, 1] < -.06) & (hl[:, 1] > -.12) & (np.abs(hl[:, 0]) < .19) & (hl[:, 2] > .06) & (hl[:, 2] < .92); col[bite] = MOUTH
    nostril = face & (np.linalg.norm((np.abs(hl[:, :1]) - .108) ** 2 + (hl[:, 1:2] - .165) ** 2 * 1.4 + (hl[:, 2:] - .915) ** 2 * .35, axis=1) < .0011); col[nostril] = MOUTH
    col *= (.42 + .58 * ao)[:, None] ** A(.55, 1, .9)
    aj = shade(vj, nj, jaw); q = (vj - HEAD) / HS; cj = mix(mix(RED, HOT, ease(-nj[:, 1])), DARK, ease((q[:, 2] - .55) / .3) * .5); inside = (nj[:, 1] > .25) & (np.abs(q[:, 0]) < .20); cj[inside] = MOUTH; cj = np.where(inside[:, None], cj, cj * (.45 + .55 * aj)[:, None])
    bones, w = hide.weights(v); full = np.zeros((len(v), len(NAMES))); full[:, [IDX[b] for b in bones]] = w
    meshes = [dict(name='hide', v=v, n=n, f=f, col=col, bones=NAMES, w=full), dict(name='jaw', v=vj, n=nj, f=fj, col=cj, bones=NAMES, w=on('jaw', len(vj)))]
    for k, g in OUT.items(): meshes.append(dict(name=k, bones=NAMES, **{a: np.vstack(g[a]) for a in ('v', 'n', 'f', 'col', 'w')}))
    write_glb(sys.argv[1], meshes, B); print(f'{time.time() - T0:.1f}s')
