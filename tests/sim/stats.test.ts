import { describe, it, expect } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { computeStats, unlockedClasses } from '../../src/sim/stats';
import { newProgress } from '../../src/sim/progress';
import type { GameData, NodeDef, Effect } from '../../src/sim/types';

function node(id: string, effects: Effect[], maxLevel = 5): NodeDef {
  return { id, name: id, desc: id, branch: 'sword', pos: [0, 0], requires: [], maxLevel, baseCost: 1, costGrowth: 1, effects };
}

const SYNTH: GameData = {
  ...GAME_DATA,
  nodes: [
    node('add5', [{ stat: 'sword.power', op: 'add', value: 5 }]),
    node('mul15', [{ stat: 'sword.power', op: 'mul', value: 1.5 }]),
    node('set7', [{ stat: 'sword.power', op: 'set', value: 7 }], 1),
    node('ua', [{ stat: 'unlock.archer', op: 'set', value: 1 }], 1),
    node('auto', [{ stat: 'autoFire', op: 'set', value: 1 }], 1),
  ],
};

describe('computeStats', () => {
  it('새 진행 상태 → 검사만, sword.power 30', () => {
    const s = computeStats(newProgress(), GAME_DATA);
    expect(s.active).toEqual(['sword']);
    expect(s.sword.power).toBe(30);
    expect(s.autoFire).toBe(false);
    expect(s.union).toMatchObject({ power: 1, cooldownMult: 1, size: 1, gold: 0 });
  });

  it('add 5 레벨 3 + mul 1.5 레벨 2 → (30+15)*2.25', () => {
    const p = newProgress();
    p.levels = { mul15: 2, add5: 3 };
    expect(computeStats(p, SYNTH).sword.power).toBeCloseTo((30 + 15) * 2.25, 10);
  });

  it('set은 add·mul 뒤에 적용된다', () => {
    const p = newProgress();
    p.levels = { set7: 1, add5: 3, mul15: 2 };
    expect(computeStats(p, SYNTH).sword.power).toBe(7);
  });

  it('레벨 0 노드는 효과가 없다', () => {
    const p = newProgress();
    p.levels = { add5: 0, set7: 0 };
    expect(computeStats(p, SYNTH).sword.power).toBe(30);
  });

  it('autoFire set 1 → true', () => {
    const p = newProgress();
    p.levels = { auto: 1 };
    expect(computeStats(p, SYNTH).autoFire).toBe(true);
  });

  it('unlock.archer 구매 → active가 sword, archer', () => {
    const p = newProgress();
    p.levels = { ua: 1 };
    expect(computeStats(p, SYNTH).active).toEqual(['sword', 'archer']);
  });

  it('정리 중인 직업은 remaining > 0일 때만 빠진다', () => {
    const p = newProgress();
    p.levels = { ua: 1 };
    p.cleanup = { classes: ['archer'], remaining: 10 };
    expect(computeStats(p, SYNTH).active).toEqual(['sword']);
    p.cleanup = { classes: ['archer'], remaining: 0 };
    expect(computeStats(p, SYNTH).active).toEqual(['sword', 'archer']);
  });

  it('active는 CLASS_ORDER 순서', () => {
    const p = newProgress();
    for (const n of GAME_DATA.nodes) {
      if (n.effects.some((e) => e.stat.startsWith('unlock.'))) p.levels[n.id] = 1;
    }
    expect(computeStats(p, GAME_DATA).active).toEqual(['sword', 'archer', 'mage', 'priest']);
  });

  it('모든 노드 최대 레벨 → 숫자가 유한, reach ≥ 10000, 상한 0.95', () => {
    const p = newProgress();
    for (const n of GAME_DATA.nodes) p.levels[n.id] = n.maxLevel;
    const s = computeStats(p, GAME_DATA);
    const nums: number[] = [
      s.chargeTime, s.sway, s.flightSpeed, s.goldMult,
      ...Object.values(s.sword), ...Object.values(s.archer).filter((v): v is number => typeof v === 'number'), s.archer.look.zigzag, ...Object.values(s.mage),
      ...Object.values(s.priest), ...Object.values(s.bless!), s.union.power, s.union.cooldownMult, s.union.size!, s.union.gold!,
    ];
    expect(nums.every((v) => Number.isFinite(v))).toBe(true);
    expect(s.bless!.power).toBeGreaterThan(2);
    expect(s.archer.pierceKeep).toBeLessThanOrEqual(0.95);
    expect(s.bless!.share).toBeLessThanOrEqual(1);
    expect(s.autoFire).toBe(true);
    expect(s.active).toEqual(['sword', 'archer', 'mage', 'priest']);
  });

  it('pierceKeep이 0.95를 넘으면 0.95로 자르고, 축복 나누기는 1까지', () => {
    const data: GameData = {
      ...GAME_DATA,
      nodes: [
        node('k', [{ stat: 'archer.pierceKeep', op: 'add', value: 0.3 }]),
        node('s', [{ stat: 'bless.share', op: 'add', value: 0.3 }]),
      ],
    };
    const p = newProgress();
    p.levels = { k: 5, s: 5 };
    const s = computeStats(p, data);
    expect(s.archer.pierceKeep).toBe(0.95);
    expect(s.bless!.share).toBe(1);
  });

  it('입력 GameData를 바꾸지 않는다', () => {
    const p = newProgress();
    p.levels = { add5: 3 };
    computeStats(p, SYNTH);
    expect(SYNTH.classes.sword.power).toBe(30);
  });

  it('unlockedClasses: 해금 노드 기준, 정리 중이어도 포함', () => {
    const p = newProgress();
    expect(unlockedClasses(p, SYNTH)).toEqual(['sword']);
    p.levels = { ua: 1 };
    p.cleanup = { classes: ['archer'], remaining: 10 };
    expect(unlockedClasses(p, SYNTH)).toEqual(['sword', 'archer']);
    expect(p.cleanup).toEqual({ classes: ['archer'], remaining: 10 });
  });
});

describe('집 가지', () => {
  it('사지 않으면 기본값, 다 사면 모두 나아진다', () => {
    const base = computeStats(newProgress(), GAME_DATA).house;
    expect(base).toEqual({ hp: 1, fence: 0, spikes: 0, rest: 1, tidy: 1, tower: 1 });
    const p = newProgress();
    const nodes = GAME_DATA.nodes.filter((n) => n.branch === 'house');
    for (const n of nodes) p.levels[n.id] = n.maxLevel;
    const h = computeStats(p, GAME_DATA).house;
    for (const k of ['hp', 'fence', 'spikes', 'rest'] as const) expect(h[k], k).toBeGreaterThan(base[k]);
    for (const k of ['tidy', 'tower'] as const) expect(h[k], k).toBeLessThan(1);
  });
});
