import { describe, expect, it, vi } from 'vitest';
import { Group } from 'three';
import { RaidCombat, raidShot } from '../../src/render/raid-combat';
import { GAME_DATA } from '../../src/sim/data';
import { newProgress } from '../../src/sim/progress';
import { computeStats } from '../../src/sim/stats';
import { priestZone, RaidSim } from '../../src/sim/raid';
import type { Projectile } from '../../src/sim/types';

const put = vi.hoisted(() => vi.fn());
vi.mock('../../src/render/raid-item-fx', () => ({
  RaidItemFx: class {
    put = put;
    remaining = 512;
    flush() {}
  },
}));

function scene() {
  put.mockClear();
  const play = vi.fn();
  const fx = new RaidCombat(new Group(), { play, sustain: vi.fn() });
  fx.start(0);
  const stats = computeStats(newProgress(), GAME_DATA);
  const sim = new RaidSim(GAME_DATA, 0, 1, null, undefined, undefined, { count: 12, map: 'pine_fork', bearing: 0 });
  const draw = (dt = .016, alpha = 1) => fx.update(dt, sim, stats, GAME_DATA, true, alpha);
  const tiles = (kind: string) => put.mock.calls.filter(c => c[0] === kind);
  return { fx, stats, sim, draw, tiles, play };
}

const arrow = (): Projectile => ({
  id: 1, cls: 'archer', ox: 0, oy: 0, bearing: 0, d: 8, x: 0, alive: true,
  power: 10, skipUntilD: 0, h0: 1, slope: 0, endD: 0, endReason: null, blast: 0,
});

describe('습격 전투 연출', () => {
  it('화살을 보간하고 벽에 닿으면 두 구간을 분리한다', () => {
    const { fx, stats, draw, tiles } = scene();
    const p = arrow();
    fx.trace(p, stats);
    draw(.016, .5);
    expect(tiles('spark')[0].slice(1, 3)).toEqual([0, 4]);
    put.mockClear();
    fx.trace({ ...p, oy: 10, bearing: Math.PI / 2, d: 6, alive: false }, stats);
    draw();
    const rays = tiles('ray');
    expect(rays).toHaveLength(2);
    expect(rays[0].slice(1, 3)).toEqual([3, 10]);
    expect(rays[1].slice(1, 3)).toEqual([0, 5]);
    expect(rays[0][6]).toBeCloseTo(Math.PI / 2);
    expect(rays[1][6]).toBeCloseTo(0);
  });

  it('한 박자에 끝난 검기와 화염도 남기고 다음 습격 전에 지운다', () => {
    const { fx, stats, draw, tiles } = scene();
    fx.trace({ ...arrow(), cls: 'sword', alive: false }, stats);
    fx.trace({ ...arrow(), cls: 'mage', id: 2, alive: false }, stats);
    expect(raidShot({ ...arrow(), extra: 'moon' })).toBe(false);
    expect(raidShot({ ...arrow(), cls: 'union' })).toBe(false);
    draw();
    expect(tiles('blade').length).toBeGreaterThan(0);
    expect(tiles('flame').length).toBeGreaterThan(0);
    fx.stop();
    fx.start(0);
    put.mockClear();
    draw();
    expect(tiles('blade')).toHaveLength(0);
    expect(tiles('flame')).toHaveLength(0);
  });

  it('폭발 자국과 동시 처치음은 묶고 시간이 지나면 사라진다', () => {
    const { fx, draw, tiles, play } = scene();
    fx.blast(2, 8, 5, true);
    fx.blast(3, 9, 5, true);
    fx.fall(10, -10, 5);
    fx.fall(120, 20, 3);
    draw(.4);
    expect(tiles('crater')).toHaveLength(1);
    expect(tiles('tracer')).toHaveLength(7);
    expect(play.mock.calls.map(c => c[0])).toEqual(['blast', 'raidBreak']);
    expect(play.mock.calls[1][3]).toBeGreaterThan(0);
    put.mockClear();
    draw(3.3);
    expect(tiles('tracer')).toHaveLength(0);
    expect(tiles('crater')).toHaveLength(1);
    put.mockClear();
    draw();
    expect(tiles('crater')).toHaveLength(0);
  });

  it('성직자의 축복은 감속 범위 안에 있는 적만 표시하고 체력을 건드리지 않는다', () => {
    const { stats, sim, draw, tiles, play } = scene();
    stats.active = ['sword', 'priest'];
    stats.main = 'sword';
    const at = sim.positionOf('priest'), { radius } = priestZone(stats, GAME_DATA);
    for (const m of sim.monsters) Object.assign(m, { wx: at.x + radius + 1, wy: at.y, queued: false });
    vi.spyOn(sim, 'raidersAt').mockReturnValue(9);
    draw(.1);
    expect(tiles('orb')).toHaveLength(0);
    const target = sim.monsters[0];
    target.wx = at.x + radius / 2;
    const before = { ...target };
    draw(.24);  // 다음 밀집도 검사까지 0.23초
    draw();
    expect(play).toHaveBeenCalledWith('raidHalo', expect.any(Number), 1, expect.any(Number));
    expect(tiles('orb').length).toBeGreaterThan(0);
    expect(target).toEqual(before);
  });
});
