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

DST = sys.argv[sys.argv.index("--") + 1]
SIDES = (-1, 1)


class Guardian:
    def __init__(self):
        self.v, self.w, self.f, self.m = [], [], [], []

    def finish(self, name):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.v, [], self.f)
        # Split colours at panel seams without splitting normals along a stripe.
        col = mesh.color_attributes.new("Color", "FLOAT_COLOR", "CORNER")
        for face, accent in zip(mesh.polygons, self.m):
            face.use_smooth = True
            for i in face.loop_indices:
                # R encodes the palette and first visible rank. G/B are elbow and paw weights, independent of the torso.
                weights = self.w[mesh.loops[i].vertex_index]
                col.data[i].color = (float(accent) / 50, weights.get("elbow", 0), weights.get("paw", 0), 1)
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(mesh)
        bm.free()
        mesh.color_attributes.active_color = mesh.color_attributes["Color"]
        mesh.materials.append(bpy.data.materials.get("v") or bpy.data.materials.new("v"))
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(obj)
        tris = sum(len(f) - 2 for f in self.f)
        print("BEAST", name, tris, [round(d, 2) for d in obj.dimensions])
        assert tris <= 20000


# Each face has a constant pigment. Rows 0..4 unlock at ranks 1..5.
BODY, TRIM, INK, GOLD, EYE, IVORY, MOUTH, RUBY, SHADE, LIGHT = range(10)


def rank(level, pigment):
    return (level - 1) * 10 + pigment


def gaze(s, side, at, width, tilt, yaw=0.35, offset=0):
    """Deep socket under the supraorbital ridge, luminous slit and vertical pupil."""
    x, y, z = at

    def lid(dx, dy, dz, w, h, depth, color):
        s.bun(
            (offset + (x + dx * width) * side, y + dy * width, z + dz * width),
            (width * w, width * depth, width * h),
            color,
            0.93,
            (0, -tilt * side, -yaw * side),
            n=10,
        )

    lid(0, 0, 0, 1.1, 0.62, 0.51, INK)
    lid(0.09, 0.33, -0.035, 0.82, 0.38, 0.28, EYE)
    lid(0.14, 0.56, -0.034, 0.105, 0.31, 0.079, INK)


def dragon(s):
    # A deep shoulder and a second rise at the hips, tapering to the tail fin.
    # Short interlocking bands follow the travelling wave with the belly.
    def scales(j, k):
        if 3 <= k < 11:
            return TRIM if j % 4 != 0 else GOLD
        if k in (2, 11):
            return SHADE
        return BODY

    s.sweep(
        [
            (0, -8.33, 0.19, 0.08),
            (0, -7.28, 0.16, 0.244),
            (0, -5.45, -0.098, 0.428),
            (0, -3.51, -0.04, 0.665),
            (0, -1.6, 0.115, 0.64),
            (0, 0.26, -0.075, 0.834),
            (0, 1.43, 0.046, 0.762),
            (0, 2.59, 0.586, 0.627),
            (0, 3.22, 0.667, 0.591),
        ],
        scales,
        28,
        6,
        (1, 0, 0),
        1.11,
    )
    for i in range(11):
        y = 2.44 - i * 0.87
        r = max(0.15, min(0.74, (y + 8.6) * 0.112))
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
    # High brow, long bridge, open jaw. Keep the muzzle on the flight axis.
    s.bun((0, 3.25, 0.78), (0.81, 0.77, 0.77), BODY, 0.77, n=20)
    s.bun((0, 3.92, 0.79), (0.57, 0.68, 0.36), BODY, 0.7, n=16)
    s.bun((0, 4.03, 0.36), (0.525, 0.534, 0.433), MOUTH, 0.8, n=14)
    s.bun((0, 3.885, 0.065), (0.536, 0.72, 0.145), TRIM, 0.73, (-0.16, 0, 0), n=14)
    s.bun((0, 4.311, 0.236), (0.32, 0.25, 0.06), RUBY, 0.9, n=10)
    s.bun((0, 4.436, 0.809), (0.489, 0.244, 0.206), BODY, 0.92, n=16)
    s.sweep([(0, 3.84, 1.13, 0.15), (0, 3.42, 1.47, 0.122), (0, 2.84, 1.92, 0.007)], rank(3, GOLD), 8)
    for d in SIDES:
        s.bun((0.256 * d, 4.631, 0.846), (0.108, 0.044, 0.039), INK, rot=(0.1, -d * 0.54, -d * 0.37), n=10)
        s.sweep(
            [(0.061 * d, 4.623, 0.964, 0.021), (0.264 * d, 4.545, 1.025, 0.074), (0.371 * d, 4.375, 1.089, 0.013)],
            TRIM,
            8,
        )
        s.sweep(
            [(0.149 * d, 3.937, 1.221, 0.026), (0.54 * d, 3.596, 1.567, 0.079), (0.82 * d, 2.858, 1.95, 0.012)],
            rank(4, GOLD),
            8,
        )
        gaze(s, d, (0.577, 3.845, 1.117), 0.252, 0.4, 0.43)
        s.sweep(
            [
                (0.141 * d, 4.04, 1.127, 0.048),
                (0.47 * d, 3.88, 1.36, 0.112),
                (0.828 * d, 3.564, 1.52, 0.076),
                (1.075 * d, 3.045, 1.824, 0.012),
            ],
            TRIM,
            10,
        )
        s.sweep(
            [
                (0.38 * d, 3.12, 1.26, 0.186),
                (0.628 * d, 2.675, 1.74, 0.15),
                (0.948 * d, 2.018, 1.98, 0.116),
                (1.184 * d, 1.472, 2.491, 0.009),
            ],
            GOLD,
            10,
        )
        for j in range(2):
            x, y, z = 0.61 + 0.25 * j, 2.675 - 0.472 * j, 1.68 + 0.226 * j
            s.sweep(
                [
                    (x * d, y, z, 0.11),
                    ((x + 0.31) * d, y - 0.09, z + 0.282, 0.09),
                    ((x + 0.475) * d, y - 0.318, z + 0.595, 0.005),
                ],
                rank(j + 3, GOLD),
                8,
            )
        # Mane swept outwards, alternating lightning-shaped fins and shadow layers.
        for j in range(5):
            z = 1.21 - 0.25 * j
            x = 1.56 - 0.11 * abs(j - 2)
            s.sweep(
                [
                    (0.52 * d, 3.45, z, 0.171),
                    (0.876 * d, 3.016, z + 0.23 - 0.1 * j, 0.221),
                    (x * d, 2.251, z + 0.73 - 0.32 * j, 0.01),
                ],
                rank(j + 1, TRIM if j % 2 == 0 else SHADE),
                10,
            )
        s.sweep(
            [
                (0.39 * d, 4.536, 0.719, 0.055),
                (0.876 * d, 4.427, 0.54, 0.066),
                (1.526 * d, 4.013, 0.287, 0.06),
                (1.87 * d, 3.339, 0.41, 0.041),
                (2.03 * d, 2.836, 0.883, 0.03),
                (1.85 * d, 2.43, 1.328, 0.031),
                (1.62 * d, 2.23, 1.16, 0.006),
            ],
            rank(2, IVORY),
            8,
            4,
        )
        s.sweep(
            [(0.18 * d, 4.125, 0.071, 0.14), (0.28 * d, 3.81, -0.241, 0.106), (0.613 * d, 2.76, -0.556, 0.018)],
            rank(3, TRIM),
            8,
        )
        for j in range(3):
            x = (0.436 - 0.143 * j) * d
            length = 0.421 if j == 0 else 0.19
            s.sweep(
                [(x, 4.49, 0.68, 0.089), (x, 4.606, 0.542, 0.073), (x * 0.94, 4.554, 0.56 - length, 0.009)], IVORY, 8, 2
            )
    for d in SIDES:
        for y, z in ((0.563 + d * 0.249, -0.052), (-3.544 - d * 0.217, -0.039)):
            # Splayed elbows, flexed wrists and three recurved talons on each foot.
            s.sweep(
                [
                    (0.34 * d, y, z + 0.1, 0.37),
                    (0.93 * d, y - 0.215, z - 0.252, 0.371),
                    (1.244 * d, y + 0.176, z - 0.576, 0.292),
                    (1.433 * d, y + 0.649, z - 0.855, 0.226),
                ],
                BODY,
                12,
            )
            s.sweep(
                [
                    (0.61 * d, y + 0.098, z + 0.035, 0.196),
                    (1.012 * d, y - 0.314, z + 0.063, 0.249),
                    (1.314 * d, y - 0.723, z + 0.291, 0.014),
                ],
                rank(2, TRIM),
                10,
            )
            s.bun((1.455 * d, y + 0.771, z - 0.85), (0.372, 0.391, 0.214), BODY, n=12)
            for k in (-1, 0, 1):
                s.sweep(
                    [
                        ((1.436 + k * 0.187) * d, y + 0.852, z - 0.87, 0.123),
                        ((1.448 + k * 0.312) * d, y + 1.126, z - 0.946, 0.112),
                        ((1.452 + k * 0.342) * d, y + 1.265, z - 1.231, 0.007),
                    ],
                    GOLD,
                    8,
                    3,
                )
        for j in range(6):
            y = 1.79 - j * 1.081
            r = 0.715 - 0.047 * j
            z = 0.111 * cos((y + 1.88) * 1.73) + max(0, y - 1.25) * 0.44
            s.sweep(
                [
                    (0.63 * r * d, y, z + 0.13, 0.128),
                    (r * d, y - 0.297, z + 0.194, 0.151),
                    ((r + 0.26) * d, y - 0.738, z + 0.445, 0.008),
                ],
                rank(3, TRIM if j % 2 == 0 else SHADE),
                8,
                2,
            )
        # Streamers spring from the shoulder and sweep back along the flank.
        s.sweep(
            [
                (0.59 * d, 0.856, 0.072, 0.137),
                (0.792 * d, 0.471, 0.226, 0.175),
                (0.886 * d, -0.177, 0.296, 0.121),
                (1.061 * d, -0.735, 0.57, 0.055),
                (1.167 * d, -0.774, 0.807, 0.014),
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
    for j in range(57):
        u = j / 56
        row = []
        for a in circle(28):
            height = sin(a)
            k = j % 8
            taper = max(0.04, min(1, (height + 0.62) * 0.815))
            bend = (0.103 * cos(2 * a) + 0.022 * cos(4 * a)) * sin(pi * u)
            offset = (1 - taper) * max(-1, min(1, (4 - k) / 2)) * min(k, 8 - k, 2) * 0.052
            y = -1.68 + 3.534 * u + bend + offset
            # The rib cage falls below the flank. Keep a visible tuck before the haunch.
            shoulder = max(0, 1 - ((u - 0.78) / 0.32) ** 2)
            hip = max(0, 1 - ((u - 0.17) / 0.21) ** 2)
            taper_end = 0.39 + 0.61 * min(1, sin(pi * u) * 4.5) ** 0.6
            width = (0.599 + 0.228 * shoulder + 0.156 * hip) * taper_end
            depth = (0.668 + 0.293 * shoulder + 0.155 * hip) * taper_end
            row.append((width * power(cos(a), 0.914), y, 1.943 + 0.066 * u - 0.101 * shoulder + depth * height))
        rows.append(row)
    s.surface(rows, lambda j, k: 2 <= j % 8 < 5 and sin(2 * pi * (k + 0.5) / 28) > -0.46)
    s.bun((0, 1.296, 2.024), (0.839, 0.807, 0.869), BODY, n=18)
    skull = len(s.mesh.v)
    # Low ears, broad zygomatic arch, two whisker pads above a dropped jaw.
    s.bun((0, 2.084, 2.011), (0.87, 0.76, 0.738), BODY, 0.81, n=20)
    s.bun((0, 2.73, 1.495), (0.451, 0.373, 0.45), INK, 0.94, n=16)
    s.bun((0, 2.909, 1.454), (0.364, 0.223, 0.345), MOUTH, 0.92, n=12)
    s.bun((0, 2.821, 1.172), (0.365, 0.344, 0.149), BODY, 0.984, n=12)
    s.bun((0, 3.043, 1.269), (0.253, 0.129, 0.061), RUBY, n=10)
    s.bun((0, 2.801, 2.055), (0.22, 0.19, 0.327), BODY, 0.85, n=14)
    for d in SIDES:
        s.bun((0.684 * d, 1.885, 2.599), (0.28, 0.239, 0.331), INK, 0.84, (0, 0.502 * d, 0), n=12)
        s.bun((0.687 * d, 2.027, 2.642), (0.181, 0.144, 0.172), SHADE, 0.92, n=10)
        # Flare the cheek fur and neck ruff, preserving the central mask.
        for j in range(5):
            z = 2.31 - 0.195 * j
            s.sweep(
                [
                    (0.596 * d, 2.32, z, 0.2),
                    (0.863 * d, 1.928, z + 0.11 - 0.092 * j, 0.189),
                    ((1.208 - 0.095 * abs(j - 2)) * d, 1.312, z + 0.253 - 0.15 * j, 0.016),
                ],
                rank(j + 1, BODY if j % 2 == 0 else TRIM),
                8,
            )
        for j in range(3):
            z = 2.164 - 0.227 * j
            s.sweep(
                [
                    (0.41 * d, 2.818, z - 0.13, 0.023),
                    (0.724 * d, 2.566, z, 0.077),
                    (0.89 * d, 2.247, z + 0.12, 0.068),
                    (0.89 * d, 1.861, z + 0.222, 0.007),
                ],
                TRIM,
                8,
                2,
            )
        gaze(s, d, (0.409, 2.744, 2.134), 0.21, 0.344)
        s.sweep(
            [(0.112 * d, 2.881, 2.207, 0.016), (0.365 * d, 2.83, 2.328, 0.069), (0.73 * d, 2.454, 2.427, 0.016)], INK, 8
        )
        s.bun((0.242 * d, 2.89, 1.852), (0.313, 0.269, 0.231), IVORY, n=14)
        s.sweep(
            [(0.309 * d, 3.054, 1.773, 0.104), (0.302 * d, 3.118, 1.583, 0.082), (0.232 * d, 3.051, 1.332, 0.006)],
            IVORY,
            10,
        )
        s.sweep([(0.316 * d, 3.032, 1.219, 0.061), (0.323 * d, 3.095, 1.385, 0.006)], IVORY, 8)
        for j in range(2):
            x = 0.21 + j * 0.092
            s.bun((x * d, 3.153 - 0.022 * j, 1.813 + 0.026 * j), (0.024, 0.016, 0.023), INK, n=6)
            s.sweep(
                [
                    ((0.389 + j * 0.037) * d, 3.044, 1.857 - 0.087 * j, 0.017),
                    (0.831 * d, 3.029, 1.852 - 0.164 * j, 0.012),
                    (1.182 * d, 2.756, 1.944 - 0.344 * j, 0.003),
                ],
                rank(2, IVORY),
                6,
                2,
            )
        s.sweep(
            [
                (0.235 * d, 2.836, 2.06, 0.015),
                (0.484 * d, 2.785, 2.034, 0.042),
                (0.63 * d, 2.69, 1.903, 0.048),
                (0.728 * d, 2.506, 1.786, 0.009),
            ],
            INK,
            8,
        )
        s.sweep([(0.11 * d, 3.135, 1.72, 0.041), (0.1 * d, 3.143, 1.644, 0.004)], IVORY, 6)
        for j in range(2):
            z = 2.436 + 0.139 * j
            s.sweep(
                [
                    (0, 2.868 - 0.131 * j, z - 0.096, 0.064),
                    (0.276 * d, 2.701 - 0.147 * j, z, 0.05),
                    (0.553 * d, 2.476 - 0.17 * j, z + 0.071, 0.006),
                ],
                INK,
                8,
            )
    s.bun((0, 3.097, 1.991), (0.218, 0.117, 0.114), INK, 0.79, n=12)
    s.sweep(
        [(0, 2.92, 2.241, 0.006), (0, 2.643, 2.564, 0.086), (0, 2.086, 2.724, 0.101), (0, 1.53, 2.537, 0.016)], TRIM, 8
    )
    for p in s.mesh.v[skull:]:
        p.z += 0.301
    for d in SIDES:
        # Stripes bend around the shoulder blade and the outside of the thigh.
        for j in range(3):
            y = 1.51 - 0.305 * j
            s.sweep(
                [
                    (0.49 * d, y, 2.597, 0.033),
                    (0.901 * d, y - 0.22, 2.208, 0.11),
                    (1.07 * d, y - 0.323, 1.751, 0.069),
                    (0.98 * d, y - 0.272, 1.43, 0.007),
                ],
                TRIM,
                8,
            )
        s.sweep(
            [
                (0.603 * d, -1.171, 2.31, 0.09),
                (0.919 * d, -1.324, 1.957, 0.116),
                (1.073 * d, -1.108, 1.451, 0.069),
                (0.88 * d, -0.759, 1.233, 0.007),
            ],
            TRIM,
            10,
        )
        for y in (1.063, -1.065):
            fwd = 1 if y > 0 else -1
            # The shoulder rides above the elbow. The hind leg folds in the opposite direction.
            s.bun(
                (0.561 * d, y, 1.765), (0.539, 0.631 if y > 0 else 0.695, 0.919), BODY, 0.94, (fwd * 0.226, 0, 0), n=16
            )
            start = len(s.mesh.v)
            s.sweep(
                [(0.552 * d, y, 1.664, 0.434), (0.685 * d, y - fwd * 0.31, 0.966, 0.342), (0.739 * d, y, 0.301, 0.224)],
                lambda j, k: 6 <= j <= 7,
                14,
                6,
                (1, 0, 0),
            )
            for i in range(start, len(s.mesh.v)):
                t = ((i - start) // 14) / 6
                s.mesh.w[i] = {"elbow": 1 - abs(t - 1), "paw": max(0, t - 1)}
            foot = {"paw": 1}
            s.bun((0.739 * d, y + 0.086, 0.275), (0.356, 0.439, 0.264), BODY, 0.79, n=14, weights=foot)
            for dx in (-0.208, 0, 0.208):
                x = 0.739 * d + dx
                s.bun((x, y + 0.387, 0.184), (0.143, 0.209, 0.155), BODY, n=10, weights=foot)
                s.sweep(
                    [(x, y + 0.468, 0.187, 0.065), (x, y + 0.59, 0.147, 0.049), (x, y + 0.658, 0.044, 0.005)],
                    rank(3, SHADE),
                    6,
                    2,
                    weights=foot,
                )
    tail = len(s.mesh.v)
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
        12,
        4,
    )
    for p in s.mesh.v[tail:]:
        p.z += 0.364
    # Extend the lumbar spine without stretching the face, feet or shoulder joints.
    for p in s.mesh.v:
        p.y -= 0.91 * min(1, max(0, (0.365 - p.y) / 0.782))


def phoenix(s):
    # Peregrine-like keel. The high shoulders meet a deep breast and tucked abdomen.
    s.sweep(
        [
            (0, -1.58, 0.06, 0.183),
            (0, -0.775, 0.088, 0.539),
            (0, 0.06, 0.182, 0.793),
            (0, 0.699, 0.277, 0.818),
            (0, 1.25, 0.512, 0.612),
            (0, 1.643, 0.798, 0.446),
            (0, 1.931, 0.958, 0.347),
        ],
        lambda j, k: SHADE if 4 <= k < 7 else BODY,
        22,
        4,
        (1, 0, 0),
        1.12,
    )
    for d in SIDES:
        # Fan three pairs of coverts across the breast, down to the tip of the keel.
        for j, (y, z) in enumerate(((1.951, 0.563), (1.758, 0.238), (1.398, -0.152))):
            s.sweep(
                [
                    (0.017 * d, y, z - 0.222, 0.032),
                    (0.257 * d, y - 0.108, z - 0.121, 0.131),
                    (0.532 * d, y - 0.337, z + 0.108, 0.163),
                    (0.91 * d, y - 0.84, z + 0.237, 0.016),
                ],
                (TRIM, SHADE, TRIM)[j],
                10,
                3,
                (0, 0, 1),
                0.81,
            )
        s.sweep(
            [(0.296 * d, 0.141, -0.094, 0.236), (0.474 * d, -0.487, -0.327, 0.193), (0.57 * d, -0.871, -0.289, 0.068)],
            SHADE,
            8,
        )
    s.sweep(
        [(0, 1.944, 0.513, 0.041), (0, 1.809, 0.252, 0.113), (0, 1.546, -0.053, 0.072), (0, 1.067, -0.461, 0.007)],
        rank(3, LIGHT),
        8,
        3,
        (1, 0, 0),
        0.62,
    )
    # Hooked upper mandible with a dark cutting edge and a flame diadem.
    s.bun((0, 1.994, 1.003), (0.582, 0.643, 0.501), BODY, 0.8, n=18)
    s.sweep([(0, 2.361, 0.97, 0.236), (0, 2.646, 0.88, 0.165), (0, 2.846, 0.73, 0.021)], INK, 10, 3, (1, 0, 0), 0.6)
    s.sweep(
        [(0, 2.317, 1.115, 0.285), (0, 2.687, 1.029, 0.221), (0, 2.918, 0.842, 0.108), (0, 2.927, 0.611, 0.009)],
        GOLD,
        12,
        4,
        (1, 0, 0),
        0.9,
    )
    for d in SIDES:
        gaze(s, d, (0.387, 2.438, 1.137), 0.184, 0.38, 0.54)
        s.sweep(
            [(0.09 * d, 2.632, 1.192, 0.025), (0.426 * d, 2.455, 1.329, 0.094), (0.742 * d, 1.647, 1.531, 0.012)],
            TRIM,
            8,
        )
        for j in range(3):
            z = 1.211 - 0.19 * j
            s.sweep(
                [
                    (0.34 * d, 2.275, z, 0.093),
                    (0.54 * d, 1.968, z - 0.07, 0.15),
                    ((0.95 + 0.12 * j) * d, 1.016, z + 0.34 - 0.235 * j, 0.005),
                ],
                rank(j + 2, TRIM if j != 1 else SHADE),
                8,
            )
        for j in range(2):
            s.sweep(
                [
                    (0.255 * d, 1.889, 1.355, 0.111),
                    ((0.572 + j * 0.17) * d, 1.32, 1.711 - 0.24 * j, 0.141),
                    ((0.825 + j * 0.427) * d, 0.638, 2.233 - 0.36 * j, 0.012),
                ],
                rank(2 + j * 2, GOLD),
                8,
            )
        for j in range(3):
            z = 0.921 - j * 0.212
            s.sweep(
                [
                    (0.234 * d, 1.933 - j * 0.321, z, 0.096),
                    (0.391 * d, 1.71 - j * 0.338, z - 0.276, 0.13),
                    ((0.67 + j * 0.11) * d, 1.04 - j * 0.358, z - 0.453, 0.024),
                ],
                rank(j + 1, TRIM if j % 2 == 0 else SHADE),
                8,
            )
        s.sweep(
            [(0.09 * d, 2.521, 1.26, 0.03), (0.285 * d, 2.299, 1.555, 0.075), (0.679 * d, 1.947, 1.895, 0.006)],
            rank(4, GOLD),
            8,
        )
        # Narrow luminous edge against the raised wing.
        s.sweep(
            [
                (0.31 * d, 0.63, 0.31, 0.088),
                (1.24 * d, 1.1, 0.513, 0.082),
                (2.42 * d, 1.17, 0.67, 0.069),
                (3.391 * d, 0.873, 0.811, 0.018),
            ],
            rank(5, LIGHT),
            8,
        )
    s.sweep(
        [(0, 2.296, 1.311, 0.173), (0, 1.72, 1.811, 0.162), (0, 0.863, 2.118, 0.156), (0, 0.46, 2.641, 0.006)],
        TRIM,
        12,
        4,
        (1, 0, 0),
        0.833,
    )
    for d in SIDES:
        s.sweep(
            [
                (0.264 * d, 0.272, 0.248, 0.579),
                (1.22 * d, 0.818, 0.507, 0.461),
                (2.36 * d, 0.945, 0.686, 0.319),
                (3.423 * d, 0.73, 0.824, 0.183),
                (4.45 * d, -0.052, 1.33, 0.026),
            ],
            0,
            14,
            4,
            (0, 1, 0),
            0.8,
        )
        for i in range(9):
            t = i / 8
            x = 0.556 + 2.711 * t
            y = 0.445 + 0.511 * sin(t * pi * 0.893)
            z = 0.324 + 0.396 * t
            tipx = 0.87 + 3.904 * t**0.92
            tipy = -1.634 - 0.804 * sin(t * pi) + 0.995 * t**3
            tipz = -0.277 + 0.384 * t + 1.114 * t**4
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
                10,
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
                    lambda j, k: j >= 3,
                    8,
                    3,
                    (d, 0, 0),
                    0.43,
                )
        s.sweep(
            [(0.413 * d, 0.642, -0.303, 0.224), (0.471 * d, 0.197, -0.482, 0.186), (0.62 * d, -0.598, -0.636, 0.027)],
            1,
            10,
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
        s.sweep(
            [(0.302 * d, 1.667, 0.696, 0.12), (0.506 * d, 1.253, 0.707, 0.172), (0.47 * d, 0.694, 0.559, 0.037)], 1, 10
        )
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
    s.sweep(
        [(0, -5.068, 0.499, 0.124), (0, -5.686, 0.663, 0.241), (0, -6.363, 1.101, 0.019)], 0, 12, 4, (1, 0, 0), 0.539
    )
    s.sweep([(0, -5.233, 0.109, 0.063), (0, -5.868, 0.27, 0.232), (0, -6.536, 1.025, 0.029)], 0, 12, 4, (1, 0, 0), 0.59)
    for p in s.mesh.v:
        if p.y > 1:
            p.z += 0.395 * min(1, (p.y - 1) / 0.881)
        p.y += 0.875


def tortoise(s):
    s.bun((0, 0, 0.795), (1.564, 1.851, 0.681), SHADE, 0.792, n=24)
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
        [
            (0.546, 1.445, 1.67),
            (0.617, 1.609, 1.841),
            (0.768, 1.674, 1.93),
            (0.884, 1.636, 1.885),
            (0.925, 1.46, 1.769),
        ],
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
    # Raise the carapace above a heavy plastron, with a stepped gold lip.
    s.stack([(0.654, 1.601, 1.83), (0.699, 1.745, 1.972), (0.775, 1.734, 1.963), (0.813, 1.611, 1.873)], GOLD, 0.81, 32)
    for p in s.mesh.v:
        p.x *= 1.138
        p.y *= 1.135
        p.z = 0.26 + 1.121 * p.z
    for d in SIDES:
        for f in SIDES:
            # Only the four legs get paddle weights. The shell stays rigid under the coil.
            def weight(p):
                return {"paw": min(1, max(0, (1.123 - p.z) / 0.675))}

            s.sweep(
                [
                    (1.034 * d, 1.17 * f, 1.14, 0.46),
                    (1.521 * d, 1.478 * f, 0.909, 0.502),
                    (1.719 * d, 1.771 * f, 0.501, 0.39),
                    (1.785 * d, 1.979 * f, 0.231, 0.341),
                ],
                lambda j, k: TRIM if 5 <= j <= 6 else BODY,
                14,
                4,
                (d, -f, 0),
                0.99,
                weights=weight,
            )
            s.bun((1.746 * d, 1.982 * f, 0.29), (0.474, 0.549, 0.31), BODY, 0.71, n=14, weights={"paw": 1})
            s.bun(
                (1.784 * d, 1.67 * f, 1.013),
                (0.397, 0.543, 0.261),
                SHADE,
                0.71,
                (0.39 * f, 0, -0.42 * d * f),
                n=10,
                weights=weight,
            )
            for k in (-1, 0, 1):
                x = 1.786 + 0.244 * k
                # Mirror the heel position, never the toe direction. Both pairs point along +Y.
                y = 1.982 * f + 0.311 - 0.098 * k
                s.sweep(
                    [
                        (x * d, y, 0.322, 0.117),
                        ((x + 0.076) * d, y + 0.208, 0.239, 0.119),
                        ((x + 0.123) * d, y + 0.358, 0.051, 0.007),
                    ],
                    IVORY,
                    8,
                    2,
                    weights={"paw": 1},
                )
    s.sweep([(0, -1.564, 0.613, 0.253), (0, -1.958, 0.54, 0.135), (0, -2.376, 0.71, 0.024)], 0)
    s.sweep([(0, 1.361, 1.04, 0.646), (0, 2.113, 1.09, 0.548), (0, 2.72, 1.278, 0.513)], BODY, 18)
    head = len(s.mesh.v)
    # The shell armours a broad wedge of a head. Side plates step down to the beak.
    s.bun((0, 2.52, 1.212), (0.722, 0.642, 0.588), BODY, 0.648, n=18)
    s.bun((0, 2.742, 0.959), (0.602, 0.512, 0.256), SHADE, 0.66, n=16)
    s.bun((0, 3.05, 0.993), (0.49, 0.294, 0.119), INK, 0.67, n=12)
    s.bun((0, 3.085, 0.873), (0.443, 0.255, 0.102), TRIM, 0.67, n=12)
    s.sweep(
        [(0, 2.966, 1.184, 0.313), (0, 3.234, 1.134, 0.222), (0, 3.366, 0.939, 0.024)], TRIM, 12, 3, (1, 0, 0), 0.675
    )
    for d in SIDES:
        gaze(s, d, (0.453, 3.026, 1.344), 0.213, 0.339, 0.534)
        s.sweep(
            [
                (0.157 * d, 3.173, 1.431, 0.04),
                (0.482 * d, 3.052, 1.537, 0.085),
                (0.733 * d, 2.503, 1.642, 0.069),
                (0.943 * d, 2.094, 1.784, 0.014),
            ],
            TRIM,
            10,
        )
        for j in range(3):
            s.sweep(
                [
                    (0.59 * d, 2.731, 1.34 - j * 0.17, 0.105),
                    (0.74 * d, 2.439, 1.363 - j * 0.19, 0.137),
                    (0.916 * d, 2.108, 1.377 - j * 0.225, 0.026),
                ],
                rank(j + 2, TRIM if j == 1 else SHADE),
                8,
            )
            x = (1.04 + 0.222 * j) * d
            s.sweep(
                [
                    (x, 1.21 - 0.33 * j, 1.105, 0.192),
                    (x * 1.11, 0.984 - 0.345 * j, 1.481, 0.143),
                    (x * 1.23, 0.592 - 0.347 * j, 1.794 + 0.21 * j, 0.014),
                ],
                rank(3 + j, GOLD),
                10,
            )
        s.bun((0.15 * d, 3.276, 1.179), (0.045, 0.032, 0.037), INK, n=8)
    for p in s.mesh.v[head:]:
        if abs(p.x) > 1:
            p.x *= 1.137
            p.y *= 1.135
            p.z += 0.421
        else:
            p.y += 0.243
            p.z += 0.226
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
    coil = [(x * 1.147, y * 1.136, z + 0.476 if z < 2.7 else z + 0.277, r * 1.135) for x, y, z, r in coil]
    s.sweep(coil, 1, 14, 3)
    # Flared hood, pointed maxilla, forked tongue. Pitch around the atlas.
    start = len(s.mesh.v)
    s.bun((0.33, 1.618, 3.415), (0.491, 0.563, 0.288), TRIM, 0.76, n=18)
    s.bun((0.33, 1.966, 3.345), (0.363, 0.392, 0.196), TRIM, 0.73, n=14)
    s.bun((0.33, 2.103, 3.223), (0.324, 0.247, 0.07), INK, 0.82, n=12)
    s.bun((0.33, 2.034, 3.146), (0.312, 0.277, 0.076), BODY, 0.84, n=12)
    for d in SIDES:
        gaze(s, d, (0.342, 2.038, 3.437), 0.149, 0.326, 0.403, 0.33)
        s.sweep(
            [
                (0.33 + 0.077 * d, 2.243, 3.477, 0.029),
                (0.33 + 0.314 * d, 2.035, 3.564, 0.068),
                (0.33 + 0.534 * d, 1.645, 3.694, 0.018),
            ],
            BODY,
            10,
        )
        s.sweep(
            [
                (0.33 + 0.29 * d, 1.892, 3.393, 0.087),
                (0.33 + 0.48 * d, 1.567, 3.421, 0.112),
                (0.33 + 0.679 * d, 1.305, 3.608, 0.015),
            ],
            rank(4, GOLD),
            8,
        )
        s.sweep([(0.33 + 0.19 * d, 2.226, 3.256, 0.046), (0.33 + 0.175 * d, 2.25, 3.103, 0.007)], IVORY, 8)
        s.sweep(
            [(0.33, 2.201, 3.212, 0.029), (0.33, 2.496, 3.188, 0.022), (0.33 + 0.091 * d, 2.739, 3.205, 0.003)], RUBY, 8
        )
    for v in s.mesh.v[start:]:
        y, z = v.y - 1.58, v.z - 3.43
        v.y, v.z = 1.79 + 0.98 * y + 0.199 * z, 3.707 - 0.199 * y + 0.98 * z


bpy.ops.wm.read_factory_settings(use_empty=True)
for build in (dragon, tiger, phoenix, tortoise):
    guardian = Guardian()
    build(Sculpt(guardian))
    guardian.finish(build.__name__)
bpy.ops.export_scene.gltf(
    filepath=DST,
    export_format="GLB",
    export_animations=False,
    export_yup=True,
    export_texcoords=False,
    export_colors=True,
    export_materials="PLACEHOLDER",
)
