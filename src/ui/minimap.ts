import { bindAria } from '../i18n';
// 자명종(raid-clock.ts) 글자판의 미니맵: 집이 가운데, 지금 보는 쪽이 늘 위. 네 땅의 색, 보물·우두머리·마왕성, 지금까지 닿은 거리(점선),
// 겨누는 쪽(부채꼴), 날아가는 기술, 습격이 오는 쪽(붉은 화살)을 그린다.
import type { SectorDef } from '../sim/types';
import { hudScale, ICON, type HudLandmark, type HudView } from './hud';
import { closedPath } from './ink-shape';
import { coastRadius } from '../sim/coast';
import { drawFog } from './fog-layer';

const TONE = { portal: '#d185ff', chest: '#ffd23a', miniboss: '#ff6a4a' } as const;
const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
/** 1보다 작을수록 가까운 곳을 넓게 편다. */
const SPREAD = 0.6;
const LAND: Record<string, string> = { default: '#8fc862', autumn: '#dd9440', kingdom: '#ecd068', snow: '#eef0e6' };
const INK = '#1d1420';
/** 종과 +/− 키로 고르는 미니맵 반경(m): 넓게(둘레의 바다까지 세계 전체) → 좁게. */
export const MINIMAP_RANGES = [11_800, 4000, 1500, 200] as const;
const START_ZOOM = 1;
/** 그림 한 변과 땅이 보이는 반지름(확대 전 px). 둘레는 가장자리 표식 자리로 남긴다. */
const SIZE = 140, R = 56;

/** 방위 bearing, 거리 r의 곳이 놓이는 지도 자리(반지름 1, 오른쪽·아래가 +). view: 지금 보는 방위. */
export function mapPoint(bearing: number, r: number, view: number, max: number): { x: number; y: number } {
  const k = Math.pow(Math.min(1, Math.max(0, r / max)), SPREAD);
  return { x: k * Math.sin(bearing - view), y: -k * Math.cos(bearing - view) };
}

/** 마물이 몰려오는 길: 주황 띠 위로 집을 향한 꺾쇠가 흘러온다. (x, y)는 집에서 본 길 끝의 자리(px) */
export function drawRoad(g: CanvasRenderingContext2D, x: number, y: number, k: number, main: boolean): void {
  const len = Math.hypot(x, y);
  if (len < 14 * k) return;
  g.save();
  g.rotate(Math.atan2(y, x)); g.lineCap = 'butt'; g.lineJoin = 'round';
  for (const [w, c] of [[11, main ? 'rgba(29, 20, 32, .7)' : 'rgba(29, 20, 32, .4)'], [8, main ? '#ff8a2b' : 'rgba(240, 176, 112, .8)']] as const) {
    g.beginPath(); g.moveTo(0, 0); g.lineTo(len, 0); g.lineWidth = w * k; g.strokeStyle = c; g.stroke();
  }
  const gap = 13 * k, run = performance.now() / 1000 * 1.1 % 1 * gap;
  g.beginPath();
  for (let d = len - run - 3 * k; d > 10 * k; d -= gap) { g.moveTo(d + 2.2 * k, -3 * k); g.lineTo(d - 1.6 * k, 0); g.lineTo(d + 2.2 * k, 3 * k); }
  g.lineWidth = 2 * k; g.strokeStyle = '#7a1f12'; g.stroke();
  g.restore();
}

const shapeOf = (svg: string): Path2D => new Path2D(/ d="([^"]+)"/.exec(svg)![1]);

export class Minimap {
  /** 누르면 전체 지도 */
  readonly el = document.createElement('div');
  private readonly canvas = document.createElement('canvas');
  private readonly g = this.canvas.getContext('2d')!;
  /** 확대 단계(0: 세계 전체 ~ 끝: 가장 가까이) */
  zoom = START_ZOOM;
  private readonly shape = { house: shapeOf(ICON.house), castle: shapeOf(ICON.castle), miniboss: shapeOf(ICON.miniboss), portal: shapeOf(ICON.portal), chest: shapeOf(ICON.chest) };
  private readonly rim = new Path2D();

  constructor(parent: HTMLElement, private readonly max: number, private readonly sectors: readonly SectorDef[]) {
    this.el.className = 'hud-map';
    this.el.setAttribute('role', 'button');
    bindAria(this.el, 'World map');
    this.canvas.className = 'hud-map-canvas';
    this.el.append(this.canvas);
    parent.appendChild(this.el);
    this.rim.arc(0, 0, R, 0, TAU);
  }

  /** 지금 미니맵이 보여 주는 반경(m). */
  get range(): number { return MINIMAP_RANGES[this.zoom]; }

  /** 범위 밖이면 끝에 붙는다. */
  setZoom(z: number): void { this.zoom = Math.max(0, Math.min(MINIMAP_RANGES.length - 1, z)); }

  /** bearing: 지금 보는 방위(깨진 값이 걸러진 것). */
  update(v: HudView, bearing: number): void {
    this.pick(v, bearing);
    const max = this.range;
    // Include the 1.3x clock zoom and oversample the thin ink around small landmarks.
    const px = Math.ceil(SIZE * hudScale() * 1.3 * Math.max(1.5, Math.min(window.devicePixelRatio || 1, 2))), dpr = px / SIZE;
    if (this.canvas.width !== px) this.canvas.width = this.canvas.height = px;
    const g = this.g, c = SIZE / 2;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, SIZE, SIZE);
    g.translate(c, c);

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
    // Recess the dial into the brass surround. Keep markers above the glass.
    const bevel = g.createRadialGradient(0, 0, R * .68, 0, 0, R);
    bevel.addColorStop(0, 'rgba(43,18,32,0)');
    bevel.addColorStop(.8, 'rgba(43,18,32,.08)');
    bevel.addColorStop(1, 'rgba(43,18,32,.37)');
    g.fillStyle = bevel; g.fill(this.rim);
    g.beginPath(); g.arc(0, 0, R - 4, -2.9, -2.18);
    g.strokeStyle = '#fff8d299'; g.lineWidth = 2.2; g.stroke();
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
    g.lineWidth = 3; g.strokeStyle = INK; g.stroke(this.rim);

    const roads = v.raid ? [] : v.roads ?? [];
    roads.forEach((x, i) => {
      const p = mapPoint(x.bearing, Math.min(x.reach, max * .97), bearing, max);
      drawRoad(g, p.x * R, p.y * R, i === roads.length - 1 ? 1 : .7, i === roads.length - 1);
    });
    const seen = (b: number, r: number): boolean => !v.fog || v.fog.seen(r * Math.sin(b), r * Math.cos(b));
    const { goal } = this;
    for (const l of v.landmarks) {
      if (l.r > max) continue;
      const p = mapPoint(l.bearing, l.r, bearing, max);
      this.badge(p.x * R, p.y * R, this.shape[l.kind], !l.reachable ? '#b9b4ac' : l.kind === 'portal' ? '#d185ff' : l.kind === 'chest' ? '#ffd23a' : '#ff6a4a', l.reachable ? 16 : 12);
    }
    // 마왕성은 반경 밖이면 가장자리에서 그쪽을 가리킨다
    const castle = mapPoint(0, this.max, bearing, max);
    const edge = R - 6;
    if (seen(0, this.max - 1)) this.badge(castle.x * edge, castle.y * edge, this.shape.castle, '#d59bff', 18);
    if (v.humanCastle !== null) {
      const keep = mapPoint(Math.PI, v.humanCastle, bearing, max);
      this.badge(keep.x * edge, keep.y * edge, this.shape.castle, '#8fc0ff', 18);
    }
    this.badge(0, 0, this.shape.house, '#fff6dc', 16);

    if (this.zoom === MINIMAP_RANGES.length - 1 && v.guests) {
      g.fillStyle = '#d8342a';
      for (const { monster: m } of v.guests) {
        const r = Math.hypot(m.wx, m.wy);
        if (!m.alive || r >= max) continue;
        const p = mapPoint(Math.atan2(m.wx, m.wy), r, bearing, max);
        g.fillRect(p.x * R - 1.5, p.y * R - 1.5, 3, 3);
      }
    }
    const beat = 1 + .16 * Math.sin(performance.now() / 1000 * TAU * 1.4);
    if (goal && v.phase === 'yard') {
      const p = mapPoint(goal.bearing, Math.min(goal.r, max), bearing, max), k = goal.r > max ? edge : R;
      if (goal.r > max) this.badge(p.x * k, p.y * k, this.shape[goal.kind], TONE[goal.kind], 14);
      for (const [w, c] of [[3.4, INK], [1.8, '#ffe04a']] as const) { g.beginPath(); g.arc(p.x * k, p.y * k, 10 * beat, 0, TAU); g.lineWidth = w; g.strokeStyle = c; g.stroke(); }
    }
    if (v.gift) { const p = mapPoint(v.gift.bearing, v.gift.r, bearing, max), k = max < 1000 && v.gift.r <= max ? 1 : 20 / Math.max(1, Math.hypot(p.x, p.y) * R); this.badge(p.x * R * k, p.y * R * k, this.shape.chest, '#ff7fd0', 17 * beat); }
    if (v.flying) { const p = mapPoint(v.flying.bearing, Math.min(v.flying.r, max), bearing, max), k = v.flying.r > max ? edge : R; this.badge(p.x * k, p.y * k, this.shape.miniboss, '#ff5137', 19 * beat); }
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

  /** 겨누는 곳(aimed). 없으면 가장 가까운 상자. turn: 보는 쪽에서 돌아설 각도 */
  goal: { kind: HudLandmark['kind']; name: string; bearing: number; r: number; far: number; turn: number; aimed: boolean } | null = null;
  private pick(v: HudView, view: number): void {
    this.goal = null;
    const at = v.stand ?? { wx: 0, wy: 0 };
    for (const l of v.landmarks) {
      const x = l.r * Math.sin(l.bearing) - at.wx, y = l.r * Math.cos(l.bearing) - at.wy, far = Math.hypot(x, y), d = Math.atan2(x, y) - view;
      const turn = Math.atan2(Math.sin(d), Math.cos(d)), aimed = Math.abs(turn) < Math.max(.025, 12 / Math.max(1, far)), was = this.goal;
      if (was && (aimed ? was.aimed && far >= was.far : was.aimed || far >= was.far) || !aimed && l.kind !== 'chest') continue;
      this.goal = { kind: l.kind, name: l.name ?? '', bearing: l.bearing, r: l.r, far, turn, aimed };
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

  /** 먹선을 두른 그림 하나(24×24 그림을 s 크기로). */
  private badge(x: number, y: number, shape: Path2D, color: string, s: number): void {
    const g = this.g, k = s / 24;
    g.save();
    g.translate(x - s / 2, y - s / 2); g.scale(k, k);
    g.lineJoin = 'round'; g.lineWidth = 3 / k; g.strokeStyle = INK; g.stroke(shape);
    g.fillStyle = color; g.fill(shape, 'evenodd');
    if (shape === this.shape.chest) {
      g.clip(shape, 'evenodd');
      g.fillStyle = '#9d37195e'; g.fillRect(0,16,24,8);
      g.fillStyle = '#fff9c4b5'; g.fillRect(4,5,14,2);
    }
    g.restore();
  }
}
