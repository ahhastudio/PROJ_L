# Quaternius Animal Pack Vol.2(CC0)의 Wolf.fbx → 게임 늑대. 털 색과 눈, 공격·쓰러짐 동작을 더한다.
# blender -b --factory-startup -P tools/bake-wolf.py -- Wolf.fbx public/assets/wolf.glb
import bpy, bmesh, math, sys
from mathutils import Quaternion, Vector
SRC, DST = sys.argv[sys.argv.index('--') + 1:][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=SRC)
arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
ob = next(o for o in bpy.data.objects if o.type == 'MESH')
me = ob.data


def lin(v): return ((v + 0.055) / 1.055) ** 2.4


def mat(name, hexc):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = [lin(((hexc >> s) & 255) / 255) for s in (16, 8, 0)] + [1]
    return m


me.materials.clear()
for n, c in (('Wolf_Fur', 0x7c8496), ('Wolf_Light', 0xb9bfca), ('Wolf_Dark', 0x565d6e), ('Wolf_Eye', 0xffd23a)):
    me.materials.append(mat(n, c))
W = ob.matrix_world.copy()
N = W.to_3x3().inverted().transposed()
for p in me.polygons:
    p.use_smooth = False
    n = (N @ p.normal).normalized()
    c = W @ p.center
    if n.z > 0.55 and c.z > 2.6: p.material_index = 2
    elif (n.z < -0.25 and c.z > 1.6) or (c.x > 3.9 and c.z < 4.2) or c.z < 0.45: p.material_index = 1
    else: p.material_index = 0
# 눈: 머리 앞면에 붙인 노란 삼각형(머리뼈를 따라간다)
head = ob.vertex_groups['Bone.003'].index
inv = W.inverted()
face = [W @ v.co for v in me.vertices if (W @ v.co).x > 3.6]
cy = (min(v.y for v in face) + max(v.y for v in face)) / 2
print('HEAD', [(round(v.x, 2), round(v.y - cy, 2), round(v.z, 2)) for v in face][:40], cy)
eyes = []
for s in (-1, 1):
    vs = []
    for y, z in ((0.1, 4.46), (0.33, 4.66), (0.33, 4.44)):
        hit = ob.ray_cast(inv @ Vector((7, cy + s * y, z)), (inv.to_3x3() @ Vector((-1, 0, 0))).normalized())
        vs.append((W @ hit[1]) + Vector((0.06, s * 0.03, 0.02)) if hit[0] else Vector((3.6, cy + s * y, z)))
    print('EYE', vs)
    eyes.append(vs if s < 0 else vs[::-1])
bm = bmesh.new()
bm.from_mesh(me)
dl = bm.verts.layers.deform.verify()
for vs in eyes:
    bv = []
    for w in vs:
        v = bm.verts.new(inv @ w)
        v[dl][head] = 1.0
        bv.append(v)
    bm.faces.new(bv).material_index = 3
bm.to_mesh(me)
bm.free()
# 머리는 +x를 본다 → 게임의 앞(glTF +z, Blender -y)으로
root = bpy.data.objects.new('WolfRoot', None)
bpy.context.collection.objects.link(root)
arm.parent = root
root.rotation_euler.z = -math.pi / 2
for a in list(bpy.data.actions): a.name = 'Wolf_' + a.name.split('|')[-1]
ad = arm.animation_data or arm.animation_data_create()
ad.action = None
q0 = arm.matrix_basis.to_quaternion()
arm.rotation_mode = 'QUATERNION'
arm.rotation_quaternion = q0
loc0 = arm.location.copy()


def clip(name, keys):
    ad.action = bpy.data.actions.new(name)
    for frame, dx, dz, pitch, roll in keys:
        arm.location = loc0 + Vector((dx, 0, dz))
        arm.rotation_quaternion = Quaternion((0, 1, 0), math.radians(pitch)) @ Quaternion((1, 0, 0), math.radians(roll)) @ q0
        arm.keyframe_insert('location', frame=frame)
        arm.keyframe_insert('rotation_quaternion', frame=frame)
    ad.action = None
    arm.location = loc0
    arm.rotation_quaternion = q0


clip('Wolf_Attack', [(1, 0, 0, 0, 0), (4, -0.5, 0, 8, 0), (8, 1.6, 0.9, -14, 0), (14, 0, 0, 0, 0)])
clip('Wolf_Death', [(1, 0, 0, 0, 0), (4, -0.2, 0.5, -10, 15), (10, 0, 0.6, 0, 85), (14, 0, 0.6, 0, 88)])
for a in list(bpy.data.actions):
    tr = ad.nla_tracks.new()
    tr.name = a.name
    st = tr.strips.new(a.name, int(a.frame_range[0]), a)
    st.name = a.name
    tr.mute = True
bpy.ops.export_scene.gltf(filepath=DST, export_format='GLB', export_animations=True, export_animation_mode='NLA_TRACKS', export_yup=True, export_force_sampling=True)
