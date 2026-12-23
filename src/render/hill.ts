// 용의 둥지가 있는 산. 낮게 날아온 공격은 산속을 뚫지 않고 비탈을 타고 올라 꼭대기에 닿는다.
// 화면에서만 솟는다. 맞는 판정은 그대로 땅 위의 거리로 한다.
import { GAME_DATA } from '../sim/data';
import { toWorld } from '../sim/field';
import { projectileHeight } from '../sim/projectiles';
import type { Projectile } from '../sim/types';

const HOME = GAME_DATA.wonders.find((w) => w.id === 'dragon')!;
/** 산의 크기 배율(wonders.ts), 잘린 봉우리의 높이와 반지름(m) */
export const NEST_SIZE = 1.1, NEST = 156 * NEST_SIZE, NEST_TOP = 255 * NEST_SIZE;
/** 봉우리 위를 스치는 높이, 다 오른 자리와 오르기 시작하는 자리(둥지에서 m) */
const CREST = NEST + 34, RIM = NEST_TOP + 40, SKIRT = 1250;

/** (wx, wy) 위를 낮게 지나는 공격이 산을 넘으려고 솟는 높이(m). 산에서 멀면 0 */
export function hillLift(wx: number, wy: number): number {
  const k = (SKIRT - Math.hypot(wx - HOME.x, wy - HOME.y)) / (SKIRT - RIM);
  return k <= 0 ? 0 : k >= 1 ? CREST : CREST * k * k * (3 - 2 * k);
}

type Path = Pick<Projectile, 'h0' | 'slope' | 'ox' | 'oy' | 'bearing'> & { x?: number };
const liftAt = (p: Path, d: number): number => { const w = toWorld(d, p.x ?? 0, p.ox, p.oy, p.bearing); return hillLift(w.wx, w.wy); };

/** 화면에 그리는 공격의 높이(m). 하늘로 쏘아 올린 공격은 산을 신경 쓰지 않는다. */
export function flightHeight(p: Path, d: number): number {
  return projectileHeight(p, d) + (p.slope > 0 ? 0 : liftAt(p, d));
}

/** 화면에 그리는 공격이 d에서 솟는 기울기 */
export function flightSlope(p: Path, d: number): number {
  return p.slope > 0 ? p.slope : p.slope + (liftAt(p, d + 4) - liftAt(p, d - 4)) / 8;
}
