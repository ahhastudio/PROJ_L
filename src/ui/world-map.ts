import { currentLanguage, tr, bindAria } from '../i18n';
// 전체 지도: 화면을 덮는 정북이 위인 잉크 지도. 밝혀진 곳에만 보물·우두머리·볼거리·성이 보이고,
// 나머지는 안개(fog-layer.ts)로 덮인다. 미니맵과 같은 거리 압축(mapPoint)을 쓴다.
import './world-map.css';
import { DensityMap } from './density-map';
import { formatDistance, formatNumber } from './format';
import type { RaidPhase } from '../game-flow';
import type { RaidInfo } from '../game-view';
import type { Fog } from '../sim/fog';
import { cracks, drawSeals } from './seals';
import type { ClassId, GameData, RelicDef, WonderId } from '../sim/types';
import { fogPath, fogRuns } from './fog-layer';
import { REGIONS, regionColor, type RegionColor } from '../sim/regions';
import { FOG_BINS } from '../sim/fog';
import { ICON } from './hud';
import { closedPath } from './ink-shape';
import { monsterHp } from '../sim/spawn';
import { drawRoad, mapPoint } from './minimap';

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
const INK = '#1d1420';
const PAPER = '#f5e8ca';
const LAND: Record<string, string> = { default: '#8fc862', autumn: '#dd9440', kingdom: '#ecd068', snow: '#eef0e6' };
/** 정해진 영웅만 통하고 체력을 깎지 않는 곳의 안내. 용은 풀차지와 합동기가 다 통한다 */
const WONDER_HOW: Partial<Record<WonderId, string>> = { tree: "Archer's full charge at the bees", bones: "Sword hero's full charge", dwarf: 'Full charge or team attack with the mage' };
const WONDER_NAME: Record<WonderId, string> = { tree: 'World Tree', dwarf: 'Dwarf Camp', dragon: "Dragon's Roost", bones: 'Giant Bones' };
const FONT = 'system-ui, sans-serif';
const REGION_FILL: Record<RegionColor, string> = { red: '#ff7a5c', yellow: '#ffd34d', green: '#8fdc7a' };
const SERIF = "Georgia, 'Times New Roman', serif";

export interface DefenseSnapshot {
  phase: RaidPhase;
  placeLeft: number;
  house: number;
  fence: number | null;
  nearest: RaidInfo | null;
}

export function defenseReadout(d: DefenseSnapshot): string[] {
  if (d.phase === 'place') return [tr('Placement'), tr('{0}s left', Math.ceil(d.placeLeft))];
  const labels = [tr('House') + ' ' + Math.ceil(d.house * 100) + '%'];
  if (d.fence !== null) labels.push(tr('Fence') + ' ' + Math.ceil(d.fence * 100) + '%');
  if (d.nearest) {
    const dir = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(d.nearest.bearing / TAU * 8) % 8];
    labels.push(tr('{0} left', formatNumber(d.nearest.left)), tr(dir) + ' · ' + formatDistance(d.nearest.distance));
  }
  return labels;
}

export interface WorldMapView {
  fog: Fog;
  /** 마물이 몰려오는 길 */
  roads?: readonly { bearing: number; reach: number }[];
  landmarksDone: readonly string[];
  wondersDone: readonly WonderId[];
  /** 깨어 날아오는 용이 지금 있는 곳 */
  dragon?: { wx: number; wy: number };
  castleFallen: boolean;
  /** 인간 성의 결계에 부딪혀 본 적이 있는가: 뚫는 법을 알려 준다. */
  castleMet?: boolean;
  seals?: readonly ClassId[];
  demonLordDefeated: boolean;
  bestDistance: number;
  /** 지금 겨누는 방위(라디안) */
  aim: number;
  /** 내 레벨(산 노드 레벨의 합) */
  level?: number;
  /** 처음 깬 구역 */
  regionsCleared?: readonly string[];
}

const shapeOf = (svg: string): Path2D => new Path2D(/ d="([^"]+)"/.exec(svg)![1]);

export class WorldMap {
  readonly el = document.createElement('dialog');
  readonly density = new DensityMap();
  /** Chest/landmark click: the game decides between archer lock-on and a quiet turn.
   *  Returns true when it handled the click; false falls back to onAim. */
  onLock?: (x: number, y: number, id: string, kind: string) => boolean;
  onAim?: (x: number, y: number, name: string, hp?: string, how?: string) => void;
  private readonly targets = document.createElement('div');
  private readonly levels = document.createElement('button');
  private levelView = false;
  private view?: WorldMapView;
  private readonly hint = document.createElement('span');
  private readonly title = document.createElement('strong');
  private readonly readout = document.createElement('div');
  private readonly canvas = document.createElement('canvas');
  private readonly g = this.canvas.getContext('2d')!;
  private readonly shape = { house: shapeOf(ICON.house), castle: shapeOf(ICON.castle), miniboss: shapeOf(ICON.miniboss), portal: shapeOf(ICON.portal), chest: shapeOf(ICON.chest), wonder: {
    tree: shapeOf(ICON.tree),
    dwarf: new Path2D('M1 9 12 2 23 9V11H1ZM4 12H8V20H4ZM16 12H20V20H16ZM2 21H22V23H2Z'),
    dragon: new Path2D('M1 4 10 8 14 2 15 8 22 11 19 16 13 14 18 22H4L9 14 2 16 6 11Z'),
    bones: new Path2D('M4 3A3 3 0 0 1 9 6L18 15A3 3 0 1 1 21 20A3 3 0 0 1 15 18L6 9A3 3 0 1 1 4 3Z'),
  } };
  private readonly max: number;
  /** 지도 밖을 눌렀다(기본: 닫기) */
  onDismiss: () => void = () => this.close();
  private last = '';
  /** 유물 선반이 가리킨 곳(표적의 열쇠). 눌러 보거나 구역 보기로 바꾸면 사라진다. */
  private marked?: string;

  constructor(parent: HTMLElement, private readonly data: GameData) {
    this.max = data.balance.roadLength;
    this.el.className = 'world-map';
    bindAria(this.el, 'World map');
    this.canvas.className = 'world-map-canvas';
    this.title.className = 'world-map-paused';
    this.title.tabIndex = -1;
    this.readout.className = 'world-map-defense';
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'world-map-close';
    close.textContent = '×';
    bindAria(close, 'Close map and resume');
    close.addEventListener('click', () => this.onDismiss());
    this.levels.type = 'button';
    this.levels.className = 'map-levels';
    this.levels.onclick = () => {
      this.levelView = !this.levelView;
      this.marked = undefined;
      this.last = '';
      if (this.view) this.update(this.view);
    };
    this.targets.className = 'map-targets';
    this.hint.className = 'map-hint';
    this.el.append(this.title, this.canvas, this.targets, this.hint, this.levels, this.density.layer, this.density.button, this.readout, close);
    this.el.addEventListener('cancel', e => { e.preventDefault(); this.onDismiss(); });
    this.el.addEventListener('click', e => { if (e.target === this.el) this.onDismiss(); });
    parent.append(this.el);
  }

  get isOpen(): boolean { return this.el.open; }

  open(defense?: DefenseSnapshot): void {
    this.title.textContent = defense ? tr('Defense paused') : tr('Game paused');
    this.levelView = false;
    this.marked = undefined;
    this.density.reset();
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

  /** 이 유물이 있는 곳이 지도에 나와 있는가. 숨은 상자와 아직 못 본 명소는 알려 주지 않는다. */
  knows({ source }: RelicDef, fog: Fog): boolean {
    if (source.kind === 'landmark') {
      const l = this.data.landmarks.find(x => x.id === source.id);
      return !!l && !l.hidden;
    }
    if (source.kind === 'wonder') {
      const w = this.data.wonders.find(x => x.id === source.id);
      return !!w && (w.id === 'tree' || fog.seen(w.x, w.y));
    }
    return true;
  }

  /** 유물이 있는 곳에 빨간 고리를 두르고 이름과 거리를 띄운다. */
  point({ source }: RelicDef): void {
    this.marked = source.kind === 'castle' ? 'Human Castle' : source.kind === 'wonder' ? WONDER_NAME[source.id as WonderId] : source.id;
    this.last = '';
    if (this.view) this.update(this.view);
  }

  /** 열려 있을 때만, 바뀐 것이 있을 때만 다시 그린다. */
  update(v: WorldMapView): void {
    if (!this.isOpen) return;
    this.view = v;
    if (this.density.visible) { this.density.draw(v.aim); return; }
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (w <= 0 || h <= 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2), pw = Math.round(w * dpr), ph = Math.round(h * dpr);
    const key = `${pw}x${ph}|${v.fog.version}|${v.landmarksDone.length}|${v.wondersDone.length}|${v.castleFallen}|${v.castleMet}|${v.demonLordDefeated}|${v.seals?.join() ?? "-"}|${Math.round(v.bestDistance)}|${v.aim.toFixed(2)}|${v.level ?? -1}|${v.regionsCleared?.length ?? 0}`;
    if (key === this.last) return;
    this.last = key;
    if (this.canvas.width !== pw || this.canvas.height !== ph) { this.canvas.width = pw; this.canvas.height = ph; }
    this.draw(v, w, h, dpr);
  }

  private draw(v: WorldMapView, w: number, h: number, dpr: number): void {
    const g = this.g;
    // 대륙은 화면 가운데, 위아래 띠(일시정지 표·방어 정보)를 남긴 크기
    const R = Math.max(80, Math.min(h / 2 - 58, w * 0.4));
    const cx = w / 2, cy = h / 2 + (h > 500 ? 6 : 0);
    const at = (b: number, r: number) => { const p = mapPoint(b, r, 0, this.max); return { x: p.x * R, y: p.y * R }; };
    const radius = (r: number) => -mapPoint(0, r, 0, this.max).y * R;
    const seen = (b: number, r: number) => v.fog.seen(r * Math.sin(b), r * Math.cos(b));
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);

    this.parchment(w, h);
    g.translate(cx, cy);
    this.sea(w, h, cx, cy, R);
    const coast = new Path2D(closedPath(coastline(R * 1.05)));
    // 바닷가: 물결 고리 몇 겹, 그림자, 모래, 땅
    g.strokeStyle = 'rgba(29, 60, 80, 0.35)'; g.lineWidth = 1.3;
    for (const k of [1.07, 1.12, 1.18]) g.stroke(new Path2D(closedPath(coastline(R * 1.05 * k))));
    g.save(); g.translate(0, 5); g.fillStyle = 'rgba(58, 40, 30, 0.22)'; g.fill(coast); g.restore();
    g.lineWidth = 16; g.strokeStyle = 'rgba(160, 214, 214, 0.55)'; g.stroke(coast);
    g.fillStyle = '#ead6a2'; g.fill(coast);
    g.save(); g.clip(coast);
    for (const s of this.data.sectors) {
      g.beginPath(); g.moveTo(0, 0);
      g.arc(0, 0, R * 1.3, s.fromDeg * DEG - Math.PI / 2, s.toDeg * DEG - Math.PI / 2);
      g.fillStyle = LAND[s.theme] ?? LAND.default; g.fill();
    }
    g.save(); g.globalAlpha = .62; this.terrain(R); g.restore();
    // 땅과 땅 사이는 흐린 먹선
    g.strokeStyle = 'rgba(29, 20, 32, 0.45)'; g.lineWidth = 1.5; g.setLineDash([2, 5]);
    for (const s of this.data.sectors) {
      const a = s.fromDeg * DEG - Math.PI / 2;
      g.beginPath(); g.moveTo(Math.cos(a) * 18, Math.sin(a) * 18); g.lineTo(Math.cos(a) * R, Math.sin(a) * R); g.stroke();
    }
    g.setLineDash([]);
    // 문지기 고리: 인간 왕국 쪽은 비운다
    const calm = this.data.sectors.find(s => s.densityMult === 0);
    const open = calm ? calm.toDeg * DEG - Math.PI / 2 : 0, shut = calm ? (calm.fromDeg + 360) * DEG - Math.PI / 2 : TAU;
    g.setLineDash([7, 6]);
    for (const wr of this.data.zones.gatekeepers) { g.beginPath(); g.arc(0, 0, radius(wr), open, shut); g.lineWidth = 1.6; g.strokeStyle = 'rgba(29, 20, 32, 0.55)'; g.stroke(); }
    g.setLineDash([]);
    this.clouds(v.fog, R);
    g.restore();
    g.lineJoin = 'round'; g.lineWidth = 3.5; g.strokeStyle = INK; g.stroke(coast);

    // 구역 이름: 각 고리의 가운데 거리, 밝혀진 쪽 가운데 북쪽에 가까운 곳
    g.font = `italic 800 ${Math.max(12, R * 0.04)}px ${SERIF}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    if (this.levelView) for (const z of this.data.zones.zones) {
      const mid = (z.from + z.to) / 2;
      if (z.id === 'yard' || R < 220) continue;
      const deg = [35, 325, 65, 295, 105, 255].find((d) => seen(d * DEG, mid));
      if (deg === undefined) continue;
      const p = at(deg * DEG, mid);
      this.label(z.name, p.x, p.y, '#4a2a1a', PAPER);
    }
    // 지금까지 닿은 거리
    if (v.bestDistance > 0) {
      g.beginPath(); g.arc(0, 0, radius(v.bestDistance), 0, TAU);
      g.setLineDash([4, 5]); g.lineWidth = 2; g.strokeStyle = 'rgba(29, 20, 32, 0.65)'; g.stroke(); g.setLineDash([]);
    }

    // 겨누는 쪽
    g.save(); g.rotate(v.aim);
    if (this.levelView) g.globalAlpha = 0;
    g.beginPath(); g.moveTo(0, -18); g.lineTo(0, -R * 0.22);
    g.lineWidth = 4; g.strokeStyle = '#ff8a2c'; g.stroke();
    g.beginPath(); g.moveTo(0, -R * 0.22 - 12); g.lineTo(-8, -R * 0.22 + 2); g.lineTo(8, -R * 0.22 + 2); g.closePath();
    g.fillStyle = '#ff8a2c'; g.fill(); g.lineWidth = 2; g.strokeStyle = INK; g.stroke();
    g.restore();

    v.roads?.forEach((x, i, all) => { const p = at(x.bearing, x.reach); drawRoad(g, p.x, p.y, 1.5, i === all.length - 1); });
    this.targets.replaceChildren();
    let prompt = this.density.canAim ? tr('Select a landmark to aim') : tr('Landmarks');
    this.levels.hidden = v.level === undefined;
    this.levels.textContent = this.levelView ? tr('‹ Landmarks') : tr('Regions {0}/{1}  ›', v.regionsCleared?.length ?? 0, REGIONS.length);
    this.levels.setAttribute('aria-pressed', String(this.levelView));
    this.hint.textContent = prompt;
    const target = (px: number, py: number, x: number, y: number, name: string, done = false, maxHp?: number, how = 'Full charge or team attack', lockId?: string, lockKind = '') => {
      const aim = this.density.canAim && this.onAim && !done;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.style.left = cx + px + 'px';
      btn.style.top = cy + py + 'px';
      btn.classList.toggle('inspect', !aim);
      // Round up instead of abbreviating a near miss as enough damage.
      const hp = maxHp && !done ? 'HP ' + Math.ceil(maxHp).toLocaleString(currentLanguage()) : undefined;
      const label = (aim ? tr('Aim at {0}', tr(name)) : (done ? '✓ ' : '') + tr(name)) + ' · ' + formatDistance(Math.round(Math.hypot(x, y))) + (hp ? ' · ' + hp : '')
        + (how && !done ? ' · ' + tr(how) : '');
      btn.setAttribute('aria-label', label);
      if (this.marked && this.marked === (lockId ?? name)) { btn.classList.add('marked'); this.hint.textContent = prompt = label; }
      btn.onfocus = btn.onmouseenter = () => { this.hint.textContent = label; };
      btn.onblur = btn.onmouseleave = () => { this.hint.textContent = prompt; };
      btn.onclick = () => { if (aim && lockId && this.onLock?.(x, y, lockId, lockKind)) return; if (aim) this.onAim?.(x, y, name, hp, how); else this.hint.textContent = label; };
      this.targets.append(btn);
    };
    // 표식
    g.font = `700 ${Math.max(11, R * 0.03)}px ${FONT}`;
    const big = Math.max(24, R * 0.08);
    if (this.levelView) {
      this.regions(v, R, at);
    } else {
      for (const l of this.data.landmarks) {
        const b = l.bearingDeg * DEG;
        const done = v.landmarksDone.includes(l.id);
        // 숨은 상자는 찾기 전에는 지도에 나오지 않는다
        if (l.hidden && !done) continue;
        const p = at(b, l.r);
        target(p.x, p.y, l.r * Math.sin(b), l.r * Math.cos(b), l.name, done, undefined, undefined, l.id, l.kind);
        this.badge(p.x, p.y, this.shape[l.kind], done ? '#b9b4ac' : l.kind === 'portal' ? '#d185ff' : l.kind === 'chest' ? '#ffd23a' : '#ff6a4a', done ? big * .62 : big, done);
      }
      for (const wd of this.data.wonders) {
        const b = Math.atan2(wd.x, wd.y), r = Math.hypot(wd.x, wd.y);
        if (wd.id !== 'tree' && !seen(b, r)) continue;
        const p = at(b, r), done = v.wondersDone.includes(wd.id);
        target(p.x, p.y, wd.x, wd.y, WONDER_NAME[wd.id], done, wd.id === 'dragon' ? monsterHp(wd.type, r, this.data) : undefined, WONDER_HOW[wd.id]);
        this.badge(p.x, p.y, this.shape.wonder[wd.id], done ? '#b9b4ac' : '#7fe0c8', done ? big * .62 : big, done);
      }
      if (v.dragon) {
        // 집까지 이어진 점선 위를 날아온다
        const p = at(Math.atan2(v.dragon.wx, v.dragon.wy), Math.hypot(v.dragon.wx, v.dragon.wy));
        g.save(); g.setLineDash([big * .22, big * .2]); g.lineWidth = 4; g.strokeStyle = '#c8281e';
        g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(0, 0); g.stroke(); g.restore();
        this.badge(p.x, p.y, this.shape.wonder.dragon, '#ff5a3c', big * 1.25);
      }
      const keep = at(Math.PI, this.data.zones.humanCastleAt);
      if (!v.castleFallen) target(keep.x, keep.y, 0, -this.data.zones.humanCastleAt, 'Human Castle', false,
        monsterHp('humanCastle', this.data.zones.demonLordAt, this.data), v.castleMet ? 'Four heroes, no guardians' : '');
      this.badge(keep.x, keep.y, this.shape.castle, v.castleFallen ? '#b9b4ac' : '#8fc0ff', big * 1.1, v.castleFallen);
      this.label(v.castleMet && !v.castleFallen ? 'Human Castle · Four heroes, no guardians' : 'Human Castle', keep.x, keep.y + big * 0.9, INK, PAPER);
      if (v.seals || v.demonLordDefeated || seen(0, this.max - 1)) {
        const lair = at(0, this.max);
        if (!v.demonLordDefeated) target(lair.x, lair.y + big * .3, 0, this.max, 'Demon Castle', false, undefined, '');
        this.badge(lair.x, lair.y + big * 0.3, this.shape.castle, v.demonLordDefeated ? '#b9b4ac' : '#d59bff', big * 1.2, v.demonLordDefeated);
        if (v.seals && !v.demonLordDefeated) {
          cracks(g, lair.x, lair.y + big * .3, big * .9, v.seals);
          drawSeals(g, lair.x, lair.y + big * 1.54, big * .5, v.seals);
          this.label(v.seals.length === 4 ? 'Fire a 4-hero team attack!' : tr('Demon Castle · {0}/4 awake', v.seals.length), lair.x, lair.y + big * 2.56, INK, PAPER);
        } else this.label('Demon Castle', lair.x, lair.y + big * 1.25, INK, PAPER);
      }
    }
    this.badge(0, 0, this.shape.house, '#fff6dc', big);

    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.compass(w, h, R);
  }

  /** 구역마다 권장 레벨 표(구름 위에도 보인다). 색은 내 레벨과 견준 것, 깬 구역은 체크. */
  private regions(v: WorldMapView, R: number, at: (b: number, r: number) => { x: number; y: number }): void {
    if (v.level === undefined) return;
    const g = this.g, fs = Math.max(11, R * 0.032);
    g.font = `900 ${fs}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const r of REGIONS) {
      const mid = (r.sector.fromDeg + r.sector.toDeg) / 2 - 18;
      const p = at(mid * DEG, (r.zone.from + r.zone.to) / 2);
      const done = v.regionsCleared?.includes(r.id) ?? false;
      const text = tr('Lv {0}', r.level);
      const tw = g.measureText(text).width + fs * 1.1, th = fs * 1.55;
      g.beginPath(); g.roundRect(p.x - tw / 2, p.y - th / 2, tw, th, th / 2);
      g.fillStyle = REGION_FILL[regionColor(v.level, r.level)]; g.fill();
      g.lineWidth = 2.5; g.strokeStyle = INK; g.stroke();
      g.fillStyle = INK; g.fillText(text, p.x, p.y + 1);
      if (done) {
        const cx = p.x + tw / 2, cy = p.y - th / 2, s = fs * 0.62;
        g.beginPath(); g.arc(cx, cy, s, 0, TAU); g.fillStyle = '#2f9e4f'; g.fill(); g.lineWidth = 2; g.stroke();
        g.beginPath(); g.moveTo(cx - s * 0.5, cy); g.lineTo(cx - s * 0.1, cy + s * 0.4); g.lineTo(cx + s * 0.55, cy - s * 0.4);
        g.lineWidth = 2.6; g.strokeStyle = '#fff'; g.lineCap = 'round'; g.stroke(); g.lineCap = 'butt';
      }
    }
  }

  /** 화면 전체의 낡은 종이: 가장자리는 그을리고 두 겹 먹선 테두리. */
  private parchment(w: number, h: number): void {
    const g = this.g;
    g.fillStyle = PAPER; g.fillRect(0, 0, w, h);
    const burn = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.hypot(w, h) * 0.56);
    burn.addColorStop(0, 'rgba(120, 72, 30, 0)'); burn.addColorStop(1, 'rgba(120, 72, 30, 0.45)');
    g.fillStyle = burn; g.fillRect(0, 0, w, h);
    // 종이 얼룩
    const rnd = seeded(7);
    for (let i = 0; i < 26; i++) {
      g.beginPath(); g.arc(rnd() * w, rnd() * h, 20 + rnd() * 70, 0, TAU);
      g.fillStyle = `rgba(150, 100, 50, ${0.025 + rnd() * 0.03})`; g.fill();
    }
    const m = 8;
    g.lineWidth = 4; g.strokeStyle = INK; g.strokeRect(m, m, w - 2 * m, h - 2 * m);
    g.lineWidth = 1.5; g.strokeRect(m + 7, m + 7, w - 2 * m - 14, h - 2 * m - 14);
  }

  /** 대륙 둘레의 바다: 물빛과 물결 무늬. 원점은 집. */
  private sea(w: number, h: number, cx: number, cy: number, R: number): void {
    const g = this.g, m = 15;
    g.save();
    g.beginPath(); g.rect(m - cx, m - cy, w - 2 * m, h - 2 * m); g.clip();
    const water = g.createRadialGradient(0, 0, R, 0, 0, Math.hypot(w, h) / 2);
    water.addColorStop(0, 'rgba(110, 180, 190, 0.5)'); water.addColorStop(1, 'rgba(70, 130, 150, 0.32)');
    g.fillStyle = water; g.fillRect(m - cx, m - cy, w - 2 * m, h - 2 * m);
    const rnd = seeded(11);
    g.strokeStyle = 'rgba(29, 60, 80, 0.45)'; g.lineWidth = 1.6; g.lineCap = 'round';
    for (let i = 0; i < 90; i++) {
      const x = (rnd() - 0.5) * w, y = (rnd() - 0.5) * h, s = 5 + rnd() * 5;
      if (Math.hypot(x, y) < R * 1.12) continue;
      g.beginPath(); g.arc(x - s, y, s, Math.PI * 1.15, Math.PI * 1.85); g.arc(x + s, y, s, Math.PI * 1.15, Math.PI * 1.85); g.stroke();
    }
    g.restore();
  }

  /** 땅마다의 작은 그림: 들판의 둥근 나무, 단풍, 왕국의 밭과 집, 눈 덮인 산. 원점은 집. */
  private terrain(R: number): void {
    const g = this.g, rnd = seeded(3), s = Math.max(6, R * 0.03);
    g.lineJoin = 'round'; g.lineWidth = 1.3; g.strokeStyle = INK;
    for (let u = 0.13; u < 0.97; u += 0.045) {
      const n = Math.round(TAU * u * R / (s * 3.4));
      for (let i = 0; i < n; i++) {
        if (rnd() < 0.45) continue;
        const a = (i + rnd() * 0.8) / n * TAU, uu = u + (rnd() - 0.5) * 0.03;
        const x = Math.sin(a) * uu * R, y = -Math.cos(a) * uu * R;
        const deg = ((a / DEG) % 360 + 360) % 360;
        const theme = this.data.sectors.find((t) => inSector(deg, t.fromDeg, t.toDeg))?.theme ?? 'default';
        const k = s * (0.8 + rnd() * 0.4);
        if (theme === 'snow') rnd() < 0.55 ? mountain(g, x, y, k * 1.3) : pine(g, x, y, k, '#3f8a5c', true);
        else if (theme === 'autumn') roundTree(g, x, y, k, rnd() < 0.5 ? '#e0782a' : '#c9502a');
        else if (theme === 'kingdom') rnd() < 0.35 ? cottage(g, x, y, k) : field(g, x, y, k, rnd());
        else rnd() < 0.7 ? roundTree(g, x, y, k, rnd() < 0.5 ? '#5aa647' : '#72b84e') : pine(g, x, y, k, '#3f8a5c', false);
      }
    }
  }

  /** 아직 밝히지 않은 곳을 구름으로 덮는다(가장자리는 뭉게뭉게). */
  private clouds(fog: Fog, R: number): void {
    const g = this.g;
    g.save();
    // 가장 바깥 고리가 안개인 쪽은 바닷가까지 구름을 늘린다
    const path = new Path2D(fogPath(fog, R, this.max)), BIN = TAU / FOG_BINS;
    for (const [s0, s1] of fogRuns(fog, fog.rings - 1)) {
      const a0 = s0 * BIN - Math.PI / 2, a1 = (s1 + 1) * BIN - Math.PI / 2;
      path.moveTo(Math.cos(a0) * R * 0.99, Math.sin(a0) * R * 0.99);
      path.arc(0, 0, R * 1.3, a0, a1);
      path.arc(0, 0, R * 0.99, a1, a0, true);
      path.closePath();
    }
    {
      g.lineJoin = 'round';
      g.lineWidth = 3; g.strokeStyle = 'rgba(250, 240, 214, 0.9)'; g.stroke(path);
      g.fillStyle = '#e4d6b4'; g.fill(path);
      g.save(); g.clip(path);
      const rnd = seeded(5);
      g.lineWidth = 1.4; g.strokeStyle = 'rgba(110, 80, 50, 0.38)';
      for (let i = 0; i < 160; i++) {
        const a = rnd() * TAU, u = Math.sqrt(rnd()), x = Math.sin(a) * u * R, y = -Math.cos(a) * u * R, k = R * (0.02 + rnd() * 0.02);
        g.beginPath();
        g.arc(x - k, y, k * 0.7, Math.PI * 0.9, Math.PI * 1.9);
        g.arc(x + k * 0.2, y - k * 0.3, k, Math.PI * 1.1, Math.PI * 1.95);
        g.arc(x + k * 1.2, y, k * 0.6, Math.PI * 1.2, Math.PI * 2.1);
        g.stroke();
      }
      g.restore();
    }
    g.restore();
  }

  /** 오른쪽 아래의 나침반 장미. */
  private compass(w: number, h: number, R: number): void {
    const g = this.g, r = Math.max(26, Math.min(58, R * 0.16));
    const x = Math.min(w - r - 30, w / 2 + R * 1.05 + r * 1.6), y = h - r - 34;
    if (x - r < w / 2 + R * 0.75) return;            // 좁은 화면이면 대륙과 겹치므로 생략
    g.save(); g.translate(x, y);
    g.lineJoin = 'round'; g.lineWidth = 1.6; g.strokeStyle = INK;
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4, len = i % 2 ? r * 0.6 : r, wd = i % 2 ? r * 0.12 : r * 0.18;
      for (const side of [-1, 1]) {
        g.beginPath(); g.moveTo(0, 0);
        g.lineTo(Math.sin(a) * len, -Math.cos(a) * len);
        g.lineTo(Math.sin(a + side * Math.PI / 2) * wd, -Math.cos(a + side * Math.PI / 2) * wd);
        g.closePath();
        g.fillStyle = side > 0 ? INK : (i === 0 ? '#c0281e' : PAPER); g.fill(); g.stroke();
      }
    }
    g.beginPath(); g.arc(0, 0, r * 0.1, 0, TAU); g.fillStyle = PAPER; g.fill(); g.stroke();
    g.font = `800 ${Math.round(r * 0.36)}px ${SERIF}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const [t, a] of [['N', 0], ['E', 90], ['S', 180], ['W', 270]] as const) {
      const p = a * DEG;
      this.label(t, Math.sin(p) * (r + 13), -Math.cos(p) * (r + 13), INK, PAPER);
    }
    g.restore();
  }

  private label(text: string, x: number, y: number, color: string, halo?: string): void {
    const g = this.g;
    text = tr(text);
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

/** 같은 그림이 늘 같은 자리에 오도록 고정된 무작위. */
function seeded(seed: number): () => number {
  let t = seed * 0x9e3779b9;
  return () => { t = (t + 0x6d2b79f5) | 0; let x = Math.imul(t ^ (t >>> 15), 1 | t); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
}

/** 방위 deg(0..360)가 from..to(음수 가능) 안인가. */
function inSector(deg: number, from: number, to: number): boolean {
  const d = (((deg - from) % 360) + 360) % 360;
  return d < to - from;
}

type G = CanvasRenderingContext2D;

function roundTree(g: G, x: number, y: number, k: number, leaf: string): void {
  g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - k * 0.7); g.stroke();
  g.beginPath(); g.arc(x, y - k, k * 0.55, 0, TAU); g.fillStyle = leaf; g.fill(); g.stroke();
}

function pine(g: G, x: number, y: number, k: number, leaf: string, snow: boolean): void {
  g.beginPath(); g.moveTo(x, y - k * 1.5); g.lineTo(x + k * 0.5, y); g.lineTo(x - k * 0.5, y); g.closePath();
  g.fillStyle = leaf; g.fill(); g.stroke();
  if (snow) { g.beginPath(); g.moveTo(x, y - k * 1.5); g.lineTo(x + k * 0.2, y - k * 0.9); g.lineTo(x - k * 0.2, y - k * 0.9); g.closePath(); g.fillStyle = '#fff'; g.fill(); g.stroke(); }
}

function mountain(g: G, x: number, y: number, k: number): void {
  g.beginPath(); g.moveTo(x - k, y); g.lineTo(x, y - k * 1.1); g.lineTo(x + k, y); g.closePath();
  g.fillStyle = '#b8b4c4'; g.fill(); g.stroke();
  g.beginPath(); g.moveTo(x - k * 0.36, y - k * 0.7); g.lineTo(x, y - k * 1.1); g.lineTo(x + k * 0.36, y - k * 0.7);
  g.lineTo(x + k * 0.12, y - k * 0.6); g.lineTo(x - k * 0.1, y - k * 0.72); g.closePath();
  g.fillStyle = '#fff'; g.fill(); g.stroke();
}

function cottage(g: G, x: number, y: number, k: number): void {
  g.fillStyle = '#fff3d6'; g.fillRect(x - k * 0.45, y - k * 0.6, k * 0.9, k * 0.6); g.strokeRect(x - k * 0.45, y - k * 0.6, k * 0.9, k * 0.6);
  g.beginPath(); g.moveTo(x - k * 0.6, y - k * 0.55); g.lineTo(x, y - k * 1.05); g.lineTo(x + k * 0.6, y - k * 0.55); g.closePath();
  g.fillStyle = '#d2523a'; g.fill(); g.stroke();
}

function field(g: G, x: number, y: number, k: number, r: number): void {
  g.save(); g.translate(x, y - k * 0.4); g.rotate((r - 0.5) * 0.6);
  g.fillStyle = r < 0.5 ? '#d9b84a' : '#b9c860'; g.fillRect(-k * 0.7, -k * 0.4, k * 1.4, k * 0.8);
  g.strokeStyle = 'rgba(29, 20, 32, 0.5)';
  g.beginPath(); for (let i = -2; i <= 2; i++) { g.moveTo(-k * 0.7, i * k * 0.16); g.lineTo(k * 0.7, i * k * 0.16); } g.stroke();
  g.strokeStyle = INK; g.strokeRect(-k * 0.7, -k * 0.4, k * 1.4, k * 0.8);
  g.restore();
}

/** 만과 곶이 들쭉날쭉한 대륙 바닷가(반지름 r 둘레). */
function coastline(r: number): { x: number; y: number }[] {
  return Array.from({ length: 180 }, (_, i) => {
    const a = (i / 180) * TAU;
    const k = 1 + 0.035 * Math.sin(5 * a + 1) + 0.025 * Math.sin(9 * a + 2) + 0.012 * Math.sin(17 * a + 4);
    return { x: Math.cos(a) * r * k, y: Math.sin(a) * r * k };
  });
}
