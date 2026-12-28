import { describe, expect, it } from 'vitest';
import { GAME_DATA as data } from '../../src/sim/data';
import { newProgress } from '../../src/sim/progress';
import { grenadePower, priestZone } from '../../src/sim/raid';
import { computeStats } from '../../src/sim/stats';
import { YardGrenades } from '../../src/sim/yard-grenades';
import { YardTurrets } from '../../src/sim/yard-turrets';
import { YardVisitors } from '../../src/sim/yard-visitors';

const spec = data.balance.raid.grenade!, near = data.balance.visitors.near;
const at = { wx: 0, wy: 10 };

function setup(...points: [number, number][]) {
  const p = newProgress(), yard = new YardVisitors(data);
  p.levels.priest_unlock = 1;
  const stats = computeStats(p, data), grenades = new YardGrenades(data);
  yard.guests.forEach((g, i) => {
    g.monster.alive = i < points.length;
    if (!g.monster.alive) return;
    const [wx, wy] = points[i];
    Object.assign(g.monster, { wx, wy, hp: 100, maxHp: 100, gold: 10 });
    Object.assign(g, { pose: 'wait', speed: 0, leaving: false, range: Math.hypot(wx, wy), angle: Math.atan2(wx, wy) });
  });
  return { p, yard, stats, grenades, guests: yard.guests };
}

describe('마당 성직자의 유탄', () => {
  it('직접 조작 중이거나 성직자가 없으면 쏘지 않는다. 집 밖과 퇴각 중인 적도 제외한다', () => {
    const { grenades, stats, yard, guests } = setup([0, near + .1], [0, 25], [0, 13]);
    expect(grenades.step(3, yard, stats)).toEqual([]);
    expect(grenades.step(3, yard, computeStats(newProgress(), data), at)).toEqual([]);
    guests[1].leaving = true;
    expect(grenades.step(3, yard, stats, at)).toEqual([]);
  });

  it('가까운 한 마리보다 밀집한 무리를 우선하고 이동을 예측한다. 축복 중에도 장전은 진행된다', () => {
    const { grenades, stats, yard, guests } = setup([0, 19], [0, 32], [1, 33]);
    Object.assign(guests[1], { yaw: 0, speed: 5, pose: 'walk' });
    const shot = grenades.step(.01, yard, stats, at)[0];
    if (shot?.type !== 'grenade') throw Error('no grenade');
    expect(shot.ty).toBeGreaterThan(28);
    expect(shot.ty).toBeLessThan(32);
    expect(shot.t).toBeCloseTo((shot.ty! - at.wy) / spec.speed);
    expect(grenades.step(spec.interval, yard, stats).map(e => e.type)).toEqual(['grenade']);
    expect(grenades.step(.01, yard, stats, at)[0]).toMatchObject({ act: 'shot' });
    expect(grenades.step(.01, yard, stats, at)).toEqual([]);
  });

  it('던진 뒤 수동으로 전환해도 착탄하며 집 경계는 다시 확인한다. 처치 보상은 한 번만 지급한다', () => {
    const { grenades, stats, yard, guests } = setup([0, near - 1], [1, near - 1], [2, near - 1]);
    guests[0].monster.hp = .001;
    guests[1].monster.vulnerable = 1.5;
    expect(grenades.step(.01, yard, stats, at)[0]).toMatchObject({ act: 'shot', ty: near - 1 });
    guests[2].monster.wy = near + .1;
    expect(grenades.step(.1, yard, stats)).toEqual([]);
    const hit = grenades.step(1, yard, stats);
    expect(hit).toMatchObject([{ type: 'kill', by: 'priest', gold: 10 * stats.goldMult * data.balance.idle.rate }, { act: 'blast', radius: spec.radius }]);
    expect(guests[1].monster.hp).toBeCloseTo(100 - 1.5 * grenadePower(stats, data));
    expect(guests[1].hush).toEqual({ left: spec.slowSeconds, factor: priestZone(stats, data).factor });
    expect(guests[2].monster.hp).toBe(100);
    expect(guests[2].hush).toBeUndefined();
    expect(grenades.step(1, yard, stats)).toEqual([]);
    yard.chill(1, near - 1, 2, .8, spec.slowSeconds + 1);
    for (let i = 0; i < 41; i++) yard.step(.05, 0, 10, 0, false, false);
    expect(guests[1].hush).toBeUndefined();
    expect(guests[1].slow).toBe(.8);
  });

  it('배치한 방향의 사선에만 착탄하고 배치를 풀면 다시 전 방향을 탐색한다', () => {
    const { grenades, stats, yard, p } = setup([1, -20], [2, -20], [20, 12]);
    const gear = new YardTurrets(data, () => p);
    gear.place('priest', 0, 10);
    gear.turn('priest', Math.PI / 2);
    const again = new YardTurrets(data, () => JSON.parse(JSON.stringify(p)));
    again.sync(stats);
    const facing = again.posts.get('priest')!.facing;
    expect(facing).toBe(Math.PI / 2);
    expect(grenades.step(.01, yard, stats, at, 0)).toEqual([]);
    const shot = grenades.step(.2, yard, stats, at, facing)[0];
    if (shot?.type !== 'grenade') throw Error('no grenade');
    expect(shot.ty).toBeCloseTo(10);
    expect(shot.tx).toBeCloseTo(20);
    gear.release('priest');
    gear.sync(stats);
    expect(gear.posts.has('priest')).toBe(false);
    expect(grenades.step(3, yard, stats, at).at(-1)).toMatchObject({ act: 'shot', ty: -20 });
  });
});

it('방향을 지정한 베개 곡사포는 뒤의 적을 무시하고 설정한 사선에 쏜다', () => {
  const { p, yard } = setup([0, -18], [28, 12]);
  p.levels.item_pillow = 1;
  const stats = computeStats(p, data), gear = new YardTurrets(data, () => p);
  gear.sync(stats);
  gear.place('pillow', 0, 10);
  gear.turn('pillow', 0);
  expect(gear.step(1, yard, stats, false)).toEqual([]);
  gear.turn('pillow', Math.PI / 2);
  const shot = gear.step(.3, yard, stats, false)[0];
  if (shot?.type !== 'item') throw Error('no pillow');
  expect(shot.tx).toBeCloseTo(28);
  expect(shot.ty).toBeCloseTo(10);
});
