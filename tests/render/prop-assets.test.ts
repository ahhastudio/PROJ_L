import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

const ASSETS = join(import.meta.dirname, '..', '..', 'public', 'assets');

function pieces(names: string[]): THREE.Group {
  const g = new THREE.Group();
  for (const n of names) {
    const geo = new THREE.BoxGeometry(1, 1, 1);
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(24 * 4).fill(0.5), 4));
    const m = new THREE.Mesh(geo);
    m.name = n;
    g.add(m);
  }
  return g;
}

describe('구운 배경 소품', () => {
  it('props.glb에 쓰는 이름이 다 있고 라이선스 표에 적혀 있다', () => {
    const file = join(ASSETS, 'props.glb');
    expect(existsSync(file)).toBe(true);
    const b = readFileSync(file);
    const names = (JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8')).nodes as { name: string }[]).map((n) => n.name);
    for (const n of ['roundTree', 'roundTree2', 'autumnTree', 'pine', 'pine2', 'snowPine', 'deadTree', 'bush', 'rock', 'rock2', 'grass', 'pebble', 'tomb',
      'cottage', 'cottage2', 'house', 'well', 'barrels', 'woodpile', 'arch', 'fence', 'flowers', 'mushroom',
      'castleKeep', 'castleTower', 'castleWall', 'castleGate']) expect(names, n).toContain(n);
    expect(readFileSync(join(ASSETS, 'LICENSE.md'), 'utf8')).toContain('`props.glb`');
  });

  it('받으면 그 형상을, 못 받으면 코드 형상을 쓴다', async () => {
    vi.resetModules();
    const { preloadProps, bakedProp } = await import('../../src/render/prop-assets');
    const { propModels } = await import('../../src/render/models');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await preloadProps(() => Promise.reject(new Error('404')));
    expect(bakedProp('pine')).toBeUndefined();
    const code = propModels().pine.geometry.getAttribute('position').count;
    warn.mockRestore();

    const g = new THREE.BoxGeometry(1, 1, 1);
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(24 * 4).fill(0.5), 4));
    const mesh = new THREE.Mesh(g);
    mesh.name = 'pine';
    const scene = new THREE.Group();
    scene.add(mesh);
    await preloadProps(() => Promise.resolve({ scene }));
    const m = propModels();
    expect(m.pine.geometry).toBe(bakedProp('pine'));
    expect(m.pine.geometry.getAttribute('color').itemSize).toBe(3);
    expect(m.pine.geometry.getAttribute('position').count).not.toBe(code);
    expect(m.roundTree.geometry.getAttribute('position').count).toBeGreaterThan(24);
  });

  it('마왕성은 구운 조각이 다 있으면 그것으로, 없으면 코드로 쌓는다', async () => {
    vi.resetModules();
    const { preloadProps, bakedProp } = await import('../../src/render/prop-assets');
    const { castle } = await import('../../src/render/models');
    // 무너지는 연출이 조각마다 움직이니 어느 쪽이든 여러 조각이어야 한다
    expect(castle().children.length).toBeGreaterThan(5);
    await preloadProps(() => Promise.resolve({ scene: pieces(['castleKeep', 'castleTower', 'castleWall', 'castleGate']) }));
    const built = castle();
    expect(built.children.length).toBeGreaterThan(5);
    expect(built.children.some((c) => c instanceof THREE.Mesh && c.geometry === bakedProp('castleKeep'))).toBe(true);
  });
});
