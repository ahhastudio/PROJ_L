// 기본은 일러스트 풍. 기존 잉크 보기와 잉크를 끈 경량 보기를 유지한다.
const query = typeof location === 'undefined' ? null : new URLSearchParams(location.search);
export const ILLUSTRATED = !!query && query.get('look') !== 'classic' && query.get('ink') !== '0';

/** 장식 전용 난수. 플레이 난수와 무관하게 같은 자리에 그린다. */
export function brushRandom(seed: number): () => number {
  return () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
}

// 직전 버전과 재질·형상을 같은 카메라에서 비교하기 위한 보기.
export const DETAILED = ILLUSTRATED && query?.get('look') !== 'illustrated';
