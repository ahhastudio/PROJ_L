/**
 * node --import tsx tools/raid-balance.ts grow balanced 4
 * node --import tsx tools/raid-balance.ts batch cases.txt > results.jsonl
 *
 * 한 줄에 성장 유형, 차수, 맵, 배치, 전투 시드, 비교 조건을 공백으로 구분한다.
 * balanced 2 pine_fork home 4 dry
 * balanced 2 pine_fork home 4 ice
 * 성장 기록은 RAID_OUT 아래에 보관한다. 병렬 실행 시 batch cases.txt 0 4 처럼
 * 0부터 시작하는 작업 번호와 전체 작업 수를 끝에 붙이면 해당 행들만 출력한다.
 * 한 번의 일반 공격을 한 판으로 보고, 동료의 마당 수입과 합동기는 생략한다.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { GAME_DATA as data } from '../src/sim/data';
import { FLOOD_HZ } from '../src/sim/flood';
import { RaidSim } from '../src/sim/raid';
import { RunSim } from '../src/sim/run';
import { Population } from '../src/sim/population';
import { computeStats, unlockedClasses } from '../src/sim/stats';
import { raidBlessing } from '../src/sim/blessing';
import { RaidAttack } from '../src/game-flow';
import {
  applyRaidResult,
  applyRunResult,
  buyNode,
  canBuy,
  newProgress,
  nodePrice,
  raidReady,
  raidInterval,
  tickCleanup,
  tickRaid,
} from '../src/sim/progress';
import { ownedInstances, hasFacing, copyOf, itemOf } from '../src/sim/instances';
import { corridorMonsters } from '../src/sim/field';
import { playerLevel, REGIONS } from '../src/sim/regions';
import { launchBoost, ownedRelics } from '../src/sim/relics';
import { Rng } from '../src/sim/rng';
import type { Progress, PartyStats, ItemId, WonderId } from '../src/sim/types';
const dt = 1 / FLOOD_HZ;
const dir = process.env.RAID_OUT ?? '.astra/raid-balance';
const profiles = ['low', 'balanced', 'attack', 'defense', 'farm'];
function shop(p: Progress, profile: string, income: number) {
  const reserve = profile === 'low' ? Math.floor(income * 0.5) : 0;
  while (true) {
    let best = '',
      bestCost = Infinity;
    for (const node of data.nodes) {
      const id = node.id;
      const price = nodePrice(p, node, data);
      if (price > p.gold - reserve || !canBuy(p, id, data)) continue;
      const defense = /^(house|item)_/.test(id);
      const attack = /^(sword|archer|mage|priest)_/.test(id) || id === 'common_charge';
      let priority = 1;
      if (profile === 'defense' && defense) priority = 8;
      if (profile === 'attack' && attack) priority = 6;
      if (profile === 'farm' && /_(gold|greed|bounty)$/.test(id)) priority = 8;
      if (price / priority < bestCost) {
        bestCost = price / priority;
        best = id;
      }
    }
    if (!best || !buyNode(p, best, data)) break;
  }
}
function prepare(sim: RaidSim, stats: PartyStats) {
  sim.equip([...stats.active, ...ownedInstances(stats.items)], stats.items!);
  sim.applyLayout({});
}
function fight(sim: RaidSim, stats: PartyStats) {
  stats = raidBlessing(stats);
  const origin = sim.positionOf(stats.main),
    attack = new RaidAttack(0);
  let leaks = 0,
    first = 0,
    frost = 0,
    frozenSeconds = 0;
  const credit: Record<string, number> = {};
  while (sim.outcome === 'ongoing' && sim.time < 150) {
    if (stats.relic?.freeze) for (const m of sim.monsters) if (m.alive && m.frozen) frozenSeconds += dt;
    if (attack.update(dt, stats.chargeTime, false)) {
      let bearing = sim.bearing,
        bd = Infinity;
      for (const m of sim.monsters)
        if (m.alive && !m.queued) {
          const x = m.wx - origin.x,
            y = m.wy - origin.y,
            dist = x * x + y * y;
          if (dist < bd) {
            bd = dist;
            bearing = Math.atan2(x, y);
          }
        }
      sim.fire(stats, { ox: origin.x, oy: origin.y, bearing, chargeRatio: 1, pitch: 0 });
    }
    for (const e of sim.step(stats, dt)) {
      if (e.type === 'relic' && e.kind === 'freeze') frost++;
      if (e.type === 'raidLeak') {
        leaks++;
        if (!first) first = sim.time;
      }
      if (e.type === 'kill') credit[e.by] = (credit[e.by] ?? 0) + 1;
    }
  }

  return {
    frost,
    frozenSeconds: +frozenSeconds.toFixed(2),
    fence: sim.fence,
    spawn: sim.monsters.length,
    out: sim.outcome,
    sec: +sim.time.toFixed(2),
    house: +sim.house.toFixed(4),
    leaks,
    first: +first.toFixed(2),
    ...sim.result(),
    credit,
  };
}
function grow(profile: string, seed: number) {
  if (!profiles.includes(profile) || !Number.isSafeInteger(seed))
    throw Error('Expected growth profile and integer seed');
  const p = newProgress(),
    pop = new Population(data),
    rng = new Rng(seed);
  let income = 0,
    attempt = 0;
  const stages = data.balance.raid.difficulty;
  // 한 판에 최소 3초로 추산하고 재도전할 시간도 남긴다.
  const maxRuns = Math.ceil(stages.reduce((sum, _, i) => sum + raidInterval(i, data), 0) * 2 / 3);
  while (p.runs < maxRuns && p.raidsCleared < stages.length) {
    const stats = computeStats(p, data);
    const region = REGIONS.filter((r) => !p.regionsCleared.includes(r.id)).sort((a, b) => a.level - b.level)[0];
    const sector = region?.sector ?? data.sectors[0],
      mid = (sector.fromDeg + sector.toDeg) / 2;
    const bearing = ((mid + rng.range(-34, 34)) * Math.PI) / 180;
    const ratio = profile === 'farm' && p.runs % 3 !== 2 ? 0.7 : 1;
    const reach = 220;
    pop.step(stats.chargeTime * ratio, false);
    const load = (from: number, until: number) => corridorMonsters(1, 0, 0, bearing, data, p, [], pop, from, until);
    const run = new RunSim(data, stats, load(0, reach), {
      ox: 0,
      oy: 0,
      bearing,
      chargeRatio: ratio,
      pitch: 0,
      shotNo: p.runs,
      boost: launchBoost(stats.relic, ratio, ratio < 1, p.runs),
    });
    run.stream(reach, load);
    while (!run.finished) run.step(1 / data.balance.simHz);
    const prev = p.gold;
    applyRunResult(p, run.result(), data);
    income += p.gold - prev;
    const activeSeconds = stats.chargeTime * ratio + 3;
    tickCleanup(p, activeSeconds);
    tickRaid(p, activeSeconds, data);
    if (p.runs % 20 === 0) console.log('field', p.runs, Math.round(p.bestDistance), income, playerLevel(p));
    if (raidReady(p)) {
      const tier = p.raidsCleared + 1,
        stats = computeStats(p, data);
      const prefix = dir + '/' + profile + '-' + tier;
      const record = {
        profile,
        tier,
        seed,
        runs: p.runs,
        level: playerLevel(p),
        best: p.bestDistance,
        income,
        spent: income - p.gold,
        stats,
        progress: p,
      };
      console.log(
        'raid',
        tier,
        p.foePending,
        p.runs,
        record.level,
        Math.round(income),
        Math.round(record.spent),
        stats.active,
        stats.items,
      );
      if (!p.foePending && !attempt)
        writeFileSync(prefix + '.json', JSON.stringify({ ...record, pop: pop.save([]) }));
      const sim = new RaidSim(data, tier - 1, p.runs, p.foePending, undefined, pop);
      prepare(sim, stats);
      const res = fight(sim, stats);
      console.log('fight', sim.mapId, res.out, res.sec, res.leaks, res.kills, res.gold, res.house);
      if (res.out === 'ongoing') throw Error('Raid timeout');
      pop.standDown();
      income += res.gold;
      applyRaidResult(
        p,
        res.out === 'success',
        res.gold,
        unlockedClasses(p, data),
        data,
        new Rng(0x7a1d ^ (p.runs * 31 + p.raidsCleared)),
        sim.foe,
      );
      if (!sim.foe) attempt = res.out === 'success' ? 0 : attempt + 1;
      if (attempt >= 20) break;
    }
    shop(p, profile, income);
  }
  if (p.raidsCleared < stages.length) throw Error('Growth stopped before clearing all raid difficulty samples');
}

const plans: Record<string, Record<string, number[]>> = {
  home: {
    sword: [0, 19],
    archer: [-13, 15],
    mage: [13, 15],
    priest: [-5, 18],
    pillow: [5, 18],
    fan: [-8, 23],
    clock: [0, 25],
    sprinkler: [8, 23],
    sofa: [0, 29],
  },
  front: {
    sword: [0, 49],
    archer: [-19, 47],
    mage: [19, 47],
    priest: [0, 42],
    pillow: [-7, 50],
    fan: [7, 51],
    clock: [-3, 59],
    sprinkler: [4, 58],
    sofa: [0, 63],
  },
  split: {
    sword: [0, 26],
    archer: [-22, 33],
    mage: [22, 33],
    priest: [3, 23],
    pillow: [-11, 39],
    fan: [9, 36],
    clock: [-24, 48],
    sprinkler: [24, 46],
    sofa: [0, 39],
  },
};
function deploy(sim: RaidSim, stats: PartyStats, kind: string, seed: number) {
  prepare(sim, stats);
  if (kind === 'base') return;
  const grid = sim.grid,
    keys = [...stats.active, ...ownedInstances(stats.items)];
  const tiles = [];
  for (let i = 0; i < grid.hp.length; i++) {
    const d = grid.d(i),
      x = grid.x(i);
    if (grid.hp[i] || Math.hypot(x, d) > data.balance.raid.placeRange || d < 10) continue;
    tiles.push({ x, d, score: 0 });
  }
  const rng = new Rng(seed);
  for (const key of keys) {
    const id = itemOf(key) ?? key,
      copy = copyOf(key);
    const plan = plans[kind] ?? plans.split;
    const [base, d] = plan[id];
    const tx = kind === 'random' ? rng.range(-46, 46) : copy === 1 ? -base : copy === 2 ? 0 : base;
    const td = kind === 'random' ? rng.range(15, 60) : d + copy * 4;
    for (const t of tiles) {
      t.score = (t.x - tx) ** 2 + (t.d - td) ** 2;
      if (kind === 'terrain' || kind === 'lane') {
        // Prefer tiles beside cover, or long firing lines toward the reservoir.
        const w = grid.world(t.x, t.d);
        const ray = (a: number) => Math.min(70, sim.shotLimit(w.wx, w.wy, sim.bearing + a));
        t.score -=
          kind === 'terrain'
            ? 5 * (20 - Math.min(20, ray(-1.57), ray(1.57)))
            : 2 * (ray(0) + 0.5 * ray(-0.25) + 0.5 * ray(0.25));
      }
    }
    tiles.sort((a, b) => a.score - b.score);
    if (
      !tiles.some(({ x, d }) => {
        const w = grid.world(x, d);
        return sim.placeAt(key, w.wx, w.wy, keys, hasFacing(key) ? sim.bearing : undefined);
      })
    )
      throw Error('no placement ' + key);
  }
}

function trial(profile: string, tier: number, map: string, kind: string, seed: number, variant: string) {
  if (!profiles.includes(profile) || !Number.isInteger(tier) || tier < 1 || !Number.isSafeInteger(seed))
    throw Error('Invalid profile, tier or seed');
  if (!data.raidMaps.some((m) => m.id === map)) throw Error('Unknown map ' + map);
  if (!layouts.includes(kind)) throw Error('Unknown layout ' + kind);
  if (
    !['owned', 'ice', 'dry', 'none', 'gear1'].includes(variant) &&
    !variant.startsWith('skip-') &&
    !variant.startsWith('add-')
  )
    throw Error('Unknown variant ' + variant);
  const { progress, pop, level, runs } = JSON.parse(
    readFileSync(dir + '/' + profile + '-' + tier + '.json', 'utf8'),
  ) as { progress: Progress; pop: ReturnType<Population['save']>; level: number; runs: number };
  const game = variant === 'none' ? { ...data, relics: [] } : data;
  if (variant === 'ice' || variant === 'dry') {
    progress.landmarksDone = progress.landmarksDone.filter((x) => x !== 'snowman_captain');
    if (variant === 'ice') progress.landmarksDone.push('snowman_captain');
  }
  if (variant.startsWith('add-')) {
    const relic = data.relics.find((r) => r.id === variant.slice(4));
    if (!relic) throw Error('Unknown relic: ' + variant);
    const src = relic.source;
    if (src.kind === 'castle') progress.castleFallen = true;
    else if (src.kind === 'wonder') progress.wondersDone.push(src.id as WonderId);
    else progress.landmarksDone.push(src.id);
  }
  const stats = computeStats(progress, game);
  const foe = map === 'kingdom_gate3' ? 'knights' : map === 'kingdom_gate5' ? 'allKnights' : null;
  const bearing = foe ? Math.PI : map.startsWith('snow') ? -Math.PI / 2 : map.startsWith('maple') ? Math.PI / 2 : 0;
  const sim = new RaidSim(game, tier - 1, seed, foe, undefined, new Population(game, pop), { map, bearing });
  deploy(sim, stats, kind, seed);
  if (variant === 'gear1') {
    for (const key of Object.keys(stats.items!) as ItemId[]) stats.items![key] = Math.min(stats.items![key], 1);
    sim.equip([...stats.active, ...ownedInstances(stats.items)], stats.items!);
  }
  if (variant.startsWith('skip-')) {
    const id = variant.slice(5);
    if (id === stats.main || (!itemOf(id) && !stats.active.some((c) => c === id))) throw Error('Cannot remove ' + id);
    if (itemOf(id)) stats.items![id as ItemId] = 0;
    else stats.active = stats.active.filter((c) => c !== id);
    sim.equip([...stats.active, ...ownedInstances(stats.items)], stats.items!);
  }
  const layout = sim.layout();
  const res = fight(sim, stats);
  if (res.out === 'success' && res.spawn !== res.kills + res.leaks) throw Error('unaccounted raiders');
  console.log(
    JSON.stringify({
      profile,
      tier,
      map,
      kind,
      seed,
      variant,
      level,
      runs,
      layout,
      items: stats.items,
      active: stats.active,
      power: stats.sword.power,
      powers: stats.active.map((cls) => stats[cls].power),
      levels: progress.levels,
      relics: ownedRelics(progress, game).map((r) => r.id),
      ...res,
    }),
  );
}
const layouts = ['base', 'home', 'front', 'split', 'terrain', 'lane', 'random'];
const command = process.argv[2];
if (command === 'grow') {
  mkdirSync(dir, { recursive: true });
  grow(process.argv[3], Number(process.argv[4] ?? 4));
} else if (command === 'matrix') {
  // 성장 유형별로 저장한 같은 부대와 보유 유물로 전 지형·배치를 대조한다.
  const [tier = '2', count = '1'] = process.argv.slice(3);
  if (!Number.isSafeInteger(+count) || +count < 1) throw Error('Expected positive seed count');
  for (const profile of profiles)
    for (const map of data.raidMaps)
      for (const layout of layouts)
        for (let seed = 4; seed < 4 + +count; seed++) console.log(profile, tier, map.id, layout, seed);
} else if (command === 'batch') {
  const [path, index = '0', total = '1'] = process.argv.slice(3);
  if (!Number.isSafeInteger(+index) || !Number.isSafeInteger(+total) || +index < 0 || +index >= +total)
    throw Error('Invalid worker index or count');
  const lines = readFileSync(path, 'utf8')
    .split('\n')
    .filter((line) => line.trim() && !line.trim().startsWith('#'));
  for (const [i, line] of lines.entries()) {
    if (i % +total !== +index) continue;
    const [profile, tier, map, kind, seed, variant = 'owned'] = line.trim().split(/\s+/);
    trial(profile, +tier, map, kind, +seed, variant);
  }
} else {
  console.error('grow [' + profiles.join('|') + '] [seed]  •  matrix [tier] [seeds]  •  batch file [index total]');
  process.exitCode = 1;
}
