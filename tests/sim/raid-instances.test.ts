import { describe, expect, it } from 'vitest';
import { GAME_DATA as data } from '../../src/sim/data';
import { copies, copyOf, instanceKey, itemOf, normalizeKey, ownedInstances } from '../../src/sim/instances';
import { newProgress } from '../../src/sim/progress';
import { RaidSim } from '../../src/sim/raid';
import { computeStats } from '../../src/sim/stats';
import type { ItemId, Monster, PartyStats, RaidLayout, RaidMapDef, SimEvent } from '../../src/sim/types';

const DT = 1 / data.balance.simHz;
const OPEN: RaidMapDef = { id: 'open', theme: 'default', paths: [{ pts: [[0, 0], [0, 240]], w: 240 }], entrances: [0] };
const D = { ...data, raidMaps: [...data.raidMaps, OPEN] };
const raid = (seed: number, layout?: RaidLayout) => new RaidSim(D, 0, seed, null, layout, undefined, { map: 'open', count: 200 });
const NONE: Record<ItemId, number> = { pillow: 0, clock: 0, fan: 0, sofa: 0, sprinkler: 0 };
function kit(items: Partial<Record<ItemId, number>>): PartyStats {
  return { ...computeStats(newProgress(), data), items: { ...NONE, ...items } };
}
function lone(sim: RaidSim, x: number, y: number): Monster {
  sim.monsters.forEach((m, i) => { m.alive = i === 0; });
  const m = sim.monsters[0];
  m.wx = x; m.wy = y; m.hp = m.maxHp = 1e12;
  return m;
}
/** 맵 좌표(가로 x, 집에서 무리 쪽으로 d)의 세계 자리 */
const at = (sim: RaidSim, x: number, d: number) => { const w = sim.grid.world(x, d); return [w.wx, w.wy] as const; };
function run(sim: RaidSim, stats: PartyStats, seconds: number): SimEvent[] {
  const out: SimEvent[] = [];
  for (let i = 0; i < seconds / DT && sim.outcome === 'ongoing'; i++) out.push(...sim.step(stats, DT));
  return out;
}

describe('물건 복사본', () => {
  it('레벨에 따라 1·1·2·2·3개', () => {
    expect([0, 1, 2, 3, 4, 5].map(copies)).toEqual([0, 1, 1, 2, 2, 3]);
  });
  it('첫 번째 복사본은 물건 이름 그대로, 그다음은 이름:번호', () => {
    expect(instanceKey('pillow', 0)).toBe('pillow');
    expect(instanceKey('pillow', 2)).toBe('pillow:2');
    expect(itemOf('pillow:2')).toBe('pillow');
    expect(itemOf('fan')).toBe('fan');
    expect(itemOf('sword')).toBeNull();
    expect(copyOf('pillow:2')).toBe(2);
    expect(copyOf('clock')).toBe(0);
    expect(normalizeKey('fan:0')).toBe('fan');
    expect(normalizeKey('fan:1')).toBe('fan:1');
    expect(ownedInstances({ ...NONE, pillow: 5, fan: 3 })).toEqual(['pillow', 'pillow:1', 'pillow:2', 'fan', 'fan:1']);
  });
});

describe('여러 개 놓인 물건', () => {
  it('베개 대포 세 대는 서로 떨어진 자리에서 저마다 쏜다', () => {
    const sim = raid(3), stats = kit({ pillow: 5 });
    lone(sim, 0, 45);
    // 세 대가 interval/3씩 어긋나 쏘기 시작한다
    const shots = run(sim, stats, 3).filter(e => e.type === 'item' && e.act === 'shot') as Extract<SimEvent, { type: 'item' }>[];
    const origins = new Set(shots.map(e => `${e.x.toFixed(1)},${e.y.toFixed(1)}`));
    expect(origins.size).toBe(3);
    expect(new Set(shots.map(e => e.n)).size).toBe(3);
    const keys = ['pillow', 'pillow:1', 'pillow:2'];
    for (const a of keys) for (const b of keys) if (a !== b) {
      const p = sim.positionOf(a), q = sim.positionOf(b);
      expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeGreaterThanOrEqual(data.balance.raid.placeGap);
    }
  });
  it('처음 놓일 때 복사본은 첫 복사본의 양옆으로 벌려 선다(배치 화면에서 단추가 겹치지 않게)', () => {
    const sim = raid(3);
    sim.equip(['sword', ...ownedInstances({ ...NONE, pillow: 5, clock: 5 })], { ...NONE, pillow: 5, clock: 5 });
    for (const item of ['pillow', 'clock'] as const) {
      const [a, b, c] = [0, 1, 2].map(n => sim.positionOf(instanceKey(item, n)));
      for (const [p, q] of [[a, b], [a, c], [b, c]]) expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeGreaterThan(8);
      // 집에서의 거리는 비슷하다(옆으로만 벌린다)
      for (const p of [b, c]) expect(Math.abs(Math.hypot(p.x, p.y) - Math.hypot(a.x, a.y))).toBeLessThan(3);
    }
  });
  it('레벨 1이면 한 대만 쏜다', () => {
    const sim = raid(3), stats = kit({ pillow: 1 });
    lone(sim, 0, 45);
    const shots = run(sim, stats, 2).filter(e => e.type === 'item' && e.act === 'shot') as Extract<SimEvent, { type: 'item' }>[];
    expect(new Set(shots.map(e => `${e.x.toFixed(1)},${e.y.toFixed(1)}`)).size).toBe(1);
  });
  it('자명종 두 개는 따로 울리고 따로 쉰다', () => {
    const sim = raid(3), stats = kit({ clock: 3 });
    sim.equip(['clock', 'clock:1'], stats.items!);
    const a = sim.positionOf('clock'), l = sim.grid.local(a.x, a.y), b = sim.grid.world(-l.x, l.d);
    expect(sim.placeAt('clock:1', b.wx, b.wy)).toBe(true);
    // 자명종보다 바깥에서 걸어 들어온다(터지기 전에 집에 닿지 않게)
    const out = (p: { x: number; y: number }, by: number) => { const d = Math.hypot(p.x, p.y); return [p.x * (1 + by / d), p.y * (1 + by / d)] as const; };
    lone(sim, ...out(a, 7));
    const events = run(sim, stats, 1.2).filter(e => e.type === 'item' && e.act === 'blast') as Extract<SimEvent, { type: 'item' }>[];
    expect(events).toHaveLength(1);
    expect(events[0].x).toBeCloseTo(a.x, 5);
    // 다른 하나는 아직 장전된 채다
    [sim.monsters[0].wx, sim.monsters[0].wy] = out({ x: b.wx, y: b.wy }, 7);
    const later = run(sim, stats, 1.2).filter(e => e.type === 'item' && e.act === 'blast') as Extract<SimEvent, { type: 'item' }>[];
    expect(later).toHaveLength(1);
    expect(later[0].x).toBeCloseTo(b.wx, 5);
  });
});

describe('복사본의 배치 저장', () => {
  it('둘째 복사본의 자리도 꺼내고 다시 쓴다', () => {
    const a = raid(3);
    a.equip(['sword', 'pillow', 'pillow:1'], { ...NONE, pillow: 3 });
    expect(a.placeAt('pillow:1', ...at(a, 20, 30))).toBe(true);
    const saved = a.layout();
    const b = raid(9, saved);
    b.equip(['sword', 'pillow', 'pillow:1'], { ...NONE, pillow: 3 });
    expect(b.layout()['pillow:1']).toEqual(saved['pillow:1']);
    expect(saved['pillow:1']![0]).toBeCloseTo(a.grid.mirror ? -20 : 20, 1);
    expect(saved['pillow:1']![1]).toBeCloseTo(30, 1);
  });
  it('예전 저장(물건 이름만 있는 배치)은 첫 복사본의 자리로 읽는다', () => {
    const a = raid(3);
    expect(a.placeAt('pillow', ...at(a, 20, 30))).toBe(true);
    const b = raid(9, { pillow: a.layout().pillow! });
    expect(b.layout().pillow).toEqual(a.layout().pillow);
    expect(b.positionOf('pillow:0')).toEqual(b.positionOf('pillow'));
  });
  it('안 가진 복사본은 간격을 따지지 않는다', () => {
    const sim = raid(3);
    sim.equip(['sword', 'pillow', 'pillow:1'], { ...NONE, pillow: 3 });
    expect(sim.placeAt('pillow:1', ...at(sim, 20, 30))).toBe(true);
    expect(sim.canPlace('sword', ...at(sim, 20, 30))).toBe(false);
    sim.equip(['sword', 'pillow'], { ...NONE, pillow: 1 });
    expect(sim.canPlace('sword', ...at(sim, 20, 30))).toBe(true);
  });
  it('레벨이 내려가 복사본이 줄어도 저장된 자리는 남고 계산은 멀쩡하다', () => {
    const a = raid(3);
    a.equip(['pillow', 'pillow:1', 'pillow:2'], { ...NONE, pillow: 5 });
    expect(a.placeAt('pillow:2', ...at(a, 20, 30))).toBe(true);
    const b = raid(9, a.layout()), stats = kit({ pillow: 1 });
    lone(b, 0, 45);
    expect(() => run(b, stats, 1)).not.toThrow();
    expect(b.layout()['pillow:2']).toEqual(a.layout()['pillow:2']);
  });
});
