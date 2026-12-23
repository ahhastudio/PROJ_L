import { describe, expect, it } from 'vitest';
import { beamTip, BRACE, chaseOffset, CLINKS, crownFall, dustFront, ENDING, endingShot, GATE_FACE, hallTip, inHall, kick, lens, NAVE_FROM, slide, WARD_FACE } from '../src/ending-cinema';
import { along, type Key } from '../src/render/ending/path';
import { dustOrder } from '../src/render/ending/lord-dust';

const E = ENDING;
/** 두 시각 사이를 60장으로 훑어 가장 크게 뛴 값 */
const jump = (f: (t: number) => number, from: number, to: number) => {
  let most = 0;
  for (let t = from; t < to; t += 1 / 60) most = Math.max(most, Math.abs(f(t + 1 / 60) - f(t)));
  return most;
};

describe('엔딩 시간표', () => {
  it('박자가 순서대로이고 봉인은 점점 빨리 깨진다', () => {
    const order = [E.smug, E.doubt, E.back, ...E.seals, E.shatter, E.gate, E.hall, E.clash, E.grit, E.wide, E.give, E.void, E.dust, E.dusted, E.hush, E.crown, E.scatter, E.sky, E.fall, E.home];
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    const gaps = E.seals.slice(1).map((at, i) => at - E.seals[i]);
    expect(gaps[0]).toBeGreaterThan(gaps[1]);
    expect(gaps[1]).toBeGreaterThan(gaps[2]);
  });

  it('결계 → 왕좌 → 결계 → 돌파 → 복도 → 맞대결 → 빛 → 고요 → 하늘 → 집으로 이어진다', () => {
    const seen: string[] = [];
    for (let t = 0; t < E.home + 1; t += 1 / 60) { const s = endingShot(t); if (seen.at(-1) !== s) seen.push(s); }
    expect(seen).toEqual(['ward', 'smug', 'seals', 'dive', 'nave', 'clash', 'grit', 'clash', 'void', 'hush', 'sky', 'home']);
    expect(['ward', 'seals', 'dive', 'sky', 'home'].some(s => inHall(s as never))).toBe(false);
  });
});

describe('광선', () => {
  it('깨질 때까지는 결계에 막히고, 성문을 지나 안으로 사라진다', () => {
    for (let t = 0; t < E.shatter; t += .02) expect(Math.abs(beamTip(t) - WARD_FACE)).toBeLessThan(6);
    expect(beamTip(E.gate)).toBeCloseTo(GATE_FACE, 0);
    expect(beamTip(E.hall)).toBeLessThan(GATE_FACE - 80);
    expect(jump(beamTip, 0, E.hall - .02)).toBeLessThan(9);
  });

  it('복도 끝에서 마왕에게 막힌 뒤로는 밀어붙이기만 한다', () => {
    expect(hallTip(E.hall)).toBeCloseTo(NAVE_FROM);
    expect(hallTip(E.clash)).toBeCloseTo(BRACE);
    let last = -1;
    for (let t = E.clash; t < E.void; t += 1 / 60) { const s = slide(t); expect(s).toBeGreaterThanOrEqual(last); last = s; }
    expect(BRACE - last).toBeGreaterThan(0);
  });

  it('추적 카메라의 간격은 들판과 복도에서 끊기지 않는다', () => {
    for (const i of [0, 1, 2] as const) expect(jump(t => chaseOffset(t)[i], 0, E.clash)).toBeLessThan(5);
  });
});

describe('소멸', () => {
  it('손끝에서 시작해 뿔 끝에서 끝나고 되돌아가지 않는다', () => {
    expect(dustOrder(-.96, 1)).toBeLessThan(.05);
    expect(dustOrder(-.96, 1)).toBeLessThan(dustOrder(.96, 1));
    expect(dustOrder(0, .8)).toBeLessThan(dustOrder(0, 1.6));
    expect(dustOrder(.9, 2.7)).toBeLessThanOrEqual(1);
    let last = -1;
    for (let t = E.void; t <= E.dusted; t += 1 / 60) { const f = dustFront(t); expect(f).toBeGreaterThanOrEqual(last - 1e-9); last = f; }
    expect(dustFront(E.dust - .01)).toBeLessThan(-.15);
    expect(dustFront(E.dusted)).toBeGreaterThan(1.04);
  });

  it('왕관은 위에서 떨어져 점점 낮게 튀다가 멎는다', () => {
    expect(crownFall(E.hush - E.crown).up).toBeGreaterThan(8);
    const tops = CLINKS.slice(1).map((to, i) => crownFall((CLINKS[i] + to) / 2).up);
    expect(tops[0]).toBeGreaterThan(tops[1]);
    expect(tops[1]).toBeGreaterThan(tops[2]);
    for (const at of CLINKS) expect(crownFall(at).up).toBeCloseTo(0, 5);
    expect(jump(s => crownFall(s).spin, -.5, 2)).toBeLessThan(.2);
    expect(CLINKS.at(-1)! + E.crown).toBeLessThan(E.scatter);
  });
});

it('충격은 때맞춰 치솟고 가라앉으며, 세로 화면에서는 화각이 넓어진다', () => {
  expect(kick(.99, 1, .1)).toBe(0);
  expect(kick(1.02, 1, .1)).toBeGreaterThan(.7);
  expect(kick(2, 1, .1)).toBeLessThan(.001);
  expect(lens(50, 16 / 9)).toBeCloseTo(50);
  expect(lens(50, 9 / 16)).toBeGreaterThan(80);
  expect(lens(80, .3)).toBeLessThanOrEqual(96);
});

it('카메라 길은 열쇠를 지나고 그 사이에서 튀지 않는다', () => {
  const keys: Key[] = [[0, 0, 0, 0, 0, 0, 0, 40], [1, 10, 0, 0, 0, 0, 0, 50], [1.5, 12, 0, 0, 0, 0, 0, 50]];
  for (const k of keys) expect(along(keys, k[0], [])[0]).toBeCloseTo(k[1]);
  expect(along(keys, -1, [])[0]).toBe(0);
  expect(along(keys, 9, [])[0]).toBeCloseTo(12);
  expect(jump(t => along(keys, t, [])[0], 0, 1.5)).toBeLessThan(.4);
});
