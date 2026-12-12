"""Closed, coloured surfaces. Rows can follow different joints or paint different panels."""

from math import sin, cos, pi, copysign
from mathutils import Vector, Euler


def power(x, e):
    return copysign(abs(x) ** e, x)


def circle(n):
    return [2 * pi * i / n for i in range(n)]


def curve(points, steps):
    """Cardinal spline, without repeating the junctions."""
    pts = [Vector(p) for p in points]
    result = []
    for i, (a, b) in enumerate(zip(pts, pts[1:])):
        u = (b - pts[max(i - 1, 0)]) * 0.5
        v = (pts[min(i + 2, len(pts) - 1)] - a) * 0.5
        for j in range(steps):
            t = j / steps
            result.append(a + (u + ((b - a) * 3 - u * 2 - v + ((a - b) * 2 + u + v) * t) * t) * t)
    return result + pts[-1:]


class Sculpt:
    def __init__(self, mesh, weight=None):
        self.mesh, self.weight = mesh, weight or {}

    def surface(self, rows, color, weights=None, loop=False):
        """Close the ends. Shared rims keep the ink outline continuous across colours."""
        b = self.mesh
        n, count = len(rows[0]), len(rows)
        base = len(b.v)
        w = self.weight if weights is None else weights
        for row in rows:
            for pt in row:
                p = Vector(pt)
                b.v.append(p)
                b.w.append(w(p) if callable(w) else w)

        def face(indices, j, k):
            b.f.append(indices)
            b.m.append(color(j, k) if callable(color) else color)

        for j in range(count if loop else count - 1):
            a, z = base + j * n, base + (j + 1) % count * n
            for k in range(n):
                l = (k + 1) % n
                face([a + k, a + l, z + l, z + k], j, k)
        if not loop:
            face(list(reversed(range(base, base + n))), 0, 0)
            face(list(range(len(b.v) - n, len(b.v))), count - 2, 0)

    def bun(self, center, radii, color, e=0.85, rot=(0, 0, 0), n=16, weights=None):
        """A rounded cushion, from nearly square (e ~ .45) to round (e = 1)."""
        mat = Euler(rot).to_matrix()
        x, y, z = radii
        rows = []
        for j in range(n // 2 + 1):
            a = (2 * j / n - 0.5) * (pi - 0.04)
            r = power(cos(a), e)
            rows.append(
                [
                    Vector(center) + mat @ Vector((x * r * power(cos(t), e), y * r * power(sin(t), e), z * power(sin(a), e)))
                    for t in circle(n)
                ]
            )
        self.surface(rows, color, weights)

    def sweep(self, path, color, n=12, steps=3, axis=None, aspect=1, weights=None):
        """Transport the cross section along the stroke. The first axis sets its width."""
        pts = curve(path, steps)
        rows = []
        for i, q in enumerate(pts):
            ahead, behind = pts[min(len(pts) - 1, i + 1)], pts[max(0, i - 1)]
            d = Vector((ahead - behind)[:3]).normalized()
            if i == 0:
                u = Vector(axis) if axis else d.orthogonal()
            u = (u - d * u.dot(d)).normalized()
            v = d.cross(u) * aspect
            rows.append([Vector(q[:3]) + (cos(t) * u + sin(t) * v) * max(0.002, q.w) for t in circle(n)])
        self.surface(rows, color, weights)

    def stack(self, levels, color, e=0.8, n=24, weights=None):
        """Horizontal rounded rectangles, (height, radii x/y, optional centre x/y)."""
        rows = []
        for z, rx, ry, *offset in levels:
            x, y = offset or (0, 0)
            rows.append([(x + rx * power(cos(t), e), y + ry * power(sin(t), e), z) for t in circle(n)])
        self.surface(rows, color, weights)
