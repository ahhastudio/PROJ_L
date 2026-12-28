import { describe, it, expect } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { newProgress, nodeCost, canBuy, buyNode } from '../../src/sim/progress';
import type { GameData } from '../../src/sim/types';

const DATA: GameData = {
  ...GAME_DATA,
  nodes: [
    { id: 'root', name: 'r', desc: 'r', branch: 'sword', pos: [0, 0], requires: [], maxLevel: 2,
      baseCost: 10, costGrowth: 1.5, effects: [{ stat: 'sword.power', op: 'add', value: 1 }] },
    { id: 'child', name: 'c', desc: 'c', branch: 'sword', pos: [0, -1], requires: ['root', 'other'], maxLevel: 3,
      baseCost: 7, costGrowth: 2, effects: [{ stat: 'sword.power', op: 'add', value: 1 }] },
    { id: 'other', name: 'o', desc: 'o', branch: 'sword', pos: [1, 0], requires: ['root'], maxLevel: 1,
      baseCost: 5, costGrowth: 1, effects: [{ stat: 'sword.power', op: 'add', value: 1 }] },
  ],
};

describe('progress', () => {
  it('newProgress 기본값', () => {
    expect(newProgress()).toEqual({
      version: 1, gold: 0, levels: {}, bestDistance: 0, runs: 0, raidsCleared: 0, raidPending: false, raidElapsed: 0,
      cleanup: { classes: [], remaining: 0 }, sealSeen: false, demonLordDefeated: false, castleFallen: false, foePending: null, wondersDone: [], landmarksDone: [],
      main: 'sword', cooldowns: { sword: 0, archer: 0, mage: 0, priest: 0 }, unionSeen: false, autoFireOff: false, guardiansRest: false, fog: '', raidLayouts: {}, raidSeen: false, alarmOff: false, raidRest: 0, regionsCleared: [],
    });
  });

  it('초반 지정 가격을 먼저 쓰고 그 이후에는 현재 레벨의 성장 공식을 따른다', () => {
    for (const def of [...DATA.nodes, ...GAME_DATA.nodes]) {
      const early = def.earlyCosts ?? [];
      expect(early.length).toBeLessThanOrEqual(def.maxLevel);
      expect(early.map((_, n) => nodeCost(def, n))).toEqual(early);
      for (let n = early.length; n < def.maxLevel; n++) {
        const base = Math.floor(def.baseCost * def.costGrowth ** n);
        const { maxSurcharge, bands } = GAME_DATA.balance.nodePricing, rates = bands?.length ? bands.map(([, k]) => k) : [1];
        const cost = nodeCost(def, n);
        // 구간 배율을 곱한 값: 원래 값의 가장 낮은 배율과 가장 높은 배율 사이
        expect(cost).toBeGreaterThanOrEqual(Math.floor(base * Math.min(...rates)));
        expect(cost).toBeLessThanOrEqual(Math.ceil((base + maxSurcharge) * Math.max(...rates)));
        if (n > 0) expect(cost).toBeGreaterThanOrEqual(nodeCost(def, n - 1));
      }
    }
  });

  it('레벨을 올릴 때 값이 갑자기 뛰거나 제자리에 머물지 않는다', () => {
    let total = 0;
    for (const def of GAME_DATA.nodes) for (let n = 0; n < def.maxLevel; n++) {
      total += nodeCost(def, n);
      if (n === 0) continue;
      const step = nodeCost(def, n) / nodeCost(def, n - 1);
      expect(step, `${def.id} ${n + 1}`).toBeGreaterThan(1.1);
      expect(step, `${def.id} ${n + 1}`).toBeLessThan(5.5);
    }
    expect(total).toBeGreaterThan(1e8);
    expect(total).toBeLessThan(2e8);
  });

  it('중반 가격은 기준점부터 완만하게 올리고 고레벨에서는 추가 금액을 제한한다', () => {
    const pricing = { threshold: 100, exponent: 0.5, maxSurcharge: 500 };
    const def = { ...DATA.nodes[0], baseCost: 100, costGrowth: 2, maxLevel: 4 };
    expect([0, 1, 2, 3].map(level => nodeCost(def, level, pricing))).toEqual([100, 283, 800, 1300]);
    expect(nodeCost({ ...def, earlyCosts: [250] }, 0, pricing)).toBe(250);
    const p = newProgress();
    p.gold = 283;
    p.levels[def.id] = 1;
    const data = { ...DATA, nodes: [def], balance: { ...DATA.balance, nodePricing: pricing } };
    expect(buyNode(p, def.id, data)).toBe(true);
    expect(p.gold).toBe(0);
  });

  it('골드 부족 → false, 상태 불변', () => {
    const p = newProgress();
    p.gold = 9;
    const before = structuredClone(p);
    expect(canBuy(p, 'root', DATA)).toBe(false);
    expect(buyNode(p, 'root', DATA)).toBe(false);
    expect(p).toEqual(before);
  });

  it('선행 노드 미구매 → false', () => {
    const p = newProgress();
    p.gold = 1000;
    expect(buyNode(p, 'child', DATA)).toBe(false);
    expect(p.gold).toBe(1000);
    expect(p.levels.child ?? 0).toBe(0);
  });

  it('선행 노드 중 하나만 있어도 살 수 있다', () => {
    const p = newProgress();
    p.gold = 1000;
    p.levels = { root: 1 };
    expect(canBuy(p, 'child', DATA)).toBe(true);
  });

  it('정상 구매 → 골드 차감, 레벨 +1', () => {
    const p = newProgress();
    p.gold = 100;
    expect(buyNode(p, 'root', DATA)).toBe(true);
    expect(p.gold).toBe(90);
    expect(p.levels.root).toBe(1);
    expect(buyNode(p, 'root', DATA)).toBe(true);
    expect(p.gold).toBe(75);
    expect(p.levels.root).toBe(2);
  });

  it('최대 레벨 → false', () => {
    const p = newProgress();
    p.gold = 1e9;
    p.levels = { root: 2 };
    expect(canBuy(p, 'root', DATA)).toBe(false);
    expect(buyNode(p, 'root', DATA)).toBe(false);
    expect(p.gold).toBe(1e9);
    expect(p.levels.root).toBe(2);
  });

  it('없는 id → false', () => {
    const p = newProgress();
    p.gold = 1e9;
    expect(canBuy(p, 'nope', DATA)).toBe(false);
    expect(buyNode(p, 'nope', DATA)).toBe(false);
    expect(p).toEqual({ ...newProgress(), gold: 1e9 });
  });

  it('실제 데이터의 뿌리 노드는 처음부터 살 수 있다(골드 충분 시)', () => {
    const root = GAME_DATA.nodes.find((n) => n.requires.length === 0)!;
    const p = newProgress();
    p.gold = nodeCost(root, 0);
    expect(buyNode(p, root.id, GAME_DATA)).toBe(true);
    expect(p.gold).toBe(0);
  });
});

describe('습격을 치렀다', () => {
  it('이기든 지든 습격 결과가 나면 raidSeen이 켜진다(기사단처럼 세지 않는 습격도)', async () => {
    const { applyRaidResult, newProgress } = await import('../../src/sim/progress');
    const { GAME_DATA } = await import('../../src/sim/data');
    const { Rng } = await import('../../src/sim/rng');
    for (const [win, foe] of [[false, null], [true, null], [true, 'knights']] as const) {
      const p = newProgress();
      applyRaidResult(p, win, 0, ['sword'], GAME_DATA, new Rng(1), foe);
      expect(p.raidSeen).toBe(true);
    }
  });
});

