import * as T from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { CutInRenderer } from '../../src/render/cut-in';
import { WEAPON_CORE } from '../../src/render/hero-weapons';
import { PreloadPrograms } from '../../src/render/preload-programs';
import { Stage } from '../../src/render/scene';
import { waitForModels, waitForPrograms, WarmupScope } from '../../src/render/warmup';

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

it('정리 중 예외가 나도 나머지를 역순으로 한 번씩 돌려놓는다', () => {
  const scope = new WarmupScope(), order: number[] = [];
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  scope.defer(() => order.push(1));
  scope.own({ dispose() { order.push(2); throw Error('dispose'); } });
  scope.defer(() => order.push(3));
  scope.close(); scope.close();
  expect(order).toEqual([3, 2, 1]);
  expect(warn).toHaveBeenCalledOnce();
});

it('모델이 늦어도 시작하고 먼저 도착하면 타이머를 취소한다', async () => {
  vi.useFakeTimers();
  await waitForModels(Promise.resolve(), 2000);
  expect(vi.getTimerCount()).toBe(0);
  const result = waitForModels(new Promise(() => {}), 2000);
  await vi.advanceTimersByTimeAsync(2000);
  await result;
  expect(vi.getTimerCount()).toBe(0);
});

it('모든 셰이더가 끝나야 드라이버에 변수 목록을 요청한다', async () => {
  vi.useFakeTimers();
  const p = { isReady: vi.fn().mockReturnValueOnce(false).mockReturnValue(true), getUniforms: vi.fn(), getAttributes: vi.fn() };
  const ready = waitForPrograms([p], performance.now() + 100);
  expect(p.getUniforms).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(16);
  expect(await ready).toBe(true);
  expect(p.getUniforms).toHaveBeenCalledOnce();
  expect(p.getAttributes).toHaveBeenCalledOnce();
});

it('대기 중이거나 변수 조회 중 마감되면 추가 조회를 건너뛴다', async () => {
  vi.useFakeTimers();
  const p = { isReady: vi.fn(() => false), getUniforms: vi.fn(() => vi.advanceTimersByTime(5)), getAttributes: vi.fn() };
  const ready = waitForPrograms([p], performance.now() + 19);
  await vi.advanceTimersByTimeAsync(19);
  expect(await ready).toBe(false);
  expect(p.getUniforms).not.toHaveBeenCalled();
  p.isReady.mockReturnValue(true);
  expect(await waitForPrograms([p], performance.now() + 5)).toBe(false);
  expect(p.getAttributes).not.toHaveBeenCalled();
});

it('프로그램마다 복사본 하나만 남기고 공유 자원을 제외한 임시 자원만 버린다', () => {
  const scene = new T.Scene(), permanent = new T.Mesh(new T.BoxGeometry(), new T.MeshBasicMaterial());
  scene.add(permanent);
  const cache = new PreloadPrograms(scene), group = new T.Group(), camera = new T.Camera();
  const m = new T.MeshBasicMaterial(), geo = new T.BoxGeometry(), mesh = new T.InstancedMesh(geo, m, 2);
  m.customProgramCacheKey = () => 'test';
  const added = vi.fn();
  group.add(mesh, new T.Mesh(geo, [m, m.clone()]), new T.Mesh(permanent.geometry, permanent.material));
  mesh.addEventListener('added', added);
  scene.add(group);
  const shared = [permanent.geometry, permanent.material].map(x => vi.spyOn(x, 'dispose'));
  const temporary = [m, geo, mesh].map(x => vi.spyOn(x, 'dispose'));
  const compile = vi.fn((_samples: T.Group, _camera: T.Camera, _scene: T.Scene) => {});
  const renderer = { properties: { get: () => ({ currentProgram: { id: 0 } }) }, compile } as unknown as T.WebGLRenderer;
  cache.keep(renderer, scene, camera);
  cache.keep(renderer, scene, camera);
  expect(compile).toHaveBeenCalledOnce();
  const [samples, cam, target] = compile.mock.calls[0];
  expect(cam).toBe(camera); expect(target).toBe(scene);
  expect(samples.children).toHaveLength(1);
  const copy = (samples.children[0] as T.Mesh<T.BufferGeometry, T.Material>).material;
  expect(copy).not.toBe(m);
  expect(copy.customProgramCacheKey()).toBe('test');
  expect(added).not.toHaveBeenCalled();
  expect(mesh.parent).toBe(group);
  const dispose = vi.spyOn(copy, 'dispose');
  cache.releaseTemporary(group);
  shared.forEach(spy => expect(spy).not.toHaveBeenCalled());
  temporary.forEach(spy => expect(spy).toHaveBeenCalledOnce());
  const canvas = new EventTarget();
  cache.finish(canvas as HTMLCanvasElement);
  expect(dispose).not.toHaveBeenCalled();
  canvas.dispatchEvent(new Event('webglcontextlost'));
  expect(dispose).toHaveBeenCalledOnce();
});

it('컷인 렌더링 실패 뒤에도 배우와 무기, 배경과 렌더러를 복구한다', () => {
  const scene = new T.Scene(), hero = new T.Group(), friend = new T.Group(), weapon = new T.Mesh(new T.BoxGeometry());
  weapon.name = WEAPON_CORE; hero.add(weapon); hero.visible = false;
  const sun = new T.DirectionalLight(), position = sun.position.clone();
  const bg = scene.background = new T.Color(0xabc123);
  scene.add(hero, friend, sun);
  const before = new T.WebGLRenderTarget();
  const renderer = {
    getDrawingBufferSize: (size: T.Vector2) => size.set(640, 360),
    getRenderTarget: () => before, setRenderTarget: vi.fn(), autoClear: true, shadowMap: { autoUpdate: false },
    getClearColor: vi.fn(), getClearAlpha: () => 1, setClearColor: vi.fn(), clear: vi.fn(),
    render() { throw Error('cut'); },
  };
  const cut = new CutInRenderer({ renderer, scene } as unknown as Stage);
  expect(() => cut.render([hero], 0, [hero, friend])).toThrow('cut');
  expect([hero.visible, friend.visible, weapon.visible]).toEqual([false, true, true]);
  expect(sun.position).toEqual(position);
  expect(scene.background).toBe(bg);
  expect(renderer.autoClear).toBe(true);
  expect(renderer.shadowMap.autoUpdate).toBe(false);
  expect(renderer.setRenderTarget).toHaveBeenLastCalledWith(before);
});

it('화면을 미리 그리다 실패해도 가시성과 그림판을 복구한다', () => {
  const scene = new T.Scene(), overlay = new T.Mesh(), hidden = new T.Group();
  scene.add(overlay, hidden); hidden.visible = false;
  const renderer = { getRenderTarget: () => null, setRenderTarget: vi.fn(), autoClear: true };
  const stage = Object.assign(Object.create(Stage.prototype) as Stage, { scene, renderer, overlay,
    render() { overlay.visible = false; renderer.autoClear = false; throw Error('draw'); },
  });
  expect(() => stage.warmUp(() => {})).toThrow('draw');
  expect([overlay.visible, hidden.visible, hidden.frustumCulled]).toEqual([true, false, true]);
  expect(renderer.setRenderTarget).toHaveBeenCalledWith(null);
  expect(renderer.autoClear).toBe(true);
});
