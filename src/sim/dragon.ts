// 한 번에 못 잡은 용은 깨어나 둥지에서 집까지 곧장 날아온다. 오는 동안 맞은 상처는 그대로 남고, 닿으면 집을 태운다.
import type { DragonFlight, GameData, Monster } from './types';

/** 이륙해서 제 빠르기를 내기까지(초) */
const TAKEOFF = 4;

export interface DragonSpot { wx: number; wy: number; /** 집까지(m) */ r: number; /** 맞는 반지름(m) */ radius: number; /** 온 길의 몫 0..1 */ k: number; /** 남은 초 */ left: number }

/** 날아오는 용이 지금 있는 곳. 멀리서는 겨누기 쉽게 크게 맞는다. */
export function dragonAt(d: Pick<DragonFlight, 't'>, data: GameData): DragonSpot {
  const { seconds, hover, radius } = data.balance.dragon, home = data.wonders.find(w => w.id === 'dragon')!;
  const t = Math.max(0, Math.min(seconds, d.t)), far = Math.hypot(home.x, home.y);
  const k = (t < TAKEOFF ? t * t / (2 * TAKEOFF) : t - TAKEOFF / 2) / (seconds - TAKEOFF / 2);
  const r = far + (hover - far) * k;
  return { wx: home.x / far * r, wy: home.y / far * r, r, radius: radius[1] + (radius[0] - radius[1]) * k, k, left: seconds - t };
}

/** 마당과 공격 비행에서만 흐른다. */
export function tickDragon(p: { dragon?: DragonFlight }, dt: number, data: GameData): void {
  if (p.dragon && dt > 0) p.dragon.t = Math.min(data.balance.dragon.seconds, p.dragon.t + dt);
}

/** 집 앞까지 왔다. */
export function dragonArrived(p: { dragon?: DragonFlight }, data: GameData): boolean {
  return !!p.dragon && p.dragon.t >= data.balance.dragon.seconds;
}

/** 자는 용은 몸이 커서 한가운데가 아니라 집 쪽 앞면에서 맞는다. */
export function asleep(m: Monster, data: GameData): Monster {
  const k = 1 - data.balance.dragon.front / Math.hypot(m.wx, m.wy);
  return Object.assign(m, { wx: m.wx * k, wy: m.wy * k });
}

/** 둥지에 있던 용을 날아오는 자리와 남은 체력으로 옮긴다. */
export function airborne(m: Monster, flight: DragonFlight, data: GameData): Monster {
  const { wx, wy, radius } = dragonAt(flight, data);
  return Object.assign(m, { wx, wy, radius, hp: m.maxHp * flight.hp, awake: true as const });
}
