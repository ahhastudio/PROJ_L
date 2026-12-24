// 거인의 뼈에서 자던 큰 고양이. 검사의 풀차지에 깨면 거인의 대검을 물고 집으로 온다.
import type { ClassId, Launch, Monster } from './types';

/** 잠을 깨우는 공격: 검사가 혼자, 가득 모아, 직접 쏜 검기. 다른 공격은 뼈에서 멈출 뿐이다. */
export function wakesCat(launch: Launch, main: ClassId, union: boolean): boolean {
  return main === 'sword' && !union && !launch.auto && !launch.dash && launch.chargeRatio >= 1;
}

/** 거인의 뼈와 드워프 야영지는 부서지지 않는다. 아무리 센 공격도 여기서 멈춘다. */
export function napping(m: Monster): Monster {
  return Object.assign(m, { hp: 1e300, maxHp: 1e300, floor: 1e300 });
}
