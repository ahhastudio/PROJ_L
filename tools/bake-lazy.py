# 게으른 용사 넷을 굽는다: KayKit Adventurers(CC0)의 머리·손·뼈대·동작에 민소매·반바지·슬리퍼 차림의 몸을 새로 빚어 붙인다.
#   blender -b --factory-startup -P tools/bake-lazy.py -- <KayKit Characters/gltf 폴더> public/assets
# 뼈 이름은 게임이 쓰는 이름(차지 자세·쥔 무기: upperarm_r, hand_r, spine_03 …)으로 바꾼다. 무기는 게임이 쥐여 준다.
import bmesh, bpy, math, sys
from mathutils import Matrix, Vector

SRC, OUT = sys.argv[sys.argv.index('--') + 1:][:2]
N = 32
HEROES = {   # 파일: (머리, 반바지, 슬리퍼, 머리카락 색을 바꾸면 그 색)
    'sword': ('Knight', 'e2342a', '3f6fb5', '7a4424'),
    'archer': ('Rogue', '36b84a', 'f2b632', None),
    'mage': ('Barbarian', '8f45d8', '6ab0d8', None),
    'priest': ('Mage', 'f0b428', 'e0705a', None),
}
CLIPS = ['Idle', 'Unarmed_Idle', 'Walking_A', 'Running_A', 'Hit_A', 'Death_A', 'Interact', 'Use_Item', '2H_Melee_Idle',
         '2H_Melee_Attack_Chop', '2H_Ranged_Aiming', '2H_Ranged_Shoot', 'Spellcasting', 'Spellcast_Shoot', 'Spellcast_Raise',
         'Lie_Idle', 'Sit_Floor_Idle']
BONES = {'hips': 'pelvis', 'spine': 'spine_01', 'chest': 'spine_03', 'head': 'Head', 'upperleg': 'thigh', 'lowerleg': 'calf'}


def renamed(name):
    stem, _, side = name.partition('.')
    return BONES.get(stem, stem) + (f'_{side}' if side else '')


def mat(name, hexc):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    c = [int(hexc[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    c = [x / 12.92 if x < .04045 else ((x + .055) / 1.055) ** 2.4 for x in c]
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*c, 1)
    b.inputs['Roughness'].default_value = 1
    return m


def ease(t):
    t = max(0, min(1, t))
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    t = ease(t)
    return {k: v for k, v in ((a, 1 - t), (b, t)) if v > 0}


class Builder:
    def __init__(self):
        self.v, self.w, self.f, self.m = [], [], [], []

    def loft(self, rings, matfn, cap=True, N=N):
        """rings: (가운데, 축 u, 축 v, 뼈 무게). 고리를 이어 관을 만든다."""
        base = len(self.v)
        for c, u, v, w in rings:
            for k in range(N):
                t = 2 * math.pi * k / N
                self.v.append(Vector(c) + Vector(u) * math.cos(t) + Vector(v) * math.sin(t))
                self.w.append(w)
        quads = [[base + r * N + k, base + r * N + (k + 1) % N, base + (r + 1) * N + (k + 1) % N, base + (r + 1) * N + k]
                 for r in range(len(rings) - 1) for k in range(N)]
        if cap:
            quads += [[base + r * N + k for k in range(N)] for r in (0, len(rings) - 1)]
        for q in quads:
            self.f.append(q)
            self.m.append(matfn(sum((self.v[i] for i in q), Vector()) / len(q)))

    def build(self, name, mats, arm):
        me = bpy.data.meshes.new(name)
        me.from_pydata(self.v, [], self.f)
        for m in mats:
            me.materials.append(m)
        for p, mi in zip(me.polygons, self.m):
            p.material_index, p.use_smooth = mi, True
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me)
        bm.free()
        o = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(o)
        for i, w in enumerate(self.w):
            for b, x in w.items():
                (o.vertex_groups.get(b) or o.vertex_groups.new(name=b)).add([i], x, 'REPLACE')
        o.parent = arm
        o.modifiers.new('a', 'ARMATURE').object = arm


def lerp_profile(prof, z):
    for (z0, *a), (z1, *b) in zip(prof, prof[1:]):
        if z <= z1:
            t = (z - z0) / (z1 - z0)
            return [x + (y - x) * t for x, y in zip(a, b)]
    return list(prof[-1][1:])


SKIN, TANK, SHORTS, SLIP, SOLE = range(5)


def body(arm, shorts, slip, skin):
    b = Builder()
    # 몸통: 살 위에 민소매(목선은 U자, 어깨는 끈만). 아래는 반바지
    prof = [(.42, .30, .25), (.50, .335, .285), (.58, .35, .31), (.68, .36, .325), (.78, .35, .31), (.88, .325, .275), (.98, .295, .235),
            (1.04, .28, .215), (1.09, .262, .2), (1.14, .235, .18), (1.18, .20, .155), (1.22, .15, .13), (1.27, .12, .11)]
    zs = [.42, .46, .5, .54, .56, .6, .66, .72, .78, .84, .9, .95] + [.98 + .006 * i for i in range(49)]

    def tank(c):
        if c.z < .56:
            return SHORTS
        x = abs(c.x)
        if c.z > 1.205 or (x / .115) ** 2 + ((c.z - 1.22) / (.17 if c.y < 0 else .09)) ** 2 < 1:
            return SKIN     # 목선
        if c.z > .98 and x > .255 - (c.z - .98) * .22:
            return SKIN     # 겨드랑이
        return TANK

    def torso_w(z):
        return mix('pelvis', 'spine_01', (z - .5) / .15) if z < .72 else mix('spine_01', 'spine_03', (z - .85) / .2)
    rings = []
    for z in zs:
        rx, ry = lerp_profile(prof, z)
        rings.append(((0, -.03 * math.exp(-((z - .68) / .13) ** 2), z), (rx, 0, 0), (0, ry, 0), torso_w(z)))
    b.loft(rings, tank, N=72)
    for sg, s in ((1, 'l'), (-1, 'r')):
        x = .171 * sg
        thigh, calf, foot, toes = f'thigh_{s}', f'calf_{s}', f'foot_{s}', f'toes_{s}'

        def leg_w(z):
            return mix(calf, thigh, (z - .24) / .1) if z > .17 else ({calf: .5, foot: .5} if z > .1 else {foot: 1})
        b.loft([((x, 0, z), (r, 0, 0), (0, r, 0), leg_w(z)) for z, r in ((.07, .075), (.12, .08), (.2, .092), (.28, .1), (.36, .105))], lambda c: SKIN)
        b.loft([((x, 0, z), (r, 0, 0), (0, r * 1.05, 0), mix(thigh, 'pelvis', (z - .42) / .12))
                for z, r in ((.275, .13), (.262, .158), (.27, .17), (.34, .172), (.44, .168), (.52, .15))], lambda c: SHORTS)
        # 슬리퍼: 밑창, 맨발, 발등 끈
        b.loft([((x, -.075, z), (rx, 0, 0), (0, ry, 0), {foot: .6, toes: .4}) for z, rx, ry in ((0, .115, .195), (.02, .125, .205), (.045, .12, .2))], lambda c: SOLE)
        b.loft([((x, -.045, z), (rx, 0, 0), (0, ry, 0), {foot: .7, toes: .3}) for z, rx, ry in ((.04, .092, .16), (.085, .085, .13), (.12, .07, .08))], lambda c: SKIN)
        b.loft([((x, y, .05), (.12, 0, 0), (0, 0, .09), {foot: .4, toes: .6}) for y in (-.2, -.17, -.12, -.08)], lambda c: SLIP)
        up, low, wrist, hand = f'upperarm_{s}', f'lowerarm_{s}', f'wrist_{s}', f'hand_{s}'

        def arm_w(t):
            if t < .34:
                return mix('spine_03', up, (t - .16) / .12)
            if t < .62:
                return mix(up, low, (t - .38) / .15)
            return mix(low, wrist, (t - .68) / .07) if t < .78 else mix(wrist, hand, (t - .78) / .05)
        b.loft([((t * sg, 0, 1.107), (0, r, 0), (0, 0, r), arm_w(t)) for t, r in
                ((.15, .085), (.2, .108), (.26, .112), (.33, .103), (.42, .092), (.5, .09), (.6, .088), (.7, .083), (.78, .078), (.84, .07))], lambda c: SKIN)
    b.build('LazyBody', [skin, mat('Tank', 'f7f3e8'), mat('Shorts', shorts), mat('Slipper', slip), mat('Sole', '4a3a34')], arm)


def sleepy(arm, head, skin):
    """졸린 눈: 눈썹은 바깥이 처지게 돌리고, 눈 위 절반에 눈꺼풀을 덮는다."""
    bm = bmesh.new()
    bm.from_mesh(head.data)
    for v in bm.verts:
        # 눈썹은 따로 떨어진 덩어리라 자리로 가른다
        x, y, z = v.co
        if .05 < abs(x) < .36 and 1.665 < z < 1.83 and y < -.25 and all(abs(p.co.x) < .37 and 1.66 < p.co.z < 1.83 and p.co.y < -.24 for p in island(v)):
            sg = 1 if x > 0 else -1
            v.co = Vector((.2 * sg, y, 1.72)) + Matrix.Rotation(math.radians(13) * sg, 3, 'Y') @ Vector((x - .2 * sg, 0, z - 1.72))
    bm.to_mesh(head.data)
    bm.free()
    b = Builder()
    for sg in (1, -1):
        cx, cy, cz = .203 * sg, -.385, 1.6
        rows = []
        for i in range(9):
            a = math.pi / 2 * i / 8
            r = math.cos(a)
            rows.append(((cx, cy, cz + math.sin(a) * .088), (.083 * r + 1e-4, 0, 0), (0, .085 * r + 1e-4, 0), {'Head': 1}))
        b.loft(rows, lambda c: SKIN)
    b.build('Eyelids', [skin], arm)


def dye(head, hexc):
    """머리카락을 물들인다: 텍스처가 금빛인 면을 새 재질로."""
    me = head.data
    img = next(n.image for n in me.materials[0].node_tree.nodes if n.type == 'TEX_IMAGE' and n.image)
    w, h = img.size
    px = list(img.pixels)
    uv = me.uv_layers[0].data

    def color(p):
        u = sum((uv[i].uv for i in p.loop_indices), Vector((0, 0))) / len(p.loop_indices)
        k = (int((u.y % 1) * h) % h * w + int((u.x % 1) * w) % w) * 4
        return Vector(px[k:k + 3])
    cols = {p.index: color(p) for p in me.polygons}
    me.materials.append(mat('Hair', hexc))
    n = 0
    for p in me.polygons:
        c = cols[p.index].normalized()
        if c.x > c.z and c.y - c.z > .125:      # 금발은 살빛보다 노랗다
            p.material_index, n = len(me.materials) - 1, n + 1
    print('DYE', n, 'of', len(me.polygons))


def island(v):
    seen, st = {v}, [v]
    while st:
        for e in st.pop().link_edges:
            for o in e.verts:
                if o not in seen:
                    seen.add(o)
                    st.append(o)
    return seen


def load(name):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=f'{SRC}/{name}.glb')
    new = [o for o in bpy.data.objects if o not in before]
    return next(o for o in new if o.type == 'ARMATURE'), new


def clean_rig(arm):
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='EDIT')
    for eb in list(arm.data.edit_bones):
        if 'IK' in eb.name or eb.name.startswith('control') or eb.name.startswith('handslot'):
            arm.data.edit_bones.remove(eb)
    bpy.ops.object.mode_set(mode='OBJECT')
    for bone in list(arm.data.bones):
        bone.name = renamed(bone.name)
    for p in arm.pose.bones:
        p.matrix_basis.identity()


def export(path, **kw):
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_yup=True, export_apply=False, **kw)


for out, (src, shorts, slip, hair) in HEROES.items():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    arm, objs = load(src)
    _, donor = load('Mage')
    head = next(o for o in objs if o.type == 'MESH' and o.name.split('.')[0].endswith('_Head'))
    hands = [o for o in donor if o.type == 'MESH' and '_Arm' in o.name]
    skin = mat('Skin', 'f0b486')
    for h in hands:
        bm = bmesh.new()
        bm.from_mesh(h.data)
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if abs(v.co.x) < .81], context='VERTS')
        bm.to_mesh(h.data)
        bm.free()
        h.data.materials.clear()
        h.data.materials.append(skin)
        h.parent = arm
        for g in h.vertex_groups:
            g.name = renamed(g.name)
        for m in h.modifiers:
            if m.type == 'ARMATURE':
                m.object = arm
    for o in list(bpy.data.objects):
        if o not in (arm, head, *hands):
            bpy.data.objects.remove(o)
    arm.animation_data_clear()
    for act in list(bpy.data.actions):
        bpy.data.actions.remove(act)
    clean_rig(arm)
    for g in head.vertex_groups:
        g.name = renamed(g.name)
    if hair:
        dye(head, hair)
    sleepy(arm, head, skin)
    body(arm, shorts, slip, skin)
    for o in bpy.data.objects:
        o.name = f'{o.name.split(".")[0]}'
    export(f'{OUT}/{out}.glb', export_animations=False)

# 동작 묶음: 뼈대만
bpy.ops.wm.read_factory_settings(use_empty=True)
arm, objs = load('Knight')
for o in list(bpy.data.objects):
    if o is not arm:
        bpy.data.objects.remove(o)
for act in list(bpy.data.actions):
    clip = act.name.split('.')[0].removesuffix('_' + arm.name.split('.')[0])
    if clip in CLIPS:
        act.name = clip
    else:
        bpy.data.actions.remove(act)
print('ACTIONS', sorted(a.name for a in bpy.data.actions))
clean_rig(arm)
keep = {b.name for b in arm.data.bones}
for act in bpy.data.actions:
    for fc in list(act.fcurves):
        stem = fc.data_path.split('"')
        bone = renamed(stem[1]) if len(stem) > 1 and stem[1] not in keep else (stem[1] if len(stem) > 1 else '')
        if bone not in keep or fc.data_path.endswith('scale'):
            act.fcurves.remove(fc)
        elif stem[1] != bone:
            fc.data_path = fc.data_path.replace(f'"{stem[1]}"', f'"{bone}"')
ad = arm.animation_data or arm.animation_data_create()
for t in list(ad.nla_tracks):
    ad.nla_tracks.remove(t)
ad.action = None
for name in CLIPS:
    act = bpy.data.actions[name]
    t = ad.nla_tracks.new()
    t.name = name
    t.strips.new(name, int(act.frame_range[0]), act)
export(f'{OUT}/hero-anims.glb', export_animations=True, export_animation_mode='NLA_TRACKS', export_optimize_animation_size=True, export_frame_step=2)
