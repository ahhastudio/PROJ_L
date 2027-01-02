import { clockSpec, fanSpec, pillowSpec, sprinklerSpec } from './sim/devices';
import { FLOOD_HZ, FloodGrid, floodLevels, HALF as RAID_HALF, type FloodSetup } from './sim/flood';
import { setLanguage, tr } from './i18n';
// 게임 본체: 마당(걷기·조준·차지) → 판(기술 비행, 고정 간격 진행) → 결과 → 스킬트리 → 마당, 그리고 마당 ↔ 스킬트리.
// 결과를 닫을 때 습격 준비가 됐으면 습격(경고 → 마당에서 연사 → 습격 결과 → 스킬트리), 처음 마왕을 쓰러뜨린 판 뒤에는 엔딩.
// 규칙은 src/sim, 화면은 src/render, 입력은 Input, HUD는 Hud가 맡고 여기서는 그 둘 사이를 잇기만 한다.
// 프레임 처리기 약속: input.poll(dt)는 렌더 프레임마다 한 번, 한 번짜리 입력(발사·취소·트리)은 고정 단계 루프 밖에서 처리,
// 실제 dt는 프레임당 0.25초까지, 판은 1/simHz 고정 단계(× 배속)로 진행하고 단계 수에 상한을 둔다.
// 집 정리 시간은 실제 시간으로 흐르고(트리 동안 멈춤) 남은 초가 바뀔 때마다 저장한다.
import type { ChasePreview } from './chase-preview';
import { GameAudio } from './audio/mixer';
import { calls, position, SoundDirector } from './audio/director';
import {
  AUTO_FIRE_DELAY, DoubleTap, mainSwitchAllowed,
  FixedStepper, GameFlow, atHouseDoor, MAX_FRAME_DT, RaidUnionDelay, RaidClock, afterResult, aimGuideOn, chargeZoom, clampHero, clampPitch, endingDue, playerActive, startPose,
  stepCleanup, walkStep, yardViewHeld, zoomSensitivity, type GameMode, type RaidPhase, type ResultKind, type Shot } from './game-flow';
import { Finale } from './render/finale';
import { DragonRaze } from './render/dragon-raze';
import { SKY_SECONDS, skyReach } from './sky-shot';
import { SkyRoad } from './render/sky-road';
import { dragonArrived, dragonAt, tickDragon, type DragonSpot } from './sim/dragon';
import { Rebuff } from './render/rebuff';
import { Siege } from './render/siege';
import { FALL_SECONDS as DRAGON_WATCH } from './render/dragon-view';
import { RoyalMarch } from './render/royal-march';
import type { LordScene } from './render/ending/lord-scene';
import { PreloadPrograms } from './render/preload-programs';
import { waitForModels, WarmupScope } from './render/warmup';
import { rehearse } from './render/rehearsal';
import { Unlocks, type Reveal } from './render/unlocks';
import { Opening } from './render/opening';
import { buildHudView, newRegions, nearestRaider, newlyHired, type RaidInfo } from './game-view';
import { Input, type InputState } from './input';
import { Party } from './render/actors';
import { AimGuide } from './render/aim-guide-view';
import { CameraRig, CAT_SPAN, CAT_VIEW, RUSH_SECONDS, TEAM_TIGHT } from './render/camera';
import { bombBounce, lanternSwing } from './render/union-bodies';
import { Effects } from './render/effects';
import { SpectacleView } from './render/spectacle-view';
import { MonsterView } from './render/monster-view';
import * as THREE from 'three';
import { Stage, simToWorld } from './render/scene';
import { World } from './render/world';
import { OwnedKV, SAVE_KEY, loadProgress, resetProgress, saveProgress, type KV } from './save/save';
import { UnionPick, castleAim, fourAwake, canJoin, openBeasts, restGuardians, tickCooldowns } from './sim/unions';
import { CompanionSim, stayHome } from './sim/companions';
import { GAME_DATA } from './sim/data';
import { chaseView, endGlide, launchRush, launchSpeedCap } from './chase';
import { MAX_TAPS, StowGate, YardTally, shotsInAir } from './barrage';
import { STRIKE_AT } from './render/hero-pose';
import { UnionCinema } from './render/union-cinema-view';
import { ownPalette, unionPalette } from './render/union-fx';
import { CLASS_COLORS } from './render/solo-launch';
import { SOLO_HOLD, SOLO_SECONDS as LAUNCH_SECONDS, SOLO_STRIKE, SOLO_WIND, soloGust } from './solo-cinema';
import { BEAM_AT, IGNITE_BURST, IGNITE_DIVE, IGNITE_GLARE, RELEASE_AFTER, assaultOf, coverSeconds, landAt } from './union-cinema';
import { Blackout, FADE_OUT } from './nap';
import { BlackoutLayer } from './ui/blackout-layer';
import { PASS_FROM, RUSH_HIT } from './team-rush';
import { BeastFlight, SQUAD_DAWN, SQUAD_FIRE, SQUAD_MERGE, SQUAD_NIGHT, SQUAD_RATE, SQUAD_WHIP, TEAM_RATE, beastCamera, beastSeconds, squadRelease } from './beast-phase';
import { formationCenter } from './formation';
import { mapClickAction } from './ui/map-aim';
import { Population, type WorldPoint } from './sim/population';
import { FieldLife } from './sim/field-life';
import { COLUMN_TO, YardVisitors } from './sim/yard-visitors';
import { YardSiege } from './sim/yard-siege';
import { YardTurrets } from './sim/yard-turrets';
import { YardGrenades } from './sim/yard-grenades';
import { YardPlace } from './yard-place';
import { Magazines } from './magazine';
import { WONDER_PREFIX, corridorMonsters, normBearing, toWorld } from './sim/field';
import { TrailReveal } from './trail-reveal';
import { timeScale } from './sim/pacing';
import { YardSkills } from './sim/yard-skills';
import { endHorde, timedRaids } from './sim/progress';
import { applySiege, applyDragonFire, applyRaidResult, applyRunResult, buyNode, canBuy, canPullAlarm, flipAlarm, newProgress, pullAlarm, raidReady, setMain, raidNotice, tickRaid, woundDragon, type RaidNoticeState } from './sim/progress';
import { projectileHeight, shotLife } from './sim/projectiles';
import { Rng } from './sim/rng';
import { RaidSim, companionRange, priestZone } from './sim/raid';
import { landmarkAchievements } from './sim/landmark-events';
import { RaidPlace } from './ui/raid-place';
import { PlaceRing, type Arc } from './render/place-ring';
import { bearingTo, handleSpot, panAxis, spinBy } from './ui/raid-place-view';
import { HordeView } from './render/horde-view';
import { RaidItemsView } from './render/raid-items';
import { RaidCombat, raidShot } from './render/raid-combat';
import { RaidScorchView } from './render/raid-scorch';
import { RunSim, shotCorridorHalf } from './sim/run';
import { GoldRate } from './sim/gold-rate';
import { skillReach } from './sim/techniques';
import { Blessings, raidBlessing } from './sim/blessing';
import { BlessingFx } from './render/blessing-fx';
import { BEE_AIM, QUEEN, Swarm, beeReach, beesLeft, catchesBee, downBee, towardBee } from './sim/bees';
import { BeesView, KNOCK_SECONDS } from './render/bees-view';
import { BuffBox, Frenzy, shotHalf, shotTouches, aimGap, underAim, type BoxHit } from './sim/buff-box';
import { RelicShrines } from './render/relic-shrines';
import { BuffBoxView } from './render/buff-box-view';
import { FrenzyFx } from './render/frenzy-fx';
import { AUTO_FIRE_RATIO, MAX_BACKGROUND_SHOTS, autoShotSlots, computeStats, unlockedClasses } from './sim/stats';
import { classOf, copies, hasFacing, itemOf, ownedInstances } from './sim/instances';
import { CLASS_ORDER, ITEM_ORDER, type ClassId, type DragonFlight, type Placeable, type FoeId, type LandmarkDef, type Launch, type Monster, type WonderId, type PartyStats, type Progress, type Projectile, type ShotClass, type SimEvent } from './sim/types';
import { LaunchBeat, TRIO_FINISH, beatSeconds, breaking, cutActProgress, hasTeamCut, spectacleTier, volleyDelay, FOUR_STRIKE, type BeatPhase } from './spectacle';
import { bearingDelta, boostText, CLASS_LABEL, Hud } from './ui/hud';
import { WorldMap } from './ui/world-map';
import { SHOT_REVEAL, loadFog, type Fog } from './sim/fog';
import { coinUrl } from './ui/coin-art';
import { GoldRoll } from './ui/coin-flow';
import { formatDistance } from './ui/format';
import { ResultPanel } from './ui/result';
import { TreeScreen } from './ui/tree';
import { TitleMenu } from './ui/title';
import { TitleSet } from './render/title-set';
import { ARRIVE, LOUNGE, TitleTrip } from './render/title-trip';
import { LANGUAGE_HOME, loadOptions, saveOptions } from './options';
import { availableHouse, houseGoals, type HouseGoals } from './sim/house-styles';
import { applyRelicCooldown, launchBoost, ownedRelics, relicFrom } from './sim/relics';
import { Disco } from './render/disco';
import { CAT_TREES, YardCat } from './render/yard-cat';
import { GiantCat, STIR, WAKE_SECONDS } from './render/giant-cat';
import { wakesCat } from './sim/giant-cat';
import { YardDwarves } from './render/yard-dwarves';
import { BEE_GIFT, GIFT_CARD, TREE_SECONDS } from './render/elves';
import { CAMP_BOOM, CAMP_CHEER, CAMP_GIFT, CAMP_IN, CAMP_LEAVE, CAMP_SECONDS, CAMP_WARM, campCamera } from './render/dwarf-camp';
import { minerRate, Takings } from './sim/dwarf-camp';
import { CAT_HOP_POUNCE, CAT_POUNCE, CAT_WIDTH, catBarred, catReach, TREASURE, type CatRunner } from './sim/cat-dash';
import { CatDashView, DASH_REST, HOP_REST } from './render/cat-dash';
import { CAT_SKINS, catCollection, catRan, catVisited, equipCat, newCat, welcomeCat, type CatSkin } from './sim/cat-skins';
import { HouseStyles } from './ui/house-styles';
import { Codex, relicsUnseen, syncJournal } from './ui/codex';

/** 탑뷰에서 멈춘 동안의 시간 걸음 */
const HALTED_DT = 1e-6;

declare global {
  interface Window { __sceneReady?: boolean; __shotFreeze?: boolean; }
}

/** 습격 화면 확대 범위(카메라 거리 배율) */
/** 가득 모은 한 발이 짧은 한 발보다 더 맞히는 배수 */
const CHARGE_HITS = 9;
/** 마당에 선 포탑의 크기 */
const YARD_GEAR = .5;
/** 합동기의 폭발은 이만큼(초) 보고 나서 넘길 수 있다 */
const UNION_SEEN = 2.2;
const RAID_ZOOM_MIN = .22, RAID_ZOOM_MAX = 1.8;
/** 습격 화면에서 집이 놓이는 가장 높은 자리(화면 세로, -1 아래 끝 ~ 1 위 끝). 아래 막대에 가리지 않을 만큼 위 */
const HOUSE_LOW = -.78;

export interface GameOptions {
  /** 터치 기기(첫 안내 문구를 터치용으로) */
  touch: boolean;
  /** 스크린샷 도구: window.__shotFreeze를 따른다 */
  shot: boolean;
  /** 메인 화면부터 시작한다 */
  title?: boolean;
  /** 이미 보았어도 마왕성에서 집까지 오는 길을 다시 보여 준다(?trip=1). */
  trip?: boolean;
  /** 임시 습격에서 영웅과 방어 물건을 최대로 강화한다. */
  floodMax?: boolean;
  /** 임시 습격을 배치 화면부터: 물건 레벨(1~5). 0이면 곧바로 싸운다. */
  floodPlace?: number;
  /** ?show=raid uses a disposable save and jumps straight to a raid. */
  raidPreview?: boolean;
  /** Preview the new-game comic with temporary progress. */
  openingPreview?: boolean;
  /** 임시 세이브에서 전 스킬과 합동기를 자유롭게 시험한다. */
  fullTest?: boolean;
  /** 컷씬 모아보기의 공격 시안에만 사용한다. */
  chase?: ChasePreview;
  teamInk?: {
    frame(view: SpectacleView, beat: LaunchBeat, strike: number, seconds: number): void;
    joined?(seconds: number): void;
    skip(): void;
  };
  /** ?debug=flood starts a disposable stress-test raid. */
  flood?: FloodSetup;
  onAchievements?: (ids: string[]) => void;
}

/** 한 프레임에 돌리는 고정 단계의 상한(60Hz 기준 프레임당 sim 8초). */
const MAX_STEPS_PER_FRAME = 480;
/** 이 배속을 넘으면 숫자 팝업을 끈다. */
const QUIET_SCALE = 8;
/** 걷기 입력이 속도로 붙는 빠르기(1/초) */
const WALK_RESPONSE = 12;
/** 판이 끝난 뒤 마지막 폭발을 보여 주고 결과를 띄우기까지(실제 초). */
const LINGER_SECONDS = 1.3;
/** 화난 마물이 길로 달려드는 것까지 보는 시간(초). 누르면 넘어간다 */
const ANGRY_SECONDS = 2.8;
/** 그동안 카메라가 공격이 온 길로 물러나는 거리(m): 화난 무리가 쫓아온다 */
const ANGRY_RETREAT = 48;
/** 합동기로 거인의 뼈를 맞혔을 때 폭발을 보여 준 뒤 고양이를 비추기까지(초) */
const CAT_BLAST = 1.2;
/** 하늘에서 합동기로 잡으면 이만큼 폭발을 보여 준 뒤 떨어진다(초) */
const DRAGON_BLAST = .62;
/** 하늘에서 터진 뒤 추적 카메라가 멎는 기울기. 구름과 하늘이 배경에 남는다 */
const SKY_END_TILT = .36;
/** 날아가는 기술을 좌우로 꺾기(지금은 막아 둔다). */
const STEER_ON: boolean = false;
/** 기술 꺾기: 손을 떼면 풀리는 빠르기(1/초), 마우스 1라디안이 미는 몫, 꺾임이 따라오는 빠르기(1/초). */
const STEER_RELAX = 4;
const STEER_MOUSE = 7;
const STEER_RATE = 9;
/** 꺾는 쪽으로 카메라가 도는 각(라디안). */
const STEER_CAMERA = 0.16;
/** 고양이가 이보다 가까이 있으면 화면을 끊지 않고 영웅에게 돌아간다(m) */
const CAT_NEAR = 160;
/** 고양이 둘레 이만큼은 언제나 입체로, 그 너머는 평면 그림으로 그린다(m) */
const CAT_SOLID = 150;
/** 볼거리 연출(초). 세계수는 엘프들이 환호한다 */
const SCENE_SECONDS = 2.8;
const FOE_ALERT: Record<FoeId, string> = { knights: 'Royal Knights!', allKnights: 'The Whole Royal Army!', dragon: 'The Dragon Woke Up!', bones: 'Skeleton Army!' };
/** 마당에서 보이는 공격의 기본 빠르기(m/s). 크기와 잔상도 이 빠르기로 잡는다. */
const YARD_VIEW_SPEED = 40;
/** 마당에서 짧게 쏜 공격의 빠르기(m/s): 검기와 화살은 쏘는 순간 빠르게 뻗는다. */
const yardShotSpeed = (cls: ClassId): number => cls === 'archer' || cls === 'sword' ? launchRush(cls, 0, YARD_VIEW_SPEED) : YARD_VIEW_SPEED;
/** 큰 습격이 오기 이만큼(초) 전부터 멀리 모여든다 */
const GATHER_SECONDS = 25;
/** 큰 습격에 나오는 마물 수의 위아래 한도. 기기가 버거워하면 그 사이에서 줄인다 */
const CROWD_MAX = 6000, CROWD_MIN = 2200;
/** 마당에서 날아가는 공격을 이 거리(m)까지 그린다. */
const YARD_SEEN = 350;
/** 동료의 공격은 카메라 곁에서 쏘므로 기본 크기로 시작해, 쏜 자리에서 이 거리(m) 사이에 제 크기로 자란다. */
const COMPANION_GROW_FROM = 100, COMPANION_GROW_TO = 200;
/** 동시에 날아가는 동료 공격의 최대 수. 넘치면 그 공격은 빈손으로 끝난다. */
const MAX_COMPANION_RUNS = 6;
/** 카메라가 멀리 간 동안 동료가 쏘는 자리: 집 둘레의 반지름(m) */
const COMPANION_RING = 6;
/** 동료 공격이 노리지 않는 것: 이벤트 대상, 볼거리, 마왕, 인간 성, 포탈. 집으로 날아오는 용은 함께 막는다. */
const ordinaryTarget = (m: Monster): boolean => !!m.awake || !m.key.startsWith(LANDMARK_PREFIX) && !m.key.startsWith(WONDER_PREFIX)
  && m.type !== 'demonLord' && m.type !== 'humanCastle' && m.type !== 'portal';
/** 동료 공격 몇 번마다 저장하나. */
const SAVE_EVERY_SHOTS = 5;
const LANDMARK_PREFIX = 'landmark:';
const DEG = Math.PI / 180;

/** 디버그·스크린샷 시나리오용 상태 요약. */
export interface DebugState {
  mode: GameMode; x: number; y: number; aim: number; viewBearing: number; pitch: number;
  charging: boolean; charge: number; zoom: number;
  runs: number; gold: number; best: number; levels: Record<string, number>; unlocked: ClassId[]; main: ClassId | null;
  /** 날고 있는 동료 기술 수, 강조 중인 새 직업 */
  companionShots: number; resting: boolean; fresh: ClassId[];
  /** 마당 밖에 서 있거나 걸어오는 고블린 수 */
  yardGuests: number;
  linger: number | null;
  /** 마당으로 돌아온 뒤에도 날고 있는 공격들이 간 거리(m) */
  stowed: number[];
  simTime: number | null; lead: number | null; lane: number | null; kills: number | null; runGold: number | null;
  scale: number | null; finished: boolean | null;
  frames: number; steps: number; maxStepsInFrame: number; maxFrameDt: number;
  /** 지금까지 판에서 쓴 가장 큰 배속(프레임당 단계 수 한도 확인용) */
  maxRunScale: number;
  /** 마당 구도가 실제로 쓴 용사 가슴의 화면 자리(NDC) */
  heroAnchor: [number, number];
  /** 무기 끝(weaponTip) 소켓을 찾은 용사(발사에 참여하는 직업) */
  weaponTips: ClassId[];
  suspended: boolean; treeOpen: boolean; resultOpen: boolean; quiet: boolean;
  brokenProps: number;
  /** 연출 단계(0..4), 컷인 중인가와 그 진행 */
  tier: number; cutIn: boolean; cutProgress: number;
  /** 발사 박자(컷인 → 공격 박자 → 추적)와 공격 박자가 흐른 실제 초 */
  beat: BeatPhase; beatElapsed: number;
  /** 선두 용사(발사 지점) 가슴이 화면에 비치는 자리(NDC, -1..1) */
  heroNdc: [number, number];
  raidsCleared: number; raidPending: boolean; raidElapsed: number;
  cleanup: { classes: ClassId[]; remaining: number };
  demonLordDefeated: boolean;
  /** 습격 중이면 단계·sim 결과·남은 수·가장 가까운 몬스터(용사 기준 거리·방위) */
  raid: { house: number; fence: number | null; phase: RaidPhase; outcome: 'ongoing' | 'success' | 'fail'; left: number; nearest: number | null; nearestBearing: number | null; time: number } | null;
  /** 결과 패널 종류(닫혀 있으면 null): '' 판, raid-win, raid-fail, ending */
  panel: string | null;
  /** 이번 실행의 플레이 시간(실제 초) */
  playTime: number;
  /** 엔딩이 시작된 뒤 흐른 실제 초(엔딩이 아니면 null) */
  endingTime: number | null;
  /** 마왕성이 무너진 정도(0..1) */
  castleCollapse: number; humanCollapse: number; foe: FoeId | null; wondersDone: string[];
  /** 차지 조준 안내선이 그려지고 있나 */
  guide: boolean;
  /** 합동기: 합류한 동료, 부를 수 있는 동료, 남은 쿨타임(초), 이번 판 합동기의 id(아니면 null), 포즈 연출 남은 초(판이 아니면 null) */
  union: { joined: ClassId[]; ready: ClassId[]; cooldowns: Record<ClassId, number>; run: string | null; pose: number | null };
}

interface RaidState {
  sim: RaidSim;
  clock: RaidClock;
  stepper: FixedStepper;
  previous: Map<number, { d: number; x: number; bearing: number }>;
  pullback: number;
  info: RaidInfo | null;
  /** 처치할 때마다 이미 받은 골드 */
  paid: number;
}

interface RunState {
  sim: RunSim;
  /** 자동 발사만 마당에서 조용히 재생한다. 수동 단발도 같은 화면을 쓴다. */
  automatic?: boolean;
  launch: Launch;
  /** 네 영웅이 곧장 겨눈 성: 마왕성 1, 인간 성 -1, 없으면 0 */
  gate: 1 | -1 | 0;
  stats: PartyStats;
  realElapsed: number;
  /** 기술이 나간 뒤 흐른 시간(초) */
  flown: number;
  /** 정산을 마쳤다. 결과를 보여 주는 동안에도 판은 남아 있지만, 용에게 낸 상처는 이미 진행 상황에 들어갔다. */
  settled?: boolean;
  /** 마당에서 보이는 모습만 용이 있는 하늘로 올라가는 기울기 */
  climb?: number;
  /** 카메라를 마당에 둔 채 쏜 공격. windup: 휘둘러 내보내기까지 남은 초 */
  fromYard?: boolean;
  /** 마당에서 튕긴 화살 */
  bounced?: true;
  windup?: number;
  /** 기술이 다하기 직전의 빠르기(m/s): 끝난 뒤에도 카메라 구도를 지킨다 */
  speed: number;
  /** 마지막에 끝난 기술(하늘로 사라졌으면 null) */
  endCls: ShotClass | null;
  kills: number;
  gold: number;
  scale: number;
  linger: number;
  leadWx: number;
  leadWy: number;
  /** 맨 앞 기술의 높이(m) */
  leadH: number;
  /** 합동기 포즈 연출 남은 실제 초(0이면 끝)와 전체 길이 */
  landmarks: string[];
  /** 이번 판 발사선의 볼거리 */
  wonders: Monster[];
  /** 겨눈 왕벌을 떨어뜨린 뒤 흐른 시간(초)과, 그것이 여왕벌이었나 */
  beeT?: number;
  beesDone?: boolean;
  /** 끝난 자리의 마물이 놀라고 화나 달려오는가. 끝나기 전에는 없다 */
  angry?: boolean;
  /** 고양이를 깨우지 못하는 공격이 뼈를 맞혔다 */
  dozing?: boolean;
  /** 벌이 맞은 자리 */
  beeSpot?: { wx: number; wy: number; h: number };
  /** 이 공격이 용을 맞혔는가, 그 뒤 흐른 시간(초) */
  dragon?: 'hit' | 'fallen';
  dragonT?: number;
  /** 하늘에서 합동기로 잡은 용이 폭발을 다 받고 떨어지기 시작하는 때(dragonT 기준 초) */
  dragonDrop?: number;
  /** 거인의 뼈를 맞힌 뒤 흐른 초. 합동기 폭발이 먼저 보여야 하면 음수에서 시작한다 */
  catT?: number;
  /** 드워프들의 모닥불에 불이 닿은 뒤 흐른 초(합동기 폭발이 먼저면 음수에서 시작)와, 답례로 받을 골드 */
  campT?: number;
  campGold?: number;
}

/** 첫 화면에서 마왕성부터 물러나는 길을 이미 보았다 */
const TRIP_KEY = 'lazyhero.title-trip.v2';
/** 첫 화면에서 집고양이가 엎드리는 자리(울타리 밖)와 보는 쪽 */
const TITLE_CAT = { x: .2, portraitX: -2.8, y: 35, facing: -2.7 };
const NO_POINTS: readonly { x: number; y: number; h: number }[] = [];

/** 몬스터 하나가 마당에 닿을 때의 흔들림 */
const LEAK_SHAKE = 0.06;
/** 판에서 몬스터 하나가 터질 때 튀어나오는 금화 수(습격은 하나) */
const KILL_COINS = 3;
/** 습격에서 동료를 고른 뒤 쏘기까지 기다리는 시간(초) */
const RAID_PICK_HOLD = 0.8;

/** 동료 하나가 모일 때마다 마당 카메라가 더 물러나는 몫. */
const GROUP_WIDE = 0.05;

/** 고양이 페이지에서 고르는 장면: 뼈에서 불러오기, 고양이로 공격하기 */
export type CatScene = 'wake' | 'attack';

/** 컷씬 모아보기에서 고르는 장면. siege: 인간 성이 무너진다, siege_weak: 힘이 모자란다, rebuff_*: 혼자 쏜 공격이 마왕성의 결계에 막힌다 */
export type PreviewScene = 'hire' | 'guardian' | 'attack' | 'ending' | 'siege' | 'siege_weak' | 'rebuff_sword' | 'rebuff_archer' | 'rebuff_mage' | 'dragon_hunt' | 'dragon_fire' | 'tree_bee' | 'dwarf_fire' | 'knights' | 'sky_four' | 'sky_solo';

export class Game {
  readonly progress: Progress;
  private readonly data = GAME_DATA;
  private readonly stage: Stage;
  private readonly world: World;
  private readonly rig: CameraRig;
  private readonly party: Party;
  private readonly view: MonsterView;
  private visitors: YardVisitors;
  private population: Population;
  /** 고양이로 돌아다닐 때 둘레의 몬스터가 사는 모습 */
  private life!: FieldLife;
  private tracked?: WorldPoint;
  /** Archer lock-on on a found chest: aims at its fixed spot until the chest is opened. */
  private trackedSpot?: { id: string; x: number; y: number };
  private worldSaveTimer = 0;
  private readonly effects: Effects;
  private readonly spectacle: SpectacleView;
  /** 디버그로 고정한 연출 단계(null이면 진행에서) */
  private debugTier: number | null = null;
  /** 디버그: 이 반지름 이상 몬스터를 처치하면 frames 프레임 뒤 스크린샷용으로 루프를 멈춘다 */
  /** 인간 성이 무너지는 중 */
  /** 비행을 멈추지 않고 필드에서 동시에 재생하는 랜드마크 반응. */
  private readonly reactions = new Map<WonderId, { state: 'hit' | 'fallen'; t: number }>();
  private freezeOnKill: { radius: number; frames: number; kills: number } | null = null;
  private freezeCountdown = -1;
  /** 디버그: 발사 박자가 이 단계(그리고 공격 박자면 이만큼 흐른 뒤)에 이르면 그 프레임을 그리고 루프를 멈춘다 */
  private freezeAtBeat: { phase: BeatPhase; after: number } | null = null;
  /** 디버그: 합동기 포즈가 k(0..1)만큼 흐르면 / 합동기가 터지고 frames 프레임 뒤에 루프를 멈춘다 */
  private freezeUnion: { pose: number } | { blast: number } | { beast: number } | null = null;
  /** 디버그: 프레임 dt를 이 값(초)으로 고정한다(느린 스크린샷 환경에서 박자를 프레임 단위로 재현) */
  private debugDt: number | null = null;
  /** 발사 박자: 컷인 → 공격 박자(마당 카메라가 파티의 공격 동작을 붙잡는다) → 추적 카메라 */
  private readonly beat = new LaunchBeat();
  /** 이번 발사 박자에서 기술이 나가는 때(초) */
  private strikeAt = STRIKE_AT;
  /** 발사 박자에서 sim의 기술이 출발하는 때(초). 3인의 마무리만 휘두르는 때보다 늦다 */
  private launchAt = STRIKE_AT;
  /** 넷이 함께 쏘는 컷인이 곧바로 비행으로 이어진다 */
  private joint = false;
  private struckAt = -1;
  private readonly beastFlight = new BeastFlight();
  /** 지금 비추는 신수의 번째(바뀌는 순간 화면을 친다) */
  private beastShot = -1;
  /** 이번 프레임에 이펙트·몬스터 움직임에 쓰는 dt(판에서는 컷인·멈춤으로 늘인 시간) */
  private stepX = 0;
  private stepY = 0;
  private fxDt = 0;
  /** 탑뷰에서 쏘거나 걸어 다시 흐르게 했다. 내려오면 풀린다 */
  private resumed = false;
  /** 탑뷰로 올라서면 멈춘다. 쏘거나 걸으면 흐르고, 포탑이나 동료를 들고 있는 동안에는 늘 멈춘다 */
  private halted = false;
  /** 합동기의 발동·발사·명중을 세계 안에서 찍는 카메라와 이펙트 */
  private readonly cinema!: UnionCinema;
  /** 판이 끝나고 까매졌다가, 이불 덮고 자는 모습을 잠깐 비추고 밝아진다 */
  private readonly blackout = new Blackout();
  private readonly blackoutLayer: BlackoutLayer;
  private readonly yardTally = new YardTally();
  /** auto는 마당에서 바로 쏜 공격으로, 연속공격 한도와 별개다. */
  private stowed: { run: RunState; stepper: FixedStepper; auto: boolean }[] = [];
  /** 동료가 쏜 실제 공격(판으로 세지 않고, 잡은 만큼만 번다) */
  /** 영웅마다 최근에 번 초당 골드(초상화 위에 보인다) */
  private readonly goldRate = new GoldRate();
  /** 성직자의 축복(마당에서 흐르는 시계)과 그 연출 */
  private readonly blessings = new Blessings();
  private blessingFx!: BlessingFx;
  private readonly buffBox: BuffBox;
  private readonly frenzy: Frenzy;
  private boxView!: BuffBoxView;
  private readonly skyRoad: SkyRoad;
  private shrines!: RelicShrines;
  private frenzyFx!: FrenzyFx;
  /** 플레이어의 기술이 지난 프레임까지 나아간 거리(땅의 버프 상자 판정용) */
  private readonly boxSeen = new WeakMap<Projectile, number>();
  private readonly boxAt = new THREE.Vector3();
  private readonly mateSpots: { cls: ClassId; wx: number; wy: number }[] = [];
  private readonly boxDir = new THREE.Vector3();
  private readonly swarm: Swarm;
  private readonly bees: BeesView;
  /** 다음 윙윙 소리까지 남은 초 */
  private buzzIn = 1;
  /** 이번 접속에서 이미 알린 것 */
  /** 동료 성직자가 주인공에게 축복하러 걸어가는 중이면 걸어간 초(아니면 -1) */
  private priestVisit = -1;
  private priestCasting = 0;
  private readonly yardGrenades: YardGrenades;
  private readonly yardSkills: YardSkills;
  private companionRuns: { run: RunState; stepper: FixedStepper }[] = [];
  private readonly stowGate = new StowGate();
  /** 지난 프레임의 습격 예고 단계(뿔피리를 한 번만 울리려고) */
  private raidNoticed: RaidNoticeState | null = null;
  /** 모든 공격이 끝나면 습격을 시작한다 */
  private raidHeld = false;
  /** 집 지키기, 마당의 포탑과 초소, 탑뷰 배치, 연사 탄창 */
  private readonly siege: YardSiege;
  private readonly turrets: YardTurrets;
  private readonly place: YardPlace;
  private readonly magazines: Magazines;
  private rapidWait = 0;
  private rapidNext = false;
  /** 기억해 둔 한 발을 오른쪽 단추로 모은 정도. 왼쪽 클릭이면 0 */
  private rapidRatio = 0;
  /** 위에서 볼 때 커서의 자리(창 px) */
  private cursor: { x: number; y: number } | null = null;
  /** 직접 당긴 알람이 울리는 남은 초. 다 울리면 배치 단계로 간다 */
  private alarmRing = 0;
  /** 날아가는 기술을 꺾는 정도 -1..1(부드럽게)과 그 가운데 마우스가 민 몫 */
  private steer = 0;
  private steerPush = 0;
  /** 컷인·포즈·신수 연출 중 화면 어디든 눌렀다(터치는 판 중 발사 버튼이 없어 발사 입력이 생기지 않는다). Input과 따로 센다. */
  private cutTap = false;
  private readonly hud: Hud;
  /** 전체 지도(M) */
  private readonly worldMap: WorldMap;
  private readonly codex: Codex;
  private readonly yardCat: YardCat;
  private disco?: Disco;
  private readonly giantCat: GiantCat;
  private readonly yardDwarves: YardDwarves;
  private readonly catDash: CatDashView;
  /** 다음 발사는 고양이가 달린다 */
  private catPicked = false;
  /** 고양이가 걷는 쪽(오른쪽, 앞. -1..1) */
  private readonly catMove = { x: 0, y: 0 };
  /** 거인의 고양이가 방금 깨어났다. 마당에 돌아오면 대검을 물고 온다 */
  private catGift = false;
  /** 집 현관 앞이라 상호작용할 수 있다(표시도 이것을 따른다) */
  private atDoor = false;
  /** 상호작용을 눌렀다. 다음 마당 프레임이 받는다 */
  private interact = false;
  private readonly houseStyles: HouseStyles;
  private houseGoals: HouseGoals;
  /** 지도 안개: 기술이 날아간 길을 따라 밝혀진다 */
  private fog: Fog;
  /** 기술마다 지난 프레임의 세계 위치(그 사이 길을 밝힌다) */
  private trail = new TrailReveal();
  private readonly input: Input;
  private readonly resultPanel: ResultPanel;
  private readonly goldRoll = new GoldRoll(() => { this.audio.play('coin', .1); this.hud.pulseGold(); });
  private readonly coinAt = new THREE.Vector3();
  private readonly killAt = { wx: 0, wy: 0, h: 0 };
  private readonly raidPlace: RaidPlace;
  private readonly horde: HordeView;
  private readonly raidItems: RaidItemsView;
  private readonly raidScorch: RaidScorchView;
  private readonly raidCombat: RaidCombat;
  private readonly padAt = new THREE.Vector3();
  private readonly placeRing: PlaceRing;
  private tree: TreeScreen | null = null;
  private finale: Finale | RoyalMarch | Siege | Rebuff | DragonRaze | null = null;
  /** 막힌 장면이 끝난 뒤 이어서 할 정산(새 기록 창, 판 보고) */
  private afterCut: { report: () => void; best: boolean } | null = null;
  /** 한가운데 경고를 걷을 때까지 남은 시간(초) */
  private alertLeft = 0;
  /** 용이 깨어났다는 알림까지 남은 시간(초). 결과 창에 가리지 않게 마당에 돌아온 뒤에 센다. */
  private dragonNews = 0;
  private readonly reveals: Reveal[] = [];
  private unlocks?: Unlocks;
  private intro: Opening | null = null;
  /** 메인 화면(게임에 들어가면 null). out: 떠나기 시작하고 흐른 시간(초) */
  /** army: 지나오는 길에 세운 마왕군을 아직 보이는 중, clash: 결계를 빠져나온 소리를 냈나 */
  private title: { menu: TitleMenu; set: TitleSet; trip: TitleTrip; out: number | null; fresh: boolean; army: boolean; clash: boolean; landed: boolean } | null = null;
  private readonly options;
  private readonly audio: GameAudio;
  private readonly sounds: SoundDirector;
  private lastVolume = { volume: .7, music: .7, ambience: .7, uiVolume: .7 };
  private readonly flow: GameFlow;
  private readonly guide: AimGuide;
  private readonly chestPts: { x: number; y: number; h: number }[] = [];
  private readonly stepper: FixedStepper;
  private stats: PartyStats;
  private unlocked: ClassId[];
  private x: number;
  private y: number;
  private aim: number;
  private viewBearing: number;
  /**
   * 세로 조준(라디안, 위 +): 카메라가 보는 높낮이. 발사 높낮이는 이것을 수평 보정(firedPitch)한 값이다
   * (보정 띠 안이면 수평). 흔들림이 없어 카메라·조준점과 발사가 같은 값을 쓴다. 판이 끝나도 유지한다.
   */
  private pitch = 0;
  private zoom = 0;
  private charge = 0;
  private run: RunState | null = null;
  private raid: RaidState | null = null;
  private readonly resetSlots = new Set<ClassId>();
  private readonly reportedAchievements = new Set<string>();
  /** 지금(또는 마지막) 결과 패널이 보여 주는 것 */
  private resultKind: ResultKind = 'run';
  /** 엔딩이 시작된 뒤 흐른 실제 초(엔딩이 아니면 -1) */
  private endingT = -1;
  /** 이번 실행의 플레이 시간(실제 초, 저장하지 않는다) */
  private playTime = 0;
  /** 디버그: 엔딩이 이만큼(실제 초) 흐르면 그 프레임을 그리고 루프를 멈춘다(null이면 끔) */
  private freezeAtEnding: number | null = null;
  /** 디버그: 자동 발사 노드를 샀어도 자동 발사를 끈다(가만히 지켜보는 스크린샷 시나리오용) */
  private debugNoAutoFire = false;
  /** 디버그: 습격 sim 배속(느린 스크린샷 환경용) */
  private raidScale = 1;
  /** 습격 카메라가 따라가는 무리 앞머리 거리(m, 부드럽게) */
  private raidFront = 110;
  /** 멀리 배치한 영웅과 장치까지 전투 화면에 담는 데 필요한 전경 비율 */
  private raidExtent = 0;
  /** 습격 화면 확대(1 = 기본, 작을수록 가까이) */
  private raidZoom = 1;
  private readonly raidPivot = new THREE.Vector3();
  private readonly pinch = new Map<number, { x: number; y: number }>();
  private pinchDist = 0;
  /** 스크린샷용: 다음 습격들의 마릿수(소프트웨어 렌더링에서 수만 마리는 너무 느리다). null이면 실제 */
  private debugCount: number | null = null;
  /** 다음 발사에 합류할 동료 고르기 */
  private readonly pick = new UnionPick();
  private readonly raidUnionDelay = new RaidUnionDelay(RAID_PICK_HOLD);
  private readonly spots: { cls: ClassId; wx: number; wy: number }[] = [];
  private readonly poseEye = new THREE.Vector3();
  private readonly poseLook = new THREE.Vector3();
  private pendingEndingClose = false;
  /** 새 기록 창을 닫았다(다음 프레임에 화면을 까맣게 덮기 시작) */
  private pendingBestClose = false;
  /** 새 기록 창을 닫은 뒤 까매질 때까지 남은 초(0보다 크면 기다리는 중) */
  private bestLeave = 0;
  private pendingTreeClose = false;
  private usingTouch = false;
  private readonly doubleTap: DoubleTap;
  private companionSim: CompanionSim;
  /** 동료가 쏜 보여 주기용 기술 */
  /** 이 프레임에 마당에서 보이는 공격(내 짧은 공격과 동료의 공격). 날고 있는 판에서 베껴 온다. */
  private companionShots: Projectile[] = [];
  private companionShotId = 0;
  private unsavedShots = 0;
  /** 새로 고용해 아직 눌러 보지 않은 직업(초상화 강조) */
  private readonly fresh = new Set<ClassId>();
  private last = -1;
  private frames = 0;
  private stepsTotal = 0;
  private maxStepsInFrame = 0;
  private maxRunScale = 1;
  private maxFrameDt = 0;

  /** 이번 실행에서 쏜 횟수(태양의 펜던트) */
  private shotNo = 0;
  /** 광부가 캤지만 아직 1골드가 안 된 몫 */
  private mined = 0;
  private readonly takings = new Takings();
  /** 저장소(다른 탭·도구가 바꿨는지 알 수 있게 감싼다) */
  private readonly kv: OwnedKV;

  constructor(canvas: HTMLCanvasElement, private readonly uiRoot: HTMLElement, kv: KV, private readonly opts: GameOptions) {
    this.kv = new OwnedKV(kv);
    const b = this.data.balance;
    this.options = loadOptions(kv);
    setLanguage(this.options.language);
    this.audio = new GameAudio(this.options.volume, this.options.music, this.options.ambience, this.options.uiVolume);
    this.sounds = new SoundDirector(this.audio);
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'KeyV' || e.repeat || e.altKey || e.ctrlKey || e.metaKey || this.title || this.houseStyles.isOpen) return;
      const { volume, music, ambience, uiVolume } = this.options;
      const mute = volume > 0 || music > 0 || ambience > 0 || uiVolume > 0;
      if (mute) this.lastVolume = { volume, music, ambience, uiVolume };
      Object.assign(this.options, mute ? { volume: 0, music: 0, ambience: 0, uiVolume: 0 } : this.lastVolume);
      this.applyOptions();
      this.tree?.syncOptions();
    });
    window.addEventListener('keydown', (e) => {
      if (e.repeat || e.altKey || e.ctrlKey || e.metaKey || this.houseStyles.isOpen) return;
      if (this.rig.followingKnights && ['Space','Enter','Escape'].includes(e.code)) {
        e.preventDefault();
        this.rig.royalTime = Infinity;
        return;
      }
      if (this.finale && !this.resultPanel.isOpen && ['Space', 'Enter', 'Escape'].includes(e.code)) {
        e.preventDefault();
        this.finale.skip = true;
        return;
      }
      if (this.unlocks?.playing && ['Space', 'Enter', 'Escape'].includes(e.code)) {
        e.preventDefault();
        this.unlocks.skip = true;
        return;
      }
      if (this.intro) {
        if (['Space', 'Enter', 'Escape'].includes(e.code)) {
          e.preventDefault();
          this.intro.key(e.code);
        }
        return;
      }
      if ((e.code === 'KeyQ' || e.code === 'KeyE') && this.rig.free && this.flow.mode === 'yard' && this.place.spin(e.code === 'KeyE' ? 1 : -1)) return;
      if (e.code === 'KeyM') this.toggleMap();
      else if (e.code === 'KeyC' && !e.repeat) this.toggleCodex();
      else if (e.code === 'KeyX' && !e.repeat) this.toggleScenes();
      else if (e.code === 'KeyZ') this.toggleAlarm();
      else if (e.code === 'KeyR') { if (!e.repeat && this.alarmInReach()) this.hud.slash(); }
      else if (['Minus', 'NumpadSubtract', 'Equal', 'NumpadAdd'].includes(e.code)) this.zoomMinimap(/^(Minus|NumpadSubtract)$/.test(e.code) ? -1 : 1);
      else if (e.code === 'KeyE') this.interact = this.atDoor;
      else if (e.code === 'Escape' && this.codex.isOpen) { e.preventDefault(); this.closeCodex(); }
      else if (e.code === 'Escape' && this.worldMap.isOpen) { e.preventDefault(); this.closeMap(); }
    });
    this.bindRaidZoom();
    this.progress = loadProgress(this.kv, this.data);
    this.reportAchievements();
    if (opts.flood) {
      this.progress.runs = 4 + opts.flood.variant;
      this.progress.foePending = opts.flood.foe;
      Object.assign(this.progress.levels, floodLevels(this.data, opts.floodPlace, opts.floodMax));
    }
    if (opts.fullTest) this.prepareFullTest();
    this.houseGoals = this.readHouseGoals();
    const equipped = availableHouse(this.options.houseSkin, this.houseGoals);
    if (equipped !== this.options.houseSkin) {
      this.options.houseSkin = equipped;
      saveOptions(this.kv, this.options);
    }
    syncJournal(this.progress, this.data);
    this.fog = loadFog(this.progress.fog, this.data);
    this.buffBox = new BuffBox(this.data.balance.buffBox, Math.random);
    this.swarm = new Swarm(this.data, Math.random);
    this.frenzy = new Frenzy(this.data.balance.buffBox);
    this.stats = computeStats(this.progress, this.data);
    this.unlocked = unlockedClasses(this.progress, this.data);
    const start = startPose(b);
    this.x = start.wx;
    this.y = start.wy;
    this.aim = this.viewBearing = start.bearing;
    this.companionSim = new CompanionSim(this.data);
    this.doubleTap = new DoubleTap(b.input.doubleTapSeconds);
    this.flow = new GameFlow(b, new Rng(0x1a2b3c ^ this.progress.runs));
    this.stepper = new FixedStepper(1 / b.simHz, MAX_STEPS_PER_FRAME);

    this.stage = new Stage(canvas);
    this.yardCat = new YardCat(this.stage.origin);
    this.yardCat.barred = (wx, wy) => catBarred(wx, wy, this.data);
    this.yardCat.ground = (wx, wy) => this.world.wonders.ground(wx, wy);
    this.yardCat.onBound = down => { if (down) { this.rig.shake(.12); this.audio.play('stone', .14, .7); } else this.audio.play('catPounce', .3); };
    this.yardDwarves = new YardDwarves(this.stage.origin);
    this.yardDwarves.onStrike = () => this.audio.play('stone', .07, 1.9, .3);
    this.giantCat = this.makeGiantCat();
    this.catDash = new CatDashView(this.stage.origin);
    this.catDash.ground = this.yardCat.ground;
    this.catDash.onVoice = kind => this.audio.play(kind === 'meow' ? 'catMeow' : 'catPounce', kind === 'meow' ? .7 : .5);
    this.catDash.onLand = force => { this.rig.shake(.12 + .5 * force * force); this.audio.play('stone', .16 + .36 * force, .6); };
    this.world = new World(this.stage, this.data);
    this.world.wonders.dragon.onFallBeat = beat => {
      if (this.run?.dragon !== 'fallen' || this.finale) return;
      if (beat === 'crash') {
        this.rig.shake(.55);
        this.audio.play('stone', .59, .69);
      } else {
        this.audio.play('best', .36, 1.16);
        this.audio.play('coin', .58, 1.1);
      }
    };
    void this.world.setHouseSkin(this.options.houseSkin);
    this.world.setRelics(ownedRelics(this.progress, this.data).map(r => r.id));
    this.rig = new CameraRig(this.stage, { ...b.camera, aimHeight: b.shot.launchHeight });
    this.rig.userShake = this.options.shake;
    this.party = new Party(this.stage, b);
    this.blessingFx = new BlessingFx(this.stage);
    this.boxView = new BuffBoxView(this.stage);
    this.bees = new BeesView(this.stage);
    this.skyRoad = new SkyRoad(this.stage.origin);
    this.shrines = new RelicShrines(this.stage, this.data);
    this.frenzyFx = new FrenzyFx(this.stage);
    this.blessingFx.setLevels(this.data.nodes, this.progress.levels);
    this.view = new MonsterView(this.world.field, this.data, this.world);
    this.population = new Population(this.data, this.progress.population, this.progress.landmarksDone);
    this.view.population = this.population;
    this.view.life = this.life = new FieldLife(this.population, this.data.balance.cellSize);
    this.life.onTreasure = this.onTreasure;
    this.yardCat.trees = this.world.yardObstacles(CAT_TREES);
    this.visitors = new YardVisitors(this.data, this.world.yardObstacles(COLUMN_TO), this.population, this.progress.population);
    this.view.setVisitors(this.visitors.guests);
    this.magazines = new Magazines(b.input.rapid);
    this.siege = new YardSiege(this.data, () => this.fog);
    this.siege.firstRoads(this.progress.population?.roads, this.progress.bestDistance <= 0);
    this.siege.onRail = (i) => { this.world.dropRail(i); this.rig.shake(.12); this.audio.play('wood', .5, .7); };
    this.siege.onCue = (cue) => {
      if (cue === 'bite') this.audio.play('wood', .16, .8 + Math.random() * .5);
      else if (cue === 'fall') { this.rig.shake(.8); this.spectacle.flash(.3); this.audio.play('house', .7); this.audio.play('wood', .6, .6); }
    };
    this.siege.onThorn = (e, m) => {
      this.progress.gold += e.gold;
      this.turrets.onStrike?.(m, Math.atan2(m.wx, m.wy), .14);
    };
    this.turrets = new YardTurrets(this.data, () => this.progress);
    this.turrets.onStrike = (m, bearing, share) => {
      this.view.defenseImpact(m, bearing, share);
      this.sounds.impact(m.alive ? 'hit' : 'pop', m.wx - this.rig.focusX, m.wy - this.rig.focusY,
        this.rig.free ? this.rig.viewYaw : this.viewBearing, true);
    };
    this.yardGrenades = new YardGrenades(this.data);
    this.yardGrenades.onStrike = this.turrets.onStrike;
    this.yardSkills = new YardSkills(this.data);
    this.yardSkills.onStrike = this.turrets.onStrike;
    this.yardSkills.onKnight = (e) => { if (this.flow.mode === 'yard') this.effects.onEvent(e, []); };
    this.yardSkills.onBounce = (x0, y0, x1, y1) => {
      if (this.flow.mode !== 'yard' || Math.hypot(x1, y1) > 200) return;
      this.effects.bounced(x0, y0, x1, y1);
      const { volume, pan } = this.yardSound(x1, y1);
      this.audio.play('slice', .05 * volume, 1.9, pan);
    };
    this.yardSkills.spawn = (launch, stats) => {
      if (this.companionRuns.length >= MAX_COMPANION_RUNS) return undefined;
      const sim = this.worldRun(launch, stats, [], this.progress.landmarksDone, ordinaryTarget);
      const run = this.yardRunState(sim, launch, stats);
      run.bounced = true;
      this.companionRuns.push({ run, stepper: new FixedStepper(1 / this.data.balance.simHz, MAX_STEPS_PER_FRAME) });
      return sim;
    };
    this.siege.onHorde = (held) => {
      if (held === null) { this.hud.cheer('Rush hour!', 'They pour down every open road', true); this.audio.play('raidHorn', .6); return; }
      endHorde(this.progress, held, this.data);
      if (held) { this.hud.cheer('Raid held off!', '', false); this.audio.play('best', .5); }
      this.save();
    };
    this.turrets.settle(this.world.yardSolids());
    this.party.stations = this.turrets.posts;
    this.party.slide = (x, y) => this.turrets.slide(x, y);
    this.effects = new Effects(this.world.field, this.rig, this.world, this.view);
    this.view.onStep = (x, y, size) => this.effects.step(x, y, size);
    this.view.onDefeat = (x, y, h) => this.effects.defeat(x, y, h);
    this.effects.onJoin = () => {
      this.audio.play('blast', .42, 1.3);
      this.audio.play('pulse', .4, .9);
      if (this.run) this.opts.teamInk?.joined?.(this.run.realElapsed);
    };
    this.view.onScatter = (x, y, h, color, kind, size) => this.effects.scatter(x, y, h, color, kind, size);
    this.effects.onStain = (x, y, r, dye) => this.view.stain(x, y, r, dye);
    this.effects.iced = () => this.frozenFoes();
    this.view.onThud = (x, y, size, hit, heavy) => this.effects.thud(x, y, size, hit, heavy);
    this.view.zeal = cls => this.effects.zeal(cls);
    this.effects.accent = cls => {
      if (this.run?.automatic) return;
      if (cls === 'sword') this.audio.play('slice', .28, .81);
      if (cls === 'archer') this.audio.play('rush', .22, 1.42);
      if (cls === 'mage') this.audio.play('hit', .32, .72);
      if (cls === 'priest') this.audio.play('sanctuary', .25, 1.24);
    };
    this.effects.impact = (kind, x, y) => {
      this.sounds.impact(kind, x - this.rig.focusX, y - this.rig.focusY, this.viewBearing);
    };
    this.spectacle = new SpectacleView(this.stage, this.rig, this.party, b.spectacle);
    this.spectacle.lineColor = () => this.effects.lineColor();
    this.cinema = new UnionCinema(this.stage, this.rig, this.party, b.spectacle);
    // 폭발의 첫 박자는 명중 소리(unionStrike)가 맡고, 뒤따르는 박자마다 하나씩 더 터진다. 3인은 갈수록 낮고 크게 울린다
    this.cinema.onBlast = (count, beat) => {
      if (count === 3) this.audio.play('blast', .42 + .1 * beat, 1.2 - .22 * beat);
      else if (beat) { this.audio.play('blast', .62, count === 4 ? .6 : .8); this.audio.play(count === 4 ? 'castle' : 'pulse', .5, count === 4 ? .65 : .7); }
    };
    this.horde = new HordeView(this.stage);
    this.raidItems = new RaidItemsView(this.stage);
    this.raidCombat = new RaidCombat(this.stage.origin, this.audio);
    this.raidScorch = new RaidScorchView(this.stage.origin);
    this.guide = new AimGuide(this.stage, b.shot);
    this.effects.life = (p) => shotLife(p, this.run?.stats ?? this.stats);
    this.effects.setLaunchOrigin((cls, out) => this.party.weaponTip(cls, out));
    uiRoot.style.setProperty('--coin', `url(${coinUrl()})`);      // 골드 칸의 금화 그림(hud.css)
    this.hud = new Hud(uiRoot, { maxDistance: b.roadLength, wards: this.data.zones.gatekeepers, sectors: this.data.sectors, onSlot: (slot) => this.input.tapSlot(slot), onTree: () => this.input.tapTree(), onMap: () => this.toggleMap(), onCodex: () => this.toggleCodex(), onScenes: () => this.toggleScenes(), onHung: () => this.audio.play('upgrade', .3), onAlarm: () => this.toggleAlarm(), raidPull: b.raid.pull, onSlash: () => this.audio.play('slice', .3, 1.25), onPull: () => this.pullRaid(), onInteract: () => { this.interact = this.atDoor; } });
    this.worldMap = new WorldMap(uiRoot, this.data);
    this.worldMap.onDismiss = () => this.closeMap();
    this.codex = new Codex(uiRoot, this.data);
    this.codex.onDismiss = () => this.closeCodex();
    this.codex.onMap = def => this.worldMap.knows(def, this.fog);
    this.codex.onShow = def => { this.closeCodex(); this.toggleMap(); this.worldMap.point(def); };
    this.houseStyles = new HouseStyles(uiRoot, (skin, cat) => {
      if (cat && equipCat(this.progress, cat)) {
        this.yardCat.dress(cat);
        this.save();
        this.audio.play('tap', .36);
      }
      if (skin && this.houseGoals[skin].unlocked && skin !== this.options.houseSkin) {
        this.options.houseSkin = skin;
        saveOptions(this.kv, this.options);
        this.audio.play('tap', .36);
      }
      // 시작할 때 모델을 받지 못했다면 선택창에서 다시 읽은 외장을 복원한다.
      void this.world.setHouseSkin(this.options.houseSkin);
      this.input.resume();
      this.last = -1;
    });
    this.worldMap.density.snapshot = () => this.population.census(this.visitors.guests.map(g => g.monster), this.raid?.sim.monsters ?? []);
    this.worldMap.onAim = (x, y) => {
      if (this.flow.mode !== 'yard') return;
      this.closeMap();
      this.clearLock();
      this.pitch = 0;
      this.aim = this.viewBearing = normBearing(Math.atan2(x - this.x, y - this.y));
    };
    this.worldMap.density.onPortal = (x, y) => this.worldMap.onAim?.(x, y, 'Monster Rift', undefined, 'Full charge or team attack');
    this.worldMap.onLock = (x, y, id, kind) => {
      if (this.flow.mode !== 'yard') return true;
      const lock = mapClickAction(this.party.main) === 'lock';
      if (!lock && kind !== 'chest') return false;
      this.closeMap();
      this.clearLock();
      if (lock) { this.trackedSpot = { id, x, y }; this.trackMonster(); }
      else this.turnToward(x, y);
      return true;
    };
    this.worldMap.density.onTarget = target => {
      if (this.flow.mode !== 'yard') return;
      this.closeMap();
      this.clearLock();
      if (mapClickAction(this.party.main) === 'lock') { this.tracked = target; this.trackMonster(); return; }
      if (!this.population.alive(target.id)) return;
      const at = this.visitors.guests.find(g => g.monster.worldId === target.id)?.monster ?? this.population.position(target.id);
      this.turnToward(at.wx, at.wy);
    };
    // 창을 닫을 때 저장한다. 그사이 다른 탭(또는 도구)이 저장을 바꿨으면 덮어쓰지 않는다
    window.addEventListener('pagehide', () => { if (!this.title && !this.intro && !this.kv.changedElsewhere(SAVE_KEY)) this.save(); });
    this.resultPanel = new ResultPanel(uiRoot);
    this.blackoutLayer = new BlackoutLayer(uiRoot);
    this.place = new YardPlace(uiRoot, this.turrets, this.stage.camera, this.audio, () => this.save());
    this.raidPlace = new RaidPlace(uiRoot, b.spectacle.colors, () => this.toggleMap());
    this.placeRing = new PlaceRing(this.stage);
    this.input = new Input({
      target: canvas, uiRoot, initialTouch: opts.touch, turnSpeed: b.camera.turnSpeed, pitchScale: b.camera.pitchScale,
      sensitivity: () => zoomSensitivity(this.zoom, b.camera) * this.options.mouse,
    });
    window.addEventListener('keydown', this.onTreeKey, true);
    window.addEventListener('pointerdown', this.onCutTap, { capture: true, passive: true });
    // 마왕을 이미 쓰러뜨렸으면 마왕성은 무너진 채로
    if (this.progress.demonLordDefeated) this.world.setCastleCollapse(1);
    if (this.progress.castleFallen) this.world.setHumanCollapse(1);
    this.enterYardField();
  }

  /** 로딩 때 지어 둔 엔딩의 방(한 번 쓴다) */
  private lordScene?: LordScene;

  private skipWarmup = false;

  /** 로딩 중 한 번만 예행한다. 시간이 모자라거나 실패하면 첫 화면에 필요한 것부터 그린다. */
  async rehearse(): Promise<void> {
    if (this.opts.shot) return;     // 스크린샷 도구는 느린 소프트웨어 렌더러로 돌아 리허설이 몇 분씩 걸린다
    const scope = new WarmupScope(), deadline = performance.now() + 20_000;
    this.skipWarmup = true;
    try {
      await waitForModels(Promise.all([this.yardCat.prepare(), this.giantCat.prepare(), this.yardDwarves.prepare(), this.world.wonders.camp.prepare()]), 2000);
      if (performance.now() >= deadline) return;
      scope.defer(this.view.prepare());
      if (performance.now() >= deadline) return;
      this.effects.prepare(); this.blessingFx.prepare(); this.raidCombat.prepare(); this.spectacle.prepare();
      this.unlocks ??= new Unlocks(this.stage, this.world, this.party, this.audio, this.uiRoot);
      if (performance.now() >= deadline) return;
      const cache = new PreloadPrograms(this.stage.scene);
      scope.defer(() => { if (this.skipWarmup) cache.dispose(); });
      // 습격 전장과 무리도 미리 본다. 성벽과 집까지 나오는 전장이 가장 많은 것을 쓴다
      const map = this.data.raidMaps.find(m => m.theme === 'kingdom')!, flood = new FloodGrid(map, 0, false, this.data.balance.yardRadius);
      scope.defer(() => this.world.setRaidTerrain(null));
      this.world.setRaidTerrain({ theme: map.theme, seed: 1, bearing: 0, flood });
      scope.defer(() => this.horde.stop());
      this.horde.start([], flood);
      if (performance.now() >= deadline) return;
      const { colors } = this.data.balance.spectacle, tones = CLASS_ORDER.map(c => parseInt(colors[c].slice(1), 16));
      this.lordScene = await rehearse(this.stage, this.world, this.party, this.data, this.effects.lastShot('union')!, tones, [this.unlocks.backdrop], cache, deadline);
      if (this.lordScene) {
        cache.finish(this.stage.renderer.domElement);
        this.skipWarmup = false;
      }
    } catch (err) { console.warn('미리 그려 보지 못해 그대로 시작합니다', err); }
    finally { scope.close(); }
  }

  /** 첫 프레임을 자리 잡아 그리고 프레임 루프를 시작한다. */
  start(): void {
    if (this.opts.flood) {
      this.flow.mode = 'raid';
      this.startRaid(!this.opts.floodPlace);
    } else if (this.opts.raidPreview) {
      this.flow.mode = 'raid';
      this.startRaid();
    } else if (this.opts.openingPreview) this.startOpening();
    else if (this.opts.title) this.openTitle();
    this.tick(1 / 60);
    this.rig.snap();
    if (!this.skipWarmup) {
      try { this.stage.warmUp(() => this.spectacle.warmUp()); }
      catch (err) {
        this.skipWarmup = true;
        console.warn('미리 그려 보지 못해 그대로 시작합니다', err);
      }
    }
    requestAnimationFrame(this.frame);
  }

  private previewEnd?: () => void;
  private blessingPreview?: number;
  private previewMarch = false;

  /** 컷씬 모아보기 전용. 임시 진행에서 실제 합류·각성·발사 경로를 한 번만 재생한다. */
  playPreview(scene: PreviewScene, cast: readonly ClassId[], done: () => void, guardians = 5): void {
    // 신수가 자란 모습을 레벨마다 볼 수 있다
    for (const cls of CLASS_ORDER) this.progress.levels[this.data.balance.union.beasts[cls]] = guardians;
    // 노드를 덜 찍은 네 영웅은 결계를 뚫지 못한다
    if (scene === 'siege_weak') for (const n of this.data.nodes) this.progress.levels[n.id] = Math.max(1, Math.floor(n.maxLevel * .4));
    this.stats = this.partyStats();
    this.audio.unlock();
    this.start();
    this.input.suspend();
    this.previewEnd = done;
    if (scene === 'hire' || scene === 'guardian') {
      this.unlocks ??= new Unlocks(this.stage, this.world, this.party, this.audio, this.uiRoot);
      this.unlocks.start(cast.map(cls => ({ kind: scene, cls })), this.stats.union.beasts ?? [], this.opts.touch, this.stats.union.spiritLevels);
      return;
    }
    this.debugSpectacleTier(4);
    if (cast[0] !== this.party.main) this.applyMain(cast[0]);
    if (scene === 'attack' && cast.length === 1 && cast[0] === 'priest') {
      this.world.setStaging(true);
      this.party.setPose(this.x, this.y, 0);
      this.party.assemble(CLASS_ORDER);
      this.audio.play('ready', .3, 1.14);
      this.previewBlessing(0, 0);
      return;
    }
    for (const cls of cast.slice(1)) this.pick.press(cls, this.progress, this.stats, this.unionLeader);
    if (scene === 'tree_bee') {
      // 여왕벌을 맞히면 날아가는 장면부터 엘프들의 답례까지 이어진다.
      this.progress.bees = 7;
      this.swarm.step(0, [QUEEN]);
      this.bees.update(0, this.swarm.spots, true);
      const shot = towardBee({ ox: this.x, oy: this.y, bearing: 0, chargeRatio: 1, pitch: 0 },
        this.swarm.spots[0], this.data.balance.shot.launchHeight);
      this.aim = shot.bearing;
      this.startRun(shot, false);
      return;
    }
    if (scene === 'dwarf_fire' || scene === 'knights') {
      const camp = this.data.wonders.find(w => w.id === 'dwarf')!;
      const target = scene === 'knights' ? { x: 0, y: -this.data.zones.humanCastleAt } : camp;
      this.debugFire(Math.atan2(target.x - this.x, target.y - this.y), 1);
      return;
    }
    if (scene === 'dragon_hunt' || scene === 'dragon_fire') {
      // 용이 날아오고 있다: 떨어뜨리거나, 집 앞까지 와서 태운다
      const hunt = scene !== 'dragon_fire';
      this.progress.dragon = { t: hunt ? 12 : this.data.balance.dragon.seconds - 3.2, hp: hunt ? .02 : 1e3 };   // 놓치는 장면에서는 아무리 맞아도 버틴다
      const s = dragonAt(this.progress.dragon, this.data);
      this.aim = this.viewBearing = Math.atan2(s.wx, s.wy);
      if (hunt) this.debugFire(this.aim, 1, .34, true);
      return;
    }
    if (scene === 'sky_four' || scene === 'sky_solo') {
      // 일반 시험 발사는 수평 보정하므로 하늘 시연은 비행 궤적을 직접 지정한다.
      this.aim = 324 * Math.PI / 180;
      const end = skyReach(this.stats.flightSpeed, SKY_SECONDS, this.data.balance);
      this.startRun({ ox: this.x, oy: this.y, bearing: this.aim, chargeRatio: 1, pitch: .36,
        sky: { slope: Math.tan(.36), end } }, false);
      return;
    }
    this.debugFire(scene === 'ending' || scene.startsWith('rebuff_') ? 0 : scene === 'siege' || scene === 'siege_weak' ? Math.PI : 324 * Math.PI / 180, 1);
  }

  // 축복은 마당에서 끝나므로 비행 대신 지팡이와 구슬이 닿는 동료를 한 화면에 잡는다.
  private previewBlessing(previous: number, dt: number): void {
    const t = previous + dt, cast = .5, age = t - cast;
    this.blessingPreview = t < 2.25 ? t : undefined;
    const open = THREE.MathUtils.smoothstep(age, -.08, .4);
    const aspect = this.stage.camera.aspect;
    const distance = (3.25 + 4.05 * open + .25 * age) * Math.max(1, 1.45 / aspect);
    this.poseEye.set(-.72 + .72 * t, 1.15 + .96 * open, -distance);
    this.poseLook.set(formationCenter(4) * open, 1.06 + 1.22 * open, 0);
    this.rig.setShot(this.poseEye, this.poseLook, this.x, this.y, 39, .047 * (1 - open));
    this.rig.update(dt);
    this.world.update(this.x, this.y, null);
    this.party.setCharge(age < 0 ? .68 + .32 * t / cast : 0);
    if (previous < cast && age >= 0) this.priestShot(Math.PI / 2, 1, false);
    this.party.update(dt);
    this.blessingFx.update(Math.min(dt, Math.max(0, age)), this.blessings.remaining(),
      cls => this.party.heroSpots(this.spots).find(h => h.cls === cls) ?? null);
    if (this.blessingFx.landed.length) {
      this.opts.teamInk?.joined?.(t);
      for (const cls of this.blessingFx.landed) this.party.flash(cls);
      this.audio.play('lock', .36, 1.35);
    }
    this.opts.teamInk?.frame(this.spectacle, this.beat, cast, t);
  }

  /** 고양이 페이지(cat.html). next: 마당에 돌아오면 시작할 장면 */
  private catShow?: { next: CatScene | null; pace: number };

  /** 고양이 페이지 전용. 임시 진행에서 장면을 골라 본다. */
  showCat(scene: CatScene): void {
    this.audio.unlock();
    this.catShow = { next: scene, pace: this.catShow?.pace ?? 1 };
  }
  /** 재생 빠르기(1은 실제 속도) */
  set catPace(pace: number) { if (this.catShow) this.catShow.pace = pace; }

  private catShowFrame(): void {
    const show = this.catShow!, p = this.progress, scene = show.next;
    // 습격과 용이 끼어들지 않는다
    p.raidPending = false; p.raidElapsed = 0; p.foePending = null; delete p.dragon;
    if (!scene || this.flow.mode !== 'yard') return;
    show.next = null;
    const attack = scene === 'attack';
    p.bestDistance = Math.max(p.bestDistance, this.data.balance.roadLength);
    p.wondersDone = p.wondersDone.filter(w => w !== 'bones');
    delete p.cat;
    if (attack) { p.wondersDone.push('bones'); p.cat = newCat(); }
    this.catGift = false;
    this.giantCat.gone();
    this.yardCat.reset();
    this.applyMain('sword');
    const bones = this.data.wonders.find(w => w.id === 'bones')!;
    this.aim = this.viewBearing = attack ? 0 : Math.atan2(bones.x, bones.y);
    this.pitch = 0;
    this.giantCatFrame(0);
    this.catPicked = attack;
    if (!attack) { this.debugFire(this.aim, 1); return; }
    this.yardCat.update(p, true, 0, 0, this.x, this.y);
    if (this.yardCat.body) this.startCatRun(0, 1);
  }

  // ---------- 프레임 ----------

  private readonly frame = (now: number): void => {
    if (this.previewEnd && this.blessingPreview === undefined && !this.unlocks?.playing && (
      this.opts.chase?.done ? true : this.finale ? this.finale.done :
      this.previewMarch ? this.rig.royalTime >= 7.2 :
      !this.progress.dragon && (this.flow.mode === 'yard' || this.flow.mode === 'result'))) {
      this.audio.setVolume(0);
      this.previewEnd();
      return;
    }
    // 스크린샷 도구(?shot=1)가 찍는 동안은 게임을 멈추고 빈 프레임만 돈다(무거운 렌더가 화면 캡처를 굶기지 않게).
    // 풀리면 그대로 이어서 진행한다. 다른 경우에는 이 전역을 따르지 않는다.
    if (this.opts.shot && window.__shotFreeze) {
      this.last = now;
      requestAnimationFrame(this.frame);
      return;
    }
    // 다음 프레임을 먼저 예약한다: 한 프레임에서 오류가 나도(페이지 오류로 드러난다) 게임이 그 자리에 얼어붙지 않는다
    requestAnimationFrame(this.frame);
    let dt = this.debugDt ?? (this.last < 0 ? 1 / 60 : Math.min(MAX_FRAME_DT, Math.max(0, (now - this.last) / 1000)));
    this.last = now;
    this.maxFrameDt = Math.max(this.maxFrameDt, dt);
    const chase = this.opts.chase;
    if (chase) {
      const quiet = chase.quiet;
      dt = chase.advance(dt, this.spectacle.cutIn.strikeAge, this.cinema.since);
      if (quiet !== chase.quiet) {
        const { volume, music, ambience, uiVolume } = this.options;
        const gain = chase.quiet ? .05 : 1;
        this.audio.setVolume(volume * gain, music * gain, ambience * gain, uiVolume);
      }
      if (!dt) return;
    }
    // 고른 장면이 기다리면 지금 장면을 빨리 넘긴다
    if (this.catShow) for (let n = this.catShow.next ? 5 : 1; n > 0; n--) this.tick(dt * (this.catShow.next ? 1 : this.catShow.pace));
    else this.tick(dt);
    if (this.flow.mode !== 'tree' && !this.worldMap.isOpen && !this.intro) {
      if (!this.title && !this.finale && !this.unlocks?.playing) { this.cinema.tear(dt); this.spectacle.beforeRender(dt); }
      // 발사하는 동안에는 기를 모으는 효과가 무기 끝의 둥근 빛을 대신한다
      if (Number.isFinite(this.soloT)) this.party.hushTrails();
      this.stage.render(this.unlocks?.playing ? this.unlocks.scene : this.finale?.scene);
    }
    if (++this.frames === 3) window.__sceneReady = true;
    if (this.freezeCountdown >= 0 && this.freezeCountdown-- === 0) window.__shotFreeze = true;
    if (this.freezeAtEnding !== null && this.finale && this.finale.time >= this.freezeAtEnding) {
      this.freezeAtEnding = null;
      window.__shotFreeze = true;
    }
    const fu = this.freezeUnion;
    const ur = this.run;
    if (fu && 'pose' in fu && ur?.sim.union && this.spectacle.cutIn.progress >= fu.pose) {
      this.freezeUnion = null;
      window.__shotFreeze = true;
    }
    if (fu && 'beast' in fu && (this.effects.beastAge()?.seconds ?? -1) >= fu.beast) {
      this.freezeUnion = null;
      window.__shotFreeze = true;
    }
    const fb = this.freezeAtBeat;
    if (fb && this.flow.mode === 'run' && this.beat.phase === fb.phase && (fb.phase !== 'beat' || this.beat.elapsed >= fb.after)) {
      this.freezeAtBeat = null;
      window.__shotFreeze = true;
    }
  };

  private tick(dt: number): void {
    // 정지 중에는 해상도 변화만 반영한다. dt=0으로도 예약 발사·입력·장면 전환이 실행될 수 있다.
    if (this.worldMap.isOpen) { this.drawMap(); return; }
    if (this.codex.isOpen || this.houseStyles.isOpen) return;
    const wasClear = this.population.cleared;
    this.updateGame(dt);
    if (!wasClear && this.population.cleared) {
      this.save();
      this.audio.play('victory', .7);
    }
    const windingUp = this.flow.mode === 'run' && !!this.run?.sim.union && !this.finale
      && (this.spectacle.cutting || (this.beat.phase === 'beat' && this.beat.elapsed < this.strikeAt));
    this.audio.score(this.musicScene(), windingUp, this.title?.trip.time);
  }

  private musicScene() {
    if (this.title) return this.title.trip.home ? 'title' : 'reveal';
    if (this.finale instanceof RoyalMarch) return 'raid';
    if (this.finale) return this.finale.atHome ? 'home' : this.finale.hushed ? 'rest' : 'lord';
    if (this.intro || this.unlocks?.playing || this.flow.mode === 'tree') return 'quiet';
    if (this.flow.mode === 'raid') {
      const phase = this.raid?.clock.phase;
      return phase === 'overview' || phase === 'place' ? 'raid' : 'battle';
    }
    if (this.flow.mode === 'run') return this.run?.sim.union ? 'team' : 'flight';
    return this.flow.mode === 'yard' && this.companionSim.loafing ? 'rest' : 'yard';
  }

  private updateGame(dt: number): void {
    if (this.blessingPreview !== undefined) { this.previewBlessing(this.blessingPreview, dt); return; }
    if (this.catShow) this.catShowFrame();
    // 패널을 닫은 키·버튼의 처리기 안이 아니라 여기(다음 프레임)에서 입력을 되살린다
    if (this.pendingTreeClose) { this.pendingTreeClose = false; this.closeTree(); if (!this.unlocks?.playing) this.input.resume(); }
    if (this.unlocks?.playing) {
      if (this.noScenes) this.unlocks.skip = true;
      this.unlocks.update(dt);
      if (this.unlocks.playing) return;
      this.input.resume();
      this.party.setPose(this.x, this.y, this.viewBearing);
      this.rig.setYard(this.x, this.y, this.viewBearing, 0, this.pitch);
      this.rig.snap();
      dt = 0;
    }
    if (this.pendingBestClose) { this.pendingBestClose = false; this.blackout.close(); this.bestLeave = FADE_OUT; }
    if (this.bestLeave > 0 && (this.bestLeave -= dt) <= 0) { this.bestLeave = 0; this.input.resume(); this.dropCut(); this.leaveResult(); }
    if (this.pendingEndingClose) { this.pendingEndingClose = false; this.leaveEnding(); this.input.resume(); }
    if (this.title) {
      this.titleFrame(dt);
      if (this.title || this.intro) return;
      dt = 0;
    }
    if (this.finale) {
      this.finaleFrame(dt);
      if (this.finale) return;
      dt = 0;
    }
    if (this.intro) {
      if (!this.intro.update(dt)) return;
      this.intro = null;
      this.input.resume();
      this.party.setPose(this.x, this.y, this.aim);
      this.rig.setYard(this.x, this.y, this.aim, 0, this.pitch);
      this.rig.snap();
      dt = 0;
    }
    const s = this.input.poll(dt);
    this.usingTouch = s.usingTouch;
    this.blackout.update(dt);
    this.blackoutLayer.update(this.blackout);
    const mode = this.flow.mode;
    // 멈춘 동안에도 카메라와 커서와 배치는 움직인다. 나머지는 0으로 나누지 않을 만큼만 흐른다
    const real = dt;
    if (!this.rig.above) this.resumed = false;
    this.halted = mode === 'yard' && this.rig.free && !this.raidHeld && !this.truce && !this.dragonDown && !this.rig.followingKnights && (this.place.held || !this.resumed);
    this.place.halted(this.halted);
    if (this.halted) dt = Math.min(dt, HALTED_DT);
    this.playTime += dt;
    if (mode === 'tree') return;          // 트리가 열린 동안 게임은 멈춘다(집 정리 시간도)
    if ((mode === 'yard' || mode === 'run') && this.alarmed) tickRaid(this.progress, dt, this.data);
    this.dragonFrame(dt, mode);
    this.fxDt = dt;
    this.goldRate.tick(dt);
    if ((mode === 'yard' || mode === 'run') && this.blessings.step(dt)) this.refreshBlessing();
    if ((mode === 'yard' || mode === 'run') && this.frenzy.step(dt)) { this.refreshBlessing(); this.audio.play('frenzyEnd', .4); }
    if (mode === 'run') this.buffBox.step(dt, this.viewBearing, false);
    this.updateLandmarks(dt);
    // 전장을 살펴보는 동안은 기한이 없다. 기다려서 재사용 대기·청소 시간을 줄이지 않는다.
    const reviewing = this.raid?.clock.phase === 'overview';
    if (!reviewing) tickCooldowns(this.progress, dt);
    if (mode !== 'yard') { this.companionSim.wake(); this.party.setResting(false); this.party.setLoafing(false); }
    const interact = this.interact;
    this.atDoor = this.interact = false;
    if (mode === 'yard') this.yardFrame(s, dt, interact);
    else if (mode === 'run') this.runFrame(s, dt);
    else if (mode === 'raid') this.raidFrame(s, dt);
    else if (mode === 'result') { if (this.run?.sim.cat) this.catFrame(this.run, dt); else if (this.cinema.struck) this.cinema.impact(dt); else this.followLead(dt); this.spectacle.idle(dt); }
    if (this.finale || this.houseStyles.isOpen) return;
    this.giantCatFrame(dt);
    if (mode !== 'raid') { this.takings.tick(dt, this.progress); this.mineGold(dt); }
    // 달리는 동안 몸은 catDash가 움직인다
    const paw = this.catReady ? this.yardCat.spot : null;
    if (!this.run?.sim.cat && this.yardCat.update(this.progress, this.flow.mode === 'yard' && !this.giantCat.giving && !this.catGift, dt, this.viewBearing, this.x, this.y, this.catReady ? this.flow.charging ? Math.max(.001, this.charge) : 0 : undefined, this.catMove) && welcomeCat(this.progress)) {
      this.save();
      this.audio.play('tap', .45);
    }
    if (this.flow.mode === 'yard') this.life.step(dt, this.catReady ? { ...this.yardCat.spot, ready: this.flow.charging ? this.charge : 0, aim: this.viewBearing } : undefined);
    if (paw && this.catReady) {
      const now = this.yardCat.spot;
      this.catFooting(now.wx, now.wy, dt);
      this.newCats(catVisited(this.progress, now.wx, now.wy, this.data));
      if (this.fog.revealSegment(paw.wx, paw.wy, now.wx, now.wy, SHOT_REVEAL)) this.progress.fog = this.fog.encode();
    }
    const hurt = this.progress.cleanup.remaining > 0 || this.siege.house < .995 || this.siege.fence < .995;
    if (this.yardDwarves.update(this.progress, this.flow.mode !== 'raid' && !this.cinema.onStage, this.flow.mode === 'yard', hurt, this.options.houseSkin, dt)) {
      this.progress.miner = true;
      this.save();
      this.audio.play('join', .5);
    }
    this.yardTally.tick(dt, this.stowed.length > 0);
    this.stowedFrame(dt);
    this.companionRunsFrame(dt);
    this.boxShots();
    if (!reviewing) this.cleanupFrame(dt);

    const hud = buildHudView({
      mode: this.flow.mode, bearing: this.viewBearing, progress: this.progress, fog: this.fog, stats: this.stats,
      unlocked: this.unlocked, charge: this.charge,
      run: this.run ? { kills: this.run.kills, gold: this.run.gold, lead: this.run.sim.cat ? Math.hypot(this.run.leadWx, this.run.leadWy) : this.run.sim.leadDistance(), high: this.run.launch.sky ? this.run.leadH : null, fastForward: 1, life: this.run.sim.life() } : null,
      raid: this.raid?.info ?? null, house: this.raid?.sim.house, fence: this.raid?.sim.fence, placing: this.raidPlace.isOpen, joined: this.pick.joined, fresh: [...this.fresh],
    }, this.data);
    if (this.flow.mode !== 'raid') {
      const c = this.progress.cleanup, fixing = c.remaining > 0;
      hud.home = { life: fixing ? 1 - c.remaining / Math.max(1, c.duration || c.remaining) : this.siege.house, fixing };
    }
    if (this.flow.mode === 'yard') {
      hud.sweep = this.scrubbing ? this.swept : undefined;
      hud.cursor = this.rig.free ? this.cursor : null;
      if (!this.scrubbing && !this.catReady) hud.rounds = this.magazines.view(this.stats.main, this.stats);
      hud.fronts = this.siege.roads.map((x) => x.bearing);
      hud.frontAge = this.siege.roadAge;
    }
    hud.roads = this.siege.roads;
    hud.stand = this.stand;
    hud.guests = this.visitors.guests;
    const wyrm = this.progress.dragon && !this.dragonDown ? dragonAt(this.progress.dragon, this.data) : null;
    if (wyrm) hud.flying = { bearing: Math.atan2(wyrm.wx, wyrm.wy), r: Math.hypot(wyrm.wx, wyrm.wy) };
    hud.gold = this.goldRoll.step(hud.gold, real);
    hud.raidGold = this.flow.mode === 'raid' ? this.raid?.paid : undefined;
    hud.buyable = mode === 'yard' ? this.data.nodes.filter((n) => canBuy(this.progress, n.id, this.data)).length : 0;
    hud.canBuy = hud.buyable > 0;
    hud.onTarget = !!this.tracked || !!this.trackedSpot;
    hud.relicsNew = relicsUnseen(this.progress, this.data);
    hud.scenes = this.archerHired ? !this.options.skipScenes : undefined;
    hud.interact = this.atDoor ? 'House style' : undefined;
    if (this.flow.mode === 'yard' && this.castleLock({ ox: this.x, oy: this.y, bearing: this.viewBearing, pitch: 0, chargeRatio: this.charge }, this.stats, this.party.chargers)) {
      hud.teamName = 'Castle locked'; hud.onTarget = true;
    }
    if (this.progress.dragon && !this.dragonDown && this.flow.mode !== 'raid') {
      const s = dragonAt(this.progress.dragon, this.data), bearing = Math.atan2(s.wx - this.x, s.wy - this.y);
      const locked = this.flow.mode === 'yard' && this.aimsAtDragon();
      hud.dragon = { hp: this.dragonLeft, left: s.left, distance: s.r, bearing, locked };
      hud.raidBearing = bearing;
      if (locked) hud.onBox = true;
    }
    if (this.spectacle.squadTransition || this.spectacle.shooting || (this.spectacle.cutting && hasTeamCut(this.spectacle.cutIn.count))) {
      hud.phase = 'hidden';
      if (this.run?.gate === 1) hud.guardianCut = Math.min(1, this.spectacle.panelProgress);
    }
    if (hud.phase === 'yard' && !hud.raid && !hud.teamName) hud.run = this.yardTally.value;
    const stepped = this.party.update(this.cinema.step(dt), this.untilAutoShot);
    this.blessingFx.update(dt, this.flow.mode === 'raid' ? {} : this.blessings.remaining(), (cls) => this.party.heroSpots(this.spots).find((h) => h.cls === cls) ?? null);
    for (const cls of this.blessingFx.landed) this.party.flash(cls);
    const raiding = this.flow.mode === 'raid';
    this.boxView.update(this.fxDt, this.buffBox, !raiding);
    this.beeFrame(dt);
    this.shrines.update(this.fxDt, !raiding);
    this.frenzyFx.update(this.fxDt, raiding ? 0 : this.frenzy.left, this.frenzy.kind, this.party.heroSpots(this.spots));
    if (this.flow.mode === 'yard') {
      hud.boxBearing = this.boxOffScreen();
      hud.onBox ||= this.boxByAim() || (this.stats.main === 'archer' && !this.pick.joined.length && this.beeUnderAim() !== null);
    }
    // 다음 습격 예고. 1분 안으로 들어서는 순간에만 뿔피리가 울린다(저장을 불러온 직후에는 울리지 않는다)
    hud.raidNotice = raiding || !this.alarmed || this.progress.dragon || !this.population.canRaid ? null : raidNotice(this.progress, this.data);
    if (this.raidNoticed === 'calm' && hud.raidNotice?.state === 'soon') this.audio.play('raidHorn', .45);
    this.raidNoticed = hud.raidNotice?.state ?? null;
    const p = this.progress;
    hud.alarm = hud.raidNotice && p.raidSeen && mode === 'yard'
      ? { on: !p.alarmOff, ringing: p.raidPending && hud.raidNotice.state === 'due', ready: canPullAlarm(p), rest: p.raidRest } : null;
    const boost = this.frenzy.boost;
    if (!raiding && this.buffBox.state !== 'waiting') hud.gift = { bearing: normBearing(Math.atan2(this.buffBox.wx - this.x, this.buffBox.wy - this.y)), r: Math.hypot(this.buffBox.wx - this.x, this.buffBox.wy - this.y) };
    hud.frenzy = boost && !raiding ? { left: this.frenzy.left, total: this.data.balance.buffBox.time, sky: this.frenzy.kind === 'sky', text: boostText(boost) } : null;
    hud.blessingColor = this.blessingFx.color;
    hud.blessed = this.flow.mode === 'raid' ? {} : this.blessings.remaining();
    if (stepped && this.flow.mode === 'yard') this.audio.play('step', .2);
    if (this.flow.mode === 'yard') {
      hud.resting = this.party.restingHeroes;
      if (this.party.sweepingMain) hud.cleaning = [this.party.main];
    }
    if (hud.raid && this.raid?.clock.fighting) {
      const { sim, stepper } = this.raid;
      const timers: NonNullable<typeof hud.raid.timers> = new Map();
      hud.raid.timers = timers;
      // 모든 영웅과 방어물은 전투 배속으로 흐른다.
      const seconds = (t: number) => Math.max(0, t - stepper.remainder) / this.raidScale;
      for (const cls of this.stats.active) {
        if (cls === 'priest') continue;
        const haste = this.stats.haste?.[cls] ?? 1;
        const t = sim.secondsToShot(cls) / haste;
        const total = this.data.balance.raid.companionInterval * this.stats.house.tower / haste / this.raidScale;
        timers.set(cls, [{ left: seconds(t), total }]);
      }
      for (const item of ['pillow', 'clock'] as const) {
        const count = copies(this.stats.items?.[item] ?? 0);
        if (count) timers.set(item, Array.from({ length: count }, (_, n) => {
          const t = sim.itemTimer(item, n);
          return { left: seconds(t.left), total: t.total / this.raidScale, ringing: t.ringing };
        }));
      }
    }
    hud.goldRate = this.goldRate.rates();
    hud.miner = !!this.progress.miner && this.flow.mode !== 'raid';
    if (this.progress.cat && this.flow.mode !== 'raid') hud.cat = { picked: this.catReady, skin: this.progress.cat.skin };
    if (this.onCat && this.flow.mode !== 'raid') {
      const { wx, wy } = this.run?.sim.cat ? { wx: this.run.leadWx, wy: this.run.leadWy } : this.yardCat.spot;
      hud.pet = { bearing: Math.atan2(wx, wy), r: Math.hypot(wx, wy) };
    }
    this.hud.update(hud);
    // Wait for visible portraits. Story panels and the projectile camera hide them.
    if (this.resetSlots.size && hud.phase === 'yard' && !this.resultPanel.isOpen
        && !this.raidHeld) {
      const ready = [...this.resetSlots].filter(c => this.progress.cooldowns[c] === 0 && this.stats.active.includes(c));
      if (ready.length) {
        this.hud.cooldownReset(ready, relicFrom('wonder', 'tree', this.data)!);
        this.audio.play('ready', .38, 1.15);
      }
      this.resetSlots.clear();
    }
    this.input.touchButton('tree')?.classList.toggle('glow', hud.canBuy);
    this.rig.update(real);
    this.opts.chase?.frame(this.cinema.since);
    if (this.opts.teamInk && this.run) {
      this.opts.teamInk.frame(this.spectacle, this.beat, this.strikeAt, this.run.realElapsed);
    }
    // 마당 가림: 마당·공격 박자 동안은 파티 전원을, 그 밖에는 초점을 가리지 않게
    const holding = yardViewHeld(mode, this.beat.holdsYard);
    const groupShot = holding && this.party.chargers.length > 1;
    this.world.setStaging(holding && this.cinema.onStage);
    this.world.setFiring(this.flow.mode === 'yard' && (this.flow.charging || this.rapidWait > 0) ? { x: this.stand.wx, y: this.stand.wy, bearing: this.aim } : null);
    this.world.setYardTargets(holding && !this.onCat ? this.party.chestPoints(groupShot ? 0.5 : this.data.balance.camera.frame.chestHeight, this.chestPts) : NO_POINTS, groupShot);
    this.world.raiseFence(mode === 'raid', dt);
    if (mode !== 'raid') this.world.harmFence(this.siege.rails, this.siege.shudder, dt);
    // 하늘로 오르면 지역의 안개를 벗어나 맑은 하늘이 열린다
    const loft = (mode === 'run' || mode === 'result') && this.run?.launch.sky ? Math.min(1, Math.max(0, (this.run.leadH - 60) / 260)) : 0;
    if (mode === 'yard') this.skyRoad.clear();
    else if (mode !== 'run') this.skyRoad.update(null, dt);
    this.world.loft = loft && this.world.loft + (loft - this.world.loft) * (1 - Math.exp(-6 * dt));
    // 추적 구도는 종착점에서도 속도를 유지한다. 실제 비행이 끝나거나 느려지면 바로 근접 모델로 돌아온다.
    const lane = this.rig.lane;
    const chasing = !!lane && mode === 'run' && !!this.run && !this.run.sim.finished && this.run.speed >= 80;
    const fastFlight = chasing && this.fxDt >= dt * .85;
    this.world.wonders.camp.big = this.rig.monsterScale;
    const keep = this.onCat && (mode === 'yard' || mode === 'run') ? CAT_SOLID : 0;
    const outdoors = mode === 'yard' || mode === 'run' || mode === 'result';
    this.world.tracks.update(outdoors ? this.siege.roads : []);
    this.world.bare.value = outdoors ? COLUMN_TO : 0;
    this.world.update(this.rig.focusX, this.rig.focusY, lane, fastFlight, keep,
      mode === 'yard' && this.rig.view > .3, mode === 'run' && this.beastFlight.skippable);
    this.view.lookAhead(lane, fastFlight, this.fxDt);
    this.effects.near = mode === 'yard';
    this.updateGuide(dt);
    this.view.update(this.rig.focusX, this.rig.focusY, this.fxDt, fastFlight, this.rig.monsterScale, chasing, keep);
    this.catNap(dt);
    (this.disco ??= new Disco(this.stage.origin, this.effects)).update(this.fxDt, this.visitors.dancers, this.visitors.danceBeat, mode === 'yard', this.stage.camera);
    if (mode === 'yard') this.effects.stampede(this.visitors.guests, this.rig.focusX, this.rig.focusY, this.fxDt);
    // 습격 중이면 계산 박자 사이를 지난 몫만큼 이어 그린다(경고 중에는 박자가 돌지 않아 0)
    const raid = mode === 'raid' ? this.raid : null;
    this.horde.update(this.fxDt, raid?.stepper.alpha);
    // 무리의 체력 변화를 읽은 프레임에 피격 섬광도 같이 그린다.
    if (raid && (raid.clock.fighting || raid.clock.phase === 'linger')) {
      const active = raid.sim.outcome === 'ongoing';
      this.raidCombat.update(dt, raid.sim, this.stats, this.data, active, active ? raid.stepper.alpha : 1);
    }
    this.effects.update(this.fxDt);
    if (this.run?.gate && !this.run.sim.finished) {
      const { demonLordAt, humanCastleAt } = this.data.zones, { gate } = this.run;
      this.effects.approachGate(gate > 0 ? demonLordAt : humanCastleAt, gate);
    } else if (this.run && !this.run.sim.finished && this.facesCastle(this.run)) {
      this.effects.approachWard(this.run.sim.projectiles[0].id, this.data.zones.demonLordAt, this.data.zones.barrierAt);
    }
    const flying = this.flow.mode === 'run' && this.run?.launch.chargeRatio === 1 && this.beat.phase === 'follow' && !this.run?.sim.finished;
    this.sounds.frame(this.flow.mode === 'yard' ? this.charge : 0, flying ? this.run?.speed ?? 0 : 0, this.effects.quiet);
  }

  private applyOptions(): void {
    this.rig.userShake = this.options.shake;
    this.audio.setVolume(this.options.volume, this.options.music, this.options.ambience, this.options.uiVolume);
    saveOptions(this.kv, this.options);
    this.audio.play('tap', .25);
  }

  // ---------- 메인 화면 ----------

  private openTitle(): void {
    this.input.suspend();
    const p = this.progress, seen = this.kv.getItem(TRIP_KEY) !== null;
    // 성이 무너진 뒤에는 되돌아볼 곳이 없다. 처음 한 번만 마왕성에서부터 온다
    const home = !this.opts.trip && (seen || p.demonLordDefeated) || matchMedia('(prefers-reduced-motion: reduce)').matches;
    const trip = new TitleTrip(this.stage.camera, this.rig, home);
    const spot = LOUNGE.get(this.party.main)!;
    this.x = spot.x;
    this.y = spot.y;
    this.party.sync(this.unlocked, []);
    this.party.setPose(this.x, this.y, this.aim);
    this.party.lounge(LOUNGE);
    // 마당에서 바로 열어도 첫 프레임부터 휴식 자세를 취한다.
    if (home) this.party.update(.4);
    this.world.setTitle(true);
    this.world.showLandmarks(false);
    this.view.setVisitors([]);
    if (!home) {
      if (p.demonLordDefeated) this.world.setCastleCollapse(0);
      // 지나오는 길에는 언제나 온 마왕군이 서 있다. 집에 가까워지면 저장된 무리로 바꾼다
      this.view.population = new Population(this.data);
      this.view.life = undefined;
      this.view.setField(this.fieldSeed(), p.landmarksDone);
    }
    this.title = {
      out: null, fresh: false, trip, set: new TitleSet(this.stage, this.party.members), army: !home, clash: false, landed: false,
      menu: new TitleMenu({
        parent: this.uiRoot, options: this.options, travelling: !home,
        hasSave: p.runs > 0 || p.gold > 0 || Object.values(p.levels).some((n) => n > 0),
        onSkip: () => trip.skip(),
        onListen: this.audio.listening ? undefined : () => this.audio.unlock(),
        onPlay: (fresh) => {
          this.audio.setTitleBreath();
          const t = this.title;
          if (!t) return;
          t.out = 0;
          t.fresh = fresh;
          if (fresh) return;
          this.party.lounge(null);
          // 영웅은 자리에서 일어나 문 앞으로 나서고, 카메라는 그 뒤로 붙는다
          const start = startPose(this.data.balance);
          this.x = start.wx;
          this.y = start.wy;
          trip.leave(() => { this.yardView(); this.rig.snap(); });
        },
        onMove: () => this.audio.play('menuMove'),
        onTap: () => this.audio.play('tap'),
        onOptions: () => this.applyOptions(),
      }),
    };
    if (home) this.titleHome();
  }

  /** 집 앞에 닿았다: 로고와 메뉴가 나온다. */
  private titleHome(): void {
    const t = this.title!;
    t.landed = true;
    this.ownArmy();
    this.kv.setItem(TRIP_KEY, '1');
    t.menu.arrive();
    this.sounds.frame(0, 0, true);
    this.audio.setTitleBreath(() => Math.max(0, t.trip.time - ARRIVE));
  }

  private ownArmy(): void {
    const t = this.title!;
    if (!t.army) return;
    t.army = false;
    if (this.progress.demonLordDefeated) this.world.setCastleCollapse(1);
    this.view.population = this.population;
    this.view.life = this.life;
    this.view.setField(this.fieldSeed(), this.progress.landmarksDone);
  }

  private startOpening(): void {
    this.input.suspend();
    this.input.releasePointer();
    this.intro = new Opening(this.uiRoot, this.audio, tr);
  }

  private titleFrame(dt: number): void {
    const t = this.title!, { trip, menu } = t;
    if (t.out !== null) t.out += dt;
    if (t.out !== null && !t.fresh) {
      const from = LOUNGE.get(this.party.main)!, to = startPose(this.data.balance), k = trip.gone;
      this.party.setPose(this.x = from.x + (to.wx - from.x) * k, this.y = from.y + (to.wy - from.y) * k, this.aim);
    }
    const left = trip.update(dt, this.x, this.y);
    if (left || (t.fresh && menu.leaveFrame(t.out ?? 0))) { this.leaveTitle(t.fresh); return; }
    if (!t.landed) {
      if (trip.home) { this.titleHome(); this.audio.play('pillow', .24, .85); }
      else {
        this.sounds.frame(0, trip.speed, true);
        if (!t.clash && trip.y < this.data.zones.barrierAt) { t.clash = true; this.audio.play('wardClash', .4, .8); }
        if (trip.approachingHome) this.ownArmy();
      }
    }
    if (trip.home) this.life.step(dt);
    // 화면 너비와 야자수 위치에 맞춰 고양이 귀가 지붕 장식과 겹치지 않게 한다.
    const portrait = this.stage.camera.aspect < 1;
    const palmGap = this.options.houseSkin === 'br' ? (portrait ? 3.2 : 3.9) : 0;
    const catX = (portrait ? TITLE_CAT.portraitX : TITLE_CAT.x) - palmGap;
    this.yardCat.lounge(this.progress, catX, TITLE_CAT.y, TITLE_CAT.facing, dt);
    this.party.update(dt);
    t.set.update(trip);
    this.rig.update(dt);
    const fast = trip.speed > 80;
    this.world.setYardTargets(NO_POINTS, false);
    this.world.raiseFence(false, dt);
    this.world.update(this.rig.focusX, this.rig.focusY, null, fast, 0);
    this.updateGuide(dt);
    this.view.update(this.rig.focusX, this.rig.focusY, dt, fast || t.army, trip.big, fast, 0, t.army ? trip.time : undefined);
  }

  private leaveTitle(fresh: boolean): void {
    this.ownArmy();
    this.party.lounge(null);
    this.world.setTitle(false);
    this.title!.set.dispose();
    this.title!.menu.remove(fresh);
    this.title = null;
    this.world.showLandmarks(true);
    this.world.raiseFence(false, 9);
    this.view.setVisitors(this.visitors.guests);
    if (fresh) {
      const start = startPose(this.data.balance);
      this.x = start.wx;
      this.y = start.wy;
      this.resetSave();
      this.startOpening();
      return;
    }
    this.refreshParty();
    this.input.resume();
    this.yardView();
    this.rig.snap();
  }

  // ---------- 마당 ----------

  private reportAchievements(): void {
    if (!this.opts.onAchievements) return;
    const ids = landmarkAchievements(this.progress).filter(id => !this.reportedAchievements.has(id));
    if (!ids.length) return;
    for (const id of ids) this.reportedAchievements.add(id);
    this.opts.onAchievements(ids);
  }

  /** 처음 고른 언어의 집은 늘 열려 있다. 첫 공격 전에는 언어를 바꾸면 그 집도 바뀐다. */
  private readHouseGoals(): HouseGoals {
    const o = this.options, home = this.progress.runs ? o.home : LANGUAGE_HOME[o.language];
    if (home !== o.home) { o.home = home; saveOptions(this.kv, o); }
    return houseGoals(this.progress, this.data, home);
  }

  /** 고양이로 새 털옷을 얻었다. */
  private newCats(skins: readonly CatSkin[], wait = .6): void {
    if (!skins.length) return;
    this.catNews = { wait, skins: [...this.catNews?.skins ?? [], ...skins] };
    this.save();
  }
  /** 아직 알리지 않은 새 털옷. 달린 거리의 결산이 사라진 뒤에 알린다 */
  private catNews?: { wait: number; skins: CatSkin[] };
  private catNewsFrame(dt: number): void {
    if (!this.catNews || (this.catNews.wait -= dt) > 0) return;
    this.hud.cheer('New cat style!', this.catNews.skins.map(id => tr(CAT_SKINS[id])).join(' · '), false, 3.2);
    this.audio.play('best', .5);
    this.audio.play('catMeow', .5);
    this.catNews = undefined;
  }

  private save(): void {
    this.reportAchievements();
    this.houseGoals = this.readHouseGoals();
    // 거인의 대검은 고양이가 물고 와서 내려놓을 때 알린다(makeGiantCat)
    const found = syncJournal(this.progress, this.data).filter(r => (r.source.kind !== 'wonder' || r.source.id !== 'bones') && !this.handed.has(r.id));
    // 볼거리의 유물은 장면 없이 얻어도 큰 카드로 보여 준다
    const great = found.filter(r => r.source.kind === 'wonder');
    for (const r of great) { this.handed.add(r.id); this.hud.relicReveal(r, 0); }
    if (found.length > great.length) this.hud.relic(found.filter(r => r.source.kind !== 'wonder').pop()!);
    this.sounds.relics(found);
    this.worldSaveTimer = 0;
    this.progress.population = this.population.save(this.visitors.guests.map(g => g.monster), this.visitors.saveTroops());
    this.progress.population.columns = this.visitors.saveColumns();
    this.progress.population.roads = this.siege.roads.map(r => ({ ...r }));
    saveProgress(this.kv, this.progress);
  }

  private clearLock(): void { this.tracked = undefined; this.trackedSpot = undefined; }

  private turnToward(x: number, y: number): void {
    this.pitch = 0;
    this.aim = this.viewBearing = normBearing(Math.atan2(x - this.stand.wx, y - this.stand.wy));
  }

  private trackMonster(): void {
    if (this.party.main !== 'archer') { this.clearLock(); return; }
    const spot = this.trackedSpot;
    if (spot) {
      if (this.progress.landmarksDone.includes(spot.id)) { this.trackedSpot = undefined; return; }
      this.turnToward(spot.x, spot.y);
      return;
    }
    const target = this.tracked;
    if (!target) return;
    if (!this.population.alive(target.id)) { this.tracked = undefined; return; }
    const current = this.visitors.guests.find(g => g.monster.worldId === target.id)?.monster
      ?? this.population.position(target.id);
    this.pitch = 0;
    this.aim = this.viewBearing = normBearing(Math.atan2(current.wx - this.stand.wx, current.wy - this.stand.wy));
  }

  /** 마당 옆 광부가 쉬지 않고 금을 캔다. 습격 동안에는 숨어 있다. */
  private mineGold(dt: number): void {
    if (!this.progress.miner) return;
    this.mined += minerRate(this.progress, this.stats) * dt;
    const gold = Math.floor(this.mined);
    if (gold < 1) return;
    this.mined -= gold;
    this.progress.gold += gold;
    this.goldRate.add('miner', gold);
  }

  /** 집을 치우는 동안의 휴전 */
  private get truce(): boolean { return this.flow.mode === 'yard' && this.progress.cleanup.remaining > 0; }
  /** 치워 줄 동료가 없어 주인공이 직접 빗자루질을 한다: 걷지도 쏘지도 못하고, 클릭하면 빨리 끝난다. */
  private get scrubbing(): boolean { return this.truce && this.progress.cleanup.classes.length === 0; }
  private swept = 0;
  private scrub(s: InputState): InputState {
    if (s.firePressed || s.fireReleased) {
      const c = this.progress.cleanup;
      c.remaining = Math.max(.01, c.remaining - (this.data.balance.soloSweep ?? .35));
      this.swept++;
      this.audio.play('step', .5, .8 + .3 * Math.random());
    }
    this.flow.resetCharge();
    this.rapidNext = false;
    return { ...s, moveX: 0, moveY: 0, charging: false, firePressed: false, fireReleased: false, fireCancelled: false, shooting: false, shootPressed: false, slots: [] };
  }

  /** 휠 시점: 위에서 보면 커서가 겨눌 곳을 가리키고, 돌아오면 다시 화면 가운데가 겨눈다. */
  private viewFrame(s: InputState): InputState {
    const { rig } = this, was = rig.free;
    if (s.wheel && !this.flow.charging) rig.wheel(s.wheel * .19);
    rig.lowered = this.flow.charging && this.pick.joined.length > 0;
    if (was !== rig.free) {
      this.cursor = null;
      this.input.setFreeCursor(rig.free);
      if (rig.free) this.pitch = 0;
      else this.place.drop();
    }
    if (!rig.free) { this.showPlacing(false); return s; }
    this.cursor = this.input.takePointer() ?? this.cursor;
    this.place.mates = this.party.heroSpots(this.mateSpots).filter((m) => m.cls !== this.stats.main);
    const setting = rig.view > .8 && !this.flow.charging && !this.onCat;
    const taken = this.place.frame(this.cursor, rig, s, setting);
    this.showPlacing(setting);
    const at = this.cursor && this.place.ground();
    if (at) this.aim = normBearing(Math.atan2(at.x - this.stand.wx, at.y - this.stand.wy));
    if (!taken && (s.moveX || s.moveY || s.charging || s.firePressed || s.shooting || s.shootPressed || s.slots.length)) this.resumed = true;
    return taken ? { ...s, turn: 0, pitch: 0, charging: false, firePressed: false, fireReleased: false, shooting: false, shootPressed: false } : { ...s, turn: 0, pitch: 0 };
  }

  private ranged = false;
  /** 탑뷰 배치: 아래 줄에 포탑을 늘어놓고, 다루는 동안 닿는 범위를 땅에 깐다. */
  private showPlacing(on: boolean): void {
    const { place, turrets } = this;
    this.hud.placing(on, on ? turrets.turrets.map((t) => t.key) : [], place.mates.map((m) => m.cls), place.holding, place.hovered, (key) => turrets.posts.has(key as ClassId));
    place.pads = this.hud.pads;
    if (on && place.ranging) {
      const now = place.holding ?? place.hovered, arcs: Arc[] = [];
      let live: Arc | null = null;
      for (const t of place.things()) {
        const arc = this.yardArc(t.key, t.x, t.y, t.key === now);
        if (arc && t.key === now) live = arc; else if (arc) arcs.push(arc);
      }
      this.placeRing.setArcs(arcs);
      this.placeRing.preview(live);
      this.ranged = true;
    } else if (this.ranged) { this.placeRing.clear(); this.ranged = false; }
  }
  /** 마당의 포탑이나 동료가 닿는 범위. 자리를 정하지 않은 동료는 돌아다니며 쏘므로 들고 있을 때만 보인다. */
  private yardArc(key: string, x: number, y: number, live: boolean): Arc | null {
    const cls = classOf(key), item = itemOf(key), r = this.data.balance.raid.items, d = this.stats.device;
    if (cls) {
      const post = this.turrets.posts.get(cls);
      if (!post && !live) return null;
      const facing = post?.facing ?? Math.atan2(x, y), color = this.arcColor.set(this.data.balance.spectacle.colors[cls]).getHex();
      if (cls === 'priest') return { key, kind: 'cone', x, y, facing, half: Math.PI, range: companionRange(cls, this.stats, this.data), color };
      return { key, kind: 'bar', x: x + Math.sin(facing) * 23, y: y + Math.cos(facing) * 23, along: facing, length: 46, width: Math.max(.8, 2 * skillReach(cls, this.stats)), color };
    }
    const facing = this.turrets.turrets.find((t) => t.key === key)?.facing ?? 0, lv = item ? this.stats.items?.[item] ?? 1 : 1;
    if (item === 'fan') { const fan = fanSpec(r, lv, d); return { key, kind: 'cone', x, y, facing, half: fan.half, range: fan.range, color: 0x9fe6ff }; }
    if (item === 'sofa') return { key, kind: 'bar', x, y, along: facing + Math.PI / 2, length: this.turrets.sofaLength, width: 1.8, color: 0xffb27a };
    const range = item === 'pillow' ? pillowSpec(r, lv, d).range : item === 'clock' ? clockSpec(r, lv, d).radius : sprinklerSpec(r, lv, d).radius;
    return { key, kind: 'cone', x, y, facing: 0, half: Math.PI, range, color: item === 'pillow' ? 0x8fb3e8 : item === 'clock' ? 0xff8a5c : 0x5fc4ee };
  }

  /** 겨누는 쪽으로 뻗는 시선: 위에서 볼 때는 커서를 지난다. */
  private aimRay(): THREE.Vector3 {
    const { camera } = this.stage, c = this.rig.free ? this.cursor : null;
    if (!c) return camera.getWorldDirection(this.boxDir);
    return this.boxDir.set(c.x / window.innerWidth * 2 - 1, 1 - c.y / window.innerHeight * 2, .5).unproject(camera).sub(camera.position).normalize();
  }

  private yardSound(x: number, y: number) {
    return position(x - this.rig.focusX, y - this.rig.focusY, this.rig.free ? this.rig.viewYaw : this.viewBearing);
  }

  private lag = 0;
  /** 화면이 버거우면 큰 습격의 수를 줄이고, 여유가 돌아오면 다시 늘린다. */
  private fitCrowd(dt: number): void {
    const v = this.visitors;
    if (!this.capacity) this.capacity = CROWD_MAX;
    // 느린 프레임이 이어질 때만 줄인다(한두 번 멈칫한 것은 세지 않는다)
    this.lag = Math.max(-10, Math.min(2, this.lag + (dt > 1 / 36 ? dt : -dt)));
    if (this.lag >= 2 && v.count > CROWD_MIN) { this.capacity = Math.max(CROWD_MIN, Math.min(this.capacity, v.count) * .85); this.lag = 0; }
    else if (this.lag <= -10 && this.capacity < CROWD_MAX) { this.capacity = Math.min(CROWD_MAX, this.capacity * 1.15); this.lag = 0; }
    v.capacity = Math.round(this.capacity);
  }
  private capacity = 0;
  /** 집이 맞는 동안 직접 공격하지 않은 시간(초)과 이번 프레임에 손댔는지 */
  private ignored = 0;
  private acted = false;

  /** 집 둘레의 마물과 포탑 */
  private besiege(dt: number): void {
    const p = this.progress, { siege } = this;
    const notice = raidNotice(p, this.data);
    const soon = this.alarmed && (notice.state === 'soon' || notice.state === 'now') && notice.left <= GATHER_SECONDS;
    this.fitCrowd(dt);
    // 집이 맞는데 오래 손대지 않으면 마당의 마물이 춤추며 논다
    this.ignored = this.acted || !siege.biting && siege.house >= 1 ? 0 : this.ignored + dt;
    this.visitors.ignored = this.ignored >= this.data.balance.visitors.home.ignored;
    // 마당에 들어찬 마물은 영웅과 포탑을 비켜 선다
    const { solid } = this.visitors;
    solid.length = 0;
    for (const h of this.party.heroSpots(this.mateSpots)) solid.push({ x: h.wx, y: h.wy, r: .5 });
    for (const t of this.turrets.turrets) solid.push({ x: t.x, y: t.y, r: t.item === 'sofa' ? 1.2 : .75 });
    if (siege.step(dt, this.visitors, this.stats, { soon, pending: p.raidPending && !this.alarmRing, cleaning: p.cleanup.remaining > 0, held: this.raidHeld, dragon: !!p.dragon && !this.dragonDown, miner: !!p.miner })) {
      applySiege(p, unlockedClasses(p, this.data), this.data, new Rng(0x51e6e ^ Math.floor(this.playTime * 7)));
      this.save();
      this.refreshParty();
    }
    const raiders = this.visitors.raiders;
    this.audio.yard(raiders, siege.biting, this.rig.view);
    if (raiders) this.companionSim.wake();
    this.turrets.sync(this.stats);
    this.visitors.setSofas(this.turrets.sofas);
    for (const e of this.yardSkills.step(dt, this.visitors, this.stats, this.truce)) if (e.type === 'kill') { this.progress.gold += e.gold; this.goldRate.add(e.by, e.gold); }
    this.raidScorch.update(this.yardSkills.fires.patches, this.turrets.time);
    for (const e of this.turrets.step(dt, this.visitors, this.stats, this.truce)) {
      this.raidItems.onEvent(e, this.turrets.time);
      if (e.type === 'kill') this.progress.gold += e.gold;
      else if (e.type === 'item') {
        const { volume, pan } = this.yardSound(e.x, e.y);
        if (e.act === 'ring') this.audio.play('clockTick', .2 * volume, 1, pan);
        else if (e.act === 'blast') this.audio.play(e.item === 'clock' ? 'raidAlarm' : 'pillow', .31 * volume, 1, pan);
        else if (e.act === 'shot') this.audio.play(e.item === 'fan' ? 'raidFan' : 'raidMortar', .15 * volume, 1, pan);
      }
    }
  }

  /** 마당에 선 포탑을 그린다. */
  private drawTurrets(dt: number): void {
    const items = this.data.balance.raid.items, wet = sprinklerSpec(items, this.stats.items?.sprinkler ?? 0, this.stats.device).radius;
    const alarm = clockSpec(items, this.stats.items?.clock ?? 0, this.stats.device).radius;
    this.raidItems.keep(this.turrets.turrets.map((t) => t.key));
    for (const t of this.turrets.turrets) this.raidItems.place(t.key, { x: t.x, y: t.y, facing: t.facing,
      span: t.item === 'sofa' ? { x: t.x, y: t.y, along: t.facing + Math.PI / 2, length: this.turrets.sofaLength } : undefined, radius: t.item === 'sprinkler' ? wet : t.item === 'clock' ? alarm : undefined });
    this.raidItems.update(dt, !this.truce, this.turrets.time, { raidersAt: () => 0, itemTimer: (i, n) => this.turrets.itemTimer(i, n, this.stats.device) },
      (x, y) => {
        const { volume, pan } = this.yardSound(x, y);
        this.audio.play('raidSpray', volume * .115, 1, pan);
      });
  }

  /** 왼쪽 단추: 한 번 눌러 한 발. 연사를 배웠으면 누르고 있는 동안 일정한 간격으로 쏘고, 다 쏘면 다시 채울 때까지 쉰다. */
  private rapidShot(s: InputState, dt: number): Shot | null {
    this.rapidWait = Math.max(0, this.rapidWait - dt);
    if (this.flow.charging || this.raidHeld) { this.rapidNext = false; return null; }
    if (!this.rapidNext) this.rapidRatio = 0;
    this.rapidNext ||= s.shootPressed;
    const me = this.stats.main, hold = !!this.stats.holdFire, cat = this.catReady;
    // 다 쏘고 채우는 동안에는 누르고만 있으면 쉬고, 새로 누를 때마다 한 발씩 나간다. 채우기는 끊기지 않는다
    const empty = !cat && this.magazines.rounds(me, this.stats) === 0;
    if (empty && !this.rapidNext) return null;
    if ((!(hold && s.shooting) && !this.rapidNext) || this.rapidWait > 0) return null;
    const { ratio } = this.data.balance.input.rapid, chargeRatio = Math.max(ratio, this.rapidRatio);
    if (!cat && !empty && chargeRatio <= ratio + .02) this.magazines.spend(me);
    this.rapidNext = false;
    this.rapidWait = this.magazines.gap(me, this.stats) * (empty ? Magazines.TIRED : 1);
    return { bearing: this.aim, chargeRatio, pitch: this.pitch, rapid: true };
  }

  /** 덜 모은 한 발이 맞히는 마물 수: 짧게 누르면 tapHits, 모을수록 늘어난다 */
  private hitsOf(ratio: number): number {
    const from = this.data.balance.input.rapid.ratio, k = Math.min(1, Math.max(0, (ratio - from) / (1 - from)));
    return Math.max(1, Math.round((this.stats.tapHits ?? 1) * (1 + CHARGE_HITS * k)));
  }

  /** 지도를 밝히고 마물이 올 길을 내는 공격인가: 내가 모아 쏜 것만. 연사와 자동 공격은 아니다 */
  private opens(at: Launch): boolean { return !at.auto && !at.sky && !at.dash && at.chargeRatio > this.data.balance.input.rapid.ratio + .02; }

  private yardFrame(s: InputState, dt: number, interact: boolean): void {
    this.catNewsFrame(dt);
    if (this.dragonLands(dt)) return;
    if (this.catLeaving && (this.catLeaving.left -= dt) <= 0) {
      this.catHome(this.catLeaving.cls);
      this.life.clear();
      this.yardView();
      this.rig.snap();
      this.blackout.reopen();
    }
    if (this.rig.followingKnights && (playerActive(s) || s.openTree || s.wheel)) this.rig.royalTime = Infinity;
    this.raidHeld = this.raidAvailable();
    this.alarmRing = Math.max(0, this.alarmRing - dt);
    if (this.stowed.length === 0 && this.raidHeld && !this.flow.charging && !this.alarmRing) { this.startHeldRaid(); return; }
    if (s.openTree && !this.flow.charging) { this.openTree(); return; }
    const b = this.data.balance;
    s = this.viewFrame(s);
    if (this.scrubbing) s = this.scrub(s);
    this.priestCasting = Math.max(0, this.priestCasting - dt);
    if (this.magazines.step(dt, this.stats)) this.audio.play('tap', .4, 1.3);
    this.slotFrame(s);
    // 합동기의 힘을 모으는 동안은 다 같이 집중한다(자동 공격을 쉰다)
    if (!(this.flow.charging && this.pick.joined.length > 0)) this.companionFrame(dt, playerActive(s));
    else this.drawYardShots();
    this.pitch = clampPitch(this.pitch + s.pitch, b.camera);
    const tune = { chargeTime: this.stats.chargeTime, sway: this.stats.sway };
    const moving = this.walkFrame(s, dt);
    this.atDoor = !this.raidHeld && !this.input.isSuspended && !this.flow.charging && !s.charging
      && !s.firePressed && !s.fireReleased && !this.catReady && atHouseDoor(this.x, this.y, b);
    if (this.atDoor && interact) {
      this.clearLock();
      this.stepX = this.stepY = 0;
      this.pauseYard();
      this.houseGoals = this.readHouseGoals();
      this.houseStyles.open(this.options.houseSkin, this.houseGoals, catCollection(this.progress));
      return;
    }
    if (!this.halted) {
      this.population.step(dt, this.progress.demonLordDefeated);
      this.visitors.step(dt, this.x, this.y, this.aim, s.charging, this.companionSim.loafing);
    }
    this.acted = s.charging || s.firePressed || s.fireReleased || s.shooting || s.shootPressed || !!this.place.held;
    this.besiege(dt);
    this.drawTurrets(dt);
    this.worldSaveTimer += dt;
    if (this.worldSaveTimer >= 30) this.save();
    if (s.turn || s.pitch || moving) { this.clearLock(); }
    this.trackMonster();
    if (this.tracked || this.trackedSpot) tune.sway = 0;
    const auto = this.stats.autoFire && !this.progress.autoFireOff && !this.debugNoAutoFire
      && !this.raidHeld && !this.truce;
    let shot = this.flow.yardFrame(s, dt, this.aim, tune, auto, moving || s.shooting || s.turn !== 0 || s.pitch !== 0 || s.slots.length > 0, this.pitch, this.stats.autoFireDelay, this.stats.autoCharge);
    // 짧게 눌렀다 뗀 것은 왼쪽 클릭 한 번과 같고, 덜 모은 것도 연사 간격보다 빨리는 나가지 않는다
    if (shot && !shot.auto && shot.chargeRatio < 1 && !this.pick.joined.length && (this.catReady || !this.boxByAim())) {
      this.rapidNext = true;
      this.rapidRatio = shot.chargeRatio;
      shot = null;
    }
    const quick = this.rapidShot(s, dt);
    shot ??= quick;
    this.boxFrame(dt);
    // 날아오는 버프 상자를 겨누고 쏘면 총처럼 바로 맞는다. 그 한 발은 날아가지 않고, 고른 합동기 동료와 쿨타임도 그대로다.
    // 성직자의 직접 조작은 축복이므로 땅의 상자도 겨누기만 하면 열린다.
    if (shot && !shot.auto && !this.catReady && this.boxByAim()) {
      this.openBox(true);
      shot = null;
    }
    // 잠결 조준: 자동 발사만 무리 쪽으로 돌린다. 지도로 고른 대상을 쫓는 중이면 손대지 않는다.
    if (shot?.auto && this.stats.autoAim && !this.tracked && !this.trackedSpot) shot.bearing = this.visitors.aimFor(this.x, this.y, shot.bearing) ?? shot.bearing;
    if (shot && !shot.auto && this.catReady) { if (!this.catLeaving) this.startCatRun(shot.bearing, shot.chargeRatio); return; }
    // 성직자 혼자 쏘면 몬스터가 아니라 동료를 축복한다(합동기는 그대로 날아간다)
    const blessing = !!shot && this.stats.main === 'priest' && (!!shot.rapid || !this.pick.joined.length);
    if (shot && blessing) this.priestShot(shot.bearing, shot.chargeRatio, !!shot.auto);
    this.priestDefense(dt);
    // 짧게 누른 공격은 누른 만큼 나간다. 한도까지 찼으면 쏘지 않는다(연타가 멀리 따라가는 큰 공격으로 바뀌지 않게)
    const tap = !!shot && !shot.auto && (!!shot.rapid || (shot.chargeRatio < 1 && !this.pick.joined.length)), { taps } = shotsInAir(this.stowed);
    if (shot?.rapid && !blessing && taps >= b.input.rapid.most) { const old = this.stowed.find((x) => x.run.fromYard && !x.run.automatic); if (old) this.settleStowed(old); }
    // 오른쪽 단추를 짧게 누른 것도 왼쪽 클릭보다 약하지는 않다
    if (shot && !shot.auto) shot.chargeRatio = Math.max(shot.chargeRatio, b.input.rapid.ratio);
    if (shot && !blessing && !(tap && !shot.rapid && taps >= b.input.rapid.most)) {
      // 유물: 풀차지·다섯 번째 발사 위력
      const boost = launchBoost(this.stats.relic, shot.chargeRatio, this.shotNo++);
      const launch = { auto: shot.auto, ox: this.x, oy: this.y, bearing: shot.bearing, chargeRatio: shot.chargeRatio, pitch: shot.pitch, boost, shotNo: this.shotNo - 1 };
      // 자동 발사 한도는 노드로 정한다. 직접 연타한 공격은 그 자리를 쓰지 않는다.
      if (shot.auto) {
        if (this.hasShotSlot()) this.launchFromYard(launch);
      } else if (tap) {
        this.launchFromYard(launch);
      } else {
        this.startRun(launch);
        return;
      }
    }
    this.charge = this.flow.chargeRatio(tune);
    // 고양이가 씰룩이는 동안 용사는 구경한다
    const cat = this.catReady;
    this.zoom = cat ? 0 : chargeZoom(this.charge);
    this.viewBearing = this.flow.viewBearing(this.aim, tune);
    const joined = this.pick.joined;
    this.party.setCharge(cat ? 0 : this.charge, joined.length > 0 ? [this.stats.main, ...joined] : []);
    this.party.setGather(joined);
    const n = joined.length + 1, aspect = this.stage.camera.aspect, frame = this.data.balance.camera;
    // 좁은 화면에서는 모두 들어올 만큼 더 물러난다
    const fits = (n * 0.78 + 0.5) / (frame.frame.depth * Math.tan((frame.fovYard * Math.PI) / 360) * aspect * 0.9);
    this.rig.setGroup(formationCenter(n), n > 1 ? Math.max(1 + joined.length * GROUP_WIDE, fits) : 1);
    this.party.setPose(this.x, this.y, this.viewBearing);
    // 화면 효과가 비워 둘 파티 자리: 카메라가 지난 프레임에 실제로 쓴 구도(확대·마당 둘레에 따라 옮겨 간다)
    this.spectacle.setHeroAnchor(this.rig.frameResult.anchorX, this.rig.frameResult.anchorY);
    this.yardView(this.viewBearing, this.zoom);
    this.spectacle.yard(dt, cat ? 0 : this.charge, !cat && this.flow.charging);
  }

  private get unionLeader(): ClassId | null {
    return this.flow.mode === 'raid' ? null : this.stats.main;
  }

  /** 직업 칸(숫자키·초상화): 한 번 누르면 그 동료가 다음 발사에 합류하고(다시 누르면 빠진다), 마당에서 빠르게 두 번 누르면 주인공이 된다. */
  private slotFrame(s: InputState): void {
    for (const slot of s.slots) {
      if (slot === CLASS_ORDER.length) { this.pickCat(); continue; }
      const cls = CLASS_ORDER[slot];
      // 고양이를 조종하다가 영웅을 누르면 그 영웅으로 바뀌고 고양이는 집으로 돌아온다
      if (this.catReady) { this.leaveCat(cls); continue; }
      this.fresh.delete(cls);
      const double = this.flow.mode === 'yard' && this.doubleTap.press(slot, performance.now() / 1000) === 'double';
      if (double && this.changeMain(cls)) {
        this.audio.play(this.party.main === cls ? 'join' : 'denied');
        continue;
      }
      const result = this.pick.press(cls, this.progress, this.stats, this.unionLeader);
      if (result === 'joined') this.audio.play('join', .48, 1 + .09 * this.pick.joined.length);
      else this.audio.play(result === 'left' ? 'leave' : result === 'self' ? 'tap' : 'denied', .4);
    }
  }

  /** 다음에 달릴 식구로 고양이를 골랐다 */
  private get catReady(): boolean { return this.onCat && this.flow.mode === 'yard'; }
  /** 플레이어가 고양이 자리에 가 있다(영웅을 바꿀 때처럼 카메라와 조준이 옮겨 간다) */
  private get onCat(): boolean { return this.catPicked && !!this.progress.cat && !!this.yardCat.body; }
  /** 지금 조종하는 식구가 선 자리 */
  private get stand(): { wx: number; wy: number } { return this.onCat ? this.yardCat.spot : { wx: this.x, wy: this.y }; }

  /** 마당 카메라: 조종하는 영웅이나 고양이의 뒤 */
  private yardView(bearing = this.aim, zoom = 0): void {
    if (!this.onCat) { this.rig.setYard(this.x, this.y, bearing, zoom, this.pitch); return; }
    const { wx, wy } = this.yardCat.spot;
    this.rig.setCat(wx, wy, bearing, this.flow.mode === 'yard' ? chargeZoom(this.charge) : 0, this.pitch);
  }

  /** 추적을 끝내면 합동기 때문에 접은 탑뷰와 커서 입력을 같은 프레임에 되살린다. */
  private restoreYardView(reveal: boolean): void {
    this.rig.lowered = false;
    this.input.setFreeCursor(this.rig.free);
    this.yardView();
    this.rig.returnHome(reveal);
  }

  /** 영웅에게 돌아가는 중: 화면이 까매질 때까지 남은 시간과 고를 영웅 */
  private catLeaving?: { left: number; cls?: ClassId };

  /** 고양이를 물리고 영웅에게 돌아간다. 멀리 있었으면 화면을 까맣게 덮고 집으로 옮긴다. */
  private leaveCat(cls?: ClassId): void {
    if (this.catLeaving || this.flow.charging) return;
    this.audio.play(cls && cls !== this.stats.main && this.unlocked.includes(cls) ? 'join' : 'leave', .4);
    const { wx, wy } = this.yardCat.spot;
    if (Math.hypot(wx, wy) < CAT_NEAR) { this.catHome(cls); return; }
    this.blackout.close();
    this.catLeaving = { left: FADE_OUT, cls };
  }

  /** 고양이는 집으로 오고, 플레이어는 영웅에게 돌아간다. */
  private catHome(cls?: ClassId): void {
    if (!this.catPicked) return;
    this.catPicked = false;
    this.catLeaving = undefined;
    this.yardCat.comeHome();
    this.clearLock();
    if (cls) this.changeMain(cls);
  }

  /** 고양이 칸(숫자키 5·초상화): 고르거나 물린다. 합동기 동료는 돌려보낸다. */
  private pickCat(): void {
    if (this.flow.mode !== 'yard' || !this.progress.cat || !this.yardCat.body || this.flow.charging) { if (this.progress.cat) this.audio.play('denied', .4); return; }
    if (this.catPicked) { this.leaveCat(); return; }
    this.catPicked = true;
    this.pick.clear();
    this.clearLock();
    this.audio.play('catMeow', .5);
  }

  /** 마당에 있는 동안 동료들이 알아서 쏘아 골드를 번다. 날아가는 기술은 보여 주기만 한다. */
  /** 발사 타이머를 읽기만 한다. 수동 차지와 합동기에는 자동 자세를 섞지 않는다. */
  private readonly untilAutoShot = (cls: ClassId): number => {
    if (!this.stats.active.includes(cls)) return Infinity;
    if (this.flow.mode === 'raid' && this.raid?.clock.fighting) {
      return this.raid.sim.secondsToShot(cls) / (this.stats.haste?.[cls] ?? 1) / this.raidScale;
    }
    if (this.flow.mode !== 'yard' || (this.flow.charging && this.pick.joined.length)) return Infinity;
    if (cls === 'priest' && cls !== this.stats.main) return Infinity;      // 동료 성직자는 걸어가서 축복한다
    if (cls !== this.stats.main) return this.companionSim.secondsToShot(cls);
    if (!this.stats.autoFire || this.progress.autoFireOff || this.debugNoAutoFire ||
        this.flow.charging || !this.hasShotSlot() || this.party.sweepWhenIdle) return Infinity;
    const delay = this.stats.autoFireDelay ?? AUTO_FIRE_DELAY;
    return delay * (1 - this.flow.autoProgress(delay));
  };

  private companionFrame(dt: number, active: boolean): void {
    const was = this.companionSim.resting;
    const shots = this.companionSim.step(dt, this.stats, active);
    if (this.companionSim.resting && !was) this.saveCompanionGold();     // 자리를 비운 듯하니 번 돈부터 저장
    this.party.setResting(this.companionSim.resting);
    this.party.setLoafing(this.companionSim.loafing);
    for (const shot of shots) {
      if (shot.cls === 'priest') {
        // 동료 차례에는 유탄 장전과 별도로 주인공에게 걸어가 축복한다.
        if (this.priestVisit < 0 && this.stats.main !== 'priest') { this.priestVisit = 0; this.party.visit('priest'); }
        continue;
      }
      if (++this.unsavedShots >= SAVE_EVERY_SHOTS) this.saveCompanionGold();
      const spot = this.party.heroSpots(this.spots).find((h) => h.cls === shot.cls);
      if (!spot) { this.earn(shot.gold, this.x, this.y, 1); continue; }
      // 저마다 서 있는 데서 울타리 밖으로 쏜다. 보이는 모습은 실제 공격(companionRuns)을 그린다.
      const bearing = this.party.companionBearing(shot.cls);
      this.party.fire(shot.cls, [], bearing);
      this.sounds.fire(shot.cls, 1, true, true);
      this.companionAttack(shot.cls, spot.wx, spot.wy, bearing);
    }
    this.drawYardShots();
    this.priestVisitFrame(dt);
  }

  /**
   * 동료의 공격도 실제로 몬스터를 쓰러뜨린다: 주인공의 자동 공격과 같은 세기로 한 방을 그 자리에서 날린다.
   * 평범한 몬스터와 마당 손님, 결계만 맞히고, 골드는 동료 몫(idle.rate)만큼 받는다.
   */
  private companionAttack(cls: ClassId, ox: number, oy: number, bearing: number): void {
    if (this.companionRuns.length >= MAX_COMPANION_RUNS) return;
    const stats: PartyStats = { ...this.stats, main: cls, goldMult: this.stats.goldMult * this.data.balance.idle.rate };
    const launch: Launch = { auto: true, ox, oy, bearing, chargeRatio: this.stats.autoCharge ?? AUTO_FIRE_RATIO, pitch: 0, atDragon: true, boost: this.stats.relic?.boostAlly };
    const sim = this.worldRun(launch, stats, [], this.progress.landmarksDone, ordinaryTarget);
    sim.softenOnDragon(this.data.balance.dragon.ally);
    this.yardSkills.sharpen(sim, launch, stats);
    const run = this.yardRunState(sim, launch, stats);
    if (this.party.prey && !this.turrets.posts.has(cls)) run.climb = this.world.wonders.dragon.rise(ox, oy);
    this.companionRuns.push({ run, stepper: new FixedStepper(1 / this.data.balance.simHz, MAX_STEPS_PER_FRAME) });
  }

  /** 카메라가 공격을 쫓는 동안에도 초소의 동료는 지정한 자리와 방향을 지킨다. */
  private companionsAway(dt: number, union?: readonly ClassId[]): void {
    for (const { cls } of this.companionSim.step(dt, this.stats, true, stayHome(this.stats, union))) {
      const post = this.turrets.posts.get(cls);
      if (post) { this.companionAttack(cls, post.x, post.y, post.facing); continue; }
      const a = Math.random() * Math.PI * 2, prey = this.party.prey;
      const ox = COMPANION_RING * Math.sin(a), oy = COMPANION_RING * Math.cos(a);
      this.companionAttack(cls, ox, oy, prey ? Math.atan2(prey.x - ox, prey.y - oy) : a);
    }
  }

  private companionRunsFrame(dt: number): void {
    for (const x of [...this.companionRuns]) {
      const r = x.run, sim = r.sim;
      r.realElapsed += dt;
      if (sim.finished) { this.companionRuns = this.companionRuns.filter(y => y !== x); this.settleCompanion(r); continue; }
      r.flown += dt;
      r.scale = timeScale(sim.leadDistance(), r.stats.flightSpeed, r.realElapsed, this.data.balance);
      // 튕긴 화살은 처음부터 마당 화살의 빠르기로 뻗는다
      if (r.bounced && sim.leadDistance() < YARD_SEEN) r.scale = Math.max(r.scale, yardShotSpeed(r.stats.main) / r.stats.flightSpeed);
      const n = x.stepper.advance(dt, r.scale);
      for (let i = 0; i < n && !sim.finished; i++) {
        const events = sim.step(x.stepper.step);
        for (const e of events) this.onStowedEvent(r, e, true);
        this.yardSkills.after(sim, r.launch, r.stats, events, this.visitors);
      }
      if (n) this.checkDragon(r);
      this.effects.trackTerrain(sim.projectiles, r.stats);
    }
  }

  /** 동료의 공격은 골드만 벌지만, 날아오는 용에게 낸 상처는 남는다. */
  private settleCompanion(r: RunState): void {
    const { dragonDamage: loss, dragonFell: fell } = r.sim;
    if (!this.progress.dragon || loss <= 0) return;
    woundDragon(this.progress, loss, fell);
    if (!fell) return;
    this.dragonFallen();
    this.save();
  }

  /** 마당에서 보이는 공격을 모두 실제로 날고 있는 자리에 그린다. */
  private drawYardShots(): void {
    this.companionShots = [];
    for (const { run, stepper } of this.stowed) if (run.fromYard) this.companionShots.push(...this.yardVisuals(run, stepper.remainder * run.stats.flightSpeed));
    for (const { run } of this.companionRuns) this.companionShots.push(...this.companionVisuals(run));
    this.effects.setFlightSpeed(YARD_VIEW_SPEED);
    this.effects.sync(this.companionShots, 'yard');
    this.view.followShots(this.companionShots);
  }

  /** 판마다 기술 번호가 0부터라 마당에서 함께 보이는 다른 판과 겹치지 않는 번호를 준다. */
  private readonly companionIds = new WeakMap<RunState['sim'], Map<number, number>>();
  private yardId(run: RunState, id: number): number {
    let ids = this.companionIds.get(run.sim);
    if (!ids) this.companionIds.set(run.sim, ids = new Map());
    let n = ids.get(id);
    if (n === undefined) {
      ids.set(id, n = --this.companionShotId);
      this.effects.onEvent({ type: 'launch', cls: run.stats.main, projId: n }, this.companionShots);
    }
    return n;
  }

  /** 이 판에서 아직 날고 있고 마당에서 보이는 기술. 하늘로 쏜 공격은 끝까지 보인다. */
  private seenShots(run: RunState): Projectile[] {
    return run.sim.projectiles.filter((p) => {
      if (!p.alive || p.d <= 0) return false;
      const { wx, wy } = toWorld(p.d, p.x, p.ox, p.oy, p.bearing);
      return !!run.launch.sky || (wx - this.x) ** 2 + (wy - this.y) ** 2 <= YARD_SEEN ** 2;
    }).map((p) => ({ ...p, id: this.yardId(run, p.id), visualId: p.visualId === undefined ? undefined : this.yardId(run, p.visualId) }));
  }

  /** 내가 마당에서 쏜 공격. ahead: 물리 단계 사이에 더 나아간 거리(m) */
  private yardVisuals(run: RunState, ahead: number): Projectile[] {
    return this.seenShots(run).map((p) => ({ ...p, d: p.endReason ? Math.min(p.endD, p.d + ahead) : p.d + ahead }));
  }

  /** 동료의 공격. 카메라 곁에서 쏘므로 처음에는 강화 전 기본 폭이고, 100m부터 자라 200m에서 제 폭이 된다. */
  private companionVisuals(run: RunState): Projectile[] {
    return this.seenShots(run).map((p) => {
      const cls = p.cls as ClassId, full = p.cls === 'union' ? 0 : run.stats[cls].halfWidth, first = p.cls === 'union' ? 0 : this.data.classes[cls].halfWidth;
      const k = !run.bounced && full > first ? (first + (full - first) * THREE.MathUtils.smoothstep(p.d, COMPANION_GROW_FROM, COMPANION_GROW_TO)) / full : 1;
      return { ...p, slope: run.climb ?? p.slope, width: k < 1 || p.width !== undefined ? (p.width ?? full) * k : undefined };
    });
  }

  private saveCompanionGold(): void {
    this.unsavedShots = 0;
    this.save();
  }

  /** 마당을 떠난다: 날던 동료 기술을 거둔다. */
  private clearCompanionShots(): void {
    this.raidCombat.stop();
    this.companionShots = [];
    this.effects.sync(this.companionShots, 'yard');
    this.view.followShots([]);
  }

  /** 주인공 바꾸기. 고른 영웅을 불러오지 않고, 그 영웅이 서 있는 곳에서 이어서 조종한다. 바꿨거나 바꾸려 했으면 true, 지금은 바꾸는 때가 아니면(이미 주인공, 차지 중 등) false. */
  private changeMain(cls: ClassId): boolean {
    if (cls === this.party.main || !mainSwitchAllowed(this.flow.mode, this.flow.charging)) return false;
    if (this.unlocked.includes(cls)) this.applyMain(cls, this.party.heroSpots(this.spots).find((h) => h.cls === cls));
    return true;
  }

  private applyMain(cls: ClassId, at?: { wx: number; wy: number }): boolean {
    if (this.flow.mode === 'raid' || !setMain(this.progress, cls, this.data)) return false;
    if (cls !== 'archer') { this.clearLock(); }
    if (at) {
      const p = clampHero(at.wx, at.wy, this.data.balance);
      this.x = p.wx; this.y = p.wy;
      this.stepX = this.stepY = 0;
      this.party.moveLead(this.x, this.y);
    }
    this.save();
    this.refreshParty();
    return true;
  }

  /** 이번 발사의 합동기 참여자(합류한 동료가 없으면 빈 목록). 쓰면 주인공까지 참여자 모두의 쿨타임이 다시 돌고 저장한다. */
  private takeUnion(): ClassId[] {
    const p = this.progress;
    const members = this.pick.take(p, this.stats, this.data, this.unionLeader);
    if (members.length === 0) return members;
    if (this.opts.fullTest) for (const c of members) p.cooldowns[c] = 0;
    p.unionSeen = true;
    this.save();
    return members;
  }

  /** 합동기 연기: 참여자마다 그 뒤(발사 방위 반대쪽)에서 직업 색 연기가 솟는다. */
  private unionSmoke(members: readonly ClassId[], bearing: number, strength: number): void {
    const colors = this.data.balance.spectacle.colors;
    const bx = Math.sin(bearing) * 1.4, by = Math.cos(bearing) * 1.4;
    for (const h of this.party.heroSpots(this.spots)) {
      if (!members.includes(h.cls)) continue;
      this.effects.unionSmoke(h.wx - bx, h.wy - by, parseInt(colors[h.cls].slice(1), 16), strength);
    }
  }

  /** 돌기와 걷기(차지 중에는 걷지 못한다). 걸었으면 true. 용사 자리는 늘 마당 안으로. */
  private walkFrame(s: InputState, dt: number): boolean {
    const b = this.data.balance;
    this.aim = normBearing(this.aim + s.turn);
    // 위에서 볼 때 WASD는 화면의 위아래·좌우다
    const facing = this.rig.free ? this.rig.viewYaw : this.aim;
    const moving = (s.moveX !== 0 || s.moveY !== 0) && !this.flow.charging;
    // 고양이를 골랐으면 영웅 대신 고양이가 걷는다(yard-cat.ts)
    const cat = this.catReady;
    this.catMove.x = cat && moving ? s.moveX : 0;
    this.catMove.y = cat && moving ? s.moveY : 0;
    // 몸에 무게가 있게: 속도가 조금 늦게 붙고 조금 미끄러지며 선다(차지를 시작하면 바로 선다)
    const k = this.flow.charging ? 1 : 1 - Math.exp(-WALK_RESPONSE * dt);
    this.stepX += ((moving && !cat ? s.moveX : 0) - this.stepX) * k;
    this.stepY += ((moving && !cat ? s.moveY : 0) - this.stepY) * k;
    if (Math.hypot(this.stepX, this.stepY) > 0.02) {
      const p = walkStep(this.x, this.y, facing, this.stepX, this.stepY, s.run ? b.camera.runSpeed : b.camera.walkSpeed, dt, b), at = this.turrets.slide(p.wx, p.wy);
      this.x = at.x;
      this.y = at.y;
    }
    const p = clampHero(this.x, this.y, b);
    this.x = p.wx;
    this.y = p.wy;
    return moving;
  }

  /** 집 정리 시간: 남은 초가 바뀌면 저장, 끝나면 파티로 돌려보낸다. */
  private cleanupFrame(dt: number): void {
    // 드워프가 함께 살면 청소도 거든다
    const c = stepCleanup(this.progress, dt * (this.progress.miner ? this.data.balance.visitors.home.tidy : 1));
    const { remaining, duration, classes, burnt } = this.progress.cleanup;
    this.world.setCleanup(remaining, duration ?? this.data.balance.cleanupSeconds, dt, burnt);
    // 혼자 남으면 주인공이 가만히 있을 때 마당을 쓴다
    this.party.sweepWhenIdle = this.flow.mode === 'yard' && remaining > 0 && !classes.length;
    if (c.save) this.save();
    if (!c.ended) return;
    this.refreshParty();
  }

  /** 차지 중 조준 안내선: 지금 놓으면 나갈 탄도(흔들림이 든 방위, 수평 보정 높낮이)를 선두 직업 색으로. */
  private updateGuide(dt: number): void {
    const b = this.data.balance;
    const on = aimGuideOn(this.flow.mode, this.flow.charging);
    const color = b.spectacle.colors[this.party.main];
    const { wx, wy } = this.stand;
    this.guide.update(on, wx, wy, this.viewBearing, 0, this.zoom, this.charge, color, dt);
  }

  /** 마당 복귀: 결계 고리·성역을 되돌리고, 잡은 이벤트 대상은 빼고 보여 준다. */
  private enterYardField(): void {
    const p = this.progress;
    this.world.clearWardBreaks();
    // 고양이는 부순 자리에 그대로 남아 있으므로 집으로 돌아갈 때까지 되돌리지 않는다
    if (!this.onCat) this.world.restoreProps();
    this.world.setSanctuary(0, 0);
    this.world.breakFence(null);
    this.world.setLandmarks(p.landmarksDone);
    this.shrines.setDone(p.landmarksDone);
    this.reactions.clear();
    this.world.wonders.rest(p.wondersDone, !!p.dragon);
    this.view.setField(this.fieldSeed(), p.landmarksDone);
    this.spectacle.reset();
    this.cinema.reset();
    this.endSolo();
    this.refreshParty();
    this.effects.quiet = false;
    this.input.setTouchButtons({ fire: true, shoot: true, tree: true });
    this.view.setHidden(false);
    this.horde.stop();
    this.raidItems.stop();
    this.raidItems.size = YARD_GEAR;
    this.raidCombat.stop();
    this.raidScorch.update([]);
    this.world.setRaidTerrain(null);
    this.party.setPosts(null);
  }

  /** 같은 배치를 유지한다. 개체 이동은 Population이 갱신한다. */
  private fieldSeed(): number { return 1; }

  private worldRun(launch: Launch, stats: PartyStats, members: ClassId[], landmarksDone: string[], only?: (m: Monster) => boolean): RunSim {
    // 연사와 자동 공격에 놀라 달아나면 집 앞에 모이지 못한다
    if (launch.chargeRatio >= 1 && !launch.auto) this.visitors.onAttack(launch.ox, launch.oy, launch.bearing);
    const progress = { ...this.progress, landmarksDone };
    // 쓰러지는 중인 용을 또 맞히지 않는다. 날아오는 용은 겨누고 쏜 공격만 맞힌다
    if (this.dragonDown || (progress.dragon && !launch.atDragon)) { progress.wondersDone = [...progress.wondersDone, 'dragon']; delete progress.dragon; }
    const reach = 220;
    const half = Math.max(shotCorridorHalf(this.data, stats, members), launch.dash ? this.data.balance.steer.limit + CAT_WIDTH + 12 : 0);
    const load = (from: number, until: number) => {
      const ms = corridorMonsters(this.fieldSeed(), launch.ox, launch.oy,
        launch.bearing, this.data, progress, from === 0 ? this.visitors.targets() : [], this.population, from, until, half);
      return only ? ms.filter(only) : ms;
    };
    const sim = new RunSim(this.data, stats, load(0, reach), launch, members);
    sim.stream(reach, load);
    sim.relics.breakTerrain = this.effects.terrainFor(stats);
    return sim;
  }

  /** 기술 모양의 폭을 지금 능력치로. */
  private applyShotWidths(): void {
    const { effects: fx, stats } = this;
    fx.setGrowth(stats, this.data.classes, this.progress.levels);
    fx.setMight(stats, this.data.classes);
    fx.setSwordHalfWidth(stats.sword.halfWidth);
    fx.setPriestHalfWidth(stats.priest.halfWidth);
    fx.setBreakWidths(stats.archer.halfWidth, stats.mage.halfWidth);
  }

  /** 노드·유물로 계산한 능력치에 지금 축복을 입힌다. */
  private partyStats(p: Progress = this.progress): PartyStats {
    const base = computeStats(p, this.data);
    if (this.flow.mode === 'raid') return raidBlessing(base);
    return this.frenzy.apply(this.blessings.apply(base));
  }

  /** 네 영웅이 함께 겨눈 성이 있으면 곧장 그 성으로 맞춘 조준. 마왕성은 신수가 모두 깨어 있어야, 인간 성은 네 영웅이기만 하면 된다. */
  private castleLock(launch: Launch, stats: PartyStats, members: readonly ClassId[]): { launch: Launch; gate: 1 | -1 } | null {
    if (members.length < CLASS_ORDER.length) return null;
    const { demonLordAt, humanCastleAt } = this.data.zones, p = this.progress;
    const north = !p.demonLordDefeated && fourAwake(stats, members) ? castleAim(launch, demonLordAt) : null;
    if (north) return { launch: north, gate: 1 };
    const south = p.castleFallen ? null : castleAim(launch, -humanCastleAt);
    return south && { launch: south, gate: -1 };
  }

  /** 습격 알람은 마당에서 다른 창이 없을 때만 만진다. */
  /** 자명종이 간다: 덤벼 올 길이 열려 있어야 한다 */
  private get alarmed(): boolean { return timedRaids(this.data) && (this.data.balance.raid.enabled || this.siege.roads.length > 0); }
  private alarmInReach(): boolean {
    return this.alarmed && this.flow.mode === 'yard' && !this.title && !this.worldMap.isOpen && !this.codex.isOpen;
  }

  /** 습격 알람을 끄거나 켠다. */
  private toggleAlarm(): void {
    if (!this.alarmInReach() || !flipAlarm(this.progress)) return;
    this.save();
    this.audio.play(this.progress.alarmOff ? 'leave' : 'join', .4);
  }

  /** 검기가 고블린에 맞았다: 습격이 1분 가까워진다. 집에 닿으면 잠깐 울리고 바로 온다. */
  private pullRaid(): void {
    if (!this.alarmed || !this.population.canRaid || !pullAlarm(this.progress, this.data)) return;
    this.audio.play('hit', .4, .9);
    if (this.progress.raidPending) {
      this.alarmRing = .9;
      this.audio.play('warning', .3, 1.6);
    }
    this.save();
  }

  /** 마당과 비행 중에는 마우스가 조준에 잡히므로 −/+ 키로 미니맵을 넓히고 좁힌다. */
  private zoomMinimap(step: number): void {
    if (this.title || this.worldMap.isOpen || this.codex.isOpen || (this.flow.mode !== 'yard' && this.flow.mode !== 'run')) return;
    this.hud.zoomMap(step);
  }

  // ---------- 버프 상자 ----------

  /** 마당에 있는 동안만 흐른다: 다음 상자를 기다리고, 날아오는 상자를 움직인다. */
  private boxFrame(dt: number): void {
    const event = this.buffBox.step(dt, this.viewBearing);
    if (event === 'arrive') this.audio.play('boxArrive', .5);
    else if (event === 'land') this.audio.play('raidMortar', .2, .8);
  }

  /** 상자 한가운데의 화면 좌표계 자리. */
  private boxCentre(out: THREE.Vector3): THREE.Vector3 {
    const { wx, wy, h } = this.buffBox;
    return simToWorld(wx, wy, out, h + 1.8 * this.boxView.scaleAt(wx, wy, h)).add(this.stage.origin.position);
  }

  /** 지금 화면 한가운데(조준점)가 상자 위에 있나. 플레이어가 보고 쏜 그 화면의 카메라로 잰다. */
  private aimsAtBox(): boolean {
    const camera = this.stage.camera;
    return underAim(camera.position, this.aimRay(), this.boxCentre(this.boxAt));
  }

  /** 조준점이 세계 자리 at(원점 이동 전)에서 radius(m) 안에 있나. */
  private aimsAt(at: { x: number; y: number; z: number }, radius: number): boolean {
    const camera = this.stage.camera;
    return underAim(camera.position, this.aimRay(), this.boxAt.copy(at).add(this.stage.origin.position), radius);
  }

  /** 상자가 화면 밖이면 그 방위, 안이거나 없으면 null. */
  private boxOffScreen(): number | null {
    if (this.buffBox.state === 'waiting') return null;
    const camera = this.stage.camera, at = this.boxCentre(this.boxAt), dir = camera.getWorldDirection(this.boxDir);
    const ahead = at.dot(dir) > camera.position.dot(dir);
    at.project(camera);
    if (ahead && Math.abs(at.x) < .95 && Math.abs(at.y) < .95) return null;
    return normBearing(Math.atan2(this.buffBox.wx - this.x, this.buffBox.wy - this.y));
  }

  /** 플레이어가 쏜 기술이 땅의 상자에 닿으면 연다. 자동 발사와 동료의 공격은 그냥 지나간다. */
  private boxShots(): void {
    if (this.flow.mode === 'raid') return;
    if (this.run && this.boxShot(this.run)) return;
    for (const { run } of this.stowed) if (this.boxShot(run)) return;
  }

  /** stowed의 auto는 '카메라가 따라가지 않는 공격'이라 직접 쏜 짧은 공격도 참이다. 자동 발사인지는 launch로 본다. */
  private boxShot(r: RunState): boolean {
    if (r.launch.auto) return false;
    const { wx, wy } = this.buffBox;
    for (const p of r.sim.projectiles) {
      const from = this.boxSeen.get(p) ?? 0;
      if (p.d === from) continue;
      this.boxSeen.set(p, p.d);
      if (this.buffBox.state === 'landed' && shotTouches(p, from, shotHalf(p, r.stats), wx, wy)) { this.openBox(false); return true; }
    }
    return false;
  }

  /** 겨누고 쏘면 그 자리에서 열리나: 날아오는 상자는 누구나, 땅의 상자는 쏘는 기술이 없는 성직자만. */
  private boxByAim(): boolean {
    const { state } = this.buffBox;
    return (state === 'flying' || (state === 'landed' && this.stats.main === 'priest' && !this.pick.joined.length)) && this.aimsAtBox();
  }

  /** 상자를 연다. aimed: 조준한 순간 바로 맞았다(영웅에게서 빛줄기가 뻗는다). */
  private openBox(aimed: boolean): void {
    const { wx, wy, h } = this.buffBox, kind = this.buffBox.open();
    if (!kind) return;
    const main = this.stats.main, tip = { wx: this.x, wy: this.y, h: 1.4 };
    if (aimed) {
      this.party.fire(main, [], this.viewBearing);
      this.sounds.fire(main, 1);
      this.party.weaponTip(main, tip);
      this.boxView.tracer(tip.wx, tip.wy, tip.h, wx, wy, h);
    }
    this.boxView.burst(kind, wx, wy, h);
    if (kind === 'sky') { this.boxView.shower(this.x, this.y); this.rig.shake(.5); }
    this.audio.play(kind === 'sky' ? 'boxSky' : 'boxGround', kind === 'sky' ? .75 : .6);
    this.frenzy.start(kind);
    this.frenzyFx.start();
    for (const cls of this.stats.active) this.party.flash(cls);
    this.refreshBlessing();
    this.hud.cheer(kind === 'sky' ? 'SKY SHOT!' : 'Gift opened!', boostText(this.frenzy.boost!), kind === 'sky');
  }

  /** 디버그·스크린샷: 상자를 지금 부르거나(arrive), 땅에 놓거나(land), 바로 연다. */
  debugBuffBox(what: 'arrive' | 'land' | BoxHit): void {
    if (what !== 'land' && what !== 'ground') { this.buffBox.arrive(this.viewBearing); if (what === 'sky') this.openBox(true); return; }
    this.buffBox.arrive(this.viewBearing);
    this.buffBox.step(this.data.balance.buffBox.flight, this.viewBearing);
    if (what === 'ground') this.openBox(false);
  }

  /** 축복이 걸리거나 끝났을 때 능력치와 기술 모양을 다시 맞춘다. */
  private refreshBlessing(): void {
    this.stats = this.partyStats();
    this.applyShotWidths();
  }

  /**
   * 성직자의 축복 한 번: target을 세기 k로. 받은 영웅에게 빛 구슬이 날아가고 능력치가 바로 바뀐다.
   * 받은 영웅이 없으면(고용한 동료가 없다) false.
   */
  private blessHero(target: ClassId | null, k: number, manual = false): boolean {
    if (!target) return false;
    const given = this.blessings.bless(target, k, this.stats, manual);
    if (!given.length) return false;
    this.party.blessPose('priest', target);
    this.priestCasting = .24;
    const guardian = manual && k >= 1 ? this.stats.union.spiritLevels?.priest : undefined;
    this.blessingFx.cast('priest', given, guardian);
    this.audio.play('sanctuary', .3, 1.24);
    this.refreshBlessing();
    return true;
  }

  /** 동료는 스스로 집을 지키고 주인공은 자동 발사 중에만 돕는다. 축복과 합동기가 우선이다. */
  private priestDefense(dt: number): void {
    const main = this.stats.main === 'priest';
    const ready = main ? this.flow.autoOperating && !this.catReady && !this.pick.joined.length
      : !this.companionSim.resting && !this.pick.joined.includes('priest') && !(this.flow.charging && this.pick.joined.length);
    const canThrow = ready && this.stats.active.includes('priest') && !this.truce && !this.raidHeld
      && this.priestVisit < 0 && this.priestCasting <= 0;
    const at = canThrow ? this.party.heroSpots(this.spots).find(h => h.cls === 'priest') : undefined;
    const facing = main ? undefined : this.turrets.posts.get('priest')?.facing;
    for (const e of this.yardGrenades.step(dt, this.visitors, this.stats, at, facing)) {
      if (e.type === 'kill') this.progress.gold += e.gold;
      if (e.type !== 'grenade') continue;
      this.raidCombat.grenade(e, true, this.yardSound(e.x, e.y));
      if (e.act === 'shot') this.party.fire('priest', [], Math.atan2(e.tx! - e.x, e.ty! - e.y));
    }
    this.raidCombat.updateYardGrenades(dt, this.stage.camera.quaternion);
  }

  /** 주인공 성직자가 쏜 축복: 자동 발사면 축복이 가장 먼저 끝나는 영웅, 아니면 조준 방향에 가장 가까운 영웅. */
  private priestShot(bearing: number, ratio: number, auto: boolean): void {
    const k = Math.max(.25, Math.min(1, ratio));
    let target: ClassId | null = auto ? this.blessings.neediest(this.stats) : null;
    if (!auto) {
      let best = -Infinity;
      for (const h of this.party.heroSpots(this.spots)) {
        if (h.cls === 'priest' || !this.stats.active.includes(h.cls)) continue;
        const dx = h.wx - this.x, dy = h.wy - this.y;
        const facing = Math.cos(Math.atan2(dx, dy) - bearing);
        if (facing > best) { best = facing; target = h.cls; }
      }
    }
    if (!this.blessHero(target, k, !auto)) this.audio.play('denied', .35);
  }

  /** 동료 성직자가 주인공 곁에 닿으면(오래 걸리면 그 자리에서) 축복한다. */
  private priestVisitFrame(dt: number): void {
    if (this.priestVisit < 0) return;
    const main = this.stats.main;
    if (main === 'priest' || !this.stats.active.includes('priest')) { this.endPriestVisit(); return; }
    this.priestVisit += dt;
    if (!this.turrets.posts.has('priest') && !this.party.arrived('priest') && this.priestVisit < 6) return;
    this.blessHero(main, this.stats.autoCharge ?? AUTO_FIRE_RATIO);
    this.endPriestVisit();
  }

  private endPriestVisit(): void {
    this.priestVisit = -1;
    this.party.leave('priest');
  }

  private refreshParty(): void {
    this.blessingFx.setLevels(this.data.nodes, this.progress.levels);
    this.stats = this.partyStats();
    this.world.setRelics(ownedRelics(this.progress, this.data).map(r => r.id));
    this.applyShotWidths();
    const before = this.unlocked;
    this.pick.sync(this.progress, this.stats, this.unionLeader);
    this.unlocked = unlockedClasses(this.progress, this.data);
    this.world.setFence(this.stats.house.fence, this.stats.house.spikes > 0);
    if (before.length > 0) for (const c of newlyHired(before, this.unlocked)) this.fresh.add(c);
    const cleaning = this.progress.cleanup.remaining > 0 ? this.progress.cleanup.classes : [];
    this.party.sync(this.unlocked, cleaning);
    this.party.setMain(this.stats.main);
    this.refreshTier();
  }

  /** 연출 단계: 산 노드 레벨 합에서(디버그로 고정했으면 그 값). */
  private refreshTier(): void {
    const tier = this.debugTier ?? spectacleTier(this.progress.levels, this.data.balance.spectacle);
    this.spectacle.setTier(tier);
    this.effects.setSpectacle(this.data.balance.spectacle, tier, this.spectacle);
  }

  // ---------- 판 ----------

  /** aimed: 용을 겨누고 쏘았나(장면 도구가 정할 때만 넘긴다) */
  private startRun(launch: Launch, aimed?: boolean): void {
    if (!this.flow.launch()) return;
    this.party.setAsleep(null);
    this.clearCompanionShots();
    const p = this.progress;
    this.stats = this.partyStats(p);
    const members = this.takeUnion();
    launch = this.towardDragon(launch, aimed);
    if (!launch.sky) launch = this.atBee(launch, members.length > 1);
    const locked = launch.sky ? null : this.castleLock(launch, this.stats, members);
    launch = locked ? locked.launch : this.level(launch);
    // 인간 성을 겨눈 한 발에는 신수가 따라나서지 않는다. 힘은 그대로다
    const stats = locked?.gate === -1 ? restGuardians(this.stats) : this.stats;
    const taken = this.stowed.flatMap((x) => x.run.sim.result().landmarksKilled);
    const sim = this.worldRun(launch, stats, members, [...p.landmarksDone, ...taken]);
    const monsters = sim.monsters;
    sim.onMore = ms => this.view.extendRun(ms);
    const union = sim.union;
    this.view.setRun(monsters);
    this.applyShotWidths();
    this.world.wonders.rest(p.wondersDone, !!p.dragon);
    this.world.wonders.camp.solid = !!sim.camp;
    this.reactions.clear();
    this.stepper.reset();
    this.steer = this.steerPush = 0;
    this.charge = this.zoom = 0;
    this.viewBearing = launch.bearing;
    // 합동기는 참여자들의 얼굴 컷인부터(그동안 판은 멈춘다). 그다음 공격 박자, 그다음 추적.
    if (union) {
      // 동료가 발사 방향을 보고 서도록 자세부터 정한다
      this.party.setPose(launch.ox, launch.oy, launch.bearing);
      this.party.assemble(union.members);
    }
    const full = launch.chargeRatio >= 1;
    const open = full || union ? stats.union.spirits ?? [] : [];
    // 4인은 얼굴로 파고드는 순간부터 네 갈래 컷까지 저마다의 색을 지킨다. 2·3인은 합쳐진 빛으로 이어진다
    const light = union && unionPalette(union.id), blaze = light && union.members.length > 3 ? ownPalette(parseInt(this.data.balance.spectacle.colors[this.party.main].slice(1), 16), light.ink) : light;
    if (this.spectacle.launch(launch.chargeRatio, union?.members, open, stats.union.spiritLevels, blaze || undefined)) {
      if (this.spectacle.ignition === null) this.sounds.startCut();
      else { this.audio.play('assemble', .5, .86); this.audio.play('ready', .3, .8); }
    }
    // 네 신수가 화면을 채우면 마당 동작이 끝나기 전에 발사 직후부터 비행 카메라를 쓴다.
    const squadRush = full && union?.members.length === 4 && open.length === 4;
    const finish = full && union?.members.length === 3 ? assaultOf(this.party.main, 3) : 'beam', held = finish === 'beam' ? null : TRIO_FINISH[finish];
    this.strikeAt = held ? held.strike : full && union?.members.length === 2 ? BEAM_AT : STRIKE_AT;
    this.launchAt = held ? held.launch : this.strikeAt;
    const base = beatSeconds(this.spectacle.tier, this.data.balance.spectacle), beat = held ? held.launch + RELEASE_AFTER : union && full ? Math.min(base, this.strikeAt + RELEASE_AFTER) : base;
    // 혼자 가득 모아 쏘면 등 뒤 구도 그대로 기를 모아 내지른다(solo-cinema.ts)
    this.endSolo();
    this.effects.clearFinish();
    if (full && !union) {
      this.soloT = 0;
      this.strikeAt = this.launchAt = SOLO_STRIKE;
      this.stepper.prime();   // 내지르는 순간 바로 나간다
      this.effects.solo.begin(this.stats.main, launch.ox, launch.oy, launch.bearing, this.effects.growthOf(this.stats.main), open.includes(this.stats.main) ? stats.union.spiritLevels : undefined);
    }
    // 넷이 이미 함께 공격했으니 발사 동작을 다시 기다리지 않는다. 신수가 없으면 곧바로 비행으로 이어진다
    const { gathers, resumes } = this.spectacle.cutIn, struck = full && !!union && gathers;
    this.joint = struck && !resumes;
    if (this.joint) { this.launchAt = 0; this.strikeAt = STRIKE_AT; }
    this.struckAt = -1;
    this.beat.start(struck && (squadRush || this.joint) ? squadRush ? 0 : .16 : squadRush ? Math.min(beat, STRIKE_AT + .13) : full && !union ? SOLO_HOLD : beat, union !== null);
    this.party.setCharge(union ? 1 : 0, union?.members);
    this.effects.setBeasts(open, full, !union && full ? this.stats.main : undefined, stats.union.spiritLevels);
    this.beastShot = -1;
    this.beastFlight.start(union && full ? union.members.filter((c) => open.includes(c)).length : 0, union?.members.length === 4);
    this.effects.setFlightSpeed(this.stats.flightSpeed);
    this.party.setPose(launch.ox, launch.oy, launch.bearing);
    if (union && full) this.cinema.begin(union.id, union.members, launch.ox, launch.oy, launch.bearing);
    else this.cinema.reset();
    this.stowGate.reset();
    this.input.setTouchButtons({ fire: !this.spectacle.cutting && (this.stats.barrage ?? 0) > 0, shoot: false, tree: false });
    this.run = {
      sim, launch, gate: locked?.gate ?? 0, stats, realElapsed: 0, flown: 0, speed: 0, endCls: null, kills: 0, gold: 0, scale: 1, linger: 0,
      leadWx: launch.ox, leadWy: launch.oy, leadH: this.data.balance.shot.launchHeight, landmarks: [],
      wonders: monsters.filter((m) => m.key.startsWith(WONDER_PREFIX)),
    };
  }

  // ---------- 고양이 달리기 ----------

  /** 넷이 함께 쏘는 장면: 저마다의 공격 소리, 금 가는 소리, 숨죽이는 소리, 깨지는 소리 */
  private strikeSounds(now: number): void {
    const was = this.struckAt;
    this.struckAt = now;
    if (now < 0) return;
    const passed = (at: number): boolean => was < at && now >= at;
    if (passed(FOUR_STRIKE.grip - .025)) this.audio.play('slice', .26, 1.55);
    if (passed(FOUR_STRIKE.pull)) this.audio.play('rush', .38, 1.55);
    if (passed(FOUR_STRIKE.hit)) { for (const c of CLASS_ORDER) this.audio.play(c, .42); this.audio.play('pulse', .5, .9); }
    if (passed(FOUR_STRIKE.crack)) { this.audio.play('wardCrack', .75, .9); this.rig.shake(.8); }
    if (passed(FOUR_STRIKE.gathered - .08)) this.audio.play('lightSwallow', .5, 1.3);
    if (passed(FOUR_STRIKE.burst - .02)) { this.audio.play('blast', .7, .7); this.audio.play('wardShatter', .75, 1); this.rig.shake(1); }
  }

  /** 고양이를 겨눈 쪽으로 내보낸다. 덜 모았으면 앞마당을 한 번 덮치고 온다. */
  private startCatRun(bearing: number, chargeRatio: number): void {
    const p = this.progress;
    if (!this.flow.launch()) return;
    this.party.setAsleep(null);
    this.clearCompanionShots();
    this.stats = this.partyStats(p);
    const { wx, wy } = this.yardCat.spot, hop = chargeRatio < 1;
    const launch: Launch = {
      ox: wx, oy: wy, bearing, chargeRatio: Math.min(1, chargeRatio), pitch: 0,
      dash: { d: 0, x: 0, reach: catReach(p, chargeRatio, this.data), hop: hop || undefined },
    };
    const sim = this.worldRun(launch, this.stats, [], p.landmarksDone);
    sim.onMore = ms => this.view.extendRun(ms);
    this.view.setRun(sim.monsters);
    this.world.wonders.rest(p.wondersDone, !!p.dragon);
    this.world.wonders.camp.solid = !p.wondersDone.includes('dwarf');
    this.reactions.clear();
    this.stepper.reset();
    this.steer = this.steerPush = 0;
    this.charge = this.zoom = 0;
    this.viewBearing = bearing;
    this.party.setCharge(0);
    this.endSolo();
    this.effects.clearFinish();
    this.effects.setBeasts([], false, undefined, undefined);
    this.beastFlight.start(0, false);
    this.cinema.reset();
    this.beat.cancel();
    this.stowGate.reset();
    this.input.setTouchButtons({ fire: false, shoot: false, tree: false });
    this.yardCat.lift();
    this.trod = undefined; this.catLanded = false;
    this.catDash.begin(this.yardCat.body);
    this.run = {
      sim, launch, gate: 0, stats: this.stats, realElapsed: 0, flown: 0, speed: 0, endCls: null, kills: 0, gold: 0, scale: 1, linger: 0,
      leadWx: wx, leadWy: wy, leadH: this.data.balance.shot.launchHeight, landmarks: [], wonders: [],
    };
  }

  private catRunFrame(s: InputState, dt: number, r: RunState): void {
    const { sim } = r, cat = sim.cat!, skip = s.firePressed || this.cutTap;
    this.cutTap = false;
    this.spectacle.runDt(dt);
    this.visitors.stepEscapes(dt);
    r.realElapsed += dt;
    r.flown += dt;
    // 빠를수록 기술과 같은 만큼 완만하게 휜다
    r.scale = Math.max(1, r.speed / r.stats.flightSpeed);
    if (!cat.hop) this.steerFrame(s, dt, r);
    const last = cat.at;
    for (let n = this.stepper.advance(dt, 1); n > 0 && !sim.finished; n--) {
      for (const e of sim.step(this.stepper.step)) this.onSimEvent(r, e);
    }
    this.effects.sync([]);
    this.view.followShots([]);
    const now = cat.at;
    if (this.fog.revealSegment(last.wx, last.wy, now.wx, now.wy, SHOT_REVEAL)) this.progress.fog = this.fog.encode();
    this.catFrame(r, dt);
    if (!sim.finished) return;
    r.linger += dt;
    // 멈춘 자리에 그대로 남으므로 화면을 끊지 않는다
    if (r.linger >= (cat.hop ? HOP_REST : DASH_REST) || (skip && r.linger > .5)) this.endRun();
  }

  /** 들판의 마물은 용의 보물 더미에 오르지 않는다 */
  private readonly onTreasure = (wx: number, wy: number): boolean => { const w = this.data.wonders.find(o => o.id === 'dragon')!; return Math.hypot(wx - w.x, wy - w.y) < TREASURE; };

  /** 고양이의 몸과 그 뒤를 쫓는 카메라. 폴짝 뛸 때는 바로 뒤에서 본다. */
  private catFrame(r: RunState, dt: number): void {
    const cat = r.sim.cat!, { ox, oy, bearing } = r.launch;
    // 규칙 간격 사이를 이어 그려 빠르게 달려도 떨리지 않는다
    const at = toWorld(cat.d + (cat.done ? 0 : (cat.d - cat.was) * this.stepper.alpha), cat.x, ox, oy, bearing);
    r.leadWx = at.wx; r.leadWy = at.wy;
    r.speed = cat.done ? r.speed : (cat.d - cat.was) / this.stepper.step;
    this.catDash.update(dt, cat, at.wx, at.wy, bearing);
    this.catFooting(at.wx, at.wy, dt);
    if (this.flow.mode === 'run') this.trample(cat, at, bearing, r.speed);
    this.rig.catAir = cat.hop ? undefined : this.catDash.air;
    // 모으며 다가선 만큼 가까이 붙은 채로 뛰쳐나간다. 멀리 달릴 때는 몸이 커지는 만큼만 물러난다
    if (cat.hop) this.rig.setCat(at.wx, at.wy, bearing, 1, this.pitch);
    else this.rig.follow(at.wx, at.wy, bearing + this.steer * STEER_CAMERA, dt, r.leadH, CAT_VIEW, true, CAT_SPAN);
  }

  /** 고양이가 밟은 땅의 높이를 카메라가 부드럽게 따라간다. */
  private catFooting(wx: number, wy: number, dt: number): void {
    const to = this.world.wonders.ground(wx, wy), { rig } = this;
    rig.catGround += (to - rig.catGround) * (1 - Math.exp(-5 * dt));
    if (Math.abs(to - rig.catGround) < .01) rig.catGround = to;
  }

  private trod?: { wx: number; wy: number };
  private catLanded = false;
  private crashAt = 0;
  /** 달리는 고양이의 앞길과 내려앉은 자리에 있는 나무와 집은 모두 부서진다. */
  private trample(cat: CatRunner, at: { wx: number; wy: number }, bearing: number, speed: number): void {
    // 몸이 닿기 직전에 부서져야 뚫고 나가는 것처럼 보인다
    const lead = cat.done ? 0 : Math.min(14, speed * .04), to = { wx: at.wx + Math.sin(bearing) * lead, wy: at.wy + Math.cos(bearing) * lead };
    let n = this.effects.trample(this.trod ?? at, to, bearing, cat.hop ? 7 : CAT_WIDTH);
    this.trod = to;
    if (cat.done && !this.catLanded) { this.catLanded = true; n += this.effects.trample(at, at, bearing, cat.hop ? CAT_HOP_POUNCE : CAT_POUNCE); }
    if (!n) return;
    this.rig.shake(Math.min(.3, .08 * n));
    const now = performance.now() / 1000;
    if (now - this.crashAt > .12) { this.crashAt = now; this.audio.play('stone', Math.min(.4, .16 + .05 * n), .85 + .3 * Math.random()); }
  }

  private napFor = 0;
  /** 잠든 고양이: 화면이 천천히 물러나고 Z가 피어오른다. */
  private catNap(dt: number): void {
    const nap = this.catReady && this.yardCat.napping, { rig } = this;
    this.napFor = nap ? this.napFor + dt : 0;
    rig.catNap = Math.min(1, Math.max(0, rig.catNap + (nap ? dt / 3.6 : -dt / .7)));
    if (this.napFor <= .4) return;
    const { wx, wy } = this.yardCat.spot, c = Math.cos(this.viewBearing), s = Math.sin(this.viewBearing);
    for (let i = 0; i < 3; i++) {
      const t = this.napFor * .32 + i / 3, k = t % 1;
      if (this.napFor * .32 < 1 && t < i / 3 + .05) continue;
      const side = 1.6 + 2.2 * k + .4 * Math.sin(t * 9);
      this.view.emotes.sleepy(wx + c * side, wy - s * side, this.yardCat.height + 7.6 + 5 * k, 3.6 * Math.sin(Math.PI * Math.min(1, k * 1.1 + .05)));
    }
  }

  /** 신수 카메라: 기술과 함께 움직이며 측면을 거쳐 발사 사선에 멈춘다. */
  private beastCamera(r: RunState, seconds: number, beasts: readonly ClassId[], h: number): void {
    const lead = r.sim.projectiles.find((p) => p.union && p.alive);
    if (!lead) return;
    const position = beasts.length === 4
      ? this.effects.squadFocus(lead, this.stepper.remainder * r.stats.flightSpeed * (1 - squadRelease(seconds)))
      : undefined;
    const w = position ?? toWorld(lead.d, lead.x, lead.ox, lead.oy, lead.bearing);
    h = position?.h ?? h;
    r.leadWx = w.wx; r.leadWy = w.wy; r.leadH = h;
    const fx = Math.sin(lead.bearing), fy = Math.cos(lead.bearing);
    const squad = r.sim.union?.members.length === 4;
    const c = beastCamera(seconds, beasts, squad, this.stage.camera.aspect);
    const up = h - this.data.balance.shot.launchHeight, tilt = r.launch.sky ? lead.slope : 0;
    // 화면 좌표: x = sim x, z = -sim y. 오른쪽 = (fy, -fx)
    this.poseEye.set(fx * c.ahead + fy * c.right, Math.max(squad ? 1.4 : 1, c.up + up + c.ahead * tilt), -(fy * c.ahead - fx * c.right));
    this.poseLook.set(fx * c.look, c.lookY + up + c.look * tilt, -fy * c.look);
    this.rig.setStatic(this.poseEye, this.poseLook, w.wx, w.wy, false, c);
    this.rig.snap();
    this.rig.carryH = h;
    if (squad) {
      // 덮쳐 온다 → 휘돈다 → 조여든다 → 터진다
      const shot = seconds < SQUAD_WHIP ? 0 : seconds < SQUAD_MERGE ? 1 : seconds < SQUAD_FIRE ? 2 : 3;
      if (shot !== this.beastShot) {
        this.beastShot = shot;
        if (shot === 0) { this.audio.play('pack', .48); this.spectacle.flash(.16); this.rig.shake(.45); }
        else if (shot === 1) { this.audio.play('rush', .5, 1.35); this.rig.shake(.3); }
        else if (shot === 2) this.audio.play('assemble', .4, 1.2);
        else this.audio.play('pierce', .45, .85);
      }
      return;
    }
    this.sounds.beasts(seconds, beasts);
    // 틈에서 터져 나오고, 얼굴들이 화면을 채우고, 곁을 스치는 순간마다 울린다. 화면을 하얗게 덮어 장면을 끊지 않는다.
    const shot = seconds < RUSH_HIT * .8 ? 0 : seconds < PASS_FROM + .1 ? 1 : 2;
    if (shot !== this.beastShot) {
      this.beastShot = shot;
      this.rig.shake([.4, .85, .6][shot]);
      if (shot === 0) {
        this.spectacle.flash(.1);
        // 화면이 유리처럼 깨져 흩어지는 소리(칼은 가를 때 이미 냈다)
        if (this.cinema.assault !== 'blade') this.audio.play('stone', .46, 1.7);
      }
    }
  }

  private runFrame(s: InputState, dt: number): void {
    const r = this.run!;
    const sim = r.sim;
    if (sim.cat) { this.catRunFrame(s, dt, r); return; }
    // 미완충 합동기는 컷인과 발사 동작까지 보여 준다. 세 자리가 다 찬 경우도
    // 마당에 머물며, 자리가 나면 추적 없이 남은 공격을 넘긴다.
    const follow = r.launch.chargeRatio >= 1;
    if (!follow && !this.beat.holdsYard && (sim.finished || shotsInAir(this.stowed).others < MAX_BACKGROUND_SHOTS)) {
      this.stow(r);
      return;
    }
    if (follow && this.stowGate.update(s) && this.canStow(r)) { this.stow(r); return; }
    // 컷인·신수 연출 건너뛰기(발사 입력의 누르기만 읽는다: 입력 상태는 그대로)
    const skip = s.firePressed || this.cutTap;
    if (skip || (this.noScenes && this.spectacle.cutting)) { this.opts.teamInk?.skip(); this.sounds.skipCut(); this.spectacle.skip(); this.effects.skipBeasts(); }
    // 혼자 쏘는 발사도 누르면 곧바로 내지르고 기술을 쫓아간다
    if (skip && this.soloT < SOLO_HOLD) { this.soloT = SOLO_HOLD; this.launchAt = 0; this.beat.elapsed = Math.max(this.beat.elapsed, SOLO_HOLD); }
    this.cutTap = false;
    const wasCut = this.spectacle.cutting, before = this.spectacle.ignition;
    // 컷인 동안 0, 큰 처치 멈춤 동안 느리게: sim 고정 단계와 이펙트가 이 시간으로 간다(실제 시간 기록은 그대로)
    const fx = this.spectacle.runDt(dt) * this.cinema.rate;
    this.fxDt = fx;
    this.visitors.stepEscapes(fx);
    const cut = this.spectacle.cutIn;
    if (before !== null) {
      const now = this.spectacle.ignition;
      if (now === null && cut.active) this.sounds.startCut();
      if (now !== null && before < IGNITE_BURST && now >= IGNITE_BURST) { this.audio.play('pulse', .55, .8); this.audio.play('blast', .3, .7); this.rig.shake(.8); }
      // 부른 동료가 차례로 뛰어내려 땅을 울린다
      const seconds = this.data.balance.spectacle.union.igniteSeconds;
      for (let i = 0; now !== null && i < (this.run?.sim.union?.members.length ?? 1) - 1; i++) {
        const land = landAt(i) / seconds;
        if (before < land && now >= land) this.audio.play('stone', .34, .72 + .1 * i);
      }
      if (now !== null && before < IGNITE_DIVE && now >= IGNITE_DIVE) this.audio.play('rush', .45, .85);
      if (now !== null && before < IGNITE_GLARE && now >= IGNITE_GLARE) { this.audio.play('pulse', .4, 1.5); this.rig.shake(.35); }
    }
    if (cut.gathers) this.strikeSounds(cut.strikeAge);
    if (cut.active && cut.elapsed >= 0) this.sounds.cut(cut.count, cutActProgress(cut.count, cut.progress), this.spectacle.order);
    if (wasCut && !this.spectacle.cutting) {
      this.party.setCharge(0);
      this.input.setTouchButtons({ fire: (this.stats.barrage ?? 0) > 0 });
    }
    // 공격 박자: 컷인이 먹은 프레임 다음부터. 시작하는 프레임에 파티가 차례 공격을 예약한다(sim 발사가 먼저 오면 그때 휘두른다).
    // sim은 이 프레임부터 평소대로 돈다: 박자는 화면(카메라·동작)만 늦추고 sim 시간·실제 시간을 늘리지 않는다.
    if (this.beat.update(dt, wasCut)) {
      const tune = this.data.balance.spectacle;
      const len = beatSeconds(this.spectacle.tier, tune);
      const wind = Number.isFinite(this.soloT) ? SOLO_WIND : 0;
      this.party.volley((i) => wind + volleyDelay(i, len, tune), follow || !!sim.union);
      if (sim.union && r.launch.chargeRatio >= 1 && !this.spectacle.squadTransition) this.audio.play('rush', .5, 1.2);
    }
    r.realElapsed += dt;
    // 신수 등장 중에는 배속하지 않는다(카메라를 앞질러 안 보이게 되지 않게)
    // 첫 물리 틱에서 생성한 신수 대열을 다음 프레임에 읽는다. 그 전까지는 네 칸을 유지한다.
    const holdYard = this.beat.holdsYard || (this.spectacle.squadTransition && sim.time === 0 && !sim.finished);
    this.effects.holdBeasts = holdYard;
    if (follow && !holdYard) this.companionsAway(dt, sim.union?.members);
    const beast = this.effects.beastAge();
    this.beastFlight.update(beast?.seconds ?? null, sim.leadDistance() > 0);
    r.scale = sim.finished || this.beastFlight.holdsSpeed ? 1 : timeScale(sim.leadDistance(), r.stats.flightSpeed, r.realElapsed, this.data.balance);
    if (sim.leadDistance() > 0) r.flown += fx;
    // 카메라가 따라붙기 전에 기술이 달아나지 않게(앞쪽에서 부서지는 것을 놓치지 않는다)
    const solo = !sim.union && follow ? r.stats.main : null;
    const rush = solo === 'archer' || solo === 'sword';
    const hold = rush ? (solo === 'archer' ? .075 : .15) : beatSeconds(this.spectacle.tier, this.data.balance.spectacle);
    const base = Math.min(r.scale * r.stats.flightSpeed, launchSpeedCap(r.flown, hold));
    // 충돌 간격은 그대로 두고 화면 한 프레임에 진행할 고정 틱 수만 조정한다.
    r.scale = (rush ? launchRush(solo, r.flown, base) : base) / r.stats.flightSpeed;
    if (this.opts.chase && !sim.finished) r.scale *= this.opts.chase.speed(r.flown);
    // 신수 정면에서 빛으로 전환되는 동안 카메라가 따라갈 속도로 제한한다.
    if (beast?.beasts.length === 4 && !this.beat.holdsYard && !sim.finished) {
      const launch = Math.min(r.scale, 84 / r.stats.flightSpeed);
      r.scale = launch + (r.scale - launch) * squadRelease(beast.seconds);
    }
    // 쓰러뜨리고도 힘이 남은 공격은 용이 떨어지는 동안 천천히 기어간다
    if (r.dragonDrop !== undefined && r.dragonT! < r.dragonDrop && r.dragonT! + dt >= r.dragonDrop) {
      this.effects.clearFinish();
      this.world.wonders.dragon.fall();
      this.audio.play('roar', .55, .7);
    }
    if (r.dragon === 'hit' && r.dragonT! < 1.25 && r.dragonT! + dt >= 1.25 && this.dragonWatched(r)) {
      this.audio.play('roar', .49, .86);
      this.rig.shake(.22);
    }
    if (r.catT !== undefined) { const before = r.catT; r.catT += dt; if (before < 0 && r.catT >= 0) this.nudgeGiantCat(r); }
    if (r.campT !== undefined) this.campFrame(r, dt);
    if (r.dragonT !== undefined) { r.dragonT += dt; if (this.dragonWatched(r) && !sim.finished && !r.launch.sky) r.scale = 40 / r.stats.flightSpeed; }
    this.effects.quiet = r.scale > QUIET_SCALE;
    if (follow) this.steerFrame(s, dt, r);
    // 공격 동작이 무기를 휘두르는 때에 맞춰 기술이 나간다
    const n = this.beat.phase === 'beat' && this.beat.elapsed < this.launchAt ? 0 : this.stepper.advance(fx, r.scale);
    this.stepsTotal += n;
    this.maxStepsInFrame = Math.max(this.maxStepsInFrame, n);
    this.maxRunScale = Math.max(this.maxRunScale, r.scale);
    const step = this.stepper.step;
    // 고정 틱 여러 번이 같은 화면을 공유하므로 실제 발동한 순간에 한 번만 조회한다.
    let screen: (() => Monster[]) | undefined = () => {
      screen = undefined;
      return this.view.screenTargets();
    };
    // 이벤트는 만들어진 그 단계에서 곧바로 화면에 넘긴다(다음 판의 같은 번호 몬스터에 늦게 닿지 않게)
    for (let i = 0; i < n && !sim.finished; i++) {
      for (const e of sim.step(step, screen)) this.onSimEvent(r, e);
    }
    // 결계에 막혔으면 뒤따르던 유물 공격은 그 자리에서 셈을 마친다: 카메라가 성문 앞에 멈춰 기다리지 않는다
    if (follow && !sim.finished && this.rebuffDue(r)) for (let i = 0; i < 4000 && !sim.finished; i++) for (const e of sim.step(step)) this.onSimEvent(r, e);
    if (follow && n) this.checkWonders(r);
    if (r.beeT !== undefined) {
      const before = r.beeT;
      r.beeT += dt;
      if (r.beesDone && before < KNOCK_SECONDS && r.beeT >= KNOCK_SECONDS) { this.elvesCheer(); this.rig.snap(); }
      const at = (t: number): boolean => !!r.beesDone && before < KNOCK_SECONDS + t && r.beeT! >= KNOCK_SECONDS + t;
      if (at(BEE_GIFT)) this.audio.play('join', .5);
      if (at(BEE_GIFT + GIFT_CARD)) this.hand();
    }
    this.beeStruck(r);
    const speed = r.stats.flightSpeed * r.scale;
    this.rig.drama = follow && sim.union && !sim.finished ? 1 : 0;
    if (!sim.finished) r.speed = speed;
    this.effects.setFlightSpeed(speed);
    // 발사 직후의 느린 배속에서는 한 틱이 여러 프레임에 걸친다. 틱 사이는 이어 그려 멈췄다 튀지 않게 한다(판정은 그대로)
    this.effects.ahead = follow && !sim.union && !sim.finished ? this.stepper.remainder * r.stats.flightSpeed : 0;
    this.effects.sync(sim.projectiles, follow ? 'follow' : 'normal');
    this.view.followShots(sim.projectiles);
    if (this.opens(r.launch)) this.revealTrail(sim.projectiles);
    if (sim.finished && this.endsStory(r)) { this.endRun(); return; }
    // 컷인(시간이 멈춘 사이)과 공격 박자 동안 카메라는 확대를 풀며 마당 백뷰로 파티를 붙잡고,
    // 박자가 끝나면 추적 카메라로 부드럽게 넘어간다(CameraRig 모드 섞기, 그동안 기술은 이미 날아가고 있다)
    const staged = follow && this.unionShot(r, dt);
    if (staged) { /* 합동기 연출이 카메라를 쥐고 있다 */ }
    else if (!follow || holdYard) this.rig.setYard(r.launch.ox, r.launch.oy, r.launch.bearing, 0, this.pitch);
    // 신수는 이 프레임에 fx만큼 더 나아간 모습으로 그려진다. 카메라가 한 프레임 늦으면 컷이 바뀔 때마다 엉뚱한 구도가 한 장 낀다
    else if (beast) this.beastCamera(r, beast.seconds + fx * (sim.union?.members.length === 4 ? SQUAD_RATE : TEAM_RATE), beast.beasts, this.effects.beastAge()?.h ?? beast.h);   // 솟는 공격은 이 프레임에 옮긴 높이를 봐야 화면에서 벗어나지 않는다
    else if ((r.catT ?? -1) >= 0) this.catCamera(r);
    else if (r.beeT !== undefined) this.beeCamera(r);
    else if ((r.campT ?? -1) >= 0) this.campCamera(r);
    else if (r.dragonT !== undefined && (sim.finished || (this.dragonWatched(r) && (r.dragonDrop === undefined || this.cinema.struck)))) this.dragonCamera(r);
    else {
      this.followLead(dt);
      if (this.beastFlight.cutsBack) this.rig.snap();
    }
    // 밤에 쏜 기술이 다음 장면에서 대낮으로 튀지 않게 한다
    if (!staged && follow && sim.union && !holdYard && !sim.finished) {
      const four = !!beast && sim.union.members.length === 4;
      this.cinema.dusk(dt, r.leadWx, r.leadWy, r.leadH, beast ? this.poseEye.length() : 12, !beast ? 0 : four ? SQUAD_NIGHT : beastSeconds() / TEAM_RATE - .3, four ? SQUAD_DAWN : undefined);
      if (four) this.cinema.fuse((beast.seconds - SQUAD_FIRE) / SQUAD_RATE);
    }
    // 터졌거나 용을 맞히면 구름이 밀려나며 걷힌다. 왕벌이나 용을 겨눈 공격은 표적이 보이도록 구름 없이 난다
    if (follow) this.skyRoad.update(r.launch.sky && !r.launch.sky.prey && r.launch.sky.bee === undefined && !holdYard && !sim.finished && !this.dragonWatched(r) ? { wx: r.leadWx, wy: r.leadWy, h: r.leadH, d: sim.leadDistance(), bearing: r.launch.bearing, slope: this.rig.climb || r.launch.sky.slope } : null, this.fxDt);
    this.soloFrame(r, dt);
    const watching = this.dragonWatched(r);
    this.spectacle.run(dt, speed, follow && !sim.finished && !watching, this.effects.chainLevel, holdYard, beast?.seconds, beast?.pack);
    if (staged) this.rig.rumble = this.cinema.rumble;
    if (!follow) return;
    if (sim.finished) {
      const { struck } = this.cinema;
      // 공격이 닿은 곳의 마물이 놀라고 화나서 그 길로 몰려온다
      if (r.angry === undefined) {
        const reach = sim.leadDistance();
        r.angry = !struck && this.opens(r.launch) && r.launch.chargeRatio >= 1 && !r.launch.dash && r.catT === undefined && r.campT === undefined && r.beeT === undefined && !r.dragon && this.siege.digs(r.launch, reach)
          && this.life.rouse(r.leadWx, r.leadWy, r.launch.bearing, this.data.zones.gatekeepers.find((g) => g > Math.hypot(r.leadWx, r.leadWy) - 1)) >= 5;
        if (r.angry) this.audio.play('raidHorn', .35, 1.25);
      }
      if (r.angry) this.life.step(dt);
      r.linger += dt;
      const base = !struck ? LINGER_SECONDS : r.launch.sky && !r.dragon ? 1.96 : this.data.balance.spectacle.union.lingerSeconds;
      const linger = r.angry ? Math.max(base, ANGRY_SECONDS) : r.campT !== undefined ? CAMP_SECONDS + (struck ? CAT_BLAST : 0) + FADE_OUT * .5 : r.beeT !== undefined ? KNOCK_SECONDS + (r.beesDone ? TREE_SECONDS : 0) + FADE_OUT : r.catT !== undefined ? (r.dozing ? STIR + FADE_OUT * .5 : WAKE_SECONDS) + (struck ? CAT_BLAST : 0) + FADE_OUT * .5 : r.dragon ? Math.max(base, DRAGON_WATCH + .2 + (r.dragonDrop ?? 0)) : base;
      // 큰 폭발은 한 번 본 뒤부터 눌러서 넘길 수 있다
      const event = r.catT !== undefined || r.campT !== undefined || r.beeT !== undefined;
      const canSkip = struck || event || r.angry || r.dragonT !== undefined;
      const skipAfter = struck && !event && !r.launch.sky ? UNION_SEEN : .5;
      if (canSkip && skip && r.linger > skipAfter) r.linger = Math.max(r.linger, linger - FADE_OUT);
      if (r.linger >= linger - FADE_OUT && !this.endsStory(r) && !this.bestAhead(r)) this.blackout.close();
      if (r.linger >= linger) this.endRun();
    }
  }

  /** 혼자 가득 모아 쏜 뒤 흐른 실제 시간(초). 연출이 없으면 Infinity */
  private soloT = Infinity;
  private readonly soloTip = { wx: 0, wy: 0, h: 0 };

  /** 혼자 쏘는 발사 1초: 바람, 무기에 모이는 기운과 일어서는 신수. 카메라는 마당·추적 구도 그대로다. */
  private soloFrame(r: RunState, dt: number): void {
    if (!Number.isFinite(this.soloT)) return;
    const t = this.soloT, main = r.stats.main, { solo } = this.effects;
    if (t >= LAUNCH_SECONDS) { this.endSolo(); return; }
    const zeal = .45 + .55 * this.effects.zeal(main);
    this.party.setWind([main], soloGust(t) * zeal, t, this.effects.soloKi(main));
    solo.update(t - Math.min(solo.t, t), this.party.weaponTip(main, this.soloTip) ? this.soloTip : undefined);
    const passed = (at: number): boolean => t >= at && t - dt < at;
    const beast = r.stats.union.spirits?.includes(main);
    // 공격이 먼저 나가고, 신수가 울부짖으며 뒤를 쫓아 달려 나간다. 합쳐지는 소리는 effects.onJoin에서 낸다
    if (beast && passed(SOLO_STRIKE + .03)) this.audio.play('assemble', .34, 1.15);
    if (beast && passed(SOLO_STRIKE + .09)) this.audio.play(calls[main], .36);
    if (passed(SOLO_STRIKE)) this.rig.shake(.42 * zeal);
    this.soloT += dt;
  }

  /** 혼자 쏜 공격이 다한 순간: 잠깐 멈칫하고 화면이 튀며 직업마다 다른 소리로 터진다. */
  private soloEnding(r: RunState, cls: ClassId): void {
    this.spectacle.hitStop(.05);
    const zeal = .4 + .6 * this.effects.zeal(cls);
    this.rig.shake(.5 * zeal);
    this.rig.kick(6 * zeal, 7);
    if (cls === 'sword') { this.audio.play('slice', .5, .72); this.audio.play('stone', .4, 1.5); }
    else if (cls === 'archer') { this.audio.play('blast', .46, 1.45); this.audio.play('pulse', .36, 1.5); }
    else this.audio.play('blast', .6, .74);
    // 신수는 가득 모아 쏜 공격에만 온다
    if (r.launch.chargeRatio >= 1 && r.stats.union.spirits?.includes(cls)) this.audio.play(calls[cls], .34);
  }
  private endSolo(): void {
    this.soloT = Infinity;
    this.effects.solo.reset();
    this.party.setWind([this.party.main], 0);
  }

  /** 합동기의 발동·발사·명중 가운데 하나를 찍고 있으면 카메라를 정하고 true. 비행은 원래 추적 카메라가 맡는다. */
  private unionShot(r: RunState, dt: number): boolean {
    const c = this.cinema;
    if (c.struck) {
      // 용을 맞힌 순간부터 카메라가 용의 움직임을 따라간다.
      const dragon = !!r.launch.sky?.prey && !!r.dragon;
      const drop = dragon || (r.catT ?? -1) >= 0 || (r.campT ?? -1) >= 0;
      c.impact(dt, !drop, dragon);
      return !drop;
    }
    if (!r.sim.union) return false;
    const cut = this.spectacle.cutIn;
    if (cut.active && cut.out <= 0 && !breaking(cut.count, cutActProgress(cut.count, cut.progress))) { c.ignition(cut.ignition, dt); return true; }
    // 네 칸 컷인은 정면으로 달려 나오는 신수에 그대로 이어지므로 발사 장면을 따로 찍지 않는다
    if (this.beat.holdsYard && !this.joint && !this.spectacle.squadTransition) {
      const t = this.beat.phase === 'beat' ? this.beat.elapsed : -cut.remaining, lead = c.assault;
      c.release(t, this.strikeAt, dt);
      const passed = (at: number): boolean => t >= at && t - dt < at;
      // 3인은 실제 기술이 출발하기 전에 휘두르므로 발사음을 여기서 먼저 낸다
      if (this.launchAt > this.strikeAt && passed(this.strikeAt)) this.sounds.blow('union', r.sim.union.members);
      if (lead === 'beam' && passed(this.strikeAt)) this.audio.play('blast', .55, .8);
      // 칼날이 화면을 가르거나, 화살이 박히거나, 빛이 덮치는 순간
      const crash = this.strikeAt + (lead === 'blade' ? .04 : coverSeconds(lead) - .02);
      if (passed(crash)) {
        if (lead === 'blade') this.audio.play('slice', .62, .8);
        else if (lead === 'arrow') this.audio.play('stone', .55, 1.9);
        else this.audio.play('blast', .42, 1.25);
        this.rig.shake(.6);
      }
      return true;
    }
    c.rest();
    return false;
  }

  /** 합동기의 마지막 폭발. 다른 갈래가 아직 날고 있거나 이야기의 끝으로 이어지면 평소처럼 터진다. */
  private unionStrike(r: RunState, p: Projectile, d: number, wx: number, wy: number, radius: number): void {
    if (!p.union || r !== this.run || r.launch.chargeRatio < 1 || this.cinema.struck || this.endsStory(r)) return;
    if (r.sim.projectiles.some((q) => q.alive && q.union)) return;
    // 하늘에서 용에게 터지면 폭발도 용만큼 크다
    const grand = r.launch.sky && r.dragon ? this.world.wonders.dragon.span * .24 : 0;
    this.cinema.strike(wx, wy, projectileHeight(p, d), radius, p.union.halfWidth * (1 + (p.grown ?? 0)), grand);
    if (!r.launch.sky) this.effects.unionWreck(wx, wy, r.launch.bearing, this.cinema.visualRadius, unionPalette(r.sim.union!.id));
    this.audio.play('pierce', .5, .7);
    this.audio.play('castle', .6, .9);
  }

  /** 날아가는 기술을 좌우로 꺾는다: 걷기(A·D, 막대)는 누르는 동안, 마우스는 민 만큼. 배속일수록 완만하게 휜다. */
  private steerFrame(s: InputState, dt: number, r: RunState): void {
    if (!STEER_ON) return;
    const t = this.data.balance.steer;
    this.steerPush = Math.max(-1, Math.min(1, this.steerPush * Math.exp(-STEER_RELAX * dt) + s.turn * STEER_MOUSE));
    const want = Math.max(-1, Math.min(1, s.moveX + this.steerPush));
    this.steer += (want - this.steer) * (1 - Math.exp(-STEER_RATE * dt));
    r.sim.steer = this.steer * t.slope / Math.max(1, r.scale) ** t.ease;
  }

  /** 볼거리를 맞혔으면 연출을 시작한다. 드워프 야영지는 따로 다룬다(나머지는 보석·골드로만 알린다). */
  private checkWonders(r: RunState): void {
    for (const m of r.wonders) {
      if (!r.sim.wounded(m)) continue;
      const id = m.key.slice(WONDER_PREFIX.length) as WonderId, state = m.alive ? 'hit' : 'fallen';
      if (id === 'dwarf') { this.lightCamp(r); continue; }
      if (id === 'dragon') this.dragonStruck(r, state);
      if (id === 'dragon' && this.progress.dragon) continue;
      if (id === 'bones') {
        if (r.catT !== undefined) continue;
        r.dozing = !wakesCat(r.launch, r.stats.main, !!r.sim.union);
        if (!r.dozing) this.reactions.set(id, { state, t: 0 });
        r.catT = this.cinema.struck ? -CAT_BLAST : 0;
        if (!r.catT) this.nudgeGiantCat(r);
        continue;
      }
      if (this.reactions.get(id)?.state === state) continue;
      this.reactions.set(id, { state, t: 0 });
    }
  }

  /** 카메라가 따라가지 않는 공격이 용에게 닿았는지 본다. */
  private checkDragon(r: RunState): void {
    if (this.progress.dragon && r.sim.dragonDamage > 0) this.dragonStruck(r, r.sim.dragonFell ? 'fallen' : 'hit');
  }

  private updateLandmarks(dt: number): void {
    for (const [id, reaction] of this.reactions) {
      const seconds = id === 'tree' ? TREE_SECONDS : SCENE_SECONDS;
      if (reaction.t >= seconds) continue;
      reaction.t += dt;
      this.world.wonders.play(id, reaction.state, reaction.t / seconds);
    }
  }

  /** 세계수의 장궁이 합동 대기 시간을 되돌렸다. */
  private queueReset(): void {
    for (const c of CLASS_ORDER) {
      if (this.progress.cooldowns[c] <= 0) continue;
      this.resetSlots.add(c);
    }
  }

  private settleShot(result: ReturnType<RunSim['result']>, run?: RunState) {
    // 길은 끝까지 모아 쏜 공격만 연다. 연사와 자동 공격은 아무리 멀리 가도 마물을 부르지 않는다
    if (run && this.opens(run.launch) && run.launch.chargeRatio >= 1) {
      const blocked = run.sim.monsters.some(m => m.type === 'gatekeeper' && m.alive && Math.abs(m.d - result.distance) < .001);
      this.siege.provoke(run.launch, result.distance, blocked);
    }
    const asleep = !this.progress.dragon, slept = !this.progress.wondersDone.includes('bones'), bonus = applyRunResult(this.progress, { ...result, gold: 0 }, this.data);
    if (result.campfire) this.world.wonders.camp.rest(true);
    if (slept && this.progress.wondersDone.includes('bones')) this.catGift = true;
    if (result.wonders?.dragon === 'fallen') this.dragonFallen();
    else if (asleep && this.progress.dragon) this.dragonWoke();
    const cat = run?.sim.cat;
    if (run && cat) this.newCats(catRan(this.progress, cat.d - cat.dash.d, run.kills), 2.4);
    return bonus;
  }

  private dragonFallen(): void {
    this.dragonDown = false;
    this.dragonWait = 0;
    this.world.wonders.dragon.fall();
  }

  // ---------- 세계수의 왕벌 ----------

  private beeFrame(dt: number): void {
    const { mode } = this.flow, p = this.progress, near = mode === 'yard' || mode === 'run' || mode === 'result', left = beesLeft(p);
    if (near) {
      // 겨눈 화살이 날아가는 동안 그 벌은 자리를 뜨지 않는다
      this.swarm.held = new Set([...(this.run ? [this.run] : []), ...this.stowed.map(x => x.run)].flatMap(r => r.beeT === undefined && r.launch.sky?.bee !== undefined ? [r.launch.sky.bee] : []));
      // 여왕벌은 마지막 왕벌이 사라진 뒤에 나온다
      this.swarm.step(dt, left[0] === QUEEN && this.bees.falling ? [] : left);
    }
    this.bees.update(dt, this.swarm.spots, near && !this.title);
    if (mode !== 'yard' || !left.length || this.title) return;
    const w = this.data.wonders.find(x => x.id === 'tree')!, off = Math.abs(bearingDelta(Math.atan2(w.x - this.x, w.y - this.y), this.viewBearing));
    if ((this.buzzIn -= dt) <= 0) { this.buzzIn = 3.4; if (off < .6) this.audio.play('beeBuzz', .2 * (1 - off), left[0] === QUEEN ? .8 : 1); }
  }

  /** 조준점에서 reach(라디안) 안에 있는 가장 가까운 왕벌(이미 화살이 가고 있는 벌은 뺀다). */
  private beeUnderAim(reach = BEE_AIM): number | null {
    const { camera, origin } = this.stage, dir = this.aimRay();
    let best: number | null = null;
    for (const b of this.swarm.spots) {
      if (this.swarm.held.has(b.id)) continue;
      const gap = aimGap(camera.position, dir, this.boxAt.set(b.wx, b.h, -b.wy).add(origin.position));
      if (gap <= reach) { best = b.id; reach = gap; }
    }
    return best;
  }

  /** 왕벌을 겨누고 쏘았으면 그 벌에게 솟는 발사. 잡을 수 없는 공격이면 놀림만 받고 그대로 둔다. */
  private atBee(launch: Launch, union: boolean): Launch {
    const { spots } = this.swarm, id = this.beeUnderAim(), can = catchesBee(launch, this.stats.main, union);
    if (id === null) {
      // 벌 가까이로 빗나갔으면 놀림을 받는다
      const missed = can && launch.pitch > 0 ? this.beeUnderAim(BEE_AIM * 5) : null;
      if (missed !== null) this.mocked(missed);
      return launch;
    }
    if (!can) {
      this.mocked(id);
      return launch;
    }
    if (!beeReach(this.progress, this.data)) return launch;
    return towardBee(launch, spots.find(b => b.id === id)!, this.data.balance.shot.launchHeight);
  }

  private mocked(id: number): void {
    this.bees.tease(id);
    this.audio.play('beeTease', .34);
  }

  /** 화살이 벌에 닿았다. 정산을 기다리지 않고 바로 진행에 새겨 벌이 곧장 사라진다(정산 때 다시 새겨도 그대로다). */
  private beeStruck(r: RunState): void {
    const id = r.launch.sky?.bee;
    if (id === undefined || r.beeT !== undefined || r.sim.result().bee === undefined) return;
    r.beeT = 0;
    r.beeSpot = { ...this.swarm.spots.find(b => b.id === id)! };
    r.beesDone = downBee(this.progress, id);
    if (r.beesDone) this.promise('tree');
    this.bees.knock(id, r.launch.bearing);
    this.audio.play('beeHit', r === this.run ? .7 : .4);
    if (r === this.run) { this.rig.shake(.38); this.spectacle.hitStop(.07); }
    else if (r.beesDone) { this.elvesCheer(); this.hand(); }
    if (r === this.run && r.beesDone) this.world.wonders.ready('tree');
  }

  /** 벌이 모두 사라졌다: 나무의 창이 다 켜지고 엘프들이 장궁을 내준다. */
  private elvesCheer(): void {
    this.reactions.set('tree', { state: 'fallen', t: 0 });
    this.audio.play('best', .5);
    this.save();      // 새 유물 알림은 저장할 때 뜬다
  }

  /** 장면에서 곧 건넬 유물(저장할 때 작은 알림으로 먼저 뜨지 않게 적어 둔다) */
  private promised?: ReturnType<typeof relicFrom>;
  private readonly handed = new Set<string>();
  private promise(wonder: WonderId): void {
    const relic = relicFrom('wonder', wonder, this.data);
    if (!relic || this.handed.has(relic.id)) return;
    this.handed.add(relic.id);
    this.promised = relic;
  }
  /** 약속한 유물의 카드를 띄운다. 이미 띄웠으면 아무 일도 없다. */
  private hand(): void {
    const relic = this.promised;
    if (!relic) return;
    this.promised = undefined;
    this.hud.relicReveal(relic, 0);
    this.sounds.relics([relic]);
  }

  /** 떨어지는 벌을 집 쪽에서 올려다본다. 여왕벌이 사라지면 환호하는 나무로 옮겨 간다. */
  private beeCamera(r: RunState): void {
    const b = r.launch.bearing, ux = Math.sin(b), uy = Math.cos(b);
    if (r.beesDone && r.beeT! >= KNOCK_SECONDS) {
      const w = this.data.wonders.find(x => x.id === 'tree')!, s = r.beeT! - KNOCK_SECONDS;
      // 나무 전체를 보다가 장궁을 받들어 올리는 앞줄로 다가간다
      const { smoothstep, lerp } = THREE.MathUtils, near = smoothstep(s, .51, 2.88);
      const drift = smoothstep(s, 0, TREE_SECONDS);
      const far = lerp(1500, 526, near) - 26 * drift, side = lerp(-192, -12, near) + 22 * drift;
      const away = Math.hypot(w.x, w.y), hx = w.x / away, hy = w.y / away;
      this.poseEye.set(-hx * far + hy * side, lerp(502, 147, near), hy * far + hx * side);
      this.poseLook.set(-hx * 180 * near, lerp(444, 143, near), hy * 180 * near);
      this.rig.setStatic(this.poseEye, this.poseLook, w.x, w.y);
      return;
    }
    const { wx, wy, h } = r.beeSpot!, t = r.beeT!;
    const pull = THREE.MathUtils.smoothstep(t, .24, 1.33), back = 596 + 185 * pull, side = 135 + pull * 152;
    this.poseEye.set(-ux * back + uy * side, h - 83 - pull * 110, uy * back + ux * side);
    if (this.bees.follow(r.launch.sky!.bee!, this.beeLook)) {
      const follow = .48 + .52 * THREE.MathUtils.smoothstep(t, .94, 1.9);
      this.poseLook.set((this.beeLook.x - wx) * follow, this.beeLook.y, (this.beeLook.z + wy) * follow);
    } else if (t < .1) this.poseLook.set(0, h, 0);
    this.rig.setStatic(this.poseEye, this.poseLook, wx, wy);
  }
  private readonly beeLook = new THREE.Vector3();

  // ---------- 거인의 고양이 ----------

  private makeGiantCat(): GiantCat {
    const cat = new GiantCat(this.stage.origin);
    cat.onVoice = kind => this.audio.play(({ meow: 'catMeow', purr: 'catPurr', pounce: 'catPounce', poof: 'catPoof' } as const)[kind], kind === 'pounce' ? .5 : .7);
    cat.onLand = force => { this.rig.shake(.16 * force); this.audio.play('stone', .2 * force, .6); };
    cat.onGift = () => {
      this.rig.shake(.6);
      this.audio.play('stone', .6, .55);
      const sword = relicFrom('wonder', 'bones', this.data);
      if (sword) { this.hud.relic(sword); this.sounds.relics([sword]); }
    };
    return cat;
  }

  private giantCatFrame(dt: number): void {
    const cat = this.giantCat, r = this.run, mode = this.flow.mode;
    if (mode === 'yard') {
      if (this.catGift) { this.catGift = false; cat.bring(this.aim); }
      else if (!this.progress.wondersDone.includes('bones')) cat.sleep();
      else if (!cat.giving) cat.gone();
      cat.yard();
    }
    const looking = r && mode !== 'yard';
    cat.update(dt, looking ? r.leadWx : this.x, looking ? r.leadWy : this.y, mode !== 'raid');
  }

  /** 1km 밖에서 보는 장면이라 점으로도 안 보이는 들판 무리는 그리지 않는다. 마당으로 돌아오면 다시 나온다. */
  private nudgeGiantCat(r: RunState): void {
    this.view.setHidden(true);
    if (!r.dozing) { this.giantCat.wake(); return; }
    this.giantCat.stir();
  }

  /** 거인의 뼈를 맞힌 뒤: 집 쪽에서 뼈를 올려다보다가, 깨어난 고양이에게 다가간다. */
  private catCamera(r: RunState): void {
    const w = this.data.wonders.find(x => x.id === 'bones')!, far = Math.hypot(w.x, w.y), ux = w.x / far, uy = w.y / far, t = r.catT ?? 0;
    const near = r.dozing ? 0 : THREE.MathUtils.smoothstep(t, .1, 1.3), back = 1130 - 60 * t - 330 * near;
    this.poseEye.set(-ux * back + uy * 150, 150 - 50 * near, uy * back + ux * 150);
    this.poseLook.set(0, 165 - 45 * near, 0);
    this.rig.setStatic(this.poseEye, this.poseLook, w.x, w.y);
  }

  // ---------- 드워프 야영지 ----------

  /** 마법사의 불이 꺼져 가는 모닥불에 닿았다. */
  private lightCamp(r: RunState): void {
    if (r.campT !== undefined) return;
    // 합동기는 폭발부터 다 보여 준다
    r.campT = r.sim.union ? -CAT_BLAST : 0;
    if (!r.campT) this.openCamp();
  }

  private openCamp(): void {
    this.view.setHidden(true);
    this.effects.clearFinish();
    this.world.wonders.camp.play();
  }

  private campFrame(r: RunState, dt: number): void {
    const before = r.campT!, now = r.campT = before + dt, at = (t: number): boolean => before < t && now >= t;
    if (before < 0 && now >= 0) this.openCamp();
    if (now < 0) return;
    this.world.wonders.camp.seek(now);
    if (at(CAMP_IN)) this.audio.play('lightSwallow', .4, 1.2);
    if (at(CAMP_BOOM)) { this.audio.play('mage', .51, 1.08); this.audio.play('wood', .41, .9); this.rig.shake(.24); }
    if (at(CAMP_WARM)) this.audio.play('sanctuary', .3, 1.1);
    if (at(CAMP_CHEER)) {
      const gold = r.campGold ?? 0;
      this.payCamp(r);
      this.audio.play('join', .55);
      this.hud.goldBurst(gold, 'Warm at last!', 2);
    }
    if (at(CAMP_GIFT)) this.audio.play('join', .5);
    if (at(CAMP_GIFT + GIFT_CARD)) { this.promise('dwarf'); this.hand(); }
    for (let i = 0; i < 6; i++) if (at(CAMP_LEAVE + .1 + i * .16)) this.audio.play('step', .4, .8 + .1 * (i % 3), i % 2 ? .3 : -.3);
  }

  /** 드워프들이 답례로 주는 골드. 장면을 넘기면 정산할 때 받는다. */
  private payCamp(r: RunState): void {
    const gold = r.campGold ?? 0;
    r.campGold = undefined;
    if (!(gold > 0)) return;
    const { x, y } = this.data.wonders.find(w => w.id === 'dwarf')!;
    this.goldRate.add(r.stats.main, gold, r.sim.union?.members);
    this.earn(gold, x, y, 7, 7);
  }

  private campCamera(r: RunState): void {
    const at = campCamera(r.campT!, this.poseEye, this.poseLook);
    this.rig.setStatic(this.poseEye, this.poseLook, at.x, at.y);
  }

  // ---------- 날아오는 용 ----------

  /** 날고 있는 공격이 용을 쓰러뜨렸다(판을 정산할 때까지). */
  private dragonDown = false;
  /** 집 앞에 와서 마지막 공격이 끝나기를 기다린 시간(초) */
  private dragonWait = 0;
  private dragonNear = false;

  /** 한 번에 못 잡은 용이 깨어 집으로 날아오기 시작한다. */
  private dragonWoke(): void {
    this.dragonNear = false;
    this.dragonWait = 0;
    this.dragonNews = .5;
  }

  private announceDragon(): void {
    this.hud.alert(FOE_ALERT.dragon);
    this.alertLeft = 2.6;
    this.audio.play('raidHorn', .5);
    this.audio.play('roar', .5, .5);
  }

  /** 용을 집 쪽으로 옮기고, 날고 있는 모든 공격이 지금 있는 자리에서 맞게 한다. */
  private dragonFrame(dt: number, mode: GameMode): void {
    if (this.alertLeft > 0 && (this.alertLeft -= dt) <= 0) {
      this.hud.alert(null);
    }
    const p = this.progress, view = this.world.wonders.dragon;
    if (!p.dragon) this.dragonNews = 0;
    else if (mode === 'yard' && this.dragonNews > 0 && (this.dragonNews -= dt) <= 0) this.announceDragon();
    this.party.prey = null;
    if (!p.dragon || (mode !== 'yard' && mode !== 'run' && mode !== 'result')) return;
    // 기를 모으는 컷과 용이 맞는 장면을 보는 동안에는 기다려 준다
    const r = this.run, held = mode === 'run' && (!r || !r.flown || r.sim.finished || this.dragonWatched(r));
    if (mode !== 'result' && !held && !this.dragonDown) tickDragon(p, dt, this.data);
    if (this.dragonDown) return;
    const spot = dragonAt(p.dragon, this.data), hp = this.dragonLeft;
    // 용이 오는 동안에는 동료들도 쉬지 않고 다 함께 용을 쏜다
    this.party.prey = { x: spot.wx, y: spot.wy };
    this.companionSim.wake();
    view.meet = 0;
    for (const r of this.dragonRuns) {
      // 용이 깨기 전에 쏘아 둔 공격은 겨눈 것이 아니므로 지나친다
      r.sim.carryDragon(r.launch.atDragon ? spot : null, hp);
      const rise = r.launch.sky?.prey && !this.dragonWatched(r) ? view.rise(r.launch.ox, r.launch.oy) : 0;
      if (rise) for (const p of r.sim.projectiles) p.slope = rise;
      // 용을 겨눈 공격이 하늘로 솟아 닿기 직전에 맞부딪칠 자세를 잡는다
      if (r === this.run && r.launch.atDragon && !r.sim.finished && !this.dragonWatched(r)) view.meet = this.dragonMeets(r, spot);
    }
    view.fly(spot);
    if (!this.dragonNear && spot.left < 15) {
      this.dragonNear = true;
      this.audio.play('roar', .6, .55);
    }
  }

  /** 아직 정산하지 않은 모든 공격: 따라가는 것, 마당에서 쏜 것, 동료가 쏜 것 */
  private get dragonRuns(): RunState[] {
    return [...(this.run && !this.run.settled ? [this.run] : []), ...this.stowed.map(x => x.run), ...this.companionRuns.map(x => x.run)];
  }

  /** 용의 남은 체력 0..1. 아직 정산하지 않은 공격이 낸 상처까지 뺀다. */
  private get dragonLeft(): number {
    let hp = this.progress.dragon?.hp ?? 0;
    for (const r of this.dragonRuns) hp -= r.sim.dragonDamage;
    return Math.max(.003, hp);
  }

  /** 곧 닿을 공격이 있으면 용이 맞부딪치러 내려온다: 0 멀다 … 1 부딪친다 */
  private dragonMeets(r: RunState, spot: DragonSpot): number {
    let best = 0;
    for (const q of r.sim.projectiles) {
      if (!q.alive) continue;
      const w = toWorld(q.d, q.x, q.ox, q.oy, q.bearing), dx = spot.wx - w.wx, dy = spot.wy - w.wy, s = Math.sin(q.bearing), c = Math.cos(q.bearing);
      const ahead = dx * s + dy * c - spot.radius;
      if (Math.abs(dx * c - dy * s) > spot.radius || (q.endReason && q.d + ahead > q.endD)) continue;
      best = Math.max(best, 1 - Math.max(0, Math.min(1, (ahead / Math.max(80, r.speed) - .2) / 1.1)));
    }
    return best;
  }

  /** 용이 맞았다. 카메라가 따라가던 공격이면 물러서서 용이 어떻게 되는지 보여 준다. */
  private dragonStruck(r: RunState, state: 'hit' | 'fallen'): void {
    if (r.dragon === state) return;
    const first = r.dragon === undefined;
    r.dragon = state;
    if (first) r.dragonT = 0;
    const view = this.world.wonders.dragon, fell = state === 'fallen', union = r.sim.union, full = !r.launch.auto && r.launch.chargeRatio >= 1;
    const force = fell ? 1.5 : union ? 1.25 : full ? 1 : r.launch.auto ? .4 : .5 + .3 * r.launch.chargeRatio;
    if (fell || force > .9 || !view.sore) this.audio.play('roar', fell || force > .9 ? .62 : .3, fell ? .82 : .62);
    this.audio.play('pierce', .16 + .24 * force, .75);
    view.struck(union ? unionPalette(union.id) : CLASS_COLORS[r.stats.main], force, r === this.run, !!r.launch.sky && !!union && full);
    if (fell) {
      this.dragonDown = !!this.progress.dragon;
      for (const other of this.dragonRuns) if (other !== r) other.sim.carryDragon(null);
      // 하늘에는 더 갈 곳이 없다: 남은 힘이 용의 몸에서 다 터진다
      if (r.launch.sky?.prey) for (const p of r.sim.projectiles) p.endD = Math.min(p.endD, p.d);
      if (r.launch.sky?.prey && union && full && r === this.run) { r.dragonDrop = DRAGON_BLAST; view.flinch(); }
      else view.fall();
    } else view.flinch();
    if (r === this.run) {
      const direct = r.launch.sky?.prey && full;
      this.rig.shake(direct ? 1 : .7);
      this.spectacle.hitStop(direct ? .105 : .07);
      if (direct) this.audio.play('blast', .52, .72);
    }
  }

  /** 곁가지가 먼저 맞으면 본 공격이 닿을 때까지 계속 쫓아간다. */
  private dragonWatched(r: RunState): boolean {
    return r.dragonT !== undefined && r.dragonT < DRAGON_WATCH && (r.dragon === 'fallen' || !r.sim.projectiles[0]?.alive);
  }

  /** 용을 맞힌 뒤의 카메라: 집 쪽으로 물러서서 옆으로 돌며 용 전체를 담는다. */
  private dragonCamera(r: RunState): void {
    const { at, span, fallTime } = this.world.wonders.dragon, { smoothstep } = THREE.MathUtils;
    const t = r.dragonT ?? 0, failed = r.dragon === 'hit', down = smoothstep(fallTime, .16, 1.55);
    const roar = failed ? smoothstep(t, .74, 1.78) : 0;
    const turn = r.launch.bearing + .46 + .34 * smoothstep(t, 0, 3.7) - .29 * roar;
    const kick = r.launch.sky?.prey ? 1 - smoothstep(t, .09, .52) : 0;
    const far = span * (1.89 - .43 * kick - .5 * roar + .24 * smoothstep(fallTime, 1.46, 2.5));
    this.poseEye.set(-Math.sin(turn) * far, Math.max(3, at.y + span * (-.17 + .72 * down)), Math.cos(turn) * far);
    this.poseLook.set(0, at.y + span * (.09 + .1 * roar + .08 * smoothstep(fallTime, 1.84, 2.68)), 0);
    this.rig.setStatic(this.poseEye, this.poseLook, at.x, -at.z);
    if (r.launch.sky?.prey && t < .11) this.rig.snap();
  }

  /** 지금 화면 한가운데(조준점)가 날아오는 용 위에 있나. */
  private aimsAtDragon(): boolean {
    const { at, span, mode } = this.world.wonders.dragon;
    return !!this.progress.dragon && !this.dragonDown && mode === 'flying' && this.aimsAt(at, span * .6);
  }

  /**
   * 놓는 순간 조준점이 용에 닿아 있었으면 용에게 곧장 간다. 풍선처럼 직접 겨눠야 하고, 자동 발사도 같다.
   * 공격은 용이 있는 하늘로 정말 올라간다.
   */
  private towardDragon(launch: Launch, aimed = this.aimsAtDragon()): Launch {
    if (!aimed) return launch;
    const s = dragonAt(this.progress.dragon!, this.data), b = Math.atan2(s.wx - launch.ox, s.wy - launch.oy);
    const sky = { slope: this.world.wonders.dragon.rise(launch.ox, launch.oy) || Math.tan(launch.pitch), end: s.r + 600, prey: true as const };
    return { ...launch, bearing: b, pitch: 0, sky, atDragon: true };
  }

  /** 공격은 늘 땅과 나란히 난다. 날아오는 용과 왕벌을 겨눴을 때만 그쪽으로 솟는다. */
  private level(launch: Launch): Launch { return launch.sky || !launch.pitch ? launch : { ...launch, pitch: 0 }; }

  /** 집 앞까지 온 용이 집을 태운다. 날아가던 공격이 있으면 잠깐 기다린다. */
  private dragonLands(dt: number): boolean {
    const p = this.progress;
    if (!dragonArrived(p, this.data) || this.dragonDown) return false;
    this.dragonWait += dt;
    if ((this.stowed.length > 0 || this.flow.charging) && this.dragonWait < 3) return false;
    if (!this.flow.launch()) return false;
    this.dropStowed();
    // 마지막 공격이 잡았으면 태우지 못한다
    if (!p.dragon) { this.flow.finishRun(); this.resultKind = 'raid'; this.leaveResult(); return true; }
    this.catHome();
    this.life.clear();
    this.dragonWait = 0;
    this.party.setAsleep(null);
    this.clearCompanionShots();
    this.clearLock();
    this.charge = this.zoom = 0;
    this.party.setCharge(0);
    this.pick.clear();
    applyDragonFire(p, unlockedClasses(p, this.data), this.data, new Rng(0x7a1d ^ (p.runs * 31 + 7)));
    this.save();
    this.flow.finishRun();
    this.resultKind = 'raid';
    this.clearForCut();
    this.effects.sync([]);
    this.view.followShots([]);
    this.finale = new DragonRaze(this.stage, this.world, this.party, this.audio, this.uiRoot, this.stats.active, this.opts.touch || this.usingTouch, this.options.shake);
    return true;
  }

  private relicNotice(e: SimEvent, stats: PartyStats): void {
    if (e.type !== 'relic') return;
    if (e.kind === 'reset') this.queueReset();
    applyRelicCooldown(e, this.progress, stats.relic);
    const id = e.kind === 'giant' ? 'yeti_gauntlet'
      : e.kind === 'echo' ? 'echo_dagger' : e.kind === 'breath' ? 'dragon_heart' : undefined;
    if (!id) return;
    const relic = this.data.relics.find(r => r.id === id);
    if (relic) this.hud.relic(relic, e);
  }

  private onSimEvent(r: RunState, e: SimEvent): void {
    if (e.type === 'launch') {
      if (e.cls === 'union' && r.sim.union) this.hud.teamAttack(r.sim.union);
      // 3인의 마무리는 이미 휘둘렀고 소리도 냈다
      const swung = this.launchAt > this.strikeAt && this.cinema.onStage;
      this.party.fire(e.cls, r.sim.union?.members, undefined, false, swung);
      if (swung) { /* 이미 울렸다 */ }
      else if (this.bigShot(r) && (e.cls === 'union' || e.cls === r.stats.main)) this.sounds.blow(e.cls, r.sim.union?.members);
      else this.sounds.fire(e.cls, r.sim.union?.members.length ?? 1, e.cls !== 'union' && e.cls !== r.stats.main);
    }
    if (e.type === 'sanctuary') this.audio.play('sanctuary', .35);
    if (e.type === 'kill' && r.sim.monsters[e.monsterId]?.type === 'demonLord') { r.kills++; return; }
    if (e.type === 'wardBlocked') this.wardHeld(r);
    if (e.type === 'finished' && this.endsStory(r)) return;
    if (e.type === 'finished' && r.endCls) {
      if (this.bigShot(r)) this.sounds.land(r.endCls === 'union' ? r.sim.union?.members.length ?? 2 : 1);
      else this.audio.play('finale', .34);
    }
    const fu = this.freezeUnion;
    if (fu && 'blast' in fu && e.type === 'explode' && !e.pulse && r.sim.union && this.freezeCountdown < 0) {
      this.freezeCountdown = fu.blast;
      this.freezeUnion = null;
    }
    if (e.type === 'explode' && !e.pulse) {
      const p = r.sim.projectiles.find(q => q.id === e.projId);
      if (p) {
        const w = toWorld(e.d, e.x, p.ox, p.oy, p.bearing);
        this.view.blast(w.wx, w.wy, e.radius, p.cls);
        this.unionStrike(r, p, e.d, w.wx, w.wy, e.radius);
      }
    }
    this.view.frosty = !!r.stats.relic?.freeze;
    this.view.onEvent(e);
    this.view.frosty = false;
    this.shrineHit(e, r.sim.monsters);
    this.effects.staged = r === this.run && this.cinema.struck;
    this.effects.onEvent(e, r.sim.projectiles);
    this.effects.staged = false;
    this.relicNotice(e, r.stats);
    if (e.type === 'projEnd') {
      const p = r.sim.projectiles.find((x) => x.id === e.projId);
      if (p && !r.sim.projectiles.some((x) => x.alive)) {
        // 마지막 기술이 끝난 바로 그 자리를 본다
        this.leadTo(r, p, e.d, e.x);
        r.endCls = e.reason === 'sky' && !r.launch.sky ? null : p.cls;
      }
    }
    // 모닥불이 대신 타오른다
    if (e.type === 'finished' && r.endCls && !(r === this.run && r.sim.campfire) && !(r === this.run && this.cinema.struck) && (r === this.run || r.endCls === 'union')) {
      this.effects.finale(r.leadWx, r.leadWy, r.leadH, r.endCls, chaseView(r.speed).back / 13, r.launch.bearing);
      if (r.endCls !== 'union') this.soloEnding(r, r.endCls);
    }
    if (e.type === 'gems') {
      r.gold += e.gold;
      r.campGold = e.gold;
      if (r !== this.run) this.payCamp(r);
      if (r !== this.run && r.beesDone) this.hand();
    }
    if (e.type !== 'kill') return;
    r.kills++;
    r.gold += e.gold;
    this.goldRate.add(e.by, e.gold, r.sim.union?.members);
    this.earnAt(e.gold, e.monsterId);
    const m = r.sim.monsters[e.monsterId]?.id === e.monsterId ? r.sim.monsters[e.monsterId] : r.sim.monsters.find((x) => x.id === e.monsterId);
    if (!m) return;
    if (!r.sim.cat) this.takings.add(e.gold, m);
    if (this.freezeOnKill && m.radius >= this.freezeOnKill.radius && r.kills >= this.freezeOnKill.kills && this.freezeCountdown < 0) {
      this.freezeCountdown = this.freezeOnKill.frames;
      this.freezeOnKill = null;
    }
    if (m.key === `${WONDER_PREFIX}dragon`) this.hud.goldBurst(e.gold, "Dragon's Hoard!");
    if (m.key.startsWith(LANDMARK_PREFIX)) {
      const def = this.data.landmarks.find((l) => l.id === m.key.slice(LANDMARK_PREFIX.length));
      if (def) {
        if (r === this.run && !r.sim.cat && r.launch.chargeRatio >= 1 && !r.launch.sky) this.rig.landmarkBreak();
        r.landmarks.push(def.name);
        this.landmarkFound(def, e.gold);
      }
    }
  }

  /** 골드를 바로 받는다. 세계 자리(sim wx, wy, 높이 h)에서 금화가 톡 튄다. */
  private earn(gold: number, wx: number, wy: number, h: number, count = 1): void {
    if (!(gold > 0)) return;
    this.progress.gold += gold;
    // 갤러리와 신수 분할 화면에 처치 금화가 겹치지 않게 한다.
    if (this.previewEnd || this.spectacle.squadTransition) return;
    const c = this.onScreen(wx, wy, h);
  }

  private earnAt(gold: number, monsterId: number): void {
    const at = this.killAt;
    if (this.view.monsterAt(monsterId, at)) this.earn(gold, at.wx, at.wy, at.h + 1, KILL_COINS);
    else this.earn(gold, this.run?.leadWx ?? this.x, this.run?.leadWy ?? this.y, 1);
  }

  /** 카메라가 살아 있는 맨 앞 기술을 따라간다(다 끝났으면 마지막 자리). */
  private followLead(dt: number, r = this.run): void {
    if (!r) return;
    this.trackLead(r);
    this.chase(r, dt);
  }

  private trackLead(r: RunState): void {
    let lead = null;
    for (const p of r.sim.projectiles) if (p.alive && (!lead || p.d > lead.d)) lead = p;
    if (lead) {
      const d = Math.min(lead.d, r.sim.leadDistance()) + (r === this.run ? this.effects.ahead : 0);
      // 유도 목표와 양옆 전광이 바뀌어도 카메라는 플레이어가 겨눈 축을 지킨다.
      if (lead.visualId !== undefined) {
        const last = (r.leadWx - r.launch.ox) * Math.sin(r.launch.bearing) + (r.leadWy - r.launch.oy) * Math.cos(r.launch.bearing);
        if (d < last) return;
      }
      this.leadTo(r, lead, d, lead.cls === 'archer' ? lead.lane ?? 0 : lead.x);
    }
  }

  /** 지금 얼어 있는 몬스터들 */
  private *frozenFoes(): Iterable<Monster> {
    if (this.run) yield* this.run.sim.relics.iced;
    for (const { run } of this.companionRuns) yield* run.sim.relics.iced;
  }

  private chase(r: RunState, dt: number): void {
    // 인간 성의 결계에 막힌 판은 막 너머로 미끄러져 들어가지 않는다
    const b = r.launch.bearing, g = r.sim.finished && !r.sim.result().ward ? endGlide(chaseView(r.speed).back, r.linger) - (r.angry ? ANGRY_RETREAT * THREE.MathUtils.smoothstep(r.linger, .7, ANGRY_SECONDS + .3) : 0) : 0;
    // 다 날고 터지면 어느 각도로 쏘았든 눈높이에서 하늘을 등지고 본다
    this.rig.climb = !r.launch.sky ? r.sim.projectiles[0] ? r.sim.projectiles[0].slope : 0 : r.sim.finished ? this.rig.climb + (SKY_END_TILT - this.rig.climb) * (1 - Math.exp(-7 * dt)) : r.sim.projectiles[0]?.slope ?? r.launch.sky.slope;
    if (this.opts.chase) this.rig.followArc = this.opts.chase.orbit(r.flown);
    // 둘·셋 합동기는 조합마다 다르게 붙고, 폭탄과 등불의 박자를 탄다
    const id = r.sim.finished ? undefined : r.sim.union?.id, rig = this.rig, seconds = this.effects.seconds;
    // 쓰러뜨릴수록 커지는 해에서는 커진 만큼 물러나 얼굴이 화면 밖으로 나가지 않는다
    rig.tight = Math.min(1, ((id && TEAM_TIGHT[id]) || 1) * (1 + (r.sim.projectiles[0]?.grown ?? 0)) ** .8);
    rig.aside = id === 'archer_priest';
    rig.swing = id === 'sword_mage_priest' ? lanternSwing(seconds) : undefined;
    rig.bounce = id === 'sword_archer_mage' ? bombBounce(seconds) : undefined;
    rig.rush = this.spectacle.calm ? 0 : RUSH_SECONDS;
    const launch = this.joint && r === this.run && !r.launch.sky && !r.sim.finished && this.spectacle.strike.launching;
    this.rig.follow(r.leadWx + Math.sin(b) * g, r.leadWy + Math.cos(b) * g, b + this.steer * STEER_CAMERA, dt,
      r.leadH + (r === this.run ? this.effects.lifted * .85 : 0), r.speed, !!r.sim.union, 0, launch ? r.flown : -1);
  }

  private leadTo(r: RunState, p: Projectile, d: number, x: number): void {
    const w = toWorld(d, x, r.launch.ox, r.launch.oy, r.launch.bearing);
    r.leadWx = w.wx;
    r.leadWy = w.wy;
    r.leadH = projectileHeight(p, d);
  }

  /** 인간 성의 결계가 막아 냈다. 네 영웅의 합동기는 장면(siege.ts)이 이어받고, 나머지는 맞은 자리만 번쩍인다. */
  private wardHeld(r: RunState): void {
    if (this.siegeDue(r)) return;
    const p = r.sim.projectiles[0], w = toWorld(p.d, p.x, p.ox, p.oy, p.bearing);
    this.world.hitVeil(w.wx, w.wy, projectileHeight(p, p.d));
    this.audio.play('wardClash', r === this.run ? .6 : .25, 1.2);
  }

  /** 네 영웅의 합동기가 인간 성에 닿은 판인가: 뚫었든 막혔든 장면으로 이어진다. */
  private siegeDue(r: RunState): boolean {
    return r.sim.union?.members.length === CLASS_ORDER.length && !this.progress.castleFallen && !!r.sim.result().castle;
  }

  /** 이 판이 이야기의 끝(엔딩)이나 두 성의 장면으로 이어지는가. */
  private endsStory(r: RunState): boolean {
    return this.siegeDue(r) || this.rebuffDue(r) || endingDue(r.sim.result().demonLordKilled, this.progress.demonLordDefeated);
  }

  /** 카메라가 쫓는 공격이 서 있는 마왕성을 정면으로 향하는가(결계의 둥근 막 안쪽, 꼭대기보다 낮게). */
  private facesCastle(r: RunState): boolean {
    const p = r.sim.projectiles[0], at = this.data.zones.demonLordAt;
    if (!p || r.launch.sky || r.launch.chargeRatio < 1 || r.sim.cat || r.gate || this.progress.demonLordDefeated) return false;
    const w = toWorld(at, p.lane ?? p.x, p.ox, p.oy, p.bearing);
    return w.wy > 0 && Math.abs(w.wx) < 150 && projectileHeight(p, at) < 280;
  }

  /** 따라가던 공격이 마왕성의 결계에 막혔는가: 봉인에 막혔거나, 혼자 쏜 공격이 결계를 넘지 못하고 힘이 다했다. */
  private rebuffDue(r: RunState): boolean {
    if (r.launch.chargeRatio < 1 || this.progress.demonLordDefeated) return false;
    if (r.sim.result().sealBlocked) return true;
    // 쏜 자리가 집 한가운데가 아니므로 결계까지의 거리는 판에 놓인 결계에서 읽는다
    const p = r.sim.projectiles[0], wall = r.sim.monsters.find(m => m.type === 'barrier');
    return !!p && !p.alive && !r.sim.union && !!wall && p.d >= wall.d - 1 && this.facesCastle(r);
  }

  /** 세계 자리의 화면 자리(px). 카메라 뒤면 화면 아래쪽 가운데. */
  private onScreen(wx: number, wy: number, h: number): { x: number; y: number } {
    const at = this.stage.origin.position, w = this.uiRoot.clientWidth, t = this.uiRoot.clientHeight;
    const v = this.coinAt.set(wx + at.x, at.y + h, -wy + at.z).applyMatrix4(this.stage.camera.matrixWorldInverse);
    if (v.z > -0.1) return { x: w / 2, y: t * 0.8 };
    v.applyMatrix4(this.stage.camera.projectionMatrix);
    return { x: (v.x * 0.5 + 0.5) * w, y: (0.5 - v.y * 0.5) * t };
  }

  private endRun(): void {
    const r = this.run!;
    this.payCamp(r);
    this.hand();
    const result = r.sim.result();
    const defeatedBefore = this.progress.demonLordDefeated;
    const reveal = !!result.sealBlocked && !this.progress.sealSeen && !defeatedBefore, siege = this.siegeDue(r), rebuff = !siege && this.rebuffDue(r);
    // 처치 골드는 터질 때마다 이미 받았다
    const previous = this.progress.bestDistance;
    const bonus = this.settleShot(result, r);
    if (r.angry) this.life.clear();
    r.settled = true;
    this.rapidWait = .3;      // 돌아오려고 누른 것이 곧바로 한 발이 되지 않게
    this.rapidNext = false;
    const regions = newRegions(previous, this.progress.bestDistance, this.data);
    this.save();
    this.regionCleared(bonus);
    const ending = endingDue(result.demonLordKilled, defeatedBefore);
    this.flow.finishRun(ending);
    r.scale = 1;
    this.effects.quiet = false;
    if (ending) { this.beginFinale(r); return; }
    this.resultKind = 'run';
    if (siege) { this.beginSiege(r); return; }
    const report = (): void => this.reportRun(r, result, bonus, regions, previous);
    if (!rebuff) { report(); return; }
    this.beginRebuff(r, reveal);
    // 봉인에 막힌 판은 장면이 곧 결과다. 그 앞에서 힘이 다한 판은 새 기록과 번 골드를 이어서 알린다
    if (!result.sealBlocked) this.afterCut = { report, best: bonus.newBest };
  }

  /** 새 기록 창이나 판 보고를 띄우고 마당으로 돌아간다. */
  private reportRun(r: RunState, result: ReturnType<RunSim['result']>, bonus: ReturnType<Game['settleShot']>, regions: ReturnType<typeof newRegions>, previous: number): void {
    if (bonus.newBest) {
      // 새 기록은 창으로 보여 주고, 누른 뒤에야 화면이 까매지며 잠드는 화면으로 넘어간다
      this.audio.play('best', .56);
      this.input.suspend();
      this.resultPanel.showBest({
        distance: this.progress.bestDistance, previous, kills: r.kills, loot: r.gold, regions,
        bestBonus: bonus.bestBonus, regionBonus: bonus.regionBonus,
        heroes: r.sim.union?.members ?? [r.stats.main], attack: r.sim.union?.name,
      }, () => { this.pendingBestClose = true; });
      return;
    } else if (!result.peaceful && !bonus.regions.length && !r.landmarks.length && !this.raidAvailable()) {
      this.hud.report(formatDistance(result.distance), r.kills, r.gold, 'field');
    }
    this.leaveResult();
  }

  /** 이번 판이 끝나면 새 최고 기록인가(그러면 창을 먼저 띄우므로 화면을 미리 까맣게 덮지 않는다). */
  private bestAhead(r: RunState): boolean {
    const res = r.sim.result();
    // 결계에 막힌 판은 막힌 장면이 결과를 대신한다
    if (res.sealBlocked && !this.progress.demonLordDefeated) return false;
    return !res.peaceful && Math.min(res.distance, this.data.balance.roadLength) > this.progress.bestDistance;
  }

  /** 판·습격이 끝났다: 습격 준비가 됐으면 습격, 아니면 바로 마당. */
  private leaveResult(marched?: 'arrive' | 'skip'): void {
    // 아직 날아가는 공격이 있으면 습격은 그 뒤에
    const ready = this.raidAvailable();
    this.raidHeld = this.resultKind === 'run' && ready && this.stowed.length > 0;
    const foe = this.progress.foePending;
    const royal = ready && !this.raidHeld && (foe === 'knights' || foe === 'allKnights');
    const next = afterResult(this.resultKind, ready && !this.raidHeld && !royal);
    if (!marched && royal) {
      this.clearForCut();
      this.blackout.reopen();
      this.finale = new RoyalMarch(this.stage, this.world, -this.data.zones.humanCastleAt, this.audio, this.uiRoot,
        foe === 'allKnights', this.opts.touch || this.usingTouch);
      return;
    }
    if (!this.flow.closeResult(next)) return;
    const ran = this.run?.sim.cat;
    if (ran) this.yardCat.settle(ran.at.wx, ran.at.wy);
    this.run = null;
    if (this.raid) this.raidCombat.clearGrenades();
    this.raid = null;
    this.catDash.end();
    this.beat.cancel();
    if (royal && this.previewEnd) {
      // 풀강 포탑이 먼 곳에서 전멸시키지 않도록 모음집의 임시 저장만 조정한다.
      for (const node of this.data.nodes) this.progress.levels[node.id] = 1;
    }
    this.enterYardField();
    this.blackout.reopen();
    if (next === 'raid') {
      this.startRaid();
      return;
    }
    if (royal) {
      this.progress.foePending = null;
      this.visitors.royalCharge(foe === 'allKnights');
      this.save();
      this.aim = this.viewBearing = Math.PI;
      this.pitch = 0;
      this.rig.revealKnights(marched === 'skip');
      this.previewMarch = !!this.previewEnd;
      this.audio.play('rush', .38, .87);
      this.restoreYardView(false);
      return;
    }
    if (ran) this.yardView();
    else this.restoreYardView(true);
  }

  // ---------- 연속공격 ----------

  private hasShotSlot(): boolean {
    const slots = (this.stats.barrage ?? 0) + autoShotSlots(this.stats);
    return shotsInAir(this.stowed).others < Math.min(MAX_BACKGROUND_SHOTS, Math.max(1, slots));
  }

  /** 연속공격은 발사 연출이 끝나고 빈자리가 있어야 가능하다. */
  private canStow(r: RunState): boolean {
    return this.stowed.filter((x) => !x.auto).length < (this.stats.barrage ?? 0) && this.hasShotSlot() && !r.sim.finished && r.sim.leadDistance() > 0
      && !this.spectacle.cutting && !this.beat.holdsYard && !this.beastFlight.holdsSpeed && this.effects.beastAge() === null;
  }

  private keepFlying(run: RunState, auto: boolean): void {
    run.sim.onMore = undefined;
    this.effects.trackTerrain(run.sim.projectiles, run.stats, true);
    this.stowed.push({ run, auto, stepper: new FixedStepper(1 / this.data.balance.simHz, MAX_STEPS_PER_FRAME) });
  }

  /** 추적 중이던 공격은 그대로 두고 마당으로 돌아온다. */
  private stow(r: RunState): void {
    this.keepFlying(r, r.launch.chargeRatio < 1);
    this.yardTally.add(r.kills, r.gold);
    this.flow.finishRun();
    this.flow.closeResult('yard');
    this.run = null;
    this.beat.cancel();
    this.cinema.reset();
    this.endSolo();
    this.effects.sync([]);
    this.view.followShots([]);
    this.cutTap = false;
    this.enterYardField();
    this.restoreYardView(false);
  }

  /** 자동 발사와 덜 모은 공격은 카메라를 마당에 둔다. */
  private launchFromYard(launch: Launch): void {
    const automatic = !!launch.auto, aimed = launch;
    launch = this.towardDragon(launch);
    if (launch === aimed && !automatic) this.atBee(launch, false);
    launch = this.level(launch);
    const p = this.progress;
    const stats = this.partyStats(p);
    const taken = this.stowed.flatMap((x) => x.run.sim.result().landmarksKilled);
    const done = [...p.landmarksDone, ...taken];
    // 실제 세계의 개체를 날아간 만큼 이어 불러온다(본 화면의 판과 같다)
    const sim = this.worldRun(launch, stats, [], done);
    if (!automatic && !launch.sky && (stats.main === 'sword' || stats.main === 'archer')) sim.quota = this.hitsOf(launch.chargeRatio);
    this.yardSkills.sharpen(sim, launch, stats);
    const run = this.yardRunState(sim, launch, stats);
    run.fromYard = true;
    // 직접 쏜 검기와 화살은 무기를 휘두르는 순간에 나간다
    run.windup = stats.main !== 'mage' && !automatic ? STRIKE_AT : 0;
    this.keepFlying(run, true);
    this.yardSwing(run, stats.main);
    this.view.setField(this.fieldSeed(), p.landmarksDone);
  }

  /** 끝까지 모은 주인공의 한 발이나 합동기: 소리를 겹쳐 크게 낸다 */
  private bigShot(r: RunState): boolean { return !r.automatic && !r.launch.auto && r.launch.chargeRatio >= 1; }

  /** 마당의 영웅이 실제로 휘두른다. */
  private yardSwing(r: RunState, cls: ShotClass): void {
    this.party.fire(cls, [], r.launch.bearing, r.automatic === false && cls === r.stats.main);
    if (this.bigShot(r) && cls === r.stats.main) this.sounds.blow(cls);
    else this.sounds.fire(cls, 1, cls !== 'union' && cls !== r.stats.main, r.automatic);
  }

  /** 마당에서 날려 카메라가 따라가지 않는 공격의 상태. */
  private yardRunState(sim: RunSim, launch: Launch, stats: PartyStats): RunState {
    return {
      sim, launch, automatic: !!launch.auto, gate: 0, stats, realElapsed: 0, flown: 0, speed: 0, endCls: null, kills: 0, gold: 0, scale: 1, linger: 0,
      leadWx: launch.ox, leadWy: launch.oy, leadH: this.data.balance.shot.launchHeight, landmarks: [],
      wonders: sim.monsters.filter((m) => m.key.startsWith(WONDER_PREFIX)),
    };
  }

  /** 마당에서 날린 공격도 각자 고정 간격으로 진행하고 정산한다. */
  private stowedFrame(dt: number): void {
    for (const x of [...this.stowed]) {
      const r = x.run, sim = r.sim;
      if (r.windup) { r.windup = Math.max(0, r.windup - dt); continue; }
      r.realElapsed += dt;
      if (sim.finished) {
        r.linger += dt;
        if (r.linger >= LINGER_SECONDS && this.settleStowed(x)) continue;
      } else {
        r.flown += dt;
        r.scale = timeScale(sim.leadDistance(), r.stats.flightSpeed, r.realElapsed, this.data.balance);
        // 마당에서 보이는 동안은 쏘는 순간 빠르게 뻗는다
        if (r.fromYard && (r.launch.sky || sim.leadDistance() < YARD_SEEN)) r.scale = Math.max(r.scale, yardShotSpeed(r.stats.main) / r.stats.flightSpeed);
        const n = x.stepper.advance(dt, r.scale);
        for (let i = 0; i < n && !sim.finished; i++) {
          const events = sim.step(x.stepper.step);
          for (const e of events) this.onStowedEvent(r, e);
          if (r.fromYard) this.yardSkills.after(sim, r.launch, r.stats, events, this.visitors);
        }
        if (n) { this.checkDragon(r); this.trackLead(r); this.beeStruck(r); }
        r.speed = r.stats.flightSpeed * r.scale;
        this.effects.trackTerrain(sim.projectiles, r.stats);
        if (this.opens(r.launch)) this.revealTrail(sim.projectiles);
      }
      this.trackLead(r);
    }
  }

  /** companion: 동료의 공격. 휘두르기는 이미 했고, 골드는 쓰러진 자리에서 동전으로 받는다. */
  private onStowedEvent(r: RunState, e: SimEvent, companion = false): void {
    // 동료의 공격은 카메라 곁에서 시작하므로, 쏜 자리에서 100m 안의 유물 효과는 보이지 않는다
    if (e.type === 'relic' && this.flow.mode === 'yard' && (e.wx - this.x) ** 2 + (e.wy - this.y) ** 2 < 90 ** 2
      && (!companion || Math.hypot(e.wx - r.launch.ox, e.wy - r.launch.oy) >= COMPANION_GROW_FROM)) {
      this.effects.onEvent(e, r.sim.projectiles);
    }
    // 마당에서 쏜 공격은 쏘는 순간 이미 휘둘렀다
    if (e.type === 'launch' && this.flow.mode === 'yard' && !companion && !r.fromYard) this.yardSwing(r, e.cls);
    if (e.type === 'hit' || e.type === 'kill') {
      const m = r.sim.monsters[e.monsterId];
      if (m) {
        const struck = e.type === 'hit' ? r.sim.projectiles.find(p => p.id === e.projId)?.cls ?? r.stats.main : undefined;
        this.view.frosty = !!r.stats.relic?.freeze;
        this.view.onImpact(e, m, struck);
        this.view.frosty = false;
        if (e.type === 'hit' && this.flow.mode === 'yard' &&
          (m.visitor || (m.wx - this.x) ** 2 + (m.wy - this.y) ** 2 < 42 ** 2)) {
          if (this.effects.strikes.emit(struck!, m.wx, m.wy, m.height * .55, 1.85 + Math.min(m.radius, 2))) {
            this.sounds.impact('hit', m.wx - this.x, m.wy - this.y, this.viewBearing, r.automatic);
          }
        }
        if (e.type === 'kill' && this.flow.mode === 'yard' && m.visitor) {
          this.sounds.impact('pop', m.wx - this.x, m.wy - this.y, this.viewBearing, r.automatic);
        }
      }
    }
    if (e.type === 'explode') {
      const p = r.sim.projectiles.find(q => q.id === e.projId);
      if (p) {
        this.effects.breakBlast(p, e);
        if (this.flow.mode === 'yard' && !e.pulse) {
          const w = toWorld(e.d, e.x, p.ox, p.oy, p.bearing);
          if ((w.wx - this.x) ** 2 + (w.wy - this.y) ** 2 < 42 ** 2) {
            this.view.blast(w.wx, w.wy, e.radius, p.cls);
            if (this.effects.strikes.emit(p.cls, w.wx, w.wy, 1.35, Math.min(6, 2.3 + e.radius * .84))) {
              this.sounds.impact('blast', w.wx - this.x, w.wy - this.y, this.viewBearing, r.automatic);
            }
          }
        }
      }
    }
    this.relicNotice(e, r.stats);
    this.shrineHit(e, r.sim.monsters);
    if (e.type === 'wardBlocked') this.wardHeld(r);
    if (e.type === 'projEnd') {
      const p = r.sim.projectiles.find((q) => q.id === e.projId);
      if (p) { this.leadTo(r, p, e.d, e.x); r.endCls = e.reason === 'sky' ? null : p.cls; }
      // 하늘로 짧게 쏜 공격은 올려다보이는 자리에서 불꽃놀이처럼 터진다
      if (p && !p.extra && r.fromYard && e.reason === 'sky' && !r.launch.sky?.prey && this.flow.mode === 'yard') {
        const w = toWorld(e.d, e.x, p.ox, p.oy, p.bearing);
        this.effects.skyPop(p.cls, w.wx, w.wy, projectileHeight(p, e.d));
      }
    }
    if (e.type !== 'kill' && e.type !== 'gems') return;
    r.gold += e.gold;
    this.goldRate.add(e.type === 'kill' ? e.by : r.stats.main, e.gold, r.sim.union?.members);
    if (e.type === 'kill') this.takings.add(e.gold, r.sim.monsters[e.monsterId]);
    if (e.type === 'kill' && r.sim.monsters[e.monsterId]?.awake) {
      // 용의 보물은 누가 쓰러뜨렸든 온전히 받는다
      const gold = companion ? Math.round(e.gold / this.data.balance.idle.rate) : e.gold;
      this.progress.gold += gold;
      this.hud.goldBurst(gold, "Dragon's Hoard!");
      r.kills++;
      return;
    }
    if (companion) {
      const m = r.sim.monsters[e.monsterId];
      if (m && this.flow.mode === 'yard') this.earn(e.gold, m.wx, m.wy, m.height * .6);
      else this.progress.gold += e.gold;
      if (e.type === 'kill') r.kills++;
      return;
    }
    this.progress.gold += e.gold;
    this.yardTally.add(e.type === 'kill' ? 1 : 0, e.gold);
    if (e.type !== 'kill') return;
    r.kills++;
    const m = r.sim.monsters[e.monsterId];
    if (!m) return;
    const def = m.key.startsWith(LANDMARK_PREFIX) ? this.data.landmarks.find((l) => l.id === m.key.slice(LANDMARK_PREFIX.length)) : undefined;
    if (def) this.landmarkFound(def, e.gold);
  }

  /** 추적하지 않는 공격이 끝났다. 마당에 있을 때까지 기다려야 하면 false. */
  private settleStowed(x: { run: RunState }): boolean {
    // 이야기의 끝(엔딩)은 마당에서 본 화면으로 이어 간다
    if (this.endsStory(x.run)) {
      if (this.flow.mode !== 'yard' || !this.flow.launch()) return false;
      this.stowed = this.stowed.filter((y) => y !== x);
      this.party.setAsleep(null);
      this.clearCompanionShots();
      this.run = x.run;
      return true;
    }
    // 들판 씨앗은 그대로다: 날고 있던 공격 하나가 끝나며 판 수가 하나 오른다
    this.stowed = this.stowed.filter((y) => y !== x);
    const result = x.run.sim.result();
    const bonus = this.settleShot(result, x.run);
    this.yardTally.add(0, bonus.bestBonus + bonus.regionBonus);
    // 이어 쏜 한 발마다 저장하지 않는다: 마당에서 때마다 하는 저장이 맡는다
    if (x.run.launch.chargeRatio >= 1 || x.run.launch.auto || x.run.sim.union || bonus.regions.length) this.save();
    this.regionCleared(bonus);
    if (this.flow.mode === 'yard') {
      this.world.setLandmarks(this.progress.landmarksDone);
      this.shrines.setDone(this.progress.landmarksDone);
      this.view.setField(this.fieldSeed(), this.progress.landmarksDone);
      this.refreshParty();
    }
    this.raidHeld = this.raidAvailable();
    return true;
  }

  /** 구역을 처음 깼으면 금화를 떨어뜨린다. */
  private regionCleared(bonus: { regions: string[]; regionBonus: number }): void {
    if (bonus.regions.length === 0) return;
    this.audio.play('best', .5);
  }

  /** 남은 공격을 모두 지금까지의 결과로 끝낸다(엔딩). */
  private dropStowed(): void {
    for (const x of this.stowed) {
      this.settleShot(x.run.sim.result());
    }
    this.stowed = [];
    for (const x of this.companionRuns) this.settleCompanion(x.run);
    this.companionRuns = [];
    this.yardTally.reset();
    this.save();
  }

  /** 마당에 도착한 무리까지 빼고 출동할 생존자가 있어야 한다. 용이 날아오는 동안에는 쳐들어오지 않는다. */
  private raidAvailable(): boolean {
    if (this.progress.foePending === 'knights' || this.progress.foePending === 'allKnights') {
      return !this.progress.dragon && this.progress.cleanup.remaining <= 0;
    }
    return this.data.balance.raid.enabled && raidReady(this.progress) && this.population.canRaid && !this.visitors.royalAttack;
  }

  private startHeldRaid(): void {
    this.raidHeld = false;
    if (!this.raidAvailable() || !this.flow.launch()) return;
    this.clearCompanionShots();
    this.flow.finishRun();
    this.resultKind = 'run';
    this.leaveResult();
  }

  // ---------- 습격 ----------

  /** 기사단은 출정 장면을 마친 뒤에, 나머지 적은 곧바로 배치 단계로 이어진다. */
  private startRaid(immediate = false): void {
    this.catHome();
    this.life.clear();
    this.input.suspend();
    this.input.releasePointer();
    const p = this.progress;
    const b = this.data.balance;
    // 습격에서는 쉬던 신수도 집을 지키러 나온다
    this.stats = raidBlessing(computeStats(p, this.data));
    this.effects.setBeasts(this.stats.union.spirits ?? [], false, undefined, this.stats.union.spiritLevels);
    this.boxView.update(0, this.buffBox, false);
    this.shrines.update(0, false);
    this.frenzyFx.clear();
    this.applyShotWidths();
    this.clearLock();
    const sim = new RaidSim(this.data, p.raidsCleared, p.runs, p.foePending, undefined, this.population,
      this.debugCount ? { ...this.opts.flood, count: this.debugCount } : this.opts.flood);
    // 무엇이 몇 레벨로 나오는지 먼저 알려야 소파 길이·복사본 수에 맞춰 자리를 잡는다
    sim.equip([...this.stats.active, ...this.ownedItems()], this.stats.items ?? { pillow: 0, clock: 0, fan: 0, sofa: 0, sprinkler: 0 });
    sim.applyLayout(p.raidLayouts[sim.mapId] ?? {});
    // 습격 무리는 흐름 렌더러가 모두 그린다(죽는 모습까지). 필드 배우는 만들지 않는다.
    // 습격 중에는 떼만 보인다(서 있는 들판 무리와 헷갈리지 않게)
    this.view.setHidden(true);
    this.world.setRaidTerrain(sim.terrain);
    sim.relics.breakTerrain = this.effects.terrainFor(this.stats);
    this.horde.start(sim.monsters, sim.terrain.flood, this.raidCombat.wound);
    this.yardGrenades.reset();
    this.raidCombat.start(sim.bearing - sim.grid.side * Math.PI / 2, { sword: this.effects.growthOf('sword'), archer: this.effects.growthOf('archer'), mage: this.effects.growthOf('mage') });
    this.effects.quiet = true;        // 수천 마리: 마리마다의 숫자·멈춤은 끈다
    this.applyShotWidths();
    this.effects.setFlightSpeed(this.stats.flightSpeed);
    this.stepper.reset();
    this.pick.clear();
    this.flow.resetCharge();
    this.input.setFreeCursor(true);
    this.input.setTouchButtons({ fire: false, shoot: false, tree: false });
    this.charge = this.zoom = 0;
    const clock = immediate
      ? new RaidClock(0, b.raid.lingerSeconds)
      : new RaidClock(b.raid.warnSeconds, b.raid.lingerSeconds, b.raid.placeSeconds, .75);
    const stepper = new FixedStepper(1 / FLOOD_HZ, 4);
    this.raidFront = sim.grid.side ? 210 : 110;
    this.raidZoom = 1;
    this.pinch.clear();
    this.raidItems.stop();
    this.raidItems.size = 1;
    this.raid = { sim, clock, stepper, previous: new Map(), pullback: immediate ? 1 : 0, info: null, paid: 0 };
    // 몰려오는 쪽을 보고 시작한다
    this.aim = this.viewBearing = sim.bearing;
    this.placeParty();
    this.raid.info = nearestRaider(sim.monsters, this.x, this.y);
    if (clock.fighting) {
      this.input.resume();
      this.raidCamera();
    } else {
      // 처음에는 기본 배치 지점을 확대한다. 전방에 저장된 배치가 있으면 전장을 먼저 보여 준다.
      if (!this.raidExtent) this.focusDeployment();
      const who = (): Placeable[] => [...this.stats.active, ...this.ownedItems()];
      const save = () => { p.raidLayouts[sim.mapId] = sim.layout(); saveProgress(this.kv, p); };
      const hover = (key: Placeable | null, x: number, y: number) => {
        const g = key && this.groundAt(x, y);
        if (!key || !g) { this.placeRing.hide(); if (!key) this.hovering = null; return; }
        // 끄는 동안 휠로 돌린 방향은 놓을 때까지 들고 있는다
        const turned = this.hovering?.key === key ? this.hovering.facing : undefined;
        this.hovering = { key, x, y, facing: turned };
        const facing = turned ?? sim.facingAt(key, g.x, g.y);
        const ok = sim.canPlace(key, g.x, g.y, who(), turned);
        const arc = this.arcOf(sim, key, g.x, g.y, facing);
        this.placeRing.show(g.x, g.y, arc ? .001 : this.reachOf(key), ok);
        this.placeRing.preview(arc, ok);
      };
      this.raidPlace.open({
        hover,
        drop: (key, x, y) => {
          const turned = this.hovering?.key === key ? this.hovering.facing : undefined;
          this.hovering = null;
          this.placeRing.hide();
          const g = this.groundAt(x, y);
          if (!g || !sim.placeAt(key, g.x, g.y, who(), turned)) return false;
          save();
          this.placeParty();
          return true;
        },
        turn: (key, x, y, done) => {
          const g = this.groundAt(x, y), to = g && bearingTo(sim.positionOf(key), g);
          if (to !== null && sim.turn(key, to)) this.placeParty();
          if (done) save();
        },
        spin: (key, steps) => {
          const h = this.hovering;
          if (h?.key === key) {
            const g = this.groundAt(h.x, h.y);
            h.facing = spinBy(h.facing ?? (g ? sim.facingAt(key, g.x, g.y) : sim.facingOf(key)), steps);
            hover(key, h.x, h.y);
          } else if (sim.turn(key, spinBy(sim.facingOf(key), steps))) { this.placeParty(); save(); }
        },
        pan: (x0, y0, x1, y1) => {
          if (this.raidZoom >= 1 || clock.phase !== 'place') return;
          // 드래그한 땅이 포인터를 따라가도록 실제 카메라로 두 지점을 역투영한다.
          const from = this.groundAt(x0, y0), to = this.groundAt(x1, y1);
          if (!from || !to) return;
          const grid = sim.grid, half = grid.depth / 2;
          const center = half - (this.data.balance.yardRadius - 2.5);
          const pivot = grid.local(this.raidPivot.x, -this.raidPivot.z);
          const delta = grid.local(from.x - to.x, from.y - to.y);
          const target = grid.world(
            panAxis(pivot.x, delta.x, this.raidZoom, RAID_HALF),
            center + panAxis(pivot.d - center, delta.d, this.raidZoom, half),
          );
          this.raidPivot.set(target.wx, 0, -target.wy);
          this.raidCamera();
        },
        zoom: key => {
          if (this.raidZoom < 1) this.raidZoom = 1;
          else this.focusDeployment(key);
          this.placeRing.hide();
          this.raidCamera();
        },
        start: () => clock.ready(),
      }, sim.mapId, sim.monsters.length, sim.grid.side, this.opts.floodMax);
      this.raidCamera();
    }
  }

  /** 모든 영웅은 배치한 자리에 서고 습격 거리의 기준은 집이다. */
  private placeParty(): void {
    const sim = this.raid?.sim;
    if (!sim) return;
    this.x = this.y = 0;
    this.party.setPose(this.x, this.y, this.aim);
    this.party.setPosts(new Map(CLASS_ORDER.map((c) => [c, { ...sim.positionOf(c), facing: sim.facingOf(c) }])), sim.bearing);
    const owned = this.ownedItems(), items = this.data.balance.raid.items;
    this.raidExtent = 0;
    for (const key of [...this.stats.active, ...owned]) {
      const at = sim.positionOf(key), { x, d } = sim.grid.local(at.x, at.y);
      const across = (Math.abs(x) - 40) / (RAID_HALF - 40);
      const ahead = (d - 70) / (sim.grid.depth - 70);
      this.raidExtent = Math.min(1, Math.max(this.raidExtent, across, ahead));
    }
    this.raidItems.keep(owned);
    for (const key of owned) {
      const at = sim.positionOf(key), facing = sim.facingOf(key), item = itemOf(key);
      this.raidItems.place(key, {
        ...at, facing,
        span: item === 'sofa' ? sim.sofaSpan(at.x, at.y, facing) ?? undefined : undefined,
        radius: item === 'sprinkler' || item === 'fan' ? this.reachOf(key) : item === 'clock' ? clockSpec(items, this.stats.items?.clock ?? 1, this.stats.device).radius : undefined,
        half: item === 'fan' ? items.fan.half : undefined,
      });
    }
  }

  private readonly arcColor = new THREE.Color();
  /** 배치 중 끌고 있는 것과, 휠로 돌려 둔 방향 */
  private hovering: { key: Placeable; x: number; y: number; facing?: number } | null = null;

  /** key를 (x, y)에 facing으로 놓았을 때 땅에 그릴 조준 모양. 방향이 없으면 null. */
  private arcOf(sim: RaidSim, key: Placeable, x: number, y: number, facing: number): Arc | null {
    const r = this.data.balance.raid, item = itemOf(key), cls = classOf(key);
    if (cls) {
      const color = this.arcColor.set(this.data.balance.spectacle.colors[cls]).getHex();
      // 성직자는 쏘지 않고 둘레를 느리게 한다
      if (cls === 'priest') return { key, kind: 'cone', x, y, facing, half: Math.PI, range: priestZone(this.stats, this.data).radius, color };
      if (cls === 'archer') return { key, kind: 'laser', path: sim.archerPath(x, y, facing, this.stats), color: 0xafff87 };
      // 검사와 마법사는 벽 앞까지 기술 폭만큼 표시한다.
      const reach = Math.min(companionRange(cls, this.stats, this.data), sim.shotLimit(x, y, facing));
      const width = 2 * skillReach(cls, this.stats);
      return { key, kind: 'bar', x: x + Math.sin(facing) * reach / 2, y: y + Math.cos(facing) * reach / 2, along: facing, length: reach, width, color };
    }
    if (item === 'fan') return { key, kind: 'cone', x, y, facing, half: r.items.fan.half, range: this.reachOf(key), color: 0x9fe6ff };
    if (item !== 'sofa') return null;
    const span = sim.sofaSpan(x, y, facing);
    return span && { key, kind: 'bar', x: span.x, y: span.y, along: span.along, length: span.length, width: 2, color: 0xffb27a };
  }

  /** 가진 물건의 복사본 이름들(레벨에 따라 물건마다 1~3개) */
  private ownedItems(): Placeable[] {
    return ownedInstances(this.stats.items);
  }

  /** 배치가 끝났다: 마당 시점으로 돌아와 집 방어 경고. */
  private warnRaid(): void {
    this.audio.play('warning', .66);
    // 배치가 끝났다: 손잡이를 끌던 중이었어도 지금 놓인 그대로 저장한다
    if (this.raidPlace.isOpen && this.raid) {
      this.progress.raidLayouts[this.raid.sim.mapId] = this.raid.sim.layout();
      saveProgress(this.kv, this.progress);
    }
    this.raidPlace.close();
    this.placeRing.clear();
    this.hovering = null;
    this.raidZoom = 1;
    this.input.resume();
    this.hud.alert(this.raid!.sim.foe ? FOE_ALERT[this.raid!.sim.foe] : 'DEFEND THE HOUSE!');
    this.input.setTouchButtons({ fire: false, shoot: false, tree: false });
    this.raidCamera();
  }

  /** 집과 맵 끝에 조작 여백을 남기는 전장 전체 보기의 세로 반폭(m) */
  private fieldHalfHeight(depth: number): number {
    return Math.max(RAID_HALF + 26, (depth / 2 + 26) / this.stage.camera.aspect);
  }

  /** 전장 전체에서 선택한 영웅이나 집 앞 기본 배치 지점을 중심으로 당긴다. */
  private focusDeployment(key?: Placeable | null): void {
    const sim = this.raid!.sim, grid = sim.grid;
    const at = key && sim.positionOf(key);
    const { x, d } = at ? grid.local(at.x, at.y) : { x: 0, d: 43 };
    const half = this.fieldHalfHeight(grid.depth), aspect = this.stage.camera.aspect;
    const z = Math.min(.4, THREE.MathUtils.clamp(54 * aspect, 44, 92) / (half * aspect));
    const pivot = grid.world(x / (1-z), (d - grid.depth / 2 * z) / (1-z) - (this.data.balance.yardRadius - 2.5));
    this.raidPivot.set(pivot.wx, 0, -pivot.wy);
    this.raidZoom = z;
  }

  /** 배치 중에는 전장 전체, 전투 중에는 집과 선두를 기준으로 확대한다. */
  private raidCamera(dt = 0): void {
    const c = this.data.balance.raid.camera;
    const b = this.raid!.sim.bearing;
    const fx = Math.sin(b), fy = Math.cos(b);
    // Keep the close placement view, then reveal the incoming front during the warning.
    const k = this.raid!.pullback, zoom = k*k*(3-2*k);
    const { side, depth } = this.raid!.sim.grid;
    const aspect = this.stage.camera.aspect;
    const portrait = Math.min(1.42, Math.max(1, .84 / aspect));
    // 싸움 시점은 무리의 앞머리를 따라간다: 앞머리가 멀면 넓게, 다가오면 가까이 내려온다.
    // 선두가 영웅을 지나쳐도 뒤따르는 무리와 양쪽 길목을 남긴다.
    const distance = this.raid!.info?.distance ?? (side ? 195 : 95);
    const f = side ? Math.min(225, 65 + .82 * distance) : Math.min(120, 40 + .85 * distance);
    this.raidFront += (f - this.raidFront) * (1 - Math.exp(-2.45 * dt));
    const span = this.raidFront;
    const z = Math.max(1, this.raidZoom);
    const front = this.data.balance.yardRadius - 2.5;
    const tan = Math.tan(this.data.balance.camera.fovYard * Math.PI / 360);
    // 동·서 전장은 진행축을 화면 가로에 맞춘다. 시선과 조준 모두 같은 세계 좌표를 쓴다.
    const acrossX = -side * fy, acrossY = side * fx;
    const clock = this.raid!.clock;
    const placing = clock.phase === 'overview' || clock.phase === 'place';
    const field = placing ? 1 : this.raidExtent;
    if (field < 1 && side) {
      // 집을 화면 한쪽에 두고, 배치 구역과 선두 뒤의 대열까지 담는다.
      const half = Math.max(52 * aspect, 84 + (.6 * span - 50) * zoom) * z;
      const radius = half / (tan * aspect);
      const look = half * .72 - front;
      this.poseLook.set(fx * look, 0, -fy * look);
      this.poseEye.set(fx * look - acrossX * radius * .4, radius * Math.sqrt(.84), -fy * look + acrossY * radius * .4);
      this.rig.setStatic(this.poseEye, this.poseLook, fx * front, fy * front, true);
      this.rig.snap();
    } else if (field < 1) {
      const up = c.up + ((48 + .95*span)*portrait - c.up)*zoom;
      const look = c.look + (4 + .42*span - c.look)*zoom;
      const eye = c.eye - 11*zoom;
      const pose = (pan: number) => {
        const l = look + pan;
        this.poseLook.set(fx * l, 0, -fy * l);
        this.poseEye.set(fx * l - fx * (eye + look) * z, up * z, -fy * l + fy * (eye + look) * z);
        this.rig.setStatic(this.poseEye, this.poseLook, fx * front, fy * front, true);
        this.rig.snap();
      };
      // 집이 화면 아래 끝(HOUSE_LOW)보다 위로 떠 보이면 앞으로 밀어 집을 아래 끝에 둔다(물러날수록 앞이 넓게 보인다).
      const houseY = () => {
        const cam = this.stage.camera, at = this.stage.origin.position;
        cam.updateMatrixWorld();
        const v = this.padAt.set(at.x, at.y, at.z).project(cam);
        // 카메라 뒤로 넘어가면 화면 아래 밖으로 친다
        return v.z > 1 ? -Infinity : v.y;
      };
      // 전투 때만 중앙 하단의 공격 대기 줄 위로 집이 드러나게 한다.
      const height = Math.max(320, this.uiRoot.clientHeight);
      const space = Math.min(.42, .08 + 90 / height);
      const low = HOUSE_LOW + space * zoom;
      const minPan = -.24 * up * z * zoom;
      pose(minPan);
      if (houseY() > low) {
        let lo = minPan, hi = 40 + 160 * z;
        for (let k = 0; k < 14; k++) {
          const mid = (lo + hi) / 2;
          pose(mid);
          if (houseY() > low) lo = mid; else hi = mid;
        }
        pose(hi);
      }
    }
    if (field > 0) {
      const height = this.fieldHalfHeight(depth) / tan * z;
      const center = depth / 2 - front;
      const backX = side ? acrossX : fx, backY = side ? acrossY : fy;
      this.poseLook.lerp(this.padAt.set(fx*center, 0, -fy*center), field);
      this.poseEye.lerp(this.padAt.set(fx*center - backX*18, height, -fy*center + backY*18), field);
    }
    const focus = (1 - clock.overview) * Math.max(0, 1 - this.raidZoom);
    if (focus > 0) {
      this.poseLook.lerp(this.raidPivot, focus);
      this.poseEye.lerp(this.raidPivot, focus);
    }
    if (field > 0 || focus > 0) {
      this.rig.setStatic(this.poseEye, this.poseLook, fx * front, fy * front, true);
      this.rig.snap();
    }
  }

  /** 습격 중 휠과 두 손가락 벌리기로 화면을 당기고 민다. */
  private bindRaidZoom(): void {
    const on = () => this.flow.mode === 'raid' && !!this.raid && this.raid.clock.phase !== 'overview' && !this.worldMap.isOpen && !this.codex.isOpen;
    const set = (zoom: number, x: number, y: number) => {
      const placing = this.raid!.clock.phase === 'place';
      const z = placing ? THREE.MathUtils.clamp(zoom, .06, 1) : THREE.MathUtils.clamp(zoom, RAID_ZOOM_MIN, RAID_ZOOM_MAX);
      const old = Math.min(1, this.raidZoom);
      if (z < old) {
        const at = this.groundAt(x, y);
        if (!at) return;
        const grid = this.raid!.sim.grid;
        const local = grid.local(at.x, at.y);
        const target = grid.world(THREE.MathUtils.clamp(local.x,-RAID_HALF,RAID_HALF),
          THREE.MathUtils.clamp(local.d,0,grid.depth) - (this.data.balance.yardRadius - 2.5));
        // 여러 번 다른 곳을 확대해도 커서 아래 땅을 고정한다. 축소하면 원래 구도로 돌아온다.
        this.raidPivot.lerp(this.padAt.set(target.wx, 0, -target.wy), (1 - z/old) / (1 - z));
      }
      this.raidZoom = z;
      this.raidCamera();
    };
    window.addEventListener('wheel', e => {
      if (!on()) return;
      e.preventDefault();
      // 배치 중 단추 위나 끄는 중의 휠은 그것을 돌린다
      if (this.raidPlace.wheel(e)) return;
      set(this.raidZoom * Math.exp(Math.sign(e.deltaY) * Math.min(1, Math.abs(e.deltaY) / 100) * .15), e.clientX, e.clientY);
    }, { passive: false });
    const spread = () => { const [a, b] = [...this.pinch.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
    window.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'touch' || !on() || this.raidPlace.isManipulating) return;
      this.pinch.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pinch.size === 2) {
        this.pinchDist = spread();
        this.raidPlace.cancelPan();
      }
    });
    window.addEventListener('pointermove', e => {
      if (!this.pinch.has(e.pointerId)) return;
      this.pinch.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pinch.size !== 2 || !this.pinchDist || !on()) return;
      const d = spread();
      const [a, b] = [...this.pinch.values()];
      if (d > 0) set(this.raidZoom * this.pinchDist / d, (a.x+b.x)/2, (a.y+b.y)/2);
      this.pinchDist = d;
    });
    const up = (e: PointerEvent) => { this.pinch.delete(e.pointerId); if (this.pinch.size < 2) this.pinchDist = 0; };
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }

  /** 배치 중 유닛의 발밑과 조준 손잡이를 화면에 투영한다. */
  private placeFrame(r: RaidState): void {
    this.raidCamera();
    const cam = this.stage.camera;
    cam.updateMatrixWorld();
    const at = this.stage.origin.position;
    const w = this.uiRoot.clientWidth, h = this.uiRoot.clientHeight;
    const who: Placeable[] = [...this.stats.active, ...this.ownedItems()];
    const arcs: Arc[] = [];
    const screen = (p: { x: number; y: number }) => {
      const v = this.padAt.set(p.x + at.x, at.y, -p.y + at.z).project(cam);
      return { x: (v.x * 0.5 + 0.5) * w, y: (0.5 - v.y * 0.5) * h };
    };
    this.raidPlace.update({
      seconds: r.clock.placeLeft, zoom: this.raidZoom,
      units: who.map(key => {
        const p = r.sim.positionOf(key), spot = screen(p);
        if (!hasFacing(key)) return { key, ...spot };
        // 궁수를 옮기는 동안에는 새 자리의 반사 경로만 표시한다.
        const facing = r.sim.facingOf(key);
        const arc = key === 'archer' && this.hovering?.key === key ? null : this.arcOf(r.sim, key, p.x, p.y, facing);
        if (arc) arcs.push(arc);
        return { key, ...spot, handle: screen(handleSpot(p, facing)) };
      }),
    });
    this.placeRing.setArcs(arcs);
  }

  /** ui 화면 (x, y)가 가리키는 땅(세계 좌표). 하늘이면 null. */
  private groundAt(x: number, y: number): { x: number; y: number } | null {
    const cam = this.stage.camera;
    cam.updateMatrixWorld();
    const w = this.uiRoot.clientWidth, h = this.uiRoot.clientHeight;
    const v = this.padAt.set((x / w) * 2 - 1, 1 - (y / h) * 2, 0.5).unproject(cam).sub(cam.position);
    if (v.y >= -1e-6) return null;
    const at = this.stage.origin.position;
    const k = (at.y - cam.position.y) / v.y;
    return { x: cam.position.x + v.x * k - at.x, y: -(cam.position.z + v.z * k - at.z) };
  }

  /** 배치 때 보이는 사거리(m) */
  private reachOf(key: Placeable): number {
    const r = this.data.balance.raid;
    const item = itemOf(key);
    const lv = item ? this.stats.items?.[item] ?? 1 : 0, d = this.stats.device;
    if (item === 'pillow') return pillowSpec(r.items, lv, d).range;
    if (item === 'clock') return clockSpec(r.items, lv, d).trigger;
    if (item === 'fan') return fanSpec(r.items, lv, d).range;
    if (item === 'sprinkler') return sprinklerSpec(r.items, lv, d).radius;
    if (item) return 0;
    return companionRange(key as ClassId, this.stats, this.data);
  }

  /** 평타는 배치 방향으로 자동 발사한다. 합동기는 첫 번째로 고른 영웅의 자리에서 나간다. */
  private raidFrame(s: InputState, dt: number): void {
    const r = this.raid!;
    const sim = r.sim;
    if (r.clock.phase === 'overview') {
      const next = r.clock.update(dt, sim.outcome);
      if (next === 'place') this.placeFrame(r);
      else if (next === 'warn') this.warnRaid();
      else {
        this.raidPlace.approach(r.clock.overview);
        this.raidCamera();
      }
      return;
    }
    if (r.clock.phase === 'place') {
      this.placeFrame(r);
      if (r.clock.update(dt, sim.outcome) === 'warn') this.warnRaid();
      return;
    }
    r.pullback = Math.min(1, r.pullback + dt / 1.2);
    this.charge = this.zoom = 0;
    if (r.clock.fighting) {
      this.slotFrame(s);
      if (this.raidUnionDelay.update(dt, this.pick.joined.length, s.slots.length > 0)) {
        const origin = this.pick.joined[0];
        const u = this.takeUnion();
        if (u.length >= 2) {
          const { x: ox, y: oy } = sim.positionOf(origin);
          const bearing = sim.facingOf(origin);
          this.unionSmoke(u, bearing, 1);
          sim.fire(this.stats, { ox, oy, bearing, chargeRatio: 1, pitch: 0 }, u);
        }
      }
    }
    this.viewBearing = this.aim;
    this.party.setCharge(0);
    this.party.setPose(this.x, this.y, this.aim);
    this.spectacle.setHeroAnchor(this.rig.frameResult.anchorX, this.rig.frameResult.anchorY);
    this.raidCamera(dt);
    this.spectacle.yard(dt, 0, false);

    if (r.clock.phase !== 'warn') {
      this.horde.settle();
      const n = r.stepper.advance(dt, this.raidScale);
      this.stepsTotal += n;
      for (let i = 0; i < n && sim.outcome === 'ongoing'; i++) {
        // 20Hz 판정은 그대로 두고, 무리와 투사체를 같은 두 시점 사이에 그린다.
        r.previous.clear();
        for (const p of sim.projectiles) if (p.alive) r.previous.set(p.id, { d: p.d, x: p.x, bearing: p.bearing });
        const stood = sim.fence !== 0;
        const events = sim.step(this.stats, r.stepper.step);
        for (const p of sim.projectiles) {
          if (!raidShot(p)) continue;
          this.raidCombat.trace(p, this.stats);
          this.effects.trackSegment(p);
        }
        let gold = 0, leaks = 0, marks = 0, sampled = 0, kills = 0, firstKill = 0;
        for (const e of events) {
          {
            // Batch visual/audio feedback only. The sim has already credited each individual kill.
            if (e.type === 'kill') {
              gold += e.gold;
              const m = sim.monsters[e.monsterId];
              if (++kills === 1) firstKill = e.monsterId;
              if (m.boss) this.hud.goldBurst(e.gold, "Dragon's Hoard!");
              continue;
            }
            if (e.type === 'hit') {
              // 10만 마리가 몰려도 판정 단계마다 최대 8개만 검사하고 세 곳만 그린다.
              if (marks < 3 && sampled++ < 8) {
                const m = sim.monsters[e.monsterId];
                const p = sim.projectiles.find(q => q.id === e.projId);
                if (p && this.effects.strikes.emit(p.cls, m.wx, m.wy, m.height * .6, 3.6)) marks++;
              }
              continue;
            }
            if (e.type === 'raidLeak' && leaks++ > 0) continue;
          }
          this.onRaidEvent(e);
        }
        if (kills) {
          const at = sim.monsters[firstKill];
          this.raidCombat.fall(kills, at.wx, at.wy);
        }
        if (gold > 0) {
          r.paid += gold;
          this.earn(gold, this.x, this.y, 1, 3);
        }
        if (stood && sim.fence === 0) {
          this.world.breakFence(sim.bearing);
          this.audio.play('wood', .8, .79);
          this.rig.shake(this.data.balance.raid.breachShake);
        }
      }
    }
    this.raidItems.update(dt, r.clock.fighting, sim.time + r.stepper.alpha * r.stepper.step, sim,
      (x,y) => this.audio.play('raidSpray', .1, 1, this.raidCombat.pan(x,y)));
    // Patches stop ticking once the raid is over; do not leave frozen ones on screen.
    this.raidScorch.update(sim.outcome === 'ongoing' ? sim.patches : [], sim.time);
    const alpha = sim.outcome === 'ongoing' ? r.stepper.alpha : 1;
    this.effects.sync(sim.projectiles.filter(p => !raidShot(p)).map(p => {
      if (!p.alive || alpha === 1) return p;
      // 이번 틱에 생긴 기술과 벽에서 튕긴 화살(Ricochet, 방위가 바뀜)은 새 출발점부터 출발한다.
      const last = r.previous.get(p.id), prev = last && last.bearing === p.bearing ? last : undefined;
      return { ...p, d: p.d * alpha + (prev?.d ?? 0) * (1-alpha), x: p.x * alpha + (prev?.x ?? 0) * (1-alpha) };
    }), 'raid');
    if (r.clock.fighting) {
      r.info = nearestRaider(sim.monsters, this.x, this.y);
      this.audio.crowd(r.info?.near ?? 0);
    }
    const entered = r.clock.update(dt, sim.outcome);
    if (entered === 'fight') this.hud.alert(null);
    if (entered === 'done') this.endRaid();
  }

  private onRaidEvent(e: SimEvent): void {
    const sim = this.raid!.sim;
    if (e.type === 'launch') {
      const p = sim.projectiles.find(p => p.id === e.projId);
      if (p?.union) this.hud.teamAttack(p.union);
      this.party.fire(e.cls, p?.union?.members, p?.bearing);
      if (p && (e.cls === 'mage' || e.cls === 'archer' || e.cls === 'sword')) {
        const cue = e.cls === 'mage' ? 'raidFire' : e.cls === 'archer' ? 'raidRay' : 'raidCannon';
        this.audio.play(cue, .34, p.swing ? .79 : 1, this.raidCombat.pan(p.ox, p.oy));
      } else this.sounds.fire(e.cls, p?.union?.members.length ?? 1);
    }
    this.view.onEvent(e);
    this.effects.onEvent(e, sim.projectiles, true);
    this.relicNotice(e, this.stats);
    if (e.type === 'grenade') {
      this.raidCombat.grenade(e);
      if (e.act === 'shot') this.party.fire('priest', undefined, Math.atan2((e.tx ?? e.x) - e.x, (e.ty ?? e.y) - e.y));
      else this.horde.exploded(e.x, e.y, e.radius ?? 3);
    }
    if (e.type === 'item') {
      this.raidItems.onEvent(e, sim.time);
      const pan = this.raidCombat.pan(e.x, e.y);
      if (e.act === 'ring') this.audio.play('warning', .3, 1.6, pan);
      if (e.act === 'shot') {
        if (e.item === 'fan') this.audio.play('raidFan', .23, 1, pan);
        if (e.item === 'pillow') this.audio.play('raidMortar', .41, 1, pan);
      }
      if (e.act === 'blast') {
        this.horde.exploded(e.x, e.y, e.radius ?? 3);
        this.raidCombat.blast(e.x, e.y, e.radius ?? 3, false);
        this.audio.play(e.item === 'clock' ? 'raidAlarm' : 'blast', e.item === 'clock' ? .57 : .33, 1, pan);
        if (e.item === 'clock') this.rig.shake(LEAK_SHAKE);
      }
    }
    if (e.type === 'explode') {
      const p = sim.projectiles.find((x) => x.id === e.projId);
      if (p) {
        const w = toWorld(e.d, e.x, p.ox, p.oy, p.bearing);
        this.horde.exploded(w.wx, w.wy, e.radius);
        if (p.cls === 'mage') this.raidCombat.blast(w.wx, w.wy, e.radius, true);
      }
    }
    if (e.type === 'projEnd' && e.reason === 'terrain') this.audio.play(sim.terrain.theme === 'kingdom' || sim.terrain.theme === 'snow' ? 'stone' : 'wood', .3);
    if (e.type === 'raidLeak') { this.audio.play('hit', .34, .72); this.rig.shake(LEAK_SHAKE); }
    if (e.type === 'raidBreach') {
      this.audio.play('house', .7);
      // 몬스터가 마당에 들이닥친다
      this.spectacle.flash(this.data.balance.raid.breachFlash);
      this.rig.shake(this.data.balance.raid.breachShake);
    }
  }

  /** 습격 결과 반영·저장. 실패면 뽑힌 직업이 집 정리(빗자루질)에 들어간다. 알림만 띄우고 바로 마당으로. */
  private endRaid(): void {
    this.effects.clearRelics();
    const sim = this.raid!.sim;
    const p = this.progress;
    this.population.standDown();
    const success = sim.outcome === 'success';
    this.audio.play(success ? 'victory' : 'defeat', .69);
    const res = sim.result();
    // 처치 골드는 터질 때마다 이미 받았으니 성공 보상만 더한다
    const bonus = Math.max(0, res.gold - this.raid!.paid);
    applyRaidResult(p, success, bonus, unlockedClasses(p, this.data), this.data, new Rng(0x7a1d ^ (p.runs * 31 + p.raidsCleared)), sim.foe);
    this.save();
    this.pick.clear();
    this.flow.finishRaid();
    this.resultKind = 'raid';
    const front = this.data.balance.yardRadius - 2.5;
    this.x = Math.sin(sim.bearing) * front;
    this.y = Math.cos(sim.bearing) * front;
    this.party.setPose(this.x, this.y, this.aim);
    this.charge = this.zoom = 0;
    this.party.setCharge(0);
    if (success) {
    }
    this.hud.report(success ? 'Defended!' : 'The house is a mess…', res.kills, res.gold, success ? 'win' : 'loss');
    this.leaveResult();
  }

  // ---------- 엔딩 ----------

  /** 네 영웅이 인간 성의 결계에 부딪힌 장면. 광선이 없으면(합동기 모습을 못 만들었으면) 결과만 남긴다. */
  private beginSiege(r: RunState): void {
    const { ward } = r.sim.result(), shot = this.effects.lastShot('union'), { colors } = this.data.balance.spectacle;
    if (!shot) {
      if (!ward) this.world.setHumanCollapse(1);
      this.leaveResult();
      return;
    }
    this.clearForCut();
    this.finale = new Siege(this.stage, this.world, -this.data.zones.humanCastleAt, this.audio, this.uiRoot, shot, {
      hold: ward, gold: r.gold,
      colors: CLASS_ORDER.map(c => parseInt(colors[c].slice(1), 16)),
    }, this.opts.touch || this.usingTouch, this.options.shake);
  }

  private clearForCut(): void {
    this.input.suspend();
    this.spectacle.reset();
    this.cinema.reset();
    this.endSolo();
    this.effects.clearDefeats();
    this.sounds.frame(0, 0, true);
  }

  /** 공격이 마왕성의 결계에 막혔다. first: 봉인에 처음 막힌 판 */
  private beginRebuff(r: RunState, first: boolean): void {
    const awake = openBeasts(this.progress, this.data), n = awake.length, cls: ShotClass = r.sim.union ? 'union' : r.stats.main;
    // 까닭은 처음 막혔을 때만 알린다
    const words: readonly [string, string] | undefined = !first ? undefined
      : n === 4 ? [tr('The seal is cracking!'), tr('Hit the castle with all four heroes together.')]
      : [tr('The Demon Lord is shielded!'), tr('Max each hero’s final skill to wake the guardians  ·  {0}/4', n)];
    const spirit = cls !== 'union' && !!r.stats.union.spirits?.includes(cls), zeal = this.effects.zeal(cls);
    this.clearForCut();
    this.effects.sync([]);
    this.effects.update(4);   // 날리던 불똥과 조각이 멈춘 채 남지 않게 다 흘려보낸다
    this.finale = new Rebuff(this.stage, this.world, this.data.zones.demonLordAt, this.audio, this.uiRoot, this.effects.lastShot(cls),
      { cls, union: r.sim.union?.id, spirit, zeal, awake, first, words }, this.opts.touch || this.usingTouch, this.options.shake);
  }

  /** 마왕을 쓰러뜨린 판은 결과를 저장한 다음 엔딩으로 이어진다. */
  private beginFinale(r: RunState): void {
    this.dropStowed(); this.endingT = 0;
    this.clearForCut();
    this.finale = new Finale(this.stage, this.world, this.party, this.data, this.audio, this.uiRoot,
      this.effects.lastShot(r.sim.union ? 'union' : r.stats.main), this.opts.touch || this.usingTouch, this.options.shake, this.lordScene);
    this.lordScene = undefined;
  }

  private finaleFrame(dt: number): void {
    const cut = this.finale!;
    if (this.resultPanel.isOpen) return;
    // 새 기록 창을 닫으면 까매지는 동안 성 앞 장면을 그대로 둔다
    if (cut instanceof Rebuff && this.bestLeave > 0) { this.blackout.update(dt); this.blackoutLayer.update(this.blackout); return; }
    // 컷씬을 꺼 두었으면 곧바로 끝으로 넘기고 결과만 알린다. 엔딩만은 그대로 보여 준다
    if (this.noScenes && !(cut instanceof Finale) && !cut.skip) {
      cut.skip = true;
      const words = cut instanceof Siege || cut instanceof Rebuff ? cut.words() : undefined;
      if (words) this.hud.cheer(words[0], words[1], false);
    }
    cut.update(dt);
    if (cut.won) this.endingT = cut.time;
    if (cut instanceof RoyalMarch) {
      this.blackout.update(dt);
      this.blackoutLayer.update(this.blackout);
    }
    if (cut instanceof Rebuff) {
      if (cut.time >= cut.seconds - FADE_OUT && !this.afterCut?.best) this.blackout.close();
      this.blackout.update(dt); this.blackoutLayer.update(this.blackout);
    }
    if (!cut.done) return;
    if (this.previewEnd && cut.skip && cut instanceof Siege) return;
    if (cut.won) {
      this.resultPanel.showEnding({ runs: this.progress.runs, playSeconds: this.playTime, touch: this.opts.touch || this.usingTouch },
        () => { this.pendingEndingClose = true; });
    } else {
      const next = this.afterCut;
      this.afterCut = null;
      this.input.resume();
      if (next?.best) { next.report(); return; }
      this.dropCut();
      if (next) next.report();
      else if ((cut instanceof Siege || cut instanceof RoyalMarch) && cut.skip) this.leaveResult('skip');
      else this.leaveResult(cut instanceof RoyalMarch ? 'arrive' : undefined);
    }
  }

  private get archerHired(): boolean { return (this.progress.levels.archer_unlock ?? 0) > 0; }
  /** 빨랫줄의 단추로 컷씬을 껐다 */
  private get noScenes(): boolean { return this.options.skipScenes && this.archerHired && !this.previewEnd; }
  private toggleScenes(): void {
    if (!this.archerHired || this.flow.mode !== 'yard') return;
    this.options.skipScenes = !this.options.skipScenes;
    this.applyOptions();
    this.audio.play('tap', .4);
  }

  private dropCut(): void { this.finale?.dispose(); this.finale = null; }

  /** [계속하기]: 마당으로(마왕성은 무너진 채로 남는다). 이후로는 엔딩 없이 계속 플레이한다. */
  private leaveEnding(): void {
    if (!this.flow.closeEnding()) return;
    this.finale?.dispose();
    this.finale = null;
    this.resultPanel.hide();
    this.endingT = -1;
    this.world.setCastleCollapse(1);
    this.run = null;
    this.beat.cancel();
    this.enterYardField();
    this.yardView();
    this.rig.snap();
  }

  // ---------- 스킬트리 ----------

  private openTree(): void {
    if (!this.flow.openTree()) return;
    this.saveCompanionGold();
    this.clearCompanionShots();
    this.showTree();
  }

  /** 트리 화면을 연다(모드는 이미 tree). 게임 입력은 닫힐 때까지 멈춘다. */
  private showTree(): void {
    this.goldRoll.snap();
    this.charge = this.zoom = 0;
    this.party.setCharge(0);
    this.input.suspend();
    this.input.releasePointer();
    if (!this.tree) {
      this.tree = new TreeScreen({
        parent: document.body, data: this.data, progress: this.progress,
        onBuy: id => {
          for (const cls of newlyHired(this.unlocked, unlockedClasses(this.progress, this.data))) this.reveals.push({ kind: 'hire', cls });
          const cls = CLASS_ORDER.find(c => this.data.balance.union.beasts[c] === id);
          if (cls && !this.reveals.some(q => q.kind === 'guardian' && q.cls === cls)) {
            this.reveals.push({ kind: 'guardian', cls });
          }
          this.save();
          this.refreshParty();
          this.audio.play(id.endsWith('_unlock') ? 'hire' : 'upgrade', .37);
          // 새 동료나 신수를 얻으면 곧바로 그 장면으로 넘어간다
          if (this.reveals.length) this.pendingTreeClose = true;
        },
        onTap: () => this.audio.play('tap', .36),
        settings: this.options, onSettings: () => this.applyOptions(), goldRate: () => this.goldRate.rates(), main: () => this.party.main,
        onClose: () => { this.pendingTreeClose = true; },
        onReset: () => this.resetSave(),
        onMenu: () => location.reload(),
      });
    }
    this.audio.play('tap');
    this.tree.open(this.progress);
    this.hud.update(buildHudView({
      mode: 'tree', bearing: this.viewBearing, progress: this.progress, stats: this.stats, unlocked: this.unlocked, charge: 0, run: null,
    }, this.data));
  }

  private closeTree(): void {
    this.tree?.close();
    this.flow.closeTree();
    this.refreshParty();
    if (this.reveals.length) {
      this.unlocks ??= new Unlocks(this.stage, this.world, this.party, this.audio, this.uiRoot);
      this.unlocks.start(this.reveals, openBeasts(this.progress, this.data), this.opts.touch || this.usingTouch, computeStats(this.progress, this.data).union.spiritLevels);
      this.reveals.length = 0;
    }
  }

  /** 저장 초기화(트리의 확인 창을 거친 뒤): 저장을 지우고 새 진행으로. 같은 Progress 객체를 고쳐 쓴다(트리가 그것을 본다). */
  private resetSave(): void {
    this.reveals.length = 0;
    resetProgress(this.kv);
    const fresh = newProgress();
    delete this.progress.population;
    delete this.progress.landmarkEvents;
    delete this.progress.cat;
    this.catGift = false;
    this.giantCat.gone();
    this.yardCat.reset();
    delete this.progress.miner;
    delete this.progress.bestGoldRate;
    this.takings.reset();
    this.yardDwarves.reset();
    this.handed.clear();
    this.promised = undefined;
    this.mined = 0;
    this.resetSlots.clear();
    this.goldRate.reset();
    this.blessings.clear();
    this.blessingFx.clear();
    this.buffBox.reset();
    this.frenzy.clear();
    this.boxView.clear();
    this.shrines.reset();
    this.frenzyFx.clear();
    this.endPriestVisit();
    this.priestCasting = 0;
    this.yardGrenades.reset();
    this.raidCombat.clearGrenades();
    delete this.progress.codexSeen;
    delete this.progress.codexRead;
    delete this.progress.codexOrder;
    this.sounds.forgetRelics();
    this.clearLock();
    Object.assign(this.progress, fresh);
    if (this.opts.fullTest) this.prepareFullTest();
    this.houseGoals = this.readHouseGoals();
    this.options.houseSkin = 'original';
    saveOptions(this.kv, this.options);
    void this.world.setHouseSkin('original');
    this.fog = loadFog('', this.data);
    this.siege.firstRoads();
    this.trail = new TrailReveal();
    this.fresh.clear();
    this.pick.clear();
    this.population = new Population(this.data, this.progress.population, this.progress.landmarksDone);
    this.view.population = this.population;
    this.view.life = this.life = new FieldLife(this.population, this.data.balance.cellSize);
    this.life.onTreasure = this.onTreasure;
    this.visitors = new YardVisitors(this.data, this.world.yardObstacles(COLUMN_TO), this.population, this.progress.population);
    this.view.setVisitors(this.visitors.guests);
    this.world.setRelics(ownedRelics(this.progress, this.data).map(r => r.id));
    this.companionSim = new CompanionSim(this.data);
    this.playTime = 0;
    this.stowed = [];
    this.companionRuns = [];
    this.yardTally.reset();
    this.raidHeld = false;
    this.world.setCastleCollapse(0);
    this.world.setHumanCollapse(0);
    this.world.veilDown = false;
    this.enterYardField();
  }

  /** 컷인·합동기 포즈·신수 연출 중의 누르기(마우스·터치·펜 무엇이든)를 건너뛰기로 기억한다. 이벤트를 막지 않으므로 Input은 그대로 받는다. */
  private readonly onCutTap = (e: PointerEvent): void => {
    if (this.worldMap.isOpen || (e.target instanceof Element && e.target.closest('.hud-map'))) return;
    this.rig.royalTime = Infinity;
    if (this.unlocks?.playing) this.unlocks.skip = true;
    if (this.finale && !this.resultPanel.isOpen) this.finale.skip = true;
    if (this.flow.mode === 'run' && (this.spectacle.cutting || this.beastFlight.skippable || this.cinema.struck || this.run?.sim.cat ||
      this.run?.dragonT !== undefined || this.run?.beeT !== undefined || this.run?.campT !== undefined)) this.cutTap = true;
  };

  private drawMap(): void {
    this.worldMap.update({
      seals: this.progress.sealSeen ? openBeasts(this.progress, this.data) : undefined,
      fog: this.fog, landmarksDone: this.progress.landmarksDone, wondersDone: this.progress.wondersDone, dragon: this.progress.dragon && dragonAt(this.progress.dragon, this.data),
      castleFallen: this.progress.castleFallen, castleMet: !!this.progress.landmarkEvents?.kingdom, demonLordDefeated: this.progress.demonLordDefeated,
      bestDistance: this.progress.bestDistance, aim: this.aim, roads: this.siege.roads,
    });
  }

  private toggleMap(): void {
    if (this.worldMap.isOpen) { this.closeMap(); return; }
    if (this.codex.isOpen) return;
    // 배치 화면은 이미 게임 입력을 잠갔다. 제목·결과·연출과는 지도를 겹치지 않는다.
    if (this.title || this.flow.mode === 'tree' || this.raid?.clock.phase === 'overview' || (this.input.isSuspended && !this.raidPlace.isOpen)) return;
    this.input.suspend();
    this.input.releasePointer();
    this.raidPlace.setPaused(true);
    this.doubleTap.clear();
    this.cutTap = false;
    if (this.flow.mode === 'yard') {
      this.flow.resetCharge();
      this.charge = this.zoom = 0;
      this.viewBearing = this.aim;
    }
    this.sounds.frame(0, 0, true);
    this.audio.setMapOpen(true);
    const r = this.raid;
    this.worldMap.density.canAim = this.flow.mode === 'yard';
    this.worldMap.open(r ? {
      phase: r.clock.phase, placeLeft: r.clock.placeLeft,
      house: r.sim.house, fence: r.sim.fence, nearest: r.info,
    } : undefined);
    this.drawMap();
  }

  /** 맞았지만 열리지 않은 상자는 흔들린다. */
  private shrineHit(e: SimEvent, monsters: readonly Monster[]): void {
    if (e.type !== 'hit') return;
    const m = monsters[e.monsterId];
    if (m?.type === 'chest' && m.id === e.monsterId) this.shrines.hit(m.key.slice(LANDMARK_PREFIX.length));
  }

  /** 중간보스·상자를 해냈다. 유물은 판이 끝나야 저장되지만 이름이 뜨는 지금 울린다. */
  private landmarkFound(def: LandmarkDef, gold: number): void {
    if (def.kind === 'chest') this.shrines.open(def.id);
    const relic = relicFrom('landmark', def.id, this.data);
    if (!relic) { this.hud.goldBurst(gold, this.landmarkLabel(def)); return; }
    this.hud.relicReveal(relic, gold, def.kind !== 'chest' ? undefined : def.hidden ? 'shrine' : 'bubble');
    this.sounds.relics([relic]);
  }

  /** 유물이 없는 이벤트 대상을 해냈을 때 뜨는 글 */
  private landmarkLabel(def: LandmarkDef): string {
    if (def.kind === 'portal') return tr('{0} sealed! Reinforcements stopped.', tr(def.name));
    return def.kind === 'chest' ? tr('{0} found!', tr(def.name)) : tr('{0} down!', tr(def.name));
  }

  /** 도감: 마당에서만 연다. 여는 동안 게임이 멈춘다. */
  private toggleCodex(): void {
    if (this.codex.isOpen) { this.closeCodex(); return; }
    if (this.title || this.flow.mode !== 'yard' || this.worldMap.isOpen || this.input.isSuspended) return;
    if (!ownedRelics(this.progress, this.data).length) return;      // 첫 유물을 얻어야 메뉴가 널린다
    this.pauseYard();
    this.codex.open(this.progress);
  }

  private pauseYard(): void {
    this.input.suspend();
    this.input.releasePointer();
    this.doubleTap.clear();
    this.flow.resetCharge();
    this.charge = this.zoom = 0;
    this.viewBearing = this.aim;
    this.sounds.frame(0, 0, true);
    this.audio.play('tap', .36);
  }

  private closeCodex(): void {
    if (!this.codex.isOpen) return;
    this.codex.close();
    this.save();
    this.input.resume();
    this.last = -1;
  }

  private closeMap(): void {
    if (!this.worldMap.isOpen) return;
    this.worldMap.close();
    this.audio.setMapOpen(false);
    this.raidPlace.setPaused(false);
    if (!this.raidPlace.isOpen) this.input.resume();
    this.last = -1;
  }

  /** 살아 있는 기술마다 지난 프레임 자리에서 지금 자리까지 지도 안개를 걷는다. */
  private revealTrail(ps: readonly Projectile[]): void {
    if (this.trail.update(this.fog, ps)) this.progress.fog = this.fog.encode();
  }

  /** 트리가 열린 동안 Tab으로도 닫는다(입력 재개는 다음 프레임). */
  private readonly onTreeKey = (e: KeyboardEvent): void => {
    if (this.flow.mode !== 'tree' || e.code !== 'Tab') return;
    e.preventDefault();
    if (e.repeat || this.pendingTreeClose) return;
    this.tree?.close();
    this.pendingTreeClose = true;
  };

  // ---------- 디버그(?debug=1 또는 개발 서버에서 window.__game) ----------

  debugMode(): GameMode { return this.flow.mode; }

  debugState(): DebugState {
    const r = this.run;
    return {
      mode: this.flow.mode, x: this.x, y: this.y, aim: this.aim, viewBearing: this.viewBearing, pitch: this.pitch,
      charging: this.flow.charging, charge: this.charge, zoom: this.zoom,
      runs: this.progress.runs, gold: this.progress.gold, best: this.progress.bestDistance,
      levels: { ...this.progress.levels }, unlocked: [...this.unlocked], main: this.unionLeader,
      companionShots: this.companionShots.length, resting: this.companionSim.resting, fresh: [...this.fresh],
      yardGuests: this.visitors.count,
      linger: r ? r.linger : null, stowed: this.stowed.map((x) => x.run.sim.leadDistance()),
      simTime: r ? r.sim.time : null, lead: r ? r.sim.leadDistance() : null, lane: r ? r.sim.projectiles[0]?.lane ?? 0 : null, kills: r ? r.kills : null,
      runGold: r ? r.gold : null, scale: r ? r.scale : null, finished: r ? r.sim.finished : null,
      frames: this.frames, steps: this.stepsTotal, maxStepsInFrame: this.maxStepsInFrame, maxFrameDt: this.maxFrameDt, maxRunScale: this.maxRunScale,
      heroAnchor: [this.rig.frameResult.anchorX, this.rig.frameResult.anchorY],
      weaponTips: this.party.members.filter((m) => this.party.weaponTip(m.cls, { wx: 0, wy: 0, h: 0 })).map((m) => m.cls),
      suspended: this.input.isSuspended, treeOpen: this.tree?.isOpen ?? false, resultOpen: this.resultPanel.isOpen,
      quiet: this.effects.quiet, brokenProps: this.world.brokenProps,
      tier: this.spectacle.tier, cutIn: this.spectacle.cutting, cutProgress: this.spectacle.cutIn.progress,
      beat: this.beat.phase, beatElapsed: this.beat.elapsed,
      heroNdc: this.heroNdc(),
      raidsCleared: this.progress.raidsCleared, raidPending: this.progress.raidPending, raidElapsed: this.progress.raidElapsed,
      cleanup: { classes: [...this.progress.cleanup.classes], remaining: this.progress.cleanup.remaining },
      demonLordDefeated: this.progress.demonLordDefeated,
      raid: this.raid ? {
        house: this.raid.sim.house, fence: this.raid.sim.fence, phase: this.raid.clock.phase, outcome: this.raid.sim.outcome, left: this.raid.info?.left ?? 0,
        nearest: this.raid.info?.distance ?? null, nearestBearing: this.raid.info?.bearing ?? null, time: this.raid.sim.time,
      } : null,
      panel: this.resultPanel.kind,
      playTime: this.playTime,
      endingTime: this.endingT >= 0 ? this.endingT : null,
      castleCollapse: this.world.castleCollapse, humanCollapse: this.world.humanCollapse, foe: this.raid?.sim.foe ?? null, wondersDone: [...this.progress.wondersDone],
      guide: this.guide.shown,
      union: {
        joined: [...this.pick.joined], ready: CLASS_ORDER.filter((c) => canJoin(this.progress, this.stats, c, this.unionLeader)),
        cooldowns: { ...this.progress.cooldowns }, run: r?.sim.union?.id ?? null, pose: r?.sim.union && this.spectacle.cutting ? this.spectacle.cutIn.total : null,
      },
    };
  }

  private heroNdc(): [number, number] {
    const b = this.data.balance;
    const ox = this.run ? this.run.launch.ox : this.x, oy = this.run ? this.run.launch.oy : this.y;
    const v = simToWorld(ox, oy, new THREE.Vector3(), b.camera.frame.chestHeight).add(this.stage.origin.position);
    this.stage.camera.updateMatrixWorld();
    v.project(this.stage.camera);
    return [v.x, v.y];
  }

  debugPos(wx: number, wy: number): void {
    const p = clampHero(wx, wy, this.data.balance);
    this.x = p.wx;
    this.y = p.wy;
  }

  debugBearing(b: number): void {
    this.aim = this.viewBearing = normBearing(b);
  }

  /** 부른 동료가 다 모였는가. */
  debugGathered(): boolean { return this.party.gathered; }

  /** 판 사이의 검은 화면이 아직 어두우면 true. */
  debugDark(): boolean { return this.blackout.dark > 0.5; }

  /** 세로 조준(라디안, 위 +; balance camera 한계로 자른다). */
  debugPitch(p: number): void {
    this.pitch = clampPitch(p, this.data.balance.camera);
  }

  /** 마당에서 지금 자리에서 bearing·ratio·세로 조준 pitch로 바로 발사(흔들림 없음, 수평 보정은 실제 발사와 같다). */
  debugFire(bearing: number, ratio: number, pitch = 0, atDragon?: boolean): boolean {
    if (this.flow.mode !== 'yard') return false;
    this.aim = normBearing(bearing);
    if (this.stats.main === 'priest' && !this.pick.joined.length) {
      this.priestShot(this.aim, ratio, false);
      return true;
    }
    this.pitch = clampPitch(pitch, this.data.balance.camera);
    const fired = 0;      // 실제 발사와 같은 수평 보정
    this.startRun({ ox: this.x, oy: this.y, bearing: this.aim, chargeRatio: Math.min(1, Math.max(0, ratio)), pitch: fired }, atDragon);
    return true;
  }

  /** 연출 단계를 고정한다(0..4, null이면 진행에서 다시). */
  debugSpectacleTier(tier: number | null): void {
    this.debugTier = tier;
    this.refreshTier();
  }

  /** 컷인 진행이 p(0..1)에 이르면 거기서 멈춰 둔다(스크린샷용, 음수면 끔). */
  debugHoldCutIn(p: number): void {
    this.spectacle.debugHoldCut(p);
  }

  /** 스크린샷: 판 처치가 kills 이상일 때 반지름 radius 이상 몬스터를 처치하면 frames 프레임 그린 뒤 window.__shotFreeze를 켠다. */
  debugFreezeOnKill(radius: number, frames: number, kills = 1): void {
    this.freezeOnKill = { radius, frames: Math.max(0, Math.floor(frames)), kills };
    this.freezeCountdown = -1;
  }

  /** 스크린샷: 차지 중 차지 비율을 ratio에 붙잡는다(null이면 풀기). 누르기·떼기 입력은 실제 입력 그대로. */
  debugHoldCharge(ratio: number | null): void {
    this.flow.pinCharge(ratio === null ? null : Math.min(1, Math.max(0, ratio)) * this.stats.chargeTime);
  }

  /** 스크린샷: 프레임 dt를 seconds로 고정한다(null이면 실제 경과). 0.25초 상한 안에서만. */
  debugFrameDt(seconds: number | null): void {
    this.debugDt = seconds === null || !Number.isFinite(seconds) ? null : Math.min(MAX_FRAME_DT, Math.max(0, seconds));
  }

  /** 스크린샷: 판의 발사 박자가 phase에(공격 박자면 after초가 흐른 뒤) 이르면 그 프레임을 그리고 window.__shotFreeze를 켠다. */
  debugFreezeAtBeat(phase: BeatPhase, after = 0): void {
    this.freezeAtBeat = { phase, after };
  }

  /** 진행 상태 일부를 바꾸고 저장한다(습격 시나리오: 최고 거리·습격 대기·정리 남은 초). */
  debugProgress(patch: { runs?: number; bestDistance?: number; raidPending?: boolean; raidsCleared?: number; foePending?: FoeId; dragon?: DragonFlight; cleanupRemaining?: number; cooldowns?: Partial<Record<ClassId, number>>; unionSeen?: boolean; raidSeen?: boolean; raidRest?: number; raidElapsed?: number; levels?: Record<string, number> }): void {
    const p = this.progress;
    if (patch.levels !== undefined) { Object.assign(p.levels, patch.levels); this.refreshParty(); }
    if (patch.cooldowns !== undefined) p.cooldowns = { ...p.cooldowns, ...patch.cooldowns };
    if (patch.unionSeen !== undefined) p.unionSeen = patch.unionSeen;
    if (patch.raidSeen !== undefined) p.raidSeen = patch.raidSeen;
    if (patch.raidRest !== undefined) p.raidRest = patch.raidRest;
    if (patch.raidElapsed !== undefined) p.raidElapsed = patch.raidElapsed;
    if (patch.runs !== undefined) p.runs = patch.runs;
    if (patch.bestDistance !== undefined) p.bestDistance = patch.bestDistance;
    if (patch.raidPending !== undefined) p.raidPending = patch.raidPending;
    if (patch.foePending !== undefined) p.foePending = patch.foePending;
    if (patch.dragon !== undefined) p.dragon = { ...patch.dragon };
    if (patch.raidsCleared !== undefined) p.raidsCleared = patch.raidsCleared;
    if (patch.cleanupRemaining !== undefined && p.cleanup.remaining > 0) p.cleanup.remaining = Math.max(0.01, patch.cleanupRemaining);
    this.save();
  }

  /** 스크린샷: 합동기 컷인이 pose(0..1)만큼 흐르면, 또는 합동기가 터지고 blast 프레임 뒤, 신수가 튀어나온 지 beast초에 window.__shotFreeze를 켠다. */
  debugFreezeUnion(at: { pose: number } | { blast: number } | { beast: number } | null): void {
    this.freezeUnion = at;
  }

  /** 스크린샷: 엔딩이 seconds초 흐르면 그 프레임을 그리고 window.__shotFreeze를 켠다. */
  debugFreezeAtEnding(seconds: number): void {
    this.freezeAtEnding = Number.isFinite(seconds) ? Math.max(0, seconds) : null;
  }

  /** 자동 발사를 끈다/되살린다(스크린샷: 노드를 다 산 파티가 마당에서 저절로 쏘지 않게). */
  debugAutoFire(on: boolean): void {
    this.debugNoAutoFire = !on;
  }

  /** 습격 sim 배속(느린 스크린샷 환경에서 몬스터가 다가오는 시간을 줄인다, 1이 실제). */
  debugRaidSpeed(scale: number): void {
    this.raidScale = Number.isFinite(scale) && scale > 0 ? Math.min(8, scale) : 1;
  }

  /** 다음 습격들의 마릿수를 바꾼다(스크린샷 도구 전용). null이면 실제 마릿수. 전체 체력·누수 한도는 비례해 같다. */
  debugRaidCount(n: number | null): void {
    this.debugCount = n !== null && Number.isInteger(n) && n > 0 ? n : null;
  }

  /** 주인공을 바꾼다(고용하지 않았거나 정리 중이면 false). */
  debugMain(cls: ClassId): boolean { return this.applyMain(cls); }

  private prepareFullTest(): void {
    const p = this.progress;
    for (const node of this.data.nodes) p.levels[node.id] = node.maxLevel;
    for (const c of CLASS_ORDER) p.cooldowns[c] = 0;
    p.cleanup = { classes: [], remaining: 0 };
    p.autoFireOff = true; // 첫 합동기를 고르는 동안 자동 발사하지 않는다.
  }

  debugGold(n: number): void {
    this.progress.gold += n;
    this.save();
    this.tree?.refresh();
  }

  /** 살 수 있는 노드를 더 살 수 없을 때까지 산다. */
  debugBuyAll(): number {
    let bought = 0;
    for (let again = true; again;) {
      again = false;
      for (const n of this.data.nodes) if (buyNode(this.progress, n.id, this.data)) { bought++; again = true; }
    }
    this.save();
    this.refreshParty();
    this.tree?.refresh();
    return bought;
  }
}
