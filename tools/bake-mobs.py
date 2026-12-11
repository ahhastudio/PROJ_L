# 나머지 몬스터를 용사와 같은 그림체로 빚고(뼈대만 KayKit CC0), 습격 떼에 쓰는 가벼운 몸 mobs.glb를 굽는다.
#   blender -b --factory-startup -P tools/bake-mobs.py -- <KayKit Characters/gltf 폴더> <bake-faces.py가 그린 폴더> public/assets
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lazykit import *  # noqa: E402,F403
from lazykit import HEAD, HEAD_PROF, OUT, Builder, Skull, Vector, bmesh, body, bpy, cap, clean_rig, draw_face, export, lerp_profile, load, mat, math, ring  # noqa: E402
import json  # noqa: E402

P = math.pi
BACK = {'spine_03': 1}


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


PROF = [(.36, .31, .27), (.46, .365, .33), (.56, .395, .37), (.68, .405, .385), (.78, .385, .36), (.88, .35, .305), (.98, .305, .245), (1.09, .262, .2), (1.18, .2, .155)]


def skin_at(z, t, k=1.05):
    """몸통 겉면의 점(앞 = -pi/2)."""
    rx, ry = lerp_profile(PROF, z)
    return (rx * k * math.cos(t), -.075 * math.exp(-((z - .64) / .17) ** 2) + ry * k * math.sin(t), z)


def band(b, z0, z1, m, k=1.06, n=28):
    b.grid([ring(n, lambda t, i: skin_at(z, t, kk)) for z, kk in ((z0, k - .05), (z0, k), (z1, k), (z1, k - .05))], {'pelvis': 1}, m)


def patch(b, pts, m, w=BACK, k=1.07):
    """배 앞면에 붙이는 조각: (x각, z) 줄들."""
    b.grid([[skin_at(z, -P / 2 + t, k) for t, z in row] for row in pts], w, m, closed=False)


def sheet(b, rows, w, m, thick=.03):
    """두께 있는 천·날개(세계 y로 두께를 준다)."""
    for d in (0, thick):
        b.grid([[(x, y + d, z) for x, y, z in row] for row in rows], w, m, closed=False)


def arm_of(sg):
    return {f'upperarm_{"l" if sg > 0 else "r"}': 1}


# ── 해골: 갈비뼈 무늬 잠옷을 입은 뼈다귀
def skeleton():
    arm = fresh()
    bone = mat('Skin', 'efe6d2')
    sk = Skull(1.06, .86)
    b = Builder()
    noggin(b, sk)
    b.ball((0, -.2, 1.2), (.33, .33, .15), HEAD, 0, 20)                  # 아래턱
    for i in range(5):
        b.ball(((i - 2) * .085, -.5, 1.27), (.034, .03, .05), HEAD, 0, 8)     # 이
    b.horn([((.2, -.28, sk.z(1.99)), .014), ((.24, -.2, sk.z(2.06)), .02), ((.17, -.1, sk.z(2.1)), .02), ((.22, .0, sk.z(2.1)), .01)], HEAD, 1, 6)    # 금
    b.build('Head', [bone, mat('Crack', '5a4a4c')], arm)
    draw_face(arm, sk, 'skeleton')

    def ribs(b):
        for z, w in ((1.0, .95), (.88, 1.05), (.76, 1.05), (.64, .85)):
            b.horn([(skin_at(z - .05 * abs(t / w) ** 2 * 1.2, -P / 2 + t, 1.03), .03) for t in (w * i / 7 for i in range(-7, 8))], {'spine_01': 1}, 5, 8)
        b.horn([(skin_at(z, -P / 2, 1.05), .032) for z in (1.06, .95, .85, .75, .65, .58)], {'spine_01': 1}, 5, 8)
        return [mat('Rib', 'f7efdc')]
    body(arm, '3d3752', 'e0788a', bone, '3d3752', ribs, seg=40)


# ── 악마: 작은 날개와 꼬리, 졸린 빨강이
def demon():
    arm = fresh()
    skin = mat('Skin', 'd8483c')
    sk = Skull(1.06, .84)
    b = Builder()
    noggin(b, sk)
    for sg in (1, -1):
        b.horn([((.3 * sg, -.05, sk.z(1.86)), .13), ((.46 * sg, -.06, sk.z(2.12)), .1), ((.5 * sg, -.12, sk.z(2.4)), .06), ((.42 * sg, -.18, sk.z(2.62)), .006)], HEAD, 1, 12)
        b.horn([((.5 * sg, .02, 1.5), .1), ((.7 * sg, .06, 1.58), .07), ((.86 * sg, .08, 1.68), .006)], HEAD, 0, 10)
        b.horn([((.1 * sg, -.5, 1.33), .03), ((.1 * sg, -.54, 1.26), .006)], HEAD, 3, 8)
    b.ball((0, -.51, 1.5), (.06, .05, .05), HEAD, 0, 12)
    b.horn([((0, -.1, sk.z(2.08)), .14), ((.02, -.22, sk.z(2.2)), .09), ((.1, -.36, sk.z(2.16)), .01)], HEAD, 2, 10)
    b.build('Head', [skin, mat('Horn', '3a2030'), mat('Hair', '2a1620'), mat('Fang', 'fff6e0')], arm)
    draw_face(arm, sk, 'demon')

    def extra(b):
        for sg in (1, -1):     # 날개
            top = [(.1, 1.02), (.34, 1.34), (.62, 1.42), (.86, 1.3)]
            low = [(.1, .82), (.36, .9), (.6, .94), (.86, 1.12)]
            sheet(b, [[(x * sg, .2 + x * .2, z) for x, z in row] for row in (top, [((a + c) / 2, (z + w) / 2 + .02) for (a, z), (c, w) in zip(top, low)], low)], BACK, 5)
        b.horn([((0, .25, .6), .07), ((.05, .5, .42), .06), ((.2, .7, .5), .05), ((.28, .74, .74), .035)], {'pelvis': 1}, 6, 10)
        b.horn([((.28, .74, .72), .02), ((.29, .74, .78), .1), ((.3, .73, .95), .004)], {'pelvis': 1}, 5, 8)
        return [mat('Wing', '6a1f38'), mat('Tail', 'd8483c')]
    body(arm, '3a2a44', '3a2030', skin, '4a3a58', extra, seg=40)


# ── 골렘: 이끼 낀 돌덩이
def golem():
    arm = fresh()
    stone = mat('Skin', '9a968c')
    sk = Skull(1.12, .74)
    b = Builder()
    noggin(b, sk, 14)
    b.ball((0, -.36, 1.71), (.5, .2, .1), HEAD, 0, 12)                   # 이마 바위
    for x, y, r in ((-.25, .05, .24), (.1, .12, .3), (.32, -.05, .18), (-.02, -.2, .18)):      # 이끼 머리
        b.ball((x, y, sk.z(2.02)), (r, r, r * .6), HEAD, 1, 12)
    b.horn([((.05, .05, sk.z(2.1)), .035), ((.08, .05, sk.z(2.5)), .03)], HEAD, 2, 6)           # 새싹
    for sg in (1, -1):
        b.ball((.08 + .14 * sg, .05, sk.z(2.56)), (.15, .07, .06), HEAD, 2, 10)
    b.build('Head', [stone, mat('Moss', '6f9a4a'), mat('Leaf', '7fd05a')], arm)
    draw_face(arm, sk, 'golem')

    def rocks(b):
        for sg in (1, -1):
            b.ball((.3 * sg, .0, 1.2), (.25, .24, .22), arm_of(sg), 5, 10)
            b.ball((.62 * sg, 0, 1.1), (.17, .18, .18), {f'lowerarm_{"l" if sg > 0 else "r"}': 1}, 6, 10)
            b.ball((.9 * sg, -.02, 1.1), (.23, .22, .21), {f'hand_{"l" if sg > 0 else "r"}': 1}, 5, 10)
        b.ball((.34, -.02, 1.38), (.2, .18, .09), arm_of(1), 7, 12)
        patch(b, [[(-.28, .96), (0, 1.02), (.28, .96)], [(-.34, .86), (0, .86), (.34, .86)], [(-.2, .76), (0, .72), (.2, .76)]], 8)
        return [mat('RockA', '8a867c'), mat('RockB', 'a8a498'), mat('Moss2', '6f9a4a'), mat('Rune', '63e6ff')]
    body(arm, '6f6b64', '5c5852', stone, '88847a', rocks, seg=20)


# ── 왕국 기사: 투구는 썼지만 속은 민소매
def knight():
    arm = fresh()
    skin = mat('Skin', 'f0b98c')
    sk = Skull(1.04, .86)
    b = Builder()
    noggin(b, sk)
    b.ball((0, -.5, 1.49), (.042, .05, .034), HEAD, 0, 12)
    cap(b, sk, 1, 1.8, 1.24, 1.16, k=1.12, n=32)
    b.grid([ring(32, lambda t, i: sk.at(z, t, kk)) for z, kk in ((1.78, 1.05), (1.78, 1.17), (1.86, 1.17), (1.86, 1.05))], HEAD, 2)       # 금테
    for sg in (1, -1):
        b.ball((.56 * sg, -.04, 1.5), (.06, .16, .17), HEAD, 2, 12)
    top = sk.z(2.12)
    b.horn([((0, -.2, top - .02), .08), ((0, -.22, top + .22), .13), ((0, .0, top + .36), .17), ((0, .28, top + .28), .16), ((0, .52, top + .02), .12), ((0, .62, top - .3), .01)], HEAD, 3, 14)   # 깃
    b.build('Head', [skin, mat('Steel', 'd4dae6'), mat('Gold', 'e8b83a'), mat('Plume', '2f62c4')], arm)
    draw_face(arm, sk, 'knight')

    def armor(b):
        for sg in (1, -1):
            b.ball((.25 * sg, 0, 1.17), (.16, .17, .13), arm_of(sg), 5, 14)
        band(b, .52, .6, 6)
        patch(b, [[(-.12, 1.02), (.12, 1.02)], [(-.12, .64), (.12, .64)]], 6)
        patch(b, [[(-.42, .92), (0, .92), (.42, .92)], [(-.42, .83), (0, .83), (.42, .83)]], 6, k=1.08)
        return [mat('Steel2', 'd4dae6'), mat('Gold2', 'f2cf5a')]
    body(arm, '8d96a8', '565e70', skin, '2f62c4', armor, seg=40)


# ── 문지기: 정년을 앞둔 경비 아저씨
def gatekeeper():
    arm = fresh()
    skin = mat('Skin', '8f80b4')
    sk = Skull(1.08, .8)
    b = Builder()
    noggin(b, sk)
    for sg in (1, -1):
        b.horn([((.48 * sg, .0, 1.72), .1), ((.66 * sg, -.02, 1.8), .08), ((.74 * sg, -.04, 1.98), .006)], HEAD, 3, 10)      # 작은 뿔
        b.horn([((0, -.53, 1.44), .07), ((.14 * sg, -.53, 1.42), .08), ((.28 * sg, -.47, 1.34), .05), ((.36 * sg, -.42, 1.38), .005)], HEAD, 4, 10)   # 콧수염
    b.ball((0, -.53, 1.51), (.08, .07, .065), HEAD, 0, 12)
    b.grid([ring(28, lambda t, i: sk.at(z, t, kk)) for z, kk in ((1.82, 1.0), (1.82, 1.08), (1.92, 1.1), (1.94, 1.0))], HEAD, 2)
    b.grid([ring(28, lambda t, i: (sk.at(1.9, t, k)[0], sk.at(1.9, t, k)[1], sk.z(1.92) + h)) for k, h in ((1.06, 0), (1.35, .16), (1.4, .22), (1.2, .28), (.01, .32))], HEAD, 1)     # 모자
    b.grid([[(sk.at(1.84, t, k)[0], sk.at(1.84, t, k)[1], sk.z(1.84) - d) for t in (-P / 2 + 1.0 * i / 8 for i in range(-8, 9))] for k, d in ((1.04, -.02), (1.42, .06), (1.42, .03), (1.04, -.05))], HEAD, 2, closed=False)  # 챙
    b.ball((0, -.5, sk.z(1.92) + .13), (.1, .06, .1), HEAD, 5, 12)
    b.build('Head', [skin, mat('Cap', '2f4170'), mat('Peak', '1d2438'), mat('Horn', 'f0e2c0'), mat('Beard', '4a4058'), mat('Badge', 'ffcf4a')], arm)
    draw_face(arm, sk, 'gatekeeper')

    def uniform(b):
        band(b, .5, .58, 5)
        b.ball(skin_at(.54, -P / 2, 1.07), (.08, .04, .065), {'pelvis': 1}, 6, 10)
        b.ball(skin_at(.96, -P / 2 + .5, 1.06), (.065, .035, .075), BACK, 6, 10)                       # 배지
        b.horn([skin_at_r(.5, -P / 2 + 1.2, 1.1, .03), skin_at_r(.4, -P / 2 + 1.1, 1.25, .09), skin_at_r(.28, -P / 2 + 1.2, 1.3, .02)], {'pelvis': 1}, 6, 8)   # 열쇠
        for sg in (1, -1):
            b.ball((.2 * sg, 0, 1.22), (.13, .13, .04), BACK, 6, 12)
        return [mat('Belt', '1d2438'), mat('Gold', 'ffcf4a')]
    body(arm, '232f50', '1d2438', skin, '3a5088', uniform, seg=40)


def skin_at_r(z, t, k, r):
    return (skin_at(z, t, k), r)


# ── 마왕: 왕관을 쓴 채 가운만 걸치고 나온 잠옷 차림
def demonLord():
    arm = fresh()
    skin = mat('Skin', '8a64ac')
    sk = Skull(1.1, .86)
    b = Builder()
    noggin(b, sk)
    top = sk.z(2.0)
    for sg in (1, -1):
        b.horn([((.36 * sg, .02, sk.z(1.8)), .18), ((.68 * sg, .02, sk.z(1.98)), .16), ((.92 * sg, -.02, sk.z(2.3)), .12), ((.88 * sg, -.08, sk.z(2.68)), .08), ((.68 * sg, -.12, sk.z(2.92)), .006)], HEAD, 1, 14)
        b.horn([((.5 * sg, .02, 1.48), .12), ((.76 * sg, .08, 1.52), .08), ((.98 * sg, .12, 1.64), .006)], HEAD, 0, 10)
        b.horn([((.13 * sg, -.5, 1.34), .04), ((.13 * sg, -.555, 1.22), .006)], HEAD, 4, 8)
    b.ball((0, -.51, 1.48), (.06, .06, .05), HEAD, 0, 12)
    b.horn([((0, -.4, 1.14), .13), ((0, -.5, 1.0), .08), ((.04, -.5, .88), .006)], HEAD, 5, 10)               # 염소 수염
    def crown(t, i, z0):
        x, y, _ = sk.at(1.93, t, 1.06)
        return (x, y, z0 + (.24 if i % 4 == 0 else .06 if i % 4 == 2 else .13))
    b.grid([ring(32, lambda t, i: (*sk.at(1.93, t, 1.08)[:2], top - .06)), ring(32, lambda t, i: crown(t, i, top + .05)), ring(32, lambda t, i: (*sk.at(1.93, t, .92)[:2], top - .02))], HEAD, 2)
    for i in range(5):
        t = -P / 2 + (i - 2) * .62
        x, y, _ = sk.at(1.93, t, 1.1)
        b.ball((x, y, top + .04), (.05, .05, .05), HEAD, 3, 8)
    b.build('Head', [skin, mat('Horn', 'f0e2c0'), mat('Crown', 'ffc93a'), mat('Gem', 'ff4a5a'), mat('Fang', 'fff6e0'), mat('Goatee', '2c1a3a')], arm)
    draw_face(arm, sk, 'demonLord')

    def robe(b):
        ts = [P / 2 + (2 * i / 16 - 1) * 1.95 for i in range(17)]
        for d in (1.1, 1.17):      # 가운(앞이 열렸다)
            b.grid([[skin_at(max(.36, z), t, d + e) if z >= .36 else (skin_at(.36, t, d + e)[0], skin_at(.36, t, d + e)[1], z) for t in ts]
                    for z, e in ((.14, .5), (.3, .34), (.5, .12), (.7, .05), (.9, .04), (1.05, .06), (1.16, .1))], {'spine_01': 1}, 5, closed=False)
        for i in range(17):        # 털 깃
            t = ts[i]
            x, y, z = skin_at(1.16, t, 1.3)
            b.ball((x, y, z + .02), (.1, .1, .09), BACK, 6, 10)
        for s in (0, 16):
            b.horn([(skin_at(max(.36, z), ts[s], 1.16 + e), .05) for z, e in ((1.12, .1), (.9, .04), (.7, .05), (.5, .12), (.37, .28))], {'spine_01': 1}, 6, 8)
        for t, z in ((-.35, .95), (.3, .8), (-.1, .68), (.45, .62), (-.5, .7)):     # 별무늬 속옷
            b.ball(skin_at(z, -P / 2 + t, 1.02), (.045, .03, .045), {'spine_01': 1}, 7, 8)
        return [mat('Robe', '8a1c34'), mat('Fur', 'f7ecdc'), mat('Star', 'ffd86a')]
    body(arm, '3a2358', 'ff9ab8', skin, '4b2f70', robe, seg=40)


# ── 중간보스: 멧돼지 두목
def miniboss():
    arm = fresh()
    skin = mat('Skin', 'a8654a')
    sk = Skull(1.12, .8)
    b = Builder()
    noggin(b, sk)
    b.ball((0, -.5, 1.43), (.24, .2, .16), HEAD, 1, 20)                # 주둥이
    for sg in (1, -1):
        b.ball((.09 * sg, -.69, 1.45), (.045, .025, .06), HEAD, 4, 10)
        b.horn([((.22 * sg, -.48, 1.34), .07), ((.36 * sg, -.6, 1.4), .06), ((.4 * sg, -.62, 1.56), .006)], HEAD, 2, 10)
        b.horn([((.4 * sg, .02, 1.78), .14), ((.58 * sg, -.02, 1.92), .12), ((.68 * sg, -.14, 1.84), .008)], HEAD, 0, 10)
    for i in range(7):     # 갈기
        a = -.9 + i * .42
        y, z = .5 * math.sin(a) * .8, sk.z(1.62 + .48 * math.cos(a))
        b.horn([((0, y, z), .13), ((0, y * 1.15, z + .15), .09), ((0, y * 1.4 + .08, z + .3 * max(.4, math.cos(a))), .006)], HEAD, 3, 8)
    b.build('Head', [skin, mat('Snout', 'd08f74'), mat('Tusk', 'fff3d6'), mat('Mane', '3a2420'), mat('Nostril', '4a2018')], arm)
    draw_face(arm, sk, 'miniboss')

    def gear(b):
        for sg in (1, -1):
            b.ball((.28 * sg, 0, 1.2), (.2, .2, .16), arm_of(sg), 5, 14)
            for dy in (-.1, .1):
                b.horn([((.3 * sg, dy, 1.3), .07), ((.36 * sg, dy * 1.6, 1.5), .005)], arm_of(sg), 6, 8)
        band(b, .5, .61, 7)
        b.ball(skin_at(.555, -P / 2, 1.06), (.13, .05, .1), {'pelvis': 1}, 6, 14)
        return [mat('Iron', '4a4654'), mat('Spike', 'efe6d2'), mat('Belt', '4a2a14')]
    body(arm, '4a342c', '2c2220', skin, 'c9a36a', gear, seg=40)


SIZE = json.load(open('src/render/asset-manifest.json'))
KINDS = {f.__name__: f for f in (skeleton, demon, golem, knight, gatekeeper, demonLord, miniboss)}
for name, make in KINDS.items():
    make()
    export(f'{OUT}/{name}.glb', export_animations=False)

# ── 습격 떼: 팔을 내린 자세로 굳히고 면을 줄인 한 덩어리(꼭짓점 색)
LODS = {'mob-': 520, 'mobfar-': 110}      # 가까운 몸, 먼 몸의 면 수
mobs = {}
for name in ('goblin', 'orc', 'skeleton', 'golem', 'demon', 'knight'):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=f'{OUT}/{name}.glb')
    arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
    bpy.context.view_layer.objects.active = arm
    for pb in arm.pose.bones:
        for s, a in (('l', 1), ('r', -1)):
            if pb.name == f'upperarm_{s}':       # 세계 y축 둘레로 팔을 내린다
                from mathutils import Matrix
                q = Matrix.Rotation(1.15 * a, 4, 'Y')
                h = Matrix.Translation(pb.head)
                pb.matrix = h @ q @ h.inverted() @ pb.matrix
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    bm, colors = bmesh.new(), []
    col = bm.loops.layers.float_color.new('Color')
    for o in list(bpy.data.objects):
        if o.type != 'MESH' or 'Face' in o.name or o.name.startswith('Icosphere'):
            continue
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
        me.transform(o.matrix_world)
        first = len(bm.faces)
        bm.from_mesh(me)
        bm.faces.ensure_lookup_table()
        for f in bm.faces[first:]:
            m = me.materials[f.material_index]
            c = m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value
            for lp in f.loops:
                lp[col] = (c[0], c[1], c[2], 1)
            f.material_index = 0
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.004)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    me.calc_loop_triangles()
    d = o.modifiers.new('d', 'DECIMATE')
    k = SIZE[name]['scale']
    for prefix, faces in LODS.items():
        d.ratio = min(1, faces / len(me.loop_triangles))
        bpy.context.view_layer.update()
        low = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        ca = low.color_attributes['Color'].data
        mobs[prefix + name] = ([tuple(x * k for x in v.co) for v in low.vertices], [list(p.vertices) for p in low.polygons],
                               [tuple(ca[p.loop_start].color) for p in low.polygons])
        print('MOB', prefix + name, len(low.polygons))

bpy.ops.wm.read_factory_settings(use_empty=True)
for name, (vs, fs, cs) in mobs.items():
    k = SIZE[name.split('-')[1]]['scale']
    for sg in (1, -1) if name.startswith('mob-') else ():          # 눈
        b = Builder()
        b.ball((.2 * sg * k, -.5 * k, 1.58 * k), (.1 * k, .06 * k, .1 * k), {}, 0, 6)
        base = len(vs)
        vs += [tuple(v) for v in b.v]
        fs += [[base + i for i in f] for f in b.f]
        cs += [(.02, .015, .02, 1)] * len(b.f)
    me = bpy.data.meshes.new(name)
    me.from_pydata(vs, [], fs)
    ca = me.color_attributes.new('Color', 'FLOAT_COLOR', 'CORNER')
    for p, c in zip(me.polygons, cs):
        p.use_smooth = True
        for li in p.loop_indices:
            ca.data[li].color = c
    me.color_attributes.active_color = ca
    me.color_attributes.render_color_index = 0
    me.materials.append(bpy.data.materials.get('v') or bpy.data.materials.new('v'))
    bpy.context.scene.collection.objects.link(bpy.data.objects.new(name, me))
bpy.ops.export_scene.gltf(filepath=f'{OUT}/mobs.glb', export_format='GLB', export_animations=False, export_yup=True, export_texcoords=False, export_colors=True, export_materials='PLACEHOLDER')
