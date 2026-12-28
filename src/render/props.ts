// 초점 주변 상세 소품. 땅을 2차원 칸으로 나눠 칸마다 결정적 해시로 소품 하나를 고른다(같은 칸엔 늘 같은 것).
// 매번 초점 반경 안의 칸만 InstancedMesh 풀에 다시 채운다. 바깥 가장자리에서는 크기가 0으로 줄어들어
// 원경 덩어리(vista.ts)와 자연스럽게 바통을 주고받는다.
// 부서짐(화면만): 기술이 지나간 폭 안의 큰 소품(나무·덤불·집·바위 등)은 칸 열쇠로 기억해 그 인스턴스를 크기 0으로 만들고,
// 다시 채울 때도 건너뛴다. restore()가 모두 되돌린다(새 들판). sim·골드와는 상관없다.
import { propBillboard, propsReady } from './field-billboards';
import { FieldFrustum } from './field-frustum';
import { WONDERS } from './wonders';
import * as THREE from 'three';
import { BEACH, offshore } from '../sim/coast';
import type { RaidTerrain } from '../sim/raid-terrain';
import type { GameData } from '../sim/types';
import { swayCrown } from './yard-leisure';
import { propMaterial, propModels, type PropKind, type PropModel } from './models';
import { hash2, pickWeighted, smoothstep, THEMES, Weights, ZONES, type ThemeId, type ZoneId } from './palettes';
import { simToWorld, type Stage } from './scene';
import { addOutline } from './toon';

type Tint = readonly [number, number, number];
/** [소품, 가중치, 색 배율, 크기 배율] */
type Entry = readonly [PropKind | null, number, Tint?, number?];
type Table = Record<ThemeId, Record<ZoneId, Entry[]>>;

interface Layer {
  id: number; cell: number; radius: number; fadeFrom: number;
  scale: [number, number]; margin: number; table: Table;
}

const WHITE: Tint = [1, 1, 1];
const DRY: Tint = [2.2, 1.0, 0.55];
const GOLD: Tint = [4.0, 1.0, 0.5];
const RUST: Tint = [4.5, 0.8, 0.3];
const FROST: Tint = [2.6, 1.5, 3.2];
const SNOWY: Tint = [3.3, 3.5, 3.8];
const DARK: Tint = [0.42, 0.3, 0.34];
const WARM: Tint = [1.35, 0.95, 0.7];
const ORANGE: Tint = [5.0, 1.1, 0.35];
const GREEN_LAVA: Tint = [0.45, 1.6, 0.4];

const SMALL: Layer = {
  id: 1, cell: 5, radius: 90, fadeFrom: 70, scale: [0.8, 1.3], margin: 0,
  table: {
    default: {
      yard: [['grass', 5], ['flowers', 3], [null, 4]],
      meadow: [['grass', 6], ['flowers', 4], [null, 2]],
      forest: [['grass', 3, [0.7, 0.9, 0.8]], ['mushroom', 0.8], [null, 3]],
      waste: [['grass', 1.5, DRY], ['pebble', 2], [null, 4]],
      castle: [['pebble', 2, DARK], ['lava', 0.4], [null, 4]],
    },
    autumn: {
      yard: [['grass', 4, GOLD], ['flowers', 1.5], ['mushroom', 0.5], [null, 4]],
      meadow: [['grass', 5, GOLD], ['flowers', 1], [null, 3]],
      forest: [['grass', 2, RUST], ['mushroom', 1.2], [null, 3]],
      waste: [['grass', 3, RUST], ['flowers', 1], ['mushroom', 1], [null, 3]],
      castle: [['pebble', 2, DARK], ['lava', 0.4], [null, 4]],
    },
    kingdom: {
      yard: [['grass', 5], ['flowers', 3], [null, 4]],
      meadow: [['grass', 6, GOLD], ['flowers', 1], [null, 2]],
      forest: [['grass', 6, GOLD], ['flowers', 1], [null, 2]],
      waste: [['grass', 6, GOLD], ['flowers', 1], [null, 2]],
      castle: [['grass', 6, GOLD], ['flowers', 1], [null, 2]],
    },
    snow: {
      yard: [['snowdrift', 2, WHITE, 0.45], ['grass', 1, FROST], [null, 5]],
      meadow: [['snowdrift', 3, WHITE, 0.5], ['grass', 1, FROST], [null, 4]],
      forest: [['snowdrift', 2, WHITE, 0.5], ['iceShard', 0.5, WHITE, 0.5], [null, 4]],
      waste: [['iceShard', 1.5, WHITE, 0.6], ['snowdrift', 1, WHITE, 0.5], ['pebble', 1], [null, 4]],
      castle: [['pebble', 2, DARK], ['iceShard', 0.8, WHITE, 0.6], ['lava', 0.3], [null, 4]],
    },
  },
};

const LARGE: Layer = {
  id: 2, cell: 12, radius: 340, fadeFrom: 250, scale: [0.9, 1.6], margin: 5,
  table: {
    default: {
      yard: [['bush', 2], ['roundTree', 0.78], ['roundTree2', 0.52], [null, 6]],
      meadow: [['roundTree', 0.96], ['roundTree2', 0.64], ['bush', 2], ['cottage', 0.12], ['cottage2', 0.12], [null, 4]],
      forest: [['pine', 4.2], ['pine2', 2.8], ['roundTree', 0.72], ['roundTree2', 0.48], ['bush', 1, [0.7, 0.85, 0.85]], ['rock', 0.35], ['rock2', 0.15]],
      waste: [['rock', 1.4], ['rock2', 0.6], ['tomb', 1.5], ['deadTree', 1.2], [null, 2]],
      castle: [['spire', 1.5], ['rock', 1.05, DARK], ['rock2', 0.45, DARK], ['lava', 1.5], ['deadTree', 0.5, DARK], [null, 2]],
    },
    autumn: {
      yard: [['autumnTree', 1.3], ['bush', 2, ORANGE], [null, 6]],
      meadow: [['autumnTree', 2], ['bush', 1.5, ORANGE], ['cottage', 0.12], ['cottage2', 0.12], [null, 4]],
      forest: [['autumnTree', 5], ['pine', 1.2, [1.3, 0.8, 0.5]], ['pine2', 0.8, [1.3, 0.8, 0.5]], ['bush', 1, RUST], ['rock', 0.35, WARM], ['rock2', 0.15, WARM]],
      waste: [['autumnTree', 4], ['bush', 1.2, ORANGE], ['rock', 0.3, WARM], [null, 2.5]],
      castle: [['spire', 1.5], ['rock', 1.05, [0.6, 0.3, 0.28]], ['rock2', 0.45, [0.6, 0.3, 0.28]], ['lava', 1.5], [null, 2]],
    },
    kingdom: {
      yard: [['bush', 2], ['roundTree', 0.78], ['roundTree2', 0.52], [null, 6]],
      meadow: [['roundTree', 0.6], ['roundTree2', 0.4], ['bush', 1.2], ['cottage', 0.2], ['cottage2', 0.2], [null, 5]],
      forest: [['roundTree', 0.6], ['roundTree2', 0.4], ['bush', 1.2], ['cottage', 0.3], ['cottage2', 0.3], [null, 5]],
      waste: [['roundTree', 0.6], ['roundTree2', 0.4], ['bush', 1.2], ['cottage', 0.6], ['cottage2', 0.6], [null, 5]],
      castle: [['roundTree', 0.6], ['roundTree2', 0.4], ['bush', 1.2], ['cottage', 0.15], ['cottage2', 0.15], [null, 5]],
    },
    snow: {
      yard: [['snowPine', 1.2], ['snowdrift', 1.5], ['bush', 0.8, [1.6, 1.4, 2.0]], [null, 6]],
      meadow: [['snowPine', 1.6], ['snowdrift', 2.5], ['rock', 0.42, SNOWY], ['rock2', 0.18, SNOWY], [null, 4]],
      forest: [['snowPine', 7], ['snowdrift', 1.5], ['rock', 0.28, SNOWY], ['rock2', 0.12, SNOWY]],
      waste: [['iceShard', 2, WHITE, 1.6], ['rock', 1.4, SNOWY], ['rock2', 0.6, SNOWY], ['tomb', 1, [1.5, 1.5, 1.7]], ['deadTree', 0.8, [1.3, 1.3, 1.5]], [null, 2]],
      castle: [['spire', 1.5], ['iceShard', 1.2, WHITE, 1.8], ['rock', 0.84, DARK], ['rock2', 0.36, DARK], ['lava', 1], [null, 2]],
    },
  },
};

const LAYERS = [SMALL, LARGE];

/** 기술이 지나가면 부서지는 소품(큰 층만). 물웅덩이·용암·눈더미처럼 땅에 붙은 것은 남긴다. */
export const BREAKABLE: ReadonlySet<PropKind> = new Set<PropKind>([
  'bush', 'roundTree', 'pine', 'cottage', 'rock', 'tomb', 'deadTree', 'spire', 'autumnTree', 'snowPine', 'iceShard',
  'roundTree2', 'pine2', 'rock2', 'cottage2',
]);
/** 소품 몸이 기술 폭에 닿았다고 보는 몫: 발자국 반지름(크기 배율 포함)의 이 비율까지 폭에 더한다. */
const REACH_FRACTION = 0.5;
/** 기술의 세로 여유(m): 기술 높이에서 이만큼 아래까지 소품 꼭대기가 닿으면 부서진다. */
const HEIGHT_PAD = 0.5;
/** 칸 열쇠: 칸 좌표 ±(KEY_SPAN/2)까지(10km/5m 칸보다 넉넉하다). */
const KEY_SPAN = 8192;
const cellKey = (cx: number, cy: number): number => (cx + KEY_SPAN / 2) * KEY_SPAN + (cy + KEY_SPAN / 2);

/** 점 (px, py)에서 선분 (ax, ay)–(bx, by)까지 거리. */
export function segmentDistance(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 > 0 ? Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}

/** 부서진 소품 하나(콜백에 넘기는 재사용 객체: 붙잡아 두려면 복사한다). */
export interface BrokenProp {
  kind: PropKind; wx: number; wy: number;
  /** 크기 배율(층 배율 × 표 배율) */
  scale: number;
  /** 몸이 폭에 닿는 몫(m) */
  reach: number;
  /** 키(m, 크기 배율 포함) */
  height: number;
  /** 색 배율(인스턴스 색) */
  r: number; g: number; b: number;
}

/** 소품 파편 모양: 많이 쓰인 꼭짓점 색(16진, 많은 순)과 키(m, 크기 배율 1). */
export interface PropLook { colors: number[]; height: number; }

/** 형상의 꼭짓점 색을 세어 많이 쓰인 색 셋까지. */
function lookOf(geo: THREE.BufferGeometry, height: number): PropLook {
  const col = geo.getAttribute('color');
  const counts = new Map<number, number>();
  const c = new THREE.Color();
  if (col) {
    for (let i = 0; i < col.count; i++) {
      const hex = c.setRGB(col.getX(i), col.getY(i), col.getZ(i)).getHex();
      counts.set(hex, (counts.get(hex) ?? 0) + 1);
    }
  }
  const colors = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map((e) => e[0]);
  return { colors: colors.length ? colors : [0xffffff], height: Math.max(0.3, height) };
}

/** 칸 하나에 놓이는 소품(재사용 객체). grow(가장자리 줄어듦)는 빼고 원래 크기. */
interface CellProp { kind: PropKind; wx: number; wy: number; scale: number; yaw: number; tint: Tint; v: number; }
/**
 * 층마다 초점이 이만큼(m) 움직여야 다시 채운다(사라지는 띠 폭의 약 1/10이라 가장자리 크기 변화가 눈에 띄지 않는다).
 * 기술을 빨리 따라갈 때도 한 프레임에는 가장 밀린 층 하나만 다시 채워 프레임당 일의 양을 묶는다.
 */
const REBUILD_MOVE: Record<number, number> = { [SMALL.id]: 2, [LARGE.id]: 8 };

/** 이보다 안쪽은 물가를 재지 않아도 땅이다(m). */
const SHORELINE = 9600;

/** 소품을 두지 않는 자리: 마당, 북쪽 길, 마왕성 앞, 이벤트 대상 둘레, 바다. 원경도 같은 규칙을 쓴다. */
export class Clearings {
  private readonly yard: number;
  private readonly roadHalf: number;
  private readonly roadEnd: number;
  private readonly keepAt: number;
  private readonly landmarks: [number, number][];

  constructor(data: GameData) {
    this.yard = data.balance.yardRadius;
    this.roadHalf = data.balance.roadHalf;
    this.roadEnd = data.zones.demonLordAt;
    this.keepAt = data.zones.humanCastleAt;
    this.landmarks = data.landmarks.map((l) => {
      const b = (l.bearingDeg * Math.PI) / 180;
      return [l.r * Math.sin(b), l.r * Math.cos(b)];
    });
  }

  /** roadMargin: 길 가장자리에서 더 비울 폭(기본 margin). 원경은 넓게 비워 마당에서 길 끝 마왕성이 보이게 한다. */
  blocked(wx: number, wy: number, margin: number, roadMargin = margin): boolean {
    if (wx * wx + wy * wy < (this.yard + 1.5 + margin) ** 2) return true;
    if (wx * wx + wy * wy > SHORELINE ** 2 && offshore(wx, wy) > -BEACH * .6 - margin) return true;   // 모래톱과 바다
    // 드워프네 살림이 들어올 빈터
    if ((wx - 19) ** 2 + (wy - 26) ** 2 < (13 + margin) ** 2) return true;
    if (wy > 0 && wy < this.roadEnd && Math.abs(wx) < this.roadHalf + 1.5 + roadMargin) return true;
    if (Math.abs(wx) < 190 + margin && wy > this.roadEnd - 160 - margin && wy < this.roadEnd + 260 + margin) return true;
    if (Math.abs(wx) < 210 + margin && wy < -this.keepAt + 130 + margin && wy > -this.keepAt - 240 - margin) return true;
    for (const w of WONDERS) if ((wx - w.x) ** 2 + (wy - w.y) ** 2 < (w.r + margin) ** 2) return true;
    for (const [lx, ly] of this.landmarks) {
      if ((wx - lx) ** 2 + (wy - ly) ** 2 < (14 + margin) ** 2) return true;
    }
    return false;
  }
}

/** keys: 인스턴스 순번 → 칸 열쇠(부술 때 그 인스턴스를 찾는다). */
interface Pool { reach: number; mesh: THREE.InstancedMesh; outline: THREE.InstancedMesh | null; used: number; keys: Int32Array; far?: Pool; }

const PROP_RANGE = 110;
const PROP_FOV = Math.tan(55 * Math.PI / 360);

/** 크기와 회전, 색, 칸 열쇠를 함께 옮겨 부서질 때도 한 자리에 하나만 남긴다. */
function transferProp(from: Pool, i: number, to: Pool): void {
  const last = --from.used, dest = to.used++;
  const m = from.mesh.instanceMatrix.array, c = from.mesh.instanceColor!.array;
  to.mesh.instanceMatrix.array.set(m.subarray(i * 16, i * 16 + 16), dest * 16);
  to.mesh.instanceColor!.array.set(c.subarray(i * 3, i * 3 + 3), dest * 3);
  to.keys[dest] = from.keys[i];
  if (i !== last) {
    m.copyWithin(i * 16, last * 16, last * 16 + 16);
    c.copyWithin(i * 3, last * 3, last * 3 + 3);
    from.keys[i] = from.keys[last];
  }
}

/** 보이는 칸을 앞에 모은다. 뒤쪽 칸도 파괴 판정과 거리 단계 전환에 그대로 참여한다. */
function cullPool(pool: Pool, frustum: FieldFrustum, shot: Stage | null): void {
  const mesh = pool.mesh, matrix = mesh.instanceMatrix.array, tint = mesh.instanceColor!.array;
  let count = 0, moved = false;
  for (let i = 0; i < pool.used; i++) {
    const at = i * 16, scale = matrix[at + 5];
    if (!scale || !frustum.visible(matrix[at + 12], -matrix[at + 14], 0, scale * pool.reach + .5, false)) continue;
    // 신수가 카메라로 돌진할 때만 앞을 가리는 나무와 집을 비운다.
    // 바닥 칸은 남겨 두므로 파괴·복구나 다음 프레임의 배치에 영향이 없다.
    if (shot && segmentDistance(matrix[at + 12], -matrix[at + 14], shot.focusX, shot.focusY,
      shot.focusX + shot.camera.position.x, shot.focusY - shot.camera.position.z) < 3.5 + scale * pool.reach * .5) continue;
    if (count !== i) {
      swapSlot(matrix, i, count, 16);
      swapSlot(tint, i, count, 3);
      swapSlot(pool.keys, i, count, 1);
      moved = true;
    }
    count++;
  }
  if (moved) upload(pool);
  mesh.count = count;
  mesh.visible = count > 0;
  if (pool.outline) pool.outline.count = count;
}

function swapSlot(a: THREE.TypedArray, i: number, j: number, stride: number): void {
  for (let k = 0, x = i * stride, y = j * stride; k < stride; k++, x++, y++) {
    const tmp = a[x];
    a[x] = a[y];
    a[y] = tmp;
  }
}

/** 쓰인 범위만 올린다(풀 전체를 매번 올리지 않게). */
function upload(pool: Pool): void {
  const m = pool.mesh;
  m.count = pool.used;
  if (pool.outline) pool.outline.count = pool.used;
  if (!pool.used) return;
  m.instanceMatrix.clearUpdateRanges();
  m.instanceMatrix.addUpdateRange(0, pool.used * 16);
  m.instanceMatrix.needsUpdate = true;
  const ic = m.instanceColor!;
  ic.clearUpdateRanges();
  ic.addUpdateRange(0, pool.used * 3);
  ic.needsUpdate = true;
}

/** 한 층의 소품 풀(종류별)과 마지막으로 채운 초점. */
interface LayerState { layer: Layer; pools: Map<PropKind, Pool>; lastX: number; lastY: number; }

export class PropField {
  readonly models: Record<PropKind, PropModel>;
  private readonly weights: Weights;
  private readonly clear: Clearings;
  private readonly layers: LayerState[] = [];
  private readonly glowMats: THREE.MeshBasicMaterial[] = [];
  private readonly matrix = new THREE.Matrix4();
  private readonly quat = new THREE.Quaternion();
  private readonly pos = new THREE.Vector3();
  private readonly scl = new THREE.Vector3();
  private readonly axisY = new THREE.Vector3(0, 1, 0);
  private readonly color = new THREE.Color();
  private readonly zero = new THREE.Matrix4().makeScale(0, 0, 0);
  private readonly cellProp: CellProp = { kind: 'grass', wx: 0, wy: 0, scale: 1, yaw: 0, tint: WHITE, v: 1 };
  private readonly brokenOut: BrokenProp = { kind: 'grass', wx: 0, wy: 0, scale: 1, reach: 0, height: 0, r: 1, g: 1, b: 1 };
  /** 종류별 발자국 반지름(m, 크기 배율 1) */
  private readonly foot = new Map<PropKind, number>();
  /** 종류별 파편 모양: 꼭짓점 색 중 많이 쓰인 색(최대 3개)과 키(m, 크기 배율 1). */
  private readonly looks = new Map<PropKind, PropLook>();
  private maxReach = 0;
  private readonly frustum = new FieldFrustum();
  private recull = true;
  private clearingShot = false;
  private readonly lodPools: Pool[] = [];
  private readonly camera: THREE.PerspectiveCamera;
  private cameraX = 0;
  private cameraZ = 0;
  private modelRange = PROP_RANGE;
  private canFlatten = false;
  private largeState: LayerState | null = null;

  /** broken: 부서진 소품(다른 PropField와 나눠 가질 수 있다) */
  constructor(stage: Stage, data: GameData, readonly broken: Set<number> = new Set()) {
    this.camera = stage.camera;
    this.weights = new Weights(data);
    this.clear = new Clearings(data);
    this.models = propModels();
    const mats = new Map<PropKind, THREE.Material>();
    for (const layer of LAYERS) {
      const capacity = Math.ceil(Math.PI * ((layer.radius / layer.cell) + 1.5) ** 2);
      const kinds = new Set<PropKind>();
      for (const zones of Object.values(layer.table)) {
        for (const entries of Object.values(zones)) for (const e of entries) if (e[0]) kinds.add(e[0]);
      }
      const pools = new Map<PropKind, Pool>();
      for (const kind of kinds) {
        const model = this.models[kind];
        let mat = mats.get(kind);
        if (!mat) {
          mat = propMaterial(kind, model);
          if (model.glow) this.glowMats.push(mat as THREE.MeshBasicMaterial);
          mats.set(kind, mat);
        }
        const makePool = (geo: THREE.BufferGeometry, paint: THREE.Material, line: number): Pool => {
          const mesh = new THREE.InstancedMesh(geo, paint, capacity);
          mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
          mesh.setColorAt(0, this.color.setRGB(1, 1, 1));
          mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
          mesh.frustumCulled = false;
          mesh.count = 0;
          if (line > 0) addOutline(mesh, line);
          const outline = (mesh.children[0] as THREE.InstancedMesh | undefined) ?? null;
          stage.origin.add(mesh);
          // 발밑 중심으로 잰 최대 반경. 해가 가장 낮을 때의 그림자와 바람까지 남긴다.
          if (!geo.boundingSphere) geo.computeBoundingSphere();
          const sphere = geo.boundingSphere!;
          const reach = (sphere.center.length() + sphere.radius) * (mesh.castShadow ? 1.5 : 1);
          return { reach, mesh, outline, used: 0, keys: new Int32Array(capacity) };
        };
        const pool = makePool(model.display ?? model.geometry, mat, model.outline);
        if (model.display?.userData.silhouetteCount && stage.breeze) swayCrown(pool.mesh,stage.breeze);
        const board = propBillboard(kind);
        if (board) {
          pool.mesh.name = 'prop-' + kind;
          pool.far = makePool(board.geometry, board.materials, 0);
          pool.far.mesh.name = 'prop-' + kind + '-far';
          this.lodPools.push(pool);
        }
        pools.set(kind, pool);
      }
      const ls: LayerState = { layer, pools, lastX: Number.NaN, lastY: Number.NaN };
      this.layers.push(ls);
      if (layer === LARGE) this.largeState = ls;
    }
    for (const kind of BREAKABLE) {
      const bb = (this.models[kind].geometry.boundingBox ?? (this.models[kind].geometry.computeBoundingBox(), this.models[kind].geometry.boundingBox))!;
      const f = Math.max(Math.abs(bb.min.x), Math.abs(bb.max.x), Math.abs(bb.min.z), Math.abs(bb.max.z));
      this.foot.set(kind, f);
      this.looks.set(kind, lookOf(this.models[kind].geometry, bb.max.y));
      this.maxReach = Math.max(this.maxReach, f * LARGE.scale[1] * 2 * REACH_FRACTION);
    }
  }

  /** 부서지는 소품의 파편 색·키. */
  look(kind: PropKind): PropLook | undefined {
    return this.looks.get(kind);
  }

  /** 지금까지 부서진 소품 수(새 들판까지). */
  get brokenCount(): number { return this.broken.size; }

  /** 판이 바뀌면 소품이 복구되므로 처음부터 비어 있는 길로만 접근한다. */
  yardObstacles(radius: number): { wx: number; wy: number; radius: number }[] {
    const extent = Math.ceil((radius + this.maxReach) / LARGE.cell);
    const out = [], p = this.cellProp;
    for (let x = -extent; x < extent; x++) {
      for (let y = -extent; y < extent; y++) {
        if (!this.propAt(LARGE, x, y, p) || !BREAKABLE.has(p.kind)) continue;
        out.push({ wx: p.wx, wy: p.wy, radius: this.foot.get(p.kind)! * p.scale * REACH_FRACTION });
      }
    }
    return out;
  }

  /**
   * 기술이 (ax, ay)에서 (bx, by)까지 폭 halfWidth로 지나갔다: 그 안의 부서지는 큰 소품을 부수고 onBreak로 알린다.
   * 이미 부서진 것은 건너뛴다. 프레임마다 지난 자리→지금 자리로 부르면 지나가는 대로 차례차례 부서진다. 부순 개수를 돌려준다.
   * ha·hb: 두 끝에서 기술 높이(m). 기술이 소품 꼭대기보다 높이 지나가면 부서지지 않는다(기본 0 = 땅 높이).
   */
  breakAlong(
    ax: number, ay: number, bx: number, by: number, halfWidth: number, onBreak?: (p: BrokenProp) => void, ha = 0, hb = 0,
  ): number {
    const ls = this.largeState;
    if (!ls || !(halfWidth >= 0)) return 0;
    const cell = LARGE.cell;
    const pad = halfWidth + this.maxReach + cell;       // 칸 안 흔들린 자리까지 덮는 여유
    // 긴 축을 따라 칸 줄마다, 그 줄에서 선분이 지나는 범위 ± pad의 칸만 본다
    const alongX = Math.abs(bx - ax) >= Math.abs(by - ay);
    const a0 = alongX ? ax : ay, a1 = alongX ? bx : by, b0 = alongX ? ay : ax, b1 = alongX ? by : bx;
    const lo = Math.min(a0, a1), hi = Math.max(a0, a1);
    let n = 0;
    for (let i = Math.floor((lo - pad) / cell); i <= Math.floor((hi + pad) / cell); i++) {
      // 이 줄(긴 축 [i·cell, (i+1)·cell])에서 선분의 짧은 축 범위
      let s0 = Math.max(lo, i * cell), s1 = Math.min(hi, (i + 1) * cell);
      if (s0 > s1) s0 = s1 = i * cell < lo ? lo : hi;     // 선분 끝 너머 줄: 가까운 끝
      const slope = a1 === a0 ? 0 : (b1 - b0) / (a1 - a0);
      const e0 = b0 + slope * (s0 - a0), e1 = b0 + slope * (s1 - a0);
      const v0 = Math.min(e0, e1), v1 = Math.max(e0, e1);
      for (let j = Math.floor((v0 - pad) / cell); j <= Math.floor((v1 + pad) / cell); j++) {
        const cx = alongX ? i : j, cy = alongX ? j : i;
        const key = cellKey(cx, cy);
        if (this.broken.has(key)) continue;
        const p = this.cellProp;
        if (!this.propAt(LARGE, cx, cy, p) || !BREAKABLE.has(p.kind)) continue;
        const reach = this.foot.get(p.kind)! * p.scale * REACH_FRACTION;
        if (segmentDistance(p.wx, p.wy, ax, ay, bx, by) > halfWidth + reach) continue;
        const top = this.looks.get(p.kind)!.height * p.scale;
        if (ha !== 0 || hb !== 0) {
          const len2 = (bx - ax) ** 2 + (by - ay) ** 2;
          const t = len2 > 0 ? Math.min(1, Math.max(0, ((p.wx - ax) * (bx - ax) + (p.wy - ay) * (by - ay)) / len2)) : 0;
          if (ha + (hb - ha) * t - HEIGHT_PAD > top) continue;
        }
        this.broken.add(key);
        const pool = ls.pools.get(p.kind)!;
        this.hideInstance(pool, key);
        if (pool.far) this.hideInstance(pool.far, key);
        n++;
        if (onBreak) {
          const o = this.brokenOut;
          o.kind = p.kind; o.wx = p.wx; o.wy = p.wy; o.scale = p.scale; o.reach = reach; o.height = top;
          o.r = p.tint[0] * p.v; o.g = p.tint[1] * p.v; o.b = p.tint[2] * p.v;
          onBreak(o);
        }
      }
    }
    return n;
  }

  /** 부서진 소품을 모두 되돌린다(새 들판). 다음 update에서 큰 층을 다시 채운다. */
  restore(): void {
    if (this.broken.size === 0) return;
    this.broken.clear();
    if (this.largeState) this.largeState.lastX = Number.NaN;
  }

  /** 지금 놓여 있는 그 칸의 인스턴스를 크기 0으로(외곽선은 행렬을 같이 쓴다). 아직 안 놓였으면 할 일 없다. */
  private hideInstance(pool: Pool, key: number): void {
    for (let i = 0; i < pool.used; i++) {
      if (pool.keys[i] !== key) continue;
      pool.mesh.setMatrixAt(i, this.zero);
      pool.mesh.instanceMatrix.addUpdateRange(i * 16, 16);
      pool.mesh.instanceMatrix.needsUpdate = true;
      return;
    }
  }

  private raidClear: ((x: number, y: number) => boolean) | null = null;

  /** 전장에 겹치는 큰 나무와 집은 잠시 비운다. 부서진 소품 기록은 유지한다. */
  setRaidTerrain(terrain: RaidTerrain | null): void {
    this.raidClear = null;
    if (terrain) {
      const c = Math.cos(terrain.bearing), s = Math.sin(terrain.bearing);
      // 미로와 그 둘레의 숲이 덮는 곳(집 앞 반원 밖)은 들판의 큰 소품을 비운다.
      this.raidClear = (x, y) => x*s + y*c > 14 && Math.abs(x*c - y*s) < 235;
    }
    if (this.largeState) this.largeState.lastX = Number.NaN;
  }

  /** 칸 (cx, cy)에 놓이는 소품을 out에 채운다(없거나 비운 자리면 false). 같은 칸엔 늘 같은 것. */
  private propAt(layer: Layer, cx: number, cy: number, out: CellProp): boolean {
    const { cell, id } = layer;
    const wx = (cx + 0.1 + hash2(cx, cy, id, 0) * 0.8) * cell;
    const wy = (cy + 0.1 + hash2(cx, cy, id, 1) * 0.8) * cell;
    if (this.clear.blocked(wx, wy, layer.margin)) return false;
    if (layer === LARGE && this.raidClear?.(wx, wy)) return false;
    // 경계 근처에서는 가중치를 확률로 써서 구간·구역이 섞인다
    const w = this.weights.at(wx, wy);
    const theme = THEMES[Weights.pick(w.theme, hash2(cx, cy, id, 2))];
    const zone = ZONES[Weights.pick(w.zone, hash2(cx, cy, id, 3))];
    const entry = pickWeighted(layer.table[theme][zone], hash2(cx, cy, id, 4));
    const kind = entry[0];
    if (!kind) return false;
    out.kind = kind;
    out.wx = wx;
    out.wy = wy;
    out.scale = (layer.scale[0] + (layer.scale[1] - layer.scale[0]) * hash2(cx, cy, id, 5)) * (entry[3] ?? 1);
    let yaw = hash2(cx, cy, id, 6) * Math.PI * 2;
    if (kind === 'cottage') yaw = Math.floor(yaw / (Math.PI / 2)) * (Math.PI / 2);
    out.yaw = yaw;
    out.tint = entry[2] ?? WHITE;
    out.v = 0.88 + hash2(cx, cy, id, 7) * 0.24;
    return true;
  }

  /** 용암 소품 맥동(밝기 배율). */
  setGlow(k: number): void {
    for (const m of this.glowMats) m.color.setRGB(k, k * 0.92, k * 0.85);
  }

  /** above: 마당을 위에서 내려다본다. keep: 조종하는 고양이 둘레 이만큼(m)은 빨리 달려도 입체로, 그 너머는 평면으로 그린다. 0이면 카메라에서 잰다. */
  update(fx: number, fy: number, fastFlight = false, keep = 0, above = false): void {
    const cam = this.camera;
    this.cameraX = fx + (keep ? 0 : cam?.position.x ?? 0);
    this.cameraZ = -fy + (keep ? 0 : cam?.position.z ?? 0);
    this.modelRange = keep || (fastFlight ? 0 : PROP_RANGE * Math.max(1, PROP_FOV / Math.tan((cam?.fov ?? 55) * Math.PI / 360)));
    // 위에서 내려다보면 평면 그림이 누워 보인다. 높이 오를수록 입체로 그리는 거리를 늘린다
    if (above && !keep && !fastFlight) this.modelRange = Math.max(this.modelRange, Math.ceil((cam?.position.y ?? 0) / 15) * 15 * 2.4);
    this.canFlatten = propsReady();
    // 처음에는 모든 층을 채우고 이후에는 가장 밀린 층 하나만 다시 채운다.
    let pick: LayerState | null = null, filledLarge = false;
    let worst = 1;
    for (const ls of this.layers) {
      if (Number.isNaN(ls.lastX)) {
        this.rebuild(ls, fx, fy);
        if (ls === this.largeState) filledLarge = true;
        continue;
      }
      const over = (Math.abs(fx - ls.lastX) + Math.abs(fy - ls.lastY)) / REBUILD_MOVE[ls.layer.id];
      if (over >= worst) { worst = over; pick = ls; }
    }
    if (pick) this.rebuild(pick, fx, fy);
    // 같은 칸에서도 고속 추적이 시작되거나 끝나면 바로 표시 방식을 바꾼다.
    if (!filledLarge && pick !== this.largeState) this.updateModels();
  }

  /** 원경 평면은 두 삼각형뿐이고 정점 셰이더에서 위치가 바뀌므로 3D 소품만 추린다. */
  cull(stage: Stage, beastShot = false): void {
    if (!this.frustum.update(stage, stage.focusX, stage.focusY) && !this.recull && this.clearingShot === beastShot) return;
    this.clearingShot = beastShot;
    this.recull = false;
    for (const ls of this.layers) {
      const shot = beastShot && ls === this.largeState ? stage : null;
      for (const pool of ls.pools.values()) cullPool(pool, this.frustum, shot);
    }
  }

  private distant(x: number, z: number, wasFar = false): boolean {
    if (!this.canFlatten) return false;
    // 고속 추적 중에는 충돌 직전까지 평면을 유지한다. 멈추면 가까운 소품은 즉시 복원한다.
    if (!this.modelRange) return true;
    const margin = wasFar ? 0 : 8;
    return (x - this.cameraX) ** 2 + (z - this.cameraZ) ** 2 > (this.modelRange + margin) ** 2;
  }

  private updateModels(): void {
    for (const near of this.lodPools) {
      const far = near.far!;
      if (!this.modelRange && this.canFlatten && !near.used) continue;
      let changed = false;
      for (const from of [near, far]) {
        const m = from.mesh.instanceMatrix.array;
        for (let i = from.used - 1; i >= 0; i--) {
          const at = i * 16;
          if (!m[at + 5]) continue; // 이미 부서져 크기가 0인 칸
          if (this.distant(m[at + 12], m[at + 14], from === far) === (from === far)) continue;
          transferProp(from, i, from === far ? near : far);
          changed = true;
        }
      }
      if (changed) { this.recull = true; upload(near); upload(far); }
    }
  }

  private rebuild(ls: LayerState, fx: number, fy: number): void {
    this.recull = true;
    ls.lastX = fx;
    ls.lastY = fy;
    for (const pool of ls.pools.values()) {
      pool.used = 0;
      if (pool.far) pool.far.used = 0;
    }
    this.fill(ls, fx, fy);
    for (const pool of ls.pools.values()) {
      upload(pool);
      if (pool.far) upload(pool.far);
    }
  }

  private fill(ls: LayerState, fx: number, fy: number): void {
    const layer = ls.layer;
    const { cell, radius, id } = layer;
    const r2 = (radius + cell) ** 2;
    const breakable = layer === LARGE && this.broken.size > 0;
    for (let cx = Math.floor((fx - radius) / cell); cx <= Math.floor((fx + radius) / cell); cx++) {
      const ox = (cx + 0.5) * cell - fx;
      for (let cy = Math.floor((fy - radius) / cell); cy <= Math.floor((fy + radius) / cell); cy++) {
        const oy = (cy + 0.5) * cell - fy;
        if (ox * ox + oy * oy > r2) continue;
        const wx = (cx + 0.1 + hash2(cx, cy, id, 0) * 0.8) * cell;
        const wy = (cy + 0.1 + hash2(cx, cy, id, 1) * 0.8) * cell;
        const dist = Math.hypot(wx - fx, wy - fy);
        const grow = 1 - smoothstep(layer.fadeFrom, radius, dist);
        if (grow < 0.02) continue;
        const key = cellKey(cx, cy);
        if (breakable && this.broken.has(key)) continue;
        const p = this.cellProp;
        if (!this.propAt(layer, cx, cy, p)) continue;
        const near = ls.pools.get(p.kind)!;
        const pool = near.far && this.distant(wx, -wy) ? near.far : near;
        if (pool.used >= pool.mesh.instanceMatrix.count) continue;
        const s = p.scale * grow;
        simToWorld(wx, wy, this.pos);
        this.quat.setFromAxisAngle(this.axisY, p.yaw);
        this.scl.set(s, s, s);
        this.matrix.compose(this.pos, this.quat, this.scl);
        pool.mesh.setMatrixAt(pool.used, this.matrix);
        const t = p.tint, v = p.v;
        pool.mesh.setColorAt(pool.used, this.color.setRGB(t[0] * v, t[1] * v, t[2] * v));
        pool.keys[pool.used] = key;
        pool.used++;
      }
    }
  }
}
