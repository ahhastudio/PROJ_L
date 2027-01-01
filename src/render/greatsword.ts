// 태초 거인의 대검. 유물 그림(primordial_greatsword.svg)의 치수를 그대로 입체로 옮겼다: 이 빠진 넓은 날, 룬이 빛나는 검은 심,
// 뿔처럼 휜 황금 코등이, 가죽을 감은 손잡이. 날끝이 y=0이고 손잡이가 위로 선다. 날의 넓은 면은 ±z를 본다.
import * as THREE from 'three';
import { cyl, merge, part } from './models';
import { addOutline, toonMaterial } from './toon';

type P2 = readonly [number, number];
type V = THREE.Vector3;
const TALL = .0318, WIDE = .0265, LINE = .042;
/** 입에 무는 손잡이 가운데와 검 한가운데의 높이 */
export const SWORD_GRIP = (104 + 34) * TALL, SWORD_MIDDLE = 2.7;

// 날의 윤곽: [세로, 가로](그림 좌표)
const OUTER_R: P2[] = [[-34, 64], [-3, 95], [23, 95], [33, 86], [34.5, 94], [66, 90], [87, 66]];
const OUTER_L: P2[] = [[-34, 64], [-2, 33], [6, 33], [15, 42], [16.5, 34], [66, 38], [87, 62]];
const INNER_R: P2[] = [[-24, 64], [0, 83], [62, 78], [78, 65], [87, 64.5]];
const INNER_L: P2[] = [[-24, 64], [0, 45], [61, 50], [78, 63], [87, 63.5]];
const SIDES = [1, -1] as const;

const at = (x: number, y: number, z: number): V => new THREE.Vector3((x - 64) * WIDE, (y + 34) * TALL, z);
function edge(line: readonly P2[], y: number): number {
  if (y <= line[0][0]) return line[0][1];
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    if (y <= b[0]) return a[1] + (b[1] - a[1]) * (y - a[0]) / (b[0] - a[0]);
  }
  return line[line.length - 1][1];
}

/** 삼각형을 모은다. way: 겉이 보는 쪽 */
class Skin {
  private readonly p: number[] = [];
  tri(a: V, b: V, c: V, way: V): void {
    const n = b.clone().sub(a).cross(c.clone().sub(a));
    if (n.lengthSq() < 1e-10) return;
    for (const v of n.dot(way) < 0 ? [a, c, b] : [a, b, c]) this.p.push(v.x, v.y, v.z);
  }
  quad(a: V, b: V, c: V, d: V, way: V): void { this.tri(a, b, c, way); this.tri(a, c, d, way); }
  geo(color: number): THREE.BufferGeometry {
    return part(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)), color);
  }
}

/** 두께가 있는 판. bevel: 가운데 쪽이 도톰하게 솟기 시작하는 폭 */
function plate(shape: readonly P2[], half: number, bevel: number, side: number): Skin {
  const s = new Skin(), pts = shape.map(([x, y]) => new THREE.Vector2(side > 0 ? x : 128 - x, y));
  if (THREE.ShapeUtils.isClockWise(pts)) pts.reverse();
  const n = pts.length, inner = pts.map((p, i) => {
    const e = p.clone().sub(pts[(i + n - 1) % n]).normalize(), g = pts[(i + 1) % n].clone().sub(p).normalize();
    const w = new THREE.Vector2(-(e.y + g.y), e.x + g.x);
    if (w.lengthSq() < .01) w.set(-e.y, e.x);
    return p.clone().addScaledVector(w.normalize(), bevel);
  });
  const faces = THREE.ShapeUtils.triangulateShape(inner, []);
  for (const f of SIDES) {
    const z = f * half, way = new THREE.Vector3(0, 0, f);
    for (const t of faces) { const [a, b, c] = t.map(i => at(inner[i].x, inner[i].y, z)); s.tri(a, b, c, way); }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, ex = pts[j].x - pts[i].x, ey = pts[j].y - pts[i].y, low = z * .55;
      const a = at(pts[i].x, pts[i].y, low), b = at(pts[j].x, pts[j].y, low);
      s.quad(a, b, at(inner[j].x, inner[j].y, z), at(inner[i].x, inner[i].y, z), new THREE.Vector3(ey * WIDE, -ex * TALL, f * .1));
      if (f > 0) s.quad(a, b, at(pts[j].x, pts[j].y, -low), at(pts[i].x, pts[i].y, -low), new THREE.Vector3(ey * WIDE, -ex * TALL, 0));
    }
  }
  return s;
}

export function greatsword(): THREE.Group {
  const root = new THREE.Group(), parts: THREE.BufferGeometry[] = [], gold = 0xffc23c;
  // 날: 얇은 날에서 도톰한 심까지 비스듬히 깎고, 심은 테를 두르고 파 낸다
  const bright = new Skin(), dim = new Skin(), rim = new Skin(), core = new Skin(), thick = .17, deep = .115, frame = 4;
  const rows = [...new Set([...OUTER_R, ...OUTER_L, ...INNER_R, ...INNER_L].map(p => p[0]).concat(-20, 72))].sort((a, b) => a - b);
  const row = (y: number, f: number): [V[], V[]] => {
    const il = edge(INNER_L, y), ir = edge(INNER_R, y), z = f * thick * THREE.MathUtils.clamp((y + 34) / 12, 0, 1);
    const k = Math.min(frame, (ir - il) / 2), d = f * THREE.MathUtils.lerp(Math.abs(z), deep, k / frame);
    return [[at(edge(OUTER_L, y), y, 0), at(il, y, z), at(il + k, y, d), at(64, y, d)], [at(edge(OUTER_R, y), y, 0), at(ir, y, z), at(ir - k, y, d), at(64, y, d)]];
  };
  for (let i = 0; i + 1 < rows.length; i++) for (const f of SIDES) {
    const way = new THREE.Vector3(0, 0, f), [la, ra] = row(rows[i], f), [lb, rb] = row(rows[i + 1], f);
    [bright, rim, core].forEach((s, n) => s.quad(la[n], la[n + 1], lb[n + 1], lb[n], way));
    [dim, rim, core].forEach((s, n) => s.quad(ra[n], ra[n + 1], rb[n + 1], rb[n], way));
  }
  parts.push(bright.geo(0xe6f1f6), dim.geo(0x86a8cb), rim.geo(0x232038), core.geo(0x394577));

  for (const side of SIDES) {
    parts.push(plate([[64, 88], [16, 75], [8, 42], [36, 56], [46, 54], [64, 66]], .25, 3, side).geo(0xd9731f));
    parts.push(plate([[12.5, 48], [33, 60], [46, 58], [57, 72], [21, 69]], .285, 1.5, side).geo(gold));
  }
  parts.push(plate([[64, 45], [87, 70], [64, 97], [41, 70]], .33, 5, 1).geo(gold));
  const gem = at(64, 71, 0);
  for (const f of SIDES) parts.push(part(new THREE.SphereGeometry(.34, 6, 4), 0x2f9dff, { y: gem.y, z: f * .33, rx: Math.PI / 2, sy: .5, sz: 1.15 }));

  // 손잡이: 비스듬히 감은 가죽끈
  const top = (127 + 34) * TALL, low = (92 + 34) * TALL;
  parts.push(part(cyl(.165, .165, top - low, 14), 0x394577, { y: (top + low) / 2 }));
  for (let i = 0; i < 6; i++) parts.push(part(new THREE.TorusGeometry(.17, .045, 8, 18).rotateX(Math.PI / 2), 0x6a5a72, { y: low + .1 + i * (top - low - .14) / 5.4, rz: .42, sy: 1.35 }));
  parts.push(part(cyl(.27, .235, .22, 8), 0xffb52f, { y: top + .02 }), part(new THREE.SphereGeometry(.25, 6, 4), 0x3fe0bd, { y: top + .26 }));
  const body = new THREE.Mesh(merge(parts), toonMaterial(0xffffff, { vertexColors: true }));
  addOutline(body, LINE);

  // 룬: 그림의 선을 그대로 긋는다
  const rune = new Skin();
  const stroke = (...p: P2[]): void => {
    for (let i = 0; i + 1 < p.length; i++) {
      const a = new THREE.Vector2(p[i][0] + 64, p[i][1] + 29), b = new THREE.Vector2(p[i + 1][0] + 64, p[i + 1][1] + 29);
      const d = b.clone().sub(a).normalize().multiplyScalar(1.4), nx = -d.y, ny = d.x;
      a.addScaledVector(d, -.6); b.addScaledVector(d, .6);
      for (const f of SIDES) {
        const z = f * (deep + .012);
        rune.quad(at(a.x + nx, a.y + ny, z), at(b.x + nx, b.y + ny, z), at(b.x - nx, b.y - ny, z), at(a.x - nx, a.y - ny, z), new THREE.Vector3(0, 0, f));
      }
    }
  };
  stroke([0, -27], [0, 20]);
  stroke([-8, -12], [0, -18], [8, -12], [0, -6], [-8, -12]);
  stroke([-7, 0], [0, 6], [7, 0]);
  stroke([-7, 9], [0, 15], [7, 9]);
  const runes = new THREE.Mesh(rune.geo(0xffffff), new THREE.MeshBasicMaterial({ color: 0x48edff }));
  root.add(body, runes);
  root.name = 'greatsword';
  root.visible = false;
  return root;
}
