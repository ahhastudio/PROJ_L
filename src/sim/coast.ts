// 세상의 끝: 집을 둘러싼 섬의 바닷가. 땅·바다·소품·고양이의 발길이 모두 같은 물가를 쓴다.

/** 바다가 시작하는 평균 거리(m). 몬스터가 사는 10km와 그 너머 모래톱까지는 늘 땅이다. */
const SHORE = 10140;
/** 마왕성이 선 북쪽 곶: 바다로 내민 길이(m)와 반폭(라디안) */
const CAPE = 380, CAPE_HALF = .058;
/** 모래톱의 폭(m) */
export const BEACH = 46;

/** 방위(라디안, 0 = 북)에서 물가까지의 거리(m). 만과 곶이 들쭉날쭉하다. */
export function coastRadius(bearing: number): number {
  const b = Math.atan2(Math.sin(bearing), Math.cos(bearing));
  return SHORE + 38 * Math.sin(7 * b + 1) + 24 * Math.sin(17 * b + 2) + 15 * Math.sin(43 * b + 4) + 10 * Math.sin(101 * b + 3)
    + CAPE * Math.exp(-((b / CAPE_HALF) ** 4));
}

/** 물가에서 바다 쪽으로 나간 거리(m). 땅 위면 음수. */
export function offshore(wx: number, wy: number): number {
  return Math.hypot(wx, wy) - coastRadius(Math.atan2(wx, wy));
}
