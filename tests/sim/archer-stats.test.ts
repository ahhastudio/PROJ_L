import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { computeStats } from '../../src/sim/stats';
import { newProgress, nodeCost, setArcherMode } from '../../src/sim/progress';
import type { Progress } from '../../src/sim/types';

const withLevels = (levels: Record<string, number>): Progress => ({ ...newProgress(), levels: { ...levels } });
const stats = (levels: Record<string, number>) => computeStats(withLevels(levels), GAME_DATA);
const archerNodes = GAME_DATA.nodes.filter((n) => n.branch === 'archer');

/** 궁수 노드를 다 찍는 총비용(6044cdd의 nodes.json에서 계산: 고용 포함). */
const OLD_ARCHER_TOTAL = 24271537;

describe('궁수 노드 개편', () => {
  it('5·10레벨 보너스는 그 레벨부터 붙는다', () => {
    const at = (lv: number) => computeStats(withLevels({ archer_unlock: 1, archer_power: lv }), GAME_DATA).archer.speed;
    expect(at(4)).toBe(1); expect(at(5)).toBeCloseTo(1.2); expect(at(10)).toBeCloseTo(1.2);
  });

  it('Spread Quiver 없이 archerMode multi면 pierce', () => {
    expect(computeStats({ ...withLevels({ archer_unlock: 1 }), archerMode: 'multi' }, GAME_DATA).archer.mode).toBe('pierce');
    expect(computeStats({ ...withLevels({ archer_unlock: 1, archer_multi: 1 }), archerMode: 'multi' }, GAME_DATA).archer.mode).toBe('multi');
    expect(stats({ archer_unlock: 1, archer_multi: 1 }).archer.mode).toBe('pierce');
  });

  it('Over Yonder 5 + Spread Quiver일 때만 합쳐진다', () => {
    expect(stats({ archer_unlock: 1, archer_final: 5 }).archer.merged).toBe(false);
    expect(stats({ archer_unlock: 1, archer_final: 4, archer_multi: 1 }).archer.merged).toBe(false);
    expect(stats({ archer_unlock: 1, archer_final: 5, archer_multi: 1 }).archer.merged).toBe(true);
  });

  it('합친 공격력 최대치는 예전과 같다', () => {
    const full = stats({ archer_unlock: 1, archer_power: 10, archer_fletch: 10, archer_eagle: 10 }).archer.power;
    expect(full / ((21 + 210) * 1.15 ** 12 * 1.5 ** 15)).toBeCloseTo(1, 2);
  });

  it('Zigzag Flight 10레벨: 반폭 0.5 + 2.5 + 5레벨 보너스 0.3 = 3.3m', () => {
    expect(stats({ archer_unlock: 1, archer_wide: 10 }).archer.halfWidth).toBeCloseTo(3.3);
  });

  it('trunk (unmerged volley) width and keep leave out Pierce-branch nodes', () => {
    const base = stats({ archer_unlock: 1 }).archer;
    expect(base.trunk).toEqual({ halfWidth: 0.5, pierceKeep: 0.1, ease: 1 });
    const pierced = stats({ archer_unlock: 1, archer_power: 4, archer_keep: 10, archer_wide: 10 }).archer;
    expect(pierced.halfWidth).toBeCloseTo(3.3);
    expect(pierced.pierceKeep).toBeCloseTo(0.1 + 0.42);
    expect(pierced.trunk).toEqual({ halfWidth: 0.5, pierceKeep: 0.1, ease: 1 });
    // New String 10레벨의 +0.3은 줄기 보너스라 가벼운 화살에도 붙는다
    const strung = stats({ archer_unlock: 1, archer_power: 10, archer_wide: 10 }).archer;
    expect(strung.trunk!.halfWidth).toBeCloseTo(0.8);
    expect(strung.trunk!.ease).toBeLessThan(1);
    expect(strung.trunk!.ease).toBeGreaterThan(strung.ease!);
  });

  it('기본값: 화살 3발, 부채꼴 12도, 보조 화살 위력 0.45, 나머지 0/1/false', () => {
    const a = stats({ archer_unlock: 1 }).archer;
    expect(a).toMatchObject({
      mode: 'pierce', merged: false, arrows: 3, fanDeg: 12, volley: 0.45, focus: 0, homing: 0, ricochet: 0, speed: 1, sway: 1,
      firstCrit: false, smallKeep: 0, killRefund: 0, afterimage: 0, critBurst: 0, critStreak: 0, structureBreak: 0, bossPin: 0,
      heavyCenter: false, look: { thick: false, tail: false, bigCharge: false, zigzag: 0 },
    });
  });

  it('다 찍은 궁수: Multishot 노드와 10레벨 보너스가 모두 붙는다', () => {
    const levels: Record<string, number> = {};
    for (const n of archerNodes) levels[n.id] = n.maxLevel;
    const a = stats(levels).archer;
    expect(a.arrows).toBe(3 + 4 + 1);
    expect(a.fanDeg).toBe(12 + 15);
    expect(a.volley).toBeCloseTo(0.45 * 1.12 ** 10);
    expect(a.focus).toBeCloseTo(0.4);
    expect(a.homing).toBeCloseTo(0.2);
    expect(a.ricochet).toBe(3);
    expect(a.firstCrit).toBe(true);
    expect(a.heavyCenter).toBe(true);
    expect(a.look).toEqual({ thick: true, tail: true, bigCharge: true, zigzag: 1 });
    expect(a.critBurst).toBe(2);
    expect(a.critStreak).toBe(3);
    expect(a.bossPin).toBe(2);
    expect(a.structureBreak).toBeCloseTo(0.15);
    expect(a.smallKeep).toBeCloseTo(0.5);
    expect(a.killRefund).toBeCloseTo(0.03);
    expect(a.afterimage).toBeCloseTo(0.3);
    expect(a.crit).toBeCloseTo(0.035 * 10 + 0.1);
    expect(a.merged).toBe(true);
  });

  it('Straight Feathers 5레벨·Overcharge 5레벨은 궁수가 주인공일 때만 흔들림·차지 시간을 줄인다', () => {
    const base = { archer_unlock: 1, archer_fletch: 5, archer_overcharge: 5 };
    const sword = computeStats(withLevels(base), GAME_DATA);
    const archer = computeStats({ ...withLevels(base), main: 'archer' }, GAME_DATA);
    expect(archer.archer.sway).toBeCloseTo(0.8);
    expect(archer.sway).toBeCloseTo(sword.sway * 0.8);
    expect(archer.chargeTime).toBeCloseTo(sword.chargeTime * 0.9);
  });

  it('setArcherMode: 해금 전 multi는 거부', () => {
    const p = withLevels({ archer_unlock: 1 });
    expect(setArcherMode(p, 'multi', GAME_DATA)).toBe(false);
    expect(p.archerMode).toBeUndefined();
    p.levels.archer_multi = 1;
    expect(setArcherMode(p, 'multi', GAME_DATA)).toBe(true);
    expect(p.archerMode).toBe('multi');
    expect(setArcherMode(p, 'pierce', GAME_DATA)).toBe(true);
    expect(p.archerMode).toBe('pierce');
  });

  it('Spread Quiver는 Hire Archer를 바로 요구하고 궁수 노드 중 가장 싸다(고용 제외)', () => {
    const multi = archerNodes.find((n) => n.id === 'archer_multi')!;
    expect(multi.requires).toEqual(['archer_unlock']);
    for (const n of archerNodes) {
      if (n.id === 'archer_multi' || n.id === 'archer_unlock') continue;
      expect(multi.baseCost, n.id).toBeLessThan(nodeCost(n, 0));
    }
  });

  it('궁수 노드 총비용이 예전과 ±5% 안', () => {
    let total = 0;
    for (const n of archerNodes) for (let lv = 0; lv < n.maxLevel; lv++) total += nodeCost(n, lv);
    expect(total / OLD_ARCHER_TOTAL).toBeGreaterThan(0.95);
    expect(total / OLD_ARCHER_TOTAL).toBeLessThan(1.05);
  });

  it('없앤 id는 쓰지 않는다', () => {
    const ids = new Set(GAME_DATA.nodes.map((n) => n.id));
    for (const id of ['archer_heavy', 'archer_fletch_ii', 'archer_eagle_ii', 'archer_through',
      'archer_fan', 'archer_seek', 'archer_bounce', 'archer_burst', 'archer_volley']) expect(ids.has(id), id).toBe(false);
  });

  it('보너스는 10레벨 노드에만, 5·10레벨에 하나씩, 영어 설명이 있다', () => {
    for (const n of GAME_DATA.nodes) {
      if (!n.milestones) continue;
      expect(n.maxLevel, n.id).toBe(10);
      expect(n.milestones.map((m) => m.level), n.id).toEqual([5, 10]);
      for (const m of n.milestones) {
        expect(m.desc.length, n.id).toBeGreaterThan(0);
        expect(/^[\x20-\x7E]+$/.test(m.desc), n.id).toBe(true);
      }
    }
    for (const n of archerNodes.filter((k) => k.maxLevel === 10)) expect(n.milestones, n.id).toBeDefined();
    expect(GAME_DATA.nodes.find((n) => n.id === 'archer_power')!.milestones![0].desc).toBe('Arrows fly 20% faster');
  });
});
