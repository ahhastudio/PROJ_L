// 판이 끝난 뒤의 결과 패널(거리·처치·골드·최고 기록·처음 잡은 이벤트 대상), 습격 결과, 엔딩.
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

  private begin(variant: '' | 'raid-win' | 'raid-fail' | 'ending'): HTMLElement {
    this.hide();
    this.root.textContent = '';
    this.variant = variant;
    this.root.className = variant ? `result result-${variant}` : 'result';
    return el('div', 'result-card', this.root);
  }

  private finish(card: HTMLElement, button: string, touch: boolean, onDone: () => void): void {
    const next = el('button', 'result-next', card, button);
    (next as HTMLButtonElement).type = 'button';
    el('div', 'result-hint', card, touch ? `화면을 누르면 ${button}` : `클릭 · Space로 ${button}`);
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
