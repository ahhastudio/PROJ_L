// 이벤트 대상의 도형 배우: 중간보스(크고 위협적인 뿔 달린 거한)와 보물상자(금테 두른 나무 상자).
// 다른 배우처럼 +z를 바라보게 만든다. 공용 재질·형상·뼈대는 primitive-rigs.ts.
import * as THREE from 'three';
import { add, ball, box, cone, cyl, eyes, group, humanoid, newRig, shared, type Rig } from './primitive-rigs';

/** 중간보스: 키 약 5m, 구부정한 거한. 휜 뿔, 붉게 빛나는 눈, 엄니, 가시 어깨 갑옷, 가시 박힌 큰 몽둥이. */
function buildMiniboss(): Rig {
  const hide = 0x8a4a32;
  const iron = 0x34303c;
  const rig = humanoid({
    legLen: 1.5, legW: 0.62, torsoW: 2.1, torsoH: 1.8, torsoD: 1.25, armLen: 1.85, armW: 0.62, headR: 0.62,
    skin: hide, torso: 0x5a2a1e, legs: 0x3a2a24, arms: hide, boots: 0x1e1614, outline: 0.07, style: 'swing',
  });
  const head = rig.head!;
  head.position.z = 0.45;            // 머리를 앞으로 내밀어 구부정하게
  head.position.y -= 0.25;
  add(head, box(0.95, 0.42, 0.5), hide, { y: 0.32, z: 0.42 }, 0.05);                       // 주둥이
  add(head, box(0.42, 0.22, 0.12), 0x4a2018, { y: 0.4, z: 0.7 }, 0.03);                     // 콧구멍
  for (const s of [1, -1]) {
    add(head, cone(0.1, 0.55, 6), 0xf4ecd0, { x: s * 0.36, y: 0.6, z: 0.62, rz: s * 0.35 }, 0.03);   // 엄니
    const horn = group(head, s * 0.5, 1.05, -0.05);
    horn.rotation.set(-0.35, 0, s * -1.05);
    add(horn, cone(0.22, 0.9, 7), 0xe8dcc0, { y: 0.45 }, 0.04);
    add(horn, cone(0.13, 0.7, 7), 0x2a2024, { y: 1.05, x: s * 0.18, rz: s * 0.8 }, 0.03);
  }
  eyes(head, 0.62, 0xff3a1a, 0.82, 0.11, 0.26, 0.52);
  add(head, box(1.0, 0.12, 0.3), 0x1e1418, { y: 0.98, z: 0.38, rx: 0.3 }, 0.03);           // 찌푸린 이마
  // 갑옷: 가시 어깨, 가슴판, 해골 장식 허리띠
  for (const s of [1, -1]) {
    add(rig.hips, ball(0.72, 8), iron, { x: s * 1.25, y: 1.7, sy: 0.75 }, 0.06);
    for (let k = 0; k < 3; k++) add(rig.hips, cone(0.14, 0.75, 5), 0xd8d0c0, { x: s * (1.05 + k * 0.22), y: 2.25, z: -0.25 + k * 0.25, rz: s * -0.35 }, 0.03);
  }
  add(rig.hips, box(1.7, 1.0, 0.2), iron, { y: 1.1, z: 0.62 }, 0.05);
  add(rig.hips, box(2.2, 0.28, 1.35), 0x4a2a14, { y: 0.15 }, 0.05);
  add(rig.hips, ball(0.26, 8), 0xece4d0, { y: 0.18, z: 0.72 }, 0.03);                     // 해골
  add(rig.hips, box(0.45, 0.3, 0.12), 0xff4a1a, { y: 1.2, z: 0.74 }, 0, true);             // 가슴의 불빛
  for (let i = 0; i < 4; i++) add(rig.hips, cone(0.12, 0.6, 5), 0xd8d0c0, { x: -0.6 + i * 0.4, y: 2.0, z: -0.62, rx: -0.6 }, 0.03);   // 등 가시
  // 가시 박힌 큰 몽둥이(오른손)
  const club = group(rig.handR!, 0, 0, 0.1);
  club.rotation.x = Math.PI / 2 - 0.55;
  add(club, cyl(0.16, 0.34, 2.6, 7), 0x5a3418, { y: -1.1 }, 0.05);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    add(club, cone(0.09, 0.4, 4), 0xc8ccd8, { x: Math.cos(a) * 0.33, y: -1.9 - (i % 2) * 0.4, z: Math.sin(a) * 0.33, rz: -Math.cos(a) * 1.4, rx: Math.sin(a) * 1.4 }, 0.02);
  }
  rig.weapon = club;
  return rig;
}

/** 보물상자: 폭 2.4m 나무 상자, 금테와 자물쇠. 뚜껑이 살짝 들썩이며 안의 금빛이 새어 나온다. */
function buildChest(): Rig {
  const wood = 0x9a5a28;
  const gold = 0xf2c040;
  const rig = newRig('beast');
  rig.hipsY = 0;
  rig.height = 2.0;
  const body = rig.hips;
  add(body, box(2.4, 1.2, 1.6), wood, { y: 0.6 }, 0.05);
  for (const x of [-1.0, 0, 1.0]) add(body, box(0.14, 1.24, 1.64), 0x6a3a18, { x, y: 0.6 }, 0);        // 나무 띠
  for (const s of [1, -1]) add(body, box(0.18, 1.26, 1.66), gold, { x: s * 1.16, y: 0.6 }, 0.03);         // 금테 모서리
  add(body, box(2.46, 0.14, 1.66), gold, { y: 0.08 }, 0.03);
  add(body, box(2.2, 0.06, 1.4), 0xffe070, { y: 1.18 }, 0, true);                                           // 틈으로 새는 금빛
  for (let i = 0; i < 5; i++) add(body, cyl(0.16, 0.16, 0.05, 10), gold, { x: -0.7 + i * 0.35, y: 1.22, z: -0.2 + (i % 2) * 0.3 }, 0.015, true);   // 넘치는 금화
  // 뚜껑: 뒤쪽 경첩을 축으로 들린다. 반원통 덮개 + 금테 + 자물쇠
  const lid = group(body, 0, 1.2, -0.8);
  const arch = shared('chestLid', () => new THREE.CylinderGeometry(0.8, 0.8, 2.4, 12, 1, false, 0, Math.PI));
  add(lid, arch, wood, { y: 0, z: 0.8, rz: Math.PI / 2, ry: 0 , sx: 0.6 }, 0.05);
  for (const x of [-1.16, 1.16]) add(lid, shared('chestBand', () => new THREE.CylinderGeometry(0.83, 0.83, 0.18, 12, 1, false, 0, Math.PI)), gold, { x, z: 0.8, rz: Math.PI / 2, sx: 0.62 }, 0.03);
  add(lid, box(0.42, 0.5, 0.14), gold, { y: -0.05, z: 1.62 }, 0.03);                                        // 자물쇠판
  add(lid, ball(0.08, 6), 0x2a1a10, { y: -0.08, z: 1.7 }, 0);
  // 둘레에 흩어진 금화
  for (let i = 0; i < 7; i++) {
    const a = i * 2.1;
    add(rig.pose, cyl(0.15, 0.15, 0.05, 10), gold, { x: Math.cos(a) * (1.5 + (i % 3) * 0.25), y: 0.03, z: Math.sin(a) * 1.25, rx: (i % 2) * 0.3 }, 0.015);
  }
  rig.extra = (t) => { lid.rotation.x = -(0.08 + Math.max(0, Math.sin(t * 2.4)) * 0.22); };
  return rig;
}

// 보랏빛 균열. 충돌 반경 12m 안에 겹고리와 봉인석을 둔다.
function buildPortal(): Rig {
  const rig = newRig('beast');
  rig.height = 27;
  rig.hipsY = 0;
  const ring = group(rig.hips, 0, 12, 0);
  add(ring, cyl(10.5, 10.5, 1, 32), 0x211235, { rx: Math.PI / 2 }, .16);
  for (const [r, w, color] of [[10.7, 1.4, 0x382550], [9.4, .35, 0xc052ff], [7.9, .16, 0x8242fc]]) {
    add(ring, shared('rift-'+r, () => new THREE.TorusGeometry(r, w, 6, 32)), color, { z: 1 }, .09, w < 1);
  }
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6, mount = group(ring, 10.9 * Math.sin(a), 10.9 * Math.cos(a), 1.8);
    mount.rotation.z = -a;
    add(mount, box(4.8, 2.5, 2), 0x6b5086, {}, .15);
    add(mount, box(1.2, 1.2, .35), 0xf579ff, { z: 1.1, rz: Math.PI / 4 }, .08, true);
  }
  const crystal = shared('rift-core', () => new THREE.OctahedronGeometry(1));
  add(ring, crystal, 0x9e49ec, { z: 1, sx: 3.8, sy: 6.4, sz: 3 }, .14);
  add(ring, crystal, 0xffc2ff, { z: 3.4, sx: 1.8, sy: 4, sz: 1.8 }, 0, true);
  add(ring, crystal, 0xff83ee, { y: 12, z: 3, sx: 1.8, sy: 3, sz: 1.8 }, .12);
  return rig;
}

export const LANDMARK_BUILDERS: Record<string, () => Rig> = { portal: buildPortal, miniboss: buildMiniboss, chest: buildChest };
