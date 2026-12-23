import { describe, expect, it } from 'vitest';
import { beamSize, beamTip, BRACE, chaseOffset, chaseZoom, CLINKS, crownFall, dustFront, ENDING, endingShot, GATE_FACE, hallTip, inHall, kick, lens, NAVE_FROM, sealStrike, slide, STRIKE_HOME, STRIKE_OUT, surge, SURGES, WARD_FACE } from '../src/ending-cinema';
import { along, type Key } from '../src/render/ending/path';
import { dustOrder } from '../src/render/ending/lord-dust';
import { endingSpeed } from '../src/render/ending/ending-lens';

const E = ENDING;
/** 두 시각 사이를 60장으로 훑어 가장 크게 뛴 값 */
const jump = (f: (t: number) => number, from: number, to: number) => {
  let most = 0;
  for (let t = from; t < to; t += 1 / 60) most = Math.max(most, Math.abs(f(t + 1 / 60) - f(t)));
  return most;
};

describe('엔딩 시간표', () => {
  it('박자가 순서대로이고 봉인은 점점 빨리 깨진다', () => {
    const order = [E.mark, ...E.seals, E.shatter, E.gate, E.hall, E.clash, E.grit, E.wide, E.give, E.void, E.dust, E.dusted, E.hush, E.crown, E.scatter, E.sky, E.fall, E.home];
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    const gaps = E.seals.slice(1).map((at, i) => at - E.seals[i]);
    expect(gaps[0]).toBeGreaterThan(gaps[1]);
    expect(gaps[1]).toBeGreaterThan(gaps[2]);
  });

  it('결계 → 돌파 → 복도 → 맞대결 → 빛 → 고요 → 하늘 → 집으로 이어진다', () => {
    const seen: string[] = [];
    for (let t = 0; t < E.home + 1; t += 1 / 60) { const s = endingShot(t); if (seen.at(-1) !== s) seen.push(s); }
    expect(seen).toEqual(['ward', 'dive', 'nave', 'clash', 'grit', 'clash', 'void', 'hush', 'sky', 'home']);
    expect(['ward', 'dive', 'sky', 'home'].some(s => inHall(s as never))).toBe(false);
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

  it('비행하던 카메라의 각도 그대로 결계, 성문, 복도를 달린다: 광선에서 본 눈의 방향이 바뀌지 않고, 성문 안팎에서 끊기지 않는다', () => {
    const [x0, y0, z0] = chaseOffset(0), far = Math.hypot(x0, y0, z0);
    for (let t = 0; t <= E.clash; t += .02) {
      const [x, y, z] = chaseOffset(t);
      expect((x * x0 + y * y0 + z * z0) / (Math.hypot(x, y, z) * far)).toBeCloseTo(1, 6);
      // 낮게 깔려도 바닥에 묻히지 않는다(결계 앞은 땅에서 26m, 복도는 15m에서 7.4m 높이의 광선)
      expect((t < E.hall ? 26 : 7.4) + y).toBeGreaterThan(4);
    }
    for (const i of [0, 1, 2] as const) expect(jump(t => chaseOffset(t)[i], 0, E.clash)).toBeLessThan(6);
    expect(beamSize(E.hall - .001)).toBeCloseTo(beamSize(E.hall + .001), 1);
  });

  it('크게 물러나지 않고, 봉인이 깨질 때마다 더 다가선다', () => {
    for (let t = 0; t <= E.clash; t += .02) { expect(chaseZoom(t)).toBeGreaterThan(.75); expect(chaseZoom(t)).toBeLessThan(1.05); }
    const after = E.seals.map(at => chaseZoom(at + .14));
    for (let i = 1; i < 4; i++) expect(after[i]).toBeLessThan(after[i - 1]);
  });
});

describe('끊기지 않는 기세', () => {
  it('광선이 날아가는 동안 속도선은 한순간도 사라지지 않고, 빛 속으로 들어가면 걷힌다', () => {
    for (let t = 0; t < E.void - .04; t += .02) { expect(endingSpeed(t)).toBeGreaterThan(.18); expect(endingSpeed(t)).toBeLessThanOrEqual(1); }
    expect(endingSpeed(E.void + .25)).toBe(0);
    expect(endingSpeed((E.hall + E.clash) / 2)).toBeCloseTo(1);
  });

  it('봉인이 떠오른 뒤 신수가 한 마리씩 나서서, 앞선 신수가 제 봉인을 깨뜨린 다음에야 다음 신수가 들이받는다', () => {
    // 봉인 넷이 모두 떠오른 다음에 첫 신수가 나선다
    expect(E.mark + .34).toBeLessThan(E.seals[0] - STRIKE_OUT + .001);
    E.seals.forEach((at, i) => {
      expect(sealStrike(i, at - STRIKE_OUT).away).toBe(0);
      // 들이받기 전에 다 나와 버텨 서고, 한 번 웅크렸다가, 정확히 박자에 닿는다
      expect(sealStrike(i, at - .16).away).toBeGreaterThan(.98);
      expect(sealStrike(i, at - .13).dash).toBeLessThan(-.1);
      expect(sealStrike(i, at).dash).toBeCloseTo(1);
      expect(sealStrike(i, at + .14).dash).toBeGreaterThan(1.2);
      expect(sealStrike(i, at + STRIKE_HOME).away).toBe(0);
      if (i) expect(sealStrike(i, E.seals[i - 1]).dash).toBeLessThanOrEqual(0);
    });
    // 뚫리기 전에 모두 광선으로 돌아온다
    expect(E.seals[3] + STRIKE_HOME).toBeLessThan(E.gate);
  });

  it('막힌 광선은 점점 세게 밀어붙이고, 밀어붙일 때마다 마왕이 밀려난다', () => {
    expect([...SURGES].sort((a, b) => a - b)).toEqual([...SURGES]);
    expect(SURGES[0]).toBeGreaterThan(E.clash);
    expect(SURGES.at(-1)!).toBeLessThan(E.give);
    const peaks = SURGES.map(at => surge(at + .04));
    for (let i = 1; i < peaks.length; i++) expect(peaks[i]).toBeGreaterThan(peaks[i - 1]);
    for (const at of SURGES) expect(slide(at + .16) - slide(at)).toBeGreaterThan(.6);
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
