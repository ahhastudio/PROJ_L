"""나라 집의 화분을 벽과 창틀 밖으로 옮긴다(homes.glb를 직접 고친다). 집을 다시 구운 뒤 딱 한 번만 돌린다(이미 옮긴 파일에 또 돌리면 더 밀린다).
python3 tools/move-pots.py [public/assets/homes.glb]"""
import array, collections, json, struct, sys
FILE = sys.argv[1] if len(sys.argv) > 1 else 'public/assets/homes.glb'
b = bytearray(open(FILE, 'rb').read()); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n]); START = 28 + n
def where(a):
    a = j['accessors'][a]; v = j['bufferViews'][a['bufferView']]
    assert 'byteStride' not in v or v['byteStride'] == 12
    return START + v.get('byteOffset', 0) + a.get('byteOffset', 0), a['count'], a['componentType']
def read(r, t, k): a = array.array(t); a.frombytes(bytes(b[r[0]:r[0] + a.itemsize * r[1] * k])); return a
# 모델 좌표: x 앞, y 위, z 옆. (지금 자리 x, 바닥 y, z, 크기) -> (새 자리 x, z, 크기 배율). z가 음수면 웹 모델의 그쪽(y+)에만 있다
POTS = {
    'us': [((-.23, 1.18, 3.51, .91), (-.23, 3.9, .85))],
    'de': [((-1.01 + .75 * k, 1.12, 3.44, .79), (-1.01 + .75 * k, 3.86, .9)) for k in range(3)] + [((3.02, .04, 2.55, 1.18), (3.86, 2.62, 1))],
    'es': [((3.17, 0, 2.74, 1.16), (3.84, 2.74, 1))],
    'tr': [((3.14, 0, 2.76, 1.24), (4.02, 2.76, .95))],
    'jp': [((3.16, 0, 2.33, 1.07), (3.98, 2.3, .9))],
    # 한옥은 화분과, 기둥에 박혀 있던 장독 셋(크기 칸은 높이)
    'kr': [((2.85, .03, 2.68, 1.04), (3.8, 2.68, 1)), ((2.82, 0, -3.29, 1.27), (3.92, 3.3, 1)), ((3.37, 0, -2.49, .93), (3.86, 2.3, 1)), ((3.56, 0, -3.51, .68), (4.62, 2.8, 1))],
}
# 화분을 받치는 창턱은 바깥 모서리만 늘인다: (가운데 y, 반높이, 바깥 z, 새 바깥 z, 반폭)
SILLS = {'us': (1.1, .1, 3.515, 4.24, 1.45), 'de': (1.04, .28, 3.78, 4.3, 1.25)}
def parts(prim):
    p = read(where(prim['attributes']['POSITION']), 'f', 3); n = len(p) // 3; r = where(prim['indices']); idx = read(r, 'H' if r[2] == 5123 else 'I', 1); up = list(range(n))
    def top(a):
        while up[a] != a: up[a] = up[up[a]]; a = up[a]
        return a
    seen = {}
    for i in range(n):
        k = tuple(round(v, 4) for v in p[3*i:3*i+3])
        if k in seen: up[top(i)] = top(seen[k])
        else: seen[k] = i
    for t in range(0, len(idx), 3):
        a = top(idx[t]); up[top(idx[t+1])] = a; up[top(idx[t+2])] = a
    C = collections.defaultdict(list)
    for i in range(n): C[top(i)].append(i)
    return p, list(C.values())
if __name__ == '__main__':
    for skin, pots in POTS.items():
        prim = next(m for m, o in ((j['meshes'][o['mesh']], o) for o in j['nodes'] if 'mesh' in o) if o['name'] == 'wall_' + skin)['primitives'][0]
        p, comps = parts(prim); moved = 0
        for c in comps:
            xs, ys, zs = ([p[3*i+k] for i in c] for k in range(3)); s = 1 if sum(zs) > 0 else -1
            for (x, y, z, r), to in pots:
                if to is None: continue
                if z < 0 and s > 0: continue
                z = abs(z); wide = .72 if skin in ('tr', 'jp') else .52
                if all((a - x)**2 + (abs(d) - z)**2 < (wide * r)**2 for a, d in zip(xs, zs)) and min(ys) > y - .05 and max(ys) < y + 1.6 * r:
                    for i in c:
                        p[3*i] = to[0] + (p[3*i] - x) * to[2]; p[3*i+1] = y + (p[3*i+1] - y) * to[2]; p[3*i+2] = s * to[1] + (p[3*i+2] - s * z) * to[2]
                    moved += 1; break
            if skin in SILLS:
                cy, hy, out, new, span = SILLS[skin]
                if abs(max(map(abs, zs)) - out) < .03 and min(ys) > cy - hy - .03 and max(ys) < cy + hy + .03 and abs(max(xs) + .25 - span) < .5 and max(xs) - min(xs) > 2 * span - .3:
                    for i in c:
                        if abs(p[3*i+2]) > out - .2: p[3*i+2] += s * (new - out)
                    moved += 100
        print(skin, moved)
        at = where(prim['attributes']['POSITION'])[0]; b[at:at + 4 * len(p)] = p.tobytes()
    open(FILE, 'wb').write(b)
