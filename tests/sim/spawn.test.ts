import { describe, it, expect } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { monsterGold, monsterHp } from '../../src/sim/spawn';

const D = GAME_DATA;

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
