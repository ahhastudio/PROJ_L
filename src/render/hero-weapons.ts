// 용사의 무기: 멀리서도 알아보게 크고 또렷한 만화풍 무기 넷.
// 저마다 'weaponCore' 묶음 안에 자루에서 끝으로 +y, 날(활은 화살이 나가는 쪽)이 +z가 되게 만든다(자세가 이 축으로 돌린다).
import * as THREE from 'three';
import { WEAPON_TIP } from './assets';
import { add, ball, box, cone, cyl, group, shared } from './primitive-rigs';
import { addOutline, toonMaterial } from './toon';

export const WEAPON_CORE = 'weaponCore';
/** 차지에 따라 바뀌는 소품 조각의 이름(glb 배우가 쥔 복제본에서도 이름으로 다시 찾는다). */
export const PART = { string0: 'bowString0', string1: 'bowString1', arrow: 'nockedArrow', orb: 'staffOrb', relic: 'relic', halo: 'halo' } as const;

/** 합동기에서 동료의 기가 모이는 자리: 칼집에 꽂힌 검은 날밑, 지팡이는 구슬, 나머지는 무기 끝. */
export function gatherPoint(hero: THREE.Object3D): THREE.Object3D | undefined {
  if (hero.getObjectByName('swordBlade')) return hero.getObjectByName(WEAPON_CORE);
  return hero.getObjectByName(PART.orb) ?? hero.getObjectByName(WEAPON_TIP);
}

const GOLD = 0xffc93c, GOLD_DARK = 0xd9932a, LEATHER = 0x8a4a2c, WOOD = 0x9c5f31, WOOD_DARK = 0x74421f;

function core(parent: THREE.Object3D): THREE.Group {
  const g = group(parent);
  g.name = WEAPON_CORE;
  return g;
}

function tipAt(parent: THREE.Object3D, y: number, z = 0): void {
  group(parent, 0, y, z).name = WEAPON_TIP;
}

/** (z, y) 윤곽을 x 두께만큼 밀어낸 판(모서리를 깎는다). */
function slab(points: readonly (readonly [number, number])[], thick: number, bevel: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  points.forEach(([z, y], i) => (i ? s.lineTo(z, y) : s.moveTo(z, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, curveSegments: 6 });
  g.translate(0, 0, -thick / 2);
  g.rotateY(-Math.PI / 2);       // 윤곽의 가로가 +z로
  return g;
}

function tube(points: readonly (readonly [number, number, number])[], r: number, seg = 24): THREE.BufferGeometry {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), seg, r, 7);
}

function shiny(parent: THREE.Object3D, g: THREE.BufferGeometry, color: number, emissive: number, outline = 0.018): THREE.Mesh {
  const m = new THREE.Mesh(g, toonMaterial(color, { emissive }));
  if (outline > 0) addOutline(m, outline);
  parent.add(m);
  return m;
}

/** 넓적한 큰 검: 끝으로 갈수록 넓어지는 날, 하늘빛 심, 날개 날밑과 붉은 보석. */
export function buildGreatSword(parent: THREE.Object3D): void {
  const g = core(parent);
  g.scale.setScalar(1.25);
  const blade = group(g);
  blade.name = 'swordBlade';
  shiny(blade, shared('swBlade', () => slab([[-0.085, 0.16], [0.085, 0.16], [0.13, 0.78], [0.115, 0.92], [0, 1.16], [-0.115, 0.92], [-0.13, 0.78]], 0.03, 0.016)), 0xe9f2ff, 0x2a3140);
  // 날의 한쪽은 조금 어둡게, 가운데는 빛나는 심
  add(blade, shared('swShade', () => slab([[-0.01, 0.2], [0.07, 0.2], [0.108, 0.78], [0.095, 0.9], [0.0, 1.09]], 0.066, 0)), 0xb4c8ea, {}, 0);
  add(blade, shared('swCore', () => slab([[-0.026, 0.2], [0.026, 0.2], [0.034, 0.7], [0, 0.86], [-0.034, 0.7]], 0.075, 0)), 0x56b8ff, {}, 0, true);
  // 날밑: 위로 휜 금빛 날개
  add(g, shared('swGuard', () => slab([[-0.26, 0.22], [-0.2, 0.1], [0, 0.07], [0.2, 0.1], [0.26, 0.22], [0.13, 0.17], [0, 0.18], [-0.13, 0.17]], 0.07, 0.012)), GOLD, {}, 0.018);
  for (const s of [1, -1]) add(g, shared('swGem', () => new THREE.OctahedronGeometry(0.055)), 0xff3b4e, { x: s * 0.055, y: 0.125, sx: 0.6, sy: 1.15 }, 0.01);
  add(g, cyl(0.03, 0.034, 0.22, 8), LEATHER, { y: -0.02 }, 0.018);
  for (const y of [-0.08, 0, 0.06]) add(g, cyl(0.039, 0.039, 0.02, 8), GOLD_DARK, { y }, 0);
  add(g, ball(0.06, 10), GOLD, { y: -0.16 }, 0.018);
  tipAt(blade, 1.12);
}

/** 크게 휜 활: 나뭇결 몸통, 금빛 끝, 잎사귀 장식. item은 +y가 위, +z가 앞. */
export function buildGreatBow(parent: THREE.Object3D): void {
  const g = core(parent);
  // 손의 회전축과 소품 중심이 일치하도록 모든 자식을 함께 옮긴다.
  const gripZ = 0.175;
  g.position.z = -gripZ;
  const half = 0.66;
  const limb = (s: number): readonly (readonly [number, number, number])[] => [[0, 0, 0.17], [0, s * 0.2, 0.2], [0, s * 0.42, 0.12], [0, s * 0.58, 0.0], [0, s * half, -0.02], [0, s * 0.76, 0.08]];
  for (const s of [1, -1]) {
    add(g, shared(`bwLimb${s}`, () => tube(limb(s), 0.042)), WOOD, {}, 0.018);
    add(g, shared(`bwInlay${s}`, () => tube(limb(s).slice(0, 4).map(([x, y, z]) => [x, y, z + 0.026] as const), 0.026)), 0x62c24a, {}, 0);
    add(g, ball(0.058, 8), GOLD, { y: s * 0.77, z: 0.085 }, 0.016);
    add(g, cyl(0.052, 0.052, 0.05, 8), GOLD, { y: s * 0.21, z: 0.195 }, 0.014);
    // 잎사귀
    add(g, shared('bwLeaf', () => slab([[0, 0], [0.07, 0.08], [0.06, 0.2], [0, 0.28], [-0.03, 0.15]], 0.015, 0.006)), 0x4fae3c, { y: s * 0.3, z: 0.2, rx: s > 0 ? 0.6 : Math.PI - 0.6 }, 0.012);
    const sg = group(g, 0, s * half, -0.02);
    add(sg, cyl(0.009, 0.009, 1, 4), 0xfff6dc, { y: -s * 0.5 }, 0);
    sg.name = s > 0 ? PART.string0 : PART.string1;
    sg.userData.bowHalf = half;
  }
  add(g, cyl(0.055, 0.055, 0.24, 8), LEATHER, { z: gripZ }, 0.016).name = 'archerGrip';
  const arrow = group(g, 0, 0, -0.02);
  add(arrow, cyl(0.02, 0.02, 0.85, 6), 0xf0d29a, { z: 0.43, rx: Math.PI / 2 }, 0.012);
  add(arrow, cone(0.07, 0.2, 4), 0xbfff6a, { z: 0.93, rx: Math.PI / 2 }, 0.014);
  for (const rz of [0, Math.PI / 2]) add(arrow, box(0.16, 0.01, 0.16), 0xff6b5a, { z: 0.08, rz }, 0.008);
  arrow.visible = false;
  arrow.name = PART.arrow;
  tipAt(g, 0, 0.35);
}

/** 마법 지팡이: 끝이 돌돌 말린 나무가 큰 불 수정을 감싼다. */
export function buildGreatStaff(parent: THREE.Object3D): void {
  const g = core(parent);
  add(g, shared('stWood', () => tube([[0, -0.5, 0], [0, -0.1, 0.015], [0, 0.35, -0.015], [0, 0.72, 0.0], [0, 0.9, -0.17], [0, 1.16, -0.24], [0, 1.4, -0.1], [0, 1.42, 0.12], [0, 1.28, 0.2]], 0.05, 40)), WOOD, {}, 0.02);
  add(g, ball(0.065, 8), WOOD_DARK, { y: 1.27, z: 0.2 }, 0.016);
  add(g, shared('stTwig', () => tube([[0, 0.72, 0], [0, 0.84, 0.13], [0, 0.98, 0.17]], 0.034, 10)), WOOD_DARK, {}, 0.014);
  for (const y of [-0.45, 0.16, 0.62]) add(g, cyl(0.07, 0.07, 0.055, 10), GOLD, { y }, 0.014);
  const orb = group(g, 0, 1.13, 0.0);
  orb.name = PART.orb;
  shiny(orb, shared('stGem', () => new THREE.OctahedronGeometry(0.17).scale(0.8, 1.25, 0.8)), 0xff7a2e, 0xb8380c);
  add(orb, shared('stCore', () => new THREE.OctahedronGeometry(0.1).scale(1, 1.3, 1)), 0xffe27a, { x: 0.06 }, 0, true);
  add(orb, shared('stCore', () => new THREE.OctahedronGeometry(0.1).scale(1, 1.3, 1)), 0xffe27a, { x: -0.06 }, 0, true);
  tipAt(g, 1.15);
}

/** 성스러운 홀: 해 모양 머리에 하얀 날개. */
export function buildGreatSceptre(parent: THREE.Object3D): void {
  const g = core(parent);
  add(g, cyl(0.035, 0.042, 0.85, 8), 0xfff6e6, { y: 0.16 }, 0.018);
  for (const y of [-0.24, 0.12, 0.54]) add(g, cyl(0.06, 0.06, 0.05, 10), GOLD, { y }, 0.014);
  add(g, cone(0.06, 0.14, 8), GOLD, { y: -0.33, rx: Math.PI }, 0.014);
  const head = group(g, 0, 0.8, 0);
  add(head, shared('scRing', () => new THREE.TorusGeometry(0.15, 0.036, 8, 22)), GOLD, {}, 0.018);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2, r = i % 2 ? 0.23 : 0.25;
    if (i === 6) continue;         // 자루 쪽
    add(head, cone(0.042, i % 2 ? 0.11 : 0.16, 4), GOLD, { x: Math.cos(a) * r, y: Math.sin(a) * r, rz: a - Math.PI / 2 }, 0.012);
  }
  const relic = group(head);
  relic.name = PART.relic;
  shiny(relic, shared('scGem', () => new THREE.IcosahedronGeometry(0.1, 1)), 0xfff3b0, 0x8a6a10, 0.012);
  for (const s of [1, -1]) {
    for (let i = 0; i < 3; i++) {
      add(g, shared(`scWing${i}`, () => new THREE.SphereGeometry(1, 10, 8).scale(0.13 - i * 0.02, 0.045, 0.03)), 0xffffff,
        { x: s * (0.15 - i * 0.015), y: 0.62 - i * 0.07, rz: s * (0.55 - i * 0.18) }, 0.012);
    }
  }
  tipAt(g, 0.8);
}
