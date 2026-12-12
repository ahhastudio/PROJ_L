# 게으른 용사 넷을 굽는다: KayKit Adventurers(CC0)에서는 뼈대와 동작만 쓰고, 머리·몸·옷은 모두 여기서 새로 빚는다.
#   blender -b --factory-startup -P tools/bake-lazy.py -- <KayKit Characters/gltf 폴더> <bake-faces.py가 그린 폴더> public/assets
# 뼈 이름은 게임이 쓰는 이름(차지 자세·쥔 무기: upperarm_r, hand_r, spine_03 …)으로 바꾼다. 무기는 게임이 쥐여 준다.
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lazykit import *  # noqa: E402,F403

HEROES = {   # 파일: (반바지, 슬리퍼, 머리카락, 머리 폭, 머리 높이)
    'sword': ('e2342a', '3f6fb5', '6b3a1c', 1.0, 1.0),
    'archer': ('36b84a', 'f2b632', 'a8472c', .95, .95),
    'mage': ('8f45d8', '6ab0d8', 'd4d4dc', .93, 1.1),
    'priest': ('f0b428', 'e0705a', '2b2630', 1.08, .92),
}
CLIPS = ['Idle', 'Unarmed_Idle', 'Walking_A', 'Running_A', 'Hit_A', 'Death_A', 'Interact', 'Use_Item', '2H_Melee_Idle',
         '2H_Melee_Attack_Chop', '2H_Ranged_Aiming', '2H_Ranged_Shoot', 'Spellcasting', 'Spellcast_Shoot', 'Spellcast_Raise',
         'Lie_Idle', 'Sit_Floor_Idle']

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
    body(arm, shorts, slip, skin, detailed=True)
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
