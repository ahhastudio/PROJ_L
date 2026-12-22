import { describe, expect, it } from 'vitest';
import { blessMult, blessStats, Blessings, raidBlessing } from '../../src/sim/blessing';
import { computeStats } from '../../src/sim/stats';
import { companions, CompanionSim } from '../../src/sim/companions';
import { unionPower } from '../../src/sim/unions';
import { newProgress } from '../../src/sim/progress';
import { GAME_DATA as D } from '../../src/sim/data';
import type { PartyStats } from '../../src/sim/types';

const all = (): PartyStats => {
  const p = newProgress();
  p.levels = { archer_unlock: 1, mage_unlock: 1, priest_unlock: 1 };
  return computeStats(p, D);
};

describe('축복 배율', () => {
  it('세기 0이면 그대로, 1이면 일반 축복, 2이면 수동 완충', () => {
    expect(blessMult(1.3, 0)).toBe(1);
    expect(blessMult(1.3, 1)).toBeCloseTo(1.3);
    expect(blessMult(1.3, .5)).toBeCloseTo(1.15);
    expect(blessMult(1.3, 2)).toBeCloseTo(1.6);
  });
});

describe('blessStats', () => {
  const s = all();
  const b = s.bless!;
  it('받은 영웅만 공격력·범위가 오르고 다른 영웅은 그대로', () => {
    const t = blessStats(s, { archer: 1 });
    expect(t.archer.power).toBeCloseTo(s.archer.power * b.power);
    expect(t.archer.halfWidth).toBeCloseTo(s.archer.halfWidth * b.range);
    expect(t.sword).toEqual(s.sword);
    expect(t.mage).toEqual(s.mage);
    expect(t.haste).toEqual({ archer: b.speed });
  });
  it('마법사는 폭발 반경도 넓어진다', () => {
    const t = blessStats(s, { mage: 1 });
    expect(t.mage.radius).toBeCloseTo(s.mage.radius * b.range);
  });
  it('주인공이 받으면 차지 시간이 짧아진다', () => {
    const t = blessStats({ ...s, main: 'sword' }, { sword: 1 });
    expect(t.chargeTime).toBeCloseTo(s.chargeTime / b.speed);
    expect(blessStats({ ...s, main: 'sword' }, { archer: 1 }).chargeTime).toBe(s.chargeTime);
  });
  it('성직자 자신은 받지 않고 원본을 바꾸지 않는다', () => {
    const before = JSON.stringify(s);
    const t = blessStats(s, { priest: 1 });
    expect(t.blessed).toEqual({});
    expect(JSON.stringify(s)).toBe(before);
  });
  it('습격에서는 성직자가 있으면 모두 최대 세기', () => {
    const t = raidBlessing(s);
    expect(raidBlessing(t)).toBe(t);
    const partial = raidBlessing(blessStats(s, { sword: .5 }));
    expect(partial.sword.power).toBeCloseTo(t.sword.power);
    expect(partial.chargeTime).toBeCloseTo(t.chargeTime);
    expect(t.sword.power).toBeCloseTo(s.sword.power * b.power);
    expect(raidBlessing({ ...s, active: ['sword'] }).sword.power).toBe(s.sword.power);
  });
});

describe('Blessings 시계', () => {
  it('공유받은 동료를 돌아가며 직접 축복하고 약한 공유는 강한 축복을 연장하지 않는다', () => {
    const s = all(), g = new Blessings();
    s.bless!.share = .5;
    for (const cls of ['sword', 'archer', 'mage'] as const) {
      expect(g.neediest(s)).toBe(cls);
      g.bless(cls, 1, s);
      g.step(1);
    }
    expect(g.remaining().sword).toBe(s.bless!.time - 3);
    expect(g.neediest(s)).toBe('sword');
  });
  it('시간이 다 되면 끝나고, 다시 받으면 시간이 처음으로 돌아간다', () => {
    const s = all(), g = new Blessings();
    expect(g.bless('sword', 1, s)).toEqual(['sword']);
    g.step(s.bless!.time - 1);
    expect(g.remaining().sword).toBeCloseTo(1);
    g.bless('sword', .5, s);
    expect(g.remaining().sword).toBeCloseTo(s.bless!.time);
    expect(g.strengths().sword).toBe(1);          // 더 센 쪽이 남는다
    expect(g.step(s.bless!.time + .1)).toBe(true);
    expect(g.strengths()).toEqual({});
  });
  it('성직자·미고용 영웅은 받을 수 없다', () => {
    const s = { ...all(), active: ['sword', 'priest'] as PartyStats['active'] };
    const g = new Blessings();
    expect(g.bless('priest', 1, s)).toEqual([]);
    expect(g.bless('archer', 1, s)).toEqual([]);
  });
  it('나누기가 있으면 다른 영웅도 그 비율만큼', () => {
    const s = all();
    const g = new Blessings();
    expect(g.bless('sword', 1, { ...s, bless: { ...s.bless!, share: .3 } })).toEqual(['sword', 'archer', 'mage']);
    expect(g.strengths().archer).toBeCloseTo(.3);
  });
  it('자동 발사는 축복이 가장 먼저 끝나는 영웅을 고른다', () => {
    const s = all(), g = new Blessings();
    g.bless('sword', 1, s);
    g.step(1);
    g.bless('archer', 1, s);
    expect(g.neediest(s)).toBe('mage');
    g.bless('mage', 1, s);
    expect(g.neediest(s)).toBe('sword');
  });
});

describe('성직자 동료와 합동기', () => {
  it('동료 성직자는 골드 없이 bless.every마다 차례가 온다', () => {
    const s = { ...all(), main: 'sword' as const };
    expect(companions(s)).toContain('priest');
    const sim = new CompanionSim(D);
    const turns = [] as { cls: string; gold: number }[];
    for (let t = 0; t < s.bless!.every * 2 + 1; t += .5) turns.push(...sim.step(.5, s, true));
    const priest = turns.filter((x) => x.cls === 'priest');
    expect(priest.length).toBeGreaterThanOrEqual(1);
    expect(priest.every((x) => x.gold === 0)).toBe(true);
  });
  it('축복받은 동료는 더 자주 쏜다', () => {
    const s = { ...all(), main: 'sword' as const };
    const count = (st: PartyStats) => {
      const sim = new CompanionSim(D);
      let n = 0;
      for (let t = 0; t < 60; t += .25) n += sim.step(.25, st, true).filter((x) => x.cls === 'archer').length;
      return n;
    };
    expect(count(blessStats(s, { archer: 1 }))).toBeGreaterThan(count(s));
  });
  it('성직자가 낀 합동기는 나머지 힘의 합 × 축복 공격력', () => {
    const s = all();
    const spec = { members: ['sword', 'priest'] as PartyStats['active'], powerMult: 1 } as Parameters<typeof unionPower>[0];
    const solo = { members: ['sword'] as PartyStats['active'], powerMult: 1 } as Parameters<typeof unionPower>[0];
    for (const k of [.3, 1]) {
      expect(unionPower(spec, blessStats(s, { sword: k }), 1, D.balance)).toBeCloseTo(unionPower(spec, s, 1, D.balance));
    }
    expect(unionPower(spec, s, 1, D.balance)).toBeCloseTo(unionPower(solo, s, 1, D.balance) * s.bless!.power);
  });
});

describe('성직자 수동 완충과 현무', () => {
  it('증가분만 두 배로 적용하고 동료 축복과 99% 충전을 구분한다', () => {
    const base = all();
    for (const [manual, ratio, k] of [[true, 1, 2], [true, .99, .99], [false, 1, 1]] as const) {
      const g = new Blessings();
      expect(g.bless('sword', ratio, base, manual)).toEqual(['sword']);
      const s = g.apply(base);
      expect(s.sword.power / base.sword.power).toBeCloseTo(1 + .3*k);
      expect(s.haste!.sword).toBeCloseTo(1 + .15*k);
      expect(s.sword.halfWidth / base.sword.halfWidth).toBeCloseTo(1 + .15*k);
      expect(g.remaining().sword).toBe(12);
      expect(raidBlessing(s).sword.power).toBeCloseTo(base.sword.power * 1.3);
    }
  });

  it('각성 전에는 공유 비율을 사용하고, 완충을 약한 축복으로 연장하지 않는다', () => {
    const s = all(), g = new Blessings();
    s.bless!.share = .3;
    s.union.spiritLevels = { priest: 4 };
    g.bless('sword', 1, s, true);
    expect(g.strengths()).toEqual({ sword: 2, archer: .6, mage: .6 });
    g.step(3);
    g.bless('sword', .5, s, true);
    expect(g.remaining().sword).toBe(9);
  });

  it('각성해도 수동 완충 때만 전원에게 주고, 성직자와 정리 중인 동료는 제외한다', () => {
    const s = all();
    s.union.beasts = ['priest'];
    for (const [ratio, manual] of [[1, false], [.99, true]] as const) {
      expect(new Blessings().bless('archer', ratio, s, manual)).toEqual(['archer']);
    }
    const g = new Blessings();
    g.bless('archer', 1, s, true);
    expect(g.strengths()).toEqual({ sword: 2, archer: 2, mage: 2 });
    g.clear();
    s.active = ['priest', 'archer', 'mage'];
    expect(g.bless('archer', 1, s, true)).toEqual(['archer', 'mage']);
    g.step(12);
    expect(g.strengths()).toEqual({});
  });
});
