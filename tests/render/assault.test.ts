import { expect, it } from 'vitest';
import { Assault, biped, recoilAt, STAGGER_SECONDS } from '../../src/motion/assault';
import { SWING_HIT, SWING_SECONDS, type Visitor } from '../../src/sim/yard-visitors';

function march(type: string, speed = 5) {
  return { monster: { type }, phase: 182.4, pose: 'walk', speed } as Visitor;
}

it('같은 속도에서 고블린, 오크, 악마 순으로 발이 빠르고, 대열마다 걸음과 보폭에 차이가 난다', () => {
  const cycles = (kind: string, seed = 0) => {
    const a = new Assault(seed), v = march(kind);
    a.sample(v, 0);
    a.sample(v, .1);
    return a;
  };
  const goblin = cycles('goblin'), orc = cycles('orc'), demon = cycles('demon');
  expect(goblin.cycle).toBeGreaterThan(orc.cycle);
  expect(orc.cycle).toBeGreaterThan(demon.cycle);
  expect(Math.abs(demon.roll)).toBeLessThan(Math.abs(orc.roll));
  expect(cycles('orc', .33).stride).not.toBe(orc.stride);
  expect(cycles('orc', .33).cycle).not.toBe(orc.cycle);
});

it('보행과 발 디딤 횟수는 프레임률에 무관하고 시뮬레이션 위치와 속도를 건드리지 않는다', () => {
  function count(fps: number) {
    const a = new Assault(.17), v = march('goblin', 9);
    let feet = 0;
    for (let i = 0; i <= fps * 3; i++) {
      a.sample(v, i / fps);
      if (a.landed) feet++;
    }
    expect(v).toEqual(march('goblin', 9));
    return { feet, cycle: a.cycle };
  }
  const fast = count(60), slow = count(24);
  expect(slow.cycle).toBeCloseTo(fast.cycle);
  expect(slow.feet).toBe(fast.feet);
  expect(fast.feet).toBeGreaterThan(10);
  expect(fast.feet).toBeLessThan(17);
});

it('오래 걸어온 뒤에도 첫 준비부터 충돌과 반동을 반복하고 대열 합성 비율이 1을 넘지 않는다', () => {
  const a = new Assault(.16), v = march('orc', 0);
  v.pose = 'bash';
  const weights = Array(8).fill(0);
  let hits = 0, last = 0;
  for (let i = 0; i < 400; i++) {
    a.sample(v, i / 100);
    if (!i) expect(a.strike).toBe(0);
    a.weights(weights);
    expect(Math.min(...weights)).toBeGreaterThanOrEqual(0);
    expect(weights.reduce((sum, x) => sum + x, 0)).toBeLessThanOrEqual(1.00001);
    if (last < .95 && a.strike >= .95) hits++;
    last = a.strike;
    v.phase += .01;
  }
  expect(hits).toBeGreaterThanOrEqual(3);
  a.swingAt('orc', .39);
  expect(a.push).toBeLessThan(0);
  a.swingAt('orc', SWING_HIT);
  expect(a.push).toBeGreaterThan(0);
  expect(a.compress).toBeGreaterThan(.03);
  a.swingAt('orc', 1);
  expect(a.push).toBe(0);
  v.pose = 'walk';
  a.sample(v, 4);
  v.pose = 'bash';
  a.sample(v, 4 + SWING_SECONDS);
  expect(a.load + a.strike).toBe(0);
});

it('중량과 위력에 따라 밀리는 폭과 높이가 달라지고, 반동이 끝나면 원점에 선다', () => {
  const heavy = recoilAt('golem', 'shock', 1, false, .14);
  const light = recoilAt('goblin', 'shock', 1, false, .14);
  expect(heavy.push).toBeLessThan(light.push);
  expect(light.push).toBeGreaterThan(recoilAt('goblin', 'shock', .2, false, .14).push);
  expect(light.lift).toBeLessThan(recoilAt('goblin', 'char', 1, false, .14).lift);
  for (const x of Object.values(recoilAt('demon', 'char', 1, false, STAGGER_SECONDS))) expect(x).toBeCloseTo(0);
});

it('기사의 달리기와 창 찌르기는 무리로 그릴 때도 보행·타격 포즈를 갱신한다', () => {
  expect(biped('knight')).toBe(true);
  const a = new Assault(.31), v = march('knight', 15), weights = Array(8).fill(0);
  a.sample(v, 0).weights(weights);
  const before = weights.slice();
  a.sample(v, .09).weights(weights);
  expect(weights).not.toEqual(before);
  expect(weights.slice(0, 4).reduce((x, y) => x + y)).toBeCloseTo(1);
  v.pose = 'wait';
  a.sample(v, .18).weights(weights);
  expect(weights.every(w => w === 0)).toBe(true);
  a.swingAt('knight', SWING_HIT);
  a.weights(weights);
  expect(weights[6]).toBeCloseTo(1);
});
