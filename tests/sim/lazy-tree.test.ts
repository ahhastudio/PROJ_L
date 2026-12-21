import { describe, expect, it } from 'vitest';
import { GameFlow } from '../../src/game-flow';
import { GAME_DATA as data } from '../../src/sim/data';
import { newProgress } from '../../src/sim/progress';
import { Rng } from '../../src/sim/rng';
import { computeStats } from '../../src/sim/stats';
import { YardVisitors } from '../../src/sim/yard-visitors';

const idle = { charging: false, firePressed: false, fireReleased: false, fireCancelled: false };

describe('게으름 가지: 자동 풀차지와 잠결 조준', () => {
  it('깊은 잠 단계마다 자동 발사 차지가 70% → 80% → 90% → 100%로 오른다', () => {
    const ratios = [0, 1, 2, 3].map(level => {
      const p = newProgress();
      p.levels = { lazy_autofire: 1, lazy_snooze: 1, ...(level ? { lazy_deepnap: level } : {}) };
      const stats = computeStats(p, data);
      const flow = new GameFlow(data.balance, new Rng(1));
      flow.mode = 'yard';
      let shot = null;
      for (let i = 0; i < 200 && !shot; i++) shot = flow.yardFrame(idle, .05, 0, stats, true, false, 0, stats.autoFireDelay, stats.autoCharge);
      expect(shot?.auto).toBe(true);
      return shot!.chargeRatio;
    });
    ratios.forEach((r, i) => expect(r).toBeCloseTo(.7 + i * .1));
    expect(computeStats(newProgress(), data).autoAim).toBe(false);
  });

  it('조준선에 무리가 있으면 그대로 쏘고, 빈 곳을 겨누면 가장 큰 무리 쪽으로 돌린다', () => {
    const v = new YardVisitors(data);
    // 새 게임은 집 앞이 비어 있으니 손님이 모일 때까지 기다린다
    for (let i = 0; i < 1800; i++) v.step(.05, 0, 11.5, 0, false, false);
    expect(v.aimFor(0, 11.5, 0)).toBeUndefined();
    const turned = v.aimFor(0, 11.5, Math.PI * .9);
    expect(turned).toBeDefined();
    // 돌린 방향에는 맞을 무리가 있다.
    expect(v.aimFor(0, 11.5, turned!)).toBeUndefined();
  });
});
