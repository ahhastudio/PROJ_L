import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import {
  cellMonsters, clampToYard, corridorMonsters, landmarkMonster, maxShotDistance, monstersNear, normBearing,
  sectorAt, toLocal, toWorld, zoneAt,
} from '../../src/sim/field';
import { resolveBearing } from '../../src/sim/aim';
import { newProgress } from '../../src/sim/progress';
import { Rng } from '../../src/sim/rng';
import { monsterHp } from '../../src/sim/spawn';
import type { Monster } from '../../src/sim/types';

const data = GAME_DATA;
const b = data.balance;
const TAU = 2 * Math.PI;
const rad = (deg: number): number => (deg * Math.PI) / 180;

describe('toLocal / toWorld', () => {
  it('round-trips within 1e-9 for random origins and bearings', () => {
    const rng = new Rng(11);
    for (let i = 0; i < 30; i++) {
      const ox = rng.range(-14, 14), oy = rng.range(-14, 14), bearing = rng.range(-10, 10);
      const wx = rng.range(-9000, 9000), wy = rng.range(-9000, 9000);
      const l = toLocal(wx, wy, ox, oy, bearing);
      const w = toWorld(l.d, l.x, ox, oy, bearing);
      expect(Math.abs(w.wx - wx)).toBeLessThan(1e-9);
      expect(Math.abs(w.wy - wy)).toBeLessThan(1e-9);
    }
  });
  it('matches the bearing convention', () => {
    const a = toLocal(0, 100, 0, 0, 0);
    expect(a.d).toBeCloseTo(100, 9);
    expect(a.x).toBeCloseTo(0, 9);
    const e = toLocal(100, 0, 0, 0, Math.PI / 2);
    expect(e.d).toBeCloseTo(100, 9);
    expect(e.x).toBeCloseTo(0, 9);
    expect(toLocal(5, 100, 0, 0, 0).x).toBe(5);
    const o = toLocal(3, 96, 3, -4, 0);
    expect(o.d).toBeCloseTo(100, 9);
    expect(o.x).toBeCloseTo(0, 9);
  });
});

describe('clampToYard', () => {
  it('pulls points outside the fence onto the fence circle', () => {
    const c = clampToYard(30, 40, b);
    expect(Math.hypot(c.wx, c.wy)).toBeCloseTo(b.yardRadius, 9);
    expect(c.wx / c.wy).toBeCloseTo(30 / 40, 9);
  });
  it('pushes points inside the house out to the house circle', () => {
    const c = clampToYard(-1, 2, b);
    expect(Math.hypot(c.wx, c.wy)).toBeCloseTo(b.houseRadius, 9);
    expect(c.wx / c.wy).toBeCloseTo(-0.5, 9);
  });
  it('moves the exact origin houseRadius away', () => {
    const c = clampToYard(0, 0, b);
    expect(Math.hypot(c.wx, c.wy)).toBeCloseTo(b.houseRadius, 9);
  });
  it('leaves points between house and fence unchanged', () => {
    const r = (b.houseRadius + b.yardRadius) / 2;
    expect(clampToYard(r * 0.6, -r * 0.8, b)).toEqual({ wx: r * 0.6, wy: -r * 0.8 });
  });
});

describe('normBearing / zoneAt / sectorAt', () => {
  it('normalises into [0, 2π)', () => {
    expect(normBearing(-0.1)).toBeCloseTo(TAU - 0.1, 12);
    expect(normBearing(7)).toBeCloseTo(7 - TAU, 12);
    expect(normBearing(0)).toBe(0);
    expect(normBearing(TAU)).toBe(0);
  });
  it('zone boundaries', () => {
    expect(zoneAt(199.9, data).id).toBe('yard');
    expect(zoneAt(200, data).id).toBe('meadow');
    expect(zoneAt(9999, data).id).toBe('castle');
    expect(zoneAt(20000, data).id).toBe('castle');
  });
  it('four sectors and their boundaries', () => {
    const at = (deg: number): string => sectorAt(rad(deg), data).id;
    expect(at(0)).toBe('north');
    expect(at(90)).toBe('east');
    expect(at(180)).toBe('south');
    expect(at(270)).toBe('west');
    expect(at(-45)).toBe('north');
    expect(at(45)).toBe('east');
    expect(at(149)).toBe('east');
    expect(at(150)).toBe('south');
    expect(at(209)).toBe('south');
    expect(at(210)).toBe('west');
    expect(at(315)).toBe('north');
    expect(at(359)).toBe('north');
  });
});

describe('cellMonsters', () => {
  const cellsAround = (): [number, number][] => {
    const out: [number, number][] = [];
    for (let cx = -6; cx <= 5; cx++) for (let cy = -6; cy <= 5; cy++) out.push([cx, cy]);
    return out;
  };

  it('is deterministic and depends on seed and cell', () => {
    expect(cellMonsters(5, 3, 4, data)).toEqual(cellMonsters(5, 3, 4, data));
    let diffSeed = 0, diffCell = 0;
    for (let i = 0; i < 10; i++) {
      const a = cellMonsters(i + 1, 3, 4 + i, data);
      if (JSON.stringify(a) !== JSON.stringify(cellMonsters(i + 101, 3, 4 + i, data))) diffSeed++;
      if (JSON.stringify(a.map((m) => [m.wx, m.wy])) !== JSON.stringify(cellMonsters(i + 1, 4, 4 + i, data).map((m) => [m.wx, m.wy]))) diffCell++;
    }
    expect(diffSeed).toBeGreaterThanOrEqual(8);
    expect(diffCell).toBeGreaterThanOrEqual(8);
  });

  it('keeps monsters near their cell, outside the safe radius, with unique keys', () => {
    const keys = new Set<string>();
    let total = 0;
    for (const [cx, cy] of cellsAround()) {
      for (const m of cellMonsters(9, cx, cy, data)) {
        total++;
        const lo = (v: number) => v * b.cellSize - b.packSpread;
        const hi = (v: number) => (v + 1) * b.cellSize + b.packSpread;
        expect(m.wx).toBeGreaterThanOrEqual(lo(cx));
        expect(m.wx).toBeLessThanOrEqual(hi(cx));
        expect(m.wy).toBeGreaterThanOrEqual(lo(cy));
        expect(m.wy).toBeLessThanOrEqual(hi(cy));
        const r = Math.hypot(m.wx, m.wy);
        expect(r).toBeGreaterThanOrEqual(b.safeRadius);
        expect(r).toBeLessThanOrEqual(b.roadLength);
        expect(m.key.startsWith(`${cx}:${cy}:`)).toBe(true);
        expect(keys.has(m.key)).toBe(false);
        keys.add(m.key);
        expect([m.d, m.x]).toEqual([0, 0]);
        expect(m.hp).toBe(m.maxHp);
        expect(m.alive).toBe(true);
      }
    }
    expect(total).toBeGreaterThan(50);
  });

  it('applies the sector hp multiplier on top of the north baseline', () => {
    const west = data.sectors.find((s) => s.id === 'west')!;
    let n = 0;
    for (let cy = -2; cy <= 1; cy++) {
      for (const m of cellMonsters(3, -30, cy, data)) {
        n++;
        const r = Math.hypot(m.wx, m.wy);
        expect(m.maxHp).toBeCloseTo(monsterHp(m.type, r, data) * west.hpMult * data.balance.field.hp, 6);
      }
    }
    expect(n).toBeGreaterThan(0);
  });
});

describe('monstersNear', () => {
  it('returns exactly the monsters within the radius, across cell borders', () => {
    const seed = 21;
    const all: Monster[] = [];
    for (let cx = -3; cx <= 3; cx++) for (let cy = -3; cy <= 3; cy++) all.push(...cellMonsters(seed, cx, cy, data));
    const rng = new Rng(4);
    for (let i = 0; i < 20; i++) {
      // 칸 경계 근처를 일부러 고른다
      const wx = Math.round(rng.range(-2, 2)) * b.cellSize + rng.range(-3, 3);
      const wy = Math.round(rng.range(-2, 2)) * b.cellSize + rng.range(-3, 3);
      const radius = rng.range(5, 40);
      const want = all.filter((m) => Math.hypot(m.wx - wx, m.wy - wy) <= radius).map((m) => m.key).sort();
      const got = monstersNear(seed, wx, wy, radius, data).map((m) => m.key).sort();
      expect(got).toEqual(want);
    }
  });
});

describe('corridorMonsters', () => {
  const progress = newProgress();
  const field = (ms: Monster[]) => ms.filter((m) => !m.key.startsWith('ward:') && !m.key.startsWith('landmark:') && m.key !== 'lord');

  it('is sorted by d, keeps field monsters inside the corridor and numbers ids', () => {
    for (const bearing of [0, 1.1, 4.2, 5.9]) {
      const ms = corridorMonsters(7, 3, -4, bearing, data, progress);
      ms.forEach((m, i) => {
        expect(m.id).toBe(i);
        if (i > 0) expect(m.d).toBeGreaterThanOrEqual(ms[i - 1].d);
        expect(m.d).toBeGreaterThan(0);
        expect(m.d).toBeLessThanOrEqual(maxShotDistance(b));
      });
      expect(field(ms).length).toBeGreaterThan(20);
      for (const m of field(ms)) {
        expect(Math.abs(m.x)).toBeLessThanOrEqual(b.corridorHalf);
        const l = toLocal(m.wx, m.wy, 3, -4, bearing);
        expect(m.d).toBeCloseTo(l.d, 9);
        expect(m.x).toBeCloseTo(l.x, 9);
      }
      expect(new Set(ms.map((m) => m.key)).size).toBe(ms.length);
    }
  });

  it('includes the ward rings and the demon castle barrier as road blockers', () => {
    const ms = corridorMonsters(7, 0, 0, 0, data, progress);
    const wards = ms.filter((m) => m.key.startsWith('ward:'));
    const radii = [...data.zones.gatekeepers, data.zones.barrierAt];
    expect(wards.map((m) => m.key)).toEqual(radii.map((r) => `ward:${r}`));
    expect(wards.map((m) => m.type)).toEqual(['gatekeeper', 'gatekeeper', 'gatekeeper', 'gatekeeper', 'barrier']);
    for (const [i, m] of wards.entries()) {
      expect(m.blocksRoad).toBe(true);
      expect(m.x).toBe(0);
      expect(m.d).toBeCloseTo(radii[i], 9);
      expect(Math.hypot(m.wx, m.wy)).toBeCloseTo(radii[i], 6);
      expect(m.maxHp).toBeCloseTo(monsterHp(m.type, radii[i], data), 6);
    }
  });

  it('has open sea instead of a barrier away from the demon castle', () => {
    for (const bearing of [.2, 1, 2.2, 5]) {
      expect(corridorMonsters(7, 0, 0, bearing, data, progress).some(m => m.type === 'barrier')).toBe(false);
    }
  });

  it('measures the ward distance from an off-centre origin', () => {
    const ms = corridorMonsters(7, 10, 0, 0, data, progress);
    for (const R of data.zones.gatekeepers) {
      const w = ms.find((m) => m.key === `ward:${R}`)!;
      expect(w.d).toBeCloseTo(Math.sqrt(R * R - 100), 9);
    }
  });

  it('includes the demon lord due north only', () => {
    const north = corridorMonsters(7, 0, 0, 0, data, progress).filter((m) => m.key === 'lord');
    expect(north).toHaveLength(1);
    expect(north[0].type).toBe('demonLord');
    expect(north[0].blocksRoad).toBe(false);
    expect(north[0].d).toBeCloseTo(data.zones.demonLordAt, 9);
    expect(corridorMonsters(7, 0, 0, Math.PI, data, progress).some((m) => m.key === 'lord')).toBe(false);
  });

  it('reaches the demon lord from the south edge of the yard', () => {
    expect(maxShotDistance(b)).toBe(b.roadLength + b.yardRadius);
    const lord = corridorMonsters(7, 0, -b.yardRadius, 0, data, progress).find((m) => m.key === 'lord');
    expect(lord).toBeDefined();
    expect(lord!.d).toBeCloseTo(data.zones.demonLordAt + b.yardRadius, 9);
  });

  it('includes a landmark when aimed at it, unless already done', () => {
    const def = data.landmarks[0];
    const bearing = rad(def.bearingDeg);
    const hit = corridorMonsters(7, 0, 0, bearing, data, progress).find((m) => m.key === `landmark:${def.id}`);
    expect(hit).toBeDefined();
    expect(hit!.type).toBe(def.kind);
    expect(hit!.d).toBeCloseTo(def.r, 6);
    const lm = landmarkMonster(def, data);
    expect(hit!.maxHp).toBe(lm.maxHp);
    expect(lm.maxHp).toBeCloseTo(b.baseHp * def.hpMult * Math.exp(b.hpGrowthPerMeter * def.r), 6);
    expect(lm.gold).toBe(def.gold);
    const done = { ...newProgress(), landmarksDone: [def.id] };
    expect(corridorMonsters(7, 0, 0, bearing, data, done).some((m) => m.key === `landmark:${def.id}`)).toBe(false);
  });

  it('field monsters agree with monstersNear at the same place', () => {
    const ms = field(corridorMonsters(13, -2, 6, 4.0, data, progress));
    for (const m of ms.slice(0, 40)) {
      const near = monstersNear(13, m.wx, m.wy, 0.001, data).find((n) => n.key === m.key);
      expect(near).toBeDefined();
      expect([near!.wx, near!.wy]).toEqual([m.wx, m.wy]);
    }
  });
});

describe('resolveBearing', () => {
  it('stays in [0, 2π) and equals normBearing(mouse) at ratio 0', () => {
    for (let i = 0; i < 100; i++) {
      const t = i * 0.37;
      const v = resolveBearing(-3 + i * 0.13, t, 1, 0.35, b);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(TAU);
    }
    expect(resolveBearing(-0.4, 2.3, 0, 0.35, b)).toBe(normBearing(-0.4));
  });
});
