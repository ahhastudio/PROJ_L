import { DETAILED } from './art-direction';
import { pennant } from './heraldry';
// 인간 성(늘봄성): 흰 성벽과 파란 지붕. 원점은 성벽 앞면 가운데 바닥, 성은 -z(먼 쪽)로 뻗는다.
// 자식 하나하나가 무너지는 조각이다(World의 무너짐).
import * as THREE from 'three';
import { box, cone, cyl, merge, part } from './models';
import { addOutline, toonMaterial } from './toon';

const WALL = 0xf3eddd, SHADE = 0xc6ae90, ROOF = 0x3f74cf, ROOF_DARK = 0x2f57a6, GOLD = 0xf0c040, DARK = 0x4a3a34, WINDOW = 0x303d62, RED = 0xd8413a;

/** 둥근 탑 하나. (x, z) 바닥, 반지름 r, 몸 높이 h, 지붕 높이 rh. */
function tower(x: number, z: number, r: number, h: number, rh: number): THREE.BufferGeometry[] {
  const out = [
    part(cyl(r * 1.15, r * 1.25, h * 0.12, 12), SHADE, { x, y: h * 0.06, z }),
    part(cyl(r, r * 1.08, h, 12), WALL, { x, y: h / 2, z }),
    part(cyl(r * 1.28, r * 1.05, r * 0.7, 12), SHADE, { x, y: h, z }),
    part(cone(r * 1.5, rh, 12), ROOF, { x, y: h + r * 0.35 + rh / 2, z }),
    part(cyl(r * 0.07, r * 0.07, rh * 0.45, 5), GOLD, { x, y: h + r * 0.35 + rh * 1.15, z }),
    part(DETAILED ? pennant(r*1.91,rh*.22) : box(r * 1.1, rh * 0.2, 0.4), RED, { x: x + r * (DETAILED ? .955 : .55), y: h + r * 0.35 + rh * 1.25, z }),
  ];
  if (DETAILED) {
    for (let i=0; i<12; i++) {
      const a=i*Math.PI/6;
      out.push(part(box(r*.34,r*.64,r*.31),GOLD,{x:x+Math.sin(a)*1.084*r,
        z:z+Math.cos(a)*1.084*r,y:h-r*.41,ry:a}));
    }
    for (const s of [-1,1]) {
      const a=s*.42;
      out.push(part(box(r*.364,r*1.29,.63),RED,{x:x+Math.sin(a)*r*1.07,
        z:z+Math.cos(a)*r*1.07,y:h*.45,ry:a}),
        part(new THREE.OctahedronGeometry(r*.168),GOLD,{x:x+Math.sin(a)*r*1.12,
        z:z+Math.cos(a)*r*1.12,y:h*.45,sy:1.62,ry:a}));
    }
  }
  for (const f of [0.12, 0.38, 0.84, 1]) out.push(part(cyl(r * 1.12, r * 1.13, 1.35, 12), SHADE, { x, y: f * h, z }));
  for (const f of [0.32, 0.58]) {
    out.push(part(cone(r * 1.52 * (1 - f), rh * (1 - f), 12), ROOF_DARK, { x, y: h + r * 0.35 + rh * (1 + f) / 2 + 1.8, z }));
    out.push(part(cyl(r * 1.52 * (1 - f), r * 1.52 * (1 - f), 1, 12), GOLD, { x, y: h + r * 0.35 + rh * f + 1.5, z }));
  }
  out.push(part(new THREE.IcosahedronGeometry(1.9, 1), GOLD, { x, y: h + rh + r * 0.35 + 1, z }));
  for (const k of [0.29, 0.63, 0.89]) for (const a of [-0.84, 0, 0.84]) {
    const wx = x + r * Math.sin(a) * 1.02, wz = z + r * Math.cos(a) * 1.02;
    out.push(part(box(2.8, 5, 1.1), WINDOW, { x: wx, y: h * k, z: wz, ry: a }),
      part(cyl(1.4, 1.4, 1.1, 10), WINDOW, { x: wx, y: h * k + 2.5, z: wz, rx: Math.PI / 2, rz: -a }),
      part(box(4.3, 1.1, 2), SHADE, { x: wx, y: h * k - 2.6, z: wz, ry: a }));
  }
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
  for (const dx of [-12, 0, 12]) {
    out.push(part(box(3, h, 3), SHADE, { x: x + dx, y: h / 2, z: 0 }),
      part(box(4, 7, 4), WALL, { x: x + dx, y: 3.5, z: 0 }),
      part(cone(3, 5, 4), ROOF, { x: x + dx, y: h + 1, z: 0, ry: Math.PI / 4 }));
  }
  for (const dx of [-6, 6]) {
    out.push(part(box(1.7, 5, 1), WINDOW, { x: x + dx, y: 16, z: -0.3 }));
    for (let i = 0; i < 4; i++) out.push(part(box(3, 1.2, 0.65), SHADE, { x: x + dx + (i % 2 ? 2 : -1.5), y: 5 + i * 1.8, z: -0.6 }));
  }
  return out;
}

/** 아침을 알리는 해 시계와 문장, 아치 안쪽으로 이어지는 통로. */
function sunGate(): THREE.BufferGeometry[] {
  const out = [
    // 문을 열면 뒤쪽 대열까지 보이도록 아래층은 양쪽 기둥으로 나눈다.
    part(box(30, 15, 15), WALL, { y: 27.5, z: -5 }),
    part(box(14, 20, 1), 0x231b32, { y: 10, z: -12 }),
    part(box(14, .1, 16), 0x564554, { y: .025, z: -4.25 }),
    part(box(33, 3, 18), SHADE, { y: 34, z: -5 }),
    part(cone(25, 18, 4), ROOF_DARK, { y: 44, z: -5, ry: Math.PI / 4 }),
    part(cone(20, 16, 4), ROOF, { y: 48, z: -5, ry: Math.PI / 4 }),
    part(box(14, 7, .75), DARK, { y: 16.5, z: 2 }),
    part(new THREE.TorusGeometry(8, 1.6, 6, 20, Math.PI), SHADE, { y: 13, z: 3.6 }),
  ];
  for (const s of [-1, 1]) {
    out.push(
      part(box(8, 20, 15), WALL, { x: s * 11, y: 10, z: -5 }),
      part(box(.3, 14, 15), DARK, { x: s * 7, y: 7, z: -5 }),
      part(box(3, 13, 3), SHADE, { x: s * 8, y: 6.5, z: 3.6 }),
      part(box(5.4, 16, 1), RED, { x: s * 11.8, y: 24, z: 3.5 }),
      part(box(3.8, 3.8, 1), RED, { x: s * 11.8, y: 16, z: 3.5, rz: Math.PI / 4 }),
      part(box(3.4, 3.4, 1), GOLD, { x: s * 11.8, y: 23, z: 4.2, rz: Math.PI / 4 }),
    );
  }
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6;
    out.push(part(cone(1.5, 4.4, 4), GOLD, { x: Math.sin(a) * 6.1, y: 28 + Math.cos(a) * 6.1, z: 4, rz: -a }));
  }
  out.push(part(cyl(5.6, 5.6, 2, 24), GOLD, { y: 28, z: 4, rx: Math.PI / 2 }),
    part(cyl(4.5, 4.5, 1, 24), ROOF_DARK, { y: 28, z: 5, rx: Math.PI / 2 }),
    part(box(0.8, 3.8, 1), WALL, { y: 29.5, z: 6 }),
    part(box(3, 0.8, 1), WALL, { x: 1.1, y: 28.5, z: 6, rz: 0.45 }));
  return out;
}

export function humanCastle(): THREE.Group {
  const g = new THREE.Group();
  const add = (parts: THREE.BufferGeometry[], outline = 0.4): void => {
    const m = new THREE.Mesh(merge(parts), toonMaterial(0xffffff, { vertexColors: true }));
    if (DETAILED) m.material.defines!.INK_KEEP = 1;
    addOutline(m, outline);
    g.add(m);
  };
  // 성벽과 성문
  for (const x of [-64, -30, 30, 64]) add(rampart(x, -5, 34, 24, 9));
  add(sunGate(), 0.2);
  const gate = g.children[g.children.length - 1];
  // 경첩을 원점으로 삼는다. 성이 무너질 때는 석조 문루를 따라간다.
  for (const side of [-1, 1]) {
    const boards: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 4; i++) {
      const x = (i + .5) * 1.7, h = 12.6 + Math.sqrt(46 - x*x);
      boards.push(part(box(1.68, h, .8), i % 2 ? 0xa55333 : 0x89412f, { x: side * (x - 6.8), y: h / 2 }));
    }
    for (const y of [3, 12]) boards.push(part(box(6, .86, .65), DARK, { x: -side * 3.4, y, z: .56 }));
    boards.push(part(new THREE.TorusGeometry(.85, .22, 5, 10), GOLD, { x: -side * 5.2, y: 7, z: 1 }));
    const door = new THREE.Mesh(merge(boards), toonMaterial(0xffffff, { vertexColors: true }));
    door.name = 'royal-door-' + side;
    door.position.set(side * 6.8, 0, 4.05);
    addOutline(door, .12);
    gate.add(door);
  }
  for (const x of [-84, -47, 47, 84]) add(tower(x, -6, 8.5, Math.abs(x) > 60 ? 36 : 45, 24), 0.24);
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
