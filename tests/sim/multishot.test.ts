import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { createProjectile, stepProjectile } from '../../src/sim/projectiles';
import { RunSim, shotCorridorHalf } from '../../src/sim/run';
import { ARCHER_DEFAULTS } from '../../src/sim/stats';
import { VOLLEY_MAX_OFFSET, focusMult, homedSpread, homingTurn, spawnVolley, volleyLanes } from '../../src/sim/archer';
import type { Launch, Monster, PartyStats, Projectile, RelicStats, SimEvent } from '../../src/sim/types';

const data = GAME_DATA;
const b = data.balance;
const TAN12 = Math.tan((12 * Math.PI) / 180);

function mkStats(archer: Partial<PartyStats['archer']> = {}, over: Partial<PartyStats> = {}): PartyStats {
  return {
    active: ['sword', 'archer'], main: 'archer', chargeTime: 1.5, sway: 0, flightSpeed: 600, goldMult: 1, autoFire: false,
    sword: { power: 30, halfWidth: 2.5, keep: 0 },
    archer: { ...ARCHER_DEFAULTS, power: 1000, halfWidth: 0.5, pierceKeep: 0.5, mode: 'multi', ...archer },
    mage: { power: 50, halfWidth: 2, radius: 4, cost: 6 },
    priest: { power: 100, halfWidth: 3 },
    union: { power: 1, cooldownMult: 1 },
    house: { hp: 1, fence: 0, spikes: 0, rest: 1, tidy: 1, tower: 1 },
    ...over,
  };
}
const noRelic: RelicStats = {
  moons: 0, split: 0, flame: 0, judgment: 0, echo: 0, lightning: 0, pull: 0, eruption: 0, element: 0, haste: 0, quake: 0, freeze: 0,
  giant: 0, reset: 0, breath: 0, knights: 0, critChance: 0, critDamage: 0, boostFull: 0, boostAuto: 0, boostSun: 0,
  greed: 0, costMult: 1, bossMult: 1, reachPower: 0, yardIncome: 0,
};
let nextMonster = 0;
function mk(d: number, x: number, hp: number, over: Partial<Monster> = {}): Monster {
  const id = nextMonster++;
  return {
    id, key: `t${id}`, type: 'goblin', d, x, wx: 0, wy: 0, hp, maxHp: hp, gold: 1, radius: 0.5, height: 2,
    demonic: false, blocksRoad: false, alive: true, burned: false, ...over,
  };
}
const launch = (over: Partial<Launch> = {}): Launch => ({ ox: 0, oy: 0, bearing: 0, chargeRatio: 1, pitch: 0, ...over });
function run(stats: PartyStats, monsters: Monster[], steps = 30, l = launch()) {
  monsters.forEach((m, i) => { m.id = i; });
  const sim = new RunSim(data, stats, monsters, l);
  const out: SimEvent[] = [];
  for (let i = 0; i < steps && !sim.finished; i++) out.push(...sim.step(1 / 30));
  return { sim, out };
}
/** 보조 화살 한 발이 d에서 지나가는 자리 */
const sideX = (d: number) => TAN12 * d;

describe('Multishot', () => {
  it('volleyLanes(3, 12)은 [-tan12°, 0, tan12°]', () => {
    const lanes = volleyLanes(3, 12);
    expect(lanes).toHaveLength(3);
    expect(lanes[0]).toBeCloseTo(-TAN12);
    expect(lanes[1]).toBe(0);
    expect(lanes[2]).toBeCloseTo(TAN12);
    // 짝수: 가운데 0을 두고 한쪽에 하나 더
    const four = volleyLanes(4, 12);
    expect(four).toHaveLength(4);
    expect(four).toContain(0);
    expect([...four].sort((x, y) => x - y)).toEqual(four);
    expect(Math.max(...four.map(Math.abs))).toBeCloseTo(TAN12);
  });

  it('multi 모드 발사는 화살 3발, 주 화살 하나만 launch 이벤트와 유물 launch를 받는다', () => {
    const stats = mkStats({}, { relic: { ...noRelic, echo: 1, giant: 1 } });
    const { sim, out } = run(stats, [], 1);
    const arrows = sim.projectiles.filter((p) => p.extra !== 'echo');
    expect(arrows).toHaveLength(3);
    expect(arrows.filter((p) => p.extra === 'volley')).toHaveLength(2);
    const main = arrows.find((p) => !p.extra)!;
    expect(out.filter((e) => e.type === 'launch')).toEqual([{ type: 'launch', cls: 'archer', projId: main.id }]);
    expect(main.giant).toBeDefined();
    expect(arrows.filter((p) => p.extra === 'volley').every((p) => p.giant === undefined)).toBe(true);
    // 메아리도 주 화살에서 한 번만
    for (let i = 0; i < 10; i++) sim.step(1 / 30);
    expect(sim.projectiles.filter((p) => p.extra === 'echo')).toHaveLength(1);
  });

  it('보조 화살은 포털을 맞히지 않는다(풀차지 수동 발사여도)', () => {
    const portal = mk(40, sideX(40), 10, { type: 'portal', key: 'landmark:gate' });
    const goblin = mk(40, -sideX(40), 10);
    run(mkStats(), [portal, goblin]);
    expect(goblin.alive).toBe(false);
    expect(portal.hp).toBe(10);
    // 가운데 화살은 그대로 포털을 맞힌다
    const center = mk(40, 0, 10, { type: 'portal', key: 'landmark:gate' });
    run(mkStats(), [center]);
    expect(center.alive).toBe(false);
  });

  it('hydra_bow 유물이 있어도 분열은 가운데 화살에서만 일어난다', () => {
    const relic = { ...noRelic, split: 0.38 };
    const side = [mk(40, sideX(40), 1e9), mk(42, sideX(40) + 3, 1e9)];
    const sideRun = run(mkStats({}, { relic }), side);
    expect(sideRun.out.some((e) => e.type === 'hit')).toBe(true);
    expect(sideRun.out.some((e) => e.type === 'relic' && e.kind === 'split')).toBe(false);
    const center = [mk(40, 0, 1e9), mk(42, 3, 1e9)];
    const centerRun = run(mkStats({}, { relic }), center);
    expect(centerRun.out.some((e) => e.type === 'relic' && e.kind === 'split')).toBe(true);
  });

  it('보조 화살 한 발 힘 = 주 화살 × 0.45(Sharp Volley 0)', () => {
    const stats = mkStats();
    const main = createProjectile(1, 'archer', launch(), stats, b, 0);
    const full = main.full!;
    let id = 10;
    const side = spawnVolley(main, stats, () => id++);
    expect(side).toHaveLength(2);
    for (const p of side) {
      expect(p.extra).toBe('volley');
      expect(p.visualId).toBeUndefined();
      expect(p.power).toBeCloseTo(full * 0.45);
      expect(p.full).toBeCloseTo(full * 0.45);
    }
    expect(side.map((p) => p.spread)).toEqual([volleyLanes(3, 12)[0], volleyLanes(3, 12)[2]]);
    // 가운데 화살도 Sharp Volley 10 전에는 같은 화살, 10이면 원래 힘 그대로
    expect(main.power).toBeCloseTo(full * 0.45);
    const heavy = mkStats({ heavyCenter: true });
    const strong = createProjectile(1, 'archer', launch(), heavy, b, 0);
    spawnVolley(strong, heavy, () => id++);
    expect(strong.power).toBeCloseTo(full);
    expect(strong.light).toBeUndefined();
  });

  it('unmerged volley arrows use the trunk width and keep, not Zigzag Flight or Pointy Tip', () => {
    const trunk = { halfWidth: 0.5, pierceKeep: 0.1, ease: 1 };
    const volleyArrow = (merged: boolean) => {
      const stats = mkStats({ merged, halfWidth: 3.3, pierceKeep: 0.6, trunk });
      const main = createProjectile(1, 'archer', launch(), stats, b, 0);
      const [p] = spawnVolley(main, stats, () => 2);
      p.spread = 0;
      return { p, stats };
    };
    // 옆으로 2m: 가벼운 화살(반폭 0.5 + 몸 0.5)은 지나치고, 합쳐진 뒤(반폭 3.3)에는 맞힌다
    for (const merged of [false, true]) {
      const { p, stats } = volleyArrow(merged);
      const out: SimEvent[] = [];
      stepProjectile(p, [mk(10, 2, 10)], stats, b, 1 / 30, 0, out);
      expect(out.some((e) => e.type === 'hit')).toBe(merged);
    }
    const { p, stats } = volleyArrow(false);
    const before = p.power;
    stepProjectile(p, [mk(10, 0, 10)], stats, b, 1 / 30, 0, []);
    expect(before - p.power).toBeCloseTo(10 * (1 - 0.1) * 2);
    // 가운데 무거운 화살(가볍지 않음)은 그대로
    const heavy = mkStats({ halfWidth: 3.3, pierceKeep: 0.6, trunk, heavyCenter: true, mode: 'pierce' });
    const h = createProjectile(1, 'archer', launch(), heavy, b, 0);
    const hb = h.power;
    stepProjectile(h, [mk(10, 0, 10)], heavy, b, 1 / 30, 0, []);
    expect(hb - h.power).toBeCloseTo(10 * (1 - 0.6));
  });

  it('보조 화살 관통 비용은 2배, 합쳐진 뒤에는 1배', () => {
    const cost = (merged: boolean) => {
      const stats = mkStats({ merged });
      const main = createProjectile(1, 'archer', launch(), stats, b, 0);
      const [p] = spawnVolley(main, stats, () => 2);
      p.spread = 0;
      const before = p.power;
      stepProjectile(p, [mk(10, 0, 10)], stats, b, 1 / 30, 0, []);
      return before - p.power;
    };
    expect(cost(false)).toBeCloseTo(10);   // 10 × (1 - 0.5) × 2
    expect(cost(true)).toBeCloseTo(5);
  });

  it('Focus Fire 5: 같은 몬스터를 세 번째로 맞힌 화살은 피해 ×1.8', () => {
    expect(focusMult(2, mkStats({ focus: 0.4 }))).toBeCloseTo(1.8);
    const stats = mkStats({ focus: 0.4, heavyCenter: true });
    const target = mk(10, 0, 1e9);
    const hits = new Map<number, number>();
    const damages: number[] = [];
    for (let i = 0; i < 3; i++) {
      const p = createProjectile(i + 1, 'archer', launch(), stats, b, 0);
      p.power = p.full = 100;
      const out: SimEvent[] = [];
      stepProjectile(p, [target], stats, b, 1 / 30, 0, out, undefined, hits);
      const hit = out.find((e) => e.type === 'hit');
      damages.push(hit?.type === 'hit' ? hit.damage : 0);
    }
    expect(damages[0]).toBeCloseTo(100);
    expect(damages[1]).toBeCloseTo(140);
    expect(damages[2]).toBeCloseTo(180);
    expect(hits.get(target.id)).toBe(3);
  });

  it('Homing 5: 앞 6m 안 몬스터 쪽으로 spread가 줄어든다', () => {
    const stats = mkStats({ homing: 0.2 });
    const p = { d: 10, x: 0, lane: 0, spread: 0.3, steer: 0, extra: 'volley' } as Projectile;
    expect(homingTurn(p, [mk(14, 0, 10)], stats)).toBeCloseTo(-0.2);
    expect(homingTurn(p, [mk(14, 1.6, 10)], stats)).toBeCloseTo(0.4 - 0.3);
    expect(homingTurn(p, [mk(30, 0, 10)], stats)).toBe(0);   // 6m 밖
    expect(homingTurn(p, [mk(14, 0, 10, { alive: false })], stats)).toBe(0);

    const monsters = Array.from({ length: 40 }, (_, i) => mk(8 + i * 2, 0, 1e9));
    const { sim } = run(mkStats({ homing: 0.2 }), monsters, 3);
    const side = sim.projectiles.filter((s) => s.extra === 'volley');
    expect(side.every((s) => Math.abs(s.spread!) < TAN12)).toBe(true);
  });

  it('Homing은 이미 지나친(passed) 몬스터 쪽으로 돌지 않는다', () => {
    const stats = mkStats({ homing: 0.2 });
    const target = mk(14, 1, 10);
    const p = { d: 10, x: 0, lane: 0, spread: 0, steer: 0, extra: 'volley', passed: new Set([target.id]) } as Projectile;
    expect(homingTurn(p, [target], stats)).toBe(0);
  });

  it('유도 뒤 기울기는 ±tan(fanDeg)를 넘지 않는다', () => {
    const stats = mkStats({ homing: 0.5 });
    // 바깥 화살(tan12°)이 더 바깥 몬스터 쪽으로 끌려도 부채꼴 끝에 멈춘다
    const p = { d: 10, x: 0, lane: 0, spread: TAN12, steer: 0, extra: 'volley' } as Projectile;
    expect(homedSpread(p, [mk(12, 3, 10)], stats)).toBeCloseTo(TAN12);
    const q = { ...p, spread: -TAN12 };
    expect(homedSpread(q, [mk(12, -3, 10)], stats)).toBeCloseTo(-TAN12);
    // 안쪽으로는 돈다
    expect(homedSpread(p, [mk(12, 0, 10)], stats)).toBeCloseTo(0);
  });

  it('Focus Fire: Multishot 판에서는 같은 몬스터를 맞힌 다음 화살이 세지고, Pierce 판에서는 아니다', () => {
    const damages = (mode: 'multi' | 'pierce') => {
      const big = mk(10, 0, 1e12, { radius: 10 });
      const { out } = run(mkStats({ mode, focus: 0.5 }), [big], 5);
      return out.flatMap((e) => (e.type === 'hit' && e.monsterId === big.id ? [e.damage] : []));
    };
    const multi = damages('multi');
    expect(multi).toHaveLength(3);
    expect(multi[1] / multi[0]).toBeCloseTo(1.5);
    expect(multi[2] / multi[0]).toBeCloseTo(2);
    const pierce = damages('pierce');
    expect(pierce).toHaveLength(1);
    expect(pierce[0]).toBeCloseTo(mkStats().archer.power);
  });

  it('pierce 모드에서는 화살 1발', () => {
    const { sim } = run(mkStats({ mode: 'pierce' }), [], 1);
    expect(sim.projectiles).toHaveLength(1);
    expect(sim.projectiles[0].power).toBeCloseTo(sim.projectiles[0].full!);
  });

  it('보조 화살은 1000m를 날아도 발사선에서 60m + 조향 한계 밖으로 벌어지지 않는다', () => {
    const stats = mkStats({ fanDeg: 30 });
    const main = createProjectile(1, 'archer', launch(), stats, b, 0);
    const [p] = spawnVolley(main, stats, () => 2);
    p.steer = -0.5;   // 조향까지 같은 쪽으로
    let widest = 0;
    while (p.alive && p.d < 1000) {
      stepProjectile(p, [], stats, b, 1 / 30, 0, []);
      widest = Math.max(widest, Math.abs(p.lane ?? 0));
    }
    expect(p.d).toBeGreaterThanOrEqual(1000);
    expect(widest).toBeLessThanOrEqual(VOLLEY_MAX_OFFSET + b.steer.limit + 1e-9);
    expect(widest).toBeCloseTo(VOLLEY_MAX_OFFSET + b.steer.limit);
  });

  // 지시는 '100m 미만'이었지만 조향 한계 45m + 60m + 반폭 + 몸집 = 106.5m라 그 식으로는 불가능하다: 식 그대로 고정한다.
  it('Multishot이면 불러오는 폭이 60m 더 넓어지고, 부채꼴을 다 벌려도 조향 한계 + 60m + 반폭 + 몸집에 그친다', () => {
    const pierce = shotCorridorHalf(data, mkStats({ mode: 'pierce' }), []);
    const multi = shotCorridorHalf(data, mkStats(), []);
    expect(multi).toBeGreaterThanOrEqual(b.steer.limit + VOLLEY_MAX_OFFSET);
    expect(multi).toBeGreaterThan(pierce);
    const maxed = shotCorridorHalf(data, mkStats({ fanDeg: 12 + 3 * 5, arrows: 8 }), []);
    expect(maxed).toBe(multi);   // 부채꼴 각도와 상관없다
    expect(maxed).toBeLessThan(b.steer.limit + VOLLEY_MAX_OFFSET + 10);
  });
});

describe('companion archer', () => {
  it('a companion archer shot ignores the hero archer type: one plain arrow, no ricochet or bonus effects', () => {
    const stats = mkStats({ mode: 'multi', ricochet: 3, homing: 0.5, speed: 1.2, afterimage: 0.3, bossPin: 2 });
    const wall = mk(10, 0, 1e9), side = mk(20, 6, 50);
    const { sim, out } = run(stats, [wall, side], 120, launch({ auto: true, companion: true }));
    expect(sim.projectiles).toHaveLength(1);
    expect(sim.projectiles[0].extra).toBeUndefined();
    expect(sim.projectiles[0].light).toBeFalsy();
    expect(out.some((e) => e.type === 'ricochet' || e.type === 'pin')).toBe(false);
    expect(out.filter((e) => e.type === 'launch')).toHaveLength(1);
  });

  it('the same shot from the hero (yard auto-fire) still fires the volley', () => {
    const { sim } = run(mkStats({ mode: 'multi' }), [mk(50, 0, 10)], 2, launch({ auto: true }));
    expect(sim.projectiles.filter((p) => p.extra === 'volley')).toHaveLength(2);
  });

  it('a companion archer flies at plain speed even with New String Lv5', () => {
    const go = (companion: boolean) => {
      const { sim } = run(mkStats({ mode: 'pierce', speed: 1.2 }, { flightSpeed: 100 }), [], 3, launch({ auto: true, companion }));
      return sim.projectiles[0].d;
    };
    expect(go(false) / go(true)).toBeCloseTo(1.2);
  });
});
