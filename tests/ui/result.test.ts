import { expect, it } from 'vitest';
import { reportAmount, reportTotal, type RunReport } from '../../src/ui/result';

it('결산에는 한 발의 획득 금액과 이번에 늘어난 보너스만 한 번씩 포함된다', () => {
  const report: RunReport = {
    previous: 50, distance: 2148, loot: 3817.75, bestBonus: 826, regionBonus: 286,
    kills: 3720, regions: ['Meadow', 'Forest'], heroes: ['sword'],
  };
  expect(reportTotal(report)).toBe(4929.75);
  expect(reportAmount(reportTotal(report))).toBe('4,929');
  expect(reportAmount(report.kills)).toBe('3,720');
  expect(reportAmount(reportTotal({...report, bestBonus: 0, regionBonus: 0}))).toBe('3,817');
});
