import { describe, expect, it } from 'vitest';
import { BeastFlight, SOLO_SECONDS, SQUAD_FIRE, SQUAD_MERGE, SQUAD_RATE, SQUAD_WHIP, beastCamera, beastPhase, beastSeconds, squadRelease } from '../../src/beast-phase';
import { CLASS_ORDER } from '../../src/sim/types';
import { chaseView, TEAM_SIDE } from '../../src/chase';

const BEAST_SECONDS = beastSeconds(4), GROUP = 4 * SOLO_SECONDS;
const at = (s: number) => beastPhase(s, 4);

describe('신수 연출의 박자', () => {
  it('신수를 하나씩 차례로 비춘 뒤 다 같이 달린다', () => {
    expect([0, 1, 2, 3].map((i) => at((i + 0.5) * SOLO_SECONDS).solo)).toEqual([0, 1, 2, 3]);
    expect(at(GROUP + 0.1).solo).toBe(-1);
    expect(beastPhase(0.1, 1).solo).toBe(0);
    expect(beastPhase(SOLO_SECONDS + 0.1, 1).solo).toBe(-1);
  });

  it('다 같이 달릴 때는 온전한 신수, 나선은 아직 없다', () => {
    const p = at(GROUP + 0.5);
    expect([p.grow, p.light, p.twist]).toEqual([1, 0, 0]);
  });

  it('빛으로 변하고 나서 나선으로 꼬이고, 끝나면 나선만 남는다', () => {
    const mid = at(GROUP + 1.0);
    expect(mid.light).toBeGreaterThan(mid.twist);
    const end = at(BEAST_SECONDS);
    expect([end.grow, end.light, end.twist]).toEqual([1, 1, 1]);
    expect(at(Infinity)).toEqual(end);
  });

  it('진행은 뒤로 가지 않는다', () => {
    let last = at(0);
    for (let s = 0; s <= BEAST_SECONDS + 0.2; s += 0.02) {
      const p = at(s);
      for (const k of ['light', 'twist'] as const) {
        expect(p[k]).toBeGreaterThanOrEqual(last[k]);
        expect(p[k]).toBeLessThanOrEqual(1);
      }
      last = p;
    }
  });

  it.each([2, 3])('%i인 개별 컷 이후 측면에서 발사 사선까지 돌고 그 각도를 유지한다', count => {
    const cast = CLASS_ORDER.slice(0, count), start = count * SOLO_SECONDS;
    for (let i = 0; i < count; i++) expect(beastCamera((i + .5) * SOLO_SECONDS, cast).right).toBeGreaterThan(6);
    const side = beastCamera(start + .2, cast);
    expect(side.ahead).toBeCloseTo(0);
    expect(side.right).toBeGreaterThan(10);
    let angle = 0;
    for (let s = start; s < beastSeconds(count); s += .03) {
      const c = beastCamera(s, cast), yaw = Math.atan2(-c.ahead, c.right);
      expect(yaw).toBeGreaterThanOrEqual(angle - 1e-6);
      expect(yaw).toBeLessThanOrEqual(Math.atan(1 / TEAM_SIDE) + 1e-6);
      angle = yaw;
    }
    const end = beastCamera(beastSeconds(count), cast), chase = chaseView(0);
    expect(end.ahead).toBeCloseTo(-chase.back);
    expect(end.up).toBeCloseTo(chase.up * .85);
    expect(end.look).toBeCloseTo(chase.ahead);
    expect(end.right).toBeCloseTo(chase.back * TEAM_SIDE);
  });
});

describe('홀로 튀어나온 신수의 카메라', () => {
  it.each(CLASS_ORDER)('%s: 얼굴이 보이는 앞쪽에서 맞아 스쳐 가는 동안 멈추지 않고, 기울기와 광각이 빠르게 풀린다', (cls) => {
    const at = (k: number) => beastCamera(k * SOLO_SECONDS, [cls, 'priest', 'mage']), first = at(0), mid = at(.5);
    expect(first.ahead).toBeGreaterThan(0);
    expect(mid.ahead).toBeLessThan(first.ahead);
    expect(first.fov!).toBeGreaterThan(10);
    expect(mid.fov!).toBeLessThan(3);
    expect(Math.abs(first.roll!)).toBeGreaterThan(Math.abs(mid.roll!));
    for (let k = .02; k < .98; k += .02) {
      const a = at(k), b = at(k + .02);
      expect(Math.hypot(a.ahead - b.ahead, a.right - b.right, a.up - b.up)).toBeGreaterThan(.003);
    }
  });
  it.each([2, 3])('%i인: 신수들이 함께 달릴 때는 낮게 올려다보고, 추적 구도로 넘어갈 때 화각과 기울기가 튀지 않는다', (count) => {
    const cast = CLASS_ORDER.slice(0, count), run = beastCamera(count * SOLO_SECONDS + .1, cast), end = beastCamera(beastSeconds(count), cast);
    expect(run.up).toBeLessThan(run.lookY);
    expect(end.fov).toBeCloseTo(0);
    expect(end.roll).toBeCloseTo(0);
  });
});

describe('BeastFlight: 판에서 신수가 나는 구간', () => {
  it('기술이 생기기 전 프레임부터 제 속도로 잡아 두고, 다 날면 놓는다', () => {
    const f = new BeastFlight();
    f.start(4);
    f.update(null, false);
    expect([f.holdsSpeed, f.skippable]).toEqual([true, false]);
    f.update(0, true);
    expect([f.holdsSpeed, f.skippable]).toEqual([true, true]);
    f.update(BEAST_SECONDS - 0.01, true);
    expect(f.holdsSpeed).toBe(true);
    f.update(null, true);
    expect([f.holdsSpeed, f.skippable, f.cutsBack]).toEqual([false, false, false]);
  });

  it('열린 신수가 없는 판은 잡지 않는다', () => {
    const f = new BeastFlight();
    f.start(4);
    f.start(0);
    f.update(null, false);
    expect([f.holdsSpeed, f.skippable]).toEqual([false, false]);
  });

  it('신수 파일이 없어 기술만 날면 곧바로 놓는다', () => {
    const f = new BeastFlight();
    f.start(4);
    f.update(null, true);
    expect(f.holdsSpeed).toBe(false);
  });

  it('카메라가 뒤로 돌기 전에 끊기면 그 프레임만 카메라를 끊어 넘긴다', () => {
    const f = new BeastFlight();
    f.start(4);
    f.update(0.4, true);
    f.update(null, true);
    expect(f.cutsBack).toBe(true);
    f.update(null, true);
    expect(f.cutsBack).toBe(false);
  });
});

describe('4인 합동기의 신수 대열', () => {
  it('세로 화면에서도 네 신수가 보이도록 물러나고 합체할 때는 홈 위치로 돌아온다', () => {
    const end = beastSeconds(4, true);
    const camera = (t: number, aspect: number) => beastCamera(t, CLASS_ORDER, true, aspect);
    expect(camera(0, .46).ahead).toBeGreaterThan(camera(0, 1.78).ahead * 2);
    expect(camera(end, .46)).toEqual(camera(end, 1.78));
    expect(camera(end, .46).lookY).toBeCloseTo(chaseView(0).lookY);
  });

  it.each([1, 2, 3, 4])('신수 %i마리가 정면에서 함께 달리고 카메라가 옆을 지나 사선에서 합쳐진다', count => {
    const cast = CLASS_ORDER.slice(0, count);
    const end = beastSeconds(count, true);
    expect(beastPhase(0, count, true)).toMatchObject({ solo: -1, grow: 1, light: 0 });
    const front = beastCamera(0, cast, true);
    expect(front.ahead).toBeGreaterThan(0);
    expect(front.right).toBeCloseTo(0);
    const mid = (SQUAD_WHIP + SQUAD_MERGE) / 2, side = beastCamera(mid, cast, true);
    expect(Math.abs(side.ahead)).toBeLessThan(6);
    expect(side.right).toBeGreaterThan(10);
    const behind = beastCamera(SQUAD_MERGE, cast, true);
    expect(behind.ahead).toBeLessThan(-10);
    expect(behind.right).toBeGreaterThan(0);
    expect(beastPhase(SQUAD_MERGE, count, true).light).toBe(0);
    expect(beastPhase(SQUAD_FIRE, count, true).twist).toBe(0);
    expect(beastPhase(end, count, true)).toMatchObject({ light: 1, twist: 1, leap: 0 });
    const rear = beastCamera(end, cast, true);
    expect(rear.ahead).toBeCloseTo(-chaseView(0).back);
    expect(rear.right).toBeCloseTo(chaseView(0).back * TEAM_SIDE);
    expect(rear.look).toBeCloseTo(chaseView(0).ahead);
    // 추적 카메라로 넘어가는 프레임에 화각이나 기울기가 튀지 않는다
    expect(rear.fov).toBeCloseTo(0);
    expect(rear.roll).toBeCloseTo(0);
    expect(rear.settle).toBe(1);
  });

  it('정면에서 덮쳐 온 뒤 순식간에 뒤로 돌고, 발사까지 멈춰 선 구도가 없다', () => {
    const end = beastSeconds(4, true), step = SQUAD_RATE / 60;
    const eye = (s: number) => { const c = beastCamera(s, CLASS_ORDER, true, 1.78); return [c.ahead, c.right, c.up] as const; };
    // 정면에서 뒤까지 도는 데 실제 0.4초를 넘기지 않는다
    expect((SQUAD_MERGE - SQUAD_WHIP) / SQUAD_RATE).toBeLessThan(.4);
    // 등장부터 발사까지 1.2초 안에 끝난다
    expect(end / SQUAD_RATE).toBeLessThan(1.2);
    for (let s = step; s < end - step; s += step) {
      const a = eye(s), b = eye(s + step), moved = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      expect(moved, `${s.toFixed(2)}`).toBeGreaterThan(.02);
      expect(moved, `${s.toFixed(2)}`).toBeLessThan(6);
      expect(a[2]).toBeGreaterThan(1);
    }
    expect(beastPhase(.5, 4, true).leap).toBeGreaterThan(.9);
    expect(beastPhase(0, 4, true).leap).toBe(0);
  });

  it('광선이 맺히기 전에는 배속하지 않고, 터지는 순간 비행 속도를 돌려준다', () => {
    expect(squadRelease(SQUAD_FIRE)).toBe(0);
    expect(squadRelease(beastSeconds(4, true))).toBe(1);
  });
});
