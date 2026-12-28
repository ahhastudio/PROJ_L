// 외형만 달라진다. 충돌·이동과 공격 판정은 종마다 정해진 원래 치수를 쓴다.
import type { Monster } from '../sim/types';
import { hash2 } from './palettes';

export const EYE_COUNT = 6;
export interface MonsterBuild { readonly x: number; readonly y: number; readonly z: number; readonly eyes: number }
export const STANDARD_BUILD: MonsterBuild = { x: 1, y: 1, z: 1, eyes: 0 };
const ordinary = new Set(['goblin', 'orc', 'skeleton', 'golem', 'demon', 'knight', 'wolf', 'spider']);
const guests = new WeakMap<Monster, number>();
let nextGuest = 0;

function identity(m: Monster): number {
  // 들판에서 마당으로 넘어가면 key는 자리 번호로 바뀐다. worldId는 그대로다.
  if (m.worldId !== undefined) return m.worldId;
  if (m.visitor && m.key.startsWith('visitor:')) {
    // 개체군이 없는 모드에서도 같은 자리의 다음 손님은 다시 뽑는다.
    let id = guests.get(m);
    if (id === undefined) guests.set(m, id = --nextGuest);
    return id;
  }
  // 발사할 때 새로 매기는 id 대신, 칸을 다시 불러와도 같은 개체 키를 쓴다.
  let h = 0;
  for (let i = 0; i < m.key.length; i++) h = Math.imul(h, 31) + m.key.charCodeAt(i) | 0;
  return h;
}

export function monsterBuild(m: Monster): MonsterBuild {
  if (m.boss || m.blocksRoad || !ordinary.has(m.type) || m.key.startsWith('landmark:')) return STANDARD_BUILD;
  const id = identity(m);
  const height = .84 + .32 * hash2(id, 0, 91, 0);
  const width = .8 + .4 * hash2(id, 0, 91, 1);
  // 앞뒤 두께 변화는 작게 둬서 울타리에 닿는 창과 주먹의 거리를 지킨다.
  return { x: width, y: height, z: 1 + (width - 1) * .28, eyes: Math.floor(hash2(id, 0, 91, 2) * EYE_COUNT) };
}
