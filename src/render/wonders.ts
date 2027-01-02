// 세상의 큰 볼거리: 단풍숲의 세계수, 설산의 드워프 굴과 잠자는 용, 잿빛 땅의 거인의 뼈. 멀리 마당에서도 보이게 크다(m 단위).
// 모두 앞(+z)이 집을 보게 선다. 부서지지 않는다.
import * as THREE from 'three';
import { GAME_DATA } from '../sim/data';
import type { WonderId } from '../sim/types';
import { DragonView } from './dragon-view';
import { NEST_SIZE } from './hill';
import { Hoard, pile } from './hoard';
import { DwarfCampView } from './dwarf-camp';
import { groveHeight } from './tree-grove';
import { TREE_SIZE, worldTree } from './world-tree';
import { box, cone, cyl, glowing, limb, part } from './models';
import { simToWorld, type Stage } from './scene';
import { ball, body, Burst, fract, mountain, rnd, type Geo } from './wonder-parts';

export interface WonderSpot { id: WonderId; x: number; y: number; /** 둘레를 비우는 반지름 */ r: number; size: number; }
const LOOK: Record<WonderId, Pick<WonderSpot, 'r' | 'size'>> = {
  tree: { r: 290, size: TREE_SIZE },
  dwarf: { r: 190, size: 1 },
  dragon: { r: 525, size: NEST_SIZE },
  bones: { r: 440, size: 1.8 },
};
export const WONDERS: readonly WonderSpot[] = GAME_DATA.wonders.map((w) => ({ id: w.id, x: w.x, y: w.y, ...LOOK[w.id] }));

/** 볼거리의 모습: idle 평소, hit 건드려 성났다, fallen 쓰러졌다(세계수는 벌이 모두 사라졌다). k 0..1 = 그 연출의 진행(1이면 끝난 모습). */
export type WonderState = 'idle' | 'hit' | 'fallen';
interface Piece { group: THREE.Group; prepare?: () => void; pose: (state: WonderState, k: number) => void; }

const ease = (k: number): number => 1 - (1 - k) ** 3;

/** 용의 둥지: 땅에 깔린 보물 더미와 코 고는 'Z'. 용은 따로 그린다. */
function dragonNest(): Piece & { tick: (t: number, camera?: THREE.Camera) => void; ground: (wx: number, wy: number) => number } {
  const g = new THREE.Group();
  // 용은 평평한 땅의 보물 더미 위에 누워 잔다(dragon-view.ts가 그린다)
  const hoard = new THREE.Group();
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
  // 둥근 더미는 밟는 높이를 재는 데에만 쓰고, 그리는 것은 자세히 새긴 보물이다
  const faces = heap.flatMap(o => { const p = (o.index ? o.toNonIndexed() : o).getAttribute('position'); return Array.from({ length: p.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(p, i)); });
  const spot = WONDERS.find(w => w.id === 'dragon')!, high = pile(faces, spot);
  // 고양이가 올라와 자기 좋은 큰 금화
  const bed = new THREE.Vector3(-2390 - spot.x, 0, -1691.6 + spot.y).applyAxisAngle(new THREE.Vector3(0, 1, 0), -Math.atan2(-spot.x, spot.y)).divideScalar(spot.size);
  const gold = new Hoard(faces, bed);
  hoard.add(gold.root);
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
  const tick = (t: number, camera?: THREE.Camera): void => { if (camera && hoard.visible) gold.update(t, camera); zs.forEach((m, i) => {
    const u = fract(t * 0.16 + i / 3);
    m.position.set(-60 + u * 120 + Math.sin(u * 9) * 12, 189 + u * 190, 150);
    m.scale.setScalar(Math.max(0.01, (0.6 + u * 1.5) * Math.min(1, (1 - u) * 5)));
    m.rotation.z = Math.sin(u * 7 + i) * 0.25;
  }); };
  const pose = (state: WonderState, k: number): void => {
    zs.forEach((m) => { m.visible = state === 'idle'; });
    // 잡으면 보물도 챙겨 간다
    const taken = state === 'fallen' ? Math.min(1, k * 1.6) : 0;
    hoard.scale.setScalar(Math.max(.001, 1 - taken));
    hoard.visible = taken < 1;
  };
  tick(0);
  return { group: g, tick, pose, ground: (wx, wy) => hoard.visible ? high(wx, wy) : 0 };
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
  // 꽂힌 대검은 고양이가 물고 가므로 giant-cat.ts가 그린다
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
      burst.show(state === 'idle' ? 1 : k, 60, 30, 120);
    },
  };
}

export class Wonders {
  private readonly pieces: Record<WonderId, Piece>;
  /** 자든 날든 용은 하나뿐이다 */
  readonly dragon: DragonView;
  /** (동, 북)의 땅 높이(m): 용의 보물 더미와 세계수 밑의 버섯. 그 밖은 0 */
  readonly ground: (wx: number, wy: number) => number;
  /** 드워프 야영지 */
  readonly camp = new DwarfCampView();
  /** 고양이를 조종하는 중: 나무 바로 밑에서도 나무를 그린다 */
  strolling = false;
  private readonly tickTree: (t: number, camera: THREE.Camera) => void;
  private readonly tickNest: (t: number, camera?: THREE.Camera) => void;
  private readonly v = new THREE.Vector3();

  constructor(stage: Stage) {
    const nest = dragonNest();
    this.tickNest = nest.tick;
    const tree = worldTree(), at = WONDERS.find((w) => w.id === 'tree')!, yaw = Math.atan2(-at.x, at.y), c = Math.cos(yaw), n = Math.sin(yaw);
    this.tickTree = tree.tick;
    this.ground = (wx, wy) => {
      const dx = wx - at.x, dz = at.y - wy;
      return Math.hypot(dx, dz) < 400 ? groveHeight(dx * c - dz * n, dx * n + dz * c) : nest.ground(wx, wy);
    };
    this.dragon = new DragonView(stage);
    this.pieces = { tree, dwarf: { group: this.camp.group, pose: () => undefined }, dragon: nest, bones: giantBones() };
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

  /** 곧 볼 장면의 몸을 미리 만든다. */
  ready(id: WonderId): void { this.pieces[id].prepare?.(); }

  /** 이벤트 연출의 한 장면(k 0..1). */
  play(id: WonderId, state: WonderState, k: number): void {
    this.pieces[id].pose(state, Math.min(1, k));
    if (id === 'dragon' && state === 'hit') this.dragon.wake();
    if (id === 'dragon' && state === 'fallen') this.dragon.fall();
  }

  update(t: number, camera: THREE.Camera): void {
    // 땅으로 쏜 공격을 따라 줄기를 지나는 동안은 세계수를 그리지 않는다
    const { group } = this.pieces.tree, at = group.getWorldPosition(this.v), eye = camera.position;
    group.visible = this.strolling || eye.y - at.y > 420 || Math.hypot(eye.x - at.x, eye.z - at.z) > 330;
    this.tickTree(t, camera); this.tickNest(t, camera); this.dragon.update(t); this.camp.update(t, camera);
  }
}
