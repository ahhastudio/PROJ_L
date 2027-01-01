import { tr, bindText, bindAria } from '../i18n';
// 화면 HUD(DOM). 게임 상태를 직접 읽지 않고, 게임 루프가 매 프레임 update(view)로 넘겨 주는 HudView만 그린다.
// 좌측 상단: 미니맵(minimap.ts). 상단: 날아가는 동안만 거리 바(0~10,000m). 우측 상단: 보유 골드, 판 중 처치·획득 골드.
// 미니맵 아래: 빨리 감기. 하단: 차지 게이지(모으는 동안만), 직업 슬롯 4칸(동료의 합동 쿨타임·합류 표시). 가운데: 조준점, 전투 결산, 큰 골드 연출.
// 습격 중: 거리 바 자리에 남은 몬스터 수와 가장 가까운 몬스터까지의 거리, 조준점 둘레에 그쪽을 가리키는 화살표,
// 경고는 alert().
import './hud.css';
import './quilt.css';
import './beds.css';
import { journalIcons } from './journal-icons';
import { skillEmblem } from './skill-icons';
import pillowArt from './turrets/pillow.svg';
import clockArt from './turrets/clock.svg';
import fanArt from './turrets/fan.svg';
import sofaArt from './turrets/sofa.svg';
import sprinklerArt from './turrets/sprinkler.svg';
import type { RelicCue, RelicDef, UnionSpec } from '../sim/types';
import { drawSeals } from './seals';
import { CAT_IDS, type CatSkin } from '../sim/cat-skins';
import './portrait.css';
import { CLASS_ORDER, type ClassId, type SectorDef } from '../sim/types';
import type { Fog } from '../sim/fog';
import type { RaidNotice } from '../sim/progress';
import { gainHeat } from './coin-flow';
import { Effort, bustUrl, seatsOf } from './effort';
import { formatClock, formatDistance, formatNumber, formatSeconds } from './format';
import { RaidClock } from './raid-clock';

/** 빨랫줄. 너비는 널린 메뉴 수를 따라 늘어난다. */
const ROPE = '<svg class="hud-rope" viewBox="0 0 476 51" preserveAspectRatio="none" aria-hidden="true"><path d="M0 10Q160 42 300 21T476 16"/><path d="M0 10Q160 42 300 21T476 16"/></svg>';
const TAU = 2 * Math.PI;
const DEG = Math.PI / 180;
/** 배치 줄의 포탑: 정면에서 본 평면 그림, 바탕색, 이름 */
const GEAR: Record<string, { art: string; tone: string; name: string }> = {
  pillow: { art: pillowArt, tone: '#8fb3e8', name: 'Pillow Cannon' }, clock: { art: clockArt, tone: '#ff8a5c', name: 'Alarm Clock' }, fan: { art: fanArt, tone: '#9fe6ff', name: 'Fan' },
  sofa: { art: sofaArt, tone: '#ffb27a', name: 'Sofa Barricade' }, sprinkler: { art: sprinklerArt, tone: '#5fc4ee', name: 'Sprinkler' },
};

// ---------- 순수 계산 ----------

/** view에서 mark까지 가장 짧게 도는 부호 있는 차이(라디안, (-π, π]). 오른쪽(시계 방향)이 +. */
export function bearingDelta(mark: number, view: number): number {
  let d = (mark - view) % TAU;
  if (d <= -Math.PI) d += TAU;
  else if (d > Math.PI) d -= TAU;
  return d;
}

/** 거리 바 위의 위치 0..1. 범위 밖은 끝에 붙이고 NaN·max ≤ 0이면 0. */
export function barPosition(d: number, max: number): number {
  if (!(max > 0) || !Number.isFinite(d)) return d === Infinity && max > 0 ? 1 : 0;
  return Math.min(1, Math.max(0, d / max));
}

const GIFT = '<svg viewBox="0 0 24 24"><path d="M3 10h18v11H3zM2 6h20v5H2z" fill="#ff4f7b"/><path d="M10 6h4v15h-4zM12 6C8 6 6 5 7 3s4-1 5 3c1-4 4-5 5-3s-1 3-5 3" fill="#ffd23f"/></svg>';

/** 시계와 침대의 배율: 1280×720에서 1이고 창 크기를 따른다. 작은 휴대폰에서도 손가락으로 누를 만큼은 남긴다. */
export function hudScale(w = window.innerWidth, h = window.innerHeight): number {
  return Math.min(1.35, Math.max(w < 370 ? .62 : .72, Math.min(w / 1280, h / 720)));
}

/** 버프 배율 한 줄. 예: Power ×3 · Range ×1.5 · Speed ×1.5 */
export function boostText(b: { power: number; range: number; speed: number }): string {
  return tr('Power ×{0} · Range ×{1} · Speed ×{2}', b.power, b.range, b.speed);
}

/** 정북 ±1° 안이면 거리 바 끝이 마왕성이다(아니면 'World's End'). */
export function facesCastle(bearing: number): boolean {
  return Math.abs(bearingDelta(bearing, 0)) <= 1 * DEG + 1e-9;
}

// ---------- 뷰 모델 ----------

export interface HudLandmark {
  bearing: number;              // 라디안, 정북 0, 시계 방향
  r: number;                    // 집에서의 거리(m)
  kind: 'miniboss' | 'chest' | 'portal';
  name?: string;
  reachable: boolean;           // 지금 힘으로 닿는 거리면 밝게
}

type RaidSlot = ClassId | 'pillow' | 'clock';
type AttackTimer = { left: number; total: number; ringing?: boolean };

export interface HudView {
  /** yard: 마당(게이지·슬롯·조준점), run: 추적 중(기술 위치·판 중 처치/골드), hidden: HUD 전체 숨김(결과·트리 패널 등) */
  phase: 'yard' | 'run' | 'hidden';
  /** 지금 보는 방위(라디안) */
  bearing: number;
  /** 남은 이벤트 대상 */
  landmarks: HudLandmark[];
  /** 지도 안개(없으면 다 보인다) */
  fog?: Fog;
  /** 집에 남은 힘 0..1. fixing이면 치운 정도 */
  home?: { life: number; fixing: boolean };
  /** 혼자 집을 치우는 동안 누른 횟수 */
  sweep?: number;
  /** 위에서 볼 때 조준점의 자리(창 px). null이면 한가운데 */
  cursor?: { x: number; y: number } | null;
  /** 연사: 전체 칸, 남은 횟수, 채우는 정도 */
  rounds?: { size: number; left: number; filling: number | null };
  /** 마물이 몰려오는 길의 방위(맨 뒤가 마지막에 공격한 길)와 그 길이 생긴 지 지난 시간(초) */
  fronts?: readonly number[];
  frontAge?: number;
  roads?: readonly { bearing: number; reach: number }[];
  /** 미니맵: 서 있는 자리, 내려온 선물 상자, 날아오는 용, 집 앞의 마물 */
  stand?: { wx: number; wy: number };
  gift?: { bearing: number; r: number };
  flying?: { bearing: number; r: number };
  guests?: readonly { monster: { alive: boolean; wx: number; wy: number } }[];
  /** 습격이 오는 방위(없으면 null) */
  raidBearing: number | null;
  /** 역대 최고 거리(m) */
  /** 판이 끝나고 자는 모습을 보여 주는 중 */
  bestDistance: number;
  /** 집에서 정남쪽 인간 성까지(m). 무너졌으면 null */
  humanCastle: number | null;
  /** 성역 반경(m), 0이면 표시 없음 */
  sanctuaryRadius: number;
  /** 날아가는 맨 앞 기술의 거리(m), 없으면 null. phase가 run일 때만 표시한다 */
  skillDistance: number | null;
  /** 하늘로 쏜 공격의 높이(m). 거리 기록에 들지 않으므로 거리 대신 보여 준다 */
  skillHeight?: number | null;
  /** 날아가는 기술의 남은 힘 0..1(날지 않으면 null) */
  power?: number | null;
  /** 보유 골드 */
  gold: number;
  /** 추적 중인 공격 또는 마당에서 날아가는 공격들의 처치 수·획득 골드 */
  run: { kills: number; gold: number } | null;
  /** 이번 습격에서 번 돈 */
  raidGold?: number;
  /** 해금된 직업(정리 중 포함) */
  unlocked: ClassId[];
  /** 지금의 주인공 */
  main: ClassId | null;
  /** 새로 고용해 아직 눌러 보지 않은 직업(네모 테두리로 강조) */
  fresh?: readonly ClassId[];
  /** 집 정리 중인 직업 */
  cleaning: ClassId[];
  /** 정리 남은 시간(초) */
  cleanupRemaining: number;
  cleanupDuration?: number;
  /** 차지 비율 0..1 */
  charge: number;
  /** 합동 쿨타임이 도는 동료: 남은 비율 0..1과 초 */
  cooldowns: Partial<Record<ClassId, { left: number; seconds: number }>>;
  /** 영웅마다 최근 30초 동안 번 초당 골드. 초상화 위에 보인다. */
  goldRate?: Partial<Record<ClassId | 'cat' | 'miner', number>>;
  /** 마당 옆에서 금을 캐는 광부가 있다 */
  miner?: boolean;
  /** 함께 사는 고양이(이사 오기 전과 습격 중에는 없음). picked: 다음 발사는 고양이가 달린다 */
  cat?: { picked: boolean; skin: CatSkin };
  /** 조종하는 고양이가 있는 자리(집에서 본 방위와 거리) */
  pet?: { bearing: number; r: number };
  /** 성직자의 축복을 받은 영웅과 남은 초. 초상화에 빛 테두리와 초가 보인다. */
  blessed?: Partial<Record<ClassId, number>>;
  blessingColor?: string;
  /** 합동기에 부를 수 있는 동료(초상화가 빛난다) */
  ready: readonly ClassId[];
  /** 다음 발사에 합류하기로 고른 동료 */
  joined: readonly ClassId[];
  /** 마당에서 실제로 쉬는 영웅 */
  resting?: readonly ClassId[];
  teamName?: string;
  /** 빨리 감기 배속(1이면 숨김) */
  fastForward: number;
  /** 습격 중: 남은 몬스터 수, 가장 가까운 몬스터까지 거리(m), 집과 울타리의 상태(1..0, 울타리가 없으면 null). 습격이 아니면 null(또는 없음) */
  /** 마당에서: 지금 살 수 있는 스킬이 있다 */
  canBuy?: boolean;
  /** 지금 살 수 있는 스킬의 수(빨랫줄의 빨간 숫자) */
  buyable?: number;
  onTarget?: boolean;
  /** 아직 안 본 새 유물의 수. 유물이 하나도 없으면 undefined라 메뉴가 널리지 않는다. */
  relicsNew?: number;
  /** 컷씬을 켜 두었는가. 궁수를 얻기 전에는 undefined라 단추가 널리지 않는다. */
  scenes?: boolean;
  /** 지금 상호작용할 수 있는 것의 이름(없으면 표시하지 않는다) */
  interact?: string;
  guardianCut?: number;
  /** 버프 상자의 폭주 버프: 남은 초, 전체 초, 배율 문구. 없으면 숨긴다 */
  frenzy?: { left: number; total: number; sky: boolean; text: string } | null;
  /** 다음 습격 예고(미니맵 아래). 습격 중이거나 올 무리가 없으면 null */
  raidNotice?: RaidNotice | null;
  /** 마당의 습격 알람시계. rest: 다시 당길 수 있을 때까지 초. 첫 습격 전이면 없다 */
  alarm?: { on: boolean; ringing: boolean; ready: boolean; rest: number } | null;
  /** 깨어 날아오는 용: 남은 체력(0..1), 집에 닿을 때까지(초), 집까지(m), 방위, 지금 겨누고 있는가 */
  dragon?: { hp: number; left: number; distance: number; bearing: number; locked?: boolean };
  /** 화면 밖에 있는 버프 상자의 방위(라디안). 화면 안이거나 없으면 null */
  boxBearing?: number | null;
  /** 조준점이 날아오는 버프 상자 위에 있다(쏘면 바로 맞는다) */
  onBox?: boolean;
  raid?: { left: number; distance: number; house: number; fence?: number | null; timers?: Map<RaidSlot, AttackTimer[]> } | null;
}


/** 바뀌지 않는 설정: 거리 바의 길이와 결계 눈금 자리. */
export interface HudConfig {
  maxDistance: number;          // balance.roadLength
  wards: number[];              // zones.gatekeepers
  sectors: readonly SectorDef[];     // 네 땅(미니맵)
  onTree?: () => void;               // 스킬 아이콘을 눌렀다
  onMap?: () => void;                // 미니맵이나 지도 단추를 눌렀다
  onCodex?: () => void; onScenes?: () => void; onInteract?: () => void;              // 도감 단추를 눌렀다
  onAlarm?: () => void;              // 습격 알람을 껐다 켠다
  onSlash?: () => void;              // 고블린에게 검을 휘둘렀다
  onPull?: () => void;               // 검기가 맞았다(습격이 raidPull초 가까워진다)
  raidPull: number;
  onSlot?: (slot: number) => void;   // 직업 칸(0~3)을 눌렀다
  onHung?: () => void;               // 새 메뉴가 빨랫줄에 걸렸다
}

const FACE_URL: Record<ClassId, string> = {
  sword: bustUrl('sword'), archer: bustUrl('archer'), mage: bustUrl('mage'), priest: bustUrl('priest'),
};

export const CLASS_LABEL: Record<ClassId, string> = { sword: 'Swordsman', archer: 'Archer', mage: 'Mage', priest: 'Priest' };

/** 화면 곳곳에서 같이 쓰는 그림 글자. */
export const ICON = {
  dragon: '<svg viewBox="0 0 24 24"><path d="M1 4 10 8 14 2 15 8 22 11 19 16 13 14 18 22H4L9 14 2 16 6 11Z"/></svg>',
  house: '<svg viewBox="0 0 24 24"><path d="M12 3 2 12h3v9h5v-6h4v6h5v-9h3z"/></svg>',
  castle: '<svg viewBox="0 0 24 24"><path d="M2 22V10h3V7h2v3h2V3h6v7h2V7h2v3h3v12h-7v-5a2 2 0 0 0-4 0v5z"/></svg>',
  miniboss: '<svg viewBox="0 0 24 24"><path d="M3 2l4 6a7 7 0 0 1 10 0l4-6-1 9a8 8 0 0 1-16 0zM9 12a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zm6 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z"/></svg>',
  portal: '<svg viewBox="0 0 24 24"><path d="M4.6 6L2.5 0 9.4 3.4ZM19.4 6L21.5 0 14.6 3.4ZM2 13.4A10 10 0 1 0 22 13.4A10 10 0 1 0 2 13.4ZM6 13.8A7.4 7.4 0 1 0 20.8 13.8A7.4 7.4 0 1 0 6 13.8ZM6.6 13.4A5 5 0 1 0 16.6 13.4A5 5 0 1 0 6.6 13.4ZM10.2 13.8A2.6 2.6 0 1 0 15.4 13.8A2.6 2.6 0 1 0 10.2 13.8Z" fill-rule="evenodd"/></svg>',
  chest: '<svg viewBox="0 0 24 24"><path d="M5 4h14l2 5H3zM3 10h18v10H3zm8 2v4h2v-4z"/></svg>',
  map: '<svg viewBox="0 0 24 24"><path d="M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zm6 0v13l6 2V7z"/></svg>',
  tree: '<svg viewBox="0 0 24 24"><path d="M11 8h2v4h5v4h-2v-2h-3v2h-2v-2H8v2H6v-4h5z"/><circle cx="12" cy="5" r="3.5"/><circle cx="7" cy="18.5" r="3.2"/><circle cx="17" cy="18.5" r="3.2"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M6 3l15 9-15 9z"/></svg>',
  gear: '<svg viewBox="0 0 24 24"><path fill-rule="evenodd" d="M10 2h4l.6 2.7 1.7.7L18.700 4l2.800 2.800-1.500 2.300.7 1.700L23 11v4l-2.600.5-.7 1.700 1.500 2.300-2.800 2.800-2.300-1.500-1.700.7L14 24h-4l-.5-2.500-1.700-.7-2.300 1.500-2.800-2.800 1.500-2.300-.7-1.700L1 15v-4l2.500-.5.7-1.700-1.500-2.300L5.500 3.700l2.300 1.500 1.700-.7zM12 9a4 4 0 1 0 0 8 4 4 0 0 0 0-8z"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M9 2h6l1 2h5v3H3V4h5zM5 9h14l-1 13H6z"/></svg>',
  lock: '<svg viewBox="0 0 24 24"><path d="M7 10V7a5 5 0 0 1 10 0v3h1v11H6V10zm2 0h6V7a3 3 0 0 0-6 0z"/></svg>',
  book: '<svg viewBox="0 0 24 24"><path d="M4 3h7a3 3 0 0 1 1 .2A3 3 0 0 1 13 3h7v16h-7a2 2 0 0 0-1 .3 2 2 0 0 0-1-.3H4zm2 2v12h5l.5.1V6a1 1 0 0 0-1-1zm12 0h-4.5a1 1 0 0 0-1 1v11.1l.5-.1h5zM7 7h3v2H7zm0 3h3v2H7z"/></svg>',
  broom: '<svg viewBox="0 0 24 24"><path d="M21 3 12 12" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/><path d="M10 10Q6 15 1 15L5 20L8 18L7 21L12 23L16 14Z" fill="#ffcf47"/><path fill="#eb5636" d="M9 10l2-2 7 6-2 2z"/></svg>',
};

function el(tag: string, cls: string, parent?: HTMLElement, html?: string): HTMLElement {
  const e = document.createElement(tag);
  e.className = cls;
  if (html) e.innerHTML = html;
  parent?.appendChild(e);
  return e;
}

/** 같은 값이면 DOM을 건드리지 않는다(매 프레임 부르므로). */
function setText(e: HTMLElement, s: string): void { if (e.textContent !== s) e.textContent = s; }
function count(e: HTMLElement, n: number): void { setText(e, String(n)); setShown(e, n > 0); }
function setShown(e: HTMLElement, on: boolean): void { e.classList.toggle('hud-off', !on); }
function setLeft(e: HTMLElement, f: number): void {
  const v = `${(f * 100).toFixed(2)}%`;
  if (e.style.left !== v) e.style.left = v;
}

export class Hud {
  private readonly root: HTMLElement;
  private readonly clock: RaidClock;
  private scale = 0;
  private readonly top: HTMLElement;
  private readonly charge: HTMLElement;
  private readonly sanctuary: HTMLElement;
  private readonly best: HTMLElement;
  private readonly skill: HTMLElement;
  private readonly barEnd: HTMLElement;
  private readonly barText: HTMLElement;
  private readonly goldText: HTMLElement;
  private readonly goldLine: HTMLElement;
  /** 골드 칸 아래에서 불어나는 번 돈 */
  private readonly gain: HTMLElement;
  private gained = 0;
  private bumpAt = 0;
  private readonly rateText: HTMLElement;
  /** 골드 표시의 금화 그림(금화 연출의 과녁) */
  readonly coin: HTMLElement;
  private readonly treeIcon: HTMLElement;
  private readonly codexIcon: HTMLElement;
  private readonly scenesIcon: HTMLElement;
  private readonly scenesState: HTMLElement;
  private readonly treeCount: HTMLElement;
  private readonly codexCount: HTMLElement;
  private readonly hung = new Set<HTMLElement>();
  private lineSeen = false;
  private readonly pegNames: HTMLElement[] = [];
  private readonly prompt: HTMLElement;
  private readonly promptText: HTMLElement;
  private readonly runBox: HTMLElement;
  private readonly killsText: HTMLElement;
  private readonly fast: HTMLElement;
  private seals?: HTMLCanvasElement;
  private readonly crosshair: HTMLElement;
  private readonly bottom: HTMLElement;
  private readonly team: HTMLElement;
  private teamKey = '';
  private fired?: { spec: UnionSpec; until: number };
  private readonly chargeText: HTMLElement;
  private readonly powerText: HTMLElement;
  private readonly chargeFill: HTMLElement;
  private readonly power: HTMLElement;
  private readonly minerSlot: { box: HTMLElement; rate: HTMLElement; text: HTMLElement };
  private readonly catSlot: { box: HTMLElement; rate: HTMLElement; text: HTMLElement };
  private readonly gear: HTMLElement;
  private readonly gearTiles = new Map<string, HTMLElement>();
  /** 탑뷰 배치에서 끌 수 있는 칸: 영웅과 포탑 */
  readonly pads = new Map<string, HTMLElement>();
  private readonly slots: Record<ClassId, { box: HTMLElement; sub: HTMLElement; rate: HTMLElement; rateText: HTMLElement; bless: HTMLElement }>;
  private readonly toastEl: HTMLElement;
  private readonly alertEl: HTMLElement;
  private readonly raidArrow: HTMLElement;
  private readonly boxArrow: HTMLElement;
  private readonly dragonPlate: HTMLElement;
  private readonly dragonLeft: HTMLElement;
  private readonly dragonLife: HTMLElement;
  private readonly dragonLock: HTMLElement;
  private dragonHp = 1;
  private readonly frenzy: HTMLElement;
  private readonly frenzySeconds: HTMLElement;
  private readonly frenzyText: HTMLElement;
  private readonly burstLayer: HTMLElement;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private lastFacesCastle: boolean | null = null;
  private lastBearing = 0;
  private readonly proc: HTMLElement;
  private readonly raidHealth: HTMLElement;
  private readonly attackMeters = new Map<RaidSlot, { box: HTMLElement; label: HTMLElement; bars: HTMLElement[] }>();
  private procUntil = 0;
  /** 지금 뜬 유물 발견 연출이 자리를 내주는 때(performance.now) */
  private revealUntil = 0;
  private procPriority = 0;
  private passedBest = false;

  constructor(parent: HTMLElement, private readonly cfg: HudConfig) {
    this.root = el('div', 'hud', parent);

    this.clock = new RaidClock(this.root, cfg);

    // 날아오는 용: 이름, 체력, 집까지 남은 길
    this.dragonPlate = el('div', 'hud-dragon hud-off', this.root);
    el('span', 'hud-dragon-face', this.dragonPlate, ICON.dragon);
    bindText(el('b', '', this.dragonPlate), 'Late-Rising Dragon');
    this.dragonLeft = el('em', '', this.dragonPlate);
    this.dragonLife = el('b', 'hud-dragon-percent', el('i', 'hud-dragon-life', this.dragonPlate));
    this.dragonLock = el('div', 'hud-dragon-lock hud-off', this.root);
    bindText(this.dragonLock, 'Locked on! Keep firing!');

    // 상단: 거리 바
    this.top = el('div', 'hud-top', this.root);
    const bar = el('div', 'hud-bar', this.top);
    el('div', 'hud-bar-home', bar, ICON.house);
    const track = el('div', 'hud-track', bar);
    this.sanctuary = el('div', 'hud-sanctuary', track);
    for (const w of cfg.wards) setLeft(el('div', 'hud-ward', track), barPosition(w, cfg.maxDistance));
    this.best = el('div', 'hud-best', track);
    bindText(el('span', 'hud-best-label', this.best), 'Best');
    this.skill = el('div', 'hud-skill', track);
    this.barEnd = el('div', 'hud-bar-end', bar);
    this.barText = el('div', 'hud-bar-text', this.top);

    // 우측 상단: 골드
    const right = el('div', 'hud-right', this.root);
    // 빨랫줄: 메뉴가 천 조각으로 널려 있고 끝에 골드 수건이 걸려 있다. 줄은 널린 만큼 길어진다.
    const washing = el('div', 'hud-line', right, ROPE);
    const peg = (cls: string, icon: string, label: string, aria: string, key: string): HTMLElement => {
      const box = el('div', 'hud-tree' + cls, washing);
      box.setAttribute('role', 'button');
      bindAria(box, aria);
      const cloth = el('div', 'hud-cloth', box, icon);
      const name = el('b', '', cloth);
      bindText(name, label);
      this.pegNames.push(name);
      el('span', 'hud-tree-key', cloth).textContent = key;
      return box;
    };
    this.treeIcon = peg('', journalIcons.skills, 'Skills', 'Skill tree', 'T');
    this.treeCount = el('span', 'q-count hud-off', this.treeIcon.firstElementChild as HTMLElement);
    this.treeIcon.addEventListener('pointerdown', (e) => { e.preventDefault(); cfg.onTree?.(); });
    this.codexIcon = peg(' hud-codexbtn hud-off', journalIcons.relics, 'Relics', 'Relic shelf', 'C');
    this.codexCount = el('span', 'q-count hud-off', this.codexIcon.firstElementChild as HTMLElement);
    this.codexIcon.addEventListener('click', () => cfg.onCodex?.());
    this.scenesIcon = peg(' hud-scenes hud-off', journalIcons.scenes, 'Cutscenes', 'Cutscenes', 'X');
    this.scenesState = el('span', 'hud-state', this.scenesIcon.firstElementChild as HTMLElement);
    this.scenesIcon.addEventListener('click', () => cfg.onScenes?.());
    const goldLine = el('div', 'hud-gold', washing);
    this.coin = el('span', 'hud-coin', goldLine);
    this.goldText = el('span', 'hud-gold-text', goldLine);
    this.rateText = el('span', 'hud-rate', goldLine);
    this.goldLine = goldLine;
    this.prompt = el('div', 'hud-interact', this.root);
    this.prompt.setAttribute('role', 'button');
    el('span', 'hud-interact-key', this.prompt).textContent = 'E';
    this.promptText = el('span', '', this.prompt);
    this.prompt.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); cfg.onInteract?.(); });
    this.runBox = el('div', 'hud-run', right);
    this.killsText = el('span', '', this.runBox);
    this.gain = el('div', 'hud-gain hud-off', right);

    this.fast = el('div', 'hud-fast', this.root);
    this.raidArrow = el('div', 'hud-raid-arrow', this.root, '<span>!</span>');
    this.boxArrow = el('div', 'hud-raid-arrow hud-box-arrow hud-off', this.root, `<span>${GIFT}</span>`);
    this.crosshair = el('div', 'hud-crosshair', this.root);
    this.sweep = el('div', 'hud-sweep hud-off', this.root, ICON.broom);
    bindText(el('b', '', this.sweep), 'Click to sweep faster!');
    this.fronts = el('div', 'hud-fronts', this.root);

    // 하단: 차지 게이지 + 직업 슬롯
    this.bottom = el('div', 'hud-bottom', this.root);
    this.team = el('div', 'hud-team', this.root);
    this.team.setAttribute('role', 'status');
    this.charge = el('div', 'hud-charge', this.bottom);
    this.chargeFill = el('div', 'hud-charge-fill', el('div', 'hud-charge-track', this.charge));
    this.chargeText = el('span', 'hud-meter-label', this.charge);
    const row = el('div', 'hud-slots', this.bottom);
    const slots = {} as Record<ClassId, { box: HTMLElement; sub: HTMLElement; rate: HTMLElement; rateText: HTMLElement; bless: HTMLElement }>;
    CLASS_ORDER.forEach((c, i) => {
      const box = el('div', `hud-slot hud-slot-${c}`, row);
      box.setAttribute('role', 'button');
      bindAria(box, CLASS_LABEL[c]);
      // 초상은 슬롯과 함께 한 번만 만들고 잠금·청소·쿨타임은 그 위에서 바꾼다.
      const icon = el('span', 'hud-slot-icon', box, ICON.lock);
      const face = new Image();
      face.alt = '';
      face.draggable = false;
      face.src = FACE_URL[c];
      icon.appendChild(face);
      el('span', 'hud-quilt', icon);
      // 이 영웅이 최근에 버는 초당 골드
      const rate = el('span', 'hud-slot-rate', box);
      el('i', 'hud-coin', rate);
      slots[c] = { box, sub: el('span', 'hud-slot-sub', box), rate, rateText: el('b', '', rate), bless: el('span', 'hud-slot-bless', box) };
      const clean = el('span', 'hud-clean', box, ICON.broom);
      clean.setAttribute('aria-hidden', 'true');
      bindText(el('b', '', clean), 'Cleaning');
      el('span', 'hud-slot-key', box).textContent = String(i + 1);
      bindText(el('span', 'hud-slot-star', box), 'You');
      el('span', 'hud-slot-sleep', box, '<i>Z</i><i>z</i><i>z</i>').setAttribute('aria-hidden', 'true');
      // 캔버스가 아니므로 발사로 새지 않는다(전파는 막지 않는다: Input이 눌린 마우스 버튼을 따라간다)
      box.tabIndex = 0;
      box.addEventListener('keydown', event => {
        if (event.key !== 'Enter' || event.repeat) return;
        event.preventDefault();
        cfg.onSlot?.(i);
      });
      box.addEventListener('pointerdown', (e) => { e.preventDefault(); if (!box.dataset.pad) cfg.onSlot?.(i); });
      box.addEventListener('contextmenu', (e) => e.preventDefault());
    });
    this.slots = slots;
    this.effort = new Effort(seatsOf(slots));
    // 영웅과 한 칸 띄운 식구 자리: 이벤트로 함께 살게 된 고양이
    const cat = el('div', 'hud-slot hud-slot-cat hud-off', row);
    cat.setAttribute('role', 'button');
    cat.tabIndex = 0;
    bindAria(cat, 'Cat');
    el('span', 'hud-quilt', el('span', 'hud-slot-icon', cat));
    const purse = el('span', 'hud-slot-rate', cat);
    el('i', 'hud-coin', purse);
    el('span', 'hud-slot-key', cat).textContent = String(CLASS_ORDER.length + 1);
    cat.addEventListener('pointerdown', e => { e.preventDefault(); cfg.onSlot?.(CLASS_ORDER.length); });
    cat.addEventListener('keydown', e => {
      if (e.key !== 'Enter' || e.repeat) return;
      e.preventDefault();
      cfg.onSlot?.(CLASS_ORDER.length);
    });
    this.catSlot = { box: cat, rate: purse, text: el('b', '', purse) };
    // 광부는 고르는 칸이 아니라 버는 골드만 보인다
    const miner = el('div', 'hud-slot hud-slot-cat hud-slot-miner hud-off', row);
    miner.setAttribute('role', 'img');
    bindAria(miner, 'Dwarf miner');
    el('span', 'hud-quilt', el('span', 'hud-slot-icon', miner));
    const sack = el('span', 'hud-slot-rate', miner);
    el('i', 'hud-coin', sack);
    this.minerSlot = { box: miner, rate: sack, text: el('b', '', sack) };
    this.gear = el('div', 'hud-gear', row);
    this.gear.addEventListener('contextmenu', (e) => e.preventDefault());
    for (const id of [...CLASS_ORDER, 'pillow', 'clock'] as const) {
      const tower = id === 'pillow' || id === 'clock';
      const box = tower ? el('div', 'raid-tower hud-off', row) : slots[id].box;
      if (tower) {
        box.append(skillEmblem('item_' + id));
        bindAria(box, id === 'pillow' ? 'Pillow Cannon' : 'Alarm Clock');
      }
      const meter = el('div', 'raid-reload', box);
      const bars = Array.from({ length: tower ? 3 : 1 }, () => el('i', '', meter));
      this.attackMeters.set(id, { box, bars, label: el('b', '', meter) });
    }
    this.raidHealth = el('div', 'defense-meter', this.top);
    this.frenzy = el('div', 'hud-frenzy hud-off', this.root);
    const line = el('div', 'hud-frenzy-line', this.frenzy);
    bindText(el('b', '', line), 'PARTY FRENZY');
    this.frenzySeconds = el('strong', '', line);
    this.frenzyText = el('small', '', this.frenzy);
    this.proc = el('div', 'hud-relic', right);
    this.proc.setAttribute('role', 'status');
    for (const button of [this.treeIcon, this.codexIcon, this.scenesIcon]) {
      button.tabIndex = 0;
      button.addEventListener('keydown', event => {
        if (event.key !== 'Enter' || event.repeat) return;
        event.preventDefault();
        if (button === this.treeIcon) cfg.onTree?.();
        else button.click();
      });
    }

    // 날아가는 동안: 남은 힘(흰 막대가 늦게 따라와 방금 쓴 힘이 보인다)
    this.power = el('div', 'hud-power', this.root, '<div class="hud-power-lag"></div><div class="hud-power-fill"></div>');

    this.powerText = el('span', 'hud-meter-label', this.power);

    this.toastEl = el('div', 'hud-toast', this.root);
    this.alertEl = el('div', 'hud-alert', this.root);
    this.burstLayer = el('div', 'hud-burst-layer', this.root);
  }

  private readonly effort: Effort;
  private effortAt = 0;
  private readonly sweep: HTMLElement;
  private readonly fronts: HTMLElement;
  private swept = 0;

  /** 지친 얼굴, 빗자루질 안내, 마물이 오는 길 */
  private updateSiege(v: HudView, bearing: number): void {
    const yard = v.phase === 'yard' && !v.raid;
    const sweeping = yard && v.sweep !== undefined;
    setShown(this.sweep, sweeping);
    if (sweeping && v.sweep !== this.swept) {
      this.swept = v.sweep!;
      this.sweep.classList.remove('pop'); void this.sweep.offsetWidth; this.sweep.classList.add('pop');
    }
    const at = yard ? v.cursor : null, x = at ? at.x + 'px' : '', y = at ? at.y + 'px' : '';
    if (this.crosshair.style.left !== x || this.crosshair.style.top !== y) {
      this.crosshair.style.left = x; this.crosshair.style.top = y;
    }
    const now = performance.now(), n = v.raid ? undefined : v.rounds;
    this.effort.update(Math.min(.1, (now - this.effortAt) / 1000), v.main, n);
    this.effortAt = now;
    // 다 써서 쉬는 동안에는 조준점이 흐려진다
    this.crosshair.classList.toggle('spent', n?.left === 0);
    const roads = yard && !v.cat?.picked ? v.fronts ?? [] : [], fresh = (v.frontAge ?? 9) < 5;
    while (this.fronts.children.length > roads.length) this.fronts.lastChild!.remove();
    while (this.fronts.children.length < roads.length) el('i', '', this.fronts);
    roads.forEach((b, i) => {
      const e = this.fronts.children[i] as HTMLElement, main = i === roads.length - 1, off = bearingDelta(b, bearing);
      setShown(e, Math.abs(off) >= .5 || main && fresh);
      e.classList.toggle('main', main);
      e.classList.toggle('fresh', main && fresh);
      e.style.transform = `rotate(${off.toFixed(3)}rad)`;
    });
  }

  /** 미니맵을 넓히거나(-1) 좁힌다(+1). */
  zoomMap(step: number): void { this.clock.zoom(step); }

  /** 다가오는 고블린에게 검기를 쏜다. 맞을 때마다 습격이 1분씩 가까워진다. */
  slash(): void { this.clock.slash(); }

  /** 탑뷰 배치 줄. gear: 가진 포탑의 이름들, mates: 끌 수 있는 동료. on이 아니면 여느 때의 영웅 줄로 돌아간다. */
  placing(on: boolean, gear: readonly string[], mates: readonly ClassId[], held: string | null, over: string | null, posted: (key: string) => boolean): void {
    if (!on && !this.pads.size) return;
    this.root.classList.toggle('placing', on);
    if (on && gear.join() !== [...this.gearTiles.keys()].join()) {
      this.gear.replaceChildren();
      this.gearTiles.clear();
      this.gear.classList.toggle('many', gear.length > 5);
      for (const key of gear) {
        const [kind, copy] = key.split(':'), tile = el('div', 'hud-tile', this.gear), art = new Image();
        tile.style.setProperty('--c', GEAR[kind].tone);
        tile.dataset.pad = key;
        bindAria(tile, GEAR[kind].name);
        art.alt = '';
        art.draggable = false;
        art.src = GEAR[kind].art;
        tile.append(art);
        // 같은 물건이 여럿이면 몇 번째인지 적는다
        if (gear.some((k) => k.startsWith(kind + ':') && k !== key)) el('b', '', tile).textContent = String(Number(copy ?? 0) + 1);
        this.gearTiles.set(key, tile);
      }
    }
    this.pads.clear();
    for (const c of CLASS_ORDER) {
      const { box } = this.slots[c], pad = on && mates.includes(c);
      if (pad) { box.dataset.pad = c; this.pads.set(c, box); } else delete box.dataset.pad;
      box.classList.toggle('posted', pad && posted(c));
      if (!pad) box.classList.remove('held', 'over');
    }
    if (on) for (const [key, tile] of this.gearTiles) this.pads.set(key, tile);
    for (const [key, box] of this.pads) { box.classList.toggle('held', key === held); box.classList.toggle('over', key !== held && key === over); }
  }

  update(v: HudView): void {
    if (v.guardianCut !== undefined) {
      if (!this.seals) {
        const seals = this.seals = document.createElement('canvas');
        seals.className = 'guardian-cut';
        seals.width = 640; seals.height = 168;
        drawSeals(seals.getContext('2d')!, 320, 84, 62, CLASS_ORDER);
        this.root.after(seals);
      }
      const k = Math.min(1, v.guardianCut * 5, (1 - v.guardianCut) * 6);
      this.seals.hidden = false;
      this.seals.style.opacity = String(k);
      this.seals.style.transform = `translateX(-50%) scale(${.6 + k * .4})`;
    } else if (this.seals) this.seals.hidden = true;
    setShown(this.root, v.phase !== 'hidden');
    if (v.phase === 'hidden') return;
    const yard = v.phase === 'yard';
    // 깨진 방위(NaN·무한)가 오면 마지막 정상 방위를 쓴다
    if (Number.isFinite(v.bearing)) this.lastBearing = v.bearing;
    const bearing = this.lastBearing;

    // 습격 화살표: 조준점 둘레에서 가장 가까운 몬스터 쪽(위 = 지금 보는 방향, 오른쪽 = 시계 방향)
    const arrow = yard && v.raidBearing !== null && !v.raid && !(v.dragon && Math.abs(bearingDelta(v.dragon.bearing, bearing)) < .35);
    setShown(this.raidArrow, arrow);
    if (arrow) {
      const t = `translate(-50%, -50%) rotate(${bearingDelta(v.raidBearing ?? 0, bearing).toFixed(3)}rad)`;
      if (this.raidArrow.style.transform !== t) this.raidArrow.style.transform = t;
    }
    const wyrm = yard && !v.raid ? v.dragon : undefined;
    setShown(this.dragonPlate, !!wyrm);
    setShown(this.dragonLock, !!wyrm?.locked);
    if (wyrm) {
      setText(this.dragonLife, Math.ceil(wyrm.hp * 100) + '%');
      const life = (Math.max(.02, wyrm.hp) * 100).toFixed(1) + '%';
      if (this.dragonPlate.style.getPropertyValue('--life') !== life) this.dragonPlate.style.setProperty('--life', life);
      // 상처가 날 때마다 판이 움찔한다
      if (wyrm.hp < this.dragonHp - .002) { this.dragonPlate.classList.remove('hit'); void this.dragonPlate.offsetWidth; this.dragonPlate.classList.add('hit'); }
      this.dragonHp = wyrm.hp;
      this.dragonPlate.classList.toggle('near', wyrm.left < 15);
      setText(this.dragonLeft, `${formatDistance(wyrm.distance)} · ${Math.ceil(wyrm.left)}s`);
    }
    const box = yard && !v.raid ? v.boxBearing ?? null : null;
    setShown(this.boxArrow, box !== null);
    if (box !== null) {
      const t = `translate(-50%, -50%) rotate(${bearingDelta(box, bearing).toFixed(3)}rad)`;
      if (this.boxArrow.style.transform !== t) this.boxArrow.style.transform = t;
    }
    const frenzy = v.frenzy && v.frenzy.left > 0 && !v.raid ? v.frenzy : null;
    setShown(this.frenzy, !!frenzy);
    if (frenzy) {
      this.frenzy.style.setProperty('--left', `${(Math.min(1, frenzy.left / frenzy.total) * 100).toFixed(1)}%`);
      this.frenzy.classList.toggle('sky', frenzy.sky);
      this.frenzy.classList.toggle('low', frenzy.left < 5);
      setText(this.frenzySeconds, String(Math.ceil(frenzy.left)));
      setText(this.frenzyText, frenzy.text);
    }
    const k = hudScale();
    if (k !== this.scale) { this.scale = k; this.root.style.setProperty('--k', k.toFixed(3)); }
    this.clock.update(v, bearing);
    this.updateSiege(v, bearing);
    // 거리 바
    const max = this.cfg.maxDistance;
    this.sanctuary.style.width = `${(barPosition(v.sanctuaryRadius, max) * 100).toFixed(2)}%`;
    setShown(this.best, v.bestDistance > 0);
    setLeft(this.best, barPosition(v.bestDistance, max));
    const flying = v.phase === 'run' && v.skillDistance !== null && Number.isFinite(v.skillDistance);
    const soaring = flying && v.skillHeight != null;
    setShown(this.skill, flying && !soaring);
    if (flying) setLeft(this.skill, barPosition(v.skillDistance ?? 0, max));
    const castle = facesCastle(bearing);
    if (castle !== this.lastFacesCastle) {
      this.lastFacesCastle = castle;
      this.barEnd.innerHTML = castle ? ICON.castle : '';
      if (!castle) bindText(el('span', '', this.barEnd), 'World’s End');
      this.barEnd.classList.toggle('castle', castle);
    }
    const raid = v.raid ?? null;
    this.top.classList.toggle('raid', raid !== null);
    if (raid) {
      this.raidHealth.style.setProperty('--life', 100 * (raid.fence || raid.house) + '%');
      this.raidHealth.classList.toggle('danger', !raid.fence && raid.house <= .35);
    }
    const record = flying && !soaring && v.bestDistance > 0 && v.skillDistance! > v.bestDistance;
    if (record && !this.passedBest) this.top.classList.add('passed-best');
    if (!record) this.top.classList.remove('passed-best');
    this.passedBest = record;
    this.bottom.classList.toggle('raid', raid !== null);
    // 거리 바는 날아가는 동안, 습격 글자는 습격 동안만
    setShown(this.top, flying || raid !== null);
    setText(this.barText, raid
      ? `${tr('{0} left', formatNumber(raid.left))} · ${formatDistance(raid.distance)} · ${tr(raid.fence ? 'Fence' : 'House')} ${Math.ceil((raid.fence || raid.house) * 100)}%`
      : soaring ? tr('{0} high', formatDistance(v.skillHeight!)) : `${formatDistance(v.skillDistance ?? 0)} / ${formatDistance(max)}`);

    // 골드·판 중 기록·빨리 감기
    const gold = formatNumber(v.gold);
    setText(this.goldText, gold);
    this.goldText.classList.toggle('long', gold.length > 6);
    this.showGain(Math.floor(v.run?.gold ?? v.raidGold ?? 0), v.gold);
    const rate = Object.values(v.goldRate ?? {}).reduce((sum, n) => sum + n, 0);
    setText(this.rateText, rate >= 1 ? '+' + tr('{0}/s', formatNumber(rate)) : '');
    setShown(this.treeIcon, yard && !v.raid);
    this.treeIcon.classList.toggle('glow', v.canBuy === true);
    count(this.treeCount, v.buyable ?? 0);
    for (const b of this.pegNames) b.classList.toggle('long', b.textContent!.length > 7);
    if (yard && !v.raid) {
      this.hang(this.codexIcon, v.relicsNew !== undefined);
      this.hang(this.scenesIcon, v.scenes !== undefined);
      this.lineSeen = true;
    }
    setShown(this.codexIcon, yard && !v.raid && v.relicsNew !== undefined);
    this.codexIcon.classList.toggle('glow', !!v.relicsNew);
    count(this.codexCount, v.relicsNew ?? 0);
    setShown(this.scenesIcon, yard && !v.raid && v.scenes !== undefined);
    setText(this.scenesState, tr(v.scenes ? 'On' : 'Off'));
    this.scenesState.classList.toggle('on', !!v.scenes);
    this.scenesIcon.setAttribute('aria-pressed', String(!!v.scenes));
    setShown(this.prompt, yard && !v.raid && v.interact !== undefined);
    if (v.interact) setText(this.promptText, tr(v.interact));
    this.runBox.classList.toggle('yard-tally', yard && !!v.run);
    setShown(this.runBox, v.run !== null);
    if (v.run) {
      setText(this.killsText, tr('Kills {0}', formatNumber(v.run.kills)));
    }
    const ff = v.fastForward > 1.01;
    setShown(this.fast, ff);
    if (ff) setText(this.fast, tr('Fast ×{0}', Math.round(v.fastForward * 10) / 10));

    const power = v.power ?? null;
    setShown(this.power, power !== null);
    if (power !== null) {
      this.power.style.setProperty('--left', `${(Math.max(0, Math.min(1, power)) * 100).toFixed(1)}%`);
      setText(this.powerText, tr('POWER  {0}%', Math.round(barPosition(power, 1) * 100)));
      this.power.classList.toggle('low', power < 0.3);
    }

    // 마당 전용: 조준점·차지·슬롯
    // 고양이는 구경하며 다닌다: 조준점이 몸을 가리지 않게 숨긴다
    setShown(this.crosshair, yard && !v.raid && !v.cat?.picked);
    setShown(this.bottom, yard);
    this.updateTeam(v);
    if (!yard) return;
    const c = Math.min(1, Math.max(0, Number.isFinite(v.charge) ? v.charge : 0));
    this.updateAttackMeters(raid?.timers);
    setShown(this.charge, c > 0 && !raid?.timers);
    if (c > 0) setText(this.chargeText, c >= 1 ? tr('MAX!') : `${Math.floor(c * 100)}%`);
    this.crosshair.classList.toggle('targeted', !!v.onTarget);
    this.crosshair.classList.toggle('on-box', !!v.onBox);
    this.crosshair.classList.toggle('charging', c > 0);
    this.crosshair.classList.toggle('full', c >= 1);
    this.crosshair.style.setProperty('--charge', Math.round(360 * c) + 'deg');
    this.bottom.classList.toggle('squad', v.joined.length === (v.main ? 3 : 4));
    this.chargeFill.style.width = `${(c * 100).toFixed(1)}%`;
    this.chargeFill.classList.toggle('full', c >= 1);
    const { box: cat, rate: purse, text: purseText } = this.catSlot;
    setShown(cat, !!v.cat);
    if (v.cat) {
      const rate = v.goldRate?.cat ?? 0;
      cat.classList.toggle('main', v.cat.picked);
      if (cat.getAttribute('aria-pressed') !== String(v.cat.picked)) cat.setAttribute('aria-pressed', String(v.cat.picked));
      cat.style.setProperty('--coat', CAT_IDS.indexOf(v.cat.skin) * 100 / (CAT_IDS.length - 1) + '%');
      setShown(purse, rate > 0);
      if (rate > 0) setText(purseText, tr('{0}/s', rate < 10 ? rate.toFixed(1) : formatNumber(rate)));
    }
    const { box: miner, rate: sack, text: sackText } = this.minerSlot, dug = v.goldRate?.miner ?? 0;
    setShown(miner, !!v.miner);
    setShown(sack, !!v.miner && dug > 0);
    if (v.miner && dug > 0) setText(sackText, tr('{0}/s', dug < 10 ? dug.toFixed(1) : formatNumber(dug)));
    for (const cls of CLASS_ORDER) {
      const s = this.slots[cls];
      const state = !v.unlocked.includes(cls) ? 'locked' : v.cleaning.includes(cls) ? 'cleaning' : 'active';
      if (s.box.dataset.state !== state) {
        s.box.dataset.state = state;
        bindAria(s.box, CLASS_LABEL[cls] + (state === 'cleaning' ? ', cleaning' : ''));
      }
      const sleeping = state === 'active' && !v.raid && !!v.resting?.includes(cls);
      if (sleeping !== s.box.classList.contains('resting')) {
        s.box.classList.toggle('resting', sleeping);
        if (state === 'active') bindAria(s.box, CLASS_LABEL[cls] + (sleeping ? ', resting' : ''));
      }
      if (state === 'cleaning') {
        const done = 1 - v.cleanupRemaining / Math.max(1, v.cleanupDuration ?? v.cleanupRemaining);
        s.box.style.setProperty('--tidy', Math.round(Math.max(0, done) * 100) + '%');
      }
      s.box.classList.toggle('main', cls === v.main && !v.cat?.picked);
      s.box.classList.toggle('fresh', cls !== v.main && (v.fresh?.includes(cls) ?? false));
      const cool = state === 'active' ? v.cooldowns[cls] : undefined;
      const joined = state === 'active' && v.joined.includes(cls);
      s.box.classList.toggle('cooling', cool !== undefined);
      if (cool) s.box.style.setProperty('--sleep', cool.left.toFixed(3));
      s.box.classList.toggle('ready', state === 'active' && v.ready.includes(cls));
      s.box.classList.toggle('joined', joined);
      const selected = cls === v.main || joined;
      if (s.box.getAttribute('aria-pressed') !== String(selected)) s.box.setAttribute('aria-pressed', String(selected));
      // 축복: 빛 테두리와 남은 초
      const grace = state === 'active' ? v.blessed?.[cls] ?? 0 : 0;
      s.box.classList.toggle('blessed', grace > 0);
      if (grace > 0 && v.blessingColor && s.box.style.getPropertyValue('--blessing') !== v.blessingColor) {
        s.box.style.setProperty('--blessing', v.blessingColor);
      }
      setShown(s.bless, grace > 0);
      if (grace > 0) setText(s.bless, `✦${Math.ceil(grace)}`);
      const earning = state === 'active' && !v.raid ? v.goldRate?.[cls] ?? 0 : 0;
      setShown(s.rate, earning > 0);
      if (earning > 0) setText(s.rateText, tr('{0}/s', earning < 10 ? earning.toFixed(1) : formatNumber(earning)));
      setText(s.sub, state === 'cleaning' ? formatSeconds(v.cleanupRemaining) 
        : cool ? formatSeconds(cool.seconds) : '');
    }
  }

  /** 아래 막대는 개별 공격, 초상화 안의 기존 테두리는 합동기 대기 시간. */
  private updateAttackMeters(timers?: Map<RaidSlot, AttackTimer[]>): void {
    if (!timers && !this.bottom.classList.contains('fighting')) return;
    this.bottom.classList.toggle('fighting', !!timers);
    for (const [id, m] of this.attackMeters) {
      const group = timers?.get(id);
      if (id === 'pillow' || id === 'clock') setShown(m.box, !!group);
      m.box.classList.toggle('timed', !!group);
      if (!group) continue;
      let next = group[0];
      m.bars.forEach((bar, i) => {
        const t = group[i];
        setShown(bar, !!t);
        if (!t) return;
        // 여러 대면 울리는 자명종을 우선하고, 같은 상태끼리는 가장 빠른 한 대의 시간을 쓴다.
        if (!!t.ringing !== !!next.ringing ? t.ringing : t.left < next.left) next = t;
        const fill = Math.max(0, 1 - t.left / Math.max(.001, t.total));
        bar.style.setProperty('--loaded', Math.round(100 * fill) + '%');
        bar.classList.toggle('armed', t.left <= 0);
        bar.classList.toggle('ringing', !!t.ringing);
      });
      m.label.classList.toggle('ringing', !!next.ringing);
      m.label.classList.toggle('armed', next.left <= 0);
      const s = Math.ceil(next.left * 10) / 10;
      setText(m.label, (next.ringing ? '! ' : '') + (s > 0 ? s.toFixed(1) + 's' : '✓'));
    }
  }

  /** One source label for the party, one flash per cooldown that actually cleared. */
  cooldownReset(classes: readonly ClassId[], bow: RelicDef): void {
    this.bottom.querySelectorAll('.hud-reset-source,.hud-reset-flash').forEach(tag => tag.remove());
    const label = el('div', 'hud-reset-source', this.bottom);
    label.setAttribute('role', 'status');
    const icon = el('img', '', label) as HTMLImageElement;
    icon.src = 'assets/relics/' + bow.file;
    icon.alt = '';
    label.append(tr(bow.name));
    const marks = classes.map(cls => {
      const glow = el('span', 'hud-reset-flash', this.slots[cls].box);
      el('b', '', glow).textContent = tr('RESET');
      return glow;
    });
    label.onanimationend = () => { label.remove(); marks.forEach(m => m.remove()); };
  }

  /** 컷인 이후 실제 투사체 발사 이벤트에서만 점화한다. */
  teamAttack(spec: UnionSpec): void {
    this.fired = { spec, until: performance.now() + 1450 };
  }

  private updateTeam(v: HudView): void {
    const yard = v.phase === 'yard' && !v.raid;
    if (yard || (this.fired && performance.now() >= this.fired.until)) this.fired = undefined;
    const shot = this.fired?.spec;
    const name = shot?.name ?? (v.phase === 'yard' ? v.teamName : undefined);
    if (!name) {
      if (this.teamKey) this.teamKey = '';
      setShown(this.team, false);
      return;
    }
    const members = shot?.members ?? CLASS_ORDER.filter(c => c === v.main || v.joined.includes(c));
    const id = shot?.id ?? members.join('_');
    const key = (v.raid ? 'raid' : 'field') + (shot ? 'fire' : 'ready') + id + tr(name);
    if (key === this.teamKey) return;
    this.teamKey = key;
    this.team.replaceChildren();
    this.team.className = 'hud-team' + (shot ? ' firing' : '') + (v.raid ? ' defending' : '');
    this.team.dataset.count = String(members.length);
    const emblem = el('span', 'team-emblem', this.team);
    emblem.append(skillEmblem('u_' + id));
    const copy = el('div', 'team-copy', this.team);
    const tag = el('div', 'team-tag', copy);
    el('span', 'hud-team-size', tag).textContent = tr('{0}P', members.length);
    el('span', '', tag).textContent = tr(shot ? 'Team attack!' : 'Team ready');
    el('strong', 'hud-team-name', copy).textContent = tr(name);
    const roster = el('div', 'team-roster', this.team);
    for (const hero of members) {
      const face = el('span', 'portrait portrait-' + hero, roster);
      face.setAttribute('aria-label', tr(CLASS_LABEL[hero]));
    }
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.team.getAnimations().forEach(a => a.cancel());
      this.team.animate(shot
        ? [{ opacity:0, translate:'-30px 0', scale:1.24 }, { opacity:1, translate:'0 0', scale:1, offset:.13 },
            { opacity:1, offset:.8 }, { opacity:0, translate:'16px 0' }]
        : [{ opacity:.3, translate:'0 -8px' }, { opacity:1, translate:'0 0' }],
      { duration:shot ? 1450 : 170, easing:'ease-out' });
    }
  }

  /** 일반 발사와 방어 결산은 마당의 입력을 막지 않고 사라진다. */
  report(label: string, kills: number, gold: number, kind: 'field' | 'win' | 'loss'): void {
    if (kind === 'field' && this.toastEl.classList.contains('on')) return;
    this.toastEl.replaceChildren();
    this.toastEl.className = 'hud-toast combat-summary on ' + kind;
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toastEl.classList.remove('on'), kind === 'field' ? 1700 : 3200);
    const head = el('strong', '', this.toastEl);
    head.append(skillEmblem(kind === 'loss' ? 'house_tidy' : kind === 'win' ? 'house_tower' : 'common_flight'), tr(label));
    el('span', '', this.toastEl).textContent = tr('{0} defeated', formatNumber(kills));
    el('i', 'hud-coin', this.toastEl);
    el('b', '', this.toastEl).textContent = '+' + formatNumber(gold);
  }

  /** 보유 골드가 구르는 동안 금화 그림이 작게 두근거린다. */
  pulseGold(): void {
    this.coin.getAnimations().forEach(a => a.cancel());
    this.coin.animate([{ transform: 'scale(1.22)' }, { transform: 'none' }], { duration: 110, easing: 'ease-out' });
  }

  /** 얻은 메뉴를 빨랫줄에 건다. 불러온 저장에 이미 있던 메뉴는 처음부터 널려 있고, 새로 얻은 것만 떨어져 걸린다. */
  private hang(peg: HTMLElement, owned: boolean): void {
    if (this.hung.has(peg) === owned) return;
    peg.classList.toggle('hang', owned && this.lineSeen);
    if (!owned) { this.hung.delete(peg); return; }
    this.hung.add(peg);
    if (this.lineSeen) setTimeout(() => { if (this.hung.has(peg)) this.cfg.onHung?.(); }, 650);
  }

  /** 지금 버는 돈이 한 숫자로 불어난다. 많이 벌수록 크고 뜨겁고, 다 벌면 골드 칸으로 쏙 들어간다. */
  private showGain(gain: number, gold: number): void {
    if (gain === this.gained) return;
    const was = this.gained, now = performance.now();
    this.gained = gain;
    if (gain > 0) {
      setText(this.gain, '+' + formatNumber(gain));
      this.gain.dataset.heat = String(gainHeat(gain, gold));
      setShown(this.gain, true);
      if (gain < was || now - this.bumpAt < 130) return;
      this.bumpAt = now;
      this.gain.getAnimations().forEach(a => a.cancel());
      this.gain.animate([{ transform: 'scale(1.12)' }, { transform: 'none' }], { duration: 120, easing: 'ease-out' });
      return;
    }
    this.gain.getAnimations().forEach(a => a.cancel());
    const into = this.gain.animate([{ transform: 'none', opacity: 1 }, { transform: 'translate(24px, -34px) scale(.4)', opacity: 0 }], { duration: 240, easing: 'ease-in' });
    into.onfinish = () => {
      if (this.gained > 0) return;
      setShown(this.gain, false);
      // 번 돈이 들어온 수건이 출렁인다
      this.goldLine.animate([{ transform: 'none' }, { transform: 'translateY(3px) scaleY(1.07) rotate(.8deg)', offset: .3 }, { transform: 'scaleY(.98) rotate(-.6deg)', offset: .65 }, { transform: 'none' }], { duration: 450 });
    };
  }

  /** 화면 가운데의 크고 붉은 경고(습격!). null이면 걷는다(게임이 자기 시간으로 정한다). */
  alert(text: string | null): void {
    if (text !== null) this.alertEl.textContent = tr(text);
    this.alertEl.classList.toggle('on', text !== null);
  }

  /** 이벤트 대상을 처음 잡았을 때의 큰 골드 연출. 튀어나와 머물다가 마지막 0.6초 동안 떠오르며 사라진다. */
  goldBurst(gold: number, label: string, seconds = 2.6): void {
    const b = el('div', 'hud-burst', this.burstLayer);
    el('div', 'hud-burst-gold', b).textContent = `+${formatNumber(gold)}`;
    el('div', 'hud-burst-label', b).textContent = tr(label);
    setTimeout(() => b.classList.add('out'), Math.max(0, seconds - 0.6) * 1000);
    setTimeout(() => b.remove(), seconds * 1000);
  }

  /**
   * 유물을 찾았다: 등급 색 빛살 앞으로 유물 그림이 튀어나온다. 잇달아 찾으면 차례로 보인다.
   * home을 주면 유물이 잠들어 있던 꿈방울이나 제단이 먼저 떠서 흔들리다가 터진다(카메라가 순식간에 지나쳐도 보이게).
   */
  relicReveal(def: RelicDef, gold: number, home?: 'bubble' | 'shrine'): void {
    const seconds = home ? 3.3 : 2.8;
    const now = performance.now(), wait = Math.max(0, this.revealUntil - now);
    this.revealUntil = now + wait + (seconds - .5) * 1000;
    setTimeout(() => {
      if (!this.root.isConnected) return;
      const b = el('div', `hud-reveal codex-${def.rarity}${home ? ' ' + home : ''}`, this.burstLayer);
      const art = el('div', 'hud-reveal-art', b);
      el('i', 'hud-reveal-rays', art);
      el('i', 'hud-reveal-star', art);
      if (home) el('i', 'hud-reveal-home', art);
      const icon = el('img', '', art) as HTMLImageElement;
      icon.src = 'assets/relics/' + def.file;
      icon.alt = '';
      el('small', '', b).textContent = tr('Relic found');
      el('strong', '', b).textContent = tr(def.name);
      if (gold > 0) el('span', '', b).textContent = `+${formatNumber(gold)}`;
      setTimeout(() => b.classList.add('out'), (seconds - .4) * 1000);
      setTimeout(() => b.remove(), seconds * 1000);
    }, wait);
  }

  /** 버프 상자를 열었을 때의 큰 외침. big이면 무지갯빛으로 더 크다. */
  cheer(title: string, detail: string, big: boolean, seconds = 2.2): void {
    this.toastEl.classList.remove('on');       // 전투 결산과 겹치지 않게
    const b = el('div', `hud-burst hud-cheer${big ? ' big' : ''}`, this.burstLayer);
    el('div', 'hud-burst-gold', b).textContent = tr(title);
    el('div', 'hud-burst-label', b).textContent = detail;
    setTimeout(() => b.classList.add('out'), Math.max(0, seconds - 0.6) * 1000);
    setTimeout(() => b.remove(), seconds * 1000);
  }

  /** 화면 중앙과 획득 알림을 침범하지 않도록, 같은 유물은 한 번만 짧게 표시한다. */
  relic(def: RelicDef, cue?: RelicCue): void {
    const now = performance.now();
    const priority = !cue ? 3 : def.rarity === 'legendary' ? 2 : 1;
    if (cue && now < this.procUntil && priority <= this.procPriority) return;
    this.procUntil = now + (cue ? 1300 : 3000);
    this.procPriority = priority;
    this.proc.replaceChildren();
    this.proc.className = 'hud-relic codex-' + def.rarity;
    const icon = el('img', 'relic-mini', this.proc) as HTMLImageElement;
    icon.src = 'assets/relics/' + def.file;
    icon.alt = '';
    const name = el('div', '', this.proc);
    el('small', '', name).textContent = tr(cue ? 'Activated' : 'Relic found');
    el('strong', '', name).textContent = tr(def.name);
    this.proc.getAnimations().forEach(a => a.cancel());
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const flash = this.proc.animate([{ opacity: 0, transform: still ? 'none' : 'translateX(16px)' },
      { opacity: 1, offset: .1, transform: 'none' }, { opacity: 1, offset: .82 }, { opacity: 0 }],
      { duration: this.procUntil - now, easing: 'ease-out' });
    flash.onfinish = () => { if (icon.isConnected) this.proc.replaceChildren(); };
  }

  dispose(): void {
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.root.remove();
  }
}
