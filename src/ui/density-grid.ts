import { BEARINGS, RINGS, WORLD_TOTAL } from '../sim/population';

/** 칸 너비(호의 길이)가 고리 두께와 비슷해지도록 묶을 방위 칸 수. 안쪽 고리일수록 많이 묶는다. */
export function groupOf(ring: number): number {
  return Math.max(1, Math.min(BEARINGS, Math.round(19.1 / (ring + .5))));
}

/**
 * 히트맵 색 단계: 0은 빈 칸, 1~5는 같은 면적당 마릿수(성김 → 빽빽함).
 * 3°×200m 칸은 집 가까이에서 폭이 몇 m밖에 안 되어 무리 하나로 색이 튄다. 안쪽 고리는 이웃 칸을 묶어 평균을 쓴다.
 */
export function densityLevels(bins: ArrayLike<number>): Uint8Array {
  const out = new Uint8Array(BEARINGS * RINGS);
  for (let i = 0; i < RINGS; i++) {
    const g = groupOf(i), expected = (2 * i + 1) * WORLD_TOTAL / (BEARINGS * RINGS ** 2);
    for (let a0 = 0; a0 < BEARINGS; a0 += g) {
      const a1 = Math.min(BEARINGS, a0 + g);
      let n = 0;
      for (let a = a0; a < a1; a++) n += bins[i * BEARINGS + a];
      if (!n) continue;
      const k = n / (a1 - a0) / expected;
      const level = k > 1.45 ? 5 : k > 1.15 ? 4 : k > .85 ? 3 : k > .52 ? 2 : 1;
      out.fill(level, i * BEARINGS + a0, i * BEARINGS + a1);
    }
  }
  return out;
}
