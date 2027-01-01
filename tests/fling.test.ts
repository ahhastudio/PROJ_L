import { describe, expect, it } from 'vitest';
import { ageGusts, flinchAt, flingKind, flingSize, launchFling, newFlinch, passShare, passTurn, stepFling, type Blast, type Fling, type FlingInit, type Wind } from '../src/fling';

const base: FlingInit = { kind: 'char', type: 'goblin', x: 0, y: 50, height: 1.3, bearing: 0, lateral: .5, yaw: 0, zeal: 1, seed: .3 };
const fly = (f: Fling, seconds: number, dx = 0, dy = 0): number => { let top = 0; for (let t = 0; t < seconds - 1e-6; t += 1 / 60) { stepFling(f, 1 / 60, dx, dy); top = Math.max(top, f.h); } return top; };
const wind = (o: Partial<Wind> = {}): Wind => ({ id: 0, ox: 0, oy: 0, bearing: 0, sin: 0, cos: 1, d: 60, x: 0, halfWidth: 2, speed: 100, since: 0, zeal: 1, cls: 'sword', alive: true, ...o });

describe('맞은 몸이 날아가는 길', () => {
  it('직업마다 맞은 모양이 다르다', () => {
    expect((['sword', 'archer', 'mage', 'union', 'defense'] as const).map(flingKind)).toEqual(['slice', 'shock', 'char', 'swept', 'char']);
  });

  it('검은 노드가 자란 뒤에야 몸을 두 조각으로 가르고, 두 조각은 벌어진다', () => {
    expect(launchFling({ ...base, kind: 'slice', zeal: 0 })).toHaveLength(1);
    const [a, b] = launchFling({ ...base, kind: 'slice' });
    expect([a.half, b.half]).toEqual([1, -1]);
    fly(a, .3); fly(b, .3);
    expect(Math.hypot(a.x - b.x, a.y - b.y, a.h - b.h)).toBeGreaterThan(.6);
  });

  it('맞는 순간 굳었다가, 노드가 자랄수록 높이 뜬다', () => {
    const [f] = launchFling(base);
    fly(f, f.freeze - .01);
    expect([f.x, f.y, f.angle]).toEqual([0, 50, 0]);
    const [weak] = launchFling({ ...base, zeal: 0 }), [strong] = launchFling(base);
    expect(fly(strong, .6)).toBeGreaterThan(fly(weak, .6) + .8);
  });

  it('먼 앞에서 맞은 몸은 0.3초 안에 기술 앞까지 끌려오되 땅에서 뒤로 가지 않는다', () => {
    // 카메라는 초속 1200m로 북쪽으로 간다
    const go = (reach: number) => { const [f] = launchFling({ ...base, y: 150, riding: true, reach }); let eye = 0, back = false; for (let i = 0; i < 18; i++) { const y = f.y; stepFling(f, 1 / 60, 0, 20); eye += 20; back ||= f.y < y - 1e-9; } return { gap: f.y - eye, back }; };
    expect(go(0).gap).toBeGreaterThan(120);
    expect(go(100).gap).toBeLessThan(70);
    expect(go(100).gap).toBeGreaterThan(20);
    expect(go(100).back).toBe(false);
  });

  it('키워 그린 몸은 그만큼 크고 높이 놓인다', () => {
    const [a] = launchFling(base), [b] = launchFling({ ...base, big: 2 });
    fly(a, .3); fly(b, .3);
    expect(flingSize(b)).toBeCloseTo(flingSize(a) * 2);
    expect(b.h - a.h).toBeCloseTo(base.height * .5);
  });

  it('땅에 부딪히면 튀어 오르고 바닥을 뚫지 않으며, 다 살면 크기가 0이다', () => {
    const [f] = launchFling({ ...base, kind: 'slice', zeal: 0 });
    let thuds = 0;
    for (let i = 0; i < 90; i++) { if (stepFling(f, 1 / 60) > 0) thuds++; expect(f.h).toBeGreaterThan(.3); }
    expect(thuds).toBeGreaterThan(0);
    f.t = f.life;
    expect(flingSize(f)).toBe(0);
  });

  it('아무리 빠른 기술도 실려 가는 몸을 금세 두고 가지 않는다', () => {
    for (const speed of [60, 200, 900]) {
      const [f] = launchFling({ ...base, riding: true });
      const y0 = f.y;
      fly(f, .4, 0, speed / 60);
      const behind = speed * .4 - (f.y - y0);
      expect(behind).toBeLessThan(14);
    }
    const [still] = launchFling(base);
    fly(still, .4, 0, 5);
    expect(still.y).toBeLessThan(54);
  });

  it('카메라로 날아오는 몸은 굳었다 출발해 제시간에 렌즈 곁에 닿으며 한 바퀴를 돈다', () => {
    const [near] = launchFling({ ...base, riding: true, pass: -1 }), [far] = launchFling({ ...base, riding: true, pass: -1, zeal: 0 });
    expect(near.pass!.side).toBeLessThan(0);
    expect(Math.abs(far.pass!.side)).toBeGreaterThan(Math.abs(near.pass!.side));
    near.t = near.freeze;
    expect(passShare(near)).toBe(0);
    near.t = near.pass!.seconds;
    expect(passShare(near)).toBeCloseTo(1);
    expect(passTurn(near)).toBeCloseTo(Math.PI * 2);
    const halves = launchFling({ ...base, kind: 'slice', riding: true, pass: 1 });
    expect(Math.sign(halves[0].pass!.side)).toBe(-Math.sign(halves[1].pass!.side));
  });
});

describe('살아 있는 무리의 들썩임', () => {
  const at = (x: number, y: number, w: Wind[], b: Blast[] = []) => ({ ...flinchAt(x, y, .5, w, b, newFlinch()) });

  it('스친 기술이 가던 쪽으로, 조금은 바깥으로 튀어 올랐다가 제자리로 돌아온다', () => {
    const hit = at(4, 45, [wind()]);
    expect(hit.on).toBe(true);
    expect(hit.hop).toBeGreaterThan(.3);
    expect(hit.dy).toBeGreaterThan(.9);
    expect(hit.dx).toBeGreaterThan(.2);
    expect(at(-4, 45, [wind()]).dx).toBeLessThan(-.2);
    expect(at(4, 45, [wind({ alive: false, since: 1.45 })]).on).toBe(false);
    expect(at(30, 45, [wind()]).on).toBe(false);
  });

  it('노드가 없으면 더 좁고 낮게 들썩인다', () => {
    expect(at(8, 45, [wind({ zeal: 0 })]).on).toBe(false);
    expect(at(3, 45, [wind({ zeal: 0 })]).hop).toBeLessThan(at(3, 45, [wind()]).hop * .5);
  });

  it('닥쳐오는 기술 앞에서 움찔하지만, 이미 끝난 기술에는 겁먹지 않는다', () => {
    const scared = at(0, 70, [wind()]);
    expect(scared.on).toBe(true);
    expect(scared.push).toBeLessThan(.4);
    expect(at(0, 70, [wind({ alive: false, since: .1 })]).on).toBe(false);
    expect(at(0, 120, [wind()]).on).toBe(false);
  });

  it('폭발의 바람은 가까운 쪽부터 번져 가며 폭심 반대쪽으로 민다', () => {
    const blast = (t: number): Blast[] => [{ x: 0, y: 0, radius: 4, t, zeal: 1 }];
    expect(at(0, 12, [], blast(.1)).on).toBe(false);
    const hit = at(0, 12, [], blast(.4));
    expect(hit.on).toBe(true);
    expect(hit.dy).toBeCloseTo(1);
    expect(at(0, 12, [], blast(2)).on).toBe(false);
  });

  it('끝난 바람과 폭발은 목록에서 빠진다', () => {
    const winds = [wind(), wind({ alive: false })], blasts: Blast[] = [{ x: 0, y: 0, radius: 4, t: 0, zeal: 1 }];
    ageGusts(winds, blasts, 3);
    expect(winds).toHaveLength(1);
    expect(blasts).toHaveLength(0);
  });
});
