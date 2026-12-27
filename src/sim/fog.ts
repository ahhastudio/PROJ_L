// 지도 안개: 집을 가운데 둔 방위(1°) × 거리(100m) 칸마다 밝혀졌는지를 기억한다.
// 기술이 날아간 길을 따라 띠 모양으로 밝혀지고, 저장에는 글자(base64)로 들어간다.
import type { GameData } from './types';

export const FOG_RING = 100;
export const FOG_BINS = 360;
/** 기술 하나가 길 좌우로 밝히는 폭(m). 밝힌 곳이 마물이 오는 길이 되므로 좁게 밝힌다 */
export const SHOT_REVEAL = 18;
/** 합동기가 밝히는 폭(m) */
export const UNION_REVEAL = 60;
/** 앞마당: 처음부터 보이는 반지름(m) */
export const YARD_SEEN = 100;
/** 집 앞 흙길: 처음부터 나 있는 길(m) */
export const FRONT_SEEN = 300;

const TAU = Math.PI * 2;
/** 선분 하나에 찍는 원의 최대 개수 */
const MAX_STAMPS = 2000;
const BIN = TAU / FOG_BINS;
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** 방위(라디안, 0 = 정북, 시계 방향)를 0..TAU로 */
const wrap = (a: number): number => ((a % TAU) + TAU) % TAU;

export class Fog {
  readonly rings: number;
  /** 밝혀질 때마다 1씩 오른다(그림을 다시 그릴 때를 안다) */
  version = 0;
  private readonly bits: Uint8Array;

  constructor(private readonly maxR: number) {
    this.rings = Math.ceil(maxR / FOG_RING);
    this.bits = new Uint8Array(Math.ceil((this.rings * FOG_BINS) / 8));
  }

  cell(ring: number, bin: number): boolean {
    if (ring < 0 || ring >= this.rings) return false;
    const i = ring * FOG_BINS + (((bin % FOG_BINS) + FOG_BINS) % FOG_BINS);
    return (this.bits[i >> 3] & (1 << (i & 7))) !== 0;
  }

  seen(wx: number, wy: number): boolean {
    const r = Math.hypot(wx, wy);
    const ring = Math.min(this.rings - 1, Math.floor(r / FOG_RING));
    return this.cell(ring, Math.floor(wrap(Math.atan2(wx, wy)) / BIN));
  }

  /** (wx, wy)를 가운데 둔 반지름 radius의 원 안 칸을 밝힌다. 새로 밝힌 칸이 있으면 true. */
  revealDisk(wx: number, wy: number, radius: number): boolean {
    const r = Math.hypot(wx, wy);
    const theta = Math.atan2(wx, wy);
    const lo = Math.max(0, Math.floor((r - radius) / FOG_RING));
    const hi = Math.min(this.rings - 1, Math.floor((r + radius) / FOG_RING));
    let changed = false;
    for (let ring = lo; ring <= hi; ring++) {
      // 이 고리에서 점에 가장 가까운 거리: 거기서 원이 가장 넓게 걸친다
      const rho = Math.min(Math.max(r, ring * FOG_RING), (ring + 1) * FOG_RING);
      let half: number;
      if (r < 1e-6 || rho < 1e-6) half = Math.PI;
      else {
        const c = (rho * rho + r * r - radius * radius) / (2 * rho * r);
        if (c > 1) continue;
        half = c <= -1 ? Math.PI : Math.acos(c);
      }
      if (half >= Math.PI - BIN) changed = this.fillRing(ring, 0, FOG_BINS - 1) || changed;
      else {
        const from = Math.floor(wrap(theta - half) / BIN);
        const to = Math.floor(wrap(theta + half) / BIN);
        const count = ((to - from + FOG_BINS) % FOG_BINS) + 1;
        changed = this.fillRing(ring, from, from + count - 1) || changed;
      }
    }
    if (changed) this.version++;
    return changed;
  }

  /** 선분을 따라 반지름의 절반 간격으로 원을 찍어 띠를 밝힌다. */
  revealSegment(x0: number, y0: number, x1: number, y1: number, radius: number): boolean {
    const len = Math.hypot(x1 - x0, y1 - y0);
    if (!Number.isFinite(len)) return false;
    // 지도 지름을 넘는 길은 없다: 찍는 횟수에 한도를 둔다
    const n = Math.min(MAX_STAMPS, Math.max(1, Math.ceil(len / (radius / 2))));
    let changed = false;
    for (let i = 0; i <= n; i++) changed = this.revealDisk(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, radius) || changed;
    return changed;
  }

  /** 방위 fromDeg..toDeg(시계 방향), 거리 minR..maxR의 부채꼴을 밝힌다. */
  revealSector(fromDeg: number, toDeg: number, minR: number, maxR: number): void {
    const from = Math.round(wrap(fromDeg * Math.PI / 180) / BIN);
    const count = Math.round(((toDeg - fromDeg) % 360 + 360) % 360 || 360);
    const lo = Math.max(0, Math.floor(minR / FOG_RING));
    const hi = Math.min(this.rings - 1, Math.ceil(maxR / FOG_RING) - 1);
    let changed = false;
    for (let ring = lo; ring <= hi; ring++) changed = this.fillRing(ring, from, from + count - 1) || changed;
    if (changed) this.version++;
  }

  encode(): string {
    let s = '';
    const b = this.bits;
    for (let i = 0; i < b.length; i += 3) {
      const n = (b[i] << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0);
      s += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + B64[(n >> 6) & 63] + B64[n & 63];
    }
    return s;
  }

  /** 길이나 글자가 맞지 않으면 null. */
  static decode(s: string, maxR: number): Fog | null {
    const f = new Fog(maxR);
    const b = f.bits;
    if (s.length !== Math.ceil(b.length / 3) * 4) return null;
    for (let i = 0, j = 0; i < s.length; i += 4, j += 3) {
      let n = 0;
      for (let k = 0; k < 4; k++) {
        const v = B64.indexOf(s[i + k]);
        if (v < 0) return null;
        n = (n << 6) | v;
      }
      b[j] = (n >> 16) & 255;
      if (j + 1 < b.length) b[j + 1] = (n >> 8) & 255;
      if (j + 2 < b.length) b[j + 2] = n & 255;
    }
    return f;
  }

  /** 한 고리의 from..to 칸(넘치면 감아 돈다)을 켠다. */
  private fillRing(ring: number, from: number, to: number): boolean {
    let changed = false;
    for (let k = from; k <= to; k++) {
      const i = ring * FOG_BINS + (((k % FOG_BINS) + FOG_BINS) % FOG_BINS);
      const m = 1 << (i & 7);
      if ((this.bits[i >> 3] & m) === 0) { this.bits[i >> 3] |= m; changed = true; }
    }
    return changed;
  }
}

/** 저장된 글자에서 안개를 읽는다(없거나 망가졌으면 빈 안개). 앞마당과 인간 왕국은 언제나 보인다. */
export function loadFog(s: string, data: GameData): Fog {
  const maxR = data.balance.roadLength;
  const f = (s ? Fog.decode(s, maxR) : null) ?? new Fog(maxR);
  f.revealSector(0, 360, 0, YARD_SEEN);
  f.revealSector(-3, 3, 0, FRONT_SEEN);
  for (const sec of data.sectors) if (sec.theme === 'kingdom') f.revealSector(sec.fromDeg, sec.toDeg, 0, maxR);
  return f;
}
