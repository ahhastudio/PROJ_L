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

import { relicHitMult, greedMult, launchBoost, roll } from '../../src/sim/relics';
import { applyRunResult, buyNode, nodeCost, nodePrice } from '../../src/sim/progress';
import type { Monster, RelicStats } from '../../src/sim/types';

const BASE: RelicStats = { critChance: 0, critDamage: 1.5, boostFull: 1, boostAuto: 1, boostSun: 1, greed: 0, costMult: 1, bossMult: 1, reachPower: 0, yardIncome: 0 };
const mon = (o: Partial<Monster> = {}) => ({ id: 3, d: 0, boss: false, blocksRoad: false, ...o }) as Monster;

describe('relic combat hooks', () => {
  it('roll은 같은 입력에 같은 값, 0..1', () => {
    expect(roll(5, 9)).toBe(roll(5, 9));
    const vs = Array.from({ length: 2000 }, (_, i) => roll(i, 1));
    expect(Math.min(...vs)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...vs)).toBeLessThan(1);
    const share = vs.filter((v) => v < 0.1).length / vs.length;
    expect(share).toBeGreaterThan(0.07);
    expect(share).toBeLessThan(0.13);
  });
  it('발사 위력: 풀차지·자동·다섯 번째', () => {
    const r = { ...BASE, boostFull: 1.1, boostAuto: 1.15, boostSun: 1.5 };
    expect(launchBoost(r, 1, false, 0)).toBeCloseTo(1.1);
    expect(launchBoost(r, 0.7, true, 0)).toBeCloseTo(1.15);
    expect(launchBoost(r, 0.7, false, 4)).toBeCloseTo(1.5);
    expect(launchBoost(r, 0.7, false, 3)).toBe(1);
    expect(launchBoost(undefined, 1, true, 4)).toBe(1);
  });
  it('치명타: 확률 1이면 늘 배율, 0이면 없음', () => {
    expect(relicHitMult({ ...BASE, critChance: 1 }, 1, mon())).toBeCloseTo(1.5);
    expect(relicHitMult(BASE, 1, mon())).toBe(1);
    expect(relicHitMult(undefined, 1, mon())).toBe(1);
  });
  it('보스·벽에만 보스 배율, 멀수록 돌격창 배율', () => {
    const r = { ...BASE, bossMult: 1.3, reachPower: 0.03 };
    expect(relicHitMult(r, 1, mon({ boss: true }))).toBeCloseTo(1.3);
    expect(relicHitMult(r, 1, mon({ blocksRoad: true }))).toBeCloseTo(1.3);
    expect(relicHitMult(r, 1, mon({ d: 10000 }))).toBeCloseTo(1.3);
    expect(relicHitMult(r, 1, mon({ d: 0 }))).toBe(1);
  });
  it('탐욕의 왕관: 약 10% 처치가 두 배', () => {
    const r = { ...BASE, greed: 0.1 };
    const ms = Array.from({ length: 3000 }, (_, i) => greedMult(r, mon({ id: i })));
    expect(new Set(ms)).toEqual(new Set([1, 2]));
    const share = ms.filter((m) => m === 2).length / ms.length;
    expect(share).toBeGreaterThan(0.07);
    expect(share).toBeLessThan(0.13);
    expect(greedMult(undefined, mon())).toBe(1);
  });
});

describe('merchant seal and dwarf hammer', () => {
  it('상인의 인장: 노드 값 ×0.95, 실제로 그만큼 낸다', () => {
    const p = newProgress();
    const def = data.nodes.find((n) => n.id === 'sword_root')!;
    expect(nodePrice(p, def, data)).toBe(nodeCost(def, 0));
    p.landmarksDone.push(data.relics.find((r) => r.id === 'merchant_seal')!.source.id);
    const price = nodePrice(p, def, data);
    expect(price).toBe(Math.floor(nodeCost(def, 0) * 0.95));
    p.gold = price;
    expect(buyNode(p, 'sword_root', data)).toBe(true);
    expect(p.gold).toBe(0);
  });
  it('한 판 최고 골드를 기억한다', () => {
    const p = newProgress();
    const r = { distance: 100, kills: 1, gold: 500, demonLordKilled: false, landmarksKilled: [] };
    applyRunResult(p, r, data);
    applyRunResult(p, { ...r, gold: 200 }, data);
    expect(p.bestRunGold).toBe(500);
  });
});
