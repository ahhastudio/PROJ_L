"""Raid aftermath. Rebuild with Blender 4.0, no external character files needed.
blender -b --factory-startup --python-exit-code 1 -P tools/bake-repairs.py -- - - public/assets
"""
import os
import sys
from math import cos, sin, pi
from random import Random

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cottage import Prop, sleeping_house
from lazykit import OUT, bpy
from softmesh import Sculpt, circle

bpy.ops.wm.read_factory_settings(use_empty=True)
for name in ('houseWreck', 'housePatch'):
    sleeping_house(Prop(), name)

rng = Random(511)
pick, rand = rng.choice, rng.uniform
brick = ['de7052', 'bd4d3b', 'ff9964']
wood = ['ad6134', 'cd8142', 'e1a156']
leaves = ['a2c834', 'ebb439', '78a63d', 'eb762e']
clay, dirt, ink = 'ae7348', '825139', '493241'


def cluster(name, draw):
    mesh = Prop()
    draw(Sculpt(mesh))
    mesh.done(name)


def timber(s, x, y, a, z=.18, size=1):
    # One snapped end, a visible knot and a lighter cut face.
    def at(u,v,h):
        return (x+size*(u*cos(a)-v*sin(a)), y+size*(v*cos(a)+u*sin(a)), z+size*h)
    edge = [(-1,-.18),(.94,-.18),(.65,-.09),(1.04,0),(.71,.03),(.83,.18),(-1,.18)]
    s.surface([[at(u,v,h) for u,v in edge] for h in (-.105,.105)],
              lambda j,k: 'ffd08b' if k in (1,2,3,4) else 'b36b38')
    s.bun(at(-.76,.02,.11),(.06,.06,.042),ink,n=8)
    s.bun(at(-.08,.04,.11),(.4,.024,.012),'874629',.6,(0,0,a),8)


def scatter(s,x,y,n=5):
    for j in range(n):
        a, r = rand(0,2*pi),rand(.28,1.1)
        p,q = x+cos(a)*r,y+sin(a)*r
        if j%2:
            s.bun((p,q,.135),(.31,.17,.14),pick(brick),.36,(rand(-.2,.2),rand(-.22,.22),a),8)
        else:
            s.bun((p,q,.107),(.16,.13,.13),pick(['b68966','ffdc99','84625a']),.73,(0,.34,a),8)


def spillage(s):
    # Fallen chimney cap. Facing the front lane, it shows the same hollow brickwork as the roof.
    start=len(s.mesh.v)
    s.stack([(0,.48,.47),(.42,.48,.47),(.47,.6,.56),(.86,.6,.56),(.94,.56,.54),
             (.945,.36,.33),(.60,.32,.32)],lambda j,k: ink if j==5 else 'ffe8bd' if j in (1,3,4) else brick[1],.55,16)
    for v in s.mesh.v[start:]:
        v.y,v.z=5.22+.32*v.y+.948*v.z,.67-.948*v.y+.32*v.z
        v.x+=5.61
    # An overturned wash pail and its handle.
    start=len(s.mesh.v)
    s.stack([(0,.32,.32),(.05,.37,.37),(.14,.38,.38),(.67,.46,.46),(.78,.48,.48),
             (.80,.41,.41),(.14,.32,.32)],lambda j,k: '467680' if j==5 else '4abbb4' if j==2 else 'fee6ac',1,16)
    s.sweep([(.49*cos(t),.66*sin(t),.64,.042) for t in circle(20)[:11]],ink,7,1)
    for v in s.mesh.v[start:]:
        v.x,v.y,v.z=-5.89+v.z,6.63+v.x,.49+v.y
    # A pair of torn pillows with little puffs of stuffing.
    for x,y,a in [(2.5,8.35,.2),(-5.85,-3.9,-.65)]:
        s.bun((x,y,.25),(.80,.55,.26),'fff2cd',.62,(0,0,a),14)
        s.bun((x-.23,y,.30),(.139,.542,.239),'63b7b0',.49,(0,0,a),12)
        for i in range(10):
            r=rand(.09,.21)
            s.bun((x+rand(.46,1.66),y+rand(-.38,.5),r*.9),(r,r,r*.92),'fff6e4',n=8)
    for x,y,a in [(-4.76,4.15,.21),(6,4.4,-.39),(4.83,-3.6,-.21),(-3.4,8.7,.39),
                  (-7.12,.84,1.12),(1.7,-5.43,.7),(-1.3,11.95,-.54),(7.7,-.6,1.77)]:
        timber(s,x,y,a)
        timber(s,x+.18,y-.15,a+1.01,.4,.81)
        scatter(s,x,y,7)


def rubble(s):
    for x,y,a in [(-2,4.3,.24),(4.23,6.95,.6),(1.01,9.63,2.57),(-4.6,-1.58,2),
                  (-1.45,-6.1,-.39),(5.6,-1.33,1.19),(-5.9,7.84,.44),(-7,-6.46,.65)]:
        timber(s,x,y,a,.15,.72)
        scatter(s,x,y)
    # Vegetables spilled off the garden cart.
    for x,y in [(-3,6.8),(3.82,4.56),(6.42,-3.94),(-3.1,-5.3)]:
        s.bun((x,y,.23),(.33,.34,.29),'619437',n=10)
        for t in circle(5):
            s.bun((x+.2*cos(t),y+.2*sin(t),.271),(.15,.19,.24),pick(['a9db51','86bb3f']),.84,(0,.33,t),8)
        s.sweep([(x+.33,y+.25,.1,.009),(x+.71,y,.17,.155),(x+.92,y-.1,.19,.136)],'ff8338',9)
        for i in range(3):
            s.bun((x+1.04,y-.19,.25+i*.068),(.23,.065,.07),leaves[2],.73,(0,-.26,i*.46-.66),8)


def litter(s):
    for x,y in [(-4.1,4.81),(4.15,4.72),(.5,5.67),(1.3,10.55),(-6.22,2.4),
                (7.32,1.78),(4.2,-5.4),(-2.6,-4.4),(-4.4,8.6),(-1,8.95)]:
        for i in range(10):
            a,r=rand(0,2*pi),rand(.1,1.05)
            h=rand(.08,.21) if r<.53 else .07
            s.bun((x+r*cos(a),y+r*sin(a),h),(.238,.122,.04),pick(leaves),.8,
                  (rand(-.41,.41),rand(-.57,.57),a),6)


def tracks(s):
    # Ragged scuffs and a trail of three-toed footprints on the grass.
    for x,y in [(-4.5,4.36),(4.97,4.59),(-5.33,6.68),(2.35,8.55),(-3.15,8.54),
                (-6,1.3),(-3,-5),(4,-4),(6.44,-.64),(-1.35,11.9),(.25,5.5)]:
        radii=[rand(.56,1.08) for t in circle(18)]
        s.surface([[(x+1.25*r*u*cos(t),y+.85*r*u*sin(t),z) for r,t in zip(radii,circle(18))]
                   for z,u in [(.025,1.06),(.065,1),(.076,.79)]],
                  lambda j,k: clay if j==0 else dirt)
    for i in range(10):
        a=.41*i
        x,y=2.15+sin(a)*1.15+.33*(-1)**i,12.76-i*.91
        s.bun((x,y,.09),(.205,.29,.028),dirt,.78,n=8)
        for j in (-1,0,1):
            s.bun((x+j*.162,y-.28+.059*abs(j),.092),(.07,.10,.022),dirt,n=6)


for name,fn in [('yardSpill',spillage),('yardRubble',rubble),('yardLeaves',litter),('yardMud',tracks)]:
    cluster(name,fn)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT,'repairs.glb'),export_format='GLB',export_animations=False,
                         export_yup=True,export_texcoords=False,export_colors=True,export_materials='PLACEHOLDER')
