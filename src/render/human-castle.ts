// 인간 성(늘봄성): 흰 성벽과 파란 지붕. 원점은 성벽 앞면 가운데 바닥, 성은 -z(먼 쪽)로 뻗는다.
// 자식 하나하나가 무너지는 조각이다(World의 무너짐).
import * as THREE from 'three';
import { box, cone, cyl, merge, part } from './models';
import { addOutline, toonMaterial } from './toon';

const WALL = 0xf3eddd, SHADE = 0xd9cfba, ROOF = 0x3f74cf, ROOF_DARK = 0x2f57a6, GOLD = 0xf0c040, DARK = 0x4a3a34, WINDOW = 0x5a6f96, RED = 0xd8413a;

/** 둥근 탑 하나. (x, z) 바닥, 반지름 r, 몸 높이 h, 지붕 높이 rh. */
function tower(x: number, z: number, r: number, h: number, rh: number): THREE.BufferGeometry[] {
  const out = [
    part(cyl(r * 1.15, r * 1.25, h * 0.12, 12), SHADE, { x, y: h * 0.06, z }),
    part(cyl(r, r * 1.08, h, 12), WALL, { x, y: h / 2, z }),
    part(cyl(r * 1.28, r * 1.05, r * 0.7, 12), SHADE, { x, y: h, z }),
    part(cone(r * 1.5, rh, 12), ROOF, { x, y: h + r * 0.35 + rh / 2, z }),
    part(cyl(r * 0.07, r * 0.07, rh * 0.45, 5), GOLD, { x, y: h + r * 0.35 + rh * 1.15, z }),
    part(box(r * 1.1, rh * 0.2, 0.4), RED, { x: x + r * 0.55, y: h + r * 0.35 + rh * 1.25, z }),
  ];
  for (const k of [0.45, 0.75]) out.push(part(box(r * 0.35, r * 0.75, 0.6), WINDOW, { x, y: h * k, z: z + r * 1.02 }));
  return out;
}

/** 성가퀴가 선 성벽 한 토막. */
function rampart(x: number, z: number, w: number, h: number, d: number): THREE.BufferGeometry[] {
  const out = [
    part(box(w, h, d), WALL, { x, y: h / 2, z }),
    part(box(w, h * 0.16, d + 1.2), SHADE, { x, y: h * 0.08, z }),
    part(box(w, 1.6, d + 1.6), SHADE, { x, y: h - 2, z }),
  ];
  for (let i = -w / 2 + 2; i <= w / 2 - 2; i += 5) out.push(part(box(2.8, 3, d), WALL, { x: x + i, y: h + 1.5, z }));
  return out;
}

export function humanCastle(): THREE.Group {
  const g = new THREE.Group();
  const add = (parts: THREE.BufferGeometry[], outline = 0.4): void => {
    const m = new THREE.Mesh(merge(parts), toonMaterial(0xffffff, { vertexColors: true }));
    addOutline(m, outline);
    g.add(m);
  };
  // 성벽과 성문
  for (const x of [-64, -30, 30, 64]) add(rampart(x, -5, 34, 24, 9));
  add([
    part(box(26, 34, 14), WALL, { y: 17, z: -5 }), part(box(28, 2, 16), SHADE, { y: 33, z: -5 }),
    part(box(12, 14, 1), DARK, { y: 7, z: 2.2 }), part(cyl(6, 6, 1, 16), DARK, { y: 14, z: 2.2, rx: Math.PI / 2 }),
    part(box(5, 14, 0.8), RED, { x: -9.5, y: 22, z: 2.4 }), part(box(5, 14, 0.8), RED, { x: 9.5, y: 22, z: 2.4 }),
    part(cone(20, 14, 4), ROOF_DARK, { y: 41, z: -5, ry: Math.PI / 4 }),
  ]);
  for (const x of [-84, -47, 47, 84]) add(tower(x, -6, 8.5, 40, 22));
  // 안쪽 건물과 본성
  for (const s of [-1, 1]) {
    add([
      part(box(34, 36, 30), WALL, { x: s * 40, y: 18, z: -48 }),
      part(cone(27, 18, 4), ROOF, { x: s * 40, y: 45, z: -48, ry: Math.PI / 4 }),
      ...[-9, 0, 9].map((dx) => part(box(3, 6, 0.8), WINDOW, { x: s * 40 + dx, y: 26, z: -32.8 })),
    ]);
    add(tower(s * 26, -38, 7, 66, 26));
  }
  add([
    part(box(46, 62, 36), WALL, { y: 31, z: -58 }), part(box(48, 3, 38), SHADE, { y: 60, z: -58 }),
    part(cone(36, 24, 4), ROOF, { y: 74, z: -58, ry: Math.PI / 4 }),
    ...[-14, 0, 14].flatMap((x) => [26, 42].map((y) => part(box(4, 8, 0.8), WINDOW, { x, y, z: -39.8 }))),
  ]);
  for (const s of [-1, 1]) add(tower(s * 24, -72, 7, 84, 28));
  add(tower(0, -58, 9, 104, 36));
  return g;
}
