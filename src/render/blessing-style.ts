import type { NodeDef } from '../sim/types';

// 공격력 1, 속도 2, 범위 4. 기본 능력치에 붙어 있는 배율과 구매한 강화는 구별한다.
export const COLORS = ['#eeeaff', '#ff2343', '#1676ff', '#ab49ff', '#20df57', '#ff7224', '#00e4dc', '#ffc01b'];
export const BRANCHES = ['bless.power', 'bless.speed', 'bless.range'];

export function blessingStyle(nodes: readonly NodeDef[], levels: Record<string, number>) {
  let mask = 0, learned = 0, capacity = 0;
  for (const n of nodes) {
    if (n.branch !== 'priest') continue;
    for (const effect of n.effects) {
      const branch = BRANCHES.indexOf(effect.stat);
      if (branch < 0) continue;
      const lv = Math.min(n.maxLevel, Math.max(0, levels[n.id] ?? 0));
      if (lv > 0) mask |= 1 << branch;
      learned += lv;
      capacity += n.maxLevel;
    }
  }
  const channels = mask ? [1,2,4].filter(bit => mask & bit) : [0];
  return { mask, channels, color: COLORS[mask], strength: Math.sqrt(learned / Math.max(1, capacity)) };
}
