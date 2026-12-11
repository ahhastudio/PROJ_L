// 합동기에 모인 파티의 대형(순수 계산): 좌우로 고르게 벌려 선다. 화면 가운데는 주인공이 아니라 대형의 한가운데다.
import type { ClassId } from './sim/types';

/** 옆 사람과의 간격(m)과 바깥 사람이 나서는 거리(m). */
const GAP = 1.55;
const STEP_OUT = 0.35;

/** 주인공 기준 자리: d 앞, x 오른쪽(m). */
export interface Spot { d: number; x: number; }

/** 주인공이 서는 번째: 셋이면 가운데, 둘·넷이면 가운데 왼쪽. */
const mainAt = (n: number): number => Math.floor((n - 1) / 2);

/** 동료(allies, 정해진 순서)가 설 자리. 왼쪽부터 채우고 주인공 자리는 비운다. */
export function formation(allies: readonly ClassId[]): Map<ClassId, Spot> {
  const n = allies.length + 1, m = mainAt(n);
  return new Map(allies.map((c, i) => {
    const at = i < m ? i : i + 1;
    const edge = Math.abs(at - (n - 1) / 2) > 1 ? STEP_OUT : 0;
    return [c, { d: edge, x: (at - m) * GAP }];
  }));
}

/** 대형 한가운데가 주인공에게서 오른쪽으로 벗어난 거리(m). */
export function formationCenter(count: number): number {
  return ((count - 1) / 2 - mainAt(count)) * GAP;
}
