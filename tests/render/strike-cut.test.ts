import { describe, expect, it } from 'vitest';
import { Euler, Vector3 } from 'three';
import { fourFinisher } from '../../src/union-cinema';
import { FOUR_STRIKE } from '../../src/spectacle';
import { panelTime, swordCut } from '../../src/render/strike-cut';

function bladeAt(frame: number) {
  const since = panelTime('sword', FOUR_STRIKE.hit + frame / 60) - FOUR_STRIKE.hit;
  const { attack } = fourFinisher('sword', FOUR_STRIKE.hit + since);
  const pose = swordCut(attack, since);
  return new Vector3(...pose.wy).applyEuler(new Euler(pose.lean, pose.spin, 0, 'YXZ')).normalize();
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

  it('몸을 돌리는 동안 왼쪽 위에서 오른쪽 아래까지 베고 타격 뒤에도 검이 내려간다', () => {
    const ready = bladeAt(-12), high = bladeAt(-5), hit = bladeAt(0), end = bladeAt(6);
    expect(ready.x).toBeLessThan(-.6);
    expect(ready.y).toBeGreaterThan(.4);
    expect(high.y).toBeGreaterThan(.85);
    expect(high.z).toBeGreaterThan(0);
    expect(hit.x).toBeGreaterThan(.85);
    expect(end.y).toBeLessThan(-.6);
    for (let n = -11; n <= 6; n++) {
      const turn = bladeAt(n - 1).angleTo(bladeAt(n));
      expect(turn).toBeGreaterThan(.005);
      expect(turn).toBeLessThan(.4);
    }
  });
});
