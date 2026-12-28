import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { corridorMonsters, landmarkMonster } from '../../src/sim/field';
import { newProgress } from '../../src/sim/progress';
import { RaidSim } from '../../src/sim/raid';
import { monsterGold } from '../../src/sim/spawn';

const data = GAME_DATA;
const rad = (deg: number): number => (deg * Math.PI) / 180;

describe('fixed integer gold', () => {
  it('멀리 사는 마물일수록 집을 세게 때린다', () => {
    const power = ['goblin', 'wolf', 'spider', 'orc', 'skeleton', 'demon', 'golem'].map((t) => data.monsters[t].attack ?? 1);
    expect(power).toEqual([...power].sort((a, b) => a - b));
    expect(power[0]).toBe(1);
    expect(power[3]).toBeGreaterThanOrEqual(50);
  });

  it('monsterGold is a flat integer per field type', () => {
    const want: Record<string, number> = { goblin: 1, wolf: 1, spider: 2, orc: 3, skeleton: 4, golem: 6, demon: 9 };
    for (const [type, gold] of Object.entries(want)) expect(monsterGold(type, data)).toBe(gold);
    for (const type of Object.keys(data.monsters)) expect(Number.isInteger(monsterGold(type, data))).toBe(true);
  });

  it('a field goblin is worth 1 gold near home and far out in north, east and west', () => {
    let both = 0;   // 가까운 띠와 먼 띠 모두에 고블린이 있던 방향의 수
    for (const deg of [0, 90, 270]) {
      const ms = corridorMonsters(5, 0, 0, rad(deg), data, newProgress()).filter((m) => m.type === 'goblin');
      const near = ms.filter((m) => m.d < 60 && m.d > 20);
      const far = ms.filter((m) => m.d > 1300 && m.d < 1500);
      if (near.length && far.length) both++;
      for (const m of [...near, ...far]) expect(m.gold).toBe(1);
    }
    expect(both).toBeGreaterThan(0);
  });

  it('a landmark monster is worth its gold field', () => {
    for (const def of data.landmarks) {
      expect(Number.isInteger(def.gold)).toBe(true);
      expect(landmarkMonster(def, data).gold).toBe(def.gold);
    }
  });

  it('a raid unit is worth monsterGold(type) x share', () => {
    const stage = data.balance.raid.difficulty[2];
    const share = stage.budget / stage.count;
    const sim = new RaidSim(data, 2, 3);
    for (const m of sim.monsters.slice(0, 50)) expect(m.gold).toBeCloseTo(monsterGold(m.type, data) * share, 9);
  });
});
