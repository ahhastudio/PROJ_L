import { describe, expect, it } from 'vitest';
import { StowGate, insetRect } from '../../src/barrage';
import { GAME_DATA as D } from '../../src/sim/data';
import { newProgress } from '../../src/sim/progress';
import { computeStats } from '../../src/sim/stats';

const idle = { firePressed: false, moveX: 0, moveY: 0 };

describe('연속공격', () => {
  it('노드를 찍은 만큼 작은 창을 띄울 수 있다', () => {
    const p = newProgress();
    expect(computeStats(p, D).barrage ?? 0).toBe(0);
    expect(computeStats({ ...p, levels: { lazy_barrage: 2 } }, D).barrage).toBe(2);
  });
  it('누르거나 움직이면 줄어든다', () => {
    const g = new StowGate();
    expect(g.update(idle)).toBe(false);
    expect(g.update({ ...idle, moveX: 1 })).toBe(true);
    g.reset();
    expect(g.update({ ...idle, firePressed: true })).toBe(true);
  });
  it('쏘기 전부터 누르고 있던 이동은 한 번 떼야 친다', () => {
    const g = new StowGate();
    expect(g.update({ ...idle, moveY: 1 })).toBe(false);
    g.update(idle);
    expect(g.update({ ...idle, moveY: 1 })).toBe(true);
  });
  it('화면 가득에서 시작해 화면 안의 겹치지 않는 작은 창이 된다', () => {
    for (const [W, H] of [[1600, 900], [2560, 1080], [844, 390], [390, 844]]) {
      expect(insetRect(1, 0, 0, W, H)).toEqual({ x: 0, y: 0, w: W, h: H });
      const r = [0, 1, 2].map((i) => insetRect(i, 1, 0, W, H));
      // 오른쪽 끝의 둥근 단추 줄(스킬·지도·자동 발사)을 가리지 않게 64px 넘게 비운다
      for (const a of r) { expect(a.x).toBeGreaterThan(W / 2); expect(a.x + a.w).toBeLessThan(W - 64); expect(a.y + a.h).toBeLessThan(H); }
      expect(r[0].y + r[0].h).toBeLessThan(r[1].y);
      expect(insetRect(0, 1, 1, W, H).w).toBe(0);
    }
  });
});
