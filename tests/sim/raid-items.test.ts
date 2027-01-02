import { describe, expect, it } from 'vitest';
import { GAME_DATA as data } from '../../src/sim/data';
import { newProgress } from '../../src/sim/progress';
import { RaidSim } from '../../src/sim/raid';
import { computeStats } from '../../src/sim/stats';
import type { ItemId, Monster, PartyStats, Placeable, RaidLayout, RaidMapDef, SimEvent } from '../../src/sim/types';

const DT = 1 / data.balance.simHz;
/** 벽이 없는 시험용 맵(자리·사거리만 본다). 벽이 필요한 시험은 실제 맵을 쓴다. */
const OPEN: RaidMapDef = { id: 'open', theme: 'default', paths: [{ pts: [[0, 0], [0, 240]], w: 240 }], entrances: [0] };
const D = { ...data, raidMaps: [...data.raidMaps, OPEN] };
const raid = (index: number, seed: number, layout?: RaidLayout) =>
  new RaidSim(D, index, seed, null, layout, undefined, { map: 'open', count: 200 });
const I = data.balance.raid.items;

/** 동료 없이 물건만 가진 파티 */
function kit(items: Partial<Record<ItemId, number>>): PartyStats {
  const p = newProgress();
  return { ...computeStats(p, data), items: { pillow: 0, clock: 0, fan: 0, sofa: 0, sprinkler: 0, ...items } };
}
/** 몬스터를 하나만 남기고 그 자리로 옮긴다 */
function lone(sim: RaidSim, x: number, y: number): Monster {
  sim.monsters.forEach((m, i) => { m.alive = i === 0; });
  const m = sim.monsters[0];
  m.wx = x; m.wy = y;
  return m;
}
function run(sim: RaidSim, stats: PartyStats, seconds: number): SimEvent[] {
  const out: SimEvent[] = [];
  for (let i = 0; i < seconds / DT && sim.outcome === 'ongoing'; i++) out.push(...sim.step(stats, DT));
  return out;
}
const toward = (sim: RaidSim, key: Placeable, dist: number) => {
  const s = sim.positionOf(key), d = Math.hypot(s.x, s.y);
  return { x: s.x + (s.x / d) * dist, y: s.y + (s.y / d) * dist };
};

describe('습격 자리', () => {
  it('영웅과 물건의 기본 자리는 서로 떨어져 있고 집 밖이다', () => {
    const sim = raid(0, 3);
    const keys = ['sword', 'archer', 'mage', 'priest', 'pillow', 'clock', 'fan'] as const;
    for (const k of keys) {
      const p = sim.positionOf(k);
      expect(Math.hypot(p.x, p.y)).toBeGreaterThan(data.balance.yardRadius + 3);
      for (const o of keys) if (o !== k) expect(Math.hypot(p.x - sim.positionOf(o).x, p.y - sim.positionOf(o).y)).toBeGreaterThanOrEqual(data.balance.raid.placeGap);
    }
  });

  it('배치를 꺼내고 같은 맵의 다른 습격에 그대로 다시 쓸 수 있다', () => {
    const a = raid(0, 3);
    const f = a.positionOf('fan');
    expect(a.placeAt('fan', f.x * 1.3, f.y * 1.3)).toBe(true);
    const b = raid(1, 9, a.layout());
    for (const k of ['fan', 'archer', 'sword'] as const) {
      const p = a.layout()[k]!, q = b.layout()[k]!;
      expect(q[0]).toBeCloseTo(p[0], 1); expect(q[1]).toBeCloseTo(p[1], 1);
    }
  });
});

describe('습격 물건', () => {
  it('물건이 없으면 아무것도 쏘지 않는다', () => {
    const sim = raid(0, 3);
    const at = toward(sim, 'pillow', 20);
    lone(sim, at.x, at.y);
    expect(run(sim, kit({}), 3).filter(e => e.type === 'item')).toEqual([]);
  });

  it('베개 대포도 벽 뒤에 숨은 적은 겨누지 않는다', () => {
    const sim = new RaidSim(data, 0, 3, null, undefined, undefined, { map: 'pine_fork', bearing: 0, count: 50 });
    const post = sim.positionOf('pillow');
    let a = 0, wall = Infinity;
    for (let k = -3; k < 3 && !(wall > 4 && wall < I.pillow.range - 20); k += .01) { a = k; wall = sim.shotLimit(post.x, post.y, a); }
    const m = lone(sim, post.x + Math.sin(a) * (wall + 10), post.y + Math.cos(a) * (wall + 10));
    m.frozen = 1e9;
    expect(run(sim, kit({ pillow: 1 }), 1).some(e => e.type === 'item' && e.act === 'shot')).toBe(false);
  });

  it('베개 대포는 사거리 안의 몬스터에게 베개를 쏘고, 떨어진 자리에서 터져 체력을 깎는다', () => {
    const sim = raid(0, 6); // 중앙에 열린 성문
    const at = toward(sim, 'pillow', 30);
    const m = lone(sim, at.x, at.y);
    m.hp = m.maxHp = 1e6;
    const es = run(sim, kit({ pillow: 1 }), I.pillow.interval + 2);
    expect(es.some(e => e.type === 'item' && e.item === 'pillow' && e.act === 'shot')).toBe(true);
    expect(es.some(e => e.type === 'item' && e.item === 'pillow' && e.act === 'blast')).toBe(true);
    expect(m.hp).toBeLessThan(1e6);
  });

  it('베개 대포는 레벨이 높을수록 세다', () => {
    const hit = (level: number) => {
      const sim = raid(0, 6); // 중앙에 열린 성문
      const at = toward(sim, 'pillow', 25);
      const m = lone(sim, at.x, at.y);
      m.hp = m.maxHp = 1e9;
      run(sim, kit({ pillow: level }), I.pillow.interval + 2);
      return 1e9 - m.hp;
    };
    expect(hit(3)).toBeGreaterThan(hit(1));
  });

  it('멀리서 걸어오는 몬스터도 걸어올 자리를 노려 맞힌다', () => {
    const sim = raid(0, 6); // 중앙에 열린 성문
    const at = toward(sim, 'pillow', 60);
    const m = lone(sim, at.x, at.y);
    m.hp = m.maxHp = 1e9;
    run(sim, kit({ pillow: 1 }), 3);
    expect(m.hp).toBeLessThan(1e9);
  });

  it('터지면 무리를 집 반대쪽으로 밀어낸다', () => {
    const after = (clock: number) => {
      const sim = raid(0, 3);
      // 자명종 바로 앞을 지나가는 몬스터(걷는 빠르기 8m/s로도 터지기 전에 집에 닿지 않는다)
      const at = toward(sim, 'clock', 3);
      const m = lone(sim, at.x, at.y);
      m.hp = m.maxHp = 1e9;
      run(sim, kit({ clock }), I.clock.delay + 0.3);
      return Math.hypot(m.wx, m.wy);
    };
    expect(after(1)).toBeGreaterThan(after(0) + 0.3);
  });

  it('사거리 밖의 몬스터는 노리지 않는다', () => {
    const sim = raid(0, 3);
    const at = toward(sim, 'pillow', I.pillow.range + 30);
    lone(sim, at.x, at.y).hp = 1e9;
    expect(run(sim, kit({ pillow: 5 }), 1).some(e => e.type === 'item')).toBe(false);
  });

  it('자명종은 몬스터가 다가오면 울리고, 잠시 뒤 넓게 터진 다음 한동안 쉰다', () => {
    const sim = raid(0, 3);
    const at = toward(sim, 'clock', I.clock.trigger - 1);
    const m = lone(sim, at.x, at.y);
    m.hp = m.maxHp = 1e9;
    const stats = kit({ clock: 1 });
    const first = run(sim, stats, I.clock.delay + 0.2);
    expect(first.find(e => e.type === 'item' && e.act === 'ring')).toBeTruthy();
    const blast = first.find(e => e.type === 'item' && e.act === 'blast');
    expect(blast && blast.type === 'item' && blast.radius).toBe(I.clock.radius);
    expect(m.hp).toBeLessThan(1e9);
    // 다시 다가와도 쉬는 동안에는 울리지 않는다
    const again = toward(sim, 'clock', 2);
    m.wx = again.x; m.wy = again.y;
    expect(run(sim, stats, 2).some(e => e.type === 'item' && e.act === 'ring')).toBe(false);
  });

  it('선풍기 게틀링은 바라보는 쪽의 적을 빠르게 쏘아 깎는다', () => {
    const sim = raid(0, 3);
    const at = toward(sim, 'fan', 12);
    const m = lone(sim, at.x, at.y);
    m.hp = m.maxHp = 1e9;
    const shots = run(sim, kit({ fan: 1 }), 1.5).filter(e => e.type === 'item' && e.item === 'fan' && e.act === 'shot');
    // 첫 발은 0.5초 뒤, 그다음은 interval마다(적이 선풍기를 지나쳐 등 뒤로 가기 전까지)
    expect(shots.length).toBeGreaterThanOrEqual(5);
    expect(m.hp).toBeLessThan(1e9);
  });

  it('선풍기는 등 뒤에만 적이 있으면 벽이나 사거리 끝까지 정면으로 공회전한다', () => {
    const sim = raid(0, 3);
    const f = sim.positionOf('fan'), facing = sim.facingOf('fan');
    const m = lone(sim, f.x - Math.sin(facing) * 10, f.y - Math.cos(facing) * 10);
    m.hp = m.maxHp = 1e9;
    m.frozen = 1e9;
    const shots = run(sim, kit({ fan: 1 }), 1).filter(e => e.type === 'item' && e.item === 'fan');
    expect(shots.length).toBeGreaterThan(1);
    const d = Math.min(I.fan.range, sim.shotLimit(f.x, f.y, facing));
    for (const e of shots) if (e.type === 'item') {
      expect(e.miss).toBe(true);
      expect(e.tx).toBeCloseTo(f.x + d * Math.sin(facing));
      expect(e.ty).toBeCloseTo(f.y + d * Math.cos(facing));
    }
    expect(m.hp).toBe(1e9);
  });

  it('관통 강화만큼 한 줄로 선 적을 더 맞힌다', () => {
    const hit = (pierce: number) => {
      const sim = raid(0, 3);
      const f = sim.positionOf('fan'), facing = sim.facingOf('fan');
      sim.monsters.forEach((m, i) => {
        m.alive = i < 7;
        m.wx = f.x + Math.sin(facing) * (8 + 2 * i); m.wy = f.y + Math.cos(facing) * (8 + 2 * i);
        m.hp = m.maxHp = 1e9;
      });
      const stats = kit({ fan: 1 });
      stats.device = { ...stats.device!, pierce };
      // 첫 발만
      for (let i = 0; i < 40 && !sim.monsters.slice(0, 7).some(m => m.hp < 1e9); i++) sim.step(stats, DT);
      return sim.monsters.slice(0, 7).filter(m => m.hp < 1e9).length;
    };
    expect(hit(0)).toBe(I.fan.hits);
    expect(hit(2)).toBe(I.fan.hits + 2);
  });

  it('베개 곡사포는 최소 사거리 안의 적은 쏘지 않는다', () => {
    const sim = raid(0, 3);
    const at = toward(sim, 'pillow', I.pillow.minRange - 4);
    lone(sim, at.x, at.y).hp = 1e9;
    expect(run(sim, kit({ pillow: 1 }), 0.5).some(e => e.type === 'item' && e.item === 'pillow')).toBe(false);
  });

  it('장치 위력·속도 강화가 피해와 발사 간격에 붙는다', () => {
    const shots = (speed: number, power: number) => {
      const sim = raid(0, 3);
      const at = toward(sim, 'fan', 12);
      const m = lone(sim, at.x, at.y);
      // 한 발 피해가 작아도 차감량의 유효 자릿수를 유지하면서 사격 내내 버티게 한다.
      m.maxHp *= 100;
      m.hp = m.maxHp;
      const stats = kit({ fan: 1 });
      stats.device = { ...stats.device!, speed, power };
      const n = run(sim, stats, 2).filter(e => e.type === 'item' && e.item === 'fan').length;
      return { n, lost: m.maxHp - m.hp };
    };
    const base = shots(1, 1), fast = shots(0.5, 1), strong = shots(1, 2);
    expect(fast.n).toBeGreaterThan(base.n * 1.7);
    expect(strong.lost / base.lost).toBeCloseTo(2, 6);
  });
});

describe('물건 구매', () => {
  it('스킬트리의 물건 노드 레벨이 물건의 레벨이 된다', () => {
    const p = newProgress();
    p.levels.item_pillow = 2;
    p.levels.item_fan = 1;
    expect(computeStats(p, data).items).toEqual({ pillow: 2, clock: 0, fan: 1, sofa: 0, sprinkler: 0 });
  });
});
