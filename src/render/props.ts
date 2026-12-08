// 초점 주변 상세 소품. 땅을 2차원 칸으로 나눠 칸마다 결정적 해시로 소품 하나를 고른다(같은 칸엔 늘 같은 것).
// 매번 초점 반경 안의 칸만 InstancedMesh 풀에 다시 채운다. 바깥 가장자리에서는 크기가 0으로 줄어들어
// 원경 덩어리(vista.ts)와 자연스럽게 바통을 주고받는다.
import * as THREE from 'three';
import type { GameData } from '../sim/types';
import { propModels, type PropKind, type PropModel } from './models';
import { hash2, pickWeighted, smoothstep, THEMES, Weights, ZONES, type ThemeId, type ZoneId } from './palettes';
import { simToWorld, type Stage } from './scene';
import { addOutline, toonMaterial } from './toon';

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
const MURKY: Tint = [0.75, 0.85, 0.5];
const MOSSY: Tint = [0.8, 1.05, 0.7];
const FROST: Tint = [2.6, 1.5, 3.2];
const SNOWY: Tint = [3.3, 3.5, 3.8];
const DARK: Tint = [0.42, 0.3, 0.34];
const WARM: Tint = [1.35, 0.95, 0.7];
const REDROCK: Tint = [1.6, 0.85, 0.6];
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
      waste: [['grass', 1, DRY], ['pebble', 2, WARM], [null, 4]],
      castle: [['pebble', 2, DARK], ['lava', 0.4], [null, 4]],
    },
    swamp: {
      yard: [['reeds', 2], ['grass', 3, MURKY], ['mushroom', 0.6], [null, 4]],
      meadow: [['reeds', 4], ['grass', 3, MURKY], ['mushroom', 1], [null, 2]],
      forest: [['reeds', 2], ['mushroom', 2], ['grass', 2, MURKY], [null, 3]],
      waste: [['reeds', 1.5, [1.2, 0.95, 0.6]], ['mushroom', 1, [0.8, 0.8, 0.75]], ['pebble', 1], [null, 4]],
      castle: [['pebble', 2, DARK], ['lava', 0.4, GREEN_LAVA], [null, 4]],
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
      yard: [['bush', 2], ['roundTree', 1.3], [null, 6]],
      meadow: [['roundTree', 1.6], ['bush', 2], ['cottage', 0.25], [null, 4]],
      forest: [['pine', 7], ['roundTree', 1.2], ['bush', 1, [0.7, 0.85, 0.85]], ['rock', 0.5]],
      waste: [['rock', 2], ['tomb', 1.5], ['deadTree', 1.2], [null, 2]],
      castle: [['spire', 1.5], ['rock', 1.5, DARK], ['lava', 1.5], ['deadTree', 0.5, DARK], [null, 2]],
    },
    autumn: {
      yard: [['autumnTree', 1.3], ['bush', 2, ORANGE], [null, 6]],
      meadow: [['autumnTree', 2], ['bush', 1.5, ORANGE], ['cottage', 0.25], [null, 4]],
      forest: [['autumnTree', 5], ['pine', 2, [1.3, 0.8, 0.5]], ['bush', 1, RUST], ['rock', 0.5, WARM]],
      waste: [['rock', 2.5, REDROCK], ['deadTree', 1.5, WARM], ['tomb', 0.6, WARM], [null, 2]],
      castle: [['spire', 1.5], ['rock', 1.5, [0.6, 0.3, 0.28]], ['lava', 1.5], [null, 2]],
    },
    swamp: {
      yard: [['bush', 2, MURKY], ['pool', 1, WHITE, 1.2], ['roundTree', 0.8, MURKY], [null, 5]],
      meadow: [['pool', 2, WHITE, 1.5], ['roundTree', 1.2, MURKY], ['deadTree', 0.8, MOSSY], ['bush', 1.5, MURKY], [null, 3]],
      forest: [['roundTree', 3, [0.55, 0.7, 0.45]], ['deadTree', 2, MOSSY], ['pool', 2, WHITE, 1.8], ['bush', 1, MURKY]],
      waste: [['deadTree', 2.5, [0.6, 0.6, 0.5]], ['pool', 2, [0.8, 0.85, 0.75], 2], ['tomb', 1, MOSSY], ['rock', 1, [0.6, 0.65, 0.55]], [null, 2]],
      castle: [['spire', 1.5], ['lava', 1.2, GREEN_LAVA], ['deadTree', 1, DARK], [null, 2]],
    },
    snow: {
      yard: [['snowPine', 1.2], ['snowdrift', 1.5], ['bush', 0.8, [1.6, 1.4, 2.0]], [null, 6]],
      meadow: [['snowPine', 1.6], ['snowdrift', 2.5], ['rock', 0.6, SNOWY], [null, 4]],
      forest: [['snowPine', 7], ['snowdrift', 1.5], ['rock', 0.4, SNOWY]],
      waste: [['iceShard', 2, WHITE, 1.6], ['rock', 2, SNOWY], ['tomb', 1, [1.5, 1.5, 1.7]], ['deadTree', 0.8, [1.3, 1.3, 1.5]], [null, 2]],
      castle: [['spire', 1.5], ['iceShard', 1.2, WHITE, 1.8], ['rock', 1.2, DARK], ['lava', 1], [null, 2]],
    },
  },
};

const LAYERS = [SMALL, LARGE];
/**
 * 층마다 초점이 이만큼(m) 움직여야 다시 채운다(사라지는 띠 폭의 약 1/10이라 가장자리 크기 변화가 눈에 띄지 않는다).
 * 기술을 빨리 따라갈 때도 한 프레임에는 가장 밀린 층 하나만 다시 채워 프레임당 일의 양을 묶는다.
 */
const REBUILD_MOVE: Record<number, number> = { [SMALL.id]: 2, [LARGE.id]: 8 };

/** 소품을 두지 않는 자리: 마당, 북쪽 길, 마왕성 앞, 이벤트 대상 둘레. 원경도 같은 규칙을 쓴다. */
export class Clearings {
  private readonly yard: number;
  private readonly roadHalf: number;
  private readonly roadEnd: number;
  private readonly landmarks: [number, number][];

  constructor(data: GameData) {
    this.yard = data.balance.yardRadius;
    this.roadHalf = data.balance.roadHalf;
    this.roadEnd = data.zones.demonLordAt;
    this.landmarks = data.landmarks.map((l) => {
      const b = (l.bearingDeg * Math.PI) / 180;
      return [l.r * Math.sin(b), l.r * Math.cos(b)];
    });
  }

  /** roadMargin: 길 가장자리에서 더 비울 폭(기본 margin). 원경은 넓게 비워 마당에서 길 끝 마왕성이 보이게 한다. */
  blocked(wx: number, wy: number, margin: number, roadMargin = margin): boolean {
    if (wx * wx + wy * wy < (this.yard + 1.5 + margin) ** 2) return true;
    if (wy > 0 && wy < this.roadEnd && Math.abs(wx) < this.roadHalf + 1.5 + roadMargin) return true;
    if (Math.abs(wx) < 190 + margin && wy > this.roadEnd - 160 - margin && wy < this.roadEnd + 260 + margin) return true;
    for (const [lx, ly] of this.landmarks) {
      if ((wx - lx) ** 2 + (wy - ly) ** 2 < (14 + margin) ** 2) return true;
    }
    return false;
  }
}

interface Pool { mesh: THREE.InstancedMesh; outline: THREE.InstancedMesh | null; used: number; }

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

  constructor(stage: Stage, data: GameData) {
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
          mat = model.glow ? new THREE.MeshBasicMaterial({ vertexColors: true }) : toonMaterial(0xffffff, { vertexColors: true });
          if (model.glow) this.glowMats.push(mat as THREE.MeshBasicMaterial);
          mats.set(kind, mat);
        }
        const mesh = new THREE.InstancedMesh(model.geometry, mat, capacity);
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.setColorAt(0, this.color.setRGB(1, 1, 1));
        mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
        mesh.frustumCulled = false;
        mesh.count = 0;
        if (model.outline > 0) addOutline(mesh, model.outline);
        const outline = (mesh.children[0] as THREE.InstancedMesh | undefined) ?? null;
        stage.origin.add(mesh);
        pools.set(kind, { mesh, outline, used: 0 });
      }
      this.layers.push({ layer, pools, lastX: Number.NaN, lastY: Number.NaN });
    }
  }

  /** 용암 소품 맥동(밝기 배율). */
  setGlow(k: number): void {
    for (const m of this.glowMats) m.color.setRGB(k, k * 0.92, k * 0.85);
  }

  update(fx: number, fy: number): void {
    // 처음(아직 안 채운 층이 있으면)은 모두 채우고, 그 뒤로는 문턱을 가장 많이 넘은 층 하나만
    let pick: LayerState | null = null;
    let worst = 1;
    for (const ls of this.layers) {
      if (Number.isNaN(ls.lastX)) { this.rebuild(ls, fx, fy); continue; }
      const over = (Math.abs(fx - ls.lastX) + Math.abs(fy - ls.lastY)) / REBUILD_MOVE[ls.layer.id];
      if (over >= worst) { worst = over; pick = ls; }
    }
    if (pick) this.rebuild(pick, fx, fy);
  }

  private rebuild(ls: LayerState, fx: number, fy: number): void {
    ls.lastX = fx;
    ls.lastY = fy;
    for (const pool of ls.pools.values()) pool.used = 0;
    this.fill(ls, fx, fy);
    for (const pool of ls.pools.values()) {
      const m = pool.mesh;
      m.count = pool.used;
      if (pool.outline) pool.outline.count = pool.used;
      // 쓰인 범위만 올린다(풀 전체를 매번 올리지 않게)
      if (pool.used === 0) continue;
      m.instanceMatrix.clearUpdateRanges();
      m.instanceMatrix.addUpdateRange(0, pool.used * 16);
      m.instanceMatrix.needsUpdate = true;
      const ic = m.instanceColor!;
      ic.clearUpdateRanges();
      ic.addUpdateRange(0, pool.used * 3);
      ic.needsUpdate = true;
    }
  }

  private fill(ls: LayerState, fx: number, fy: number): void {
    const layer = ls.layer;
    const { cell, radius, id } = layer;
    const r2 = (radius + cell) ** 2;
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
        if (this.clear.blocked(wx, wy, layer.margin)) continue;
        // 경계 근처에서는 가중치를 확률로 써서 구간·구역이 섞인다
        const w = this.weights.at(wx, wy);
        const theme = THEMES[Weights.pick(w.theme, hash2(cx, cy, id, 2))];
        const zone = ZONES[Weights.pick(w.zone, hash2(cx, cy, id, 3))];
        const entry = pickWeighted(layer.table[theme][zone], hash2(cx, cy, id, 4));
        const kind = entry[0];
        if (!kind) continue;
        const pool = ls.pools.get(kind)!;
        if (pool.used >= pool.mesh.instanceMatrix.count) continue;
        const s = (layer.scale[0] + (layer.scale[1] - layer.scale[0]) * hash2(cx, cy, id, 5)) * (entry[3] ?? 1) * grow;
        simToWorld(wx, wy, this.pos);
        let yaw = hash2(cx, cy, id, 6) * Math.PI * 2;
        if (kind === 'cottage') yaw = Math.floor(yaw / (Math.PI / 2)) * (Math.PI / 2);
        this.quat.setFromAxisAngle(this.axisY, yaw);
        this.scl.set(s, s, s);
        this.matrix.compose(this.pos, this.quat, this.scl);
        pool.mesh.setMatrixAt(pool.used, this.matrix);
        const t = entry[2] ?? WHITE;
        const v = 0.88 + hash2(cx, cy, id, 7) * 0.24;
        pool.mesh.setColorAt(pool.used, this.color.setRGB(t[0] * v, t[1] * v, t[2] * v));
        pool.used++;
      }
    }
  }
}
