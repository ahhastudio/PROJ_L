import { describe, expect, it } from 'vitest';
import { Walker, crossedFootfall, followBearing, walkClip } from '../../src/render/gait';

const free = (x: number, y: number) => ({ wx: x, wy: y });
const run = (w: Walker, secs: number, f: () => void) => { for (let i = 0; i < secs * 60; i++) f(); return w; };

describe('Walker.drive: 주인공은 정해진 자리를 따르고 몸은 가는 쪽을 본다', () => {
  it('뒤로 걸으면 뒤를 본다(조준 방위가 아니라)', () => {
    const w = new Walker(); w.teleport(0, 0, 0);
    let y = 0;
    run(w, 1, () => { y -= 3 / 60; w.drive(0, y, 0, false, 1 / 60); });
    expect(Math.cos(w.facing)).toBeLessThan(-0.98);
    expect(w.speed).toBeCloseTo(3, 1);
    expect(w.walking).toBe(true);
  });

  it('서서 조금 둘러보면 몸은 그대로, 많이 돌거나 차지하면 조준을 따라 돈다', () => {
    const w = new Walker(); w.teleport(0, 0, 0);
    run(w, 1, () => w.drive(0, 0, 0.3, false, 1 / 60));
    expect(w.facing).toBeCloseTo(0);
    run(w, 1, () => w.drive(0, 0, 0.3, true, 1 / 60));
    expect(w.facing).toBeCloseTo(0.3, 2);
    run(w, 1, () => w.drive(0, 0, 2, false, 1 / 60));
    expect(w.facing).toBeCloseTo(2, 1);
  });

  it('한 프레임에 홱 돌지 않고, 가까운 쪽으로 돈다', () => {
    const w = new Walker(); w.teleport(0, 0, 0.1);
    w.drive(0, 0, 2 * Math.PI - 0.9, true, 1 / 60);
    expect(w.facing).toBeLessThan(0.1);
    expect(w.facing).toBeGreaterThan(-0.4);
  });

  it('dt 0이면 그대로', () => {
    const w = new Walker(); w.teleport(1, 2, 3);
    w.drive(1, 2, 0, true, 0);
    expect([w.x, w.y, w.facing, w.speed]).toEqual([1, 2, 3, 0]);
  });
});

describe('Walker.seek: 동료는 제 발로 자리에 걸어간다', () => {
  it('미끄러지지 않고 상한 속도 안에서 걸어가 멈추고, 도착하면 조준 쪽을 본다', () => {
    const w = new Walker(); w.teleport(0, 0, 0);
    let px = 0;
    run(w, 3, () => { w.seek(3, 0, 0, 1 / 60, free); expect(w.x - px).toBeLessThan(5 / 60); px = w.x; });
    expect(Math.abs(w.x - 3)).toBeLessThan(0.1);
    expect(w.walking).toBe(false);
    expect(Math.sin(w.facing)).toBeCloseTo(0, 1);
  });

  it('가는 동안은 가는 쪽을 본다', () => {
    const w = new Walker(); w.teleport(0, 0, 0);
    run(w, 0.5, () => w.seek(6, 0, 0, 1 / 60, free));
    expect(w.walking).toBe(true);
    expect(Math.sin(w.facing)).toBeGreaterThan(0.95);
  });

  it('자리가 아주 조금 움직인 것으로는 걷지 않는다', () => {
    const w = new Walker(); w.teleport(0, 0, 0);
    run(w, 1, () => w.seek(0.2, 0, 0, 1 / 60, free));
    expect(w.x).toBe(0);
  });

  it('집(원점 둘레 막힌 원)을 사이에 두어도 돌아서 도착한다', () => {
    const house = (x: number, y: number) => { const r = Math.hypot(x, y); return r < 5 ? { wx: (x / r) * 5, wy: (y / r) * 5 } : { wx: x, wy: y }; };
    const w = new Walker(); w.teleport(0, 6, 0);
    run(w, 12, () => w.seek(0.01, -6, 0, 1 / 60, house));
    expect(Math.hypot(w.x, w.y + 6)).toBeLessThan(0.5);
  });
});

describe('followBearing: 대형은 조금 둘러볼 때 돌지 않는다', () => {
  it('30° 안이면 그대로, 넘거나 걷는 중이면 조준 방위로', () => {
    expect(followBearing(0, 0.3, false)).toBe(0);
    expect(followBearing(0, 0.8, false)).toBe(0.8);
    expect(followBearing(0, 0.3, true)).toBe(0.3);
    expect(followBearing(0.1, 2 * Math.PI - 0.1, false)).toBe(0.1);
  });
});

describe('walkClip: 발이 미끄러지지 않게 걸음 빠르기를 속도에 맞춘다', () => {
  it('빠를수록 보폭을 키우고 빨리 돌려 발 속도 = 이동 속도', () => {
    for (const v of [0.9, 2, 3.6]) {
      const c = walkClip(v);
      expect(c.rate * c.stride * 0.9).toBeCloseTo(v, 5);
    }
    expect(walkClip(3.6).stride).toBeGreaterThan(walkClip(1).stride);
  });
});

describe('발 디딤: 클립 진행률이 접지 시점을 지날 때만 울린다', () => {
  it('경계에 멈추거나 다음 프레임으로 넘어갈 때 중복되지 않는다', () => {
    for (const at of [.21, .74]) {
      expect(crossedFootfall(at - .01, at)).toBe(true);
      expect(crossedFootfall(at, at)).toBe(false);
      expect(crossedFootfall(at, at + .01)).toBe(false);
    }
  });

  it('클립이 한 바퀴 돌아도 그 사이 밟은 발만 센다', () => {
    expect(crossedFootfall(.8, .1)).toBe(false);
    expect(crossedFootfall(.7, .1)).toBe(true);
    expect(crossedFootfall(.9, .3)).toBe(true);
  });
});
