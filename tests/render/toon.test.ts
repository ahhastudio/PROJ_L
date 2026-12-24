import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { addOutline, toonMaterial, toonTarget } from '../../src/render/toon';

function part(group?: Parameters<typeof addOutline>[2]) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(), toonMaterial(0xffffff));
  addOutline(mesh, 0.05, group);
  const shell = mesh.getObjectByName('outline') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  return { mesh, shell };
}

describe('모델 바깥 윤곽선', () => {
  it('본체를 먼저 칠하고 같은 모델이 차지한 곳에는 외곽선을 그리지 않는다', () => {
    const { mesh, shell } = part('house');
    expect(mesh.material.stencilWrite).toBe(true);
    expect(mesh.material.stencilZPass).toBe(THREE.ReplaceStencilOp);
    expect(mesh.material.stencilRef).not.toBe(0);
    expect(shell.renderOrder).toBeGreaterThan(mesh.renderOrder);
    expect(shell.material.stencilWrite).toBe(true);
    expect(shell.material.stencilWriteMask).toBe(0);
    expect(shell.material.stencilFunc).toBe(THREE.NotEqualStencilFunc);
    expect(shell.material.stencilRef).toBe(mesh.material.stencilRef);
  });

  it('같은 용사의 부품끼리만 마스크를 공유하고 일반 소품은 영향을 받지 않는다', () => {
    const refs = (['house', 'sword', 'archer', 'mage', 'priest'] as const).map((group) => {
      const { mesh, shell } = part(group);
      expect(part(group).mesh.material.stencilRef).toBe(shell.material.stencilRef);
      return mesh.material.stencilRef;
    });
    expect(new Set(refs).size).toBe(refs.length);
    const prop = part();
    expect(prop.shell.material.stencilWrite).toBe(false);
    expect(prop.mesh.material.stencilWrite).toBe(false);
  });

  it('두께가 달라도 셰이더는 하나를 함께 쓰고 두께만 값으로 받는다', () => {
    const compiled = [.02, .3].map(thickness => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(), toonMaterial(0xffffff));
      addOutline(mesh, thickness);
      const mat = (mesh.getObjectByName('outline') as THREE.Mesh).material as THREE.MeshBasicMaterial;
      const shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.basic.vertexShader, fragmentShader: '' };
      mat.onBeforeCompile(shader as never, null as never);
      return { key: mat.customProgramCacheKey(), text: shader.vertexShader, at: shader.uniforms.uOutline.value.x as number };
    });
    expect(compiled[0].key).toBe(compiled[1].key);
    expect(compiled[0].text).toBe(compiled[1].text);
    expect(compiled[0].text).toContain('uOutline.x');
    expect(compiled.map(c => c.at)).toEqual([.02, .3]);
  });

  it.each([0, 4])('잉크와 컷인에 깊이와 스텐실을 함께 제공한다 (samples=%i)', (samples) => {
    const target = toonTarget(32, 32, samples);
    expect(target.samples).toBe(samples);
    expect(target.stencilBuffer).toBe(true);
    expect(target.depthTexture?.format).toBe(THREE.DepthStencilFormat);
    expect(target.depthTexture?.type).toBe(THREE.UnsignedInt248Type);
    target.dispose();
  });
});
