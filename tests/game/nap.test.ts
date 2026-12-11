import { describe, expect, it } from 'vitest';
import { Blackout, FADE_OUT, SHOW_SECONDS, napCamera, wakes } from '../../src/nap';

const still = { charging: false, firePressed: false, moveX: 0, moveY: 0, slots: [] as number[], openTree: false };
const run = (b: Blackout, s: number) => { for (let t = 0; t < s; t += 0.02) b.update(0.02); };

describe('판 사이의 검은 화면', () => {
  it('까매져서 기다리다, 자는 모습을 비추고, 밝아진다', () => {
    const b = new Blackout();
    expect(b.dark).toBe(0);
    b.close();
    run(b, FADE_OUT + 3);
    expect([b.dark, b.spot, b.showing]).toEqual([1, 0, false]);
    b.reopen(true);
    expect(b.showing).toBe(true);
    run(b, 1);
    expect([b.dark, b.spot, b.showing]).toEqual([1, 1, true]);
    run(b, SHOW_SECONDS + 1);
    expect([b.dark, b.spot, b.showing]).toEqual([0, 0, false]);
  });
  it('자는 모습 없이 밝아질 수도 있고, 까매진 적 없으면 아무것도 안 한다', () => {
    const b = new Blackout();
    b.reopen(true);
    expect([b.dark, b.showing]).toEqual([0, false]);
    b.close(); run(b, 1); b.reopen(false);
    expect([b.dark, b.showing]).toEqual([1, false]);
    run(b, 1);
    expect(b.dark).toBe(0);
  });
  it('깨우면 바로 밝아진다', () => {
    const b = new Blackout();
    b.close(); run(b, 1); b.reopen(true); run(b, 0.8); b.wake();
    expect(b.showing).toBe(false);
    run(b, 0.6);
    expect(b.dark).toBe(0);
  });
  it('쏘거나 걷거나 동료를 부르면 깬다', () => {
    expect(wakes(still)).toBe(false);
    for (const s of [{ charging: true }, { firePressed: true }, { moveX: 1 }, { moveY: -1 }, { slots: [1] }, { openTree: true }]) expect(wakes({ ...still, ...s })).toBe(true);
  });
  it('카메라는 늘 앞쪽 위에 있다', () => {
    for (const t of [0, 1, 9]) { expect(napCamera(t).ahead).toBeGreaterThan(1); expect(napCamera(t).up).toBeGreaterThan(1); }
  });
});
