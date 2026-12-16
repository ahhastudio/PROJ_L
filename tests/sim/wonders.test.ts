import { describe, expect, it } from 'vitest';
import { loadProgress, saveProgress, temporaryStorage } from '../../src/save/save';
import { cleanLandmarkLog, landmarkAchievements, raidStory } from '../../src/sim/landmark-events';
import { GAME_DATA } from '../../src/sim/data';
import { corridorMonsters } from '../../src/sim/field';
import { applyRaidResult, applyRunResult, newProgress, raidReady } from '../../src/sim/progress';
import { RaidSim } from '../../src/sim/raid';
import { Rng } from '../../src/sim/rng';
import { RunSim } from '../../src/sim/run';
import { computeStats } from '../../src/sim/stats';
import type { PartyStats, Progress, RunResult, WonderId } from '../../src/sim/types';

const data = GAME_DATA;
const at = (id: WonderId) => data.wonders.find((w) => w.id === id)!;
const result = (id: WonderId, state: 'hit' | 'fallen'): RunResult =>
  ({ distance: 100, kills: 0, gold: 0, demonLordKilled: false, landmarksKilled: [], wonders: { [id]: state } });

function shoot(id: WonderId, power: number, p: Progress = newProgress()) {
  // 가는 길의 들판 적은 빼고 볼거리만 남긴다(방향마다 다른 들판 세기와 상관없이 볼거리만 본다)
  const w = at(id), bearing = Math.atan2(w.x, w.y);
  const base = computeStats(p, data);
  const stats: PartyStats = { ...base, sword: { ...base.sword, power } };
  const only = corridorMonsters(3, 0, 0, bearing, data, p).filter((m) => m.key.startsWith('wonder'));
  const sim = new RunSim(data, stats, only, { ox: 0, oy: 0, bearing, chargeRatio: 1, pitch: 0 });
  const gems: number[] = [];
  while (!sim.finished) for (const e of sim.step(1 / 60)) if (e.type === 'gems') gems.push(e.gold);
  return { ...sim.result(), gems };
}

describe('볼거리는 쏠 수 있는 목표', () => {
  it.each(['tree', 'dwarf', 'dragon', 'bones'] as const)('%s: 부수면 fallen, 엉뚱한 쪽이면 없음', (id) => {
    expect(shoot(id, 1e12).wonders?.[id]).toBe('fallen');
    const w = at(id);
    expect(corridorMonsters(3, 0, 0, Math.atan2(w.x, w.y) + 0.5, data, newProgress()).some((m) => m.key === `wonder:${id}`)).toBe(false);
  });
  it('힘이 모자라면 hit', () => { expect(shoot('dragon', 4e5).wonders?.dragon).toBe('hit'); });
  it('끝난 볼거리는 다시 나오지 않는다', () => {
    expect(shoot('dwarf', 1e12, { ...newProgress(), wondersDone: ['dwarf'] }).wonders?.dwarf).toBeUndefined();
  });
});

describe('랜드마크 달성과 습격 명령', () => {
  it('명중은 한 번 기록하고 시청 여부와 무관하게 업적은 유지한다', () => {
    const p = newProgress(), kv = temporaryStorage();
    applyRunResult(p, result('tree', 'hit'), data);
    expect(p.landmarkEvents?.tree).toBeUndefined();
    applyRunResult(p, result('tree', 'fallen'), data);
    saveProgress(kv, p);
    const q = loadProgress(kv, data);
    expect(q.landmarkEvents?.tree).toBe('seen');
    expect(computeStats(q, data).relic?.reset).toBe(.08);
    q.cooldowns.sword = 9;
    applyRunResult(q, shoot('tree', 1e12, q), data);
    expect(q.cooldowns.sword).toBe(0);
    expect(q.landmarkEvents?.tree).toBe('seen');
    expect(landmarkAchievements(q)).toEqual(['ACH_WORLD_TREE']);
    expect(computeStats(q, data).relic?.reset).toBe(.08);
  });

  it.each(['dragon', 'bones'] as const)('%s: 연속 공격으로 쓰러진 뒤에는 반격하지 않는다', id => {
    const p = newProgress();
    applyRunResult(p, result(id, 'hit'), data);
    expect(p.foePending).toBe(id);
    expect(raidStory(p)).toBeNull();
    applyRunResult(p, result(id, 'fallen'), data);
    applyRunResult(p, result(id, 'hit'), data);
    expect(p.foePending).toBeNull();
    expect(p.landmarkEvents?.[id]).toBe('seen');
    expect(landmarkAchievements(p)).toHaveLength(2);
  });

  it('마왕 명령은 일반 습격에서만 재생하며 옛 저장의 대기 기록은 업적으로 유지한다', () => {
    const p = newProgress();
    expect(raidStory(p)).toBe('raid');
    p.demonLordDefeated = true;
    expect(raidStory(p)).toBeNull();
    expect(cleanLandmarkLog({ tree: 'pending', bones: 'seen' })).toEqual({ tree: 'seen', bones: 'seen' });
  });

  it('기사 출동과 총출동 모두 왕의 명령만 재생한다', () => {
    const p = newProgress(), hit = { ...result('tree', 'hit'), castle: 'hit' as const };
    applyRunResult(p, hit, data);
    expect(raidStory(p)).toBe('kingdom');
    p.foePending = null;
    applyRunResult(p, hit, data);
    expect(p.foePending).toBe('knights');
    applyRunResult(p, { ...hit, castle: 'fallen' }, data);
    applyRunResult(p, hit, data);
    expect(p.foePending).toBe('allKnights');
    expect(raidStory(p)).toBe('kingdom');
    expect(landmarkAchievements(p)).toEqual(['ACH_ROYAL_RETALIATION', 'ACH_CASTLE_FALL']);
  });
});

describe('세계수', () => {
  it('흔들면 합동 쿨타임이 모두 풀리고, 몇 번이고 된다', () => {
    const p = newProgress();
    p.cooldowns = { sword: 5, archer: 30, mage: 12, priest: 0 };
    applyRunResult(p, result('tree', 'fallen'), data);
    expect(Object.values(p.cooldowns)).toEqual([0, 0, 0, 0]);
    expect(p.wondersDone).toEqual([]);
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

describe('잠자는 용', () => {
  it('깨우기만 하면 쳐들어온다', () => {
    const p = newProgress();
    applyRunResult(p, result('dragon', 'hit'), data);
    expect([p.foePending, raidReady(p), p.wondersDone]).toEqual(['dragon', true, []]);
  });
  it('용은 자던 쪽에서 늑대 떼와 온다. 용이 마당에 닿으면 바로 실패', () => {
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
  it('떨어진 용은 다시 오지 않는다', () => {
    const p: Progress = { ...newProgress(), foePending: 'dragon' };
    applyRaidResult(p, false, 0, ['sword'], data, new Rng(1), 'dragon', true);
    expect([p.foePending, p.wondersDone]).toEqual([null, ['dragon']]);
    const q: Progress = { ...newProgress(), foePending: 'dragon' };
    applyRaidResult(q, false, 0, ['sword'], data, new Rng(1), 'dragon', false);
    expect([q.foePending, q.wondersDone]).toEqual([null, []]);
  });
});

describe('거인의 뼈', () => {
  it('건드리면 해골 대군', () => {
    const p = newProgress();
    applyRunResult(p, result('bones', 'hit'), data);
    expect(p.foePending).toBe('bones');
    expect(new Set(new RaidSim(data, 0, 5, 'bones').monsters.map((m) => m.type))).toEqual(new Set(['skeleton']));
  });
  it('부수면 거인의 대검: 공격력이 영영 오른다', () => {
    const p = newProgress();
    const before = computeStats(p, data);
    applyRunResult(p, result('bones', 'fallen'), data);
    const after = computeStats(p, data);
    for (const c of ['sword', 'archer', 'mage', 'priest'] as const) expect(after[c].power).toBeCloseTo(before[c].power * data.balance.relicPower, 6);
  });
});

describe('반쯤 키운 파티의 싸움', () => {
  const fight = (foe: 'dragon' | 'bones', frac: number) => {
    const p = newProgress();
    for (const n of data.nodes) p.levels[n.id] = Math.ceil(n.maxLevel * frac);
    const st = computeStats(p, data), sim = new RaidSim(data, 0, 5, foe);
    let t = 0, i = 0;
    while (sim.outcome === 'ongoing' && sim.time < 120) {
      if (sim.time >= t) {
        // 가끔은 우두머리를 겨눈다
        const boss = sim.monsters.find((m) => m.boss && m.alive);
        const b = boss && i % 2 ? Math.atan2(boss.wx, boss.wy) : sim.streams[i % sim.streams.length] + Math.sin(i * 1.7) * 0.06;
        sim.fire(st, { ox: 0, oy: 0, bearing: b, chargeRatio: 1, pitch: 0 });
        t += st.chargeTime; i++;
      }
      sim.step(st, 1 / 60);
    }
    return sim.outcome;
  };
  it.each(['dragon', 'bones'] as const)('%s: 새 게임은 지고, 볼거리에 닿을 힘이면 막는다', (foe) => {
    expect(fight(foe, 0)).toBe('fail');
    expect(fight(foe, 0.7)).toBe('success');
  }, 60_000);
});
