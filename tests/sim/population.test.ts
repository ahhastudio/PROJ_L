import { describe, expect, it } from 'vitest';
import { loadProgress, saveProgress } from '../../src/save/save';
import { GAME_DATA as data } from '../../src/sim/data';
import { corridorMonsters, peacefulAt } from '../../src/sim/field';
import { Population, WORLD_TOTAL, type PopulationSave } from '../../src/sim/population';
import { newProgress } from '../../src/sim/progress';
import { killMonster } from '../../src/sim/projectiles';
import { RaidSim } from '../../src/sim/raid';
import { RunSim } from '../../src/sim/run';
import { computeStats } from '../../src/sim/stats';
import { YardVisitors } from '../../src/sim/yard-visitors';

const stats = computeStats(newProgress(), data);
const sum = (xs: number[] | Uint32Array) => Array.from(xs).reduce((a, b) => a + b, 0);
const range = (w: Population, id: number) => {
  const p = w.position(id);
  return Math.hypot(p.wx, p.wy);
};

describe('하나의 유한한 세계', () => {
  it('마당·들판·지도와 손상되지 않은 예전 세이브가 같은 1천만 마리로 시작한다', () => {
    const w = new Population(data);
    const v = new YardVisitors(data, [], w);
    const guests = v.guests.map(g => g.monster).filter(m => m.alive);
    const ids = new Set(guests.map(g => g.worldId!));
    expect(ids.size).toBe(guests.length);
    expect(ids.size).toBe(data.balance.visitors.first);
    expect(guests.every(m => !w.inField(m.worldId!))).toBe(true);
    const c = w.census(guests, []);
    expect(sum(c.bins)).toBe(WORLD_TOTAL);
    expect(sum(c.sides)).toBe(WORLD_TOTAL);
    const field = new Set<number>();
    for (let x = -4; x < 4; x++) for (let y = -4; y < 4; y++) {
      w.cellMembers(x, y, (id, wx, wy) => {
        if (field.has(id) || ids.has(id) || peacefulAt(Math.atan2(wx, wy), data)) throw Error('invalid position');
        field.add(id);
      });
    }
    expect(field.size).toBeGreaterThan(2000);
    killMonster(guests[0], 'sword', stats, []);
    for (let i = 0; i < 80; i++) v.step(.1, 0, 11.5, 0, false, false);
    // 죽은 개체는 되살아나지 않는다. 빈자리에는 들판에서 새 개체가 걸어온다.
    expect(guests[0].alive).toBe(false);
    expect(w.remaining).toBe(WORLD_TOTAL - 1);
    expect(w.alive(guests[0].worldId!)).toBe(false);
  });

  it('동일 개체에 겹친 공격은 한 번만 보상하고, 거리별로 불러와도 한 번에 불러온 것과 일치한다', () => {
    const p = newProgress(), launch = { ox: 0, oy: 11.5, bearing: .12, pitch: 0, chargeRatio: 1 };
    const strong = { ...stats, flightSpeed: 180, sword: { ...stats.sword, power: 50000 } };
    function fire(w: Population, streaming: boolean) {
      const load = (from: number, until: number) =>
        corridorMonsters(1, 0, 11.5, launch.bearing, data, p, [], w, from, until);
      const run = new RunSim(data, strong, load(0, streaming ? 220 : 1200), launch);
      if (streaming) run.stream(220, load);
      return run;
    }
    const w = new Population(data), once = fire(new Population(data), false);
    const a = fire(w, true), b = fire(w, true);
    const kills: number[] = [];
    for (let i = 0; i < 330; i++) {
      once.step(1 / 60);
      for (const sim of [a, b]) for (const e of sim.step(1 / 60)) if (e.type === 'kill') {
        const m = sim.monsters[e.monsterId];
        if (m.worldId !== undefined) kills.push(m.worldId);
      }
    }
    expect(a.result().distance).toBeGreaterThan(800);
    expect(kills.length).toBeGreaterThan(20);
    expect(kills.length).toBe(new Set(kills).size);
    expect(w.remaining).toBe(WORLD_TOTAL - kills.length);
    expect(a.result().gold).toBeCloseTo(once.result().gold);
    expect(a.result().kills).toBe(once.result().kills);
  });

  it('실제 습격은 출처가 있고, 침입하거나 살아남은 개체는 복귀한다. 소탕한 방향의 병력이 줄어든다', () => {
    const w = new Population(data);
    const sim = new RaidSim(data, 0, 57, null, undefined, w);
    const ids = sim.monsters.map(m => m.worldId!);
    expect(new Set(ids).size).toBe(data.balance.raid.difficulty[0].count);
    expect(ids.every(id => !w.inField(id))).toBe(true);
    expect(sim.monsters.every(m => m.type === w.species(m.worldId!))).toBe(true);
    const c = w.census([], sim.monsters);
    expect(c.deployed).toBe(data.balance.raid.difficulty[0].count);
    expect(sum(c.bins)).toBe(WORLD_TOTAL);
    for (const m of sim.monsters.slice(0, 41)) killMonster(m, 'sword', stats, []);
    let leaks = 0;
    for (let i = 0; i < 4600 / 3 && sim.outcome === 'ongoing'; i++) {
      leaks += sim.step({ ...stats, active: [] }, 1 / 20).filter(e => e.type === 'raidLeak').length;
    }
    expect(sim.outcome).toBe('fail');
    expect(leaks).toBeGreaterThan(0);
    w.standDown();
    expect(w.remaining).toBe(WORLD_TOTAL - 41);
    expect(ids.slice(0, 41).every(id => !w.alive(id))).toBe(true);
    expect(ids.slice(41).every(id => w.inField(id))).toBe(true);
    const repeat = new RaidSim(data, 0, 57, null, undefined, w);
    expect(repeat.monsters.length).toBeLessThan(data.balance.raid.difficulty[0].count);
    expect(repeat.monsters.length).toBeGreaterThan(0);
    for (const m of repeat.monsters) killMonster(m, 'mage', stats, []);
    w.standDown();
    expect(w.remaining).toBe(WORLD_TOTAL - 41 - repeat.monsters.length);
  }, 120_000);

  it('멀리 있는 무리도 전진하고 마왕 이후 추격이 빨라진다. 저장 뒤 번호와 위치가 유지된다', () => {
    const w = new Population(data);
    const id = WORLD_TOTAL - 17, start = range(w, id);
    w.step(460, false);
    const moved = range(w, id);
    expect(moved).toBeLessThan(start);
    w.step(460, true);
    expect(moved - range(w, id)).toBeGreaterThan(start - moved);
    for (const n of [0, 32768, 7200037, WORLD_TOTAL - 1]) expect(w.kill(n)).toBe(true);
    expect(w.kill(0)).toBe(false);
    const v = new YardVisitors(data, [], w);
    const guests = v.guests.map(g => g.monster);
    const p = newProgress();
    p.population = w.save(guests, v.saveTroops());
    let raw = '';
    const kv = { getItem: () => raw, setItem: (_k: string, value: string) => { raw = value; }, removeItem: () => {} };
    saveProgress(kv, p);
    const save = loadProgress(kv, data);
    const restored = new Population(data, save.population);
    const again = new YardVisitors(data, [], restored, save.population);
    expect(restored.remaining).toBe(WORLD_TOTAL + 30 * 3 * 40 - 4);
    expect(restored.position(id)).toEqual(w.position(id));
    expect(restored.alive(WORLD_TOTAL - 1)).toBe(false);
    expect(again.guests.map(g => g.monster.worldId)).toEqual(guests.map(m => m.worldId));
    expect(sum(restored.census(again.guests.map(g => g.monster), []).bins)).toBe(restored.remaining);
  });

  it('마지막 한 마리의 위치를 표시하고 전멸 후에는 마당도 습격도 다시 생기지 않는다', () => {
    const saved: PopulationSave = { version: 1, time: 0, pursuit: 0, pages: {}, yard: [] };
    for (let offset = 0; offset < WORLD_TOTAL / 8; offset += 4096) {
      const bits = new Uint8Array(Math.min(4096, WORLD_TOTAL / 8 - offset)).fill(255);
      if (!offset) bits[0] = 254;
      saved.pages[offset / 4096] = btoa(String.fromCharCode(...bits));
    }
    const w = new Population(data, saved, data.landmarks.filter(l => l.kind === 'portal').map(l => l.id));
    expect(w.remaining).toBe(1);
    expect(w.census([], []).targets).toEqual([w.position(0)]);
    const last = w.muster(500, Math.PI / 2, false);
    expect(last.ids).toEqual([0]);
    expect(last.bearing).toBeLessThan(0);
    w.kill(0);
    w.standDown();
    expect(w.canRaid).toBe(false);
    expect(w.muster(100, 0, false).ids).toEqual([]);
    expect(new YardVisitors(data, [], w).targets()).toEqual([]);
    expect(w.remaining).toBe(0);
  });

  it('지도 칸의 합, 방면별 생존 수의 합, 세계 생존 수가 일치하고 가까운 칸은 무리를 개체 자리대로 나눈다', () => {
    const w = new Population(data);
    const v = new YardVisitors(data, [], w);
    for (let t = 0; t < 1200; t++) { w.step(.5, false); v.step(.5, 0, 11.5, 0, false, false); }
    for (const n of [5, 40000, 123456, 9_000_000]) w.kill(n);
    const raid = w.muster(300, 0, false);
    expect(raid.ids.length).toBeGreaterThan(0);
    const raiders = raid.ids.map((id, k) => ({ ...v.guests[0].monster, worldId: id, wx: k % 7, wy: 30 + k % 11, alive: true }));
    const c = w.census(v.guests.map(g => g.monster), raiders);
    expect(sum(c.bins)).toBe(w.remaining);
    expect(sum(c.sides)).toBe(w.remaining);
    // 집 근처 첫 고리는 3° 칸 하나에 40마리씩 몰리지 않는다.
    const ring = Array.from(c.bins.slice(0, 90)).filter(n => n > 0);
    expect(ring.filter(n => n % 40 === 0).length).toBeLessThan(ring.length / 2);
  }, 120_000);
});
