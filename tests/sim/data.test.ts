import { describe, it, expect } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { STAT_KEYS, autoShotSlots, computeStats } from '../../src/sim/stats';
import { newProgress } from '../../src/sim/progress';

const nodes = GAME_DATA.nodes;
const byId = new Map(nodes.map((n) => [n.id, n]));

describe('nodes.json 구조', () => {
  it('직업마다 고용을 제외하고 각성을 포함해 11개 노드(10레벨이 넘던 것은 둘로 나눠 그만큼 늘었다, 검사·궁수는 습격·영웅·파티 지원 노드 넷이 더)', () => {
    for (const [cls, split, extra] of [['sword', 2, 4], ['archer', 2, 4], ['mage', 2, 4], ['priest', 0, 4]] as const) {
      const branch = nodes.filter(n => n.branch === cls && !n.effects.some(e => e.stat.startsWith('unlock.')));
      expect(branch, cls).toHaveLength(11 + split + extra);
      expect(branch.filter(n => n.id.endsWith('_ii')), cls).toHaveLength(split);
    }
  });

  it('10레벨을 넘는 노드는 없고, 둘로 나눈 뒷부분은 앞부분의 값을 이어받는다', () => {
    for (const n of nodes) expect(n.maxLevel, n.id).toBeLessThanOrEqual(10);
    for (const n of nodes.filter(k => k.id.endsWith('_ii'))) {
      const first = byId.get(n.id.slice(0, -3))!;
      const path: string[] = [];
      for (let id = n.requires[0]; id; id = byId.get(id)!.requires[0]) path.push(id);
      expect(path, n.id).toContain(first.id);
      expect(n.effects).toEqual(first.effects);
      expect(n.costGrowth).toBe(first.costGrowth);
      expect(n.baseCost).toBeCloseTo(first.baseCost * first.costGrowth ** first.maxLevel, 6);
    }
  });

  it('id가 중복되지 않는다', () => {
    expect(byId.size).toBe(nodes.length);
  });

  it('모든 requires가 실제 id를 가리킨다', () => {
    const missing = nodes.flatMap((n) => n.requires.filter((r) => !byId.has(r)).map((r) => `${n.id}->${r}`));
    expect(missing).toEqual([]);
  });

  it('뿌리는 requires가 빈 sword.power 노드 하나이고 집(0,0) 위쪽에 있다(습격 뒤에 열리는 방어 물건 무리는 따로)', () => {
    const roots = nodes.filter((n) => n.requires.length === 0 && !n.afterRaid);
    expect(roots.length).toBe(1);
    expect(roots[0].effects.map((e) => e.stat)).toEqual(['sword.power']);
    expect(roots[0].pos).toEqual([0, -1]);
  });

  it('조건은 노드마다 하나이고, 이어진 선은 곧고 짧으며 다른 노드(집 포함)를 지나거나 서로 엇갈리지 않는다', () => {
    const links = nodes.filter((n) => n.id !== 'sword_root').map((n) => {
      expect(n.requires, n.id).toHaveLength(1);
      return { id: `${n.requires[0]}->${n.id}`, ends: [n.requires[0], n.id], a: byId.get(n.requires[0])!.pos, b: n.pos };
    });
    const side = (o: readonly number[], a: readonly number[], b: readonly number[]) => Math.sign((a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]));
    for (const { id, ends, a, b } of links) {
      const dx = b[0] - a[0], dy = b[1] - a[1], long = Math.hypot(dx, dy);
      // 바로 옆이나 대각선 옆. 빈칸 하나를 곧게 건너는 것까지만 허용한다
      expect(long < 1.5 || (long === 2 && (!dx || !dy)), id).toBe(true);
      for (const at of [[0, 0], ...nodes.filter((n) => !ends.includes(n.id)).map((n) => n.pos)]) {
        // 고용에서 합동기로 가는 줄만 Calm 조각 뒤로 지난다
        if (id === 'archer_unlock->union_power' && at.join() === byId.get('common_calm')!.pos.join()) continue;
        const t = Math.max(0, Math.min(1, ((at[0] - a[0]) * dx + (at[1] - a[1]) * dy) / long ** 2));
        expect(Math.hypot(at[0] - a[0] - t * dx, at[1] - a[1] - t * dy), `${id} ~ ${at}`).toBeGreaterThan(0.7);
      }
    }
    links.forEach((p, i) => links.slice(0, i).forEach((q) => {
      const crossed = side(p.a, p.b, q.a) * side(p.a, p.b, q.b) < 0 && side(q.a, q.b, p.a) * side(q.a, q.b, p.b) < 0;
      expect(crossed, `${p.id} x ${q.id}`).toBe(false);
    }));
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
      sword: ['sword.power', 'sword.halfWidth', 'sword.raidSwing', 'sword.raidShove'],
      archer: ['unlock.archer', 'archer.power', 'archer.pierceKeep', 'archer.raidBounce', 'archer.raidRange'],
      mage: ['unlock.mage', 'mage.power', 'mage.radius', 'mage.cost', 'mage.raidScorch', 'mage.raidWildfire'],
      priest: ['unlock.priest', 'bless.power', 'bless.speed', 'bless.range', 'bless.time', 'bless.every', 'bless.share', 'priest.raidSlowRadius', 'priest.raidSlowFactor', 'priest.raidJudgment'],
      combo: ['union.power', 'union.cooldownMult', 'union.size', 'union.gold'],
      common: ['chargeTime', 'sway', 'flightSpeed', 'goldMult', 'hitRange'],
      lazy: ['overtime', 'barrage'],
      house: ['house.hp', 'house.fence', 'house.spikes', 'house.rest', 'house.tidy', 'house.tower'],
    };
    const missing: string[] = [];
    for (const [branch, stats] of Object.entries(required)) {
      const present = new Set(nodes.filter((n) => n.branch === branch).flatMap((n) => n.effects.map((e) => e.stat)));
      for (const s of stats) if (!present.has(s)) missing.push(`${branch}:${s}`);
    }
    expect(missing).toEqual([]);
  });

  it('검사의 고정 공격력 증가는 한 노드로 통합', () => {
    const ops = nodes.flatMap((n) => n.effects.filter((e) => e.stat === 'sword.power').map((e) => e.op));
    expect(ops.filter((o) => o === 'add').length).toBe(1);
    expect(ops.filter((o) => o === 'mul').length).toBeGreaterThanOrEqual(2);
  });

  it('mage.cost는 1보다 작은 mul로 줄인다', () => {
    const n = nodes.find((x) => x.effects.some((e) => e.stat === 'mage.cost'))!;
    expect(n.effects[0].op).toBe('mul');
    expect(n.effects[0].value).toBeLessThan(1);
  });

  it('성직자는 축복 세 가지(공격력·속도·범위)를 줄마다 키운다', () => {
    const priest = nodes.filter((n) => n.branch === 'priest');
    expect(priest.length).toBe(16);
    for (const stat of ['bless.power', 'bless.speed', 'bless.range']) {
      expect(priest.filter((n) => n.effects.some((e) => e.stat === stat)).length).toBe(stat === 'bless.power' ? 2 : 3);
    }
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

  it('자동 발사 노드는 없다(공용 공격 범위·동료 노드로 바꿈)', () => {
    expect(nodes.some((n) => n.effects.some((e) => e.stat.startsWith('autoF') || e.stat === 'autoAim'))).toBe(false);
    expect(autoShotSlots(computeStats(newProgress(), GAME_DATA))).toBe(0);
  });

  it('동료 노드: 잔소리는 공격 간격을 4초에서 1.6초까지, 준비 운동은 3단계에 풀차지', () => {
    const nag = byId.get('lazy_nag')!, warm = byId.get('lazy_warmup')!;
    expect(nag.requires).toEqual(['common_reach']);
    expect(warm.requires).toEqual(['lazy_nag']);
    const at = (levels: Record<string, number>) => computeStats({ ...newProgress(), levels }, GAME_DATA);
    expect(at({}).allyInterval).toBe(GAME_DATA.balance.idle.interval);
    expect(at({ lazy_nag: nag.maxLevel }).allyInterval).toBeCloseTo(1.6);
    expect(at({}).autoCharge).toBeCloseTo(0.7);
    expect(at({ lazy_warmup: warm.maxLevel }).autoCharge).toBe(1);
  });

  it('공용 공격 범위 노드: 조준 강화 바로 다음, 모든 영웅의 타격 폭과 폭발 반경을 함께 넓힌다', () => {
    const reach = byId.get('common_reach')!;
    expect(reach.requires).toEqual(['common_aim']);
    const at = (lv: number) => computeStats({ ...newProgress(), levels: { archer_unlock: 1, mage_unlock: 1, priest_unlock: 1, common_reach: lv } }, GAME_DATA);
    const k = 1.06 ** reach.maxLevel, a = at(0), b = at(reach.maxLevel);
    expect(b.sword.halfWidth).toBeCloseTo(a.sword.halfWidth * k);
    expect(b.archer.halfWidth).toBeCloseTo(a.archer.halfWidth * k);
    expect(b.mage.halfWidth).toBeCloseTo(a.mage.halfWidth * k);
    expect(b.mage.radius).toBeCloseTo(a.mage.radius * k);
    expect(b.priest.halfWidth).toBeCloseTo(a.priest.halfWidth * k);
  });

  it('범위 노드는 모두 사면 공격이 화면 절반 이상(반폭·반지름 14m 이상)을 덮는다', () => {
    const max = (stat: string, base: number) => {
      let v = base, mul = 1;
      for (const n of nodes) for (const e of n.effects) if (e.stat === stat) { if (e.op === 'add') v += e.value * n.maxLevel; else if (e.op === 'mul') mul *= e.value ** n.maxLevel; }
      return v * mul;
    };
    expect(max('sword.halfWidth', 2)).toBeGreaterThanOrEqual(14);
    expect(max('archer.halfWidth', 0.5)).toBeCloseTo(4.5, 6);
    expect(max('mage.radius', 5)).toBeGreaterThanOrEqual(14);
  });

  it('archer_wide는 Thick Arrow: 화살의 폭을 0.4m씩 넓힌다', () => {
    const n = nodes.find((x) => x.id === 'archer_wide')!;
    expect(n.name).toBe('Thick Arrow');
    expect(n.desc).toBe('A thicker arrow. Hits 0.4 m wider on each side.');
    expect(n.effects).toEqual([{ stat: 'archer.halfWidth', op: 'add', value: 0.4 }]);
    expect([n.maxLevel, n.baseCost, n.costGrowth, n.pos]).toEqual([10, 1200, 1.8, [5, -1]]);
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

describe('볼거리의 자리', () => {
  const mod = (v: number) => ((v % 360) + 360) % 360;
  it('두 성과 볼거리 넷이 집 둘레에 고루 흩어진다', () => {
    const at = [0, 180, ...GAME_DATA.wonders.map((w) => mod(Math.atan2(w.x, w.y) * 180 / Math.PI))].sort((a, b) => a - b);
    expect(at).toHaveLength(6);
    at.forEach((deg, i) => {
      const gap = mod(at[(i + 1) % at.length] - deg);
      expect(gap, `${deg}`).toBeGreaterThan(50);
      expect(gap, `${deg}`).toBeLessThan(70);
    });
  });
  it('세계수는 가을 숲, 드워프는 설원에 있고 왕국에는 볼거리가 없다', () => {
    const theme = (id: string) => { const w = GAME_DATA.wonders.find((x) => x.id === id)!, deg = Math.atan2(w.x, w.y) * 180 / Math.PI; return GAME_DATA.sectors.find((s) => mod(deg - s.fromDeg) < s.toDeg - s.fromDeg)!.theme; };
    expect(theme('tree')).toBe('autumn');
    expect(theme('dwarf')).toBe('snow');
    expect(GAME_DATA.wonders.map((w) => theme(w.id))).not.toContain('kingdom');
  });
});

describe('landmarks', () => {
  const lms = GAME_DATA.landmarks;
  const mod = (v: number) => ((v % 360) + 360) % 360;
  const sectorOf = (deg: number) => GAME_DATA.sectors.find((s) => mod(deg - s.fromDeg) < s.toDeg - s.fromDeg)!.id;
  const ringOf = (r: number) => GAME_DATA.zones.zones.find((z) => r >= z.from && r < z.to)!.id;

  it('38개, 포탈 3, id 중복 없음, 중간보스 5·유물 상자 20·숨은 상자 10, 이름이 있다', () => {
    expect(lms).toHaveLength(38);
    expect(lms.filter(l => l.kind === 'portal')).toHaveLength(3);
    expect(new Set(lms.map((l) => l.id)).size).toBe(38);
    expect(lms.filter((l) => l.kind === 'miniboss')).toHaveLength(5);
    expect(lms.filter((l) => l.kind === 'chest' && !l.hidden)).toHaveLength(20);
    expect(lms.filter((l) => l.kind === 'chest' && l.hidden)).toHaveLength(10);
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

  it('왕국에는 없고 세 구역에 고루, 고리 넷에 걸친다', () => {
    const count = (keys: string[]) => keys.reduce<Record<string, number>>((o, k) => ({ ...o, [k]: (o[k] ?? 0) + 1 }), {});
    expect(new Set(lms.map((l) => ringOf(l.r))).size).toBe(4);
    const by = count(lms.map((l) => sectorOf(l.bearingDeg)));
    expect(Object.keys(by).sort()).toEqual(['east', 'north', 'west']);
    for (const n of Object.values(by)) expect(n).toBeGreaterThanOrEqual(9);
  });
});
