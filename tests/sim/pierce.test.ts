import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { createProjectile, stepProjectile } from '../../src/sim/projectiles';
import { RunSim } from '../../src/sim/run';
import { ARCHER_DEFAULTS } from '../../src/sim/stats';
import { ArcherRun, ricochetFrom, spawnVolley } from '../../src/sim/archer';
import type { Launch, Monster, PartyStats, Projectile, SimEvent } from '../../src/sim/types';

const data = GAME_DATA;
const b = data.balance;

function mkStats(archer: Partial<PartyStats['archer']> = {}, over: Partial<PartyStats> = {}): PartyStats {
  return {
    active: ['sword', 'archer'], main: 'archer', chargeTime: 1.5, sway: 0, flightSpeed: 600, goldMult: 1, autoFire: false,
    sword: { power: 30, halfWidth: 2.5, keep: 0 },
    archer: { ...ARCHER_DEFAULTS, power: 1000, halfWidth: 0.5, pierceKeep: 0.5, mode: 'pierce', ...archer },
    mage: { power: 50, halfWidth: 2, radius: 4, cost: 6 },
    priest: { power: 100, halfWidth: 3 },
    union: { power: 1, cooldownMult: 1 },
    house: { hp: 1, fence: 0, spikes: 0, rest: 1, tidy: 1, tower: 1 },
    ...over,
  };
}
function mk(d: number, x: number, hp: number, over: Partial<Monster> = {}): Monster {
  return {
    id: 0, key: `t${d}:${x}`, type: 'goblin', d, x, wx: 0, wy: 0, hp, maxHp: hp, gold: 1, radius: 0.5, height: 2,
    demonic: false, blocksRoad: false, alive: true, burned: false, ...over,
  };
}
/** 몬스터 id를 목록 순번으로 */
function ids(ms: Monster[]): Monster[] {
  ms.forEach((m, i) => { m.id = i; });
  return ms;
}
const launch = (over: Partial<Launch> = {}): Launch => ({ ox: 0, oy: 0, bearing: 0, chargeRatio: 1, pitch: 0, ...over });
function arrow(stats: PartyStats, power = 1000): Projectile {
  const p = createProjectile(1, 'archer', launch(), stats, b, 0);
  p.power = p.full = power;
  return p;
}
/** 화살 하나를 끝날 때까지 날린다(주 공격 판 상태 run과 함께). */
function fly(p: Projectile, ms: Monster[], stats: PartyStats, run: ArcherRun | null = new ArcherRun(() => 99)) {
  const out: SimEvent[] = [];
  for (let i = 0; i < 200 && p.alive && p.d < 200; i++) stepProjectile(p, ms, stats, b, 1 / 30, 0, out, undefined, undefined, run ?? undefined);
  return out;
}
function runSim(stats: PartyStats, monsters: Monster[], seconds = 4) {
  const sim = new RunSim(data, stats, ids(monsters), launch());
  const out: SimEvent[] = [];
  for (let i = 0; i < seconds * 30 && !sim.finished; i++) out.push(...sim.step(1 / 30));
  return { sim, out };
}
const hits = (out: SimEvent[], monsterId?: number) =>
  out.filter((e): e is Extract<SimEvent, { type: 'hit' }> => e.type === 'hit' && (monsterId === undefined || e.monsterId === monsterId));

describe('Pierce 보너스 효과', () => {
  it('speed 1.2면 같은 시간에 1.2배 멀리', () => {
    const go = (speed: number) => {
      const stats = mkStats({ speed }, { flightSpeed: 100 });
      const p = arrow(stats);
      stepProjectile(p, [], stats, b, 0.5, 0, []);
      return p.d;
    };
    expect(go(1)).toBeCloseTo(50);
    expect(go(1.2)).toBeCloseTo(60);
  });

  it('firstCrit: 화살의 첫 hit만 critical', () => {
    const stats = mkStats({ firstCrit: true });
    const out = fly(arrow(stats), ids([mk(10, 0, 10), mk(20, 0, 10)]), stats);
    expect(hits(out).map((h) => h.critical)).toEqual([true, undefined]);
    // 주 공격 판 상태가 없으면(습격 등) 효과 없음
    const plain = fly(arrow(stats), ids([mk(10, 0, 10)]), stats, null);
    expect(hits(plain)[0].critical).toBeUndefined();
  });

  it('smallKeep 0.5면 고블린에 쓰는 힘 절반, 보스에는 그대로', () => {
    const spend = (smallKeep: number, over: Partial<Monster> = {}) => {
      const stats = mkStats({ smallKeep });
      const p = arrow(stats);
      fly(p, ids([mk(10, 0, 100, over)]), stats);
      return 1000 - p.power;
    };
    expect(spend(0)).toBeCloseTo(50);
    expect(spend(0.5)).toBeCloseTo(25);
    expect(spend(0.5, { boss: true })).toBeCloseTo(50);
  });

  it('killRefund: 처치마다 full × killRefund만큼 힘을 되찾되 full을 넘지 않는다', () => {
    const stats = mkStats({ killRefund: 0.03 });
    const p = arrow(stats);
    fly(p, ids([mk(10, 0, 100)]), stats);
    expect(p.power).toBeCloseTo(1000 - 50 + 30);
    const q = arrow(stats);
    fly(q, ids([mk(10, 0, 2)]), stats);
    expect(q.power).toBeCloseTo(1000);
  });

  it('afterimage 0.3: 0.15초 뒤 두 번째 hit 피해 = 첫 피해 × 0.3', () => {
    const sim = new RunSim(data, mkStats({ afterimage: 0.3 }), ids([mk(10, 0, 1e9)]), launch());
    const times: number[] = [], damages: number[] = [];
    for (let i = 0; i < 60 && !sim.finished; i++) {
      for (const h of hits(sim.step(1 / 30), 0)) { times.push(sim.time); damages.push(h.damage); }
    }
    expect(damages).toHaveLength(2);
    expect(damages[0]).toBeCloseTo(1000);
    expect(damages[1]).toBeCloseTo(damages[0] * 0.3);
    expect(times[1] - times[0]).toBeGreaterThanOrEqual(0.15 - 1e-9);
    expect(times[1] - times[0]).toBeLessThan(0.15 + 1 / 30 + 1e-9);
  });

  it('afterimage는 잔상 전에 쓰러진 몬스터는 다시 맞히지 않는다', () => {
    const { out } = runSim(mkStats({ afterimage: 0.3 }), [mk(10, 0, 5)]);
    expect(hits(out, 0)).toHaveLength(1);
  });

  it('critBurst 2: 치명타 자리 반경 2m 이웃이 피해 × 0.25를 받고 불타지 않는다', () => {
    const stats = mkStats({ firstCrit: true, critBurst: 2 });
    const target = mk(10, 0, 1e9), near = mk(10, 1.8, 1e9), far = mk(10, 4, 1e9);
    const out = fly(arrow(stats), ids([target, near, far]), stats);
    const dealt = hits(out, 0)[0].damage;
    expect(out.some((e) => e.type === 'explode' && e.radius === 2)).toBe(true);
    expect(1e9 - near.hp).toBeCloseTo(dealt * 0.25);
    expect(near.burned).toBe(false);
    expect(far.hp).toBe(1e9);
    expect(target.hp).toBeCloseTo(1e9 - dealt);   // 맞은 몬스터는 별에 또 맞지 않는다
  });

  it('critStreak 3: 연속 치명타 3번 뒤 다음 피해는 확정 치명타, 그 뒤 다시 센다', () => {
    const stats = mkStats({ firstCrit: true, critStreak: 3 });
    const run = new ArcherRun(() => 99);
    run.streak = 2;
    const out = fly(arrow(stats), ids([mk(10, 0, 1), mk(20, 0, 1), mk(30, 0, 1)]), stats, run);
    // 첫 hit(firstCrit)로 3번째 연속 → 다음은 확정 → 그다음은 보통
    expect(hits(out).map((h) => h.critical)).toEqual([true, true, undefined]);
    expect(run.streak).toBe(0);
  });

  it('structureBreak 1이면 구조물 한 방, 보스·결계는 아니다', () => {
    const stats = mkStats({ structureBreak: 1 });
    const wall = mk(10, 0, 1e9, { type: 'wall', key: 'castle:wall' });
    fly(arrow(stats), ids([wall]), stats);
    expect(wall.alive).toBe(false);
    const boss = mk(10, 0, 1e9, { boss: true });
    fly(arrow(stats), ids([boss]), stats);
    expect(boss.alive).toBe(true);
  });

  it('structureBreak never one-shots the human castle, a wonder or a landmark', () => {
    const stats = mkStats({ structureBreak: 1 });
    const targets = [
      mk(10, 0, 1e9, { type: 'humanCastle', key: 'castle' }),
      mk(10, 0, 1e9, { type: 'dragon', key: 'wonder:dragon' }),
      mk(10, 0, 1e9, { type: 'worldTree', key: 'wonder:worldTree' }),
      mk(10, 0, 1e9, { type: 'portal', key: 'landmark:gate' }),
    ];
    for (const t of targets) {
      const out = fly(arrow(stats), ids([t]), stats);
      expect(t.alive).toBe(true);
      expect(hits(out, 0)[0].damage).toBeLessThan(1e9);
    }
  });

  it('bossPin 2: 2초 지속 피해 총량 = 피해 × 0.5, pin 이벤트', () => {
    const boss = mk(10, 0, 1e9, { boss: true });
    const { out, sim } = runSim(mkStats({ bossPin: 2 }), [boss], 5);
    const dealt = hits(out, 0)[0].damage;
    expect(out).toContainEqual({ type: 'pin', monsterId: 0, time: 2 });
    expect(1e9 - boss.hp).toBeCloseTo(dealt * 1.5, 0);
    expect(sim.finished).toBe(true);
    // 일반 몬스터에는 박히지 않는다
    const goblin = mk(10, 0, 1e9);
    const plain = runSim(mkStats({ bossPin: 2 }), [goblin]);
    expect(plain.out.some((e) => e.type === 'pin')).toBe(false);
  });

  it('ricochet: 힘 0 → 가장 가까운 몬스터 쪽으로 ricochet 이벤트와 새 화살', () => {
    const wall = mk(10, 0, 1e9), nearOne = mk(20, 6, 50), farOne = mk(24, -12, 50);
    const { sim, out } = runSim(mkStats({ ricochet: 1 }), [wall, nearOne, farOne]);
    const bounce = out.find((e) => e.type === 'ricochet');
    expect(bounce).toBeDefined();
    const shot = sim.projectiles.find((p) => p.extra === 'ricochet')!;
    expect(shot.full).toBeCloseTo(1000 * 0.3);
    expect(bounce).toMatchObject({ type: 'ricochet', projId: shot.id, fromD: 10, fromX: 0 });
    expect(nearOne.alive).toBe(false);
    expect(farOne.alive).toBe(true);
    expect(hits(out, 1).every((h) => h.projId === shot.id)).toBe(true);
  });

  it('ricochet: 반경 15 + 5 × ricochet m 밖이면 튕기지 않는다', () => {
    const { out } = runSim(mkStats({ ricochet: 1 }), [mk(10, 0, 1e9), mk(31, 0, 50)]);
    expect(out.some((e) => e.type === 'ricochet')).toBe(false);
    const wider = runSim(mkStats({ ricochet: 2 }), [mk(10, 0, 1e9), mk(31, 0, 50)]);
    expect(wider.out.some((e) => e.type === 'ricochet')).toBe(true);
  });

  it('ricochet: 결계에 막히면 튕기지 않고, 살아 있는 결계 너머로도 튕기지 않는다', () => {
    const barrier = () => mk(10, 0, 1e9, { type: 'barrier', blocksRoad: true, key: 'ward:1' });
    const behind = mk(20, 0, 50);
    const { out } = runSim(mkStats({ ricochet: 1 }), [barrier(), behind]);
    expect(out.some((e) => e.type === 'ricochet')).toBe(false);
    expect(behind.alive).toBe(true);
    // 고블린 벽에 막힌 뒤에도 앞의 결계(15m) 너머 고블린(20m)은 고르지 않는다
    const far = mk(20, 0, 50);
    const walled = runSim(mkStats({ ricochet: 1 }), [mk(8, 0, 1e9), { ...barrier(), d: 15 }, far]);
    expect(walled.out.some((e) => e.type === 'ricochet')).toBe(false);
    expect(far.alive).toBe(true);
  });

  it('ricochet: 맞힐 수 없는 보호 대상(포털)은 표적으로 고르지 않는다', () => {
    const portal = mk(14, 0, 10, { type: 'portal', key: 'landmark:gate' });
    const goblin = mk(22, 3, 50);
    const { sim } = runSim(mkStats({ ricochet: 1 }), [mk(10, 0, 1e9), portal, goblin]);
    const shot = sim.projectiles.find((p) => p.extra === 'ricochet');
    expect(shot).toBeDefined();
    expect(shot!.spread).toBeCloseTo(3 / 12);
    expect(portal.hp).toBe(10);
    expect(goblin.alive).toBe(false);
  });

  it('bossPin은 판을 붙잡지 않는다: 화살이 다 끝나면 남은 지속 피해를 한 번에 넣고 끝난다', () => {
    const boss = mk(10, 0, 1e9, { boss: true });
    const sim = new RunSim(data, mkStats({ bossPin: 2 }), ids([boss]), launch());
    const out: SimEvent[] = [];
    let steps = 0;
    while (!sim.finished && steps < 300) { out.push(...sim.step(1 / 30)); steps++; }
    const dealt = hits(out, 0)[0].damage;
    expect(steps).toBeLessThan(10);
    expect(1e9 - boss.hp).toBeCloseTo(dealt * 1.5, 0);
  });

  it('ricochet 화살은 다시 튕기지 않음', () => {
    const { out } = runSim(mkStats({ ricochet: 3 }), [mk(10, 0, 1e9), mk(20, 0, 1e9), mk(25, 0, 50)]);
    expect(out.filter((e) => e.type === 'ricochet')).toHaveLength(1);
    const stats = mkStats({ ricochet: 3 });
    const p = { ...arrow(stats), extra: 'ricochet' as const, d: 10 };
    expect(ricochetFrom(p, ids([mk(20, 0, 10)]), stats, () => 5)).toBeNull();
  });

  it('multi 모드(합쳐지기 전) 보조 화살엔 Pierce 효과 없음, 합쳐지면 있음', () => {
    const effects = { smallKeep: 0.5, critBurst: 2, firstCrit: true, afterimage: 0.3, ricochet: 1 } as const;
    const side = (merged: boolean) => {
      const stats = mkStats({ ...effects, mode: 'multi', merged });
      const main = createProjectile(1, 'archer', launch(), stats, b, 0);
      const [p] = spawnVolley(main, stats, () => 2);
      p.spread = 0;
      const run = new ArcherRun(() => 3);
      const ms = ids([mk(10, 0, 10), mk(10, 1.8, 1e9), mk(10, 0, 1e9), mk(20, 5, 10)]);
      const out: SimEvent[] = [];
      let bounce: Projectile | null = null;
      for (let i = 0; i < 5 && p.alive; i++) bounce ??= stepProjectile(p, ms, stats, b, 1 / 30, 0, out, undefined, undefined, run);
      return { out, run, bounce };
    };
    const solo = side(false);
    expect(solo.out.some((e) => e.type === 'explode')).toBe(false);
    expect(solo.run.pending).toBe(false);
    expect(solo.bounce).toBeNull();
    // 공통 줄기(Straight Feathers)의 첫 치명타는 보조 화살도 받는다
    expect(hits(solo.out, 0)[0].critical).toBe(true);
    const merged = side(true);
    expect(merged.out.some((e) => e.type === 'explode')).toBe(true);
    expect(merged.run.pending).toBe(true);
    expect(merged.bounce?.extra).toBe('ricochet');
  });

  it('multi 모드 보조 화살은 smallKeep을 받지 않는다', () => {
    const spend = (smallKeep: number) => {
      const stats = mkStats({ smallKeep, mode: 'multi' });
      const main = createProjectile(1, 'archer', launch(), stats, b, 0);
      const [p] = spawnVolley(main, stats, () => 2);
      p.spread = 0;
      const before = p.power;
      stepProjectile(p, ids([mk(10, 0, 10)]), stats, b, 1 / 30, 0, [], undefined, undefined, new ArcherRun(() => 3));
      return before - p.power;
    };
    expect(spend(0.5)).toBeCloseTo(spend(0));
  });
});
