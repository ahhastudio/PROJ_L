import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { spectacleExtraSeconds } from '../../src/spectacle';
import { newProgress } from '../../src/sim/progress';
import { RunSim } from '../../src/sim/run';
import { corridorMonsters } from '../../src/sim/field';
import { computeStats } from '../../src/sim/stats';
import { playRun, simulatePlaythrough } from '../../tools/balance-bot';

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

const SEEDS = [1, 2, 3];
const results = new Map<number, ReturnType<typeof simulatePlaythrough>>();
const play = (seed: number) => {
  if (!results.has(seed)) results.set(seed, simulatePlaythrough(GAME_DATA, seed));
  return results.get(seed)!;
};

// 목표: 완주 2시간 안팎(스팀 환불 기준), 초반은 빠르게, 구역은 판 전체에 고르게
describe.skipIf(SLOW).each(SEEDS)('밸런스 봇 씨앗 %i', (seed) => {
  it('마왕을 110~180분에 처치한다', () => {
    const r = play(seed);
    expect(r.defeated).toBe(true);
    expect(r.minutes).toBeGreaterThanOrEqual(110);
    expect(r.minutes).toBeLessThanOrEqual(180);
  }, LONG);

  it('해금 시각: 궁수 2~6분, 마법사 12~30분, 성직자 30~60분', () => {
    const u = play(seed).unlockMinutes;
    expect(u.archer).toBeGreaterThanOrEqual(2);
    expect(u.archer).toBeLessThanOrEqual(6);
    expect(u.mage).toBeGreaterThanOrEqual(12);
    expect(u.mage).toBeLessThanOrEqual(30);
    expect(u.priest).toBeGreaterThanOrEqual(30);
    expect(u.priest).toBeLessThanOrEqual(60);
  }, LONG);

  it('첫 판 거리 15~200m, 처음 다섯 판 안에 노드 구매', () => {
    const r = play(seed);
    expect(r.firstRunDistance).toBeGreaterThanOrEqual(15);
    expect(r.firstRunDistance).toBeLessThanOrEqual(200);
    expect(r.firstPurchaseRun).toBeGreaterThanOrEqual(1);
    expect(r.firstPurchaseRun).toBeLessThanOrEqual(5);
  }, LONG);

  it('구역 9곳을 모두 깨고, 첫 구역은 20분 안, 마지막 구역은 80분 뒤', () => {
    const rc = play(seed).regionClears;
    expect(rc).toHaveLength(9);
    expect(rc[0].minute).toBeLessThanOrEqual(20);
    expect(rc[rc.length - 1].minute).toBeGreaterThanOrEqual(80);
  }, LONG);

  it('최고 거리가 40분 넘게 멈추지 않는다(10분 간격 기록)', () => {
    const t = play(seed).timeline;
    let flat = 0;
    for (let i = 1; i < t.length; i++) {
      if (t[i].best >= GAME_DATA.balance.roadLength) break;
      flat = t[i].best > t[i - 1].best ? 0 : flat + (t[i].minute - t[i - 1].minute);
      expect(flat, `${t[i].minute}분`).toBeLessThanOrEqual(40);
    }
  }, LONG);

  it('어떤 판도 실제 시간 30초를 넘지 않는다(연출이 더할 수 있는 최악 — 컷인 최대 + 멈춤 예산 — 을 더해도)', () => {
    expect(play(seed).maxRunSeconds + spectacleExtraSeconds(GAME_DATA.balance.spectacle)).toBeLessThanOrEqual(30);
  }, LONG);
});
