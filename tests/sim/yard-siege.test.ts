import { describe, expect, it } from 'vitest';
import { Magazines } from '../../src/magazine';
import { GAME_DATA as data } from '../../src/sim/data';
import { loadFog } from '../../src/sim/fog';
import { Population } from '../../src/sim/population';
import { newProgress } from '../../src/sim/progress';
import { computeStats } from '../../src/sim/stats';
import { wallAt } from '../../src/sim/house-ring';
import { peacefulAt } from '../../src/sim/field';
import { bearingOff, YardRails } from '../../src/sim/yard-rails';
import { YardSiege } from '../../src/sim/yard-siege';
import { YardTurrets } from '../../src/sim/yard-turrets';
import { ROYAL_COMPANY, YardVisitors } from '../../src/sim/yard-visitors';

const CALM = { cleaning: false, held: false, dragon: false, miner: false };
function yard() {
  const world = new Population(data), fog = loadFog('', data), guests = new YardVisitors(data, [], world), siege = new YardSiege(data, () => fog);
  siege.firstRoads();
  return { world, fog, guests, siege, stats: computeStats(newProgress(), data) };
}

describe('첫 길', () => {
  const fresh = () => {
    const y = yard();
    y.siege.firstRoads(undefined, true);
    const most = { biting: 0, raiders: 0 };
    const run = (seconds: number) => {
      most.biting = most.raiders = 0;
      for (let t = 0; t < seconds; t += .1) {
        y.guests.step(.1, 0, 0, 0, false, false);
        y.siege.step(.1, y.guests, y.stats, CALM);
        y.siege.house = 1;
        most.biting = Math.max(most.biting, y.siege.biting);
        most.raiders = Math.max(most.raiders, y.guests.guests.filter(g => g.raider && g.monster.alive).length);
      }
      return most.raiders;
    };
    return { ...y, run, most };
  };

  it('새 게임에는 길이 없어 아무도 덤비거나 집 앞으로 모이지 않는다', () => {
    const { siege, guests, run, most } = fresh();
    const near = () => guests.guests.filter(g => g.monster.alive && g.range < 30).length, before = near();
    expect(run(60)).toBe(0);
    expect(most.biting).toBe(0);
    expect(siege.roads).toHaveLength(0);
    expect(near()).toBeLessThanOrEqual(before + 5);
    expect(guests.count).toBeLessThanOrEqual(200);
  });

  it('공격이 닿은 쪽에 길이 열리면 조금씩 늘어난다', () => {
    const { siege, guests, run } = fresh();
    run(20);
    siege.provoke({ ox: 0, oy: 0, bearing: .5 }, 141);
    expect(siege.roads).toHaveLength(1);
    const few = run(20), early = guests.count;
    run(40);
    const half = run(25);
    run(100);
    const many = run(20);
    expect(few).toBeGreaterThan(0);
    expect(few).toBeLessThanOrEqual(6);
    expect(half).toBeGreaterThan(few);
    expect(many).toBeGreaterThan(half);
    expect(early).toBeLessThan(330);
    expect(guests.count).toBeGreaterThan(early * 1.8);
    expect(siege.roads[0].age).toBeUndefined();
  });

  it('공격이 닿은 데까지, 첫 결계 안쪽의 마물만 그 길로 온다', () => {
    const { world, guests, siege, run } = fresh();
    siege.provoke({ ox: 0, oy: 0, bearing: .5 }, 141);
    const strays = new Set(guests.guests.filter((g) => g.monster.alive));
    for (let t = 0; t < 60; t++) {
      run(1);
      for (const g of guests.guests) {
        if (!g.monster.alive || strays.has(g) || !g.queued && !g.raider) continue;
        expect(world.birthZone(g.monster.worldId!)?.id).toBe('yard');
        expect(Math.abs(bearingOff(Math.atan2(g.monster.wx, g.monster.wy), .5))).toBeLessThan(Math.PI);
      }
    }
    expect(guests.guests.filter((g) => g.monster.alive && !g.leaving && Math.abs(bearingOff(g.angle, .5)) < .45).length).toBeGreaterThan(30);
  }, 60000);

  it('더 깊이 뚫는 공격만 새로 길을 낸 것으로 친다', () => {
    const { siege } = fresh(), at = { ox: 0, oy: 0, bearing: .5 };
    expect(siege.digs(at, 141)).toBe(true);
    siege.provoke(at, 141);
    expect([siege.digs(at, 141), siege.digs(at, 190), siege.digs({ ...at, bearing: -1 }, 100), siege.digs({ ...at, bearing: Math.PI }, 300)]).toEqual([false, true, true, false]);
  });

  it('저장한 길의 나이를 잇고, 예전 저장의 저절로 난 앞길은 열지 않은 것으로 본다', () => {
    const { siege } = fresh();
    siege.firstRoads([{ bearing: .5, reach: 141, age: 42 }]);
    expect(siege.roads).toMatchObject([{ bearing: .5, reach: 141, age: 42 }]);
    siege.firstRoads([{ bearing: 0, reach: 300, waveIn: 0 }]);
    expect(siege.roads).toHaveLength(0);
    siege.firstRoads([]);
    expect(siege.roads).toHaveLength(0);
    siege.firstRoads([{ bearing: .5, reach: 900, waveIn: 0 }]);
    expect(siege.roads).toMatchObject([{ reach: 900, age: undefined }]);
  });
});

describe('왕국 기사단의 마당 진입', () => {
  it('남쪽에서 실제 공격 대상으로 달려와 울타리를 부수고 집에 도달한다', () => {
    const { world, guests, siege, stats } = yard();
    const before = world.remaining;
    expect(guests.royalCharge(false)).toBe(ROYAL_COMPANY);
    const targets = guests.targets().filter(m => m.type === 'knight');
    expect(targets).toHaveLength(ROYAL_COMPANY);
    expect(targets.every(m => m.wy < -45 && !world.inField(m.worldId!))).toBe(true);
    guests.onAttack(0, 0, Math.PI);
    let first = Infinity;
    for (let t = 0; t < 32 && siege.house === 1; t += .05) {
      guests.step(.05, 0, 0, Math.PI, false, false);
      siege.step(.05, guests, stats, CALM);
      if (siege.biting) first = Math.min(first, t);
    }
    expect(first).toBeLessThan(6);
    expect(siege.house).toBeLessThan(1);
    expect(world.remaining).toBe(before);
    guests.callOff();
    expect(guests.royalAttack).toBe(false);
    expect(targets.every(m => world.inField(m.worldId!))).toBe(true);
  });

  it('대열이 막히면 뒷줄은 제자리에서 기다리고 앞줄에 빈자리가 생기면 전진한다', () => {
    const { guests } = yard();
    expect(guests.royalCharge(false)).toBeGreaterThanOrEqual(300);
    const advance = () => guests.step(.05, 0, 0, Math.PI, false, false);
    for (let i = 0; i < 210; i++) advance();
    const knights = guests.guests.filter(g => g.monster.type === 'knight');
    const rear = knights.filter(g => g.royalStop !== undefined);
    expect(rear.length).toBeGreaterThan(200);
    expect(rear.every(g => g.pose === 'wait' && g.speed === 0)).toBe(true);
    const front = knights.find(g => g.royalStop === undefined)!;
    front.monster.alive = false;
    advance();
    expect(rear.some(g => g.pose === 'walk' && g.speed > 0)).toBe(true);
  });

  it('성이 무너지면 두 부대가 오고 이어하기 후에도 기사와 체력이 유지된다', () => {
    const { guests, world } = yard();
    expect(guests.royalCharge(true)).toBe(2 * ROYAL_COMPANY);
    const leaders = guests.guests.filter(g => g.monster.type === 'knight' && g.monster.wy > -55);
    expect(leaders).toHaveLength(6);
    const first = leaders[0];
    first.monster.hp *= .62;
    const saved = world.save(guests.guests.map(g => g.monster));
    const restored = new YardVisitors(data, [], new Population(data, saved), saved);
    expect(restored.raiders).toBe(2 * ROYAL_COMPANY);
    const same = restored.guests.find(g => g.monster.worldId === first.monster.worldId)!;
    expect(same.monster.type).toBe('knight');
    expect(same.monster.hp).toBeCloseTo(first.monster.hp);
    expect(same.monster.wy).toBeCloseTo(first.monster.wy);
  });
});

describe('마당의 집 지키기', () => {
  it('가만히 두면 앞길의 울타리부터 부서지고 그다음 집이 무너진다', () => {
    const { world, guests, siege, stats } = yard();
    let rail = Infinity, fell = Infinity;
    siege.onRail = () => { rail = Math.min(rail, t); };
    let t = 0;
    for (; t < 240 && fell === Infinity; t += .05) {
      world.step(.05, false);
      guests.step(.05, 0, 11.5, 0, false, false);
      if (siege.step(.05, guests, stats, CALM)) fell = t;
    }
    expect(rail).toBeLessThan(fell);
    expect(fell).toBeLessThan(240);
    expect(siege.house).toBe(1);
  });

  it('울타리를 넘은 마물은 겹치지 않고 집을 둘러싸며, 벽을 뚫고 지나가지 않는다', () => {
    const { world, guests, siege, stats } = yard();
    const tough = { ...stats, house: { ...stats.house, hp: 1e6 } };
    for (let t = 0; t < 200; t += .05) {
      world.step(.05, false);
      guests.step(.05, 0, 11.5, 0, false, false);
      siege.step(.05, guests, tough, CALM);
      for (const m of guests.biters) expect(Math.hypot(m.wx, m.wy)).toBeGreaterThan(wallAt(Math.atan2(m.wx, m.wy)) + .5);
    }
    const near = guests.biters.filter((m) => Math.hypot(m.wx, m.wy) < 8);
    expect(near.length).toBeGreaterThan(12);
    near.forEach((a, i) => near.slice(i + 1).forEach((b) => expect(Math.hypot(a.wx - b.wx, a.wy - b.wy)).toBeGreaterThan(1.1)));
    // 앞길로만 들어왔어도 집 뒤까지 돌아간다
    expect(new Set(near.map((m) => Math.floor((Math.atan2(m.wx, m.wy) + Math.PI) / (Math.PI / 2)) % 4)).size).toBe(4);
  }, 60000);

  it('울타리가 뚫리면 구경하지 않고 몰려들고, 마당이 꽉 차면 남은 울타리를 부순다', () => {
    const { world, guests, siege, stats } = yard();
    const tough = { ...stats, house: { ...stats.house, hp: 1e6 } }, fence = data.balance.yardRadius;
    let broke = Infinity, rails = 0, house = 0, rail = 0, raiders = 0;
    siege.onRail = () => { broke = Math.min(broke, t); rails++; };
    let t = 0;
    for (; t < broke + 70 && t < 160; t += .05) {
      world.step(.05, false);
      guests.step(.05, 0, 11.5, 0, false, false);
      siege.step(.05, guests, tough, CALM);
      const near = guests.biters.filter((m) => Math.hypot(m.wx, m.wy) < fence - 1).length;
      house = Math.max(house, near);
      rail = Math.max(rail, near > 12 ? guests.biters.length - near : 0);
      raiders = Math.max(raiders, guests.guests.filter((g) => g.raider && g.monster.alive).length);
    }
    expect(raiders).toBeGreaterThan(60);
    expect(house).toBeGreaterThan(15);
    expect(rail).toBeGreaterThan(10);
    expect(rails).toBeGreaterThan(3);
  }, 60000);

  it('큰 습격도 열린 길로만 오고, 길이 아닌 쪽에는 이탈한 몇 마리뿐이다', () => {
    const { world, guests, siege, stats } = yard();
    const tough = { ...stats, house: { ...stats.house, hp: 1e6 } };
    const run = (seconds: number, pending: boolean): number => {
      let most = 0;
      for (let t = 0; t < seconds; t += .05) {
        world.step(.05, false);
        guests.step(.05, 0, 11.5, 0, false, false);
        siege.step(.05, guests, tough, { ...CALM, pending });
        most = Math.max(most, guests.guests.filter((g) => g.raider && g.monster.alive).length);
      }
      return most;
    };
    run(20, false);
    const usual = run(15, false), raid = run(25, true);
    expect(siege.horde).toBeGreaterThan(0);
    expect(raid).toBeGreaterThan(usual);
    const aside = guests.guests.filter((g) => g.monster.alive && !g.raider && !g.leaving && siege.roads.every((r) => Math.abs(bearingOff(g.angle, r.bearing)) > .5));
    expect(aside.length).toBeLessThanOrEqual(data.balance.visitors.first);
  }, 60000);

  it('울타리에서도 저마다 자리를 맡아 떨어져 서고, 많아지면 길 앞보다 넓게 감싼다', () => {
    const { world, guests, siege } = yard();
    siege.provoke({ ox: 0, oy: 0, bearing: 1.2 }, 300);
    guests.roads = [siege.roads.at(-1)!];
    guests.columnSize = 100;
    const rails = new YardRails(), fence = data.balance.yardRadius + .9;
    rails.strength = 1e9;
    const wide = (): number => Math.max(...guests.biters.map((m) => Math.abs(bearingOff(Math.atan2(m.wx, m.wy), 1.2))));
    let few = 0;
    for (let t = 0; t < 80; t += .05) {
      world.step(.05, false);
      if (Math.round(t * 20) % 4 === 0) guests.enlist(30);
      guests.step(.05, 0, 11.5, 0, false, false);
      guests.bite(rails, .05, fence, 6.1);
      if (!few && guests.biters.length > 5) few = wide();
      for (const m of guests.biters) expect(Math.hypot(m.wx, m.wy)).toBeGreaterThan(fence - .5);
    }
    expect(guests.biters.length).toBeGreaterThan(15);
    guests.biters.forEach((a, i) => guests.biters.slice(i + 1).forEach((b) => expect(Math.hypot(a.wx - b.wx, a.wy - b.wy)).toBeGreaterThan(1.2)));
    expect(wide()).toBeGreaterThan(Math.max(few, Math.PI / 4));
    expect(guests.biters.some((m) => peacefulAt(Math.atan2(m.wx, m.wy), data))).toBe(false);
  }, 60000);

  it('치우는 동안에는 아무도 덤비지 않는다', () => {
    const { guests, siege, stats } = yard();
    for (let t = 0; t < 60; t += .05) {
      guests.step(.05, 0, 11.5, 0, false, false);
      expect(siege.step(.05, guests, stats, { ...CALM, cleaning: true })).toBe(false);
    }
    expect(siege.biting).toBe(0);
    expect(siege.fence).toBe(1);
  });

  it('모아 쏜 쪽이 새 길이 되고 맨 뒤에 온다. 같은 쪽은 길을 늘리지 않는다', () => {
    const { fog, siege } = yard();
    const before = siege.roads.length, west = -Math.PI / 2;
    for (let r = 0; r < 900; r += 20) fog.revealDisk(r * Math.sin(west), 0, 40);
    siege.provoke({ ox: 0, oy: 0, bearing: west }, 900);
    expect(siege.roads.length).toBe(before + 1);
    expect(siege.roads.at(-1)!.bearing).toBeCloseTo(west, 0);
    siege.provoke({ ox: 0, oy: 0, bearing: west + .05 }, 900);
    expect(siege.roads.length).toBe(before + 1);
  });
});

describe('연사 탄창', () => {
  it('다 쏘면 채울 때까지 쉬고, 영웅마다 따로 센다', () => {
    const tune = data.balance.input.rapid, m = new Magazines(tune), s = { main: 'sword' as const, magazine: 1, reload: 1, rapidGap: 1 };
    const size = tune.magazine[0] + 1;
    expect(m.rounds('sword', s)).toBe(size);
    for (let i = 0; i < size; i++) m.spend('sword');
    expect(m.rounds('sword', s)).toBe(0);
    expect(m.rounds('archer', s)).toBe(tune.magazine[1] + 1);
    let full = 0;
    for (let t = 0; t < tune.reload[0] + .2; t += .05) if (m.step(.05, s)) full++;
    expect(full).toBe(1);
    expect(m.rounds('sword', s)).toBe(size);
  });
});

describe('마당 포탑', () => {
  it('산 포탑만 서고, 옮긴 자리는 저장되며, 휴전에는 쏘지 않는다', () => {
    const p = newProgress(), { guests } = yard();
    p.levels.item_pillow = 1;
    const gear = new YardTurrets(data, () => p);
    gear.sync(computeStats(p, data));
    expect(gear.turrets.map((t) => t.key.split(':')[0])).toEqual(['pillow']);
    const { key } = gear.turrets[0];
    gear.place(key, 7, 8);
    const again = new YardTurrets(data, () => JSON.parse(JSON.stringify(p)));
    again.sync(computeStats(p, data));
    expect(Math.hypot(again.turrets[0].x - gear.turrets[0].x, again.turrets[0].y - gear.turrets[0].y)).toBeLessThan(.01);
    guests.roads = [{ bearing: gear.turrets[0].facing, reach: 300 }];
    guests.columnSize = 200;
    for (let t = 0; t < 40; t += .1) guests.step(.1, 0, 11.5, 0, false, false);
    const stats = computeStats(p, data);
    let shots = 0, quiet = 0;
    for (let t = 0; t < 20; t += .1) quiet += gear.step(.1, guests, stats, true).length;
    for (let t = 0; t < 40; t += .1) { guests.step(.1, 0, 11.5, 0, false, false); shots += gear.step(.1, guests, stats, false).filter((e) => e.type === 'item' && e.act === 'shot').length; }
    expect(quiet).toBe(0);
    expect(shots).toBeGreaterThan(0);
  });
});

it('뚫린 길에는 화면 끝까지 행렬이 늘어서고, 집 뒤쪽은 비어 있다', () => {
  const { world, guests, siege, stats } = yard();
  for (let t = 0; t < 90; t += .05) {
    world.step(.05, false);
    guests.step(.05, 0, 11.5, 0, false, false);
    siege.step(.05, guests, { ...stats, house: { ...stats.house, hp: 1e6 } }, CALM);
  }
  const column = data.balance.visitors.home.column[0], road = siege.roads[siege.roads.length - 1].bearing;
  expect(guests.count).toBeGreaterThan(column);
  const alive = guests.guests.filter((g) => g.monster.alive).map((g) => {
    const m = g.monster;
    return { along: m.wx * Math.sin(road) + m.wy * Math.cos(road), side: Math.abs(m.wx * Math.cos(road) - m.wy * Math.sin(road)) };
  });
  // 길을 10m씩 끊어 보아도 빈 토막이 없다
  for (let from = 30; from < 100; from += 10) expect(alive.filter((a) => a.along >= from && a.along < from + 10 && a.side < 30).length).toBeGreaterThan(4);
  expect(alive.filter((a) => a.along < -40).length).toBeLessThanOrEqual(data.balance.visitors.first);
}, 60000);

it('앞길이 찬 뒤 연 길에도 울타리까지 행렬이 이어지고 불러온 뒤에도 같은 개체가 줄을 선다', () => {
  const { world, guests, siege, stats } = yard();
  const tough = { ...stats, house: { ...stats.house, hp: 1e6 } };
  // 길마다 울타리 앞의 앞줄을 1초에 몇 마리씩 잡는다. 앞이 비는 만큼 뒤에서 계속 걸어 들어와야 한다
  function march(seconds: number, kills = 0) {
    for (let i = 0; i < seconds * 10; i++) {
      world.step(.1, false);
      guests.step(.1, 0, 11.5, 0, false, false);
      siege.step(.1, guests, tough, CALM);
      if (kills && i % 10 === 0) for (const { bearing } of siege.roads) {
        const x = 22 * Math.sin(bearing), y = 22 * Math.cos(bearing);
        guests.guests.map(g => g.monster).filter(m => m.alive && Math.hypot(m.wx - x, m.wy - y) < 14)
          .sort((a, b) => Math.hypot(a.wx, a.wy) - Math.hypot(b.wx, b.wy)).slice(0, kills).forEach(m => { world.kill(m.worldId!); m.alive = false; });
      }
    }
  }
  march(35);
  for (const bearing of [1.36, -.88]) siege.provoke({ ox: 0, oy: 0, bearing }, 450);
  march(140, 5);
  const queue = guests.guests.filter(g => g.monster.alive && g.queued && !g.leaving);
  expect(queue.length).toBeLessThanOrEqual(guests.columnSize * 2.5);
  expect(queue.every(g => !g.raider && !g.wander)).toBe(true);
  // 지쳐 자는 것은 집 앞에서 막힌 뒷줄뿐이다. 길 위의 행렬은 계속 걷는다
  expect(queue.filter(g => g.pose === 'sleep').every(g => g.range < 80)).toBe(true);
  for (const { bearing } of siege.roads) {
    const x = Math.sin(bearing), y = Math.cos(bearing);
    // 울타리 가까이는 대기 줄을 벗어나 이미 집 앞 자리를 차지한 선두까지 센다.
    const along = guests.guests.filter(g => g.monster.alive && g.marching).map(g => g.monster)
      .filter(m => Math.abs(m.wx * y - m.wy * x) < 11)
      .map(m => m.wx * x + m.wy * y);
    for (let d = 20; d < 95; d += 15) {
      expect(along.filter(r => r >= d && r < d + 15).length, `길 ${bearing}, ${d}m`).toBeGreaterThan(8);
    }
  }
  const saved = world.save(guests.guests.map(g => g.monster), guests.saveTroops());
  saved.columns = guests.saveColumns();
  saved.roads = siege.roads.map(r => ({ ...r }));
  const loaded = new Population(data, saved);
  const restored = new YardVisitors(data, [], loaded, saved);
  expect(restored.saveColumns()).toEqual(saved.columns);
  const ids = restored.guests.filter(g => g.monster.alive).map(g => g.monster.worldId);
  expect(new Set(ids).size).toBe(guests.count);
  expect(world.remaining).toBe(loaded.remaining);
}, 60000);

describe('개척한 길 끝에서 오는 무리', () => {
  it('짧게 다시 쏴도 깊이를 잃지 않고, 문지기에게 막힌 길은 다음 구역으로 넘어가지 않는다', () => {
    const { siege } = yard();
    const shot = { ox: 0, oy: 11, bearing: 0 };
    siege.provoke(shot, 7489, true);
    expect(siege.roads[0].reach).toBeLessThan(7500);
    siege.provoke(shot, 7489);
    expect(siege.roads[0].reach).toBe(7500);
    siege.provoke({ ...shot, bearing: .29 }, 370);
    expect(siege.roads).toHaveLength(1);
    expect(siege.roads[0].reach).toBe(7500);
    siege.provoke({ ...shot, bearing: Math.PI }, 9000);
    expect(siege.roads).toHaveLength(1);
  });

  it('서로 다른 세 길의 끝 근처에서 실제 주민이 무리로 출발하고, 저장하면 행렬과 다음 차례를 유지한다', () => {
    const { world, guests, siege, stats, fog } = yard();
    const routes = [
      { bearing: -1, reach: 2300, zone: 'forest', types: ['orc', 'spider'] },
      { bearing: 1.2, reach: 5500, zone: 'waste', types: ['golem', 'skeleton'] },
      { bearing: 0, reach: 8300, zone: 'castle', types: ['demon'] },
    ];
    for (const r of routes) siege.provoke({ ox: 0, oy: 0, bearing: r.bearing }, r.reach);
    for (const r of siege.roads) r.age = undefined;      // 다 자란 길
    siege.step(.05, guests, stats, CALM);
    const advance = (n: number) => {
      for (let i = 0; i < n; i++) {
        guests.step(.05, 0, 11.5, 0, false, false);
        siege.step(.05, guests, stats, CALM);
      }
    };
    const waves = () => guests.guests.filter(g => g.monster.alive && g.monster.waveZone);
    const before = world.remaining;
    advance(12);
    for (const r of routes) {
      const group = waves().filter(g => g.monster.waveZone === r.zone);
      expect(group.length).toBe(data.balance.visitors.wave.size);
      expect([...new Set(group.map(g => g.monster.type))].sort()).toEqual(r.types);
      for (const g of group) {
        const id = g.monster.worldId!, p = world.position(id);
        expect(world.inField(id)).toBe(false);
        expect(world.species(id)).toBe(g.monster.type);
        expect(Math.hypot(p.wx - Math.sin(r.bearing) * r.reach, p.wy - Math.cos(r.bearing) * r.reach)).toBeLessThan(300);
        expect(Math.cos(g.angle - r.bearing)).toBeGreaterThan(.96);
      }
    }
    const first = waves().length;
    advance(18);
    expect(waves().length).toBe(first);
    advance(25);
    expect(waves().length).toBeGreaterThan(first);
    expect(world.remaining).toBe(before);
    expect(new Set(waves().map(g => g.monster.worldId)).size).toBe(waves().length);
    const saved = world.save(guests.guests.map(g => g.monster), guests.saveTroops());
    saved.columns = guests.saveColumns();
    saved.roads = siege.roads.map(r => ({ ...r }));
    const again = new YardSiege(data, () => fog);
    again.firstRoads(saved.roads);
    expect(again.roads.map(r => [r.reach, r.waveIn])).toEqual(siege.roads.map(r => [r.reach, r.waveIn]));
    const restored = new YardVisitors(data, [], new Population(data, saved), saved);
    for (const [slot, g] of guests.guests.entries()) if (g.monster.waveZone) {
      expect(restored.guests[slot].monster).toMatchObject({ worldId: g.monster.worldId, waveZone: g.monster.waveZone, maxHp: g.monster.maxHp });
    }
  });

  it('기존 행렬이 가득 찬 뒤에도 더 깊게 개척하면 악마가 직접 울타리까지 도달한다', () => {
    const { world, guests, siege, stats } = yard();
    const tough = { ...stats, house: { ...stats.house, hp: 1e6, spikes: 1 } };
    let demonHit = false;
    function march(seconds: number) {
      for (let i = 0; i < seconds * 10; i++) {
        world.step(.1, false);
        guests.step(.1, 0, 11.5, 0, false, false);
        siege.step(.1, guests, tough, CALM);
        if (guests.biters.some(m => m.type === 'demon')) demonHit = true;
      }
    }
    march(90);
    expect(guests.count).toBeGreaterThan(guests.columnSize);
    expect(guests.guests.some(g => g.monster.type === 'demon')).toBe(false);
    siege.provoke({ ox: 0, oy: 0, bearing: 0 }, 8300);
    march(110);
    expect(demonHit).toBe(true);
    expect(guests.guests.filter(g => g.queued && g.monster.alive && g.monster.type === 'demon').length).toBeGreaterThan(150);
  }, 60000);
});

it('포탑 충격은 맞은 개체와 방향을 전하고 처치 보상은 한 번만 생긴다', () => {
  const p = newProgress(), { guests } = yard();
  p.levels.item_fan = 1;
  const stats = computeStats(p, data), gear = new YardTurrets(data, () => p);
  gear.sync(stats);
  const turret = gear.turrets[0];
  turret.facing = Math.PI / 2;
  turret.wait = 0;
  for (const g of guests.guests) g.monster.alive = false;
  const victim = guests.guests[0].monster;
  Object.assign(victim, { wx: turret.x + 8, wy: turret.y, alive: true, hp: .001, maxHp: 100, gold: 10, population: undefined });
  const hits: number[] = [];
  gear.onStrike = (m, bearing) => {
    expect(m).toBe(victim);
    expect(m.alive).toBe(false);
    hits.push(bearing);
  };
  const events = gear.step(.25, guests, stats, false);
  expect(hits).toHaveLength(1);
  expect(hits[0]).toBeCloseTo(Math.PI / 2);
  expect(events.filter(e => e.type === 'kill')).toHaveLength(1);
});

it('가시로 쓰러진 손님과 그 처치 보상을 짝지어 한 번씩 전달한다', () => {
  const { world, guests, siege, stats } = yard();
  stats.house.spikes = 25;
  const victims = new Set();
  siege.onThorn = (event, m) => {
    expect(m.alive).toBe(false);
    expect(guests.biters).toContain(m);
    expect(event.by).toBe('defense');
    expect(event.gold).toBeGreaterThan(0);
    expect(victims.has(m)).toBe(false);
    victims.add(m);
  };
  for (let t = 0; t < 105 && victims.size < 2; t += .05) {
    world.step(.05, false);
    guests.step(.05, 0, 11.5, 0, false, false);
    siege.step(.05, guests, stats, CALM);
  }
  expect(victims.size).toBeGreaterThanOrEqual(2);
});

it('선풍기는 노린 손님이 쓰러질 때까지 쏘고, 한 발이 여럿을 뚫어 길 앞 무리를 줄인다', () => {
  const p = newProgress(), { guests } = yard();
  p.levels.item_fan = 1;
  const stats = computeStats(p, data), gear = new YardTurrets(data, () => p);
  gear.sync(stats);
  gear.place('fan', 0, 11);
  gear.turn('fan', 0);
  const fan = gear.turrets[0], crowd = guests.guests.map((g) => g.monster).slice(0, 5);
  for (const g of guests.guests) g.monster.alive = false;
  crowd.forEach((m, i) => Object.assign(m, { alive: true, hp: 100, maxHp: 100, vulnerable: 1, waveZone: undefined, wx: 0, wy: fan.y + 10 + i * 2 }));
  const shoot = (shots: number) => { fan.wait = 0; gear.step((shots - .5) * data.balance.raid.items.fan.interval, guests, stats, false); };
  shoot(1);
  expect(crowd.map((m) => m.hp < 100)).toEqual([true, true, true, false, false]);
  // 더 가까운 손님이 끼어들어도 노리던 손님을 놓지 않는다
  Object.assign(crowd[4], { wx: 4, wy: fan.y + 7 });
  shoot(1);
  expect(crowd[4].hp).toBe(100);
  shoot(12);
  expect(crowd[0].alive).toBe(false);
});
