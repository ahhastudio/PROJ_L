// 동료들이 마당에서 제멋대로 노는 자리(순수 계산): 한 자리에 눕거나 서 있다가 어슬렁어슬렁 다른 자리로 간다.
import type { ClassId } from '../sim/types';

export interface RoamSpot { x: number; y: number; /** 바라보는 방위 */ facing: number; act: 'rest' | 'idle'; /** 머무는 시간(초) */ seconds: number; }

const DEG = Math.PI / 180;
/** 집에서 방위 deg 쪽 r m. out이면 바깥(소품)을, 아니면 집 쪽을 본다. */
function spot(r: number, deg: number, act: RoamSpot['act'], seconds: number, out: boolean): RoamSpot {
  const b = deg * DEG;
  return { x: r * Math.sin(b), y: r * Math.cos(b), facing: out ? b : b + Math.PI, act, seconds };
}

/** 소품 배치(yard.ts)에 맞춘 자리. */
export const ROAM_SPOTS: readonly RoamSpot[] = [
  spot(8.4, 36, 'rest', 16, true),      // 벤치 앞
  spot(9.2, 55, 'rest', 18, false),     // 나무 그늘
  spot(7.7, 68, 'idle', 6, false),      // 나무통 옆
  spot(8.0, 110, 'rest', 14, true),     // 동쪽 풀밭
  spot(7.2, 138, 'idle', 8, true),      // 텃밭 구경
  spot(9.4, 168, 'idle', 6, true),      // 우물
  spot(8.6, 208, 'idle', 8, true),      // 빨래
  spot(9.2, 246, 'rest', 16, false),    // 장작더미
  spot(8.2, 278, 'rest', 18, true),     // 서쪽 풀밭
  spot(8.8, 312, 'rest', 18, true),     // 해먹
  spot(9.8, 340, 'idle', 6, true),      // 울타리 너머 구경
  spot(6.6, 18, 'rest', 14, true),      // 현관 앞
];

const START: Record<ClassId, number> = { sword: 11, archer: 9, mage: 1, priest: 7 };
/** 주인공에게서 이만큼(m)은 떨어진 자리만 고른다. */
const CLEAR = 3.5;

export class Roam {
  private readonly at: Record<ClassId, { i: number; left: number }>;

  constructor(private readonly rand: () => number = Math.random) {
    const one = (c: ClassId) => ({ i: START[c], left: this.stay(START[c]) });
    this.at = { sword: one('sword'), archer: one('archer'), mage: one('mage'), priest: one('priest') };
  }

  spot(cls: ClassId): RoamSpot { return ROAM_SPOTS[this.at[cls].i]; }

  /** arrived: 그 자리에 와 있는가(와 있는 동안만 머무는 시간이 간다). hero: 주인공의 자리. */
  step(cls: ClassId, arrived: boolean, dt: number, hero: { x: number; y: number }): void {
    const me = this.at[cls];
    if (!arrived || (me.left -= dt) > 0) return;
    const taken = new Set(Object.values(this.at).map((a) => a.i));
    const free = ROAM_SPOTS.map((_, i) => i).filter((i) =>
      !taken.has(i) && Math.hypot(ROAM_SPOTS[i].x - hero.x, ROAM_SPOTS[i].y - hero.y) > CLEAR);
    if (free.length > 0) me.i = free[Math.min(free.length - 1, Math.floor(this.rand() * free.length))];
    me.left = this.stay(me.i);
  }

  private stay(i: number): number { return ROAM_SPOTS[i].seconds * (0.7 + this.rand() * 0.6); }
}
