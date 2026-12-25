import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { Rng } from '../../src/sim/rng';
import { applyRaidResult, applyRunResult, canPullAlarm, flipAlarm, newProgress, pullAlarm, raidNotice, raidReady, tickCleanup, tickRaid } from '../../src/sim/progress';
import type { ClassId, RunResult } from '../../src/sim/types';

const data = GAME_DATA;
const run = (distance: number, over: Partial<RunResult> = {}): RunResult =>
  ({ distance, kills: 0, gold: 0, demonLordKilled: false, landmarksKilled: [], ...over });
const ALL: ClassId[] = ['sword', 'archer', 'mage', 'priest'];

describe('습격 예고', () => {
  const at = (elapsed: number) => { const p = newProgress(); tickRaid(p, elapsed, data); return raidNotice(p, data); };
  it('1분 전까지 조용하고, 1분·10초에 단계가 오르고, 시간이 되면 온다고 알린다', () => {
    expect(at(0)).toEqual({ state: 'calm', left: 600, fill: 0 });
    expect(at(300)).toMatchObject({ state: 'calm', fill: .5 });
    expect(at(539.9).state).toBe('calm');
    expect(at(540)).toMatchObject({ state: 'soon', left: 60 });
    expect(at(589.9).state).toBe('soon');
    expect(at(590)).toMatchObject({ state: 'now', left: 10 });
    expect(at(600)).toEqual({ state: 'due', left: 0, fill: 1 });
  });
  it('집을 치우는 중이면 0초에 멈춘 것처럼 보이지 않게 따로 알리고, 다 치우면 온다', () => {
    const p = newProgress();
    tickRaid(p, 599, data);
    applyRaidResult(p, false, 0, ALL, data, new Rng(1), 'knights');
    expect(raidNotice(p, data).state).toBe('now');
    tickRaid(p, 1, data);
    expect(raidNotice(p, data).state).toBe('cleaning');
    tickCleanup(p, data.balance.cleanupSeconds);
    expect(raidNotice(p, data).state).toBe('due');
  });
  it('보복 습격은 예고에 드러나지 않고, 늘어난 간격을 따른다', () => {
    const p = newProgress();
    tickRaid(p, 100, data);
    const before = raidNotice(p, data);
    p.foePending = 'bones';
    expect(raidNotice(p, data)).toEqual(before);
    expect(raidNotice({ ...newProgress(), raidsCleared: 7 }, data).left).toBe(1200);
  });
});

describe('시간제 습격 시계', () => {
  it('거리와 발사 횟수에 상관없이 10분에 첫 습격을 한 번만 예약한다', () => {
    const p = newProgress();
    for (let i = 0; i < 100; i++) applyRunResult(p, run(9000), data);
    expect(p.runs).toBe(100);
    tickRaid(p, 599.75, data);
    expect(raidReady(p)).toBe(false);
    tickRaid(p, .25, data);
    expect(raidReady(p)).toBe(true);
    tickRaid(p, 1800, data);
    applyRunResult(p, run(100), data);
    expect(p.raidElapsed).toBe(600);
    expect(raidReady(p)).toBe(true);
  });

  it('초반 10분 간격에서 점차 늘어나며 후반에도 같은 규칙으로 반복한다', () => {
    const p = newProgress();
    for (const minutes of [10, 10, 10, 12, 14, 16, 18, 20, 20]) {
      tickRaid(p, minutes * 60 - 1, data);
      expect(raidReady(p)).toBe(false);
      tickRaid(p, 1, data);
      expect(raidReady(p)).toBe(true);
      applyRaidResult(p, true, 0, ALL, data, new Rng(1));
      expect(p.raidElapsed).toBe(0);
      expect(raidReady(p)).toBe(false);
    }
    expect(p.raidsCleared).toBe(9);
  });

  it('랜드마크 반격은 시간제 습격의 시간과 예약을 소모하지 않는다', () => {
    const p = newProgress();
    tickRaid(p, 300, data);
    applyRaidResult(p, true, 0, ALL, data, new Rng(1), 'knights');
    expect(p.raidElapsed).toBe(300);
    tickRaid(p, 300, data);
    applyRaidResult(p, false, 0, ALL, data, new Rng(1), 'knights');
    expect(p).toMatchObject({ raidsCleared: 0, raidPending: true });
    expect(raidReady(p)).toBe(false);
    tickCleanup(p, data.balance.cleanupSeconds);
    expect(raidReady(p)).toBe(true);
  });
});

describe('applyRunResult', () => {
  it('pays the best bonus per formula and no bonus when the best is not beaten', () => {
    const b = data.balance;
    const p = newProgress();
    p.bestDistance = 100;
    const r = applyRunResult(p, run(300, { gold: 7 }), data);
    const expected = Math.floor(200 * b.bestBonusPerMeter * Math.exp(b.hpGrowthPerMeter * b.goldExponent * 300));
    expect(r).toEqual({ bestBonus: expected, newBest: true, regions: [], regionBonus: 0 });
    expect(p.gold).toBe(7 + expected);
    expect(p.bestDistance).toBe(300);
    const r2 = applyRunResult(p, run(250), data);
    expect(r2).toEqual({ bestBonus: 0, newBest: false, regions: [], regionBonus: 0 });
    expect(p.bestDistance).toBe(300);
  });

  it('reveals the seal only on contact and keeps it visible between runs', () => {
    const p = newProgress();
    applyRunResult(p, run(10000), data);
    expect(p.sealSeen).toBe(false);
    applyRunResult(p, run(9988, { sealBlocked: true }), data);
    applyRunResult(p, run(120), data);
    expect(p).toMatchObject({ sealSeen: true, demonLordDefeated: false });
  });

  it('caps best distance at the road length and records demon lord defeat', () => {
    const p = newProgress();
    applyRunResult(p, run(data.balance.roadLength + 500, { demonLordKilled: true }), data);
    expect(p.bestDistance).toBe(data.balance.roadLength);
    expect(p.demonLordDefeated).toBe(true);
  });

  it('accumulates killed landmarks without duplicates', () => {
    const p = newProgress();
    expect(p.landmarksDone).toEqual([]);
    applyRunResult(p, run(100, { landmarksKilled: ['boar_chief'] }), data);
    applyRunResult(p, run(100, { landmarksKilled: ['moss_stash', 'boar_chief'] }), data);
    applyRunResult(p, run(100), data);
    expect(p.landmarksDone).toEqual(['boar_chief', 'moss_stash']);
  });
});

describe('applyRaidResult and cleanup', () => {
  it('success clears the raid and adds gold', () => {
    const p = newProgress();
    p.raidPending = true;
    const picked = applyRaidResult(p, true, 40, ALL, data, new Rng(1));
    expect(picked).toEqual([]);
    expect(p.raidsCleared).toBe(1);
    expect(p.raidPending).toBe(false);
    expect(p.gold).toBe(40);
  });

  it('failure with 4 classes cleans up 2 distinct ones', () => {
    const p = newProgress();
    p.raidPending = true;
    const picked = applyRaidResult(p, false, 3, ALL, data, new Rng(2));
    expect(picked).toHaveLength(2);
    expect(new Set(picked).size).toBe(2);
    expect(p.cleanup).toEqual({ classes: picked, remaining: data.balance.cleanupSeconds, duration: data.balance.cleanupSeconds });
    expect(p.raidPending).toBe(false);
    expect(p.raidsCleared).toBe(0);
  });

  it('failure with 3 classes cleans up 1', () => {
    const p = newProgress();
    const picked = applyRaidResult(p, false, 0, ['sword', 'archer', 'mage'], data, new Rng(3));
    expect(picked).toHaveLength(1);
    expect(p.cleanup.remaining).toBe(data.balance.cleanupSeconds);
  });

  it('solo repairs leave the hero available without an immediate retry', () => {
    const p = newProgress();
    p.raidPending = true;
    const picked = applyRaidResult(p, false, 0, ['sword'], data, new Rng(4));
    expect(picked).toEqual([]);
    expect(p.cleanup.classes).toEqual([]);
    expect(p.cleanup.remaining).toBe(data.balance.cleanupSeconds);
    expect(raidReady(p)).toBe(false);
    applyRaidResult(p, true, 0, ['sword'], data, new Rng(4));
    expect(p.cleanup.remaining).toBe(0);
  });

  it('패배 직후에는 집 정리를 마쳐도 같은 단계의 시간이 다시 차야 한다', () => {
    const p = newProgress();
    p.raidPending = true;
    applyRaidResult(p, false, 0, ALL, data, new Rng(5));
    expect(raidReady(p)).toBe(false);
    tickCleanup(p, data.balance.cleanupSeconds / 2);
    expect(raidReady(p)).toBe(false);
    tickCleanup(p, data.balance.cleanupSeconds);
    expect(p.cleanup.remaining).toBe(0);
    expect(p.cleanup.classes).toEqual([]);
    expect(raidReady(p)).toBe(false);
    tickRaid(p, 600, data);
    expect(raidReady(p)).toBe(true);
  });

  it('raidReady is false without a pending raid', () => {
    expect(raidReady(newProgress())).toBe(false);
  });
});

describe('집 업그레이드와 습격 뒤', () => {
  it('정리 도구 노드만큼 집 정리가 빨리 끝난다', () => {
    const p = newProgress();
    p.levels = { archer_unlock: 1, house_tidy: 2 };
    applyRaidResult(p, false, 0, ['sword', 'archer'], data, new Rng(1));
    const value = data.nodes.find((n) => n.id === 'house_tidy')!.effects[0].value;
    expect(p.cleanup.remaining).toBeCloseTo(data.balance.cleanupSeconds * value ** 2, 6);
  });
});

describe('습격 알람', () => {
  const seen = () => { const p = newProgress(); p.raidSeen = true; return p; };
  it('첫 습격은 끄거나 앞당길 수 없고 저장이 꺼짐이어도 제때 온다', () => {
    const p = newProgress();
    expect([flipAlarm(p), pullAlarm(p, data), p.alarmOff]).toEqual([false, false, false]);
    p.alarmOff = true;
    tickRaid(p, 600, data);
    expect(raidReady(p)).toBe(true);
  });

  it('끄면 시간이 멈추고, 켜면 처음부터 센다', () => {
    const p = seen();
    tickRaid(p, 590, data);
    expect(flipAlarm(p)).toBe(true);
    tickRaid(p, 5000, data);
    expect([raidReady(p), raidNotice(p, data).state]).toEqual([false, 'off']);
    flipAlarm(p);
    expect(raidNotice(p, data)).toMatchObject({ state: 'calm', left: 600 });
  });

  it('한 번 당기면 1분씩 가까워지고, 꺼 두었어도 당긴 만큼 남는다', () => {
    const p = seen();
    tickRaid(p, 30, data);
    pullAlarm(p, data);
    expect(raidNotice(p, data)).toMatchObject({ state: 'calm', left: 510 });
    flipAlarm(p);
    pullAlarm(p, data); pullAlarm(p, data);
    tickRaid(p, 100, data);
    expect([raidNotice(p, data).left, raidReady(p)]).toEqual([480, false]);
  });

  it('꺼 두었어도 끝까지 당기면 바로 오고, 끝나면 꺼진 채로 쉬어야 다시 당긴다', () => {
    const p = seen();
    flipAlarm(p);
    for (let i = 0; i < 9; i++) pullAlarm(p, data);
    expect([pullAlarm(p, data), raidReady(p), flipAlarm(p), pullAlarm(p, data)]).toEqual([true, true, false, false]);
    applyRaidResult(p, true, 0, ALL, data, new Rng(1));
    expect([p.alarmOff, raidReady(p), canPullAlarm(p)]).toEqual([true, false, false]);
    tickRaid(p, data.balance.raid.rest - 1, data);
    expect(canPullAlarm(p)).toBe(false);
    tickRaid(p, 1, data);
    expect(canPullAlarm(p)).toBe(true);
  });

  it('기사단의 보복은 알람을 꺼도 온다', () => {
    const p = seen();
    flipAlarm(p);
    p.foePending = 'knights';
    expect([raidReady(p), canPullAlarm(p)]).toEqual([true, false]);
  });

  it('집을 치우는 동안에는 당길 수 없고, 기다리던 습격은 끌 수 있다', () => {
    const p = seen();
    p.cleanup = { classes: ['archer'], remaining: 30 };
    expect(pullAlarm(p, data)).toBe(false);
    p.raidPending = true;
    expect([flipAlarm(p), p.raidPending, p.alarmOff]).toEqual([true, false, true]);
  });
});
