import { expect, it } from 'vitest';
import { reportAmount, reportTotal, tapeStep, type RunReport } from '../../src/ui/result';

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

it('줄자의 숫자는 어느 거리에서나 서너 개에서 일고여덟 개 사이다', () => {
  for (let m = 60; m < 20_000; m *= 1.07) {
    const n = Math.floor(m / tapeStep(m));
    expect(n, String(m)).toBeGreaterThanOrEqual(3);
    expect(n, String(m)).toBeLessThanOrEqual(8);
  }
  expect(tapeStep(4600)).toBe(1000);
});
