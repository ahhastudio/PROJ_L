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
