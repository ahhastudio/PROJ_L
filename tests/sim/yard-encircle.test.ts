import { expect, it } from 'vitest';
import { GAME_DATA as data } from '../../src/sim/data';
import { peacefulAt } from '../../src/sim/field';
import { loadFog } from '../../src/sim/fog';
import { Population } from '../../src/sim/population';
import { newProgress } from '../../src/sim/progress';
import { computeStats } from '../../src/sim/stats';
import { YardSiege } from '../../src/sim/yard-siege';
import { YardVisitors } from '../../src/sim/yard-visitors';

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const AROUND = Array.from({ length: 15 }, (_, i) => wrap(i * Math.PI / 7.5)).filter((b) => !peacefulAt(b, data));

function yard(bearings: readonly number[]) {
  const fog = loadFog('', data), world = new Population(data), v = new YardVisitors(data, [], world), s = new YardSiege(data, () => fog);
  const base = computeStats(newProgress(), data), stats = { ...base, house: { ...base.house, hp: 1e6 } };
  for (const bearing of bearings) s.roads.push({ bearing, reach: 190, waveIn: 0 });
  const run = (seconds: number, f: { soon?: boolean; pending?: boolean } = {}) => {
    for (let i = 0; i < seconds * 15; i++) {
      v.step(1 / 15, 0, 11.5, 0, false, false);
      s.step(1 / 15, v, stats, { cleaning: false, held: false, dragon: false, miner: false, ...f });
    }
  };
  const seen = (from: number, to: number) => v.guests.filter((g) => g.monster.alive && !g.leaving).map((g) => ({ a: Math.atan2(g.monster.wx, g.monster.wy), r: Math.hypot(g.monster.wx, g.monster.wy) })).filter((g) => g.r >= from && g.r < to);
  return { v, s, run, seen };
}

it('길이 다 열리면 평소에는 최근 세 길로만 오고, 큰 습격 때는 왕국만 빼고 빈틈없이 온다', () => {
  const y = yard(AROUND);
  y.run(30);
  expect(y.v.roads).toEqual(y.s.roads.slice(-3));
  y.v.capacity = 4000;
  y.run(22, { soon: true });
  // 집결: 멀리서 고리를 이루고 기다린다
  expect(y.v.holding).toBe(true);
  expect(y.seen(70, 200).length).toBeGreaterThan(2000);
  const before = y.seen(0, 60).length;
  y.run(.1, { pending: true });
  y.run(14);
  expect(y.s.horde).toBeGreaterThan(0);
  expect(y.seen(0, 60).length).toBeGreaterThan(before * 1.8);
  const bins = new Array<number>(36).fill(0);
  for (const g of y.seen(0, 120)) bins[Math.floor((g.a / Math.PI / 2 + 1) % 1 * 36)]++;
  bins.forEach((n, i) => { if (!peacefulAt(wrap((i + .5) * Math.PI / 18), data)) expect(n, `${i * 10}도`).toBeGreaterThan(20); });
  // 이미 집에 붙어 뒷벽을 때리는 것만 왕국 쪽에 설 수 있다
  expect(y.seen(20, 200).some((g) => peacefulAt(g.a, data))).toBe(false);
});

it('길이 하나뿐이면 큰 습격도 그 길로만 온다', () => {
  const y = yard([0]);
  y.v.capacity = 4000;
  y.run(20, { soon: true });
  y.run(.1, { pending: true });
  y.run(12);
  const all = y.seen(45, 200);      // 집 바로 앞에서는 꽉 차면 옆으로 밀려난다
  expect(all.length).toBeGreaterThan(200);
  expect(all.filter((g) => Math.abs(g.a) > .7).length).toBeLessThan(12);
});

it('큰 습격이 끝나면 길이 아닌 데 있던 무리는 돌아간다', () => {
  const y = yard(AROUND);
  y.v.capacity = 3000;
  y.run(20, { soon: true });
  y.run(.1, { pending: true });
  y.run(8);
  y.s.horde = .01;
  y.run(1);
  const most = y.v.count;
  y.run(40);
  expect(y.v.count).toBeLessThan(most * .75);
});
