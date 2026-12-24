// 거인의 뼈에서 자던 큰 고양이. 맞으면 깨어 집으로 따라오고, 가득 모아 쏜 공격을 몇 번 쫓아다닌 뒤 대검을 물어다 준다.
import type { ClassId, Launch, Monster, Progress } from './types';

/** 이만큼 쫓아다니면 대검을 가져온다 */
export const CAT_CHASES = 5;
/** chases: 끝까지 쫓아간 공격 수 */
export interface GiantCat { chases: number }

/** 집고양이는 쫓을 만한 공격 이만큼에 한 번 커져서 나간다 */
export const HOUSE_CAT_EVERY = 3;

/** 가득 모아 땅으로 쏜 공격만 쫓는다. 하늘로 솟거나 덜 모은 공격은 보기만 한다. */
export function catChases(p: Pick<Progress, 'giantCat' | 'cat'>, launch: Launch): boolean {
  return !!(p.giantCat || p.cat) && !launch.auto && !launch.sky && !launch.dash && launch.chargeRatio >= 1;
}

/** 잠을 깨우는 공격: 검사가 혼자, 가득 모아, 직접 쏜 검기. 다른 공격은 뼈에서 멈출 뿐이다. */
export function wakesCat(launch: Launch, main: ClassId, union: boolean): boolean {
  return main === 'sword' && !union && !launch.auto && !launch.dash && launch.chargeRatio >= 1;
}

/** 거인의 뼈와 드워프 야영지는 부서지지 않는다. 아무리 센 공격도 여기서 멈춘다. */
export function napping(m: Monster): Monster {
  return Object.assign(m, { hp: 1e300, maxHp: 1e300, floor: 1e300 });
}

export function readGiantCat(value: unknown): GiantCat | undefined {
  if (!value || typeof value !== 'object') return;
  const { chases } = value as Partial<GiantCat>;
  return { chases: typeof chases === 'number' && Number.isInteger(chases) && chases > 0 ? Math.min(CAT_CHASES - 1, chases) : 0 };
}
