import { describe, expect, it } from 'vitest';
import { BeastFlight, SOLO_SECONDS, SQUAD_FIRE, SQUAD_MERGE, SQUAD_RATE, SQUAD_WHIP, TEAM_RATE, awakenCamera, awakenPhase, beastCamera, beastPhase, beastSeconds, rushEye, squadRelease } from '../../src/beast-phase';
import { guardianEyes, guardianSize } from '../../src/guardian-size';
import { RUSH_GAP, RUSH_HIT, guardianRush, rushClose, rushScale } from '../../src/team-rush';
import { CLASS_ORDER, type ClassId } from '../../src/sim/types';
import { chaseView, TEAM_SIDE } from '../../src/chase';

const BEAST_SECONDS = beastSeconds(3), GROUP = 3 * RUSH_GAP;
const at = (s: number) => beastPhase(s, 3);

describe('신수 연출의 박자', () => {
  it('새로 만든 뒤에도 2·3인의 전체 길이는 예전과 같다(0.1초 안)', () => {
    for (const [count, before] of [[2, 2 * .6 + 1.78], [3, 3 * .6 + 1.78]]) expect(Math.abs(beastSeconds(count) - before) / TEAM_RATE).toBeLessThan(.1);
  });

  it('둘·셋은 화면을 끊지 않고 이어 찍는다: 홀로 비추는 칸이 없고 길을 재는 시각이 끝까지 흐른다', () => {
    for (let s = 0; s <= BEAST_SECONDS; s += .05) expect([at(s).solo, at(s).rush]).toEqual([-1, s]);
    expect(at(BEAST_SECONDS + 1).rush).toBe(BEAST_SECONDS);
    expect(beastPhase(.3, 4, true).rush).toBeUndefined();
  });

  it('다 튀어나올 때까지는 온전한 신수, 나선은 아직 없다', () => {
    const p = at(GROUP + 0.2);
    expect([p.grow, p.light, p.twist]).toEqual([1, 0, 0]);
  });

  it('빛으로 변하고 나서 나선으로 꼬이고, 끝나면 나선만 남는다', () => {
    const mid = at(GROUP + 0.7);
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

  it.each([1, 2, 3])('%i마리: 카메라 한 대가 정면에서 한 방향으로만 돌아 발사 사선에 안착하고, 자리도 화각도 기울기도 튀지 않는다', count => {
    const cast = CLASS_ORDER.slice(0, count), first = beastCamera(0, cast), step = .02;
    expect(Math.atan2(first.right, first.ahead)).toBeLessThan(.5);
    let last = first;
    for (let s = step; s <= beastSeconds(count); s += step) {
      const c = beastCamera(s, cast), turn = Math.atan2(c.right, c.ahead) - Math.atan2(last.right, last.ahead);
      expect(turn).toBeGreaterThanOrEqual(-1e-6);
      expect(turn).toBeLessThan(.12);
      expect(Math.abs(Math.hypot(c.ahead, c.right) - Math.hypot(last.ahead, last.right))).toBeLessThan(.5);
      expect(Math.abs(c.fov! - last.fov!)).toBeLessThan(2.2);
      expect(Math.abs(c.roll! - last.roll!)).toBeLessThan(.05);
      last = c;
    }
    const end = beastCamera(beastSeconds(count), cast), chase = chaseView(0);
    expect(end.ahead).toBeCloseTo(-chase.back);
    expect(end.up).toBeCloseTo(chase.up * .85);
    expect(end.look).toBeCloseTo(chase.ahead);
    expect(end.right).toBeCloseTo(chase.back * TEAM_SIDE);
    expect(end.fov).toBeCloseTo(0);
    expect(end.roll).toBeCloseTo(0);
  });
});

describe('둘·셋의 신수가 렌즈로 덮쳐 오는 길', () => {
  const cases = CLASS_ORDER.flatMap(cls => [1, 2, 3, 4, 5].map(level => [cls, level] as const));
  const seen = (cls: ClassId, level: number, u: number, i = 0, cast: ClassId[] = [cls, 'sword']) => {
    const s = i * RUSH_GAP + u, eye = rushEye(s, i, cast, 1.2);
    return { eye, at: guardianRush(cls, s, i, cast.length, eye, level)! };
  };

  it.each(cases)('%s %i레벨: 닿는 순간 두 눈이 렌즈 앞 화면 안에 있고 렌즈를 뚫지 않는다', (cls, level) => {
    for (const u of [RUSH_HIT, RUSH_HIT + .1]) {
      const { eye, at } = seen(cls, level, u), face = guardianEyes(cls, level), k = rushScale(level);
      const up = (face.up * Math.cos(at.pitch) + face.ahead * Math.sin(at.pitch)) * k, ahead = (face.ahead * Math.cos(at.pitch) - face.up * Math.sin(at.pitch)) * k;
      const x = at.x - Math.sin(at.yaw) * ahead, z = at.z - Math.cos(at.yaw) * ahead, y = at.y + up;
      const flat = Math.hypot(eye.x, eye.z), fx = -eye.x / flat, fz = -eye.z / flat;
      const depth = (x - eye.x) * fx + (z - eye.z) * fz, side = (z - eye.z) * fx - (x - eye.x) * fz;
      expect(depth, '깊이').toBeGreaterThan(.7);
      expect(depth, '깊이').toBeLessThan(5);
      expect(Math.abs(side) / depth, '좌우').toBeLessThan(.75);
      expect((y - eye.y) / depth, '높이').toBeGreaterThan(-.1);
      expect((y - eye.y) / depth, '높이').toBeLessThan(.6);
    }
  });

  it.each([1, 2, 3])('%i마리: 몇 번째로 나오든 날아가는 방향으로 달려온다. 카메라는 앞에서 모두 맞은 뒤에야 휘돈다', count => {
    const cast = CLASS_ORDER.slice(0, count);
    for (let i = 0; i < count; i++) for (const cls of CLASS_ORDER) for (let u = .05; u < RUSH_GAP; u += .02) {
      const s = i * RUSH_GAP + u, eye = rushEye(s, i, cast, 1.2), now = guardianRush(cls, s, i, count, eye)!, next = guardianRush(cls, s + .01, i, count, rushEye(s + .01, i, cast, 1.2))!;
      expect(Math.atan2(Math.abs(eye.x), -eye.z), '카메라').toBeLessThan(.35);
      expect(next.z - now.z, `${cls} ${i} ${u.toFixed(2)}`).toBeLessThan(.08);          // 앞은 -z: 옆으로 비킬 때 말고는 물러서지 않는다
      if (u >= RUSH_HIT) expect(Math.abs(Math.sin(now.yaw))).toBeLessThan(.6);
    }
  });

  it.each(cases)('%s %i레벨: 스쳐 지나갈 때 몸통이 렌즈를 뚫지 않는다', (cls, level) => {
    const k = rushScale(level), { size, length } = guardianSize(cls, level);
    for (let u = RUSH_HIT; u < RUSH_GAP + .3; u += .01) {
      const { eye, at } = seen(cls, level, u), face = guardianEyes(cls, level);
      for (let f = -.9; f <= 1.05; f += .15) {
        // 코끝(1)에서 꼬리(-)까지 등뼈를 따라 잰다
        const ahead = f * face.ahead / length * length * k, up = face.up * k * .75;
        const x = at.x - Math.sin(at.yaw) * ahead, z = at.z - Math.cos(at.yaw) * ahead;
        expect(Math.hypot(x - eye.x, at.y + up - eye.y, z - eye.z), `u ${u.toFixed(2)} f ${f.toFixed(2)}`).toBeGreaterThan(.75 * size * k);
      }
    }
  });

  it('자랄수록 렌즈 앞의 얼굴도, 함께 달리는 몸도 커진다', () => {
    for (const cls of CLASS_ORDER) for (let level = 2; level <= 5; level++) {
      const grown = guardianSize(cls, level).size * rushScale(level), young = guardianSize(cls, level - 1).size * rushScale(level - 1);
      expect(grown).toBeGreaterThan(young);
      expect(grown / rushClose(cls, level)).toBeGreaterThan(young / rushClose(cls, level - 1));
    }
  });

  it.each(CLASS_ORDER)('%s: 빛에서 나와 제 줄로 들어설 때까지 이어진 길을 난다', cls => {
    expect(guardianRush(cls, RUSH_GAP - .01, 1, 2, rushEye(RUSH_GAP, 1, [cls, cls], 1.2))).toBeNull();
    const { at: born, eye } = seen(cls, 5, 0);
    expect([born.melt, born.hold]).toEqual([1, 1]);
    expect(Math.hypot(born.x - eye.x, born.z - eye.z)).toBeGreaterThan(Math.hypot(eye.x, eye.z));   // 빛 뒤에서 나온다
    let last = born;
    for (let u = .01; u < 2 * RUSH_GAP + .5; u += .01) {
      const { at } = seen(cls, 5, u);
      if (at.hold > .02) expect(Math.hypot(at.x - last.x, at.y - last.y, at.z - last.z)).toBeLessThan(1.6);
      expect(at.hold).toBeLessThanOrEqual(last.hold);
      last = at;
    }
    expect([last.hold, last.melt]).toEqual([0, 0]);
  });
});

describe('개방 화면에서 홀로 튀어나온 신수', () => {
  it.each(CLASS_ORDER)('%s: 얼굴이 보이는 앞쪽에서 맞아 스쳐 가는 동안 멈추지 않는다', (cls) => {
    const at = (k: number) => awakenCamera(k * SOLO_SECONDS, cls);
    expect(at(0).ahead).toBeGreaterThan(0);
    expect(at(.5).ahead).toBeLessThan(at(0).ahead);
    for (let k = .02; k < .98; k += .02) {
      const a = at(k), b = at(k + .02);
      expect(Math.hypot(a.ahead - b.ahead, a.right - b.right, a.up - b.up)).toBeGreaterThan(.003);
    }
    expect(awakenPhase(.3)).toMatchObject({ solo: 0, light: 0, twist: 0 });
    expect(awakenPhase(.3).shot).toBeCloseTo(.5);
  });
});

describe('BeastFlight: 판에서 신수가 나는 구간', () => {
  it('기술이 생기기 전 프레임부터 제 속도로 잡아 두고, 다 날면 놓는다', () => {
    const f = new BeastFlight();
    f.start(3);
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
    f.start(3);
    f.start(0);
    f.update(null, false);
    expect([f.holdsSpeed, f.skippable]).toEqual([false, false]);
  });

  it('신수 파일이 없어 기술만 날면 곧바로 놓는다', () => {
    const f = new BeastFlight();
    f.start(3);
    f.update(null, true);
    expect(f.holdsSpeed).toBe(false);
  });

  it('카메라가 뒤로 돌기 전에 끊기면 그 프레임만 카메라를 끊어 넘긴다', () => {
    const f = new BeastFlight();
    f.start(3);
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
