import { describe, expect, it } from 'vitest';
import { CompanionSim, companionGold, companions } from '../../src/sim/companions';
import { GAME_DATA as D } from '../../src/sim/data';
import { newProgress } from '../../src/sim/progress';
import { computeStats } from '../../src/sim/stats';
import type { ClassId, PartyStats, Progress } from '../../src/sim/types';

const ALL = { archer_unlock: 1, mage_unlock: 1, priest_unlock: 1 };
const stats = (over: Partial<Progress> = {}): PartyStats => computeStats({ ...newProgress(), levels: ALL, ...over }, D);
const I = D.balance.idle;

describe('companions', () => {
  it('고용했고 주인공이 아니고 정리 중이 아닌 직업', () => {
    expect(companions(stats())).toEqual(['archer', 'mage', 'priest']);
    expect(companions(stats({ main: 'mage' }))).toEqual(['sword', 'archer', 'priest']);
    expect(companions(stats({ cleanup: { classes: ['archer'], remaining: 10 } }))).toEqual(['mage', 'priest']);
    expect(companions(computeStats(newProgress(), D))).toEqual([]);
  });
});

describe('companionGold', () => {
  it('(위력 × 비차지 배율) ÷ 기준 거리의 체력 × 그 거리의 골드 × 골드 배율 × rate', () => {
    const s = { ...stats(), goldMult: 2 };
    const b = D.balance;
    const r = 1000;
    const hp = b.baseHp * Math.exp(b.hpGrowthPerMeter * r);
    const gold = b.baseGold * Math.exp(b.hpGrowthPerMeter * b.goldExponent * r);
    expect(companionGold('archer', s, r, D)).toBeCloseTo((s.archer.power * b.minChargeMult) / hp * gold * 2 * I.rate, 9);
  });

  it('직업마다 자기 위력을 쓰고, 업그레이드하면 는다', () => {
    const s = stats();
    const per = (c: ClassId) => companionGold(c, s, 500, D);
    expect(per('priest') / per('archer')).toBeCloseTo(s.priest.power / s.archer.power);
    expect(per('mage') / per('sword')).toBeCloseTo(s.mage.power / s.sword.power);
    const up = stats({ levels: { ...ALL, archer_power: 3 } });
    expect(companionGold('archer', up, 500, D)).toBeGreaterThan(per('archer'));
  });

  it('최고 거리가 minDistance보다 짧으면 minDistance로, 길 끝보다 길면 길 끝으로 센다', () => {
    const s = stats();
    expect(companionGold('mage', s, 0, D)).toBe(companionGold('mage', s, I.minDistance, D));
    expect(companionGold('mage', s, 99_999, D)).toBe(companionGold('mage', s, D.balance.roadLength, D));
  });
});

describe('CompanionSim', () => {
  const run = (sim: CompanionSim, s: PartyStats, seconds: number, dt = 0.1) => {
    const shots: { cls: ClassId; gold: number }[] = [];
    for (let t = 0; t < seconds - 1e-9; t += dt) shots.push(...sim.step(dt, s, 500));
    return shots;
  };

  it('동료마다 interval초에 한 번, 같은 때 몰리지 않게 쏜다', () => {
    const sim = new CompanionSim(D);
    const s = stats();
    const shots = run(sim, s, I.interval * 4);
    for (const c of ['archer', 'mage', 'priest'] as const) expect(shots.filter((x) => x.cls === c).length).toBe(4);
    expect(shots.some((x) => x.cls === 'sword')).toBe(false);
    // 한 걸음에 둘이 함께 쏘지 않는다
    const fresh = new CompanionSim(D);
    for (let i = 0; i < 300; i++) expect(fresh.step(0.1, s, 500).length).toBeLessThanOrEqual(1);
  });

  it('한 발의 골드는 companionGold', () => {
    const s = stats();
    for (const x of run(new CompanionSim(D), s, I.interval)) expect(x.gold).toBe(companionGold(x.cls, s, 500, D));
  });

  it('주인공을 바꾸면 옛 주인공이 쏘고 새 주인공은 멈춘다', () => {
    const sim = new CompanionSim(D);
    run(sim, stats(), 3);
    const after = run(sim, stats({ main: 'priest' }), I.interval * 2).map((x) => x.cls);
    expect(after).toContain('sword');
    expect(after).not.toContain('priest');
  });

  it('주인공을 번갈아 바꿔도 더 자주 쏘지 않는다', () => {
    const sim = new CompanionSim(D);
    const a = stats({ main: 'sword' }), c = stats({ main: 'archer' });
    let n = 0;
    for (let i = 0; i < 600; i++) n += sim.step(0.1, i % 2 ? a : c, 500).filter((x) => x.cls === 'mage').length;
    expect(n).toBeLessThanOrEqual(Math.ceil(60 / I.interval));
  });

  it('혼자이거나 dt가 깨졌으면 쏘지 않는다', () => {
    expect(run(new CompanionSim(D), computeStats(newProgress(), D), 60)).toEqual([]);
    const sim = new CompanionSim(D);
    for (const dt of [0, -1, NaN]) expect(sim.step(dt, stats(), 500)).toEqual([]);
  });
});
