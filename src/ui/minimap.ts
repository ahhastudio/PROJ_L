// 왼쪽 위의 둥근 미니맵: 집이 가운데, 지금 보는 쪽이 늘 위. 네 땅의 색, 보물·우두머리·마왕성, 지금까지 닿은 거리(점선),
// 겨누는 쪽(부채꼴), 날아가는 기술, 습격이 오는 쪽(붉은 화살)을 그린다.
import type { SectorDef } from '../sim/types';
import { ICON, type HudView } from './hud';
import { closedPath, wobbly } from './ink-shape';
import { drawFog } from './fog-layer';

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
/** 1보다 작을수록 가까운 곳을 넓게 편다. */
const SPREAD = 0.6;
const LAND: Record<string, string> = { default: '#8fc862', autumn: '#dd9440', kingdom: '#ecd068', snow: '#eef0e6' };
const INK = '#1d1420';

/** 방위 bearing, 거리 r의 곳이 놓이는 지도 자리(반지름 1, 오른쪽·아래가 +). view: 지금 보는 방위. */
export function mapPoint(bearing: number, r: number, view: number, max: number): { x: number; y: number } {
  const k = Math.pow(Math.min(1, Math.max(0, r / max)), SPREAD);
  return { x: k * Math.sin(bearing - view), y: -k * Math.cos(bearing - view) };
}

const shapeOf = (svg: string): Path2D => new Path2D(/ d="([^"]+)"/.exec(svg)![1]);

export class Minimap {
  readonly el = document.createElement('canvas');
  private readonly g = this.el.getContext('2d')!;
  private readonly shape = { house: shapeOf(ICON.house), castle: shapeOf(ICON.castle), miniboss: shapeOf(ICON.miniboss), chest: shapeOf(ICON.chest) };

  private rim = new Path2D();
  private rimR = 0;

  constructor(parent: HTMLElement, private readonly max: number, private readonly sectors: readonly SectorDef[]) {
    this.el.className = 'hud-map';
    parent.appendChild(this.el);
  }

  /** bearing: 지금 보는 방위(깨진 값이 걸러진 것). */
  update(v: HudView, bearing: number): void {
    const size = this.el.clientWidth;
    if (size <= 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2), px = Math.round(size * dpr);
    if (this.el.width !== px) this.el.width = this.el.height = px;
    const g = this.g, c = size / 2, R = c - 14;             // 둘레는 가장자리 표식 자리로 남긴다
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, size, size);
    g.translate(c, c);

    this.frame(R);
    g.globalAlpha = 0.95;
    g.fillStyle = '#f5e8ca'; g.fill(this.rim);
    for (const s of this.sectors) {
      g.beginPath(); g.moveTo(0, 0);
      g.arc(0, 0, R, s.fromDeg * DEG - bearing - Math.PI / 2, s.toDeg * DEG - bearing - Math.PI / 2);
      g.fillStyle = LAND[s.theme] ?? LAND.default; g.fill();
    }
    // 땅과 땅 사이의 먹선, 가장자리의 빗금 그늘
    g.globalAlpha = 1;
    g.strokeStyle = INK; g.lineWidth = 1.6;
    for (const s of this.sectors) {
      const a = s.fromDeg * DEG - bearing - Math.PI / 2;
      g.beginPath(); g.moveTo(Math.cos(a) * 9, Math.sin(a) * 9); g.lineTo(Math.cos(a) * R, Math.sin(a) * R); g.stroke();
    }
    // 아직 밝히지 않은 곳
    if (v.fog) {
      g.save(); g.beginPath(); g.arc(0, 0, R, 0, TAU); g.clip();
      drawFog(g, v.fog, R, bearing, this.max);
      g.restore();
    }
    g.save();
    g.beginPath(); g.arc(0, 0, R, 0, TAU); g.clip();
    g.beginPath(); g.arc(0, 0, R, 0, TAU); g.arc(-R * 0.2, -R * 0.24, R * 1.02, 0, TAU, true); g.clip('evenodd');
    g.beginPath(); g.globalAlpha = 0.5; g.lineWidth = 1.3;
    for (let x = -R * 2; x < R * 2; x += 5) { g.moveTo(x, R); g.lineTo(x + R * 1.3, -R); }
    g.stroke();
    g.restore();
    // 겨누는 쪽
    g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, R, -Math.PI / 2 - 0.16, -Math.PI / 2 + 0.16);
    g.fillStyle = 'rgba(255, 255, 230, 0.6)'; g.fill();
    // 지금까지 닿은 거리
    const reach = R * -mapPoint(0, v.bestDistance, 0, this.max).y;
    if (reach > 8) {
      g.beginPath(); g.arc(0, 0, reach, 0, TAU); g.setLineDash([3, 4]); g.lineWidth = 1.5; g.strokeStyle = 'rgba(29, 20, 32, 0.6)'; g.stroke(); g.setLineDash([]);
    }
    // 손으로 그은 테두리: 먹선, 종이 띠, 먹선
    g.lineWidth = 9; g.strokeStyle = INK; g.stroke(this.rim);
    g.lineWidth = 3.4; g.strokeStyle = '#f5e8ca'; g.stroke(this.rim);

    const seen = (b: number, r: number): boolean => !v.fog || v.fog.seen(r * Math.sin(b), r * Math.cos(b));
    for (const l of v.landmarks) {
      if (!seen(l.bearing, l.r)) continue;
      const p = mapPoint(l.bearing, l.r, bearing, this.max);
      this.badge(p.x * R, p.y * R, this.shape[l.kind], !l.reachable ? '#b9b4ac' : l.kind === 'chest' ? '#ffd23a' : '#ff6a4a', l.reachable ? 16 : 12);
    }
    const castle = mapPoint(0, this.max, bearing, this.max);
    if (seen(0, this.max - 1)) this.badge(castle.x * R, castle.y * R, this.shape.castle, '#d59bff', 18);
    if (v.humanCastle !== null) {
      const keep = mapPoint(Math.PI, v.humanCastle, bearing, this.max);
      this.badge(keep.x * R, keep.y * R, this.shape.castle, '#8fc0ff', 18);
    }
    this.badge(0, 0, this.shape.house, '#fff6dc', 16);

    if (v.phase === 'run' && v.skillDistance !== null && Number.isFinite(v.skillDistance)) {
      const y = mapPoint(0, v.skillDistance, 0, this.max).y * R;
      g.beginPath(); g.moveTo(0, 0); g.lineTo(0, y); g.lineWidth = 3; g.strokeStyle = '#ff8a2c'; g.stroke();
      g.beginPath(); g.arc(0, y, 4.5, 0, TAU); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 2; g.stroke();
    }
    if (v.raidBearing !== null) {
      g.save(); g.rotate(v.raidBearing - bearing);
      g.beginPath(); g.moveTo(0, -R + 8); g.lineTo(-9, -R - 10); g.lineTo(9, -R - 10); g.closePath();
      g.fillStyle = '#ff3a2e'; g.fill(); g.lineWidth = 2; g.strokeStyle = INK; g.stroke();
      g.restore();
    }
  }

  /** 둘레의 길을 크기가 바뀔 때만 다시 만든다. */
  private frame(R: number): void {
    if (this.rimR === R) return;
    this.rimR = R;
    this.rim = new Path2D(closedPath(wobbly(R, 4, 0.016, 32)));
  }

  /** 먹선을 두른 그림 하나(24×24 그림을 s 크기로). */
  private badge(x: number, y: number, shape: Path2D, color: string, s: number): void {
    const g = this.g, k = s / 24;
    g.save();
    g.translate(x - s / 2, y - s / 2); g.scale(k, k);
    g.lineJoin = 'round'; g.lineWidth = 3 / k; g.strokeStyle = INK; g.stroke(shape);
    g.fillStyle = color; g.fill(shape, 'evenodd');
    g.restore();
  }
}
