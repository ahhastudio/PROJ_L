import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { GAME_DATA } from '../../src/sim/data';
import { groundDetail, soilShare } from '../../src/render/ground-detail';
import { Weights } from '../../src/render/palettes';

const ASSETS = join(import.meta.dirname, '..', '..', 'public', 'assets');

describe('땅 무늬', () => {
  it('풀밭은 풀, 황무지·마왕령은 흙 무늬', () => {
    const w = new Weights(GAME_DATA);
    const at = (id: string): number => {
      const z = GAME_DATA.zones.zones.find((v) => v.id === id)!;
      const [a, b] = [z.from, Number.isFinite(z.to) ? z.to : z.from * 1.2];
      return soilShare(w.atPolar((a + b) / 2, 0));
    };
    expect(at('meadow')).toBeLessThan(0.05);
    expect(at('waste')).toBeGreaterThan(0.95);
    expect(at('castle')).toBeGreaterThan(0.95);
  });

  it('그림을 못 받으면(문서 없음) 곱해도 색이 그대로인 1×1 무늬를 쓴다', () => {
    const mat = groundDetail(new THREE.MeshToonMaterial(), 'road');
    const shader = { uniforms: {}, vertexShader: '#include <begin_vertex>', fragmentShader: '#include <color_fragment>' } as unknown as THREE.WebGLProgramParametersWithUniforms;
    mat.onBeforeCompile(shader, null as unknown as THREE.WebGLRenderer);
    const img = (shader.uniforms['groundMap'].value as THREE.DataTexture).image;
    expect([...img.data!].slice(0, 3)).toEqual([128, 128, 128]);
    expect(shader.fragmentShader).toContain('groundMap');
  });

  it('ground.jpg가 있고 라이선스 표에 적혀 있다', () => {
    expect(existsSync(join(ASSETS, 'ground.jpg'))).toBe(true);
    expect(readFileSync(join(ASSETS, 'LICENSE.md'), 'utf8')).toContain('`ground.jpg`');
  });
});

it('내려다볼 때는 초점 주변 고리만 그리고 수평선을 보면 전체를 복구한다', async () => {
  const { buildGround } = await import('../../src/render/ground');
  const origin = new THREE.Group(), camera = new THREE.PerspectiveCamera(55, 16 / 9, .1, 40000);
  buildGround({ origin } as import('../../src/render/scene').Stage, GAME_DATA);
  const mesh = origin.children[0] as THREE.Mesh, geo = mesh.geometry;
  const draw = () => {
    camera.updateMatrixWorld();
    origin.updateMatrixWorld();
    mesh.onBeforeRender(null!, null!, camera, geo, null!, null!);
    return geo.drawRange;
  };
  camera.position.set(0, 120, 0);
  camera.rotation.x = -Math.PI / 2;
  expect(draw().start).toBe(0);
  expect(draw().count).toBeLessThan(geo.index!.count / 2);
  origin.position.z = 4500;
  const { start, count } = draw();
  expect(start).toBeGreaterThan(0);
  const position = geo.attributes.position, z = (i: number) => -position.getZ(geo.index!.getX(i));
  // 네 모서리까지의 반경을 포함해 초점보다 가까운 면과 먼 면이 모두 남는다.
  const radius = camera.position.y * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * Math.hypot(camera.aspect, 1);
  expect(z(start)).toBeLessThan(origin.position.z - radius);
  expect(z(start + count - 1)).toBeGreaterThan(origin.position.z + radius);
  camera.rotation.x = 0;
  expect(draw()).toEqual({ start: 0, count: geo.index!.count });
});
