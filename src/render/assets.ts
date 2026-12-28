import { DETAILED, ILLUSTRATED } from './art-direction';
// 배우(캐릭터·몬스터) 만들기의 단일 입구.
// asset-manifest.json에 kind가 있고 그 glb를 불러왔으면 glb 복제본, 아니면 코드로 만든 도형 배우를 돌려준다.
// 부르는 쪽은 Actor 인터페이스만 쓰므로 glb든 도형이든(섞여 있어도) 바뀌지 않는다.
import * as THREE from 'three';
import { BOIL, BOIL_RATE, battleFace, cutExpression, type BattlePose } from './battle-face';
import { DUO_THRUST, SQUAD_CUT, TRIO_STRIKES } from '../spectacle';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import manifest from './asset-manifest.json';
import { applyLite, countTriangles, liteReady } from './lite-model';
import { dressMonster } from './field-bosses';
import { LANDMARK_BUILDERS } from './primitive-landmarks';
import { createPrimitiveActor } from './primitive-actors';
import { ACTOR_COLORS, BUILDERS as RIG_BUILDERS, bindWeaponCharge, type Rig } from './primitive-rigs';
import { CLASS_ORDER, type ClassId } from '../sim/types';
import type { VisitorPose } from '../sim/yard-visitors';
import { chargeClipWeight, followCharge, poseAmount, trembleAmp } from './charge-pose';
import { type HeroPose, STAFF, STRIKE_AT, attackPose, attackWeight, heroPose, staffDirection, windupTime, wrapSpin } from './hero-pose';
import { WEAPON_CORE } from './hero-weapons';
import { eyeSheet } from './monster-eyes';
import { EYE_COUNT } from './monster-build';
import { FACES, faceOf, type Face } from './face';
import { bakeWind, blow, createWind, wearWind } from './hero-wind';
import { SweepDust } from './repairs';
import { YardMotion } from '../motion/yard';
import { biped, type Assault } from '../motion/assault';
import { crossedFootfall, walkClip } from './gait';
import { addOutline, monsterStencil, toonMaterial } from './toon';

export type Anim = 'idle' | 'charge' | 'attack' | 'hit' | 'death' | 'walk' | 'sweep' | 'rest';

export interface Actor {
  object: THREE.Object3D;
  play(anim: Anim, loop?: boolean): void;
  resetPreview?(): void;
  update(dt: number, pose?: MotionSample): void;
  /** 걷는 속도(m/s): 걸음 빠르기를 맞춘다. */
  setWalkSpeed?(v: number): void;
  /** 이번 프레임에만 마당의 대기·이동 동작을 더한다. */
  setYardMotion?(speed: number): void;
  walkSample?(dt: number): {time: number; weight: number; swing: number};
  sheath?: THREE.Object3D;
  setWindup?(progress: number): void;
  /** 무기를 내려놓거나 다시 쥔다. */
  setUnarmed?(on: boolean): void;
  /** 방금 update에서 발을 디뎠는가. */
  readonly stepped?: boolean;
  setCheering?(on: boolean): void;
  setBed?(on: boolean): void;
  setVisitorPose?(pose: VisitorPose | null, phase: number, marching?: boolean, assault?: Assault): void;
  setHeadWidth?(scale: number): void;
  setEyes?(eyes: number): void;
  /** 네 발·여덟 발 짐승의 달리기(gallop, scuttle, pounce)와 그 한 바퀴의 진행 0..1. null이면 평소 걸음 */
  setStride?(run: string | null, at: number): void;
  setSwordReach?(reach: number | null, lift?: number): void;
  /** 합동기 컷 전용. 3인일 때는 왼쪽·오른쪽·주인공 순서. null이면 본 장면 자세로 복귀. */
  setCutPose?(t: number | null, slot?: number, count?: number, seconds?: number, lead?: number): void;
  /** 합동기 발동·발사에서 짓는 전투 표정. null이면 평소 얼굴로 돌아간다. */
  setExpression?(pose: BattlePose | null, seconds?: number): void;
  /** 합동기의 기운이 머리카락과 옷자락을 밀어 올리는 세기(0이면 평소 그대로, 터질 때 1.25쯤). ki: 몸에 어리는 기운의 색 */
  setWind?(strength: number, seconds?: number, ki?: number): void;
}

export type RestStyle = 'lie' | 'seat';

/** 한 번만 재생되는 동작의 길이(초). 'death'가 끝나면 배우를 풀로 돌려도 된다. */
export const ANIM_SECONDS: Record<'attack' | 'hit' | 'death', number> = { attack: 0.45, hit: 0.25, death: 0.9 };

/** 무기 끝(차지 빛이 붙는 자리)의 Object3D 이름. glb 배우도 같은 이름의 소켓을 둔다. */
export const WEAPON_TIP = 'weaponTip';
/** 얼굴 가운데(발사 컷인 카메라가 보는 자리)의 Object3D 이름. glb 배우도 같은 이름의 소켓을 둔다. 없으면 몸 위쪽을 어림한다. */
export const FACE_SOCKET = 'face';

/**
 * 뼈에 붙이는 소켓: bone 이름과 그 뼈 기준 위치(m, 배우 크기로 잰 값).
 * size(얼굴 소켓만): 컷인 칸이 담을 머리 크기(m, 머리카락 포함 높이). 없으면 도형 배우의 머리 크기(FACE_SIZE_DEFAULT).
 */
export interface SocketEntry { bone: string; offset: [number, number, number]; size?: number; }

/** 도형 배우의 머리 크기(m, 머리카락·모자 포함 높이 어림): 컷인 구도의 기준 */
export const FACE_SIZE_DEFAULT = 0.6;

/**
 * 도형 배우(from)의 무기·빗자루를 떼어 뼈에 쥐여 준다. offset은 뼈 기준(m), rotation은 뼈 기준 오일러각(라디안).
 * 무기 안의 weaponTip도 함께 옮겨 와 차지 빛 자리가 된다.
 */
export interface HeldEntry { from: string; bone: string; offset: [number, number, number]; rotation: [number, number, number]; scale?: number; }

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
  /** 걷기 클립의 발이 땅을 미는 속도(m/s, 크기까지 맞춘 값) */
  walkSpeed?: number;
  /** 이름에 이 글자가 든 메시는 외곽선을 붙이지 않는다(얼굴처럼 오목한 곳에 뒤집힌 외곽선이 비쳐 보이는 메시) */
  outlineSkip?: string[];
  /** 동작 → 클립 이름. 없는 동작은 가장 가까운 클립 이름을 적는다. */
  clips: Partial<Record<Anim, string>>;
  /** 클립을 이 파일(같은 뼈대의 애니메이션 묶음)에서 가져온다. 없으면 url의 클립 */
  animUrl?: string;
  /** 재질 이름이 이 글자로 시작하면 그 색을 곱한다(직업 색 옷) */
  tint?: Record<string, string>;
  /** 노는 자세: lie 벌렁 눕는다, seat 통나무에 앉는다(없으면 선 채로) */
  rest?: RestStyle;
  /** 한 번 동작의 길이(초)를 ANIM_SECONDS 대신 */
  seconds?: Partial<Record<'attack' | 'hit', number>>;
  sockets?: Partial<Record<typeof WEAPON_TIP | typeof FACE_SOCKET, SocketEntry>>;
  weapon?: HeldEntry;
  broom?: HeldEntry;
}
const MANIFEST = manifest as unknown as Record<string, ManifestEntry>;

const LOOPING: ReadonlySet<Anim> = new Set<Anim>(['idle', 'walk', 'charge', 'sweep', 'rest']);
/** 반복 동작끼리 바꿀 때의 섞는 시간(초) */
const FADE = 0.15;
/** 노는 자세로 바뀌는 시간(초), 누운 몸의 높이·앞뒤 자리(m), 통나무의 앞뒤 자리(m) */
const REST_SECONDS = 0.35;
const LIE_Y = 0.16;
const LIE_Z = 0.8;
const SEAT_Z = -0.05;
/** 차지 자세에서 공격 클립으로 넘어가는 섞는 시간(초): 짧되 튀지 않게 */
const ATTACK_FADE = 0.12;
/** 쓰러지는 클립은 death 시간의 이만큼 안에 끝내고, 나머지 시간에 가라앉으며 줄어든다. */
const DEATH_CLIP_SHARE = 0.6;

/** 종류별 대표 색: 매니페스트(glb의 실제 색)가 있으면 그것, 없으면 도형 배우의 색. */
export function actorColor(kind: string): number {
  return glbColors.get(kind) ?? ACTOR_COLORS[kind] ?? 0xcccccc;
}

/** glb kind별 배우 공장과 대표 색. preloadAssets가 채운다. */
const glbFactories = new Map<string, () => Actor>();
const glbColors = new Map<string, number>();
/** 이미 도형 배우를 하나라도 만든 종류. 늦게 온 glb는 이 종류에 쓰지 않는다(풀 안에서 도형·glb가 섞이지 않게). */
const primitiveKinds = new Set<string>();
/** 불러오는 중이거나 끝난 종류(같은 파일을 두 번 요청하지 않게). */
const requested = new Set<string>();

/** 용사 넷(몸 파일 넷 + 공유 애니메이션 묶음)을 이만큼(ms)까지 기다린다. 넘으면 넷 모두 도형 배우로 시작한다. */
export const HERO_TIMEOUT_MS = 12000;
/** 용사 종류: 넷이 한 묶음으로 glb가 되거나 모두 도형으로 남는다(파티가 섞이지 않게). */
const HERO_KINDS: ReadonlySet<string> = new Set<string>(CLASS_ORDER);
/** 원본 그대로 쓰는 종류: 용사와, 엔딩에서 얼굴이 크게 잡히는 마왕. 나머지는 삼각형이 이보다 많으면 줄인다. */
const FULL_DETAIL: ReadonlySet<string> = new Set<string>([...CLASS_ORDER, 'demonLord']);
const LITE_ABOVE = 5000;
/** 시작하자마자 마당(200m 문지기 고리)에서 보이는 몬스터: 용사처럼 시작 전에 기다린다(늦으면 그 종류만 도형). */
const EARLY_KINDS: ReadonlySet<string> = new Set<string>(['gatekeeper']);

function assetUrl(file: string): string {
  // GitHub Pages 하위 경로(--base=./)에서도 맞도록 BASE_URL 기준
  const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? './';
  return `${base.endsWith('/') ? base : `${base}/`}assets/${file}`;
}

export interface LoadedGltf { scene: THREE.Object3D; animations: THREE.AnimationClip[]; }

/** 테스트에서 매니페스트·불러오기·시간 제한을 바꿔 끼운다. */
export interface PreloadOptions {
  manifest?: Record<string, ManifestEntry>;
  load?: (url: string) => Promise<LoadedGltf>;
  /** 파일 이름 → 주소(기본: BASE_URL/assets/파일) */
  fileUrl?: (file: string) => string;
  /** 용사 묶음을 기다리는 시간(ms) */
  heroTimeoutMs?: number;
  /** 몬스터를 줄이지 않고 원본 그대로 쓴다(삼각형 비교 페이지) */
  original?: boolean;
}

/** 배우의 발바닥이 땅(0)보다 떠 있는 높이(m): 큰길(ROAD_LIFT)보다 조금 위. */
export const FOOT_CLEAR = 0.05;

/** preloadAssets의 결과: background는 몬스터 glb가 모두 끝났을 때(성공·실패) 풀린다. 시작은 이것을 기다리지 않는다. */
export interface PreloadResult { background: Promise<void>; }

/**
 * 두 단계로 불러온다.
 * 1) 용사 넷의 몸과 공유 애니메이션 묶음을 먼저 요청하고 heroTimeoutMs까지 기다린다. 모두 제때 오면 넷 모두 glb,
 *    하나라도 없거나 늦으면 넷 모두 도형 배우(이번 페이지 동안). 이 단계가 끝나면 바로 돌아온다.
 * 2) 몬스터 glb는 그다음 뒤에서 받는다(시작을 늦추지 않는다). 그 종류를 하나도 만들기 전에 오면 glb로 바뀐다.
 */
export async function preloadAssets(opts: PreloadOptions = {}): Promise<PreloadResult> {
  const list = opts.manifest ?? MANIFEST;
  const kinds = Object.keys(list).filter((k) => !requested.has(k));
  for (const k of kinds) requested.add(k);
  let loader: GLTFLoader | null = null;
  const load = opts.load ?? ((url: string) => (loader ??= new GLTFLoader()).loadAsync(url));
  const fileUrl = opts.fileUrl ?? assetUrl;
  // 여러 종류가 같이 쓰는 애니메이션 묶음은 한 번만 받는다
  const files = new Map<string, Promise<LoadedGltf>>();
  const fetchFile = (file: string) => {
    let f = files.get(file);
    if (!f) { f = load(fileUrl(file)); files.set(file, f); }
    return f;
  };
  const templateOf = async (kind: string): Promise<Template> => {
    const entry = list[kind];
    const [gltf, anims] = await Promise.all([fetchFile(entry.url), entry.animUrl ? fetchFile(entry.animUrl) : null]);
    const template = prepareTemplate(gltf.scene, anims ? anims.animations : gltf.animations, entry, kind);
    // 떼로 나오는 몬스터는 처음부터 줄인 모델을 쓴다. 이미 가벼운 종은 그대로 둔다.
    if (!opts.original && !FULL_DETAIL.has(kind) && countTriangles(template.model) > LITE_ABOVE && await liteReady) applyLite(template.model, 'medium');
    return template;
  };
  const register = (kind: string, template: Template) => {
    glbFactories.set(kind, () => new GlbActor(template, kind));
    glbColors.set(kind, new THREE.Color(list[kind].color).getHex());
  };

  // 1단계: 용사 묶음(전부 아니면 전무)과, 같은 시간 제한 안에서 처음부터 보이는 몬스터
  const early = kinds.filter((k) => EARLY_KINDS.has(k)).map(async (kind) => {
    try {
      const template = await templateOf(kind);
      if (!primitiveKinds.has(kind)) register(kind, template);
    } catch (err) {
      console.warn(`glb를 불러오지 못해 도형 배우를 씁니다: ${kind}`, err);
    }
  });
  let earlyTimer: ReturnType<typeof setTimeout> | undefined;
  const earlyDone = Promise.race([
    Promise.all(early),
    new Promise<void>((res) => { earlyTimer = setTimeout(res, opts.heroTimeoutMs ?? HERO_TIMEOUT_MS); }),
  ]).finally(() => clearTimeout(earlyTimer));
  const heroes = kinds.filter((k) => HERO_KINDS.has(k));
  if (heroes.length > 0) {
    const set = Promise.all(heroes.map(templateOf));
    set.catch(() => undefined);     // 시간 초과 뒤의 실패는 조용히
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<'timeout'>((res) => { timer = setTimeout(() => res('timeout'), opts.heroTimeoutMs ?? HERO_TIMEOUT_MS); });
    try {
      const r = await Promise.race([set, timeout]);
      if (r === 'timeout') console.warn('용사 glb가 제때 오지 않아 도형 용사로 시작합니다');
      else heroes.forEach((k, i) => register(k, r[i]));
    } catch (err) {
      console.warn('용사 glb를 불러오지 못해 도형 용사로 시작합니다', err);
    } finally {
      clearTimeout(timer);
    }
  }

  await earlyDone;

  // 2단계: 몬스터는 뒤에서
  const background = Promise.all(kinds.filter((k) => !HERO_KINDS.has(k) && !EARLY_KINDS.has(k)).map(async (kind) => {
    try {
      const template = await templateOf(kind);
      if (primitiveKinds.has(kind)) {
        console.warn(`glb가 늦게 와서 이번에는 도형 배우를 계속 씁니다: ${kind}`);
        return;
      }
      register(kind, template);
    } catch (err) {
      // 파일이 없거나 깨졌으면 그 종류만 도형 배우로 남는다
      console.warn(`glb를 불러오지 못해 도형 배우를 씁니다: ${kind}`, err);
    }
  }).concat(early)).then(() => undefined);
  return { background };
}

// 모션 페이지에서만 쓰는 절대 시간 샘플러. 본편과 같은 클립, 표정, 관절 보정을 쓴다.
export type PoseSample = HeroPose & { foreR?: HeroPose['armR']; foreL?: HeroPose['armL'] };
/** head: 튼 몸 위에서 고개만 더 돌리는 각(라디안, 왼쪽 +) */
type MotionSample = PoseSample & { weight?: number; face?: Face; head?: number };
export function createMotionActor(cls: ClassId) {
  const actor = createActor(cls);
  if (!(actor instanceof GlbActor)) throw new Error(cls + ' 모델 로딩 실패');
  return actor;
}

/** kind는 ClassId 또는 monsters.json의 키. */
export function createActor(kind: string): Actor {
  const glb = glbFactories.get(kind);
  if (glb) {
    try {
      return glb();
    } catch (err) {
      // 복제가 실패하면 이 배우만 도형으로 대신한다(이미 나온 glb 배우는 그대로)
      console.warn(`glb 배우를 만들지 못해 도형 배우를 씁니다: ${kind}`, err);
      glbFactories.delete(kind);
      glbColors.delete(kind);
    }
  }
  primitiveKinds.add(kind);
  return createPrimitiveActor(kind);
}

// ── glb 배우 ───────────────────────────────────────────────────────

interface Template {
  /** 크기·방향·바닥 맞춤이 끝난 모델(복제의 원본). 재질·형상은 모든 복제본이 공유한다. */
  model: THREE.Object3D;
  clips: Map<Anim, THREE.AnimationClip>;
  seconds: Partial<Record<'attack' | 'hit', number>>;
  rest?: RestStyle;
  walkSpeed?: number;
  /** 걷기에서 크게 흔드는 뼈의 가운데 자세(흔들림을 이 둘레로 키운다) */
  strideMid: Map<string, THREE.Quaternion>;
}

/** 원래 색·텍스처를 지닌 툰 재질(원본 재질마다 하나, 모든 복제본이 공유). */
function toonFrom(src: THREE.Material, cache: Map<THREE.Material, THREE.Material>, kind: string, tint?: Record<string, string>): THREE.Material {
  let mat = cache.get(src);
  if (mat) return mat;
  const s = src as THREE.MeshStandardMaterial;
  const color = s.color ? s.color.clone() : new THREE.Color(0xffffff);
  for (const [prefix, hex] of Object.entries(tint ?? {})) if (s.name.startsWith(prefix)) color.multiply(new THREE.Color(hex));
  const toon = toonMaterial(color.getHex(), { vertexColors: s.vertexColors });
  if (ILLUSTRATED && s.name === 'Hair') toon.defines = { ...toon.defines, INK_HAIR: 1 };
  if (DETAILED) {
    const defs = toon.defines!;
    if (HERO_KINDS.has(kind)) defs.INK_HERO = 1;
    if (s.name === 'Tank') {
      defs.INK_CLOTH = 1;
      if (HERO_KINDS.has(kind)) defs.INK_PAJAMAS = 1;
    }
    if (s.name === 'Shorts') defs.INK_SHORTS = 1;
    if (s.name === 'Skin' && kind !== 'golem' && kind !== 'skeleton') {
      defs.INK_SKIN = 1;
      if (biped(kind)) defs.INK_HIDE = 1;
    }
    if (kind === 'skeleton' && /^(Skin|Rib)$/.test(s.name)) defs.INK_BONE = 1;
    if (kind === 'demon' && s.name === 'Wing') defs.INK_WING = 1;
    if (/^(Steel2?|Iron|Gold2?|Crown|Gem|Badge|Star|Rune|Spike)$/.test(s.name)) defs.INK_METAL = 1;
    if (kind === 'knight' && /^Steel2?$/.test(s.name)) defs.INK_PLATE = 1;
    if (/^(Horn|Tusk|Fang)$/.test(s.name)) defs.INK_HORN = 1;
    if (kind === 'demonLord' && s.name === 'Horn') defs.INK_ROYAL = 1;
    if (kind === 'golem' && /^(Skin|RockA|RockB)$/.test(s.name)) defs.INK_STONE = 1;
    if (s.name === 'Hair') defs.INK_LOCKS = 1;
  }
  if (s.map) toon.map = s.map;
  if (s.emissive) toon.emissive.copy(s.emissive);
  if (s.emissiveMap) toon.emissiveMap = s.emissiveMap;
  if (s.transparent || s.alphaTest > 0) { toon.alphaTest = s.alphaTest; toon.transparent = s.transparent; }
  toon.side = s.side;
  toon.depthWrite = s.depthWrite;
  toon.name = s.name;
  mat = toon;
  cache.set(src, mat);
  return mat;
}

const LEG_BONES = new Set(['thigh_l', 'calf_l', 'foot_l', 'toes_l', 'thigh_r', 'calf_r', 'foot_r', 'toes_r']);
const STRIDE_BONES = ['thigh_l', 'thigh_r', 'upperarm_l', 'upperarm_r'];

/** 걷기 클립에서 팔다리 뼈의 가운데 자세: 반 걸음 떨어진 두 순간의 중간. */
function strideMid(walk: THREE.AnimationClip | undefined): Map<string, THREE.Quaternion> {
  const out = new Map<string, THREE.Quaternion>();
  for (const bone of STRIDE_BONES) {
    const track = walk?.tracks.find((t) => t.name === `${bone}.quaternion`);
    if (!walk || !track) continue;
    const at = track.InterpolantFactoryMethodLinear(new Float32Array(4));
    const a = new THREE.Quaternion().fromArray(at.evaluate(walk.duration / 4));
    out.set(bone, a.slerp(new THREE.Quaternion().fromArray(at.evaluate(walk.duration * 3 / 4)), 0.5));
  }
  return out;
}

function prepareTemplate(scene: THREE.Object3D, animations: THREE.AnimationClip[], e: ManifestEntry, kind: string): Template {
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

  // 대기 자세 첫 장면으로 바닥(발끝)을 찾아 세운다. 길은 땅보다 3~4cm 떠 있어서 그만큼 띄워 신발이 묻히지 않게 한다
  const idle = clips.get('idle');
  if (idle) {
    const mixer = new THREE.AnimationMixer(scene);
    mixer.clipAction(idle).play();
    mixer.update(0);
  }
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model, true);
  const [ox, oy, oz] = e.offset ?? [0, 0, 0];
  scene.position.set(scene.position.x + ox, scene.position.y - box.min.y + oy + FOOT_CLEAR, scene.position.z + oz);
  model.updateMatrixWorld(true);

  // 툰 재질과 외곽선(외곽선 두께는 m로 받아 메시의 실제 배율로 나눈다)
  const silhouette = HERO_KINDS.has(kind) ? kind as ClassId : 'monster';
  const cache = new Map<THREE.Material, THREE.Material>();
  const meshes: THREE.Mesh[] = [];
  scene.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
  const ws = new THREE.Vector3();
  for (const mesh of meshes) {
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map((m) => toonFrom(m, cache, kind, e.tint)) : toonFrom(mesh.material, cache, kind, e.tint);
    // 헝클어진 앞머리의 꼭대기만 비대칭으로 눕힌다. 얼굴과 소켓은 그대로 둔다.
    if (DETAILED && kind === 'sword' && !Array.isArray(mesh.material) && mesh.material.name === 'Hair') {
      mesh.geometry = mesh.geometry.clone();
      const p = mesh.geometry.getAttribute('position');
      for (let i = 0; i < p.count; i++) {
        const t = THREE.MathUtils.smoothstep(p.getY(i), 1.95, 2.44);
        p.setXYZ(i,p.getX(i)*(1+.18*t)-.116*t,p.getY(i)+.108*t,p.getZ(i)+.057*t);
      }
      mesh.geometry.computeVertexNormals();
      mesh.geometry.computeBoundingSphere();
    }
    if (e.outlineSkip?.some((n) => mesh.name.toLowerCase().includes(n.toLowerCase()))) continue;
    mesh.getWorldScale(ws);
    addOutline(mesh, (e.outline ?? 0.035) / Math.max(1e-6, ws.x), silhouette);
    if (silhouette !== 'monster' && !Array.isArray(mesh.material)) bakeWind(mesh.geometry, silhouette, mesh.material.name, (mesh.getObjectByName('outline') as THREE.Mesh).geometry);
  }

  dressMonster(scene, kind);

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
    socket.scale.set(1 / ws.x, 1 / ws.y, 1 / ws.z);   // 소켓에 붙는 것(차지 빛 등)이 m 크기를 지키게
    if (s.size !== undefined) socket.userData.faceSize = s.size;
    bone.add(socket);
  }

  // 도형 배우의 무기·빗자루(그 안의 weaponTip 포함)를 뼈에 쥐여 준다. 복제할 때 함께 복제된다(형상·재질 공유).
  const held: [string, HeldEntry | undefined][] = [[HELD_WEAPON, e.weapon], [HELD_BROOM, e.broom]];
  const rigs = new Map<string, Rig>();    // 무기와 빗자루를 같은 도형 배우 하나에서 떼어 온다
  for (const [name, h] of held) {
    if (!h) continue;
    const bone = scene.getObjectByName(h.bone);
    const build = RIG_BUILDERS[h.from] ?? LANDMARK_BUILDERS[h.from];
    if (!bone || !build) { console.warn(`무기를 붙일 수 없습니다: ${e.url} ${h.from} ${h.bone}`); continue; }
    let rig = rigs.get(h.from);
    if (!rig) { rig = build(); rigs.set(h.from, rig); }
    const item = name === HELD_WEAPON ? rig.weapon : rig.broom;
    if (!item) continue;
    item.removeFromParent();
    item.position.set(0, 0, 0);
    item.visible = true;
    if (name === HELD_BROOM) item.rotation.set(0, 0, 0);
    const holder = new THREE.Group();
    holder.name = name;
    holder.visible = name === HELD_WEAPON;
    bone.getWorldScale(ws);
    holder.position.set(h.offset[0], h.offset[1], h.offset[2]).divide(ws);
    holder.rotation.set(h.rotation[0], h.rotation[1], h.rotation[2]);
    holder.scale.set(1 / ws.x, 1 / ws.y, 1 / ws.z).multiplyScalar(h.scale ?? 1);
    holder.add(item);
    bone.add(holder);
  }
  return { model, clips, seconds: e.seconds ?? {}, rest: e.rest, walkSpeed: e.walkSpeed, strideMid: strideMid(clips.get('walk')) };
}

/** 뼈에 쥐여 준 무기·빗자루 묶음의 이름(빗자루질 때 서로 바꿔 보인다). */
const HELD_WEAPON = 'heldWeapon';
const HELD_BROOM = 'heldBroom';
/** 대기할 때 팔과 소품 방향(몸 기준: +x 왼쪽, +y 위, +z 앞). */
const SHOULDER = { upper: [-0.7, -0.6, 0.4], fore: [-0.25, 0.6, 0.75], wy: [-0.42, 0.68, -0.6], wz: [0, 0.66, 0.75] } as const;

/**
 * glb 배우. 용사는 setCharge로 차지 자세를 받는다: 대기·차지 클립을 차지 비율로 섞고,
 * 그 위에 팔·무기와 온몸을 차지·공격 자세로 움직이며(hero-pose.ts), 높은 차지에서 떤다. 쥔 소품(시위·구슬·성물)도 차지를 따른다.
 * 쏘면 자세는 조금 천천히 풀리고 공격 클립이 그 자세에서 섞여 들어온다.
 */
class GlbActor implements Actor {
  stepped = false;
  readonly object = new THREE.Group();
  private readonly cls: ClassId | null;
  private readonly bones: (THREE.Object3D | null)[] = [];
  private readonly saved: THREE.Quaternion[] = [];
  private readonly weaponFx: ((pull: number, t: number) => void) | null;
  private chargeTarget = 0;
  private windup = 0;
  private preparedShot = false;
  private unarmed = false;

  /** 무기를 내려놓는다(맨손으로 기를 쏘는 합동기). */
  setUnarmed(on: boolean): void {
    if (on === this.unarmed) return;
    this.unarmed = on;
    if (on && this.weapon) this.weapon.visible = false;
    if (on && this.sheath) this.sheath.visible = false;
  }

  setWindup(progress: number): void { this.windup = progress; }
  private chargeLevel = 0;
  private pull = 0;
  private clock = 0;
  private readonly faceShift: number;
  /** 대기·차지 클립을 차지 비율로 섞는 중인가 */
  private blending = false;
  private readonly qa = new THREE.Quaternion();
  private readonly qp = new THREE.Quaternion();
  private readonly qm = new THREE.Quaternion();
  private readonly qr = new THREE.Quaternion();
  /** 맞았을 때 젖히고, 쓰러진 뒤 가라앉는 데 쓰는 중간 관절 */
  private readonly pose = new THREE.Group();
  /** 공격하며 돌고 뛰고 눌리는 관절 */
  private readonly act = new THREE.Group();
  private readonly weaponCore: THREE.Object3D | null;
  /** 무기 묶음 안에서 무기가 돌아간 만큼의 거꾸로 */
  private readonly coreTurn = new THREE.Quaternion();
  private readonly handR: THREE.Object3D | null;
  private readonly handL: THREE.Object3D | null;
  private readonly va = new THREE.Vector3();
  private readonly vb = new THREE.Vector3();
  private readonly vc = new THREE.Vector3();
  private readonly m4 = new THREE.Matrix4();
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions = new Map<Anim, THREE.AnimationAction>();
  private loopAnim: Anim = 'idle';
  private current: THREE.AnimationAction | null = null;
  private shot: Anim | null = null;
  private shotT = 0;
  /** 노는 자세로 들어간 정도(0..1)와 깔고 앉는 통나무 */
  private restLevel = 0;
  private seat: THREE.Mesh | null = null;

  constructor(private readonly tpl: Template, private readonly kind = '') {
    const model = cloneSkinned(tpl.model);
    shareSkeletons(model);
    this.act.add(model);
    this.pose.add(this.act);
    this.object.add(this.pose);
    this.mixer = new THREE.AnimationMixer(model);
    this.mixer.addEventListener('finished', (ev) => this.onFinished(ev.action as THREE.AnimationAction));
    this.weapon = model.getObjectByName(HELD_WEAPON) ?? null;
    this.broom = model.getObjectByName(HELD_BROOM) ?? null;
    this.cls = HERO_KINDS.has(kind) ? kind as ClassId : null;
    // 이름 길이가 같은 궁수와 성직자도 각자 다른 박자에 하품한다.
    this.faceShift = this.cls ? { sword: 11.5, archer: .8, mage: 9.2, priest: 5.6 }[this.cls] : Math.random() * 13;
    this.handR = model.getObjectByName('hand_r') ?? null;
    this.handL = model.getObjectByName('hand_l') ?? null;
    this.weaponCore = this.weapon?.getObjectByName(WEAPON_CORE) ?? null;
    if (this.cls || biped(kind)) {
      for (const bone of [this.weapon, ...['upperarm_r', 'lowerarm_r', 'upperarm_l', 'lowerarm_l'].map((n) => model.getObjectByName(n) ?? null)]) {
        this.bones.push(bone);
        this.saved.push(bone ? bone.quaternion.clone() : new THREE.Quaternion());
      }
      if (!this.cls) {
        for (const name of ['foot_r', 'spine_01', 'spine_03', 'Head']) {
          // Head는 얼굴 메시와 이름이 겹친다. 척추 아래에서 실제 머리뼈를 찾는다.
          const joint = name === 'Head' ? model.getObjectByName('spine_03')?.children.find(o => o.name.startsWith('Head')) ?? null
            : model.getObjectByName(name) ?? null;
          this.bones.push(joint);
          this.saved.push(joint?.quaternion.clone() ?? new THREE.Quaternion());
        }
      }
      for (let o: THREE.Object3D | null = this.weaponCore; o && o !== this.weapon; o = o.parent) this.coreTurn.premultiply(o.quaternion);
      this.coreTurn.invert();
    }
    if (tpl.rest === 'seat') {
      this.seat = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.8, 10), toonMaterial(0x7a4f2c));
      this.seat.rotation.z = Math.PI / 2;
      this.seat.position.set(0, 0.2, SEAT_Z);
      this.seat.visible = false;
      this.object.add(this.seat);
    }
    this.weaponFx = this.weapon ? bindWeaponCharge(this.weapon) : null;
    const stencil = this.cls ? undefined : monsterStencil();
    model.traverse((o) => {
      const mesh = o as THREE.Mesh, m = mesh.material as THREE.MeshToonMaterial | undefined;
      if (stencil && (Array.isArray(m) ? m.some(mat => mat.stencilWrite) : m?.stencilWrite)) mesh.onBeforeRender = stencil;
      if (m?.name !== 'Face' || !m.map) return;
      // 표정은 배우마다 따로 바뀐다(그림 자체는 나눠 쓴다)
      const own = m.clone();
      own.map = this.face = m.map.clone();
      this.faceMaterial = own;
      mesh.material = own;
    });
    if (this.cls) wearWind(model, this.wind, this.faceMaterial);
    for (const [name, mid] of tpl.strideMid) {
      const bone = model.getObjectByName(name);
      if (bone) this.strides.push({ bone, mid, saved: bone.quaternion.clone() });
    }
  }

  /** 도입 중 손을 뻗고 검을 들어 올리는 정도. null이면 평소 자세로 돌아간다. */
  private reach: number | null = null;
  private cheering = false;
  setCheering(on: boolean): void { this.cheering = on; }
  private lift = 0;
  setSwordReach(reach: number | null, lift = 0): void {
    this.reach = reach;
    this.lift = lift;
  }

  /** 잠자리에 눕는다(앉아 노는 용사도 눕는다). */
  setBed(on: boolean): void { this.bed = on; }

  private visitorPose: VisitorPose | null = null;
  private visitorPhase = 0;
  private marching = false;
  private assault?: Assault;
  private readonly armDir: [number, number, number] = [0, 0, 0];
  private headWidth?: number;
  private eyes = 0;
  private expressions?: THREE.Texture;

  setEyes(eyes: number): void {
    this.eyes = eyes;
    if (eyes && this.face && !this.expressions) this.expressions = eyeSheet(this.kind, this.face)?.clone();
  }


  /** 근접 마물의 머리는 몸통보다 너비 차이를 줄여 표정을 지킨다. */
  setHeadWidth(scale: number): void {
    const head = this.bones[8];
    if (this.cls || !head) return;
    this.headWidth ??= head.scale.x;
    head.scale.x = this.headWidth * scale;
  }

  setVisitorPose(pose: VisitorPose | null, phase: number, marching = false, assault?: Assault): void {
    this.assault = assault;
    this.marching = marching;
    if (this.visitorPose && !pose) {
      this.restLevel = 0;
      this.pose.rotation.x = 0;
      this.pose.position.set(0, 0, 0);
    }
    this.visitorPose = pose;
    this.visitorPhase = phase;
    this.bed = pose === 'sleep';
  }
  private bed = false;

  private samplePose?: MotionSample;
  private sampleWalk = 0;

  sampleMotion(seconds: number, level: number, windup: number, attack: number | null, pose?: MotionSample, walk?: {time: number; weight: number}): void {
    if (!this.blending) this.play('charge');
    this.clock = seconds;
    this.chargeTarget = this.chargeLevel = level;
    this.windup = windup;
    this.shot = attack === null ? null : 'attack';
    this.shotT = attack ?? 0;
    this.pull = attack === null ? level : level * Math.exp(-40 * Math.max(0, attack - STRIKE_AT));
    for (const a of this.actions.values()) a.time = seconds % a.getClip().duration;
    this.sampleWalk = walk?.weight ?? 0;
    if (walk) {
      const stride = this.action('walk');
      if (stride) {
        stride.time = THREE.MathUtils.euclideanModulo(walk.time, stride.getClip().duration);
        stride.setEffectiveWeight(walk.weight).play();
      }
    }
    this.update(0, pose);
    this.sampleWalk = 0;
    this.object.updateMatrixWorld(true);
  }

  /** 차지 비율 0..1(용사만 자세가 바뀐다). */
  setCharge(ratio: number): void {
    this.chargeTarget = Number.isFinite(ratio) ? Math.min(1, Math.max(0, ratio)) : 0;
  }

  private readonly strides: { bone: THREE.Object3D; mid: THREE.Quaternion; saved: THREE.Quaternion }[] = [];
  private stride = 1;
  /** 얼굴 그림(칸을 옮겨 표정을 바꾼다) */
  private face: THREE.Texture | null = null;

  sheath?: THREE.Object3D;

  /** 실제 걷기 클립의 다음 발걸음 위상. 팔을 별도 타이머로 흔들지 않는다. */
  walkSample(dt: number) {
    const walk = this.actions.get('walk');
    if (!walk?.isRunning()) return { time: 0, weight: 0, swing: 0 };
    const time = walk.time + dt * walk.timeScale;
    const weight = walk.getEffectiveWeight();
    return { time, weight, swing: weight * Math.sin(2 * Math.PI * time / walk.getClip().duration) };
  }

  /** 차지하거나 공격하는 동안에도 걸으면 다리는 걷기 클립을 따른다: 다리뼈와 그 곡선, 걷기 시계(초), 섞은 몫 0..1 */
  private legs?: { bone: THREE.Object3D; curve: THREE.Interpolant; saved: THREE.Quaternion; mid?: THREE.Quaternion }[];
  private legTime = 0;
  private legLevel = 0;
  private roaming = false;

  private walkingLegs() {
    const clip = this.tpl.clips.get('walk');
    return this.legs ??= !clip ? [] : clip.tracks.flatMap(track => {
      const [name, kind] = track.name.split('.');
      if (kind !== 'quaternion' || !LEG_BONES.has(name)) return [];
      const bone = this.act.getObjectByName(name);
      return bone ? [{ bone, curve: (track as unknown as { createInterpolant(): THREE.Interpolant }).createInterpolant(), saved: bone.quaternion.clone(), mid: this.tpl.strideMid.get(name) }] : [];
    });
  }

  /** 클립과 자세를 다 입힌 뒤 부른다. 발을 디뎠으면 true. */
  private stepLegs(dt: number): boolean {
    const clip = this.tpl.clips.get('walk'), walk = this.actions.get('walk');
    if (!clip || !walk) return false;
    const pure = this.loopAnim === 'walk' && !this.shot && walk === this.current;
    const busy = this.roaming && !pure && (this.shot === 'attack' || this.loopAnim === 'charge');
    this.legLevel = Math.min(1, Math.max(0, this.legLevel + (busy ? dt / .08 : -dt / .12)));
    if (pure && this.legLevel <= 0) { this.legTime = walk.time; return false; }
    const before = this.legTime / clip.duration;
    this.legTime = (this.legTime + dt * walk.timeScale) % clip.duration;
    if (this.legLevel <= 0) return false;
    const k = THREE.MathUtils.smoothstep(this.legLevel, 0, 1);
    for (const leg of this.walkingLegs()) {
      const [x, y, z, w] = leg.curve.evaluate(this.legTime) as ArrayLike<number> as number[];
      leg.saved.copy(leg.bone.quaternion);
      this.qm.set(x, y, z, w);
      if (leg.mid) this.widen(leg.mid, this.stride - 1);
      leg.bone.quaternion.slerp(this.qm, k);
    }
    this.legsOn = true;
    return this.legLevel > .5 && crossedFootfall(before, this.legTime / clip.duration);
  }
  private legsOn = false;

  /** qm을 가운데 자세 mid에서 벗어난 만큼 k배 더 벌린다. */
  private widen(mid: THREE.Quaternion, k: number): void {
    this.qm.premultiply(this.qr.copy(mid).invert());
    if (this.qm.w < 0) this.qm.set(-this.qm.x, -this.qm.y, -this.qm.z, -this.qm.w);
    const sin = Math.hypot(this.qm.x, this.qm.y, this.qm.z);
    if (sin > 1e-5) {
      const half = Math.atan2(sin, this.qm.w) * (1 + k), m = Math.sin(half) / sin;
      this.qm.set(this.qm.x * m, this.qm.y * m, this.qm.z * m, Math.cos(half));
    }
    this.qm.premultiply(mid);
  }

  private yardMotion?: YardMotion;
  private yardSpeed = -1;

  setYardMotion(speed: number): void {
    if (!this.cls) return;
    this.yardMotion ??= new YardMotion(this.cls, this.act);
    this.yardSpeed = speed;
  }

  setWalkSpeed(v: number): void {
    this.roaming = v > .3;
    const walk = v > 0 ? this.action('walk') : null;
    if (!walk) return;
    const c = walkClip(v, this.tpl.walkSpeed);
    walk.timeScale = c.rate;
    this.stride = c.stride;
  }

  /** 걷는 동안 팔다리를 보폭만큼 더 크게 흔든다. */
  private applyStride(): void {
    const w = this.actions.get('walk');
    const k = w?.isRunning() ? w.getEffectiveWeight() * (this.stride - 1) : 0;
    for (const s of this.strides) {
      s.saved.copy(s.bone.quaternion);
      if (k <= 0.001) continue;
      this.qm.copy(s.mid).invert().multiply(s.bone.quaternion);      // 가운데 자세에서 벗어난 회전
      if (this.qm.w < 0) this.qm.set(-this.qm.x, -this.qm.y, -this.qm.z, -this.qm.w);
      const sin = Math.hypot(this.qm.x, this.qm.y, this.qm.z);
      if (sin < 1e-5) continue;
      const half = Math.atan2(sin, this.qm.w) * (1 + k), m = Math.sin(half) / sin;
      this.qm.set(this.qm.x * m, this.qm.y * m, this.qm.z * m, Math.cos(half));
      s.bone.quaternion.copy(s.mid).multiply(this.qm);
    }
  }

  private readonly weapon: THREE.Object3D | null;
  private sweepDust?: SweepDust;
  private readonly broom: THREE.Object3D | null;

  private oneShotSeconds(anim: 'attack' | 'hit'): number {
    return this.tpl.seconds[anim] ?? ANIM_SECONDS[anim];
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
      const want = anim === 'death' ? ANIM_SECONDS.death * DEATH_CLIP_SHARE : this.oneShotSeconds(anim as 'attack' | 'hit');
      a.timeScale = Math.max(1, clip.duration / want);
    }
    this.actions.set(anim, a);
    return a;
  }

  private crossTo(next: THREE.AnimationAction | null, fade: number): void {
    if (this.blending) { this.leaveBlend(next, fade); return; }
    if (!next || next === this.current) return;
    next.reset().setEffectiveWeight(1).play();
    // 공격하며 걷던 발걸음을 이어 간다
    if (this.legLevel > 0 && next === this.actions.get('walk')) next.time = this.legTime;
    if (this.current) this.current.crossFadeTo(next, fade, false);
    this.current = next;
  }

  /** 대기·차지 클립 섞기를 시작한다(이미 돌고 있는 대기 클립은 이어서). 다른 반복 동작은 흐려 보낸다. */
  private enterBlend(): void {
    const idle = this.action('idle'), charge = this.action('charge');
    if (!idle || !charge) { this.crossTo(charge ?? idle, FADE); return; }
    if (!this.blending && this.current && this.current !== idle && this.current !== charge) this.current.fadeOut(FADE);
    for (const a of [idle, charge]) {
      const was = a.isRunning() && a.getEffectiveWeight() > 0;
      a.stopFading();
      a.enabled = true;
      if (!was) { a.reset(); a.play(); }
    }
    this.blending = true;
    this.current = charge;
    this.applyBlendWeights();
  }

  /** 섞기를 끝내고 next로 fade초에 걸쳐 넘어간다(섞인 두 클립 모두 그 무게에서 흐려진다). */
  private leaveBlend(next: THREE.AnimationAction | null, fade: number): void {
    this.blending = false;
    const idle = this.actions.get('idle'), charge = this.actions.get('charge');
    for (const a of [idle, charge]) if (a && a !== next && a.isRunning()) a.fadeOut(fade);
    if (next) {
      const keep = next === idle || next === charge;
      if (keep) { next.stopFading(); next.setEffectiveWeight(1); }
      else next.reset().setEffectiveWeight(1).fadeIn(fade).play();
    }
    this.current = next;
  }

  private applyBlendWeights(): void {
    const idle = this.actions.get('idle'), charge = this.actions.get('charge');
    // 궁수 시안은 양팔을 직접 움직이므로 조준 클립의 어깨 회전을 겹치지 않는다.
    const w = this.samplePose && this.cls === 'archer' ? 0 : chargeClipWeight(this.chargeLevel);
    idle?.setEffectiveWeight((1 - w) * (1 - this.sampleWalk));
    charge?.setEffectiveWeight(w * (1 - this.sampleWalk));
  }

  play(anim: Anim, loop?: boolean): void {
    if (loop ?? LOOPING.has(anim)) {
      const revived = this.shot === 'death';
      if (revived) this.revive();
      if (anim === this.loopAnim && !revived && this.current) return;
      this.loopAnim = anim;
      if (this.shot) return;
      // 용사의 차지는 대기·차지 클립 섞기로. 차지에서 대기로 돌아갈 때는 섞기를 그대로 두고 자세가 풀리는 대로 무게가 옮겨 간다.
      if (this.cls && anim === 'charge') this.enterBlend();
      else if (this.cls && anim === 'idle' && this.blending) this.current = this.actions.get('idle') ?? this.current;
      else this.crossTo(this.action(anim), revived ? 0 : FADE);
      return;
    }
    if (this.shot === 'death') return;     // 쓰러지는 중에는 다른 동작을 받지 않는다
    this.shot = anim;
    this.preparedShot = anim === 'attack' && this.windup > .8;
    this.shotT = this.preparedShot && this.cls ? windupTime(this.cls, 1) : 0;
    this.pose.rotation.x = 0;              // 앞의 맞음 젖힘이 남지 않게
    const a = this.action(anim);
    if (a && this.blending) this.leaveBlend(a, ATTACK_FADE);     // 차지 자세에서 공격으로: 튀지 않게 조금 길게 섞는다
    else if (a === this.current) a?.reset().play();   // 같은 동작을 다시 받으면 처음부터
    else if (a) this.crossTo(a, 0.05);
  }

  /** 한 번 동작이 끝나면 반복 동작으로(차지 중이면 섞기로). */
  private resumeLoop(): void {
    if (this.cls && this.loopAnim === 'charge') this.enterBlend();
    else this.crossTo(this.action(this.loopAnim), FADE);
  }

  private onFinished(action: THREE.AnimationAction): void {
    if (action !== this.current || !this.shot || this.shot === 'death') return;
    this.resumeLoop();
    // 클립 없는 맞음(젖힘) 도중에 앞 동작 클립이 끝났으면 젖힘은 제 시간에 update가 끝낸다
    if (this.shot === 'hit' && !this.tpl.clips.has('hit')) return;
    this.shot = null;
    this.pose.rotation.x = 0;
  }

  resetPreview(): void {
    this.revive();
    this.clock = 0;
    this.mixer.setTime(0);
  }

  private revive(): void {
    this.shot = null;
    this.mixer.stopAllAction();
    this.current = null;
    this.blending = false;
    this.pose.rotation.set(0, 0, 0);
    this.pose.position.set(0, 0, 0);
    this.pose.scale.setScalar(1);
    this.object.visible = true;
  }

  update(dt: number, pose?: MotionSample): void {
    this.yardMotion?.restore();
    if (this.headWidth !== undefined) {
      this.bones[8]!.scale.x = this.headWidth;
      this.headWidth = undefined;
    }
    this.samplePose = pose;
    // 지난 프레임에 더한 뼈 회전을 걷어 낸다(클립이 다루지 않는 뼈에 쌓이지 않게)
    for (let i = 0; i < this.bones.length; i++) this.bones[i]?.quaternion.copy(this.saved[i]);
    if (this.legsOn) { for (const l of this.legs!) l.bone.quaternion.copy(l.saved); this.legsOn = false; }
    for (const s of this.strides) s.bone.quaternion.copy(s.saved);
    if (this.headTurned) { this.headBone!.quaternion.copy(this.headSaved!); this.headTurned = false; }
    this.clock += dt;
    this.chargeLevel = followCharge(this.chargeLevel, this.shot === 'death' ? 0 : this.chargeTarget, dt);
    if (this.blending) {
      this.applyBlendWeights();
      // 차지가 다 풀렸고 대기로 돌아왔으면 섞기를 끝낸다(차지 클립은 무게 0으로 멈춘다)
      if (this.loopAnim !== 'charge' && this.chargeLevel <= 0) {
        this.blending = false;
        this.actions.get('charge')?.stop();
        this.actions.get('idle')?.setEffectiveWeight(1);
        this.current = this.actions.get('idle') ?? this.current;
      }
    }
    const walk = this.cls && this.loopAnim === 'walk' && !this.shot ? this.actions.get('walk') : undefined;
    const before = walk?.time ?? 0;
    // 무리에서 개별 배우로 바뀌어도 디디던 발이 바뀌지 않게 한다.
    const step = this.assault?.walking && !this.shot ? this.actions.get('walk') : undefined;
    if (step) {
      step.time = this.assault!.cycle * step.getClip().duration;
      step.paused = true;
      this.stride = this.assault!.stride;
    }
    this.mixer.update(dt);
    if (step) step.paused = false;
    this.stepped = !!walk && walk === this.current && walk.getEffectiveWeight() >= .5
      && crossedFootfall(before / walk.getClip().duration, walk.time / walk.getClip().duration);
    this.applyStride();
    if (this.sweepDust) this.sweepDust.visible = false;
    this.applyHeroPose();
    if (this.yardMotion) {
      const available = !this.shot && !this.bed && !this.cheering && this.reach === null && !this.restLevel
        && (this.loopAnim === 'idle' || this.loopAnim === 'walk');
      const step = this.actions.get('walk');
      this.yardMotion.update(dt, this.clock + this.faceShift, this.object.rotation.y, available ? this.yardSpeed : -1,
        step ? step.time / step.getClip().duration : 0, step?.isRunning() ? step.getEffectiveWeight() : 0);
      this.yardSpeed = -1;
    }
    if (this.cls && this.stepLegs(dt)) this.stepped = true;
    if (!this.cls && this.bones.length) this.applyVisitorPose();
    // 쏘는 순간까지는 시위를 당긴 채로
    const drawn = this.shot === 'attack' && !this.preparedShot && this.shotT < STRIKE_AT ? 1 : 0;
    const want = this.chargeTarget > 0 && this.shot !== 'death' ? this.chargeLevel : drawn;
    this.pull += (want - this.pull) * (1 - Math.exp(-(want > this.pull ? 10 : 40) * dt));
    this.weaponFx?.(this.pull, this.clock);
    if (this.broom) {
      // 빗자루질 중에는 무기 대신 빗자루를 쥔다
      const sweeping = this.loopAnim === 'sweep' && this.shot !== 'death';
      this.broom.visible = sweeping;
      if (this.weapon) this.weapon.visible = !this.cheering && this.reach === null && !sweeping && this.loopAnim !== 'rest' && !this.bed && !this.unarmed;     // 놀 때는 빈손
    }
    if (this.sheath) this.sheath.visible = !!this.weapon?.visible;
    this.applyRest(dt);
    if (this.face) {
      const look = this.samplePose?.face ?? faceOf({ charge: this.chargeTarget, shot: this.shot, resting: this.loopAnim === 'rest' || this.bed, clock: this.clock + this.faceShift });
      const focused = this.marching && (look === 'sleepy' || look === 'yawn');
      // 깜박임·수면·피격은 원래 표정이 우선한다.
      if (this.eyes && this.expressions && (focused || look === 'sleepy' || look === 'fierce')) {
        this.expressions.offset.set(this.eyes / EYE_COUNT, focused || look === 'fierce' ? .5 : 0);
        this.faceMaterial!.map = this.expressions;
      } else {
        if (this.expressions) this.faceMaterial!.map = this.face;
        this.face.offset.x = FACES.indexOf(focused ? 'fierce' : look) / FACES.length;
      }
    }
    this.samplePose = undefined;
    if (!this.shot) return;
    this.shotT += dt;
    if (this.shot === 'hit' && !this.tpl.clips.has('hit')) {
      // 맞는 클립이 없으면 몸을 뒤로 잠깐 젖힌다
      const k = Math.min(1, this.shotT / ANIM_SECONDS.hit);
      this.pose.rotation.x = -0.35 * Math.sin(Math.PI * k);
      if (k >= 1) { this.pose.rotation.x = 0; this.shot = null; this.resumeLoop(); }
    } else if (this.shot === 'death') {
      const k = Math.min(1, this.shotT / ANIM_SECONDS.death);
      if (!this.tpl.clips.has('death')) this.pose.rotation.x = -Math.min(1, k / DEATH_CLIP_SHARE) * 1.4;
      const fade = Math.max(0, (k - DEATH_CLIP_SHARE) / (1 - DEATH_CLIP_SHARE));
      this.pose.position.y = -fade * 0.4;
      this.pose.scale.setScalar(Math.max(0.001, 1 - fade));
      if (k >= 1) this.object.visible = false;
    } else if (!this.current || !this.tpl.clips.has(this.shot)) {
      // 클립이 없는 한 번 동작(공격 등)은 그 시간만큼 반복 동작을 이어 간다
      if (this.shotT >= this.oneShotSeconds(this.shot as 'attack' | 'hit')) this.shot = null;
    }
  }

  /** 노는 자세: 눕는 배우는 등을 대고 눕고(몸 가운데가 선 자리에 오게), 앉는 배우는 통나무에 앉는다. */
  private applyRest(dt: number): void {
    const resting = (this.bed || (this.loopAnim === 'rest' && !this.visitorPose)) && !this.shot;
    const was = this.restLevel;
    const duration = this.visitorPose === 'startle' ? 0.13 : REST_SECONDS;
    this.restLevel = Math.min(1, Math.max(0, was + (resting ? dt : -dt) / duration));
    if (this.seat) this.seat.visible = resting && !this.bed;
    if ((this.tpl.rest !== 'lie' && !this.bed && this.pose.rotation.x === 0) || (was === 0 && this.restLevel === 0)) return;
    if (this.shot) this.restLevel = 0;     // 맞음·공격·쓰러짐은 선 자세에서
    const k = this.restLevel * this.restLevel * (3 - 2 * this.restLevel);
    this.pose.rotation.set(-Math.PI / 2 * k, 0, 0);
    this.pose.position.set(0, LIE_Y * k, LIE_Z * k);
  }

  private applyVisitorPose(): void {
    this.saveBones();
    const pose = this.visitorPose;
    this.act.rotation.set(0, 0, 0);
    if (!pose || this.shot || this.restLevel > 0) return;
    const [, right, foreR, left, foreL, foot, waist, chest, head] = this.bones;
    const a = this.assault;
    if (a) {
      // 발은 클립에 남기고 허리부터 힘을 전달한다. 시선은 울타리에 붙인다.
      waist?.rotateX(a.lean * .6);
      chest?.rotateX(a.lean * .4);
      chest?.rotateY(a.twist);
      head?.rotateY(-a.twist * .76);
      head?.rotateX(-a.lean * .57);
      if (a.walking) return;
      this.act.getWorldQuaternion(this.qa);
      this.aimBone(right, foreR, a.direction(this.kind, 0, this.armDir), 1);
      this.aimBone(foreR, this.handR, a.direction(this.kind, 1, this.armDir), 1);
      this.aimBone(left, foreL, a.direction(this.kind, 2, this.armDir), 1);
      this.aimBone(foreL, this.handL, a.direction(this.kind, 3, this.armDir), 1);
      if (this.kind === 'demon' || this.kind === 'knight') {
        // 자루가 손목 회전에 끌려 돌아가지 않도록 창끝과 날의 면까지 고정한다.
        this.turnWeapon(a.direction(this.kind, 4, this.armDir), [0, -1, 0], 1);
      }
      return;
    }
    const t = this.visitorPhase;
    if (pose !== 'taunt' && pose !== 'wait' && pose !== 'startle' && pose !== 'chat' && pose !== 'flee') return;
    const wave = Math.sin(t * 16);
    if (pose === 'flee') this.act.rotation.set(.23, 0, .12 * wave);
    this.act.getWorldQuaternion(this.qa);
    if (pose === 'flee') {
      this.aimBone(right, foreR, [-1, .16 + .75 * wave, -.4], 1);
      this.aimBone(left, foreL, [1, .16 - .75 * wave, -.4], 1);
      this.aimBone(foreR, this.handR, [-.8, .65 + wave, .5 * wave], 1);
      this.aimBone(foreL, this.handL, [.8, .65 - wave, -.5 * wave], 1);
    } else if (pose === 'wait') {
      this.aimBone(right, foreR, [-.3, -.9, .65], 1);
      this.aimBone(left, foreL, [.3, -.8, .65], 1);
      this.aimBone(foreR, this.handR, [1, .28, .4], 1);
      this.aimBone(foreL, this.handL, [-1, .56, .36], 1);
      foot?.rotateX(-.42 * Math.max(0, Math.sin(t * 9)));
    } else if (pose === 'chat') {
      this.aimBone(right, foreR, [-.65, -.8, .46], 1);
      this.aimBone(foreR, this.handR, [.18, .46 + .52 * Math.sin(t * 7), 1], 1);
    } else {
      this.aimBone(right, foreR, [-1, .66, .26], 1);
      this.aimBone(foreR, this.handR, [Math.sin(t * 13), 1, .45], 1);
      if (pose === 'startle') {
        this.aimBone(left, foreL, [1, .75, .3], 1);
        this.aimBone(foreL, this.handL, [.3, 1, .45], 1);
      }
    }
  }

  /** 세 번 쓸고 크게 털어낸 뒤 숨을 고른다. 빗자루 끝은 손뼈에서 바닥의 접점으로 향한다. */
  private sweep(broom: THREE.Object3D): void {
    const time = this.clock * (this.cls === 'archer' ? 1.6 : this.cls === 'priest' ? 1.21 : 1.42) + this.faceShift * .39;
    const cycle = time % 4, beat = cycle % 1, big = cycle >= 2 && cycle < 3;
    const rest = cycle < 3 ? 0 : Math.sin(beat * Math.PI);
    const stroke = THREE.MathUtils.smoothstep(beat, .04, .53) - THREE.MathUtils.smoothstep(beat, .6, 1);
    const shake = Math.sin(beat * Math.PI) * (1 - rest);
    const side = (stroke * 2 - 1) * (big ? 1.16 : .88) * (1 - rest);
    const lift = Math.sin(Math.PI * THREE.MathUtils.smoothstep(beat, .55, 1));
    this.act.rotation.set(.09 * shake - .12 * rest, .21 * side, -.08 * side);
    this.act.position.set(.095 * side, .04 * lift + .055 * rest, 0);
    this.object.updateWorldMatrix(true, true);
    this.act.getWorldQuaternion(this.qa);
    const [, right, foreR, left, foreL] = this.bones;
    this.aimBone(right, foreR, [-.25 + .36 * side, -.95, .38], 1);
    this.aimBone(foreR, this.handR, [.21 + .58 * side, -.12 + rest * .62, 1], 1);
    this.aimBone(left, foreL, [.72 - .31 * side, -.58 + rest, -.3], 1);
    this.aimBone(foreL, this.handL, [-.55, .26 + rest, .63], 1);
    const x = -.26 + .74 * side, z = .86 + .21 * shake - .18 * side * side;
    const tip = this.object.localToWorld(this.va.set(x, .055 + lift * (big ? .39 : .16), z));
    broom.parent!.worldToLocal(tip).sub(broom.position).divide(broom.scale);
    const length = tip.length();
    broom.quaternion.setFromUnitVectors(this.vb.set(0, -1, 0), tip.normalize());
    // 자루의 길이만 맞추고 손잡이와 솔의 너비는 유지한다.
    const brush = broom.children[0];
    brush.scale.y = length / 1.19;
    if (!this.sweepDust) this.object.add(this.sweepDust = new SweepDust());
    this.sweepDust.animate(cycle);
  }

  /** 뼈와 무기의 원래 회전을 적어 둔다(다음 프레임 첫머리에 되돌린다). */
  private saveBones(): void {
    for (let i = 0; i < this.bones.length; i++) { const b = this.bones[i]; if (b) this.saved[i].copy(b.quaternion); }
  }

  /** 차지·공격 자세: 팔과 무기를 그쪽으로 돌리고 온몸을 움직인다(hero-pose.ts). */
  private applyHeroPose(): void {
    if (!this.cls) return;
    this.saveBones();
    const act = this.act;
    act.position.set(0, 0, 0);
    act.rotation.set(0, 0, 0);
    act.scale.setScalar(1);
    if (this.bed || this.restLevel > 0) return;
    if (this.loopAnim === 'sweep' && !this.shot && this.broom) {
      this.sweep(this.broom);
      return;
    }
    if (this.cheering) {
      this.object.updateWorldMatrix(true, true);
      act.getWorldQuaternion(this.qa);
      const [, right, foreR, left, foreL] = this.bones;
      this.aimBone(right, foreR, [-1, .72, .25], 1);
      this.aimBone(foreR, this.handR, [-.5, 1, .45], 1);
      this.aimBone(left, foreL, [1, .72, .25], 1);
      this.aimBone(foreL, this.handL, [.5, 1, .45], 1);
      return;
    }
    if (this.reach !== null) {
      if (this.reach > 0) {
        this.object.updateWorldMatrix(true, true);
        act.getWorldQuaternion(this.qa);
        const [, upper, lower] = this.bones;
        this.aimBone(upper, lower, [-.2, .2, 1], this.reach);
        this.aimBone(lower, this.handR, [0, .76, 1], this.reach);
        if (this.lift > 0) this.carryWeapon(SHOULDER, this.lift);
      }
      return;
    }
    const attacking = this.shot === 'attack', charge = poseAmount(this.chargeLevel);
    const w = this.samplePose ? (this.samplePose.weight ?? 1) : attacking ? Math.max(attackWeight(this.shotT), this.shotT < 0.2 || this.windup > 0 ? charge : 0) : charge;
    // 손목의 대기·걷기 회전이 지팡이를 등 뒤로 넘기지 않게 기본 자세에서 차지로 잇는다.
    const carry = this.cls === 'sword' ? SHOULDER : this.cls === 'mage' ? STAFF : null;
    if (carry && w < 1 && this.loopAnim !== 'sweep' && this.loopAnim !== 'rest') this.carryWeapon(carry, 1);
    if (w <= 0.001) return;
    const p: PoseSample = this.samplePose ?? (attacking ? attackPose(this.cls, this.shotT, this.windup)
      : heroPose(this.cls, windupTime(this.cls, this.windup)));
    const shake = attacking || this.windup > 0 ? 0 : Math.sin(this.clock * 41) * trembleAmp(this.chargeLevel);
    act.rotation.set((p.lean + shake) * w, wrapSpin(p.spin) * w, 0, 'YXZ');
    act.position.set(0, p.up * w, p.step * w);
    this.object.updateWorldMatrix(true, true);
    act.getWorldQuaternion(this.qa);
    const [, upR, loR, upL, loL] = this.bones, handR = this.handR, handL = this.handL;
    this.aimBone(upR, loR, p.armR, w);
    this.aimBone(loR, handR, p.foreR ?? p.armR, w);
    this.aimBone(upL, loL, p.armL, w);
    this.aimBone(loL, handL, p.foreL ?? p.armL, w);
    // 손목을 먼저 돌리고 나서 몸 기준으로 방향을 잡아야 반쯤 차지해도 등 뒤로 꺾이지 않는다.
    if (this.cls === 'mage') this.turnWeapon(staffDirection(p, w), p.wz, 1);
    else this.turnWeapon(p.wy, p.wz, w);
    const s = 1 + (p.squash - 1) * w;
    act.scale.set(1 / Math.sqrt(s), s, 1 / Math.sqrt(s));
    const turn = this.samplePose?.head;
    if (turn) this.turnHead(turn * w);
  }

  /** 몸은 튼 채 고개만 돌린다. 다음 update 첫머리에 되돌린다. */
  private turnHead(angle: number): void {
    const head = this.headBone ??= this.act.getObjectByName('Head');
    if (!head) return;
    this.headSaved = (this.headSaved ?? new THREE.Quaternion()).copy(head.quaternion);
    this.headTurned = true;
    head.quaternion.premultiply(this.qr.setFromAxisAngle(this.va.set(0, 1, 0), angle));
  }
  private headBone?: THREE.Object3D;
  private headSaved?: THREE.Quaternion;
  private headTurned = false;

  private cutJoints?: (THREE.Object3D | null)[];
  private cutBones?: THREE.Quaternion[];
  private cutFace = 0;
  private faceMaterial?: THREE.MeshToonMaterial;
  private readonly battleFaces = new Map<string, THREE.CanvasTexture>();
  /** 세계 안 합동기 연출(발동·발사)에서 짓는 표정. null이면 평소 얼굴. */
  private expression: BattlePose | null = null;
  /** 전투 표정을 얼굴에 붙인다(그림은 처음 쓸 때 한 번 그린다). 그림을 그릴 수 없으면 평소 얼굴 그대로 둔다. */
  private wearFace(pose: BattlePose | null, seconds = this.clock): void {
    if (!this.cls || !this.face || !this.faceMaterial) return;
    if (!pose || !this.face.image || typeof document === 'undefined') { this.faceMaterial.map = this.face; return; }
    const frame = Math.floor(Math.max(0, seconds) * BOIL_RATE) % BOIL[pose], key = pose + frame;
    let tex = this.battleFaces.get(key);
    if (!tex) this.battleFaces.set(key, tex = battleFace(this.face, this.cls, pose, frame));
    tex.offset.x = 0;
    this.faceMaterial.map = tex;
  }

  /** 세계 안에서 전투 표정을 짓는다(합동기 발동·발사). seconds: 선이 떨리는 시계. */
  setExpression(pose: BattlePose | null, seconds = 0): void {
    if (pose === null && this.expression === null) return;
    this.expression = pose;
    this.expressionAt = seconds;
    this.wearFace(pose, seconds);
  }
  private expressionAt = 0;

  private readonly wind = createWind();
  setWind(strength: number, seconds = 0, ki?: number): void { blow(this.wind, strength, seconds, ki); }

  setCutPose(t: number | null, slot = 0, count = 2, seconds = 0, lead = 0): void {
    if (!this.cls) return;
    // 3인의 주인공은 무기를 쥔 채 차례를 기다린다: 몸은 차지 자세 그대로 두고 표정만 바꾼다
    const armed = count === 3 && slot === 2;
    if (this.sheath) this.sheath.visible = (t === null || armed) && !!this.weapon?.visible;
    // 애니메이션 믹서와 일반 차지 자세의 저장본을 건드리지 않는다.
    const joints = this.cutJoints ??= [...this.bones, ...['thigh_r', 'calf_r', 'foot_r', 'thigh_l', 'calf_l', 'foot_l',
      'spine_03', 'Head', 'root', 'pelvis', 'spine_01'].map(name => this.act.getObjectByName(name) ?? null), this.act];
    const saved = this.cutBones ??= joints.map(() => new THREE.Quaternion());
    const [, upR, loR, upL, loL] = this.bones;
    if (t === null) {
      joints.forEach((b, i) => b?.quaternion.copy(saved[i]));
      if (this.face) this.face.offset.x = this.cutFace;
      this.wearFace(this.expression, this.expressionAt);
      this.object.updateWorldMatrix(true, true);
      return;
    }
    joints.forEach((b, i) => { if (b) saved[i].copy(b.quaternion); });
    if (this.face) {
      this.cutFace = this.face.offset.x;
      this.face.offset.x = FACES.indexOf('fierce') / FACES.length;
      this.wearFace(cutExpression(count, slot, t, lead), seconds + slot * .031);
    }
    if (armed) return;
    const torso = this.bones.length + 6;
    // 기를 모으던 몸통과 고개 회전을 푼다. 2인 선두와 3인의 동료는 내미는 손 쪽 어깨를 앞세운다. 시선은 정면에 둔다.
    for (let i = torso; i < joints.length; i++) joints[i]?.quaternion.identity();
    // 2인의 앞사람: 내민 손을 어깨 뒤로 당겨 몸을 틀었다가 렌즈를 향해 끝까지 내지른다
    const pull = count === 2 && slot === 0 ? THREE.MathUtils.smoothstep(t, DUO_THRUST.pull, DUO_THRUST.push) * (1 - THREE.MathUtils.smoothstep(t, DUO_THRUST.push, DUO_THRUST.out)) : 0;
    const twist = count === 2 && slot === 0 ? .35 - .8 * pull : count === 3 ? (slot === 0 ? -.3 : .3) : 0;
    if (twist) {
      joints[torso]?.rotateY(twist);
      joints[torso + 1]?.rotateY(-twist);
    }
    this.object.updateWorldMatrix(true, true);
    this.act.getWorldQuaternion(this.qa);
    if (count === 4) {
      // 팔꿈치는 바깥으로, 손은 가슴 앞에서 모아 앞으로 내민다.
      const pull = THREE.MathUtils.smoothstep(t, .04, .31);
      const push = THREE.MathUtils.smoothstep(t, SQUAD_CUT.eyes, .54);
      const mage = this.cls === 'mage';
      // 수염 양옆에서 손을 모은 뒤 앞으로 민다. 팔 길이는 그대로 둔다.
      const belowBeard = mage ? 1 - push : 0;
      for (const sign of [-1, 1]) {
        const upper = sign < 0 ? upR : upL, lower = sign < 0 ? loR : loL;
        const hand = sign < 0 ? this.handR : this.handL;
        this.aimBone(upper, lower, [
          sign * ((mage ? .84 : .66) - .37 * pull - .29 * push),
          -.74 + .27 * pull + .31 * push, .34 + .3 * pull + .41 * push,
        ], 1);
        this.aimBone(lower, hand, [
          -sign * (.28 + .58 * pull - .4 * push - .34 * belowBeard),
          .37 - .19 * pull - .16 * push - .61 * belowBeard, .82 + .18 * push,
        ], 1);
      }
      return;
    }
    if (count === 3) {
      // 자기 차례에만 팔을 당겼다가 내뻗는다. 두 동료는 서로 반대 손으로 기를 쏘아 보낸다.
      const phase = t - TRIO_STRIKES[slot];
      const pull = THREE.MathUtils.smoothstep(phase, -.19, -.09);
      const push = THREE.MathUtils.smoothstep(phase, -.085, .01);
      const bank = THREE.MathUtils.smoothstep(phase, .016, .145);
      const side = slot === 0 ? 1 : -1;
      for (const sign of [-1, 1]) {
        const upper = sign < 0 ? upR : upL, lower = sign < 0 ? loR : loL;
        const hand = sign < 0 ? this.handR : this.handL;
        // 돌진할 때 한 무릎을 올리고 반대 발은 뒤로 뻗는다. 컷이 끝나면 원래 차지 자세로 복원한다.
        const leg = this.bones.length + (sign < 0 ? 0 : 3);
        const high = sign === side;
        const stride = .5 + .5 * Math.sin(phase * 21);
        const knee = high ? .45 + .55 * pull : -.55 + .22 * stride;
        this.aimBone(joints[leg], joints[leg + 1], [sign * .26, -.88 + .55 * pull, knee], 1);
        this.aimBone(joints[leg + 1], joints[leg + 2], [sign * .1, high ? -.8 : -.36, -.65 - .46 * push], 1);
        const strike = sign === side;
        const reach = strike ? push : 0;
        this.aimBone(upper, lower, [
          sign * (.54 + .3 * pull - .68 * reach) + side * .48 * reach,
          -.71 + .57 * reach + .12 * bank,
          .61 - .48 * pull + 1.33 * reach - (strike ? 0 : .86 * push),
        ], 1);
        this.aimBone(lower, hand, [
          -sign * (.34 - .28 * reach) + side * .32 * reach, .52 + .32 * pull - 1.01 * reach, 1,
        ], 1);
      }
      return;
    }
    // 뒤는 양팔을 나란히, 앞은 오른팔만 앞으로 뻗는다.
    if (slot === 1) {
      const reach = THREE.MathUtils.smoothstep(t, .29, .6);
      for (const side of [-1, 1]) {
        const upper = side < 0 ? upR : upL, lower = side < 0 ? loR : loL;
        const hand = side < 0 ? this.handR : this.handL;
        this.aimBone(upper, lower, [side * (.38 - .51 * reach), -.76 + .55 * reach, .42 + .58 * reach], 1);
        this.aimBone(lower, hand, [side * (-.54 + .33 * reach), .42 - .54 * reach, 1], 1);
      }
    } else {
      const reach = THREE.MathUtils.smoothstep(t, .45, .69);
      this.aimBone(upR, loR, [-.65 + .34 * reach - .75 * pull, -.73 + .58 * reach - .1 * pull, .18 + .82 * reach - 1.25 * pull], 1);
      this.aimBone(loR, this.handR, [.65 - .94 * reach + .1 * pull, .52 - .62 * reach + .75 * pull, 1 - .3 * pull], 1);
      this.aimBone(upL, loL, [.36, -1, -.1], 1);
      this.aimBone(loL, this.handL, [.1, -1, .28], 1);
    }
  }

  /** 검은 어깨에 걸치고 지팡이는 손 앞에서 세워 든다. */
  private carryWeapon(pose: typeof SHOULDER | typeof STAFF, w: number): void {
    this.object.updateWorldMatrix(true, true);
    this.act.getWorldQuaternion(this.qa);
    const [, up, lo] = this.bones;
    this.aimBone(up, lo, pose.upper, w);
    this.aimBone(lo, this.handR, pose.fore, w);
    this.turnWeapon(pose.wy, pose.wz, w);
  }

  /** 뼈에서 child로 뻗은 방향을 몸 기준 dir 쪽으로 w만큼 돌린다. */
  private aimBone(bone: THREE.Object3D | null, child: THREE.Object3D | null, dir: readonly [number, number, number], w: number): void {
    if (!bone?.parent || !child) return;
    bone.getWorldPosition(this.va);
    child.getWorldPosition(this.vb).sub(this.va).normalize();
    this.va.set(dir[0], dir[1], dir[2]).normalize().applyQuaternion(this.qa);
    this.qr.setFromUnitVectors(this.vb, this.va);
    this.qm.identity().slerp(this.qr, w);
    bone.parent.getWorldQuaternion(this.qp);
    // 뼈의 새 로컬 회전 = 부모⁻¹·돌림·부모·로컬
    bone.quaternion.premultiply(this.qp).premultiply(this.qm).premultiply(this.qp.invert());
    bone.updateWorldMatrix(false, true);
  }

  /** 무기의 자루→끝을 몸 기준 wy로, 날을 wz 쪽으로 w만큼 돌린다. */
  private turnWeapon(wy: readonly [number, number, number], wz: readonly [number, number, number], w: number): void {
    const holder = this.weapon, core = this.weaponCore;
    if (!holder?.parent || !core) return;
    const y = this.va.set(wy[0], wy[1], wy[2]).normalize(), z = this.vb.set(wz[0], wz[1], wz[2]);
    z.addScaledVector(y, -z.dot(y)).normalize();
    this.m4.makeBasis(this.vc.crossVectors(y, z), y, z);
    this.qr.setFromRotationMatrix(this.m4).premultiply(this.qa);
    // 자루 묶음이 가질 회전 = 부모⁻¹·목표·(묶음 안 무기의 회전)⁻¹
    holder.parent.getWorldQuaternion(this.qp).invert();
    this.qm.copy(this.qp).multiply(this.qr).multiply(this.coreTurn);
    holder.quaternion.slerp(this.qm, w);
    holder.updateWorldMatrix(false, true);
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
