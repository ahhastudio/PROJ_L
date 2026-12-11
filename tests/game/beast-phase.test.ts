import { describe, expect, it } from 'vitest';
import { BeastFlight, SOLO_SECONDS, beastCamera, beastPhase, beastSeconds } from '../../src/beast-phase';
import { CLASS_ORDER } from '../../src/sim/types';
import { chaseView } from '../../src/chase';

const BEAST_SECONDS = beastSeconds(4), GROUP = 4 * SOLO_SECONDS;
const at = (s: number) => beastPhase(s, 4);

describe('신수 연출의 박자', () => {
  it('신수를 하나씩 차례로 비춘 뒤 다 같이 달린다', () => {
    expect([0, 1, 2, 3].map((i) => at((i + 0.5) * SOLO_SECONDS).solo)).toEqual([0, 1, 2, 3]);
    expect(at(GROUP + 0.1).solo).toBe(-1);
    expect(beastPhase(0.1, 1).solo).toBe(0);
    expect(beastPhase(SOLO_SECONDS + 0.1, 1).solo).toBe(-1);
  });

  it('다 같이 달릴 때는 온전한 신수, 나선은 아직 없다', () => {
    const p = at(GROUP + 0.5);
    expect([p.grow, p.light, p.twist]).toEqual([1, 0, 0]);
  });

  it('빛으로 변하고 나서 나선으로 꼬이고, 끝나면 나선만 남는다', () => {
    const mid = at(GROUP + 1.0);
    expect(mid.light).toBeGreaterThan(mid.twist);
    const end = at(BEAST_SECONDS);
    expect([end.grow, end.light, end.twist]).toEqual([1, 1, 1]);
    expect(at(Infinity)).toEqual(end);
  });

  it('진행은 뒤로 가지 않는다', () => {
    let last = at(0);
    for (let s = 0; s <= BEAST_SECONDS + 0.2; s += 0.02) {
      const p = at(s);
      for (const k of ['light', 'twist'] as const) {
        expect(p[k]).toBeGreaterThanOrEqual(last[k]);
        expect(p[k]).toBeLessThanOrEqual(1);
      }
      last = p;
    }
  });

  it('카메라는 늘 뒤에서 앞을 보고, 옆 뒤에서 시작해 추적 구도로 끝난다', () => {
    expect(beastCamera(0, CLASS_ORDER).right).toBeGreaterThan(6);
    for (let i = 0; i < 4; i++) expect(beastCamera((i + 0.5) * SOLO_SECONDS, CLASS_ORDER).right).toBeGreaterThan(6);
    for (let s = 0; s <= BEAST_SECONDS; s += 0.1) {
      const c = beastCamera(s, CLASS_ORDER);
      expect(c.ahead).toBeLessThan(-1);
      expect(c.look).toBeGreaterThan(0);
      expect(c.up).toBeGreaterThan(1);
    }
    const end = beastCamera(BEAST_SECONDS, CLASS_ORDER), chase = chaseView(0);
    expect(end.ahead).toBeCloseTo(-chase.back);
    expect(end.up).toBeCloseTo(chase.up);
    expect(end.look).toBeCloseTo(chase.ahead);
    expect(Math.abs(end.right)).toBeLessThan(0.5);
  });
});

describe('BeastFlight: 판에서 신수가 나는 구간', () => {
  it('기술이 생기기 전 프레임부터 제 속도로 잡아 두고, 다 날면 놓는다', () => {
    const f = new BeastFlight();
    f.start(4);
    f.update(null, false);
    expect([f.holdsSpeed, f.skippable]).toEqual([true, false]);
    f.update(0, true);
    expect([f.holdsSpeed, f.skippable]).toEqual([true, true]);
    f.update(BEAST_SECONDS - 0.01, true);
    expect(f.holdsSpeed).toBe(true);
    f.update(null, true);
    expect([f.holdsSpeed, f.skippable, f.cutsBack]).toEqual([false, false, false]);
  });

  it('열린 신수가 없는 판은 잡지 않는다', () => {
    const f = new BeastFlight();
    f.start(4);
    f.start(0);
    f.update(null, false);
    expect([f.holdsSpeed, f.skippable]).toEqual([false, false]);
  });

  it('신수 파일이 없어 기술만 날면 곧바로 놓는다', () => {
    const f = new BeastFlight();
    f.start(4);
    f.update(null, true);
    expect(f.holdsSpeed).toBe(false);
  });

  it('카메라가 뒤로 돌기 전에 끊기면 그 프레임만 카메라를 끊어 넘긴다', () => {
    const f = new BeastFlight();
    f.start(4);
    f.update(0.4, true);
    f.update(null, true);
    expect(f.cutsBack).toBe(true);
    f.update(null, true);
    expect(f.cutsBack).toBe(false);
  });
});
