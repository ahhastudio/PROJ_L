import { Rng } from './rng';
import type { GameData, Monster } from './types';

const SAFE_ZONE = 15;          // 집 앞 몬스터 없는 구간(m)
const GROUP_MIN = 3;
const GROUP_MAX = 7;
const GROUP_D_SPREAD = 4;      // 무리 구성원의 d 퍼짐(m)
const GROUP_X_SPREAD = 1.5;    // 무리 구성원의 x 퍼짐(m)

export function monsterHp(type: string, d: number, data: GameData): number {
  const b = data.balance;
  return b.baseHp * data.monsters[type].hpMult * Math.exp(b.hpGrowthPerMeter * d);
}

export function monsterGold(type: string, d: number, data: GameData): number {
  const b = data.balance;
  return b.baseGold * data.monsters[type].goldMult * Math.exp(b.hpGrowthPerMeter * d * b.goldExponent);
}

function make(type: string, d: number, x: number, data: GameData): Monster {
  const def = data.monsters[type];
  const hp = monsterHp(type, d, data);
  return {
    id: 0, type, d, x, hp, maxHp: hp, gold: monsterGold(type, d, data),
    radius: def.radius, undead: def.undead, blocksRoad: def.blocksRoad, alive: true, burned: false,
  };
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

export function generateMonsters(seed: number, data: GameData): Monster[] {
  const rng = new Rng(seed);
  const half = data.balance.roadHalf;
  const list: Monster[] = [];

  for (const z of data.zones.zones) {
    const lo = Math.max(z.from, SAFE_ZONE);
    const hi = z.to - 1e-6;    // 구간 경계는 다음 구간 몫
    let left = Math.round(z.density * (z.to - z.from) / 100);
    while (left > 0) {
      const size = Math.min(left, rng.int(GROUP_MIN, GROUP_MAX));
      const cd = rng.range(lo, hi);
      const cx = rng.range(-half + 1, half - 1);
      for (let i = 0; i < size; i++) {
        const type = z.types[rng.int(0, z.types.length - 1)];
        const d = clamp(cd + rng.range(-GROUP_D_SPREAD, GROUP_D_SPREAD), lo, hi);
        const x = clamp(cx + rng.range(-GROUP_X_SPREAD, GROUP_X_SPREAD), -half, half);
        list.push(make(type, d, x, data));
      }
      left -= size;
    }
  }
  for (const d of data.zones.gatekeepers) list.push(make('gatekeeper', d, 0, data));
  list.push(make('barrier', data.zones.barrierAt, 0, data));
  list.push(make('demonLord', data.zones.demonLordAt, 0, data));

  list.sort((a, b) => a.d - b.d);
  list.forEach((m, i) => { m.id = i; });
  return list;
}
