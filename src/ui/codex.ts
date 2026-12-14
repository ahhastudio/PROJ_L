// 유물 도감: 40칸을 등급별로 묶어 보여 준다. 얻은 유물은 아이콘·이름·효과, 못 얻은 유물은 실루엣과 어디서 얻는지.
// 전설 유물은 짧은 이야기도 보여 준다. 메뉴 화면(지도처럼 게임을 멈추고 덮는다).
import './codex.css';
import { ownedRelics, relicOwned } from '../sim/relics';
import type { GameData, Progress, RelicDef, RelicRarity } from '../sim/types';

export interface CodexEntry { def: RelicDef; owned: boolean }

const RARITY_ORDER: RelicRarity[] = ['common', 'rare', 'epic', 'legendary'];
const RARITY_NAME: Record<RelicRarity, string> = { common: 'Common', rare: 'Rare', epic: 'Heroic', legendary: 'Legendary' };
const ICON_DIR = 'assets/relics/';

/** 도감 칸(등급 순서). */
export function codexEntries(p: Progress, data: GameData): CodexEntry[] {
  return RARITY_ORDER.flatMap((rar) => data.relics.filter((r) => r.rarity === rar).map((def) => ({ def, owned: relicOwned(def, p) })));
}

/** 마지막으로 도감을 연 뒤 새로 얻은 유물이 있다. */
export function codexUnseen(p: Progress, data: GameData): boolean {
  return ownedRelics(p, data).length > (p.codexSeen ?? 0);
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent?.append(e);
  return e;
}

/** 아이콘 그림. 파일이 없으면 등급 색 빈칸으로 바꾼다. */
function relicIcon(def: RelicDef, parent: HTMLElement): void {
  const img = el('img', 'codex-icon', parent);
  img.alt = '';
  img.draggable = false;
  img.src = ICON_DIR + def.file;
  img.addEventListener('error', () => { img.replaceWith(el('span', 'codex-icon codex-icon-missing')); }, { once: true });
}

export class Codex {
  readonly el: HTMLDialogElement;
  onDismiss: () => void = () => this.close();
  private readonly count: HTMLElement;
  private readonly grid: HTMLElement;
  private readonly detail: HTMLElement;
  private entries: CodexEntry[] = [];
  private picked = 0;

  constructor(parent: HTMLElement, private readonly data: GameData) {
    this.el = el('dialog', 'codex', parent);
    this.el.setAttribute('aria-label', 'Relic codex');
    const head = el('div', 'codex-head', this.el);
    el('strong', 'codex-title', head, 'Relic Codex');
    this.count = el('span', 'codex-count', head);
    const close = el('button', 'codex-close', this.el, '×');
    close.type = 'button';
    close.setAttribute('aria-label', 'Close codex');
    close.addEventListener('click', () => this.onDismiss());
    const body = el('div', 'codex-body', this.el);
    this.grid = el('div', 'codex-grid', body);
    this.detail = el('div', 'codex-detail', body);
    this.el.addEventListener('cancel', (e) => { e.preventDefault(); this.onDismiss(); });
  }

  get isOpen(): boolean { return this.el.open; }

  open(p: Progress): void {
    this.entries = codexEntries(p, this.data);
    const owned = this.entries.filter((e) => e.owned).length;
    this.count.textContent = `${owned} / ${this.entries.length}`;
    this.grid.replaceChildren();
    for (const rar of RARITY_ORDER) {
      const group = el('section', `codex-group codex-${rar}`, this.grid);
      el('h3', 'codex-group-title', group, RARITY_NAME[rar]);
      const row = el('div', 'codex-row', group);
      this.entries.forEach((entry, i) => {
        if (entry.def.rarity !== rar) return;
        const slot = el('button', `codex-slot${entry.owned ? ' owned' : ''}`, row);
        slot.type = 'button';
        slot.dataset.i = String(i);
        slot.setAttribute('aria-label', entry.owned ? entry.def.name : 'Unknown relic');
        relicIcon(entry.def, slot);
        slot.addEventListener('click', () => this.pick(i));
        slot.addEventListener('pointerenter', () => this.pick(i));
      });
    }
    const first = this.entries.findIndex((e) => e.owned);
    this.pick(first >= 0 ? first : 0);
    this.el.showModal();
  }

  close(): void { this.el.close(); }

  private pick(i: number): void {
    this.picked = i;
    for (const s of this.grid.querySelectorAll<HTMLElement>('.codex-slot')) s.classList.toggle('picked', s.dataset.i === String(i));
    const { def, owned } = this.entries[i];
    this.detail.replaceChildren();
    this.detail.className = `codex-detail codex-${def.rarity}`;
    const art = el('div', `codex-art${owned ? ' owned' : ''}`, this.detail);
    relicIcon(def, art);
    el('span', 'codex-rarity', this.detail, RARITY_NAME[def.rarity]);
    el('strong', 'codex-name', this.detail, owned ? def.name : '???');
    if (owned) el('p', 'codex-desc', this.detail, def.desc);
    el('p', 'codex-hint', this.detail, def.hint);
    if (owned && def.lore) el('p', 'codex-lore', this.detail, def.lore);
  }
}
