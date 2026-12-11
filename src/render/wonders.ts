// 세상의 큰 볼거리: 단풍숲의 세계수, 설산의 드워프 굴과 잠자는 용, 잿빛 땅의 거인의 뼈. 멀리 마당에서도 보이게 크다(m 단위).
// 모두 앞(+z)이 집을 보게 선다. 부서지지 않는다.
import * as THREE from 'three';
import { box, cone, cyl, glowing, merge, part, type Place } from './models';
import { simToWorld, type Stage } from './scene';
import { addOutline, toonMaterial } from './toon';

type Geo = THREE.BufferGeometry;
export interface WonderSpot { id: 'tree' | 'dwarf' | 'dragon' | 'bones'; x: number; y: number; /** 둘레를 비우는 반지름 */ r: number; size: number; }
export const WONDERS: readonly WonderSpot[] = [
  { id: 'tree', x: 5200, y: 1900, r: 290, size: 2.2 },
  { id: 'dwarf', x: -3800, y: 300, r: 340, size: 1.5 },
  { id: 'dragon', x: -6900, y: 2700, r: 860, size: 1.8 },
  { id: 'bones', x: -4300, y: 6100, r: 440, size: 1.8 },
];

const ball = (r: number, d = 2): Geo => new THREE.IcosahedronGeometry(r, d);
const fract = (v: number): number => v - Math.floor(v);
const rnd = (i: number, k: number): number => fract(Math.sin(i * 127.1 + k * 311.7) * 43758.5453);

function body(parts: Geo[], outline = 1.2): THREE.Mesh {
  const m = new THREE.Mesh(merge(parts.map((p) => (p.index ? p.toNonIndexed() : p))), toonMaterial(0xffffff, { vertexColors: true }));
  addOutline(m, outline);
  m.castShadow = false;           // 그림자 지도보다 훨씬 크다
  return m;
}

/** 점들을 잇는 굵기가 변하는 관. r(0..1) = 그 자리 반지름. */
function limb(points: readonly (readonly [number, number, number])[], r: (t: number) => number, color: number, seg = 24, round = 10): Geo {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const g = new THREE.TubeGeometry(curve, seg, 1, round, false);
  const pos = g.getAttribute('position');
  const c = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i <= seg; i++) {
    curve.getPointAt(i / seg, c);
    for (let j = 0; j <= round; j++) {
      const n = i * (round + 1) + j;
      v.fromBufferAttribute(pos, n).sub(c).multiplyScalar(Math.max(0.01, r(i / seg))).add(c);
      pos.setXYZ(n, v.x, v.y, v.z);
    }
  }
  return part(g, color);
}

/** 눈 덮인 바위산: 여러 봉우리. [x, z, 반지름, 높이] */
function mountain(peaks: readonly (readonly [number, number, number, number])[], rock: number, dark: number): Geo[] {
  return peaks.flatMap(([x, z, r, h], i) => {
    const ry = i * 1.3;
    const snow = (f: number): Place => ({ x, y: h - (h * f) / 2 + h * 0.012, z, ry });
    return [
      part(cone(r, h, 9), i % 2 ? dark : rock, { x, y: h / 2, z, ry }),
      part(cone(r * 0.42, h * 0.4, 9), 0xf6faff, snow(0.4)),
      ...[0, 1, 2, 3].map((k) => {
        const a = k * 1.6 + i, d = r * 0.36;
        return part(cone(r * 0.12, h * 0.26, 4), 0xf6faff, { x: x + Math.sin(a) * d, y: h * 0.57, z: z + Math.cos(a) * d, rx: Math.PI });
      }),
    ];
  });
}

/** 세계수: 뒤틀린 굵은 줄기, 사방으로 뻗은 뿌리, 단풍 구름, 둥근 엘프 집들의 불빛. */
function worldTree(): THREE.Group {
  const g = new THREE.Group();
  const bark = 0x8a5a38, barkDark = 0x6e4428;
  const wood: Geo[] = [
    limb([[0, -10, 0], [6, 70, 0], [-8, 140, 4], [4, 225, 0]], (t) => 48 * (1 - t) ** 1.6 + 22, bark, 20, 14),
  ];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.2, s = Math.sin(a), c = Math.cos(a), L = 110 + rnd(i, 1) * 50;
    wood.push(limb([[s * 22, 60, c * 22], [s * 55, 20, c * 55], [s * L, -8, c * L]], (t) => 20 * (1 - t) + 4, i % 2 ? bark : barkDark, 10, 8));
  }
  const tips: [number, number, number][] = [];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a), L = 135 + rnd(i, 2) * 30, h = 235 + rnd(i, 3) * 55;
    tips.push([s * L, h, c * L]);
    wood.push(limb([[0, 150, 0], [s * 60, 190, c * 60], [s * L, h, c * L]], (t) => 17 * (1 - t) + 5, bark, 10, 8));
  }
  g.add(body(wood, 1.6));
  const leaf = [0xe8862e, 0xf2a83a, 0xd9602c, 0xf6c452];
  const crown: Geo[] = [];
  const puff = (x: number, y: number, z: number, r: number, c: number): void => { crown.push(part(ball(r), c, { x, y, z, sy: 0.74 })); };
  tips.forEach(([x, y, z], i) => {
    puff(x, y + 14, z, 78, leaf[i % 3]);
    puff(x * 1.35, y - 10, z * 1.35, 46, leaf[(i + 1) % 4]);
  });
  for (let i = 0; i < 6; i++) { const a = i * 1.05 + 0.4; puff(Math.sin(a) * 72, 330, Math.cos(a) * 72, 74, leaf[(i + 1) % 4]); }
  puff(0, 375, 0, 82, leaf[3]);
  puff(0, 270, 0, 100, leaf[2]);
  g.add(body(crown, 1.8));
  // 엘프 집과 불빛
  const huts: Geo[] = [];
  for (let i = 0; i < 12; i++) {
    const a = i * 2.4, y = 24 + i * 13, d = 48 * (1 - y / 235) ** 1.6 + 29, x = Math.sin(a) * d, z = Math.cos(a) * d;
    huts.push(part(cyl(8, 6, 13, 10), 0xf3e3bd, { x, y, z }), part(cone(13, 13, 10), i % 2 ? 0x4f9a6a : 0xb8463a, { x, y: y + 13, z }));
    g.add(glowing(ball(2.6, 1), 0xffe27a, { x: x * 1.22, y: y + 1, z: z * 1.22 }));
  }
  g.add(body(huts, 0.6));
  for (let i = 0; i < 16; i++) { const [x, y, z] = tips[i % 7]; g.add(glowing(ball(3.4, 1), 0xfff0a0, { x: x * (0.7 + rnd(i, 4) * 0.5), y: y - 62 - rnd(i, 5) * 40, z: z * (0.7 + rnd(i, 6) * 0.5) })); }
  return g;
}

/** 드워프 굴: 바위산에 뚫은 거대한 돌문, 불빛, 문지기 석상, 굴뚝, 광차. */
function dwarfHall(): THREE.Group {
  const g = new THREE.Group();
  g.add(body(mountain([[0, -120, 190, 300], [-150, -150, 130, 200], [140, -140, 150, 235], [-70, -40, 90, 120], [85, -35, 85, 105], [0, -250, 200, 260]], 0x8f8c98, 0x767482), 1.4));
  const stone = 0xb4aea4, dark = 0x7d766e, gold = 0xf0b63a;
  const gate: Geo[] = [
    part(box(150, 14, 46), dark, { y: 5, z: 44 }), part(box(128, 8, 30), stone, { y: 14, z: 38 }),
    part(box(150, 24, 34), stone, { y: 112, z: 26 }), part(box(160, 8, 40), dark, { y: 127, z: 26 }),
    part(cone(86, 36, 4), stone, { y: 148, z: 26, ry: Math.PI / 4, sz: 0.3 }),
    part(box(112, 100, 8), 0x3a2c2a, { y: 62, z: 14 }),
  ];
  for (const s of [-1, 1]) {
    for (const x of [64, 40]) gate.push(
      part(box(17, 90, 17), stone, { x: s * x, y: 60, z: 32 }), part(box(22, 10, 22), gold, { x: s * x, y: 22, z: 32 }), part(box(22, 10, 22), gold, { x: s * x, y: 100, z: 32 }));
    // 수염 난 드워프 석상
    const x = s * 108;
    gate.push(
      part(box(44, 16, 40), dark, { x, y: 8, z: 46 }), part(cyl(17, 21, 52, 8), 0xa39c92, { x, y: 42, z: 46 }),
      part(ball(15, 1), 0xb0a99e, { x, y: 80, z: 48 }), part(cone(17, 44, 8), 0xcfc8bb, { x, y: 58, z: 58, rx: Math.PI }),
      part(cyl(16, 18, 10, 10), dark, { x, y: 90, z: 47 }), part(cone(9, 18, 8), gold, { x, y: 102, z: 47 }),
      ...[-1, 1].map((k) => part(cone(4.5, 26, 6), 0xf2ead8, { x: x + k * 17, y: 101, z: 47, rz: -k * 0.5 })),
      part(cyl(3, 3, 78, 6), 0x7a4c2c, { x: x - s * 25, y: 46, z: 60 }), part(box(26, 17, 17), 0x8b8f9c, { x: x - s * 25, y: 86, z: 60 }));
  }
  // 문 위의 망치와 모루
  gate.push(part(box(7, 24, 5), gold, { y: 142, z: 46 }), part(box(27, 12, 9), gold, { y: 152, z: 46 }));
  // 굴뚝과 광차 길
  for (const [x, z, h] of [[-105, -10, 150], [112, -5, 135], [125, -40, 190]] as const) gate.push(part(cyl(9, 12, h, 8), dark, { x, y: h / 2, z }), part(cyl(13, 13, 10, 8), 0x5e5852, { x, y: h, z }));
  for (const s of [-1, 1]) gate.push(part(box(2.4, 2, 150), 0x6b6f7a, { x: 24 + s * 7, y: 3, z: 110 }));
  for (let i = 0; i < 12; i++) gate.push(part(box(24, 1.6, 4), 0x7a4c2c, { x: 24, y: 1, z: 46 + i * 12 }));
  for (const z of [112, 146]) {
    gate.push(part(box(22, 14, 24), 0x7a4c2c, { x: 24, y: 15, z }), part(box(25, 3, 27), 0x5e5852, { x: 24, y: 22, z }));
    for (let i = 0; i < 5; i++) gate.push(part(ball(6, 0), i % 2 ? gold : 0x56c8e8, { x: 17 + rnd(i, z) * 14, y: 25, z: z - 8 + rnd(i, z + 1) * 16 }));
  }
  g.add(body(gate, 0.8));
  // 굴 안의 불빛: 아치 문
  const arch = new THREE.Shape();
  arch.moveTo(-28, 0); arch.lineTo(-28, 52); arch.absarc(0, 52, 28, Math.PI, 0, true); arch.lineTo(28, 0); arch.closePath();
  g.add(glowing(new THREE.ShapeGeometry(arch, 12), 0xff9a36, { y: 14, z: 18.6 }));
  const inner = new THREE.Shape();
  inner.moveTo(-15, 0); inner.lineTo(-15, 42); inner.absarc(0, 42, 15, Math.PI, 0, true); inner.lineTo(15, 0); inner.closePath();
  g.add(glowing(new THREE.ShapeGeometry(inner, 12), 0xffdc7a, { y: 14, z: 19.4 }));
  for (const s of [-1, 1]) for (const x of [52, 84]) g.add(glowing(cone(5, 15, 6), 0xffb040, { x: s * x, y: 30, z: 58 }));
  for (const [x, y, z] of [[-70, 92, -2], [76, 88, 2], [-30, 190, -38], [34, 182, -36], [-110, 70, 0]] as const) g.add(glowing(box(8, 11, 4), 0xffc860, { x, y, z: z + 30 }));
  return g;
}

/** 잠자는 용: 설산 꼭대기를 감고 엎드려 코를 곤다. tick: 숨쉬기와 'Z'. */
function sleepingDragon(): { group: THREE.Group; tick: (t: number) => void } {
  const g = new THREE.Group();
  // 봉우리가 잘려 평평한 산
  g.add(body([
    part(cyl(255, 450, 150, 14), 0x8d93a6, { y: 75 }), part(cyl(260, 305, 44, 14), 0xf6faff, { y: 134 }),
    ...Array.from({ length: 14 }, (_, k) => part(cone(52, 40 + rnd(k, 8) * 50, 5), 0xf6faff, { x: Math.sin((k * Math.PI) / 7) * 298, y: 100, z: Math.cos((k * Math.PI) / 7) * 298, rx: Math.PI })),
    ...mountain([[-330, -160, 200, 330], [350, -170, 210, 300], [20, -380, 270, 470], [-370, 120, 130, 150], [390, 130, 120, 130]], 0x8d93a6, 0x7a8094),
  ], 1.8));
  const dragon = new THREE.Group();
  dragon.position.y = 156;
  dragon.scale.setScalar(1.45);
  dragon.rotation.y = -0.25;
  g.add(dragon);
  const red = 0xd23c34, deep = 0xa82a2c, belly = 0xf2c474, horn = 0xf3e6c4;
  // 몸통은 가운데 웅크린 덩어리, 목은 앞으로 내려와 머리를 벼랑 끝에 얹고, 꼬리는 뒤로 돌아 앞까지 감는다
  const trunk = new THREE.Group();
  dragon.add(trunk);
  trunk.add(body([
    part(ball(92, 2), red, { x: 20, y: 46, z: -20, sx: 1.3, sy: 0.86 }),
    part(ball(66, 2), red, { x: 100, y: 34, z: -8 }), part(ball(60, 2), red, { x: -62, y: 38, z: 14 }),
    ...[-70, -30, 12, 54, 95, 130].map((x, i) => part(cone(13 - Math.abs(i - 2), 34, 4), horn, { x, y: 122 - Math.abs(x - 15) * 0.38, z: -22 })),
  ], 1.6));
  // 접은 날개
  for (const s of [1, -1]) {
    const w = new THREE.Shape();
    w.moveTo(0, 0); w.lineTo(-20, 92); w.lineTo(78, 134); w.lineTo(205, 62);
    w.quadraticCurveTo(160, 52, 148, 14); w.quadraticCurveTo(112, 34, 88, -8); w.quadraticCurveTo(55, 20, 0, 0);
    const wing = new THREE.ExtrudeGeometry(w, { depth: 5, bevelEnabled: false });
    const at: Place = { x: -30, y: 62, z: s > 0 ? 46 : -92, ry: s * -0.12, rx: s * -0.34, sx: 0.95, sy: 0.95 };
    trunk.add(body([part(wing, s > 0 ? 0xe8744a : deep, at)], 1.4));
    trunk.add(body([limb([[-30, 62, s > 0 ? 46 : -92], [-49, 145, s > 0 ? 20 : -64], [44, 182, s > 0 ? -2 : -46]], (t) => 9 - 5 * t, deep, 12, 7)], 1));
  }
  const rest: Geo[] = [
    limb([[-70, 46, 20], [-125, 62, 62], [-118, 48, 128], [-70, 24, 160]], (t) => 42 - 12 * t, red, 18, 12),            // 목
    limb([[118, 32, -10], [180, 24, 40], [165, 18, 130], [75, 15, 176], [-5, 12, 186]], (t) => 40 * (1 - t) ** 0.9 + 4, red, 26, 10),   // 꼬리
    part(cone(20, 44, 4), deep, { x: -22, y: 12, z: 187, rz: Math.PI / 2 }),
  ];
  for (const [x, z] of [[64, 78], [-20, 84]] as const) {                                                                    // 앞발
    rest.push(part(ball(28, 1), red, { x, y: 16, z, sz: 1.5, sy: 0.75 }), ...[-12, 0, 12].map((k) => part(cone(6, 22, 5), horn, { x: x + k, y: 5, z: z + 44, rx: Math.PI / 2 })));
  }
  for (let i = 0; i < 7; i++) { const t = i / 6, a = 1.2 + t * 2.0; rest.push(part(cone(9 - i, 22, 4), horn, { x: 95 + Math.sin(a) * 95 - t * 60, y: 42 - i * 3, z: 70 - Math.cos(a) * 95 })); }
  dragon.add(body(rest, 1.5));
  // 머리: 앞(+z)을 보고 턱을 괴고 잔다
  const head = new THREE.Group();
  head.position.set(-52, 8, 178);
  head.rotation.y = 0.25;
  dragon.add(head);
  const hp: Geo[] = [
    part(ball(42, 2), red, { y: 34, sx: 1.05, sy: 0.85 }), part(ball(33, 2), red, { y: 24, z: 46, sx: 1, sy: 0.66, sz: 1.15 }),
    part(ball(31, 2), belly, { y: 11, z: 40, sx: 1, sy: 0.42, sz: 1.25 }),
    ...[-1, 1].flatMap((s) => [
      part(ball(4.5, 1), 0x6e1a1c, { x: s * 12, y: 30, z: 77, sy: 0.7 }),
      part(cone(12, 62, 7), horn, { x: s * 26, y: 76, z: -20, rx: -0.65, rz: s * -0.35 }),
      part(cone(15, 40, 4), deep, { x: s * 46, y: 42, z: -14, rz: s * -1.2 }),
      part(cone(4.5, 13, 5), 0xffffff, { x: s * 22, y: 8, z: 72, rx: Math.PI }),
    ]),
  ];
  head.add(body(hp, 1.4));
  // 감은 눈: 아래로 휜 두 줄
  for (const s of [-1, 1]) {
    const lid = new THREE.Mesh(new THREE.TorusGeometry(13, 3.2, 6, 14, Math.PI), new THREE.MeshBasicMaterial({ color: 0x1d1420 }));
    lid.position.set(s * 24, 54, 30);
    lid.rotation.set(-0.2, s * 0.6, Math.PI);
    head.add(lid);
  }
  // 코 고는 Z 셋
  const z = new THREE.Shape();
  ([[0, 0], [30, 0], [30, 7], [11, 7], [30, 30], [30, 37], [0, 37], [0, 30], [19, 30], [0, 7]] as const).forEach(([x, y], i) => { if (i) z.lineTo(x, y); else z.moveTo(x, y); });
  z.closePath();
  const zg = new THREE.ExtrudeGeometry(z, { depth: 5, bevelEnabled: false }).translate(-15, -18, 0);
  const zs = [0, 1, 2].map(() => {
    const m = body([part(zg.clone(), 0xffffff)], 2);
    g.add(m);
    return m;
  });
  const tick = (t: number): void => {
    const breath = Math.sin(t * 1.3);
    trunk.scale.set(1, 1 + breath * 0.035, 1 + breath * 0.02);
    head.position.y = 8 + Math.max(0, breath) * 2;
    zs.forEach((m, i) => {
      const u = fract(t * 0.16 + i / 3);
      m.position.set(-70 + u * 120 + Math.sin(u * 9) * 12, 300 + u * 190, 250);
      m.scale.setScalar(Math.max(0.01, (0.5 + u * 1.3) * Math.min(1, (1 - u) * 5)));
      m.rotation.z = Math.sin(u * 7 + i) * 0.25;
    });
  };
  tick(0);
  return { group: g, tick };
}

/** 거인의 뼈: 누운 거인. 해골은 집 쪽을 보고, 갈비뼈가 아치로 늘어서고, 녹슨 큰 칼이 꽂혀 있다. */
function giantBones(): THREE.Group {
  const g = new THREE.Group();
  const bone = 0xf0e6cc, old = 0xd9cba8, dark = 0x2a2226;
  const out: Geo[] = [];
  // 해골(땅에 반쯤 기대 있다)
  out.push(
    part(ball(62, 2), bone, { x: -120, y: 66, z: 70, sx: 1, sy: 1.02, sz: 1.05 }),
    part(box(70, 34, 40), bone, { x: -120, y: 24, z: 108 }), part(box(58, 14, 44), old, { x: -120, y: 6, z: 112 }),
    ...[-1, 1].map((s) => part(ball(15, 1), old, { x: -120 + s * 42, y: 36, z: 104 })),
  );
  for (let i = -3; i <= 3; i++) out.push(part(box(8, 13, 6), 0xfffaea, { x: -120 + i * 9.4, y: 14, z: 130 }));
  // 등뼈와 갈비뼈
  for (let i = 0; i < 13; i++) out.push(part(ball(15 - i * 0.35, 1), i % 2 ? old : bone, { x: -54 + i * 27, y: 13, z: 10 - i * 3, sz: 1.3 }));
  for (let i = 0; i < 6; i++) {
    const x = -20 + i * 30, h = 128 - Math.abs(i - 2) * 16, w = 84 - Math.abs(i - 2) * 9, cz = 4 - i * 3;
    for (const s of [-1, 1]) {
      if (i === 4 && s > 0) { out.push(limb([[x, 12, cz], [x + 2, 24, cz + w * 0.7], [x + 5, 58, cz + w]], (t) => 8 - 3 * t, bone, 10, 7)); continue; }   // 부러진 갈비
      out.push(limb([[x, 12, cz], [x, 20, cz + s * w * 0.72], [x + 3, h * 0.62, cz + s * w], [x + 8, h, cz + s * w * 0.5], [x + 12, h * 1.02, cz + s * w * 0.18]], (t) => 9 - 5 * t, i % 2 ? old : bone, 18, 7));
    }
  }
  // 골반과 다리뼈, 하늘로 뻗은 팔과 손
  out.push(part(ball(38, 1), old, { x: 305, y: 20, z: -30, sy: 0.65 }));
  for (const s of [-1, 1]) out.push(limb([[318, 16, -30 + s * 26], [400, 22, -30 + s * 62], [480, 8, -30 + s * 70]], (t) => 11 + 6 * Math.abs(t - 0.5), bone, 12, 8));
  out.push(limb([[30, 10, 118], [5, 70, 150], [-14, 128, 158]], (t) => 9 + 8 * Math.abs(t - 0.5), bone, 12, 8), part(ball(17, 1), old, { x: -15, y: 136, z: 159, sz: 0.6 }));
  for (let i = 0; i < 5; i++) {
    const x = -36 + i * 10.5, lean = (i - 2) * 7, H = [30, 44, 50, 45, 34][i];
    out.push(limb([[x, 142, 160], [x + lean, 142 + H * 0.55, 163], [x + lean * 1.5, 142 + H, 176]], (t) => 5.4 - 2 * t, bone, 8, 6));
  }
  g.add(body(out, 1.3));
  // 눈구멍과 코, 이마의 금
  g.add(body([
    ...[-1, 1].map((s) => part(ball(17, 2), dark, { x: -120 + s * 25, y: 70, z: 121, sz: 0.55, sy: 1.1 })),
    part(cone(9, 18, 3), dark, { x: -120, y: 47, z: 127 }),
  ], 0.8));
  for (const s of [-1, 1]) g.add(glowing(ball(3.6, 1), 0x8affd0, { x: -120 + s * 25, y: 70, z: 131 }));
  // 꽂힌 큰 칼
  g.add(body([
    part(box(26, 190, 7), 0x9a8f86, { x: 150, y: 95, z: 132, rz: 0.16 }), part(box(5, 180, 9), 0xb9aea2, { x: 150, y: 98, z: 132, rz: 0.16 }),
    part(box(96, 13, 15), 0x8a5a36, { x: 134, y: 194, z: 132, rz: 0.16 }), part(cyl(7, 7, 52, 8), 0x5e3c28, { x: 128.5, y: 226, z: 132, rz: 0.16 }),
    part(ball(12, 1), 0xc89a3a, { x: 123.5, y: 256, z: 132 }),
  ], 1));
  return g;
}

export class Wonders {
  private readonly tickDragon: (t: number) => void;

  constructor(stage: Stage) {
    const dragon = sleepingDragon();
    this.tickDragon = dragon.tick;
    const groups = { tree: worldTree(), dwarf: dwarfHall(), dragon: dragon.group, bones: giantBones() };
    for (const w of WONDERS) {
      const g = groups[w.id];
      simToWorld(w.x, w.y, g.position, 0);
      g.rotation.y = Math.atan2(-w.x, w.y);       // 집을 본다
      g.scale.setScalar(w.size);
      stage.origin.add(g);
    }
  }

  update(t: number): void { this.tickDragon(t); }
}
