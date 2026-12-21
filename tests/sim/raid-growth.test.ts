import { describe, expect, it } from 'vitest';
import { GAME_DATA as data } from '../../src/sim/data';
import { floodSetup, FLOOD_HZ } from '../../src/sim/flood';
import { ownedInstances } from '../../src/sim/instances';
import { Population } from '../../src/sim/population';
import { newProgress } from '../../src/sim/progress';
import { RaidSim } from '../../src/sim/raid';
import { computeStats } from '../../src/sim/stats';
import type { RaidLayout } from '../../src/sim/types';

// 새 저장 혼합 플레이에서 첫 두 습격 직전에 구입한 노드. 같은 무리를 상대로 배치만 바꾼다.
const opening = {
  sword_root: 1, common_charge: 1, common_aim: 1, lazy_autofire: 1, common_gold: 1,
  archer_unlock: 1, archer_power: 1, common_flight: 1,
};
const withMage = {
  ...opening, sword_root: 5, common_charge: 4, common_aim: 3, common_gold: 4,
  archer_power: 5, common_flight: 4, sword_edge: 3, archer_fletch: 3, sword_wide: 4,
  common_swift: 3, common_bounty: 3, sword_center: 2, lazy_snooze: 2, sword_draw: 2,
  archer_heavy: 2, archer_crit: 1, lazy_deepnap: 1, common_calm: 1, archer_wide: 1,
  mage_unlock: 1, mage_power: 5, mage_heavy: 2, archer_overcharge: 1, archer_keep: 1,
};
const cross: RaidLayout = { sword: [-13, 12, 1.05], archer: [13, 12, -1.05], mage: [0, 18, 0] };
const full = Object.fromEntries(data.nodes.map(n => [n.id, n.maxLevel]));

function defend(map: string, levels: Record<string, number>, layout: RaidLayout, index = 0) {
  const stats = computeStats({ ...newProgress(), levels }, data);
  const { bearing } = floodSetup(null, map);
  const sim = new RaidSim(data, index, 4, null, undefined, new Population(data), { map, bearing });
  sim.equip([...stats.active, ...ownedInstances(stats.items)], stats.items!);
  sim.applyLayout(layout);
  while (sim.outcome === 'ongoing' && sim.time < 120) sim.step(stats, 1 / FLOOD_HZ);
  return sim;
}

describe('일반 습격의 성장과 배치', () => {
  it('초반 두 영웅은 교차 사격으로도 첫 무리에 밀린다', () => {
    const sim = defend('pine_fork', opening, cross);
    expect(sim.outcome).toBe('fail');
    expect(sim.result().kills).toBeGreaterThan(0);
  }, 30_000);

  const layouts: [string, RaidLayout][] = [
    ['pine_fork', cross],
    ['maple_stream', cross],
    ['maple_moat', { sword: [-14, 11, -0.77], archer: [14, 11, 0.77], mage: [0, 18, 0] }],
    ['maple_horseshoe', { sword: [-16, 9, -1.44], archer: [0, 18, 0], mage: [16, 9, 1.44] }],
    // 설원 광장에서는 검사 기본 위치에서 왼쪽 진입로로 방향만 돌린다.
    ['snow_plaza', { sword: [6.43, 25.19, -0.71] }],
  ];
  it.each(layouts)('%s에서 마법사 합류 후 같은 무리를 배치로 막을 수 있다', (map, layout) => {
    expect(defend(map, withMage, {}).outcome).toBe('fail');
    const sim = defend(map, withMage, layout);
    expect(sim.layout()).toMatchObject(layout);
    expect(sim.outcome).toBe('success');
    expect(sim.house).toBeGreaterThan(0);
  }, 60_000);

  it('풀 강화는 기본 배치로도 후반 무리를 여유 있게 막는다', () => {
    const sim = defend('pine_fork', full, {}, data.balance.raid.difficulty.length - 1);
    expect(sim.outcome).toBe('success');
    expect(sim.house).toBeGreaterThan(0.75);
  }, 60_000);
});
