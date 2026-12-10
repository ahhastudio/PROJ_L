// 기술이 땅에 비추는 빛(순수 계산): 낮게 날수록 좁고 밝다.

const FADE_HEIGHT = 12;

/** height: 땅 위 높이(m) → 빛의 세기(0..1)와 크기 배율. */
export function groundLight(height: number): { strength: number; size: number } {
  const k = Math.min(1, Math.max(0, height / FADE_HEIGHT));
  return { strength: (1 - k) ** 2, size: 1 + k };
}
