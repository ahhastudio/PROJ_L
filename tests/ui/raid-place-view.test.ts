import { describe, expect, it } from 'vitest';
import { HANDLE_REACH, SPIN_STEP, bearingTo, handleSpot, spinBy, wheelSteps } from '../../src/ui/raid-place-view';

describe('배치 화면의 조준 손잡이 계산', () => {
  it('손잡이는 바라보는 쪽으로 HANDLE_REACH만큼 떨어져 있다(방위 0은 +y, 시계 방향)', () => {
    const a = handleSpot({ x: 10, y: 20 }, 0);
    expect(a.x).toBeCloseTo(10, 6);
    expect(a.y).toBeCloseTo(20 + HANDLE_REACH, 6);
    const b = handleSpot({ x: 10, y: 20 }, Math.PI / 2);
    expect(b.x).toBeCloseTo(10 + HANDLE_REACH, 6);
    expect(b.y).toBeCloseTo(20, 6);
  });
  it('손잡이를 끈 땅 쪽을 바라본다. 제자리에 너무 가까우면 돌리지 않는다', () => {
    expect(bearingTo({ x: 0, y: 0 }, { x: 0, y: 5 })).toBeCloseTo(0, 6);
    expect(bearingTo({ x: 0, y: 0 }, { x: 5, y: 0 })).toBeCloseTo(Math.PI / 2, 6);
    expect(bearingTo({ x: 3, y: 3 }, { x: -2, y: 3 })).toBeCloseTo(-Math.PI / 2, 6);
    expect(bearingTo({ x: 3, y: 3 }, { x: 3.2, y: 3.1 })).toBeNull();
  });
  it('휠 한 칸은 15도, 한 바퀴를 넘으면 -π..π로 되접는다', () => {
    expect(SPIN_STEP).toBeCloseTo(Math.PI / 12, 9);
    expect(spinBy(0, 1)).toBeCloseTo(Math.PI / 12, 6);
    expect(spinBy(0, -2)).toBeCloseTo(-Math.PI / 6, 6);
    expect(spinBy(Math.PI - 0.1, 1)).toBeCloseTo(-Math.PI - 0.1 + Math.PI / 12, 6);
    expect(Math.abs(spinBy(3, 5))).toBeLessThanOrEqual(Math.PI);
  });
  it('휠을 아래로 굴리면 시계 방향 한 칸, 위로는 반대. 0이면 돌지 않는다', () => {
    expect(wheelSteps(120)).toBe(1);
    expect(wheelSteps(3)).toBe(1);
    expect(wheelSteps(-240)).toBe(-1);
    expect(wheelSteps(0)).toBe(0);
  });
});
