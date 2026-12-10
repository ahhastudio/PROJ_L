// 구운 배경 소품(public/assets/props.glb: KayKit CC0, tools/bake-props.py). 이름 → 꼭짓점 색 형상.
// 시작할 때 한 번 받아 두고, 없거나 늦으면 models.ts의 코드 형상을 그대로 쓴다.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const PROPS_TIMEOUT_MS = 8000;
const baked = new Map<string, THREE.BufferGeometry>();

/** 그 이름의 구운 소품 형상(없으면 undefined). 여러 곳이 같은 형상을 공유하니 고치지 않는다. */
export function bakedProp(name: string): THREE.BufferGeometry | undefined {
  return baked.get(name);
}

/** 게임의 소품 형상으로: 위치·법선·꼭짓점 색(rgb 실수)만 남긴다. */
export function propGeometry(src: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', src.getAttribute('position'));
  g.setAttribute('normal', src.getAttribute('normal'));
  const c = src.getAttribute('color');
  const rgb = new Float32Array(c.count * 3);
  for (let i = 0; i < c.count; i++) { rgb[i * 3] = c.getX(i); rgb[i * 3 + 1] = c.getY(i); rgb[i * 3 + 2] = c.getZ(i); }
  g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
  if (src.index) g.setIndex(src.index);
  g.computeBoundingSphere();
  return g;
}

type Load = (url: string) => Promise<{ scene: THREE.Object3D }>;

export async function preloadProps(load?: Load): Promise<void> {
  if (baked.size > 0) return;
  const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? './';
  const url = `${base.endsWith('/') ? base : `${base}/`}assets/props.glb`;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('시간 초과')), PROPS_TIMEOUT_MS); });
  try {
    const gltf = await Promise.race([(load ?? ((u: string) => new GLTFLoader().loadAsync(u)))(url), timeout]);
    gltf.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.geometry.getAttribute('color')) baked.set(m.name, propGeometry(m.geometry));
    });
  } catch (err) {
    console.warn('배경 소품 파일을 불러오지 못해 기본 모양을 씁니다', err);
  } finally {
    clearTimeout(timer);
  }
}
