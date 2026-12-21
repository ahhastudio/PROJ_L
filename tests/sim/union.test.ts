import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { corridorMonsters } from '../../src/sim/field';
import { RunSim, shotCorridorHalf } from '../../src/sim/run';
import { RaidSim } from '../../src/sim/raid';
import { computeStats } from '../../src/sim/stats';
import { buyNode, canBuy, newProgress, nodeCost, nodePrice } from '../../src/sim/progress';
import { UnionPick, fourAwake, canJoin, cooldownLeft, findUnion, openBeasts, startCooldowns, tickCooldowns, unionPower } from '../../src/sim/unions';
import { chargeMult } from '../../src/sim/aim';
import { createProjectile, killMonster } from '../../src/sim/projectiles';
import { CLASS_ORDER } from '../../src/sim/types';
import { loadProgress, type KV } from '../../src/save/save';
import type { ClassId, Launch, Monster, PartyStats, SimEvent } from '../../src/sim/types';

const data = GAME_DATA;
const b = data.balance;
const u = b.union;
const FULL: Launch = { ox: 0, oy: 0, bearing: 0, chargeRatio: 1, pitch: 0 };
const ALL: ClassId[] = ['sword', 'archer', 'mage', 'priest'];

describe('합동기 공통 노드', () => {
  const node = (id: string) => data.nodes.find((n) => n.id === id)!;
  it('조합별 칸 없이 위력 둘(5·4레벨), 쿨타임 둘(5·4레벨), 크기, 금화 노드만 있다', () => {
    expect(data.nodes.some((n) => n.id.startsWith('u_') || n.id.startsWith('combo_'))).toBe(false);
    expect([node('union_power').maxLevel, node('union_power2').maxLevel, node('union_charge').maxLevel, node('union_charge2').maxLevel]).toEqual([5, 4, 5, 4]);
    expect(node('union_power2').requires).toEqual(['union_power']);
    expect(node('union_charge2').requires).toEqual(['union_charge']);
  });
  it('위력은 모든 조합에 같이 붙는다', () => {
    const p = newProgress();
    const power = (m: ClassId[]) => unionPower(findUnion(m, data)!, computeStats(p, data), 1, b);
    const pair = power(['sword', 'archer']), three = power(['sword', 'archer', 'mage']);
    p.levels.union_power = 5; p.levels.union_power2 = 4;
    const k = 1.2 ** 5 * 1.25 ** 4;
    expect(power(['sword', 'archer'])).toBeCloseTo(pair * k, 6);
    expect(power(['sword', 'archer', 'mage'])).toBeCloseTo(three * k, 6);
  });
  it('크기 노드는 합동기 폭과 폭발 반경을 키운다', () => {
    const p = newProgress();
    const spec = findUnion(['sword', 'archer'], data)!;
    p.levels.union_size = 5;
    const shot = createProjectile(1, 'union', FULL, computeStats(p, data), b, 0, spec);
    expect(shot.union!.halfWidth).toBeCloseTo(spec.halfWidth * 1.08 ** 5, 6);
    expect(shot.union!.blastRadius).toBeCloseTo(spec.blastRadius * 1.08 ** 5, 6);
    expect(createProjectile(1, 'union', FULL, computeStats(newProgress(), data), b, 0, spec).union).toBe(spec);
  });
  it('금화 노드는 합동기로 잡은 적의 금화만 늘린다', () => {
    const p = newProgress();
    p.levels.union_gold = 2;
    const s = computeStats(p, data);
    const gold = (by: 'union' | 'sword') => {
      const out: SimEvent[] = [];
      killMonster({ id: 1, gold: 10, alive: true, hp: 1 } as Monster, by, s, out);
      return (out[0] as Extract<SimEvent, { type: 'kill' }>).gold;
    };
    expect(gold('union')).toBeCloseTo(gold('sword') * 1.4, 6);
  });
});

function mkStats(over: Partial<PartyStats> = {}): PartyStats {
  return {
    active: ['sword', 'archer', 'mage', 'priest'], main: 'sword', chargeTime: 1.5, sway: 0, flightSpeed: 1000, goldMult: 1, autoFire: false,
    sword: { power: 30, halfWidth: 2.5, keep: 0 },
    archer: { power: 60, halfWidth: 0.5, pierceKeep: 0.5 },
    mage: { power: 50, halfWidth: 0.5, radius: 4, cost: 6 },
    priest: { power: 100, halfWidth: 3 },
    union: { power: 1, cooldownMult: 1 },
    house: { hp: 1, fence: 0, spikes: 0, rest: 1, tidy: 1, tower: 1 },
    ...over,
  };
}

let nextId = 1;
function mk(d: number, hp: number, over: Partial<Monster> = {}): Monster {
  return {
    id: nextId++, key: `t${nextId}`, type: 't', d, x: 0, wx: 0, wy: d, hp, maxHp: hp, gold: 3, radius: 0.5, height: 2,
    demonic: false, blocksRoad: false, alive: true, burned: false, ...over,
  };
}

function play(stats: PartyStats, monsters: Monster[], members: ClassId[] = [], launch: Launch = FULL): { sim: RunSim; events: SimEvent[] } {
  const sim = new RunSim(data, stats, monsters, launch, members);
  const events: SimEvent[] = [];
  const dt = 1 / b.simHz;
  for (let i = 0; i < b.maxRunSimSeconds * b.simHz + 10 && !sim.finished; i++) events.push(...sim.step(dt));
  return { sim, events };
}

describe('합동기 크기 강화의 실제 판정', () => {
  it('앞뒤 탐색과 좌우 몬스터 로딩 모두 강화된 폭발 반경까지 닿는다', () => {
    const stats = mkStats({ union: { power: 1, cooldownMult: 1, size: 1.08 ** 5 } });
    const half = shotCorridorHalf(data, stats, ALL);
    const side = mk(100, 1, { wx: 75 });
    const targets = corridorMonsters(1, 0, 0, 0, data, newProgress(), [side], undefined, 0, 100, half);
    expect(targets).toContain(side);
    const ahead = mk(175, 1), behind = mk(30, 1, { x: 36, wx: 36 }), beyond = mk(182, 1);
    const { events } = play(stats, [behind, side, ahead, beyond], ALL,
      { ...FULL, pitch: -Math.atan(b.shot.launchHeight / 100) });
    expect(events.some(e => e.type === 'explode' && e.radius > 80 && !e.pulse)).toBe(true);
    expect(events.some(e => e.type === 'explode' && e.pulse && e.radius > 29)).toBe(true);
    expect([behind.alive, side.alive, ahead.alive, beyond.alive]).toEqual([false, false, false, true]);
  });

  it('추가 폭으로 맞힌 일반 몬스터 때문에 원래 경로의 비거리가 줄지 않는다', () => {
    const fire = (level: number) => {
      const stats = mkStats({ union: { power: 1, cooldownMult: 1, size: 1.08 ** level } });
      const flank = mk(10, 10000, { x: 12, wx: 12 });
      const wall = mk(100, 10000, { blocksRoad: true });
      const { sim } = play(stats, [flank, wall], ['sword', 'archer']);
      return { d: sim.result().distance, flank: flank.hp, wall: wall.hp };
    };
    const base = fire(0);
    expect(base.d).toBe(100);
    for (const level of [1, 5]) {
      const wider = fire(level);
      expect(wider.d).toBe(base.d);
      expect(wider.flank).toBeLessThan(base.flank);
      expect(wider.wall).toBe(base.wall);
    }
  });
});

describe('조합별 합동기 칸', () => {
  it('2인 6개, 3인 4개, 4인 1개: 모든 조합이 하나씩, id와 이름이 겹치지 않는다', () => {
    const keys = data.unions.map((x) => x.members.join('+'));
    expect(new Set(keys).size).toBe(11);
    for (const [n, count] of [[2, 6], [3, 4], [4, 1]]) expect(data.unions.filter((x) => x.members.length === n)).toHaveLength(count);
    for (const x of data.unions) expect(x.members).toEqual(CLASS_ORDER.filter((c) => x.members.includes(c)));
    expect(new Set(data.unions.map((x) => x.id)).size).toBe(11);
    expect(new Set(data.unions.map((x) => x.name)).size).toBe(11);
  });

  it('참여자로 칸을 찾고(순서 무관) 인원수 기본값을 쓴다', () => {
    for (const x of data.unions) {
      const s = findUnion([...x.members].reverse(), data)!;
      const i = x.members.length - 2;
      expect(s).toMatchObject({ id: x.id, members: x.members, powerMult: x.powerMult ?? u.powerMult[i], halfWidth: x.halfWidth ?? u.halfWidth[i], blastRadius: x.blastRadius ?? u.blastRadius[i] });
    }
  });

  it('칸에 값이 있으면 기본값을 덮어쓴다', () => {
    const d = { ...data, unions: data.unions.map((x) => (x.members.length === 4 ? { ...x, halfWidth: undefined, powerMult: 9 } : x)) };
    expect(findUnion(ALL, d)).toMatchObject({ powerMult: 9, halfWidth: u.halfWidth[2] });
  });

  it('혼자면 합동기가 아니다', () => {
    expect(findUnion(['sword'], data)).toBeNull();
    expect(findUnion([], data)).toBeNull();
  });

  it('인원이 많을수록 힘 배율·폭·폭발이 크다', () => {
    for (const arr of [u.powerMult, u.halfWidth, u.blastRadius]) {
      expect(arr).toHaveLength(3);
      expect(arr[0]).toBeLessThan(arr[1]);
      expect(arr[1]).toBeLessThan(arr[2]);
    }
  });
});

describe('합동기 노드', () => {
  it('해금 노드는 없고 힘·쿨타임 노드가 있다', () => {
    const ids = data.nodes.filter((n) => n.id.startsWith('union_')).map((n) => n.id).sort();
    expect(ids).toEqual(['union_charge', 'union_charge2', 'union_gold', 'union_power', 'union_power2', 'union_size']);
    expect(computeStats(newProgress(), data).union).toMatchObject({ power: 1, cooldownMult: 1 });
    const s = computeStats({ ...newProgress(), levels: { union_power: 2, union_charge: 1 } }, data).union;
    expect(s.power).toBeGreaterThan(1);
    expect(s.cooldownMult).toBeLessThan(1);
  });
});

describe('쿨타임', () => {
  it('처음에는 모두 차 있고, 쓴 동료만 다시 돈다(주인공은 쿨타임이 없다)', () => {
    const p = newProgress();
    const s = mkStats();
    expect(ALL.filter((c) => canJoin(p, s, c))).toEqual(['archer', 'mage', 'priest']);
    startCooldowns(p, ['archer', 'mage'], mkStats({ union: { power: 1, cooldownMult: 0.5 } }), data);
    expect(p.cooldowns).toEqual({ sword: 0, archer: u.cooldown * 0.5, mage: u.cooldown * 0.5, priest: 0 });
    expect(ALL.filter((c) => canJoin(p, s, c))).toEqual(['priest']);
  });

  it('시간이 흐르면 0에서 멈추고 다시 고를 수 있다', () => {
    const p = newProgress();
    startCooldowns(p, ['archer'], mkStats(), data);
    tickCooldowns(p, u.cooldown - 1);
    expect(p.cooldowns.archer).toBeCloseTo(1);
    expect(cooldownLeft(p, 'archer', mkStats(), data)).toBeCloseTo(1 / u.cooldown);
    expect(canJoin(p, mkStats(), 'archer')).toBe(false);
    for (const dt of [NaN, -5]) tickCooldowns(p, dt);
    tickCooldowns(p, 5);
    expect(p.cooldowns.archer).toBe(0);
    expect(canJoin(p, mkStats(), 'archer')).toBe(true);
  });

  it('쿨타임 노드를 중간에 사도 남은 비율은 1을 넘지 않는다', () => {
    const p = newProgress();
    startCooldowns(p, ['archer'], mkStats(), data);
    expect(cooldownLeft(p, 'archer', mkStats({ union: { power: 1, cooldownMult: 0.5 } }), data)).toBe(1);
  });

  it('정리 중이거나 고용하지 않은 직업은 고를 수 없다', () => {
    expect(canJoin(newProgress(), mkStats({ active: ['sword', 'mage'] }), 'archer')).toBe(false);
  });
});

describe('UnionPick: 함께 쏠 동료 고르기', () => {
  it('습격은 선택한 두 명 이상만 합동기와 쿨타임에 포함한다', () => {
    const p = newProgress(), s = mkStats({ main: 'mage' });
    const pick = new UnionPick();
    expect(pick.press('sword', p, s, null)).toBe('joined');
    expect(pick.members(p, s, null)).toEqual([]);
    expect(pick.press('archer', p, s, null)).toBe('joined');
    expect(pick.take(p, s, data, null)).toEqual(['sword', 'archer']);
    expect(p.cooldowns.sword).toBeGreaterThan(0);
    expect(p.cooldowns.mage).toBe(0);
    expect(pick.press('mage', p, s, null)).toBe('joined');
    expect(pick.press('priest', p, s, null)).toBe('joined');
    expect(pick.take(p, s, data, null)).toEqual(['mage', 'priest']);
  });

  it('누르면 합류, 다시 누르면 빠진다. 참여자는 주인공 + 합류를 직업 순서로', () => {
    const p = newProgress(), s = mkStats({ main: 'mage' });
    const pick = new UnionPick();
    expect(pick.members(p, s)).toEqual([]);
    expect(pick.press('priest', p, s)).toBe('joined');
    expect(pick.press('sword', p, s)).toBe('joined');
    expect(pick.members(p, s)).toEqual(['sword', 'mage', 'priest']);
    expect(pick.press('sword', p, s)).toBe('left');
    expect(pick.members(p, s)).toEqual(['mage', 'priest']);
  });

  it('주인공·쿨타임 중·쏠 수 없는 직업은 합류하지 않는다', () => {
    const p = newProgress();
    startCooldowns(p, ['archer'], mkStats(), data);
    const s = mkStats({ active: ['sword', 'archer', 'mage'] });
    const pick = new UnionPick();
    expect(pick.press('sword', p, s)).toBe('self');
    expect(pick.press('archer', p, s)).toBe('cooling');
    expect(pick.press('priest', p, s)).toBe('absent');
    expect(pick.members(p, s)).toEqual([]);
  });

  it('쏘면 주인공까지 참여자 모두의 쿨타임이 돌아, 주인공을 바꿔도 바로 또 쓸 수 없다', () => {
    const p = newProgress(), s = mkStats();
    const pick = new UnionPick();
    for (const c of ['archer', 'mage', 'priest'] as const) pick.press(c, p, s);
    expect(pick.take(p, s, data)).toEqual(ALL);
    expect(pick.joined).toEqual([]);
    for (const c of ALL) expect(p.cooldowns[c], c).toBe(u.cooldown);
    expect(pick.press('sword', p, mkStats({ main: 'archer' }))).toBe('cooling');
  });

  it('2인이면 함께한 둘만, 합류가 없으면 아무도 쿨타임이 돌지 않는다', () => {
    const p = newProgress(), s = mkStats();
    const pick = new UnionPick();
    expect(pick.take(p, s, data)).toEqual([]);
    expect(p.cooldowns).toEqual(newProgress().cooldowns);
    pick.press('mage', p, s);
    pick.take(p, s, data);
    expect(p.cooldowns).toEqual({ sword: u.cooldown, archer: 0, mage: u.cooldown, priest: 0 });
  });

  it('주인공이 되거나 정리에 불려가면 합류에서 빠진다', () => {
    const p = newProgress();
    const pick = new UnionPick();
    for (const c of ['archer', 'mage', 'priest'] as const) pick.press(c, p, mkStats());
    pick.sync(p, mkStats({ main: 'archer', active: ['sword', 'archer', 'mage'] }));
    expect(pick.joined).toEqual(['mage']);
  });

  it('clear하면 빈다', () => {
    const pick = new UnionPick();
    pick.press('archer', newProgress(), mkStats());
    pick.clear();
    expect(pick.joined).toEqual([]);
  });
});

describe('합동기 판', () => {
  it('참여자 힘의 합 × 인원수 배율 × union.power × 차지 배율(성직자는 치지 않고 축복만 곱한다)', () => {
    const s = mkStats({ union: { power: 1.5, cooldownMult: 1 } });
    for (const [members, sum] of [[['sword', 'archer'], 90], [['sword', 'mage', 'priest'], 80], [ALL, 140]] as [ClassId[], number][]) {
      const want = sum * u.powerMult[members.length - 2] * 1.5 * chargeMult(1, b);
      expect(unionPower(findUnion(members, data)!, s, 1, b)).toBeCloseTo(want);
      const { sim, events } = play(s, [], members);
      expect(events.filter((e) => e.type === 'launch')).toEqual([{ type: 'launch', cls: 'union', projId: 1 }]);
      expect(sim.projectiles).toHaveLength(1);
      expect(sim.projectiles[0].union!.members).toEqual(members);
    }
  });

  it('판의 기술이 실제로 그 힘을 쓴다: 딱 그 힘의 몬스터는 쓰러지고 조금 더 세면 산다', () => {
    const s = mkStats();
    const power = unionPower(findUnion(['sword', 'archer'], data)!, s, 1, b);
    for (const [k, alive] of [[0.999, false], [1.6, true]] as [number, boolean][]) {
      const m = mk(300, power * k);
      play(s, [m], ['sword', 'archer']);
      expect(m.alive).toBe(alive);
    }
  });

  it('끝난 자리에서 한 번, 그 조합의 반경으로 터진다', () => {
    for (const members of [['sword', 'archer'], ALL] as ClassId[][]) {
      const booms = play(mkStats(), [mk(50, 1e12)], members).events.filter((e) => e.type === 'explode' && !e.pulse);
      expect(booms).toHaveLength(1);
      expect(booms[0]).toMatchObject({ radius: findUnion(members, data)!.blastRadius, d: 50 });
    }
  });

  it('그 조합의 반폭 안의 몬스터에 닿는다', () => {
    for (const members of [['sword', 'archer'], ['archer', 'priest']] as ClassId[][]) {
      const hw = findUnion(members, data)!.halfWidth;
      const near = mk(200, 1, { x: hw + 0.4 }), far = mk(210, 1, { x: hw + 0.6 });
      play(mkStats(), [near, far], members);
      expect([near.alive, far.alive]).toEqual([false, true]);
    }
  });

  it('힘 소모가 1보다 작고 처치는 union 몫', () => {
    const s = mkStats({ priest: { power: 100, halfWidth: 3 } });
    const hp = unionPower(findUnion(ALL, data)!, s, 1, b) / 4;
    const { events } = play(s, Array.from({ length: 12 }, (_, i) => mk(200 + i * 5, hp)), ALL);
    const kills = events.filter((e) => e.type === 'kill') as Extract<SimEvent, { type: 'kill' }>[];
    expect(kills.length).toBeGreaterThan(4);
    expect(kills.every((k) => k.by === 'union')).toBe(true);
  });

  it('참여자가 없으면(또는 혼자면) 주인공의 기술', () => {
    for (const members of [[], ['archer']] as ClassId[][]) {
      const { events } = play(mkStats({ main: 'archer' }), [], members);
      expect(events.filter((e) => e.type === 'launch').map((e) => (e as { cls: string }).cls)).toEqual(['archer']);
    }
  });

  it('습격에서도 합동기 하나만 바로 나간다', () => {
    const raid = new RaidSim(data, 0, 7);
    raid.fire(mkStats(), FULL, ['sword', 'mage']);
    const launches = raid.step(mkStats(), 1 / b.simHz).filter((e) => e.type === 'launch');
    expect(launches).toHaveLength(1);
    expect(raid.projectiles[0].union!.members).toEqual(['sword', 'mage']);
  });
});

describe('쿨타임 저장', () => {
  const kv = (o: unknown): KV => ({ getItem: () => JSON.stringify(o), setItem: () => {}, removeItem: () => {} });
  const base = { version: 1, gold: 5, levels: {}, bestDistance: 0, runs: 0 };
  const load = (x: object) => loadProgress(kv({ ...base, ...x }), data);
  it('0..cooldown으로 자르고, 없거나 이상하면 0(저장은 버리지 않는다)', () => {
    expect(load({ cooldowns: { archer: 12, mage: 9999, priest: -3, wizard: 4 } }).cooldowns).toEqual({ sword: 0, archer: 12, mage: u.cooldown, priest: 0 });
    for (const bad of [undefined, null, 3, [], { archer: 'x' }]) {
      const p = load({ cooldowns: bad });
      expect(p.cooldowns).toEqual({ sword: 0, archer: 0, mage: 0, priest: 0 });
      expect(p.gold).toBe(5);
    }
  });
  it('옛 저장의 unionGauge는 버리고 unionSeen은 남긴다', () => {
    const p = load({ unionGauge: 0.4, unionSeen: true });
    expect('unionGauge' in p).toBe(false);
    expect(p.unionSeen).toBe(true);
  });
});

describe('openBeasts: 최종 업그레이드를 끝낸 영웅의 신수', () => {
  const max = (id: string) => data.nodes.find((n) => n.id === id)!.maxLevel;

  it('신수 1~3단계만 할인하고 4~5단계는 원래 가격으로 구매한다', () => {
    for (const c of CLASS_ORDER) {
      const node = data.nodes.find(n => n.id === u.beasts[c])!;
      const p = newProgress();
      for (const req of node.requires) p.levels[req] = 1;
      let last = 0;
      for (let level = 0; level < node.maxLevel; level++) {
        const cost = nodeCost(node, level);
        const original = Math.floor(node.baseCost * node.costGrowth ** level);
        if (level < 3) expect(cost).toBeLessThan(original);
        else expect(cost).toBe(original);
        expect(cost).toBeGreaterThan(last);
        expect(nodePrice(p, node, data)).toBe(cost);
        p.gold = cost - 1;
        expect(canBuy(p, node.id, data)).toBe(false);
        p.gold = cost;
        expect(buyNode(p, node.id, data)).toBe(true);
        expect(p.gold).toBe(0);
        last = cost;
      }
    }
  });

  it('모든 최종 노드에서 첫 포인트에 정령이 나오고 성체 넷만 봉인을 푼다', () => {
    const p = newProgress();
    expect(computeStats(p, data).union.spirits).toEqual([]);
    for (const c of CLASS_ORDER) p.levels[u.beasts[c]] = 1;
    for (let level = 1; level <= 5; level++) {
      p.levels[u.beasts.sword] = level;
      const stats = computeStats(p, data);
      expect(stats.union.spirits).toEqual(CLASS_ORDER);
      expect(stats.union.spiritLevels?.sword).toBe(level);
      expect(fourAwake(stats, CLASS_ORDER)).toBe(false);
    }
    for (const c of CLASS_ORDER) p.levels[u.beasts[c]] = max(u.beasts[c]);
    expect(fourAwake(computeStats(p, data), CLASS_ORDER)).toBe(true);
  });

  it('최대 성장한 신수만 각성한다', () => {
    const p = newProgress();
    expect(openBeasts(p, data)).toEqual([]);
    p.levels['archer_final'] = max('archer_final') - 1;
    expect(openBeasts(p, data)).toEqual([]);
    p.levels['archer_final'] = max('archer_final');
    expect(openBeasts(p, data)).toEqual(['archer']);
    p.levels['priest_noon'] = max('priest_noon');
    expect(openBeasts(p, data)).toEqual(['archer', 'priest']);
  });

  it('신수 노드는 그 직업 가지의 끝(다른 노드가 이어지지 않는다)이다', () => {
    for (const c of CLASS_ORDER) {
      const id = u.beasts[c];
      expect(data.nodes.find((n) => n.id === id)?.branch, id).toBe(c);
      expect(data.nodes.some((n) => n.requires.includes(id)), id).toBe(false);
    }
  });
});

describe('휴식 효율', () => {
  it('푹 쉴수록 합동 쿨타임이 짧다', () => {
    const p = newProgress();
    startCooldowns(p, ['archer'], mkStats({ house: { ...mkStats().house, rest: 1.5 } }), data);
    expect(p.cooldowns.archer).toBeCloseTo(u.cooldown / 1.5, 6);
  });
});
