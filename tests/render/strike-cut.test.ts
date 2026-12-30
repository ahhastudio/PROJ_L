import { describe, expect, it } from 'vitest';
import { Euler, Vector3 } from 'three';
import { fourFinisher } from '../../src/union-cinema';
import { FOUR_STRIKE } from '../../src/spectacle';
import { panelTime, strikeFocus, swordCut } from '../../src/render/strike-cut';

function sweepAt(frame: number) {
  const since = panelTime('sword', FOUR_STRIKE.hit + frame / 60) - FOUR_STRIKE.hit;
  const { attack } = fourFinisher('sword', FOUR_STRIKE.hit + since);
  const pose = swordCut(attack, since);
  const turn = new Euler(pose.lean, pose.spin, 0, 'YXZ');
  const world = (v: readonly [number, number, number]) => new Vector3(...v).applyEuler(turn).normalize();
  return { blade: world(pose.wy), edge: world(pose.wz), upper: world(pose.armR), fore: world(pose.foreR), spin: pose.spin };
}

describe('4인 컷인의 검', () => {
  it('베고 난 손과 검, 카메라를 컷인이 깨질 때까지 그대로 둔다', () => {
    const at = (age: number) => {
      const t = panelTime('sword', age);
      const { attack, shot } = fourFinisher('sword', t);
      return { shot, pose: swordCut(attack, t - FOUR_STRIKE.hit) };
    };
    const held = at(FOUR_STRIKE.hit + .1);
    for (const age of [FOUR_STRIKE.hit + .2, FOUR_STRIKE.gathered, FOUR_STRIKE.burst]) {
      expect(at(age)).toEqual(held);
      for (const cls of ['archer', 'mage', 'priest'] as const) expect(panelTime(cls, age)).toBe(age);
    }
  });

  it('몸과 팔이 먼저 나가고, 그 뒤에 칼끝이 렌즈 앞을 지난다', () => {
    const ready = sweepAt(-12), lead = sweepAt(-4), hit = sweepAt(0), end = sweepAt(6);
    expect(ready.blade.x).toBeLessThan(-.7);
    expect(ready.blade.y).toBeGreaterThan(.35);
    expect(lead.spin).toBeGreaterThan(ready.spin);
    expect(lead.upper.z).toBeGreaterThan(ready.upper.z);
    expect(lead.fore.z).toBeGreaterThan(ready.fore.z);
    expect(lead.blade.x).toBeLessThan(-.7);
    expect(hit.upper.x).toBeGreaterThan(0);
    expect(hit.fore.x).toBeGreaterThan(0);
    expect(hit.blade.x).toBeLessThan(0);
    expect(hit.blade.z).toBeGreaterThan(.95);
    expect(end.blade.x).toBeGreaterThan(.7);
    expect(end.blade.y).toBeLessThan(-.35);
  });

  it('도중에 검을 머리 위로 돌리지 않고 한 평면에서 날이 나아가는 방향으로 벤다', () => {
    let prev = sweepAt(-6);
    const normal = prev.blade.clone().cross(prev.edge).normalize();
    for (let n = -5; n <= 6; n++) {
      const next = sweepAt(n);
      expect(Math.abs(next.blade.dot(normal))).toBeLessThan(.001);
      expect(next.blade.y).toBeLessThan(.55);
      expect(prev.edge.dot(next.blade)).toBeGreaterThan(0);
      expect(prev.blade.angleTo(next.blade)).toBeLessThan(.4);
      expect(next.upper.x).toBeGreaterThanOrEqual(prev.upper.x - .001);
      expect(next.fore.y).toBeLessThanOrEqual(prev.fore.y + .001);
      prev = next;
    }
  });
});

describe('4인 컷인 카메라', () => {
  it('얼굴로 다가간 뒤 공격할 때 한 번만 열고 마지막 자세를 유지한다', () => {
    for (const cls of ['sword', 'archer', 'mage', 'priest'] as const) {
      const frame = (t: number) => strikeFocus(cls, t, false);
      expect(frame(-FOUR_STRIKE.hit)).toEqual({ push: 0, close: 1 });
      expect(frame(-.1)).toEqual({ push: 1, close: 1 });
      let previous = frame(-.1).close;
      for (let n = -11; n <= 12; n++) {
        const { close } = frame(n / 120);
        expect(close).toBeLessThanOrEqual(previous);
        previous = close;
      }
      expect(frame(.04).close).toBe(0);
      expect(frame(FOUR_STRIKE.burst - FOUR_STRIKE.hit).close).toBe(0);
      expect(strikeFocus(cls, -.1, true).close).toBe(0);
    }
    expect(strikeFocus('mage', -.05, false).close).toBeLessThan(strikeFocus('sword', -.05, false).close);
  });
});
