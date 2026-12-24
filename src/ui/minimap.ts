import { bindAria } from '../i18n';
// 왼쪽 위의 둥근 미니맵: 집이 가운데, 지금 보는 쪽이 늘 위. 네 땅의 색, 보물·우두머리·마왕성, 지금까지 닿은 거리(점선),
// 겨누는 쪽(부채꼴), 날아가는 기술, 습격이 오는 쪽(붉은 화살)을 그린다.
import type { SectorDef } from '../sim/types';
import { ICON, type HudView } from './hud';
import { closedPath, wobbly } from './ink-shape';
import { coastRadius } from '../sim/coast';
import { drawFog } from './fog-layer';

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
/** 1보다 작을수록 가까운 곳을 넓게 편다. */
const SPREAD = 0.6;
const LAND: Record<string, string> = { default: '#8fc862', autumn: '#dd9440', kingdom: '#ecd068', snow: '#eef0e6' };
const INK = '#1d1420';
/** +/− 단추로 고르는 미니맵 반경(m): 넓게(둘레의 바다까지 세계 전체) → 좁게. */
export const MINIMAP_RANGES = [11_800, 4000, 1500, 500] as const;
const START_ZOOM = 1;

/** 방위 bearing, 거리 r의 곳이 놓이는 지도 자리(반지름 1, 오른쪽·아래가 +). view: 지금 보는 방위. */
export function mapPoint(bearing: number, r: number, view: number, max: number): { x: number; y: number } {
  const k = Math.pow(Math.min(1, Math.max(0, r / max)), SPREAD);
  return { x: k * Math.sin(bearing - view), y: -k * Math.cos(bearing - view) };
}

const shapeOf = (svg: string): Path2D => new Path2D(/ d="([^"]+)"/.exec(svg)![1]);

export class Minimap {
  /** 미니맵 전체(그림 + 확대·축소 단추). 누르면 전체 지도(단추는 제외). */
  readonly el = document.createElement('div');
  private readonly canvas = document.createElement('canvas');
  private readonly g = this.canvas.getContext('2d')!;
  private zoom = START_ZOOM;
  private readonly zoomIn: HTMLButtonElement;
  private readonly zoomOut: HTMLButtonElement;
  private readonly shape = { house: shapeOf(ICON.house), castle: shapeOf(ICON.castle), miniboss: shapeOf(ICON.miniboss), portal: shapeOf(ICON.portal), chest: shapeOf(ICON.chest) };

  private rim = new Path2D();
  private rimR = 0;

  constructor(parent: HTMLElement, private readonly max: number, private readonly sectors: readonly SectorDef[]) {
    this.el.className = 'hud-map';
    this.canvas.className = 'hud-map-canvas';
    this.el.append(this.canvas);
    const box = document.createElement('div');
    box.className = 'hud-map-zoom';
    const button = (text: string, label: string, step: number): HTMLButtonElement => {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = text; bindAria(b, label);
      b.addEventListener('pointerdown', (e) => e.stopPropagation());
      b.addEventListener('click', (e) => { e.stopPropagation(); this.setZoom(this.zoom + step); });
      box.append(b);
      return b;
    };
    this.zoomIn = button('+', 'Zoom in', 1);
    this.zoomOut = button('−', 'Zoom out', -1);
    this.el.append(box);
    parent.appendChild(this.el);
    this.setZoom(START_ZOOM);
  }

  /** 지금 미니맵이 보여 주는 반경(m). */
  get range(): number { return MINIMAP_RANGES[this.zoom]; }

  /** 확대 단계(0: 세계 전체 ~ 끝: 가장 가까이). 범위 밖이면 끝에 붙는다. */
  setZoom(z: number): void {
    this.zoom = Math.max(0, Math.min(MINIMAP_RANGES.length - 1, z));
    this.zoomIn.disabled = this.zoom === MINIMAP_RANGES.length - 1;
    this.zoomOut.disabled = this.zoom === 0;
  }

  /** bearing: 지금 보는 방위(깨진 값이 걸러진 것). */
  update(v: HudView, bearing: number): void {
    const size = this.canvas.clientWidth;
    if (size <= 0) return;
    const max = this.range;
    const dpr = Math.min(window.devicePixelRatio || 1, 2), px = Math.round(size * dpr);
    if (this.canvas.width !== px) this.canvas.width = this.canvas.height = px;
    const g = this.g, c = size / 2, R = c - 14;             // 둘레는 가장자리 표식 자리로 남긴다
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, size, size);
    g.translate(c, c);

    this.frame(R);
    g.globalAlpha = 0.95;
    g.fillStyle = '#5fb3cf'; g.fill(this.rim);
    g.save();
    if (max > this.max) {
      // 섬 둘레는 바다: 물가의 흰 거품과 모래, 그 안이 땅이다
      const land = this.shore(R, max);
      g.rotate(-bearing); g.lineJoin = 'round';
      g.lineWidth = 5; g.strokeStyle = 'rgba(235, 252, 255, 0.75)'; g.stroke(land);
      g.lineWidth = 2; g.strokeStyle = INK; g.stroke(land);
      g.clip(land); g.rotate(bearing);
    }
    for (const s of this.sectors) {
      g.beginPath(); g.moveTo(0, 0);
      g.arc(0, 0, R, s.fromDeg * DEG - bearing - Math.PI / 2, s.toDeg * DEG - bearing - Math.PI / 2);
      g.fillStyle = LAND[s.theme] ?? LAND.default; g.fill();
    }
    // 땅과 땅 사이의 먹선
    g.globalAlpha = 1;
    g.strokeStyle = INK; g.lineWidth = 1.6;
    for (const s of this.sectors) {
      const a = s.fromDeg * DEG - bearing - Math.PI / 2;
      g.beginPath(); g.moveTo(Math.cos(a) * 9, Math.sin(a) * 9); g.lineTo(Math.cos(a) * R, Math.sin(a) * R); g.stroke();
    }
    g.restore();
    // 아직 밝히지 않은 곳
    if (v.fog) {
      g.save(); g.beginPath(); g.arc(0, 0, R, 0, TAU); g.clip();
      drawFog(g, v.fog, R, bearing, max);
      g.restore();
    }
    // 겨누는 쪽
    const me = v.pet ? mapPoint(v.pet.bearing, v.pet.r, bearing, max) : { x: 0, y: 0 }, px0 = me.x * R, py0 = me.y * R;
    g.save(); g.beginPath(); g.arc(0, 0, R, 0, TAU); g.clip();
    g.beginPath(); g.moveTo(px0, py0); g.arc(px0, py0, v.pet ? 2 * R : R, -Math.PI / 2 - 0.16, -Math.PI / 2 + 0.16);
    g.fillStyle = 'rgba(255, 255, 230, 0.6)'; g.fill();
    g.restore();
    // 지금까지 닿은 거리
    const reach = R * -mapPoint(0, v.bestDistance, 0, max).y;
    if (reach > 8 && reach < R - 1) {
      g.beginPath(); g.arc(0, 0, reach, 0, TAU); g.setLineDash([3, 4]); g.lineWidth = 1.5; g.strokeStyle = 'rgba(29, 20, 32, 0.6)'; g.stroke(); g.setLineDash([]);
    }
    // 손으로 그은 테두리: 먹선, 종이 띠, 먹선
    g.lineWidth = 9; g.strokeStyle = INK; g.stroke(this.rim);
    g.lineWidth = 3.4; g.strokeStyle = '#f5e8ca'; g.stroke(this.rim);

    const seen = (b: number, r: number): boolean => !v.fog || v.fog.seen(r * Math.sin(b), r * Math.cos(b));
    for (const l of v.landmarks) {
      if (l.r > max || !seen(l.bearing, l.r)) continue;
      const p = mapPoint(l.bearing, l.r, bearing, max);
      this.badge(p.x * R, p.y * R, this.shape[l.kind], !l.reachable ? '#b9b4ac' : l.kind === 'portal' ? '#d185ff' : l.kind === 'chest' ? '#ffd23a' : '#ff6a4a', l.reachable ? 16 : 12);
    }
    // 마왕성은 반경 밖이면 가장자리에서 그쪽을 가리킨다
    const castle = mapPoint(0, this.max, bearing, max);
    if (seen(0, this.max - 1)) this.badge(castle.x * R, castle.y * R, this.shape.castle, '#d59bff', 18);
    if (v.humanCastle !== null) {
      const keep = mapPoint(Math.PI, v.humanCastle, bearing, max);
      this.badge(keep.x * R, keep.y * R, this.shape.castle, '#8fc0ff', 18);
    }
    this.badge(0, 0, this.shape.house, '#fff6dc', 16);

    // 고양이가 있는 자리
    if (v.pet) { g.beginPath(); g.arc(px0, py0, 5.5, 0, TAU); g.fillStyle = '#ff9a3c'; g.fill(); g.lineWidth = 2.4; g.strokeStyle = INK; g.stroke(); }
    if (v.phase === 'run' && !v.pet && v.skillDistance !== null && Number.isFinite(v.skillDistance)) {
      const y = mapPoint(0, v.skillDistance, 0, max).y * R;
      g.beginPath(); g.moveTo(0, 0); g.lineTo(0, y); g.lineWidth = 3; g.strokeStyle = '#ff8a2c'; g.stroke();
      g.beginPath(); g.arc(0, y, 4.5, 0, TAU); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 2; g.stroke();
    }
    // 북쪽은 화면과 함께 회전한다. 바깥쪽 먹선에 눈금과 나침반 바늘만 얹는다.
    g.save();
    g.rotate(-bearing);
    for (let i = 0; i < 24; i++) {
      g.beginPath(); g.moveTo(0, -R); g.lineTo(0, -R + (i % 6 ? 3 : 7));
      g.lineWidth = i % 6 ? 1.3 : 2.8; g.strokeStyle = INK; g.stroke();
      g.rotate(TAU / 24);
    }
    g.translate(0, -R + 1);
    g.beginPath(); g.moveTo(0, -9); g.lineTo(6, 7); g.lineTo(0, 4); g.lineTo(-6, 7); g.closePath();
    g.fillStyle = '#ff5137'; g.fill(); g.lineWidth = 2; g.stroke();
    g.restore();
    if (v.raidBearing !== null) {
      g.save(); g.rotate(v.raidBearing - bearing);
      g.beginPath(); g.moveTo(0, -R + 8); g.lineTo(-9, -R - 10); g.lineTo(9, -R - 10); g.closePath();
      g.fillStyle = '#ff3a2e'; g.fill(); g.lineWidth = 2; g.strokeStyle = INK; g.stroke();
      g.restore();
    }
  }

  private coast = new Path2D();
  private coastKey = '';
  /** 정북이 위인 섬의 물가. */
  private shore(R: number, max: number): Path2D {
    const key = `${R}:${max}`;
    if (key !== this.coastKey) {
      this.coastKey = key;
      this.coast = new Path2D(closedPath(Array.from({ length: 120 }, (_, i) => {
        const a = i / 120 * TAU, p = mapPoint(a, coastRadius(a), 0, max);
        return { x: p.x * R, y: p.y * R };
      })));
    }
    return this.coast;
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
