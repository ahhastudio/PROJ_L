import { describe, expect, it } from 'vitest';
import { loadProgress, saveProgress, temporaryStorage } from '../../src/save/save';
import { cleanLandmarkLog, landmarkAchievements } from '../../src/sim/landmark-events';
import { GAME_DATA } from '../../src/sim/data';
import { corridorMonsters } from '../../src/sim/field';
import { CAT_CHASES, catChases, readGiantCat, wakesCat } from '../../src/sim/giant-cat';
import { applyRaidResult, applyRunResult, newProgress, raidReady } from '../../src/sim/progress';
import { RaidSim } from '../../src/sim/raid';
import { Rng } from '../../src/sim/rng';
import { RunSim } from '../../src/sim/run';
import { computeStats } from '../../src/sim/stats';
import type { ClassId, PartyStats, Progress, RunResult, WonderId } from '../../src/sim/types';
import { NO_BONUS_DATA } from '../helpers/no-full-bonus';

const data = GAME_DATA;
const at = (id: WonderId) => data.wonders.find((w) => w.id === id)!;
const result = (id: WonderId, state: 'hit' | 'fallen'): RunResult =>
  ({ distance: 100, kills: 0, gold: 0, demonLordKilled: false, landmarksKilled: [], wonders: { [id]: state } });

const chase: RunResult = { distance: 100, kills: 0, gold: 0, demonLordKilled: false, landmarksKilled: [], chased: true };

function shoot(id: WonderId, power: number, p: Progress = newProgress()) {
  // 가는 길의 들판 적은 빼고 볼거리만 남긴다(방향마다 다른 들판 세기와 상관없이 볼거리만 본다)
  const w = at(id), bearing = Math.atan2(w.x, w.y);
  const base = computeStats(p, data);
  const stats: PartyStats = { ...base, sword: { ...base.sword, power } };
  const only = corridorMonsters(3, 0, 0, bearing, data, p).filter((m) => m.key.startsWith('wonder'));
  // power는 그대로 쏘는 힘(완충 보너스 끔): 볼거리 체력에 맞춘 문턱값을 검사한다.
  const sim = new RunSim(NO_BONUS_DATA, stats, only, { ox: 0, oy: 0, bearing, chargeRatio: 1, pitch: 0 });
  const gems: number[] = [];
  while (!sim.finished) for (const e of sim.step(1 / 60)) if (e.type === 'gems') gems.push(e.gold);
  return { ...sim.result(), gems };
}

describe('볼거리는 쏠 수 있는 목표', () => {
  it.each(['dwarf'] as const)('%s: 부수면 fallen, 엉뚱한 쪽이면 없음', (id) => {
    expect(shoot(id, 1e12).wonders?.[id]).toBe('fallen');
    const w = at(id);
    expect(corridorMonsters(3, 0, 0, Math.atan2(w.x, w.y) + 0.5, data, newProgress()).some((m) => m.key === `wonder:${id}`)).toBe(false);
  });
  it('힘이 모자라면 hit', () => { expect(shoot('dwarf', 10).wonders?.dwarf).toBe('hit'); });
  it('거인의 뼈는 아무리 세게 쏴도 부서지지 않고, 공격은 거기서 멈춘다', () => {
    for (const power of [10, 4e5, 1e12]) {
      const r = shoot('bones', power);
      expect(r.wonders?.bones).toBe('hit');
      expect(r.distance).toBeLessThanOrEqual(Math.hypot(at('bones').x, at('bones').y) + 1);
      expect(r.gold).toBe(0);
    }
  });
  it('용은 아무리 세게 쏴도 한 번에 쓰러지지 않는다', () => { for (const power of [4e5, 1e12]) expect(shoot('dragon', power).wonders?.dragon).toBe('hit'); });
  it('끝난 볼거리는 다시 나오지 않는다', () => {
    expect(shoot('dwarf', 1e12, { ...newProgress(), wondersDone: ['dwarf'] }).wonders?.dwarf).toBeUndefined();
  });
});

describe('랜드마크 달성과 습격 명령', () => {
  it('연속 공격으로 쓰러진 뒤에는 반격하지 않는다', () => {
    const p = newProgress();
    applyRunResult(p, result('bones', 'hit'), data);
    expect(p.giantCat).toEqual({ chases: 0 });
    expect(p.landmarkEvents?.bones).toBe('seen');
    expect(landmarkAchievements(p)).toEqual(['ACH_WAKE_GIANT']);
    for (let i = 0; i < CAT_CHASES; i++) applyRunResult(p, chase, data);
    applyRunResult(p, result('bones', 'hit'), data);
    expect(p.foePending).toBeNull();
    expect(p.giantCat).toBeUndefined();
    expect(landmarkAchievements(p)).toHaveLength(2);
  });

  it('옛 저장의 대기 기록은 업적으로 유지한다', () => {
    expect(cleanLandmarkLog({ tree: 'pending', bones: 'seen' })).toEqual({ tree: 'seen', bones: 'seen' });
  });

  it('결계를 맞히면 기사가, 성을 무너뜨리면 모든 기사가 온다', () => {
    const p = newProgress(), hit = { ...result('tree', 'hit'), castle: 'hit' as const };
    applyRunResult(p, hit, data);
    expect(p.foePending).toBe('knights');
    applyRunResult(p, { ...hit, castle: 'fallen' }, data);
    applyRunResult(p, hit, data);
    expect(p.foePending).toBe('allKnights');
    expect(landmarkAchievements(p)).toEqual(['ACH_ROYAL_RETALIATION', 'ACH_CASTLE_FALL']);
  });
});

describe('드워프 굴', () => {
  it('못 부숴도 깎은 만큼 보석이 나오고 판의 골드에 들어간다', () => {
    const r = shoot('dwarf', 6000);
    const gems = r.gems.reduce((a, b) => a + b, 0);
    expect(r.wonders?.dwarf).toBe('hit');
    expect(gems).toBeGreaterThan(0);
    expect(r.gold).toBeGreaterThanOrEqual(gems);
    expect(shoot('dwarf', 12000).gems.reduce((a, b) => a + b, 0)).toBeGreaterThan(gems);
  });
  it('부수면 큰돈, 한 번뿐', () => {
    expect(shoot('dwarf', 1e12).gold).toBeGreaterThan(shoot('dwarf', 6000).gold * 5);
    const p = newProgress();
    applyRunResult(p, result('dwarf', 'fallen'), data);
    expect(p.wondersDone).toEqual(['dwarf']);
  });
});

describe('우두머리가 이끄는 떼', () => {
  it('우두머리는 제 쪽에서 떼와 함께 온다. 마당에 닿으면 바로 실패', () => {
    const sim = new RaidSim(data, 0, 5, 'dragon');
    const w = at('dragon');
    expect(Math.sin(sim.bearing - Math.atan2(w.x, w.y))).toBeCloseTo(0, 6);
    const boss = sim.monsters.filter((m) => m.boss);
    expect(boss.map((m) => m.type)).toEqual(['dragon']);
    expect(sim.monsters.length).toBeGreaterThan(1000);
    boss[0].wx = 1; boss[0].wy = 1;
    sim.step(computeStats(newProgress(), data), 1 / 60);
    expect(sim.outcome).toBe('fail');
  });
});

describe('거인의 뼈', () => {
  it('검사가 혼자 가득 모아 쏜 공격만 고양이를 깨운다. 다른 공격도 뼈에서 멈춘다', () => {
    const w = at('bones'), bearing = Math.atan2(w.x, w.y), base = computeStats(newProgress(), data);
    const fire = (main: ClassId, chargeRatio: number, members: ClassId[] = []) => {
      const stats: PartyStats = { ...base, main, sword: { ...base.sword, power: 1e9 }, archer: { ...base.archer, power: 1e9 }, mage: { ...base.mage, power: 1e9 } };
      const launch = { ox: 0, oy: 0, bearing, chargeRatio, pitch: 0 };
      const sim = new RunSim(NO_BONUS_DATA, stats, corridorMonsters(3, 0, 0, bearing, data, newProgress()).filter(m => m.key === 'wonder:bones'), launch, members);
      while (!sim.finished) sim.step(1 / 60);
      const r = sim.result();
      expect(r.wonders?.bones).toBe(wakesCat(launch, main, members.length > 1) ? 'hit' : undefined);
      return r;
    };
    expect(fire('sword', 1).wonders?.bones).toBe('hit');
    for (const r of [fire('archer', 1), fire('mage', 1), fire('sword', 1, ['sword', 'archer'])]) {
      expect(r.wonders?.bones).toBeUndefined();
      expect(r.distance).toBeLessThanOrEqual(Math.hypot(w.x, w.y) + 1);
      const p = newProgress();
      applyRunResult(p, r, data);
      expect(p.giantCat).toBeUndefined();
      expect(p.landmarkEvents?.bones).toBeUndefined();
    }
  });
  it('맞히면 고양이가 깨고, 그때부터 뼈는 비어 있다', () => {
    const p = newProgress();
    applyRunResult(p, shoot('bones', 1e6), data);
    expect(p.giantCat).toEqual({ chases: 0 });
    expect(p.foePending).toBeNull();
    expect(p.wondersDone).toEqual([]);
    expect(shoot('bones', 1e12, p).wonders?.bones).toBeUndefined();
  });
  it('가득 모아 땅으로 쏜 공격만 쫓는다', () => {
    const shot = { ox: 0, oy: 0, bearing: 0, chargeRatio: 1, pitch: 0 }, p = { giantCat: { chases: 0 } };
    expect(catChases(p, shot)).toBe(true);
    expect(catChases({}, shot)).toBe(false);
    expect(catChases(p, { ...shot, chargeRatio: .6 })).toBe(false);
    expect(catChases(p, { ...shot, auto: true })).toBe(false);
    expect(catChases(p, { ...shot, sky: { slope: 1, end: 900 } })).toBe(false);
  });
  it('쫓은 횟수는 저장되고, 해골 대군을 기다리던 옛 저장은 고양이로 이어진다', () => {
    const p = newProgress(), kv = temporaryStorage();
    p.giantCat = { chases: 3 };
    saveProgress(kv, p);
    expect(loadProgress(kv, data).giantCat).toEqual({ chases: 3 });
    saveProgress(kv, { ...newProgress(), foePending: 'bones' });
    expect(loadProgress(kv, data)).toMatchObject({ foePending: null, giantCat: { chases: 0 } });
    expect(readGiantCat({ chases: 99 })).toEqual({ chases: CAT_CHASES - 1 });
    expect(readGiantCat({ chases: -1 })).toEqual({ chases: 0 });
    saveProgress(kv, { ...p, wondersDone: ['bones'] });
    expect(loadProgress(kv, data).giantCat).toBeUndefined();
  });
  it('밟은 무리는 이 판의 처치와 골드가 되고, 멀리 있거나 큰 대상은 그대로다', () => {
    const p = newProgress(), stats = computeStats(p, data), w = at('dwarf');
    const ms = corridorMonsters(3, 0, 0, Math.atan2(w.x, w.y), data, p), plain = ms.find(m => !m.population && !m.boss && !m.key.startsWith('wonder') && m.type !== 'chest' && m.type !== 'miniboss' && !m.blocksRoad)!;
    const sim = new RunSim(data, stats, ms, { ox: 0, oy: 0, bearing: Math.atan2(w.x, w.y), chargeRatio: 1, pitch: 0, cat: true });
    expect(sim.trample(ms, plain.wx + 500, plain.wy + 500, 5).some(e => e.type === 'kill' && e.monsterId === plain.id)).toBe(false);
    const kills = sim.trample(ms, plain.wx, plain.wy, 5).filter(e => e.type === 'kill');
    expect(plain.alive).toBe(false);
    expect(sim.result()).toMatchObject({ kills: kills.length, chased: true });
    expect(sim.result().gold).toBeGreaterThan(0);
    const hall = ms.find(m => m.key === 'wonder:dwarf')!;
    sim.trample(ms, hall.wx, hall.wy, 5);
    expect(hall.alive).toBe(true);
  });
  it('다 쫓아다니면 거인의 대검: 공격력이 영영 오른다', () => {
    const p = newProgress();
    const before = computeStats(p, data);
    applyRunResult(p, chase, data);
    expect(p.wondersDone).toEqual([]);
    applyRunResult(p, result('bones', 'hit'), data);
    for (let i = 0; i < CAT_CHASES; i++) { expect(p.wondersDone).toEqual([]); applyRunResult(p, chase, data); }
    expect(p.wondersDone).toEqual(['bones']);
    const after = computeStats(p, data);
    for (const c of ['sword', 'archer', 'mage', 'priest'] as const) expect(after[c].power).toBeCloseTo(before[c].power * data.balance.relicPower, 6);
  });
});

describe('반쯤 키운 파티의 싸움', () => {
  const fight = (foe: 'dragon' | 'bones', frac: number) => {
    const p = newProgress();
    for (const n of data.nodes) p.levels[n.id] = Math.ceil(n.maxLevel * frac);
    const st = computeStats(p, data), sim = new RaidSim(data, 0, 5, foe);
    while (sim.outcome === 'ongoing' && sim.time < 120) {
      sim.step(st, 1 / 60);
    }
    return sim.outcome;
  };
  it.each(['dragon', 'bones'] as const)('%s: 새 게임은 지고, 볼거리에 닿을 힘이면 막는다', (foe) => {
    expect(fight(foe, 0)).toBe('fail');
    expect(fight(foe, 0.7)).toBe('success');
  }, 60_000);
});
