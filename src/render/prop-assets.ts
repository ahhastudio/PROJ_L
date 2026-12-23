// 구운 형상(배경 소품 props.glb: KayKit CC0, tools/bake-props.py / 합동기 신수 beasts.glb: tools/bake-beasts.py). 이름 → 꼭짓점 색 형상.
// 시작할 때 한 번 받아 두고, 없거나 늦으면 models.ts의 코드 형상을 그대로 쓴다.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const PROPS_TIMEOUT_MS = 8000;
const baked = new Map<string, THREE.BufferGeometry>();

/** 그 이름의 구운 소품 형상(없으면 undefined). 여러 곳이 같은 형상을 공유하니 고치지 않는다. */
export function bakedProp(name: string): THREE.BufferGeometry | undefined {
  return baked.get(name);
}

let dragon: THREE.Object3D | undefined;
/** 뼈대에 묶인 용(tools/sculpt-dragon.py). 아직 못 받았으면 undefined. 쓰는 쪽이 복제한다. */
export function bakedDragon(): THREE.Object3D | undefined { return dragon; }

async function preloadDragon(load: Load): Promise<void> {
  try { dragon = (await load(assetDir() + 'dragon.glb')).scene; } catch (err) { console.warn('용을 불러오지 못해 기본 모양을 씁니다', err); }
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

function assetDir() {
  const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? './';
  return `${base.endsWith('/') ? base : `${base}/`}assets/`;
}

export function preloadBeasts(url = assetDir() + 'beasts.glb'): Promise<void> {
  return loadFile(url, u => new GLTFLoader().loadAsync(u));
}

export async function preloadProps(load?: Load): Promise<void> {
  if (baked.size > 0) return;
  const dir = assetDir();
  await Promise.all([...['props.glb', 'beasts.glb', 'mobs.glb', 'repairs.glb'].map((f) => loadFile(dir + f, load ?? ((u) => new GLTFLoader().loadAsync(u)))),
    preloadDragon(load ?? (u => new GLTFLoader().loadAsync(u)))]);
  // 용사와 같은 그림체로 새로 빚은 것(tools/bake-lumpy.py)이 같은 이름의 앞선 것을 갈음한다
  await loadFile(`${dir}lumpy.glb`, load ?? ((u) => new GLTFLoader().loadAsync(u)));
}

async function loadFile(url: string, load: Load, only?: string[]): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('시간 초과')), PROPS_TIMEOUT_MS); });
  try {
    const gltf = await Promise.race([load(url), timeout]);
    gltf.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && (!only || only.includes(m.name)) && m.geometry.getAttribute('color')) baked.set(m.name, propGeometry(m.geometry));
    });
  } catch (err) {
    console.warn('구운 형상을 불러오지 못해 기본 모양을 씁니다', url, err);
  } finally {
    clearTimeout(timer);
  }
}

// 기본 집으로 플레이할 때는 추가 주택 묶음을 요청하지 않는다.
let homes: Promise<void> | undefined;
export function preloadHomes(load: Load = url => new GLTFLoader().loadAsync(url)): Promise<void> {
  return homes ??= loadFile(assetDir() + 'homes.glb', load).then(() => {
    if (!baked.has('homeIntact')) homes = undefined;
  });
}

// 주택 전시에서는 몬스터, 신수, 전투 효과를 내려받지 않는다.
export async function preloadHouseGallery(): Promise<void> {
  const loader = new GLTFLoader();
  const load: Load = url => loader.loadAsync(url);
  // props의 구형 house가 lumpy의 기본 집을 덮어쓰지 않도록 문과 울타리만 꺼낸다.
  await Promise.all([preloadHomes(), loadFile(assetDir() + 'lumpy.glb', load),
    loadFile(assetDir() + 'repairs.glb', load), loadFile(assetDir() + 'props.glb', load, ['arch', 'fence'])]);
}
