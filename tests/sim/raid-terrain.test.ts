import { describe, expect, it } from 'vitest';
import { GAME_DATA as data } from '../../src/sim/data';
import { Horde } from '../../src/sim/horde';
import { RaidSim } from '../../src/sim/raid';
import { barrierDistance, raidTerrain } from '../../src/sim/raid-terrain';

describe('습격 지형', () => {
  it('공격 방향의 지역을 따르고, 같은 방향도 판마다 달라지며 같은 판은 재현된다', () => {
    for (const [i, theme] of ['default', 'autumn', 'kingdom', 'snow', 'default'].entries()) {
      const bearing = i * Math.PI / 2;
      const map = (seed: number) => raidTerrain(data, bearing, [bearing], seed);
      expect(map(1).theme).toBe(theme);
      expect(map(1)).toEqual(map(1));
      expect(map(1).obstacles).not.toEqual(map(2).obstacles);
    }
  });

  it('일반 습격과 보복대에서 동료 자리와 출발선을 비우고 장애물끼리 떨어뜨린다', () => {
    const { startMin } = data.balance.raid;
    let separation = Infinity, near = Infinity, far = 0;
    for (const foe of [null, 'knights', 'dragon', 'bones', 'allKnights'] as const) {
      for (let seed = 1; seed <= 16; seed++) {
        const { rocks, posts } = new RaidSim(data, seed % 4, seed, foe);
        expect(rocks.length).toBeGreaterThanOrEqual(4);
        const yard = Math.max(...posts.map(p => Math.hypot(p.x, p.y)));
        rocks.forEach(({ x, y, r }, i) => {
          near = Math.min(near, Math.hypot(x, y) - r - yard);
          far = Math.max(far, Math.hypot(x, y) + r);
          for (const k of rocks.slice(i + 1)) separation = Math.min(separation, Math.hypot(x - k.x, y - k.y) - k.r - r);
        });
      }
    }
    expect(near).toBeGreaterThanOrEqual(5 - 1e-6);
    expect(far).toBeLessThan(startMin);
    expect(separation).toBeGreaterThanOrEqual(.35);
  });

  it('각 장애물 바로 뒤에서 출발한 몬스터가 집에 도착한다', () => {
    const base = new RaidSim(data, 0, 1).monsters[0];
    for (let seed = 1; seed <= 12; seed++) {
      const { rocks, terrain } = new RaidSim(data, seed % 4, seed, seed % 3 === 0 ? 'allKnights' : null);
      const mobs = rocks.map(({ x, y, r }, id) => {
        const scale = 1 + (r + 1) / Math.hypot(x, y);
        return { ...base, id, wx: x * scale, wy: y * scale };
      });
      const horde = new Horde(mobs, terrain);
      const { walkSpeed } = data.balance.raid;
      for (let i = 0; i < 65 * 30 && mobs.some(m => m.alive); i++) {
        horde.step(1 / 30, i / 30, () => walkSpeed);
        for (const m of mobs) if (Math.hypot(m.wx, m.wy) < data.balance.yardRadius) m.alive = false;
      }
      expect(mobs.filter(m => m.alive), 'seed ' + seed).toHaveLength(0);
    }
  });

  it('지형에 닿기 전에는 같은 무리가 똑같이 직진하고, 막힌 앞줄만 양쪽으로 갈라진다', () => {
    const sim = new RaidSim(data, 0, 1);
    const start = [-32, -5, 5, 32].map((wx, id) => ({ ...sim.monsters[id], wx, wy: 90 }));
    const wall = { x: -12, y: 60, r: 4, dx: 1, dy: 0, length: 24 };
    const open = start.map(m => ({ ...m })), blocked = start.map(m => ({ ...m }));
    const free = new Horde(open, { ...sim.terrain, barriers: [] });
    const horde = new Horde(blocked, { ...sim.terrain, barriers: [wall] });
    for (let i = 0; i < 30 * 8; i++) {
      for (const crowd of [free, horde]) crowd.step(1 / 30, i / 30, () => 5);
      if (i === 120) expect(blocked).toEqual(open);
      for (const m of blocked) {
        const dx = Math.max(0, Math.abs(m.wx) - 12);
        expect(Math.hypot(dx, m.wy - 60)).toBeGreaterThanOrEqual(4 + m.radius - .001);
      }
    }
    expect(blocked[0]).toEqual(open[0]);
    expect(blocked[3]).toEqual(open[3]);
    expect(blocked[1].wx).toBeLessThan(-11);
    expect(blocked[2].wx).toBeGreaterThan(11);
    expect(open[1].wy).toBeLessThan(55);
    expect(open[2].wy).toBeLessThan(55);
  });
});

it('길게 붙은 벽의 중앙, 둥근 모서리, 열린 틈을 구분한다', () => {
  const wall = [{ x: -6, y: 20, dx: 1, dy: 0, length: 12, r: 2 }];
  expect(barrierDistance(wall, 0, 0, 0)).toBe(18);
  expect(barrierDistance(wall, 7, 0, 0)).toBeCloseTo(20 - Math.sqrt(3));
  expect(barrierDistance(wall, 8.1, 0, 0)).toBe(Infinity);
  expect(barrierDistance(wall, 0, 22.1, 0)).toBe(Infinity);
});
