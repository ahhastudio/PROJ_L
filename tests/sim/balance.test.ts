import { beforeAll, describe, expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { spectacleExtraSeconds } from '../../src/spectacle';
import { newProgress } from '../../src/sim/progress';
import { RunSim } from '../../src/sim/run';
import { corridorMonsters } from '../../src/sim/field';
import { computeStats } from '../../src/sim/stats';
import { playRun } from '../../tools/balance-bot';
import { YardPlay } from '../../tools/yard-play';

// 봇 한 판(씨앗 하나)에 10분쯤 걸려 평소에는 건너뛴다. BALANCE=1 npx vitest run tests/sim/balance.test.ts 로 돌린다.
const SLOW = !process.env.BALANCE;
const LONG = 1_800_000;

describe('playRun', () => {
  it('몬스터 창을 써도 전체 목록으로 돌린 RunSim과 결과가 같다', () => {
    const data = GAME_DATA;
    const p = newProgress();
    for (const n of data.nodes) p.levels[n.id] = Math.round(n.maxLevel * 0.8);
    const stats = computeStats(p, data);
    expect(stats.active).toContain('priest');
    const launch = { ox: 0, oy: 0, bearing: 0, chargeRatio: 1, pitch: 0 };
    const fast = playRun(data, stats, corridorMonsters(7, 0, 0, 0, data, p), launch);
    const sim = new RunSim(data, stats, corridorMonsters(7, 0, 0, 0, data, p), launch);
    while (!sim.finished) sim.step(1 / data.balance.simHz);
    expect(fast.result).toEqual(sim.result());
  }, 60_000);
});

// 메뉴 체류와 습격을 포함한다. 한 번의 빠른 진행이나 지연에 맞춰 가격을 바꾸지 않도록 중앙값을 쓴다.
describe.skipIf(SLOW)('새 게임부터 마왕 첫 처치까지 혼합 플레이', () => {
  const seeds = [1, 2, 3];
  const plays: YardPlay[] = [];
  const timelines: { distance: number; cleared: number }[][] = [];
  beforeAll(() => {
    for (const seed of seeds) {
      const timeline: { distance: number; cleared: number }[] = [];
      timelines.push(timeline);
      plays.push(new YardPlay(GAME_DATA, seed, {
        style: 'mixed', priority: true, quickRaids: false, frame: 0.25, maxMinutes: 240,
        onFrame: play => {
          if (play.minutes >= timeline.length * 10) {
            timeline.push({ distance: play.p.bestDistance, cleared: play.p.regionsCleared.length });
          }
        },
      }).run());
    }
  }, LONG * seeds.length);

  it('세 판 모두 완주하고 마왕 첫 처치 중앙값이 3시간 안팎이다', () => {
    for (const play of plays) {
      expect(play.done).toBe(true);
      expect(play.milestones.demonLord).toBeGreaterThan(play.milestones.beastsMax);
      expect(Math.abs(play.summary().gold.auditError)).toBeLessThan(0.01);
    }
    const median = plays.map(p => p.minutes).sort((a, b) => a - b)[1];
    expect(median).toBeGreaterThanOrEqual(165);
    expect(median).toBeLessThanOrEqual(195);
  });

  it('마왕성 도달 전에는 최고 거리와 구역 돌파가 동시에 40분 넘게 멈추지 않는다', () => {
    for (const timeline of timelines) {
      let flat = 0;
      for (let i = 1; i < timeline.length && timeline[i].distance < GAME_DATA.balance.roadLength; i++) {
        // 같은 거리의 황무지도 북·동·서에서 각각 돌파한다.
        const prev = timeline[i - 1], now = timeline[i];
        flat = now.distance > prev.distance || now.cleared > prev.cleared ? 0 : flat + 10;
        expect(flat, `${i * 10}분`).toBeLessThanOrEqual(40);
      }
    }
  });

  it('첫 습격에 궁수와 함께 패배하고 강화 후에는 일반 습격을 막는다', () => {
    for (const play of plays) {
      const raid = play.events.find(e => e.type === 'raid')!;
      expect(raid.quick).toBe(false);
      expect(play.milestones.join_archer * 60).toBeLessThan(raid.t - Number(raid.time));
      expect(raid.success).toBe(false);
      expect(play.p.raidsCleared).toBeGreaterThan(0);
    }
  });

  it('자동 발사와 영웅, 신수가 순차적으로 열린다', () => {
    for (const [key, min, max] of [
      ['firstPurchase', 0, 0.5], ['autoFireUnlock', 3, 5], ['join_archer', 5, 10],
      ['join_mage', 15, 25], ['join_priest', 30, 40], ['autoFullCharge', 40, 50], ['firstSpirit', 60, 80],
    ] as const) {
      const times = plays.map(p => p.milestones[key]);
      for (const t of times) expect(Number.isFinite(t), key).toBe(true);
      const median = times.sort((a, b) => a - b)[1];
      expect(median, key).toBeGreaterThanOrEqual(min);
      expect(median, key).toBeLessThanOrEqual(max);
    }
  });

  it('첫 발은 15~200m, 다섯 발 안에 첫 강화, 마왕을 잡기까지 아홉 구역을 돌파한다', () => {
    for (const play of plays) {
      const shots = play.events.filter(e => e.type === 'settle');
      expect(shots[0].distance).toBeGreaterThanOrEqual(15);
      expect(shots[0].distance).toBeLessThanOrEqual(200);
      const purchase = play.events.find(e => e.type === 'buy')!;
      expect(shots.filter(e => e.t <= purchase.t).length).toBeLessThanOrEqual(5);
      expect(play.p.regionsCleared).toHaveLength(9);
      const clears = shots.filter(e => Array.isArray(e.regions) && e.regions.length);
      expect(clears[0].t / 60).toBeLessThanOrEqual(25);
      expect(clears.at(-1)!.t / 60).toBeGreaterThanOrEqual(80);
    }
  });

  it('연출과 타격 정지를 포함해 직접 조준한 한 발이 30초를 넘지 않는다', () => {
    for (const play of plays) {
      let start = 0;
      for (const e of play.events) {
        if (e.type === 'tracked') start = e.t;
        if (e.type === 'settle' && !e.auto) {
          expect(e.t - start + spectacleExtraSeconds(GAME_DATA.balance.spectacle)).toBeLessThanOrEqual(30);
        }
      }
    }
  });
});
