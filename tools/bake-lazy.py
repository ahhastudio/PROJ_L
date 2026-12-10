# 게으른 용사 넷을 굽는다: KayKit Adventurers(CC0)에서는 뼈대와 동작만 쓰고, 머리·몸·옷은 모두 여기서 새로 빚는다.
#   blender -b --factory-startup -P tools/bake-lazy.py -- <KayKit Characters/gltf 폴더> <bake-faces.py가 그린 폴더> public/assets
# 뼈 이름은 게임이 쓰는 이름(차지 자세·쥔 무기: upperarm_r, hand_r, spine_03 …)으로 바꾼다. 무기는 게임이 쥐여 준다.
import bmesh, bpy, math, sys
from mathutils import Matrix, Vector

SRC, FACES, OUT = sys.argv[sys.argv.index('--') + 1:][:3]
N = 32
HEROES = {   # 파일: (반바지, 슬리퍼, 머리카락, 머리 폭, 머리 높이)
    'sword': ('e2342a', '3f6fb5', '6b3a1c', 1.0, 1.0),
    'archer': ('36b84a', 'f2b632', 'a8472c', .95, .95),
    'mage': ('8f45d8', '6ab0d8', 'd4d4dc', .93, 1.1),
    'priest': ('f0b428', 'e0705a', '2b2630', 1.08, .92),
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

    def grid(self, rows, w, m, closed=True):
        """점들의 줄을 이어 면을 만든다."""
        base, n = len(self.v), len(rows[0])
        for row in rows:
            for p in row:
                self.v.append(Vector(p))
                self.w.append(w)
        for r in range(len(rows) - 1):
            for k in range(n if closed else n - 1):
                self.f.append([base + r * n + k, base + r * n + (k + 1) % n, base + (r + 1) * n + (k + 1) % n, base + (r + 1) * n + k])
                self.m.append(m)

    def ball(self, c, r, w, m, n=20):
        rows = []
        for i in range(n // 2 + 1):
            a = math.pi * (.001 + .998 * i / (n // 2)) - math.pi / 2
            rows.append([(c[0] + r[0] * math.cos(a) * math.cos(t), c[1] + r[1] * math.cos(a) * math.sin(t), c[2] + r[2] * math.sin(a))
                         for t in (2 * math.pi * k / n for k in range(n))])
        self.grid(rows, w, m)

    def horn(self, path, w, m, n=8):
        """path: (점, 반지름)들을 잇는 굽은 뿔·꼬리."""
        rows = []
        for i, (p, r) in enumerate(path):
            p = Vector(p)
            d = Vector(path[min(i + 1, len(path) - 1)][0]) - Vector(path[max(i - 1, 0)][0])
            u = d.orthogonal().normalized()
            v = d.cross(u).normalized()
            rows.append([p + u * math.cos(t) * r + v * math.sin(t) * r for t in (2 * math.pi * k / n for k in range(n))])
        self.grid(rows, w, m)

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
        o.name = name
        for i, w in enumerate(self.w):
            for b, x in w.items():
                (o.vertex_groups.get(b) or o.vertex_groups.new(name=b)).add([i], x, 'REPLACE')
        o.parent = arm
        o.modifiers.new('a', 'ARMATURE').object = arm
        return o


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
    prof = [(.36, .31, .27), (.46, .365, .33), (.56, .395, .37), (.68, .405, .385), (.78, .385, .36), (.88, .35, .305), (.98, .305, .245),
            (1.04, .28, .215), (1.09, .262, .2), (1.14, .235, .18), (1.18, .20, .155), (1.22, .15, .13), (1.27, .12, .11)]
    zs = [.36, .4, .46, .5, .53, .56, .6, .66, .72, .78, .84, .9, .95] + [.98 + .006 * i for i in range(49)]

    def tank(c):
        if c.z < .53:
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
        rings.append(((0, -.075 * math.exp(-((z - .64) / .17) ** 2), z), (rx, 0, 0), (0, ry, 0), torso_w(z)))
    b.loft(rings, tank, N=72)
    for sg, s in ((1, 'l'), (-1, 'r')):
        x = .171 * sg
        thigh, calf, foot, toes = f'thigh_{s}', f'calf_{s}', f'foot_{s}', f'toes_{s}'

        def leg_w(z):
            return mix(calf, thigh, (z - .24) / .1) if z > .17 else ({calf: .5, foot: .5} if z > .1 else {foot: 1})
        b.loft([((x, 0, z), (r, 0, 0), (0, r, 0), leg_w(z)) for z, r in ((.07, .075), (.12, .08), (.2, .092), (.28, .1), (.36, .105))], lambda c: SKIN)
        b.loft([((x, 0, z), (r, 0, 0), (0, r * 1.05, 0), mix(thigh, 'pelvis', (z - .42) / .12))
                for z, r in ((.225, .14), (.212, .175), (.22, .188), (.3, .192), (.42, .188), (.52, .15))], lambda c: SHORTS)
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
        x = .86 * sg
        b.ball((x, 0, 1.1), (.105, .085, .095), {hand: 1}, SKIN)
        b.ball((x - .03 * sg, -.085, 1.11), (.04, .06, .042), {hand: 1}, SKIN, 12)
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


HEAD = {'Head': 1}
# 머리 모양: 턱과 볼이 넓은 주먹밥(높이, 반지름)
HEAD_PROF = [(1.13, .1), (1.15, .24), (1.19, .36), (1.26, .455), (1.36, .515), (1.46, .53), (1.56, .52), (1.68, .49), (1.8, .445), (1.9, .39), (2.0, .31), (2.07, .22), (2.11, .12), (2.12, .01)]
HEAD_Z = 1.46


class Skull:
    """머리 겉면. wide·tall은 폭·높이 배율."""
    def __init__(self, wide, tall):
        self.wide, self.tall = wide, tall

    def z(self, z):
        return z if z < HEAD_Z else HEAD_Z + (z - HEAD_Z) * self.tall

    def at(self, z, t, k=1.0):
        """높이 z(배율 전), 각 t(앞 = -pi/2)의 겉면 점. k는 겉으로 띄우는 배율."""
        r = lerp_profile(HEAD_PROF, max(HEAD_PROF[0][0], min(HEAD_PROF[-1][0], z)))[0] * k
        return (r * self.wide * math.cos(t), r * .92 * math.sin(t), self.z(z) + (k - 1) * (z - 1.5))


def ring(n, f):
    return [f(2 * math.pi * k / n, k) for k in range(n)]


def cap(b, sk, m, front, side, back, k=1.07, zig=.0, n=48):
    """머리카락 모자: 앞·옆·뒤 머리선 높이가 다른 껍질. zig는 들쭉날쭉한 정도."""
    def start(t, i):
        f = -math.sin(t)                       # 앞 1, 뒤 -1
        z = side + (front - side) * max(0, f) ** 1.5 + (back - side) * max(0, -f)
        return z + (zig if (i // 3) % 2 else -zig)
    rows = [ring(n, lambda t, i: sk.at(start(t, i), t, .97))]
    for j in range(13):
        g = j / 12
        rows.append(ring(n, lambda t, i: sk.at(start(t, i) + (2.12 - start(t, i)) * (1 - (1 - g) ** 1.5), t, k)))
    b.grid(rows, HEAD, m)


def head(arm, name, skin, hair, wide, tall):
    sk = Skull(wide, tall)
    b = Builder()
    n = 48
    b.grid([ring(n, lambda t, i: sk.at(z, t)) for z, _ in HEAD_PROF], HEAD, 0)
    for sg in (1, -1):
        b.ball((.52 * wide * sg, .02, 1.47), (.075, .05, .1), HEAD, 0, 14)
    b.ball((0, -.5, 1.49), (.042, .05, .034), HEAD, 0, 12)        # 단추 코
    P = math.pi
    A, B, C = 1, 2, 3     # 머리카락, 소품 색 둘
    top = sk.z(2.08)
    colors = [mat('PropA', 'ffffff'), mat('PropB', 'ffffff')]
    if name == 'sword':      # 까치집
        cap(b, sk, A, 1.86, 1.58, 1.28, zig=.018)
        for x, y, dx, dy, l in ((-.3, -.1, -.22, -.05, .2), (-.12, .05, -.12, .02, .3), (.1, -.08, .06, -.06, .26), (.3, .05, .25, .02, .24), (.16, .22, .12, .2, .26), (-.2, .25, -.2, .2, .2), (0, -.28, .12, -.2, .14)):
            z = top - .9 * (x * x + y * y)
            b.horn([((x, y, z - .12), .12), ((x + dx * .4, y + dy * .4, z + l * .45), .085), ((x + dx * 1.1, y + dy * 1.1, z + l), .008)], HEAD, A)
        colors = []
    elif name == 'archer':    # 똥머리와 이마로 올린 안대
        cap(b, sk, A, 1.9, 1.3, 1.2, zig=.008)
        b.ball((.1, .12, top + .16), (.2, .2, .17), HEAD, A)
        b.horn([((.1, .12, top + .25), .07), ((.2, .1, top + .4), .04), ((.3, .05, top + .42), .006)], HEAD, A)
        colors = [mat('PropA', 'f08fb0'), mat('PropB', 'fff3d6')]
        b.grid([ring(n, lambda t, i: sk.at(z, t, kk)) for z, kk in ((1.76, 1.05), (1.765, 1.1), (1.83, 1.11), (1.835, 1.05))], HEAD, B)
        for sg in (1, -1):
            b.ball((.17 * sg, -.485, sk.z(1.8)), (.165, .055, .1), HEAD, B, 18)
            b.ball((.17 * sg, -.535, sk.z(1.785)), (.085, .02, .022), HEAD, C, 12)
    elif name == 'mage':      # 수면 모자와 덥수룩한 수염
        colors = [mat('PropA', '4f6fd0'), mat('PropB', 'fff6e0')]
        # 덥수룩한 수염: 턱을 감싼 큰 덩어리와 끝이 말린 꼬리
        b.ball((0, -.24, 1.25), (.5, .3, .16), HEAD, A, 24)
        b.ball((0, -.4, 1.14), (.34, .18, .2), HEAD, A, 24)
        b.horn([((0, -.42, 1.06), .22), ((.02, -.46, .92), .15), ((.08, -.5, .82), .08), ((.16, -.52, .8), .01)], HEAD, A, 16)
        for sg in (1, -1):
            b.horn([((0, -.515, 1.425), .05), ((.13 * sg, -.5, 1.41), .052), ((.25 * sg, -.47, 1.34), .008)], HEAD, A)
        b.grid([ring(n, lambda t, i: sk.at(z, t, q)) for z, q in ((1.8, 1.0), (1.79, 1.13), (1.87, 1.16), (1.93, 1.1), (1.93, 1.0))], HEAD, C)
        b.grid([ring(n, lambda t, i: sk.at(z, t, 1.06)) for z in (1.9, 1.96, 2.02, 2.07, 2.12)], HEAD, B)
        b.horn([((0, 0, sk.z(1.95)), .36), ((.06, .06, sk.z(2.1)), .27), ((.2, .14, sk.z(2.22)), .19), ((.4, .2, sk.z(2.2)), .13), ((.54, .22, sk.z(2.04)), .08), ((.57, .22, sk.z(1.88)), .04)], HEAD, B, 18)
        b.ball((.57, .22, sk.z(1.82)), (.1, .1, .1), HEAD, C)
    else:                     # 바가지 머리에 헤어롤
        colors = [mat('PropA', 'ff8fb4'), mat('PropB', 'ffd0de')]
        cap(b, sk, A, 1.92, 1.42, 1.3, k=1.09)
        def roll(c, half, r):
            rows = []
            for q, rr in ((-half, .01), (-half, r), (-half * .5, r * 1.06), (0, r), (half * .5, r * 1.06), (half, r), (half, .01)):
                rows.append([(c[0] + q, c[1] + rr * math.cos(t), c[2] + rr * math.sin(t)) for t in (2 * P * i / 14 for i in range(14))])
            b.grid(rows, HEAD, B)
        roll((0, -.46, sk.z(1.97)), .19, .1)
        roll((0, -.26, top + .03), .17, .095)
    b.build('LazyHead', [skin, mat('Hair', hair), *colors], arm)

    # 얼굴 그림: 머리 앞면에 살짝 띄운 껍질. 그림 칸은 여섯, 첫 칸에 맞춰 둔다(실행 중 옮긴다)
    X0, Z0, SPAN, CELLS, ASPECT = -.45, 1.22, .9, 6, .75
    rows, uvs = 22, []
    f = Builder()
    pts = []
    for j in range(rows + 1):
        z = Z0 + SPAN * ASPECT * j / rows
        pts.append([sk.at(Z0 + (z - Z0), -P / 2 + (i / 40 - .5) * P * .9, 1.02) for i in range(41)])
    f.grid(pts, HEAD, 0, closed=False)
    img = bpy.data.images.load(f'{FACES}/face-{name}.png')
    m = bpy.data.materials.new('Face')
    m.use_nodes = True
    m.blend_method = 'BLEND'
    nt = m.node_tree
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = img
    bsdf = nt.nodes['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = 1
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    nt.links.new(tex.outputs['Alpha'], bsdf.inputs['Alpha'])
    o = f.build('LazyFace', [m], arm)
    uv = o.data.uv_layers.new(name='UVMap')
    for lp in o.data.loops:
        v = o.data.vertices[lp.vertex_index].co
        j = lp.vertex_index // 41
        u = min(.998, max(.002, (v.x - X0) / SPAN))
        uv.data[lp.index].uv = (u / CELLS, min(.998, max(.002, j / rows)))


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


for out, (shorts, slip, hair, wide, tall) in HEROES.items():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    arm, objs = load('Knight')
    for o in list(bpy.data.objects):
        if o is not arm:
            bpy.data.objects.remove(o)
    arm.animation_data_clear()
    for act in list(bpy.data.actions):
        bpy.data.actions.remove(act)
    clean_rig(arm)
    skin = mat('Skin', 'f0b486')
    head(arm, out, skin, hair, wide, tall)
    body(arm, shorts, slip, skin)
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
