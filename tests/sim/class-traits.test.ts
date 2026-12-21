import { describe, expect, it } from 'vitest';
import { GAME_DATA as D } from '../../src/sim/data';
import { createProjectile, stepProjectile } from '../../src/sim/projectiles';
import { newProgress } from '../../src/sim/progress';
import { computeStats } from '../../src/sim/stats';
import type { Balance, ClassId, Monster, PartyStats, SimEvent } from '../../src/sim/types';
import { NO_BONUS_B } from '../helpers/no-full-bonus';

const b = D.balance;
const at = (levels: Record<string, number>): PartyStats => computeStats({ ...newProgress(), levels }, D);
const base = at({});
const full = at(Object.fromEntries(D.nodes.map((n) => [n.id, n.maxLevel])));

let id = 1;
function mk(d: number, hp: number, over: Partial<Monster> = {}): Monster {
  return {
    id: id++, key: `t${id}`, type: 't', d, x: 0, wx: 0, wy: d, hp, maxHp: hp, gold: 3, radius: 0.5, height: 2,
    demonic: false, blocksRoad: false, alive: true, burned: false, ...over,
  };
}
/** 만충으로 쏘아 끝날 때까지. bb를 주면 그 밸런스로(완충 보너스 끄기 등). */
function shoot(cls: ClassId, s: PartyStats, ms: Monster[], slack = 0, bb: Balance = b) {
  const p = createProjectile(1, cls, { ox: 0, oy: 0, bearing: 0, chargeRatio: 1, pitch: 0 }, { ...s, active: [cls], flightSpeed: 100 }, bb, 0);
  const out: SimEvent[] = [];
  for (let i = 0; i < 3000 && p.alive; i++) stepProjectile(p, ms, { ...s, active: [cls], flightSpeed: 100 }, bb, 0.1, slack, out);
  return { p, out };
}
/** 딱 power만큼의 힘으로 쏠 때 한 줄로 선 체력 hp 몬스터를 몇 마리 잡나. */
function line(cls: ClassId, s: PartyStats, hp = 10): number {
  const eq = { ...s, [cls]: { ...s[cls], power: 100 } } as PartyStats;
  const ms = Array.from({ length: 400 }, (_, i) => mk(20 + i * 30, hp));
  shoot(cls, eq, ms);
  return ms.filter((m) => !m.alive).length;
}

describe('직업 특징: 처음', () => {
  it('관통: 궁수 > 검사 > 마법사', () => {
    expect(line('archer', base)).toBeGreaterThan(line('sword', base));
    expect(line('sword', base)).toBeGreaterThan(line('mage', base));
    // 완충은 power × fullChargeBonus로 쏜다.
    const fullPower = base.mage.power * (b.fullChargeBonus ?? 1);
    expect(shoot('mage', base, [mk(50, fullPower / 3), mk(80, 1)]).out.filter((e) => e.type === 'explode')).toHaveLength(1);
  });
  it('범위: 궁수 < 검사 < 마법사 폭발', () => {
    expect(base.archer.halfWidth).toBeLessThan(base.sword.halfWidth);
    expect(base.sword.halfWidth).toBeLessThan(base.mage.radius);
  });
  it('성직자: 직접 치지 않고 축복으로 공격력·속도·범위를 올린다', () => {
    expect(base.priest.power).toBe(0);
    expect(base.bless!.power).toBeGreaterThan(1);
    expect(base.bless!.speed).toBeGreaterThan(1);
    expect(base.bless!.range).toBeGreaterThan(1);
  });
});

describe('직업 특징: 업그레이드', () => {
  it('궁수는 굵어지고(반폭 2.5m 이상) 관통이 더 세진다', () => {
    expect(full.archer.halfWidth).toBeGreaterThanOrEqual(2.5);
    expect(line('archer', full)).toBeGreaterThan(line('archer', base));
  });
  it('마법사는 더 많이 터지고 넓어진다', () => {
    expect(line('mage', full)).toBeGreaterThan(line('mage', base) * 3);
    expect(full.mage.radius).toBeGreaterThan(base.mage.radius * 2);
  });
  it('검사는 폭과 관통이 둘 다 늘되 관통은 궁수와 마법사 사이', () => {
    expect(full.sword.halfWidth).toBeGreaterThan(base.sword.halfWidth);
    expect(line('sword', full)).toBeGreaterThan(line('sword', base));
    // HP 10에서는 양쪽 모두 도로 끝까지 도달하므로 더 튼튼한 표적으로 관통을 비교한다.
    // 완충은 power × fullChargeBonus(2)라 표적 체력도 그만큼(25 → 50) 올린다.
    const hp = 25 * (b.fullChargeBonus ?? 1);
    const sword = line('sword', full, hp), archer = line('archer', full, hp), mage = line('mage', full, hp);
    // 관통 유지 최대 0.90(Pointy Tip +0.05/lv)으로 화살은 도로 끝(334마리)까지 간다. 검사는 그보다 적다.
    expect(archer).toBeLessThanOrEqual(334);
    expect(sword).toBeLessThan(archer);
    expect(sword).toBeGreaterThan(mage);
  });
  it('성직자는 축복의 공격력·속도·범위·시간이 는다', () => {
    for (const k of ['power', 'speed', 'range', 'time', 'share'] as const) expect(full.bless![k]).toBeGreaterThan(base.bless![k]);
    expect(full.bless!.every).toBeLessThan(base.bless!.every);
  });
});

describe('마법사: 뚫을 때 힘을 크게 잃는다', () => {
  const s = { ...base, mage: { power: 100, halfWidth: 1, radius: 4, cost: 2 } };
  it('쓰러뜨린 몬스터 체력의 cost배만큼 힘이 줄고, 남은 힘으로 또 터진다', () => {
    const ms = [mk(50, 20), mk(60, 20), mk(70, 100)];
    const { out, p } = shoot('mage', s, ms, 0, NO_BONUS_B);
    expect(out.filter((e) => e.type === 'explode')).toHaveLength(3);
    expect(ms.map((m) => m.hp)).toEqual([0, 0, 80]);
    expect(p.alive).toBe(false);
  });
  it('폭발에 휘말린 몬스터는 힘을 더 쓰지 않는다', () => {
    const ms = [mk(50, 20), mk(51, 90), mk(52, 90), mk(70, 60)];
    shoot('mage', s, ms);
    expect(ms.map((m) => m.alive)).toEqual([false, false, false, false]);
  });
  it('바로 앞 몬스터를 잡고 터져도 폭발 범위 안의 문지기를 건너뛰지 않는다', () => {
    for (const gap of [1, 2.5, 3.9]) {
      const gate = mk(50 + gap, 5000, { blocksRoad: true });
      const beyond = mk(80, 1);
      shoot('mage', s, [mk(50, 1), gate, beyond]);
      expect(gate.alive).toBe(true);
      expect(beyond.alive).toBe(true);
    }
  });
  it('못 쓰러뜨리면 거기서 끝난다(문지기도)', () => {
    for (const over of [{}, { blocksRoad: true }]) {
      const ms = [mk(50, 500, over), mk(80, 1)];
      shoot('mage', s, ms);
      expect(ms[1].alive).toBe(true);
    }
  });
});

describe('검사: 힘 절약', () => {
  it('sword.keep만큼 힘을 덜 쓴다', () => {
    const s = { ...base, sword: { power: 100, halfWidth: 2, keep: 0.4 } };
    const p = createProjectile(1, 'sword', { ox: 0, oy: 0, bearing: 0, chargeRatio: 1, pitch: 0 }, s, NO_BONUS_B, 0);
    stepProjectile(p, [mk(1, 50)], { ...s, flightSpeed: 100 }, NO_BONUS_B, 0.1, 0, []);
    expect(p.power).toBeCloseTo(70);
  });
});

describe('악마속성', () => {
  it('해골·악마·마왕과 문지기·결계', () => {
    const demonic = Object.entries(D.monsters).filter(([, m]) => m.demonic).map(([k]) => k).sort();
    expect(demonic).toEqual(['barrier', 'demon', 'demonLord', 'gatekeeper', 'skeleton']);
  });
});
