// 스킬트리 화면. 규칙(가격·구매 가능)은 src/sim/progress.ts가 정하고, 여기서는 배치·분류·표시·조작만 한다.
// 순수 함수(layoutNodes, classifyNode, describeEffects, formatCost, clampView 등)와 DOM 없는 TreeModel은 단위 테스트 대상이고,
// TreeScreen은 그 위에 SVG/DOM을 얹은 껍데기다.
import './tree.css';
import { buyNode, canBuy, nodeCost } from '../sim/progress';
import type { Branch, GameData, NodeDef, Progress } from '../sim/types';
import { formatNumber } from './format';

/** 가격·골드 표시(1.2K · 3.4M · 1.0e15). */
export const formatCost = formatNumber;

// ---------- 배치 ----------

const GAP_X = 124;
const GAP_Y = 112;
const NODE_R = 26;
const UNLOCK_R = 36;
const PAD = 44;

export interface NodePlace { x: number; y: number; r: number; }
export interface Bounds { minX: number; minY: number; maxX: number; maxY: number; }
export interface Layout { positions: Record<string, NodePlace>; edges: { from: string; to: string }[]; bounds: Bounds; }

function isBigNode(def: NodeDef): boolean {
  return def.effects.some((e) => e.stat.startsWith('unlock.')) || def.id === 'sword_root';
}

/** pos 격자를 화면 좌표로(위가 y 음수). 직업 해금 노드는 크게. 경계에는 이름·가격 글자 자리를 포함한다. */
export function layoutNodes(nodes: NodeDef[]): Layout {
  const positions: Record<string, NodePlace> = {};
  const edges: { from: string; to: string }[] = [];
  const bounds: Bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const n of nodes) {
    const r = isBigNode(n) ? UNLOCK_R : NODE_R;
    const x = n.pos[0] * GAP_X;
    const y = n.pos[1] * GAP_Y;
    positions[n.id] = { x, y, r };
    bounds.minX = Math.min(bounds.minX, x - r - PAD);
    bounds.maxX = Math.max(bounds.maxX, x + r + PAD);
    bounds.minY = Math.min(bounds.minY, y - r - PAD);
    bounds.maxY = Math.max(bounds.maxY, y + r + PAD + 40);
    for (const from of n.requires) edges.push({ from, to: n.id });
  }
  return { positions, edges, bounds };
}

// ---------- 상태 분류 ----------

export type NodeKind = 'locked' | 'too-expensive' | 'affordable' | 'maxed';
export interface NodeState {
  kind: NodeKind;
  level: number;
  maxLevel: number;
  bought: boolean;            // 레벨 1 이상
  cost: number | null;        // 다음 레벨 가격(최대면 null)
  shortfall: number;          // 모자란 골드(살 수 있거나 잠겼으면 0)
  missing: string[];          // locked일 때 선행 후보(OR) 노드 id
}

export function classifyNode(def: NodeDef, p: Progress, data: GameData): NodeState {
  const level = p.levels[def.id] ?? 0;
  const base = { level, maxLevel: def.maxLevel, bought: level >= 1 };
  if (level >= def.maxLevel) return { ...base, kind: 'maxed', cost: null, shortfall: 0, missing: [] };
  const open = def.requires.length === 0 || def.requires.some((r) => (p.levels[r] ?? 0) >= 1);
  const cost = nodeCost(def, level);
  if (!open) return { ...base, kind: 'locked', cost, shortfall: 0, missing: [...def.requires] };
  if (canBuy(p, def.id, data)) return { ...base, kind: 'affordable', cost, shortfall: 0, missing: [] };
  return { ...base, kind: 'too-expensive', cost, shortfall: cost - p.gold, missing: [] };
}

// ---------- 글자 ----------

interface StatText { label: string; unit?: 'pct' | 'm' }
const STAT_TEXT: Record<string, StatText> = {
  chargeTime: { label: '충전 시간' }, sway: { label: '조준 흔들림' }, flightSpeed: { label: '비행 속도' },
  goldMult: { label: '골드 배율', unit: 'pct' }, autoFire: { label: '자동 발사' },
  'sword.power': { label: '검기 힘' }, 'sword.halfWidth': { label: '검기 폭', unit: 'm' },
  'archer.power': { label: '화살 힘' }, 'archer.halfWidth': { label: '화살 폭', unit: 'm' },
  'archer.pierceKeep': { label: '관통 시 힘 유지', unit: 'pct' },
  'mage.power': { label: '파이어볼 힘' }, 'mage.halfWidth': { label: '파이어볼 폭', unit: 'm' },
  'mage.radius': { label: '폭발 반경', unit: 'm' }, 'mage.pierce': { label: '관통 횟수' },
  'priest.reach': { label: '성역 거리' }, 'priest.powerSave': { label: '성역 힘 절약', unit: 'pct' },
  'priest.undeadDps': { label: '언데드 지속 피해' },
  'combo.holyBlade': { label: '성역 검기 힘 절약', unit: 'pct' }, 'combo.fireArrow': { label: '불화살 폭발', unit: 'pct' },
  'combo.shatter': { label: '불탄 적 추가 피해', unit: 'pct' },
};
const UNLOCK_NAME: Record<string, string> = { 'unlock.archer': '궁수', 'unlock.mage': '마법사', 'unlock.priest': '성직자' };

function trim(v: number, digits: number): string {
  return String(Number(v.toFixed(digits)));
}

function amount(stat: StatText, op: 'add' | 'mul', v: number): string {
  if (op === 'mul') return `×${v.toFixed(2)}`;
  const sign = v < 0 ? '-' : '+';
  const a = Math.abs(v);
  if (stat.unit === 'pct') return `${sign}${trim(a * 100, 1)}%`;
  if (stat.unit === 'm') return `${sign}${trim(a, 2)}m`;
  return `${sign}${trim(a, 2)}`;
}

/** 효과를 줄마다 "이름 현재 → 다음"으로. 최대 레벨이면 "이름 현재 (최대)". */
export function describeEffects(def: NodeDef, level: number): string[] {
  const maxed = level >= def.maxLevel;
  return def.effects.map((e) => {
    if (e.op === 'set') {
      const unlock = UNLOCK_NAME[e.stat];
      if (unlock) return maxed ? `${unlock} 합류 (최대)` : `${unlock} 합류 (아직 아님 → 합류)`;
      const label = STAT_TEXT[e.stat]?.label ?? e.stat;
      return maxed ? `${label} (최대)` : `${label} (꺼짐 → 켜짐)`;
    }
    const st = STAT_TEXT[e.stat] ?? { label: e.stat };
    const at = (lv: number) => (e.op === 'add' ? amount(st, 'add', e.value * lv) : amount(st, 'mul', e.value ** lv));
    return maxed ? `${st.label} ${at(level)} (최대)` : `${st.label} ${at(level)} → ${at(level + 1)}`;
  });
}

// ---------- 이동·확대 ----------

export interface View { scale: number; tx: number; ty: number; }   // 화면 = 세계 × scale + (tx, ty)
export interface Size { w: number; h: number; }
export const MIN_SCALE = 0.25;
export const MAX_SCALE = 3;

function clampAxis(t: number, min: number, max: number, scale: number, size: number): number {
  if ((max - min) * scale <= size) return size / 2 - ((min + max) / 2) * scale;
  return Math.min(-min * scale, Math.max(size - max * scale, t));
}

/** 배율을 한계 안으로, 내용이 화면 밖으로 밀려나지 않게 이동을 제한한다. 내용이 더 작으면 가운데. */
export function clampView(v: View, b: Bounds, size: Size): View {
  const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, v.scale));
  return { scale, tx: clampAxis(v.tx, b.minX, b.maxX, scale, size.w), ty: clampAxis(v.ty, b.minY, b.maxY, scale, size.h) };
}

/** 열 때의 뷰: 배율 1, 뿌리(세계 원점)가 화면 중앙. */
export function initialView(layout: Layout, size: Size): View {
  return clampView({ scale: 1, tx: size.w / 2, ty: size.h / 2 }, layout.bounds, size);
}

/** (px, py) 아래의 세계 좌표를 고정한 채 factor배 확대·축소. */
export function zoomAt(v: View, factor: number, px: number, py: number, b: Bounds, size: Size): View {
  const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, v.scale * factor));
  const k = scale / v.scale;
  return clampView({ scale, tx: px - (px - v.tx) * k, ty: py - (py - v.ty) * k }, b, size);
}

// ---------- 모델(DOM 없음) ----------

export interface Detail {
  id: string; title: string; desc: string; kind: NodeKind;
  level: string; cost: string | null; effects: string[];
  reason: string | null; canBuy: boolean;
}

/**
 * 선택과 구매. 계약: buySelected()는 넘겨받은 Progress에 sim의 buyNode를 직접 호출하고(골드·레벨이 바뀐다),
 * 성공했을 때만 onBuy(nodeId)를 부른다. 저장·파티 갱신은 onBuy를 받은 쪽 몫.
 */
export class TreeModel {
  selected: string | null = null;
  private progress: Progress;
  constructor(readonly data: GameData, progress: Progress, private readonly onBuy: (nodeId: string) => void) {
    this.progress = progress;
  }
  setProgress(p: Progress): void { this.progress = p; }
  getProgress(): Progress { return this.progress; }
  select(id: string | null): void { this.selected = id; }
  state(id: string): NodeState {
    return classifyNode(this.def(id), this.progress, this.data);
  }
  /** 이름을 보여도 되는 노드인가: 잠기지 않은 노드. */
  revealed(id: string): boolean { return this.state(id).kind !== 'locked'; }
  buySelected(): boolean {
    if (!this.selected) return false;
    if (!buyNode(this.progress, this.selected, this.data)) return false;
    this.onBuy(this.selected);
    return true;
  }
  detail(): Detail | null {
    if (!this.selected) return null;
    const def = this.def(this.selected);
    const s = this.state(def.id);
    const hidden = s.kind === 'locked';
    let reason: string | null = null;
    if (s.kind === 'locked') {
      reason = `먼저 필요: ${s.missing.map((m) => (this.revealed(m) ? this.def(m).name : '???')).join(' 또는 ')}`;
    } else if (s.kind === 'too-expensive') reason = `골드가 ${formatCost(s.shortfall)} 모자랍니다`;
    else if (s.kind === 'maxed') reason = '최대 레벨입니다';
    return {
      id: def.id, title: hidden ? '???' : def.name, desc: hidden ? '???' : def.desc, kind: s.kind,
      level: `${s.level} / ${s.maxLevel}`, cost: s.cost === null ? null : formatCost(s.cost),
      effects: hidden ? [] : describeEffects(def, s.level), reason, canBuy: s.kind === 'affordable',
    };
  }
  def(id: string): NodeDef {
    const d = this.data.nodes.find((n) => n.id === id);
    if (!d) throw new Error(`알 수 없는 노드: ${id}`);
    return d;
  }
}

// ---------- 화면 ----------

const SVG_NS = 'http://www.w3.org/2000/svg';
const DRAG_THRESHOLD = 6;
const BRANCH_CLASS: Record<Branch, string> = {
  sword: 'b-sword', archer: 'b-archer', mage: 'b-mage', priest: 'b-priest', combo: 'b-combo', common: 'b-common', lazy: 'b-lazy',
};

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
function svg<K extends keyof SVGElementTagNameMap>(tag: K, cls = ''): SVGElementTagNameMap[K] {
  const e = document.createElementNS(SVG_NS, tag);
  if (cls) e.setAttribute('class', cls);
  return e;
}

interface NodeView { g: SVGGElement; lvl: SVGTextElement; name: SVGTextElement; price: SVGTextElement; }

export interface TreeScreenOptions {
  parent: HTMLElement;
  data: GameData;
  progress: Progress;
  /** 구매가 성공한 뒤(Progress는 이미 바뀜) 호출. 저장·파티 갱신은 여기서. */
  onBuy: (nodeId: string) => void;
  /** 돌아가기 버튼·Esc로 닫힌 뒤 호출. close()를 코드로 부를 때는 부르지 않는다. */
  onClose: () => void;
}

export class TreeScreen {
  private readonly model: TreeModel;
  private readonly layout: Layout;
  private readonly onClose: () => void;
  private readonly root: HTMLDivElement;
  private readonly map: HTMLDivElement;
  private readonly world: SVGGElement;
  private readonly gold: HTMLElement;
  private readonly panel: HTMLElement;
  private readonly buyBtn: HTMLButtonElement;
  private readonly nodes = new Map<string, NodeView>();
  private readonly edgeEls: { line: SVGLineElement; from: string; to: string }[] = [];
  private view: View = { scale: 1, tx: 0, ty: 0 };
  private size: Size = { w: 1, h: 1 };
  private opened = false;
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private downNode: string | null = null;
  private downAt = { x: 0, y: 0 };
  private dragging = false;
  private pinchDist = 0;
  private readonly onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') { e.preventDefault(); this.requestClose(); }
  };

  constructor(o: TreeScreenOptions) {
    this.model = new TreeModel(o.data, o.progress, o.onBuy);
    this.onClose = o.onClose;
    this.layout = layoutNodes(o.data.nodes);

    this.root = el('div', 'tree-root');
    this.root.hidden = true;
    const top = el('header', 'tree-top');
    top.append(el('div', 'tree-title', '스킬 트리'));
    this.gold = el('div', 'tree-gold');
    top.append(this.gold);
    const close = el('button', 'tree-btn tree-close', '돌아가기');
    close.type = 'button';
    close.addEventListener('click', () => this.requestClose());
    top.append(close);

    const body = el('div', 'tree-body');
    this.map = el('div', 'tree-map');
    const s = svg('svg', 'tree-svg');
    this.world = svg('g');
    s.append(this.world);
    this.map.append(s);
    this.map.append(this.buildZoomButtons());
    this.panel = el('aside', 'tree-panel');
    this.buyBtn = el('button', 'tree-btn tree-buy', '구매');
    this.buyBtn.type = 'button';
    this.buyBtn.addEventListener('click', () => { if (this.model.buySelected()) this.refresh(); });
    body.append(this.map, this.panel);
    this.root.append(top, body);
    o.parent.append(this.root);

    this.buildGraph();
    this.bindMap();
    new ResizeObserver(() => { if (this.opened) this.measure(); }).observe(this.map);
  }

  get isOpen(): boolean { return this.opened; }

  /** 화면을 열고 뿌리를 중앙에. 선택은 비워진다. progress를 주면 그것으로 바꾼다(불러오기 후 등). */
  open(progress?: Progress): void {
    if (progress) this.model.setProgress(progress);
    this.model.select(null);
    this.root.hidden = false;
    this.opened = true;
    window.addEventListener('keydown', this.onKey);
    this.measure();
    this.view = initialView(this.layout, this.size);
    this.applyView();
    this.refresh();
  }

  /** 코드에서 닫기. onClose는 부르지 않는다. */
  close(): void {
    if (!this.opened) return;
    this.opened = false;
    this.root.hidden = true;
    window.removeEventListener('keydown', this.onKey);
  }

  /** 골드·레벨이 밖에서 바뀌었을 때(또는 구매 직후) 화면을 다시 그린다. */
  refresh(): void {
    const p = this.model.getProgress();
    this.gold.textContent = '';
    this.gold.append(el('span', 'tree-gold-label', '보유 골드'), el('b', 'tree-gold-num', formatCost(p.gold)));
    for (const def of this.model.data.nodes) {
      const v = this.nodes.get(def.id)!;
      const st = this.model.state(def.id);
      const hidden = st.kind === 'locked';
      v.g.setAttribute('class', `tree-node ${BRANCH_CLASS[def.branch]} k-${st.kind}${st.bought ? ' bought' : ''}${this.model.selected === def.id ? ' sel' : ''}${isBigNode(def) ? ' big' : ''}`);
      v.lvl.textContent = hidden ? '?' : st.kind === 'maxed' ? 'MAX' : `${st.level}/${st.maxLevel}`;
      v.name.textContent = hidden ? '???' : def.name;
      v.price.textContent = st.cost === null || hidden ? '' : formatCost(st.cost);
    }
    for (const e of this.edgeEls) {
      const open = (p.levels[e.from] ?? 0) >= 1;
      e.line.setAttribute('class', `tree-edge ${BRANCH_CLASS[this.model.def(e.to).branch]}${open ? ' on' : ''}`);
    }
    this.renderPanel();
  }

  private requestClose(): void {
    if (!this.opened) return;
    this.close();
    this.onClose();
  }

  private buildGraph(): void {
    const edges = svg('g');
    const nodes = svg('g');
    this.world.append(edges, nodes);
    for (const e of this.layout.edges) {
      const a = this.layout.positions[e.from];
      const b = this.layout.positions[e.to];
      const line = svg('line');
      line.setAttribute('x1', String(a.x)); line.setAttribute('y1', String(a.y));
      line.setAttribute('x2', String(b.x)); line.setAttribute('y2', String(b.y));
      edges.append(line);
      this.edgeEls.push({ line, from: e.from, to: e.to });
    }
    for (const def of this.model.data.nodes) {
      const p = this.layout.positions[def.id];
      const g = svg('g');
      g.setAttribute('transform', `translate(${p.x} ${p.y})`);
      g.dataset['id'] = def.id;
      const halo = svg('circle', 'halo'); halo.setAttribute('r', String(p.r + 7));
      const body = svg('circle', 'body'); body.setAttribute('r', String(p.r));
      const lvl = svg('text', 'lvl'); lvl.setAttribute('dy', '0.35em');
      const name = svg('text', 'name'); name.setAttribute('y', String(p.r + 17));
      const price = svg('text', 'price'); price.setAttribute('y', String(p.r + 35));
      g.append(halo, body, lvl, name, price);
      nodes.append(g);
      this.nodes.set(def.id, { g, lvl, name, price });
    }
  }

  private buildZoomButtons(): HTMLElement {
    const box = el('div', 'tree-zoom');
    const mk = (label: string, aria: string, fn: () => void) => {
      const b = el('button', 'tree-btn tree-zoom-btn', label);
      b.type = 'button';
      b.setAttribute('aria-label', aria);
      b.addEventListener('click', fn);
      box.append(b);
    };
    const zoom = (f: number) => () => {
      this.setView(zoomAt(this.view, f, this.size.w / 2, this.size.h / 2, this.layout.bounds, this.size));
    };
    mk('＋', '확대', zoom(1.3));
    mk('－', '축소', zoom(1 / 1.3));
    mk('뿌리', '뿌리로 돌아가기', () => this.setView(initialView(this.layout, this.size)));
    return box;
  }

  private renderPanel(): void {
    const d = this.model.detail();
    this.panel.textContent = '';
    const scroll = el('div', 'tree-panel-scroll');
    if (!d) {
      scroll.append(el('p', 'tree-hint', '노드를 눌러 설명을 봅니다. 끌어서 이동하고, 휠이나 두 손가락으로 확대·축소합니다.'));
      this.panel.append(scroll);
      return;
    }
    scroll.append(el('h2', 'tree-name', d.title));
    scroll.append(el('p', 'tree-desc', d.desc));
    const rows = el('dl', 'tree-rows');
    const row = (k: string, v: string) => { rows.append(el('dt', '', k), el('dd', '', v)); };
    row('레벨', d.level);
    if (d.cost !== null) row('다음 가격', `${d.cost} 골드`);
    scroll.append(rows);
    if (d.effects.length > 0) {
      const ul = el('ul', 'tree-effects');
      for (const t of d.effects) ul.append(el('li', '', t));
      scroll.append(ul);
    }
    if (d.reason) scroll.append(el('p', `tree-reason r-${d.kind}`, d.reason));
    this.panel.append(scroll);
    this.buyBtn.disabled = !d.canBuy;
    this.buyBtn.textContent = d.canBuy ? `구매 · ${d.cost} 골드` : d.kind === 'maxed' ? '최대 레벨' : '구매할 수 없음';
    this.panel.append(this.buyBtn);
  }

  // ----- 조작 -----

  private measure(): void {
    const r = this.map.getBoundingClientRect();
    this.size = { w: Math.max(1, r.width), h: Math.max(1, r.height) };
    this.setView(this.view);
  }

  private setView(v: View): void {
    this.view = clampView(v, this.layout.bounds, this.size);
    this.applyView();
  }

  private applyView(): void {
    this.world.setAttribute('transform', `translate(${this.view.tx} ${this.view.ty}) scale(${this.view.scale})`);
  }

  private local(e: { clientX: number; clientY: number }): { x: number; y: number } {
    const r = this.map.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private bindMap(): void {
    const m = this.map;
    m.addEventListener('wheel', (e) => {
      e.preventDefault();
      const p = this.local(e);
      this.setView(zoomAt(this.view, Math.exp(-e.deltaY * 0.0015), p.x, p.y, this.layout.bounds, this.size));
    }, { passive: false });

    m.addEventListener('pointerdown', (e) => {
      if ((e.target as Element).closest('.tree-zoom')) return;
      const p = this.local(e);
      this.pointers.set(e.pointerId, p);
      if (this.pointers.size === 1) {
        this.downNode = (e.target as Element).closest<SVGGElement>('.tree-node')?.dataset['id'] ?? null;
        this.downAt = p;
        this.dragging = false;
      } else if (this.pointers.size === 2) {
        this.pinchDist = this.pointerDistance();
        this.dragging = true;
        this.downNode = null;
      }
    });

    m.addEventListener('pointermove', (e) => {
      const prev = this.pointers.get(e.pointerId);
      if (!prev) return;
      const p = this.local(e);
      this.pointers.set(e.pointerId, p);
      if (this.pointers.size >= 2) {
        const dist = this.pointerDistance();
        if (this.pinchDist > 0 && dist > 0) {
          const mid = this.pointerMid();
          this.setView(zoomAt(this.view, dist / this.pinchDist, mid.x, mid.y, this.layout.bounds, this.size));
        }
        this.pinchDist = dist;
        return;
      }
      if (!this.dragging && Math.hypot(p.x - this.downAt.x, p.y - this.downAt.y) > DRAG_THRESHOLD) {
        this.dragging = true;
        m.setPointerCapture(e.pointerId);
        m.classList.add('dragging');
      }
      if (this.dragging) this.setView({ ...this.view, tx: this.view.tx + p.x - prev.x, ty: this.view.ty + p.y - prev.y });
    });

    const end = (e: PointerEvent): void => {
      if (!this.pointers.has(e.pointerId)) return;
      const wasOnly = this.pointers.size === 1;
      this.pointers.delete(e.pointerId);
      if (wasOnly && e.type === 'pointerup' && !this.dragging) {
        // 노드를 누르면 선택, 빈 곳을 누르면 선택 해제
        this.model.select(this.downNode);
        this.refresh();
      }
      if (this.pointers.size === 0) { this.dragging = false; m.classList.remove('dragging'); }
      if (this.pointers.size === 1) this.pinchDist = 0;
    };
    m.addEventListener('pointerup', end);
    m.addEventListener('pointercancel', end);
  }

  private pointerDistance(): number {
    const [a, b] = [...this.pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  }
  private pointerMid(): { x: number; y: number } {
    const [a, b] = [...this.pointers.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  }
}
