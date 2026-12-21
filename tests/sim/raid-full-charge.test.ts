import { describe, expect, it } from 'vitest';
import { GAME_DATA as data } from '../../src/sim/data';
import { newProgress } from '../../src/sim/progress';
import { RaidSim } from '../../src/sim/raid';
import { RunSim } from '../../src/sim/run';
import { computeStats } from '../../src/sim/stats';
import type { ClassId } from '../../src/sim/types';

const DT = 1 / data.balance.simHz;
const PAIR: ClassId[] = ['sword', 'archer'];
const stats = computeStats({ ...newProgress(), levels: { archer_unlock: 1 } }, data);
const launch = (chargeRatio: number) => ({ ox: 0, oy: 0, bearing: 0, chargeRatio, pitch: 0 });

function inField(ratio: number, members: ClassId[]): number {
  const sim = new RunSim(data, stats, [], launch(ratio), members);
  for (let i = 0; i < 600 && !sim.projectiles.length; i++) sim.step(DT);
  return sim.projectiles[0].power;
}
function inRaid(ratio: number, members: ClassId[]): number {
  const sim = new RaidSim(data, 0, 3);
  sim.fire(stats, launch(ratio), members.length ? members : ['sword']);
  sim.step(stats, DT);
  return sim.projectiles.find((p) => p.cls === (members.length ? 'union' : stats.main))!.power;
}

describe('완충 보너스는 들판에서만', () => {
  for (const [name, members] of [['단독 발사', []], ['합동기', PAIR]] as [string, ClassId[]][]) {
    it(`${name}: 만충은 습격에서 P, 들판에서 P × fullChargeBonus`, () => {
      const p = inRaid(1, members);
      expect(p).toBeGreaterThan(0);
      expect(data.balance.fullChargeBonus).toBe(2);
      expect(inField(1, members)).toBeCloseTo(p * 2, 9);
    });
    it(`${name}: 비차지는 어디서나 같다`, () => {
      expect(inRaid(0, members)).toBeCloseTo(inField(0, members), 9);
    });
  }
});
