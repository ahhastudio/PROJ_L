import { describe, expect, it } from 'vitest';
import { loadProgress, SAVE_KEY, saveProgress, temporaryStorage } from '../../src/save/save';
import { GAME_DATA as data } from '../../src/sim/data';
import { dragonArrived, dragonAt, tickDragon } from '../../src/sim/dragon';
import { corridorMonsters, toLocal } from '../../src/sim/field';
import { landmarkAchievements } from '../../src/sim/landmark-events';
import { applyDragonFire, applyRunResult, newProgress, raidReady, tickRaid } from '../../src/sim/progress';
import { Rng } from '../../src/sim/rng';
import { RunSim } from '../../src/sim/run';
import { computeStats } from '../../src/sim/stats';
import type { PartyStats, Progress } from '../../src/sim/types';
import { NO_BONUS_DATA } from '../helpers/no-full-bonus';

const lair = data.wonders.find(w => w.id === 'dragon')!, bearing = Math.atan2(lair.x, lair.y), FAR = Math.hypot(lair.x, lair.y);
const { seconds, hover } = data.balance.dragon;

/** 용만 남긴 들판에 직접 쏜다. fly: 판이 도는 동안에도 용이 날아온다 */
function shoot(p: Progress, power: number, { ox = 0, oy = 0, fly = false } = {}) {
  const base = computeStats(p, data), stats: PartyStats = { ...base, sword: { ...base.sword, power } };
  const only = corridorMonsters(3, ox, oy, bearing, data, p).filter(m => m.key === 'wonder:dragon');
  const sim = new RunSim(NO_BONUS_DATA, stats, only, { ox, oy, bearing, chargeRatio: 1, pitch: 0 });
  while (!sim.finished) {
    sim.step(1 / 60);
    if (!fly || !p.dragon) continue;
    tickDragon(p, 1 / 60, data);
    sim.carryDragon(dragonAt(p.dragon, data));
  }
  return sim.result();
}
const full = (): number => corridorMonsters(3, 0, 0, bearing, data, newProgress()).find(m => m.key === 'wonder:dragon')!.maxHp;

describe('깨어난 용', () => {
  it('한 번에 못 잡으면 깨어나 둥지에서 집 앞까지 곧장 날아온다', () => {
    const p = newProgress();
    applyRunResult(p, shoot(p, full() * .3), data);
    expect(p.dragon!.t).toBe(0);
    expect(p.dragon!.hp).toBeCloseTo(.7, 2);
    expect([p.foePending, raidReady(p), p.wondersDone]).toEqual([null, false, []]);
    expect(landmarkAchievements(p)).toEqual(['ACH_WAKE_DRAGON']);
    expect(dragonAt(p.dragon!, data).r).toBeCloseTo(FAR, 3);
    let last = Infinity;
    for (let t = 0; t < seconds; t++) {
      const spot = dragonAt(p.dragon!, data);
      expect(spot.r).toBeLessThan(last);
      expect(Math.atan2(spot.wx, spot.wy)).toBeCloseTo(bearing, 9);
      last = spot.r;
      expect(dragonArrived(p, data)).toBe(false);
      tickDragon(p, 1, data);
    }
    expect(dragonArrived(p, data)).toBe(true);
    expect(dragonAt(p.dragon!, data).r).toBeCloseTo(hover, 6);
    tickDragon(p, 9, data);
    expect(p.dragon!.t).toBe(seconds);
  });

  it('오는 길에 맞은 상처가 쌓여 쓰러지면 둥지에서 잡은 것과 똑같이 끝난다', () => {
    const p = newProgress(), hp = full();
    applyRunResult(p, shoot(p, hp * .4), data);
    for (const at of [10, 25]) {
      p.dragon!.t = at;
      const before = p.dragon!.hp, r = shoot(p, hp * .25, { ox: 6, oy: -3, fly: true });
      expect(r.wonders?.dragon).toBe('hit');
      expect(r.distance).toBeLessThan(dragonAt({ t: at }, data).r + 20);
      applyRunResult(p, r, data);
      expect(p.dragon!.hp).toBeCloseTo(before - .25, 2);
    }
    const r = shoot(p, hp * .5, { fly: true });
    expect(r.wonders?.dragon).toBe('fallen');
    expect(r.gold).toBeGreaterThanOrEqual(data.monsters.dragon.gold);
    applyRunResult(p, r, data);
    expect([p.dragon, p.wondersDone]).toEqual([undefined, ['dragon']]);
    expect(landmarkAchievements(p)).toEqual(['ACH_WAKE_DRAGON', 'ACH_DRAGON_SLAIN']);
    expect(corridorMonsters(3, 0, 0, bearing, data, p).some(m => m.key === 'wonder:dragon')).toBe(false);
  });

  it('빗나간 공격은 새 상처를 내지 않는다', () => {
    const p: Progress = { ...newProgress(), dragon: { t: 20, hp: .5 } };
    const base = computeStats(p, data), spot = dragonAt(p.dragon!, data);
    const m = corridorMonsters(3, 0, 0, bearing, data, p).filter(x => x.key === 'wonder:dragon');
    expect(m[0].hp).toBeCloseTo(m[0].maxHp / 2, 3);
    expect(toLocal(m[0].wx, m[0].wy, 0, 0, bearing).d).toBeCloseTo(spot.r, 6);
    const sim = new RunSim(NO_BONUS_DATA, base, m, { ox: 0, oy: 0, bearing, chargeRatio: .5, pitch: 0 });
    while (!sim.finished) sim.step(1 / 60);
    applyRunResult(p, sim.result(), data);
    expect(p.dragon).toEqual({ t: 20, hp: .5 });
  });

  it('다가오는 용과 날아가는 기술은 서로 지나치지 않는다', () => {
    for (let t = 1; t < seconds; t += 3.7) {
      const p: Progress = { ...newProgress(), dragon: { t, hp: 1 } };
      expect(shoot(p, full() * .1, { fly: true }).wonders?.dragon).toBe('hit');
    }
  });

  it('용이 날아오는 동안 다른 습격은 기다린다', () => {
    const p: Progress = { ...newProgress(), dragon: { t: 3, hp: .5 }, foePending: 'knights', raidPending: true };
    expect(raidReady(p)).toBe(false);
    p.raidPending = false;
    tickRaid(p, 50, data);
    expect(p.raidElapsed).toBe(0);
    delete p.dragon;
    expect(raidReady(p)).toBe(true);
  });

  it('집이 타면 습격에서 진 것처럼 치우고, 용은 다 나아서 둥지로 돌아간다', () => {
    const p: Progress = { ...newProgress(), dragon: { t: seconds, hp: .2 }, gold: 77 };
    const crew = applyDragonFire(p, ['sword', 'archer', 'mage', 'priest'], data, new Rng(4));
    expect(crew).toHaveLength(2);
    expect(crew).not.toContain('sword');
    expect(p.cleanup).toMatchObject({ classes: crew, remaining: data.balance.cleanupSeconds, burnt: true });
    expect([p.dragon, p.gold, p.raidsCleared, p.raidSeen, p.wondersDone]).toEqual([undefined, 77, 0, false, []]);
    const m = corridorMonsters(3, 0, 0, bearing, data, p).find(x => x.key === 'wonder:dragon')!;
    expect([m.hp, m.wx, m.wy]).toEqual([m.maxHp, lair.x, lair.y]);
    applyRunResult(p, shoot(p, full() * .3), data);
    expect(p.dragon?.t).toBe(0);
  });

  it('저장해도 이어서 날아오고, 습격을 기다리던 예전 저장의 용은 막 깨어난 것으로 본다', () => {
    const kv = temporaryStorage();
    saveProgress(kv, { ...newProgress(), dragon: { t: 31.5, hp: .42 } });
    expect(loadProgress(kv, data).dragon).toEqual({ t: 31.5, hp: .42 });
    const patched = (o: object) => { kv.setItem(SAVE_KEY, JSON.stringify({ ...newProgress(), ...o })); return loadProgress(kv, data); };
    expect(patched({ foePending: 'dragon' })).toMatchObject({ foePending: null, dragon: { t: 0, hp: 1 } });
    expect(patched({ dragon: { t: 1e9, hp: 7 } }).dragon).toEqual({ t: seconds, hp: 1 });
    for (const dragon of [{ t: 3 }, { t: 3, hp: 0 }, { t: 'x', hp: 1 }, 5, null]) expect(patched({ dragon }).dragon).toBeUndefined();
    expect(patched({ dragon: { t: 3, hp: 1 }, wondersDone: ['dragon'] }).dragon).toBeUndefined();
  });
});
