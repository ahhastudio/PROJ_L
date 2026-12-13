// 최고 기록과 엔딩 패널.
// 패널은 화면 가운데에서 위아래로 펼쳐지는 양피지 두루마리(CSS만)이고, 펼쳐진 뒤 항목이 차례로 나타난다.
// 아무 곳이나 누르거나 Space·Enter·Esc로 닫는다(포인터 잠금 중의 클릭도 창으로 올라오므로 닫힌다).
// 닫힘은 onDone으로만 알린다: 게임 입력 재개는 부르는 쪽이 다음 프레임에 한다.
import './result.css';
import { ICON } from './hud';
import { formatDistance, formatNumber, formatPlayTime } from './format';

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

  /** 엔딩: 총 판 수와 플레이 시간, [계속하기]. 뒤의 침실이 보이게 아래쪽에 띄운다. */
  showEnding(e: EndingInfo, onDone: () => void): void {
    const card = this.begin('ending');
    el('div', 'result-best', card, 'The End');
    el('div', 'result-title', card, 'Demon Lord Defeated!');
    const rows = el('dl', 'result-rows', card);
    const row = (k: string, v: string) => { el('dt', '', rows, k); el('dd', '', rows, v); };
    row('Runs', formatNumber(e.runs));
    row('Play time', formatPlayTime(e.playSeconds));
    this.finish(card, ICON.play, onDone);
  }

  /** 새 최고 기록: 거리와 보너스 골드. 누르면 닫힌다(그 뒤에 잠드는 화면으로). */
  showBest(distance: number, bonus: number, onDone: () => void, regions: string[] = []): void {
    const card = this.begin('');
    if (regions.length) el('div', 'result-region', card, 'Discovered  ·  ' + regions.join(' / '));
    el('div', 'result-best', card, 'New Best!');
    el('div', 'result-title', card, formatDistance(distance));
    const rows = el('dl', 'result-rows', card);
    el('dt', '', rows, 'Bonus');
    el('dd', '', rows, `+${formatNumber(bonus)}`);
    this.finish(card, ICON.play, onDone);
  }

  /** 지금 보이는 패널의 종류(닫혀 있으면 null). */
  get kind(): '' | 'ending' | null { return this.isOpen ? this.variant : null; }

  private variant: '' | 'ending' = '';

  /** 양피지 두루마리: 위아래 축(말린 끝) 사이에서 종이가 펼쳐진다. 돌려주는 것은 항목을 담는 종이. */
  private begin(variant: '' | 'ending'): HTMLElement {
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

  private finish(card: HTMLElement, icon: string, onDone: () => void): void {
    const next = el('button', 'result-next', card);
    next.innerHTML = icon;
    next.setAttribute('aria-label', 'Continue');
    (next as HTMLButtonElement).type = 'button';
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
