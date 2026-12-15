import { describe, expect, it } from 'vitest';
import { GAME_DATA as data } from '../../src/sim/data';
import { newProgress } from '../../src/sim/progress';
import { RaidSim } from '../../src/sim/raid';
import { computeStats } from '../../src/sim/stats';
import type { ItemId, Monster, PartyStats, Placeable, RaidMapDef, SimEvent } from '../../src/sim/types';

const DT = 1 / data.balance.simHz;
/** 벽이 없는 시험용 맵(자리·사거리만 본다). 벽이 필요한 시험은 실제 맵을 쓴다. */
const OPEN: RaidMapDef = { id: 'open', theme: 'default', paths: [{ pts: [[0, 0], [0, 240]], w: 240 }], entrances: [0] };
const D = { ...data, raidMaps: [...data.raidMaps, OPEN] };
const raid = (index: number, seed: number, layout?: Partial<Record<Placeable, number>>) =>
  new RaidSim(D, index, seed, null, layout, undefined, { map: 'open', count: 200 });
const I = data.balance.raid.items;

/** 동료 없이 물건만 가진 파티 */
function kit(items: Partial<Record<ItemId, number>>): PartyStats {
  const p = newProgress();
  return { ...computeStats(p, data), items: { pillow: 0, clock: 0, fan: 0, ...items } };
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
const toward = (sim: RaidSim, slot: number, dist: number) => {
  const s = sim.posts[slot], d = Math.hypot(s.x, s.y);
  return { x: s.x + (s.x / d) * dist, y: s.y + (s.y / d) * dist };
};

describe('습격 자리', () => {
  it('아홉 자리를 영웅과 물건이 나눠 쓰고, 처음에는 서로 다른 자리다', () => {
    const sim = raid(0, 3);
    expect(sim.posts).toHaveLength(9);
    const keys = ['sword', 'archer', 'mage', 'priest', 'pillow', 'clock', 'fan'] as const;
    const used = keys.map(k => sim.postOf(k));
    expect(new Set(used).size).toBe(keys.length);
    for (const p of sim.posts) expect(Math.hypot(p.x, p.y)).toBeGreaterThan(data.balance.yardRadius + 5);
  });

  it('물건을 영웅 자리에 놓으면 둘이 자리를 바꾼다', () => {
    const sim = raid(0, 3);
    const [sword, pillow] = [sim.postOf('sword'), sim.postOf('pillow')];
    sim.place('pillow', sword);
    expect(sim.postOf('pillow')).toBe(sword);
    expect(sim.postOf('sword')).toBe(pillow);
  });

  it('배치를 꺼내고 다른 습격에 그대로 다시 쓸 수 있다', () => {
    const a = raid(0, 3);
    a.place('fan', 0);
    a.place('archer', 8);
    const b = raid(1, 9, a.layout());
    expect(b.layout()).toEqual(a.layout());
  });

  it('깨진 배치는 무시하고 기본 자리를 쓴다', () => {
    const fresh = raid(0, 3).layout();
    const bad = raid(0, 3, { sword: 99, fan: -1, archer: 1.5 } as never);
    expect(bad.layout()).toEqual(fresh);
  });
});

describe('습격 배치 복구', () => {
  it('두 개가 같은 자리에 저장돼 있으면 배치를 통째로 버린다', () => {
    const fresh = raid(0, 3).layout();
    expect(raid(0, 3, { archer: 2, fan: 2 }).layout()).toEqual(fresh);
  });

  it('일부만 저장돼 있으면 빠진 것은 기본 자리, 차 있으면 빈 자리로 간다', () => {
    const layout = raid(0, 3, { archer: 2 }).layout();
    expect(layout.archer).toBe(2);
    expect(layout.pillow).not.toBe(2);
    expect(new Set(Object.values(layout)).size).toBe(Object.keys(layout).length);
  });
});

describe('습격 물건', () => {
  it('물건이 없으면 아무것도 쏘지 않는다', () => {
    const sim = raid(0, 3);
    const at = toward(sim, sim.postOf('pillow'), 20);
    lone(sim, at.x, at.y);
    expect(run(sim, kit({}), 3).filter(e => e.type === 'item')).toEqual([]);
  });

  it('베개 대포도 벽 뒤에 숨은 적은 겨누지 않는다', () => {
    const sim = new RaidSim(data, 0, 3, null, undefined, undefined, { map: 'pine_fork', bearing: 0, count: 50 });
    const post = sim.posts[sim.postOf('pillow')];
    let a = 0, wall = Infinity;
    for (let k = -3; k < 3 && !(wall > 4 && wall < I.pillow.range - 20); k += .01) { a = k; wall = sim.shotLimit(post.x, post.y, a); }
    const m = lone(sim, post.x + Math.sin(a) * (wall + 10), post.y + Math.cos(a) * (wall + 10));
    m.frozen = 1e9;
    expect(run(sim, kit({ pillow: 1 }), 1).some(e => e.type === 'item' && e.act === 'shot')).toBe(false);
  });

  it('베개 대포는 사거리 안의 몬스터에게 베개를 쏘고, 떨어진 자리에서 터져 체력을 깎는다', () => {
    const sim = raid(0, 6); // 중앙에 열린 성문
    const at = toward(sim, sim.postOf('pillow'), 30);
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
      const at = toward(sim, sim.postOf('pillow'), 25);
      const m = lone(sim, at.x, at.y);
      m.hp = m.maxHp = 1e9;
      run(sim, kit({ pillow: level }), I.pillow.interval + 2);
      return 1e9 - m.hp;
    };
    expect(hit(3)).toBeGreaterThan(hit(1));
  });

  it('멀리서 걸어오는 몬스터도 걸어올 자리를 노려 맞힌다', () => {
    const sim = raid(0, 6); // 중앙에 열린 성문
    const at = toward(sim, sim.postOf('pillow'), 60);
    const m = lone(sim, at.x, at.y);
    m.hp = m.maxHp = 1e9;
    run(sim, kit({ pillow: 1 }), 3);
    expect(m.hp).toBeLessThan(1e9);
  });

  it('터지면 무리를 집 반대쪽으로 밀어낸다', () => {
    const after = (clock: number) => {
      const sim = raid(0, 3);
      // 자명종 바로 앞을 지나가는 몬스터(걷는 빠르기 8m/s로도 터지기 전에 집에 닿지 않는다)
      const at = toward(sim, sim.postOf('clock'), 3);
      const m = lone(sim, at.x, at.y);
      m.hp = m.maxHp = 1e9;
      run(sim, kit({ clock }), I.clock.delay + 0.3);
      return Math.hypot(m.wx, m.wy);
    };
    expect(after(1)).toBeGreaterThan(after(0) + 0.3);
  });

  it('사거리 밖의 몬스터는 노리지 않는다', () => {
    const sim = raid(0, 3);
    const at = toward(sim, sim.postOf('pillow'), I.pillow.range + 30);
    lone(sim, at.x, at.y).hp = 1e9;
    expect(run(sim, kit({ pillow: 5 }), 1).some(e => e.type === 'item')).toBe(false);
  });

  it('자명종은 몬스터가 다가오면 울리고, 잠시 뒤 넓게 터진 다음 한동안 쉰다', () => {
    const sim = raid(0, 3);
    const at = toward(sim, sim.postOf('clock'), I.clock.trigger - 1);
    const m = lone(sim, at.x, at.y);
    m.hp = m.maxHp = 1e9;
    const stats = kit({ clock: 1 });
    const first = run(sim, stats, I.clock.delay + 0.2);
    expect(first.find(e => e.type === 'item' && e.act === 'ring')).toBeTruthy();
    const blast = first.find(e => e.type === 'item' && e.act === 'blast');
    expect(blast && blast.type === 'item' && blast.radius).toBe(I.clock.radius);
    expect(m.hp).toBeLessThan(1e9);
    // 다시 다가와도 쉬는 동안에는 울리지 않는다
    const again = toward(sim, sim.postOf('clock'), 2);
    m.wx = again.x; m.wy = again.y;
    expect(run(sim, stats, 2).some(e => e.type === 'item' && e.act === 'ring')).toBe(false);
  });

  it('선풍기 바람 속의 몬스터는 느리게 걷는다', () => {
    const walked = (level: number) => {
      const sim = raid(0, 3);
      const at = toward(sim, sim.postOf('fan'), 12);
      const m = lone(sim, at.x, at.y);
      m.hp = 1e9;
      const before = Math.hypot(m.wx, m.wy);
      run(sim, kit({ fan: level }), 1);
      return before - Math.hypot(m.wx, m.wy);
    };
    expect(walked(1)).toBeLessThan(walked(0) * 0.7);
    expect(walked(5)).toBeLessThan(walked(1));
  });
});

describe('물건 구매', () => {
  it('스킬트리의 물건 노드 레벨이 물건의 레벨이 된다', () => {
    const p = newProgress();
    p.levels.item_pillow = 2;
    p.levels.item_fan = 1;
    expect(computeStats(p, data).items).toEqual({ pillow: 2, clock: 0, fan: 1 });
  });
});
