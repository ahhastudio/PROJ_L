import { ART_LEVELS, POWER_ART } from '../attack-evolution';
import { languageControl } from './language';
import { tr, bindAria, bindText } from '../i18n';
// 스킬트리 화면. 규칙(가격·구매 가능)은 src/sim/progress.ts가 정하고, 여기서는 배치·분류·표시·조작만 한다.
// 순수 함수(layoutNodes, classifyNode, describeEffects, formatCost, clampView 등)와 DOM 없는 TreeModel은 단위 테스트 대상이고,
// TreeScreen은 그 위에 SVG/DOM을 얹은 껍데기다.
import { OPTION_RANGE, SLIDERS, SLIDER_NAMES, type Options } from '../options';
import { playerLevel } from '../sim/regions';
import './quilt.css';
import './tree.css';
import './portrait.css';
import { computeStats } from '../sim/stats';
import { blessingStyle, BRANCHES, COLORS } from '../render/blessing-style';
import { skillEmblem } from './skill-icons';
import { journalIcons } from './journal-icons';
import { ICON } from './hud';
import { buyNode, canBuy, nodePrice, requirementsMet } from '../sim/progress';
import { CLASS_ORDER } from '../sim/types';
import type { Branch, ClassId, GameData, NodeDef, Progress } from '../sim/types';
import { formatNumber } from './format';
import { heroSheet, sheetValue, type SheetCard } from './hero-sheet';

/** 가격·골드 표시(1.2K · 3.4M · 1.0e15). */
export const formatCost = formatNumber;

// ---------- 배치 ----------

const GRID = 140;          // 세로 이웃 사이에 이름·가격 글자 아래로도 선이 보일 만큼
const NODE_R = 45;          // 천 조각의 반 변
const UNLOCK_R = 52;
const HUB_R = 47;           // 한가운데 집
const PATCH = 39;           // 조각을 그리는 기준 크기의 반 변. 노드 크기에 맞춰 키운다
const PAD = 44;
const NAME_PX = 14;         // 이름 글자의 가장 큰 크기와 가장 작은 크기(기준 크기에서)
const NAME_MIN_PX = 10;
const NAME_W = 100;         // 이름이 차지해도 되는 폭(기준 크기에서)
const MAX_NAME_CHARS = 14;  // 이보다 길면 줄여 쓴다(전체 이름은 상세 패널에)

export interface NodePlace { x: number; y: number; r: number; }
export interface Bounds { minX: number; minY: number; maxX: number; maxY: number; }
export interface Layout { positions: Record<string, NodePlace>; edges: { from: string; to: string }[]; bounds: Bounds; }

/** 직업과 방어물의 시작점은 크게. */
export function isBigNode(def: NodeDef): boolean {
  return def.requires.length === 0 || def.id === 'item_pillow' || def.effects.some((e) => e.stat.startsWith('unlock.'));
}

const HERO_BRANCHES = new Set(['sword', 'archer', 'mage', 'priest']);
/** 영웅 가지 안의 습격 전용 노드(습격 뒤에 열린다). 테두리 색으로 구분한다. */
export function isRaidNode(def: NodeDef): boolean {
  return !!def.afterRaid && HERO_BRANCHES.has(def.branch);
}

/** 지도에 쓰는 이름: 길면 줄이고 …를 붙인다. */
export function labelText(name: string): string {
  const chars = [...name];
  return chars.length > MAX_NAME_CHARS ? `${chars.slice(0, MAX_NAME_CHARS - 1).join('')}…` : name;
}

/** 글자의 폭(글자 크기에 대한 비율, 보수적 추정): 한자·가나는 정사각형, 로마자는 그 절반 남짓 */
function textEm(text: string): number {
  return [...text].reduce((w, c) => w + (/[\u2e80-\uffef]/.test(c) ? 1 : .6), 0);
}
/** 옆 조각의 이름과 겹치지 않는 이름 글자 크기(기준 크기에서) */
export function labelSize(name: string): number {
  return Math.max(NAME_MIN_PX, Math.min(NAME_PX, NAME_W / textEm(name)));
}

export interface LabelBox { x0: number; y0: number; x1: number; y1: number; }
/** 노드 아래 이름 글자 상자(세계 좌표) */
export function labelBox(def: NodeDef, place: NodePlace): LabelBox {
  const k = place.r / PATCH, name = labelText(def.name), size = labelSize(name) * k, half = textEm(name) * size / 2, base = place.y + 51 * k;
  return { x0: place.x - half, x1: place.x + half, y0: base - size * .8, y1: base + size * .25 };
}

/** 노드 조각이 차지하는 네모(살 수 있을 때의 테두리 포함) */
export function nodeBox(place: NodePlace): LabelBox {
  const r = place.r * 44 / PATCH;
  return { x0: place.x - r, x1: place.x + r, y0: place.y - r, y1: place.y + r };
}

/** pos 격자를 화면 좌표로(위가 y 음수). 경계에는 이름·가격 글자 자리를 포함한다. */
export function layoutNodes(nodes: NodeDef[]): Layout {
  const positions: Record<string, NodePlace> = {};
  const edges: { from: string; to: string }[] = [];
  const bounds: Bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const n of nodes) {
    const r = isBigNode(n) ? UNLOCK_R : NODE_R;
    const x = n.pos[0] * GRID;
    const y = n.pos[1] * GRID;
    positions[n.id] = { x, y, r };
    bounds.minX = Math.min(bounds.minX, x - r - PAD);
    bounds.maxX = Math.max(bounds.maxX, x + r + PAD);
    bounds.minY = Math.min(bounds.minY, y - r - PAD);
    bounds.maxY = Math.max(bounds.maxY, y + r + 20 + PAD);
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
  missing: string[];          // 잠금 해제에 필요한 미구매 기술
}

export function classifyNode(def: NodeDef, p: Progress, data: GameData): NodeState {
  const level = p.levels[def.id] ?? 0;
  const base = { level, maxLevel: def.maxLevel, bought: level >= 1 };
  if (level >= def.maxLevel) return { ...base, kind: 'maxed', cost: null, shortfall: 0, missing: [] };
  const cost = nodePrice(p, def, data);
  if (!requirementsMet(p, def)) return { ...base, kind: 'locked', cost, shortfall: 0, missing: def.requires.filter(id => !p.levels[id]) };
  if (canBuy(p, def.id, data)) return { ...base, kind: 'affordable', cost, shortfall: 0, missing: [] };
  return { ...base, kind: 'too-expensive', cost, shortfall: cost - p.gold, missing: [] };
}

// ---------- 글자 ----------

interface StatText { label: string; unit?: 'pct' | 'm' | 'power' }
const STAT_TEXT: Record<string, StatText> = {
  chargeTime: { label: 'Charge time' }, sway: { label: 'Aim sway' }, flightSpeed: { label: 'Flight speed' },
  goldMult: { label: 'Gold', unit: 'pct' }, autoFire: { label: 'Auto fire' }, autoFireDelay: { label: 'Auto fire delay (s)' },
  overtime: { label: 'Ally overtime (s)' }, barrage: { label: 'Attacks in flight' }, hitRange: { label: 'Attack range', unit: 'pct' },
  allyInterval: { label: 'Ally attack interval (s)' }, autoCharge: { label: 'Ally charge', unit: 'pct' },
  'sword.center': { label: 'Center Cut', unit: 'pct' },
  'sword.distance': { label: 'Long Arc', unit: 'pct' },
  'sword.expand': { label: 'Horizon', unit: 'pct' },
  'sword.draw': { label: 'Flash Draw', unit: 'pct' },
  'sword.crush': { label: 'Siegebreaker', unit: 'pct' },
  'sword.pressure': { label: 'Blade width', unit: 'm' },
  'sword.power': { label: 'Blade power', unit: 'power' }, 'sword.halfWidth': { label: 'Blade width', unit: 'm' }, 'sword.keep': { label: 'Blade power saved', unit: 'pct' },
  'archer.draw': { label: 'Overcharge', unit: 'pct' },
  'archer.crush': { label: 'Stormbreaker', unit: 'pct' },
  'archer.crit': { label: 'Deadeye', unit: 'pct' },
  'archer.power': { label: 'Arrow power', unit: 'power' }, 'archer.halfWidth': { label: 'Thick Arrow', unit: 'm' },
  'archer.pierceKeep': { label: 'Power kept when piercing', unit: 'pct' },
  'mage.chain': { label: 'Chain Reaction' },
  'mage.rim': { label: 'Shock Front', unit: 'pct' },
  'mage.split': { label: 'Scatterfire', unit: 'pct' },
  'mage.fragments': { label: 'Firestorm', unit: 'pct' },
  'mage.burn': { label: 'Hellfire', unit: 'pct' },
  'mage.power': { label: 'Fireball power', unit: 'power' }, 'mage.halfWidth': { label: 'Fireball width', unit: 'm' },
  'mage.radius': { label: 'Blast radius', unit: 'm' }, 'mage.cost': { label: 'Piercing cost' },
  'bless.power': { label: 'Blessing power', unit: 'pct' }, 'bless.speed': { label: 'Blessing speed', unit: 'pct' },
  'bless.range': { label: 'Blessing range', unit: 'pct' }, 'bless.time': { label: 'Blessing time' },
  'bless.every': { label: 'Priest visits every' }, 'bless.share': { label: 'Blessing shared', unit: 'pct' },
  'union.power': { label: 'Team attack power' }, 'union.cooldownMult': { label: 'Team cooldown' },
  'house.hp': { label: 'House toughness', unit: 'pct' }, 'house.fence': { label: 'Fence strength' },
  'house.spikes': { label: 'Spike damage (health/s)', unit: 'pct' }, 'house.rest': { label: 'Rest', unit: 'pct' },
  'house.tidy': { label: 'Cleanup time' }, 'house.tower': { label: 'Ally firing interval' },
  'item.pillow': { label: 'Pillow Cannon level' }, 'item.clock': { label: 'Alarm Clock level' }, 'item.fan': { label: 'Electric Fan level' },
  'item.sofa': { label: 'Sofa Barricade level' }, 'item.sprinkler': { label: 'Sprinkler level' },
  'device.power': { label: 'Device damage', unit: 'pct' }, 'device.speed': { label: 'Device reload time', unit: 'pct' },
  'device.range': { label: 'Device reach', unit: 'pct' }, 'device.pierce': { label: 'Fan pellets pierce' },
  'sword.raidSwing': { label: 'Raid heavy swing', unit: 'pct' }, 'sword.raidShove': { label: 'Raid shove', unit: 'm' },
  'mage.raidScorch': { label: 'Raid burning ground (s)' }, 'mage.raidWildfire': { label: 'Raid wildfire reach', unit: 'm' },
  'priest.raidSlowRadius': { label: 'Raid slow zone' }, 'priest.raidSlowFactor': { label: 'Raid slow' }, 'priest.raidJudgment': { label: 'Raid judgment', unit: 'pct' },
  'crit.damage': { label: 'Crit damage' },
  'archer.raidBounce': { label: 'Raid wall bounces' }, 'archer.raidRange': { label: 'Raid range' },
  'crit.chance': { label: 'Crit chance', unit: 'pct' },
  'union.size': { label: 'Team attack size' }, 'union.gold': { label: 'Team attack gold', unit: 'pct' },
};
const UNLOCK_NAME: Record<string, string> = { 'unlock.archer': 'Archer', 'unlock.mage': 'Mage', 'unlock.priest': 'Priest' };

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
      if (unlock) return tr(maxed ? '{0} joins (max)' : '{0} joins (no → yes)', tr(unlock));
      const label = STAT_TEXT[e.stat]?.label ?? e.stat;
      return tr(maxed ? '{0} (max)' : '{0} (off → on)', tr(label));
    }
    const st = STAT_TEXT[e.stat] ?? { label: e.stat };
    const at = (lv: number) => (e.op === 'add' ? amount(st, 'add', e.value * lv) : amount(st, 'mul', e.value ** lv));
    return maxed ? tr('{0} (max)', `${tr(st.label)} ${at(level)}`) : `${tr(st.label)} ${at(level)} → ${at(level + 1)}`;
  });
}

/** 전투 수치 자체는 반올림하지 않는다. 배율과 거리·시간은 소수부가 필요한 값이다. */
function upgradeEffects(def: NodeDef, level: number, p: Progress, data: GameData): string[] {
  const lines = describeEffects(def, level);
  const maxed = level >= def.maxLevel;
  const current = computeStats(p, data);
  const next = maxed ? null : computeStats({ ...p, levels: { ...p.levels, [def.id]: level + 1 } }, data);
  for (const [i, effect] of def.effects.entries()) {
    const key = effect.stat, stat = STAT_TEXT[key];
    if (!stat || effect.op === 'set' || (maxed && stat.unit !== 'power' && !key.startsWith('bless.') && key !== 'archer.halfWidth')) continue;
    const read = (from: typeof current): unknown => key.split('.').reduce<unknown>((o, field) =>
      o && typeof o === 'object' ? (o as Record<string, unknown>)[field] : undefined, from);
    const a = read(current), b = next ? read(next) : a;
    if (typeof a !== 'number' || typeof b !== 'number') continue;
    const fmt = (n: number) => {
      if (key === 'bless.time' || key === 'bless.every') return trim(n, 2) + ' s';
      if (BRANCHES.includes(key)) return '×' + trim(n, 3);
      if (stat.unit === 'power') return String(Math.round(n));
      if (stat.unit === 'pct') return trim(n * 100, 1) + '%';
      if (key.endsWith('.halfWidth')) return trim(n * 2, 2) + ' m';
      if (key === 'union.power') return '×' + trim(n, 3);
      return trim(n, 3) + (stat.unit === 'm' ? ' m' : key === 'chargeTime' ? ' s' : key === 'flightSpeed' ? ' m/s' : '');
    };
    const currentValue = tr(stat.label) + '  ' + fmt(a);
    lines[i] = maxed ? tr('{0} (max)', currentValue) : currentValue + ' → ' + fmt(b);
  }
  return lines;
}

/** "이름 현재 → 다음" 줄을 이름과 값으로 나눈다. 숫자가 아닌 효과는 null. */
export function splitEffect(text: string): { label: string; now: string; next: string } | null {
  const m = /^(.*?\S)\s+([×+-]?\d\S*(?: \S+)?) → (.+)$/.exec(text);
  return m && { label: m[1], now: m[2], next: m[3] };
}

// ---------- 이동·확대 ----------

export interface View { scale: number; tx: number; ty: number; }   // 화면 = 세계 × scale + (tx, ty)
export interface Size { w: number; h: number; }
export const MIN_SCALE = 0.25;
export const MAX_SCALE = 3;

// 작은 화면에서도 전체 지도가 한 번에 들어가는 배율까지는 축소할 수 있다.
function minScale(b: Bounds, size: Size): number {
  return Math.min(MIN_SCALE, size.w / (b.maxX - b.minX), size.h / (b.maxY - b.minY));
}

function clampAxis(t: number, min: number, max: number, scale: number, size: number): number {
  if ((max - min) * scale <= size) return size / 2 - ((min + max) / 2) * scale;
  return Math.min(-min * scale, Math.max(size - max * scale, t));
}

/** 배율을 한계 안으로, 내용이 화면 밖으로 밀려나지 않게 이동을 제한한다. 내용이 더 작으면 가운데. */
export function clampView(v: View, b: Bounds, size: Size): View {
  const scale = Math.min(MAX_SCALE, Math.max(minScale(b, size), v.scale));
  return { scale, tx: clampAxis(v.tx, b.minX, b.maxX, scale, size.w), ty: clampAxis(v.ty, b.minY, b.maxY, scale, size.h) };
}

/** 왼쪽 단추가 보여 주는 자리: 격자의 가운데와, 가지 하나가 화면에 차는 칸 수 */
export type TreeTab = 'all' | ClassId | 'house';
const TAB_VIEWS: Record<Exclude<TreeTab, 'all'>, [x: number, y: number, cells: number]> = {
  sword: [-.3, -2.85, 5.6], archer: [4.4, .5, 5.4], mage: [.9, 3.6, 5.5], priest: [-3.6, 0, 5.4], house: [-3.4, 3.9, 5.4],
};
/** 이보다 크게 보면 조각에 이름과 가격을 적고, 작으면 살 수 있는 표시만 단다. */
const NEAR_SCALE = .5;
export function tabView(layout: Layout, tab: TreeTab, size: Size): View {
  if (tab === 'all') return treeOverview(layout, size);
  const [x, y, cells] = TAB_VIEWS[tab], scale = Math.min(1.2, Math.max(NEAR_SCALE + .05, Math.min(size.w, size.h) / (cells * GRID)));
  return clampView({ scale, tx: size.w / 2 - x * GRID * scale, ty: size.h / 2 - y * GRID * scale }, layout.bounds, size);
}

/** 방향키로 옮겨 갈 이웃: 그 방향에 있고 옆으로 덜 벗어난 노드 */
export function neighbour(layout: Layout, from: string | null, dx: number, dy: number): string | null {
  const at = from ? layout.positions[from] : { x: 0, y: 0 };
  let best: string | null = null, least = Infinity;
  for (const [id, p] of Object.entries(layout.positions)) {
    const ahead = (p.x - at.x) * dx + (p.y - at.y) * dy, aside = Math.abs((p.x - at.x) * dy) + Math.abs((p.y - at.y) * dx);
    if (ahead <= 0 || ahead + aside * 2.4 >= least) continue;
    least = ahead + aside * 2.4;
    best = id;
  }
  return best;
}

/** 전체 보기에서는 잠긴 기술까지 한 화면에 담는다. */
export function treeOverview(layout: Layout, size: Size): View {
  return fitView(layout, Object.keys(layout.positions), size, true);
}

/** 이 노드들이 다 들어오게(배율은 1까지만, 너무 작아지지 않게) 화면 가운데에 맞춘 뷰. */
export function fitView(layout: Layout, ids: readonly string[], size: Size, hub = false): View {
  const b: Bounds = hub ? { minX: -HUB_R, minY: -HUB_R, maxX: HUB_R, maxY: HUB_R } : { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const id of ids) {
    const p = layout.positions[id];
    b.minX = Math.min(b.minX, p.x - p.r - PAD);
    b.maxX = Math.max(b.maxX, p.x + p.r + PAD);
    b.minY = Math.min(b.minY, p.y - p.r - PAD / 2);
    b.maxY = Math.max(b.maxY, p.y + p.r + 24);
  }
  const scale = Math.min(1, size.w / (b.maxX - b.minX), size.h / (b.maxY - b.minY));
  return clampView({ scale, tx: size.w / 2 - ((b.minX + b.maxX) / 2) * scale, ty: size.h / 2 - ((b.minY + b.maxY) / 2) * scale }, layout.bounds, size);
}

/** (px, py) 아래의 세계 좌표를 고정한 채 factor배 확대·축소. */
export function zoomAt(v: View, factor: number, px: number, py: number, b: Bounds, size: Size): View {
  const scale = Math.min(MAX_SCALE, Math.max(minScale(b, size), v.scale * factor));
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
  /** 보유 유물과 최대 레벨을 포함해 실제 구매로 견적을 계산한다. */
  quote(limit: number): { count: number; cost: number } {
    const p = { ...this.progress, levels: { ...this.progress.levels } };
    let count = 0, cost = 0;
    if (this.selected) {
      const def = this.def(this.selected);
      while (count < limit && canBuy(p, def.id, this.data)) {
        cost += nodePrice(p, def, this.data);
        buyNode(p, def.id, this.data);
        count++;
      }
    }
    return { count, cost };
  }
  buySelected(limit = 1): boolean {
    if (!this.selected) return false;
    let count = 0;
    while (count < limit && buyNode(this.progress, this.selected, this.data)) count++;
    if (!count) return false;
    this.onBuy(this.selected);
    return true;
  }
  /** 선택한 기술까지 필요한 경로. 대체 조건은 이미 구입한 쪽을 우선 표시한다. */
  route(to = this.selected): Set<string> {
    const edges = new Set<string>();
    const visit = (id: string) => {
      const n = this.def(id);
      const bought = n.requires.filter(parent => this.progress.levels[parent]);
      for (const parent of bought.length ? bought : n.requires) {
        const key = parent + ':' + id;
        if (edges.has(key)) continue;
        edges.add(key);
        visit(parent);
      }
    };
    if (to) visit(to);
    return edges;
  }
  detail(): Detail | null {
    if (!this.selected) return null;
    const def = this.def(this.selected);
    const s = this.state(def.id);
    let reason: string | null = null;
    if (s.kind === 'locked') {
      const conditions: string[] = [];
      if (s.missing.length) conditions.push(s.missing.map(id => tr(this.def(id).name)).join(tr(' or ')));
      if (def.afterRaid && !this.progress.raidSeen) conditions.push(tr('Finish your first raid'));
      reason = tr('Requires: {0}', conditions.join(' + '));
    } else if (s.kind === 'too-expensive') reason = tr('{0} more gold needed', formatCost(s.shortfall));
    else if (s.kind === 'maxed') reason = 'Max level';
    return {
      id: def.id, title: def.name, desc: def.desc, kind: s.kind,
      level: `${s.level} / ${s.maxLevel}`, cost: s.cost === null ? null : formatCost(s.cost),
      effects: upgradeEffects(def, s.level, this.progress, this.data), reason, canBuy: s.kind === 'affordable',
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
/** 누르고 있으면 이어서 산다: 처음 기다리는 시간과 가장 빠른 간격(밀리초) */
const HOLD_FIRST_MS = 380, HOLD_MIN_MS = 70;
const BRANCH_CLASS: Record<Branch, string> = {
  sword: 'b-sword', archer: 'b-archer', mage: 'b-mage', priest: 'b-priest', combo: 'b-combo', common: 'b-common', lazy: 'b-lazy', house: 'b-house', item: 'b-item',
};
/** 가지마다 다른 천 무늬. 배운 조각과 배운 줄에 쓴다. */
const FABRIC = `
<pattern id="fab-sword" width="20" height="20" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0h20v20H0z" fill="#e23b30"/><path d="M0 0h8v20H0z" fill="#ee5a4d"/></pattern>
<pattern id="fab-archer" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M0 0h24v24H0z" fill="#46a552"/><path d="M0 0h24v12H0zM0 0h12v24H0z" fill="#fff" opacity=".2"/></pattern>
<pattern id="fab-mage" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M0 0h24v24H0z" fill="#7a55cf"/><circle cx="6" cy="7" r="2.6" fill="#ffe48a"/><circle cx="18" cy="18" r="1.7" fill="#d9ccf6"/></pattern>
<pattern id="fab-priest" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M0 0h20v20H0z" fill="#ffc93a"/><circle cx="6" cy="6" r="3.6" fill="#fffdf8"/><circle cx="16" cy="16" r="3.6" fill="#fffdf8"/></pattern>
<pattern id="fab-common" width="16" height="16" patternUnits="userSpaceOnUse"><path d="M0 0h16v16H0z" fill="#4a86dc"/><path d="M0 0h5v16H0z" fill="#7faaea"/></pattern>
<pattern id="fab-lazy" width="22" height="22" patternUnits="userSpaceOnUse"><path d="M0 0h22v22H0z" fill="#f48fb8"/><path d="M0 11q5.5-8 11 0t11 0" fill="none" stroke="#fbc3da" stroke-width="4"/></pattern>
<pattern id="fab-combo" width="26" height="26" patternUnits="userSpaceOnUse"><path d="M0 0h26v26H0z" fill="#2a3a78"/><path d="M8 3l1.7 3.6 3.9.4-2.9 2.7.8 3.9L8 11.7l-3.5 1.9.8-3.9L2.4 7l3.9-.4zM21 17l1 2.2 2.3.2-1.7 1.6.5 2.3-2.1-1.1-2 1.1.4-2.3-1.7-1.6 2.3-.2z" fill="#ffc93a"/></pattern>
<pattern id="fab-house" width="22" height="22" patternUnits="userSpaceOnUse"><path d="M0 0h22v22H0z" fill="#d98a45"/><path d="M0 7h22M7 0v22" stroke="#fbe2c4" stroke-width="2.5"/><path d="M0 16h22M16 0v22" stroke="#a65a1f" stroke-width="2.5"/></pattern>
<pattern id="fab-item" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M0 0h24v24H0z" fill="#35aeb0"/><path d="M0 0h12v12H0zM12 12h12v12H12z" fill="#66c8c9"/></pattern>`;
const fabric = (b: Branch): string => `url(#fab-${b})`;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = tr(text);
  return e;
}
function svg<K extends keyof SVGElementTagNameMap>(tag: K, cls = ''): SVGElementTagNameMap[K] {
  const e = document.createElementNS(SVG_NS, tag);
  if (cls) e.setAttribute('class', cls);
  return e;
}
/** 문양을 (x, y)에 side 크기로 놓는다. */
function emblemAt(id: string, x: number, y: number, side: number): SVGSVGElement {
  const symbol = skillEmblem(id);
  for (const [k, v] of [['x', x], ['y', y], ['width', side], ['height', side]] as const) symbol.setAttribute(k, String(v));
  return symbol;
}

const HERO_NAME: Record<ClassId, string> = { sword: 'Swordsman', archer: 'Archer', mage: 'Mage', priest: 'Priest' };
const GLIDE_MS = 320;

interface NodeView {
  g: SVGGElement; lift: SVGGElement; cloth: SVGRectElement; bar: SVGRectElement;
  name: SVGTextElement; tag: SVGRectElement; arrow: SVGPathElement; price: SVGTextElement;
}

export interface TreeScreenOptions {
  parent: HTMLElement;
  data: GameData;
  progress: Progress;
  /** 구매가 성공한 뒤(Progress는 이미 바뀜) 호출. 저장·파티 갱신은 여기서. */
  onBuy: (nodeId: string) => void;
  /** 돌아가기 버튼, Esc·Space로 닫힌 뒤 호출. close()를 코드로 부를 때는 부르지 않는다. */
  onClose: () => void;
  /** 저장 초기화(확인 창에서 'Erase'를 고른 뒤). 없으면 설정 창을 두지 않는다. */
  onReset?: () => void;
  /** 메인 화면으로(톱니바퀴 안) */
  onMenu?: () => void;
  onTap?: () => void;
  settings?: Options;
  onSettings?: () => void;
  /** 영웅별 최근 초당 골드(상태표에 보인다) */
  goldRate?: () => Partial<Record<ClassId, number>>;
  /** 지금의 주인공: 처음 열 때 그 영웅의 가지를 보여 준다. */
  main?: () => ClassId;
}

/** 열자마자 결과 패널을 닫은 Space가 이어서 트리까지 닫지 않게 기다리는 시간(밀리초). */
const SPACE_GUARD_MS = 400;

export class TreeScreen {
  private readonly model: TreeModel;
  private readonly layout: Layout;
  private readonly observer: ResizeObserver;
  private readonly root: HTMLDivElement;
  private readonly map: HTMLDivElement;
  private readonly sheet: SVGSVGElement;
  private readonly world: SVGGElement;
  private readonly straps = svg('g', 'tree-straps');
  private readonly gold: HTMLElement;
  private readonly levelText: HTMLElement;
  private readonly scroll = el('div', 'q-scroll tree-panel-scroll');
  private readonly buyBtn = el('button', 'q-big tree-buy');
  private readonly batchBtn = el('button', 'q-plain tree-batch');
  private readonly nodes = new Map<string, NodeView>();
  private readonly tabs = new Map<TreeTab, { button: HTMLButtonElement; count: HTMLElement }>();
  private current: TreeTab = 'all';
  private glide = 0;
  private view: View = { scale: 1, tx: 0, ty: 0 };
  private size: Size = { w: 1, h: 1 };
  private opened = false;
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private downNode: string | null = null;
  private downAt = { x: 0, y: 0 };
  private dragging = false;
  private pinchDist = 0;
  private openedAt = 0;
  private holding = 0;
  private confirmBox: HTMLElement | null = null;
  private options: HTMLElement | null = null;
  private visited = false;
  /** 패널이 지금 보여 주는 기술. 같은 기술을 다시 그릴 때는 스크롤 자리를 지킨다. */
  private shown: string | null = null;
  /** 아무것도 고르지 않았을 때 패널: 살 수 있는 업그레이드 목록 또는 영웅 상태표 */
  private tab: 'upgrades' | 'stats' = 'upgrades';
  private readonly updateSliders: (() => void)[] = [];

  private readonly onKey = (e: KeyboardEvent): void => {
    const at = e.target instanceof Element ? e.target : null;
    if (e.code === 'Space' && at?.closest('.language-control')) return;
    const confirming = this.confirmBox !== null && !this.confirmBox.hidden;
    if (e.key === 'Escape') {
      e.preventDefault();
      if (confirming) this.confirmBox!.hidden = true;
      else if (this.options && !this.options.hidden) this.options.hidden = true;
      else this.requestClose();
      return;
    }
    if (e.code === 'Space') {
      // 버튼에 남은 포커스로 Space가 버튼을 누르지 않게 늘 막는다
      e.preventDefault();
      if (e.repeat || confirming || performance.now() - this.openedAt < SPACE_GUARD_MS) return;
      this.requestClose();
      return;
    }
    if (confirming || at?.closest('input, select')) return;
    if (e.code === 'Enter' && !at?.closest('button')) { e.preventDefault(); this.purchase(1); return; }
    const step = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.code];
    if (!step) return;
    e.preventDefault();
    const next = neighbour(this.layout, this.model.selected, step[0], step[1]);
    if (next) this.focus(next);
  };

  constructor(private readonly o: TreeScreenOptions) {
    this.model = new TreeModel(o.data, o.progress, o.onBuy);
    this.layout = layoutNodes(o.data.nodes);

    this.root = el('div', 'tree-root q-page');
    this.root.hidden = true;
    const top = el('header', 'q-top tree-top');
    const back = el('button', 'q-out tree-to-yard');
    back.type = 'button';
    bindAria(back, 'To the yard');
    const backText = el('span', '');
    bindText(backText, 'Back');
    const esc = el('span', 'q-key');
    esc.textContent = 'Esc';
    back.append(backText, esc);
    back.addEventListener('click', () => this.requestClose());
    const heading = el('h1', '');
    bindText(heading, 'Skills');
    this.levelText = el('span', 'q-sub q-num');
    this.gold = el('div', 'tree-gold q-num');
    top.append(back, heading, this.levelText, this.gold);

    const body = el('div', 'tree-body');
    this.map = el('div', 'tree-map');
    this.sheet = svg('svg', 'tree-svg');
    const defs = svg('defs');
    defs.innerHTML = FABRIC;
    this.world = svg('g');
    this.sheet.append(defs, this.world);
    this.map.append(this.sheet, this.buildZoomButtons());
    const panel = el('aside', 'tree-panel q-cloth q-side');
    this.buyBtn.type = this.batchBtn.type = 'button';
    this.batchBtn.addEventListener('click', () => this.purchase(5));
    this.bindHold();
    panel.append(this.scroll, this.batchBtn, this.buyBtn);
    body.append(this.buildTabs(), this.map, panel);
    this.root.append(top, body);
    if (o.onReset) this.buildOptions(top, o.onReset);
    this.root.addEventListener('click', e => {
      if ((e.target as Element).closest('button:not(.tree-buy, .tree-batch)')) o.onTap?.();
    });
    o.parent.append(this.root);

    this.buildGraph();
    this.bindMap();
    this.observer = new ResizeObserver(() => { if (this.opened) this.measure(); });
    this.observer.observe(this.map);
  }

  get isOpen(): boolean { return this.opened; }

  syncOptions(): void {
    for (const update of this.updateSliders) update();
  }

  /** 톱니바퀴 안: 언어, 소리, 메인 메뉴, 저장 초기화(확인 창을 거친다). */
  private buildOptions(top: HTMLElement, onReset: () => void): void {
    const button = (cls: string, label: string, act: () => void): HTMLButtonElement => {
      const b = el('button', 'q-plain ' + cls);
      b.type = 'button';
      bindText(b, label);
      b.addEventListener('click', act);
      return b;
    };
    const options = this.options = el('div', 'tree-options q-cloth');
    options.hidden = true;
    const gear = el('button', 'q-out tree-gear');
    gear.type = 'button';
    gear.innerHTML = ICON.gear;
    bindAria(gear, 'Options');
    gear.addEventListener('click', () => { options.hidden = !options.hidden; });
    top.append(gear);
    const settings = this.o.settings;
    if (settings) {
      options.append(languageControl(settings, () => { this.o.onSettings?.(); this.refresh(); }));
      for (const k of SLIDERS) {
        const label = el('label', ''), name = el('span', ''), bar = el('input', ''), value = el('b', 'q-num');
        bindText(name, SLIDER_NAMES[k]);
        const [lo, hi] = OPTION_RANGE[k];
        bar.type = 'range';
        bar.min = String(lo);
        bar.max = String(hi);
        bar.step = '0.05';
        bindAria(bar, SLIDER_NAMES[k]);
        bar.addEventListener('input', () => {
          settings[k] = Number(bar.value);
          this.syncOptions();
          this.o.onSettings?.();
        });
        this.updateSliders.push(() => {
          bar.value = String(settings[k]);
          value.textContent = Math.round(settings[k] * 100) + '%';
        });
        label.append(name, bar, value);
        options.append(label);
      }
      this.syncOptions();
    }
    const box = this.confirmBox = el('div', 'tree-confirm');
    box.hidden = true;
    const row = el('div', 'tree-option-row');
    if (this.o.onMenu) row.append(button('tree-menu', 'Main Menu', this.o.onMenu));
    row.append(button('tree-reset', 'Erase save', () => { options.hidden = true; box.hidden = false; }));
    options.append(row);
    const card = el('div', 'tree-confirm-card q-cloth'), prompt = el('p', ''), choices = el('div', 'tree-option-row');
    bindText(prompt, 'Erase your save and start over?');
    choices.append(button('tree-confirm-no', 'Cancel', () => { box.hidden = true; }), button('tree-confirm-yes', 'Erase', () => {
      box.hidden = true;
      this.model.select(null);
      onReset();
      this.refresh();
      this.look('sword');
    }));
    card.append(prompt, choices);
    box.append(card);
    this.root.append(options, box);
  }

  /** 처음에는 주인공의 가지를 보여 주고 이후에는 이전 위치와 선택을 유지한다. */
  open(progress?: Progress): void {
    if (progress) this.model.setProgress(progress);
    if (!this.visited) this.model.select(null);
    this.resetPointers();
    this.root.hidden = false;
    this.opened = true;
    this.openedAt = performance.now();
    if (this.confirmBox) this.confirmBox.hidden = true;
    if (this.options) this.options.hidden = true;
    window.addEventListener('keydown', this.onKey);
    this.measure();
    this.refresh();
    if (!this.visited) {
      this.look(this.o.main?.() ?? 'sword');
      this.visited = true;
    }
  }

  /** 코드에서 닫기. onClose는 부르지 않는다. */
  close(): void {
    if (!this.opened) return;
    this.opened = false;
    cancelAnimationFrame(this.glide);
    clearTimeout(this.holding);
    this.resetPointers();
    // 숨긴 버튼에 포커스가 남아 다음 Space를 받지 않게
    if (document.activeElement instanceof HTMLElement && this.root.contains(document.activeElement)) document.activeElement.blur();
    this.root.hidden = true;
    window.removeEventListener('keydown', this.onKey);
  }

  /** 화면을 없앤다(리스너·관찰자 해제). 이후 쓰지 않는다. */
  dispose(): void {
    this.close();
    this.observer.disconnect();
    this.root.remove();
  }

  private resetPointers(): void {
    this.pointers.clear();
    this.downNode = null;
    this.dragging = false;
    this.pinchDist = 0;
    this.map.classList.remove('dragging');
  }

  /** 골드·레벨이 밖에서 바뀌었을 때(또는 구매 직후) 화면을 다시 그린다. */
  refresh(): void {
    const p = this.model.getProgress();
    this.levelText.textContent = tr('Lv {0}', playerLevel(p));
    this.gold.replaceChildren(el('span', 'hud-coin'), el('b', 'tree-gold-num', formatCost(p.gold)));
    const ready = new Map<Branch, number>();
    for (const def of this.model.data.nodes) {
      const v = this.nodes.get(def.id)!, st = this.model.state(def.id);
      if (st.kind === 'affordable') ready.set(def.branch, (ready.get(def.branch) ?? 0) + 1);
      v.g.setAttribute('class', `tree-node k-${st.kind}${st.bought ? ' bought' : ''}${this.model.selected === def.id ? ' sel' : ''}${isRaidNode(def) ? ' raid' : ''}${def.maxLevel > 1 ? ' leveled' : ''}`);
      v.cloth.style.fill = st.bought ? fabric(def.branch) : '';
      v.bar.setAttribute('width', String(54 * st.level / st.maxLevel));
      const name = labelText(tr(def.name));
      v.name.textContent = name;
      v.name.style.fontSize = labelSize(name) + 'px';
      if (st.cost === null) continue;
      const tag = formatCost(st.cost), w = 30 + tag.length * 9;
      v.price.textContent = tag;
      v.price.setAttribute('x', String(-w / 2 + 23));
      v.tag.setAttribute('x', String(-w / 2));
      v.tag.setAttribute('width', String(w));
      v.arrow.setAttribute('d', `M${-w / 2 + 13}-29.5v-10M${-w / 2 + 8}-35.5l5-5 5 5`);
    }
    const sum = (...branches: Branch[]): number => branches.reduce((n, b) => n + (ready.get(b) ?? 0), 0);
    for (const [tab, { count }] of this.tabs) {
      const n = tab === 'all' ? sum(...ready.keys()) : tab === 'house' ? sum('house', 'item') : sum(tab);
      count.textContent = String(n);
      count.hidden = !n;
    }
    this.tie(this.model.selected);
    this.renderPanel();
  }

  /**
   * 조각을 잇는 줄. 배운 곳은 영웅 색 천, 다음에 배울 곳은 회색, 먼 곳은 가늘고 흐리다.
   * focus까지 가는 길은 노랗고 아직 안 배운 구간은 빨갛다. fresh는 방금 처음 배운 기술(흰 실이 지나간다).
   */
  private tie(focus: string | null, fresh?: string): void {
    const p = this.model.getProgress(), route = this.model.route(focus), layers = ['', '', '', ''];
    for (const def of this.model.data.nodes) for (const from of def.requires.length ? def.requires : [null]) {
      const a = from ? this.layout.positions[from] : { x: 0, y: 0 }, b = this.layout.positions[def.id];
      const line = (width: number, color: string, extra = '') => `<path d="M${a.x} ${a.y}L${b.x} ${b.y}" fill="none" stroke="${color}" stroke-width="${width}" ${extra}/>`;
      const parent = !from || !!p.levels[from], on = parent && !!p.levels[def.id];
      if (from ? route.has(from + ':' + def.id) : focus !== null) layers[3] += line(26, '#1d1420') + line(17, on ? '#ffc93a' : '#ff5b4d');
      else if (focus && from === focus) layers[2] += line(20, '#1d1420') + line(12, '#ffe9a8');
      else if (on) layers[2] += line(23, '#1d1420') + line(15, fabric(def.branch));
      else if (parent) layers[1] += line(8, '#93a5c8');
      else layers[0] += line(5, '#d3dbea');
      if (fresh === def.id && parent) layers[3] += line(17, '#fff', 'pathLength="1" class="pullthrough"');
    }
    this.straps.innerHTML = layers.join('');
  }

  private buildTabs(): HTMLElement {
    const box = el('nav', 'tree-faces');
    for (const tab of ['all', ...CLASS_ORDER, 'house'] as const) {
      const button = el('button', `tree-face ${tab === 'all' ? '' : BRANCH_CLASS[tab]}`);
      button.type = 'button';
      if (tab === 'all' || tab === 'house') button.innerHTML = tab === 'all' ? journalIcons.skills : journalIcons.house;
      else button.append(el('span', `portrait portrait-${tab}`));
      bindAria(button, tab === 'all' ? 'Overview' : tab === 'house' ? 'House' : tab);
      const count = el('span', 'q-count q-num');
      button.append(count);
      button.addEventListener('click', () => this.look(tab, true));
      this.tabs.set(tab, { button, count });
      box.append(button);
    }
    return box;
  }

  /** 한 가지(또는 전체)를 화면에 담는다. */
  private look(tab: TreeTab, animate = false): void {
    this.current = tab;
    for (const [key, { button }] of this.tabs) button.setAttribute('aria-pressed', String(key === tab));
    const view = tabView(this.layout, tab, this.size);
    if (animate) this.glideTo(view);
    else this.setView(view);
  }

  private purchase(count: number): boolean {
    const id = this.model.selected;
    if (!id) return false;
    const first = !this.model.state(id).bought;
    if (!this.model.buySelected(count)) return false;
    this.refresh();
    if (first) this.tie(id, id);
    const lift = this.nodes.get(id)!.lift;
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      lift.animate([{ transform: 'translateY(-16px) rotate(-3deg) scale(1.12)' }, { transform: 'scale(.94)', offset: .6 }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.3,1.5,.5,1)' });
    }
    return this.model.state(id).kind === 'affordable';
  }

  /** 빨간 단추: 누르면 사고, 누르고 있으면 점점 빠르게 이어서 산다. */
  private bindHold(): void {
    const stop = (): void => {
      clearTimeout(this.holding);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
    };
    this.buyBtn.addEventListener('click', e => { if (!e.detail) this.purchase(1); });      // 키보드
    this.buyBtn.addEventListener('contextmenu', e => e.preventDefault());
    this.buyBtn.addEventListener('pointerdown', e => {
      if (e.button || this.buyBtn.disabled) return;
      stop();
      window.addEventListener('pointerup', stop);
      window.addEventListener('pointercancel', stop);
      let wait = HOLD_FIRST_MS;
      const step = (): void => {
        if (!this.purchase(1)) { stop(); return; }
        this.holding = window.setTimeout(step, wait);
        wait = Math.max(HOLD_MIN_MS, wait * .75);
      };
      step();
    });
  }

  /** 노드를 골라 그쪽으로 화면을 옮긴다. */
  focus(id: string): void {
    this.model.select(id);
    this.refresh();
    const { x, y } = this.layout.positions[id], scale = Math.max(this.view.scale, .7);
    this.glideTo(clampView({ scale, tx: this.size.w / 2 - x * scale, ty: this.size.h / 2 - y * scale }, this.layout.bounds, this.size));
  }

  private glideTo(to: View): void {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { this.setView(to); return; }
    cancelAnimationFrame(this.glide);
    const from = { ...this.view }, t0 = performance.now();
    const step = (now: number): void => {
      const t = Math.min(1, Math.max(0, (now - t0) / GLIDE_MS)), k = 1 - (1 - t) ** 3;
      const mix = (a: number, b: number): number => a + (b - a) * k;
      this.view = { scale: mix(from.scale, to.scale), tx: mix(from.tx, to.tx), ty: mix(from.ty, to.ty) };
      this.applyView();
      if (t < 1) this.glide = requestAnimationFrame(step);
    };
    this.glide = requestAnimationFrame(step);
  }

  private requestClose(): void {
    if (!this.opened) return;
    this.close();
    this.o.onClose();
  }

  private buildGraph(): void {
    const home = svg('g', 'tree-hub'), patches = svg('g');
    home.innerHTML = `<rect x="${-HUB_R}" y="${-HUB_R}" width="${2 * HUB_R}" height="${2 * HUB_R}" rx="15"/><g transform="translate(-36 -38) scale(1.8)">${journalIcons.house.replace('<svg ', '<svg width="40" height="40" ')}</g>`;
    this.world.append(this.straps, home, patches);
    for (const def of this.model.data.nodes) {
      const p = this.layout.positions[def.id], g = svg('g');
      // 조각은 반 변이 39인 네모로 그리고 노드 크기에 맞춰 키운다
      g.setAttribute('transform', `translate(${p.x} ${p.y}) scale(${p.r / PATCH})`);
      g.dataset['id'] = def.id;
      g.innerHTML = `<rect x="-50" y="-48" width="100" height="106" fill="transparent"/><g class="lift"><rect class="ring" x="-44" y="-44" width="88" height="88" rx="17"/><rect class="cloth" x="-39" y="-39" width="78" height="78" rx="13"/><rect class="white" x="-31" y="-31" width="62" height="62" rx="7"/><g class="art"></g>`
        + `<rect class="bar" x="-27" y="21" width="54" height="8" rx="4"/><rect class="fill" x="-27" y="21" width="0" height="8" rx="4"/>`
        + `<text class="name" y="51"></text><g class="up"><g class="far"><circle cx="33" cy="-33" r="17"/><path d="M33-24V-41M25-34l8-8 8 8"/></g><g class="close"><rect y="-46" height="22" rx="11"/><path/><text y="-30"></text></g></g></g>`;
      const find = <T extends SVGElement>(q: string): T => g.querySelector<T>(q)!;
      find('.art').append(emblemAt(def.id, -28, def.maxLevel > 1 ? -31 : -28, 56));
      const channel = BRANCHES.indexOf(def.effects[0]?.stat);
      if (channel >= 0) {
        const gem = svg('circle', 'gem');
        gem.setAttribute('cx', '33');
        gem.setAttribute('cy', '33');
        gem.setAttribute('r', '8');
        gem.setAttribute('fill', COLORS[1 << channel]);
        find('.lift').insertBefore(gem, find('.name'));
      }
      g.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse' && !this.dragging) this.tie(def.id); });
      g.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && !this.dragging) this.tie(this.model.selected); });
      patches.append(g);
      this.nodes.set(def.id, { g, lift: find('.lift'), cloth: find('.cloth'), bar: find('.fill'), name: find('.name'), tag: find('.close rect'), arrow: find('.close path'), price: find('.close text') });
    }
  }

  showOverview(): void {
    this.model.select(null);
    this.refresh();
    this.look('all');
  }

  private buildZoomButtons(): HTMLElement {
    const box = el('div', 'tree-zoom');
    box.addEventListener('pointerdown', e => e.stopPropagation());
    for (const [label, aria, f] of [['+', 'Zoom in', 1.3], ['−', 'Zoom out', 1 / 1.3]] as const) {
      const b = el('button', 'q-plain', label);
      b.type = 'button';
      bindAria(b, aria);
      b.addEventListener('click', () => this.setView(zoomAt(this.view, f, this.size.w / 2, this.size.h / 2, this.layout.bounds, this.size)));
      box.append(b);
    }
    return box;
  }

  /** 누르면 그 기술로 가는 줄 하나 */
  private offer(id: string, right: HTMLElement, note?: string): HTMLButtonElement {
    const def = this.model.def(id), item = el('button', 'tree-offer');
    item.type = 'button';
    const label = el('span', 'tree-offer-name', def.name);
    if (note) label.append(el('small', '', note));
    item.append(skillEmblem(id), label, right);
    item.addEventListener('click', () => this.focus(id));
    return item;
  }

  private priceTag(cost: number): HTMLElement {
    const price = el('span', 'tree-offer-price q-num', formatCost(cost));
    price.prepend(el('span', 'hud-coin'));
    return price;
  }

  private showUpgrades(): void {
    const options = this.model.data.nodes.map(def => ({ def, state: this.model.state(def.id) }))
      .filter(({ state }) => state.kind === 'affordable' || state.kind === 'too-expensive')
      .sort((a, b) => a.state.cost! - b.state.cost!);
    const ready = options.filter(({ state }) => state.kind === 'affordable');
    this.scroll.append(el('h2', '', ready.length ? 'Ready to upgrade' : options.length ? 'Next upgrades' : 'All skills mastered'));
    const list = el('div', 'tree-offers');
    for (const { def, state } of (ready.length ? ready : options.slice(0, 4))) {
      list.append(this.offer(def.id, this.priceTag(state.cost!), tr('Lv. {0} → {1}', state.level, state.level + 1)));
    }
    this.scroll.append(list, el('p', 'tree-hint', 'Drag to explore. Select a skill to see what changes.'));
  }

  /**
   * 영웅 상태표. preview(고른 노드)가 있으면 한 단계 올렸을 때 바뀌는 카드만, 바뀌는 값을 '→'로 보인다.
   * 없으면 고용한 영웅과 파티 카드를 모두 보이고 영웅마다 최근 초당 골드를 단다.
   */
  private showSheet(preview?: string): void {
    const cards = heroSheet(this.model.getProgress(), this.model.data, preview);
    const shown = preview ? cards.filter((c) => c.rows.some((r) => r.next !== undefined)) : cards.filter((c) => c.hired);
    if (!shown.length) return;
    const rates = preview ? undefined : this.o.goldRate?.();
    const box = el('div', 'tree-sheet');
    if (preview) box.append(el('h3', '', 'Stats after this upgrade'));
    for (const card of shown) box.append(this.sheetCard(card, rates?.[card.cls as ClassId]));
    this.scroll.append(box);
  }

  private sheetCard(card: SheetCard, rate: number | undefined): HTMLElement {
    const box = el('section', 'tree-card');
    const head = el('header', 'tree-card-head');
    if (card.cls !== 'party') head.append(el('span', `tree-card-face portrait portrait-${card.cls} ${BRANCH_CLASS[card.cls]}`));
    head.append(el('b', '', card.cls === 'party' ? 'Party' : HERO_NAME[card.cls]));
    if (rate !== undefined && rate > 0) {
      const earn = el('span', 'tree-card-rate');
      earn.append(el('span', 'hud-coin'), document.createTextNode(tr('{0}/s', rate < 10 ? rate.toFixed(1) : formatNumber(rate))));
      head.append(earn);
    }
    box.append(head);
    const rows = el('dl', 'tree-card-rows');
    for (const r of card.rows) {
      const dd = el('dd', 'q-num');
      dd.textContent = sheetValue(r.unit, r.now);
      if (r.next !== undefined) {
        const next = el('span', 'tree-next');
        next.textContent = ' → ' + sheetValue(r.unit, r.next);
        dd.append(next);
      }
      rows.append(el('dt', '', r.label), dd);
    }
    box.append(rows);
    return box;
  }

  /** 앞 기술 → 고른 기술 → 다음 기술 */
  private chain(def: NodeDef): HTMLElement {
    const box = el('div', 'tree-chain');
    const bit = (id: string, me = false): HTMLButtonElement => {
      const other = this.model.def(id), st = this.model.state(id), b = el('button', `tree-bit${me ? ' me' : ''}${st.kind === 'locked' ? ' locked' : ''}`);
      b.type = 'button';
      const art = svg('svg');
      art.setAttribute('viewBox', '-39 -39 78 78');
      art.innerHTML = `<rect x="-39" y="-39" width="78" height="78" fill="${st.bought ? fabric(other.branch) : '#e6ecf7'}"/><rect x="-31" y="-31" width="62" height="62" rx="9" fill="#fffdf8"/>`;
      art.append(emblemAt(id, -27, -27, 54));
      b.append(art);
      b.title = tr(other.name);
      b.setAttribute('aria-label', b.title);
      if (!me) b.addEventListener('click', () => this.focus(id));
      return b;
    };
    const group = (ids: string[]): HTMLElement => { const g = el('span', 'tree-kin' + (ids.length > 3 ? ' many' : '')); g.append(...ids.map(id => bit(id))); return g; };
    if (def.requires.length) box.append(group(def.requires));
    else { const home = el('span', 'tree-bit'); home.innerHTML = journalIcons.house; box.append(home); }
    box.append(el('i', ''), bit(def.id, true));
    const kids = this.model.data.nodes.filter(n => n.requires.includes(def.id)).map(n => n.id);
    if (kids.length) box.append(el('i', ''), group(kids));
    return box;
  }

  private blessing(def: NodeDef): HTMLElement {
    const { levels } = this.model.getProgress(), lv = levels[def.id] ?? 0, mix = el('div', 'tree-blessing');
    const seal = (at: number) => {
      const style = blessingStyle(this.model.data.nodes, { ...levels, [def.id]: at });
      const orb = el('span', 'tree-blessing-orb', '✦');
      orb.style.setProperty('--aura', style.color);
      orb.style.setProperty('--size', (24 + style.strength * 12) + 'px');
      const labels = BRANCHES.filter((_, i) => style.mask & (1 << i)).map(k => tr(STAT_TEXT[k].label));
      orb.title = labels.join(' + ') || tr('Priest');
      orb.setAttribute('role', 'img');
      orb.setAttribute('aria-label', orb.title);
      return orb;
    };
    mix.append(seal(lv));
    if (lv < def.maxLevel && BRANCHES.includes(def.effects[0]?.stat)) mix.append('→', seal(lv + 1));
    return mix;
  }

  private renderPanel(): void {
    const d = this.model.detail(), top = this.shown === (d?.id ?? null) ? this.scroll.scrollTop : 0;
    this.shown = d?.id ?? null;
    this.scroll.replaceChildren();
    this.buyBtn.hidden = !d;
    this.batchBtn.hidden = true;
    if (!d) {
      const tabs = el('div', 'tree-tabs');
      for (const [key, label] of [['upgrades', 'Upgrades'], ['stats', 'Stats']] as const) {
        const b = el('button', 'q-plain tree-tab', label);
        b.type = 'button';
        b.setAttribute('aria-pressed', String(this.tab === key));
        b.addEventListener('click', () => { this.tab = key; this.shown = null; this.scroll.scrollTop = 0; this.renderPanel(); });
        tabs.append(b);
      }
      this.scroll.append(tabs);
      if (this.tab === 'stats') this.showSheet();
      else this.showUpgrades();
      this.scroll.scrollTop = top;
      return;
    }
    const def = this.model.def(d.id), st = this.model.state(d.id), scroll = this.scroll;
    const back = el('button', 'tree-back', '‹ All upgrades');
    back.type = 'button';
    back.addEventListener('click', () => { this.model.select(null); this.refresh(); });
    const pips = el('div', 'tree-pips');
    if (def.maxLevel > 1) for (let i = 0; i < def.maxLevel; i++) pips.append(el('i', i < st.level ? 'on' : ''));
    const level = el('b', 'q-num');
    level.textContent = d.level;
    pips.append(level);
    scroll.append(back, this.chain(def), el('h2', '', d.title), pips, el('p', '', d.desc));
    const effects = el('div', 'tree-effects');
    for (const text of d.effects) {
      const row = el('div', ''), part = splitEffect(text);
      if (part) {
        const value = el('b', 'q-num'), next = el('span', 'tree-next');
        next.textContent = ' → ' + part.next;
        value.append(part.now, next);
        row.append(el('span', '', part.label), value);
      } else row.textContent = text;
      effects.append(row);
    }
    if (d.effects.length) scroll.append(effects);
    if (d.kind === 'locked') {
      if (d.reason) scroll.append(el('b', 'tree-reason', d.reason));
      for (const id of st.missing) scroll.append(this.offer(id, el('span', 'tree-offer-price', '↗')));
    } else {
      if (d.reason) scroll.append(el('b', 'tree-reason r-' + d.kind, d.reason));
      if (def.branch === 'priest') scroll.append(this.blessing(def));
    }
    const art = Object.values(POWER_ART).find(a => a.node === d.id);
    if (art) {
      const box = el('section', 'tree-art');
      box.append(el('h3', '', 'Field visuals'));
      for (const [i, threshold] of ART_LEVELS.entries()) {
        const line = el('div', st.level >= threshold ? 'learned' : '');
        line.append(el('b', '', tr('Lv {0}', threshold)), el('span', '', art.names[i]));
        if (st.level >= threshold) line.append(el('strong', '', '✓'));
        box.append(line);
      }
      scroll.append(box);
    }
    if (d.kind !== 'locked') this.showSheet(d.id);
    const more = this.model.data.nodes.filter(n => n.id !== d.id && this.model.state(n.id).kind === 'affordable')
      .map(n => ({ id: n.id, cost: this.model.state(n.id).cost! })).sort((a, b) => a.cost - b.cost).slice(0, 3);
    if (more.length) {
      const list = el('div', 'tree-offers');
      list.append(el('h3', '', 'Also ready'), ...more.map(n => this.offer(n.id, this.priceTag(n.cost))));
      scroll.append(list);
    }
    const { count, cost } = d.canBuy ? this.model.quote(5) : { count: 0, cost: 0 };
    if (count > 1) {
      this.batchBtn.hidden = false;
      this.batchBtn.replaceChildren(el('span', '', tr('Upgrade +{0}', count)), el('span', 'hud-coin'), el('b', 'q-num', formatCost(cost)));
    }
    this.buyBtn.disabled = !d.canBuy;
    if (d.kind === 'maxed' || d.kind === 'locked') this.buyBtn.textContent = tr(d.kind === 'maxed' ? 'MAX' : 'Locked');
    else this.buyBtn.replaceChildren(el('span', '', def.id.endsWith('_unlock') ? 'Hire' : 'Upgrade'), el('span', 'hud-coin'), el('b', 'q-num', d.cost!));
    scroll.scrollTop = top;
  }

  // ----- 조작 -----

  private measure(): void {
    // 열리는 동안의 축소 애니메이션을 제외한 실제 지도 크기를 쓴다.
    const { w, h } = this.size;
    if (w === this.map.clientWidth && h === this.map.clientHeight) return;      // 미끄러지는 중에 멈추지 않게
    this.size = { w: Math.max(1, this.map.clientWidth), h: Math.max(1, this.map.clientHeight) };
    this.setView({ scale: this.view.scale, tx: this.view.tx + (this.size.w - w) / 2, ty: this.view.ty + (this.size.h - h) / 2 });
  }

  private setView(v: View): void {
    cancelAnimationFrame(this.glide);
    this.view = clampView(v, this.layout.bounds, this.size);
    this.applyView();
  }

  private applyView(): void {
    this.world.setAttribute('transform', `translate(${this.view.tx} ${this.view.ty}) scale(${this.view.scale})`);
    this.sheet.classList.toggle('near', this.view.scale > NEAR_SCALE);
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
      if (e.button !== 0) return;
      try { m.setPointerCapture(e.pointerId); } catch { /* 합성 이벤트 등: 캡처 없이 진행 */ }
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
        // 이미 고른 노드를 한 번 더 누르면 산다
        if (this.downNode && this.downNode === this.model.selected) this.purchase(1);
        else {
          if (this.downNode) this.o.onTap?.();
          this.model.select(this.downNode);
          this.refresh();
        }
      }
      if (this.pointers.size === 0) { this.dragging = false; m.classList.remove('dragging'); }
      if (this.pointers.size === 1) this.pinchDist = 0;
    };
    m.addEventListener('pointerup', end);
    m.addEventListener('pointercancel', end);
    m.addEventListener('lostpointercapture', end);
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
