import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { Rng } from '../../src/sim/rng';
import { applyRaidResult, applyRunResult, newProgress, raidReady, tickCleanup } from '../../src/sim/progress';
import type { ClassId, RunResult } from '../../src/sim/types';

const data = GAME_DATA;
const gates = data.zones.gatekeepers;
const run = (distance: number, over: Partial<RunResult> = {}): RunResult =>
  ({ distance, kills: 0, gold: 0, demonLordKilled: false, landmarksKilled: [], ...over });
const ALL: ClassId[] = ['sword', 'archer', 'mage', 'priest'];

describe('applyRunResult', () => {
  it('첫 습격은 거리(unlockAt)와 판 수(firstRuns)를 모두 채워야 온다', () => {
    const { unlockAt, firstRuns } = data.balance.raid;
    const p = newProgress();
    applyRunResult(p, run(unlockAt[0] + 50, { gold: 5 }), data);
    expect(p.runs).toBe(1);
    expect(p.gold).toBeGreaterThanOrEqual(5);
    expect(p.raidPending).toBe(false);
    while (p.runs < firstRuns - 1) applyRunResult(p, run(10), data);
    expect(p.raidPending).toBe(false);
    applyRunResult(p, run(10), data);
    expect(p.raidPending).toBe(true);
    const near = { ...newProgress(), runs: 100 };
    applyRunResult(near, run(unlockAt[0] - 1), data);
    expect(near.raidPending).toBe(false);
  });

  it('예전 저장에서 너무 일찍 잡힌 첫 습격은 물린다', () => {
    const p = { ...newProgress(), raidPending: true, bestDistance: 250 };
    applyRunResult(p, run(10), data);
    expect(p.raidPending).toBe(false);
  });

  it('uses the next distance after a cleared raid', () => {
    const at = data.balance.raid.unlockAt;
    const p = newProgress();
    p.raidsCleared = 1;
    applyRunResult(p, run(at[1] - 1), data);
    expect(p.raidPending).toBe(false);
    applyRunResult(p, run(at[1] + 100), data);
    expect(p.raidPending).toBe(true);
  });

  it('네 번 막은 뒤에는 마지막으로 막은 때부터 endlessEvery판마다 다시 온다', () => {
    const every = data.balance.raid.endlessEvery;
    const p = newProgress();
    p.raidsCleared = 4;
    p.runs = p.raidAtRun = 20;
    for (let i = 1; i < every; i++) { applyRunResult(p, run(10), data); expect(p.raidPending).toBe(false); }
    applyRunResult(p, run(10), data);
    expect(p.raidPending).toBe(true);
    applyRaidResult(p, true, 0, ALL, data, new Rng(1));
    expect([p.raidsCleared, p.raidPending, p.raidAtRun]).toEqual([5, false, 20 + every]);
    applyRunResult(p, run(10), data);
    expect(p.raidPending).toBe(false);
  });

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
    expect(p.raidPending).toBe(true);
    expect(p.raidsCleared).toBe(0);
  });

  it('failure with 3 classes cleans up 1', () => {
    const p = newProgress();
    const picked = applyRaidResult(p, false, 0, ['sword', 'archer', 'mage'], data, new Rng(3));
    expect(picked).toHaveLength(1);
    expect(p.cleanup.remaining).toBe(data.balance.cleanupSeconds);
  });

  it('solo repairs leave the hero and raid retry available', () => {
    const p = newProgress();
    p.raidPending = true;
    const picked = applyRaidResult(p, false, 0, ['sword'], data, new Rng(4));
    expect(picked).toEqual([]);
    expect(p.cleanup.classes).toEqual([]);
    expect(p.cleanup.remaining).toBe(data.balance.cleanupSeconds);
    expect(raidReady(p)).toBe(true);
    applyRaidResult(p, true, 0, ['sword'], data, new Rng(4));
    expect(p.cleanup.remaining).toBe(0);
  });

  it('raid is not ready during cleanup and is after the timer runs out', () => {
    const p = newProgress();
    p.raidPending = true;
    applyRaidResult(p, false, 0, ALL, data, new Rng(5));
    expect(raidReady(p)).toBe(false);
    tickCleanup(p, data.balance.cleanupSeconds / 2);
    expect(raidReady(p)).toBe(false);
    tickCleanup(p, data.balance.cleanupSeconds);
    expect(p.cleanup.remaining).toBe(0);
    expect(p.cleanup.classes).toEqual([]);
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
