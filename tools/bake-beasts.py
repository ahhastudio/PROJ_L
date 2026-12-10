# 사방신(청룡·백호·주작·현무)의 몸을 공 사슬로 빚어 한 덩어리로 녹인다. 앞은 +y(게임에서는 -z), 단위 m.
# 꼭짓점 색의 r = 장식 색의 몫(갈기·무늬·눈 …).   blender -b --factory-startup -P tools/bake-beasts.py -- public/assets/beasts.glb
import bpy, math, sys
import numpy as np
from mathutils import Vector
DST = sys.argv[sys.argv.index('--') + 1]

balls = []      # (x, y, z, r, 장식)
def chain(pts, acc=0.0, mirror=False):
    """(x, y, z, r) 마디들을 촘촘한 공으로 잇는다."""
    for s in ((1, -1) if mirror else (1,)):
        for a, b in zip(pts, pts[1:]):
            d = math.dist(a[:3], b[:3]); n = max(2, int(d / max(0.02, min(a[3], b[3]) * 0.45)) + 1)
            for i in range(n + 1):
                t = i / n
                p = [a[k] + (b[k] - a[k]) * t for k in range(4)]
                balls.append((p[0] * s, p[1], p[2], p[3], acc))
def ball(x, y, z, r, acc=0.0, mirror=False): chain([(x, y, z, r), (x, y + 1e-3, z, r)], acc, mirror)

def dragon():
    chain([(0, -8.2, 0, .07), (0, -6.5, 0, .22), (0, -4, 0, .42), (0, -1, 0, .52), (0, 1.2, .1, .48), (0, 2.3, .4, .42), (0, 3.0, .62, .46)])
    chain([(0, 3.2, .62, .42), (0, 3.7, .55, .3), (0, 4.3, .5, .24)])                  # 주둥이
    chain([(0, 3.2, .3, .22), (0, 4.0, .08, .13)]); chain([(.1, 4.45, .62, .12), (.16, 4.3, .72, .06)], 0, True)
    chain([(.2, 3.1, 1.0, .14), (.3, 3.4, .9, .1)], 0, True); ball(.3, 3.48, .78, .1, 1, True)
    chain([(.2, 2.85, 1.0, .13), (.42, 2.2, 1.5, .1), (.5, 1.3, 1.75, .04)], 1, True); chain([(.42, 2.2, 1.5, .08), (.75, 2.3, 1.95, .03)], 1, True)   # 뿔
    chain([(.25, 4.3, .5, .06), (.9, 4.1, .75, .05), (1.5, 3.0, .6, .03)], 1, True)     # 수염
    for x, z, l in ((0, 1.1, 1.3), (.35, 1.0, 1.2), (.6, .6, 1.2), (.6, .15, 1.0)):     # 갈기
        chain([(x * .8, 2.8, z * .85, .18), (x * 1.5, 2.8 - l, z * 1.35, .03)], 1, x > 0)
    for i in range(18):
        y = 1.6 - i * .5; r = .5 if y > -2 else max(.12, .5 + (y + 2) * .062)
        chain([(0, y, r * .85, .14), (0, y - .35, r + .42, .03)], 1)                    # 등지느러미
    for y in (.7, -3.2):
        chain([(.35, y, -.1, .25), (.95, y - .1, -.45, .17), (1.0, y + .55, -.8, .13)], 0, True)
        for dx in (-.18, 0, .18): chain([(1.0 + dx, y + .6, -.82, .08), (1.0 + dx * 1.8, y + .95, -.98, .025)], 1, True)
    for dz in (.75, 0, -.6): chain([(0, -7.6, 0, .14), (0, -8.6, dz * .5, .13), (0, -9.4, dz, .02)], 1)

def tiger():
    chain([(0, 1.3, 1.35, .58), (0, .3, 1.35, .5), (0, -1.1, 1.35, .52)])
    chain([(0, 1.4, 1.5, .5), (0, 2.1, 1.85, .46)]); ball(0, 2.25, 1.85, .52)
    chain([(0, 2.5, 1.75, .3), (0, 2.8, 1.72, .24)]); chain([(0, 2.45, 1.45, .22), (0, 2.75, 1.32, .13)]); ball(.3, 2.35, 1.65, .26, 0, True)
    chain([(.33, 2.1, 2.2, .17), (.38, 2.05, 2.42, .08)], 0, True); ball(.2, 2.68, 1.98, .085, 1, True); ball(0, 3.0, 1.8, .09, 1)
    chain([(.14, 2.8, 1.6, .05), (.14, 2.82, 1.4, .015)], 0, True)                      # 송곳니
    chain([(.38, 1.2, 1.1, .32), (.44, 1.75, .65, .22), (.44, 2.35, .5, .17)], 0, True); ball(.44, 2.5, .46, .23, 0, True)
    chain([(.38, -1.15, 1.2, .38), (.46, -1.0, .7, .25), (.46, -1.75, .5, .17), (.46, -2.2, .25, .16)], 0, True); ball(.46, -2.15, .16, .2, 0, True)
    chain([(0, -1.5, 1.5, .14), (0, -2.4, 1.7, .13), (0, -3.1, 2.2, .12), (0, -3.2, 2.8, .13), (0, -2.9, 3.1, .1)])
    for y in (1.6, 1.8): chain([(.45, y, 1.6, .16), (.62, y - .5, 1.5, .05)], 0, True)   # 목털

def phoenix():
    chain([(0, 1.0, .1, .36), (0, 0, 0, .48), (0, -.9, 0, .3)]); chain([(0, 1.0, .2, .3), (0, 1.6, .65, .2), (0, 2.0, .95, .27)])
    chain([(0, 2.2, .95, .15), (0, 2.7, .8, .03)], 1); ball(.2, 2.12, 1.05, .07, 1, True)
    for dx, l in ((0, 1.0), (.2, .85)): chain([(dx, 1.95, 1.15, .07), (dx * 2, 1.5, 1.2 + l * .7, .05), (dx * 3, .8, 1.3 + l, .08)], 1, dx > 0)
    arm = [(.3, .5, .15, .25), (1.4, 1.0, .45, .22), (2.7, .8, .55, .16), (4.0, .1, .45, .07)]
    chain(arm, 0, True)
    for i in range(13):                                                                  # 날개깃
        t = i / 12 * 2.999; k = int(t); f = t - k
        p = [arm[k][j] + (arm[k + 1][j] - arm[k][j]) * f for j in range(3)]; L = 1.5 + .9 * math.sin(i / 12 * math.pi) + i * .04
        out = .05 + i * .06
        chain([(p[0], p[1], p[2], .15), (p[0] + out * .6, p[1] - L * .6, p[2] - .06, .14), (p[0] + out, p[1] - L, p[2] - .12, .03)], 0, True)
        chain([(p[0] + out * .75, p[1] - L * .74, p[2] - .08, .13), (p[0] + out * 1.05, p[1] - L * 1.08, p[2] - .13, .02)], 1, True)
    for x, L in ((0, 5.4), (.5, 4.8), (1.1, 3.9)):                                       # 꼬리깃
        chain([(x * .3, -.8, 0, .14), (x * .9, -.8 - L * .5, .15, .1), (x * 1.5, -.8 - L, -.1, .06)], 0, x > 0)
        ball(x * 1.5, -.8 - L, -.1, .24, 1, x > 0); chain([(x * 1.5, -.8 - L, -.1, .18), (x * 1.6, -1.5 - L, -.1, .02)], 1, x > 0)

def tortoise():
    for i in range(15):                                                                 # 등딱지
        for j in range(21):
            u, v = (i / 14 - .5) * 2, (j / 20 - .5) * 2
            h = 1 - u * u - v * v
            if h > 0: ball(u * 1.35, v * 1.65, .7 + .95 * math.sqrt(h), .16)
    for i in range(40):
        a = i / 40 * 2 * math.pi; ball(math.cos(a) * 1.5, math.sin(a) * 1.8, .72, .17, 1)
    for x, y in ((0, 0), (0, 1), (0, -1), (.75, .5), (.75, -.5)):
        h = math.sqrt(max(0, 1 - (x / 1.35) ** 2 - (y / 1.65) ** 2)); ball(x, y, .82 + .95 * h, .3, 0, x > 0)
    chain([(0, 1.5, .7, .3), (0, 2.2, 1.0, .28), (0, 2.7, 1.15, .36)]); chain([(0, 2.85, 1.1, .26), (0, 3.1, 1.0, .16)]); ball(.26, 2.85, 1.32, .08, 1, True)
    for y in (1.1, -1.1): chain([(1.0, y, .55, .36), (1.5, y * 1.2, .2, .32), (1.6, y * 1.35, -.05, .3)], 0, True)
    chain([(0, -1.6, .6, .18), (0, -2.3, .45, .04)])
    pts = []                                                                            # 등을 한 바퀴 반 감고 머리를 든 뱀
    for i in range(34):
        t = i / 33; a = -math.pi / 2 + t * math.pi * 3
        R = 1.72 - .95 * t; pts.append((math.cos(a) * R, math.sin(a) * R * 1.12, .95 + 1.05 * t + .1, .07 + .14 * min(1, t * 2)))
    chain(pts, 1)
    e = pts[-1]
    chain([e, (.1, -.2, 2.6, .22), (0, -.7, 3.2, .21), (0, -.4, 3.8, .22), (0, .3, 3.9, .3)], 1); chain([(0, .4, 3.88, .27), (0, .85, 3.75, .15)], 1)
    ball(.2, .55, 4.05, .07, 0, True)

bpy.ops.wm.read_factory_settings(use_empty=True)
tpl_me = None; out = []
for name, fn, vox, tris in (('dragon', dragon, .05, 5200), ('tiger', tiger, .045, 4200), ('phoenix', phoenix, .05, 5200), ('tortoise', tortoise, .06, 4600)):
    balls.clear(); fn()
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=1); t = bpy.context.object
    base = np.array([v.co[:] for v in t.data.vertices]); faces = np.array([p.vertices[:] for p in t.data.polygons]); bpy.data.objects.remove(t)
    B = np.array(balls)
    V = (base[None] * B[:, None, 3:4] + B[:, None, :3]).reshape(-1, 3)
    F = (faces[None] + (np.arange(len(B)) * len(base))[:, None, None]).reshape(-1, 3)
    me = bpy.data.meshes.new(name); me.from_pydata(V.tolist(), [], F.tolist()); ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob; ob.select_set(True)
    m = ob.modifiers.new('r', 'REMESH'); m.mode = 'VOXEL'; m.voxel_size = vox
    m = ob.modifiers.new('s', 'SMOOTH'); m.iterations = 4; m.factor = .5
    bpy.ops.object.modifier_apply(modifier='r'); bpy.ops.object.modifier_apply(modifier='s')
    n = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    m = ob.modifiers.new('d', 'DECIMATE'); m.ratio = min(1, tris / n); bpy.ops.object.modifier_apply(modifier='d')
    me = ob.data
    col = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
    for i, v in enumerate(me.vertices):
        p = np.array(v.co); d = np.linalg.norm(B[:, :3] - p, axis=1) - B[:, 3]; a = float(B[int(np.argmin(d)), 4])
        if name == 'tiger' and a == 0:                                                  # 줄무늬
            x, y, z = p
            s = math.sin(y * 7.5 + abs(x) * 2.5 + math.sin(z * 4) * .7)
            if s > .55 and z > .55 and abs(x) > .04 and y < 2.35: a = 1.0
            if y < -2.2 and z > 1.5: a = 1.0 if math.sin((y - z) * 8) > .2 else 0.0
        col.data[i].color = (a, a, a, 1)
    for p in me.polygons: p.use_smooth = True
    me.materials.append(bpy.data.materials.get('v') or bpy.data.materials.new('v'))
    me.color_attributes.active_color = col; out.append(ob); ob.select_set(False)
    print('BEAST', name, len(balls), n, len(me.polygons), [round(v, 2) for v in ob.dimensions])
bpy.ops.export_scene.gltf(filepath=DST, export_format='GLB', export_animations=False, export_yup=True, export_texcoords=False, export_colors=True, export_materials='PLACEHOLDER')
# 확인용 그림
if len(sys.argv[sys.argv.index('--') + 1:]) > 1:
    for i, o in enumerate(out):
        o.location = ((i % 2) * 11, -(i // 2) * 11, 0); o.rotation_euler = (0, 0, -2.5 if True else 0)
        mat = bpy.data.materials.new(o.name); mat.use_nodes = True; nt = mat.node_tree; bs = nt.nodes['Principled BSDF']; vc = nt.nodes.new('ShaderNodeVertexColor'); vc.layer_name = 'Color'
        mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.inputs[6].default_value = {'dragon': (.05, .25, 1, 1), 'tiger': (.8, .85, .95, 1), 'phoenix': (1, .1, .02, 1), 'tortoise': (.06, .1, .4, 1)}[o.name]
        mx.inputs[7].default_value = {'dragon': (.6, .95, 1, 1), 'tiger': (.03, .04, .08, 1), 'phoenix': (1, .7, .1, 1), 'tortoise': (.1, .7, .6, 1)}[o.name]
        nt.links.new(vc.outputs[0], mx.inputs[0]); nt.links.new(mx.outputs[2], bs.inputs['Base Color']); o.data.materials[0] = mat
    cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); bpy.context.collection.objects.link(co); tgt = Vector((5.5, -5.5, 1)); co.location = tgt + Vector((0, -1, .65)).normalized() * 60
    co.rotation_euler = (tgt - co.location).to_track_quat('-Z', 'Y').to_euler(); cam.type = 'ORTHO'; cam.ortho_scale = 25
    su = bpy.data.lights.new('s', 'SUN'); su.energy = 3; so = bpy.data.objects.new('s', su); so.rotation_euler = (.6, -.5, 0); bpy.context.collection.objects.link(so)
    w = bpy.data.worlds.new('w'); w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.6, .7, .8, 1); sc = bpy.context.scene; sc.world = w
    sc.camera = co; sc.render.engine = 'CYCLES'; sc.cycles.samples = 12; sc.cycles.use_denoising = False; sc.render.resolution_x = 1200; sc.render.resolution_y = 800; sc.view_settings.view_transform = 'Standard'
    sc.render.filepath = sys.argv[-1]; bpy.ops.render.render(write_still=True)
