import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { newProgress } from '../../src/sim/progress';
import { REGIONS, applyRegionClears, clearBonus, playerLevel, regionAt, regionColor, regionGoldFactor, regionsClearedBy } from '../../src/sim/regions';

const DEG = Math.PI / 180;
const at = (deg: number, r: number) => ({ wx: r * Math.sin(deg * DEG), wy: r * Math.cos(deg * DEG) });

describe('지역 레벨', () => {
  it('북·동·서 × 들판·숲·황무지 아홉 구역, 레벨은 같은 방향에서 멀수록, 같은 거리에서 북 < 동 < 서', () => {
    expect(REGIONS.map((r) => r.id).sort()).toEqual(['east-forest', 'east-meadow', 'east-waste', 'north-forest', 'north-meadow', 'north-waste', 'west-forest', 'west-meadow', 'west-waste']);
    const lv = (id: string) => REGIONS.find((r) => r.id === id)!.level;
    for (const s of ['north', 'east', 'west']) expect(lv(`${s}-meadow`)).toBeLessThan(lv(`${s}-forest`));
    for (const s of ['north', 'east', 'west']) expect(lv(`${s}-forest`)).toBeLessThan(lv(`${s}-waste`));
    for (const z of ['meadow', 'forest', 'waste']) { expect(lv(`north-${z}`)).toBeLessThan(lv(`east-${z}`)); expect(lv(`east-${z}`)).toBeLessThan(lv(`west-${z}`)); }
  });

  it('같은 거리에서 동쪽·서쪽 적은 북쪽보다 훨씬 단단하다(서쪽 들판 ≈ 북쪽 숲 이상)', () => {
    const s = Object.fromEntries(GAME_DATA.sectors.map((x) => [x.id, x]));
    expect(s.east.hpMult).toBeGreaterThanOrEqual(4);
    expect(s.west.hpMult).toBeGreaterThanOrEqual(s.east.hpMult * 4);
  });

  it('자리의 구역: 왕국·앞마당·마왕성 고리는 구역이 아니다', () => {
    expect(regionAt(at(10, 800).wx, at(10, 800).wy)?.id).toBe('north-meadow');
    expect(regionAt(at(90, 2000).wx, at(90, 2000).wy)?.id).toBe('east-forest');
    expect(regionAt(at(270, 5000).wx, at(270, 5000).wy)?.id).toBe('west-waste');
    expect(regionAt(at(180, 800).wx, at(180, 800).wy)).toBeNull();
    expect(regionAt(at(0, 100).wx, at(0, 100).wy)).toBeNull();
    expect(regionAt(at(0, 8000).wx, at(0, 8000).wy)).toBeNull();
  });

  it('내 레벨은 산 노드 레벨의 합', () => {
    const p = newProgress();
    expect(playerLevel(p)).toBe(0);
    p.levels = { sword_root: 3, common_gold: 2 };
    expect(playerLevel(p)).toBe(5);
  });

  it('색: 권장보다 낮으면 빨강, 조금 위면 노랑, 넉넉히 위면 초록', () => {
    expect(regionColor(9, 10)).toBe('red');
    expect(regionColor(10, 10)).toBe('yellow');
    expect(regionColor(14, 10)).toBe('yellow');
    expect(regionColor(40, 10)).toBe('green');
  });

  it('초록 구역의 적은 골드가 절반, 나머지는 그대로', () => {
    const p = newProgress();
    const meadow = REGIONS.find((r) => r.id === 'north-meadow')!;
    expect(regionGoldFactor(meadow, p)).toBe(1);
    p.levels = { big: meadow.level + 1000 };
    expect(regionGoldFactor(meadow, p)).toBe(GAME_DATA.balance.regions.greenGold);
  });

  it('바깥 끝까지 날아가면 그 방향의 안쪽 구역까지 모두 깬다. 왕국 쪽은 아무것도 안 깬다', () => {
    expect(regionsClearedBy(10 * DEG, 1400)).toEqual([]);
    expect(regionsClearedBy(10 * DEG, 1500)).toEqual(['north-meadow']);
    expect(regionsClearedBy(90 * DEG, 4100)).toEqual(['east-meadow', 'east-forest']);
    expect(regionsClearedBy(180 * DEG, 9000)).toEqual([]);
  });

  it('처음 깬 구역만 보너스를 주고 기록한다', () => {
    const p = newProgress();
    const first = applyRegionClears(p, 10 * DEG, 4100);
    expect(first.cleared).toEqual(['north-meadow', 'north-forest']);
    expect(first.bonus).toBeCloseTo(clearBonus(REGIONS.find((r) => r.id === 'north-meadow')!) + clearBonus(REGIONS.find((r) => r.id === 'north-forest')!));
    expect(p.regionsCleared).toEqual(['north-meadow', 'north-forest']);
    const again = applyRegionClears(p, 10 * DEG, 4100);
    expect(again).toEqual({ cleared: [], bonus: 0 });
  });

  it('먼 구역일수록 보너스가 크다', () => {
    const b = (id: string) => clearBonus(REGIONS.find((r) => r.id === id)!);
    expect(b('north-forest')).toBeGreaterThan(b('north-meadow'));
    expect(b('west-meadow')).toBeGreaterThan(b('north-meadow'));
  });
});

describe('지역 레벨을 판에 반영', () => {
  it('판 결과에 쏜 방위가 있으면 처음 깬 구역 보너스를 골드에 더하고 알려 준다', async () => {
    const { applyRunResult } = await import('../../src/sim/progress');
    const p = newProgress();
    const base = { kills: 0, gold: 0, demonLordKilled: false, landmarksKilled: [] };
    const r = applyRunResult(p, { ...base, distance: 1600, bearing: 10 * DEG }, GAME_DATA);
    expect(r.regions).toEqual(['north-meadow']);
    expect(r.regionBonus).toBeGreaterThan(0);
    expect(p.gold).toBeCloseTo(r.bestBonus + r.regionBonus);
    expect(applyRunResult(p, { ...base, distance: 1600, bearing: 10 * DEG }, GAME_DATA).regions).toEqual([]);
  });

  it('초록 구역의 들판 적은 골드가 절반이다', async () => {
    const { corridorMonsters } = await import('../../src/sim/field');
    const p = newProgress();
    const fresh = corridorMonsters(5, 0, 0, 10 * DEG, GAME_DATA, p).filter((m) => m.key.includes(':') && !m.key.startsWith('ward'));
    p.levels = { big: 1000 };
    const easy = corridorMonsters(5, 0, 0, 10 * DEG, GAME_DATA, p);
    const byKey = new Map(easy.map((m) => [m.key, m]));
    const inMeadow = fresh.filter((m) => regionAt(m.wx, m.wy)?.id === 'north-meadow');
    expect(inMeadow.length).toBeGreaterThan(0);
    for (const m of inMeadow) expect(byKey.get(m.key)!.gold).toBeCloseTo(m.gold * GAME_DATA.balance.regions.greenGold);
  });
});
