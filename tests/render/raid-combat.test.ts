import { describe, expect, it, vi } from 'vitest';
import { Group, Texture, TextureLoader } from 'three';
import { FloodView } from '../../src/render/flood-view';
import { RaidCombat, raidShot } from '../../src/render/raid-combat';
import { RaidItemsView } from '../../src/render/raid-items';
import { MUZZLE } from '../../src/render/raid-gear';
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
const shots = vi.hoisted(() => ({ put: vi.fn(), snap: vi.fn(), grow: vi.fn() }));
vi.mock('../../src/render/raid-shots', () => ({
  RaidShots: class {
    put = shots.put;
    snap = shots.snap;
    grow = shots.grow;
    flush() {}
  },
}));
/** 그린 공격 한 발: put(cls, x, y, tx, ty, size, fade, length, seed) */
const drawn = (cls: string) => shots.put.mock.calls.filter(c => c[0] === cls).map(([, x, y, tx, ty, size, fade, length]) => ({ x, y, tx, ty, size, fade, length }));
const clear = () => { put.mockClear(); shots.put.mockClear(); shots.snap.mockClear(); };

function scene() {
  clear();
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
  it('작아진 포구에서 같은 비율의 베개탄이 출발하고 원래 표적에 섬광이 터진다', () => {
    const { sim, tiles } = scene();
    const origin = new Group();
    const gear = new RaidItemsView({ origin });
    gear.place('pillow', { x: 0, y: 0, facing: 0 });
    const scale = origin.children[0].children[0].children[0].scale.x;
    expect(scale).toBeCloseTo(3.2 * .65);
    gear.onEvent({ type: 'item', item: 'pillow', act: 'shot', x: 0, y: 0, tx: 0, ty: 32, t: 1 }, 0);
    gear.update(.016, true, 0, sim);
    const shot = tiles('pillow')[0];
    expect(shot[2]).toBeCloseTo(MUZZLE.offset * scale);
    expect(shot[3]).toBeCloseTo(MUZZLE.height * scale + .05);
    expect(shot[4]).toBeCloseTo(6.2 * .65);
    expect(shot[5]).toBeCloseTo(5.4 * .65);
    expect(tiles('flash')[0][2]).toBeCloseTo(shot[2]);
    put.mockClear();
    gear.onEvent({ type: 'item', item: 'pillow', act: 'blast', x: 0, y: 32, radius: 5 }, 1);
    gear.update(.016, true, 1, sim);
    expect(tiles('pillow')).toHaveLength(0);
    expect(tiles('flash')[0].slice(1, 3)).toEqual([0, 32]);
  });

  it('실제 피해를 한 번만 표시하고 대기 중이거나 집에 들어간 적은 제외한다', () => {
    const { sim } = scene();
    const hit = vi.fn();
    const loader = vi.spyOn(TextureLoader.prototype, 'load').mockReturnValue(new Texture());
    const grid = sim.terrain.flood;
    const targets = sim.monsters.slice(0, 4).map(m => ({ ...m, hp: 10, alive: true, queued: false }));
    const view = new FloodView(targets, grid, hit);
    loader.mockRestore();
    view.update(.016, 720);
    expect(hit).not.toHaveBeenCalled();
    targets[0].hp = 5;
    Object.assign(targets[1], { hp: 0, alive: false });
    Object.assign(targets[2], { hp: 5, alive: false });
    Object.assign(targets[3], { hp: 5, queued: true });
    grid.tick++;
    view.update(.016, 720);
    grid.tick++;
    view.update(.2, 720);
    expect(hit.mock.calls.map(c => c[0])).toEqual(targets.slice(0, 2));
    view.dispose();
  });

  it('가까운 피격을 묶고 처치한 자리에만 핏자국을 잠시 남긴다', () => {
    const { fx, sim, draw, tiles } = scene();
    const target = { ...sim.monsters[0], wx: 0, wy: 0, alive: true };
    fx.wound(target);
    fx.wound({ ...target, wx: 1, alive: false });
    fx.wound({ ...target, wx: 10 });
    draw(.12);
    expect(tiles('flash')).toHaveLength(2);
    expect(tiles('spray')).toHaveLength(2);
    put.mockClear();
    draw(.2);
    expect(tiles('flash')).toHaveLength(0);
    expect(tiles('spray')).toHaveLength(2);
    put.mockClear();
    draw(2);
    expect(tiles('spray')).toHaveLength(0);
    expect(tiles('stain').map(c => c[1])).toEqual([0]);
    put.mockClear();
    draw();
    expect(tiles('stain')).toHaveLength(0);
  });

  it('대량 처치 시 새로 튀는 효과를 한 프레임에 네 곳으로 제한한다', () => {
    const { fx, sim, draw, tiles } = scene();
    for (let i = 0; i < 1000; i++) fx.wound({ ...sim.monsters[0], wx: i * 5, wy: 0, alive: false });
    draw();
    expect(tiles('spray')).toHaveLength(4);
  });

  it('먼 표적까지 날아가는 동안 활에서 빛이 떨어지고 다음 발과 겹치지 않는다', () => {
    const { fx, stats, draw } = scene();
    stats.flightSpeed = 60;
    const shot = arrow();
    // 1초 전에 쏜 화살이 아직 비행 중일 때 두 번째 화살을 쏜다.
    fx.trace({ ...shot, d: 63 }, stats);
    fx.trace({ ...shot, id: 2, d: 3 }, stats);
    draw();
    expect(drawn('archer').map(({ ty, length }) => [ty - length, ty])).toEqual([[0, 3], [51, 63]]);
  });

  it('배치된 궁수의 짧은 재장전에도 잔광 길이를 제한하고 착탄 뒤 지운다', () => {
    const { fx, stats, draw } = scene();
    stats.main = 'archer';
    stats.haste = { archer: GAME_DATA.balance.raid.companionInterval * stats.house.tower / .4 };
    stats.flightSpeed = 60;
    fx.trace({ ...arrow(), d: 70, alive: false }, stats);
    draw(.06);
    expect(drawn('archer')[0].length).toBeCloseTo(8.4);
    draw(.06);
    expect(drawn('archer')[1].length).toBeCloseTo(4.2);
    clear();
    draw();
    expect(drawn('archer')).toHaveLength(0);
  });

  it('첫 박자에 벽을 맞힌 화살도 반사점에서 한 번만 빛과 소리를 낸다', () => {
    const { fx, stats, draw, play } = scene();
    const reflected = { ...arrow(), bounces: 1, d: 0, ox: 4, oy: 6, bearing: 1 };
    fx.trace(reflected, stats);
    draw(.2);
    expect(shots.snap.mock.calls.map(c => c.slice(0, 2))).toEqual([[4, 6]]);
    clear();
    fx.trace({ ...reflected, d: 4 }, stats);
    draw();
    expect(shots.snap).not.toHaveBeenCalled();
    expect(play).toHaveBeenCalledTimes(1);
  });

  it('화살을 보간하고 벽에 닿으면 두 구간을 분리한다', () => {
    const { fx, stats, draw } = scene();
    const p = arrow();
    fx.trace(p, stats);
    draw(.016, .5);
    expect(drawn('archer')).toMatchObject([{ tx: 0, ty: 4 }]);
    clear();
    fx.trace({ ...p, oy: 10, bearing: Math.PI / 2, d: 6, alive: false }, stats);
    draw();
    expect(drawn('archer')).toMatchObject([{ x: 0, y: 10, tx: 6, ty: 10 }, { x: 0, y: 0, tx: 0, ty: 10 }]);
    // 활, 벽에 부딪힌 자리, 마지막 자리에서 불꽃이 튄다
    expect(shots.snap.mock.calls.map(c => c.slice(0, 2))).toContainEqual([6, 10]);
  });

  it('한 박자에 끝난 검기와 화염도 남기고 다음 습격 전에 지운다', () => {
    const { fx, stats, draw } = scene();
    fx.trace({ ...arrow(), cls: 'sword', alive: false }, stats);
    fx.trace({ ...arrow(), cls: 'mage', id: 2, alive: false }, stats);
    expect(raidShot({ ...arrow(), extra: 'moon' })).toBe(false);
    expect(raidShot({ ...arrow(), cls: 'union' })).toBe(false);
    draw();
    expect(drawn('sword')).toHaveLength(1);
    expect(drawn('mage')).toHaveLength(1);
    fx.stop();
    fx.start(0);
    clear();
    draw();
    expect(shots.put).not.toHaveBeenCalled();
  });

  it('범위 노드를 찍을수록 습격의 공격도 넓게 그리되 화면을 덮지 않는다', () => {
    const { fx, stats, draw } = scene();
    const size = (cls: 'sword' | 'archer' | 'mage', width: number) => {
      clear();
      fx.start(0);
      fx.trace({ ...arrow(), cls, width }, stats);
      draw();
      return drawn(cls)[0].size;
    };
    for (const cls of ['sword', 'archer', 'mage'] as const) {
      expect(size(cls, 3)).toBeGreaterThan(size(cls, .5));
      expect(size(cls, 200)).toBeLessThanOrEqual(15);
    }
  });

  it('노드로 자란 만큼을 습격의 공격에 전한다', () => {
    const { fx } = scene();
    const grown = { reach: .4, force: .7, stage: 1, spirit: 0 } as const;
    fx.start(0, { sword: grown });
    expect(shots.grow).toHaveBeenLastCalledWith({ sword: grown });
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
