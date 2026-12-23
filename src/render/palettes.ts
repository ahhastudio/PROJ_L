// 구간(집에서의 거리, 동심원) × 구역 테마(방위)별 색과, 경계를 부드럽게 섞는 가중치.
// 땅·대기·소품·원경이 모두 여기서 색을 얻는다. 결정적 해시도 여기 둔다.
import * as THREE from 'three';
import type { GameData } from '../sim/types';

export type ThemeId = 'default' | 'autumn' | 'kingdom' | 'snow';
export const THEMES: ThemeId[] = ['default', 'autumn', 'kingdom', 'snow'];
export type ZoneId = 'yard' | 'meadow' | 'forest' | 'waste' | 'castle';
export const ZONES: ZoneId[] = ['yard', 'meadow', 'forest', 'waste', 'castle'];

/** hazeMax: 아주 먼 곳이 지평선 색에 묻히는 최대 비율(0..1), hazeScale: 흐려짐이 e배가 되는 거리(m). */
export interface Palette {
  skyTop: number; horizon: number; ground: number; road: number;
  hazeMax: number; hazeScale: number;
  hemiSky: number; hemiGround: number; hemi: number; sun: number; sunI: number;
}

const BASE: Record<ZoneId, Palette> = {
  yard: {
    skyTop: 0x5fb6f0, horizon: 0xffe7c2, ground: 0x93d05a, road: 0xc89a62, hazeMax: 0.66, hazeScale: 4200,
    hemiSky: 0xfff4dc, hemiGround: 0x7a9a5a, hemi: 1.7, sun: 0xfff1d0, sunI: 2.0,
  },
  meadow: {
    skyTop: 0x3aa4ff, horizon: 0xd6f1ff, ground: 0x74cc48, road: 0xcf9f62, hazeMax: 0.7, hazeScale: 3800,
    hemiSky: 0xf2fbff, hemiGround: 0x5f9a45, hemi: 1.7, sun: 0xffffff, sunI: 2.1,
  },
  forest: {
    skyTop: 0x6a9fb4, horizon: 0xb4d2cc, ground: 0x3f8a55, road: 0x9c7a52, hazeMax: 0.92, hazeScale: 520,
    hemiSky: 0xd8f0f0, hemiGround: 0x2f5a44, hemi: 1.6, sun: 0xd9f2ff, sunI: 1.4,
  },
  waste: {
    skyTop: 0x7d7396, horizon: 0xc9b9b6, ground: 0x988a88, road: 0x7f6d62, hazeMax: 0.88, hazeScale: 1300,
    hemiSky: 0xe6dcef, hemiGround: 0x6a5a5a, hemi: 1.5, sun: 0xffe2c8, sunI: 1.5,
  },
  castle: {
    skyTop: 0x1a0610, horizon: 0x7a2420, ground: 0x2f2428, road: 0x4a3434, hazeMax: 0.85, hazeScale: 1600,
    hemiSky: 0xdfc0e6, hemiGround: 0x632444, hemi: 1.52, sun: 0xff995d, sunI: 1.8,
  },
};

interface ThemeLook {
  ground: Record<ZoneId, number>;
  horizon: number; skyTop: number; tint: number;     // 대기를 이 색 쪽으로 tint만큼 옮긴다(마왕령은 절반)
  hazeMult: number;
}

const THEME_LOOK: Record<ThemeId, ThemeLook> = {
  default: {
    ground: { yard: BASE.yard.ground, meadow: BASE.meadow.ground, forest: BASE.forest.ground, waste: BASE.waste.ground, castle: BASE.castle.ground },
    horizon: 0xffffff, skyTop: 0xffffff, tint: 0, hazeMult: 1,
  },
  autumn: {
    ground: { yard: 0xb4c552, meadow: 0xd0a843, forest: 0xa35a2c, waste: 0xb8702f, castle: 0x3a2420 },
    horizon: 0xffd2a0, skyTop: 0x6aa8e8, tint: 0.45, hazeMult: 1,
  },
  // 인간 왕국: 밀밭. 어디까지 가도 햇볕이 좋다(하늘·대기는 늘 초원의 것)
  kingdom: {
    ground: { yard: 0xa8cf55, meadow: 0xc9c95a, forest: 0xd9c85e, waste: 0xdcc460, castle: 0xcfc870 },
    horizon: 0xfff0c8, skyTop: 0x4aa8f4, tint: 0.35, hazeMult: 1,
  },
  snow: {
    ground: { yard: 0xdce9ee, meadow: 0xedf3f8, forest: 0xd7e3ec, waste: 0xc3cbd8, castle: 0x4a4858 },
    horizon: 0xe8f1ff, skyTop: 0x8fc3ee, tint: 0.5, hazeMult: 1,
  },
};

/** 마당 울타리 안 잔디(모든 구역 공통). */
export const LAWN = 0x93d05a;

const COLOR_KEYS = ['skyTop', 'horizon', 'ground', 'road', 'hemiSky', 'hemiGround', 'sun'] as const;
const NUM_KEYS = ['hazeMax', 'hazeScale', 'hemi', 'sunI'] as const;

const ca = new THREE.Color();
const cb = new THREE.Color();

function buildTable(): Record<ThemeId, Record<ZoneId, Palette>> {
  const out = {} as Record<ThemeId, Record<ZoneId, Palette>>;
  for (const t of THEMES) {
    const look = THEME_LOOK[t];
    out[t] = {} as Record<ZoneId, Palette>;
    for (const z of ZONES) {
      const p: Palette = { ...BASE[t === 'kingdom' || (t === 'autumn' && z === 'waste') ? 'meadow' : z], ground: look.ground[z] };
      const k = z === 'castle' && t !== 'kingdom' ? look.tint * 0.4 : look.tint;
      p.horizon = ca.setHex(p.horizon).lerp(cb.setHex(look.horizon), k).getHex();
      p.skyTop = ca.setHex(p.skyTop).lerp(cb.setHex(look.skyTop), k).getHex();
      p.hemiGround = ca.setHex(p.hemiGround).lerp(cb.setHex(look.ground[z]), k * 0.6).getHex();
      p.hazeMax = Math.min(0.95, p.hazeMax * (z === 'forest' ? look.hazeMult : 1));
      p.hazeScale /= look.hazeMult;
      out[t][z] = p;
    }
  }
  return out;
}

const TABLE = buildTable();

export function palette(theme: ThemeId, zone: ZoneId): Palette {
  return TABLE[theme][zone];
}

// ── 가중치 ────────────────────────────────────────────────────────

export function smoothstep(a: number, b: number, v: number): number {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** 구간 경계를 섞는 폭(m): 먼 경계일수록 넓다. */
function zoneBlend(boundary: number): number {
  return Math.max(40, boundary * 0.12);
}

/** 반지름 r에서 구역 경계를 섞는 반각(라디안): 가까울수록 넓고 45°를 넘지 않는다. */
function sectorBlend(r: number): number {
  return Math.min(0.7, Math.max(0.08, 160 / Math.max(1, r)));
}

function wrapAngle(a: number): number {
  a %= Math.PI * 2;
  if (a > Math.PI) a -= Math.PI * 2;
  if (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/** 거리·방위의 구간 가중치와 구역(테마) 가중치. 각각 합이 1. */
export class Weights {
  readonly zone = new Float64Array(ZONES.length);
  readonly theme = new Float64Array(THEMES.length);
  private readonly data: GameData;
  private readonly zoneOf: number[];
  private readonly sectorTheme: number[];
  private readonly sectorFrom: number[];
  private readonly sectorTo: number[];

  constructor(data: GameData) {
    this.data = data;
    this.zoneOf = data.zones.zones.map((z) => ZONES.indexOf(z.id as ZoneId));
    this.sectorTheme = data.sectors.map((s) => THEMES.indexOf(s.theme as ThemeId));
    this.sectorFrom = data.sectors.map((s) => (s.fromDeg * Math.PI) / 180);
    this.sectorTo = data.sectors.map((s) => (s.toDeg * Math.PI) / 180);
  }

  /** 세계 좌표 (wx, wy)의 가중치를 채운다. */
  at(wx: number, wy: number): this {
    const r = Math.hypot(wx, wy);
    return this.atPolar(r, Math.atan2(wx, wy));
  }

  atPolar(r: number, bearing: number): this {
    this.zone.fill(0);
    this.theme.fill(0);
    const zones = this.data.zones.zones;
    for (let i = 0; i < zones.length; i++) {
      const z = zones[i];
      const rise = i === 0 ? 1 : smoothstep(z.from - zoneBlend(z.from) / 2, z.from + zoneBlend(z.from) / 2, r);
      const fall = i === zones.length - 1 ? 1 : 1 - smoothstep(z.to - zoneBlend(z.to) / 2, z.to + zoneBlend(z.to) / 2, r);
      this.zone[this.zoneOf[i]] += rise * fall;
    }
    const w = sectorBlend(r);
    for (let i = 0; i < this.sectorFrom.length; i++) {
      const rise = smoothstep(-w, w, wrapAngle(bearing - this.sectorFrom[i]));
      const fall = 1 - smoothstep(-w, w, wrapAngle(bearing - this.sectorTo[i]));
      this.theme[this.sectorTheme[i]] += rise * fall;
    }
    normalise(this.zone);
    normalise(this.theme);
    return this;
  }

  /** 가중치에 따라 하나를 뽑는다(r은 0..1 난수). 경계 근처의 디더링에 쓴다. */
  static pick(weights: Float64Array, r: number): number {
    let acc = r;
    for (let i = 0; i < weights.length; i++) {
      acc -= weights[i];
      if (acc <= 0) return i;
    }
    return weights.length - 1;
  }
}

function normalise(w: Float64Array): void {
  let s = 0;
  for (let i = 0; i < w.length; i++) s += w[i];
  if (s <= 0) { w[0] = 1; return; }
  for (let i = 0; i < w.length; i++) w[i] /= s;
}

const acc = { r: 0, g: 0, b: 0 };

/** 가중치로 섞은 색표를 out에 채운다(색은 선형 공간에서 섞는다). */
export function blendPalette(w: Weights, out: Palette): Palette {
  for (const key of COLOR_KEYS) {
    acc.r = acc.g = acc.b = 0;
    for (let t = 0; t < THEMES.length; t++) {
      if (w.theme[t] <= 0) continue;
      for (let z = 0; z < ZONES.length; z++) {
        const k = w.theme[t] * w.zone[z];
        if (k <= 0) continue;
        ca.setHex(TABLE[THEMES[t]][ZONES[z]][key]);
        acc.r += ca.r * k; acc.g += ca.g * k; acc.b += ca.b * k;
      }
    }
    out[key] = ca.setRGB(acc.r, acc.g, acc.b).getHex();
  }
  for (const key of NUM_KEYS) {
    let v = 0;
    for (let t = 0; t < THEMES.length; t++) {
      for (let z = 0; z < ZONES.length; z++) v += w.theme[t] * w.zone[z] * TABLE[THEMES[t]][ZONES[z]][key];
    }
    out[key] = v;
  }
  return out;
}

/** 마왕이 사라진 뒤의 새벽 */
const DAWN: Palette = {
  skyTop: 0x6fb4ea, horizon: 0xffd9a8, ground: 0x8f7d72, road: 0xa98f78, hazeMax: .74, hazeScale: 2400,
  hemiSky: 0xfff0dc, hemiGround: 0xb98aa0, hemi: 1.75, sun: 0xffe2b0, sunI: 2.05,
};
/** 색과 빛을 k만큼 새벽 쪽으로 옮긴다. */
export function dawnPalette(p: Palette, k: number): void {
  for (const key of COLOR_KEYS) p[key] = ca.setHex(p[key]).lerp(cb.setHex(DAWN[key]), k).getHex();
  for (const key of NUM_KEYS) p[key] += (DAWN[key] - p[key]) * k;
}

/** 하늘 높이 오르면 지역의 안개를 벗어나 맑게 갠다: k 0 땅 … 1 구름 위 */
export function skyPalette(p: Palette, k: number): void {
  const clear = TABLE.default.meadow;
  for (const key of COLOR_KEYS) if (key !== 'ground' && key !== 'road') p[key] = ca.setHex(p[key]).lerp(cb.setHex(clear[key]), k).getHex();
  for (const key of NUM_KEYS) p[key] += (clear[key] - p[key]) * k;
}

export function newPalette(): Palette {
  return { ...BASE.yard };
}

// ── 결정적 해시 ───────────────────────────────────────────────────

/** 정수 칸 (cx, cy)와 층·순번 k에서 0..1 난수. 같은 자리에는 늘 같은 것이 놓인다. */
export function hash2(cx: number, cy: number, layer: number, k: number): number {
  let h = Math.imul(cx | 0, 0x85ebca77) ^ Math.imul(cy | 0, 0xc2b2ae3d) ^ Math.imul(layer | 0, 0x27d4eb2f) ^ Math.imul(k | 0, 0x165667b1);
  h ^= 0x9e3779b9;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** 가중치(각 항목의 두 번째 값)에 따라 항목 하나를 고른다(r은 0..1 난수). */
export function pickWeighted<E extends readonly [unknown, number, ...unknown[]]>(table: readonly E[], r: number): E {
  let total = 0;
  for (const e of table) total += e[1];
  let a = r * total;
  for (const e of table) {
    a -= e[1];
    if (a <= 0) return e;
  }
  return table[table.length - 1];
}
