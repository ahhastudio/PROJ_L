"""blender -b --factory-startup -P tools/preview-lazy.py -- .astra/before before [heroes house beasts]"""

import math
import os
import sys

import bpy
from mathutils import Vector

src, tag, *groups = sys.argv[sys.argv.index('--') + 1 :]
groups = groups or ['heroes', 'house', 'beasts']
hero_names = ('sword', 'archer', 'mage', 'priest')
palette = {
    'dragon': ('1f7bff', 'b8f4ff'),
    'tiger': ('e9f1ff', '1c2740'),
    'phoenix': ('ff3d12', 'ffd23a'),
    'tortoise': ('24358f', '2fd6bd'),
}


def load(name):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.abspath(f'{src}/{name}.glb'))
    return [o for o in bpy.data.objects if o not in before]


def outline(o, width):
    # Only shade the back of the expanded shell, leaving the painted face alone.
    ink = bpy.data.materials.get('Hull')
    if not ink:
        ink = bpy.data.materials.new('Hull')
        ink.use_nodes = True
        nt = ink.node_tree
        mix = nt.nodes.new('ShaderNodeMixShader')
        black = nt.nodes.new('ShaderNodeEmission')
        black.inputs[0].default_value = (0.012, 0.007, 0.009, 1)
        visible = nt.nodes.new('ShaderNodeMath')
        visible.operation = 'MAXIMUM'
        nt.links.new(nt.nodes.new('ShaderNodeNewGeometry').outputs['Backfacing'], visible.inputs[0])
        nt.links.new(nt.nodes.new('ShaderNodeLightPath').outputs['Is Shadow Ray'], visible.inputs[1])
        nt.links.new(visible.outputs[0], mix.inputs[0])
        nt.links.new(black.outputs[0], mix.inputs[1])
        nt.links.new(nt.nodes.new('ShaderNodeBsdfTransparent').outputs[0], mix.inputs[2])
        nt.links.new(mix.outputs[0], nt.nodes['Material Output'].inputs[0])
    o.data.materials.append(ink)
    mod = o.modifiers.new('Ink', 'SOLIDIFY')
    mod.offset = -1
    mod.thickness = -width
    mod.use_flip_normals = True
    mod.use_rim = False
    mod.material_offset = len(o.data.materials) - 1


def paint(o):
    mat = bpy.data.materials.new(o.name)
    mat.use_nodes = True
    nt = mat.node_tree
    color = nt.nodes.new('ShaderNodeVertexColor').outputs[0]
    if o.name in palette:
        ramp = nt.nodes.new('ShaderNodeValToRGB')
        ramp.color_ramp.interpolation = 'EASE'
        for stop, hexc, pos in zip(ramp.color_ramp.elements, palette[o.name], (0.35, 0.65)):
            stop.position = pos
            stop.color = (*[(int(hexc[i : i + 2], 16) / 255) ** 2.2 for i in (0, 2, 4)], 1)
        rgb = nt.nodes.new('ShaderNodeSeparateColor')
        nt.links.new(color, rgb.inputs[0])
        nt.links.new(rgb.outputs[0], ramp.inputs[0])
        color = ramp.outputs[0]
    nt.links.new(color, nt.nodes['Principled BSDF'].inputs[0])
    o.data.materials.clear()
    o.data.materials.append(mat)


def setup():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.world = bpy.data.worlds.new('Ivory')
    sc.world.use_nodes = True
    nt = sc.world.node_tree
    bg = nt.nodes['Background']
    bg.inputs[0].default_value = (0.97, 0.97, 0.94, 1)
    add = nt.nodes.new('ShaderNodeMath')
    add.operation = 'MULTIPLY_ADD'
    add.inputs[1].default_value = 0.63
    add.inputs[2].default_value = 0.37
    nt.links.new(nt.nodes.new('ShaderNodeLightPath').outputs['Is Camera Ray'], add.inputs[0])
    nt.links.new(add.outputs[0], bg.inputs[1])
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 5
    sc.cycles.max_bounces = 0
    sc.cycles.transparent_max_bounces = 24
    sc.cycles.use_denoising = False
    sc.render.resolution_x, sc.render.resolution_y = 1600, 1000
    sc.view_settings.view_transform = 'Standard'
    bpy.ops.object.camera_add()
    sc.camera = bpy.context.object
    bpy.ops.object.light_add(type='SUN')
    sun = bpy.context.object
    sun.data.energy = 1.55
    sun.data.angle = 0.15
    return sc, sc.camera, sun


def view(name, direction, span, target=(0, 0, 0), perspective=False):
    v = Vector(direction)
    cam.location = Vector(target) + (v if perspective else v.normalized() * 60)
    q = (-v).to_track_quat('-Z', 'Y')
    cam.rotation_euler = q.to_euler()
    sun.rotation_euler = (q @ Vector((0.55, -0.75, -1))).to_track_quat('-Z', 'Y').to_euler()
    cam.data.type = 'PERSP' if perspective else 'ORTHO'
    cam.data.ortho_scale = span
    cam.data.lens = 36 * v.length / span
    return q


def render(name):
    # A little fill light keeps shadows readable like the two-tone game shader.
    for mat in bpy.data.materials:
        if not mat.use_nodes:
            continue
        nt = mat.node_tree
        bs = nt.nodes.get('Principled BSDF')
        if not bs:
            continue
        c = bs.inputs[0]
        if c.is_linked:
            nt.links.new(c.links[0].from_socket, bs.inputs['Emission Color'])
        else:
            bs.inputs['Emission Color'].default_value = c.default_value
        bs.inputs['Emission Strength'].default_value = 0.32
    sc.render.filepath = os.path.abspath(f'.astra/preview/{name}-{tag}.png')
    bpy.ops.render.render(write_still=True)


if 'heroes' in groups:
    sc, cam, sun = setup()
    arms = []
    for hero in hero_names:
        objects = load(hero)
        arm = next(o for o in objects if o.type == 'ARMATURE')
        arms.append(arm)
        for o in objects:
            if o.type == 'MESH' and not o.name.startswith('LazyFace'):
                outline(o, 0.02)
    for obj in load('hero-anims'):
        obj.hide_render = True
    run = next(a for a in bpy.data.actions if a.name.startswith('Running_A'))
    print('RUN', run.name, run.frame_range[:], run.fcurves[0].data_path)
    for name, angle, span in [
        ('heroes-front', -30, 7.5),
        ('heroes-back', 150, 7.5),
        ('heads-close', -6, 5.9),
        ('heroes-run', -38, 6.6),
    ]:
        heads = name == 'heads-close'
        a = math.radians(angle)
        q = view(name, (math.sin(a), -math.cos(a), 0.04), span)
        for i, arm in enumerate(arms):
            if name == 'heroes-run':
                arm.animation_data_create().action = run
                sc.frame_set(round(run.frame_range[0] + 0.5 * (run.frame_range[1] - run.frame_range[0])))
            x = (i % 2 - 0.5) * 2.1 if heads else (i - 1.5) * span / 4
            z = (0.86 if i < 2 else -0.84) if heads else 0
            arm.location = q @ Vector((x, z, 0)) - Vector((0, 0, 1.69 if heads else 1.2))
            for o in arm.children:
                o.hide_render = heads and o.name.startswith('LazyBody')
        render(name)

if 'house' in groups:
    sc, cam, sun = setup()
    for o in load('lumpy'):
        if o.name == 'house':
            paint(o)
            outline(o, 0.05)
        else:
            o.hide_render = True
    for name, pos, span in [
        ('house-front', (30, 0, 21), 19),
        ('house-ground', (13, -9, -2.4), 17),
        ('house-back', (-13, 10, 2), 18.5),
    ]:
        view(name, pos, span, (0, 0.35, 4), True)
        render(name)

if 'beasts' in groups:
    sc, cam, sun = setup()
    obs = {o.name: o for o in load('beasts')}
    for o in obs.values():
        paint(o)
        outline(o, 0.05)
    for name, direction in [('beasts-side', (1, 0, 0.14)), ('beasts-34', (0.82, 1, 0.77))]:
        q = view(name, direction, 32)
        for i, kind in enumerate(palette):
            o = obs[kind]
            o.scale = ((1, 1.82, 1.08, 1.61)[i],) * 3
            # Keep the spread of the wings legible in profile.
            o.rotation_euler.z = -0.38 if kind == 'phoenix' and name == 'beasts-side' else 0
            center = sum((Vector(p) for p in o.bound_box), Vector()) / 8
            o.location = (
                q @ Vector(((i % 2 - 0.5) * 16, 4.8 if i < 2 else -4.38, 0))
                - o.rotation_euler.to_matrix() @ center * o.scale.x
            )
        render(name)
