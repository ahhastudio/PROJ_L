# KayKit·Quaternius(CC0) 팩의 gltf를 게임 소품으로 굽는다: 색 지도를 꼭짓점 색으로, 면 수를 줄이고, 바닥 가운데를 원점으로, 정한 키로.
# blender -b --factory-startup -P tools/bake-props.py -- <팩을 푼 폴더> public/assets/props.glb
import bpy, colorsys, glob, math, os, sys
from mathutils import Matrix, Vector

SRC, DST = sys.argv[sys.argv.index('--') + 1:][:2]
FILES = {}
for f in glob.glob(os.path.join(SRC, '**', '*.gltf'), recursive=True):
    FILES.setdefault(os.path.basename(f)[:-5], f)

def lin(c): return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
def green(c): return c[1] > c[0] * 1.05
def hsv(c, h=None, s=1.0, v=1.0):
    a, b, d = colorsys.rgb_to_hsv(*c)
    return colorsys.hsv_to_rgb(a if h is None else h, min(1, b * s), min(1, d * v))

# 색 바꾸기(sRGB 색, 법선, 0..1 높이)
def plain(c, n, k): return hsv(c, s=0.95, v=1.22 + 0.15 * k) if green(c) else hsv(c, s=0.85, v=0.85)      # 줄기는 조금 차분하게
def needle(c, k): return green(c) or k > 0.16
def pine(c, n, k): return hsv(c, h=0.40, s=0.75, v=0.62 + 0.3 * k) if needle(c, k) else hsv(c, s=0.8, v=0.8)
def autumn(c, n, k): return hsv(c, h=0.035 + 0.06 * k, s=1.15, v=1.2) if green(c) else hsv(c, s=0.7, v=0.75)
def snow(c, n, k):
    if not needle(c, k): return hsv(c, s=0.6, v=0.8)
    return (0.95, 0.97, 1.0) if n.z > 0.45 else hsv(c, h=0.43, s=0.7, v=0.6)
def dead(c, n, k): return hsv(c, h=0.05, s=0.35, v=0.72)
def same(c, n, k): return c
def evil(c, n, k):      # 마왕성: 돌은 검보라, 붉은 지붕·깃발은 핏빛, 나무는 그을린 색
    h, sat, v = colorsys.rgb_to_hsv(*c)
    if sat > 0.7 and (h > 0.93 or h < 0.03): return hsv(c, h=0.97, s=1.0, v=0.62)
    if sat > 0.35: return hsv(c, h=0.02, s=0.6, v=0.32)
    return colorsys.hsv_to_rgb(0.84, 0.2, v * 0.36)
def mush(c, n, k): return hsv((0.8, 0.3, 0.25), h=0.0, s=1.1, v=0.95) if k > 0.5 and n.z > -0.15 else (0.93, 0.87, 0.76)
PETALS = {(1, 1): 0.95, (-1, 1): 0.13, (1, -1): 0.75, (-1, -1): 0.06}
def flower(c, n, k, p=None):
    if k < 0.62: return (0.36, 0.68, 0.28)
    return colorsys.hsv_to_rgb(PETALS[(1 if p.x > 0 else -1, 1 if p.y > 0 else -1)], 0.72, 1.0)
flower.wants_pos = True
def stone(c, n, k): return hsv(c, s=0.6, v=1.25)

# 이름: ([(파일, x, y, 배율, 도)], 키(m), 삼각형 수, 색 바꾸기, 세로축 회전(도))
P = {
    'roundTree': ([('Tree_1_A_Color1', 0, 0, 1, 0)], 4.6, 300, plain, 0),
    'roundTree2': ([('Tree_3_B_Color1', 0, 0, 1, 0)], 4.4, 340, plain, 0),
    'autumnTree': ([('Tree_1_B_Color1', 0, 0, 1, 0)], 4.8, 340, autumn, 0),
    'pine': ([('tree_pine_orange_medium', 0, 0, 1, 0)], 7.2, 300, pine, 0),
    'pine2': ([('tree_single_A', 0, 0, 1, 0)], 5.6, 260, pine, 0),
    'snowPine': ([('tree_pine_orange_medium', 0, 0, 1, 0)], 6.6, 320, snow, 0),
    'deadTree': ([('Tree_Bare_1_B_Color1', 0, 0, 1, 0)], 4.2, 220, dead, 0),
    'bush': ([('Bush_1_E_Color1', 0, 0, 1, 0)], 1.2, 200, plain, 0),
    'rock': ([('Rock_3_N_Color1', 0, 0, 1, 0)], 1.5, 200, stone, 0),
    'rock2': ([('Rock_1_J_Color1', 0, 0, 1, 0)], 3.0, 260, stone, 0),
    'grass': ([('Grass_1_B_Color1', 0, 0, 1, 0)], 0.6, 132, plain, 0),
    'pebble': ([('Rock_3_A_Color1', 0, 0, 1, 0), ('Rock_3_B_Color1', 0.9, 0.4, 0.6, 0), ('Rock_3_C_Color1', -0.6, -0.7, 0.45, 0)], 0.2, 150, stone, 0),
    'tomb': ([('grave_A', 0, 0, 1, 0)], 1.5, 220, stone, 0),
    'cottage': ([('building_home_A_red', 0, 0, 1, 0)], 5.2, 900, same, 0),
    'cottage2': ([('building_home_B_blue', 0, 0, 1, 0)], 6.4, 1200, same, 0),
    # 마당(한 번씩만 놓인다). 집은 문이 +x를 본다
    'house': ([('building_home_B_red', 0, 0, 1, 0)], 9.6, 4000, same, 90),
    'well': ([('building_well_red', 0, 0, 1, 0)], 2.6, 900, same, 0),
    'barrels': ([('barrel', 0, 0, 1, 0), ('barrel', 0.24, 0.02, 0.9, 40), ('crate_A_big', -0.25, 0.02, 1, 12), ('sack', 0.08, -0.22, 1, 0)], 0.8, 900, same, 0),
    'arch': ([('arch', 0, 0, 1, 0)], 4.6, 436, same, 0),
    'fence': ([('fence_wood_straight', 0, 0, 1, 0)], 1.1, 212, same, 90),
    # 마왕성(models.ts castle()이 쌓는다)
    'castleKeep': ([('building_castle_red', 0, 0, 1, 0)], 140, 2600, evil, 0),
    'castleTower': ([('building_tower_A_red', 0, 0, 1, 0)], 60, 900, evil, 0),
    'castleWall': ([('wall_straight', 0, 0, 1, 0)], 20, 504, evil, 0),
    'castleGate': ([('wall_straight_gate', 0, 0, 1, 0)], 26, 820, evil, 0),
    # Quaternius Stylized Nature MegaKit
    'flowers': ([('Flower_3_Single', 0.55, 0.5, 1, 0), ('Flower_3_Single', -0.6, 0.45, 0.85, 100), ('Flower_3_Single', 0.5, -0.6, 0.75, 200), ('Flower_3_Single', -0.5, -0.55, 0.95, 300)], 0.85, 420, flower, 0),
    'mushroom': ([('Mushroom_Common', 0, 0, 1, 0)], 0.55, 200, mush, 0),
    'woodpile': ([('resource_lumber', 0, 0, 1, 0)], 0.9, 400, same, 0),
}

bpy.ops.wm.read_factory_settings(use_empty=True)
pixels = {}
def sampler(mat):
    img = next((n.image for n in mat.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image), None)
    if img is None: return lambda u, v: (1, 1, 1)
    if img.name not in pixels: pixels[img.name] = (img.size[0], img.size[1], list(img.pixels))
    w, h, px = pixels[img.name]
    def at(u, v):
        i = (min(h - 1, int((v % 1) * h)) * w + min(w - 1, int((u % 1) * w))) * 4
        return tuple(px[i:i + 3])
    return at

done = []
for name, (files, height, tris, recolor, turn) in P.items():
    parts = []
    for f, x, y, s, deg in files:
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=FILES[f])
        new = [o for o in bpy.data.objects if o not in before]
        bpy.context.view_layer.update()
        for o in new:
            if o.type != 'MESH': continue
            m = o.data.copy()
            m.transform(Matrix.Translation((x, y, 0)) @ Matrix.Rotation(math.radians(deg), 4, 'Z') @ Matrix.Scale(s, 4) @ o.matrix_world)
            c = bpy.data.objects.new(name, m); bpy.context.collection.objects.link(c); parts.append(c)
        for o in new: bpy.data.objects.remove(o)
    bpy.ops.object.select_all(action='DESELECT')
    for o in parts: o.select_set(True)
    ob = bpy.context.view_layer.objects.active = parts[0]
    if len(parts) > 1: bpy.ops.object.join()
    me = ob.data
    me.transform(Matrix.Rotation(math.radians(turn), 4, 'Z'))
    xs, ys, zs = zip(*[v.co for v in me.vertices])
    k = height / (max(zs) - min(zs))
    me.transform(Matrix.Scale(k, 4) @ Matrix.Translation((-(min(xs) + max(xs)) / 2 if turn else 0, -(min(ys) + max(ys)) / 2 if turn else 0, -min(zs))))
    samp = [sampler(m.material) for m in ob.material_slots]
    while me.color_attributes: me.color_attributes.remove(me.color_attributes[0])      # 원본에 든 흰 꼭짓점 색을 버린다
    col = me.color_attributes.new('Color', 'FLOAT_COLOR', 'CORNER')
    uv = me.uv_layers.active.data
    for p in me.polygons:
        at = samp[p.material_index]
        for li in p.loop_indices:
            z = me.vertices[me.loops[li].vertex_index].co.z / height
            c = recolor(at(*uv[li].uv), p.normal, z, p.center) if hasattr(recolor, 'wants_pos') else recolor(at(*uv[li].uv), p.normal, z)
            col.data[li].color = (lin(c[0]), lin(c[1]), lin(c[2]), 1)
    n = sum(len(p.vertices) - 2 for p in me.polygons)
    if n > tris:
        bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob
        # 색이 다른 꼭짓점은 나뉘어 있으니 붙인 뒤 줄인다(벌어지지 않게)
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=0.001); bpy.ops.object.mode_set(mode='OBJECT')
        d = ob.modifiers.new('d', 'DECIMATE'); d.ratio = tris / n
        bpy.ops.object.modifier_apply(modifier='d')
    me = ob.data
    me.use_auto_smooth = True; me.auto_smooth_angle = math.radians(42)
    if me.has_custom_normals:
        bpy.context.view_layer.objects.active = ob; bpy.ops.mesh.customdata_custom_splitnormals_clear()
    for p in me.polygons: p.use_smooth = True
    while me.uv_layers: me.uv_layers.remove(me.uv_layers[0])
    me.materials.clear(); me.materials.append(bpy.data.materials.get('v') or bpy.data.materials.new('v'))
    for p in me.polygons: p.material_index = 0
    me.color_attributes.active_color = me.color_attributes['Color']; me.color_attributes.render_color_index = 0
    ob.name = me.name = name
    done.append(ob)
    print('PROP', name, n, '->', sum(len(p.vertices) - 2 for p in me.polygons), [round(v, 2) for v in ob.dimensions])
for o in list(bpy.data.objects):
    if o not in done: bpy.data.objects.remove(o)
bpy.ops.export_scene.gltf(filepath=DST, export_format='GLB', export_animations=False, export_yup=True, export_texcoords=False, export_colors=True, export_materials='PLACEHOLDER')
