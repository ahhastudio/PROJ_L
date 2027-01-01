export type ClassId = 'sword' | 'archer' | 'mage' | 'priest';
export type SpiritLevels = Partial<Record<ClassId, number>>;
export const CLASS_ORDER: ClassId[] = ['sword', 'archer', 'mage', 'priest'];
/** 습격 전에 놓는 집안 물건 */
export type ItemId = 'pillow' | 'clock' | 'fan' | 'sofa' | 'sprinkler';
export const ITEM_ORDER: ItemId[] = ['pillow', 'clock', 'fan', 'sofa', 'sprinkler'];
/** 습격 자리를 차지하는 것의 이름: 영웅(직업 이름) 또는 물건 복사본(`pillow`, `pillow:1` …). sim/instances.ts 참고. */
export type Placeable = string;

/** 버프 상자가 올리는 배율. */
export interface Boost { power: number; range: number; speed: number }
/**
 * 버프 상자: 첫 상자 first초, 연 뒤 every초마다. flight초 동안 집에서 from m·높이 height m에서 land[0]~land[1] m로 내려온다(보는 쪽 ±spreadDeg도).
 * 효과는 time초. 공중에서 맞히면 sky, 땅에서 열면 ground 배율.
 */
export interface BuffBoxRules {
  first: number; every: number; flight: number; from: number; height: number; land: [number, number]; spreadDeg: number;
  time: number; ground: Boost; sky: Boost;
}
/** 누르고 있으면 이어 쏘는 공격(검사·궁수·법사·성직자 순). settle: 덜 쏘고 쉬면 저절로 채우기까지, ratio: 한 발에 실리는 모은 정도, most: 함께 날아다니는 수 */
export interface RapidTuning { gap: number[]; magazine: number[]; reload: number[]; settle: number; ratio: number; most: number }
/** 큰 습격: 자명종의 고블린이 집에 닿으면 seconds초 동안 열린 길 모두에서 평소보다 most배까지 한꺼번에, rate배 빠르게 덤비고 행렬도 column배로 길어진다. */
export interface HordeTuning { on: boolean; seconds: number; most: number; rate: number; column: number }
/** 집 앞에 모이는 마물. first: 무리에서 이탈해 openingFrom m 밖을 어슬렁거리는 고블린 수. near m 안에 crowd마리가 찰 때까지 gap[0]초에 한 마리꼴로 서둘러 온다. */
export interface VisitorTuning {
  horde: HordeTuning;
  first: number; openingFrom: number; reach: number; near: number; crowd: number; press: number;
  gap: [number, number]; run: [number, number]; walk: [number, number]; delay: number;
  /** 목말 탑, 늑대 기수, 자꾸 구르는 고블린의 몫 */
  tower: number; riders: number; clumsy: number;
  /** 개척한 길마다 보내는 무리의 간격(초), 수, 구역별 포탑 내구도와 울타리·집 공격력 */
  wave: { every: number; size: number; armor: Record<string, number>; damage: Record<string, number> };
  /** 집을 때리는 마물. most·others·limit는 용사 수(1..4)마다 */
  /** home.ramp: 길이 열린 뒤 적이 다 몰려올 때까지 조금씩 느는 시간(초) */
  home: { ramp: number; every: number; most: number[]; others: number[]; limit: number[]; column: number[]; rail: number; rebuild: number;
    hold: number; mend: number; grace: number; /** 집이 맞는데도 이만큼(초) 손대지 않으면 자리 없는 마물이 춤추며 논다 */ ignored: number; dwarves: number; tidy: number; turret: number };
}

export interface Balance {
  buffBox: BuffBoxRules;
  /** clearGold(실험): 구역 보너스에 쓸 골드 배율. 없으면 field.gold를 따른다. */
  regions: { levels: Record<string, number>; clearBonus: number; rampTo: number; clearGold?: number };
  /** doubleTapSeconds: 직업 칸을 두 번 눌렀다고 보는 간격(초) */
  input: { doubleTapSeconds: number; rapid: RapidTuning };
  /** 동료의 자동 공격: interval초마다 한 번, 수익 계수 rate */
  /** restAfter: 플레이어가 이만큼(초) 가만히 있으면 동료도 일을 멈추고 논다 */
  /** loafAfter: 부려 먹기를 찍었으면 주인공은 이만큼(초) 만에 먼저 논다 */
  /** 날아가는 기술 꺾기: 발사선에서 좌우로 벗어날 수 있는 한계 limit(m), 앞으로 1m 갈 때 옆으로 slope m(배속 s에서는 s^ease로 나눈다) */
  steer: { limit: number; slope: number; ease: number };
  idle: { interval: number; rate: number; restAfter: number; loafAfter: number };
  roadLength: number; roadHalf: number;
  minChargeMult: number; /** 완충 발사의 위력 배율 */ fullChargeBonus?: number; launchGap: number; simHz: number; maxRunSimSeconds: number;
  baseHp: number; baseGold: number; hpGrowthPerMeter: number; goldExponent: number;
  nodePricing: { threshold: number; exponent: number; maxSurcharge: number; bands?: [number, number][] };
  bestBonusPerMeter: number; cleanupSeconds: number;
  /** 혼자 집을 치우는 시간(초)과 한 번 클릭할 때 줄어드는 시간 */
  soloCleanup?: number; soloSweep?: number;
  visitors: VisitorTuning;
  cellSize: number; corridorHalf: number; swayAngleScale: number;
  /**
   * 기술 탄도: 발사 높이(m), 이보다 높으면 하늘로 날아가 끝(m), 기술의 세로 반폭(m, 몬스터 키에 더해 닿음을 본다),
   * 받아들이는 높낮이의 최대 크기(도)
   */
  shot: { launchHeight: number; ceiling: number; halfHeight: number; maxPitchDeg: number };
  /** hp는 들판 체력 배율, gold는 구역 돌파 보너스의 기본 배율이다. 일반 처치 골드는 종별로 고정한다. */
  field: { hp: number; gold: number; goldNear?: { mult: number; to: number } };
  packMin: number; packMax: number; packSpread: number; safeRadius: number;
  yardRadius: number; houseRadius: number;
  // 세로 화각(도): 마당 기본 / 차지 최대 확대, 회전(라디안/초: 방향키·가장자리), 걷기(m/s),
  // 세로 조준(카메라이자 발사 높낮이): 위·아래 한계(도), 세로 감도(가로 1px당 회전에 대한 배율),
  // 수평 보정 띠(도): 조준이 아래 levelDownDeg ~ 위 levelUpDeg 안이면 정확히 수평으로 나간다
  camera: {
    fovYard: number; fovZoomed: number; turnSpeed: number; walkSpeed: number; runSpeed: number;
    pitchUpDeg: number; pitchDownDeg: number; pitchScale: number; levelUpDeg: number; levelDownDeg: number;
    /** 화면만: 마당 숄더뷰 구도(용사 가슴의 화면 자리 NDC, 깊이, 차지 확대 때 물러나는 정도). src/yard-frame.ts가 읽는다. */
    frame: {
      anchorX: number; anchorY: number; chestHeight: number; depth: number; dolly: number; minDepth: number; minEyeHeight: number;
      pitchSink: number; phone: { minAspect: number; anchorX: number; anchorY: number };
      zoomCenter: number; bound: { radius: number; minScale: number; spread: number };
    };
  };
  fastForward: { rampSeconds: number; maxScale: number; slowAfterSeconds: number; slowBoost: number };
  /**
   * warnSeconds: '습격!' 경고(실제 초, 그동안 몬스터는 서 있다), lingerSeconds: 결과가 난 뒤 결과 패널까지(실제 초).
   * 화면만: camera 주인공 뒤 back·위 up(m)에서 앞 look(m) 땅을 내려다본다, breachFlash·breachShake 들이닥칠 때 번쩍임·흔들림
   */
  /**
   * 습격(대물량): count 마릿수, budget 이 몇 마리 몫의 체력·골드를 나눠 갖나, streams 대표 방위 수, frontHalf 습격 전선의 반폭(라디안), leakShare 마당에
   * 닿아도 되는 몫, knock 폭발에 밀리는 빠르기(m/s), interval 방어 성공 횟수에 따른 간격(초), companion* 동료 발사, slow* 성직자 자리 둘레
   */
  /** 거인의 대검이 올리는 공격력 배율, 드워프 굴을 다 깎았을 때의 보석이 부순 돈의 몇 할인가 */
  relicPower: number; gemShare: number;
  /** 화가 나서 쳐들어오는 무리 */
  foes: Record<FoeId, FoeDef>;
  /** 깨어난 용. seconds: 집까지 날아오는 초, hover: 집 앞에서 멈추는 거리(m), radius: 맞는 반지름(가까이, 둥지에서) */
  /** ally: 마당 동료의 공격이 날아오는 용에게 주는 피해의 몫. toughness: 아무리 센 공격도 한 번에 전체 체력의 1/toughness까지만 깎는다 */
  dragon: { seconds: number; hover: number; radius: [number, number]; /** 자는 용은 한가운데보다 이만큼(m) 앞에서 맞는다 */ front: number; ally: number; toughness: number };
  /** enabled: 습격 모드를 쓰나. 끄면 습격 스킬은 마당에서 듣는다(yard-skills.ts) */
  raid: { enabled: boolean; interval: { baseSeconds: number; growAfter: number; stepSeconds: number; maxSeconds: number };
    /** 습격 예고: 글자가 뜨는 남은 초, 빨갛게 커지는 남은 초 */
    notice: { soon: number; now: number };
    /** 습격이 끝난 뒤 알람을 다시 당길 수 있을 때까지(초) */
    rest: number;
    /** 검기 한 번이 습격을 당기는 시간(초) */
    pull: number;
          difficulty: { gateIndex: number; count: number; budget: number; hpFactor: number; streams: number; leakShare?: number }[];
          startMin: number; startMax: number; walkSpeed: number; spread: number;
          rewardMult: number; frontHalf: number; leakShare: number; fenceSeconds: number; knock: number; unionSpeed: number;
          hpGrowth: number; hpFactorCap: number; countGrowth: number; countCap: number;
          placeSeconds: number; placeGap: number; companionInterval: number; companionPower: number; companionRange: Record<ClassId, number>;
          /** 동료의 조준: near(m) 안은 어느 쪽이든, 그 밖은 바라보는 쪽 ±half(라디안)만 쏜다. 부채꼴 안의 적을 쏘면 power배. */
          aim: { near: number; half: number; power: number };
          slowRadius: number; slowFactor: number;
          /** 성직자의 유탄. power: 가장 센 동료의 한 발에 곱한다, slowSeconds: 맞고 느린 시간 */
          grenade?: { interval: number; minRange: number; speed: number; radius: number; power: number; slowSeconds: number };
          slots: [number, number][];
          items: {
            /** 곡사포: minRange(m) 안은 쏘지 않는다, speed는 수평 속도(m/s) */
            pillow: { interval: number; range: number; minRange: number; speed: number; radius: number; share: number; shareLevel: number };
            clock: { trigger: number; delay: number; radius: number; share: number; shareLevel: number; rest: number };
            /** 게틀링: 바라보는 쪽 ±half 안의 가장 가까운 적을 interval초마다 쏜다. 탄은 width(m) 폭의 직선으로 1+관통 마리를 맞힌다 */
            fan: { interval: number; range: number; rangeLevel: number; half: number; width: number; share: number; shareLevel: number };
            /** 소파: 막는 칸 수(레벨마다 cellsLevel칸씩, 내림), 집에서 떨어져야 하는 거리(m) */
            sofa: { cells: number; cellsLevel: number; minHouse: number };
            /** 스프링클러: 둘레(m, 레벨마다 radiusLevel), 둘레 안 걷는 속도 배율(레벨마다 slowLevel씩 더 느리게), 벗어난 뒤에도 느린 초 */
            sprinkler: { radius: number; radiusLevel: number; slow: number; slowLevel: number; linger: number };
          };
          warnSeconds: number; lingerSeconds: number; camera: { /** 초점에서 뒤로 떨어진 거리 */ eye: number; up: number; look: number }; breachFlash: number; breachShake: number };
  /**
   * 화면만: 마왕성이 무너지는 시간, 엔딩 패널이 뜨기까지(실제 초), 무너지는 동안의 흔들림(1초당),
   * 고정 시점 — 초점은 마왕성 앞 focusBack(m), 눈은 그 초점 기준 화면 좌표 eye [x, y, z](m), 시선은 마왕성 자리 높이 lookHeight(m)
   */
  /**
   * 합동기: 함께 쏜 동료의 쿨타임 cooldown(초, × union.cooldownMult). powerMult·halfWidth(m)·blastRadius(m)는 [2인, 3인, 4인] 기본값
   * (조합별 칸 unions.json이 덮어쓸 수 있다). 힘 = 참여자 힘의 합 × powerMult × union.power × 차지 배율, 힘 소모 계수 cost(1 미만),
   * 끝난 자리에서 반경 blastRadius·피해 = 처음 힘 × blastPower의 폭발.
   */
  /** beasts: 첫 포인트에 정령이 태어나고 최대 레벨에 신수가 각성하는 노드 */
  union: { beasts: Record<ClassId, string>; cooldown: number; powerMult: number[]; halfWidth: number[]; cost: number; blastRadius: number[]; blastPower: number };
  ending: { collapseSeconds: number; panelDelay: number; shake: number; focusBack: number; eye: number[]; lookHeight: number };
  /** 화면 연출만(규칙과 무관): 진행 단계 문턱, 흔들림·번쩍임 배율, 층별 해금 단계와 세기. src/spectacle.ts가 읽는다. */
  spectacle: SpectacleTuning;
}
/** 단계별 배열은 길이 5(단계 0..4). 초 단위는 실제 시간. */
export interface SpectacleTuning {
  /** 단계 0..4가 되는 산 노드 레벨 합(오름차순, 첫 값 0) */
  tierLevels: number[];
  /** 화면 흔들림 배율(편의 설정: 0이면 끔) */
  shake: number;
  /** 번쩍임 세기 배율(편의 설정) */
  flash: number;
  /** 직업 색(#rrggbb) */
  colors: Record<ClassId, string>;
  /** 차지 연출 층이 켜지는 단계 */
  unlocks: { edge: number; aura: number; dust: number; cracks: number; shake: number; focus: number; sky: number; lightning: number };
  charge: { glow: number[]; readySeconds: number; shakeMax: number; pushIn: number; lightningFrom: number };
  cutIn: {
    baseSeconds: number; duoSeconds: number; maxSeconds: number; sliverSeconds: number;
    slideSeconds: number; snapSeconds: number; skipAfter: number; stagger: number;
  };
  /** seconds·bossSeconds는 단계별. runBudget: 한 판에서 멈춤으로 쓰는 실제 시간의 상한(초) */
  hitStop: {
    bigRadius: number; seconds: number[]; bossSeconds: number[]; maxSingle: number; budget: number;
    refillPerSecond: number; runBudget: number; slow: number;
  };
  chain: { windowSeconds: number; full: number };
  /** 합동기(실제 초): igniteSeconds 컷인 전 발동 장면, 명중 순간 freezeSeconds 멎고 slowSeconds 동안 slowRate배, lingerSeconds 폭발을 보여 주는 시간 */
  union: { igniteSeconds: number; freezeSeconds: number; slowSeconds: number; slowRate: number; lingerSeconds: number };
  /** 발사 박자(실제 초): 발사(컷인이 있으면 그 뒤)부터 추적 카메라가 떠나기까지 마당 카메라가 용사들을 붙잡는 시간(단계별),
   *  그리고 파티가 차례로 공격 동작을 하는 간격 */
  beat: { seconds: number[]; stagger: number };
  /** 속도감은 speedBase(기본 비행 속도)에서 speedHigh(빨리 감기)까지 로그로 세진다 */
  flight: { speedBase: number; speedHigh: number; lines: number[]; fovWide: number[]; fovKick: number[]; kickDecay: number; shake: number };
  /** 모두 단계별(단계 0은 기본 파편·숫자만: scale 1, 나머지 0. groundShake는 원래 있던 땅 박힘 흔들림) */
  destruction: {
    scale: number[]; ring: number[]; blob: number[]; dust: number[]; flash: number[]; shake: number[];
    groundShake: number[]; chain: number[]; flashSeconds: number;
  };
}
export interface ZoneDef { id: string; name: string; from: number; to: number; density: number; types: string[]; }
export type WonderId = 'tree' | 'dwarf' | 'dragon' | 'bones';
/** 세상의 큰 볼거리(sim 세계 좌표 m). type은 monsters의 종류. */
export interface WonderDef { id: WonderId; type: string; x: number; y: number; }
/** 건드리면 쳐들어오는 무리: 왕국 기사단(knights), 모든 기사단, 깨어난 용, 해골 대군 */
export type FoeId = 'knights' | 'allKnights' | 'dragon' | 'bones';
/** type·count 떼의 종류와 마릿수, hp: 거리 r(m)에 사는 그 종류 체력의 몇 배, from: 온 곳(세계 좌표), boss: 우두머리(hp는 그 종류 체력의 몇 배) */
export interface FoeDef {
  type: string; count: number; streams: number; hp: number; from: number[]; r: number;
  /** 총 체력·보상의 몫(없으면 count). 마릿수를 줄여도 무리 전체의 힘은 그대로 둔다. */
  budget?: number;
  boss?: { type: string; hp: number; radius: number; height: number };
}
export interface ZonesData { zones: ZoneDef[]; gatekeepers: number[]; /** 마왕성을 덮은 결계의 앞면: 정북으로 이만큼 */ barrierAt: number; demonLordAt: number; /** 인간 성: 정남으로 이만큼 */ humanCastleAt: number; }
/** height: 키(m). 기술은 그 높이가 0..height(+기술 세로 반폭) 안일 때만 닿는다. 길을 막는 것(blocksRoad: 결계 고리·마왕령 결계)은 높이와 상관없이 막는다. */
export interface MonsterDef { name: string; hpMult: number; /** 울타리와 집을 때리는 힘(1초에, 기본 1) */ attack?: number; /** 처치 골드(정수, 거리와 무관) */ gold: number; radius: number; height: number; demonic: boolean; blocksRoad: boolean; }
export interface ClassesData {
  common: { chargeTime: number; sway: number; flightSpeed: number; goldMult: number };
  sword: { power: number; halfWidth: number; keep: number };
  archer: { power: number; halfWidth: number; pierceKeep: number };
  /** cost: 쓰러뜨린 몬스터 체력의 몇 배만큼 힘을 잃나(클수록 관통이 약하다) */
  mage: { power: number; halfWidth: number; radius: number; cost: number };
  /** 성직자는 몬스터를 치지 않고 동료를 축복한다. power·halfWidth는 합동기·연출 자리 맞춤용(노드로 자라지 않는다). */
  priest: PriestStats & { bless: BlessStats };
}
export interface PriestStats {
  power: number; halfWidth: number;
  /** 습격 전용: 느림 구역 반지름 배율·속도 배율(1이 기본), 구역 안 적이 더 받는 피해 비율 */
  raidSlowRadius?: number; raidSlowFactor?: number; raidJudgment?: number;
}
/**
 * 성직자의 축복: 받은 영웅의 공격력 ×power, 공격 속도 ×speed(차지·자동 발사·동료 공격 간격을 나눈다), 범위 ×range(폭·폭발 반경).
 * time: 지속(초), every: 동료일 때 주인공에게 와서 축복하는 간격(초), share: 다른 영웅에게도 이 비율만큼 나눠 준다(0~1).
 */
export interface BlessStats { power: number; speed: number; range: number; time: number; every: number; share: number }
export interface Effect { stat: string; op: 'add' | 'mul' | 'set'; value: number; }
export type Branch = ClassId | 'combo' | 'common' | 'lazy' | 'house' | 'item';
export interface NodeDef {
  id: string; name: string; desc: string; branch: Branch; pos: [number, number];
  /** 선행 조건과 별개로 첫 습격을 치러야 열린다. */
  afterRaid?: boolean;
  requires: string[];          // 이 중 하나라도 레벨 1 이상이면 충족. 빈 배열이면 선행 기술 없음
  /** 첫 레벨부터 순서대로 적용할 고정 가격. 이후에는 원래 레벨의 가격 공식을 따른다. */
  earlyCosts?: number[];
  maxLevel: number; baseCost: number; costGrowth: number; effects: Effect[];
}
/** 방위 구역. fromDeg~toDeg(도, 정북 0, 시계 방향). fromDeg는 포함, toDeg는 다음 구역 몫. */
export interface SectorDef {
  id: string; name: string; fromDeg: number; toDeg: number; theme: string;
  densityMult: number; hpMult: number; goldMult: number;
}
/** 정해진 위치의 이벤트 대상(중간보스·보물상자). */
export interface LandmarkDef {
  id: string; kind: 'miniboss' | 'chest' | 'portal'; name: string;
  bearingDeg: number; r: number; hpMult: number; /** 처치 골드(정수) */ gold: number;
  /** 숨은 상자: 지도·미니맵·빛기둥에 나오지 않는다 */
  hidden?: boolean;
}
export type RelicRarity = 'common' | 'rare' | 'epic' | 'legendary';
/** 도감 유물. 얻는 곳(source)을 해내면 저절로 갖고, 효과는 노드처럼 능력치에 붙는다. */
/** 습격 맵(손으로 그린 미로). 좌표는 [x, d] m: x는 습격 방향의 오른쪽, d는 집에서 적 쪽. 길·빈터 밖은 모두 벽이다. */
export interface RaidMapDef {
  id: string;
  theme: 'default' | 'autumn' | 'kingdom' | 'snow';
  /** 기사단 습격 전용 */
  knights?: boolean;
  paths: { pts: [number, number][]; w: number }[];
  clearings?: { x: number; d: number; r: number }[];
  /** 빈 땅 안에 선 기둥·섬(가로 w, 세로 h m, round면 타원). 길과 공터가 연 땅을 다시 막는다. 마당과 먼 쪽 웅덩이는 막지 않는다. */
  blocks?: { x: number; d: number; w: number; h: number; round?: boolean }[];
  /** 걸을 수 없고 사격은 지나간다. 길이 건너면 다리가 된다. */
  water?: { pts: [number, number][]; w: number }[];
  /** 걸을 수 있는 빙판 */
  ice?: { x: number; d: number; rx: number; rd: number }[];
  /** 먼 쪽 웅덩이로 이어지는 길(paths 번호) */
  entrances: number[];
}

/** 습격 배치: 맵 좌표 [x, d](m). 좌우 뒤집기와 상관없이 같은 맵이면 같은 길목이다. */
/** 놓인 것마다 맵 좌표 [x, d] 또는 [x, d, 바라보는 방위] */
export type RaidLayout = Record<string, [number, number] | [number, number, number]>;

export interface RelicDef {
  id: string; name: string; rarity: RelicRarity; file: string;
  source: { kind: 'landmark' | 'wonder' | 'castle'; id: string };
  desc: string; hint: string; lore?: string;
  effects: NodeDef['effects'];
}
export interface GameData {
  balance: Balance; zones: ZonesData; monsters: Record<string, MonsterDef>; classes: ClassesData; nodes: NodeDef[];
  sectors: SectorDef[]; landmarks: LandmarkDef[]; unions: UnionDef[]; wonders: WonderDef[]; relics: RelicDef[]; raidMaps: RaidMapDef[];
}
/** 조합별 합동기 칸. 값이 없으면 인원수 기본값(balance.union)을 쓴다. */
export interface UnionDef {
  id: string; members: ClassId[]; name: string;
  powerMult?: number; halfWidth?: number; blastRadius?: number;
  move: UnionMove;
}
/** 합동기의 특색. */
export interface UnionMove {
  /** 벨 때 잃는 힘의 몫(없으면 balance.union.cost) */
  cost?: number;
  /** 나는 빠르기 배율 */
  speed?: number;
  /** 악마속성에게 주는 피해 배율 */
  demon?: number;
  /** 하나 쓰러뜨릴 때마다 처음 힘·폭·폭발이 perKill만큼 커진다(max까지) */
  grow?: { perKill: number; max: number };
  /**
   * every m 나아갈 때마다 반경 radius, 피해 = 처음 힘 × power로 터진다. spread: 좌우 ±spread m에 count번 흩어진다.
   * seek: 그 거리 안의 가까운 몬스터 count마리를 찾아 그 자리에서 터진다.
   */
  pulse?: { every: number; radius: number; power: number; count?: number; spread?: number; seek?: number };
}
/** 기본값까지 채운 합동기 하나. members는 CLASS_ORDER 순서. */
export interface UnionSpec {
  id: string; name: string; members: ClassId[];
  powerMult: number; halfWidth: number; blastRadius: number;
  move?: UnionMove;
}

export interface PartyStats {
  /** 연사 간격의 배율, 더 쏘는 횟수, 채우는 시간의 배율, 누르고 있으면 이어 쏘는가, 짧은 한 발이 맞히는 수 */
  rapidGap?: number; magazine?: number; reload?: number; holdFire?: boolean; tapHits?: number;
  /** 플레이어가 가만히 있어도 동료가 더 일하는 시간(초) */
  overtime?: number;
  /** 연속공격: 동시에 날릴 수 있는 공격 수 */
  barrage?: number;
  active: ClassId[];           // CLASS_ORDER 순서, 정리 중인 직업 제외
  main: ClassId;               // 판에서 기술을 쏘는 주인공(늘 active 안의 하나, active가 비었으면 검사)
  chargeTime: number; sway: number; flightSpeed: number; goldMult: number; autoFire: boolean;
  /** 자동 발사 간격(초): 마당에서 가만히 있을 때 이만큼마다 쏜다 */
  autoFireDelay?: number;
  /** 동료 공격(성직자 축복 포함)과 자동 발사의 차지 비율(0.7~1). 없으면 0.7. */
  autoCharge?: number;
  /** 마당에서 동료가 공격하는 간격(초). 없으면 balance.idle.interval. 성직자는 bless.every를 따른다. */
  allyInterval?: number;
  /** 빈 곳을 계속 쏘면 가장 큰 고블린 무리 쪽으로 자동 조준한다. */
  autoAim?: boolean;
  /** ease: 넓어진 만큼 보통 몬스터 하나에 힘을 덜 쓴다(1 = 그대로) */
  sword: { power: number; halfWidth: number; keep: number; ease?: number;
    center?: number; distance?: number; expand?: number; draw?: number; crush?: number; pressure?: number;
    /** 습격 전용: 동료 검사의 묵직한 휘두름(5번째마다) 위력 증가 비율, 베인 적을 밀어내는 거리(m) */
    raidSwing?: number; raidShove?: number };
  archer: { power: number; halfWidth: number; pierceKeep: number; ease?: number;
    crit?: number; draw?: number; crush?: number;
    /** 습격 전용: 벽 반사 횟수, 사거리 배율(없으면 1) */
    raidBounce?: number; raidRange?: number };
  mage: { power: number; halfWidth: number; radius: number; cost: number;
    chain?: number; rim?: number; split?: number; fragments?: number; burn?: number;
    /** 습격 전용: 불타는 땅 지속(초), 들불이 번지는 거리(m) */
    raidScorch?: number; raidWildfire?: number };
  priest: PriestStats;
  /** 없으면 축복이 없는 것(성직자 미고용 테스트 등) */
  bless?: BlessStats;
  /** 축복받은 영웅의 공격 속도 배율(동료 공격 간격을 나눈다). 없으면 1. */
  haste?: Partial<Record<ClassId, number>>;
  /** 지금 축복받은 영웅과 세기(수동 완충 시 2). */
  blessed?: Partial<Record<ClassId, number>>;
  /**
   * spirits는 전투에 나오는 정령 전부, beasts는 마왕의 봉인을 풀 수 있는 성체만.
   * size: 합동기 폭·폭발 반경 배율(없으면 1), gold: 합동기로 잡은 적의 금화 추가 비율(없으면 0)
   */
  union: { spirits?: ClassId[]; spiritLevels?: SpiritLevels; beasts?: ClassId[]; power: number; cooldownMult: number; size?: number; gold?: number };
  /**
   * 집: 습격에서 버티는 힘 hp(배율), 울타리 fence(0이면 떼를 못 막는다), 가시 spikes(매달린 몬스터가 초당 잃는 최대 체력 비율),
   * 휴식 효율 rest(합동 쿨타임을 나눈다), 집 정리 시간 배율 tidy, 습격 때 동료 발사 간격 배율 tower
   */
  house: { hp: number; fence: number; spikes: number; rest: number; tidy: number; tower: number };
  /** 습격 물건의 레벨(0이면 없다) */
  items?: Record<ItemId, number>;
  /** 습격 장치 공통 강화: 피해 배율, 발사 간격 배율, 사거리 배율, 선풍기 탄 관통 수 */
  device?: { power: number; speed: number; range: number; pierce: number };
  /** 유물 효과(없으면 기본값) */
  relic?: RelicStats;
}
/**
 * critChance·critDamage: 치명타 확률과 배율, boostFull·boostAlly·boostSun: 풀차지·동료 공격·다섯 번째 발사 위력 배율,
 * greed: 처치 골드 두 배 확률, costMult: 노드 값 배율, bossMult: 보스·벽·결계 피해 배율,
 * reachPower: 1000m마다 붙는 위력 비율, yardIncome: 광부가 캐는 몫(영웅들의 최고 초당 골드 가운데)
 */
export interface RelicStats {
  /** 피해 계수, pull은 폭(m), freeze·haste는 초, echo·giant·reset·breath는 발동 확률 */
  moons: number; split: number; flame: number; judgment: number; echo: number; lightning: number;
  pull: number; eruption: number; element: number; haste: number; quake: number; freeze: number;
  giant: number; reset: number; breath: number; knights: number;
  critChance: number; critDamage: number; boostFull: number; boostAlly: number; boostSun: number;
  greed: number; costMult: number; bossMult: number; reachPower: number; yardIncome: number;
}
/** 날아가는 기술의 종류: 직업의 기술(성직자는 빛의 물결)과 합동기. */
export type ShotClass = ClassId | 'union';
/** 처치·발사를 일으킨 쪽: 직업 또는 합동기. */
export type Attacker = ClassId | 'union';
/** d·x는 발사 기준 좌표(발사선 몬스터일 때만 채워짐), wx·wy는 세계 좌표. key는 조회가 달라도 같은 몬스터면 같다. */
export interface Monster {
  id: number; key: string; type: string; d: number; x: number; wx: number; wy: number;
  hp: number; maxHp: number; gold: number;
  radius: number; height: number; demonic: boolean; blocksRoad: boolean; alive: boolean; burned: boolean;
  frozen?: number;
  /** 큰 습격: 맵에 자리가 없어 바깥에서 들어갈 차례를 기다린다(맞지 않고 그리지 않는다) */
  queued?: boolean;
  visitor?: true;
  /** 개척한 길로 온 무리의 출신 구역 */
  waveZone?: string;
  /** 깨어나 날아오는 용: 짧게 쏜 공격과 자동 발사도 맞는다(자는 용은 풀차지와 합동기만 깨운다) */
  awake?: true;
  /** 이번 공격으로는 체력이 이 아래로 내려가지 않는다(용, 거인의 뼈). 닿았으면 다치지 않아도 struck */
  floor?: number;
  struck?: true;
  worldId?: number;
  population?: import('./population').Population;
  /** 습격의 우두머리: 날아와서 막히지 않고, 마당에 닿으면 바로 끝이다 */
  boss?: true;
  /** 습격에서 실제로 움직이는 방향 */
  raidYaw?: number;
  /** Raid only (Judgment): damage-taken multiplier. Absent means 1. */
  vulnerable?: number;
}
/** d·x는 발사 기준 좌표. ox·oy·bearing은 그 좌표계(발사 지점과 방위). */
export interface Projectile {
  /** 들판에서 완충한 청룡 화살만 갖는 연쇄 횟수와 다음 발동 거리. */
  azure?: { hops: number; next: number };
  extra?: 'moon' | 'echo';
  /** 한 발에서 갈라진 판정이 공유하는 화면상의 기술 ID. */
  visualId?: number;
  seed?: number; width?: number;
  giant?: number;
  /** Raid sword Power Swing: extra blade width factor (no relic effects). */
  swing?: number;
  dragon?: boolean;
  id: number; cls: ShotClass; d: number; x: number;
  ox: number; oy: number; bearing: number;
  power: number; skipUntilD: number; alive: boolean;
  /** 쏠 때의 힘(shotLife용) */
  full?: number;
  /** 직선 탄도: 높이 = h0 + d × slope(slope = tan pitch). endD에서 땅(ground)·하늘(sky)·습격 장애물(terrain)에서 끝난다(endReason null이면 없음). */
  h0: number; slope: number; endD: number; endReason: ProjEndReason | null;
  /** 끝나는 자리에서 터질 폭발의 피해(합동기만, 터지면 0). */
  blast: number;
  /** 합동기: 터진 횟수와 커진 몫(0..move.grow.max) */
  pulses?: number; grown?: number;
  /** 좌우로 꺾은 기울기(옆 m / 앞 m)와 발사선에서 벗어난 거리(m) */
  steer?: number; lane?: number;
  /** 합동기면 그 조합(참여자·반폭·폭발 반경) */
  union?: UnionSpec;
  /** 빛의 물결이 때렸지만 쓰러뜨리지 못하고 지나친 몬스터 id(두 번 때리지 않게) */
  passed?: Set<number>;
  /** 앞으로 맞힐 수 있는 보통 마물 수(없으면 힘이 다할 때까지) */
  quota?: number;
  /** 습격 화살이 지금까지 벽에서 반사된 횟수 */
  bounces?: number;
}
/** 기술이 땅에 닿았다 / 하늘로 날아갔다. */
export type ProjEndReason = 'ground' | 'sky' | 'terrain';
export type RelicCue = {
  type: 'relic';
  kind: 'cinder' | 'moon' | 'split' | 'flame' | 'judgment' | 'echo' | 'arc' | 'pull' | 'fuse' | 'eruption' | 'element' |
    'time' | 'quake' | 'freeze' | 'giant' | 'reset' | 'breath' | 'knight';
  wx: number; wy: number; radius: number;
  tx?: number; ty?: number;
};
/** 인간 성의 결계가 버틴 까닭. team: 네 영웅이 함께가 아니다, weak: 힘이 모자란다. ratio: 뚫는 데 드는 힘에 견준 힘 */
export interface WardHold { hold: 'team' | 'weak'; ratio: number; }
export type SimEvent =
  | RelicCue
  | { type: 'sweep'; cls: 'sword' | 'archer' | 'mage'; wx: number; wy: number; targets: { wx: number; wy: number }[] }
  | { type: 'launch'; cls: Attacker; projId: number }
  | { type: 'sanctuary'; reach: number }
  | { type: 'hit'; projId: number; monsterId: number; damage: number; critical?: boolean }
  | { type: 'explode'; projId: number; d: number; x: number; radius: number; /** 합동기가 나아가며 낸 터짐 */ pulse?: true }
  | { type: 'kill'; monsterId: number; gold: number; by: Attacker | 'defense' | 'cat' }
  /** 드워프 굴에서 보석이 튀어나왔다 */
  | { type: 'gems'; monsterId: number; gold: number }
  | { type: 'projEnd'; projId: number; d: number; x: number; reason?: ProjEndReason }
  /** 몬스터 하나가 마당에 닿아 사라졌다 */
  | { type: 'raidLeak'; monsterId: number }
  /** 습격 물건: 베개를 쐈다(x,y → tx,ty, t초 비행), 자명종이 울린다, 터졌다(radius) */
  | { type: 'item'; item: ItemId; /** 몇 번째 복사본 */ n?: number; act: 'shot' | 'ring' | 'blast'; x: number; y: number; tx?: number; ty?: number; t?: number; radius?: number; miss?: boolean }
  /** 성직자의 유탄: 던졌다(x,y → tx,ty, t초) / 터졌다(radius) */
  | { type: 'grenade'; act: 'shot' | 'blast'; x: number; y: number; tx?: number; ty?: number; t?: number; radius?: number }
  | { type: 'raidBreach' }
  | { type: 'sealBlocked' }
  /** 인간 성의 결계가 막아 냈다 */
  | ({ type: 'wardBlocked' } & WardHold)
  | { type: 'finished' };
/** ox·oy: 발사 지점 세계 좌표, bearing: 방위(라디안, 흔들림 반영 후), chargeRatio: 0..1, pitch: 높낮이(라디안, 0 수평, 위 +) */
/** boost: 유물이 더하는 발사 위력 배율(없으면 1) */
export interface Launch {
  auto?: boolean; ox: number; oy: number; bearing: number; chargeRatio: number; pitch: number; boost?: number; shotNo?: number;
  /** 위를 겨누고 쏘아 천장을 넘어 하늘로 올라간다: 기울기(수평 1m당 m)와, 하늘에서 터지는 수평 거리(m) */
  sky?: { slope: number; end: number; /** 날아오는 용을 쫓는다 */ prey?: true; /** 이 왕벌(bees.ts)을 맞힌다 */ bee?: number };
  /** 날아오는 용을 겨누고 쏘았다. 겨누지 않은 공격은 용을 지나친다 */
  atDragon?: true;
  /** 기술 대신 집고양이가 달린다 */
  dash?: import('./cat-dash').CatDash;
}
/** t: 깨어난 뒤 흐른 초, hp: 남은 체력의 몫 0..1 */
export interface DragonFlight { t: number; hp: number }
export interface RunResult { /** 집고양이가 달린 판: 기록·구역·이벤트에 넣지 않고 골드만 번다 */ dash?: true; /** 떨어뜨린 왕벌 */ bee?: number; /** 이번 판에 깎은 용의 체력(전체의 몫) */ dragonLoss?: number; distance: number; /** 쏜 방위(라디안) */ bearing?: number; /** 왕국 쪽으로 쏜 판 */ peaceful?: boolean; kills: number; gold: number; /** 그중 일반 몬스터가 아닌 대상의 골드 */ specialGold?: number; sealBlocked?: boolean; demonLordKilled: boolean; landmarksKilled: string[]; /** 인간 성을 맞혔다 / 무너뜨렸다 */ castle?: 'hit' | 'fallen'; /** 인간 성의 결계가 막아 낸 까닭 */ ward?: WardHold; /** 드워프들의 모닥불에 불을 붙였다 */ campfire?: true; /** 볼거리를 맞혔다 / 쓰러뜨렸다 */ wonders?: Partial<Record<WonderId, 'hit' | 'fallen'>>; }
export interface Progress {
  cat?: import('./cat-skins').CatHome;
  population?: import('./population').PopulationSave;
  version: 1; gold: number; levels: Record<string, number>; bestDistance: number; runs: number;
  /** 영웅들이 30초 동안 가장 잘 벌었을 때의 초당 골드. 광부가 이 몫만큼 캔다 */
  bestGoldRate?: number;
  /** 도감을 마지막으로 열었을 때 가진 유물 수(새 유물 점) */
  codexSeen?: number;
  codexRead?: string[];
  codexOrder?: string[];
  /** 고양이가 주운 유물 사진 */
  photos?: string[];
  raidsCleared: number; raidPending: boolean;
  /** 직전 시간제 습격 이후 마당과 공격 비행에서 흐른 초 */
  raidElapsed: number;
  cleanup: { classes: ClassId[]; remaining: number; duration?: number; /** 용이 태웠다: 집이 까맣게 그을렸다 */ burnt?: boolean };
  sealSeen: boolean;
  demonLordDefeated: boolean;
  /** 인간 성을 무너뜨렸다(그대로 남는다) */
  castleFallen: boolean;
  /** 화가 나서 이번 판 뒤에 쳐들어올 무리 */
  foePending: FoeId | null;
  /** 떨어뜨린 왕벌(비트마다 한 마리, 1..7). 하나도 없거나 여왕벌까지 끝났으면 없음 */
  bees?: number;
  /** 깨어나 집으로 날아오는 용(자고 있으면 없음) */
  dragon?: DragonFlight;
  /** 광부가 마당 옆에 자리를 잡았다 */
  miner?: true;
  /** 끝난 볼거리(이사 온 드워프 야영지, 거인의 뼈, 잡은 용, 왕벌을 쫓아낸 세계수) */
  wondersDone: WonderId[];
  /** 최초 달성 기록. 만화를 건너뛰어도 업적과 장궁은 유지한다. */
  landmarkEvents?: import('./landmark-events').LandmarkLog;
  landmarksDone: string[];
  /** 플레이어가 고른 주인공 */
  main: ClassId;
  /** 직업별 남은 합동 쿨타임(초, 0이면 준비됨) */
  cooldowns: Record<ClassId, number>;
  /** 합동기 긴 포즈 연출을 이미 봤나(처음 한 번만 길게) */
  unionSeen: boolean;
  /** 습격을 한 번이라도 치렀다(이기든 지든). 방어 물건 노드가 열린다. */
  raidSeen: boolean;
  /** 습격 알람을 꺼 두었다(단추·Z 키). 첫 습격을 치른 뒤부터 고를 수 있다. */
  alarmOff: boolean;
  /** 알람을 다시 당길 수 있을 때까지 남은 초 */
  raidRest: number;
  /** 플레이어가 마당 자동 발사를 꺼 두었다(단추·F 키) */
  autoFireOff: boolean;
  /** 밝혀진 지도 칸(sim/fog.ts의 글자, 비면 처음 상태) */
  fog: string;
  /** 습격 배치: 영웅·물건마다 자리 번호(balance.raid.slots) */
  /** 맵마다의 습격 배치(맵 id → 영웅·물건의 맵 좌표 [x, d]) */
  raidLayouts: Record<string, RaidLayout>;
  /** 처음 깬 구역(sim/regions.ts의 id) */
  regionsCleared: string[];
}
