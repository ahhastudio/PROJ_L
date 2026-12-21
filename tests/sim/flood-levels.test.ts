import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { floodLevels } from '../../src/sim/flood';
import { ownedInstances } from '../../src/sim/instances';
import { newProgress } from '../../src/sim/progress';
import { computeStats } from '../../src/sim/stats';
import { CLASS_ORDER } from '../../src/sim/types';

const preview = (place: number, max = false) => computeStats({
  ...newProgress(), levels: floodLevels(GAME_DATA, place, max),
}, GAME_DATA);

describe('flood preview upgrades', () => {
  it('preserves the original preset and custom device levels', () => {
    expect(preview(0).active).toEqual(['sword']);
    expect(preview(1).active).toEqual(CLASS_ORDER);
    expect(ownedInstances(preview(1).items)).toHaveLength(5);
    expect(ownedInstances(preview(3).items)).toHaveLength(10);
    expect(preview(5).archer.raidBounce).toBe(1);
    expect(preview(5).device?.power).toBe(1);
  });

  it('maxes all four heroes and devices without upgrading the house defenses', () => {
    const stats = preview(1, true);
    const base = preview(1);
    expect(stats.active).toEqual(CLASS_ORDER);
    expect(stats.sword.raidShove).toBeGreaterThan(0);
    expect(stats.archer.raidBounce).toBe(5);
    expect(stats.mage.raidScorch).toBeGreaterThan(0);
    expect(stats.priest.raidJudgment).toBeGreaterThan(0);
    expect(stats.house.tower).toBeLessThan(base.house.tower);
    expect(stats.house.hp).toBe(base.house.hp);
    expect(stats.house.fence).toBe(base.house.fence);
    expect(ownedInstances(stats.items)).toHaveLength(15);
    expect(stats.device?.power).toBeGreaterThan(1);
    expect(stats.device?.pierce).toBe(3);
    expect(preview(0, true)).toEqual(stats);
  });
});
