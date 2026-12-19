"""Shared cottage, from the sleeping house to its two repair stages."""
from math import cos, sin
from lazykit import Builder, bpy
from mathutils import Euler, Vector


class Prop(Builder):
    """재질 번호 대신 색(16진수)을 쓴다."""
    def done(self, name):
        me = bpy.data.meshes.new(name)
        me.from_pydata(self.v, [], self.f)
        col = me.color_attributes.new('Color', 'FLOAT_COLOR', 'CORNER')
        for p, hexc in zip(me.polygons, self.m):
            c = [int(hexc[i:i + 2], 16) / 255 for i in (0, 2, 4)]
            c = [x / 12.92 if x < .04045 else ((x + .055) / 1.055) ** 2.4 for x in c]
            p.use_smooth = True
            for li in p.loop_indices:
                col.data[li].color = (*c, 1)
        import bmesh
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me)
        bm.free()
        me.color_attributes.active_color = me.color_attributes['Color']
        me.color_attributes.render_color_index = 0
        me.materials.append(bpy.data.materials.get('v') or bpy.data.materials.new('v'))
        o = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(o)


def sleeping_house(h, name='house'):
    wreck = name == 'houseWreck'
    patch = name == 'housePatch'
    from softmesh import Sculpt, circle, power
    from math import cos, sin

    s = Sculpt(h)
    wall, brick, wood, ink = 'ffe2ac', 'c35d47', '935332', '402536'
    teal, shade, stripe, cream, gold = '3f8f8c', '21636a', '73c2ad', 'fff0bd', 'ffbf3f'

    # The upper wall leans back, leaving room to see the eyelids from the lane.
    s.stack([(0, 2.69, 2.81), (0.14, 2.93, 3.04), (0.48, 3, 3.11), (0.62, 2.95, 3.06)], wood, 0.61, 40)
    s.stack(
        [
            (0.41, 2.75, 2.91),
            (0.69, 2.96, 3.09),
            (1.45, 3.11, 3.22),
            (2.34, 3.06, 3.18),
            (3.26, 2.85, 3.04, -0.09, 0),
            (4.18, 2.61, 2.86, -0.22, 0),
            (4.55, 2.49, 2.77, -0.24, 0),
        ],
        wall,
        0.63,
        48,
    )
    brim = len(h.v)
    # The rolled brim rises above the face.
    rows = []
    for z, rx, ry in [
        (4.03, 2.61, 2.89),
        (3.93, 2.93, 3.22),
        (4.08, 3.12, 3.42),
        (4.23, 3.15, 3.47),
        (4.51, 3.12, 3.45),
        (4.73, 2.97, 3.34),
        (4.79, 2.6, 3.01),
    ]:
        rows.append(
            [
                (-0.25 + rx * power(cos(t), 0.74), ry * power(sin(t), 0.74), z + 0.34 * cos(t) - 0.14 * sin(t))
                for t in circle(48)
            ]
        )
    s.surface(rows, lambda j, k: gold if j == 2 else cream)

    # Fabric droops in one continuous curve. A broad woven stripe runs around the fold.
    rows = []
    for y, z, r, depth, a in [
        (0, 4.29, 3.19, 2.86, 0),
        (0, 4.99, 3.18, 2.84, 0),
        (0, 5.36, 3.01, 2.71, 0),
        (0.035, 5.62, 2.88, 2.56, 0),
        (0.09, 6.03, 2.62, 2.34, 0.025),
        (0.18, 6.57, 2.25, 2.02, 0.056),
        (0.39, 7.07, 1.86, 1.62, 0.126),
        (0.71, 7.51, 1.53, 1.27, 0.225),
        (1.16, 7.73, 1.1, 0.994, 0.537),
        (1.74, 7.8, 0.794, 0.784, 1.02),
        (2.36, 7.75, 0.63, 0.62, 1.75),
        (2.87, 7.47, 0.508, 0.52, 2.25),
        (3.22, 7.04, 0.399, 0.43, 2.63),
        (3.39, 6.68, 0.332, 0.34, 2.87),
        (3.49, 6.13, 0.201, 0.229, 3.05),
    ]:
        rows.append([(-0.31 + depth * cos(t), y + r * sin(t) * cos(a), z - r * sin(t) * sin(a)) for t in circle(48)])
    s.surface(rows, lambda j, k: stripe if j in (2, 12) else teal)
    s.bun((-0.32, 3.49, 5.82), (0.633, 0.604, 0.646), cream, 1, n=24)
    # Crescent appliqué, shaped in the front plane of the cap.
    s.sweep(
        [
            (1.67, -0.18, 6.97, 0.048),
            (1.83, -0.582, 6.8, 0.18),
            (2, -0.663, 6.38, 0.243),
            (2.14, -0.33, 6.051, 0.256),
            (2.17, 0.12, 6.061, 0.19),
            (2.123, 0.431, 6.36, 0.034),
        ],
        gold,
        16,
        4,
    )
    if wreck:
        # Crushed nightcap. Keep the moon and the dangling pompom on the same fold.
        for v in h.v[brim:]:
            fold = max(0, v.z - 4.75)
            v.z -= fold * .32 + v.y * .16 + .14 * sin(v.x * 2 + v.y)
            v.y += fold * .31
        # Jagged chimney stump. The rest has landed in the yard.
        s.stack([(4.3,.58,.55,-1.32,-1.75),(5.7,.53,.51,-1.56,-2.18),
                 (5.82,.55,.54,-1.58,-2.2),(6.25,.51,.50,-1.62,-2.29),
                 (6.26,.35,.34,-1.62,-2.29),(5.78,.31,.3,-1.52,-2.18)],
                lambda j,k: ink if j==4 else cream if j==1 else brick, .54)
        for i,v in enumerate(h.v[-72:-24]):
            v.z += (.14,-.11,.08,-.19,.12,.2)[i%6]
    else:
        # A bent brick flue, with a hollow mouth.
        s.stack(
            [
                (4.54, 0.58, 0.535, -1.32, -1.75),
                (6.33, 0.512, 0.48, -1.46, -2.033),
                (6.98, 0.495, 0.474, -1.34, -2.194),
                (7.36, 0.505, 0.474, -1.29, -2.176),
                (7.414, 0.662, 0.615, -1.29, -2.176),
                (7.826, 0.662, 0.615, -1.29, -2.176),
                (7.9, 0.576, 0.53, -1.29, -2.176),
                (7.91, 0.404, 0.357, -1.29, -2.176),
                (7.43, 0.346, 0.305, -1.29, -2.176),
            ],
            lambda j, k: ink if j == 7 else cream if j in (1, 5, 6) else brick,
            0.54,
        )
    for sign in (-1, 1):
        sleepy_eye(s, sign, wreck)
        # Side portholes with chunky crossed mullions.
        s.bun((-0.54, 3.052 * sign, 2.23), (0.924, 0.207, 0.949), wood, 1, n=20)
        if patch or wreck:
            s.bun((-.54, 3.173*sign, 2.23),(.758,.14,.767),ink,1,n=20)
            for i in (-1,1):
                plank(s, (-.54,sign*(3.37+i*.068),2.23), .68*i, 1.11, sign)
        else:
            s.bun((-0.54, 3.173 * sign, 2.23), (0.758, 0.139, 0.767), gold, 1, n=20)
            s.bun((-0.54, 3.276 * sign, 2.23), (0.092, 0.088, 0.828), wood, 0.62, n=12)
            s.bun((-0.54, 3.276 * sign, 2.23), (0.828, 0.088, 0.092), wood, 0.62, n=12)
        s.bun((-0.54, 3.152 * sign, 1.322), (1.079, 0.264, 0.154), shade, 0.59, n=16)

    yawning_door(s)
    if wreck or patch:
        fixings(s, wreck)
    h.done(name)


def plank(s, center, a, half, side):
    x,y,z = center
    s.bun(center, (half,.072,.18), 'b97440' if a>0 else 'e19a52', .26, (0,a,0), 12)
    for k in (-1,1):
        s.bun((x+cos(a)*half*.76*k, y+side*.08, z-sin(a)*half*.76*k), (.065,.045,.065), '473341', n=8)


def fixings(s, wreck):
    ink, bark, gold = '462736','894632','ffbb45'
    # Exposed masonry under flaked stucco. Coordinates follow the curved facade.
    for sign in (-1,1):
        def wall(y,z):
            return (3.114 - .13*(z-1.5)**2 - .99*(abs(y)/3.08)**3.18, y*sign,z)
        for i,(y,z) in enumerate([(1.42,.75),(2.04,.75),(1.77,1.08),(2.36,1.08),(2.11,1.4)]):
            s.bun(wall(y,z),(.15,.31,.157),('cc694c','ad493f','e0845b')[i%3],.36,(0,0,sign*.24),12)
        if wreck:
            for path in [[(2.04,1.52),(2.38,1.79),(2.25,2.07),(2.69,2.45)],
                         [(2.25,2.07),(2.23,2.25),(1.98,2.48)],
                         [(.45,2.27),(.23,2.65),(.39,2.95),(.1,3.36)]]:
                s.sweep([(*wall(y,z),.061 if i+1<len(path) else .01) for i,(y,z) in enumerate(path)],bark,7,1)
        # Back wall carries the damage even when facing away from the door.
        for i in range(3):
            s.bun((-3.1, sign*(1.1+.32*(i%2)),.79+i*.34),(.12,.46,.163),'cd6748',.35,n=10)
    if wreck:
        # A broken lintel and the diagonal crack down the back wall.
        s.sweep([(-2.94,-.61,3.9,.04),(-3.03,-.29,3.25,.105),(-3.08,-.53,2.69,.065),
                 (-3.135,.16,2.06,.096),(-3.16,-.05,1.76,.07),(-3.14,.58,1.12,.02)],bark,7,1)
        s.sweep([(-3.138,.16,2.06,.085),(-3.14,.83,2.31,.06),(-3.04,1.44,2.17,.018)],bark,7,1)
        # A split in the brim, two splintered rafters and dark lining.
        s.bun((2.07,-1.42,5.22),(.30,.98,.64), '194754',.53,(-.22,.21,-.45),16)
        s.bun((2.22,-1.45,5.27),(.27,.79,.50), '352035',.61,(-.22,.21,-.45),14)
        for i,(y,z,a) in enumerate([(-1.78,5.58,-.58),(-1.19,5.54,.28)]):
            s.bun((2.48,y,z),(.15,.155,.64), 'be7743',.32,(a,.35,0),10)
            s.bun((2.70,y-sin(a)*.57,z+.53),(.146,.15,.055),'ffcc7c',.32,(a,.35,0),10)
        # A plank hanging from one nail across the mouth.
        s.bun((3.53,.32,1.32),(.086,1.05,.185),'c7824a',.32,(.47,0,0),12)
        s.bun((3.64,1.067,1.7),(.05,.079,.079),ink,n=10)
    else:
        # Contrasting darn, stitches and a sticking plaster on one cheek.
        center = Vector((2.04, -1.48, 5.83))
        rot = (-.32, .55, -.38)
        basis = Euler(rot).to_matrix()

        def sew(x, y, z, radii, colour, n=10):
            s.bun(center + basis @ Vector((x, y, z)), radii, colour, .38, rot, n)

        sew(0, 0, 0, (.17, .75, .60), ink, 16)
        sew(.055, 0, 0, (.155, .686, .54), 'ea7550', 16)
        for k in range(5):
            for side in (-1, 1):
                sew(.182, (k-2)*.238, .456*side, (.043, .038, .119), 'fff0c0', 8)
        for k in (-1, 0, 1):
            for side in (-1, 1):
                sew(.181, .60*side, k*.243, (.04, .116, .038), 'fff0c0', 8)
        s.bun((3.13,1.75,2.05),(.11,.54,.175),gold,.44,(-.34,0,.21))
        s.bun((3.22,1.77,2.05),(.064,.177,.167),'fff3cc',.41,(-.34,0,.21))


def sleepy_eye(s, sign, wreck):
    wood, ink = "935332", "402536"
    # Closed scalloped shutters and their gently sagging sills.
    y = sign * 1.446
    s.bun((2.719, y, 3.146), (0.423, 0.962, 0.714), wood, 0.88, (0, -0.234, -0.13 * sign), 24)
    s.bun((2.879, y, 3.19), (0.396, 0.877, 0.595), 'edac63', 0.87, (0, -0.234, -0.13 * sign), 24)
    if wreck:
        for slope in (-1, 1):
            s.sweep([(3.23, y-.49, 3.18-.41*slope, .099), (3.38, y, 3.18, .156),
                     (3.23, y+.49, 3.18+.41*slope, .099)], ink, 10)
        s.bun((2.59,y,3.93),(.15,.56,.106),wood,.8,(.29*sign,0,0))
    else:
        s.sweep(
            [
                (3.035, sign * 0.593, 3.143, 0.087),
                (3.29, sign * 1.014, 2.943, 0.137),
                (3.316, sign * 1.477, 2.906, 0.145),
                (3.194, sign * 1.99, 3.035, 0.134),
                (2.912, sign * 2.407, 3.34, 0.069),
            ],
            ink,
            14,
        )
        s.sweep(
            [(2.475, sign * 0.825, 3.814, 0.085), (2.621, sign * 1.291, 3.927, 0.146), (2.299, sign * 1.955, 3.833, 0.115)],
            wood,
        )
    s.bun((2.883, sign * 1.927, 2.042), (0.156, 0.481, 0.235), 'ef9072', rot=(0, 0, -sign * 0.233))


def yawning_door(s):
    wood, ink, cream, gold = "935332", "402536", "fff0bd", "ffbf3f"
    # A yawn framed by timber, one milk tooth, a tongue-shaped welcome mat.
    s.bun((3.012, 0, 1.257), (0.322, 1.051, 1.257), wood, 0.82, n=28)
    s.bun((3.177, 0, 1.21), (0.294, 0.891, 1.136), ink, 0.83, n=28)
    s.bun((3.415, -0.21, 2.06), (0.133, 0.226, 0.194), cream, 0.53)
    s.bun((3.383, 0.664, 1.207), (0.144, 0.142, 0.152), gold)
    s.bun((3.521, 0, 0.155), (0.802, 1.15, 0.155), 'cc9670', 0.5)
    s.bun((3.668, 0, 0.348), (0.693, 0.669, 0.156), 'df6263', 0.67)
