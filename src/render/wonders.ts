import { DETAILED } from './art-direction';
// 세상의 큰 볼거리: 단풍숲의 세계수, 설산의 드워프 굴과 잠자는 용, 잿빛 땅의 거인의 뼈. 멀리 마당에서도 보이게 크다(m 단위).
// 모두 앞(+z)이 집을 보게 선다. 부서지지 않는다.
import * as THREE from 'three';
import { GAME_DATA } from '../sim/data';
import type { WonderId } from '../sim/types';
import { DragonView } from './dragon-view';
import { NEST_SIZE } from './hill';
import { DwarfCampView } from './dwarf-camp';
import { box, cone, cyl, glowing, limb, part } from './models';
import { simToWorld, type Stage } from './scene';
import { ball, body, Burst, fract, mountain, rnd, type Geo } from './wonder-parts';

export interface WonderSpot { id: WonderId; x: number; y: number; /** 둘레를 비우는 반지름 */ r: number; size: number; }
const LOOK: Record<WonderId, Pick<WonderSpot, 'r' | 'size'>> = {
  tree: { r: 290, size: 2.2 },
  dwarf: { r: 190, size: 1 },
  dragon: { r: 525, size: NEST_SIZE },
  bones: { r: 440, size: 1.8 },
};
export const WONDERS: readonly WonderSpot[] = GAME_DATA.wonders.map((w) => ({ id: w.id, x: w.x, y: w.y, ...LOOK[w.id] }));

/** 볼거리의 모습: idle 평소, hit 건드려 성났다, fallen 쓰러졌다(세계수는 벌이 모두 사라졌다). k 0..1 = 그 연출의 진행(1이면 끝난 모습). */
export type WonderState = 'idle' | 'hit' | 'fallen';
interface Piece { group: THREE.Group; pose: (state: WonderState, k: number) => void; }

const ease = (k: number): number => 1 - (1 - k) ** 3;

/** 환호하는 엘프들이 서는 자리: 집을 보는 데크와 양옆 전망대 */
const ELVES: readonly (readonly [number, number, number])[] = [
  [-128, 97, 62], [-108, 97, 66], [-90, 97, 58], [92, 131, 58], [112, 131, 66], [132, 131, 60],
  [-34, 21, 72], [-8, 23, 80], [20, 26, 77], [48, 29, 60], [-36, 108, 44], [-10, 112, 56], [18, 115, 54], [40, 119, 40],
];
/** 두 팔을 치켜든 엘프 한 명. 1km 밖에서도 보이게 사람보다 훨씬 크다. */
function elf(x: number, y: number, z: number, i: number): Geo[] {
  const skin = 0xffd9b0, coat = [0x3f8f5a, 0x2f7f86, 0xc9962f][i % 3], hair = [0xf4d25a, 0xd9693a, 0xf3ecd2][(i * 2 + 1) % 3];
  return [
    part(cone(6, 15, 8), coat, { x, y: y + 7, z }), part(ball(5.6, 1), skin, { x, y: y + 17, z }), part(ball(6, 1), hair, { x, y: y + 19, z: z - 1.6 }),
    ...[-1, 1].flatMap(s => [
      part(cone(1.7, 8, 5), skin, { x: x + s * 7.6, y: y + 18.5, z, rz: -s * 1.2 }),
      part(cyl(1.4, 1.4, 11, 6), coat, { x: x + s * 6, y: y + 17, z: z + 3, rz: -s * .45 }), part(ball(1.9, 1), skin, { x: x + s * 8.6, y: y + 22.5, z: z + 3 }),
    ]),
  ];
}

/** 세계수: 뒤틀린 굵은 줄기, 사방으로 뻗은 뿌리, 단풍 구름, 둥근 엘프 집들의 불빛. */
function worldTree(): Piece {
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
  g.add(body(wood, 1.6, 'wood'));
  const leaf = [0xe8862e, 0xf2a83a, 0xd9602c, 0xf6c452];
  const crown: Geo[] = [];
  const puff = (x: number, y: number, z: number, r: number, c: number): void => { crown.push(part(ball(r), c, { x, y, z, sy: 0.74 })); };
  tips.forEach(([x, y, z], i) => {
    // 층마다 아래는 적갈색, 볕을 받는 윗잎은 금빛.
    puff(x, y, z, 79, 0xbb4325);
    for (let j = 0; j < 7; j++) {
      const a = j * 0.9 + i, d = 52 + 23 * rnd(i, j);
      const px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d;
      const py = y + 6 + rnd(j, i) * 27;
      puff(px, py, pz, 41 + rnd(i, j) * 22, leaf[(j + i) % 3]);
      puff(px, py + 28, pz, 31, leaf[(j + i) % 2 ? 3 : 1]);
    }
  });
  for (let i = 0; i < 6; i++) { const a = i * 1.05 + 0.4; puff(Math.sin(a) * 72, 330, Math.cos(a) * 72, 74, leaf[(i + 1) % 4]); }
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6;
    puff(Math.sin(a) * 124, 316 + 18 * Math.sin(a * 3), Math.cos(a) * 124, 43, leaf[(i + 1) % 4]);
  }
  puff(0, 375, 0, 82, leaf[3]);
  puff(0, 270, 0, 100, leaf[2]);
  if (DETAILED) {
    for (let i = 0; i < 21; i++) {
      const [x,y,z] = tips[i%7], a = Math.atan2(x,z)+(i%3-1)*.26;
      const end = y-69-rnd(i,7)*49;
      const sx = x+Math.sin(a)*38, sz = z+Math.cos(a)*38;
      crown.push(limb([[sx,y,sz],[sx+4,y-52,sz+5],[sx,end,sz]],()=>1.63,barkDark,6,4),
        part(cyl(6,8,5,6),barkDark,{x:sx,y:end,z:sz}),
        part(new THREE.OctahedronGeometry(7),0xffdb76,{x:sx,y:end-7,z:sz,sy:1.45}));
    }
  }
  g.add(body(crown, 1.8, 'wood'));
  // 엘프 집과 불빛. 벌이 무서워 셋 중 하나만 불을 켜 두었다가, 벌이 사라지면 모두 켠다
  const huts: Geo[] = [], lamps: THREE.Object3D[] = [];
  for (let i = 0; i < 12; i++) {
    const a = i * 2.4, y = 24 + i * 13, d = 48 * (1 - y / 235) ** 1.6 + 29, x = Math.sin(a) * d, z = Math.cos(a) * d;
    huts.push(part(cyl(8, 6, 13, 10), 0xf3e3bd, { x, y, z }), part(cone(13, 13, 10), i % 2 ? 0x4f9a6a : 0xb8463a, { x, y: y + 13, z }));
    const lamp = glowing(ball(2.6, 1), 0xffe27a, { x: x * 1.22, y: y + 1, z: z * 1.22 });
    lamps.push(lamp);
    g.add(lamp);
  }
  // 줄기를 감아 오르는 데크, 양옆 전망대와 현수교.
  for (let i = 0; i < 52; i++) {
    const a = i * 0.22, y = 8 + i * 3.1, r = 79 - y * 0.22;
    const x = r * Math.sin(a), z = r * Math.cos(a);
    huts.push(part(box(20, 3, 18), i % 2 ? 0x925331 : 0xc18248, { x, y, z, ry: a }));
    if (i % 2 === 0) huts.push(part(cyl(1.5, 2, 12), 0x624131, { x: x * 1.1, y: y + 5, z: z * 1.1 }));
  }
  for (const s of [-1, 1]) {
    const x = 115 * s, y = 126 + s * 17;
    huts.push(limb([[0, 48, 0], [s * 80, 72, 15], [x, y - 26, 32]], t => 21 - 12 * t, barkDark, 12, 8),
      part(cyl(32, 18, 15, 10), bark, { x, y: y - 22, z: 32 }),
      part(cyl(18, 22, 36, 10), 0xffdfa2, { x, y, z: 32 }),
      part(cone(32, 47, 10), 0x237270, { x, y: y + 39, z: 32 }),
      part(cone(23, 37, 10), 0x419b73, { x, y: y + 51, z: 32 }),
      part(ball(5, 1), 0xffca42, { x, y: y + 71, z: 32 }));
    for (const dx of [-9, 9]) huts.push(part(box(7, 16, 5), 0x633529, { x: x + dx, y, z: 50 }));
    for (const dy of [-13, -2]) huts.push(limb([[s * 34, y + dy, 32], [s * 66, y + dy - 12, 42], [s * 98, y + dy, 32]], () => dy === -2 ? 1.2 : 3.3, barkDark, 12, 6));
  }
  g.add(body(huts, 0.6));
  for (let i = 0; i < 16; i++) { const [x, y, z] = tips[i % 7]; g.add(glowing(ball(3.4, 1), 0xfff0a0, { x: x * (0.7 + rnd(i, 4) * 0.5), y: y - 62 - rnd(i, 5) * 40, z: z * (0.7 + rnd(i, 6) * 0.5) })); }
  // 벌이 모두 사라지면 엘프들이 데크와 전망대로 몰려나와 뛰고, 금빛 잎이 쏟아진다
  const leaves = new Burst(g, 46, 0xffd23a, 8), cheer = [0, 1, 2].map(n => {
    const crowd: Geo[] = [];
    ELVES.forEach(([x, y, z], i) => { if (i % 3 === n) crowd.push(...elf(x, y, z, i)); });
    const m = body(crowd, .8);
    g.add(m);
    return m;
  });
  return {
    group: g,
    pose: (state, k) => {
      const free = state === 'fallen', show = free && k < 1;
      lamps.forEach((lamp, i) => { lamp.visible = free || i % 3 === 0; lamp.scale.setScalar(free ? 1.7 : 1); });
      cheer.forEach((m, i) => { m.visible = show; m.position.y = 11 * Math.abs(Math.sin(k * 15 + i * 1.05)); });
      leaves.show(show ? k : 1, 0, 270, 60, 150);
    },
  };
}

/** 용의 둥지: 잘린 봉우리 위의 보물 더미와 코 고는 'Z'. 용은 따로 그린다. */
function dragonNest(): Piece & { tick: (t: number) => void } {
  const g = new THREE.Group();
  // 봉우리가 잘려 평평한 산. 뒤 봉우리 둘은 넘어가는 공격이 지나갈 골짜기를 사이에 둔다
  g.add(body([
    part(cyl(255, 450, 150, 14), 0x8d93a6, { y: 75 }), part(cyl(260, 305, 44, 14), 0xf6faff, { y: 134 }),
    ...Array.from({ length: 14 }, (_, k) => part(cone(52, 40 + rnd(k, 8) * 50, 5), 0xf6faff, { x: Math.sin((k * Math.PI) / 7) * 298, y: 100, z: Math.cos((k * Math.PI) / 7) * 298, rx: Math.PI })),
    ...mountain([[-330, -160, 200, 330], [350, -170, 210, 300], [-225, -390, 205, 420], [245, -400, 210, 480], [-370, 120, 130, 150], [390, 130, 120, 130]], 0x8d93a6, 0x7a8094),
  ], 1.8));
  // 절벽의 얼음 기둥은 아래쪽으로 갈수록 커진다.
  const cliffs: Geo[] = [];
  for (let i = 0; i < 29; i++) {
    const a = i * 2.4, h = 35 + 82 * rnd(i, 20), r = 434 - h;
    const x = Math.sin(a) * r, z = Math.cos(a) * r;
    cliffs.push(part(cyl(29, 66, h, 6), i % 2 ? 0x677492 : 0x7685a4, { x, z, y: h / 2, ry: a }),
      part(cyl(27, 36, 13, 6), 0xdeedff, { x, z, y: h, ry: a }));
  }
  g.add(body(cliffs, 1.2));
  // 용은 보물 더미 위에 누워 잔다(dragon-view.ts가 그린다)
  const hoard = new THREE.Group();
  hoard.position.y = 156;
  g.add(hoard);
  const heap: Geo[] = [part(ball(1, 3), 0xf6a51c, { y: -6, sx: 214, sy: 30, sz: 190 }), part(ball(1, 3), 0xffbd27, { x: 30, y: -4, z: 40, sx: 128, sy: 44, sz: 100 })];
  for (let i = 0; i < 120; i++) {
    const a = i * 2.4, r = 60 + 170 * Math.sqrt(rnd(i, 90)), x = Math.sin(a) * r, z = Math.cos(a) * r * .9, up = Math.sqrt(Math.max(0, 1 - (r / 224) ** 2)) * 26;
    heap.push(part(cyl(11, 11, 4 + (i % 7 ? 0 : 22 * rnd(i, 22)), 9), i % 3 ? 0xffcf3f : 0xee8e18, { x, z, y: up + 1, rx: (rnd(i, 4) - .5) * .9, rz: (rnd(i, 5) - .5) * .9 }));
  }
  for (let i = 0; i < 16; i++) {
    const a = i * 2.1 + .4, r = 120 + 85 * rnd(i, 31);
    heap.push(part(new THREE.OctahedronGeometry(9 + 6 * rnd(i, 32)), [0x2cd5ce, 0xc94275, 0x7a5be0][i % 3], { x: Math.sin(a) * r, y: 22, z: Math.cos(a) * r * .9, sy: 1.34, rz: rnd(i, 33) }));
  }
  hoard.add(body(heap, 1.2));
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
  const tick = (t: number): void => zs.forEach((m, i) => {
    const u = fract(t * 0.16 + i / 3);
    m.position.set(-60 + u * 120 + Math.sin(u * 9) * 12, 345 + u * 190, 150);
    m.scale.setScalar(Math.max(0.01, (0.6 + u * 1.5) * Math.min(1, (1 - u) * 5)));
    m.rotation.z = Math.sin(u * 7 + i) * 0.25;
  });
  const pose = (state: WonderState, k: number): void => {
    zs.forEach((m) => { m.visible = state === 'idle'; });
    // 잡으면 보물도 챙겨 간다
    const taken = state === 'fallen' ? Math.min(1, k * 1.6) : 0;
    hoard.scale.setScalar(Math.max(.001, 1 - taken));
    hoard.visible = taken < 1;
  };
  tick(0);
  return { group: g, tick, pose };
}

/** 거인의 뼈: 누운 거인. 해골은 집 쪽을 보고, 갈비뼈가 아치로 늘어서고, 녹슨 큰 칼이 꽂혀 있다. */
function giantBones(): Piece {
  const g = new THREE.Group();
  const bone = 0xf0e6cc, old = 0xd9cba8, dark = 0x2a2226;
  const out: Geo[] = [];
  // 해골(땅에 반쯤 기대 있다)
  const skull: Geo[] = [];
  skull.push(
    part(ball(62, 2), bone, { x: -120, y: 66, z: 70, sx: 1, sy: 1.02, sz: 1.05 }),
    part(box(70, 34, 40), bone, { x: -120, y: 24, z: 108 }), part(box(58, 14, 44), old, { x: -120, y: 6, z: 112 }),
    ...[-1, 1].map((s) => part(ball(15, 1), old, { x: -120 + s * 42, y: 36, z: 104 })),
  );
  for (let i = -3; i <= 3; i++) skull.push(part(box(8, 13, 6), 0xfffaea, { x: -120 + i * 9.4, y: 14, z: 130 }));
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

    out.push(part(ball(6.6, 1), old, { x: x + lean, y: 142 + H * 0.55, z: 163 }),
      part(ball(5.1, 1), bone, { x: x + 1.5 * lean, y: 142 + H, z: 176 }));
  }
  // 반쯤 파묻힌 녹슨 투구와 부러진 한쪽 뿔, 남은 손목의 금속 장식.
  const bronze = 0x9a5435, verdigris = 0x397a74;
  skull.push(part(new THREE.SphereGeometry(68, 18, 8, 0, Math.PI * 2, 0, 1.35), verdigris, { x: -120, y: 74, z: 70, rz: 0.16 }),
    part(cyl(69, 71, 13, 18), bronze, { x: -122, y: 91, z: 70, rz: 0.16 }),
    part(new THREE.OctahedronGeometry(15), 0xffc654, { x: -121, y: 93, z: 142, sy: 1.4, sz: 0.44 }),
    limb([[-178, 104, 70], [-201, 114, 65], [-212, 144, 62], [-210, 164, 60]], t => 19 * (1 - t) + 1, old, 16, 8),
    part(cyl(10, 16, 36, 7), old, { x: -56, y: 120, z: 68, rz: -0.78 }));
  for (let i = -3; i <= 3; i++) if (i) skull.push(part(ball(4, 1), 0xffc654, { x: -122 + 70 * Math.sin(i * 0.35), y: 91 + 11 * Math.sin(i * 0.35), z: 70 + 69 * Math.cos(i * 0.35) }));
  skull.push(limb([[-151, 86, 126], [-156, 77, 122], [-150, 72, 126], [-155, 61, 124]], t => 2.1 - t, dark, 9, 5));
  for (const h of [94, 107]) out.push(part(cyl(18, 18, 9, 10), bronze, { x: -7 + (100 - h) * 0.3, y: h, z: 155, rz: 0.3 }));
  for (let i = 0; i < 26; i++) out.push(part(new THREE.DodecahedronGeometry(7 + 12 * rnd(i, 25)), i % 3 ? 0x755457 : verdigris,
    { x: 480 * rnd(i, 24) - 212, y: 2, z: 90 + rnd(i, 27) * 118, sy: 0.7, ry: i }));
  const bones = body(out, 1.3, 'bone'), face = new THREE.Group();
  face.add(body(skull, 1.3));
  g.add(bones, face);
  // 눈구멍과 코, 이마의 금
  face.add(body([
    ...[-1, 1].map((s) => part(ball(17, 2), dark, { x: -120 + s * 25, y: 70, z: 121, sz: 0.55, sy: 1.1 })),
    part(cone(9, 18, 3), dark, { x: -120, y: 47, z: 127 }),
  ], 0.8));
  const lights = [-1, 1].map((s) => glowing(ball(3.6, 1), 0x8affd0, { x: -120 + s * 25, y: 70, z: 131 }));
  face.add(...lights);
  // 꽂힌 큰 칼
  const sword = body([
    part(box(26, 190, 7), 0x9a8f86, { x: 150, y: 95, z: 132, rz: 0.16 }), part(box(5, 180, 9), 0xb9aea2, { x: 150, y: 98, z: 132, rz: 0.16 }),
    part(box(96, 13, 15), 0x8a5a36, { x: 134, y: 194, z: 132, rz: 0.16 }), part(cyl(7, 7, 52, 8), 0x5e3c28, { x: 128.5, y: 226, z: 132, rz: 0.16 }),
    ...Array.from({ length: 5 }, (_, i) => part(cyl(8, 8, 4, 8), bronze, { x: 132 - i * 1.5, y: 207 + i * 9, z: 132, rz: 0.16 })),
    part(new THREE.OctahedronGeometry(16), verdigris, { x: 134, y: 194, z: 144, sy: 1.4 }),
    part(ball(12, 1), 0xc89a3a, { x: 123.5, y: 256, z: 132 }),
  ], 1);
  g.add(sword);
  const burst = new Burst(g, 40, 0x8affd0, 5);
  return {
    group: g,
    pose: (state, k) => {
      const wake = state === 'hit' ? Math.sin(Math.min(1, k * 1.2) * Math.PI) : 0;
      face.position.set(0, wake * 60, wake * 30);
      face.rotation.z = wake * Math.sin(k * 50) * 0.03;
      lights.forEach((o) => { o.scale.setScalar(1 + wake * 2.6); o.visible = state !== 'fallen'; });
      const fall = state === 'fallen' ? k : 0;
      bones.position.y = -fall * fall * 110;
      face.position.y -= fall * fall * 70;
      // 큰 칼이 뽑혀 빙글 돌며 하늘로 솟는다
      sword.position.set(0, fall * fall * 900, 0);
      sword.visible = state !== 'fallen' || k < 1;
      burst.show(state === 'idle' ? 1 : k, 60, 30, 120);
    },
  };
}

export class Wonders {
  private readonly pieces: Record<WonderId, Piece>;
  /** 자든 날든 용은 하나뿐이다 */
  readonly dragon: DragonView;
  /** 드워프 야영지 */
  readonly camp = new DwarfCampView();
  private readonly tickNest: (t: number) => void;
  private readonly v = new THREE.Vector3();

  constructor(stage: Stage) {
    const nest = dragonNest();
    this.tickNest = nest.tick;
    this.dragon = new DragonView(stage);
    this.pieces = { tree: worldTree(), dwarf: { group: this.camp.group, pose: () => undefined }, dragon: nest, bones: giantBones() };
    for (const w of WONDERS) {
      const g = this.pieces[w.id].group;
      simToWorld(w.x, w.y, g.position, 0);
      g.rotation.y = Math.atan2(-w.x, w.y);       // 집을 본다
      g.scale.setScalar(w.size);
      stage.origin.add(g);
    }
    this.rest([]);
  }

  /** 평소 모습으로. done: 이미 끝난 것은 쓰러진 채로. aloft: 용이 깨어 날아오는 중이라 둥지가 비었다. */
  rest(done: readonly WonderId[], aloft = false): void {
    this.camp.rest(done.includes('dwarf'));
    for (const w of WONDERS) {
      const over = done.includes(w.id);
      this.pieces[w.id].pose(over ? 'fallen' : w.id === 'dragon' && aloft ? 'hit' : 'idle', over ? 1 : 0);
    }
    // 떨어지는 중이면 마저 떨어진다
    if (done.includes('dragon')) { if (this.dragon.mode !== 'falling') this.dragon.vanish(); }
    else if (!aloft && this.dragon.mode !== 'asleep') this.dragon.sleep();
  }

  /** 이벤트 연출의 한 장면(k 0..1). */
  play(id: WonderId, state: WonderState, k: number): void {
    this.pieces[id].pose(state, Math.min(1, k));
    if (id === 'dragon' && state === 'hit') this.dragon.wake();
    if (id === 'dragon' && state === 'fallen') this.dragon.fall();
  }

  update(t: number, camera: THREE.Camera): void {
    // 땅으로 쏜 공격을 따라 줄기를 지나는 동안은 세계수를 그리지 않는다
    const { group } = this.pieces.tree, at = group.getWorldPosition(this.v), eye = camera.position;
    group.visible = eye.y - at.y > 420 || Math.hypot(eye.x - at.x, eye.z - at.z) > 330;
    this.tickNest(t); this.dragon.update(t); this.camp.update(t, camera);
  }
}
