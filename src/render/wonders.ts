import { DETAILED } from './art-direction';
// 세상의 큰 볼거리: 단풍숲의 세계수, 설산의 드워프 굴과 잠자는 용, 잿빛 땅의 거인의 뼈. 멀리 마당에서도 보이게 크다(m 단위).
// 모두 앞(+z)이 집을 보게 선다. 부서지지 않는다.
import * as THREE from 'three';
import { GAME_DATA } from '../sim/data';
import type { WonderId } from '../sim/types';
import { box, cone, cyl, glowing, limb, merge, part, type Place } from './models';
import { simToWorld, type Stage } from './scene';
import { addOutline, toonMaterial } from './toon';

type Geo = THREE.BufferGeometry;
export interface WonderSpot { id: WonderId; x: number; y: number; /** 둘레를 비우는 반지름 */ r: number; size: number; }
/** 크기 배율, 둘레를 비우는 반지름, 이벤트 때 집 쪽 view[0]m 앞·높이 view[1]m에서 높이 view[2]m를 본다 */
const LOOK: Record<WonderId, { r: number; size: number; view: readonly [number, number, number] }> = {
  tree: { r: 290, size: 2.2, view: [1500, 45, 270] },
  dwarf: { r: 340, size: 1.5, view: [520, 60, 120] },
  dragon: { r: 860, size: 1.8, view: [1300, 320, 340] },
  bones: { r: 440, size: 1.8, view: [900, 45, 160] },
};
export const WONDERS: readonly (WonderSpot & { view: readonly [number, number, number] })[] = GAME_DATA.wonders.map((w) => ({ id: w.id, x: w.x, y: w.y, ...LOOK[w.id] }));

const ball = (r: number, d = 2): Geo => new THREE.IcosahedronGeometry(r, d);
const fract = (v: number): number => v - Math.floor(v);
const rnd = (i: number, k: number): number => fract(Math.sin(i * 127.1 + k * 311.7) * 43758.5453);

/** 볼거리의 모습: idle 평소, hit 건드려 성났다, fallen 쓰러졌다(세계수는 흔들렸다). k 0..1 = 그 연출의 진행(1이면 끝난 모습). */
export type WonderState = 'idle' | 'hit' | 'fallen';
interface Piece { group: THREE.Group; pose: (state: WonderState, k: number) => void; }

const ease = (k: number): number => 1 - (1 - k) ** 3;

/** 튀어 오르거나 쏟아지는 알갱이들(부모 좌표). */
class Burst {
  private readonly mesh: THREE.InstancedMesh;
  private readonly m4 = new THREE.Matrix4();

  constructor(parent: THREE.Object3D, private readonly count: number, private readonly seed: number, size: number) {
    this.mesh = new THREE.InstancedMesh(new THREE.OctahedronGeometry(size, 0), toonMaterial(seed), count);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    addOutline(this.mesh, 0.8);
    this.mesh.castShadow = false;
    parent.add(this.mesh);
  }

  /** k 0..1 동안 (x, y, z)에서 튄다. spread를 주면 그 반지름에 흩어져 그냥 떨어진다. */
  show(k: number, x: number, y: number, z: number, spread = 0): void {
    this.mesh.visible = k < 1;
    if (k >= 1) return;
    const t = k * 2.6;
    for (let i = 0; i < this.count; i++) {
      const a = rnd(i, this.seed % 97) * Math.PI * 2, u = rnd(i, this.seed % 89 + 1), v = rnd(i, this.seed % 83 + 2);
      const out = spread > 0 ? spread * Math.sqrt(u) : t * (25 + u * 70);
      const wait = spread > 0 ? Math.max(0, t - v * 0.9) : t;
      const h = Math.max(4, spread > 0 ? y - 110 * wait * wait : y + (90 + v * 110) * t - 95 * t * t);
      const s = 0.7 + v * 0.9;
      this.m4.makeRotationY(t * 5 + i).scale(new THREE.Vector3(s, s, s)).setPosition(x + Math.sin(a) * out, h, z + Math.cos(a) * out);
      this.mesh.setMatrixAt(i, this.m4);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

function body(parts: Geo[], outline = 1.2, finish?: 'wood' | 'stone' | 'bone' | 'scale'): THREE.Mesh {
  const m = new THREE.Mesh(merge(parts.map((p) => (p.index ? p.toNonIndexed() : p))), toonMaterial(0xffffff, { vertexColors: true }));
  if (DETAILED && finish) {
    const defs = m.material.defines!;
    if (finish === 'wood') defs.INK_GREAT_TREE = 1;
    if (finish === 'stone') Object.assign(defs,{ INK_KEEP: 1, INK_WONDER: 1 });
    if (finish === 'bone') defs.INK_FOSSIL = 1;
    if (finish === 'scale') defs.INK_DRAGON = 1;
  }
  // 수백 미터 크기의 조형물은 일반 나무보다 멀리서 보인다. 원경에선 다시 지평선과 섞는다.
  m.material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <fog_vertex>', `#include <fog_vertex>
      #ifdef USE_FOG
        vFogDepth *= mix(0.28, 1.0, smoothstep(1300.0, 4200.0, vFogDepth));
      #endif`);
  };
  addOutline(m, outline);
  m.castShadow = false;           // 그림자 지도보다 훨씬 크다
  return m;
}

/** 눈 덮인 바위산: 여러 봉우리. [x, z, 반지름, 높이] */
function mountain(peaks: readonly (readonly [number, number, number, number])[], rock: number, dark: number): Geo[] {
  return peaks.flatMap(([x, z, r, h], i) => {
    const ry = i * 1.3;
    const snow = (f: number): Place => ({ x, y: h - (h * f) / 2 + h * 0.012, z, ry });
    return [
      ...(DETAILED ? Array.from({length:6},(_,k)=>{
        const a = k*1.047+i, height = h*(.32+.4*rnd(k,i));
        return part(cone(r*.39,height,5),k%2 ? dark : rock,
          {x:x+Math.sin(a)*r*.61,y:height*.5,z:z+Math.cos(a)*r*.61,ry:a,rz:.22*Math.sin(a)});
      }) : []),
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
  // 엘프 집과 불빛
  const huts: Geo[] = [];
  for (let i = 0; i < 12; i++) {
    const a = i * 2.4, y = 24 + i * 13, d = 48 * (1 - y / 235) ** 1.6 + 29, x = Math.sin(a) * d, z = Math.cos(a) * d;
    huts.push(part(cyl(8, 6, 13, 10), 0xf3e3bd, { x, y, z }), part(cone(13, 13, 10), i % 2 ? 0x4f9a6a : 0xb8463a, { x, y: y + 13, z }));
    g.add(glowing(ball(2.6, 1), 0xffe27a, { x: x * 1.22, y: y + 1, z: z * 1.22 }));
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
  // 흔들면 금빛 열매가 쏟아진다
  const fruit = new Burst(g, 46, 0xffd23a, 8);
  return {
    group: g,
    pose: (state, k) => {
      const shake = state === 'idle' ? 0 : (1 - k) ** 2 * 0.03;
      g.rotation.z = Math.sin(k * 60) * shake;
      fruit.show(state === 'fallen' ? k : 1, 0, 270, 60, 150);
    },
  };
}

/** 드워프 굴: 바위산에 뚫은 거대한 돌문, 불빛, 문지기 석상, 굴뚝, 광차. */
function dwarfHall(): Piece {
  const g = new THREE.Group();
  g.add(body(mountain([[0, -120, 190, 300], [-150, -150, 130, 200], [140, -140, 150, 235], [-70, -40, 90, 120], [85, -35, 85, 105], [0, -250, 200, 260]], 0x8f8c98, 0x767482), 1.4));
  const stone = 0x536781, dark = 0x29253d, gold = 0xffa725;
  const hall = new THREE.Group();
  g.add(hall);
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
  // 거대한 대장간. 꺼진 석탄색 돌 틈의 금장과 두 수문장의 밝은 눈.
  for (const s of [-1, 1]) {
    const x = s * 108;
    gate.push(part(box(8, 92, 11), dark, { x: s * 52, y: 61, z: 42 }),
      part(cyl(23, 17, 11, 8), gold, { x, y: 87, z: 49 }),
      part(box(38, 10, 11), dark, { x, y: 79, z: 64 }),
      part(new THREE.OctahedronGeometry(8), gold, { x, y: 76, z: 73, sy: 1.5 }),
      part(box(22, 6, 18), gold, { x: x - s * 25, y: 86, z: 62 }));
    for (let j = -1; j <= 1; j++) gate.push(part(cone(6, 40 - Math.abs(j) * 10, 6), 0x8298ae, { x: x + j * 9, y: 55, z: 72, rx: Math.PI }));
    for (let j = 0; j < 3; j++) gate.push(part(new THREE.OctahedronGeometry(7), gold, { x: s * 52, y: 36 + j * 24, z: 48, sy: 1.4 }));
    for (const k of [-1, 1]) hall.add(glowing(box(8, 3.5, 4), 0xffb132, { x: x + k * 10, y: 79, z: 71 }));
    gate.push(part(cyl(14, 18, 110, 8), dark, { x: s * 147, y: 55, z: 25 }));
    for (const h of [40, 78, 111]) gate.push(part(cyl(18, 19, 6, 8), gold, { x: s * 147, y: h, z: 25 }));
    hall.add(glowing(cone(13, 32, 7), 0xff771a, { x: 147 * s, y: 129, z: 25 }));
  }
  gate.push(part(new THREE.TorusGeometry(31, 5, 5, 18, Math.PI), gold, { y: 65, z: 52 }),
    part(box(143, 4, 6), gold, { y: 114, z: 45 }));
  for (const s of [-1, 1]) {
    const x = s * 108;
    gate.push(part(box(36, 9, 8), gold, { x, y: 90, z: 68 }),
      part(new THREE.OctahedronGeometry(10), gold, { x, y: 60, z: 82, sy: 1.4, sz: 0.55 }));
    for (const k of [-1, 1]) {
      gate.push(part(box(14, 5, 8), dark, { x: x + 10 * k, y: 84, z: 71, rz: k * 0.23 }),
        part(new THREE.DodecahedronGeometry(13, 0), stone, { x: x + 20 * k, y: 57, z: 53 }));
    }
  }
  hall.add(body(gate, 0.8, 'stone'));
  // 굴 안의 불빛: 아치 문
  const arch = new THREE.Shape();
  arch.moveTo(-28, 0); arch.lineTo(-28, 52); arch.absarc(0, 52, 28, Math.PI, 0, true); arch.lineTo(28, 0); arch.closePath();
  hall.add(glowing(new THREE.ShapeGeometry(arch, 12), 0xff541b, { y: 14, z: 55 }));
  const inner = new THREE.Shape();
  inner.moveTo(-15, 0); inner.lineTo(-15, 42); inner.absarc(0, 42, 15, Math.PI, 0, true); inner.lineTo(15, 0); inner.closePath();
  hall.add(glowing(new THREE.ShapeGeometry(inner, 12), 0xffdc7a, { y: 14, z: 56 }));
  for (const s of [-1, 1]) for (const x of [52, 84]) hall.add(glowing(cone(5, 15, 6), 0xffb040, { x: s * x, y: 30, z: 58 }));
  for (const [x, y, z] of [[-70, 92, -2], [76, 88, 2], [-30, 190, -38], [34, 182, -36], [-110, 70, 0]] as const) hall.add(glowing(box(8, 11, 4), 0xffc860, { x, y, z: z + 30 }));
  const gems = [0xffd23a, 0x56e0ff, 0xff5a8a, 0x8aff7a].map((c) => new Burst(g, 16, c, 6));
  const lamps = hall.children.filter((o) => (o as THREE.Mesh).material instanceof THREE.MeshBasicMaterial);
  for (const lamp of lamps) (lamp as THREE.Mesh<Geo, THREE.MeshBasicMaterial>).material.fog = false;
  return {
    group: g,
    pose: (state, k) => {
      // 부서지면 돌문이 기울며 꺼지고 불이 나간다
      const fall = state === 'fallen' ? Math.min(1, k * 1.3) ** 2 : 0;
      hall.position.y = -fall * 70;
      hall.rotation.set(-fall * 0.12, 0, fall * 0.1);
      lamps.forEach((o) => { o.visible = fall < 0.5; });
      gems.forEach((b, i) => b.show(state === 'fallen' ? k : 1, (i - 1.5) * 20, 60, 60));
    },
  };
}

/** 잠자는 용: 설산 꼭대기를 감고 엎드려 코를 곤다. tick: 숨쉬기와 'Z'. */
function sleepingDragon(): Piece & { tick: (t: number) => void } {
  const g = new THREE.Group();
  // 봉우리가 잘려 평평한 산
  g.add(body([
    part(cyl(255, 450, 150, 14), 0x8d93a6, { y: 75 }), part(cyl(260, 305, 44, 14), 0xf6faff, { y: 134 }),
    ...Array.from({ length: 14 }, (_, k) => part(cone(52, 40 + rnd(k, 8) * 50, 5), 0xf6faff, { x: Math.sin((k * Math.PI) / 7) * 298, y: 100, z: Math.cos((k * Math.PI) / 7) * 298, rx: Math.PI })),
    ...mountain([[-330, -160, 200, 330], [350, -170, 210, 300], [20, -380, 270, 470], [-370, 120, 130, 150], [390, 130, 120, 130]], 0x8d93a6, 0x7a8094),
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
  ], 1.6, 'scale'));
  // 등판을 덮는 마름모 비늘과 햇볕에 달아오른 작은 가시.
  const scales: Geo[] = [];
  for (let i = 0; i < 11; i++) {
    const a = -0.8 + 0.21 * i, x = 17 + 119 * Math.sin(a), y = 47 + 77 * Math.cos(a);
    scales.push(part(new THREE.OctahedronGeometry(16), i % 2 ? 0xe65328 : 0xef772e, { x, y, z: 12, sy: 1.34, rz: -a }));
  }
  trunk.add(body(scales, 0.8));
  // 접은 날개
  for (const s of [1, -1]) {
    const w = new THREE.Shape();
    w.moveTo(0, 0); w.lineTo(-20, 92); w.lineTo(78, 134); w.lineTo(205, 62);
    w.quadraticCurveTo(160, 52, 148, 14); w.quadraticCurveTo(112, 34, 88, -8); w.quadraticCurveTo(55, 20, 0, 0);
    const wing = new THREE.ExtrudeGeometry(w, { depth: 5, bevelEnabled: false });
    const at: Place = { x: -30, y: 62, z: s > 0 ? 46 : -92, ry: s * -0.12, rx: s * -0.34, sx: 0.95, sy: 0.95 };
    const ribs = [part(wing, s > 0 ? 0xf48043 : deep, at)];
    const matrix = new THREE.Matrix4().compose(new THREE.Vector3(at.x, at.y, at.z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(at.rx, at.ry, 0)), new THREE.Vector3(0.95, 0.95, 1));
    for (const [x, y] of [[0, 0], [88, -8], [148, 14], [205, 62]]) {
      ribs.push(limb([[78, 134, 5], [0.45 * x + 44, 71 + y * 0.55, 5], [x, y, 5]], t => 6 - t * 3.8, deep, 12, 7).applyMatrix4(matrix));
    }
    ribs.push(limb([[-1, 0, 4], [-20, 92, 4], [78, 134, 4], [205, 62, 4]], t => 7 - 4 * t, 0x9a2732, 22, 8).applyMatrix4(matrix));
    trunk.add(body(ribs, 1.4));
    trunk.add(body([limb([[-30, 62, s > 0 ? 46 : -92], [-49, 145, s > 0 ? 20 : -64], [44, 182, s > 0 ? -2 : -46]], (t) => 9 - 5 * t, deep, 12, 7)], 1));
  }
  const rest: Geo[] = [
    limb([[-70, 46, 20], [-125, 62, 62], [-118, 48, 128], [-70, 24, 160]], (t) => 42 - 12 * t, red, 18, 12),            // 목
    limb([[118, 32, -10], [180, 24, 40], [165, 18, 130], [75, 15, 176], [-5, 12, 186]], (t) => 40 * (1 - t) ** 0.9 + 4, red, 26, 10),   // 꼬리
    part(ball(31, 1), red, { x: -68, y: 28, z: 162 }),
    part(cone(20, 44, 4), deep, { x: -22, y: 12, z: 187, rz: Math.PI / 2 }),
  ];
  for (const [x, z] of [[64, 78], [-20, 84]] as const) {                                                                    // 앞발
    rest.push(part(ball(28, 1), red, { x, y: 16, z, sz: 1.5, sy: 0.75 }), ...[-12, 0, 12].map((k) => part(cone(6, 22, 5), horn, { x: x + k, y: 5, z: z + 44, rx: Math.PI / 2 })));
  }
  for (let i = 0; i < 7; i++) { const t = i / 6, a = 1.2 + t * 2.0; rest.push(part(cone(9 - i, 22, 4), horn, { x: 95 + Math.sin(a) * 95 - t * 60, y: 42 - i * 3, z: 70 - Math.cos(a) * 95 })); }
  // 꼬리에 둘러싼 보물 무더기. 가까운 앞발이 동전을 껴안고 있다.
  for (let i = 0; i < 39; i++) {
    const x = 43 + 96 * (rnd(i, 90) - 0.5), z = 144 + rnd(i, 21) * 37;
    rest.push(part(cyl(9, 9, 4 + rnd(i, 22) * 23, 9), i % 2 ? 0xffbd27 : 0xee8e18, { x, z, y: 17 + 14 * rnd(i, 23) }));
  }
  for (let i = 0; i < 5; i++) rest.push(part(new THREE.OctahedronGeometry(9), i % 2 ? 0x2cd5ce : 0xc94275, { x: i * 17, y: 39, z: 165, sy: 1.34 }));
  for (let i = 0; i < 6; i++) rest.push(part(new THREE.OctahedronGeometry(15), i % 2 ? 0xf26332 : 0xff9238, { x: 104 + 12 * i, y: 36, z: 169 - i * 12, sy: 0.82 }));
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

      part(cone(15, 40, 4), deep, { x: s * 46, y: 42, z: -14, rz: s * -1.2 }),
      part(cone(4.5, 13, 5), 0xffffff, { x: s * 22, y: 8, z: 72, rx: Math.PI }),
    ]),
  ];
  for (const s of [-1, 1]) {
    hp.push(limb([[s * 23, 56, -12], [s * 34, 83, -27], [s * 36, 96, -46], [s * 32, 108, -57]], t => 12 * (1 - t) + 0.5, horn, 14, 8),
      part(ball(8, 1), 0xf48368, { x: s * 32, y: 32, z: 30, sy: 0.46, sz: 0.52 }));
    for (let j = 0; j < 3; j++) hp.push(part(ball(2, 0), deep, { x: s * (11 + 3.4 * j), y: 33, z: 75 - j * 2 }));
  }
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
  let asleep = true;
  const tick = (t: number): void => {
    const breath = Math.sin(t * 1.3);
    if (!asleep) return;
    trunk.scale.set(1, 1 + breath * 0.035, 1 + breath * 0.02);
    head.position.y = 8 + Math.max(0, breath) * 2;
    zs.forEach((m, i) => {
      const u = fract(t * 0.16 + i / 3);
      m.position.set(-70 + u * 120 + Math.sin(u * 9) * 12, 300 + u * 190, 250);
      m.scale.setScalar(Math.max(0.01, (0.5 + u * 1.3) * Math.min(1, (1 - u) * 5)));
      m.rotation.z = Math.sin(u * 7 + i) * 0.25;
    });
  };
  // 뜬 눈과 벌린 입의 불: 깨면 보인다
  const lids = head.children.slice(1);
  const eyes: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    eyes.push(glowing(ball(13, 1), 0xffe23a, { x: s * 24, y: 56, z: 28 }), glowing(box(4, 18, 4), 0x1d1420, { x: s * 25, y: 56, z: 41 }));
  }
  // 숨결은 입에서 좁게 시작해서 세 갈래로 갈라진다.
  const fire = new THREE.Group();
  fire.position.set(0, 12, 77);
  for (const j of [-1, 0, 1]) {
    const path: [number, number, number][] = [[0, 0, 0], [j * 7, -2, 38], [j * 22, 5, 72], [j * 36, 14 + j * 9, j ? 105 : 133]];
    const jet = limb(path, t => 2 + Math.sin(Math.PI * t) * (j ? 9 : 16), j ? 0xff721d : 0xffdf68, 16, 8);
    fire.add(new THREE.Mesh(jet, new THREE.MeshBasicMaterial({ vertexColors: true })));
  }
  head.add(...eyes, fire);
  const pose = (state: WonderState, k: number): void => {
    const awake = state === 'hit';
    asleep = state === 'idle';
    const up = awake ? ease(Math.min(1, k * 2.5)) : 0;
    lids.forEach((o) => { o.visible = !awake; });
    eyes.forEach((o) => { o.visible = awake; });
    fire.visible = awake && k > 0.4 && k < 0.95;
    const f = 0.8 + Math.sin(k * 90) * 0.2;
    fire.scale.set(f, f, 0.8 + 0.2 * f);
    zs.forEach((m) => { m.visible = asleep; });
    head.position.set(-52, 8 + up * 34, 178 + up * 14);
    head.rotation.set(awake ? 0.08 * up + Math.sin(k * 60) * 0.03 : 0, 0.25, 0);
    trunk.scale.set(1, 1 + up * 0.25 * Math.abs(Math.sin(k * 16)), 1 + up * 0.2 * Math.abs(Math.sin(k * 16)));
    // 잡히면 뒤집혀 산 너머로 굴러떨어진다
    const fall = state === 'fallen' ? k * k : 0;
    dragon.rotation.set(0, -0.25, -fall * 2.6);
    dragon.position.set(fall * 420, 156 + Math.sin(Math.min(1, k * 1.4) * Math.PI) * 60 * (fall > 0 ? 1 : 0) - fall * 260, 0);
    // 깨어 날아간 뒤(k 1)와 잡힌 뒤에는 산에 없다
    dragon.visible = state === 'idle' || k < 1;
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
  private readonly tickDragon: (t: number) => void;

  constructor(stage: Stage) {
    const dragon = sleepingDragon();
    this.tickDragon = dragon.tick;
    this.pieces = { tree: worldTree(), dwarf: dwarfHall(), dragon, bones: giantBones() };
    for (const w of WONDERS) {
      const g = this.pieces[w.id].group;
      simToWorld(w.x, w.y, g.position, 0);
      g.rotation.y = Math.atan2(-w.x, w.y);       // 집을 본다
      g.scale.setScalar(w.size);
      stage.origin.add(g);
    }
    this.rest([]);
  }

  /** 평소 모습으로. done: 이미 끝난 것은 쓰러진 채로. */
  rest(done: readonly WonderId[]): void {
    for (const w of WONDERS) {
      const over = done.includes(w.id);
      this.pieces[w.id].pose(over ? 'fallen' : 'idle', over ? 1 : 0);
    }
  }

  /** 이벤트 연출의 한 장면(k 0..1). */
  play(id: WonderId, state: WonderState, k: number): void { this.pieces[id].pose(state, Math.min(1, k)); }

  update(t: number): void { this.tickDragon(t); }
}
