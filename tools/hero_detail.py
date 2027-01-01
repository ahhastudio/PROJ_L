"""Costume geometry for the playable party only. Coordinates in the Knight rest pose."""

from math import cos, exp, pi, sin, sqrt, tau
from lazykit import HEAD, SKIN, SLIP, TANK, cap, lerp_profile, mat, mix, ring

RIB, CUFF, CREASE, RIM = range(5, 9)
PELVIS = {'pelvis': 1}


def shade(rgb, k):
    return ''.join(f'{round(int(rgb[i:i+2], 16) * k):02x}' for i in (0, 2, 4))


def clothes(b, prof, torso_w, shorts, seg):
    def surface(t, z, d=0):
        rx, ry = lerp_profile(prof, z)
        return ((rx + d) * sin(t), -(ry + d) * cos(t) - 0.075 * exp(-(((z - 0.64) / 0.17) ** 2)), z)

    def weights(p):
        return torso_w(p.z)

    # Pull two folds into the existing torso, and lift just the front of the undershirt.
    def lift(t):
        return 0.035 * max(0, cos(t)) ** 20

    for i, p in enumerate(b.v):
        t = (i % seg) * tau / seg + pi / 2
        if 0.52 < p.z < 0.58:
            p.z += lift(t) * (0.9 if p.z < 0.54 else 0.5)
            b.w[i] = weights(p)
        if 0.59 < p.z < 0.8:
            p.y -= max(0, cos(t)) ** 2 * sum(0.026 * exp(-(((p.z - z) / 0.021) ** 2)) for z in (0.63, 0.72))

    b.pipe(ring(40, lambda t, i: surface(t, 0.54 + lift(t), 0.004)), 0.026, weights, RIB, loop=True)
    for i in range(24):
        t = i * tau / 24
        b.pipe([surface(t + a, 0.54 + lift(t + a), 0.028) for a in (-0.063, 0.063)], 0.011, weights, TANK, 6)
    b.ball((0, -0.403, 0.536), (0.019, 0.024, 0.014), torso_w(0.536), CREASE, 8)

    # Neck and armhole binding sit on the torso at the same height as their underlying rings.
    for side in (1, -1):
        neck = []
        for i in range(17):
            a = (i / 16 - 0.5) * pi
            z = 1.205 - (0.157 if side == 1 else 0.08) * cos(a)
            x = 0.115 * sin(a)
            rx, ry = lerp_profile(prof, z)
            neck.append((x, -side * ry * sqrt(1 - (x / rx) ** 2), z))
        b.pipe(neck, 0.024, weights, RIB)
        path = []
        for j in range(2):
            for i in range(10):
                z = 0.981 + 0.218 * (i if not j else 9 - i) / 9
                x = 0.254 - (z - 0.98) * 0.22
                rx, ry = lerp_profile(prof, z)
                path.append((x * side, (2 * j - 1) * ry * sqrt(max(0, 1 - (x / rx) ** 2)), z))
        path.extend([surface(side * t, 0.981) for t in (1.88, 1.57, 1.26)])
        b.pipe(path, 0.023, weights, RIB, loop=True)
        b.pipe([surface(side * t, 1.126, 0.008) for t in (0.52, 0.72, 1.04)], 0.018, weights, RIB)

    b.loft(
        [
            ((0, -0.075 * exp(-(((z - 0.64) / 0.17) ** 2)), z), (rx, 0, 0), (0, ry, 0), PELVIS)
            for z, rx, ry in ((0.45, 0.36, 0.33), (0.46, 0.38, 0.35), (0.502, 0.396, 0.37), (0.512, 0.38, 0.35))
        ],
        lambda c: CUFF,
        N=40,
    )
    for sg in (1, -1):
        bow = [
            (sg * x, -0.431 + 0.014 * i / 5, z)
            for i, (x, z) in enumerate(
                [(0, 0.477), (0.065, 0.503), (0.112, 0.497), (0.122, 0.46), (0.086, 0.446), (0, 0.478)]
            )
        ]
        b.pipe(bow, 0.019, PELVIS, TANK)
        b.pipe(
            [(0, -0.43, 0.48), (0.043 * sg, -0.422, 0.418), (0.054 * sg, -0.393, 0.36 + 0.018 * sg)],
            0.018,
            PELVIS,
            TANK,
        )
    b.ball((0, -0.414, 0.478), (0.036, 0.052, 0.032), PELVIS, TANK, 10)
    return [
        mat('Binding', shade('f7f3e8', 0.94)),
        mat('Turnup', shade(shorts, 0.79)),
        mat('Crease', 'b67251'),
        mat('Rubber', 'ab8770'),
    ]


def limb(b, sg, s, arm_w, leg_w):
    x = 0.171 * sg
    thigh, foot, toes, hand = (f'{part}_{s}' for part in ('thigh', 'foot', 'toes', 'hand'))

    def shorts_w(p):
        return mix(thigh, 'pelvis', (p.z - 0.42) / 0.12)

    b.loft(
        [
            ((x, 0, z), (r, 0, 0), (0, r * 1.05, 0), {thigh: 1})
            for z, r in ((0.212, 0.173), (0.21, 0.191), (0.222, 0.202), (0.256, 0.203), (0.266, 0.187))
        ],
        lambda c: CUFF,
        N=28,
    )
    b.pipe(
        [(x + sg * r, 0, z) for r, z in ((0.189, 0.248), (0.192, 0.32), (0.19, 0.405), (0.195, 0.46))],
        0.017,
        shorts_w,
        CUFF,
    )
    if sg > 0:
        # The pocket straddles the seam between the seat and the thigh.
        b.pipe(
            [
                (0.127, 0.292, 0.433),
                (0.145, 0.253, 0.37),
                (0.178, 0.204, 0.317),
                (0.257, 0.185, 0.341),
                (0.285, 0.186, 0.427),
                (0.214, 0.245, 0.44),
            ],
            0.017,
            shorts_w,
            CUFF,
            loop=True,
        )
    b.ball((x, -0.094, 0.191), (0.069, 0.022, 0.028), leg_w(0.191), SKIN, 10)

    strap = {foot: 0.4, toes: 0.6}
    for y in (-0.185, -0.082):
        b.pipe(
            [(x + 0.113 * cos(i * pi / 12), y, 0.055 + 0.088 * sin(i * pi / 12)) for i in range(13)],
            0.021,
            strap,
            SLIP,
        )
    for i in (-1, 0, 1):
        b.ball((x + sg * 0.058 * i, -0.225 + 0.009 * i, 0.075), (0.036, 0.042, 0.031 - i * 0.004), strap, SKIN, 10)
    b.ball((sg * 0.46, 0.078, 1.107), (0.042, 0.024, 0.065), arm_w(0.46), SKIN, 10)
    for i in (-1, 1):
        b.pipe(
            [
                (sg * t, i * 0.022, 1.1 + 0.095 * sqrt(1 - ((t - 0.86) / 0.105) ** 2 - (0.022 / 0.085) ** 2) - 0.005)
                for t in (0.871, 0.898, 0.926, 0.944)
            ],
            0.009,
            {hand: 1},
            CREASE,
            6,
        )
    for i in (-1, 0, 1):
        b.ball((sg * (0.939 - 0.01 * abs(i)), 0.041 * i, 1.144), (0.024, 0.022, 0.022), {hand: 1}, SKIN, 8)


def soft_pipe(b, path, radii, material, n):
    points = [(*p, r) for p, r in zip(path, radii)]
    smooth = [points[0]]
    for a, c in zip(points, points[1:]):
        for t in (0.25, 0.75):
            smooth.append(tuple(x + (y - x) * t for x, y in zip(a, c)))
    smooth.append(points[-1])
    b.pipe([p[:3] for p in smooth], [p[3] for p in smooth], HEAD, material, n)


def bedhead(b, hair):
    """Flattened locks swept off the pillow. The positive Y axis points behind the ears."""
    from mathutils import Vector

    def lock(start, bend, tip, width, depth):
        # A broad root lies inside the cap. Roll the ridge away from the head and curl just the tip.
        a, c, d = map(Vector, (start, bend, tip))
        normal = Vector((c.x, c.y, c.z - 1.58)).normalized()
        across = (d - a).cross(normal).normalized()
        rings = []
        for t, size in ((0, 0.65), (0.26, 1), (0.49, 0.92), (0.72, 0.59), (0.9, 0.23), (1, 0.045)):
            p = a * (1 - t)**2 + c * (2 * t * (1 - t)) + d * t**2
            axis = ((c - a) * (1 - t) + (d - c) * t).normalized()
            out = axis.cross(across).normalized()
            rings.append((p, out.cross(axis) * (width * size), out * (depth * size), HEAD))
        b.loft(rings, lambda _: hair, N=10)

    # Lift the fringe in staggered sweeps, with a low part over the brow.
    lock((-.12, -.20, 1.925), (-.36, -.318, 1.92), (-.515, -.22, 2.09), .135, .073)
    lock((.005, -.19, 1.93), (-.195, -.385, 2.056), (-.367, -.26, 2.192), .15, .088)
    lock((.08, -.19, 1.936), (-.095, -.371, 2.093), (-.032, -.355, 2.283), .147, .078)
    lock((.016, -.16, 1.935), (.208, -.369, 2.069), (.275, -.295, 2.23), .151, .094)
    lock((.16, -.175, 1.887), (.365, -.31, 1.98), (.49, -.168, 2.106), .135, .082)

    # Overlapping sweeps bridge the part, temples and ears. Keep both profiles
    # asymmetric and tuck the tips underneath the existing locks at the back.
    for side in (-1, 1):
        def sweep(start, bend, end, width, depth):
            def mirror(p):
                return (side * p[0], p[1], p[2])
            lock(mirror(start), mirror(bend), mirror(end), width, depth)

        lift = .044 * side
        sweep((.08, -.19, 2.025), (.185, .018, 2.211), (.33, .25, 2.12 + lift), .167, .098)
        sweep((.21, -.24, 1.95), (.45, -.025, 2.135), (.48, .22, 2.01 - lift), .151, .089)
        sweep((.27, -.29, 1.84), (.495, -.185, 1.985), (.553, .23, 1.87 + lift), .144, .08)
        sweep((.33, -.255, 1.84), (.56, -.18, 1.78), (.59, .165, 1.64 - lift), .126, .065)
        sweep((.44, -.16, 1.79), (.60, .03, 1.68), (.59, .31, 1.61 + lift), .112, .073)
        sweep((.38, -.19, 1.81), (.52, -.21, 1.65), (.518, -.145, 1.49 + lift * .33), .091, .05)
        sweep((.49, .04, 1.72), (.595, .11, 1.52), (.51, .23, 1.385), .104, .05)

    # Crown. Keep one stand-up curl and break the regular row of spikes behind it.
    lock((-.26, .11, 1.91), (-.38, .19, 2.14), (-.52, .29, 2.17), .146, .093)
    lock((-.09, .13, 2.00), (-.12, .33, 2.20), (-.03, .4, 2.25), .155, .094)
    lock((.10, .16, 1.99), (.19, .29, 2.15), (.34, .37, 2.2), .119, .083)
    lock((.27, .12, 1.88), (.42, .22, 2.04), (.55, .29, 1.999), .112, .069)

    # Two turned-up ends above one ear, a flattened sweep above the other.
    lock((.20, .15, 1.92), (.54, .22, 1.74), (.73, .22, 1.99), .131, .084)
    lock((.29, .19, 1.80), (.56, .22, 1.54), (.66, .23, 1.73), .109, .064)
    lock((-.25, .12, 1.92), (-.52, .19, 1.78), (-.67, .21, 1.76), .136, .079)
    lock((-.38, .12, 1.76), (-.54, .19, 1.49), (-.62, .23, 1.50), .089, .054)

    # Flatten the roots into the cap and rake the locks diagonally across the back.
    lock((.14, .23, 1.99), (-.15, .46, 1.87), (-.45, .46, 2.01), .144, .067)
    lock((-.08, .24, 2.03), (.08, .49, 1.72), (.50, .44, 1.87), .152, .076)
    lock((.22, .31, 1.87), (.00, .58, 1.58), (-.39, .51, 1.61), .146, .058)
    lock((.07, .36, 1.86), (.21, .50, 1.52), (.54, .37, 1.55), .114, .052)

    # Uneven wisps along the collar.
    lock((.26, .23, 1.66), (.41, .36, 1.33), (.57, .31, 1.41), .101, .055)
    lock((.01, .38, 1.61), (.08, .54, 1.37), (.34, .47, 1.30), .129, .057)
    lock((-.12, .39, 1.62), (-.19, .54, 1.36), (-.04, .50, 1.22), .102, .048)
    lock((-.23, .29, 1.66), (-.32, .48, 1.38), (-.51, .37, 1.35), .102, .056)


def elf_ear(b, sg, inner):
    """The archer's long ear: a plump leaf pointing out, up and back. Its root swallows the round ear of lazykit.head."""
    from mathutils import Vector

    # Passes below the mask band and behind the side lock; the tip bends up.
    a, c, d = (Vector((sg * x, y, z)) for x, y, z in ((0.43, 0.02, 1.455), (0.71, 0.08, 1.485), (0.95, 0.27, 1.735)))
    face = Vector((sg * 0.28, -1, 0.05))  # the broad side looks forward and a little outward

    def rings(profile, lift):
        out = []
        for t, half, thick in profile:
            axis = ((c - a) * (1 - t) + (d - c) * t).normalized()
            normal = (face - axis * face.dot(axis)).normalized()
            p = a * (1 - t) ** 2 + c * (2 * t * (1 - t)) + d * t**2 + normal * lift(t)
            out.append((p, axis.cross(normal) * half, normal * thick, HEAD))
        return out

    # The tip stays round and thick enough to carry the outline.
    b.loft(
        rings(
            (
                (0, 0.1, 0.06),
                (0.13, 0.112, 0.064),
                (0.27, 0.115, 0.062),
                (0.41, 0.106, 0.057),
                (0.55, 0.089, 0.051),
                (0.69, 0.069, 0.045),
                (0.82, 0.05, 0.038),
                (0.92, 0.036, 0.03),
                (0.98, 0.021, 0.019),
                (1, 0.006, 0.006),
            ),
            lambda t: 0,
        ),
        lambda c: 0,
        N=16,
    )
    # Inner ear: a smaller leaf that swells just out of the front.
    b.loft(
        rings(
            (
                (0.2, 0.008, 0.006),
                (0.24, 0.038, 0.018),
                (0.33, 0.062, 0.024),
                (0.45, 0.061, 0.024),
                (0.58, 0.046, 0.02),
                (0.7, 0.028, 0.015),
                (0.79, 0.006, 0.005),
            ),
            lambda t: 0.053 - 0.02 * t,
        ),
        lambda c: inner,
        N=12,
    )


def hairstyle(b, sk, name):
    hair, prop, edge, inner = range(1, 5)
    top = sk.z(2.08)
    for sg in (-1, 1):
        if name == 'archer':
            elf_ear(b, sg, inner)
            continue
        x = 0.536 * sk.wide * sg
        b.ball((x, -0.02, 1.476), (0.041, 0.018, 0.063), HEAD, inner, 12)
        b.ball((x, 0.012, 1.409), (0.047, 0.041, 0.046), HEAD, 0, 10)

    if name == 'sword':
        colors = ('ffffff', 'ffffff')
        cap(b, sk, hair, 1.86, 1.58, 1.28, zig=0.018)
        bedhead(b, hair)
        soft_pipe(
            b,
            [
                (-0.04, -0.04, 2.08),
                (-0.078, -0.08, 2.27),
                (-0.03, -0.096, 2.377),
                (0.065, -0.1, 2.407),
                (0.135, -0.11, 2.365),
            ],
            [0.095, 0.068, 0.049, 0.035, 0.01],
            hair,
            10,
        )

    elif name == 'archer':
        colors = ('f08fb0', 'fff3d6')
        cap(b, sk, hair, 1.9, 1.3, 1.2, zig=0.008)
        b.ball((0.1, 0.12, top + 0.16), (0.2, 0.2, 0.17), HEAD, hair)
        b.pipe(
            [(0.1, 0.12, top + 0.25), (0.2, 0.1, top + 0.4), (0.3, 0.05, top + 0.42)], [0.07, 0.04, 0.008], HEAD, hair
        )
        for i in range(3):
            # Sloping coils intersect the bun at their roots and ends.
            pts = []
            for j in range(29):
                t = tau * j / 28 + i * 2
                z = (i - 1) * 0.088 + 0.06 * (j / 28 - 0.5)
                r = 0.198 * sqrt(1 - (z / 0.17) ** 2) - 0.018 * cos(tau * j / 28)
                pts.append((0.1 + r * cos(t), 0.12 + r * sin(t), top + 0.16 + z))
            b.pipe(pts, 0.032, HEAD, hair)
        b.pipe(
            ring(22, lambda a, i: (0.085 + 0.152 * cos(a), 0.1 + 0.15 * sin(a), top + 0.036)),
            0.038,
            HEAD,
            prop,
            loop=True,
        )
        b.grid(
            [
                ring(48, lambda t, i: sk.at(z, t, k))
                for z, k in ((1.76, 1.05), (1.765, 1.1), (1.83, 1.11), (1.835, 1.05))
            ],
            HEAD,
            prop,
        )
        b.pipe(
            [(-0.496, y, sk.z(z)) for y, z in ((-0.08, 1.74), (0.063, 1.74), (0.063, 1.85), (-0.08, 1.85))],
            0.024,
            HEAD,
            edge,
            loop=True,
        )
        for sg in (-1, 1):
            b.pipe(
                [
                    (0.445 * sg, -0.091, 1.71),
                    (0.483 * sg, -0.147, 1.54),
                    (0.505 * sg, -0.176, 1.44),
                    (0.483 * sg, -0.18, 1.392),
                ],
                [0.062, 0.058, 0.04, 0.009],
                HEAD,
                hair,
            )
            x, z = 0.17 * sg, sk.z(1.8)
            b.ball((x, -0.485, z), (0.165, 0.055, 0.1), HEAD, prop, 18)
            b.pipe(
                ring(24, lambda a, i: (x + 0.148 * cos(a), -0.519, z + 0.082 * sin(a))), 0.03, HEAD, prop, loop=True
            )
            b.pipe(
                [
                    (x + dx, -0.543, z + dz)
                    for dx, dz in ((-0.087, 0.003), (-0.058, 0.025), (-0.014, 0.035), (0.043, 0.032))
                ],
                [0.009, 0.018, 0.017, 0.006],
                HEAD,
                edge,
            )
            b.ball((x + 0.069, -0.538, z + 0.014), (0.015, 0.012, 0.015), HEAD, edge, 8)

    elif name == 'mage':
        colors = ('4f6fd0', 'fff6e0')
        # Keep the two short tufts under each side of the original nightcap.
        for sg in (-1, 1):
            for i in range(2):
                y = -0.08 + 0.18 * i
                b.pipe(
                    [(0.39 * sg, y, 1.863), (0.438 * sg, y, 1.752), (0.53 * sg, y + 0.09, 1.646 + 0.05 * i)],
                    [0.098, 0.081, 0.008],
                    HEAD,
                    hair,
                )
            # A tapered lock in front of the ear, curling back past the cheek.
            soft_pipe(
                b,
                [(sg * x, y, z) for x, y, z in (
                    (0.37, -0.18, 1.83), (0.447, -0.19, 1.66), (0.488, -0.17, 1.49),
                    (0.474, -0.145, 1.32), (0.445, -0.125, 1.19), (0.496, -0.10, 1.09),
                    (0.55, -0.038, 1.055),
                )],
                [0.058, 0.086, 0.082, 0.075, 0.054, 0.033, 0.003],
                hair,
                12,
            )

        # Overlapping ribbons follow the skull, then fall behind the shoulders.
        # The outside locks are shorter so the arms can swing freely.
        for i in range(-4, 5):
            t = i * 0.355
            x, y = sin(t), cos(t)
            tip = 0.71 + 0.016 * i * i + 0.032 * (i % 2)
            rows = []
            for z, rx, ry, back, width, depth in (
                (1.85, 0.36, 0.36, 0.0, 0.095, 0.045),
                (1.73, 0.434, 0.43, 0.0, 0.115, 0.077),
                (1.54, 0.485, 0.48, 0.0, 0.118, 0.085),
                (1.32, 0.492, 0.465, 0.05, 0.119, 0.089),
                (1.14, 0.462, 0.395, 0.16, 0.118, 0.083),
                ((1.12 + tip) / 2, 0.405, 0.294, 0.28, 0.109, 0.07),
                (tip + 0.05, 0.409, 0.256, 0.355, 0.061, 0.048),
                (tip, 0.435, 0.22, 0.44, 0.006, 0.006),
            ):
                rows.append(((rx * x, back + ry * y, z), (width * y, -width * x, 0),
                             (depth * x, depth * y, 0), HEAD))
            b.loft(rows, lambda _: hair, N=12)
        b.grid(
            [
                ring(48, lambda t, i: sk.at(z, t, q))
                for z, q in ((1.8, 1), (1.79, 1.13), (1.87, 1.16), (1.93, 1.1), (1.93, 1))
            ],
            HEAD,
            edge,
        )
        for i in range(23):
            t = i * tau / 23
            b.pipe([sk.at(1.844 + a * 0.16, t + a, 1.158) for a in (-0.072, 0.072)], 0.014, HEAD, hair, 6)
        # Subdivide the floppy crown for a rounded bend.
        crown = [
            (0, 0, 1.935),
            (0.015, 0.01, 2.072),
            (0.106, 0.058, 2.211),
            (0.254, 0.133, 2.301),
            (0.429, 0.186, 2.28),
            (0.55, 0.211, 2.14),
            (0.576, 0.225, 1.914),
            (0.56, 0.213, 1.602),
        ]
        radii = [0.419, 0.375, 0.274, 0.196, 0.151, 0.101, 0.07, 0.045]
        soft_pipe(b, crown, radii, prop, 24)
        b.loft(
            [
                ((-0.19, y, 2.123), (r, 0, 0), (0, 0, r), HEAD)
                for y, r in ((-0.19, 0.112), (-0.331, 0.111), (-0.343, 0.099))
            ],
            lambda c: edge,
            N=4,
        )
        for sg in (-1, 1):
            for sy in (-1, 1):
                b.pipe(
                    [(-0.19 + sg * (0.048 + a), -0.343, 2.123 + sy * (0.048 + a)) for a in (-0.017, 0.017)],
                    0.012,
                    HEAD,
                    prop,
                    6,
                )
        for i in range(9):
            a = i * 2.4
            z = (i - 4) / 4
            r = 0.068 * sqrt(1 - z * z)
            b.ball((0.56 + r * cos(a), 0.213 + r * sin(a), 1.55 + 0.068 * z), (0.069, 0.069, 0.069), HEAD, edge, 10)

    else:
        colors = ('ff8fb4', 'ffd0de')
        cap(b, sk, hair, 1.92, 1.42, 1.3, k=1.09)
        b.ball((0, 0.321, 1.61), (0.46, 0.217, 0.323), HEAD, hair, 18)
        for i in range(-2, 3):
            x = i * 0.117
            b.pipe(
                [
                    (x, -0.215, 2.013),
                    (x - 0.016, -0.383 + 0.014 * i * i, 1.986),
                    (x + 0.018, -0.456 + 0.023 * i * i, 1.933 + 0.014 * (i % 2)),
                ],
                [0.094, 0.083, 0.012],
                HEAD,
                hair,
                10,
            )

        def roll(y, z, half, slope=0):
            def center(x):
                return (x, y, z + x * slope)

            rings = [(-half, 0.088)]
            for i in range(-2, 3):
                x = i * half * 0.36
                rings.extend([(x - 0.025, 0.091), (x - 0.015, 0.106), (x + 0.012, 0.106), (x + 0.024, 0.091)])
            rings.append((half, 0.088))
            b.loft([(center(x), (0, r, 0), (-r * slope, 0, r), HEAD) for x, r in rings], lambda c: prop, N=14)
            for sg in (-1, 1):
                b.loft(
                    [
                        (center(sg * (half + dx)), (0, r, 0), (-r * slope, 0, r), HEAD)
                        for dx, r in ((-0.015, 0.094), (0.014, 0.097), (0.026, 0.075))
                    ],
                    lambda c: edge,
                    N=12,
                )
            b.pipe(
                [(x, y + (0.084 if y > 0 else -0.084), z + x * slope + 0.063) for x in (-half, half)],
                0.021,
                HEAD,
                edge,
            )

        roll(-0.46, sk.z(1.97), 0.19)
        roll(-0.26, top + 0.03, 0.17)
        roll(0.46, 1.735, 0.161, -0.43)
    # The archer's inner ear is large enough to be drawn, so it takes a rosier shade than the others' small ones.
    inner_ear = 'd99074' if name == 'archer' else shade('f0b486', 0.92)
    return [mat('PropA', colors[0]), mat('PropB', colors[1]), mat('InnerEar', inner_ear)]
