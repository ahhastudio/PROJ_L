import { describe, expect, it } from 'vitest';
import { loadProgress, saveProgress, temporaryStorage } from '../../src/save/save';
import { BEE_REST, QUEEN, Swarm, beeGold, beeReach, beesLeft, catchesBee, downBee, readBees, towardBee, type BeeSpot } from '../../src/sim/bees';
import { GAME_DATA } from '../../src/sim/data';
import { corridorMonsters } from '../../src/sim/field';
import { landmarkAchievements } from '../../src/sim/landmark-events';
import { applyRunResult, newProgress } from '../../src/sim/progress';
import { ownedRelics } from '../../src/sim/relics';
import { Rng } from '../../src/sim/rng';
import { RunSim } from '../../src/sim/run';
import { computeStats } from '../../src/sim/stats';
import type { Launch, PartyStats, RunResult } from '../../src/sim/types';

const data = GAME_DATA, tree = data.wonders.find(w => w.id === 'tree')!, far = Math.hypot(tree.x, tree.y);
const swarm = (): Swarm => { const r = new Rng(5); return new Swarm(data, () => r.next()); };
const shot = (over: Partial<Launch> = {}): Launch => ({ ox: 0, oy: 0, bearing: 1, chargeRatio: 1, pitch: .3, ...over });
const beeResult = (bee: number): RunResult => ({ distance: 100, kills: 0, gold: 0, demonLordKilled: false, landmarksKilled: [], peaceful: true, bee });

describe('왕벌의 움직임', () => {
  it('나무 꼭대기보다 높은 하늘에 머물고, 쉴 때는 꼼짝하지 않는다', () => {
    const s = swarm();
    let rests = 0;
    for (let i = 0; i < 120 * 60; i++) {
      const before = s.spots.map(b => ({ ...b }));
      s.step(1 / 60, [0, 1, 2]);
      expect(s.spots.map(b => b.id)).toEqual([0, 1, 2]);
      for (const b of s.spots) {
        expect(b.h).toBeGreaterThanOrEqual(1050);
        expect(b.h).toBeLessThanOrEqual(1250);
        expect(Math.hypot(b.wx - tree.x, b.wy - tree.y)).toBeLessThan(520);
        const was = before.find(x => x.id === b.id);
        if (was?.resting && b.resting) { rests++; expect([b.wx, b.wy, b.h]).toEqual([was.wx, was.wy, was.h]); }
      }
    }
    expect(rests).toBeGreaterThan(1000);
  });
  it('왕벌은 1.6초, 여왕벌은 1초 멈추고, 멈추기 직전에 몸을 떤다', () => {
    expect(BEE_REST).toEqual({ worker: 1.6, queen: 1 });
    for (const [left, want] of [[[0], 1.6], [[QUEEN], 1]] as const) {
      const s = swarm(), lengths: number[] = [];
      let run = 0, braced = 0;
      for (let i = 0; i < 40 * 60; i++) {
        s.step(1 / 60, left);
        if (s.spots[0].resting) run++;
        else { if (run) lengths.push(run / 60); run = 0; }
        braced = Math.max(braced, s.spots[0].brace);
      }
      for (const n of lengths.slice(1)) expect(n).toBeCloseTo(want, 1);
      expect(braced).toBeGreaterThan(.9);
    }
  });
  it('화살이 날아가는 벌은 그 자리에 묶인다', () => {
    const s = swarm();
    s.step(1, [0, 1, 2]);
    s.held = new Set([1]);
    const at = { ...s.spots[1] };
    for (let i = 0; i < 600; i++) s.step(1 / 60, [0, 1, 2]);
    expect([s.spots[1].wx, s.spots[1].wy, s.spots[1].h]).toEqual([at.wx, at.wy, at.h]);
  });
});

describe('벌을 떨어뜨리는 공격', () => {
  it('궁수가 혼자 가득 모아 직접 쏜 화살뿐이다', () => {
    expect(catchesBee(shot(), 'archer', false)).toBe(true);
    for (const [l, main, union] of [
      [shot({ auto: true }), 'archer', false], [shot({ chargeRatio: .99 }), 'archer', false], [shot(), 'archer', true],
      [shot(), 'mage', false], [shot(), 'sword', false], [shot(), 'priest', false],
      [shot({ dash: { d: 0, x: 0, reach: 100 } as Launch['dash'] }), 'archer', false],
    ] as const) expect(catchesBee(l, main, union)).toBe(false);
  });
  it('최고 기록이 나무까지의 거리를 넘어야 닿는다', () => {
    expect(far).toBeCloseTo(3100, -1);
    expect(beeReach({ bestDistance: far - 1 }, data)).toBe(false);
    expect(beeReach({ bestDistance: far }, data)).toBe(true);
  });
  it('묶인 벌까지 날아가 떨어뜨리고 골드를 준다', () => {
    const p = { ...newProgress(), bestDistance: 4000 }, base = computeStats(p, data);
    const stats: PartyStats = { ...base, main: 'archer', goldMult: 2 };
    for (const [id, gold] of [[1, 2448], [QUEEN, 7344]] as const) {
      const bee: BeeSpot = { id, wx: tree.x + 200, wy: tree.y - 100, h: 1150, resting: true, brace: 0 };
      const launch = towardBee(shot({ ox: 3, oy: 4 }), bee, 1.2);
      const sim = new RunSim(data, stats, [], launch);
      let paid = 0;
      while (!sim.finished) for (const e of sim.step(1 / 60)) if (e.type === 'gems') paid += e.gold;
      const r = sim.result(), q = sim.projectiles[0];
      expect(r).toMatchObject({ bee: id, peaceful: true, gold, specialGold: gold });
      expect(r.bearing).toBeUndefined();
      expect(paid).toBe(gold);
      expect(beeGold(id, stats, data)).toBe(gold);
      expect(3 + q.d * Math.sin(launch.bearing)).toBeCloseTo(bee.wx, 0);
      expect(1.2 + q.d * q.slope).toBeCloseTo(bee.h, 0);
    }
  });
  it('마당에 몰린 무리도 벌을 겨눈 화살을 막지 못한다', () => {
    const p = newProgress(), stats: PartyStats = { ...computeStats(p, data), main: 'archer' };
    const bee: BeeSpot = { id: 0, wx: tree.x, wy: tree.y, h: 1150, resting: true, brace: 0 }, launch = towardBee(shot(), bee, 1.2);
    const crowd = corridorMonsters(3, 0, 0, launch.bearing, data, p).filter(m => m.d < 400);
    expect(crowd.length).toBeGreaterThan(5);
    // 코앞에 선 단단한 몬스터는 여느 하늘 공격이라면 막아선다
    const wall = crowd.find(m => !m.blocksRoad && m.type !== 'chest')!;
    Object.assign(wall, { d: 5, x: 0, height: 6, hp: 1e12, maxHp: 1e12 });
    crowd.sort((a, b) => a.d - b.d);
    const other = new RunSim(data, stats, crowd.map(m => ({ ...m })), { ...launch, sky: { ...launch.sky!, bee: undefined } });
    while (!other.finished) other.step(1 / 60);
    expect(other.projectiles[0].d).toBeLessThan(100);
    const sim = new RunSim(data, stats, crowd, launch);
    while (!sim.finished) sim.step(1 / 60);
    expect(sim.result()).toMatchObject({ bee: 0, kills: 0 });
  });
  it('도중에 끊긴 판은 벌을 떨어뜨리지 않는다', () => {
    const bee: BeeSpot = { id: 0, wx: tree.x, wy: tree.y, h: 1150, resting: true, brace: 0 };
    const sim = new RunSim(data, { ...computeStats(newProgress(), data), main: 'archer' }, [], towardBee(shot(), bee, 1.2));
    sim.step(1 / 60);
    expect(sim.result().bee).toBeUndefined();
  });
});

describe('벌의 진행', () => {
  it('셋을 떨어뜨리면 여왕벌, 여왕벌까지 떨어뜨리면 장궁과 업적', () => {
    const p = { ...newProgress(), bestDistance: 4000 };
    expect(beesLeft(p)).toEqual([0, 1, 2]);
    applyRunResult(p, beeResult(1), data);
    applyRunResult(p, beeResult(1), data);
    expect(beesLeft(p)).toEqual([0, 2]);
    expect(downBee(p, QUEEN)).toBe(false);
    applyRunResult(p, beeResult(0), data);
    applyRunResult(p, beeResult(2), data);
    expect(beesLeft(p)).toEqual([QUEEN]);
    expect(landmarkAchievements(p)).not.toContain('ACH_WORLD_TREE');
    expect(ownedRelics(p, data).map(r => r.id)).not.toContain('world_tree_bow');
    const kv = temporaryStorage();
    saveProgress(kv, p);
    expect(beesLeft(loadProgress(kv, data))).toEqual([QUEEN]);
    applyRunResult(p, beeResult(QUEEN), data);
    expect(beesLeft(p)).toEqual([]);
    expect(p.wondersDone).toEqual(['tree']);
    expect(p.bees).toBeUndefined();
    expect(landmarkAchievements(p)).toContain('ACH_WORLD_TREE');
    expect(ownedRelics(p, data).map(r => r.id)).toContain('world_tree_bow');
    expect(p.bestDistance).toBe(4000);
  });
  it('예전에 열매를 얻은 저장은 장궁을 지키고 벌이 나오지 않는다', () => {
    const kv = temporaryStorage();
    saveProgress(kv, { ...newProgress(), landmarkEvents: { tree: 'seen' }, wondersDone: ['dwarf'] });
    const p = loadProgress(kv, data);
    expect(beesLeft(p)).toEqual([]);
    expect([...p.wondersDone].sort()).toEqual(['dwarf', 'tree']);
    expect(ownedRelics(p, data).map(r => r.id)).toContain('world_tree_bow');
  });
  it('망가진 값은 버리고 처음부터 센다', () => {
    for (const v of [-1, 0, 8, 99, 1.5, '3', null, {}, NaN]) expect(readBees(v)).toBeUndefined();
    expect([1, 7].map(readBees)).toEqual([1, 7]);
  });
  it('나무는 땅으로 쏜 공격의 표적이 아니다', () => {
    const ms = corridorMonsters(3, 0, 0, Math.atan2(tree.x, tree.y), data, newProgress());
    expect(ms.some(m => m.type === 'worldTree')).toBe(false);
  });
});
