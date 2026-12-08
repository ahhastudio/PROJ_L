// 배우(캐릭터·몬스터) 만들기의 단일 입구.
// asset-manifest.json에 kind가 있으면 glb 복제본(Task 15), 없으면 코드로 만든 도형 배우를 돌려준다.
// 부르는 쪽은 Actor 인터페이스만 쓰므로 glb가 생겨도 바뀌지 않는다.
import type * as THREE from 'three';
import manifest from './asset-manifest.json';
import { createPrimitiveActor } from './primitive-actors';

export type Anim = 'idle' | 'charge' | 'attack' | 'hit' | 'death' | 'walk' | 'sweep';

export interface Actor {
  object: THREE.Object3D;
  play(anim: Anim, loop?: boolean): void;
  update(dt: number): void;
}

/** 한 번만 재생되는 동작의 길이(초). 'death'가 끝나면 배우를 풀로 돌려도 된다. */
export const ANIM_SECONDS: Record<'attack' | 'hit' | 'death', number> = { attack: 0.45, hit: 0.25, death: 0.9 };

/** 무기 끝(차지 빛이 붙는 자리)의 Object3D 이름. glb 배우도 같은 이름의 소켓을 둔다. */
export const WEAPON_TIP = 'weaponTip';
/** 얼굴 가운데(발사 컷인 카메라가 보는 자리)의 Object3D 이름. glb 배우도 같은 이름의 소켓을 둔다. 없으면 몸 위쪽을 어림한다. */
export const FACE_SOCKET = 'face';

export interface ManifestEntry { url: string; scale: number; clips: Partial<Record<Anim, string>>; }
const MANIFEST = manifest as Record<string, ManifestEntry>;

/** glb kind별 배우 공장. preloadAssets가 채운다(지금은 매니페스트가 비어 있어 늘 비어 있다). */
const glbFactories = new Map<string, () => Actor>();

export async function preloadAssets(): Promise<void> {
  const kinds = Object.keys(MANIFEST);
  if (kinds.length === 0) return;
  // glb 불러오기(SkeletonUtils.clone + 인스턴스별 AnimationMixer)는 Task 15에서 glbFactories를 채운다.
  throw new Error(`glb 배우는 아직 지원하지 않습니다: ${kinds.join(', ')}`);
}

/** kind는 ClassId 또는 monsters.json의 키. */
export function createActor(kind: string): Actor {
  const glb = glbFactories.get(kind);
  return glb ? glb() : createPrimitiveActor(kind);
}
