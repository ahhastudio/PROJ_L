import { describe, expect, it } from 'vitest';
import { GUARDIAN_ENTRY, SQUAD_BEATS, SQUAD_SECONDS, layoutSquad, squadLayout, squadSeconds, squadTurn } from '../../src/render/squad-cut';
import { cutPunch, type CutPunch } from '../../src/union-cinema';
import { SQUAD_CUT, cutActProgress, cutHug, cutInSeconds } from '../../src/spectacle';
import { GAME_DATA } from '../../src/sim/data';

const T = cutInSeconds(4, GAME_DATA.balance.spectacle);
const aspects = [16 / 9, 9 / 16];
/** 컷인이 시작된 뒤 seconds초의 배치 */
const at = (seconds: number, lead = 3, aspect = 16 / 9, joined = true) => {
  const act = cutActProgress(4, seconds / T);
  return layoutSquad(act, lead, lead < 0 ? 0 : cutHug(4, act), aspect, joined, squadLayout());
};
const numbers = (seconds: number, lead: number, aspect: number, joined: boolean): number[] => {
  const l = at(seconds, lead, aspect, joined);
  return [...l.cell, ...l.gate, ...l.beat, l.joint, l.drive].flatMap((v) => v.toArray());
};

describe('4인 컷인의 네 칸', () => {
  it('박자표는 컷인 길이와 소리의 때에 맞는다', () => {
    expect(SQUAD_SECONDS).toBeCloseTo(T);
    expect(cutActProgress(4, SQUAD_BEATS.land[2] / T)).toBeCloseTo(.19, 2);   // director.ts의 'echo'
    expect(squadSeconds(SQUAD_CUT.eyes)).toBeCloseTo(SQUAD_BEATS.lock);
    expect(squadSeconds(SQUAD_CUT.cry)).toBeCloseTo(SQUAD_BEATS.roar[0]);
    expect(squadSeconds(GUARDIAN_ENTRY)).toBeCloseTo(SQUAD_BEATS.burst);
    const all = [...SQUAD_BEATS.land, ...SQUAD_BEATS.surge, SQUAD_BEATS.lock, ...SQUAD_BEATS.roar, ...SQUAD_BEATS.pound, SQUAD_BEATS.burst, ...SQUAD_BEATS.ram.map((s) => s + SQUAD_BEATS.burst)];
    // 박자가 꼬리를 물어 어느 순간에도 0.2초 넘게 쉬지 않는다
    for (let i = 1; i < all.length; i++) { expect(all[i]).toBeGreaterThan(all[i - 1]); if (i !== 1) expect(all[i] - all[i - 1]).toBeLessThan(.26); }
  });

  it('칸이 부딪히고 포효하는 순간마다 화면을 당기며 흔든다', () => {
    const p: CutPunch = { zoom: 1, shake: 0 };
    for (const beat of [...SQUAD_BEATS.land, SQUAD_BEATS.lock, ...SQUAD_BEATS.roar, ...SQUAD_BEATS.pound, SQUAD_BEATS.burst]) {
      const before = cutPunch(4, (beat - .008) / T, T, p).shake, after = cutPunch(4, (beat + .008) / T, T, p).shake;
      expect(after).toBeGreaterThan(before);
      expect(after).toBeGreaterThan(.35);
    }
  });

  it.each(aspects)('주인공의 마지막 얼굴에서 시작해 동료의 칸이 하나씩 꽂힌다(화면비 %f)', (aspect) => {
    for (const lead of [0, 1, 2, 3]) {
      const first = at(0, lead, aspect);
      expect(first.cell[lead].x).toBeCloseTo(.5, 1);
      expect(first.cell[lead].y).toBeCloseTo(.5, 1);
      expect(first.cell[lead].z).toBeCloseTo(1, 1);
      expect(first.cell[lead].w).toBeCloseTo(0);
      const landed = (s: number) => at(s, lead, aspect).gate.filter((g, i) => i !== lead && Math.hypot(g.x, g.y) < 1e-6).length;
      expect(landed(0)).toBe(0);
      SQUAD_BEATS.land.forEach((s, n) => { expect(landed(s - .01)).toBe(n); expect(landed(s + .01)).toBe(n + 1); });
    }
  });

  it('포효는 주인공부터 한 바퀴 돌고, 그 전에는 모두 숨을 죽인다', () => {
    for (const lead of [0, 1, 2, 3]) {
      expect([0, 1, 2, 3].map((i) => squadTurn(i, lead)).sort()).toEqual([0, 1, 2, 3]);
      expect(squadTurn(lead, lead)).toBe(0);
      const loud = (s: number) => at(s, lead).beat.filter((b) => b.w === 0 && b.x > .7).length;
      expect(at(SQUAD_BEATS.roar[0] - .01, lead).beat.every((b) => b.w > .9)).toBe(true);
      SQUAD_BEATS.roar.forEach((s, n) => expect(loud(s + .01)).toBe(n + 1));
    }
  });

  it.each([[16 / 9, true], [16 / 9, false], [9 / 16, true]])('어느 순간에도 멈추지 않고, 값은 늘 유한하다(화면비 %f, 네 신수 %s)', (aspect, joined) => {
    for (const lead of [-1, 0, 3]) {
      let last = numbers(.14, lead, aspect, joined);
      for (let s = .14 + 1 / 30; s < T + .3; s += 1 / 30) {
        const now = numbers(s, lead, aspect, joined);
        expect(now.every(Number.isFinite)).toBe(true);
        // 흐르는 시계(마지막 두 값)를 빼고도 배치가 움직인다
        const moved = now.slice(0, -2).reduce((sum, v, i) => sum + Math.abs(v - last[i]), 0);
        expect(moved, `${s.toFixed(2)}초`).toBeGreaterThan(.02);
        last = now;
      }
    }
  });

  it('신수가 나온 뒤 칸의 가운데는 제 사분면을 지켜 전투 카메라로 이어진다', () => {
    for (const aspect of aspects) for (let s = SQUAD_BEATS.burst; s < T + .3; s += .02) at(s, 3, aspect).cell.forEach((c, i) => {
      expect(Math.abs(c.x - (i & 1 ? .75 : .25))).toBeLessThan(.09);
      expect(Math.abs(c.y - (i < 2 ? .75 : .25))).toBeLessThan(.09);
    });
  });
});
