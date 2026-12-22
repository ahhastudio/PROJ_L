import { describe, expect, it } from 'vitest';
import { CutIn, cutInSeconds } from '../../src/spectacle';
import { GAME_DATA } from '../../src/sim/data';
import {
  IGNITE_BURST, RELEASE_AFTER, cutPunch, ignitionShot, impactRate, impactShot, muzzlePrint, printFrame, releaseShot, visualBlast, type CutPunch, type Shot,
} from '../../src/union-cinema';

const T = GAME_DATA.balance.spectacle, U = T.union;
const aspects = [16 / 9, 21 / 9, 4 / 3, 9 / 16];
const finite = (s: Shot): boolean => Object.values(s).every(Number.isFinite);
/** 눈에서 점(기준점 앞 0, 오른쪽 right, 위 up)까지의 화면 자리(기울기 무시, -1..1이면 화면 안). */
function seen(s: Shot, right: number, up: number, aspect: number, ahead = 0): { x: number; y: number; z: number } {
  const f = [s.lookAhead - s.ahead, s.lookRight - s.right, s.lookUp - s.up], n = Math.hypot(...f), d = f.map((v) => v / n);
  const h = Math.hypot(d[0], d[1]), side = [-d[1] / h, d[0] / h, 0];
  const top = [-d[0] * d[2] / h, -d[1] * d[2] / h, h];
  const v = [ahead - s.ahead, right - s.right, up - s.up], dot = (a: number[]) => a[0] * v[0] + a[1] * v[1] + a[2] * v[2];
  const z = dot(d), t = Math.tan(s.fov * Math.PI / 360);
  return { x: dot(side) / (z * t * aspect), y: dot(top) / (z * t), z };
}

describe('합동기 발동 샷', () => {
  it('용사들의 정면에서 땅 가까이 올려다본다', () => {
    for (const aspect of aspects) for (let k = 0; k <= 1; k += .05) {
      const s = ignitionShot(k, .4, .8, aspect);
      expect(finite(s)).toBe(true);
      expect(s.ahead).toBeGreaterThan(1);
      expect(s.up).toBeGreaterThan(.1);
      expect(s.up).toBeLessThan(1.1);
    }
  });
  it('카메라 한 대로 이어 찍는다: 프레임 사이에 눈도 초점도 튀지 않는다', () => {
    const step = 1 / 60 / U.igniteSeconds;
    for (const aspect of aspects) for (const span of [.6, 1.7]) {
      let a = ignitionShot(0, .3, span, aspect), last = Infinity;
      for (let k = step; k <= 1; k += step) {
        const b = ignitionShot(k, .3, span, aspect);
        const eye = Math.hypot(b.ahead - a.ahead, b.right - a.right, b.up - a.up);
        expect(eye).toBeLessThan(.3 * (aspect < 1 ? 2.2 : 1));
        // 속도도 이어진다: 한 프레임에 갑자기 출발하거나 멈추지 않는다
        if (last < Infinity) expect(Math.abs(eye - last)).toBeLessThan(.03 * (aspect < 1 ? 2.2 : 1));
        expect(Math.abs(b.fov - a.fov)).toBeLessThan(2);
        expect(Math.abs(b.roll - a.roll)).toBeLessThan(.02);
        last = eye; a = b;
      }
    }
  });
  it('용사들 앞을 한 방향으로 돌아 마지막에는 주인공 얼굴로 파고든다', () => {
    const around = (k: number) => { const s = ignitionShot(k, .6, .8, 16 / 9); return Math.atan2(s.right - s.lookRight, s.ahead); };
    for (let k = .02; k <= 1; k += .02) expect(around(k)).toBeLessThanOrEqual(around(k - .02) + 1e-9);
    expect(around(0)).toBeGreaterThan(.3);
    expect(around(1)).toBeLessThan(-.2);
    const end = ignitionShot(1, .6, .8, 16 / 9);
    expect(end.lookRight).toBeCloseTo(0);
    expect(end.ahead).toBeLessThan(ignitionShot(.7, .6, .8, 16 / 9).ahead);
  });
  it('자리를 잡은 뒤에는 대형 양 끝의 가슴이 모두 화면 안에 있다', () => {
    for (const aspect of [16 / 9, 4 / 3]) for (const span of [.6, 1.1, 1.7]) for (const k of [.3, .4, IGNITE_BURST + .12, .75]) {
      const s = ignitionShot(k, .2, span, aspect);
      for (const x of [.2 - span, .2 + span]) {
        const p = seen(s, x, .9, aspect);
        expect(p.z).toBeGreaterThan(0);
        expect(Math.abs(p.x), `${aspect} ${span} ${k} ${x}`).toBeLessThan(1);
        expect(Math.abs(p.y)).toBeLessThan(1);
      }
    }
  });
});

describe('합동기 발사 샷', () => {
  it('점점 빨라지며 파고들고, 쏜 뒤에도 물러나지 않은 채 화각만 터진다', () => {
    const at = (t: number) => releaseShot(t, .17, 0, .8, 16 / 9), dist = (t: number) => { const s = at(t); return Math.hypot(s.ahead, s.right - s.lookRight); };
    expect(dist(0)).toBeGreaterThan(dist(.17) * 2);
    expect(dist(.05) - dist(.1)).toBeLessThan(dist(.12) - dist(.17));
    let last = Infinity;
    for (let t = 0; t <= .17 + RELEASE_AFTER; t += .01) { expect(dist(t)).toBeLessThanOrEqual(last + 1e-9); last = dist(t); }
    expect(at(.17).fov).toBeLessThan(at(0).fov);
    expect(at(.3).fov).toBeGreaterThan(at(.17).fov + 15);
    expect(finite(at(Number.NaN))).toBe(true);
  });
  it('흑백 컷은 실제 속도에서 보일 만큼 길고 비행 전에 끝난다', () => {
    const n = Array.from({ length: 60 }, (_, i) => muzzlePrint(i / 60)).filter(Boolean).length;
    expect(n).toBeGreaterThanOrEqual(6);
    expect(muzzlePrint(RELEASE_AFTER)).toBe(0);
    expect(muzzlePrint(-.01)).toBe(0);
  });
});

describe('합동기 명중 샷', () => {
  it('기술이 비워 놓은 길 뒤쪽에서 보고, 가라앉은 뒤에는 떠올라 버섯구름까지 담는다', () => {
    for (const r of [8, 15, 25, 55]) {
      const R = visualBlast(r), hit = impactShot(0, U.freezeSeconds, R, 3, 16 / 9), end = impactShot(U.lingerSeconds, U.freezeSeconds, R, 3, 16 / 9);
      expect(hit.ahead).toBeLessThan(-R);
      expect(Math.abs(hit.right)).toBeLessThanOrEqual(3);
      expect(end.up).toBeGreaterThan(hit.up);
      const cap = seen(end, 0, R * 1.75, 16 / 9), foot = seen(end, 0, 0, 16 / 9);
      expect(cap.y).toBeLessThan(1);
      expect(foot.y).toBeGreaterThan(-1);
    }
  });
  it('보이는 폭발은 아무리 작거나 커도 화면에 담기는 크기다', () => {
    expect(visualBlast(2)).toBe(11);
    expect(visualBlast(15)).toBe(15);
    expect(visualBlast(200)).toBe(26);
    expect(visualBlast(Number.NaN)).toBe(11);
  });
});

describe('합동기 명중의 시간', () => {
  it('멎었다가 느리게 흐르고 원래 속도로 돌아온다. 뒤로 가거나 빨라지지 않는다', () => {
    expect(impactRate(-1, U)).toBe(1);
    expect(impactRate(0, U)).toBeLessThan(.05);
    expect(impactRate(U.freezeSeconds + .01, U)).toBeCloseTo(U.slowRate);
    expect(impactRate(U.freezeSeconds + U.slowSeconds, U)).toBe(1);
    let last = 0;
    for (let t = 0; t < 2; t += .01) { const v = impactRate(t, U); expect(v).toBeGreaterThanOrEqual(last); expect(v).toBeLessThanOrEqual(1); last = v; }
  });
  it('임팩트 프레임은 멎은 동안에만 세 장을 넘기고, 60프레임에서 한 장이 다섯 프레임 이상 보인다', () => {
    const seq = Array.from({ length: 60 }, (_, i) => printFrame(i / 60, U.freezeSeconds));
    expect([...new Set(seq.filter(Boolean))]).toEqual([1, 2, 3]);
    for (const n of [1, 2, 3]) expect(seq.filter((x) => x === n).length).toBeGreaterThanOrEqual(5);
    expect(printFrame(U.freezeSeconds, U.freezeSeconds)).toBe(0);
    expect(printFrame(-1, U.freezeSeconds)).toBe(0);
  });
});

describe('컷인 전 발동 시간', () => {
  const c = T.cutIn;
  it('발동하는 동안 판은 멎어 있고 칸은 아직 없다', () => {
    const k = new CutIn(c), total = cutInSeconds(2, T);
    k.start(total, 2, U.igniteSeconds);
    k.update(U.igniteSeconds / 2);
    expect(k.active).toBe(true);
    expect(k.timeScale).toBe(0);
    expect(k.ignition).toBeCloseTo(.5);
    expect(k.progress).toBe(0);
    expect(k.appear(0)).toBe(0);
    expect(k.out).toBe(0);
    k.update(U.igniteSeconds / 2 + total / 2);
    expect(k.ignition).toBe(1);
    expect(k.progress).toBeCloseTo(.5);
    k.update(total / 2 + .001);
    expect(k.active).toBe(false);
  });
  it('발동 중에 건너뛰면 얼굴 컷인도 나오지 않고, 시작 직후의 누르기는 모아 둔다', () => {
    const k = new CutIn(c);
    k.start(2, 2, U.igniteSeconds);
    k.skip();
    expect(k.active).toBe(true);
    k.update(c.skipAfter + .001);
    expect(k.active).toBe(false);
    k.start(2, 2, U.igniteSeconds);
    k.update(.4);
    k.skip();
    expect(k.active).toBe(false);
  });
  it('발동이 없는 컷인은 예전 그대로다', () => {
    const k = new CutIn(c);
    k.start(.8, 1);
    expect(k.ignition).toBe(1);
    expect(k.elapsed).toBe(0);
  });
});

describe('얼굴 컷인의 박자', () => {
  const out: CutPunch = { zoom: 1, shake: 0, stamp: 0 };
  it('늘 화면을 채운다: 당김은 1 아래로 내려가지 않고 떨림을 가릴 만큼 크다', () => {
    for (const n of [1, 2, 3, 4]) for (let p = 0; p <= 1; p += .004) {
      cutPunch(n, p, 2, out);
      expect(out.zoom).toBeGreaterThanOrEqual(1);
      // 떨림의 최대 폭(uv .011 × shake)이 당겨서 생긴 여백 안에 든다
      if (out.shake > .05) expect((out.zoom - 1) / out.zoom / 2).toBeGreaterThan(.0085 * out.shake);
    }
  });
  it('흑백 컷은 모든 합동기에 한 번, 실제 속도에서 알아볼 만큼 나온다', () => {
    for (const n of [2, 3, 4]) {
      const T0 = cutInSeconds(n, T);
      let on = 0, runs = 0, was = false;
      for (let t = 0; t < T0; t += 1 / 60) { cutPunch(n, t / T0, T0, out); const now = out.stamp > 0; if (now) { on++; if (!was) runs++; } was = now; }
      expect(runs).toBe(1);
      expect(on / 60).toBeGreaterThan(.2);
      expect(on / 60).toBeLessThan(.3);
    }
  });
});
