import { describe, expect, it } from 'vitest';
import { WARD_FACE } from '../src/ending-cinema';
import { REBUFF, rebuffCrack, rebuffForce, rebuffMend, rebuffQuake, rebuffSeconds, rebuffTip, rebuffView } from '../src/rebuff-cinema';
import { rebuffPose } from '../src/render/ending/castle-ward';

const every = (from: number, to: number, f: (t: number) => void) => { for (let t = from; t <= to; t += 1 / 60) f(t); };
const CLASSES = ['sword', 'archer', 'mage', 'union'] as const;

describe('마왕성의 결계에 막히는 장면', () => {
  it('자주 보는 장면이라 짧고, 처음에만 더 머문다', () => {
    expect(rebuffSeconds(false)).toBeLessThan(3);
    expect(rebuffSeconds(true)).toBeGreaterThan(rebuffSeconds(false));
    expect([REBUFF.push, REBUFF.out, REBUFF.words, REBUFF.end]).toEqual([REBUFF.push, REBUFF.out, REBUFF.words, REBUFF.end].sort((a, b) => a - b));
    expect(REBUFF.out).toBeLessThan(1);
  });

  it('공격은 결계 겉면에서 멈추고 안쪽의 성에는 닿지 않는다', () => {
    every(0, REBUFF.long, t => expect(rebuffTip(t)).toBeGreaterThan(WARD_FACE - 8));
    expect(rebuffTip(REBUFF.out + .3)).toBeGreaterThan(WARD_FACE + 40);
  });

  it('결계는 끝까지 깨지지 않고, 금은 도로 아문다', () => {
    for (const n of [0, 2, 4]) {
      const awake = [0, 1, 2, 3].map(i => i < n);
      every(0, REBUFF.long, t => {
        const pose = rebuffPose(t, awake);
        expect(pose.burst).toBeLessThan(0);
        expect(pose.seals.every(s => s.out < 0)).toBe(true);
        expect(pose.seals.filter(s => s.lit > 0)).toHaveLength(n);
      });
      expect(rebuffCrack(REBUFF.push + .2, n)).toBeGreaterThan(0);
      expect(rebuffMend(REBUFF.push)).toBe(0);
      expect(rebuffMend(REBUFF.words + .6)).toBe(1);
    }
  });

  it('카메라는 끊기지 않고 늘 땅 위, 결계 바깥에 있다', () => {
    for (const cls of CLASSES) {
      let last = rebuffView(cls, 0, 26);
      every(0, REBUFF.long, t => {
        const v = rebuffView(cls, t, 26);
        expect(v.eye[1]).toBeGreaterThan(5);
        expect(v.eye[2]).toBeGreaterThan(WARD_FACE + 40);
        expect(Math.hypot(...v.eye.map((n, i) => n - last.eye[i]))).toBeLessThan(30);
        last = v;
      });
    }
  });

  it('튕겨 난 뒤에는 힘과 흔들림이 가라앉는다', () => {
    expect(rebuffForce(REBUFF.push + .05)).toBeGreaterThan(.7);
    expect(rebuffForce(REBUFF.end)).toBeLessThan(.01);
    expect(rebuffQuake(REBUFF.end)).toBeLessThan(.05);
  });
});
