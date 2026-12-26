"""Original yard houses, +X faces the gate, Z up. No external input models.
blender -b --factory-startup --python-exit-code 1 -P tools/bake-homes.py -- - - public/assets
"""
import os
import sys
from math import sin, cos, pi
from mathutils import Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cottage import Prop, sleepy_eye, yawning_door, plank
from lazykit import OUT, bpy
from softmesh import Sculpt

bpy.ops.wm.read_factory_settings(use_empty=True)
INK, DARK, OAK, HONEY, IVORY = '372237', '562e32', '9c5230', 'dc893e', 'fff0c4'
GOLD, RED, TEAL, SKY, LEAF = 'ffc239', 'cf3831', '167d79', '89e1e2', '55a73b'
SIDES = (-1, 1)


class Joinery(Sculpt):
    """Bevelled planks. Colour changes over the shared bevels rather than flat outlines."""
    def box(self, center, size, color, roll=0, rot=0):
        a,b,c = (.5*v for v in size)
        bevel = min(.064, .35*min(a,b,c))
        u = Vector((cos(rot),sin(rot),0))
        v = Vector((-sin(rot)*cos(roll),cos(rot)*cos(roll),sin(roll)))
        n = u.cross(v)
        rows = []
        for h,k in [(-c,bevel),(-c+bevel,0),(c-bevel,0),(c,bevel)]:
            x,y = a-k,b-k
            rows.append([Vector(center)+u*i+v*j+n*h for i,j in [
                (x,y-bevel),(x-bevel,y),(-x+bevel,y),(-x,y-bevel),
                (-x,-y+bevel),(-x+bevel,-y),(x-bevel,-y),(x,-y+bevel)]])
        self.surface(rows,color)

    def beam(self, a, b, r, color):
        self.sweep([(*a,r),(*b,r)],color,8,1)

    def post(self, x,y,bottom,top,r,color):
        self.box((x,y,(top+bottom)/2),(r,r,top-bottom),color)

    def flowerpot(self,x,y,z,scale,flowers=True):
        self.stack([(z+h*scale,r*scale,r*scale,x,y) for h,r in
                    [(0,.25),(.48,.37),(.5,.42),(.63,.42),(.64,.34),(.58,.32)]],
                   lambda j,k: [OAK,'df6736','f9924f',IVORY,DARK][j],1,10)
        for i in range(6):
            a=i*pi/3
            self.bun((x+.22*scale*cos(a),y+.22*scale*sin(a),z+.82*scale),
                     (.145*scale,.14*scale,(.35 if flowers else .59)*scale),
                     [LEAF,'238052','91bd31'][i%3],.87,(0,.84,a),8)
            if flowers:
                self.bun((x+.31*scale*cos(a),y+.31*scale*sin(a),z+(1+.12*(i%2))*scale),
                         (.16*scale,)*3, ['ff5259','fff1b0','f52c68'][i%3],n=8)


def expression(name):
    b=Prop()
    s=Joinery(b)
    for sign in SIDES:
        sleepy_eye(s, sign, name=='Wreck')
        if name!='Intact':
            for k in SIDES:
                plank(s,(-.25,sign*(3.59+k*.07),2.25),k*.69,1.38,sign)
            for y,z in [(1.5,.83),(2.07,.83),(1.81,1.16)]:
                s.box((3.07,sign*y,z),(.16,.53,.27),'bd6443')
    yawning_door(s)
    if name=='Wreck':
        s.box((3.55,.14,1.41),(.16,2.57,.38),HONEY,.41)
        for i in SIDES:
            s.bun((3.65,.14+i*.91,1.41+i*.39),(.05,.08,.08),DARK,n=8)
        for path in [[(2.03,1.38),(2.37,1.74),(2.2,2.1),(2.55,2.45)],
                     [(-2.34,1),(-2.18,1.36),(-2.53,1.61),(-2.38,1.87)]]:
            s.sweep([(3.12-.07*(z-1.4)**2,y,z,.068-i*.013) for i,(y,z) in enumerate(path)],DARK,7,1)
    if name=='Patch':
        s.box((3.2,1.85,2.05),(.1,1.13,.38),GOLD,-.3)
        s.box((3.27,1.85,2.05),(.08,.41,.35),IVORY,-.3)
    b.done('home'+name)


def shell(s,style):
    wall,trim,base={
        'us': ('ffd589',IVORY,'598091'), 'de':('ffe8b0',DARK,'a37359'),
        'es': ('fff3da','297ca9','3675a6'), 'br':('ffb524','188e82','236168'),
        'tr': ('fff1cb','77382b','958172'), 'jp':('f9dcad','5a3229','71707a'),
        'cn': ('ffe2ac','b52525','695761'), 'kr':('fff0cc','8b4425','87808a')
    }[style]
    s.stack([(0,2.99,3.14),(.13,3.18,3.31),(.49,3.18,3.31),(.59,3.1,3.23)],base,.27,32)
    s.stack([(.48,3.,3.12),(1.43,3.11,3.21),(2.32,3.025,3.18),
             (3.28,2.81,3.13,-.05,0),(4.36,2.7,3.05,-.11,0),(4.56,2.68,3)],wall,.36,40)
    s.box((-.14,0,4.22),(6.3,6.66,.24),trim)
    s.box((-.06,0,.62),(6.27,6.58,.19),trim)
    for sign in SIDES:
        y=2.99*sign
        for x in (-2.79,2.68):
            s.post(x,y,.48,4.36,.34,trim)
            s.box((x,y,.77),(.48,.41,.38),base)
            s.box((x,y,3.97),(.46,.46,.25),OAK if style=='us' else trim)
        # Side windows sit behind the planks in both repair stages.
        if style=='cn':
            for h,r,c in [(3.15,1.24,DARK),(3.26,1.14,RED),(3.31,.99,GOLD)]:
                s.bun((-.25,h*sign,2.25),(r,.12,r),c,1,n=20)
            for i in SIDES:
                s.box((-.25+i*.4,3.44*sign,2.25),(.095,.1,1.84),DARK)
                s.box((-.25,3.44*sign,2.25+i*.4),(1.84,.1,.095),DARK)
            continue
        s.box((-.25,3.14*sign,2.25),(2.49,.36,2.24),trim)
        s.box((-.25,3.32*sign,2.25),(2.15,.13,1.93),DARK)
        s.box((-.25,3.4*sign,2.25),(1.99,.07,1.77),SKY if style in ('us','br','es') else 'ffce71')
        count={'jp':7,'kr':5,'tr':5}.get(style,1)
        bars=IVORY if style=='us' else trim
        for i in range(count):
            s.box((-.25+2*((i+1)/(count+1)-.5),3.45*sign,2.25),(.075 if count>1 else .13,.1,1.85),bars)
        for z in ([1.7,2.25,2.8] if count>1 else [2.25]):
            s.box((-.25,3.45*sign,z),(2.12,.09,.09),bars)
        s.box((-.25,3.26*sign,1.1),(2.88,.51,.19),OAK)
        if style in ('us','es','br'):
            for i in SIDES:
                s.box((-.25+1.67*i,3.15*sign,2.24),(.69,.18,2.06),TEAL if style!='es' else '2566aa')
                for k in range(4):
                    s.box((-.25+1.67*i,3.265*sign,1.65+k*.4),(.55,.1,.065),SKY)
    # Back door and two glowing panes are visible from the southern approach.
    s.box((-3.06,0,1.69),(.24,1.47,2.52),trim)
    s.box((-3.19,0,1.66),(.11,1.23,2.29),OAK)
    s.bun((-3.29,.43,1.55),(.11,.11,.11),GOLD,n=8)
    for i in SIDES:
        s.box((-3.04,1.68*i,2.44),(.28,1.17,1.41),trim)
        s.box((-3.21,1.68*i,2.44),(.1,.94,1.17),GOLD)
        s.box((-3.28,1.68*i,2.44),(.08,.1,1.22),trim)
        s.box((-3.28,1.68*i,2.44),(.08,1.02,.1),trim)


def flue(s,x,y,z,color):
    s.stack([(h,r,r,x,y) for h,r in [(4.5,.41),(z-.44,.38),(z-.42,.49),
             (z-.1,.49),(z,.45),(z,.29),(z-.34,.29)]],
            lambda j,k: [color,DARK,color,IVORY,DARK,INK][j],.32,12)


def gable(s,h,wall,edge,tiles,curve=0):
    # Horizontal rings make a gently bowed gable rather than a flat triangular prism.
    s.stack([(4.,3.04,3.13),(4.49,3.11,3.26),(h-.24,3.04,.13)],wall,.13,24)
    for sign in SIDES:
        def pt(x,t):
            return (x,sign*3.82*t,h-(h-4.46)*t-curve*sin(t*pi)+.15*(x/3.54)**2)
        def row(t,d):
            return [(x,y,z+d) for x,y,z in [pt(-3.58,t),pt(3.58,t)]]
        s.surface([row(i/10,0)+row(i/10,-.27)[::-1] for i in range(11)],tiles[0])
        for x in SIDES:
            s.sweep([(*pt(x*3.56,i/5),.185) for i in range(6)],edge,10,2)
        for i in range(14):
            x=-3.35+i*.515
            s.sweep([(*pt(x,k/5),.135) for k in range(6)],tiles[1+i%2],8,1)
        s.beam(pt(-3.58,1),pt(3.58,1),.16,edge)
    s.beam((-3.75,0,h+.18),(3.75,0,h+.18),.22,tiles[1])


def attic(s,z,trim):
    for x in SIDES:
        for d,r,c in [(3.07,.71,trim),(3.21,.55,DARK),(3.26,.45,GOLD)]:
            s.bun((x*d,0,z),(.116,r,r),c,1,n=16)
        s.box((3.39*x,0,z),(.07,.97,.09),trim)
        s.box((3.39*x,0,z),(.07,.09,.97),trim)


def porch(s,accent):
    s.box((3.03,0,.14),(2.1,7.42,.28),OAK)
    for i in SIDES:
        y=i*3.24
        s.post(3.74,y,.19,4.41,.25,accent)
        s.box((3.74,y,.68),(.42,.42,.9),accent)
        s.box((3.74,y,3.82),(.39,.39,.24),accent)
        for z in (.46,1.22):
            s.box((3.77,2.31*i,z),(.16,2.1,.13),accent)
        for k in range(5):
            s.post(3.77,i*(1.37+.381*k),.45,1.25,.1,accent)
        s.beam((3.73,y,3.43),(3.73,y-i*.79,4.22),.093,accent)
    s.box((3.42,0,4.31),(1.65,7.76,.22),accent)


def american(s,r):
    porch(s,IVORY)
    gable(r,6.94,'438d9d',IVORY,('274463','39708b','336585'))
    for i in SIDES:
        r.box((3.13*i,0,4.56),(.23,6.74,.24),IVORY)
        for k in range(4):
            r.box((3.12*i,0,4.84+.41*k),(.12,5.04-k*1.18,.065),'2a647d')
    attic(r,5.48,IVORY)
    flue(r,-1.76,-1.83,7.51,'c94935')
    # Cream rocking chair and a red cushion on the porch.
    for y in (1.71,2.52):
        s.sweep([(2.71,y,.51,.06),(3.31,y,.36,.06),(3.89,y,.49,.06)],IVORY,8)
        for x in (3,3.65):
            s.post(x,y,.4,1.4,.1,IVORY)
        s.box((3.32,y,1.41),(.87,.13,.15),IVORY)
    for i in range(5):
        s.beam((2.995,1.71+.207*i,.87),(2.78,1.71+.207*i,2.11),.066,IVORY)
    s.box((2.78,2.11,2.1),(.16,1.02,.19),IVORY)
    s.box((3.33,2.11,.96),(.85,.98,.14),IVORY)
    s.bun((3.33,2.11,1.14),(.42,.44,.13),'d43b33',.51,n=12)
    for i in SIDES:
        s.flowerpot(-.23,3.51*i,1.18,.91)
        # Stars on the porch fascias.
        for j in range(5):
            a,b=2*pi*j/5,2*pi*(j+2)/5
            s.beam((4.245,2.92*i+.31*sin(a),4.35+.31*cos(a)),
                   (4.245,2.92*i+.31*sin(b),4.35+.31*cos(b)),.05,'d43b33')


def german(s,r):
    gable(r,8.16,'ffdc95',DARK,('a02d27','db4530','e85634'),.24)
    for i in SIDES:
        r.box((i*3.1,0,4.58),(.24,6.85,.26),DARK)
        for j in SIDES:
            r.beam((3.18*i,.13*j,7.74),(3.18*i,3.08*j,4.62),.137,DARK)
            r.beam((3.17*i,1.47*j,4.61),(3.17*i,1.47*j,6.29),.105,DARK)
            r.beam((3.19*i,1.45*j,5.66),(3.19*i,2.37*j,4.56),.094,DARK)
            for k in SIDES:
                s.beam((j*1.09,3.18*i,2.22+k*1.43),(j*2.75,3.09*i,2.22-k*1.43),.11,DARK)
        r.post(i*3.14,0,4.61,7.84,.2,DARK)
        r.box((i*3.14,0,6.44),(.22,2.61,.18),DARK)
        s.box((-.25,3.39*i,1.04),(2.48,.78,.55),OAK)
        for k in range(3):
            s.flowerpot(-1.01+.75*k,3.44*i,1.12,.79)
        s.flowerpot(3.02,2.55*i,.04,1.18)
    attic(r,5.55,DARK)
    flue(r,-1.72,1.66,7.93,'b7482c')


def hip(s,z,h,a,b,ridge,colors,trim,bow=0,kick=0,raised=False):
    # Each course follows the same bent eave from the ridge to its corner caps.
    for side in range(4):
        sign=1 if side<2 else -1
        def pt(u,t,d=0):
            w=ridge*(1-t)+b*t
            x,y=(sign*a*t,w*u) if side%2==0 else (a*t*u,sign*w)
            return (x,y,z+h*(1-t)-bow*sin(pi*t)+kick*(t*u)**2+.19*kick*u*u*(1-t)+d)
        steps=7 if bow else 3
        for i in range(steps):
            t=i/steps
            def section(u):
                return [pt(u,t),pt(u,(i+1)/steps,.045),pt(u,(i+1)/steps,-.21),pt(u,t,-.24)]
            s.surface([section(k/8) for k in range(-8,9)],
                      lambda j,k: colors[0] if k==0 else DARK)
        for d,w,c in [(-.21,.13,trim),(-.034,.097,colors[1])]:
            s.sweep([(*pt(i/6,1,d),w) for i in range(-6,7)],c,8,1)
        for i in range(-7,8):
            u=i/8
            start=0 if side%2==0 else .21
            s.sweep([(*pt(u,start+(1-start)*j/steps,.045),.049+.062*j/steps)
                     for j in range(steps+1)],colors[1+i%2],7,1)
            if raised:
                s.bun(pt(u,1,.02),(.104,.104,.104),IVORY,n=6)
        if side%2==0:
            for i in SIDES:
                s.sweep([(*pt(i,j/steps,.105),.165) for j in range(steps+1)],colors[1],9,1)
    s.sweep([(0,ridge*u,h+z+.11+.19*kick*u*u,.215) for u in (-1.12,-.6,0,.6,1.12)],colors[1],10,2)


def spanish(s,r):
    hip(r,4.54,1.53,3.48,3.82,1.95,('be4829','ee6532','e5763b'),IVORY)
    # White bell gable, little brass bell, painted blue ceramic tile frieze.
    for i in SIDES:
        r.post(2.63,i*.68,4.47,6.49,.4,'fff3db')
        r.box((2.64,i*.68,6.46),(.7,.65,.22),'26759d')
        s.flowerpot(3.17,i*2.74,0,1.16)
        for k in range(8):
            s.box((k*.65-2.24,i*3.31,.65),(.33,.1,.33),IVORY,0,0)
    r.sweep([(2.64,-.68*cos(t*pi/10),6.43+.74*sin(t*pi/10),.232)
             for t in range(11)],'fff3db',12,1)
    r.sweep([(2.65,-.68*cos(t*pi/10),6.47+.74*sin(t*pi/10),.072)
             for t in range(11)],'c65932',9,1)
    r.stack([(z,a,a,2.71,0) for z,a in [(5.72,.42),(5.88,.43),(5.97,.32),(6.41,.28),(6.57,.12)]],GOLD,1,14)
    r.post(2.71,0,6.51,7.08,.119,DARK)
    r.bun((2.71,0,5.7),(.14,)*3,DARK,n=8)
    s.beam((3.05,-2.88,1.17),(3.05,-2.88,4.25),.09,LEAF)
    for i in range(9):
        y=-2.98+.13*sin(i*.92)
        z=4.26-.32*i
        for j in SIDES:
            s.bun((3.04,y+j*.21,z),(.27,.34,.29),['a62060','ed3669','fa67a2'][i%3],n=8)
            s.bun((3.11,y-j*.3,z+.24),(.11,.29,.134),LEAF,rot=(.46*j,0,0),n=8)
    flue(r,-1.26,1.93,6.98,IVORY)


def brazilian(s,r):
    porch(s,TEAL)
    hip(r,4.55,1.98,4.08,4.09,1.66,('ba3f28','e46131','fa8140'),TEAL,.15)
    for i in SIDES:
        s.box((3.82,i*3.26,3.67),(.12,.4,.21),IVORY)
        # A colourful hammock, suspended between two poles on the veranda.
        for k in SIDES:
            s.post(k*2.5,i*3.74,.06,2.67,.2,OAK)
            s.bun((k*2.5,i*3.74,2.66),(.177,)*3,GOLD,n=8)
        rows=[]
        for k in range(-8,9):
            t=k/8
            x=2.51*t
            w=.52*(1.08-t*t)
            z=.59+1.94*t*t
            rows.append([(x,i*(3.76+w*cos(j*pi/6)),z+w*.63*sin(j*pi/6)) for j in range(12)])
        s.surface(rows,lambda j,k:[TEAL,'43b5a2',GOLD,IVORY,RED,IVORY,TEAL,GOLD,RED,IVORY,GOLD,TEAL][k])
    # Keep the whole trunk outside the +Y eave (4.09 plus trim) and the hammock posts.
    palm_start = len(s.mesh.f)
    root = Vector((.21,4.57,5.69))
    s.sweep([(1.84,4.56,.04,.26),(1.38,4.57,1.51,.25),(.86,4.65,3.61,.18),
             (*root,.145)],OAK,10,3)
    for i in range(8):
        t=i*pi/4
        a=Vector((cos(t),sin(t),0))
        s.sweep([(*(root+a*l+Vector((0,0,z))),w) for l,z,w in
                 [(0,0,.08),(.45,.68,.25),(.94,.79,.36),(1.56,.64,.23),(1.87,.22,.033)]],
                ['228650','368f35','81c233'][i%3],8,2,axis=(-sin(t),cos(t),0),aspect=.27)
        if i%2==0:
            s.bun(root+a*.24,(.26,.26,.29),'ce7723',n=8)

    palm = BVHTree.FromPolygons(s.mesh.v, s.mesh.f[palm_start:])
    roof = BVHTree.FromPolygons(r.mesh.v, r.mesh.f)
    if palm.overlap(roof):
        raise ValueError('Brazilian veranda palm intersects the roof')


def turkish(s,r):
    # Projecting timber bay carried on angled brackets, with a row of tall oriel windows.
    for sign in SIDES:
        for x in (-2.29,0,2.29):
            s.beam((x,sign*3.09,2.96),(x,sign*3.77,4.11),.148,DARK)
        for x in (-2.22,0,2.22):
            r.beam((2.37,x,3.66),(3.27,x,4.36),.12,OAK)
    r.box((0,0,5.25),(6.77,7.28,1.87),'fce1ad')
    for z in (4.34,6.1):
        r.box((0,0,z),(7.02,7.52,.28),DARK)
        r.box((0,0,z+.13),(7.11,7.61,.078),HONEY)
    for i in SIDES:
        for k in range(-2,3):
            y=k*1.315
            r.box((3.45*i,y,5.23),(.21,1.16,1.46),OAK)
            r.box((3.57*i,y,5.23),(.07,.87,1.17),'77cdd2')
            r.box((3.62*i,y,5.39),(.06,.93,.09),DARK)
            r.post(3.62*i,y,4.62,5.8,.077,DARK)
            r.box((y,3.65*i,5.23),(1.15,.18,1.47),OAK)
            r.box((y,3.76*i,5.23),(.91,.065,1.18),GOLD)
            r.post(y,3.82*i,4.62,5.83,.09,DARK)
        s.flowerpot(3.14,2.76*i,0,1.24,False)
    hip(r,6.39,1.51,3.94,4.12,1.34,('a83225','d2482a','ed6140'),DARK)
    for rad,c in [(.47,'1c429a'),(.33,IVORY),(.219,SKY),(.117,INK)]:
        r.bun((3.65+.17*(.47-rad),0,4.39),(.078,rad,rad),c,n=16)


def lantern(s,x,y,z,red):
    s.beam((x,y,z+.61),(x,y,z+1.29),.05,DARK)
    s.stack([(z+h,w,w,x,y) for h,w in [(-.63,.23),(-.53,.28),(-.46,.34),(-.23,.45),
             (.13,.47),(.42,.37),(.53,.24),(.63,.26)]],
            lambda j,k: DARK if j in (0,6) else GOLD if j in (1,5) else
            ['d32124','ff4232','ef3724'][k%3] if red else IVORY,1,12)
    if red:
        s.bun((x,y,z-.74),(.103,.103,.16),GOLD,n=8)
        s.bun((x,y,z-1.06),(.11,.11,.304),RED,.52,n=8)
    else:
        for k in range(-2,3):
            s.stack([(z+.128*k+v,.47-.32*(.128*k)**2,.47-.32*(.128*k)**2,x,y)
                     for v in (-.014,.014)],OAK,1,12)
        s.bun((x+.444,y,z),(.052,.18,.23),RED,n=12)


def japanese(s,r):
    gable(r,6.66,'fff2cd','362838',('27243c','454862','53546b'),.31)
    for i in SIDES:
        for k in range(3):
            r.box((3.23*i,0,4.56+.45*k),(.22,5.79-1.25*k,.15),DARK)
        for k in range(-2,3):
            r.post(3.19*i,k*.71,4.52,6.59-.49*abs(k),.22,DARK)
        s.post(3.29,2.91*i,.15,4.4,.23,DARK)
        s.box((0,3.47*i,.41),(6.59,.94,.41),OAK)
        s.box((0,3.59*i,.66),(6.57,1.02,.12),HONEY)
        lantern(s,3.38,3.04*i,3.23,False)
    # Indigo split curtains above the door, a single ivory moon on each panel.
    for i in SIDES:
        s.box((3.48,.53*i,2.22),(.083,1.01,.66),'273d7c',i*.04)
        s.bun((3.54,.53*i,2.23),(.024,.172,.172),IVORY,n=12)
    s.beam((3.48,-1.36,2.59),(3.48,1.36,2.59),.068,HONEY)
    s.flowerpot(3.16,-2.33,0,1.07,False)


def chinese(s,r):
    for i in SIDES:
        s.post(3.1,2.85*i,.5,4.43,.42,RED)
        for z in (.68,3.98):
            s.box((3.1,2.85*i,z),(.52,.54,.21),GOLD)
        lantern(s,3.55,3.26*i,3.42,True)
    hip(r,4.49,1.14,3.96,4.13,2.06,('332738','533b46','67414a'),GOLD,.26,.87)
    r.box((0,0,5.76),(4.64,5.28,.97),RED)
    for i in range(-4,5):
        r.post(2.33,i*.55,5.42,6.13,.131,GOLD)
    hip(r,6.22,1.68,2.87,3.19,1.53,('224850','245e6a','247d77'),GOLD,.37,.83)
    for i in SIDES:
        r.sweep([(0,1.47*i,8.05,.17),(0,1.91*i,8.25,.22),(0,2.12*i,8.67,.04)],GOLD,9,3)
    r.box((2.58,0,5.68),(.15,1.6,.74),GOLD)
    r.box((2.72,0,5.68),(.13,1.44,.59),'184150')
    r.bun((2.83,0,5.68),(.08,.22,.22),GOLD,1,n=12)


def korean(s,r):
    hip(r,4.69,2.32,3.99,4.39,2.16,('282638','383751','454562'),IVORY,.48,.55,True)
    # Pale end tiles, thick lime ridge and exposed rafters.
    r.sweep([(0,y,7.23+.025*y*y,.235) for y in (-2.54,-1.25,0,1.25,2.54)],'e5ddd5',10,2)
    for sign in SIDES:
        for k in range(-6,7):
            y=k*.54
            r.beam((2.47*sign,y,4.27),(3.79*sign,y,4.34+.034*y*y),.091,OAK)
        s.box((0,3.36*sign,.65),(6.27,.88,.24),OAK)
        s.post(3.04,2.78*sign,.46,4.38,.32,'86432b')
        s.box((3.04,2.78*sign,.62),(.58,.58,.66),'988481')
        for x in (-2.13,1.64):
            s.post(x,3.2*sign,.55,4.24,.21,OAK)
    for x,y,h in [(2.82,3.29,1.27),(3.37,2.49,.93),(3.56,3.51,.68)]:
        s.stack([(a*h,w*h,w*h,x,y) for a,w in [(0,.29),(.1,.35),(.47,.426),(.71,.41),
                 (.89,.28),(.91,.36),(1,.34),(1.051,.12)]],
                lambda j,k: DARK if j>=4 else 'a35932' if j==2 else '76382d',1,14)
    s.flowerpot(2.85,-2.68,.03,1.04)


for name in ('Intact','Patch','Wreck'):
    expression(name)
for key,decorate in [('us',american),('de',german),('es',spanish),('br',brazilian),
                     ('tr',turkish),('jp',japanese),('cn',chinese),('kr',korean)]:
    body,roof = Joinery(Prop()),Joinery(Prop())
    shell(body,key)
    decorate(body,roof)
    body.mesh.done('wall_'+key)
    roof.mesh.done('roof_'+key)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT,'homes.glb'),export_format='GLB',export_animations=False,
                         export_yup=True,export_texcoords=False,export_colors=True,export_materials='PLACEHOLDER')
