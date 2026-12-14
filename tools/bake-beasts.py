"""사방신. blender -b --factory-startup -P tools/bake-beasts.py -- public/assets/beasts.glb
Blender +Y is the charge direction. Keep movement zones in sync with src/render/beasts.ts.
"""

import os
import sys
from math import sin, cos, pi
import bpy
import bmesh

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from softmesh import Sculpt, circle, power

DST = sys.argv[sys.argv.index('--') + 1]
SIDES = (-1, 1)


class Guardian:
    def __init__(self):
        self.v, self.w, self.f, self.m = [], [], [], []

    def finish(self, name):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.v, [], self.f)
        # Split colours at panel seams without splitting normals along a stripe.
        col = mesh.color_attributes.new('Color', 'FLOAT_COLOR', 'CORNER')
        for face, accent in zip(mesh.polygons, self.m):
            face.use_smooth = True
            for i in face.loop_indices:
                # R is the painted accent. G/B bind each lower leg to its elbow and paw.
                weights = self.w[mesh.loops[i].vertex_index]
                col.data[i].color = (float(accent), weights.get('elbow', 0), weights.get('paw', 0), 1)
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(mesh)
        bm.free()
        mesh.color_attributes.active_color = mesh.color_attributes['Color']
        mesh.materials.append(bpy.data.materials.get('v') or bpy.data.materials.new('v'))
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(obj)
        tris = sum(len(f) - 2 for f in self.f)
        print('BEAST', name, tris, [round(d, 2) for d in obj.dimensions])
        assert tris <= 20000


def turn(s, first, center, angle, lift=0):
    """Turn a head towards the side camera, keeping its neck seated at the pivot."""
    for p in s.mesh.v[first:]:
        x, y, z = p.x, p.y - center[0], p.z - center[1]
        y, z = y * cos(lift) - z * sin(lift), z * cos(lift) + y * sin(lift)
        p.xyz = (x * cos(angle) + y * sin(angle), center[0] + y * cos(angle) - x * sin(angle), center[1] + z)


def dragon(s):
    # Long, deep keel and a broken wave down the spine. The head stays near y=4.
    s.sweep(
        [
            (0, -8.33, 0.19, 0.064),
            (0, -7.28, 0.16, 0.182),
            (0, -5.45, -0.098, 0.338),
            (0, -3.51, -0.04, 0.443),
            (0, -1.6, 0.115, 0.486),
            (0, 0.26, -0.075, 0.566),
            (0, 1.43, 0.046, 0.518),
            (0, 2.59, 0.586, 0.493),
            (0, 3.22, 0.667, 0.54),
        ],
        lambda j, k: 4 <= k <= 11,
        32,
        6,
        (1, 0, 0),
        1.08,
    )
    for i in range(11):
        y = 2.44 - i * 0.87
        r = max(0.15, min(0.506, (y + 8.6) * 0.083))
        z = 0.111 * cos((y + 1.88) * 1.73) + max(0, y - 1.25) * 0.44
        # Swept-back scallops, each with a short rising tip.
        s.sweep(
            [
                (0, y, z + r * 0.35, r * 0.52),
                (0, y - 0.212, z + r * 1.124, r * 0.469),
                (0, y - 0.613, z + r * 1.568, r * 0.302),
                (0, y - 0.891, z + r * 2.102, 0.013),
            ],
            1,
            10,
            3,
            (1, 0, 0),
            1.32,
        )
    head = len(s.mesh.v)
    s.bun((0, 3.28, 0.785), (0.757, 0.718, 0.681), 0, 0.84, n=24)
    s.bun((0, 3.943, 0.646), (0.645, 0.592, 0.414), 0, 0.7, n=20)
    s.bun((0, 3.878, 0.298), (0.508, 0.566, 0.174), 1, 0.75, n=16)
    s.bun((0, 4.337, 0.766), (0.474, 0.222, 0.245), 1, 0.76, n=16)
    for d in SIDES:
        s.bun((0.238 * d, 4.514, 0.842), (0.091, 0.066, 0.078), 0, n=12)
        s.bun((0.518 * d, 3.765, 1.026), (0.217, 0.145, 0.205), 1, rot=(0, 0.29 * d, -0.55 * d))
        s.bun((0.644 * d, 3.847, 1.036), (0.119, 0.098, 0.141), 0, n=12)
        s.sweep([(0.14 * d, 3.916, 1.116, 0.068), (0.449 * d, 3.746, 1.251, 0.132), (0.79 * d, 3.319, 1.384, 0.032)], 1)
        s.sweep(
            [
                (0.327 * d, 3.122, 1.201, 0.177),
                (0.499 * d, 2.576, 1.672, 0.148),
                (0.682 * d, 1.915, 1.798, 0.11),
                (0.715 * d, 1.44, 2.135, 0.018),
            ],
            1,
            12,
            4,
        )
        s.sweep([(0.501 * d, 2.598, 1.598, 0.106), (0.769 * d, 2.519, 1.863, 0.092), (0.887 * d, 2.316, 2.135, 0.019)], 1)
        for x, z, dx, dz in [
            (0.16, 1.275, 0.108, 0.309),
            (0.521, 1.004, 0.483, 0.429),
            (0.611, 0.71, 0.667, 0.166),
            (0.502, 0.44, 0.553, -0.274),
        ]:
            s.sweep(
                [
                    (d * x, 3.106, z, 0.18),
                    (d * (x + dx * 0.56), 2.661, z + dz * 0.56, 0.211),
                    (d * (x + dx), 1.927, z + dz, 0.015),
                ],
                1,
                12,
                4,
            )
        s.sweep(
            [
                (0.449 * d, 4.307, 0.655, 0.096),
                (0.95 * d, 4.158, 0.534, 0.091),
                (1.42 * d, 3.65, 0.31, 0.081),
                (1.72 * d, 2.999, 0.385, 0.071),
                (1.739 * d, 2.383, 0.612, 0.064),
                (1.492 * d, 1.948, 0.742, 0.054),
                (1.27 * d, 2.024, 0.599, 0.025),
            ],
            1,
            10,
            4,
        )
        # A forked, wind-blown beard frames the chin.
        s.sweep(
            [
                (0.175 * d, 4.046, 0.246, 0.117),
                (0.319 * d, 3.798, -0.039, 0.113),
                (0.461 * d, 3.309, -0.063, 0.087),
                (0.573 * d, 3.096, -0.246, 0.019),
            ],
            1,
        )
        s.sweep([(0.465 * d, 4.175, 0.49, 0.098), (0.49 * d, 4.205, 0.278, 0.071), (0.475 * d, 4.19, 0.112, 0.012)], 1, 8)
    turn(s, head, (3.18, 0.75), 0.567, 0.079)
    for d in SIDES:
        for y, z in ((0.563 + d * 0.249, -0.052), (-3.544 - d * 0.217, -0.039)):
            s.sweep(
                [
                    (0.23 * d, y, z, 0.259),
                    (0.778 * d, y - 0.17, z - 0.262, 0.216),
                    (0.929 * d, y + 0.257, z - 0.586, 0.172),
                    (1.049 * d, y + 0.54, z - 0.683, 0.16),
                ],
                0,
            )
            s.bun((1.02 * d, y + 0.592, z - 0.683), (0.269, 0.266, 0.169), 0, n=12)
            for k in (-1, 0, 1):
                s.sweep(
                    [
                        ((1.02 + k * 0.153) * d, y + 0.685, z - 0.714, 0.094),
                        ((1.02 + k * 0.194) * d, y + 0.854, z - 0.769, 0.074),
                        ((1.02 + k * 0.228) * d, y + 0.996, z - 0.936, 0.014),
                    ],
                    1,
                    8,
                    2,
                )
        # Streamers spring from the shoulder and sweep back along the flank.
        s.sweep(
            [
                (0.424 * d, 0.856, 0.072, 0.137),
                (0.614 * d, 0.471, 0.226, 0.175),
                (0.669 * d, -0.177, 0.296, 0.121),
                (0.814 * d, -0.735, 0.57, 0.055),
                (0.857 * d, -0.774, 0.807, 0.014),
            ],
            1,
            10,
            3,
        )
    for d in (-1, 0, 1):
        s.sweep(
            [
                (0, -7.015, 0.098, 0.105),
                (0.112 * d, -7.681, 0.1 + 0.199 * d, 0.159),
                (0.238 * d, -8.227, 0.305 + 0.436 * d, 0.184),
                (0.329 * d, -8.831 + 0.28 * abs(d), 0.36 + 0.649 * d, 0.148),
                (0.393 * d, -9.47 + 0.58 * abs(d), 0.881 + 0.698 * d, 0.014),
            ],
            1,
            12,
            4,
            (1, 0, 0),
            1.343,
        )
    for p in s.mesh.v:
        # Two smaller bends sit inside the shader's long travelling wave.
        p.z += 0.51 * sin(min(p.y, 2.39) * 1.073 - 1.0)
        p.x += 0.39 * sin(min(p.y, 2.41) * 0.91 - 0.639)
        # Bend the tail away from the solo camera to keep the fin in the frame.
        bend = min(1, max(0, (-p.y - 4.19) / 5.26))
        p.x -= 2.19 * bend * bend
        p.y += 1.72 + 0.68 * bend * bend


def tiger(s):
    # Diagonal stripes follow the back over the shoulders and taper on the flank.
    rows = []
    # Put the colour boundary on a pair of curved rings instead of quantising a
    # diagonal line to a grid. Every stripe narrows to a point under the ribs.
    for j in range(41):
        u = j / 40
        row = []
        for a in circle(36):
            height = sin(a)
            k = j % 8
            taper = max(0.04, min(1, (height + 0.62) * 0.815))
            bend = (0.103 * cos(2 * a) + 0.022 * cos(4 * a)) * sin(pi * u)
            offset = (1 - taper) * max(-1, min(1, (4 - k) / 2)) * min(k, 8 - k, 2) * 0.084
            y = -1.68 + 3.534 * u + bend + offset
            r = (0.551 + 0.115 * cos(2 * pi * u)) * (0.27 + 0.73 * min(1, sin(pi * u) * 4) ** 0.6)
            row.append((r * power(cos(a), 0.9), y, 1.527 + 0.082 * u + r * height))
        rows.append(row)
    s.surface(rows, lambda j, k: 2 <= j % 8 < 6 and sin(2 * pi * (k + 0.5) / 36) > -0.46)
    s.bun((0, 1.344, 1.648), (0.735, 0.667, 0.765), 0, n=20)
    head = len(s.mesh.v)
    s.bun((0, 2.079, 1.987), (0.916, 0.794, 0.78), 0, 0.79, n=24)
    # Dark mask, cheek tufts and a split plush muzzle.
    for d in SIDES:
        s.bun((0.643 * d, 1.867, 2.559), (0.315, 0.235, 0.333), 1, 0.86, (0, 0.416 * d, 0))
        s.bun((0.645 * d, 2.003, 2.586), (0.202, 0.144, 0.206), 0, 0.92, n=14)
        for z, tip in [(2.153, 2.228), (1.862, 1.72)]:
            s.sweep([(0.664 * d, 2.225, z, 0.205), (0.853 * d, 1.9, z, 0.196), (1.055 * d, 1.544, tip, 0.027)], 0)
        for z in (1.878, 2.196):
            s.sweep(
                [(0.724 * d, 2.484, z, 0.023), (0.903 * d, 2.19, z + 0.066, 0.091), (0.841 * d, 1.792, z + 0.208, 0.052)],
                1,
                10,
                3,
            )
        s.bun((0.455 * d, 2.751, 2.068), (0.152, 0.129, 0.173), 1, rot=(0, 0.21 * d, -0.393 * d))
        s.bun((0.453 * d, 2.874, 2.13), (0.043, 0.024, 0.043), 0, n=10)
        s.sweep([(0.176 * d, 2.856, 2.167, 0.045), (0.38 * d, 2.785, 2.274, 0.078), (0.668 * d, 2.537, 2.363, 0.038)], 1, 10)
        s.bun((0.23 * d, 2.794, 1.786), (0.32, 0.276, 0.251), 0, n=16)
        s.sweep([(0.257 * d, 2.982, 1.714, 0.092), (0.248 * d, 2.979, 1.493, 0.076), (0.203 * d, 2.948, 1.344, 0.017)], 0, 10)
    s.bun((0, 2.752, 1.49), (0.41, 0.219, 0.284), 1)
    s.bun((0, 2.764, 1.246), (0.373, 0.234, 0.122), 0)
    s.bun((0, 3.036, 1.902), (0.179, 0.113, 0.108), 1, 0.74)
    for x in (-0.29, 0, 0.29):
        s.sweep(
            [
                (x * 0.716, 2.798 - abs(x) * 0.23, 2.365, 0.018),
                (x, 2.542, 2.597 - abs(x) * 0.18, 0.102),
                (x * 1.22, 1.997, 2.746 - abs(x) * 0.192, 0.119),
                (x, 1.471, 2.545 - abs(x) * 0.18, 0.042),
            ],
            1,
            10,
        )
    turn(s, head, (1.92, 1.98), 0.542, 0.053)
    for d in SIDES:
        # Flame-shaped shoulder and haunch markings, visible in the chase view.
        s.sweep(
            [
                (0.573 * d, 1.514, 1.379, 0.217),
                (0.798 * d, 1.082, 1.746, 0.257),
                (0.963 * d, 0.544, 1.971, 0.163),
                (1.029 * d, 0.236, 2.308, 0.012),
            ],
            0,
            14,
            4,
        )
        s.sweep(
            [
                (0.72 * d, 1.439, 1.627, 0.045),
                (0.939 * d, 1.032, 1.801, 0.107),
                (1.018 * d, 0.589, 1.983, 0.054),
                (1.025 * d, 0.304, 2.225, 0.013),
            ],
            1,
            10,
        )
        s.sweep([(0.834 * d, 1.112, 1.398, 0.048), (0.921 * d, 0.906, 1.548, 0.074), (0.931 * d, 0.591, 1.679, 0.01)], 1, 10)
        s.sweep(
            [
                (0.484 * d, -1.439, 1.895, 0.067),
                (0.781 * d, -1.298, 1.587, 0.119),
                (0.886 * d, -0.974, 1.327, 0.086),
                (0.806 * d, -0.791, 1.108, 0.018),
            ],
            1,
        )
        for y in (1.1, -1.036):
            fwd = 1 if y > 0 else -1
            # Neutral stance. Move each ring as a unit to keep the wrist round.
            s.bun((0.463 * d, y, 1.258), (0.426, 0.521, 0.581), 0, n=16)
            start = len(s.mesh.v)
            s.sweep(
                [
                    (0.465 * d, y, 1.314, 0.348),
                    (0.573 * d, y - fwd * .235, .79, .272),
                    (0.61 * d, y, .292, .19),
                ],
                lambda j, k: 5 <= j <= 6,
                16, 6, (1, 0, 0),
            )
            for i in range(start, len(s.mesh.v)):
                t = ((i - start) // 16) / 6
                s.mesh.w[i] = {'elbow': 1 - abs(t - 1), 'paw': max(0, t - 1)}
            foot = {'paw': 1}
            s.bun((0.604 * d, y + .065, .268), (.309, .388, .25), 0, .72, n=16, weights=foot)
            for dx in (-.154, 0, .154):
                s.bun((.605 * d + dx, y + .324, .188), (.13, .177, .155), 0, n=10, weights=foot)
    s.sweep(
        [
            (0, -1.368, 1.563, 0.214),
            (0, -2.318, 1.649, 0.167),
            (0.102, -2.958, 2.082, 0.155),
            (0.302, -3.091, 2.641, 0.164),
            (0.524, -2.852, 2.948, 0.164),
            (0.553, -2.491, 2.988, 0.165),
            (0.465, -2.262, 2.833, 0.131),
            (0.421, -2.224, 2.715, 0.03),
        ],
        lambda j, k: j % 6 < 3 or j >= 23,
        16,
        5,
    )


def phoenix(s):
    # Layer cupped vanes over a continuous raised leading edge.
    s.sweep(
        [
            (0, -1.37, 0, 0.178),
            (0, -0.486, 0.029, 0.453),
            (0, 0.483, 0.1, 0.579),
            (0, 1.063, 0.263, 0.436),
            (0, 1.535, 0.722, 0.321),
            (0, 1.916, 0.94, 0.346),
        ],
        lambda j, k: 3 <= k <= 8,
        24,
        5,
        (1, 0, 0),
    )
    head = len(s.mesh.v)
    s.bun((0, 1.992, 1.011), (0.515, 0.553, 0.496), 0, 0.9, n=20)
    s.sweep([(0, 2.293, 1.016, 0.28), (0, 2.576, 0.966, 0.206), (0, 2.799, 0.752, 0.035)], 1, 16, 4, (1, 0, 0), 0.71)
    for d in SIDES:
        s.bun((0.353 * d, 2.314, 1.114), (0.146, 0.106, 0.156), 1, rot=(0, 0.33 * d, -0.68 * d))
        s.bun((0.406 * d, 2.377, 1.12), (0.074, 0.064, 0.099), 0, n=12)
        s.sweep([(0.151 * d, 2.45, 1.19, 0.038), (0.426 * d, 2.212, 1.295, 0.1), (0.582 * d, 1.802, 1.441, 0.022)], 1)
        s.sweep(
            [(0.317 * d, 1.808, 1.368, 0.119), (0.517 * d, 1.381, 1.642, 0.161), (0.698 * d, 0.705, 1.864, 0.026)], 1, 12, 4
        )
    s.sweep(
        [(0, 2, 1.316, 0.203), (0, 1.592, 1.752, 0.202), (0, 0.962, 2.012, 0.136), (0, 0.599, 2.336, 0.019)],
        1,
        14,
        4,
        (1, 0, 0),
        0.883,
    )
    turn(s, head, (1.734, 0.875), 0.365, 0.107)
    for d in SIDES:
        s.sweep(
            [
                (0.197 * d, 0.234, 0.096, 0.341),
                (1.25 * d, 0.818, 0.465, 0.316),
                (2.36 * d, 0.945, 0.652, 0.241),
                (3.423 * d, 0.73, 0.777, 0.147),
                (4.45 * d, -0.052, 1.33, 0.026),
            ],
            0,
            16,
            5,
            (0, 1, 0),
            0.8,
        )
        for i in range(9):
            t = i / 8
            x = 0.446 + 2.731 * t
            y = 0.445 + 0.511 * sin(t * pi * 0.893)
            z = 0.16 + 0.528 * t
            tipx = 0.87 + 3.904 * t**0.92
            tipy = -1.634 - 0.804 * sin(t * pi) + 0.995 * t**3
            tipz = -0.116 + 0.44 * t + 0.901 * t**4
            mid = (x + tipx) * 0.5
            s.sweep(
                [
                    (x * d, y, z, 0.255),
                    ((x + 0.171) * d, y - 0.422, z + 0.056, 0.342),
                    ((mid + 0.041) * d, (y + tipy) * 0.5, (z + tipz) * 0.5 + 0.029, 0.33),
                    ((tipx - 0.279 * t) * d, tipy + 0.465, tipz - 0.173 * t, 0.218),
                    (tipx * d, tipy, tipz, 0.013),
                ],
                lambda j, k: j >= 7 - i % 2,
                12,
                3,
                (d, 0, 0),
                0.373,
            )
            if i < 8:
                s.sweep(
                    [
                        (x * d, y, z + 0.093, 0.266),
                        ((x + 0.292) * d, y - 0.326, z + 0.201, 0.31),
                        ((x + 0.387) * d, y - 1.129 + 0.45 * t, z + 0.114, 0.027),
                    ],
                    lambda j, k: j >= 4,
                    10,
                    4,
                    (d, 0, 0),
                    0.43,
                )
        s.sweep(
            [(0.292 * d, 0.661, -0.221, 0.152), (0.302 * d, 0.109, -0.453, 0.112), (0.381 * d, -0.369, -0.48, 0.039)], 1, 10
        )
        # The outer plumes sweep back up. Leave air between the long flame tips.
        s.sweep(
            [
                (0.145 * d, -0.59, 0.012, 0.221),
                (0.642 * d, -1.919, -0.08, 0.218),
                (1.336 * d, -3.081, -0.23, 0.18),
                (1.848 * d, -4.192, -0.016, 0.263),
                (1.85 * d, -4.966, 0.468, 0.373),
                (1.522 * d, -5.441, 0.983, 0.246),
                (1.077 * d, -5.69, 1.394, 0.017),
            ],
            lambda j, k: j >= 15,
            14,
            4,
            (d, 0, 0),
            0.53,
        )
        s.sweep(
            [(1.718 * d, -4.367, 0.233, 0.115), (1.882 * d, -4.858, 0.58, 0.159), (1.575 * d, -5.371, 1.009, 0.016)],
            0,
            10,
            3,
            (d, 0, 0),
            0.689,
        )
        s.sweep(
            [
                (0.259 * d, -0.756, 0.106, 0.098),
                (0.906 * d, -1.681, 0.112, 0.124),
                (1.59 * d, -2.795, 0.247, 0.123),
                (2.214 * d, -3.686, 0.761, 0.123),
                (2.427 * d, -3.967, 1.319, 0.016),
            ],
            1,
            10,
            4,
        )
        s.sweep(
            [(1.85 * d, -4.539, 0.011, 0.044), (1.834 * d, -5.108, 0.445, 0.196), (1.501 * d, -5.571, 0.953, 0.015)],
            0,
            10,
            3,
            (d, 0, 0),
            0.7,
        )
        # Gold neck ruff and paired swept cheek feathers.
        s.sweep([(0.302 * d, 1.667, 0.696, 0.12), (0.506 * d, 1.253, 0.707, 0.172), (0.47 * d, 0.694, 0.559, 0.037)], 1, 10)
    s.sweep(
        [
            (0, -0.82, 0.083, 0.252),
            (0, -1.864, 0.115, 0.283),
            (0, -3.186, 0.317, 0.236),
            (0, -4.594, 0.196, 0.26),
            (0, -5.44, 0.272, 0.44),
            (0, -6.197, 0.805, 0.374),
            (0, -6.846, 1.663, 0.009),
        ],
        lambda j, k: j >= 16,
        16,
        5,
        (1, 0, 0),
        0.518,
    )
    s.sweep([(0, -5.068, 0.499, 0.124), (0, -5.686, 0.663, 0.241), (0, -6.363, 1.101, 0.019)], 0, 12, 4, (1, 0, 0), 0.539)
    s.sweep([(0, -5.233, 0.109, 0.063), (0, -5.868, 0.27, 0.232), (0, -6.536, 1.025, 0.029)], 0, 12, 4, (1, 0, 0), 0.59)
    for p in s.mesh.v:
        if p.y > 1:
            p.z += 0.395 * min(1, (p.y - 1) / 0.881)
        p.y += 0.875


def tortoise(s):
    s.bun((0, 0, 0.703), (1.543, 1.794, 0.596), 0, 0.792, n=24)
    s.stack(
        [
            (0.716, 1.396, 1.69),
            (0.798, 1.53, 1.767),
            (1.101, 1.445, 1.628),
            (1.45, 1.257, 1.412),
            (1.738, 0.937, 1.046),
            (1.904, 0.487, 0.588),
            (1.91, 0.053, 0.058),
        ],
        0,
        0.84,
        36,
    )
    s.stack(
        [(0.546, 1.445, 1.67), (0.617, 1.609, 1.841), (0.768, 1.674, 1.93), (0.884, 1.636, 1.885), (0.925, 1.46, 1.769)],
        1,
        0.86,
        36,
    )
    for i in range(7):
        a = i * pi / 3
        cx, cy = (0.939 * cos(a), 1.063 * sin(a)) if i else (0, 0)
        rows = []
        for r, h in [(0.556, -0.178), (0.566, 0.059), (0.481, 0.118), (0.397, 0.137), (0.129, 0.164)]:
            row = []
            for j in range(12):
                v = j * pi / 6 + pi / 6
                size = r * (0.866 if j % 2 else 1)
                x, y = cx + size * cos(v), cy + size * sin(v) * 1.13
                z = 0.839 + 1.137 * max(0.001, 1 - (x / 1.668) ** 2 - (y / 1.894) ** 2) ** 0.5
                row.append((x, y, z + h))
            rows.append(row)
        s.surface(rows, lambda j, k: j == 1)
    for d in SIDES:
        for f in SIDES:
            s.sweep(
                [
                    (0.94 * d, 1.032 * f, 0.564, 0.343),
                    (1.386 * d, 1.328 * f, 0.364, 0.388),
                    (1.667 * d, 1.602 * f, 0.091, 0.366),
                    (1.789 * d, 1.896 * f, 0.024, 0.131),
                ],
                0,
                14,
                4,
                (d, -f, 0),
                0.846,
            )
            for dx in (-0.128, 0.128):
                s.bun(((1.738 + dx) * d, (1.866 - dx) * f, 0.009), (0.102, 0.181, 0.126), 1, rot=(0, 0, -0.609 * d * f), n=10)
    s.sweep([(0, -1.564, 0.613, 0.253), (0, -1.958, 0.54, 0.135), (0, -2.376, 0.71, 0.024)], 0)
    s.sweep([(0, 1.234, 0.731, 0.47), (0, 1.956, 0.81, 0.344), (0, 2.438, 1.12, 0.432)], 0, 18)
    head = len(s.mesh.v)
    s.bun((0, 2.539, 1.176), (0.655, 0.613, 0.559), 0, 0.779, n=22)
    s.bun((0, 2.722, 0.992), (0.552, 0.506, 0.282), 1, 0.78, n=18)
    for d in SIDES:
        s.bun((0.463 * d, 2.883, 1.337), (0.184, 0.139, 0.192), 1, rot=(0, 0, -0.706 * d))
        s.bun((0.56 * d, 2.954, 1.349), (0.092, 0.085, 0.118), 0, n=12)
        s.sweep([(0.141 * d, 3.102, 1.39, 0.03), (0.421 * d, 2.878, 1.541, 0.094), (0.597 * d, 2.546, 1.49, 0.016)], 1, 10)
        s.bun((0.145 * d, 3.209, 1.044), (0.052, 0.036, 0.046), 0, n=10)
    turn(s, head, (2.223, 1.023), 0.603, 0.457)
    # The snake draws a loop around the sky, then looks down at its partner.
    # The main coil stays below the sway threshold. A second loop at the rump
    # reads clearly from behind even when the head is silhouetted over the shell.
    coil = [
        (0.218, -1.81, 1.644, 0.035),
        (0.746, -1.706, 1.934, 0.094),
        (0.893, -1.575, 2.302, 0.125),
        (0.621, -1.56, 2.469, 0.143),
        (0.167, -1.762, 2.245, 0.166),
        (-0.205, -1.914, 1.725, 0.172),
    ]
    for i in range(34):
        u = i / 33
        a = -pi / 2 - 2 * pi * u - 0.202
        r = 1.621 - 0.321 * sin(pi * u)
        coil.append((r * cos(a), 1.114 * r * sin(a), 1.215 + 0.205 * sin(2 * a + 0.3), 0.171 + 0.055 * u))
    coil.extend(
        [
            (-0.767, -1.446, 1.67, 0.228),
            (-0.774, -1.513, 2.41, 0.206),
            (-0.829, -1.161, 3.212, 0.205),
            (-0.588, -0.521, 3.813, 0.196),
            (-0.104, 0.304, 4.021, 0.198),
            (0.303, 1.008, 3.869, 0.234),
            (0.327, 1.466, 3.521, 0.247),
            (0.345, 1.657, 3.315, 0.151),
        ]
    )
    s.sweep(coil, 1, 14, 3)
    head = len(s.mesh.v)
    s.bun((0.33, 1.638, 3.393), (0.456, 0.561, 0.351), 1, 0.76, n=20)
    for d in SIDES:
        s.bun((0.33 + 0.363 * d, 1.919, 3.461), (0.127, 0.12, 0.149), 0, n=14)
        s.bun((0.33 + 0.424 * d, 2.004, 3.502), (0.043, 0.041, 0.045), 1, n=10)
        s.sweep(
            [
                (0.33 + 0.119 * d, 2.113, 3.575, 0.044),
                (0.33 + 0.345 * d, 1.922, 3.616, 0.066),
                (0.33 + 0.448 * d, 1.644, 3.637, 0.012),
            ],
            0,
            10,
        )
        s.sweep([(0.33, 2.116, 3.31, 0.047), (0.33, 2.353, 3.295, 0.047), (0.33 + 0.131 * d, 2.509, 3.227, 0.015)], 1, 8)
    turn(s, head, (1.52, 3.508), 0.488, -0.531)


bpy.ops.wm.read_factory_settings(use_empty=True)
for build in (dragon, tiger, phoenix, tortoise):
    guardian = Guardian()
    build(Sculpt(guardian))
    guardian.finish(build.__name__)
bpy.ops.export_scene.gltf(
    filepath=DST,
    export_format='GLB',
    export_animations=False,
    export_yup=True,
    export_texcoords=False,
    export_colors=True,
    export_materials='PLACEHOLDER',
)
