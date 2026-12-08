import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { aimDirection, frameAnchor, projectNdc, yardFrame, type FrameTuning, type Vec3, type YardFrameInput } from '../../src/yard-frame';

const DEG = Math.PI / 180;
const cam = GAME_DATA.balance.camera;
const T: FrameTuning = cam.frame;
const tanOf = (fovDeg: number) => Math.tan((fovDeg * DEG) / 2);

function frame(over: Partial<YardFrameInput> = {}): { eye: Vec3; look: Vec3; inp: YardFrameInput } {
  const inp: YardFrameInput = {
    heroX: 0, heroZ: -11.5, bearing: 0, pitch: 0, tan: tanOf(cam.fovYard), tanYard: tanOf(cam.fovYard),
    aspect: 16 / 9, aimHeight: 1.2, lookDist: 40, ...over,
  };
  const eye = { x: 0, y: 0, z: 0 }, look = { x: 0, y: 0, z: 0 };
  yardFrame(inp, T, eye, look);
  return { eye, look, inp };
}

const chest = (inp: YardFrameInput): Vec3 => ({ x: inp.heroX, y: T.chestHeight, z: inp.heroZ });

describe('yard frame (charge framing keeps the hero on screen)', () => {
  it('anchor sits in the lower-left third and keeps the hero off the crosshair (desktop and phone landscape)', () => {
    for (const aspect of [1280 / 720, 844 / 390]) {
      const a = frameAnchor(aspect, T, { x: 0, y: 0 });
      expect(a.x).toBeLessThan(-0.3);
      expect(a.x).toBeGreaterThan(-0.8);
      expect(a.y).toBeLessThan(-0.2);
      expect(a.y).toBeGreaterThan(-0.7);
    }
    // 휴대폰 가로는 아래 가운데 HUD 칸을 피해 조금 더 왼쪽 위
    const desk = frameAnchor(1280 / 720, T, { x: 0, y: 0 }), phone = frameAnchor(844 / 390, T, { x: 0, y: 0 });
    expect(phone.x).toBeLessThanOrEqual(desk.x);
    expect(phone.y).toBeGreaterThanOrEqual(desk.y);
  });

  it('hero chest stays at the anchor across the whole FOV range, both aspects', () => {
    for (const aspect of [1280 / 720, 844 / 390]) {
      for (let k = 0; k <= 10; k++) {
        const fov = cam.fovYard + (cam.fovZoomed * 0.94 - cam.fovYard) * (k / 10);   // 차지 밀어 넣기(pushIn)까지
        const lookDist = 40 * Math.pow(10000 / 40, k / 10);
        const { eye, look, inp } = frame({ tan: tanOf(fov), aspect, lookDist });
        const p = projectNdc(eye, look, inp.tan, aspect, chest(inp))!;
        expect(p).not.toBeNull();
        const a = frameAnchor(aspect, T, { x: 0, y: 0 });
        expect(p.x).toBeCloseTo(a.x, 3);
        expect(p.y).toBeCloseTo(a.y, 3);
      }
    }
  });

  it('with full dolly the hero keeps its on-screen size while the FOV narrows', () => {
    const size = (fov: number) => {
      const { eye, look, inp } = frame({ tan: tanOf(fov), lookDist: 10000 });
      const p = projectNdc(eye, look, inp.tan, inp.aspect, chest(inp))!;
      return 1 / (p.depth * inp.tan);             // 1m가 화면 세로에서 차지하는 비율에 비례
    };
    const wide = size(cam.fovYard), tight = size(cam.fovZoomed);
    expect(tight / wide).toBeCloseTo(Math.pow(tanOf(cam.fovYard) / tanOf(cam.fovZoomed), 1 - T.dolly), 2);
  });

  it('screen centre looks along the aim ray: look point is on the trajectory at lookDist (bearing and pitch truthful)', () => {
    for (const bearing of [0, 1.1, 3.3, 5.9]) {
      for (const pitch of [-15 * DEG, -5 * DEG, 0, 8 * DEG, 30 * DEG]) {
        const { look, inp } = frame({ bearing, pitch, heroX: 3, heroZ: -7, lookDist: 300 });
        const d = aimDirection(bearing, pitch, { x: 0, y: 0, z: 0 });
        expect(look.x).toBeCloseTo(3 + d.x * 300, 6);
        expect(look.y).toBeCloseTo(inp.aimHeight + d.y * 300, 6);
        expect(look.z).toBeCloseTo(-7 + d.z * 300, 6);
      }
    }
  });

  it('camera sits behind and to the right of the hero (over the right shoulder)', () => {
    for (const bearing of [0, Math.PI / 2, Math.PI, 4.5]) {
      const { eye, inp } = frame({ bearing, heroX: 0, heroZ: 0 });
      const f = aimDirection(bearing, 0, { x: 0, y: 0, z: 0 });
      const r = { x: -f.z, z: f.x };
      const back = -(eye.x * f.x + eye.z * f.z), right = eye.x * r.x + eye.z * r.z;
      expect(back).toBeGreaterThan(2);
      expect(right).toBeGreaterThan(0.5);
      expect(eye.y).toBeGreaterThan(T.chestHeight);
      expect(inp.heroX).toBe(0);
    }
  });

  it('looking up never buries the eye, the hero sinks lower but stays on screen', () => {
    for (const fov of [cam.fovYard, cam.fovZoomed]) {
      const { eye, look, inp } = frame({ pitch: cam.pitchUpDeg * DEG, tan: tanOf(fov), lookDist: 10000 });
      expect(eye.y).toBeGreaterThanOrEqual(T.minEyeHeight - 1e-9);
      const p = projectNdc(eye, look, inp.tan, inp.aspect, chest(inp))!;
      expect(Math.abs(p.x)).toBeLessThan(1);
      expect(Math.abs(p.y)).toBeLessThan(1);
      expect(p.y).toBeLessThan(frameAnchor(inp.aspect, T, { x: 0, y: 0 }).y);
      expect(p.depth).toBeGreaterThan(T.minDepth * 0.9);
    }
  });

  it('looking down keeps the anchor exactly', () => {
    const { eye, look, inp } = frame({ pitch: -cam.pitchDownDeg * DEG, tan: tanOf(cam.fovZoomed), lookDist: 10000 });
    const p = projectNdc(eye, look, inp.tan, inp.aspect, chest(inp))!;
    const a = frameAnchor(inp.aspect, T, { x: 0, y: 0 });
    expect(p.x).toBeCloseTo(a.x, 3);
    expect(p.y).toBeCloseTo(a.y, 3);
  });
});
