import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { findUnion } from '../../src/sim/unions';
import { createProjectile, stepProjectile } from '../../src/sim/projectiles';
import { RunSim } from '../../src/sim/run';
import { computeStats } from '../../src/sim/stats';
import { newProgress } from '../../src/sim/progress';
import type { ClassId, Monster, PartyStats, SimEvent, UnionMove, UnionSpec } from '../../src/sim/types';

const data = GAME_DATA, b = data.balance;
const FULL = { ox: 0, oy: 0, bearing: 0, chargeRatio: 1, pitch: 0 };
const stats: PartyStats = { ...computeStats(newProgress(), data), active: ['sword'], flightSpeed: 100 };
const mk = (id: number, d: number, hp: number, over: Partial<Monster> = {}): Monster => ({
  id, key: `t${id}`, type: 't', d, x: 0, wx: 0, wy: d, hp, maxHp: hp, gold: 1, radius: 0.5, height: 2,
  demonic: false, blocksRoad: false, alive: true, burned: false, ...over,
});
const base: UnionSpec = { id: 'x', name: 'x', members: ['sword', 'archer'], powerMult: 1, halfWidth: 3, blastRadius: 0, move: {} };
function fly(move: UnionMove, monsters: Monster[], seconds = 1) {
  const p = createProjectile(1, 'union', FULL, stats, b, 0, { ...base, move });
  const full = p.power, out: SimEvent[] = [];
  for (let i = 0; i < seconds * 60; i++) stepProjectile(p, monsters, stats, b, 1 / 60, 0, out);
  return { p, full, out, pulses: out.filter((e) => e.type === 'explode' && e.pulse) };
}

describe('합동기마다의 특색', () => {
  it('열한 조합이 저마다 다른 움직임을 갖는다', () => {
    const moves = data.unions.map((u) => findUnion(u.members, data)!);
    expect(moves.every((m) => Object.keys(m.move ?? {}).length > 0)).toBe(true);
    expect(new Set(moves.map((m) => JSON.stringify(m.move))).size).toBe(11);
  });
  it('speed: 그만큼 빨리 난다', () => {
    expect(fly({ speed: 2 }, []).p.d).toBeCloseTo(200, 0);
    expect(fly({}, []).p.d).toBeCloseTo(100, 0);
  });
  it('cost: 벨 때 잃는 힘의 몫', () => {
    const a = fly({ cost: 0.1 }, [mk(1, 30, 10)]);
    expect(a.full - a.p.power).toBeCloseTo(1, 6);
    const c = fly({}, [mk(1, 30, 10)]);
    expect(c.full - c.p.power).toBeCloseTo(10 * b.union.cost, 6);
  });
  it('demon: 악마에게 더 아프다', () => {
    const { full } = fly({}, []);
    const devil = mk(1, 30, full * 2.5, { demonic: true });
    fly({ demon: 3 }, [devil]);
    expect(devil.alive).toBe(false);
    const human = mk(1, 30, full * 2.5);
    fly({ demon: 3 }, [human]);
    expect(human.alive).toBe(true);
  });
  it('pulse: 나아가며 일정한 거리마다 터진다', () => {
    const side = mk(1, 40, 1, { x: 12 });
    const r = fly({ pulse: { every: 20, radius: 12, power: 0.5 } }, [side]);
    expect(r.pulses.length).toBe(5);
    expect(side.alive).toBe(false);
  });
  it('pulse: 길을 막는 결계는 터짐으로 깨지지 않는다', () => {
    const ward = mk(1, 110, 1, { blocksRoad: true });
    fly({ pulse: { every: 20, radius: 15, power: 1 } }, [ward]);
    expect(ward.alive).toBe(true);
  });
  it('pulse spread: 좌우로 흩어져 여러 번, 언제나 같은 자리에', () => {
    const go = () => fly({ pulse: { every: 20, radius: 4, power: 0.5, count: 3, spread: 14 } }, []).pulses.map((e) => (e.type === 'explode' ? e.x : 0));
    const xs = go();
    expect(xs.length).toBe(15);
    expect(Math.max(...xs)).toBeGreaterThan(4);
    expect(Math.min(...xs)).toBeLessThan(-4);
    expect(xs.every((x) => Math.abs(x) <= 14)).toBe(true);
    expect(go()).toEqual(xs);
  });
  it('pulse seek: 가까운 몬스터를 찾아 때리고, 없으면 아무 일도 없다', () => {
    const near = mk(1, 30, 1, { x: 15 }), far = mk(2, 30, 1, { x: 60 });
    const r = fly({ pulse: { every: 10, radius: 1, power: 0.2, count: 2, seek: 20 } }, [near, far]);
    expect(near.alive).toBe(false);
    expect(far.alive).toBe(true);
    expect(r.pulses.length).toBe(1);
  });
  it('grow: 쓰러뜨릴 때마다 커지고 세지되 한도가 있다', () => {
    const r = fly({ grow: { perKill: 0.1, max: 0.5 } }, [1, 2, 3].map((i) => mk(i, 10 * i, 0.001)));
    expect(r.p.grown).toBeCloseTo(0.3, 6);
    expect(r.p.power).toBeGreaterThan(r.full * 1.25);
    const full = fly({ grow: { perKill: 0.1, max: 0.5 } }, Array.from({ length: 20 }, (_, i) => mk(i, 2 * i + 2, 0.001)));
    expect(full.p.grown).toBeCloseTo(0.5, 6);
  });
  it('판에서도 옆의 몬스터까지 터진다(창 밖으로 밀려나지 않는다)', () => {
    for (const u of data.unions) {
      const m = [mk(0, 60, 1e-6, { x: 1 }), mk(1, 400, 1e9)];
      const sim = new RunSim(data, { ...stats, active: [...u.members] as ClassId[] }, m, FULL, u.members);
      const ev: SimEvent[] = [];
      for (let i = 0; i < 3600 && !sim.finished; i++) ev.push(...sim.step(1 / 60));
      expect(sim.finished, u.id).toBe(true);
      expect(m[0].alive, u.id).toBe(false);
      expect(ev.some((e) => e.type === 'explode' && !e.pulse), u.id).toBe(true);
    }
  });
});
