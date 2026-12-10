import { describe, expect, it } from 'vitest';
import { GAME_DATA as D } from '../../src/sim/data';
import { burnDemonic, createProjectile, stepProjectile } from '../../src/sim/projectiles';
import { newProgress } from '../../src/sim/progress';
import { computeStats } from '../../src/sim/stats';
import type { ClassId, Monster, PartyStats, SimEvent } from '../../src/sim/types';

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
/** 만충으로 쏘아 끝날 때까지. */
function shoot(cls: ClassId, s: PartyStats, ms: Monster[], slack = 0) {
  const p = createProjectile(1, cls, { ox: 0, oy: 0, bearing: 0, chargeRatio: 1, pitch: 0 }, { ...s, active: [cls], flightSpeed: 100 }, b, 0);
  const out: SimEvent[] = [];
  for (let i = 0; i < 3000 && p.alive; i++) stepProjectile(p, ms, { ...s, active: [cls], flightSpeed: 100 }, b, 0.1, slack, out);
  return { p, out };
}
/** 딱 power만큼의 힘으로 쏠 때 한 줄로 선 체력 hp 몬스터를 몇 마리 잡나. */
function line(cls: ClassId, s: PartyStats): number {
  const eq = { ...s, [cls]: { ...s[cls], power: 100 } } as PartyStats;
  const ms = Array.from({ length: 400 }, (_, i) => mk(20 + i * 30, 10));
  shoot(cls, eq, ms);
  return ms.filter((m) => !m.alive).length;
}

describe('직업 특징: 처음', () => {
  it('관통: 궁수 > 검사 > 마법사', () => {
    expect(line('archer', base)).toBeGreaterThan(line('sword', base));
    expect(line('sword', base)).toBeGreaterThan(line('mage', base));
    expect(shoot('mage', base, [mk(50, base.mage.power / 3), mk(80, 1)]).out.filter((e) => e.type === 'explode')).toHaveLength(1);
  });
  it('범위: 궁수 < 검사 < 마법사 폭발', () => {
    expect(base.archer.halfWidth).toBeLessThan(base.sword.halfWidth);
    expect(base.sword.halfWidth).toBeLessThan(base.mage.radius);
  });
  it('성직자: 일반 몬스터에게는 검사보다 약하고 악마속성에는 더 강하다', () => {
    expect(base.priest.power).toBeLessThan(base.sword.power);
    expect(base.priest.power * base.priest.demonMult).toBeGreaterThan(base.sword.power);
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
    expect(line('sword', full)).toBeLessThan(line('archer', full));
  });
  it('성직자는 거리·폭·악마속성 피해가 늘고, 다 키우면 길 끝까지 닿는다', () => {
    expect(full.priest.range).toBeGreaterThanOrEqual(b.roadLength);
    expect(base.priest.range).toBeLessThan(1500);
    expect(full.priest.halfWidth).toBeGreaterThan(base.priest.halfWidth);
    expect(full.priest.demonMult).toBeGreaterThan(base.priest.demonMult);
  });
});

describe('마법사: 뚫을 때 힘을 크게 잃는다', () => {
  const s = { ...base, mage: { power: 100, halfWidth: 1, radius: 4, cost: 2 } };
  it('쓰러뜨린 몬스터 체력의 cost배만큼 힘이 줄고, 남은 힘으로 또 터진다', () => {
    const ms = [mk(50, 20), mk(60, 20), mk(70, 100)];
    const { out, p } = shoot('mage', s, ms);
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

describe('성직자: 닿는 거리 안의 모두를 뚫고 지나간다', () => {
  const s = { ...base, priest: { ...base.priest, power: 10, demonMult: 4, range: 300, halfWidth: 3 } };
  it('힘이 줄지 않아 모두에게 같은 피해를 주고, 못 쓰러뜨려도 지나간다', () => {
    const ms = [mk(20, 100), mk(50, 10), mk(90, 100), mk(290, 100)];
    const { p } = shoot('priest', s, ms);
    expect(ms.map((m) => m.hp)).toEqual([90, 0, 90, 90]);
    expect(p.power).toBe(10);
  });
  it('range에서 끝나고 그 너머에는 닿지 않는다', () => {
    const ms = [mk(299, 5), mk(301, 5)];
    const { p } = shoot('priest', s, ms);
    expect(ms.map((m) => m.alive)).toEqual([false, true]);
    expect(p.d).toBe(300);
    expect(p.alive).toBe(false);
  });
  it('range가 아무리 커도 최대 사거리에서 끝난다', () => {
    expect(shoot('priest', { ...s, priest: { ...s.priest, range: 1e6 } }, []).p.d).toBeLessThanOrEqual(b.roadLength + b.yardRadius);
  });
  it('악마속성에는 demonMult배', () => {
    const m = mk(50, 100, { demonic: true });
    shoot('priest', s, [m]);
    expect(m.hp).toBe(60);
  });
  it('문지기와 결계에는 막힌다. 쓰러뜨리면 지나간다', () => {
    const wall = [mk(50, 100, { blocksRoad: true }), mk(80, 5)];
    expect(shoot('priest', s, wall).p.d).toBe(50);
    expect(wall[1].alive).toBe(true);
    const weak = [mk(50, 10, { blocksRoad: true }), mk(80, 5)];
    shoot('priest', s, weak);
    expect(weak[1].alive).toBe(false);
  });
  it('다가오는 몬스터(습격)를 한 물결에 두 번 때리지 않는다', () => {
    const m = mk(50, 100);
    const { out } = shoot('priest', s, [m], 5);
    expect(out.filter((e) => e.type === 'hit')).toHaveLength(1);
  });
});

describe('검사: 힘 절약', () => {
  it('sword.keep만큼 힘을 덜 쓴다', () => {
    const s = { ...base, sword: { power: 100, halfWidth: 2, keep: 0.4 } };
    const p = createProjectile(1, 'sword', { ox: 0, oy: 0, bearing: 0, chargeRatio: 1, pitch: 0 }, s, b, 0);
    stepProjectile(p, [mk(1, 50)], { ...s, flightSpeed: 100 }, b, 0.1, 0, []);
    expect(p.power).toBeCloseTo(70);
  });
});

describe('악마속성', () => {
  it('해골·악마·마왕과 문지기·결계', () => {
    const demonic = Object.entries(D.monsters).filter(([, m]) => m.demonic).map(([k]) => k).sort();
    expect(demonic).toEqual(['barrier', 'demon', 'demonLord', 'gatekeeper', 'skeleton']);
  });
  it('성역은 길을 막는 것(문지기·결계)을 태우지 않는다', () => {
    const s = { ...base, active: ['priest'] as ClassId[], priest: { ...base.priest, reach: 100, demonDps: 5 } };
    const ms = [mk(50, 20, { demonic: true }), mk(50, 20, { demonic: true, blocksRoad: true }), mk(50, 20)];
    burnDemonic(ms, s, 1, []);
    expect(ms.map((m) => m.hp)).toEqual([15, 20, 20]);
  });
});
