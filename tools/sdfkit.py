"""Signed distance sculpting: shapes that melt into each other, meshed once and skinned by the shapes they came from."""
import json, os, struct
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from scipy import ndimage
from skimage.measure import marching_cubes

F = np.float32


def rc(a, b, r1, r2):
    """Round cone."""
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


def smin(a, b, k):
    if k <= 0: return np.minimum(a, b)
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k * .25


class Part:
    """ops run in order. Each added shape belongs to one bone, which later gives the skin weights."""
    def __init__(s, soft): s.soft, s.ops = soft, []
    def add(s, f, bone, k=.02): s.ops.append(('+', f, bone, k)); return s
    def pair(s, make, bone, k=.02, sided=False):
        for m, S in ((1, 'L'), (-1, 'R')): s.add(make(m), bone + S if sided else bone, k)
        return s
    def cut(s, f, k=.0): s.ops.append(('-', f, None, k)); return s
    def cuts(s, make, k=.0):
        for m in (1, -1): s.cut(make(m), k)
        return s
    def __call__(s, p):
        p = np.asarray(p, F); d = None
        for op, f, _, k in s.ops:
            e = f(p)
            if op == '+': d = e if d is None else smin(d, e, k)
            else: d = -smin(-d, e, k)
        return d
    def weights(s, p):
        """-> (bone names, one row of weights per point)"""
        p = np.asarray(p, F); bones = list(dict.fromkeys(o[2] for o in s.ops if o[0] == '+'))
        dist = np.full((len(p), len(bones)), 9., F)
        for op, f, bone, _ in s.ops:
            if op == '+': j = bones.index(bone); dist[:, j] = np.minimum(dist[:, j], f(p))
        dist -= dist.min(1, keepdims=True)
        w = np.exp(-dist / s.soft)
        return bones, w / w.sum(1, keepdims=True)
    def normal(s, p, e=.008):
        g = np.stack([s(p + np.eye(3)[i] * e) - s(p - np.eye(3)[i] * e) for i in range(3)], 1)
        return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)


_part = None
def _eval(p): return _part(p)


def surface(part, lo, hi, h, workers=None):
    """Mesh the zero level. Only the cells near the surface are evaluated finely."""
    global _part
    _part = part
    with ProcessPoolExecutor(workers or min(16, os.cpu_count() or 4)) as ex:
        ev = lambda P: np.concatenate(list(ex.map(_eval, np.array_split(P.astype(F), max(1, len(P) // 60000)))))
        c = 4; lo, hi = np.array(lo, float), np.array(hi, float)
        n = np.ceil((hi - lo) / (h * c)).astype(int) + 1
        G = np.stack(np.meshgrid(*[lo[i] + np.arange(n[i]) * h * c for i in range(3)], indexing='ij'), -1).reshape(-1, 3)
        D = ev(G).reshape(n)
        fine = (n - 1) * c + 1
        vol = ndimage.zoom(D, fine / n, order=1, grid_mode=False).astype(F)
        near = ndimage.binary_dilation(np.abs(D) < h * c * 2.2)
        mask = np.zeros(fine, bool)
        for cell in np.argwhere(near):
            a = cell * c; l = np.maximum(a - 2, 0); u = a + 3
            mask[l[0]:u[0], l[1]:u[1], l[2]:u[2]] = True
        vol[mask] = ev(lo + np.argwhere(mask) * h)
        v, f, _, _ = marching_cubes(vol, 0, spacing=(h, h, h)); v = v + lo
        def grad(p, e):
            g = np.stack([ev(p + np.eye(3)[i] * e) - ev(p - np.eye(3)[i] * e) for i in range(3)], 1)
            return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)
        for _ in range(2): v = v - grad(v, h * .4) * np.clip(ev(v), -h, h)[:, None]
        nrm = grad(v, h * .8)
    a, b, d = v[f[:, 0]], v[f[:, 1]], v[f[:, 2]]
    if np.mean(np.einsum('ij,ij->i', np.cross(b - a, d - a), nrm[f[:, 0]])) < 0: f = f[:, ::-1]
    return v, nrm, f


def write_glb(path, meshes, skeleton):
    """meshes: dicts of name, v, n, f, col (0..1 rgb), bones, w. skeleton: name -> (parent, rest position), rest rotations are identity."""
    names = list(skeleton); idx = {n: i for i, n in enumerate(names)}
    blob, views, acc = bytearray(), [], []
    def put(a, typ, comp, target=None, mm=False, norm=False):
        while len(blob) % 4: blob.append(0)
        views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': a.nbytes, **({'target': target} if target else {})}); blob.extend(a.tobytes())
        e = {'bufferView': len(views) - 1, 'componentType': comp, 'count': len(a), 'type': typ, **({'normalized': True} if norm else {})}
        if mm: e['min'], e['max'] = a.min(0).tolist(), a.max(0).tolist()
        acc.append(e); return len(acc) - 1
    out = []
    for m in meshes:
        k = min(4, m['w'].shape[1]); top = np.argsort(-m['w'], 1)[:, :k]; w = np.take_along_axis(m['w'], top, 1); w = w / w.sum(1, keepdims=True)
        J = np.zeros((len(w), 4), np.uint8); W = np.zeros((len(w), 4), F)
        J[:, :k] = np.array([idx[b] for b in m['bones']])[top]; W[:, :k] = w; J[W == 0] = 0
        at = {'POSITION': put(m['v'].astype(F), 'VEC3', 5126, 34962, True), 'NORMAL': put(m['n'].astype(F), 'VEC3', 5126, 34962),
              'COLOR_0': put(np.c_[m['col'], np.ones(len(w))].astype(F), 'VEC4', 5126, 34962), 'JOINTS_0': put(J, 'VEC4', 5121, 34962), 'WEIGHTS_0': put(W, 'VEC4', 5126, 34962)}
        out.append({'name': m['name'], 'primitives': [{'attributes': at, 'indices': put(m['f'].astype(np.uint32).reshape(-1), 'SCALAR', 5125, 34963), 'material': len(out)}]})
        print(m['name'], len(m['v']), 'verts', len(m['f']), 'tris')
    j0 = len(out); nodes = [{'name': m['name'], 'mesh': i, 'skin': 0} for i, m in enumerate(out)]
    for n in names:
        parent, r = skeleton[n]; kids = [j0 + idx[c] for c in names if skeleton[c][0] == n]
        nodes.append({'name': n, 'translation': (np.array(r, float) - (skeleton[parent][1] if parent else 0)).tolist(), **({'children': kids} if kids else {})})
    ibm = np.tile(np.eye(4, dtype=F), (len(names), 1, 1))
    for n in names: ibm[idx[n], 3, :3] = -np.array(skeleton[n][1])
    skin = {'inverseBindMatrices': put(ibm.reshape(-1, 16), 'MAT4', 5126), 'joints': [j0 + i for i in range(len(names))]}
    g = {'asset': {'version': '2.0', 'generator': 'lazy hero sdfkit'}, 'scene': 0, 'scenes': [{'nodes': list(range(j0 + 1))}], 'nodes': nodes, 'meshes': out, 'materials': [{'name': m['name']} for m in out],
         'skins': [skin], 'accessors': acc, 'bufferViews': views}
    blob.extend(b'\0' * (-len(blob) % 4)); g['buffers'] = [{'byteLength': len(blob)}]
    js = json.dumps(g).encode(); js += b' ' * (-len(js) % 4)
    with open(path, 'wb') as fp:
        fp.write(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(blob)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(blob), 0x004E4942) + blob)
