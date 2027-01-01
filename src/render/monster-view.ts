// 들판 몬스터 배우. 초점 둘레의 들판 무리(시드로 칸마다 정해짐)와 남은 이벤트 대상을 보여 주고,
// 판 중에는 발사선 몬스터(RunSim 목록)의 체력·생사를 key로 덮어쓴다. 같은 몬스터는 판 전후로 같은 배우다.
//
// 처치: 가까운 몸이든 묶어 그리던 무리든 맞은 기술에 맞는 모습으로 날아간다(fling.ts, fling-bodies.ts). 마왕·상자·소굴은 쓰러지는 동작을 보인다.
// 살아 있는 몬스터: 맞으면 번쩍이며 밀려나고, 스친 기술과 폭발의 바람에 들썩인다(flinchAt).
// 표시 한도: 초점에서 가까운 순으로 개별 동작 DETAIL_MAX마리, 그 밖은 같은 모델을 종류별로 묶어 그린다.
// 기술을 빨리 따라가도 프레임 일이 묶이도록:
//  - 들판은 칸 단위로 캐시한다. 초점의 칸이 바뀔 때만 새로 들어온 칸을 만들고 멀어진 칸을 버린다.
//  - 가까운 순 고르기는 초점이 SELECT_STEP 넘게 움직였거나 처치가 있었을 때만(아니면 SELECT_PERIOD마다) 다시 한다.
//  - 새 배우 만들기는 프레임당 CREATE_PER_FRAME개까지(풀 재사용은 제한 없음). 못 만든 몬스터는 그동안 무리와 함께 그린다.
// 모든 자리는 Stage.place / simToWorld로 놓는다(sim 세계 좌표).
import * as THREE from 'three';
import { DETAILED } from './art-direction';
import type { Critter, FieldLife } from '../sim/field-life';
import type { Population } from '../sim/population';
import { populationCell, cellMonsters, landmarkMonster, normBearing, peacefulAt } from '../sim/field';
import type { GameData, Monster, Projectile, ShotClass, SimEvent } from '../sim/types';
import { ANIM_SECONDS, actorColor, createActor, type Actor } from './assets';
import { fieldBillboard, titleStride } from './field-billboards';
import { ARRIVE, TITLE_ARMY_SCALE } from './title-trip';
/** 첫 화면에서는 집에서 이만큼(m) 안의 무리를 감춘다: 잠든 마당은 비어 있다 */
const TITLE_YARD = 26;
import { fieldBossKind } from './field-bosses';
import { FieldFrustum } from './field-frustum';
import { distantMonsterModel, farMonsterModel, monsterModel } from './monster-model';
import { crowdEyes, eyeCell } from './monster-eyes';
import { monsterBuild, type MonsterBuild } from './monster-build';
import type { MonsterLookup, StandSpot } from './effects';
import { FlingBodies, FLING_COLORS } from './fling-bodies';
import { RIDE_SPEED, ageGusts, flinchAt, flingKind, launchFling, newFlinch, passGap, type Blast, type FlingKind, type RelicDye, type Wind } from '../fling';
import { cellLoadRange } from './field-cells';
import { simToWorld, type Stage } from './scene';
import type { World } from './world';
import { Assault, biped, FLASH_SECONDS, recoilAt, STAGGER_SECONDS } from '../motion/assault';
import type { Visitor } from '../sim/yard-visitors';
import { VisitorEmotes } from './visitor-emotes';

const DETAIL_MAX = 30;
/** 무리는 카메라에서 이 거리(m)를 넘으면 평면으로 그린다. 화각이 55도일 때 기준이라, 당겨 보면 그만큼 멀어진다. */
const FAR_MODEL = 100, FAR_FOV = Math.tan(55 * Math.PI / 360);
const FIELD_RANGE = 400;
/** 이 안(m)에서는 들판 몬스터를 빠짐없이 그리고, 초점이 FILL_STEP만큼 움직일 때마다 채운다. 그 너머는 넷에 하나만 그린다 */
const CROWD_FULL = 115, FILL_STEP = 20;
/** 높이 올라가 내려다볼 때 빠짐없이 그리는 거리(m): 가장 높은 탑뷰(150m)의 화면 모서리까지 */
const TOP_FULL = 185, TOP_EYE = 30;
/** 높이 올라갈수록 마물을 키워 그린다: 가장 높은 곳(150m)에서 이만큼 더 크게. 안 그러면 점으로 묻힌다 */
const TOP_GROW = .8;
/** 내려다볼 때 이 거리(m)를 넘으면 줄인 입체로 그린다. 옆모습 그림은 위에서 보면 누워 보인다 */
const TOP_LITE = 55;
/** 숄더뷰에서 보는 자리로부터 이 거리(m, 시야각 55도 기준) 안만 정밀한 모형으로 그린다. 그 밖은 같은 동작을 가벼운 모형으로 한다 */
const NEAR_DETAIL = 48;
/** 이벤트 대상·마왕은 이 거리 안이면 개수 한도와 상관없이 늘 상세 배우로 보인다. */
const SPECIAL_RANGE = 3000;
/** 빠른 공격의 앞쪽으로 몬스터를 불러 그리는 가장 먼 거리(m) */
const AHEAD_MAX = 700;
const SELECT_STEP = 4;
const SELECT_PERIOD = 0.5;
/** 빠르게 날며 무더기로 잡을 때도 다시 고르기는 이 간격(초)까지만. */
const SELECT_GAP = 0.1;
/** 그림자를 지는 들판 몬스터는 가까운 이만큼만(그림자는 배우를 한 번씩 더 그린다). */
const SHADOW_ACTORS = 30;
const CREATE_PER_FRAME = 12;
const NO_ACTOR: ReadonlySet<string> = new Set(['barrier', 'humanCastle', 'worldTree', 'dwarfHall', 'dragon', 'giantBones',
  'chest' /* 유물이 잠든 자리는 relic-shrines.ts가 그린다 */]);
/** 날려 보내지 않고 제자리에서 쓰러뜨리는 것: 너무 크거나 몸이 아니다. */
const STAYS: ReadonlySet<string> = new Set(['demonLord', 'portal', 'chest']);
/** 키워 그린 몸의 가장 큰 키(m): 골렘이 튀어도 기술을 덮지 않는다 */
const FLUNG_TALL = 5.4;
/** 배우 없이 묶어 그리던 몬스터도 이 거리(m) 안이면 날아가는 몸을 보인다(뒤는 빠르게 쫓을 때). */
const FLING_RANGE = 150, FLIGHT_RANGE = 260;
/** 합동기에 휩쓸려 함께 보이는 몸의 수 */
const SWEPT_MAX = 22;
/** 고양이가 밟아 납작해진 몸은 고양이를 가리지 않을 만큼만 보인다 */
const PAW_MAX = 14;
/** 한꺼번에 기억하는 바람(기술)과 폭발의 수 */
const MAX_WINDS = 10, MAX_BLASTS = 8;
const WARD_TYPES: ReadonlySet<string> = new Set(['gatekeeper', 'barrier']);
const UP = new THREE.Vector3(0, 1, 0);
/** 도형 배우의 앞(+z): 걸음마다 좌우로 기우는 축 */
const FORWARD = new THREE.Vector3(0, 0, 1);
const SIDEWAYS = new THREE.Vector3(1, 0, 0);
/** 들판 몬스터의 느낌표를 보여 주는 거리(m) */
const LIFE_EMOTES = 60;
/** 집만 한 고양이 곁에서 작은 몬스터가 풀에 묻히지 않게 키우는 배율 */
const lifeSize = (height: number): number => Math.min(1.5, Math.max(1, 1.9 / height));
/** 먼 무리 걸음걸이: 멈춘 뒤에도 잠깐 걷는 모습을 잇고, 이 간격마다 걷기 시작한 몬스터를 살핀다 */
const WALK_LINGER = 0.5, CROWD_LOOK = 0.25;
/** 걸음 빠르기(rad/s), 뛰는 높이(m), 좌우 기울기(rad) */
const WALK_STEP = 9, WALK_HOP = 0.07, WALK_SWAY = 0.09;
/** 몬스터마다 발을 다르게 맞춘다 */
function strideOf(key: string): number {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) | 0;
  return (h & 1023) / 1023 * Math.PI * 2;
}
const formationSeed = (key: string) => (strideOf(key) * 98.35) % 1;
const LANDMARK_PREFIX = 'landmark:';
/** 중간보스는 소굴(바위 무더기) 입구 앞, 집 쪽으로 이만큼 나와 선다. */
const MINIBOSS_STAND = 7;

interface Rec {
  key: string;
  type: string;
  build: MonsterBuild;
  /** 들판·이벤트 대상 몬스터(setField). 판에만 있는 몬스터(결계·마왕·습격 등)는 null. */
  field: Monster | null;
  visitor?: Visitor;
  assault?: Assault;
  special: boolean;
  actor: Actor | null;
  lastWx: number;
  lastWy: number;
  dist: number;
  want: boolean;
  shadow: boolean;
  struckAt?: number;
  impulseYaw?: number;
  /** 맞은 기술의 결과 세기(번쩍이는 색과 밀려나는 폭) */
  struckBy?: FlingKind;
  struckZeal?: number;
  flashing?: boolean;
  tossed?: boolean;
  /** 묶어 그리는 먼 몬스터가 마지막으로 움직인 때와 걷던 방향(걸음걸이 흔들림용) */
  walkUntil?: number;
  walkYaw?: number;
  /** 고양이 둘레에서 살아 움직이는 중이다 */
  life?: Critter;
}

interface DefenseHit { bearing: number; power: number }
interface Dying { actor: Actor; kind: string; t: number }
/** 맞는 순간 몸 전체를 덮는 한 가지 색(기술마다 하나, 모든 배우가 함께 쓴다). */
const flashes = new Map<FlingKind, THREE.MeshBasicMaterial>();
function flashOf(kind: FlingKind): THREE.MeshBasicMaterial {
  let m = flashes.get(kind);
  if (!m) flashes.set(kind, m = new THREE.MeshBasicMaterial({ color: FLING_COLORS[kind].hot, fog: false }));
  return m;
}
/** 몸의 재질을 번쩍이는 색으로 바꾸거나(kind) 되돌린다(null). */
function flash(actor: Actor, kind: FlingKind | null): void {
  actor.object.traverse(o => {
    if (!(o instanceof THREE.Mesh) || o.name === 'outline') return;
    if (kind) { o.userData.unlit ??= o.material; o.material = flashOf(kind); }
    else if (o.userData.unlit) { o.material = o.userData.unlit; delete o.userData.unlit; }
  });
}
const FLAT_FACE = new THREE.Vector3();

// 자세는 한 프레임에 한 번씩, 보이는 마당 개체에만 계산한다.
function assaultOf(r: Rec, v: Visitor, time: number): Assault | undefined {
  const inLine = v.pose === 'walk' || v.pose === 'wait' || (v.pose === 'taunt' && !v.hop && !v.squash);
  if (v.pose !== 'bash' && !(inLine && v.marching && biped(v.monster.type) && !v.tumble)) {
    r.assault = undefined;
    return;
  }
  // 연속된 자리 번호도 서로 다른 박자에 출발한다.
  const a = r.assault ??= new Assault(formationSeed(r.key));
  return a.sample(v, time);
}

const TURN = new THREE.Euler(), PIVOT = new THREE.Vector3(), TILT = new THREE.Quaternion();
function formation(a: Assault, v: Visitor, pos: THREE.Vector3, turn: THREE.Quaternion, scale: THREE.Vector3, detailed: boolean) {
  const big = scale.y;
  // 걷기 클립 자체의 오르내림과 기존의 점프가 겹치지 않게 한다. 마지막 도약과 탑승은 유지한다.
  if (a.walking && !v.pitch && v.hop <= .21) pos.y = a.lift * big;
  else if (!a.walking) pos.y += a.lift * big;
  if (a.push) {
    pos.x -= Math.sin(v.yaw) * a.push * big;
    pos.z += Math.cos(v.yaw) * a.push * big;
  }
  const spine = detailed && biped(v.monster.type);
  turn.multiply(TILT.setFromEuler(TURN.set((spine ? 0 : a.lean * .65) - v.pitch, spine ? 0 : a.twist * .48, a.roll)));
  scale.multiply(TURN_UP.set(1 + .4 * a.compress, 1 - a.compress, 1 + .4 * a.compress));
}

/** 걸음새의 몸짓을 몸 가운데를 축으로 입힌다. */
/** 몸을 바꿨으면 true. */
function gesture(o: THREE.Object3D, v: Visitor, height: number): boolean {
  const x = v.tumble - v.pitch;
  if (x || v.roll) {
    TILT.setFromEuler(TURN.set(x, 0, v.roll));
    const half = height * .5;
    PIVOT.set(0, half, 0).applyQuaternion(TILT).negate().add(TURN_UP.set(0, half, 0)).applyQuaternion(o.quaternion);
    o.position.add(PIVOT);
    o.quaternion.multiply(TILT);
  }
  if (v.squash) o.scale.multiply(TURN_UP.set(1 + .5 * v.squash, 1 - v.squash, 1 + .5 * v.squash));
  return !!(x || v.roll || v.squash);
}
const TURN_UP = new THREE.Vector3();

export class MonsterView implements MonsterLookup {
  /** 달리던 마물이 발을 디딘 자리의 먼지 */
  onStep?: (wx: number, wy: number, size: number) => void;
  private readonly kicked = new WeakMap<Visitor, number>();
  private steps = 0;
  private footfall(v: Visitor, dist: number, a?: Assault): void {
    if (a) {
      if (!a.walking || !a.landed || this.steps >= 5 || dist > 70 || v.speed < 2) return;
      this.steps++;
      const side = (a.cycle < .5 ? 1 : -1) * v.monster.radius * .36;
      this.onStep?.(v.monster.wx + Math.cos(v.yaw) * side, v.monster.wy - Math.sin(v.yaw) * side,
        Math.min(.57, .17 + .12 * v.monster.height));
      return;
    }
    const was = this.kicked.get(v);
    if (was === v.kick) return;
    this.kicked.set(v, v.kick);
    if (was === undefined || this.steps >= 5 || (v.speed < 6 && v.kick % 2) || dist > 90) return;
    this.steps++;
    this.onStep?.(v.monster.wx, v.monster.wy, .42);
  }

  /** 쓰러진 자리의 표식. */
  onDefeat?: (wx: number, wy: number, height: number) => void;
  /** 날아가던 몸이 흩어지는 자리(size: 몸의 키 m). */
  onScatter?: (wx: number, wy: number, height: number, color: number, kind: FlingKind | RelicDye, size: number) => void;
  /** 날아가던 몸이 땅에 부딪힌 자리. hit: 부딪힌 빠르기(m/s) */
  onThud?: (wx: number, wy: number, size: number, hit: number, heavy: boolean) => void;
  /** 직업의 기술이 노드로 자란 정도(0..1): 맞은 몸의 반응도 그만큼 커진다. */
  zeal: (cls: ShotClass) => number = () => 1;
  private readonly flung: FlingBodies;
  private readonly winds: Wind[] = [];
  private readonly blasts: Blast[] = [];
  private shots: readonly Projectile[] = [];
  private readonly flinch = newFlinch();
  private focusX = Number.NaN;
  private focusY = Number.NaN;
  private readonly met = new Set<string>();
  private readonly toBake: string[] = [];
  private bakedAt = 0;
  private passedAt = -1;
  private passLeft = 0;
  private passSide: -1 | 1 = 1;
  /** 카메라가 기술을 쫓고 있다(맞은 몸이 함께 실려 간다) */
  private riding = false;
  private fastFlight = false;
  private readonly poseWeights = new THREE.Mesh();
  private readonly walkFrame = new THREE.Color();
  private keep = 0;
  /** 보통 몬스터를 키워 그리는 배율(카메라가 물러난 만큼) */
  private big = 1;
  private readonly stage: Stage;
  private readonly data: GameData;
  private readonly world: World | null;
  private seed: number | null = null;
  private worldPopulation?: Population;
  get population(): Population | undefined { return this.worldPopulation; }
  set population(value: Population | undefined) {
    this.worldPopulation = value;
    this.seed = null;
    this.revision = -1;
  }
  private revision = -1;
  /** 고양이 둘레에서 살아 움직이는 들판 몬스터 */
  life?: FieldLife;
  /** 칸 캐시: "cx,cy" → 그 칸 무리의 기록. */
  private readonly cells = new Map<string, Rec[]>();
  private cellX = Number.NaN;
  private cellY = Number.NaN;
  /** key → 기록(칸·이벤트 대상·판 전용 모두). */
  private readonly records = new Map<string, Rec>();
  private specials: Rec[] = [];
  private visitors: Rec[] = [];
  private visitorSource: readonly Visitor[] = [];
  readonly emotes: VisitorEmotes;
  private doneKey: string | null = null;
  private readonly runOnly = new Set<Rec>();
  /** 판 덮어쓰기: key → 이번 판 몬스터, 이벤트의 monsterId → key. */
  private readonly run = new Map<string, Monster>();
  private readonly idToKey = new Map<number, string>();
  private candidates: Rec[] = [];
  private candidatesDirty = true;
  private wanted: Rec[] = [];
  private crowdRecs: Rec[] = [];
  /** 묶어 그리는 무리에 마당 손님이 있다(걸어오거나 달아나므로 매 프레임 다시 쓴다). */
  private crowdMoves = false;
  private readonly withActor = new Set<Rec>();
  private readonly pools = new Map<string, Actor[]>();
  private readonly dying: Dying[] = [];
  private shade?: THREE.InstancedMesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  private readonly mobs = new Map<string, THREE.InstancedMesh>();
  private readonly frustum = new FieldFrustum();
  private selectDirty = true;
  /** 처치가 있었다(곧 다시 고른다) */
  private killed = false;
  private crowdDirty = true;
  /** 묶어 그리는 먼 무리 중 걷는 몬스터가 있다(매 프레임 다시 쓴다) */
  private crowdWalking = false;
  /** 먼 무리를 마지막으로 다시 쓴 뒤 지난 시간: 걷기 시작한 몬스터를 늦지 않게 알아챈다 */
  private crowdAge = 0;
  private selX = Number.NaN;
  private selY = Number.NaN;
  private selT = 0;
  private time = 0;
  private primed = false;
  /** 습격: 배우를 아무도 안 세운다(떼는 HordeView가 그리고, 여기는 자리 찾기만) */
  private hidden = false;
  private readonly spot: StandSpot = { wx: 0, wy: 0, h: 0 };
  private readonly m4 = new THREE.Matrix4();
  private readonly eye = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();
  private readonly pos = new THREE.Vector3();
  private readonly scl = new THREE.Vector3(1, 1, 1);
  private readonly roll = new THREE.Quaternion();

  /** world를 주면 결계 고리가 맞을 때 그 자리가 번쩍이고, 깨지면 뚫린다. */
  constructor(stage: Stage, data: GameData, world?: World, private readonly detail = DETAIL_MAX) {
    this.stage = stage;
    this.emotes = new VisitorEmotes(stage);
    this.data = data;
    this.world = world ?? null;
    this.flung = new FlingBodies(stage);
    this.flung.onGone = f => { if (f.half <= 0) this.onScatter?.(f.x, f.y, f.h, actorColor(f.type), f.dye ?? f.kind, f.height); };
    this.flung.onThud = (f, hit) => { if (f.half <= 0) this.onThud?.(f.x, f.y, f.height, hit, f.heavy); };
  }

  /** 지금 날아가는 기술들. 스친 몬스터가 그 바람에 들썩인다(다음 update에서 읽는다). */
  followShots(shots: readonly Projectile[]): void { this.shots = shots; }

  private trackWinds(dt: number): void {
    for (const w of this.winds) if (w.alive && !this.shots.some(p => p.id === w.id && p.alive)) w.alive = false;
    ageGusts(this.winds, this.blasts, dt);
    for (const p of this.shots) {
      if (!p.alive || p.d <= 0) continue;
      const halfWidth = p.width ?? (p.cls === 'mage' ? 1.4 : p.cls === 'archer' ? .9 : 2);
      const w = this.winds.find(w => w.alive && w.id === p.id && w.ox === p.ox && w.oy === p.oy && w.bearing === p.bearing && w.d <= p.d);
      if (w) {
        if (dt > 0) w.speed += ((p.d - w.d) / dt - w.speed) * .5;
        w.d = p.d; w.x = p.x; w.halfWidth = halfWidth;
        (w.trail ??= []).push([w.d, w.age ?? 0]);
      } else if (this.winds.length < MAX_WINDS) {
        this.winds.push({ id: p.id, ox: p.ox, oy: p.oy, bearing: p.bearing, sin: Math.sin(p.bearing), cos: Math.cos(p.bearing), d: p.d, x: p.x, halfWidth, speed: 60, since: 0, zeal: this.zeal(p.cls), cls: p.cls, alive: true });
      }
    }
  }

  /** 그 몬스터를 때린 기술: 같은 직업의 바람 중 가장 가까이 지나간 것. */
  private windOf(cls: ShotClass | 'defense' | 'cat', m: Monster): { wind: Wind; lateral: number } | null {
    let best: { wind: Wind; lateral: number } | null = null, near = 60;
    for (const w of this.winds) {
      if (w.cls !== cls) continue;
      const rx = m.wx - w.ox, ry = m.wy - w.oy, s = w.sin, c = w.cos, lane = rx * c - ry * s - w.x, gap = Math.abs(rx * s + ry * c - w.d) + Math.abs(lane) * .5;
      if (gap < near) { near = gap; best = { wind: w, lateral: Math.max(-1, Math.min(1, lane / Math.max(1, w.halfWidth))) }; }
    }
    return best;
  }

  /** 카메라로 날아올 차례인가. 자란 기술은 한 번에 셋까지 함께 날아온다. */
  private mayPass(zeal: number): boolean {
    if (this.time - this.passedAt >= passGap(zeal)) { this.passedAt = this.time; this.passLeft = 1 + Math.floor(2.5 * zeal); }
    return this.time - this.passedAt < .06 && this.passLeft-- > 0;
  }

  /** 쓰러진 몬스터의 몸을 날린다. 화면 밖이거나 이미 너무 많으면 날리지 않는다. */
  private fling(by: ShotClass | 'defense' | 'cat', m: Monster, type: string, build: MonsterBuild, x: number, y: number, h: number, yaw: number, heavy: boolean, defense?: DefenseHit): boolean {
    if (!heavy && !this.frustum.visible(x, y, m.height * build.y * this.big, m.radius * Math.max(build.x, build.z) * this.big)) return false;
    const kind = flingKind(by), hit = this.windOf(by, m), zeal = defense?.power ?? (by === 'defense' || by === 'cat' ? 1 : this.zeal(by));
    const blast = by === 'mage' || by === 'defense' ? this.blasts.find(b => b.t < .1 && Math.hypot(x - b.x, y - b.y) <= b.radius * 1.4 + m.radius) : undefined;
    // 몇은 카메라 곁을 스치며 날아간다: 얼굴이 보일 만큼 커졌다가 화면 밖으로 사라진다
    // 합동기에서는 신수와 기술이 주인공이다: 휩쓸리는 몸은 몇만 보인다
    if ((kind === 'swept' || kind === 'paw') && !heavy && this.flung.count >= (kind === 'paw' ? PAW_MAX : SWEPT_MAX)) return false;
    const near = this.riding && this.flung.ahead(x, y, this.fastFlight);
    if (this.riding && !heavy && !near) return false;
    const side = near ? this.flung.passSide(x, y) : null;
    const pass = side !== null && kind !== 'swept' && kind !== 'paw' && (heavy || this.mayPass(zeal));
    const seed = defense ? formationSeed(m.key) : ((m.id * 0.618034) % 1 + 1) % 1;
    if (pass) this.passSide = side || (this.passSide > 0 ? -1 : 1);
    // 포탑은 기술 추적용 확대를 쓰지 않는다. 탑뷰에서도 시체가 대열을 가리지 않게 낮게 보낸다.
    const lift = defense ? .58 + .24 * defense.power : kind === 'paw' ? 1 : this.flung.lift(x, y, this.riding);
    return this.flung.add(launchFling({
      pass: pass ? this.passSide : undefined, lift,
      kind, type, x, y, h, height: m.height, big: heavy ? 1 : Math.min(this.big, Math.max(1, FLUNG_TALL / m.height)), reach: near ? this.flung.reach(x, y, seed) : 0, yaw, zeal, heavy, riding: this.riding,
      bearing: hit?.wind.bearing ?? Math.atan2(m.wx, m.wy), lateral: hit?.lateral ?? 0,
      away: defense?.bearing ?? (blast && Math.hypot(x - blast.x, y - blast.y) > .4 ? Math.atan2(x - blast.x, y - blast.y) : undefined),
      seed,
    }), build);
  }

  setVisitors(visitors: readonly Visitor[]): void {
    for (const r of this.visitors) this.drop(r);
    this.visitors.length = 0;
    this.visitorSource = visitors;
    this.appendVisitors();
  }

  /** 새 자리만 등록해 기존 배우와 도주 동작을 그대로 둔다. */
  private appendVisitors(): void {
    while (this.visitors.length < this.visitorSource.length) {
      const v = this.visitorSource[this.visitors.length];
      const r = newRec(v.monster, false);
      r.visitor = v;
      this.records.set(r.key, r);
      this.visitors.push(r);
    }
    this.candidatesDirty = true;
  }

  /** 들판: seed의 무리와 done에 없는 이벤트 대상. 판 덮어쓰기를 지운다(다음 판 준비). */
  setField(seed: number, done: string[]): void {
    if (seed !== this.seed || (this.population && this.population.revision !== this.revision)) {
      this.revision = this.population?.revision ?? -1;
      for (const recs of this.cells.values()) for (const r of recs) this.drop(r);
      this.cells.clear();
      this.cellX = this.cellY = Number.NaN;
      this.seed = seed;
    }
    const doneKey = [...done].sort().join(',');
    if (doneKey !== this.doneKey) {
      // 끝난 대상은 빼고, 남은 대상의 배우는 그대로 둔다(다음 판에 다시 튀어나오지 않게)
      this.doneKey = doneKey;
      for (const r of this.specials) this.drop(r);
      this.specials = this.data.landmarks.filter((l) => !done.includes(l.id)).map((l) => {
        const r = newRec(landmarkMonster(l, this.data), true);
        this.records.set(r.key, r);
        return r;
      });
    }
    this.clearRun();
  }

  /** 판: 발사선 몬스터(또는 습격 몬스터). key가 같은 들판 몬스터는 그 배우가 이 몬스터의 체력·생사를 따른다. */
  setRun(monsters: Monster[]): void {
    this.clearRun();
    this.extendRun(monsters);
  }

  extendRun(monsters: Monster[]): void {
    for (const m of monsters) {
      this.run.set(m.key, m);
      this.idToKey.set(m.id, m.key);
      // 들판 기록이 없으면(칸이 아직 안 불러졌거나 시드가 다르거나 판에만 있는 몬스터) 판 전용 기록을 만든다.
      // 기술이 맞히는 몬스터는 늘 보이게. 나중에 그 칸이 불러지면 칸 쪽이 이 기록을 그대로 넘겨받는다.
      // 왕국의 결계에는 문지기를 세우지 않는다(벽만 있다)
      if (!this.records.has(m.key) && !(m.type === 'gatekeeper' && peacefulAt(Math.atan2(m.wx, m.wy), this.data))) {
        const r = newRec(null, m.type === 'gatekeeper' || m.type === 'demonLord' || m.key.startsWith(LANDMARK_PREFIX), m);
        this.records.set(r.key, r);
        this.runOnly.add(r);
      }
      // 앞선 판에서 이미 깨진 결계로 시작하면 그 자리를 뚫어 둔다
      if (WARD_TYPES.has(m.type) && !m.alive) this.ward(m, true);
    }
    this.candidatesDirty = true;
  }

  /** 습격 동안 들판 무리까지 모두 숨긴다(떼는 HordeView가 그린다). 켜고 끄면 다음 update에서 다시 고른다. */
  setHidden(on: boolean): void {
    if (on === this.hidden) return;
    this.hidden = on;
    if (on) this.flung.clear();
    this.selectDirty = true;
  }

  /** 이벤트의 monsterId(이번 판 목록 순번)를 key를 거쳐 배우가 서 있는 세계 자리로. */
  monsterAt(id: number, out: StandSpot): Monster | undefined {
    const key = this.idToKey.get(id);
    const m = key === undefined ? undefined : this.run.get(key);
    if (!m) return undefined;
    this.standOf(m.key, m, out);
    return m;
  }

  /** 직전 화면의 개별 배우와 원거리 무리. 그리기용 여유 폭은 판정에서 제외한다. */
  screenTargets(): Monster[] {
    const targets: Monster[] = [];
    if (this.hidden) return targets;
    const collect = (r: Rec) => {
      if (r.special) return;
      const m = this.current(r);
      if (!m?.alive || !this.frustum.visible(m.wx, m.wy, m.height, m.radius, false)) return;
      // 마당 손님의 배우는 이동하지만 체력과 생사는 발사 때 만든 판의 객체와 공유한다.
      targets.push(this.run.get(r.key) ?? m);
    };
    this.wanted.forEach(collect);
    this.crowdRecs.forEach(collect);
    return targets;
  }

  /** 폭발: 맞은 배우는 폭심 반대쪽으로 밀리고, 둘레의 무리는 번져 가는 바람에 들썩인다. */
  blast(x: number, y: number, radius: number, cls: ShotClass = 'mage'): void {
    if (this.blasts.length >= MAX_BLASTS) this.blasts.shift();
    this.blasts.push({ x, y, radius, t: 0, zeal: this.zeal(cls) });
    for (const r of this.withActor) {
      const m = this.current(r);
      if (!m || !m.burned || r.special || m.blocksRoad || m.boss) continue;
      const dx = m.wx - x, dy = m.wy - y;
      if (dx*dx + dy*dy > (radius + m.radius) ** 2) continue;
      this.strike(r, 'char', this.zeal(cls), dx || dy ? Math.atan2(dx, dy) : Math.atan2(m.wx, m.wy));
      if (m.alive) r.actor!.play('hit');
    }
  }

  /** 연사 중에는 몸이 돌아올 틈을 주고, 약한 탄은 번쩍임 없이 충격만 남긴다. */
  defenseImpact(m: Monster, bearing: number, share: number): void {
    const r = this.records.get(m.key);
    if (!r || r.visitor?.monster !== m || this.hidden) return;
    const power = Math.min(1, share * 1.8);
    if (!m.alive) {
      this.defeat(m, 'defense', r, { bearing, power });
    } else if (r.struckAt === undefined || this.time - r.struckAt >= .31 || power > (r.struckZeal ?? 0)) {
      this.strike(r, power < .35 ? 'shock' : 'char', power, bearing, power >= .35);
    }
  }

  private strike(r: Rec, kind: FlingKind, zeal: number, yaw: number, light = true): void {
    this.crowdDirty = true;
    r.struckAt = this.time;
    r.impulseYaw = yaw;
    r.struckBy = kind;
    r.struckZeal = zeal;
    if (light && r.actor && !r.flashing) { r.flashing = true; flash(r.actor, kind); }
  }

  /** 배우와 무리가 같은 방향으로 밀리고, 무거운 종일수록 발을 빨리 붙인다. */
  private recoil(r: Rec, m: Monster, pos: THREE.Vector3, turn: THREE.Quaternion, scale: THREE.Vector3): void {
    const t = this.time - r.struckAt!;
    if (r.flashing && t >= FLASH_SECONDS) {
      r.flashing = false;
      if (r.actor) flash(r.actor, null);
    }
    if (t >= STAGGER_SECONDS) { r.struckAt = undefined; return; }
    const hit = recoilAt(m.type, r.struckBy!, r.struckZeal!, r.special || m.blocksRoad || !!m.boss, t);
    const dx = Math.sin(r.impulseYaw!), dy = Math.cos(r.impulseYaw!);
    pos.x += dx * hit.push;
    pos.z -= dy * hit.push;
    pos.y += hit.lift;
    turn.premultiply(this.roll.setFromAxisAngle(FLAT_FACE.set(-dy, 0, -dx), hit.tilt));
    scale.multiply(TURN_UP.set(1 + .5 * hit.squash, 1 - hit.squash, 1 + .5 * hit.squash));
  }

  /** 선 몸을 세계 방향 (dx, dy)로 angle만큼 기울인다. */
  private lean(body: THREE.Object3D, dx: number, dy: number, angle: number): void {
    body.quaternion.premultiply(this.roll.setFromAxisAngle(FLAT_FACE.set(-dy, 0, -dx), angle));
  }

  onEvent(e: SimEvent): void {
    if (e.type !== 'hit' && e.type !== 'kill') return;
    const key = this.idToKey.get(e.monsterId);
    const m = key === undefined ? undefined : this.run.get(key);
    if (!m) return;
    this.onImpact(e, m);
  }

  /** cls: 때린 기술의 직업(hit). 모르면 스친 바람에서 찾는다. */
  onImpact(e: Extract<SimEvent, { type: 'hit' | 'kill' }>, m: Monster, cls?: ShotClass): void {
    if (WARD_TYPES.has(m.type)) this.ward(m, e.type === 'kill');
    const r = this.records.get(m.key);
    if (e.type === 'hit') {
      if (!r || (!r.actor && !r.visitor) || !m.alive) return;     // 이 타격에 쓰러지는 몸은 곧 kill이 날려 보낸다
      const wind = cls ? this.windOf(cls, m)?.wind : this.winds.find(w => w.id === e.projId && w.alive), by = cls ?? wind?.cls ?? 'sword';
      r.actor?.play('hit');
      this.strike(r, flingKind(by), this.zeal(by), wind?.bearing ?? Math.atan2(m.wx, m.wy));
      return;
    }
    this.defeat(m, e.by, r);
  }

  /** 유물 효과가 스친 자리의 몸을 물들인다 */
  stain(wx: number, wy: number, r: number, dye: RelicDye): void { this.flung.stain(wx, wy, r, dye); }
  /** 지금부터 쓰러지는 몸은 서리에 맞았다 */
  set frosty(on: boolean) { this.flung.frosty = on; }

  private defeat(m: Monster, by: ShotClass | 'defense' | 'cat', r?: Rec, defense?: DefenseHit): void {
    const target = r?.visitor?.monster ?? m, hop = r?.visitor?.hop ?? 0;
    this.killed = true;
    this.crowdDirty = true;
    const plain = !!r && !r.special && !m.boss && !m.blocksRoad && !NO_ACTOR.has(m.type);
    if (!this.hidden && plain && !defense) this.onDefeat?.(target.wx, target.wy, target.height * r.build.y * this.big * .86 + hop);
    if (!r || this.hidden || NO_ACTOR.has(m.type)) return;
    r.struckAt = undefined;
    r.assault = undefined;
    const actor = r.actor;
    if (!STAYS.has(m.type)) {
      this.standOf(m.key, target, this.spot);
      // 고속 추적 중 카메라는 초점보다 수백 m 앞에 있을 수 있다. 바로 눈앞의 평면도 날아가야 한다.
      const eye = this.fastFlight ? this.stage.camera?.position : undefined;
      const range = Math.hypot(target.wx - this.focusX - (eye?.x ?? 0), target.wy - this.focusY + (eye?.z ?? 0));
      if (actor || range < (this.fastFlight ? FLIGHT_RANGE : FLING_RANGE)) {
        this.fling(by, m, r.visitor?.monster.type ?? r.type, r.build, this.spot.wx, this.spot.wy, this.spot.h + hop, r.visitor ? r.visitor.yaw : Math.atan2(target.wx, target.wy), !plain, defense);
      }
      if (!actor) return;
      r.actor = null;
      this.withActor.delete(r);
      this.release(r.type, actor);
      return;
    }
    if (!actor) return;
    r.actor = null;
    this.withActor.delete(r);
    actor.play('death');
    this.dying.push({ actor, kind: r.type, t: 0 });
  }

  /** keep은 고양이 둘레를 입체로 그릴 거리(m). 타이틀 무리에만 풀백 시작부터 지난 초를 전달한다. */
  update(focusX: number, focusY: number, dt: number, fastFlight = false, big = 1, chasing = false, keep = 0, titleTime?: number): void {
    if (keep !== this.keep) { this.keep = keep; this.crowdDirty = true; }
    if (Math.abs(big - this.big) > .004 || big === 1 && this.big !== 1) { this.big = big; this.crowdDirty = true; }
    if (fastFlight !== this.fastFlight) {
      this.fastFlight = fastFlight;
      this.selectDirty = true;
    }
    this.time += dt;
    // 초점이 기술만큼 빠르게 움직이면 쫓는 중이다. 화면이 건너뛴 프레임(장면 전환)은 실려 간 것으로 치지 않는다
    const flownX = focusX - this.focusX, flownY = focusY - this.focusY, pace = dt > 0 ? Math.hypot(flownX, flownY) / dt : 0;
    this.focusX = focusX; this.focusY = focusY;
    // 다 자란 공격은 초속 5000m를 넘고, 맞는 순간 시간이 느려지면 더 빨라 보인다. 쫓는 중(chasing)이면 빠르기로 장면 전환을 가리지 않는다
    this.riding = chasing || pace > RIDE_SPEED && pace < 2600;
    this.trackWinds(this.hidden ? 0 : dt);
    this.flung.update(dt, this.riding, flownX, flownY, chasing);
    // 마당에서 한가할 때 나머지 종류도 하나씩 준비한다(첫 발사 전에 끝난다)
    if (!this.toBake.length && this.stage.renderer && this.time > 4) for (const kind of Object.keys(this.data.monsters)) this.meet(kind);
    if (this.toBake.length && !this.riding && this.time - this.bakedAt > .12) { this.bakedAt = this.time; const kind = this.toBake.shift()!; this.flung.warm(kind); if (!fieldBillboard(kind, true)) farMonsterModel(kind); }
    const gusty = this.winds.length > 0 || this.blasts.length > 0;
    if (this.population && this.revision !== this.population.revision && !this.hidden && !this.run.size) {
      this.revision = this.population.revision;
      for (const recs of this.cells.values()) for (const r of recs) this.drop(r);
      this.cells.clear();
      this.cellX = this.cellY = Number.NaN;
    }
    if (this.visitorSource.length > this.visitors.length) this.appendVisitors();
    this.syncVisitors();
    const at = this.stage.camera?.position;
    this.steep = !!at && titleTime === undefined && !fastFlight && !keep && at.y > TOP_EYE && Math.hypot(at.x, at.z) < at.y * .9;
    // 머리 위에서 작게 보이는 앞줄도 보행·타격 자세가 있는 인스턴스로 묶는다.
    // 카메라 진동으로 두 단계를 반복하지 않게 내려올 때는 조금 더 가까이서 푼다.
    const batch = this.steep && at!.y * Math.tan(this.stage.camera.fov * Math.PI / 360) > (this.batchFront ? 19 : 22);
    if (batch !== this.batchFront) { this.batchFront = batch; this.selectDirty = true; }
    this.full = this.steep ? TOP_FULL : CROWD_FULL;
    this.lofty = this.steep ? 1 + TOP_GROW * THREE.MathUtils.smoothstep(at!.y, 40, 150) : 1;
    this.refreshCells(focusX, focusY);
    if (!fastFlight && !chasing) this.fillNear(focusX, focusY);
    this.follow();
    if (this.candidatesDirty) this.rebuildCandidates();
    const moved = Math.hypot(focusX - this.selX, focusY - this.selY);
    const since = this.time - this.selT;
    const jumped = !(moved < SELECT_STEP * 10);
    if (this.selectDirty || jumped || since > SELECT_PERIOD || ((this.killed || moved >= SELECT_STEP) && since >= SELECT_GAP)) this.select(focusX, focusY);

    // 새로 고른 몬스터에 배우를 붙인다(새로 만드는 수는 프레임당 한도)
    let budget = this.primed ? CREATE_PER_FRAME : Infinity;
    for (const r of this.wanted) {
      if (!r.want || r.actor || !this.current(r)?.alive) continue;
      const pool = this.pools.get(r.type);
      if (!pool?.length) { if (!r.special && budget <= 0) continue; budget--; }
      r.actor = this.acquire(r.type);
      r.actor.setEyes?.(r.build.eyes);
      if (!r.visitor) r.struckAt = undefined;
      r.flashing = r.tossed = false;
      this.withActor.add(r);
      r.lastWx = Number.NaN;
      this.crowdDirty = true;
    }
    this.primed = true;
    this.crowdAge += dt;
    if (this.frustum.update(this.stage, focusX, focusY) || this.crowdDirty || this.crowdMoves || this.life?.size || this.crowdWalking || gusty || this.crowdAge > CROWD_LOOK || titleTime !== undefined) this.writeCrowd(titleTime);

    this.emotes.clear();
    this.steps = 0;
    for (const r of this.withActor) {
      const m = this.current(r)!;
      if (r.visitor) {
        const v = r.visitor, actor = r.actor!;
        actor.object.visible = !this.coversEye(m, v, r.build);
        if (!actor.object.visible) continue;
        const a = assaultOf(r, v, this.time);
        actor.setVisitorPose?.(v.pose, v.phase, v.marching, a);
        actor.play(v.pose === 'sit' ? 'rest' : v.speed > 0 ? 'walk' : 'idle');
        if (v.speed > 0 && !a) actor.setWalkSpeed?.(v.speed);
        actor.setStride?.(v.run, v.runAt);
        this.castShadow(actor, r.shadow);
        this.settle(r, actor);
        const body = actor.object;
        this.stage.place(body, m.wx, m.wy, v.hop * this.lofty, v.yaw);
        if (a) {
          formation(a, v, body.position, body.quaternion, body.scale, !!actor.setVisitorPose);
          r.tossed = true;
        } else if (gesture(body, v, m.height * r.build.y)) r.tossed = true;
        this.footfall(v, r.dist, a);
        actor.update(dt);
        this.react(r, m, gusty);
        this.grow(r);
        if (m.alive) this.emotes.show(v, m.wx, m.wy, r.dist, 31, 1.94 * r.build.y);
        continue;
      }
      if (r.life) {
        const c = r.life, actor = r.actor!;
        actor.setVisitorPose?.(c.pose, c.phase, c.mood === 'rage');
        actor.play(c.pose === 'sit' ? 'rest' : c.speed > 0 ? 'walk' : 'idle');
        if (c.speed > 0) actor.setWalkSpeed?.(c.speed);
        r.lastWx = m.wx; r.lastWy = m.wy;
        this.castShadow(actor, r.shadow);
        this.settle(r, actor);
        this.stage.place(actor.object, m.wx, m.wy, c.hop, c.yaw);
        actor.update(dt);
        this.react(r, m, gusty);
        const large = Math.max(this.big, lifeSize(m.height));
        if (large > 1) { r.tossed = true; actor.object.scale.multiplyScalar(large); }
        this.grow(r);
        if (this.big === 1 && m.alive) this.emotes.show(c, m.wx, m.wy, r.dist, LIFE_EMOTES, m.height * r.build.y * large + .9, 1.9);
        continue;
      }
      this.standOf(r.key, m, this.spot);
      // 습격 때처럼 자리가 바뀌면 걷고, 멈추면 선다. 모두 집(용사) 쪽을 본다(도형 배우는 +z가 앞).
      const moving = Math.abs(m.wx - r.lastWx) + Math.abs(m.wy - r.lastWy) > 1e-4 && !Number.isNaN(r.lastWx);
      r.actor!.play(moving ? 'walk' : 'idle');
      r.lastWx = m.wx;
      r.lastWy = m.wy;
      this.castShadow(r.actor!, r.shadow);
      this.settle(r, r.actor!);
      this.stage.place(r.actor!.object, this.spot.wx, this.spot.wy, this.spot.h, Math.atan2(m.wx, m.wy));
      r.actor!.update(dt);
      this.react(r, m, gusty);
      if (this.big !== 1 && this.canFlatten(r, m)) { r.tossed = true; r.actor!.object.scale.multiplyScalar(this.big); }
      if (!r.special && !m.blocksRoad && !m.boss) this.grow(r);
    }
    for (let i = this.dying.length - 1; i >= 0; i--) {
      const dd = this.dying[i];
      dd.t += dt;
      dd.actor.update(dt);
      if (dd.t >= ANIM_SECONDS.death) {
        this.release(dd.kind, dd.actor);
        this.dying.splice(i, 1);
      }
    }
  }

  /** 집을 둘러싼 큰 마물의 머리·뿔 안에 카메라가 들어갈 때만 몸을 숨긴다. */
  private coversEye(m: Monster, v: Visitor, build: MonsterBuild): boolean {
    const eye = this.stage.camera?.position;
    if (!eye || !m.waveZone || eye.y > v.hop + m.height * build.y + .35) return false;
    const dx = m.wx - this.focusX - eye.x, dz = this.focusY - m.wy - eye.z;
    return dx * dx + dz * dz < (m.radius * Math.max(build.x, build.z) + 1.5) ** 2;
  }

  /** 모션·피격 변형이 끝난 다음 개체 배율과 높은 시점의 확대를 한 번씩만 적용한다. */
  private grow(r: Rec): void {
    r.tossed = true;
    r.actor!.setHeadWidth?.(Math.sqrt(r.build.y / r.build.x));
    r.actor!.object.scale.multiply(r.build).multiplyScalar(this.lofty);
  }

  private settle(r: Rec, actor: Actor): void {
    if (!r.tossed) return;
    r.tossed = false;
    actor.object.rotation.set(0, 0, 0);
    actor.object.scale.setScalar(1);
  }

  /** 직접 맞은 반응이 먼저이고, 아니면 스친 바람에 들썩인다. 큰 몸은 바람에 흔들리지 않는다. */
  private react(r: Rec, m: Monster, gusty: boolean): void {
    const body = r.actor!.object;
    if (r.struckAt !== undefined) { r.tossed = true; this.recoil(r, m, body.position, body.quaternion, body.scale); return; }
    if (!gusty || r.special || m.blocksRoad || m.boss) return;
    const f = flinchAt(m.wx, m.wy, strideOf(r.key) / 6.2832, this.winds, this.blasts, this.flinch);
    if (!f.on) return;
    r.tossed = true;
    body.position.x += f.dx * f.push; body.position.z -= f.dy * f.push; body.position.y += f.hop;
    this.lean(body, f.dx, f.dy, f.tilt);
    // 뒤집힐 때 몸 가운데를 축으로 돈다
    const half = m.height * r.build.y * .5;
    body.position.y += half; body.position.sub(FLAT_FACE.set(0, half, 0).applyQuaternion(this.roll));
    body.scale.set(1 + .45 * f.squash, 1 - f.squash, 1 + .45 * f.squash);
  }

  /** 배우의 그림자를 켜고 끈다(바뀔 때만 몸을 훑는다). */
  private castShadow(actor: Actor, on: boolean): void {
    const root = actor.object, was = root.userData.casts as boolean | undefined;
    if (was === on) return;
    root.userData.casts = on;
    root.traverse((o) => {
      if (o.userData.canCast === undefined) o.userData.canCast = o.castShadow;
      o.castShadow = on && o.userData.canCast;
    });
  }

  /** 살아 움직이는 몬스터의 지금 자리를 기록에 옮긴다. */
  private follow(): void {
    const { life } = this, on = !!life?.size;
    if (!on && !this.lively) return;
    this.lively = on;
    for (const recs of this.cells.values()) for (const r of recs) {
      const c = on && r.field?.worldId !== undefined ? life!.get(r.field.worldId) : undefined;
      if (r.life && !c) r.actor?.setVisitorPose?.(null, 0);
      r.life = c;
      if (!c) continue;
      const m = this.current(r)!;
      r.field!.wx = m.wx = c.at.wx; r.field!.wy = m.wy = c.at.wy;
    }
  }
  private lively = false;

  // ── 내부 ──────────────────────────────────────────────────────

  private current(r: Rec): Monster | null {
    return r.visitor?.monster ?? this.run.get(r.key) ?? r.field;
  }

  /** 배우가 서는 자리: 몬스터 자리, 중간보스는 소굴 입구 앞. */
  private standOf(key: string, m: Monster, out: StandSpot): void {
    out.wx = m.wx;
    out.wy = m.wy;
    out.h = 0;
    if (!key.startsWith(LANDMARK_PREFIX)) return;
    const r = Math.hypot(m.wx, m.wy);
    if (m.type === 'miniboss' && r > MINIBOSS_STAND) {
      out.wx -= (m.wx / r) * MINIBOSS_STAND;
      out.wy -= (m.wy / r) * MINIBOSS_STAND;
    }
  }

  /** 결계 고리의 맞은 자리(집에서 본 방위)를 번쩍이거나 뚫는다. */
  private ward(m: Monster, broken: boolean): void {
    if (!this.world) return;
    const R = Math.hypot(m.wx, m.wy);
    const bearing = normBearing(Math.atan2(m.wx, m.wy));
    if (broken) this.world.setWardBroken(R, bearing);
    else this.world.flashWard(R, bearing);
  }

  private clearRun(): void {
    for (const d of this.dying) this.release(d.kind, d.actor);
    this.dying.length = 0;
    this.winds.length = this.blasts.length = 0;
    this.shots = [];
    for (const r of this.runOnly) this.drop(r);
    this.runOnly.clear();
    this.run.clear();
    this.idToKey.clear();
    this.candidatesDirty = true;
  }

  /** 기록을 버린다(배우는 풀로). */
  private drop(r: Rec): void {
    if (r.actor) { this.release(r.type, r.actor); r.actor = null; }
    this.withActor.delete(r);
    if (this.records.get(r.key) === r) this.records.delete(r.key);
    this.candidatesDirty = true;
  }

  /** 초점의 칸이 바뀌었으면 FIELD_RANGE 안 칸을 채우고, 한 칸 넘게 벗어난 칸은 버린다. */
  private refreshCells(fx: number, fy: number): void {
    if (this.seed === null || this.hidden) return;
    const cs = this.data.balance.cellSize;
    const cx = Math.floor(fx / cs), cy = Math.floor(fy / cs);
    // 앞쪽 부채꼴이 한 칸 넘게 자라거나 줄어도 다시 고른다
    const fan = Math.floor(this.ahead / cs);
    if (cx === this.cellX && cy === this.cellY && fan === this.cellFan) return;
    this.cellX = cx;
    this.cellY = cy;
    this.cellFan = fan;
    // 칸 경계 기준 범위: 이 칸 안 어디에 초점이 있어도 FIELD_RANGE(+무리 퍼짐)까지 덮는다
    const reach = this.population ? 240 : FIELD_RANGE + this.data.balance.packSpread;
    const { x0, x1, y0, y1 } = cellLoadRange(cx, cy, cs, reach);
    for (const [k, recs] of this.cells) {
      const [kx, ky] = k.split(',').map(Number);
      if ((kx < x0 - 1 || kx > x1 + 1 || ky < y0 - 1 || ky > y1 + 1) && !this.laneCell(kx, ky, cs, fx, fy)) {
        for (const r of recs) {
          // 이번 판 몬스터는 판 전용 기록으로 남긴다(기술이 맞히면 보이게)
          if (this.run.has(r.key) && r.field?.worldId === undefined) this.runOnly.add(r);
          else this.drop(r);
        }
        this.cells.delete(k);
      }
    }
    const out = fan * cs > reach ? this.ahead * .8 + 90 : 0, ax = this.dirX * this.ahead, ay = this.dirY * this.ahead;
    const wide = (a: number, side: number, sign: number): number => out ? sign * Math.max(0, sign * a + Math.abs(side) * out) : 0;
    const lx = Math.min(x0, Math.floor((fx + wide(ax, this.dirY, -1)) / cs)), hx = Math.max(x1, Math.floor((fx + wide(ax, this.dirY, 1)) / cs));
    const ly = Math.min(y0, Math.floor((fy + wide(ay, this.dirX, -1)) / cs)), hy = Math.max(y1, Math.floor((fy + wide(ay, this.dirX, 1)) / cs));
    for (let x = lx; x <= hx; x++) {
      for (let y = ly; y <= hy; y++) {
        if ((x < x0 || x > x1 || y < y0 || y > y1) && !this.laneCell(x, y, cs, fx, fy)) continue;
        const k = `${x},${y}`;
        if (this.cells.has(k)) continue;
        const recs: Rec[] = [];
        if (this.population) {
          // 방사형 무리의 원거리 표시 밀도는 유지한다. 실제 발사선에 든 개체는 setRun이 따로 채운다.
          populationCell(this.population, x, y, this.data, m => recs.push(this.adopt(m)),
            (wx, wy, id) => (id & 3) === 0 || Math.hypot(wx - fx, wy - fy) <= this.full);
        }
        else for (const m of cellMonsters(this.seed, x, y, this.data)) recs.push(this.adopt(m));
        this.cells.set(k, recs);
      }
    }
    this.candidatesDirty = true;
  }

  /** 멀리서 듬성듬성 불러 둔 칸도 가까이 가면 빠진 몬스터를 채운다. */
  private fillNear(fx: number, fy: number): void {
    const { population } = this;
    if (!population || this.hidden || this.seed === null || (this.full <= this.filled && Math.hypot(fx - this.fullX, fy - this.fullY) < FILL_STEP)) return;
    this.fullX = fx; this.fullY = fy;
    const cs = this.data.balance.cellSize, full = this.filled = this.full;
    for (let x = Math.floor((fx - full) / cs); x <= Math.floor((fx + full) / cs); x++) for (let y = Math.floor((fy - full) / cs); y <= Math.floor((fy + full) / cs); y++) {
      const recs = this.cells.get(`${x},${y}`);
      if (!recs) continue;
      const had = recs.length;
      populationCell(population, x, y, this.data, m => recs.push(this.adopt(m)), (wx, wy, id) => {
        if (Math.hypot(wx - fx, wy - fy) > full) return false;
        const old = this.records.get('world:' + id);
        return !old || this.runOnly.has(old);
      });
      if (recs.length > had) this.candidatesDirty = true;
    }
  }
  /** 높은 곳에서 내려다보는 중(탑뷰) */
  private steep = false;
  private batchFront = false;
  private lofty = 1;
  /** 빠짐없이 그릴 거리와, 마지막으로 채운 거리 */
  private full = CROWD_FULL;
  private filled = 0;
  private fullX = Number.NaN;
  private fullY = Number.NaN;

  /** 칸의 들판 몬스터 기록. 같은 key의 판 전용 기록이 있으면 배우째 넘겨받는다. */
  private adopt(m: Monster): Rec {
    const old = this.records.get(m.key);
    if (old && this.runOnly.delete(old)) {
      old.field = m;
      return old;
    }
    const r = newRec(m, false);
    this.records.set(r.key, r);
    return r;
  }

  private rebuildCandidates(): void {
    const out: Rec[] = [];
    for (const recs of this.cells.values()) for (const r of recs) out.push(r);
    out.push(...this.visitors, ...this.specials, ...this.runOnly);
    this.candidates = out;
    this.candidatesDirty = false;
    this.selectDirty = true;
  }

  /** 빠르게 나는 공격이 AHEAD초 뒤에 닿을 앞쪽 부채꼴. 그 안의 몬스터는 표시 거리 밖에서도 그린다 */
  private ahead = 0;
  private dirX = 0;
  private dirY = 0;
  lookAhead(lane: { dx: number; dz: number; speed: number } | null, fast: boolean, dt: number): void {
    const want = fast && lane ? Math.min(AHEAD_MAX, lane.speed * .6) : 0;
    if (fast && lane) { this.dirX = lane.dx; this.dirY = -lane.dz; }
    this.ahead += (want - this.ahead) * (1 - Math.exp(-(want > this.ahead ? 6 : 1.2) * dt));
    if (this.ahead < 1) this.ahead = 0;
  }
  private laneCell(x: number, y: number, cs: number, fx: number, fy: number): boolean {
    return this.ahead > 240 && this.inLane((x + .5) * cs - fx, (y + .5) * cs - fy);
  }
  private cellFan = 0;
  private inLane(dx: number, dy: number): boolean {
    const along = dx * this.dirX + dy * this.dirY;
    return along > 0 && along < this.ahead && Math.abs(dx * this.dirY - dy * this.dirX) < 90 + along * .8;
  }

  /** 마당 자리를 다시 쓰면 다음 거리 정렬을 기다리지 않고 새 개체로 바꾼다. */
  private syncVisitors(): void {
    for (const r of this.visitors) {
      const m = r.visitor!.monster;
      if (m === r.field && m.type === r.type) continue;
      this.crowdDirty = true;
      r.field = m;
      r.build = monsterBuild(m);
      r.assault = undefined;
      r.struckAt = undefined;
      if (r.flashing && r.actor) flash(r.actor, null);
      r.flashing = false;
      if (m.type === r.type) { r.actor?.setEyes?.(r.build.eyes); continue; }
      if (r.actor) {
        r.actor.setVisitorPose?.(null, 0);
        this.release(r.type, r.actor);
        r.actor = null;
        this.withActor.delete(r);
      }
      r.type = m.type;
    }
  }

  /** 가까운 순 고르기: 상세 배우 DETAIL_MAX + 범위 안 이벤트 대상, 나머지는 무리로. 빠진 배우는 풀로. */
  private select(fx: number, fy: number): void {
    this.selX = fx;
    this.selY = fy;
    this.selT = this.time;
    this.selectDirty = this.killed = false;
    const near: Rec[] = [], lane: Rec[] = [];
    const wanted: Rec[] = [];
    for (const r of this.candidates) {
      r.want = false;
      const m = this.current(r);
      if (!m || !m.alive || NO_ACTOR.has(r.type)) continue;
      if (this.hidden) continue;
      if (m.population && m.worldId !== undefined && !m.visitor && !m.population.inField(m.worldId)) continue;
      r.dist = Math.hypot(m.wx - fx, m.wy - fy);
      if (r.special) {
        if (r.dist <= (r.type === 'gatekeeper' ? FIELD_RANGE : SPECIAL_RANGE)) { r.want = true; wanted.push(r); }
      } else if (r.dist <= FIELD_RANGE) near.push(r);
      else if (this.ahead && this.inLane(m.wx - fx, m.wy - fy)) lane.push(r);
    }
    // 수천 마리를 모두 줄 세우지 않게: 10m 고리마다 세어 가까운 DETAIL_MAX마리가 들 고리까지만 앞으로 모아 줄 세운다
    const rings = new Array<number>(FIELD_RANGE / 10 + 1).fill(0);
    for (const r of near) rings[Math.floor(r.dist / 10)]++;
    let cut = 0;
    for (let sum = 0; cut < rings.length && sum < this.detail; cut++) sum += rings[cut];
    const front = near.filter((r) => r.dist < cut * 10).sort((a, b) => a.dist - b.dist);
    const back = near.filter((r) => r.dist >= cut * 10);
    near.length = 0;
    near.push(...front);
    for (const r of back) near.push(r);
    const n = Math.min(this.detail, near.length);
    // 묶음으로 옮길 때도 화면 대상 판정 순서를 유지한다.
    for (let i = 0; i < n; i++) {
      const r = near[i];
      const m = this.current(r)!;
      r.want = !(this.batchFront && !m.boss && !m.blocksRoad) && !(this.fastFlight && this.canFlatten(r, m) && fieldBillboard(r.type));
      wanted.push(r);
    }
    wanted.forEach((r, i) => { r.shadow = r.special || i < SHADOW_ACTORS; });
    this.wanted = wanted;
    this.crowdRecs = near.length > n ? near.slice(n) : [];
    for (const r of lane) this.crowdRecs.push(r);
    this.crowdMoves = this.crowdRecs.some(r => r.visitor) || wanted.some(r => r.visitor && !r.want);
    for (const r of this.withActor) {
      if (r.want) continue;
      this.release(r.type, r.actor!);
      r.actor = null;
      this.withActor.delete(r);
    }
    this.crowdDirty = true;
  }

  private canFlatten(r: Rec, m: Monster): boolean {
    return !r.visitor && !m.boss && !m.blocksRoad && !r.special;
  }

  /** 개별 배우가 없는 개체를 무리로 그린다. */
  /** 높은 시점에서 작은 몸과 바닥을 분리한다. 그림자 맵에 수천 마리를 더 그리지 않는다. */
  private crowdShade(near: boolean) {
    const size = this.crowdRecs.length + this.wanted.length;
    if (this.shade) this.shade.visible = false;
    if ((!near && !this.steep) || !size) return;
    if (!this.shade || this.shade.instanceMatrix.count < size) {
      const old = this.shade;
      const geometry = old?.geometry ?? new THREE.CircleGeometry(1, 9).rotateX(-Math.PI / 2);
      const mat = old?.material ?? new THREE.MeshBasicMaterial({ color: 0x291b37, transparent: true, depthWrite: false });
      if (old) { old.removeFromParent(); old.dispose(); }
      const mesh = this.shade = new THREE.InstancedMesh(geometry, mat, THREE.MathUtils.ceilPowerOfTwo(size));
      mesh.name = 'crowd-shadows';
      mesh.renderOrder = -2;
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    }
    const high = THREE.MathUtils.smoothstep(this.stage.camera.position.y, TOP_EYE, 62);
    this.shade.material.opacity = THREE.MathUtils.lerp(DETAILED ? .25 : 0, .35, high);
    this.shade.count = 0;
    return this.shade;
  }

  private writeCrowd(titleTime?: number): void {
    this.crowdDirty = false;
    this.crowdAge = 0;
    let walking = titleTime !== undefined;
    const gusty = this.winds.length > 0 || this.blasts.length > 0, f = this.flinch;
    for (const mesh of this.mobs.values()) mesh.count = 0;
    const cam = this.stage.camera, eye = this.eye;
    let far2 = Infinity;
    if (cam) {
      eye.copy(cam.position);
      far2 = (FAR_MODEL * FAR_FOV / Math.tan(cam.fov * Math.PI / 360)) ** 2;
    }
    // 근접 시에는 카메라 근처만 접지한다. 타이틀의 모델은 별도 걸음 좌표를 쓴다.
    const shade = this.crowdShade(DETAILED && !!cam && titleTime === undefined && eye.y < 62);
    const put = (r: Rec) => {
      const m = this.current(r);
      if (!m?.alive || r.special || (r.visitor && this.coversEye(m, r.visitor, r.build))) return;
      const big = (m.boss || m.blocksRoad ? 1 : this.lofty) * (!this.canFlatten(r, m) ? 1 : r.life ? Math.max(this.big, lifeSize(m.height)) : this.big);
      // 타이틀에서만 발걸음과 전진 거리를 같은 주기로 계산한다. 실제 개체의 자리는 바꾸지 않는다.
      let x = m.wx, y = m.wy, phase = 0;
      if (titleTime !== undefined && r.visitor && x * x + y * y < TITLE_YARD * TITLE_YARD) return;
      const stride = titleTime !== undefined && this.canFlatten(r, m) ? titleStride(r.type) : 0;
      if (stride && titleTime !== undefined) {
        const seed = Math.sin(x * 5.1 + y * 6.73);
        const pace = 1.65 - .31 * stride + .12 * seed, cycles = Math.min(titleTime, ARRIVE) * pace;
        // 도착하는 순간 저마다 제자리에 서도록 남은 걸음만큼 뒤에서 걸어온다.
        const remaining = 1 + Math.max(0, ARRIVE - titleTime) * pace * stride * TITLE_ARMY_SCALE / Math.max(1, Math.hypot(x, y));
        x *= remaining;
        y *= remaining;
        phase = cycles + .5 + .5 * seed;
      }
      if (!this.frustum.visible(x, y, m.height * r.build.y * big, m.radius * Math.max(r.build.x, r.build.z) * big)) return;
      if (shade && !m.boss && !m.blocksRoad) {
        const dx = m.wx - this.stage.focusX - eye.x, dz = -m.wy + this.stage.focusY - eye.z;
        const fade = this.steep ? 1 : 1 - THREE.MathUtils.smoothstep(dx*dx+dz*dz, 42*42, 76*76);
        const size = (m.radius + (r.visitor ? .19 : .07)) * this.lofty * fade;
        this.m4.makeScale(size * 1.13 * r.build.x, 1, size * r.build.z);
        this.m4.setPosition(m.wx - size * (DETAILED ? .06 : .22), .064, -m.wy + size * .22);
        if (fade > 0) shade.setMatrixAt(shade.count++, this.m4);
      }
      if (r.actor) return;
      // 먼 몬스터는 배우 없이 한 모양으로 그리므로, 움직이는 동안은 걷는 쪽을 보며 통통 흔들어 걷는 티를 낸다
      let hop = r.visitor?.hop ?? 0, yaw = r.visitor ? -r.visitor.yaw : Math.atan2(-m.wx, m.wy), sway = 0, lie = 0;
      if (!r.visitor) {
        const dx = m.wx - r.lastWx, dy = m.wy - r.lastWy;
        if (dx * dx + dy * dy > 1e-8) { r.walkUntil = this.time + WALK_LINGER; r.walkYaw = Math.atan2(dx, -dy); }
        r.lastWx = m.wx;
        r.lastWy = m.wy;
        if (r.life) {
          const c = r.life;
          yaw = -c.yaw; hop = c.hop;
          // 묶어 그리는 몸은 자세가 없다: 자면 눕히고, 앉으면 낮추고, 움직이면 뒤뚱거린다
          if (c.pose === 'sleep') lie = 1;
          else if (c.pose === 'sit') hop = -.2 * m.height * r.build.y;
          else if (c.speed) { const step = this.time * WALK_STEP * Math.min(2, .7 + c.speed * .12) + strideOf(r.key); hop += WALK_HOP * 1.6 * Math.abs(Math.sin(step)); sway = WALK_SWAY * 1.7 * Math.sin(step); }
        } else if ((r.walkUntil ?? 0) > this.time) {
          walking = true;
          const step = this.time * WALK_STEP + strideOf(r.key);
          hop = WALK_HOP * Math.abs(Math.sin(step));
          sway = WALK_SWAY * Math.sin(step);
          yaw = r.walkYaw ?? yaw;
        }
      }
      const ex = x - this.focusX - eye.x, ez = this.focusY - y - eye.z;
      const distance2 = ex * ex + eye.y * eye.y + ez * ez;
      // 3D 실루엣은 먼 길까지 유지하되 수십 픽셀 이하의 대열은 관절 보간을 생략한다.
      const low = !m.boss && !m.blocksRoad && (this.steep ? distance2 > TOP_LITE * TOP_LITE
        : !!r.visitor && distance2 > far2 * .49);
      const far = low || this.canFlatten(r, m) && (this.keep ? Math.hypot(m.wx - this.focusX, m.wy - this.focusY) > this.keep
        : this.fastFlight || distance2 > far2);
      const type = r.visitor ? r.visitor.monster.type : r.type;
      const a = r.visitor && assaultOf(r, r.visitor, this.time);
      // 탑뷰에서 기사단이 거리 경계를 넘어도 걸음과 타격을 계속 보간한다.
      const marching = !!a && biped(type) && (!far || type === 'knight');
      // 같은 거리에서도 키 큰 종과 확대 조준은 기존 단계를 더 오래 유지한다.
      const height = m.height * r.build.y * big;
      const tiny = low && distance2 > .25 * far2 * height * height;
      const light = !m.boss && !m.blocksRoad && (x - this.focusX) ** 2 + (y - this.focusY) ** 2 > far2 * (NEAR_DETAIL / FAR_MODEL) ** 2;
      const mode = marching ? (far || light ? 'marchLite' : 'march') : low ? (tiny ? 'distant' : 'lite') : far ? (stride ? 'walk' : 'far') : 'idle';
      const mesh = this.mobOf(type, mode);
      mesh.geometry.attributes.eyeCell?.setX(mesh.count, eyeCell(r.build.eyes, marching));
      if (stride && far) mesh.setColorAt(mesh.count, this.walkFrame.setScalar(phase));
      if (a && mesh.morphTexture) {
        a.weights(this.poseWeights.morphTargetInfluences!);
        mesh.setMorphAt(mesh.count, this.poseWeights);
      }
      simToWorld(x, y, this.pos, hop * big);
      this.turn.setFromAxisAngle(UP, yaw);
      if (!a && r.visitor) { const v = r.visitor; if (v.pitch || v.roll || v.tumble) this.turn.multiply(this.roll.setFromEuler(TURN.set(v.tumble - v.pitch, 0, v.roll))); }
      if (sway) this.turn.multiply(this.roll.setFromAxisAngle(FORWARD, sway));
      if (lie) { this.turn.multiply(this.roll.setFromAxisAngle(SIDEWAYS, -Math.PI / 2)); this.pos.y += .22 * m.height * r.build.z; }
      this.scl.setScalar(big);
      // 공격 자세에는 이미 허리와 어깨 회전이 구워져 있다.
      if (a) formation(a, r.visitor!, this.pos, this.turn, this.scl, !a.walking && !!mesh.morphTexture);
      if (r.struckAt !== undefined) {
        this.recoil(r, m, this.pos, this.turn, this.scl);
        walking = true;
      } else if (gusty && !m.blocksRoad && flinchAt(m.wx, m.wy, strideOf(r.key) / 6.2832, this.winds, this.blasts, f).on) {
        const half = m.height * r.build.y * big * .5;
        this.roll.setFromAxisAngle(FLAT_FACE.set(-f.dy, 0, -f.dx), f.tilt);
        this.turn.premultiply(this.roll);
        this.pos.x += f.dx * f.push; this.pos.z -= f.dy * f.push; this.pos.y += f.hop + half;
        this.pos.sub(FLAT_FACE.set(0, half, 0).applyQuaternion(this.roll));
        this.scl.set(1 + .45 * f.squash, 1 - f.squash, 1 + .45 * f.squash).multiplyScalar(big);
      }
      this.scl.multiply(r.build);
      mesh.setMatrixAt(mesh.count++, this.m4.compose(this.pos, this.turn, this.scl));
    };
    for (const r of this.wanted) if (shade || !r.actor) put(r);
    for (const r of this.crowdRecs) put(r);
    if (shade && shade.count) {
      if (!shade.parent) this.stage.origin.add(shade);
      shade.visible = true;
      shade.instanceMatrix.clearUpdateRanges();
      shade.instanceMatrix.addUpdateRange(0, shade.count * 16);
      shade.instanceMatrix.needsUpdate = true;
    }
    this.crowdWalking = walking;
    for (const mesh of this.mobs.values()) {
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.addUpdateRange(0, mesh.count * 16);
      mesh.instanceMatrix.needsUpdate = true;
      const cells = mesh.geometry.attributes.eyeCell;
      if (cells instanceof THREE.InstancedBufferAttribute) {
        cells.clearUpdateRanges();
        cells.addUpdateRange(0, mesh.count);
        cells.needsUpdate = true;
      }
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      if (mesh.morphTexture) mesh.morphTexture.needsUpdate = true;
    }
  }

  private mobOf(type: string, mode: 'idle' | 'march' | 'marchLite' | 'far' | 'walk' | 'lite' | 'distant' = 'idle', prepare = false): THREE.InstancedMesh {
    const board = mode === 'far' || mode === 'walk' ? fieldBillboard(type, prepare, mode === 'walk') : null;
    const marching = mode === 'march' || mode === 'marchLite';
    const base = !board && !marching && mode !== 'idle' ? farMonsterModel(type) : null;
    const lite = mode === 'distant' && base ? distantMonsterModel(base) : base;
    const suffix = mode === 'marchLite' ? '-march-lite' : board ? (board.walking ? '-walk' : '-far') : lite ? (lite === base ? '-lite' : '-distant') : marching ? '-march' : '';
    const key = type + suffix;
    const old = this.mobs.get(key);
    if (old && old.count < old.instanceMatrix.count) return old;
    const model = mode === 'marchLite' ? distantMonsterModel(monsterModel(type, true))
      : board ?? lite ?? monsterModel(type, marching);
    const mesh = new THREE.InstancedMesh(model.geometry, model.materials, old ? old.count * 2 : 128);
    if (!board && !lite) crowdEyes(mesh, type, old);
    mesh.name = 'field-' + key;
    this.meet(type);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    // setMorphAt는 첫 호출 시 count만큼 공간을 잡으므로 채우기 전에 전체 크기로 준비한다.
    if (model.geometry.morphAttributes.position?.length) {
      this.poseWeights.morphTargetInfluences ??= Array(model.geometry.morphAttributes.position.length).fill(0);
      mesh.setMorphAt(0, this.poseWeights);
      const previous = old?.morphTexture?.image.data;
      if (previous) mesh.morphTexture?.image.data?.set(previous);
    }
    mesh.count = old?.count ?? 0;
    if (old) {
      mesh.instanceMatrix.array.set(old.instanceMatrix.array);
      if (old.instanceColor) {
        mesh.setColorAt(0, this.walkFrame);
        mesh.instanceColor!.array.set(old.instanceColor.array);
      }
      this.stage.origin.remove(old);
      old.dispose();
    }
    this.stage.origin.add(mesh);
    this.mobs.set(key, mesh);
    return mesh;
  }

  /** 로딩하는 동안 모든 종류의 배우와 무리, 날아갈 몸을 만들어 둔다: 처음 만나는 순간에 만들면 화면이 멈칫한다. 돌려준 함수로 뒷정리한다. */
  prepare(): () => void {
    const kinds = Object.keys(this.data.monsters).filter(k => !NO_ACTOR.has(k));
    for (const kind of kinds) {
      this.mobOf(kind); this.mobOf(kind, 'far', true); this.mobOf(kind, 'lite');
      const lite = farMonsterModel(kind);
      if (lite) distantMonsterModel(lite);
      if (biped(kind)) { this.mobOf(kind, 'march'); this.mobOf(kind, 'marchLite'); }
      if (!STAYS.has(kind)) this.flung.warm(kind);
      if (!this.pools.get(kind)?.length) this.release(kind, this.acquire(kind));
    }
    this.toBake.length = 0;
    this.flung.prepare();
    // 맞아서 번쩍이는 몸
    const struck: { kind: string; actor: Actor }[] = [];
    const tidy = () => { for (const { kind, actor } of struck) this.release(kind, actor); };
    try {
      for (const kind of kinds) {
        const actor = this.acquire(kind);
        struck.push({ kind, actor });
        flash(actor, 'swept');
      }
      return tidy;
    } catch (err) { tidy(); throw err; }
  }

  /** 처음 보는 종류는 날아갈 몸을 한가할 때 미리 굽는다(처음 쓰러뜨리는 순간 멈칫하지 않게). */
  private meet(kind: string): void {
    if (this.met.has(kind) || STAYS.has(kind) || NO_ACTOR.has(kind)) return;
    this.met.add(kind);
    this.toBake.push(kind);
  }

  private acquire(kind: string): Actor {
    const pool = this.pools.get(kind);
    const actor = pool?.pop() ?? createActor(kind);
    this.meet(kind);
    if (!actor.object.parent) this.stage.origin.add(actor.object);
    actor.object.visible = true;
    actor.play('idle');
    return actor;
  }

  private release(kind: string, actor: Actor): void {
    // 마당 자세(잠·앉기 등)는 고블린만이 아니라 증원 종도 쓴다. 풀로 돌아가면 풀어 둔다.
    actor.setVisitorPose?.(null, 0);
    actor.setHeadWidth?.(1);
    actor.setStride?.(null, 0);
    flash(actor, null);
    actor.object.visible = false;
    actor.object.rotation.set(0, 0, 0, 'XYZ');
    actor.object.scale.setScalar(1);
    let pool = this.pools.get(kind);
    if (!pool) { pool = []; this.pools.set(kind, pool); }
    pool.push(actor);
  }
}

function newRec(field: Monster | null, special: boolean, runMonster?: Monster): Rec {
  const m = field ?? runMonster!;
  const type = m.type === 'miniboss' ? fieldBossKind(m.key) : m.type;
  return { key: m.key, type, build: monsterBuild(m), field, special, actor: null, lastWx: Number.NaN, lastWy: Number.NaN, dist: 0, want: false, shadow: false };
}
