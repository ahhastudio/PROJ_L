# 용사 넷의 표정 그림을 그린다(칸 순서는 src/render/face.ts의 FACES). 우리 게임만의 얼굴이다.
#   python3 tools/bake-faces.py <내보낼 폴더>      → face-sword.png … (bake-lazy.py가 glb에 넣는다)
import math
import sys
from PIL import Image, ImageDraw

OUT = sys.argv[1]
W, H, K = 512, 384, 3          # 칸 크기와 곱셈 확대(계단 없애기)
X0, Z0, SPAN = -.45, 1.22, .9  # 칸이 덮는 머리 자리(bake-lazy.py의 FACE와 같다)
INK = (43, 28, 32, 255)
WHITE = (255, 253, 246, 255)
LID = (222, 154, 112, 255)
MOUTH = (120, 34, 40, 255)
TONGUE = (240, 120, 120, 255)
DROOL = (170, 222, 250, 255)
BLUSH = (236, 120, 96, 120)
HEROES = {   # 눈썹 색, 눈 간격, 눈 크기, 입 높이, 수염 자국, 속눈썹
    'sword': dict(brow=(94, 50, 24, 255), ex=.175, r=.1, mz=1.385, stubble=True, lash=False),
    'archer': dict(brow=(140, 62, 38, 255), ex=.17, r=.105, mz=1.385, stubble=False, lash=True),
    'mage': dict(brow=(200, 200, 208, 255), ex=.165, r=.085, mz=1.43, stubble=False, lash=False),
    'priest': dict(brow=(38, 32, 40, 255), ex=.19, r=.095, mz=1.375, stubble=False, lash=False),
    # 몬스터: 눈꺼풀·흰자 색도 다르다
    'goblin': dict(brow=(48, 74, 24, 255), ex=.2, r=.125, mz=1.36, stubble=False, lash=False, lid=(84, 142, 44, 255), white=(255, 240, 150, 255), blush=(70, 120, 40, 130)),
    'orc': dict(brow=(52, 44, 34, 255), ex=.155, r=.08, mz=1.37, stubble=True, lash=False, lid=(104, 124, 62, 255), white=(255, 250, 230, 255), blush=(190, 110, 70, 110)),
    'skeleton': dict(brow=(120, 104, 84, 255), ex=.2, r=.135, mz=1.33, stubble=False, lash=False, lid=(205, 192, 164, 255), white=(52, 38, 52, 255), pupil=(150, 255, 214, 255), blush=(0, 0, 0, 0)),
    'demon': dict(brow=(60, 14, 22, 255), ex=.18, r=.11, mz=1.37, stubble=False, lash=False, lid=(164, 44, 40, 255), white=(255, 232, 120, 255), blush=(120, 20, 30, 130)),
    'golem': dict(brow=(82, 110, 62, 255), ex=.2, r=.11, mz=1.37, stubble=False, lash=False, lid=(112, 108, 100, 255), white=(140, 244, 255, 255), blush=(0, 0, 0, 0)),
    'knight': dict(brow=(140, 92, 48, 255), ex=.17, r=.1, mz=1.385, stubble=True, lash=False),
    'gatekeeper': dict(brow=(50, 42, 62, 255), ex=.18, r=.095, mz=1.4, stubble=True, lash=False, lid=(104, 92, 144, 255), blush=(90, 60, 130, 130)),
    'demonLord': dict(brow=(30, 16, 40, 255), ex=.19, r=.12, mz=1.37, stubble=False, lash=False, lid=(92, 62, 122, 255), white=(255, 210, 90, 255), blush=(170, 50, 120, 130)),
    'miniboss': dict(brow=(64, 30, 20, 255), ex=.2, r=.1, mz=1.3, stubble=False, lash=False, lid=(126, 70, 48, 255), white=(255, 226, 150, 255), blush=(150, 60, 44, 130)),
}
EZ = 1.585


class Cell:
    def __init__(self):
        self.im = Image.new('RGBA', (W * K, H * K), (0, 0, 0, 0))
        self.d = ImageDraw.Draw(self.im, 'RGBA')

    def p(self, x, z):
        return ((x - X0) / SPAN * W * K, H * K - (z - Z0) / SPAN * W * K)

    def s(self, m):
        return max(1, round(m / SPAN * W * K))

    def ell(self, x, z, rx, rz, fill, line=0):
        a, b = self.p(x - rx, z + rz), self.p(x + rx, z - rz)
        self.d.ellipse([*a, *b], fill=fill, outline=INK if line else None, width=self.s(line) if line else 1)

    def chord(self, x, z, rx, rz, start, end, fill):
        n = 48
        self.poly([(x + rx * math.cos(a), z - rz * math.sin(a))
                   for a in (math.radians(start + (end - start) * i / n) for i in range(n + 1))], fill)

    def arc(self, x, z, rx, rz, start, end, w, fill=INK):
        a, b = self.p(x - rx, z + rz), self.p(x + rx, z - rz)
        self.d.arc([*a, *b], start, end, fill=fill, width=self.s(w))

    def line(self, pts, w, fill=INK):
        q = [self.p(*t) for t in pts]
        self.d.line(q, fill=fill, width=self.s(w), joint='curve')
        r = self.s(w) / 2
        for x, y in (q[0], q[-1]):
            self.d.ellipse([x - r, y - r, x + r, y + r], fill=fill)

    def poly(self, pts, fill):
        self.d.polygon([self.p(*t) for t in pts], fill=fill)


def brows(c, h, mood):
    ex = h['ex']
    for sg in (1, -1):
        inner, outer = {'tired': (.175, .14), 'angry': (.105, .185), 'up': (.2, .185), 'hurt': (.2, .13)}[mood]
        pts = [(sg * (ex - .085), EZ + inner), (sg * ex, EZ + (inner + outer) / 2 + .012), (sg * (ex + .1), EZ + outer)]
        c.line(pts, .062)
        c.line(pts, .04, h['brow'])


def eye(c, h, sg, lid, pupil=.042, look=(0, -.02)):
    x, r = sg * h['ex'], h['r']
    c.ell(x, EZ, r, r, h.get('white', WHITE))
    c.ell(x + look[0], EZ + look[1], pupil, pupil * 1.1, h.get('pupil', INK))
    c.ell(x + look[0] - pupil * .35, EZ + look[1] + pupil * .4, pupil * .32, pupil * .32, WHITE)
    if lid > 0:      # 눈꺼풀: 위에서 lid(0..1)만큼 덮는다
        zc = EZ + r - 2 * r * lid
        half = math.degrees(math.asin(max(-1, min(1, (zc - EZ) / r))))
        c.chord(x, EZ, r, r, 180 + half, 360 - half, h.get('lid', LID))
        w = math.sqrt(max(0, r * r - (zc - EZ) ** 2))
        c.line([(x - w, zc), (x + w, zc)], .02)
        if h['lash']:
            for k in (0, 1):
                c.line([(x + sg * w, zc), (x + sg * (w + .045), zc + .03 - .035 * k)], .014)
    c.arc(x, EZ, r + .006, r + .006, 0, 360, .014)
    c.arc(x, EZ - .035, r * .95, r * .95, 40, 140, .011, (170, 100, 84, 255))     # 다크서클


def shut(c, h, sg, up=False):
    x, r = sg * h['ex'], h['r']
    c.arc(x, EZ + (-.02 if not up else -.05), r, r * .6, *((20, 160) if not up else (200, 340)), .022)
    if h['lash'] and not up:
        c.line([(x + sg * r * .9, EZ - .04), (x + sg * (r + .04), EZ - .07)], .014)


def drool(c, x, z):
    c.line([(x, z), (x + .004, z - .06)], .02, DROOL)
    c.ell(x + .005, z - .075, .022, .028, DROOL)


def blush(c, h):
    for sg in (1, -1):
        c.ell(sg * (h['ex'] + .1), EZ - .165, .06, .032, h.get('blush', BLUSH))


def stubble(c, h):
    if not h['stubble']:
        return
    for i in range(-5, 6):
        for j in range(2):
            x = i * .036 + j * .018
            c.ell(x, h['mz'] - .062 - j * .03 + abs(i) * .004, .006, .008, (110, 66, 48, 190))


def draw(h, face):
    c = Cell()
    mz = h['mz']
    blush(c, h)
    if face != 'yawn':
        stubble(c, h)
    if h is HEROES['sword']:
        # One crooked plaster, safely below the expression area in all six cells.
        for width, color in ((.062, (144, 83, 47, 255)), (.052, (255, 222, 158, 255))):
            c.line([(-.36, 1.438), (-.257, 1.397)], width, color)
        c.line([(-.32, 1.422), (-.297, 1.412)], .04, (229, 166, 102, 255))
        for x, z in ((-.356, 1.437), (-.262, 1.398)):
            c.ell(x, z, .005, .005, INK)
        for i in range(-7, 8):
            if abs(i) >= 4 or face != 'yawn':
                c.ell(i * .033, mz - .119 + abs(i) * .006, .006, .006, (110, 66, 48, 165))
    if face in ('sleepy', 'blink'):
        brows(c, h, 'tired')
        for sg in (1, -1):
            if face == 'blink':
                shut(c, h, sg)
            else:
                eye(c, h, sg, .56 if sg > 0 else .62)
        c.arc(0.01, mz - .03, .075, .04, 200, 340, .02)
    elif face == 'sleep':
        brows(c, h, 'up')
        for sg in (1, -1):
            shut(c, h, sg)
        c.ell(0, mz - .005, .05, .038, MOUTH, .014)
        drool(c, .045, mz - .02)
    elif face == 'fierce':
        for sg in (1, -1):
            eye(c, h, sg, .16, .034, (-sg * .015, 0))
        brows(c, h, 'angry')
        # 악문 이
        a, b = c.p(-.1, mz + .035), c.p(.1, mz - .045)
        c.d.rounded_rectangle([*a, *b], radius=c.s(.035), fill=WHITE, outline=INK, width=c.s(.018))
        for x in (-.05, 0, .05):
            c.line([(x, mz + .028), (x, mz - .038)], .01)
        drool(c, .1, mz - .03)
    elif face == 'yawn':
        brows(c, h, 'up')
        for sg in (1, -1):
            shut(c, h, sg, True)
            c.ell(sg * (h['ex'] + .1), EZ - .035, .018, .024, DROOL)
        c.ell(0, mz - .02, .085, .1, MOUTH, .018)
        c.chord(0, mz - .04, .066, .07, 20, 160, TONGUE)
    else:
        brows(c, h, 'hurt')
        for sg in (1, -1):
            x = sg * h['ex']
            c.line([(x + sg * .07, EZ + .06), (x - sg * .06, EZ), (x + sg * .07, EZ - .06)], .026)
        c.line([(-.1 + .04 * i, mz + (.018 if i % 2 else -.018)) for i in range(6)], .02)
    return c.im.resize((W, H), Image.LANCZOS)


for name, h in HEROES.items():
    sheet = Image.new('RGBA', (W * 6, H), (0, 0, 0, 0))
    for i, face in enumerate(('sleepy', 'blink', 'sleep', 'fierce', 'yawn', 'hurt')):
        sheet.paste(draw(h, face), (i * W, 0))
    sheet.save(f'{OUT}/face-{name}.png', optimize=True)
