import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { corridorMonsters } from '../../src/sim/field';
import { newProgress } from '../../src/sim/progress';
import { RunSim } from '../../src/sim/run';
import { computeStats } from '../../src/sim/stats';

/** 사방으로 막 쏜 24판의 평균 거리·처치·골드와, 가장 못 번 판의 골드. */
function spray(levels: Record<string, number>): { kills: number; gold: number; worst: number; distance: number } {
  const p = { ...newProgress(), levels };
  const stats = computeStats(p, GAME_DATA);
  let kills = 0, gold = 0, distance = 0, worst = Infinity;
  const n = 24;
  for (let i = 0; i < n; i++) {
    const bearing = (i / n) * Math.PI * 1.5 - Math.PI * 0.75;      // 몬스터가 없는 왕국(남쪽)은 빼고
    const sim = new RunSim(GAME_DATA, stats, corridorMonsters(7 + i, 0, 0, bearing, GAME_DATA, p), { ox: 0, oy: 0, bearing, chargeRatio: 1, pitch: 0 });
    while (!sim.finished) sim.step(1 / 60);
    const r = sim.result();
    kills += r.kills / n; gold += r.gold / n; distance += r.distance / n;
    worst = Math.min(worst, r.gold);
  }
  return { kills, gold, worst, distance };
}

describe('아무 데나 막 쏴도 벌린다', () => {
  it('첫 공격부터 어느 쪽이든 여러 마리를 잡고 돈이 된다', () => {
    const r = spray({});
    // 강화 없는 검은 만충 한 발에 가까운 고블린 5마리쯤(검 기본 공격력 7)
    expect(r.kills).toBeGreaterThan(3);
    // 가장 못 번 판도 기본 골드 × 들판 골드 배율의 1.9배 넘게 번다(배율 0.6일 때의 기준 1.15배와 같은 뜻)
    expect(r.worst).toBeGreaterThan(1.9 * GAME_DATA.balance.baseGold * GAME_DATA.balance.field.gold);
  });
  it('조금 크면 한 번에 수십 마리', () => {
    expect(spray({ sword_root: 10, sword_edge: 5 }).kills).toBeGreaterThan(40);
  });
  it('힘을 올리면 더 멀리, 폭을 넓히면 훨씬 많이 잡고 번다(거리는 그대로)', () => {
    const base = { sword_root: 10, sword_edge: 8 };
    const a = spray(base), power = spray({ ...base, sword_master: 1 }), wide = spray({ ...base, sword_wide: 2 });
    expect(power.distance).toBeGreaterThan(a.distance * 1.05);
    expect(wide.kills).toBeGreaterThan(a.kills * 1.3);
    expect(wide.gold).toBeGreaterThan(a.gold * 1.1);
    expect(wide.distance).toBeGreaterThan(a.distance * 0.85);
  }, 30_000);
});
