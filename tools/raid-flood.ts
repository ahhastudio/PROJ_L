// Run separately from the fast tests with: node --import tsx tools/raid-flood.ts [200000] [maple_stream] [--fight]
import assert from 'node:assert/strict';
import { GAME_DATA } from '../src/sim/data';
import { floodSetup, FLOOD_HZ, FloodHorde, RESERVOIR } from '../src/sim/flood';
import { Population, WORLD_TOTAL } from '../src/sim/population';
import { newProgress } from '../src/sim/progress';
import { RaidSim } from '../src/sim/raid';
import { computeStats } from '../src/sim/stats';

const dt = 1 / FLOOD_HZ;
const setup = floodSetup(process.argv[2], process.argv[3]);
const count = setup.count;

function measure(fight: boolean) {
  const pop = new Population(GAME_DATA);
  const raid = new RaidSim(GAME_DATA, 0, 4 + setup.variant, setup.foe, undefined, pop, setup);
  const grid = raid.terrain.flood!;
  assert.equal(raid.monsters.length, count);
  assert.equal(new Set(raid.monsters.map(m => m.worldId)).size, count);
  const start = grid.hp.slice();
  for (const post of raid.posts) {
    const at = grid.local(post.x, post.y);
    assert.equal(grid.hp[grid.index(at.x, at.d)], 0);
  }
  const save = newProgress();
  save.levels = { sword_wide: 2, common_charge: 5 };
  const stats = computeStats(save, GAME_DATA);
  const origin = raid.positionOf('sword');
  // In the transport case keep the sink open even after the normal defeat threshold.
  const horde = fight ? null : new FloodHorde(raid.monsters, grid);
  const samples: number[] = [];
  const corridors = grid.distance.reduce((total, cost, i) =>
    total + Number(cost > 0 && cost < 65535 && grid.d(i) < RESERVOIR), 0);
  const seen = new Uint32Array(grid.hp.length);
  let firstArrival: number | undefined, peakCells = 0;
  let leaks = 0, maxInGap = 0, next = stats.chargeTime;
  // 무리가 줄 서서 들어오므로 다 빠지는 데 시간이 걸린다
  for (let step = 0; step < 300 * FLOOD_HZ; step++) {
    const t = step * dt, then = performance.now();
    if (horde) {
      horde.step(dt, t, () => GAME_DATA.balance.raid.walkSpeed);
      for (const m of raid.monsters) if (m.alive && m.wx*m.wx + m.wy*m.wy <= grid.yard**2) {
        m.alive = false;
        leaks++;
      }
    } else {
      if (t + dt >= next) {
        // 게임의 자동 조준처럼 가장 가까운 몬스터를 겨눈다
        let aim = raid.bearing, best = Infinity;
        for (const m of raid.monsters) if (m.alive) {
          const dd = (m.wx-origin.x)**2 + (m.wy-origin.y)**2;
          if (dd < best) { best = dd; aim = Math.atan2(m.wx-origin.x, m.wy-origin.y); }
        }
        raid.fire(stats, { ox: origin.x, oy: origin.y, bearing: aim, chargeRatio: 1, pitch: 0 });
        next = t + dt + stats.chargeTime;
      }
      for (const e of raid.step(stats, dt)) if (e.type === 'raidLeak') leaks++;
    }
    samples.push(performance.now() - then);
    if (leaks && firstArrival === undefined) firstArrival = t + dt;
    let gap = 0, occupied = 0;
    for (const m of raid.monsters) if (m.alive && !m.queued) {
      const i = grid.index(grid.cos*m.wx - grid.sin*m.wy, grid.sin*m.wx + grid.cos*m.wy);
      if (!(i >= 0) || grid.hp[i]) throw Error(`Invalid position at step ${step}, id ${m.id}`);
      if (start[i]) gap++;
      if (!start[i] && grid.distance[i] && grid.d(i) < RESERVOIR && seen[i] !== step + 1) {
        seen[i] = step + 1;
        occupied++;
      }
    }
    peakCells = Math.max(peakCells, occupied);
    maxInGap = Math.max(maxInGap, gap);
    if (raid.outcome !== 'ongoing' || leaks === count) break;
  }
  const { kills } = raid.result();
  samples.sort((a,b) => a-b);
  console.log({
    test: fight ? 'automatic sword' : 'open drain', count,
    seconds: samples.length/FLOOD_HZ, kills, leaks, outcome: raid.outcome,
    firstArrival, peakCorridorPercent: Math.round(100 * peakCells / corridors),
    cleared: start.filter((v,i) => v && !grid.hp[i]).length, maxInGap,
    meanMs: samples.reduce((a,b) => a+b,0) / samples.length, p95Ms: samples[Math.floor(samples.length*.95)],
  });
  assert.equal(pop.remaining, WORLD_TOTAL - kills);
  assert.equal(raid.monsters.filter(m => m.alive).length + kills + leaks, count);
  if (fight) {
    assert.notEqual(raid.outcome, 'ongoing');
    // 기사단 맵은 갓 시작한 파티로는 첫 처치 전에 질 수 있다(밸런스는 나중)
    if (grid.theme !== 'kingdom') assert.ok(kills > 0);
    // A straight shot through an open gate need not breach a wall.
    if (grid.theme === 'default' && !setup.variant) assert.ok(maxInGap > 0);
  } else assert.equal(leaks, count);
}

if (!process.argv.includes('--fight')) measure(false);
measure(true);
