import { describe, expect, it } from 'vitest';
import { HANDLE_REACH, SPIN_STEP, bearingTo, handleSpot, panAxis, spinBy, wheelTurn } from '../../src/ui/raid-place-view';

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
  it('마우스 휠 한 칸(100 안팎)은 한 칸: 아래로 시계 방향, 위로 반대', () => {
    expect(wheelTurn(0, 100)).toEqual({ steps: 1, carry: 0 });
    expect(wheelTurn(0, 120)).toEqual({ steps: 1, carry: 0 });
    expect(wheelTurn(0, -240)).toEqual({ steps: -1, carry: 0 });
    expect(wheelTurn(30, 0)).toEqual({ steps: 0, carry: 30 });
  });
  it('터치패드·고해상도 휠의 잔 굴림은 100이 모일 때마다 한 칸', () => {
    let carry = 0, steps = 0;
    for (let i = 0; i < 25; i++) { const t = wheelTurn(carry, 8); carry = t.carry; steps += t.steps; }
    expect(steps).toBe(2);
    expect(carry).toBeCloseTo(0, 6);
    // 방향을 바꾸면 모아 둔 것은 버린다
    expect(wheelTurn(90, -8)).toEqual({ steps: 0, carry: -8 });
    // 큰 굴림이 한 번 지나가면 모아 둔 것도 비운다
    expect(wheelTurn(40, 100)).toEqual({ steps: 1, carry: 0 });
  });
});

describe('배치 화면 이동', () => {
  it('동쪽 전장에서 처음 움직일 때 집 쪽 기준점을 임의로 잘라내지 않는다', () => {
    const zoom = .35, half = 160, pivot = (43 - half) / (1 - zoom);
    expect(half + panAxis(pivot, 7, zoom, half) * (1 - zoom)).toBeCloseTo(50);
    expect(panAxis(pivot, 0, zoom, half)).toBeCloseTo(pivot);
  });

  it('확대해도 전장 양 끝을 넘어가지 않고 전체 보기에서는 움직이지 않는다', () => {
    for (const z of [.06, .35, .5, .9]) {
      for (const sign of [1, -1]) {
        const end = panAxis(0, sign * 10000, z, 120);
        expect(Math.abs(end * (1 - z))).toBeLessThanOrEqual(120);
        expect((panAxis(end, -sign * 3, z, 120) - end) * (1 - z)).toBeCloseTo(-sign * 3);
      }
    }
    expect(panAxis(24, 10, 1, 120)).toBe(24);
  });
});
