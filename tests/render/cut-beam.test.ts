import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CutBeam } from '../../src/render/cut-beam';
import type { CutInRenderer } from '../../src/render/cut-in';
import { duoFront } from '../../src/render/duo-cut';
import type { ScreenFxState } from '../../src/render/screen-fx';
import { auraHeat, auraRise, auraTall, ownPalette } from '../../src/render/union-fx';
import { DUO_THRUST } from '../../src/spectacle';

const still = new THREE.Vector4(0, 0, 1, 0);

describe('2인 컷인 속의 에네르기파', () => {
  /** 칸 속 자리(칸 전체 = 1, 가운데가 원점)가 셰이더에서 놓이는 화면 uv(duo-cut.ts duoCut과 screen-fx.ts의 당김을 거꾸로 푼 것). */
  const onScreen = (x: number, y: number, front: THREE.Vector3, turn: number, punch: THREE.Vector3, w: number, h: number) => {
    const short = Math.min(w, h), c = Math.cos(turn), s = Math.sin(turn);
    const px = front.x + (c * x - s * y) * front.z, py = front.y + (s * x + c * y) * front.z;
    return [.5 + (px * short / w - punch.y) * punch.x, .5 + (py * short / h - punch.z) * punch.x];
  };
  it('빛줄기는 화면비·콘티의 기울기·당김이 어떻든 그림 속 손바닥에서 나온다', () => {
    const shooter = new THREE.PerspectiveCamera(33, 1, .05, 60);
    shooter.position.set(3, 1.4, -2); shooter.lookAt(3.2, .8, 0); shooter.updateMatrixWorld();
    const palm = new THREE.Vector3(3.05, .75, -.6), local = palm.clone().project(shooter);
    for (const [w, h] of [[1280, 720], [2560, 1080], [480, 854]]) for (const turn of [0, .3]) {
      const front = duoFront(DUO_THRUST.out, w, h, -.1, 0, still, new THREE.Vector3()), punch = new THREE.Vector3(1.17, .004, -.003);
      const beam = new CutBeam();
      beam.shoot({ shooter, palm } as unknown as CutInRenderer, { front, cutPunch: punch } as unknown as ScreenFxState, turn, .1, 0, w, h);
      const [u, v] = onScreen(local.x / 2, local.y / 2, front, turn, punch, w, h);
      expect(beam.heart.x).toBeCloseTo(u, 4);
      expect(beam.heart.y).toBeCloseTo(v, 4);
    }
  });
  it('앞 영웅은 튀지 않고 움직이다가 내지르는 순간 렌즈로 달려든다', () => {
    for (const [w, h] of [[1280, 720], [480, 854]]) {
      const at = (t: number) => duoFront(t, w, h, -.1, 0, still, new THREE.Vector3());
      for (let t = 0; t < DUO_THRUST.push; t += .005) expect(at(t).distanceTo(at(t + .005))).toBeLessThan(.03);
      expect(at(DUO_THRUST.push).z).toBeLessThan(at(DUO_THRUST.pull).z);
      expect(at(DUO_THRUST.out).z).toBeGreaterThan(at(DUO_THRUST.pull).z + .1);
    }
  });
});

describe('발동의 기운', () => {
  it('용사가 땅을 디디기 전에는 없고, 디디는 순간 단숨에 다 솟은 뒤로는 자라지 않는다', () => {
    for (const before of [-1, -.1, 0]) expect(auraTall(before)).toBe(0);
    expect(auraTall(.1)).toBeGreaterThan(.85);
    for (let since = .2; since <= 2; since += .1) expect(auraTall(since)).toBe(1);
    expect(auraTall(Infinity)).toBe(1);
  });

  it('4인의 불길은 용사 한 사람의 색으로만 밝고 어두워진다', () => {
    const p = ownPalette(0xff3b30, 0x101010), hue = (hex: number) => new THREE.Color(hex).getHSL({ h: 0, s: 0, l: 0 });
    expect(p.warm).toBe(0xff3b30);
    expect(p.ink).toBe(0x101010);
    for (const shade of [p.hot, p.deep]) expect(Math.abs(hue(shade).h - hue(p.warm).h)).toBeLessThan(.03);
    expect(hue(p.hot).l).toBeGreaterThan(hue(p.warm).l);
    expect(hue(p.deep).l).toBeLessThan(hue(p.warm).l);
  });

  it('2·3인의 색은 두 번에 나뉘지 않고 처음부터 끝까지 고르게 차오르고, 돌과 고리도 멎지 않는다', () => {
    expect(auraHeat(0)).toBe(0);
    expect(auraHeat(1)).toBeCloseTo(1);
    const steps = Array.from({ length: 42 }, (_, i) => auraHeat(.08 + (i + 1) * .02) - auraHeat(.08 + i * .02));
    expect(Math.max(...steps) / Math.min(...steps)).toBeLessThan(1.6);
    let last = 9;
    for (let k = 0; k < .999; k += .02) {
      const step = auraRise(k + .02) - auraRise(k);
      expect(step).toBeGreaterThan(.02 * .4);
      expect(step).toBeLessThanOrEqual(last + 1e-9);
      last = step;
    }
  });
});
