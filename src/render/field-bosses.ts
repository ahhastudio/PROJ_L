import { DETAILED } from './art-direction';
// 이벤트 중간보스. +z가 정면이고 발밑이 원점이다. 몸, 머리, 양손과 양발만 따로 움직인다.
import * as THREE from 'three';
import { box, cone, cyl, limb, merge, part } from './models';
import { group, newRig, type Rig } from './primitive-rigs';
import { addOutline, toonMaterial } from './toon';

const ink = 0x291d30, gold = 0xffbe37, cream = 0xfff0ca, red = 0xd33247;
const snow = 0xf4faff, blue = 0x397db5, frost = 0x9edced;
const sides = [-1, 1];
type Pieces = THREE.BufferGeometry[];
const puff = (color: number, x: number, y: number, z: number, rx: number, ry = rx, rz = rx) =>
  part(new THREE.IcosahedronGeometry(1, 2), color, { x, y, z, sx: rx, sy: ry, sz: rz });

function bind(pivot: THREE.Group, pieces: Pieces): void {
  const m = new THREE.Mesh(merge(pieces), toonMaterial(0xffffff, { vertexColors: true }));
  addOutline(m, 0.045);
  pivot.add(m);
}

type Boss = 'yawning_knight' | 'sand_mole' | 'snowman_captain' | 'yeti_bro';
const coat: Record<Boss, number> = { yawning_knight: 0x3a365a, sand_mole: 0x915341, snowman_captain: snow, yeti_bro: 0xc3ecff };

export function fieldBossKind(key: string): string {
  const id = key.slice('landmark:'.length);
  return key.startsWith('landmark:') && Object.hasOwn(coat, id) ? id : 'miniboss';
}

function sleepyEyes(head: Pieces, z: number, eyelid: number): void {
  for (const s of sides) {
    const x = s * 0.46;
    head.push(puff(ink, x, 0, z, 0.32, 0.27, 0.11), puff(cream, x, 0, z + 0.02, 0.28, 0.235, 0.12),
      puff(ink, x - s * 0.06, -0.04, z + 0.12, 0.12, 0.16, 0.06),
      puff(eyelid, x, 0.11, z + 0.08, 0.32, 0.18, 0.14),
      part(box(0.61, 0.055, 0.12), ink, { x, z: z + 0.2, rz: -s * 0.1 }));
  }
}

function fieldBoss(kind: Boss): Rig {
  const rig = newRig('swing'), fur = coat[kind];
  const yeti = kind === 'yeti_bro', mole = kind === 'sand_mole', knight = kind === 'yawning_knight';
  rig.height = 5;
  rig.hipsY = rig.hips.position.y = 0.6;
  const pivot = rig.head = group(rig.hips, 0, mole ? 2.38 : 2.67, 0.19);
  const body = [puff(fur, 0, 1.04, 0, yeti ? 1.68 : 1.29, 1.42, 1.12)];
  const head = [puff(fur, 0, 0, 0, 1.39, 1.15, 1.1)];
  if (knight) {
    const steel = 0x716891;
    head.push(part(cyl(1.32, 1.38, 1.14, 14), steel, { y: -0.16, sz: 0.9 }),
      part(cyl(1.45, 1.42, 0.16, 14), gold, { y: 0.46, sz: 0.94 }),
      puff(ink, 0, 0.07, 1.12, 1.12, 0.33, 0.25),
      puff(ink, 0, -0.56, 1.16, 0.29, 0.39, 0.16),
      puff(0xff7d80, 0, -0.76, 1.26, 0.19, 0.12, 0.08),
      limb([[0, 1, 0], [-0.12, 1.67, -0.1], [-0.86, 1.68, 0], [-1.46, 1.04, 0], [-1.86, 0.94, 0]], t => 0.09 + 0.31 * Math.sin(t * Math.PI), red, 19, 9),
      part(cyl(0.23, 0.36, 0.37), gold, { y: 1.12 }));
    for (const s of sides) {
      head.push(part(box(0.54, 0.095, 0.12), 0xffdd72, { x: s * 0.5, y: 0.06, z: 1.36, rz: -s * 0.15 }),
        puff(gold, s * 1.29, -0.08, 0, 0.21, 0.38, 0.4));
      for (const j of [0, 1]) head.push(part(box(0.11, 0.43, 0.14), ink, { x: s * (0.58 + j * 0.2), y: -0.48, z: 1.12 - j * 0.12 }));
    }
    body.push(part(cyl(1.05, 1.66, 2.5, 12), red, { y: 0.92, z: -0.68, sz: 0.65 }),
      part(new THREE.OctahedronGeometry(0.55), gold, { y: 1.1, z: 1.08, sz: 0.5 }));
  } else if (mole) {
    head.push(puff(0xe8b482, 0, -0.35, 0.85, 1.03, 0.6, 0.72), puff(0xd86568, 0, -0.18, 1.51, 0.38, 0.25, 0.27),
      puff(0xf39818, 0, 0.58, -0.04, 1.39, 0.88, 1.14), part(cyl(1.52, 1.52, 0.18, 16), gold, { y: 0.56, sz: 0.91 }),
      part(cyl(0.45, 0.45, 0.38, 12), 0x51404a, { y: 1.05, z: 1.03, rx: Math.PI / 2 }),
      part(cyl(0.32, 0.32, 0.19, 12), 0xffffa1, { y: 1.05, z: 1.21, rx: Math.PI / 2 }));
    for (const s of sides) {
      head.push(puff(ink, s * 0.65, 0.1, 0.94, 0.14, 0.13, 0.1), part(box(0.18, 0.28, 0.2), cream, { x: s * 0.1, y: -0.87, z: 1.22 }));
      for (const i of [0, 1]) head.push(part(box(0.72, 0.05, 0.07), ink, { x: s * 1.02, y: -0.35 - i * 0.16, z: 1.25, rz: s * (0.1 - 0.35 * i) }));
    }
    body.push(puff(0xffd5a1, 0, 0.8, 0.7, 0.89, 0.96, 0.5));
  } else if (yeti) {
    head.push(puff(blue, 0, -0.14, 0.57, 1.09, 0.9, 0.69), puff(ink, 0, -0.45, 1.12, 0.58, 0.29, 0.21),
      puff(0x235663, 0, -0.11, 1.23, 0.25, 0.14, 0.12));
    sleepyEyes(head, 1.15, 0x5999be);
    for (const s of sides) {
      head.push(limb([[s * 0.92, 0.42, 0], [s * 1.47, 0.68, 0], [s * 1.67, 1.24, -0.1], [s * 1.45, 1.58, -0.18]], t => 0.39 * (1 - t) + 0.02, 0x514160, 14, 8),
        part(cone(0.11, 0.34), cream, { x: s * 0.37, y: -0.36, z: 1.32, rx: Math.PI }));
      for (let j = 0; j < 3; j++) head.push(part(cone(0.31, 0.88), snow, { x: s * (1.14 - 0.16 * j), y: -0.35 - j * 0.25, z: 0.56, rz: Math.PI + s * 0.3 }));
    }
    for (let j = -2; j <= 2; j++) head.push(puff(snow, j * 0.31, 0.84 - 0.045 * j * j, 0.71, 0.37, 0.41, 0.35));
    body.push(puff(snow, 0, 1.16, 0.6, 1.28, 1.04, 0.65));
  } else {
    sleepyEyes(head, 1, 0xb4d6f3);
    head.push(part(cone(0.22, 1.07, 8), 0xff7f24, { y: -0.19, z: 1.48, rx: Math.PI / 2, rz: -0.39 }),
      part(cyl(0.69, 0.95, 0.86, 10), 0x224568, { x: -0.16, y: 1.19, rz: 0.19 }),
      part(cyl(1.18, 1.18, 0.14, 14), 0x1c2c4f, { x: -0.1, y: 0.81, rz: 0.19 }),
      part(new THREE.OctahedronGeometry(0.31), gold, { x: -0.12, y: 1.14, z: 0.86 }));
    for (let i = -2; i <= 2; i++) head.push(puff(ink, i * 0.2, -0.59 + 0.03 * i * i, 0.96, 0.064));
    body.push(part(cyl(1.21, 1.18, 0.46, 16), red, { y: 1.84 }), part(box(0.49, 1.51, 0.25), red, { x: 0.66, y: 1.25, z: 1.04, rz: 0.33 }),
      part(cyl(0.15, 0.15, 0.34), gold, { x: 0.51, y: 1.42, z: 1.25, rx: Math.PI / 2 }),
      puff(ink, 0, 1.04, 1.08, 0.15), puff(ink, 0, 0.46, 1.02, 0.14));
  }
  for (const s of sides) {
    const x = s * (yeti ? 1.6 : 1.21);
    const arm = group(rig.hips, x, 1.42, 0);
    if (s < 0) rig.armR = arm; else rig.armL = arm;
    const hand = [puff(fur, s * 0.16, -0.31, 0.19, 0.48, 0.86, 0.56),
      puff(mole ? 0xcd886b : yeti ? frost : knight ? 0x403955 : red, s * 0.27, -0.79, 0.68, yeti ? 0.76 : 0.56, 0.6, 0.58)];
    if (knight) hand.push(puff(0x777392, 0, 0.06, 0, 0.68, 0.58, 0.75), part(cyl(0.67, 0.7, 0.15), gold, { y: -0.15 }));
    if (mole) for (const i of [-1, 0, 1]) hand.push(part(cone(0.16, 0.78, 7), cream, { x: s * 0.28 + 0.29 * i, y: -0.9, z: 1.3, rx: 1.94 }));
    bind(arm, hand);
    const foot = group(rig.pose, s * 0.56, 0.65, 0);
    bind(foot, [puff(knight ? ink : yeti ? blue : mole ? 0x512c32 : 0x355378, 0, -0.29, 0.21, 0.52, 0.36, 0.7)]);
    rig.legs.push({ g: foot, axis: 'x', phase: s < 0 ? Math.PI : 0 });
  }
  bind(rig.hips, body);
  bind(pivot, head);
  return rig;
}

export const FIELD_BOSS_BUILDERS = {
  yawning_knight: () => fieldBoss('yawning_knight'),
  sand_mole: () => fieldBoss('sand_mole'),
  snowman_captain: () => fieldBoss('snowman_captain'),
  yeti_bro: () => fieldBoss('yeti_bro'),
};

// 휴식 자세에서 붙인 실루엣 장식. 기존 두 장식 메시 안에 합치고 항상 얼굴 앞을 비운다.
function regalia(kind: string, head: Pieces, chest: Pieces): void {
  const ring = (x: number, y: number, z: number, r: number) =>
    part(new THREE.TorusGeometry(r,.021,5,12),gold,{x,y,z});
  const cut = (x: number, y: number, z: number, size: number, color: number) =>
    part(new THREE.OctahedronGeometry(size),color,{x,y,z,sy:1.43,sz:.52});
  switch (kind) {
    case 'goblin':
      head.push(ring(-.853,1.389,.006,.109),cut(-.855,1.252,.013,.064,gold));
      break;
    case 'orc':
      // 앞치마와 같은 식당의 빨간 두건. 매듭 한쪽을 더 길게 뺀다.
      head.push(part(cyl(.442,.559,.137,20),red,{y:1.827,z:.047,sz:.97,rz:-.045}),
        puff(red,-.48,1.82,-.035,.124,.09,.092),
        part(cone(.102,.35,5),red,{x:-.65,y:1.907,z:-.055,rz:1.04}),
        part(cone(.084,.29,5),0x991d36,{x:-.635,y:1.756,z:-.08,rz:1.99}));
      break;
    case 'skeleton':
      head.push(part(cyl(.278,.278,.05,12),ink,{x:.212,y:1.968,rz:-.24}),
        part(cyl(.195,.173,.24,10),0x413851,{x:.249,y:2.092,rz:-.24}),
        part(cyl(.19,.19,.066,10),0x9f3751,{x:.229,y:2.03,rz:-.24}));
      break;
    case 'golem':
      for (let j=0;j<3;j++) head.push(part(new THREE.OctahedronGeometry(.084),j===1?0x4dcad5:0x93ffde,
        {x:-.51+j*.089,y:1.874+.068*(j%2),z:.204,sy:j===1?2.52:1.76,rz:.84-j*.39}));
      break;
    case 'demon':
      for (const s of sides) head.push(ring(s*.633,1.381,.067,.083),cut(s*.633,1.275,.072,.058,0xffb14a));
      break;
    case 'miniboss':
      for (const s of sides) chest.push(part(box(.105,.36,.055),s>0?red:0xa71a30,
        {x:.06*s,y:.752,z:.463,rz:s*.29}));
      chest.push(cut(0,.884,.482,.122,gold),cut(0,.887,.539,.075,red));
      break;
    case 'gatekeeper':
      for (const s of sides) {
        head.push(part(box(.17,.043,.04),gold,{x:.14*s,y:1.952,z:.521,rz:.32*s}));
        chest.push(puff(gold,.432*s,1.075,.045,.18,.083,.19));
        for (let j=0;j<3;j++) chest.push(part(cyl(.019,.014,.108,5),cream,{x:s*(.405+.061*j),y:.994,z:.21-.026*j}));
      }
      break;
    case 'demonLord':
      // 왕관 위의 보석 테두리와 깊게 패인 망토 칼라
      head.push(cut(0,2.133,.366,.155,0xffc544),cut(0,2.14,.422,.105,0xaa113c),
        cut(-.018,2.185,.481,.03,0xffcca7));
      for (const s of sides) {
        head.push(cut(.619*s,1.305,.106,.062,red));
        chest.push(part(cone(.246,.57,5),0x671534,{x:s*.488,y:1.16,z:-.215,rz:-s*.66}),
          part(cone(.18,.17,5),gold,{x:s*.629,y:1.342,z:-.214,rz:-s*.66}),
          puff(cream,.444*s,1.054,.092,.215,.114,.222),
          cut(.441*s,1.04,.31,.084,gold),cut(.441*s,1.04,.353,.043,red));
      }
      break;
  }
}

/** 기존 애니메이션을 따라가는 장식. 모델의 휴식 자세 좌표로 만든 뒤 머리/가슴 뼈에 고정한다. */
export function dressMonster(scene: THREE.Object3D, kind: string): void {
  const head: Pieces = [], chest: Pieces = [];
  if (kind === 'miniboss') {
    // 무리의 우두머리. 송곳니 목걸이와 붉은 매듭, 양쪽 금 귀고리.
    chest.push(part(cyl(0.44, 0.48, 0.17, 16), red, { y: 1.08, sz: 0.87 }));
    for (let i = -2; i <= 2; i++) chest.push(part(cone(0.067, 0.3 - Math.abs(i) * 0.05, 7), cream, {
      x: i * 0.14, y: 0.93 + 0.045 * Math.abs(i), z: 0.39 - 0.025 * i * i, rx: Math.PI - 0.18, rz: i * 0.15,
    }));
    for (const s of sides) head.push(part(new THREE.TorusGeometry(0.092, 0.03, 6, 12), gold, { x: s * 0.592, y: 1.67, z: 0.08 }));
  } else if (kind === 'demonLord') {
    chest.push(part(cyl(0.46, 0.54, 0.15, 16), cream, { y: 1.1, sz: 0.78 }),
      part(new THREE.OctahedronGeometry(0.173), gold, { y: 1, z: 0.41, sy: 1.25, sz: 0.5 }),
      part(new THREE.OctahedronGeometry(0.109), red, { y: 1, z: 0.474, sy: 1.3, sz: 0.45 }));
    for (const s of sides) {
      chest.push(puff(0xa51a42, 0.37 * s, 1.04, 0.04, 0.22, 0.15, 0.28));
      head.push(part(new THREE.TorusGeometry(0.078, 0.024, 6, 12), gold, { x: s * 0.62, y: 1.46, z: 0.1 }));
    }
  } else if (kind === 'gatekeeper') {
    chest.push(part(box(0.1, 0.19, 0.06), red, { x: 0.23, y: 0.94, z: 0.34 }),
      part(new THREE.OctahedronGeometry(0.101), gold, { x: 0.23, y: 0.85, z: 0.39, sz: 0.5 }));
  }
  if (DETAILED) regalia(kind, head, chest);
  for (const [name, parts] of [['Head', head], ['spine_03', chest]] as const) {
    if (!parts.length) continue;
    // GLTFLoader의 이름 중복 처리로 머리 메시가 Head, 뼈가 Head_1이 되는 모델도 있다.
    const bone = scene.getObjectsByProperty('isBone', true)
      .find(o => o.name === name || (DETAILED && o.userData.name === name));
    if (!bone) continue;
    const detail = new THREE.Mesh(merge(parts), toonMaterial(0xffffff, { vertexColors: true }));
    scene.add(detail);
    bone.attach(detail);
  }
}
