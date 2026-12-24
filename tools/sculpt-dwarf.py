"""The dwarves of the frozen forge: round, short and mostly beard. One mesh per colour, so the ink line falls between the colours and the game can
dress each dwarf in its own beard and tunic (src/render/dwarf-model.ts). Vertex colours only hold the hollow shade.
+Y up, +Z is the way it faces, the ground is y = 0. The arm hangs from its own shoulder and the head sits on its own neck; the game moves them.
  python3 tools/sculpt-dwarf.py /tmp/dwarf.glb          (numpy, scipy, scikit-image; under a minute)
  node tools/pack-dragon.mjs /tmp/dwarf.glb public/assets/dwarf.glb"""
import sys, time
import numpy as np
from sdfkit import F, Part, box, ell, rc, rot, surface, write_glb

T0 = time.time()
P = lambda v, s: (v[0] * s, v[1], v[2])
def part(*shapes, k=.06):
    p = Part(.05)
    for i, f in enumerate(shapes): p.add(f, 'root', k if i else 0)
    return p
both = lambda make: [make(1), make(-1)]
def torus(c, R, r, sq=1.):
    c = np.asarray(c, F)
    def f(p):
        q = p - c; d = np.hypot(q[:, 0] / R[0], q[:, 2] / R[1]) - 1
        return np.hypot(d * min(R), q[:, 1] / sq) - r
    return f

belly = ell((0, .72, 0), (.63, .56, .54))
PARTS = {
    # ------------------------------------------------ body
    'body_tunic': part(belly, ell((0, 1.02, 0), (.52, .30, .42)), k=.2),
    'body_belt': part(torus((0, .58, 0), (.60, .52), .075, 1.25)),
    'body_gold': part(box((0, .58, .60), (.135, .12, .05), .03)),
    'foot_boot': part(ell((0, .15, .10), (.235, .165, .33)), ell((0, .27, -.02), (.20, .20, .20)), k=.1).cut(box((0, -.5, 0), (1, .5, 1), .01), .04),
    # ------------------------------------------------ arm, around the shoulder
    'arm_tunic': part(ell((0, 0, 0), (.21, .20, .20)), rc((0, 0, 0), (0, -.30, .05), .19, .175), k=.08),
    'arm_belt': part(torus((0, -.34, .055), (.165, .165), .045, 1.4)),
    'arm_skin': part(ell((0, -.47, .08), (.165, .165, .17)), ell((-.02, -.44, .22), (.06, .09, .07)), k=.05),
    # ------------------------------------------------ head, around the neck
    'head_skin': part(ell((0, .10, 0), (.57, .47, .50)), *both(lambda s: ell(P((.56, .06, -.02), s), (.10, .15, .11))), k=.05),
    'head_nose': part(ell((0, .05, .54), (.175, .15, .165)), *both(lambda s: ell(P((.12, .02, .50), s), (.085, .08, .09))), k=.06),
    'head_beard': part(ell((0, -.24, .27), (.50, .32, .32)), *both(lambda s: rc(P((.47, .12, .06), s), P((.40, -.22, .20), s), .13, .25)),
                       rc((0, -.40, .40), (0, -.92, .43), .33, .05), *both(lambda s: rc(P((.24, -.36, .38), s), P((.27, -.78, .40), s), .25, .045)), k=.07),
    'head_stache': part(*both(lambda s: rc(P((.10, -.075, .60), s), P((.33, -.16, .55), s), .125, .10)), *both(lambda s: rc(P((.33, -.16, .55), s), P((.53, -.06, .44), s), .10, .025)), k=.05),
    'head_brow': part(*both(lambda s: rc(P((.12, .30, .49), s), P((.37, .235, .42), s), .06, .048))),
    'head_white': part(*both(lambda s: ell(P((.225, .165, .425), s), (.125, .125, .075), rot(0, .35 * s)))),
    'head_dark': part(*both(lambda s: ell(P((.21, .145, .488), s), (.062, .072, .028), rot(0, .35 * s)))),
    'head_lid': part(*both(lambda s: ell(P((.226, .215, .428), s), (.138, .088, .092), rot(0, .35 * s)))),
    'head_iron': part(ell((0, .30, -.02), (.615, .52, .565))).cut(box((0, -.35, 0), (2, .66, 2), .01), .02),
    'head_gold': part(torus((0, .33, -.02), (.60, .55), .07, 1.3), box((0, .62, .0), (.06, .24, .60), .03), k=.02),
    'head_horn': part(*both(lambda s: rc(P((.56, .44, -.02), s), P((.80, .56, -.02), s), .135, .10)), *both(lambda s: rc(P((.80, .56, -.02), s), P((.90, .90, .02), s), .10, .015)), k=.09),
    'head_lamp': part(ell((0, .53, .57), (.165, .165, .10))),
    'head_light': part(ell((0, .53, .635), (.115, .115, .065))),
}
# the crest would stick out of the inside of the helmet
PARTS['head_gold'] = part(torus((0, .33, -.02), (.60, .55), .07, 1.3))

def shade(p, n, solids):
    occ = np.zeros(len(p))
    for d, w in ((.05, .30), (.13, .40), (.28, .30)):
        q = (p + n * d).astype(F); occ += w * np.clip((d - np.min([s(q) for s in solids], axis=0)) / d, 0, 1.2)
    return np.clip(1 - .55 * occ, 0, 1)

if __name__ == '__main__':
    meshes = []
    for name, p in PARTS.items():
        group = [q for k, q in PARTS.items() if k.split('_')[0] == name.split('_')[0]]
        v, n, f = surface(p, (-1.1, -1.1, -.75), (1.1, 1.5, .95), .02)
        ao = shade(v, n, group)
        meshes.append(dict(name=name, v=v, n=n, f=f, col=np.repeat(ao[:, None], 3, 1), bones=['root'], w=np.ones((len(v), 1))))
    write_glb(sys.argv[1], meshes, {'root': (None, np.zeros(3))}); print(f'{time.time() - T0:.1f}s')
