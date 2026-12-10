import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { aimDirection, capFov, exitDistance, frameAnchor, pitchZoomCap, projectNdc, yardFrame, type FrameResult, type FrameTuning, type Vec3, type YardFrameInput } from '../../src/yard-frame';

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

// 차지 확대(만충)의 실제 화각: fovZoomed에 차지 밀어 넣기(pushIn)까지
const FULL_FOV = cam.fovZoomed * (1 - GAME_DATA.balance.spectacle.charge.pushIn);
const ASPECTS = [1280 / 720, 844 / 390];

describe('crosshair truth at full zoom (parallax of the over-the-shoulder eye)', () => {
  // 탄도선(발사 높이 수평) 위 d m 점이 화면 가운데(조준선)에서 벗어난 정도(NDC)
  const offAt = (aspect: number, bearing: number, d: number) => {
    const { eye, look, inp } = frame({ heroX: 2, heroZ: -4, bearing, tan: tanOf(FULL_FOV), aspect, lookDist: 10000, zoom: 1 });
    const f = aimDirection(bearing, 0, { x: 0, y: 0, z: 0 });
    return projectNdc(eye, look, inp.tan, aspect, { x: 2 + f.x * d, y: inp.aimHeight, z: -4 + f.z * d })!;
  };

  it('a target on the fired line at 50 m / 200 m / aim distance sits within a few pixels of the crosshair', () => {
    for (const aspect of ASPECTS) {
      for (const bearing of [0, 0.4, 2.5, 4.9]) {
        const p50 = offAt(aspect, bearing, 50), p200 = offAt(aspect, bearing, 200), pAim = offAt(aspect, bearing, 10000);
        // 가로(맞고 빗나감을 가르는 쪽): 50m 0.03, 200m 0.01 NDC 안(1280 폭에서 약 19px, 6px). 조준 거리에서는 0
        expect(Math.abs(p50.x)).toBeLessThan(0.03);
        expect(Math.abs(p200.x)).toBeLessThan(0.01);
        expect(Math.abs(pAim.x)).toBeLessThan(1e-4);
        // 세로: 눈이 탄도선보다 약 0.9m 위라 가까울수록 조준선 아래로 비친다(수평 띠 안의 발사는 높이와 상관없이 맞는다)
        expect(Math.abs(p50.y)).toBeLessThan(0.07);
        expect(Math.abs(p200.y)).toBeLessThan(0.02);
        expect(Math.abs(pAim.y)).toBeLessThan(1e-4);
      }
    }
  });

  it('the eye slides toward the shot line as zoom rises (lateral offset at full zoom < 1/3 of zoom 0)', () => {
    const lateral = (zoom: number, fov: number) => {
      const { eye } = frame({ heroX: 0, heroZ: 0, bearing: 0, tan: tanOf(fov), zoom, lookDist: zoom ? 10000 : 40 });
      return Math.abs(eye.x);         // 방위 0: 탄도선은 x = 0
    };
    expect(lateral(1, FULL_FOV)).toBeLessThan(lateral(0, cam.fovYard) / 3);
    expect(lateral(1, FULL_FOV)).toBeGreaterThan(0.2);       // 그래도 어깨 너머(용사가 조준선을 가리지 않게)
  });
});

describe('charge camera stays in the yard and keeps the party clear', () => {
  const R = T.bound.radius;
  // 울타리 곁(r 13.3, 용사 자리 한계)에서 여러 방위·조준(안쪽·바깥·옆)·확대
  const cases: { pos: number; aim: 'in' | 'out' | 'side'; zoom: number }[] = [];
  for (const pos of [0, 50, 130, 220, 300]) for (const aim of ['in', 'out', 'side'] as const) for (const zoom of [0, 1]) cases.push({ pos, aim, zoom });

  const at = (c: { pos: number; aim: 'in' | 'out' | 'side'; zoom: number }, aspect = 16 / 9) => {
    const pb = c.pos * DEG, r = 13.3;
    const wx = r * Math.sin(pb), wy = r * Math.cos(pb);
    const bearing = c.aim === 'out' ? pb : c.aim === 'in' ? pb + Math.PI : pb + Math.PI / 2;
    const res: FrameResult = { anchorX: 0, anchorY: 0, depth: 0 };
    const inp: YardFrameInput = {
      heroX: 0, heroZ: 0, bearing, pitch: 0, tan: tanOf(c.zoom ? FULL_FOV : cam.fovYard), tanYard: tanOf(cam.fovYard), aspect,
      aimHeight: 1.2, lookDist: c.zoom ? 10000 : 40, zoom: c.zoom, worldX: wx, worldY: wy,
    };
    const eye = { x: 0, y: 0, z: 0 }, look = { x: 0, y: 0, z: 0 };
    yardFrame(inp, T, eye, look, res);
    // 눈의 sim 자리(용사 기준 화면 좌표 → sim: 북 = -z)
    return { eye, look, inp, res, ex: wx + eye.x, ey: wy - eye.z };
  };

  it('the eye stays inside the yard bound unless the depth floor binds; then it is exactly at the floor', () => {
    for (const c of cases) {
      const { res, ex, ey, inp } = at(c);
      const depth0 = T.depth * tanOf(cam.fovYard) / inp.tan;
      const floor = Math.max(T.minDepth, T.bound.minScale * depth0);
      const r = Math.hypot(ex, ey);
      if (r > R + 1e-6) expect(res.depth).toBeCloseTo(floor, 6);
      else expect(res.depth).toBeLessThanOrEqual(depth0 + 1e-9);
      // 바깥을 겨누면 카메라는 마당 안쪽(용사 뒤)에 있다
      if (c.aim === 'out') expect(r).toBeLessThan(R);
    }
  });

  it('a shortened pull-back pushes the hero toward the corner: chest on screen, head off the crosshair', () => {
    for (const aspect of ASPECTS) {
      for (const c of cases) {
        const { eye, look, inp, res } = at(c, aspect);
        const chestP = projectNdc(eye, look, inp.tan, aspect, { x: 0, y: T.chestHeight, z: 0 })!;
        const headP = projectNdc(eye, look, inp.tan, aspect, { x: 0, y: T.chestHeight + 0.6, z: 0 })!;
        expect(chestP.x).toBeCloseTo(res.anchorX, 2);
        expect(chestP.y).toBeCloseTo(res.anchorY, 2);
        expect(Math.abs(chestP.x)).toBeLessThan(0.9);
        expect(chestP.y).toBeGreaterThan(-0.9);
        // 머리가 조준선(화면 가운데)을 덮지 않는다: 아래에 있거나 옆으로 비켜 있다
        expect(headP.y < -0.05 || Math.abs(headP.x) > 0.12).toBe(true);
      }
    }
  });

  it('exitDistance solves the circle exit along a ray (0 when already outside)', () => {
    expect(exitDistance(0, 0, 1, 0, 10)).toBeCloseTo(10, 9);
    expect(exitDistance(3, 0, -1, 0, 10)).toBeCloseTo(13, 9);
    expect(exitDistance(0, 9, 0, 2, 10)).toBeCloseTo(0.5, 9);
    expect(exitDistance(11, 0, 1, 0, 10)).toBe(0);
  });
});

describe('looking up into the sky keeps the hero above the bottom HUD', () => {
  it('the charge zoom is released above the level band; at 30° up the chest sits exactly at its (sunk) anchor, above the HUD line', () => {
    const levelUp = cam.levelUpDeg * DEG;
    expect(pitchZoomCap(0, levelUp, 8 * DEG)).toBe(1);
    expect(pitchZoomCap(levelUp, levelUp, 8 * DEG)).toBe(1);
    expect(pitchZoomCap(levelUp + 4 * DEG, levelUp, 8 * DEG)).toBeCloseTo(0.5, 9);
    expect(pitchZoomCap(cam.pitchUpDeg * DEG, levelUp, 8 * DEG)).toBe(0);
    const pitch = cam.pitchUpDeg * DEG;
    const z = 1 * pitchZoomCap(pitch, levelUp, 8 * DEG);
    const fov = cam.fovYard + (FULL_FOV - cam.fovYard) * z;
    // 아래 HUD 윗변(NDC): 데스크톱 약 -0.77, 휴대폰 가로 약 -0.58(tools/shot-game.ts game-lookup에서 잰 값)
    for (const [aspect, hudTop] of [[1280 / 720, -0.77], [844 / 390, -0.58]] as const) {
      const { eye, look, inp } = frame({ pitch, tan: tanOf(fov), aspect, lookDist: 40, zoom: z });
      const p = projectNdc(eye, look, inp.tan, aspect, chest(inp))!;
      const a = frameAnchor(aspect, T, { x: 0, y: 0 });
      expect(p.y).toBeCloseTo(a.y - T.pitchSink * pitch, 2);
      expect(p.y).toBeGreaterThan(hudTop + 0.02);
      expect(eye.y).toBeGreaterThanOrEqual(T.minEyeHeight - 1e-9);
    }
  });
});


describe('capFov: 가로로 긴 화면에서 가장자리가 휘지 않게 화각을 줄인다', () => {
  const across = (fov: number, aspect: number) => Math.atan(tanOf(fov) * aspect) * 2 / DEG;
  it('가로 화각이 한계를 넘지 않고, 이미 안쪽이면 그대로', () => {
    expect(capFov(55, 16 / 9, 86)).toBe(55);
    expect(across(capFov(55, 844 / 390, 86), 844 / 390)).toBeCloseTo(86);
    expect(across(capFov(80, 21 / 9, 104), 21 / 9)).toBeCloseTo(104);
    expect(capFov(28, 844 / 390, 86)).toBe(28);
  });
});
