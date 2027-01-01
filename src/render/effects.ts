// 기술 이펙트: 날아가는 검기·화살·파이어볼, 맞음·처치(몬스터가 조각나 흩어짐)·폭발·소멸, 성역 펼침, 습격 돌파 번쩍임, 숫자 팝업,
// 그리고 기술이 지나간 자리의 소품 부수기(World.breakProps; 파편은 화면용 Debris 풀).
// 모든 것은 stage.origin(떠다니는 원점) 아래 sim 세계 좌표에 simToWorld / Stage.place로 놓인다.
// 기술과 explode·projEnd 이벤트의 d·x는 그 기술의 발사 좌표계라 toWorld(d, x, ox, oy, bearing)로 바꾼다.
// 숫자는 캔버스 글자 스프라이트(HTML 아님).
import { ImpactWake } from './impact-wake';
import { GroundRift } from './ground-rift';
import { spiritDye } from './spirit-rays';
import { StrikeInk } from './strike-ink';
import { BounceStreaks } from './bounce-streaks';
import { RelicFx, SWEEP_ARC } from './relic-fx';
import { viewScale } from '../chase';
import * as THREE from 'three';
import { GAME_DATA } from '../sim/data';
import { toWorld } from '../sim/field';
import { projectileHeight } from '../sim/projectiles';
import { CLASS_ORDER, type ClassesData, type ClassId, type SpiritLevels, type Monster, type PartyStats, type Projectile, type ShotClass, type SimEvent, type SpectacleTuning } from '../sim/types';
import { KillChain, MAX_TIER, destructionFx, launchBlend, newDestructionFx } from '../spectacle';
import type { CameraRig } from './camera';
import { Debris, type Fragment } from './debris';
import { UnionTrail, type TrailBit } from './union-trail';
import { actorColor } from './assets';
import { NumberPops } from './effect-numbers';
import type { BeastPack } from './beasts';
import { SPIRIT_COLORS, SpiritFusion } from './spirit-fusion';
import { CLASS_COLORS, SoloLaunch } from './solo-launch';
import { SoloFinish, finishSize } from './solo-finish';
import { frameGateApproach } from './ending/castle-scene';
import { frameRebuffApproach } from './ending/rebuff-scene';
import { WARD_FACE } from '../ending-cinema';
import { beastPhase, beastSeconds, orbitSpin, SQUAD_MERGE, SQUAD_RATE, TEAM_RATE } from '../beast-phase';
import { SEED, shotGrowth, zealOf, type ShotGrowth } from '../shot-growth';
import { MAKERS, setGrowth, animateRush, driveRays, setRushTrail, SQUAD_BEAM_WIDTH, SQUAD_ORBIT, SQUAD_REACH, UNION_SPIRAL_RADIUS, setArrowGlow, setArrowWidth, setUnionArms, setUnionBody, setWaveScale, openWave, mightOf, bindEnergy, flightEnergy, flightLift, unionColors, trailGeometry, type ProjVisual } from './skill-visuals';
import { simToWorld, type Stage } from './scene';
import { glowTexture } from './toon';
import type { FlingKind, RelicDye } from '../fling';
import { DYE_COLORS, FLING_COLORS, dyeShock } from './fling-bodies';
import { fxTime, lensClear, makeBlast, makeBlastCrown, makeWake, shapeTexture, type FxShape } from './toon-fx';
import { groundLight } from './ground-light';
import type { BrokenProp } from './props';
import { isHouse, isTree, PropBreaks } from './prop-breaks';
import type { World } from './world';

const MAX_PARTICLES = 480;
const SCATTER_BUDGET = 4;
/** 기술 모양이 무기 끝에서 나가 보이게 sim 자리와의 차이를 줄여 가는 거리(m, 화면만). */


/** 무기 끝의 sim 자리(wx, wy)와 높이(m). */
export interface TipSpot { wx: number; wy: number; h: number; }
/** 처치 번쩍임(흰 덩어리)·충격파 고리 풀 크기와 한 프레임 상한. */
const MAX_POPS = 28;
const POP_BUDGET = 8;
const LANDMARK_KEY = 'landmark:';
const HUGE: ReadonlySet<string> = new Set(['demonLord', 'humanCastle', 'worldTree', 'dwarfHall', 'dragon', 'giantBones']);
const MAX_BOOMS = 10;
/** 합동기의 터짐을 한 프레임에 그리는 수. */
const PULSE_BUDGET = 8;
/** 합동기가 날며 맥박치는 간격(초)과 터져 나갈 때의 고리 색. */
const UNION_BEAT = 0.45;
const UNION_RING = [0xffffff, 0xffe25a, 0xff7a2a];
// 한 프레임에 하는 일의 상한(update에서 다시 채운다). 배속 중 한 프레임에 처치가 몰려도 일의 양은 일정하다.
// 넘친 이벤트는 숫자·파편·번쩍임만 건너뛴다(몬스터 쓰러짐은 MonsterView가 그대로 보여 준다).
const NUMBER_BUDGET = 6;     // 숫자 팝업(캔버스 다시 그리기)
const SHARD_BUDGET = 90;     // 처치 파편 개수
const PROP_DEBRIS_BUDGET = 90;   // 부서진 소품 파편 개수(넘치면 소품은 사라지기만 한다)
/** 초점과 카메라에서 모두 이보다 먼 소품은 파편을 생략한다. */
const PROP_DEBRIS_RANGE = 350;
/** 파편 하나의 크기 상한: 카메라 앞을 막지 않게. */
const MAX_CHUNK = 2.2;
const HOUSE_PIECES: Fragment[] = ['tile', 'tile', 'beam', 'brick', 'beam', 'brick', 'tile', 'brick'];
const BURST_BUDGET = 10;     // 맞음 번쩍임·소멸 흩어짐
const SANCTUARY_SECONDS = 0.8;
const BREACH_SECONDS = 0.7;
/** 땅에 박힌 기술이 튀기는 흙 색. */
const DIRT = [0x7a5a3a, 0x5e4630, 0x9a7a52];
/** 목록에서 빠진 기술의 좌표계를 기억해 두는 개수(이벤트가 늦게 와도 자리를 잡게). */
const MAX_FRAMES = 64;
/** 보여 주기만 하는 기술(동료의 자동 공격)의 크기 배율. */
const SHOW_ONLY_SCALE = 0.5;

/** 넓은 물결로 나는 기술인가(몸 폭이 능력치를 따르고 꼬리 띠가 없다). */
const isWave = (cls: ShotClass): boolean => cls === 'sword' || cls === 'priest';

const SKILL_COLOR: Record<ClassId | ShotClass, number> = { sword: 0x7ad8ff, archer: 0x35ec7c, mage: 0xff7a1a, priest: 0xffe27a, union: 0xfff6e0 };

// ── 짧은 이펙트 조각들 ────────────────────────────────────────────

interface Particle {
  sprite: THREE.Sprite; mat: THREE.SpriteMaterial; life: number; max: number;
  vx: number; vy: number; vz: number; grav: number; s0: number; s1: number; op: number;
  /** 기술과 함께 나아간다 */
  rides: boolean;
  /** 속이 꽉 차서 렌즈 앞에서는 줄여야 하는 불티 */
  solid: boolean;
}
/** 잠깐 커지며 사라지는 덩어리(번쩍임) 또는 땅 위 고리(충격파). */
interface Pop { cluster?: boolean; mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; life: number; max: number; s0: number; s1: number; op: number; }

/** 큰 처치·땅 박힘을 연출 쪽(시간 멈춤·화면 번쩍임)에 알린다. */
export interface ImpactSink {
  hitStop(seconds: number): void;
  flash(amount: number): void;
}

interface Boom { group: THREE.Group; ball: THREE.Mesh; crown: THREE.Mesh; k: THREE.IUniform<number>; flash: THREE.Sprite; light: THREE.Mesh; ring: THREE.Mesh; life: number; radius: number; force: number; wx: number; wy: number; }
/** 폭발 덩어리가 부풀고 흩어지는 시간(초). */
const BOOM_SECONDS = 0.75;
/** 큰 폭발이 겹쳐도 화면을 덮지 않게: 땅 빛의 반지름과 만화 터짐 크기의 상한(m). */
const MAX_LIGHT = 16;
const MAX_FLASH = 7;
/** 땅에 비치는 빛의 반지름(m). */
const LIGHT_RADIUS = 7;

/** 배우가 서 있는 세계 자리(h는 발밑 높이). */
export interface StandSpot { wx: number; wy: number; h: number; }
/** 맞음·처치 이벤트의 monsterId를 몬스터와 그 배우의 세계 자리로. MonsterView가 구현한다(목록을 따로 들고 있지 않는다). */
export interface MonsterLookup { monsterAt(id: number, out: StandSpot): Monster | undefined; }
/** 기술 하나의 발사 좌표계. */
interface Frame { cls: ShotClass; ox: number; oy: number; bearing: number; h0: number; slope: number; }

/** 큰 수는 K·M·B로 줄여 쓴다. */
export function formatNumber(v: number): string {
  const n = Math.max(0, v);
  if (n < 10_000) return String(Math.round(n));
  for (const [size, unit] of [[1e12, 'T'], [1e9, 'B'], [1e6, 'M']] as const) if (n >= size) return `${(n / size).toFixed(1)}${unit}`;
  return `${(n / 1000).toFixed(n < 100_000 ? 1 : 0)}K`;
}

export class Effects {
  /** 실제로 화면에 나타나는 파괴만 알린다. */
  impact?: (kind: import('../audio/director').Impact, wx: number, wy: number) => void;
  /** 합동기의 마지막 폭발을 UnionCinema가 그리는 중: 같은 자리의 보통 폭발을 겹치지 않는다. */
  staged = false;
  /** true면 숫자 팝업(피해·골드)을 띄우지 않는다(배속 중). */
  quiet = false;
  /** 마당에서는 눈앞에서 쓰러진다: 큰 조각이 날아가는 몸과 맞은 자리를 덮지 않게 부스러기만 남긴다 */
  near = false;
  private readonly stage: Stage;
  private readonly camera: CameraRig;
  private readonly world: World | null;
  private readonly visuals = new Map<number, ProjVisual>();
  private readonly spare: Record<ShotClass, ProjVisual[]> = { sword: [], archer: [], mage: [], priest: [], union: [] };
  private readonly particles: Particle[] = [];
  private nextParticle = 0;
  private readonly debris: Debris;
  private readonly numbers: NumberPops;
  private readonly defeats: { sprite: THREE.Sprite; life: number; x: number; y: number }[] = [];
  private defeatBudget = 4;
  /** 한 프레임에 흩어지거나 땅에 부딪히는 몸의 효과 수 */
  private scatterBudget = SCATTER_BUDGET;
  private readonly booms: Boom[] = [];
  private nextBoom = 0;
  private readonly monsters: MonsterLookup | null;
  private launchOrigin: ((cls: ClassId, out: TipSpot) => boolean) | null = null;
  private readonly tipSpot: TipSpot = { wx: 0, wy: 0, h: 0 };
  /** projId → 무기 끝에서 나온 차이(m)와 그때의 d */
  private readonly launchOffsets = new Map<number, { dx: number; dy: number; dh: number; d0: number; t0: number }>();
  /** sim 발사 이벤트로 나온 기술(아직 화면에 안 보인 것): 처음 보일 때 무기 끝에서 시작한다 */
  private readonly launched = new Set<number>();
  /** 이펙트 시계(초, update의 dt 합) */
  private clock = 0;
  readonly strikes: StrikeInk;
  /** 혼자 가득 모아 쏠 때의 발사 순간과 마무리 */
  readonly solo: SoloLaunch;
  private readonly finish: SoloFinish;
  private readonly wake: ImpactWake;
  private readonly rift: GroundRift;
  private trailAt = -1;
  private firstContact = false;
  private tracking = false;
  /** 날아가는 기술을 쫓아가며 보는 화면인가(합동기 포함) */
  private following = false;
  private contactAt = -Infinity;
  accent?: (cls: ShotClass) => void;
  /** projId → 발사 좌표계. sync()에서 채운다(이벤트를 처리할 때 기술이 목록에 없어도 자리를 찾는다). */
  private readonly frames = new Map<number, Frame>();
  /** 마지막으로 본 기술의 방위(처치 파편이 그쪽으로 더 튄다). */
  private lastBearing = 0;
  private readonly spot: StandSpot = { wx: 0, wy: 0, h: 0 };
  private readonly fwd = new THREE.Vector3();
  private numberBudget = NUMBER_BUDGET;
  private shardBudget = SHARD_BUDGET;
  private readonly breaks = new PropBreaks(PROP_DEBRIS_BUDGET);
  private hidePropDebris = false;
  private burstBudget = BURST_BUDGET;
  private pulseBudget = PULSE_BUDGET;
  private swordHalfWidth = 3;
  private priestHalfWidth = 3.5;
  /** 소품을 부수는 기술 폭(m): 검기·빛의 물결은 제 폭, 화살·파이어볼은 setBreakWidths. */
  private archerHalfWidth = 0.5;
  private mageHalfWidth = 0.5;
  private readonly tint = new THREE.Color();
  /** 지금 꼬리를 뿌리는 기술이 수평 발사보다 높은 만큼(m). */
  private trailLift = 0;
  private sanctuaryReach = 0;
  private sanctuaryT = -1;
  private breachT = 0;
  private readonly breach: THREE.Mesh;
  private time = 0;
  /** 몸의 동작 시각(초): 카메라가 폭탄과 등불의 박자를 함께 탄다 */
  get seconds(): number { return this.time; }
  private readonly m4 = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly sv = new THREE.Vector3();
  private readonly color = new THREE.Color();
  // 연출 단계(파괴의 크기·밝기)와 연속 처치
  private spectacle: SpectacleTuning = GAME_DATA.balance.spectacle;
  private tier = 0;
  private chain = new KillChain(GAME_DATA.balance.spectacle.chain);
  /** 지금 단계의 파괴 연출 크기(setSpectacle에서 정한다) */
  private readonly dfx = destructionFx(0, GAME_DATA.balance.spectacle, newDestructionFx());
  private sink: ImpactSink | null = null;
  private readonly blobs: Pop[] = [];
  private readonly rings: Pop[] = [];
  private nextBlob = 0;
  private nextRing = 0;
  private popBudget = POP_BUDGET;
  private readonly blobGeo = new THREE.IcosahedronGeometry(1, 1);
  private readonly ringGeo = new THREE.RingGeometry(0.65, 1, 48).rotateX(-Math.PI / 2);
  private readonly streakGeo = trailGeometry(1, 0.55);
  private readonly lightGeo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  /** 지금 보이는 기술 속도(m/s, 배속 포함): 꼬리 길이 */
  private flightSpeed = 40;
  private relicFx?: RelicFx;
  private streaks?: BounceStreaks;
  /** 화살이 튕겼다(세계 좌표) */
  bounced(x0: number, y0: number, x1: number, y1: number): void { (this.streaks ??= new BounceStreaks(this.stage.origin)).add(x0, y0, x1, y1); }
  clearRelics(): void { this.relicFx?.clear(); }

  /**
   * world를 주면 'sanctuary' 이벤트에 성역 띠를 펼친다.
   * monsters(보통 MonsterView)로 맞음·처치 이벤트의 몬스터 자리를 찾는다. 없으면 그 이펙트는 생략.
   */
  constructor(stage: Stage, camera: CameraRig, world?: World, monsters?: MonsterLookup) {
    this.stage = stage;
    this.strikes = new StrikeInk(stage.origin);
    this.solo = new SoloLaunch(stage);
    this.finish = new SoloFinish(stage);
    this.wake = new ImpactWake(stage.origin);
    this.rift = new GroundRift(stage.origin, CLASS_ORDER.map(spiritDye));
    this.camera = camera;
    this.world = world ?? null;
    this.monsters = monsters ?? null;
    this.numbers = new NumberPops(stage);
    this.debris = new Debris(stage.origin);
    this.debris.lens = (at, size) => this.lensSize(at, size);
    this.debris.onLand = (x,z,size,shape) => {
      if (!this.scatterBudget || this.tier < 1) return;
      this.scatterBudget--;
      for (const side of [-1,1]) this.spawn(x,-z,.14,shape === 'bough' ? 0xb3bc6a : 0xd2b68e, {
        vx: side * size * 1.8, vy: .68, vz: side*.6, grav: .4, additive: false,
        s0: .26*size, s1: .71*size, life: .35, op: .65, shape: 'puff',
      });
    };
    // 습격 돌파: 카메라 바로 앞을 덮는 붉은 판
    this.breach = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshBasicMaterial({
      color: 0xff1a1a, transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false,
    }));
    this.breach.position.z = -0.5;
    this.breach.renderOrder = 1000;
    this.breach.visible = false;
    stage.camera.add(this.breach);
    this.warmUp();
  }

  /** 로딩하는 동안 유물 효과까지 만들어 둔다. */
  prepare(): void { this.relics.prepare(); }
  /** 유물 효과가 스친 자리와, 지금 얼어 있는 몬스터들 */
  onStain?: RelicFx['onStain'];
  iced?: RelicFx['iced'];
  private get relics(): RelicFx {
    if (!this.relicFx) {
      this.relicFx = new RelicFx(this.stage);
      this.relicFx.onStain = (wx, wy, r, dye) => this.onStain?.(wx, wy, r, dye);
      this.relicFx.iced = () => this.iced?.() ?? [];
    }
    return this.relicFx;
  }

  /**
   * 렌즈 앞의 알갱이와 파편을 그릴 크기(m). at은 stage.origin 안의 자리.
   * 가장자리로 스치는 것은 그대로 두고, 가운데를 가리거나 렌즈를 삼키는 것만 줄인다.
   */
  private lensSize(at: THREE.Vector3, size: number): number {
    const cam = this.stage.camera, o = this.stage.origin.position, e = cam?.matrixWorld?.elements;
    if (!e) return size;
    const x = at.x + o.x - cam.position.x, y = at.y + o.y - cam.position.y, z = at.z + o.z - cam.position.z, far = Math.hypot(x, y, z);
    if (far > 3.2 * size) return size;
    const step = THREE.MathUtils.smoothstep, depth = -(x * e[8] + y * e[9] + z * e[10]);
    const off = (Math.hypot(x * e[0] + y * e[1] + z * e[2], x * e[4] + y * e[5] + z * e[6]) - .4 * size) / Math.max(.1, depth) / Math.tan(cam.fov * Math.PI / 360);
    return size * Math.max(step(far, 1.8 * size, 3.2 * size), step(off, .35, .75)) * step(far, .5 * size, .8 * size);
  }

  /** 풀과 텍스처를 만든다. 셰이더는 리허설 때 실제 잉크 그림판에 맞춰 컴파일한다. */
  private warmUp(): void {
    for (const cls of ['sword', 'archer', 'mage', 'priest', 'union'] as const) {
      const v = MAKERS[cls]();
      this.ensureStreak(v);
      this.stage.origin.add(v.group);
      this.spare[cls].push(v);
      // 합동기 조합마다의 몸도 미리 만든다
      if (cls === 'union') for (const u of GAME_DATA.unions) setUnionBody(v, u.id);
    }
    this.spawn(0, -1000, -50, 0xffffff, { vx: 0, vy: 0, vz: 0, life: 0.01, s0: 0, s1: 0, grav: 0, additive: false });
    this.numbers.pop('0', 0, -1000, -50, '#fff', '#000');
    this.boom(0, -1000, 0.01, false);
    // 번쩍임·고리 풀을 미리 다 채워 판 도중에 새로 만들지 않는다
    for (let i = 0; i < MAX_POPS; i++) {
      this.blob(0, -1000, -50, 0.01, 0.01, 0.01);
      this.ring(0, -1000, -50, 0.01, 0.01, 0.01, 0xffffff);
    }
    const hidden: THREE.Object3D[] = [this.breach, ...this.solo.parts, ...this.finish.parts];
    for (const list of Object.values(this.spare)) for (const v of list) hidden.push(v.group, v.light!);
    for (const shape of ['puff', 'star', 'burst', 'flare', 'ember', 'shock', 'impact', 'popStar', 'defeat'] as const) this.stage.renderer.initTexture(shapeTexture(shape));
    this.numbers.update(1);   // 준비용 숫자는 남쪽을 보는 카메라에도 보이지 않게 바로 거둔다
    for (const o of hidden) o.visible = false;
  }

  /** 속도감 꼬리를 모양에 붙인다(한 번만). */
  private ensureStreak(v: ProjVisual): void {
    if (v.streak) return;
    v.streak = v.cls === 'union'
      ? makeWake({ hot: 0xfffce4, warm: 0xffdb56, deep: 0xff7316, ink: 0x341738 }, 2.2, 1)
      : new THREE.Mesh(this.streakGeo, new THREE.MeshBasicMaterial({
        color: SKILL_COLOR[v.cls], vertexColors: true, transparent: true, depthWrite: false, fog: false,
        blending: THREE.AdditiveBlending, side: THREE.DoubleSide, opacity: 0.45,
      }));
    v.streak.position.y = isWave(v.cls) ? 0.9 : 0;
    v.streak.frustumCulled = false;
    v.group.add(v.streak);
    v.light = this.groundGlow(SKILL_COLOR[v.cls]);
    this.stage.origin.add(v.light);
  }

  /** 땅에 비치는 둥근 빛(반지름 1). */
  private groundGlow(color: number): THREE.Mesh {
    const m = new THREE.Mesh(this.lightGeo, new THREE.MeshBasicMaterial({
      map: glowTexture(), color, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
    }));
    m.renderOrder = -1;
    return m;
  }

  /** 연출 단계(0..4)와 수치, 큰 처치를 알릴 곳. */
  setSpectacle(t: SpectacleTuning, tier: number, sink: ImpactSink | null): void {
    if (t !== this.spectacle) this.chain = new KillChain(t.chain);
    this.spectacle = t;
    this.tier = Math.max(0, Math.min(MAX_TIER, tier));
    this.sink = sink;
    destructionFx(this.tier, t, this.dfx);
  }

  /** 연속 처치 세기 0..1(화면 가장자리 맥동용). */
  get chainLevel(): number { return this.chain.level; }

  /**
   * 기술이 나갈 때 그 직업 무기 끝 자리를 알려 주는 함수(Party.weaponTip). 있으면 sim 발사 이벤트로 나온 기술은
   * 처음 보이는 프레임에 무기 끝에서 나와(빨리 감기로 이미 멀리 가 있어도) 그 뒤 LAUNCH_BLEND m와 LAUNCH_SECONDS초 중
   * 긴 쪽에 걸쳐 sim 자리로 모인다. 화면만: 맞음·부수기는 sim 자리 그대로.
   */
  setLaunchOrigin(fn: ((cls: ClassId, out: TipSpot) => boolean) | null): void {
    this.launchOrigin = fn;
  }

  /** 지금 기술이 화면에서 나는 빠르기(m/s, 배속 포함). */
  setFlightSpeed(speed: number): void {
    this.flightSpeed = Number.isFinite(speed) ? Math.max(0, speed) : 0;
  }

  /** 검기 폭(능력치 sword.halfWidth). */
  setSwordHalfWidth(halfWidth: number): void {
    this.swordHalfWidth = halfWidth;
  }

  /** 빛의 물결 폭(능력치 priest.halfWidth). */
  setPriestHalfWidth(m: number): void {
    this.priestHalfWidth = m;
  }

  private readonly growth: Record<ClassId, ShotGrowth> = { sword: SEED, archer: SEED, mage: SEED, priest: SEED };

  /** 지금 능력치와 노드에서 기술마다 자란 만큼을 정한다. */
  setGrowth(stats: PartyStats, base: ClassesData, levels: Record<string, number>): void {
    for (const cls of CLASS_ORDER) this.growth[cls] = shotGrowth(cls, stats, base, levels);
  }

  growthOf(cls: ShotClass): ShotGrowth { return cls === 'union' ? SEED : this.growth[cls]; }
  /** 타격·잔해·흔들림의 세기 0..1: 노드가 없을 때 가볍게 시작해 찍을수록 거세진다. */
  zeal(cls: ShotClass): number { return cls === 'union' ? 1 : zealOf(cls, this.growth[cls], this.soloBeast === cls ? (this.spiritLevels?.[cls] ?? 1) / 5 : 0); }

  private might: Record<ClassId, number> = { sword: 1, archer: 1, mage: 1, priest: 1 };

  /** 힘 업그레이드만큼 기술을 크게 보인다. */
  setMight(s: Pick<PartyStats, ClassId>, base: Pick<ClassesData, ClassId>): void {
    for (const c of CLASS_ORDER) this.might[c] = mightOf(s[c].power, base[c].power);
  }

  /** 날아가는 기술의 남은 힘(1..0): 다해 갈수록 잔광이 약해진다. */
  life: (p: Projectile) => number = () => 1;

  /** 물결(검기·빛의 물결)의 반폭. */
  private waveHalfWidth(cls: ShotClass): number {
    return cls === 'priest' ? this.priestHalfWidth : this.swordHalfWidth;
  }

  /** 화살·파이어볼이 소품을 부수는 폭(능력치 archer·mage.halfWidth). */
  setBreakWidths(archer: number, mage: number): void {
    this.archerHalfWidth = archer;
    this.mageHalfWidth = mage;
  }

  /** 추적 공격의 첫 접촉에만 한 박자를 준다. 연쇄 타격은 흐름을 끊지 않는다. */
  private contact(cls: ShotClass, x: number, y: number, h: number, radius: number, heavy = false, critical = false, bearing = this.lastBearing): void {
    const zeal = this.zeal(cls);
    const first = this.firstContact && !this.quiet;
    const scale = first || heavy ? 1 : .77;
    const visible = this.strikes.emit(cls, x, y, h, radius * (.55 + .45 * zeal) * scale, critical ? 'critical' : 'hit', bearing);
    if (first || (visible && (heavy || critical || cls === 'mage'))) {
      this.wake.impact(cls, x, y, h, (first ? 1.65 : .9) * (.4 + .6 * zeal), bearing);
    }
    // 관통 중 다시 무리를 치면 합류한 신수의 전광이 짧게 맥동한다. 추가 멈춤이나 진동은 없다.
    if (visible && this.soloBeast === cls && this.clock - this.contactAt >= .52) this.contactAt = this.clock;
    if (!this.firstContact || this.quiet || cls === 'union') return;
    this.firstContact = false;
    this.contactAt = this.clock;
    if (cls === 'priest') this.stage.combatLight.strike(this.stage.origin, x, y, h, cls);
    this.accent?.(cls);
    // 큰 적의 처치 멈춤은 kill에서 처리한다.
    if (!heavy) {
      this.sink?.hitStop(this.dfx.hitStop * .8);
      this.camera.shake(this.dfx.shake * .62 * (.4 + .6 * zeal));
    }
  }

  onEvent(e: SimEvent, projectiles: Projectile[], raid = false): void {
    if (e.type === 'launch') { if (this.launched.size > 64) this.launched.clear(); this.launched.add(e.projId); return; }
    switch (e.type) {
      case 'sweep': {
        if (e.cls === 'mage') this.ring(e.wx, e.wy, .3, 3, 65, .52, 0xff9026);
        for (const { wx, wy } of e.targets) {
          const span = Math.hypot(wx - e.wx, wy - e.wy);
          const size = Math.min(18, 3 + span * .07);
          if (e.cls === 'archer') {
            this.relics.emit({
              type: 'relic', kind: 'arc', wx: e.wx, wy: e.wy, tx: wx, ty: wy, radius: SWEEP_ARC,
            });
          } else if (e.cls === 'mage') {
            this.spawn(wx, wy, 1, 0xff7021, { vx: 0, vy: size * 1.8, vz: 0, grav: 0,
              s0: size, s1: size * 1.8, life: .34, additive: false, shape: 'burst' });
          }
          this.strikes.emit(e.cls, wx, wy, 1, size * (e.cls === 'sword' ? 1.8 : 1));
        }
        return;
      }
      case 'relic':
        this.relics.emit(e);
        return;
      case 'hit': {
        const showNumber = !this.quiet && this.numberBudget > 0;
        if (this.burstBudget <= 0 && !showNumber) return;
        const m = this.monsters?.monsterAt(e.monsterId, this.spot);
        if (!m) return;
        const p = projectiles.find((x) => x.id === e.projId);
        const y = this.spot.h + monsterMidY(m);
        let wx = this.spot.wx, wy = this.spot.wy;
        if (m.blocksRoad && p) {
          // 길을 막는 몬스터(문지기·결계)는 기술이 지나는 자리에서 맞는다
          const w = toWorld(m.d, p.x, p.ox, p.oy, p.bearing);
          wx = w.wx; wy = w.wy;
        }
        this.impact?.('hit', wx, wy);
        if (this.burstBudget > 0) {
          this.burstBudget--;
          const k = this.destructionScale();
          // 일반 적은 연쇄 처치 배율이 커져도 피격선이 옆 적까지 덮지 않게 한다.
          const flash = m.blocksRoad || m.boss ? k : Math.min(1.36, k);
          const cls = p?.cls ?? this.frames.get(e.projId)?.cls;
          const tint = this.visuals.get(e.projId)?.fusion?.trailColor ?? (cls ? SKILL_COLOR[cls] : 0xffffff);
          if (cls) this.contact(cls, wx, wy, y, (1.65 + Math.min(m.radius, 4)) * flash,
            !m.alive && (m.blocksRoad || m.boss || m.radius >= this.spectacle.hitStop.bigRadius), e.critical, p?.bearing ?? this.frames.get(e.projId)?.bearing);
          this.burst(wx, wy, y, 3 + this.tier, tint, {
            speed: 6.8 * flash, size: .24 * flash, life: .28,
          });
          if (m.blocksRoad && this.dfx.ring > 0) {
            // 결계·문지기를 때리면 화면이 울린다(단계 1부터)
            this.camera.shake(this.dfx.shake * 0.4);
            this.ring(wx, wy, 0.3, 2, 6 * k * this.dfx.ring, 0.35, tint);
          }
        }
        if (showNumber && (m.floor === undefined || e.damage > 0)) {   // 자는 용을 깨운 공격은 피해가 없다
          this.numberBudget--;
          // 처치 표식은 머리 위로, 마지막 피해 숫자는 몸 쪽에 두어 세로 화면에서도 분리한다.
          const lethal = !m.alive && !m.boss && !m.blocksRoad && !m.key.startsWith(LANDMARK_KEY);
          this.numbers.pop(formatNumber(e.damage), wx, wy, lethal ? y - .35 : y + .9, '#ffffff', '#3a1020');
        }
        return;
      }
      case 'kill': {
        this.chain.kill();
        const m = this.monsters?.monsterAt(e.monsterId, this.spot);
        if (!m || m.type === 'barrier') return;
        const sp = this.spectacle;
        const big = m.radius >= sp.hitStop.bigRadius || m.blocksRoad || HUGE.has(m.type) || m.key.startsWith(LANDMARK_KEY);
        this.impact?.(big || m.boss ? 'boss' : 'pop', this.spot.wx, this.spot.wy);
        const d = this.dfx;
        if (big) {
          const boss = m.blocksRoad || HUGE.has(m.type) || m.key.startsWith(LANDMARK_KEY);
          // 큰 처치: 잠깐 멈추고(빨리 감기 중에는 멈추지 않는다; 상한은 HitStop이 지킨다) 화면이 울린다. 단계 0은 모두 0
          if (!this.quiet && !this.rushing()) this.sink?.hitStop(boss ? d.bossHitStop : d.hitStop);
          // 신수가 뛰어드는 순간을 흰 화면이 덮지 않게 한다
          this.sink?.flash(d.flash * (boss ? 1 : 0.55) * (this.awaiting() ? .2 : 1));
          this.camera.shake(d.shake * (boss ? 1.5 : 1));
        }
        if (this.shardBudget <= 0 && this.popBudget <= 0) return;
        const { wx, wy } = this.spot;
        const y = this.spot.h + monsterMidY(m);
        const size = Math.min(m.radius, 4);
        const k = this.destructionScale();
        const col = actorColor(m.type);
        if (this.popBudget > 0 && d.blob > 0) {
          this.popBudget--;
          // 터지기 직전의 흰 번쩍임과 발밑 충격파, 흙먼지(단계 1부터)
          const flashScale = big ? k : Math.min(1.12, k);
          this.blob(wx, wy, y, (0.5 + size * 0.9) * flashScale, (0.9 + size * 1.5) * flashScale,
            sp.destruction.flashSeconds + (big ? 0.04 : 0.01) * this.tier, d.blob * (big ? 0.62 : 0.32));
          const rk = d.ring * (1 + this.chain.level * 0.6 * d.chain);
          this.ring(wx, wy, 0.15, size * 0.8, (3 + size * 3.5) * rk, 0.45, col, !big);
          for (let i = 0; i < d.dust; i++) {
            const a = Math.random() * Math.PI * 2, s = 1 + Math.random() * 2;
            this.spawn(wx, wy, 0.4, 0x9a8a72, {
              vx: Math.cos(a) * s, vy: 0.6 + Math.random(), vz: Math.sin(a) * s,
              life: 0.8, s0: 0.7 * k, s1: 1.7 * k, grav: 0.3, additive: false, op: 0.9, shape: 'puff',
            });
          }
        }
        // 보통 몬스터는 날아가는 몸이 주인공이다: 조각은 몸을 가리지 않을 만큼만
        const n = Math.min(this.shardBudget, Math.round((big ? 5 + size * 4 : 2 + size * 2) * (1 + 0.3 * this.tier)));
        this.shardBudget -= n;
        for (let i = 0; i < n; i++) {
          if (big || i % 3 === 2) {
            this.shard(wx, wy, y, col, size, k);
          } else {
            // 일반 몬스터는 튕겨 나가는 몸 주위로 별이 흩어진다.
            const a = i * 2.4, speed = 3 + Math.random() * 3;
            this.spawn(wx, wy, y, i % 2 ? 0xffdf4a : col, {
              vx: Math.cos(a) * speed, vy: 3 + Math.random() * 4, vz: Math.sin(a) * speed,
              life: 0.57 + Math.random() * 0.23, s0: Math.min(1, (0.62 + size * 0.3) * k),
              s1: 0.04, grav: 12, additive: false, shape: i % 3 ? 'ember' : 'popStar',
            });
          }
        }
        return;
      }
      case 'explode': {
        const f = this.frameOf(e.projId, projectiles);
        if (!f) return;
        const w = toWorld(e.d, e.x, f.ox, f.oy, f.bearing);
        this.lastBearing = f.bearing;
        const union = projectiles.find((x) => x.id === e.projId)?.union;
        // 습격의 연쇄 화염은 RaidCombat이 폭발·소리를 모아 그린다. 소품 파괴 판정은 유지한다.
        if (raid && f.cls === 'mage') {
          const h = Math.max(0, projectileHeight(f, e.d) - e.radius);
          this.world?.breakProps(w.wx, w.wy, w.wx, w.wy, e.radius, this.onPropBreak, h, h);
          return;
        }
        this.impact?.(e.pulse ? 'pulse' : 'blast', w.wx, w.wy);
        if (union && e.pulse) {
          const p = projectiles.find((x) => x.id === e.projId)!;
          const from = toWorld(p.d, p.x, f.ox, f.oy, f.bearing);
          this.unionPulse(union.id, w.wx, w.wy, e.radius, from, f.bearing);
          this.world?.breakProps(w.wx, w.wy, w.wx, w.wy, e.radius, this.onPropBreak, 0, 0);
          return;
        }
        if (f.cls === 'mage') this.contact('mage', w.wx, w.wy, Math.max(1.35, projectileHeight(f, e.d)),
          Math.min(8, 2.3 + e.radius * .84), false, false, f.bearing);
        if (union && !this.staged) this.unionBlast(w.wx, w.wy, e.radius, unionColors(union.members));
        if (!this.staged) this.boom(w.wx, w.wy, e.radius, true, union ? 1 : this.zeal(f.cls));
        if (!this.staged && this.popBudget > 0 && this.dfx.ring > 0) {
          this.popBudget--;
          this.ring(w.wx, w.wy, 0.12, e.radius * 0.5, e.radius * 2.2 * this.dfx.ring, 0.5, 0xffb040);
        }
        // 높이 터진 폭발은 반지름만큼 아래까지의 소품만 부순다(기술이 목록에서 빠졌어도 기억해 둔 탄도로)
        const h = Math.max(0, projectileHeight(f, e.d) - e.radius);
        this.world?.breakProps(w.wx, w.wy, w.wx, w.wy, e.radius, this.onPropBreak, h, h);
        return;
      }
      case 'projEnd': {
        if (e.reason === 'sky') return;            // 하늘로 날아간 기술은 멀리 사라질 뿐
        if (this.burstBudget <= 0) return;
        const f = this.frameOf(e.projId, projectiles);
        if (!f) return;
        this.burstBudget--;
        const p = projectiles.find((x) => x.id === e.projId);
        const col = this.visuals.get(e.projId)?.fusion?.trailColor ?? (p ? SKILL_COLOR[p.cls] : 0xffffff);
        const w = toWorld(e.d, e.x, f.ox, f.oy, f.bearing);
        if (e.reason === 'terrain') {
          this.ring(w.wx, w.wy, .18, .35, 2.6, .23, col);
          this.burst(w.wx, w.wy, 1.2, 12, col, { speed: 6, life: .28, size: .38 });
          return;
        }
        if (e.reason === 'ground') {
          this.dirt(w.wx, w.wy, col);
          if (this.dfx.ring > 0) this.ring(w.wx, w.wy, 0.1, 0.5, 5 * this.destructionScale() * this.dfx.ring, 0.45, col);
          this.sink?.flash(this.dfx.flash * 0.35);
          return;
        }
        const y = p ? Math.max(0.3, projectileHeight(p, e.d)) : 1.0;
        this.burst(w.wx, w.wy, y, 16, col, { speed: 4, life: 0.6, size: 0.5 });
        return;
      }
      case 'sanctuary':
        this.sanctuaryReach = e.reach;
        this.sanctuaryT = 0;
        this.world?.setSanctuary(e.reach, 0);
        return;
      case 'raidBreach':
        this.breachT = BREACH_SECONDS;
        return;
      default:
        return;
    }
  }

  /** 따라가는 기술을 물리 틱 사이에도 이어 그리는 거리(m). 그리는 자리에만 쓰고 판정에는 쓰지 않는다. */
  ahead = 0;

  /** 마당의 미리보기는 소품을 부수지 않는다. 추적 중에만 수평 비행 높이를 보정한다. */
  sync(projectiles: Projectile[], mode: 'normal' | 'yard' | 'follow' | 'raid' = 'normal'): void {
    const showOnly = mode === 'yard', raid = mode === 'raid';
    if (showOnly && this.strikes.dragon) this.dyeArrow(false);
    this.following = mode === 'follow';
    this.tracking = this.following && !projectiles.some(p => p.union);
    lensClear.value = this.following && !this.tracking ? 1 : 0;
    let focused = false;
    const view = showOnly ? 1 : viewScale(this.flightSpeed);
    const seen = new Set<number>();
    for (const p of projectiles) {
      this.remember(p);
      // 유물로 생긴 추가 판정도 전광의 화면 위치와 별도로 지형 충돌을 처리한다.
      if (!showOnly && p.visualId !== undefined && this.world) this.trackSegment(p);
      if (!p.alive) {
        // 이번 프레임에 끝난 기술: 지난 자리에서 끝난 자리까지 마지막 구간의 소품도 부순다(모양은 아래에서 거둔다)
        const dead = this.visuals.get(p.id);
        if (!showOnly && p.visualId === undefined && dead && (p.d > dead.lastD || (p.d === dead.lastD && p.x !== dead.lastX))) {
          this.breakSegment(p, dead.lastD, dead.lastX);
          dead.lastD = p.d; dead.lastX = p.x;
        }
        continue;
      }
      // 한 번의 발도·사격에 한 몸체만 표시한다. 선두가 소진되면 후속 판정이 이어받는다.
      const visualId = p.visualId ?? p.id;
      if (p.visualId !== undefined && seen.has(visualId)) continue;
      seen.add(visualId);
      let v = this.visuals.get(visualId);
      if (v && p.visualId !== undefined && p.d < v.lastD) continue;
      const yardScale = p.cls === 'sword' ? 1 : SHOW_ONLY_SCALE;   // 검기는 베는 폭 그대로
      const size = (showOnly ? yardScale : 1) * (p.giant ?? 1) * (p.swing ?? 1);
      this.lastBearing = p.bearing;
      if (!v) {
        v = this.spare[p.cls].pop() ?? MAKERS[p.cls]();
        if (!v.group.parent) this.stage.origin.add(v.group);
        v.group.visible = true;
        v.lastD = v.from = p.d; v.lastX = p.x; v.life = 1; v.powerAt = this.clock;
        v.yaw = 0; v.lastLane = p.x;
        this.visuals.set(visualId, v);
        v.group.scale.setScalar(size);
        if (p.cls === 'archer') setArrowWidth(v, p.width ?? this.archerHalfWidth);
        if (p.union) {
          if (v.beamTail) v.beamTail.value = 1;
          setUnionArms(v, p.union.members);
          setUnionBody(v, p.union.id);
          const open = p.extra ? [] : p.union.members.filter((c) => this.beastsOpen.includes(c));
          v.beasts?.setMembers(p.union.members, open, this.spiritLevels);
          v.age = this.showEntrance && open.length > 0 && v.beasts?.ready ? 0 : Infinity;
          v.beastList = open;
          v.burst = false;
          v.beatIn = 0;
        }
        // 습격은 여럿이 한꺼번에 쏘므로 고유 모양 없이, 유물로 덧붙은 기술은 처음 모양으로
        const g = this.growthOf(p.cls);
        setGrowth(v, p.extra ? SEED : mode === 'raid' ? { ...g, stage: 0 } : g);
        this.ensureStreak(v);
        if (p.cls !== 'union' && mode === 'follow' && !p.extra && p.cls === this.soloBeast) {
          v.fusion ??= new SpiritFusion(p.cls, v);
          v.fusion.launch(this.spiritLevels);
        }
        bindEnergy(v);
        this.launchOffsets.delete(visualId);
        const fresh = this.launched.delete(p.id);
        // 합동기는 파티 한가운데(발사 지점)에서 나간다: 한 사람의 무기 끝에 붙이지 않는다
        if (this.launchOrigin && fresh && p.cls !== 'union' && this.launchOrigin(p.cls, this.tipSpot)) {
          const w0 = toWorld(p.d, p.x, p.ox, p.oy, p.bearing);
          const y0 = v.height + projectileHeight(p, p.d) - p.h0;
          if (!p.extra && p.cls === 'priest') this.strikes.emit(p.cls, this.tipSpot.wx, this.tipSpot.wy, this.tipSpot.h,
            showOnly ? 1.32 : 2.05, 'fire');
          this.launchOffsets.set(visualId, { dx: this.tipSpot.wx - w0.wx, dy: this.tipSpot.wy - w0.wy, dh: this.tipSpot.h - y0, d0: p.d, t0: this.clock });
        }
      }
      // 멀리서 쫓는 동안 작은 기술(화살·불덩이)은 커 보이게
      const drawn = this.tracking && this.ahead > 0 ? (p.endReason ? Math.max(p.d, Math.min(p.endD, p.d + this.ahead)) : p.d + this.ahead) : p.d;
      const energy = flightEnergy(v, showOnly ? 1 : this.life(p), this.clock);
      const glow = 0.18 + 0.82 * energy;
      const might = p.cls === 'union' || showOnly ? 1 : this.might[p.cls];
      if (p.cls === 'archer' || p.cls === 'mage') {
        // 시야가 멀어질 때 카메라 보정·공격력·폭 강화가 서로 곱해져 화면을 덮지 않게 한다.
        const heat = p.cls === 'mage' ? 1 + .42 * (might - 1) * (view - 1) / 1.4 : 1;
        // 불덩이는 몸이 곧 범위의 인상이다: 노드로 넓어지고 세질수록 덩치가 자란다
        const bulk = p.cls === 'mage' && v.grew ? (showOnly ? 1 : .72 + .28 * zealOf('mage', v.grew)) * (1 + .45 * v.grew.reach + .2 * v.grew.force) : 1;
        // 마당에서 쏜 화살은 등 바로 앞에서 출발하므로 작게 나가 멀어지며 제 크기가 된다
        const near = p.cls === 'archer' && !this.tracking && !raid ? .25 + .75 * THREE.MathUtils.smoothstep(p.d - (v.from ?? 0), 0, 9) : 1;
        const scale = size * Math.sqrt(view * might) * heat * bulk * near;
        v.group.scale.setScalar(scale);
      }
      if (p.cls === 'union') {
        v.grown! += ((p.grown ?? 0) - v.grown!) * 0.15;
        // 거대화 유물과 추적 확대가 겹쳐도 네 신수와 진행 방향이 화면에 남게 한다.
        const follow = v.body && v.beastList?.length
          ? THREE.MathUtils.smoothstep((v.age ?? Infinity) - beastSeconds(), 0, .28) : 1;
        // 고유한 몸은 카메라가 멀어지는 만큼 더 키워 들판 한가운데에서도 작아 보이지 않는다.
        const scale = (v.body || showOnly ? size : Math.sqrt(size)) * (1 + (view - 1) * follow) ** (v.body ? .74 : .5);
        v.group.scale.setScalar(scale * (1 + v.grown!));
      }
      if (isWave(p.cls)) setWaveScale(v, p.width ?? this.waveHalfWidth(p.cls), size, view, might);
      // 카메라가 아직 무기 바로 뒤에 있을 때 최대 크기의 광원이 렌즈를 덮지 않도록 한다.
      if (this.tracking && (p.cls === 'sword' || p.cls === 'mage' || p.cls === 'archer')) {
        // 화살은 첫 프레임에 이미 멀리 가 있으므로 활에서 떠난 거리로 잰다
        // 작을 때는 곧바로 제 크기가 되고, 크게 자랄수록 멀어지며 천천히 펼쳐진다
        const zeal = this.zeal(p.cls), spread = THREE.MathUtils.smoothstep(p.cls === 'archer' ? drawn - (v.from ?? 0) : drawn, 0, THREE.MathUtils.lerp(8, p.cls === 'sword' ? 24 : 18, zeal) * view);
        v.group.scale.multiplyScalar(THREE.MathUtils.lerp(THREE.MathUtils.lerp(.4, .14, zeal), 1, spread));
      } else if (p.cls === 'sword' && !raid) {
        openWave(v, p.d - (v.from ?? 0));
      }
      // 신수가 합쳐진 공격은 더 크고 화려하다. 검기의 폭은 베는 폭에서 크게 벗어나지 않게 조금만 넓힌다
      const swell = v.fusion?.swell ?? 1;
      if (swell !== 1) { v.group.scale.multiplyScalar(swell); if (p.cls === 'sword') v.group.scale.x *= (1 + .3 * (swell - 1)) / swell; }
      if (v.current) {
        v.current.scale.y = 1;
        v.current.visible = !p.extra && p.d > .45;
        // 가까운 거리에서 등 뒤까지 역류하지 않게 꼬리를 나아간 거리에 맞춘다.
        v.current.scale.z = Math.min(1, p.d / (9 * v.group.scale.z));
      }
      // 속도감: 빠르고 단계가 높을수록 길게 늘어나는 꼬리(검기는 몸이 넓어 이미 x로 커져 있다)
      const stretch = this.streakLength() * (0.42 + 0.58 * energy);
      if (v.streak!.material instanceof THREE.MeshBasicMaterial) v.streak!.material.opacity = 0.45 * glow;
      if (v.cls === 'archer') (v.anim[0] as THREE.Sprite).material.opacity = .34 * glow;
      if (v.cls === 'mage') {
        (v.anim[1] as THREE.Sprite).material.opacity = .22 * glow;
        (v.anim[2] as THREE.Sprite).material.opacity = .5 * glow;
      }
      // 검기는 넓은 몸 자체가 잔상을 끌고 가므로 꼬리를 달지 않는다(넓은 띠가 흰 판처럼 보인다)
      v.streak!.visible = this.tier >= 1 && p.cls === 'union' && !v.body && stretch > 0.5;
      v.streak!.scale.set(v.cls === 'union' && !v.body ? SQUAD_BEAM_WIDTH : 1, 1, stretch);
      const w = toWorld(drawn, p.x, p.ox, p.oy, p.bearing);
      const h = projectileHeight(p, drawn);
      if (!showOnly && p.visualId === undefined && (p.d !== v.lastD || p.x !== v.lastX)) this.breakSegment(p, v.lastD, v.lastX);
      // 시각 보정만 본체·잔광·바닥광에 공유한다. 조준 탄도와 피격·지형 판정에는 쓰지 않는다.
      const lift = mode === 'follow' && p.slope === 0 ? flightLift(v, drawn, view) : 0;
      this.trailLift = h - p.h0 + lift;
      let ox = 0, oy = 0, oh = 0;
      const off = this.launchOffsets.get(visualId);
      if (off) {
        const u = launchBlend(drawn - off.d0, this.clock - off.t0);
        const k = 1 - u * u * (3 - 2 * u);
        if (k <= 0) this.launchOffsets.delete(visualId);
        ox = off.dx * k; oy = off.dy * k; oh = off.dh * k;
      }
      const path = p.x;
      const advance = Math.max(0, p.d - v.lastD);
      if (p.cls === 'archer') {
        setArrowGlow(v);
        // 마당에서는 바로 등 뒤에서 낮게 보므로 몸이 보이도록 촉을 살짝 든다
        v.anim[1].rotation.x = this.tracking || raid ? 0 : .3;
      }
      this.stage.place(v.group, w.wx + ox, w.wy + oy, Math.max(0, v.height + this.trailLift + oh), p.bearing + (v.yaw ?? 0));
      if (this.tracking && !focused) {
        // 신수를 기다리는 화살은 둘레도 물들이지 않는다: 초록 빛이 청룡의 파랑을 덮는다
        const calm = v.fusion?.calm ?? 0, radius = p.cls === 'sword' ? Math.max(4, v.group.scale.x) : (p.cls === 'archer' ? 5 : 3.4) * v.group.scale.x;
        this.stage.combatLight.track(this.stage.origin, v.group, p.cls, radius, v.fusion?.trailColor, 1 - .45 * calm);
        if (this.clock - this.trailAt >= .024 && p.d > 2 && energy > .15 && !p.extra && !this.solo.active) {
          const width = p.cls === 'sword' ? v.group.scale.x : v.group.scale.x * 1.3;
          this.wake.trail(p.cls, v.group.position, p.bearing, width, v.fusion?.trailColor, this.zeal(p.cls) * (1 - .8 * calm));
          this.trailAt = this.clock;
        }
        focused = true;
      }
      if (p.extra === 'moon' || p.extra === 'echo' || p.giant) this.relicFx?.trail(p, v.group.position);
      // 꺾는 쪽으로 몸을 틀고 기울인다
      if (p.cls !== 'archer') {
        const lean = advance > 1e-6 && p.cls !== 'mage' ? Math.atan2(path - (v.lastLane ?? path), advance) : 0;
        v.yaw = THREE.MathUtils.lerp(v.yaw ?? 0, THREE.MathUtils.clamp(lean * 1.5, -.5, .5), .2);
      }
      v.lastLane = path;
      v.group.rotation.z = v.cls === 'sword' || v.cls === 'archer' ? 0 : -(v.yaw ?? 0) * 1.3;
      const lit = groundLight(h + lift), lm = v.light!;
      lm.visible = lit.strength > 0.01;
      simToWorld(w.wx + ox, w.wy + oy, lm.position, 0.15);
      const lr = LIGHT_RADIUS * size * lit.size;
      lm.scale.set(isWave(p.cls) ? lr + (p.width ?? this.waveHalfWidth(p.cls)) : lr, 1, lr);
      lm.rotation.y = -p.bearing;
      (lm.material as THREE.MeshBasicMaterial).opacity = (p.extra ? .09 : p.cls === 'union' || isWave(p.cls) ? .2 : .34) * lit.strength * glow;
      v.group.rotation.order = 'YXZ';
      v.group.rotation.x = Math.atan(p.slope);
      if (v.cls !== 'archer' && (energy === 1 || Math.random() < glow)) this.trail(v, p);
      v.wx = w.wx; v.wy = w.wy; v.bearing = p.bearing;
      // 추적 중에는 본체의 잔류 먼지만 그린다.
      if (!this.tracking && !p.extra && h + lift < 3.5 && p.d > v.lastD) {
        if (v.cls === 'sword') {
          if (Math.random() < Math.min(.55, (p.d - v.lastD) * .33) / (1 + lift)) this.groundKick(w.wx, w.wy, p.bearing, v.group.scale.x);
        } else if (this.tier >= 1 && Math.random() < 0.35 + 0.15 * this.tier) this.groundKick(w.wx + ox, w.wy + oy, p.bearing);
      }
      v.lastD = p.d; v.lastX = p.x;
    }
    for (const [id, v] of this.visuals) {
      if (seen.has(id)) continue;
      this.launchOffsets.delete(id);
      v.group.visible = false;
      v.light!.visible = false;
      v.fusion?.reset();
      this.spare[v.cls].push(v);
      this.visuals.delete(id);
    }
  }

  /** 느린 질주 중에는 물리 틱 사이에도 신수와 카메라를 같은 위치로 전진시킨다. */
  squadFocus(p: Projectile, ahead: number): { wx: number; wy: number; h: number } {
    const d = p.endReason ? Math.min(p.endD, p.d + ahead) : p.d + ahead;
    const x = THREE.MathUtils.clamp(p.x + (p.steer ?? 0) * (d - p.d), -GAME_DATA.balance.steer.limit, GAME_DATA.balance.steer.limit);
    const w = toWorld(d, x, p.ox, p.oy, p.bearing);
    const v = this.visuals.get(p.id);
    if (v) {
      v.group.position.set(w.wx, v.group.position.y + projectileHeight(p, d) - projectileHeight(p, p.d), -w.wy);
      if (v.light) v.light.position.set(w.wx, v.light.position.y, -w.wy);
    }
    return { ...w, h: v ? v.group.position.y - (v.lifted ?? 0) : projectileHeight(p, d) };
  }

  /** 실제 비행 속도는 유지하고, 마지막 구간에서만 성 앞 구도로 이동한다. dir: 북쪽 마왕성 1, 남쪽 인간 성 -1 */
  approachGate(target: number, dir: 1 | -1 = 1): void {
    for (const v of this.visuals.values()) if (v.cls === 'union' && !v.body) {
      const tip = frameGateApproach(this.stage, v, target, dir);
      // 마왕성을 덮은 막은 부딪히기 직전에, 엔딩의 큰 결계에 자리를 내준다
      if (dir > 0) this.world?.fadeDemonVeil(1 - THREE.MathUtils.smoothstep(tip - WARD_FACE, 0, 260));
    }
  }

  /** 신수 넷 없이 마왕성으로 가는 공격: 마지막 구간에서 결계에 부딪히는 구도로 옮겨 간다. */
  approachWard(id: number, target: number, barrier: number): void {
    const v = this.visuals.get(id);
    if (!v) return;
    const left = frameRebuffApproach(this.stage, v, target, barrier);
    this.world?.fadeDemonVeil(1 - THREE.MathUtils.smoothstep(left, 0, 500));
  }

  /** 도착 직후, 반환한 기술을 결계 장면에서 잠시 빌린다. 연출 동안에는 판을 진행하지 않는다. */
  lastShot(cls: ShotClass): ProjVisual | undefined { return this.spare[cls].at(-1); }

  /** 합동기에서 신수가 튀어나오는 직업들. */
  private spiritLevels?: SpiritLevels;
  private beastsOpen: readonly ClassId[] = [];
  /** 신수가 아직 나오지 않고 기다린다. */
  holdBeasts = false;

  private showEntrance = true;
  private soloBeast?: ClassId;

  setBeasts(open: readonly ClassId[], entrance = true, solo?: ClassId, levels?: SpiritLevels): void {
    // 신수 개방 여부와 관계없이 단독 풀차지마다 한 번만 첫 타격을 강조한다.
    this.firstContact = solo !== undefined;
    this.contactAt = -Infinity;
    this.spiritLevels = levels;
    this.beastsOpen = open;
    this.showEntrance = entrance;
    this.soloBeast = solo && open.includes(solo) ? solo : undefined;
    this.dyeArrow(false);
  }

  /** 땅에 묻히지 않게 합동기를 들어 올린 높이(m). 추적 카메라도 그만큼 올라가 구도가 그대로다. */
  get lifted(): number {
    let up = 0;
    for (const v of this.visuals.values()) if (v.cls === 'union') up = Math.max(up, v.lifted ?? 0);
    return up;
  }

  /** 날고 있는 합동기의 신수 연출을 건너뛴다. */
  skipBeasts(): void {
    for (const v of this.visuals.values()) if (v.age !== undefined) v.age = Infinity;
  }

  /** 지금 나는 합동기의 신수 연출이 흐른 시간(초)과 신수의 수, 그 높이(m). 신수가 없으면 null. */
  beastAge(): { seconds: number; beasts: readonly ClassId[]; h: number; pack?: BeastPack } | null {
    for (const v of this.visuals.values()) {
      if (v.age !== undefined && v.age < beastSeconds(!v.body)) return { seconds: v.age, beasts: v.beastList!, h: v.group.position.y - (v.lifted ?? 0), pack: v.beasts };
    }
    return null;
  }

  /** 화면 밖 공격은 메시 없이 투사체별 마지막 좌표만 기억한다. 공격마다 같은 ID를 쓰므로 객체를 키로 삼는다. */
  private readonly terrainPoints = new WeakMap<Projectile, { d: number; x: number; ox: number; oy: number }>();

  trackTerrain(shots: Projectile[], stats: PartyStats, handoff = false): void {
    for (const p of shots) this.trackSegment(p, stats, handoff);
  }

  trackSegment(p: Projectile, stats?: PartyStats, handoff = false): void {
    let last = this.terrainPoints.get(p);
    if (!last || last.ox !== p.ox || last.oy !== p.oy) {
      last = { d: 0, x: 0, ox: p.ox, oy: p.oy };
      this.terrainPoints.set(p, last);
    }
    if (!handoff && (p.d !== last.d || p.x !== last.x)) this.breakSegment(p, last.d, last.x, this.onPropBreak, stats);
    last.d = p.d;
    last.x = p.x;
  }

  /** 곡괭이는 시뮬레이션 간격으로 판정한다. 마당에서 업그레이드해도 발사 시점의 폭을 쓴다. */
  terrainFor(stats: PartyStats): NonNullable<import('../sim/relic-combat').RelicCombat['breakTerrain']> {
    return (p, lastD, lastX, broken, blast) => {
      const onBreak = (prop: BrokenProp) => { broken(prop); this.onPropBreak(prop); };
      if (blast) this.breakBlast(p, blast, onBreak);
      else this.breakSegment(p, lastD, lastX, onBreak, stats);
    };
  }

  breakBlast(p: Projectile, blast: Extract<SimEvent, { type: 'explode' }>, onBreak = this.onPropBreak): void {
    this.lastBearing = p.bearing;
    const w = toWorld(blast.d, blast.x, p.ox, p.oy, p.bearing);
    const h = blast.pulse ? 0 : Math.max(0, projectileHeight(p, blast.d) - blast.radius);
    this.world?.breakProps(w.wx, w.wy, w.wx, w.wy, blast.radius, onBreak, h, h);
  }

  /** 고양이가 a에서 b로 뛰어가며 좌우 half 안의 나무와 집을 부순다. 부순 수를 돌려준다 */
  trample(a: { wx: number; wy: number }, b: { wx: number; wy: number }, bearing: number, half: number): number {
    this.lastBearing = bearing;
    return this.world?.breakProps(a.wx, a.wy, b.wx, b.wy, half, this.onPropBreak) ?? 0;
  }

  private breakSegment(p: Projectile, lastD: number, lastX: number, onBreak = this.onPropBreak, stats?: PartyStats): void {
    if (!this.world) return;
    const a = toWorld(lastD, lastX, p.ox, p.oy, p.bearing);
    const w = toWorld(p.d, p.x, p.ox, p.oy, p.bearing);
    const hw = stats && p.cls !== 'union' ? stats[p.cls].halfWidth
      : isWave(p.cls) ? this.waveHalfWidth(p.cls) : p.cls === 'archer' ? this.archerHalfWidth
      : p.union ? p.union.halfWidth * (1 + (p.grown ?? 0)) : this.mageHalfWidth;
    this.lastBearing = p.bearing;
    this.world.breakProps(a.wx, a.wy, w.wx, w.wy, hw * (p.union ? 1 : (p.giant ?? 1) * (p.swing ?? 1)), onBreak, projectileHeight(p, lastD), projectileHeight(p, p.d));
  }

  /** 기술의 발사 좌표계를 기억한다(가장 오래된 것부터 잊는다). */
  private remember(p: Projectile): void {
    const f = this.frames.get(p.id);
    if (f && f.cls === p.cls && f.ox === p.ox && f.oy === p.oy && f.bearing === p.bearing && f.h0 === p.h0 && f.slope === p.slope) return;
    this.frames.delete(p.id);
    this.frames.set(p.id, { cls: p.cls, ox: p.ox, oy: p.oy, bearing: p.bearing, h0: p.h0, slope: p.slope });
    if (this.frames.size > MAX_FRAMES) this.frames.delete(this.frames.keys().next().value!);
  }

  /** 이벤트의 projId가 가리키는 기술의 좌표계: 목록에서 찾고, 없으면 기억해 둔 것. */
  private frameOf(projId: number, projectiles: Projectile[]): Frame | undefined {
    return projectiles.find((x) => x.id === projId) ?? this.frames.get(projId);
  }

  /**
   * 합동기 포즈: 용사 (wx, wy) 뒤에서 직업 색 연기가 뭉게뭉게 솟는다. strength 0..1(처음 터질 때 1, 이어지는 동안 작게).
   */
  unionSmoke(wx: number, wy: number, color: number, strength = 1): void {
    const n = Math.max(1, Math.round(10 * strength));
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.random() * 0.8;
      this.spawn(wx + Math.cos(a) * r, wy + Math.sin(a) * r, 0.3 + Math.random() * 0.8, color, {
        vx: Math.cos(a) * (0.6 + Math.random()), vy: 2 + Math.random() * 2.5, vz: Math.sin(a) * (0.6 + Math.random()),
        life: 1.1 + Math.random() * 0.5, s0: 1.2, s1: 3.2, grav: -0.4, additive: false, op: 0.9, shape: 'puff',
      });
    }
  }

  /** 합동기가 나아가며 내는 터짐: 조합마다 다르게 보인다. from: 기술의 자리. */
  private unionPulse(id: string, wx: number, wy: number, radius: number, from: { wx: number; wy: number }, bearing: number): void {
    if (this.pulseBudget <= 0) return;
    this.pulseBudget--;
    const rnd = (k: number): number => (Math.random() * 2 - 1) * k;
    const still = { vx: 0, vy: 0, vz: 0, grav: 0 };
    switch (id) {
      case 'sword_mage': {       // 지나간 자리마다 불기둥
        for (let i = 0; i < 7; i++) this.spawn(wx + rnd(radius * 0.6), wy + rnd(radius * 0.6), 0.4 + Math.random(), i % 2 ? 0xff9a2a : 0xff4a10, { vx: rnd(1), vy: 7 + Math.random() * 7, vz: rnd(1), life: 0.8, s0: 3.2, s1: 0.4, grav: 2, additive: false, shape: 'ember' });
        this.ring(wx, wy, 0.15, radius * 0.4, radius, 0.5, 0xff7a20);
        return;
      }
      case 'archer_mage': {      // 불꽃도 화살이 지나간 방향으로 뻗는다.
        const dx = Math.sin(bearing), dy = Math.cos(bearing);
        for (let i = 0; i < 4; i++) {
          const back = i * 1.3;
          this.spawn(wx - dx * back, wy - dy * back, 1.6, i ? 0xffa030 : 0xfff3a0, {
            vx: dx * 24, vy: 0, vz: -dy * 24, grav: 0, life: .22,
            s0: 1.8 - i * .25, s1: .3, additive: false, shape: 'ember',
          });
        }
        this.boom(wx, wy, radius, false);
        return;
      }
      case 'sword_archer_mage':  // 폭탄이 튕길 때마다 크게
        this.boom(wx, wy, radius);
        this.ring(wx, wy, 0.2, radius * 0.25, radius * .95, 0.42, 0xffb040);
        return;
      case 'sword_archer_priest': {  // 따르릉: 노란 소리 고리
        for (let i = 0; i < 3; i++) this.ring(wx, wy, 0.4 + i * 1.6, radius * 0.15, radius * (1 - i * 0.2), 0.6, i % 2 ? 0xff6a5a : 0xffe04a);
        this.spawn(wx + rnd(4), wy + rnd(4), 5 + Math.random() * 2, 0xffe04a, { ...still, life: 0.3, s0: 3, s1: 4.5, additive: false, shape: 'burst' });
        this.camera.shake(0.12);
        return;
      }
      case 'sword_mage_priest': {    // 등불에서 몬스터에게로 번개
        const dx = wx - from.wx, dy = wy - from.wy, n = 12;
        for (let i = 1; i <= n; i++) {
          const k = i / n, j = i === n ? 0 : 1.1;
          this.spawn(from.wx + dx * k + rnd(j), from.wy + dy * k + rnd(j), 3.4 * (1 - k) + 0.9, i % 2 ? 0xffffff : 0xffe04a, { ...still, life: 0.3, s0: 1.3, s1: 0.3, additive: false, shape: 'star' });
        }
        this.spawn(wx, wy, 1.2, 0xfff6a0, { ...still, life: 0.3, s0: 2.5, s1: 4.5, additive: false, shape: 'burst' });
        return;
      }
      case 'archer_mage_priest': {   // 별이 비스듬히 떨어져 박힌다
        const col = [0xffe04a, 0xff8ab0, 0x8adcff, 0xb8f080][Math.floor(Math.random() * 4)];
        for (let i = 0; i < 6; i++) this.spawn(wx - i * 1.1, wy - i * 1.1, 1 + i * 2, i ? col : 0xffffff, { ...still, vy: -4, life: 0.4, s0: 3.4 - i * 0.45, s1: 0.4, additive: false, shape: 'star' });
        this.spawn(wx, wy, 1.5, 0xfff3b0, { ...still, life: 0.35, s0: radius * 0.6, s1: radius * 1.1, additive: false, shape: 'burst' });
        this.ring(wx, wy, 0.2, radius * 0.3, radius * 1.3, 0.55, col);
        return;
      }
      default: {                 // 넷의 나선: 땅은 GroundRift가 가르고, 여기서는 네 신수의 빛만 튄다
        unionColors(CLASS_ORDER).forEach((col) => {
          for (let n = 0; n < 4; n++) this.spawn(wx + rnd(radius * 0.5), wy + rnd(radius * 0.5), 1 + Math.random() * 3, col, { vx: rnd(4), vy: 3 + Math.random() * 5, vz: rnd(4), life: 0.8, s0: 2.2, s1: 0.2, grav: 2, additive: false, shape: 'star' });
        });
        this.camera.shake(0.4);
      }
    }
  }

  /** 합동기가 끝나는 자리의 큰 폭발: 참여자 색 고리와 불꽃이 함께 퍼진다. */
  private unionBlast(wx: number, wy: number, radius: number, colors: readonly number[]): void {
    this.sink?.flash(0.36);
    this.camera.shake(0.8);
    for (let c = 0; c < colors.length; c++) {
      const col = colors[c];
      this.ring(wx, wy, 0.15 + c * 0.05, radius * (0.15 + c * 0.09), radius * (0.88 + c * 0.32), 0.66, col);
      for (let i = 0; i < 12; i++) {
        const a = Math.random() * Math.PI * 2, sp = radius * (0.4 + Math.random() * 0.6);
        this.spawn(wx, wy, 1 + Math.random() * 2, col, {
          vx: Math.cos(a) * sp, vy: 4 + Math.random() * 6, vz: Math.sin(a) * sp, life: 0.9, s0: 2.2, s1: 0.2, grav: 4, additive: false, shape: i % 3 ? 'ember' : 'star',
        });
      }
    }
    this.blob(wx, wy, 2, radius * 0.22, radius * 0.62, 0.26, 0.46);
  }

  /** 합동기의 마지막 폭발에서 솟구치는 잔해: 큰 바위와 흙, 기술 색 불똥. radius: 보이는 반지름(m). 카메라가 있는 bearing 반대쪽으로는 날리지 않는다. */
  unionWreck(wx: number, wy: number, bearing: number, radius: number, colors: { hot: number; warm: number; deep: number }): void {
    // 비행 꼬리의 알갱이는 슬로모션 동안 카메라 코앞에 떠 있게 되므로 치운다
    for (const p of this.particles) { p.life = 0; p.sprite.visible = false; }
    for (const b of this.booms) { b.life = 0; b.group.visible = false; }
    for (const p of [...this.blobs, ...this.rings]) { p.life = 0; p.mesh.visible = false; }
    simToWorld(wx, wy, this.sv, .4);
    for (let i = 0; i < 46; i++) {
      const a = bearing - Math.PI / 2 + (i / 45 - .5) * 4.4, out = radius * (.35 + Math.random() * .95), big = i % 5 === 0;
      this.debris.emit({
        x: this.sv.x + Math.cos(a) * radius * .2, y: this.sv.y, z: this.sv.z + Math.sin(a) * radius * .2,
        vx: Math.cos(a) * out, vy: 9 + Math.random() * (big ? 9 : 15), vz: Math.sin(a) * out,
        size: big ? 3.2 + Math.random() * 2.6 : 1 + Math.random() * 1.5, color: DIRT[i % DIRT.length], life: 1.5 + Math.random() * .9,
      });
    }
    for (let i = 0; i < 40; i++) {
      const a = bearing - Math.PI / 2 + (Math.random() - .5) * 4.2, v = radius * (.7 + Math.random() * 1.5);
      this.spawn(wx, wy, 1 + Math.random() * 3, [colors.hot, colors.warm, colors.deep][i % 3], {
        vx: Math.cos(a) * v, vy: 5 + Math.random() * 17, vz: Math.sin(a) * v,
        life: .9 + Math.random() * .7, s0: radius * (.025 + Math.random() * .035), s1: .1, grav: 11, additive: false, shape: 'ember',
      });
    }
  }

  update(dt: number): void {
    this.breaks.flush(this.scatterProp);
    this.stage.combatLight.step(this.stage.origin, dt, this.tracking);
    this.wake.update(dt);
    this.strikes.update(dt);
    this.clock += Number.isFinite(dt) && dt > 0 ? dt : 0;
    this.numberBudget = NUMBER_BUDGET;
    this.shardBudget = SHARD_BUDGET;
    // 신수가 보이는 동안은 고리와 큰 파편이 몸을 가리지 않게
    const beasts = this.beastAge() !== null;
    this.updateDefeats(dt, beasts);
    this.hidePropDebris = beasts;
    this.burstBudget = BURST_BUDGET;
    this.popBudget = beasts ? 0 : POP_BUDGET;
    this.pulseBudget = beasts ? 0 : PULSE_BUDGET;
    this.chain.update(dt);
    this.relicFx?.update(dt);
    this.streaks?.update(dt);
    this.updatePops(this.blobs, dt);
    this.updatePops(this.rings, dt);
    this.time += dt;
    const t = fxTime.value = this.time;
    this.finish.update(dt, this.clock);
    for (const v of this.visuals.values()) {
      if (v.age !== undefined && !this.holdBeasts) {
        v.age += dt * (v.body ? TEAM_RATE : SQUAD_RATE);
      }
      this.animateVisual(v, t);
      if (v.cls === 'union' && v.wx !== undefined) this.unionRush(v, dt);
    }
    this.rift.update(dt);
    this.updateParticles(dt);
    this.debris.update(dt);
    this.numbers.update(dt);
    this.updateBooms(dt);
    if (this.sanctuaryT >= 0) {
      this.sanctuaryT += dt;
      const k = Math.min(1, this.sanctuaryT / SANCTUARY_SECONDS);
      this.world?.setSanctuary(this.sanctuaryReach, 1 - (1 - k) * (1 - k));
      if (k >= 1) this.sanctuaryT = -1;
    }
    this.breachT = Math.max(0, this.breachT - dt);
    const bm = this.breach.material as THREE.MeshBasicMaterial;
    bm.opacity = 0.55 * (this.breachT / BREACH_SECONDS);
    this.breach.visible = this.breachT > 0;
  }

  /** 화살에 맞은 자리와 감전된 몸의 색: 청룡이 합쳐진 뒤에는 청룡의 색이다. */
  private dyeArrow(dragon: boolean): void {
    this.strikes.dragon = dragon;
    dyeShock(dragon ? SPIRIT_COLORS.archer : CLASS_COLORS.archer);
  }

  // ── 날아가는 모양 ──────────────────────────────────────────────

  /** 지금 쫓아가는 기술이 화면 가장자리의 속도선에 주는 색. 없으면 앞장선 용사의 색. */
  lineColor(): number | undefined {
    if (this.tracking) for (const v of this.visuals.values()) if (v.fusion?.lineColor !== undefined) return v.fusion.lineColor;
    return undefined;
  }

  /** 둘·셋의 신수가 렌즈로 덮쳐 오고 카메라가 휘도는 중인가. 이어 찍는 장면이 처치 때문에 멈칫하지 않게 한다. */
  private rushing(): boolean {
    for (const v of this.visuals.values()) if (v.body && v.age !== undefined && v.age < beastSeconds()) return true;
    return false;
  }

  /** 눌러 둔 기술이 아직 신수를 기다리는 중이거나, 신수들이 덮쳐 오는 중인가. */
  private awaiting(): boolean {
    if (this.rushing()) return true;
    for (const v of this.visuals.values()) if (v.fusion && v.fusion.calm > 0) return true;
    return false;
  }

  /** 신수가 공격에 뛰어들어 합쳐진 순간. */
  onJoin?: () => void;

  private animateVisual(v: ProjVisual, t: number): void {
    if (v.fusion?.update(v, this.stage.camera, this.clock, this.contactAt, this.holdBeasts)) {
      this.camera.kick(7, 7);
      this.camera.shake(.3);
      if (v.cls === 'archer') this.dyeArrow(true);
      this.onJoin?.();
    }
    if (v.cls === 'priest') {
      // 폭에 맞춰 늘린 몸 안에서 기울이면 일그러지므로 늘린 바깥에서 살짝만 흔든다
      v.group.rotation.z = Math.sin(t * 9) * 0.025;
    } else if (v.cls === 'union') {
      const age = v.age ?? Infinity, count = v.beastList?.length ?? 0;
      // 네 신수도 매번 같은 각도에서 궤도에 진입하고 합체 광선의 네 줄기와 함께 돈다.
      const spin = !Number.isFinite(age) ? t * 6 : v.body ? orbitSpin(age)
        : Math.max(0, age - SQUAD_MERGE) * (6 / SQUAD_RATE);
      v.anim[0].rotation.z = spin;
      const ph = beastPhase(age, !v.body);
      // 네 명만 광선으로 합체한다. 둘·셋은 신수의 궤도 안에서 고유 공격을 바로 형성한다.
      v.anim[0].visible = v.anim[2].visible = !v.body && ph.twist > 0;
      if (v.body) {
        v.body.group.visible = ph.twist > 0;
        v.body.update(t, v.lastD, ph.twist);
      }
      const width = v.body ? 1 : THREE.MathUtils.lerp(1, SQUAD_BEAM_WIDTH, ph.twist), at = v.group.position;
      if (!v.body) at.y = Math.max(at.y, width * v.group.scale.y);
      // 커지는 만큼 몸을 들어 올려 아랫부분이 땅에 묻히지 않게 한다. 카메라가 보는 높이는 그대로 둔다.
      const clear = !v.body ? SQUAD_REACH * width * v.group.scale.y
        : v.body.group.visible ? v.body.minHeight(v.group.scale.y, v.group.rotation.z) : 0;
      v.lifted = Math.max(0, clear - at.y);
      at.y += v.lifted;
      v.rays?.ground((.12 - at.y) / v.group.scale.y);
      const flare = v.body ? 1 + 1.45 * Math.sin(Math.PI * ph.twist) : 1;
      v.anim[1].scale.setScalar(Math.max(0.001, 2.6 * flare * width * ph.light * (1 + Math.sin(t * 22) * 0.12)));
      // 합체가 끝나는 시점에 이미 성문과 같은 굵기와 길이가 되도록 한다.
      if (!v.body) setRushTrail(v, THREE.MathUtils.smoothstep(ph.twist, .45, 1));
      // 2·3인은 고유 투사체를 유지하고, 열린 신수만 네 명 합동기와 같은 각속도로 회전한다.
      if (v.beasts) {
        const orbit = !!v.body && !!v.beastList?.length;
        const scale = v.group.scale.x;
        const g = orbit ? THREE.MathUtils.lerp(1 / scale, 1 / Math.sqrt(scale), ph.twist)
          : !v.body ? THREE.MathUtils.lerp(1 / scale, 1, ph.twist) : 1 / scale;
        v.beasts.group.scale.setScalar(g);
        const radius = v.body ? THREE.MathUtils.lerp(UNION_SPIRAL_RADIUS, 3.22, ph.twist)
          : THREE.MathUtils.lerp(UNION_SPIRAL_RADIUS + 1, SQUAD_ORBIT, ph.twist);
        v.beasts.update(ph, t, spin, radius / g, !v.body || orbit, orbit ? v.group.position.y / (scale * g) : undefined, v.group.position.y / (scale * g));
      }
      if (v.beasts && this.holdBeasts) v.beasts.group.visible = false;
      animateRush(v, t, ph.twist, width, !v.body);
      driveRays(v, this.holdBeasts ? 0 : ph.light, ph.twist, this.following);
    } else if (v.cls === 'mage') {
      v.anim[0].scale.setScalar(1 + Math.sin(t * 13) * .03);
      // 발사 직후 불길이 뒤의 용사를 뚫지 않게 나아간 거리만큼 편다.
      v.anim[3].scale.z = Math.min(1, Math.max(.05, v.lastD) / (3.4 * v.group.scale.z), .1 * this.stage.camera.position.distanceTo(v.group.position) / v.group.scale.z);   // 카메라까지 덮지 않게
      v.anim[1].scale.setScalar(2.9);
      v.anim[2].scale.setScalar(4.9 * (1 + Math.sin(t * 25) * .08));
    }
  }

  private readonly trails = new WeakMap<object, UnionTrail>();
  private trailFrom?: { x: number; y: number };
  /** 합동기가 이번 프레임에 나아간 거리(화면 좌표). 함께 나는 알갱이를 그만큼 실어 나른다 */
  private carryX = 0;
  private carryZ = 0;
  private readonly trailSink = {
    bit: (b: TrailBit) => this.spawn(b.wx, b.wy, b.h, b.color, { ...b, additive: false, rides: true }),
    leaf: (wx: number, wy: number, h: number, vx: number, vy: number, vz: number, size: number, color: number, life: number) =>
      this.debris.emit({ x: wx, y: h, z: -wy, vx, vy, vz, size, color, life, shape: 'glide' }),
  };

  /** 합동기가 나선으로 터져 나가는 순간의 충격과, 나는 동안의 맥박(땅이 갈라지며 양옆으로 흙이 솟는다). */
  private unionRush(v: ProjVisual, dt: number): void {
    if (dt <= 0 || !v.group.visible) return;
    const ph = beastPhase(v.age ?? Infinity, !v.body);
    if (ph.twist < (v.body ? .78 : 1)) return;
    const wx = v.wx!, wy = v.wy!, size = v.group.scale.x;
    if (v.body) {
      let trail = this.trails.get(v.body);
      if (!trail) {
        this.trails.set(v.body, trail = new UnionTrail(v.body.id, this.trailSink));
        if (trail.bolts) v.body.group.add(trail.bolts);
      }
      if (!v.burst) { trail.burst(); this.trailFrom = undefined; }
      const last = this.trailFrom, sin = Math.sin(v.bearing!), cos = Math.cos(v.bearing!);
      const moved = last ? Math.max(0, (wx - last.x) * sin + (wy - last.y) * cos) : 0;
      this.trailFrom = { x: wx, y: wy };
      trail.update(dt, this.time, wx, wy, v.group.position.y, v.bearing!, moved, size);
      this.carryX = this.debris.carryX = sin * moved;
      this.carryZ = this.debris.carryZ = -cos * moved;
    }
    if (!v.burst) {
      v.burst = true;
      v.beatIn = 0.4;
      const forming = v.body && Number.isFinite(v.age);
      this.camera.kick(forming ? 9 : 16, 2);
      this.camera.shake(forming ? .42 : .8);
      this.sink?.flash(forming ? .14 : .26);
      if (v.rays && !v.body) this.rift.start();
      else for (let i = 0; i < 3; i++) this.ring(wx, wy, 0.3 + i * 0.8, 2, 26 - i * 6, 0.7, UNION_RING[i]);
    }
    const low = v.group.position.y - (v.lifted ?? 0) < 9, rift = low && !!v.rays && !v.body;
    if (rift) this.rift.drive(wx, wy, v.bearing!, this.flightSpeed, dt);
    const fx = Math.sin(v.bearing!), fy = Math.cos(v.bearing!);
    const beat = (v.beatIn! -= dt) <= 0;
    if (beat) {
      v.beatIn = UNION_BEAT;
      this.camera.kick(6, 4);
      this.camera.shake(0.3);
      if (rift) this.rift.beat();
      else if (low) this.ring(wx, wy, 0.3, 2 * size, 6 * size, 0.4, 0xffa030);
    }
    if (!low) return;
    // 쟁기질: 양옆으로 흙덩이가 솟는다
    for (let i = beat ? 14 : 3; i > 0; i--) {
      const side = i % 2 ? 1 : -1, back = Math.random() * 3, out = (5 + Math.random() * 6) * (beat ? 1.3 : 1), along = this.flightSpeed * 0.25;
      const rx = fy * side, ry = -fx * side;
      simToWorld(wx - fx * back + rx * 1.5 * size, wy - fy * back + ry * 1.5 * size, this.sv, 0.3);
      simToWorld(rx * out + fx * along, ry * out + fy * along, this.fwd);
      this.debris.emit({
        x: this.sv.x, y: this.sv.y, z: this.sv.z, vx: this.fwd.x, vy: 6 + Math.random() * 7, vz: this.fwd.z,
        size: (0.45 + Math.random() * 0.7) * size, color: DIRT[i % DIRT.length], life: 0.8 + Math.random() * 0.5,
      });
      if (i <= 2 || beat) this.spawn(wx - fx * back + rx * 1.6 * size, wy - fy * back + ry * 1.6 * size, 0.5, 0xc9b48e, {
        vx: this.fwd.x * 0.5, vy: 2 + Math.random() * 3, vz: this.fwd.z * 0.5, life: 0.35, s0: 0.6 * size, s1: 1.5 * size, grav: 1, additive: false, shape: 'puff',
      });
    }
  }

  /** 지난 프레임 자리에서 지금 자리까지 꼬리 알갱이를 몇 개 뿌린다(배속이어도 개수는 일정). */
  private trail(v: ProjVisual, p: Projectile): void {
    const n = Math.round((v.cls === 'mage' ? 3 : isWave(v.cls) ? 2 : 1) * (1 + this.tier * 0.35));
    // 꼬리 자리는 발사 좌표(d 앞, x 오른쪽)로 정하고 세계 좌표로 바꾼다
    const at = (dd: number, xx: number) => toWorld(dd, xx, p.ox, p.oy, p.bearing);
    if (v.cls === 'union') {
      // 참여자 색 알갱이가 나선 자리에서 뒤로 흩어진다
      const ph = beastPhase(v.age ?? Infinity, !v.body);
      // 아직 신수거나, 몸이 맺힌 뒤라 조합마다의 효과(union-trail.ts)가 대신한다
      if (ph.light <= 0 || (v.body && ph.twist >= .78)) return;
      const spin = v.anim[0].rotation.z;
      const colors = unionColors(p.union?.members ?? []);
      const radius = v.body ? UNION_SPIRAL_RADIUS : UNION_SPIRAL_RADIUS * v.anim[0].scale.x * v.group.scale.x;
      for (let c = 0; c < colors.length; c++) {
        const k = Math.random();
        const a = spin + (c / colors.length) * Math.PI * 2;
        const d = v.lastD + (p.d - v.lastD) * k;
        const w = at(d - 1, p.x + Math.cos(a) * radius);
        this.spawn(w.wx, w.wy, Math.max(0.2, v.group.position.y + Math.sin(a) * radius), colors[c], {
          vx: (Math.random() - 0.5) * 1.5, vy: 0.5 + Math.random(), vz: (Math.random() - 0.5) * 1.5, life: 0.6, s0: 1.1, s1: 0.1, grav: 0, additive: false, shape: 'star',
        });
      }
      return;
    }
    const spirit = v.fusion?.trailColor;
    for (let i = 0; i < n; i++) {
      const k = Math.random();
      const d = v.lastD + (p.d - v.lastD) * k, x = v.lastX + (p.x - v.lastX) * k;
      if (v.cls === 'mage') {
        const fire = Math.random() < 0.5 ? (spirit ?? 0xff9a2a) : 0xff4a10;
        const w = at(d - 0.8, x + (Math.random() < 0.5 ? -1 : 1) * (0.48 + Math.random() * 0.6));
        this.spawn(w.wx, w.wy, this.trailLift + 1.6 + (Math.random() - 0.5) * 0.6, fire, {
          vx: (Math.random() - 0.5) * 1.2, vy: 1.2 + Math.random(), vz: (Math.random() - 0.5) * 1.2, life: 0.38, s0: 0.29, s1: 0.04, grav: -2, additive: false, shape: 'ember',
        });
      } else if (v.cls === 'sword') {
        // 칼날 한가운데는 비우고 양 끝에서 튀어나온 파편만 짧게 남긴다.
        const side = i % 2 ? 1 : -1;
        const w = at(d - 1.6, x + side * v.group.scale.x * (.72 + .28 * Math.random()));
        const speed = side * (2 + Math.random() * 3);
        this.spawn(w.wx, w.wy, Math.max(.12, this.trailLift + .8), i % 2 ? (spirit ?? 0x62dfff) : 0xdfffff, {
          vx: Math.cos(p.bearing) * speed, vy: Math.random()*3, vz: Math.sin(p.bearing) * speed,
          life: .13 + .07*Math.random(), s0: .15 + .19*Math.random(), s1: .02, grav: 9, additive: false, shape: 'star',
        });
      } else if (v.cls === 'priest') {
        const w = at(d - 0.4, x + (Math.random() * 2 - 1) * v.group.scale.x);
        this.spawn(w.wx, w.wy, Math.max(0.1, this.trailLift + 0.6 + Math.random() * 0.5), spirit ?? 0xffd76a, {
          vx: 0, vy: 0.4, vz: 0, life: 0.45, s0: 0.7, s1: 0.05, grav: 0, additive: false, shape: 'star',
        });
      } else {
        const w = at(d - 0.6, x + (Math.random() - 0.5) * 1.5);
        this.spawn(w.wx, w.wy, this.trailLift + 1.2, spirit ?? 0x75cfff, { vx: 0, vy: 0, vz: 0, life: 0.35, s0: 0.42, s1: 0.05, grav: 0, additive: false, shape: 'star' });
      }
    }
  }

  // ── 알갱이 ────────────────────────────────────────────────────

  /** 춤추는 마물의 머리 위로 떠오르는 음표 */
  note(wx: number, wy: number, color: number, pair: boolean): void {
    const mid = () => Math.random() * 2 - 1;
    this.spawn(wx + mid(), wy + mid(), 2.3, color, {
      vx: mid() * 1.6, vy: 1.7 + Math.random(), vz: mid() * 1.6, life: 1.7, s0: .7, s1: 1.5, grav: 0, additive: false, op: 1, shape: pair ? 'note2' : 'note', turn: mid() * .7,
    });
  }

  private haze = 0;
  /** 멀리서 달려오는 떼가 일으키는 먼지구름. 떼의 앞머리에서 더 짙게 인다. x, y: 보는 자리 */
  stampede(crowd: readonly { monster: { wx: number; wy: number; alive: boolean }; speed: number }[], x: number, y: number, dt: number): void {
    if (!crowd.length) return;
    for (this.haze = Math.min(4, this.haze + dt * Math.min(60, crowd.length)); this.haze >= 1; this.haze--) {
      let best: { wx: number; wy: number } | undefined, near = Infinity, far = 0;
      for (let i = 0; i < 6; i++) {
        const v = crowd[Math.floor(Math.random() * crowd.length)], m = v.monster;
        if (!m.alive || v.speed < 2.5) continue;
        const d = Math.hypot(m.wx - x, m.wy - y), home = m.wx * m.wx + m.wy * m.wy;
        if (d < 42 || d > 340 || home >= near) continue;
        best = m; near = home; far = d;
        if (this.haze < 2) break;
      }
      if (!best) continue;
      const size = 1.4 + far * .026, mid = () => (Math.random() - .5) * 2;
      this.spawn(best.wx + mid() * size, best.wy + mid() * size, size * .45, 0xd9c49a, {
        vx: mid() * .5, vy: .5 + size * .45, vz: mid() * .5, life: 1.7, s0: size, s1: size * 2.4, grav: 0, additive: false, op: .62, shape: 'puff',
      });
    }
  }

  /** 달리던 마물이 디딘 자리의 흙먼지 */
  step(wx: number, wy: number, size: number): void {
    for (const k of [-1, 1]) this.spawn(wx, wy, .12, 0xd8c4a0, {
      vx: k * (.4 + Math.random() * .5), vy: .5 + Math.random() * .5, vz: Math.random() - .5, life: .5, s0: size * .6, s1: size * 1.7, grav: .2, additive: false, op: .6, shape: 'puff',
    });
  }

  /** 처치 직전 화면에 보였던 위치에서 잠시 떠오른다. 추적 카메라가 지나쳐도 읽힌다. */
  defeat(wx: number, wy: number, h: number): void {
    if (this.defeatBudget <= 0) return;
    const camera = this.stage.camera;
    const pos = simToWorld(wx - this.stage.focusX, wy - this.stage.focusY, this.sv, h)
      .applyMatrix4(camera.matrixWorldInverse);
    if (pos.z >= -1 || pos.z < -100) return;
    pos.applyMatrix4(camera.projectionMatrix);
    if (Math.abs(pos.x) > .97 || Math.abs(pos.y) > .94) return;
    const x = pos.x * camera.aspect, y = pos.y;
    // 한꺼번에 쓸어도 같은 자리에 도장을 겹쳐 찍지 않는다.
    if (this.defeats.some(d => d.life > .18 && Math.hypot(d.x - x, d.y - y) < .16)) return;
    let d = this.defeats.find(d => d.life <= 0);
    if (!d) {
      if (this.defeats.length >= 7) return;
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: shapeTexture('defeat'), depthWrite: false, depthTest: false, transparent: true, fog: false,
      }));
      sprite.renderOrder = 910;
      camera.add(sprite);
      d = { sprite, life: 0, x: 0, y: 0 };
      this.defeats.push(d);
    }
    this.defeatBudget--;
    d.life = .4;
    d.x = x;
    d.y = y;
    d.sprite.visible = true;
    for (const side of [-1, 1]) {
      this.spawn(wx, wy, h, 0xffdc46, {
        vx: side * 4, vy: 5, vz: -side * 2, life: .44, s0: .76, s1: .12, grav: 14, additive: false, shape: 'popStar',
      });
    }
  }

  /** 화면에 떠 있는 처치 도장을 거둔다(엔딩 동안에는 이펙트가 멎어 그대로 남는다). */
  clearDefeats(): void { for (const d of this.defeats) { d.life = 0; d.sprite.visible = false; } }

  private updateDefeats(dt: number, beasts: boolean): void {
    this.defeatBudget = beasts ? 0 : 4;
    this.scatterBudget = beasts ? 0 : SCATTER_BUDGET;
    const unit = 1 / this.stage.camera.projectionMatrix.elements[5];
    const size = unit * THREE.MathUtils.clamp(this.stage.camera.aspect, .78, 1);
    for (const d of this.defeats) {
      if (d.life <= 0) continue;
      d.life = beasts ? 0 : d.life - dt;
      const s = d.sprite;
      if (d.life <= 0) { s.visible = false; continue; }
      const k = 1 - d.life / .4;
      const side = d.x < 0 ? -1 : 1;
      s.position.set((d.x + side * .09 * k) * unit, (d.y + .3 * k * (2 - k)) * unit, -1);
      s.scale.setScalar(size * (.125 + .042 * Math.sin(Math.PI * Math.min(k * 2.6, 1))));
      s.material.rotation = -side * (.08 + .36 * k);
      s.material.opacity = 1 - THREE.MathUtils.smoothstep(k, .48, 1);
    }
  }

  /** 날아가는 몸이 작아질 때 같은 자리에서 한 번만 만화풍 연기와 별로 이어 준다. */
  scatter(wx: number, wy: number, h: number, color: number, kind: FlingKind | RelicDye = 'char', size = 1.3): void {
    if (this.scatterBudget <= 0) return;
    this.scatterBudget--;
    const c = kind in DYE_COLORS ? DYE_COLORS[kind as RelicDye] : FLING_COLORS[kind as FlingKind], k = Math.sqrt(Math.max(.6, size)), smoky = kind === 'char' || kind === 'swept';
    // 얼음은 조각으로 떨어지고, 감전은 불똥이 튀고, 그을음은 재와 연기로 흩어진다
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4 + wx, puff = smoky ? i < 4 : i < 1, speed = (puff ? 1.3 : 4.2) * k;
      this.spawn(wx, wy, h, puff ? (smoky ? (i % 2 ? 0x4a4248 : 0x8a8088) : i ? 0xffffff : color) : i % 3 ? c.warm : c.hot, {
        vx: Math.cos(a) * speed, vy: .8 + Math.sin(a) * speed * .7, vz: Math.sin(a) * speed,
        life: puff ? .42 : .5, s0: (puff ? .5 : .4) * k, s1: puff ? 1.25 * k : .03,
        grav: puff ? 0 : -9, additive: false, shape: puff ? 'puff' : kind === 'slice' || kind === 'frost' ? 'flare' : 'ember', op: puff ? .8 : 1,
      });
    }
  }

  /** 날아가던 몸이 땅에 부딪힌 자리: 흙먼지가 옆으로 깔리고, 큰 몸은 땅을 울린다. */
  thud(wx: number, wy: number, size: number, hit: number, heavy: boolean): void {
    if (heavy) {
      this.ring(wx, wy, .15, size * .4, size * 2.2, .4, 0xe8d3a8);
      this.camera.shake(.25 * this.dfx.shake * Math.min(1, hit / 10));
    } else if (this.scatterBudget <= 0) return;
    else this.scatterBudget--;
    const n = heavy ? 9 : 3, k = Math.min(1, hit / 9) * Math.sqrt(size);
    for (let i = 0; i < n; i++) {
      const a = i * Math.PI * 2 / n + wx, v = (1.6 + (i % 3) * .7) * k * (heavy ? 1.8 : 1);
      this.spawn(wx, wy, .25 * k, i % 2 ? 0xb9a583 : 0xd9c7a2, {
        vx: Math.cos(a) * v, vy: .5 + .4 * (i % 2), vz: Math.sin(a) * v,
        life: .42 + .1 * (i % 3), s0: .32 * k, s1: 1.05 * k, grav: .2, additive: false, op: .85, shape: 'puff',
      });
    }
  }

  /** 세계 자리 (wx, wy)의 높이 y에 알갱이 하나. 속도(vx, vy, vz)는 화면 좌표 방향. */
  private spawn(
    wx: number, wy: number, y: number, color: number,
    o: { vx: number; vy: number; vz: number; life: number; s0: number; s1: number; grav: number; additive: boolean; op?: number; shape?: FxShape; turn?: number; rides?: boolean },
  ): void {
    let p: Particle;
    if (this.particles.length < MAX_PARTICLES) {
      const mat = new THREE.SpriteMaterial({ map: glowTexture(), transparent: true, depthWrite: false, fog: false });
      const sprite = new THREE.Sprite(mat);
      this.stage.origin.add(sprite);
      p = { sprite, mat, life: 0, max: 1, vx: 0, vy: 0, vz: 0, grav: 0, s0: 1, s1: 0, op: 1, rides: false, solid: false };
      this.particles.push(p);
    } else {
      p = this.particles[this.nextParticle];        // 가장 오래된 것을 다시 쓴다
      this.nextParticle = (this.nextParticle + 1) % MAX_PARTICLES;
    }
    simToWorld(wx, wy, p.sprite.position, y);
    p.sprite.visible = true;
    p.mat.color.setHex(color);
    p.mat.map = o.shape ? shapeTexture(o.shape) : glowTexture();
    p.mat.rotation = o.turn ?? (o.shape ? Math.random() * Math.PI * 2 : 0);
    p.mat.blending = o.additive ? THREE.AdditiveBlending : THREE.NormalBlending;
    p.life = o.life; p.max = o.life;
    p.vx = o.vx; p.vy = o.vy; p.vz = o.vz; p.grav = o.grav; p.s0 = o.s0; p.s1 = o.s1; p.op = o.op ?? 1;
    p.rides = !!o.rides; p.solid = o.shape === 'ember';
  }

  /** 한 점에서 사방으로 튀는 빛 알갱이. flash를 주면 가운데에 큰 번쩍임도 하나. */
  private burst(wx: number, wy: number, y: number, n: number, color: number,
    o: { speed?: number; life?: number; size?: number; flash?: number } = {}): void {
    if (o.flash) {
      this.spawn(wx, wy, y, 0xfff6c0, { vx: 0, vy: 0, vz: 0, life: 0.2, s0: o.flash * 0.64, s1: o.flash * 1.04, grav: 0, additive: false, shape: 'impact' });
      this.spawn(wx, wy, y, color, { vx: 0, vy: 0, vz: 0, life: 0.12, s0: o.flash * 0.5, s1: o.flash, grav: 0, additive: true, op: 0.24 });
    }
    const sp = o.speed ?? 3;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, u = Math.random() * 2 - 1;
      const r = Math.sqrt(1 - u * u);
      this.spawn(wx, wy, y, color, {
        vx: Math.cos(a) * r * sp, vy: u * sp * 0.6 + 1, vz: Math.sin(a) * r * sp,
        life: (o.life ?? 0.5) * (0.6 + Math.random() * 0.6), s0: (o.size ?? 0.5) * 1.3, s1: 0.02, grav: 3, additive: false, shape: 'star',
      });
    }
  }

  /** 이펙트 시계(초). */
  get now(): number { return this.clock; }
  /** 혼자 쏘는 발사에서 용사를 비추는 기운의 색. */
  soloKi(cls: ClassId): number { return (this.soloBeast === cls && cls !== 'archer' ? SPIRIT_COLORS[cls] : CLASS_COLORS[cls]).warm; }   // 청룡은 화살에 합쳐진 뒤에야 제 색을 보인다

  /** 새 발사: 지난 마무리를 거둔다. */
  clearFinish(): void { this.finish.reset(); }

  /** 기술이 다한 자리의 마무리. 혼자 쏜 공격은 직업마다 다르게 터진다(solo-finish.ts). k: 카메라가 물러난 만큼의 크기 배율. */
  finale(wx: number, wy: number, h: number, cls: ShotClass, k: number, bearing = this.lastBearing): void {
    if (cls !== 'union') {
      const g = this.growthOf(cls), open = this.soloBeast === cls, size = finishSize(cls, g, open ? (this.spiritLevels?.[cls] ?? 0) / 5 : 0, k);
      this.finish.begin(cls, wx, wy, h, bearing, k, g, open ? this.spiritLevels : undefined);
      // 같은 자리에서 막 터진 폭발은 마무리의 불구름에 맡긴다: 두 덩어리가 겹치면 얼룩져 보인다
      for (const b of this.booms) if (b.life > BOOM_SECONDS * .5 && this.finish.covers(b.wx, b.wy)) b.force = 0;
      if (h < size * 1.6) {
        const zeal = this.zeal(cls);
        this.wake.impact(cls, wx, wy, h, 1.2 * k * (.4 + .6 * zeal), bearing);
        simToWorld(wx, wy, this.sv, .3);
        for (let i = 0; i < 4 + 10 * zeal; i++) {
          const a = Math.random() * Math.PI * 2, v = (1 + Math.random() * 3) * Math.sqrt(k) * 1.6;
          this.debris.emit({ x: this.sv.x, y: this.sv.y, z: this.sv.z, vx: Math.cos(a) * v, vy: (4 + Math.random() * 4) * Math.sqrt(k), vz: Math.sin(a) * v, size: (.35 + Math.random() * .4) * k, color: DIRT[i % DIRT.length], life: .7 + Math.random() * .3 });
        }
      }
      return;
    }
    const col = SKILL_COLOR[cls], s = 2.2 * k;
    const y = Math.max(h, s * 0.4);
    this.strikes.emit(cls, wx, wy, y, s * 2.15, 'finish');
    this.burst(wx, wy, y, 18, col, { speed: 5 * k, life: 0.8, size: 0.5 * k });
    this.ring(wx, wy, 0.15, s * 0.6, s * 3.2, 0.6, col);
    this.camera.shake(0.35);
    if (h > s * 2) return;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + Math.random() * 0.4, v = (1.5 + Math.random()) * k;
      this.spawn(wx + Math.cos(a) * s * 0.4, wy + Math.sin(a) * s * 0.4, 0.5 * k, 0xd8c4a0, {
        vx: Math.cos(a) * v, vy: (0.8 + Math.random()) * k, vz: Math.sin(a) * v,
        life: 0.9, s0: 0.9 * k, s1: 2.1 * k, grav: 0.5, additive: false, op: 0.95, shape: 'puff',
      });
    }
    simToWorld(wx, wy, this.sv, 0.3);
    for (let i = 0; i < 16; i++) {
      const a = Math.random() * Math.PI * 2, v = (1 + Math.random() * 3) * Math.sqrt(k) * 1.4;
      this.debris.emit({
        x: this.sv.x, y: this.sv.y, z: this.sv.z, vx: Math.cos(a) * v, vy: (4 + Math.random() * 4) * Math.sqrt(k), vz: Math.sin(a) * v,
        size: (0.5 + Math.random() * 0.6) * k, color: DIRT[i % DIRT.length], life: 1 + Math.random() * 0.5,
      });
    }
  }

  /** 마당에서 하늘로 짧게 쏜 공격의 마무리: 멀리서도 보이게 크게 터져 불똥이 흩어지며 떨어진다. */
  skyPop(cls: ShotClass, wx: number, wy: number, h: number): void {
    const col = SKILL_COLOR[cls], zeal = this.zeal(cls);
    this.strikes.emit(cls, wx, wy, h, 16 + 14 * zeal, 'finish');
    this.burst(wx, wy, h, 18 + Math.round(16 * zeal), col, { speed: 20 + 14 * zeal, life: 1.2, size: 2.4 + 1.4 * zeal });
  }

  private updateParticles(dt: number): void {
    try { this.moveParticles(dt); } finally { this.carryX = this.carryZ = 0; }
  }

  private moveParticles(dt: number): void {
    for (const p of this.particles) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) { p.sprite.visible = false; continue; }
      const k = 1 - p.life / p.max;
      p.vy -= p.grav * dt;
      p.sprite.position.x += p.vx * dt;
      p.sprite.position.y += p.vy * dt;
      p.sprite.position.z += p.vz * dt;
      let size = p.s0 + (p.s1 - p.s0) * k;
      if (p.rides) {
        p.sprite.position.x += this.carryX;
        p.sprite.position.z += this.carryZ;
        size = this.lensSize(p.sprite.position, size);
      }
      if (p.solid && this.stage.camera?.position) {
        const o = this.stage.origin.position, c = this.stage.camera.position, at = p.sprite.position;
        size *= THREE.MathUtils.smoothstep(Math.hypot(at.x + o.x - c.x, at.y + o.y - c.y, at.z + o.z - c.z), 1.2 * size, 2.6 * size);
      }
      p.sprite.scale.setScalar(Math.max(1e-4, size));
      p.mat.opacity = p.op * (1 - k * k);
    }
  }

  // ── 파편 ──────────────────────────────────────────────────────

  /** 쓰러진 몬스터 몸이 조각나 흩어진다: 몸 크기만 한 덩어리가 그 자리에서 사방으로 튄다. */
  private shard(wx: number, wy: number, y: number, color: number, radius: number, scale = 1): void {
    const a = Math.random() * Math.PI * 2, sp = (1.5 + Math.random() * 3) * (0.65 + scale * 0.35);
    simToWorld(wx + (Math.random() - 0.5) * radius, wy + (Math.random() - 0.5) * radius, this.sv, y + (Math.random() - 0.5) * radius);
    // 단계가 높을수록 몇몇 조각은 하얗게 달아올라 눈에 띈다
    this.color.setHex(Math.random() < 0.06 * this.tier ? 0xffffff : color).multiplyScalar(0.8 + Math.random() * 0.45);
    this.debris.emit({
      x: this.sv.x, y: this.sv.y, z: this.sv.z,
      vx: Math.cos(a) * sp + Math.sin(this.lastBearing) * 2, vy: (3 + Math.random() * 4) * (0.8 + scale * 0.2),
      vz: Math.sin(a) * sp - Math.cos(this.lastBearing) * 2,
      size: Math.min(MAX_CHUNK, (0.7 + Math.random() * 0.7) * (0.7 + radius * 0.5) * scale) * (this.near && radius < 2 ? .26 : 1), color: this.color.getHex(), life: (0.9 + Math.random() * 0.5) * (0.75 + scale * 0.25),
    });
  }

  /** 기술이 땅에 박혔다: 흙덩이와 먼지가 튀고 기술 색 번쩍임이 남는다. */
  private dirt(wx: number, wy: number, color: number): void {
    this.burst(wx, wy, 0.3, 10, color, { speed: 3, life: 0.4, size: 0.4, flash: 2.2 });
    for (let i = 0; i < 6; i++) {
      const a = Math.random() * Math.PI * 2, sp = 0.8 + Math.random() * 1.6;
      this.spawn(wx, wy, 0.4, 0x8a7258, {
        vx: Math.cos(a) * sp, vy: 1 + Math.random() * 1.5, vz: Math.sin(a) * sp,
        life: 0.9, s0: 0.8, s1: 2.0, grav: 0.5, additive: false, shape: 'puff',
      });
    }
    simToWorld(wx, wy, this.sv, 0.2);
    simToWorld(Math.sin(this.lastBearing) * 2, Math.cos(this.lastBearing) * 2, this.fwd);
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2, sp = 1 + Math.random() * 3;
      this.debris.emit({
        x: this.sv.x, y: this.sv.y, z: this.sv.z,
        vx: Math.cos(a) * sp + this.fwd.x, vy: 3 + Math.random() * 4, vz: Math.sin(a) * sp + this.fwd.z,
        size: 0.5 + Math.random() * 0.6, color: DIRT[i % DIRT.length], life: 0.9 + Math.random() * 0.5,
      });
    }
    this.camera.shake(this.dfx.groundShake);
  }

  /** 소품 하나가 부서졌다: 그 소품 색의 조각이 몸 높이 곳곳에서 튀어 떨어진다(초점 가까이일 때, 프레임 한도 안에서). */
  private readonly onPropBreak = (p: BrokenProp): void => {
    if (this.hidePropDebris) return;
    const dx = p.wx - this.stage.focusX, dy = p.wy - this.stage.focusY;
    if (Math.hypot(dx, dy) > PROP_DEBRIS_RANGE) {
      const eye = this.stage.camera.position;
      if (Math.hypot(dx - eye.x, dy + eye.z) > PROP_DEBRIS_RANGE) return;
    }
    this.breaks.add(p, this.lastBearing);
  };

  private readonly scatterProp = (p: BrokenProp, bearing: number, limit: number): number => {
    const look = this.world?.propLook(p.kind);
    if (!look) return 0;
    const h = p.height || look.height * p.scale;
    const k = this.destructionScale();
    const house = isHouse(p), tree = isTree(p) || p.kind === 'bush';
    const count = Math.round((3 + h * 1.2) * (1 + 0.15 * this.tier));
    this.impact?.(house ? 'house' : tree ? 'wood' : 'stone', p.wx, p.wy);
    const n = Math.min(limit, Math.max(house ? 12 : tree ? 10 : 4, Math.min(12 + this.tier, count)));
    const big = Math.min(2.4, Math.max(0.7, h * 0.3));
    this.tint.setRGB(p.r, p.g, p.b);
    const push = 1.5 + k * 0.6;
    simToWorld(Math.sin(bearing) * push, Math.cos(bearing) * push, this.fwd);
    for (let i = 0; i < n; i++) {
      let shape: Fragment = 'chunk', tilt: number | undefined;
      let color = look.colors[Math.random() < 0.5 ? 0 : Math.floor(Math.random() * look.colors.length)];
      let size = big * (0.6 + Math.random() * 0.8) * k;
      let y = 0.3 + Math.random() * h * 0.9, life = 1.1 + Math.random() * 0.7;
      let spread = Math.random() * p.reach, lift = 2 + Math.random() * 5;
      let a = i * 2.4 + Math.random() * 0.55;
      const side = i % 2 ? 1 : -1;
      if (house) {
        shape = HOUSE_PIECES[i % HOUSE_PIECES.length];
        if (shape === 'tile') {
          // 양쪽 지붕은 기울기를 유지한 채 위로 들리고 갈라진다.
          tilt = -side * 0.54;
          color = p.kind === 'cottage2' ? (i % 3 ? 0x3482cc : 0x214b91) : (i % 3 ? 0xeb5031 : 0xb72829);
          a = bearing + (side > 0 ? 0 : Math.PI) + (Math.random() - 0.5) * 0.8;
          spread = 0.69 * p.reach;
          y = h * (0.66 + Math.random() * 0.17);
          size = big * (i < 2 ? 1.43 : 0.73);
          lift = 3.6 + Math.random() * 1.65;
          life = 2.15;
        } else {
          const wood = shape === 'beam';
          color = wood ? 0xb67142 : i % 3 ? 0xffdfae : 0x9c9694;
          if (wood) tilt = i % 4 ? 1.4 : -1.4;
          size = big * (0.72 + Math.random() * 0.42);
          y = h * (0.14 + Math.random() * 0.34);
          lift *= 0.66;
          life = 1.75;
        }
      } else if (tree) {
        if (p.kind !== 'bush' && i < (n < 6 ? 1 : 2)) {
          shape = 'log';
          tilt = side * 0.08;
          spread = 0;
          y = h * (0.15 + i * 0.25);
          size = h * 0.29;
          color = 0xffffff;
          lift = 1.2 + 1.3 * i;
          life = 1.95;
        } else if (p.kind === 'deadTree') {
          shape = 'beam'; color = 0x865333; size = big * 0.46;
        } else {
          const snow = p.kind === 'snowPine' && i % 2 === 0;
          shape = snow ? 'chunk' : 'leaf';
          color = snow ? 0xf3fcff : p.kind === 'autumnTree' ? (i % 2 ? 0xff9c19 : 0xf04d17)
            : p.kind.includes('pine') || p.kind === 'snowPine' ? 0x37945a : (i % 2 ? 0x68c946 : 0xb7e53b);
          size = big * (0.57 + Math.random() * 0.45);
          y = h * (0.5 + Math.random() * 0.36);
          lift = 1 + Math.random() * 2.4;
          life = snow ? 1.2 : 1.8 + Math.random() * 0.55;
          if (i < 5 && n >= 6 && p.kind !== 'bush') {
            shape = 'bough';
            spread = .35*p.reach;
            size = big*(i===2 ? 1.43 : 1.07);
            lift += 1.2;
            life = 2.18;
          }
        }
      }
      const speed = (shape === 'log' ? 1.6 : shape === 'leaf' ? 7 : shape === 'bough' ? 3.6 : 2 + Math.random() * 3) * (0.75 + k * 0.25);
      this.color.setHex(color).multiply(this.tint).multiplyScalar(0.85 + Math.random() * 0.3);
      simToWorld(p.wx + Math.cos(a) * spread, p.wy - Math.sin(a) * spread, this.sv, y);
      this.debris.emit({
        shape, tilt, x: this.sv.x, y: this.sv.y, z: this.sv.z,
        vx: Math.cos(a) * speed + this.fwd.x, vy: lift * (0.84 + k * 0.16), vz: Math.sin(a) * speed + this.fwd.z,
        size: Math.min(MAX_CHUNK, size), color: this.color.getHex(), life,
      });
    }
    if ((house || tree) && n >= 4 && this.popBudget > 0) {
      if (this.tier < 2) this.popBudget--;
      for (let i = 0; i < 4; i++) {
        this.spawn(p.wx, p.wy, 0.35, house ? 0xf2d7b9 : 0xc19a61, {
          vx: Math.cos(i * 1.57) * 3, vy: 1 + Math.random(), vz: Math.sin(i * 1.57) * 3,
          life: 0.52, s0: 0.62 * big, s1: 1.65 * big, grav: 0.8, additive: false, op: 0.78, shape: 'puff',
        });
      }
    }
    if (this.popBudget > 0) {
      this.popBudget--;
      // 땅에 뜨는 색 고리 대신, 깨지는 재질의 가루가 진행 방향을 따라 갈라진다.
      const dye = house ? 0xffbc7d : tree ? 0xd3ef75 : 0xc4d6ec;
      for (const side of [-1,1]) {
        const a = bearing + side*1.1;
        this.spawn(p.wx,p.wy,h*.31,dye,{
          vx: Math.sin(a)*6, vy: 2.1, vz: -Math.cos(a)*6, grav: 5,
          s0: big*.55, s1: .04, life: .28, additive: false, shape: 'flare',
        });
      }
    }
    return n;
  };

  // ── 연출 단계·충격파·번쩍임 ────────────────────────────────────

  /** 단계와 연속 처치에 따른 파괴 크기 배율. */
  private destructionScale(): number {
    return this.dfx.scale * (1 + this.chain.level * 0.25 * this.dfx.chain);
  }

  /** 꼬리 길이(m): 단계·속도에 따라. 단계 0은 짧게. */
  private streakLength(): number {
    const speedK = Math.min(3, this.flightSpeed / Math.max(1, this.spectacle.flight.speedBase));
    return (2 + this.tier * 2.5) * (0.6 + 0.4 * speedK);
  }

  /** 낮게 나는 기술 밑에서 흙먼지가 양옆으로 튄다(땅을 긁고 지나가는 느낌). */
  private groundKick(wx: number, wy: number, bearing: number, blade = 0): void {
    const side = Math.random() < 0.5 ? 1 : -1;
    const rx = Math.cos(bearing) * side, ry = -Math.sin(bearing) * side;
    const s = 3 + Math.random() * 3;
    simToWorld(rx * s, ry * s, this.fwd);
    const offset = blade ? blade * .86 : .8;
    this.spawn(wx + rx * offset, wy + ry * offset, 0.2, 0xb8a48a, {
      vx: this.fwd.x, vy: 1 + Math.random(), vz: this.fwd.z, life: blade ? .29 : .5, s0: .4, s1: blade ? .85 : 1.2, grav: 1, additive: false, op: blade ? .62 : .9, shape: 'puff',
    });
  }

  private pop(list: Pop[], ring: boolean): Pop {
    let p: Pop;
    if (list.length < MAX_POPS) {
      const mat = ring
        ? new THREE.MeshBasicMaterial({ map: shapeTexture('shock'), transparent: true, depthWrite: false, fog: false })
        : new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, fog: false });
      const mesh = new THREE.Mesh(ring ? this.ringGeo : this.blobGeo, mat);
      mesh.frustumCulled = false;
      this.stage.origin.add(mesh);
      p = { mesh, mat, life: 0, max: 1, s0: 1, s1: 1, op: 1 };
      list.push(p);
    } else if (ring) {
      p = list[this.nextRing];
      this.nextRing = (this.nextRing + 1) % MAX_POPS;
    } else {
      p = list[this.nextBlob];
      this.nextBlob = (this.nextBlob + 1) % MAX_POPS;
    }
    p.mesh.visible = true;
    return p;
  }

  /** 쓰러지는 몬스터 자리의 흰 번쩍임: 몸 크기에서 부풀며 사라진다. */
  private blob(wx: number, wy: number, y: number, s0: number, s1: number, life: number, opacity = 1): void {
    const p = this.pop(this.blobs, false);
    simToWorld(wx, wy, p.mesh.position, y);
    p.mat.color.setRGB(1, 1, 1);
    p.life = p.max = life; p.s0 = s0; p.s1 = s1; p.op = Math.min(1, 0.95 * this.spectacle.flash * opacity);
  }

  /** 땅 위로 퍼지는 충격파 고리(반지름 r0 → r1). */
  private ring(wx: number, wy: number, y: number, r0: number, r1: number, life: number, color: number, cluster = false): void {
    // 같은 무리에서 연달아 처치한 경우 첫 파동만 넓힌다. 풀은 최대 28개.
    if (cluster) {
      simToWorld(wx, wy, this.sv, y);
      for (const ring of this.rings) {
        if (ring.life <= 0 || ring.max - ring.life > 0.12 || !ring.cluster) continue;
        if (ring.mesh.position.distanceToSquared(this.sv) > r1 * r1 * 0.5) continue;
        ring.s1 = Math.max(ring.s1, r1 * 1.22);
        return;
      }
    }
    const p = this.pop(this.rings, true);
    p.cluster = cluster;
    p.mesh.rotation.y = Math.random() * Math.PI * 2;
    simToWorld(wx, wy, p.mesh.position, y);
    p.mat.color.setHex(color).lerp(this.tint.setRGB(1, 1, 1), 0.45);
    p.life = p.max = life; p.s0 = r0; p.s1 = r1; p.op = cluster ? 0.7 : 0.86;
  }

  private updatePops(list: Pop[], dt: number): void {
    for (const p of list) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) { p.mesh.visible = false; continue; }
      const k = 1 - p.life / p.max;
      const e = 1 - (1 - k) ** 3;
      p.mesh.scale.setScalar(Math.max(0.001, p.s0 + (p.s1 - p.s0) * e));
      p.mat.opacity = p.op * (1 - k) * (1 - k * 0.3);
    }
  }

  // ── 폭발 ──────────────────────────────────────────────────────

  /** force: 불덩이와 불꽃의 크기 0..1. 바닥 고리는 언제나 실제 범위(radius)를 보여 준다. */
  private boom(wx: number, wy: number, radius: number, shake = true, force = 1): void {
    let b: Boom;
    if (this.booms.length < MAX_BOOMS) {
      const group = new THREE.Group();
      const { ball, k } = makeBlast();
      const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: shapeTexture('flare'), color: 0xfff2a8, transparent: true, depthWrite: false, fog: false }));
      flash.renderOrder = 2;
      const light = this.groundGlow(0xff9a30);
      light.position.y = 0.15;
      const ring = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({
        map: shapeTexture('shock'), color: 0xffc040, transparent: true, depthWrite: false, fog: false,
      }));
      ring.position.y = 0.08;
      const crown = makeBlastCrown(k);
      group.add(ball, crown, flash, light, ring);
      this.stage.origin.add(group);
      b = { group, ball, crown, k, flash, light, ring, life: 0, radius: 1, force: 1, wx: 0, wy: 0 };
      this.booms.push(b);
    } else {
      b = this.booms[this.nextBoom];
      this.nextBoom = (this.nextBoom + 1) % MAX_BOOMS;
    }
    this.stage.place(b.group, wx, wy);
    b.group.visible = true;
    b.life = BOOM_SECONDS;
    b.k.value = 0;
    b.crown.visible = false;
    b.crown.rotation.y = this.clock * 3.1;
    b.flash.material.rotation = Math.random() * 6;
    b.radius = radius; b.wx = wx; b.wy = wy;
    b.force = this.finish.covers(wx, wy) ? 0 : .5 + .5 * force;
    const chunk = Math.min(radius, 10) * (.6 + .4 * force);
    if (shake) this.camera.shake(Math.min(0.7, 0.25 + radius * 0.06) * (.4 + .6 * force));
    for (let i = 0; i < 6 + 8 * force; i++) {
      const a = Math.random() * Math.PI * 2, sp = radius * (2 + Math.random() * 1.6);
      // 안쪽은 불똥, 바깥쪽은 뭉게연기
      const hot = i % 2 === 0;
      this.spawn(wx, wy, 0.8, hot ? 0xffa030 : 0x897887, {
        vx: Math.cos(a) * sp, vy: 2 + Math.random() * (hot ? 6 : 3), vz: Math.sin(a) * sp,
        life: hot ? 0.6 : 0.95, s0: chunk * (hot ? 0.16 : 0.2), s1: chunk * (hot ? 0.04 : 0.42), grav: hot ? 9 : 1, additive: false, shape: hot ? 'ember' : 'puff',
      });
    }
  }

  private updateBooms(dt: number): void {
    for (const b of this.booms) {
      if (b.life <= 0) continue;
      b.life -= dt;
      if (b.life <= 0) { b.group.visible = false; continue; }
      const k = 1 - b.life / BOOM_SECONDS;
      const grow = 1 - (1 - Math.min(1, k / 0.4)) ** 3;
      // 실제 범위는 바닥 고리로 보여 주고 시야를 가리는 불덩이만 작게 제한한다.
      const r = Math.min(6.7, b.radius * .76) * (.25 + .75 * grow) * Math.max(.5, b.force);
      b.k.value = k;
      b.ball.scale.set(r, r * (.94 + .65 * k), r);
      b.ball.visible = b.force > 0;
      b.crown.visible = k < .59 && b.force > 0;
      b.crown.scale.setScalar(Math.min(6.1, .51 * b.radius) * b.force);
      b.ball.position.y = r * (.26 + k * .73);
      // 만화 터짐: 처음 한순간만 크게
      const pop = Math.min(1, k / 0.11);
      b.flash.visible = pop < 1;
      b.flash.position.y = r * 0.45;
      // 흐려지지 않고 커졌다 확 줄어든다
      b.flash.scale.setScalar(Math.max(0.001, Math.min(b.radius * 1.2, MAX_FLASH) * Math.max(.5, b.force) * Math.sin(Math.PI * (0.3 + 0.7 * pop))));
      b.ring.scale.setScalar(b.radius * (0.4 + k * 1.4));
      (b.ring.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - k);
      b.light.scale.setScalar(Math.min(b.radius * 2.2, MAX_LIGHT));
      (b.light.material as THREE.MeshBasicMaterial).opacity = 0.6 * (1 - k) ** 2;
    }
  }
}


/** 몬스터 몸 가운데쯤 높이(반경으로 어림). */
function monsterMidY(m: Monster): number {
  return 0.4 + m.radius * 1.3;
}
