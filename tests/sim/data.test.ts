import { describe, it, expect } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { STAT_KEYS } from '../../src/sim/stats';

const nodes = GAME_DATA.nodes;
const byId = new Map(nodes.map((n) => [n.id, n]));

describe('nodes.json 구조', () => {
  it('노드 수가 40~70개', () => {
    expect(nodes.length).toBeGreaterThanOrEqual(40);
    expect(nodes.length).toBeLessThanOrEqual(70);
  });

  it('id가 중복되지 않는다', () => {
    expect(byId.size).toBe(nodes.length);
  });

  it('모든 requires가 실제 id를 가리킨다', () => {
    const missing = nodes.flatMap((n) => n.requires.filter((r) => !byId.has(r)).map((r) => `${n.id}->${r}`));
    expect(missing).toEqual([]);
  });

  it('뿌리는 requires가 빈 sword.power 노드 하나이고 집(0,0) 바로 위에 있다', () => {
    const roots = nodes.filter((n) => n.requires.length === 0);
    expect(roots.length).toBe(1);
    expect(roots[0].effects.map((e) => e.stat)).toEqual(['sword.power']);
    expect(roots[0].pos).toEqual([0, -1]);
  });

  it('뿌리에서 requires를 따라 모든 노드에 도달할 수 있다', () => {
    const reached = new Set<string>(nodes.filter((n) => n.requires.length === 0).map((n) => n.id));
    let grew = true;
    while (grew) {
      grew = false;
      for (const n of nodes) {
        if (!reached.has(n.id) && n.requires.some((r) => reached.has(r))) {
          reached.add(n.id);
          grew = true;
        }
      }
    }
    expect(nodes.filter((n) => !reached.has(n.id)).map((n) => n.id)).toEqual([]);
  });

  it('pos가 겹치지 않는다', () => {
    const keys = nodes.map((n) => n.pos.join(','));
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('가지별 필수 stat이 모두 등장한다', () => {
    const required: Record<string, string[]> = {
      sword: ['sword.power', 'sword.halfWidth'],
      archer: ['unlock.archer', 'archer.power', 'archer.pierceKeep'],
      mage: ['unlock.mage', 'mage.power', 'mage.radius', 'mage.cost'],
      priest: ['unlock.priest', 'priest.reach', 'priest.powerSave', 'priest.demonDps'],
      combo: ['combo.holyBlade', 'combo.fireArrow', 'combo.shatter'],
      common: ['chargeTime', 'sway', 'flightSpeed', 'goldMult'],
      lazy: ['autoFire'],
      house: ['house.hp', 'house.fence', 'house.spikes', 'house.rest', 'house.tidy', 'house.tower'],
    };
    const missing: string[] = [];
    for (const [branch, stats] of Object.entries(required)) {
      const present = new Set(nodes.filter((n) => n.branch === branch).flatMap((n) => n.effects.map((e) => e.stat)));
      for (const s of stats) if (!present.has(s)) missing.push(`${branch}:${s}`);
    }
    expect(missing).toEqual([]);
  });

  it('sword.power는 add와 mul 노드가 각각 여러 개', () => {
    const ops = nodes.flatMap((n) => n.effects.filter((e) => e.stat === 'sword.power').map((e) => e.op));
    expect(ops.filter((o) => o === 'add').length).toBeGreaterThanOrEqual(2);
    expect(ops.filter((o) => o === 'mul').length).toBeGreaterThanOrEqual(2);
  });

  it('mage.cost는 1보다 작은 mul로 줄인다', () => {
    const n = nodes.find((x) => x.effects.some((e) => e.stat === 'mage.cost'))!;
    expect(n.effects[0].op).toBe('mul');
    expect(n.effects[0].value).toBeLessThan(1);
  });

  it('priest.reach는 mul 노드로 키운다', () => {
    const ops = nodes.flatMap((n) => n.effects.filter((e) => e.stat === 'priest.reach').map((e) => e.op));
    expect(ops).toContain('mul');
  });

  it('chargeTime·sway는 1보다 작은 mul로 줄인다', () => {
    for (const stat of ['chargeTime', 'sway']) {
      const effs = nodes.flatMap((n) => n.effects.filter((e) => e.stat === stat));
      expect(effs.some((e) => e.op === 'mul' && e.value < 1)).toBe(true);
    }
  });

  it('unlock·autoFire는 set 1, maxLevel 1', () => {
    for (const n of nodes) {
      for (const e of n.effects) {
        if (e.stat.startsWith('unlock.') || e.stat === 'autoFire') {
          expect(e).toMatchObject({ op: 'set', value: 1 });
          expect(n.maxLevel).toBe(1);
        }
      }
    }
  });

  it('조합 노드는 관련된 두 직업 가지에서 이어진다', () => {
    const pairs: Record<string, string[]> = {
      'combo.holyBlade': ['sword', 'priest'],
      'combo.fireArrow': ['archer', 'mage'],
      'combo.shatter': ['mage', 'sword'],
    };
    for (const [stat, branches] of Object.entries(pairs)) {
      const entry = nodes.filter((n) => n.effects.some((e) => e.stat === stat))
        .find((n) => n.requires.some((r) => byId.get(r)!.branch !== 'combo'))!;
      const reqBranches = entry.requires.map((r) => byId.get(r)!.branch).sort();
      expect(reqBranches).toEqual([...branches].sort());
    }
  });

  it('autoFire 노드가 트리 가장 바깥(뿌리에서 가장 먼 곳)에 있다', () => {
    const dist = (p: [number, number]) => Math.hypot(p[0], p[1]);
    const auto = nodes.find((n) => n.effects.some((e) => e.stat === 'autoFire'))!;
    const others = nodes.filter((n) => n !== auto).map((n) => dist(n.pos));
    expect(dist(auto.pos)).toBeGreaterThan(Math.max(...others));
  });

  it('모든 effect의 stat이 허용 목록에 있다', () => {
    const allowed = new Set<string>(STAT_KEYS);
    const bad = nodes.flatMap((n) => n.effects.filter((e) => !allowed.has(e.stat)).map((e) => `${n.id}:${e.stat}`));
    expect(bad).toEqual([]);
  });

  it('노드 수치가 유효하다', () => {
    for (const n of nodes) {
      expect(Number.isInteger(n.maxLevel) && n.maxLevel >= 1).toBe(true);
      expect(n.baseCost).toBeGreaterThan(0);
      expect(n.costGrowth).toBeGreaterThanOrEqual(1);
      expect(n.effects.length).toBeGreaterThan(0);
      expect(n.name.length).toBeGreaterThan(0);
      expect(n.desc.length).toBeGreaterThan(0);
    }
  });
});

describe('zones·monsters', () => {
  it('zones가 0~10000을 빈틈·겹침 없이 덮는다', () => {
    const zs = [...GAME_DATA.zones.zones].sort((a, b) => a.from - b.from);
    expect(zs[0].from).toBe(0);
    for (let i = 1; i < zs.length; i++) expect(zs[i].from).toBe(zs[i - 1].to);
    expect(zs[zs.length - 1].to).toBe(GAME_DATA.balance.roadLength);
    expect(GAME_DATA.balance.roadLength).toBe(10000);
  });

  it('zone의 모든 type이 monsters에 있다', () => {
    const missing = GAME_DATA.zones.zones.flatMap((z) => z.types.filter((t) => !(t in GAME_DATA.monsters)));
    expect(missing).toEqual([]);
  });

  it('결계 고리는 길을 막고, 마왕·중간보스·보물상자는 막지 않는다', () => {
    for (const t of ['gatekeeper', 'barrier']) expect(GAME_DATA.monsters[t].blocksRoad).toBe(true);
    for (const t of ['demonLord', 'miniboss', 'chest']) expect(GAME_DATA.monsters[t].blocksRoad).toBe(false);
  });
});

describe('sectors', () => {
  const sectors = GAME_DATA.sectors;
  const mod = (v: number) => ((v % 360) + 360) % 360;

  it('네 구역이 360도를 빈틈·겹침 없이 덮는다', () => {
    expect(sectors.map((s) => s.id).sort()).toEqual(['east', 'north', 'south', 'west']);
    const sorted = [...sectors].sort((a, b) => mod(a.fromDeg) - mod(b.fromDeg));
    for (const s of sorted) expect(s.toDeg - s.fromDeg).toBeGreaterThan(0);
    for (let i = 0; i < sorted.length; i++) {
      expect(mod(sorted[i].toDeg)).toBe(mod(sorted[(i + 1) % sorted.length].fromDeg));
    }
    expect(sorted.reduce((sum, s) => sum + (s.toDeg - s.fromDeg), 0)).toBe(360);
  });

  it('0.5도 간격의 모든 방위가 정확히 한 구역에 속한다', () => {
    for (let deg = 0; deg < 360; deg += 0.5) {
      const owners = sectors.filter((s) => mod(deg - s.fromDeg) < s.toDeg - s.fromDeg);
      expect(owners, `${deg}도`).toHaveLength(1);
    }
  });
});

describe('landmarks', () => {
  const lms = GAME_DATA.landmarks;
  const mod = (v: number) => ((v % 360) + 360) % 360;
  const sectorOf = (deg: number) => GAME_DATA.sectors.find((s) => mod(deg - s.fromDeg) < s.toDeg - s.fromDeg)!.id;
  const ringOf = (r: number) => GAME_DATA.zones.zones.find((z) => r >= z.from && r < z.to)!.id;

  it('12개, id 중복 없음, 중간보스 7·보물상자 5, 이름이 있다', () => {
    expect(lms).toHaveLength(12);
    expect(new Set(lms.map((l) => l.id)).size).toBe(12);
    expect(lms.filter((l) => l.kind === 'miniboss')).toHaveLength(7);
    expect(lms.filter((l) => l.kind === 'chest')).toHaveLength(5);
    for (const l of lms) expect(l.name.length).toBeGreaterThan(0);
  });

  it('정북 ±10도 밖, r은 15~10,000', () => {
    for (const l of lms) {
      const off = Math.min(mod(l.bearingDeg), 360 - mod(l.bearingDeg));
      expect(off, l.id).toBeGreaterThan(10);
      expect(l.r).toBeGreaterThanOrEqual(15);
      expect(l.r).toBeLessThanOrEqual(10000);
    }
  });

  it('초원·숲·황무지·마왕령에 3개씩, 네 구역에 3개씩', () => {
    const count = (keys: string[]) => keys.reduce<Record<string, number>>((o, k) => ({ ...o, [k]: (o[k] ?? 0) + 1 }), {});
    expect(count(lms.map((l) => ringOf(l.r)))).toEqual({ meadow: 3, forest: 3, waste: 3, castle: 3 });
    expect(count(lms.map((l) => sectorOf(l.bearingDeg)))).toEqual({ north: 3, east: 3, south: 3, west: 3 });
  });
});
