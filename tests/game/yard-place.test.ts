import { afterEach, expect, it, vi } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import type { InputState } from '../../src/input';
import type { CameraRig } from '../../src/render/camera';
import { GAME_DATA } from '../../src/sim/data';
import { newProgress } from '../../src/sim/progress';
import { computeStats } from '../../src/sim/stats';
import { YardTurrets } from '../../src/sim/yard-turrets';
import { YardPlace } from '../../src/yard-place';

afterEach(() => vi.unstubAllGlobals());

it('초소에서 우클릭 드래그는 방향만 저장하고 짧은 우클릭은 배치를 해제한다', () => {
  vi.stubGlobal('document', { createElement: () => ({ style: {}, classList: { toggle: vi.fn() } }) });
  vi.stubGlobal('window', { innerWidth: 800, innerHeight: 600 });
  const p = newProgress(), gear = new YardTurrets(GAME_DATA, () => p);
  gear.place('priest', 0, 10);
  const camera = new PerspectiveCamera(50, 4 / 3, .1, 100);
  camera.position.set(0, 20, 10);
  camera.lookAt(0, 0, -10);
  camera.updateMatrixWorld();
  const saved = vi.fn();
  const place = new YardPlace({ append: vi.fn() } as unknown as HTMLElement, gear, camera, { play: vi.fn() }, saved);
  place.mates = [{ cls: 'priest', wx: 0, wy: 10 }];
  const frame = (x: number, y: number, h: number, charging: boolean) => {
    const pos = new Vector3(x, h, -y).project(camera);
    const cursor = { x: (pos.x + 1) * 400, y: (1 - pos.y) * 300 };
    expect(place.frame(cursor, { focusX: 0, focusY: 0 } as CameraRig, { charging } as InputState, true)).toBe(true);
  };
  frame(0, 10, .8, true);
  frame(8, 10, 0, true);
  frame(8, 10, 0, false);
  gear.sync(computeStats(p, GAME_DATA));
  expect(gear.posts.get('priest')?.facing).toBeCloseTo(Math.PI / 2);
  expect(saved).toHaveBeenCalledTimes(1);
  frame(0, 10, .8, true);
  frame(0, 10, .8, false);
  expect(gear.posts.has('priest')).toBe(false);
  expect(saved).toHaveBeenCalledTimes(2);
});
