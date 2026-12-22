import { describe, expect, it } from 'vitest';
import { ATTACK_SECONDS, STRIKE_AT, attackWeight, heroPose, kiPose, staffDirection, wrapSpin } from '../../src/render/hero-pose';
import { CLASS_ORDER } from '../../src/sim/types';

const times = Array.from({ length: 161 }, (_, i) => (i / 160) * ATTACK_SECONDS);

describe('용사의 공격 자세', () => {
  it('차지 자세에서 이어지고, 끝나면 제자리로 돌아온다', () => {
    for (const c of CLASS_ORDER) {
      expect(heroPose(c, 0)).toEqual(heroPose(c, -1));
      const e = heroPose(c, ATTACK_SECONDS);
      expect([e.up, e.step]).toEqual([0, 0]);
      expect(Math.abs(wrapSpin(e.spin))).toBeLessThan(0.01);
      expect(attackWeight(ATTACK_SECONDS)).toBe(0);
      expect(attackWeight(0)).toBe(0);
    }
  });
  it('튀지 않고 이어지며 땅에 박히지 않는다', () => {
    for (const c of CLASS_ORDER) {
      for (let i = 1; i < times.length; i++) {
        const a = heroPose(c, times[i - 1]), b = heroPose(c, times[i]);
        expect(Math.abs(b.spin - a.spin)).toBeLessThan(0.3);
        expect(b.up).toBeGreaterThanOrEqual(0);
        for (const v of [b.armR, b.armL, b.wy, b.wz]) expect(Math.hypot(...v)).toBeGreaterThan(0.1);
      }
    }
  });
  it('마법사는 차지 중 지팡이를 몸 앞에 세웠다가 발사 순간 앞으로 뻗는다', () => {
    const pose = heroPose('mage', 0);
    for (const w of [0, 0.25, 0.5, 0.7, 1]) {
      const [, y, z] = staffDirection(pose, w);
      const tilt = Math.atan2(z, y) + pose.lean * w;
      expect(tilt).toBeGreaterThan(0);
      expect(tilt).toBeLessThan(Math.PI / 12);
    }
    const strike = heroPose('mage', STRIKE_AT);
    expect(staffDirection(strike, 1)[2]).toBeGreaterThan(.8);
  });
  it('멈춰 있지 않다: 쏘는 순간 무기가 차지 때와 크게 다른 곳을 가리키거나 몸이 크게 움직인다', () => {
    for (const c of CLASS_ORDER) {
      const a = heroPose(c, 0), b = heroPose(c, STRIKE_AT + 0.02);
      const moved = Math.abs(b.spin - a.spin) + Math.abs(b.up - a.up) + Math.abs(b.step - a.step) + Math.abs(b.squash - a.squash) + Math.abs(b.lean - a.lean);
      expect(moved, c).toBeGreaterThan(0.5);
      expect(attackWeight(STRIKE_AT)).toBe(1);
    }
  });
});

describe('맨손으로 기를 쏘는 자세', () => {
  const forward = (v: readonly [number, number, number]) => v[2] / Math.hypot(...v);
  it('허리에 모았다가 앞으로 내지를 때까지 튀지 않고 이어진다', () => {
    for (const rear of [false, true]) {
      for (let p = 0; p < 2; p += .02) {
        const a = kiPose(rear, p), b = kiPose(rear, p + .02);
        for (const k of ['spin', 'lean', 'step', 'squash', 'head'] as const) expect(Math.abs(b[k] - a[k]), `${k} ${p}`).toBeLessThan(.06);
        for (const v of [b.armR, b.foreR, b.armL, b.foreL]) expect(Math.hypot(...v)).toBeGreaterThan(.1);
      }
      expect(kiPose(rear, -1)).toEqual(kiPose(rear, 0));
      expect(kiPose(rear, 9)).toEqual(kiPose(rear, 2));
    }
  });
  it('앞사람은 오른손 하나로, 뒷사람은 두 손으로 내지르고 얼굴은 늘 앞을 본다', () => {
    const lead = kiPose(false, 2), rear = kiPose(true, 2);
    for (const v of [lead.armR, lead.foreR, rear.armR, rear.foreR, rear.armL, rear.foreL]) expect(forward(v)).toBeGreaterThan(.9);
    expect(forward(lead.armL)).toBeLessThan(0);
    for (const r of [false, true]) for (let p = 0; p <= 2; p += .1) { const { spin, head } = kiPose(r, p); expect(Math.abs(spin + head)).toBeLessThan(.2); }
  });
});
