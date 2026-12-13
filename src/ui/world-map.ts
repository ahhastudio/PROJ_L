// 전체 지도: 화면을 덮는 정북이 위인 잉크 지도. 밝혀진 곳에만 보물·우두머리·볼거리·성이 보이고,
// 나머지는 안개(fog-layer.ts)로 덮인다. 미니맵과 같은 거리 압축(mapPoint)을 쓴다.
import './world-map.css';
import { formatDistance, formatNumber } from './format';
import type { RaidPhase } from '../game-flow';
import type { RaidInfo } from '../game-view';
import type { Fog } from '../sim/fog';
import { cracks, drawSeals } from './seals';
import type { ClassId, GameData, WonderId } from '../sim/types';
import { drawFog } from './fog-layer';
import { ICON } from './hud';
import { closedPath, wobbly } from './ink-shape';
import { mapPoint } from './minimap';

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
const INK = '#1d1420';
const PAPER = '#f5e8ca';
const LAND: Record<string, string> = { default: '#8fc862', autumn: '#dd9440', kingdom: '#ecd068', snow: '#eef0e6' };
const WONDER_NAME: Record<WonderId, string> = { tree: 'World Tree', dwarf: 'Dwarf Hall', dragon: "Dragon's Roost", bones: 'Giant Bones' };
const FONT = 'system-ui, sans-serif';

export interface DefenseSnapshot {
  phase: RaidPhase;
  placeLeft: number;
  house: number;
  fence: number | null;
  nearest: RaidInfo | null;
}

export function defenseReadout(d: DefenseSnapshot): string[] {
  if (d.phase === 'place') return ['Placement', Math.ceil(d.placeLeft) + 's left'];
  const labels = ['House ' + Math.ceil(d.house * 100) + '%'];
  if (d.fence !== null) labels.push('Fence ' + Math.ceil(d.fence * 100) + '%');
  if (d.nearest) {
    const dir = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(d.nearest.bearing / TAU * 8) % 8];
    labels.push(formatNumber(d.nearest.left) + ' left', dir + ' · ' + formatDistance(d.nearest.distance));
  }
  return labels;
}

export interface WorldMapView {
  fog: Fog;
  landmarksDone: readonly string[];
  wondersDone: readonly WonderId[];
  castleFallen: boolean;
  seals?: readonly ClassId[];
  demonLordDefeated: boolean;
  bestDistance: number;
  /** 지금 겨누는 방위(라디안) */
  aim: number;
}

const shapeOf = (svg: string): Path2D => new Path2D(/ d="([^"]+)"/.exec(svg)![1]);

export class WorldMap {
  readonly el = document.createElement('dialog');
  private readonly title = document.createElement('strong');
  private readonly readout = document.createElement('div');
  private readonly canvas = document.createElement('canvas');
  private readonly g = this.canvas.getContext('2d')!;
  private readonly shape = { house: shapeOf(ICON.house), castle: shapeOf(ICON.castle), miniboss: shapeOf(ICON.miniboss), chest: shapeOf(ICON.chest), wonder: shapeOf(ICON.tree) };
  private readonly max: number;
  /** 지도 밖을 눌렀다(기본: 닫기) */
  onDismiss: () => void = () => this.close();
  private last = '';

  constructor(parent: HTMLElement, private readonly data: GameData) {
    this.max = data.balance.roadLength;
    this.el.className = 'world-map';
    this.el.setAttribute('aria-label', 'World map');
    this.canvas.className = 'world-map-canvas';
    this.title.className = 'world-map-paused';
    this.title.tabIndex = -1;
    this.readout.className = 'world-map-defense';
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'world-map-close';
    close.textContent = '×';
    close.setAttribute('aria-label', 'Close map and resume');
    close.addEventListener('click', () => this.onDismiss());
    this.el.append(this.title, this.canvas, this.readout, close);
    this.el.addEventListener('cancel', e => { e.preventDefault(); this.onDismiss(); });
    this.el.addEventListener('click', e => { if (e.target === this.el) this.onDismiss(); });
    parent.append(this.el);
  }

  get isOpen(): boolean { return this.el.open; }

  open(defense?: DefenseSnapshot): void {
    this.title.textContent = defense ? 'Defense paused' : 'Game paused';
    this.readout.replaceChildren();
    if (defense) for (const label of defenseReadout(defense)) {
      const tag = document.createElement('span');
      tag.textContent = label;
      this.readout.append(tag);
    }
    this.last = '';
    this.el.showModal();
    this.title.focus({ preventScroll: true });
  }

  close(): void { this.el.close(); }

  /** 열려 있을 때만, 바뀐 것이 있을 때만 다시 그린다. */
  update(v: WorldMapView): void {
    if (!this.isOpen) return;
    const size = this.canvas.clientWidth;
    if (size <= 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2), px = Math.round(size * dpr);
    const key = `${px}|${v.fog.version}|${v.landmarksDone.length}|${v.wondersDone.length}|${v.castleFallen}|${v.demonLordDefeated}|${v.seals?.join() ?? "-"}|${Math.round(v.bestDistance)}|${v.aim.toFixed(2)}`;
    if (key === this.last) return;
    this.last = key;
    if (this.canvas.width !== px) this.canvas.width = this.canvas.height = px;
    this.draw(v, size, dpr);
  }

  private draw(v: WorldMapView, size: number, dpr: number): void {
    const g = this.g, c = size / 2, R = c - 34;
    const at = (b: number, r: number) => { const p = mapPoint(b, r, 0, this.max); return { x: p.x * R, y: p.y * R }; };
    const radius = (r: number) => -mapPoint(0, r, 0, this.max).y * R;
    const seen = (b: number, r: number) => v.fog.seen(r * Math.sin(b), r * Math.cos(b));
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, size, size);
    g.translate(c, c);
    const rim = new Path2D(closedPath(wobbly(R, 6, 0.012, 48)));

    // 땅
    g.fillStyle = PAPER; g.fill(rim);
    g.save(); g.clip(rim);
    for (const s of this.data.sectors) {
      g.beginPath(); g.moveTo(0, 0);
      g.arc(0, 0, R * 1.05, s.fromDeg * DEG - Math.PI / 2, s.toDeg * DEG - Math.PI / 2);
      g.fillStyle = LAND[s.theme] ?? LAND.default; g.fill();
    }
    g.strokeStyle = INK; g.lineWidth = 2;
    for (const s of this.data.sectors) {
      const a = s.fromDeg * DEG - Math.PI / 2;
      g.beginPath(); g.moveTo(Math.cos(a) * 14, Math.sin(a) * 14); g.lineTo(Math.cos(a) * R, Math.sin(a) * R); g.stroke();
    }
    // 문지기 고리와 마왕령 결계
    g.setLineDash([7, 6]);
    for (const w of this.data.zones.gatekeepers) { g.beginPath(); g.arc(0, 0, radius(w), 0, TAU); g.lineWidth = 2; g.strokeStyle = 'rgba(29, 20, 32, 0.7)'; g.stroke(); }
    g.beginPath(); g.arc(0, 0, radius(this.data.zones.barrierAt), 0, TAU); g.lineWidth = 3; g.strokeStyle = '#8a3fd1'; g.stroke();
    g.setLineDash([]);
    // 안개
    drawFog(g, v.fog, R, 0, this.max, 7);
    g.restore();

    // 구역 이름: 각 고리의 가운데 거리, 밝혀진 쪽 가운데 북쪽에 가까운 곳(인간 왕국 쪽에는 쓰지 않는다)
    g.font = `700 ${Math.max(12, R * 0.036)}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const z of this.data.zones.zones) {
      const mid = (z.from + z.to) / 2;
      const deg = [20, 340, 60, 300, 100, 260].find((d) => seen(d * DEG, mid));
      if (deg === undefined) continue;
      const p = at(deg * DEG, mid);
      this.label(z.name, p.x, p.y, INK, PAPER);
    }
    // 지금까지 닿은 거리
    if (v.bestDistance > 0) {
      g.beginPath(); g.arc(0, 0, radius(v.bestDistance), 0, TAU);
      g.setLineDash([4, 5]); g.lineWidth = 2; g.strokeStyle = 'rgba(29, 20, 32, 0.65)'; g.stroke(); g.setLineDash([]);
    }
    // 테두리
    g.lineWidth = 12; g.strokeStyle = INK; g.stroke(rim);
    g.lineWidth = 4.5; g.strokeStyle = PAPER; g.stroke(rim);

    // 방위 글자
    g.font = `800 20px ${FONT}`;
    for (const [t, b] of [['N', 0], ['E', 90], ['S', 180], ['W', 270]] as const) {
      const a = b * DEG;
      this.label(t, Math.sin(a) * (R + 22), -Math.cos(a) * (R + 22), INK, PAPER);
    }

    // 겨누는 쪽
    g.save(); g.rotate(v.aim);
    g.beginPath(); g.moveTo(0, -18); g.lineTo(0, -R * 0.22);
    g.lineWidth = 4; g.strokeStyle = '#ff8a2c'; g.stroke();
    g.beginPath(); g.moveTo(0, -R * 0.22 - 12); g.lineTo(-8, -R * 0.22 + 2); g.lineTo(8, -R * 0.22 + 2); g.closePath();
    g.fillStyle = '#ff8a2c'; g.fill(); g.lineWidth = 2; g.strokeStyle = INK; g.stroke();
    g.restore();

    // 표식
    g.font = `700 ${Math.max(11, R * 0.028)}px ${FONT}`;
    const big = Math.max(26, R * 0.085);
    for (const l of this.data.landmarks) {
      const b = l.bearingDeg * DEG;
      if (!seen(b, l.r)) continue;
      const p = at(b, l.r), done = v.landmarksDone.includes(l.id);
      this.badge(p.x, p.y, this.shape[l.kind], done ? '#b9b4ac' : l.kind === 'chest' ? '#ffd23a' : '#ff6a4a', big, done);
      this.label(l.name, p.x, p.y + big * 0.85, INK, PAPER);
    }
    for (const w of this.data.wonders) {
      const b = Math.atan2(w.x, w.y), r = Math.hypot(w.x, w.y);
      if (!seen(b, r)) continue;
      const p = at(b, r), done = v.wondersDone.includes(w.id);
      this.badge(p.x, p.y, this.shape.wonder, done ? '#b9b4ac' : '#7fe0c8', big, done);
      this.label(WONDER_NAME[w.id], p.x, p.y + big * 0.85, INK, PAPER);
    }
    const keep = at(Math.PI, this.data.zones.humanCastleAt);
    this.badge(keep.x, keep.y, this.shape.castle, v.castleFallen ? '#b9b4ac' : '#8fc0ff', big * 1.1, v.castleFallen);
    this.label('Human Castle', keep.x, keep.y + big * 0.9, INK, PAPER);
    if (v.seals || v.demonLordDefeated || seen(0, this.max - 1)) {
      const lair = at(0, this.max);
      this.badge(lair.x, lair.y + big * 0.3, this.shape.castle, v.demonLordDefeated ? '#b9b4ac' : '#d59bff', big * 1.2, v.demonLordDefeated);
      if (v.seals && !v.demonLordDefeated) {
        cracks(g, lair.x, lair.y + big * .3, big * .9, v.seals);
        drawSeals(g, lair.x, lair.y + big * 1.54, big * .5, v.seals);
        this.label(v.seals.length === 4 ? 'Fire a 4-hero team attack!' : `Demon Castle · ${v.seals.length}/4 awake`, lair.x, lair.y + big * 2.56, INK, PAPER);
      } else this.label('Demon Castle', lair.x, lair.y + big * 1.25, INK, PAPER);
    }
    this.badge(0, 0, this.shape.house, '#fff6dc', big);
  }

  private label(text: string, x: number, y: number, color: string, halo?: string): void {
    const g = this.g;
    if (halo) { g.lineWidth = 4; g.lineJoin = 'round'; g.strokeStyle = halo; g.strokeText(text, x, y); }
    g.fillStyle = color; g.fillText(text, x, y);
  }

  /** 먹선을 두른 그림 하나(24×24 그림을 s 크기로). done이면 X를 긋는다. */
  private badge(x: number, y: number, shape: Path2D, color: string, s: number, done = false): void {
    const g = this.g, k = s / 24;
    g.save();
    g.translate(x - s / 2, y - s / 2); g.scale(k, k);
    g.lineJoin = 'round'; g.lineWidth = 3 / k; g.strokeStyle = INK; g.stroke(shape);
    g.fillStyle = color; g.fill(shape, 'evenodd');
    if (done) {
      g.beginPath(); g.moveTo(2, 2); g.lineTo(22, 22); g.moveTo(22, 2); g.lineTo(2, 22);
      g.lineCap = 'round'; g.lineWidth = 3.2; g.strokeStyle = '#c0281e'; g.stroke();
    }
    g.restore();
  }
}
