// 판이 끝난 뒤의 결과 패널(거리·처치·골드·최고 기록·처음 잡은 이벤트 대상), 습격 결과, 엔딩.
// 패널은 화면 가운데에서 위아래로 펼쳐지는 양피지 두루마리(CSS만)이고, 펼쳐진 뒤 항목이 차례로 나타난다.
// 판 결과에는 화면 하단에 검사가 집으로 터덜터덜 걸어오는 띠(순수 장식, 닫기를 막지 않는다)를 붙일 수 있다.
// 아무 곳이나 누르거나 Space·Enter·Esc로 닫는다(포인터 잠금 중의 클릭도 창으로 올라오므로 닫힌다).
// 닫힘은 onDone으로만 알린다: 게임 입력 재개는 부르는 쪽이 다음 프레임에 한다.
import './result.css';
import { formatDistance, formatNumber, formatPlayTime, formatSeconds } from './format';

export interface ResultInfo {
  distance: number;
  kills: number;
  gold: number;
  bestBonus: number;
  newBest: boolean;
  /** 이번 판에 처음 잡은 이벤트 대상 이름 */
  landmarks: string[];
  demonLord: boolean;
  touch: boolean;
  /** 하단 귀가 띠를 보인다(이번 판에 검사가 돌진했을 때; walkHomeShown) */
  walkHome?: boolean;
}

export interface RaidResultInfo {
  success: boolean;
  kills: number;
  /** 받은 골드(성공이면 보상 배율이 든 값) */
  gold: number;
  /** 집 정리에 불려 간 직업 이름(실패일 때) */
  cleaning: string[];
  cleanupSeconds: number;
  touch: boolean;
}

export interface EndingInfo {
  runs: number;
  /** 이번 실행에서 실제로 흐른 플레이 시간(초) */
  playSeconds: number;
  touch: boolean;
}

/** 열자마자 누르고 있던 키·손가락으로 닫히지 않게 기다리는 시간(초). */
const MIN_OPEN_SECONDS = 0.6;
const CLOSE_KEYS = new Set(['Space', 'Enter', 'NumpadEnter', 'Escape']);

function el(tag: string, cls: string, parent: HTMLElement, text?: string): HTMLElement {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent.appendChild(e);
  return e;
}

/** 펼쳐진 뒤 항목이 차례로 나타나게 순번(--i)을 매긴다: 제목·문구·버튼은 하나씩, 표는 한 줄(이름·값)씩. */
function stagger(card: HTMLElement): void {
  let i = 0;
  for (const c of Array.from(card.children) as HTMLElement[]) {
    if (c.tagName !== 'DL') { c.style.setProperty('--i', String(i++)); continue; }
    const kids = Array.from(c.children) as HTMLElement[];
    for (let j = 0; j < kids.length; j += 2) {
      for (const k of kids.slice(j, j + 2)) k.style.setProperty('--i', String(i));
      i++;
    }
  }
}

export class ResultPanel {
  private readonly root: HTMLElement;
  private onDone: (() => void) | null = null;
  private openedAt = 0;

  constructor(parent: HTMLElement) {
    this.root = el('div', 'result', parent);
    this.root.hidden = true;
  }

  get isOpen(): boolean { return this.onDone !== null; }

  show(r: ResultInfo, onDone: () => void): void {
    const card = this.begin('');
    el('div', 'result-title', card, '이번 판 결과');
    if (r.newBest) el('div', 'result-best', card, '최고 기록 갱신!');
    const rows = el('dl', 'result-rows', card);
    const row = (k: string, v: string, cls = '') => { el('dt', '', rows, k); el('dd', cls, rows, v); };
    row('거리', formatDistance(r.distance));
    row('처치', `${formatNumber(r.kills)}마리`);
    row('골드', `+${formatNumber(r.gold)}`, 'result-gold');
    if (r.bestBonus > 0) row('최고 기록 보너스', `+${formatNumber(r.bestBonus)}`, 'result-gold');
    for (const name of r.landmarks) el('div', 'result-extra', card, `처음 쓰러뜨림: ${name}`);
    if (r.demonLord) el('div', 'result-extra', card, '마왕을 쓰러뜨렸다!');
    if (r.kills === 0) el('div', 'result-extra', card, '들판의 몬스터 무리를 겨냥해 보자.');
    if (r.walkHome) this.walkStrip();
    this.finish(card, '계속', r.touch, onDone);
  }

  /** 습격 결과: 막아냈다(보상 골드) / 집이 엉망이 됐다(정리에 불려 간 직업). */
  showRaid(r: RaidResultInfo, onDone: () => void): void {
    const card = this.begin(r.success ? 'raid-win' : 'raid-fail');
    el('div', 'result-title', card, r.success ? '막아냈다!' : '집이 엉망이 됐다…');
    const rows = el('dl', 'result-rows', card);
    const row = (k: string, v: string, cls = '') => { el('dt', '', rows, k); el('dd', cls, rows, v); };
    row('처치', `${formatNumber(r.kills)}마리`);
    row(r.success ? '보상 골드' : '골드', `+${formatNumber(r.gold)}`, 'result-gold');
    if (!r.success && r.cleaning.length > 0) {
      el('div', 'result-extra', card, `집 정리: ${r.cleaning.join(', ')} (${formatSeconds(r.cleanupSeconds)})`);
    }
    if (!r.success) el('div', 'result-extra', card, '습격은 다음 판이 끝나면 다시 온다.');
    this.finish(card, '계속', r.touch, onDone);
  }

  /** 엔딩: 총 판 수와 플레이 시간, [계속하기]. 뒤의 무너지는 마왕성이 보이게 아래쪽에 띄운다. */
  showEnding(e: EndingInfo, onDone: () => void): void {
    const card = this.begin('ending');
    el('div', 'result-best', card, '엔딩');
    el('div', 'result-title', card, '마왕을 쓰러뜨렸다!');
    const rows = el('dl', 'result-rows', card);
    const row = (k: string, v: string) => { el('dt', '', rows, k); el('dd', '', rows, v); };
    row('총 판 수', `${formatNumber(e.runs)}판`);
    row('플레이 시간', formatPlayTime(e.playSeconds));
    el('div', 'result-extra', card, '계속하면 마당으로 돌아가 엔딩 없이 이어서 플레이합니다.');
    this.finish(card, '계속하기', e.touch, onDone);
  }

  /** 지금 보이는 패널의 종류(닫혀 있으면 null). */
  get kind(): '' | 'raid-win' | 'raid-fail' | 'ending' | null { return this.isOpen ? this.variant : null; }

  private variant: '' | 'raid-win' | 'raid-fail' | 'ending' = '';

  /** 양피지 두루마리: 위아래 축(말린 끝) 사이에서 종이가 펼쳐진다. 돌려주는 것은 항목을 담는 종이. */
  private begin(variant: '' | 'raid-win' | 'raid-fail' | 'ending'): HTMLElement {
    this.hide();
    this.root.textContent = '';
    this.variant = variant;
    this.root.className = variant ? `result result-${variant}` : 'result';
    const scroll = el('div', 'result-scroll', this.root);
    el('div', 'result-rod result-rod-top', scroll);
    const card = el('div', 'result-card', scroll);
    el('div', 'result-rod result-rod-bottom', scroll);
    return card;
  }

  /** 하단 귀가 띠: 왼쪽 끝 집으로 검사가 오른쪽에서 어깨를 늘어뜨리고 느릿느릿 걸어온다(CSS 그림, 누르기는 통과). */
  private walkStrip(): void {
    this.root.classList.add('result-walking');
    const strip = el('div', 'result-walk', this.root);
    strip.setAttribute('aria-hidden', 'true');
    el('div', 'walk-path', strip);
    const house = el('div', 'walk-house', strip);
    for (const part of ['walk-roof', 'walk-wall', 'walk-door']) el('i', part, house);
    el('div', 'walk-label', strip, '집으로 돌아가는 중…');
    const hero = el('div', 'walk-hero', strip);
    const body = el('div', 'walk-body', hero);
    for (const part of ['walk-sword', 'walk-leg walk-leg-back', 'walk-torso', 'walk-head', 'walk-arm', 'walk-leg walk-leg-front']) el('i', part, body);
  }

  private finish(card: HTMLElement, button: string, touch: boolean, onDone: () => void): void {
    const next = el('button', 'result-next', card, button);
    (next as HTMLButtonElement).type = 'button';
    el('div', 'result-hint', card, touch ? `화면을 누르면 ${button}` : `클릭 · Space로 ${button}`);
    stagger(card);
    this.root.hidden = false;
    this.onDone = onDone;
    this.openedAt = performance.now();
    window.addEventListener('pointerdown', this.onPointer, true);
    window.addEventListener('keydown', this.onKey, true);
  }

  /** 닫기(onDone은 부르지 않는다). */
  hide(): void {
    window.removeEventListener('pointerdown', this.onPointer, true);
    window.removeEventListener('keydown', this.onKey, true);
    this.root.hidden = true;
    this.onDone = null;
  }

  private readonly onPointer = (): void => { this.tryClose(); };

  private readonly onKey = (e: KeyboardEvent): void => {
    if (!CLOSE_KEYS.has(e.code)) return;
    e.preventDefault();
    if (!e.repeat) this.tryClose();
  };

  private tryClose(): void {
    if (!this.onDone || performance.now() - this.openedAt < MIN_OPEN_SECONDS * 1000) return;
    const done = this.onDone;
    this.hide();
    done();
  }
}
