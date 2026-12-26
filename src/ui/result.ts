import { currentLanguage, tr } from '../i18n';
// 최고 기록과 엔딩 패널.
// 최고 기록은 빨랫줄에 널린 천이 떨어져 걸리고, 엔딩은 위아래로 펼쳐지는 양피지 두루마리에 항목이 차례로 나타난다.
// 아무 곳이나 누르거나 Space·Enter·Esc로 닫는다(포인터 잠금 중의 클릭도 창으로 올라오므로 닫힌다).
// 닫힘은 onDone으로만 알린다: 게임 입력 재개는 부르는 쪽이 다음 프레임에 한다.
import './result.css';
import './quilt.css';
import './record.css';
import type { ClassId } from '../sim/types';
import { skillEmblem } from './skill-icons';
import { ICON } from './hud';
import { formatDistance, formatNumber, formatPlayTime } from './format';

export interface RunReport {
  distance: number;
  previous: number;
  kills: number;
  loot: number;
  bestBonus: number;
  regionBonus: number;
  regions: string[];
  heroes: readonly ClassId[];
  attack?: string;
}

/** 정산은 한 판 단위로 읽을 수 있도록 정수부를 모두 표시한다. */
export function reportAmount(n: number): string {
  return n >= 1e12 ? formatNumber(n) : Math.floor(Math.max(0, n)).toLocaleString(currentLanguage());
}

export function reportTotal(run: RunReport): number {
  return run.loot + run.bestBonus + run.regionBonus;
}

/** 줄자의 눈금 간격(m): 전체에 숫자가 네다섯 개 놓이는 1·2·5 단위 */
export function tapeStep(length: number): number {
  const raw = Math.max(length, 5) / 5, unit = 10 ** Math.floor(Math.log10(raw)), n = raw / unit;
  return (n < 1.5 ? 1 : n < 3.5 ? 2 : n < 7.5 ? 5 : 10) * unit;
}

const INK = '#1d1420';
/** 노란 줄자를 shown(0..1)만큼 편다. */
function drawTape(c: HTMLCanvasElement, distance: number, previous: number, shown: number): void {
  const k = Math.min(window.devicePixelRatio || 1, 2), W = c.clientWidth, H = c.clientHeight, g = c.getContext('2d');
  if (!g || !W) return;
  if (c.width !== Math.round(W * k)) { c.width = Math.round(W * k); c.height = Math.round(H * k); }
  const u = H / 92, top = 28 * u, h = 34 * u, length = distance * 1.12, x0 = 4, X = (m: number) => x0 + m / length * (W - 8);
  const font = (px: number) => `800 ${Math.max(10, px * u)}px system-ui, sans-serif`;
  g.setTransform(k, 0, 0, k, 0, 0);
  g.clearRect(0, 0, W, H);
  const x1 = X(distance * shown);
  g.fillStyle = INK; g.fillRect(x0 - 3, top - 3, x1 - x0 + 6, h + 9 * u);
  g.fillStyle = '#ffc93a'; g.fillRect(x0, top, x1 - x0, h);
  g.fillStyle = INK; g.textAlign = 'center'; g.font = font(14);
  const major = tapeStep(length), flagged = previous > 0 ? X(previous) : -1e9;
  for (let i = 1; i * major / 5 <= distance * shown; i++) {
    const m = i * major / 5, x = X(m), big = i % 5 === 0;
    g.fillRect(x - 1, top, 2, h * (big ? .46 : .24));
    if (!big) continue;
    const text = Math.round(m).toLocaleString(currentLanguage()), half = g.measureText(text).width / 2 + 3;
    if (x - half > x0 && x + half < x1 && Math.abs(x - flagged) > half) g.fillText(text, x, top + h - 4 * u);
  }
  const flag = (m: number, color: string, label: string, up: boolean) => {
    const x = X(m);
    g.fillStyle = INK; g.fillRect(x - 3, top - 5 * u, 6, h + 14 * u);
    g.fillStyle = color; g.fillRect(x - 1.5, top - 4 * u, 3, h + 11 * u);
    g.font = font(14);
    const text = tr(label), w = g.measureText(text).width + 14, tall = 20 * u, y = up ? top - 26 * u : top + h + 8 * u, cx = Math.min(W - w / 2 - 2, Math.max(w / 2 + 2, x));
    g.fillStyle = INK; g.fillRect(cx - w / 2 - 2, y - 2, w + 4, tall + 4);
    g.fillStyle = color; g.fillRect(cx - w / 2, y, w, tall);
    g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.fillText(text, cx, y + tall / 2 + 1); g.textBaseline = 'alphabetic';
  };
  if (previous > 0 && shown * distance >= previous) flag(previous, '#2f66d0', 'Last best', false);
  if (shown >= .999) flag(distance, '#e23b30', 'Now', true);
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
  if (text !== undefined) e.textContent = tr(text);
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
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
  }

  get isOpen(): boolean { return this.onDone !== null; }

  /** 엔딩: 총 판 수와 플레이 시간, [계속하기]. 뒤의 침실이 보이게 아래쪽에 띄운다. */
  showEnding(e: EndingInfo, onDone: () => void): void {
    const card = this.begin('ending');
    const crest = el('div', 'ending-crest', card);
    crest.append(skillEmblem('u_sword_archer_mage_priest'));
    el('div', 'result-best', card, 'The End');
    el('div', 'result-title', card, 'Demon Lord Defeated!');
    const rows = el('dl', 'result-rows', card);
    const row = (k: string, v: string) => { el('dt', '', rows, k); el('dd', '', rows, v); };
    row('Runs', formatNumber(e.runs));
    row('Play time', formatPlayTime(e.playSeconds));
    this.finish(card, ICON.play, onDone);
  }

  /** 빨랫줄에 널린 결과표와 줄자. 이미 지급한 골드를 출처별로 보여 준다(정산이나 저장은 하지 않는다). */
  showBest(r: RunReport, onDone: () => void): void {
    this.reset('');
    this.root.classList.add('record', 'q-page');
    this.root.insertAdjacentHTML('beforeend', '<svg class="record-rope" viewBox="0 0 1280 40" preserveAspectRatio="none" aria-hidden="true"><path d="M0 4Q640 44 1280 4"/><path d="M0 4Q640 44 1280 4"/></svg>');
    const card = el('div', 'record-card q-cloth', this.root);
    const head = el('div', 'record-head', card);
    for (const hero of r.heroes) el('span', 'portrait portrait-' + hero, head);
    el('b', 'record-action', head, r.attack ?? 'Field run');
    el('div', 'record-distance q-num', card, formatDistance(r.distance));
    const gain = Math.floor(r.distance) - Math.floor(r.previous);
    el('div', 'record-gain q-num', card, r.previous > 0 && gain > 0 ? tr('New best, {0} farther!', formatDistance(gain)) : 'New Best!');
    if (r.regions.length) el('div', 'record-region', card, tr('Discovered  ·  {0}', r.regions.map(s => tr(s)).join(' / ')));
    const tape = document.createElement('canvas');
    tape.className = 'record-tape';
    card.append(tape);
    const bill = el('div', 'record-bill', card);
    const box = (label: string, value: string) => { const b = el('div', '', bill); el('b', 'q-num', b, value); el('span', '', b, label); };
    box('Defeated', reportAmount(r.kills));
    box('Gold earned', '+' + reportAmount(r.loot));
    box('Record bonus', '+' + reportAmount(r.bestBonus));
    if (r.regionBonus) box('Region bonus', '+' + reportAmount(r.regionBonus));
    const foot = el('div', 'record-foot', card);
    const total = el('div', 'record-total', foot);
    total.setAttribute('aria-label', tr('Total gold'));
    el('span', 'hud-coin', total);
    el('strong', 'q-num', total, '+' + reportAmount(reportTotal(r)));
    const next = el('button', 'q-big record-next', foot, 'Back to bed') as HTMLButtonElement;
    this.show(next, onDone);
    this.unroll(tape, r.distance, r.previous);
  }

  /** 줄자가 이번 거리까지 풀린다. 다 풀리면 지난 기록과 이번 자리에 깃발이 선다. */
  private unroll(tape: HTMLCanvasElement, distance: number, previous: number): void {
    const start = performance.now(), still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const step = (now: number): void => {
      if (!tape.isConnected || this.root.hidden) return;
      const t = still ? 1 : Math.min(1, Math.max(0, now - start) / 1300);
      drawTape(tape, distance, previous, 1 - (1 - t) ** 3);
      if (t < 1) requestAnimationFrame(step);
    };
    step(start);
    if (!still) requestAnimationFrame(step);
  }

  /** 지금 보이는 패널의 종류(닫혀 있으면 null). */
  get kind(): '' | 'ending' | null { return this.isOpen ? this.variant : null; }

  private variant: '' | 'ending' = '';

  /** 양피지 두루마리: 위아래 축(말린 끝) 사이에서 종이가 펼쳐진다. 돌려주는 것은 항목을 담는 종이. */
  private begin(variant: '' | 'ending'): HTMLElement {
    this.reset(variant);
    const scroll = el('div', 'result-scroll', this.root);
    el('div', 'result-rod result-rod-top', scroll);
    const card = el('div', 'result-card', scroll);
    el('div', 'result-rod result-rod-bottom', scroll);
    return card;
  }

  private reset(variant: '' | 'ending'): void {
    this.hide();
    this.root.textContent = '';
    this.variant = variant;
    this.root.setAttribute('aria-label', tr(variant ? 'The End' : 'New best'));
    this.root.className = variant ? `result result-${variant}` : 'result';
  }

  private finish(card: HTMLElement, icon: string, onDone: () => void): void {
    const next = el('button', 'result-next', card) as HTMLButtonElement;
    next.innerHTML = icon;
    next.prepend(tr('Continue'));
    next.setAttribute('aria-label', tr('Continue'));
    stagger(card);
    this.show(next, onDone);
  }

  private show(next: HTMLButtonElement, onDone: () => void): void {
    next.type = 'button';
    this.root.hidden = false;
    this.onDone = onDone;
    this.openedAt = performance.now();
    next.focus({ preventScroll: true });
    next.addEventListener('click', () => { if (this.onDone === onDone) this.tryClose(); });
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
