// 배우(캐릭터·몬스터) 만들기의 단일 입구.
// asset-manifest.json에 kind가 있고 그 glb를 불러왔으면 glb 복제본, 아니면 코드로 만든 도형 배우를 돌려준다.
// 부르는 쪽은 Actor 인터페이스만 쓰므로 glb든 도형이든(섞여 있어도) 바뀌지 않는다.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import manifest from './asset-manifest.json';
import { createPrimitiveActor } from './primitive-actors';
import { ACTOR_COLORS } from './primitive-rigs';
import { addOutline, toonMaterial } from './toon';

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

/** 뼈에 붙이는 소켓: bone 이름과 그 뼈 기준 위치(m, 배우 크기로 잰 값). */
export interface SocketEntry { bone: string; offset: [number, number, number]; }

export interface ManifestEntry {
  /** public/assets/ 아래 파일 이름 */
  url: string;
  /** 모델 단위 → m 배율 */
  scale: number;
  /** 모델의 앞을 배우의 +z로 돌리는 각(라디안) */
  yaw?: number;
  /** 대기 자세로 바닥에 세운 뒤 더 옮기는 양(m) */
  offset?: [number, number, number];
  /** 파편·표식에 쓰는 대표 색("#rrggbb") */
  color: string;
  /** 외곽선 두께(m) */
  outline?: number;
  /** 동작 → 클립 이름. 없는 동작은 가장 가까운 클립 이름을 적는다. */
  clips: Partial<Record<Anim, string>>;
  sockets?: Partial<Record<typeof WEAPON_TIP | typeof FACE_SOCKET, SocketEntry>>;
}
const MANIFEST = manifest as unknown as Record<string, ManifestEntry>;

const LOOPING: ReadonlySet<Anim> = new Set<Anim>(['idle', 'walk', 'charge', 'sweep']);
/** 반복 동작끼리 바꿀 때의 섞는 시간(초) */
const FADE = 0.15;
/** 쓰러지는 클립은 death 시간의 이만큼 안에 끝내고, 나머지 시간에 가라앉으며 줄어든다. */
const DEATH_CLIP_SHARE = 0.6;

/** 종류별 대표 색: 매니페스트(glb의 실제 색)가 있으면 그것, 없으면 도형 배우의 색. */
export function actorColor(kind: string): number {
  return glbColors.get(kind) ?? ACTOR_COLORS[kind] ?? 0xcccccc;
}

/** glb kind별 배우 공장과 대표 색. preloadAssets가 채운다. */
const glbFactories = new Map<string, () => Actor>();
const glbColors = new Map<string, number>();

function assetUrl(file: string): string {
  // GitHub Pages 하위 경로(--base=./)에서도 맞도록 BASE_URL 기준
  const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? './';
  return `${base.endsWith('/') ? base : `${base}/`}assets/${file}`;
}

export async function preloadAssets(): Promise<void> {
  const kinds = Object.keys(MANIFEST).filter((k) => !glbFactories.has(k));
  if (kinds.length === 0) return;
  const loader = new GLTFLoader();
  await Promise.all(kinds.map(async (kind) => {
    const entry = MANIFEST[kind];
    try {
      const gltf = await loader.loadAsync(assetUrl(entry.url));
      const template = prepareTemplate(gltf.scene, gltf.animations, entry);
      glbFactories.set(kind, () => new GlbActor(template));
      glbColors.set(kind, new THREE.Color(entry.color).getHex());
    } catch (err) {
      // 파일이 없거나 깨졌으면 그 종류만 도형 배우로 남는다
      console.warn(`glb를 불러오지 못해 도형 배우를 씁니다: ${kind}`, err);
    }
  }));
}

/** kind는 ClassId 또는 monsters.json의 키. */
export function createActor(kind: string): Actor {
  const glb = glbFactories.get(kind);
  return glb ? glb() : createPrimitiveActor(kind);
}

// ── glb 배우 ───────────────────────────────────────────────────────

interface Template {
  /** 크기·방향·바닥 맞춤이 끝난 모델(복제의 원본). 재질·형상은 모든 복제본이 공유한다. */
  model: THREE.Object3D;
  clips: Map<Anim, THREE.AnimationClip>;
}

/** 원래 색·텍스처를 지닌 툰 재질(원본 재질마다 하나, 모든 복제본이 공유). */
function toonFrom(src: THREE.Material, cache: Map<THREE.Material, THREE.Material>): THREE.Material {
  let mat = cache.get(src);
  if (mat) return mat;
  const s = src as THREE.MeshStandardMaterial;
  const toon = toonMaterial(s.color ? s.color.getHex() : 0xffffff, { vertexColors: s.vertexColors });
  if (s.map) toon.map = s.map;
  if (s.emissive) toon.emissive.copy(s.emissive);
  if (s.emissiveMap) toon.emissiveMap = s.emissiveMap;
  if (s.transparent || s.alphaTest > 0) { toon.alphaTest = s.alphaTest; toon.transparent = s.transparent; }
  toon.side = s.side;
  toon.name = s.name;
  mat = toon;
  cache.set(src, mat);
  return mat;
}

function prepareTemplate(scene: THREE.Object3D, animations: THREE.AnimationClip[], e: ManifestEntry): Template {
  const model = new THREE.Group();
  model.name = 'glbModel';
  model.add(scene);
  scene.scale.multiplyScalar(e.scale);
  scene.rotation.y += e.yaw ?? 0;

  const clips = new Map<Anim, THREE.AnimationClip>();
  for (const [anim, name] of Object.entries(e.clips) as [Anim, string][]) {
    const clip = THREE.AnimationClip.findByName(animations, name);
    if (clip) clips.set(anim, clip);
    else console.warn(`클립이 없습니다: ${e.url} ${name}`);
  }

  // 대기 자세 첫 장면으로 바닥(발끝)을 찾아 세운다
  const idle = clips.get('idle');
  if (idle) {
    const mixer = new THREE.AnimationMixer(scene);
    mixer.clipAction(idle).play();
    mixer.update(0);
  }
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model, true);
  const [ox, oy, oz] = e.offset ?? [0, 0, 0];
  scene.position.set(scene.position.x + ox, scene.position.y - box.min.y + oy, scene.position.z + oz);
  model.updateMatrixWorld(true);

  // 툰 재질과 외곽선(외곽선 두께는 m로 받아 메시의 실제 배율로 나눈다)
  const cache = new Map<THREE.Material, THREE.Material>();
  const meshes: THREE.Mesh[] = [];
  scene.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
  const ws = new THREE.Vector3();
  for (const mesh of meshes) {
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map((m) => toonFrom(m, cache)) : toonFrom(mesh.material, cache);
    mesh.getWorldScale(ws);
    addOutline(mesh, (e.outline ?? 0.035) / Math.max(1e-6, ws.x));
  }

  // 무기 끝·얼굴 소켓: 뼈에 붙이고, 얼굴 소켓의 +z는 배우의 앞을 향하게 한다(컷인 카메라가 그 방향에서 본다)
  for (const [name, s] of Object.entries(e.sockets ?? {}) as [string, SocketEntry][]) {
    const bone = scene.getObjectByName(s.bone);
    if (!bone) { console.warn(`소켓 뼈가 없습니다: ${e.url} ${s.bone}`); continue; }
    const socket = new THREE.Object3D();
    socket.name = name;
    bone.getWorldScale(ws);
    const boneQ = bone.getWorldQuaternion(new THREE.Quaternion());
    // offset은 배우 기준(m) 방향이므로 뼈의 회전·배율을 걷어 내어 뼈 기준으로 바꾼다
    socket.position.set(s.offset[0], s.offset[1], s.offset[2]).applyQuaternion(boneQ.clone().invert()).divide(ws);
    socket.quaternion.copy(boneQ).invert();
    bone.add(socket);
  }
  return { model, clips };
}

class GlbActor implements Actor {
  readonly object = new THREE.Group();
  /** 맞았을 때 젖히고, 쓰러진 뒤 가라앉는 데 쓰는 중간 관절 */
  private readonly pose = new THREE.Group();
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions = new Map<Anim, THREE.AnimationAction>();
  private loopAnim: Anim = 'idle';
  private current: THREE.AnimationAction | null = null;
  private shot: Anim | null = null;
  private shotT = 0;

  constructor(private readonly tpl: Template) {
    const model = cloneSkinned(tpl.model);
    shareSkeletons(model);
    this.pose.add(model);
    this.object.add(this.pose);
    this.mixer = new THREE.AnimationMixer(model);
    this.mixer.addEventListener('finished', (ev) => this.onFinished(ev.action as THREE.AnimationAction));
  }

  private action(anim: Anim): THREE.AnimationAction | null {
    let a = this.actions.get(anim);
    if (a) return a;
    const clip = this.tpl.clips.get(anim);
    if (!clip) return null;
    a = this.mixer.clipAction(clip);
    if (!LOOPING.has(anim)) {
      a.setLoop(THREE.LoopOnce, 1);
      a.clampWhenFinished = true;
      // 한 번 동작은 정해진 길이 안에 끝낸다(쓰러짐은 그 일부 시간에)
      const want = anim === 'death' ? ANIM_SECONDS.death * DEATH_CLIP_SHARE : ANIM_SECONDS[anim as 'attack' | 'hit'];
      a.timeScale = Math.max(1, clip.duration / want);
    }
    this.actions.set(anim, a);
    return a;
  }

  private crossTo(next: THREE.AnimationAction | null, fade: number): void {
    if (!next || next === this.current) return;
    next.reset().setEffectiveWeight(1).play();
    if (this.current) this.current.crossFadeTo(next, fade, false);
    this.current = next;
  }

  play(anim: Anim, loop?: boolean): void {
    if (loop ?? LOOPING.has(anim)) {
      const revived = this.shot === 'death';
      if (revived) this.revive();
      if (anim === this.loopAnim && !revived && this.current) return;
      this.loopAnim = anim;
      if (!this.shot) this.crossTo(this.action(anim), revived ? 0 : FADE);
      return;
    }
    if (this.shot === 'death') return;     // 쓰러지는 중에는 다른 동작을 받지 않는다
    this.shot = anim;
    this.shotT = 0;
    this.pose.rotation.x = 0;              // 앞의 맞음 젖힘이 남지 않게
    const a = this.action(anim);
    if (a === this.current) a?.reset().play();   // 같은 동작을 다시 받으면 처음부터
    else if (a) this.crossTo(a, 0.05);
  }

  private onFinished(action: THREE.AnimationAction): void {
    if (action !== this.current || !this.shot || this.shot === 'death') return;
    this.shot = null;
    this.crossTo(this.action(this.loopAnim), FADE);
  }

  private revive(): void {
    this.shot = null;
    this.mixer.stopAllAction();
    this.current = null;
    this.pose.rotation.set(0, 0, 0);
    this.pose.position.set(0, 0, 0);
    this.pose.scale.setScalar(1);
    this.object.visible = true;
  }

  update(dt: number): void {
    this.mixer.update(dt);
    if (!this.shot) return;
    this.shotT += dt;
    if (this.shot === 'hit' && !this.tpl.clips.has('hit')) {
      // 맞는 클립이 없으면 몸을 뒤로 잠깐 젖힌다
      const k = Math.min(1, this.shotT / ANIM_SECONDS.hit);
      this.pose.rotation.x = -0.35 * Math.sin(Math.PI * k);
      if (k >= 1) { this.pose.rotation.x = 0; this.shot = null; this.crossTo(this.action(this.loopAnim), FADE); }
    } else if (this.shot === 'death') {
      const k = Math.min(1, this.shotT / ANIM_SECONDS.death);
      if (!this.tpl.clips.has('death')) this.pose.rotation.x = -Math.min(1, k / DEATH_CLIP_SHARE) * 1.4;
      const fade = Math.max(0, (k - DEATH_CLIP_SHARE) / (1 - DEATH_CLIP_SHARE));
      this.pose.position.y = -fade * 0.4;
      this.pose.scale.setScalar(Math.max(0.001, 1 - fade));
      if (k >= 1) this.object.visible = false;
    } else if (!this.current || !this.tpl.clips.has(this.shot)) {
      // 클립이 없는 한 번 동작(공격 등)은 그 시간만큼 반복 동작을 이어 간다
      if (this.shotT >= ANIM_SECONDS[this.shot as 'attack' | 'hit']) this.shot = null;
    }
  }
}

/** 복제본의 메시(재질별 조각·외곽선)마다 따로 생긴 뼈대를 하나로 합쳐 뼈 계산을 한 번만 한다. */
function shareSkeletons(root: THREE.Object3D): void {
  const byRoot = new Map<THREE.Bone, THREE.Skeleton>();
  root.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isSkinnedMesh) return;
    const key = m.skeleton.bones[0];
    const shared = byRoot.get(key);
    if (!shared) { byRoot.set(key, m.skeleton); return; }
    if (shared.bones.length === m.skeleton.bones.length && shared.bones.every((b, i) => b === m.skeleton.bones[i])) {
      m.skeleton.dispose();
      m.skeleton = shared;
    }
  });
}
