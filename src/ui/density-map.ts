import { currentLanguage, tr, bindAria } from '../i18n';
import { BEARINGS, OPEN_ARC, RINGS, type Census, type WorldPoint } from '../sim/population';
import { densityLevels } from './density-grid';
import { mapPoint } from './minimap';

const DEG = Math.PI / 180;
const format = (n: number) => n.toLocaleString(currentLanguage());
const COLORS = ['#559372', '#9fc061', '#f6c657', '#ea783d', '#d73748'];

/** 일시정지한 지도의 별도 겹. 열 때 한 번만 집계하고, 크기가 바뀔 때만 다시 그린다. */
export class DensityMap {
  readonly layer = document.createElement('div');
  readonly button = document.createElement('button');
  private readonly canvas = document.createElement('canvas');
  private readonly count = document.createElement('strong');
  private readonly legend = document.createElement('div');
  private readonly guide = document.createElement('div');
  private readonly pins: { x: number; y: number; p: WorldPoint }[] = [];
  private readonly rifts: { x: number; y: number; wx: number; wy: number }[] = [];
  onPortal?: (wx: number, wy: number) => void;
  private data?: Census;
  private size = '';
  canAim = false;
  snapshot?: () => Census;
  onTarget?: (p: WorldPoint) => void;
  get visible(): boolean { return !this.layer.hidden; }

  constructor() {
    this.button.className = 'density-toggle';
    this.button.type = 'button';
    this.layer.className = 'density-layer';
    bindAria(this.canvas, 'Monster density by bearing and distance');
    this.layer.append(this.count, this.canvas, this.legend, this.guide);
    this.reset();
    this.button.addEventListener('click', () => {
      if (this.visible) { this.reset(); return; }
      this.data = this.snapshot?.();
      if (!this.data) return;
      this.button.textContent = tr('World map');
      this.button.setAttribute('aria-pressed', 'true');
      this.layer.hidden = false;
      const { remaining, deployed, targets, spawned, portals } = this.data;
      this.count.textContent = remaining === 0 && !portals.length ? tr('World cleared') : format(remaining) + ' / ' + format(spawned);
      const cleared = Math.floor((spawned - remaining) / spawned * 10000) / 100;
      this.guide.textContent = deployed ? tr('{0} on the march', format(deployed))
        : targets.length && this.canAim ? tr('Select a survivor to aim')
        : portals.length ? tr('◆ Open rifts {0} · Full charge or team attack', portals.length)
        : tr('{0}% cleared', cleared.toFixed(2));
      this.legend.textContent = targets.length ? tr('Survivors') : tr('Sparse');
      if (!targets.length) {
        for (const color of COLORS) {
          const dot = document.createElement('i');
          dot.style.background = color;
          this.legend.append(dot);
        }
        this.legend.append(tr('Dense'));
      }
    });
    this.canvas.addEventListener('click', e => {
      if (!this.canAim) return;
      const rect = this.canvas.getBoundingClientRect();
      for (const p of this.rifts) {
        if (Math.hypot(e.clientX - rect.left - p.x, e.clientY - rect.top - p.y) < 16) {
          this.onPortal?.(p.wx, p.wy);
          return;
        }
      }
      let best: WorldPoint | undefined, closest = 22;
      for (const { x, y, p } of this.pins) {
        const d = Math.hypot(e.clientX - rect.left - x, e.clientY - rect.top - y);
        if (d < closest) { best = p; closest = d; }
      }
      if (best) this.onTarget?.(best);
    });
  }

  reset(): void {
    this.data = undefined;
    this.layer.hidden = true;
    this.button.textContent = tr('Heatmap');
    this.button.setAttribute('aria-pressed', 'false');
    this.size = '';
    this.pins.length = 0;
  }

  draw(aim: number): void {
    const data = this.data;
    if (!data) return;
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const key = [w, h, dpr].join('/');
    if (!w || !h || this.size === key) return;
    this.size = key;
    this.canvas.width = w * dpr;
    this.canvas.height = h * dpr;
    const g = this.canvas.getContext('2d')!;
    const r = Math.min(w, h) * .44, x = w / 2, y = h / 2;
    const scale = (i: number) => -mapPoint(0, i, 0, RINGS).y * r;
    g.setTransform(dpr, 0, 0, dpr, x * dpr, y * dpr);
    const ring = (radius: number) => {
      g.beginPath(); g.arc(0, 0, radius, 0, 2 * Math.PI);
    };
    ring(r); g.fillStyle = '#243545'; g.fill();
    g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, r, (OPEN_ARC / 2 - 90) * DEG, (270 - OPEN_ARC / 2) * DEG);
    g.fillStyle = '#33485a'; g.fill();
    // 칸 면적은 중심에서 멀수록 커진다. 같은 면적당 마릿수로 색을 정한다.
    if (!data.targets.length) {
      const levels = densityLevels(data.bins);
      for (let i = 0; i < RINGS; i++) {
        const inner = scale(i), outer = scale(i + 1);
        g.lineWidth = outer - inner + .55;
        // 같은 색이 이어지는 칸은 한 호로 그린다(묶은 안쪽 칸 사이에 이음매가 생기지 않게).
        for (let a = 0; a < BEARINGS;) {
          const level = levels[i * BEARINGS + a];
          let b = a + 1;
          while (b < BEARINGS && levels[i * BEARINGS + b] === level) b++;
          if (level) {
            g.strokeStyle = COLORS[level - 1];
            g.beginPath();
            g.arc(0, 0, (inner + outer) / 2, (a * OPEN_ARC / BEARINGS - OPEN_ARC / 2 - 90.12) * DEG, (b * OPEN_ARC / BEARINGS - OPEN_ARC / 2 - 89.88) * DEG);
            g.stroke();
          }
          a = b;
        }
      }
    }
    g.strokeStyle = '#211d3066'; g.lineWidth = 1;
    for (const band of [2, 15, 40, 75]) { ring(scale(band * RINGS / 100)); g.stroke(); }
    g.strokeStyle = '#fff2c4'; g.lineWidth = 2; ring(r); g.stroke();
    g.save(); g.rotate(aim);
    g.setLineDash([4, 4]); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -r); g.stroke();
    g.restore();
    if (data.front !== undefined) {
      g.save(); g.rotate(data.front);
      g.beginPath(); g.moveTo(0, -r * .14); g.lineTo(12, -r * .33); g.lineTo(0, -r * .28);
      g.lineTo(-12, -r * .33); g.closePath(); g.fillStyle = '#d72443'; g.fill(); g.stroke();
      g.restore();
    }
    ring(6); g.fillStyle = '#fff2c4'; g.fill();
    g.strokeStyle = '#241731'; g.stroke();
    const font = Math.max(11, Math.min(17, r * .068));
    g.font = '800 ' + font + 'px system-ui';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const label = (text: string, px: number, py: number) => {
      g.fillStyle = '#211a30e8';
      const width = g.measureText(text).width + 18;
      g.beginPath(); g.roundRect(px - width / 2, py - font, width, font * 2, font); g.fill();
      g.fillStyle = '#fff2c4'; g.fillText(text, px, py);
    };
    label(tr('N') + '  ' + format(data.sides[1]), 0, -r);
    label(tr('W') + '  ' + format(data.sides[0]), -Math.min(r, x - 52), 0);
    label(tr('E') + '  ' + format(data.sides[2]), Math.min(r, x - 52), 0);
    label(tr('Kingdom'), 0, r * .72);
    this.rifts.length = 0;
    for (const portal of data.portals) {
      const { bearing, r: distance } = portal;
      const at = mapPoint(bearing, distance, 0, 10000);
      this.rifts.push({ x: x + at.x * r, y: y + at.y * r, wx: distance * Math.sin(bearing), wy: distance * Math.cos(bearing) });
      g.save(); g.translate(at.x * r, at.y * r); g.rotate(Math.PI / 4);
      g.fillStyle = '#bf69ff'; g.strokeStyle = '#251838'; g.lineWidth = 2;
      g.fillRect(-7, -7, 14, 14); g.strokeRect(-7, -7, 14, 14);
      g.fillStyle = '#fff1f9'; g.fillRect(-3, -3, 6, 6);
      g.restore();
    }
    this.pins.length = 0;
    for (const p of data.targets) {
      const { x: dx, y: dy } = mapPoint(Math.atan2(p.wx, p.wy), Math.hypot(p.wx, p.wy), 0, 10000);
      this.pins.push({ x: x + dx * r, y: y + dy * r, p });
      g.beginPath(); g.arc(dx * r, dy * r, data.targets.length < 100 ? 5 : 3, 0, 2 * Math.PI);
      g.fillStyle = '#ff6444'; g.fill(); g.strokeStyle = '#fff1ad'; g.lineWidth = 1; g.stroke();
    }
  }
}
