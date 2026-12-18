import { bindAria, bindText, tr } from '../i18n';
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

/** 구버전은 개수만 알 수 있으므로 이전에 확인한 만큼만 기존 순서로 이관한다. */
export function syncJournal(p: Progress, data: GameData): RelicDef[] {
  const owned = ownedRelics(p, data);
  p.codexRead ??= owned.slice(0, p.codexSeen ?? 0).map(r => r.id);
  const order = p.codexOrder ??= [];
  const found = owned.filter(r => !order.includes(r.id));
  order.push(...found.map(r => r.id));
  return found;
}

export function latestUnread(p: Progress): string | undefined {
  return p.codexOrder?.slice().reverse().find(id => !p.codexRead?.includes(id));
}
export function codexUnseen(p: Progress, data: GameData): boolean {
  if (p.codexRead) return data.relics.some(r => !p.codexRead!.includes(r.id) && relicOwned(r, p));
  return ownedRelics(p, data).length > (p.codexSeen ?? 0);
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = tr(text);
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
  private picked = -1;
  private progress?: Progress;
  private readonly next: HTMLButtonElement;

  constructor(parent: HTMLElement, private readonly data: GameData) {
    this.el = el('dialog', 'codex', parent);
    bindAria(this.el, 'Relic codex');
    const head = el('div', 'codex-head', this.el);
    bindText(el('strong', 'codex-title', head), 'Relic Codex');
    this.count = el('span', 'codex-count', head);
    this.next = el('button', 'journal-next', head);
    this.next.type = 'button';
    this.next.addEventListener('click', () => this.showRecent());
    const close = el('button', 'codex-close', head, '×');
    close.type = 'button';
    bindAria(close, 'Close codex');
    close.addEventListener('click', () => this.onDismiss());
    const body = el('div', 'codex-body', this.el);
    this.grid = el('div', 'codex-grid', body);
    this.detail = el('div', 'codex-detail', body);
    this.el.addEventListener('cancel', (e) => { e.preventDefault(); this.onDismiss(); });
  }

  get isOpen(): boolean { return this.el.open; }

  open(p: Progress): void {
    syncJournal(p, this.data);
    this.progress = p;
    this.entries = codexEntries(p, this.data);
    const owned = this.entries.filter((e) => e.owned).length;
    this.count.textContent = `${owned} / ${this.entries.length}`;
    this.grid.replaceChildren();
    for (const rar of RARITY_ORDER) {
      const group = el('section', `codex-group codex-${rar}`, this.grid);
      const inGroup = this.entries.filter(e => e.def.rarity === rar);
      const title = el('h3', 'codex-group-title', group, RARITY_NAME[rar]);
      el('span', '', title, inGroup.filter(e => e.owned).length + ' / ' + inGroup.length);
      const row = el('div', 'codex-row', group);
      this.entries.forEach((entry, i) => {
        if (entry.def.rarity !== rar) return;
        const slot = el('button', `codex-slot${entry.owned ? ' owned' : ''}`, row);
        slot.type = 'button';
        slot.dataset.i = String(i);
        slot.dataset.badge = tr('NEW');
        slot.setAttribute('aria-label', tr(entry.owned ? entry.def.name : 'Unknown relic'));
        relicIcon(entry.def, slot);
        slot.addEventListener('click', () => this.pick(i));
        slot.classList.toggle('unread', entry.owned && !p.codexRead!.includes(entry.def.id));
        slot.addEventListener('keydown', e => {
          const delta = this.step(slot, row, e.key);
          if (!delta) return;
          e.preventDefault();
          const target = this.grid.querySelector<HTMLButtonElement>('[data-i="' + (i + delta) + '"]');
          if (target) { target.focus(); this.pick(i + delta); }
        });
      });
    }
    this.el.showModal();
    this.showRecent();
  }

  close(): void { this.el.close(); }

  private step(slot: HTMLElement, row: HTMLElement, key: string): number {
    if (key === 'ArrowLeft' || key === 'ArrowRight') return key === 'ArrowLeft' ? -1 : 1;
    if (!['ArrowUp', 'ArrowDown'].includes(key)) return 0;
    const columns = getComputedStyle(row).gridTemplateColumns.split(' ').length;
    const previous = key === 'ArrowUp';
    const index = Array.from(row.children).indexOf(slot);
    if (previous && index < columns) return -index - 1;
    if (!previous && index + columns >= row.children.length) return row.children.length - index;
    return previous ? -columns : columns;
  }

  private showRecent(): void {
    const recent = this.entries.findIndex(e => e.def.id === latestUnread(this.progress!));
    const first = this.entries.findIndex(e => e.owned);
    const i = recent >= 0 ? recent : this.picked >= 0 ? this.picked : Math.max(0, first);
    this.pick(i);
    const slot = this.grid.querySelector<HTMLButtonElement>('.picked')!;
    slot.focus({ preventScroll: true });
    slot.scrollIntoView({ block: 'nearest' });
  }

  private pick(i: number): void {
    this.picked = i;
    for (const s of this.grid.querySelectorAll<HTMLElement>('.codex-slot')) s.classList.toggle('picked', s.dataset.i === String(i));
    const { def, owned } = this.entries[i];
    const p = this.progress!;
    if (owned && !p.codexRead!.includes(def.id)) {
      p.codexRead!.push(def.id);
      p.codexSeen = p.codexRead!.length;
    }
    this.grid.querySelector('.picked')?.classList.remove('unread');
    const left = this.grid.querySelectorAll('.unread').length;
    this.next.hidden = !left;
    this.next.textContent = tr('New  ·  {0}', left) + '   ›';
    this.detail.scrollTop = 0;
    this.detail.replaceChildren();
    this.detail.className = `codex-detail codex-${def.rarity}`;
    const art = el('div', `codex-art${owned ? ' owned' : ''}`, this.detail);
    relicIcon(def, art);
    el('span', 'codex-rarity', this.detail, RARITY_NAME[def.rarity]);
    el('strong', 'codex-name', this.detail, owned ? def.name : '???');
    if (owned) {
      el('p', 'codex-desc', this.detail, def.desc);
      el('small', 'codex-equipped', this.detail, '✓  Always active');
    }
    el('p', 'codex-hint', this.detail, def.hint);
    if (!owned) el('small', 'codex-equipped', this.detail, 'Manual full charge or team attack required.');
    if (owned && def.lore) el('p', 'codex-lore', this.detail, def.lore);
  }
}
