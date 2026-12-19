import type { UnionSpec } from './types';

/** 발사체와 주변 대상 탐색이 같은 배율을 쓴다. 원본 조합은 다른 발사에서도 공유한다. */
export function sizedUnion(spec: UnionSpec, size = 1): UnionSpec {
  if (size === 1) return spec;
  const pulse = spec.move?.pulse;
  return {
    ...spec, halfWidth: spec.halfWidth * size, blastRadius: spec.blastRadius * size,
    move: pulse ? { ...spec.move, pulse: { ...pulse, radius: pulse.radius * size } } : spec.move,
  };
}

/** 합동기가 제 자리에서 몬스터를 건드릴 수 있는 가장 먼 거리(m): 커진 폭·폭발과 흩어진 터짐까지. */
export function unionReach(spec: UnionSpec): number {
  const grow = 1 + (spec.move?.grow?.max ?? 0), pulse = spec.move?.pulse;
  return Math.max(spec.halfWidth * grow, spec.blastRadius * grow,
    pulse ? Math.max(pulse.spread ?? 0, pulse.seek ?? 0) + pulse.radius * grow + (pulse.spread ? pulse.every : 0) : 0);
}

/** 흩어진 터짐의 자리 -1..1: 같은 번호면 언제나 같다. */
export function scatter(index: number, j: number): number {
  const v = Math.sin((index + 1) * 12.9898 + (j + 1) * 78.233) * 43758.5453;
  return (v - Math.floor(v)) * 2 - 1;
}
