import { expect, it } from 'vitest';
import { pickSeat, SEATS } from '../../src/sim/house-ring';
import { GAME_DATA } from '../../src/sim/data';
import { newProgress } from '../../src/sim/progress';
import { Population } from '../../src/sim/population';
import { YardSiege } from '../../src/sim/yard-siege';
import { YardVisitors } from '../../src/sim/yard-visitors';
import { loadFog } from '../../src/sim/fog';
import { computeStats } from '../../src/sim/stats';

const CALM = { cleaning: false, held: false, dragon: false, miner: false };
function crowded() {
  const world = new Population(GAME_DATA), guests = new YardVisitors(GAME_DATA, [], world), siege = new YardSiege(GAME_DATA, () => loadFog('', GAME_DATA));
  const stats = computeStats(newProgress(), GAME_DATA);
  stats.house.hp = 1e9;
  siege.roads.push({ bearing: 0, reach: 190 }, { bearing: 1, reach: 190 }, { bearing: -1, reach: 190 });
  const run = (seconds: number, cleaning = false) => { for (let t = 0; t < seconds; t += .1) { guests.step(.1, 0, 9, 0, false, false); siege.step(.1, guests, stats, { ...CALM, cleaning }); } };
  return { guests, run };
}

it('앞줄이 차면 뒤로 겹겹이 서고 막힌 자리는 비운다', () => {
  const taken = new Set<number>(), shut = SEATS.map((_, i) => i === 0);
  for (let i = 1; i < SEATS.length; i++) { const s = pickSeat(0, taken, shut); expect(taken.has(s)).toBe(false); expect(s).toBeGreaterThan(0); taken.add(s); }
  expect(pickSeat(0, taken, shut)).toBe(-1);
});

it('마당을 가득 채우되 영웅을 비켜 서고, 방치할 때만 춤추고, 집이 무너지면 돌아간다', () => {
  const { guests, run } = crowded(), hero = { x: 3, y: 9, r: .5 };
  guests.solid.push(hero);
  run(150);
  const seated = guests.guests.filter(g => g.monster.alive && g.seat >= 0 && g.pose !== 'walk');
  expect(seated.length).toBeGreaterThan(60);
  for (const g of seated) expect(Math.hypot(g.monster.wx - hero.x, g.monster.wy - hero.y)).toBeGreaterThan(1);
  expect(guests.dancers).toHaveLength(0);
  guests.ignored = true;
  run(.2);
  expect(guests.dancers.length).toBeGreaterThan(20);
  guests.ignored = false;
  run(.2);
  expect(guests.dancers).toHaveLength(0);
  const before = guests.count;
  run(40, true);
  expect(guests.count).toBeLessThan(before * .1);
}, 60_000);
