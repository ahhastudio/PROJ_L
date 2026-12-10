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


def squircle(a, b, z, n=36, p=4, dx=0.0, dy=0.0):
    out = []
    for k in range(n):
        t = 2 * P * k / n
        c, s = math.cos(t), math.sin(t)
        out.append((dx + a * math.copysign(abs(c) ** (2 / p), c), dy + b * math.copysign(abs(s) ** (2 / p), s), z))
    return out


bpy.ops.wm.read_factory_settings(use_empty=True)
# 집: 졸린 얼굴(문은 하품하는 입, 창은 반쯤 감긴 눈)에 수면 모자 지붕. 문이 +x
h = Prop()
WALL, TRIM, ROOF, CUFF, INK, GLASS, SHUT = 'f3e0bd', 'b98f66', '3f8f8c', 'f7dc8a', '4a2c2a', 'ffe9a0', 'e2b98a'
h.grid([squircle(2.9, 2.7, .0), squircle(3.15, 2.95, .12), squircle(3.15, 2.95, .5), squircle(3.0, 2.8, .55)], {}, TRIM)
h.grid([squircle(2.95 + .28 * math.sin(P * k / 8), 2.75 + .28 * math.sin(P * k / 8), .4 + .48 * k, dy=.04 * k) for k in range(9)], {}, WALL)
h.grid([squircle(a, c, z, p=3.2, dy=.3) for a, c, z in ((2.9, 2.7, 3.75), (3.55, 3.35, 3.7), (3.75, 3.55, 4.0), (3.7, 3.5, 4.35), (3.2, 3.0, 4.5))], {}, CUFF)
h.grid([squircle(a, a * .95, z, p=q, dx=-.1 * i * .3, dy=.3 + dy) for i, (a, z, dy, q) in enumerate(((3.35, 4.3, 0, 3), (3.15, 5.0, .02, 2.6), (2.7, 5.8, .1, 2.3), (2.1, 6.6, .25, 2), (1.5, 7.3, .5, 2), (1.0, 7.85, .95, 2)))], {}, ROOF)
h.horn([((-.45, 1.2, 7.7), 1.05), ((-.5, 1.9, 8.0), .8), ((-.5, 2.8, 7.8), .55), ((-.45, 3.5, 7.1), .38), ((-.4, 3.8, 6.3), .25)], {}, ROOF, 18)
h.ball((-.4, 3.85, 5.95), (.55, .55, .55), {}, CUFF, 18)
for sg in (1, -1):      # 눈 창
    c = (3.1, 1.45 * sg + .1, 3.0)
    h.ball(c, (.28, .72, .72), {}, INK, 24)
    h.ball((c[0] + .08, c[1], c[2]), (.26, .62, .62), {}, GLASS, 24)
    h.grid([[(c[0] + .1 + .36 * math.cos(a) * math.cos(t), c[1] + .7 * math.cos(a) * math.sin(t), c[2] + .02 + .7 * math.sin(a)) for t in (2 * P * k / 24 for k in range(24))] for a in (0, .3, .6, .9, 1.2, 1.5)], {}, SHUT)   # 눈꺼풀 덧문
    h.ball((c[0] + .33, c[1], c[2] - .22), (.06, .17, .17), {}, INK, 14)
    h.horn([((c[0] + .2, c[1] - .6, c[2] - 1.0), .12), ((c[0] + .25, c[1], c[2] - 1.02), .13), ((c[0] + .2, c[1] + .6, c[2] - 1.0), .12)], {}, TRIM, 10)
h.ball((3.12, .1, 1.15), (.22, .95, 1.25), {}, INK, 28)      # 입 문
h.ball((3.2, .1, 1.12), (.2, .8, 1.08), {}, '8a4f2e', 28)
h.ball((3.42, -.38, 1.05), (.09, .09, .09), {}, 'f2c94c', 12)
h.grid([squircle(.6, 1.15, z, p=4, dx=3.6, dy=.1, n=20) for z in (0, .22)] + [squircle(.01, .01, .23, dx=3.6, dy=.1, n=20)], {}, 'b3a596')
h.horn([((-1.3, -1.6, 4.6), .5), ((-1.35, -1.65, 6.6), .45), ((-1.25, -1.7, 7.3), .55), ((-1.25, -1.7, 7.5), .42)], {}, 'a0564a', 12)
h.done('house')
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
