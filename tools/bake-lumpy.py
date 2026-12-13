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
from cottage import Prop, sleeping_house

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
