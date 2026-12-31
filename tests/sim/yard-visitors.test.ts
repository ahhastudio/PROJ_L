import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GAME_DATA as data } from '../../src/sim/data';
import { corridorMonsters, peacefulAt, populationCell } from '../../src/sim/field';
import { Population } from '../../src/sim/population';
import { newProgress } from '../../src/sim/progress';
import { killMonster } from '../../src/sim/projectiles';
import { RunSim } from '../../src/sim/run';
import { computeStats } from '../../src/sim/stats';
import { ARRIVAL_RANGE, MEMBERS, YardVisitors } from '../../src/sim/yard-visitors';

function advance(v: YardVisitors, seconds: number, charging = false, loafing = false, population?: Population) {
  for (let i = 0; i < Math.round(seconds * 20); i++) {
    population?.step(.05, false);
    v.step(.05, 0, 11.5, 0, charging, loafing);
  }
}
const live = (v: YardVisitors) => v.guests.filter(g => g.monster.alive);
const sum = (xs: Uint32Array) => Array.from(xs).reduce((a, b) => a + b, 0);

/** 마당 (0, 11.5)에서 정면으로 한 발 쏘아 마당 손님을 몇 마리 잡는지. */
function volley(v: YardVisitors, chargeRatio: number, bearing = 0): number {
  const p = newProgress(), stats = computeStats(p, data);
  const run = new RunSim(data, stats, corridorMonsters(1, 0, 11.5, bearing, data, p, v.targets()), { ox: 0, oy: 11.5, bearing, chargeRatio, pitch: 0 });
  let kills = 0;
  for (let frame = 0; frame < 600 && !run.finished; frame++) {
    for (const e of run.step(1 / 60)) if (e.type === 'kill' && run.monsters[e.monsterId].visitor) kills++;
  }
  return kills;
}

/** 앞길을 연 마당: 그 길로만 몰려온다 */
function opened(props: ConstructorParameters<typeof YardVisitors>[1] = [], w?: Population): YardVisitors {
  const v = new YardVisitors(data, props, w);
  v.roads = [{ bearing: 0, reach: 300 }];
  v.columnSize = 480;
  return v;
}

describe('마당 밖 고블린', () => {
  it('길이 난 정면으로만 모이고 다른 쪽에는 이탈한 몇 마리뿐이다', () => {
    const tree = { wx: 30 * Math.sin(.6), wy: 30 * Math.cos(.6), radius: 3 };
    const v = opened([tree]);
    // 처음에는 이탈한 고블린 몇 마리만 있고, 길이 열리면 그 길로 모인다
    expect(live(v).length).toBe(data.balance.visitors.first);
    advance(v, 90);
    let closest = Infinity, gap = Infinity;
    for (const g of live(v)) {
      expect(peacefulAt(Math.atan2(g.monster.wx, g.monster.wy), data)).toBe(false);
      closest = Math.min(closest, Math.hypot(g.monster.wx, g.monster.wy));
      gap = Math.min(gap, Math.hypot(g.monster.wx - tree.wx, g.monster.wy - tree.wy));
    }
    expect(closest).toBeGreaterThan(data.balance.yardRadius);
    expect(gap).toBeGreaterThan(tree.radius + .5);
    // 정면 ±10°에는 양옆 끝(75° 바깥)보다 같은 폭에 더 많이 모인다.
    const bearingOf = (g: { monster: { wx: number; wy: number } }) => Math.atan2(g.monster.wx, g.monster.wy);
    const front = live(v).filter(g => Math.abs(bearingOf(g)) < .18).length;
    expect(front).toBeGreaterThan(30);
    const flank = live(v).filter(g => Math.abs(bearingOf(g)) > 1.3).length;
    expect(flank).toBeLessThanOrEqual(data.balance.visitors.first);
  });

  it('무리가 모인 뒤에는 정면을 대충 겨눠도 한 발에 여러 마리가 맞는다', () => {
    const results: Record<string, number> = {};
    const gathered = () => { const v = opened(); advance(v, 90); return v; };
    for (const [name, ratio] of [['tap', data.balance.input.rapid.ratio], ['auto', .7], ['full', 1]] as const) {
      results[name] = volley(gathered(), ratio);
      results[name + ' off 4°'] = volley(gathered(), ratio, .07);
    }
    writeFileSync(process.env.VOLLEY_LOG ?? '/dev/null', JSON.stringify(results));
    expect(results.full).toBeGreaterThanOrEqual(10);
    expect(results.auto).toBeGreaterThanOrEqual(10);
    expect(results['full off 4°']).toBeGreaterThanOrEqual(10);
    // 강화 없는 검은 짧게 치면 한 마리(위력 = 만충 × max(0.2, 차지 비율))
    expect(results.tap).toBeGreaterThanOrEqual(1);
  }, 60_000);

  it('울타리에 붙을 자리가 없는 뒷줄은 기다리다 지쳐 자고, 울타리가 뚫리거나 큰 습격이 오면 일어난다', () => {
    const v = opened();
    v.columnSize = 200;
    advance(v, 100);
    const asleep = () => live(v).filter(g => g.pose === 'sleep');
    expect(asleep().length).toBeGreaterThan(20);
    expect(asleep().filter(g => g.range < data.balance.yardRadius + 7).length).toBeLessThanOrEqual(data.balance.visitors.first);
    v.restless = true;
    advance(v, .5);
    expect(asleep().length).toBeLessThanOrEqual(data.balance.visitors.first);
  }, 60_000);

  it('모인 뒤 각자 놀다가 순차적으로 잠들고 조준한 쪽만 놀라 도망간다', () => {
    const v = opened();
    advance(v, 80);
    v.truce = true;      // 집을 치우는 동안에는 덤비지 않고 논다
    const poses = new Set<string>();
    for (let t = 0; t < 8; t++) { advance(v, 1); for (const g of live(v)) poses.add(g.pose); }
    for (const pose of ['wait', 'sit', 'sleep', 'chat'] as const) expect(poses.has(pose)).toBe(true);
    const sleeping = () => live(v).filter(g => g.pose === 'sleep');
    advance(v, 1, false, true);
    const early = sleeping().length;
    advance(v, 15, false, true);
    expect(sleeping().length).toBeGreaterThan(early);
    const sleepers = sleeping();
    advance(v, .2, true);
    expect(sleepers.some(g => g.pose === 'startle' && g.hop > 0)).toBe(true);
    expect(live(v).some(g => g.pose === 'startle' && g.monster.wy < 11.5)).toBe(false);
    advance(v, .7, true);
    expect(live(v).some(g => g.pose === 'flee')).toBe(true);
    expect(live(v).some(g => g.pose === 'wait')).toBe(true);
  });

  it('짧게 쏜 뒤 연사해도 놀람을 반복하지 않고 발사 추적 중에도 계속 달아난다', () => {
    const v = opened();
    advance(v, 80);
    v.onAttack(0, 11.5, 0);
    const startled = live(v).filter(g => g.pose === 'startle');
    expect(startled.length).toBeGreaterThan(0);
    const before = startled.map(g => g.range);
    advance(v, .4);
    v.onAttack(0, 11.5, 0);
    v.stepEscapes(.75);
    startled.forEach((g, i) => {
      expect(g.pose).toBe('flee');
      expect(g.range - before[i]).toBeGreaterThan(4);
    });
    v.stepEscapes(.5);
    expect(startled.every(g => g.pose === 'wait' && g.speed === 0)).toBe(true);
  });

  it('자동 공격과 수동 공격이 겹쳐도 처치와 골드는 한 번만 발생한다', () => {
    const v = opened();
    advance(v, 65);
    const p = newProgress(), stats = computeStats(p, data);
    const targets = (bearing: number) => corridorMonsters(1, 0, 11.5, bearing, data, p, v.targets());
    expect(targets(Math.PI).some(m => m.visitor)).toBe(false);
    const makeRun = (chargeRatio: number) => new RunSim(data, stats, targets(0), { ox: 0, oy: 11.5, bearing: 0, chargeRatio, pitch: 0 });
    const runs = [makeRun(.7), makeRun(1)], stood = new Set(live(v));
    const killed: string[] = [];
    let reward = 0;
    for (let frame = 0; frame < 115; frame++) {
      for (const run of runs) {
        for (const e of run.step(1 / 60)) {
          if (e.type !== 'kill') continue;
          const m = run.monsters[e.monsterId];
          if (!m.visitor) continue;
          killed.push(m.key);
          reward += e.gold;
        }
      }
    }
    const dead = v.guests.filter(g => stood.has(g) && !g.monster.alive);
    expect(dead.length).toBeGreaterThanOrEqual(10);
    expect(killed.sort()).toEqual(dead.map(g => g.monster.key).sort());
    expect(reward).toBeCloseTo(dead.reduce((n, g) => n + g.monster.gold * stats.goldMult, 0));
    expect(runs[0].leadDistance()).toBeGreaterThan(8);
    expect(targets(0).some(m => killed.includes(m.key))).toBe(false);
  });

  it('앞이 비면 뒤에서 쉬던 손님이 집 쪽 빈자리로 당겨 선다', () => {
    const v = opened();
    advance(v, 60);
    const near = data.balance.yardRadius + 12;
    for (const g of live(v)) if (g.home < near) g.monster.alive = false;
    const back = live(v), was = new Map(back.map(g => [g, g.home]));
    advance(v, 40);
    const moved = back.filter(g => g.monster.alive && g.home < near && g.home < was.get(g)! - 4);
    expect(moved.length).toBeGreaterThan(5);
    // 옮긴 손님은 새 자리까지 걸어와 선다(먼 바깥쪽에서 오는 손님이 걸어올 시간을 준다)
    advance(v, 30);
    expect(moved.filter(g => Math.abs(g.range - g.home) < .05).length).toBeGreaterThan(moved.length / 2);
  }, 60_000);
});

describe('새 게임 시작 화면', () => {
  it('집 근처에는 이탈한 고블린 몇 마리뿐이고, 무리는 첫 결계 가까이에 몰려 있다', () => {
    const w = new Population(data), v = new YardVisitors(data, [], w);
    const guests = live(v).map(g => Math.hypot(g.monster.wx, g.monster.wy));
    const field: number[] = [];
    for (let cx = -2; cx < 2; cx++) for (let cy = -2; cy < 2; cy++) {
      populationCell(w, cx, cy, data, m => field.push(Math.hypot(m.wx, m.wy)));
    }
    const within = (r: number) => [...guests, ...field].filter(d => d <= r).length;
    expect(Math.min(...guests)).toBeGreaterThan(data.balance.yardRadius);
    expect(guests.length).toBe(data.balance.visitors.first);
    expect(live(v).every(g => g.monster.type === 'goblin')).toBe(true);
    expect(Math.max(...guests)).toBeLessThanOrEqual(ARRIVAL_RANGE);
    expect(within(100)).toBe(guests.length);
    // 결계 안쪽에 사는 수는 줄이지 않는다
    expect(within(150)).toBeGreaterThan(600);
    expect(within(200)).toBeGreaterThan(2700);
  });

  it('시작하자마자 강화 없는 풀 차지 한 발에 대여섯 마리 넘게 맞는다', () => {
    for (const bearing of [0, .07, -.3, .6]) {
      const w = new Population(data), v = new YardVisitors(data, [], w), p = newProgress();
      const run = new RunSim(data, computeStats(p, data), corridorMonsters(1, 0, 11.5, bearing, data, p, v.targets(), w, 0, 400),
        { ox: 0, oy: 11.5, bearing, chargeRatio: 1, pitch: 0 });
      let kills = 0;
      for (let frame = 0; frame < 900 && !run.finished; frame++) for (const e of run.step(1 / 60)) if (e.type === 'kill') kills++;
      expect(kills).toBeGreaterThanOrEqual(5);
    }
  });
});

describe('들판에서 걸어오는 무리', () => {
  it('96마리를 넘어서도 쌓이고, 새 손님은 들판에서 보이던 자리에서 출발한다', () => {
    const w = new Population(data);
    const v = opened([], w);
    const first = live(v).length;
    let arrivals = 0, far = 0;
    for (let t = 0; t < 240; t++) {
      const before = new Set(live(v).map(g => g.monster.worldId));
      advance(v, 1, false, false, w);
      for (const g of live(v)) {
        const id = g.monster.worldId!;
        if (before.has(id)) continue;
        arrivals++;
        // 출발점은 들판 개체의 실제 자리다. 1초에 가장 빨리 달려온 만큼과 들판 무리가 한 번에 옮겨지는 걸음(8m)만큼만 차이 난다.
        const p = w.position(id);
        // 목말 탑과 늑대 기수는 멀리(110m 밖)에서만 짝 자리로 옮겨 붙는다. 눈앞에서는 순간이동하지 않는다.
        if (Math.hypot(p.wx, p.wy) < 100) expect(Math.hypot(g.monster.wx - p.wx, g.monster.wy - p.wy)).toBeLessThan(30);
        if (Math.hypot(p.wx, p.wy) > ARRIVE_FAR) far++;
      }
    }
    expect(arrivals).toBeGreaterThan(100);
    expect(far).toBe(arrivals);
    expect(live(v).length).toBeGreaterThan(first);
    expect(live(v).length).toBeGreaterThan(500);
    expect(sum(w.census(v.guests.map(g => g.monster), []).bins)).toBe(w.remaining);
  }, 120_000);

  it('묶음마다 한 마리씩 남아도 빈자리를 채우고, 이미 날아간 공격이 새 손님을 대신 맞히지 않는다', () => {
    const w = new Population(data);
    const v = opened([], w);
    const stats = computeStats(newProgress(), data);
    for (let i = 0; i < 1800; i++) {
      w.step(.1, false);
      v.step(.1, 0, 11.5, 0, false, false);
    }
    const volley = v.targets();
    const survivors = new Set<number>();
    const old = new Set<number>();
    for (const [i, g] of v.guests.entries()) {
      if (!g.monster.alive) continue;
      const group = Math.floor(i / MEMBERS);
      if (!survivors.has(group)) survivors.add(group);
      else { old.add(g.monster.worldId!); killMonster(g.monster, 'sword', stats, []); }
    }
    expect(v.count).toBe(survivors.size);
    expect(v.count).toBeGreaterThanOrEqual(14);
    const left = live(v).map(g => g.monster);
    const before = w.remaining;
    for (let i = 0; i < 600; i++) {
      w.step(.1, false);
      v.step(.1, 0, 11.5, 0, false, false);
    }
    expect(v.count).toBeGreaterThan(left.length + 80);
    const now = new Set(live(v).map(g => g.monster));
    expect(left.every(m => now.has(m))).toBe(true);
    expect(volley.filter(m => old.has(m.worldId!)).every(m => !m.alive)).toBe(true);
    expect(new Set([...now].map(m => m.worldId)).size).toBe(v.count);
    expect(w.remaining).toBe(before + 2 * 3 * 40);
    expect(sum(w.census([...now], []).bins)).toBe(w.remaining);
  });

  it('저장하고 다시 불러와도, 습격을 치른 뒤에도 마당과 세계의 생존 수가 일치한다', () => {
    const w = new Population(data);
    const v = opened([], w);
    for (let i = 0; i < 600; i++) {
      w.step(1, false);
      v.step(1, 0, 11.5, 0, false, false);
    }
    const guests = () => v.guests.map(g => g.monster);
    const ids = live(v).map(g => g.monster.worldId);
    expect(ids.length).toBeGreaterThan(800);
    const raid = w.muster(400, 0, false);
    expect(raid.ids.some(id => ids.includes(id))).toBe(false);
    w.standDown();
    expect(sum(w.census(guests(), []).bins)).toBe(w.remaining);
    const saved = { ...JSON.parse(JSON.stringify(w.save(guests(), v.saveTroops()))), columns: v.saveColumns(), roads: v.roads };
    const restored = new Population(data, saved);
    const again = new YardVisitors(data, [], restored, saved);
    expect(live(again).map(g => g.monster.worldId)).toEqual(ids);
    expect(restored.remaining).toBe(w.remaining);
    expect(ids.every(id => !restored.inField(id!))).toBe(true);
    expect(sum(restored.census(again.guests.map(g => g.monster), []).bins)).toBe(restored.remaining);
    // 길 기록이 없는 예전 저장의 손님은 들판으로 돌아가고 몇 마리만 남는다. 죽은 것으로 세지 않는다.
    const legacy = { ...saved, yard: saved.yard.filter((e: [number, number]) => e[0] >= 0).slice(0, 96), troops: undefined, roads: undefined, columns: undefined };
    const old = new Population(data, legacy);
    expect(live(new YardVisitors(data, [], old, legacy)).length).toBe(data.balance.visitors.first);
    expect(old.remaining).toBe(w.remaining);
  }, 120_000);
});

const ARRIVE_FAR = 60;
