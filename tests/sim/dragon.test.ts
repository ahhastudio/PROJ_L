import { describe, expect, it } from 'vitest';
import { loadProgress, SAVE_KEY, saveProgress, temporaryStorage } from '../../src/save/save';
import { GAME_DATA as data } from '../../src/sim/data';
import { dragonArrived, dragonAt, tickDragon } from '../../src/sim/dragon';
import { corridorMonsters, toLocal } from '../../src/sim/field';
import { landmarkAchievements } from '../../src/sim/landmark-events';
import { applyDragonFire, applyRunResult, newProgress, raidReady, tickRaid, woundDragon } from '../../src/sim/progress';
import { Rng } from '../../src/sim/rng';
import { RunSim } from '../../src/sim/run';
import { computeStats } from '../../src/sim/stats';
import type { PartyStats, Progress } from '../../src/sim/types';
import { NO_BONUS_DATA } from '../helpers/no-full-bonus';

const lair = data.wonders.find(w => w.id === 'dragon')!, bearing = Math.atan2(lair.x, lair.y), FAR = Math.hypot(lair.x, lair.y);
const { seconds, hover } = data.balance.dragon;

/** 용만 남긴 들판에 직접 쏜다. fly: 판이 도는 동안에도 용이 날아온다 */
function shoot(p: Progress, power: number, { ox = 0, oy = 0, fly = false, chargeRatio = 1, auto = false } = {}) {
  const base = computeStats(p, data), stats: PartyStats = { ...base, sword: { ...base.sword, power } };
  const only = corridorMonsters(3, ox, oy, bearing, data, p).filter(m => m.key === 'wonder:dragon');
  const sim = new RunSim(NO_BONUS_DATA, stats, only, { ox, oy, bearing, chargeRatio, auto, pitch: 0 });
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
  it('자는 용은 맞아도 다치지 않고 깨어나 둥지에서 집 앞까지 곧장 날아온다', () => {
    const p = newProgress();
    const woke = shoot(p, full() * 1e6);
    expect([woke.wonders?.dragon, woke.dragonLoss, woke.gold]).toEqual(['hit', undefined, 0]);
    applyRunResult(p, woke, data);
    expect(p.dragon).toEqual({ t: 0, hp: 1 });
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
    const r = shoot(p, hp * .6, { fly: true });
    expect(r.wonders?.dragon).toBe('fallen');
    expect(r.gold).toBeGreaterThanOrEqual(data.monsters.dragon.gold);
    applyRunResult(p, r, data);
    expect([p.dragon, p.wondersDone]).toEqual([undefined, ['dragon']]);
    expect(landmarkAchievements(p)).toEqual(['ACH_WAKE_DRAGON', 'ACH_DRAGON_SLAIN']);
    expect(corridorMonsters(3, 0, 0, bearing, data, p).some(m => m.key === 'wonder:dragon')).toBe(false);
  });

  it('날아오는 용은 합동기 한 방의 1.5배를 버틴다: 아무리 센 공격도 한 번에는 체력의 3분의 2까지만 깎고, 다음 공격이 마무리한다', () => {
    const p = newProgress(), bite = 1 / data.balance.dragon.toughness;
    expect(bite).toBeCloseTo(2 / 3, 6);
    p.dragon = { t: 20, hp: 1 };
    const first = shoot(p, full() * 1e6, { fly: true });
    expect([first.wonders?.dragon, first.gold]).toEqual(['hit', 0]);
    applyRunResult(p, first, data);
    expect(p.dragon!.hp).toBeCloseTo(1 - bite, 6);
    expect(shoot(p, full() * 1e6, { fly: true }).wonders?.dragon).toBe('fallen');
  });

  it('둥지는 두 번째 결계 고리 안쪽이라 중반에 닿고, 체력은 처음 닿을 무렵의 합동기로는 어림없다', () => {
    expect(FAR).toBeGreaterThan(2800);
    expect(FAR).toBeLessThan(3500);
    // 봇 기준 4인 합동기 한 번이 깎는 양: 34분 3만, 50분 20만
    expect(3e4 / full()).toBeLessThan(.15);
    expect(2e5 / full()).toBeGreaterThan(.6);
    for (const l of data.landmarks) {
      const b = l.bearingDeg * Math.PI / 180;
      expect(Math.hypot(l.r * Math.sin(b) - lair.x, l.r * Math.cos(b) - lair.y), l.id).toBeGreaterThan(560);
    }
  });

  it('덩치가 커도 합동기는 직격과 마지막 폭발로 한 번씩만 다치게 한다', () => {
    const p: Progress = { ...newProgress(), dragon: { t: 25, hp: 1 } };
    for (const c of ['archer', 'mage', 'priest'] as const) p.levels[`${c}_unlock`] = 1;
    const stats = computeStats(p, data), only = corridorMonsters(3, 0, 0, bearing, data, p).filter(m => m.key === 'wonder:dragon');
    const sim = new RunSim(data, stats, only, { ox: 0, oy: 0, bearing, chargeRatio: 1, pitch: 0 }, ['sword', 'archer', 'mage', 'priest']);
    sim.step(1 / 60);
    const power = sim.projectiles[0].full!;
    expect(sim.projectiles[0].union!.move?.pulse).toBeDefined();
    while (!sim.finished) sim.step(1 / 60);
    const took = sim.dragonDamage * full();
    expect(took).toBeGreaterThan(power * .9);
    expect(took).toBeLessThan(power * 2);
  });

  it('빗나간 공격은 새 상처를 내지 않는다', () => {
    const p: Progress = { ...newProgress(), dragon: { t: 20, hp: .5 } };
    const base = computeStats(p, data), spot = dragonAt(p.dragon!, data);
    const m = corridorMonsters(3, 0, 0, bearing, data, p).filter(x => x.key === 'wonder:dragon');
    expect(m[0].hp).toBeCloseTo(m[0].maxHp / 2, 3);
    expect(toLocal(m[0].wx, m[0].wy, 0, 0, bearing).d).toBeCloseTo(spot.r, 6);
    m[0].x = 400;   // 옆으로 비켜 지나간다
    const sim = new RunSim(NO_BONUS_DATA, base, m, { ox: 0, oy: 0, bearing, chargeRatio: .5, pitch: 0 });
    while (!sim.finished) sim.step(1 / 60);
    applyRunResult(p, sim.result(), data);
    expect(p.dragon).toEqual({ t: 20, hp: .5 });
  });

  it('자는 용은 풀차지만 깨우지만, 날아오는 용은 짧게 쏜 공격과 자동 발사로도 잡을 수 있다', () => {
    const p = newProgress();
    for (const o of [{ chargeRatio: .3 }, { auto: true }]) expect(shoot(p, full() * 9, o).wonders?.dragon).toBeUndefined();
    p.dragon = { t: 20, hp: 1 };
    let shots = 0;
    while (p.dragon && shots++ < 60) applyRunResult(p, shoot(p, full() * .1, { fly: true, chargeRatio: .3, auto: shots % 2 === 0 }), data);
    expect(p.dragon).toBeUndefined();
    expect(p.wondersDone).toEqual(['dragon']);
    expect(shots).toBeGreaterThan(2);
  });

  it('함께 날던 공격들의 상처가 바로 합쳐지고, 동료는 제 몫만큼만 돕는다', () => {
    const flight = { t: 20, hp: 1 }, spot = dragonAt(flight, data), launch = { ox: 0, oy: 0, bearing, chargeRatio: 1, pitch: 0 };
    const shot = (share = 1) => {
      const base = computeStats(newProgress(), data), stats: PartyStats = { ...base, sword: { ...base.sword, power: full() * .3 } };
      const sim = new RunSim(NO_BONUS_DATA, stats, corridorMonsters(3, 0, 0, bearing, data, { ...newProgress(), dragon: { ...flight } }).filter(m => m.key === 'wonder:dragon'), launch);
      if (share < 1) sim.softenOnDragon(share);
      return sim;
    };
    const run = (sim: RunSim) => { while (!sim.finished) sim.step(1 / 60); return sim.dragonDamage; };
    const alone = run(shot()), helper = run(shot(data.balance.dragon.ally));
    expect(alone).toBeGreaterThan(.25);
    expect(helper).toBeCloseTo(alone * data.balance.dragon.ally, 3);
    // 먼저 닿은 공격들이 거의 다 깎아 두면 뒤따르던 공격이 끝낸다
    const last = shot();
    last.carryDragon(spot, alone * .5);
    run(last);
    expect(last.dragonFell).toBe(true);
    expect(last.dragonDamage).toBeCloseTo(alone * .5, 3);
    // 이미 쓰러졌으면 지나간다
    const late = shot();
    late.carryDragon(null);
    expect([run(late), late.dragonFell, late.result().wonders?.dragon]).toEqual([0, false, undefined]);
    const p: Progress = { ...newProgress(), dragon: { t: 20, hp: .5 } };
    woundDragon(p, .2, false);
    expect(p.dragon!.hp).toBeCloseTo(.3, 6);
    woundDragon(p, .3, true);
    expect([p.dragon, p.wondersDone]).toEqual([undefined, ['dragon']]);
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
    expect(m.hp).toBe(m.maxHp);
    expect(Math.hypot(m.wx, m.wy)).toBeCloseTo(FAR - data.balance.dragon.front, 6);
    expect(Math.atan2(m.wx, m.wy)).toBeCloseTo(bearing, 9);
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
