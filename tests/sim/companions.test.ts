import { describe, expect, it } from 'vitest';
import { CompanionSim, companionGold, companions, stayHome } from '../../src/sim/companions';
import { GAME_DATA as D } from '../../src/sim/data';
import { newProgress } from '../../src/sim/progress';
import { monsterGold } from '../../src/sim/spawn';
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
  it('집 근처 고블린 한 마리의 골드 × 골드 배율 × rate', () => {
    const s = { ...stats(), goldMult: 2 };
    expect(companionGold(s, D)).toBeCloseTo(monsterGold('goblin', D) * 2 * I.rate, 9);
  });

  it('직업·위력·최고 거리와 무관하다', () => {
    const g = companionGold(stats(), D);
    expect(g).toBeGreaterThan(0);
    expect(companionGold(stats({ levels: { ...ALL, archer_power: 3 } }), D)).toBe(g);
    for (const best of [0, 100, 1000, 5000, 10000]) expect(companionGold(stats({ bestDistance: best }), D)).toBe(g);
  });
});

const run = (sim: CompanionSim, s: PartyStats, seconds: number, dt = 0.1) => {
  const shots: { cls: ClassId; gold: number }[] = [];
  for (let t = 0; t < seconds - 1e-9; t += dt) shots.push(...sim.step(dt, s, true));
  return shots;
};

describe('CompanionSim', () => {
  it('공격을 따라가는 동안에는 성직자와 합동기에 나선 영웅만 차례가 멈춘다', () => {
    const s = stats();
    expect(stayHome(s)).toEqual(['archer', 'mage']);
    expect(stayHome(s, ['sword', 'mage'])).toEqual(['archer']);
    const sim = new CompanionSim(D), before = sim.secondsToShot('priest');
    const shots: ClassId[] = [];
    for (let i = 0; i < I.interval * 20; i++) shots.push(...sim.step(.1, s, true, stayHome(s)).map((x) => x.cls));
    expect(shots.filter((c) => c === 'archer').length).toBe(2);
    expect(shots.filter((c) => c === 'mage').length).toBe(2);
    expect(shots).not.toContain('priest');
    expect(sim.secondsToShot('priest')).toBe(before);
  });

  it('동료마다 interval초에 한 번, 같은 때 몰리지 않게 쏜다', () => {
    const sim = new CompanionSim(D);
    const s = stats();
    const shots = run(sim, s, I.interval * 4);
    for (const c of ['archer', 'mage'] as const) expect(shots.filter((x) => x.cls === c).length).toBe(4);
    // 성직자는 쏘지 않고 bless.every마다 축복하러 온다(골드 없음)
    const priest = shots.filter((x) => x.cls === 'priest');
    expect(priest.length).toBe(Math.floor((I.interval * 4 - I.interval / 4 * 4) / s.bless!.every) + 1);
    expect(priest.every((x) => x.gold === 0)).toBe(true);
    expect(shots.some((x) => x.cls === 'sword')).toBe(false);
    // 한 걸음에 둘이 함께 쏘지 않는다
    const fresh = new CompanionSim(D);
    for (let i = 0; i < 300; i++) expect(fresh.step(0.1, s, true).length).toBeLessThanOrEqual(1);
  });

  it('한 발의 골드는 companionGold, 성직자는 0', () => {
    const s = stats();
    for (const x of run(new CompanionSim(D), s, I.interval)) expect(x.gold).toBe(x.cls === 'priest' ? 0 : companionGold(s, D));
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
    for (let i = 0; i < 600; i++) n += sim.step(0.1, i % 2 ? a : c, true).filter((x) => x.cls === 'mage').length;
    expect(n).toBeLessThanOrEqual(Math.ceil(60 / I.interval));
  });

  it('혼자이거나 dt가 깨졌으면 쏘지 않는다', () => {
    expect(run(new CompanionSim(D), computeStats(newProgress(), D), 60)).toEqual([]);
    const sim = new CompanionSim(D);
    for (const dt of [0, -1, NaN]) expect(sim.step(dt, stats(), true)).toEqual([]);
  });
});

describe('놀기: 플레이어가 가만히 있으면 동료도 쉰다', () => {
  const s = stats();
  const idle = (sim: CompanionSim, seconds: number) => {
    let n = 0;
    for (let t = 0; t < seconds - 1e-9; t += 0.1) n += sim.step(0.1, s, false).length;
    return n;
  };

  it('restAfter초 동안 조작이 없으면 공격도 벌이도 멈춘다', () => {
    const sim = new CompanionSim(D);
    expect(idle(sim, I.restAfter - 1)).toBeGreaterThan(0);
    expect(sim.resting).toBe(false);
    idle(sim, 2);
    expect(sim.resting).toBe(true);
    expect(idle(sim, 300)).toBe(0);
  });

  it('조작하면 곧바로 다시 일하고, 쉰 시간만큼 몰아서 쏘지 않는다', () => {
    const sim = new CompanionSim(D);
    idle(sim, I.restAfter + 300);
    const first = sim.step(0.1, s, true);
    expect(sim.resting).toBe(false);
    expect(first.length).toBeLessThanOrEqual(1);
    const n = run(sim, s, I.interval * 2).length;
    expect(n).toBeGreaterThanOrEqual(3);
    expect(n).toBeLessThanOrEqual(9);
  });

  it('조작이 이어지면 쉬지 않는다. wake()도 깨운다', () => {
    const sim = new CompanionSim(D);
    run(sim, s, I.restAfter * 2);
    expect(sim.resting).toBe(false);
    idle(sim, I.restAfter + 1);
    sim.wake();
    expect(sim.resting).toBe(false);
  });

  it('부려 먹기: 찍은 만큼 나만 먼저 놀고 동료는 더 오래 일한다', () => {
    const node = D.nodes.find((n) => n.effects.some((e) => e.stat === 'overtime'))!;
    const more = computeStats({ ...newProgress(), levels: { ...ALL, [node.id]: 3 } }, D);
    expect(more.overtime).toBe(180);
    const sim = new CompanionSim(D);
    const go = (seconds: number) => { let n = 0; for (let t = 0; t < seconds - 1e-9; t += 0.1) n += sim.step(0.1, more, false).length; return n; };
    go(2);
    expect(sim.loafing).toBe(false);
    go(I.loafAfter);
    expect(sim.loafing).toBe(true);
    go(I.restAfter);
    expect(sim.resting).toBe(false);
    expect(go(100)).toBeGreaterThan(40);
    go(100);
    expect(sim.resting).toBe(true);
    expect(go(60)).toBe(0);
    sim.step(0.1, more, true);
    expect(sim.loafing || sim.resting).toBe(false);
  });

  it('찍지 않았으면 다 같이 논다', () => {
    const sim = new CompanionSim(D);
    idle(sim, I.restAfter - 1);
    expect(sim.loafing).toBe(false);
    idle(sim, 2);
    expect(sim.loafing && sim.resting).toBe(true);
  });
});

describe('동료 공격 간격 노드', () => {
  it('잔소리를 다 찍으면 동료가 1.6초마다 공격한다(성직자는 그대로)', () => {
    const p = newProgress();
    p.levels = { archer_unlock: 1, lazy_nag: 6 };
    const stats = computeStats(p, D);
    const sim = new CompanionSim(D);
    let shots = 0;
    for (let t = 0; t < 16; t += 0.05) shots += sim.step(0.05, stats, true).filter((s) => s.cls === 'archer').length;
    expect(shots).toBeGreaterThanOrEqual(9);
    expect(shots).toBeLessThanOrEqual(10);
  });
});
