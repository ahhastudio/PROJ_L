# 용사와 같은 그림체의 몬스터와 배경을 빚는다(모두 이 프로젝트의 것. 뼈대만 KayKit CC0).
#   blender -b --factory-startup -P tools/bake-lumpy.py -- <KayKit Characters/gltf 폴더> <bake-faces.py가 그린 폴더> public/assets
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lazykit import *  # noqa: E402,F403
from lazykit import HEAD, HEAD_PROF, OUT, Builder, Skull, body, bpy, clean_rig, draw_face, export, lerp_profile, load, mat, math, ring  # noqa: E402

P = math.pi


def fresh():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    arm, _ = load('Knight')
    for o in list(bpy.data.objects):
        if o is not arm:
            bpy.data.objects.remove(o)
    arm.animation_data_clear()
    for act in list(bpy.data.actions):
        bpy.data.actions.remove(act)
    clean_rig(arm)
    return arm


def noggin(b, sk, n=28):
    b.grid([ring(n, lambda t, i: sk.at(z, t)) for z, _ in HEAD_PROF], HEAD, 0)


def belly(z, k=1.0):
    """배 앞면의 y(bake-lazy 몸과 같은 모양)."""
    prof = [(.36, .27), (.46, .33), (.56, .37), (.68, .385), (.78, .36), (.88, .305), (.98, .245), (1.09, .2), (1.18, .155)]
    return -(lerp_profile(prof, z)[0] + .075 * math.exp(-((z - .64) / .17) ** 2)) * k


# ── 고블린: 출근하기 싫은 회사원. 축 처진 귀, 삐뚤어진 넥타이
arm = fresh()
skin = mat('Skin', '7fb84a')
sk = Skull(1.12, .78)
b = Builder()
noggin(b, sk)
for sg in (1, -1):
    b.horn([((.5 * sg, .02, 1.5), .13), ((.72 * sg, .04, 1.5), .13), ((.95 * sg, .06, 1.4), .08), ((1.1 * sg, .06, 1.24), .008)], HEAD, 0, 12)
b.horn([((0, -.5, 1.5), .06), ((0, -.62, 1.47), .07), ((0, -.7, 1.4), .05), ((0, -.72, 1.35), .01)], HEAD, 0, 10)
for x, l in ((-.06, .22), (.02, .28), (.1, .2)):      # 몇 가닥 안 남은 머리
    b.horn([((x, 0, sk.z(2.08)), .025), ((x * 2, .03, sk.z(2.1) + l * .6), .02), ((x * 4 + .06, .02, sk.z(2.1) + l * .75), .004)], HEAD, 1, 6)
b.build('Head', [skin, mat('Hair', '33501c')], arm)
draw_face(arm, sk, 'goblin')


def tie(b):
    rows = []
    for z, w, x in ((1.16, .03, 0), (1.12, .07, .0), (1.07, .04, .01), (.95, .075, .05), (.78, .11, .1), (.66, .115, .13), (.58, .01, .15)):
        y = belly(z, 1.03) - .015
        rows.append([(x - w, y, z), (x, y - .03, z), (x + w, y, z), (x, y + .03, z)])
    b.grid(rows, {'spine_01': 1}, 5)
    return [mat('Tie', 'd8402f')]


body(arm, '5a6478', '7fb84a', skin, 'eef0ee', tie, seg=40)
export(f'{OUT}/goblin.glb', export_animations=False)

# ── 오크: 앞치마 두른 배불뚝이 아저씨
arm = fresh()
skin = mat('Skin', '95a85a')
sk = Skull(1.1, .8)
b = Builder()
noggin(b, sk)
b.ball((0, -.1, 1.3), (.56, .5, .19), HEAD, 0, 24)           # 주걱턱
for sg in (1, -1):
    b.horn([((.2 * sg, -.5, 1.36), .055), ((.23 * sg, -.585, 1.43), .05), ((.22 * sg, -.6, 1.53), .022)], HEAD, 1, 10)
    b.ball((.58 * sg, .02, 1.52), (.1, .05, .1), HEAD, 0, 12)
b.ball((0, -.51, 1.5), (.085, .06, .065), HEAD, 0, 12)
b.ball((0, .05, sk.z(2.12)), (.11, .11, .1), HEAD, 2, 12)     # 상투
b.horn([((0, .05, sk.z(2.12)), .07), ((.04, .12, sk.z(2.12) + .22), .05), ((.16, .2, sk.z(2.12) + .24), .005)], HEAD, 2, 8)
b.build('Head', [skin, mat('Tusk', 'fff3d6'), mat('Hair', '3a3026')], arm)
draw_face(arm, sk, 'orc')


def apron(b):
    prof = [(.36, .31, .27), (.46, .365, .33), (.56, .395, .37), (.68, .405, .385), (.78, .385, .36), (.88, .35, .305), (.98, .305, .245), (1.09, .262, .2)]

    def row(z, half, k=1.07):
        rx, ry = lerp_profile(prof, max(.36, z))
        oy = -.075 * math.exp(-((z - .64) / .17) ** 2)
        return [(rx * k * math.cos(t), oy + ry * k * math.sin(t), z) for t in (-P / 2 + half * (i / 12 - .5) * 2 for i in range(13))]
    zs = (.27, .36, .46, .56, .68, .78, .86, .92)
    b.grid([row(z, 1.25) for z in zs] + [row(z, .62) for z in (.93, 1.0, 1.07)], {'spine_01': 1}, 5, closed=False)
    b.grid([row(z, .5, 1.12) for z in (.5, .56, .66)], {'spine_01': 1}, 6, closed=False)     # 주머니
    for sg in (1, -1):
        b.horn([((.17 * sg, belly(1.06, 1.1), 1.06), .03), ((.2 * sg, -.16, 1.2), .03), ((.17 * sg, 0, 1.25), .03), ((.15 * sg, .15, 1.18), .03)], {'spine_03': 1}, 5, 8)
    return [mat('Apron', 'f3d9a8'), mat('Pocket', 'd9694a')]


body(arm, '6b4a34', '8a5a3a', skin, '95a85a', apron, seg=40)
export(f'{OUT}/orc.glb', export_animations=False)


# ── 배경: 꼭짓점 색 한 덩어리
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


def sleeping_house(h):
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
        # Closed scalloped shutters and their gently sagging sills.
        y = sign * 1.446
        s.bun((2.719, y, 3.146), (0.423, 0.962, 0.714), wood, 0.88, (0, -0.234, -0.13 * sign), 24)
        s.bun((2.879, y, 3.19), (0.396, 0.877, 0.595), 'edac63', 0.87, (0, -0.234, -0.13 * sign), 24)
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
        # Side portholes with chunky crossed mullions.
        s.bun((-0.54, 3.052 * sign, 2.23), (0.924, 0.207, 0.949), wood, 1, n=20)
        s.bun((-0.54, 3.173 * sign, 2.23), (0.758, 0.139, 0.767), gold, 1, n=20)
        s.bun((-0.54, 3.276 * sign, 2.23), (0.092, 0.088, 0.828), wood, 0.62, n=12)
        s.bun((-0.54, 3.276 * sign, 2.23), (0.828, 0.088, 0.092), wood, 0.62, n=12)
        s.bun((-0.54, 3.152 * sign, 1.322), (1.079, 0.264, 0.154), shade, 0.59, n=16)

    # A yawn framed by timber, one milk tooth, a tongue-shaped welcome mat.
    s.bun((3.012, 0, 1.257), (0.322, 1.051, 1.257), wood, 0.82, n=28)
    s.bun((3.177, 0, 1.21), (0.294, 0.891, 1.136), ink, 0.83, n=28)
    s.bun((3.415, -0.21, 2.06), (0.133, 0.226, 0.194), cream, 0.53)
    s.bun((3.383, 0.664, 1.207), (0.144, 0.142, 0.152), gold)
    s.bun((3.521, 0, 0.155), (0.802, 1.15, 0.155), 'cc9670', 0.5)
    s.bun((3.668, 0, 0.348), (0.693, 0.669, 0.156), 'df6263', 0.67)
    h.done('house')


bpy.ops.wm.read_factory_settings(use_empty=True)
sleeping_house(Prop())
# 브로콜리 나무 둘
for name, tops, hh in (('roundTree', ((0, 0, 3.3, 1.35), (1.05, .2, 2.75, .95), (-1.0, -.1, 2.85, 1.0), (.15, 1.0, 2.8, .95), (.1, -.95, 2.75, .95), (.1, .05, 4.0, .9)), 2.3),
                       ('roundTree2', ((0, 0, 3.0, 1.3), (.85, -.4, 2.6, .9), (-.75, .5, 2.5, .95), (.1, .2, 3.8, .8)), 2.0)):
    t = Prop()
    t.horn([((0, 0, -.1), .62), ((.02, 0, .25), .42), ((.06, .02, 1.0), .36), ((0, 0, hh), .5)], {}, '9a6a45', 12)
    t.horn([((0, 0, 1.1), .2), ((.5, .1, 1.9), .17), ((.8, .2, 2.5), .2)], {}, '9a6a45', 8)
    for i, (x, y, z, r) in enumerate(tops):
        t.ball((x, y, z), (r, r, r * .88), {}, ('6fae5a', '62a052', '7ab861')[i % 3], 14)
    t.done(name)
bpy.ops.export_scene.gltf(filepath=f'{OUT}/lumpy.glb', export_format='GLB', export_animations=False, export_yup=True, export_texcoords=False, export_colors=True, export_materials='PLACEHOLDER')
