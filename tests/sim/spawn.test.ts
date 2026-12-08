import { describe, it, expect } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { generateMonsters, monsterGold, monsterHp } from '../../src/sim/spawn';

const D = GAME_DATA;
const SPECIAL = ['gatekeeper', 'barrier', 'demonLord'];

describe('generateMonsters', () => {
  const ms = generateMonsters(1, D);

  it('같은 씨앗은 같은 배열, 다른 씨앗은 다른 배열', () => {
    expect(generateMonsters(1, D)).toEqual(ms);
    expect(generateMonsters(2, D)).not.toEqual(ms);
  });
  it('d 오름차순, id는 배열 순번', () => {
    for (let i = 0; i < ms.length; i++) {
      expect(ms[i].id).toBe(i);
      if (i > 0) expect(ms[i].d).toBeGreaterThanOrEqual(ms[i - 1].d);
    }
  });
  it('모두 길 안, 처음 15m는 비어 있음', () => {
    for (const m of ms) expect(Math.abs(m.x)).toBeLessThanOrEqual(D.balance.roadHalf);
    expect(ms.filter((m) => m.d < 15)).toEqual([]);
  });
  it('구간별 일반 몬스터 수가 density x 길이/100', () => {
    for (const z of D.zones.zones) {
      const n = ms.filter((m) => !m.blocksRoad && m.d >= z.from && m.d < z.to).length;
      const want = z.density * (z.to - z.from) / 100;
      expect(Math.abs(n - want)).toBeLessThanOrEqual(want * 0.1);
      expect(ms.filter((m) => !m.blocksRoad && m.d >= z.from && m.d < z.to)
        .every((m) => z.types.includes(m.type))).toBe(true);
    }
  });
  it('문지기, 결계, 마왕', () => {
    const gk = ms.filter((m) => m.type === 'gatekeeper');
    expect(gk.map((m) => m.d)).toEqual(D.zones.gatekeepers);
    const b = ms.filter((m) => m.type === 'barrier');
    expect(b.map((m) => [m.d, m.x])).toEqual([[D.zones.barrierAt, 0]]);
    const l = ms.filter((m) => m.type === 'demonLord');
    expect(l.map((m) => [m.d, m.x])).toEqual([[D.zones.demonLordAt, 0]]);
    for (const m of ms.filter((m) => SPECIAL.includes(m.type))) expect(m.blocksRoad).toBe(true);
    expect(ms.filter((m) => m.blocksRoad).length).toBe(6);
  });
  it('필드 초기값과 도감 값', () => {
    for (const m of ms) {
      const def = D.monsters[m.type];
      expect(m.alive).toBe(true);
      expect(m.burned).toBe(false);
      expect(m.hp).toBe(m.maxHp);
      expect(m.maxHp).toBeCloseTo(monsterHp(m.type, m.d, D));
      expect(m.gold).toBeCloseTo(monsterGold(m.type, m.d, D));
      expect([m.radius, m.undead]).toEqual([def.radius, def.undead]);
    }
  });
  it('해골만 undead', () => {
    const types = new Set(ms.filter((m) => m.undead).map((m) => m.type));
    expect([...types]).toEqual(['skeleton']);
  });
});

describe('monsterHp / monsterGold', () => {
  it('goblin d=0은 baseHp x hpMult', () => {
    expect(monsterHp('goblin', 0, D)).toBe(D.balance.baseHp * D.monsters.goblin.hpMult);
    expect(monsterGold('goblin', 0, D)).toBe(D.balance.baseGold * D.monsters.goblin.goldMult);
  });
  it('끝에서도 유한하고 크다', () => {
    const hp = monsterHp('goblin', 10000, D);
    expect(Number.isFinite(hp)).toBe(true);
    // 수치 조정과 무관하게: 길 끝의 체력은 집 앞보다 1,000배 넘게 크다
    expect(hp).toBeGreaterThan(monsterHp('goblin', 0, D) * 1000);
  });
});
