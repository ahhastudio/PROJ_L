import { bindAria, bindText, tr } from '../i18n';
// 유물 선반: 40개를 등급별 선반에 올려 둔다. 얻은 유물은 그림·이름·효과, 못 얻은 유물은 그림자와 어디서 얻는지.
// 전설 유물은 짧은 이야기도 보여 준다. 메뉴 화면(지도처럼 게임을 멈추고 덮는다).
import './codex.css';
import './quilt.css';
import './shelf.css';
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
/** 아직 안 본 유물의 수. 유물이 하나도 없으면 undefined(빨랫줄에 유물 메뉴가 없다). */
export function relicsUnseen(p: Progress, data: GameData): number | undefined {
  const owned = ownedRelics(p, data);
  if (!owned.length) return undefined;
  return p.codexRead ? owned.filter(r => !p.codexRead!.includes(r.id)).length : Math.max(0, owned.length - (p.codexSeen ?? 0));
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
  const img = el('img', 'shelf-icon', parent);
  img.alt = '';
  img.draggable = false;
  img.src = ICON_DIR + def.file;
  img.addEventListener('error', () => { img.replaceWith(el('span', 'shelf-icon shelf-icon-missing')); }, { once: true });
}

/** 선반에 올린 유물 전부의 효과를 합쳐 보여 준다. */
export function shelfTotals(p: Progress, data: GameData): [label: string, value: string][] {
  const all = ownedRelics(p, data).flatMap(r => r.effects);
  const times = (stat: string) => '×' + Number(all.filter(e => e.stat === stat && e.op === 'mul').reduce((k, e) => k * e.value, 1).toFixed(2));
  const crit = all.filter(e => e.stat === 'crit.chance').reduce((sum, e) => sum + e.value, 0);
  return [['Power', times('sword.power')], ['Gold', times('goldMult')], ['Crit chance', Math.round(crit * 100) + '%'], ['Charge time', times('chargeTime')]];
}

/** 선반의 줄: 넓은 화면은 전설과 영웅이 한 줄을 나누고 흔한 유물은 열 개씩, 좁은 화면은 다섯 개씩 선다. */
export function shelfRows(entries: readonly CodexEntry[], perRow: number): CodexEntry[][] {
  return [...RARITY_ORDER].reverse().flatMap(rarity => {
    const all = entries.filter(e => e.def.rarity === rarity), rows: CodexEntry[][] = [];
    for (let i = 0; i < all.length; i += perRow) rows.push(all.slice(i, i + perRow));
    return rows;
  });
}

type Filter = 'all' | 'have' | 'miss';
const FILTERS: [Filter, string][] = [['all', 'Everything'], ['have', 'Found'], ['miss', 'Still missing']];

/** 유물 선반. 얻은 유물은 선반에 서 있고, 못 얻은 것은 그림자와 얻는 곳만 보인다. */
export class Codex {
  readonly el: HTMLDialogElement;
  onDismiss: () => void = () => this.close();
  /** 이 유물의 자리가 지도에 나와 있는가, 그리고 그 자리를 지도에서 보여 주기 */
  onMap: (def: RelicDef) => boolean = () => false;
  onShow: (def: RelicDef) => void = () => {};
  private readonly count: HTMLElement;
  private readonly wall: HTMLElement;
  private readonly detail: HTMLElement;
  private readonly next: HTMLButtonElement;
  private readonly chips: HTMLButtonElement[];
  private readonly things = new Map<string, HTMLButtonElement>();
  private readonly narrow = window.matchMedia('(max-width:700px)');
  private entries: CodexEntry[] = [];
  private rows: CodexEntry[][] = [];
  private filter: Filter = 'all';
  private picked = '';
  private progress?: Progress;

  constructor(parent: HTMLElement, private readonly data: GameData) {
    this.el = el('dialog', 'shelf-page q-page', parent);
    bindAria(this.el, 'Relic shelf');
    const head = el('header', 'q-top', this.el);
    const out = el('button', 'q-out shelf-close', head);
    out.type = 'button';
    bindText(el('span', '', out), 'Back');
    el('span', 'q-key', out).textContent = 'Esc';
    out.addEventListener('click', () => this.onDismiss());
    bindText(el('h1', '', head), 'Relic shelf');
    this.count = el('span', 'q-sub q-num', head);
    const body = el('div', 'shelf-body', this.el);
    const left = el('div', 'shelf-wall', body);
    const chips = el('div', 'shelf-chips', left);
    this.chips = FILTERS.map(([key, name]) => {
      const b = el('button', 'q-plain', chips);
      b.type = 'button';
      bindText(b, name);
      b.addEventListener('click', () => { this.filter = key; this.mark(); });
      return b;
    });
    this.next = el('button', 'q-plain shelf-next', chips);
    this.next.type = 'button';
    this.next.addEventListener('click', () => this.showRecent());
    this.wall = el('div', 'shelf-rows', left);
    this.detail = el('aside', 'shelf-side q-cloth q-side', body);
    this.el.addEventListener('cancel', (e) => { e.preventDefault(); this.onDismiss(); });
    this.el.addEventListener('keydown', e => this.arrow(e));
    this.narrow.addEventListener('change', () => { if (this.isOpen) { this.build(); this.mark(); } });
  }

  get isOpen(): boolean { return this.el.open; }

  open(p: Progress): void {
    syncJournal(p, this.data);
    this.progress = p;
    this.filter = 'all';
    this.entries = codexEntries(p, this.data);
    this.count.textContent = tr('{0} of {1} found', this.entries.filter((e) => e.owned).length, this.entries.length);
    this.build();
    this.el.showModal();
    this.showRecent();
  }

  close(): void { this.el.close(); }

  private build(): void {
    this.rows = shelfRows(this.entries, this.narrow.matches ? 5 : 10);
    this.wall.replaceChildren();
    this.things.clear();
    let labelled = '';
    for (const row of this.rows) {
      const { rarity } = row[0].def, shelf = el('div', `shelf shelf-${rarity}${row.length > 5 ? '' : ' half'}`, this.wall);
      for (const { def, owned } of row) {
        const b = el('button', 'thing' + (owned ? ' owned' : ''), shelf);
        b.type = 'button';
        b.dataset.id = def.id;
        b.setAttribute('aria-label', tr(owned ? def.name : 'Unknown relic'));
        relicIcon(def, b);
        if (owned && !this.progress!.codexRead!.includes(def.id)) { b.classList.add('unread'); el('span', 'thing-new', b, 'NEW'); }
        b.addEventListener('click', () => this.pick(def.id));
        this.things.set(def.id, b);
      }
      if (labelled === rarity) continue;
      labelled = rarity;
      const all = this.entries.filter(e => e.def.rarity === rarity);
      el('span', 'shelf-cap q-num', shelf).textContent = `${tr(RARITY_NAME[rarity])} ${all.filter(e => e.owned).length}/${all.length}`;
    }
  }

  /** 좌우는 선반을 따라, 위아래는 이웃 선반에서 가장 가까운 자리로 간다. */
  private arrow(e: KeyboardEvent): void {
    const order = this.rows.flat(), i = order.findIndex(x => x.def.id === this.picked);
    let to: CodexEntry | undefined;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') to = order[(i + (e.key === 'ArrowLeft' ? order.length - 1 : 1)) % order.length];
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      const at = this.things.get(this.picked)!.getBoundingClientRect(), x = at.left + at.width / 2, up = e.key === 'ArrowUp';
      let best = Infinity;
      for (const entry of order) {
        const r = this.things.get(entry.def.id)!.getBoundingClientRect(), dy = up ? at.top - r.top : r.top - at.top;
        if (dy < at.height / 2) continue;
        const cost = dy * 4 + Math.abs(r.left + r.width / 2 - x);
        if (cost < best) { best = cost; to = entry; }
      }
    } else return;
    e.preventDefault();
    if (to) this.reach(to.def.id);
  }

  private reach(id: string): void {
    this.pick(id);
    const thing = this.things.get(id)!;
    thing.focus({ preventScroll: true });
    thing.scrollIntoView({ block: 'nearest' });
  }

  private showRecent(): void {
    this.reach(latestUnread(this.progress!) ?? (this.picked || (this.entries.find(e => e.owned) ?? this.entries[0]).def.id));
  }

  /** 고른 유물, 고르기 단추, 안 본 유물의 수를 맞춘다. */
  private mark(): void {
    for (const { def, owned } of this.entries) {
      const b = this.things.get(def.id)!;
      b.classList.toggle('picked', def.id === this.picked);
      b.classList.toggle('dim', this.filter !== 'all' && owned !== (this.filter === 'have'));
    }
    this.chips.forEach((b, i) => b.setAttribute('aria-pressed', String(FILTERS[i][0] === this.filter)));
    const left = this.wall.querySelectorAll('.unread').length;
    this.next.hidden = !left;
    this.next.textContent = tr('New  ·  {0}', left) + '   ›';
  }

  private pick(id: string): void {
    this.picked = id;
    const { def, owned } = this.entries.find(e => e.def.id === id)!, p = this.progress!;
    if (owned && !p.codexRead!.includes(id)) {
      p.codexRead!.push(id);
      p.codexSeen = p.codexRead!.length;
    }
    const thing = this.things.get(id)!;
    thing.classList.remove('unread');
    thing.querySelector('.thing-new')?.remove();
    this.mark();
    this.detail.replaceChildren();
    const scroll = el('div', 'q-scroll', this.detail);
    const stand = el('div', `shelf-stand shelf-${def.rarity}${owned ? ' owned' : ''}`, scroll);
    relicIcon(def, stand);
    el('h2', '', scroll, owned ? def.name : '???');
    el('span', `shelf-tier shelf-${def.rarity}`, scroll, RARITY_NAME[def.rarity]);
    if (owned) {
      el('p', 'shelf-desc', scroll, def.desc);
      el('small', 'shelf-active', scroll, '✓  Always active');
      if (def.lore) el('p', 'shelf-lore', scroll, def.lore);
    }
    el('p', 'shelf-hint', scroll, def.hint);
    if (!owned) {
      el('small', 'shelf-active', scroll, 'Manual full charge or team attack required.');
      if (this.onMap(def)) {
        const b = el('button', 'q-big shelf-show', this.detail, 'Show on map');
        b.type = 'button';
        b.addEventListener('click', () => this.onShow(def));
      }
    }
    const sum = el('dl', 'shelf-sum', this.detail);
    el('dt', 'shelf-sum-title', sum, 'Everything on the shelf');
    for (const [label, value] of shelfTotals(p, this.data)) { el('dt', '', sum, label); el('dd', 'q-num', sum).textContent = value; }
  }
}
