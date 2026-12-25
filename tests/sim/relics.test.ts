import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { GAME_DATA as data } from '../../src/sim/data';
import { newProgress } from '../../src/sim/progress';
import { computeStats } from '../../src/sim/stats';
import { ownedRelics } from '../../src/sim/relics';

const manifest = JSON.parse(readFileSync(new URL('../../public/assets/relics/manifest.json', import.meta.url), 'utf8')) as { id: string; rarity: string }[];

describe('relic data', () => {
  it('40종, 아이콘 목록과 같은 ID와 등급', () => {
    expect(data.relics.map((r) => [r.id, r.rarity])).toEqual(manifest.map((m) => [m.id, m.rarity]));
  });
  it('얻는 곳이 모두 게임에 있고, 상자마다 유물은 하나', () => {
    for (const r of data.relics) {
      if (r.source.kind === 'landmark') expect(data.landmarks.some((l) => l.id === r.source.id), r.id).toBe(true);
      if (r.source.kind === 'wonder') expect(data.wonders.some((w) => w.id === r.source.id), r.id).toBe(true);
    }
    const chests = data.landmarks.filter((l) => l.kind === 'chest');
    for (const c of chests) expect(data.relics.filter((r) => r.source.id === c.id), c.id).toHaveLength(1);
  });
  it('일반은 보이는 상자, 희귀는 숨은 상자', () => {
    const src = (rar: string) => data.relics.filter((r) => r.rarity === rar).map((r) => data.landmarks.find((l) => l.id === r.source.id)!);
    expect(src('common').every((l) => l.kind === 'chest' && !l.hidden)).toBe(true);
    expect(src('rare').every((l) => l.kind === 'chest' && l.hidden)).toBe(true);
  });
  it('특수 유물 15종은 획득한 뒤에만 전투 규칙에 등록된다', () => {
    const p = newProgress();
    const initial = computeStats(p, data).relic!;
    p.landmarksDone = data.landmarks.map(l => l.id);
    p.wondersDone = ['tree', 'dragon'];
    p.castleFallen = true;
    const all = computeStats(p, data).relic!;
    const effects = data.relics.flatMap(r => r.effects.filter(e => e.stat.startsWith('relic.')));
    expect(effects).toHaveLength(15);
    for (const e of effects) {
      const key = e.stat.slice(6) as keyof typeof all;
      expect(initial[key]).toBe(0);
      expect(all[key]).toBe(e.value);
    }
  });
});

describe('ownership and stats', () => {
  it('처음에는 하나도 없다', () => {
    expect(ownedRelics(newProgress(), data)).toEqual([]);
  });
  it('거인의 유골을 쓰러뜨리면 태초 거인의 대검: 공격력 ×1.25', () => {
    const p = newProgress();
    const base = computeStats(p, data).sword.power;
    p.wondersDone.push('bones');
    expect(ownedRelics(p, data).map((r) => r.id)).toEqual(['primordial_greatsword']);
    expect(computeStats(p, data).sword.power).toBeCloseTo(base * 1.25);
  });
  it('성이 무너지면 초대 국왕의 왕관', () => {
    const p = newProgress();
    p.castleFallen = true;
    expect(ownedRelics(p, data).map((r) => r.id)).toEqual(['first_king_crown']);
  });
  it('상자를 열면 그 유물 효과가 붙는다', () => {
    const p = newProgress();
    const relic = data.relics.find((r) => r.id === 'wind_dagger')!;
    const base = computeStats(p, data).flightSpeed;
    p.landmarksDone.push(relic.source.id);
    expect(computeStats(p, data).flightSpeed).toBeCloseTo(base * 1.06);
  });
  it('마나 팔찌와 마법사의 수정구는 동료 공격을 강화한다', () => {
    const p = newProgress();
    const before = computeStats(p, data).allyInterval!;
    for (const id of ['mana_bracelet', 'mage_crystal']) p.landmarksDone.push(data.relics.find((r) => r.id === id)!.source.id);
    const s = computeStats(p, data);
    expect(s.allyInterval).toBeCloseTo(before - 0.15);
    expect(s.relic!.boostAlly).toBe(1.15);
  });
  it('새 능력치는 기본값이 있고 유물로 바뀐다', () => {
    const p = newProgress();
    expect(computeStats(p, data).relic).toMatchObject({ critChance: 0, critDamage: 1.5, boostFull: 1, boostAlly: 1, boostSun: 1, greed: 0, costMult: 1, bossMult: 1, reachPower: 0, yardIncome: 0 });
    for (const id of ['hawk_ring', 'fang_necklace', 'merchant_seal', 'black_knight_helm']) p.landmarksDone.push(data.relics.find((r) => r.id === id)!.source.id);
    const s = computeStats(p, data).relic!;
    expect([s.critChance, s.critDamage, s.costMult, s.bossMult]).toEqual([0.08, 2, 0.95, 1.3]);
  });
});

import { relicHitMult, greedMult, launchBoost, roll } from '../../src/sim/relics';
import { applyRunResult, buyNode, nodeCost, nodePrice } from '../../src/sim/progress';
import type { Monster, RelicStats } from '../../src/sim/types';

const BASE: RelicStats = computeStats(newProgress(), data).relic!;
const mon = (o: Partial<Monster> = {}) => ({ id: 3, d: 0, boss: false, blocksRoad: false, ...o }) as Monster;

describe('relic combat hooks', () => {
  it('roll은 같은 입력에 같은 값, 0..1', () => {
    expect(roll(5, 9)).toBe(roll(5, 9));
    const vs = Array.from({ length: 2000 }, (_, i) => roll(i, 1));
    expect(Math.min(...vs)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...vs)).toBeLessThan(1);
    const share = vs.filter((v) => v < 0.1).length / vs.length;
    expect(share).toBeGreaterThan(0.07);
    expect(share).toBeLessThan(0.13);
  });
  it('발사 위력: 풀차지·다섯 번째', () => {
    const r = { ...BASE, boostFull: 1.1, boostAlly: 1.15, boostSun: 1.5 };
    expect(launchBoost(r, 1, 0)).toBeCloseTo(1.1);
    expect(launchBoost(r, 0.7, 4)).toBeCloseTo(1.5);
    expect(launchBoost(r, 0.7, 3)).toBe(1);
    expect(launchBoost(undefined, 1, 4)).toBe(1);
  });
  it('치명타: 확률 1이면 늘 배율, 0이면 없음', () => {
    expect(relicHitMult({ ...BASE, critChance: 1 }, 1, mon())).toBeCloseTo(1.5);
    expect(relicHitMult(BASE, 1, mon())).toBe(1);
    expect(relicHitMult(undefined, 1, mon())).toBe(1);
  });
  it('보스·벽에만 보스 배율, 멀수록 돌격창 배율', () => {
    const r = { ...BASE, bossMult: 1.3, reachPower: 0.03 };
    expect(relicHitMult(r, 1, mon({ boss: true }))).toBeCloseTo(1.3);
    expect(relicHitMult(r, 1, mon({ blocksRoad: true }))).toBeCloseTo(1.3);
    expect(relicHitMult(r, 1, mon({ d: 10000 }))).toBeCloseTo(1.3);
    expect(relicHitMult(r, 1, mon({ d: 0 }))).toBe(1);
  });
  it('탐욕의 왕관: 약 10% 처치가 두 배', () => {
    const r = { ...BASE, greed: 0.1 };
    const ms = Array.from({ length: 3000 }, (_, i) => greedMult(r, mon({ id: i })));
    expect(new Set(ms)).toEqual(new Set([1, 2]));
    const share = ms.filter((m) => m === 2).length / ms.length;
    expect(share).toBeGreaterThan(0.07);
    expect(share).toBeLessThan(0.13);
    expect(greedMult(undefined, mon())).toBe(1);
  });
});

describe('merchant seal', () => {
  it('상인의 인장: 노드 값 ×0.95, 실제로 그만큼 낸다', () => {
    const p = newProgress();
    const def = data.nodes.find((n) => n.id === 'sword_root')!;
    expect(nodePrice(p, def, data)).toBe(nodeCost(def, 0));
    p.landmarksDone.push(data.relics.find((r) => r.id === 'merchant_seal')!.source.id);
    const price = nodePrice(p, def, data);
    expect(price).toBe(Math.floor(nodeCost(def, 0) * 0.95));
    p.gold = price;
    expect(buyNode(p, 'sword_root', data)).toBe(true);
    expect(p.gold).toBe(0);
  });
});

import { RunSim } from '../../src/sim/run';
import { Population } from '../../src/sim/population';
import { createProjectile } from '../../src/sim/projectiles';
import { RaidSim } from '../../src/sim/raid';
import { applyRelicCooldown } from '../../src/sim/relics';
import type { ClassId, SimEvent } from '../../src/sim/types';
import { NO_BONUS_DATA } from '../helpers/no-full-bonus';

const launch = { ox: 0, oy: 0, bearing: 0, pitch: 0, chargeRatio: 1 };
const dt = 1 / data.balance.simHz;
function fight(cls: ClassId, mods: Partial<RelicStats>, positions: number[][], union = false) {
  const stats = computeStats(newProgress(), data);
  stats.main = cls;
  // 유물 효과의 정확한 피해 수치는 예전 검사 기본 공격력 30을 기준으로 맞춰 두었다(기본 공격력 조정과 무관하게 고정).
  stats.sword.power = 30;
  stats.relic = { ...BASE, ...mods };
  const monsters = positions.map(([d, x, hp], id): Monster => ({
    id, key: 'test' + id, type: 'goblin', d, x, wx: x, wy: d,
    hp, maxHp: hp, gold: 1, radius: .5, height: 1.5, demonic: false,
    blocksRoad: false, alive: true, burned: false,
  }));
  // 정확한 피해 수치 검사: 완충 = 딱 power만큼(완충 보너스 끔).
  const sim = new RunSim(NO_BONUS_DATA, stats, monsters, launch, union ? ['sword','archer'] : []);
  const events: SimEvent[] = [];
  const step = (n: number) => { for (let i = 0; i < n; i++) events.push(...sim.step(dt)); };
  const count = (kind: string) => events.filter(e => e.type === 'relic' && e.kind === kind).length;
  return { sim, stats, monsters, events, step, count };
}

describe('유물의 추가 공격과 실제 발동 위치', () => {
  it('쌍월검은 좌우에서 따로 맞고 잔영은 한 번만 뒤따른다', () => {
    const f = fight('sword', { moons: .45, echo: 1 }, [[3,-4,8],[3,0,42],[3,4,8]]);
    f.step(5);
    expect(f.monsters.map(m => m.hp)).toEqual([0,12,0]);
    expect(f.sim.projectiles).toHaveLength(3);
    f.step(15);
    expect(f.count('echo')).toBe(1);
    expect(f.sim.projectiles).toHaveLength(4);
    expect(f.sim.result().kills).toBe(3);
    expect(f.events.filter(e => e.type === 'launch')).toHaveLength(1);
  });
  it('히드라는 명중한 적을 제외하고 두 갈래, 번개는 서로 다른 세 대상까지만', () => {
    for (const [kind, mods, hits] of [['split', { split: .38 }, 2], ['arc', { lightning: .28 }, 3]] as const) {
      const f = fight('archer', mods, [[2,0,100],[2,3,50],[2,-3,50],[2,5,50],[2,6,50]]);
      f.step(3);
      expect(f.count(kind)).toBe(hits);
      expect(f.monsters.filter(m => m.hp < m.maxHp)).toHaveLength(hits + 1);
      expect(f.monsters[0].hp).toBe(100 - data.classes.archer.power);
    }
  });
  it('불길은 경로에 남아 피해를 세 번 주고 꺼진다', () => {
    const f = fight('mage', { flame: .12 }, [[5,2,100]]);
    f.step(6);
    expect(f.monsters[0].hp).toBe(100);
    f.step(40);
    expect(f.monsters[0].hp).toBeCloseTo(100 - 3 * .12 * data.classes.mage.power);
    expect(f.monsters[0].burned).toBe(true);
  });
  it('흡인은 실제 좌표와 발사선 좌표를 함께 갱신하고 빙결시킨다', () => {
    const f = fight('sword', { pull: 6, freeze: 1.2 }, [[7,6,100]]);
    f.step(8);
    const m = f.monsters[0];
    expect(m.wx).toBe(m.x);
    expect(m.x).toBeLessThanOrEqual(2.5);
    expect(m.frozen).toBeGreaterThan(1);
    expect(m.hp).toBe(70);
  });
  it('소멸 후 폭발 전에 정산하지 않으며 마왕과 결계에는 추가 피해가 없다', () => {
    const f = fight('sword', { eruption: .6 }, [[2,0,42],[4,5,1],[4,6,1],[5,6,1]]);
    f.monsters[2].type = 'demonLord';
    f.monsters[3].blocksRoad = true;
    f.step(5);
    expect(f.sim.finished).toBe(false);
    expect(f.count('fuse')).toBe(1);
    expect(f.sim.result().kills).toBe(0);
    f.step(30);
    expect(f.count('eruption')).toBe(1);
    expect(f.sim.result()).toMatchObject({ gold: 2, kills: 2, demonLordKilled: false });
    expect(f.sim.finished).toBe(true);
  });
  it('합동기에만 원소 타격이 더해진다', () => {
    for (const team of [false,true]) {
      const f = fight('sword', { element: .4 }, [[24,6,100]], team);
      f.step(35);
      expect(f.count('element')).toBe(team ? 1 : 0);
      expect(f.monsters[0].hp < 100).toBe(team);
    }
  });
  it('곡괭이는 부서진 위치를 중심으로 충격을 준다', () => {
    const f = fight('sword', { quake: .33 }, [[4,7,8],[4,14,8]]);
    f.sim.relics.breakTerrain = (p, from, _x, broken) => {
      if (from < 4 && p.d >= 4) broken({ wx: 2, wy: 4 });
    };
    f.step(8);
    expect(f.count('quake')).toBe(1);
    expect(f.sim.result().kills).toBe(1);
  });
  it('거인 공격은 폭과 피해가 모두 증가하며 용의 숨결은 전방으로 퍼진다', () => {
    const f = fight('sword', { giant: 1, breath: 1 }, [[5,3.5,100],[9,5,100],[10,10,100]]);
    f.step(7);
    expect(f.count('giant')).toBe(1);
    expect(f.count('breath')).toBe(1);
    expect(f.monsters.map(m => m.hp)).toEqual([28,73,100]);
  });
  it('모래시계는 12연속 처치 후, 세계수는 발사할 때 전체 쿨타임을 갱신한다', () => {
    for (const reset of [0,1]) {
      const f = fight('sword', { haste: 1.5, reset }, Array.from({length:12}, (_,i)=>[i+1,0,1]));
      const p = newProgress();
      p.cooldowns = { sword: 6, archer: 6, mage: 6, priest: 6 };
      f.step(14);
      expect(f.count('time')).toBe(1);
      for (const e of f.events) applyRelicCooldown(e, p, f.stats.relic);
      expect(Object.values(p.cooldowns)).toEqual(Array(4).fill(reset ? 0 : 4.5));
    }
  });
  it('차출된 병사도 유물 추가 피해를 받으며 죽을 때만 보상과 세계 인구를 정산한다', () => {
    const pop = new Population(data);
    const sim = new RaidSim(data, 0, 4, null, undefined, pop, { count: 2, map: 'pine_fork' });
    const stats = computeStats(newProgress(), data);
    stats.relic!.lightning = 1;
    const shot = createProjectile(1, 'sword', launch, stats, data.balance, 0);
    const [a, b] = sim.monsters;
    b.wx = a.wx + 1; b.wy = a.wy; b.hp = 1000;
    const before = pop.remaining;
    const chain = () => {
      const events: SimEvent[] = [{ type: 'hit', monsterId: a.id, projId: shot.id, damage: 1 }];
      sim.relics.after(shot, 0, 0, sim.monsters, stats, events, 0);
      return events.filter(e => e.type === 'kill');
    };
    expect(pop.inField(b.worldId!)).toBe(false);
    expect(chain()).toHaveLength(0);
    expect(b.alive).toBe(true);
    expect(b.hp).toBeLessThan(1000);
    expect(pop.remaining).toBe(before);
    b.hp = 1;
    expect(chain()).toMatchObject([{ monsterId: b.id, gold: b.gold }]);
    expect(chain()).toHaveLength(0);
    expect(pop.remaining).toBe(before - 1);
  });

  it('습격 빙결은 첫 적이 즉사해도 주변에 한 번만 퍼지며 보스와 대기열은 제외한다', () => {
    const sim = new RaidSim(data, 0, 3, null, undefined, undefined, { count: 6 });
    const stats = computeStats(newProgress(), data);
    stats.relic!.freeze = 1.2;
    const shot = createProjectile(1, 'sword', launch, stats, data.balance, 0);
    const [dead, close, far, boss, queued, next] = sim.monsters;
    for (const m of sim.monsters) { m.wx = 0; m.wy = 30; }
    dead.alive = false;
    close.wx = 4; far.wx = 4.1; boss.boss = true; queued.queued = true; next.wx = 5;
    const events: SimEvent[] = [];
    for (const m of [dead, next]) {
      events.push({ type: 'hit', monsterId: m.id, projId: shot.id, damage: 1 });
      sim.relics.after(shot, 0, 0, sim.monsters, stats, events, events.length - 1);
    }
    expect(close.frozen).toBe(1.2);
    expect(next.frozen).toBe(1.2);
    for (const m of [dead, far, boss, queued]) expect(m.frozen).toBeFalsy();
    expect(events.filter(e => e.type === 'relic' && e.radius === 4)).toHaveLength(1);
  });

  it('들판의 빙결은 기존대로 직접 맞은 적에게만 적용된다', () => {
    const f = fight('sword', { freeze: 1.2 }, [[7, 0, 1000], [7, 3.9, 1000]]);
    f.step(15);
    expect(f.monsters[0].frozen).toBeGreaterThan(0);
    expect(f.monsters[1].frozen).toBeFalsy();
  });

  it('습격에서 두 기사가 지원하고 얼어붙은 몬스터는 멈췄다가 풀린다', () => {
    const sim = new RaidSim(data, 0, 13);
    const stats = computeStats(newProgress(), data);
    stats.main = 'archer'; stats.active = ['sword', 'archer']; // 마당 주인공을 바꿔도 지원 기사 피해는 같다
    stats.sword.power = 30;   // 기사 피해 기준(예전 검사 기본 공격력)
    stats.relic!.knights = .8;
    const m = sim.monsters[0];
    m.wx = 24 * Math.sin(sim.bearing); m.wy = 24 * Math.cos(sim.bearing);
    m.hp = m.maxHp = 1000;
    const es = sim.step(stats, dt);
    expect(es.filter(e => e.type === 'relic' && e.kind === 'knight')).toHaveLength(2);
    expect(m.hp).toBe(952);
    stats.relic!.freeze = .2;
    sim.fire(stats, { ...launch, bearing: sim.bearing }, ['sword']);
    for (let i = 0; i < 30 && !m.frozen; i++) sim.step(stats, dt);
    expect(m.frozen).toBeGreaterThan(0);
    const d = m.d;
    sim.step(stats, dt);
    expect(m.d).toBe(d);
    for (let i = 0; i < 20; i++) sim.step(stats, dt);
    expect(m.d).toBeLessThan(d);
  });
});

it('본체가 즉시 소진돼도 잔영이 출발할 때까지 앞쪽 적을 누락하지 않는다', () => {
  const f = fight('sword', { echo: 1 }, [[1,0,40]]);
  f.step(6);
  expect(f.sim.finished).toBe(false);
  f.step(12);
  expect(f.sim.result().kills).toBe(1);
  expect(f.count('echo')).toBe(1);
});

it('같은 발사 순번이면 유물 발동이 재현되며 발사별로 판정이 달라진다', () => {
  function sequence() {
    const s = computeStats(newProgress(), data);
    Object.assign(s.relic!, { giant: .15, echo: .18, reset: .08, breath: .15 });
    return Array.from({length:100}, (_,shotNo) => {
      const sim = new RunSim(data, s, [], { ...launch, shotNo });
      return sim.step(dt).flatMap(e => e.type === 'relic' ? [e.kind] : []).join(',');
    });
  }
  const first = sequence();
  expect(first).toEqual(sequence());
  expect(new Set(first).size).toBeGreaterThan(3);
});
