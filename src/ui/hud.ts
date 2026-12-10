// 화면 HUD(DOM). 게임 상태를 직접 읽지 않고, 게임 루프가 매 프레임 update(view)로 넘겨 주는 HudView만 그린다.
// 상단: 방위 띠(현재 방위 중심 ±60°) + 지금 방향의 거리 바(0~10,000m). 우측 상단: 보유 골드, 판 중 처치·획득 골드.
// 좌측 상단: 빨리 감기. 하단: 차지 게이지, 직업 슬롯 4칸(동료의 합동 쿨타임·합류 표시). 가운데: 조준점, 알림(toast), 큰 골드 연출.
// 습격 중: 거리 바 자리에 남은 몬스터 수와 가장 가까운 몬스터까지의 거리, 조준점 둘레에 그쪽을 가리키는 화살표,
// 방위 띠에 습격 표식(보이는 범위 밖이면 끝에 화살표). 경고는 alert().
import './hud.css';
import './portrait.css';
import { CLASS_ORDER, type ClassId } from '../sim/types';
import { formatDistance, formatNumber, formatSeconds } from './format';

const TAU = 2 * Math.PI;
const DEG = Math.PI / 180;

/** 방위 띠가 보여 주는 반폭(±60°). */
export const STRIP_HALF_SPAN = 60 * DEG;

// ---------- 순수 계산 ----------

/** view에서 mark까지 가장 짧게 도는 부호 있는 차이(라디안, (-π, π]). 오른쪽(시계 방향)이 +. */
export function bearingDelta(mark: number, view: number): number {
  let d = (mark - view) % TAU;
  if (d <= -Math.PI) d += TAU;
  else if (d > Math.PI) d -= TAU;
  return d;
}

/** 방위 띠 위의 가로 위치 0(왼쪽 끝)..1(오른쪽 끝), 현재 방위가 0.5. 보이는 범위 밖이면 null. */
export function stripPosition(mark: number, view: number, halfSpan = STRIP_HALF_SPAN): number | null {
  const d = bearingDelta(mark, view);
  if (Math.abs(d) > halfSpan + 1e-9) return null;
  return 0.5 + d / (2 * halfSpan);
}

/** 거리 바 위의 위치 0..1. 범위 밖은 끝에 붙이고 NaN·max ≤ 0이면 0. */
export function barPosition(d: number, max: number): number {
  if (!(max > 0) || !Number.isFinite(d)) return d === Infinity && max > 0 ? 1 : 0;
  return Math.min(1, Math.max(0, d / max));
}

/** 정북 ±1° 안이면 거리 바 끝이 마왕성이다(아니면 '세상의 끝'). */
export function facesCastle(bearing: number): boolean {
  return Math.abs(bearingDelta(bearing, 0)) <= 1 * DEG + 1e-9;
}

// ---------- 뷰 모델 ----------

export interface HudLandmark {
  bearing: number;              // 라디안, 정북 0, 시계 방향
  kind: 'miniboss' | 'chest';
  reachable: boolean;           // 지금 힘으로 닿는 거리면 밝게
}

export interface HudView {
  /** yard: 마당(게이지·슬롯·조준점), run: 추적 중(기술 위치·판 중 처치/골드), hidden: HUD 전체 숨김(결과·트리 패널 등) */
  phase: 'yard' | 'run' | 'hidden';
  /** 지금 보는 방위(라디안) */
  bearing: number;
  /** 남은 이벤트 대상 */
  landmarks: HudLandmark[];
  /** 습격이 오는 방위(없으면 null) */
  raidBearing: number | null;
  /** 역대 최고 거리(m) */
  bestDistance: number;
  /** 성역 반경(m), 0이면 표시 없음 */
  sanctuaryRadius: number;
  /** 날아가는 맨 앞 기술의 거리(m), 없으면 null. phase가 run일 때만 표시한다 */
  skillDistance: number | null;
  /** 보유 골드 */
  gold: number;
  /** 판 중 처치 수·획득 골드(판 밖이면 null) */
  run: { kills: number; gold: number } | null;
  /** 해금된 직업(정리 중 포함) */
  unlocked: ClassId[];
  /** 지금의 주인공 */
  main: ClassId;
  /** 새로 고용해 아직 눌러 보지 않은 직업(네모 테두리로 강조) */
  fresh?: readonly ClassId[];
  /** 집 정리 중인 직업 */
  cleaning: ClassId[];
  /** 정리 남은 시간(초) */
  cleanupRemaining: number;
  /** 차지 비율 0..1 */
  charge: number;
  /** 합동 쿨타임이 도는 동료: 남은 비율 0..1과 초 */
  cooldowns: Partial<Record<ClassId, { left: number; seconds: number }>>;
  /** 합동기에 부를 수 있는 동료(초상화가 빛난다) */
  ready: readonly ClassId[];
  /** 다음 발사에 합류하기로 고른 동료 */
  joined: readonly ClassId[];
  /** 빨리 감기 배속(1이면 숨김) */
  fastForward: number;
  /** 조준점 상태: 수평 고정 / 땅에 박힘 / 하늘로 날아감(없으면 level) */
  aim?: 'level' | 'ground' | 'sky';
  /** 습격 중: 남은 몬스터 수, 가장 가까운 몬스터까지 거리(m), 집과 울타리의 상태(1..0, 울타리가 없으면 null). 습격이 아니면 null(또는 없음) */
  /** 마당에서: 지금 살 수 있는 스킬이 있다 */
  canBuy?: boolean;
  raid?: { left: number; distance: number; house: number; fence?: number | null } | null;
}


/** 바뀌지 않는 설정: 거리 바의 길이와 결계 눈금 자리. */
export interface HudConfig {
  maxDistance: number;          // balance.roadLength
  wards: number[];              // zones.gatekeepers + barrierAt
  onTree?: () => void;               // 스킬 아이콘을 눌렀다
  onSlot?: (slot: number) => void;   // 직업 칸(0~3)을 눌렀다
}

export const CLASS_LABEL: Record<ClassId, string> = { sword: '검사', archer: '궁수', mage: '마법사', priest: '성직자' };

/** 화면 곳곳에서 같이 쓰는 그림 글자. */
export const ICON = {
  house: '<svg viewBox="0 0 24 24"><path d="M12 3 2 12h3v9h5v-6h4v6h5v-9h3z"/></svg>',
  castle: '<svg viewBox="0 0 24 24"><path d="M2 22V10h3V7h2v3h2V3h6v7h2V7h2v3h3v12h-7v-5a2 2 0 0 0-4 0v5z"/></svg>',
  miniboss: '<svg viewBox="0 0 24 24"><path d="M3 2l4 6a7 7 0 0 1 10 0l4-6-1 9a8 8 0 0 1-16 0zM9 12a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zm6 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z"/></svg>',
  chest: '<svg viewBox="0 0 24 24"><path d="M5 4h14l2 5H3zM3 10h18v10H3zm8 2v4h2v-4z"/></svg>',
  tree: '<svg viewBox="0 0 24 24"><path d="M11 8h2v4h5v4h-2v-2h-3v2h-2v-2H8v2H6v-4h5z"/><circle cx="12" cy="5" r="3.5"/><circle cx="7" cy="18.5" r="3.2"/><circle cx="17" cy="18.5" r="3.2"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M6 3l15 9-15 9z"/></svg>',
  gear: '<svg viewBox="0 0 24 24"><path fill-rule="evenodd" d="M10 2h4l.6 2.7 1.7.7L18.700 4l2.800 2.800-1.500 2.300.7 1.700L23 11v4l-2.600.5-.7 1.700 1.500 2.300-2.800 2.800-2.300-1.500-1.700.7L14 24h-4l-.5-2.500-1.700-.7-2.300 1.500-2.800-2.800 1.500-2.300-.7-1.700L1 15v-4l2.500-.5.7-1.700-1.500-2.300L5.500 3.700l2.300 1.500 1.700-.7zM12 9a4 4 0 1 0 0 8 4 4 0 0 0 0-8z"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M9 2h6l1 2h5v3H3V4h5zM5 9h14l-1 13H6z"/></svg>',
  lock: '<svg viewBox="0 0 24 24"><path d="M7 10V7a5 5 0 0 1 10 0v3h1v11H6V10zm2 0h6V7a3 3 0 0 0-6 0z"/></svg>',
  broom: '<svg viewBox="0 0 24 24"><path d="M20 2l2 2-7 7 1 1-2 2-1-1-7 9H2v-4l9-7-1-1 2-2 1 1z"/></svg>',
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
function setShown(e: HTMLElement, on: boolean): void { e.classList.toggle('hud-off', !on); }
function setLeft(e: HTMLElement, f: number): void {
  const v = `${(f * 100).toFixed(2)}%`;
  if (e.style.left !== v) e.style.left = v;
}

const TICK_STEP = 15;     // 방위 띠 눈금 간격(도)

export class Hud {
  private readonly root: HTMLElement;
  private readonly top: HTMLElement;
  private readonly compass: HTMLElement;
  private readonly ticks: { el: HTMLElement; bearing: number }[] = [];
  private readonly castleMark: HTMLElement;
  private readonly landmarkMarks: HTMLElement[] = [];
  private readonly raidMark: HTMLElement;
  private readonly sanctuary: HTMLElement;
  private readonly best: HTMLElement;
  private readonly skill: HTMLElement;
  private readonly barEnd: HTMLElement;
  private readonly barText: HTMLElement;
  private readonly goldText: HTMLElement;
  /** 골드 표시의 금화 그림(금화 연출의 과녁) */
  readonly coin: HTMLElement;
  private readonly treeIcon: HTMLElement;
  private readonly runBox: HTMLElement;
  private readonly killsText: HTMLElement;
  private readonly runGoldText: HTMLElement;
  private readonly fast: HTMLElement;
  private readonly crosshair: HTMLElement;
  private aimShown: 'level' | 'ground' | 'sky' | null = null;
  private readonly bottom: HTMLElement;
  private readonly chargeFill: HTMLElement;
  private readonly slots: Record<ClassId, { box: HTMLElement; sub: HTMLElement }>;
  private readonly toastEl: HTMLElement;
  private readonly alertEl: HTMLElement;
  private readonly raidArrow: HTMLElement;
  private readonly burstLayer: HTMLElement;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private lastFacesCastle: boolean | null = null;
  private lastBearing = 0;

  constructor(parent: HTMLElement, private readonly cfg: HudConfig) {
    this.root = el('div', 'hud', parent);

    // 상단: 방위 띠 + 거리 바
    this.top = el('div', 'hud-top', this.root);
    this.compass = el('div', 'hud-compass', this.top);
    const letters: Record<number, string> = { 0: '북', 90: '동', 180: '남', 270: '서' };
    for (let deg = 0; deg < 360; deg += TICK_STEP) {
      const t = el('div', letters[deg] ? 'hud-tick hud-tick-major' : deg % 45 === 0 ? 'hud-tick hud-tick-mid' : 'hud-tick', this.compass);
      if (letters[deg]) el('span', 'hud-letter', t).textContent = letters[deg];
      this.ticks.push({ el: t, bearing: deg * DEG });
    }
    this.castleMark = el('div', 'hud-mark hud-mark-castle', this.compass, ICON.castle);
    this.raidMark = el('div', 'hud-mark hud-mark-raid', this.compass, '<span>!</span>');
    el('div', 'hud-compass-centre', this.compass);

    const bar = el('div', 'hud-bar', this.top);
    el('div', 'hud-bar-home', bar, ICON.house);
    const track = el('div', 'hud-track', bar);
    this.sanctuary = el('div', 'hud-sanctuary', track);
    for (const w of cfg.wards) setLeft(el('div', 'hud-ward', track), barPosition(w, cfg.maxDistance));
    this.best = el('div', 'hud-best', track);
    el('span', 'hud-best-label', this.best).textContent = '최고';
    this.skill = el('div', 'hud-skill', track);
    this.barEnd = el('div', 'hud-bar-end', bar);
    this.barText = el('div', 'hud-bar-text', this.top);

    // 우측 상단: 골드
    const right = el('div', 'hud-right', this.root);
    const goldLine = el('div', 'hud-gold', right);
    this.coin = el('span', 'hud-coin', goldLine);
    this.goldText = el('span', 'hud-gold-text', goldLine);
    this.treeIcon = el('div', 'hud-tree', right, ICON.tree);
    this.treeIcon.setAttribute('role', 'button');
    this.treeIcon.setAttribute('aria-label', '스킬트리');
    el('span', 'hud-tree-key', this.treeIcon).textContent = 'T';
    this.treeIcon.addEventListener('pointerdown', (e) => { e.preventDefault(); cfg.onTree?.(); });
    this.runBox = el('div', 'hud-run', right);
    this.killsText = el('span', '', this.runBox);
    this.runGoldText = el('span', 'hud-run-gold', this.runBox);

    this.fast = el('div', 'hud-fast', this.root);
    this.raidArrow = el('div', 'hud-raid-arrow', this.root, '<span>!</span>');
    this.crosshair = el('div', 'hud-crosshair', this.root);

    // 하단: 차지 게이지 + 직업 슬롯
    this.bottom = el('div', 'hud-bottom', this.root);
    const charge = el('div', 'hud-charge', this.bottom);
    this.chargeFill = el('div', 'hud-charge-fill', el('div', 'hud-charge-track', charge));
    const row = el('div', 'hud-slots', this.bottom);
    const slots = {} as Record<ClassId, { box: HTMLElement; sub: HTMLElement }>;
    CLASS_ORDER.forEach((c, i) => {
      const box = el('div', `hud-slot hud-slot-${c}`, row);
      box.setAttribute('role', 'button');
      box.setAttribute('aria-label', CLASS_LABEL[c]);
      el('span', `hud-slot-icon portrait portrait-${c}`, box);
      slots[c] = { box, sub: el('span', 'hud-slot-sub', box) };
      el('span', 'hud-slot-key', box).textContent = String(i + 1);
      el('span', 'hud-slot-star', box).textContent = '★';
      // 캔버스가 아니므로 발사로 새지 않는다(전파는 막지 않는다: Input이 눌린 마우스 버튼을 따라간다)
      box.addEventListener('pointerdown', (e) => { e.preventDefault(); cfg.onSlot?.(i); });
    });
    this.slots = slots;

    this.toastEl = el('div', 'hud-toast', this.root);
    this.alertEl = el('div', 'hud-alert', this.root);
    this.burstLayer = el('div', 'hud-burst-layer', this.root);
  }

  update(v: HudView): void {
    setShown(this.root, v.phase !== 'hidden');
    if (v.phase === 'hidden') return;
    const yard = v.phase === 'yard';
    // 깨진 방위(NaN·무한)가 오면 마지막 정상 방위를 쓴다
    if (Number.isFinite(v.bearing)) this.lastBearing = v.bearing;
    const bearing = this.lastBearing;

    // 방위 띠
    for (const t of this.ticks) {
      const p = stripPosition(t.bearing, bearing);
      setShown(t.el, p !== null);
      if (p !== null) setLeft(t.el, p);
    }
    this.placeMark(this.castleMark, 0, bearing);
    while (this.landmarkMarks.length < v.landmarks.length) {
      this.landmarkMarks.push(el('div', 'hud-mark hud-mark-landmark', this.compass));
    }
    this.landmarkMarks.forEach((m, i) => {
      const l = v.landmarks[i];
      if (!l) { setShown(m, false); return; }
      if (m.dataset.kind !== l.kind) { m.dataset.kind = l.kind; m.innerHTML = ICON[l.kind]; }
      m.classList.toggle('reachable', l.reachable);
      this.placeMark(m, l.bearing, bearing);
    });
    setShown(this.raidMark, v.raidBearing !== null);
    // 습격 화살표: 조준점 둘레에서 가장 가까운 몬스터 쪽(위 = 지금 보는 방향, 오른쪽 = 시계 방향)
    const arrow = yard && v.raidBearing !== null && !v.raid;
    setShown(this.raidArrow, arrow);
    if (arrow) {
      const t = `translate(-50%, -50%) rotate(${bearingDelta(v.raidBearing ?? 0, bearing).toFixed(3)}rad)`;
      if (this.raidArrow.style.transform !== t) this.raidArrow.style.transform = t;
    }
    if (v.raidBearing !== null) {
      // 보이는 범위 밖이면 그쪽 끝 안쪽에 화살표와 함께 붙여 방향을 알린다
      const d = bearingDelta(v.raidBearing, bearing);
      const p = stripPosition(v.raidBearing, bearing);
      setLeft(this.raidMark, p ?? (d < 0 ? 0.06 : 0.94));
      this.raidMark.classList.toggle('edge-left', p === null && d < 0);
      this.raidMark.classList.toggle('edge-right', p === null && d >= 0);
    }

    // 거리 바
    const max = this.cfg.maxDistance;
    this.sanctuary.style.width = `${(barPosition(v.sanctuaryRadius, max) * 100).toFixed(2)}%`;
    setShown(this.best, v.bestDistance > 0);
    setLeft(this.best, barPosition(v.bestDistance, max));
    const flying = v.phase === 'run' && v.skillDistance !== null && Number.isFinite(v.skillDistance);
    setShown(this.skill, flying);
    if (flying) setLeft(this.skill, barPosition(v.skillDistance ?? 0, max));
    const castle = facesCastle(bearing);
    if (castle !== this.lastFacesCastle) {
      this.lastFacesCastle = castle;
      this.barEnd.innerHTML = castle ? ICON.castle : '<span>세상의 끝</span>';
      this.barEnd.classList.toggle('castle', castle);
    }
    const raid = v.raid ?? null;
    this.top.classList.toggle('raid', raid !== null);
    this.bottom.classList.toggle('raid', raid !== null);
    this.compass.style.visibility = raid ? 'hidden' : '';
    setText(this.barText, raid
      ? `${formatNumber(raid.left)}마리 · ${formatDistance(raid.distance)} · ${raid.fence ? `울타리 ${Math.ceil(raid.fence * 100)}%` : `집 ${Math.ceil(raid.house * 100)}%`}`
      : flying
        ? `${formatDistance(v.skillDistance ?? 0)} / ${formatDistance(max)}`
        : `최고 ${formatDistance(v.bestDistance)} / ${formatDistance(max)}`);

    // 골드·판 중 기록·빨리 감기
    setText(this.goldText, formatNumber(v.gold));
    setShown(this.treeIcon, yard && !v.raid);
    this.treeIcon.classList.toggle('glow', v.canBuy === true);
    setShown(this.runBox, v.run !== null);
    if (v.run) {
      setText(this.killsText, `처치 ${formatNumber(v.run.kills)}`);
      setText(this.runGoldText, `골드 +${formatNumber(v.run.gold)}`);
    }
    const ff = v.fastForward > 1.01;
    setShown(this.fast, ff);
    if (ff) setText(this.fast, `빨리 감기 ×${Math.round(v.fastForward * 10) / 10}`);

    // 마당 전용: 조준점·차지·슬롯
    setShown(this.crosshair, yard && !v.raid);    // 습격은 위에서 보므로 조준점·화살표 대신 안내선
    const aim = v.aim ?? 'level';
    if (aim !== this.aimShown) {
      this.aimShown = aim;
      this.crosshair.classList.toggle('aim-ground', aim === 'ground');
      this.crosshair.classList.toggle('aim-sky', aim === 'sky');
    }
    setShown(this.bottom, yard);
    if (!yard) return;
    const c = Math.min(1, Math.max(0, Number.isFinite(v.charge) ? v.charge : 0));
    this.chargeFill.style.width = `${(c * 100).toFixed(1)}%`;
    this.chargeFill.classList.toggle('full', c >= 1);
    for (const cls of CLASS_ORDER) {
      const s = this.slots[cls];
      const state = !v.unlocked.includes(cls) ? 'locked' : v.cleaning.includes(cls) ? 'cleaning' : 'active';
      if (s.box.dataset.state !== state) {
        s.box.dataset.state = state;
        (s.box.firstChild as HTMLElement).innerHTML = state === 'locked' ? ICON.lock : state === 'cleaning' ? ICON.broom : '';
      }
      s.box.classList.toggle('main', cls === v.main);
      s.box.classList.toggle('fresh', cls !== v.main && (v.fresh?.includes(cls) ?? false));
      const cool = state === 'active' ? v.cooldowns[cls] : undefined;
      const joined = state === 'active' && v.joined.includes(cls);
      s.box.classList.toggle('cooling', cool !== undefined);
      if (cool) s.box.style.setProperty('--wait', `${(cool.left * 360).toFixed(1)}deg`);
      s.box.classList.toggle('ready', state === 'active' && v.ready.includes(cls));
      s.box.classList.toggle('joined', joined);
      setText(s.sub, state === 'cleaning' ? formatSeconds(v.cleanupRemaining) 
        : cool ? formatSeconds(cool.seconds) : '');
    }
  }

  /** 화면 가운데 위쪽에 잠깐 뜨는 알림. 새 알림이 오면 바꿔 단다. */
  toast(text: string, seconds = 2.6): void {
    this.toastEl.textContent = text;
    this.toastEl.classList.add('on');
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toastEl.classList.remove('on'), seconds * 1000);
  }

  /** 화면 가운데의 크고 붉은 경고(습격!). null이면 걷는다(게임이 자기 시간으로 정한다). */
  alert(text: string | null): void {
    if (text !== null) this.alertEl.textContent = text;
    this.alertEl.classList.toggle('on', text !== null);
  }

  /** 이벤트 대상을 처음 잡았을 때의 큰 골드 연출. 튀어나와 머물다가 마지막 0.6초 동안 떠오르며 사라진다. */
  goldBurst(gold: number, label: string, seconds = 2.6): void {
    const b = el('div', 'hud-burst', this.burstLayer);
    el('div', 'hud-burst-gold', b).textContent = `+${formatNumber(gold)}`;
    el('div', 'hud-burst-label', b).textContent = label;
    setTimeout(() => b.classList.add('out'), Math.max(0, seconds - 0.6) * 1000);
    setTimeout(() => b.remove(), seconds * 1000);
  }

  dispose(): void {
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.root.remove();
  }

  private placeMark(m: HTMLElement, bearing: number, view: number): void {
    const p = stripPosition(bearing, view);
    setShown(m, p !== null);
    if (p !== null) setLeft(m, p);
  }
}
