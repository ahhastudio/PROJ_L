import { describe, expect, it } from 'vitest';
import { BEAST_SECONDS, beastCamera, beastPhase } from '../../src/beast-phase';

const at = (s: number) => beastPhase(s);

describe('신수 연출의 박자', () => {
  it('처음에는 온전한 신수, 나선은 아직 없다', () => {
    const p = at(0.6);
    expect([p.grow, p.light, p.twist]).toEqual([1, 0, 0]);
  });

  it('빛으로 변하고 나서 나선으로 꼬이고, 끝나면 나선만 남는다', () => {
    const mid = at(1.25);
    expect(mid.light).toBeGreaterThan(mid.twist);
    const end = at(BEAST_SECONDS);
    expect([end.grow, end.light, end.twist]).toEqual([1, 1, 1]);
    expect(at(Infinity)).toEqual(end);
  });

  it('진행은 뒤로 가지 않는다', () => {
    let last = at(0);
    for (let s = 0; s <= BEAST_SECONDS + 0.2; s += 0.02) {
      const p = at(s);
      for (const k of ['grow', 'light', 'twist'] as const) {
        expect(p[k]).toBeGreaterThanOrEqual(last[k]);
        expect(p[k]).toBeLessThanOrEqual(1);
      }
      last = p;
    }
  });

  it('카메라는 앞에서 시작해(얼굴이 보이게) 뒤에서 끝난다', () => {
    expect(beastCamera(0, 4).ahead).toBeGreaterThan(4);
    const end = beastCamera(BEAST_SECONDS, 4);
    expect(end.ahead).toBeLessThan(-8);
    expect(Math.abs(end.right)).toBeLessThan(0.5);
    for (let s = 0; s <= BEAST_SECONDS; s += 0.1) expect(beastCamera(s, 4).up).toBeGreaterThan(1);
  });
});
