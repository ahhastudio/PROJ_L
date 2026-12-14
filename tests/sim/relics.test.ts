import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { GAME_DATA as data } from '../../src/sim/data';
import { newProgress } from '../../src/sim/progress';
import { computeStats } from '../../src/sim/stats';
import { ownedRelics } from '../../src/sim/relics';

const manifest = JSON.parse(readFileSync(new URL('../../public/assets/relics/manifest.json', import.meta.url), 'utf8')) as { id: string; rarity: string }[];

describe('relic data', () => {
  it('40종, 아이콘 목록과 같은 ID와 등급', () => {
    expect(data.relics.map((r) => [r.id, r.rarity])).toEqual(manifest.map((m) => [m.id, m.rarity]));
  });
  it('얻는 곳이 모두 게임에 있고, 상자마다 유물은 하나', () => {
    for (const r of data.relics) {
      if (r.source.kind === 'landmark') expect(data.landmarks.some((l) => l.id === r.source.id), r.id).toBe(true);
      if (r.source.kind === 'wonder') expect(data.wonders.some((w) => w.id === r.source.id), r.id).toBe(true);
    }
    const chests = data.landmarks.filter((l) => l.kind === 'chest');
    for (const c of chests) expect(data.relics.filter((r) => r.source.id === c.id), c.id).toHaveLength(1);
  });
  it('일반은 보이는 상자, 희귀는 숨은 상자', () => {
    const src = (rar: string) => data.relics.filter((r) => r.rarity === rar).map((r) => data.landmarks.find((l) => l.id === r.source.id)!);
    expect(src('common').every((l) => l.kind === 'chest' && !l.hidden)).toBe(true);
    expect(src('rare').every((l) => l.kind === 'chest' && l.hidden)).toBe(true);
  });
  it('2단계 유물은 아직 효과가 없다', () => {
    for (const r of data.relics) if (r.phase2) expect(r.effects, r.id).toEqual([]);
    expect(data.relics.filter((r) => r.phase2)).toHaveLength(16);
  });
});

describe('ownership and stats', () => {
  it('처음에는 하나도 없다', () => {
    expect(ownedRelics(newProgress(), data)).toEqual([]);
  });
  it('거인의 유골을 쓰러뜨리면 태초 거인의 대검: 공격력 ×1.25', () => {
    const p = newProgress();
    const base = computeStats(p, data).sword.power;
    p.wondersDone.push('bones');
    expect(ownedRelics(p, data).map((r) => r.id)).toEqual(['primordial_greatsword']);
    expect(computeStats(p, data).sword.power).toBeCloseTo(base * 1.25);
  });
  it('성이 무너지면 초대 국왕의 왕관', () => {
    const p = newProgress();
    p.castleFallen = true;
    expect(ownedRelics(p, data).map((r) => r.id)).toEqual(['first_king_crown']);
  });
  it('상자를 열면 그 유물 효과가 붙는다', () => {
    const p = newProgress();
    const relic = data.relics.find((r) => r.id === 'wind_dagger')!;
    const base = computeStats(p, data).flightSpeed;
    p.landmarksDone.push(relic.source.id);
    expect(computeStats(p, data).flightSpeed).toBeCloseTo(base * 1.06);
  });
  it('새 능력치는 기본값이 있고 유물로 바뀐다', () => {
    const p = newProgress();
    expect(computeStats(p, data).relic).toEqual({ critChance: 0, critDamage: 1.5, boostFull: 1, boostAuto: 1, boostSun: 1, greed: 0, costMult: 1, bossMult: 1, reachPower: 0, yardIncome: 0 });
    for (const id of ['hawk_ring', 'fang_necklace', 'merchant_seal', 'black_knight_helm']) p.landmarksDone.push(data.relics.find((r) => r.id === id)!.source.id);
    const s = computeStats(p, data).relic!;
    expect([s.critChance, s.critDamage, s.costMult, s.bossMult]).toEqual([0.08, 2, 0.95, 1.3]);
  });
});
